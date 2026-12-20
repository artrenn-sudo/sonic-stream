const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const { UPLOADS_ROOT, initDb, all, run } = require('./db');
const {
  loadServerEnv,
  getCredentials,
  findSpotifyArtistByName,
  findSpotifyAlbumByTitle,
} = require('./services/spotify');

loadServerEnv();

const { ensureSeedData } = require('./seed');
const { optionalAuth } = require('./middleware/auth');
const authRoutes = require('./routes/auth');
const profileRoutes = require('./routes/profile');
const libraryRoutes = require('./routes/library');
const tracksRoutes = require('./routes/tracks');
const discoverRoutes = require('./routes/discover');
const spotifyRoutes = require('./routes/spotify');
const jamRoutes = require('./routes/jam');

const PORT = Number(process.env.PORT) || 4000;
const hydratingArtistIds = new Set();
const hydratingAlbumIds = new Set();

function hydrateHomeArtworkInBackground(missingArtists, missingAlbums) {
  if (!getCredentials().configured) return;

  const artistsToFetch = missingArtists.filter((ar) => !hydratingArtistIds.has(ar.id));
  const albumsToFetch = missingAlbums.filter((al) => !hydratingAlbumIds.has(al.id));
  if (artistsToFetch.length === 0 && albumsToFetch.length === 0) return;

  artistsToFetch.forEach((ar) => hydratingArtistIds.add(ar.id));
  albumsToFetch.forEach((al) => hydratingAlbumIds.add(al.id));

  (async () => {
    for (const ar of artistsToFetch) {
      try {
        const spArtist = await findSpotifyArtistByName(ar.name);
        if (spArtist?.avatar_url) {
          await run('UPDATE artists SET avatar_url = ? WHERE id = ?', [
            spArtist.avatar_url,
            ar.id,
          ]);
        }
      } catch {
        // Ignore background hydration failures cleanly.
      } finally {
        hydratingArtistIds.delete(ar.id);
      }
    }

    for (const al of albumsToFetch) {
      try {
        const spAlbum = await findSpotifyAlbumByTitle(al.title, al.artist_name || '');
        if (spAlbum?.cover_url) {
          await run(
            'UPDATE albums SET cover_url = ?, release_year = COALESCE(release_year, ?) WHERE id = ?',
            [spAlbum.cover_url, spAlbum.release_year, al.id]
          );
        }
      } catch {
        // Ignore background hydration failures cleanly.
      } finally {
        hydratingAlbumIds.delete(al.id);
      }
    }
  })();
}

function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json());
  app.use('/uploads', express.static(UPLOADS_ROOT));

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.get('/api/home', optionalAuth, async (req, res) => {
    try {
      const userId = req.userId || 0;
      if (!userId) {
        return res.json({ playlists: [], artists: [], albums: [] });
      }

      const [playlists, artists, albums, coverRows] = await Promise.all([
        all(
          `SELECT p.id, p.user_id, p.title, p.description, p.cover_url,
                  p.is_public, p.folder_name, p.created_at,
                  u.display_name AS owner_name
           FROM playlists p
           LEFT JOIN users u ON u.id = p.user_id
           WHERE p.user_id = ?
           ORDER BY p.created_at DESC`,
          [userId]
        ),
        all(
          `SELECT ar.id, ar.name, ar.bio, ar.spotify_id, ar.wikipedia_url,
                  ar.avatar_url AS raw_avatar_url,
                  COALESCE(
                    NULLIF(ar.avatar_url, ''),
                    (SELECT t.cover_url FROM tracks t WHERE t.artist_id = ar.id AND t.cover_url IS NOT NULL AND t.cover_url != '' LIMIT 1),
                    (SELECT a.cover_url FROM albums a WHERE a.artist_id = ar.id AND a.cover_url IS NOT NULL AND a.cover_url != '' LIMIT 1),
                    ''
                  ) AS avatar_url
           FROM artists ar
           WHERE ar.id IN (
             SELECT DISTINCT t.artist_id FROM tracks t
             WHERE t.id IN (
               SELECT track_id FROM user_likes WHERE user_id = ?
               UNION
               SELECT track_id FROM listening_history WHERE user_id = ?
               UNION
               SELECT pt.track_id FROM playlist_tracks pt JOIN playlists p ON p.id = pt.playlist_id WHERE p.user_id = ?
             )
           )
           ORDER BY ar.id ASC
           LIMIT 24`,
          [userId, userId, userId]
        ),
        all(
          `SELECT a.id, a.title, a.artist_id, a.release_year, a.spotify_id,
                  a.cover_url AS raw_cover_url,
                  COALESCE(
                    NULLIF(a.cover_url, ''),
                    (SELECT t.cover_url FROM tracks t WHERE t.album_id = a.id AND t.cover_url IS NOT NULL AND t.cover_url != '' LIMIT 1),
                    ''
                  ) AS cover_url,
                  ar.name AS artist_name
           FROM albums a
           LEFT JOIN artists ar ON ar.id = a.artist_id
           WHERE a.id IN (
             SELECT DISTINCT t.album_id FROM tracks t
             WHERE t.album_id IS NOT NULL AND t.id IN (
               SELECT track_id FROM user_likes WHERE user_id = ?
               UNION
               SELECT track_id FROM listening_history WHERE user_id = ?
               UNION
               SELECT pt.track_id FROM playlist_tracks pt JOIN playlists p ON p.id = pt.playlist_id WHERE p.user_id = ?
             )
           )
           ORDER BY a.release_year DESC, a.id ASC
           LIMIT 24`,
          [userId, userId, userId]
        ),
        all(
          `SELECT pt.playlist_id, t.cover_url
           FROM playlist_tracks pt
           JOIN playlists p ON p.id = pt.playlist_id
           JOIN tracks t ON t.id = pt.track_id
           WHERE p.user_id = ? AND t.cover_url IS NOT NULL AND t.cover_url != ''
           ORDER BY pt.position ASC, pt.added_at ASC`,
          [userId]
        ),
      ]);

      const coverMap = new Map();
      for (const row of coverRows) {
        const list = coverMap.get(row.playlist_id) || [];
        if (list.length < 4 && !list.includes(row.cover_url)) {
          list.push(row.cover_url);
          coverMap.set(row.playlist_id, list);
        }
      }

      const enrichedPlaylists = playlists.map((p) => ({
        ...p,
        preview_covers: coverMap.get(p.id) || [],
      }));

      const missingArtists = artists.filter((ar) => !ar.raw_avatar_url);
      const missingAlbums = albums.filter((al) => !al.raw_cover_url);
      hydrateHomeArtworkInBackground(missingArtists, missingAlbums);

      const cleanArtists = artists.map(({ raw_avatar_url: _raw, ...rest }) => rest);
      const cleanAlbums = albums.map(({ raw_cover_url: _raw, ...rest }) => rest);

      res.json({
        playlists: enrichedPlaylists,
        artists: cleanArtists,
        albums: cleanAlbums,
      });
    } catch (err) {
      console.error('Error loading /api/home:', err);
      res.status(500).json({ error: 'Failed to load home data' });
    }
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/profile', profileRoutes);
  app.use('/api/discover', discoverRoutes);
  app.use('/api/spotify', spotifyRoutes);
  app.use('/api/jam', jamRoutes);
  app.use('/api', tracksRoutes);
  app.use('/api', libraryRoutes);

  // Single-port web static serving when client/dist/index.html is built
  const clientDistDir = path.resolve(__dirname, '..', 'client', 'dist');
  const clientIndexHtml = path.join(clientDistDir, 'index.html');
  if (fs.existsSync(clientIndexHtml)) {
    app.use(express.static(clientDistDir));
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return next();
      }
      if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
        return next();
      }
      return res.sendFile(clientIndexHtml);
    });
  }

  app.use((err, _req, res, _next) => {
    if (err && err.message) {
      return res.status(400).json({ error: err.message });
    }
    return res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}

async function startServer(port = PORT, host = '0.0.0.0') {
  await initDb();
  await ensureSeedData();
  const app = createApp();

  return new Promise((resolve, reject) => {
    const server = app.listen(Number(port) || 4000, host, () => {
      console.log(`Sonic Stream server listening on http://${host}:${port}`);
      resolve(server);
    });
    server.on('error', (err) => {
      reject(err);
    });
  });
}

if (require.main === module) {
  startServer(PORT, '0.0.0.0').catch((err) => {
    console.error('Failed to start Sonic Stream server:', err);
    process.exit(1);
  });
}

module.exports = {
  createApp,
  startServer,
};
