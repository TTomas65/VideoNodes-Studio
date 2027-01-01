// The extra blocks of the Three.js block library. None is shown until the user loads it from the
// store; which ones are loaded is remembered by this browser.
import { useSyncExternalStore } from 'react';
import { threeExtensions } from './three-blocks';

const key = 'videonodes-three-extensions';
const listeners = new Set();
const known = (id) => threeExtensions.some((item) => item.key === id);
const read = () => { try { return localStorage.getItem(key) ?? ''; } catch { return ''; } };
let loaded = null;
const current = () => loaded ??= read();

export function setThreeExtension(id, on) {
  const ids = current().split(' ').filter((item) => known(item) && item !== id);
  loaded = (on ? [...ids, id] : ids).join(' ');
  try { localStorage.setItem(key, loaded); } catch { /* kept until the page is closed */ }
  for (const listener of listeners) listener();
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The ids of the loaded extensions, in the order they were loaded. */
export const useThreeExtensions = () => useSyncExternalStore(subscribe, current).split(' ').filter(known);
