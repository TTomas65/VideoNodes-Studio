function stepCount(progress, count, batch) {
  return progress === 1 ? count : Math.floor(progress * count / batch) * batch;
}

export function paintTypewriterLine(ctx, frame, total, line, paint) {
  const { progress, options, exiting, elapsed } = frame;
  const { start, count, left, width, top, height, boundary } = line;
  if (!count) return;
  const lineStart = options.order === 'bottom' ? total - start - count : start;
  const parallel = options.order === 'parallel';
  const steps = parallel ? stepCount(progress, count, options.batch)
    : stepCount(progress, total, options.batch) - lineStart;
  const written = Math.max(0, Math.min(count, steps));
  const visible = exiting ? count - written : written;
  const fromRight = (options.direction === 'rtl') !== exiting;
  const active = steps >= 0 && steps < count;
  const caret = active && (options.cursor === 'solid' || options.cursor === 'blink' && Math.floor(elapsed * options.blinkRate * 2) % 2 === 0);
  const edge = (visible > 0 && visible < count) || caret ? left + boundary(fromRight ? count - visible : visible) : left;
  const pad = height * 0.3;

  if (visible === count) paint();
  else if (visible) {
    ctx.save();
    ctx.beginPath();
    const clipStart = fromRight ? edge : left - pad;
    const clipEnd = fromRight ? left + width + pad : edge;
    ctx.rect(clipStart, top - pad, Math.max(0, clipEnd - clipStart), height + 2 * pad);
    ctx.clip();
    paint();
    ctx.restore();
  }
  if (caret) {
    const thickness = Math.max(1, height * 0.036 * options.caretWidth / 100);
    ctx.save();
    ctx.fillStyle = options.caretColor;
    ctx.fillRect(edge - thickness / 2, top + height * 0.12, thickness, height * 0.72);
    ctx.restore();
  }
}
