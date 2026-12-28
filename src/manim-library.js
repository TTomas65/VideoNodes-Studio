// The user's own AI ManimGX timelines and blocks, kept like the app's other saves: as files in
// the chosen folder, or downloaded and remembered by the browser.
import { importLibraryFiles, listLibraryFiles, makeLibraryDocument, requestSaveFolder, saveLibraryDocument } from './save-library';
import { usedManimFonts } from './manim-fonts';
import { usedManimImages } from './manim-images';
import { readManim, readManimBlock } from './manim-settings';

// 'manim' is what the card template gallery of the first version saved.
export const manimLibraryKinds = ['manim-timeline', 'manim-block', 'manim'];
const legacyKey = 'videonodes-manim-library';

const codeBlocks = (data) => data.blocks.filter((block) => !block.port);

/** The uploaded files the blocks use, to be saved with them. */
function usedAssets(blocks, { fonts, images }) {
  const used = { fonts: usedManimFonts(blocks, fonts), images: usedManimImages(blocks, images) };
  return { ...(used.fonts.length && { fonts: used.fonts }), ...(used.images.length && { images: used.images }) };
}

/** A timeline without the wired inputs: those belong to the cards of one project. */
export function manimTimelineSettings(data) {
  const { tracks, blocks, fonts, images } = readManim(data);
  const own = codeBlocks({ blocks });
  return { tracks, blocks: own, ...usedAssets(own, { fonts, images }) };
}

/** What a timeline holds, leaving out the ids, which change every time it is loaded. */
export const manimTimelineContent = (data) => {
  const { blocks, fonts = [], images = [] } = manimTimelineSettings(data);
  // Pictures are named after their content, so the code already tells them apart.
  return JSON.stringify([blocks.map(({ id, ...block }) => block), fonts.map(({ id }) => id), images.map(({ id }) => id)]);
};

/** Whether a timeline with this content is among the user's saves. */
export async function isSavedManimTimeline(data) {
  const content = manimTimelineContent(data);
  const entries = await listLibraryFiles(manimLibraryKinds.filter((kind) => kind !== 'manim-block'));
  return entries.some((entry) => manimTimelineContent(entry.data.settings) === content);
}

export async function saveManimTimeline(title, data) {
  const folder = await requestSaveFolder();
  return saveLibraryDocument(makeLibraryDocument('manim-timeline', title.trim(), { settings: manimTimelineSettings(data) }), folder);
}

export async function saveManimBlock(title, block, assets) {
  const folder = await requestSaveFolder();
  const own = readManimBlock({ ...block, name: title.trim(), start: 0, track: 0 });
  const settings = { ...own, ...usedAssets([own], assets) };
  return saveLibraryDocument(makeLibraryDocument('manim-block', title.trim(), { settings }), folder);
}

/** Moves what the first version kept in localStorage into the common library. */
export async function migrateManimLibrary() {
  let entries;
  try { entries = JSON.parse(localStorage.getItem(legacyKey)); } catch { return; }
  if (!Array.isArray(entries)) return;
  const files = entries.filter((entry) => entry?.name && entry.data).map((entry) => {
    const kind = entry.kind === 'block' ? 'manim-block' : 'manim-timeline';
    const settings = entry.kind === 'block' ? readManimBlock(entry.data) : manimTimelineSettings(entry.data);
    return new File([JSON.stringify(makeLibraryDocument(kind, entry.name, { settings }))], `${kind}.json`);
  });
  try {
    await importLibraryFiles(files);
    localStorage.removeItem(legacyKey);
  } catch {
    // The old entries stay where they are and are tried again next time.
  }
}
