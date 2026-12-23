const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const { promisify } = require('util');
const express = require('express');
const multer = require('multer');
const { UPLOADS_ROOT, all, get, run, extractPrimaryArtist } = require('../db');
const { optionalAuth, requireAuth } = require('../middleware/auth');
const { getYtDlpPath, withFfmpegArgs, withYtDlpArgs } = require('../utils/binaries');

const execFileAsync = promisify(execFile);
const router = express.Router();
const inFlightUpgrades = new Map();

const AUDIO_DIR = path.join(UPLOADS_ROOT, 'audio');
const COVERS_DIR = path.join(UPLOADS_ROOT, 'covers');
const GIFS_DIR = path.join(UPLOADS_ROOT, 'gifs');
const VIDEO_DIR = path.join(UPLOADS_ROOT, 'video');
const inFlightVideos = new Map();

[AUDIO_DIR, COVERS_DIR, GIFS_DIR, VIDEO_DIR].forEach((dir) =>
  fs.mkdirSync(dir, { recursive: true })
);

const uploadStorage = multer.diskStorage({
  destination: (_req, file, cb) => {
    if (file.fieldname === 'audio') {
      cb(null, AUDIO_DIR);
    } else if (file.fieldname === 'cover') {
      cb(null, COVERS_DIR);
    } else if (file.fieldname === 'canvas_gif') {
      cb(null, GIFS_DIR);
    } else {
      cb(new Error(`Unexpected upload field: ${file.fieldname}`));
    }
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const base = path
      .basename(file.originalname, ext)
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 40);
    cb(null, `${Date.now()}-${base || 'media'}${ext}`);
  },
});

const uploadTrackFiles = multer({
  storage: uploadStorage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (file.fieldname === 'audio') {
      const allowedAudio = ['.mp3', '.wav', '.flac', '.ogg', '.m4a'];
      if (allowedAudio.includes(ext)) return cb(null, true);
      return cb(new Error('Audio must be .mp3, .wav, .flac, .ogg, or .m4a'));
    }
    if (file.fieldname === 'cover') {
      const allowedCover = ['.jpg', '.jpeg', '.png', '.webp'];
      if (allowedCover.includes(ext)) return cb(null, true);
      return cb(new Error('Cover must be .jpg, .png, or .webp'));
    }
    if (file.fieldname === 'canvas_gif') {
      const allowedGif = ['.gif', '.webp'];
      if (allowedGif.includes(ext)) return cb(null, true);
      return cb(new Error('Canvas must be .gif or .webp'));
    }
    return cb(new Error('Unsupported upload field'));
  },
});

router.get('/search', optionalAuth, async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q) {
      return res.json({ tracks: [], artists: [], albums: [], playlists: [] });
    }

    const pattern = `%${q}%`;
    const userId = req.userId || 0;

    const [tracks, artists, albums, playlists] = await Promise.all([
      all(
        `SELECT t.id, t.title, t.artist_id, t.album_id, t.file_url, t.cover_url,
                t.canvas_gif_url, t.duration_sec, t.genre, t.lyrics, t.play_count,
                t.artist_credit, t.created_at,
                COALESCE(NULLIF(t.artist_credit, ''), ar.name) AS artist_name,
                ar.name AS primary_artist_name,
                al.title AS album_title,
                CASE WHEN ul.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_liked
         FROM tracks t
         LEFT JOIN artists ar ON ar.id = t.artist_id
         LEFT JOIN albums al ON al.id = t.album_id
         LEFT JOIN user_likes ul ON ul.track_id = t.id AND ul.user_id = ?
         WHERE t.title LIKE ? COLLATE NOCASE
            OR t.genre LIKE ? COLLATE NOCASE
            OR ar.name LIKE ? COLLATE NOCASE
            OR t.artist_credit LIKE ? COLLATE NOCASE
            OR al.title LIKE ? COLLATE NOCASE
         ORDER BY t.play_count DESC, t.id DESC
         LIMIT 30`,
        [userId, pattern, pattern, pattern, pattern, pattern]
      ),
      all(
        `SELECT id, name, avatar_url, bio
         FROM artists
         WHERE name LIKE ? COLLATE NOCASE
         ORDER BY name ASC
         LIMIT 20`,
        [pattern]
      ),
      all(
        `SELECT a.id, a.title, a.artist_id, a.cover_url, a.release_year,
                ar.name AS artist_name
         FROM albums a
         LEFT JOIN artists ar ON ar.id = a.artist_id
         WHERE a.title LIKE ? COLLATE NOCASE OR ar.name LIKE ? COLLATE NOCASE
         ORDER BY a.release_year DESC, a.id DESC
         LIMIT 20`,
        [pattern, pattern]
      ),
      all(
        `SELECT p.id, p.user_id, p.title, p.description, p.cover_url, p.created_at,
                u.display_name AS owner_name
         FROM playlists p
         LEFT JOIN users u ON u.id = p.user_id
         WHERE p.title LIKE ? COLLATE NOCASE OR p.description LIKE ? COLLATE NOCASE
         ORDER BY p.created_at DESC
         LIMIT 20`,
        [pattern, pattern]
      ),
    ]);

    return res.json({
      tracks: tracks.map((t) => ({ ...t, is_liked: Boolean(t.is_liked) })),
      artists,
      albums,
      playlists,
    });
  } catch (err) {
    console.error('Search error:', err);
    return res.status(500).json({ error: 'Search failed' });
  }
});

router.post(
  '/tracks/upload',
  requireAuth,
  uploadTrackFiles.fields([
    { name: 'audio', maxCount: 1 },
    { name: 'cover', maxCount: 1 },
    { name: 'canvas_gif', maxCount: 1 },
  ]),
  async (req, res) => {
    try {
      const files = req.files || {};
      const audioFile = files.audio?.[0];
      if (!audioFile) {
        return res.status(400).json({ error: 'Audio file is required' });
      }

      const rawTitle = typeof req.body.title === 'string' ? req.body.title.trim() : '';
      const fallbackTitle = path.basename(
        audioFile.originalname,
        path.extname(audioFile.originalname)
      );
      const title = rawTitle || fallbackTitle || 'Untitled Track';
      const fullArtistCredit =
        (typeof req.body.artist_name === 'string' && req.body.artist_name.trim()) ||
        'Independent Artist';
      const primaryArtistName = extractPrimaryArtist(fullArtistCredit);
      const albumTitle =
        typeof req.body.album_title === 'string' ? req.body.album_title.trim() : '';
      const genre = typeof req.body.genre === 'string' ? req.body.genre.trim() : '';
      const lyrics = typeof req.body.lyrics === 'string' ? req.body.lyrics.trim() : '';
      const durationSec = Math.max(0, Math.round(Number(req.body.duration_sec) || 0));

      const coverFile = files.cover?.[0];
      const gifFile = files.canvas_gif?.[0];
      const fileUrl = `/uploads/audio/${audioFile.filename}`;
      const coverUrl = coverFile ? `/uploads/covers/${coverFile.filename}` : '';
      const canvasGifUrl = gifFile ? `/uploads/gifs/${gifFile.filename}` : '';

      let artist = await get(
        'SELECT id FROM artists WHERE name = ? COLLATE NOCASE',
        [primaryArtistName]
      );
      if (!artist) {
        const artistRes = await run(
          'INSERT INTO artists (name, avatar_url, bio) VALUES (?, ?, ?)',
          [primaryArtistName, '', '']
        );
        artist = { id: artistRes.lastID };
      }

      let albumId = null;
      if (albumTitle) {
        let album = await get(
          'SELECT id FROM albums WHERE title = ? COLLATE NOCASE AND artist_id = ?',
          [albumTitle, artist.id]
        );
        if (!album) {
          const albumRes = await run(
            'INSERT INTO albums (title, artist_id, cover_url, release_year) VALUES (?, ?, ?, ?)',
            [albumTitle, artist.id, coverUrl, new Date().getFullYear()]
          );
          album = { id: albumRes.lastID };
        }
        albumId = album.id;
      }

      const insertRes = await run(
        `INSERT INTO tracks
          (title, artist_id, album_id, file_url, cover_url, canvas_gif_url, duration_sec, genre, lyrics, artist_credit)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          title,
          artist.id,
          albumId,
          fileUrl,
          coverUrl,
          canvasGifUrl,
          durationSec,
          genre,
          lyrics,
          fullArtistCredit,
        ]
      );

      const created = await get(
        `SELECT t.id, t.title, t.artist_id, t.album_id, t.file_url, t.cover_url,
                t.canvas_gif_url, t.duration_sec, t.genre, t.lyrics, t.play_count,
                t.artist_credit, t.created_at,
                COALESCE(NULLIF(t.artist_credit, ''), ar.name) AS artist_name,
                ar.name AS primary_artist_name,
                al.title AS album_title
         FROM tracks t
         LEFT JOIN artists ar ON ar.id = t.artist_id
         LEFT JOIN albums al ON al.id = t.album_id
         WHERE t.id = ?`,
        [insertRes.lastID]
      );

      return res.status(201).json({ track: { ...created, is_liked: false } });
    } catch (err) {
      console.error('Upload track error:', err);
      return res.status(500).json({ error: 'Failed to upload track' });
    }
  }
);

router.get('/tracks/:id/download', async (req, res) => {
  try {
    const track = await get(
      `SELECT t.id, t.title, t.file_url, ar.name AS artist_name
       FROM tracks t
       LEFT JOIN artists ar ON ar.id = t.artist_id
       WHERE t.id = ?`,
      [req.params.id]
    );
    if (!track || !track.file_url) {
      return res.status(404).json({ error: 'Track not found' });
    }

    const relativePath = track.file_url.replace(/^\/+/, '').replace(/^uploads[\\/]/, '');
    const diskPath = path.join(UPLOADS_ROOT, relativePath);
    if (!fs.existsSync(diskPath)) {
      return res.status(404).json({ error: 'Audio file missing on server' });
    }

    const ext = path.extname(diskPath) || '.mp3';
    const safeArtist = (track.artist_name || 'Sonic Stream').replace(/[\\/:*?"<>|]/g, '_');
    const safeTitle = (track.title || 'Track').replace(/[\\/:*?"<>|]/g, '_');
    const downloadName = `${safeArtist} - ${safeTitle}${ext}`;

    return res.download(diskPath, downloadName);
  } catch (err) {
    console.error('Download track error:', err);
    return res.status(500).json({ error: 'Failed to download track' });
  }
});

function cleanLyricsQuery(raw) {
  return String(raw || '')
    .replace(/\|.*$/g, '')
    .replace(
      /[\[(]\s*(?:official\s*(?:music\s*)?(?:video|mv|audio|lyric\s*video)|lyrics?|lyric\s*video|mv|hd|4k|audio|visualizer|feat\.?[^)\]]*)\s*[\])]/gi,
      ''
    )
    .replace(/\s+/g, ' ')
    .trim();
}

router.get('/tracks/:id/lyrics', async (req, res) => {
  try {
    const track = await get(
      `SELECT t.id, t.title, t.lyrics, ar.name AS artist_name
       FROM tracks t
       LEFT JOIN artists ar ON ar.id = t.artist_id
       WHERE t.id = ?`,
      [req.params.id]
    );
    if (!track) {
      return res.status(404).json({ error: 'Track not found' });
    }

    if (track.lyrics && track.lyrics.trim()) {
      return res.json({ lyrics: track.lyrics });
    }

    const cleanTitle = cleanLyricsQuery(track.title);
    const cleanArtist = cleanLyricsQuery(track.artist_name || '');
    let fetchedLyrics = '';

    try {
      const getUrl = `https://lrclib.net/api/get?artist_name=${encodeURIComponent(
        cleanArtist
      )}&track_name=${encodeURIComponent(cleanTitle)}`;
      const getRes = await fetch(getUrl, { signal: AbortSignal.timeout(4000) });
      if (getRes.ok) {
        const data = await getRes.json();
        fetchedLyrics = (data?.syncedLyrics || data?.plainLyrics || '').trim();
      }
    } catch {
      // Fall back to LRCLIB search endpoint.
    }

    if (!fetchedLyrics) {
      try {
        const searchUrl = `https://lrclib.net/api/search?q=${encodeURIComponent(
          `${cleanTitle} ${cleanArtist}`.trim()
        )}`;
        const searchRes = await fetch(searchUrl, { signal: AbortSignal.timeout(4000) });
        if (searchRes.ok) {
          const list = await searchRes.json();
          const first = Array.isArray(list) ? list[0] : null;
          if (first) {
            fetchedLyrics = (first.syncedLyrics || first.plainLyrics || '').trim();
          }
        }
      } catch {
        // Ignore LRCLIB network/timeout errors.
      }
    }

    if (fetchedLyrics) {
      await run('UPDATE tracks SET lyrics = ? WHERE id = ?', [fetchedLyrics, track.id]);
    }

    return res.json({ lyrics: fetchedLyrics });
  } catch (err) {
    console.error('Fetch lyrics error:', err);
    return res.status(500).json({ error: 'Failed to fetch lyrics' });
  }
});

async function performTrackUpgrade(track) {
  fs.mkdirSync(AUDIO_DIR, { recursive: true });

  const cleanArtist = cleanLyricsQuery(track.artist_name || '');
  const cleanTitle = cleanLyricsQuery(track.title || '');
  const query = `${cleanArtist} ${cleanTitle} audio`.trim();

  const { stdout } = await execFileAsync(
    getYtDlpPath(),
    withYtDlpArgs([
      '--flat-playlist',
      '--dump-json',
      '--no-warnings',
      `ytsearch3:${query}`,
    ]),
    { timeout: 25000, maxBuffer: 10 * 1024 * 1024 }
  );

  let chosen = null;
  for (const line of stdout.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const entry = JSON.parse(trimmed);
      const vid = typeof entry.id === 'string' ? entry.id.trim() : '';
      const dur = Number(entry.duration);
      if (vid && /^[a-zA-Z0-9_-]{4,32}$/.test(vid) && dur >= 30 && dur <= 600) {
        chosen = { videoId: vid, durationSec: Math.round(dur) };
        break;
      }
    } catch {
      // Skip malformed NDJSON lines.
    }
  }

  if (!chosen) {
    throw new Error('No suitable full-length audio match found');
  }

  const outputTemplate = path.join(AUDIO_DIR, `full_${track.id}.%(ext)s`);
  const watchUrl = `https://www.youtube.com/watch?v=${chosen.videoId}`;

  await execFileAsync(
    getYtDlpPath(),
    withFfmpegArgs([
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
    ]),
    { timeout: 120000, maxBuffer: 10 * 1024 * 1024 }
  );

  const fullMp3Path = path.join(AUDIO_DIR, `full_${track.id}.mp3`);
  if (!fs.existsSync(fullMp3Path)) {
    throw new Error('Audio upgrade failed: MP3 file was not produced');
  }

  const newFileUrl = `/uploads/audio/full_${track.id}.mp3`;
  const nextDuration = chosen.durationSec || track.duration_sec;

  await run(
    'UPDATE tracks SET file_url = ?, duration_sec = ?, youtube_id = ?, is_preview = 0 WHERE id = ?',
    [newFileUrl, nextDuration, chosen.videoId, track.id]
  );

  if (track.file_url && track.file_url.includes('itunes_')) {
    const oldRel = track.file_url.replace(/^\/+/, '').replace(/^uploads[\\/]/, '');
    const oldDiskPath = path.join(UPLOADS_ROOT, oldRel);
    try {
      if (fs.existsSync(oldDiskPath)) {
        fs.unlinkSync(oldDiskPath);
      }
    } catch {
      // Ignore cleanup errors on old preview files.
    }
  }

  const updated = await get(
    `SELECT t.id, t.title, t.artist_id, t.album_id, t.file_url, t.cover_url,
            t.canvas_gif_url, t.duration_sec, t.genre, t.lyrics, t.play_count,
            t.is_preview, t.youtube_id, t.created_at,
            ar.name AS artist_name,
            al.title AS album_title
     FROM tracks t
     LEFT JOIN artists ar ON ar.id = t.artist_id
     LEFT JOIN albums al ON al.id = t.album_id
     WHERE t.id = ?`,
    [track.id]
  );

  return { track: { ...updated, is_liked: false }, upgraded: true };
}

router.post('/tracks/:id/upgrade-full', async (req, res) => {
  try {
    const track = await get(
      `SELECT t.id, t.title, t.artist_id, t.album_id, t.file_url, t.cover_url,
              t.canvas_gif_url, t.duration_sec, t.genre, t.lyrics, t.play_count,
              t.is_preview, t.youtube_id, t.created_at,
              ar.name AS artist_name,
              al.title AS album_title
       FROM tracks t
       LEFT JOIN artists ar ON ar.id = t.artist_id
       LEFT JOIN albums al ON al.id = t.album_id
       WHERE t.id = ?`,
      [req.params.id]
    );
    if (!track) {
      return res.status(404).json({ error: 'Track not found' });
    }

    const currentRel = String(track.file_url || '')
      .replace(/^\/+/, '')
      .replace(/^uploads[\\/]/, '');
    const currentDiskPath = path.join(UPLOADS_ROOT, currentRel);

    if (
      track.is_preview === 0 &&
      currentRel &&
      fs.existsSync(currentDiskPath) &&
      !String(track.file_url).includes('itunes_')
    ) {
      return res.json({ track, upgraded: false });
    }

    const lockKey = String(track.id);
    let promise = inFlightUpgrades.get(lockKey);
    if (!promise) {
      promise = performTrackUpgrade(track).finally(() => {
        inFlightUpgrades.delete(lockKey);
      });
      inFlightUpgrades.set(lockKey, promise);
    }

    const result = await promise;
    return res.json(result);
  } catch (err) {
    console.error('Track upgrade error:', err);
    return res.status(500).json({
      error: err?.message || 'Failed to upgrade track to full audio',
    });
  }
});

function cleanMvSearchTitle(rawTitle) {
  return String(rawTitle || '')
    .replace(
      /[\[(]\s*(?:feat\.?|ft\.?|with|soundtrack|from\s+["']?[^)\]]+|original\s+motion\s+picture[^)\]]*|deluxe[^)\]]*|remaster[^)\]]*)[^)\]]*[\])]/gi,
      ''
    )
    .replace(/\s*-\s*(?:from\s+["']?.+|remastered.*)$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeForTitleMatch(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanupPartialVideoFiles(trackId) {
  if (!fs.existsSync(VIDEO_DIR)) return;
  const prefix = `vid_${trackId}`;
  try {
    for (const name of fs.readdirSync(VIDEO_DIR)) {
      if (!name.startsWith(prefix)) continue;
      const suffix = name.slice(prefix.length);
      if (suffix && !suffix.startsWith('.') && !suffix.startsWith('_')) continue;
      const fullPath = path.join(VIDEO_DIR, name);
      const isPartOrTemp =
        name.endsWith('.part') ||
        name.endsWith('.ytdl') ||
        name !== `vid_${trackId}.mp4`;
      let isZeroByte = false;
      try {
        isZeroByte = fs.statSync(fullPath).size === 0;
      } catch {
        isZeroByte = true;
      }
      if (isPartOrTemp || isZeroByte) {
        fs.unlinkSync(fullPath);
      }
    }
  } catch {
    // Ignore cleanup errors on locked files.
  }
}

function removeAllCachedVideosForTrack(trackId) {
  if (!fs.existsSync(VIDEO_DIR)) return;
  const prefix = `vid_${trackId}`;
  try {
    for (const name of fs.readdirSync(VIDEO_DIR)) {
      if (!name.startsWith(prefix)) continue;
      const suffix = name.slice(prefix.length);
      if (suffix && !suffix.startsWith('.') && !suffix.startsWith('_')) continue;
      fs.unlinkSync(path.join(VIDEO_DIR, name));
    }
  } catch {
    // Ignore locked file errors.
  }
}

async function resolveCleanMvYoutubeId(track, force = false) {
  const existingLocked =
    !force &&
    typeof track.video_youtube_id === 'string' &&
    /^[a-zA-Z0-9_-]{4,32}$/.test(track.video_youtube_id.trim())
      ? track.video_youtube_id.trim()
      : '';
  if (existingLocked) {
    return existingLocked;
  }

  // Preserve direct non-Topic YouTube import ID unless user clicks Refresh MV (force=true)
  const ytImportMatch = String(track.file_url || '').match(
    /\/yt_([a-zA-Z0-9_-]{4,32})\.mp3$/
  );
  if (!force && ytImportMatch && !/-\s*topic$/i.test(String(track.artist_name || '').trim())) {
    const directId = ytImportMatch[1];
    await run('UPDATE tracks SET video_youtube_id = ? WHERE id = ?', [directId, track.id]);
    return directId;
  }

  const primaryArtist = String(track.artist_name || '')
    .split(',')[0]
    .split(/\b(?:feat|ft)\.?\b/i)[0]
    .trim();
  const cleanTitle = cleanMvSearchTitle(track.title || '') || String(track.title || '').trim();
  const query = `${primaryArtist} ${cleanTitle} mv`.trim();

  const { stdout } = await execFileAsync(
    getYtDlpPath(),
    withYtDlpArgs([
      '--flat-playlist',
      '--dump-json',
      '--no-warnings',
      `ytsearch5:${query}`,
    ]),
    { timeout: 25000, maxBuffer: 10 * 1024 * 1024 }
  );

  const normTrackTitle = normalizeForTitleMatch(cleanTitle);
  const normPrimaryArtist = normalizeForTitleMatch(primaryArtist);
  const nonTopicCandidates = [];

  for (const line of stdout.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const entry = JSON.parse(trimmed);
      const vid = typeof entry.id === 'string' ? entry.id.trim() : '';
      if (!vid || !/^[a-zA-Z0-9_-]{4,32}$/.test(vid)) continue;

      const dur = Number(entry.duration) || 0;
      if (dur > 0 && (dur < 20 || dur > 1200)) continue;

      const candTitle = String(entry.title || '');
      const candChannel = String(entry.channel || entry.uploader || '').trim();

      // 1. Discard - Topic channels and static Official Audio / Audio Only uploads
      if (/-\s*topic$/i.test(candChannel)) continue;
      if (/\b(official\s*audio|audio\s*only)\b/i.test(candTitle)) continue;

      const normCandTitle = normalizeForTitleMatch(candTitle);
      const normCandChannel = normalizeForTitleMatch(candChannel);
      const matchesTitle = Boolean(
        normTrackTitle && normCandTitle.includes(normTrackTitle)
      );
      const matchesArtist = Boolean(
        !normPrimaryArtist ||
          normCandTitle.includes(normPrimaryArtist) ||
          normCandChannel.includes(normPrimaryArtist)
      );
      const isOfficialMv =
        /\bofficial\s*(?:music\s*video|m\/?v|video)\b/i.test(candTitle) ||
        /\bm\/?v\b/i.test(candTitle);

      nonTopicCandidates.push({
        videoId: vid,
        matchesTitle,
        matchesArtist,
        isOfficialMv,
      });
    } catch {
      // Skip malformed NDJSON lines.
    }
  }

  if (nonTopicCandidates.length === 0) {
    throw new Error('No matching music video found');
  }

  // 2. Artist + Title Match Guard: prefer candidates matching BOTH artist and track title
  const bothMatched = nonTopicCandidates.filter(
    (c) => c.matchesTitle && c.matchesArtist
  );
  const titleMatched = nonTopicCandidates.filter((c) => c.matchesTitle);
  let chosen = null;

  if (bothMatched.length > 0) {
    // 3. Among exact song+artist matches, pick Official MV if present; otherwise top matching video
    chosen = bothMatched.find((c) => c.isOfficialMv) || bothMatched[0];
  } else if (titleMatched.length > 0) {
    chosen = titleMatched[0];
  } else {
    // 4. Fallback to first non-Topic result only when zero title-matching candidates exist
    chosen = nonTopicCandidates[0];
  }

  await run('UPDATE tracks SET video_youtube_id = ? WHERE id = ?', [
    chosen.videoId,
    track.id,
  ]);
  return chosen.videoId;
}

async function performVideoFetch(track, force = false) {
  fs.mkdirSync(VIDEO_DIR, { recursive: true });

  if (force) {
    removeAllCachedVideosForTrack(track.id);
    await run("UPDATE tracks SET video_youtube_id = '', video_url = '' WHERE id = ?", [
      track.id,
    ]);
  }

  const chosenVideoId = await resolveCleanMvYoutubeId(track, force);
  const outputMp4 = path.join(VIDEO_DIR, `vid_${track.id}.mp4`);
  const outputTemplate = path.join(VIDEO_DIR, `vid_${track.id}.%(ext)s`);
  const watchUrl = `https://www.youtube.com/watch?v=${chosenVideoId}`;

  cleanupPartialVideoFiles(track.id);

  let downloadedOk = false;

  // Attempt 1: Standard 720p MP4 (no --extractor-args)
  try {
    await execFileAsync(
      getYtDlpPath(),
      withFfmpegArgs([
        '-f',
        'bestvideo[height<=720][ext=mp4]+bestaudio[ext=m4a]/best[height<=720][ext=mp4]/best[ext=mp4]',
        '--merge-output-format',
        'mp4',
        '--no-playlist',
        '--no-warnings',
        '-o',
        outputTemplate,
        watchUrl,
      ]),
      { timeout: 180000, maxBuffer: 10 * 1024 * 1024 }
    );
    if (fs.existsSync(outputMp4) && fs.statSync(outputMp4).size > 0) {
      downloadedOk = true;
    }
  } catch (attempt1Err) {
    console.warn(
      `[Video Fetch Attempt 1 failed for track ${track.id}, trying progressive fallback]:`,
      attempt1Err?.message || attempt1Err
    );
  }

  // Attempt 2: 403 Single-Stream Progressive Fallback
  if (!downloadedOk) {
    cleanupPartialVideoFiles(track.id);
    try {
      await execFileAsync(
        getYtDlpPath(),
        withFfmpegArgs([
          '-f',
          'best[ext=mp4]/best',
          '--merge-output-format',
          'mp4',
          '--no-playlist',
          '--no-warnings',
          '-o',
          outputTemplate,
          watchUrl,
        ]),
        { timeout: 180000, maxBuffer: 10 * 1024 * 1024 }
      );
      if (fs.existsSync(outputMp4) && fs.statSync(outputMp4).size > 0) {
        downloadedOk = true;
      }
    } catch (attempt2Err) {
      console.warn(
        `[Video Fetch Attempt 2 failed for track ${track.id}, trying TV client last-resort]:`,
        attempt2Err?.message || attempt2Err
      );
    }
  }

  // Attempt 3: Last-resort TV player client fallback on persistent HTTP 403
  if (!downloadedOk) {
    cleanupPartialVideoFiles(track.id);
    try {
      await execFileAsync(
        getYtDlpPath(),
        withFfmpegArgs([
          '--extractor-args',
          'youtube:player_client=tv',
          '-f',
          'best[height<=720][ext=mp4]/best[ext=mp4]/best',
          '--merge-output-format',
          'mp4',
          '--no-playlist',
          '--no-warnings',
          '-o',
          outputTemplate,
          watchUrl,
        ]),
        { timeout: 180000, maxBuffer: 10 * 1024 * 1024 }
      );
      if (fs.existsSync(outputMp4) && fs.statSync(outputMp4).size > 0) {
        downloadedOk = true;
      }
    } catch (attempt3Err) {
      cleanupPartialVideoFiles(track.id);
      throw new Error(attempt3Err?.message || 'Video download failed');
    }
  }

  if (!downloadedOk || !fs.existsSync(outputMp4) || fs.statSync(outputMp4).size === 0) {
    cleanupPartialVideoFiles(track.id);
    throw new Error('Video download failed: MP4 output not found');
  }

  const dbVideoUrl = `/uploads/video/vid_${track.id}.mp4`;
  await run('UPDATE tracks SET video_url = ?, video_youtube_id = ? WHERE id = ?', [
    dbVideoUrl,
    chosenVideoId,
    track.id,
  ]);
  return {
    video_url: force ? `${dbVideoUrl}?t=${Date.now()}` : dbVideoUrl,
    video_youtube_id: chosenVideoId,
    cached: false,
  };
}

router.post('/tracks/:id/fetch-video', async (req, res) => {
  try {
    const force = Boolean(req.body?.force === true || req.query?.force === 'true');
    const track = await get(
      `SELECT t.id, t.title, t.file_url, t.video_url, t.video_youtube_id,
              COALESCE(NULLIF(ar.name, ''), t.artist_credit) AS artist_name
       FROM tracks t
       LEFT JOIN artists ar ON ar.id = t.artist_id
       WHERE t.id = ?`,
      [req.params.id]
    );
    if (!track) {
      return res.status(404).json({ error: 'Track not found' });
    }

    const expectedFileName = `vid_${track.id}.mp4`;
    const expectedDiskPath = path.join(VIDEO_DIR, expectedFileName);
    if (
      !force &&
      fs.existsSync(expectedDiskPath) &&
      fs.statSync(expectedDiskPath).size > 0
    ) {
      const videoUrl = `/uploads/video/${expectedFileName}`;
      if (track.video_url !== videoUrl) {
        await run('UPDATE tracks SET video_url = ? WHERE id = ?', [videoUrl, track.id]);
      }
      return res.json({
        video_url: videoUrl,
        video_youtube_id: track.video_youtube_id || '',
        cached: true,
      });
    }

    const lockKey = `${track.id}:${force ? 'force' : 'normal'}`;
    let promise = inFlightVideos.get(lockKey);
    if (!promise) {
      promise = performVideoFetch(track, force).finally(() => {
        inFlightVideos.delete(lockKey);
      });
      inFlightVideos.set(lockKey, promise);
    }

    const result = await promise;
    return res.json(result);
  } catch (err) {
    console.error('Fetch video error:', err);
    return res.status(500).json({
      error: err?.message || 'Failed to fetch music video',
    });
  }
});

module.exports = router;
