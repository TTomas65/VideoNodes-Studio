// The settings a block of the library is made from. A block remembers them, so they can be
// changed later; they stand for the block only as long as its code is the one they made.
import { locale, t } from './i18n';
import { captionDefaults } from './manim-captions';
import { manimTemplates } from './manim-examples';
import {
  calloutCode, extensionDefaults, neuralCode, neuralLayers, processCode, progressCode, spotlightCode,
} from './manim-extensions';
import { derivationCode, derivationSamples, formulaCode, formulaDefaults, formulaSamples } from './manim-formulas';
import { graphCode, graphDefaults, riemannCode, tangentCode } from './manim-graphs';
import { pictureCode, pictureDefaults } from './manim-picture';
import {
  arrowCode, braceCode, ellipseCode, flatShapeCode, frameCode, markCode, solidShapeCode, underlineCode,
} from './manim-shapes';

const paint = { style: 'faces', opacity: 0.85, color: '#3b82f6', second: '#facc15', edge: '#ffffff', size: 1.5 };
const defaults = {
  arrow: { angle: 315, color: '#ff4d4d', length: 3, thickness: 10 },
  frame: { width: 6, height: 2.5, radius: 0.3, thickness: 6, color: '#facc15', filled: false, fill: '#3b82f6', fillOpacity: 0.3 },
  ellipse: { width: 4.5, height: 2.5, thickness: 8, color: '#ff4d4d', filled: false, fill: '#facc15', fillOpacity: 0.25 },
  underline: { length: 6, thickness: 8, color: '#facc15', style: 'straight' },
  brace: { length: 5, color: '#ffffff', direction: 'down', label: 'a + b' },
  mark: { kind: 'check', size: 2.5, thickness: 14, color: '#22c55e' },
  flat: { ...paint, shape: 'square' },
  solid: { ...paint, shape: 'cube', size: 1, rotate: true },
  ...captionDefaults,
  ...formulaDefaults,
  ...graphDefaults,
  picture: pictureDefaults,
  ...extensionDefaults,
};

export const captionKinds = ['title', 'textbox', 'bullets', 'lower'];
const extensionSamples = {
  callout: { text: 'Itt a lényeg!' },
  process: { text: 'Adatgyűjtés\nTanítás\nKiértékelés' },
  progress: { label: 'Elkészült' },
  neural: { title: 'Mesterséges neurális hálózat' },
};
const shapes = {
  arrow: arrowCode, frame: frameCode, ellipse: ellipseCode, underline: underlineCode, brace: braceCode, mark: markCode,
  flat: flatShapeCode, solid: solidShapeCode,
};
export const isPresetKind = (kind) => Object.hasOwn(defaults, kind);

/** All settings of a kind: what was changed, the rest from the defaults and the sample texts. */
export function presetValues(kind, changes = {}) {
  const values = { ...defaults[kind], ...changes };
  // Sample texts follow the language of the app until the user writes their own.
  if (captionKinds.includes(kind)) values.text ??= t(manimTemplates.find((item) => item.key === kind).text);
  if (kind === 'formula') values.latex ??= formulaSamples[values.sample].latex;
  if (kind === 'derivation') values.steps ??= derivationSamples[values.sample].steps.map(([latex, note]) => ({ latex, note: t(note) }));
  if (kind === 'neural') values.language ??= locale().slice(0, 2);
  for (const [field, sample] of Object.entries(extensionSamples[kind] ?? {})) values[field] ??= t(sample);
  return values;
}

/** The code the settings make; null if they are not usable yet. `image` is for the picture. */
export function presetCode(kind, values, image) {
  if (captionKinds.includes(kind)) {
    const { build } = manimTemplates.find((item) => item.key === kind);
    // The lower third leaves with the exit effect of the block, not with its own.
    return values.text.trim() ? build(values.text, kind === 'lower' ? { ...values, exit: 'none' } : values) : null;
  }
  if (kind === 'formula') return values.latex.trim() ? formulaCode(values.latex, values) : null;
  if (kind === 'derivation') return values.steps.some(({ latex }) => latex.trim()) ? derivationCode(values.steps, values) : null;
  if (kind === 'graph') return graphCode(values);
  if (kind === 'tangent') return values.expr.trim() ? tangentCode(values) : null;
  if (kind === 'riemann') return values.expr.trim() ? riemannCode(values) : null;
  if (kind === 'picture') return image ? pictureCode(image, values) : null;
  if (kind === 'spotlight') return spotlightCode({ ...values, stay: true });
  if (kind === 'callout') return values.text.trim() ? calloutCode({ ...values, stay: true }) : null;
  if (kind === 'process') return values.text.trim() ? processCode(values) : null;
  if (kind === 'progress') return progressCode(values);
  if (kind === 'neural') return neuralLayers(values.layers) ? neuralCode(values) : null;
  return shapes[kind]?.(values) ?? null;
}

export function codeHash(code) {
  let hash = 5381;
  for (let at = 0; at < code.length; at++) hash = (Math.imul(hash, 33) ^ code.charCodeAt(at)) >>> 0;
  return `${code.length}-${hash.toString(36)}`;
}

/** Whether the remembered settings still describe the code of the block. */
export const activePreset = (block) => block && !block.port && block.preset && isPresetKind(block.preset.kind)
  && block.preset.of === codeHash(block.code) ? block.preset : null;

/** How a block of this kind leaves unless the user says otherwise; the picture has its own. */
export function exitDefault(kind, values) {
  if (kind === 'lower') return { effect: values.position === 'top' ? 'top' : 'bottom', time: 1 };
  if (kind === 'spotlight' || kind === 'callout') return { effect: 'fade', time: 0.6 };
  return { effect: 'none', time: 1 };
}

/** The exit chosen in the settings panel of the library (`outEffect`, `outTime`). */
export function chosenExit(kind, changes, values) {
  const standard = exitDefault(kind, values);
  return { effect: changes.outEffect ?? standard.effect, time: changes.outTime ?? standard.time };
}

/** The block the settings make, ready to be put on the timeline; null if they are not usable. */
export function presetBlock(kind, changes, { name, image } = {}) {
  const { outEffect, outTime, ...own } = changes ?? {};
  const values = presetValues(kind, own);
  if (kind === 'picture' && image) values.imageId = image.id;
  const code = presetCode(kind, values, image);
  if (code === null) return null;
  const exit = kind === 'picture' ? { effect: 'none' } : chosenExit(kind, changes ?? {}, values);
  return {
    name, code, preset: { kind, values, of: codeHash(code) },
    ...(exit.effect !== 'none' && { exit }),
    ...(values.font && { font: values.font }),
    ...(image && { images: [image] }),
  };
}
