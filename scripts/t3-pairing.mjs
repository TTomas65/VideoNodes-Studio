import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { t3Access } from '../src/t3-access.mjs';

const route = '/api/videonodes/t3-pairing';
const local = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const powershell = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const findT3 = `
  $env:Path += ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
  $command = Get-Command t3 -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
  $t3 = $command.Path
  if (-not $t3) {
    $t3 = @('t3.exe', 't3.cmd') | ForEach-Object { Join-Path (Join-Path $env:USERPROFILE '.local/bin') $_ } |
      Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
  }
`;

function runPowerShell(script) {
  return new Promise((resolve, reject) => {
    execFile(powershell, ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
      { windowsHide: true, timeout: 10000 }, (error, stdout) => error ? reject(error) : resolve(stdout.trim()));
  });
}

async function findInstallation() {
  if (process.platform !== 'win32') return 'unsupported';
  return runPowerShell(`${findT3}
    if ($t3) { 'available'; exit }
    $roots = @('HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
      'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*')
    $desktop = Get-ItemProperty -Path $roots -ErrorAction SilentlyContinue |
      Where-Object { $_.DisplayName -eq 'T3 Code' } | Select-Object -First 1
    if ($desktop) { 'desktop' } else { 'missing' }
  `);
}

async function openPairing(mode) {
  const args = t3Access[mode].args.map((argument) => `'${argument}'`).join(' ');
  const command = `${findT3}
    if ($t3) { & $t3 ${args} }
    else { Write-Host 'T3 Code CLI was not found. Open T3 Code > Settings > About > t3 command.' }
  `;
  const encoded = Buffer.from(command, 'utf16le').toString('base64');
  await runPowerShell(`$ErrorActionPreference = 'Stop'
    Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -ArgumentList '-NoLogo', '-NoProfile', '-NoExit', '-EncodedCommand', '${encoded}' -WindowStyle Normal
  `);
}

function sameLocalOrigin(request) {
  const host = request.headers.host;
  if (!local.has(request.socket.remoteAddress) || !/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(host ?? '')
    || request.headers['x-videonodes-local'] !== 'pairing') return false;
  const origin = request.headers.origin;
  const protocol = request.socket.encrypted ? 'https:' : 'http:';
  if (request.headers['sec-fetch-site'] && request.headers['sec-fetch-site'] !== 'same-origin') return false;
  return request.method === 'POST' || origin ? origin === `${protocol}//${host}` : true;
}

function configure(server) {
  let lastLaunch = 0;
  server.middlewares.use(async (request, response, next) => {
    const url = request.url?.split('?')[0];
    if (url !== route && !url?.startsWith(`${route}/`)) return next();
    const send = (status, state) => {
      response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify({ state }));
    };
    if (!sameLocalOrigin(request)) return send(403, 'unavailable');
    const mode = url.slice(route.length + 1);
    const probe = request.method === 'GET' && url === route;
    if (!probe && (request.method !== 'POST' || !Object.hasOwn(t3Access, mode))) return send(404, 'unavailable');
    try {
      const state = await findInstallation();
      if (probe || state !== 'available') return send(200, state);
      if (Date.now() - lastLaunch < 2500) return send(429, 'busy');
      lastLaunch = Date.now();
      await openPairing(mode);
      send(200, 'launched');
    } catch {
      send(500, 'error');
    }
  });
}

export const t3Pairing = () => ({ name: 'videonodes-t3-pairing', configureServer: configure, configurePreviewServer: configure });
