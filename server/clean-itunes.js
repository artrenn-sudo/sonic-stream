const fs = require('fs');
const os = require('os');
const path = require('path');

const args = process.argv.slice(2);
const isPackaged = args.includes('--packaged');

if (isPackaged) {
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  process.env.SONIC_DATA_DIR = path.join(appData, 'SonicStream');
}

const { UPLOADS_ROOT, initDb, all, run, closeDb } = require('./db');

async function cleanItunesPreviews() {
  await initDb();

  const audioDir = path.join(UPLOADS_ROOT, 'audio');
  let deletedFiles = 0;

  if (fs.existsSync(audioDir)) {
    const entries = fs.readdirSync(audioDir);
    for (const name of entries) {
      if (/^itunes_.*\.m4a$/i.test(name)) {
        try {
          fs.unlinkSync(path.join(audioDir, name));
          deletedFiles++;
        } catch {
          // Ignore locked or already deleted files.
        }
      }
    }
  }

  const previewTracks = await all(
    `SELECT id FROM tracks
     WHERE is_preview = 1 OR file_url LIKE '%/uploads/audio/itunes_%'`
  );

  for (const row of previewTracks) {
    await run('DELETE FROM playlist_tracks WHERE track_id = ?', [row.id]);
    await run('DELETE FROM user_likes WHERE track_id = ?', [row.id]);
    await run('DELETE FROM listening_history WHERE track_id = ?', [row.id]);
    await run('DELETE FROM tracks WHERE id = ?', [row.id]);
  }

  const albumCleanup = await run(
    'DELETE FROM albums WHERE id NOT IN (SELECT DISTINCT album_id FROM tracks WHERE album_id IS NOT NULL)'
  );
  const artistCleanup = await run(
    `DELETE FROM artists
     WHERE id NOT IN (SELECT DISTINCT artist_id FROM tracks WHERE artist_id IS NOT NULL)
       AND id NOT IN (SELECT DISTINCT artist_id FROM albums WHERE artist_id IS NOT NULL)`
  );

  console.log(
    `Cleaned ${deletedFiles} itunes_*.m4a files, removed ${previewTracks.length} preview track rows, ${albumCleanup.changes} orphan albums, and ${artistCleanup.changes} orphan artists.`
  );
}

cleanItunesPreviews()
  .catch((err) => {
    console.error('Clean iTunes previews failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
