// Térbeli megjelenítési animációk
// Minden stílus betűnként számolja ki a betű elmozdulását, forgatását és méretét
// a `p` (0..1) helyi idő és a `c` kontextus alapján. A visszaadott értékek a betű
// végleges (home) helyzetéhez képesti eltolások.

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const { PI, sin, cos, abs } = Math;

const EASE = {
  linear: (t) => t,
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  outQuart: (t) => 1 - Math.pow(1 - t, 4),
  outExpo: (t) => (1 - 2 ** (-10 * t)) / (1 - 2 ** -10),
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outBack: (t) => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2),
  outElastic(t) {
    const tail = clamp01((1 - t) * 8);
    return 1 + 2 ** (-10 * t) * sin((t * 10 - 0.75) * (2 * PI / 3)) * tail * tail * (3 - 2 * tail);
  },
  outBounce: (t) => {
    const n1 = 7.5625;
    const d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  },
};

/** Determinista álomvéletlen számok betűnként (hogy az animáció ismételhető legyen). */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Stílusok listája.
 *  - `duration`: egy betű animációjának hossza (mp)
 *  - `stagger`: egymást követő betűk közti késleltetés (mp)
 *  - `zoom`: kamera látószög-rúgás az animáció elején (0 = nincs)
 *  - `glow`: emisszív felizzás színe (ha van)
 */
export const STYLES = [
  {
    id: 'explode',
    name: 'Robbanás',
    duration: 1.5,
    stagger: 0.04,
    zoom: 0.28,
    fn(p, c) {
      const e = EASE.outExpo(p);
      // véletlen irány a felső félgömbön
      let dx = c.r[0];
      let dy = abs(c.r[1]) + 0.25;
      let dz = c.r[2] * 0.7 + 0.35;
      const len = Math.hypot(dx, dy, dz) || 1;
      const R = 7 + 6 * c.r[3];
      dx = (dx / len) * R;
      dy = (dy / len) * R;
      dz = (dz / len) * R;
      return {
        x: dx * (1 - e),
        y: dy * (1 - e),
        z: dz * (1 - e),
        rx: c.r[4] * 5 * (1 - e),
        ry: c.r[5] * 5 * (1 - e),
        rz: c.r[6] * 5 * (1 - e),
        s: 0.15 + 0.85 * e,
      };
    },
  },
  {
    id: 'spiral',
    name: 'Spirál',
    duration: 1.7,
    stagger: 0.07,
    zoom: 0.2,
    fn(p, c) {
      const e = EASE.outCubic(p);
      const ang = (1 - e) * PI * 2 * 1.25 + c.i * 0.6;
      const rad = (1 - e) * (2.6 + c.i * 0.22);
      return {
        x: c.hx * (1 - e) + cos(ang) * rad,
        y: (-0.9 - c.r[0] * 0.4 - c.hy) * (1 - EASE.outQuart(p)),
        z: sin(ang) * rad,
        ry: (1 - e) * (PI * 3.5 + c.i * 0.6),
        rx: (1 - e) * 0.5,
        s: 0.5 + 0.5 * e,
      };
    },
  },
  {
    id: 'wave',
    name: 'Hullám',
    duration: 1.4,
    stagger: 0,
    zoom: 0.12,
    delay: (c) => (c.hx / Math.max(0.001, c.textW) + 0.5) * 0.9,
    fn(p, c) {
      const e = EASE.outBounce(p);
      return { y: (1 - e) * (5.5 + c.r[0] * 2.5), rx: (1 - EASE.outCubic(p)) * -0.9, rz: (1 - e) * c.r[1] * 0.5 };
    },
  },
  {
    id: 'domino',
    name: 'Dominó',
    duration: 1.0,
    stagger: 0.11,
    zoom: 0.1,
    fn(p, c) {
      const e = EASE.outBack(p);
      const a = (1 - e) * (-PI / 2);
      // a betű alja a padlón marad forgatás közben
      return { rx: a, y: (c.h / 2) * (abs(cos(a)) - 1) + (c.d / 2) * abs(sin(a)) };
    },
  },
  {
    id: 'depth',
    name: 'Mélységből',
    duration: 1.5,
    stagger: 0.06,
    zoom: 0.35,
    fn(p, c) {
      const e = EASE.outCubic(p);
      return {
        z: (1 - e) * (16 + c.r[0] * 5),
        s: 1 + (1 - e) * 2.4,
        ry: (1 - e) * (c.r[1] > 0 ? 1.5 : -1.5),
        rx: (1 - e) * 0.5,
      };
    },
  },
  {
    id: 'wind',
    name: 'Szél',
    duration: 1.5,
    stagger: 0.05,
    zoom: 0.15,
    fn(p, c) {
      const e = EASE.outCubic(p);
      return {
        x: (1 - e) * (-12 - c.r[0] * 6),
        y: (1 - e) * c.r[1] * 2.5 + sin(p * PI) * 0.9,
        rz: (1 - e) * (-3 - c.r[2] * 2),
        ry: (1 - e) * 2.6 * (c.r[3] > 0 ? 1 : -1),
        s: 0.6 + 0.4 * e,
      };
    },
  },
  {
    id: 'typewriter',
    name: 'Gépírás',
    duration: 0.55,
    stagger: 0.09,
    zoom: 0.06,
    fn(p) {
      const e = EASE.outBack(p);
      return { s: Math.max(0.0001, e), z: (1 - EASE.outCubic(p)) * -1.4, rx: (1 - e) * -0.6 };
    },
  },
  {
    id: 'flip',
    name: 'Pörgetés',
    duration: 1.6,
    stagger: 0.06,
    zoom: 0.18,
    fn(p, c) {
      const e = EASE.outCubic(p);
      return { ry: (1 - e) * PI * 4, y: (1 - e) * (2.6 + c.r[0]), s: 0.3 + 0.7 * e };
    },
  },
  {
    id: 'magnet',
    name: 'Mágnes',
    duration: 1.8,
    stagger: 0.05,
    zoom: 0.3,
    fn(p, c) {
      const e = EASE.outElastic(p);
      return {
        z: (1 - e) * -26,
        x: (1 - e) * c.r[0] * 5,
        y: (1 - e) * (c.r[1] * 3 + 1),
        s: 1 + (1 - e) * 1.8,
        ry: (1 - e) * c.r[2] * 3,
      };
    },
  },
  {
    id: 'laser',
    name: 'Fénysugár',
    duration: 1.1,
    stagger: 0.1,
    zoom: 0.08,
    glow: '#ffb36b',
    fn(p, c) {
      const e = EASE.outCubic(p);
      return {
        sy: Math.max(0.0001, e),
        y: -(1 - e) * (c.h / 2),
        z: (1 - e) * -0.9,
        glow: p <= 0 ? 0 : Math.pow(1 - p, 1.6),
      };
    },
  },
  {
    id: 'orbit',
    name: 'Keringés',
    duration: 1.9,
    stagger: 0.03,
    zoom: 0.25,
    fn(p, c) {
      const e = EASE.outCubic(p);
      const th = (c.i / Math.max(1, c.n)) * PI * 2 + (1 - e) * PI * 2.5;
      const R = c.textW * 0.5 + 3;
      return {
        x: (cos(th) * R - c.hx) * (1 - e),
        y: (c.textH * 0.5 + sin(th) * R - c.hy) * (1 - e),
        z: -sin(p * PI) * 3,
        rz: (1 - e) * PI * 2,
        ry: (1 - e) * 1.2,
        s: 0.4 + 0.6 * e,
      };
    },
  },
  {
    id: 'drop',
    name: 'Zuhanás',
    duration: 1.5,
    stagger: 0.07,
    zoom: 0.14,
    fn(p, c) {
      const e = EASE.outBounce(p);
      const q = p > 0.364 ? sin(clamp01((p - 0.364) / 0.22) * PI) : 0;
      const sy = 1 - 0.24 * q;
      return {
        y: (1 - e) * 12 - (1 - sy) * (c.h / 2),
        rx: (1 - EASE.outCubic(clamp01(p * 1.5))) * PI * 2,
        sy,
        sx: 1 + 0.14 * q,
      };
    },
  },
  {
    id: 'scroll', name: 'Képernyőn átgördülés', duration: 1, stagger: 0, zoom: 0, fn: () => ({}),
  },
  {
    id: 'sand', name: 'Összeállás szemcsékből', exitName: 'Homokká foszlás', duration: 1, stagger: 0, zoom: 0, fn: () => ({}),
  },
  {
    id: 'none',
    name: 'Nincs',
    duration: 0.01,
    stagger: 0,
    zoom: 0,
    fn() {
      return {};
    },
  },
];

const styles = new Map(STYLES.map((style) => [style.id, style]));
const tau = PI * 2;
const easeInOut = (value) => value * value * (3 - 2 * value);
const spacing = (letter) => letter.i / Math.max(1, letter.n - 1);

export const text3DTravelDirections = { right: 'Balról jobbra', left: 'Jobbról balra', up: 'Lentről felfelé', down: 'Fentről lefelé' };
export const text3DTravelVectors = { right: [1, 0], left: [-1, 0], up: [0, 1], down: [0, -1] };
export const text3DScrollDirections = { ...text3DTravelDirections,
  spatial: 'Térbeli - szöveg teteje irányban', spatialFront: 'Térbeli - szöveg eleje irányában' };
export const text3DScrollMotions = { still: 'Nincs', wave: 'Térhullám', tumble: 'Gördülő betűk', flutter: 'Szárnyaló betűk', pulse: 'Méretlüktetés' };
export const spatialScrollModes = { spatial: 'topRotation', spatialFront: 'frontRotation' };
export const spatialScrollOrder = 'ZYX';
export const defaultText3DScroll = { direction: 'up', effect: 'still',
  topRotation: { x: 62, y: 0, z: 0 }, frontRotation: { x: 0, y: 0, z: 0 } };
export const defaultText3DSand = { direction: 'right', density: 100 };

function scrollingMotion(motion, letters) {
  const scroll = motion.scroll ?? defaultText3DScroll;
  const { direction, effect } = scroll;
  const mode = spatialScrollModes[direction];
  const { x, y, z } = scroll[mode] ?? defaultText3DScroll[mode] ?? defaultText3DScroll.frontRotation;
  const rotation = mode ? [-x, y, z].map((degrees) => degrees * PI / 180) : null;
  const vector = [...text3DTravelVectors[mode ? (direction === 'spatial' ? 'up' : 'left') : direction], 0];
  return (time) => {
    const progress = clamp01(time / motion.entranceTime);
    const strength = sin(progress * PI) * motion.intensity;
    return {
      scroll: { progress, vector, rotation }, zoom: 0, sand: 0,
      letter(index) {
        const cycle = tau * (progress * 2 - spacing(letters[index]));
        const wave = sin(cycle) * strength;
        const y = effect === 'wave' ? wave * .22 : effect === 'flutter' ? abs(wave) * .17 : 0;
        const rx = effect === 'flutter' ? wave * .62 : 0;
        const ry = effect === 'tumble' ? wave * 1.15 : effect === 'flutter' ? cos(cycle) * strength * .44 : 0;
        const rz = effect === 'tumble' ? cos(cycle) * strength * .42 : 0;
        const scale = effect === 'pulse' ? 1 + wave * .23 : 1;
        return { x: 0, y, z: effect === 'wave' ? cos(cycle) * strength * .2 : 0, rx, ry, rz, sx: scale, sy: scale, sz: scale, glow: 0 };
      },
    };
  };
}

export const MIDDLE_STYLES = [
  { id: 'none', name: 'Nincs', fn: () => ({}) },
  { id: 'spaceWave', name: 'Térhullám', fn(p, c) {
    const phase = tau * (2 * p - spacing(c));
    return { y: .22 * sin(phase), z: .28 * cos(phase), rz: .2 * cos(phase) };
  } },
  { id: 'pendulum', name: 'Ingamozgás', fn(p, c) {
    const swing = sin(tau * p);
    return { x: .28 * swing, y: c.hx * .12 * swing, ry: .7 * swing, rz: .12 * swing };
  } },
  { id: 'breath', name: 'Lélegzés', fn(p, c) {
    const swell = (1 - cos(tau * p)) / 2;
    return { x: c.hx * .18 * swell, y: c.hy * .18 * swell, s: 1 + .18 * swell, z: .25 * swell };
  } },
  { id: 'travelZoom', name: 'Térbeli nagyítólencse', fn(p, c) {
    const lift = Math.exp(-((p * 1.4 - .2 - spacing(c)) ** 2) / .012);
    return { s: 1 + .36 * lift, z: .65 * lift, y: .10 * lift };
  } },
  { id: 'accordion', name: 'Harmonika', fn(p, c) {
    const spring = sin(2 * tau * p);
    return { x: c.hx * .25 * spring, sx: 1 + .13 * spring, ry: .32 * spring * (c.i % 2 ? 1 : -1) };
  } },
  { id: 'driftOrbit', name: 'Lebegő pálya', fn(p) {
    const angle = tau * p;
    return { x: .44 * sin(angle), y: .19 * sin(2 * angle), z: .38 * (1 - cos(angle)), rx: .28 * sin(angle) };
  } },
  { id: 'rippleTurn', name: 'Futó betűfordulás', fn(p, c) {
    const sweep = clamp01((p - .55 * spacing(c)) / .45);
    return { ry: 1.45 * sin(PI * sweep), z: .24 * sin(PI * sweep), rz: .12 * sin(tau * sweep) };
  } },
  { id: 'shimmer', name: 'Térbeli fényfutás', glow: '#ffc577', fn(p, c) {
    const flare = Math.exp(-((p * 1.3 - .15 - spacing(c)) ** 2) / .016);
    return { glow: .8 * flare, rx: .16 * flare, y: .09 * flare, z: .18 * flare };
  } },
];
const middleStyles = new Map(MIDDLE_STYLES.map((style) => [style.id, style]));
export const defaultText3DLines = { mode: 'multiline', delaySeconds: .5, holdSeconds: 1, middleEffect: 'none', exitEffect: 'wind', exitSeconds: .5 };
export const text3DMiddleEffects = Object.fromEntries(MIDDLE_STYLES.map(({ id, name }) => [id, name]));
export const text3DExitEffects = Object.fromEntries(STYLES.filter(({ id }) => id !== 'scroll').map(({ id, name, exitName }) => [id, exitName ?? name]));

export const text3DEntranceTime = ({ motion }) => motion.entrance === 'none' ? 0 : motion.entranceTime;
const sceneDuration = ({ motion }, entrance) => entrance + (motion.entrance === 'scroll' ? 0 :
  motion.hold + (motion.exit === 'none' ? 0 : motion.exitTime));
const roundedSeconds = (seconds) => Math.round(seconds * 1e8) / 1e8;

export function text3DLineTiming(data) {
  const entrance = text3DEntranceTime(data);
  const lines = data.text?.split('\n').filter((line) => line.trim()).length ?? 0;
  const { mode, delaySeconds, holdSeconds, middleEffect, exitEffect, exitSeconds } = data.linePresentation ?? defaultText3DLines;
  const traversal = data.motion.entrance === 'scroll';
  if (mode === 'sequential') {
    const motion = { ...data.motion, hold: holdSeconds, middle: middleEffect,
      middleTime: data.linePresentation?.middleSeconds ?? holdSeconds, exit: exitEffect, exitTime: exitSeconds };
    const span = Math.max(1 / 30, sceneDuration({ motion }, entrance));
    return { mode, entrance, motion, span, duration: roundedSeconds(Math.max(1, lines) * span) };
  }
  const step = entrance + delaySeconds;
  const shift = mode === 'staggered' ? Math.max(0, lines - 1) * step : 0;
  return { mode, step, shift, entrance: entrance + shift, duration: roundedSeconds(sceneDuration(data, entrance + shift)), traversal };
}

export const text3DDuration = (data) => text3DLineTiming(data).duration;
export function text3DPosterTime(data) {
  const timing = text3DLineTiming(data);
  if (data.motion.entrance === 'scroll') return text3DEntranceTime(data) / 2;
  const hold = timing.motion?.hold ?? data.motion.hold;
  return Math.min(timing.duration, timing.entrance + Math.min(.25, hold / 2));
}
export function text3DPhaseRange(data, phase) {
  const timing = text3DLineTiming(data);
  const { entrance } = timing;
  const motion = timing.motion ?? data.motion;
  if (phase === 'entrance') return { start: 0, end: entrance };
  if (phase === 'middle') return { start: entrance, end: entrance + motion.middleTime };
  return { start: entrance + motion.hold, end: timing.span ?? timing.duration };
}

export function letterMotionContext(letter, index, count, textW, textH) {
  const random = mulberry32(9187 + index * 7919);
  return { i: index, n: count, hx: letter.x, hy: letter.y, hz: 0, w: letter.w, h: letter.h, d: letter.d,
    textW, textH, floatIndex: letter.index ?? index, r: Array.from({ length: 8 }, () => random() * 2 - 1) };
}

export function prepareLetterMotion(data, letters) {
  const { motion } = data;
  if (motion.entrance === 'scroll') return scrollingMotion(motion, letters);
  function phase(id, perRow = false) {
    const style = styles.get(id);
    const contexts = perRow ? letters.map((letter) => letter.lineContext ?? letter) : letters;
    const delays = contexts.map((letter) => Math.max(0, letter.i * style.stagger * motion.stagger + (style.delay?.(letter) ?? 0)));
    return { style, delays, contexts, duration: style.duration + Math.max(0, ...delays) };
  }
  const entrance = phase(motion.entrance, true);
  const exit = phase(motion.exit);
  const middle = middleStyles.get(motion.middle);
  const entranceTime = text3DEntranceTime(data);
  const exitTime = motion.exit === 'none' ? 0 : motion.exitTime;
  return (time, floatTime = time) => {
    const entering = entranceTime > 0 && time < entranceTime;
    const exiting = exitTime > 0 && time >= entranceTime + motion.hold;
    const current = entering ? entrance : exiting ? exit : null;
    const progress = entering ? clamp01(time / entranceTime) : exiting ? 1 - clamp01((time - entranceTime - motion.hold) / exitTime) : 1;
    const sand = current?.style.id === 'sand' ? 1 - progress : 0;
    const activeMiddle = !current && middle && motion.middle !== 'none' && motion.middleTime > 0;
    const middleTime = activeMiddle ? clamp01((time - entranceTime) / motion.middleTime) : 1;
    const middleWeight = activeMiddle ? easeInOut(clamp01(Math.min(middleTime, 1 - middleTime) * 7)) * motion.middleIntensity : 0;
    return {
      zoom: current ? current.style.zoom * (1 - EASE.outCubic(progress)) * motion.intensity : 0,
      glow: current?.style.glow ?? (activeMiddle ? middle.glow : undefined),
      sand,
      letter(index) {
        const letter = letters[index];
        const p = current ? clamp01((progress * current.duration - current.delays[index]) / current.style.duration) : 1;
        const pose = sand > 0 || p >= 1 ? {} : p <= 0 ? { s: 0 } : current.style.fn(p, current.contexts[index]);
        const idle = motion.float ? easeInOut(p) * motion.intensity : 0;
        const floatIndex = letter.floatIndex;
        const during = middleWeight ? middle.fn(middleTime, letter) : {};
        const scale = (pose.s ?? 1) * (1 + ((during.s ?? 1) - 1) * middleWeight);
        return {
          x: (pose.x ?? 0) * motion.intensity + (during.x ?? 0) * middleWeight,
          y: (pose.y ?? 0) * motion.intensity + (during.y ?? 0) * middleWeight + sin(floatTime * 1.25 + floatIndex * .65) * .035 * idle,
          z: (pose.z ?? 0) * motion.intensity + (during.z ?? 0) * middleWeight,
          rx: (pose.rx ?? 0) * motion.intensity + (during.rx ?? 0) * middleWeight + cos(floatTime * .95 + floatIndex * .3) * .03 * idle,
          ry: (pose.ry ?? 0) * motion.intensity + (during.ry ?? 0) * middleWeight + sin(floatTime * .8 + floatIndex * .45) * .07 * idle,
          rz: (pose.rz ?? 0) * motion.intensity + (during.rz ?? 0) * middleWeight,
          sx: scale * (pose.sx ?? 1) * (1 + ((during.sx ?? 1) - 1) * middleWeight), sy: scale * (pose.sy ?? 1), sz: scale * (pose.sz ?? 1),
          glow: (pose.glow ?? 0) + (during.glow ?? 0) * middleWeight,
        };
      },
    };
  };
}
