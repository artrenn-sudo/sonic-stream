const fs = require('fs');
const os = require('os');
const path = require('path');

const args = process.argv.slice(2);
const isPackaged = args.includes('--packaged');
const folderArg = args.find((arg) => !arg.startsWith('--'));

if (!folderArg) {
  console.error('Usage: node server/import-folder.js "<path-to-music-folder>" [--packaged]');
  process.exit(1);
}

const targetFolder = path.resolve(folderArg);
if (!fs.existsSync(targetFolder) || !fs.statSync(targetFolder).isDirectory()) {
  console.error(`Error: Folder not found or not a directory: ${targetFolder}`);
  process.exit(1);
}

if (isPackaged) {
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  process.env.SONIC_DATA_DIR = path.join(appData, 'SonicStream');
}

const { UPLOADS_ROOT, initDb, get, run, closeDb } = require('./db');

const AUDIO_EXTENSIONS = new Set(['.mp3', '.wav', '.flac', '.m4a', '.ogg']);
const AUDIO_DIR = path.join(UPLOADS_ROOT, 'audio');
const COVERS_DIR = path.join(UPLOADS_ROOT, 'covers');

function collectAudioFiles(dirPath, results = []) {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      collectAudioFiles(fullPath, results);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (AUDIO_EXTENSIONS.has(ext)) {
        results.push(fullPath);
      }
    }
  }
  return results;
}

function sanitizeFilename(name) {
  return name.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48) || 'media';
}

function extensionForMime(mime) {
  if (!mime) return '.jpg';
  const lower = mime.toLowerCase();
  if (lower.includes('png')) return '.png';
  if (lower.includes('webp')) return '.webp';
  if (lower.includes('gif')) return '.gif';
  return '.jpg';
}

async function importFolder() {
  fs.mkdirSync(AUDIO_DIR, { recursive: true });
  fs.mkdirSync(COVERS_DIR, { recursive: true });

  await initDb();
  const mm = await import('music-metadata');
  const files = collectAudioFiles(targetFolder);

  let importedCount = 0;
  let skippedCount = 0;

  for (const filePath of files) {
    const ext = path.extname(filePath).toLowerCase();
    const fallbackTitle = path.basename(filePath, ext);

    let title = fallbackTitle;
    let artistName = 'Unknown Artist';
    let albumTitle = '';
    let genre = '';
    let durationSec = 0;
    let lyrics = '';
    let picture = null;

    try {
      const metadata = await mm.parseFile(filePath);
      const common = metadata.common || {};
      if (common.title && common.title.trim()) title = common.title.trim();
      if (common.artist && common.artist.trim()) artistName = common.artist.trim();
      if (common.album && common.album.trim()) albumTitle = common.album.trim();
      if (Array.isArray(common.genre) && common.genre[0]) genre = String(common.genre[0]).trim();
      if (Array.isArray(common.lyrics) && common.lyrics[0]) lyrics = String(common.lyrics[0]).trim();
      if (Array.isArray(common.picture) && common.picture[0]) picture = common.picture[0];
      if (metadata.format && Number.isFinite(metadata.format.duration)) {
        durationSec = Math.max(0, Math.round(metadata.format.duration));
      }
    } catch (err) {
      console.warn(`Warning: could not parse metadata for ${filePath}: ${err.message}`);
    }

    const duplicate = await get(
      `SELECT t.id
       FROM tracks t
       JOIN artists a ON a.id = t.artist_id
       WHERE t.title = ? COLLATE NOCASE AND a.name = ? COLLATE NOCASE`,
      [title, artistName]
    );

    if (duplicate) {
      skippedCount++;
      continue;
    }

    let artist = await get(
      'SELECT id FROM artists WHERE name = ? COLLATE NOCASE',
      [artistName]
    );
    if (!artist) {
      const artistRes = await run(
        'INSERT INTO artists (name, avatar_url, bio) VALUES (?, ?, ?)',
        [artistName, '', '']
      );
      artist = { id: artistRes.lastID };
    }

    const stamp = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const audioDestName = `${stamp}-${sanitizeFilename(fallbackTitle)}${ext}`;
    const audioDestPath = path.join(AUDIO_DIR, audioDestName);
    fs.copyFileSync(filePath, audioDestPath);
    const fileUrl = `/uploads/audio/${audioDestName}`;

    let coverUrl = '';
    if (picture && picture.data) {
      const coverExt = extensionForMime(picture.format);
      const coverDestName = `${stamp}-${sanitizeFilename(albumTitle || title)}${coverExt}`;
      const coverDestPath = path.join(COVERS_DIR, coverDestName);
      fs.writeFileSync(coverDestPath, picture.data);
      coverUrl = `/uploads/covers/${coverDestName}`;
    }

    let albumId = null;
    if (albumTitle) {
      let album = await get(
        'SELECT id, cover_url FROM albums WHERE title = ? COLLATE NOCASE AND artist_id = ?',
        [albumTitle, artist.id]
      );
      if (!album) {
        const albumRes = await run(
          'INSERT INTO albums (title, artist_id, cover_url, release_year) VALUES (?, ?, ?, ?)',
          [albumTitle, artist.id, coverUrl, new Date().getFullYear()]
        );
        album = { id: albumRes.lastID };
      } else if (coverUrl && !album.cover_url) {
        await run('UPDATE albums SET cover_url = ? WHERE id = ?', [coverUrl, album.id]);
      }
      albumId = album.id;
    }

    await run(
      `INSERT INTO tracks
        (title, artist_id, album_id, file_url, cover_url, canvas_gif_url, duration_sec, genre, lyrics)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [title, artist.id, albumId, fileUrl, coverUrl, '', durationSec, genre, lyrics]
    );

    importedCount++;
  }

  console.log(`Imported ${importedCount} tracks, skipped ${skippedCount} duplicates`);
}

importFolder()
  .catch((err) => {
    console.error('Import failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
