# SonicStream v1.0.0 Release Notes

## Highlights

- **Standalone Portable Packaging:** Bundles `yt-dlp` and `ffmpeg` directly inside the desktop installer for Windows (`.exe`) and macOS (`.dmg`), requiring zero external dependencies.
- **Spotify Catalog, Public Playlists, and Daily Charts:** Live search and full discography hydration for artists, albums, EPs, singles, public playlists (with automatic embed fallback), and daily Top 50 regional/global charts.
- **Dual-Deck Crossfade Mixing:** Gapless playlist and album mixing with `Auto` (`5s` Blend) and customizable per-transition gain curves, duration (`1s` to `12s`), and center bass swap.
- **5-Band Web Audio Equalizer and Waveform Scrubbing:** Real-time 5-band parametric EQ (`60Hz` to `14kHz`) with genre presets, playback speed control (`0.5x` to `2.0x`), and decoded waveform visualization.
- **Synchronized 720p Music Videos and Lyrics:** Single-source switching between Audio and 720p Official Music Videos with Artist + Title-Match Guard, progressive HTTP 403 fallback, side-by-side resizable synced `.lrc` lyrics, per-track sync offset, fullscreen auto-hiding controls, and keyboard volume/seek shortcuts.
- **Floating Mini-Player and System Tray:** Independent always-on-top mini-player window and configurable close-to-tray behavior.

## Release Artifacts

| Platform | Architecture | File |
| :--- | :--- | :--- |
| Windows 10 / 11 | x64 | `SonicStream Setup 1.0.0.exe` |
| macOS (Apple Silicon M1/M2/M3/M4) | arm64 | `SonicStream-1.0.0-arm64.dmg` |
| macOS (Intel) | x64 | `SonicStream-1.0.0-x64.dmg` |

## Installation Instructions

### Windows
1. Download and run `SonicStream Setup 1.0.0.exe`.
2. If Windows Defender SmartScreen shows **Windows protected your PC**, click **More info** and then click **Run anyway**.
3. SonicStream installs and launches automatically.

### macOS
1. Download `SonicStream-1.0.0-arm64.dmg` (Apple Silicon) or `SonicStream-1.0.0-x64.dmg` (Intel).
2. Open the `.dmg` and drag **SonicStream.app** to **Applications**.
3. Open **Terminal** and run the following command once to clear the unsigned Gatekeeper quarantine attribute:
   ```bash
   xattr -cr /Applications/SonicStream.app
   ```
4. Launch **SonicStream** from `Applications`.
