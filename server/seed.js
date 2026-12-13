const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { UPLOADS_ROOT, initDb, run, get, closeDb } = require('./db');

const AUDIO_DIR = path.join(UPLOADS_ROOT, 'audio');

function writeSineWav(filePath, baseFreqHz, overtoneFreqHz, durationSec = 5) {
  const sampleRate = 44100;
  const numChannels = 1;
  const bitsPerSample = 16;
  const numSamples = sampleRate * durationSec;
  const dataSize = numSamples * numChannels * (bitsPerSample / 8);
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * numChannels * (bitsPerSample / 8), 28);
  buffer.writeUInt16LE(numChannels * (bitsPerSample / 8), 32);
  buffer.writeUInt16LE(bitsPerSample, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const envelope = Math.min(1, t * 4) * Math.min(1, (durationSec - t) * 4);
    const sampleVal =
      0.65 * Math.sin(2 * Math.PI * baseFreqHz * t) +
      0.35 * Math.sin(2 * Math.PI * overtoneFreqHz * t);
    const int16 = Math.max(-32767, Math.min(32767, Math.round(sampleVal * envelope * 16000)));
    buffer.writeInt16LE(int16, 44 + i * 2);
  }

  fs.writeFileSync(filePath, buffer);
}

async function seed() {
  fs.mkdirSync(AUDIO_DIR, { recursive: true });

  const chillWavPath = path.join(AUDIO_DIR, 'demo_chill.wav');
  const synthWavPath = path.join(AUDIO_DIR, 'demo_synth.wav');

  if (!fs.existsSync(chillWavPath)) {
    writeSineWav(chillWavPath, 220, 330, 5);
  }
  if (!fs.existsSync(synthWavPath)) {
    writeSineWav(synthWavPath, 293.66, 440, 5);
  }

  await initDb();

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
        'Exploring Sonic Stream vibes and late-night mixes.',
        '#1DB954',
      ]
    );
    demoUser = { id: res.lastID };
  }

  const artistSpecs = [
    { name: 'Velvet Horizon', avatar_url: '', bio: 'Ambient electronic and chillwave producer.' },
    { name: 'Neon Arcade', avatar_url: '', bio: 'Analog synthwave and nocturnal grooves.' },
    { name: 'Echoes of Rain', avatar_url: '', bio: 'Lo-fi textures and acoustic soundscapes.' },
  ];

  const artistIds = {};
  for (const artist of artistSpecs) {
    let existing = await get('SELECT id FROM artists WHERE name = ?', [artist.name]);
    if (!existing) {
      const res = await run(
        'INSERT INTO artists (name, avatar_url, bio) VALUES (?, ?, ?)',
        [artist.name, artist.avatar_url, artist.bio]
      );
      existing = { id: res.lastID };
    }
    artistIds[artist.name] = existing.id;
  }

  const albumSpecs = [
    { title: 'Midnight Drift', artistName: 'Velvet Horizon', cover_url: '', release_year: 2025 },
    { title: 'Analog Dreams', artistName: 'Neon Arcade', cover_url: '', release_year: 2026 },
  ];

  const albumIds = {};
  for (const album of albumSpecs) {
    const artistId = artistIds[album.artistName];
    let existing = await get(
      'SELECT id FROM albums WHERE title = ? AND artist_id = ?',
      [album.title, artistId]
    );
    if (!existing) {
      const res = await run(
        'INSERT INTO albums (title, artist_id, cover_url, release_year) VALUES (?, ?, ?, ?)',
        [album.title, artistId, album.cover_url, album.release_year]
      );
      existing = { id: res.lastID };
    }
    albumIds[album.title] = existing.id;
  }

  const trackSpecs = [
    {
      title: 'Demo Chill Wave',
      artistId: artistIds['Velvet Horizon'],
      albumId: albumIds['Midnight Drift'],
      file_url: '/uploads/audio/demo_chill.wav',
      duration_sec: 5,
      genre: 'Chillwave',
      lyrics: 'Warm ambient tones drifting through the midnight air.',
    },
    {
      title: 'Demo Synth Pulse',
      artistId: artistIds['Neon Arcade'],
      albumId: albumIds['Analog Dreams'],
      file_url: '/uploads/audio/demo_synth.wav',
      duration_sec: 5,
      genre: 'Synthwave',
      lyrics: 'Analog arpeggios echoing across neon streets.',
    },
  ];

  const trackIds = [];
  for (const track of trackSpecs) {
    let existing = await get('SELECT id FROM tracks WHERE file_url = ?', [track.file_url]);
    if (!existing) {
      const res = await run(
        `INSERT INTO tracks (title, artist_id, album_id, file_url, cover_url, canvas_gif_url, duration_sec, genre, lyrics)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          track.title,
          track.artistId,
          track.albumId,
          track.file_url,
          '',
          '',
          track.duration_sec,
          track.genre,
          track.lyrics,
        ]
      );
      existing = { id: res.lastID };
    }
    trackIds.push(existing.id);
  }

  let starterPlaylist = await get(
    'SELECT id FROM playlists WHERE user_id = ? AND title = ?',
    [demoUser.id, 'Daily Mix 1']
  );
  if (!starterPlaylist) {
    const res = await run(
      'INSERT INTO playlists (user_id, title, description, cover_url) VALUES (?, ?, ?, ?)',
      [demoUser.id, 'Daily Mix 1', 'Starter chillwave and synthwave rotation.', '']
    );
    starterPlaylist = { id: res.lastID };
  }

  for (let i = 0; i < trackIds.length; i++) {
    await run(
      'INSERT OR IGNORE INTO playlist_tracks (playlist_id, track_id, position) VALUES (?, ?, ?)',
      [starterPlaylist.id, trackIds[i], i + 1]
    );
  }

  return {
    demoUserId: demoUser.id,
    artistCount: Object.keys(artistIds).length,
    albumCount: Object.keys(albumIds).length,
    trackCount: trackIds.length,
    playlistId: starterPlaylist.id,
  };
}

async function ensureSeedData() {
  const row = await get('SELECT COUNT(*) AS count FROM users');
  if (!row || row.count === 0) {
    await seed();
  }
}

if (require.main === module) {
  seed()
    .then((summary) => {
      console.log('Seed completed successfully:');
      console.log(`- Demo user: demo (id=${summary.demoUserId})`);
      console.log(`- Artists: ${summary.artistCount}`);
      console.log(`- Albums: ${summary.albumCount}`);
      console.log(`- Tracks: ${summary.trackCount} (/uploads/audio/demo_chill.wav, /uploads/audio/demo_synth.wav)`);
      console.log(`- Starter playlist: Daily Mix 1 (id=${summary.playlistId})`);
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await closeDb();
    });
}

module.exports = {
  seed,
  ensureSeedData,
};
