import {
  ACESFilmicToneMapping, BufferAttribute, BufferGeometry, Color, DirectionalLight, DynamicDrawUsage,
  HemisphereLight, Mesh, MeshStandardMaterial, PerspectiveCamera, PMREMGenerator, Scene, sRGBEncoding, Vector3, WebGLRenderer,
} from 'three';
import { localizedError } from './i18n';
import { ribbonLettering } from './ribbon-lettering';
import { ribbonRoll, ribbonRoutes, ribbonWindow } from './ribbon-paths';
import { makeStudioEnvironment } from './studio-environment';

const clamp = (value) => Math.max(0, Math.min(1, value));
const ease = (value) => value * value * (3 - 2 * value);
const rad = (degrees) => degrees * Math.PI / 180;

const studio = {
  sky: { top: [.29, .36, .44], horizon: [.19, .23, .29], bottom: [.035, .044, .064] },
  lights: [
    { pos: [-4, 8, 11], size: [10, 4, .45], color: [1, .95, .88], intensity: 3.8 },
    { pos: [6, 1, 7], size: [1.4, 9.5, .45], color: [.73, .87, 1], intensity: 3.2 },
    { pos: [-7, -4, -7], size: [8, 2.6, .45], color: [.78, .87, 1], intensity: 2.3 },
  ],
};

// Widen the outer lip where it meets the face so the inset color survives at
// grazing angles. The mesh sweeps all sides and seals both moving ends.
const profile = [
  [-.5, -.25], [-.5, .25], [-.46, .43], [-.405, .51], [.405, .51], [.46, .43],
  [.5, .25], [.5, -.25], [.46, -.43], [.405, -.51], [-.405, -.51], [-.46, -.43],
];
const faceCount = profile.length;
const verticesPerSection = faceCount * 6;
let sharedStage;

function getStage() {
  if (sharedStage && !sharedStage.renderer.getContext().isContextLost()) return sharedStage;
  let renderer;
  try {
    renderer = new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.outputEncoding = sRGBEncoding;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.17;
    renderer.setClearColor(0, 0);
    renderer.setPixelRatio(1);
    const scene = new Scene();
    const key = new DirectionalLight('#fff0dd', 1.35);
    key.position.set(-4, 8, 11);
    const rim = new DirectionalLight('#c2daff', .75);
    rim.position.set(6, 1, -8);
    scene.add(key, rim, new HemisphereLight('#c8dfff', '#585668', .42));
    const pmrem = new PMREMGenerator(renderer);
    const environment = makeStudioEnvironment(studio, pmrem);
    scene.environment = environment.texture;
    sharedStage = { renderer, environment, pmrem, camera: new PerspectiveCamera(21, 1, .015, 300), scene };
    return sharedStage;
  } catch {
    renderer?.dispose();
    throw localizedError('A valós idejű 3D szöveghez WebGL szükséges.');
  }
}

function makeSection() {
  return {
    points: new Float32Array(faceCount * 3),
    normals: new Float32Array(faceCount * 3),
    tangent: new Vector3(),
    boost: 1,
  };
}

function segmentAt(stations, distance) {
  let low = 0, high = stations.length - 1;
  while (low + 1 < high) {
    const middle = (low + high) >> 1;
    if (stations[middle].length <= distance) low = middle;
    else high = middle;
  }
  return low;
}

export function makeRibbonTextView(data, stageFor = getStage) {
  const { ribbons: settings, motion } = data;
  const layout = ribbonLettering(data.text, data.position.tracking);
  const paths = ribbonRoutes(layout, settings);
  const capVertices = (faceCount - 2) * 6;
  const capacity = paths.reduce((sum, path) => sum + (path.steps + path.stations.length + 2) * verticesPerSection + capVertices, 0);
  const geometry = new BufferGeometry();
  const positions = new BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(DynamicDrawUsage);
  const normals = new BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(DynamicDrawUsage);
  const colors = new BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(DynamicDrawUsage);
  geometry.setAttribute('position', positions);
  geometry.setAttribute('normal', normals);
  geometry.setAttribute('color', colors);
  const mesh = new Mesh(geometry, new MeshStandardMaterial({
    vertexColors: true, metalness: settings.metallic / 100, roughness: settings.roughness / 100, envMapIntensity: 1.23,
  }));
  mesh.frustumCulled = false;
  const color = (hex) => new Color(hex).convertSRGBToLinear();
  const face = color(settings.color), edge = color(settings.accent), secondary = color(settings.secondary);
  const slate = color('#18283c');
  const lanes = [secondary.clone().multiplyScalar(.72), face.clone().lerp(secondary, .28),
    edge.clone().multiplyScalar(.72), secondary.clone().lerp(slate, .91)];
  const rims = lanes.map(tone => tone.clone().multiplyScalar(.66));
  const point = new Vector3(), side = new Vector3(), normal = new Vector3();
  const faceNormal = new Vector3(), forward = new Vector3(), across = new Vector3(), origin = new Vector3();
  const stationA = makeSection(), stationB = makeSection();
  let vertices;
  let lastTime;

  function crossSection(path, distance, width, time, target) {
    const { stations, thickness } = path;
    const at = segmentAt(stations, distance);
    const a = stations[at], b = stations[at + 1];
    const ratio = clamp((distance - a.length) / Math.max(.000001, b.length - a.length));
    point.copy(a.point).lerp(b.point, ratio);
    const tangent = target.tangent.copy(a.tangent).lerp(b.tangent, ratio).normalize();
    side.copy(a.side).lerp(b.side, ratio).addScaledVector(tangent, -side.dot(tangent)).normalize();
    side.applyAxisAngle(tangent, ribbonRoll(path, distance));
    normal.copy(tangent).cross(side).normalize();
    target.boost = settings.effect === 'pulse' ? .92 + .55 * Math.max(0, Math.sin(distance * 1.5 - time * 3.8)) ** 8 : 1;
    for (const [i, [u, v]] of profile.entries()) {
      const [nextU, nextV] = profile[(i + 1) % faceCount];
      const offset = i * 3;
      target.points[offset] = point.x + side.x * u * width + normal.x * v * thickness;
      target.points[offset + 1] = point.y + side.y * u * width + normal.y * v * thickness;
      target.points[offset + 2] = point.z + side.z * u * width + normal.z * v * thickness;
      faceNormal.copy(side).multiplyScalar((v - nextV) * thickness).addScaledVector(normal, (nextU - u) * width).normalize();
      faceNormal.toArray(target.normals, offset);
    }
  }

  function vertex(station, index, panel, tone, plane) {
    const offset = vertices++ * 3;
    const at = index * 3, direction = panel * 3;
    positions.array[offset] = station.points[at];
    positions.array[offset + 1] = station.points[at + 1];
    positions.array[offset + 2] = station.points[at + 2];
    normals.array[offset] = plane ? plane.x : station.normals[direction];
    normals.array[offset + 1] = plane ? plane.y : station.normals[direction + 1];
    normals.array[offset + 2] = plane ? plane.z : station.normals[direction + 2];
    colors.array[offset] = tone.r * station.boost;
    colors.array[offset + 1] = tone.g * station.boost;
    colors.array[offset + 2] = tone.b * station.boost;
  }

  function join(a, b, palette, rim, angled = false) {
    for (let i = 0; i < faceCount; i++) {
      const j = (i + 1) % faceCount;
      const tone = i === 3 || i === 9 ? palette : rim;
      let plane;
      // The wings spread abruptly at the neck and taper toward the nose.
      // Use their actual face normals for the moving highlights.
      if (angled) {
        origin.fromArray(a.points, i * 3);
        forward.fromArray(b.points, j * 3).sub(origin);
        across.fromArray(a.points, j * 3).sub(origin);
        plane = faceNormal.crossVectors(forward, across).normalize();
        if (plane.lengthSq() < .00001) plane = null;
      }
      vertex(a, i, i, tone, plane); vertex(b, j, i, tone, plane); vertex(a, j, i, tone, plane);
      vertex(a, i, i, tone, plane); vertex(b, i, i, tone, plane); vertex(b, j, i, tone, plane);
    }
  }

  function cap(station, tone, nose) {
    const plane = faceNormal.copy(station.tangent).multiplyScalar(nose ? 1 : -1);
    for (let i = 1; i < faceCount - 1; i++) {
      vertex(station, 0, 0, tone, plane);
      vertex(station, nose ? i + 1 : i, 0, tone, plane);
      vertex(station, nose ? i : i + 1, 0, tone, plane);
    }
  }

  function sweep(path, start, end, fromWidth, toWidth, steps, previous, time, palette, rim) {
    const { stations } = path;
    let a = previous, b = a === stationA ? stationB : stationA;
    let knot = segmentAt(stations, start) + 1;
    let step = 1;
    while (step <= steps) {
      const sample = start + (end - start) * step / steps;
      const boundary = stations[knot]?.length ?? Infinity;
      // Join at every bend so the visible mesh stays inside the same
      // clearance volume as the planned centerline, including at the tip.
      const distance = Math.min(sample, boundary);
      if (sample <= boundary) step++;
      if (boundary <= sample) knot++;
      const width = fromWidth + (toWidth - fromWidth) * clamp((distance - start) / (end - start));
      crossSection(path, distance, width, time, b);
      join(a, b, palette, rim, fromWidth !== toWidth);
      const completed = a;
      a = b;
      b = completed;
    }
    return a;
  }

  function animate(time) {
    const opening = clamp(time / motion.entranceTime);
    const closing = motion.exitTime > 0 ? clamp((time - motion.entranceTime - motion.hold) / motion.exitTime) : 0;
    const meshTime = settings.effect === 'pulse' ? time : time < motion.entranceTime ? time : motion.entranceTime + closing;
    if (meshTime === lastTime) return;
    lastTime = meshTime;
    vertices = 0;
    for (const path of paths) {
      const { head, tail } = ribbonWindow(path, opening, closing);
      const visible = head - tail;
      if (visible < .001) continue;
      const { width, length, steps, arrowScale } = path;
      const palette = path.letter ? face : lanes[path.palette];
      const rim = path.letter ? edge : rims[path.palette];
      // As a pen reaches its endpoint, fold the wings back into the bevel.
      // This closes loops and keeps arrowheads out of small counters/accents.
      const pointed = path.letter ? ease(clamp((length - head) / .40)) : 1;
      const tip = arrowScale > 1 && pointed > .001 ? Math.min(visible * .48, width * 1.36) * pointed : 0;
      const shoulder = head - tip;
      crossSection(path, tail, width, time, stationA);
      cap(stationA, rim, false);
      const segments = Math.max(2, Math.ceil(steps * visible / length));
      let end = sweep(path, tail, shoulder, width, width, segments, stationA, time, palette, rim);
      if (tip) {
        const neck = shoulder + tip * .035;
        const wing = width * (1 + (arrowScale - 1) * pointed);
        end = sweep(path, shoulder, neck, width, wing, 1, end, time, palette, rim);
        end = sweep(path, neck, head, wing, width * (1 - .986 * pointed), 1, end, time, palette, rim);
      }
      cap(end, rim, true);
    }
    geometry.setDrawRange(0, vertices);
    if (!vertices) return;
    for (const attribute of [positions, normals, colors]) {
      attribute.updateRange.offset = 0;
      attribute.updateRange.count = vertices * 3;
      attribute.needsUpdate = true;
    }
  }

  return {
    missing: layout.missing,
    draw(width, height, time, current = data, placement) {
      const { renderer, scene, camera } = stageFor();
      const aspect = width / height;
      const sceneHeight = Math.max(2.85, (layout.height + .5) * 1.72 / (placement?.height ?? 1),
        (layout.width + .55) * 1.26 / (aspect * (placement?.width ?? 1)));
      const distance = sceneHeight / (2 * Math.tan(rad(camera.fov / 2)));
      const flight = settings.camera ? 1 - ease(clamp(time / motion.entranceTime)) : 0;
      const { x, y, rx, ry, rz, scale } = current.position;
      mesh.rotation.set(rad(rx + flight * 5), rad(ry - flight * 13), rad(rz));
      mesh.position.set(sceneHeight * aspect * (x / 100 + (placement?.x ?? 0)), sceneHeight * (-y / 100 + (placement?.y ?? 0)), 0);
      mesh.scale.setScalar(scale / 100);
      camera.position.set(-flight * sceneHeight * .11, flight * sceneHeight * .125, distance * (1 - flight * .10));
      camera.lookAt(0, 0, 0);
      camera.aspect = aspect;
      camera.far = Math.max(250, distance * 10);
      camera.updateProjectionMatrix();
      if (renderer.domElement.width !== width || renderer.domElement.height !== height) renderer.setSize(width, height, false);
      animate(time);
      scene.add(mesh);
      try { renderer.render(scene, camera); }
      finally { scene.remove(mesh); }
      return renderer.domElement;
    },
    dispose() {
      geometry.dispose();
      mesh.material.dispose();
    },
  };
}
