import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createHttpHandler } from '../http.mjs';

const TOKEN = 'ab/c+d='.repeat(5);

async function start(fetchImpl) {
  const srv = http.createServer(createHttpHandler({ accessToken: TOKEN, env: { HF_API_KEY: 'server:key' }, fetchImpl }));
  await new Promise((r) => srv.listen(0, r));
  return { srv, base: `http://127.0.0.1:${srv.address().port}` };
}

test('remote connector: tools work over HTTP with the token URL', async () => {
  const seen = [];
  const fetchImpl = async (url, init) => { seen.push(init.headers.Authorization); return new Response(JSON.stringify({ request_id: 'r9', status: 'queued' }), { status: 200 }); };
  const { srv, base } = await start(fetchImpl);
  try {
    const c = new Client({ name: 't', version: '0' });
    await c.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp/${TOKEN}`)));
    const { tools } = await c.listTools();
    assert.equal(tools.length, 6);
    const r = await c.callTool({ name: 'generate', arguments: { model: 'flux-2', prompt: 'x', wait: false } });
    assert.equal(r.structuredContent.request_id, 'r9');
    assert.deepEqual(seen, ['Key server:key']);
    await c.close();
  } finally { srv.close(); }
});

test('remote connector: wrong token is rejected', async () => {
  const { srv, base } = await start(async () => { throw new Error('should not call API'); });
  try {
    const res = await fetch(`${base}/mcp/wrong`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    assert.equal(res.status, 404);
    assert.equal((await fetch(`${base}/health`)).status, 200);
  } finally { srv.close(); }
});
