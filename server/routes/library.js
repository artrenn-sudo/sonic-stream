const express = require('express');
const { all, get, run } = require('../db');
const { optionalAuth, requireAuth } = require('../middleware/auth');

const router = express.Router();

function withLikedFlag(rows) {
  return rows.map((row) => ({ ...row, is_liked: Boolean(row.is_liked) }));
}

router.get('/playlists/:id', optionalAuth, async (req, res) => {
  try {
    const playlist = await get(
      `SELECT p.id, p.user_id, p.title, p.description, p.cover_url, p.created_at,
              u.display_name AS owner_name
       FROM playlists p
       LEFT JOIN users u ON u.id = p.user_id
       WHERE p.id = ?`,
      [req.params.id]
    );
    if (!playlist) {
      return res.status(404).json({ error: 'Playlist not found' });
    }

    const userId = req.userId || 0;
    const tracks = await all(
      `SELECT t.id, t.title, t.artist_id, t.album_id, t.file_url, t.cover_url,
              t.canvas_gif_url, t.duration_sec, t.genre, t.lyrics, t.play_count, t.created_at,
              ar.name AS artist_name,
              al.title AS album_title,
              pt.position,
              CASE WHEN ul.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_liked
       FROM playlist_tracks pt
       JOIN tracks t ON t.id = pt.track_id
       LEFT JOIN artists ar ON ar.id = t.artist_id
       LEFT JOIN albums al ON al.id = t.album_id
       LEFT JOIN user_likes ul ON ul.track_id = t.id AND ul.user_id = ?
       WHERE pt.playlist_id = ?
       ORDER BY pt.position ASC, pt.added_at ASC`,
      [userId, req.params.id]
    );

    return res.json({ playlist, tracks: withLikedFlag(tracks) });
  } catch (err) {
    console.error('Get playlist error:', err);
    return res.status(500).json({ error: 'Failed to load playlist' });
  }
});

router.post('/playlists', requireAuth, async (req, res) => {
  try {
    const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
    const description =
      typeof req.body.description === 'string' ? req.body.description.trim() : '';

    if (!title) {
      return res.status(400).json({ error: 'Playlist title is required' });
    }

    const result = await run(
      'INSERT INTO playlists (user_id, title, description, cover_url) VALUES (?, ?, ?, ?)',
      [req.userId, title, description, '']
    );

    const playlist = await get(
      `SELECT p.id, p.user_id, p.title, p.description, p.cover_url, p.created_at,
              u.display_name AS owner_name
       FROM playlists p
       LEFT JOIN users u ON u.id = p.user_id
       WHERE p.id = ?`,
      [result.lastID]
    );

    return res.status(201).json({ playlist });
  } catch (err) {
    console.error('Create playlist error:', err);
    return res.status(500).json({ error: 'Failed to create playlist' });
  }
});

router.put('/playlists/:id', requireAuth, async (req, res) => {
  try {
    const existing = await get('SELECT * FROM playlists WHERE id = ?', [req.params.id]);
    if (!existing) {
      return res.status(404).json({ error: 'Playlist not found' });
    }
    if (existing.user_id !== req.userId) {
      return res.status(403).json({ error: 'You can only edit your own playlists' });
    }

    const title =
      typeof req.body.title === 'string' && req.body.title.trim()
        ? req.body.title.trim()
        : existing.title;
    const description =
      typeof req.body.description === 'string'
        ? req.body.description.trim()
        : existing.description;

    await run('UPDATE playlists SET title = ?, description = ? WHERE id = ?', [
      title,
      description,
      req.params.id,
    ]);

    const updated = await get(
      `SELECT p.id, p.user_id, p.title, p.description, p.cover_url, p.created_at,
              u.display_name AS owner_name
       FROM playlists p
       LEFT JOIN users u ON u.id = p.user_id
       WHERE p.id = ?`,
      [req.params.id]
    );
    return res.json({ playlist: updated });
  } catch (err) {
    console.error('Update playlist error:', err);
    return res.status(500).json({ error: 'Failed to update playlist' });
  }
});

router.delete('/playlists/:id', requireAuth, async (req, res) => {
  try {
    const existing = await get('SELECT * FROM playlists WHERE id = ?', [req.params.id]);
    if (!existing) {
      return res.status(404).json({ error: 'Playlist not found' });
    }
    if (existing.user_id !== req.userId) {
      return res.status(403).json({ error: 'You can only delete your own playlists' });
    }

    await run('DELETE FROM playlists WHERE id = ?', [req.params.id]);
    return res.json({ deleted: true });
  } catch (err) {
    console.error('Delete playlist error:', err);
    return res.status(500).json({ error: 'Failed to delete playlist' });
  }
});

router.post('/playlists/:id/tracks', requireAuth, async (req, res) => {
  try {
    const playlist = await get('SELECT * FROM playlists WHERE id = ?', [req.params.id]);
    if (!playlist) {
      return res.status(404).json({ error: 'Playlist not found' });
    }
    if (playlist.user_id !== req.userId) {
      return res.status(403).json({ error: 'You can only modify your own playlists' });
    }

    const trackId = Number(req.body.track_id);
    if (!trackId) {
      return res.status(400).json({ error: 'Valid track_id is required' });
    }

    const track = await get('SELECT id FROM tracks WHERE id = ?', [trackId]);
    if (!track) {
      return res.status(404).json({ error: 'Track not found' });
    }

    const existingEntry = await get(
      'SELECT playlist_id FROM playlist_tracks WHERE playlist_id = ? AND track_id = ?',
      [playlist.id, trackId]
    );
    if (existingEntry) {
      return res.json({ added: false, duplicate: true, message: 'Track already in playlist' });
    }

    const maxPos = await get(
      'SELECT COALESCE(MAX(position), 0) AS max_pos FROM playlist_tracks WHERE playlist_id = ?',
      [playlist.id]
    );
    const nextPos = (maxPos?.max_pos || 0) + 1;

    await run(
      'INSERT INTO playlist_tracks (playlist_id, track_id, position) VALUES (?, ?, ?)',
      [playlist.id, trackId, nextPos]
    );

    return res.status(201).json({ added: true, duplicate: false });
  } catch (err) {
    console.error('Add track to playlist error:', err);
    return res.status(500).json({ error: 'Failed to add track to playlist' });
  }
});

router.delete('/playlists/:id/tracks/:trackId', requireAuth, async (req, res) => {
  try {
    const playlist = await get('SELECT * FROM playlists WHERE id = ?', [req.params.id]);
    if (!playlist) {
      return res.status(404).json({ error: 'Playlist not found' });
    }
    if (playlist.user_id !== req.userId) {
      return res.status(403).json({ error: 'You can only modify your own playlists' });
    }

    await run('DELETE FROM playlist_tracks WHERE playlist_id = ? AND track_id = ?', [
      playlist.id,
      req.params.trackId,
    ]);
    return res.json({ removed: true });
  } catch (err) {
    console.error('Remove track from playlist error:', err);
    return res.status(500).json({ error: 'Failed to remove track from playlist' });
  }
});

router.get('/artists/:id', optionalAuth, async (req, res) => {
  try {
    const artist = await get('SELECT id, name, avatar_url, bio FROM artists WHERE id = ?', [
      req.params.id,
    ]);
    if (!artist) {
      return res.status(404).json({ error: 'Artist not found' });
    }

    const userId = req.userId || 0;
    const [tracks, albums] = await Promise.all([
      all(
        `SELECT t.id, t.title, t.artist_id, t.album_id, t.file_url, t.cover_url,
                t.canvas_gif_url, t.duration_sec, t.genre, t.lyrics, t.play_count, t.created_at,
                ar.name AS artist_name,
                al.title AS album_title,
                CASE WHEN ul.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_liked
         FROM tracks t
         LEFT JOIN artists ar ON ar.id = t.artist_id
         LEFT JOIN albums al ON al.id = t.album_id
         LEFT JOIN user_likes ul ON ul.track_id = t.id AND ul.user_id = ?
         WHERE t.artist_id = ?
         ORDER BY t.play_count DESC, t.id ASC`,
        [userId, req.params.id]
      ),
      all(
        `SELECT a.id, a.title, a.artist_id, a.cover_url, a.release_year,
                ar.name AS artist_name
         FROM albums a
         LEFT JOIN artists ar ON ar.id = a.artist_id
         WHERE a.artist_id = ?
         ORDER BY a.release_year DESC, a.id ASC`,
        [req.params.id]
      ),
    ]);

    return res.json({
      artist: {
        ...artist,
        avatar_url:
          artist.avatar_url ||
          tracks.find((t) => t.cover_url)?.cover_url ||
          albums.find((a) => a.cover_url)?.cover_url ||
          '',
        bio:
          artist.bio && !/catalog$/i.test(artist.bio.trim())
            ? artist.bio
            : `${tracks[0]?.genre || 'Mainstream'} • ${tracks.length} track${
                tracks.length === 1 ? '' : 's'
              } • ${albums.length} album${albums.length === 1 ? '' : 's'}`,
      },
      tracks: withLikedFlag(tracks),
      albums,
    });
  } catch (err) {
    console.error('Get artist error:', err);
    return res.status(500).json({ error: 'Failed to load artist' });
  }
});

router.get('/albums/:id', optionalAuth, async (req, res) => {
  try {
    const album = await get(
      `SELECT a.id, a.title, a.artist_id, a.cover_url, a.release_year,
              ar.name AS artist_name
       FROM albums a
       LEFT JOIN artists ar ON ar.id = a.artist_id
       WHERE a.id = ?`,
      [req.params.id]
    );
    if (!album) {
      return res.status(404).json({ error: 'Album not found' });
    }

    const userId = req.userId || 0;
    const [artist, tracks] = await Promise.all([
      get('SELECT id, name, avatar_url, bio FROM artists WHERE id = ?', [album.artist_id]),
      all(
        `SELECT t.id, t.title, t.artist_id, t.album_id, t.file_url, t.cover_url,
                t.canvas_gif_url, t.duration_sec, t.genre, t.lyrics, t.play_count, t.created_at,
                ar.name AS artist_name,
                al.title AS album_title,
                CASE WHEN ul.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_liked
         FROM tracks t
         LEFT JOIN artists ar ON ar.id = t.artist_id
         LEFT JOIN albums al ON al.id = t.album_id
         LEFT JOIN user_likes ul ON ul.track_id = t.id AND ul.user_id = ?
         WHERE t.album_id = ?
         ORDER BY t.id ASC`,
        [userId, req.params.id]
      ),
    ]);

    return res.json({ album, artist, tracks: withLikedFlag(tracks) });
  } catch (err) {
    console.error('Get album error:', err);
    return res.status(500).json({ error: 'Failed to load album' });
  }
});

router.get('/likes', requireAuth, async (req, res) => {
  try {
    const tracks = await all(
      `SELECT t.id, t.title, t.artist_id, t.album_id, t.file_url, t.cover_url,
              t.canvas_gif_url, t.duration_sec, t.genre, t.lyrics, t.play_count, t.created_at,
              ar.name AS artist_name,
              al.title AS album_title,
              1 AS is_liked
       FROM user_likes ul
       JOIN tracks t ON t.id = ul.track_id
       LEFT JOIN artists ar ON ar.id = t.artist_id
       LEFT JOIN albums al ON al.id = t.album_id
       WHERE ul.user_id = ?
       ORDER BY ul.created_at DESC`,
      [req.userId]
    );

    return res.json({ tracks: withLikedFlag(tracks) });
  } catch (err) {
    console.error('Get likes error:', err);
    return res.status(500).json({ error: 'Failed to load liked songs' });
  }
});

router.post('/likes/:trackId', requireAuth, async (req, res) => {
  try {
    const trackId = Number(req.params.trackId);
    const track = await get('SELECT id FROM tracks WHERE id = ?', [trackId]);
    if (!track) {
      return res.status(404).json({ error: 'Track not found' });
    }

    const existing = await get(
      'SELECT user_id FROM user_likes WHERE user_id = ? AND track_id = ?',
      [req.userId, trackId]
    );

    if (existing) {
      await run('DELETE FROM user_likes WHERE user_id = ? AND track_id = ?', [
        req.userId,
        trackId,
      ]);
      return res.json({ liked: false });
    }

    await run('INSERT INTO user_likes (user_id, track_id) VALUES (?, ?)', [
      req.userId,
      trackId,
    ]);
    return res.json({ liked: true });
  } catch (err) {
    console.error('Toggle like error:', err);
    return res.status(500).json({ error: 'Failed to toggle like' });
  }
});

router.post('/history/:trackId', async (req, res) => {
  try {
    const trackId = Number(req.params.trackId);
    if (!trackId) {
      return res.status(400).json({ error: 'Invalid trackId' });
    }
    await run('INSERT INTO listening_history (track_id) VALUES (?)', [trackId]);
    await run('UPDATE tracks SET play_count = COALESCE(play_count, 0) + 1 WHERE id = ?', [
      trackId,
    ]);
    return res.json({ recorded: true });
  } catch (err) {
    console.error('Record history error:', err);
    return res.status(500).json({ error: 'Failed to record play history' });
  }
});

router.get('/stats', optionalAuth, async (req, res) => {
  try {
    const userId = req.userId || 0;
    const recentlyPlayed = await all(
      `SELECT t.id, t.title, t.artist_id, t.album_id, t.file_url, t.cover_url,
              t.canvas_gif_url, t.duration_sec, t.genre, t.lyrics, t.play_count,
              t.is_preview, t.youtube_id, t.created_at,
              ar.name AS artist_name,
              al.title AS album_title,
              MAX(lh.played_at) AS last_played_at,
              CASE WHEN ul.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_liked
       FROM listening_history lh
       JOIN tracks t ON t.id = lh.track_id
       LEFT JOIN artists ar ON ar.id = t.artist_id
       LEFT JOIN albums al ON al.id = t.album_id
       LEFT JOIN user_likes ul ON ul.track_id = t.id AND ul.user_id = ?
       GROUP BY t.id
       ORDER BY MAX(lh.id) DESC
       LIMIT 30`,
      [userId]
    );

    return res.json({ recentlyPlayed: withLikedFlag(recentlyPlayed) });
  } catch (err) {
    console.error('Get stats error:', err);
    return res.status(500).json({ error: 'Failed to load listening stats' });
  }
});

module.exports = router;
