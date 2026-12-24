import { surgeControls } from './surge-settings';

// Original Surge lens positions and Cobalt look, with VideoNodes control names.
const cameras = {
  crest: { eye: [-1.1, 1.35, 10.7], target: [.7, 1.3, .3], focus: [2.2, 1.25, 2.4], drift: [.16, .06, .10], fov: 34, aperture: 1 },
  drift: { eye: [-2.2, .9, 5.6], target: [-.6, 3, .4], focus: [-1.2, 2.3, 1.6], drift: [.10, .08, .06], fov: 38, aperture: 1.6 },
  macro: { eye: [-3.4, .55, 5.2], target: [.6, -.1, .8], focus: [-1.3, .2, 2.8], drift: [.08, .04, .06], fov: 30, aperture: .5 },
  overhead: { eye: [1.2, 11, 4.6], target: [1.9, .6, -.8], focus: [2, 2.6, .2], drift: [.16, .06, .16], fov: 30, aperture: .8 },
  wide: { eye: [10.6, 1.1, 6.4], target: [-1, 1.9, -1.2], focus: [5.2, 2, 2.2], drift: [.16, .08, .12], fov: 32, aperture: 1 },
};
const defaults = Object.fromEntries(surgeControls.map(({ key, initial }) => [key, initial]));
const radians = Math.PI / 180;
const upAxis = [0, 1, 0];
const near = .2;
const far = 60;
const scale = (v, s) => v.map(x => x * s);
const add = (a, b) => a.map((x, i) => x + b[i]);
const sub = (a, b) => a.map((x, i) => x - b[i]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const normalize = (v) => scale(v, 1 / Math.max(1e-6, Math.hypot(...v)));
const yawVector = ([x, y, z], a) => [x * Math.cos(a) + z * Math.sin(a), y, z * Math.cos(a) - x * Math.sin(a)];
const linear = (c) => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
const rgb = (hex) => [1, 3, 5].map(i => linear(Number.parseInt(hex.slice(i, i + 2), 16) / 255));

function tint(s, key, reference) {
  const base = rgb(defaults[key]);
  return rgb(s[key]).map((x, index) => Math.min(5, reference[index] * x / base[index]));
}

export function surgeLights(settings) {
  const yaw = (settings.direction - defaults.direction) * radians;
  return {
    key: yawVector([-.6211, .6612, .4208], yaw),
    rim: yawVector([.4504, .6006, -.6606], yaw),
  };
}

export function writeSurgeCamera(c, d, s, width, height, time, lights) {
  const camera = cameras[s.camera];
  const offset = camera.drift.map((amount, i) => amount * Math.sin(time * [.31, .23, .19][i] + [0, Math.PI / 2, 1.1][i]));
  const target = add(camera.target, scale(offset, .35));
  const centerEye = add(add(camera.target, yawVector(sub(camera.eye, camera.target), s.yaw * radians)), offset);
  const forward = normalize(sub(target, centerEye));
  const referenceRight = normalize(cross(forward, upAxis));
  const referenceUp = cross(referenceRight, forward);
  const r = s.roll * radians;
  const right = add(scale(referenceRight, Math.cos(r)), scale(referenceUp, Math.sin(r)));
  const up = cross(right, forward);
  const aspect = width / height;
  const portrait = 1 + .26 * (1 - Math.min(1, Math.max(.45, aspect)));
  const tan = Math.tan(camera.fov * portrait * radians / 2) / s.size;
  const halfHeight = Math.hypot(...sub(target, centerEye)) * tan;
  const pan = add(scale(right, s.panX / 100 * halfHeight * aspect), scale(up, s.panY / 100 * halfHeight));
  const eye = add(centerEye, pan);
  const f = 1 / tan;
  const nf = 1 / (near - far);
  c.set([right[0], up[0], -forward[0], 0, right[1], up[1], -forward[1], 0,
    right[2], up[2], -forward[2], 0, -dot(right, eye), -dot(up, eye), dot(forward, eye), 1], 0);
  c[16] = f / aspect; c[21] = f; c[26] = far * nf; c[27] = -1; c[30] = far * near * nf;
  c[32] = aspect / f; c[37] = 1 / f; c[43] = 1 / (far * near * nf); c[46] = -1; c[47] = 1 / near;
  c.set([...eye, time, ...right, tan, ...up, aspect, ...forward, near, ...lights.key, 0, width, height, 1 / width, 1 / height], 48);
  c.set([...tint(s, 'background', [.05, .13, .52]), .025, ...tint(s, 'background', [.004, .011, .07]), far], 72);
  c.set([...tint(s, 'body', [.028, .082, .72]), 0, ...tint(s, 'body', [.30, .48, .94]), 0,
    ...tint(s, 'shade', [.044, .022, .36]), 0, ...tint(s, 'rim', [.42, .72, 1]), 0], 80);

  const strength = s.focus / defaults.focus;
  const focus = Math.max(dot(sub(camera.focus, eye), forward), 1);
  d.set([focus, .14 * strength * camera.aperture * height / (2 * tan), Math.max(14 * height / 900, 1),
    strength > 0 ? 1 : 0, width, height, 1 / width, 1 / height]);
  return { eye, ray: (x, y) => normalize(add(forward, add(scale(right, x * tan * aspect), scale(up, y * tan)))) };
}

export function writeSurgeLook(data, s, dt, count, lightResolution, lights) {
  const baseCount = 2097152;
  const ratio = lightResolution / 128;
  const density = Math.min(30, baseCount / count) * ratio ** 2;
  const shadow = s.shadow / defaults.shadow;
  const brightness = s.light / defaults.light;
  // At lower counts, larger grains keep the volume from becoming transparent.
  const coverage = Math.min(3.2, Math.sqrt(baseCount / count));
  data.set([2.2 * brightness, 1.8 * brightness, .4 * brightness, .1 * brightness,
    .05 * density * shadow, .04 * density * shadow, .03 * density * shadow, .06 * density * ratio * shadow,
    1.2 * s.grain * coverage, 4, .5 * dt * s.streak / defaults.streak, .5 * s.glints / defaults.glints,
    1.25, 1, .72, .35, 1, .97, .93, .15,
    ...tint(s, 'rim', [.82, .9, 1]), .5, 1, .62, .42, 3 * shadow,
    .45, .65, .12, .20, ...lights.key, 0, ...lights.rim, 0]);
}

export function surgeSimulationSettings(s) {
  return { amplitude: s.amplitude / defaults.amplitude, curl: s.curl / defaults.curl, spray: s.spray / defaults.spray,
    timeScale: s.speed / defaults.speed };
}
