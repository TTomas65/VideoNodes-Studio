// The AI Three.js card draws with a newer Three.js, installed as `three188`, while the other
// cards keep theirs. The newer package's own addons import 'three': they have to get the new one.
import { fileURLToPath } from 'node:url';

const newer = fileURLToPath(new URL('../node_modules/three188/build/three.module.js', import.meta.url));

export const three188 = () => ({
  name: 'videonodes-three188',
  enforce: 'pre',
  resolveId(source, importer) {
    if (source === 'three' && importer?.replaceAll('\\', '/').includes('/node_modules/three188/')) return newer;
  },
});
