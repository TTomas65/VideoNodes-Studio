import { checkCli, cliPrograms } from './ai-cli';
import { deleteAiVault, saveAiVault, unlockAiVault } from './ai-credentials';
import { checkT3, fetchAi, pairT3, parseT3Pairing } from './ai-t3';
import { localizedError, message } from './i18n';

export const aiProviders = {
  claudeCli: 'Claude Code CLI',
  codexCli: 'Codex CLI',
  claudeAgent: 'Claude Code',
  codex: 'Codex',
  cursor: 'Cursor',
  opencode: 'OpenCode',
  grok: 'Grok Build',
  antigravity: 'Antigravity',
  kiro: 'Kiro',
  pi: 'Pi',
  muse: 'Muse Code',
  fx: 'fx',
  openrouter: 'OpenRouter',
};

const openRouterApi = 'https://openrouter.ai/api/v1';
const preferenceKey = 'videonodes-ai-default';
const sessions = new Map();
const expirations = new Map();
const listeners = new Set();
let revision = 0;
let preference = null;
try {
  const saved = JSON.parse(localStorage.getItem(preferenceKey));
  if (Object.hasOwn(aiProviders, saved?.provider)) {
    preference = { provider: saved.provider, instance: saved.instance, model: saved.model, effort: saved.effort };
  }
} catch {
  // Preferences still work for this page when browser storage is restricted.
}

/** The command line programs on this computer each form their own service; every other provider goes through T3 Code. */
export const aiService = (provider) => provider === 'openrouter' || Object.hasOwn(cliPrograms, provider) ? provider : 't3';
export const isCliProvider = (provider) => Object.hasOwn(cliPrograms, provider);
export const getAiPreference = () => preference;
export const getAiConnectionRevision = () => revision;

export function subscribeAiConnection(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notifyAiConnectionChange() {
  revision++;
  for (const listener of listeners) listener();
}

export function getAiSession(service) {
  const session = sessions.get(service);
  if (session?.credentials.expiresAt && session.credentials.expiresAt <= Date.now()) return null;
  return session?.connection ?? null;
}

function setSession(service, session) {
  clearTimeout(expirations.get(service));
  expirations.delete(service);
  if (session) {
    sessions.set(service, session);
    if (session.credentials.expiresAt) {
      const delay = Math.min(2147483647, Math.max(0, session.credentials.expiresAt - Date.now()));
      expirations.set(service, setTimeout(() => {
        if (session.credentials.expiresAt <= Date.now()) setSession(service, null);
        else setSession(service, session);
      }, delay));
    }
  } else {
    sessions.delete(service);
  }
  notifyAiConnectionChange();
}

export function getActiveAiConnection() {
  if (!preference) return null;
  const { provider, instance, model, effort } = preference;
  const connection = getAiSession(aiService(provider));
  const selected = connection?.providers.find((item) => item.driver === provider && item.id === instance);
  if (!selected?.available || !selected.enabled || !selected.installed || selected.auth === 'unauthenticated') return null;
  const selectedModel = selected.models.find((item) => item.id === model);
  if (!selectedModel) return null;
  return {
    provider, instance, model, modelName: selectedModel.name, input: selectedModel.input,
    effort: selectedModel.efforts?.includes(effort) ? effort : '',
    output: selectedModel.output, imageGeneration: selectedModel.imageGeneration, accessMode: connection.mode,
  };
}

export function getAiImageCapability({ references = false } = {}) {
  const active = getActiveAiConnection();
  if (!active) {
    const key = preference
      ? 'A képgeneráláshoz oldd fel vagy csatlakoztasd újra az AI-kapcsolatot a Rendszerbeállításokban.'
      : 'A képgeneráláshoz válassz képgeneráló modellt a Rendszerbeállításokban.';
    return { ready: false, message: message(key) };
  }
  if (isCliProvider(active.provider)) {
    if (!active.imageGeneration) {
      return { ready: false, message: message('A Claude Code nem tud képet generálni. Válaszd a Codex CLI-t vagy egy képgeneráló modellt a Rendszerbeállításokban.') };
    }
    return { ready: true };
  }
  if (active.provider !== 'openrouter') {
    if (active.accessMode === 'read') {
      return { ready: false, message: message('A T3 Code-os képgeneráláshoz Szerkesztő vagy Teljes hozzáférés szükséges. Párosíts újra az AI-kapcsolatok panelen.') };
    }
    if (!active.imageGeneration) {
      return { ready: false, message: message('Ehhez a szolgáltatóhoz a T3 Code nem jelez képgenerálási támogatást.') };
    }
    if (references && !active.input?.includes('image')) {
      return { ready: false, message: message('A kiválasztott modell nem fogad referenciaképeket.') };
    }
    return { ready: true };
  }
  if (!active.output?.includes('image')) {
    return { ready: false, message: message('A kiválasztott modell nem tud képet generálni. Válassz képkimenetet támogató modellt.') };
  }
  if (references && !active.input?.includes('image')) {
    return { ready: false, message: message('A kiválasztott modell nem fogad referenciaképeket.') };
  }
  return { ready: true };
}

export async function generateAiImages({ prompt, aspectRatio, format, references = [], context = '', web = false, signal }) {
  const capability = getAiImageCapability({ references: references.length > 0 });
  if (!capability.ready) throw localizedError(capability.message.key, ...capability.message.params);
  const { provider, instance, model, output, effort } = getActiveAiConnection();
  if (isCliProvider(provider)) {
    const { requestCliImages } = await import('./ai-cli-image');
    return requestCliImages({ provider, model, effort, prompt, aspectRatio, format, references, context, web, signal });
  }
  if (provider !== 'openrouter') {
    const { credentials } = sessions.get('t3');
    const { requestT3Images } = await import('./ai-t3-image');
    return requestT3Images({ credentials, provider, instance, model, prompt, aspectRatio, format, references, context, signal });
  }
  const { token } = sessions.get('openrouter').credentials;
  const { requestOpenRouterImages } = await import('./ai-image-transport');
  return requestOpenRouterImages({ token, model, output, prompt, aspectRatio, format, references, context, signal });
}

/** `videos` are files (data URLs) for a model that takes video; `images` already hold their frames. */
export async function generateAiText({ system, prompt, images = [], videos = [], web = false, signal, onProgress = () => {} }) {
  if (preference && isCliProvider(preference.provider) && !getActiveAiConnection()) {
    onProgress({ stage: 'connect' });
    await connectCli(preference.provider);
  }
  const active = getActiveAiConnection();
  if (!active) {
    throw localizedError(preference
      ? 'Az AI-chathez oldd fel vagy csatlakoztasd újra az AI-kapcsolatot a Rendszerbeállításokban.'
      : 'Az AI-chathez válassz modellt a Rendszerbeállításokban.');
  }
  const timeout = AbortSignal.timeout(300000);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const { provider, instance, model, modelName, effort } = active;
  if (images.length && !active.input?.includes('image')) {
    throw localizedError('A kiválasztott modell nem fogad képeket. Válassz másik modellt, vagy vedd ki a képeket és videókat a Forrásoknál.');
  }
  try {
    if (isCliProvider(provider)) {
      const { requestCliText } = await import('./ai-cli');
      const answer = await requestCliText({ provider, model, effort, system, prompt, images, web, signal: requestSignal, onProgress });
      const { plan } = getAiSession(provider) ?? {};
      return { ...answer, model: modelName, service: aiProviders[provider], usage: answer.usage && { ...answer.usage, plan } };
    }
    const { requestOpenRouterText, requestT3Text } = await import('./ai-text');
    if (provider === 'openrouter') {
      const { token } = sessions.get('openrouter').credentials;
      const answer = await requestOpenRouterText({ token, model, system, prompt, images,
        videos: active.input?.includes('video') ? videos : [], signal: requestSignal, onProgress });
      return { ...answer, model: modelName, service: aiProviders[provider] };
    }
    const answer = await requestT3Text({ credentials: sessions.get('t3').credentials, instance, model, system, prompt, images,
      signal: requestSignal, onProgress });
    return { ...answer, model: modelName, service: `T3 Code · ${aiProviders[provider]}` };
  } catch (issue) {
    if (timeout.aborted && !signal?.aborted) throw localizedError('Az AI túllépte a várakozási időt.');
    throw issue;
  }
}

/** Music or speech from an audio model, whichever service writes the scenes. Needs OpenRouter. */
export async function generateAiAudio({ kind, model, voice, formats, text, signal }) {
  if (!getAiSession('openrouter')) {
    throw localizedError('A zene- és beszédmodellekhez csatlakozz az OpenRouterhez a Rendszerbeállításokban.');
  }
  const { token } = sessions.get('openrouter').credentials;
  const timeout = AbortSignal.timeout(300000);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const { requestOpenRouterMusic, requestOpenRouterSpeech } = await import('./ai-audio');
  try {
    return kind === 'speech' ? await requestOpenRouterSpeech({ token, model, voice, formats, text, signal: requestSignal })
      : await requestOpenRouterMusic({ token, model, prompt: text, signal: requestSignal });
  } catch (issue) {
    if (timeout.aborted && !signal?.aborted) throw localizedError('Az AI túllépte a várakozási időt.');
    throw issue;
  }
}

export function setAiPreference(selection) {
  const previous = preference;
  preference = selection;
  if (selection && !getActiveAiConnection()) {
    preference = previous;
    throw localizedError('Válassz elérhető szolgáltatót és modellt.');
  }
  try {
    if (selection) localStorage.setItem(preferenceKey, JSON.stringify(selection));
    else localStorage.removeItem(preferenceKey);
  } catch {
    // The preference still applies in the current page.
  }
  notifyAiConnectionChange();
}

async function checkOpenRouter({ token }) {
  const headers = { Authorization: `Bearer ${token}` };
  const response = await fetchAi(`${openRouterApi}/key`, { headers });
  if (response.status === 401 || response.status === 403) {
    throw localizedError('Az OpenRouter elutasította az API-kulcsot. Ellenőrizd a kulcsot.');
  }
  if (!response.ok || !(await response.json()).data) throw localizedError('Az OpenRouter-kulcs ellenőrzése sikertelen.');
  let catalog = await fetchAi(`${openRouterApi}/models/user?output_modalities=all`, { headers });
  const publicCatalog = catalog.status === 403 || catalog.status === 404;
  if (publicCatalog) catalog = await fetchAi(`${openRouterApi}/models?output_modalities=all`);
  if (!catalog.ok) throw localizedError('Az OpenRouter modelllistáját nem sikerült beolvasni.');
  const { data } = await catalog.json();
  if (!Array.isArray(data)) throw localizedError('Az OpenRouter modelllistáját nem sikerült beolvasni.');
  return {
    label: 'OpenRouter',
    publicCatalog,
    providers: [{
      id: 'openrouter',
      driver: 'openrouter',
      name: 'OpenRouter',
      enabled: true,
      installed: true,
      available: true,
      auth: 'authenticated',
      models: data.filter((model) => model.id).map((model) => ({
        id: model.id,
        name: model.name || model.id,
        input: Array.isArray(model.architecture?.input_modalities) ? model.architecture.input_modalities : [],
        output: Array.isArray(model.architecture?.output_modalities) ? model.architecture.output_modalities : [],
      })),
    }],
  };
}

// Signing in happens in the program itself, so there is nothing to type or store: checking is all it takes.
const connecting = new Map();
export function connectCli(service) {
  if (!connecting.has(service)) {
    connecting.set(service, checkCli(service).then((connection) => setSession(service, { credentials: {}, connection }))
      .finally(() => connecting.delete(service)));
  }
  return connecting.get(service);
}

if (typeof window !== 'undefined' && preference && isCliProvider(preference.provider)) {
  queueMicrotask(() => connectCli(preference.provider).catch(() => {}));
}

async function verify(service, credentials) {
  if (isCliProvider(service)) return { credentials, connection: await checkCli(service) };
  const connection = await (service === 't3' ? checkT3(credentials) : checkOpenRouter(credentials));
  return { credentials, connection };
}

export async function connectAi(service, { host, secret, remember, password, accessMode = 'read', replaceStored = false }) {
  if (remember && password.length < 12) throw localizedError('Adj meg legalább 12 karakteres jelszót.');
  const token = secret.trim();
  if (service === 'openrouter' && !/^[!-~]{1,512}$/.test(token)) {
    throw localizedError('Adj meg érvényes OpenRouter API-kulcsot.');
  }
  const credentials = service === 't3' ? await pairT3(parseT3Pairing(host, secret), accessMode) : { token };
  const verified = await verify(service, credentials);
  if (remember) await saveAiVault(service, credentials, password);
  else if (replaceStored) await deleteAiVault(service);
  setSession(service, verified);
}

export async function unlockAi(service, password) {
  const credentials = await unlockAiVault(service, password);
  setSession(service, await verify(service, credentials));
}

export async function refreshAi(service) {
  if (!getAiSession(service)) throw localizedError('A kapcsolat lejárt. Csatlakozz újra.');
  const { credentials } = sessions.get(service);
  try {
    setSession(service, await verify(service, credentials));
  } catch (issue) {
    setSession(service, null);
    throw issue;
  }
}

export function lockAi(service) {
  setSession(service, null);
}

export async function forgetAi(service) {
  if (!isCliProvider(service)) await deleteAiVault(service);
  lockAi(service);
  if (preference && aiService(preference.provider) === service) setAiPreference(null);
}
