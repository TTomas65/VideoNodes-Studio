// Fonts of the AI ManimGX card: the ones ManimGX ships, and the user's own files. An uploaded
// file travels with the card (and so with projects and saves) as a data URL.
import { localizedError } from './i18n';
import { manimBlockImages } from './manim-images';

export const builtinManimFonts = ['New Computer Modern', 'Libertinus Serif', 'Noto Sans', 'DejaVu Sans Mono'];
export const manimFontAccept = '.ttf,.otf,.ttc,.otc';
export const maxManimFonts = 12;
const maxFontBytes = 8_000_000;
const maxTotalBytes = 20_000_000;
const dataPrefix = 'data:font/sfnt;base64,';

const byteLength = (font) => Math.floor((font.data.length - dataPrefix.length) * 3 / 4);

export function readManimFonts(value) {
  const fonts = [];
  let total = 0;
  for (const item of Array.isArray(value) ? value : []) {
    if (fonts.length >= maxManimFonts) break;
    if (typeof item?.id !== 'string' || !/^[\w-]{1,64}$/.test(item.id) || typeof item.family !== 'string' || !item.family.trim() ||
      typeof item.data !== 'string' || !item.data.startsWith(dataPrefix)) continue;
    const size = byteLength(item);
    if (size > maxFontBytes || total + size > maxTotalBytes || fonts.some((font) => font.id === item.id || font.data === item.data)) continue;
    total += size;
    fonts.push({ id: item.id, family: item.family.slice(0, 100), file: String(item.file ?? '').slice(0, 120), data: item.data });
  }
  return fonts;
}

export const mergeManimFonts = (own, added) => readManimFonts([...(own ?? []), ...(added ?? [])]);

/** The uploaded fonts a block needs: the chosen one, and those its code names. */
export function manimBlockFonts(block, fonts) {
  if (!fonts?.length) return [];
  const code = block.code?.toLowerCase() ?? '';
  return fonts.filter(({ family }) => family === block.font || code.includes(family.toLowerCase()));
}

export function usedManimFonts(blocks, fonts) {
  const used = new Set(blocks.flatMap((block) => manimBlockFonts(block, fonts)));
  return (fonts ?? []).filter((font) => used.has(font));
}

/** What the runtime needs to record a block; `assets` holds the card's fonts and pictures. */
// A block that is moved, shrunk or turned shows more than the frame it was made for.
const wider = (block) => Boolean(Math.abs(block.x ?? 0) > 0.001 || Math.abs(block.y ?? 0) > 0.001 || (block.scale ?? 1) < 0.999
  || block.rotateX || block.rotateY || block.rotateZ);

export const manimSpec = (block, { fonts, images } = {}) => ({ wide: wider(block), quality: block.scale ?? 1,
  code: block.code, font: block.font ?? '',
  fonts: manimBlockFonts(block, fonts), images: manimBlockImages(block, images),
  view: [block.viewTurn ?? 0, block.viewRise ?? 0] });

export const manimFontBytes = (font) => Uint8Array.from(atob(font.data.slice(dataPrefix.length)), (char) => char.charCodeAt(0));

// The engine (Typst) knows a font by its family name without the style words at its end.
const styleWords = /[ \-_](?:(?:extra|ext|ex|x|semi|sem|sm|demi|dem|ultra)[ \-_]?)?(?:normal|italic|oblique|slanted|thin|th|hairline|light|lt|regular|medium|med|md|bold|bd|demi|extb|black|blk|bk|heavy|narrow|condensed|cond|cn|cd|compressed|expanded|exp)$/i;

function familyName(buffer) {
  const view = new DataView(buffer);
  const tag = (at) => String.fromCharCode(...new Uint8Array(buffer, at, 4));
  const start = tag(0) === 'ttcf' ? view.getUint32(12) : 0;
  const version = view.getUint32(start);
  if (![0x00010000, 0x4f54544f, 0x74727565].includes(version)) return null;
  for (let index = 0; index < view.getUint16(start + 4); index++) {
    const record = start + 12 + index * 16;
    if (tag(record) !== 'name') continue;
    const table = view.getUint32(record + 8);
    const strings = table + view.getUint16(table + 4);
    let best = null;
    for (let entry = 0; entry < view.getUint16(table + 2); entry++) {
      const at = table + 6 + entry * 12;
      if (view.getUint16(at + 6) !== 1) continue;
      const platform = view.getUint16(at);
      const rank = platform === 3 ? view.getUint16(at + 4) === 0x409 ? 3 : 2 : platform === 0 ? 1 : 0;
      if (best && best.rank >= rank) continue;
      const bytes = new Uint8Array(buffer, strings + view.getUint16(at + 10), view.getUint16(at + 8));
      const name = new TextDecoder(platform === 1 ? 'macintosh' : 'utf-16be').decode(bytes).replaceAll('\0', '').trim();
      if (name) best = { rank, name };
    }
    return best?.name ?? null;
  }
  return null;
}

export async function readManimFontFile(file) {
  if (file.size > maxFontBytes) throw localizedError('A betűfájl túl nagy (legfeljebb {0} MB lehet).', maxFontBytes / 1_000_000);
  const buffer = await file.arrayBuffer();
  let family = null;
  try { family = familyName(buffer); } catch { /* not a font */ }
  if (!family) throw localizedError('Ez nem használható betűfájl. TTF, OTF vagy TTC fájlt válassz.');
  for (let next = family.replace(styleWords, ''); next && next !== family; next = family.replace(styleWords, '')) family = next;
  const url = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  return { id: crypto.randomUUID(), family: family.slice(0, 100), file: file.name.slice(0, 120), data: dataPrefix + url.slice(url.indexOf(',') + 1) };
}
