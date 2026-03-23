const { app, BrowserWindow, ipcMain, desktopCapturer, dialog, shell, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const { execFile } = require('child_process');

let mainWindow;
let overlayWindow = null;
let webcamOverlayWindow = null;
let currentSessionId = null;
let currentSessionPath = null;

// ─── Sessions persistence ───────────────────────────────────────────
function getSessionsFile() {
  const dir = path.join(app.getPath('documents'), 'ScreenRecorder');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, 'sessions.json');
}

function loadSessions() {
  try {
    const f = getSessionsFile();
    if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch {}
  return [];
}

function saveSessions(sessions) {
  try { fs.writeFileSync(getSessionsFile(), JSON.stringify(sessions, null, 2)); } catch {}
}

// ─── Main window ─────────────────────────────────────────────────────
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 780,
    minWidth: 900,
    minHeight: 680,
    frame: false,
    transparent: false,
    backgroundColor: '#f5f5f7',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
    },
    titleBarStyle: 'hidden',
    trafficLightPosition: { x: 16, y: 16 },
  });
  mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
}

// ─── Control Overlay window ──────────────────────────────────────────
function createOverlay() {
  const { width } = screen.getPrimaryDisplay().workAreaSize;

  overlayWindow = new BrowserWindow({
    width: 200,
    height: 60,
    x: Math.round(width / 2) - 100,
    y: 20,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: true,
    resizable: false,
    hasShadow: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  // EXCLUDE from screen capture
  overlayWindow.setContentProtection(true);

  // Styled specifically to match your "first.jpeg" minimalist gray pill
  const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  html, body { background: transparent; overflow: hidden; -webkit-app-region: drag; user-select: none; }
  #bar {
    display: flex; align-items: center; justify-content: center; gap: 15px;
    background: #a3a3a3; border-radius: 8px; height: 42px; width: 180px;
    margin: 8px auto; font-family: -apple-system, sans-serif; box-shadow: 0 4px 10px rgba(0,0,0,0.3);
  }
  #timer { font-size: 18px; color: #111; font-weight: 600; font-variant-numeric: tabular-nums; width: 55px; }
  .btn {
    -webkit-app-region: no-drag; background: transparent; border: none; cursor: pointer;
    color: #111; display: flex; align-items: center; justify-content: center; outline: none; transition: transform 0.1s;
  }
  .btn:active { transform: scale(0.9); }
  .btn svg { fill: currentColor; }
</style>
</head>
<body>
<div id="bar">
  <span id="timer">00:00</span>
  <button class="btn" id="pauseBtn" title="Pause / Resume">
    <svg id="pauseIcon" width="16" height="16" viewBox="0 0 24 24"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>
  </button>
  <button class="btn" id="stopBtn" title="Stop">
    <svg width="18" height="18" viewBox="0 0 24 24"><path d="M6 6h12v12H6z"/></svg>
  </button>
</div>
<script>
  document.getElementById('pauseBtn').addEventListener('click', () => { window.electronAPI.overlayAction('pause'); });
  document.getElementById('stopBtn').addEventListener('click', () => { window.electronAPI.overlayAction('stop'); });
  window.electronAPI.onOverlayUpdate((data) => {
    document.getElementById('timer').textContent = data.time;
    const icon = document.getElementById('pauseIcon');
    if (data.paused) {
      icon.innerHTML = '<path d="M8 5v14l11-7z"/>'; // Play icon
    } else {
      icon.innerHTML = '<path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>'; // Pause icon
    }
  });
</script>
</body>
</html>`;

  overlayWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  overlayWindow.on('closed', () => { overlayWindow = null; });
}

function destroyOverlay() {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.close();
    overlayWindow = null;
  }
}

// ─── Live Webcam Floating Overlay ─────────────────────────────────────
function createWebcamOverlay() {
  if (webcamOverlayWindow) return;
  const { width } = screen.getPrimaryDisplay().workAreaSize;

  webcamOverlayWindow = new BrowserWindow({
    width: 320,
    height: 240,
    x: width - 340, // Top Right positioning
    y: 40,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: true,
    webPreferences: { 
      nodeIntegration: true, 
      contextIsolation: false 
    }
  });

  // EXCLUDE webcam preview from the recording
  webcamOverlayWindow.setContentProtection(true);

  // Load from a physical file to bypass Chromium security blocks on data URLs
  // Make sure webcam.html is in the same folder as index.html
  webcamOverlayWindow.loadFile(path.join(__dirname, '../renderer/webcam.html'));

  webcamOverlayWindow.on('closed', () => { webcamOverlayWindow = null; });
}

function destroyWebcamOverlay() {
  if (webcamOverlayWindow && !webcamOverlayWindow.isDestroyed()) {
    webcamOverlayWindow.close();
    webcamOverlayWindow = null;
  }
}


// ─── App lifecycle ────────────────────────────────────────────────────
app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });

// ─── IPC: sources & session ──────────────────────────────────────────
ipcMain.handle('get-sources', async () => {
  const sources = await desktopCapturer.getSources({
    types: ['window', 'screen'],
    thumbnailSize: { width: 320, height: 200 },
    fetchWindowIcons: true,
  });
  return sources.map(s => ({ id: s.id, name: s.name, thumbnail: s.thumbnail.toDataURL(), appIcon: s.appIcon ? s.appIcon.toDataURL() : null }));
});

ipcMain.handle('create-session', async (event, customName) => {
  const sessionId = uuidv4();
  currentSessionId = sessionId;
  const videosDir = path.join(app.getPath('documents'), 'ScreenRecorder', 'videos');
  if (!fs.existsSync(videosDir)) fs.mkdirSync(videosDir, { recursive: true });
  const folderName = customName ? `${customName}_${sessionId.slice(0, 8)}` : sessionId;
  currentSessionPath = path.join(videosDir, folderName);
  fs.mkdirSync(currentSessionPath, { recursive: true });
  return { sessionId, sessionPath: currentSessionPath, folderName };
});

ipcMain.handle('save-recording', async (event, { type, buffer }) => {
  if (!currentSessionPath) return { error: 'No active session' };
  const filename = type === 'screen' ? 'screen.webm' : 'webcam.webm';
  const filePath = path.join(currentSessionPath, filename);
  fs.writeFileSync(filePath, Buffer.from(buffer));
  return { success: true, filePath };
});

ipcMain.handle('open-folder', async (event, folderPath) => {
  const target = folderPath || currentSessionPath;
  if (target) shell.openPath(target);
});

ipcMain.handle('choose-save-location', async () => {
  const result = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory'], title: 'Choose Save Location' });
  return result.canceled ? null : result.filePaths[0];
});

ipcMain.handle('rename-session', async (event, { oldPath, newName }) => {
  if (!oldPath || !fs.existsSync(oldPath)) return { error: 'Path not found' };
  const parent = path.dirname(oldPath);
  const newPath = path.join(parent, newName);
  try {
    fs.renameSync(oldPath, newPath);
    currentSessionPath = newPath;
    return { success: true, newPath };
  } catch (e) { return { error: e.message }; }
});

ipcMain.handle('load-sessions', async () => loadSessions());
ipcMain.handle('persist-sessions', async (event, sessions) => { saveSessions(sessions); return { success: true }; });

// ─── IPC: ffmpeg merge ────────────────────────────────────────────────
ipcMain.handle('merge-recordings', async (event, { sessionPath }) => {
  return new Promise((resolve) => {
    const screenFile = path.join(sessionPath, 'screen.webm');
    const webcamFile = path.join(sessionPath, 'webcam.webm');
    const outFile = path.join(sessionPath, 'final.mp4');

    if (!fs.existsSync(screenFile)) {
      resolve({ error: 'screen.webm not found' });
      return;
    }

    const ffmpegPaths = ['ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg', '/opt/homebrew/bin/ffmpeg'];
    const hasWebcam = fs.existsSync(webcamFile);
    let args;

    if (hasWebcam) {
      // Top-Right placement (W-w-20:20)
      args = [
        '-i', screenFile, '-i', webcamFile,
        '-filter_complex', '[1:v]scale=320:-1[pip];[0:v][pip]overlay=W-w-20:20',
        '-c:v', 'libx264', '-preset', 'fast', '-crf', '23', '-movflags', '+faststart', '-y', outFile,
      ];
    } else {
      args = [
        '-i', screenFile,
        '-c:v', 'libx264', '-preset', 'fast', '-crf', '23', '-movflags', '+faststart', '-y', outFile,
      ];
    }

    let tried = 0;
    function tryNext() {
      if (tried >= ffmpegPaths.length) {
        resolve({ error: 'ffmpeg not found. Install ffmpeg to enable merging.' });
        return;
      }
      const bin = ffmpegPaths[tried++];
      execFile(bin, args, { timeout: 120000 }, (err) => {
        if (err && (err.code === 'ENOENT' || err.code === 127)) {
          tryNext();
        } else if (err) { resolve({ error: err.message });
        } else { resolve({ success: true, outFile }); }
      });
    }
    tryNext();
  });
});

// ─── IPC: window controls ─────────────────────────────────────────────
ipcMain.on('window-minimize', () => mainWindow.minimize());
ipcMain.on('window-maximize', () => { if (mainWindow.isMaximized()) mainWindow.unmaximize(); else mainWindow.maximize(); });
ipcMain.on('window-close', () => mainWindow.close());
ipcMain.on('window-restore', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
});

// ─── IPC: overlay controls ────────────────────────────────────────────
ipcMain.on('overlay-show', () => { if (!overlayWindow || overlayWindow.isDestroyed()) createOverlay(); else overlayWindow.show(); });
ipcMain.on('overlay-hide', () => destroyOverlay());
ipcMain.on('webcam-overlay-show', createWebcamOverlay);
ipcMain.on('webcam-overlay-hide', destroyWebcamOverlay);

ipcMain.on('overlay-update', (event, data) => {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('overlay-update-push', data);
  }
});

ipcMain.on('overlay-action', (event, action) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('overlay-action', action);
  }
});