import { useRef, useState } from 'react';
import { useLibrary } from '../context/LibraryContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import Modal from './Modal.jsx';
import { LinkIcon, UploadIcon } from './Icons.jsx';

/** Buttons + drag-and-drop zone for adding offline audio the user is allowed to keep. */
export default function ImportPanel() {
  const lib = useLibrary();
  const toast = useToast();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [showUrl, setShowUrl] = useState(false);
  const [form, setForm] = useState({ url: '', title: '', artist: '' });
  const [urlError, setUrlError] = useState('');

  const importFiles = async (files) => {
    if (!files?.length) return;
    setBusy(true);
    await lib.importFiles(files);
    setBusy(false);
  };

  const submitUrl = async (e) => {
    e.preventDefault();
    setUrlError('');
    try {
      new URL(form.url);
    } catch {
      return setUrlError('Enter a valid URL starting with https://');
    }
    setBusy(true);
    try {
      const t = await lib.importFromUrl(form.url, form);
      toast.success(`"${t.title}" downloaded for offline play`);
      setShowUrl(false);
      setForm({ url: '', title: '', artist: '' });
    } catch (err) {
      setUrlError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={`dropzone ${drag ? 'is-drag' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        importFiles(e.dataTransfer.files);
      }}
    >
      <div>
        <strong>Add music for offline listening</strong>
        <p className="muted small">
          Drop audio files you own here, or download Creative Commons / public-domain tracks from a direct link.
          Files are stored privately in this browser (IndexedDB).
        </p>
      </div>
      <div className="row-gap">
        <button className="btn btn--primary" onClick={() => input.current.click()} disabled={busy}>
          <UploadIcon size={16} /> {busy ? 'Saving…' : 'Import files'}
        </button>
        <button className="btn btn--outline" onClick={() => setShowUrl(true)} disabled={busy}>
          <LinkIcon size={16} /> From URL
        </button>
      </div>
      <input
        ref={input}
        type="file"
        accept="audio/*,.mp3,.m4a,.aac,.ogg,.oga,.opus,.wav,.flac,.webm"
        multiple
        hidden
        onChange={(e) => {
          importFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {showUrl && (
        <Modal title="Download from a link" onClose={() => !busy && setShowUrl(false)}>
          <form className="form" onSubmit={submitUrl}>
            <p className="muted small">
              Only use audio you have the right to download — e.g. Creative Commons or public-domain music from
              Internet Archive or Free Music Archive. The link must point directly to an audio file and the host
              must allow cross-origin downloads (CORS). YouTube links are not supported.
            </p>
            <label>
              Direct audio URL
              <input
                type="url"
                required
                placeholder="https://example.org/song.mp3"
                value={form.url}
                onChange={(e) => setForm({ ...form, url: e.target.value })}
              />
            </label>
            <div className="form__row">
              <label>
                Title (optional)
                <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              </label>
              <label>
                Artist (optional)
                <input value={form.artist} onChange={(e) => setForm({ ...form, artist: e.target.value })} />
              </label>
            </div>
            {urlError && <p className="form__error" role="alert">{urlError}</p>}
            <div className="modal__footer">
              <button type="button" className="btn btn--ghost" onClick={() => setShowUrl(false)} disabled={busy}>
                Cancel
              </button>
              <button className="btn btn--primary" disabled={busy || /youtu\.?be/.test(form.url)}>
                {busy ? 'Downloading…' : 'Download'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
