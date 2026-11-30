import { useEffect, useRef, useState } from 'react';
import { usePlayer } from './context/PlayerContext.jsx';
import { useMediaQuery, useOnline } from './lib/hooks.js';
import { useRoute } from './lib/router.js';
import Sidebar, { MobileNav } from './components/Sidebar.jsx';
import PlayerBar from './components/PlayerBar.jsx';
import NowPlayingPanel from './components/NowPlayingPanel.jsx';
import { WifiOffIcon } from './components/Icons.jsx';
import Home from './pages/Home.jsx';
import Search from './pages/Search.jsx';
import Library from './pages/Library.jsx';
import Playlists from './pages/Playlists.jsx';
import Playlist from './pages/Playlist.jsx';
import Artist from './pages/Artist.jsx';
import Settings from './pages/Settings.jsx';
import Lyrics from './pages/Lyrics.jsx';
import { getLyrics } from './lib/lyrics.js';
import { navigate } from './lib/router.js';
import { EmptyState } from './components/States.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';

function Page({ route }) {
  const [first, second] = route.parts;
  switch (first) {
    case undefined: return <Home />;
    case 'search': return <Search route={route} />;
    case 'library': return <Library route={route} />;
    case 'playlists': return <Playlists />;
    case 'playlist': return <Playlist id={second} />;
    case 'artist': return <Artist id={second} />;
    case 'settings': return <Settings />;
    case 'lyrics': return <Lyrics />;
    default:
      return (
        <div className="page">
          <EmptyState title="Page not found" action={<a className="btn btn--primary" href="#/">Go home</a>} />
        </div>
      );
  }
}

export default function App() {
  const route = useRoute();
  const online = useOnline();
  const player = usePlayer();
  const wide = useMediaQuery('(min-width: 1100px)');
  const [panelOpen, setPanelOpen] = useState(true);
  const mainRef = useRef(null);

  useEffect(() => {
    mainRef.current?.scrollTo(0, 0);
  }, [route.path]);

  // Prefetch + cache lyrics for every song that plays, so they're ready offline later.
  const current = player.current;
  useEffect(() => {
    if (current && navigator.onLine) getLyrics(current).catch(() => {});
  }, [current]);

  const lyricsOpen = route.path === '/lyrics';
  const toggleLyrics = () => {
    if (!lyricsOpen) navigate('/lyrics');
    else if (window.history.length > 1) window.history.back();
    else navigate('/');
  };

  const isYT = player.current?.source === 'youtube';
  // Docked panel on wide screens; otherwise the YouTube video floats so it stays visible.
  const panelMode = wide && panelOpen && player.current ? 'docked' : isYT ? 'floating' : 'hidden';

  return (
    <div className={`app ${panelMode === 'docked' ? 'app--panel' : ''}`}>
      <Sidebar route={route} />
      <main className="main" ref={mainRef}>
        {!online && (
          <div className="offline-banner" role="status">
            <WifiOffIcon size={16} /> You're offline — only downloaded songs can play.
          </div>
        )}
        <ErrorBoundary resetKey={route.path}>
          <Page route={route} />
        </ErrorBoundary>
      </main>
      <NowPlayingPanel mode={panelMode} onClose={() => setPanelOpen(false)} />
      <PlayerBar lyricsOpen={lyricsOpen} onToggleLyrics={toggleLyrics} panelOpen={panelMode === 'docked'} onTogglePanel={() => setPanelOpen((o) => !o || !wide)} />
      <MobileNav route={route} />
    </div>
  );
}
