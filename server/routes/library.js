const express = require('express');
const { all, get, run } = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

const TRACK_SELECT = `
  SELECT t.id, t.title, t.artist_id, t.album_id, t.file_url, t.cover_url,
         t.canvas_gif_url, t.duration_sec, t.genre, t.lyrics, t.play_count, t.created_at,
         ar.name AS artist_name,
         al.title AS album_title
  FROM tracks t
  LEFT JOIN artists ar ON ar.id = t.artist_id
  LEFT JOIN albums al ON al.id = t.album_id
`;

router.get('/playlists/:id', async (req, res) => {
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

    const tracks = await all(
      `SELECT t.id, t.title, t.artist_id, t.album_id, t.file_url, t.cover_url,
              t.canvas_gif_url, t.duration_sec, t.genre, t.lyrics, t.play_count, t.created_at,
              ar.name AS artist_name,
              al.title AS album_title,
              pt.position
       FROM playlist_tracks pt
       JOIN tracks t ON t.id = pt.track_id
       LEFT JOIN artists ar ON ar.id = t.artist_id
       LEFT JOIN albums al ON al.id = t.album_id
       WHERE pt.playlist_id = ?
       ORDER BY pt.position ASC, pt.added_at ASC`,
      [req.params.id]
    );

    return res.json({ playlist, tracks });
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

router.get('/artists/:id', async (req, res) => {
  try {
    const artist = await get('SELECT id, name, avatar_url, bio FROM artists WHERE id = ?', [
      req.params.id,
    ]);
    if (!artist) {
      return res.status(404).json({ error: 'Artist not found' });
    }

    const [tracks, albums] = await Promise.all([
      all(`${TRACK_SELECT} WHERE t.artist_id = ? ORDER BY t.play_count DESC, t.id ASC`, [
        req.params.id,
      ]),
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

    return res.json({ artist, tracks, albums });
  } catch (err) {
    console.error('Get artist error:', err);
    return res.status(500).json({ error: 'Failed to load artist' });
  }
});

router.get('/albums/:id', async (req, res) => {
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

    const [artist, tracks] = await Promise.all([
      get('SELECT id, name, avatar_url, bio FROM artists WHERE id = ?', [album.artist_id]),
      all(`${TRACK_SELECT} WHERE t.album_id = ? ORDER BY t.id ASC`, [req.params.id]),
    ]);

    return res.json({ album, artist, tracks });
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
              al.title AS album_title
       FROM user_likes ul
       JOIN tracks t ON t.id = ul.track_id
       LEFT JOIN artists ar ON ar.id = t.artist_id
       LEFT JOIN albums al ON al.id = t.album_id
       WHERE ul.user_id = ?
       ORDER BY ul.created_at DESC`,
      [req.userId]
    );

    return res.json({ tracks });
  } catch (err) {
    console.error('Get likes error:', err);
    return res.status(500).json({ error: 'Failed to load liked songs' });
  }
});

module.exports = router;
