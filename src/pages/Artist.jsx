import { usePlayer } from '../context/PlayerContext.jsx';
import { getChannel, searchSongs } from '../lib/youtube.js';
import { useAsync } from '../lib/hooks.js';
import Artwork from '../components/Artwork.jsx';
import TrackList from '../components/TrackList.jsx';
import { ErrorState, SkeletonRows } from '../components/States.jsx';
import { PlayIcon, ShuffleIcon } from '../components/Icons.jsx';

export default function Artist({ id }) {
  const player = usePlayer();
  const { data, error, loading, retry } = useAsync(
    async () => {
      const [artist, songs] = await Promise.all([getChannel(id), searchSongs('', { channelId: id, max: 25 })]);
      return { artist, songs };
    },
    [id],
  );

  if (error) return <div className="page"><ErrorState error={error} onRetry={retry} /></div>;

  return (
    <div className="page">
      <header className="hero">
        {loading ? <div className="skeleton hero__art hero__art--round" /> : <Artwork src={data.artist.artwork} round className="hero__art hero__art--round" />}
        <div className="hero__text">
          <span className="eyebrow">Artist</span>
          <h1 className="hero__title">{loading ? '…' : data.artist.name}</h1>
          {data?.artist.subscribers > 0 && (
            <p className="muted">{new Intl.NumberFormat(undefined, { notation: 'compact' }).format(data.artist.subscribers)} subscribers</p>
          )}
        </div>
      </header>
      {loading ? (
        <SkeletonRows />
      ) : (
        <>
          <div className="actions-bar">
            <button className="play-btn play-btn--big" disabled={!data.songs.length} onClick={() => player.playTrack(data.songs[0], data.songs)} aria-label="Play">
              <PlayIcon size={24} />
            </button>
            <button
              className="icon-btn"
              aria-label="Shuffle play"
              disabled={!data.songs.length}
              onClick={() => {
                if (!player.shuffle) player.toggleShuffle();
                player.playTrack(data.songs[Math.floor(Math.random() * data.songs.length)], data.songs);
              }}
            >
              <ShuffleIcon size={26} />
            </button>
          </div>
          <h2 className="section-title">Popular</h2>
          <TrackList tracks={data.songs} />
        </>
      )}
    </div>
  );
}
