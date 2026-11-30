import { useLibrary } from '../context/LibraryContext.jsx';
import { usePlayer } from '../context/PlayerContext.jsx';
import { getApiKey } from '../lib/settings.js';
import { trendingMusic } from '../lib/youtube.js';
import { useAsync, useOnline } from '../lib/hooks.js';
import { navigate } from '../lib/router.js';
import Card, { Shelf } from '../components/Card.jsx';
import Artwork from '../components/Artwork.jsx';
import { ErrorState, SkeletonCards } from '../components/States.jsx';
import { PlayIcon } from '../components/Icons.jsx';

const MOODS = [
  ['Chill', '#1e3264'], ['Workout', '#e8115b'], ['Focus', '#477d95'], ['Party', '#af2896'],
  ['Hip-Hop', '#ba5d07'], ['Pop', '#148a08'], ['Rock', '#e91429'], ['Jazz', '#8d67ab'],
];

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export default function Home() {
  const lib = useLibrary();
  const player = usePlayer();
  const online = useOnline();
  const hasKey = !!getApiKey();
  const trending = useAsync(() => (hasKey && online ? trendingMusic() : null), [hasKey, online]);

  const offline = lib.tracks.filter((t) => t.source === 'local');
  const quick = [
    ...lib.playlists.slice(0, 3).map((p) => ({ key: p.id, title: p.name, art: p.tracks[0]?.artwork, seed: p.id, open: () => navigate(`/playlist/${p.id}`) })),
    ...lib.recent.slice(0, 6).map((t) => ({ key: t.id, title: t.title, art: t.artwork, seed: t.id, play: () => player.playTrack(t, lib.recent) })),
  ].slice(0, 6);

  const isPlayingTrack = (t) => player.current?.id === t.id && player.isPlaying;

  return (
    <div className="page page--home">
      <h1 className="page__title">{greeting()}</h1>

      {quick.length > 0 && (
        <div className="quick-grid">
          {quick.map((q) => (
            <button key={q.key} className="quick" onClick={q.open || q.play}>
              <Artwork src={q.art} seed={q.seed} className="quick__art" />
              <span className="quick__title">{q.title}</span>
              <span className="quick__play"><PlayIcon size={16} /></span>
            </button>
          ))}
        </div>
      )}

      {!hasKey && (
        <div className="callout">
          <div>
            <h2>Connect YouTube to search millions of songs</h2>
            <p className="muted">
              Bekify uses the official YouTube Data API. Add a free API key in Settings — it stays in your browser.
              Meanwhile you can import your own audio files in Your Library.
            </p>
          </div>
          <div className="row-gap">
            <a className="btn btn--primary" href="#/settings">Add API key</a>
            <a className="btn btn--outline" href="#/library">Import music</a>
          </div>
        </div>
      )}

      {lib.recent.length > 0 && (
        <Shelf title="Recently played">
          {lib.recent.slice(0, 12).map((t) => (
            <Card
              key={t.id}
              title={t.title}
              subtitle={t.artist}
              artwork={t.artwork}
              seed={t.id}
              playing={isPlayingTrack(t)}
              onPlay={() => (player.current?.id === t.id ? player.togglePlay() : player.playTrack(t, lib.recent))}
            />
          ))}
        </Shelf>
      )}

      {hasKey && online && (
        <>
          {trending.loading && (
            <section className="shelf">
              <header className="shelf__header"><h2>Trending music</h2></header>
              <SkeletonCards />
            </section>
          )}
          {trending.error && <ErrorState error={trending.error} onRetry={trending.retry} />}
          {trending.data?.length > 0 && (
            <Shelf title="Trending music">
              {trending.data.map((t) => (
                <Card
                  key={t.id}
                  title={t.title}
                  subtitle={t.artist}
                  artwork={t.artwork}
                  playing={isPlayingTrack(t)}
                  onPlay={() => (player.current?.id === t.id ? player.togglePlay() : player.playTrack(t, trending.data))}
                />
              ))}
            </Shelf>
          )}
        </>
      )}

      {lib.playlists.length > 0 && (
        <Shelf title="Your playlists" action={<a className="link-muted" href="#/playlists">Show all</a>}>
          {lib.playlists.map((p) => (
            <Card
              key={p.id}
              title={p.name}
              subtitle={`${p.tracks.length} songs`}
              mosaic={p.tracks.map((t) => t.artwork).filter(Boolean)}
              seed={p.id}
              onOpen={() => navigate(`/playlist/${p.id}`)}
              onPlay={p.tracks.length ? () => player.playTrack(p.tracks[0], p.tracks) : undefined}
            />
          ))}
        </Shelf>
      )}

      {offline.length > 0 && (
        <Shelf title="Available offline" action={<a className="link-muted" href="#/library?filter=local">Show all</a>}>
          {offline.slice(0, 12).map((t) => (
            <Card
              key={t.id}
              title={t.title}
              subtitle={t.artist}
              seed={t.id}
              playing={isPlayingTrack(t)}
              onPlay={() => (player.current?.id === t.id ? player.togglePlay() : player.playTrack(t, offline))}
            />
          ))}
        </Shelf>
      )}

      {hasKey && (
        <section className="shelf">
          <header className="shelf__header"><h2>Browse by mood</h2></header>
          <div className="genre-grid">
            {MOODS.map(([name, color]) => (
              <a key={name} className="genre" style={{ background: color }} href={`#/search?q=${encodeURIComponent(`${name} music`)}`}>
                {name}
              </a>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
