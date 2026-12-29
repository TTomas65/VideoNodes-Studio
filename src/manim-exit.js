// How a block leaves: the effects of the picture block, applied to the finished frame of any
// block. Nothing is recorded again, so it works the same for code written by hand or by the AI.

const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const ease = (a) => a * a * (3 - 2 * a);
const back = (a) => 1 + 2.7 * (a - 1) ** 3 + 1.7 * (a - 1) ** 2;
const bounce = (a) => {
  const n = 7.5625;
  const d = 2.75;
  if (a < 1 / d) return n * a * a;
  if (a < 2 / d) return n * (a - 1.5 / d) ** 2 + 0.75;
  if (a < 2.5 / d) return n * (a - 2.25 / d) ** 2 + 0.9375;
  return n * (a - 2.625 / d) ** 2 + 0.984375;
};

// Rows and columns of the effects that move pieces.
const pieces = { blinds: [10, 1], mosaic: [6, 9], shatter: [5, 7] };

let probe = null;
let output = null;

/** The part of the frame that has anything on it, or null for an empty frame. */
function contentBox(frame) {
  probe ??= document.createElement('canvas');
  const width = 160;
  const height = Math.max(1, Math.round(width * frame.height / frame.width));
  if (probe.width !== width || probe.height !== height) Object.assign(probe, { width, height });
  const context = probe.getContext('2d', { willReadFrequently: true });
  context.clearRect(0, 0, width, height);
  context.drawImage(frame, 0, 0, width, height);
  const pixels = context.getImageData(0, 0, width, height).data;
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (pixels[(y * width + x) * 4 + 3] <= 8) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < 0) return null;
  const sx = frame.width / width;
  const sy = frame.height / height;
  return { x: left * sx, y: top * sy, width: (right - left + 1) * sx, height: (bottom - top + 1) * sy };
}

/** Draws `part` of the frame, scaled and turned about (cx, cy) and shifted. */
function draw(context, frame, part, { sx = 1, sy = 1, angle = 0, dx = 0, dy = 0, alpha = 1, cx, cy }) {
  if (alpha <= 0 || sx <= 0 || sy <= 0) return;
  context.save();
  context.globalAlpha = clamp(alpha);
  context.translate(cx + dx, cy + dy);
  context.rotate(angle);
  context.scale(sx, sy);
  context.drawImage(frame, part.x, part.y, part.width, part.height, part.x - cx, part.y - cy, part.width, part.height);
  context.restore();
}

/**
 * The frame with its content on the way out: `a` is 1 while it is in place and 0 once it is
 * gone. Returns a canvas that is reused by the next call.
 */
export function exitFrame(frame, effect, a) {
  if (a >= 1) return frame;
  output ??= document.createElement('canvas');
  const { width: W, height: H } = frame;
  output.over = frame.over;
  // The size of the output frame within this one, which the effects travel by.
  const [overX, overY] = frame.over ?? [1, 1];
  const [wide, tall] = [W / overX, H / overY];
  if (output.width !== W || output.height !== H) Object.assign(output, { width: W, height: H });
  const context = output.getContext('2d');
  context.clearRect(0, 0, W, H);
  if (a <= 0) return output;
  const box = contentBox(frame);
  if (!box) return output;
  const s = ease(a);
  const centre = { cx: box.x + box.width / 2, cy: box.y + box.height / 2 };
  const all = { x: 0, y: 0, width: W, height: H };
  const whole = (pose) => draw(context, frame, all, { ...centre, ...pose });

  if (effect === 'left' || effect === 'right') whole({ dx: (effect === 'left' ? -1 : 1) * (1 - s) * wide, alpha: 2 * a });
  else if (effect === 'top' || effect === 'bottom') whole({ dy: (effect === 'top' ? -1 : 1) * (1 - s) * tall, alpha: 2 * a });
  else if (effect === 'zoom') whole({ sx: s, sy: s, alpha: 2 * a });
  else if (effect === 'shrink') whole({ sx: 1 + 1.8 * (1 - s), sy: 1 + 1.8 * (1 - s), alpha: s });
  else if (effect === 'spin') whole({ angle: -(1 - s) * Math.PI * 2, sx: s, sy: s, alpha: 2 * a });
  else if (effect === 'flipY') whole({ sx: Math.cos((1 - s) * Math.PI / 2), alpha: 3 * a });
  else if (effect === 'flipX') whole({ sy: Math.cos((1 - s) * Math.PI / 2), alpha: 3 * a });
  else if (effect === 'drop') whole({ dy: -(1 - bounce(a)) * tall, alpha: 4 * a });
  else if (effect === 'pop') whole({ sx: Math.max(0, back(a)), sy: Math.max(0, back(a)), alpha: 3 * a });
  else if (effect === 'swing') {
    // Hangs from its top edge.
    whole({ cy: box.y, sy: Math.cos((1 - a) * Math.cos(a * 3 * Math.PI) * Math.PI / 2.3), alpha: 3 * a });
  } else if (effect === 'unroll') whole({ cx: box.x, sx: Math.max(1e-3, s), alpha: 3 * a });
  else if (pieces[effect]) {
    const [rows, columns] = pieces[effect];
    const [w, h] = [box.width / columns, box.height / rows];
    for (let i = 0; i < rows * columns; i++) {
      const part = { x: box.x + (i % columns) * w, y: box.y + Math.floor(i / columns) * h, width: w, height: h };
      const pose = { cx: part.x + w / 2, cy: part.y + h / 2 };
      if (effect === 'blinds') Object.assign(pose, { sy: Math.max(1e-3, s), alpha: 3 * a });
      else {
        // Pieces leave one after another, in an order fixed by their number.
        const late = (i * 37 % 63) / 63 * 0.45;
        const p = ease(clamp((a - late) / 0.55));
        if (effect === 'mosaic') Object.assign(pose, { sx: Math.abs(Math.cos((1 - p) * Math.PI)), sy: 1 + 0.3 * (1 - p), alpha: p });
        else {
          const toward = i * 2.4;
          const reach = 7 * (1 - p) * tall / 8;
          Object.assign(pose, { angle: -(1 - p) * 4, sy: Math.abs(Math.cos((1 - p) * 3)),
            dx: Math.cos(toward) * reach, dy: -Math.sin(toward) * reach, alpha: 2.5 * p });
        }
      }
      draw(context, frame, part, pose);
    }
  } else whole({ alpha: s });
  return output;
}
