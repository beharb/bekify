/**
 * Cover art lookup for imported songs that have no embedded picture.
 *
 * Uses Apple's public iTunes Search API (no key, CORS-enabled — works on
 * GitHub Pages). Only a confident match is accepted: a wrong cover is worse
 * than the gradient placeholder. The image is shrunk and stored as a small
 * data URL in the track, so covers also show offline.
 */
import { cleanSongTitle } from './titles.js';

const API = 'https://itunes.apple.com/search';
const LOOKUP = 'https://itunes.apple.com/lookup';

/** Thrown when Apple rate-limits us; the caller should wait and retry. */
export class CoverBusyError extends Error {}

/** "Karma (Official Audio) feat. X" -> "karma"; strips accents/punctuation. */
export function normalize(str = '') {
  return str
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s*[([][^)\]]*[)\]]/g, '')
    .replace(/\s+(feat\.?|ft\.?|featuring)\s.*$/, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const similar = (a, b) => !!a && !!b && (a === b || a.includes(b) || b.includes(a));

/** Downscales any image blob to a JPEG data URL (default 300px). */
export async function imageToDataUrl(blob, size = 300) {
  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas.toDataURL('image/jpeg', 0.82);
}

const isLive = (s = '') => /\b(live|acoustic|remix|instrumental|karaoke|cover)\b/i.test(s);

/**
 * Scores iTunes song results (lower = better). Title must match, and the artist
 * too (or, for files with no artist, a near-identical length). Studio versions
 * beat live/remix ones, and the song's own album wins when we know it.
 */
function pickMatch(results, { title, artist, album, duration }) {
  const t = normalize(title);
  const a = /^unknown artist$/i.test(artist) ? '' : normalize(artist);
  const al = normalize(album || '');
  const wantsLive = isLive(title);
  const scored = results
    .filter((r) => r.artworkUrl100 && similar(normalize(r.trackName), t))
    .map((r) => {
      const artistOk = a ? similar(normalize(r.artistName), a) : false;
      const diff = duration && r.trackTimeMillis ? Math.abs(r.trackTimeMillis / 1000 - duration) : null;
      let score = Math.min(diff ?? 30, 60);
      if (!wantsLive && (isLive(r.trackName) || isLive(r.collectionName))) score += 40;
      if (al && similar(normalize(r.collectionName), al)) score -= 30;
      if (normalize(r.trackName) === t) score -= 5;
      return { r, artistOk, diff, score };
    })
    .filter(({ artistOk, diff }) => artistOk || (!a && diff !== null && diff <= 3))
    .sort((x, y) => x.score - y.score);
  return scored[0]?.r || null;
}

async function getJSON(url) {
  let res;
  try {
    res = await fetch(url);
  } catch {
    // Apple answers rate-limited requests without CORS headers, which surfaces as a network error.
    throw new CoverBusyError('Cover art service is busy — try again in a minute.');
  }
  if (res.status === 403 || res.status === 429 || res.status === 503) throw new CoverBusyError('Cover art service is busy — try again in a minute.');
  if (!res.ok) throw new Error(`Cover art lookup failed (${res.status}).`);
  return (await res.json()).results || [];
}

const search = (params) => getJSON(`${API}?${new URLSearchParams({ media: 'music', limit: '25', ...params })}`);

/** All song titles on an album (one request), used to give its other songs the same cover. */
export async function albumTracks(collectionId) {
  const results = await getJSON(`${LOOKUP}?${new URLSearchParams({ id: String(collectionId), entity: 'song' })}`);
  return results.filter((r) => r.wrapperType === 'track').map((r) => ({ title: r.trackName, artist: r.artistName }));
}

/** Does a library song belong to this album track list? */
export function onAlbum(song, tracks) {
  const t = normalize(cleanSongTitle(song.title, song));
  const a = normalize(song.artist);
  return tracks.some((x) => similar(normalize(x.title), t) && (!a || similar(normalize(x.artist), a)));
}

async function download(artworkUrl100) {
  const url = artworkUrl100.replace(/\/\d+x\d+bb\.(jpg|png)$/, '/600x600bb.jpg');
  const img = await fetch(url);
  return img.ok ? imageToDataUrl(await img.blob()) : '';
}

/**
 * Finds cover art from the song title (+ artist). Falls back to the album's
 * cover when the album is known but the single song isn't listed.
 * Returns { artwork, album } or null. Throws only on network/service errors.
 */
export async function findCover(input) {
  // Search with the cleaned title: "Vajzo (RRENJET) EP 2/8" -> "Vajzo".
  const track = { ...input, title: cleanSongTitle(input.title, input) };
  const artist = /^unknown artist$/i.test(track.artist) ? '' : track.artist;
  const title = normalize(track.title);
  if (!title) return null;

  // 1) "artist title", then 2) title alone (catches artist spelling differences).
  let hit = pickMatch(await search({ term: `${artist} ${title}`.trim(), entity: 'song' }), track);
  if (!hit && artist) hit = pickMatch(await search({ term: title, entity: 'song' }), track);
  if (hit) {
    const artwork = await download(hit.artworkUrl100);
    return artwork ? { artwork, album: hit.collectionName || '', collectionId: hit.collectionId } : null;
  }

  // 3) Album cover, when we know the album and artist.
  if (track.album && artist) {
    const albums = await search({ term: `${artist} ${track.album}`, entity: 'album' });
    const al = albums.find(
      (x) => x.artworkUrl100 && similar(normalize(x.collectionName), normalize(track.album)) && similar(normalize(x.artistName), normalize(artist)),
    );
    if (al) {
      const artwork = await download(al.artworkUrl100);
      return artwork ? { artwork, album: al.collectionName, collectionId: al.collectionId } : null;
    }
  }
  return null;
}
