import { useState } from 'react';
import { usePlayer } from '../context/PlayerContext.jsx';
import Artwork from './Artwork.jsx';
import { CloseIcon, ChevronDownIcon, ChevronUpIcon } from './Icons.jsx';

/**
 * Hosts the YouTube IFrame player. The same DOM node stays mounted for the
 * whole session (moving an iframe in the DOM reloads it), and CSS decides
 * whether it is docked as a right-hand panel or floats as a mini player.
 *
 * YouTube's Terms require the embedded player to stay visible (≥ 200×200),
 * so while a YouTube song is active the video is never hidden.
 */
export default function NowPlayingPanel({ mode, onClose }) {
  const p = usePlayer();
  const [big, setBig] = useState(false);
  const t = p.current;
  const isYT = t?.source === 'youtube';
  const upNext = p.queue.slice(p.index + 1).map((track, k) => ({ track, qi: p.index + 1 + k }));

  return (
    <aside className={`np np--${mode} ${isYT ? 'np--yt' : ''} ${big ? 'np--big' : ''}`} aria-label="Now playing">
      <header className="np__header">
        <span className="np__label">{t ? 'Now playing' : 'Nothing playing'}</span>
        {mode === 'floating' ? (
          <button className="icon-btn" onClick={() => setBig((b) => !b)} aria-label={big ? 'Shrink video' : 'Enlarge video'}>
            {big ? <ChevronDownIcon size={18} /> : <ChevronUpIcon size={18} />}
          </button>
        ) : (
          <button className="icon-btn" onClick={onClose} aria-label="Close panel">
            <CloseIcon size={18} />
          </button>
        )}
      </header>

      <div className="np__media">
        <div className="np__video" ref={p.ytHostRef} />
        {!isYT && <Artwork src={t?.artwork} seed={t?.id || 'empty'} className="np__cover" />}
      </div>

      {mode === 'docked' && (
        <div className="np__details">
          {t && (
            <div className="np__meta">
              <h3>{t.title}</h3>
              <p className="muted">{t.artist}</p>
              {t.source === 'local' && <span className="pill pill--green">Playing from this device</span>}
              {isYT && <span className="pill">Streaming from YouTube</span>}
            </div>
          )}
          <h4 className="np__subhead">Next in queue</h4>
          {upNext.length === 0 && <p className="muted small">Your queue is empty.</p>}
          <ol className="queue">
            {upNext.map(({ track, qi }) => (
              <li key={`${track.id}-${qi}`} className="queue__item">
                <button className="queue__main" onClick={() => p.playAt(qi)} title={`Play ${track.title}`}>
                  <Artwork src={track.artwork} seed={track.id} className="queue__art" />
                  <span>
                    <span className="queue__title">{track.title}</span>
                    <span className="muted small">{track.artist}</span>
                  </span>
                </button>
                <button className="icon-btn" onClick={() => p.removeFromQueue(qi)} aria-label={`Remove ${track.title} from queue`}>
                  <CloseIcon size={14} />
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}
    </aside>
  );
}
