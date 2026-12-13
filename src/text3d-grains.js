import { BufferGeometry, Color, Float32BufferAttribute, Matrix4, Points, ShaderMaterial, Vector2 } from 'three';

export const grainSweepUniforms = {
  grainProgress: { value: 0 }, grainDirection: { value: new Vector2(1, 0) },
  grainSpan: { value: 1 }, grainRootInverse: { value: new Matrix4() },
  grainActiveRow: { value: -1 }, grainCenter: { value: new Vector2() },
};

const sweepUniforms = /* glsl */`
uniform float grainProgress;
uniform vec2 grainDirection;
uniform float grainSpan;
uniform vec2 grainCenter;
`;

const releaseFunction = /* glsl */`
float grainRelease(vec2 location) {
  location -= grainCenter;
  vec2 across = vec2(-grainDirection.y, grainDirection.x);
  float band = dot(location, across);
  float rough = 0.058 * sin(band * 21.0) + 0.027 * sin(61.0 * band + 1.3);
  return 0.68 * clamp(0.5 + (dot(location, grainDirection) + rough) / (grainSpan + 0.18), 0.0, 1.0);
}
`;

export const grainVertexHeader = /* glsl */`
uniform float grainProgress;
uniform mat4 grainRootInverse;
varying vec2 grainLocation;
`;
export const grainVertexPosition = /* glsl */`
grainLocation = vec2(0.0);
if (grainProgress > 0.0) grainLocation = (grainRootInverse * modelMatrix * vec4(position, 1.0)).xy;
`;
export const grainFragmentHeader = sweepUniforms + 'uniform float grainActiveRow; uniform float grainMaterialRow; varying vec2 grainLocation;\n' + releaseFunction;
export const grainClip = `if (grainProgress > 0.0 && (grainActiveRow < 0.0 || grainActiveRow == grainMaterialRow) &&
  grainProgress >= grainRelease(grainLocation)) discard;`;

export function attachGrainSweep(shader, row) {
  Object.assign(shader.uniforms, grainSweepUniforms);
  shader.uniforms.grainMaterialRow = { value: row };
  shader.vertexShader = grainVertexHeader + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${grainVertexPosition}`);
  shader.fragmentShader = grainFragmentHeader + shader.fragmentShader.replace('#include <clipping_planes_fragment>',
    `#include <clipping_planes_fragment>\n${grainClip}`);
}

function surfaceTriangles(geometry) {
  const vertices = geometry.attributes.position.array;
  const index = geometry.index.array;
  const triangles = [];
  let total = 0;
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3;
    const ux = vertices[b] - vertices[a], uy = vertices[b + 1] - vertices[a + 1], uz = vertices[b + 2] - vertices[a + 2];
    const vx = vertices[c] - vertices[a], vy = vertices[c + 1] - vertices[a + 1], vz = vertices[c + 2] - vertices[a + 2];
    const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    if (area <= 1e-8) continue;
    total += area;
    triangles.push({ a, b, c, end: total });
  }
  return { vertices, triangles, total };
}

function triangleAt(triangles, area) {
  let low = 0, high = triangles.length - 1;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (triangles[middle].end <= area) low = middle + 1;
    else high = middle;
  }
  return triangles[low];
}

function grainGeometry(letters) {
  const cache = new Map();
  const surfaces = letters.map((letter) => {
    if (!cache.has(letter.geometry)) cache.set(letter.geometry, surfaceTriangles(letter.geometry));
    return cache.get(letter.geometry);
  });
  const total = surfaces.reduce((sum, surface) => sum + surface.total, 0);
  const budget = Math.min(14000, Math.max(2200, letters.length * 570));
  const positions = [], seeds = [];
  let seed = 0xe7d5197a;
  function random() {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  }
  for (const [index, letter] of letters.entries()) {
    const { triangles, vertices, total: area } = surfaces[index];
    const count = total > 0 ? Math.round(budget * area / total) : 0;
    for (let i = 0; i < count; i++) {
      const { a, b, c } = triangleAt(triangles, random() * area);
      const radius = Math.sqrt(random());
      const q = random() * radius, p = radius - q, o = 1 - radius;
      positions.push(letter.x + o * vertices[a] + p * vertices[b] + q * vertices[c],
        letter.y + o * vertices[a + 1] + p * vertices[b + 1] + q * vertices[c + 1],
        o * vertices[a + 2] + p * vertices[b + 2] + q * vertices[c + 2]);
      seeds.push(random(), random(), random());
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('grainSeed', new Float32BufferAttribute(seeds, 3));
  return geometry;
}

export function makeText3DGrains(letters) {
  const geometry = grainGeometry(letters);
  const uniforms = { ...grainSweepUniforms, tint: { value: new Color() }, force: { value: 1 },
    density: { value: 1 }, pointSize: { value: 1 }, cameraDistance: { value: 1 } };
  const material = new ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, toneMapped: false,
    vertexShader: sweepUniforms + releaseFunction + /* glsl */`
      attribute vec3 grainSeed;
      uniform mat4 grainRootInverse;
      uniform float force;
      uniform float density;
      uniform float pointSize;
      uniform float cameraDistance;
      varying float dustAlpha;
      varying float sparkle;

      void main() {
        float life = 0.21 + grainSeed.z * 0.29;
        vec2 glyphLocation = (grainRootInverse * modelMatrix * vec4(position, 1.0)).xy;
        float age = (grainProgress - grainRelease(glyphLocation)) / life;
        float flight = clamp(age, 0.0, 1.0);
        vec2 lateral = vec2(-grainDirection.y, grainDirection.x);
        vec3 location = position;
        float wind = (0.25 + 1.25 * grainSeed.x) * flight * (0.5 + flight * 0.5);
        float curl = 0.19 * (sin(grainSeed.y * 6.28 + flight * 5.2) - sin(grainSeed.y * 6.28));
        location.xy += force * (-grainDirection * wind + lateral * (curl + (grainSeed.y - 0.5) * flight * 0.7));
        location.y -= force * flight * flight * 0.24;
        location.z += force * (grainSeed.z - 0.35) * flight * 0.60;
        vec4 view = modelViewMatrix * vec4(location, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(pointSize * (0.65 + 0.76 * grainSeed.y) * (1.0 - 0.4 * flight) * cameraDistance / max(0.1, -view.z), 1.0, 12.0);
        dustAlpha = (age < 0.0 || age > 1.0 || grainSeed.z > density) ? 0.0 :
          smoothstep(0.0, 0.055, age) * pow(1.0 - flight, 0.95) * (1.0 - smoothstep(0.82, 1.0, grainProgress));
        sparkle = grainSeed.x;
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 tint;
      varying float dustAlpha;
      varying float sparkle;
      void main() {
        float radius = length(gl_PointCoord - 0.5);
        float coverage = 1.0 - smoothstep(0.22, 0.5, radius);
        if (coverage * dustAlpha < 0.015) discard;
        vec3 color = mix(tint, vec3(1.0, 0.91, 0.76), 0.10 + sparkle * 0.46);
        gl_FragColor = vec4(color, coverage * dustAlpha * (0.58 + sparkle * 0.42));
        #include <encodings_fragment>
      }
    `,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  return {
    points, uniforms,
    dispose() { geometry.dispose(); material.dispose(); },
  };
}
