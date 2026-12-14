// Model catalog mirrored from the OpenHiggsfield studio (www.openhiggsfield.ai).
//
// `paths` maps an operation to its Higgsfield API endpoint path
// (POST https://api.higgsfield.ai/<path>). Paths marked `source: "site"` are the
// ones the studio itself ships; `source: "docs"` paths come from Higgsfield's
// public documentation. Models with no known path are still listed so callers
// can look the endpoint up at https://open.higgsfield.ai/explore and pass it to
// the `generate` tool as `model_path`.

const IMAGE_ASPECTS = ['auto', '1:1', '4:3', '3:4', '16:9', '9:16'];
const VIDEO_ASPECTS = ['16:9', '9:16', '1:1'];
const SEEDANCE_ASPECTS = ['16:9', '4:3', '1:1', '3:4', '9:16', '21:9'];

const enumOf = (values, dflt) => ({ type: 'enum', values, default: dflt });
const range = (min, max, dflt) => ({ type: 'range', min, max, default: dflt });
const bool = (dflt) => ({ type: 'boolean', default: dflt });

function t2v(path) {
  return path.endsWith('/text-to-video')
    ? { text: path, image: path.replace(/\/text-to-video$/, '/image-to-video') }
    : { text: path };
}

function image(id, label, paths, source = 'site') {
  return {
    id, label, surface: 'image', paths, source,
    settings: { aspect_ratio: enumOf(IMAGE_ASPECTS, '1:1'), resolution: enumOf(['1k', '2k', '4k'], '1k') },
  };
}

function video(id, label, paths, source = 'site') {
  return {
    id, label, surface: 'video', paths, source,
    settings: {
      aspect_ratio: enumOf(VIDEO_ASPECTS, '16:9'),
      resolution: enumOf(['720p', '1080p'], '720p'),
      duration: range(4, 10, 5),
    },
  };
}

const SOUL = {
  aspect_ratio: enumOf(['9:16', '16:9', '4:3', '3:4', '1:1', '2:3', '3:2'], '1:1'),
  resolution: enumOf(['720p', '1080p'], '720p'),
  batch_size: enumOf(['1', '4'], '1'),
  enhance_prompt: bool(false),
};
const SEEDANCE_2 = { aspect_ratio: enumOf(SEEDANCE_ASPECTS, '16:9'), duration: range(4, 15, 5), generate_audio: bool(true) };
const SEEDANCE_25_COMMON = {
  resolution: enumOf(['480p', '720p'], '720p'),
  generate_audio: bool(true),
  output_format: enumOf(['mp4', 'mov'], 'mp4'),
};
const KLING_3 = {
  aspect_ratio: enumOf(['16:9', '9:16', '1:1'], '16:9'),
  duration: range(3, 15, 5),
  sound: bool(true),
  cfg_scale: range(0, 1, 0.5),
  multi_shots: bool(false),
};
const KLING_MOTION = { keep_original_sound: bool(true), character_orientation: enumOf(['video', 'image'], 'video') };

export const MODELS = [
  { id: 'soul-2', label: 'Soul 2', surface: 'image', paths: { text: 'higgsfield-ai/soul/v2/standard' }, source: 'docs', settings: SOUL },
  { id: 'soul-cinema', label: 'Soul Cinema', surface: 'image', paths: {}, source: 'unknown', settings: SOUL },
  {
    id: 'seedance-2.5', label: 'Seedance 2.5', surface: 'video', source: 'docs',
    paths: t2v('bytedance/seedance-2.5/text-to-video'),
    settings: { aspect_ratio: enumOf(SEEDANCE_ASPECTS, '16:9'), duration: range(4, 30, 5), ...SEEDANCE_25_COMMON },
  },
  { id: 'seedance-2.5-edit', label: 'Seedance 2.5 Edit', surface: 'video', paths: {}, source: 'unknown', settings: SEEDANCE_25_COMMON },
  { id: 'seedance-2.5-extend', label: 'Seedance 2.5 Extend', surface: 'video', paths: {}, source: 'unknown', settings: { duration: range(4, 30, 5), ...SEEDANCE_25_COMMON } },
  {
    id: 'seedance-2', label: 'Seedance 2.0', surface: 'video', source: 'docs',
    paths: { text: 'bytedance/seedance-2.0/text-to-video' },
    settings: { ...SEEDANCE_2, resolution: enumOf(['480p', '720p', '1080p', '4k'], '720p') },
  },
  { id: 'seedance-2-fast', label: 'Seedance 2.0 Fast', surface: 'video', paths: {}, source: 'unknown', settings: { ...SEEDANCE_2, resolution: enumOf(['480p', '720p'], '720p') } },
  { id: 'seedance-2-mini', label: 'Seedance 2.0 Mini', surface: 'video', paths: {}, source: 'unknown', settings: { ...SEEDANCE_2, resolution: enumOf(['480p', '720p'], '720p') } },
  {
    id: 'kling-3-turbo', label: 'Kling 3.0 Turbo', surface: 'video', paths: {}, source: 'unknown',
    settings: { aspect_ratio: enumOf(['16:9', '9:16', '1:1'], '16:9'), resolution: enumOf(['720p', '1080p'], '720p'), duration: range(3, 15, 5) },
  },
  { id: 'kling-3-std', label: 'Kling 3.0 Standard', surface: 'video', paths: {}, source: 'unknown', settings: KLING_3 },
  { id: 'kling-3-pro', label: 'Kling 3.0 Pro', surface: 'video', paths: {}, source: 'unknown', settings: KLING_3 },
  { id: 'kling-3-4k', label: 'Kling 3.0 4K', surface: 'video', paths: {}, source: 'unknown', settings: KLING_3 },
  { id: 'kling-3-motion-std', label: 'Kling 3.0 Motion Control', surface: 'video', paths: {}, source: 'unknown', settings: KLING_MOTION },
  { id: 'kling-3-motion-pro', label: 'Kling 3.0 Motion Control Pro', surface: 'video', paths: {}, source: 'unknown', settings: KLING_MOTION },
  image('flux-2', 'Flux 2', { text: 'flux-2-pro' }),
  image('grok-imagine-2', 'Grok Imagine 2.0', { text: 'xai/grok-imagine-image-2.0' }),
  image('ideogram-4', 'Ideogram 4.0', { text: 'ideogram/v4.0' }),
  image('recraft-4.1', 'Recraft 4.1', { text: 'recraft/v4.1/text-to-image' }),
  image('qwen-image-3', 'Qwen Image 3', { text: 'alibaba/qwen-image-3/text-to-image' }),
  image('z-image-turbo', 'Z-Image Turbo', { text: 'z-image/turbo' }),
  video('wan-3', 'Wan 3.0', t2v('alibaba/wan-3.0/text-to-video')),
  video('wan-3-prime', 'Wan 3.0 Prime', t2v('alibaba/wan-3.0-prime/text-to-video')),
  video('wan-2.7', 'Wan 2.7', t2v('wan/v2.7/text-to-video')),
  video('wan-2.6', 'Wan 2.6', t2v('wan/v2.6/text-to-video')),
  video('flux-3', 'Flux 3', t2v('blackforestlabs/flux-3/text-to-video')),
  video('minimax-h3', 'MiniMax H3', t2v('minimax/h3/text-to-video')),
  video('minimax-hailuo-2.3', 'MiniMax Hailuo 2.3', t2v('minimax/hailuo-2.3/standard/text-to-video')),
  video('happy-horse-1', 'Happy Horse 1.0', t2v('alibaba/happy-horse/text-to-video')),
  video('happy-horse-1.1', 'Happy Horse 1.1', t2v('alibaba/happy-horse/v1.1/text-to-video')),
  video('kling-2.6', 'Kling 2.6', t2v('kling-video/v2.6/pro/text-to-video')),
  video('kling-2.5', 'Kling 2.5', { image: 'kling-video/v2.5-turbo/standard/image-to-video' }),
  video('kling-o3', 'Kling O3', { firstLast: 'kling-video/o3/first-last-frame' }),
  video('kling-o1', 'Kling O1 (Omni)', { firstLast: 'kling-video/omni/first-last-frame' }),
  video('ltx-2.5-fast', 'LTX 2.5 Fast', t2v('lightricks/ltx-2.5/text-to-video/fast')),
  video('ltx-2.5-pro', 'LTX 2.5 Pro', t2v('lightricks/ltx-2.5/text-to-video/pro')),
  video('grok-imagine-video-1.5', 'Grok Imagine Video 1.5', { reference: 'xai/grok-imagine-video/v1.5/reference-to-video' }),
  video('pixverse-6', 'PixVerse 6', t2v('pixverse/v6/text-to-video')),
  video('dop', 'DoP', { image: 'higgsfield-ai/dop/lite' }),
];

export function findModel(id) {
  return MODELS.find((m) => m.id === id) ?? null;
}

// Pick the endpoint for a catalog model given which inputs the caller supplied.
export function resolvePath(model, { hasImage = false, hasEndImage = false } = {}) {
  const p = model.paths;
  if (hasEndImage && p.firstLast) return p.firstLast;
  if (hasImage && p.image) return p.image;
  if (p.text) return p.text;
  return p.image ?? p.firstLast ?? p.reference ?? null;
}
