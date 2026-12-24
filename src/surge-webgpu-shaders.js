import { surgeOriginal } from '#surge-original';

export const surgeMaxSteps = 48;
export const surgeNativeAvailable = Boolean(surgeOriginal);

function lightUniforms(source, block, variable) {
  const end = source.indexOf('}', source.indexOf(`struct ${block} {`));
  return (source.slice(0, end) + '  keyDirection: vec4f,\n  rimDirection: vec4f,\n' + source.slice(end))
    .replace(/^const (?:KEY|RIM)_LIGHT_DIR = .*;\n/gm, '')
    .replaceAll('KEY_LIGHT_DIR', `${variable}.keyDirection.xyz`)
    .replaceAll('RIM_LIGHT_DIR', `${variable}.rimDirection.xyz`);
}

export function surgeShaderSources(resolution) {
  const sources = { ...surgeOriginal };
  for (const name of ['grain_step', 'grain_light', 'grain_soften', 'grain_shade']) {
    sources[name] = sources[name].replace('128u;', `${resolution}u;`)
      .replace('2097152u;', `${resolution ** 3}u;`)
      .replace('const SOFT_RES: u32 = 64u;', `const SOFT_RES: u32 = ${resolution / 2}u;`);
  }
  sources.grain_init = lightUniforms(sources.grain_init, 'SimUniforms', 'sim')
    .replace('return -2.3 + rightWave', 'return -2.3 + sim.keyDirection.w * (rightWave')
    .replace('+ ripple - trough;', '+ ripple - trough);')
    .replace('if (role < 0.0005)', 'if (role < 0.0005 * sim.flow.w)')
    .replace('else if (role < 0.001)', 'else if (role < 0.0005 * (1.0 + sim.flow.w))');

  // Integrate several original, independent particle steps before populating
  // the light grids. A long seek can restart without drawing every missed frame.
  sources.grain_step = lightUniforms(sources.grain_step, 'SimUniforms', 'sim')
    .replace('  rimDirection: vec4f,\n}', `  rimDirection: vec4f,
  pointerTiming: vec4f,
  pointerPath: array<vec4f, ${surgeMaxSteps}>,
}`)
    .replace('  let time = sim.timeDt.x;\n', '')
    .replace('  var pos = g.pos.xyz;', `  for (var k = 0u; k < u32(sim.rimDirection.w); k++) {
  let time = sim.timeDt.x + f32(k) * sim.pointerTiming.x;
  var pos = g.pos.xyz;`)
    .replace('let pointer = sim.pointerOrigin.w;', 'let pointer = sim.pointerPath[k].w;')
    .replace('let rd = sim.pointerDir.xyz;', 'let rd = sim.pointerPath[k].xyz;')
    .replace('let reach = 2.6;', 'let reach = sim.pointerOrigin.w;')
    .replace('let falloff = exp(-dist * dist * 0.9) - exp(-reach * reach * 0.9);',
      'let decay = 6.084 / (reach * reach);\n        let falloff = exp(-dist * dist * decay) - exp(-6.084);')
    .replace('  grains[index] = Grain(vec4f(pos, radius), vec4f(vel, g.vel.w), g.home);', `  g = Grain(vec4f(pos, radius), vec4f(vel, g.vel.w), g.home);
  }
  grains[index] = g;
  let pos = g.pos.xyz;`);
  for (const name of ['grain_shade', 'grains']) sources[name] = lightUniforms(sources[name], 'LookUniforms', 'look');
  sources.sky = sources.sky.replace(/^const KEY_LIGHT_DIR = .*;\n/m, '').replaceAll('KEY_LIGHT_DIR', 'cam.material.xyz');
  return sources;
}
