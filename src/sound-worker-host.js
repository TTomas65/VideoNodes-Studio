// Its own module, so that the standalone HTML page, which gets its sound ready made, can leave it out.
export const createSoundWorker = () => new Worker(new URL('./sound-worker.js', import.meta.url), { type: 'module' });
