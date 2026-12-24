import { surgeNativeAvailable, surgeShaderSources } from './surge-webgpu-shaders';
import { makeSurgeParticles } from './surge-webgpu-particles';
import { surgeLights, surgeSimulationSettings, writeSurgeCamera } from './surge-webgpu-look';

const hdr = 'rgba16float';
const sceneDepth = 'r16float';
const depth = 'depth32float';
const samples = 4;
const bloomLevels = 6;

async function makePipelines(device, outputFormat, lightResolution) {
  const stages = surgeShaderSources(lightResolution);
  const modules = Object.fromEntries(Object.entries(stages).map(([name, code]) =>
    [name, device.createShaderModule({ code, label: `Surge ${name}` })]));
  const bloomLayout = device.createBindGroupLayout({ entries: [
    { binding: 0, buffer: { type: 'uniform' }, visibility: GPUShaderStage.FRAGMENT },
    { binding: 1, texture: { sampleType: 'float' }, visibility: GPUShaderStage.FRAGMENT },
    { binding: 2, sampler: { type: 'filtering' }, visibility: GPUShaderStage.FRAGMENT },
  ] });
  const bloomPipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [bloomLayout] });
  const colorTargets = (formats) => formats.map(format => ({ format }));
  const pipeline = (key, shader, targets, extra = {}) => device.createRenderPipelineAsync({
    label: `Surge ${key}`, layout: 'auto', vertex: { module: modules[shader], entryPoint: 'vs' },
    fragment: { module: modules[shader], entryPoint: 'fs', targets }, ...extra,
  });
  const multisampled = (shader, write, compare) => pipeline(shader, shader, colorTargets([hdr, sceneDepth]), {
    depthStencil: { depthCompare: compare, depthWriteEnabled: write, format: depth },
    multisample: { count: samples, alphaToCoverageEnabled: write },
  });
  const bloom = (entryPoint, targets = colorTargets([hdr])) => pipeline(entryPoint, 'bloom', targets, {
    layout: bloomPipelineLayout, fragment: { module: modules.bloom, entryPoint, targets },
  });
  const add = { srcFactor: 'one', dstFactor: 'one', operation: 'add' };
  const render = {
    sky: multisampled('sky', false, 'always'),
    grains: multisampled('grains', true, 'less'),
    resolve: pipeline('resolve', 'resolve', colorTargets([hdr])),
    dofDown: pipeline('dof-down', 'dof_down', colorTargets([hdr])),
    dof: pipeline('dof', 'dof', colorTargets([hdr, sceneDepth])),
    composite: pipeline('composite', 'composite', colorTargets([hdr])),
    prefilter: bloom('prefilter'),
    down: bloom('down'),
    up: bloom('up', [{ format: hdr, blend: { color: add, alpha: add } }]),
    final: pipeline('final', 'final', colorTargets([outputFormat])),
  };
  const compute = Object.fromEntries(['grain_init', 'grain_step', 'grain_light', 'grain_soften', 'grain_shade'].map(label => [
    label, device.createComputePipelineAsync({ compute: { module: modules[label], entryPoint: 'main' }, layout: 'auto', label: `Surge ${label}` }),
  ]));
  const entries = await Promise.all(Object.entries({ ...compute, ...render }).map(async ([name, request]) => [name, await request]));
  return { ...Object.fromEntries(entries), bloomLayout };
}

function makeSurgeFrame(device, canvas, context, format, pipelines, lightResolution, software) {
  const queue = device.queue;
  const sampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear' });
  const data = {
    camera: new Float32Array(96), dof: new Float32Array(8), composite: new Float32Array(16),
    bloom: new Float32Array([1, .7, 1, 1.8]), final: new Float32Array(12),
  };
  const buffers = Object.fromEntries(Object.entries(data).map(([label, values]) => [label, device.createBuffer({
    label: `Surge ${label}`, size: values.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })]));
  const camera = { buffer: buffers.camera }, dof = { buffer: buffers.dof };
  const particles = makeSurgeParticles(device, pipelines, buffers.camera, lightResolution, software);
  const group = (pipeline, resources, layout = pipeline.getBindGroupLayout(0)) => device.createBindGroup({
    layout, entries: Object.entries(resources).map(([binding, resource]) => ({ binding: Number(binding), resource })),
  });
  const skyGroup = group(pipelines.sky, [camera]);
  function targets(width, height) {
    context.configure({ device, format, alphaMode: 'opaque' });
    const textures = [];
    const texture = (label, w, h, format, sampleCount = 1, binding = true) => {
      const tex = device.createTexture({
        label: `Surge ${label}`, size: [w, h], format, sampleCount,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | (binding ? GPUTextureUsage.TEXTURE_BINDING : 0),
      });
      textures.push(tex);
      return tex.createView();
    };
    const sceneColor = texture('multisampled color', width, height, hdr, samples);
    const sceneDistance = texture('multisampled distance', width, height, sceneDepth, samples);
    const stencil = texture('multisampled depth', width, height, depth, samples, false);
    const resolved = texture('resolved grains', width, height, hdr);
    const halfWidth = Math.max(1, Math.ceil(width / 2)), halfHeight = Math.max(1, Math.ceil(height / 2));
    const half = texture('half size grains', halfWidth, halfHeight, hdr);
    const blur = texture('depth of field', halfWidth, halfHeight, hdr);
    const blurDepth = texture('depth of field distance', halfWidth, halfHeight, sceneDepth);
    const composited = texture('composited HDR', width, height, hdr);
    const bloomViews = Array.from({ length: bloomLevels }, (_, level) => {
      const scale = 2 ** (level + 1);
      return texture(`bloom level ${level}`, Math.max(1, Math.ceil(width / scale)), Math.max(1, Math.ceil(height / scale)), hdr);
    });
    const bloom = (view) => group(pipelines.prefilter, [{ buffer: buffers.bloom }, view, sampler], pipelines.bloomLayout);
    const resolve = group(pipelines.resolve, [sceneColor, sceneDistance]);
    const dofDown = group(pipelines.dofDown, [resolved]);
    const dofGroup = group(pipelines.dof, [dof, half, sampler]);
    const composite = group(pipelines.composite, { 0: { buffer: buffers.composite },
      2: resolved, 3: blur, 4: blurDepth, 5: resolved, 6: blur, 7: blurDepth });
    const final = group(pipelines.final, [{ buffer: buffers.final }, composited, bloomViews[0], sampler]);
    return { width, height, sceneColor, sceneDistance, stencil, resolved, half, blur, blurDepth, composited,
      resolve, dofDown, dof: dofGroup, composite, final, bloomViews, bloomInputs: bloomViews.map(bloom), prefilter: bloom(composited),
      dispose: () => textures.forEach(tex => tex.destroy()) };
  }

  const attachment = (view, clearValue = [0, 0, 0, 0], loadOp = 'clear') => ({ view, clearValue, loadOp, storeOp: 'store' });
  function fullscreen(encoder, pipeline, bindings, attachments) {
    const pass = encoder.beginRenderPass({ colorAttachments: attachments });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindings);
    pass.draw(3);
    pass.end();
  }

  let frame, idle;
  const releaseFrame = () => {
    frame?.dispose();
    frame = null;
    context.unconfigure();
  };
  return {
    paint(target, width, height, settings, elapsed, interaction) {
      clearTimeout(idle);
      // Keep multisampled surfaces within a bounded allocation even on 4K exports.
      const pixels = software ? 450000 : 1800000;
      const ratio = Math.min(1, Math.sqrt(pixels / (width * height)), device.limits.maxTextureDimension2D / Math.max(width, height));
      const w = Math.max(1, Math.round(width * ratio)), h = Math.max(1, Math.round(height * ratio));
      if (frame?.width !== w || frame?.height !== h) {
        frame?.dispose();
        canvas.width = w;
        canvas.height = h;
        frame = targets(w, h);
      }

      const { timeScale } = surgeSimulationSettings(settings);
      const time = settings.phase + elapsed * timeScale;
      const lights = surgeLights(settings);
      const cameraPose = writeSurgeCamera(data.camera, data.dof, settings, w, h, time, lights);
      data.composite.set([0, .3, .06, 1.5 / h, ...data.dof.subarray(0, 4), ...data.dof.subarray(0, 4), w, h, 1 / w, 1 / h]);
      data.final.set([1.1, 1, 1, 0, 1.8 / bloomLevels, 0, 0, 0, time, Math.floor(time * 60), 1.35, 1.4]);
      for (const [key, values] of Object.entries(data)) queue.writeBuffer(buffers[key], 0, values);

      const encoder = device.createCommandEncoder({ label: 'Surge frame' });
      const grains = particles.prepare(encoder, target, w, h, settings, elapsed, lights, cameraPose, interaction);
      const volume = encoder.beginRenderPass({ label: 'Surge sky and shaded grains',
        colorAttachments: [attachment(frame.sceneColor, [0, 0, 0, 1]), attachment(frame.sceneDistance, [1000, 0, 0, 1])],
        depthStencilAttachment: { view: frame.stencil, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' },
      });
      volume.setPipeline(pipelines.sky);
      volume.setBindGroup(0, skyGroup);
      volume.draw(3);
      volume.setPipeline(pipelines.grains);
      volume.setBindGroup(0, grains.group);
      volume.draw(6, grains.count);
      volume.end();

      fullscreen(encoder, pipelines.resolve, frame.resolve, [attachment(frame.resolved)]);
      if (settings.focus > 0) {
        fullscreen(encoder, pipelines.dofDown, frame.dofDown, [attachment(frame.half)]);
        fullscreen(encoder, pipelines.dof, frame.dof, [attachment(frame.blur), attachment(frame.blurDepth)]);
      }
      fullscreen(encoder, pipelines.composite, frame.composite, [attachment(frame.composited)]);
      fullscreen(encoder, pipelines.prefilter, frame.prefilter, [attachment(frame.bloomViews[0])]);
      for (let i = 1; i < bloomLevels; i++) fullscreen(encoder, pipelines.down, frame.bloomInputs[i - 1], [attachment(frame.bloomViews[i])]);
      for (let i = bloomLevels - 1; i > 0; i--) {
        fullscreen(encoder, pipelines.up, frame.bloomInputs[i], [attachment(frame.bloomViews[i - 1], undefined, 'load')]);
      }
      fullscreen(encoder, pipelines.final, frame.final, [attachment(context.getCurrentTexture().createView())]);
      queue.submit([encoder.finish()]);
      target.drawImage(canvas, 0, 0, width, height);
      idle = setTimeout(releaseFrame, 12000);
    },
    dispose() {
      clearTimeout(idle);
      releaseFrame();
      particles.dispose();
      for (const buffer of Object.values(buffers)) buffer.destroy();
    },
  };
}

export async function makeSurgeWebGpuRenderer() {
  if (!surgeNativeAvailable || !globalThis.isSecureContext || !navigator.gpu) return null;
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) return null;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgpu');
  if (!context) return null;
  const device = await adapter.requestDevice();
  try {
    const software = adapter.info?.isFallbackAdapter ?? adapter.isFallbackAdapter ?? false;
    const resolution = software ? 48 : 128;
    const format = navigator.gpu.getPreferredCanvasFormat();
    const pipelines = await makePipelines(device, format, resolution);
    const renderer = makeSurgeFrame(device, canvas, context, format, pipelines, resolution, software);
    let active = true;
    const stop = () => {
      if (!active) return;
      active = false;
      renderer.dispose();
      device.destroy();
    };
    device.lost.then(stop);
    device.addEventListener('uncapturederror', stop, { once: true });
    return {
      paint(...args) {
        if (!active) return false;
        try { renderer.paint(...args); return true; } catch { stop(); return false; }
      },
    };
  } catch (issue) {
    device.destroy();
    throw issue;
  }
}
