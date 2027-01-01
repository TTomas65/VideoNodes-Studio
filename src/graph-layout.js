export const canvasGrid = 22;
export const canvasDot = 1.6;
export const cardHeights = { text: 600, text3d: 330, ribbonText: 350, background: 350, aiImage: 265, texture: 270, layerEditor: 270, layerEffect: 232, audioVisual: 320, manim: 300, threejs: 300, sfx: 240, mediaMotion: 285, html: 444, transition: 334, audio: 200, render: 760, video: 500 };

const snap = (value) => Math.round(value / canvasGrid) * canvasGrid;
const roundUp = (value) => Math.ceil(value / canvasGrid) * canvasGrid;
const widthOf = (node) => node.measured?.width || node.width;
const heightOf = (node) => node.measured?.height || cardHeights[node.type];
const horizontalGap = canvasGrid * 5;
const verticalGap = canvasGrid * 3;
export const cardArrangements = { horizontal: 'Vízszintes folyamat', vertical: 'Függőleges folyamat',
  grid: 'Kompakt rács', types: 'Kártyatípusok szerint' };

export function cardGroupBounds(cards) {
  const x = Math.min(...cards.map((card) => card.position.x)) - 20;
  const y = Math.min(...cards.map((card) => card.position.y)) - 54;
  const right = Math.max(...cards.map((card) => card.position.x + widthOf(card))) + 20;
  const bottom = Math.max(...cards.map((card) => card.position.y + heightOf(card))) + 20;
  return { x, y, width: right - x, height: bottom - y };
}

function sceneOrder(handle) {
  return handle?.startsWith('scene-') ? Number(handle.slice(6)) : Infinity;
}

function withPositions(nodes, positionOf) {
  let changed = false;
  const arranged = nodes.map((node) => {
    const position = positionOf(node);
    if (!position || (position.x === node.position.x && position.y === node.position.y)) return node;
    changed = true;
    return { ...node, position };
  });
  return changed ? arranged : nodes;
}

function placeFlow(columns, isolated, positions, vertical) {
  const [length, breadth] = vertical ? [heightOf, widthOf] : [widthOf, heightOf];
  const [lengthGap, breadthGap] = vertical ? [verticalGap, horizontalGap] : [horizontalGap, verticalGap];
  const place = (node, along, across) => positions.set(node.id, vertical ? { x: across, y: along } : { x: along, y: across });
  const stackSize = (column) => column.reduce((size, node) => size + roundUp(breadth(node)), (column.length - 1) * breadthGap);
  const graphBreadth = Math.max(0, ...columns.map(stackSize));
  let along = 0;
  for (const column of columns) {
    let across = snap((graphBreadth - stackSize(column)) / 2);
    for (const node of column) {
      place(node, along, across);
      across += roundUp(breadth(node)) + breadthGap;
    }
    along += roundUp(Math.max(...column.map(length))) + lengthGap;
  }
  if (!isolated.length) return;
  const rowLength = Math.min(5, Math.ceil(Math.sqrt(isolated.length)));
  const cellLength = roundUp(Math.max(...isolated.map(length))) + lengthGap;
  const cellBreadth = roundUp(Math.max(...isolated.map(breadth))) + breadthGap;
  const gridLength = rowLength * cellLength - lengthGap;
  const startAlong = columns.length ? snap(Math.max(0, (along - lengthGap - gridLength) / 2)) : 0;
  const startAcross = columns.length ? graphBreadth + breadthGap : 0;
  isolated.forEach((node, i) => place(node, startAlong + i % rowLength * cellLength, startAcross + Math.floor(i / rowLength) * cellBreadth));
}

function placeRows(batches, size, positions) {
  let y = 0;
  for (const cards of batches) {
    for (let start = 0; start < cards.length; start += size) {
      let x = 0;
      const row = cards.slice(start, start + size);
      for (const node of row) {
        positions.set(node.id, { x, y });
        x += roundUp(widthOf(node)) + horizontalGap;
      }
      y += roundUp(Math.max(...row.map(heightOf))) + verticalGap;
    }
  }
}

function arrangeLevel(nodes, edges, mode) {
  if (!nodes.length) return nodes;

  const byId = new Map(nodes.map((node) => [node.id, { node, inputs: 0, outputs: [], column: 0, scene: Infinity }]));
  for (const edge of edges) {
    const source = byId.get(edge.source);
    const target = byId.get(edge.target);
    if (source && target) {
      source.outputs.push({ target, handle: edge.targetHandle });
      target.inputs += 1;
    }
  }
  const columns = [];
  const isolated = [];
  const ready = [];
  for (const item of byId.values()) {
    if (!item.inputs && !item.outputs.length) isolated.push(item);
    else if (!item.inputs) ready.push(item);
  }
  for (const item of ready) {
    (columns[item.column] ??= []).push(item);
    for (const { target } of item.outputs) {
      target.column = Math.max(target.column, item.column + 1);
      target.inputs -= 1;
      if (!target.inputs) ready.push(target);
    }
  }
  for (const item of ready.reverse()) {
    for (const { target, handle } of item.outputs) item.scene = Math.min(item.scene, sceneOrder(handle), target.scene);
  }

  const positions = new Map();
  const sortByPosition = (a, b) => a.node.position.y - b.node.position.y || a.node.position.x - b.node.position.x;
  const flow = columns.map((column) => column.sort((a, b) => a.scene - b.scene || sortByPosition(a, b)).map(({ node }) => node));
  const single = isolated.sort(sortByPosition).map(({ node }) => node);
  if (mode === 'grid') {
    placeRows([[...flow.flat(), ...single]], Math.min(6, Math.ceil(Math.sqrt(nodes.length * 1.5))), positions);
  } else if (mode === 'types') {
    const batches = new Map([...Object.keys(cardHeights), 'group'].map((type) => [type, []]));
    for (const node of [...flow.flat(), ...single]) (batches.get(node.type) ?? batches.get('group')).push(node);
    placeRows(batches.values(), 5, positions);
  } else {
    placeFlow(flow, single, positions, mode === 'vertical');
  }

  const limit = Math.floor(50000 / canvasGrid) * canvasGrid;
  const origin = (axis) => Math.max(-limit, Math.min(snap(Math.min(...nodes.map(({ position }) => position[axis]))),
    limit - Math.max(0, ...nodes.map(({ id, lastMemberOffset }) => (positions.get(id)?.[axis] ?? 0) + (lastMemberOffset?.[axis] ?? 0)))));
  const left = origin('x');
  const top = origin('y');
  return withPositions(nodes, ({ id }) => {
    const position = positions.get(id);
    return position && { x: position.x + left, y: position.y + top };
  });
}

function groupLayoutBox(cards) {
  const frame = cardGroupBounds(cards);
  // Reserve the entire frame while keeping member positions on the dot grid.
  const x = Math.floor(frame.x / canvasGrid) * canvasGrid;
  const y = Math.floor(frame.y / canvasGrid) * canvasGrid;
  return { position: { x, y }, measured: { width: frame.x + frame.width - x, height: frame.y + frame.height - y } };
}

function outerLayoutEdges(items, edges, groupMembers) {
  const outgoing = new Map(items.map(({ id }) => [id, []]));
  for (const edge of edges) {
    const source = groupMembers.get(edge.source)?.blockId ?? edge.source;
    const target = groupMembers.get(edge.target)?.blockId ?? edge.target;
    if (source !== target && outgoing.has(target)) outgoing.get(source)?.push({ source, target, targetHandle: edge.targetHandle });
  }

  // A group can contain cards from both ends of a path through an external card.
  // Ignore DFS back edges for column placement only so every block has a position.
  const visited = new Set();
  const active = new Set();
  const acyclic = [];
  function visit(id) {
    if (visited.has(id)) return;
    visited.add(id);
    active.add(id);
    for (const edge of outgoing.get(id)) {
      if (active.has(edge.target)) continue;
      acyclic.push(edge);
      visit(edge.target);
    }
    active.delete(id);
  }
  for (const { id } of items) visit(id);
  return acyclic;
}

export function arrangeCards(nodes, edges, groups = [], mode = 'horizontal') {
  if (!groups.length) return arrangeLevel(nodes, edges, mode);

  const cardsById = new Map(nodes.map((node) => [node.id, node]));
  const groupMembers = new Map();
  const blocks = [];
  for (const group of groups) {
    const members = group.members.map((id) => cardsById.get(id)).filter(Boolean);
    if (!members.length) continue;
    const blockId = Symbol();
    const arranged = arrangeLevel(members, edges, mode);
    const { position: anchor, measured } = groupLayoutBox(arranged);
    const lastMemberOffset = { x: 0, y: 0 };
    for (const { id, position } of arranged) {
      const x = position.x - anchor.x;
      const y = position.y - anchor.y;
      groupMembers.set(id, { blockId, x, y });
      lastMemberOffset.x = Math.max(lastMemberOffset.x, x);
      lastMemberOffset.y = Math.max(lastMemberOffset.y, y);
    }
    blocks.push({ id: blockId, position: groupLayoutBox(members).position, measured, lastMemberOffset });
  }

  const items = [...blocks, ...nodes.filter(({ id }) => !groupMembers.has(id))];
  const arranged = arrangeLevel(items, outerLayoutEdges(items, edges, groupMembers), mode);
  const positions = new Map(arranged.map(({ id, position }) => [id, position]));
  return withPositions(nodes, ({ id }) => {
    const member = groupMembers.get(id);
    if (!member) return positions.get(id);
    const anchor = positions.get(member.blockId);
    return { x: anchor.x + member.x, y: anchor.y + member.y };
  });
}

function clearSegment([x1, y1], [x2, y2], blocks) {
  return !blocks.some(({ left, right, top, bottom }) => y1 === y2
    ? top < y1 && y1 < bottom && Math.min(x1, x2) < right && Math.max(x1, x2) > left
    : left < x1 && x1 < right && Math.min(y1, y2) < bottom && Math.max(y1, y2) > top);
}

export function orthogonalEdge({ sourceX, sourceY, targetX, targetY, source, target, targetHandleId, targetPosition }, nodes) {
  const margin = 10;
  const lead = 18;
  const blocks = nodes.map((node) => ({
    id: node.id, left: node.position.x - margin, right: node.position.x + widthOf(node) + margin,
    top: node.position.y - margin, bottom: node.position.y + heightOf(node) + margin,
  }));
  const start = [sourceX, sourceY], end = [targetX, targetY];
  const rightInput = targetPosition === 'right';
  const from = [sourceX + lead, sourceY], to = [targetX + (rightInput ? lead : -lead), targetY];
  const direct = blocks.filter(({ id }) => id !== source && id !== target);
  const validRoute = (points) => points.every((point, index) => !index || clearSegment(points[index - 1], point, blocks));
  if (!rightInput && sourceY === targetY && from[0] <= to[0] && clearSegment(start, end, direct)) return edgeGeometry([start, end]);

  if (rightInput) {
    const right = Math.max(from[0], to[0]);
    const points = [from, [right, sourceY], [right, targetY], to];
    if (validRoute(points)) return edgeGeometry([start, ...points, end]);
  } else if (from[0] <= to[0]) {
    const port = sceneOrder(targetHandleId);
    const fraction = Number.isFinite(port) ? 0.25 + (port - 1) * 0.045 : targetHandleId === 'background' ? 0.78 : 0.5;
    const center = from[0] + (to[0] - from[0]) * fraction;
    const lanes = [center, ...blocks.flatMap(({ left, right }) => [left, right])]
      .filter((x) => x >= from[0] && x <= to[0]).sort((a, b) => Math.abs(a - center) - Math.abs(b - center));
    for (const x of lanes) {
      const points = [from, [x, sourceY], [x, targetY], to];
      if (validRoute(points)) return edgeGeometry([start, ...points, end]);
    }
  }

  const centerY = (sourceY + targetY) / 2;
  const rows = [centerY, ...blocks.flatMap(({ top, bottom }) => [top, bottom])].sort((a, b) => Math.abs(a - centerY) - Math.abs(b - centerY));
  for (const y of rows) {
    const points = [from, [from[0], y], [to[0], y], to];
    if (validRoute(points)) return edgeGeometry([start, ...points, end]);
  }
  return edgeGeometry([start, from, [from[0], centerY], [to[0], centerY], to, end]);
}

function edgeGeometry(points) {
  const route = [points[0]];
  for (const [x, y] of points.slice(1)) {
    const [a, b] = route.at(-1);
    if (a === x && b === y) continue;
    const previous = route.at(-2);
    if (previous && ((a === x && previous[0] === x && (b - previous[1]) * (y - b) > 0)
      || (b === y && previous[1] === y && (a - previous[0]) * (x - a) > 0))) route.pop();
    route.push([x, y]);
  }
  const lengths = route.slice(1).map(([x, y], i) => Math.abs(x - route[i][0]) + Math.abs(y - route[i][1]));
  let halfway = lengths.reduce((sum, value) => sum + value, 0) / 2;
  let [middleX, middleY] = route[0];
  for (const [i, length] of lengths.entries()) {
    if (halfway <= length) {
      const fraction = halfway / length;
      middleX = route[i][0] + (route[i + 1][0] - route[i][0]) * fraction;
      middleY = route[i][1] + (route[i + 1][1] - route[i][1]) * fraction;
      break;
    }
    halfway -= length;
  }
  return [route.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' '), middleX, middleY];
}
