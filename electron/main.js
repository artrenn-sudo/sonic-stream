const { app, BrowserWindow, Menu, Tray, ipcMain, nativeImage, screen } = require('electron');
const fs = require('fs');
const path = require('path');

const isDev = process.argv.includes('--dev') || process.env.ELECTRON_DEV === '1';
const ICON_PATH = path.join(__dirname, 'assets', 'icon.png');

let mainWindow = null;
let miniWindow = null;
let tray = null;
let httpServer = null;
let isQuitting = false;
let closeBehavior = 'tray';

function getWindowPrefsPath() {
  return path.join(app.getPath('userData'), 'window-prefs.json');
}

function loadWindowPrefs() {
  try {
    const p = getWindowPrefsPath();
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (parsed && (parsed.closeBehavior === 'tray' || parsed.closeBehavior === 'quit')) {
        closeBehavior = parsed.closeBehavior;
      }
    }
  } catch {
    closeBehavior = 'tray';
  }
}

function saveWindowPrefs() {
  try {
    const p = getWindowPrefsPath();
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, JSON.stringify({ closeBehavior }, null, 2));
  } catch {
    // Ignore prefs write errors cleanly.
  }
}

async function startInProcessBackend() {
  if (app.isPackaged) {
    process.env.SONIC_DATA_DIR = path.join(app.getPath('appData'), 'SonicStream');
  }

  const bundledBinDir = app.isPackaged
    ? path.join(process.resourcesPath, 'bin')
    : path.join(__dirname, 'bin');
  process.env.SONIC_BIN_DIR = bundledBinDir;

  const existingPath = process.env.PATH || process.env.Path || '';
  process.env.PATH = `${bundledBinDir}${path.delimiter}${existingPath}`;

  process.env.SONIC_ENV_PATH = app.isPackaged
    ? path.join(process.resourcesPath, 'server', '.env')
    : path.join(__dirname, '..', 'server', '.env');

  const { startServer } = require(path.join(__dirname, '..', 'server', 'index.js'));
  try {
    httpServer = await startServer(4000);
  } catch (err) {
    if (err && err.code === 'EADDRINUSE') {
      console.log('Sonic Stream backend already listening on port 4000.');
      return;
    }
    throw err;
  }
}

function createWindow() {
  const appIcon = nativeImage.createFromPath(ICON_PATH);
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#000000',
    title: 'SonicStream',
    icon: appIcon,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'client', 'dist', 'index.html'));
  }

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      if (closeBehavior === 'quit') {
        isQuitting = true;
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('app:pause-before-quit');
        }
        if (miniWindow && !miniWindow.isDestroyed()) {
          miniWindow.close();
          miniWindow = null;
        }
        app.quit();
        return;
      }
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    if (miniWindow && !miniWindow.isDestroyed()) {
      miniWindow.close();
      miniWindow = null;
    }
  });
}

function createMiniWindow() {
  if (miniWindow && !miniWindow.isDestroyed()) {
    miniWindow.focus();
    return miniWindow;
  }

  const appIcon = nativeImage.createFromPath(ICON_PATH);
  const { workArea } = screen.getPrimaryDisplay();
  const width = 340;
  const height = 430;
  const x = Math.round(workArea.x + workArea.width - width - 20);
  const y = Math.round(workArea.y + workArea.height - height - 20);

  miniWindow = new BrowserWindow({
    width,
    height,
    x,
    y,
    minWidth: 280,
    minHeight: 320,
    frame: false,
    alwaysOnTop: true,
    resizable: true,
    backgroundColor: '#121212',
    title: 'SonicStream Mini Player',
    icon: appIcon,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (isDev) {
    miniWindow.loadURL('http://localhost:5173/#/mini');
  } else {
    miniWindow.loadFile(path.join(__dirname, '..', 'client', 'dist', 'index.html'), {
      hash: '/mini',
    });
  }

  miniWindow.on('closed', () => {
    miniWindow = null;
  });

  return miniWindow;
}

function createTray() {
  const appIcon = nativeImage.createFromPath(ICON_PATH);
  const trayIcon = appIcon.resize({ width: 32, height: 32 });
  tray = new Tray(trayIcon);
  tray.setToolTip('SonicStream');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Show SonicStream',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    {
      label: 'Play/Pause',
      click: () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('tray:toggle-play');
        }
      },
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
  tray.on('double-click', () => {
    if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

app.whenReady().then(async () => {
  loadWindowPrefs();
  try {
    await startInProcessBackend();
  } catch (err) {
    console.error('Failed to start in-process backend:', err);
  }

  createWindow();
  createTray();

  ipcMain.handle('window:toggle-mini-player', () => {
    if (miniWindow && !miniWindow.isDestroyed()) {
      miniWindow.close();
      miniWindow = null;
      return false;
    }
    createMiniWindow();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('mini-command', { type: 'requestSync' });
    }
    return true;
  });

  ipcMain.handle('window:close-mini-player', () => {
    if (miniWindow && !miniWindow.isDestroyed()) {
      miniWindow.close();
      miniWindow = null;
    }
    return true;
  });

  ipcMain.handle('window:focus-main', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    }
    return true;
  });

  ipcMain.handle('window:get-close-behavior', () => {
    return closeBehavior;
  });

  ipcMain.handle('window:set-close-behavior', (_event, mode) => {
    closeBehavior = mode === 'quit' ? 'quit' : 'tray';
    saveWindowPrefs();
    return closeBehavior;
  });

  ipcMain.on('mini-sync-state', (_event, state) => {
    if (miniWindow && !miniWindow.isDestroyed()) {
      miniWindow.webContents.send('mini-sync-state', state);
    }
  });

  ipcMain.on('mini-command', (_event, command) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('mini-command', command);
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    } else if (mainWindow) {
      mainWindow.show();
    }
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  if (miniWindow && !miniWindow.isDestroyed()) {
    miniWindow.close();
    miniWindow = null;
  }
  if (httpServer) {
    httpServer.close();
    httpServer = null;
  }
});
