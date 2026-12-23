const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);

const DEFAULT_SECRET_COOKIES_PATH = '/etc/secrets/cookies.txt';
const COOKIES_YOUTUBE_EXTRACTOR_ARGS = 'youtube:player_client=tv,mweb,web';
const DESKTOP_YOUTUBE_EXTRACTOR_ARGS = 'youtube:player_client=tv,web';
const RETRY_YOUTUBE_EXTRACTOR_ARGS = 'youtube:player_client=android_vr,tv';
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

function stripExtractorArgs(args) {
  const cleaned = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--extractor-args') {
      i += 1;
      continue;
    }
    if (typeof args[i] === 'string' && args[i].startsWith('--extractor-args=')) {
      continue;
    }
    cleaned.push(args[i]);
  }
  return cleaned;
}

function stripCookieArgs(args) {
  const cleaned = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--cookies') {
      i += 1;
      continue;
    }
    if (typeof args[i] === 'string' && args[i].startsWith('--cookies=')) {
      continue;
    }
    cleaned.push(args[i]);
  }
  return cleaned;
}

function hasExtractorArgs(args) {
  return args.some(
    (arg) =>
      arg === '--extractor-args' ||
      (typeof arg === 'string' && arg.startsWith('--extractor-args='))
  );
}

function usesAndroidPlayerClient(args) {
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--extractor-args' && typeof args[i + 1] === 'string') {
      if (/\bandroid(?:_vr)?\b/i.test(args[i + 1])) return true;
    } else if (
      typeof arg === 'string' &&
      arg.startsWith('--extractor-args=') &&
      /\bandroid(?:_vr)?\b/i.test(arg)
    ) {
      return true;
    }
  }
  return false;
}

function ensureBestAudioFormatArgs(args) {
  const isExtractAudio =
    args.includes('-x') || args.includes('--extract-audio');
  if (!isExtractAudio) return args;

  const hasFormatSelector = args.some(
    (arg) =>
      arg === '-f' ||
      arg === '--format' ||
      (typeof arg === 'string' &&
        (arg.startsWith('-f=') || arg.startsWith('--format=')))
  );
  if (hasFormatSelector) return args;

  return ['-f', 'bestaudio/best', ...args];
}

function buildPrimaryPrefix(args, includeFfmpeg = false) {
  const rawCookieArgs = usesAndroidPlayerClient(args) ? [] : getYtDlpCookieArgs();
  const hasCookies = rawCookieArgs.length > 0;
  const primaryClientSpec = hasCookies
    ? COOKIES_YOUTUBE_EXTRACTOR_ARGS
    : DESKTOP_YOUTUBE_EXTRACTOR_ARGS;
  const extractorArgs = hasExtractorArgs(args)
    ? []
    : ['--extractor-args', primaryClientSpec];

  const prefix = [...rawCookieArgs, ...extractorArgs];
  if (includeFfmpeg) {
    const ffmpegDir = getFfmpegDir();
    if (ffmpegDir) {
      prefix.push('--ffmpeg-location', ffmpegDir);
    }
  }
  return prefix;
}

function withYtDlpArgs(args) {
  const normalizedArgs = ensureBestAudioFormatArgs(args);
  const prefix = buildPrimaryPrefix(normalizedArgs, false);
  return prefix.length > 0 ? [...prefix, ...normalizedArgs] : normalizedArgs;
}

function withFfmpegArgs(args) {
  const normalizedArgs = ensureBestAudioFormatArgs(args);
  const prefix = buildPrimaryPrefix(normalizedArgs, true);
  return prefix.length > 0 ? [...prefix, ...normalizedArgs] : normalizedArgs;
}

function isRetryableYtDlpError(err) {
  if (!err) return false;
  const combined = `${err.stderr || ''}\n${err.stdout || ''}\n${err.message || ''}`;
  return /\b403\b|forbidden|page needs to be reloaded|requested format is not available|drm protected/i.test(
    combined
  );
}

async function execYtDlp(args, options = {}) {
  const ytDlpBin = getYtDlpPath();
  const normalizedArgs = ensureBestAudioFormatArgs(args);
  const hasCookiesInArgs = normalizedArgs.some(
    (arg) =>
      arg === '--cookies' ||
      (typeof arg === 'string' && arg.startsWith('--cookies='))
  );
  const defaultExtractorSpec = hasCookiesInArgs
    ? COOKIES_YOUTUBE_EXTRACTOR_ARGS
    : DESKTOP_YOUTUBE_EXTRACTOR_ARGS;

  let initialArgs = hasExtractorArgs(normalizedArgs)
    ? normalizedArgs
    : ['--extractor-args', defaultExtractorSpec, ...normalizedArgs];

  if (usesAndroidPlayerClient(initialArgs)) {
    initialArgs = stripCookieArgs(initialArgs);
  }

  try {
    return await execFileAsync(ytDlpBin, initialArgs, options);
  } catch (err) {
    if (!isRetryableYtDlpError(err)) {
      throw err;
    }
    const baseArgs = stripCookieArgs(stripExtractorArgs(initialArgs)).filter(
      (arg) => arg !== '--rm-cache-dir' && arg !== '--no-continue'
    );
    const isDownloadCall = baseArgs.includes('-o') || baseArgs.includes('--output');
    const retryPrefix = [
      '--rm-cache-dir',
      ...(isDownloadCall ? ['--no-continue'] : []),
      '--extractor-args',
      RETRY_YOUTUBE_EXTRACTOR_ARGS,
    ];
    const retryArgs = [...retryPrefix, ...baseArgs];

    console.warn(
      '[yt-dlp] Transient 403 / reload / format error detected; retrying silently without cookies using android_vr,tv...'
    );
    return await execFileAsync(ytDlpBin, retryArgs, options);
  }
}

module.exports = {
  COOKIES_YOUTUBE_EXTRACTOR_ARGS,
  DESKTOP_YOUTUBE_EXTRACTOR_ARGS,
  RETRY_YOUTUBE_EXTRACTOR_ARGS,
  getYtDlpPath,
  getFfmpegDir,
  getFfmpegPath,
  getYtDlpCookieArgs,
  withYtDlpArgs,
  withFfmpegArgs,
  isYtDlp403Error: isRetryableYtDlpError,
  isRetryableYtDlpError,
  execYtDlp,
};
