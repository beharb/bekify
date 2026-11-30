import { useLibrary } from '../context/LibraryContext.jsx';
import { navigate } from '../lib/router.js';
import Artwork from './Artwork.jsx';
import { HomeIcon, LibraryIcon, PlaylistIcon, PlusIcon, SearchIcon, SettingsIcon } from './Icons.jsx';

export const NAV = [
  { to: '/', label: 'Home', icon: HomeIcon, match: (p) => p === '/' },
  { to: '/search', label: 'Search', icon: SearchIcon, match: (p) => p.startsWith('/search') || p.startsWith('/artist') },
  { to: '/library', label: 'Your Library', short: 'Library', icon: LibraryIcon, match: (p) => p.startsWith('/library') },
  { to: '/playlists', label: 'Playlists', icon: PlaylistIcon, match: (p) => p.startsWith('/playlist') },
];

export default function Sidebar({ route }) {
  const { playlists, createPlaylist } = useLibrary();

  const newPlaylist = async () => {
    const p = await createPlaylist('');
    navigate(`/playlist/${p.id}`);
  };

  return (
    <aside className="sidebar">
      <nav className="sidebar__block">
        <a className="brand" href="#/">
          <span className="brand__logo" aria-hidden="true">B</span> Bekify
        </a>
        {NAV.map(({ to, label, icon: Icon, match }) => (
          <a key={to} href={`#${to}`} className={`nav-link ${match(route.path) ? 'is-active' : ''}`}>
            <Icon size={22} /> <span>{label}</span>
          </a>
        ))}
      </nav>

      <div className="sidebar__block sidebar__playlists">
        <div className="sidebar__heading">
          <span>Playlists</span>
          <button className="icon-btn" onClick={newPlaylist} aria-label="Create playlist" title="Create playlist">
            <PlusIcon size={18} />
          </button>
        </div>
        <div className="sidebar__scroll">
          {playlists.length === 0 && <p className="muted small">Create your first playlist with the + button.</p>}
          {playlists.map((p) => (
            <a
              key={p.id}
              href={`#/playlist/${p.id}`}
              className={`sidebar__item ${route.path === `/playlist/${p.id}` ? 'is-active' : ''}`}
            >
              <Artwork mosaic={p.tracks.map((t) => t.artwork).filter(Boolean)} seed={p.id} className="sidebar__art" />
              <span>
                <span className="sidebar__name">{p.name}</span>
                <span className="muted small">Playlist · {p.tracks.length} songs</span>
              </span>
            </a>
          ))}
        </div>
        <a href="#/settings" className={`nav-link nav-link--small ${route.path === '/settings' ? 'is-active' : ''}`}>
          <SettingsIcon size={18} /> <span>Settings</span>
        </a>
      </div>
    </aside>
  );
}

export function MobileNav({ route }) {
  return (
    <nav className="mobile-nav">
      {[...NAV, { to: '/settings', label: 'Settings', icon: SettingsIcon, match: (p) => p === '/settings' }].map(({ to, label, short, icon: Icon, match }) => (
        <a key={to} href={`#${to}`} className={match(route.path) ? 'is-active' : ''}>
          <Icon size={22} />
          <span>{short || label}</span>
        </a>
      ))}
    </nav>
  );
}
