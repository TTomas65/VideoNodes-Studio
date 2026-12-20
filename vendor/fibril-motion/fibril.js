/*! Fibril Motion v0.1.0
MIT License

Copyright (c) 2026 Fibril contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/

// src/math.ts
var TAU = 2 * Math.PI;
var rad = Math.PI / 180;
function clamp(x, lo = 0, hi = 1) {
  return x < lo ? lo : x > hi ? hi : x;
}
function smooth(a, b, x) {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}
function bell(x) {
  return Math.exp(-x * x);
}
function lerp(a, b, amount) {
  return a + (b - a) * amount;
}
function randomSource(seed) {
  let state = seed | 0;
  return () => {
    state = state + 1831565813 | 0;
    let n = Math.imul(state ^ state >>> 15, 1 | state);
    n = n + Math.imul(n ^ n >>> 7, 61 | n) ^ n;
    return ((n ^ n >>> 14) >>> 0) / 4294967296;
  };
}

// src/field.ts
var { sin, cos, sqrt, abs, max, min } = Math;
function shape(k, t, m) {
  const x = k.x * m.scale, y = k.y * m.scale;
  const r = sqrt(x * x + y * y + 1e-4);
  const noise = m.turbulence;
  const n = 0.52 * sin(6.4 * x + 3.3 * y - 2.1 * t) * cos(5.7 * y - x + 1.34 * t) + 0.3 * sin(10.2 * y - 8.7 * x + 3.74 * t) + 0.18 * sin(19.8 * x + 15.4 * y - 5.34 * t);
  const rough = noise * (n + 0.55 * (k.random - 0.5));
  let h = 0, dx = 0, dy = 0, e = 0, mask = 1;
  switch (m.pattern) {
    case "swell": {
      const ax = x + 0.32 * sin(2.8 * y - t * 1.55) + 0.22 * sin(3.7 * x + y + t);
      const p = (y + 0.38 * sin(2.65 * ax + t * 1.34) - 0.58 * t + 0.06 * rough) * 2.22;
      const q = (x + 0.35 * sin(2.5 * y - 1.8 * t) + 0.46 * t + 0.12 * n) * 1.82 + 1.3;
      const a = 1 / (1 + 8.8 * sin(p) ** 2);
      const b = 1 / (1 + 13 * sin(q) ** 2);
      const w = 0.6 + 0.4 * cos(2.72 * x - t * 2.8 + y);
      const A = a * (0.62 + 0.38 * w), B = b * (0.94 - 0.64 * w);
      h = 0.68 * (A + B - 0.68 * A * B) * (1 + 0.4 * rough);
      dx = 0.24 * cos(2.65 * ax + t * 1.34) * A - 0.24 * B - 0.115 * sin(2 * q) * sqrt(b);
      dy = 0.24 * A - 0.14 * sin(2 * p) * sqrt(a) - 0.14 * B * cos(2.5 * y - 1.8 * t);
      e = (A + B * 0.85) ** 1.45;
      break;
    }
    case "burst": {
      const d = r + noise * (0.12 * n + 0.06 * sin(4 * x + 2.2 * y + 1.6 * t));
      const phase = (t + 0.09 - d / 1.91) * TAU / 1.12;
      const dist = Math.atan2(sin(phase), cos(phase)) * (1.91 * 1.12 / TAU);
      const a = 1 / (1 + (dist / 0.205) ** 6);
      const b = 1 / (1 + (dist / 0.38) ** 4);
      const flare = smooth(0.035, 0.37, r + dist);
      const gather2 = dist * a + (-0.055 + 0.325 * flare) * a;
      h = (0.42 * a + 0.2 * b) * (1 - 0.43 * smooth(0.24, 1.85, r)) * (1 + 0.26 * rough);
      dx = gather2 * x / r;
      dy = gather2 * y / r;
      e = a * a * (0.64 + flare * 0.45) + 0.035 * b;
      break;
    }
    case "vortex": {
      const a = Math.atan2(y, x);
      const phi = a * 3 + r * 7.8 - 3.64 * t + noise * n * 0.8;
      const u = 0.5 + 0.5 * cos(phi);
      const v = u ** 4 * bell((r - 0.78) / 0.75);
      const turn = (0.13 + 0.4 * v) * sin(1.62 * r + 0.45 * sin(t * 1.4));
      h = (0.46 * v + 0.09 * u) * (1 + 0.35 * rough);
      dx = (-turn * y - 0.19 * v * x) / r;
      dy = (turn * x - 0.19 * v * y) / r;
      e = 0.97 * v + 0.08 * u;
      mask = smooth(0.04, 0.38, r) * smooth(2, 1.4, r);
      break;
    }
    case "veil": {
      const p = y * 4 + 1.53 * sin(2.35 * x - t * 1.5) + t * 2 + 0.12 * rough;
      const a = 0.5 + 0.5 * cos(p);
      const b = 0.5 + 0.5 * cos(x * 3.5 - y + t);
      h = (0.1 + 0.51 * a ** 2 + 0.07 * b) * (1 + 0.14 * rough);
      dx = 0.29 * a * cos(2.35 * x - t * 1.5);
      dy = 0.32 * sin(p);
      e = 0.76 * a ** 4 * (0.45 + 0.55 * b);
      break;
    }
    case "halo": {
      const a = Math.atan2(y, x) + t * 2.83;
      const arc = 0.5 + 0.5 * cos(a);
      const rim = 0.68 + 0.07 * sin(4 * a - 4.2 * t) + 0.026 * rough;
      const ring = bell((r - rim) / 0.16);
      h = 0.45 * ring * (0.3 + 0.7 * arc) * (1 + 0.32 * rough);
      const twist2 = 0.185 * ring;
      dx = -twist2 * y / r;
      dy = twist2 * x / r;
      e = ring * (0.24 + arc ** 6 * 1.3);
      mask = smooth(0.29, 0.55, r) * smooth(1.12, 0.82, r);
      break;
    }
    case "ribbon": {
      const u = x * 3.6 - t * 3;
      const mid = sin(u) * 0.21 + 0.075 * sin(2.77 * u + t * 4);
      const env = bell((y - mid) / 0.35);
      const pulse2 = 0.5 + 0.5 * cos(2.2 * u + 3.45 * t);
      h = (0.12 + (0.15 + 0.53 * m.value) * pulse2) * env * (1 + rough * 0.36);
      dx = 0.14 * env * sin(u);
      dy = 0.235 * env * cos(u);
      e = env * (0.33 + pulse2 * 0.98);
      mask = smooth(0.69, 0.23, abs(y - mid));
      break;
    }
  }
  if (m.pattern === "burst" || m.pattern === "swell") {
    dx *= 0.31;
    dy *= 0.31;
    h *= 0.48;
    mask *= (m.pattern === "burst" ? 0.98 : 0.32) * (0.32 + 0.68 * smooth(0.45, 0.12, e));
    e *= 0.19;
  }
  k.lift = h;
  k.bendX = dx;
  k.bendY = dy;
  k.energy = e;
  k.opacity = mask * m.web;
}
var stride = 12;
var textureWidth = 384;
function storage(mesh) {
  const row = textureWidth * 4;
  return new Float32Array(row * Math.ceil(mesh.count * stride / row));
}
function evaluate(mesh, data, m, time, phase, current, field) {
  if (m.web === 0) {
    data.fill(0);
    return;
  }
  const k = { x: 0, y: 0, random: 0, baseX: 0, baseY: 0, baseZ: 0, lift: 0, bendX: 0, bendY: 0, energy: 0, opacity: 1 };
  const s = mesh.spacing, w = mesh.width, z = mesh.displacement;
  for (let i = 0; i < mesh.count; i++) {
    const j = i * stride;
    const x = k.x = mesh.x[i], y = k.y = mesh.y[i];
    const rand = k.random = mesh.random[i];
    const border = smooth(3.32, 2.18, max(abs(x), abs(y)));
    const disp = z[i];
    const gx = mesh.active ? (z[i - 1] || 0) - (z[i + 1] || 0) : 0;
    const gy = mesh.active ? (z[i - w] || 0) - (z[i + w] || 0) : 0;
    k.baseX = k.baseY = k.baseZ = 0;
    if (current) {
      k.lift = k.bendX = k.bendY = k.energy = 0;
      k.opacity = m.web;
      current.field(k);
    } else shape(k, time, m);
    if (field) field(k, time, m.value);
    const power = clamp(k.energy + abs(disp) * 2.6, 0, 4);
    const lift = clamp(k.lift * m.amplitude + disp, -0.65, 2.6);
    const width = s * (0.36 + 0.14 * rand);
    const flutter = m.turbulence * m.fray * (0.016 + 0.036 * power);
    data[j] = x + k.baseX * m.amplitude * m.sweep / m.scale;
    data[j + 1] = y + k.baseY * m.amplitude * m.sweep / m.scale;
    data[j + 2] = k.baseZ * m.amplitude + 0.011 * Math.sin(7.5 * x + y + phase * 1.1) + 0.01 * Math.cos(5 * y - phase);
    data[j + 3] = rand;
    data[j + 4] = k.bendX * m.amplitude * m.sweep / m.scale + gx * 0.51 + flutter * sin(rand * 39 + phase * 4.5);
    data[j + 5] = k.bendY * m.amplitude * m.sweep / m.scale + gy * 0.51 + flutter * cos(rand * 58 + phase * 3.7);
    data[j + 6] = width + lift;
    data[j + 7] = min(3.5, power * (1 + 0.18 * (rand - 0.5)));
    data[j + 8] = clamp(k.opacity, 0, 3) * border;
    data[j + 9] = s;
  }
}

// src/spring.ts
var springPeriod = 6;
var { exp, abs: abs2, sqrt: sqrt2, sin: sin2, cos: cos2, max: max2 } = Math;
var score = [
  [0, 1, 0.714, 0.216, 0, 0, 0.025, 82],
  [1.079, 1.139, 0.707, 0.339, -0.056, 0.042, -0.076, 72],
  [2.004, 1.023, 0.674, 0.296, -0.128, 0.097, -0.359, 70],
  [3.081, 0.838, 0.718, 0.218, 0.039, -0.115, 0.242, 66],
  [4.41, 1.026, 0.62, 0.347, -0.063, -0.058, 0.373, 78],
  [5.288, 1, 0.661, 0.457, 0.124, 7e-3, 0.061, 76]
];
var springSlots = score.length;
function pulse(id, time) {
  const [start, rate, height, throwOut, bank, lag, spin, teeth] = score[id];
  const dt = time - start + 0.052 / rate;
  const age = (dt - springPeriod * Math.floor(dt / springPeriod)) * rate - 0.052;
  const weight = smooth(-0.052, 0.042, age) * smooth(1.67, 1.241, age);
  const open = smooth(0.17, 0.58, age);
  const amp = height * smooth(-0.135, 0.163, age) - 0.066 * smooth(0.57, 0.96, age);
  const roll = 0.271 * smooth(0.11, 0.33, age) * smooth(0.58, 0.416, age);
  const scale = 3.23 - 0.78 * throwOut;
  const e = max2(0, age - 0.137);
  const radius = 0.016 + 1.078 * e ** 1.12 + throwOut * smooth(0.348, 0.91, age);
  const lip = 6e-3 + scale * e * e / (e + 0.21);
  const tilt = lag * sin2(Math.PI * smooth(-0.052, 1.67, age));
  return { age, radius, lip, weight, amp, roll, bank, tilt, spin, teeth, open, throwOut, scale };
}
function point(p, r, a, z) {
  p[0] = r * cos2(a);
  p[1] = r * sin2(a);
  p[2] = z;
}
function springModel(m, t, stable) {
  const time = t % springPeriod;
  const phase = TAU * time / springPeriod;
  const waves = [];
  for (let i = 0; i < springSlots; i++) {
    const w = pulse(i, time);
    if (stable || w.weight > 0) waves.push(w);
  }
  const carry = m.coupling;
  const chop = 0.4 + 3.5 * m.turbulence;
  function field(k) {
    const x = k.x * m.scale, y = k.y * m.scale;
    const r = sqrt2(x * x + y * y + 2e-5), nx = x / r, ny = y / r;
    const phi = Math.atan2(y, x);
    let shade = 1, radial = 0, turn = 0, h = 0, power = 0, width = 0, tilt = 0;
    for (const w of waves) {
      const { radius: R, open, weight, amp: H, age: u, lip: L } = w;
      if (weight <= 0) continue;
      const delay = w.tilt * nx;
      const d = r - R + 1.24 * delay + 0.014 * chop * cos2(5 * x + 6 * y + 2 * phase);
      const pull = weight * exp(-sqrt2(d * d + 25e-6) * 4.1);
      const envelope = weight / (1 + (d / 0.355) ** 2);
      const inside = smooth(0.068, -0.293, d) * weight;
      const tip = weight * exp(-d * d / 0.016);
      const pool = smooth(0.18, -0.267, d) * weight * open;
      const wet = weight * exp(-((d - 0.53) ** 2) / 0.143);
      const wakePhase = 8.11 * r - 14.31 * u + 0.22 * sin2(4 * phi + phase);
      const wake = carry * weight * smooth(-0.26, 0.31, d) * smooth(2.44, 0.53, d) * smooth(-0.01, 0.22, u);
      h += H * (0.262 * envelope + 0.192 * tip + 0.108 * pool - 0.172 * wet) + 0.042 * wake * sin2(wakePhase) - 0.57 * delay * envelope;
      const crest = smooth(0.52, 0.727, u) * smooth(1.534, 0.862, u) * carry;
      h += crest * (0.068 * pool + 0.067 * envelope + 0.014 * tip) - 0.032 * wet;
      radial += carry * (-0.463 * d * envelope - 0.124 * pull - 0.049 * wet + 0.033 * inside) + 0.057 * wake * cos2(wakePhase);
      turn += 0.37 * w.spin * r * envelope * open * carry;
      tilt += -0.069 * pull + 0.027 * envelope * (L - R);
      shade *= 1 - 0.39 * smooth(0.044, 0.201, d) * smooth(1.45, 0.71, d) * weight + 0.252 * wet + 0.274 * inside;
      shade *= 1 - 0.34 * tip - 0.156 * envelope - 0.543 * smooth(0.182, 0.456, u) * smooth(0.976, 0.789, u) * smooth(0.81, 0.138, d);
      shade *= 1 + crest * (0.213 * tip + 0.232 * pool);
      power += 0.051 * envelope + 0.036 * tip;
      width += 0.049 * pull + 0.052 * wet;
    }
    const q = radial * smooth(0.01, 0.185, r) + 0.018 * carry * chop * sin2(3 * phi - 5 * phase + 3 * r);
    k.baseX = q * nx - turn * ny;
    k.baseY = q * ny + turn * nx;
    k.baseZ = h + 0.039 * chop * sin2(7 * r - 6 * phase + 0.7 * sin2(5 * phi)) + 3e-3;
    k.lift = 0.021 + 0.192 * width + 0.027 * (k.random - 0.5);
    k.energy = 0.012 + power + 0.019 * k.random;
    k.bendX = tilt * nx;
    k.bendY = tilt * ny;
    k.opacity *= shade * (1.118 - 0.556 * smooth(-0.28, 0.58, y));
  }
  function trace(f, u, _t, _v, index) {
    const w = waves[index];
    if (!w.weight) {
      f.opacity = 0;
      return;
    }
    const { amp: H, weight, roll, age, teeth, open: g } = w;
    const a = TAU * u, x = cos2(a), y = sin2(a);
    const comb = teeth * a + 1.81 * sin2(4 * a + age) + 0.7 * cos2(6 * a - 1.64 * age);
    const k = 0.5 + 0.5 * cos2(comb);
    const theta = a - (0.74 - 0.29 * g) * sin2(comb) / teeth;
    const delay = w.tilt * x, e = max2(0, age - delay - 0.137);
    const R = w.radius - 1.24 * delay;
    const L = 6e-3 + w.scale * e * e / (e + 0.21);
    const surface = 0.022 * k + 9e-3 * sin2(9 * a + age) + 0.014 * g * sin2(41 * a + age * 2.8) + 8e-3 * g * sin2(57 * a + age * 3.9);
    const h = H - L * (roll * y - w.bank * x) + chop * surface - 0.84 * delay;
    const neck = max2(9e-3, R - 0.065 * g);
    const foot = R + carry * (0.678 - 0.726 * smooth(0.29, 0.585, age));
    const rise = carry * smooth(0.46, 0.747, age) * smooth(1.626, 1.086, age);
    point(f.root, foot, a, 0.058 + 0.196 * g + 0.206 * rise);
    point(f.knee, neck + 9e-3 + 0.144 * rise, a, H * (0.239 + 0.264 * g) + 0.202 * rise);
    point(f.neck, neck + 0.374 * rise, theta + 0.26 * w.spin * g, h * (0.81 - 0.184 * g) + 0.212 * rise);
    point(f.tip, L + 0.023 * k + 0.014 * g * cos2(31 * a + age), theta + w.spin * g, h);
    const side = smooth(-0.18, 0.07, y);
    const close = smooth(0.54, 0.336, age);
    const tooth = 0.5 + 0.5 * cos2(37 * a + 0.991 * sin2(5 * a + 0.83 * age));
    const edge = smooth(0.65, 0.997, abs2(x));
    const bulb = smooth(0.401, 0.234, age);
    const opacity = weight * (0.6 + 0.4 * k) * (0.75 + 0.25 * smooth(-0.2, 0.16, y)) * (1 + 0.52 * close + 0.404 * bulb);
    f.opacity = opacity < 0.84 ? opacity : 1 - max2(0, 1.16 - opacity) ** 2 / 0.64;
    f.opacity *= 1 - 0.58 * close * (0.13 + 0.87 * side);
    f.intensity = (92e-5 + 0.095 * smooth(0.102, 0.261, age) + 1.487 * smooth(0.291, 0.465, age)) * (0.618 + 0.85 * k);
    f.intensity *= (1 - 0.95 * smooth(0.48, 0.699, age) * smooth(-0.06, 0.32, y) + 0.433 * g) * (1 + 0.26 * close) * (1 - 0.43 * bulb * (1 - edge));
    f.shaft = (0.246 + 1.84 * smooth(0.272, 0.624, age)) * (1 - 0.82 * smooth(0.55, 0.78, age) * smooth(0.03, 0.61, y));
    f.shaft *= 0.54 + 0.53 * side + 0.38 * g + 0.53 * close * (1 - side) * tooth;
    f.shaft += bulb * (0.163 + 1.176 * edge);
    f.shaft *= 1 - 0.804 * close * (1 - side);
    f.shaft += 0.33 * close * side;
    const bank = smooth(0.21, 0.45, w.throwOut) * g;
    f.shaft *= 1 + bank * (2.91 - 3.48 * side) + 1.231 * rise * (1 - side);
    f.intensity *= 1 + bank * (0.135 - 0.57 * side) + 0.121 * rise;
    f.spread = 0.089 + 0.852 * g;
  }
  return { field, trace, paths: waves.length };
}

// src/currents.ts
var { abs: abs3, cos: cos3, exp: exp2, max: max3, sin: sin3, sqrt: sqrt3 } = Math;
var set = (p, x, y, z) => {
  p[0] = x;
  p[1] = y;
  p[2] = z;
};
var currentCounts = { undertow: 8, surge: 7, breaker: 4, spring: 6, plume: springSlots, gyre: 4, rain: 8 };
function isCurrent(p) {
  return Object.prototype.hasOwnProperty.call(currentCounts, p);
}
function detailTime(p, time) {
  if (p === "spring" || p === "plume") time = time % springPeriod * 12 / springPeriod;
  else if (p !== "undertow") return time;
  const u = time % 12 * TAU / 12;
  return 1.23 * sin3(u) + 0.68 * sin3(2 * u) + 0.21 * sin3(5 * u);
}
function stream(age, id, weight, choppiness) {
  return { kind: "stream", age, id, mask: weight * smooth(1.97, 1.24, abs3(age)), choppiness };
}
var sample = () => ({ x: 0, y: 0, roll: 0, face: 0, height: 0, slope: 0, spill: 0, foam: 0 });
function follow(out, x, age, j, chop) {
  const a = 2.32 * x - 2.97 * age + 2.19 * j;
  const b = 3.59 * x + 1.67 * age + 0.69 * j;
  const v = 0.91 * x + 3.16 * age - 0.94 * j;
  const ca = cos3(a), cb = cos3(b);
  out.y = -2.37 * age + chop * (0.526 * sin3(a) + 0.203 * sin3(b) + 0.105 * sin3(v));
  out.slope = chop * (1.22 * ca + 0.73 * cb + 0.096 * cos3(v));
  out.x = chop * (0.272 * ca + 0.162 * cb + 0.12 * cos3(3.34 * x - 4.03 * age - 0.59 * j));
  out.roll = 0.5 + 0.5 * cos3(3.58 * x - 3.61 * age + 2.13 * j);
  out.face = 0.5 + 0.5 * sin3(2.24 * x - 3.54 * age + 0.67 * j);
  out.height = 0.262 + 0.276 * out.roll + 0.163 * out.face + 0.092 * chop * sin3(4.81 * x + 3.11 * age + 0.77 * j);
  out.spill = 0.5 + 0.5 * cos3(v * 0.9 + 0.38 * x);
  out.foam = 1 + 0.37 * sin3(3.31 * x - 3.62 * age + 2.44 * j);
}
function streamTrace(f, u, a, now, mid, tail, coupling) {
  const x = (u - 0.5) * 7.2;
  const { age, id: j, choppiness: c } = a;
  f.opacity = a.mask * smooth(3.54, 2.64, abs3(x));
  if (!f.opacity) return;
  follow(now, x, age, j, c);
  follow(mid, x, age - 0.144, j, c);
  follow(tail, x, age - 0.36, j, c);
  const theta = 53 * x + 3.3 * cos3(3 * x - 2 * age) + 1.4 * sin3(7 * x + 0.2 * j);
  const tuft = 0.5 + 0.5 * cos3(theta);
  const tx = x + now.x + c * 0.253 * sin3(2.06 * x - 3.93 * age + 0.47 * j) - 0.0185 * sin3(theta);
  const ty = now.y - 0.13 - 0.276 * now.spill + 0.117 * c * sin3(5.2 * x - 2.4 * age + j) - 0.031 * cos3(theta);
  const h = now.height + c * (0.064 * sin3(9 * x + 3 * age + 0.24 * j) + 0.054 * cos3(12 * x - 4 * age) + 0.012 * cos3(23 * x + 2 * age) + 0.06 * (tuft - 0.5));
  const lag = coupling * (0.28 + 0.65 * now.spill);
  set(f.root, x + tail.x - 0.42 * now.x + 0.23 * lag * tail.slope, tail.y - 0.18 + 0.19 * lag, -0.095 + 0.124 * coupling);
  set(f.knee, x + 0.45 * tail.x - 0.39 * now.x - 0.26 * lag * now.slope, now.y + 0.089 * now.roll + 0.24 * lag, 0.035 - 0.137 * lag);
  set(f.neck, x + 0.79 * mid.x - 0.17 * now.x - 0.12 * lag, mid.y - 0.31 - 0.18 * lag, h * (1.22 - 0.73 * now.spill + 0.45 * lag));
  set(f.tip, tx, ty, h);
  f.opacity *= 0.43 + 0.57 * smooth(0.14, 0.39, h);
  f.intensity = now.foam * (0.96 + 0.96 * now.face) * (0.43 + 0.77 * tuft + 0.45 * now.roll);
  f.shaft = 1.08 + 0.9 * now.roll - 0.78 * now.face;
  f.spread = 0.29 + 0.37 * (1 - tuft);
}
function breaker(age, id, weight, chop) {
  const q = smooth(0.29, 0.54, age) * smooth(1.24, 0.56, age);
  const growth = smooth(0.26, 0.74, age);
  const d = max3(0, age - 0.125), m = max3(0, age - 0.548);
  const width = 0.043 + 2.5 * m * m / (0.2 + m);
  const depth = 0.516 + 1 * d + 0.32 * smooth(0.02, 0.83, age);
  const height = smooth(-0.19, 0.397, age) * (0.546 + 0.155 * q - 0.024 * growth);
  const shear = 0.248 + 0.11 * sin3(id * 0.7) + 0.48 * q - 0.32 * growth;
  const twist2 = -0.08 - 0.317 * sin3(3.64 * age + 0.15 * id);
  const mask = weight * smooth(-0.16, 0.151, age) * smooth(2.08, 1.55, age);
  const bend = 0.5 + 0.5 * cos3(id * 3.09);
  const rot = 0.016 + 0.387 * bend - 0.206 * q * bend + 0.269 * growth + 0.085 * chop * sin3(3.4 * age + 0.86 * id);
  const baseX = 0.02 + 0.62 * width, baseY = 0.02 + 0.666 * depth;
  return {
    kind: "breaker",
    age,
    id,
    q,
    growth,
    width,
    depth,
    height,
    shear,
    twist: twist2,
    mask,
    baseX,
    baseY,
    bend,
    ratio: (baseY + 0.19) / (baseX + 0.19),
    radius: sqrt3(baseX * baseY),
    chop,
    c: cos3(rot),
    s: sin3(rot)
  };
}
function rotated(p, a, x, y, z) {
  set(p, x * a.c + y * a.s, y * a.c - x * a.s, z);
}
function breakingTrace(f, u, a, coupling) {
  const { age, id: n, q, growth: g, width: W, depth: D, height: H, shear: s, twist: twist2, chop } = a;
  const theta = TAU * u + 0.21 * sin3(n * 0.81);
  const comb = 97 * theta + 6.9 * sin3(3 * theta + 2 * age) + 4.1 * cos3(5 * theta - 2 * age + n);
  const tuft = 0.5 + 0.5 * cos3(comb);
  const b = theta - (9e-3 + 16e-4 * cos3(theta * 6)) * sin3(comb) + twist2;
  const co = cos3(b), si = sin3(b);
  const w = chop * (0.22 * sin3(3 * b + 2.8 * age + 0.71 * n) + 0.13 * cos3(5 * b - 2 * age - 0.81 * n));
  const w2 = chop * (0.075 * cos3(7 * b + age * 5) + 0.044 * cos3(12 * b + age * 3.21));
  const yaw = 0.47 * cos3(4.64 * age - 0.43 * n);
  const sx = s * (1.09 * si + 0.21 * sin3(3 * si));
  const bx = a.baseX * co * (1 + w) + sx * a.baseY, by = a.baseY * si * (1 + w);
  const neck = 0.65 - 0.9 * smooth(0.41, 1.34, age);
  const outward = 1 + 0.8 * w + 0.54 * w2;
  const curl = chop * (0.73 * q * sin3(b + 0.81) + 0.75 * g * cos3(3 * b + 3.34 * age + n));
  const wave = a.mask * chop * (0.09 * sin3(4 * b + 6 * age + n) + 0.054 * cos3(8 * b + 3.7 * age) + 0.033 * cos3(19 * b + 2 * age) + 0.079 * (tuft - 0.52));
  const fall = smooth(0.68 + 0.14 * si, 1.182 + 0.19 * si, age) * smooth(1.72, 1.13, age);
  const lip = smooth(0.41, 0.74, age) * smooth(1.16, 0.84, age);
  const collapse = 0.18 * si * si * (1 - g) + 0.376 * fall * (0.92 - 0.62 * co) - 0.126 * lip * sin3(2 * b - 3.5 * age + n * 0.19);
  const h = H * (1 + 0.32 * w - 0.166 * q * co + 0.08 * curl) + wave - 0.061 * g * si - 0.14 * (1 - g) * abs3(si) - coupling * (collapse * (0.51 + 0.49 * a.bend) + 0.057 * g - 0.105 * q * cos3(5 * si - 7 * age + 0.44 * n) + 0.079 * si);
  const tx = W * co * outward + D * sx + chop * 0.09 * sin3(4 * b + 3.21 * age + n) + 0.129 * curl + 0.12 * yaw;
  const ty = D * si * outward + 0.54 * g * curl + 0.32 * yaw + 0.31 * fall * coupling;
  const carry = coupling * (0.34 + 0.66 * q);
  rotated(f.root, a, bx + (neck + 0.28 * carry) * co - 0.25 * curl, by + (neck + 0.15 * carry) * si, -0.066 + 0.126 * carry);
  rotated(f.knee, a, bx - 0.07 * curl + 0.17 * carry * co, by + 0.04 * w, 0.052 - 0.098 * carry);
  rotated(f.neck, a, bx - 0.21 * curl - 0.165 * carry * co, by + 0.16 * curl, h * (1.12 - 0.43 * g + 0.19 * carry));
  rotated(f.tip, a, tx, ty, h);
  f.opacity = a.mask;
  f.intensity = max3(0, (1.095 + 1.231 * g) * (0.66 + 0.74 * tuft + 0.35 * curl) * (1 - 0.55 * q) * (1 - 0.24 * fall));
  f.shaft = (0.485 + 0.874 * g) * (1 - 0.32 * coupling * lip);
  f.spread = 0.31 + 0.42 * (1 - tuft);
}
function jet(age, spec, weight, chop, style = "train") {
  const rough = (spec.roughness ?? 0.073) * chop;
  const delay = 0.201 + 0.086 * rough;
  const a = max3(0, age - delay);
  const gain = spec.height ?? 1;
  const scale = spec.radius ?? 1;
  const flare = style === "bloom" ? smooth(0.53, 0.795, age) : smooth(0.23, 0.63, age);
  const bloom = style === "bloom";
  const d = max3(0, age - 0.557);
  const lip = bloom ? 0.026 + 0.294 * smooth(-0.02, 0.44, age) + 3.87 * d * d / (d + 0.106) : 0.015 + 2.97 * a * a / (a + 0.169);
  const active = style === "train" || style === "spring";
  const radius = bloom ? 0.012 + 0.251 * smooth(0.01, 0.26, age) + 1.47 * max3(0, age - 0.523) : 0.016 + 1.31 * a ** 1.32 * (active ? 1 / (1 + (style === "spring" ? 0.28 : 0.15) * a ** 4) : 1);
  const height = gain * smooth(-0.047, 0.238, age) * (0.656 + 0.041 * sin3(age * 4.8) - 0.106 * smooth(0.72, 1.16, age));
  const mask = weight * smooth(-0.08, 0.133, age) * (active ? smooth(1.73, 1.279, age) : smooth(1.27, 0.825, age));
  const tilt = style === "wave" && (spec.skew ?? 0) < 0 ? 0.31 * smooth(0.26, 0.62, age) : (0.319 * smooth(0.13, 0.31, age) * smooth(0.59, 0.39, age) - 0.035 * smooth(0.68, 0.9, age)) * (1 - 0.59 * rough) * (active ? 1 : 0.22);
  const skew = (spec.skew ?? 0) * sin3(Math.PI * smooth(-0.08, active ? 1.73 : 1.27, age));
  const recoil = 0.197 + 0.74 * smooth(0.057, 0.224, rough) + 0.56 * smooth(1, 1.204, spec.rate ?? 1);
  return {
    kind: "jet",
    age,
    skew,
    recoil,
    spec,
    weight,
    chop,
    flare,
    lip,
    radius,
    height,
    mask,
    tilt,
    scale,
    rough,
    style,
    cx: spec.x ?? 0,
    cy: spec.y ?? 0,
    spin: (spec.spin ?? 0) * flare,
    teeth: spec.teeth ?? 76
  };
}
function jetTrace(f, u, j, coupling) {
  const a = TAU * u;
  const curl = j.skew * cos3(a);
  if (curl) j = jet(j.age - curl, j.spec, j.weight, j.chop, j.style);
  const { age, height: H, radius: R, flare: g, cx, cy, scale, spin, rough, teeth, style } = j;
  const tooth = teeth * a + 2.8 * sin3(4 * a + 0.63 * age) + 1.72 * cos3(9 * a - 1.62 * age);
  const k = 0.5 + 0.5 * cos3(tooth);
  const theta = a - (0.91 - 0.41 * g) * sin3(tooth) / teeth;
  const x = cos3(theta + spin), y = sin3(theta + spin);
  const ruffle = rough * (0.16 * sin3(4 * a + 3.64 * age) + 0.082 * cos3(7 * a - 4.15 * age) + 0.061 * sin3(12 * a + age * 4.8));
  const group = rough * (0.043 * cos3(21 * a + age * 6) + 0.04 * sin3(35 * a - 4.3 * age));
  const bud = style === "bloom" ? coupling * smooth(0.755, 0.576, age) : 0;
  const gather2 = 1 - bud * (0.256 + 0.131 * sin3(41 * a + 1.4 * age) + 0.2 * cos3(17 * a - 2.1 * age));
  const lip = max3(6e-3, j.lip * gather2 + 0.014 * k + 9e-3 * cos3(3 * a + age) + 7e-3 * sin3(13 * a + age) + (ruffle + group) * smooth(0.021, 0.38, age) * (1 - 0.56 * bud));
  const foot = R + 0.65 - 0.93 * smooth(0.23, 0.59, age) + bud * 0.85 + coupling * (0.2 + 0.066 * g);
  const neck = max3(0.03, R - 0.027 - 0.026 * g + 0.32 * ruffle);
  const h = H - 0.76 * curl + bud * (0.07 * k - 0.102) - 0.012 * (1 - k) + 9e-3 * cos3(12 * a + 0.7 * age) - j.tilt * lip * y + ((0.54 - 0.33 * bud) * ruffle + group + 0.083 * rough * (k - 0.5)) * smooth(0.08, 0.32, age);
  const nx = cos3(theta + spin * 0.34), ny = sin3(theta + spin * 0.34);
  const footHeight = 0.037 + 0.183 * g + coupling * (0.085 + 0.121 * g) + 0.083 * bud;
  const knee = neck + 0.21 * bud + 0.04 * coupling;
  set(f.root, cx + scale * cos3(a) * foot, cy + scale * sin3(a) * foot, footHeight);
  set(f.knee, cx + scale * cos3(theta) * knee, cy + scale * sin3(theta) * knee, H * (0.277 + 0.36 * g - 0.36 * bud + 0.135 * coupling * g));
  set(f.neck, cx + scale * nx * neck, cy + scale * ny * neck, h * (0.9 - 0.16 * g - 0.095 * bud));
  set(f.tip, cx + scale * x * lip, cy + scale * y * lip, h);
  f.opacity = j.mask * (0.46 + 0.22 * g + (0.54 - 0.22 * g) * k);
  f.intensity = (0.078 + 1.17 * g + 0.54 * smooth(0.25, 0.52, age) + 0.38 * rough) * (0.42 + 0.97 * k + 0.11 * rough);
  f.shaft = 0.088 + 2.15 * smooth(0.436, 0.848, age) + 0.29 * rough + coupling * 0.5 * smooth(0.09, 0.31, age) * smooth(0.58, 0.37, age);
  if (style === "wave") f.shaft *= 0.68;
  if (style === "train") {
    f.intensity *= 1.23;
    f.shaft *= 1 - 0.49 * smooth(0.92, 1.26, age);
  }
  if (style === "bloom") {
    f.intensity *= 1.31 * (1 - 0.932 * bud);
    f.shaft += 4.51 * bud;
  }
  f.spread = 0.074 + 0.256 * g + 0.38 * rough + 0.24 * bud;
}
var cues = [
  { at: 2.135, roughness: 1.04, teeth: 89, rate: 0.927, spin: 0.15 },
  { at: 7.154, x: 0.031, y: 0.06, roughness: 0.09, spin: -0.48, rate: 1.045, skew: 0.208, height: 1 },
  { at: 7.895, x: 0.205, y: 0.036, roughness: 0.158, rate: 1.146, spin: 0.17, skew: -0.107, height: 0.78 },
  { at: 8.61, roughness: 0.042, rate: 0.995, teeth: 54, height: 1.062 },
  { at: 9.735, roughness: 0.07, rate: 1.163, teeth: 64, height: 1.085 }
];
var rain = [
  { at: 0, x: -0.63, y: 0.18, height: 0.45, radius: 0.53, rate: 1.24 },
  { at: 0.51, x: 0.57, y: -0.26, height: 0.54, radius: 0.74, rate: 1.19 },
  { at: 1.08, x: -0.23, y: -0.45, height: 0.39, radius: 0.6, rate: 1.44 },
  { at: 1.61, x: 0.67, y: 0.47, height: 0.48, radius: 0.54, rate: 1.19 },
  { at: 2.16, x: -0.14, y: 0.25, height: 0.63, radius: 0.88, rate: 1.1 },
  { at: 2.84, x: -0.94, y: -0.5, height: 0.34, radius: 0.47, rate: 1.53 },
  { at: 3.06, x: 0.88, y: -0.34, height: 0.29, radius: 0.48, rate: 1.57 },
  { at: 3.57, x: -0.13, y: -0.31, height: 0.47, radius: 0.66, rate: 1.45 }
];
var wrap = (x, period) => x - Math.floor(x / period) * period;
function gather(pattern, time, chop, stable, track) {
  const fronts = [];
  const count = pattern === "rain" && track ? track.events.length : currentCounts[pattern];
  const slots = stable ? new Array(count) : void 0;
  const add = (a, slot2) => {
    if (a.mask <= 0) return;
    fronts.push(a);
    if (slots) slots[slot2] = a;
  };
  switch (pattern) {
    case "undertow": {
      const t = wrap(time, 12);
      const local = t < 6 ? t : t - 12;
      const surf = smooth(-1.66, -1.02, local) * smooth(2.099, 1.65, local);
      if (surf) {
        const last = breaker((local + 1.42) * 0.601, 3, surf * 0.73 * smooth(0.79, -0.19, local), chop * 0.91);
        const wave = breaker((local + 0.131) * 0.376, 9, surf * 0.811, chop * 0.82);
        const angle = 0.44 - 0.182 * wave.growth;
        wave.bend = 0.73;
        wave.c = cos3(angle);
        wave.s = sin3(angle);
        add(last, 2);
        add(wave, 3);
        add(stream((local + 0.27) * 0.395, 4, surf * 0.33, chop * 0.872), 4);
        add(stream((local - 0.58) * 0.326, 6, surf * 0.21, chop * 1.043), 5);
      }
      if (t > 1.32 && t < 2.68) add(jet(
        (t - 1.345) * 1.039,
        { roughness: 0.46, height: 0.72, radius: 1.191, spin: 0.344 },
        smooth(1.57, 2.02, t),
        chop,
        "wave"
      ), 7);
      const e = smooth(2.87, 3.4, t) * smooth(7.83, 7.05, t);
      if (e) for (let i = 0; i < 3; i++) add(breaker(t - 3.169 - i * 34 / 24, i, e, chop), i + 2);
      for (const [index, cue] of cues.entries()) {
        const age = (t - cue.at) * cue.rate;
        if (age > -0.08 && age < 1.73) add(jet(age, cue, 1, chop, cue.at < 3 ? "bloom" : cue.at < 8 ? "wave" : "train"), 6 + index % 2);
      }
      break;
    }
    case "surge": {
      const center = Math.round(time * 24 / 17);
      for (let i = center - 3; i <= center + 3; i++) add(stream(time - i * 17 / 24, i, 1, chop), wrap(i + 3, 7));
      break;
    }
    case "breaker": {
      const n = Math.floor(time * 24 / 34);
      for (let j = n - 2; j <= n + 1; j++) add(breaker(time - j * 34 / 24, j, 1, chop), wrap(j + 2, 4));
      break;
    }
    case "spring": {
      const local = wrap(time, springPeriod);
      for (let i = 0; i < currentCounts.spring; i++) {
        const age = wrap((local - i) * 1.03 + 0.08, springPeriod * 1.03) - 0.08;
        const cue = { roughness: 0.114 + 0.068 * cos3(i * 0.91), spin: 0.071 * sin3(i * 1.72) };
        if (age < 1.73) add(jet(age, cue, 1, chop, "spring"), i);
      }
      break;
    }
    case "gyre": {
      const interval = 0.778;
      const n = Math.floor((time + 0.08) / interval);
      for (let i = n - 2; i <= n; i++) {
        const cue = { x: 0.18 * sin3(1.3 * i), y: 0.16 * cos3(1.73 * i), roughness: 0.94, spin: 1.51, teeth: 53 };
        add(jet(time - i * interval, cue, 1, chop), wrap(i + 1, currentCounts[pattern]));
      }
      break;
    }
    case "rain":
      if (track) {
        for (const [index, cue] of track.events.entries()) {
          let dt = time - (cue.at ?? 0);
          if (track.period) dt = wrap(dt, track.period);
          const age = dt * (cue.rate ?? 1) - 0.08;
          if (age > -0.08 && age < 1.73) add(jet(age, cue, 1, chop), index);
        }
      } else {
        for (const [index, cue] of rain.entries()) {
          const age = wrap((time - cue.at) * cue.rate + 0.08, 4.22 * cue.rate) - 0.08;
          add(jet(age, cue, 1, chop), index);
        }
      }
      break;
  }
  const period = pattern === "spring" ? springPeriod : pattern === "rain" && track?.period || 12;
  return { fronts, slots, phase: time % period * TAU / period };
}
function model({ fronts, slots, phase }, time, scale, chop, coupling) {
  const s = sample(), mid = sample(), tail = sample();
  let flowing = 0, breaking = 0;
  for (const a of fronts) {
    if (a.kind === "stream") flowing = max3(flowing, a.mask);
    if (a.kind === "breaker") breaking = max3(breaking, a.mask);
  }
  const fluid = max3(flowing, breaking);
  const warp = coupling * chop;
  const width = 0.064 + 0.158 * fluid - 0.197 * flowing;
  const vel = { x: 0, y: 0, z: 0 };
  function driftAt(x, y) {
    const a = 3.13 * x + phase * 5, b = 3.13 * y - phase * 7;
    const c = 5.73 * x - 3.47 * y - phase * 10;
    const d = 2.15 * x + 4.36 * y + phase * 4;
    const short = 0.32 * sin3(c);
    vel.x = width * (sin3(a) * cos3(b) + 0.61 * short - 0.49 * cos3(d));
    vel.y = width * (short - cos3(a) * sin3(b) + 0.24 * cos3(d));
    vel.z = (0.04 + 0.065 * fluid - 0.127 * flowing) * (cos3(c) * sin3(d) + 0.63 * sin3(b - a));
  }
  function advect(p, weight) {
    driftAt(p[0], p[1]);
    p[0] += vel.x * warp * weight;
    p[1] += vel.y * warp * weight;
    p[2] += vel.z * warp * weight;
  }
  function field(k) {
    const x = k.x * scale, y = k.y * scale;
    let dx = 0, dy = 0, z = 0, lift = 0, power = 0, disturbance = 0, mask = 1;
    let relief = 0, carryX = 0, carryY = 0, shade = 1, tug = 0;
    for (const a of fronts) {
      if (a.kind === "stream") {
        if (abs3(y + 2.37 * a.age) > 2.9 + chop) continue;
        follow(s, x, a.age, a.id, a.choppiness);
        const d = (y - s.y) / sqrt3(1 + 0.55 * s.slope * s.slope);
        const g = a.mask / (1 + (d / 0.42) ** 2), p = a.mask / (1 + (d / 0.224) ** 4);
        dx += (0.41 * s.x + 0.29 * s.slope * d) * g;
        dy += (-0.73 * d - 0.11 * s.spill) * g;
        z += s.height * (0.41 * g + 0.24 * p) - 0.073 * g;
        const wake = a.mask / (1 + ((d + 0.45) / 0.35) ** 2);
        const slack = a.mask / (1 + ((d - 0.39) / 0.41) ** 2);
        relief += 0.27 * (g - 0.62 * wake - 0.82 * slack) * s.height + 0.045 * (s.face - 0.53) * p;
        carryX += 0.19 * s.x * g + 0.099 * s.slope * (wake - slack);
        carryY += 0.105 * (slack - wake) - 0.055 * s.spill * p;
        shade *= 1 - 0.74 * wake;
        tug = max3(tug, 0.078 * g);
        power = max3(power, 0.162 * p);
        disturbance = max3(disturbance, g);
      } else if (a.kind === "breaker") {
        const Y = y * a.c + x * a.s;
        const X = x * a.c - y * a.s - a.shear * Y - 0.048 * sin3(4.1 * Y + a.id);
        const d = sqrt3(X * X * a.ratio + Y * Y / a.ratio) - a.radius;
        const g = a.mask / (1 + (d / 0.313) ** 2);
        const p = a.mask / (1 + (d / 0.2) ** 4);
        const r = sqrt3(X * X + Y * Y + 1e-3);
        dx -= (X * a.c + Y * a.s) / r * d * 0.65 * g;
        dy -= (Y * a.c - X * a.s) / r * d * 0.47 * g;
        z = max3(z, a.height * (0.42 * g + 0.13 * p));
        const w = a.mask / (1 + ((d - 0.41) / 0.36) ** 2);
        relief += a.height * (0.123 * g - 0.385 * w - 0.252 * p);
        k.bendX -= 0.064 * p * a.c;
        k.bendY += 0.067 * p * a.s;
        carryX -= (X * a.c + Y * a.s) / r * (0.064 * g + 0.161 * w);
        carryY -= (Y * a.c - X * a.s) / r * (0.057 * g + 0.149 * w);
        tug = max3(tug, 0.09 * g);
        shade *= 1 - 0.552 * w - 0.39 * p;
        power = max3(power, 0.094 * p);
        disturbance = max3(disturbance, g);
      } else {
        const X = (x - a.cx) / a.scale, Y = (y - a.cy) / a.scale;
        const r = sqrt3(X * X + Y * Y + 2e-4);
        const offset = a.skew * X / r;
        const shift = offset * (1.31 * 1.32 * max3(1e-3, a.age - 0.201) ** 0.32);
        const d = r - a.radius + shift + 0.032 * chop * cos3(8 * X + 10 * Y);
        const spring = a.style === "spring";
        const front = a.mask / (1 + (d / (spring ? 0.177 : 0.181)) ** 4);
        const tube = a.mask / (1 + (d / 0.34) ** 2);
        const glint = a.mask * exp2(-d * d / 0.018);
        const pull = -d * (0.57 * front + 0.18 * tube) + 0.033 * front * sin3(11 * X + 6 * Y);
        const turn = a.spin * front * 0.12;
        dx += a.scale * (X / r * pull - Y * turn);
        dy += a.scale * (Y / r * pull + X * turn);
        mask *= 1 - (0.91 - 0.14 * coupling) * a.mask * smooth(-0.03 + 0.13 * coupling, 0.096 + 0.17 * coupling, d) * smooth(max3(a.lip + 0.04, a.radius + 0.17), a.radius + 0.09, r) * smooth(0.23, 0.63, a.age);
        const tip = a.scale * (-0.23 * d + 0.044 * (a.lip - a.radius)) * front;
        k.bendX += X / r * tip;
        k.bendY += Y / r * tip;
        z += a.height * (0.413 * tube + 0.093 * front) * (1 - 0.38 * a.flare);
        lift += a.height * (spring ? 0.049 * tube + 0.047 * front : 0.039 * tube + 0.038 * front);
        const pool = a.mask * smooth(0.15, -0.34, d) * a.flare;
        const wake = a.mask / (1 + ((d - 0.51) / 0.37) ** 2);
        const bud = a.style === "bloom" ? a.mask * smooth(0.68, 0.487, a.age) : 0;
        const envelope = a.recoil * a.mask * smooth(-0.46, 0.19, d) * smooth(2.56, 0.36, d) * smooth(-0.04, 0.22, a.age);
        const wakePhase = 6.71 * r - 12.04 * a.age + 0.21 * chop * sin3(4 * X - 3 * Y);
        const radial = 0.091 * envelope * cos3(wakePhase);
        const turning = a.scale * ((0.048 + 0.019 * a.flare) * tube + 0.096 * pool + radial) * smooth(0, 0.19, r);
        const pulling = a.scale * (0.32 * d * tube - 0.084 * wake);
        carryX += (X * (pulling + turning) - Y * 0.23 * turn) * (1 / r);
        carryY += (Y * (pulling + turning) + X * 0.23 * turn) * (1 / r);
        const cap = a.height * ((0.023 + 0.054 * a.flare) * tube + 0.185 * pool - 0.106 * wake) - 0.59 * offset * tube;
        relief += cap + 0.082 * envelope * sin3(wakePhase);
        tug = max3(tug, 0.026 * tube + 9e-3 * pool);
        shade *= 1 - 0.52 * wake + 0.265 * tube + 0.867 * pool;
        shade *= 1 - 0.92 * bud * smooth(1.16, 0.82, r);
        shade *= 1 - 0.836 * a.mask * (1 - smooth(0.16, 0.38, d)) * (1 - a.flare);
        if (bud) {
          const wave = bud * exp2(-((r - 1.12) ** 2) / 0.122);
          shade += 1.71 * wave;
          relief += 0.169 * wave;
          power += 0.48 * wave;
        }
        power += glint * 0.121 + 0.063 * front;
      }
    }
    const drift = 0.33 + 0.69 * fluid;
    k.baseX = dx + (0.018 + 0.036 * fluid) * chop * sin3(3.6 * y + 2.9 * x + 0.7 * time) + 0.023 * (k.random - 0.5);
    k.baseY = dy + (0.022 + 0.014 * fluid) * chop * cos3(4 * x - 1.5 * y + 0.33 * time);
    k.baseZ = z - 0.082 * fluid + drift * 0.082 * chop * sin3(4.9 * x + 1.2 * time + 3 * y) * cos3(3.24 * y - 1.5 * time + x);
    k.lift = 0.062 + lift + 0.056 * disturbance + 0.036 * (k.random - 0.5);
    driftAt(x + dx, y + dy);
    const carrier = phase * 12 + 3.9 * y - 1.54 * x;
    const roll = 0.095 * fluid * (1 - flowing) * warp;
    k.baseX += coupling * carryX + vel.x * warp + 0.52 * roll * sin3(carrier);
    k.baseY -= roll * sin3(carrier);
    k.baseZ += roll * cos3(carrier);
    k.baseY += coupling * carryY + vel.y * warp;
    k.baseZ += coupling * relief + vel.z * warp;
    k.lift += coupling * tug;
    k.energy = (0.031 + 0.047 * k.random + power) * (1 - 0.47 * coupling);
    k.opacity *= lerp(1, shade * (0.871 + 0.42 * disturbance - 0.779 * flowing), coupling);
    k.opacity *= mask * lerp(0.789, 0.674 - 0.25 * disturbance, fluid);
  }
  function trace(f, u, _t, _v, index) {
    const a = (slots ?? fronts)[index];
    if (!a) {
      f.opacity = 0;
      return;
    }
    if (a.kind === "jet") jetTrace(f, u, a, coupling);
    else if (a.kind === "breaker") breakingTrace(f, u, a, coupling);
    else streamTrace(f, u, a, s, mid, tail, coupling);
    if (warp && f.opacity) {
      const w = a.kind === "jet" ? a.style === "train" ? 0.081 : 0.24 : a.kind === "stream" ? 0.68 : 0.41;
      advect(f.root, 0.88 * w);
      advect(f.knee, 0.89 * w);
      advect(f.neck, 1.21 * w);
      advect(f.tip, 1.12 * w);
    }
  }
  return { field, trace, paths: slots?.length ?? fronts.length };
}
function currentModel(m, t, stable = false, track) {
  if (!isCurrent(m.pattern)) return;
  if (m.pattern === "plume") return springModel(m, t, stable);
  const chop = 0.53 + 0.99 * m.turbulence;
  const focus = m.pattern === "rain" && track?.period ? detailTime("undertow", t % track.period * 12 / track.period) : detailTime(m.pattern, t);
  return model(gather(m.pattern, t, chop, stable, track), focus, m.scale, chop, m.coupling);
}

// src/settings.ts
var palettes = {
  ice: ["#516373", "#3ad9ed", "#93ffff"],
  nacre: ["#70568e", "#ffa979", "#fff9d5"],
  ultraviolet: ["#4f4688", "#8d80ff", "#fea7ff"],
  copper: ["#844332", "#ff6724", "#fff793"],
  kelp: ["#164747", "#29e3a3", "#e6ff91"],
  pearl: ["#696877", "#e1e4fb", "#ffffff"]
};
var pathCounts = {
  ...currentCounts,
  swell: 7,
  burst: 3,
  vortex: 3,
  veil: 5,
  halo: 3,
  ribbon: 3,
  still: 0,
  knot: 1,
  medusa: 2,
  twist: 2,
  shell: 1,
  crown: 2,
  aurora: 3
};
var defaults = {
  pattern: "swell",
  palette: "ice",
  background: "#000000",
  amplitude: 1,
  speed: 1,
  scale: 1,
  tension: 0.55,
  sweep: 1,
  fray: 0.45,
  turbulence: 0.65,
  web: 1,
  crest: 1,
  silk: 1,
  glint: 1,
  beading: 0,
  coupling: 0,
  backlight: 0,
  bloom: 0.4,
  aperture: 1,
  focus: 0,
  elevation: 23,
  roll: 13,
  orbit: 0,
  zoom: 1,
  drift: 0.7,
  target: 0.245,
  damping: 3,
  propagation: 1.7,
  density: 1,
  seed: 42,
  value: 0.5
};
var sculpture = {
  ...defaults,
  drift: 0,
  web: 0,
  target: 0.35,
  density: 1.56,
  fray: 0.64,
  aperture: 0.66,
  glint: 1.26,
  silk: 1.25,
  bloom: 0.61
};
var water = {
  ...defaults,
  density: 0.695,
  tension: 0.48,
  fray: 0.312,
  turbulence: 0.427,
  aperture: 1.29,
  silk: 1.48,
  glint: 1.42,
  beading: 0.78,
  coupling: 1,
  bloom: 0.43,
  elevation: 21,
  roll: 17,
  target: 0.286,
  drift: 0.18,
  zoom: 1.125,
  focus: -0.11,
  palette: ["#606875", "#30cbe2", "#87faff"]
};
var presets = {
  tide: { ...defaults, scale: 0.93, fray: 0.68, aperture: 1.17, elevation: 21, turbulence: 0.88, speed: 0.88 },
  corona: { ...defaults, pattern: "burst", elevation: 24, roll: 15, turbulence: 0.37, fray: 0.54, drift: 0.38, zoom: 1.025, density: 0.8, aperture: 1.19 },
  spiral: { ...defaults, pattern: "vortex", palette: "ultraviolet", elevation: 57, sweep: 1.15, zoom: 0.83, roll: -20, speed: 0.73, web: 0.7, focus: -0.11, aperture: 0.75, fray: 0.62 },
  satin: { ...defaults, pattern: "veil", palette: "nacre", elevation: 24, tension: 0.79, sweep: 0.87, speed: 0.62, roll: -18, web: 0.25, aperture: 0.88, fray: 0.26, turbulence: 0.2 },
  orbit: { ...defaults, pattern: "halo", palette: "kelp", elevation: 82, roll: 0, target: 0.16, aperture: 0.39, drift: 0, density: 1.1, web: 0.52, zoom: 0.76, fray: 0.37 },
  signal: { ...defaults, pattern: "ribbon", palette: "copper", elevation: 32, roll: 0, drift: 0, aperture: 0.48, density: 1.2, web: 0.64, fray: 0.87, bloom: 0.55 },
  knot: { ...sculpture, pattern: "knot", palette: "pearl", elevation: 69, roll: 26, zoom: 0.63, speed: 0.71 },
  medusa: {
    ...sculpture,
    pattern: "medusa",
    palette: ["#2e225d", "#fe5785", "#ffeab4"],
    elevation: 21,
    roll: -14,
    target: 0.51,
    zoom: 1.07,
    tension: 0.83,
    speed: 0.83
  },
  twist: { ...sculpture, pattern: "twist", palette: "ice", elevation: 38, roll: -23, zoom: 1.09 },
  shell: {
    ...defaults,
    pattern: "shell",
    web: 0,
    target: 0.35,
    density: 1.34,
    speed: 0.62,
    palette: ["#303284", "#5177ff", "#e2f9ff"],
    roll: -18,
    elevation: 58,
    drift: 0.64,
    fray: 0.66,
    tension: 0.35,
    bloom: 0.84,
    glint: 1.21,
    silk: 1.39,
    aperture: 0.78,
    zoom: 1.07
  },
  crown: {
    ...sculpture,
    pattern: "crown",
    palette: ["#422656", "#fe6e3b", "#fff5a0"],
    roll: -13,
    elevation: 68,
    fray: 0.31,
    speed: 0.64,
    zoom: 0.77,
    glint: 1.61
  },
  aurora: {
    ...sculpture,
    pattern: "aurora",
    palette: ["#6827be", "#25d4bc", "#beff8e"],
    elevation: 8,
    roll: 9,
    zoom: 1.22,
    target: 0.53,
    speed: 0.56,
    fray: 0.86,
    tension: 0.66,
    silk: 2.1,
    aperture: 0.84,
    glint: 0.96,
    bloom: 0.92
  },
  undertow: { ...water, pattern: "undertow" },
  surge: { ...water, pattern: "surge", speed: 0.71, drift: 0.43, aperture: 1.21, fray: 0.48, zoom: 1.16 },
  breaker: {
    ...water,
    pattern: "breaker",
    speed: 0.86,
    zoom: 1.21,
    target: 0.325,
    drift: 0.38,
    palette: ["#5d556f", "#ed839f", "#ffe6c1"]
  },
  spring: {
    ...water,
    pattern: "spring",
    speed: 0.75,
    roll: 19,
    elevation: 23,
    zoom: 1.03,
    target: 0.235,
    density: 0.735,
    fray: 0.247,
    glint: 1.35,
    silk: 1.26,
    beading: 0.89,
    turbulence: 0.47,
    aperture: 1.11,
    coupling: 0
  },
  gyre: {
    ...water,
    pattern: "gyre",
    speed: 0.59,
    drift: 0.67,
    elevation: 54,
    roll: 12,
    zoom: 0.91,
    fray: 0.71,
    aperture: 0.77,
    beading: 0.64,
    palette: ["#362d66", "#7779fb", "#fed0ff"]
  },
  rain: {
    ...water,
    pattern: "rain",
    speed: 0.69,
    zoom: 0.76,
    target: 0.14,
    aperture: 0.57,
    elevation: 49,
    roll: -13,
    glint: 1.22,
    silk: 1.28,
    density: 1.08,
    fray: 0.57,
    palette: ["#344d58", "#2acead", "#d3ffbf"]
  }
};
var limits = {
  amplitude: [0, 2.5],
  speed: [0, 4],
  scale: [0.25, 4],
  tension: [0, 1],
  sweep: [-2, 2],
  fray: [0, 2],
  turbulence: [0, 2],
  web: [0, 3],
  crest: [0, 3],
  silk: [0, 4],
  glint: [0, 4],
  beading: [0, 1],
  coupling: [0, 1],
  backlight: [0, 1],
  bloom: [0, 3],
  aperture: [0, 3],
  focus: [-3, 3],
  elevation: [5, 90],
  roll: [-360, 360],
  orbit: [-360, 360],
  zoom: [0.5, 4],
  drift: [0, 2],
  target: [-1, 2],
  damping: [0.1, 16],
  propagation: [0.05, 4],
  density: [0.4, 2],
  seed: [-2147483648, 2147483647],
  value: [0, 1]
};
function rgb(hex) {
  if (typeof hex !== "string" || !/^#[0-9a-fA-F]{6}$/.test(hex)) throw new TypeError("Expected a #rrggbb color");
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) / 255, (v >> 8 & 255) / 255, (v & 255) / 255];
}
function colors(name) {
  const p = typeof name === "string" ? palettes[name] : name;
  if (!Array.isArray(p) || p.length !== 3) throw new TypeError("Expected a palette name or three colors");
  return p;
}
function resolveMaterial(options = {}, base = defaults) {
  const { preset, ...patch } = options;
  if (preset !== void 0 && (typeof preset !== "string" || !Object.prototype.hasOwnProperty.call(presets, preset))) throw new TypeError("Unknown preset");
  const m = { ...preset ? presets[preset] : base };
  for (const k of Object.keys(limits)) {
    const v = patch[k];
    if (v !== void 0) {
      if (!Number.isFinite(v)) throw new TypeError("Expected a finite number for " + k);
      m[k] = clamp(v, ...limits[k]);
    }
  }
  m.seed = Math.trunc(m.seed);
  if (patch.pattern !== void 0) {
    if (typeof patch.pattern !== "string" || !Object.prototype.hasOwnProperty.call(pathCounts, patch.pattern)) throw new TypeError("Unknown pattern");
    m.pattern = patch.pattern;
  }
  if (patch.palette !== void 0) {
    const p = colors(patch.palette);
    p.forEach(rgb);
    m.palette = patch.palette;
  }
  if (typeof m.palette !== "string") m.palette = [...m.palette];
  if (patch.background !== void 0) {
    if (patch.background !== null) rgb(patch.background);
    m.background = patch.background;
  }
  return m;
}

// src/sculptures.ts
var { sin: sin4, cos: cos4 } = Math;
var PI = Math.PI;
function point2(p, a, r, h) {
  p[0] = cos4(a) * r;
  p[1] = sin4(a) * r;
  p[2] = h;
}
var knot = (f, u, t) => {
  const x = TAU * u;
  const theta = x * 2 + t * 0.53;
  const wave = 3 * x - 1.26 * t;
  const r = 0.809 + 0.303 * cos4(wave);
  const z = 0.37 + 0.39 * sin4(wave);
  const twist2 = 0.24 + 0.44 * cos4(6 * x + t * 3.1);
  const n = 0.03 * sin4(21 * x - 3 * t);
  point2(f.root, theta - 0.45, r - 0.21, z - 0.14 + 0.09 * cos4(3 * x + t));
  point2(f.knee, theta - 0.35, r - 0.28 + 0.31 * twist2, z - 0.17);
  point2(f.neck, theta - 0.09, r + n + 0.11, z + twist2 * 0.18);
  point2(f.tip, theta, r + n, z);
  f.intensity = 0.59 + 0.67 * (0.5 + 0.5 * sin4(6 * x - 2.77 * t)) ** 5;
  f.spread = 0.58 + 0.37 * cos4(24 * x + t);
  f.opacity = 0.92;
};
var medusa = (f, u, t, v, j) => {
  const a = TAU * u + 0.24 * t, sign = j ? 1 : -1;
  const p = t * 3.6 + 0.2 * sin4(5 * a + t);
  const noise = 0.14 * sin4(6 * a + 1.4 * t) + 0.028 * sin4(26 * a - 5 * t) + 0.06 * cos4(9 * a + t);
  const r = 0.64 + 0.198 * sin4(p) + noise - 0.128 * j;
  const h = 0.22 + 0.12 * cos4(p) + 0.052 * sin4(11 * a + 2 * t);
  point2(f.root, a - sign * 0.66, 0.091, 0.86 + 0.09 * cos4(p));
  point2(f.knee, a - sign * 0.56, 0.29 + 0.05 * sin4(4 * a), 1.04 + 0.22 * cos4(p));
  point2(f.neck, a + sign * 0.43, r + 0.416, h + 0.28);
  point2(f.tip, a, r, h);
  f.intensity = 0.47 + 0.41 * (1 + sin4(8 * a + t * 3.5));
  f.opacity = 0.9 - 0.35 * j;
  f.spread = 0.67 + 0.56 * cos4(8 * a + t);
};
var twist = (f, u, t, v, j) => {
  const x = 5.4 * (u - 0.5), a = x * 4.13 + PI * j + t * 3.46;
  const w = 0.39 + 0.14 * sin4(x * 1.58 - t * 2.32);
  const n = 0.039 * sin4(25 * x + 4 * t);
  const set2 = (p, dx, r, q, z) => {
    p[0] = x + dx;
    p[1] = r * cos4(a + q);
    p[2] = z + r * sin4(a + q);
  };
  set2(f.root, -0.46, 0.03, -0.4, 0.21);
  set2(f.knee, -0.29, 0.174, -0.146, 0.22);
  set2(f.neck, 0.04, w + n, 0.56, 0.25);
  set2(f.tip, 0, w + n, 0, 0.25);
  f.intensity = 0.75 + 0.58 * cos4(a + 2 * x) ** 2;
  f.spread = 0.71 + 0.43 * sin4(8 * x + t * 2);
  f.opacity = 0.94 * Math.min(1, u * 8, (1 - u) * 8);
};
var shell = (f, u, t, level) => {
  const { pow } = Math;
  const a = u * PI * 2;
  const phase = a + t * 0.43;
  const ridge = sin4(5 * a + t * 1.74 + 0.52 * sin4(3 * a + t * 0.4));
  const ruffle = sin4(11 * a - 2.8 * t + 0.16 * cos4(8 * phase));
  const p = pow(0.5 + 0.5 * cos4(4 * a + t * 2.5), 2.5);
  const bass = (level - 0.5) * 0.13;
  const r = 0.67 + 0.18 * ridge + 0.086 * ruffle + 0.023 * sin4(24 * a + 3 * t) + bass;
  const h = 0.43 + 0.26 * cos4(phase * 3 - t * 2.15) + 0.15 * ridge + 0.08 * ruffle + bass * p;
  const bend = 0.84 + 0.21 * ridge + 0.28 * cos4(3 * phase);
  const write = (point4, angle, radius, z) => {
    point4[0] = cos4(angle) * radius;
    point4[1] = sin4(angle) * radius;
    point4[2] = z;
  };
  write(f.root, a - bend * 1.54, 0.061 + 0.051 * sin4(5 * a + t), 0.05);
  write(f.knee, a - bend, 0.29 + 0.084 * sin4(4 * a + 2.9 * t), 0.13 + h * 0.35);
  write(f.neck, a - bend * 0.32, r + 0.069, h + 0.12 * sin4(7 * a - t));
  write(f.tip, a, r, h);
  f.spread = 0.82 + 0.41 * p;
  f.opacity = 0.83 + 0.17 * sin4(3 * a + t);
  f.intensity = 0.53 + 0.7 * p + 0.14 * ruffle;
};
var crown = (f, u, t, value, j) => {
  const a = TAU * u + t * 0.34;
  const q = TAU * 14 * u + t * 1.1;
  const height = 0.5 + 0.5 * sin4(q);
  const r = 0.56 + 0.16 * height + 0.12 * cos4(3 * a + t * 0.5) + j * 0.22;
  const lift = 0.17 + 0.32 * height + 0.11 * cos4(4 * a + t);
  const size = 0.12 + 0.2 * value;
  point2(f.root, a - 0.57, 0.19 + j * 0.15, 0.107);
  point2(f.knee, a - 0.19, 0.29 + j * 0.12, 0.38 * height);
  point2(f.neck, a + size, r - 0.18, lift + 0.26);
  point2(f.tip, a, r, lift);
  f.intensity = 0.28 + 1.38 * height ** 3;
  f.opacity = j ? 0.66 : 0.92;
  f.spread = 0.28 + 0.35 * height;
};
var aurora = (f, u, t, value, j) => {
  const x = (u - 0.5) * 5.1;
  const a = 3.2 * x + t * 1.02 + 1.8 * j;
  const h = 0.27 + 0.133 * sin4(a) + 0.19 * cos4(2 * x - t * 0.82 - j);
  const y = 0.34 * sin4(a) + 0.15 * cos4(8 * x - t) + 0.36 * (j - 1);
  const p = 0.5 + 0.5 * sin4(2 * a + 1.8 * t);
  const v = h + 0.11 * sin4(6 * a + 2 * t) * sin4(x * 4 - t) * value;
  f.root[0] = x - 0.38;
  f.root[1] = y - 1.18;
  f.root[2] = 1.45 + v;
  f.knee[0] = x + 0.15;
  f.knee[1] = y - 0.7;
  f.knee[2] = 0.92 + v;
  f.neck[0] = x + 0.21;
  f.neck[1] = y - 0.13;
  f.neck[2] = 0.32 + v;
  f.tip[0] = x;
  f.tip[1] = y;
  f.tip[2] = v + 0.21 * value;
  f.intensity = 0.11 + 0.93 * p;
  f.opacity = (0.64 + 0.31 * sin4(a * 0.5 + t)) * Math.min(1, u * 8, (1 - u) * 8);
  f.spread = 0.72 + 0.18 * sin4(30 * x + t);
};
var sculptures = { knot, medusa, twist, shell, crown, aurora };

// src/traces.ts
function point3(p, x, y, z) {
  p[0] = x;
  p[1] = y;
  p[2] = z;
}
var { sin: sin5, cos: cos5, sqrt: sqrt4, max: max4, abs: abs4 } = Math;
function corona(f, u, t, m, index) {
  const a = u * TAU + 0.085 * sin5(2.4 * t);
  const x = cos5(a), y = sin5(a);
  const age = (t + 0.1) % 1.12 + (index - 1) * 1.12;
  const r = max4(3e-3, 1.91 * age);
  const flare = smooth(0.04, 0.3, age);
  const rise = smooth(-0.115, 0.047, age);
  const wave = 0.133 * sin5(4 * a + 3.34 * t) + 0.068 * sin5(8 * a - 5.53 * t) + 0.033 * sin5(13 * a + 5.3 * t);
  const wobble = m.turbulence * (wave + 0.013 * sin5(25 * a + t * 7.3));
  const R = max4(0.018, r + wobble);
  const h = (0.645 - 0.29 * smooth(0.17, 0.91, age)) * rise;
  const tip = h * (1 + wobble * 1.2);
  const foot = max4(0.067, R + lerp(0.61, -0.56, smooth(0.06, 0.41, age)));
  const neck = max4(0.01, R - 0.18 * flare);
  const lip = R + (-0.044 + 0.32 * flare);
  const spin = sin5(5 * a + t * 3.2) * m.turbulence * 0.05;
  point3(f.root, x * foot, y * foot, -0.012);
  point3(f.knee, x * neck - y * spin, y * neck + x * spin, 0.038);
  point3(f.neck, x * neck - y * spin, y * neck + x * spin, tip * (0.96 + wave * 0.2));
  point3(f.tip, x * lip, y * lip, tip);
  f.intensity = 0.5 + 0.52 * flare + wobble;
  f.opacity = rise * smooth(1.26, 0.73, age);
  f.spread = 1;
}
function swell(f, u, t, m, index) {
  const i = index - 3;
  const x = (u - 0.5) * 6.8;
  const phase = t * 0.77;
  const y0 = i * 1.17 + ((phase + 0.585) % 1.17 - 0.585);
  const a = 2.69 * x + t * 2.37 + 1.93 * y0 - t * 1.66;
  const b = 4.23 * x - t * 1.74 - 2.55 * y0;
  const n = sin5(12 * x + t * 4.12 + y0) * cos5(7 * x + y0 - t * 3.78);
  const y = y0 + 0.42 * sin5(a) + 0.18 * cos5(b) + 0.062 * m.turbulence * n;
  const dx = -0.56 * cos5(a) + 0.19 * sin5(b);
  const p = 0.5 + 0.5 * cos5(3.45 * x + 0.48 * a + t * 2.74 + 3.48 * y0);
  const lip = 0.09 + 0.26 * sin5(2.21 * x - 1.93 * t + y0);
  const drift = 0.31 * sin5(3.71 * x + 1.8 * t - y0);
  const fold = 0.5 + 0.5 * cos5(1.64 * x + t * 2.3 - 2.61 * y0);
  const h = 0.19 + 0.43 * p + 0.14 * sin5(b) + 0.058 * fold + m.turbulence * (0.14 * n + 0.042 * cos5(32 * x - 6 * t + y0));
  point3(f.root, x - 0.86 * dx + drift * 0.45, y - 0.67 - 0.7 * fold, 0.014);
  point3(f.knee, x - 0.21 * dx + drift, y - 0.21 + fold * 0.28, 0.013);
  point3(f.neck, x - 0.26 * dx + drift, y - 0.08 - fold * 0.25, h * (1.21 - 0.63 * fold));
  point3(f.tip, x + dx * lip, y + lip, h);
  f.intensity = 0.5 + 0.97 * p + 0.24 * sin5(b);
  f.opacity = (0.26 + 0.74 * smooth(0.08, 0.38, h)) * smooth(3.21, 2.38, abs4(y0)) * smooth(3.37, 2.68, abs4(x));
  f.spread = 1.26 + 0.8 * n;
}
function vortex(f, u, t, m, j) {
  const a = t * 1.21 + j * TAU / 3 - u * 4.35;
  const x = cos5(a), y = sin5(a);
  const n = m.turbulence * (0.068 * sin5(6.1 * a + 2.7 * t) + 0.029 * sin5(16 * a - 5 * t));
  const r = 0.1 + 1.38 * u + n;
  const pulse2 = 0.5 + 0.5 * sin5(3 * a - t * 6.57);
  const h = 0.31 + pulse2 * 0.34 + n;
  const bend = 0.13 + 0.27 * pulse2;
  point3(f.root, (r - 0.18) * x + 0.47 * y, (r - 0.18) * y - 0.47 * x, 0.018);
  point3(f.knee, (r - 0.3) * x + 0.23 * y, (r - 0.3) * y - 0.23 * x, 0.09);
  point3(f.neck, (r - 0.06) * x - bend * y, (r - 0.06) * y + bend * x, h * 0.59);
  point3(f.tip, r * x - 0.15 * y, r * y + 0.15 * x, h);
  f.intensity = 0.63 + 0.69 * pulse2;
  f.opacity = smooth(0, 0.21, u) * smooth(1, 0.65, u);
  f.spread = 1.1;
}
function veil(f, u, t, m, j) {
  const x = (u - 0.5) * 6.6;
  const i = j - 2;
  const p = 2.7 * x - t * 1.53 + 1.31 * i;
  const y = i * 0.82 + 0.53 * sin5(p) + 0.43 * sin5(2.1 * x + 1.71 * t);
  const h = 0.25 + 0.18 * sin5(4.5 * x + 2.65 * t - i) + 0.21 * cos5(p) + 0.18 * m.turbulence * sin5(9.7 * x - t * 4);
  const w = 0.36 * cos5(p);
  point3(f.root, x - 1, y - 0.45, h * 0.04);
  point3(f.knee, x - 0.84 + w, y + 0.35, h - 0.43);
  point3(f.neck, x - 0.16, y - 0.51, h + 0.48);
  point3(f.tip, x + w, y + 0.21, h + 0.11);
  f.intensity = 0.35 + 0.83 * (0.5 + 0.5 * sin5(p + 2 * t));
  f.opacity = smooth(3.22, 2.21, abs4(x));
  f.spread = 0.73;
}
function halo(f, u, t, m, j) {
  const a = TAU * u;
  const p = a + t * 2.83;
  const pulse2 = (0.5 + 0.5 * cos5(p)) ** 4;
  const wave = sin5(p * 4 - 4.2 * t + 1.42 * j);
  const roll = 0.5 + 0.5 * sin5(3 * a - t * 1.38 + j * 1.8);
  const r = 0.65 + 0.056 * wave + 0.114 * (j - 1) * roll + m.turbulence * 0.021 * sin5(a * 11 - t * 3);
  const x = cos5(a), y = sin5(a);
  const twist2 = 0.32 + 0.13 * cos5(3 * p + j);
  const h = 0.09 + 0.08 * wave + pulse2 * 0.28;
  point3(f.root, x * 0.47 + y * twist2, y * 0.47 - x * twist2, 0.04);
  point3(f.knee, x * (r - 0.09) + y * 0.4, y * (r - 0.09) - x * 0.4, h);
  point3(f.neck, x * (r + 0.14 * pulse2) + y * 0.15, y * (r + 0.14 * pulse2) - x * 0.15, h + 0.22 * roll);
  point3(f.tip, x * r, y * r, h + 0.12);
  f.intensity = 0.22 + 1.21 * pulse2 + 0.18 * roll;
  f.opacity = (0.38 + pulse2 * 0.62) * (j === 1 ? 1 : 0.52);
  f.spread = 0.35 + 0.73 * pulse2;
}
function signal(f, u, t, m, j) {
  const x = (u - 0.5) * 6;
  const k = j - 1;
  const p = x * 3.6 - t * 3;
  const mid = sin5(p) * 0.21 + 0.075 * sin5(2.77 * p + t * 4);
  const pulse2 = 0.5 + 0.5 * cos5(2.2 * p + 3.45 * t + k * 0.92);
  const noise = m.turbulence * (0.048 * sin5(35 * x + 1.3 * t) + 0.034 * sin5(67 * x + t * 4.7));
  const h = (0.11 + (0.14 + 0.63 * m.value) * pulse2 + noise) * (1 - 0.37 * abs4(k));
  const y = mid + 0.15 * k;
  point3(f.root, x - 0.3, y - 0.32, -0.11);
  point3(f.knee, x + 0.12, y - 0.36, h * 0.16);
  point3(f.neck, x - 0.16, y + 0.08, h * 0.7);
  point3(f.tip, x + 0.03 * sin5(p), y + 0.11 * cos5(p), h);
  f.intensity = 0.32 + 1.4 * pulse2;
  f.opacity = (j === 1 ? 0.89 : 0.42) * smooth(2.89, 2.1, abs4(x));
  f.spread = 1.25;
}
function defaultTrace(f, u, t, m, j) {
  switch (m.pattern) {
    case "burst":
      corona(f, u, t, m, j);
      break;
    case "swell":
      swell(f, u, t, m, j);
      break;
    case "vortex":
      vortex(f, u, t, m, j);
      break;
    case "halo":
      halo(f, u, t, m, j);
      break;
    case "veil":
      veil(f, u, t, m, j);
      break;
    case "ribbon":
      signal(f, u, t, m, j);
      break;
    case "still":
      break;
    default:
      if (!isCurrent(m.pattern)) sculptures[m.pattern](f, u, t, m.value, j);
  }
}
var traceWidth = 256;
var traceFloats = 16;
function response(mesh, x, y) {
  if (!mesh.active) return 0;
  const s = mesh.spacing, w = mesh.width, h = mesh.height;
  const px = x / s + (w - 1) / 2, py = y / (s * sqrt4(0.75)) + (h - 1) / 2;
  const i = Math.floor(px), j = Math.floor(py);
  if (i < 0 || j < 0 || i >= w - 1 || j >= h - 1) return 0;
  const z = mesh.displacement, k = j * w + i;
  return lerp(lerp(z[k], z[k + 1], px - i), lerp(z[k + w], z[k + w + 1], px - i), py - j);
}
var Traces = class {
  constructor() {
    this.data = new Float32Array(0);
    this.paths = 0;
    this.samples = 0;
    this.fiber = {
      root: [0, 0, 0],
      knee: [0, 0, 0],
      neck: [0, 0, 0],
      tip: [0, 0, 0],
      intensity: 1,
      opacity: 1,
      spread: 1
    };
  }
  allocate(paths, samples) {
    this.paths = paths;
    this.samples = samples;
    const row = traceWidth * 4;
    const size = Math.ceil((samples + 1) * paths * traceFloats / row) * row;
    if (this.data.length !== size) this.data = new Float32Array(size);
  }
  update(m, mesh, time, current, custom, count = 1) {
    const paths = m.crest === 0 ? 0 : custom ? count : current?.paths ?? pathCounts[m.pattern];
    const trace = custom ?? current?.trace;
    this.fiber.shaft = 1;
    const n = Math.max(64, Math.round(384 * m.density));
    this.allocate(paths, n);
    if (!paths) return;
    const f = this.fiber, data = this.data;
    const scale = 1 / m.scale;
    for (let j = 0; j < this.paths; j++) {
      for (let i = 0; i <= n; i++) {
        const u = i / n, k = (j * (n + 1) + i) * traceFloats;
        if (trace) {
          f.opacity = f.intensity = f.spread = f.shaft = 1;
          point3(f.root, 0, 0, 0);
          point3(f.knee, 0, 0, 0);
          point3(f.neck, 0, 0, 0);
          point3(f.tip, 0, 0, 0);
          trace(f, u, time, m.value, j);
        } else {
          defaultTrace(f, u, time, m, j);
        }
        const push = response(mesh, lerp(f.neck[0], f.tip[0], m.sweep) * scale, lerp(f.neck[1], f.tip[1], m.sweep) * scale);
        data[k] = f.root[0] * scale;
        data[k + 1] = f.root[1] * scale;
        data[k + 2] = f.root[2];
        data[k + 3] = clamp(f.opacity) * m.crest;
        data[k + 4] = f.knee[0] * scale;
        data[k + 5] = f.knee[1] * scale;
        data[k + 6] = f.knee[2] * m.amplitude + push * 0.26;
        data[k + 7] = clamp(f.intensity + abs4(push) * 1.3, 0, 5);
        data[k + 8] = f.neck[0] * scale;
        data[k + 9] = f.neck[1] * scale;
        data[k + 10] = f.neck[2] * m.amplitude + push * 0.86;
        data[k + 11] = f.spread;
        data[k + 12] = lerp(f.neck[0], f.tip[0], m.sweep) * scale;
        data[k + 13] = lerp(f.neck[1], f.tip[1], m.sweep) * scale;
        data[k + 14] = f.tip[2] * m.amplitude + push;
        data[k + 15] = clamp(f.shaft ?? 1, 0, 5);
      }
    }
  }
};

// src/shaders.ts
var common = `#version 300 es
precision highp float;
precision highp int;

uniform highp sampler2D uMesh;
uniform vec4 uLens;       // world size x,y, camera distance, target
uniform vec4 uPose;       // orbit and elevation (cos, sin)
uniform vec4 uTilt;       // roll (cos, sin), focus, aperture
uniform vec4 uScreen;     // pixels, scale, exposure
uniform float uBeads;
uniform float uCarry;
uniform float uBacklight;
uniform vec4 uWeave;      // tension, fray, silk, glint
uniform vec4 uDetail;     // strands/edge, steps, tips/knot, time

struct Knot { vec3 p; float seed; vec3 d; float e; float mask; float gap; };
Knot knot(int id) {
  ivec2 tc = ivec2(3 * (id % 128), id / 128);
  vec4 a = texelFetch(uMesh, tc, 0);
  vec4 b = texelFetch(uMesh, tc + ivec2(1,0), 0);
  vec2 c = texelFetch(uMesh, tc + ivec2(2,0), 0).xy;
  return Knot(a.xyz, a.a, b.xyz, b.a, c.x, c.y);
}
vec2 rot(vec2 p, vec2 cs) {
  return vec2(cs.x*p.x - cs.y*p.y, cs.y*p.x + cs.x*p.y);
}
vec3 eye(vec3 p) {
  vec2 q = rot(p.xy, uPose.xy);
  vec2 yz = rot(vec2(q.y, p.z - uLens.w), vec2(uPose.w,-uPose.z));
  return vec3(rot(vec2(q.x, yz.x), uTilt.xy), -yz.y);
}
vec4 project(vec3 v) {
  float w = max(.04, 1. + v.z / uLens.z);
  return vec4(2. * v.xy / uLens.xy, v.z * .125, w);
}
float coc(vec3 p) {
  float d = abs(p.z - uTilt.z) / max(.35, 1. + p.z / uLens.z);
  return uTilt.w * uScreen.z * min(15. - 3.*uBeads, max(0., d - .165 - .025*uBeads - .09*uCarry) * (8.1 - 1.6*uBeads - 1.08*uCarry));
}
vec3 rand3(float n) {
  vec3 a = fract(n * vec3(.1031, .11369, .13787));
  a += dot(a, a.yzx+19.19);
  return fract((a.xxy+a.yzz)*a.zyx) - .5;
}
`;
var bedVertex = common + `
void main() {
  Knot k = knot(gl_VertexID);
  vec3 p = k.p + vec3(.2, .2, .16) * k.d;
  p.z -= .082;
  gl_Position = project(eye(p));
  if (k.mask < .05) gl_Position.z = gl_Position.w;
}
`;
var bedFragment = `#version 300 es
precision highp float;
out vec4 color;
void main() { color = vec4(gl_FragCoord.z,1.,0.,0.); }
`;
var silkVertex = common + `
layout(location = 0) in uvec2 edge;
out vec4 vLight;
out vec4 vLine;

void main() {
  Knot a = knot(int(edge.x)), b = knot(int(edge.y));
  float t = float(gl_VertexID / 2) / uDetail.y;
  float s = 1. - t;
  float side = float((gl_VertexID % 2) * 2 - 1);
  float id = float(gl_InstanceID) + 7.;
  vec3 f = rand3(id);
  vec3 g = rand3(id + 370.72);
  // Under strain wet fibers cling together in two or three finer cords.
  // Keep the individual variation within a cord much smaller than the gap.
  float cord = float(gl_InstanceID % 3);
  float group = float(gl_InstanceID / int(uDetail.x))*13.7 + cord*37.19;
  float wet = .847*uCarry;
  f = mix(f, rand3(group)*1.16, wet);
  g = mix(g, rand3(group+517.33)*1.16, wet);
  float tension = uWeave.x;
  float fray = uWeave.y;
  float p = 6.4 - 3.85 * tension + f.z * (1.1 + fray * 2.);
  float lift = .08 + .52 * tension;
  float spread = (.028 + fray * .62) * a.gap;
  vec3 da = a.d + f * spread * (.16 + a.e);
  vec3 db = b.d + g * spread * (.16 + b.e);
  vec3 mid = (da + db) * vec3(.16, .16, .77) * lift;
  mid.xy += spread * (f.xy - g.yz) * .73;
  mid.z += a.gap * (.14 + fray * .32) * g.z;
  mid.z += uCarry * a.gap * (cord - 1.) * .063;
  vec3 power = max(vec3(1.25), p * vec3(2.8, 2.8, .92));
  vec3 A = (da - mid) * pow(vec3(s),power - 1.);
  vec3 B = (db - mid) * pow(vec3(t),power - 1.);
  vec3 pos = mix(a.p, b.p, t) + mid + s * A + t * B;
  vec3 diff = b.p - a.p + power * (B - A);

  vec3 v = eye(pos);
  vec3 dv = eye(pos + diff) - v;
  vec2 slope = dv.xy - v.xy * (dv.z / max(.1, uLens.z + v.z));
  vec2 normal = normalize(vec2(-slope.y, slope.x) + vec2(.00001));
  gl_Position = project(v);
  float blur = coc(v);
  float width = .88 + uScreen.z * .23 + blur;
  gl_Position.xy += 2. * normal * width * side * gl_Position.w / uScreen.xy;

  float brightness = .74 + f.y * .75;
  float tip = max(pow(s, 9.),pow(t, 9.));
  float e = mix(a.e,b.e,t);
  float density = a.gap / .115;
  float exposure = uScreen.w * density * uScreen.z;
  float shade = (.42 + .58 * max(0., dot(normal,vec2(.36,.93)))) * .72 + .28;
  float base = (.45 + 1.83 * exp(-6. * e)) * brightness * shade;
  float edgeLuma = (.74 + e * (.32 + 2.74 * tip * tip));
  float energy = edgeLuma * base * exposure / uDetail.x * uWeave.z;
  energy *= mix(a.mask, b.mask, t);
  vLight = vec4(energy, energy * (.045 + e * 2. * tip * tip + .24 * exp(-8.*e) + uCarry*.122), 0., 0.);
  vLine = vec4(side, width, f.x + .5, t);
  if (a.mask + b.mask < .001) gl_Position = vec4(2.,2.,2.,1.);
}
`;
var transmission = `
uniform highp sampler2D uScreenDepth;
uniform bool uWalls;
uniform vec2 uInvSize;
float transmission(float width) {
  if (!uWalls) return 1.;
  vec2 uv = gl_FragCoord.xy * uInvSize;
  vec2 d = textureLod(uScreenDepth,uv,log2(max(1.6,width*.9))).rg;
  float depth = d.r / max(.002,d.g);
  float hide = smoothstep(.0025,.0135,gl_FragCoord.z-depth);
  return 1. - .988 * d.g * hide;
}
`;
var silkFragment = `#version 300 es
precision highp float;
in vec4 vLight;
in vec4 vLine;
uniform float uBeads;
out vec4 color;
${transmission}
void main() {
  float q = max(0.,1. - vLine.x * vLine.x);
  float grain = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711,.00583)) + vLine.z));
  float profile = q*q * mix(.57 + grain * .86, 1., smoothstep(1., 3.8, vLine.y));
  // The grain is tied to arc position. Shallow focus hides individual beads.
  float phase = vLine.w * (42. + 49. * vLine.z) + 171. * vLine.z;
  float speck = fract(sin(floor(phase) * .9137 + vLine.z*61.91) * 112.13);
  float drop = smoothstep(.04, .39, min(fract(phase), 1. - fract(phase)));
  float gather = .11 + drop * (speck * speck) * 4.88;
  profile *= mix(1., gather, uBeads*(1.-smoothstep(1.6,5.8,vLine.y)));
  color = vLight * (profile / max(vLine.y, .7)) * transmission(vLine.y);
}
`;
var tipVertex = common + `
out vec2 vTip;
void main() {
  Knot k = knot(gl_InstanceID);
  vec3 rnd = rand3(float(gl_VertexID) * 7.129 + float(gl_InstanceID) * 32.51);
  vec3 jitter = rnd * (.145 + .6 * uWeave.y) * k.gap * (.18 + k.e);
  vec3 p = eye(k.p + k.d + jitter);
  gl_Position = project(p);
  float blur = coc(p);
  float s = uScreen.z / gl_Position.w;
  float hot = k.e * (1.34 + rnd.z) * (1.-.64*uCarry);
  float size = (1. + .4 * rnd.y + hot * .91) * s;
  float radius = sqrt(.52 + size * size + blur * blur);
  gl_PointSize = 2. * radius;
  float density = k.gap / .115;
  float e = (.094 + hot * 3.4) * k.mask * size * size * density * density;
  e *= uScreen.w * uWeave.w / (radius * radius * uDetail.z);
  vTip = vec2(e, blur / radius);
  if (k.mask <= .001) gl_Position = vec4(2.,2.,2.,1.);
}
`;
var tipFragment = `#version 300 es
precision highp float;
in vec2 vTip;
out vec4 color;
${transmission}
void main() {
  vec2 p = gl_PointCoord * 2. - 1.;
  float r = dot(p,p);
  float q = max(0.,1.-r);
  float profile = mix(3. * q*q, 1.19 * (1.-smoothstep(.55,1.,r)), vTip.y);
  float emission = profile * vTip.x * transmission(1.6+vTip.y*6.);
  color = vec4(0., emission, 0., 0.);
}
`;
var traceCommon = common + `
uniform highp sampler2D uTrace;
uniform vec4 uBundle; // samples per path, fibers per sample, seed, turbulence

void loadFiber(int id, out vec4 a, out vec4 b, out vec4 c, out vec4 d) {
  ivec2 tc = ivec2(4*(id % 64), id / 64);
  a = texelFetch(uTrace,tc,0);
  b = texelFetch(uTrace,tc+ivec2(1,0),0);
  c = texelFetch(uTrace,tc+ivec2(2,0),0);
  d = texelFetch(uTrace,tc+ivec2(3,0),0);
}
void spine(int id, float index, out vec4 a, out vec4 b, out vec4 c, out vec4 d, out vec3 rnd, out float along, out vec3 across) {
  int n = int(uBundle.x);
  int j = id + id/n;
  vec4 a1,b1,c1,d1;
  loadFiber(j,a,b,c,d);
  loadFiber(j+1,a1,b1,c1,d1);
  across = mix(c1.xyz-c.xyz,d1.xyz-d.xyz,.33);
  float k = float(id % n);
  float p = k + uBundle.z * .18;
  rnd = rand3(p * 141.563 + 2.3 * index);
  float u = (index + .5 + .13 * rnd.x) / uBundle.y;
  float v = u + .26 * sin(u * 3.14159) * cos((k + u) * 2.0944);
  a = mix(a,a1,u);
  b = mix(b,b1,u);
  c = mix(c,c1,v);
  d = mix(d,d1,v);
  along = (k + v) / uBundle.x;
  float t = uDetail.w;
  float bundle = p + u;
  float corrugation = .5 + .5 * sin(1.72 * bundle + 1.2 * sin(.163*bundle + t*2.3));
  float noise = sin(.81 * bundle + 2.11*t) * sin(2.3*bundle - 1.7*t);
  float scatter = uWeave.y * c.w;
  float teeth = uBundle.w * (.038 * noise + .032 * corrugation) * (1. - uCarry*.38);
  vec3 offset = vec3(.36*teeth,.62*teeth,teeth) + rnd * (.006 + scatter * .029);
  d.xyz += offset;
  c.xyz += .67 * offset + scatter * rnd.zxy * .024;
  b.xyz += scatter * rnd.xzy * .032;
  b.w *= .56 + .84 * corrugation * corrugation;
}

// A neck under strain opens small gaps that let the far fibers shine
// through. The surface closes again once the lip has unfurled.
float stretch(vec4 a, vec4 b, vec4 d) {
  float reach = length(d.xy - b.xy);
  return uCarry * smoothstep(.36,.56,d.z-a.z) *
    smoothstep(.017,.124,reach) * (1.-smoothstep(.28,.64,reach)) *
    (1.-smoothstep(1.4,2.5,d.w));
}
`;
var wallVertex = traceCommon + `
out float weight;
void main() {
  int n = int(uBundle.x);
  int knotID = gl_InstanceID + gl_InstanceID / n + (gl_VertexID % 2);
  vec4 a,b,c,d;
  loadFiber(knotID,a,b,c,d);
  float t = float(gl_VertexID/2)/uDetail.y;
  float s = 1.-t;
  vec3 ab = mix(a.xyz,b.xyz,t), bc = mix(b.xyz,c.xyz,t), cd = mix(c.xyz,d.xyz,t);
  vec3 pos = mix(mix(ab,bc,t),mix(bc,cd,t),t);
  pos.z += (uWeave.x-.5) * t*s * d.z;
  gl_Position = project(eye(pos));
  weight = smoothstep(.0,.17,t) * (1.-smoothstep(.84,1.,t)) * min(1.,a.w) * (1.-.356*stretch(a,b,d));
  if (uBacklight > 0.) {
    float u = float(knotID % (n + 1)) / float(n);
    float open = smoothstep(.12,.32,d.z-a.z)*smoothstep(.039,.173,length(d.xy-b.xy))*(1.-smoothstep(.37,.71,length(d.xy-b.xy)));
    float bars = smoothstep(.13,.34,.5+.5*sin(6.283185*42.*u+.97*cos(19.*u)));
    weight *= 1. - uBacklight*open*(.96*bars)*smoothstep(.338,.726,t);
  }
}
`;
var wallFragment = `#version 300 es
precision highp float;
in float weight;
out vec4 color;
void main() {
  if (weight < .02) discard;
  color = vec4(weight * gl_FragCoord.z, weight,0.,0.);
}
`;
var traceVertex = traceCommon + `
out vec4 vLight;
out vec4 vLine;
void main() {
  float t = float(gl_VertexID/2) / uDetail.y;
  float s = 1.-t;
  float side = float((gl_VertexID%2)*2-1);
  vec4 a,b,c,d; vec3 rnd, across; float along;
  int threads = int(uBundle.y);
  spine(gl_InstanceID/threads, float(gl_InstanceID%threads),a,b,c,d,rnd,along,across);
  vec3 ab = mix(a.xyz,b.xyz,t), bc = mix(b.xyz,c.xyz,t), cd = mix(c.xyz,d.xyz,t);
  float taut = uWeave.x - .5;
  vec3 left = mix(ab,bc,t), right = mix(bc,cd,t);
  vec3 pos = mix(left,right,t);
  pos.z += taut * t*s * d.z;
  vec3 v = eye(pos);
  vec3 dv = eye(pos + right - left + vec3(0.,0.,taut*(s-t)*d.z/3.)) - v;
  vec2 slope = dv.xy - v.xy * (dv.z / max(.1, uLens.z + v.z));
  vec2 normal = normalize(vec2(-slope.y,slope.x) + vec2(.00001));
  gl_Position = project(v);
  float width = .88 + uScreen.z * .23 + coc(v);
  gl_Position.xy += 2. * normal * width * side * gl_Position.w / uScreen.xy;
  float power = a.w * (.9 + rnd.y) * uScreen.z * uScreen.w * (384. / uBundle.x) / uBundle.y;
  float over = pow(t,8.+19.*uBeads);
  float ribs = pow(.5+.5*sin(along*6.283185*99. + 1.14*sin(37.*along + uDetail.w)),2.);
  float shaft = smoothstep(.12,.8,t) * (.33 + .48 * over) * (.52 + b.w) * (.095 + 1.21 * ribs);
  float rim = over * (.38 - .11*uBeads + (2.37 - .40*uBeads) * over) * (.51 + .88*ribs);
  float shade = .19 + .77 * abs(normal.x*.51+normal.y*.86);
  float fleck = clamp(.56+1.25*rnd.z,0.,1.);
  shaft *= (.59 + .61*fleck) * d.w;
  rim *= .5 + .98*fleck;
  // Colored light arrives through the inside of the lip. The front
  // remains nearly dark, so the near threads silhouette against it.
  float back = smoothstep(-.083,.146,eye(d.xyz).z-eye(b.xyz).z);
  float bud = uCarry*smoothstep(2.7,3.9,d.w)*(1.-smoothstep(.19,.51,b.w));
  float grazing = smoothstep(.16,.72,t) * (1.-.71*over);
  float forward = uCarry*back*grazing*(.012+.115*b.w)*(.42+.58*fleck)*(1.-bud);
  float stretchLight = stretch(a,b,d);
  forward += stretchLight * .085 * back * grazing;
  shaft *= 1.-uCarry*(.66-.68*back);
  shaft *= 1.-.64*stretchLight;
  shaft += bud*.39*smoothstep(.005,.28,t)*(1.-smoothstep(.24,.68,t))*(.48+.51*ribs);
  rim *= (1.-.29*uCarry)*(1.-.92*bud);
  if (uBacklight > 0.) {
    vec3 n = cross(across,right-left);
    vec3 ne = (eye(pos+n)-v) / max(1e-6,length(n));
    vec3 view = normalize(vec3(v.xy,uLens.z+v.z));
    float facing = clamp(dot(ne,view),-1.,1.);
    float through = smoothstep(-.11,.45,facing);
    float rimLight = pow(1.-abs(facing),6.);
    float strain = smoothstep(.19,.42,d.z-a.z)*(1.-smoothstep(.42,.79,length(d.xy-b.xy)));
    float falloff = smoothstep(.072,.8,t)*(1.-over*.82);
    float spread = smoothstep(.178,.426,length(d.xy-b.xy))*(1.-smoothstep(.267,.438,d.z-a.z));
    float lit = .118 + .64*through - .114*strain + spread*(.857+1.73*(1.-through));
    shaft *= mix(1.,lit,uBacklight);
    forward *= mix(1.,.016+.76*through+.12*spread,uBacklight);
    forward += uBacklight * spread * smoothstep(.05,.415,t) * (.138+.288*b.w) * (.98-.56*through) * (.347+1.072*ribs);
    forward += uBacklight*falloff*((.0008+.229*b.w)*strain*through*smoothstep(.41,.896,t) + .066*rimLight*(.59+.71*strain))*(.64+.36*fleck);
  }
  vLight = vec4(uWeave.z * shaft * shade, uWeave.w * (rim * b.w + forward),0.,0.) * power * 3.86;
  vLine = vec4(side,width,rnd.y+.5,t);
  if (a.w < .0001) gl_Position = vec4(2.,2.,2.,1.);
}
`;
var pearlVertex = traceCommon + `
out vec2 vTip;
void main() {
  vec4 a,b,c,d; vec3 rnd, across; float along;
  spine(gl_InstanceID,float(gl_VertexID),a,b,c,d,rnd,along,across);
  vec3 p = eye(d.xyz + rnd.zxy * (.01 + .043*uWeave.y) * c.w);
  gl_Position = project(p);
  float blur = coc(p);
  float s = uScreen.z / gl_Position.w;
  float size = (.68 + .91 * rnd.z + b.w * .39) * (1. + .17*uBeads - .124*uCarry) * s;
  blur *= 1.-.459*uBacklight;
  float radius = sqrt(.52 + size * size + blur * blur);
  gl_PointSize = 2. * radius;
  float bud = uCarry*smoothstep(2.7,3.9,d.w)*(1.-smoothstep(.19,.51,b.w));
  float e = (14.2 + 22.*bud) * a.w * b.w * size * size * (384. / uBundle.x);
  e *= uScreen.w * uWeave.w / (radius * radius * uBundle.y);
  vTip = vec2(e, blur / radius);
  if (a.w < .0001) gl_Position = vec4(2.,2.,2.,1.);
}
`;
var fullscreen = `#version 300 es
precision highp float;
out vec2 uv;
void main() {
  uv = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(2.*uv-1.,0.,1.);
}
`;
var resolveFragment = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D uLight;
uniform vec3 uBase;
uniform vec3 uTint;
uniform vec3 uPeak;
uniform vec4 uGround;
uniform vec4 uPost;
out vec4 color;

// Approximate a smooth Gaussian with a cubic B-spline on each mip level.
// Four hardware-filtered reads cover 16 neighboring texels. Blending whole
// levels keeps the scattering radius continuous across resizes and zooms.
vec2 halo(float level) {
  vec2 dim = vec2(textureSize(uLight, int(level)));
  vec2 pos = uv * dim - .5;
  vec2 base = floor(pos);
  vec2 a = pos - base, b = 1. - a;
  vec2 v0 = b*b*b/6.;
  vec2 v1 = (4. - 6.*a*a + 3.*a*a*a)/6.;
  vec2 v2 = (4. - 6.*b*b + 3.*b*b*b)/6.;
  vec2 v3 = a*a*a/6.;
  vec2 left = v0 + v1, right = v2 + v3;
  vec2 lo = (base - .5 + v1 / left) / dim;
  vec2 hi = (base + 1.5 + v3 / right) / dim;
  vec2 a0 = mix(textureLod(uLight,lo,level).rg,textureLod(uLight,vec2(hi.x,lo.y),level).rg,right.x);
  vec2 a1 = mix(textureLod(uLight,vec2(lo.x,hi.y),level).rg,textureLod(uLight,hi,level).rg,right.x);
  return mix(a0,a1,right.y);
}

void main() {
  vec2 f = textureLod(uLight, uv, 0.).rg;
  vec2 spread = vec2(0.);
  if (uPost.x > 0.) {
    float end = floor(log2(float(max(textureSize(uLight,0).x,textureSize(uLight,0).y))));
    float level = clamp(1.94+log2(uPost.z),0.,end);
    float k = min(end,floor(level));
    float t = fract(level);
    vec2 a = halo(k);
    vec2 b = halo(min(k+1.,end));
    vec2 c = halo(min(k+2.,end));
    vec2 d = halo(min(k+3.,end));
    spread = mix(.31*a+.21*b+.33*c, .31*b+.21*c+.33*d,t);
  }
  vec2 l = (f + spread * uPost.x) * uPost.y;
  float silk = 1. - exp(-max(0.,l.x-.03));
  float light = 1. - exp(-l.y*l.y/(l.y+.012));
  float peak = 1. - exp(-.136 * l.y);
  vec3 c = mix(silk * uBase, mix(uTint, uPeak, peak), light);
  float alpha = mix(silk, 1., light);
  float lens = 1. - .29 * dot(uv-.5,uv-.5);
  c *= lens;
  alpha *= lens;
  color = vec4(c + (1.-alpha)*uGround.rgb, alpha + (1.-alpha)*uGround.a);
}
`;

// src/gl.ts
var budgets = {
  draft: [1, 12, 3],
  balanced: [3, 16, 7],
  high: [6, 22, 14],
  ultra: [12, 28, 26]
};
function compile(gl, vertex, fragment) {
  const program = gl.createProgram();
  try {
    for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const s = gl.createShader(kind);
      gl.shaderSource(s, source);
      gl.compileShader(s);
      gl.attachShader(program, s);
      gl.deleteShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error("Fibril shader: " + gl.getShaderInfoLog(s));
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error("Fibril link: " + gl.getProgramInfoLog(program));
    const uniforms = {};
    for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
      const name = gl.getActiveUniform(program, i).name;
      uniforms[name] = gl.getUniformLocation(program, name);
    }
    return { program, uniforms };
  } catch (e) {
    gl.deleteProgram(program);
    throw e;
  }
}
function gpu(gl) {
  const hdr = !!gl.getExtension("EXT_color_buffer_float") || !!gl.getExtension("EXT_color_buffer_half_float");
  const bed = compile(gl, bedVertex, bedFragment);
  const silk = compile(gl, silkVertex, silkFragment);
  const tips = compile(gl, tipVertex, tipFragment);
  const ribbons = compile(gl, traceVertex, silkFragment);
  const pearls = compile(gl, pearlVertex, tipFragment);
  const traceTexture = gl.createTexture();
  let traceSize = 0;
  const resolve = compile(gl, fullscreen, resolveFragment);
  const walls = compile(gl, wallVertex, wallFragment);
  const wallDepth = gl.createTexture();
  const light = gl.createTexture(), meshTexture = gl.createTexture();
  const edges = gl.createBuffer(), faces = gl.createBuffer();
  const frame = gl.createFramebuffer(), depth = gl.createRenderbuffer();
  const edgeArray = gl.createVertexArray();
  let bufferW = 0, bufferH = 0;
  let lastMesh;
  const exposure = hdr ? 1 : 0.15;
  gl.activeTexture(gl.TEXTURE3);
  gl.bindTexture(gl.TEXTURE_2D, wallDepth);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D, traceTexture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, meshTexture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, light);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.bindVertexArray(edgeArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, edges);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribIPointer(0, 2, gl.UNSIGNED_INT, 0, 0);
  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, faces);
  function resize(width, height) {
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
    gl.activeTexture(gl.TEXTURE3);
    gl.texImage2D(gl.TEXTURE_2D, 0, hdr ? gl.RG16F : gl.RGBA8, width, height, 0, hdr ? gl.RG : gl.RGBA, hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    gl.activeTexture(gl.TEXTURE1);
    gl.texImage2D(gl.TEXTURE_2D, 0, hdr ? gl.RGBA16F : gl.RGBA8, width, height, 0, gl.RGBA, hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, light, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("Fibril framebuffer unavailable");
    gl.viewport(0, 0, width, height);
    bufferW = width;
    bufferH = height;
  }
  function draw(mesh, data, traces, c, m, t, quality) {
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    if (!(w && h) || gl.isContextLost()) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    if (w !== bufferW || h !== bufferH) resize(w, h);
    gl.activeTexture(gl.TEXTURE0);
    const rows = data.length / (textureWidth * 4);
    if (mesh !== lastMesh) {
      gl.bindBuffer(gl.ARRAY_BUFFER, edges);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.edges, gl.STATIC_DRAW);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.faces, gl.STATIC_DRAW);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, textureWidth, rows, 0, gl.RGBA, gl.FLOAT, data);
      lastMesh = mesh;
    } else {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, textureWidth, rows, gl.RGBA, gl.FLOAT, data);
    }
    if (traces.paths) {
      gl.activeTexture(gl.TEXTURE2);
      const height = traces.data.length / (traceWidth * 4);
      if (height !== traceSize) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, traceWidth, height, 0, gl.RGBA, gl.FLOAT, traces.data);
        traceSize = height;
      } else {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, traceWidth, height, gl.RGBA, gl.FLOAT, traces.data);
      }
    }
    const [strands, steps, dots] = budgets[quality];
    const unit = h / c.height / 306;
    function scene(pass) {
      gl.useProgram(pass.program);
      const u2 = pass.uniforms;
      gl.uniform1i(u2.uMesh, 0);
      gl.uniform1i(u2.uTrace, 2);
      gl.uniform1i(u2.uWalls, traces.paths || m.web > 0 ? 1 : 0);
      gl.uniform1i(u2.uScreenDepth, 3);
      gl.uniform2f(u2.uInvSize, 1 / w, 1 / h);
      gl.uniform4f(u2.uBundle, traces.samples, strands * 2, m.seed % 8192, m.turbulence);
      gl.uniform4f(u2.uLens, c.width, c.height, c.distance, c.target);
      gl.uniform4f(u2.uPose, c.orbitX, c.orbitY, c.cos, c.sin);
      gl.uniform4f(u2.uTilt, c.rollX, c.rollY, c.focus, m.aperture);
      gl.uniform4f(u2.uScreen, w, h, unit, exposure);
      gl.uniform4f(u2.uWeave, m.tension, m.fray, m.silk, m.glint);
      gl.uniform1f(u2.uBeads, m.beading);
      gl.uniform1f(u2.uCarry, m.coupling);
      gl.uniform1f(u2.uBacklight, m.backlight);
      gl.uniform4f(u2.uDetail, strands, steps, dots, t);
    }
    gl.clearColor(0, 0, 0, 0);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    if (traces.paths || m.web > 0) {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, wallDepth, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (m.web > 0) {
        scene(bed);
        gl.drawElements(gl.TRIANGLES, mesh.faces.length, gl.UNSIGNED_INT, 0);
      }
      if (traces.paths) {
        scene(walls);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * (steps + 1), traces.paths * traces.samples);
      }
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, light, 0);
      gl.activeTexture(gl.TEXTURE3);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    if (m.web > 0) {
      scene(silk);
      gl.bindVertexArray(edgeArray);
      gl.vertexAttribDivisor(0, strands);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * (steps + 1), mesh.edges.length / 2 * strands);
      gl.bindVertexArray(null);
      scene(tips);
      gl.drawArraysInstanced(gl.POINTS, 0, dots, mesh.count);
    }
    if (traces.paths) {
      scene(ribbons);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * (steps + 1), traces.samples * traces.paths * strands * 2);
      scene(pearls);
      gl.drawArraysInstanced(gl.POINTS, 0, strands * 2, traces.samples * traces.paths);
    }
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE1);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.useProgram(resolve.program);
    const u = resolve.uniforms;
    const p = colors(m.palette);
    gl.uniform1i(u.uLight, 1);
    gl.uniform3fv(u.uBase, rgb(p[0]));
    gl.uniform3fv(u.uTint, rgb(p[1]));
    gl.uniform3fv(u.uPeak, rgb(p[2]));
    if (m.background) gl.uniform4f(u.uGround, ...rgb(m.background), 1);
    else gl.uniform4f(u.uGround, 0, 0, 0, 0);
    gl.uniform4f(u.uPost, m.bloom, 1 / exposure, unit, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function dispose() {
    for (const pass of [bed, silk, tips, resolve, ribbons, pearls, walls]) gl.deleteProgram(pass.program);
    gl.deleteVertexArray(edgeArray);
    gl.deleteBuffer(edges);
    gl.deleteBuffer(faces);
    gl.deleteTexture(light);
    gl.deleteTexture(traceTexture);
    gl.deleteTexture(wallDepth);
    gl.deleteTexture(meshTexture);
    gl.deleteFramebuffer(frame);
    gl.deleteRenderbuffer(depth);
  }
  return { draw, dispose };
}

// src/camera.ts
function camera(m, aspect, time) {
  const d = m.drift;
  if (m.pattern === "spring" || m.pattern === "plume") time = 1.41 * Math.sin(TAU * (time % springPeriod) / springPeriod);
  const study = m.pattern === "undertow";
  const s = study ? time % 12 : 0;
  const orbital = s * TAU / 12;
  const surf = study ? Math.max(smooth(2.41, 1.45, s), smooth(10.55, 11.59, s)) : 0;
  const bud = study ? smooth(1.85, 2.44, s) * smooth(3.54, 2.66, s) : 0;
  const rings = study ? smooth(1.85, 2.4, s) * smooth(3.74, 3.07, s) + smooth(6.98, 7.75, s) * smooth(11.08, 10.34, s) : 0;
  const curl = study ? smooth(3.06, 3.92, s) * smooth(7.87, 7.09, s) : 0;
  const open = study ? smooth(8.46, 8.96, s) * smooth(9.835, 9.242, s) + smooth(9.845, 10.145, s) * smooth(10.798, 10.33, s) : 0;
  const deep = study ? smooth(8.31, 8.79, s) * smooth(10.821, 10.43, s) : 0;
  const push = study ? Math.min(1, d / 0.18) : 0;
  if (study) time = 3.1 * Math.sin(orbital) + 0.61 * Math.sin(3 * orbital);
  const elevation = (m.elevation + push * (2 * rings - curl + 3.6 * (deep - open) - 0.92 * open)) * rad + d * 0.067 * Math.sin(0.77 * time);
  const roll = m.roll * rad + d * 0.13 * Math.sin(0.43 * time);
  const orbit = m.orbit * rad + d * (0.36 * Math.sin(0.35 * time) + 0.12 * Math.sin(0.86 * time));
  const size = 1.78 / (m.zoom * (1 + push * (-0.033 * curl - 0.071 * rings + m.coupling * (0.096 * open - 0.023 * surf))) * (1 + d * 0.082 * Math.sin(0.91 * time)));
  const height = size / Math.min(1.18, Math.max(0.59, aspect / 1.53));
  return {
    cos: Math.cos(elevation),
    sin: Math.sin(elevation),
    rollX: Math.cos(roll),
    rollY: Math.sin(roll),
    orbitX: Math.cos(orbit),
    orbitY: Math.sin(orbit),
    width: height * aspect,
    height,
    distance: 4.75,
    target: m.target + push * ((0.045 + m.coupling * 0.093) * curl - 0.052 * rings + (0.178 * bud + 0.091 * surf + 0.115 * deep - 0.112 * open) * m.coupling),
    focus: m.focus + d * 0.19 * Math.sin(1.38 * time)
  };
}
function project(c, x, y, z) {
  const a = c.orbitX * x - c.orbitY * y;
  const b = c.orbitY * x + c.orbitX * y;
  const h = z - c.target;
  const top = b * c.sin + h * c.cos;
  const depth = b * c.cos - h * c.sin;
  const scale = c.distance / Math.max(0.1, c.distance + depth);
  return {
    x: 0.5 + (a * c.rollX - top * c.rollY) * scale / c.width,
    y: 0.5 - (a * c.rollY + top * c.rollX) * scale / c.height,
    depth
  };
}
function unproject(c, u, v, z = 0) {
  const px = (u - 0.5) * c.width, py = (0.5 - v) * c.height;
  const a = px * c.rollX + py * c.rollY;
  const top = -px * c.rollY + py * c.rollX;
  const h = z - c.target;
  const b = (top * (1 - h * c.sin / c.distance) - h * c.cos) / Math.max(0.01, c.sin - top * c.cos / c.distance);
  const x = a * (1 + (b * c.cos - h * c.sin) / c.distance);
  return { x: x * c.orbitX + b * c.orbitY, y: b * c.orbitX - x * c.orbitY };
}

// src/canvas.ts
function canvasRenderer(ctx) {
  return {
    draw(mesh, data, traces, view, m, _t, quality) {
      const w = ctx.canvas.width, h = ctx.canvas.height;
      const unit = h / view.height / 306;
      const [base, tint, peak] = colors(m.palette);
      const step = quality === "draft" ? 2 : 1;
      ctx.save();
      ctx.clearRect(0, 0, w, h);
      if (m.background) {
        ctx.fillStyle = m.background;
        ctx.fillRect(0, 0, w, h);
      }
      ctx.lineCap = "round";
      ctx.globalCompositeOperation = "lighter";
      if (m.web > 0) {
        const knots = [];
        for (let i = 0; i < mesh.count; i++) {
          const j = stride * i;
          const p2 = project(view, data[j] + data[j + 4], data[j + 1] + data[j + 5], data[j + 2] + data[j + 6]);
          knots.push({ x: p2.x * w, y: p2.y * h, alpha: data[j + 8], e: data[j + 7] });
        }
        ctx.strokeStyle = base;
        ctx.fillStyle = tint;
        for (let i = 0; i < mesh.edges.length; i += 2 * step) {
          const x = mesh.edges[i], y = mesh.edges[i + 1];
          const a = knots[x], b = knots[y];
          if (a.alpha + b.alpha < 0.01 || Math.min(a.x, b.x) > w || Math.max(a.x, b.x) < 0 || Math.min(a.y, b.y) > h || Math.max(a.y, b.y) < 0) continue;
          const ai = x * stride, bi = y * stride;
          const mid = project(
            view,
            (data[ai] + data[bi]) / 2,
            (data[ai + 1] + data[bi + 1]) / 2,
            (data[ai + 2] + data[bi + 2]) / 2 + 0.24 * m.tension * (data[ai + 6] + data[bi + 6])
          );
          const power = (a.e + b.e) * 0.5;
          ctx.globalAlpha = clamp((0.19 + 0.19 * power) * (a.alpha + b.alpha) * m.silk);
          ctx.lineWidth = Math.max(0.42, unit * (0.83 + power));
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.quadraticCurveTo(mid.x * w, mid.y * h, b.x, b.y);
          ctx.stroke();
          if (a.e > 0.04) {
            ctx.globalAlpha = clamp(a.e * m.glint * a.alpha * 0.54);
            ctx.beginPath();
            ctx.arc(a.x, a.y, Math.max(0.47, 1.65 * unit), 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      const path = traces.data;
      const p = (i) => project(view, path[i], path[i + 1], path[i + 2]);
      for (let i = traces.paths * (traces.samples + 1) - 1; i >= 0; i -= step) {
        const j = i * traceFloats, opacity = path[j + 3];
        if (opacity < 2e-3) continue;
        const a = p(j), b = p(j + 4), c = p(j + 8), d = p(j + 12);
        const energy = path[j + 7];
        const blur = m.aperture * Math.min(10, Math.max(0, Math.abs(d.depth - view.focus) - 0.12) * 6) * unit;
        const width = Math.max(0.55, 0.94 * unit + blur);
        const light = opacity * (0.63 + energy * 0.42) * step * unit / (width * m.density);
        ctx.beginPath();
        ctx.moveTo(
          (a.x * 0.512 + b.x * 0.384 + c.x * 0.096 + d.x * 8e-3) * w,
          (a.y * 0.512 + b.y * 0.384 + c.y * 0.096 + d.y * 8e-3) * h
        );
        ctx.bezierCurveTo(
          (b.x * 0.64 + c.x * 0.32 + d.x * 0.04) * w,
          (b.y * 0.64 + c.y * 0.32 + d.y * 0.04) * h,
          (c.x * 0.8 + d.x * 0.2) * w,
          (c.y * 0.8 + d.y * 0.2) * h,
          d.x * w,
          d.y * h
        );
        ctx.lineWidth = width;
        ctx.strokeStyle = base;
        ctx.globalAlpha = clamp(light * m.silk * 0.43 * path[j + 15]);
        ctx.stroke();
        ctx.strokeStyle = tint;
        ctx.beginPath();
        ctx.moveTo((0.44 * c.x + 0.56 * d.x) * w, (0.44 * c.y + 0.56 * d.y) * h);
        ctx.lineTo(d.x * w, d.y * h);
        ctx.lineWidth = width * 1.35;
        ctx.globalAlpha = clamp(light * energy * m.glint * 0.39);
        ctx.stroke();
        for (let pass = 0; pass < 2; pass++) {
          ctx.globalAlpha = clamp(light * energy * m.glint * (pass ? 0.78 : 0.09 * m.bloom));
          ctx.fillStyle = pass ? peak : tint;
          ctx.beginPath();
          ctx.arc(d.x * w, d.y * h, width + (pass ? 0.75 : 6) * unit, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    },
    dispose() {
    }
  };
}

// src/ripples.ts
var limits2 = {
  x: [-8, 8],
  y: [-8, 8],
  at: [0, Number.MAX_SAFE_INTEGER],
  radius: [0.04, 4],
  height: [0, 3],
  roughness: [0, 2],
  spin: [-12, 12],
  teeth: [8, 144],
  rate: [0.125, 8],
  skew: [-0.3, 0.3]
};
var RippleTrack = class {
  constructor(cues2 = [], period) {
    this.cues = Object.freeze([]);
    if (period !== void 0 && (!Number.isFinite(period) || period <= 0)) {
      throw new RangeError("Use a positive period in seconds");
    }
    this.period = period;
    for (const cue of cues2) this.add(cue);
  }
  get events() {
    return this.cues;
  }
  check(event) {
    const cue = {};
    for (const k of Object.keys(limits2)) {
      const n = event[k];
      if (n === void 0) continue;
      const [lo, hi] = limits2[k];
      if (!Number.isFinite(n) || n < lo || n > hi || k === "teeth" && !Number.isInteger(n)) {
        throw new RangeError("Ripple " + k + " must be between " + lo + " and " + hi);
      }
      cue[k] = n;
    }
    if (this.period !== void 0) {
      if (this.period * (cue.rate ?? 1) < 1.81) throw new RangeError("A ripple needs 1.81 pattern seconds at rate 1 to clear before repeating");
      cue.at = (cue.at ?? 0) % this.period;
    }
    return Object.freeze(cue);
  }
  /** Insert a cue in surface coordinates. Up to 32 cues fit in one track. */
  add(event) {
    if (this.cues.length >= 32) throw new RangeError("Use up to 32 ripple cues");
    const cue = this.check(event);
    this.cues = Object.freeze([...this.cues, cue]);
    return cue;
  }
  /** Record a tap in normalized canvas coordinates, with the origin at top left.
   * At capacity, the oldest insertion makes way for the new one.
   */
  tap(fx, u, v, style = {}) {
    if (![u, v].every(Number.isFinite)) throw new TypeError("Expected finite tap coordinates");
    const { canvas, material: m, time } = fx;
    const aspect = canvas.width / Math.max(1, canvas.height);
    const view = camera(m, aspect, viewTime(m.pattern, time, this));
    const p = unproject(view, clamp(u), clamp(v), 0);
    const cue = this.check({ ...style, x: clamp(p.x * m.scale, -8, 8), y: clamp(p.y * m.scale, -8, 8), at: time });
    this.cues = Object.freeze([...this.cues.slice(-31), cue]);
    return cue;
  }
  remove(index) {
    if (!Number.isInteger(index) || index < 0 || index >= this.cues.length) throw new RangeError("No ripple at this index");
    this.cues = Object.freeze(this.cues.filter((_, i) => i !== index));
  }
  clear() {
    this.cues = Object.freeze([]);
  }
};
function viewTime(pattern, time, track) {
  return pattern === "rain" && track?.period ? detailTime("undertow", time % track.period * 12 / track.period) : time;
}

// src/membrane.ts
var stepTime = 1 / 120;
var Membrane = class {
  constructor(density = 1, seed = 42) {
    this.accumulator = 0;
    this.moving = false;
    if (!Number.isFinite(density) || !Number.isFinite(seed)) throw new TypeError("Expected finite density and seed");
    const s = this.spacing = 0.115 / clamp(density, 0.4, 2);
    const columns = this.width = 2 * Math.ceil(3.35 / s) + 1;
    const rows = this.height = 2 * Math.ceil(3.5 / (s * Math.sqrt(0.75))) + 1;
    const n = this.count = columns * rows;
    this.x = new Float32Array(n);
    this.y = new Float32Array(n);
    this.displacement = new Float32Array(n);
    this.velocity = new Float32Array(n);
    this.random = new Float32Array(n);
    this.absorption = new Float32Array(n);
    const rand = randomSource(seed);
    const edges = [], faces = [];
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < columns; i++) {
        const k = j * columns + i;
        const a = s * (i - (columns - 1) / 2 + (j & 1 ? 0.25 : -0.25));
        const b = s * (j - (rows - 1) / 2) * Math.sqrt(0.75);
        this.x[k] = a + 0.026 * Math.sin(3.9 * b + a) + 0.14 * s * (rand() - 0.5);
        this.y[k] = b + 0.022 * Math.sin(5.1 * a - b) + 0.14 * s * (rand() - 0.5);
        this.random[k] = rand();
        const border = Math.min(i, j, columns - i - 1, rows - j - 1);
        this.absorption[k] = 16 * smooth(6, 0, border);
        if (i + 1 < columns) edges.push(k, k + 1);
        if (j + 1 === rows) continue;
        const below = k + columns;
        edges.push(k, below);
        if (i + 1 === columns) continue;
        if (j & 1) {
          edges.push(k, below + 1);
          faces.push(k, k + 1, below + 1, k, below + 1, below);
        } else {
          edges.push(k + 1, below);
          faces.push(k, k + 1, below, k + 1, below + 1, below);
        }
      }
    }
    this.edges = new Uint32Array(edges);
    this.faces = new Uint32Array(faces);
  }
  get active() {
    return this.moving;
  }
  disturb(x, y, strength = 1, radius = 0.17) {
    if (![x, y, strength, radius].every(Number.isFinite) || radius <= 0) {
      throw new RangeError("Expected finite coordinates and a positive radius");
    }
    const r = Math.max(this.spacing * 0.55, radius);
    const force = clamp(strength, -4, 4) * 8;
    for (let i = 0; i < this.count; i++) {
      const dx = this.x[i] - x, dy = this.y[i] - y;
      const d = (dx * dx + dy * dy) / (r * r);
      if (d < 6) this.velocity[i] = clamp(this.velocity[i] + force * Math.exp(-d), -24, 24);
    }
    this.moving = true;
  }
  reset() {
    this.velocity.fill(0);
    this.displacement.fill(0);
    this.accumulator = 0;
    this.moving = false;
  }
  /** Advance in seconds. Damping and propagation are measured per second. */
  advance(dt, damping = 3, propagation = 1.7) {
    if (!Number.isFinite(dt) || dt < 0 || dt > 60 || !Number.isFinite(damping) || !Number.isFinite(propagation)) {
      throw new RangeError("Use finite parameters and advance 0 to 60 seconds at a time");
    }
    if (!this.moving) return;
    const gain = 2 / 3 * (clamp(propagation, 0.05, 4) / this.spacing) ** 2;
    const drag = clamp(damping, 0.1, 16);
    const z = this.displacement, v = this.velocity, w = this.width, h = this.height;
    this.accumulator += dt;
    while (this.accumulator + 1e-10 >= stepTime) {
      this.accumulator -= stepTime;
      for (let j = 1; j < h - 1; j++) {
        const end = (j + 1) * w - 1;
        const d = j & 1 ? 1 : -1;
        for (let k = j * w + 1; k < end; k++) {
          const lap = z[k - 1] + z[k + 1] + z[k - w] + z[k + w] + z[k - w + d] + z[k + w + d] - 6 * z[k];
          v[k] += stepTime * (gain * lap - 46 * z[k] - (drag + this.absorption[k]) * v[k]);
        }
      }
      let peak = 0;
      for (let i = w + 1; i < this.count - w - 1; i++) {
        if (i % w === 0 || i % w === w - 1) continue;
        z[i] = clamp(z[i] + stepTime * v[i], -1.8, 1.8);
        peak = Math.max(peak, Math.abs(z[i]) + 0.05 * Math.abs(v[i]));
      }
      if (peak < 1e-4) {
        this.reset();
        break;
      }
    }
  }
};

// src/scene.ts
function mixColor(a, b, t) {
  const x = rgb(a), y = rgb(b);
  return "#" + x.map((v, i) => Math.round(lerp(v, y[i], t) * 255).toString(16).padStart(2, "0")).join("");
}
function mixMaterial(a, b, t) {
  const out = { ...b };
  const keys = Object.keys(b);
  for (const k of keys) {
    if (k === "pattern" || k === "palette" || k === "background" || k === "density" || k === "seed") continue;
    out[k] = lerp(a[k], b[k], t);
  }
  const p = colors(a.palette), q = colors(b.palette);
  out.palette = [mixColor(p[0], q[0], t), mixColor(p[1], q[1], t), mixColor(p[2], q[2], t)];
  if (a.background && b.background) out.background = mixColor(a.background, b.background, t);
  return out;
}
function slot(m, n, start, now, index) {
  if (index < 0 || index >= n) return -1;
  const phase = (time) => m.pattern === "swell" ? (time * 0.77 + 0.585) / 1.17 : m.pattern === "burst" ? (time + 0.1) / 1.12 : 0;
  return (index + Math.floor(phase(now)) - Math.floor(phase(start))) % n;
}
function mixTraces(out, tween, m, now, amount) {
  const a = tween.source, b = tween.target;
  const paths = Math.max(a.paths, b.paths);
  out.allocate(paths, b.samples);
  for (let path = 0; path < paths; path++) {
    const p = slot(tween.from, a.paths, tween.start, now, path - Math.floor((paths - a.paths) / 2));
    const q = slot(m, b.paths, tween.start, now, path - Math.floor((paths - b.paths) / 2));
    for (let i = 0; i <= out.samples; i++) {
      const r = (path * (out.samples + 1) + i) * traceFloats;
      const j = (p * (a.samples + 1) + i) * traceFloats;
      const k = (q * (b.samples + 1) + i) * traceFloats;
      const u = p < 0 ? 0 : a.data[j + 3] * (1 - amount);
      const v = q < 0 ? 0 : b.data[k + 3] * amount;
      const t = v / Math.max(1e-6, u + v);
      for (let c = 0; c < traceFloats; c++) {
        out.data[r + c] = p < 0 ? b.data[k + c] : q < 0 ? a.data[j + c] : lerp(a.data[j + c], b.data[k + c], t);
      }
      out.data[r + 3] = u + v;
    }
  }
}
var Scene = class {
  constructor(options = {}) {
    this.traces = new Traces();
    this.time = 0;
    const { field, trace, paths = 1, ripples } = options;
    if (!Number.isInteger(paths) || paths < 1 || paths > 32) throw new RangeError("Use 1 to 32 paths");
    this.geometry = { field, trace, paths, ripples };
    this.goal = this.material = resolveMaterial(ripples && !options.preset && !options.pattern ? { ...options, preset: "rain", speed: options.speed ?? 1 } : options);
    this.mesh = new Membrane(this.material.density, this.material.seed);
    this.data = storage(this.mesh);
  }
  set(options, seconds = 0) {
    if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError("Use a non-negative duration in seconds");
    const from = this.material;
    const to = this.goal = resolveMaterial(options, from);
    if (to.density !== from.density || to.seed !== from.seed) {
      this.mesh = new Membrane(to.density, to.seed);
      this.data = storage(this.mesh);
    }
    if (seconds > 0) {
      this.tween = {
        from,
        duration: seconds,
        age: 0,
        start: this.time,
        source: new Traces(),
        target: new Traces(),
        field: storage(this.mesh)
      };
      this.material = mixMaterial(from, to, 0);
    } else {
      this.tween = void 0;
      this.material = to;
    }
  }
  get transitioning() {
    return !!this.tween;
  }
  seek(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError("Use a non-negative time in seconds");
    this.mesh.reset();
    this.tween = void 0;
    this.material = this.goal;
    this.time = seconds;
  }
  advance(dt) {
    this.mesh.advance(dt, this.material.damping, this.material.propagation);
    const tween = this.tween;
    if (tween) {
      const primitive = (t) => t * t * t * (1 - 0.5 * t);
      const span = Math.min(dt, tween.duration - tween.age);
      const start = tween.age / tween.duration;
      const end = (tween.age + span) / tween.duration;
      const weight = tween.duration * (primitive(end) - primitive(start));
      this.time += tween.from.speed * (span - weight) + this.goal.speed * (dt - span + weight);
      tween.age += dt;
      if (tween.age >= tween.duration - 1e-9) {
        this.material = this.goal;
        this.tween = void 0;
      } else {
        this.material = mixMaterial(tween.from, this.goal, smooth(0, tween.duration, tween.age));
      }
    } else this.time += dt * this.material.speed;
  }
  disturb(aspect, u, v, strength, radius) {
    const view = camera(this.material, aspect, viewTime(this.material.pattern, this.time, this.geometry.ripples));
    const p = unproject(view, clamp(u), clamp(v), this.material.target);
    this.mesh.disturb(clamp(p.x, -3, 3), clamp(p.y, -3, 3), strength, radius);
  }
  draw(renderer, aspect, quality) {
    const m = this.material, tw = this.tween;
    const { trace, paths, field, ripples } = this.geometry;
    const clock = viewTime(m.pattern, this.time, ripples);
    const phase = detailTime(m.pattern, clock);
    const active = !!tw && tw.from.pattern !== m.pattern && !trace;
    const current = currentModel(m, this.time, active, ripples);
    evaluate(this.mesh, this.data, m, this.time, phase, current, field);
    if (tw && tw.from.pattern !== m.pattern) {
      const from = { ...m, pattern: tw.from.pattern };
      const t = smooth(0, tw.duration, tw.age);
      const before = currentModel(from, this.time, active, ripples);
      const startPhase = detailTime(from.pattern, viewTime(from.pattern, this.time, ripples));
      evaluate(this.mesh, tw.field, from, this.time, startPhase, before, field);
      for (let i = 0; i < this.data.length; i++) this.data[i] = lerp(tw.field[i], this.data[i], t);
      if (!trace) {
        tw.source.update(from, this.mesh, this.time, before);
        tw.target.update(m, this.mesh, this.time, current);
        mixTraces(this.traces, tw, m, this.time, t);
      }
    }
    if (!active) this.traces.update(m, this.mesh, this.time, current, trace, paths);
    renderer.draw(this.mesh, this.data, this.traces, camera(m, aspect, clock), m, phase, quality);
  }
};

// src/outline.ts
function svgPoints(source) {
  let path;
  if (typeof source === "string") {
    if (typeof document === "undefined") throw new Error("SVG sampling needs a DOM. Pass an array of points in Node.");
    path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", source);
  } else {
    path = source;
  }
  const length = path.getTotalLength();
  if (!(length > 0)) throw new RangeError("Expected a path with nonzero length");
  return Array.from({ length: 1025 }, (_, i) => {
    const p = path.getPointAtLength(length * i / 1024);
    return [p.x, p.y];
  });
}
function outline(source, options = {}) {
  const {
    size = 1.32,
    width = 0.13,
    curl = 0.18,
    progress = false,
    flutter = 0.62,
    closed = false
  } = options;
  if (![size, width, curl, flutter].every(Number.isFinite) || size <= 0 || width < 0) {
    throw new RangeError("Use a positive size, non-negative width and finite outline parameters");
  }
  const points = Array.isArray(source) ? source.slice() : svgPoints(source);
  if (points.length < 2) throw new RangeError("An outline needs two or more distinct points");
  if (closed) points.push(points[0]);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, length = 0;
  const distances = new Float64Array(points.length);
  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i];
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new TypeError("Expected finite outline coordinates");
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
    if (i) length += Math.hypot(x - points[i - 1][0], y - points[i - 1][1]);
    distances[i] = length;
  }
  if (!Number.isFinite(length) || length === 0) throw new RangeError("Expected a path with nonzero length");
  const scale = size / Math.max(maxX - minX, maxY - minY);
  const n = 1024;
  const X = new Float32Array(n + 1), Y = new Float32Array(n + 1);
  for (let i = 0, k = 1; i <= n; i++) {
    const d = i / n * length;
    while (k < points.length - 1 && distances[k] < d) k++;
    const u = (d - distances[k - 1]) / (distances[k] - distances[k - 1] || 1);
    X[i] = scale * (lerp(points[k - 1][0], points[k][0], u) - (minX + maxX) * 0.5);
    Y[i] = scale * ((minY + maxY) * 0.5 - lerp(points[k - 1][1], points[k][1], u));
  }
  const loop = closed || Math.hypot(X[n] - X[0], Y[n] - Y[0]) < size * 1e-4;
  return (f, u, t, value) => {
    const sample2 = loop && u === 1 ? 0 : n * u;
    const i = Math.min(n - 1, Math.floor(sample2));
    const x = lerp(X[i], X[i + 1], sample2 - i), y = lerp(Y[i], Y[i + 1], sample2 - i);
    const left = loop ? (i + n - 3) % n : Math.max(0, i - 3);
    const right = loop ? (i + 4) % n : Math.min(n, i + 4);
    let tx = X[right] - X[left], ty = Y[right] - Y[left];
    const l = Math.hypot(tx, ty) || 1;
    tx /= l;
    ty /= l;
    const a = TAU * u;
    const motion = Math.sin(5 * a - 3 * t) + 0.46 * Math.cos(11 * a + 1.7 * t);
    const r = width * (0.86 + flutter * 0.32 * motion);
    const bend = curl * (1 + flutter * 0.46 * Math.sin(3 * a + t * 2));
    const pulse2 = (0.5 + 0.5 * Math.cos(a - 2.9 * t)) ** 4;
    const dx = -ty * r, dy = tx * r;
    point3(f.root, x - tx * bend - dx, y - ty * bend - dy, 0.032);
    point3(f.knee, x - tx * bend * 0.82 - dx * 0.6, y - ty * bend * 0.82 - dy * 0.6, 0.12);
    point3(f.neck, x - tx * bend * 0.34 + dx * 0.88, y - ty * bend * 0.34 + dy * 0.88, 0.22);
    point3(f.tip, x + dx * 0.1 * flutter * motion, y + dy * 0.1 * flutter * motion, 0.19 + 0.045 * flutter * motion);
    const lead = progress ? Math.exp(-((value - u) ** 2) * 1200) : pulse2;
    f.intensity = 0.42 + 1.35 * lead;
    f.opacity = progress ? clamp(value * 120) * smooth(value + 5e-3, value - 8e-3, u) : 0.64 + 0.36 * pulse2;
    f.spread = 0.36 + flutter * 0.29;
  };
}

// src/morph.ts
var controls = ["root", "knee", "neck", "tip"];
function morph(from, to, amount = (_u, _t, value) => value) {
  if (typeof from !== "function" || typeof to !== "function") throw new TypeError("Expected two traces");
  if (typeof amount !== "function" && !Number.isFinite(amount)) throw new TypeError("Expected a finite morph amount or function");
  const b = {
    root: [0, 0, 0],
    knee: [0, 0, 0],
    neck: [0, 0, 0],
    tip: [0, 0, 0],
    intensity: 1,
    opacity: 1,
    spread: 1
  };
  return (a, u, time, value, index) => {
    const t = clamp(typeof amount === "number" ? amount : amount(u, time, value, index));
    if (t <= 0) return from(a, u, time, value, index);
    if (t >= 1) return to(a, u, time, value, index);
    from(a, u, time, value, index);
    for (const key of controls) b[key].fill(0);
    b.intensity = b.opacity = b.spread = b.shaft = 1;
    to(b, u, time, value, index);
    for (const key of controls) {
      for (let i = 0; i < 3; i++) a[key][i] = lerp(a[key][i], b[key][i], t);
    }
    a.intensity = lerp(a.intensity, b.intensity, t);
    a.opacity = lerp(a.opacity, b.opacity, t);
    a.spread = lerp(a.spread, b.spread, t);
    a.shaft = lerp(a.shaft ?? 1, b.shaft ?? 1, t);
  };
}

// src/runtime.ts
function positive(n, label) {
  if (!Number.isFinite(n) || n <= 0) throw new RangeError("Expected a positive " + label);
  return n;
}
function createFibril(canvas, options = {}) {
  if (!canvas || typeof canvas.getContext !== "function") throw new TypeError("Pass an HTML canvas");
  const doc = canvas.ownerDocument;
  const win = doc.defaultView;
  if (!win) throw new Error("A browser window is required");
  const host = win;
  const scene = new Scene(options);
  scene.seek(options.time ?? 0);
  const requested = options.renderer ?? "auto";
  const budget = options.quality ?? "auto";
  if (!["webgl2", "canvas2d", "auto"].includes(requested)) throw new TypeError("Unknown renderer");
  if (!["auto", "draft", "balanced", "high", "ultra"].includes(budget)) throw new TypeError("Unknown quality");
  if (options.pixelRatio !== void 0) positive(options.pixelRatio, "pixelRatio");
  const maxPixels = positive(options.maxPixels ?? 28e5, "maxPixels");
  const gl = requested === "canvas2d" ? null : canvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    depth: false,
    stencil: false,
    antialias: false,
    preserveDrawingBuffer: false,
    powerPreference: "default"
  });
  if (requested === "webgl2" && !gl) throw new Error("WebGL 2 is unavailable on this canvas");
  const ctx = gl ? null : canvas.getContext("2d");
  if (!ctx && !gl) throw new Error("This canvas has no compatible rendering context");
  let renderer = gl ? gpu(gl) : canvasRenderer(ctx);
  const kind = gl ? "webgl2" : "canvas2d";
  const media = host.matchMedia("(prefers-reduced-motion: reduce)");
  const system = options.reducedMotion !== "ignore";
  const input = options.interactive === true ? canvas : options.interactive || null;
  const autoSize = options.resize !== false;
  let reduced = system && media.matches;
  let allowMotion = false;
  let wanted = options.autoplay !== false;
  let intersecting = true, lost = false, destroyed = false;
  let frame, lastTime;
  let active = budget === "auto" ? gl ? "balanced" : "draft" : budget;
  let slow = 0, fast = 0;
  function live() {
    return wanted && (!reduced || allowMotion) && !destroyed;
  }
  function visible() {
    return live() && !lost && intersecting && !doc.hidden;
  }
  function assertLive() {
    if (destroyed) throw new Error("Fibril has been destroyed");
  }
  function aspect() {
    return canvas.width / Math.max(1, canvas.height);
  }
  function paint() {
    if (!lost && !destroyed && canvas.width && canvas.height) scene.draw(renderer, aspect(), active);
  }
  function resize(width, height) {
    assertLive();
    if (width === void 0 && height === void 0) {
      const cw = canvas.clientWidth, ch = canvas.clientHeight;
      if (!cw || !ch) return;
      const ratio = Math.min(
        options.pixelRatio ?? Math.min(1.75, host.devicePixelRatio || 1),
        Math.sqrt(maxPixels / (cw * ch))
      );
      width = Math.max(1, Math.round(cw * ratio));
      height = Math.max(1, Math.round(ch * ratio));
      if (width !== canvas.width || height !== canvas.height) {
        canvas.width = width;
        canvas.height = height;
        if (!canvas.style.width && canvas.clientWidth === width && cw !== width) canvas.style.width = cw + "px";
        if (!canvas.style.height && canvas.clientHeight === height && ch !== height) canvas.style.height = ch + "px";
      }
    } else {
      const w = Math.max(1, Math.round(positive(width, "width")));
      const h = Math.max(1, Math.round(positive(height, "height")));
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
    }
    paint();
  }
  function schedule() {
    if (frame === void 0 && visible()) frame = host.requestAnimationFrame(tick);
  }
  function unschedule() {
    if (frame !== void 0) host.cancelAnimationFrame(frame);
    frame = lastTime = void 0;
  }
  function sync() {
    if (visible()) schedule();
    else unschedule();
  }
  function tick(now) {
    frame = void 0;
    if (!visible()) return;
    const delta = lastTime === void 0 ? 0 : Math.max(0, (now - lastTime) / 1e3);
    lastTime = now;
    if (budget === "auto" && gl && delta > 0) {
      slow = delta > 0.027 ? slow + 1 : Math.max(0, slow - 1);
      fast = delta < 0.02 ? fast + 1 : Math.max(0, fast - 4);
      if (slow > 12) {
        active = "draft";
        slow = fast = 0;
      }
      if (fast > 150 && active === "draft") {
        active = "balanced";
        slow = fast = 0;
      }
    }
    scene.advance(Math.min(0.065, delta));
    paint();
    if (scene.material.speed || scene.mesh.active || scene.transitioning) schedule();
    else lastTime = void 0;
  }
  function motionChange() {
    reduced = system && media.matches;
    allowMotion = false;
    sync();
  }
  function onLoss(event) {
    event.preventDefault();
    lost = true;
    unschedule();
  }
  function onRestore() {
    if (gl && lost && !destroyed) {
      renderer = gpu(gl);
      lost = false;
      paint();
      schedule();
    }
  }
  let lastX = 0, lastY = 0, lastPointer = -Infinity;
  function interact(e) {
    if (!live() || !input || !e.isPrimary) return;
    const down = e.type === "pointerdown";
    const dt = e.timeStamp - lastPointer;
    if (!down && dt < 16) return;
    const box2 = input.getBoundingClientRect();
    if (!box2.width || !box2.height) return;
    const x = (e.clientX - box2.left) / box2.width, y = (e.clientY - box2.top) / box2.height;
    const distance = Math.hypot(x - lastX, y - lastY);
    if (!down && distance < 3e-3) return;
    lastPointer = e.timeStamp;
    lastX = x;
    lastY = y;
    const strength = down ? 1.15 : Math.min(0.23, distance * 4) * (e.buttons ? 1.45 : 0.75);
    scene.disturb(aspect(), x, y, strength, down ? 0.22 : 0.155);
    schedule();
  }
  const intersection = "IntersectionObserver" in host ? new IntersectionObserver((entries) => {
    intersecting = entries[entries.length - 1].isIntersecting;
    sync();
  }) : void 0;
  const onResize = () => {
    if (!destroyed) resize();
  };
  const observer = autoSize && "ResizeObserver" in host ? new ResizeObserver(onResize) : void 0;
  if (autoSize) resize();
  else paint();
  doc.addEventListener("visibilitychange", sync);
  if (system) media.addEventListener("change", motionChange);
  if (autoSize) host.addEventListener("resize", onResize);
  canvas.addEventListener("webglcontextlost", onLoss);
  canvas.addEventListener("webglcontextrestored", onRestore);
  input?.addEventListener("pointerdown", interact, { passive: true });
  input?.addEventListener("pointermove", interact, { passive: true });
  observer?.observe(canvas);
  intersection?.observe(canvas);
  schedule();
  function change(patch, seconds) {
    assertLive();
    scene.set(patch, reduced && !allowMotion ? 0 : seconds);
    if (!visible()) paint();
    schedule();
  }
  return {
    canvas,
    renderer: kind,
    get material() {
      const m = scene.material;
      return { ...m, palette: typeof m.palette === "string" ? m.palette : [...m.palette] };
    },
    get time() {
      return scene.time;
    },
    get playing() {
      return live();
    },
    get reducedMotion() {
      return reduced;
    },
    get transitioning() {
      return scene.transitioning;
    },
    get quality() {
      return active;
    },
    set(patch) {
      change(patch, 0);
    },
    transition(patch, seconds = 0.65) {
      change(patch, seconds);
    },
    disturb(u = 0.5, v = 0.5, strength = 1, radius = 0.19) {
      assertLive();
      scene.disturb(aspect(), u, v, strength, radius);
      schedule();
    },
    play() {
      assertLive();
      allowMotion = true;
      wanted = true;
      schedule();
    },
    pause() {
      wanted = false;
      unschedule();
    },
    seek(seconds) {
      assertLive();
      scene.seek(seconds);
      paint();
    },
    advance(seconds) {
      assertLive();
      scene.advance(seconds);
      paint();
    },
    render() {
      assertLive();
      paint();
    },
    resize,
    snapshot(type = "image/png", quality = 0.95) {
      return new Promise((resolve, reject) => {
        assertLive();
        if (lost || !canvas.width || !canvas.height) throw new Error("No frame available");
        paint();
        canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Image encoding failed")), type, quality);
      });
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      unschedule();
      observer?.disconnect();
      intersection?.disconnect();
      doc.removeEventListener("visibilitychange", sync);
      media.removeEventListener("change", motionChange);
      host.removeEventListener("resize", onResize);
      canvas.removeEventListener("webglcontextlost", onLoss);
      canvas.removeEventListener("webglcontextrestored", onRestore);
      input?.removeEventListener("pointerdown", interact);
      input?.removeEventListener("pointermove", interact);
      if (!lost) renderer.dispose();
    }
  };
}

// src/mp4.ts
var byte = (...values) => Uint8Array.from(values);
var word = (n) => byte(n >> 8, n);
var uint = (...values) => byte(...values.flatMap((n) => [n >>> 24, n >>> 16, n >>> 8, n]));
var fourcc = (s) => byte(...Array.from(s, (c) => c.charCodeAt(0)));
function join(...parts) {
  const result = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let cursor = 0;
  for (const part of parts) {
    result.set(part, cursor);
    cursor += part.length;
  }
  return result;
}
function box(name, ...data) {
  return join(uint(8 + data.reduce((n, p) => n + p.length, 0)), fourcc(name), ...data);
}
var atom = (name, ...data) => box(name, uint(0), ...data);
function movie(width, height, fps, avcc, frames) {
  const count = frames.length;
  const scale = fps * 1e3;
  const duration = count * 1e3;
  const ftyp = box("ftyp", fourcc("isom"), uint(512), fourcc("isomiso2avc1mp41"));
  const identity = uint(65536, 0, 0, 0, 65536, 0, 0, 0, 1073741824);
  const mvhd = atom(
    "mvhd",
    uint(0, 0, scale, duration, 65536),
    word(256),
    new Uint8Array(10),
    identity,
    new Uint8Array(24),
    uint(2)
  );
  const tkhd = box("tkhd", uint(7, 0, 0, 1, 0, duration), new Uint8Array(16), identity, uint(width * 65536, height * 65536));
  const mdhd = atom("mdhd", uint(0, 0, scale, duration), word(21956), word(0));
  const hdlr = atom("hdlr", uint(0), fourcc("vide"), new Uint8Array(12), fourcc("Fibril"), byte(0));
  const vmhd = box("vmhd", uint(1, 0, 0));
  const dinf = box("dinf", atom("dref", uint(1), box("url ", uint(1))));
  const avc1 = box(
    "avc1",
    new Uint8Array(6),
    word(1),
    new Uint8Array(16),
    word(width),
    word(height),
    uint(72 * 65536, 72 * 65536, 0),
    word(1),
    byte(6),
    fourcc("Fibril"),
    new Uint8Array(25),
    word(24),
    word(65535),
    box("avcC", avcc)
  );
  const stsd = atom("stsd", uint(1), avc1);
  const stts = atom("stts", uint(1, count, 1e3));
  const stsc = atom("stsc", uint(1, 1, count, 1));
  const sizes = new Uint8Array(count * 4);
  const table = new DataView(sizes.buffer);
  const keys = [];
  let size = 0;
  frames.forEach((f, i) => {
    if (Math.abs(f.time - Math.round(i * 1e6 / fps)) > 1) throw new Error("This encoder does not return frames in presentation order");
    if (f.key) keys.push(i + 1);
    table.setUint32(i * 4, f.bytes.length);
    size += f.bytes.length;
  });
  if (!size || keys[0] !== 1 || size > 4294967295 - 8) throw new Error("Invalid or oversized video track");
  const stsz = atom("stsz", uint(0, count), sizes);
  const stss = atom("stss", uint(keys.length, ...keys));
  function index(offset) {
    const stco = atom("stco", uint(1, offset));
    const stbl = box("stbl", stsd, stts, stss, stsc, stsz, stco);
    const minf = box("minf", vmhd, dinf, stbl);
    const mdia = box("mdia", mdhd, hdlr, minf);
    return box("moov", mvhd, box("trak", tkhd, mdia));
  }
  const moov = index(ftyp.length + index(0).length + 8);
  return new Blob([ftyp, moov, uint(8 + size), fourcc("mdat"), ...frames.map((f) => f.bytes)], { type: "video/mp4" });
}

// src/video.ts
function copyBuffer(data) {
  const view = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data);
  return new Uint8Array(view);
}
async function renderClip(options = {}, clip = {}) {
  const { width = 1920, height = 1080, seconds = 4, fps = 60, onProgress, update, signal: signal2 } = clip;
  if (![width, height].every((n) => Number.isInteger(n) && n > 0 && n <= 8192 && n % 2 === 0)) {
    throw new RangeError("Use even dimensions from 2 to 8192 pixels");
  }
  const count = Math.round(seconds * fps);
  if (!Number.isInteger(fps) || fps < 1 || fps > 120 || !Number.isFinite(count) || count < 1 || count > 36e3) {
    throw new RangeError("Use an integer frame rate from 1 to 120 and 1 to 36000 frames");
  }
  const bitrate = clip.bitrate ?? Math.round(Math.max(2e6, Math.min(16e7, width * height * fps * 0.27)));
  if (!Number.isFinite(bitrate) || bitrate < 1) throw new RangeError("Use a positive bitrate");
  signal2?.throwIfAborted();
  if (typeof document === "undefined" || typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") {
    throw new Error("MP4 export needs WebCodecs in a secure browser context");
  }
  const config = {
    codec: width * height > 21e5 || fps > 60 || Math.max(width, height) > 2048 ? "avc1.640034" : "avc1.64002A",
    width,
    height,
    bitrate,
    framerate: fps,
    latencyMode: "realtime",
    hardwareAcceleration: "prefer-software",
    avc: { format: "avc" }
  };
  if (!(await VideoEncoder.isConfigSupported(config)).supported) {
    config.hardwareAcceleration = "no-preference";
    if (!(await VideoEncoder.isConfigSupported(config)).supported) throw new Error("This browser cannot encode the chosen H.264 size and frame rate");
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const fx = createFibril(canvas, {
    ...options,
    quality: options.quality ?? "high",
    autoplay: false,
    resize: false,
    interactive: false,
    reducedMotion: "ignore"
  });
  const frames = [];
  let avcc;
  let fault;
  let encoder;
  try {
    encoder = new VideoEncoder({
      output(packet, meta) {
        const info = meta?.decoderConfig?.description;
        if (info) avcc = copyBuffer(info);
        const bytes = new Uint8Array(packet.byteLength);
        packet.copyTo(bytes);
        frames.push({ time: packet.timestamp, key: packet.type === "key", bytes });
      },
      error(error) {
        fault = error;
      }
    });
    encoder.configure(config);
    const stamp = (i) => Math.round(i * 1e6 / fps);
    for (let i = 0; i < count; i++) {
      signal2?.throwIfAborted();
      if (fault) throw fault;
      if (i) fx.advance(1 / fps);
      if (update) {
        update(fx, i / fps, i);
        fx.render();
      }
      const frame = new VideoFrame(canvas, { timestamp: stamp(i), duration: stamp(i + 1) - stamp(i), alpha: "discard" });
      try {
        encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
      } finally {
        frame.close();
      }
      if (encoder.encodeQueueSize >= 6) await encoder.flush();
      if (i % 8 === 7) {
        onProgress?.((i + 1) / (count + 1));
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
    await encoder.flush();
    signal2?.throwIfAborted();
    if (fault) throw fault;
    if (frames.length !== count || !avcc) throw new Error("Incomplete H.264 stream");
    const result = movie(width, height, fps, avcc, frames);
    onProgress?.(1);
    return result;
  } finally {
    if (encoder && encoder.state !== "closed") encoder.close();
    fx.destroy();
    if (fx.renderer === "webgl2") canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
    canvas.width = canvas.height = 1;
  }
}
export {
  Membrane,
  RippleTrack,
  camera,
  createFibril,
  defaults,
  morph,
  outline,
  palettes,
  point3 as point,
  presets,
  project,
  renderClip,
  resolveMaterial,
  sculptures,
  unproject
};
