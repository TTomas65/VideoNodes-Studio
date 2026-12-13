import { DoubleSide, DynamicDrawUsage, LinearFilter, Mesh, PerspectiveCamera, PlaneGeometry, Scene,
  ShaderMaterial, Texture, Vector2, WebGLRenderer } from 'three';
import { spiralCamera } from './media-motion-spiral.js';
import { galleryFocal, galleryGrid, writeGalleryVertices } from './media-motion-gallery-surface.js';
import { focusKernel } from './media-motion-focus.js';

const vertexShader = `
uniform float bend;
varying vec2 cardUv;
void main() {
  cardUv = uv;
  vec3 point = position;
  if (abs(bend) > 0.0001) {
    float turn = point.x * bend;
    point.x = sin(turn) / bend;
    point.z = (cos(turn) - 1.0) / bend;
  }
  gl_Position = projectionMatrix * modelViewMatrix * vec4(point, 1.0);
}`;

const fragmentShader = `
uniform sampler2D picture;
uniform vec2 fit;
uniform float flip;
uniform float opacity;
uniform float shade;
uniform float liquid;
uniform float wavePhase;
uniform vec2 blurStep;
uniform float mist;
uniform bool hasPicture;
varying vec2 cardUv;
vec4 readPicture(vec2 uv) { return texture2D(picture, clamp(uv, 0.0, 1.0)); }
void main() {
  vec2 uv = (cardUv - 0.5) * fit + 0.5;
  uv.y = mix(uv.y, 1.0 - uv.y, flip);
  vec3 color = vec3(0.055, 0.066, 0.086);
  if (hasPicture && all(greaterThanEqual(uv, vec2(0.0))) && all(lessThanEqual(uv, vec2(1.0)))) {
    vec4 ink = readPicture(uv);
    if (blurStep.x > 0.0) {
      vec2 delta = blurStep;
      ${focusKernel(false)}
    }
    color = mix(color, ink.rgb, ink.a);
    color = mix(color, vec3(0.902, 0.937, 0.969), mist * ink.a);
  }
  float face = gl_FrontFacing ? 1.0 : 0.55;
  float crest = sin(cardUv.x * 7.0 + wavePhase + cardUv.y * 1.8);
  float glint = liquid * pow(max(0.0, crest), 24.0) * (0.08 + 0.18 * abs(cardUv.y * 2.0 - 1.0));
  gl_FragColor = vec4(color * shade * face + vec3(0.80, 0.88, 1.0) * glint, opacity);
}`;

let stage;
let unavailable = false;
function getStage() {
  if (unavailable) return null;
  if (stage) return stage.renderer.getContext().isContextLost() ? null : stage;
  try {
    const renderer = new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setClearColor(0, 0);
    const camera = new PerspectiveCamera(spiralCamera.fov, 1, .1, 50);
    camera.position.z = spiralCamera.distance;
    stage = { renderer, camera, geometry: new PlaneGeometry(1, 1, 24, 1), width: 0, height: 0 };
    return stage;
  } catch {
    unavailable = true;
    return null;
  }
}

export function makeSpiralView() {
  const scene = new Scene();
  const meshes = [];
  const textures = new Map();
  let generation = 0;
  let renderStage;
  function meshAt(index, geometry) {
    if (!meshes[index]) {
      const uniforms = {
        picture: { value: null }, hasPicture: { value: false }, bend: { value: 0 }, shade: { value: 1 },
        fit: { value: new Vector2(1, 1) }, flip: { value: 0 }, opacity: { value: 1 },
        liquid: { value: 0 }, wavePhase: { value: 0 },
        blurStep: { value: new Vector2() }, mist: { value: 0 },
      };
      const material = new ShaderMaterial({ uniforms, vertexShader, fragmentShader, transparent: true,
        side: DoubleSide, depthTest: false, depthWrite: false });
      const mesh = new Mesh(geometry, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = index;
      meshes[index] = mesh;
      scene.add(mesh);
    }
    return meshes[index];
  }
  function sourceTexture(item, source, renderer) {
    let slot = textures.get(item.clip);
    if (slot?.generation === generation) return slot;
    const image = source(item);
    if (!slot) {
      const texture = new Texture();
      texture.minFilter = LinearFilter;
      texture.generateMipmaps = false;
      slot = { texture };
      textures.set(item.clip, slot);
    }
    slot.generation = generation;
    slot.width = image?.videoWidth ?? image?.displayWidth ?? image?.width ?? 0;
    slot.height = image?.videoHeight ?? image?.displayHeight ?? image?.height ?? 0;
    slot.flip = typeof ImageBitmap === 'function' && image instanceof ImageBitmap ? 1 : 0;
    if (slot.width && slot.height) {
      const videoTime = image instanceof HTMLVideoElement ? image.getVideoPlaybackQuality?.().totalVideoFrames || image.currentTime : undefined;
      const stable = item.still || item.clip.kind === 'image';
      if (slot.texture.image !== image || (videoTime === undefined ? !stable : slot.videoTime !== videoTime)) {
        slot.texture.image = image;
        slot.videoTime = videoTime;
        slot.texture.needsUpdate = true;
        // A linked title can reuse a scratch canvas. Upload before preparing the next source.
        renderer.initTexture(slot.texture);
      }
    }
    return slot;
  }
  function clear() {
    for (const { texture } of textures.values()) texture.dispose();
    textures.clear();
    for (const mesh of meshes) {
      mesh.userData.galleryGeometry?.dispose();
      mesh.material.dispose();
    }
    meshes.length = 0;
    scene.clear();
  }

  return {
    draw(items, source, width, height) {
      const stage = getStage();
      if (!stage) return null;
      if (renderStage && renderStage !== stage) clear();
      renderStage = stage;
      const { renderer, camera, geometry } = stage;
      if (stage.width !== width || stage.height !== height) {
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        stage.width = width;
        stage.height = height;
      }
      generation++;
      for (const [index, item] of items.entries()) {
        const { panel } = item;
        const pose = panel.gallery ?? panel.spiral;
        const mesh = meshAt(index, geometry);
        const { uniforms } = mesh.material;
        const picture = sourceTexture(item, source, renderer);
        const cardWidth = pose.w ?? pose.width, cardHeight = cardWidth / panel.ratio;
        const fit = (panel.fit === 'contain' ? Math.min : Math.max)(cardWidth / picture.width, cardHeight / picture.height);
        uniforms.picture.value = picture.texture;
        uniforms.hasPicture.value = Boolean(picture.width && picture.height);
        if (uniforms.hasPicture.value) uniforms.fit.value.set(cardWidth / (picture.width * fit), cardHeight / (picture.height * fit));
        const radius = (panel.blurRadius || 0) * Math.min(cardWidth, cardHeight);
        uniforms.blurStep.value.set(radius / cardWidth * uniforms.fit.value.x, radius / cardHeight * uniforms.fit.value.y);
        uniforms.mist.value = panel.mist || 0;
        uniforms.flip.value = picture.flip;
        uniforms.bend.value = pose.bend ?? 0;
        uniforms.liquid.value = pose.warp === 'liquid' ? pose.strength : 0;
        uniforms.wavePhase.value = pose.phase ?? 0;
        uniforms.shade.value = pose.shade;
        uniforms.opacity.value = panel.opacity;
        mesh.material.depthTest = Boolean(panel.gallery);
        mesh.material.depthWrite = Boolean(panel.gallery && panel.opacity > .99);
        if (panel.gallery) {
          const [cols, rows] = galleryGrid(pose);
          let grid = mesh.userData.galleryGeometry;
          if (grid?.parameters.widthSegments !== cols || grid.parameters.heightSegments !== rows) {
            grid?.dispose();
            grid = mesh.userData.galleryGeometry = new PlaneGeometry(1, 1, cols, rows);
            grid.attributes.position.setUsage(DynamicDrawUsage);
          }
          writeGalleryVertices(pose, cols, rows, grid.attributes.position.array);
          grid.attributes.position.needsUpdate = true;
          mesh.geometry = grid;
          mesh.position.set(0, 0, 0);
          mesh.rotation.set(0, 0, 0);
          mesh.scale.setScalar(spiralCamera.distance / galleryFocal);
        } else {
          mesh.geometry = geometry;
          mesh.position.set(pose.x, pose.y, pose.z);
          mesh.rotation.set(0, pose.yaw, pose.roll, 'YXZ');
          mesh.scale.set(pose.width, cardHeight, pose.width);
        }
        mesh.visible = true;
      }
      for (let index = items.length; index < meshes.length; index++) meshes[index].visible = false;
      for (const [clip, slot] of textures) if (slot.generation !== generation) {
        slot.texture.dispose();
        textures.delete(clip);
      }
      renderer.render(scene, camera);
      return renderer.domElement;
    },
    close: clear,
  };
}
