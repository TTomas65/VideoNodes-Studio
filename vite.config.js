import { defineConfig } from 'vite';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { htmlPlayer } from './scripts/html-player.mjs';
import react from '@vitejs/plugin-react';
import { projectBackups, textPresets } from './scripts/project-backups.mjs';
import { localFontCatalog } from './scripts/local-fonts.mjs';
import { t3Pairing } from './scripts/t3-pairing.mjs';
import { aiCli } from './scripts/ai-cli.mjs';
import { webFetch } from './scripts/web-fetch.mjs';
import { three188 } from './scripts/three188-alias.mjs';

const mediaHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
};

const localSurge = new URL('./src/surge-original.local.js', import.meta.url);

export default defineConfig(({ command, isPreview }) => ({
  plugins: [three188(), react(), htmlPlayer(), projectBackups(), textPresets(), localFontCatalog(), t3Pairing(), aiCli(), webFetch()],
  optimizeDeps: { include: ['pdfjs-dist'], exclude: ['@ffmpeg/ffmpeg', 'onnxruntime-web', 'pyodide', 'three188'] },
  resolve: {
    dedupe: ['mediabunny'],
    alias: command === 'serve' && !isPreview && existsSync(localSurge)
      ? { '#surge-original': fileURLToPath(localSurge) } : {},
  },
  worker: { format: 'es', plugins: () => [three188()] },
  server: {
    headers: mediaHeaders,
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/backups/saves/**', '**/presets/text/**', '**/Atmeneti/**', '**/Atmeneti2/**'] },
    watch: { ignored: ['**/backups/saves/**', '**/presets/text/**', '**/Atmeneti/**', '**/Atmeneti2/**'] },
  },
  preview: { headers: mediaHeaders },
}));
