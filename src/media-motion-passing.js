import { motionPanelCorners } from './media-motion-projection.js';

const referenceViewport = { width: 1600, height: 900 };
const halfWindow = .25;
const fullClearance = .08;
export const depthLead = .25;

function interval(corners, [dx, dy]) {
  const values = corners.map(([x, y]) => x * dx + y * dy);
  return [Math.min(...values), Math.max(...values)];
}

function separatingDirection(outgoing, incoming, viewport, gap) {
  const { width, height } = viewport;
  let best;
  for (const corners of [outgoing, incoming]) for (const [index, [x, y]] of corners.entries()) {
    const [nextX, nextY] = corners[(index + 1) % corners.length];
    const length = Math.hypot(nextX - x, nextY - y);
    if (!length) continue;
    const normal = [(y - nextY) / length, (nextX - x) / length];
    const [outMin, outMax] = interval(outgoing, normal);
    const [inMin, inMax] = interval(incoming, normal);
    if (outMax + gap <= inMin || inMax + gap <= outMin) return null;
    const moves = [[normal, outMax + gap - inMin], [[-normal[0], -normal[1]], inMax + gap - outMin]];
    for (const [axis, distance] of moves) {
      const [dx, dy] = axis.map(component => component * distance);
      // Prefer bypasses that preserve more of the passing card on screen.
      const outside = Math.max(0, ...incoming.map(([px, py]) =>
        Math.max(-px - dx, px + dx - width, -py - dy, py + dy - height)));
      const cost = distance + .35 * outside;
      if (!best || cost < best.cost) best = { axis, cost };
    }
  }
  return best?.axis;
}

export function passMotionPanels(panels, focus, poseAt, viewport = referenceViewport) {
  // Symmetric slots swap depth while the deck is moving, away from integer holds.
  const midpoint = Math.round((focus + depthLead) * 2) / 2;
  const crossing = midpoint - depthLead;
  const distance = Math.abs(focus - crossing);
  if (distance >= halfWindow) return;
  const t = Math.min(1, (halfWindow - distance) / (halfWindow - fullClearance));
  const blend = t * t * (3 - 2 * t);
  const gap = Math.min(viewport.width, viewport.height) * .014;
  for (const [index, incoming] of panels) {
    if (index <= midpoint) continue;
    const previousIndex = 2 * midpoint - index;
    const outgoing = panels.get(previousIndex);
    if (!outgoing || Math.min(incoming.opacity, outgoing.opacity) < .004) continue;
    // Choose the side at the depth exchange so it stays fixed throughout the bypass.
    const direction = separatingDirection(motionPanelCorners(poseAt(previousIndex, crossing), viewport),
      motionPanelCorners(poseAt(index, crossing), viewport), viewport, gap);
    if (!direction) continue;
    const [, backEdge] = interval(motionPanelCorners(outgoing, viewport), direction);
    const [frontEdge] = interval(motionPanelCorners(incoming, viewport), direction);
    const offset = Math.max(0, backEdge + gap - frontEdge) * blend;
    incoming.x += direction[0] * offset / viewport.width;
    incoming.y += direction[1] * offset / viewport.height;
  }
}
