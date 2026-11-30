const KEY = 'tunebox.apiKey';

export function getApiKey() {
  try {
    return localStorage.getItem(KEY) || import.meta.env.VITE_YT_API_KEY || '';
  } catch {
    return import.meta.env.VITE_YT_API_KEY || '';
  }
}

export function setApiKey(value) {
  try {
    if (value) localStorage.setItem(KEY, value.trim());
    else localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable (private mode) – key just won't persist */
  }
}

/** Small JSON helpers for per-device preferences (volume, recents...). */
export function loadJSON(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch {
    return fallback;
  }
}

export function saveJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore quota / private-mode errors */
  }
}
