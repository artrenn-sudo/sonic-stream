const { app, BrowserWindow, Menu, Tray, ipcMain, nativeImage } = require('electron');
const path = require('path');

const isDev = process.argv.includes('--dev') || process.env.ELECTRON_DEV === '1';

// 16x16 solid #1DB954 PNG icon for system tray
const TRAY_ICON_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAIklEQVR42mNk+M9QzwAFjAwMDAwMeADGgFHjRs0bNW/kAgAj8QMR2bR6VQAAAABJRU5ErkJggg==';

let mainWindow = null;
let tray = null;
let httpServer = null;
let isQuitting = false;
let isMiniPlayer = false;
let previousBounds = null;

async function startInProcessBackend() {
  if (app.isPackaged) {
    process.env.SONIC_DATA_DIR = app.getPath('userData');
  }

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
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#000000',
    title: 'SonicStream',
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
      event.preventDefault();
      mainWindow.hide();
    }
  });
}

function createTray() {
  const icon = nativeImage.createFromDataURL(TRAY_ICON_DATA_URL);
  tray = new Tray(icon);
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
  try {
    await startInProcessBackend();
  } catch (err) {
    console.error('Failed to start in-process backend:', err);
  }

  createWindow();
  createTray();

  ipcMain.handle('window:toggle-mini-player', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    if (!isMiniPlayer) {
      previousBounds = mainWindow.getBounds();
      isMiniPlayer = true;
      mainWindow.setMinimumSize(360, 120);
      mainWindow.setAlwaysOnTop(true);
      mainWindow.setSize(400, 140);
    } else {
      isMiniPlayer = false;
      mainWindow.setAlwaysOnTop(false);
      mainWindow.setMinimumSize(1024, 680);
      if (previousBounds) {
        mainWindow.setBounds(previousBounds);
      } else {
        mainWindow.setSize(1280, 800);
      }
    }
    return isMiniPlayer;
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
  if (httpServer) {
    httpServer.close();
    httpServer = null;
  }
});
