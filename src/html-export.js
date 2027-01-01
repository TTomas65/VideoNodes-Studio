import playerUrl from 'virtual:html-player';
import threeWorkerUrl from 'virtual:html-three-worker';
import css from './html-page.css?raw';
import githubIcon from './html-github.svg?raw';
import { localizedError, t, locale } from './i18n';
import { backgroundFromSource, editorComposition, isCompositionCard, linkedBackground, sourceSettings, upstream } from './project';
import { isSpatialText } from './spatial-text';
import { usableBackground } from './background';
import { makeLayerComposition } from './layer-composition';
import { makeTimeline } from './timeline';
import { encodeAnalysis, loadVisualAnalysis } from './audio-visual-analysis';
import { collectLayerAssets } from './project-layer-assets';
import { dataUrl } from './project-archive';
import { fontSource, googleFontFaces } from './caption-fonts';
import { actionLink, readHtml } from './html-settings';
import { loadThree } from './three-runtime';
import { usedThreeFonts, usedThreeImages } from './three-settings';

function visibleBackground(bg) {
  if (!usableBackground(bg)) return undefined;
  const { image, underlay, ...style } = bg;
  if (bg.mode !== 'image') return style;
  return { ...style, image: image && { src: image.src }, underlay: visibleBackground(underlay) };
}

// What an AI Three.js layer needs to be drawn again: the visible blocks with their code, the
// pictures and fonts they use, and the look of the wired backgrounds.
function threePageData(data) {
  const blocks = data.blocks.filter(block => !block.hidden)
    .map(({ background, ...block }) => block.port ? { ...block, background: visibleBackground(background) } : block);
  return { ports: data.ports, tracks: data.tracks, duration: data.duration, blocks,
    images: usedThreeImages(blocks, data.images), fonts: usedThreeFonts(blocks, data.fonts) };
}

const allClips = layers => layers.flatMap(clip => [clip, ...(clip.composition ? allClips(clip.composition.layers) : [])]);

// Keep only the visible layers. Never serialize the whole graph, AI prompts,
// disconnected clips, audio tracks or keys from the editor's browser store.
export function pageSources(id, nodes, edges) {
  const input = port => upstream(id, nodes, edges, port);
  const title = input('headline'), subtitle = input('subtitle'), media = input('media'), extra = input('extra');
  const brandSource = input('brand'), backdropSource = input('background');
  const brand = brandSource?.data.text?.trim().replace(/\s+/g, ' ');
  const wired = visibleBackground(linkedBackground(id, nodes, edges));
  // Without its own background the page takes that of a title, unless an animation fills its place.
  const background = wired ?? (backdropSource?.type === 'threejs' ? undefined
    : visibleBackground(linkedBackground(title?.id, nodes, edges))
      ?? visibleBackground(linkedBackground(subtitle?.id, nodes, edges)));
  const tracks = {}, clips = [], captions = [], visuals = [];
  // The sounds of AI Three.js cards, once each, however many places a card fills.
  const soundtracks = new Map();
  function pack({ duration, motion, layerEffect, layers }) {
    const visible = layers.filter(clip => !clip.disabled && clip.kind !== 'audio');
    return { duration, motion, layerEffect, layers: visible.map(({ edit, data, background, composition, ...clip }) => {
      if (clip.file) clips.push(clip);
      if (clip.kind === 'manim') throw localizedError('Az AI ManimGX réteg még nem menthető önálló HTML oldalba.');
      if (clip.kind === 'threejs') clip.data = threePageData(data);
      if (composition) clip.composition = pack(composition);
      if (background) clip.background = visibleBackground(background);
      if (['text', 'text3d', 'ribbonText', 'transition'].includes(clip.kind)) clip.data = data;
      // Only the visual settings travel with the page; the spectrum replaces the audio file.
      if (clip.kind === 'audioVisual') {
        // A mix of a sound effects card has no data of its own: it is made when it is read.
        clip.data = { effect: data.effect, tuning: data.tuning, duration: data.duration,
          file: { id: data.file.id, src: data.file.src, ...(data.file.load && { load: data.file.load }) } };
        visuals.push(clip);
      }
      if (['text', 'text3d'].includes(clip.kind)) captions.push(clip);
      return clip;
    }) };
  }
  // The brand name and the background are tracks of their own only when an AI Three.js card fills them.
  const animated = source => source?.type === 'threejs' ? source : undefined;
  for (const [port, node] of Object.entries({ headline: title, subtitle, media, extra,
    brand: animated(brandSource), backdrop: animated(backdropSource) })) {
    if (!node) continue;
    const composition = isCompositionCard(node.type) ? editorComposition(node, nodes, edges)
      : makeLayerComposition({}, [{ port, id: node.id, kind: port === 'media' ? 'background' : node.type,
        data: sourceSettings(node, nodes, edges), background: backgroundFromSource(node, nodes, edges) }]);
    if (!composition.duration) continue;
    const heard = makeTimeline([{ composition }], { fps: 30 }).audio.filter(clip => clip.card);
    const track = pack(composition);
    if (!track.layers.some(clip => clip.kind !== 'transition' && (clip.kind !== 'background' || clip.background))) continue;
    tracks[port] = track;
    if (heard.length) {
      const key = JSON.stringify([composition.duration, heard.map(({ data, start, offset, duration, gain, fadeIn, fadeOut }) =>
        [data.file.id, start, offset, duration, gain, fadeIn, fadeOut])]);
      soundtracks.set(key, { key, clips: heard, duration: composition.duration });
    }
  }
  return { background, ownBackground: Boolean(wired), tracks, clips, captions, brand, visuals, soundtracks: [...soundtracks.values()] };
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

async function playerSource(address = playerUrl) {
  const response = await fetch(address);
  const code = await response.text();
  if (!response.ok || code.trimStart().startsWith('<')) throw new Error(t('A HTML-lejátszó nem tölthető be.'));
  return code.replace(/<\/script/gi, '<\\/script');
}

// The mixed sound of a card, kept while it stays the same: the preview is prepared again and again.
const mixed = new Map();
async function mixSound({ key, clips, duration }) {
  let found = mixed.get(key);
  if (!found) {
    const { encodeCardSoundtrack } = await import('./render');
    found = encodeCardSoundtrack(clips, duration);
    mixed.set(key, found);
    found.catch(() => mixed.delete(key));
    if (mixed.size > 8) mixed.delete(mixed.keys().next().value);
  }
  return found;
}

export async function preparePage(sources) {
  const { clips, captions, background, ownBackground, tracks, brand, visuals = [], soundtracks = [] } = sources;
  const warnings = new Set();
  const threes = Object.values(tracks).flatMap(track => allClips(track.layers)).filter(clip => clip.kind === 'threejs');
  if (threes.length) {
    // A broken block is reported here, by name, and not by the finished page.
    await Promise.all(threes.map(({ data }) => loadThree(data, 640, 360)));
    warnings.add(t('Az AI Three.js rétegeket a weboldal élőben rajzolja: gyengébb eszközön akadozhatnak. A blokkok kódja a fájlban marad.'));
  }
  if (clips.some(clip => clip.kind === 'video' || clip.mask)) {
    warnings.add(t('A HTML tartalmazza a teljes eredeti médiafájlt, a kivágott vagy maszkolt részekkel együtt.'));
  }
  const [assets, fonts, player, threeWorker] = await Promise.all([
    collectLayerAssets({ nodes: [{ type: 'layerEditor', data: { clips } }] }),
    webFonts(captions, warnings), background || Object.keys(tracks).length ? playerSource() : '',
    threes.length ? playerSource(threeWorkerUrl) : '',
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
  const sounds = [];
  // One after the other: each mix starts an FFmpeg of its own.
  for (const soundtrack of soundtracks) sounds.push({ asset: await add(await mixSound(soundtrack)), duration: soundtrack.duration });
  if (sounds.length) warnings.add(t('A hang a weboldalon az első kattintás után szólal meg: a böngészők magától nem indítják el.'));
  const files = [], masks = [];
  for (const [id, file] of assets?.files ?? []) files.push([id, await add(file)]);
  for (const [id, { blocks, ...mask }] of assets?.cutouts ?? []) {
    const indices = [];
    for (const block of blocks) indices.push(await add(block));
    masks.push([id, { ...mask, blocks: indices }]);
  }
  return { brand, ownBackground, scene: { background, tracks, assets: types, fonts, files, masks,
    ...(sounds.length && { sounds }) }, warnings: [...warnings],
    binary: new Blob(parts), player: new Blob([player]), threeWorker: new Blob([threeWorker]) };
}

const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const canvas = (id, className) => `<canvas id="${id}" aria-hidden="true"${className
  ? ` class="${className}"` : ' width="1600" height="900"'}></canvas>`;

// A track that only AI Three.js draws is painted at the shape of the place it fills.
const animation = track => Boolean(track?.layers.some(clip => clip.kind === 'threejs')
  && track.layers.every(clip => clip.kind === 'threejs' || clip.kind === 'transition'));
const picture = (id, track, className = '') => animation(track)
  ? canvas(id, [className, 'three-canvas'].filter(Boolean).join(' ')) : canvas(id, className);

function heading(tag, id, value, track, is3D) {
  if (!track) return `<${tag}>${value}</${tag}>`;
  const attributes = is3D ? `class="animated text3d-anchor" data-text-anchor="${id}"`
    : animation(track) ? 'class="animated three-slot"' : 'class="animated"';
  return `<${tag} ${attributes}><span>${value}</span>${is3D ? '' : picture(id, track)}</${tag}>`;
}

function documentStart(page, title, description, body, threeWorker) {
  // The blocks of AI Three.js are code that the page's own worker runs.
  const scripts = threeWorker ? "'unsafe-inline' 'unsafe-eval'" : "'unsafe-inline'";
  return `<!doctype html>
<html lang="${locale().split('-')[0]}"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${scripts}; style-src 'unsafe-inline'; connect-src data: blob:; img-src data: blob:; font-src data: blob:; media-src data: blob:; worker-src blob:">
<title>${title}</title>
<meta name="description" content="${description}">
<style>${css}</style></head>
${body}`;
}

export function htmlDocument(bundle, data) {
  const page = readHtml(data);
  const { scene, binary, player, threeWorker } = bundle;
  const { headline, subtitle, media, extra, brand: brandTrack, backdrop } = scene.tracks;
  const headline3D = isSpatialText(headline?.layers[0].kind);
  const subtitle3D = isSpatialText(subtitle?.layers[0].kind);
  const fixedMedia = page.template === 'cinema-full';
  const mediaBackdrop = fixedMedia || page.template === 'cinema-hero';
  const brand = escape(bundle.brand ?? page.brand);
  const mark = page.logo ? `<img class="brand-logo" src="${page.logo.src}" alt="">` : githubIcon;
  const logoUrl = actionLink(page.logoUrl, { allowMail: false });
  const logoLabel = escape(t('Logó hivatkozásának megnyitása új lapon'));
  const logo = logoUrl ? `<a class="brand-link" href="${escape(logoUrl)}" target="_blank" rel="noopener noreferrer" aria-label="${logoLabel}">${mark}</a>` : mark;
  const baseArt = (scene.background ? canvas('background') : page.showDefaultBackground ? '<i></i>' : '')
    + (backdrop ? picture('backdrop', backdrop) : '');
  const artContent = baseArt + (mediaBackdrop && media ? picture('media', media) : '');
  const art = artContent ? `<div class="art${baseArt ? '' : ' art-media-only'}">${artContent}</div>` : '';
  const extraText = extra?.layers[0].data.text;
  const overlay = extra ? (extraText ? `<span class="extra-layer-text">${escape(extraText)}</span>` : '')
    + picture('extra', extra, 'extra-layer') : '';
  const title = escape(headline?.layers[0].data.text ?? page.title);
  const caption = escape(subtitle?.layers[0].data.text ?? page.tagline);
  const about = Boolean(page.about || page.body);
  const link = actionLink(page.url);
  const action = link && page.action ? `<a class="action" href="${escape(link)}" rel="noopener noreferrer">${escape(page.action)} <span>↗</span></a>` : '';
  // The featured media alone: no texts, no logo, no links and nothing built in; the user's own
  // background still lies behind it.
  const solo = page.template === 'solo';
  const soloBody = solo ? `<body class="solo"><main class="solo-stage">
${scene.background && bundle.ownBackground ? canvas('background') : ''}${backdrop ? picture('backdrop', backdrop) : ''}
${media ? picture('media', media) : ''}
<small id="problem" role="alert"></small></main>` : '';
  const content = solo ? documentStart(page, [title, brand].filter(Boolean).join(' — '), caption, soloBody, threeWorker?.size)
    : documentStart(page, [title, brand].filter(Boolean).join(' — '), caption,
      `<body class="${page.template}${media ? ' featured' : ''}" data-content-tone="${page.contentTone}" style="--accent:${page.accent};--shade:${page.shade / 100}">
${fixedMedia ? art : ''}
<main>${overlay ? '<div class="page-hero">' : ''}<header id="top">
${fixedMedia ? '' : art}
${[headline3D && canvas('headline', 'hero-text3d'), subtitle3D && canvas('subtitle', 'hero-text3d')].filter(Boolean).join('')}
<nav><strong>${logo}${brandTrack ? `<span class="brand-three"><span class="extra-layer-text">${brand}</span>${picture('brand', brandTrack)}</span>`
    : `<span class="brand-name">${brand}</span>`}</strong>${about ? `<a href="#about">${escape(page.about || t('Részletek'))} ↓</a>` : ''}</nav>
<div class="stage">
  <div class="copy">
    ${heading('h1', 'headline', title, headline, headline3D)}
    ${caption || animation(subtitle) ? heading('p', 'subtitle', caption, subtitle, subtitle3D) : ''}
    ${action}
  </div>
  ${media && !mediaBackdrop ? `<figure>${picture('media', media)}</figure>` : ''}
</div>
<div class="base">${about ? `<a href="#about" aria-label="${t('Részletek')}">↓</a>` : ''}
${player.size && scene.sounds ? `<button type="button" id="sound" aria-pressed="false" aria-label="${t('Hang bekapcsolása')}" title="${t('Hang bekapcsolása')}"></button>` : ''}
${player.size && page.showPlayer ? `<button disabled id="transport" aria-label="${t('Lejátszás')}"><span></span></button>` : ''}</div>
<small id="problem" role="alert"></small>
</header>
${overlay ? overlay + '</div>' : ''}
${about ? `<section id="about"><h2>${escape(page.about)}</h2><p>${escape(page.body)}</p></section>
<footer>${brand}<a href="#top" aria-label="${t('Vissza az oldal tetejére')}">↑</a></footer>` : ''}</main>`, threeWorker?.size);
  const json = JSON.stringify({ ...scene, loop: page.loop, play: t('Lejátszás'), pause: t('Szünet'), replay: t('Újrajátszás'),
    soundOn: t('Hang bekapcsolása'), soundOff: t('Hang kikapcsolása') }).replaceAll('<', '\\u003c');
  const worker = threeWorker?.size ? ['<script id="three-worker" type="text/plain">', threeWorker, '\n</script>'] : [];
  return new Blob([content, binary, ...worker, ...(player.size ? ['<script id="scene-data" type="application/json">', json, '</script><script>', player, '\n</script>'] : []),
    '</body></html>'], { type: 'text/html;charset=utf-8' });
}
