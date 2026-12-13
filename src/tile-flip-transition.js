const clamp = (value) => Math.min(1, Math.max(0, value));
const smooth = (value) => value * value * (3 - 2 * value);

function paintGrid(ctx, width, height, columns, rows, progress, reverse, removing, lineWidth) {
  if ((!removing && progress === 0) || (removing && progress === 1)) return;
  const feather = .24;
  const edge = (1 + feather) * progress - feather;
  const x = (fraction) => width * (reverse ? 1 - fraction : fraction);
  const shade = ctx.createLinearGradient(x(edge), 0, x(edge + feather), 0);
  for (const stop of [0, .25, .5, .75, 1]) {
    shade.addColorStop(stop, `rgba(0, 0, 0, ${removing ? smooth(stop) : 1 - smooth(stop)})`);
  }
  ctx.strokeStyle = shade;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  for (let column = 1; column < columns; column++) {
    const at = Math.round(column * width / columns);
    ctx.moveTo(at, 0);
    ctx.lineTo(at, height);
  }
  for (let row = 1; row < rows; row++) {
    const at = Math.round(row * height / rows);
    ctx.moveTo(0, at);
    ctx.lineTo(width, at);
  }
  ctx.stroke();
}

function polygon(ctx, points) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let index = 1; index < points.length; index++) ctx.lineTo(points[index][0], points[index][1]);
  ctx.closePath();
}

function paintTriangle(ctx, image, { x, y, width, height }, points, origin, horizontal, vertical) {
  ctx.save();
  polygon(ctx, points);
  ctx.clip();
  ctx.transform(horizontal[0], horizontal[1], vertical[0], vertical[1], origin[0], origin[1]);
  ctx.drawImage(image, x, y, width, height, 0, 0, 1, 1);
  ctx.restore();
}

const difference = (first, last) => [first[0] - last[0], first[1] - last[1]];

function paintRotatingTile(ctx, image, tile, angle, axisX, axisY, lift, lineWidth) {
  const { x, y, width, height } = tile;
  const cx = x + width / 2;
  const cy = y + height / 2;
  const cosine = Math.cos(angle);
  if (cosine * Math.min(width, height) < .16) return;
  const sine = Math.sin(angle);
  const camera = Math.max(width, height) * 2.45;
  function project(dx, dy) {
    const perpendicular = dx * -axisY + dy * axisX;
    const parallel = dx * axisX + dy * axisY;
    const factor = camera / (camera - perpendicular * sine - lift);
    return [cx + (parallel * axisX - perpendicular * cosine * axisY) * factor,
      cy + (parallel * axisY + perpendicular * cosine * axisX) * factor];
  }
  const a = project(-width / 2, -height / 2);
  const b = project(width / 2, -height / 2);
  const c = project(width / 2, height / 2);
  const d = project(-width / 2, height / 2);
  const diagonal = Math.hypot(b[0] - d[0], b[1] - d[1]);
  // The small overlap keeps antialiased triangle edges from opening a seam in the tile.
  const offset = [(b[1] - d[1]) * .7 / diagonal, (d[0] - b[0]) * .7 / diagonal];
  const padded = (point, sign) => [point[0] + offset[0] * sign, point[1] + offset[1] * sign];
  ctx.save();
  polygon(ctx, [a, b, c, d]);
  ctx.clip();
  paintTriangle(ctx, image, tile, [a, padded(b, -1), padded(d, -1)], a, difference(b, a), difference(d, a));
  paintTriangle(ctx, image, tile, [padded(b, 1), c, padded(d, 1)],
    [b[0] + d[0] - c[0], b[1] + d[1] - c[1]], difference(c, d), difference(c, b));
  polygon(ctx, [a, b, c, d]);
  ctx.fillStyle = `rgba(0, 0, 0, ${Math.abs(sine) * .45})`;
  ctx.fill();
  ctx.lineWidth = lineWidth;
  ctx.strokeStyle = '#000';
  ctx.stroke();
  ctx.restore();
}

export function drawTileFlip(ctx, outgoing, incoming, progress, settings) {
  const { width, height } = outgoing;
  const { columns, rows, variant, direction, gridTime, gridWidth, flipTime } = settings;
  const phase = gridTime / 100;
  const reverse = direction === 'left';
  const lineWidth = Math.max(.55, gridWidth * Math.min(width, height) / 1080);
  if (progress <= phase || progress >= 1 - phase) {
    const removing = progress >= 1 - phase;
    ctx.drawImage(removing ? incoming : outgoing, 0, 0);
    const gridProgress = removing ? (progress - 1 + phase) / phase : progress / phase;
    paintGrid(ctx, width, height, columns, rows, clamp(gridProgress), reverse, removing, lineWidth);
    return;
  }

  const wave = (progress - phase) / (1 - 2 * phase);
  const span = flipTime / 100;
  const radial = variant === 'radial';
  const tileWidth = width / columns;
  const tileHeight = height / rows;
  const originX = reverse ? width - tileWidth * 1.1 : tileWidth * 1.1;
  const radialExtent = Math.hypot(width - tileWidth * 1.6, (height - tileHeight) / 2);
  const rotating = [];
  // The gaps between rotating tiles mask lower layers for the entire flip phase.
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);

  for (let row = 0; row < rows; row++) {
    const y = Math.round(row * tileHeight);
    const h = Math.round((row + 1) * tileHeight) - y;
    for (let column = 0; column < columns; column++) {
      const x = Math.round(column * tileWidth);
      const w = Math.round((column + 1) * tileWidth) - x;
      if (w === 0 || h === 0) continue;
      const dx = (column + .5) * tileWidth - originX;
      const dy = (row + .5) * tileHeight - height / 2;
      const radius = Math.hypot(dx, dy);
      const order = radial ? radius / radialExtent
        : ((reverse ? columns - 1 - column : column) + .42 * row / (rows - 1)) / (columns - 1 + .42);
      const local = clamp((wave - clamp(order) * (1 - span)) / span);
      const inset = Math.min(lineWidth / 2, w / 4, h / 4);
      if (local === 0 || local === 1) {
        const frame = local === 0 ? outgoing : incoming;
        const left = column === 0 ? 0 : inset;
        const right = column === columns - 1 ? 0 : inset;
        const top = row === 0 ? 0 : inset;
        const bottom = row === rows - 1 ? 0 : inset;
        const crop = [x + left, y + top, w - left - right, h - top - bottom];
        ctx.drawImage(frame, ...crop, ...crop);
        continue;
      }

      const turn = smooth(local);
      // Reorient the incoming face after the edge-on moment so it reads normally at rest.
      const angle = (turn < .5 ? turn : turn - 1) * Math.PI * (reverse ? -1 : 1);
      const [axisX, axisY] = radial && radius > .01 ? [-dy / radius, dx / radius] : [0, 1];
      rotating.push({ frame: turn < .5 ? outgoing : incoming, tile: { x, y, width: w, height: h },
        angle, axisX, axisY, lift: Math.sin(Math.PI * turn) * Math.min(w, h) * (radial ? .17 : .08) });
    }
  }
  for (const { frame, tile, angle, axisX, axisY, lift } of rotating) {
    paintRotatingTile(ctx, frame, tile, angle, axisX, axisY, lift, lineWidth);
  }
}
