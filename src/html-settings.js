export const htmlPorts = [
  { id: 'brand', label: 'Márkanév', hint: '2D szöveg / Three.js', types: ['text', 'threejs'] },
  { id: 'headline', label: 'Főcím', hint: '2D / 3D / Three.js', types: ['text', 'text3d', 'threejs'] },
  { id: 'subtitle', label: 'Alcím', hint: '2D / 3D / Three.js', types: ['text', 'text3d', 'threejs'] },
  { id: 'media', label: 'Kiemelt média', hint: 'Kép vagy kompozíció', types: ['background', 'aiImage', 'mediaMotion', 'layerEditor', 'layerEffect', 'audioVisual', 'threejs'] },
  { id: 'extra', label: 'Extra réteg', hint: '2D / 3D / Three.js', types: ['text', 'text3d', 'threejs'] },
  { id: 'background', label: 'Háttér', hint: 'Háttér, AI-kép, Three.js', types: ['background', 'aiImage', 'threejs'] },
];

export const htmlTemplates = {
  cinema: 'Mozivászon', 'cinema-full': 'Mozivászon 2', 'cinema-hero': 'Mozivászon 3',
  split: 'Osztott nézet', paper: 'Magazin', frame: 'Galéria', solo: 'Csak a média',
};

export const defaultHtml = {
  template: 'cinema', brand: 'Aperture', title: 'Light in motion', tagline: 'Visual stories, frame by frame.',
  action: '', url: '', about: '', body: '', accent: '#a8efda', shade: 25, loop: true, showPlayer: true, logo: null,
  logoUrl: 'https://github.com/TTomas65/VideoNodes-Studio', contentTone: 'dark', showDefaultBackground: true,
};

export const htmlLimits = { brand: 60, title: 160, tagline: 300, action: 55, url: 1000, logoUrl: 1000, about: 120, body: 3000 };

export function readHtml(data) {
  const page = { ...defaultHtml };
  for (const [key, limit] of Object.entries(htmlLimits)) {
    if (typeof data[key] === 'string') page[key] = data[key].slice(0, limit);
  }
  if (typeof data.template === 'string' && Object.hasOwn(htmlTemplates, data.template)) page.template = data.template;
  if (typeof data.accent === 'string' && /^#[0-9a-f]{6}$/i.test(data.accent)) page.accent = data.accent;
  if (Number.isFinite(data.shade)) page.shade = Math.min(95, Math.max(0, data.shade));
  page.loop = data.loop !== false;
  page.showPlayer = data.showPlayer !== false;
  page.showDefaultBackground = data.showDefaultBackground !== false;
  page.contentTone = data.contentTone === 'light' ? 'light' : 'dark';
  const { src, name } = data.logo ?? {};
  if (typeof src === 'string' && /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(src)) {
    page.logo = { src, name: typeof name === 'string' ? name.slice(0, 120) : 'logo.png' };
  }
  return page;
}

export function actionLink(value, { allowMail = true } = {}) {
  if (!value.trim()) return '';
  try {
    const link = new URL(value.trim());
    if (link.protocol === 'https:' || link.protocol === 'http:' || (allowMail && link.protocol === 'mailto:')) return link.href;
  } catch { /* The editor reports invalid links before exporting. */ }
  return null;
}
