import { movingBackground, prepareBackdrop, usableBackground } from './background';
import { sceneAt, sceneTime } from './timeline';
import { dissolveOpacity, drawTransition } from './transitions';
import { graphemeSegments } from './caption-format';
import { layoutCaption } from './caption-layout';
import { captionMotionOptions, captionTiming, isShowcaseCaptionEffect, liquidEffect, motionProgress, phaseFor } from './caption-motion';
import { captionFontFamily } from './caption-fonts';
import { makeCaptionSand } from './caption-sand';
import { makeCaptionLiquid } from './caption-liquid';
import { makeCaptionLayerMotion } from './caption-layer-motion';
import { paintTypewriterLine } from './caption-typewriter';
import { applyCaptionKeyframes, captionExtensionFor } from './caption-extension';
import { createLayerMedia } from './layer-media';
import { compositionLayers, layerFramePlan } from './layer-composition';
import { drawLayerEffect, paintLayerEffectSample } from './layer-effect-render';
import { clipSoundGain, clipVisualEffect } from './layer-effects';
import { loadVisualAnalysis, visualAnalysis } from './audio-visual-analysis';
import { drawAudioVisual } from './audio-visual-render';
import { drawManim, loadManim } from './manim-runtime';
import { drawThree, loadThree, prepareThreeFrame } from './three-runtime';
import { mediaMotionFrames } from './media-motion';
import { galleryEffects } from './media-motion-gallery';
import { createMotionVideoPreview } from './media-motion-preview';
import { loadSpiralView, makeSpiralPainter } from './media-motion-spiral';
import { paintMotionPanel } from './media-motion-paint';
import { gpuSurface } from './gpu-compositor';
import { isDefaultLayerTransform } from './layer-transform';
import { isSpatialText, makeSpatialTextView, spatialTextDuration } from './spatial-text.js';
import { createVideoMaskReaders, paintMaskedVideo } from './video-mask';

const graphemes = (text) => Array.from(graphemeSegments(text), ({ segment }) => segment);
const ease = (value) => 1 - (1 - value) ** 3;

function wrap(ctx, paragraph, maxWidth) {
  const lines = [];
  let line = '';
  for (const word of paragraph.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    if (ctx.measureText(word).width <= maxWidth) {
      line = word;
      continue;
    }
    line = '';
    for (const char of graphemes(word)) {
      if (line && ctx.measureText(line + char).width > maxWidth) {
        lines.push(line);
        line = '';
      }
      line += char;
    }
  }
  lines.push(line);
  return lines;
}

function layoutPlainText(context, text, width, height, splitRows) {
  const family = captionFontFamily(text.font);
  const font = (size) => `650 ${size}px ${family}`;
  let size = Math.min(width * 0.092, height * 0.158);
  const trimmedStart = text.text.trimStart();
  const skipped = text.text.slice(0, text.text.length - trimmedStart.length).split('\n').length - 1;
  const paragraphs = trimmedStart.trimEnd().split('\n');
  let lines;
  for (let attempt = 0; attempt < 24; attempt += 1) {
    context.font = font(size);
    lines = paragraphs.flatMap((paragraph, index) => wrap(context, paragraph, width * 0.82)
      .map((content) => ({ content, paragraph: skipped + index })));
    if (lines.length * size * 1.15 <= height * 0.76) break;
    size *= 0.83;
  }
  const clusters = (text.effect === 'typewriter' || text.exit?.effect === 'typewriter') ? lines.map(({ content }) => graphemes(content)) : [];
  let count = 0;
  const starts = clusters.map((line) => { const start = count; count += line.length; return start; });
  const lineHeight = size * 1.15;
  context.font = font(size);
  const centers = lines.map(({ content }) => -context.measureText(content).width / 2);
  const halfWidth = -Math.min(...centers);
  const textHeight = lines.length * lineHeight;
  const lineY = (index) => (index - (lines.length - 1) / 2) * lineHeight;
  return {
    x: width / 2, y: height / 2, rotation: 0, fontSize: size,
    wipe: [-width * 0.415, -height / 2, width * 0.83, height],
    inkBounds: [-halfWidth, -textHeight / 2, halfWidth * 2, textHeight],
    rows: splitRows ? lines.map(({ content, paragraph }, index) => ({ paragraph, visible: Boolean(content.trim()), fontSize: size,
      bounds: [centers[index], lineY(index) - lineHeight / 2, -2 * centers[index], lineHeight] })) : undefined,
    draw(_middle, _motion, _options, _scrollOffset, target = context, typewriter, first = 0, last = lines.length) {
      target.font = font(size);
      target.textAlign = 'left';
      target.textBaseline = 'middle';
      target.fillStyle = text.color;
      for (let index = first; index < last; index++) {
        const { content } = lines[index];
        const x = centers[index];
        const y = lineY(index);
        if (typewriter) {
          paintTypewriterLine(target, typewriter, count, {
            start: starts[index], count: clusters[index].length, left: x, width: -2 * x, top: y - lineHeight / 2, height: lineHeight,
            boundary: (edge) => target.measureText(clusters[index].slice(0, edge).join('')).width,
          }, () => target.fillText(content, x, y));
        } else target.fillText(content, x, y);
      }
    },
  };
}

const fraction = (time, duration) => Math.max(0, Math.min(1, time / duration));
const usesLayerMotion = (effect) => effect === 'writeOn' || (isShowcaseCaptionEffect(effect) && effect !== liquidEffect);
const usesOwnLayer = (effect) => effect === 'sand' || effect === liquidEffect;
const rowEntranceEffects = new Set(['wipe', 'typewriter', 'credits', 'sand', 'writeOn', 'lightSweepReveal']);

function prepareText(canvas, text, timing) {
  const { sequence } = timing;
  if (!sequence) return timing.stagger || rowEntranceEffects.has(text.effect)
    ? prepareMultilineEntrance(canvas, text, timing) : prepareCaption(canvas, text, timing);

  const middle = phaseFor(text, 'middle');
  const exit = phaseFor(text, 'exit');
  const lineTiming = { ...timing, duration: sequence.span };
  let activeIndex = -1;
  let paint;
  return (time) => {
    if (time >= Math.min(timing.duration, sequence.duration)) return;
    const index = Math.floor((time + 1e-9) / sequence.span);
    const line = sequence.lines[index];
    if (!line) return;
    if (index !== activeIndex) {
      const alignment = text.alignments?.[line.index];
      const runs = runsForLine(text.runs ?? [], line.start, line.end);
      paint = prepareCaption(canvas, { ...text, text: line.text, runs, alignments: alignment ? { 0: alignment } : undefined,
        middle, exit }, lineTiming, { singleLine: true });
      activeIndex = index;
    }
    paint(Math.max(0, time - index * sequence.span));
  };
}

function prepareMultilineEntrance(canvas, text, timing) {
  const layout = captionLayout(canvas, text, timing, false, true);
  const rows = layout.rows.flatMap((row, index) => row.visible ? [{ ...row, index }] : []);
  if (rows.length <= 1) return prepareCaption(canvas, text, timing, { layout });

  const complete = prepareCaption(canvas, text, timing, { layout, settleCredits: true });
  const entranceOnly = { ...text, middle: undefined, exit: undefined };
  const lineTiming = { entrance: text.seconds, middle: 0, exit: 0 };
  const paintRow = (first, last) => prepareCaption(canvas, entranceOnly, lineTiming,
    { layout: captionRowLayout(layout, first, last), settleCredits: true });
  if (!timing.stagger) {
    const painters = rows.map(({ index }) => paintRow(index, index + 1));
    return (time) => {
      if (time >= timing.entrance) complete(time);
      else for (const paint of painters) paint(time);
    };
  }

  const paragraphs = new Map();
  for (const { paragraph, index } of rows) {
    const group = paragraphs.get(paragraph);
    if (group) group.last = index + 1;
    else paragraphs.set(paragraph, { first: index, last: index + 1 });
  }
  const groups = timing.stagger.lines.map(({ index }) => paragraphs.get(index));
  const settled = prepareCaption(canvas, entranceOnly, lineTiming, { layout, settleCredits: true });
  let activeIndex = -1;
  let paint;
  return (time) => {
    if (time >= timing.entrance) { complete(time); return; }
    const index = Math.min(groups.length - 1, Math.floor((time + 1e-9) / timing.stagger.step));
    const group = groups[index];
    if (!group) return;
    if (group.first) settled(text.seconds, 0, group.first);
    if (activeIndex !== index) {
      paint = paintRow(group.first, group.last);
      activeIndex = index;
    }
    paint(Math.max(0, time - index * timing.stagger.step));
  };
}

function captionRowLayout(layout, first, last) {
  const rows = layout.rows.slice(first, last);
  const left = Math.min(...rows.map(({ bounds }) => bounds[0]));
  const top = Math.min(...rows.map(({ bounds }) => bounds[1]));
  const right = Math.max(...rows.map(({ bounds }) => bounds[0] + bounds[2]));
  const bottom = Math.max(...rows.map(({ bounds }) => bounds[1] + bounds[3]));
  const bounds = [left, top, right - left, bottom - top];
  return { ...layout, fontSize: Math.max(...rows.map(({ fontSize }) => fontSize)), inkBounds: bounds, wipe: bounds,
    roll: (progress, mode, intensity) => layout.roll(progress, mode, intensity, first, last),
    draw: (middle, motion, options, scroll, target, typewriter) =>
      layout.draw(middle, motion, options, scroll, target, typewriter, first, last),
  };
}

function runsForLine(runs, start, end) {
  let first = 0;
  let limit = runs.length;
  while (first < limit) {
    const midpoint = (first + limit) >>> 1;
    if (runs[midpoint].end <= start) first = midpoint + 1;
    else limit = midpoint;
  }
  const result = [];
  for (let index = first; index < runs.length && runs[index].start < end; index++) {
    const run = runs[index];
    result.push({ ...run, start: Math.max(0, run.start - start), end: Math.min(end, run.end) - start });
  }
  return result;
}

function captionLayout(canvas, text, timing, singleLine = false, splitRows = false) {
  const { width, height } = canvas;
  const context = canvas.getContext('2d');
  const scrollPhase = text.effect === 'credits' ? 'entrance' : text.exit?.effect === 'credits' ? 'exit' : null;
  const scale = scrollPhase ? captionMotionOptions(text.motionTuning, scrollPhase, 'credits').detail / 100 : 1;
  const rich = singleLine || scrollPhase || Object.keys(text.alignments ?? {}).length || text.placement || timing.middle && text.middle.effect !== 'still'
    || text.runs?.some(({ font, size, weight, color, italic, uppercase }) => font || size || weight || color || italic || uppercase);
  const hasSpacing = text.runs?.some(({ tracking }) => tracking) || Object.keys(text.lineSpacing ?? {}).length;
  return rich || hasSpacing ? layoutCaption(context, text, width, height, {
    scrolling: Boolean(scrollPhase), scrollFontScale: scale, singleLine, splitRows, uniform: !rich,
  })
    : layoutPlainText(context, text, width, height, splitRows);
}

function prepareCaption(canvas, text, timing, {
  singleLine = false, layout = captionLayout(canvas, text, timing, singleLine), settleCredits = singleLine,
} = {}) {
  const { width, height } = canvas;
  const context = canvas.getContext('2d');
  const { extensions } = text;
  const entrance = captionMotionOptions(text.motionTuning, 'entrance', text.effect, extensions);
  if (text.effect === 'typewriter') entrance.order = 'parallel';
  const middle = captionMotionOptions(text.motionTuning, 'middle', text.middle?.effect ?? 'none', extensions);
  const outgoing = captionMotionOptions(text.motionTuning, 'exit', text.exit?.effect ?? 'none', extensions);
  const entranceExtension = captionExtensionFor(extensions, 'entrance', text.effect);
  const middleExtension = captionExtensionFor(extensions, 'middle', text.middle?.effect);
  const exitExtension = captionExtensionFor(extensions, 'exit', text.exit?.effect);
  const entryAmount = entrance.intensity / 100;
  const centerAmount = (middle.intensity ?? 100) / 100;
  const exitAmount = (outgoing.intensity ?? 100) / 100;
  const sand = (text.effect === 'sand' || text.exit?.effect === 'sand') && makeCaptionSand(context, layout);
  const liquid = (text.effect === liquidEffect || text.exit?.effect === liquidEffect) && makeCaptionLiquid(context, layout);
  const layerMotion = (usesLayerMotion(text.effect) || usesLayerMotion(text.exit?.effect))
    && makeCaptionLayerMotion(context, layout);
  const [left, top, extent, blockHeight] = layout.wipe;
  const [pivotX, pivotY] = layout.pivot ?? [0, 0];
  const rollThrough = text.effect === 'credits' && !settleCredits && !timing.middle && !timing.exit;
  const still = timing.middle && text.middle.effect === 'still';

  return (time, first, last) => {
    const linear = fraction(time, timing.entrance);
    const progress = motionProgress(linear, entrance.dynamics);
    if (rollThrough && progress === 1) return;
    const remaining = 1 - ease(progress);
    const exit = timing.exit && time >= timing.exitStart
      ? motionProgress(fraction(time - timing.exitStart + 1e-9, timing.exit), outgoing.dynamics) : 0;
    if (exit === 1) return;
    const animation = timing.middle && time > timing.entrance && time < timing.entrance + timing.middle
      ? text.middle.effect : undefined;
    const motion = animation ? motionProgress((time - timing.entrance) / timing.middle, middle.dynamics) : 0;
    context.save();
    let scrollOffset = text.effect === 'credits' ? layout.roll(progress, rollThrough ? 'through' : 'in', entryAmount) : 0;
    if (text.exit?.effect === 'credits' && exit) scrollOffset += layout.roll(exit, 'out', exitAmount);
    context.translate(layout.x, layout.y);
    if (layout.rotation) {
      context.translate(pivotX, pivotY);
      context.rotate(layout.rotation);
      context.translate(-pivotX, -pivotY);
    }
    switch (text.effect) {
      case 'slide':
        move(width * 0.34 * remaining * entryAmount, entrance.detail);
        context.globalAlpha = 1 - remaining;
        break;
      case 'fog':
        if (remaining) context.filter = `blur(${layout.fontSize * 0.37 * remaining * entryAmount}px)`;
        context.globalAlpha = progress ** 1.3;
        break;
      case 'bounce':
        context.translate(0, -height * 0.43 * Math.abs(Math.cos(progress * Math.PI * (entrance.detail - 0.5))) * (1 - progress) ** 1.55 * entryAmount);
        context.globalAlpha = Math.min(1, progress * 5);
        break;
      case 'fade':
        context.globalAlpha = (progress ** 2 * (3 - 2 * progress)) ** entryAmount;
        break;
      case 'zoom': {
        const scale = 1 - 0.48 * remaining * entryAmount;
        context.scale(scale, scale);
        context.globalAlpha = 1 - remaining;
        break;
      }
      case 'wipe': {
        if (progress < 1) clipWipe(0, ease(progress) ** entryAmount, entrance.detail);
        break;
      }
    }
    if (entranceExtension && linear < 1) applyExtension(entranceExtension, progress, entrance);
    if (middleExtension && animation) applyExtension(middleExtension, motion, middle);
    if (animation === 'float') context.translate(0, -layout.fontSize * 0.2 * Math.sin(motion * Math.PI * 2 * middle.detail) * centerAmount);
    if (animation === 'breathe') {
      scaleAroundPivot(1 + Math.sin(motion * Math.PI * middle.detail) ** 2 * 0.12 * centerAmount);
    }
    if (exit) {
      const easing = exit ** 2 * (3 - 2 * exit);
      const effect = text.exit.effect;
      if (exitExtension) applyExtension(exitExtension, exit, outgoing);
      if (effect === 'slide') move(width * 0.44 * easing * exitAmount, outgoing.detail);
      if (effect === 'lift') move(height * 0.49 * easing * exitAmount, outgoing.detail);
      if (effect === 'zoom') scaleAroundPivot(Math.max(0.04, 1 - easing * exitAmount));
      if (effect === 'fog') context.filter = `blur(${layout.fontSize * 0.42 * easing * exitAmount}px)`;
      if (effect === 'wipe') {
        const covered = 1 - (1 - easing) ** exitAmount;
        clipWipe(covered, 1 - covered, outgoing.detail);
      } else if (!exitExtension && effect !== 'credits' && effect !== 'zoom-blur' && !usesOwnLayer(effect) && !usesLayerMotion(effect)) {
        context.globalAlpha = (1 - easing) ** (effect === 'fade' ? exitAmount : 1);
      }
    }
    if (still) {
      context.globalAlpha *= centerAmount;
      if (middle.detail !== 100) scaleAroundPivot(middle.detail / 100);
    }
    const draw = (target, typing) => layout.draw(animation, motion, middle, scrollOffset, target, typing, first, last);
    if (linear < 1 && usesLayerMotion(text.effect)) {
      if (text.effect === 'typewriter') draw(undefined, { progress, options: entrance, elapsed: time, exiting: false });
      else layerMotion(text.effect, progress, entrance, draw);
    } else if (exit && usesLayerMotion(text.exit.effect)) {
      if (text.exit.effect === 'typewriter') draw(undefined, { progress: exit, options: outgoing, elapsed: time - timing.exitStart, exiting: true });
      else layerMotion(text.exit.effect, 1 - exit, outgoing, draw, true);
    } else if (text.effect === 'sand' && linear < 1) sand(motionProgress(1 - linear, entrance.dynamics), entrance, draw);
    else if (text.exit?.effect === 'sand' && exit) sand(exit, outgoing, draw);
    else if (text.effect === liquidEffect && linear < 1) liquid(progress, entrance, draw);
    else if (text.exit?.effect === liquidEffect && exit) liquid(1 - exit, outgoing, draw, true);
    else if (text.effect === 'zoom-blur' && linear < 1) drawZoomBlur(motionProgress(1 - linear, entrance.dynamics), entrance, draw);
    else if (text.exit?.effect === 'zoom-blur' && exit) drawZoomBlur(exit, outgoing, draw);
    else draw();
    context.restore();
  };

  function applyExtension(definition, progress, options) {
    applyCaptionKeyframes(context, definition, progress, options.intensity, [pivotX, pivotY], width, height, layout.fontSize);
  }

  function drawZoomBlur(progress, options, draw) {
    if (progress === 1) return;
    const amount = options.intensity / 100;
    const scale = 1 + (0.13 * progress + 1.04 * progress ** 3.4) * amount;
    const fade = fraction(progress - 0.56, 0.44);
    const opacity = context.globalAlpha * (1 - fade ** 2 * (3 - 2 * fade));
    const blur = fraction(progress - 0.38, 0.62);
    const strength = blur ** 2 * (3 - 2 * blur) * options.detail / 100;

    if (strength > 0.01) {
      // Smaller exposures trail the growing caption around its own pivot.
      const count = 8;
      const spread = Math.min(scale - 1, strength * amount * 0.82);
      context.filter = `blur(${layout.fontSize * strength * 0.12}px)`;
      for (let step = count; step >= 1; step -= 1) {
        const distance = step / count;
        context.save();
        context.globalAlpha = opacity * Math.min(1, strength) * (1 - distance * 0.65) * 0.26;
        scaleAroundPivot(scale - spread * distance);
        draw();
        context.restore();
      }
      context.filter = `blur(${layout.fontSize * strength * 0.065}px)`;
    }
    context.globalAlpha = opacity * (1 - Math.min(1, strength) * 0.84);
    scaleAroundPivot(scale);
    draw();
  }

  function scaleAroundPivot(scale) {
    context.translate(pivotX, pivotY);
    context.scale(scale, scale);
    context.translate(-pivotX, -pivotY);
  }

  function move(distance, direction) {
    const angle = direction * Math.PI / 180;
    context.translate(Math.cos(angle) * distance, Math.sin(angle) * distance);
  }

  function clipWipe(start, width, direction) {
    context.beginPath();
    if (!direction) context.rect(left + extent * start, top, extent * width, blockHeight);
    else {
      const angle = direction * Math.PI / 180;
      const span = extent * Math.abs(Math.cos(angle)) + blockHeight * Math.abs(Math.sin(angle));
      const reserve = Math.hypot(extent, blockHeight);
      context.save();
      context.translate(left + extent / 2, top + blockHeight / 2);
      context.rotate(angle);
      context.rect(span * (start - 0.5), -reserve, span * width, reserve * 2);
      context.restore();
    }
    context.clip();
  }
}

function clearFrame(canvas, transparent) {
  const context = canvas.getContext('2d');
  if (transparent) context.clearRect(0, 0, canvas.width, canvas.height);
  else {
    context.fillStyle = '#000';
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
}

export function makeScene(canvas, text, background, images, duration, { transparent = false, interactive = false } = {}) {
  const drawBackground = prepareBackdrop(canvas, background, images, interactive);
  const drawText = text?.text.trim() ? prepareText(canvas, text, captionTiming(text, duration)) : null;
  return (time, interaction) => {
    clearFrame(canvas, transparent);
    drawBackground(time, interaction);
    drawText?.(time);
  };
}

export function layerBounds(canvas, clip) {
  const { width, height } = canvas;
  if (clip.kind !== 'text') return [0, 0, width, height];
  const timing = captionTiming(clip.data, clip.duration);
  const line = timing.sequence?.lines.reduce((longest, candidate) =>
    !longest || candidate.text.length > longest.text.length ? candidate : longest, null);
  const text = line ? { ...clip.data, text: line.text, runs: runsForLine(clip.data.runs ?? [], line.start, line.end),
    alignments: clip.data.alignments?.[line.index] ? { 0: clip.data.alignments[line.index] } : undefined } : clip.data;
  const layout = captionLayout(canvas, text, timing, Boolean(line), true);
  const { x, y, rotation, pivot = [0, 0] } = layout;
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const bounds = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { bounds: [left, top, w, h], visible } of layout.rows) {
    if (!visible) continue;
    for (const dx of [left - pivot[0], left + w - pivot[0]]) {
      for (const dy of [top - pivot[1], top + h - pivot[1]]) {
        const px = x + pivot[0] + dx * cos - dy * sin;
        const py = y + pivot[1] + dx * sin + dy * cos;
        bounds[0] = Math.min(bounds[0], px);
        bounds[1] = Math.min(bounds[1], py);
        bounds[2] = Math.max(bounds[2], px);
        bounds[3] = Math.max(bounds[3], py);
      }
    }
  }
  const [left, top, right, bottom] = bounds;
  return bounds.every(Number.isFinite) ? [left, top, right - left, bottom - top] : [0, 0, width, height];
}

const layerSurface = (width, height) => Object.assign(document.createElement('canvas'), { width, height });

function makeLayerDrawers(canvas, images, fps, spiral) {
  const context = canvas.getContext('2d');
  const { width, height } = canvas;
  let maskCanvas;
  let effectSurfaces;
  let backgroundCanvas;
  let nestedCanvas;
  let nestedPainter;
  const drawers = new WeakMap();

  function drawMedia(clip, time, media, box) {
    const phase = clipVisualEffect(clip, time, fps);
    const dissolve = phase?.effect === 'dissolve';
    const composite = phase && !dissolve;
    if (composite) effectSurfaces ??= Array.from({ length: 3 }, () => layerSurface(width, height));
    const [image, black, blend] = composite ? effectSurfaces : [];
    const target = image?.getContext('2d') ?? context;
    if (image) target.clearRect(0, 0, width, height);
    if (dissolve) {
      target.save();
      target.filter = `brightness(${dissolveOpacity(phase.progress, phase.options)})`;
    }
    if (clip.mask) {
      maskCanvas ??= layerSurface(width, height);
      paintMaskedVideo(target, maskCanvas, media.frame, media.mask, box, clip.mask.feather);
    } else target.drawImage(media.frame, ...box);
    if (dissolve) target.restore();
    if (!composite) return;

    // Keep the black plate within the source's alpha, including any object mask.
    const plate = black.getContext('2d');
    plate.clearRect(0, 0, width, height);
    plate.fillStyle = '#000';
    plate.fillRect(0, 0, width, height);
    plate.globalCompositeOperation = 'destination-in';
    plate.drawImage(image, 0, 0);
    plate.globalCompositeOperation = 'source-over';
    const effect = blend.getContext('2d');
    effect.clearRect(0, 0, width, height);
    drawTransition(effect, phase.effect, image, black, phase.progress, phase.options, true);
    context.drawImage(blend, 0, 0);
  }

  function prepareLayer(clip) {
    const backdrop = clip.background && prepareBackdrop(canvas, clip.background, images);
    const timing = clip.kind === 'text' ? captionTiming(clip.data, clip.length ?? clip.duration) : null;
    const caption = timing ? prepareText(canvas, clip.data, timing) : null;
    let backdropBuffer;
    let bounds;

    return (time, media, idleTime, edit) => {
      const local = Math.max(0, time - clip.start);
      const backdropTime = idleTime ?? local;
      const transform = edit?.id === clip.id ? edit.transform : clip.transform;
      const transformed = transform && !isDefaultLayerTransform(transform);
      const transformedBackdrop = transformed && clip.kind === 'background' && backdrop;
      if (transformedBackdrop) {
        backgroundCanvas ??= layerSurface(width, height);
        backdropBuffer ??= prepareBackdrop(backgroundCanvas, clip.background, images);
        backgroundCanvas.getContext('2d').clearRect(0, 0, width, height);
        backdropBuffer(backdropTime);
      } else backdrop?.(backdropTime);

      if (transformed) {
        bounds ??= layerBounds(canvas, clip);
        const [left, top, w, h] = bounds;
        const cx = left + w / 2;
        const cy = top + h / 2;
        context.save();
        context.translate(cx + transform.x * width, cy + transform.y * height);
        context.rotate(transform.rotation * Math.PI / 180);
        context.scale(transform.scale, transform.scale);
        context.translate(-cx, -cy);
      }

      if (transformedBackdrop) context.drawImage(backgroundCanvas, 0, 0);
      if (clip.kind === 'effectSample') paintLayerEffectSample(context);
      if (clip.kind === 'audioVisual') {
        const elapsed = idleTime === undefined ? local : idleTime % clip.duration;
        drawAudioVisual(context, clip.data, visualAnalysis(clip.data), clip.offset + elapsed,
          { gain: clipSoundGain(clip, elapsed), frameWidth: width, frameHeight: height });
      }
      if (clip.kind === 'manim') {
        const elapsed = idleTime === undefined ? local : idleTime % clip.duration;
        drawManim(context, clip.data, clip.offset + elapsed, width, height);
      }
      if (clip.kind === 'threejs') {
        const elapsed = idleTime === undefined ? local : idleTime % clip.duration;
        drawThree(context, clip.data, clip.offset + elapsed, width, height);
      }
      if (clip.composition) {
        nestedCanvas ??= layerSurface(width, height);
        nestedPainter ??= makeCompositionPainter(nestedCanvas, images, fps, spiral);
        clearFrame(nestedCanvas, true);
        const local = nestedCompositionTime(clip, time, fps);
        nestedPainter(clip.composition, local, media?.frames, idleTime, undefined, nestedItems(clip, time, fps, canvas),
          idleTime ?? clipTime(clip, time));
        context.drawImage(nestedCanvas, 0, 0);
      }
      if (caption) caption(Math.min(idleTime === undefined ? local : idleTime % clip.duration, timing.duration));
      if (media?.model) {
        const time = idleTime === undefined ? local : idleTime % clip.duration;
        const contentTime = Math.min(time, spatialTextDuration(clip.kind, clip.data));
        context.drawImage(media.model.draw(width, height, contentTime), 0, 0);
      }
      if (media?.frame) {
        const { frame } = media;
        const w = frame.displayWidth ?? frame.videoWidth ?? frame.width;
        const h = frame.displayHeight ?? frame.videoHeight ?? frame.height;
        const scale = Math.max(width / w, height / h);
        const box = [(width - w * scale) / 2, (height - h * scale) / 2, w * scale, h * scale];
        if (transformed) {
          context.beginPath();
          context.rect(0, 0, width, height);
          context.clip();
        }
        drawMedia(clip, time, media, box);
      }
      if (transformed) context.restore();
    };
  }
  return ({ clip, time }, mediaFrames, idleTime, layerEdit) => {
    if (!drawers.has(clip)) drawers.set(clip, prepareLayer(clip));
    drawers.get(clip)(time, mediaFrames?.get(clip), idleTime, layerEdit);
  };
}

function makeLayerMixer(canvas, images, fps, spiral) {
  const { width, height } = canvas;
  let sides;
  let blend;
  return ({ clip, from, to }, time, mediaFrames, idleTime, layerEdit) => {
    sides ??= Array.from({ length: 2 }, () => {
      const surface = layerSurface(width, height);
      return { surface, draw: makeLayerDrawers(surface, images, fps, spiral), context: surface.getContext('2d') };
    });
    for (const [index, layer] of [from, to].entries()) {
      const side = sides[index];
      side.context.clearRect(0, 0, width, height);
      side.draw(layer, mediaFrames, idleTime, layerEdit);
    }
    blend ??= layerSurface(width, height);
    const target = blend.getContext('2d');
    target.clearRect(0, 0, width, height);
    const { effect, tuning } = clip.data;
    drawTransition(target, effect, sides[0].surface, sides[1].surface, (time - clip.start) / clip.duration, tuning?.[effect], true);
    return blend;
  };
}

const compositionPlan = (composition, time, fps, viewport) =>
  composition.motion ? mediaMotionFrames(composition, time, viewport) : layerFramePlan(composition, time, fps);

const clipTime = (clip, time) => Math.max(0, time - clip.start) + clip.offset;

function nestedCompositionTime(clip, time, fps) {
  const { composition } = clip;
  const last = Math.max(0, Math.ceil(composition.duration * fps - 1e-8) - 1) / fps;
  return Math.min(last, clipTime(clip, time));
}

function nestedItems(clip, time, fps, viewport) {
  const local = nestedCompositionTime(clip, time, fps);
  const items = compositionPlan(clip.composition, local, fps, viewport);
  const elapsed = clipTime(clip, time);
  if (elapsed > local) for (const item of items) {
    item.moving = false;
    if (clip.composition.layerEffect && item.clip.kind === 'background') item.time = elapsed;
  }
  return items;
}

function motionPanelSource(canvas, images, fps) {
  const { width, height } = canvas;
  const posters = new WeakMap();
  let scratch;
  let draw;
  return (item, frames) => {
    const { clip, still } = item;
    let image = frames?.get(clip)?.frame;
    if (!clip.file && !image) {
      if (still) image = posters.get(clip);
      if (!image) {
        const w = Math.min(width, 420);
        image = still ? layerSurface(w, Math.max(1, Math.round(height * w / width))) : (scratch ??= layerSurface(width, height));
        const painter = still ? makeLayerDrawers(image, images, fps) : (draw ??= makeLayerDrawers(scratch, images, fps));
        image.getContext('2d').clearRect(0, 0, image.width, image.height);
        painter(item, frames);
        if (still) posters.set(clip, image);
      }
    }
    return image;
  };
}

function makeMotionPainter(canvas, images, fps, spiral) {
  const source = motionPanelSource(canvas, images, fps);
  const context = canvas.getContext('2d');
  return (items, frames) => {
    const shadow = spiral?.shadow(items, canvas);
    if (shadow) context.drawImage(shadow, 0, 0, canvas.width, canvas.height);
    const surface = spiral?.draw(items, item => source(item, frames), canvas);
    if (surface) context.drawImage(surface, 0, 0);
    else for (const item of items) paintMotionPanel(context, source(item, frames), item.panel, canvas.width, canvas.height);
  };
}

function makeCompositionPainter(canvas, images, fps, spiral) {
  const context = canvas.getContext('2d');
  const drawLayer = makeLayerDrawers(canvas, images, fps, spiral);
  const mixLayers = makeLayerMixer(canvas, images, fps, spiral);
  const drawMotion = makeMotionPainter(canvas, images, fps, spiral);
  let source, paintSource, lowerLayers;
  return function paint(composition, time, frames, idleTime, edit, items = compositionPlan(composition, time, fps, canvas),
    effectTime = idleTime ?? time, isolate = true) {
    if (isolate && (composition.layerEffect || items.some(({ clip }) => clip.adjustment))) {
      source ??= layerSurface(canvas.width, canvas.height);
      paintSource ??= makeCompositionPainter(source, images, fps, spiral);
      clearFrame(source, true);
      paintSource(composition, time, frames, idleTime, edit, items, effectTime, false);
      if (composition.layerEffect) drawLayerEffect(context, source, composition.layerEffect, effectTime);
      else context.drawImage(source, 0, 0);
      return;
    }
    const backToFront = [...items].reverse();
    if (composition.motion) drawMotion(backToFront, frames);
    else for (const item of backToFront) {
      if (item.from) context.drawImage(mixLayers(item, time, frames, idleTime, edit), 0, 0);
      else if (item.clip.adjustment) {
        const { clip } = item;
        if (clip.adjustment.area.opacity === 0) continue;
        lowerLayers ??= layerSurface(canvas.width, canvas.height);
        clearFrame(lowerLayers, true);
        lowerLayers.getContext('2d').drawImage(canvas, 0, 0);
        clearFrame(canvas, true);
        drawLayerEffect(context, lowerLayers, clip.adjustment, idleTime ?? clipTime(clip, item.time));
      } else drawLayer(item, frames, idleTime, edit);
    }
  };
}

function makeGpuTimelinePainter(canvas, timeline, images, transparent, engine, display, spiral) {
  const { width, height } = canvas;
  const output = gpuSurface(engine, width, height, display);
  const context = canvas.getContext('2d');
  const panelSource = motionPanelSource(canvas, images, timeline.fps);
  const mix = makeLayerMixer(canvas, images, timeline.fps, spiral);
  const backgrounds = new WeakMap();
  const shadowLayers = new WeakMap();
  const titles = new WeakMap();
  let scratch, rasterLayer, nested;
  const buffer = () => scratch ??= layerSurface(width, height);
  function raster(paint) {
    const target = buffer();
    clearFrame(target, true);
    paint(target);
    return target;
  }
  function backgroundLayer(key, bg, time, pose) {
    const stable = !movingBackground(bg);
    if (!backgrounds.has(bg)) backgrounds.set(bg, prepareBackdrop(buffer(), bg, images));
    const source = stable && output.has(key) ? buffer() : raster(() => backgrounds.get(bg)(time));
    output.add(key, source, pose, stable);
  }
  function panel(batch, item, frames) {
    const source = panelSource(item, frames);
    batch.add(item.clip, source, item.panel, item.clip.kind === 'image' || item.still);
  }
  function drawSpiral(items, frames, key, pose) {
    const shadow = spiral?.shadow(items, canvas);
    if (shadow) {
      if (!shadowLayers.has(key)) shadowLayers.set(key, {});
      output.add(shadowLayers.get(key), shadow, pose);
    }
    let surface = spiral?.draw(items, item => panelSource(item, frames), canvas);
    if (!surface && items[0]?.panel?.gallery) {
      surface = raster(target => {
        const ctx = target.getContext('2d');
        for (const item of items) paintMotionPanel(ctx, panelSource(item, frames), item.panel, width, height);
      });
    }
    if (!surface) return false;
    output.add(key, surface, pose);
    return true;
  }
  function layer(item, frames, idleTime, edit) {
    const { clip, time } = item;
    const phase = clipVisualEffect(clip, time, timeline.fps);
    const transform = edit?.id === clip.id ? edit.transform : clip.transform;
    const pose = transform && { x: .5 + transform.x, y: .5 + transform.y, angle: transform.rotation * Math.PI / 180, scale: transform.scale };
    if (clip.composition) {
      const items = nestedItems(clip, time, timeline.fps, canvas).reverse();
      const framesForItems = frames?.get(clip)?.frames;
      if (drawSpiral(items, framesForItems, clip, pose)) return;
      nested ??= gpuSurface(engine, width, height);
      nested.begin();
      for (const child of items) panel(nested, child, framesForItems);
      output.addLayer(clip, pose, view => nested.finish(true, view));
    } else if (clip.kind === 'background' && usableBackground(clip.background)) {
      backgroundLayer(clip, clip.background, idleTime ?? Math.max(0, time - clip.start), pose);
    } else if (clip.file && !clip.mask && !clip.background && frames?.get(clip)?.frame && (!phase || phase.effect === 'dissolve')) {
      const display = phase ? { ...pose, brightness: dissolveOpacity(phase.progress, phase.options) } : pose;
      output.add(clip, frames.get(clip).frame, display, clip.kind === 'image');
    } else {
      const source = raster(target => {
        rasterLayer ??= makeLayerDrawers(target, images, timeline.fps, spiral);
        rasterLayer(item, frames, idleTime, edit);
      });
      output.add(clip, source);
    }
  }
  function paint(index, time, mediaFrames, idleTime, edit) {
    const scene = timeline.scenes[index];
    output.begin();
    if (usableBackground(scene.background)) {
      backgroundLayer(scene.background, scene.background, Math.max(0, time - scene.backgroundStart / timeline.fps));
    }
    if (scene.composition) {
      const local = Math.max(0, time - scene.start / timeline.fps);
      const frames = mediaFrames.get(index);
      const items = compositionPlan(scene.composition, local, timeline.fps, canvas).reverse();
      if (!drawSpiral(items, frames, scene.composition)) for (const item of items) {
        if (item.panel) panel(output, item, frames);
        else if (item.from) output.add(item.clip, mix(item, local, frames, idleTime, edit));
        else layer(item, frames, idleTime, edit);
      }
    }
    if (scene.text && ((scene.contentEnd ?? scene.end) === scene.end || time * timeline.fps + 1e-7 < scene.contentEnd)) {
      if (!titles.has(scene)) titles.set(scene, prepareText(buffer(), scene.text, scene.timing));
      output.add(scene, raster(() => titles.get(scene)(sceneTime(scene, timeline.fps, time))));
    }
    const result = output.finish(transparent);
    if (display) return result;
    // Export and transition effects consume a persistent, captureable frame.
    context.save();
    context.globalCompositeOperation = 'copy';
    context.drawImage(result, 0, 0);
    context.restore();
  }
  paint.close = () => { output.close(); nested?.close(); };
  return paint;
}

function makeTimelinePainter(canvas, timeline, images, transparent, spiral) {
  const titles = timeline.scenes.map(({ text, timing }) => text ? prepareText(canvas, text, timing) : null);
  const drawComposition = makeCompositionPainter(canvas, images, timeline.fps, spiral);
  let activeBackground;
  let drawBackground;
  return (index, time, mediaFrames, idleTime, layerEdit) => {
    const scene = timeline.scenes[index];
    if (!drawBackground || activeBackground !== scene.background) {
      activeBackground = scene.background;
      drawBackground = prepareBackdrop(canvas, activeBackground, images);
    }
    clearFrame(canvas, transparent);
    drawBackground(Math.max(0, time - scene.backgroundStart / timeline.fps));
    if (scene.composition) {
      const local = Math.max(0, time - scene.start / timeline.fps);
      drawComposition(scene.composition, local, mediaFrames.get(index), idleTime, layerEdit);
    }
    if (titles[index] && ((scene.contentEnd ?? scene.end) === scene.end || time * timeline.fps + 1e-7 < scene.contentEnd)) {
      titles[index](sceneTime(scene, timeline.fps, time));
    }
  };
}

export function makeTimelineScene(canvas, timeline, images, { transparent = false, engine, preview = false, display, motionProxies, embeddedMasks } = {}) {
  const painters = [];
  const surfacePlan = (composition) => composition ? [composition, ...composition.layers.flatMap(clip =>
    clip.disabled ? [] : surfacePlan(clip.composition))] : [];
  const compositions = timeline.scenes.flatMap(({ composition }) => surfacePlan(composition));
  const motions = compositions.map(({ motion }) => motion).filter(Boolean);
  const usesMesh = effect => effect === 'spiral' || Object.hasOwn(galleryEffects, effect);
  const spiral = motions.some(({ effect }) => usesMesh(effect)) ? makeSpiralPainter() : null;
  const spiralLoading = spiral && loadSpiralView();
  let enabled = Boolean(engine?.usable && !compositions.some(({ layerEffect, layers }) =>
    layerEffect || layers.some(clip => !clip.disabled && clip.adjustment)));
  let usedGpu = false;
  let usedCanvas = false;
  function painter(target) {
    let active, gpu;
    function dispose() { active?.close?.(); active = null; }
    painters.push(dispose);
    return (...args) => {
      if (enabled && engine.usable) {
        try {
          active ??= makeGpuTimelinePainter(target, timeline, images, transparent, engine, target === canvas ? display : null, spiral);
          gpu = true;
          const direct = active(...args);
          usedGpu = true;
          return direct;
        } catch { enabled = false; }
      }
      if (gpu) { dispose(); gpu = false; }
      active ??= makeTimelinePainter(target, timeline, images, transparent, spiral);
      active(...args);
      usedCanvas = true;
    };
  }
  const draw = painter(canvas);
  const context = canvas.getContext('2d');
  const lastScene = timeline.scenes.at(-1);
  const lastFrame = (lastScene?.end ?? 1) - 1;
  const clips = timeline.scenes.flatMap(({ composition }) => compositionLayers(composition));
  const media = clips.some(({ file, kind }) => file && kind !== 'audio') ? createLayerMedia(preview ? canvas : undefined, Boolean(engine?.videoPipeline)) : null;
  const motionVideo = preview && (engine?.videoPipeline || spiral) && motions.length && media ? createMotionVideoPreview(motionProxies) : null;
  const masks = clips.some(({ mask }) => mask) ? createVideoMaskReaders(embeddedMasks) : null;
  const hasSpatialText = clips.some(({ kind }) => isSpatialText(kind));
  const visuals = clips.filter(({ kind }) => kind === 'audioVisual');
  const manims = clips.filter(({ kind }) => kind === 'manim');
  const threes = clips.filter(({ kind }) => kind === 'threejs');
  const models = new Map();
  const videoPosters = new Map();
  let posterQueue = Promise.resolve();
  let closed = false;
  function videoPoster(clip, time) {
    const key = `${clip.file.id}:${time.toFixed(7)}`;
    if (!videoPosters.has(key)) {
      const job = posterQueue.then(async () => {
        if (closed) return null;
        const reader = createLayerMedia({ width: 420, height: 236 });
        try {
          const frame = await reader.frame(clip, time, 0, motionProxies?.get(clip.file.id));
          if (!frame) return null;
          const width = frame.videoWidth ?? frame.width;
          const height = frame.videoHeight ?? frame.height;
          const scale = Math.min(1, 420 / Math.max(width, height));
          const canvas = layerSurface(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
          canvas.getContext('2d').drawImage(frame, 0, 0, canvas.width, canvas.height);
          return canvas;
        } finally { reader.close(); }
      });
      posterQueue = job.catch(() => {});
      videoPosters.set(key, job);
    }
    return videoPosters.get(key);
  }
  let mediaFrames = new Map();
  let layers;
  const position = (time) => {
    const spiralStillMoving = usesMesh(lastScene?.composition?.motion?.effect) && time < lastScene.end / timeline.fps;
    if (!spiralStillMoving && (timeline.frameCount > lastFrame + 1 || lastScene?.composition)) time = Math.min(time, lastFrame / timeline.fps);
    const index = sceneAt(timeline, time);
    const transition = timeline.scenes[index]?.transition;
    return { time, index, transition: transition && time * timeline.fps + 1e-7 >= transition.start ? transition : null };
  };
  const paint = (at, _interaction, idleTime, layerEdit) => {
    if (!timeline.scenes.length) { clearFrame(canvas, transparent); return; }
    const { time, index, transition } = position(at);
    if (!transition) {
      return draw(index, time, mediaFrames, idleTime, layerEdit);
    }
    layers ??= [index, index + 1].map(() => {
      const layer = document.createElement('canvas');
      Object.assign(layer, { width: canvas.width, height: canvas.height });
      return { canvas: layer, draw: painter(layer) };
    });
    const [outgoing, incoming] = layers;
    outgoing.draw(index, time, mediaFrames);
    incoming.draw(index + 1, time, mediaFrames);
    if (transparent) clearFrame(canvas, true);
    drawTransition(context, transition.effect, outgoing.canvas, incoming.canvas,
      (time * timeline.fps - transition.start) / (transition.end - transition.start), transition.options, transparent);
  };
  if (media || hasSpatialText || spiral || visuals.length || manims.length || threes.length) {
    paint.prepare = async (at, playing = false) => {
      if (spiralLoading) await spiralLoading;
      if (visuals.length) await Promise.all(visuals.map(({ data }) => loadVisualAnalysis(data)));
      if (manims.length) await Promise.all(manims.map(({ data }) => loadManim(data, canvas.width, canvas.height)));
      if (threes.length) await Promise.all(threes.map(({ data }) => loadThree(data, canvas.width, canvas.height)));
      const { time, index, transition } = position(at);
      const liveVideo = playing && ((enabled && engine?.usable) || spiral) && at <= time + 1e-7 ? motionVideo : null;
      const active = (transition ? [index, index + 1] : [index]).map((sceneIndex) => {
        const { composition, start } = timeline.scenes[sceneIndex];
        const local = Math.max(0, time - start / timeline.fps);
        const groups = [];
        function visit(items, scope, parent, owner) {
          const index = groups.length;
          const frames = [];
          groups.push({ scope, frames, parent, clip: owner });
          const seen = new Set();
          for (const item of items.flatMap(item => item.from ? [item.from, item.to] : [item])) {
            const { clip } = item;
            if (!clip.composition) frames.push(item);
            else if (!seen.has(clip)) {
              seen.add(clip);
              visit(nestedItems(clip, item.time, timeline.fps, canvas), [scope, clip.id], index, clip);
            }
          }
        }
        visit(composition ? compositionPlan(composition, local, timeline.fps, canvas) : [], sceneIndex);
        return [sceneIndex, groups];
      });
      const groups = active.flatMap(([, groups]) => groups);
      for (const group of groups) {
        const offsets = new Map();
        group.frames = group.frames.map((item) => {
          const { clip, time, still, panel } = item;
          if (clip.kind !== 'video' || still || panel) return item;
          const reader = JSON.stringify([clip.file.id, Math.round((clip.offset - clip.start) * 1e6)]);
          const timestamp = (Math.max(0, time - clip.start) + clip.offset).toFixed(7);
          const previous = offsets.get(reader);
          if (previous !== undefined && previous !== timestamp) return item;
          offsets.set(reader, timestamp);
          return { ...item, reader };
        });
      }
      const canPlayLive = (item) => (enabled && engine?.usable || item.panel?.spiral || item.panel?.gallery) && liveVideo?.handles(item);
      if (liveVideo) liveVideo.update(groups.map(({ scope, frames }) => ({ scope, frames: frames.filter(canPlayLive) })));
      else motionVideo?.close();
      media?.retain(groups.map(({ scope, frames }) => [scope, frames.filter(item => !canPlayLive(item))]));
      async function prepareGroup({ scope, frames }) {
        // Three.js frames are made here, so that the drawing that follows need not wait for them.
        for (const { clip, time: at } of frames) {
          if (clip.kind === 'threejs') await prepareThreeFrame(clip.data, clip.offset + Math.max(0, at - clip.start), canvas.width, canvas.height);
        }
        const decoded = new Map();
        const requested = frames.filter(({ clip }) => clip.file || isSpatialText(clip.kind));
        const mesh = requested[0]?.panel;
        const unique = mesh?.spiral || mesh?.gallery ? [...new Map(requested.map(item => [item.clip, item])).values()] : requested;
        const results = await Promise.all(unique.map(async (item) => {
          const { clip, time: at, still } = item;
          if (canPlayLive(item)) return [clip, { get frame() { return liveVideo.frame(scope, item); } }];
          if (isSpatialText(clip.kind)) {
            if (!models.has(clip.data)) models.set(clip.data, makeSpatialTextView(clip.kind, clip.data));
            return [clip, { model: await models.get(clip.data) }];
          }
          const time = Math.max(0, at - clip.start) + clip.offset;
          if (still && clip.kind === 'video') return [clip, { frame: await videoPoster(clip, time) }];
          const key = `${clip.file.id}:${time.toFixed(7)}`;
          const proxy = item.panel && motionProxies?.get(clip.file.id);
          if (!decoded.has(key)) decoded.set(key, media.frame(clip, time, scope, proxy, item.reader));
          const [frame, mask] = await Promise.all([
            decoded.get(key),
            clip.mask && masks.at(clip.mask.id, time),
          ]);
          return [clip, { frame, mask }];
        }));
        return new Map(results);
      }
      const entries = await Promise.all(active.map(async ([sceneIndex, groups]) => {
        const frames = await Promise.all(groups.map(prepareGroup));
        groups.forEach(({ parent, clip }, index) => {
          if (parent !== undefined) frames[parent].set(clip, { frames: frames[index] });
        });
        return [sceneIndex, frames[0]];
      }));
      mediaFrames = new Map(entries);
    };
  }
  paint.backend = () => usedGpu ? usedCanvas ? 'WebGPU / Canvas 2D' : 'WebGPU' : 'Canvas 2D';
  paint.hasLiveVideo = Boolean(motionVideo);
  paint.close = () => {
    if (closed) return;
    closed = true;
    painters.forEach(dispose => dispose());
    spiral?.close();
    motionVideo?.close();
    media?.close();
    masks?.close();
    for (const model of models.values()) void model.then((view) => view.dispose(), () => {});
    models.clear();
    videoPosters.clear();
  };
  return paint;
}
