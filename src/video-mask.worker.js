import { ALL_FORMATS, BlobSource, Input } from 'mediabunny';
import { encodeMaskFile, quantizeLogit } from '../vendor/video-mask/mask';
import { holdFrame, loadSam2, maskIsEmpty, paintMask, trackObject } from '../vendor/video-mask/sam2/index';

let source;
let held;
let ready;

function checkRuntime(kind) {
  if (kind === 'image' ? !self.VideoFrame : !self.VideoDecoder) throw new Error('mask-gpu-unavailable');
  ready ??= (async () => {
    if (!self.isSecureContext || !navigator.gpu) throw new Error('mask-gpu-unavailable');
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter?.features.has('shader-f16')) throw new Error('mask-gpu-unavailable');
  })();
  return ready;
}

async function openSource(id, blob, kind) {
  if (source && source.id === id) return source;
  source?.input?.dispose();
  source?.image?.close();
  source = null;
  held = null;
  if (kind === 'image') {
    const image = await createImageBitmap(blob).catch(() => { throw new Error('mask-image-unavailable'); });
    return source = { id, image, width: image.width, height: image.height, first: 0 };
  }
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !await track.canDecode()) throw new Error('mask-video-unavailable');
    const [width, height, first] = await Promise.all([
      track.getDisplayWidth(), track.getDisplayHeight(), track.getFirstTimestamp(),
    ]);
    source = { id, input, track, width, height, first };
    return source;
  } catch (issue) {
    input.dispose();
    throw issue;
  }
}

const fieldFrom = (mask) => Int8Array.from(mask.logits, quantizeLogit);

async function loadModel(modelId, report) {
  let phase;
  try {
    return await loadSam2(modelId, { onProgress: (progress) => {
      phase = progress.phase;
      report(progress);
    } });
  } catch (issue) {
    if (phase !== 'compile' && /network|fetch|came to .* bytes/i.test(issue.message)) {
      throw new Error('mask-download-error', { cause: issue });
    }
    throw issue;
  }
}

async function processRequest({ operation, modelId, fileId, kind, blob, seedTime, points, strokes, range, blockFrames }, report) {
  await checkRuntime(kind);
  const { track, image, width, height, first: firstImage } = await openSource(fileId, blob, kind);
  const model = await loadModel(modelId, report);
  const correct = (mask) => paintMask(mask, strokes, width / height);
  if (image) {
    if (held?.model !== model || held.fileId !== fileId || !model.holding) {
      const frame = new VideoFrame(image, { timestamp: 0 });
      try { await model.hold(frame, 0); }
      finally { frame.close(); }
      held = { model, fileId, timestamp: 0 };
    }
    const mask = correct(await model.preview(points));
    const field = fieldFrom(mask);
    const present = !maskIsEmpty(mask);
    if (operation === 'preview') return { value: { field, size: mask.size, present }, transfer: [field.buffer] };
    if (!present) throw new Error('mask-empty');
    const block = encodeMaskFile({
      gridWidth: mask.size, gridHeight: mask.size, width, height, frameRate: range.rate,
      recipe: { model: model.model.repo, source: fileId, first: 0, seedFrame: 0, points, strokes },
    }, [{ field, score: mask.score, iou: mask.iou }]);
    return { value: { first: 0, rate: range.rate, count: 1, blocks: [block], blockFrames, still: true } };
  }
  if (operation === 'preview') {
    const timestamp = Math.max(firstImage, seedTime);
    if (held?.model !== model || held.timestamp !== timestamp || held.fileId !== fileId || !model.holding) {
      await holdFrame(model, { track, timestamp });
      held = { model, fileId, timestamp };
    }
    const mask = correct(await model.preview(points));
    const field = fieldFrom(mask);
    return { value: { field, size: mask.size, present: !maskIsEmpty(mask) }, transfer: [field.buffer] };
  }

  held = null;
  const { first, rate, count } = range;
  const timestamps = Array.from({ length: count }, (_, index) => Math.max(firstImage, first + index / rate));
  const seedIndex = Math.max(0, Math.min(count - 1, Math.round((seedTime - first) * rate)));
  const blocks = new Array(Math.ceil(count / blockFrames));
  const pending = new Map();
  let processed = 0;
  let lastReport = -Infinity;

  function writeBlock(block, frames) {
    blocks[block] = encodeMaskFile({
      gridWidth: model.maskSize, gridHeight: model.maskSize, width, height, frameRate: rate,
      recipe: {
        model: model.model.repo, source: fileId, first: Math.round(first * rate) + block * blockFrames,
        seedFrame: Math.round(seedTime * rate), points, strokes,
      },
    }, frames);
    pending.delete(block);
  }

  report({ phase: 'track', processed: 0, total: count });
  model.reset();
  try {
    await trackObject(model, {
      track, timestamps, points, seedIndex, correct,
      onMask(index, mask) {
        const block = Math.floor(index / blockFrames);
        const at = index % blockFrames;
        if (!pending.has(block)) pending.set(block, {
          frames: Array(Math.min(blockFrames, count - block * blockFrames)).fill(null), done: 0,
        });
        const entry = pending.get(block);
        if (index === seedIndex && maskIsEmpty(mask)) throw new Error('mask-empty');
        entry.frames[at] = mask.score > 0 && !maskIsEmpty(mask)
          ? { field: fieldFrom(mask), score: mask.score, iou: mask.iou } : null;
        entry.done += 1;
        if (entry.done === entry.frames.length) writeBlock(block, entry.frames);
        processed += 1;
        if (performance.now() - lastReport >= 95) {
          lastReport = performance.now();
          report({ phase: 'track', processed, total: count });
        }
      },
    });
    for (let block = 0; block < blocks.length; block++) {
      if (blocks[block]) continue;
      writeBlock(block, pending.get(block)?.frames ?? Array(Math.min(blockFrames, count - block * blockFrames)).fill(null));
    }
  } finally {
    model.reset();
  }
  report({ phase: 'track', processed: count, total: count });
  return { value: { first, rate, count, blocks, blockFrames } };
}

self.addEventListener('message', async ({ data }) => {
  if (data?.channel !== 'videonodes-mask' || !['preview', 'track'].includes(data.operation)) return;
  const respond = (payload, transfer = []) => self.postMessage({ channel: 'videonodes-mask', ...payload }, transfer);
  const report = (progress) => respond({ progress });
  try {
    const { value, transfer = [] } = await processRequest(data, report);
    respond({ value }, transfer);
  } catch (issue) {
    const error = issue.message || String(issue);
    if (!error.startsWith('mask-')) console.error('VideoNodes Studio SAM 2.1', issue);
    respond({ error: error.startsWith('mask-') ? error : 'mask-runtime-error' });
  }
});
