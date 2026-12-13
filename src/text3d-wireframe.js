import { CanvasTexture, DoubleSide, MeshBasicMaterial, RepeatWrapping } from 'three';

const tiles = new Map();
const resolution = 128;

function gridTile(pattern, thickness) {
  const key = `${pattern}/${thickness}`;
  if (tiles.has(key)) return tiles.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = resolution;
  const context = canvas.getContext('2d');
  context.scale(resolution, resolution);
  context.strokeStyle = '#fff';
  context.lineWidth = thickness / 100;
  context.lineJoin = 'round';
  context.beginPath();
  const paths = {
    square() {
      for (const edge of [0, 1]) {
        line(edge, -1, edge, 2);
        line(-1, edge, 2, edge);
      }
    },
    diamond() {
      for (let offset = -2; offset <= 2; offset++) {
        line(-1, -1 + offset, 2, 2 + offset);
        line(-1, 2 + offset, 2, -1 + offset);
      }
    },
    triangle() {
      for (let row = -1; row <= 2; row++) {
        const y = row / 2;
        const stagger = (row & 1) / 2;
        line(-1, y, 2, y);
        for (let col = -1; col <= 2; col++) {
          const x = col + stagger;
          line(x, y, x + .5, y + .5);
          line(x, y, x - .5, y + .5);
        }
      }
    },
    hexagon() {
      for (let row = -1; row <= 3; row++) {
        const y = row / 2, stagger = (row & 1) / 2;
        for (let col = -1; col <= 2; col++) {
          const x = col + stagger;
          context.moveTo(x, y - 1 / 3);
          context.lineTo(x + .5, y - 1 / 6);
          context.lineTo(x + .5, y + 1 / 6);
          context.lineTo(x, y + 1 / 3);
          context.lineTo(x - .5, y + 1 / 6);
          context.lineTo(x - .5, y - 1 / 6);
          context.closePath();
        }
      }
    },
  };
  function line(x1, y1, x2, y2) {
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
  }
  paths[pattern]();
  context.stroke();
  tiles.set(key, canvas);
  return canvas;
}

export function makeWireGridMaterial({ pattern, density, thickness }, color) {
  const map = new CanvasTexture(gridTile(pattern, thickness));
  map.wrapS = map.wrapT = RepeatWrapping;
  const heightToWidth = pattern === 'hexagon' || pattern === 'triangle' ? Math.sqrt(3) : 1;
  map.repeat.set(density, density / heightToWidth);
  map.updateMatrix();
  const material = new MeshBasicMaterial({ color, map, alphaTest: .3, side: DoubleSide, toneMapped: false });
  material.name = 'wireGlass';
  material.userData.wireGrid = true;
  return material;
}
