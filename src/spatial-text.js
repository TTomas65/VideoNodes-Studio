import { text3DDuration, text3DPosterTime } from './text3d-motion.js';
import { ribbonTextDuration, ribbonTextPosterTime } from './ribbon-text-settings.js';

export const isSpatialText = (kind) => kind === 'text3d' || kind === 'ribbonText';
export const spatialTextDuration = (kind, data) => kind === 'ribbonText' ? ribbonTextDuration(data) : text3DDuration(data);
export const spatialTextPosterTime = (kind, data) => kind === 'ribbonText' ? ribbonTextPosterTime(data) : text3DPosterTime(data);

export async function makeSpatialTextView(kind, data) {
  if (kind === 'ribbonText') {
    const { makeRibbonTextView } = await import('./ribbon-text-render');
    return makeRibbonTextView(data);
  }
  const { makeText3DView } = await import('./text3d-render');
  return makeText3DView(data);
}
