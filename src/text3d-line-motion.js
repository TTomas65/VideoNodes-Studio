import { letterMotionContext, prepareLetterMotion, text3DEntranceTime, text3DLineTiming } from './text3d-motion.js';

const hidden = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 0, sy: 0, sz: 0, glow: 0 };

export function prepareText3DLineMotion(data, layout) {
  const { letters, rows, width, height } = layout;
  const contexts = letters.map((letter, index) => letterMotionContext(letter, index, letters.length, width, height));
  const timing = text3DLineTiming(data);
  const sequential = timing.mode === 'sequential';
  const rowTimes = rows.map((row) => {
    const line = row.letters.map((letter, index) => {
      const context = letterMotionContext(sequential ? { ...letter, index, y: letter.y - row.centerY } : letter,
        index, row.letters.length, row.width, row.height);
      contexts[letter.index].lineContext = context;
      return context;
    });
    const motion = timing.motion ?? data.motion;
    return { row, at: prepareLetterMotion({ motion }, line) };
  });
  const all = prepareLetterMotion(data, contexts);
  if (!rowTimes.length || timing.mode === 'multiline') return all;
  if (sequential) return (time) => {
    const index = Math.min(rowTimes.length - 1, Math.max(0, Math.floor((time + 1e-8) / timing.span)));
    const { row, at } = rowTimes[index];
    const frame = at(time - index * timing.span);
    return { ...frame, row, offsetY: -row.centerY,
      letter: (index) => letters[index].row === row.index ? frame.letter(index - row.first) : hidden };
  };
  const entrance = text3DEntranceTime(data);
  if (!timing.step) return all;
  return (time) => {
    if (time >= timing.entrance && !timing.traversal) return all(time - timing.shift, time);
    const index = Math.min(rowTimes.length - 1, Math.max(0, Math.floor((time + 1e-8) / timing.step)));
    const { row, at } = rowTimes[index];
    const local = time - index * timing.step;
    const frame = at(timing.traversal ? local : Math.min(local, entrance), time);
    // Settled rows use the same float clock and glyph phases before and after the shared middle phase begins.
    const settled = timing.traversal ? null : all(entrance, time);
    return { ...frame, row, zoom: 0, letter(letterIndex) {
      const letter = letters[letterIndex];
      if (letter.row === row.index) return frame.letter(letterIndex - row.first);
      return settled && letter.row < row.index ? settled.letter(letterIndex) : hidden;
    } };
  };
}
