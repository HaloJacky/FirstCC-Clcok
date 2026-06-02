const { app, BrowserWindow, Tray, Menu, ipcMain, Notification, nativeImage } = require('electron');
const path = require('path');

let mainWindow = null;
let tray = null;
let isQuitting = false;

// --- Tray icon (dynamically generated) ---
function createTrayIcon(progress = 1) {
  const size = 22;
  const canvas = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2 - 2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const idx = (y * size + x) * 4;

      if (dist <= r + 1 && dist >= r - 2) {
        // Ring: tomato color
        canvas[idx] = 231;     // R
        canvas[idx + 1] = 76;  // G
        canvas[idx + 2] = 60;  // B
        canvas[idx + 3] = 255; // A
      } else if (dist < r - 2) {
        // Inside: filled based on progress
        const angle = Math.atan2(-dy, dx); // angle from top
        const normalizedAngle = angle < -Math.PI / 2 ? angle + 2 * Math.PI + Math.PI / 2 : angle + Math.PI / 2;
        const fillThreshold = (1 - progress) * 2 * Math.PI;

        if (normalizedAngle > fillThreshold) {
          canvas[idx] = 231;
          canvas[idx + 1] = 76;
          canvas[idx + 2] = 60;
          canvas[idx + 3] = 255;
        } else {
          canvas[idx] = 60;
          canvas[idx + 1] = 60;
          canvas[idx + 2] = 60;
          canvas[idx + 3] = 200;
        }
      } else {
        canvas[idx] = 0;
        canvas[idx + 1] = 0;
        canvas[idx + 2] = 0;
        canvas[idx + 3] = 0;
      }
    }
  }

  return nativeImage.createFromBuffer(canvas, {
    width: size,
    height: size,
    scaleFactor: 2.0
  });
}

// --- Create main window ---
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 420,
    height: 560,
    minWidth: 360,
    minHeight: 500,
    resizable: true,
    titleBarStyle: 'hiddenInset',
    vibrancy: 'under-window',
    visualEffectState: 'active',
    backgroundColor: '#00000000',
    transparent: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    icon: createTrayIcon(1),
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  mainWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// --- System tray ---
function createTray() {
  tray = new Tray(createTrayIcon(1));

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Show/Hide',
      click: () => {
        if (mainWindow) {
          mainWindow.isVisible() ? mainWindow.hide() : mainWindow.show();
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

  tray.setToolTip('Pomodoro Timer');
  tray.setContextMenu(contextMenu);

  tray.on('click', () => {
    if (mainWindow) {
      mainWindow.isVisible() ? mainWindow.hide() : mainWindow.show();
    }
  });
}

// --- IPC handlers ---
ipcMain.handle('show-notification', (_, { title, body }) => {
  if (Notification.isSupported()) {
    const n = new Notification({ title, body, silent: false });
    n.show();
  }
});

ipcMain.handle('set-always-on-top', (_, flag) => {
  if (mainWindow) {
    mainWindow.setAlwaysOnTop(flag);
  }
});

ipcMain.handle('set-tray-progress', (_, progress) => {
  if (tray) {
    tray.setImage(createTrayIcon(progress));
  }
});

ipcMain.handle('set-dock-badge', (_, text) => {
  if (app.dock) {
    app.dock.setBadge(text);
  }
});

// --- App lifecycle ---
app.whenReady().then(() => {
  createWindow();
  createTray();

  app.on('activate', () => {
    if (mainWindow) {
      mainWindow.show();
    } else {
      createWindow();
    }
  });
});

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('window-all-closed', () => {
  // Don't quit on macOS — keep tray active
});

// macOS: hide dock icon when all windows are closed (keep running in tray)
app.on('will-quit', () => {
  if (tray) {
    tray.destroy();
    tray = null;
  }
});
