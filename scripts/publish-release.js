const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const PKG_PATH = path.join(ROOT_DIR, 'package.json');
const NOTES_PATH = path.join(ROOT_DIR, 'RELEASE_NOTES.md');

function resolveGhCommand() {
  const defaultCheck = spawnSync('gh', ['--version'], {
    cwd: ROOT_DIR,
    encoding: 'utf8',
  });
  if (!defaultCheck.error && defaultCheck.status === 0) {
    return 'gh';
  }
  const winDefault = 'C:\\Program Files\\GitHub CLI\\gh.exe';
  if (process.platform === 'win32' && fs.existsSync(winDefault)) {
    return winDefault;
  }
  return '';
}

let GH_CMD = 'gh';

function runGh(args, options = {}) {
  return execFileSync(GH_CMD, args, {
    cwd: ROOT_DIR,
    encoding: 'utf8',
    stdio: options.stdio || ['ignore', 'pipe', 'pipe'],
  });
}

function checkGhAuth() {
  const resolved = resolveGhCommand();
  if (!resolved) {
    console.error(
      '[release] GitHub CLI (gh) is not installed or not on PATH.\n' +
        'Install it via: winget install --id GitHub.cli\n' +
        'Then authenticate via: gh auth login'
    );
    process.exit(1);
  }
  GH_CMD = resolved;

  const authRes = spawnSync(GH_CMD, ['auth', 'status'], {
    cwd: ROOT_DIR,
    encoding: 'utf8',
  });
  if (authRes.status !== 0) {
    console.error(
      '[release] GitHub CLI is not authenticated.\n' +
        'Run the following command to sign in, then re-run npm run release:win:\n\n' +
        '  gh auth login\n'
    );
    process.exit(1);
  }
}

function buildPrivateReleaseRepoReadme(version) {
  return `# SonicStream Releases

Private distribution repository for standalone SonicStream desktop installers (current version: \`v${version}\`).

All installers bundle \`yt-dlp\` and \`ffmpeg\` directly. No external tools or runtimes are required.

## Download

Open the **Releases** page of this repository and download the installer for your platform:

| Platform | Architecture | Installer File |
| :--- | :--- | :--- |
| Windows 10 / 11 | x64 | \`SonicStream Setup ${version}.exe\` |
| macOS (Apple Silicon M1/M2/M3/M4) | arm64 | \`SonicStream-${version}-arm64.dmg\` |
| macOS (Intel) | x64 | \`SonicStream-${version}-x64.dmg\` |

## Windows Installation

1. Download \`SonicStream Setup ${version}.exe\`.
2. Double-click the installer to run it.
3. When Windows Defender SmartScreen displays **Windows protected your PC**, click **More info** and then click **Run anyway**.
4. Wait for setup to complete; SonicStream will open automatically.

## macOS Installation

1. Download \`SonicStream-${version}-arm64.dmg\` (Apple Silicon) or \`SonicStream-${version}-x64.dmg\` (Intel).
2. Open the \`.dmg\` image and drag **SonicStream.app** into **Applications**.
3. Open **Terminal** and run this command once to clear the macOS Gatekeeper quarantine flag on unsigned internal builds:

\`\`\`bash
xattr -cr /Applications/SonicStream.app
\`\`\`

4. Open **SonicStream** from \`Applications\`.

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| \`Space\` | Play / Pause |
| \`ArrowLeft\` / \`ArrowRight\` | Seek \`-5s\` / \`+5s\` |
| \`ArrowUp\` / \`ArrowDown\` | Volume \`+5%\` / \`-5%\` |
| \`M\` | Mute / Unmute |
| \`Ctrl+K\` / \`Cmd+K\` | Focus Search |
`;
}

function ensurePrivateTargetRepo(version) {
  const raw = runGh(['repo', 'view', '--json', 'isPrivate,nameWithOwner,owner']);
  const info = JSON.parse(raw);

  if (info.isPrivate) {
    console.log(`[release] Current repository (${info.nameWithOwner}) is private. Using it directly.`);
    return info.nameWithOwner;
  }

  const ownerLogin = info.owner?.login || String(info.nameWithOwner).split('/')[0];
  const privateRepo = `${ownerLogin}/sonic-stream-releases`;
  console.log(
    `[release] Source repository (${info.nameWithOwner}) is public. Routing internal installer build to private repository: ${privateRepo}`
  );

  const checkPrivate = spawnSync('gh', ['repo', 'view', privateRepo, '--json', 'isPrivate'], {
    cwd: ROOT_DIR,
    encoding: 'utf8',
  });

  if (checkPrivate.status !== 0) {
    console.log(`[release] Creating private repository ${privateRepo}...`);
    runGh(
      [
        'repo',
        'create',
        privateRepo,
        '--private',
        '--description',
        'Private desktop distribution builds for SonicStream',
      ],
      { stdio: 'inherit' }
    );
  } else {
    const privInfo = JSON.parse(checkPrivate.stdout);
    if (!privInfo.isPrivate) {
      console.error(
        `[release] SAFETY ABORT: ${privateRepo} exists but is NOT private. Refusing to upload internal build with bundled .env.`
      );
      process.exit(1);
    }
  }

  // Ensure user-facing README.md exists on the private releases repo
  const readmeContent = buildPrivateReleaseRepoReadme(version);
  const encodedContent = Buffer.from(readmeContent, 'utf8').toString('base64');
  const existingReadme = spawnSync(
    'gh',
    ['api', `repos/${privateRepo}/contents/README.md`, '--jq', '.sha'],
    { cwd: ROOT_DIR, encoding: 'utf8' }
  );

  const apiArgs = [
    'api',
    '--method',
    'PUT',
    `repos/${privateRepo}/contents/README.md`,
    '-f',
    'message=docs: update user installation guide',
    '-f',
    `content=${encodedContent}`,
  ];
  const existingSha = (existingReadme.stdout || '').trim();
  if (existingReadme.status === 0 && existingSha) {
    apiArgs.push('-f', `sha=${existingSha}`);
  }
  spawnSync('gh', apiArgs, { cwd: ROOT_DIR, encoding: 'utf8' });

  return privateRepo;
}

function ensureWindowsInstaller(version) {
  const exePath = path.join(ROOT_DIR, 'release', `SonicStream Setup ${version}.exe`);
  if (fs.existsSync(exePath) && fs.statSync(exePath).size > 0) {
    return exePath;
  }

  console.log(`[release] Installer not found at ${exePath}. Running npm run desktop:build...`);
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;

  const buildRes = spawnSync(npmCmd, ['run', 'desktop:build'], {
    cwd: ROOT_DIR,
    env,
    stdio: 'inherit',
  });
  if (buildRes.status !== 0 || !fs.existsSync(exePath)) {
    console.error('[release] Failed to build Windows installer.');
    process.exit(1);
  }
  return exePath;
}

function publishRelease() {
  const pkg = JSON.parse(fs.readFileSync(PKG_PATH, 'utf8'));
  const version = pkg.version || '1.0.0';
  const rawArgTag = process.argv[2] ? process.argv[2].trim() : '';
  const tag = rawArgTag || `v${version}`;

  checkGhAuth();
  const targetRepo = ensurePrivateTargetRepo(version);
  const exePath = ensureWindowsInstaller(version);

  const hasNotes = fs.existsSync(NOTES_PATH);
  const existingRel = spawnSync(
    'gh',
    ['release', 'view', tag, '--repo', targetRepo, '--json', 'url'],
    { cwd: ROOT_DIR, encoding: 'utf8' }
  );

  if (existingRel.status === 0) {
    console.log(`[release] Updating existing release ${tag} in ${targetRepo}...`);
    runGh(['release', 'upload', tag, exePath, '--clobber', '--repo', targetRepo], {
      stdio: 'inherit',
    });
    if (hasNotes) {
      runGh(
        [
          'release',
          'edit',
          tag,
          '--repo',
          targetRepo,
          '--title',
          `SonicStream ${tag}`,
          '--notes-file',
          NOTES_PATH,
        ],
        { stdio: 'inherit' }
      );
    }
  } else {
    console.log(`[release] Creating new release ${tag} in ${targetRepo}...`);
    const createArgs = [
      'release',
      'create',
      tag,
      exePath,
      '--repo',
      targetRepo,
      '--title',
      `SonicStream ${tag}`,
    ];
    if (hasNotes) {
      createArgs.push('--notes-file', NOTES_PATH);
    } else {
      createArgs.push('--notes', `SonicStream ${tag} Windows x64 installer.`);
    }
    runGh(createArgs, { stdio: 'inherit' });
  }

  const finalView = JSON.parse(
    runGh(['release', 'view', tag, '--repo', targetRepo, '--json', 'url'])
  );
  console.log(`\n[release] Published successfully: ${finalView.url}`);
}

publishRelease();
