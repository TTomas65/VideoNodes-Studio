import { localizedError } from './i18n';
import { matchesT3Access, t3Access } from './t3-access.mjs';

const protocol = 2;
const loopback = new Set(['localhost', '127.0.0.1', '[::1]']);

function pairingUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 't3code:' && url.hostname === 'pair') return new URL(url.searchParams.get('pairingUrl'));
    return url;
  } catch {
    throw localizedError('Adj meg érvényes T3 Code-címet vagy párosítási linket.');
  }
}

function hostUrl(value) {
  const url = pairingUrl(value);
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback.has(url.hostname)))
    || url.username || url.password) {
    throw localizedError('A T3 Code-cím legyen HTTPS, helyi futtatásnál HTTP is használható.');
  }
  return url.origin;
}

export function parseT3Pairing(host, value) {
  const input = value.trim();
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(input)) {
    const url = pairingUrl(input);
    const origin = hostUrl(url.origin === 'https://app.t3.codes' ? url.searchParams.get('host') : url.href);
    const code = new URLSearchParams(url.hash.slice(1)).get('token') || url.searchParams.get('token');
    if (!code) throw localizedError('A párosítási linkből hiányzik az egyszeri kód.');
    if (host.trim() && hostUrl(host.trim()) !== origin) {
      throw localizedError('A megadott T3 Code-cím eltér a párosítási link címétől.');
    }
    return { origin, code };
  }
  if (!input) throw localizedError('Adj meg párosítási linket vagy egyszeri kódot.');
  return { origin: hostUrl(host.trim()), code: input };
}

export async function fetchAi(url, options = {}) {
  return fetch(url, {
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(15000),
    ...options,
  });
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });

async function describe(origin) {
  let descriptor;
  try {
    const response = await fetchAi(`${origin}/.well-known/t3/environment`);
    if (response.ok) descriptor = await response.json();
  } catch {
    throw localizedError('A böngésző nem érte el a T3 Code-kiszolgálót. Ellenőrizd a címet és a böngésző helyi hálózati engedélyét.');
  }
  if (!descriptor?.environmentId) throw localizedError('A címen nem található T3 Code-környezet.');
  if ((descriptor.orchestrationProtocolVersion ?? protocol) !== protocol) {
    throw localizedError('Ez a T3 Code-környezet más protokollverziót használ.');
  }
  return descriptor;
}

export async function pairT3({ origin, code }, mode = 'read') {
  if (!Object.hasOwn(t3Access, mode)) throw localizedError('Válassz érvényes T3 Code-jogosultságot.');
  const descriptor = await describe(origin);
  const response = await fetchAi(`${origin}/oauth/token`, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
      subject_token: code,
      subject_token_type: 'urn:t3:params:oauth:token-type:environment-bootstrap',
      requested_token_type: 'urn:ietf:params:oauth:token-type:access_token',
      scope: t3Access[mode].scopes.join(' '),
      client_label: 'VideoNodes Studio',
      client_device_type: 'desktop',
    }),
  });
  if (!response.ok) throw localizedError('A T3 Code elutasította a párosítást. Kérj új kódot a kiválasztott jogosultsággal.');
  const result = await response.json();
  const scopes = typeof result.scope === 'string' ? result.scope.trim().split(/\s+/) : [];
  if (!matchesT3Access(mode, scopes) || result.token_type?.toLowerCase() !== 'bearer' || !result.access_token) {
    throw localizedError('A párosítási kód jogosultsága eltér a kiválasztott módtól.');
  }
  const seconds = Number(result.expires_in);
  return {
    origin,
    mode,
    environmentId: descriptor.environmentId,
    token: result.access_token,
    expiresAt: seconds > 0 ? Date.now() + seconds * 1000 : null,
  };
}

function openRpc(origin, ticket) {
  const url = new URL('/ws', origin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.searchParams.set('orchestrationProtocol', protocol);
  url.searchParams.set('wsTicket', ticket);
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    const pending = new Map();
    const socketError = () => localizedError('A T3 Code-kapcsolat megszakadt. Ellenőrizd a kapcsolatot.');
    let sequence = 0;
    const opening = setTimeout(() => { reject(socketError()); socket.close(); }, 15000);
    function close() {
      clearTimeout(opening);
      for (const request of pending.values()) {
        clearTimeout(request.timer);
        request.reject(socketError());
      }
      pending.clear();
      reject(socketError());
    }
    socket.onopen = () => {
      clearTimeout(opening);
      resolve({
        call(tag, payload, timeout = 15000) {
          if (socket.readyState !== WebSocket.OPEN) return Promise.reject(socketError());
          return new Promise((resolveRequest, rejectRequest) => {
            const id = String(++sequence);
            const timer = setTimeout(() => {
              pending.delete(id);
              rejectRequest(localizedError('A T3 Code túl sokáig nem válaszolt.'));
            }, timeout);
            pending.set(id, { resolve: resolveRequest, reject: rejectRequest, timer });
            socket.send(JSON.stringify({ _tag: 'Request', id, tag, payload, headers: [] }));
          });
        },
        close: () => socket.close(),
      });
    };
    socket.onclose = close;
    socket.onerror = () => { close(); socket.close(); };
    socket.onmessage = ({ data }) => {
      try {
        const decoded = JSON.parse(data);
        for (const packet of Array.isArray(decoded) ? decoded : [decoded]) {
          if (packet._tag === 'Ping') socket.send(JSON.stringify({ _tag: 'Pong' }));
          const id = String(packet.requestId);
          if (packet._tag !== 'Exit' || !pending.has(id)) continue;
          const request = pending.get(id);
          pending.delete(id);
          clearTimeout(request.timer);
          if (packet.exit?._tag === 'Success') request.resolve(packet.exit.value);
          else request.reject(localizedError('A T3 Code elutasította a műveletet.'));
        }
      } catch {
        close();
        socket.close();
      }
    };
  });
}

async function authenticateT3(credentials) {
  const { origin, token, environmentId, expiresAt, mode = 'read' } = credentials;
  if (hostUrl(origin) !== origin || !token || (expiresAt && expiresAt <= Date.now())) {
    throw localizedError('A T3 Code-munkamenet lejárt. Párosítsd újra a kapcsolatot.');
  }
  const descriptor = await describe(origin);
  if (descriptor.environmentId !== environmentId) throw localizedError('A címen időközben másik T3 Code-környezet indult.');
  const headers = auth(token);
  const response = await fetchAi(`${origin}/api/auth/session`, { headers });
  if (!response.ok) throw localizedError('A T3 Code-munkamenet lejárt. Párosítsd újra a kapcsolatot.');
  const session = await response.json();
  if (session.authenticated !== true) throw localizedError('A T3 Code-munkamenet lejárt. Párosítsd újra a kapcsolatot.');
  const scopes = session.permissions ?? session.scopes;
  if (!matchesT3Access(mode, scopes)) {
    throw localizedError('A T3 Code-munkamenet jogosultsága eltér a kiválasztott módtól.');
  }
  const ticketOptions = { method: 'POST', headers };
  let issued = await fetchAi(`${origin}/api/auth/websocket-ticket/rpc`, ticketOptions);
  if (issued.status === 404) issued = await fetchAi(`${origin}/api/auth/websocket-ticket`, ticketOptions);
  if (!issued.ok) throw localizedError('A T3 Code modelllistáját nem sikerült beolvasni.');
  const { ticket } = await issued.json();
  if (!ticket) throw localizedError('A T3 Code modelllistáját nem sikerült beolvasni.');
  return { descriptor, ticket, scopes, mode };
}

export async function withT3Rpc(credentials, work) {
  const session = await authenticateT3(credentials);
  const rpc = await openRpc(credentials.origin, session.ticket);
  try {
    return await work(rpc, session);
  } finally {
    rpc.close();
  }
}

export async function checkT3(credentials) {
  const { origin } = credentials;
  return withT3Rpc(credentials, async (rpc, { descriptor, scopes, mode }) => {
    const config = await rpc.call('server.getConfig', {});
    if (!Array.isArray(config?.providers)) throw localizedError('A T3 Code modelllistáját nem sikerült beolvasni.');
    return {
      label: descriptor.label || origin,
      origin,
      mode,
      scopes,
      providers: config.providers.map((provider) => ({
        id: provider.instanceId,
        driver: provider.driver === 'claude' ? 'claudeAgent' : provider.driver,
        name: provider.displayName || provider.instanceId,
        auth: provider.auth?.status,
        installed: provider.installed === true,
        enabled: provider.enabled !== false && provider.status !== 'disabled',
        available: provider.availability !== 'unavailable' && provider.status !== 'error',
        models: (provider.models ?? []).filter((model) => model.slug).map((model) => ({
          id: model.slug,
          name: model.name || model.slug,
          isDefault: model.isDefault === true,
          input: provider.driver === 'codex' ? ['text', 'image']
            : Array.isArray(model.inputModalities) ? model.inputModalities : [],
          imageGeneration: provider.driver === 'codex' || model.supportsImageGeneration === true
            || (Array.isArray(model.outputModalities) && model.outputModalities.includes('image')),
        })),
      })),
    };
  });
}
