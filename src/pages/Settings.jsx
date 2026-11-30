import { useEffect, useState } from 'react';
import { useLibrary } from '../context/LibraryContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { getApiKey, setApiKey } from '../lib/settings.js';
import { searchSongs } from '../lib/youtube.js';
import { formatBytes } from '../lib/format.js';

export default function Settings() {
  const toast = useToast();
  const lib = useLibrary();
  const [key, setKey] = useState(getApiKey());
  const [testing, setTesting] = useState(false);
  const [storage, setStorage] = useState(null);
  const [persisted, setPersisted] = useState(null);

  const refreshStorage = () => {
    navigator.storage?.estimate?.().then(setStorage).catch(() => {});
    navigator.storage?.persisted?.().then(setPersisted).catch(() => {});
  };
  useEffect(() => {
    refreshStorage();
  }, [lib.tracks.length]);

  const save = async (e) => {
    e.preventDefault();
    setApiKey(key);
    if (!key.trim()) return toast.info('API key removed');
    setTesting(true);
    try {
      sessionStorage.clear(); // drop results cached with an old key
      await searchSongs('test', { max: 1 });
      toast.success('API key works — YouTube search is ready');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setTesting(false);
    }
  };

  const persist = async () => {
    const ok = await navigator.storage?.persist?.();
    setPersisted(ok);
    toast[ok ? 'success' : 'info'](ok ? 'Storage marked as persistent' : 'The browser declined — it may still keep your data.');
  };

  const clearAll = async () => {
    if (!confirm('Delete ALL songs, downloads and playlists from this browser? This cannot be undone.')) return;
    await lib.clearAll();
    refreshStorage();
    toast.info('All local data deleted');
  };

  return (
    <div className="page page--narrow">
      <h1 className="page__title">Settings</h1>

      <section className="panel">
        <h2>YouTube Data API key</h2>
        <p className="muted small">
          Search uses the official YouTube Data API v3. Create a free key in{' '}
          <a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noreferrer">Google Cloud Console</a>
          , enable “YouTube Data API v3”, and under <em>Application restrictions → Websites</em> allow only your GitHub
          Pages URL (e.g. <code>https://you.github.io/*</code>). The key is stored only in this browser.
        </p>
        <form className="form form--inline" onSubmit={save}>
          <input
            className="input"
            type="password"
            autoComplete="off"
            placeholder="AIza…"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            aria-label="YouTube API key"
          />
          <button className="btn btn--primary" disabled={testing}>{testing ? 'Testing…' : 'Save & test'}</button>
        </form>
        <p className="muted small">Each search uses ~101 of the 10,000 free daily quota units (≈ 99 searches/day). Results are cached per session.</p>
      </section>

      <section className="panel">
        <h2>Storage</h2>
        {storage ? (
          <>
            <div className="meter" aria-hidden="true">
              <div style={{ width: `${Math.min(100, (storage.usage / storage.quota) * 100)}%` }} />
            </div>
            <p className="small">
              Using {formatBytes(storage.usage)} of {formatBytes(storage.quota)} available to this site.
            </p>
          </>
        ) : (
          <p className="muted small">Storage estimate is not available in this browser.</p>
        )}
        <p className="small">
          Persistent storage: <strong>{persisted ? 'On' : 'Off'}</strong>{' '}
          <span className="muted">— when on, the browser won't evict your downloads under storage pressure.</span>
        </p>
        <div className="row-gap">
          {!persisted && 'storage' in navigator && (
            <button className="btn btn--outline" onClick={persist}>Request persistent storage</button>
          )}
          <button className="btn btn--danger" onClick={clearAll}>Delete all local data</button>
        </div>
      </section>

      <section className="panel">
        <h2>About &amp; legal</h2>
        <ul className="small muted list">
          <li>YouTube songs stream through the official embedded YouTube player and are never downloaded or converted.</li>
          <li>Offline songs are files you import yourself or legally downloadable audio (Creative Commons / public domain).</li>
          <li>All data lives in this browser (IndexedDB + localStorage). Nothing is sent to any server except YouTube API requests.</li>
          <li>Keyboard: Space play/pause · Shift+← previous · Shift+→ next.</li>
        </ul>
      </section>
    </div>
  );
}
