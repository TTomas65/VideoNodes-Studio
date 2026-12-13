import { accessBrowserStore } from './browser-store';
import { localizedError } from './i18n';

const encode = new TextEncoder();
const decode = new TextDecoder();
const storageKey = (service) => `videonodes-ai:v1:${service}`;

export function readAiVault(service) {
  return accessBrowserStore('readonly', (store) => {
    const request = store.get(storageKey(service));
    return () => request.result;
  });
}

export function deleteAiVault(service) {
  return accessBrowserStore('readwrite', (store) => { store.delete(storageKey(service)); });
}

function vaultAlgorithm(service, iv) {
  return { name: 'AES-GCM', iv, additionalData: encode.encode(storageKey(service)) };
}

async function vaultKey(password, salt) {
  if (!globalThis.crypto?.subtle) {
    throw localizedError('A titkosított tároláshoz HTTPS vagy localhost szükséges.');
  }
  const secret = await crypto.subtle.importKey('raw', encode.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', iterations: 600_000, salt },
    secret,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function saveAiVault(service, credentials, password) {
  if (password.length < 12) throw localizedError('Adj meg legalább 12 karakteres jelszót.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await vaultKey(password, salt);
  const ciphertext = await crypto.subtle.encrypt(vaultAlgorithm(service, iv), key, encode.encode(JSON.stringify(credentials)));
  await accessBrowserStore('readwrite', (store) => {
    store.put({ salt, iv, ciphertext }, storageKey(service));
  });
}

export async function unlockAiVault(service, password) {
  const record = await readAiVault(service);
  if (!record) throw localizedError('Ehhez a szolgáltatáshoz nincs mentett kapcsolat.');
  const key = await vaultKey(password, record.salt);
  try {
    const payload = await crypto.subtle.decrypt(vaultAlgorithm(service, record.iv), key, record.ciphertext);
    return JSON.parse(decode.decode(payload));
  } catch {
    throw localizedError('A tárolót nem sikerült feloldani. Ellenőrizd a jelszót.');
  }
}
