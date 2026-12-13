import { randomUUID } from 'node:crypto';
import { access, lstat, readFile, readdir, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const defaultDirectory = fileURLToPath(new URL('../backups/saves/', import.meta.url));
const presetDirectory = fileURLToPath(new URL('../presets/text/', import.meta.url));
const backupId = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const idPattern = new RegExp(`^${backupId}$`);
const assetPath = new RegExp(`^/(${backupId})/(project\\.json|preset\\.json|preview\\.jpg)$`);
const loopback = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;
const presetFiles = new Set(['info.json', 'preset.json', 'preview.jpg', '.hidden']);

function send(response, status, data, contentType = 'application/json; charset=utf-8') {
  response.writeHead(status, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(Buffer.isBuffer(data) ? data : JSON.stringify(data));
}

async function listBackups(directory, isPreset) {
  const directories = await readdir(directory, { withFileTypes: true }).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
    return [];
  });
  const entries = await Promise.all(directories.filter((entry) => entry.isDirectory() && idPattern.test(entry.name)).map(async ({ name }) => {
    const raw = await readFile(join(directory, name, 'info.json'), 'utf8').catch((error) => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    });
    if (!raw) return null;
    try {
      const { title, at, kind } = JSON.parse(raw);
      if (typeof title !== 'string' || !Number.isFinite(at)) return null;
      if (!isPreset) return { id: name, title, at };
      if (kind !== 'style' && kind !== 'card') return null;
      const hidden = await access(join(directory, name, '.hidden')).then(() => true, () => false);
      const file = await lstat(join(directory, name, 'preset.json')).catch(() => null);
      if (!file?.isFile()) return null;
      return { id: name, title, at: Math.max(at, file.mtimeMs), kind, hidden };
    } catch {
      return null;
    }
  }));
  return entries.filter(Boolean).sort((a, b) => b.at - a.at);
}

function portablePreset(value, id, kind) {
  return ['style', 'card'].includes(kind) && value?.format === 'VideoNodes' &&
    value.version === 1 && value.id === id && value.kind === `text-${kind}` &&
    value.data?.kind === kind && typeof value.data.caption?.text === 'string' &&
    typeof value.preview === 'string' && value.preview.length < 2_000_000 &&
    /^data:image\/jpeg;base64,[a-z\d+/]+=*$/i.test(value.preview);
}

async function changePreset(request, response, directory, id) {
  const kind = request.headers['x-videonodes-text-preset'];
  if (!['card', 'style'].includes(kind)) {
    send(response, 403, { error: 'A szövegmentés módosításához helyi VideoNodes Studio-kapcsolat szükséges.' });
    return;
  }
  const target = join(directory, id);
  const folder = await lstat(target).catch(() => null);
  const files = folder?.isDirectory() ? await readdir(target, { withFileTypes: true }) : [];
  if (!files.some((file) => file.name === 'info.json') || !files.some((file) => file.name === 'preset.json') ||
    files.some((file) => !file.isFile() || !presetFiles.has(file.name))) {
    send(response, 404, { error: 'Ez a mentés nem található.' });
    return;
  }
  const path = join(target, 'preset.json');
  const info = JSON.parse(await readFile(join(target, 'info.json'), 'utf8'));
  const current = JSON.parse(await readFile(path, 'utf8'));
  if (info.kind !== kind || (!portablePreset(current, id, kind) &&
    (current.version !== 1 || current.kind !== kind || typeof current.caption?.text !== 'string'))) {
    send(response, 404, { error: 'Ez a mentés nem található.' });
    return;
  }
  if (request.method === 'DELETE') {
    await rm(target, { recursive: true });
  } else {
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > 42_000_000) {
        send(response, 413, { error: 'A mentés túl nagy.' });
        return;
      }
      chunks.push(chunk);
    }
    const bytes = Buffer.concat(chunks);
    let value;
    try { value = JSON.parse(bytes); } catch { /* Report the invalid preset below. */ }
    if (!portablePreset(value, id, kind)) {
      send(response, 400, { error: 'Ez a fájl nem érvényes szövegsablon.' });
      return;
    }
    const temporary = join(target, `.preset-${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, bytes, { flag: 'wx' });
      await rename(temporary, path);
    } finally { await unlink(temporary).catch(() => {}); }
  }
  send(response, 200, { ok: true });
}

async function handle(request, response, directory, isPreset) {
  if (!loopback.test(request.headers.host ?? '')
    || (request.headers.origin && request.headers.origin !== `http://${request.headers.host}`)
    || (isPreset && !/^(?:::1|(?:::ffff:)?127\.0\.0\.1)$/i.test(request.socket.remoteAddress ?? ''))) {
    send(response, 403, { error: 'A mentési mappa helyben érhető el.' });
    return;
  }
  const pathname = new URL(request.url, 'http://localhost').pathname;
  const asset = assetPath.exec(pathname);
  if (isPreset && asset?.[2] === 'preset.json' && ['PUT', 'DELETE'].includes(request.method)) {
    await changePreset(request, response, directory, asset[1]);
    return;
  }
  if (request.method !== 'GET') {
    response.setHeader('Allow', isPreset ? 'GET, PUT, DELETE' : 'GET');
    send(response, 405, { error: 'A korábbi mentések csak olvashatók.' });
    return;
  }
  if (pathname === '/') {
    send(response, 200, { [isPreset ? 'localPresets' : 'localBackups']: true, entries: await listBackups(directory, isPreset) });
    return;
  }
  if (asset && (asset[2] === 'preview.jpg' || asset[2] === (isPreset ? 'preset.json' : 'project.json'))) {
    const [, id, file] = asset;
    let content;
    if (isPreset) {
      const bytes = await readFile(join(directory, id, 'preset.json')).catch(() => null);
      let preset;
      try { if (bytes) preset = JSON.parse(bytes); } catch { /* Leave legacy files readable. */ }
      if (portablePreset(preset, id, preset?.data?.kind)) {
        if (file === 'preset.json') send(response, 200, preset.data);
        else send(response, 200, Buffer.from(preset.preview.split(',')[1], 'base64'), 'image/jpeg');
        return;
      }
      if (file === 'preset.json') content = bytes;
    }
    content ??= await readFile(join(directory, id, file)).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    });
    if (content) {
      send(response, 200, content, file.endsWith('.jpg') ? 'image/jpeg' : 'application/json; charset=utf-8');
      return;
    }
  }
  send(response, 404, { error: 'Ez a mentés nem található.' });
}

function diskGallery(name, route, directory, isPreset) {
  const configure = (server) => {
    server.middlewares.use(route, (request, response) => {
      handle(request, response, directory, isPreset).catch(() => {
        if (!response.headersSent) send(response, 500, { error: request.method === 'GET'
          ? 'A mentési mappa olvasása sikertelen.' : 'A mentési mappa módosítása sikertelen.' });
      });
    });
  };
  return { name, configureServer: configure, configurePreviewServer: configure };
}

export const projectBackups = (directory = defaultDirectory) => diskGallery('videonodes-project-backups', '/api/backups', directory, false);
export const textPresets = (directory = presetDirectory) => diskGallery('videonodes-text-presets', '/api/text-presets', directory, true);
