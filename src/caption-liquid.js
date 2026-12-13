import { seededRandom } from './background-random.js';

const clamp = (value) => Math.max(0, Math.min(1, value));
const smooth = (value) => value * value * (3 - 2 * value);
const easeOut = (value) => 1 - (1 - value) ** 3;
const feather = 0.05;
const cover = (value, front) => clamp((front - value) / feather + 0.5);
const diagonal = Math.SQRT2;
const originVectors = {
  'top-right': [1, -1], 'top-left': [-1, -1], 'bottom-right': [1, 1], 'bottom-left': [-1, 1],
  top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0], center: [0, 0],
};
const waypointCount = 24;

function sampleCaption(layout) {
  const [left, top, width, height] = layout.inkBounds ?? layout.wipe;
  const pad = Math.max(6, layout.fontSize * 0.42);
  const x = left - pad;
  const y = top - pad;
  const w = width + pad * 2;
  const h = height + pad * 2;
  const scale = Math.min(1, 1100 / Math.max(w, h), Math.sqrt(300000 / (w * h)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(w * scale));
  canvas.height = Math.max(1, Math.ceil(h * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.setTransform(canvas.width / w, 0, 0, canvas.height / h, -x * canvas.width / w, -y * canvas.height / h);
  layout.draw(undefined, 0, undefined, 0, context);
  return { canvas, context, x, y, w, h };
}

function findComponents(ink, width, height) {
  const labels = new Int32Array(width * height).fill(-1);
  const stack = new Int32Array(width * height);
  const list = [];
  for (let start = 0; start < ink.length; start += 1) {
    if (!ink[start] || labels[start] >= 0) continue;
    const pixels = [];
    let top = 0;
    let minX = width;
    let maxX = 0;
    let minY = height;
    let maxY = 0;
    labels[start] = list.length;
    stack[top++] = start;
    while (top) {
      const pixel = stack[--top];
      pixels.push(pixel);
      const px = pixel % width;
      const py = (pixel - px) / width;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
      for (let dy = -1; dy <= 1; dy += 1) {
        const ny = py + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = px + dx;
          if (nx < 0 || nx >= width || (!dx && !dy)) continue;
          const next = ny * width + nx;
          if (ink[next] && labels[next] < 0) {
            labels[next] = list.length;
            stack[top++] = next;
          }
        }
      }
    }
    list.push({ pixels, minX, maxX, minY, maxY });
  }
  return list;
}

// Dots, accents and punctuation belong to the letter below or above them, so they pour together.
function mergeLetters(list, gap) {
  const parent = list.map((_, index) => index);
  const find = (index) => {
    while (parent[index] !== index) {
      parent[index] = parent[parent[index]];
      index = parent[index];
    }
    return index;
  };
  for (let a = 0; a < list.length; a += 1) {
    for (let b = a + 1; b < list.length; b += 1) {
      const first = list[a];
      const second = list[b];
      const overlap = Math.min(first.maxX, second.maxX) - Math.max(first.minX, second.minX) + 1;
      const narrower = Math.min(first.maxX - first.minX, second.maxX - second.minX) + 1;
      const vertical = Math.max(first.minY, second.minY) - Math.min(first.maxY, second.maxY);
      if (overlap >= narrower * 0.5 && vertical <= gap) parent[find(a)] = find(b);
    }
  }
  const merged = new Map();
  list.forEach((component, index) => {
    const key = find(index);
    const group = merged.get(key) ?? { components: [], minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
    group.components.push(component);
    group.minX = Math.min(group.minX, component.minX);
    group.maxX = Math.max(group.maxX, component.maxX);
    group.minY = Math.min(group.minY, component.minY);
    group.maxY = Math.max(group.maxY, component.maxY);
    merged.set(key, group);
  });
  return [...merged.values()].map((group) => ({
    ...group, pixels: group.components.flatMap(({ pixels }) => pixels),
    centerX: (group.minX + group.maxX) / 2, centerY: (group.minY + group.maxY) / 2,
  }));
}

function orderLines(groups, em) {
  const byHeight = groups.slice().sort((a, b) => a.centerY - b.centerY);
  const lines = [];
  for (const group of byHeight) {
    const line = lines.at(-1);
    if (line && Math.abs(group.centerY - line.centerY) <= em * 0.55) {
      line.groups.push(group);
      line.centerY = (line.centerY * (line.groups.length - 1) + group.centerY) / line.groups.length;
    } else lines.push({ centerY: group.centerY, groups: [group] });
  }
  return lines.flatMap(({ groups: members }) => members.sort((a, b) => a.minX - b.minX));
}

function seedFor(part, origin, width) {
  const [sx, sy] = originVectors[origin] ?? originVectors['top-right'];
  const centerX = (part.minX + part.maxX) / 2;
  const centerY = (part.minY + part.maxY) / 2;
  const halfWidth = Math.max(1, (part.maxX - part.minX) / 2);
  const halfHeight = Math.max(1, (part.maxY - part.minY) / 2);
  let best = part.pixels[0];
  let bestScore = -Infinity;
  for (const pixel of part.pixels) {
    const px = pixel % width;
    const py = (pixel - px) / width;
    const dx = (px - centerX) / halfWidth;
    const dy = (py - centerY) / halfHeight;
    const score = origin === 'center' ? -Math.hypot(dx, dy) : sx * dx + sy * dy;
    if (score > bestScore) {
      bestScore = score;
      best = pixel;
    }
  }
  return best;
}

// Liquid travels along the ink of the letter, so the front follows the strokes instead of a straight line.
function flowField(group, width, height, scratch, seed) {
  const { pixels } = group;
  const count = pixels.length;
  const dist = new Float32Array(count).fill(Infinity);
  const heapCost = new Float32Array(count * 8 + 8);
  const heapItem = new Int32Array(count * 8 + 8);
  let size = 0;
  const push = (cost, item) => {
    let index = size;
    size += 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (heapCost[parent] <= cost) break;
      heapCost[index] = heapCost[parent];
      heapItem[index] = heapItem[parent];
      index = parent;
    }
    heapCost[index] = cost;
    heapItem[index] = item;
  };
  const pop = () => {
    const item = heapItem[0];
    const cost = heapCost[0];
    size -= 1;
    if (size) {
      const lastCost = heapCost[size];
      const lastItem = heapItem[size];
      let index = 0;
      for (;;) {
        let child = index * 2 + 1;
        if (child >= size) break;
        if (child + 1 < size && heapCost[child + 1] < heapCost[child]) child += 1;
        if (heapCost[child] >= lastCost) break;
        heapCost[index] = heapCost[child];
        heapItem[index] = heapItem[child];
        index = child;
      }
      heapCost[index] = lastCost;
      heapItem[index] = lastItem;
    }
    return { item, cost };
  };

  for (let index = 0; index < count; index += 1) scratch[pixels[index]] = index;
  const seedIndex = scratch[seed];
  dist[seedIndex] = 0;
  push(0, seedIndex);
  while (size) {
    const { item, cost } = pop();
    if (cost > dist[item]) continue;
    const px = pixels[item] % width;
    const py = (pixels[item] - px) / width;
    for (let dy = -1; dy <= 1; dy += 1) {
      const ny = py + dy;
      if (ny < 0 || ny >= height) continue;
      for (let dx = -1; dx <= 1; dx += 1) {
        const nx = px + dx;
        if (nx < 0 || nx >= width || (!dx && !dy)) continue;
        const next = scratch[ny * width + nx];
        if (next < 0) continue;
        const candidate = cost + (dx && dy ? diagonal : 1);
        if (candidate < dist[next]) {
          dist[next] = candidate;
          push(candidate, next);
        }
      }
    }
  }
  for (let index = 0; index < count; index += 1) scratch[pixels[index]] = -1;

  let far = 0;
  for (const value of dist) if (value < Infinity && value > far) far = value;
  const flow = new Float32Array(count);
  for (let index = 0; index < count; index += 1) flow[index] = dist[index] === Infinity ? 1 : far ? dist[index] / far : 0;
  return flow;
}

function waypointsFor(group, flow, width) {
  const buckets = Array.from({ length: waypointCount }, () => ({ sum: 0, x: 0, y: 0 }));
  group.pixels.forEach((pixel, position) => {
    const bucket = buckets[Math.min(waypointCount - 1, Math.floor(flow[position] * waypointCount))];
    const px = pixel % width;
    bucket.sum += 1;
    bucket.x += px;
    bucket.y += (pixel - px) / width;
  });
  return buckets.flatMap(({ sum, x, y }, index) => (sum
    ? [{ flow: (index + 0.5) / waypointCount, x: x / sum, y: y / sum }] : []));
}

// Distance to the nearest ink pixel, with the index of that pixel so the fat liquid follows the letter.
function distanceField(ink, width, height) {
  const total = width * height;
  const dist = new Float32Array(total).fill(Infinity);
  const near = new Int32Array(total).fill(-1);
  for (let index = 0; index < total; index += 1) {
    if (!ink[index]) continue;
    dist[index] = 0;
    near[index] = index;
  }
  const relax = (from, to, cost) => {
    const value = dist[from] + cost;
    if (value < dist[to]) {
      dist[to] = value;
      near[to] = near[from];
    }
  };
  for (let py = 0; py < height; py += 1) {
    for (let px = 0; px < width; px += 1) {
      const index = py * width + px;
      if (px > 0) relax(index - 1, index, 1);
      if (py > 0) {
        relax(index - width, index, 1);
        if (px > 0) relax(index - width - 1, index, diagonal);
        if (px < width - 1) relax(index - width + 1, index, diagonal);
      }
    }
  }
  for (let py = height - 1; py >= 0; py -= 1) {
    for (let px = width - 1; px >= 0; px -= 1) {
      const index = py * width + px;
      if (px < width - 1) relax(index + 1, index, 1);
      if (py < height - 1) {
        relax(index + width, index, 1);
        if (px < width - 1) relax(index + width + 1, index, diagonal);
        if (px > 0) relax(index + width - 1, index, diagonal);
      }
    }
  }
  return { dist, near };
}

function analyse(layout, origin) {
  const { canvas, context, x, y, w, h } = sampleCaption(layout);
  const width = canvas.width;
  const height = canvas.height;
  const total = width * height;
  const source = context.getImageData(0, 0, width, height).data;
  const ink = new Uint8Array(total);
  let found = false;
  for (let index = 0; index < total; index += 1) {
    if (source[index * 4 + 3] < 48) continue;
    ink[index] = 1;
    found = true;
  }
  if (!found) return null;

  const em = Math.max(3, layout.fontSize * (width / w));
  const groups = orderLines(mergeLetters(findComponents(ink, width, height), em * 0.45), em);
  if (!groups.length) return null;
  const groupOf = new Int32Array(total).fill(-1);
  const flowOf = new Float32Array(total);
  const scratch = new Int32Array(total).fill(-1);
  const random = seededRandom(90210);
  groups.forEach((group, index) => {
    group.index = index;
    let largest = group.components[0];
    for (const component of group.components) {
      if (component.pixels.length > largest.pixels.length) largest = component;
      // Every part of a letter pours from its own origin, so accents and dots follow their own stroke.
      const flow = flowField(component, width, height, scratch, seedFor(component, origin, width));
      component.pixels.forEach((pixel, position) => {
        groupOf[pixel] = index;
        flowOf[pixel] = flow[position];
      });
      component.flow = flow;
    }
    group.waypoints = waypointsFor(largest, largest.flow, width);
    const density = Math.min(9, 2 + group.pixels.length / (em * em * 0.4));
    group.droplets = Array.from({ length: Math.round(density) }, () => ({
      flow: random() * 0.9, angle: random() * Math.PI * 2, distance: 0.22 + random() * 0.8,
      size: 0.016 + random() * 0.028, life: 0.2 + random() * 0.28,
    }));
  });

  const { dist, near } = distanceField(ink, width, height);
  const reach = em * 0.34;
  let count = 0;
  for (let index = 0; index < total; index += 1) if (dist[index] <= reach) count += 1;
  const candPixel = new Int32Array(count);
  const candDist = new Float32Array(count);
  const candNear = new Int32Array(count);
  const candNoise = new Float32Array(count);
  const wave = 5 / em;
  let cursor = 0;
  for (let index = 0; index < total; index += 1) {
    if (dist[index] > reach) continue;
    const px = index % width;
    const py = (index - px) / width;
    candPixel[cursor] = index;
    candDist[cursor] = dist[index];
    candNear[cursor] = near[index];
    candNoise[cursor] = 0.6 * Math.sin(px * wave + py * wave * 0.6) + 0.4 * Math.sin(px * wave * 0.45 - py * wave * 1.3 + 1.7);
    cursor += 1;
  }

  const stage = document.createElement('canvas');
  stage.width = width;
  stage.height = height;
  const stageContext = stage.getContext('2d');
  const liquidStage = document.createElement('canvas');
  liquidStage.width = width;
  liquidStage.height = height;
  const liquidContext = liquidStage.getContext('2d');
  return {
    groups, groupOf, flowOf, candPixel, candDist, candNear, candNoise, source, em, stage, stageContext,
    frame: stageContext.createImageData(width, height), liquidStage, liquidContext,
    liquidFrame: liquidContext.createImageData(width, height), x, y, w, h, unitX: w / width, unitY: h / height,
  };
}

function frontsFor(local, gap, drainPower) {
  // The droplet swells from the origin, the liquid runs ahead of the letter that sets behind it, then drains away.
  const swell = smooth(clamp(local / 0.18));
  const fade = smooth(clamp(local / 0.05));
  const set = smooth(clamp((local - 0.06) / 0.62));
  const head = Math.min(1, set + gap * swell);
  const drain = smooth(clamp((local - 0.2) / 0.8)) ** drainPower;
  return { grow: fade, set, head, leadFront: Math.min(1.3, head + 0.16 * swell), drain };
}

function sequenceFor(groups, order, exiting) {
  const ranked = groups.map((_, index) => index);
  if (order === 'rtl') ranked.reverse();
  else if (order === 'center') {
    const center = (Math.min(...groups.map(({ minX }) => minX)) + Math.max(...groups.map(({ maxX }) => maxX))) / 2;
    ranked.sort((a, b) => Math.abs(groups[a].centerX - center) - Math.abs(groups[b].centerX - center));
  } else if (order === 'random') {
    const random = seededRandom(4711);
    for (let index = ranked.length - 1; index > 0; index -= 1) {
      const other = Math.floor(random() * (index + 1));
      [ranked[index], ranked[other]] = [ranked[other], ranked[index]];
    }
  }
  if (exiting) ranked.reverse();
  const rank = new Array(groups.length);
  ranked.forEach((groupIndex, position) => { rank[groupIndex] = position; });
  return rank;
}

function pointAt(group, flow) {
  let best = group.waypoints[0];
  for (const point of group.waypoints) {
    if (Math.abs(point.flow - flow) < Math.abs(best.flow - flow)) best = point;
  }
  return best;
}

const tintOf = (value) => {
  const number = parseInt(value.slice(1), 16);
  return [(number >> 16) & 255, (number >> 8) & 255, number & 255];
};

export function makeCaptionLiquid(ctx, layout) {
  const cache = new Map();
  let tint = '#fd5b01';
  let rgb = tintOf(tint);
  return (progress, options, draw, exiting = false) => {
    if (progress <= 0) return;
    if (progress >= 1) { draw(); return; }
    if (!cache.has(options.origin)) cache.set(options.origin, analyse(layout, options.origin));
    const data = cache.get(options.origin);
    if (!data) { draw(); return; }
    if (options.tint !== tint) {
      tint = options.tint;
      rgb = tintOf(tint);
    }

    const {
      groups, groupOf, flowOf, candPixel, candDist, candNear, candNoise, source, em, frame, liquidFrame,
      x, y, w, h, unitX, unitY,
    } = data;
    const [tr, tg, tb] = rgb;
    const thickness = em * 0.045 * options.thickness / 100;
    const wobble = 0.1 * options.wobble / 100;
    const gap = Math.min(1.2, 0.4 * options.flow / 100);
    const drainPower = 0.4 + 0.85 * options.residue / 100;
    const count = groups.length;
    const overlap = options.overlap / 100;
    const span = count > 1 ? 1 / (1 + (count - 1) * (1 - overlap)) : 1;
    const step = count > 1 ? (1 - span) / (count - 1) : 0;
    const rank = sequenceFor(groups, options.order, exiting);
    const local = new Float32Array(count);
    const fronts = new Array(count);
    for (let index = 0; index < count; index += 1) {
      local[index] = clamp((progress - rank[index] * step) / span);
      fronts[index] = frontsFor(local[index], gap, drainPower);
    }

    const out = frame.data;
    const wet = liquidFrame.data;
    out.fill(0);
    wet.fill(0);
    for (let candidate = 0; candidate < candPixel.length; candidate += 1) {
      const distance = candDist[candidate];
      if (distance > thickness) continue;
      const nearest = candNear[candidate];
      const groupIndex = groupOf[nearest];
      const g = local[groupIndex];
      if (g <= 0) continue;
      const p = candPixel[candidate] * 4;
      if (g >= 1) {
        out[p] = source[p];
        out[p + 1] = source[p + 1];
        out[p + 2] = source[p + 2];
        out[p + 3] = source[p + 3];
        continue;
      }
      const front = fronts[groupIndex];
      const flow = flowOf[nearest] + wobble * candNoise[candidate] + (thickness ? distance / thickness * 0.1 : 0);
      if (flow > front.leadFront) continue;
      const dark = cover(flow, front.set) * source[p + 3];
      if (dark > 0) {
        out[p] = source[p];
        out[p + 1] = source[p + 1];
        out[p + 2] = source[p + 2];
        out[p + 3] = dark;
      }
      const fat = distance ? clamp((thickness - distance) / 1.2 + 0.5) * 255 : 255;
      const liquid = flow <= front.head ? fat * front.grow * (1 - cover(flow, front.drain))
        : source[p + 3] * 0.9 * front.grow * (1 - cover(flow, front.leadFront));
      if (liquid <= 0) continue;
      wet[p] = tr;
      wet[p + 1] = tg;
      wet[p + 2] = tb;
      wet[p + 3] = liquid;
    }
    data.stageContext.putImageData(frame, 0, 0);
    ctx.drawImage(data.stage, x, y, w, h);
    data.liquidContext.putImageData(liquidFrame, 0, 0);
    ctx.save();
    // A soft edge hides the steps where the nearest stroke changes between neighbouring pixels.
    if (thickness > 0.5) ctx.filter = `blur(${Math.max(0.4, thickness * unitX * 0.25)}px)`;
    ctx.drawImage(data.liquidStage, x, y, w, h);
    ctx.restore();

    // The leading droplet and the splatter stay crisp, so they are painted as vectors over the layer.
    const baseAlpha = ctx.globalAlpha;
    ctx.fillStyle = tint;
    for (const group of groups) {
      const g = local[group.index];
      if (g <= 0 || g >= 1) continue;
      const front = fronts[group.index];
      const headFade = 1 - smooth(clamp((g - 0.5) / 0.3));
      if (thickness > 0.5 && headFade > 0) {
        const point = pointAt(group, front.head);
        ctx.globalAlpha = baseAlpha * front.grow * headFade;
        ctx.beginPath();
        ctx.arc(x + point.x * unitX, y + point.y * unitY, thickness * unitX * 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
      const amount = group.droplets.length * options.droplets / 100;
      for (let index = 0; index < amount; index += 1) {
        const drop = group.droplets[index];
        const age = (g - (0.04 + 0.62 * drop.flow)) / drop.life;
        if (age <= 0 || age >= 1) continue;
        const point = pointAt(group, drop.flow);
        const travel = drop.distance * em * unitX * options.spread / 100 * easeOut(age);
        const radius = Math.max(0.6, drop.size * em * unitX * (1 - age * age));
        ctx.globalAlpha = baseAlpha * (1 - age ** 3);
        ctx.beginPath();
        ctx.arc(x + point.x * unitX + Math.cos(drop.angle) * travel, y + point.y * unitY + Math.sin(drop.angle) * travel,
          radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = baseAlpha;
  };
}
