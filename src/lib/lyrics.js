/**
 * Lyrics from LRCLIB (https://lrclib.net) — a free, open lyrics database with
 * time-synced ".lrc" lyrics. No API key, CORS-enabled, so it works on GitHub Pages.
 *
 * Results (including "not found") are cached in IndexedDB per track, so lyrics
 * of anything you've played before also show offline.
 */
import { useCallback, useEffect, useState } from 'react';
import { db } from './db.js';

const API = 'https://lrclib.net/api';
const HEADERS = { 'Lrclib-Client': 'Bekify v1.0' };
const RETRY_NOT_FOUND_AFTER = 3 * 24 * 3600 * 1000; // re-check "no lyrics" after 3 days

/* ---------------- parsing ---------------- */

/** "[01:02.34][02:10.00] line" -> [{ time: 62.34, text }, { time: 130, text }] */
export function parseLRC(lrc = '') {
  const lines = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g)];
    if (!stamps.length) continue; // metadata tags like [ar:Artist] have no numeric time
    const text = raw.replace(/\[[^\]]*\]/g, '').trim();
    for (const [, m, s] of stamps) {
      lines.push({ time: Number(m) * 60 + Number(s.replace(':', '.')), text });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}

/** Strips YouTube noise: "(feat. X)", "[Official Video]", "| Live at…", "Lyrics". */
function cleanTitle(title = '') {
  return title
    .replace(/\s*[([][^)\]]*[)\]]/g, '')
    .replace(/\s+(feat\.?|ft\.?|featuring)\s.+$/i, '')
    .replace(/\s*[|｜].*$/, '')
    .replace(/\b(lyrics?|official|audio|video|hd|4k)\b/gi, '')
    .replace(/["“”]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function cleanArtist(artist = '') {
  if (/^unknown artist$/i.test(artist)) return '';
  return artist.split(/\s*(?:,|&|\bx\b|\bfeat\.?|\bft\.?|\bfeaturing\b)\s*/i)[0].trim();
}

/** Lower score = better. Prefers synced lyrics and a duration close to the track's. */
function score(result, duration) {
  if (result.instrumental) return 1000;
  let s = result.syncedLyrics ? 0 : 25;
  if (duration && result.duration) s += Math.min(Math.abs(result.duration - duration), 120);
  return s;
}

/**
 * Picks the best result. If none is close in length to the track (different
 * edit / live version / trimmed file), the best one is still used, but only
 * its plain lyrics — synced timestamps would be wrong.
 */
function pickBest(results = [], duration) {
  const usable = results.filter((r) => r.syncedLyrics || r.plainLyrics);
  const close = usable.filter((r) => !duration || !r.duration || Math.abs(r.duration - duration) <= 45);
  const rank = (list) => [...list].sort((a, b) => score(a, duration) - score(b, duration))[0] || null;
  const best = rank(close);
  if (best) return best;
  const loose = rank(usable.filter((r) => r.plainLyrics));
  return loose ? { ...loose, syncedLyrics: null, lengthMismatch: true } : null;
}

/* ---------------- network ---------------- */

async function request(path, params) {
  const res = await fetch(`${API}/${path}?${new URLSearchParams(params)}`, { headers: HEADERS });
  if (res.status === 404) return null;
  if (res.status === 429) throw new Error('Too many lyrics requests — try again in a minute.');
  if (!res.ok) throw new Error(`Lyrics service error (${res.status}).`);
  return res.json();
}

export function searchLyrics(q) {
  return request('search', { q }).then((r) => r || []);
}

function toEntry(trackId, result) {
  return {
    id: trackId,
    status: 'found',
    instrumental: !!result.instrumental,
    synced: result.syncedLyrics ? parseLRC(result.syncedLyrics) : null,
    lengthMismatch: !!result.lengthMismatch,
    plain: result.plainLyrics || '',
    match: {
      id: result.id,
      trackName: result.trackName,
      artistName: result.artistName,
      albumName: result.albumName,
      duration: result.duration,
    },
    offset: 0,
    fetchedAt: Date.now(),
  };
}

async function findForTrack(track) {
  const title = cleanTitle(track.title) || track.title;
  const artist = cleanArtist(track.artist);
  const duration = track.duration || 0;

  // 1) Exact lookup (LRCLIB matches duration within ±2s).
  if (artist && duration) {
    const exact = await request('get', {
      track_name: title,
      artist_name: artist,
      duration: String(Math.round(duration)),
    });
    if (exact && (exact.syncedLyrics || exact.plainLyrics || exact.instrumental)) return exact;
  }
  // 2) Field search, then 3) free-text search (also covers "Unknown artist" files).
  if (artist) {
    const hit = pickBest((await request('search', { track_name: title, artist_name: artist })) || [], duration);
    if (hit && !hit.lengthMismatch) return hit;
    const free = pickBest(await searchLyrics(`${artist} ${title}`), duration);
    return free && !free.lengthMismatch ? free : hit || free;
  }
  return pickBest(await searchLyrics(title), duration);
}

const inflight = new Map();

/**
 * Returns the cached entry or fetches it. Never throws for "not found".
 * `retryMissing`: ignore a cached "not found" (used when the user opens the lyrics view).
 */
export async function getLyrics(track, { force = false, retryMissing = false } = {}) {
  if (!force) {
    const cached = await db.get('lyrics', track.id).catch(() => null);
    const freshMiss = cached?.status === 'none' && !retryMissing && Date.now() - cached.fetchedAt < RETRY_NOT_FOUND_AFTER;
    if (cached?.status === 'found' || freshMiss) return cached;
    if (cached && !navigator.onLine) return cached;
  }
  if (!navigator.onLine) throw new Error("You're offline and these lyrics haven't been saved yet.");
  if (inflight.has(track.id)) return inflight.get(track.id);

  const p = findForTrack(track)
    .then(async (result) => {
      const entry = result ? toEntry(track.id, result) : { id: track.id, status: 'none', fetchedAt: Date.now() };
      await db.put('lyrics', entry).catch(() => {});
      return entry;
    })
    .finally(() => inflight.delete(track.id));
  inflight.set(track.id, p);
  return p;
}

/* ---------------- React hook ---------------- */

export function useLyrics(track) {
  const [state, setState] = useState({ status: 'idle', entry: null, error: null });
  const [nonce, setNonce] = useState(0);
  const trackId = track?.id;
  // Re-run when a song's details change (e.g. tags were read after import).
  const trackKey = `${trackId}|${track?.title}|${track?.artist}`;

  useEffect(() => {
    if (!track) return setState({ status: 'idle', entry: null, error: null });
    let alive = true;
    setState({ status: 'loading', entry: null, error: null });
    getLyrics(track, { force: nonce > 0, retryMissing: true })
      .then((entry) => alive && setState({ status: entry.status, entry, error: null }))
      .catch((error) => alive && setState({ status: 'error', entry: null, error }));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackKey, nonce]);

  const save = useCallback(async (entry) => {
    await db.put('lyrics', entry).catch(() => {});
    setState({ status: entry.status, entry, error: null });
  }, []);

  /** User picked a different LRCLIB result from manual search. */
  const choose = useCallback((result) => save(toEntry(trackId, result)), [save, trackId]);

  /** Shift synced lyrics earlier/later (YouTube videos often have intros). */
  const setOffset = useCallback(
    (offset) => state.entry && save({ ...state.entry, offset: Math.round(offset * 10) / 10 }),
    [save, state.entry],
  );

  return { ...state, retry: () => setNonce((n) => n + 1), choose, setOffset };
}
