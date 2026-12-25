import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { localizedError } from './i18n';
import { makeText3DLayout } from './text3d-layout';
import { prepareText3DLineMotion } from './text3d-line-motion';
import { grainSweepUniforms, makeText3DGrains } from './text3d-grains';
import { disposeText3DMaterials, makeText3DMaterials, updateText3DTextureScales } from './text3d-materials';
import { attachStudioLight, ENVIRONMENTS, setStudioLight } from './text3d-lighting';
import { activeText3DMaterials, defaultText3DLight, defaultText3DShadow, text3DTextureInputs } from './text3d-settings';
import { makeText3DShadow } from './text3d-shadow';
import { spatialScrollOrder, text3DPosterTime, text3DTravelVectors } from './text3d-motion.js';
import { makeStudioEnvironment } from './studio-environment';
import { prepareTextureMaterial } from './texture-materials';
import { makeGlassInterior } from './glass-rendering';

let sharedStage;
let areaLightsReady = false;
const hiddenSurface = new THREE.MeshBasicMaterial({ visible: false });

function getStage() {
  if (sharedStage && !sharedStage.renderer.getContext().isContextLost()) return sharedStage;
  try {
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.setClearColor(0, 0);
    renderer.setPixelRatio(1);
    const scene = new THREE.Scene();
    const key = new THREE.DirectionalLight();
    const rim = new THREE.DirectionalLight();
    const fill = new THREE.HemisphereLight('#d9e8ff', '#403238', .6);
    scene.add(fill, key, rim);
    const hasAreaLights = renderer.capabilities.isWebGL2 || renderer.extensions.has('OES_texture_float_linear') ||
      renderer.extensions.has('OES_texture_half_float_linear');
    const softbox = hasAreaLights ? new THREE.RectAreaLight() : null;
    if (softbox) {
      if (!areaLightsReady) { RectAreaLightUniformsLib.init(); areaLightsReady = true; }
      scene.add(softbox);
    }
    sharedStage = { renderer, scene, key, rim, fill, softbox, lightRotation: new THREE.Euler(0, 0, 0, 'YXZ'),
      pmrem: new THREE.PMREMGenerator(renderer), environments: new Map(),
      camera: new THREE.PerspectiveCamera(32, 16 / 9, .02, 250) };
    return sharedStage;
  } catch {
    throw localizedError('A valós idejű 3D szöveghez WebGL szükséges.');
  }
}

function setRig(stage, id, lighting, center, visibleHeight) {
  const { scene, pmrem, environments, lightRotation, key, fill, softbox } = stage;
  const definition = ENVIRONMENTS[id];
  if (!environments.has(id)) environments.set(id, makeStudioEnvironment(definition, pmrem));
  scene.environment = environments.get(id).texture;
  setStudioLight(fill, lighting?.studio ?? defaultText3DLight);
  for (const name of ['key', 'rim']) {
    const light = stage[name];
    const config = definition[name];
    const { tilt, turn, intensity } = lighting?.[name] ?? defaultText3DLight;
    light.color.set(config.color);
    light.intensity = config.intensity * intensity;
    light.position.set(...config.pos);
    if (tilt || turn) {
      lightRotation.set(THREE.MathUtils.degToRad(tilt), THREE.MathUtils.degToRad(turn), 0);
      light.position.applyEuler(lightRotation);
    }
  }
  if (softbox) {
    // A broad source gives polished faces a moving reflection between the narrow highlights.
    softbox.position.copy(key.position).setLength(visibleHeight * 1.8).add(center);
    softbox.lookAt(center);
    softbox.width = visibleHeight * 3.7;
    softbox.height = visibleHeight * 4;
    softbox.color.copy(key.color);
    softbox.intensity = key.intensity * 1.35;
    key.intensity *= .35;
  }
}

function halfExtent(matrix, axis, layout, depth) {
  const basis = matrix.elements;
  return (Math.abs(basis[axis]) * layout.width + Math.abs(basis[axis + 4]) * layout.height +
    Math.abs(basis[axis + 8]) * depth) / 2;
}

function placeSpatialScroll(root, scroll, layout, depth, width, height, distance, allowance) {
  const direction = new THREE.Vector3(...scroll.vector).applyQuaternion(root.quaternion);
  const slopes = [width / (2 * distance), height / (2 * distance)];
  const extents = slopes.map((_, axis) => halfExtent(root.matrix, axis, layout, depth) + allowance);
  const depthSpan = halfExtent(root.matrix, 2, layout, depth) + allowance;
  const farReach = distance * 10 + depthSpan;
  function endpoint(sign) {
    const depthSpeed = sign * direction.z;
    const exit = Math.min(...slopes.map((slope, axis) => {
      const speed = sign * direction.getComponent(axis);
      const screenSpeed = Math.abs(speed) + depthSpeed * slope;
      return screenSpeed > 1e-5
        ? (extents[axis] + slope * (distance + depthSpan) - Math.sign(speed) * root.position.getComponent(axis)) / screenSpeed
        : Infinity;
    }));
    const camera = depthSpeed > 1e-5 ? (distance + depthSpan) / depthSpeed : Infinity;
    const horizon = depthSpeed < -1e-5 ? farReach / -depthSpeed : Infinity;
    return { travel: Math.max(distance * .1, Math.min(exit, camera, horizon)), distant: horizon < exit && horizon < camera };
  }
  const start = endpoint(-1);
  const end = endpoint(1);
  const progress = scroll.progress;
  // This parameterization passes the configured position at the midpoint without a speed jump.
  const offset = (2 * progress - 1) / ((1 - progress) / start.travel + progress / end.travel);
  root.position.addScaledVector(direction, offset);
  const visibility = (start.distant ? THREE.MathUtils.smoothstep(progress, 0, .13) : 1) *
    (end.distant ? 1 - THREE.MathUtils.smoothstep(progress, .87, 1) : 1);
  root.scale.multiplyScalar(visibility);
}

function placeScroll(root, scroll, layout, depth, width, height, distance, intensity) {
  const [dx, dy] = scroll.vector;
  const axis = dx ? 0 : 1;
  const screenSize = dx ? width : height;
  root.updateMatrix();
  const allowance = (.3 + intensity * .7) * root.scale.x;
  if (scroll.rotation) {
    placeSpatialScroll(root, scroll, layout, depth, width, height, distance, allowance);
    return;
  }
  const depthSpan = halfExtent(root.matrix, 2, layout, depth) + allowance;
  const travel = screenSize * (.66 + depthSpan / (2 * distance)) + halfExtent(root.matrix, axis, layout, depth)
    + allowance + Math.abs(root.position.getComponent(axis));
  root.position.x += dx * travel * (2 * scroll.progress - 1);
  root.position.y += dy * travel * (2 * scroll.progress - 1);
}

export async function makeText3DView(data, materials = activeText3DMaterials(data)) {
  const textures = await Promise.all(materials.map(material => prepareTextureMaterial(material)));
  const layout = await makeText3DLayout(data);
  const root = new THREE.Group();
  root.name = 'VideoNodes Studio 3D text';
  const interiors = new THREE.Group();
  const objects = layout.letters.map((letter, index) => {
    const mesh = new THREE.Mesh(letter.geometry, []);
    mesh.name = `${index + 1} ${letter.glyph}`;
    mesh.userData.row = letter.row;
    mesh.frustumCulled = false;
    root.add(mesh);
    return { mesh, letter, face: null };
  });
  let motionData;
  let lineMotion;
  let frameMotion;
  let materialSettings;
  const templates = new Map();
  const sidesByRowAndMaterial = new Map();
  const interiorMaterials = new Map();
  const grains = new Map();
  const scrollAngles = new THREE.Euler(0, 0, 0, spatialScrollOrder);
  const scrollRotation = new THREE.Quaternion();

  function disposeMaterials() {
    objects.forEach(({ face }) => face?.dispose());
    for (const materials of sidesByRowAndMaterial.values()) materials.forEach((material) => material.dispose());
    sidesByRowAndMaterial.clear();
    for (const material of interiorMaterials.values()) material.dispose();
    interiorMaterials.clear();
    interiors.clear();
    for (const materials of templates.values()) disposeText3DMaterials(materials);
    templates.clear();
  }
  function applyMaterials(settings) {
    const { shape, runs = [] } = settings;
    if (!objects.length) return;
    const previous = materialSettings;
    if (previous === settings) return;
    materialSettings = settings;
    const inputs = text3DTextureInputs(settings);
    const oldInputs = previous && text3DTextureInputs(previous);
    if (previous && previous.runs === settings.runs && oldInputs.length === inputs.length &&
        inputs.every((input, index) => input.textureTarget === oldInputs[index].textureTarget)) {
      if (previous.shape === shape && inputs.every((input, index) => input.textureDensity === oldInputs[index].textureDensity)) return;
      if (['face', 'edge', 'side', 'back', 'backEdgeLinked', 'colors', 'highlights', 'wireGrids',
        'roughness', 'bump', 'roughnessBySurface', 'bumpBySurface'].every((key) => previous.shape[key] === shape[key])) {
        for (const materials of templates.values()) updateText3DTextureScales(materials, shape.textureScales, inputs);
        return;
      }
    }
    disposeMaterials();
    let runIndex = 0;
    for (const object of objects) {
      const { letter: { row, offset }, mesh } = object;
      while (runs[runIndex]?.end <= offset) runIndex++;
      const run = runs[runIndex]?.start <= offset ? runs[runIndex] : undefined;
      const { material: id, color } = run ?? {};
      if (!templates.has(id)) templates.set(id, makeText3DMaterials(id
        ? { ...shape, face: id, edge: id, side: id, back: id, colors: undefined, highlights: undefined } : shape,
      textures, inputs));
      const base = templates.get(id);
      const key = `${row}:${id ?? ''}`;
      if (!sidesByRowAndMaterial.has(key)) sidesByRowAndMaterial.set(key, base.slice(1).map((material) => {
        const clone = material.clone();
        attachStudioLight(clone, row);
        return clone;
      }));
      const [edge, side, back] = sidesByRowAndMaterial.get(key);
      object.face = base[0].clone();
      if (color && !object.face.userData.linkedTexture) object.face.color.set(color);
      attachStudioLight(object.face, row);
      mesh.material = [object.face, edge, side, back ?? object.face];
      object.interior = null;
      if (mesh.material.some(material => material.userData.glassFinish)) {
        const inner = mesh.material.map((material) => {
          if (!material.userData.glassFinish) return hiddenSurface;
          if (!interiorMaterials.has(material)) {
            const rear = makeGlassInterior(material);
            attachStudioLight(rear, row, true);
            interiorMaterials.set(material, rear);
          }
          return interiorMaterials.get(material);
        });
        const rear = new THREE.Mesh(mesh.geometry, inner);
        rear.frustumCulled = false;
        rear.renderOrder = 1;
        rear.matrixAutoUpdate = false;
        rear.matrix = mesh.matrix;
        interiors.add(rear);
        object.interior = rear;
      }
    }
  }

  function applyPose(time, visibleW, visibleH, settings) {
    applyMaterials(settings);
    const { x, y, rx, ry, rz, scale } = settings.position;
    if (motionData !== settings.motion || lineMotion !== settings.linePresentation) {
      motionData = settings.motion;
      lineMotion = settings.linePresentation;
      frameMotion = prepareText3DLineMotion({ ...settings, text: data.text }, layout);
    }
    const now = frameMotion(time);
    root.position.set(x / 100 * visibleW, -y / 100 * visibleH, 0);
    root.rotation.set(...[rx, ry, rz].map(THREE.MathUtils.degToRad));
    if (now.scroll?.rotation) root.quaternion.multiply(scrollRotation.setFromEuler(scrollAngles.set(...now.scroll.rotation)));
    root.scale.setScalar(scale / 100);
    for (const [index, { mesh, face, letter, interior }] of objects.entries()) {
      const pose = now.letter(index);
      mesh.position.set(letter.x + pose.x, letter.y + pose.y + (now.offsetY ?? 0), pose.z);
      mesh.rotation.set(pose.rx, pose.ry, pose.rz);
      mesh.scale.set(pose.sx, pose.sy, pose.sz);
      mesh.visible = pose.sx > .0001 && pose.sy > .0001 && pose.sz > .0001;
      if (interior) interior.visible = mesh.visible;
      face.emissive?.set(now.glow ?? 0).multiplyScalar(pose.glow);
    }
    return now;
  }

  return {
    root, substituted: layout.substituted, missing: layout.missing, glyphCount: objects.length,
    draw(width, height, time, settings = data, placement) {
      const stage = getStage();
      const { renderer, camera, scene } = stage;
      const aspect = width / height;
      const measure = settings.linePresentation?.mode === 'sequential' ? { ...layout, height: layout.singleHeight } : layout;
      const fitWidth = placement?.width ?? 1;
      const fitHeight = placement?.height ?? 1;
      const availableH = Math.max(Math.max(1.25, (measure.height + layout.depth) * 1.62) / fitHeight,
        (measure.width + layout.depth) * 1.25 / (aspect * fitWidth));
      const distance = availableH / 2 / Math.tan(THREE.MathUtils.degToRad(16));
      const frame = applyPose(time, availableH * aspect, availableH, settings);
      // The page can place the resting text in a column while the camera
      // and the animation still use the full hero area.
      if (placement) {
        root.position.x += placement.x * availableH * aspect;
        root.position.y += placement.y * availableH;
      }
      const textAreaHeight = availableH * fitHeight;
      setRig(stage, settings.shape.rig, settings.lighting, root.position, textAreaHeight);
      if (frame.scroll) placeScroll(root, frame.scroll, measure, layout.depth, availableH * aspect,
        availableH, distance, settings.motion.intensity);
      if (renderer.domElement.width !== width || renderer.domElement.height !== height) renderer.setSize(width, height, false);
      camera.position.set(0, 0, distance);
      camera.aspect = aspect;
      camera.far = Math.max(250, distance * (frame.scroll?.rotation ? 24 : 10));
      camera.fov = 32 * (1 + frame.zoom);
      camera.updateProjectionMatrix();
      grainSweepUniforms.grainProgress.value = frame.sand;
      grainSweepUniforms.grainActiveRow.value = frame.row?.index ?? -1;
      if (frame.sand >= 1 && !frame.row || frame.scroll?.progress === 0 || frame.scroll?.progress === 1) {
        renderer.clear();
        return renderer.domElement;
      }
      let dust;
      const particles = frame.row?.letters ?? layout.letters;
      if (frame.sand > 0 && particles.length) {
        const [dx, dy] = text3DTravelVectors[settings.motion.sand.direction];
        const bounds = frame.row ?? layout;
        const offset = frame.offsetY ?? 0;
        grainSweepUniforms.grainDirection.value.set(dx, dy);
        grainSweepUniforms.grainSpan.value = Math.max(.025, Math.abs(dx) * bounds.width + Math.abs(dy) * bounds.height);
        grainSweepUniforms.grainCenter.value.set(frame.row?.centerX ?? 0, (frame.row?.centerY ?? 0) + offset);
        root.updateMatrix();
        grainSweepUniforms.grainRootInverse.value.copy(root.matrix).invert();
        if (frame.sand < 1) {
          if (!grains.has(frame.row)) grains.set(frame.row, makeText3DGrains(particles));
          const { uniforms, points } = grains.get(frame.row);
          uniforms.force.value = Math.max(.15, settings.motion.intensity);
          uniforms.density.value = settings.motion.sand.density / 100;
          uniforms.pointSize.value = Math.max(1.3, height * fitHeight * .004);
          uniforms.cameraDistance.value = distance;
          uniforms.tint.value.copy(objects[particles[0].index].face.color);
          points.position.y = offset;
          dust = points;
        }
      }
      scene.add(root);
      try {
        const shadow = settings.shadow ?? defaultText3DShadow;
        if (shadow.enabled && shadow.opacity > 0 && objects.length > 0) {
          stage.castShadow ??= makeText3DShadow();
          root.updateMatrix();
          const depth = halfExtent(root.matrix, 2, measure, layout.depth);
          const plane = Math.max(textAreaHeight * .12, depth + textAreaHeight * .05);
          stage.castShadow(renderer, scene, camera, width, height, textAreaHeight * shadow.distance / 100, plane, shadow, root.position.z);
          renderer.autoClear = false;
        }
        if (interiors.children.length) root.add(interiors);
        if (dust) root.add(dust);
        renderer.render(scene, camera);
      } finally {
        root.remove(interiors);
        if (dust) root.remove(dust);
        renderer.autoClear = true;
        scene.remove(root);
      }
      return renderer.domElement;
    },
    async glb(time, settings = data) {
      if (settings.linePresentation && settings.linePresentation.mode !== 'multiline') {
        settings = { ...settings, linePresentation: { ...settings.linePresentation, mode: 'multiline' } };
        time = text3DPosterTime(settings);
      }
      applyPose(time, 2, 2, settings);
      const model = root.clone(true);
      model.position.set(0, 0, 0);
      const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
      return new Promise((resolve, reject) => {
        try {
          new GLTFExporter().parse(model, (bytes) => resolve(new Blob([bytes], { type: 'model/gltf-binary' })),
            { binary: true, onlyVisible: false });
        } catch (issue) { reject(issue); }
      });
    },
    dispose() {
      for (const geometry of new Set(layout.letters.map(({ geometry }) => geometry))) geometry.dispose();
      disposeMaterials();
      for (const cloud of grains.values()) cloud.dispose();
    },
  };
}
