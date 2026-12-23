const { execFile } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { promisify } = require('util');
const express = require('express');
const {
  UPLOADS_ROOT,
  all,
  get,
  run,
  extractPrimaryArtist,
  normalizeAlbumTitleKey,
} = require('../db');
const { optionalAuth } = require('../middleware/auth');
const { getYtDlpPath, withFfmpegArgs, withYtDlpArgs } = require('../utils/binaries');
const {
  getChartPlaylistDetail,
  getCredentials,
  getPersonalizedHomeFeed,
  getSpotifyAlbumDetail,
  getSpotifyArtistProfile,
  getSpotifyPlaylistDetail,
  getSpotifyRecommendations,
  searchSpotify,
} = require('../services/spotify');

const execFileAsync = promisify(execFile);
const router = express.Router();

const AUDIO_DIR = path.join(UPLOADS_ROOT, 'audio');
const COVERS_DIR = path.join(UPLOADS_ROOT, 'covers');
const inFlightPlays = new Map();

function sanitizeSpotifyId(raw) {
  const clean = String(raw || '').trim();
  return /^[a-zA-Z0-9]{10,40}$/.test(clean) ? clean : '';
}

async function cacheRemoteCover(coverUrl, spotifyId) {
  if (!coverUrl || typeof coverUrl !== 'string') return '';
  if (!coverUrl.startsWith('http://') && !coverUrl.startsWith('https://')) {
    return coverUrl;
  }
  fs.mkdirSync(COVERS_DIR, { recursive: true });
  const destName = `sp_${spotifyId}.jpg`;
  const destPath = path.join(COVERS_DIR, destName);
  try {
    if (!fs.existsSync(destPath)) {
      const res = await fetch(coverUrl, { signal: AbortSignal.timeout(6000) });
      if (!res.ok) return coverUrl;
      fs.writeFileSync(destPath, Buffer.from(await res.arrayBuffer()));
    }
    return `/uploads/covers/${destName}`;
  } catch {
    return coverUrl;
  }
}

router.get('/home-feed', optionalAuth, async (req, res) => {
  try {
    let rawGenres =
      typeof req.query.genres === 'string' ? req.query.genres.trim() : '';
    if (!rawGenres && req.userId) {
      const user = await get('SELECT favorite_genres FROM users WHERE id = ?', [
        req.userId,
      ]);
      rawGenres = user?.favorite_genres || '';
    }
    const genresList = rawGenres
      ? rawGenres
          .split(',')
          .map((g) => g.trim())
          .filter(Boolean)
      : [];
    const data = await getPersonalizedHomeFeed(genresList);
    return res.json(data);
  } catch (err) {
    console.error('Spotify home-feed error:', err.message);
    return res.json({
      configured: false,
      genres: [],
      topHits: [],
      recommendedMixes: [],
      popularArtists: [],
      chartPlaylists: [],
      communityPlaylists: [],
    });
  }
});

router.get('/recommendations', async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const excludeRaw =
      typeof req.query.exclude === 'string' ? req.query.exclude : '';
    const exclude = excludeRaw
      .split('||')
      .map((s) => s.trim())
      .filter(Boolean);
    const limit = Math.max(1, Math.min(12, Number(req.query.limit) || 6));
    const tracks = await getSpotifyRecommendations(q, exclude, limit);
    return res.json({ tracks });
  } catch (err) {
    console.error('Spotify recommendations error:', err.message);
    return res.json({ tracks: [] });
  }
});

router.post('/ensure-track', optionalAuth, async (req, res) => {
  try {
    const userId = req.userId || 0;
    const payload = req.body || {};
    const spotifyId = sanitizeSpotifyId(payload.spotify_id);
    const title = String(payload.title || '').trim() || 'Untitled Track';
    const fullArtistCredit = String(payload.artist_name || '').trim() || 'Artist';
    const primaryArtistName = extractPrimaryArtist(fullArtistCredit);
    const albumTitle = String(payload.album_title || '').trim() || 'Single';
    const remoteCover = String(payload.cover_url || '').trim();
    const durationSec = Math.max(0, Math.round(Number(payload.duration_sec) || 0));

    const existing =
      spotifyId && spotifyId.trim().length > 0
        ? await get(
            `SELECT t.id, t.title, t.artist_id, t.album_id, t.file_url, t.cover_url,
                    t.canvas_gif_url, t.duration_sec, t.genre, t.lyrics, t.play_count,
                    t.is_preview, t.youtube_id, t.spotify_id, t.video_url, t.artist_credit, t.created_at,
                    COALESCE(NULLIF(t.artist_credit, ''), ar.name) AS artist_name,
                    ar.name AS primary_artist_name,
                    al.title AS album_title,
                    CASE WHEN ul.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_liked
             FROM tracks t
             LEFT JOIN artists ar ON ar.id = t.artist_id
             LEFT JOIN albums al ON al.id = t.album_id
             LEFT JOIN user_likes ul ON ul.track_id = t.id AND ul.user_id = ?
             WHERE t.spotify_id = ?
                OR (LOWER(t.title) = LOWER(?) AND LOWER(ar.name) = LOWER(?))
             LIMIT 1`,
            [userId, spotifyId, title, primaryArtistName]
          )
        : await get(
            `SELECT t.id, t.title, t.artist_id, t.album_id, t.file_url, t.cover_url,
                    t.canvas_gif_url, t.duration_sec, t.genre, t.lyrics, t.play_count,
                    t.is_preview, t.youtube_id, t.spotify_id, t.video_url, t.artist_credit, t.created_at,
                    COALESCE(NULLIF(t.artist_credit, ''), ar.name) AS artist_name,
                    ar.name AS primary_artist_name,
                    al.title AS album_title,
                    CASE WHEN ul.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_liked
             FROM tracks t
             LEFT JOIN artists ar ON ar.id = t.artist_id
             LEFT JOIN albums al ON al.id = t.album_id
             LEFT JOIN user_likes ul ON ul.track_id = t.id AND ul.user_id = ?
             WHERE LOWER(t.title) = LOWER(?) AND LOWER(ar.name) = LOWER(?)
             LIMIT 1`,
            [userId, title, primaryArtistName]
          );

    if (existing) {
      return res.json({
        track: {
          ...existing,
          is_liked: Boolean(existing.is_liked),
          is_cached: isLocalAudioOnDisk(existing.file_url),
        },
      });
    }

    let artistRow = await get(
      'SELECT id, avatar_url FROM artists WHERE name = ? COLLATE NOCASE',
      [primaryArtistName]
    );
    if (!artistRow) {
      const aRes = await run(
        'INSERT INTO artists (name, avatar_url, bio) VALUES (?, ?, ?)',
        [primaryArtistName, remoteCover, `${primaryArtistName} on SonicStream`]
      );
      artistRow = { id: aRes.lastID, avatar_url: remoteCover };
    }

    const albumSpotifyId = sanitizeSpotifyId(payload.album_spotify_id);
    let albumRow = null;
    if (albumSpotifyId) {
      albumRow = await get(
        'SELECT id, cover_url, spotify_id FROM albums WHERE spotify_id = ? LIMIT 1',
        [albumSpotifyId]
      );
    }
    if (!albumRow) {
      const allAlbums = await all('SELECT id, title, cover_url, spotify_id FROM albums');
      const targetKey = normalizeAlbumTitleKey(albumTitle);
      albumRow =
        allAlbums.find(
          (a) =>
            a.title.toLowerCase() === albumTitle.toLowerCase() ||
            (targetKey && normalizeAlbumTitleKey(a.title) === targetKey)
        ) || null;
    }
    if (!albumRow) {
      const alRes = await run(
        'INSERT INTO albums (title, artist_id, cover_url, release_year, spotify_id) VALUES (?, ?, ?, ?, ?)',
        [albumTitle, artistRow.id, remoteCover, new Date().getFullYear(), albumSpotifyId]
      );
      albumRow = { id: alRes.lastID, cover_url: remoteCover };
    } else if (albumSpotifyId && !albumRow.spotify_id) {
      await run('UPDATE albums SET spotify_id = ? WHERE id = ?', [
        albumSpotifyId,
        albumRow.id,
      ]);
    }

    const ins = await run(
      `INSERT INTO tracks
        (title, artist_id, album_id, file_url, cover_url, canvas_gif_url, duration_sec, genre, lyrics, is_preview, spotify_id, artist_credit)
       VALUES (?, ?, ?, '', ?, '', ?, 'Spotify', '', 0, ?, ?)`,
      [title, artistRow.id, albumRow.id, remoteCover, durationSec, spotifyId, fullArtistCredit]
    );

    const created = await get(
      `SELECT t.id, t.title, t.artist_id, t.album_id, t.file_url, t.cover_url,
              t.canvas_gif_url, t.duration_sec, t.genre, t.lyrics, t.play_count,
              t.is_preview, t.youtube_id, t.spotify_id, t.video_url, t.artist_credit, t.created_at,
              COALESCE(NULLIF(t.artist_credit, ''), ar.name) AS artist_name,
              ar.name AS primary_artist_name,
              al.title AS album_title
       FROM tracks t
       LEFT JOIN artists ar ON ar.id = t.artist_id
       LEFT JOIN albums al ON al.id = t.album_id
       WHERE t.id = ?`,
      [ins.lastID]
    );

    return res.status(201).json({
      track: { ...created, is_liked: false, is_cached: false },
    });
  } catch (err) {
    console.error('Ensure Spotify track error:', err);
    return res.status(500).json({ error: 'Failed to save track to library' });
  }
});

router.get('/status', (_req, res) => {
  const { configured } = getCredentials();
  res.json({ configured });
});

router.get('/search', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!q) {
    return res.json({
      configured: getCredentials().configured,
      artists: [],
      albums: [],
      tracks: [],
      playlists: [],
    });
  }
  try {
    const data = await searchSpotify(q, Number(req.query.limit) || 8);
    return res.json(data);
  } catch (err) {
    console.error('Spotify search error:', err.message);
    return res.json({
      configured: false,
      artists: [],
      albums: [],
      tracks: [],
      playlists: [],
      error: err.message,
    });
  }
});

function isLocalAudioOnDisk(fileUrl) {
  if (!fileUrl || typeof fileUrl !== 'string') return false;
  const rel = fileUrl.replace(/^\/+/, '').replace(/^uploads[\\/]/, '');
  return fs.existsSync(path.join(UPLOADS_ROOT, rel));
}

async function annotateSpotifyTracksCacheStatus(spTracks) {
  if (!Array.isArray(spTracks) || spTracks.length === 0) return [];
  const cachedRows = await all(
    `SELECT t.id, t.title, t.file_url, t.spotify_id, t.play_count, ar.name AS artist_name
     FROM tracks t
     LEFT JOIN artists ar ON ar.id = t.artist_id
     WHERE t.is_preview = 0 AND t.file_url != ''`
  );

  const bySpotifyId = new Map();
  const byTitleArtist = new Map();
  for (const row of cachedRows) {
    if (!isLocalAudioOnDisk(row.file_url)) continue;
    if (row.spotify_id) {
      bySpotifyId.set(row.spotify_id, row);
    }
    const key = `${String(row.title || '').toLowerCase()}::${String(
      row.artist_name || ''
    ).toLowerCase()}`;
    byTitleArtist.set(key, row);
  }

  return spTracks.map((tr) => {
    const firstArtist = String(tr.artist_name || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const fullArtist = String(tr.artist_name || '').trim().toLowerCase();
    const titleLower = String(tr.title || '').trim().toLowerCase();
    const hit =
      (tr.spotify_id && bySpotifyId.get(tr.spotify_id)) ||
      byTitleArtist.get(`${titleLower}::${fullArtist}`) ||
      byTitleArtist.get(`${titleLower}::${firstArtist}`);

    if (hit) {
      return {
        ...tr,
        is_cached: true,
        local_track_id: hit.id,
        file_url: hit.file_url,
        play_count: Number(hit.play_count) || 0,
      };
    }
    return { ...tr, is_cached: false, play_count: 0 };
  });
}

router.get('/artists/:spotifyId', async (req, res) => {
  try {
    const data = await getSpotifyArtistProfile(req.params.spotifyId);
    const topTracks = await annotateSpotifyTracksCacheStatus(data.topTracks);
    return res.json({ ...data, topTracks });
  } catch (err) {
    if (err.message === 'SPOTIFY_NOT_CONFIGURED') {
      return res.status(503).json({
        error: 'Spotify credentials are not configured in server/.env',
      });
    }
    console.error('Spotify artist error:', err.message);
    return res.status(500).json({ error: 'Failed to load Spotify artist profile' });
  }
});

router.get('/albums/:spotifyId', async (req, res) => {
  try {
    const data = await getSpotifyAlbumDetail(req.params.spotifyId);
    const tracks = await annotateSpotifyTracksCacheStatus(data.tracks);
    return res.json({ ...data, tracks });
  } catch (err) {
    if (err.message === 'SPOTIFY_NOT_CONFIGURED') {
      return res.status(503).json({
        error: 'Spotify credentials are not configured in server/.env',
      });
    }
    console.error('Spotify album error:', err.message);
    return res.status(500).json({ error: 'Failed to load Spotify album' });
  }
});

router.get('/playlists/:spotifyId', async (req, res) => {
  try {
    const data = await getSpotifyPlaylistDetail(req.params.spotifyId);
    const tracks = await annotateSpotifyTracksCacheStatus(data.tracks);
    return res.json({ ...data, tracks });
  } catch (err) {
    if (err.message === 'SPOTIFY_NOT_CONFIGURED') {
      return res.status(503).json({
        error: 'Spotify credentials are not configured in server/.env',
      });
    }
    console.error('Spotify playlist error:', err.message);
    return res.status(500).json({ error: 'Failed to load Spotify playlist' });
  }
});

router.get('/charts/:chartId', async (req, res) => {
  try {
    const data = await getChartPlaylistDetail(req.params.chartId);
    const tracks = await annotateSpotifyTracksCacheStatus(data.tracks);
    return res.json({ ...data, tracks });
  } catch (err) {
    console.error('Chart playlist error:', err.message);
    return res.status(404).json({ error: 'Failed to load chart playlist' });
  }
});

async function resolveOrDownloadSpotifyTrack(payload, userId = 0) {
  const spotifyId = sanitizeSpotifyId(payload.spotify_id);
  const title = String(payload.title || '').trim() || 'Untitled Track';
  const fullArtistCredit = String(payload.artist_name || '').trim() || 'Artist';
  const primaryArtistName = extractPrimaryArtist(fullArtistCredit);
  const albumTitle = String(payload.album_title || '').trim() || 'Single';
  const remoteCover = String(payload.cover_url || '').trim();
  const fallbackDuration = Math.max(0, Math.round(Number(payload.duration_sec) || 0));

  const existing =
    spotifyId && spotifyId.trim().length > 0
      ? await get(
          `SELECT t.id, t.title, t.artist_id, t.album_id, t.file_url, t.cover_url,
                  t.canvas_gif_url, t.duration_sec, t.genre, t.lyrics, t.play_count,
                  t.is_preview, t.youtube_id, t.spotify_id, t.video_url, t.artist_credit, t.created_at,
                  COALESCE(NULLIF(t.artist_credit, ''), ar.name) AS artist_name,
                  ar.name AS primary_artist_name,
                  al.title AS album_title,
                  CASE WHEN ul.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_liked
           FROM tracks t
           LEFT JOIN artists ar ON ar.id = t.artist_id
           LEFT JOIN albums al ON al.id = t.album_id
           LEFT JOIN user_likes ul ON ul.track_id = t.id AND ul.user_id = ?
           WHERE (t.spotify_id = ? OR (LOWER(t.title) = LOWER(?) AND LOWER(ar.name) = LOWER(?)))
             AND t.is_preview = 0
           LIMIT 1`,
          [userId, spotifyId, title, primaryArtistName]
        )
      : await get(
          `SELECT t.id, t.title, t.artist_id, t.album_id, t.file_url, t.cover_url,
                  t.canvas_gif_url, t.duration_sec, t.genre, t.lyrics, t.play_count,
                  t.is_preview, t.youtube_id, t.spotify_id, t.video_url, t.artist_credit, t.created_at,
                  COALESCE(NULLIF(t.artist_credit, ''), ar.name) AS artist_name,
                  ar.name AS primary_artist_name,
                  al.title AS album_title,
                  CASE WHEN ul.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_liked
           FROM tracks t
           LEFT JOIN artists ar ON ar.id = t.artist_id
           LEFT JOIN albums al ON al.id = t.album_id
           LEFT JOIN user_likes ul ON ul.track_id = t.id AND ul.user_id = ?
           WHERE LOWER(t.title) = LOWER(?)
             AND LOWER(ar.name) = LOWER(?)
             AND t.is_preview = 0
           LIMIT 1`,
          [userId, title, primaryArtistName]
        );

  if (existing && existing.file_url && Number(existing.is_preview) === 0) {
    const rel = existing.file_url.replace(/^\/+/, '').replace(/^uploads[\\/]/, '');
    const diskPath = path.join(UPLOADS_ROOT, rel);
    if (fs.existsSync(diskPath)) {
      if (Number(payload.album_id) > 0 && existing.album_id !== Number(payload.album_id)) {
        await run('UPDATE tracks SET album_id = ? WHERE id = ?', [
          Number(payload.album_id),
          existing.id,
        ]);
        existing.album_id = Number(payload.album_id);
      }
      return {
        track: { ...existing, is_liked: Boolean(existing.is_liked), is_cached: true },
        cached: true,
      };
    }
  }

  fs.mkdirSync(AUDIO_DIR, { recursive: true });
  const md5Hash = crypto
    .createHash('md5')
    .update(`${primaryArtistName.toLowerCase()}::${title.toLowerCase()}`)
    .digest('hex');
  const fileKey = spotifyId && spotifyId.trim().length > 0 ? spotifyId : md5Hash;
  const query = `${primaryArtistName} ${title} audio`.trim();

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
    throw new Error('Could not find matching audio stream via yt-dlp');
  }

  const outputTemplate = path.join(AUDIO_DIR, `sp_${fileKey}.%(ext)s`);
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

  const mp3Path = path.join(AUDIO_DIR, `sp_${fileKey}.mp3`);
  if (!fs.existsSync(mp3Path)) {
    throw new Error('Failed to produce cached MP3 file');
  }

  const fileUrl = `/uploads/audio/sp_${fileKey}.mp3`;
  const coverUrl = await cacheRemoteCover(remoteCover, fileKey);
  const durationSec = chosen.durationSec || fallbackDuration;

  let artistRow = await get(
    'SELECT id, avatar_url FROM artists WHERE name = ? COLLATE NOCASE',
    [primaryArtistName]
  );
  if (!artistRow) {
    const res = await run(
      'INSERT INTO artists (name, avatar_url, bio) VALUES (?, ?, ?)',
      [primaryArtistName, coverUrl, `${primaryArtistName} on SonicStream`]
    );
    artistRow = { id: res.lastID, avatar_url: coverUrl };
  } else if (coverUrl && !artistRow.avatar_url) {
    await run('UPDATE artists SET avatar_url = ? WHERE id = ?', [coverUrl, artistRow.id]);
  }

  const requestedAlbumId = Number(payload.album_id) || 0;
  const albumSpotifyId = sanitizeSpotifyId(payload.album_spotify_id);
  let albumRow = null;
  if (requestedAlbumId > 0) {
    albumRow = await get('SELECT id, cover_url, spotify_id FROM albums WHERE id = ?', [
      requestedAlbumId,
    ]);
  }
  if (!albumRow && albumSpotifyId) {
    albumRow = await get(
      'SELECT id, cover_url, spotify_id FROM albums WHERE spotify_id = ? LIMIT 1',
      [albumSpotifyId]
    );
  }
  if (!albumRow) {
    const allAlbums = await all('SELECT id, title, cover_url, spotify_id FROM albums');
    const targetKey = normalizeAlbumTitleKey(albumTitle);
    albumRow =
      allAlbums.find(
        (a) =>
          a.title.toLowerCase() === albumTitle.toLowerCase() ||
          (targetKey && normalizeAlbumTitleKey(a.title) === targetKey)
      ) || null;
  }
  if (!albumRow) {
    const res = await run(
      'INSERT INTO albums (title, artist_id, cover_url, release_year, spotify_id) VALUES (?, ?, ?, ?, ?)',
      [albumTitle, artistRow.id, coverUrl, new Date().getFullYear(), albumSpotifyId]
    );
    albumRow = { id: res.lastID, cover_url: coverUrl };
  } else {
    const nextCover = albumRow.cover_url || coverUrl || '';
    const nextSpId = albumRow.spotify_id || albumSpotifyId || '';
    if (nextCover !== albumRow.cover_url || nextSpId !== albumRow.spotify_id) {
      await run('UPDATE albums SET cover_url = ?, spotify_id = ? WHERE id = ?', [
        nextCover,
        nextSpId,
        albumRow.id,
      ]);
    }
  }

  let trackId = existing?.id;
  if (trackId) {
    await run(
      `UPDATE tracks
       SET file_url = ?, artist_id = ?, album_id = COALESCE(?, album_id),
           cover_url = COALESCE(NULLIF(?, ''), cover_url),
           duration_sec = ?, is_preview = 0, youtube_id = ?, spotify_id = ?,
           artist_credit = COALESCE(NULLIF(?, ''), artist_credit)
       WHERE id = ?`,
      [
        fileUrl,
        artistRow.id,
        albumRow.id,
        coverUrl,
        durationSec,
        chosen.videoId,
        spotifyId,
        fullArtistCredit,
        trackId,
      ]
    );
  } else {
    const insertRes = await run(
      `INSERT INTO tracks
        (title, artist_id, album_id, file_url, cover_url, canvas_gif_url, duration_sec, genre, lyrics, is_preview, youtube_id, spotify_id, artist_credit)
       VALUES (?, ?, ?, ?, ?, '', ?, 'Spotify', '', 0, ?, ?, ?)`,
      [
        title,
        artistRow.id,
        albumRow.id,
        fileUrl,
        coverUrl,
        durationSec,
        chosen.videoId,
        spotifyId,
        fullArtistCredit,
      ]
    );
    trackId = insertRes.lastID;
  }

  const saved = await get(
    `SELECT t.id, t.title, t.artist_id, t.album_id, t.file_url, t.cover_url,
            t.canvas_gif_url, t.duration_sec, t.genre, t.lyrics, t.play_count,
            t.is_preview, t.youtube_id, t.spotify_id, t.video_url, t.artist_credit, t.created_at,
            COALESCE(NULLIF(t.artist_credit, ''), ar.name) AS artist_name,
            ar.name AS primary_artist_name,
            al.title AS album_title,
            CASE WHEN ul.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_liked
     FROM tracks t
     LEFT JOIN artists ar ON ar.id = t.artist_id
     LEFT JOIN albums al ON al.id = t.album_id
     LEFT JOIN user_likes ul ON ul.track_id = t.id AND ul.user_id = ?
     WHERE t.id = ?`,
    [userId, trackId]
  );

  return {
    track: { ...saved, is_liked: Boolean(saved?.is_liked), is_cached: true },
    cached: false,
  };
}

router.post('/play', optionalAuth, async (req, res) => {
  const userId = req.userId || 0;
  const lockKey =
    sanitizeSpotifyId(req.body?.spotify_id) ||
    `${String(req.body?.artist_name || '').toLowerCase()}::${String(
      req.body?.title || ''
    ).toLowerCase()}`;

  if (!lockKey || lockKey === '::') {
    return res.status(400).json({ error: 'spotify_id or title/artist_name is required' });
  }

  let promise = inFlightPlays.get(lockKey);
  if (!promise) {
    promise = resolveOrDownloadSpotifyTrack(req.body || {}, userId).finally(() => {
      inFlightPlays.delete(lockKey);
    });
    inFlightPlays.set(lockKey, promise);
  }

  try {
    const result = await promise;
    return res.json(result);
  } catch (err) {
    console.error('Spotify play cache error:', err);
    return res.status(500).json({
      error: err?.message || 'Failed to stream Spotify track',
    });
  }
});

module.exports = router;
