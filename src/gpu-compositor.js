import { motionPanelGeometry } from './media-motion-projection';
import { focusKernel } from './media-motion-focus.js';

const instanceFloats = 18;

// One device and pipeline per browser tab. Each timeline owns its surfaces and source textures.
const shader = /* wgsl */ `
struct Vertex {
  @builtin(position) position: vec4f,
  @location(0) local: vec2f,
  @location(1) @interpolate(flat) sizeFit: vec4f,
  @location(2) @interpolate(flat) style: vec4f,
  @location(3) @interpolate(flat) focus: vec2f,
}
@vertex fn vertex(@builtin(vertex_index) n: u32, @location(0) centerAxis: vec4f,
    @location(1) axisDepthAlpha: vec4f, @location(2) sizeFit: vec4f, @location(3) style: vec4f, @location(4) focus: vec2f) -> Vertex {
  var corners = array<vec2f, 4>(vec2f(-1,-1), vec2f(1,-1), vec2f(-1,1), vec2f(1,1));
  let local = corners[n] * (1.0 + (style.z + style.w + 1.0) / sizeFit.xy);
  let w = 1.0 + local.x * axisDepthAlpha.z;
  var v: Vertex;
  v.position = vec4f(centerAxis.xy * w + centerAxis.zw * local.x + axisDepthAlpha.xy * local.y, 0, w);
  v.local = local;
  v.sizeFit = sizeFit;
  v.style = vec4f(style.yzw, axisDepthAlpha.w);
  v.focus = focus;
  return v;
}
@group(0) @binding(0) var linearSampler: sampler;
@group(0) @binding(1) var picture: texture_2d<f32>;
fn samplePicture(uv: vec2f) -> vec4f {
  return textureSampleLevel(picture, linearSampler, clamp(uv, vec2f(0), vec2f(1)), 0);
}
@fragment fn fragment(v: Vertex) -> @location(0) vec4f {
  let uv = v.local * v.sizeFit.zw * 0.5 + 0.5;
  let d = (abs(v.local) - 1.0) * v.sizeFit.xy;
  let edge = max(d.x, d.y);
  let aa = max(fwidth(edge), 0.01);
  let coverage = clamp(0.5 - edge / aa, 0.0, 1.0);
  if (v.style.x < 0.0) {
    let ink = samplePicture(uv);
    return vec4f(ink.rgb * v.focus.y, ink.a) * coverage * v.style.w;
  }
  let base = vec4f(0.0902, 0.1137, 0.1569, 1);
  let inImage = all(abs(uv - 0.5) <= vec2f(0.5)) && edge <= -v.style.x;
  let opacity = v.style.w;
  var ink = vec4f(0);
  if (inImage) {
    ink = samplePicture(uv);
    if (v.focus.x > 0.0) {
      let delta = v.focus.x * min(v.sizeFit.x, v.sizeFit.y) * v.sizeFit.zw / v.sizeFit.xy;
      ${focusKernel(true)}
    }
    ink = vec4f(mix(ink.rgb, vec3f(0.902, 0.937, 0.969) * ink.a, v.focus.y), ink.a) * opacity;
  }
  var face = ink + base * opacity * (1.0 - ink.a);
  let outline = clamp((edge + max(0.5, v.style.x * 0.12)) / aa + 0.5, 0.0, 1.0);
  face = mix(face, vec4f(0.918, 0.95, 1, 1), outline * 0.62 * opacity);
  let shadowEdge = max(d.x, abs(v.local.y * v.sizeFit.y - v.style.z) - v.sizeFit.y);
  let shade = (1.0 - smoothstep(-v.style.y, max(0.1, v.style.y), shadowEdge)) * 0.66;
  return face * coverage + vec4f(0.016, 0.024, 0.043, 1) * shade * opacity * (1.0 - face.a * coverage);
}`;

let pending;
async function initialize() {
  if (!globalThis.isSecureContext || !navigator.gpu) return null;
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) return null;
  const device = await adapter.requestDevice();
  try {
    const format = navigator.gpu.getPreferredCanvasFormat();
    const module = device.createShaderModule({ code: shader, label: 'VideoNodes Studio media compositor' });
    const blend = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' };
    const descriptor = {
      layout: 'auto',
      vertex: { module, entryPoint: 'vertex', buffers: [{ arrayStride: instanceFloats * 4, stepMode: 'instance',
        attributes: [...[0, 1, 2, 3].map(i => ({ shaderLocation: i, format: 'float32x4', offset: i * 16 })),
          { shaderLocation: 4, format: 'float32x2', offset: 64 }] }] },
      fragment: { module, entryPoint: 'fragment', targets: [{ format, blend: { color: blend, alpha: blend } }] },
      primitive: { topology: 'triangle-strip' },
    };
    const pipeline = await device.createRenderPipelineAsync(descriptor);
    let videoPipeline;
    if (device.importExternalTexture) {
      const videoShader = shader.replace('texture_2d<f32>', 'texture_external')
        .replace('textureSampleLevel(picture, linearSampler, clamp(uv, vec2f(0), vec2f(1)), 0)', 'textureSampleBaseClampToEdge(picture, linearSampler, uv)');
      const videoModule = device.createShaderModule({ code: videoShader, label: 'VideoNodes Studio decoded video compositor' });
      videoPipeline = await device.createRenderPipelineAsync({ ...descriptor, fragment: { ...descriptor.fragment, module: videoModule } }).catch(() => null);
    }
    const engine = { device, format, pipeline, videoPipeline, sampler: device.createSampler({ minFilter: 'linear', magFilter: 'linear' }),
      fallback: adapter.info?.isFallbackAdapter ?? adapter.isFallbackAdapter ?? false,
      shaderF16: adapter.features.has('shader-f16'), usable: true, events: new EventTarget() };
    device.lost.then(() => {
      engine.usable = false;
      if (engine === currentEngine) pending = null;
      engine.events.dispatchEvent(new Event('lost'));
    });
    device.addEventListener('uncapturederror', () => { engine.usable = false; device.destroy(); }, { once: true });
    return engine;
  } catch (issue) { device.destroy(); throw issue; }
}

let currentEngine;
let retryable = false;
export function getCompositorEngine(retry = false) {
  if (retry && retryable) pending = null;
  if (pending) return pending;
  retryable = false;
  let expired = false;
  let timer;
  const request = initialize().then(engine => {
    if (expired) { engine?.device.destroy(); return null; }
    return engine;
  }).catch(() => null);
  pending = Promise.race([request, new Promise(resolve => {
    timer = setTimeout(() => { expired = true; resolve(null); }, 5000);
  })]).then(engine => { currentEngine = engine; retryable = !engine; return engine; }).finally(() => clearTimeout(timer));
  return pending;
}

export function gpuSurface(engine, width, height, display) {
  const { device, pipeline, format, sampler } = engine;
  const canvas = display ?? Object.assign(document.createElement('canvas'), { width, height });
  const context = canvas.getContext('webgpu');
  if (!context || Math.max(width, height) > device.limits.maxTextureDimension2D) throw new Error('Unsupported WebGPU surface');
  context.configure({ device, format, alphaMode: 'premultiplied' });
  const cache = new Map();
  const bindings = new WeakMap();
  const decoderTextures = new WeakMap();
  const calls = [];
  let elements = new Float32Array(instanceFloats * 16);
  let vertices;
  let capacity = 0;
  let generation = 0;

  function textureSlot(key, width, height, textureFormat) {
    if (Math.max(width, height) > device.limits.maxTextureDimension2D) throw new Error('Source exceeds WebGPU texture limit');
    let slot = cache.get(key);
    if (!slot || slot.w !== width || slot.h !== height || slot.format !== textureFormat) {
      slot?.texture.destroy();
      const texture = device.createTexture({ size: [width, height], format: textureFormat,
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_DST });
      const view = texture.createView();
      const group = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
        { binding: 0, resource: sampler }, { binding: 1, resource: view },
      ] });
      slot = { w: width, h: height, texture, format: textureFormat, view, group };
      cache.set(key, slot);
    }
    slot.used = generation;
    return slot;
  }

  function sourceTexture(key, source, stable) {
    const w = source?.displayWidth || source?.videoWidth || source?.width || 1;
    const h = source?.displayHeight || source?.videoHeight || source?.height || 1;
    const decoderFrame = typeof VideoFrame === 'function' && source instanceof VideoFrame;
    if (engine.videoPipeline && (decoderFrame || source instanceof HTMLVideoElement)) {
      // VideoFrames remain valid until closed. Video elements must be reimported in the drawing task.
      let external = decoderFrame && decoderTextures.get(source);
      if (!external) {
        external = device.importExternalTexture({ source });
        if (decoderFrame) decoderTextures.set(source, external);
      }
      let slot = bindings.get(external);
      if (!slot) {
        const group = device.createBindGroup({ layout: engine.videoPipeline.getBindGroupLayout(0), entries: [
          { binding: 0, resource: sampler }, { binding: 1, resource: external },
        ] });
        slot = { w, h, group, pipeline: engine.videoPipeline };
        bindings.set(external, slot);
      }
      return slot;
    }
    const slot = textureSlot(key, w, h, 'rgba8unorm');
    if (source && (!stable || slot.source !== source)) {
      device.queue.copyExternalImageToTexture({ source }, { texture: slot.texture, premultipliedAlpha: true }, [w, h]);
      slot.source = source;
    }
    return slot;
  }
  function add(slot, pose) {
    const panel = pose?.ratio != null;
    const { w, h, camera, shadowBlur, shadowOffset } = panel ? motionPanelGeometry(pose, width, height)
      : { w: width * (pose?.scale ?? 1), h: height * (pose?.scale ?? 1), camera: 1, shadowBlur: 0, shadowOffset: 0 };
    if (h < 1 || pose?.opacity === 0) return;
    const angle = pose?.angle ?? 0;
    const yaw = pose?.yaw ?? 0;
    const border = panel ? pose.border * Math.min(w, h) * .027 : 0;
    const fit = (pose?.fit === 'contain' ? Math.min : Math.max)((w - 2 * border) / slot.w, (h - 2 * border) / slot.h);
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const offset = calls.length * instanceFloats;
    if (offset >= elements.length) {
      const larger = new Float32Array(elements.length * 2);
      larger.set(elements);
      elements = larger;
    }
    elements.set([
      2 * (pose?.x ?? .5) - 1, 1 - 2 * (pose?.y ?? .5), w * cos * Math.cos(yaw) / width, -w * sin * Math.cos(yaw) / height,
      -h * sin / width, -h * cos / height, w * Math.sin(yaw) / (2 * camera), pose?.opacity ?? 1,
      w / 2, h / 2, w / (slot.w * fit), h / (slot.h * fit),
      0, panel ? border : -1, shadowBlur, shadowOffset,
      pose?.blurRadius || 0, panel ? (pose.mist ?? 0) : (pose?.brightness ?? 1),
    ], offset);
    calls.push(slot);
  }

  return {
    canvas,
    has: key => cache.has(key),
    begin() { generation++; calls.length = 0; },
    add(key, source, pose, stable = false) { add(sourceTexture(key, source, stable), pose); },
    addLayer(key, pose, drawInto) {
      const slot = textureSlot(key, width, height, format);
      drawInto(slot.view);
      add(slot, pose);
    },
    finish(transparent, target) {
      if (calls.length > capacity) {
        vertices?.destroy();
        capacity = elements.length / instanceFloats;
        vertices = device.createBuffer({ size: elements.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
      }
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({ colorAttachments: [{ view: target ?? context.getCurrentTexture().createView(),
        clearValue: { r: 0, g: 0, b: 0, a: transparent ? 0 : 1 }, loadOp: 'clear', storeOp: 'store' }] });
      if (calls.length) {
        device.queue.writeBuffer(vertices, 0, elements, 0, calls.length * instanceFloats);
        pass.setVertexBuffer(0, vertices);
        let bound;
        calls.forEach(({ group, pipeline: next = pipeline }, index) => {
          if (bound !== next) { pass.setPipeline(next); bound = next; }
          pass.setBindGroup(0, group);
          pass.draw(4, 1, 0, index);
        });
      }
      pass.end();
      device.queue.submit([encoder.finish()]);
      for (const [key, slot] of cache) if (slot.used !== generation) { slot.texture.destroy(); cache.delete(key); }
      return canvas;
    },
    close() {
      for (const { texture } of cache.values()) texture.destroy();
      cache.clear();
      vertices?.destroy();
      context.unconfigure();
      if (!display) canvas.width = canvas.height = 1;
    },
  };
}
