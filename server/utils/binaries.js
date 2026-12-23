const fs = require('fs');
const os = require('os');
const path = require('path');

const DEFAULT_SECRET_COOKIES_PATH = '/etc/secrets/cookies.txt';
let cachedSourceMtimeMs = -1;

function resolveBundledBinDir() {
  const envDir = (process.env.SONIC_BIN_DIR || '').trim();
  if (envDir && fs.existsSync(envDir)) {
    return envDir;
  }
  const localDevDir = path.resolve(__dirname, '..', '..', 'electron', 'bin');
  if (fs.existsSync(localDevDir)) {
    return localDevDir;
  }
  return '';
}

function ensureExecutableBit(filePath) {
  if (process.platform === 'win32') return;
  try {
    fs.chmodSync(filePath, 0o755);
  } catch {
    // Ignore read-only bundle permission errors if already executable.
  }
}

function getYtDlpPath() {
  const binDir = resolveBundledBinDir();
  if (binDir) {
    const exeName = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
    const candidate = path.join(binDir, exeName);
    if (fs.existsSync(candidate)) {
      ensureExecutableBit(candidate);
      return candidate;
    }
  }
  return 'yt-dlp';
}

function getFfmpegDir() {
  const binDir = resolveBundledBinDir();
  if (binDir) {
    const exeName = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
    const candidate = path.join(binDir, exeName);
    if (fs.existsSync(candidate)) {
      ensureExecutableBit(candidate);
      return binDir;
    }
  }
  return null;
}

function getFfmpegPath() {
  const dir = getFfmpegDir();
  if (dir) {
    const exeName = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
    return path.join(dir, exeName);
  }
  return 'ffmpeg';
}

function getYtDlpCookieArgs() {
  const configured = (process.env.YTDLP_COOKIES_PATH || '').trim();
  const sourcePath = configured || DEFAULT_SECRET_COOKIES_PATH;
  if (!sourcePath || !fs.existsSync(sourcePath)) {
    return [];
  }

  try {
    fs.accessSync(sourcePath, fs.constants.W_OK);
    fs.accessSync(path.dirname(sourcePath), fs.constants.W_OK);
    return ['--cookies', sourcePath];
  } catch {
    // Render Secret Files (/etc/secrets/*) are mounted read-only; mirror to a writable temp file so yt-dlp cookie save-back never throws EROFS.
    try {
      const writableCopy = path.join(os.tmpdir(), 'sonic_ytdlp_cookies.txt');
      const stat = fs.statSync(sourcePath);
      if (!fs.existsSync(writableCopy) || stat.mtimeMs !== cachedSourceMtimeMs) {
        fs.copyFileSync(sourcePath, writableCopy);
        cachedSourceMtimeMs = stat.mtimeMs;
      }
      return ['--cookies', writableCopy];
    } catch {
      return ['--cookies', sourcePath];
    }
  }
}

function withYtDlpArgs(args) {
  const cookieArgs = getYtDlpCookieArgs();
  return cookieArgs.length > 0 ? [...cookieArgs, ...args] : args;
}

function withFfmpegArgs(args) {
  const cookieArgs = getYtDlpCookieArgs();
  const ffmpegDir = getFfmpegDir();
  const prefix = [...cookieArgs];
  if (ffmpegDir) {
    prefix.push('--ffmpeg-location', ffmpegDir);
  }
  return prefix.length > 0 ? [...prefix, ...args] : args;
}

module.exports = {
  getYtDlpPath,
  getFfmpegDir,
  getFfmpegPath,
  getYtDlpCookieArgs,
  withYtDlpArgs,
  withFfmpegArgs,
};
