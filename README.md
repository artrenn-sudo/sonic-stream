# SonicStream

SonicStream is a cross-platform web and Windows desktop music streaming application. It combines a Spotify-inspired three-column library and navigation architecture with SoundCloud-style interactive waveform playback, a 5-band Web Audio equalizer, synced `.lrc` lyrics, and an Electron desktop wrapper with system tray integration.

## Architecture and Tech Stack

| Layer | Technology / Library | Version |
| :--- | :--- | :--- |
| Frontend UI | React, TypeScript, Vite | React `^19.3.1`, TypeScript `~7.0.2`, Vite `^8.4.0` |
| Styling & Motion | Tailwind CSS (`@tailwindcss/vite`), Framer Motion, Lucide React | Tailwind `^4.3.5`, Framer Motion `^15.0.2`, Lucide `^1.91.0` |
| Audio Engine | HTML5 `<audio>`, Web Audio API (`AudioContext`, `BiquadFilterNode`), MediaSession API | Browser Native |
| Backend API | Node.js, Express, Multer, CORS | Express `^5.3.0`, Multer `^2.5.0`, CORS `^2.8.6` |
| Auth & Security | JSON Web Tokens (`jsonwebtoken`), `bcryptjs` | JWT `^9.0.3`, bcryptjs `^3.0.3` |
| Database | SQLite (`sqlite3`) | `^6.0.1` |
| Desktop Wrapper | Electron, `electron-builder` | Electron `^45.7.0`, electron-builder `^26.18.0` |

```text
+-------------------------------------------------------------------+
|                     Electron Main (electron/main.js)              |
|  - Spawns server/index.js with ELECTRON_RUN_AS_NODE=1             |
|  - Polls GET http://localhost:4000/api/health                     |
|  - Manages BrowserWindow (1280x800) & System Tray IPC             |
+---------------------------------+---------------------------------+
                                  |
                                  v
+---------------------------------+---------------------------------+
|                 React Client (client/src/)                        |
|  - 3-Column Resizable Shell + Drag Splitters (localStorage)       |
|  - PlayerContext: <audio> + 5-Band BiquadFilterNode EQ + Speed    |
|  - WaveformCanvas: AudioContext.decodeAudioData -> <canvas>       |
|  - Fetch REST API + Bearer JWT Authorization                      |
+---------------------------------+---------------------------------+
                                  | HTTP / REST + Static /uploads
                                  v
+---------------------------------+---------------------------------+
|                 Express Server (server/index.js :4000)            |
|  - routes/auth.js      -> Register, Login, Me                     |
|  - routes/profile.js   -> Profile update, Multer avatar upload    |
|  - routes/library.js   -> Playlists CRUD, Artists, Albums, Likes  |
|  - routes/tracks.js    -> Search, Track upload, File download     |
+---------------------------------+---------------------------------+
                                  |
                                  v
+---------------------------------+---------------------------------+
|                 SQLite Database (server/sonic.db)                 |
|  - users, artists, albums, tracks, playlists,                     |
|    playlist_tracks, user_likes                                    |
+-------------------------------------------------------------------+
```

## Core Features

### Layout and Navigation
- Three-column floating layout (`#000000` outer frame, `#121212` rounded panels) with two interactive `col-resize` drag splitters (`LeftSidebar` clamped `72px` to `420px`; `RightSidebar` clamped `260px` to `420px`).
- Automatic Compact Mode in `Your Library` when the left sidebar is resized below `130px`, with layout dimensions persisted in `localStorage`.
- Working `<` and `>` navigation history stack across Home, Search, Playlist, Album, Artist, Liked Songs, Lyrics, and Profile views.
- Dynamic ambient color extraction (`extractDominantColor` on an offscreen `32x32` `<canvas>`) applied to the Expanded Now Playing overlay, Lyrics view, Right Sidebar lyrics preview, and Detail view headers.

### Authentication and Profiles
- JWT-based registration (`POST /api/auth/register`), login (`POST /api/auth/login`), and session restoration (`GET /api/auth/me`) using `bcryptjs` password hashing.
- Profile editor supporting custom `display_name`, `bio`, preset or custom image/GIF avatar uploads (`server/uploads/avatars/`), and live `--accent-color` theme switching (`#1DB954`, `#FF5500`, `#A855F7`, `#06B6D4`).

### Search and Upload Studio
- Top Bar search input with a `250ms` debounced autocomplete dropdown (top tracks, artists, albums, and playlists) and a full Search view (`All`, `Tracks`, `Artists`, `Albums`, `Playlists` tabs, Browse Genres grid, and `localStorage` recent searches).
- Drag-and-drop Upload Studio modal accepting `.mp3`, `.wav`, `.flac`, `.ogg`, and `.m4a` audio files, optional cover images, and optional `canvas_gif` animations. Extracts track duration via browser `Audio` metadata and auto-creates matching artist and album records in SQLite.
- Track context menu (`...` and right-click) supporting `Play Next`, `Add to Queue`, `Add to Playlist` submenu, `Remove from this Playlist`, `Go to Artist`, `Go to Album`, `Like / Unlike`, and `Download MP3`.

### Audio Engine, Equalizer, and Interactive Waveform
- Global `PlayerContext` managing a single HTML5 `<audio crossOrigin="anonymous">` element with `playTrack`, `togglePlay`, `seek`, `setVolume`, `toggleMute`, `prevTrack` (restarts track if `> 3s`), `nextTrack`, `toggleShuffle`, `cycleRepeat` (`off` -> `all` -> `one`), and `stopAndDismiss`.
- Lazy Web Audio graph routing `<audio>` through a `MediaElementAudioSourceNode` and 5 `BiquadFilterNode` bands (`60Hz`, `230Hz`, `910Hz`, `3.6kHz`, `14kHz`, `-12dB` to `+12dB`) with presets (`Flat`, `Bass Boost`, `Vocal`, `Pop`, `Electronic`) and playback speed control (`0.5x` to `2.0x`).
- SoundCloud-style `WaveformCanvas` decoding audio via `AudioContext.decodeAudioData` into 92 normalized bars with accent-colored progress and click-to-seek hover time preview.
- Swipe-to-dismiss Mini-Player Bar (`drag="x"` past `35%` width) and full-screen Expanded Now Playing overlay (`drag="y"` to collapse, optional blurred `canvas_gif_url` motion background).
- Draggable `QueuePanel` using Framer Motion `Reorder` for user-queued tracks alongside `Now Playing` and upcoming context tracks.
- Synced `.lrc` lyrics parser (`[mm:ss.xx]`) with active-line highlighting, smooth auto-scroll, and click-to-seek, plus plain-text fallback.
- Global keyboard shortcuts (`Space` play/pause, `ArrowLeft`/`ArrowRight` seek `-5s`/`+5s`, `M` mute, `Ctrl+K` focus search) and `navigator.mediaSession` hardware media key integration.

### Electron Desktop Integration
- `electron/main.js` automatically spawns `server/index.js` using `ELECTRON_RUN_AS_NODE=1`, polls `http://localhost:4000/api/health`, and opens a dark `1280x800` (`minWidth: 1024`, `minHeight: 680`) `BrowserWindow`.
- System Tray integration with `Show SonicStream`, `Play/Pause` (via `electron/preload.js` IPC), and `Quit`. Closing the window hides it to the tray while audio continues playing.

## Database Schema

SQLite database (`server/sonic.db`, initialized automatically by `server/db.js`):

- `users`: `id`, `username` (UNIQUE), `password_hash`, `display_name`, `avatar_url`, `bio`, `accent_color`, `created_at`
- `artists`: `id`, `name`, `avatar_url`, `bio`
- `albums`: `id`, `title`, `artist_id` (FK -> `artists.id`), `cover_url`, `release_year`
- `tracks`: `id`, `title`, `artist_id` (FK -> `artists.id`), `album_id` (FK -> `albums.id`), `file_url`, `cover_url`, `canvas_gif_url`, `duration_sec`, `genre`, `lyrics`, `play_count`, `created_at`
- `playlists`: `id`, `user_id` (FK -> `users.id`), `title`, `description`, `cover_url`, `created_at`
- `playlist_tracks`: `playlist_id` (FK -> `playlists.id`), `track_id` (FK -> `tracks.id`), `position`, `added_at`
- `user_likes`: `user_id` (FK -> `users.id`), `track_id` (FK -> `tracks.id`), `created_at`

## API Reference

| Group | Method & Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| System | `GET /api/health` | Public | Server health check (`{ status: "ok" }`) |
| System | `GET /api/home` | Public | Returns `playlists`, `artists`, and `albums` for Home and Library |
| Auth & Profile | `POST /api/auth/register` | Public | Register user and return JWT + user profile |
| Auth & Profile | `POST /api/auth/login` | Public | Authenticate user and return JWT + user profile |
| Auth & Profile | `GET /api/auth/me` | Bearer | Return current authenticated user |
| Auth & Profile | `PUT /api/profile` | Bearer | Update `display_name`, `bio`, `accent_color`, and `avatar_url` |
| Auth & Profile | `POST /api/profile/avatar` | Bearer | Upload custom avatar image (`.jpg`, `.png`, `.webp`, `.gif`) |
| Library & Playlists | `GET /api/playlists/:id` | Optional | Get playlist metadata and ordered tracks |
| Library & Playlists | `POST /api/playlists` | Bearer | Create a new playlist |
| Library & Playlists | `PUT /api/playlists/:id` | Bearer | Update owned playlist title and description |
| Library & Playlists | `DELETE /api/playlists/:id` | Bearer | Delete an owned playlist |
| Library & Playlists | `POST /api/playlists/:id/tracks` | Bearer | Add a track to an owned playlist |
| Library & Playlists | `DELETE /api/playlists/:id/tracks/:trackId` | Bearer | Remove a track from an owned playlist |
| Library & Playlists | `GET /api/artists/:id` | Optional | Get artist details, tracks, and discography |
| Library & Playlists | `GET /api/albums/:id` | Optional | Get album details, artist, and tracklist |
| Library & Playlists | `GET /api/likes` | Bearer | List user's liked tracks |
| Library & Playlists | `POST /api/likes/:trackId` | Bearer | Toggle like status on a track |
| Search, Upload & Download | `GET /api/search?q=<query>` | Optional | Search across tracks, artists, albums, and playlists |
| Search, Upload & Download | `POST /api/tracks/upload` | Bearer | Upload audio, optional cover, and optional `canvas_gif` |
| Search, Upload & Download | `GET /api/tracks/:id/download` | Public | Stream track file as attachment download |

## Prerequisites and Local Setup

- **Node.js** `v20+` (verified with `v24.19.0`) and **npm** (`11.17.0`).

### 1. Install Dependencies

```bash
# Backend
cd server
npm install

# Frontend
cd ../client
npm install

# Root Electron Desktop Wrapper
cd ..
npm install
```

### 2. Seed the Database

Generates `server/sonic.db`, two sample `.wav` tracks in `server/uploads/audio/`, sample artists/albums/playlist, and the seeded demo user (`demo` / `demo123`):

```bash
node server/seed.js
```

### 3. Run in Web Mode

Start the Express API (`http://localhost:4000`) and Vite dev server (`http://localhost:5173`) in separate terminals:

```bash
# Terminal 1 (Backend)
node server/index.js

# Terminal 2 (Frontend)
cd client
npm run dev
```

### 4. Run in Electron Desktop Dev Mode

With the Vite dev server running on `http://localhost:5173`:

```bash
npm run desktop:dev
```

## Building the Windows Desktop Executable

To compile the production React bundle (`client/dist/`) and package the Windows installer via `electron-builder`:

```bash
npm run desktop:build
```

Packaged installers and unpacked artifacts are written to `release/`.

## Project Structure

```text
sonic-stream/
├── .gitignore
├── package.json
├── README.md
├── electron/
│   ├── main.js
│   └── preload.js
├── client/
│   ├── index.html
│   ├── package.json
│   ├── vite.config.ts
│   └── src/
│       ├── App.tsx
│       ├── index.css
│       ├── main.tsx
│       ├── api/
│       │   └── client.ts
│       ├── context/
│       │   └── PlayerContext.tsx
│       ├── types/
│       │   └── music.ts
│       ├── utils/
│       │   ├── ambientColor.ts
│       │   └── lrcParser.ts
│       └── components/
│           ├── AuthModal.tsx
│           ├── CreatePlaylistModal.tsx
│           ├── DetailView.tsx
│           ├── EqSpeedPopover.tsx
│           ├── ExpandedPlayerOverlay.tsx
│           ├── HomeView.tsx
│           ├── LeftSidebar.tsx
│           ├── LyricsView.tsx
│           ├── PlayerBar.tsx
│           ├── ProfileView.tsx
│           ├── QueuePanel.tsx
│           ├── ResizeHandle.tsx
│           ├── RightSidebar.tsx
│           ├── SearchView.tsx
│           ├── Toast.tsx
│           ├── TopBar.tsx
│           ├── TrackContextMenu.tsx
│           ├── UploadStudioModal.tsx
│           └── WaveformCanvas.tsx
└── server/
    ├── db.js
    ├── index.js
    ├── package.json
    ├── seed.js
    ├── middleware/
    │   └── auth.js
    ├── routes/
    │   ├── auth.js
    │   ├── library.js
    │   ├── profile.js
    │   └── tracks.js
    └── uploads/
        └── audio/
            ├── demo_chill.wav
            └── demo_synth.wav
```
