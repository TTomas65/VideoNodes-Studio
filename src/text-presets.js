import { defaultBackground, range } from './background';
import { loadCaptionFonts } from './caption-fonts';
import { graphemeSegments, readTextRuns } from './caption-format';
import { inkFor } from './palette';
import { cardWidths, defaults, maxCardWidth, minCardWidths, readTextSettings } from './project';
import { makeScene } from './scene';
import { editLibraryFile, legacyPresetVisibility, listBundledLibraryFiles, listLibraryFiles, makeLibraryDocument, requestLibraryEditFolder, requestSaveFolder, saveLibraryDocument, setLegacyPresetHidden, setLibraryFileHidden } from './save-library';
import { captionExtensionEffect, maxCaptionExtensions } from './caption-extension';
import { phasePatch } from './caption-motion';
import { localizedError } from './i18n';

const api = `${import.meta.env.BASE_URL}api/text-presets`;
const textKinds = ['text-style', 'text-card'];
const textEntry = (entry) => textKinds.includes(entry.kind) ? { ...entry, kind: entry.kind === 'text-style' ? 'style' : 'card' } : entry;
export const bundledTextPresets = (kinds = textKinds) => listBundledLibraryFiles(kinds).map(textEntry);

async function request(path = '', options) {
  const response = await fetch(api + path, options);
  const data = await response.json().catch(() => null);
  if (!data) throw localizedError('A sablonmappa a VideoNodes Studio helyi szerverén érhető el.');
  if (!response.ok) throw localizedError(data.error ?? 'A sablonmappa művelete sikertelen.');
  return data;
}

export async function listTextPresets(signal, kinds = textKinds) {
  const [files, legacy] = await Promise.all([
    listLibraryFiles(kinds),
    kinds.some((kind) => textKinds.includes(kind)) && /^(?:localhost|127\.0\.0\.1|\[::1\])$/i.test(window.location.hostname)
      ? request('', { signal }).catch(() => null) : null,
  ]);
  const legacyEntries = legacy?.localPresets === true && Array.isArray(legacy.entries) ? legacy.entries : [];
  const hidden = await legacyPresetVisibility(legacyEntries);
  return [
    ...files.map(textEntry),
    ...legacyEntries.map((entry, index) => ({
      ...entry, source: 'disk', hidden: hidden[index], preview: `${api}/${entry.id}/preview.jpg`,
    })).filter((entry) => kinds.includes(`text-${entry.kind}`)),
  ];
}

export async function openTextPreset(entry) {
  const preset = entry.data ?? await request(`/${entry.id}/preset.json`);
  if (preset?.kind !== entry.kind || typeof preset.caption?.text !== 'string') {
    throw new Error('Ez a fájl nem érvényes szövegsablon.');
  }
  return { ...preset, caption: readTextSettings(preset.caption),
    width: range(preset.width, minCardWidths.text, maxCardWidth, cardWidths.text) };
}

export const setTextPresetHidden = (entry, hidden) => entry.source === 'disk'
  ? setLegacyPresetHidden(entry.id, hidden) : setLibraryFileHidden(entry.id, hidden);

export const isPersonalTextPreset = (entry) => entry.source !== 'bundled' && ['style', 'card'].includes(entry.kind);

async function changeTextPreset(entry, folder, replacement) {
  if (!isPersonalTextPreset(entry)) throw localizedError('Csak saját szövegmentés módosítható.');
  if (entry.source === 'disk') {
    await request(`/${entry.id}/preset.json`, {
      method: replacement ? 'PUT' : 'DELETE',
      headers: { 'Content-Type': 'application/json', 'X-VideoNodes-Text-Preset': entry.kind },
      body: replacement && JSON.stringify(replacement),
    });
    return;
  }
  await editLibraryFile({ ...entry, kind: `text-${entry.kind}` }, folder, replacement);
}

export async function deleteTextPreset(entry) {
  const folder = entry.source === 'disk' ? null : await requestLibraryEditFolder();
  await changeTextPreset(entry, folder);
}

async function capturePreset(caption) {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width: 480, height: 270 });
  const text = {
    ...caption, text: caption.text.trim() ? caption.text : defaults.text.text,
    effect: 'fade', seconds: 1, middle: undefined, exit: undefined, motionTuning: undefined, linePresentation: undefined,
  };
  const palette = inkFor(text.color) === '#fff' ? ['#eff3fa', '#b9c7d9'] : ['#161e2e', '#38465c'];
  const backdrop = {
    ...defaultBackground,
    gradient: { ...defaultBackground.gradient, angle: 25, stops: palette.map((color, index) => ({ color, at: index * 100 })) },
  };
  await loadCaptionFonts([text]);
  makeScene(canvas, text, backdrop)(1);
  return canvas.toDataURL('image/jpeg', 0.88);
}

export async function saveTextPreset(name, kind, caption, width, target) {
  const folder = target ? target.source === 'disk' ? null : await requestLibraryEditFolder() : await requestSaveFolder();
  const normalized = readTextSettings(caption);
  const { text, font, color, runs, alignments, lineSpacing, placement } = normalized;
  const preset = { kind,
    caption: kind === 'card' ? normalized : { text, font, color, runs, alignments, lineSpacing, placement },
    ...(kind === 'card' && { width }),
  };
  const preview = await capturePreset(normalized);
  const document = makeLibraryDocument(`text-${kind}`, target?.title ?? name.trim().slice(0, 64), preset, preview);
  if (target) {
    await changeTextPreset(target, folder, { ...document, id: target.id });
    return 'overwrite';
  }
  return saveLibraryDocument(document, folder);
}

export function applyTextBlock(sample, current) {
  const { text, font, color, runs, alignments, lineSpacing, placement } = sample;
  return { ...current, text, font, color, runs, alignments, lineSpacing, placement };
}

export function applyTextExtension(extension, current) {
  if (extension.type === 'style') return applyStylePreset(readTextSettings(extension.caption), current);
  const extensions = (current.extensions ?? []).filter(({ id }) => id !== extension.id);
  if (extensions.length >= maxCaptionExtensions) throw localizedError('Ezen a szövegkártyán legfeljebb {0} animációs bővítmény használható.', maxCaptionExtensions);
  const next = { ...current, extensions: [...extensions, extension] };
  return { ...next, ...phasePatch(next, extension.phase, { effect: captionExtensionEffect(extension), seconds: extension.seconds }) };
}

function linesOf(text) {
  let offset = 0;
  return text.split('\n').map((line) => {
    const stops = Array.from(graphemeSegments(line), ({ index }) => offset + index);
    stops.push(offset + line.length);
    offset += line.length + 1;
    return stops;
  });
}

function styleAt(runs, offset) {
  let low = 0;
  let high = runs.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (runs[middle].end <= offset) low = middle + 1;
    else high = middle;
  }
  return runs[low]?.start <= offset ? runs[low] : undefined;
}

export function applyStylePreset(sample, current) {
  const text = current.text.trim() ? current.text : sample.text;
  const settings = { ...current, text, font: sample.font, color: sample.color, placement: sample.placement };
  if (text === sample.text) return { ...settings, runs: sample.runs, alignments: sample.alignments, lineSpacing: sample.lineSpacing };

  const source = linesOf(sample.text);
  const runs = [];
  const alignments = {};
  const lineSpacing = {};
  for (const [row, stops] of linesOf(text).entries()) {
    const index = Math.min(row, source.length - 1);
    const from = source[index];
    const alignment = sample.alignments?.[index];
    if (alignment) alignments[row] = alignment;
    if (sample.lineSpacing?.[index]) lineSpacing[row] = sample.lineSpacing[index];
    if (from.length < 2 || !sample.runs?.length) continue;
    const count = stops.length - 1;
    for (let glyph = 0; glyph < count; glyph += 1) {
      const start = Math.floor((glyph + 0.5) * (from.length - 1) / count);
      const style = styleAt(sample.runs, from[start]);
      if (style) runs.push({ ...style, start: stops[glyph], end: stops[glyph + 1] });
    }
  }
  return { ...settings, runs: readTextRuns(runs, text.length), alignments, lineSpacing };
}
