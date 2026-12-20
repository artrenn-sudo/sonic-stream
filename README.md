# SonicStream

SonicStream is a cross-platform desktop music and music video streaming client for Windows and macOS. It pairs an Electron, React, and TypeScript user interface with an embedded Express and SQLite backend, live Spotify Web API catalog metadata, daily chart feeds, synchronized `.lrc` lyrics, a 5-band Web Audio equalizer, dual-deck crossfade mixing, and on-demand `yt-dlp` and `ffmpeg` media caching.

## Architecture and Tech Stack

| Layer | Technology | Role |
| :--- | :--- | :--- |
| Desktop Shell | Electron (`electron-builder`) | Frameless/native window management, independent Floating Mini-Player window, System Tray IPC, in-process Express host |
| Frontend UI | React 19, TypeScript, Vite, Tailwind CSS 4, Framer Motion | Three-column resizable workspace, Expanded Now Playing overlay, Mixing transition curve editor, ErrorBoundary |
| Audio & Video | Dual HTML5 `<audio>` Decks, Web Audio API (`AudioContext`, `BiquadFilterNode`), HTML5 `<video>`, `MediaSession` | Gapless playback, 5-band equalizer, dual-deck crossfade transitions, single-source Audio/Video switching, SoundCloud-style waveform |
| Backend API | Node.js, Express 5, Multer, JWT, `bcryptjs` | Per-user authentication, library persistence, playlist CRUD, Jam session sync, metadata aggregation, media caching |
| Data & Media | SQLite (`sqlite3`), `yt-dlp`, `ffmpeg` | Local database in OS user data directory (`%APPDATA%\SonicStream` / `~/Library/Application Support/SonicStream`) and cached MP3/MP4 storage |
| External Data | Spotify Web API, Apple/iTunes RSS, Wikipedia REST API, LRCLIB | Artist profiles, full discographies, public playlists, daily Top 50 charts, artist biographies, and time-synced lyrics |

```text
+-----------------------------------------------------------------------+
|                    Electron Main (electron/main.js)                   |
|  - Configures SONIC_DATA_DIR, SONIC_BIN_DIR, and SONIC_ENV_PATH       |
|  - Starts Express + SQLite in-process on localhost:4000               |
|  - Manages Main BrowserWindow, Floating Mini-Player, and System Tray  |
+-----------------------------------+-----------------------------------+
                                    |
                                    v
+-----------------------------------+-----------------------------------+
|                     React Client (client/src/)                        |
|  - Resizable 3-Column Layout (Library | Main Viewport | Now Playing)  |
|  - PlayerContext: Dual-Deck Crossfade + 5-Band EQ + Audio/Video Sync  |
|  - WaveformCanvas, Synced Lyrics, TransitionEditorPanel               |
+-----------------------------------+-----------------------------------+
                                    | HTTP REST + Static /uploads
                                    v
+-----------------------------------+-----------------------------------+
|                   Express Server (server/index.js)                    |
|  - /api/auth, /api/profile   -> JWT auth, avatars, taste preferences  |
|  - /api/spotify              -> Live artists, albums, playlists, play |
|  - /api/discover, /api/tracks-> Unrestricted YouTube search, 720p MV  |
|  - /api/playlists, /api/jam  -> Playlist CRUD, collaborative Jam sync |
+-----------------------------------+-----------------------------------+
                                    |
                                    v
+-----------------------------------+-----------------------------------+
|               SQLite + Media Cache (SONIC_DATA_DIR)                   |
|  - sonic.db (users, artists, albums, tracks, playlists, history)      |
|  - uploads/ (audio/*.mp3, video/*.mp4, covers/*.jpg, avatars/*)       |
+-----------------------------------------------------------------------+
```

## Key Features

### Library and Discovery
- Live Spotify catalog search across artists, full album/EP/single discographies, tracks, and public playlists (with automatic embed tracklist fallback for editorial playlists).
- Daily Top 50 chart playlists (Global Top Hits, Top 50 - Vietnam, K-Pop Top 50) rendered with 2x2 collage artwork, plus personalized genre-based Home shelves.
- Structured Artist Profiles displaying verified status, real Monthly Listeners, follower counts, popular tracks, complete discography filters (`Popular releases`, `Albums`, `Singles and EPs`), related artists, and Wikipedia-backed biographies.
- Unrestricted YouTube search (`Online (YouTube)` tab) supporting official music videos, live stages, remixes, and long-form mixes with direct `Audio` and `Video` launch actions.
- Per-user library isolation across accounts and guest sessions, plus local Drag-and-Drop Upload Studio (`.mp3`, `.wav`, `.flac`, `.ogg`, `.m4a`).

### Audio Engine and 5-Band Equalizer
- Lazy Web Audio routing through 5 `BiquadFilterNode` bands (`60Hz`, `230Hz`, `910Hz`, `3.6kHz`, `14kHz`, `-12dB` to `+12dB`) with presets (`Flat`, `Bass Boost`, `Vocal`, `Pop`, `Electronic`).
- Variable playback rate (`0.5x` to `2.0x`), output device selection (`setSinkId`), interactive `WaveformCanvas` scrubbing, and `Download Album` / `Download All` batch caching for offline and gapless playback.

### Dual-Deck Mixing and Custom Transitions
- Available on both Playlists and Albums via the `Mix` action bar toggle.
- Dual-deck HTML5 `<audio>` crossfade engine supporting `Auto` (`5s` Blend) and per-track-pair `Custom` transitions (`1s` to `12s`) with configurable outgoing/incoming gain curves (`Smooth`, `Linear`, `Fast drop`, `Fast rise`, `Hold`), draggable SVG envelope handles, and optional center bass swap.

### Synchronized Video and Lyrics
- Instant single-source switching between `Audio` and `Video` (`720p` MP4 with Artist + Title-Match Guard and progressive HTTP 403 fallback) inside the Expanded Now Playing overlay without losing playback position.
- Side-by-side resizable synced `.lrc` lyrics (auto-fetched via LRCLIB) with per-track video lyric offset controls (`-0.5s` / `+0.5s` / `Reset`), custom auto-hiding fullscreen video control bar, and `Find Official MV` refresh.

### Floating Mini-Player and System Tray
- Independent always-on-top frameless Floating Mini-Player window synced over Electron IPC without resizing the main application window.
- System Tray icon and context menu (`Show SonicStream`, `Play/Pause`, `Quit`) with configurable window close (`X`) behavior (`Minimize to System Tray` vs `Pause & Quit application`).

---

## Installation and Usage (End Users)

Standalone desktop installers bundle `yt-dlp` and `ffmpeg` directly. End users do not need to install Node.js, Python, or external CLI tools.

### Windows Installation

1. Download `SonicStream Setup 1.0.0.exe` from the latest release.
2. Double-click `SonicStream Setup 1.0.0.exe` to start the installer.
3. Because internal builds are not signed with a commercial Authenticode certificate, Windows Defender SmartScreen will display **Windows protected your PC**:
   - Click **More info**.
   - Click **Run anyway**.
4. Wait for the one-click installer to finish; SonicStream launches automatically and creates a Desktop and Start Menu shortcut.

### macOS Installation (Apple Silicon and Intel)

1. Download the `.dmg` matching your Mac processor:
   - **Apple Silicon (M1 / M2 / M3 / M4):** `SonicStream-1.0.0-arm64.dmg`
   - **Intel Mac:** `SonicStream-1.0.0-x64.dmg`
2. Open the downloaded `.dmg` file and drag **SonicStream.app** into the **Applications** folder.
3. Because internal builds are unsigned, macOS Gatekeeper quarantines downloaded apps by default. Before opening the app for the first time, open **Terminal** and run this command once:

```bash
xattr -cr /Applications/SonicStream.app
```

4. Launch **SonicStream** from `Applications` or Spotlight.

### Quick Start and Keyboard Shortcuts

1. On first launch, click **Log in** in the top-right corner to create a local profile (and select your favorite genres to personalize the Home feed), or sign in with the seeded local account (`demo` / `demo123`).
2. Search any artist, song, album, public playlist, or YouTube video from the top search bar. Tracks and music videos cache automatically on first play into your local user data folder.

| Shortcut | Action |
| :--- | :--- |
| `Space` | Play / Pause active audio or video |
| `ArrowLeft` / `ArrowRight` | Seek backward `-5s` / forward `+5s` |
| `ArrowUp` / `ArrowDown` | Increase volume `+5%` / decrease volume `-5%` |
| `M` | Mute / Unmute audio |
| `Ctrl+K` (Windows) / `Cmd+K` (macOS) | Focus the top search bar |

---

## Local Development and Building

### Prerequisites
- **Node.js** `v20+` and **npm**
- **Git** (and **GitHub CLI** `gh` if publishing releases from the command line)

### 1. Install Dependencies

```bash
npm install
npm --prefix server install
npm --prefix client install
```

### 2. Configure `server/.env`

Copy `server/.env.example` to `server/.env` and populate your Spotify Web API Client Credentials:

```ini
PORT=4000
JWT_SECRET=change_me_in_production
SPOTIFY_CLIENT_ID=your_spotify_client_id
SPOTIFY_CLIENT_SECRET=your_spotify_client_secret
```

### 3. Run in Desktop Development Mode

Starts the Vite client dev server (`http://localhost:5173`), waits for readiness, and launches Electron with the in-process Express + SQLite backend (`http://localhost:4000`):

```bash
npm run desktop:dev
```

### 4. Build Windows Standalone Installer

Prepares standalone `yt-dlp.exe` and `ffmpeg.exe` binaries in `electron/bin/`, compiles the TypeScript/Vite frontend (`client/dist/`), and packages `release/SonicStream Setup 1.0.0.exe`:

```bash
npm run desktop:build
```

### 5. Publish Releases (Private Distribution and Cross-Platform CI)

- **One-Command Windows Private Release:**
  ```bash
  npm run release:win
  ```
  Verifies `gh` authentication, automatically routes internal builds (which bundle `server/.env`) to a private `<owner>/sonic-stream-releases` repository if the source repo is public, builds the `.exe` if missing, attaches `RELEASE_NOTES.md`, and prints the Release URL.

- **Automated Windows + macOS Builds (GitHub Actions):**
  Configure `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, and `JWT_SECRET` under repository **Settings -> Secrets and variables -> Actions**, then push a version tag (or trigger `Release Desktop Builds` via `workflow_dispatch`):
  ```bash
  git tag v1.0.0
  git push origin v1.0.0
  ```
  GitHub Actions builds `SonicStream Setup <version>.exe` on `windows-latest` and `SonicStream-<version>-arm64.dmg` + `SonicStream-<version>-x64.dmg` on `macos-latest`, attaching all installers to the GitHub Release.
