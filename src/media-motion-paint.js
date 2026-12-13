import { motionPanelGeometry } from './media-motion-projection';
import { paintGalleryPanel } from './media-motion-gallery-surface.js';
import { focusSource } from './media-motion-focus.js';

export function paintMotionPanel(context, image, pose, width, height) {
  image = focusSource(context, image, pose);
  if (pose.gallery) return paintGalleryPanel(context, image, pose, width, height);
  const { w, h, camera, shadowBlur, shadowOffset } = motionPanelGeometry(pose, width, height);
  if (h < 1 || pose.opacity <= 0) return;
  const sourceWidth = image?.displayWidth ?? image?.videoWidth ?? image?.width ?? 0;
  const sourceHeight = image?.displayHeight ?? image?.videoHeight ?? image?.height ?? 0;
  const cosine = Math.cos(pose.yaw);
  const sine = Math.sin(pose.yaw);
  const projection = (x) => {
    const zoom = camera / (camera + x * sine);
    return [x * cosine * zoom, zoom];
  };
  const [left, near] = projection(-w / 2);
  const [right, far] = projection(w / 2);
  const outline = () => {
    context.beginPath();
    context.moveTo(left, -h * near / 2);
    context.lineTo(right, -h * far / 2);
    context.lineTo(right, h * far / 2);
    context.lineTo(left, h * near / 2);
    context.closePath();
  };

  context.save();
  context.translate(pose.x * width, pose.y * height);
  context.rotate(pose.angle);
  context.globalAlpha = pose.opacity;
  context.fillStyle = '#171d28';
  outline();
  context.shadowColor = '#04060ba8';
  context.shadowBlur = shadowBlur;
  context.shadowOffsetY = shadowOffset;
  context.fill();
  context.shadowColor = 'transparent';
  context.clip();

  if (sourceWidth > 0 && sourceHeight > 0) {
    const border = pose.border * Math.min(w, h) * .027;
    const innerWidth = w - 2 * border;
    const innerHeight = h - 2 * border;
    const fitScale = Math[pose.fit === 'contain' ? 'min' : 'max'](innerWidth / sourceWidth, innerHeight / sourceHeight);
    const visibleWidth = Math.min(innerWidth, sourceWidth * fitScale);
    const visibleHeight = Math.min(innerHeight, sourceHeight * fitScale);
    const sx = (sourceWidth - visibleWidth / fitScale) / 2;
    const sy = (sourceHeight - visibleHeight / fitScale) / 2;
    const slices = Math.min(Math.abs(sine) > .015 ? 18 : 1, Math.max(1, Math.ceil(visibleWidth / 5)));
    const sliceWidth = visibleWidth / slices;
    for (let index = 0; index < slices; index++) {
      const start = index * sliceWidth - visibleWidth / 2;
      const [x0] = projection(start);
      const [x1] = projection(start + sliceWidth);
      const [, zoom] = projection(start + sliceWidth / 2);
      context.drawImage(image, sx + index * sliceWidth / fitScale, sy, sliceWidth / fitScale, visibleHeight / fitScale,
        x0, -visibleHeight * zoom / 2, x1 - x0 + (index < slices - 1 ? .35 : 0), visibleHeight * zoom);
    }
  }
  if (pose.spiral) {
    const { shade, yaw } = pose.spiral;
    context.globalAlpha = pose.opacity * (1 - shade * (Math.cos(yaw) > 0 ? 1 : .55));
    context.fillStyle = '#000';
    context.fillRect(-w, -h, 2 * w, 2 * h);
    context.globalAlpha = pose.opacity;
  }
  outline();
  context.lineWidth = Math.min(2, Math.max(.45, h * .009)) * (pose.border + .45);
  context.strokeStyle = '#eaf2ff9e';
  context.stroke();
  context.restore();
}
