import Artwork from './Artwork.jsx';
import { PauseIcon, PlayIcon } from './Icons.jsx';

/** Square tile used for shelves (tracks, playlists, artists). */
export default function Card({ title, subtitle, artwork, mosaic, seed, round, onOpen, onPlay, playing }) {
  return (
    <div
      className="card"
      role="button"
      tabIndex={0}
      onClick={onOpen || onPlay}
      onKeyDown={(e) => e.key === 'Enter' && (onOpen || onPlay)?.()}
    >
      <div className="card__art">
        <Artwork src={artwork} mosaic={mosaic} seed={seed || title} round={round} />
        {onPlay && (
          <button
            className={`card__play ${playing ? 'is-visible' : ''}`}
            aria-label={playing ? `Pause ${title}` : `Play ${title}`}
            onClick={(e) => {
              e.stopPropagation();
              onPlay();
            }}
          >
            {playing ? <PauseIcon size={20} /> : <PlayIcon size={20} />}
          </button>
        )}
      </div>
      <div className="card__title" title={title}>{title}</div>
      {subtitle && <div className="card__subtitle">{subtitle}</div>}
    </div>
  );
}

export function Shelf({ title, action, children }) {
  return (
    <section className="shelf">
      <header className="shelf__header">
        <h2>{title}</h2>
        {action}
      </header>
      <div className="card-row">{children}</div>
    </section>
  );
}
