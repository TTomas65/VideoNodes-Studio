// A block's code comes from an AI model or from a file somebody shared. It runs in the card's
// worker, and before it does, the ways out of that worker are taken away: no network, no
// storage, no new scripts. This narrows what such code can do; it is not a hardened sandbox.
const blocked = ['fetch', 'XMLHttpRequest', 'WebSocket', 'WebSocketStream', 'WebTransport', 'EventSource', 'RTCPeerConnection',
  'indexedDB', 'caches', 'cookieStore', 'CookieStore', 'importScripts', 'Worker', 'SharedWorker', 'BroadcastChannel',
  'FontFace', 'Notification', 'postMessage', 'Request', 'eval'];
const navigatorParts = ['storage', 'serviceWorker', 'sendBeacon', 'locks', 'credentials'];

const hide = (target, name) => {
  for (let owner = target; owner; owner = Object.getPrototypeOf(owner)) {
    if (!Object.getOwnPropertyDescriptor(owner, name)) continue;
    try { Object.defineProperty(owner, name, { value: undefined, writable: false, configurable: false }); }
    catch { try { delete owner[name]; } catch { /* stays as it is */ } }
  }
};

let locked = false;

export function lockWorker(scope) {
  if (locked) return;
  locked = true;
  for (const name of blocked) hide(scope, name);
  if (scope.navigator) for (const name of navigatorParts) hide(scope.navigator, name);
  // No code from text, also not through the constructor of a function.
  for (const sample of [function () {}, async function () {}, function* () {}, async function* () {}]) {
    Object.defineProperty(Object.getPrototypeOf(sample), 'constructor', { value: undefined, writable: false, configurable: false });
  }
  const Blocked = function () { throw new Error('Function() is not available in a block.'); };
  Blocked.prototype = Object.getPrototypeOf(function () {});
  Object.defineProperty(scope, 'Function', { value: Blocked, writable: false, configurable: false });
}

/** Why a block's code may not run at all, or null. */
export const forbiddenCode = (code) => /\bimport\s*(?:(?:\/\*[\s\S]*?\*\/|\/\/[^\n]*\n)\s*)*[(.'"{*]/.test(code)
  ? 'A block cannot import anything: THREE, kit and the other names are already given.' : null;
