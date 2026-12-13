const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const bcrypt = require('bcryptjs');

const args = process.argv.slice(2);
const isPackaged = args.includes('--packaged');
const seedAll = args.includes('--all');
const cleanMismatched = args.includes('--clean-mismatched');

function parseNumericArg(prefix, fallback) {
  const match = args.find((a) => a.startsWith(prefix));
  if (!match) return fallback;
  const val = Number(match.slice(prefix.length));
  return Number.isFinite(val) && val > 0 ? Math.floor(val) : fallback;
}

const batchLimit = seedAll ? Infinity : parseNumericArg('--batch=', 50);
const delayMs = parseNumericArg('--delay=', 3200);
const tracksPerArtist = parseNumericArg('--tracks-per-artist=', 2);

if (isPackaged) {
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  process.env.SONIC_DATA_DIR = path.join(appData, 'SonicStream');
}

const { UPLOADS_ROOT, initDb, get, all, run, closeDb } = require('./db');

const AUDIO_DIR = path.join(UPLOADS_ROOT, 'audio');
const COVERS_DIR = path.join(UPLOADS_ROOT, 'covers');
const AVATARS_DIR = path.join(UPLOADS_ROOT, 'avatars');
const ROSTER_PATH = path.join(__dirname, 'artists-roster.json');

const KPOP_SET = new Set([
  'Red Velvet', 'aespa', 'IVE', 'NewJeans', 'IRENE', 'BLACKPINK', 'BTS', 'TWICE',
  'SEVENTEEN', 'Stray Kids', 'LE SSERAFIM', 'IU', 'TAEYEON', 'EXO', 'BIGBANG',
  '(G)I-DLE', 'ITZY', 'NMIXX', 'KISS OF LIFE', 'ILLIT', 'NCT 127', 'NCT DREAM',
  'ENHYPEN', 'TOMORROW X TOGETHER', 'ATEEZ', 'SHINee', 'MAMAMOO', 'STAYC',
  'BABYMONSTER', 'RIIZE', 'BOYNEXTDOOR', 'ZEROBASEONE',
]);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sanitizeFilename(name) {
  return (
    String(name || 'media')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 48) || 'media'
  );
}

function writeDefaultDemoAvatar(destPath) {
  if (fs.existsSync(destPath)) return;
  const W = 128;
  const H = 128;
  const raw = Buffer.alloc((W * 4 + 1) * H);

  for (let y = 0; y < H; y++) {
    raw[y * (W * 4 + 1)] = 0;
    for (let x = 0; x < W; x++) {
      const idx = y * (W * 4 + 1) + 1 + x * 4;
      const dist = Math.hypot(x - 64, y - 64);
      const t = (x + y) / 256;
      raw[idx] = Math.round(6 + t * 20);
      raw[idx + 1] = Math.round(182 - t * 40);
      raw[idx + 2] = Math.round(212 - dist * 0.4);
      raw[idx + 3] = 255;
    }
  }

  function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      c ^= buf[i];
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
    return (c ^ 0xffffffff) >>> 0;
  }
  function chunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(destPath, png);
}

async function downloadFile(url, destPath) {
  const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(destPath, buf);
}

async function fetchItunesWithRetry(artistName) {
  const searchUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(
    artistName
  )}&entity=song&limit=${tracksPerArtist}`;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(searchUrl, { signal: AbortSignal.timeout(8000) });
      if (response.status === 403 || response.status === 429) {
        if (attempt === 0) {
          console.warn(
            `Rate limited (HTTP ${response.status}) on "${artistName}", waiting 15000ms before retry...`
          );
          await sleep(15000);
          continue;
        }
        return [];
      }
      if (!response.ok) return [];
      const data = await response.json();
      return Array.isArray(data?.results) ? data.results : [];
    } catch {
      return [];
    }
  }
  return [];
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
  await run('DELETE FROM playlist_tracks WHERE track_id NOT IN (SELECT id FROM tracks)');
}

async function ensureDemoUser() {
  const demoAvatarPath = path.join(AVATARS_DIR, 'demo-avatar.png');
  writeDefaultDemoAvatar(demoAvatarPath);
  const defaultAvatarUrl = '/uploads/avatars/demo-avatar.png';

  let demoUser = await get('SELECT id, avatar_url FROM users WHERE username = ?', ['demo']);
  if (!demoUser) {
    const passwordHash = await bcrypt.hash('demo123', 10);
    const res = await run(
      `INSERT INTO users (username, password_hash, display_name, avatar_url, bio, accent_color)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        'demo',
        passwordHash,
        'Demo Listener',
        defaultAvatarUrl,
        'Exploring SonicStream vibes and late-night mixes.',
        '#06B6D4',
      ]
    );
    demoUser = { id: res.lastID };
  } else if (!demoUser.avatar_url) {
    await run('UPDATE users SET avatar_url = ? WHERE id = ?', [defaultAvatarUrl, demoUser.id]);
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

function isStrictArtistMatch(itunesArtistName, requestedArtist) {
  const a = String(itunesArtistName || '').trim().toLowerCase();
  const r = String(requestedArtist || '').trim().toLowerCase();
  if (!a || !r) return false;
  if (a === r) return true;
  const primary = a.split(/\s*(?:,|&|feat\.?|ft\.?|x|\+)\s*/i)[0].trim();
  return primary === r;
}

async function cleanMismatchedTracksAndBackfillAvatars() {
  const tracks = await all(
    `SELECT t.id, t.title, t.cover_url, ar.id AS artist_id, ar.name AS artist_name
     FROM tracks t
     JOIN artists ar ON ar.id = t.artist_id`
  );
  let removed = 0;
  for (const t of tracks) {
    if (
      t.artist_name === 'Red Velvet' &&
      /\(with\s+ari\s+abdul\)/i.test(t.title || '')
    ) {
      await run('DELETE FROM tracks WHERE id = ?', [t.id]);
      removed++;
    }
  }
  await run('DELETE FROM playlist_tracks WHERE track_id NOT IN (SELECT id FROM tracks)');

  const emptyArtists = await all(
    "SELECT id FROM artists WHERE avatar_url IS NULL OR avatar_url = ''"
  );
  let backfilled = 0;
  for (const ar of emptyArtists) {
    const coverRow = await get(
      "SELECT cover_url FROM tracks WHERE artist_id = ? AND cover_url IS NOT NULL AND cover_url != '' LIMIT 1",
      [ar.id]
    );
    if (coverRow?.cover_url) {
      await run('UPDATE artists SET avatar_url = ? WHERE id = ?', [coverRow.cover_url, ar.id]);
      backfilled++;
    }
  }
  console.log(`Cleanup complete: removed ${removed} mismatched tracks, backfilled ${backfilled} artist avatars.`);
}

async function seedSingleArtist(artistName) {
  const results = await fetchItunesWithRetry(artistName);
  let addedArtists = 0;
  let addedTracks = 0;

  for (const item of results) {
    if (!item.previewUrl || !item.trackName) continue;
    if (!isStrictArtistMatch(item.artistName, artistName)) continue;

    const trackTitle = String(item.trackName).trim();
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

    const existingArtist = await get(
      'SELECT id, avatar_url FROM artists WHERE name = ? COLLATE NOCASE',
      [artistName]
    );
    if (existingArtist) {
      const existingTrack = await get(
        'SELECT id FROM tracks WHERE title = ? COLLATE NOCASE AND artist_id = ?',
        [trackTitle, existingArtist.id]
      );
      if (existingTrack) {
        continue;
      }
    }

    const audioName = `itunes_${trackIdKey}-${sanitizeFilename(trackTitle)}.m4a`;
    const audioDest = path.join(AUDIO_DIR, audioName);
    try {
      if (!fs.existsSync(audioDest)) {
        await downloadFile(item.previewUrl, audioDest);
      }
    } catch {
      continue;
    }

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

    let artistRow = existingArtist;
    if (!artistRow) {
      const bio = `Mainstream ${genre} artist featured on SonicStream.`;
      const res = await run(
        'INSERT INTO artists (name, avatar_url, bio) VALUES (?, ?, ?)',
        [artistName, coverUrl, bio]
      );
      artistRow = { id: res.lastID, avatar_url: coverUrl };
      addedArtists = 1;
    } else if (coverUrl && !artistRow.avatar_url) {
      await run('UPDATE artists SET avatar_url = ? WHERE id = ?', [coverUrl, artistRow.id]);
    }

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

    const fileUrl = `/uploads/audio/${audioName}`;
    await run(
      `INSERT INTO tracks
        (title, artist_id, album_id, file_url, cover_url, canvas_gif_url, duration_sec, genre, lyrics)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [trackTitle, artistRow.id, albumRow.id, fileUrl, coverUrl, '', durationSec, genre, '']
    );
    addedTracks++;
  }

  return { addedArtists, addedTracks };
}

async function seedCatalog() {
  fs.mkdirSync(AUDIO_DIR, { recursive: true });
  fs.mkdirSync(COVERS_DIR, { recursive: true });
  fs.mkdirSync(AVATARS_DIR, { recursive: true });

  const roster = JSON.parse(fs.readFileSync(ROSTER_PATH, 'utf8'));

  await initDb();
  await cleanFakePlaceholders();
  if (cleanMismatched) {
    await cleanMismatchedTracksAndBackfillAvatars();
  }
  const demoUserId = await ensureDemoUser();

  const existingRows = await all('SELECT name FROM artists');
  const existingSet = new Set(existingRows.map((r) => String(r.name).toLowerCase()));
  const unseededRoster = roster.filter((name) => !existingSet.has(name.toLowerCase()));
  const batchTargets = unseededRoster.slice(0, batchLimit);

  let batchArtistsAdded = 0;
  let batchTracksAdded = 0;

  for (let i = 0; i < batchTargets.length; i++) {
    const artistName = batchTargets[i];
    const { addedArtists, addedTracks } = await seedSingleArtist(artistName);
    batchArtistsAdded += addedArtists;
    batchTracksAdded += addedTracks;
    console.log(`[${i + 1}/${batchTargets.length}] Seeded: ${artistName} (+${addedTracks} tracks)`);

    if (i + 1 < batchTargets.length) {
      await sleep(delayMs);
    }
  }

  const allCatalogTracks = await all(
    `SELECT t.id, t.title, t.cover_url, t.genre, ar.name AS artist_name
     FROM tracks t
     LEFT JOIN artists ar ON ar.id = t.artist_id
     ORDER BY t.id ASC`
  );

  const dailyMixTracks = allCatalogTracks.slice(0, 20);
  const kpopTracks = allCatalogTracks
    .filter((t) => KPOP_SET.has(t.artist_name))
    .slice(0, 25);
  const globalHitsTracks = allCatalogTracks
    .filter((t) => /pop|hip-hop|rock|dance|electronic/i.test(t.genre || ''))
    .slice(0, 25);
  const lateNightRnbTracks = allCatalogTracks
    .filter(
      (t) =>
        t.artist_name === 'The Weeknd' ||
        /r&b|soul/i.test(t.genre || '')
    )
    .slice(0, 25);

  await upsertCuratedPlaylist(
    demoUserId,
    'Daily Mix 1',
    'Curated rotation across your SonicStream catalog.',
    dailyMixTracks
  );
  await upsertCuratedPlaylist(
    demoUserId,
    'K-Pop Essentials',
    'Red Velvet, aespa, IVE, NewJeans, BLACKPINK, and more.',
    kpopTracks.length > 0 ? kpopTracks : dailyMixTracks
  );
  await upsertCuratedPlaylist(
    demoUserId,
    'Global Top Hits',
    'Mainstream Pop, Hip-Hop, Rock, and Electronic chart-toppers.',
    globalHitsTracks.length > 0 ? globalHitsTracks : dailyMixTracks
  );
  await upsertCuratedPlaylist(
    demoUserId,
    'Late Night R&B',
    'The Weeknd, SZA, Frank Ocean, Daniel Caesar, and midnight R&B.',
    lateNightRnbTracks.length > 0 ? lateNightRnbTracks : dailyMixTracks
  );

  const totalArtistsRow = await get('SELECT COUNT(*) AS count FROM artists');
  const totalTracksRow = await get('SELECT COUNT(*) AS count FROM tracks');
  const remaining = Math.max(0, unseededRoster.length - batchTargets.length);

  console.log(
    `Batch complete: +${batchArtistsAdded} artists, +${batchTracksAdded} tracks. Total in DB: ${totalArtistsRow.count} artists, ${totalTracksRow.count} tracks. Remaining in roster: ${remaining}.`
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
