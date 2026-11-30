import { useMemo, useState } from 'react';
import { useLibrary } from '../context/LibraryContext.jsx';
import { usePlayer } from '../context/PlayerContext.jsx';
import { useOnline } from '../lib/hooks.js';
import { formatBytes } from '../lib/format.js';
import { navigate } from '../lib/router.js';
import TrackList from '../components/TrackList.jsx';
import ImportPanel from '../components/ImportPanel.jsx';
import CleanupModal from '../components/CleanupModal.jsx';
import SyncStatus from '../components/SyncStatus.jsx';
import { EmptyState, Spinner } from '../components/States.jsx';
import { EditIcon, LibraryIcon, MusicIcon, PlayIcon, ShuffleIcon } from '../components/Icons.jsx';

const FILTERS = [
  ['all', 'All'],
  ['local', 'Downloaded'],
  ['youtube', 'Saved from YouTube'],
];

const SORTS = {
  recent: (a, b) => b.addedAt - a.addedAt,
  title: (a, b) => a.title.localeCompare(b.title),
  artist: (a, b) => a.artist.localeCompare(b.artist),
};

export default function Library({ route }) {
  const lib = useLibrary();
  const player = usePlayer();
  const online = useOnline();
  const filter = route.params.get('filter') || 'all';
  const [sort, setSort] = useState('recent');
  const [query, setQuery] = useState('');
  const [cleaning, setCleaning] = useState(false);
  const hasLocal = lib.tracks.some((t) => t.source === 'local');

  const list = useMemo(() => {
    const needle = query.toLowerCase();
    return lib.tracks
      .filter((t) => filter === 'all' || t.source === filter)
      .filter((t) => !needle || `${t.title} ${t.artist}`.toLowerCase().includes(needle))
      .sort(SORTS[sort]);
  }, [lib.tracks, filter, sort, query]);

  const playable = online ? list : list.filter((t) => t.source === 'local');
  const offlineBytes = lib.tracks.reduce((n, t) => n + (t.size || 0), 0);

  if (lib.loading) return <Spinner />;

  return (
    <div className="page">
      <header className="page__header">
        <h1 className="page__title">Your Library</h1>
        <p className="muted small">
          {lib.tracks.length} songs · {formatBytes(offlineBytes)} stored on this device
        </p>
        <SyncStatus />
      </header>

      <ImportPanel />

      <div className="toolbar">
        <div className="chips" role="tablist">
          {FILTERS.map(([key, label]) => (
            <button
              key={key}
              role="tab"
              aria-selected={filter === key}
              className={`chip ${filter === key ? 'is-active' : ''}`}
              onClick={() => navigate(key === 'all' ? '/library' : `/library?filter=${key}`)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="toolbar__right">
          <input className="input input--small" type="search" placeholder="Filter" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Filter library" />
          <select className="input input--small" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort">
            <option value="recent">Recently added</option>
            <option value="title">Title</option>
            <option value="artist">Artist</option>
          </select>
        </div>
      </div>

      {list.length > 0 && (
        <div className="actions-bar">
          <button className="play-btn play-btn--big" disabled={!playable.length} onClick={() => player.playTrack(playable[0], playable)} aria-label="Play all">
            <PlayIcon size={24} />
          </button>
          <button
            className="icon-btn"
            aria-label="Shuffle all"
            disabled={!playable.length}
            onClick={() => {
              if (!player.shuffle) player.toggleShuffle();
              player.playTrack(playable[Math.floor(Math.random() * playable.length)], playable);
            }}
          >
            <ShuffleIcon size={26} />
          </button>
          {hasLocal && (
            <button className="btn btn--outline btn--small" onClick={() => setCleaning(true)}>
              <EditIcon size={14} /> Clean up titles
            </button>
          )}
          {lib.tracks.some((t) => t.source === 'local' && !t.artwork) && (
            <button className="btn btn--outline btn--small" onClick={lib.findMissingCovers} disabled={!online}>
              <MusicIcon size={14} /> Find missing covers
            </button>
          )}
          {!online && <span className="pill">Offline — showing downloadable songs only as playable</span>}
        </div>
      )}

      {list.length ? (
        <TrackList tracks={list} offline={!online} />
      ) : (
        <EmptyState icon={<LibraryIcon size={40} />} title={lib.tracks.length ? 'Nothing matches this filter' : 'Your library is empty'}>
          {lib.tracks.length
            ? 'Try another filter or search term.'
            : 'Tap ♥ on any YouTube song to save it here, or import audio files to listen offline.'}
        </EmptyState>
      )}
      {cleaning && <CleanupModal onClose={() => setCleaning(false)} />}
    </div>
  );
}
