const radians = Math.PI / 180;
const tau = 2 * Math.PI;
const pivots = { center: [0.5, 0.5], left: [0, 0.5], right: [1, 0.5], top: [0.5, 0], bottom: [0.5, 1] };
const spinAxes = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], mixed: [0.66, 1, 0.45] };

function poseAt(progress, options, { width, height }) {
  const remaining = 1 - progress;
  const turn = remaining ** 1.25;
  const angles = [options.pitch * radians, options.turn * radians, options.roll * radians];
  if (options.mode === 'classic') {
    return { angles: angles.map((angle) => angle * turn), scale: 1, x: 0, y: 0 };
  }
  if (options.mode === 'rebound') {
    const swing = options.swing / 100;
    const beat = progress * tau * 1.65;
    const settle = turn * (1 - swing + swing * Math.cos(beat));
    const wobble = Math.sin(beat) * remaining ** 2 * swing;
    return { angles: [angles[0] * settle + wobble * 0.43, angles[1] * settle, angles[2] * settle - wobble * 0.29],
      scale: 1 - wobble * 0.13, x: 0, y: 0 };
  }

  const travel = options.travel / 100 * remaining ** 2;
  const spin = options.spin * tau * remaining ** 1.85;
  const rotation = angles.map((angle, index) => angle * turn + spin * spinAxes[options.spinAxis][index]);
  if (options.mode === 'spiral') {
    const orbit = options.orbit / 100 * remaining ** 1.55;
    const direction = options.spin < 0 ? -1 : 1;
    const arc = direction * tau * (1 + Math.abs(options.spin) * 0.35) * remaining + Math.PI / 5;
    const ripple = Math.sin(arc * 1.4) * orbit;
    rotation[0] += ripple * 0.63;
    rotation[1] -= ripple * 0.55;
    return { angles: rotation, scale: 1 / (1 + 2.2 * travel), x: Math.cos(arc) * orbit * width * 0.36,
      y: Math.sin(arc) * orbit * height * 0.32 };
  }
  const distance = options.mode === 'camera' ? -0.78 : 4;
  return { angles: rotation, scale: 1 / (1 + distance * travel), x: 0, y: 0 };
}

function drawVerticalTurn(ctx, layer, axis, centerY, angle, depth) {
  const { canvas, x, y, w, h } = layer;
  const shortening = Math.cos(angle);
  const slope = Math.sin(angle) * depth / (150 * w);
  const perspective = (at) => 1 / (1 + (at - axis) * slope);
  const project = (at) => axis + (at - axis) * shortening * perspective(at);
  const strip = Math.max(1, Math.ceil(canvas.width / 80));
  for (let pixel = 0; pixel < canvas.width; pixel += strip) {
    const count = Math.min(strip, canvas.width - pixel);
    const from = x + w * pixel / canvas.width;
    const to = from + w * count / canvas.width;
    const scale = perspective((from + to) / 2);
    ctx.drawImage(canvas, pixel, 0, count, canvas.height,
      project(from), centerY + (y - centerY) * scale, project(to) - project(from), h * scale);
  }
}

function drawProjected(ctx, { canvas, x, y, w, h }, pivotX, pivotY, pose, depth) {
  const [pitch, yaw, roll] = pose.angles;
  const sx = Math.sin(pitch), cx = Math.cos(pitch);
  const sy = Math.sin(yaw), cy = Math.cos(yaw);
  const sz = Math.sin(roll), cz = Math.cos(roll);
  if (Math.abs(cx * cy) < 1e-5) return;

  const ax = cz * cy, ay = sz * cy;
  const bx = -cz * sy * sx - sz * cx, by = -sz * sy * sx + cz * cx;
  const zx = sy, zy = cy * sx;
  const scale = pose.scale;
  const left = x - pivotX;
  const top = y - pivotY;
  ctx.translate(pivotX + pose.x, pivotY + pose.y);

  const length = Math.hypot(zx, zy);
  if (!depth || length < 1e-6) {
    ctx.transform(ax * scale, ay * scale, bx * scale, by * scale, 0, 0);
    ctx.drawImage(canvas, left, top, w, h);
    return;
  }

  // Perspective changes across each slice and stays constant along its long edge.
  const ux = zx / length, uy = zy / length;
  const alongX = ax * ux + bx * uy, alongY = ay * ux + by * uy;
  const acrossX = -ax * uy + bx * ux, acrossY = -ay * uy + by * ux;
  const corners = [left, left + w].flatMap((a) => [top, top + h].map((b) => [ux * a + uy * b, -uy * a + ux * b]));
  const u = corners.map((corner) => corner[0]);
  const v = corners.map((corner) => corner[1]);
  const start = Math.min(...u), end = Math.max(...u);
  const low = Math.min(...v), span = Math.max(...v) - low;
  const slope = length * depth / (150 * Math.hypot(w, h));
  const zoom = (at) => scale / (1 + slope * at);
  const project = (at) => at * zoom(at);
  const slices = Math.min(96, Math.max(1, Math.ceil((end - start) / 5)));
  const step = (end - start) / slices;
  const overlap = Math.min(step * 0.2, 0.55 / Math.max(0.6, scale));
  for (let index = 0; index < slices; index += 1) {
    const from = start + step * index;
    const to = from + step;
    const projected = project(from);
    const along = (project(to) - projected) / step;
    const across = zoom(from + step / 2);
    const origin = projected - from * along;
    ctx.save();
    ctx.transform(alongX * along, alongY * along, acrossX * across, acrossY * across, alongX * origin, alongY * origin);
    ctx.beginPath();
    ctx.rect(from - overlap, low, step + 2 * overlap, span);
    ctx.clip();
    ctx.transform(ux, -uy, uy, ux, 0, 0);
    ctx.drawImage(canvas, left, top, w, h);
    ctx.restore();
  }
}

export function drawCaptionTurn(ctx, layer, bounds, progress, options) {
  const [left, top, width, height] = bounds;
  const [x, y] = pivots[options.pivot];
  const pivotX = left + x * width;
  const pivotY = top + y * height;
  const fade = Math.min(1, progress * 100 / options.fade);
  ctx.globalAlpha *= fade * fade * (3 - 2 * fade);
  const pose = poseAt(progress, options, ctx.canvas);
  if (options.mode === 'classic' && !options.pitch && !options.roll && Math.abs(options.turn) <= 89) {
    drawVerticalTurn(ctx, layer, pivotX, pivotY, pose.angles[1], options.depth);
    return;
  }
  drawProjected(ctx, layer, pivotX, pivotY, pose, options.depth);
}
