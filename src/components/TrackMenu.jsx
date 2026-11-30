import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLibrary } from '../context/LibraryContext.jsx';
import { usePlayer } from '../context/PlayerContext.jsx';
import { navigate } from '../lib/router.js';

/**
 * Context menu for a track. Rendered in a portal with fixed positioning so it
 * is never clipped by scrolling containers.
 */
export default function TrackMenu({ track, anchor, onClose, onEdit, playlistId, playlistIndex, playlistLength }) {
  const lib = useLibrary();
  const player = usePlayer();
  const ref = useRef(null);
  const [view, setView] = useState('main');
  const [pos, setPos] = useState({ top: 0, left: 0 });

  useLayoutEffect(() => {
    const r = anchor.getBoundingClientRect();
    const m = ref.current.getBoundingClientRect();
    const top = r.bottom + m.height > window.innerHeight - 8 ? Math.max(8, r.top - m.height) : r.bottom;
    const left = Math.min(Math.max(8, r.right - m.width), window.innerWidth - m.width - 8);
    setPos({ top, left });
  }, [anchor, view]);

  useEffect(() => {
    const close = (e) => !ref.current?.contains(e.target) && !anchor.contains(e.target) && onClose();
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onClose);
    document.querySelector('.main')?.addEventListener('scroll', onClose, { passive: true });
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onClose);
      document.querySelector('.main')?.removeEventListener('scroll', onClose);
    };
  }, [anchor, onClose]);

  const act = (fn) => () => {
    fn();
    onClose();
  };

  const saved = lib.isSaved(track.id);

  return createPortal(
    <div className="menu" ref={ref} style={pos} role="menu">
      {view === 'main' ? (
        <>
          <button role="menuitem" onClick={act(() => player.playNext(track))}>Play next</button>
          <button role="menuitem" onClick={act(() => player.addToQueue(track))}>Add to queue</button>
          <button role="menuitem" onClick={() => setView('playlists')}>Add to playlist…</button>
          {playlistId && (
            <>
              <hr />
              {playlistIndex > 0 && (
                <button role="menuitem" onClick={act(() => lib.moveInPlaylist(playlistId, playlistIndex, playlistIndex - 1))}>Move up</button>
              )}
              {playlistIndex < playlistLength - 1 && (
                <button role="menuitem" onClick={act(() => lib.moveInPlaylist(playlistId, playlistIndex, playlistIndex + 1))}>Move down</button>
              )}
              <button role="menuitem" onClick={act(() => lib.removeFromPlaylist(playlistId, track.id))}>Remove from this playlist</button>
            </>
          )}
          <hr />
          {track.source === 'youtube' && (
            <button role="menuitem" onClick={act(() => lib.toggleSave(track))}>
              {saved ? 'Remove from Your Library' : 'Save to Your Library'}
            </button>
          )}
          {saved && onEdit && (
            <button role="menuitem" onClick={act(() => onEdit(track))}>Edit details</button>
          )}
          {track.source === 'local' && saved && (
            <button role="menuitem" onClick={act(() => lib.findCoverFor(track))}>
              {track.artwork ? 'Look up cover art again' : 'Find cover art'}
            </button>
          )}
          {track.source === 'local' && saved && (
            <button
              role="menuitem"
              className="danger"
              onClick={act(() => {
                if (confirm(`Delete "${track.title}" from this device? This cannot be undone.`)) lib.removeTrack(track.id);
              })}
            >
              Delete download
            </button>
          )}
          {track.channelId && (
            <button role="menuitem" onClick={act(() => navigate(`/artist/${track.channelId}`))}>Go to artist</button>
          )}
          {track.videoId && (
            <a role="menuitem" href={`https://www.youtube.com/watch?v=${track.videoId}`} target="_blank" rel="noreferrer" onClick={onClose}>
              Open on YouTube ↗
            </a>
          )}
        </>
      ) : (
        <>
          <button role="menuitem" className="menu__back" onClick={() => setView('main')}>‹ Back</button>
          <button
            role="menuitem"
            onClick={act(async () => {
              const name = prompt('Playlist name', `My Playlist #${lib.playlists.length + 1}`);
              if (name !== null) await lib.createPlaylist(name, track);
            })}
          >
            + New playlist
          </button>
          <hr />
          {lib.playlists.length === 0 && <p className="menu__note">No playlists yet</p>}
          {lib.playlists.map((p) => (
            <button key={p.id} role="menuitem" onClick={act(() => lib.addToPlaylist(p.id, track))}>
              {p.name}
            </button>
          ))}
        </>
      )}
    </div>,
    document.body,
  );
}
