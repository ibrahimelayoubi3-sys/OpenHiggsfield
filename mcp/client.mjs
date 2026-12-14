// Minimal client for the Higgsfield REST API used by www.openhiggsfield.ai.
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const TERMINAL = new Set(['completed', 'failed', 'nsfw', 'canceled']);

const MIME = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4',
};

export class HiggsfieldError extends Error {
  constructor(message, status, body) {
    super(message);
    this.name = 'HiggsfieldError';
    this.status = status;
    this.body = body;
  }
}

export function readApiKey(env = process.env) {
  if (env.HF_API_KEY) return env.HF_API_KEY.trim().replace(/^Key\s+/i, '');
  if (env.HF_API_KEY_ID && env.HF_API_KEY_SECRET) return `${env.HF_API_KEY_ID.trim()}:${env.HF_API_KEY_SECRET.trim()}`;
  return null;
}

export function createClient({ apiKey, baseUrl = 'https://api.higgsfield.ai', fetchImpl = globalThis.fetch } = {}) {
  const base = baseUrl.replace(/\/+$/, '');

  async function call(method, urlPath, body) {
    if (!apiKey) throw new HiggsfieldError('No Higgsfield API key configured. Set HF_API_KEY (copy it from https://open.higgsfield.ai/api-keys).', 401);
    const res = await fetchImpl(`${base}/${urlPath.replace(/^\/+/, '')}`, {
      method,
      headers: { Authorization: `Key ${apiKey}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let data;
    try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text.slice(0, 2000) }; }
    if (!res.ok) {
      const detail = data?.detail ?? data?.error ?? data?.message ?? data?.raw ?? res.statusText;
      const msg = typeof detail === 'string' ? detail : JSON.stringify(detail);
      throw new HiggsfieldError(`Higgsfield API ${res.status}: ${msg}`, res.status, data);
    }
    return data;
  }

  const enc = (id) => encodeURIComponent(String(id));

  return {
    submit: (modelPath, input) => call('POST', modelPath, input),
    status: (requestId) => call('GET', `requests/${enc(requestId)}/status`),
    cancel: (requestId) => call('POST', `requests/${enc(requestId)}/cancel`),

    async waitFor(requestId, { timeoutMs = 600_000, intervalMs = 3_000, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
      const started = Date.now();
      let delay = intervalMs;
      for (;;) {
        const s = await this.status(requestId);
        if (TERMINAL.has(s?.status)) return { ...s, timedOut: false };
        if (Date.now() - started + delay > timeoutMs) return { ...s, timedOut: true };
        await sleep(delay);
        delay = Math.min(Math.round(delay * 1.5), 15_000);
      }
    },

    async uploadFile(filePath, contentType) {
      const type = contentType ?? MIME[path.extname(filePath).toLowerCase()];
      if (!type) throw new HiggsfieldError(`Cannot infer content type for ${filePath}; pass content_type.`, 400);
      const bytes = await readFile(filePath);
      const ticket = await call('POST', 'files/generate-upload-url', { content_type: type });
      if (!ticket?.upload_url || !ticket?.public_url) throw new HiggsfieldError('Upload URL response was missing upload_url or public_url.', 502, ticket);
      // Signed storage request: send only the returned headers, never the API key.
      const put = await fetchImpl(ticket.upload_url, {
        method: 'PUT',
        headers: { 'Content-Type': type, ...(ticket.upload_headers ?? {}) },
        body: bytes,
      });
      if (!put.ok) throw new HiggsfieldError(`Upload failed with HTTP ${put.status}.`, put.status);
      return { public_url: ticket.public_url, content_type: type, bytes: bytes.length };
    },
  };
}

// Pull media URLs out of a status payload regardless of image/video shape.
export function mediaUrls(status) {
  const urls = [];
  for (const img of status?.images ?? []) if (img?.url) urls.push(img.url);
  if (status?.video?.url) urls.push(status.video.url);
  for (const v of status?.videos ?? []) if (v?.url) urls.push(v.url);
  return urls;
}
