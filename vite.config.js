import { defineConfig } from 'vite';
import { htmlPlayer } from './scripts/html-player.mjs';
import react from '@vitejs/plugin-react';
import { projectBackups, textPresets } from './scripts/project-backups.mjs';
import { localFontCatalog } from './scripts/local-fonts.mjs';
import { t3Pairing } from './scripts/t3-pairing.mjs';

const mediaHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
};

export default defineConfig({
  plugins: [react(), htmlPlayer(), projectBackups(), textPresets(), localFontCatalog(), t3Pairing()],
  optimizeDeps: { exclude: ['@ffmpeg/ffmpeg', 'onnxruntime-web'] },
  resolve: { dedupe: ['mediabunny'] },
  worker: { format: 'es' },
  server: {
    headers: mediaHeaders,
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/backups/saves/**', '**/presets/text/**', '**/Atmeneti/**', '**/Atmeneti2/**'] },
    watch: { ignored: ['**/backups/saves/**', '**/presets/text/**', '**/Atmeneti/**', '**/Atmeneti2/**'] },
  },
  preview: { headers: mediaHeaders },
});
