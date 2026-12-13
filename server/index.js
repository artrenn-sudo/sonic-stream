const path = require('path');
const express = require('express');
const cors = require('cors');
const { initDb, all } = require('./db');
const authRoutes = require('./routes/auth');
const profileRoutes = require('./routes/profile');
const libraryRoutes = require('./routes/library');
const tracksRoutes = require('./routes/tracks');

const PORT = process.env.PORT || 4000;
const app = express();

app.use(cors());
app.use(express.json());
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/home', async (req, res) => {
  try {
    const [playlists, artists, albums] = await Promise.all([
      all(
        `SELECT p.id, p.user_id, p.title, p.description, p.cover_url, p.created_at,
                u.display_name AS owner_name
         FROM playlists p
         LEFT JOIN users u ON u.id = p.user_id
         ORDER BY p.created_at DESC`
      ),
      all('SELECT id, name, avatar_url, bio FROM artists ORDER BY id ASC'),
      all(
        `SELECT a.id, a.title, a.artist_id, a.cover_url, a.release_year,
                ar.name AS artist_name
         FROM albums a
         LEFT JOIN artists ar ON ar.id = a.artist_id
         ORDER BY a.release_year DESC, a.id ASC`
      ),
    ]);

    res.json({ playlists, artists, albums });
  } catch (err) {
    console.error('Error loading /api/home:', err);
    res.status(500).json({ error: 'Failed to load home data' });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api', tracksRoutes);
app.use('/api', libraryRoutes);

app.use((err, _req, res, _next) => {
  if (err && err.message) {
    return res.status(400).json({ error: err.message });
  }
  return res.status(500).json({ error: 'Internal server error' });
});

initDb()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Sonic Stream server listening on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Failed to initialize database:', err);
    process.exit(1);
  });
