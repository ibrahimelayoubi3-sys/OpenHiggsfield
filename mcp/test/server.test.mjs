import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { buildServer } from '../server.mjs';
import { createClient, readApiKey } from '../client.mjs';

function mockFetch() {
  const calls = [];
  let polls = 0;
  const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method, headers: init.headers, body: init.body });
    const u = String(url);
    if (u.startsWith('https://storage.example/')) return new Response(null, { status: 200 });
    if (u.endsWith('/files/generate-upload-url')) return reply(200, { upload_url: 'https://storage.example/put?sig=x', upload_headers: { 'x-amz-acl': 'public-read' }, public_url: 'https://cdn.example/f.png' });
    if (u.endsWith('/requests/r1/status')) return reply(200, ++polls < 2 ? { request_id: 'r1', status: 'in_progress' } : { request_id: 'r1', status: 'completed', video: { url: 'https://cdn.example/v.mp4' } });
    if (u.endsWith('/requests/r1/cancel')) return reply(202, { status: 'canceled' });
    if (u.endsWith('/bad/path')) return reply(422, { detail: 'prompt is required' });
    if (init.method === 'POST') return reply(200, { request_id: 'r1', status: 'queued' });
    return reply(404, { detail: 'nope' });
  };
  return { calls, fetchImpl };
}

async function connect(fetchImpl) {
  const client = createClient({ apiKey: 'id:secret', fetchImpl });
  const fastClient = { ...client, waitFor: (id, o) => client.waitFor.call(fastClient, id, { ...o, intervalMs: 1, sleep: async () => {} }) };
  const server = buildServer({ client: fastClient });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const mcp = new Client({ name: 'test', version: '0' });
  await Promise.all([server.connect(a), mcp.connect(b)]);
  return mcp;
}

test('lists the expected tools', async () => {
  const mcp = await connect(mockFetch().fetchImpl);
  const { tools } = await mcp.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), ['cancel_generation', 'generate', 'get_status', 'list_models', 'upload_file', 'wait_for_result']);
});

test('list_models filters by surface', async () => {
  const mcp = await connect(mockFetch().fetchImpl);
  const res = await mcp.callTool({ name: 'list_models', arguments: { surface: 'image' } });
  assert.ok(res.structuredContent.models.length > 3);
  assert.ok(res.structuredContent.models.every((m) => m.surface === 'image'));
});

test('generate submits with Key auth, picks image-to-video path and waits', async () => {
  const { calls, fetchImpl } = mockFetch();
  const mcp = await connect(fetchImpl);
  const res = await mcp.callTool({ name: 'generate', arguments: { model: 'wan-3', prompt: 'fog', image_url: 'https://x.example/a.png', duration: 5, extra: { seed: 7 } } });
  assert.equal(res.isError, undefined);
  assert.equal(calls[0].url, 'https://api.higgsfield.ai/alibaba/wan-3.0/image-to-video');
  assert.equal(calls[0].headers.Authorization, 'Key id:secret');
  assert.deepEqual(JSON.parse(calls[0].body), { prompt: 'fog', image_url: 'https://x.example/a.png', duration: 5, seed: 7 });
  assert.equal(res.structuredContent.status, 'completed');
  assert.deepEqual(res.structuredContent.media_urls, ['https://cdn.example/v.mp4']);
});

test('generate with wait=false returns request id', async () => {
  const mcp = await connect(mockFetch().fetchImpl);
  const res = await mcp.callTool({ name: 'generate', arguments: { model_path: 'flux-2-pro', prompt: 'cat', wait: false } });
  assert.equal(res.structuredContent.request_id, 'r1');
});

test('API errors surface as tool errors', async () => {
  const mcp = await connect(mockFetch().fetchImpl);
  const res = await mcp.callTool({ name: 'generate', arguments: { model_path: 'bad/path' } });
  assert.equal(res.isError, true);
  assert.match(res.content[0].text, /422: prompt is required/);
});

test('unknown path model gives a helpful error', async () => {
  const mcp = await connect(mockFetch().fetchImpl);
  const res = await mcp.callTool({ name: 'generate', arguments: { model: 'kling-3-pro', prompt: 'x' } });
  assert.equal(res.isError, true);
  assert.match(res.content[0].text, /model_path/);
});

test('cancel and upload', async () => {
  const { calls, fetchImpl } = mockFetch();
  const mcp = await connect(fetchImpl);
  const c = await mcp.callTool({ name: 'cancel_generation', arguments: { request_id: 'r1' } });
  assert.equal(c.structuredContent.status, 'canceled');
  const dir = await mkdtemp(path.join(tmpdir(), 'ohf-'));
  const file = path.join(dir, 'ref.png');
  await writeFile(file, Buffer.from([1, 2, 3]));
  const u = await mcp.callTool({ name: 'upload_file', arguments: { path: file } });
  assert.equal(u.structuredContent.public_url, 'https://cdn.example/f.png');
  const put = calls.find((x) => x.method === 'PUT');
  assert.equal(put.headers.Authorization, undefined, 'API key must not be sent to storage');
  assert.equal(put.headers['x-amz-acl'], 'public-read');
});

test('readApiKey accepts both formats', () => {
  assert.equal(readApiKey({ HF_API_KEY: 'Key a:b' }), 'a:b');
  assert.equal(readApiKey({ HF_API_KEY_ID: 'a', HF_API_KEY_SECRET: 'b' }), 'a:b');
  assert.equal(readApiKey({}), null);
});
