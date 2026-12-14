#!/usr/bin/env node
// Remote (Streamable HTTP) mode: host this and add its URL as a custom connector
// in Claude (Settings > Connectors > Add custom connector) or any MCP client.
//
//   MCP_ACCESS_TOKEN  required: secret that must appear in the URL path, /mcp/<token>,
//                     so only people you give the URL to can use (and spend) your key.
//   HF_API_KEY        the Higgsfield key used for calls. A client may instead send its own
//                     key as "Authorization: Key id:secret", which takes precedence.
//   PORT              default 3000.
import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { buildServer } from './server.mjs';
import { createClient, readApiKey } from './client.mjs';

const MAX_BODY = 1_000_000;

function sameSecret(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > MAX_BODY) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export function createHttpHandler({ accessToken, env = process.env, fetchImpl, waitSeconds = Number(env.MCP_WAIT_SECONDS) || 100 } = {}) {
  if (!accessToken) throw new Error('MCP_ACCESS_TOKEN must be set for remote mode.');
  const send = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };

  return async function handle(req, res) {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/health') return send(res, 200, { ok: true });
    const m = url.pathname.match(/^\/mcp\/([^/]+)\/?$/);
    if (!m || !sameSecret(decodeURIComponent(m[1]), accessToken)) return send(res, 404, { error: 'Not found' });
    if (req.method !== 'POST') return send(res, 405, { jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' }, id: null });

    let body;
    try { body = JSON.parse(await readBody(req)); } catch { return send(res, 400, { jsonrpc: '2.0', error: { code: -32700, message: 'Parse error' }, id: null }); }

    const auth = req.headers.authorization ?? '';
    const apiKey = /^Key\s+\S+/i.test(auth) ? auth.replace(/^Key\s+/i, '').trim() : readApiKey(env);
    const client = createClient({ apiKey, baseUrl: env.HF_API_BASE_URL || undefined, ...(fetchImpl ? { fetchImpl } : {}) });
    const server = buildServer({ client, defaultWaitSeconds: waitSeconds });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => { transport.close(); server.close(); });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, body);
    } catch (err) {
      console.error('[openhiggsfield-mcp]', err?.message ?? err);
      if (!res.headersSent) send(res, 500, { jsonrpc: '2.0', error: { code: -32603, message: 'Internal error' }, id: null });
    }
  };
}

const isMain = (() => {
  try { return !!process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url); } catch { return false; }
})();
if (isMain) {
  const accessToken = process.env.MCP_ACCESS_TOKEN;
  if (!accessToken || accessToken.length < 24) {
    console.error('Set MCP_ACCESS_TOKEN to a long random secret (24+ chars), e.g.:\n  node -e "console.log(require(\'crypto\').randomBytes(24).toString(\'hex\'))"');
    process.exit(1);
  }
  if (!readApiKey()) console.error('[openhiggsfield-mcp] HF_API_KEY not set: clients must send "Authorization: Key id:secret".');
  const port = Number(process.env.PORT) || 3000;
  http.createServer(createHttpHandler({ accessToken })).listen(port, () => {
    console.error(`[openhiggsfield-mcp] listening on :${port}  connector URL: https://<your-host>/mcp/<MCP_ACCESS_TOKEN>`);
  });
}
