import { maxAiImageLength, maxAiImagePrompt, maxAiImageReferences, maxAiImageGallery, aiImageAspectRatios, aiImageFormats } from './ai-image-settings';
import { fetchAi } from './ai-t3';
import { localizedError } from './i18n';

const api = 'https://openrouter.ai/api/v1';
const rasterUrl = /^data:image\/(png|jpeg|webp|gif|avif);base64,([A-Za-z0-9+/]+={0,2})$/;
const referenceUrl = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const noImage = 'Az OpenRouter válaszában nincs használható kép. Próbálj másik promptot vagy modellt.';
const imageReadFailed = 'A generált képet a böngésző nem tudta feldolgozni.';

async function requestJson(path, options) {
  try {
    options.signal.throwIfAborted();
    const response = await fetchAi(`${api}${path}`, options);
    const result = await response.json().catch(() => null);
    options.signal.throwIfAborted();
    return { response, result };
  } catch (issue) {
    if (options.signal.aborted && options.signal.reason?.name !== 'TimeoutError') throw options.signal.reason;
    if (options.signal.reason?.name === 'TimeoutError') {
      throw localizedError('A képgenerálás túllépte a várakozási időt.');
    }
    throw localizedError('Az OpenRouter nem érhető el. Ellenőrizd az internetkapcsolatot.');
  }
}

function generationError(status, error) {
  if (status === 401) return localizedError('Az OpenRouter elutasította az API-kulcsot. Ellenőrizd a kulcsot.');
  if (status === 402 || error?.metadata?.limit_source === 'openrouter_key_limit') {
    return localizedError('Az OpenRouter egyenlege vagy költési kerete nem elegendő a képgeneráláshoz.');
  }
  if (status === 403) return localizedError('Az OpenRouter vagy a modell nem engedélyezi ezt a képgenerálást.');
  if (status === 404) return localizedError('Az OpenRouter nem talált megfelelő képgeneráló végpontot ehhez a modellhez.');
  if (status === 429) return localizedError('Az OpenRouter túl sok kérést kapott. Próbáld újra később.');
  if (status === 400 || status === 422) {
    return localizedError('A modell elutasította a képkérést. Ellenőrizd a képarányt és a referenciaképeket.');
  }
  return localizedError('Az OpenRouter képgenerálási hibát jelzett ({0}).', status);
}

function imageDataUrl(entry) {
  if (typeof entry?.image_url?.url === 'string') return entry.image_url.url;
  const { b64_json: bytes, media_type: mediaType } = entry ?? {};
  if (typeof bytes !== 'string' || bytes.length < 16) return '';
  if (typeof mediaType === 'string') return `data:${mediaType};base64,${bytes}`;
  // OpenRouter may omit the MIME type. Read the file signature without decoding the entire payload.
  const header = atob(bytes.slice(0, 16));
  if (header.startsWith('\x89PNG\r\n\x1a\n')) return `data:image/png;base64,${bytes}`;
  if (header.startsWith('\xff\xd8\xff')) return `data:image/jpeg;base64,${bytes}`;
  if (header.startsWith('RIFF') && header.slice(8) === 'WEBP') return `data:image/webp;base64,${bytes}`;
  if (header.startsWith('GIF8')) return `data:image/gif;base64,${bytes}`;
  if (header.slice(4) === 'ftypavif') return `data:image/avif;base64,${bytes}`;
  return '';
}

export async function encodeImage(source, format, aspectRatio, signal) {
  const match = rasterUrl.exec(source);
  if (!match) return null;
  const image = new Image();
  image.src = source;
  await image.decode();
  signal.throwIfAborted();
  const { naturalWidth, naturalHeight } = image;
  if (!naturalWidth || !naturalHeight) return null;

  const [aspectWidth, aspectHeight] = aspectRatio.split(':').map(Number);
  const ratio = aspectWidth / aspectHeight;
  const cropWidth = Math.max(1, Math.min(naturalWidth, Math.round(naturalHeight * ratio)));
  const cropHeight = Math.max(1, Math.min(naturalHeight, Math.round(naturalWidth / ratio)));
  if (match[1] === format && cropWidth === naturalWidth && cropHeight === naturalHeight && source.length <= maxAiImageLength) {
    return { src: source, format, width: naturalWidth, height: naturalHeight };
  }

  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) throw localizedError(imageReadFailed);
  const maxDimension = 4096;
  let scale = Math.min(1, maxDimension / Math.max(cropWidth, cropHeight));
  const mimeType = `image/${format}`;
  for (let attempt = 0; attempt < 7; attempt++) {
    canvas.width = Math.max(1, Math.round(cropWidth * scale));
    canvas.height = Math.max(1, Math.round(cropHeight * scale));
    if (format === 'jpeg') {
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, (naturalWidth - cropWidth) / 2, (naturalHeight - cropHeight) / 2, cropWidth, cropHeight,
      0, 0, canvas.width, canvas.height);
    const converted = canvas.toDataURL(mimeType, 0.9);
    if (!converted.startsWith(`data:${mimeType};base64,`)) throw localizedError(imageReadFailed);
    if (converted.length <= maxAiImageLength) return { src: converted, format, width: canvas.width, height: canvas.height };
    scale *= Math.min(0.85, Math.sqrt(maxAiImageLength / converted.length) * 0.94);
  }
  throw localizedError('A generált kép túl nagy a VideoNodes Studio projektmentéséhez.');
}

function accepts(parameter, value) {
  return Boolean(parameter && (!Array.isArray(parameter.values) || parameter.values.includes(value)));
}

function makeRequest(model, modelInfo, output, prompt, aspectRatio, format, references) {
  const imageParts = references.map((url) => ({ type: 'image_url', image_url: { url } }));
  if (!modelInfo) {
    const content = imageParts.length ? [{ type: 'text', text: prompt }, ...imageParts] : prompt;
    return {
      path: '/chat/completions',
      body: {
        model, messages: [{ role: 'user', content }],
        modalities: output.includes('text') ? ['image', 'text'] : ['image'],
        image_config: { aspect_ratio: aspectRatio },
        stream: false,
      },
    };
  }

  const parameters = modelInfo.supported_parameters ?? {};
  const outputFormats = parameters.output_format?.values;
  if (Array.isArray(outputFormats) && outputFormats.length && outputFormats.every((value) => value === 'svg')) {
    throw localizedError('Ez a modell csak vektorképet készít. Válassz raszteres képkimenetet támogató modellt.');
  }
  const referenceLimit = parameters.input_references;
  if (imageParts.length && !referenceLimit) {
    throw localizedError('A kiválasztott modell nem fogad referenciaképeket.');
  }
  if (imageParts.length < referenceLimit?.min) {
    throw localizedError('Ehhez a modellhez legalább {0} referenciakép szükséges.', referenceLimit.min);
  }
  if (imageParts.length > referenceLimit?.max) {
    throw localizedError('Ez a modell legfeljebb {0} referenciaképet fogad.', referenceLimit.max);
  }
  return {
    path: '/images',
    body: {
      model, prompt, response_format: 'b64_json',
      ...(accepts(parameters.aspect_ratio, aspectRatio) && { aspect_ratio: aspectRatio }),
      ...(accepts(parameters.output_format, format) && { output_format: format }),
      ...(imageParts.length && { input_references: imageParts }),
    },
  };
}

export function validateAiImageRequest(prompt, aspectRatio, format, references) {
  const description = String(prompt ?? '').trim();
  if (!description || description.length > maxAiImagePrompt) {
    throw localizedError('Adj meg egy legfeljebb {0} karakteres képleírást.', maxAiImagePrompt);
  }
  if (!aiImageFormats.includes(format) || !aiImageAspectRatios.includes(aspectRatio)) {
    throw localizedError('Válassz érvényes képarányt és képformátumot.');
  }
  if (references.length > maxAiImageReferences
    || references.some((source) => typeof source !== 'string' || source.length > maxAiImageLength || !referenceUrl.test(source))) {
    throw localizedError('Érvénytelen vagy túl nagy valamelyik referenciakép.');
  }
  return description;
}

export async function requestOpenRouterImages({ token, model, output, prompt, aspectRatio, format, references, context, signal }) {
  const description = validateAiImageRequest(prompt, aspectRatio, format, references);
  const timeout = AbortSignal.timeout(240000);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const discovery = await requestJson('/images/models', { signal: requestSignal });
  if (!discovery.response.ok || !Array.isArray(discovery.result?.data)) {
    throw localizedError('Nem sikerült ellenőrizni az OpenRouter képgeneráló modelljeit.');
  }
  const modelInfo = discovery.result.data.find((entry) => entry.id === model);
  const { path, body } = makeRequest(model, modelInfo, output, context ? `${description}\n\n${context}` : description,
    aspectRatio, format, references);
  const { response, result } = await requestJson(path, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: requestSignal,
  });
  if (!response.ok || result?.error) {
    const status = Number(result?.error?.code) || response.status;
    throw generationError(status, result?.error);
  }
  const entries = Array.isArray(result?.data) ? result.data
    : Array.isArray(result?.choices) ? result.choices.flatMap((choice) => choice.message?.images ?? []) : [];
  const images = [];
  for (const entry of entries.slice(0, maxAiImageGallery)) {
    try {
      const image = await encodeImage(imageDataUrl(entry), format, aspectRatio, requestSignal);
      if (image) images.push(image);
    } catch (issue) {
      requestSignal.throwIfAborted();
      if (issue.uiMessage) throw issue;
    }
  }
  if (!images.length) throw localizedError(noImage);
  return images;
}
