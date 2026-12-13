const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const { promisify } = require('util');
const express = require('express');
const { UPLOADS_ROOT, get, run } = require('../db');

const execFileAsync = promisify(execFile);
const router = express.Router();

const AUDIO_DIR = path.join(UPLOADS_ROOT, 'audio');
const COVERS_DIR = path.join(UPLOADS_ROOT, 'covers');
const inFlightImports = new Map();

function ensureUploadDirs() {
  fs.mkdirSync(AUDIO_DIR, { recursive: true });
  fs.mkdirSync(COVERS_DIR, { recursive: true });
}

function sanitizeVideoId(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!/^[a-zA-Z0-9_-]{4,32}$/.test(trimmed)) return '';
  return trimmed;
}

async function getTrackWithJoins(trackId) {
  return get(
    `SELECT t.id, t.title, t.artist_id, t.album_id, t.file_url, t.cover_url,
            t.canvas_gif_url, t.duration_sec, t.genre, t.lyrics, t.play_count, t.created_at,
            ar.name AS artist_name,
            al.title AS album_title
     FROM tracks t
     LEFT JOIN artists ar ON ar.id = t.artist_id
     LEFT JOIN albums al ON al.id = t.album_id
     WHERE t.id = ?`,
    [trackId]
  );
}

router.get('/search', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!q) {
    return res.status(400).json({ error: 'Search query q is required' });
  }

  const limit = Math.max(1, Math.min(20, Number(req.query.limit) || 8));

  try {
    const { stdout } = await execFileAsync(
      'yt-dlp',
      ['--flat-playlist', '--dump-json', '--no-warnings', `ytsearch${limit}:${q}`],
      { timeout: 25000, maxBuffer: 10 * 1024 * 1024 }
    );

    const results = [];
    const lines = stdout.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const entry = JSON.parse(trimmed);
        const videoId = sanitizeVideoId(entry.id || '');
        if (!videoId) continue;

        const thumbnail =
          entry.thumbnail ||
          (Array.isArray(entry.thumbnails) && entry.thumbnails.length > 0
            ? entry.thumbnails[entry.thumbnails.length - 1].url
            : '');

        results.push({
          videoId,
          title: entry.title || 'Untitled Video',
          artist: entry.uploader || entry.channel || 'YouTube',
          duration_sec: Math.max(0, Math.round(Number(entry.duration) || 0)),
          thumbnail: thumbnail || '',
          url: entry.url || `https://www.youtube.com/watch?v=${videoId}`,
        });
      } catch {
        // Skip malformed NDJSON lines.
      }
    }

    return res.json({ results });
  } catch (err) {
    console.error('yt-dlp search error:', err);
    if (err && err.code === 'ENOENT') {
      return res.status(500).json({
        error: 'yt-dlp is not installed or not available on PATH',
      });
    }
    return res.status(500).json({
      error: err?.message || 'Online search failed',
    });
  }
});

async function downloadCoverImage(thumbnailUrl, videoId) {
  if (!thumbnailUrl || typeof thumbnailUrl !== 'string') return '';
  try {
    const response = await fetch(thumbnailUrl);
    if (!response.ok) return '';
    const arrayBuffer = await response.arrayBuffer();
    const coverPath = path.join(COVERS_DIR, `yt_${videoId}.jpg`);
    fs.writeFileSync(coverPath, Buffer.from(arrayBuffer));
    return `/uploads/covers/yt_${videoId}.jpg`;
  } catch {
    return '';
  }
}

async function performImport({ videoId, title, artist, duration_sec, thumbnail }) {
  ensureUploadDirs();

  const fileUrl = `/uploads/audio/yt_${videoId}.mp3`;
  const existing = await get(
    `SELECT t.id, t.title, t.artist_id, t.album_id, t.file_url, t.cover_url,
            t.canvas_gif_url, t.duration_sec, t.genre, t.lyrics, t.play_count, t.created_at,
            ar.name AS artist_name,
            al.title AS album_title
     FROM tracks t
     LEFT JOIN artists ar ON ar.id = t.artist_id
     LEFT JOIN albums al ON al.id = t.album_id
     WHERE t.file_url = ?`,
    [fileUrl]
  );

  if (existing) {
    return { track: { ...existing, is_liked: false }, cached: true };
  }

  const outputTemplate = path.join(AUDIO_DIR, `yt_${videoId}.%(ext)s`);
  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;

  await execFileAsync(
    'yt-dlp',
    [
      '-x',
      '--audio-format',
      'mp3',
      '--audio-quality',
      '0',
      '--no-playlist',
      '--no-warnings',
      '-o',
      outputTemplate,
      watchUrl,
    ],
    { timeout: 120000, maxBuffer: 10 * 1024 * 1024 }
  );

  const expectedMp3Path = path.join(AUDIO_DIR, `yt_${videoId}.mp3`);
  if (!fs.existsSync(expectedMp3Path)) {
    throw new Error('Audio conversion failed: expected MP3 output not found');
  }

  const coverUrl = await downloadCoverImage(thumbnail, videoId);
  const safeTitle = (typeof title === 'string' && title.trim()) || `YouTube Track ${videoId}`;
  const safeArtist = (typeof artist === 'string' && artist.trim()) || 'YouTube';
  const safeDuration = Math.max(0, Math.round(Number(duration_sec) || 0));

  let artistRow = await get(
    'SELECT id FROM artists WHERE name = ? COLLATE NOCASE',
    [safeArtist]
  );
  if (!artistRow) {
    const artistRes = await run(
      'INSERT INTO artists (name, avatar_url, bio) VALUES (?, ?, ?)',
      [safeArtist, coverUrl, 'Imported via SonicStream Discover']
    );
    artistRow = { id: artistRes.lastID };
  }

  const albumTitle = 'YouTube Imports';
  let albumRow = await get(
    'SELECT id, cover_url FROM albums WHERE title = ? COLLATE NOCASE AND artist_id = ?',
    [albumTitle, artistRow.id]
  );
  if (!albumRow) {
    const albumRes = await run(
      'INSERT INTO albums (title, artist_id, cover_url, release_year) VALUES (?, ?, ?, ?)',
      [albumTitle, artistRow.id, coverUrl, new Date().getFullYear()]
    );
    albumRow = { id: albumRes.lastID };
  } else if (coverUrl && !albumRow.cover_url) {
    await run('UPDATE albums SET cover_url = ? WHERE id = ?', [coverUrl, albumRow.id]);
  }

  const insertRes = await run(
    `INSERT INTO tracks
      (title, artist_id, album_id, file_url, cover_url, canvas_gif_url, duration_sec, genre, lyrics)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [safeTitle, artistRow.id, albumRow.id, fileUrl, coverUrl, '', safeDuration, 'Online', '']
  );

  const created = await getTrackWithJoins(insertRes.lastID);
  return { track: { ...created, is_liked: false }, cached: false };
}

router.post('/import', async (req, res) => {
  const videoId = sanitizeVideoId(req.body?.videoId);
  if (!videoId) {
    return res.status(400).json({ error: 'Valid videoId is required' });
  }

  let promise = inFlightImports.get(videoId);
  if (!promise) {
    promise = performImport({
      videoId,
      title: req.body?.title,
      artist: req.body?.artist,
      duration_sec: req.body?.duration_sec,
      thumbnail: req.body?.thumbnail,
    }).finally(() => {
      inFlightImports.delete(videoId);
    });
    inFlightImports.set(videoId, promise);
  }

  try {
    const result = await promise;
    return res.json(result);
  } catch (err) {
    console.error('yt-dlp import error:', err);
    if (err && err.code === 'ENOENT') {
      return res.status(500).json({
        error: 'yt-dlp or ffmpeg is not installed or not available on PATH',
      });
    }
    return res.status(500).json({
      error: err?.message || 'Failed to import online track',
    });
  }
});

module.exports = router;
