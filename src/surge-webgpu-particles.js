import { surgeSimulationSettings, writeSurgeLook } from './surge-webgpu-look';
import { autoSurgePointer, manualSurgePointer } from './surge-pointer';
import { surgeMaxSteps } from './surge-webgpu-shaders';

const dt = 1 / 60;
const grainBytes = 48;
const lightCount = 3;
const groupSize = 256;
const grainCapacity = 2;
const view = (texture) => texture.createView();
const buffer = (resource) => ({ buffer: resource });

export function makeSurgeParticles(device, pipelines, camera, lightResolution, software) {
  const softResolution = lightResolution / 2;
  const queue = device.queue;
  const uniform = (label, floats) => device.createBuffer({ label, size: floats * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const storage = (label, bytes, clear = false) => device.createBuffer({
    label, size: bytes, usage: GPUBufferUsage.STORAGE | (clear ? GPUBufferUsage.COPY_DST : 0),
  });
  const bind = (pipeline, resources) => device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: resources.map((resource, binding) => ({ binding, resource })),
  });
  const pathOffset = 28;
  const uniformData = new Float32Array(pathOffset + surgeMaxSteps * 4);
  const look = new Float32Array(40);
  const simulation = uniform('Surge simulation', uniformData.length);
  const lighting = uniform('Surge lighting', look.length);
  const counts = storage('Surge light grid densities', 4 * lightCount * lightResolution ** 3, true);
  const grid = (label, size) => Array.from({ length: lightCount }, (_, index) => device.createTexture({
    label: `${label} ${index}`, size: [size, size, size], dimension: '3d', format: 'rgba16float',
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
  }));
  const lightGrids = grid('Surge optical depth', lightResolution);
  const softGrids = grid('Surge filtered optical depth', softResolution);
  const sampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear' });
  const lightGroup = bind(pipelines.grain_light, [buffer(counts), ...lightGrids.map(view)]);
  const softenGroup = bind(pipelines.grain_soften, [buffer(lighting), ...lightGrids.map(view), ...softGrids.map(view)]);
  const states = new Map();
  const surfaces = new WeakMap();
  let nextSurface = 0;
  let litState, litDirection, litShadow;

  function getState(s, scope, count) {
    const key = [scope, count, s.amplitude, s.curl, s.spray].join(':');
    let state = states.get(key);
    if (state) states.delete(key);
    else {
      if (states.size >= grainCapacity) {
        const [oldKey, old] = states.entries().next().value;
        old.grains.destroy();
        old.colors.destroy();
        states.delete(oldKey);
      }
      const grains = storage('Surge particle positions', count * grainBytes);
      const colors = storage('Surge particle illumination', count * 8);
      const grain = buffer(grains), color = buffer(colors), cam = buffer(camera), look = buffer(lighting);
      state = { grains, colors, step: null,
        init: bind(pipelines.grain_init, [buffer(simulation), grain]),
        move: bind(pipelines.grain_step, [buffer(simulation), grain, buffer(counts)]),
        shade: bind(pipelines.grain_shade, [cam, look, grain, color, ...softGrids.map(view), sampler, view(lightGrids[2])]),
        draw: bind(pipelines.grains, [cam, look, grain, color]),
      };
    }
    states.set(key, state);
    return state;
  }

  return {
    prepare(encoder, target, width, height, s, time, lights, cameraPose, interaction) {
      const thumbnail = Math.min(width, height) < 190;
      const max = software ? (thumbnail ? 32000 : 72000) : thumbnail ? 140000 : s.count;
      const count = Math.min(Math.round(s.count), max);
      if (!thumbnail && !surfaces.has(target)) surfaces.set(target, ++nextSurface);
      const scope = thumbnail ? 'thumbnail' : surfaces.get(target);
      const state = getState(s, scope, count);
      const workgroups = Math.ceil(count / groupSize);
      const { amplitude, curl, spray, timeScale } = surgeSimulationSettings(s);
      const warmup = software ? 12 : surgeMaxSteps;
      const auto = s.autoPointer && s.pointerStrength > 0;
      const rate = auto ? Math.max(timeScale, 1) : timeScale;
      const step = Math.floor((s.phase + time * rate) / dt + 1e-5) + warmup;
      const delta = step - (state.step ?? step - warmup);
      const reset = state.step === null || delta < 0 || delta > warmup;
      const plannedSteps = reset ? warmup : delta;
      const manual = manualSurgePointer(s, interaction);
      const now = interaction?.now;
      const manualSteps = manual && plannedSteps === 0
        ? Math.max(0, Math.min(3, Math.floor((now - (state.pointerClock ?? now - dt * 1.01)) / dt))) : 0;
      const steps = plannedSteps + manualSteps;
      const move = reset || steps > 0;
      const rebuildLight = move || litState !== state || litDirection !== s.direction;

      writeSurgeLook(look, s, dt, count, lightResolution, lights);
      queue.writeBuffer(lighting, 0, look);
      const dispatch = (pass, name, bindings, x, y = 1, z = 1) => {
        pass.setPipeline(pipelines[name]);
        pass.setBindGroup(0, bindings);
        pass.dispatchWorkgroups(x, y, z);
      };
      if (rebuildLight) {
        const firstStep = step - plannedSteps + 1;
        const ratio = rate > 0 ? timeScale / rate : 1;
        uniformData.set([s.phase + (firstStep * dt - s.phase) * ratio, dt, count, 1, curl, 1, 1, spray,
          ...cameraPose.eye, s.pointerRadius, 0, 0, -1, 0, ...lights.key, amplitude, ...lights.rim, steps,
          manualSteps ? 0 : dt * ratio, 0, 0, 0]);
        if (manual || auto) for (let i = 0; i < steps; i++) {
          const sceneTime = rate > 0 ? ((firstStep + i - warmup) * dt - s.phase) / rate : time;
          const pointer = manual && (!reset || i >= steps - 3) ? manual : autoSurgePointer(s, sceneTime);
          const offset = pathOffset + 4 * i;
          if (pointer) uniformData.set([...cameraPose.ray(pointer.x, pointer.y), pointer.force], offset);
          else uniformData[offset + 3] = 0;
        }
        else uniformData.fill(0, pathOffset, pathOffset + 4 * steps);
        queue.writeBuffer(simulation, 0, uniformData);
        encoder.clearBuffer(counts);
      }
      const pass = encoder.beginComputePass({ label: 'Surge volumetric simulation' });
      if (rebuildLight) {
        if (reset) dispatch(pass, 'grain_init', state.init, workgroups);
        dispatch(pass, 'grain_step', state.move, workgroups);
        dispatch(pass, 'grain_light', lightGroup, lightResolution / 8, lightResolution / 8, lightCount);
      }
      if (rebuildLight || litShadow !== s.shadow) {
        dispatch(pass, 'grain_soften', softenGroup, softResolution / 4, softResolution / 4, softResolution * lightCount / 4);
      }
      dispatch(pass, 'grain_shade', state.shade, workgroups);
      pass.end();
      state.step = step;
      if (!manual) state.pointerClock = null;
      else if (steps > 0) state.pointerClock = now;
      litState = state;
      litDirection = s.direction;
      litShadow = s.shadow;
      return { group: state.draw, count };
    },
    dispose() {
      for (const state of states.values()) { state.grains.destroy(); state.colors.destroy(); }
      states.clear();
      for (const resource of [...lightGrids, ...softGrids, counts, simulation, lighting]) resource.destroy();
    },
  };
}
