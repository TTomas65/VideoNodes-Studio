import { Color, Euler, MathUtils, Matrix3, Matrix4, ShaderChunk } from 'three';
import { attachGrainSweep } from './text3d-grains';

const studioRotation = new Euler(0, 0, 0, 'YXZ');
const studioMatrix = new Matrix4();
const studioUniforms = {
  studioInverseRotation: { value: new Matrix3() },
  studioStrength: { value: 1 },
  studioDirected: { value: 0 },
};

const studioEnvironment = /* glsl */`
uniform mat3 studioInverseRotation;
uniform float studioStrength;
uniform float studioDirected;

float studioAmount(vec3 direction) {
  return studioStrength * mix(1.0, smoothstep(0.0, 0.4, direction.z), studioDirected);
}
` + ShaderChunk.envmap_physical_pars_fragment
  .replace('vec4 envMapColor = textureCubeUV( envMap, worldNormal, 1.0 );',
    'worldNormal = studioInverseRotation * worldNormal; vec4 envMapColor = textureCubeUV( envMap, worldNormal, 1.0 );')
  .replace('return PI * envMapColor.rgb * envMapIntensity;',
    'return PI * envMapColor.rgb * envMapIntensity * studioAmount(worldNormal);')
  .replace('vec4 envMapColor = textureCubeUV( envMap, reflectVec, roughness );',
    'reflectVec = studioInverseRotation * reflectVec; vec4 envMapColor = textureCubeUV( envMap, reflectVec, roughness );')
  .replace('return envMapColor.rgb * envMapIntensity;',
    'return envMapColor.rgb * envMapIntensity * studioAmount(reflectVec);');

export function attachStudioLight(material, row = -1) {
  if (material.userData.wireGrid) {
    material.onBeforeCompile = (shader) => attachGrainSweep(shader, row);
    return;
  }
  const glass = material.transparent;
  const tint = material.userData.highlight;
  const highlight = tint && new Color(tint).convertSRGBToLinear();
  material.customProgramCacheKey = () => `studio-${glass ? 'glass' : highlight ? 'paint' : 'solid'}`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, studioUniforms);
    attachGrainSweep(shader, row);
    shader.fragmentShader = shader.fragmentShader.replace('#include <envmap_physical_pars_fragment>', studioEnvironment);
    if (highlight) {
      shader.uniforms.paintHighlight = { value: highlight };
      shader.fragmentShader = 'uniform vec3 paintHighlight;\n' + shader.fragmentShader.replace('#include <lights_physical_fragment>', /* glsl */`
        vec3 paintNormal = inverseTransformDirection(normal, viewMatrix);
        float grazingTint = 1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0);
        float paintShift = pow(clamp(0.52 + paintNormal.y * 0.48, 0.0, 1.0), 2.2);
        diffuseColor.rgb = mix(diffuseColor.rgb, paintHighlight, paintShift * (0.32 + grazingTint * 0.68));
        #include <lights_physical_fragment>
      `);
    }
    if (glass) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <output_fragment>', /* glsl */`
        float glassFresnel = pow(1.0 - clamp(abs(dot( normal, geometry.viewDir )), 0.0, 1.0), 2.5);
        diffuseColor.a = mix(diffuseColor.a, 0.94, glassFresnel);
        #include <output_fragment>
      `);
    }
  };
}

export function setStudioLight(fill, { tilt, turn, intensity, directed }) {
  studioRotation.set(MathUtils.degToRad(tilt), MathUtils.degToRad(turn), 0);
  studioUniforms.studioInverseRotation.value.setFromMatrix4(studioMatrix.makeRotationFromEuler(studioRotation)).transpose();
  studioUniforms.studioStrength.value = intensity;
  studioUniforms.studioDirected.value = Number(Boolean(directed));
  fill.position.set(0, 1, 0).applyEuler(studioRotation);
  fill.intensity = directed ? 0 : .6 * intensity;
}

export const ENVIRONMENTS = {
  studio: {
    sky: { bottom: [0.05, 0.05, 0.056], horizon: [0.05, 0.055, 0.065], top: [0.02, 0.022, 0.028] },
    lights: [
      { pos: [0, 9, 2], size: [9, 0.2, 6], color: [1, 1, 1], intensity: 9 },
      { pos: [-8, 2.5, 4], size: [0.2, 6, 4], color: [1, 0.93, 0.82], intensity: 12 },
      { pos: [8, 3, -1], size: [0.2, 7, 3], color: [0.75, 0.86, 1], intensity: 10 },
      // nagy elülső derítő kártya: ezt tükrözik a betűk előlapjai
      { pos: [0, 0.5, 10], size: [16, 8, 0.2], color: [1, 0.95, 0.88], intensity: 1.5 },
      { pos: [0, 2, -9], size: [10, 3, 0.2], color: [1, 0.8, 0.6], intensity: 5 },
    ],
    key: { color: '#fff4e6', intensity: 1.1, pos: [-4, 7, 6] },
    rim: { color: '#9fc4ff', intensity: 0.8, pos: [5, 4, -6] },
  },
  sunset: {
    sky: { bottom: [0.3, 0.14, 0.07], horizon: [2.2, 0.75, 0.22], top: [0.05, 0.1, 0.32] },
    lights: [
      { pos: [-10, 1.6, -3], size: [0.2, 2.6, 2.6], color: [1, 0.62, 0.25], intensity: 18 },
      { pos: [6, 6, 5], size: [5, 0.2, 4], color: [0.6, 0.75, 1], intensity: 3 },
      { pos: [9, 1, 4], size: [0.2, 3, 5], color: [1, 0.45, 0.55], intensity: 5 },
      { pos: [0, 0.5, 10], size: [16, 8, 0.2], color: [1, 0.7, 0.45], intensity: 0.9 },
    ],
    key: { color: '#ffb070', intensity: 1.3, pos: [-6, 3, 4] },
    rim: { color: '#6fa0ff', intensity: 0.9, pos: [5, 5, -5] },
  },
  cyber: {
    sky: { bottom: [0.004, 0.004, 0.012], horizon: [0.03, 0.01, 0.07], top: [0.004, 0.006, 0.02] },
    lights: [
      { pos: [-9, 3, 2], size: [0.2, 1.2, 12], color: [1, 0.1, 0.75], intensity: 9 },
      { pos: [9, 3, 2], size: [0.2, 1.2, 12], color: [0.1, 0.85, 1], intensity: 12 },
      { pos: [0, 8, 0], size: [12, 0.2, 0.8], color: [1, 1, 1], intensity: 8 },
      { pos: [0, 0.5, 10], size: [16, 8, 0.2], color: [0.55, 0.3, 1], intensity: 0.7 },
      { pos: [0, 2, -9], size: [12, 2, 0.2], color: [1, 0.2, 0.5], intensity: 6 },
    ],
    key: { color: '#ff4fd8', intensity: 0.9, pos: [-5, 5, 5] },
    rim: { color: '#38d6ff', intensity: 1.2, pos: [5, 4, -5] },
  },
  gallery: {
    sky: { bottom: [0.2, 0.2, 0.22], horizon: [0.5, 0.5, 0.53], top: [0.7, 0.7, 0.74] },
    lights: [
      { pos: [0, 9, 0], size: [14, 0.2, 14], color: [1, 1, 1], intensity: 2.2 },
      { pos: [-9, 3, 3], size: [0.2, 8, 8], color: [0.05, 0.05, 0.06], intensity: 1 },
      { pos: [9, 3, 3], size: [0.2, 8, 8], color: [0.05, 0.05, 0.06], intensity: 1 },
      { pos: [0, 3, -9], size: [10, 5, 0.2], color: [0.08, 0.08, 0.1], intensity: 1 },
    ],
    key: { color: '#ffffff', intensity: 0.9, pos: [-3, 8, 6] },
    rim: { color: '#ffffff', intensity: 0.6, pos: [4, 5, -6] },
  },
  space: {
    sky: { bottom: [0.0, 0.0, 0.004], horizon: [0.01, 0.012, 0.03], top: [0.0, 0.0, 0.01] },
    lights: [
      { pos: [-8, 5, 5], size: [0.2, 3, 3], color: [1, 0.97, 0.9], intensity: 60 },
      { pos: [9, 1, -4], size: [0.2, 4, 6], color: [0.35, 0.5, 1], intensity: 14 },
      { pos: [0, -6, 3], size: [8, 0.2, 5], color: [0.5, 0.2, 0.9], intensity: 3 },
      { pos: [3, 9, -2], size: [2, 0.2, 2], color: [1, 1, 1], intensity: 10 },
      { pos: [0, 0.5, 10], size: [14, 7, 0.2], color: [0.5, 0.6, 1], intensity: 0.35 },
    ],
    key: { color: '#ffffff', intensity: 1.4, pos: [-6, 5, 6] },
    rim: { color: '#5f8dff', intensity: 1.0, pos: [6, 3, -5] },
  },
};
