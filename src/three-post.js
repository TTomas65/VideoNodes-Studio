// What cannot be drawn straight to the canvas: the glow of bright parts, glass that bends the
// layers beneath it, and the soft shadow on the floor. Everything keeps the transparency.
import * as THREE from 'three188';
import { HorizontalBlurShader } from 'three188/addons/shaders/HorizontalBlurShader.js';
import { VerticalBlurShader } from 'three188/addons/shaders/VerticalBlurShader.js';

const vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const pass = (fragmentShader, uniforms, options) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms,
  depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false, ...options });

const bright = () => pass(`uniform sampler2D map; uniform float threshold; varying vec2 vUv;
  void main() {
    vec4 c = texture2D(map, vUv);
    float level = max(c.r, max(c.g, c.b));
    gl_FragColor = vec4(c.rgb * smoothstep(threshold - 0.1, threshold + 0.4, level), 1.0);
  }`, { map: { value: null }, threshold: { value: 1 } });

const down = () => pass(`uniform sampler2D map; uniform vec2 texel; varying vec2 vUv;
  void main() {
    vec3 sum = texture2D(map, vUv + texel * vec2(-1.0, -1.0)).rgb + texture2D(map, vUv + texel * vec2(1.0, -1.0)).rgb
      + texture2D(map, vUv + texel * vec2(-1.0, 1.0)).rgb + texture2D(map, vUv + texel * vec2(1.0, 1.0)).rgb;
    gl_FragColor = vec4(sum * 0.25, 1.0);
  }`, { map: { value: null }, texel: { value: new THREE.Vector2() } });

const up = () => pass(`uniform sampler2D map; uniform vec2 texel; uniform float weight; varying vec2 vUv;
  void main() {
    vec3 sum = texture2D(map, vUv).rgb * 4.0
      + (texture2D(map, vUv + vec2(texel.x, 0.0)).rgb + texture2D(map, vUv - vec2(texel.x, 0.0)).rgb
        + texture2D(map, vUv + vec2(0.0, texel.y)).rgb + texture2D(map, vUv - vec2(0.0, texel.y)).rgb) * 2.0
      + texture2D(map, vUv + texel).rgb + texture2D(map, vUv - texel).rgb
      + texture2D(map, vUv + vec2(texel.x, -texel.y)).rgb + texture2D(map, vUv - vec2(texel.x, -texel.y)).rgb;
    gl_FragColor = vec4(sum / 16.0 * weight, 1.0);
  }`, { map: { value: null }, texel: { value: new THREE.Vector2() }, weight: { value: 1 } }, { blending: THREE.AdditiveBlending });

// Tone mapping and the screen's colour space, applied to the straight colour; the result is premultiplied.
const output = () => pass(`uniform sampler2D map; uniform sampler2D glow; uniform sampler2D mask; uniform float strength; uniform float masked;
  varying vec2 vUv;
  void main() {
    vec4 c = texture2D(map, vUv);
    vec3 light = texture2D(glow, vUv).rgb * strength;
    float halo = clamp(max(light.r, max(light.g, light.b)), 0.0, 1.0);
    float alpha = max(clamp(mix(c.a, texture2D(mask, vUv).a, masked), 0.0, 1.0), halo);
    vec3 color = c.rgb + light;
    gl_FragColor = vec4(alpha > 0.0001 ? color / max(alpha, mix(1.0, alpha, 1.0 - masked)) : vec3(0.0), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb * alpha, alpha);
  }`, { map: { value: null }, glow: { value: null }, mask: { value: null }, strength: { value: 0 }, masked: { value: 0 } }, { toneMapped: true });

const target = (width, height, options) => new THREE.WebGLRenderTarget(Math.max(1, width), Math.max(1, height),
  { type: THREE.HalfFloatType, depthBuffer: false, ...options });

export function makePost(renderer) {
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  const materials = { bright: bright(), down: down(), up: up(), output: output() };
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
  blank.needsUpdate = true;
  let size = '';
  let main = null;
  let mask = null;
  let mips = [];

  const draw = (material, into, clear = true) => {
    quad.material = material;
    renderer.setRenderTarget(into);
    const auto = renderer.autoClear;
    renderer.autoClear = clear;
    renderer.render(quad, camera);
    renderer.autoClear = auto;
  };

  function resize(width, height) {
    if (size === `${width}x${height}`) return;
    size = `${width}x${height}`;
    for (const item of [main, mask, ...mips]) item?.dispose();
    main = target(width, height, { depthBuffer: true, samples: 4 });
    mask = target(width, height, { depthBuffer: true, samples: 4, type: THREE.UnsignedByteType });
    mips = [];
    for (let level = 1; level <= 6 && Math.min(width, height) >> level >= 4; level++) mips.push(target(width >> level, height >> level));
  }

  function bloom(threshold) {
    materials.bright.uniforms.map.value = main.texture;
    materials.bright.uniforms.threshold.value = threshold;
    draw(materials.bright, mips[0]);
    for (let level = 1; level < mips.length; level++) {
      materials.down.uniforms.map.value = mips[level - 1].texture;
      materials.down.uniforms.texel.value.set(0.5 / mips[level].width, 0.5 / mips[level].height);
      draw(materials.down, mips[level]);
    }
    for (let level = mips.length - 2; level >= 0; level--) {
      materials.up.uniforms.map.value = mips[level + 1].texture;
      materials.up.uniforms.texel.value.set(1 / mips[level + 1].width, 1 / mips[level + 1].height);
      materials.up.uniforms.weight.value = 0.85;
      draw(materials.up, mips[level], false);
    }
    return mips[0].texture;
  }

  /**
   * `background` is what lies beneath, for glass to bend; the block's own shape then cuts it out
   * again, so only the objects remain.
   */
  function render(scene, view, { width, height, strength, threshold, background }) {
    resize(width, height);
    if (background) {
      // The shape of the objects: glass counts as solid here.
      const glass = [];
      scene.traverse((item) => {
        for (const material of [item.material].flat()) if (material?.transmission > 0) glass.push([material, material.transmission]);
      });
      for (const [material] of glass) material.transmission = 0;
      renderer.setRenderTarget(mask);
      renderer.clear();
      renderer.render(scene, view);
      for (const [material, transmission] of glass) material.transmission = transmission;
      scene.background = background;
    }
    renderer.setRenderTarget(main);
    renderer.clear();
    renderer.render(scene, view);
    scene.background = null;
    const uniforms = materials.output.uniforms;
    uniforms.map.value = main.texture;
    uniforms.glow.value = strength > 0 && mips.length ? bloom(threshold) : blank;
    uniforms.strength.value = strength;
    uniforms.mask.value = background ? mask.texture : blank;
    uniforms.masked.value = background ? 1 : 0;
    draw(materials.output, null);
  }

  return { render };
}

// ── soft contact shadow ──
const shadowSize = 512;

export function makeShadows(renderer) {
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const depth = new THREE.MeshDepthMaterial();
  depth.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );',
      'gl_FragColor = vec4( vec3( 0.0 ), ( 1.0 - fragCoordZ ) );');
  };
  depth.depthTest = false;
  depth.depthWrite = false;
  const blurs = [HorizontalBlurShader, VerticalBlurShader].map((shader) => new THREE.ShaderMaterial({
    ...shader, uniforms: THREE.UniformsUtils.clone(shader.uniforms), depthTest: false, blending: THREE.NoBlending }));
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  function blur(shadow, amount) {
    for (const [index, material] of blurs.entries()) {
      const [from, to] = index ? [shadow.spare, shadow.target] : [shadow.target, shadow.spare];
      material.uniforms.tDiffuse.value = from.texture;
      material.uniforms[index ? 'v' : 'h'].value = amount / 256;
      quad.material = material;
      renderer.setRenderTarget(to);
      renderer.clear();
      renderer.render(quad, flat);
    }
  }

  /** Gives every requested shadow its plane in the scene. */
  function prepare(scene, shadows) {
    for (const shadow of shadows) {
      shadow.target = new THREE.WebGLRenderTarget(shadowSize, shadowSize);
      shadow.spare = new THREE.WebGLRenderTarget(shadowSize, shadowSize);
      const geometry = new THREE.PlaneGeometry(shadow.size, shadow.size).rotateX(Math.PI / 2);
      const plane = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: shadow.target.texture, transparent: true,
        opacity: shadow.opacity, depthWrite: false, toneMapped: false }));
      plane.position.y = shadow.y;
      plane.scale.y = -1;
      plane.renderOrder = -1;
      plane.userData.shadow = true;
      shadow.plane = plane;
      scene.add(plane);
    }
  }

  function render(scene, shadows) {
    for (const shadow of shadows) {
      const half = shadow.size / 2;
      Object.assign(camera, { left: -half, right: half, top: half, bottom: -half, near: 0, far: shadow.height });
      camera.position.set(shadow.plane.position.x, shadow.y, shadow.plane.position.z);
      camera.rotation.set(Math.PI / 2, 0, 0);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      const hidden = [];
      scene.traverse((item) => { if (item.userData.shadow && item.visible) { item.visible = false; hidden.push(item); } });
      scene.overrideMaterial = depth;
      renderer.setRenderTarget(shadow.target);
      renderer.clear();
      renderer.render(scene, camera);
      scene.overrideMaterial = null;
      for (const item of hidden) item.visible = true;
      blur(shadow, shadow.blur);
      blur(shadow, shadow.blur * 0.4);
    }
    renderer.setRenderTarget(null);
  }

  function dispose(shadows) {
    for (const shadow of shadows) {
      shadow.target?.dispose();
      shadow.spare?.dispose();
      shadow.plane?.geometry.dispose();
      shadow.plane?.material.dispose();
    }
  }

  return { prepare, render, dispose };
}
