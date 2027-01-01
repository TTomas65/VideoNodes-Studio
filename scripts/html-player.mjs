import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const local = (path) => fileURLToPath(new URL(path, import.meta.url));
const newerThree = local('../node_modules/three188/build/three.module.js');

// As in three188-alias.mjs: the newer package's addons have to get the newer Three.js.
const three188 = { name: 'three188', setup(esbuild) {
  esbuild.onResolve({ filter: /^three$/ }, ({ importer }) =>
    importer.replaceAll('\\', '/').includes('/node_modules/three188/') ? { path: newerThree } : undefined);
} };

const standalone = { name: 'standalone-page', setup(esbuild) {
  esbuild.onResolve({ filter: /manim-runtime$/ }, () => ({ path: local('./manim-html-stub.mjs') }));
  esbuild.onResolve({ filter: /three-worker-host$/ }, () => ({ path: local('./three-html-host.mjs') }));
  // The page gets its sound ready made, so nothing is synthesised in it.
  esbuild.onResolve({ filter: /sound-worker-host$/ }, () => ({ path: local('./sound-html-stub.mjs') }));
} };

// One classic script, including dynamic imports, opens directly from file://.
// The main app only requests it on preview or export.
async function bundle(entry, plugins) {
  const result = await build({
    entryPoints: [entry], bundle: true, write: false, format: 'iife',
    minify: true, legalComments: 'eof', target: 'es2022', metafile: true,
    loader: { '.ttf': 'dataurl', '.png': 'dataurl' },
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins,
  });
  return { code: result.outputFiles[0].text, inputs: Object.keys(result.metafile.inputs) };
}

// The Three.js worker is a script of its own: only pages with AI Three.js layers carry it.
const scripts = [
  { id: 'virtual:html-player', route: '/__html-player.js', name: 'html-player.js', entry: 'src/html-player.js', plugins: [standalone] },
  { id: 'virtual:html-three-worker', route: '/__html-three-worker.js', name: 'html-three-worker.js', entry: 'src/three-worker.js', plugins: [three188] },
];

export function htmlPlayer() {
  let dev;
  const pending = new Map();
  return {
    name: 'videonodes-html-player',
    configResolved(config) { dev = config.command === 'serve'; },
    resolveId(source) { if (scripts.some(({ id }) => id === source)) return '\0' + source; },
    async load(source) {
      const script = scripts.find(({ id }) => source === '\0' + id);
      if (!script) return;
      if (dev) return 'export default ' + JSON.stringify(script.route);
      const { code, inputs } = await bundle(script.entry, script.plugins);
      for (const path of inputs) this.addWatchFile(path.split('?')[0]);
      const ref = this.emitFile({ type: 'asset', name: script.name, source: code });
      return 'export default import.meta.ROLLUP_FILE_URL_' + ref;
    },
    configureServer(server) {
      server.watcher.on('change', () => pending.clear());
      for (const { route, entry, plugins } of scripts) {
        server.middlewares.use(route, async (_, response, next) => {
          try {
            if (!pending.has(route)) pending.set(route, bundle(entry, plugins));
            const { code } = await pending.get(route);
            response.setHeader('Content-Type', 'text/javascript; charset=utf-8');
            response.setHeader('Cache-Control', 'no-store');
            response.end(code);
          } catch (error) { pending.delete(route); next(error); }
        });
      }
    },
  };
}
