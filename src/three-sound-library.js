// Ready-made sounds of the block libraries (sound effects card and AI Three.js card). Their code is
// what the model writes too, so it also serves as an example of it.
export const threeSoundDragType = 'application/x-videonodes-sound';

export const soundGroups = {
  transitions: 'Átmenetek',
  hits: 'Ütések és robbanások',
  interface: 'Felület és jelzések',
  magic: 'Csengés és varázslat',
  game: 'Játék',
  tech: 'Technika és digitális',
  nature: 'Természet és környezet',
  music: 'Zene és ritmus',
};

const pitch = "pitch: { value: 1, label: 'Hangmagasság', min: 0.5, max: 2, step: 0.05 },";
const sound = (group, key, name, duration, code) => ({ group, key, name, duration, code });

export const threeSoundPresets = [
  // ── transitions ──
  sound('transitions', 'whoosh', 'Suhanás', 0.9, `const P = params({
  ${pitch}
  side: { value: 'right', label: 'Irány', options: { right: 'Balról jobbra', left: 'Jobbról balra' } },
});
const to = P.side === 'right' ? 0.8 : -0.8;
sound.noise({ color: 'pink', filter: { type: 'bandpass', q: 1.4, freq: [[0, 250 * P.pitch], [duration * 0.55, 3800 * P.pitch], [duration, 500 * P.pitch]] },
  gain: [[0, 0], [duration * 0.55, 1.6], [duration, 0]], pan: [[0, -to], [duration, to]] });
sound.reverb({ mix: 0.18, decay: 0.7 });`),
  sound('transitions', 'swipe', 'Gyors suhintás', 0.35, `const P = params({ ${pitch} });
sound.noise({ filter: { type: 'bandpass', q: 2, freq: [[0, 900 * P.pitch], [duration * 0.6, 6500 * P.pitch], [duration, 2500 * P.pitch]] },
  gain: [[0, 0], [duration * 0.55, 1.5], [duration, 0]] });`),
  sound('transitions', 'riser', 'Felfutó feszültség', 2.5, `const P = params({ ${pitch} });
const end = duration - 0.03;
sound.tone({ wave: 'sawtooth', voices: 3, spread: 18, freq: [[0, 110 * P.pitch], [end, 880 * P.pitch]],
  filter: { type: 'lowpass', freq: [[0, 400], [end, 5000]] }, gain: [[0, 0], [end, 0.4], [duration, 0]] });
sound.noise({ filter: { type: 'highpass', freq: [[0, 800], [end, 7000]] }, gain: [[0, 0], [end, 0.35], [duration, 0]] });`),
  sound('transitions', 'downer', 'Lefutó csúszás', 1.6, `const P = params({ ${pitch} });
sound.tone({ wave: 'sawtooth', voices: 3, spread: 22, freq: [[0, 700 * P.pitch], [duration, 60 * P.pitch]],
  filter: { type: 'lowpass', freq: [[0, 5000], [duration, 250]] }, gain: [[0, 0], [0.02, 0.5], [duration, 0]] });
sound.reverb({ mix: 0.2, decay: 1 });`),
  sound('transitions', 'suction', 'Visszafelé szívás', 1.2, `const P = params({ ${pitch} });
const end = duration - 0.02;
sound.noise({ color: 'pink', filter: { type: 'bandpass', q: 0.9, freq: [[0, 300 * P.pitch], [end, 5000 * P.pitch]] },
  gain: (t) => 2 * Math.min(1, t / end) ** 3 * (t < end ? 1 : 0) });
sound.tone({ freq: [[0, 90 * P.pitch], [end, 360 * P.pitch]], gain: (t) => 0.4 * Math.min(1, t / end) ** 2 * (t < end ? 1 : 0) });`),
  sound('transitions', 'tapeStop', 'Lassuló szalag', 1.3, `const P = params({ ${pitch} });
for (const name of ['C3', 'G3', 'E4']) {
  const base = sound.frequency(name) * P.pitch;
  sound.tone({ wave: 'sawtooth', freq: (t) => base * Math.max(0.08, 1 - t / duration) ** 1.5,
    filter: { type: 'lowpass', freq: [[0, 3000], [duration, 200]] }, gain: [[0, 0.22], [duration * 0.8, 0.18], [duration, 0]] });
}`),

  // ── hits ──
  sound('hits', 'impact', 'Becsapódás', 1.6, `const P = params({
  ${pitch}
  tail: { value: 0.3, label: 'Visszhang', min: 0, max: 0.8, step: 0.05 },
});
sound.tone({ freq: [[0, 150 * P.pitch], [0.25, 45 * P.pitch], [1, 32 * P.pitch]], gain: [[0, 0], [0.005, 0.9], [0.3, 0.45], [1.2, 0]], duration: 1.2 });
sound.noise({ color: 'brown', duration: 0.5, filter: { type: 'lowpass', freq: [[0, 2400], [0.5, 120]] }, gain: [[0, 0.9], [0.5, 0]] });
sound.noise({ duration: 0.05, filter: { type: 'highpass', freq: 2500 }, gain: [[0, 0.5], [0.05, 0]] });
sound.reverb({ mix: P.tail, decay: 1.6 });`),
  sound('hits', 'boom', 'Mély dörrenés', 2.8, `const P = params({ ${pitch} });
sound.tone({ freq: [[0, 90 * P.pitch], [0.5, 34 * P.pitch], [2.4, 26 * P.pitch]], gain: [[0, 0], [0.01, 0.95], [0.6, 0.5], [2.4, 0]], duration: 2.4 });
sound.noise({ color: 'brown', duration: 1.4, filter: { type: 'lowpass', freq: [[0, 500], [1.4, 60]] }, gain: [[0, 0.8], [1.4, 0]] });
sound.drive(1.6);
sound.reverb({ mix: 0.3, decay: 2.2 });`),
  sound('hits', 'punch', 'Ütés', 0.4, `const P = params({ ${pitch} });
sound.tone({ duration: 0.16, freq: [[0, 210 * P.pitch], [0.1, 55 * P.pitch]], gain: [[0, 0], [0.003, 0.9], [0.16, 0]] });
sound.noise({ duration: 0.09, filter: { type: 'bandpass', freq: 900 * P.pitch, q: 0.8 }, gain: [[0, 1.4], [0.09, 0]] });
sound.drive(2.2);`),
  sound('hits', 'thud', 'Tompa puffanás', 0.7, `const P = params({ ${pitch} });
sound.tone({ duration: 0.35, freq: [[0, 110 * P.pitch], [0.2, 48 * P.pitch]], gain: [[0, 0], [0.006, 0.85], [0.35, 0]] });
sound.noise({ color: 'brown', duration: 0.2, filter: { type: 'lowpass', freq: 420 * P.pitch }, gain: [[0, 1], [0.2, 0]] });
sound.reverb({ mix: 0.12, decay: 0.6 });`),
  sound('hits', 'explosion', 'Robbanás', 2.6, `const P = params({
  ${pitch}
  power: { value: 0.7, label: 'Erő', min: 0.2, max: 1, step: 0.05 },
});
sound.noise({ color: 'brown', filter: { type: 'lowpass', freq: [[0, 3500 * P.pitch], [0.3, 900 * P.pitch], [duration, 80]] },
  gain: [[0, 0], [0.01, 1.6 * P.power], [0.5, 0.7 * P.power], [duration, 0]] });
sound.noise({ duration: 0.4, filter: { type: 'highpass', freq: 1200 }, gain: [[0, 0.8 * P.power], [0.4, 0]] });
sound.tone({ duration: 1.2, freq: [[0, 120 * P.pitch], [1.2, 30 * P.pitch]], gain: [[0, 0.8 * P.power], [1.2, 0]] });
sound.drive(1 + 2 * P.power);
sound.reverb({ mix: 0.28, decay: 1.8 });`),
  sound('hits', 'metal', 'Fémes csattanás', 1.4, `const P = params({ ${pitch} });
[[420, 1], [1130, 0.7], [1790, 0.55], [2650, 0.4], [3900, 0.3]].forEach(([freq, level], i) => sound.tone({
  freq: freq * P.pitch, fm: { ratio: 1.41, index: [[0, 2], [0.2, 0.2]] }, gain: [[0, level * 0.28], [duration * (1 - i * 0.13), 0]],
  duration: duration * (1 - i * 0.13), pan: i % 2 ? 0.3 : -0.3 }));
sound.noise({ duration: 0.04, filter: { type: 'highpass', freq: 3000 }, gain: [[0, 0.7], [0.04, 0]] });
sound.reverb({ mix: 0.2, decay: 1.2 });`),
  sound('hits', 'glass', 'Üvegcsörömpölés', 1.5, `const P = params({ ${pitch} });
sound.noise({ duration: 0.12, filter: { type: 'highpass', freq: 3500 * P.pitch }, gain: [[0, 1], [0.12, 0]] });
for (let i = 0; i < 38; i++) {
  const at = random() ** 2 * 0.9;
  sound.tone({ start: at, duration: 0.04 + random() * 0.18, freq: (2200 + random() * 6500) * P.pitch,
    gain: [[0, 0.16 * (1 - at)], [0.04 + random() * 0.14, 0]], pan: random() * 1.6 - 0.8 });
}
sound.reverb({ mix: 0.22, decay: 0.9 });`),
  sound('hits', 'cinematic', 'Filmes főütés', 3, `const P = params({ ${pitch} });
sound.drum('kick', { gain: 0.9 });
sound.tone({ freq: 55 * P.pitch, wave: 'sawtooth', voices: 5, spread: 25, duration: 2.6,
  filter: { type: 'lowpass', freq: [[0, 2600], [2.6, 150]] }, gain: [[0, 0], [0.01, 0.55], [2.6, 0]] });
sound.noise({ color: 'pink', duration: 1.5, filter: { type: 'lowpass', freq: [[0, 7000], [1.5, 300]] }, gain: [[0, 0.7], [1.5, 0]] });
sound.reverb({ mix: 0.4, decay: 2.6 });`),

  // ── interface ──
  sound('interface', 'pop', 'Pukkanás', 0.3, `const P = params({ ${pitch} });
sound.tone({ duration: 0.14, freq: [[0, 320 * P.pitch], [0.07, 900 * P.pitch]], gain: [[0, 0], [0.006, 0.7], [0.14, 0]] });
sound.reverb({ mix: 0.1, decay: 0.3 });`),
  sound('interface', 'click', 'Kattintás', 0.15, `const P = params({ ${pitch} });
sound.noise({ duration: 0.018, filter: { type: 'bandpass', freq: 3200 * P.pitch, q: 2 }, gain: [[0, 1], [0.018, 0]] });
sound.tone({ duration: 0.05, wave: 'triangle', freq: 1700 * P.pitch, gain: [[0, 0.35], [0.05, 0]] });`),
  sound('interface', 'toggle', 'Kapcsoló', 0.2, `const P = params({ ${pitch} });
[0, 0.07].forEach((at, i) => sound.tone({ start: at, duration: 0.04, wave: 'square', freq: (i ? 1500 : 900) * P.pitch,
  filter: { type: 'lowpass', freq: 4000 }, gain: [[0, 0.3], [0.04, 0]] }));`),
  sound('interface', 'success', 'Siker jelzés', 1.4, `const P = params({ ${pitch} });
['C5', 'E5', 'G5', 'C6'].forEach((name, i) => sound.tone({ start: i * 0.09, duration: i === 3 ? 0.8 : 0.3, wave: 'triangle',
  freq: sound.frequency(name) * P.pitch, gain: [[0, 0], [0.01, 0.4], [i === 3 ? 0.8 : 0.3, 0]] }));
sound.reverb({ mix: 0.25, decay: 0.9 });`),
  sound('interface', 'notify', 'Értesítés', 0.9, `const P = params({ ${pitch} });
[['E6', 0], ['B6', 0.12]].forEach(([name, at]) => sound.tone({ start: at, duration: 0.55, freq: sound.frequency(name) * P.pitch,
  fm: { ratio: 2, index: [[0, 0.8], [0.3, 0]] }, gain: [[0, 0], [0.005, 0.4], [0.55, 0]] }));
sound.reverb({ mix: 0.2, decay: 0.8 });`),
  sound('interface', 'error', 'Hibajelzés', 0.6, `const P = params({ ${pitch} });
[0, 0.18].forEach((at) => sound.tone({ start: at, duration: 0.14, wave: 'square', freq: 150 * P.pitch,
  filter: { type: 'lowpass', freq: 1400 }, gain: [[0, 0], [0.005, 0.45], [0.12, 0.45], [0.14, 0]] }));`),
  sound('interface', 'tick', 'Óraketyegés', 3, `const P = params({
  rate: { value: 2, label: 'Ketyegés másodpercenként', min: 1, max: 6, step: 1 },
});
for (let i = 0; i / P.rate < duration - 0.05; i++) {
  sound.noise({ start: i / P.rate, duration: 0.012, filter: { type: 'bandpass', freq: i % 2 ? 2300 : 3100, q: 5 }, gain: [[0, 2.4], [0.012, 0]] });
}`),
  sound('interface', 'countdown', 'Visszaszámlálás', 3.6, `const P = params({ ${pitch} });
for (let i = 0; i < 3; i++) {
  sound.tone({ start: i, duration: 0.18, freq: 660 * P.pitch, gain: [[0, 0], [0.005, 0.5], [0.18, 0]] });
}
sound.tone({ start: 3, duration: 0.55, freq: 1320 * P.pitch, gain: [[0, 0], [0.005, 0.55], [0.4, 0.4], [0.55, 0]] });`),
  sound('interface', 'shutter', 'Fényképező', 0.35, `const P = params({ ${pitch} });
[0, 0.11].forEach((at) => {
  sound.noise({ start: at, duration: 0.05, filter: { type: 'bandpass', freq: 2600 * P.pitch, q: 0.9 }, gain: [[0, 1.6], [0.05, 0]] });
  sound.tone({ start: at, duration: 0.03, wave: 'square', freq: 190 * P.pitch, gain: [[0, 0.25], [0.03, 0]] });
});`),

  // ── chimes and magic ──
  sound('magic', 'sparkle', 'Csillámló csengés', 1.8, `const P = params({
  ${pitch}
  count: { value: 7, label: 'Darab', min: 3, max: 14, step: 1 },
});
const notes = ['C6', 'E6', 'G6', 'B6', 'D7', 'E7'];
for (let i = 0; i < P.count; i++) {
  sound.tone({ start: i * 0.07, duration: 0.7, freq: sound.frequency(notes[Math.floor(random() * notes.length)]) * P.pitch,
    fm: { ratio: 3.01, index: [[0, 1.2], [0.4, 0]] }, gain: [[0, 0], [0.004, 0.22], [0.7, 0]], pan: random() * 1.4 - 0.7 });
}
sound.reverb({ mix: 0.35, decay: 1.4 });`),
  sound('magic', 'bell', 'Harang', 3.5, `const P = params({
  note: { value: 'C5', label: 'Hang', options: ['G3', 'C4', 'G4', 'C5', 'E5', 'G5', 'C6'] },
});
const base = sound.frequency(P.note);
[[1, 0.45], [2.76, 0.2], [5.4, 0.09], [8.9, 0.05]].forEach(([ratio, level], i) => sound.tone({ freq: base * ratio,
  duration: duration * (1 - i * 0.2), gain: (t) => level * Math.exp(-t * (1.4 + i)) * Math.min(1, t / 0.003) }));
sound.reverb({ mix: 0.25, decay: 2 });`),
  sound('magic', 'chime', 'Szélcsengő', 3, `const P = params({ ${pitch} });
const notes = ['E6', 'G6', 'A6', 'B6', 'D7'];
for (let at = 0; at < duration - 1.2; at += 0.08 + random() * 0.25) {
  sound.tone({ start: at, duration: 1.1, freq: sound.frequency(notes[Math.floor(random() * notes.length)]) * P.pitch,
    gain: (t) => 0.16 * Math.exp(-t * 4) * Math.min(1, t / 0.003), pan: random() * 1.6 - 0.8 });
}
sound.reverb({ mix: 0.35, decay: 1.8 });`),
  sound('magic', 'magic', 'Varázslat', 2, `const P = params({ ${pitch} });
const scale = ['C5', 'D5', 'E5', 'G5', 'A5', 'C6', 'D6', 'E6', 'G6', 'A6', 'C7'];
scale.forEach((name, i) => sound.tone({ start: i * 0.06, duration: 0.6, wave: 'triangle', freq: sound.frequency(name) * P.pitch,
  vibrato: { rate: 9, depth: 0.012 }, gain: [[0, 0], [0.01, 0.22], [0.6, 0]], pan: -0.6 + i * 0.12 }));
sound.noise({ filter: { type: 'highpass', freq: 8000 }, gain: [[0, 0], [0.5, 0.1], [duration, 0]] });
sound.reverb({ mix: 0.4, decay: 1.6 });`),

  // ── game ──
  sound('game', 'coin', 'Érme', 0.6, `const P = params({ ${pitch} });
sound.tone({ duration: 0.08, wave: 'square', freq: sound.frequency('B5') * P.pitch, gain: 0.3 });
sound.tone({ start: 0.08, duration: 0.45, wave: 'square', freq: sound.frequency('E6') * P.pitch, gain: [[0, 0.3], [0.45, 0]] });
sound.filter('lowpass', 7000);`),
  sound('game', 'jump', 'Ugrás', 0.35, `const P = params({ ${pitch} });
sound.tone({ wave: 'square', freq: [[0, 220 * P.pitch], [0.3, 720 * P.pitch]], gain: [[0, 0], [0.008, 0.32], [0.24, 0.24], [duration, 0]] });
sound.filter('lowpass', 5000);`),
  sound('game', 'laser', 'Lézer', 0.4, `const P = params({ ${pitch} });
sound.tone({ wave: 'sawtooth', freq: [[0, 1900 * P.pitch], [0.28, 180 * P.pitch]], gain: [[0, 0], [0.004, 0.4], [duration, 0]] });
sound.tone({ wave: 'square', freq: [[0, 950 * P.pitch], [0.28, 90 * P.pitch]], gain: [[0, 0.18], [duration, 0]] });`),
  sound('game', 'powerup', 'Bónusz', 0.9, `const P = params({ ${pitch} });
for (let i = 0; i < 12; i++) {
  sound.tone({ start: i * 0.055, duration: 0.11, wave: 'square', freq: 330 * 2 ** ((i % 4) * 4 / 12 + Math.floor(i / 4) / 2) * P.pitch,
    gain: [[0, 0.28], [0.11, 0]] });
}
sound.filter('lowpass', 6000);
sound.reverb({ mix: 0.15, decay: 0.6 });`),
  sound('game', 'levelup', 'Szintlépés', 1.6, `const P = params({ ${pitch} });
[['C5', 0], ['E5', 0.12], ['G5', 0.24], ['C6', 0.36], ['G5', 0.52], ['C6', 0.64]].forEach(([name, at], i) => sound.tone({ start: at,
  duration: i === 5 ? 0.8 : 0.14, wave: 'square', freq: sound.frequency(name) * P.pitch, gain: [[0, 0.24], [i === 5 ? 0.8 : 0.14, 0]] }));
sound.filter('lowpass', 5200);
sound.reverb({ mix: 0.2, decay: 0.8 });`),
  sound('game', 'gameover', 'Játék vége', 1.8, `const P = params({ ${pitch} });
[['G4', 0], ['E4', 0.25], ['C4', 0.5], ['G3', 0.75]].forEach(([name, at], i) => sound.tone({ start: at, duration: i === 3 ? 1 : 0.24,
  wave: 'square', freq: sound.frequency(name) * P.pitch, vibrato: { rate: 6, depth: i === 3 ? 0.02 : 0 },
  gain: [[0, 0.3], [i === 3 ? 1 : 0.24, 0]] }));
sound.filter('lowpass', 3200);`),
  sound('game', 'bubble', 'Buborék', 0.8, `const P = params({
  ${pitch}
  count: { value: 5, label: 'Darab', min: 1, max: 12, step: 1 },
});
for (let i = 0; i < P.count; i++) {
  const low = (260 + random() * 420) * P.pitch;
  sound.tone({ start: i * (duration - 0.12) / P.count, duration: 0.09, freq: [[0, low], [0.09, low * 2.6]],
    gain: [[0, 0], [0.01, 0.4], [0.09, 0]], pan: random() * 1.2 - 0.6 });
}`),
  sound('game', 'spring', 'Rugó', 0.9, `const P = params({ ${pitch} });
sound.tone({ wave: 'triangle', freq: (t) => 220 * P.pitch * (1 + 0.6 * Math.sin(2 * Math.PI * 14 * t) * Math.exp(-t * 4) + t * 0.4),
  gain: [[0, 0], [0.006, 0.6], [duration, 0]] });`),

  // ── technology ──
  sound('tech', 'glitch', 'Digitális zavar', 0.6, `const P = params({ ${pitch} });
for (let at = 0; at < duration - 0.04; at += 0.035) {
  if (random() < 0.3) continue;
  sound.tone({ start: at, duration: 0.03, wave: random() < 0.5 ? 'square' : 'sawtooth', freq: (150 + random() * 2400) * P.pitch,
    gain: 0.22, pan: random() * 1.6 - 0.8 });
}`),
  sound('tech', 'typing', 'Gépelés', 2, `const P = params({ rate: { value: 11, label: 'Billentyű másodpercenként', min: 4, max: 20, step: 1 } });
for (let at = 0.02; at < duration - 0.05; at += (0.6 + random() * 0.8) / P.rate) {
  sound.noise({ start: at, duration: 0.025, filter: { type: 'bandpass', freq: 1800 + random() * 2200, q: 1.6 },
    gain: [[0, 0.5 + random() * 0.4], [0.025, 0]], pan: random() * 0.4 - 0.2 });
}`),
  sound('tech', 'beeps', 'Adatcsipogás', 1.2, `const P = params({ ${pitch} });
for (let at = 0; at < duration - 0.07; at += 0.075) {
  sound.tone({ start: at, duration: 0.05, freq: sound.frequency(['C6', 'D6', 'G6', 'A6', 'C7'][Math.floor(random() * 5)]) * P.pitch,
    gain: [[0, 0.28], [0.04, 0.28], [0.05, 0]], pan: random() * 0.8 - 0.4 });
}`),
  sound('tech', 'scanner', 'Letapogató', 2.4, `const P = params({
  ${pitch}
  speed: { value: 1.5, label: 'Sebesség', min: 0.5, max: 4, step: 0.1 },
});
sound.tone({ freq: (t) => (700 + 450 * Math.sin(2 * Math.PI * P.speed * t)) * P.pitch, gain: { peak: 0.28, attack: 0.08, release: 0.2 },
  pan: (t) => 0.7 * Math.sin(2 * Math.PI * P.speed * t) });
sound.delay({ time: 0.12, feedback: 0.3, mix: 0.25 });`),
  sound('tech', 'static', 'Rádiózaj', 2, `const P = params({ ${pitch} });
sound.noise({ filter: { type: 'bandpass', q: 0.7, freq: (t) => (1800 + 1200 * Math.sin(t * 7.3)) * P.pitch },
  gain: (t) => 0.5 + 0.35 * Math.sin(t * 31) * Math.sin(t * 11) });
sound.tone({ freq: (t) => (900 + 500 * Math.sin(t * 2.2)) * P.pitch, gain: 0.05 });`),
  sound('tech', 'powerdown', 'Leállás', 1.5, `const P = params({ ${pitch} });
sound.tone({ wave: 'square', freq: [[0, 520 * P.pitch], [duration, 40 * P.pitch]], filter: { type: 'lowpass', freq: [[0, 4000], [duration, 120]] },
  gain: [[0, 0.35], [duration, 0]] });
sound.tone({ freq: [[0, 260 * P.pitch], [duration, 25 * P.pitch]], gain: [[0, 0.5], [duration, 0]] });`),
  sound('tech', 'robot', 'Robothang', 1.4, `const P = params({ ${pitch} });
for (let i = 0; i < 9; i++) {
  sound.tone({ start: i * 0.13, duration: 0.11, wave: 'square', freq: (180 + random() * 520) * P.pitch,
    fm: { ratio: 0.5, index: 2 + random() * 3 }, filter: { type: 'bandpass', freq: 500 + random() * 1800, q: 2 },
    gain: { peak: 0.5, release: 0.02 } });
}`),

  // ── nature ──
  sound('nature', 'rain', 'Eső', 8, `const P = params({
  heavy: { value: 0.6, label: 'Erősség', min: 0.1, max: 1, step: 0.05 },
});
sound.noise({ color: 'pink', filter: { type: 'bandpass', freq: 2600, q: 0.35 }, gain: { peak: 0.7 * P.heavy, attack: 0.6, release: 0.8 } });
for (let i = 0; i < duration * 40 * P.heavy; i++) {
  sound.noise({ start: random() * (duration - 0.03), duration: 0.012, filter: { type: 'bandpass', freq: 2000 + random() * 5000, q: 3 },
    gain: [[0, random() * 0.7], [0.012, 0]], pan: random() * 1.8 - 0.9 });
}`),
  sound('nature', 'wind', 'Szél', 10, `const P = params({
  gust: { value: 0.6, label: 'Széllökés', min: 0, max: 1, step: 0.05 },
});
for (const side of [-0.6, 0.6]) {
  const shift = random() * 6;
  sound.noise({ color: 'pink', filter: { type: 'bandpass', q: 1.6, freq: (t) => 420 + 260 * P.gust * Math.sin(t * 0.9 + shift) + 130 * P.gust * Math.sin(t * 2.3) },
    gain: (t) => Math.min(1, t, duration - t) * (0.8 + 0.5 * P.gust * Math.sin(t * 0.7 + shift)), pan: side });
}`),
  sound('nature', 'waves', 'Tengerhullámok', 12, `const P = params({
  pace: { value: 5, label: 'Hullámok távolsága (mp)', min: 3, max: 9, step: 0.5 },
});
const swell = (t) => Math.max(0, Math.sin(Math.PI * (t % P.pace) / P.pace)) ** 2;
sound.noise({ color: 'brown', filter: { type: 'lowpass', freq: (t) => 300 + 900 * swell(t) }, gain: (t) => 0.3 + 0.9 * swell(t) });
sound.noise({ color: 'white', filter: { type: 'highpass', freq: 2800 }, gain: (t) => 0.16 * swell(t - 0.5) ** 3 });
sound.reverb({ mix: 0.2, decay: 1.5 });`),
  sound('nature', 'fire', 'Tábortűz', 8, `const P = params({
  crackle: { value: 0.6, label: 'Pattogás', min: 0.1, max: 1, step: 0.05 },
});
sound.noise({ color: 'brown', filter: { type: 'lowpass', freq: 500 }, gain: { peak: 0.55, attack: 0.5, release: 0.8 } });
for (let i = 0; i < duration * 16 * P.crackle; i++) {
  sound.noise({ start: random() * (duration - 0.02), duration: 0.004 + random() * 0.012, filter: { type: 'highpass', freq: 1500 + random() * 3000 },
    gain: random() ** 2 * 0.9, pan: random() * 1.2 - 0.6 });
}`),
  sound('nature', 'birds', 'Madárcsicsergés', 6, `const P = params({
  ${pitch}
  busy: { value: 7, label: 'Darab', min: 2, max: 16, step: 1 },
});
for (let bird = 0; bird < P.busy; bird++) {
  const at = random() * (duration - 0.8);
  const base = (2400 + random() * 1800) * P.pitch;
  const pan = random() * 1.6 - 0.8;
  for (let i = 0; i < 2 + Math.floor(random() * 4); i++) {
    sound.tone({ start: at + i * 0.11, duration: 0.08, freq: [[0, base], [0.04, base * 1.4], [0.08, base * 0.9]],
      gain: [[0, 0], [0.01, 0.2], [0.08, 0]], pan });
  }
}
sound.reverb({ mix: 0.3, decay: 1.2 });`),
  sound('nature', 'thunder', 'Mennydörgés', 6, `const P = params({ ${pitch} });
sound.noise({ duration: 0.25, filter: { type: 'highpass', freq: 900 }, gain: [[0, 0.7], [0.05, 0.2], [0.1, 0.6], [0.25, 0]] });
sound.noise({ color: 'brown', start: 0.08, filter: { type: 'lowpass', freq: [[0, 900 * P.pitch], [duration, 90]] },
  gain: [[0, 0], [0.1, 1.5], [0.8, 0.5], [1.3, 1.1], [2.2, 0.4], [2.8, 0.8], [duration - 0.1, 0]] });
sound.reverb({ mix: 0.4, decay: 3 });`),
  sound('nature', 'heartbeat', 'Szívdobogás', 4, `const P = params({
  bpm: { value: 70, label: 'Tempó (BPM)', min: 40, max: 160, step: 1 },
});
for (let at = 0.05; at < duration - 0.3; at += 60 / P.bpm) {
  for (const [late, level] of [[0, 0.9], [0.22, 0.6]]) {
    sound.tone({ start: at + late, duration: 0.16, freq: [[0, 90], [0.16, 38]], gain: [[0, 0], [0.012, level], [0.16, 0]] });
  }
}
sound.filter('lowpass', 500);`),
  sound('nature', 'drop', 'Vízcsepp', 1, `const P = params({ ${pitch} });
sound.tone({ duration: 0.09, freq: [[0, 500 * P.pitch], [0.02, 420 * P.pitch], [0.09, 1500 * P.pitch]], gain: [[0, 0], [0.004, 0.55], [0.09, 0]] });
sound.reverb({ mix: 0.4, decay: 1.2, damp: 0.2 });`),
  sound('nature', 'applause', 'Taps', 4, `const P = params({
  crowd: { value: 60, label: 'Tapsok másodpercenként', min: 15, max: 100, step: 5 },
});
for (let i = 0; i < duration * P.crowd; i++) {
  const at = random() * (duration - 0.05);
  const level = Math.min(1, at / 0.5, (duration - at) / 1.2);
  sound.noise({ start: at, duration: 0.02, filter: { type: 'bandpass', freq: 900 + random() * 1600, q: 1.3 },
    gain: [[0, level * (0.4 + random() * 0.6)], [0.02, 0]], pan: random() * 1.8 - 0.9 });
}
sound.reverb({ mix: 0.2, decay: 0.8 });`),

  // ── music ──
  sound('music', 'pad', 'Lágy aláfestés', 10, `const P = params({
  mood: { value: 'bright', label: 'Hangulat', options: { bright: 'Derűs', deep: 'Nyugodt', tense: 'Feszült' } },
});
const chords = { bright: [['C3', 'E4', 'G4', 'B4'], ['F3', 'A4', 'C5', 'E5']], deep: [['A2', 'C4', 'E4', 'G4'], ['F2', 'A3', 'C4', 'E4']],
  tense: [['D3', 'F4', 'G#4', 'C5'], ['C#3', 'E4', 'G4', 'B4']] }[P.mood];
const each = 5;
for (let i = 0; i * each < duration; i++) {
  for (const name of chords[i % chords.length]) {
    sound.tone({ start: i * each, duration: each + 1, wave: 'triangle', voices: 3, spread: 10, freq: sound.frequency(name),
      gain: { attack: 1.4, release: 1.6, peak: 0.11 }, pan: random() * 0.8 - 0.4 });
  }
}
sound.filter('lowpass', 2600);
sound.reverb({ mix: 0.4, decay: 2.4 });`),
  sound('music', 'beat', 'Ritmus alap', 8, `const P = params({
  bpm: { value: 104, label: 'Tempó (BPM)', min: 70, max: 160, step: 1 },
  bass: { value: true, label: 'Basszus' },
});
const beat = 60 / P.bpm;
const roots = ['A1', 'A1', 'F1', 'G1'];
for (let i = 0; i * beat < duration; i++) {
  const at = i * beat;
  sound.drum('kick', { start: at, gain: 0.7 });
  if (i % 2) sound.drum('clap', { start: at, gain: 0.35 });
  sound.drum('hat', { start: at + beat / 2, gain: 0.5, pan: 0.25 });
  if (P.bass) sound.tone({ start: at + beat / 2, duration: beat * 0.45, wave: 'sawtooth', freq: sound.frequency(roots[Math.floor(i / 4) % 4]),
    filter: { type: 'lowpass', freq: 420 }, gain: { peak: 0.4, release: 0.08 } });
}`),
  sound('music', 'arpeggio', 'Arpeggio', 8, `const P = params({
  bpm: { value: 112, label: 'Tempó (BPM)', min: 70, max: 160, step: 1 },
  mood: { value: 'bright', label: 'Hangulat', options: { bright: 'Derűs', deep: 'Nyugodt', tense: 'Feszült' } },
});
const chords = { bright: [['C4', 'E4', 'G4', 'C5'], ['G3', 'B3', 'D4', 'G4'], ['A3', 'C4', 'E4', 'A4'], ['F3', 'A3', 'C4', 'F4']],
  deep: [['A3', 'C4', 'E4', 'A4'], ['F3', 'A3', 'C4', 'F4']], tense: [['D4', 'F4', 'G#4', 'B4'], ['C#4', 'E4', 'G4', 'A#4']] }[P.mood];
const step = 30 / P.bpm;
for (let i = 0; i * step < duration - 0.1; i++) {
  const chord = chords[Math.floor(i / 8) % chords.length];
  sound.tone({ start: i * step, duration: step * 1.6, wave: 'triangle', freq: sound.frequency(chord[[0, 1, 2, 3, 2, 1, 2, 3][i % 8]]),
    gain: [[0, 0], [0.008, 0.3], [step * 1.6, 0]], pan: Math.sin(i * 0.7) * 0.4 });
}
sound.delay({ time: step * 1.5, feedback: 0.3, mix: 0.25 });
sound.reverb({ mix: 0.2, decay: 1.2 });`),
  sound('music', 'fanfare', 'Fanfár', 2.6, `const P = params({ ${pitch} });
[[['C4', 'E4', 'G4'], 0, 0.18], [['C4', 'E4', 'G4'], 0.22, 0.18], [['C4', 'E4', 'G4'], 0.44, 0.18], [['E4', 'G4', 'C5'], 0.66, 1.6]]
  .forEach(([chord, at, length]) => chord.forEach((name, i) => sound.tone({ start: at, duration: length, wave: 'sawtooth', voices: 3,
    spread: 10, freq: sound.frequency(name) * P.pitch, filter: { type: 'lowpass', freq: 3200 },
    gain: { peak: 0.2, attack: 0.02, release: Math.min(0.5, length / 2) }, pan: (i - 1) * 0.4 })));
sound.reverb({ mix: 0.25, decay: 1.4 });`),
  sound('music', 'jingle', 'Logó dallam', 2.2, `const P = params({ ${pitch} });
[['G5', 0], ['C6', 0.16], ['E6', 0.32]].forEach(([name, at]) => sound.tone({ start: at, duration: 0.5, freq: sound.frequency(name) * P.pitch,
  fm: { ratio: 2, index: [[0, 1], [0.4, 0]] }, gain: [[0, 0], [0.006, 0.3], [0.5, 0]] }));
sound.note(['C4', 'G4', 'E5', 'C6'], { start: 0.5, duration: 1.4, wave: 'triangle', gain: 0.6, release: 0.9 });
sound.reverb({ mix: 0.3, decay: 1.6 });`),
  sound('music', 'drumfill', 'Dobpergés', 2, `const P = params({ ${pitch} });
let at = 0;
for (let gap = 0.16; at < duration - 0.55; gap = Math.max(0.035, gap * 0.9)) {
  sound.drum('snare', { start: at, gain: 0.25 + 0.5 * at / duration });
  at += gap;
}
sound.drum('kick', { start: at, gain: 0.9 });
sound.noise({ start: at, duration: 0.5, filter: { type: 'highpass', freq: 5000 * P.pitch }, gain: [[0, 0.6], [0.5, 0]] });`),
  sound('music', 'drone', 'Feszültségkeltő zúgás', 10, `const P = params({ ${pitch} });
for (const [freq, level] of [[55, 0.3], [82.5, 0.16], [110.6, 0.12], [58.3, 0.14]]) {
  sound.tone({ wave: 'sawtooth', voices: 3, spread: 14, freq: freq * P.pitch,
    filter: { type: 'lowpass', freq: (t) => 280 + 260 * Math.sin(t * 0.5) ** 2 }, gain: { peak: level, attack: 2.5, release: 2.5 } });
}
sound.reverb({ mix: 0.35, decay: 3 });`),
];
