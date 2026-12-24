import { captionSize, graphemeSegments } from './caption-format';
import { loadText3DFonts } from './text3d-fonts';
import { makeGlyphOutline } from './text3d-geometry';

const alignmentOffsets = { left: 0, center: .5, right: 1, justify: 0 };
const hasCluster = (font, cluster) => Array.from(cluster).every((char) => font.hasGlyphForCodePoint(char.codePointAt(0)));

export async function makeText3DLayout(data) {
  const { shape, position, runs = [], alignments = {} } = data;
  const faces = new Map();
  const missing = new Set();
  let start = 0, runIndex = 0;
  const rows = data.text.split('\n').map((line, index) => {
    const align = alignments[index] ?? position.align;
    const entries = Array.from(graphemeSegments(line), ({ segment, index }) => {
      const offset = start + index;
      while (runs[runIndex]?.end <= offset) runIndex++;
      const run = runs[runIndex]?.start <= offset ? runs[runIndex] : {};
      const font = run.font ?? data.font;
      const weight = run.weight ?? data.weight;
      const key = JSON.stringify([font, weight]);
      if (!faces.has(key)) faces.set(key, { font, weight, text: '', fontFile: data.fontFiles?.[font] ?? (font === data.font ? data.fontFile : undefined),
        glyphs: new Map(), kerning: new Map() });
      const face = faces.get(key);
      const normalized = segment === '\t' ? '    ' : (run.uppercase ? segment.toUpperCase() : segment).normalize('NFC');
      face.text += normalized;
      return { segment: normalized, offset, face, scale: (run.size ?? captionSize.default) / captionSize.default, italic: Boolean(run.italic),
        tracking: (run.tracking ?? 0) / captionSize.default };
    });
    start += line.length + 1;
    return { index, align, entries, spacing: (data.lineSpacing?.[index] ?? 0) / captionSize.default, nonempty: Boolean(line.trim()) };
  });
  let substituted = false;
  await Promise.all([...faces.values()].map(async (face) => {
    const loaded = await loadText3DFonts(face);
    face.fonts = loaded.fonts;
    substituted ||= loaded.substituted;
  }));
  const glyph = ({ segment, scale, italic, face }) => {
    const key = JSON.stringify([segment, scale, italic]);
    if (!face.glyphs.has(key)) {
      const selected = face.fonts.find((font) => hasCluster(font, segment));
      if (!selected && segment.trim()) missing.add(segment);
      const font = selected ?? face.fonts.find((font) => hasCluster(font, '?'));
      const outline = makeGlyphOutline(font, selected ? segment : segment.trim() ? '?' : ' ', shape, italic);
      if (scale !== 1) outline.geometry?.scale(scale, scale, scale);
      face.glyphs.set(key, { font, glyph: selected ? segment : '?', advance: outline.advance * scale, geometry: outline.geometry,
        x: outline.x * scale, y: outline.y * scale, w: outline.w * scale, h: outline.h * scale });
    }
    return face.glyphs.get(key);
  };
  function kerningFor(previous, current, face, scale) {
    const pair = JSON.stringify([previous.glyph, current.glyph]);
    if (!face.kerning.has(pair)) {
      const layout = current.font.layout(previous.glyph + current.glyph, { liga: false, clig: false, dlig: false });
      const measured = layout.positions.reduce((width, part) => width + part.xAdvance, 0) / current.font.unitsPerEm;
      face.kerning.set(pair, Math.min(.09, Math.max(-.14, measured - (previous.advance + current.advance) / scale)));
    }
    return face.kerning.get(pair) * scale;
  }
  let baseline = 0, lastRow, depth = 0;
  for (const [rowNumber, row] of rows.entries()) {
    let pen = 0, previous, previousEntry, lastTracking = 0, gaps = 0;
    row.letters = [];
    row.size = row.entries.length ? Math.max(...row.entries.map(({ scale }) => scale)) : 1;
    if (rowNumber) {
      const lead = (lastRow.size + row.size) * position.leading / 2;
      baseline -= Math.max(lead * .25, lead + (lastRow.spacing + row.spacing) / 2);
    }
    lastRow = row;
    for (const entry of row.entries) {
      const current = glyph(entry);
      if (previous?.font === current.font && previous.geometry && current.geometry && previousEntry.scale === entry.scale) {
        pen += kerningFor(previous, current, entry.face, entry.scale);
      }
      if (current.geometry) {
        if (previous && !previous.geometry && row.letters.length) gaps++;
        const { min, max } = current.geometry.boundingBox;
        const d = max.z - min.z;
        depth = Math.max(depth, d);
        row.letters.push({ ...current, x: pen + current.x, y: current.y + baseline, offset: entry.offset, d, gaps });
      }
      const base = current.advance + position.tracking * entry.scale;
      if (entry.tracking) {
        const advance = Math.max(current.advance * .15, base + entry.tracking);
        lastTracking = advance - current.advance;
        pen += advance;
      } else {
        lastTracking = position.tracking * entry.scale;
        pen += base;
      }
      previous = current;
      previousEntry = entry;
    }
    row.width = Math.max(0, pen - lastTracking);
    row.gaps = gaps;
  }

  const width = Math.max(0, ...rows.map((row) => row.width));
  const visibleRows = rows.filter(({ nonempty }) => nonempty);
  const letters = [];
  for (const row of visibleRows) {
    const rowIndex = letters.length;
    const slack = width - row.width;
    const justify = row.align === 'justify' && row.gaps ? slack / row.gaps : 0;
    for (const letter of row.letters) {
      letter.x += slack * alignmentOffsets[row.align] + letter.gaps * justify;
      letter.row = row.index;
      letter.index = letters.length;
      letters.push(letter);
    }
    row.first = rowIndex;
  }
  if (!letters.length) return { letters, rows: visibleRows, width: 0, height: 0, singleHeight: 0, depth, missing: [...missing], substituted };
  const left = Math.min(...letters.map(({ x, w }) => x - w / 2));
  const right = Math.max(...letters.map(({ x, w }) => x + w / 2));
  const bottom = Math.min(...letters.map(({ y, h }) => y - h / 2));
  const top = Math.max(...letters.map(({ y, h }) => y + h / 2));
  for (const letter of letters) {
    letter.x -= (left + right) / 2;
    letter.y -= (bottom + top) / 2;
  }
  for (const row of visibleRows) {
    const bottom = Math.min(...row.letters.map(({ y, h }) => y - h / 2));
    const top = Math.max(...row.letters.map(({ y, h }) => y + h / 2));
    const left = Math.min(...row.letters.map(({ x, w }) => x - w / 2));
    const right = Math.max(...row.letters.map(({ x, w }) => x + w / 2));
    row.centerY = row.letters.length ? (bottom + top) / 2 : 0;
    row.centerX = row.letters.length ? (left + right) / 2 : 0;
    row.height = row.letters.length ? top - bottom : 0;
    row.width = row.letters.length ? right - left : 0;
  }
  return { letters, rows: visibleRows, width: right - left, height: top - bottom,
    singleHeight: Math.max(0, ...visibleRows.map(({ height }) => height)), depth, missing: [...missing], substituted };
}
