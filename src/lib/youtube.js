/**
 * YouTube Data API v3 client (search + metadata) and IFrame Player API loader.
 *
 * Everything runs in the browser: the API key is sent from the client, so it
 * MUST be restricted to your GitHub Pages domain (HTTP referrer restriction)
 * in Google Cloud Console. Quota: search.list costs 100 units of the default
 * 10,000/day, so results are cached in sessionStorage to save quota.
 */
import { decodeEntities, parseISODuration } from './format.js';
import { getApiKey } from './settings.js';

const API = 'https://www.googleapis.com/youtube/v3';

export class YouTubeError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

async function call(endpoint, params) {
  const key = getApiKey();
  if (!key) throw new YouTubeError('Add a YouTube API key in Settings to search YouTube.', 'NO_KEY');
  if (!navigator.onLine) throw new YouTubeError('You are offline. Only downloaded songs can be played.', 'OFFLINE');

  const qs = new URLSearchParams({ ...params, key });
  const cacheKey = `yt:${endpoint}:${new URLSearchParams(params)}`;
  try {
    const cached = sessionStorage.getItem(cacheKey);
    if (cached) return JSON.parse(cached);
  } catch { /* ignore */ }

  let res;
  try {
    res = await fetch(`${API}/${endpoint}?${qs}`);
  } catch {
    throw new YouTubeError('Network error while contacting YouTube.', 'NETWORK');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const reason = data?.error?.errors?.[0]?.reason;
    if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded')
      throw new YouTubeError('Daily YouTube API quota exceeded. Try again tomorrow.', 'QUOTA');
    if (res.status === 400 || res.status === 403)
      throw new YouTubeError(data?.error?.message || 'The YouTube API key was rejected.', 'KEY');
    throw new YouTubeError(data?.error?.message || `YouTube error (${res.status})`, 'API');
  }
  try { sessionStorage.setItem(cacheKey, JSON.stringify(data)); } catch { /* full */ }
  return data;
}

const bestThumb = (t = {}) => (t.high || t.medium || t.default || {}).url || '';

/** "Artist - Song (Official Video)" -> { artist, title } with channel fallback. */
export function splitTitle(rawTitle, channel = '') {
  const cleanedChannel = channel.replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').trim();
  const title = rawTitle
    .replace(/\s*[([](official|lyric|audio|video|music video|visualizer|hd|4k)[^)\]]*[)\]]/gi, '')
    .trim();
  const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(title);
  if (m) return { artist: m[1].trim(), title: m[2].trim() };
  return { artist: cleanedChannel, title };
}

function toTrack(item, duration = 0) {
  const videoId = typeof item.id === 'string' ? item.id : item.id.videoId;
  const raw = decodeEntities(item.snippet.title);
  const channel = decodeEntities(item.snippet.channelTitle);
  const { artist, title } = splitTitle(raw, channel);
  return {
    id: `yt:${videoId}`,
    source: 'youtube',
    videoId,
    title,
    artist,
    channel,
    channelId: item.snippet.channelId,
    artwork: bestThumb(item.snippet.thumbnails),
    duration,
  };
}

async function withDurations(items) {
  const ids = items.map((i) => (typeof i.id === 'string' ? i.id : i.id.videoId)).filter(Boolean);
  if (!ids.length) return [];
  // videos.list costs 1 unit and gives us durations + embeddable status.
  const details = await call('videos', { part: 'contentDetails,status', id: ids.join(',') });
  const map = new Map(details.items.map((d) => [d.id, d]));
  return items
    .filter((i) => map.get(typeof i.id === 'string' ? i.id : i.id.videoId)?.status?.embeddable !== false)
    .map((i) => {
      const d = map.get(typeof i.id === 'string' ? i.id : i.id.videoId);
      return toTrack(i, parseISODuration(d?.contentDetails?.duration));
    });
}

export async function searchSongs(q, { channelId, max = 20 } = {}) {
  const params = { part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: String(max) };
  if (q) params.q = q;
  if (channelId) {
    params.channelId = channelId;
    params.order = 'viewCount';
  } else {
    params.videoCategoryId = '10'; // Music
  }
  const data = await call('search', params);
  return withDurations(data.items);
}

export async function searchArtists(q, max = 12) {
  const data = await call('search', { part: 'snippet', type: 'channel', q, maxResults: String(max) });
  return data.items.map((c) => ({
    id: c.id.channelId,
    name: decodeEntities(c.snippet.title).replace(/\s*-\s*Topic$/i, ''),
    artwork: bestThumb(c.snippet.thumbnails),
    description: decodeEntities(c.snippet.description),
  }));
}

export async function getChannel(id) {
  const data = await call('channels', { part: 'snippet,statistics', id });
  const c = data.items?.[0];
  if (!c) throw new YouTubeError('Artist not found.', 'NOT_FOUND');
  return {
    id,
    name: decodeEntities(c.snippet.title).replace(/\s*-\s*Topic$/i, ''),
    artwork: bestThumb(c.snippet.thumbnails),
    subscribers: Number(c.statistics?.subscriberCount || 0),
  };
}

/** Most popular music videos — used for Home recommendations (1 unit). */
export async function trendingMusic(regionCode = 'US', max = 20) {
  const data = await call('videos', {
    part: 'snippet,contentDetails,status',
    chart: 'mostPopular',
    videoCategoryId: '10',
    regionCode,
    maxResults: String(max),
  });
  return data.items
    .filter((v) => v.status?.embeddable !== false)
    .map((v) => toTrack(v, parseISODuration(v.contentDetails?.duration)));
}

/* ---------------- IFrame Player API ---------------- */

let apiPromise;
export function loadIframeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve(window.YT);
    };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.async = true;
    s.onerror = () => {
      apiPromise = null;
      reject(new Error('Could not load the YouTube player. Check your connection.'));
    };
    document.head.appendChild(s);
  });
  return apiPromise;
}
