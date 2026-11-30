/**
 * Keeps the offline library in step with a folder of audio files in a GitHub
 * repository. Each device remembers the git blob SHA of every file it has
 * downloaded, so a sync only fetches files that are new or changed.
 *
 *  - Public repo: files come from raw.githubusercontent.com (no token needed).
 *  - Private repo: files come from the REST API with a read-only token that
 *    the user stores in this browser only.
 */
import { loadJSON, saveJSON } from './settings.js';

const KEY = 'tunebox.sync';
export const AUDIO_EXT = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|webm)$/i;

export function getSyncConfig() {
  return { repo: '', branch: 'main', folder: '', token: '', lastSync: 0, ...loadJSON(KEY, {}) };
}

export function setSyncConfig(patch) {
  const next = { ...getSyncConfig(), ...patch };
  saveJSON(KEY, next);
  return next;
}

/** Accepts "owner/name" or a full github.com URL. */
export function parseRepo(input) {
  const s = (input || '').trim().replace(/\.git$/, '').replace(/\/+$/, '');
  const m = /^(?:https?:\/\/github\.com\/)?([\w.-]+)\/([\w.-]+)$/i.exec(s);
  return m ? `${m[1]}/${m[2]}` : '';
}

/** Stable, URL-safe track id for a file path in the repo. */
export function syncTrackId(path) {
  let h = 0x811c9dc5;
  for (let i = 0; i < path.length; i++) {
    h ^= path.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `local:gh-${(h >>> 0).toString(36)}-${path.length.toString(36)}`;
}

function headers(token, accept = 'application/vnd.github+json') {
  const h = { Accept: accept, 'X-GitHub-Api-Version': '2022-11-28' };
  if (token) h.Authorization = `Bearer ${token.trim()}`;
  return h;
}

async function apiError(res, what, token) {
  if (res.status === 401) return new Error('GitHub rejected the token. Check it in Settings.');
  if (res.status === 404)
    return new Error(
      token
        ? `${what} not found, or your token can't see it. On GitHub, edit the token: Repository access → Only select repositories → pick this repo, and Contents → Read-only.`
        : `${what} not found. Check the repo and branch names — a private repo also needs a token.`,
    );
  if (res.status === 403 || res.status === 429) {
    const reset = Number(res.headers.get('x-ratelimit-reset')) * 1000;
    const when = reset ? ` Try again after ${new Date(reset).toLocaleTimeString()}.` : '';
    return new Error(`GitHub rate limit reached.${when} Adding a token raises the limit.`);
  }
  return new Error(`GitHub error (HTTP ${res.status}).`);
}

/** Lists audio files in the configured folder: [{ path, sha, size }]. */
export async function listRemoteSongs({ repo, branch, folder, token }) {
  const url = `https://api.github.com/repos/${repo}/git/trees/${encodeURIComponent(branch || 'main')}?recursive=1`;
  const res = await fetch(url, { headers: headers(token), cache: 'no-store' });
  if (!res.ok) throw await apiError(res, 'Repository or branch', token);
  const data = await res.json();
  if (data.truncated) throw new Error('This repository is too large for GitHub to list in one go.');
  const prefix = (folder || '').replace(/^\/+|\/+$/g, '');
  return data.tree.filter(
    (e) => e.type === 'blob' && AUDIO_EXT.test(e.path) && (!prefix || e.path.startsWith(`${prefix}/`)),
  );
}

/** Downloads one file's bytes. */
export async function downloadSong({ repo, branch, token }, file) {
  const res = token
    ? await fetch(`https://api.github.com/repos/${repo}/git/blobs/${file.sha}`, {
        headers: headers(token, 'application/vnd.github.raw+json'),
      })
    : await fetch(
        `https://raw.githubusercontent.com/${repo}/${encodeURIComponent(branch || 'main')}/${file.path
          .split('/')
          .map(encodeURIComponent)
          .join('/')}`,
      );
  if (!res.ok) throw await apiError(res, file.path, token);
  const blob = await res.blob();
  if (/git-lfs\.github\.com\/spec/.test(blob.size < 1024 ? await blob.text() : ''))
    throw new Error(`${file.path} is stored with Git LFS, which isn't supported. Upload it normally.`);
  const ext = file.path.split('.').pop().toLowerCase();
  const type = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', flac: 'audio/flac', webm: 'audio/webm' }[ext];
  return type ? new Blob([blob], { type }) : blob;
}
