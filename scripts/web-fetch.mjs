// Downloads a web page or file for the locally served app, which the browser itself may not read across sites.
// Only public internet addresses are reachable, so that nothing on this computer or the local network is exposed.
import { lookup } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP } from 'node:net';
import { pipeline } from 'node:stream';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';
import { isLocalRequest } from './local-request.mjs';

const route = '/api/videonodes/web';
const maxBytes = 25 * 1024 * 1024;
const maxRedirects = 5;

const reserved = new BlockList();
for (const [address, prefix] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) reserved.addSubnet(address, prefix, 'ipv4');
for (const [address, prefix] of [['::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) reserved.addSubnet(address, prefix, 'ipv6');

class FetchError extends Error {
  constructor(code, detail = '') {
    super(code);
    this.code = code;
    this.detail = String(detail).slice(0, 200);
  }
}

function isPublic(address) {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
  const value = mapped ?? address;
  return isIP(value) !== 0 && !/^::ffff:/i.test(value) && !reserved.check(value, isIP(value) === 4 ? 'ipv4' : 'ipv6');
}

// The address is checked at the moment of connecting, so a name cannot change its mind in between.
function publicLookup(hostname, options, callback) {
  lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error);
    if (!addresses.length || !addresses.every(({ address }) => isPublic(address))) return callback(new FetchError('private'));
    if (options.all) callback(null, addresses);
    else callback(null, addresses[0].address, addresses[0].family);
  });
}

function open(url, signal) {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new FetchError('address');
  if (isIP(host) && !isPublic(host)) throw new FetchError('private');
  return new Promise((resolve, reject) => {
    const request = (url.protocol === 'https:' ? https : http).get(url, {
      signal,
      lookup: publicLookup,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; VideoNodesStudio)',
        Accept: 'text/html,application/xhtml+xml,application/pdf,image/*,text/*;q=0.9,*/*;q=0.5',
        'Accept-Encoding': 'gzip, deflate, br',
      },
    }, resolve);
    request.on('error', reject);
  });
}

async function download(address, signal) {
  let url;
  try { url = new URL(address); } catch { throw new FetchError('address'); }
  for (let step = 0; step <= maxRedirects; step++) {
    const response = await open(url, signal);
    const { statusCode, headers } = response;
    if (statusCode >= 300 && statusCode < 400 && headers.location) {
      response.resume();
      url = new URL(headers.location, url);
      continue;
    }
    if (statusCode !== 200) {
      response.resume();
      throw new FetchError('status', statusCode);
    }
    const decoder = { gzip: createGunzip, deflate: createInflate, br: createBrotliDecompress }[headers['content-encoding']];
    const body = decoder ? pipeline(response, decoder(), () => {}) : response;
    const chunks = [];
    let size = 0;
    for await (const chunk of body) {
      size += chunk.length;
      if (size > maxBytes) {
        response.destroy();
        throw new FetchError('size');
      }
      chunks.push(chunk);
    }
    return { url: url.href, type: headers['content-type'] ?? '', body: Buffer.concat(chunks) };
  }
  throw new FetchError('redirects');
}

async function readAddress(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 8192) throw new FetchError('address');
    chunks.push(chunk);
  }
  try { return String(JSON.parse(Buffer.concat(chunks).toString('utf8')).url); } catch { throw new FetchError('address'); }
}

function configure(server) {
  server.middlewares.use(async (request, response, next) => {
    const path = request.url?.split('?')[0];
    if (!path?.startsWith(`${route}/`)) return next();
    const json = (status, value) => {
      response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify(value));
    };
    const action = path.slice(route.length + 1);
    if (request.method !== 'POST' || !isLocalRequest(request, 'web') || !['status', 'fetch'].includes(action)) {
      return json(403, { code: 'local' });
    }
    // The app asks this to learn whether it runs from a local server at all.
    if (action === 'status') return json(200, { local: true });
    const signal = AbortSignal.timeout(30000);
    try {
      const found = await download(await readAddress(request), signal);
      // Handed over as plain bytes: a downloaded page must never be shown as a page of the app.
      response.writeHead(200, {
        'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
        'X-Source-Type': found.type.replace(/[^\x20-\x7e]/g, '').slice(0, 200), 'X-Source-Url': encodeURI(decodeURI(found.url)),
      });
      response.end(found.body);
    } catch (error) {
      json(502, { code: signal.aborted ? 'timeout' : error instanceof FetchError ? error.code : 'network', detail: error.detail });
    }
  });
}

export const webFetch = () => ({ name: 'videonodes-web-fetch', configureServer: configure, configurePreviewServer: configure });
