const fs = require('fs');
const path = require('path');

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

function withFfmpegArgs(args) {
  const ffmpegDir = getFfmpegDir();
  if (ffmpegDir) {
    return ['--ffmpeg-location', ffmpegDir, ...args];
  }
  return args;
}

module.exports = {
  getYtDlpPath,
  getFfmpegDir,
  getFfmpegPath,
  withFfmpegArgs,
};
