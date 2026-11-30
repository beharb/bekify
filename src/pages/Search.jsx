import { useEffect, useMemo, useRef, useState } from 'react';
import { useLibrary } from '../context/LibraryContext.jsx';
import { getApiKey } from '../lib/settings.js';
import { searchArtists, searchSongs } from '../lib/youtube.js';
import { useAsync, useOnline } from '../lib/hooks.js';
import { navigate } from '../lib/router.js';
import TrackList from '../components/TrackList.jsx';
import Card from '../components/Card.jsx';
import { EmptyState, ErrorState, SkeletonCards, SkeletonRows } from '../components/States.jsx';
import { CloseIcon, SearchIcon, WifiOffIcon } from '../components/Icons.jsx';

const GENRES = [
  ['Pop', '#148a08'], ['Hip-Hop', '#ba5d07'], ['Rock', '#e91429'], ['Electronic', '#0d73ec'],
  ['Lo-fi', '#477d95'], ['Jazz', '#8d67ab'], ['Classical', '#7d4b32'], ['R&B', '#dc148c'],
  ['Latin', '#e1118c'], ['Indie', '#608108'], ['K-Pop', '#d84000'], ['Metal', '#535353'],
];

export default function Search({ route }) {
  const q = route.params.get('q') || '';
  const tab = route.params.get('type') || 'songs';
  const [text, setText] = useState(q);
  const inputRef = useRef(null);
  const online = useOnline();
  const lib = useLibrary();
  const hasKey = !!getApiKey();

  useEffect(() => setText(q), [q]);
  useEffect(() => {
    if (!q) inputRef.current?.focus();
  }, [q]);

  // Debounce typing -> URL (the URL is the single source of truth for the query).
  useEffect(() => {
    if (text.trim() === q) return;
    const id = setTimeout(() => {
      const params = new URLSearchParams({ q: text.trim() });
      if (tab !== 'songs') params.set('type', tab);
      navigate(`/search?${text.trim() ? params : ''}`);
    }, 600);
    return () => clearTimeout(id);
  }, [text, q, tab]);

  const results = useAsync(() => {
    if (!q || !hasKey || !online) return null;
    return tab === 'artists' ? searchArtists(q) : searchSongs(q);
  }, [q, tab, hasKey, online]);

  // Library matches work offline and cost no API quota.
  const libraryHits = useMemo(() => {
    if (!q) return [];
    const needle = q.toLowerCase();
    return lib.tracks.filter((t) => `${t.title} ${t.artist}`.toLowerCase().includes(needle)).slice(0, 5);
  }, [q, lib.tracks]);

  const setTab = (t) => navigate(`/search?q=${encodeURIComponent(q)}${t === 'songs' ? '' : `&type=${t}`}`);

  return (
    <div className="page">
      <form
        className="searchbar"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          navigate(`/search?q=${encodeURIComponent(text.trim())}${tab === 'songs' ? '' : `&type=${tab}`}`);
        }}
      >
        <SearchIcon size={20} />
        <input
          ref={inputRef}
          type="search"
          placeholder="What do you want to listen to?"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="Search songs and artists"
        />
        {text && (
          <button type="button" className="icon-btn" onClick={() => setText('')} aria-label="Clear search">
            <CloseIcon size={18} />
          </button>
        )}
      </form>

      {!q && (
        <>
          <h2 className="section-title">Browse all</h2>
          <div className="genre-grid">
            {GENRES.map(([name, color]) => (
              <a key={name} className="genre genre--big" style={{ background: color }} href={`#/search?q=${encodeURIComponent(`${name} hits`)}`}>
                {name}
              </a>
            ))}
          </div>
        </>
      )}

      {q && (
        <>
          <div className="chips" role="tablist">
            {['songs', 'artists'].map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} className={`chip ${tab === t ? 'is-active' : ''}`} onClick={() => setTab(t)}>
                {t === 'songs' ? 'Songs' : 'Artists'}
              </button>
            ))}
          </div>

          {libraryHits.length > 0 && (
            <section className="shelf">
              <h2 className="section-title">In your library</h2>
              <TrackList tracks={libraryHits} showHeader={false} offline={!online} />
            </section>
          )}

          {!online && (
            <EmptyState icon={<WifiOffIcon size={40} />} title="You're offline">
              YouTube search needs a connection. Songs you downloaded are still in Your Library.
            </EmptyState>
          )}
          {online && !hasKey && (
            <EmptyState title="YouTube search isn't set up" action={<a className="btn btn--primary" href="#/settings">Add API key</a>}>
              Add a YouTube Data API key in Settings to search YouTube.
            </EmptyState>
          )}

          {results.loading && online && hasKey && (tab === 'artists' ? <SkeletonCards /> : <SkeletonRows />)}
          {results.error && <ErrorState error={results.error} onRetry={results.retry} />}

          {results.data && tab === 'songs' && (
            <section className="shelf">
              <h2 className="section-title">Songs</h2>
              {results.data.length ? (
                <TrackList tracks={results.data} />
              ) : (
                <EmptyState title={`No results for "${q}"`}>Check the spelling or try different keywords.</EmptyState>
              )}
            </section>
          )}

          {results.data && tab === 'artists' && (
            <section className="shelf">
              <h2 className="section-title">Artists</h2>
              {results.data.length ? (
                <div className="card-grid">
                  {results.data.map((a) => (
                    <Card key={a.id} title={a.name} subtitle="Artist" artwork={a.artwork} round onOpen={() => navigate(`/artist/${a.id}`)} />
                  ))}
                </div>
              ) : (
                <EmptyState title={`No artists found for "${q}"`} />
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
