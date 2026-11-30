import { useLibrary } from '../context/LibraryContext.jsx';
import { getSyncConfig } from '../lib/githubSync.js';
import { navigate } from '../lib/router.js';
import { timeAgo } from '../lib/format.js';

/** One-line status of the GitHub sync, with a button to run it now. */
export default function SyncStatus({ showSetup = true }) {
  const { syncState: s, syncNow } = useLibrary();
  const cfg = getSyncConfig();

  if (!cfg.repo) {
    return showSetup ? (
      <p className="sync muted small">
        Want your songs on every device?{' '}
        <button className="link" onClick={() => navigate('/settings')}>Set up GitHub sync</button>
      </p>
    ) : null;
  }

  const busy = s.status === 'checking' || s.status === 'downloading';
  let text;
  if (s.status === 'checking') text = 'Checking GitHub for new songs…';
  else if (s.status === 'downloading') text = `Downloading ${s.done + 1} of ${s.total}: ${s.current}`;
  else if (s.status === 'offline') text = 'Offline — playing the songs already on this device';
  else if (s.status === 'error') text = `Sync failed: ${s.error}`;
  else if (cfg.lastSync) text = `Synced with ${cfg.repo} ${timeAgo(cfg.lastSync)}`;
  else text = `Syncing with ${cfg.repo}`;

  return (
    <div className={`sync small ${s.status === 'error' ? 'sync--error' : 'muted'}`} role="status">
      {busy && <span className="sync__spinner" aria-hidden="true" />}
      <span className="sync__text">{text}</span>
      {busy && s.status === 'downloading' && (
        <span className="sync__bar" aria-hidden="true">
          <span style={{ width: `${(s.done / s.total) * 100}%` }} />
        </span>
      )}
      {!busy && (
        <button className="link" onClick={() => syncNow()}>Sync now</button>
      )}
    </div>
  );
}
