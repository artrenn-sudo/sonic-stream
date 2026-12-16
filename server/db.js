const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

function ensureCliToolsOnPath() {
  if (process.platform !== 'win32') return;
  const localAppData = process.env.LOCALAPPDATA;
  if (!localAppData) return;

  const extraDirs = [];
  const wingetLinks = path.join(localAppData, 'Microsoft', 'WinGet', 'Links');
  if (fs.existsSync(wingetLinks)) {
    extraDirs.push(wingetLinks);
  }

  const wingetPackages = path.join(localAppData, 'Microsoft', 'WinGet', 'Packages');
  if (fs.existsSync(wingetPackages)) {
    try {
      for (const pkg of fs.readdirSync(wingetPackages)) {
        const pkgDir = path.join(wingetPackages, pkg);
        if (/^yt-dlp\./i.test(pkg) && fs.existsSync(path.join(pkgDir, 'yt-dlp.exe'))) {
          extraDirs.push(pkgDir);
        } else if (/ffmpeg/i.test(pkg)) {
          if (fs.existsSync(path.join(pkgDir, 'ffmpeg.exe'))) {
            extraDirs.push(pkgDir);
          } else {
            for (const sub of fs.readdirSync(pkgDir)) {
              const binDir = path.join(pkgDir, sub, 'bin');
              if (fs.existsSync(path.join(binDir, 'ffmpeg.exe'))) {
                extraDirs.push(binDir);
              }
            }
          }
        }
      }
    } catch {
      // Ignore unreadable WinGet directories.
    }
  }

  if (extraDirs.length > 0) {
    const currentPath = process.env.PATH || process.env.Path || '';
    const existingLower = new Set(
      currentPath
        .split(path.delimiter)
        .map((p) => p.trim().toLowerCase())
        .filter(Boolean)
    );
    const toPrepend = extraDirs.filter((d) => !existingLower.has(d.toLowerCase()));
    if (toPrepend.length > 0) {
      process.env.PATH = `${toPrepend.join(path.delimiter)}${path.delimiter}${currentPath}`;
    }
  }
}

ensureCliToolsOnPath();

const DATA_ROOT = process.env.SONIC_DATA_DIR
  ? path.resolve(process.env.SONIC_DATA_DIR)
  : __dirname;
const UPLOADS_ROOT = path.join(DATA_ROOT, 'uploads');
const DB_PATH = path.join(DATA_ROOT, 'sonic.db');

fs.mkdirSync(DATA_ROOT, { recursive: true });
fs.mkdirSync(UPLOADS_ROOT, { recursive: true });

const db = new sqlite3.Database(DB_PATH);

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function onRun(err) {
      if (err) {
        reject(err);
      } else {
        resolve({ lastID: this.lastID, changes: this.changes });
      }
    });
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) {
        reject(err);
      } else {
        resolve(row);
      }
    });
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) {
        reject(err);
      } else {
        resolve(rows);
      }
    });
  });
}

function extractPrimaryArtist(rawName) {
  const full = String(rawName || '').trim();
  if (!full) return 'Artist';
  const primary = full
    .split(',')[0]
    .split(/\s+(?:feat\.?|ft\.?|featuring)\s+/i)[0]
    .trim();
  return primary || full;
}

async function cleanupMergedFeaturingArtists() {
  const candidates = await all(
    `SELECT id, name, avatar_url, bio
     FROM artists
     WHERE name LIKE '%,%'
        OR name LIKE '% feat.%'
        OR name LIKE '% feat %'
        OR name LIKE '% ft.%'
        OR name LIKE '% ft %'`
  );

  for (const merged of candidates) {
    const fullCredit = String(merged.name || '').trim();
    const primaryName = extractPrimaryArtist(fullCredit);
    if (!primaryName || primaryName.toLowerCase() === fullCredit.toLowerCase()) {
      continue;
    }

    let primaryArtist = await get(
      'SELECT id, name, avatar_url FROM artists WHERE name = ? COLLATE NOCASE AND id != ?',
      [primaryName, merged.id]
    );

    if (!primaryArtist) {
      const inserted = await run(
        'INSERT INTO artists (name, avatar_url, bio) VALUES (?, ?, ?)',
        [primaryName, merged.avatar_url || '', `${primaryName} on SonicStream`]
      );
      primaryArtist = {
        id: inserted.lastID,
        name: primaryName,
        avatar_url: merged.avatar_url || '',
      };
    } else if (!primaryArtist.avatar_url && merged.avatar_url) {
      await run('UPDATE artists SET avatar_url = ? WHERE id = ?', [
        merged.avatar_url,
        primaryArtist.id,
      ]);
    }

    // Preserve full credit on tracks and point artist_id to primary artist
    await run(
      `UPDATE tracks
       SET artist_credit = CASE
             WHEN artist_credit IS NULL OR artist_credit = '' THEN ?
             ELSE artist_credit
           END,
           artist_id = ?
       WHERE artist_id = ?`,
      [fullCredit, primaryArtist.id, merged.id]
    );

    // Re-link or deduplicate albums belonging to the merged artist row
    const mergedAlbums = await all('SELECT id, title, cover_url, release_year FROM albums WHERE artist_id = ?', [
      merged.id,
    ]);
    for (const mAlbum of mergedAlbums) {
      const existingPrimaryAlbum = await get(
        'SELECT id, cover_url FROM albums WHERE artist_id = ? AND title = ? COLLATE NOCASE AND id != ?',
        [primaryArtist.id, mAlbum.title, mAlbum.id]
      );
      if (existingPrimaryAlbum) {
        if (!existingPrimaryAlbum.cover_url && mAlbum.cover_url) {
          await run('UPDATE albums SET cover_url = ? WHERE id = ?', [
            mAlbum.cover_url,
            existingPrimaryAlbum.id,
          ]);
        }
        await run('UPDATE tracks SET album_id = ? WHERE album_id = ?', [
          existingPrimaryAlbum.id,
          mAlbum.id,
        ]);
        await run('DELETE FROM albums WHERE id = ?', [mAlbum.id]);
      } else {
        await run('UPDATE albums SET artist_id = ? WHERE id = ?', [
          primaryArtist.id,
          mAlbum.id,
        ]);
      }
    }

    await run('DELETE FROM artists WHERE id = ?', [merged.id]);
  }
}

function normalizeAlbumTitleKey(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/\s*\((deluxe|remastered|special|expanded|original soundtrack)[^)]*\)/gi, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

async function deduplicateAlbums() {
  const rows = await all(
    'SELECT id, title, artist_id, cover_url, release_year, spotify_id FROM albums ORDER BY id ASC'
  );
  const byTitleKey = new Map();
  for (const row of rows) {
    const key = normalizeAlbumTitleKey(row.title);
    if (!key) continue;
    const existing = byTitleKey.get(key);
    if (!existing) {
      byTitleKey.set(key, row);
      continue;
    }

    const bestCover = existing.cover_url || row.cover_url || '';
    const bestYear = existing.release_year || row.release_year || null;
    const bestSpId = existing.spotify_id || row.spotify_id || '';
    if (
      bestCover !== existing.cover_url ||
      bestYear !== existing.release_year ||
      bestSpId !== existing.spotify_id
    ) {
      await run(
        'UPDATE albums SET cover_url = ?, release_year = ?, spotify_id = ? WHERE id = ?',
        [bestCover, bestYear, bestSpId, existing.id]
      );
      existing.cover_url = bestCover;
      existing.release_year = bestYear;
      existing.spotify_id = bestSpId;
    }

    await run('UPDATE tracks SET album_id = ? WHERE album_id = ?', [
      existing.id,
      row.id,
    ]);
    await run('DELETE FROM albums WHERE id = ?', [row.id]);
  }
}

async function initDb() {
  await run('PRAGMA foreign_keys = ON');

  await run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL,
      avatar_url TEXT DEFAULT '',
      bio TEXT DEFAULT '',
      accent_color TEXT DEFAULT '#1DB954',
      favorite_genres TEXT DEFAULT '',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  const userCols = await all('PRAGMA table_info(users)');
  const userColNames = new Set(userCols.map((c) => c.name));
  if (!userColNames.has('favorite_genres')) {
    await run("ALTER TABLE users ADD COLUMN favorite_genres TEXT DEFAULT ''");
  }

  await run(`
    CREATE TABLE IF NOT EXISTS artists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      avatar_url TEXT DEFAULT '',
      bio TEXT DEFAULT '',
      spotify_id TEXT DEFAULT '',
      wikipedia_url TEXT DEFAULT ''
    )
  `);

  const artistCols = await all('PRAGMA table_info(artists)');
  const artistColNames = new Set(artistCols.map((c) => c.name));
  if (!artistColNames.has('spotify_id')) {
    await run("ALTER TABLE artists ADD COLUMN spotify_id TEXT DEFAULT ''");
  }
  if (!artistColNames.has('wikipedia_url')) {
    await run("ALTER TABLE artists ADD COLUMN wikipedia_url TEXT DEFAULT ''");
  }

  await run(`
    CREATE TABLE IF NOT EXISTS albums (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      artist_id INTEGER NOT NULL,
      cover_url TEXT DEFAULT '',
      release_year INTEGER,
      spotify_id TEXT DEFAULT '',
      FOREIGN KEY (artist_id) REFERENCES artists(id) ON DELETE CASCADE
    )
  `);

  const albumCols = await all('PRAGMA table_info(albums)');
  const albumColNames = new Set(albumCols.map((c) => c.name));
  if (!albumColNames.has('spotify_id')) {
    await run("ALTER TABLE albums ADD COLUMN spotify_id TEXT DEFAULT ''");
  }

  await run(`
    CREATE TABLE IF NOT EXISTS tracks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      artist_id INTEGER NOT NULL,
      album_id INTEGER,
      file_url TEXT NOT NULL,
      cover_url TEXT DEFAULT '',
      canvas_gif_url TEXT DEFAULT '',
      duration_sec INTEGER DEFAULT 0,
      genre TEXT DEFAULT '',
      lyrics TEXT DEFAULT '',
      play_count INTEGER DEFAULT 0,
      is_preview INTEGER DEFAULT 0,
      youtube_id TEXT DEFAULT '',
      video_youtube_id TEXT DEFAULT '',
      spotify_id TEXT DEFAULT '',
      video_url TEXT DEFAULT '',
      artist_credit TEXT DEFAULT '',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (artist_id) REFERENCES artists(id) ON DELETE CASCADE,
      FOREIGN KEY (album_id) REFERENCES albums(id) ON DELETE SET NULL
    )
  `);

  const trackCols = await all('PRAGMA table_info(tracks)');
  const colNames = new Set(trackCols.map((c) => c.name));
  if (!colNames.has('is_preview')) {
    await run('ALTER TABLE tracks ADD COLUMN is_preview INTEGER DEFAULT 0');
  }
  if (!colNames.has('youtube_id')) {
    await run("ALTER TABLE tracks ADD COLUMN youtube_id TEXT DEFAULT ''");
  }
  if (!colNames.has('video_youtube_id')) {
    await run("ALTER TABLE tracks ADD COLUMN video_youtube_id TEXT DEFAULT ''");
  }
  if (!colNames.has('spotify_id')) {
    await run("ALTER TABLE tracks ADD COLUMN spotify_id TEXT DEFAULT ''");
  }
  if (!colNames.has('video_url')) {
    await run("ALTER TABLE tracks ADD COLUMN video_url TEXT DEFAULT ''");
  }
  if (!colNames.has('artist_credit')) {
    await run("ALTER TABLE tracks ADD COLUMN artist_credit TEXT DEFAULT ''");
  }

  await run(`
    UPDATE tracks
    SET is_preview = 1
    WHERE is_preview = 0
      AND file_url != ''
      AND file_url NOT LIKE '%/uploads/audio/full_%'
      AND file_url NOT LIKE '%/uploads/audio/yt_%'
      AND file_url NOT LIKE '%/uploads/audio/sp_%'
      AND (
        file_url LIKE '%/uploads/audio/itunes_%'
        OR (duration_sec > 0 AND duration_sec <= 35)
      )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS playlists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      cover_url TEXT DEFAULT '',
      is_public INTEGER DEFAULT 1,
      folder_name TEXT DEFAULT '',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  const playlistCols = await all('PRAGMA table_info(playlists)');
  const playlistColNames = new Set(playlistCols.map((c) => c.name));
  if (!playlistColNames.has('is_public')) {
    await run('ALTER TABLE playlists ADD COLUMN is_public INTEGER DEFAULT 1');
  }
  if (!playlistColNames.has('folder_name')) {
    await run("ALTER TABLE playlists ADD COLUMN folder_name TEXT DEFAULT ''");
  }

  await run(`
    CREATE TABLE IF NOT EXISTS playlist_tracks (
      playlist_id INTEGER NOT NULL,
      track_id INTEGER NOT NULL,
      position INTEGER NOT NULL,
      added_at TEXT DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (playlist_id, track_id),
      FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE,
      FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS user_likes (
      user_id INTEGER NOT NULL,
      track_id INTEGER NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, track_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS listening_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      track_id INTEGER NOT NULL,
      user_id INTEGER DEFAULT 0,
      played_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE
    )
  `);

  const historyCols = await all('PRAGMA table_info(listening_history)');
  const historyColNames = new Set(historyCols.map((c) => c.name));
  if (!historyColNames.has('user_id')) {
    await run('ALTER TABLE listening_history ADD COLUMN user_id INTEGER DEFAULT 0');
  }

  await cleanupMergedFeaturingArtists();
  await deduplicateAlbums();
  await cleanupStaleVideoCache();
}

async function cleanupStaleVideoCache() {
  const videoDir = path.join(UPLOADS_ROOT, 'video');
  const rows = await all(
    "SELECT id, video_url, video_youtube_id FROM tracks WHERE (video_url IS NOT NULL AND video_url != '') OR (video_youtube_id IS NOT NULL AND video_youtube_id != '')"
  );

  for (const row of rows) {
    const rawUrl = String(row.video_url || '').split('?')[0].trim();
    const isOldMultiRes = /_\d{3,4}p\.mp4$/i.test(rawUrl);
    let fileValid = false;

    if (rawUrl && !isOldMultiRes) {
      const rel = rawUrl.replace(/^\/+/, '').replace(/^uploads[\\/]/, '');
      const diskPath = path.join(UPLOADS_ROOT, rel);
      try {
        fileValid = fs.existsSync(diskPath) && fs.statSync(diskPath).size > 0;
      } catch {
        fileValid = false;
      }
    }

    if (!fileValid) {
      await run("UPDATE tracks SET video_url = '', video_youtube_id = '' WHERE id = ?", [
        row.id,
      ]);
    }
  }

  if (fs.existsSync(videoDir)) {
    try {
      for (const name of fs.readdirSync(videoDir)) {
        if (
          /_\d{3,4}p\.mp4$/i.test(name) ||
          name.endsWith('.part') ||
          name.endsWith('.ytdl')
        ) {
          fs.unlinkSync(path.join(videoDir, name));
        }
      }
    } catch {
      // Ignore locked file errors during startup cleanup.
    }
  }
}

function closeDb() {
  return new Promise((resolve, reject) => {
    db.close((err) => {
      if (err) {
        reject(err);
      } else {
        resolve();
      }
    });
  });
}

module.exports = {
  db,
  DATA_ROOT,
  UPLOADS_ROOT,
  DB_PATH,
  run,
  get,
  all,
  initDb,
  closeDb,
  extractPrimaryArtist,
  normalizeAlbumTitleKey,
};
