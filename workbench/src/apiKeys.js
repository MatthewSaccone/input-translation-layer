import {useSyncExternalStore} from 'react';

const storageKeys = {anthropic: 'hu-anthropic-key'};
const changeEvent = 'hulab-api-keys-change';

function readApiKey(provider) {
  if (import.meta.env?.VITE_LOCAL_REVIEW === 'true' || !storageKeys[provider]) return '';
  try {
    return window.localStorage.getItem(storageKeys[provider]) || '';
  } catch {
    return '';
  }
}

export function writeApiKey(provider, value) {
  if (import.meta.env?.VITE_LOCAL_REVIEW === 'true' || !storageKeys[provider]) return false;
  try {
    if (value) window.localStorage.setItem(storageKeys[provider], value);
    else window.localStorage.removeItem(storageKeys[provider]);
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(changeEvent));
  return true;
}

function subscribe(listener) {
  window.addEventListener(changeEvent, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(changeEvent, listener);
    window.removeEventListener('storage', listener);
  };
}

export function useApiKey(provider) {
  return useSyncExternalStore(subscribe, () => readApiKey(provider));
}
