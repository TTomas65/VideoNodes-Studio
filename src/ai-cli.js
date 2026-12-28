// Requests to the Claude Code and Codex programs installed on this computer, through the local server of the app.
import { localizedError } from './i18n';
import { localOnly } from './local-server';

export const cliPrograms = { claudeCli: 'claude', codexCli: 'codex' };
const names = { claudeCli: 'Claude Code', codexCli: 'Codex' };
const unavailable = localOnly;

// What to do about the problems the user can solve, with the command to type.
const remedies = {
  missing: 'A telepítéshez futtasd ezt terminálban, majd kattints újra a „Csatlakozás ellenőrzése” gombra:',
  login: 'A bejelentkezéshez futtasd ezt terminálban, kövesd a böngészőben megjelenő lépéseket, majd ellenőrizd újra:',
  outdated: 'A frissítéshez futtasd ezt terminálban, majd ellenőrizd újra:',
};

function cliError(provider, { code, detail = '', command }) {
  const issue = describe(provider, code, detail);
  if (command && remedies[code]) issue.help = { text: remedies[code], command };
  return issue;
}

function describe(provider, code, detail) {
  const name = names[provider];
  if (code === 'missing') return localizedError('A(z) {0} program nincs telepítve ezen a gépen.', name);
  if (code === 'login') return localizedError('A(z) {0} telepítve van, de nincs bejelentkezve.', name);
  if (code === 'outdated') return localizedError('A(z) {0} program túl régi ehhez az alkalmazáshoz.', name);
  if (code === 'timeout') return localizedError('Az AI túllépte a várakozási időt.');
  if (code === 'busy') return localizedError('Egyszerre legfeljebb három CLI-kérés futhat.');
  if (code === 'noimage') return localizedError('A Codex nem adott vissza képet. {0}', detail);
  return localizedError('A(z) {0} hibát jelzett: {1}', name, detail || code);
}

async function call(provider, action, body, signal, onProgress = () => {}) {
  let response;
  try {
    response = await fetch(`/api/videonodes/ai-cli/${action}`, {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-VideoNodes-Local': 'ai-cli' },
      body: JSON.stringify({ ...body, provider: cliPrograms[provider] }),
      signal,
    });
  } catch (issue) {
    signal?.throwIfAborted();
    throw localizedError(unavailable);
  }
  if (!response.headers.get('content-type')?.includes('ndjson')) throw localizedError(unavailable);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines) {
      const { type, ...message } = JSON.parse(line);
      if (type === 'ping') onProgress({});
      if (type === 'progress') onProgress(message);
      if (type === 'error') throw cliError(provider, message);
      if (type === 'result') return message;
    }
    if (done) throw cliError(provider, { code: 'failed' });
  }
}

/** The connection description the settings dialog works with: who is signed in, and which models there are. */
export async function checkCli(provider) {
  const found = await call(provider, 'check', {}, AbortSignal.timeout(60000));
  return {
    label: names[provider],
    plan: found.plan,
    version: found.version,
    subscription: found.subscription,
    providers: [{
      id: 'local', driver: provider, name: names[provider], enabled: true, installed: true, available: true,
      auth: 'authenticated', models: found.models,
    }],
  };
}

export async function requestCliText({ provider, model, effort, system, prompt, images: pictures, web, signal, onProgress }) {
  onProgress({ stage: 'connect' });
  const answer = await call(provider, 'text', { model, effort, system, prompt, pictures, web }, signal, onProgress);
  if (!answer.text?.trim()) throw localizedError('Az AI üres választ adott.');
  return { text: answer.text, usage: answer.usage };
}

export const requestCliImage = (provider, body, signal) => call(provider, 'image', body, signal);
