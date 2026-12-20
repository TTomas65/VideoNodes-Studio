import { clipFrame } from './layer-composition.js';
import { galleryFocal } from './media-motion-gallery-surface.js';
import { routeGalleryCards } from './media-motion-gallery-passing.js';

const pi = Math.PI;
const radians = pi / 180;
const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const smooth = x => { const t = clamp(x); return t * t * (3 - 2 * t); };
const wrap = (i, n) => ((i % n) + n) % n;

function preset(label, amountLabel, ratio, overrides) {
  return { label, amountLabel, ratio, size: 72, spread: 100, depth: 66, tilt: 44,
    neighbors: 3, amount: 65, hold: 1.1, travel: 1.15, ...overrides };
}
export const galleryEffects = {
  liquidCarousel: preset('Folyékony körhinta', 'Folyékony torzulás', 1, { size: 62, tilt: 20 }),
  tiltedWall: preset('Döntött képfal', 'Kiemelés a falból', .76, { neighbors: 5, size: 82, tilt: 30 }),
  waveGallery: preset('Hullámgaléria', 'Hullám magassága', 1.46, { size: 61, tilt: 18 }),
  ferrisWheel: preset('Óriáskerék', 'Kerék sugara', 1.24),
  bookLeaves: preset('Térbeli könyvlapozás', 'Könyv nyitása', .81),
  cubeDrum: preset('Forgó képkocka', 'Kocka dőlése', 1, { neighbors: 1 }),
  deepTunnel: preset('Fényalagút', 'Alagút íve', 1.58),
  flipIndex: preset('Billenő kartoték', 'Átbillenés szöge', 1.52),
  skyStairs: preset('Lebegő lépcsősor', 'Lépcsőmagasság', 1.22),
  handFan: preset('Kép-legyező', 'Legyező nyitása', .76),
  concertina: preset('Harmonika', 'Redők mélysége', 1.3),
  whirlpool: preset('Örvénytölcsér', 'Örvény csavarodása', 1.26),
  swingDoors: preset('Lengő szárnyak', 'Szárnyak nyitása', .88),
  waterfall: preset('Képkaszkád', 'Zuhanás íve', 1.66),
  slalom: preset('Térbeli szlalom', 'Kanyar szélessége', 1.36),
  mobile: preset('Függő mobil', 'Kilendülés', .94),
  hourglass: preset('Homokóra-pálya', 'Pályák nyílása', 1.18),
  origami: preset('Origami hajtás', 'Átlós hajtás', 1.33),
};

function stageCard(effect, slot, focus, opt, ratio, aspect, lift) {
  const d = slot - focus, abs = Math.abs(d), sign = opt.direction === 'right' ? -1 : 1;
  const s = d * sign, side = Math.sign(s), edge = Math.tanh(s);
  const a = opt.amount / 100, spread = opt.spread / 100, depth = opt.depth / 100, tilt = opt.tilt * radians;
  const height = Math.min(opt.size / 100, aspect * .93 / ratio);
  let w = height * ratio, h = height;
  let x = 0, y = 0, z = 0, yaw = 0, pitch = 0, roll = 0, shade = 1, warp = '', strength = 0;
  const alternate = wrap(slot, 2) === 0 ? 1 : -1;
  switch (effect) {
    case 'liquidCarousel':
    case 'waveGallery': {
      const liquid = effect === 'liquidCarousel';
      x = s * w * (1.025 + (spread - 1) * .55);
      z = -Math.min(abs, 2) * depth * .08;
      yaw = -edge * tilt * .55;
      warp = liquid ? 'liquid' : 'wave';
      strength = a * (liquid ? smooth(abs) : .6 + .4 * smooth(abs));
      break;
    }
    case 'tiltedWall': {
      const col = wrap(slot, 3) - 1, row = (slot - col - 1) / 3;
      const scrollRow = (focus - 1) / 3;
      const wallX = (col - .45 * (row - scrollRow)) * .39 * spread * sign;
      const wallY = ((row - scrollRow) * .42 + col * .075) * spread;
      const extent = lift * (.52 + a * .48);
      x = wallX * (1 - extent); y = wallY * (1 - extent);
      z = -.16 - depth * (.2 + wallY * .48) * (1 - extent) + extent * .26;
      yaw = tilt * .45 * (1 - extent) * sign;
      pitch = -tilt * .82 * (1 - extent); roll = tilt * .34 * (1 - extent) * sign;
      h *= .50 + .46 * extent; w = h * ratio;
      break;
    }
    case 'ferrisWheel': {
      const angle = s * .75, radius = (.4 + a * .43) * spread;
      x = Math.sin(angle) * radius; y = (Math.cos(angle) - 1) * radius * .73;
      z = (Math.cos(angle) - 1) * depth * .83;
      roll = Math.sin(angle * 2) * tilt * .26; break;
    }
    case 'bookLeaves': {
      yaw = edge * (.55 + .85 * a) * (tilt / 1.3 + .22);
      x = side * (1 - Math.cos(yaw)) * w * .5 + s * .12 * spread;
      z = -abs * (.2 + .75 * depth) - Math.abs(Math.sin(yaw)) * w * .5;
      roll = edge * .055; break;
    }
    case 'cubeDrum': {
      const turn = s * pi / 2, radius = w * .51 * spread;
      x = Math.sin(turn) * radius; z = (Math.cos(turn) - 1) * radius * (.55 + .68 * depth);
      yaw = turn; pitch = Math.sin(turn) * a * tilt * .42; break;
    }
    case 'deepTunnel':
      x = Math.sin(s * .93) * (.22 + .76 * a) * spread;
      y = Math.sin(s * 1.3) * .085; z = -abs * (.48 + 1.22 * depth);
      yaw = -edge * tilt * .6; roll = s * tilt * .31; break;
    case 'flipIndex':
      pitch = -Math.tanh(s * 1.5) * (.50 + a) * (.45 + tilt);
      y = (Math.cos(pitch) - 1) * h * .5 + s * spread * .16;
      z = -abs * (.13 + depth * .48) - Math.abs(Math.sin(pitch)) * h * .5;
      break;
    case 'skyStairs':
      x = s * .36 * spread; y = d * (.10 + .30 * a); z = -abs * depth * .38;
      yaw = -tilt * .64; pitch = tilt * .2; break;
    case 'handFan': {
      const angle = s * (.22 + a * .68) * (.45 + tilt);
      roll = -angle; x = Math.sin(angle) * h * .9 * spread;
      y = (Math.cos(angle) - 1) * h * .9; z = -abs * (.04 + depth * .25); break;
    }
    case 'concertina':
      x = s * w * (.81 + .19 * spread); yaw = alternate * Math.tanh(d) * tilt * .7;
      z = -depth * .22 * abs; warp = 'pleat'; strength = a * smooth(abs); break;
    case 'whirlpool': {
      const angle = abs * (1 + 1.7 * a);
      x = Math.sin(angle) * edge * spread * .8; y = Math.cos(angle) * edge * .55;
      z = -abs * (.65 + depth * .8); roll = s * tilt * 1.1; break;
    }
    case 'swingDoors':
      yaw = Math.sin(Math.min(abs, 1) * pi / 2) * alternate * sign * (.4 + tilt) * (.35 + a);
      x = s * w * .67 * spread + Math.sin(yaw) * .12;
      y = alternate * smooth(abs) * .11; z = -abs * depth * .4; break;
    case 'waterfall': {
      const arc = Math.tanh(s) * pi / 2;
      y = Math.sin(arc) * (.43 + a * .40) * spread;
      z = (Math.cos(arc) - 1) * (.38 + depth) - abs * .14;
      pitch = arc * (.45 + tilt * .64); break;
    }
    case 'slalom':
      x = Math.sin(s * 1.55) * (.25 + a * .78) * spread;
      y = d * .24; z = -abs * (.22 + depth * .55);
      yaw = -Math.cos(s * 1.55) * tilt * .68; roll = Math.sin(s * 1.55) * .19; break;
    case 'mobile': {
      const swing = Math.sin(d * 2 + slot * .88) * tilt * a;
      roll = swing; x = s * .47 * spread + Math.sin(swing) * h * .34;
      y = (1 - Math.cos(swing)) * .22 + alternate * .085;
      z = -depth * abs * .46; yaw = Math.sin(s + slot) * tilt * .42; break;
    }
    case 'hourglass':
      y = s * .38 * spread; x = alternate * edge * (.19 + .47 * a);
      z = -abs * (.12 + depth * .64); roll = -alternate * edge * tilt * .76;
      yaw = edge * tilt * .4; break;
    case 'origami':
      x = s * w * .85 * spread; z = -abs * depth * .48;
      yaw = -edge * tilt * .55; roll = edge * .14;
      warp = 'diagonal'; strength = a * smooth(abs); break;
  }
  shade *= 1 - Math.min(.38, abs * depth * .21);
  return { x, y, z, w, h, yaw, pitch, roll, shade, warp, strength, phase: s * 2.45 };
}

export function galleryFrames(layers, effect, opt, time, ratio, viewport) {
  const aspect = viewport ? viewport.width / viewport.height : 16 / 9;
  const step = opt.hold + opt.travel, turn = Math.floor(time / step), within = time - turn * step;
  const progress = opt.hold ? smooth((within - opt.hold) / opt.travel) : within / step;
  const focus = turn + progress, wall = effect === 'tiltedWall';
  const ramp = opt.travel / 3;
  const lift = wall ? smooth(within / ramp) * smooth((step - within) / ramp) : 0;
  const cards = [];
  for (let slot = Math.floor(focus) - opt.neighbors - 1; slot <= Math.ceil(focus) + opt.neighbors + 1; slot++) {
    const distance = Math.abs(slot - focus);
    const opacity = 1 - smooth(distance - opt.neighbors);
    if (opacity < .004) continue;
    const selected = slot === turn;
    const surface = stageCard(effect, slot, focus, opt, ratio, aspect, selected ? lift : 0);
    if (wall && !selected) surface.shade *= 1 - .70 * lift;
    cards.push({ slot, surface, opacity });
  }
  routeGalleryCards(cards, effect, opt.direction, turn, progress, aspect);
  const result = [];
  for (const { slot, surface, opacity } of cards) {
    const clip = layers[wrap(slot, layers.length)];
    const k = galleryFocal / (galleryFocal - surface.z);
    const fit = opt.fit === 'auto' ? (['text', 'text3d', 'ribbonText'].includes(clip.kind) ? 'contain' : 'cover') : opt.fit;
    const panel = { x: .5 + surface.x * k / aspect, y: .5 - surface.y * k, scale: surface.h * k, ratio, fit,
      yaw: surface.yaw, angle: -surface.roll, border: 0, opacity, z: surface.z, gallery: surface };
    // Drop offscreen media before the timeline requests their video frames.
    const radius = Math.hypot(surface.w, surface.h) * .9;
    const extent = radius * galleryFocal / Math.max(.15, galleryFocal - surface.z - radius);
    if (Math.abs(panel.x - .5) > .5 + extent / aspect || Math.abs(panel.y - .5) > .5 + extent) continue;
    const isVideo = clip.kind === 'video';
    const active = wrap(slot, layers.length) === wrap(turn, layers.length);
    const still = !clip.loopDuration && !active;
    const last = Math.max(0, (isVideo ? clip.duration : clip.length) - clipFrame);
    const local = clip.loopDuration ? time % clip.loopDuration : still ? clip.poster : Math.min(within, last);
    result.push({ clip, panel, still, moving: isVideo && !still && (Boolean(clip.loopDuration) || within < last), time: clip.start + local });
  }
  return result.sort((a, b) => b.panel.z - a.panel.z);
}
