// Turns what a block holds into a ManimGX scene file. Manim Community code is accepted by
// renaming its import; a block without a class is taken as the body of construct().
const threeD = /\b(set_camera_orientation|ThreeDAxes|begin_ambient_camera_rotation|move_camera|add_fixed_in_frame_mobjects)\b/;

/** Whether a block's code works with a 3D camera. */
export const isManim3D = (code) => threeD.test(code) || /\bThreeDScene\b/.test(code);

export function prepareManimSource(code) {
  const source = String(code ?? '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ')
    .replace(/^([ \t]*)from\s+manim(?:lib)?\s+import\b/gm, '$1from manimgx import')
    .replace(/^([ \t]*)import\s+manim\b(?!gx)(?![ \t]+as\b)/gm, '$1import manimgx as manim')
    .replace(/^([ \t]*)import\s+manim\b(?!gx)/gm, '$1import manimgx');
  if (/^class\s+\w+/m.test(source)) return { source, offset: 0 };
  const lines = source.split('\n');
  const header = lines.filter((line) => /^(from|import)\s/.test(line));
  const body = lines.map((line) => /^(from|import)\s/.test(line) ? '' : line);
  const head = ['import manimgx as m', 'from manimgx import *', 'import numpy as np', ...header,
    `class Block(${threeD.test(source) ? 'ThreeDScene' : 'Scene'}):`, '    def construct(self):'];
  return {
    source: [...head, ...body.map((line) => `        ${line}`), '        pass', ''].join('\n'),
    offset: head.length,
  };
}
