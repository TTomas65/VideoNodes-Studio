function drawOutline(context, panel, light, receiver, pixels, width, height) {
  const { x, y, z, width: cardWidth, bend, yaw, roll } = panel.spiral;
  const halfHeight = cardWidth / panel.ratio / 2;
  const cosRoll = Math.cos(roll), sinRoll = Math.sin(roll);
  const cosYaw = Math.cos(yaw), sinYaw = Math.sin(yaw);
  const columns = 12;

  function point(index, side) {
    const across = index / columns - .5;
    const angle = across * bend;
    const positionX = cardWidth * (bend ? Math.sin(angle) / bend : across);
    const positionZ = bend ? cardWidth * (Math.cos(angle) - 1) / bend : 0;
    const positionY = halfHeight * side;
    const rolledX = positionX * cosRoll - positionY * sinRoll;
    const rolledY = positionX * sinRoll + positionY * cosRoll;
    const worldX = x + rolledX * cosYaw + positionZ * sinYaw;
    const worldZ = z - rolledX * sinYaw + positionZ * cosYaw;
    const heightAboveBackdrop = Math.max(0, worldZ - receiver);
    const px = width / 2 + (worldX + heightAboveBackdrop * light[0]) * pixels;
    const py = height / 2 - (y + rolledY + heightAboveBackdrop * light[1]) * pixels;
    if (index === 0 && side === 1) context.moveTo(px, py);
    else context.lineTo(px, py);
  }
  context.beginPath();
  for (let index = 0; index <= columns; index++) point(index, 1);
  for (let index = columns; index >= 0; index--) point(index, -1);
  context.closePath();
  context.fill();
}

export function makeSpiralShadowView(camera) {
  const mask = document.createElement('canvas');
  const softened = document.createElement('canvas');
  const maskContext = mask.getContext('2d');
  const context = softened.getContext('2d');
  return ({ width, height }, { angle, distance, receiver, softness, strength, casters }) => {
    const w = Math.min(480, width);
    const h = Math.max(1, Math.round(height * w / width));
    if (mask.width !== w || mask.height !== h) {
      mask.width = softened.width = w;
      mask.height = softened.height = h;
    }
    maskContext.clearRect(0, 0, w, h);
    const light = [Math.cos(angle) * distance, -Math.sin(angle) * distance];
    const pixels = h / (2 * Math.tan(camera.fov * Math.PI / 360) * (camera.distance - receiver));
    // A card that exits the camera can still project a shadow onto the backdrop.
    for (const panel of casters) {
      maskContext.globalAlpha = panel.opacity;
      drawOutline(maskContext, panel, light, receiver, pixels, w, h);
    }
    context.clearRect(0, 0, w, h);
    context.save();
    context.globalAlpha = strength;
    if (softness > 0) {
      const blur = h * softness * .08;
      if ('filter' in context) {
        context.filter = `blur(${blur}px)`;
        context.drawImage(mask, 0, 0);
      } else {
        context.shadowBlur = blur * 2;
        context.shadowColor = '#000';
        context.shadowOffsetX = 2 * w;
        context.drawImage(mask, -2 * w, 0);
      }
    } else context.drawImage(mask, 0, 0);
    context.restore();
    return softened;
  };
}
