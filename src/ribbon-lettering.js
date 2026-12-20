// Monoline lettering for the route generator. Each stroke is a continuous
// path on a 10-by-10 grid, with Y increasing down the letter.
const strokes = {
  A: '0,10 4,0 6,0 10,10|2,6 8,6', B: '0,10 0,0 6,0 9,1 9,4 6,5 10,6 10,9 7,10 0,10|0,5 6,5',
  C: '10,1 8,0 2,0 0,2 0,8 2,10 8,10 10,9', D: '0,10 0,0 5,0 10,3 10,7 5,10 0,10',
  E: '10,0 0,0 0,10 10,10|0,5 8,5', F: '10,0 0,0 0,10|0,5 8,5',
  G: '10,1 8,0 2,0 0,2 0,8 2,10 8,10 10,8 10,5 5,5', H: '0,10 0,0|10,0 10,10|0,5 10,5',
  I: '1,0 9,0|5,0 5,10|1,10 9,10', J: '2,0 10,0 10,8 8,10 2,10 0,8',
  K: '0,10 0,0|10,0 0,6 10,10', L: '0,0 0,10 10,10',
  M: '0,10 0,0 5,6 10,0 10,10', N: '0,10 0,0 10,10 10,0',
  O: '5,0 8,0 10,2 10,8 8,10 2,10 0,8 0,2 2,0 5,0', P: '0,10 0,0 7,0 10,2 10,4 7,6 0,6',
  Q: '5,0 8,0 10,2 10,8 8,10 2,10 0,8 0,2 2,0 5,0|6,7 11,11', R: '0,10 0,0 7,0 10,2 10,4 7,5 0,5|5,5 10,10',
  S: '10,1 8,0 2,0 0,2 0,4 3,5 7,5 10,6 10,8 8,10 2,10 0,9', T: '0,0 10,0|5,0 5,10',
  U: '0,0 0,8 2,10 8,10 10,8 10,0', V: '0,0 4,10 6,10 10,0',
  W: '0,0 1.5,10 3,10 5,5 7,10 8.5,10 10,0', X: '0,0 10,10|10,0 0,10',
  Y: '0,0 5,5 10,0|5,5 5,10', Z: '0,0 10,0 0,10 10,10',
  0: '5,0 8,0 10,2 10,8 8,10 2,10 0,8 0,2 2,0 5,0|2,8 8,2', 1: '2,2 5,0 5,10|1,10 9,10',
  2: '0,2 2,0 8,0 10,2 10,4 0,10 10,10', 3: '0,0 8,0 10,2 10,3 7,5 3,5|7,5 10,7 10,8 8,10 0,10',
  4: '8,10 8,0 0,7 10,7', 5: '10,0 0,0 0,5 7,5 10,6 10,8 8,10 0,10',
  6: '10,1 8,0 3,0 0,4 0,8 2,10 8,10 10,8 10,6 8,5 0,5', 7: '0,0 10,0 3,10',
  8: '5,0 8,0 10,2 10,3 7,5 10,7 10,8 8,10 2,10 0,8 0,7 3,5 0,3 0,2 2,0 5,0|3,5 7,5',
  9: '0,9 2,10 7,10 10,6 10,2 8,0 2,0 0,2 0,4 2,5 10,5',
  '!': '5,0 5,6|5,9 5,10', '?': '0,2 2,0 8,0 10,2 10,4 5,6 5,7|5,9 5,10',
  '.': '4,9 4,10', ',': '5,9 3,12', ':': '5,3 5,4|5,8 5,9', '-': '1,5 9,5',
  '+': '0,5 10,5|5,1 5,9', '/': '0,10 10,0', '&': '10,10 1,3 1,1 3,0 6,0 8,2 0,7 0,9 2,10 6,10 10,5',
};

const accents = {
  '\u0301': '4,-2 7,-4', '\u0300': '3,-4 6,-2', '\u0308': '3,-3 3,-2|7,-3 7,-2',
  '\u030b': '2,-2 5,-4|6,-2 9,-4', '\u0302': '2,-2 5,-4 8,-2',
  '\u030c': '2,-4 5,-2 8,-4', '\u0303': '1,-2 4,-4 6,-2 9,-4', '\u0327': '5,11 4,13',
  '\u030a': '4,-2 3,-3 4,-4 6,-4 7,-3 6,-2 4,-2',
};
const narrow = new Set(['I', '1', '!', '.', ',', ':']);
const decode = route => route.split('|').map(stroke => stroke.split(' ').map(point => point.split(',').map(Number)));
const alphabet = Object.fromEntries(Object.entries(strokes).map(([key, route]) => [key, decode(route)]));
const marks = Object.fromEntries(Object.entries(accents).map(([key, route]) => [key, decode(route)]));

export function ribbonLettering(text, tracking) {
  const routes = [], missing = new Set();
  const rows = text.toLocaleUpperCase('hu').split('\n').map(line => [...line.normalize('NFC')]);
  const letterGap = .24 + tracking;
  for (const [row, letters] of rows.entries()) {
    let pen = 0;
    const placed = [];
    for (const letter of letters) {
      if (/\s/u.test(letter)) { pen += .56; continue; }
      const [base, ...accent] = [...letter.normalize('NFD')];
      if (!alphabet[base]) missing.add(letter);
      const ratio = narrow.has(base) ? .56 : .82;
      const paths = [...(alphabet[base] ?? alphabet['?']), ...accent.flatMap(mark => marks[mark] ?? [])];
      placed.push({ paths, x: pen, ratio });
      pen += ratio + letterGap;
    }
    for (const [index, { paths, x, ratio }] of placed.entries()) {
      for (const [stroke, points] of paths.entries()) {
        routes.push({ row, index, stroke, points: points.map(([u, v]) => [
          x - Math.max(0, pen - letterGap) / 2 + u * ratio / 10, .5 - v / 10 - row * 1.64, 0,
        ]) });
      }
    }
  }
  if (!routes.length) return { routes, width: 0, height: 0, missing: [...missing] };
  const points = routes.flatMap(route => route.points);
  const left = Math.min(...points.map(([x]) => x)), right = Math.max(...points.map(([x]) => x));
  const bottom = Math.min(...points.map(([, y]) => y)), top = Math.max(...points.map(([, y]) => y));
  for (const point of points) {
    point[0] -= (left + right) / 2;
    point[1] -= (bottom + top) / 2;
  }
  return { routes, width: right - left, height: top - bottom, missing: [...missing] };
}
