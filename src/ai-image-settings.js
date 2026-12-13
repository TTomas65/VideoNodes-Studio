import { maxImageData } from './background';
import { localizedError } from './i18n';

export const aiImageAspectRatios = ['16:9', '4:3', '3:2', '1:1', '2:3', '3:4', '9:16', '21:9'];
export const aiImageFormats = ['png', 'jpeg', 'webp'];
export const maxAiImageReferences = 4;
export const maxAiImageGallery = 12;
export const maxAiImageLength = maxImageData;
export const maxAiImagePrompt = 8000;

export const defaultAiImage = {
  prompt: '', aspectRatio: '16:9', format: 'png', references: [], images: [], selectedImageId: '',
};

export const selectedAiImage = (data) => data.images.find(({ id }) => id === data.selectedImageId);

function readImage(value) {
  const { src, name } = value ?? {};
  const match = typeof src === 'string' && src.length <= maxAiImageLength
    ? /^data:(image\/(?:png|jpeg|webp));base64,[\w+/]+={0,2}$/.exec(src) : null;
  if (!match) throw localizedError('A projekt érvénytelen AI-képet tartalmaz.');
  return { src, name: typeof name === 'string' ? name.slice(0, 120) : '', mimeType: match[1] };
}

export function readAiImageSettings(value = {}) {
  const references = (Array.isArray(value.references) ? value.references : []).slice(0, maxAiImageReferences)
    .map((item) => ({ ...readImage(item), ...(typeof item.id === 'string' && { id: item.id.slice(0, 120) }) }));
  const ids = new Set();
  const images = (Array.isArray(value.images) ? value.images : []).slice(0, maxAiImageGallery).map((item) => {
    const id = typeof item?.id === 'string' && item.id.slice(0, 120);
    if (!id || ids.has(id)) throw localizedError('A projekt érvénytelen AI-képet tartalmaz.');
    ids.add(id);
    const { createdAt, width, height } = item;
    return { ...readImage(item), id,
      ...(Number.isFinite(createdAt) && { createdAt }),
      ...(Number.isSafeInteger(width) && width > 0 && { width }),
      ...(Number.isSafeInteger(height) && height > 0 && { height }),
    };
  });
  return {
    prompt: typeof value.prompt === 'string' ? value.prompt.slice(0, maxAiImagePrompt) : '',
    aspectRatio: aiImageAspectRatios.includes(value.aspectRatio) ? value.aspectRatio : defaultAiImage.aspectRatio,
    format: aiImageFormats.includes(value.format) ? value.format : defaultAiImage.format,
    references,
    images,
    selectedImageId: ids.has(value.selectedImageId) ? value.selectedImageId : images[0]?.id ?? '',
  };
}
