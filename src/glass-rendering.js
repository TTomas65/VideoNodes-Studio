import { BackSide, CustomBlending, OneFactor, OneMinusSrcAlphaFactor, SrcAlphaFactor } from 'three';

const reflections = /* glsl */`
float glassSoftbox(vec3 ray, vec3 direction, vec2 extent, float softness) {
  direction = normalize(direction);
  vec3 horizontal = normalize(cross(vec3(0.0, 1.0, 0.0), direction));
  vec3 vertical = cross(direction, horizontal);
  float facing = dot(ray, direction);
  vec2 offset = abs(vec2(dot(ray, horizontal), dot(ray, vertical))) / max(0.001, facing);
  vec2 falloff = smoothstep(extent - softness, extent + softness, offset);
  return step(0.01, facing) * (1.0 - falloff.x) * (1.0 - falloff.y);
}
`;

export function attachGlassFinish(shader, { rear = false, studio = false, transmissionOnly = false } = {}) {
  const reflection = /* glsl */`
    float glassAngle = clamp(dot(geometry.viewDir, geometry.normal), 0.0, 1.0);
    float glassEdge = pow(1.0 - glassAngle, 2.6);
    vec3 glassRay = inverseTransformDirection(reflect(-geometry.viewDir, geometry.normal), viewMatrix);
    ${studio ? 'glassRay = studioInverseRotation * glassRay;' : ''}
    float glassEnergy = ${studio ? 'studioAmount(glassRay)' : '1.0'};
    float softGlass = 0.035 + material.roughness * 0.13;
    float studioStrip = glassSoftbox(glassRay, vec3(-0.49, 0.29, 1.0), vec2(0.07, 0.48), softGlass);
    float topStrip = glassSoftbox(glassRay, vec3(0.2, 0.75, 0.9), vec2(0.38, 0.055), softGlass);
    float rimStrip = glassSoftbox(glassRay, vec3(0.95, 0.18, 0.73), vec2(0.035, 0.29), softGlass);
    vec3 glassStrip = glassEnergy * (vec3(1.0, 0.95, 0.88) * (studioStrip * 1.2 + topStrip * 1.15)
      + vec3(0.73, 0.87, 1.0) * rimStrip * 1.25) * (0.32 + glassEdge * 0.68);
    vec3 glassSpecular = totalSpecular + glassStrip;
    #ifdef USE_CLEARCOAT
      glassSpecular += clearcoatSpecular * clearcoat;
    #endif
    float glassGlint = 1.0 - exp(-1.35 * dot(glassSpecular, vec3(0.2126, 0.7152, 0.0722)));
  `;
  const frontOutput = /* glsl */`
    #ifdef USE_TRANSMISSION
      // The sampled alpha includes the far surface. Keep reflection visible over an empty backdrop as well.
      float glassCoverage = 0.07 + glassEdge * 0.59 + glassGlint * 0.58;
      float glassAlpha = mix(transmissionAlpha, 1.0, clamp(glassCoverage, 0.0, 1.0));
      gl_FragColor = vec4(outgoingLight + glassStrip, glassAlpha);
    #else
      float glassCoverage = clamp(glassEdge * 0.56 + glassGlint * 0.68, 0.0, 1.0);
      float glassAlpha = mix(diffuseColor.a, 1.0, glassCoverage);
      gl_FragColor = vec4(totalDiffuse * 0.54 + glassSpecular + totalEmissiveRadiance, glassAlpha);
    #endif
  `;
  const rearOutput = /* glsl */`
    float glassAlpha = clamp(0.045 + glassEdge * 0.47 + glassGlint * 0.28, 0.0, 0.64);
    gl_FragColor = vec4(diffuseColor.rgb * 0.17 + glassSpecular * 0.53, glassAlpha);
  `;
  const output = reflection + (rear ? rearOutput : frontOutput);
  shader.fragmentShader = reflections + shader.fragmentShader.replace('#include <output_fragment>',
    transmissionOnly ? '#ifdef USE_TRANSMISSION\n' + output + '\n#else\n#include <output_fragment>\n#endif' : output);
}

export function makeGlassInterior(front) {
  const rear = front.clone();
  // Render after the opaque backdrop and include these blended back faces in the refraction buffer.
  rear.transmission = 0;
  rear.transparent = false;
  rear.premultipliedAlpha = false;
  rear.side = BackSide;
  rear.depthWrite = false;
  rear.blending = CustomBlending;
  rear.blendSrc = SrcAlphaFactor;
  rear.blendDst = OneMinusSrcAlphaFactor;
  rear.blendSrcAlpha = OneFactor;
  rear.blendDstAlpha = OneMinusSrcAlphaFactor;
  return rear;
}
