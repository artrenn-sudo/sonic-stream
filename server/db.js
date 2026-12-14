const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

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
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS artists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      avatar_url TEXT DEFAULT '',
      bio TEXT DEFAULT '',
      spotify_id TEXT DEFAULT ''
    )
  `);

  const artistCols = await all('PRAGMA table_info(artists)');
  const artistColNames = new Set(artistCols.map((c) => c.name));
  if (!artistColNames.has('spotify_id')) {
    await run("ALTER TABLE artists ADD COLUMN spotify_id TEXT DEFAULT ''");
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
      spotify_id TEXT DEFAULT '',
      video_url TEXT DEFAULT '',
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
  if (!colNames.has('spotify_id')) {
    await run("ALTER TABLE tracks ADD COLUMN spotify_id TEXT DEFAULT ''");
  }
  if (!colNames.has('video_url')) {
    await run("ALTER TABLE tracks ADD COLUMN video_url TEXT DEFAULT ''");
  }

  await run(`
    UPDATE tracks
    SET is_preview = 1
    WHERE is_preview = 0
      AND file_url NOT LIKE '%/uploads/audio/full_%'
      AND file_url NOT LIKE '%/uploads/audio/yt_%'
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
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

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
      played_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE
    )
  `);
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
};
