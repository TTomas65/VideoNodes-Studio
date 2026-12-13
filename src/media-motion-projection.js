export function motionPanelGeometry(pose, width, height) {
  const h = Math.min(height * pose.scale, width * (pose.widthLimit ?? .93) / pose.ratio);
  const w = h * pose.ratio;
  const camera = Math.max(w, h) * (2.1 + .26 * Math.max(0, width / height - 1));
  return {
    w, h, camera,
    shadowBlur: Math.min(20, h * .072),
    shadowOffset: Math.min(8, h * .035),
  };
}

export function motionPanelCorners(pose, { width, height }, geometry = motionPanelGeometry(pose, width, height)) {
  const { w, h, camera } = geometry;
  const depth = Math.sin(pose.yaw) / camera;
  const projectedWidth = Math.cos(pose.yaw);
  const cos = Math.cos(pose.angle);
  const sin = Math.sin(pose.angle);
  return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => {
    const zoom = 1 / (1 + x * depth);
    return [(x * projectedWidth * cos - y * sin) * zoom + pose.x * width,
      (x * projectedWidth * sin + y * cos) * zoom + pose.y * height];
  });
}

export function visibleMotionPanel(pose, viewport) {
  const { width, height } = viewport;
  const geometry = motionPanelGeometry(pose, width, height);
  if (geometry.h < 1) return false;
  const corners = motionPanelCorners(pose, viewport, geometry);
  // Keep the full soft shadow and antialiasing margin when a panel crosses an edge.
  const margin = 3 * geometry.shadowBlur + geometry.shadowOffset + 3;
  return corners.some(([x]) => x > -margin) && corners.some(([x]) => x < width + margin) &&
    corners.some(([, y]) => y > -margin) && corners.some(([, y]) => y < height + margin);
}
