import playerUrl from 'virtual:html-player';
import css from './html-page.css?raw';
import githubIcon from './html-github.svg?raw';
import { localizedError, t, locale } from './i18n';
import { backgroundFromSource, editorComposition, isCompositionCard, linkedBackground, sourceSettings, upstream } from './project';
import { isSpatialText } from './spatial-text';
import { usableBackground } from './background';
import { makeLayerComposition } from './layer-composition';
import { encodeAnalysis, loadVisualAnalysis } from './audio-visual-analysis';
import { collectLayerAssets } from './project-layer-assets';
import { dataUrl } from './project-archive';
import { fontSource, googleFontFaces } from './caption-fonts';
import { actionLink, readHtml } from './html-settings';

function visibleBackground(bg) {
  if (!usableBackground(bg)) return undefined;
  const { image, underlay, ...style } = bg;
  if (bg.mode !== 'image') return style;
  return { ...style, image: image && { src: image.src }, underlay: visibleBackground(underlay) };
}

// Keep only the visible layers. Never serialize the whole graph, AI prompts,
// disconnected clips, audio tracks or keys from the editor's browser store.
export function pageSources(id, nodes, edges) {
  const input = port => upstream(id, nodes, edges, port);
  const title = input('headline'), subtitle = input('subtitle'), media = input('media'), extra = input('extra');
  const brand = input('brand')?.data.text?.trim().replace(/\s+/g, ' ');
  const background = visibleBackground(linkedBackground(id, nodes, edges))
    ?? visibleBackground(linkedBackground(title?.id, nodes, edges))
    ?? visibleBackground(linkedBackground(subtitle?.id, nodes, edges));
  const tracks = {}, clips = [], captions = [], visuals = [];
  function pack({ duration, motion, layerEffect, layers }) {
    const visible = layers.filter(clip => !clip.disabled && clip.kind !== 'audio');
    return { duration, motion, layerEffect, layers: visible.map(({ edit, data, background, composition, ...clip }) => {
      if (clip.file) clips.push(clip);
      if (clip.kind === 'manim') throw localizedError('Az AI ManimGX réteg még nem menthető önálló HTML oldalba.');
      if (composition) clip.composition = pack(composition);
      if (background) clip.background = visibleBackground(background);
      if (['text', 'text3d', 'ribbonText', 'transition'].includes(clip.kind)) clip.data = data;
      // Only the visual settings travel with the page; the spectrum replaces the audio file.
      if (clip.kind === 'audioVisual') {
        clip.data = { effect: data.effect, tuning: data.tuning, duration: data.duration, file: { id: data.file.id, src: data.file.src } };
        visuals.push(clip);
      }
      if (['text', 'text3d'].includes(clip.kind)) captions.push(clip);
      return clip;
    }) };
  }
  for (const [port, node] of Object.entries({ headline: title, subtitle, media, extra })) {
    if (!node) continue;
    const composition = isCompositionCard(node.type) ? editorComposition(node, nodes, edges)
      : makeLayerComposition({}, [{ port, id: node.id, kind: port === 'media' ? 'background' : node.type,
        data: sourceSettings(node, nodes, edges), background: backgroundFromSource(node, nodes, edges) }]);
    if (!composition.duration) continue;
    const track = pack(composition);
    if (track.layers.some(clip => clip.kind !== 'transition' && (clip.kind !== 'background' || clip.background))) tracks[port] = track;
  }
  return { background, tracks, clips, captions, brand, visuals };
}

async function webFonts(captions, warnings) {
  const names = new Set();
  for (const { data, kind } of captions) {
    for (const { font = data.font, weight = data.weight } of [data, ...(data.runs ?? [])]) {
      if (!font || font === 'Inter' || data.fontFiles?.[font] || (font === data.font && data.fontFile)) continue;
      if (kind === 'text3d' && font === 'Poppins' && weight === 750) continue;
      if (fontSource(font) === 'local') warnings.add(t('A helyi betűtípus más gépen eltérhet.'));
      else names.add(font);
    }
  }
  const embedded = {};
  await Promise.all([...names].map(async name => {
    try {
      const faces = await googleFontFaces(name);
      const urls = new Map();
      for (const { source } of faces) {
        if (!urls.has(source)) urls.set(source, fetch(source, { signal: AbortSignal.timeout(10000) }).then(response => {
          if (!response.ok) throw new Error();
          return response.blob().then(dataUrl);
        }));
      }
      embedded[name] = await Promise.all(faces.map(async face => ({ ...face, source: await urls.get(face.source) })));
    } catch { warnings.add(t('Helyettesítő betűtípus') + ' · ' + name); }
  }));
  return embedded;
}

async function playerSource() {
  const response = await fetch(playerUrl);
  const code = await response.text();
  if (!response.ok || code.trimStart().startsWith('<')) throw new Error(t('A HTML-lejátszó nem tölthető be.'));
  return code.replace(/<\/script/gi, '<\\/script');
}

export async function preparePage(sources) {
  const { clips, captions, background, tracks, brand, visuals = [] } = sources;
  const warnings = new Set();
  if (clips.some(clip => clip.kind === 'video' || clip.mask)) {
    warnings.add(t('A HTML tartalmazza a teljes eredeti médiafájlt, a kivágott vagy maszkolt részekkel együtt.'));
  }
  const [assets, fonts, player] = await Promise.all([
    collectLayerAssets({ nodes: [{ type: 'layerEditor', data: { clips } }] }),
    webFonts(captions, warnings), background || Object.keys(tracks).length ? playerSource() : '',
  ]);
  for (const clip of visuals) {
    const { file, ...data } = clip.data;
    if (!file) continue;
    clip.data = { ...data, file: { id: file.id }, analysis: encodeAnalysis(await loadVisualAnalysis(clip.data)) };
  }
  const parts = [], types = [];
  async function add(blob) {
    const index = types.push(blob.type) - 1;
    // Keep large video payloads out of JSON and below single-string limits.
    for (let offset = 0; offset < blob.size; offset += 3 * 1024 * 1024) {
      const encoded = await dataUrl(blob.slice(offset, offset + 3 * 1024 * 1024));
      parts.push(`<script type="application/octet-stream" data-part="${index}">`, encoded.slice(encoded.indexOf(',') + 1), '</script>');
    }
    return index;
  }
  const files = [], masks = [];
  for (const [id, file] of assets?.files ?? []) files.push([id, await add(file)]);
  for (const [id, { blocks, ...mask }] of assets?.cutouts ?? []) {
    const indices = [];
    for (const block of blocks) indices.push(await add(block));
    masks.push([id, { ...mask, blocks: indices }]);
  }
  return { brand, scene: { background, tracks, assets: types, fonts, files, masks }, warnings: [...warnings],
    binary: new Blob(parts), player: new Blob([player]) };
}

const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const canvas = (id, className) => `<canvas id="${id}" aria-hidden="true"${className
  ? ` class="${className}"` : ' width="1600" height="900"'}></canvas>`;

function heading(tag, id, value, track, is3D) {
  if (!track) return `<${tag}>${value}</${tag}>`;
  const attributes = is3D ? `class="animated text3d-anchor" data-text-anchor="${id}"` : 'class="animated"';
  return `<${tag} ${attributes}><span>${value}</span>${is3D ? '' : canvas(id)}</${tag}>`;
}

export function htmlDocument(bundle, data) {
  const page = readHtml(data);
  const { scene, binary, player } = bundle;
  const { headline, subtitle, media, extra } = scene.tracks;
  const headline3D = isSpatialText(headline?.layers[0].kind);
  const subtitle3D = isSpatialText(subtitle?.layers[0].kind);
  const fixedMedia = page.template === 'cinema-full';
  const mediaBackdrop = fixedMedia || page.template === 'cinema-hero';
  const brand = escape(bundle.brand ?? page.brand);
  const mark = page.logo ? `<img class="brand-logo" src="${page.logo.src}" alt="">` : githubIcon;
  const logoUrl = actionLink(page.logoUrl, { allowMail: false });
  const logoLabel = escape(t('Logó hivatkozásának megnyitása új lapon'));
  const logo = logoUrl ? `<a class="brand-link" href="${escape(logoUrl)}" target="_blank" rel="noopener noreferrer" aria-label="${logoLabel}">${mark}</a>` : mark;
  const baseArt = scene.background ? canvas('background') : page.showDefaultBackground ? '<i></i>' : '';
  const artContent = baseArt + (mediaBackdrop && media ? canvas('media') : '');
  const art = artContent ? `<div class="art${baseArt ? '' : ' art-media-only'}">${artContent}</div>` : '';
  const overlay = extra
    ? `<span class="extra-layer-text">${escape(extra.layers[0].data.text)}</span>${canvas('extra', 'extra-layer')}` : '';
  const title = escape(headline?.layers[0].data.text ?? page.title);
  const caption = escape(subtitle?.layers[0].data.text ?? page.tagline);
  const about = Boolean(page.about || page.body);
  const link = actionLink(page.url);
  const action = link && page.action ? `<a class="action" href="${escape(link)}" rel="noopener noreferrer">${escape(page.action)} <span>↗</span></a>` : '';
  const content = `<!doctype html>
<html lang="${locale().split('-')[0]}"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src data: blob:; img-src data: blob:; font-src data: blob:; media-src data: blob:; worker-src blob:">
<title>${[title, brand].filter(Boolean).join(' — ')}</title>
<meta name="description" content="${caption}">
<style>${css}</style></head>
<body class="${page.template}${media ? ' featured' : ''}" data-content-tone="${page.contentTone}" style="--accent:${page.accent};--shade:${page.shade / 100}">
${fixedMedia ? art : ''}
<main>${overlay ? '<div class="page-hero">' : ''}<header id="top">
${fixedMedia ? '' : art}
${[headline3D && canvas('headline', 'hero-text3d'), subtitle3D && canvas('subtitle', 'hero-text3d')].filter(Boolean).join('')}
<nav><strong>${logo}<span class="brand-name">${brand}</span></strong>${about ? `<a href="#about">${escape(page.about || t('Részletek'))} ↓</a>` : ''}</nav>
<div class="stage">
  <div class="copy">
    ${heading('h1', 'headline', title, headline, headline3D)}
    ${caption ? heading('p', 'subtitle', caption, subtitle, subtitle3D) : ''}
    ${action}
  </div>
  ${media && !mediaBackdrop ? `<figure>${canvas('media')}</figure>` : ''}
</div>
<div class="base">${about ? `<a href="#about" aria-label="${t('Részletek')}">↓</a>` : ''}
${player.size && page.showPlayer ? `<button disabled id="transport" aria-label="${t('Lejátszás')}"><span></span></button>` : ''}</div>
<small id="problem" role="alert"></small>
</header>
${overlay ? overlay + '</div>' : ''}
${about ? `<section id="about"><h2>${escape(page.about)}</h2><p>${escape(page.body)}</p></section>
<footer>${brand}<a href="#top" aria-label="${t('Vissza az oldal tetejére')}">↑</a></footer>` : ''}</main>`;
  const json = JSON.stringify({ ...scene, loop: page.loop, play: t('Lejátszás'), pause: t('Szünet'), replay: t('Újrajátszás') }).replaceAll('<', '\\u003c');
  return new Blob([content, binary, ...(player.size ? ['<script id="scene-data" type="application/json">', json, '</script><script>', player, '\n</script>'] : []),
    '</body></html>'], { type: 'text/html;charset=utf-8' });
}
