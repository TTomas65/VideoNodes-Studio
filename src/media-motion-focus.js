// Radius is measured against the short side of the panel so exports and previews
// retain the same look at different resolutions.
export function applyMotionFocus(items, options, depthScale = 1) {
  if (!options.depthFocus || !items.length || (!options.focusBlur && !options.focusMist)) return items;
  const front = items[0].panel.z; // Frame plans are ordered from front to back.
  for (const { panel } of items) {
    const distance = Math.max(0, front - panel.z) * depthScale;
    if (!distance) continue;
    const falloff = panel.spiral ? 1.5 : panel.gallery ? .30 : 1;
    const amount = 1 - Math.exp(-distance / falloff);
    panel.blurRadius = .035 * amount * options.focusBlur / 100;
    panel.mist = .68 * amount * options.focusMist / 100;
  }
  return items;
}

// Use the same Gaussian disk in both shaders, including hardware-decoded video
// textures that do not provide mipmaps. Offsets and weights are compile-time literals.
export function focusKernel(webgpu) {
  const vector = webgpu ? 'vec2f' : 'vec2';
  const read = webgpu ? 'samplePicture' : 'readPicture';
  const taps = [];
  for (let i = 0; i < 24; i++) {
    const angle = i * Math.PI * (3 - Math.sqrt(5));
    const radius = Math.sqrt((i + .5) / 24);
    taps.push({ x: Math.cos(angle) * radius, y: Math.sin(angle) * radius, weight: Math.exp(-2 * radius * radius) });
  }
  const total = 1 + taps.reduce((sum, tap) => sum + tap.weight, 0);
  return [`ink *= ${(1 / total).toFixed(7)};`, ...taps.map(tap =>
    `ink += ${read}(uv + delta * ${vector}(${tap.x.toFixed(7)}, ${tap.y.toFixed(7)})) * ${(tap.weight / total).toFixed(7)};`)].join('\n');
}

const scratch = new WeakMap();
export function focusSource(context, image, pose) {
  if ((!pose.blurRadius && !pose.mist) || !image) return image;
  const w = image.displayWidth || image.videoWidth || image.width;
  const h = image.displayHeight || image.videoHeight || image.height;
  if (!w || !h) return image;
  let pair = scratch.get(context);
  if (!pair) {
    pair = Array.from({ length: 2 }, () => document.createElement('canvas').getContext('2d'));
    scratch.set(context, pair);
  }
  const [sample, result] = pair;
  const fit = (pose.fit === 'contain' ? Math.min : Math.max)(pose.ratio / w, 1 / h);
  const sigma = (pose.blurRadius || 0) * Math.min(1, pose.ratio) / fit * .42;
  const scale = Math.min(1, 960 / Math.max(w, h), ('filter' in result ? 2 : .55) / Math.max(.001, sigma));
  const width = Math.max(1, Math.round(w * scale)), height = Math.max(1, Math.round(h * scale));
  for (const { canvas } of pair) {
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
  }
  sample.clearRect(0, 0, width, height);
  sample.imageSmoothingQuality = 'high';
  sample.drawImage(image, 0, 0, width, height);
  result.clearRect(0, 0, width, height);
  result.save();
  if (sigma && 'filter' in result) result.filter = `blur(${sigma * scale}px)`;
  result.drawImage(sample.canvas, 0, 0);
  result.restore();
  if (pose.mist) {
    result.save();
    result.globalCompositeOperation = 'source-atop';
    result.fillStyle = `rgba(230,239,247,${pose.mist})`;
    result.fillRect(0, 0, width, height);
    result.restore();
  }
  return result.canvas;
}
