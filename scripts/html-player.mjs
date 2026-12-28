import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

// One classic script, including dynamic imports, opens directly from file://.
// The main app only requests it on preview or export.
async function bundle() {
  const result = await build({
    entryPoints: ['src/html-player.js'], bundle: true, write: false, format: 'iife',
    minify: true, legalComments: 'eof', target: 'es2022', metafile: true,
    loader: { '.ttf': 'dataurl', '.png': 'dataurl' },
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [{ name: 'without-manimgx', setup(esbuild) {
      esbuild.onResolve({ filter: /manim-runtime$/ }, () => ({ path: fileURLToPath(new URL('./manim-html-stub.mjs', import.meta.url)) }));
    } }],
  });
  return { code: result.outputFiles[0].text, inputs: Object.keys(result.metafile.inputs) };
}

export function htmlPlayer() {
  const id = 'virtual:html-player';
  const route = '/__html-player.js';
  let dev, pending;
  return {
    name: 'videonodes-html-player',
    configResolved(config) { dev = config.command === 'serve'; },
    resolveId(source) { if (source === id) return '\0' + id; },
    async load(source) {
      if (source !== '\0' + id) return;
      if (dev) return 'export default ' + JSON.stringify(route);
      const { code, inputs } = await bundle();
      for (const path of inputs) this.addWatchFile(path.split('?')[0]);
      const ref = this.emitFile({ type: 'asset', name: 'html-player.js', source: code });
      return 'export default import.meta.ROLLUP_FILE_URL_' + ref;
    },
    configureServer(server) {
      server.watcher.on('change', () => { pending = null; });
      server.middlewares.use(route, async (_, response, next) => {
        try {
          pending ??= bundle();
          const { code } = await pending;
          response.setHeader('Content-Type', 'text/javascript; charset=utf-8');
          response.setHeader('Cache-Control', 'no-store');
          response.end(code);
        } catch (error) { pending = null; next(error); }
      });
    },
  };
}
