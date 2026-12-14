# OpenHiggsfield MCP server

An [MCP](https://modelcontextprotocol.io) server that lets AI agents (Claude Desktop, Claude Code, Cursor, …) generate images and videos the same way [www.openhiggsfield.ai](https://www.openhiggsfield.ai) does: with your own Higgsfield API key against `https://api.higgsfield.ai`.

Not affiliated with Higgsfield.ai. Generations spend credits on **your** Higgsfield account.

## Tools

| Tool | What it does |
| --- | --- |
| `list_models` | The studio's image/video model catalog, settings and API paths (filter by `image` / `video`). |
| `generate` | Submit a generation by `model` id or explicit `model_path`, with `prompt`, `image_url`, `aspect_ratio`, `resolution`, `duration`, `generate_audio` and free-form `extra` fields. Waits for the result by default and returns media URLs. |
| `get_status` | Status and media URLs for a `request_id`. |
| `wait_for_result` | Poll until a run finishes or times out. |
| `cancel_generation` | Cancel a queued or running run. |
| `upload_file` | Upload a local image/video/audio file and get a `public_url` to use as a reference. |

## Use it as a Claude connector (remote URL)

A connector is a hosted MCP server that Claude reaches by URL.

1. **Host it** anywhere that runs Docker or Node 20+ (Render, Railway, Fly.io, a VPS…) with:
   - `HF_API_KEY`: your Higgsfield key (`id:secret`).
   - `MCP_ACCESS_TOKEN`: a long random secret. Generate one with
     `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"`.
   - Start command: `node http.mjs` (or build the included `Dockerfile` from this `mcp/` folder).
2. Your connector URL is `https://<your-host>/mcp/<MCP_ACCESS_TOKEN>`.
3. In Claude: **Settings → Connectors → Add custom connector**, name it *OpenHiggsfield*, paste the URL and add it.

Anyone with the URL can spend credits on your key, so keep it private and rotate `MCP_ACCESS_TOKEN` if it leaks. A client that can set headers may send its own key as `Authorization: Key id:secret` instead.
Remote tool calls wait at most `MCP_WAIT_SECONDS` (default 100) for a result; longer runs return a `request_id` that the agent finishes with `wait_for_result`.

Quick local try:

```sh
npm install
HF_API_KEY=id:secret MCP_ACCESS_TOKEN=$(node -e "console.log(require('crypto').randomBytes(24).toString('hex'))") npm run start:http
```

## Local setup (stdio)

Requires Node.js 20+. Create a key at <https://open.higgsfield.ai/api-keys>; it is the same `id:secret` key the website asks for.

```sh
cd mcp
npm install
```

### Claude Code

```sh
claude mcp add openhiggsfield --env HF_API_KEY=your-id:your-secret -- node /absolute/path/to/OpenHiggsfield/mcp/server.mjs
```

### Claude Desktop / Cursor (JSON config)

```json
{
  "mcpServers": {
    "openhiggsfield": {
      "command": "node",
      "args": ["/absolute/path/to/OpenHiggsfield/mcp/server.mjs"],
      "env": { "HF_API_KEY": "your-id:your-secret" }
    }
  }
}
```

Environment variables:

- `HF_API_KEY`: the full key (`id:secret`). Alternatively `HF_API_KEY_ID` + `HF_API_KEY_SECRET`.
- `HF_API_BASE_URL`: optional, defaults to `https://api.higgsfield.ai`.

## Notes

- Model paths marked `path_source: "site"` are the ones the website uses; `"docs"` come from Higgsfield's docs; `"unknown"` models (some Seedance, Kling 3.0 and Soul variants) need `model_path` from <https://open.higgsfield.ai/explore>.
- Input schemas differ per model. The common fields are sent snake_case; use `extra` to add or override anything (for example `{"image_urls": [...]}` or `{"seed": 7}`).
- The key is only sent to `api.higgsfield.ai`, never to the signed storage URL used by `upload_file`.

## Tests

```sh
npm test   # mocked API, no credits spent
```
