# Bekify — a Spotify-style player powered by YouTube

A static React app (no backend) that searches YouTube, plays music through the
official YouTube embedded player, manages a personal library and playlists, and
plays **your own / legally downloadable audio offline** from IndexedDB. Deploys
to GitHub Pages with one workflow file.

---

## 1. Architecture

```
┌──────────────────────── Browser (GitHub Pages serves static files only) ────────────────────────┐
│                                                                                                  │
│  React UI (pages + components)                                                                   │
│     │                                                                                            │
│     ├── PlayerContext ──── engine "youtube" ──► YouTube IFrame Player API (official embed)      │
│     │        │            engine "local"   ──► <audio> ◄── Blob from IndexedDB                   │
│     │        └── queue, shuffle, repeat, volume, Media Session, keyboard shortcuts              │
│     │                                                                                            │
│     ├── LibraryContext ─── IndexedDB: tracks · audio (Blobs) · playlists                         │
│     │                      localStorage: recently played, volume, shuffle/repeat, API key        │
│     │                                                                                            │
│     ├── lib/youtube.js ─── YouTube Data API v3 (search, videos, channels) with your API key     │
│     ├── lib/lyrics.js ──── LRCLIB API (free, no key) → time-synced lyrics, cached in IndexedDB  │
│     ├── lib/id3.js ─────── reads title/artist/album/cover embedded in imported MP3s             │
│     └── lib/cover.js ───── iTunes Search API (free, no key) → cover art for songs without one   │
│                                                                                                  │
│  Service worker (public/sw.js) caches the app shell → app opens offline                         │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
```

Key design decisions

| Decision | Why |
| --- | --- |
| **Vite + React 18, zero runtime deps besides React** | Fast builds, tiny bundle (~66 KB gzip), easy to grade/read. |
| **Context + hooks instead of Redux** | Three small stores (toasts, library, player) are enough. |
| **Hash routing (`#/search`)** | GitHub Pages can't rewrite deep links to `index.html`; hash routes never 404. |
| **One player API, two engines** | UI calls `playTrack/next/seek…`; the context decides YouTube iframe vs `<audio>`. |
| **IndexedDB for audio Blobs** | localStorage is ~5 MB and string-only; IndexedDB stores binary files of hundreds of MB. |
| **YouTube iframe always visible while playing** | YouTube's policies forbid hiding the player; it docks in the right panel or floats (≥200×200). The iframe is never moved in the DOM, so layout changes don't restart the video. |
| **`base: './'` in Vite** | Built asset URLs are relative, so it works at `https://<user>.github.io/<any-repo>/`. |

## 2. What's realistic on GitHub Pages

| Feature | Possible? | How |
| --- | --- | --- |
| Spotify-like UI, responsive | ✅ | Pure CSS grid, sidebar → bottom tabs on mobile |
| Search songs & artists on YouTube | ✅ | YouTube Data API v3 called from the browser with an API key (restricted to your domain) |
| Play YouTube songs in-app | ✅ | Official IFrame Player API |
| Library / playlists persisting across reloads | ✅ | IndexedDB + localStorage |
| Download YouTube audio as MP3 | ❌ | Against YouTube ToS and technically impossible without a server. **Not implemented on purpose.** |
| Background audio for YouTube with the screen off / video hidden | ❌ | Not allowed by YouTube's embed rules |
| Offline playback | ✅ (own files) | Import files you own, or download CC/public-domain audio from a direct URL (host must allow CORS) |
| App opens without internet | ✅ | Service worker caches the shell; offline songs play from IndexedDB |
| Spotify-style synced lyrics | ✅ | LRCLIB public API (CORS-enabled, no key), cached per song for offline use |
| Cover art for imported MP3s | ✅ | Embedded ID3 picture first, otherwise looked up via the iTunes Search API and stored as a small image in IndexedDB |
| Hiding the API key | ❌ | Static sites can't keep secrets. Mitigate with an **HTTP-referrer restriction** + API restriction on the key. |

## 3. Tech stack

- React 18 + Vite 6 (`@vitejs/plugin-react`)
- Plain CSS with custom properties (no UI framework)
- Browser APIs: IndexedDB, localStorage, Service Worker, Media Session, Storage Manager
- YouTube Data API v3 + YouTube IFrame Player API
- LRCLIB lyrics API (https://lrclib.net)
- iTunes Search API (cover art for imported songs)
- GitHub Actions → GitHub Pages

## 4. Project structure

```
tunebox/
├── .github/workflows/deploy.yml   # build + deploy to Pages on push to main
├── public/
│   ├── sw.js                      # offline app-shell cache
│   ├── manifest.webmanifest       # installable PWA
│   └── icon.svg
├── src/
│   ├── main.jsx                   # providers + SW registration
│   ├── App.jsx                    # layout + hash router + error boundary
│   ├── context/
│   │   ├── PlayerContext.jsx      # queue, shuffle/repeat, YouTube + <audio> engines
│   │   ├── LibraryContext.jsx     # saved songs, offline imports, playlists, recents
│   │   └── ToastContext.jsx       # user feedback
│   ├── lib/
│   │   ├── db.js                  # tiny IndexedDB wrapper
│   │   ├── lyrics.js              # LRCLIB client, .lrc parser, lyrics cache + hook
│   │   ├── id3.js                 # dependency-free ID3v1/v2 tag + cover reader
│   │   ├── cover.js               # iTunes cover art lookup + image downscaling
│   │   ├── titles.js              # song title / artist clean-up rules
│   │   ├── youtube.js             # Data API client, title parsing, iframe loader
│   │   ├── router.js, hooks.js, settings.js, format.js
│   ├── components/
│   │   ├── Sidebar.jsx (+ MobileNav), PlayerBar.jsx, NowPlayingPanel.jsx
│   │   ├── TrackList.jsx, TrackMenu.jsx, Card.jsx, Artwork.jsx
│   │   ├── EditTrackModal.jsx, CleanupModal.jsx
│   │   ├── ImportPanel.jsx, Modal.jsx, States.jsx, ErrorBoundary.jsx, Icons.jsx
│   ├── pages/
│   │   ├── Home.jsx, Search.jsx, Artist.jsx
│   │   ├── Library.jsx, Playlists.jsx, Playlist.jsx, Settings.jsx
│   │   ├── Lyrics.jsx             # synced lyrics view
│   └── styles/global.css
├── index.html, vite.config.js, package.json
```

## 5. Features

- **Home** – greeting, quick-access tiles, recently played, trending music (YouTube chart), your playlists, offline songs, moods.
- **Search** – debounced search (query lives in the URL), Songs / Artists tabs, instant matches from your library (works offline), skeleton loaders, quota/key/offline errors.
- **Artist** – channel header + most popular uploads.
- **Player bar** – play/pause, previous/next, shuffle, repeat (off/all/one), seek, volume/mute, like; artwork, title, artist, progress. Space / Shift+← / Shift+→ shortcuts. Lock-screen controls via Media Session.
- **Now playing panel** – video, details and editable queue; floats as a mini-player on small screens.
- **Your Library** – ♥ saved YouTube songs (stream) and **downloaded** songs (offline), filter/sort/search, drag-and-drop import, import from URL, storage usage.
- **Imported MP3 details** – title, artist, album and cover are read from the file's ID3 tags (file name as fallback). Titles are cleaned automatically: album names in brackets, "EP 1/5", track numbers and "(Official Video)" noise are removed. **Edit details** in a song's ⋯ menu changes title/artist/album; **Clean up titles** in Your Library tidies many songs at once and can set one artist for all ticked songs. Songs with no embedded cover get one from the iTunes Search API automatically, based on title + artist (studio versions preferred over live/remix, the song's album preferred when known, album cover as fallback, and once one song is matched, the album's track list is fetched so every other song from that album gets the same cover at once). Titles are cleaned before searching, and Apple rate limits are handled by waiting and retrying. **Find missing covers** in Your Library retries all songs without a cover. Only confident matches are used; misses are retried after 3 days or whenever a song is renamed, and "Find cover art" in a song's ⋯ menu retries immediately. Covers are saved locally so they show offline.
- **Playlists** – create, rename/describe, delete, add from any song's ⋯ menu, reorder, remove, play/shuffle.
- **Lyrics** – 🎤 button in the player. Time-synced lines highlight and auto-scroll with the song (scrolling by hand pauses auto-scroll); click a line to jump there. Falls back to plain lyrics, shows "Instrumental", or lets you search LRCLIB manually and pick the right version ("Wrong lyrics?"). A ±0.5 s timing control fixes music videos with intros. Lyrics are fetched in the background for every song you play and cached in IndexedDB, so they also work offline.
- **GitHub sync** – keep your songs in a GitHub repo (ideally **private**) and every device that opens Bekify gets them. On each launch, and whenever the connection returns, the app lists the repo's audio files (one API call), compares each file's git SHA with what this device already has, and downloads only new or changed songs; songs deleted from the repo are removed. Offline, the songs already downloaded keep playing. An interrupted sync resumes next time. Public repos need no token; private repos use a fine-grained, read-only token stored only in that browser. Files must be under 100 MB and not in Git LFS.
- **Settings** – GitHub sync, API key (tested on save), storage meter, request persistent storage, wipe all data.

## 6. Run locally

```bash
npm install
npm run dev
```

Open http://localhost:5173, go to **Settings**, paste a YouTube API key.

### Getting a YouTube API key (free)

1. Go to https://console.cloud.google.com/ → create a project.
2. **APIs & Services → Library →** enable **YouTube Data API v3**.
3. **Credentials → Create credentials → API key**.
4. Edit the key: **Application restrictions → Websites** → add `http://localhost:5173/*` and `https://<your-user>.github.io/*`. **API restrictions →** YouTube Data API v3.

Free quota: 10,000 units/day. One search ≈ 101 units (search + durations), trending ≈ 1 unit. Results are cached per browser session.

## 7. Deploy to GitHub Pages

Live site: **https://beharb.github.io/bekify/**

### Option A — one command (used for this repo)

```bash
npm run deploy
```

Builds the app and pushes `dist/` to the `gh-pages` branch; GitHub Pages serves that branch
(Settings → Pages → Deploy from a branch → `gh-pages` / root). Run it again after every change.

### Option B — automatic on every push (GitHub Actions)

`.github/workflows/deploy.yml` builds and deploys on each push to `main`. To use it instead:
Settings → Pages → Source: **GitHub Actions**. (Pushing workflow files from the GitHub CLI
needs the `workflow` permission: `gh auth refresh -h github.com -s workflow`.)

Optional: add a repository secret `YT_API_KEY` to bake a default key into Action builds
(still visible to visitors — keep the referrer restriction on). Without it, each
user enters their own key in Settings.

## 8. Legal notes

- YouTube content is only streamed through the official embedded player; nothing is downloaded, converted or cached.
- The embedded player stays visible while a YouTube track plays.
- Offline audio comes only from files the user supplies or explicitly-licensed sources (Creative Commons, public domain). Good sources: Internet Archive, Free Music Archive, ccMixter.
- Songs synced from GitHub: keep the repo **private**. A public repo (or Pages site) full of commercial music is redistribution, which GitHub takes down on DMCA notices.
- All user data stays in the user's browser. (Internal storage keys still use the app's original working name, `tunebox`, so existing libraries survive the rename.)
- Cover art comes from Apple's public iTunes Search API, which Apple provides for linking to and promoting its catalogue. Fine for a school project; a commercial app should check Apple's terms or use a licensed artwork source.
- Lyrics come from LRCLIB, a community-maintained database. Lyrics are copyrighted; commercial services like Spotify license them (e.g. from Musixmatch). That's fine for a non-commercial school project, but a real product would need a licensed provider.
