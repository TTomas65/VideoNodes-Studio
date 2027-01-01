// What was copied on the timeline of one of the editors, kept while the app is open, so that it can be
// pasted again, even into another card of the same kind.
import { useSyncExternalStore } from 'react';

let held = null;
const listeners = new Set();
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** `clips`: {cardId, blockKind: 'manim'|'three'|null, blocks, sounds, fonts?, images?}. */
export function copyToClipboard(clips) {
  held = structuredClone(clips);
  for (const listener of listeners) listener();
}

export const useClipboard = () => useSyncExternalStore(subscribe, () => held);

const spanOf = (item) => item.span ?? item.duration ?? item.length ?? 1;

/** Where a group of clips begins and ends. */
export const clipsSpan = (items) => ({ from: Math.min(...items.map((item) => item.start)),
  to: Math.max(...items.map((item) => item.start + spanOf(item))) });

/**
 * Where copies go: as arranged, so that `from` of the originals lands on `at`. Each keeps its own
 * track if that is free there, and otherwise takes the first free one. `allowed` rules out tracks
 * that would hide the copy.
 */
export function placeClips(items, existing, { from, at, maxTracks, allowed = () => true }) {
  const placed = [];
  const free = (track, start, end) => allowed(track, start, end)
    && ![...existing, ...placed].some((other) => other.track === track && other.start < end - 0.001 && other.start + spanOf(other) > start + 0.001);
  for (const item of [...items].sort((a, b) => a.start - b.start || a.track - b.track)) {
    const start = Math.max(0, at + item.start - from);
    const end = start + spanOf(item);
    const tracks = [item.track, ...Array.from({ length: maxTracks }, (_, track) => track)];
    const track = tracks.find((candidate) => candidate < maxTracks && free(candidate, start, end)) ?? Math.min(item.track, maxTracks - 1);
    placed.push({ ...item, start, track });
  }
  return placed;
}
