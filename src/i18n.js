import { useSyncExternalStore } from 'react';
import english from './locales/en.js';

const languageSettings = {
  hu: { name: 'Magyar', locale: 'hu-HU' },
  en: { name: 'English', locale: 'en-US', messages: english },
};
export const languages = Object.fromEntries(Object.entries(languageSettings).map(([code, { name }]) => [code, name]));
const pluralRules = Object.fromEntries(Object.entries(languageSettings).map(([code, { locale }]) => [code, new Intl.PluralRules(locale)]));
const dateFormats = new WeakMap();
const storageKey = 'videonodes-language';
const listeners = new Set();

function initialLanguage() {
  try {
    const saved = globalThis.localStorage?.getItem(storageKey);
    if (Object.hasOwn(languages, saved)) return saved;
  } catch {
    // Storage is optional in private or embedded browsers.
  }
  return 'en';
}

let language = initialLanguage();
const getLanguage = () => language;

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useLanguage() {
  return useSyncExternalStore(subscribe, getLanguage, getLanguage);
}

export function setLanguage(next) {
  if (!Object.hasOwn(languages, next) || next === language) return;
  language = next;
  try { globalThis.localStorage?.setItem(storageKey, next); } catch {
    // The preference still applies to this session.
  }
  for (const listener of listeners) listener();
}

export function message(key, ...params) {
  return { key, params };
}

export function translationFor(source, code) {
  const catalog = languageSettings[code].messages;
  return catalog && Object.hasOwn(catalog, source) ? catalog[source] : source;
}

// Hungarian UI copy also serves as the default catalog. Keep identifiers and user content outside it.
export function t(source, ...params) {
  if (source && typeof source === 'object') return t(source.key, ...source.params);
  if (typeof source !== 'string') return source;
  const template = translationFor(source, language);
  return params.length ? template.replace(/\{(\d+)\}/g, (_, index) => {
    const value = params[Number(index)];
    if (typeof value === 'function') return value();
    return value && typeof value === 'object' && 'key' in value ? t(value) : String(value ?? '');
  }) : template;
}

export function localizedError(key, ...params) {
  const error = new Error(t(key, ...params));
  error.uiMessage = message(key, ...params);
  return error;
}

export function countLabel(value, singular, plural) {
  return t(language !== 'hu' && pluralRules[language].select(value) !== 'one' ? plural : singular, value);
}

export const locale = () => languageSettings[language].locale;
export const formatNumber = (number, options) => number.toLocaleString(locale(), options);
export function formatDate(date, options) {
  if (!dateFormats.has(options)) dateFormats.set(options, {});
  const formats = dateFormats.get(options);
  formats[language] ??= new Intl.DateTimeFormat(locale(), options);
  return formats[language].format(date);
}
