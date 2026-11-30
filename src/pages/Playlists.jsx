import { useLibrary } from '../context/LibraryContext.jsx';
import { usePlayer } from '../context/PlayerContext.jsx';
import { navigate } from '../lib/router.js';
import Card from '../components/Card.jsx';
import { PlusIcon } from '../components/Icons.jsx';

export default function Playlists() {
  const lib = useLibrary();
  const player = usePlayer();

  const create = async () => {
    const p = await lib.createPlaylist('');
    navigate(`/playlist/${p.id}`);
  };

  return (
    <div className="page">
      <header className="page__header page__header--row">
        <h1 className="page__title">Playlists</h1>
        <button className="btn btn--primary" onClick={create}>
          <PlusIcon size={16} /> New playlist
        </button>
      </header>
      <div className="card-grid">
        <div className="card card--create" role="button" tabIndex={0} onClick={create} onKeyDown={(e) => e.key === 'Enter' && create()}>
          <div className="card__art card__art--create">
            <PlusIcon size={40} />
          </div>
          <div className="card__title">Create playlist</div>
          <div className="card__subtitle">Saved in this browser</div>
        </div>
        {lib.playlists.map((p) => (
          <Card
            key={p.id}
            title={p.name}
            subtitle={`${p.tracks.length} song${p.tracks.length === 1 ? '' : 's'}`}
            mosaic={p.tracks.map((t) => t.artwork).filter(Boolean)}
            seed={p.id}
            onOpen={() => navigate(`/playlist/${p.id}`)}
            onPlay={p.tracks.length ? () => player.playTrack(p.tracks[0], p.tracks) : undefined}
          />
        ))}
      </div>
    </div>
  );
}
