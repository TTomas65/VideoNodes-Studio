import {
  DoubleSide, Matrix3, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2, WebGLRenderTarget,
} from 'three';
import { grainClip, grainFragmentHeader, grainSweepUniforms, grainVertexHeader, grainVertexPosition } from './text3d-grains';

const screenVertex = /* glsl */`
  varying vec2 uvOnScreen;
  void main() {
    uvOnScreen = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export function makeText3DShadow() {
  const mask = new WebGLRenderTarget(1, 1, { depthBuffer: false });
  const scratch = new WebGLRenderTarget(1, 1, { depthBuffer: false });
  const projection = new ShaderMaterial({
    side: DoubleSide, depthTest: false, depthWrite: false,
    uniforms: { ...grainSweepUniforms, grainMaterialRow: { value: -1 }, plane: { value: 0 }, slope: { value: new Vector2() },
      wireMask: { value: null }, wireMatrix: { value: new Matrix3() }, wireCutoff: { value: 0 } },
    vertexShader: grainVertexHeader + /* glsl */`
      uniform float plane;
      uniform vec2 slope;
      uniform mat3 wireMatrix;
      varying vec2 wireUV;
      void main() {
        ${grainVertexPosition}
        wireUV = (wireMatrix * vec3(uv, 1.0)).xy;
        vec4 world = modelMatrix * vec4(position, 1.0);
        world.xy += slope * max(0.0, world.z - plane);
        world.z = plane;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: grainFragmentHeader + /* glsl */`
      uniform sampler2D wireMask;
      uniform float wireCutoff;
      varying vec2 wireUV;
      void main() {
        ${grainClip}
        if (wireCutoff > 0.0 && texture2D(wireMask, wireUV).a < wireCutoff) discard;
        gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
      }
    `,
  });
  projection.onBeforeRender = (_renderer, _scene, _camera, _geometry, object, group) => {
    const row = object.userData.row;
    if (grainSweepUniforms.grainActiveRow.value >= 0 && projection.uniforms.grainMaterialRow.value !== row) {
      projection.uniforms.grainMaterialRow.value = row;
      projection.uniformsNeedUpdate = true;
    }
    const material = object.material[group.materialIndex];
    const { wireMask, wireMatrix, wireCutoff } = projection.uniforms;
    const map = material.alphaTest > 0 ? material.map : null;
    if (wireMask.value === map && wireCutoff.value === (map ? material.alphaTest : 0)) return;
    wireMask.value = map;
    if (map) wireMatrix.value.copy(map.matrix);
    wireCutoff.value = map ? material.alphaTest : 0;
    projection.uniformsNeedUpdate = true;
  };
  const blur = new ShaderMaterial({
    depthTest: false, depthWrite: false,
    vertexShader: screenVertex,
    uniforms: { source: { value: mask.texture }, offset: { value: new Vector2() } },
    fragmentShader: /* glsl */`
      uniform sampler2D source;
      uniform vec2 offset;
      varying vec2 uvOnScreen;
      void main() {
        float coverage = texture2D(source, uvOnScreen).a * 0.227027;
        coverage += (texture2D(source, uvOnScreen + offset * 1.384615).a
                   + texture2D(source, uvOnScreen - offset * 1.384615).a) * 0.316216;
        coverage += (texture2D(source, uvOnScreen + offset * 3.230769).a
                   + texture2D(source, uvOnScreen - offset * 3.230769).a) * 0.070270;
        gl_FragColor = vec4(0.0, 0.0, 0.0, coverage);
      }
    `,
  });
  const composite = new ShaderMaterial({
    depthTest: false, depthWrite: false,
    vertexShader: screenVertex,
    uniforms: { source: { value: mask.texture }, opacity: { value: 0 } },
    fragmentShader: /* glsl */`
      uniform sampler2D source;
      uniform float opacity;
      varying vec2 uvOnScreen;
      void main() {
        gl_FragColor = vec4(0.0, 0.0, 0.0, texture2D(source, uvOnScreen).a * opacity);
      }
    `,
  });
  const screen = new Scene();
  const quad = new Mesh(new PlaneGeometry(2, 2), composite);
  quad.frustumCulled = false;
  screen.add(quad);
  const flatCamera = new OrthographicCamera();

  return function cast(renderer, scene, camera, width, height, shift, planeDepth, shadow, originZ) {
    const spread = shadow.softness / 200;
    // At higher softness the downsampled mask keeps the Gaussian taps adjacent.
    const ratio = Math.min(1, 1280 / Math.max(width, height), spread ? 1 / (spread * height) : 1);
    const w = Math.max(1, Math.round(width * ratio));
    const h = Math.max(1, Math.round(height * ratio));
    const angle = shadow.angle * Math.PI / 180;
    projection.uniforms.plane.value = originZ - planeDepth;
    projection.uniforms.slope.value.set(Math.cos(angle), -Math.sin(angle)).multiplyScalar(shift / planeDepth);
    mask.setSize(w, h);
    renderer.setRenderTarget(mask);
    scene.overrideMaterial = projection;
    try { renderer.render(scene, camera); }
    finally { scene.overrideMaterial = null; renderer.setRenderTarget(null); }

    if (spread > 0) {
      scratch.setSize(w, h);
      quad.material = blur;
      try {
        blur.uniforms.source.value = mask.texture;
        blur.uniforms.offset.value.set(spread * h / w, 0);
        renderer.setRenderTarget(scratch);
        renderer.render(screen, flatCamera);
        blur.uniforms.source.value = scratch.texture;
        blur.uniforms.offset.value.set(0, spread);
        renderer.setRenderTarget(mask);
        renderer.render(screen, flatCamera);
      } finally { renderer.setRenderTarget(null); }
    }

    quad.material = composite;
    composite.uniforms.opacity.value = shadow.opacity / 100;
    renderer.render(screen, flatCamera);
  };
}
