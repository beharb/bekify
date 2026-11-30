import { useState } from 'react';
import { useLibrary } from '../context/LibraryContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { cleanSongTitle } from '../lib/titles.js';
import Modal from './Modal.jsx';

/** Edit a saved song's title, artist and album. */
export default function EditTrackModal({ track, onClose }) {
  const lib = useLibrary();
  const toast = useToast();
  const [form, setForm] = useState({ title: track.title, artist: track.artist, album: track.album || '' });
  const [saving, setSaving] = useState(false);
  const suggestion = cleanSongTitle(form.title, form);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const save = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    setSaving(true);
    try {
      await lib.updateTracks(
        new Map([[track.id, { title: form.title.trim(), artist: form.artist.trim() || 'Unknown artist', album: form.album.trim() }]]),
      );
      toast.success('Song details saved');
      onClose();
    } catch (err) {
      toast.error(`Could not save: ${err.message}`);
      setSaving(false);
    }
  };

  return (
    <Modal title="Edit details" onClose={onClose}>
      <form className="form" onSubmit={save}>
        <label>
          Title
          <input value={form.title} onChange={set('title')} required maxLength={200} />
        </label>
        {suggestion !== form.title.trim() && (
          <button type="button" className="suggestion" onClick={() => setForm({ ...form, title: suggestion })}>
            Use “{suggestion}”
          </button>
        )}
        <label>
          Artist
          <input value={form.artist} onChange={set('artist')} maxLength={200} />
        </label>
        <label>
          Album
          <input value={form.album} onChange={set('album')} maxLength={200} />
        </label>
        <div className="modal__footer">
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="btn btn--primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  );
}
