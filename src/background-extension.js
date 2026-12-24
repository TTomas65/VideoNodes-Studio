import { paintLightStreaks } from './light-streaks.js';
import { lightStreaksControls, lightStreaksEngine } from './light-streaks-settings.js';
import { halftoneControls, halftoneEngine } from './halftone-settings.js';
import { paintHalftone } from './halftone.js';
import { surgeControls, surgeEngine } from './surge-settings.js';
import { loadSurge, paintSurge } from './surge.js';

export const backgroundModes = { gradient: 'Színátmenet és animáció', pattern: 'Generált minták', image: 'Képfeltöltés' };

const engine = 'canvas-2d';
const patternEngines = new Map([
  [lightStreaksEngine, { controls: lightStreaksControls, paint: paintLightStreaks, moving: ({ speed }) => speed !== 0 }],
  [halftoneEngine, { controls: halftoneControls, paint: paintHalftone, moving: ({ speed, autoRipples }) => speed !== 0 || autoRipples }],
  [surgeEngine, { controls: surgeControls, paint: paintSurge, load: loadSurge,
    moving: ({ speed, autoPointer, pointerStrength }) => speed !== 0 || autoPointer && pointerStrength > 0 }],
]);
const hex = (value) => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const numeric = (value) => typeof value === 'number' && Number.isFinite(value);
const keyPattern = /^[a-z][a-z\d_]{0,31}$/i;
const variables = ['time', 'index', 'fraction'];
const shapes = ['rect', 'ellipse', 'linear', 'radial'];
const blends = ['source-over', 'screen', 'multiply', 'overlay', 'lighter'];
const operators = {
  add: (a, b) => a + b, sub: (a, b) => a - b, mul: (a, b) => a * b,
  div: (a, b) => b === 0 ? 0 : a / b, mod: (a, b) => b === 0 ? 0 : ((a % b) + b) % b,
  min: Math.min, max: Math.max, sin: Math.sin, cos: Math.cos, abs: Math.abs, floor: Math.floor,
};
const unary = ['sin', 'cos', 'abs', 'floor'];

function require(condition) {
  if (!condition) throw new TypeError('Invalid background extension');
}

function boundedText(value, length) {
  require(typeof value === 'string' && value.trim().length > 0 && value.length <= length);
  return value.trim();
}

function controlValue(field, value) {
  if (field.type === 'color') return hex(value) ? value : field.initial;
  if (field.type === 'toggle') return typeof value === 'boolean' ? value : field.initial;
  if (field.type === 'choice') return typeof value === 'string' && Object.hasOwn(field.options, value) ? value : field.initial;
  if (field.type === 'stops') {
    return Array.isArray(value) && value.length >= 2 && value.length <= 8 &&
      value.every((stop) => hex(stop?.color) && numeric(stop.at)) ?
      value.map(({ color, at }) => ({ color, at: clamp(at, 0, 100) })) : field.initial;
  }
  return numeric(value) ? clamp(value, field.min, field.max) : field.initial;
}

export function readBackgroundExtension(value) {
  try {
    require(typeof value?.mode === 'string' && Object.hasOwn(backgroundModes, value.mode));
    const id = boundedText(value.id, 128);
    const title = boundedText(value.title, 128);
    const patternEngine = patternEngines.get(value.engine);
    if (patternEngine) {
      require(value.mode === 'pattern');
      const controls = patternEngine.controls.map((field) => ({ ...field, initial: controlValue(field, value.initial?.[field.key]) }));
      return { id, title, mode: value.mode, engine: value.engine, animated: value.animated === true, controls,
        initial: Object.fromEntries(controls.map(({ key, initial }) => [key, initial])) };
    }
    require(value.engine === engine);
    require(Array.isArray(value.controls) && value.controls.length <= 12);
    const keys = new Map(variables.map((key) => [key, 'range']));
    const controls = value.controls.map((field) => {
      const { key, type, initial } = field ?? {};
      require(typeof key === 'string' && keyPattern.test(key) && !keys.has(key) && !Object.hasOwn(Object.prototype, key));
      const label = boundedText(field.label, 80);
      keys.set(key, type);
      if (type === 'color') {
        require(hex(initial));
        return { key, type, label, initial };
      }
      if (type === 'toggle') {
        require(typeof initial === 'boolean');
        return { key, type, label, initial };
      }
      const { min, max, step = 1, unit = '' } = field;
      require(type === 'range' && [min, max, step, initial].every(numeric) && min >= -10000 && max <= 10000 &&
        max > min && step > 0 && step <= max - min && initial >= min && initial <= max &&
        typeof unit === 'string' && unit.length <= 10);
      return { key, type, label, min, max, step, unit, initial };
    });

    let budget = 1000;
    function expression(value, depth = 0) {
      require(--budget > 0 && depth <= 10);
      if (numeric(value)) {
        require(Math.abs(value) <= 10000);
        return value;
      }
      if (typeof value === 'string' && value.startsWith('$')) {
        require(['range', 'toggle'].includes(keys.get(value.slice(1))));
        return value;
      }
      const [op, ...args] = Array.isArray(value) && value.length <= 3 ? value : [];
      require(typeof op === 'string' && Object.hasOwn(operators, op) && args.length === (unary.includes(op) ? 1 : 2));
      return [op, ...args.map((arg) => expression(arg, depth + 1))];
    }

    function color(value) {
      require(hex(value) || typeof value === 'string' && value.startsWith('$') && keys.get(value.slice(1)) === 'color');
      return value;
    }

    require(Array.isArray(value.layers) && value.layers.length > 0 && value.layers.length <= 12);
    const layers = value.layers.map((item) => {
      require(shapes.includes(item?.shape) && blends.includes(item.blend ?? 'source-over'));
      const { shape, blend = 'source-over' } = item;
      const layer = { shape, blend, opacity: expression(item.opacity ?? 1), repeat: expression(item.repeat ?? 1),
        x: expression(item.x ?? 0), y: expression(item.y ?? 0) };
      if (shape === 'rect' || shape === 'ellipse') {
        return { ...layer, color: color(item.color), width: expression(item.width ?? 1), height: expression(item.height ?? 1) };
      }
      require(Array.isArray(item.stops) && item.stops.length >= 2 && item.stops.length <= 8);
      const stops = item.stops.map((stop) => ({
        at: expression(stop?.at), color: color(stop?.color), alpha: expression(stop?.alpha ?? 1),
      }));
      if (shape === 'radial') return { ...layer, stops, radius: expression(item.radius ?? 0.5) };
      return { ...layer, stops, x2: expression(item.x2 ?? 1), y2: expression(item.y2 ?? 1) };
    });
    return { id, title, mode: value.mode, engine, animated: value.animated === true, controls, layers };
  } catch {
    return null;
  }
}

export function backgroundExtensionInstance(definition, values) {
  return { definition, values: Object.fromEntries(definition.controls.map((field) => {
    const value = values && Object.hasOwn(values, field.key) ? values[field.key] : undefined;
    return [field.key, controlValue(field, value)];
  })) };
}

export function readBackgroundExtensions(value) {
  return Object.fromEntries(Object.keys(backgroundModes).flatMap((mode) => {
    const instance = value?.[mode];
    const definition = readBackgroundExtension(instance?.definition);
    return definition?.mode === mode ? [[mode, backgroundExtensionInstance(definition, instance.values)]] : [];
  }));
}

export const activeBackgroundExtension = (background) => background?.extensions?.[background.mode];
export function backgroundExtensionLoads(backgrounds) {
  const definitions = new Set(backgrounds.map(background => activeBackgroundExtension(background)?.definition.engine));
  return [...definitions].flatMap(engine => {
    const load = patternEngines.get(engine)?.load;
    return load ? [load()] : [];
  });
}
export const backgroundExtensionMoves = ({ definition, values }) =>
  definition.animated && (patternEngines.get(definition.engine)?.moving(values) ?? true);

export function setBackgroundExtension(background, instance) {
  const { extensions: installed, ...settings } = background;
  const extensions = { ...installed };
  if (instance) extensions[background.mode] = instance;
  else delete extensions[background.mode];
  return Object.keys(extensions).length ? { ...settings, extensions } : settings;
}

function evaluate(value, scope) {
  if (typeof value === 'number') return value;
  if (typeof value === 'string') return Number(scope[value.slice(1)]);
  const [op, left, right] = value;
  const a = evaluate(left, scope);
  const result = right === undefined ? operators[op](a) : operators[op](a, evaluate(right, scope));
  return Number.isFinite(result) ? result : 0;
}

const paintColor = (value, scope) => value.startsWith('$') ? scope[value.slice(1)] : value;

export function paintBackgroundExtension(ctx, width, height, { definition, values }, time, interaction) {
  const frameTime = definition.animated && numeric(time) ? time : 0;
  const patternEngine = patternEngines.get(definition.engine);
  if (patternEngine) {
    patternEngine.paint(ctx, width, height, values, frameTime, interaction);
    return;
  }
  const scope = { ...values, time: frameTime, index: 0, fraction: 0 };
  const size = Math.min(width, height);
  const number = (value, min, max) => clamp(evaluate(value, scope), min, max);
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  if (definition.mode !== 'image') {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, height);
  }
  let remaining = 96;
  for (const layer of definition.layers) {
    scope.index = 0;
    scope.fraction = 0;
    const count = Math.floor(number(layer.repeat, 0, Math.min(48, remaining)));
    remaining -= count;
    ctx.globalCompositeOperation = layer.blend;
    for (let index = 0; index < count; index += 1) {
      scope.index = index;
      scope.fraction = index / count;
      ctx.globalAlpha = number(layer.opacity, 0, 1);
      if (ctx.globalAlpha === 0) continue;
      const x = width * number(layer.x, -4, 4);
      const y = height * number(layer.y, -4, 4);
      if (layer.shape === 'rect' || layer.shape === 'ellipse') {
        const w = width * number(layer.width, 0, 4);
        const h = height * number(layer.height, 0, 4);
        ctx.fillStyle = paintColor(layer.color, scope);
        if (layer.shape === 'rect') ctx.fillRect(x, y, w, h);
        else {
          ctx.beginPath();
          ctx.ellipse(x, y, w / 2, h / 2, 0, 0, 2 * Math.PI);
          ctx.fill();
        }
        continue;
      }
      const radius = layer.shape === 'radial' ? size * number(layer.radius, 0.001, 4) : 0;
      const gradient = radius
        ? ctx.createRadialGradient(x, y, 0, x, y, radius)
        : ctx.createLinearGradient(x, y, width * number(layer.x2, -4, 4), height * number(layer.y2, -4, 4));
      for (const stop of layer.stops) {
        const alpha = Math.round(number(stop.alpha, 0, 1) * 255).toString(16).padStart(2, '0');
        gradient.addColorStop(number(stop.at, 0, 1), paintColor(stop.color, scope) + alpha);
      }
      ctx.fillStyle = gradient;
      if (radius) ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      else ctx.fillRect(0, 0, width, height);
    }
    if (remaining === 0) break;
  }
  ctx.restore();
}
