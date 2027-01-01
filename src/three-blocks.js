// The ready-made blocks of the AI Three.js library. Each is ordinary block code: what its
// params() declares becomes the controls, both in the library and on the timeline. Texts are
// written in Hungarian here and translated into the code when a block is added.
import { t } from './i18n';

const literal = /'((?:[^'\\\n]|\\.)*)'/g;
const translated = (found, text) => {
  const plain = text.replace(/\\n/g, '\n').replace(/\\'/g, "'");
  const other = t(plain);
  return other === plain ? found : JSON.stringify(other);
};

/** The code of a library block with its default texts, labels and option names in the app's language. */
export const localizedThreeCode = (code) => code
  .replace(/\b(?:value|label): '(?:[^'\\\n]|\\.)*'/g, (found) => found.replace(literal, translated))
  .replace(/\boptions: \{[^}]*\}/g, (found) => found.replace(literal, translated));

const materials = `{ chrome: 'Króm', gold: 'Arany', silver: 'Ezüst', roseGold: 'Rozéarany', copper: 'Réz', glass: 'Üveg', crystal: 'Kristály',
      carPaint: 'Autófény', iridescent: 'Irizáló', plastic: 'Műanyag', ceramic: 'Kerámia' }`;
// Only these take a colour of their own; a metal keeps the colour of the metal.
const tinted = "['plastic', 'carPaint', 'glass', 'crystal', 'ceramic']";

const title = String.raw`const P = params({
  title: { value: 'ÚJ KOLLEKCIÓ', label: 'Cím', type: 'lines' },
  subtitle: { value: 'Most érkezett', label: 'Alcím' },
  look: { value: 'chrome', label: 'Anyag', options: ${materials} },
  color: { value: '#3b82f6', label: 'Szín (műanyag, autófény, üveg)' },
  swing: { value: 0.18, label: 'Lengés', min: 0, max: 0.6, step: 0.02 },
});
const look = kit.material(P.look, ${tinted}.includes(P.look) ? { color: P.color } : {});
const text = kit.text3d(P.title, { size: frame.portrait ? 1.05 : 1.6, material: look, maxWidth: frame.width * 0.86 });
const sub = kit.label(P.subtitle, { size: 0.36, letterSpacing: 0.14, uppercase: true, shadow: true, maxWidth: frame.width * 0.86 });
text.position.y = 0.4;
const below = 0.4 - text.height / 2 - 0.95;
scene.add(text, sub);
return (t) => {
  text.letters.forEach((letter, i) => {
    const p = kit.prog(t, 0.1 + i * 0.045, 0.75, 'outBack');
    letter.scale.setScalar(Math.max(0.001, p));
    letter.position.y = letter.userData.home.y - (1 - p) * 1.1;
    letter.rotation.x = (1 - kit.prog(t, 0.1 + i * 0.045, 0.9)) * -1.5;
  });
  text.rotation.y = Math.sin(t * 0.7) * P.swing;
  text.rotation.x = -0.06 + Math.sin(t * 0.45) * P.swing * 0.25;
  const s = kit.prog(t, 0.75, 0.7);
  sub.material.opacity = s;
  sub.position.y = below - (1 - s) * 0.35;
};`;

const words = String.raw`const P = params({
  words: { value: 'Gyors.\nOkos.\nEgyszerű.', label: 'Szavak (soronként egy)', type: 'lines' },
  color: { value: '#ffffff', label: 'Első szín' },
  accent: { value: '#f59e0b', label: 'Második szín' },
});
const list = P.words.split('\n').filter((word) => word.trim()).slice(0, 10);
const made = list.map((word, i) => {
  const holder = new THREE.Group();
  holder.add(kit.text3d(word, { size: frame.portrait ? 1.3 : 2.1, material: 'plastic', color: i % 2 ? P.accent : P.color, maxWidth: frame.width * 0.84 }));
  scene.add(holder);
  return holder;
});
const slot = duration / Math.max(1, made.length);
return (t) => {
  made.forEach((holder, i) => {
    const local = t - i * slot;
    const last = i === made.length - 1;
    holder.visible = local >= 0 && (local < slot || last);
    const into = kit.prog(local, 0, Math.min(0.45, slot * 0.4), 'overshoot');
    const out = last ? 0 : kit.prog(local, slot - 0.2, 0.2, 'exit');
    holder.scale.setScalar(Math.max(0.001, (0.5 + 0.5 * into) * (1 - out)) * (1 + local * 0.02));
    holder.rotation.x = (1 - into) * -1.2 + out * 1.2;
    holder.position.y = (1 - into) * -1.4 + out * 1.4;
    holder.rotation.y = Math.sin(local * 1.1) * 0.1;
  });
};`;

const lowerThird = String.raw`const P = params({
  name: { value: 'Kovács Anna', label: 'Név' },
  role: { value: 'Termékfejlesztési vezető', label: 'Beosztás' },
  accent: { value: '#38bdf8', label: 'Kiemelő szín' },
  side: { value: 'left', label: 'Oldal', options: { left: 'Bal', right: 'Jobb' } },
});
const dir = P.side === 'left' ? 1 : -1;
const name = kit.label(P.name, { size: 0.5, weight: 800, align: 'left', maxWidth: frame.width * 0.6 });
const role = kit.label(P.role, { size: 0.28, weight: 500, color: '#dbe4f5', align: 'left', maxWidth: frame.width * 0.6 });
const width = Math.max(name.width, role.width) + 0.9;
const plate = kit.panel({ width, height: 1.75, radius: 0.22, material: new THREE.MeshPhysicalMaterial({
  color: '#101624', metalness: 0.3, roughness: 0.22, clearcoat: 1, transparent: true, opacity: 0.82 }) });
const bar = kit.roundedBox(0.14, 1.75, 0.24, 0.06, new THREE.MeshStandardMaterial({ color: P.accent, emissive: P.accent, emissiveIntensity: 0.6 }));
const group = new THREE.Group();
bar.position.x = -width / 2 * dir;
name.position.set(dir * (-width / 2 + 0.35 + name.width / 2), 0.28, 0.12);
role.position.set(dir * (-width / 2 + 0.35 + role.width / 2), -0.4, 0.12);
group.add(plate, bar, name, role);
const x = dir * (-frame.width / 2 + width / 2 + 0.7);
group.position.set(x, -frame.height / 2 + 1.7, 0);
scene.add(group);
return (t) => {
  const p = kit.prog(t, 0.05, 0.7);
  group.position.x = x - dir * (1 - p) * (width + 1.5);
  group.rotation.y = dir * ((1 - p) * 0.9 + Math.sin(t * 0.8) * 0.04);
  bar.scale.y = Math.max(0.001, kit.prog(t, 0, 0.45));
  [name, role].forEach((line, i) => { line.material.opacity = kit.prog(t, 0.35 + i * 0.14, 0.5); });
};`;

const bullets = String.raw`const P = params({
  heading: { value: 'Miért minket?', label: 'Cím' },
  items: { value: 'Gyors szállítás\nKét év garancia\nSzemélyes ügyfélszolgálat', label: 'Pontok (soronként egy)', type: 'lines' },
  accent: { value: '#6366f1', label: 'Kiemelő szín' },
});
const list = P.items.split('\n').filter((item) => item.trim()).slice(0, 6);
const width = Math.min(frame.width * 0.86, 9.5);
const step = Math.min(1.35, (frame.height - 2.6) / Math.max(1, list.length));
const top = (list.length - 1) * step / 2 - 0.7;
const head = kit.label(P.heading, { size: 0.55, weight: 800, shadow: true, maxWidth: width });
head.position.y = top + step / 2 + 0.85;
scene.add(head);
const rows = list.map((item, i) => {
  const row = new THREE.Group();
  const plate = kit.panel({ width, height: step * 0.82, radius: 0.24, material: new THREE.MeshPhysicalMaterial({
    color: '#151b2c', metalness: 0.4, roughness: 0.25, clearcoat: 1, transparent: true, opacity: 0.86 }) });
  const dot = new THREE.Mesh(new THREE.CylinderGeometry(step * 0.26, step * 0.26, 0.18, 48),
    new THREE.MeshPhysicalMaterial({ color: P.accent, metalness: 0.6, roughness: 0.25, clearcoat: 1 }));
  dot.rotation.x = Math.PI / 2;
  dot.position.set(-width / 2 + step * 0.5, 0, 0.14);
  const number = kit.label(String(i + 1), { size: step * 0.18, weight: 800 });
  number.position.set(dot.position.x, 0, 0.26);
  const text = kit.label(item, { size: step * 0.2, weight: 600, align: 'left', maxWidth: width - step * 1.3 });
  text.position.set(-width / 2 + step * 0.95 + text.width / 2, 0, 0.12);
  row.add(plate, dot, number, text);
  row.position.y = top - i * step;
  scene.add(row);
  return row;
});
return (t) => {
  head.material.opacity = kit.prog(t, 0, 0.5);
  rows.forEach((row, i) => {
    const p = kit.prog(t, 0.35 + i * 0.22, 0.75);
    row.visible = p > 0;
    row.position.x = (1 - p) * -frame.width;
    row.rotation.y = (1 - p) * 1.1 + Math.sin(t * 0.8 + i) * 0.025;
  });
};`;

const badge = String.raw`const P = params({
  big: { value: '-30%', label: 'Nagy felirat' },
  small: { value: 'Csak ezen a héten', label: 'Kis felirat' },
  color: { value: '#e11d48', label: 'Szín' },
  points: { value: 24, label: 'Csillag ágai', min: 5, max: 40, step: 1 },
});
const badge = new THREE.Group();
const star = kit.star({ outer: 3, inner: 2.55, points: P.points, depth: 0.42, material: kit.material('carPaint', { color: P.color }) });
const ring = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.07, 24, 120), kit.material('gold'));
ring.position.z = 0.3;
const big = kit.label(P.big, { size: 0.95, weight: 900, shadow: true, maxWidth: 3.6 });
const small = kit.label(P.small, { size: 0.25, weight: 700, uppercase: true, maxWidth: 3.4 });
big.position.set(0, 0.3, 0.45);
small.position.set(0, -0.9, 0.45);
badge.add(star, ring, big, small);
scene.add(badge);
kit.contactShadow({ y: -3.5, size: 12 });
return (t) => {
  const p = kit.spring(t, 0.05, { stiffness: 190, damping: 13 });
  badge.scale.setScalar(Math.max(0.001, p));
  badge.rotation.y = (1 - kit.prog(t, 0, 1.1)) * Math.PI * 2 + Math.sin(t * 1.1) * 0.22;
  badge.position.y = Math.sin(t * 1.6) * 0.12;
  star.rotation.z = t * 0.18;
};`;

const product = String.raw`const P = params({
  shape: { value: 'bottle', label: 'Termék formája', options: { bottle: 'Palack', can: 'Doboz (henger)', box: 'Doboz (szögletes)', image: 'Saját kép' } },
  image: { value: '', label: 'Címke vagy termékkép', type: 'image' },
  color: { value: '#0ea5e9', label: 'Termék színe' },
  look: { value: 'carPaint', label: 'Anyag', options: ${materials} },
  brand: { value: 'AURORA', label: 'Márkanév' },
  spin: { value: 0.55, label: 'Forgás sebessége', min: -2, max: 2, step: 0.05 },
});
const look = kit.material(P.look, ${tinted}.includes(P.look) ? { color: P.color } : {});
const product = new THREE.Group();
const label = (radius, height) => {
  const art = kit.picture(P.image, { width: radius * Math.PI, height, radius: 0.02, lit: true, placeholder: P.brand });
  art.geometry.dispose();
  art.geometry = new THREE.CylinderGeometry(radius, radius, height, 96, 1, true, -Math.PI / 2, Math.PI);
  return art;
};
if (P.shape === 'bottle') {
  const line = [[0, -2], [0.95, -2], [1.05, -1.85], [1.05, 0.7], [0.9, 1.15], [0.42, 1.6], [0.38, 2.15], [0, 2.15]];
  product.add(new THREE.Mesh(new THREE.LatheGeometry(line.map((p) => new THREE.Vector2(p[0], p[1])), 96), look));
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.42, 64), kit.material('gold'));
  cap.position.y = 2.33;
  const wrap = label(1.065, 1.5);
  wrap.position.y = -0.55;
  product.add(cap, wrap);
} else if (P.shape === 'can') {
  product.add(new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 3.5, 96), look));
  for (const y of [1.78, -1.78]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.09, 20, 96), kit.material('chrome'));
    rim.rotation.x = Math.PI / 2;
    rim.position.y = y;
    product.add(rim);
  }
  product.add(label(1.262, 2.5));
} else if (P.shape === 'box') {
  product.add(kit.roundedBox(2.6, 3.6, 1.2, 0.14, look));
  const front = kit.picture(P.image, { width: 2.2, height: 2.8, placeholder: P.brand });
  front.position.z = 0.61;
  product.add(front);
} else {
  const card = kit.panel({ width: 3.6, height: 3.9, radius: 0.28, material: look });
  const art = kit.picture(P.image, { width: 3.25, height: 3.55, fit: 'contain', placeholder: P.brand });
  art.position.z = 0.1;
  product.add(card, art);
}
const podium = new THREE.Group();
const disc = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.55, 0.5, 96), kit.material('darkMetal'));
const ring = new THREE.Mesh(new THREE.TorusGeometry(2.44, 0.045, 16, 128), kit.material('neon', { color: P.color }));
ring.rotation.x = Math.PI / 2;
ring.position.y = 0.26;
podium.add(disc, ring);
podium.position.y = -3.05;
const name = kit.label(P.brand, { size: 0.3, weight: 700, letterSpacing: 0.35, uppercase: true });
name.position.set(0, -3.05, 2.7);
scene.add(product, podium, name);
camera.position.set(0, 1.4, camera.position.z * 0.93);
camera.lookAt(0, -0.35, 0);
kit.contactShadow({ y: -2.78, size: 6, opacity: 0.55, height: 2 });
stage({ environment: 'softbox', target: [0, -0.35, 0] });
return (t) => {
  const p = kit.prog(t, 0.1, 1);
  podium.position.y = -3.05 - (1 - kit.prog(t, 0, 0.7)) * 2;
  product.position.y = -0.55 + (1 - p) * 5 + Math.sin(t * 1.3) * 0.08 * p;
  const turning = P.shape === 'image' || P.shape === 'box';
  product.rotation.y = turning ? Math.sin(t * P.spin * 1.6) * 0.5 + (1 - p) * 3 : t * P.spin + (1 - p) * 4;
  name.material.opacity = kit.prog(t, 0.9, 0.6);
};`;

const phone = String.raw`const P = params({
  screen: { value: '', label: 'Képernyőkép', type: 'image' },
  headline: { value: 'Minden egy helyen', label: 'Felirat', type: 'lines' },
  frameLook: { value: 'darkMetal', label: 'Keret', options: { darkMetal: 'Sötét fém', silver: 'Ezüst', gold: 'Arany', roseGold: 'Rozéarany' } },
  side: { value: 'right', label: 'Telefon helye', options: { right: 'Jobb', left: 'Bal', center: 'Közép' } },
});
const phone = kit.phone({ screen: P.screen, width: frame.portrait ? 3.6 : 3.1, material: P.frameLook });
const dir = P.side === 'left' ? -1 : P.side === 'right' ? 1 : 0;
const home = frame.portrait ? 0 : dir * frame.width * 0.24;
const text = kit.label(P.headline, { size: 0.6, weight: 800, shadow: true, align: 'center', maxWidth: frame.portrait || !dir ? frame.width * 0.85 : frame.width * 0.4 });
if (frame.portrait || !dir) {
  phone.position.y = -0.9;
  text.position.set(0, frame.height / 2 - 1.1, 0.8);
} else text.position.set(-dir * frame.width * 0.2, 0, 0);
scene.add(phone, text);
kit.contactShadow({ y: -4.1, size: 10 });
return (t) => {
  const p = kit.prog(t, 0.1, 1.1);
  phone.position.x = home + (1 - p) * (dir || 1) * 7;
  phone.rotation.y = -dir * 0.38 + Math.sin(t * 0.9) * 0.16 + (1 - p) * (dir || 1) * 2.4;
  phone.rotation.x = Math.sin(t * 0.7) * 0.05;
  const s = kit.prog(t, 0.6, 0.7);
  text.material.opacity = s;
  text.scale.setScalar(0.92 + 0.08 * s);
};`;

const carousel = String.raw`const P = params({
  first: { value: '', label: '1. kép', type: 'image' },
  second: { value: '', label: '2. kép', type: 'image' },
  third: { value: '', label: '3. kép', type: 'image' },
  fourth: { value: '', label: '4. kép', type: 'image' },
  speed: { value: 0.5, label: 'Forgás sebessége', min: -2, max: 2, step: 0.05 },
});
const chosen = [P.first, P.second, P.third, P.fourth].filter(Boolean);
const pictures = chosen.length ? chosen : ['', '', ''];
const count = Math.max(5, pictures.length);
const ring = new THREE.Group();
const radius = 6;
const cards = Array.from({ length: count }, (_, i) => {
  const card = kit.picture(pictures[i % pictures.length], { width: 5, height: 3.35, radius: 0.28, placeholder: String(i % pictures.length + 1) });
  card.material.side = THREE.DoubleSide;
  const angle = i / count * Math.PI * 2;
  card.position.set(Math.sin(angle) * radius, 0, Math.cos(angle) * radius);
  card.rotation.y = angle;
  ring.add(card);
  return card;
});
ring.position.z = -radius;
scene.add(ring);
camera.position.y = 1.1;
camera.position.z -= 1;
camera.lookAt(0, 0, -1);
kit.contactShadow({ y: -2.6, size: 18, height: 3 });
return (t) => {
  const p = kit.prog(t, 0, 1.2);
  ring.rotation.y = t * P.speed + (1 - p) * 2.5;
  ring.scale.setScalar(0.4 + 0.6 * p);
};`;

const coin = String.raw`const P = params({
  logo: { value: '', label: 'Logó', type: 'image' },
  letter: { value: 'A', label: 'Betű, ha nincs logó' },
  look: { value: 'gold', label: 'Anyag', options: { gold: 'Arany', silver: 'Ezüst', chrome: 'Króm', copper: 'Réz', roseGold: 'Rozéarany', iridescent: 'Irizáló' } },
});
const coin = new THREE.Group();
const metal = kit.material(P.look);
const disc = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 0.38, 128), metal);
disc.rotation.x = Math.PI / 2;
coin.add(disc);
for (const z of [0.2, -0.2]) {
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.25, 0.13, 24, 128), metal);
  ring.position.z = z;
  coin.add(ring);
}
if (P.logo) {
  const art = kit.picture(P.logo, { width: 2.9, height: 2.9, radius: 0.3, fit: 'contain' });
  art.position.z = 0.22;
  coin.add(art);
} else {
  const mark = kit.text3d(P.letter.slice(0, 3), { size: 1.7, depth: 0.18, material: 'chrome', maxWidth: 3 });
  mark.position.z = 0.28;
  coin.add(mark);
}
scene.add(coin);
kit.contactShadow({ y: -3.2, size: 10 });
return (t) => {
  const p = kit.prog(t, 0, 1.4);
  coin.rotation.y = (1 - p) * Math.PI * 4 + Math.sin(t * 0.9) * 0.3;
  coin.scale.setScalar(Math.max(0.001, kit.spring(t, 0, { damping: 14 })));
  coin.position.y = Math.sin(t * 1.4) * 0.12;
};`;

const glassShapes = String.raw`const P = params({
  look: { value: 'glass', label: 'Anyag', options: { glass: 'Üveg', frosted: 'Matt üveg', crystal: 'Kristály', iridescent: 'Irizáló', chrome: 'Króm' } },
  tint: { value: '#dbeafe', label: 'Árnyalat' },
  count: { value: 7, label: 'Darabszám', min: 2, max: 14, step: 1 },
  bend: { value: true, label: 'Törje meg az alatta lévő rétegeket' },
});
stage({ seeThrough: P.bend, environment: 'softbox' });
const look = kit.material(P.look, ['glass', 'frosted', 'crystal'].includes(P.look) ? { color: P.tint } : {});
const shapes = [
  new THREE.SphereGeometry(1, 64, 48), new THREE.TorusGeometry(0.85, 0.34, 48, 96), new THREE.IcosahedronGeometry(1.05, 0),
  new THREE.CapsuleGeometry(0.55, 1, 12, 48), new THREE.TorusKnotGeometry(0.65, 0.24, 140, 24), new THREE.OctahedronGeometry(1.1, 0),
];
const random = kit.random(11);
const made = Array.from({ length: P.count }, (_, i) => {
  const mesh = new THREE.Mesh(shapes[i % shapes.length], look);
  const angle = i / P.count * Math.PI * 2;
  // Around the middle, which stays free for a title.
  mesh.userData = { x: Math.cos(angle) * frame.width * 0.39, y: Math.sin(angle) * frame.height * 0.36,
    z: random() * 3 - 2, size: 0.55 + random() * 0.55, speed: 0.2 + random() * 0.4, phase: random() * 6 };
  scene.add(mesh);
  return mesh;
});
return (t) => {
  made.forEach((mesh, i) => {
    const d = mesh.userData;
    const p = kit.prog(t, i * 0.08, 1.1);
    mesh.scale.setScalar(Math.max(0.001, d.size * p));
    mesh.position.set(d.x * (2 - p), d.y * (2 - p) + Math.sin(t * d.speed * 2 + d.phase) * 0.3, d.z);
    mesh.rotation.set(t * d.speed + d.phase, t * d.speed * 0.8, d.phase);
  });
};`;

const spheres = String.raw`const P = params({
  first: { value: '#f59e0b', label: '1. szín' },
  second: { value: '#6366f1', label: '2. szín' },
  count: { value: 60, label: 'Gömbök száma', min: 10, max: 200, step: 5 },
  speed: { value: 0.35, label: 'Sebesség', min: 0, max: 2, step: 0.05 },
});
const swarm = kit.swarm(P.count, new THREE.SphereGeometry(0.42, 40, 30), kit.material('chrome', { roughness: 0.16 }), (dummy, i, t, r) => {
  const angle = r[0] * Math.PI * 2 + t * P.speed * (0.4 + r[1]);
  const reach = frame.width * (0.2 + r[1] * 0.34);
  const p = kit.prog(t, r[2] * 0.6, 1.2);
  dummy.position.set(Math.cos(angle) * reach, Math.sin(angle) * reach * 0.52 + Math.sin(t + r[3] * 6) * 0.25, Math.sin(angle * 2 + r[3] * 3) * 2 - 1);
  dummy.scale.setScalar(Math.max(0.001, (0.25 + r[2] * 0.85) * p));
}, { colors: [P.first, P.second, '#ffffff'] });
scene.add(swarm);
return (t) => swarm.update(t);`;

const ribbons = String.raw`const P = params({
  first: { value: '#22d3ee', label: '1. szín' },
  second: { value: '#e879f9', label: '2. szín' },
  glow: { value: 0.8, label: 'Ragyogás', min: 0, max: 2, step: 0.05 },
});
stage({ bloom: P.glow, environment: 'neon' });
const w = frame.width * 0.62;
const lines = [P.first, P.second, P.first].map((color, n) => {
  const points = Array.from({ length: 9 }, (_, i) => {
    const s = i / 8;
    return [(s - 0.5) * 2 * w, Math.sin(s * Math.PI * 2.4 + n * 1.9) * (1.6 + n * 0.45) + (n - 1) * 0.7, Math.cos(s * Math.PI * 3 + n) * 2 - 1];
  });
  const line = kit.tube(points, { radius: 0.045 + n * 0.02, segments: 220, material: kit.material('neon', { color }) });
  scene.add(line);
  return line;
});
return (t) => {
  lines.forEach((line, i) => {
    line.draw(kit.prog(t, i * 0.2, 2.2, 'inOutCubic'));
    line.rotation.x = Math.sin(t * 0.5 + i) * 0.35;
    line.position.y = Math.sin(t * 0.8 + i * 2) * 0.2;
  });
};`;

const confetti = String.raw`const P = params({
  first: { value: '#f43f5e', label: '1. szín' },
  second: { value: '#facc15', label: '2. szín' },
  third: { value: '#38bdf8', label: '3. szín' },
  count: { value: 260, label: 'Darabszám', min: 40, max: 900, step: 20 },
  power: { value: 11, label: 'Robbanás ereje', min: 4, max: 20, step: 0.5 },
});
const swarm = kit.swarm(P.count, new THREE.BoxGeometry(0.22, 0.13, 0.025), kit.material('plastic', { color: '#ffffff', roughness: 0.3, metalness: 0.35 }),
  (dummy, i, t, r) => {
    const s = Math.max(0, t - r[3] * 0.15);
    const angle = r[0] * Math.PI * 2;
    const speed = P.power * (0.25 + r[1] * 0.75);
    const drag = (1 - Math.exp(-2.2 * s)) / 2.2;
    dummy.position.set(Math.cos(angle) * speed * drag, Math.sin(angle) * speed * drag * 0.75 + speed * drag * 0.35 - Math.min(0.8 * s * s, 0.8 + 1.1 * (s - 1)), (r[2] - 0.5) * speed * drag * 0.7);
    dummy.rotation.set(s * 7 * r[1], s * 9 * r[2], angle);
    dummy.scale.setScalar(s > 0 ? 0.7 + r[2] * 0.8 : 0.001);
  }, { colors: [P.first, P.second, P.third] });
scene.add(swarm);
return (t) => swarm.update(t);`;

const bars = String.raw`const P = params({
  title: { value: 'Negyedéves bevétel', label: 'Cím' },
  data: { value: 'I. né: 42\nII. né: 58\nIII. né: 71\nIV. né: 96', label: 'Adatok (név: érték, soronként)', type: 'lines' },
  unit: { value: ' M Ft', label: 'Mértékegység' },
  color: { value: '#38bdf8', label: 'Oszlopok színe' },
  last: { value: '#f59e0b', label: 'Utolsó oszlop színe' },
});
const rows = P.data.split('\n').map((line) => {
  const at = line.lastIndexOf(':');
  return { name: line.slice(0, at).trim(), value: Math.abs(parseFloat(line.slice(at + 1).replace(',', '.'))) };
}).filter((row) => Number.isFinite(row.value)).slice(0, 10);
const top = Math.max(1, ...rows.map((row) => row.value));
const width = Math.min(frame.width * 0.82, 13);
const step = width / Math.max(1, rows.length);
const full = Math.min(4.6, frame.height * 0.5);
const floor = -frame.height / 2 + 1.5;
const heading = kit.label(P.title, { size: 0.5, weight: 800, shadow: true });
heading.position.y = frame.height / 2 - 1.1;
scene.add(heading);
const made = rows.map((row, i) => {
  const x = -width / 2 + step * (i + 0.5);
  const height = Math.max(0.05, row.value / top * full);
  const bar = kit.roundedBox(step * 0.62, 1, step * 0.4, 0.08, kit.material('carPaint', { color: i === rows.length - 1 ? P.last : P.color }));
  const value = kit.label('0' + P.unit, { size: 0.3, weight: 800, shadow: true, maxWidth: step * 1.1 });
  const name = kit.label(row.name, { size: 0.24, weight: 500, color: '#dbe4f5', shadow: true, maxWidth: step });
  name.position.set(x, floor - 0.5, 0);
  bar.position.x = x;
  value.position.x = x;
  scene.add(bar, value, name);
  return { bar, value, name, height, row };
});
kit.contactShadow({ y: floor - 0.04, size: width + 3, height: 2 });
return (t) => {
  heading.material.opacity = kit.prog(t, 0, 0.5);
  made.forEach((item, i) => {
    const p = kit.prog(t, 0.3 + i * 0.16, 1);
    const height = Math.max(0.02, item.height * p);
    item.bar.scale.y = height;
    item.bar.position.y = floor + height / 2;
    const shown = item.row.value * p;
    item.value.setText((Number.isInteger(item.row.value) ? Math.round(shown) : shown.toFixed(1)) + P.unit);
    item.value.position.y = floor + height + 0.4;
    item.value.material.opacity = p;
    item.name.material.opacity = kit.prog(t, 0.2 + i * 0.1, 0.5);
  });
};`;

const donut = String.raw`const P = params({
  title: { value: 'Piaci részesedés', label: 'Cím' },
  data: { value: 'Mi: 48\nMásodik: 27\nHarmadik: 15\nEgyéb: 10', label: 'Adatok (név: érték, soronként)', type: 'lines' },
  accent: { value: '#6366f1', label: 'Fő szín' },
});
const rows = P.data.split('\n').map((line) => {
  const at = line.lastIndexOf(':');
  return { name: line.slice(0, at).trim(), value: Math.abs(parseFloat(line.slice(at + 1).replace(',', '.'))) };
}).filter((row) => row.value > 0).slice(0, 6);
const total = rows.reduce((sum, row) => sum + row.value, 0) || 1;
const colors = [P.accent, '#22d3ee', '#f59e0b', '#f43f5e', '#34d399', '#a78bfa'];
const chart = new THREE.Group();
let turn = Math.PI / 2;
const slices = rows.map((row, i) => {
  const angle = row.value / total * Math.PI * 2;
  const from = turn;
  turn -= angle;
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), kit.material('carPaint', { color: colors[i % colors.length] }));
  chart.add(mesh);
  return { mesh, from, angle, shown: -1 };
});
const build = (slice, part) => {
  const shape = new THREE.Shape();
  const length = Math.max(0.002, slice.angle * part - 0.025);
  shape.absarc(0, 0, 2.5, slice.from, slice.from - length, true);
  shape.absarc(0, 0, 1.5, slice.from - length, slice.from, false);
  slice.mesh.geometry.dispose();
  slice.mesh.geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.55, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 3, curveSegments: 48 });
};
const percent = kit.label('0%', { size: 0.6, weight: 900, shadow: true });
percent.position.z = 0.8;
chart.add(percent);
const legend = rows.map((row, i) => {
  const item = kit.label('● ' + row.name + '  ' + Math.round(row.value / total * 100) + '%', { size: 0.28, weight: 600, color: colors[i % colors.length], align: 'left', shadow: true });
  scene.add(item);
  return item;
});
const head = kit.label(P.title, { size: 0.5, weight: 800, shadow: true });
head.position.y = frame.height / 2 - 1;
chart.position.set(frame.portrait ? 0 : -2.8, frame.portrait ? 1.5 : -0.4, 0);
legend.forEach((item, i) => item.position.set(frame.portrait ? 0 : 2.2 + item.width / 2, frame.portrait ? -2.8 - i * 0.65 : 1.1 - i * 0.75 - 0.4, 0));
scene.add(head, chart);
return (t) => {
  head.material.opacity = kit.prog(t, 0, 0.5);
  const sweep = kit.prog(t, 0.2, 1.6, 'inOutCubic');
  let done = 0;
  slices.forEach((slice) => {
    const part = kit.clamp((sweep * Math.PI * 2 - done) / slice.angle);
    done += slice.angle;
    const rounded = Math.round(part * 120) / 120;
    slice.mesh.visible = rounded > 0;
    if (rounded !== slice.shown && rounded > 0) build(slice, rounded);
    slice.shown = rounded;
  });
  percent.setText(Math.round(rows[0] ? rows[0].value / total * 100 * sweep : 0) + '%');
  chart.rotation.x = -0.42 + (1 - kit.prog(t, 0, 1.2)) * -1;
  chart.rotation.y = Math.sin(t * 0.7) * 0.14;
  legend.forEach((item, i) => { item.material.opacity = kit.prog(t, 0.9 + i * 0.15, 0.5); });
};`;

const counter = String.raw`const P = params({
  target: { value: 12500, label: 'Célszám', min: 0, max: 100000, step: 1 },
  before: { value: '', label: 'Előtag' },
  after: { value: '+', label: 'Utótag' },
  caption: { value: 'elégedett ügyfél', label: 'Felirat' },
  color: { value: '#facc15', label: 'Szín' },
  seconds: { value: 2, label: 'Számolás hossza (mp)', min: 0.5, max: 8, step: 0.1 },
});
const format = (value) => String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const number = kit.label(P.before + format(P.target) + P.after, { size: frame.portrait ? 1.2 : 1.9, weight: 900, color: P.color, glow: false, shadow: true });
const caption = kit.label(P.caption, { size: 0.42, weight: 600, uppercase: true, letterSpacing: 0.16, shadow: true });
number.position.y = 0.45;
caption.position.y = -1.35;
const ring = new THREE.Mesh(new THREE.TorusGeometry(3.9, 0.05, 16, 160), kit.material('gold'));
ring.scale.set(Math.min(1.55, frame.width / 9), 0.82, 1);
ring.position.z = -0.8;
scene.add(ring, number, caption);
return (t) => {
  const p = kit.prog(t, 0.2, P.seconds, 'outCubic');
  number.setText(P.before + format(P.target * p) + P.after);
  number.scale.setScalar(Math.max(0.001, kit.spring(t, 0, { damping: 15 })));
  caption.material.opacity = kit.prog(t, 0.6, 0.6);
  ring.rotation.z = Math.sin(t * 0.6) * 0.12;
  ring.rotation.x = Math.sin(t * 0.8) * 0.16;
  ring.scale.y = 0.82 * kit.prog(t, 0, 1.1);
};`;

const steps = String.raw`const P = params({
  items: { value: 'Ötlet\nTervezés\nGyártás\nÁtadás', label: 'Lépések (soronként egy)', type: 'lines' },
  color: { value: '#22d3ee', label: 'Szín' },
});
const list = P.items.split('\n').filter((item) => item.trim()).slice(0, 6);
const span = (frame.portrait ? frame.height : frame.width) * 0.72;
const step = span / Math.max(1, list.length - 1);
const at = (i) => frame.portrait ? new THREE.Vector3(-1.8, span / 2 - i * step, 0) : new THREE.Vector3(-span / 2 + i * step, 0.3, 0);
const line = kit.tube([at(0), at(Math.max(1, list.length - 1))], { radius: 0.06, segments: 72, material: kit.material('neon', { color: P.color }) });
scene.add(line);
const made = list.map((text, i) => {
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.62, 48, 36), kit.material('carPaint', { color: P.color }));
  const number = kit.label(String(i + 1), { size: 0.4, weight: 900, shadow: true });
  const name = kit.label(text, { size: 0.3, weight: 700, shadow: true, maxWidth: frame.portrait ? 4.5 : Math.min(3.4, step * 0.95) });
  ball.position.copy(at(i));
  number.position.copy(at(i)).z = 0.75;
  name.position.copy(at(i));
  if (frame.portrait) name.position.x += 1 + name.width / 2;
  else name.position.y -= 1.35;
  scene.add(ball, number, name);
  return { ball, number, name };
});
return (t) => {
  const end = 0.4 + list.length * 0.55;
  line.draw(kit.prog(t, 0.4, end - 0.9, 'linear'));
  made.forEach((item, i) => {
    const p = kit.spring(t, 0.2 + i * 0.55, { damping: 13 });
    item.ball.scale.setScalar(Math.max(0.001, p));
    item.number.scale.setScalar(Math.max(0.001, p));
    item.name.material.opacity = kit.prog(t, 0.4 + i * 0.55, 0.5);
  });
};`;

const empty = String.raw`const P = params({
  text: { value: 'Szöveg', label: 'Felirat' },
  color: { value: '#6366f1', label: 'Szín' },
});
const box = kit.roundedBox(2.4, 2.4, 2.4, 0.35, 'plastic', P.color);
const label = kit.label(P.text, { size: 0.5, shadow: true });
label.position.y = -2.4;
scene.add(box, label);
return (t) => {
  box.scale.setScalar(Math.max(0.001, kit.prog(t, 0, 0.8, 'outBack')));
  box.rotation.set(t * 0.5, t * 0.8, 0);
};`;

// ── extensions: offered in the store, added to the library on demand ──
const quote = String.raw`const P = params({
  quote: { value: 'A legjobb döntés volt, amit idén hoztunk.', label: 'Idézet', type: 'lines' },
  who: { value: 'Nagy Péter, ügyvezető', label: 'Kitől' },
  accent: { value: '#f59e0b', label: 'Kiemelő szín' },
});
const width = Math.min(frame.width * 0.82, 11);
const text = kit.label(P.quote, { size: 0.44, weight: 600, maxWidth: width - 1.4, lineHeight: 1.6 });
const who = kit.label(P.who, { size: 0.25, weight: 500, color: '#c7d2e8' });
const height = text.height + 2.4;
const card = kit.panel({ width, height, radius: 0.45, material: new THREE.MeshPhysicalMaterial({
  color: '#121828', metalness: 0.4, roughness: 0.2, clearcoat: 1, transparent: true, opacity: 0.9 }) });
const mark = kit.text3d('„', { size: 1.4, depth: 0.3, material: kit.material('carPaint', { color: P.accent }) });
mark.position.set(-width / 2 + 0.7, height / 2 - 0.1, 0.5);
text.position.set(0, 0.25, 0.14);
who.position.set(0, -height / 2 + 0.65, 0.14);
const group = new THREE.Group();
group.add(card, mark, text, who);
scene.add(group);
return (t) => {
  const p = kit.prog(t, 0, 0.9);
  group.rotation.x = (1 - p) * -1.2 + Math.sin(t * 0.6) * 0.03;
  group.rotation.y = Math.sin(t * 0.5) * 0.08;
  group.position.y = (1 - p) * -3;
  group.scale.setScalar(0.7 + 0.3 * p);
  text.material.opacity = kit.prog(t, 0.4, 0.8);
  who.material.opacity = kit.prog(t, 1.1, 0.6);
};`;

const gift = String.raw`const P = params({
  box: { value: '#e11d48', label: 'Doboz színe' },
  ribbon: { value: '#ffcc66', label: 'Szalag színe' },
  message: { value: 'Ajándék!', label: 'Felirat' },
  open: { value: 1.4, label: 'Nyitás ideje (mp)', min: 0.5, max: 6, step: 0.1 },
});
const paint = kit.material('carPaint', { color: P.box });
const band = kit.material('gold', { color: P.ribbon });
const base = new THREE.Group();
base.add(kit.roundedBox(2.8, 2.2, 2.8, 0.1, paint), kit.roundedBox(0.4, 2.24, 2.84, 0.04, band), kit.roundedBox(2.84, 2.24, 0.4, 0.04, band));
base.position.y = -1.6;
const lid = new THREE.Group();
lid.add(kit.roundedBox(3.1, 0.55, 3.1, 0.1, paint), kit.roundedBox(0.42, 0.59, 3.14, 0.04, band), kit.roundedBox(3.14, 0.59, 0.42, 0.04, band));
for (const side of [-1, 1]) {
  const loop = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.13, 20, 48), band);
  loop.position.set(side * 0.4, 0.6, 0);
  loop.rotation.set(0, 0, side * 0.7);
  lid.add(loop);
}
const message = kit.text3d(P.message, { size: 1.1, material: 'gold', maxWidth: frame.width * 0.8 });
const holder = new THREE.Group();
holder.add(message);
scene.add(base, lid, holder);
camera.position.y = 3.2;
camera.lookAt(0, -0.4, 0);
kit.contactShadow({ y: -2.74, size: 9, height: 2.4 });
return (t) => {
  const drop = kit.prog(t, 0, 0.9, 'outBounce');
  const p = kit.prog(t, P.open, 0.9, 'outBack');
  base.position.y = -1.6 + (1 - drop) * 7;
  lid.position.set(-p * 4.4, -0.27 + (1 - drop) * 7 + p * 0.7, -p * 0.5);
  lid.rotation.z = p * 0.75;
  base.rotation.y = lid.rotation.y = 0.55 + Math.sin(t * 0.6) * 0.15;
  const up = kit.prog(t, P.open + 0.15, 1, 'outBack');
  holder.position.y = -1.4 + up * 3;
  holder.scale.setScalar(Math.max(0.001, up));
  holder.visible = up > 0;
  holder.rotation.y = Math.sin(t * 1.2) * 0.22;
};`;

const orbit = String.raw`const P = params({
  color: { value: '#a78bfa', label: 'Mag színe' },
  rings: { value: 3, label: 'Gyűrűk száma', min: 1, max: 6, step: 1 },
  glow: { value: 0.55, label: 'Ragyogás', min: 0, max: 2, step: 0.05 },
});
stage({ bloom: P.glow, environment: 'cool' });
const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.25, 1), kit.material('iridescent', { flatShading: true }));
const heart = new THREE.Mesh(new THREE.SphereGeometry(0.55, 32, 24), kit.material('neon', { color: P.color }));
scene.add(core, heart);
const rings = Array.from({ length: P.rings }, (_, i) => {
  const ring = new THREE.Group();
  ring.add(new THREE.Mesh(new THREE.TorusGeometry(2.1 + i * 0.55, 0.025, 12, 160), kit.material('chrome')));
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.16, 24, 18), kit.material('neon', { color: P.color }));
  ring.add(ball);
  ring.userData.ball = ball;
  scene.add(ring);
  return ring;
});
return (t) => {
  core.rotation.set(t * 0.4, t * 0.55, 0);
  core.scale.setScalar(Math.max(0.001, kit.spring(t, 0)));
  heart.scale.setScalar((1 + Math.sin(t * 3) * 0.06) * kit.prog(t, 0.2, 0.6));
  rings.forEach((ring, i) => {
    const radius = 2.1 + i * 0.55;
    ring.rotation.set(1.1 + i * 0.75 + Math.sin(t * 0.4 + i) * 0.2, t * 0.25 * (i % 2 ? -1 : 1), i);
    ring.scale.setScalar(Math.max(0.001, kit.prog(t, 0.25 + i * 0.15, 1)));
    const angle = t * (1.6 - i * 0.18) + i * 2;
    ring.userData.ball.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, 0);
  });
};`;

const horizon = String.raw`const P = params({
  color: { value: '#d946ef', label: 'Rács színe' },
  speed: { value: 1.6, label: 'Sebesség', min: 0, max: 6, step: 0.1 },
  glow: { value: 0.7, label: 'Ragyogás', min: 0, max: 2, step: 0.05 },
});
stage({ bloom: P.glow });
const surface = new THREE.MeshBasicMaterial({ color: new THREE.Color(P.color).multiplyScalar(2), transparent: true });
const floor = new THREE.Group();
for (let i = -16; i <= 16; i++) {
  const line = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.02, 40), surface);
  line.position.set(i * 1.4, 0, -16);
  floor.add(line);
}
const across = Array.from({ length: 26 }, () => {
  const line = new THREE.Mesh(new THREE.BoxGeometry(46, 0.02, 0.035), surface);
  floor.add(line);
  return line;
});
floor.position.y = -2.6;
scene.add(floor);
return (t) => {
  across.forEach((line, i) => { line.position.z = 4 - ((i * 1.4 - t * P.speed) % 36.4 + 36.4) % 36.4; });
  surface.opacity = kit.prog(t, 0, 0.9) * 0.9;
};`;

const sparkles = String.raw`const P = params({
  color: { value: '#fde68a', label: 'Szín' },
  count: { value: 120, label: 'Darabszám', min: 20, max: 500, step: 10 },
});
stage({ bloom: 0.6 });
const star = new THREE.OctahedronGeometry(0.09, 0);
star.scale(0.45, 1.6, 0.45);
const swarm = kit.swarm(P.count, star, new THREE.MeshBasicMaterial({ color: new THREE.Color(P.color).multiplyScalar(2.2) }), (dummy, i, t, r) => {
  const twinkle = Math.max(0, Math.sin(t * (1.5 + r[2] * 3) + r[3] * 6.28));
  dummy.position.set((r[0] - 0.5) * frame.width, ((r[1] + t * 0.03 * (0.3 + r[2])) % 1 - 0.5) * frame.height, (r[3] - 0.5) * 3);
  dummy.scale.setScalar(Math.max(0.001, twinkle * (0.4 + r[2]) * kit.prog(t, r[3], 0.8)));
});
scene.add(swarm);
return (t) => swarm.update(t);`;

const block = (key, category, name, icon, code, duration = 5) => ({ key, category, name, icon, code, duration });

export const threeCategories = { text: 'Szöveg', product: 'Termék és reklám', visual: '3D látvány', data: 'Adat és folyamat' };

export const threeBlocks = [
  block('title', 'text', '3D cím', 'Type', title),
  block('words', 'text', 'Ütemes szavak', 'Baseline', words, 4),
  block('lowerThird', 'text', 'Névfelirat', 'PanelBottom', lowerThird, 5),
  block('bullets', 'text', 'Felsorolás', 'List', bullets, 6),
  block('product', 'product', 'Termék a dobogón', 'Package', product, 6),
  block('phone', 'product', 'Telefon képernyőképpel', 'Smartphone', phone, 6),
  block('carousel', 'product', 'Képkörhinta', 'GalleryHorizontalEnd', carousel, 8),
  block('badge', 'product', 'Akciós jelvény', 'BadgePercent', badge, 4),
  block('coin', 'product', 'Logóérme', 'CircleDollarSign', coin, 5),
  block('glass', 'visual', 'Lebegő üvegformák', 'Gem', glassShapes, 6),
  block('spheres', 'visual', 'Fémgömbök', 'Circle', spheres, 6),
  block('ribbons', 'visual', 'Fényszalagok', 'Spline', ribbons, 6),
  block('confetti', 'visual', 'Konfetti', 'PartyPopper', confetti, 4),
  block('bars', 'data', 'Oszlopdiagram', 'ChartColumn', bars, 6),
  block('donut', 'data', 'Fánkdiagram', 'ChartPie', donut, 6),
  block('counter', 'data', 'Számláló', 'Hash', counter, 4),
  block('steps', 'data', 'Folyamatlépések', 'Workflow', steps, 6),
];

export const emptyThreeBlock = block('empty', 'text', 'Üres blokk', 'Plus', empty, 4);

export const threeExtensions = [
  { ...block('quote', 'text', 'Idézetkártya', 'Quote', quote, 6), note: 'Ügyfélvélemény vagy idézet döntött kártyán' },
  { ...block('gift', 'product', 'Nyíló ajándékdoboz', 'Gift', gift, 5), note: 'Lepotyog, kinyílik, és előbukkan a felirat' },
  { ...block('orbit', 'visual', 'Keringő gyűrűk', 'Orbit', orbit, 6), note: 'Ragyogó mag körül keringő pályák' },
  { ...block('horizon', 'visual', 'Neonrács horizont', 'Grid3x3', horizon, 6), note: 'Futó rácspadló a felirat alá' },
  { ...block('sparkles', 'visual', 'Csillámlás', 'Sparkles', sparkles, 6), note: 'Finom felvillanó fénypontok díszítésnek' },
];
