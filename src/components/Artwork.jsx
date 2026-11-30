import { useState } from 'react';
import { gradientFor } from '../lib/format.js';
import { MusicIcon } from './Icons.jsx';

/** Cover image with a deterministic gradient fallback (local files have no art). */
export default function Artwork({ src, seed = '', alt = '', className = '', round = false, mosaic }) {
  const [failed, setFailed] = useState(false);
  const cls = `artwork ${round ? 'artwork--round' : ''} ${className}`;

  if (mosaic?.length >= 4) {
    return (
      <div className={`${cls} artwork--mosaic`}>
        {mosaic.slice(0, 4).map((m, i) => (
          <img key={i} src={m} alt="" loading="lazy" />
        ))}
      </div>
    );
  }
  if (mosaic?.length) src = mosaic[0];

  if (!src || failed) {
    return (
      <div className={`${cls} artwork--fallback`} style={{ background: gradientFor(seed) }} aria-label={alt}>
        <MusicIcon size={28} />
      </div>
    );
  }
  return <img className={cls} src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} />;
}
