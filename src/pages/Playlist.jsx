import { useState } from 'react';
import { useLibrary } from '../context/LibraryContext.jsx';
import { usePlayer } from '../context/PlayerContext.jsx';
import { useOnline } from '../lib/hooks.js';
import { formatTime } from '../lib/format.js';
import { navigate } from '../lib/router.js';
import Artwork from '../components/Artwork.jsx';
import TrackList from '../components/TrackList.jsx';
import Modal from '../components/Modal.jsx';
import { EmptyState, Spinner } from '../components/States.jsx';
import { EditIcon, PauseIcon, PlayIcon, PlaylistIcon, ShuffleIcon, TrashIcon } from '../components/Icons.jsx';

export default function Playlist({ id }) {
  const lib = useLibrary();
  const player = usePlayer();
  const online = useOnline();
  const [editing, setEditing] = useState(false);
  const p = lib.playlists.find((x) => x.id === id);

  if (lib.loading) return <Spinner />;
  if (!p)
    return (
      <div className="page">
        <EmptyState title="Playlist not found" action={<a className="btn btn--outline" href="#/playlists">Back to playlists</a>}>
          It may have been deleted.
        </EmptyState>
      </div>
    );

  const total = p.tracks.reduce((n, t) => n + (t.duration || 0), 0);
  const playable = online ? p.tracks : p.tracks.filter((t) => t.source === 'local');
  const isThisPlaying = player.isPlaying && p.tracks.some((t) => t.id === player.current?.id) && player.queue === p.tracks;

  const remove = async () => {
    if (!confirm(`Delete playlist "${p.name}"? Songs stay in your library.`)) return;
    await lib.deletePlaylist(p.id);
    navigate('/playlists');
  };

  return (
    <div className="page">
      <header className="hero">
        <Artwork mosaic={p.tracks.map((t) => t.artwork).filter(Boolean)} seed={p.id} className="hero__art" />
        <div className="hero__text">
          <span className="eyebrow">Playlist</span>
          <h1 className="hero__title" onClick={() => setEditing(true)} title="Edit details">{p.name}</h1>
          {p.description && <p className="muted">{p.description}</p>}
          <p className="small">
            {p.tracks.length} song{p.tracks.length === 1 ? '' : 's'}
            {total > 0 && `, ${formatTime(total)}`}
          </p>
        </div>
      </header>

      <div className="actions-bar">
        <button
          className="play-btn play-btn--big"
          disabled={!playable.length}
          onClick={() => (isThisPlaying ? player.pause() : player.playTrack(playable[0], playable))}
          aria-label={isThisPlaying ? 'Pause' : 'Play playlist'}
        >
          {isThisPlaying ? <PauseIcon size={24} /> : <PlayIcon size={24} />}
        </button>
        <button
          className="icon-btn"
          disabled={!playable.length}
          aria-label="Shuffle playlist"
          onClick={() => {
            if (!player.shuffle) player.toggleShuffle();
            player.playTrack(playable[Math.floor(Math.random() * playable.length)], playable);
          }}
        >
          <ShuffleIcon size={26} />
        </button>
        <button className="icon-btn" onClick={() => setEditing(true)} aria-label="Edit details">
          <EditIcon size={20} />
        </button>
        <button className="icon-btn" onClick={remove} aria-label="Delete playlist">
          <TrashIcon size={20} />
        </button>
      </div>

      {p.tracks.length ? (
        <TrackList tracks={p.tracks} playlistId={p.id} offline={!online} />
      ) : (
        <EmptyState
          icon={<PlaylistIcon size={40} />}
          title="Let's find something for your playlist"
          action={<a className="btn btn--primary" href="#/search">Search songs</a>}
        >
          Use the ⋯ menu on any song and choose “Add to playlist”.
        </EmptyState>
      )}

      {editing && <EditPlaylist playlist={p} onClose={() => setEditing(false)} />}
    </div>
  );
}

function EditPlaylist({ playlist, onClose }) {
  const lib = useLibrary();
  const [name, setName] = useState(playlist.name);
  const [description, setDescription] = useState(playlist.description || '');
  return (
    <Modal title="Edit details" onClose={onClose}>
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault();
          await lib.updatePlaylist(playlist.id, { name: name.trim() || playlist.name, description: description.trim() });
          onClose();
        }}
      >
        <label>
          Name
          <input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} required />
        </label>
        <label>
          Description
          <textarea rows={3} maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <div className="modal__footer">
          <button type="button" className="btn btn--ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn--primary">Save</button>
        </div>
      </form>
    </Modal>
  );
}
