import { useEffect, useState } from 'react';
import { useLibrary } from '../context/LibraryContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { getApiKey, setApiKey } from '../lib/settings.js';
import { searchSongs } from '../lib/youtube.js';
import { formatBytes } from '../lib/format.js';
import { getSyncConfig, parseRepo, setSyncConfig } from '../lib/githubSync.js';
import SyncStatus from '../components/SyncStatus.jsx';

export default function Settings() {
  const toast = useToast();
  const lib = useLibrary();
  const [key, setKey] = useState(getApiKey());
  const [testing, setTesting] = useState(false);
  const [storage, setStorage] = useState(null);
  const [persisted, setPersisted] = useState(null);
  // Pre-fill this app's own music repo so the only thing to paste on a new device is the token.
  const [sync, setSync] = useState(() => {
    const c = getSyncConfig();
    return c.repo || c.lastSync ? c : { ...c, repo: 'beharb/bekify-music' };
  });
  const [, rerender] = useState(0);

  const saveSync = (e) => {
    e.preventDefault();
    const repo = parseRepo(sync.repo);
    if (sync.repo.trim() && !repo) return toast.error('Enter the repo as owner/name, e.g. beharb/bekify-music');
    const next = setSyncConfig({
      repo,
      branch: sync.branch.trim() || 'main',
      folder: sync.folder.trim().replace(/^\/+|\/+$/g, ''),
      token: sync.token.trim(),
    });
    setSync(next);
    rerender((n) => n + 1);
    if (!repo && sync.token.trim()) return toast.error('Enter the repository too, e.g. beharb/bekify-music');
    if (!repo) return toast.info('GitHub sync turned off. Songs already downloaded stay on this device.');
    lib.syncNow();
  };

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
        <h2>Sync songs from GitHub</h2>
        <p className="muted small">
          Put your MP3s in a GitHub repository. Every time Bekify opens with internet, it downloads songs that are new
          or changed there and keeps them on this device for offline play. Songs already downloaded are never
          downloaded again, and songs you delete from the repo are removed here too.
        </p>
        <form className="form form--stack" onSubmit={saveSync}>
          <label>
            Repository
            <input className="input" placeholder="owner/name" autoCapitalize="off" autoCorrect="off" spellCheck={false}
              value={sync.repo} onChange={(e) => setSync({ ...sync, repo: e.target.value })} />
          </label>
          <div className="row-2">
            <label>
              Branch
              <input className="input" placeholder="main" autoCapitalize="off" spellCheck={false}
                value={sync.branch} onChange={(e) => setSync({ ...sync, branch: e.target.value })} />
            </label>
            <label>
              Folder (optional)
              <input className="input" placeholder="whole repo" autoCapitalize="off" spellCheck={false}
                value={sync.folder} onChange={(e) => setSync({ ...sync, folder: e.target.value })} />
            </label>
          </div>
          <label>
            Access token (for a private repo)
            <input className="input" type="password" autoComplete="off" placeholder="github_pat_…"
              value={sync.token} onChange={(e) => setSync({ ...sync, token: e.target.value })} />
          </label>
          <p className="muted small">
            Create a{' '}
            <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">fine-grained token</a>{' '}
            with access to only this one repository and <em>Contents: Read-only</em>. It is stored only in this browser.
          </p>
          <div className="row-gap">
            <button className="btn btn--primary">Save &amp; sync</button>
          </div>
        </form>
        <SyncStatus showSetup={false} />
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
          <li>All data lives in this browser (IndexedDB + localStorage). Nothing is sent to any server except YouTube, GitHub (if sync is on), LRCLIB and iTunes lookups.</li>
          <li>Keyboard: Space play/pause · Shift+← previous · Shift+→ next.</li>
        </ul>
      </section>
    </div>
  );
}
