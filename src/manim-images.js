// Pictures of the AI ManimGX card. An uploaded picture is turned into PNG or JPEG by the
// browser (so SVG, WebP and the rest work too) and travels with the card, like a font file.
// Its id is the file name the block code opens.
import { localizedError } from './i18n';

export const manimImageAccept = '.png,.jpg,.jpeg,.webp,.svg,.gif,.bmp,.avif';
export const maxManimImages = 16;
const maxSide = 1600;
const maxImageBytes = 8_000_000;
const maxTotalBytes = 30_000_000;

const id = /^img-[0-9a-f]{8}\.(png|jpg)$/;
const prefixes = { png: 'data:image/png;base64,', jpg: 'data:image/jpeg;base64,' };
const byteLength = (image) => Math.floor((image.data.length - image.data.indexOf(',') - 1) * 3 / 4);

export function readManimImages(value) {
  const images = [];
  let total = 0;
  for (const item of Array.isArray(value) ? value : []) {
    if (images.length >= maxManimImages) break;
    const kind = typeof item?.id === 'string' && id.exec(item.id)?.[1];
    if (!kind || typeof item.data !== 'string' || !item.data.startsWith(prefixes[kind])) continue;
    const size = byteLength(item);
    if (size > maxImageBytes || total + size > maxTotalBytes || images.some((image) => image.id === item.id)) continue;
    total += size;
    images.push({ id: item.id, name: String(item.name ?? '').slice(0, 120), data: item.data });
  }
  return images;
}

export const mergeManimImages = (own, added) => readManimImages([...(own ?? []), ...(added ?? [])]);

/** The pictures the code of a block opens. */
export const manimBlockImages = (block, images) => (images ?? []).filter((image) => block.code?.includes(image.id));

export function usedManimImages(blocks, images) {
  return (images ?? []).filter((image) => blocks.some((block) => block.code?.includes(image.id)));
}

export const manimImageBytes = (image) => Uint8Array.from(atob(image.data.slice(image.data.indexOf(',') + 1)), (char) => char.charCodeAt(0));

const readUrl = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(file);
});

// An SVG may carry no size of its own, only a viewBox.
async function svgSize(file) {
  const root = new DOMParser().parseFromString(await file.text(), 'image/svg+xml').documentElement;
  const box = root.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number);
  return box?.length === 4 && box[2] > 0 && box[3] > 0 ? [box[2], box[3]] : [1, 1];
}

export async function readManimImageFile(file) {
  const unusable = () => localizedError('Ez a kép nem olvasható be. PNG, JPG, SVG, WebP, GIF, BMP vagy AVIF fájlt válassz.');
  const svg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
  const url = await readUrl(svg ? new Blob([file], { type: 'image/svg+xml' }) : file);
  const picture = new window.Image();
  picture.src = url;
  try { await picture.decode(); } catch { throw unusable(); }
  let [width, height] = [picture.naturalWidth, picture.naturalHeight];
  // A drawing is sharp at any size, so it is rasterized large.
  if (svg) {
    const [w, h] = width && height ? [width, height] : await svgSize(file);
    [width, height] = [w * maxSide / Math.max(w, h), h * maxSide / Math.max(w, h)];
  }
  if (!width || !height) throw unusable();
  const fit = Math.min(1, maxSide / Math.max(width, height));
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width: Math.max(1, Math.round(width * fit)), height: Math.max(1, Math.round(height * fit)) });
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
  let opaque = true;
  for (let at = 3; opaque && at < pixels.length; at += 4) opaque = pixels[at] === 255;
  const kind = opaque ? 'jpg' : 'png';
  const data = opaque ? canvas.toDataURL('image/jpeg', 0.92) : canvas.toDataURL('image/png');
  if (byteLength({ data }) > maxImageBytes) throw localizedError('A kép túl nagy (legfeljebb {0} MB lehet).', maxImageBytes / 1_000_000);
  // The same picture gets the same name, so uploading it twice keeps one copy.
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data)));
  const name = [...hash.slice(0, 4)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return { id: `img-${name}.${kind}`, name: file.name.slice(0, 120), data };
}
