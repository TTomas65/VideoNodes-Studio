const diagonal = Math.sqrt(3);
const directions = { right: [1, 0], left: [-1, 0], down: [0, 1], up: [0, -1] };
const grids = new WeakMap();
const clamp = (value) => Math.min(1, Math.max(0, value));
const smooth = (value) => value * value * (3 - 2 * value);

function random(tile, channel) {
  const seed = Math.imul(tile + 1, 0x9e3779b1) ^ Math.imul(channel + 1, 0x85ebca77);
  const bits = Math.imul(seed ^ (seed >>> 16), 0x27d4eb2d);
  return ((bits ^ (bits >>> 15)) >>> 0) / 4294967296;
}

function hexagon(radius) {
  const path = new Path2D();
  path.moveTo(0, -radius);
  for (let corner = 1; corner < 6; corner++) {
    const angle = corner * Math.PI / 3;
    path.lineTo(radius * Math.sin(angle), -radius * Math.cos(angle));
  }
  path.closePath();
  return path;
}

function getGrid(canvas, width, height, pieceSize) {
  const cached = grids.get(canvas);
  if (cached?.width === width && cached.height === height && cached.pieceSize === pieceSize) return cached;
  const unit = Math.min(width, height);
  const step = Math.max(4, unit * pieceSize / 100);
  const radius = step / diagonal;
  const rowStep = radius * 1.5;
  const path = hexagon(radius + .65);
  const tiles = [];
  const frameRadius = Math.hypot(width / 2, height / 2);
  for (let row = 0; row * rowStep - radius < height; row++) {
    const y = row * rowStep;
    for (let column = 0; column * step < width + step; column++) {
      const x = (column - (row & 1) * .5) * step;
      const left = Math.max(0, Math.floor(x - step / 2 - 1));
      const top = Math.max(0, Math.floor(y - radius - 1));
      const right = Math.min(width, Math.ceil(x + step / 2 + 1));
      const bottom = Math.min(height, Math.ceil(y + radius + 1));
      if (right <= left || bottom <= top) continue;
      const tile = tiles.length;
      const radiusOrder = Math.hypot(x - width / 2, y - height / 2) / frameRadius;
      const heading = Math.atan2(y - height / 2, x - width / 2) + (random(tile, 1) - .5) * 2.8;
      const force = .3 + random(tile, 2) * .7;
      tiles.push({
        x, y, left, top, width: right - left, height: bottom - top,
        release: .27 * clamp(radiusOrder) + .13 * random(tile, 3),
        land: .76 + .17 * clamp(radiusOrder) + .07 * random(tile, 4),
        driftX: Math.cos(heading) * force,
        driftY: Math.sin(heading) * force,
        spin: (random(tile, 5) - .5) * 9,
        axis: random(tile, 6) * Math.PI,
        depth: random(tile, 7) - .5,
        wobble: random(tile, 8) * Math.PI * 2,
      });
    }
  }
  const grid = { width, height, unit, step, pieceSize, path, tiles };
  grids.set(canvas, grid);
  return grid;
}

function paintPiece(ctx, image, path, tile) {
  const { x, y, left, top, width, height } = tile;
  ctx.clip(path);
  ctx.drawImage(image, left, top, width, height, left - x, top - y, width, height);
}

export function drawHexShatter(ctx, outgoing, incoming, progress, settings) {
  const { width, height } = outgoing;
  const grid = getGrid(ctx.canvas, width, height, settings.pieceSize);
  const { tiles, unit, path, step } = grid;
  const [windX, windY] = directions[settings.windDirection];
  const spread = settings.spread * unit / 100;
  const wind = settings.wind * unit / 100;
  const fall = settings.fall * unit / 100;
  const turbulence = settings.turbulence * unit / 100;
  const spin = settings.spin / 100;
  const moving = [];
  ctx.fillStyle = settings.background;
  ctx.fillRect(0, 0, width, height);

  for (const tile of tiles) {
    const phase = clamp((progress - tile.release) / (tile.land - tile.release));
    if (phase === 0 || phase === 1) {
      ctx.save();
      ctx.translate(tile.x, tile.y);
      paintPiece(ctx, phase === 0 ? outgoing : incoming, path, tile);
      ctx.restore();
      continue;
    }

    // Both halves of the flight share the same position curve. Only the visible face
    // changes when the rotating piece is edge-on.
    const drift = smooth(Math.sin(phase * Math.PI));
    const gust = phase * Math.PI * 3 + tile.wobble;
    const x = tile.x + drift * (spread * tile.driftX + windX * wind * (.54 + phase * .43)
      + turbulence * .3 * Math.sin(gust));
    const y = tile.y + drift * (spread * tile.driftY * .69 + windY * wind * (.54 + phase * .43)
      + fall * (.24 + phase * .78) + turbulence * .3 * Math.cos(gust * 1.19));
    if (x < -step * 2 || x > width + step * 2 || y < -step * 2 || y > height + step * 2) continue;
    const turn = smooth(phase) * Math.PI;
    const facing = Math.abs(Math.cos(turn));
    if (facing * step < .3) continue;
    const depth = tile.depth * drift;
    const scale = 1 - drift * .17 + depth * .39;
    moving.push({ tile, x, y, depth, scale, facing, torque: tile.spin * spin * drift,
      frame: turn < Math.PI / 2 ? outgoing : incoming });
  }

  moving.sort((a, b) => a.depth - b.depth);
  for (const { tile, x, y, scale, facing, torque, frame } of moving) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(torque + tile.axis);
    ctx.scale(scale * facing, scale);
    ctx.rotate(-tile.axis);
    paintPiece(ctx, frame, path, tile);
    ctx.restore();
  }
}
