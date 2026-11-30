import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { loadIframeApi } from '../lib/youtube.js';
import { loadJSON, saveJSON } from '../lib/settings.js';
import { useLibrary } from './LibraryContext.jsx';
import { useToast } from './ToastContext.jsx';

/**
 * One player, two engines:
 *  - "youtube": the official YouTube IFrame Player (streams, never downloads)
 *  - "local":   an HTMLAudioElement fed with Blobs from IndexedDB (offline)
 * The UI only talks to this context, so it never cares which engine is active.
 */
const PlayerContext = createContext(null);
export const usePlayer = () => useContext(PlayerContext);

const YT_ERRORS = {
  2: 'Invalid video id.',
  5: 'This video cannot be played in the browser.',
  100: 'This video was removed or is private.',
  101: 'The owner does not allow this video to be embedded.',
  150: 'The owner does not allow this video to be embedded.',
};

export function PlayerProvider({ children }) {
  const toast = useToast();
  const { getAudioBlob, recordPlay, tracks: libraryTracks } = useLibrary();

  const [queue, setQueue] = useState([]);
  const [index, setIndex] = useState(-1);
  const [loadKey, setLoadKey] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(() => loadJSON('tunebox.volume', 0.8));
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(() => loadJSON('tunebox.shuffle', false));
  const [repeat, setRepeat] = useState(() => loadJSON('tunebox.repeat', 'off')); // off | all | one

  const current = queue[index] || null;

  const [audio] = useState(() => new Audio());
  const ytRef = useRef(null);
  const ytPromiseRef = useRef(null);
  const ytHostRef = useRef(null);
  const objectUrlRef = useRef(null);
  const historyRef = useRef([]);

  // Event handlers registered once (audio / YT) read fresh state through this ref.
  const latest = useRef({});
  latest.current = { queue, index, shuffle, repeat, current, volume, muted, position };

  /* ---------------- navigation ---------------- */

  const playAt = useCallback((i) => {
    setIndex(i);
    setLoadKey((k) => k + 1);
  }, []);

  const playTrack = useCallback(
    (track, list) => {
      const q = list?.length ? list : [track];
      const i = Math.max(0, q.findIndex((t) => t.id === track.id));
      setQueue(q);
      historyRef.current = [];
      playAt(i);
    },
    [playAt],
  );

  const next = useCallback(
    (auto = false) => {
      const { queue: q, index: i, shuffle: sh, repeat: rp } = latest.current;
      if (!q.length) return;
      let ni;
      if (sh && q.length > 1) {
        do ni = Math.floor(Math.random() * q.length);
        while (ni === i);
      } else {
        ni = i + 1;
      }
      if (ni >= q.length) {
        if (rp === 'all' || !auto) ni = 0;
        else {
          setIsPlaying(false);
          return;
        }
      }
      historyRef.current.push(i);
      playAt(ni);
    },
    [playAt],
  );

  const seek = useCallback(
    (sec) => {
      const track = latest.current.current;
      if (!track) return;
      if (track.source === 'youtube') ytRef.current?.seekTo?.(sec, true);
      else audio.currentTime = sec;
      setPosition(sec);
    },
    [audio],
  );

  const previous = useCallback(() => {
    const { queue: q, index: i, shuffle: sh, repeat: rp, position: pos } = latest.current;
    if (!q.length) return;
    if (pos > 3) return seek(0);
    if (sh && historyRef.current.length) return playAt(historyRef.current.pop());
    if (i > 0) return playAt(i - 1);
    if (rp === 'all') return playAt(q.length - 1);
    seek(0);
  }, [playAt, seek]);

  const play = useCallback(() => {
    const track = latest.current.current;
    if (!track) return;
    if (track.source === 'youtube') ytRef.current?.playVideo?.();
    else audio.play().catch(() => {});
  }, [audio]);

  const pause = useCallback(() => {
    const track = latest.current.current;
    if (track?.source === 'youtube') ytRef.current?.pauseVideo?.();
    else audio.pause();
  }, [audio]);

  const togglePlay = useCallback(() => (isPlaying ? pause() : play()), [isPlaying, pause, play]);

  const handleEnded = useCallback(() => {
    if (latest.current.repeat === 'one') {
      seek(0);
      play();
    } else next(true);
  }, [next, play, seek]);

  /* ---------------- queue ---------------- */

  const addToQueue = useCallback(
    (track) => {
      if (!latest.current.current) return playTrack(track);
      setQueue((q) => [...q, track]);
      toast.info('Added to queue');
    },
    [playTrack, toast],
  );

  const playNext = useCallback(
    (track) => {
      if (!latest.current.current) return playTrack(track);
      setQueue((q) => {
        const i = latest.current.index;
        return [...q.slice(0, i + 1), track, ...q.slice(i + 1)];
      });
      toast.info('Playing next');
    },
    [playTrack, toast],
  );

  const removeFromQueue = useCallback((qi) => {
    const i = latest.current.index;
    if (qi === i) return;
    setQueue((q) => q.filter((_, k) => k !== qi));
    if (qi < i) setIndex(i - 1);
  }, []);

  // When a library song gets new details (e.g. cover art found), refresh its queued copy.
  useEffect(() => {
    const byId = new Map(libraryTracks.map((t) => [t.id, t]));
    setQueue((q) => {
      let changed = false;
      const next = q.map((t) => {
        const lib = byId.get(t.id);
        if (lib && (lib.artwork !== t.artwork || lib.title !== t.title || lib.artist !== t.artist)) {
          changed = true;
          return { ...t, title: lib.title, artist: lib.artist, artwork: lib.artwork, album: lib.album };
        }
        return t;
      });
      return changed ? next : q;
    });
  }, [libraryTracks]);

  /* ---------------- YouTube engine ---------------- */

  const handlers = useRef({});
  handlers.current = {
    onYtState(state) {
      const YTS = window.YT?.PlayerState || {};
      if (latest.current.current?.source !== 'youtube') return;
      if (state === YTS.PLAYING) {
        setIsPlaying(true);
        setBuffering(false);
        setDuration(ytRef.current.getDuration() || 0);
      } else if (state === YTS.PAUSED) setIsPlaying(false);
      else if (state === YTS.BUFFERING) setBuffering(true);
      else if (state === YTS.ENDED) {
        setIsPlaying(false);
        handleEnded();
      }
    },
    onYtError(code) {
      setBuffering(false);
      setIsPlaying(false);
      toast.error(`${YT_ERRORS[code] || 'Playback error.'} Skipping…`);
      setTimeout(() => next(true), 1200);
    },
  };

  const ensureYT = useCallback(() => {
    if (ytPromiseRef.current) return ytPromiseRef.current;
    ytPromiseRef.current = loadIframeApi()
      .then(
        (YT) =>
          new Promise((resolve, reject) => {
            const host = ytHostRef.current;
            if (!host) return reject(new Error('Video panel is not mounted.'));
            const el = document.createElement('div');
            host.replaceChildren(el);
            const player = new YT.Player(el, {
              width: '100%',
              height: '100%',
              playerVars: { playsinline: 1, rel: 0, modestbranding: 1, origin: window.location.origin },
              events: {
                onReady: () => {
                  ytRef.current = player;
                  const { volume: v, muted: m } = latest.current;
                  player.setVolume(Math.round((m ? 0 : v) * 100));
                  resolve(player);
                },
                onStateChange: (e) => handlers.current.onYtState(e.data),
                onError: (e) => handlers.current.onYtError(e.data),
              },
            });
          }),
      )
      .catch((err) => {
        ytPromiseRef.current = null;
        throw err;
      });
    return ytPromiseRef.current;
  }, []);

  // Poll progress while a YouTube video plays (the IFrame API has no timeupdate event).
  useEffect(() => {
    if (!isPlaying || current?.source !== 'youtube') return;
    const t = setInterval(() => {
      const p = ytRef.current;
      if (!p?.getCurrentTime) return;
      setPosition(p.getCurrentTime());
      setDuration(p.getDuration() || 0);
    }, 250); // 4×/s keeps synced lyrics tight
    return () => clearInterval(t);
  }, [isPlaying, current?.source]);

  /* ---------------- local audio engine ---------------- */

  useEffect(() => {
    const on = (ev, fn) => audio.addEventListener(ev, fn);
    const off = (ev, fn) => audio.removeEventListener(ev, fn);
    const evs = {
      play: () => setIsPlaying(true),
      pause: () => setIsPlaying(false),
      playing: () => setBuffering(false),
      waiting: () => setBuffering(true),
      timeupdate: () => setPosition(audio.currentTime),
      durationchange: () => Number.isFinite(audio.duration) && setDuration(audio.duration),
      ended: () => handlers.current.onAudioEnded(),
      error: () => {
        if (!audio.src) return;
        setBuffering(false);
        toast.error('This audio file could not be decoded by your browser.');
      },
    };
    Object.entries(evs).forEach(([k, f]) => on(k, f));
    return () => Object.entries(evs).forEach(([k, f]) => off(k, f));
  }, [audio, toast]);
  handlers.current.onAudioEnded = handleEnded;

  /* ---------------- load the current track ---------------- */

  useEffect(() => {
    const track = latest.current.current;
    if (!track) return;
    let cancelled = false;
    setPosition(0);
    setDuration(track.duration || 0);
    setBuffering(true);
    recordPlay(track);

    (async () => {
      try {
        if (track.source === 'youtube') {
          audio.pause();
          if (!navigator.onLine) throw new Error('You are offline — YouTube songs need an internet connection.');
          const player = await ensureYT();
          if (!cancelled) player.loadVideoById(track.videoId);
        } else {
          ytRef.current?.stopVideo?.();
          const blob = await getAudioBlob(track.id);
          if (cancelled) return;
          if (!blob) throw new Error('The audio for this song is missing from storage.');
          if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
          objectUrlRef.current = URL.createObjectURL(blob);
          audio.src = objectUrlRef.current;
          await audio.play();
        }
      } catch (err) {
        if (cancelled) return;
        setBuffering(false);
        setIsPlaying(false);
        if (err?.name === 'NotAllowedError') return; // autoplay blocked; user presses play
        if (err?.name === 'AbortError') return; // superseded by another load
        toast.error(err?.message || 'Playback failed.');
      }
    })();
    return () => {
      cancelled = true;
    };
    // Re-run only when a new load is requested (loadKey), not on every state change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadKey]);

  /* ---------------- volume / prefs ---------------- */

  useEffect(() => {
    const v = muted ? 0 : volume;
    audio.volume = v;
    ytRef.current?.setVolume?.(Math.round(v * 100));
    saveJSON('tunebox.volume', volume);
  }, [audio, volume, muted]);

  useEffect(() => {
    saveJSON('tunebox.shuffle', shuffle);
  }, [shuffle]);
  useEffect(() => {
    saveJSON('tunebox.repeat', repeat);
  }, [repeat]);

  const setVolume = useCallback((v) => {
    setVolumeState(Math.min(1, Math.max(0, v)));
    if (v > 0) setMuted(false);
  }, []);

  const cycleRepeat = useCallback(() => setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off')), []);

  /* ---------------- OS integration ---------------- */

  useEffect(() => {
    document.title = current ? `${current.title} • ${current.artist} — Bekify` : 'Bekify';
    if (!('mediaSession' in navigator) || !current) return;
    navigator.mediaSession.metadata = new window.MediaMetadata({
      title: current.title,
      artist: current.artist,
      artwork: current.artwork ? [{ src: current.artwork, sizes: '480x360' }] : [],
    });
    const actions = { play, pause, previoustrack: previous, nexttrack: () => next() };
    Object.entries(actions).forEach(([a, fn]) => {
      try {
        navigator.mediaSession.setActionHandler(a, fn);
      } catch { /* unsupported action */ }
    });
  }, [current, play, pause, previous, next]);

  // Keyboard shortcuts: Space = play/pause, Shift+←/→ = prev/next.
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest('input, textarea, select, [contenteditable]')) return;
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.shiftKey && e.key === 'ArrowRight') next();
      else if (e.shiftKey && e.key === 'ArrowLeft') previous();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePlay, next, previous]);

  const value = {
    queue,
    index,
    current,
    isPlaying,
    buffering,
    position,
    duration,
    volume,
    muted,
    shuffle,
    repeat,
    ytHostRef,
    playTrack,
    playAt,
    togglePlay,
    play,
    pause,
    next: () => next(false),
    previous,
    seek,
    setVolume,
    toggleMute: () => setMuted((m) => !m),
    toggleShuffle: () => setShuffle((s) => !s),
    cycleRepeat,
    addToQueue,
    playNext,
    removeFromQueue,
  };

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}
