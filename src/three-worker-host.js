// Where the Three.js worker comes from. The standalone HTML page carries its own copy of it
// and uses another version of this module (see scripts/html-player.mjs).
export const createThreeWorker = () => new Worker(new URL('./three-worker.js', import.meta.url), { type: 'module' });
