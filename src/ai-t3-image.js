import { fetchAi, withT3Rpc } from './ai-t3';
import { encodeImage, validateAiImageRequest } from './ai-image-transport';
import { localizedError } from './i18n';
import { maxAiImageGallery } from './ai-image-settings';

const terminal = new Set(['completed', 'interrupted', 'failed', 'cancelled', 'rolled_back']);
const imageType = /^image\/(?:png|jpeg|webp|gif|avif)$/i;
const imageExtension = /\.(?:png|jpe?g|webp|gif|avif)$/i;
const nativeImageTools = new Set(['image_gen.imagegen', 'image_gen', 'imagegen']);
const imageTools = new Set([...nativeImageTools, 'functions.exec', 'exec']);
const inlineImage = /^data:image\/(?:png|jpeg|webp|gif|avif);base64,[A-Za-z0-9+/]+={0,2}$/i;
const signedAsset = /^\/api\/assets\/[\w.-]+\/[^/\\?#\s]+$/;
const maxDownload = 32 * 1024 * 1024;
const maxInlineLength = Math.ceil(maxDownload / 3) * 4 + 128;
const unavailableMarker = 'VIDEONODES_IMAGE_TOOL_UNAVAILABLE';
const wait = (signal) => new Promise((resolve, reject) => {
  if (signal.aborted) return reject(signal.reason);
  const timer = setTimeout(() => {
    signal.removeEventListener('abort', abort);
    resolve();
  }, 1250);
  function abort() {
    clearTimeout(timer);
    reject(signal.reason);
  }
  signal.addEventListener('abort', abort, { once: true });
});

function dataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export function referenceAttachment(source, index) {
  const [header, bytes] = source.split(',', 2);
  const mimeType = header.slice(5, header.indexOf(';'));
  const extension = mimeType.split('/')[1];
  return {
    type: 'image', name: `reference-${index + 1}.${extension}`, mimeType,
    dataUrl: source, sizeBytes: Math.floor(bytes.length * 3 / 4) - (bytes.match(/=+$/)?.[0].length ?? 0),
  };
}

function localImagePath(value, generatedOnly) {
  if (typeof value !== 'string' || value.length > 1024) return null;
  const path = value.trim().replaceAll('\\', '/').replace(/^file:\/\/\/(?:localhost\/)?/i, '/')
    .replace(/^\/(?=[a-z]:\/)/i, '');
  if (!/^(?:[a-z]:\/|~\/|\/(?!\/))/i.test(path) || !imageExtension.test(path)
    || /[\u0000-\u001f]/.test(path) || path.split('/').some((part) => part === '..')) return null;
  return !generatedOnly || /\/generated[_-]images\//i.test(path) ? path : null;
}

function assistantImagePaths(text) {
  if (typeof text !== 'string') return [];
  const paths = [];
  // T3 Code adds angle-bracket Markdown destinations for native Codex image results.
  for (const match of text.matchAll(/\[[^\]\n]*\]\(\s*(?:<([^>\n]+)>|([^\s)]+))\s*\)/g)) {
    try { paths.push(decodeURIComponent(match[1] ?? match[2])); } catch { }
  }
  // Some Codex runtimes only give the generated file path in code formatting.
  for (const match of text.matchAll(/\x60([^\x60\n]{1,1024})\x60/g)) paths.push(match[1]);
  // The tool may report a saved path as plain text, including Windows paths with spaces.
  for (const match of text.matchAll(/(?:^|[\s\x60"'])((?:[a-z]:[\\/]|~[\\/]|\/(?!\/))[^\r\n\x60"'<>]{0,950}?[\\/]generated[_-]images[\\/][^\r\n\x60"'<>]{1,950}?\.(?:png|jpe?g|webp|gif|avif))(?=$|[\s.,;\x60"')>])/gi)) {
    paths.push(match[1]);
  }
  return paths;
}

function toolImageSource(item) {
  if (!item) return null;
  let source;
  if (item.type === 'image' && typeof item.data === 'string' && imageType.test(item.mimeType)) {
    if (item.data.length > maxInlineLength) return null;
    source = `data:${item.mimeType.toLowerCase()};base64,${item.data}`;
  } else if (['input_image', 'inputImage', 'output_image'].includes(item.type)) {
    source = item.imageUrl ?? item.image_url;
  }
  return typeof source === 'string' && source.length <= maxInlineLength && inlineImage.test(source) ? source : null;
}

function runItems(projection, runId) {
  return [...(projection.turnItems ?? []), ...(projection.visibleTurnItems ?? []).map((row) => row.item)]
    .filter((item) => item?.runId === runId);
}

function resultError(projection, runId, status) {
  const items = runItems(projection, runId);
  const missingImageTool = (entry) => entry.text?.trim() === unavailableMarker;
  const unavailable = items.some((item) => item.type === 'assistant_message' && missingImageTool(item))
    || projection.messages?.some((entry) => entry.role === 'assistant' && entry.runId === runId && missingImageTool(entry));
  const mcpFailed = items.some((item) => item.type === 'system_notice'
    && /^MCP server t3-code(?:-direct)? failed to start\.?$/i.test(item.title ?? ''));
  if (unavailable && mcpFailed) {
    return localizedError('A Codex beépített képgeneráló eszköze ebben a munkamenetben nem érhető el. A T3 Code belső MCP-kapcsolata is hibát jelzett. Részletek a VideoNodes Studio · Image generation beszélgetésben.');
  }
  if (unavailable) {
    return localizedError('A Codex képgeneráló eszköze ebben a munkamenetben nem érhető el. Ellenőrizd a Codex beállításait a T3 Code-ban.');
  }
  if (mcpFailed) {
    return localizedError('A T3 Code belső MCP-kapcsolata nem indult el, és a feladat kép nélkül zárult. Részletek a VideoNodes Studio · Image generation beszélgetésben.');
  }
  if (status !== 'completed') {
    return localizedError('A T3 Code képgenerálási feladata sikertelenül fejeződött be. Részletek a T3 Code beszélgetésében.');
  }
  return localizedError('A T3 Code feladata kép nélkül fejeződött be. A VideoNodes Studio · Image generation beszélgetésben láthatod a szolgáltató válaszát.');
}

async function imageResources(rpc, threadId, projection, runId, restoredItems) {
  const resources = new Map();
  const addPath = (value, generatedOnly) => {
    const path = localImagePath(value, generatedOnly);
    if (path) resources.set(path, { _tag: 'media-file', threadId, path, hostOnly: true });
  };
  const items = new Map();
  for (const item of runItems(projection, runId)) {
    if (!items.has(item.id) || item.output !== undefined) items.set(item.id, item);
  }
  for (const candidate of items.values()) {
    if (candidate.type !== 'dynamic_tool' || !imageTools.has(candidate.toolName)) continue;
    let output = candidate.output;
    if (candidate.outputOmitted && candidate.id) {
      if (!restoredItems.has(candidate.id)) {
        const detail = await rpc.call('orchestration.getTurnItem', { threadId, itemId: candidate.id }).catch(() => null);
        if (detail?.item?.output !== undefined) restoredItems.set(candidate.id, detail.item.output);
      }
      output = restoredItems.get(candidate.id) ?? output;
    }
    if (output?.status === 'completed') addPath(output.savedPath, !nativeImageTools.has(candidate.toolName));
    const content = Array.isArray(output) ? output : output?.content ?? output?.output;
    if (!Array.isArray(content)) continue;
    for (const part of content) {
      const source = toolImageSource(part);
      if (source) resources.set(source, { source });
      if (typeof part?.text === 'string') {
        for (const path of assistantImagePaths(part.text)) addPath(path, true);
      }
    }
  }
  for (const message of projection.messages ?? []) {
    if (message.role !== 'assistant' || message.runId !== runId) continue;
    for (const image of message.attachments ?? []) {
      if (image.type === 'image' && typeof image.id === 'string' && imageType.test(image.mimeType)) {
        resources.set(image.id, { _tag: 'attachment', attachmentId: image.id, disposition: 'inline' });
      }
    }
    for (const path of assistantImagePaths(message.text)) addPath(path, true);
  }
  return [...resources.values()].slice(0, maxAiImageGallery);
}

async function readImageAsset(rpc, origin, resource, signal) {
  if (resource.source) return resource.source;
  const { relativeUrl } = await rpc.call('assets.createUrl', { resource });
  if (!signedAsset.test(relativeUrl ?? '')) return null;
  const url = new URL(relativeUrl, origin);
  if (url.origin !== origin || !signedAsset.test(url.pathname) || url.search || url.hash) return null;
  const response = await fetchAi(url, { signal });
  if (!response.ok || !imageType.test(response.headers.get('Content-Type')?.split(';')[0].trim() ?? '')
    || Number(response.headers.get('Content-Length')) > maxDownload) return null;
  const blob = await response.blob();
  if (!blob.size || blob.size > maxDownload) return null;
  return dataUrl(blob);
}

async function collectImages(rpc, origin, threadId, result, format, aspectRatio, signal) {
  let projection = result.projection;
  let foundResult = false;
  const restoredItems = new Map();
  for (let attempt = 0; attempt < 4; attempt++) {
    signal.throwIfAborted();
    const resources = await imageResources(rpc, threadId, projection, result.runId, restoredItems);
    foundResult ||= resources.length > 0;
    const images = new Map();
    for (const resource of resources) {
      signal.throwIfAborted();
      try {
        const source = await readImageAsset(rpc, origin, resource, signal);
        const image = source && await encodeImage(source, format, aspectRatio, signal);
        if (image) images.set(image.src, image);
      } catch {
        signal.throwIfAborted();
      }
    }
    if (images.size) return [...images.values()];
    if (attempt < 3) {
      await wait(signal);
      projection = await rpc.call('orchestration.getThreadProjection', { threadId });
    }
  }
  if (foundResult) throw localizedError('A T3 Code képet jelzett, de a VideoNodes Studio nem tudta beolvasni a fájlt.');
  throw resultError(projection, result.runId, 'completed');
}

async function latestResult(rpc, threadId, messageId, projection, signal) {
  for (;;) {
    signal.throwIfAborted();
    const run = projection?.runs?.find((item) => item.userMessageId === messageId);
    if (run && terminal.has(run.status)) {
      if (run.status !== 'completed') throw resultError(projection, run.id, run.status);
      return { projection, runId: run.id };
    }
    await wait(signal);
    projection = await rpc.call('orchestration.getThreadProjection', { threadId });
  }
}

export async function requestT3Images({ credentials, provider, instance, model, prompt, aspectRatio, format, references, context, signal }) {
  const description = validateAiImageRequest(prompt, aspectRatio, format, references);
  const timeout = AbortSignal.timeout(240000);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  try {
    return await withT3Rpc(credentials, async (rpc, { mode }) => {
      if (mode === 'read') {
        throw localizedError('A T3 Code-os képgeneráláshoz Szerkesztő vagy Teljes hozzáférés szükséges. Párosíts újra az AI-kapcsolatok panelen.');
      }
      requestSignal.throwIfAborted();
      const { projectId } = await rpc.call('projects.ensureScratch', {});
      const threadId = crypto.randomUUID();
      const messageId = crypto.randomUUID();
      const attachments = references.length
        ? (await rpc.call('assets.persistChatAttachments', { threadId, messageId, attachments: references.map(referenceAttachment) })).attachments
        : [];
      requestSignal.throwIfAborted();
      let completed = false;
      try {
        const { projection } = await rpc.call('orchestration.launchThread', {
          commandId: crypto.randomUUID(), creationSource: 'web', threadId, projectId,
          title: 'VideoNodes Studio · Image generation', generateTitle: false,
          modelSelection: { instanceId: instance, model },
          runtimeMode: 'approval-required', interactionMode: 'default', workspaceStrategy: { type: 'root' },
          initialMessage: {
            messageId, attachments,
            text: [
              provider === 'codex'
                ? 'Generate one image using the native Codex image_gen tool. Return the generated image as an attachment.'
                : 'Generate one image using the native image-generation tool available in this session. Return the generated image as an attachment.',
              'Use only the native image tool. Do not call MCP or external apps, run shell commands, browse, delegate, or modify project files.',
              'If the image tool reports a saved file, include its exact local path as a Markdown image in your final reply even when the tool has already displayed the image.',
              `If the image-generation tool is unavailable in this session, reply exactly "${unavailableMarker}" and stop.`,
              `Requested aspect ratio: ${aspectRatio}. Use any attached images as visual references.`,
              `Image description:\n${description}`,
              context,
            ].filter(Boolean).join('\n\n'),
          },
        }, 30000);
        const result = await latestResult(rpc, threadId, messageId, projection, requestSignal);
        completed = true;
        return await collectImages(rpc, credentials.origin, threadId, result, format, aspectRatio, requestSignal);
      } finally {
        if (!completed && requestSignal.aborted) {
          await rpc.call('orchestration.forceStopThread', { threadId }, 4000).catch(() => {});
        }
      }
    });
  } catch (issue) {
    if (timeout.aborted && !signal?.aborted) throw localizedError('A képgenerálás túllépte a várakozási időt.');
    throw issue;
  }
}
