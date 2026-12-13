const fs = require('fs');
const os = require('os');
const path = require('path');
const bcrypt = require('bcryptjs');

const args = process.argv.slice(2);
const isPackaged = args.includes('--packaged');

if (isPackaged) {
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  process.env.SONIC_DATA_DIR = path.join(appData, 'SonicStream');
}

const { UPLOADS_ROOT, initDb, get, all, run, closeDb } = require('./db');

const AUDIO_DIR = path.join(UPLOADS_ROOT, 'audio');
const COVERS_DIR = path.join(UPLOADS_ROOT, 'covers');
const ROSTER = ['Red Velvet', 'aespa', 'IVE', 'NewJeans', 'IRENE', 'The Weeknd'];
const KPOP_ARTISTS = new Set(['Red Velvet', 'aespa', 'IVE', 'NewJeans', 'IRENE']);

function sanitizeFilename(name) {
  return String(name || 'media')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 48) || 'media';
}

async function downloadFile(url, destPath) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(destPath, buf);
}

async function cleanFakePlaceholders() {
  const fakeTracks = ['Demo Chill Wave', 'Demo Synth Pulse'];
  for (const title of fakeTracks) {
    await run('DELETE FROM tracks WHERE title = ?', [title]);
  }

  const fakeAlbums = ['Midnight Drift', 'Analog Dreams'];
  for (const title of fakeAlbums) {
    await run('DELETE FROM albums WHERE title = ?', [title]);
  }

  const fakeArtists = ['Velvet Horizon', 'Neon Arcade', 'Echoes of Rain'];
  for (const name of fakeArtists) {
    await run('DELETE FROM artists WHERE name = ?', [name]);
  }
}

async function ensureDemoUser() {
  let demoUser = await get('SELECT id FROM users WHERE username = ?', ['demo']);
  if (!demoUser) {
    const passwordHash = await bcrypt.hash('demo123', 10);
    const res = await run(
      `INSERT INTO users (username, password_hash, display_name, avatar_url, bio, accent_color)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        'demo',
        passwordHash,
        'Demo Listener',
        '',
        'Exploring SonicStream vibes and late-night mixes.',
        '#06B6D4',
      ]
    );
    demoUser = { id: res.lastID };
  }
  return demoUser.id;
}

async function upsertCuratedPlaylist(userId, title, description, tracks) {
  const coverUrl = tracks[0]?.cover_url || '';
  let playlist = await get(
    'SELECT id FROM playlists WHERE user_id = ? AND title = ?',
    [userId, title]
  );
  if (!playlist) {
    const res = await run(
      'INSERT INTO playlists (user_id, title, description, cover_url) VALUES (?, ?, ?, ?)',
      [userId, title, description, coverUrl]
    );
    playlist = { id: res.lastID };
  } else {
    await run('UPDATE playlists SET description = ?, cover_url = ? WHERE id = ?', [
      description,
      coverUrl,
      playlist.id,
    ]);
    await run('DELETE FROM playlist_tracks WHERE playlist_id = ?', [playlist.id]);
  }

  for (let i = 0; i < tracks.length; i++) {
    await run(
      'INSERT OR IGNORE INTO playlist_tracks (playlist_id, track_id, position) VALUES (?, ?, ?)',
      [playlist.id, tracks[i].id, i + 1]
    );
  }
}

async function seedCatalog() {
  fs.mkdirSync(AUDIO_DIR, { recursive: true });
  fs.mkdirSync(COVERS_DIR, { recursive: true });

  await initDb();
  await cleanFakePlaceholders();
  const demoUserId = await ensureDemoUser();

  const seededArtists = new Set();
  const seededAlbums = new Set();
  const seededTracks = [];

  for (const artistName of ROSTER) {
    const searchUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(
      artistName
    )}&entity=song&limit=5`;

    let results = [];
    try {
      const response = await fetch(searchUrl, { signal: AbortSignal.timeout(10000) });
      if (!response.ok) {
        console.warn(`Warning: iTunes search HTTP ${response.status} for ${artistName}`);
        continue;
      }
      const data = await response.json();
      results = Array.isArray(data?.results) ? data.results : [];
    } catch (err) {
      console.warn(`Warning: failed to query iTunes for ${artistName}: ${err.message}`);
      continue;
    }

    for (const item of results) {
      if (!item.previewUrl || !item.trackName) continue;

      const trackTitle = String(item.trackName).trim();
      const canonicalArtist = artistName;
      const albumTitle = String(item.collectionName || `${artistName} Singles`).trim();
      const genre = String(item.primaryGenreName || 'Pop').trim();
      const releaseYear = item.releaseDate
        ? Number(String(item.releaseDate).slice(0, 4)) || new Date().getFullYear()
        : new Date().getFullYear();
      const durationSec = Math.max(
        1,
        Math.round((Number(item.trackTimeMillis) || 30000) / 1000)
      );
      const trackIdKey = item.trackId || `${Date.now()}-${Math.floor(Math.random() * 10000)}`;

      const artworkSource = item.artworkUrl100
        ? String(item.artworkUrl100).replace('100x100bb', '600x600bb')
        : '';

      let coverUrl = '';
      if (artworkSource) {
        const coverName = `itunes_${trackIdKey}.jpg`;
        const coverDest = path.join(COVERS_DIR, coverName);
        try {
          if (!fs.existsSync(coverDest)) {
            await downloadFile(artworkSource, coverDest);
          }
          coverUrl = `/uploads/covers/${coverName}`;
        } catch {
          coverUrl = '';
        }
      }

      let artistRow = await get(
        'SELECT id, avatar_url FROM artists WHERE name = ? COLLATE NOCASE',
        [canonicalArtist]
      );
      if (!artistRow) {
        const res = await run(
          'INSERT INTO artists (name, avatar_url, bio) VALUES (?, ?, ?)',
          [canonicalArtist, coverUrl, `${canonicalArtist} catalog`]
        );
        artistRow = { id: res.lastID, avatar_url: coverUrl };
      } else if (coverUrl && !artistRow.avatar_url) {
        await run('UPDATE artists SET avatar_url = ? WHERE id = ?', [coverUrl, artistRow.id]);
      }
      seededArtists.add(artistRow.id);

      let albumRow = await get(
        'SELECT id, cover_url FROM albums WHERE title = ? COLLATE NOCASE AND artist_id = ?',
        [albumTitle, artistRow.id]
      );
      if (!albumRow) {
        const res = await run(
          'INSERT INTO albums (title, artist_id, cover_url, release_year) VALUES (?, ?, ?, ?)',
          [albumTitle, artistRow.id, coverUrl, releaseYear]
        );
        albumRow = { id: res.lastID, cover_url: coverUrl };
      } else if (coverUrl && !albumRow.cover_url) {
        await run('UPDATE albums SET cover_url = ? WHERE id = ?', [coverUrl, albumRow.id]);
      }
      seededAlbums.add(albumRow.id);

      const existingTrack = await get(
        'SELECT id, title, artist_id, cover_url FROM tracks WHERE title = ? COLLATE NOCASE AND artist_id = ?',
        [trackTitle, artistRow.id]
      );
      if (existingTrack) {
        seededTracks.push({
          ...existingTrack,
          artist_name: canonicalArtist,
          genre,
        });
        continue;
      }

      const audioName = `itunes_${trackIdKey}-${sanitizeFilename(trackTitle)}.m4a`;
      const audioDest = path.join(AUDIO_DIR, audioName);
      try {
        if (!fs.existsSync(audioDest)) {
          await downloadFile(item.previewUrl, audioDest);
        }
      } catch (err) {
        console.warn(`Warning: failed to download audio for ${trackTitle}: ${err.message}`);
        continue;
      }

      const fileUrl = `/uploads/audio/${audioName}`;
      const insertRes = await run(
        `INSERT INTO tracks
          (title, artist_id, album_id, file_url, cover_url, canvas_gif_url, duration_sec, genre, lyrics)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [trackTitle, artistRow.id, albumRow.id, fileUrl, coverUrl, '', durationSec, genre, '']
      );

      seededTracks.push({
        id: insertRes.lastID,
        title: trackTitle,
        artist_id: artistRow.id,
        cover_url: coverUrl,
        artist_name: canonicalArtist,
        genre,
      });
    }
  }

  const allCatalogTracks = await all(
    `SELECT t.id, t.title, t.cover_url, t.genre, ar.name AS artist_name
     FROM tracks t
     LEFT JOIN artists ar ON ar.id = t.artist_id
     ORDER BY t.id ASC`
  );

  const dailyMixTracks = allCatalogTracks.slice(0, 12);
  const kpopTracks = allCatalogTracks.filter((t) => KPOP_ARTISTS.has(t.artist_name));
  const lateNightTracks = allCatalogTracks.filter(
    (t) =>
      t.artist_name === 'The Weeknd' ||
      (t.genre && /r&b|soul|chill|electronic/i.test(t.genre))
  );

  await upsertCuratedPlaylist(
    demoUserId,
    'Daily Mix 1',
    'Curated rotation across your SonicStream catalog.',
    dailyMixTracks
  );
  await upsertCuratedPlaylist(
    demoUserId,
    'K-Pop Essentials',
    'Red Velvet, aespa, IVE, NewJeans, and IRENE highlights.',
    kpopTracks.length > 0 ? kpopTracks : dailyMixTracks
  );
  await upsertCuratedPlaylist(
    demoUserId,
    'Late Night Vibes',
    'The Weeknd and atmospheric midnight cuts.',
    lateNightTracks.length > 0 ? lateNightTracks : dailyMixTracks
  );

  console.log(
    `Seeded ${seededArtists.size} artists, ${seededAlbums.size} albums, ${seededTracks.length} tracks, 3 playlists`
  );
}

seedCatalog()
  .catch((err) => {
    console.error('Catalog seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
