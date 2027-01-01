// The user's own AI Three.js timelines and blocks, kept like the app's other saves: as files in
// the chosen folder, or downloaded and remembered by the browser.
import { listLibraryFiles, makeLibraryDocument, requestSaveFolder, saveLibraryDocument } from './save-library';
import { readThree, readThreeBlock, usedThreeFonts, usedThreeImages } from './three-settings';

export const threeLibraryKinds = ['three-timeline', 'three-block'];

const codeBlocks = (data) => data.blocks.filter((block) => !block.port);

/** The uploaded files the blocks use, to be saved with them. */
function usedAssets(blocks, { fonts, images }) {
  const used = { fonts: usedThreeFonts(blocks, fonts), images: usedThreeImages(blocks, images) };
  return { ...(used.fonts.length && { fonts: used.fonts }), ...(used.images.length && { images: used.images }) };
}

/** A timeline without the wired inputs: those belong to the cards of one project. */
export function threeTimelineSettings(data) {
  const { tracks, blocks, soundTracks, sounds = [], fonts, images } = readThree(data);
  const own = codeBlocks({ blocks });
  const heard = sounds.filter((sound) => !sound.port);
  return { tracks, blocks: own, ...(heard.length && { soundTracks, sounds: heard }), ...usedAssets(own, { fonts, images }) };
}

/** What a timeline holds, leaving out the ids, which change every time it is loaded. */
export const threeTimelineContent = (data) => {
  const { blocks, sounds = [], fonts = [], images = [] } = threeTimelineSettings(data);
  return JSON.stringify([blocks.map(({ id, ...block }) => block), fonts.map(({ id }) => id), images.map(({ id }) => id),
    sounds.map(({ id, file, ...sound }) => ({ ...sound, ...(file && { file: file.src }) }))]);
};

/** Whether a timeline with this content is among the user's saves. */
export async function isSavedThreeTimeline(data) {
  const content = threeTimelineContent(data);
  const entries = await listLibraryFiles(['three-timeline']);
  return entries.some((entry) => threeTimelineContent(entry.data.settings) === content);
}

export async function saveThreeTimeline(title, data) {
  const folder = await requestSaveFolder();
  return saveLibraryDocument(makeLibraryDocument('three-timeline', title.trim(), { settings: threeTimelineSettings(data) }), folder);
}

export async function saveThreeBlock(title, block, assets) {
  const folder = await requestSaveFolder();
  const own = readThreeBlock({ ...block, name: title.trim(), start: 0, track: 0 });
  const settings = { ...own, ...usedAssets([own], assets) };
  return saveLibraryDocument(makeLibraryDocument('three-block', title.trim(), { settings }), folder);
}
