import { useMemo, useState } from 'react';
import { useLibrary } from '../context/LibraryContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { cleanArtistName, cleanSongTitle } from '../lib/titles.js';
import Artwork from './Artwork.jsx';
import Modal from './Modal.jsx';

/**
 * Bulk tidy-up for imported songs: suggests clean titles (no "(ALBUM)",
 * "EP 1/5", "Official Video"…), lets you edit each row, and set one artist
 * for all ticked songs at once.
 */
export default function CleanupModal({ onClose }) {
  const lib = useLibrary();
  const toast = useToast();
  const songs = useMemo(() => lib.tracks.filter((t) => t.source === 'local'), [lib.tracks]);

  const [rows, setRows] = useState(() =>
    songs.map((t) => {
      const title = cleanSongTitle(t.title, t);
      const artist = cleanArtistName(t.artist);
      return { id: t.id, original: t, title, artist, checked: title !== t.title || artist !== t.artist };
    }),
  );
  const [bulkArtist, setBulkArtist] = useState('');
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);

  const update = (id, patch) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const visible = rows.filter((r) => !query || `${r.original.title} ${r.original.artist}`.toLowerCase().includes(query.toLowerCase()));
  const checked = rows.filter((r) => r.checked);
  const allVisibleChecked = visible.length > 0 && visible.every((r) => r.checked);

  const applyArtist = () => {
    if (!bulkArtist.trim()) return;
    setRows((rs) => rs.map((r) => (r.checked ? { ...r, artist: bulkArtist.trim() } : r)));
  };

  const save = async () => {
    const patches = new Map(
      checked
        .filter((r) => r.title.trim() && (r.title.trim() !== r.original.title || r.artist.trim() !== r.original.artist))
        .map((r) => [r.id, { title: r.title.trim(), artist: r.artist.trim() || 'Unknown artist' }]),
    );
    if (!patches.size) return toast.info('Nothing to change');
    setSaving(true);
    try {
      const n = await lib.updateTracks(patches);
      toast.success(`Updated ${n} song${n === 1 ? '' : 's'}`);
      onClose();
    } catch (err) {
      toast.error(`Could not save: ${err.message}`);
      setSaving(false);
    }
  };

  return (
    <Modal title="Clean up song titles" onClose={() => !saving && onClose()}>
      <div className="cleanup">
        <p className="muted small">
          Suggested titles drop album names, “EP 1/5”, track numbers and “Official Video”-style extras.
          Untick a song to leave it as it is, or edit any field.
        </p>

        <div className="cleanup__tools">
          <input className="input input--small" type="search" placeholder="Filter songs" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Filter songs" />
          <label className="cleanup__all">
            <input
              type="checkbox"
              checked={allVisibleChecked}
              onChange={(e) => {
                const ids = new Set(visible.map((r) => r.id));
                setRows((rs) => rs.map((r) => (ids.has(r.id) ? { ...r, checked: e.target.checked } : r)));
              }}
            />
            Select all{query ? ' shown' : ''}
          </label>
        </div>

        <div className="cleanup__bulk">
          <input className="input input--small" placeholder="Artist for ticked songs" value={bulkArtist} onChange={(e) => setBulkArtist(e.target.value)} aria-label="Artist for ticked songs" />
          <button type="button" className="btn btn--outline btn--small" onClick={applyArtist} disabled={!bulkArtist.trim() || !checked.length}>
            Set artist ({checked.length})
          </button>
        </div>

        <ul className="cleanup__list">
          {visible.map((r) => (
            <li key={r.id} className={`cleanup__row ${r.checked ? 'is-checked' : ''}`}>
              <input type="checkbox" checked={r.checked} onChange={(e) => update(r.id, { checked: e.target.checked })} aria-label={`Change ${r.original.title}`} />
              <Artwork src={r.original.artwork} seed={r.id} className="cleanup__art" />
              <div className="cleanup__fields">
                <input className="input input--small" value={r.title} onChange={(e) => update(r.id, { title: e.target.value, checked: true })} aria-label="Title" />
                <input className="input input--small" value={r.artist} onChange={(e) => update(r.id, { artist: e.target.value, checked: true })} aria-label="Artist" />
                {(r.title !== r.original.title || r.artist !== r.original.artist) && (
                  <span className="cleanup__was">was: {r.original.title} — {r.original.artist}</span>
                )}
              </div>
            </li>
          ))}
          {!visible.length && <li className="muted small">No imported songs match.</li>}
        </ul>

        <div className="modal__footer">
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="button" className="btn btn--primary" onClick={save} disabled={saving || !checked.length}>
            {saving ? 'Saving…' : `Save ${checked.length} song${checked.length === 1 ? '' : 's'}`}
          </button>
        </div>
      </div>
    </Modal>
  );
}
