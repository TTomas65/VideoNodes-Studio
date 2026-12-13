import { create } from 'fontkit';
import interSource from './assets/fonts/Inter-Variable.ttf?url';
import poppinsSource from './assets/fonts/Poppins-Bold.ttf?url';
import { fontName, fontSource, googleFontFaces } from './caption-fonts';
import { localizedError } from './i18n';
import { defaultText3D, maxText3DFontBytes } from './text3d-settings';

const parsedFonts = new Map();
const knownFaces = new Map();

function getCached(cache, key, read, limit) {
  if (!cache.has(key)) {
    const result = read().catch((error) => { cache.delete(key); throw error; });
    if (cache.size >= limit) cache.delete(cache.keys().next().value);
    cache.set(key, result);
  }
  return cache.get(key);
}

function parse(bytes, family) {
  const result = create(new Uint8Array(bytes));
  const font = result.fonts?.find((item) => item.familyName === family && /regular|normal/i.test(item.subfamilyName))
    ?? result.fonts?.find((item) => item.familyName === family) ?? result.fonts?.[0] ?? result;
  if (!font.unitsPerEm || !font.glyphForCodePoint) throw new Error('Unsupported outline font');
  return font;
}

function retrieve(source, family) {
  return getCached(parsedFonts, source, async () => {
    const response = await fetch(source, { referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(7000) });
    if (!response.ok) throw new Error(`Font HTTP ${response.status}`);
    return parse(await response.arrayBuffer(), family);
  }, 24);
}

function inRange(range, code) {
  return range.split(',').some((entry) => {
    const [min, max] = entry.trim().slice(2).split('-');
    return code >= parseInt(min.replaceAll('?', '0'), 16) && code <= parseInt(max ?? min.replaceAll('?', 'F'), 16);
  });
}

function sourcesFor(faces, text, weight) {
  const codes = [...new Set(Array.from(text, (char) => char.codePointAt(0)))];
  const ranked = faces.filter(({ style }) => style === 'normal').map((face) => {
    const [min, max = min] = face.weight.split(' ').map(Number);
    return { ...face, distance: Math.max(min - weight, weight - max, 0) };
  }).sort((a, b) => a.distance - b.distance);
  return [...new Set(codes.flatMap((code) => ranked.find((face) => inRange(face.unicodeRange, code))?.source ?? []))];
}

function atWeight(font, weight) {
  if (font.type === 'WOFF' || font.type === 'WOFF2') return font;
  const axis = font.variationAxes?.wght;
  if (!axis) return font;
  try { return font.getVariation({ wght: Math.min(axis.max, Math.max(axis.min, weight)) }); } catch { return font; }
}

export async function loadText3DFonts(data) {
  const family = fontName(data.font);
  const fallback = retrieve(interSource, 'Inter');
  let sources = [];
  if (data.fontFile) sources = [data.fontFile.src];
  else if (data.font === 'Poppins' && data.weight === defaultText3D.weight) sources = [poppinsSource];
  else if (data.font !== 'Inter' && fontSource(data.font) === 'google') {
    const standard = await getCached(knownFaces, data.font, () => googleFontFaces(data.font), 24).catch(() => []);
    let faces = standard;
    if (standard.some((face) => face.style === 'normal' && face.weight.includes(' '))) {
      const key = `${data.font}:${data.weight}`;
      const requested = await getCached(knownFaces, key, () => googleFontFaces(data.font, `:wght@${data.weight}`), 24).catch(() => []);
      if (requested.length) faces = requested;
    }
    sources = sourcesFor(faces, data.text, data.weight);
    if (data.font === 'Poppins' && !sources.length) sources = [poppinsSource];
  }
  const chosen = (await Promise.all(sources.map((source) => retrieve(source, family).catch(() => null)))).filter(Boolean);
  const bundled = await fallback;
  return { fonts: [...chosen, bundled].map((font) => atWeight(font, data.weight)),
    substituted: data.font !== 'Inter' || Boolean(data.fontFile) ? !chosen.length : false };
}

export async function storeText3DFont(blob, name) {
  if (!blob.size || blob.size > maxText3DFontBytes) throw localizedError('A 3D betűfájl legfeljebb 4 MB lehet.');
  try { parse(await blob.arrayBuffer()); } catch { throw localizedError('A fájl nem tartalmaz használható betűkörvonalakat.'); }
  const file = new Blob([blob], { type: 'application/octet-stream' });
  const src = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  return { name: name.slice(0, 120), src };
}
