import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { db, STORES } from '../lib/db.js';
import { uid } from '../lib/format.js';
import { loadJSON, saveJSON } from '../lib/settings.js';
import { useToast } from './ToastContext.jsx';
import { readTags } from '../lib/id3.js';
import { albumTracks, CoverBusyError, findCover, onAlbum } from '../lib/cover.js';
import { cleanArtistName, cleanSongTitle, fold } from '../lib/titles.js';
import { downloadSong, getSyncConfig, listRemoteSongs, setSyncConfig, syncTrackId } from '../lib/githubSync.js';

const LibraryContext = createContext(null);
export const useLibrary = () => useContext(LibraryContext);

const AUDIO_EXT = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|webm)$/i;
const RECENT_KEY = 'tunebox.recent';
const COVER_RETRY_MS = 3 * 24 * 3600 * 1000;

/** Reads the duration of an audio blob using a detached <audio> element. */
function probeDuration(blob) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const a = new Audio();
    const done = (d) => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(d) ? d : 0);
    };
    a.preload = 'metadata';
    a.onloadedmetadata = () => done(a.duration);
    a.onerror = () => done(0);
    setTimeout(() => done(0), 8000);
    a.src = url;
  });
}

/**
 * Fallback when a file has no tags: "01. Artist - Title (Official Audio).mp3" -> { artist, title }.
 * Strips track numbers, downloader-site prefixes and bracketed noise.
 */
export function metaFromName(name) {
  const base = name
    .replace(/\.[^.]+$/, '')
    .replace(/_/g, ' ')
    .replace(/^\s*[\w.-]+\.(com|net|org|io|to|cc)\s*[-–—]\s*/i, '') // "y2mate.com - "
    .replace(/^\s*\d{1,3}\s*([.)\-–—]\s*|\s+)(?=\D)/, '') // "01 - ", "01. ", "1) "
    .replace(/\s*[([][^)\]]*[)\]]/g, '') // "(Official Audio)", "[320kbps]"
    .replace(/\s{2,}/g, ' ')
    .trim();
  const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(base);
  if (!m) return { artist: 'Unknown artist', title: cleanSongTitle(base) || name };
  const artist = m[1].trim();
  return { artist, title: cleanSongTitle(m[2], { artist }) };
}

function isQuotaError(err) {
  return err?.name === 'QuotaExceededError' || /quota/i.test(err?.message || '');
}

export function LibraryProvider({ children }) {
  const toast = useToast();
  const [tracks, setTracks] = useState([]);
  const [playlists, setPlaylists] = useState([]);
  const [recent, setRecent] = useState(() => loadJSON(RECENT_KEY, []));
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([db.getAll('tracks'), db.getAll('playlists')])
      .then(([t, p]) => {
        setTracks(t.sort((a, b) => b.addedAt - a.addedAt));
        setPlaylists(p.sort((a, b) => a.createdAt - b.createdAt));
      })
      .catch((err) => toast.error(`Could not open your library: ${err.message}`))
      .finally(() => setLoading(false));
  }, [toast]);

  /** Propagates updated track objects to library state, playlists and recents. */
  const applyFixes = useCallback(async (fixed) => {
    setTracks((ts) => ts.map((t) => fixed.get(t.id) || t));
    const pls = await db.getAll('playlists');
    const changed = pls
      .filter((p) => p.tracks.some((t) => fixed.has(t.id)))
      .map((p) => ({ ...p, tracks: p.tracks.map((t) => fixed.get(t.id) || t) }));
    await Promise.all(changed.map((p) => db.put('playlists', p)));
    if (changed.length) setPlaylists((ps) => ps.map((p) => changed.find((c) => c.id === p.id) || p));
    setRecent((r) => {
      if (!r.some((t) => fixed.has(t.id))) return r;
      const next = r.map((t) => fixed.get(t.id) || t);
      saveJSON(RECENT_KEY, next);
      return next;
    });
  }, []);

  // Songs imported before tag reading existed: read their tags once and fix
  // title/artist/artwork everywhere (library, playlists), so lyrics can match.
  const migrated = useRef(false);
  useEffect(() => {
    if (loading || migrated.current) return;
    migrated.current = true;
    const pending = tracks.filter((t) => t.source === 'local' && !t.tagsChecked);
    if (!pending.length) return;
    (async () => {
      const fixed = new Map();
      for (const t of pending) {
        const blob = (await db.get('audio', t.id).catch(() => null))?.blob;
        const tags = blob ? await readTags(blob) : {};
        const fromName = t.artist === 'Unknown artist' ? metaFromName(`${t.title}.x`) : {};
        const next = {
          ...t,
          title: tags.title || fromName.title || t.title,
          artist: tags.artist || (fromName.artist !== 'Unknown artist' && fromName.artist) || t.artist,
          album: tags.album || t.album || '',
          artwork: tags.artwork || t.artwork || '',
          tagsChecked: true,
        };
        await db.put('tracks', next);
        // A cached "no lyrics found" was based on the old name — forget it.
        const cached = await db.get('lyrics', t.id).catch(() => null);
        if (cached?.status === 'none') await db.delete('lyrics', t.id);
        fixed.set(t.id, next);
      }
      await applyFixes(fixed);
    })().catch(() => {});
  }, [loading, tracks, applyFixes]);

  // Imported songs without cover art: look it up online (iTunes Search API),
  // one at a time with a pause between requests to respect rate limits.
  const coverTried = useRef(new Set());
  const coverBusy = useRef(false);
  /**
   * Shares a found cover with every other cover-less library song from the same
   * album (one track-list request instead of one search per song).
   */
  const shareWithAlbum = useCallback(
    async (found, source) => {
      if (!found?.collectionId) return 0;
      const others = tracksRef.current.filter((o) => o.source === 'local' && o.id !== source.id && !o.artwork);
      if (!others.length) return 0;
      const list = await albumTracks(found.collectionId).catch(() => []);
      const fixed = new Map();
      for (const o of others) {
        if (!onAlbum(o, list)) continue;
        const next = { ...o, artwork: found.artwork, album: o.album || found.album, coverChecked: true, coverCheckedAt: Date.now() };
        await db.put('tracks', next);
        fixed.set(o.id, next);
      }
      if (fixed.size) await applyFixes(fixed);
      return fixed.size;
    },
    [applyFixes],
  );

  /**
   * Looks up covers for imported songs without one, one at a time.
   * `force` also retries songs that recently found nothing ("Find missing covers").
   * Returns how many songs got a cover.
   */
  const fetchCovers = useCallback(
    async ({ force = false } = {}) => {
      if (coverBusy.current || !navigator.onLine) return -1;
      coverBusy.current = true;
      if (force) coverTried.current.clear();
      let added = 0;
      let waits = 0;
      try {
        // Unchecked songs, plus misses older than 3 days (Apple's catalogue grows).
        const stale = (t) => force || !t.coverChecked || !t.coverCheckedAt || Date.now() - t.coverCheckedAt > COVER_RETRY_MS;
        const todo = () =>
          tracksRef.current.find(
            (t) => t.source === 'local' && t.tagsChecked && !t.artwork && stale(t) && !coverTried.current.has(t.id),
          );
        for (let t = todo(); t && navigator.onLine; t = todo()) {
          coverTried.current.add(t.id);
          // Another song from the same album already has a cover? Reuse it, no request needed.
          const sibling = sameAlbumCover(t);
          if (sibling) {
            const next = { ...t, artwork: sibling, coverChecked: true, coverCheckedAt: Date.now() };
            await db.put('tracks', next);
            await applyFixes(new Map([[t.id, next]]));
            added += 1;
            continue;
          }
          try {
            const found = await findCover(t);
            const next = {
              ...t,
              coverChecked: true,
              coverCheckedAt: Date.now(),
              ...(found && { artwork: found.artwork, album: t.album || found.album }),
            };
            await db.put('tracks', next);
            await applyFixes(new Map([[t.id, next]]));
            if (found) added += 1 + (await shareWithAlbum(found, t));
          } catch (err) {
            if (err instanceof CoverBusyError && waits < 3) {
              // Rate-limited by Apple: wait a minute, then try this song again.
              waits += 1;
              coverTried.current.delete(t.id);
              await new Promise((r) => setTimeout(r, 60000));
              continue;
            }
            /* other errors: leave it for the next session */
          }
          await new Promise((r) => setTimeout(r, 2500)); // stay well under Apple's ~20 requests/min
        }
      } finally {
        coverBusy.current = false;
      }
      return added;
    },
    [applyFixes, shareWithAlbum],
  );

  /** "Find missing covers" button in Your Library. */
  const findMissingCovers = useCallback(async () => {
    const missing = tracksRef.current.filter((t) => t.source === 'local' && !t.artwork).length;
    if (!missing) return toast.info('Every song already has a cover');
    if (!navigator.onLine) return toast.error('Connect to the internet to look up cover art.');
    if (coverBusy.current) return toast.info('Already looking up covers — they appear as they are found');
    toast.info(`Looking up ${missing} cover${missing === 1 ? '' : 's'}…`);
    const added = await fetchCovers({ force: true });
    if (added > 0) toast.success(`Found ${added} cover${added === 1 ? '' : 's'}`);
    else toast.info('No new covers found — check the song titles and artists');
  }, [fetchCovers, toast]);

  const tracksRef = useRef(tracks);
  tracksRef.current = tracks;
  const sameAlbumCover = (t) => {
    if (!t.album) return '';
    const key = `${fold(t.album)}|${fold(t.artist)}`;
    return tracksRef.current.find((o) => o.id !== t.id && o.artwork && `${fold(o.album || '')}|${fold(o.artist)}` === key)?.artwork || '';
  };
  useEffect(() => {
    if (!loading) fetchCovers();
  }, [loading, tracks, fetchCovers]);
  useEffect(() => {
    const onOnline = () => fetchCovers();
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [fetchCovers]);

  /**
   * Saves edited details (title / artist / album) for one or more songs:
   * Map<id, patch>. Everything that depends on the old name is refreshed.
   */
  const updateTracks = useCallback(
    async (patches) => {
      const fixed = new Map();
      for (const [id, patch] of patches) {
        const base = tracksRef.current.find((t) => t.id === id);
        if (!base) continue;
        const next = { ...base, ...patch };
        const renamed = next.title !== base.title || next.artist !== base.artist;
        if (renamed) {
          // Let lyrics and cover lookups run again with the new name.
          const cached = await db.get('lyrics', id).catch(() => null);
          if (cached?.status === 'none') await db.delete('lyrics', id);
          if (!next.artwork) {
            next.coverChecked = false;
            coverTried.current.delete(id);
          }
        }
        await db.put('tracks', next);
        fixed.set(id, next);
      }
      if (fixed.size) await applyFixes(fixed);
      return fixed.size;
    },
    [applyFixes],
  );

  /** Manual retry from a song's ⋯ menu. */
  const findCoverFor = useCallback(
    async (track) => {
      if (!navigator.onLine) return toast.error('Connect to the internet to look up cover art.');
      try {
        const found = await findCover(track);
        if (!found) return toast.info(`No cover found for "${track.title}"`);
        const base = tracksRef.current.find((t) => t.id === track.id) || track;
        const next = { ...base, artwork: found.artwork, album: base.album || found.album, coverChecked: true, coverCheckedAt: Date.now() };
        await db.put('tracks', next);
        await applyFixes(new Map([[track.id, next]]));
        const shared = await shareWithAlbum(found, track).catch(() => 0);
        toast.success(shared ? `Cover added to this song and ${shared} more from “${found.album}”` : 'Cover art added');
      } catch (err) {
        toast.error(err.message);
      }
    },
    [applyFixes, toast],
  );

  const savedIds = useMemo(() => new Set(tracks.map((t) => t.id)), [tracks]);
  const isSaved = useCallback((id) => savedIds.has(id), [savedIds]);

  /* ---------- songs ---------- */

  const saveTrack = useCallback(async (track) => {
    const entry = { ...track, addedAt: Date.now() };
    await db.put('tracks', entry);
    setTracks((t) => [entry, ...t.filter((x) => x.id !== entry.id)]);
  }, []);

  const removeTrack = useCallback(
    async (id) => {
      await db.delete('tracks', id);
      if (id.startsWith('local:')) {
        await db.delete('audio', id);
        await db.delete('lyrics', id);
        // A local song without its audio is unplayable, so drop it from playlists too.
        // Read playlists fresh so back-to-back removals (sync) don't undo each other.
        const all = await db.getAll('playlists');
        const changed = all.filter((p) => p.tracks.some((t) => t.id === id));
        const updated = changed.map((p) => ({ ...p, tracks: p.tracks.filter((t) => t.id !== id), updatedAt: Date.now() }));
        await Promise.all(updated.map((p) => db.put('playlists', p)));
        setPlaylists((ps) => ps.map((p) => updated.find((u) => u.id === p.id) || p));
      }
      setTracks((t) => t.filter((x) => x.id !== id));
    },
    [],
  );

  const toggleSave = useCallback(
    async (track) => {
      try {
        if (savedIds.has(track.id)) {
          await removeTrack(track.id);
          toast.info('Removed from Your Library');
        } else {
          await saveTrack(track);
          toast.success('Saved to Your Library');
        }
      } catch (err) {
        toast.error(`Could not update library: ${err.message}`);
      }
    },
    [savedIds, removeTrack, saveTrack, toast],
  );

  const storeAudio = useCallback(async (blob, meta) => {
    // Embedded tags (ID3) are far more reliable than file names, so they win.
    const [duration, tags] = await Promise.all([probeDuration(blob), readTags(blob)]);
    const track = {
      id: meta.id || `local:${uid()}`,
      source: 'local',
      artist: cleanArtistName(tags.artist || meta.artist || '') || 'Unknown artist',
      title: tags.title ? cleanSongTitle(tags.title, { artist: tags.artist, album: tags.album }) : meta.title,
      album: tags.album || '',
      artwork: tags.artwork || '',
      tagsChecked: true,
      duration,
      size: blob.size,
      mimeType: blob.type,
      origin: meta.origin,
      ...(meta.sync ? { sync: meta.sync } : {}),
      addedAt: meta.addedAt || Date.now(),
    };
    // Write the blob first so a track never exists without its audio.
    await db.put('audio', { id: track.id, blob });
    await db.put('tracks', track);
    return track;
  }, []);

  /** Imports audio files the user owns from their device into IndexedDB. */
  const importFiles = useCallback(
    async (fileList) => {
      const files = [...fileList];
      const audio = files.filter((f) => f.type.startsWith('audio/') || AUDIO_EXT.test(f.name));
      if (!audio.length) {
        toast.error('No audio files found. Supported: MP3, M4A, AAC, OGG, OPUS, WAV, FLAC.');
        return [];
      }
      navigator.storage?.persist?.().catch(() => {});
      const added = [];
      for (const file of audio) {
        try {
          added.push(await storeAudio(file, { ...metaFromName(file.name), origin: 'file' }));
        } catch (err) {
          toast.error(isQuotaError(err) ? 'Storage is full — remove some songs and try again.' : `Failed to import ${file.name}`);
          break;
        }
      }
      if (added.length) {
        setTracks((t) => [...added.reverse(), ...t]);
        toast.success(`${added.length} song${added.length > 1 ? 's' : ''} available offline`);
      }
      if (audio.length < files.length) toast.info(`${files.length - audio.length} non-audio file(s) skipped`);
      return added;
    },
    [storeAudio, toast],
  );

  /* ---------- GitHub sync ---------- */

  const [syncState, setSyncState] = useState({ status: 'idle' });
  const syncing = useRef(false);

  /**
   * Downloads songs that are new or changed in the configured GitHub folder and
   * drops synced songs that were deleted there. Already-downloaded files are
   * never fetched again, and an interrupted sync resumes where it stopped.
   */
  const syncNow = useCallback(
    async ({ quiet = false } = {}) => {
      const cfg = getSyncConfig();
      if (!cfg.repo || syncing.current) return;
      if (!navigator.onLine) {
        setSyncState({ status: 'offline' });
        return;
      }
      syncing.current = true;
      setSyncState({ status: 'checking' });
      let added = 0;
      let updated = 0;
      let removed = 0;
      try {
        const remote = await listRemoteSongs(cfg);
        const local = new Map(tracksRef.current.filter((t) => t.sync).map((t) => [t.sync.path, t]));
        const todo = remote.filter((f) => local.get(f.path)?.sync.sha !== f.sha);
        // An empty listing is far more likely a wrong folder name than "delete everything".
        const paths = new Set(remote.map((f) => f.path));
        const gone = remote.length ? [...local.values()].filter((t) => !paths.has(t.sync.path)) : [];

        if (todo.length) navigator.storage?.persist?.().catch(() => {});
        for (let i = 0; i < todo.length; i++) {
          const file = todo[i];
          const name = file.path.split('/').pop();
          setSyncState({ status: 'downloading', done: i, total: todo.length, current: name });
          const blob = await downloadSong(cfg, file);
          const prev = local.get(file.path);
          let track;
          try {
            track = await storeAudio(blob, {
              ...metaFromName(name),
              id: prev?.id || syncTrackId(file.path),
              addedAt: prev?.addedAt,
              origin: `github:${cfg.repo}`,
              sync: { path: file.path, sha: file.sha },
            });
          } catch (err) {
            throw isQuotaError(err) ? new Error('Storage on this device is full — sync stopped.') : err;
          }
          if (prev) {
            if (!track.artwork && prev.artwork) {
              track = { ...track, artwork: prev.artwork, coverChecked: true, coverCheckedAt: prev.coverCheckedAt };
              await db.put('tracks', track);
            }
            await db.delete('lyrics', track.id).catch(() => {});
            await applyFixes(new Map([[track.id, track]]));
            updated++;
          } else {
            setTracks((t) => [track, ...t.filter((x) => x.id !== track.id)]);
            added++;
          }
        }
        for (const t of gone) {
          await removeTrack(t.id);
          removed++;
        }
        setSyncConfig({ lastSync: Date.now() });
        setSyncState({ status: 'done', total: remote.length, added, updated, removed, at: Date.now() });
        const parts = [
          added && `${added} new song${added > 1 ? 's' : ''} downloaded`,
          updated && `${updated} updated`,
          removed && `${removed} removed`,
        ].filter(Boolean);
        if (parts.length) toast.success(`Synced: ${parts.join(', ')}`);
        else if (!quiet) toast.info(`Up to date — ${remote.length} song${remote.length === 1 ? '' : 's'} on this device`);
      } catch (err) {
        const offline = !navigator.onLine || err instanceof TypeError;
        setSyncState({ status: offline ? 'offline' : 'error', error: err.message, added, updated });
        if (added || updated) toast.info(`Sync paused after ${added + updated} song(s). It continues next time.`);
        if (!offline) toast.error(`Sync failed: ${err.message}`);
      } finally {
        syncing.current = false;
      }
    },
    [storeAudio, applyFixes, removeTrack, toast],
  );

  // Sync when the app opens and whenever the connection comes back.
  useEffect(() => {
    if (loading) return undefined;
    syncNow({ quiet: true });
    const onOnline = () => syncNow({ quiet: true });
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [loading, syncNow]);

  /**
   * Downloads a legally distributable audio file (e.g. Creative Commons /
   * public domain) from a direct URL. The host must allow CORS.
   */
  const importFromUrl = useCallback(
    async (url, meta = {}) => {
      let res;
      try {
        res = await fetch(url);
      } catch {
        throw new Error("Couldn't download — the server may block cross-site downloads (CORS). Download the file and import it instead.");
      }
      if (!res.ok) throw new Error(`Download failed (HTTP ${res.status}).`);
      const type = res.headers.get('content-type') || '';
      if (!type.startsWith('audio/') && !AUDIO_EXT.test(new URL(url).pathname))
        throw new Error('That link does not point to an audio file.');
      const blob = await res.blob();
      navigator.storage?.persist?.().catch(() => {});
      const name = decodeURIComponent(new URL(url).pathname.split('/').pop() || 'Downloaded track');
      const fallback = metaFromName(name);
      try {
        const track = await storeAudio(blob, {
          title: meta.title || fallback.title,
          artist: meta.artist || fallback.artist,
          origin: url,
        });
        setTracks((t) => [track, ...t]);
        return track;
      } catch (err) {
        throw new Error(isQuotaError(err) ? 'Storage is full.' : err.message);
      }
    },
    [storeAudio],
  );

  const getAudioBlob = useCallback(async (id) => (await db.get('audio', id))?.blob, []);

  /* ---------- playlists ---------- */

  const persistPlaylist = useCallback(async (playlist) => {
    await db.put('playlists', playlist);
    setPlaylists((ps) => (ps.some((p) => p.id === playlist.id) ? ps.map((p) => (p.id === playlist.id ? playlist : p)) : [...ps, playlist]));
    return playlist;
  }, []);

  const createPlaylist = useCallback(
    (name, firstTrack) =>
      persistPlaylist({
        id: uid(),
        name: name.trim() || `My Playlist #${playlists.length + 1}`,
        description: '',
        tracks: firstTrack ? [firstTrack] : [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }),
    [persistPlaylist, playlists.length],
  );

  const updatePlaylist = useCallback(
    (id, patch) => {
      const p = playlists.find((x) => x.id === id);
      if (!p) return null;
      return persistPlaylist({ ...p, ...patch, updatedAt: Date.now() });
    },
    [playlists, persistPlaylist],
  );

  const deletePlaylist = useCallback(async (id) => {
    await db.delete('playlists', id);
    setPlaylists((ps) => ps.filter((p) => p.id !== id));
  }, []);

  const addToPlaylist = useCallback(
    async (id, track) => {
      const p = playlists.find((x) => x.id === id);
      if (!p) return;
      if (p.tracks.some((t) => t.id === track.id)) {
        toast.info(`Already in "${p.name}"`);
        return;
      }
      await updatePlaylist(id, { tracks: [...p.tracks, track] });
      toast.success(`Added to "${p.name}"`);
    },
    [playlists, updatePlaylist, toast],
  );

  const removeFromPlaylist = useCallback(
    (id, trackId) => {
      const p = playlists.find((x) => x.id === id);
      if (p) return updatePlaylist(id, { tracks: p.tracks.filter((t) => t.id !== trackId) });
    },
    [playlists, updatePlaylist],
  );

  const moveInPlaylist = useCallback(
    (id, from, to) => {
      const p = playlists.find((x) => x.id === id);
      if (!p || to < 0 || to >= p.tracks.length) return;
      const next = [...p.tracks];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return updatePlaylist(id, { tracks: next });
    },
    [playlists, updatePlaylist],
  );

  /* ---------- recently played ---------- */

  const recordPlay = useCallback((track) => {
    setRecent((r) => {
      const next = [track, ...r.filter((t) => t.id !== track.id)].slice(0, 24);
      saveJSON(RECENT_KEY, next);
      return next;
    });
  }, []);

  const clearAll = useCallback(async () => {
    await Promise.all(STORES.map((s) => db.clear(s)));
    saveJSON(RECENT_KEY, []);
    setTracks([]);
    setPlaylists([]);
    setRecent([]);
  }, []);

  const value = {
    loading,
    tracks,
    playlists,
    recent,
    isSaved,
    toggleSave,
    removeTrack,
    findCoverFor,
    findMissingCovers,
    updateTracks,
    importFiles,
    importFromUrl,
    syncNow,
    syncState,
    getAudioBlob,
    createPlaylist,
    updatePlaylist,
    deletePlaylist,
    addToPlaylist,
    removeFromPlaylist,
    moveInPlaylist,
    recordPlay,
    clearAll,
  };

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}
