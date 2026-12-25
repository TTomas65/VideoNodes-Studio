import { ACESFilmicToneMapping, AmbientLight, BufferGeometry, CanvasTexture, Color, DirectionalLight, Float32BufferAttribute, Group, LatheGeometry, Mesh,
  MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, PCFSoftShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, SphereGeometry,
  sRGBEncoding, Vector2, WebGLRenderer } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { makeStudioEnvironment } from './studio-environment';
import { attachGlassFinish, makeGlassInterior } from './glass-rendering';
import { ENVIRONMENTS } from './text3d-lighting';
import { contrastTextureImage, materialMaps, pbrMaps, pbrOptics, prepareTextureMaterial, setTextureSurface } from './texture-materials';

export const initialSampleLight = -28;
export const initialSampleTurn = -.55;

function sampleSphere() {
  const radius = .87;
  const sphere = new SphereGeometry(radius, 96, 128);
  const positions = sphere.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    const y = positions.getY(i) / radius;
    const groove = (height) => .016 * Math.exp(-((y - height) ** 2) / .00036);
    const inset = groove(.48) + groove(.42) + groove(-.39) + groove(-.45);
    const factor = 1 - inset / radius;
    positions.setXYZ(i, positions.getX(i) * factor, positions.getY(i) * factor, positions.getZ(i) * factor);
  }
  sphere.computeVertexNormals();
  return sphere;
}

function sampleBase() {
  const profile = [
    [0, -1.02], [.64, -1.02], [.70, -1.01], [.733, -.986], [.746, -.95], [.738, -.915], [.713, -.884],
    [.68, -.872], [.636, -.86], [.606, -.827], [.6, -.794], [.58, -.781], [.49, -.77],
    [.45, -.739], [.438, -.693], [.405, -.668], [.30, -.65], [0, -.65],
  ];
  return new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), 96);
}

function contactShadow() {
  const canvas = Object.assign(document.createElement('canvas'), { width: 128, height: 128 });
  const ctx = canvas.getContext('2d');
  const fade = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, '#000');
  fade.addColorStop(.49, '#0008');
  fade.addColorStop(1, '#0000');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 128, 128);
  const shadow = new Mesh(new PlaneGeometry(2.45, 2.45), new MeshBasicMaterial({
    map: new CanvasTexture(canvas), transparent: true, depthWrite: false,
  }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -1.019;
  return shadow;
}

function studioSweep() {
  const canvas = Object.assign(document.createElement('canvas'), { width: 512, height: 512 });
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 55, 30, 505);
  gradient.addColorStop(0, '#121925');
  gradient.addColorStop(.48, '#364356');
  gradient.addColorStop(1, '#545e6d');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 512, 512);
  // The opaque sweep gives the transmission pass real detail to refract.
  const sweep = ctx.createLinearGradient(117, 0, 331, 0);
  sweep.addColorStop(0, '#d4e5fd00');
  sweep.addColorStop(.35, '#d4e5fd7a');
  sweep.addColorStop(.38, '#d4e5fd95');
  sweep.addColorStop(.53, '#d4e5fd44');
  sweep.addColorStop(.55, '#d4e5fd67');
  sweep.addColorStop(1, '#d4e5fd00');
  ctx.fillStyle = sweep;
  ctx.fillRect(0, 0, 512, 512);
  const map = new CanvasTexture(canvas);
  map.encoding = sRGBEncoding;
  const floor = -1.022;
  const profile = [[floor, 6, 0], ...Array.from({ length: 25 }, (_, i) => {
    const theta = i / 24 * Math.PI / 2;
    return [floor + 2.4 * (1 - Math.cos(theta)), -1.6 - 2.4 * Math.sin(theta), .33 + .42 * i / 24];
  }), [8, -4, 1]];
  const positions = [], uvs = [], indices = [];
  for (const [i, [y, z, v]] of profile.entries()) {
    positions.push(-6, y, z, 6, y, z);
    uvs.push(0, v, 1, v);
    const a = i * 2;
    if (i) indices.push(a - 2, a - 1, a, a, a - 1, a + 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const sweepMesh = new Mesh(geometry, new MeshStandardMaterial({
    map, roughness: .86, envMapIntensity: .28,
  }));
  sweepMesh.receiveShadow = true;
  return sweepMesh;
}

export function makeTextureSample(canvas, size) {
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.outputEncoding = sRGBEncoding;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.setSize(size, size, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  const pmrem = new PMREMGenerator(renderer);
  let environment;
  try { environment = makeStudioEnvironment(ENVIRONMENTS.studio, pmrem); }
  catch (error) { renderer.dispose(); throw error; }
  finally { pmrem.dispose(); }

  const scene = new Scene();
  scene.background = new Color('#202a38');
  scene.environment = environment.texture;
  const camera = new PerspectiveCamera(35, 1, .1, 25);
  camera.position.set(0, .76, 4.12);
  camera.lookAt(0, -.065, 0);
  const key = new DirectionalLight('#fff1d9', 1.65);
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -2.35, right: 2.35, top: 2.35, bottom: -2.35, near: .1, far: 9 });
  key.shadow.bias = -.00012;
  key.shadow.normalBias = .015;
  const fill = new DirectionalLight('#bbdcff', 1.15);
  fill.position.set(2, 1.8, -3);
  const backdrop = studioSweep();
  const shadow = contactShadow();
  const model = new Group();
  const sphere = new Mesh(sampleSphere());
  sphere.position.y = .21;
  sphere.rotation.set(.16, 0, -.42);
  const cubeGeometry = new RoundedBoxGeometry(1.2, 1.2, 1.2, 3, .035).rotateZ(Math.PI / 4);
  cubeGeometry.computeBoundingBox();
  const cube = new Mesh(cubeGeometry, sphere.material);
  cube.position.y = -.65 - cubeGeometry.boundingBox.min.y;
  const base = new Mesh(sampleBase());
  const interiorMeshes = [sphere, cube, base].map((mesh) => {
    mesh.geometry.setAttribute('uv2', mesh.geometry.getAttribute('uv'));
    const farSide = new Mesh(mesh.geometry, sphere.material);
    farSide.renderOrder = 1;
    farSide.visible = false;
    mesh.add(farSide);
    return farSide;
  });
  model.add(sphere, cube, base);
  scene.add(model, backdrop, shadow, key, fill, new AmbientLight('#91b1e6', .26));

  let baseColor;
  let contrast;
  let interior;
  const clearMaterial = () => {
    for (const map of materialMaps(sphere.material)) map.dispose();
    sphere.material.dispose();
    interior?.dispose();
  };
  // Mesh creates a default material for each mesh. The sample uses one shared material.
  base.material.dispose();
  base.material = sphere.material;
  return {
    setMaterial(images) {
      clearMaterial();
      baseColor = images.baseColor;
      contrast = 1;
      sphere.material = cube.material = base.material = new MeshPhysicalMaterial({
        ...pbrMaps({ ...images, surface: undefined }), roughness: 1, metalness: 1, envMapIntensity: 1.12,
      });
      sphere.material.onBeforeCompile = shader => attachGlassFinish(shader, { transmissionOnly: true });
      interior = makeGlassInterior(sphere.material);
      interior.onBeforeCompile = shader => attachGlassFinish(shader, { rear: true });
      for (const mesh of interiorMeshes) mesh.material = interior;
    },
    draw({ light = initialSampleLight, turn = initialSampleTurn, surface, optics, shape = 'sphere', sample } = {}) {
      if (renderer.getContext().isContextLost()) throw new Error('WebGL context lost');
      const { material } = sphere;
      const nextContrast = surface?.colorContrast ?? 1;
      if (nextContrast !== contrast) {
        material.map.image = contrastTextureImage(baseColor, nextContrast);
        material.map.needsUpdate = true;
        contrast = nextContrast;
      }
      Object.assign(material, pbrOptics({ optics }, 1.52));
      setTextureSurface(material, surface);
      const { transmission } = material;
      material.envMapIntensity = 1.12 + .85 * transmission;
      for (const mesh of interiorMeshes) mesh.visible = transmission > 0;
      if (transmission > 0) {
        const { roughness, metalness, aoMapIntensity, ior, clearcoat, clearcoatRoughness, envMapIntensity } = material;
        Object.assign(interior, { roughness, metalness, aoMapIntensity, ior, clearcoat, clearcoatRoughness, envMapIntensity });
        interior.normalScale.copy(material.normalScale);
      }
      const resolution = sample?.size ?? size;
      if (renderer.domElement.width !== resolution) renderer.setSize(resolution, resolution, false);
      cube.visible = shape === 'cube';
      sphere.visible = !cube.visible;
      sphere.castShadow = cube.castShadow = base.castShadow = key.castShadow = Boolean(sample && material.transmission < .55);
      shadow.material.opacity = key.castShadow ? .6 : 1;
      const angle = (light + (sample?.lightX ?? 0)) * Math.PI / 180;
      key.position.set(3.2 * Math.sin(angle), 2.2 + (sample?.lightY ?? 0), 3.2 * Math.cos(angle));
      model.rotation.y = turn;
      if (sample) camera.setViewOffset(resolution, resolution, sample.x, sample.y, resolution, resolution);
      else if (camera.view?.enabled) camera.clearViewOffset();
      renderer.render(scene, camera);
      return renderer.domElement;
    },
    dispose() {
      clearMaterial();
      sphere.geometry.dispose();
      cube.geometry.dispose();
      base.geometry.dispose();
      for (const mesh of [backdrop, shadow]) {
        mesh.geometry.dispose();
        mesh.material.map?.dispose();
        mesh.material.dispose();
      }
      key.shadow.map?.dispose();
      environment.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

export async function renderTextureStudio(images, pose, signal, onProgress) {
  const size = 888;
  const samples = 12;
  const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
  const ctx = canvas.getContext('2d', { alpha: false });
  const stage = makeTextureSample(document.createElement('canvas'), size);
  try {
    stage.setMaterial(images);
    for (let i = 0; i < samples; i++) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      signal.throwIfAborted();
      const angle = i * Math.PI * (3 - Math.sqrt(5));
      const radius = Math.sqrt((i + .5) / samples);
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      const frame = stage.draw({ ...pose, sample: { size, x: x * .58, y: y * .58, lightX: x * 12, lightY: y * .7 } });
      ctx.globalAlpha = 1 / (i + 1);
      ctx.drawImage(frame, 0, 0);
      onProgress((i + 1) / samples);
    }
    return canvas;
  } finally {
    stage.dispose();
  }
}

const thumbnails = new WeakMap();
let queue = Promise.resolve();
let sampleCanvas, sample, release;

export function textureSampleThumbnail(material) {
  if (!material) return Promise.resolve(undefined);
  if (!thumbnails.has(material)) {
    const request = queue.then(async () => {
      const images = await prepareTextureMaterial(material, true);
      clearTimeout(release);
      sampleCanvas ??= document.createElement('canvas');
      try {
        sample ??= makeTextureSample(sampleCanvas, 256);
        sample.setMaterial(images);
        sample.draw(material);
        return sampleCanvas.toDataURL('image/jpeg', .88);
      } finally {
        release = setTimeout(() => {
          sample?.dispose();
          sample = sampleCanvas = undefined;
        }, 4000);
      }
    }).catch(() => { thumbnails.delete(material); return undefined; });
    thumbnails.set(material, request);
    queue = request.then(() => {});
  }
  return thumbnails.get(material);
}
