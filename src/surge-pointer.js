import { clamp } from './palette';

const tau = Math.PI * 2;
const path = {
  sweep: (phase) => [Math.sin(phase), .55 * Math.cos(phase * 2)],
  orbit: (phase) => [Math.cos(phase), Math.sin(phase)],
  eight: (phase) => [Math.sin(phase), Math.sin(phase * 2)],
};
export const surgePointerLifetime = .7;

export function manualSurgePointer(settings, interaction) {
  const pointer = interaction?.surgePointer;
  if (!settings.manualPointer || !pointer) return null;
  const age = Math.max(0, interaction.now - pointer.at);
  if (age >= surgePointerLifetime) return null;
  return { x: 2 * pointer.x - 1, y: 1 - 2 * pointer.y,
    force: settings.pointerStrength * (1 - age / surgePointerLifetime) ** 2 };
}

export function autoSurgePointer(settings, time) {
  if (!settings.autoPointer || time < -1e-5 || settings.pointerStrength === 0) return null;
  const [x, y] = path[settings.pointerPath](Math.max(0, time) * tau / settings.pointerPeriod);
  return { x: clamp((settings.pointerX + x * settings.pointerWidth) / 100, -.98, .98),
    y: clamp((settings.pointerY + y * settings.pointerHeight) / 100, -.98, .98), force: settings.pointerStrength };
}
