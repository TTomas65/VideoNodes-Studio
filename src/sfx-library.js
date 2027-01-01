// The user's own sound timelines and sound blocks, kept like the app's other saves: as files in the
// chosen folder, or downloaded and remembered by the browser. And the example timelines.
import { t } from './i18n';
import { listLibraryFiles, makeLibraryDocument, requestSaveFolder, saveLibraryDocument } from './save-library';
import { readSfx } from './sfx-settings';
import { localizedThreeCode } from './three-blocks';
import { threeSoundPresets } from './three-sound-library';
import { readThreeSound, readThreeSounds, storedThreeSound } from './three-sounds';

export const sfxLibraryKinds = ['sfx-timeline', 'sfx-block'];

/** A timeline without the wired inputs: those belong to the cards of one project. */
export function sfxTimelineSettings(data) {
  const { sounds, soundTracks } = readThreeSounds(data);
  return { soundTracks: Number.isFinite(data.soundTracks) ? data.soundTracks : soundTracks,
    sounds: sounds.filter((sound) => !sound.port).map(storedThreeSound) };
}

/** What a timeline holds, leaving out the ids, which change every time it is loaded. */
export const sfxTimelineContent = (data) => JSON.stringify(sfxTimelineSettings(data).sounds
  .map(({ id, file, ...sound }) => ({ ...sound, ...(file && { file: file.src }) })));

/** Whether a timeline with this content is among the user's saves. */
export async function isSavedSfxTimeline(data) {
  const content = sfxTimelineContent(data);
  const entries = await listLibraryFiles(['sfx-timeline']);
  return entries.some((entry) => sfxTimelineContent(entry.data.settings) === content);
}

export async function saveSfxTimeline(title, data) {
  const folder = await requestSaveFolder();
  return saveLibraryDocument(makeLibraryDocument('sfx-timeline', title.trim(), { settings: sfxTimelineSettings(data) }), folder);
}

/** A single sound: synthesised or recorded. A wired input is not the card's own and cannot be saved. */
export async function saveSfxSound(title, sound) {
  const folder = await requestSaveFolder();
  const own = storedThreeSound(readThreeSound({ ...sound, port: undefined, sourceId: undefined, name: title.trim(),
    start: 0, track: 0, hidden: false }));
  return saveLibraryDocument(makeLibraryDocument('sfx-block', title.trim(), { settings: own }), folder);
}

// ── examples made of the library's own sounds: [preset, start, track, duration, volume] ──
const examples = [
  { key: 'intro', name: 'Logó nyitány', rows: [['riser', 0, 0, 2], ['cinematic', 2, 1], ['jingle', 2.3, 0], ['sparkle', 3.2, 2, 1.8, 0.7]] },
  { key: 'interface', name: 'Felület hangjai', rows: [['click', 0, 0], ['toggle', 0.8, 0], ['pop', 1.6, 0], ['notify', 2.4, 0],
    ['success', 3.8, 0], ['error', 5.6, 0], ['shutter', 6.8, 0]] },
  { key: 'game', name: 'Játék hangkészlet', rows: [['coin', 0, 0], ['jump', 1, 0], ['laser', 1.8, 0], ['powerup', 2.6, 0],
    ['levelup', 4, 0], ['gameover', 6, 0]] },
  { key: 'storm', name: 'Esős éjszaka', rows: [['rain', 0, 0, 12, 0.7], ['wind', 0, 1, 12, 0.5], ['thunder', 2.5, 2, 6], ['drop', 9.5, 3]] },
];

export const sfxExamples = () => examples.map(({ key, name, rows }) => ({ key, title: t(name), data: readSfx({
  soundTracks: Math.max(3, ...rows.map((row) => row[2] + 1)),
  sounds: rows.map(([preset, start, track, duration, volume]) => {
    const source = threeSoundPresets.find((item) => item.key === preset);
    return { name: t(source.name), code: localizedThreeCode(source.code), start, track, duration: duration ?? source.duration,
      ...(volume && { volume }), ...(key === 'storm' && duration > 8 && { fadeIn: 1.5, fadeOut: 2 }) };
  }),
}) }));
