import { useState } from 'react';
import { useLibrary } from '../context/LibraryContext.jsx';
import { usePlayer } from '../context/PlayerContext.jsx';
import { formatTime } from '../lib/format.js';
import Artwork from './Artwork.jsx';
import {
  HeartFilledIcon, HeartIcon, MicIcon, MuteIcon, NextIcon, PauseIcon, PlayIcon, PrevIcon,
  QueueIcon, RepeatIcon, ShuffleIcon, VolumeIcon, VolumeLowIcon,
} from './Icons.jsx';

/** Range input whose filled part is drawn via a CSS custom property. */
function Slider({ value, max, onChange, onCommit, label, className = '' }) {
  const pct = max > 0 ? (value / max) * 100 : 0;
  return (
    <input
      type="range"
      className={`slider ${className}`}
      min={0}
      max={max || 0}
      step="any"
      value={Math.min(value, max || 0)}
      style={{ '--pct': `${pct}%` }}
      aria-label={label}
      onChange={(e) => onChange(Number(e.target.value))}
      onPointerUp={(e) => onCommit?.(Number(e.target.value))}
      onKeyUp={(e) => onCommit?.(Number(e.target.value))}
    />
  );
}

export default function PlayerBar({ panelOpen, onTogglePanel, lyricsOpen, onToggleLyrics }) {
  const p = usePlayer();
  const lib = useLibrary();
  const [scrub, setScrub] = useState(null); // position while dragging
  const t = p.current;
  const pos = scrub ?? p.position;
  const VolIcon = p.muted || p.volume === 0 ? MuteIcon : p.volume < 0.5 ? VolumeLowIcon : VolumeIcon;

  return (
    <footer className={`player ${t ? '' : 'player--empty'}`}>
      <div className="player__track">
        {t ? (
          <>
            <Artwork src={t.artwork} seed={t.id} className="player__art" />
            <div className="player__meta">
              <div className="player__title" title={t.title}>{t.title}</div>
              <div className="player__artist">{t.artist}</div>
            </div>
            {t.source === 'youtube' && (
              <button
                className={`icon-btn ${lib.isSaved(t.id) ? 'is-on' : ''}`}
                onClick={() => lib.toggleSave(t)}
                aria-label={lib.isSaved(t.id) ? 'Remove from library' : 'Save to library'}
              >
                {lib.isSaved(t.id) ? <HeartFilledIcon size={18} /> : <HeartIcon size={18} />}
              </button>
            )}
            <button
              className={`icon-btn show-sm ${lyricsOpen ? 'is-on' : ''}`}
              onClick={onToggleLyrics}
              aria-label="Lyrics"
              aria-pressed={lyricsOpen}
            >
              <MicIcon size={18} />
            </button>
          </>
        ) : (
          <div className="player__meta muted">Pick a song to start listening</div>
        )}
      </div>

      <div className="player__center">
        <div className="player__controls">
          <button
            className={`icon-btn hide-sm ${p.shuffle ? 'is-on' : ''}`}
            onClick={p.toggleShuffle}
            aria-label="Shuffle"
            aria-pressed={p.shuffle}
            title="Shuffle"
          >
            <ShuffleIcon size={18} />
          </button>
          <button className="icon-btn" onClick={p.previous} disabled={!t} aria-label="Previous" title="Previous (Shift+←)">
            <PrevIcon size={18} />
          </button>
          <button
            className={`play-btn ${p.buffering && t ? 'is-loading' : ''}`}
            onClick={p.togglePlay}
            disabled={!t}
            aria-label={p.isPlaying ? 'Pause' : 'Play'}
            title="Play/Pause (Space)"
          >
            {p.isPlaying ? <PauseIcon size={18} /> : <PlayIcon size={18} />}
          </button>
          <button className="icon-btn" onClick={p.next} disabled={!t} aria-label="Next" title="Next (Shift+→)">
            <NextIcon size={18} />
          </button>
          <button
            className={`icon-btn hide-sm repeat ${p.repeat !== 'off' ? 'is-on' : ''}`}
            onClick={p.cycleRepeat}
            aria-label={`Repeat: ${p.repeat}`}
            title={`Repeat: ${p.repeat}`}
          >
            <RepeatIcon size={18} />
            {p.repeat === 'one' && <span className="repeat__one">1</span>}
          </button>
        </div>
        <div className="player__progress">
          <span className="time">{formatTime(pos)}</span>
          <Slider
            value={pos}
            max={p.duration}
            label="Seek"
            onChange={setScrub}
            onCommit={(v) => {
              p.seek(v);
              setScrub(null);
            }}
          />
          <span className="time">{formatTime(p.duration)}</span>
        </div>
      </div>

      <div className="player__right">
        <button
          className={`icon-btn ${lyricsOpen ? 'is-on' : ''}`}
          onClick={onToggleLyrics}
          disabled={!t}
          aria-label="Lyrics"
          aria-pressed={lyricsOpen}
          title="Lyrics"
        >
          <MicIcon size={18} />
        </button>
        <button
          className={`icon-btn ${panelOpen ? 'is-on' : ''}`}
          onClick={onTogglePanel}
          aria-label="Now playing and queue"
          title="Now playing / Queue"
        >
          <QueueIcon size={18} />
        </button>
        <button className="icon-btn" onClick={p.toggleMute} aria-label={p.muted ? 'Unmute' : 'Mute'}>
          <VolIcon size={18} />
        </button>
        <Slider value={p.muted ? 0 : p.volume} max={1} label="Volume" onChange={p.setVolume} className="slider--volume" />
      </div>
    </footer>
  );
}
