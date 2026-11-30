import { useEffect, useMemo, useRef, useState } from 'react';
import { usePlayer } from '../context/PlayerContext.jsx';
import { useLyrics, searchLyrics } from '../lib/lyrics.js';
import { colorFor, formatTime } from '../lib/format.js';
import { EmptyState } from '../components/States.jsx';
import { MicIcon } from '../components/Icons.jsx';

const LEAD = 0.25; // highlight a line slightly early so it feels in sync

export default function Lyrics() {
  const player = usePlayer();
  const track = player.current;
  const lyrics = useLyrics(track);
  const [searching, setSearching] = useState(false);

  if (!track) {
    return (
      <div className="page">
        <EmptyState icon={<MicIcon size={40} />} title="Play a song to see its lyrics" />
      </div>
    );
  }

  const { status, entry } = lyrics;
  const showSearch = searching || status === 'none';

  return (
    <div className="lyrics" style={{ '--lyrics-bg': colorFor(track.id) }}>
      <header className="lyrics__header">
        <span className="eyebrow">Lyrics</span>
        <h1>{track.title}</h1>
        <p>{track.artist}</p>
      </header>

      {status === 'loading' && (
        <div className="lyrics__lines" aria-busy="true">
          {[70, 55, 80, 40, 65, 50].map((w, i) => (
            <div key={i} className="skeleton lyrics__skeleton" style={{ width: `${w}%` }} />
          ))}
        </div>
      )}

      {status === 'error' && (
        <div className="lyrics__message">
          <h2>Couldn't load lyrics</h2>
          <p>{lyrics.error.message}</p>
          <button className="btn btn--light" onClick={lyrics.retry}>Try again</button>
        </div>
      )}

      {status === 'found' && entry.instrumental && (
        <div className="lyrics__message"><h2>♪ Instrumental ♪</h2></div>
      )}

      {status === 'found' && !entry.instrumental && !searching &&
        (entry.synced?.length ? (
          <SyncedLyrics lines={entry.synced} offset={entry.offset || 0} player={player} />
        ) : (
          <div className="lyrics__lines lyrics__lines--plain">
            {entry.plain.split('\n').map((l, i) => (
              <p key={i} className="lyrics__line is-past">{l || ' '}</p>
            ))}
            <p className="lyrics__note">
              {entry.lengthMismatch
                ? "Showing lyrics from a different version of this song, so they can't follow along."
                : "These lyrics aren't synced to the song yet."}
            </p>
          </div>
        ))}

      {showSearch && (
        <LyricsSearch
          track={track}
          notFound={status === 'none'}
          onPick={(r) => {
            lyrics.choose(r);
            setSearching(false);
          }}
          onCancel={status === 'found' ? () => setSearching(false) : null}
        />
      )}

      <footer className="lyrics__footer">
        {status === 'found' && entry.synced?.length > 0 && !searching && (
          <div className="lyrics__offset" role="group" aria-label="Lyrics timing">
            <span>Timing</span>
            <button className="chip" onClick={() => lyrics.setOffset((entry.offset || 0) - 0.5)} aria-label="Show lyrics earlier">−0.5s</button>
            <span className="lyrics__offset-value">{(entry.offset || 0) > 0 ? '+' : ''}{(entry.offset || 0).toFixed(1)}s</span>
            <button className="chip" onClick={() => lyrics.setOffset((entry.offset || 0) + 0.5)} aria-label="Show lyrics later">+0.5s</button>
            {!!entry.offset && <button className="chip" onClick={() => lyrics.setOffset(0)}>Reset</button>}
          </div>
        )}
        {status === 'found' && !searching && (
          <p>
            Matched “{entry.match.trackName}” by {entry.match.artistName}.{' '}
            <button className="link-btn" onClick={() => setSearching(true)}>Wrong lyrics?</button>
          </p>
        )}
        <p>
          Lyrics provided by <a href="https://lrclib.net" target="_blank" rel="noreferrer">LRCLIB</a>
        </p>
      </footer>
    </div>
  );
}

function SyncedLyrics({ lines, offset, player }) {
  const activeRef = useRef(null);
  const pauseUntil = useRef(0);
  // Positive offset = lyrics appear later; LRC times are shifted by it.
  const t = player.position - offset + LEAD;

  const active = useMemo(() => {
    let i = -1;
    for (let k = 0; k < lines.length && lines[k].time <= t; k++) i = k;
    return i;
  }, [lines, t]);

  useEffect(() => {
    if (Date.now() < pauseUntil.current) return;
    activeRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [active]);

  // If the user scrolls by hand, stop auto-scrolling for a few seconds (like Spotify).
  const holdScroll = () => {
    pauseUntil.current = Date.now() + 4000;
  };

  return (
    <div className="lyrics__lines" onWheel={holdScroll} onTouchMove={holdScroll}>
      {lines.map((line, i) => (
        <button
          key={i}
          ref={i === active ? activeRef : null}
          className={`lyrics__line ${i === active ? 'is-active' : i < active ? 'is-past' : ''}`}
          onClick={() => {
            pauseUntil.current = 0;
            player.seek(Math.max(0, line.time + offset));
            if (!player.isPlaying) player.play();
          }}
          title={`Jump to ${formatTime(line.time + offset)}`}
        >
          {line.text || '♪'}
        </button>
      ))}
    </div>
  );
}

function LyricsSearch({ track, notFound, onPick, onCancel }) {
  const initial = `${/unknown artist/i.test(track.artist) ? '' : track.artist} ${track.title}`.trim();
  const [q, setQ] = useState(initial);
  const [state, setState] = useState({ loading: false, results: null, error: null });

  const run = async (e) => {
    e?.preventDefault();
    if (!q.trim()) return;
    setState({ loading: true, results: null, error: null });
    try {
      const results = (await searchLyrics(q.trim())).filter((r) => r.syncedLyrics || r.plainLyrics).slice(0, 10);
      setState({ loading: false, results, error: null });
    } catch (error) {
      setState({ loading: false, results: null, error });
    }
  };

  return (
    <div className="lyrics__search">
      {notFound && (
        <div className="lyrics__message">
          <h2>No lyrics found for this song</h2>
          <p>YouTube titles can be messy — try searching with a cleaner song name.</p>
        </div>
      )}
      <form className="lyrics__form" onSubmit={run}>
        <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Artist and song title" aria-label="Search lyrics" />
        <button className="btn btn--light" disabled={state.loading || !navigator.onLine}>
          {state.loading ? 'Searching…' : 'Search lyrics'}
        </button>
        {onCancel && <button type="button" className="btn btn--ghost" onClick={onCancel}>Cancel</button>}
      </form>
      {state.error && <p className="form__error">{state.error.message}</p>}
      {state.results?.length === 0 && <p>No matches. Try fewer words.</p>}
      {state.results?.length > 0 && (
        <ul className="lyrics__results">
          {state.results.map((r) => (
            <li key={r.id}>
              <button onClick={() => onPick(r)}>
                <span>
                  <strong>{r.trackName}</strong>
                  <span className="small">{r.artistName}{r.albumName ? ` · ${r.albumName}` : ''}</span>
                </span>
                <span className="lyrics__result-meta">
                  {r.duration ? formatTime(r.duration) : ''}
                  <span className={`pill ${r.syncedLyrics ? 'pill--green' : ''}`}>{r.syncedLyrics ? 'Synced' : 'Plain'}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
