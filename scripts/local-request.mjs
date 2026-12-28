// Whether a request comes from the app's own page on this computer. The custom header keeps other web pages from
// sending it without a preflight, and the Host check keeps out names that merely resolve to this computer.
const local = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

export function isLocalRequest(request, purpose) {
  const host = request.headers.host;
  if (!local.has(request.socket.remoteAddress) || !/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(host ?? '')
    || request.headers['x-videonodes-local'] !== purpose) return false;
  const origin = request.headers.origin;
  const protocol = request.socket.encrypted ? 'https:' : 'http:';
  if (request.headers['sec-fetch-site'] && request.headers['sec-fetch-site'] !== 'same-origin') return false;
  return request.method === 'POST' || origin ? origin === `${protocol}//${host}` : true;
}
