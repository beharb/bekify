import { useState } from 'react';
import { useLibrary } from '../context/LibraryContext.jsx';
import { usePlayer } from '../context/PlayerContext.jsx';
import { formatTime } from '../lib/format.js';
import Artwork from './Artwork.jsx';
import TrackMenu from './TrackMenu.jsx';
import EditTrackModal from './EditTrackModal.jsx';
import { HeartFilledIcon, HeartIcon, MoreIcon, OfflineIcon, PauseIcon, PlayIcon } from './Icons.jsx';

function Equalizer() {
  return (
    <span className="eq" aria-label="Now playing">
      <i /><i /><i />
    </span>
  );
}

export default function TrackList({ tracks, playlistId, showHeader = true, offline = !navigator.onLine }) {
  const player = usePlayer();
  const lib = useLibrary();
  const [menu, setMenu] = useState(null); // { track, anchor, index }
  const [editing, setEditing] = useState(null);

  return (
    <div className="tracklist" role="table">
      {showHeader && (
        <div className="tracklist__head" role="row">
          <span>#</span>
          <span>Title</span>
          <span className="hide-sm">Source</span>
          <span className="tracklist__dur">Time</span>
          <span />
        </div>
      )}
      {tracks.map((t, i) => {
        const active = player.current?.id === t.id;
        const unavailable = offline && t.source === 'youtube';
        const playing = active && player.isPlaying;
        const onPlay = () => (active ? player.togglePlay() : player.playTrack(t, tracks));
        return (
          <div
            key={`${t.id}-${i}`}
            role="row"
            className={`track ${active ? 'track--active' : ''} ${unavailable ? 'track--disabled' : ''}`}
            onDoubleClick={unavailable ? undefined : onPlay}
          >
            <span className="track__num">
              <span className="track__index">{playing ? <Equalizer /> : i + 1}</span>
              <button
                className="track__play icon-btn"
                onClick={onPlay}
                disabled={unavailable}
                aria-label={playing ? `Pause ${t.title}` : `Play ${t.title}`}
              >
                {playing ? <PauseIcon size={16} /> : <PlayIcon size={16} />}
              </button>
            </span>
            <span className="track__main" onClick={() => window.matchMedia('(hover: none), (max-width: 520px)').matches && !unavailable && onPlay()}>
              <Artwork src={t.artwork} seed={t.id} className="track__art" />
              <span className="track__text">
                <span className="track__title">{t.title}</span>
                <span className="track__artist">
                  {t.source === 'local' && <OfflineIcon size={13} className="offline-badge" aria-label="Downloaded" />}
                  {t.artist}
                </span>
              </span>
            </span>
            <span className="track__source hide-sm">
              {t.source === 'local' ? <span className="pill pill--green">Offline</span> : <span className="pill">YouTube</span>}
            </span>
            <span className="tracklist__dur track__dur">{t.duration ? formatTime(t.duration) : '–'}</span>
            <span className="track__actions">
              {t.source === 'youtube' && (
                <button
                  className={`icon-btn track__heart ${lib.isSaved(t.id) ? 'is-on' : ''}`}
                  onClick={() => lib.toggleSave(t)}
                  aria-label={lib.isSaved(t.id) ? 'Remove from library' : 'Save to library'}
                >
                  {lib.isSaved(t.id) ? <HeartFilledIcon size={16} /> : <HeartIcon size={16} />}
                </button>
              )}
              <button
                className="icon-btn"
                aria-label={`More options for ${t.title}`}
                aria-haspopup="menu"
                onClick={(e) => setMenu(menu?.track.id === t.id ? null : { track: t, anchor: e.currentTarget, index: i })}
              >
                <MoreIcon size={18} />
              </button>
            </span>
          </div>
        );
      })}
      {menu && (
        <TrackMenu
          track={menu.track}
          anchor={menu.anchor}
          onClose={() => setMenu(null)}
          onEdit={setEditing}
          playlistId={playlistId}
          playlistIndex={menu.index}
          playlistLength={tracks.length}
        />
      )}
      {editing && <EditTrackModal track={lib.tracks.find((t) => t.id === editing.id) || editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
