// World distances are expressed in viewport heights at the focal plane.
export const galleryFocal = .5 / Math.tan(19 * Math.PI / 180);

// Use identical surface samples in the textured GPU mesh and the 2D preview.
export function galleryGrid(surface, small = false) {
  if (!surface.warp) return small ? [3, 2] : [5, 3];
  return small ? [8, 4] : [24, 8];
}

export function writeGalleryVertices(surface, columns, rows, out) {
  const { w, h, phase, warp, strength } = surface;
  const cy = Math.cos(surface.yaw), sy = Math.sin(surface.yaw);
  const cp = Math.cos(surface.pitch), sp = Math.sin(surface.pitch);
  const cr = Math.cos(surface.roll), sr = Math.sin(surface.roll);
  let index = 0;
  for (let row = 0; row <= rows; row++) for (let col = 0; col <= columns; col++) {
    const u = col / columns - .5, v = .5 - row / rows;
    let x = u * w, y = v * h, z = 0;
    if (warp === 'wave') {
      const wave = Math.sin(u * 3.8 + phase);
      z = w * strength * wave * .34;
      y += h * strength * Math.sin(u * 4.1 + phase + .6) * .095;
    } else if (warp === 'liquid') {
      const curl = Math.sin(u * 3.15 + phase + v * 1.15);
      y += strength * h * (curl * .25 + Math.sin(u * 5 + phase) * v * .34);
      x += strength * w * Math.sin(v * 3.6 + phase + u * 2.4) * .11;
      z = strength * w * curl * (.35 + v * .32);
    } else if (warp === 'pleat') {
      const fold = Math.abs(((u + .5) * 4) % 1 - .5) * 2;
      z = (fold - .5) * strength * w * .27;
      x *= 1 - .21 * strength;
    } else if (warp === 'diagonal') {
      // Rotate the upper corner around the physical diagonal crease.
      const length = Math.hypot(w, h), ax = w / length, ay = h / length;
      const across = y * ax - x * ay;
      if (across > 0) {
        const fold = strength * 2.34;
        const delta = across * (Math.cos(fold) - 1);
        x -= ay * delta; y += ax * delta; z = across * Math.sin(fold);
      }
    }
    const ry = y * cp - z * sp, rz = y * sp + z * cp;
    const rx = x * cy + rz * sy;
    out[index++] = surface.x + rx * cr - ry * sr;
    out[index++] = surface.y + rx * sr + ry * cr;
    out[index++] = surface.z - x * sy + rz * cy;
  }
}

// Source rectangle -> projected triangle. The same UVs preserve cover/contain on folds.
function paintTriangle(ctx, image, a, b, c, u, v, du, dv, iw, ih, left, top) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.closePath();
  ctx.clip();
  const xx = (b[0] - a[0]) / du, xy = (b[1] - a[1]) / du;
  const yx = (c[0] - a[0]) / dv, yy = (c[1] - a[1]) / dv;
  ctx.transform(xx, xy, yx, yy, a[0] - xx * u - yx * v, a[1] - xy * u - yy * v);
  ctx.fillStyle = '#10121a';
  ctx.fillRect(u + Math.min(0, du), v + Math.min(0, dv), Math.abs(du), Math.abs(dv));
  if (image && iw && ih) ctx.drawImage(image, left, top, iw, ih);
  ctx.restore();
}

const tileCache = new WeakMap();
export function paintGalleryPanel(ctx, image, panel, width, height) {
  const s = panel.gallery;
  const [cols, rows] = galleryGrid(s, width <= 240);
  const vertices = new Float32Array((cols + 1) * (rows + 1) * 3);
  writeGalleryVertices(s, cols, rows, vertices);
  const points = [];
  for (let i = 0; i < vertices.length; i += 3) {
    const k = galleryFocal * height / Math.max(.02, galleryFocal - vertices[i + 2]);
    points.push([width / 2 + vertices[i] * k, height / 2 - vertices[i + 1] * k]);
  }
  const sw = image?.displayWidth ?? image?.videoWidth ?? image?.width ?? 0;
  const sh = image?.displayHeight ?? image?.videoHeight ?? image?.height ?? 0;
  const fit = sw && sh ? (panel.fit === 'contain' ? Math.min : Math.max)(1 / sw, 1 / (panel.ratio * sh)) : 0;
  const iw = sw * fit, ih = sh * fit * panel.ratio;
  // Rasterize the whole panel at full opacity, then apply opacity/shading once across triangle seams.
  let tile = tileCache.get(ctx);
  if (!tile) {
    tile = document.createElement('canvas').getContext('2d');
    tileCache.set(ctx, tile);
  }
  if (tile.canvas.width !== width || tile.canvas.height !== height) {
    tile.canvas.width = width; tile.canvas.height = height;
  }
  tile.clearRect(0, 0, width, height);
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
    const idx = row * (cols + 1) + col, bottom = idx + cols + 1;
    const u = col / cols, v = row / rows, du = 1 / cols, dv = 1 / rows;
    paintTriangle(tile, image, points[idx], points[idx + 1], points[bottom], u, v, du, dv, iw, ih, (1-iw)/2, (1-ih)/2);
    paintTriangle(tile, image, points[bottom+1], points[bottom], points[idx+1], u+du, v+dv, -du, -dv, iw, ih, (1-iw)/2, (1-ih)/2);
  }
  tile.save();
  tile.globalCompositeOperation = 'source-atop';
  tile.fillStyle = 'rgba(0,0,0,' + (1 - s.shade) + ')';
  tile.fillRect(0, 0, width, height);
  tile.restore();
  ctx.save();
  ctx.globalAlpha = panel.opacity;
  ctx.drawImage(tile.canvas, 0, 0);
  ctx.restore();
}
