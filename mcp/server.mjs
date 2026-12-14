#!/usr/bin/env node
// OpenHiggsfield MCP server: generate images and videos through the Higgsfield
// API that powers www.openhiggsfield.ai, from any MCP client.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { MODELS, findModel, resolvePath } from './catalog.mjs';
import { createClient, mediaUrls, readApiKey, TERMINAL } from './client.mjs';

export function buildServer({
  client = createClient({ apiKey: readApiKey(), baseUrl: process.env.HF_API_BASE_URL || undefined }),
  defaultWaitSeconds = 600,
} = {}) {
  const server = new McpServer({ name: 'openhiggsfield', version: '0.1.0' });

  const ok = (data) => ({ content: [{ type: 'text', text: JSON.stringify(data, null, 2) }], structuredContent: data });
  const fail = (err) => ({ isError: true, content: [{ type: 'text', text: err?.message ?? String(err) }] });
  const guard = (fn) => async (args) => { try { return ok(await fn(args)); } catch (err) { return fail(err); } };

  function summarize(status) {
    return {
      request_id: status?.request_id,
      status: status?.status,
      media_urls: mediaUrls(status),
      ...(status?.timedOut ? { timed_out: true, note: 'Still running. Call wait_for_result or get_status again with this request_id.' } : {}),
      raw: status,
    };
  }

  server.registerTool('list_models', {
    title: 'List models',
    description: 'List the image and video models offered on openhiggsfield.ai, with their settings and Higgsfield API endpoint paths. Models whose path is unknown can still be used by passing the endpoint from https://open.higgsfield.ai/explore as model_path to generate.',
    inputSchema: { surface: z.enum(['image', 'video']).optional().describe('Only list image or video models.') },
    annotations: { readOnlyHint: true },
  }, guard(async ({ surface }) => ({
    models: MODELS.filter((m) => !surface || m.surface === surface).map((m) => ({
      id: m.id, label: m.label, surface: m.surface, paths: m.paths, path_source: m.source, settings: m.settings,
    })),
  })));

  server.registerTool('generate', {
    title: 'Generate image or video',
    description: [
      'Submit an image or video generation to Higgsfield (the backend used by openhiggsfield.ai). This spends credits on the caller\'s Higgsfield account.',
      'Give either `model` (an id from list_models) or `model_path` (any Higgsfield endpoint path, e.g. "bytedance/seedance-2.0/text-to-video").',
      'Common fields are sent snake_case; input schemas differ per model, so use `extra` to add or override any field.',
      'By default waits for the result and returns media URLs; set wait=false to return the request_id immediately.',
    ].join(' '),
    inputSchema: {
      model: z.string().optional().describe('Model id from list_models, e.g. "seedance-2.5" or "flux-2".'),
      model_path: z.string().optional().describe('Explicit Higgsfield endpoint path. Overrides the path chosen from `model`.'),
      prompt: z.string().optional(),
      image_url: z.string().url().optional().describe('Start/reference image (use upload_file for local files).'),
      end_image_url: z.string().url().optional().describe('End frame for first-last-frame models.'),
      aspect_ratio: z.string().optional(),
      resolution: z.string().optional(),
      duration: z.number().optional().describe('Seconds (video).'),
      generate_audio: z.boolean().optional(),
      extra: z.record(z.string(), z.unknown()).optional().describe('Additional or overriding request body fields.'),
      wait: z.boolean().default(true),
      timeout_seconds: z.number().int().min(5).max(1800).default(defaultWaitSeconds),
    },
  }, guard(async (args) => {
    const model = args.model ? findModel(args.model) : null;
    if (args.model && !model && !args.model_path) throw new Error(`Unknown model "${args.model}". Call list_models to see ids.`);
    const modelPath = args.model_path ?? (model && resolvePath(model, { hasImage: !!args.image_url, hasEndImage: !!args.end_image_url }));
    if (!modelPath) throw new Error(model ? `No known API path for "${model.id}". Find its endpoint on https://open.higgsfield.ai/explore and pass it as model_path.` : 'Pass model or model_path.');

    const input = {};
    for (const key of ['prompt', 'image_url', 'end_image_url', 'aspect_ratio', 'resolution', 'duration', 'generate_audio']) {
      if (args[key] !== undefined) input[key] = args[key];
    }
    Object.assign(input, args.extra ?? {});

    const submitted = await client.submit(modelPath, input);
    const requestId = submitted?.request_id;
    if (!args.wait || !requestId) return { model_path: modelPath, input, ...submitted };
    const final = await client.waitFor(requestId, { timeoutMs: args.timeout_seconds * 1000 });
    return { model_path: modelPath, ...summarize(final) };
  }));

  server.registerTool('get_status', {
    title: 'Get generation status',
    description: 'Check a Higgsfield generation by request_id. Returns status (queued, in_progress, completed, failed, nsfw, canceled) and media URLs when completed.',
    inputSchema: { request_id: z.string() },
    annotations: { readOnlyHint: true },
  }, guard(async ({ request_id }) => summarize(await client.status(request_id))));

  server.registerTool('wait_for_result', {
    title: 'Wait for generation',
    description: 'Poll a generation until it finishes or the timeout passes, then return its status and media URLs.',
    inputSchema: { request_id: z.string(), timeout_seconds: z.number().int().min(5).max(1800).default(defaultWaitSeconds) },
    annotations: { readOnlyHint: true },
  }, guard(async ({ request_id, timeout_seconds }) => summarize(await client.waitFor(request_id, { timeoutMs: timeout_seconds * 1000 }))));

  server.registerTool('cancel_generation', {
    title: 'Cancel generation',
    description: 'Ask Higgsfield to cancel a queued or running generation. Stopping polling alone does not cancel it.',
    inputSchema: { request_id: z.string() },
    annotations: { destructiveHint: true },
  }, guard(async ({ request_id }) => {
    const res = await client.cancel(request_id);
    return { request_id, ...res };
  }));

  server.registerTool('upload_file', {
    title: 'Upload reference file',
    description: 'Upload a local image, video or audio file to Higgsfield storage and return a public_url to use as image_url (or in extra) for generate.',
    inputSchema: {
      path: z.string().describe('Absolute path to a local file.'),
      content_type: z.string().optional().describe('MIME type; inferred from the extension when omitted.'),
    },
  }, guard(async ({ path, content_type }) => client.uploadFile(path, content_type)));

  return server;
}

export { TERMINAL };

const isMain = (() => {
  try { return !!process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url); } catch { return false; }
})();
if (isMain) {
  if (!readApiKey()) console.error('[openhiggsfield-mcp] Warning: HF_API_KEY is not set; generation tools will fail until it is.');
  await buildServer().connect(new StdioServerTransport());
}
