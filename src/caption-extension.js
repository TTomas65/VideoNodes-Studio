const phases = ['entrance', 'middle', 'exit'];
const idPattern = /^[a-z\d][a-z\d_-]{0,63}$/i;
const neutral = { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, blur: 0 };
const limits = { x: [-200, 200], y: [-200, 200], scaleX: [0.05, 4], scaleY: [0.05, 4], rotation: [-1440, 1440], opacity: [0, 1], blur: [0, 100] };
const properties = Object.keys(neutral);
export const maxCaptionExtensions = 20;

export function readTextExtension(value) {
  if (typeof value?.id !== 'string' || !idPattern.test(value.id) || typeof value.title !== 'string' || !value.title.trim()) return null;
  const { id, type } = value;
  const title = value.title.trim().slice(0, 128);
  if (type === 'style') {
    const caption = value.caption;
    if (typeof caption?.text !== 'string') return null;
    const { text, font, color, runs, alignments, lineSpacing, placement } = caption;
    return { id, title, type, caption: { text, font, color, runs, alignments, lineSpacing, placement } };
  }
  const { phase, seconds, keyframes } = value;
  if (type !== 'animation' || !phases.includes(phase) || !Number.isFinite(seconds) || seconds < 0.1 || seconds > 180
    || !Array.isArray(keyframes) || keyframes.length < 2 || keyframes.length > 32
    || keyframes[0]?.at !== 0 || keyframes.at(-1)?.at !== 1) return null;
  const frames = [];
  for (const frame of keyframes) {
    const at = frame?.at;
    if (!Number.isFinite(at) || at < 0 || at > 1 || at <= (frames.at(-1)?.at ?? -1)) return null;
    const values = { ...neutral, at, easing: frame.easing === 'smooth' ? 'smooth' : 'linear' };
    for (const key of properties) {
      if (!Object.hasOwn(frame, key)) continue;
      const [min, max] = limits[key];
      if (!Number.isFinite(frame[key]) || frame[key] < min || frame[key] > max) return null;
      values[key] = frame[key];
    }
    if ((at === 0 && phase !== 'entrance') || (at === 1 && phase !== 'exit')) Object.assign(values, neutral);
    if ((at === 0 && phase === 'entrance') || (at === 1 && phase === 'exit')) values.opacity = 0;
    frames.push(values);
  }
  return { id, title, type, phase, seconds, keyframes: frames };
}

export const captionExtensionEffect = (definition) => `extension:${definition.id}`;

export function readCaptionExtensions(value) {
  if (!Array.isArray(value)) return undefined;
  const byId = new Map();
  for (const input of value.slice(0, maxCaptionExtensions)) {
    const definition = readTextExtension(input);
    if (definition?.type === 'animation') byId.set(definition.id, definition);
  }
  return byId.size ? [...byId.values()] : undefined;
}

export function captionExtensionFor(extensions, phase, effect) {
  return typeof effect === 'string' && effect.startsWith('extension:')
    ? extensions?.find((definition) => definition.phase === phase && captionExtensionEffect(definition) === effect) : undefined;
}

export function applyCaptionKeyframes(ctx, definition, progress, intensity, pivot, width, height, fontSize) {
  const { keyframes } = definition;
  const end = Math.max(1, keyframes.findIndex(({ at }) => at >= progress));
  const before = keyframes[end - 1];
  const after = keyframes[end];
  const fraction = Math.max(0, Math.min(1, (progress - before.at) / (after.at - before.at)));
  const time = after.easing === 'smooth' ? fraction * fraction * (3 - 2 * fraction) : fraction;
  const value = (key) => before[key] + (after[key] - before[key]) * time;
  const amount = intensity / 100;
  ctx.globalAlpha *= value('opacity');
  ctx.translate(value('x') * width * amount / 100, value('y') * height * amount / 100);
  ctx.translate(...pivot);
  ctx.rotate(value('rotation') * amount * Math.PI / 180);
  ctx.scale(Math.max(0.05, 1 + (value('scaleX') - 1) * amount), Math.max(0.05, 1 + (value('scaleY') - 1) * amount));
  ctx.translate(-pivot[0], -pivot[1]);
  const blur = value('blur') * fontSize * amount / 100;
  if (blur >= 0.1) ctx.filter = `blur(${blur}px)`;
}
