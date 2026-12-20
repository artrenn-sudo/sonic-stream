const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');

const ROOT_DIR = path.resolve(__dirname, '..');
const BIN_DIR = path.join(ROOT_DIR, 'electron', 'bin');
const YT_DLP_DEST = path.join(BIN_DIR, 'yt-dlp.exe');
const FFMPEG_DEST = path.join(BIN_DIR, 'ffmpeg.exe');

const MIN_YTDLP_BYTES = 5 * 1024 * 1024; // 5 MB
const MIN_FFMPEG_BYTES = 20 * 1024 * 1024; // 20 MB
const YT_DLP_DOWNLOAD_URL =
  'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe';

function getFileSize(filePath) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return 0;
    const real = fs.realpathSync(filePath);
    const stat = fs.statSync(real);
    return stat.isFile() ? stat.size : 0;
  } catch {
    return 0;
  }
}

function formatMb(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function findWhereCandidates(exeName) {
  try {
    const out = execFileSync('where.exe', [exeName], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

function walkForBinary(rootDir, targetFileName, maxDepth = 4, currentDepth = 0) {
  const found = [];
  if (!rootDir || !fs.existsSync(rootDir) || currentDepth > maxDepth) {
    return found;
  }
  try {
    for (const entry of fs.readdirSync(rootDir, { withFileTypes: true })) {
      const fullPath = path.join(rootDir, entry.name);
      if (entry.isFile() && entry.name.toLowerCase() === targetFileName.toLowerCase()) {
        found.push(fullPath);
      } else if (entry.isDirectory()) {
        found.push(
          ...walkForBinary(fullPath, targetFileName, maxDepth, currentDepth + 1)
        );
      }
    }
  } catch {
    // Ignore permission errors in system directories.
  }
  return found;
}

function discoverLocalBinary(exeName, minBytes) {
  const candidates = [...findWhereCandidates(exeName)];

  const localAppData = process.env.LOCALAPPDATA || '';
  const userProfile = process.env.USERPROFILE || '';

  if (localAppData) {
    const wingetPkgs = path.join(localAppData, 'Microsoft', 'WinGet', 'Packages');
    if (fs.existsSync(wingetPkgs)) {
      try {
        for (const pkg of fs.readdirSync(wingetPkgs)) {
          if (
            (exeName === 'yt-dlp.exe' && /yt-dlp/i.test(pkg)) ||
            (exeName === 'ffmpeg.exe' && /ffmpeg/i.test(pkg))
          ) {
            candidates.push(...walkForBinary(path.join(wingetPkgs, pkg), exeName, 4));
          }
        }
      } catch {
        // Ignore unreadable WinGet folders.
      }
    }
  }

  if (userProfile) {
    const scoopApps = path.join(userProfile, 'scoop', 'apps');
    if (fs.existsSync(scoopApps)) {
      const appFolder = exeName === 'yt-dlp.exe' ? 'yt-dlp' : 'ffmpeg';
      candidates.push(...walkForBinary(path.join(scoopApps, appFolder), exeName, 4));
    }
  }

  candidates.push(...walkForBinary('C:\\ffmpeg', exeName, 3));
  candidates.push(...walkForBinary('C:\\ProgramData\\chocolatey\\lib\\ffmpeg', exeName, 4));

  for (const candidate of candidates) {
    try {
      const real = fs.realpathSync(candidate);
      if (path.resolve(real).toLowerCase() === path.resolve(path.join(BIN_DIR, exeName)).toLowerCase()) {
        continue;
      }
      const size = getFileSize(real);
      if (size >= minBytes) {
        return real;
      }
    } catch {
      // Try next candidate.
    }
  }
  return null;
}

async function downloadFile(url, destPath) {
  const tempPath = `${destPath}.tmp`;
  const res = await fetch(url, {
    redirect: 'follow',
    headers: { 'User-Agent': 'SonicStream-Build/1.0' },
  });
  if (!res.ok || !res.body) {
    throw new Error(`HTTP ${res.status} downloading ${url}`);
  }
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tempPath));
  fs.renameSync(tempPath, destPath);
}

async function ensureYtDlp() {
  const existingSize = getFileSize(YT_DLP_DEST);
  if (existingSize >= MIN_YTDLP_BYTES) {
    return existingSize;
  }

  const localSource = discoverLocalBinary('yt-dlp.exe', MIN_YTDLP_BYTES);
  if (localSource) {
    console.log(`[prepare-bins] Copying standalone yt-dlp.exe from ${localSource}`);
    fs.copyFileSync(localSource, YT_DLP_DEST);
    return getFileSize(YT_DLP_DEST);
  }

  console.log(`[prepare-bins] Downloading standalone yt-dlp.exe from ${YT_DLP_DOWNLOAD_URL}...`);
  await downloadFile(YT_DLP_DOWNLOAD_URL, YT_DLP_DEST);
  return getFileSize(YT_DLP_DEST);
}

async function ensureFfmpeg() {
  const existingSize = getFileSize(FFMPEG_DEST);
  if (existingSize >= MIN_FFMPEG_BYTES) {
    return existingSize;
  }

  const localSource = discoverLocalBinary('ffmpeg.exe', MIN_FFMPEG_BYTES);
  if (localSource) {
    console.log(`[prepare-bins] Copying standalone ffmpeg.exe from ${localSource}`);
    fs.copyFileSync(localSource, FFMPEG_DEST);
    return getFileSize(FFMPEG_DEST);
  }

  // Fallback: attempt ffmpeg-static via npx/require if available or install no-save in temp
  try {
    const ffmpegStaticPath = require('ffmpeg-static');
    if (ffmpegStaticPath && getFileSize(ffmpegStaticPath) >= MIN_FFMPEG_BYTES) {
      console.log(`[prepare-bins] Copying ffmpeg.exe from ffmpeg-static (${ffmpegStaticPath})`);
      fs.copyFileSync(ffmpegStaticPath, FFMPEG_DEST);
      return getFileSize(FFMPEG_DEST);
    }
  } catch {
    console.log('[prepare-bins] Installing ffmpeg-static temporarily to extract standalone ffmpeg.exe...');
    const tmpDir = path.join(BIN_DIR, '.tmp-ffmpeg');
    fs.mkdirSync(tmpDir, { recursive: true });
    try {
      fs.writeFileSync(path.join(tmpDir, 'package.json'), '{"private":true}');
      execFileSync(
        process.platform === 'win32' ? 'npm.cmd' : 'npm',
        ['install', 'ffmpeg-static', '--no-audit', '--no-fund'],
        { cwd: tmpDir, stdio: 'inherit' }
      );
      const staticBin = require(path.join(tmpDir, 'node_modules', 'ffmpeg-static'));
      if (staticBin && fs.existsSync(staticBin)) {
        fs.copyFileSync(staticBin, FFMPEG_DEST);
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  return getFileSize(FFMPEG_DEST);
}

async function main() {
  fs.mkdirSync(BIN_DIR, { recursive: true });

  const ytdlpBytes = await ensureYtDlp();
  if (ytdlpBytes < MIN_YTDLP_BYTES) {
    console.error(
      `[prepare-bins] ERROR: electron/bin/yt-dlp.exe is missing or invalid (${formatMb(
        ytdlpBytes
      )}, expected >= 5.00 MB)`
    );
    process.exit(1);
  }

  const ffmpegBytes = await ensureFfmpeg();
  if (ffmpegBytes < MIN_FFMPEG_BYTES) {
    console.error(
      `[prepare-bins] ERROR: electron/bin/ffmpeg.exe is missing or invalid (${formatMb(
        ffmpegBytes
      )}, expected >= 20.00 MB)`
    );
    process.exit(1);
  }

  console.log(
    `[prepare-bins] Ready:\n  - electron/bin/yt-dlp.exe : ${formatMb(
      ytdlpBytes
    )}\n  - electron/bin/ffmpeg.exe : ${formatMb(ffmpegBytes)}`
  );
}

main().catch((err) => {
  console.error('[prepare-bins] Fatal error:', err);
  process.exit(1);
});
