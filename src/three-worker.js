// Draws the blocks of the AI Three.js card. A block's code builds a scene once and returns how it
// looks at any time `t`; this worker keeps those scenes and hands back transparent frames.
import * as THREE from 'three188';
import { RoundedBoxGeometry } from 'three188/addons/geometries/RoundedBoxGeometry.js';
import { create as openFont } from 'fontkit';
import { describeControls } from './block-params';
import { makeEnvironments } from './three-environments';
import { createKit, seeded } from './three-kit';
import { forbiddenCode, lockWorker } from './three-lockdown';
import { makePost, makeShadows } from './three-post';

const RealFunction = Function;
const Face = self.FontFace;
const send = self.postMessage.bind(self);
const decode = self.createImageBitmap.bind(self);
const maxScenes = 24;
const fov = 30;

const fontsByName = new Map();
const images = new Map();
const scenes = new Map();

const canvas = new OffscreenCanvas(16, 16);
let renderer = null;
let environments = null;
let post = null;
let shadows = null;

function graphics() {
  if (renderer) return;
  renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true });
  renderer.setClearColor(0x000000, 0);
  environments = makeEnvironments(renderer);
  post = makePost(renderer);
  shadows = makeShadows(renderer);
}

// ── fonts and pictures ──
const fallback = () => fontsByName.get('inter');
const fontOf = (name) => fontsByName.get(String(name ?? '').toLowerCase()) ?? fallback();
const fonts = {
  /** The glyph outlines of a font, at the asked weight where it has a weight axis. */
  outline(name, weight) {
    const font = fontOf(name);
    const axis = font.face.variationAxes?.wght;
    if (!axis) return font.face;
    const value = Math.min(axis.max, Math.max(axis.min, weight));
    if (!font.weights.has(value)) font.weights.set(value, font.face.getVariation({ wght: value }));
    return font.weights.get(value);
  },
  css: (name) => `"${fontOf(name).css}", "${fallback().css}", sans-serif`,
};

async function addFont({ family, bytes }) {
  const data = new Uint8Array(bytes);
  const parsed = openFont(data);
  const face = parsed.fonts?.[0] ?? parsed;
  const css = `vn-${family}`;
  const web = new Face(css, data.buffer, { weight: '100 900' });
  await web.load().then(() => self.fonts.add(web), () => {});
  fontsByName.set(family.toLowerCase(), { face, css, weights: new Map() });
}

// ── scenes ──
const hash = (text) => {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  return value >>> 0;
};

function problem(issue, lines) {
  const at = /<anonymous>:(\d+):\d+/.exec(issue?.stack ?? '');
  // The function made from the code has three lines of its own above it.
  const line = at ? Number(at[1]) - 3 : null;
  return { type: issue?.name ?? 'Error', message: String(issue?.message ?? issue), line: line >= 1 && line <= lines ? line : null };
}

function buildScene(spec, width, height) {
  const aspect = width / height;
  const frame = { width: aspect >= 1 ? 9 * aspect : 9, height: aspect >= 1 ? 9 : 9 / aspect, aspect, portrait: aspect < 1 };
  const scene = new THREE.Scene();
  const pivot = new THREE.Group();
  const root = new THREE.Group();
  pivot.add(root);
  scene.add(pivot);
  const camera = new THREE.PerspectiveCamera(fov, aspect, 0.1, 500);
  camera.position.set(0, 0, frame.height / 2 / Math.tan(fov / 2 * Math.PI / 180));
  const options = { environment: 'studio', envIntensity: 1, envRotation: 0, exposure: 1, toneMapping: 'neutral', bloom: 0,
    bloomThreshold: 1, lights: true, seeThrough: false, target: [0, 0, 0] };
  const stage = (next) => Object.assign(options, next);
  const lights = new THREE.Group();
  for (const [color, strength, position] of [['#ffffff', 1.6, [5, 7, 8]], ['#a9bcff', 0.5, [-7, 2, 5]], ['#ffffff', 1.2, [-3, 5, -6]]]) {
    const light = new THREE.DirectionalLight(color, strength);
    light.position.set(...position);
    lights.add(light);
  }
  scene.add(lights);
  const made = { scene, pivot, root, camera, options, lights, frame, controls: [], disposables: new Set(), shadows: [], update: null,
    seed: hash(spec.code) };
  let random = seeded(made.seed);
  const math = Object.create(Math);
  math.random = () => random();
  made.reseed = (t) => { random = seeded(made.seed + Math.round(t * 1000) * 7919); };

  const lines = spec.code.split('\n').length;
  try {
    const refusal = forbiddenCode(spec.code);
    if (refusal) throw new Error(refusal);
    const kit = createKit({ root, fonts, images, frame, font: spec.font || 'Inter', density: height / frame.height,
      disposables: made.disposables, shadows: made.shadows });
    const run = new RealFunction('THREE', 'scene', 'camera', 'stage', 'params', 'kit', 'duration', 'frame', 'Math', 'Date', 'performance',
      'self', 'globalThis', 'window', 'document', `"use strict";\n${spec.code}`);
    const result = run({ ...THREE, RoundedBoxGeometry }, root, camera, stage,
      (schema) => describeControls(schema, spec.values, made.controls), kit, spec.duration, frame, math);
    made.update = typeof result === 'function' ? result : typeof result?.update === 'function' ? result.update : null;
    shadows.prepare(scene, made.shadows);
  } catch (issue) {
    made.error = problem(issue, lines);
  }
  made.lines = lines;
  return made;
}

function disposeScene(made) {
  shadows?.dispose(made.shadows);
  made.scene.traverse((item) => {
    item.geometry?.dispose?.();
    for (const material of [item.material].flat()) material?.dispose?.();
  });
  for (const item of made.disposables) item.dispose?.();
}

function sceneOf(spec, width, height) {
  graphics();
  const key = JSON.stringify([spec.code, spec.values ?? null, spec.duration, spec.font, width, height, spec.fonts, spec.images]);
  let made = scenes.get(key);
  if (made) scenes.delete(key);
  else made = buildScene(spec, width, height);
  scenes.set(key, made);
  for (const [oldest, item] of scenes) {
    if (scenes.size <= maxScenes) break;
    scenes.delete(oldest);
    disposeScene(item);
  }
  return made;
}

// ── frames ──
const toneMappings = { neutral: THREE.NeutralToneMapping, agx: THREE.AgXToneMapping, aces: THREE.ACESFilmicToneMapping,
  none: THREE.NoToneMapping };

function draw(made, spec, time, width, height, underlay) {
  const { scene, camera, pivot, root, options } = made;
  if (canvas.width !== width || canvas.height !== height) renderer.setSize(width, height, false);
  made.reseed(time);
  made.update?.(time);

  const look = { ...options, ...spec.look };
  scene.environment = environments(look.environment);
  scene.environmentIntensity = look.envIntensity;
  scene.environmentRotation.set(0, look.envRotation, 0);
  made.lights.visible = look.lights !== false && look.lights !== 'none';
  renderer.toneMapping = toneMappings[look.toneMapping] ?? THREE.NeutralToneMapping;
  renderer.toneMappingExposure = look.exposure;

  const kept = { position: camera.position.clone(), quaternion: camera.quaternion.clone(), zoom: camera.zoom };
  const target = new THREE.Vector3(...look.target);
  const [turn, rise] = spec.view ?? [0, 0];
  if (turn || rise) {
    const around = new THREE.Spherical().setFromVector3(camera.position.clone().sub(target));
    around.theta -= THREE.MathUtils.degToRad(turn);
    around.phi = THREE.MathUtils.clamp(around.phi - THREE.MathUtils.degToRad(rise), 0.05, Math.PI - 0.05);
    camera.position.setFromSpherical(around).add(target);
    camera.lookAt(target);
  }
  pivot.position.copy(target);
  root.position.copy(target).negate();
  pivot.rotation.set(...(spec.rotate ?? [0, 0, 0]).map(THREE.MathUtils.degToRad));

  const { x = 0, y = 0, scale = 1 } = spec.place ?? {};
  camera.aspect = width / height;
  camera.zoom = kept.zoom * scale;
  if (x || y) camera.setViewOffset(width, height, -x * width, -y * height, width, height);
  else camera.clearViewOffset();
  camera.updateProjectionMatrix();

  scene.updateMatrixWorld();
  if (made.shadows.length) {
    shadows.render(scene, made.shadows);
  }
  const bends = look.seeThrough && underlay;
  if (look.bloom > 0 || bends) {
    let background = null;
    if (bends) {
      const beneath = new OffscreenCanvas(width, height);
      beneath.getContext('2d').drawImage(underlay, 0, 0, width, height);
      background = new THREE.CanvasTexture(beneath);
      background.colorSpace = THREE.SRGBColorSpace;
    }
    post.render(scene, camera, { width, height, strength: look.bloom, threshold: look.bloomThreshold, background });
    background?.dispose();
  } else {
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
  }

  camera.position.copy(kept.position);
  camera.quaternion.copy(kept.quaternion);
  camera.zoom = kept.zoom;
  return canvas.transferToImageBitmap();
}

const describe = (made) => ({ controls: made.controls, seeThrough: Boolean(made.options.seeThrough), error: made.error ?? null });

// How much of a frame has anything on it, and a small copy to compare two frames by.
function probe(bitmap) {
  const small = new OffscreenCanvas(160, Math.max(2, Math.round(160 * bitmap.height / bitmap.width)));
  const pen = small.getContext('2d', { willReadFrequently: true });
  pen.drawImage(bitmap, 0, 0, small.width, small.height);
  bitmap.close();
  const { data } = pen.getImageData(0, 0, small.width, small.height);
  let covered = 0;
  for (let at = 3; at < data.length; at += 4) if (data[at] > 10) covered++;
  return { data, coverage: covered / (data.length / 4) };
}

function check(spec, width, height) {
  const made = sceneOf(spec, width, height);
  if (made.error) return describe(made);
  try {
    const at = (share) => probe(draw(made, spec, spec.duration * share, width, height));
    const samples = [0.08, 0.3, 0.55, 0.8].map(at);
    const again = at(0.3);
    let changed = 0;
    for (let i = 0; i < again.data.length; i += 4) {
      if (Math.abs(again.data[i] - samples[1].data[i]) + Math.abs(again.data[i + 3] - samples[1].data[i + 3]) > 24) changed++;
    }
    return { ...describe(made), coverage: Math.max(...samples.map((sample) => sample.coverage)),
      deterministic: changed / (again.data.length / 4) < 0.01 };
  } catch (issue) {
    return { ...describe(made), error: problem(issue, made.lines) };
  }
}

async function handle(message) {
  const { type, id } = message;
  if (type === 'font') return addFont(message).catch(() => {});
  if (type === 'image') {
    return decode(new Blob([message.bytes], { type: message.mime }))
      .then((bitmap) => images.set(message.id, bitmap), () => {});
  }
  send({ id, started: true });
  try {
    if (type === 'describe') {
      send({ id, result: describe(sceneOf(message.spec, message.width, message.height)) });
    } else if (type === 'check') {
      send({ id, result: check(message.spec, message.width, message.height) });
    } else if (type === 'frame') {
      const made = sceneOf(message.spec, message.width, message.height);
      let bitmap = null;
      let error = made.error ?? null;
      if (!error) {
        try { bitmap = draw(made, message.spec, message.time, message.width, message.height, message.underlay); }
        catch (issue) { error = problem(issue, made.lines); }
      }
      message.underlay?.close();
      send({ id, result: { bitmap, error } }, bitmap ? [bitmap] : []);
    }
  } catch (issue) {
    send({ id, failure: String(issue?.message ?? issue) });
  }
}

let queue = Promise.resolve();
self.onmessage = ({ data }) => { queue = queue.then(() => handle(data)); };
lockWorker(self);
send({ ready: true });
