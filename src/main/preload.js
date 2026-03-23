const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  getSources: () => ipcRenderer.invoke('get-sources'),

  createSession: (customName) => ipcRenderer.invoke('create-session', customName),
  saveRecording: (data) => ipcRenderer.invoke('save-recording', data),
  openFolder: (folderPath) => ipcRenderer.invoke('open-folder', folderPath),
  chooseSaveLocation: () => ipcRenderer.invoke('choose-save-location'),
  renameSession: (data) => ipcRenderer.invoke('rename-session', data),

  loadSessions: () => ipcRenderer.invoke('load-sessions'),
  persistSessions: (sessions) => ipcRenderer.invoke('persist-sessions', sessions),

  mergeRecordings: (data) => ipcRenderer.invoke('merge-recordings', data),

  windowMinimize: () => ipcRenderer.send('window-minimize'),
  windowMaximize: () => ipcRenderer.send('window-maximize'),
  windowClose: () => ipcRenderer.send('window-close'),
  windowRestore: () => ipcRenderer.send('window-restore'),

  overlayShow: () => ipcRenderer.send('overlay-show'),
  overlayHide: () => ipcRenderer.send('overlay-hide'),
  overlayUpdate: (data) => ipcRenderer.send('overlay-update', data),
  
  webcamOverlayShow: () => ipcRenderer.send('webcam-overlay-show'),
  webcamOverlayHide: () => ipcRenderer.send('webcam-overlay-hide'),

  onOverlayAction: (cb) => ipcRenderer.on('overlay-action', (_e, action) => cb(action)),
  overlayAction: (action) => ipcRenderer.send('overlay-action', action),
  
  onOverlayUpdate: (cb) => ipcRenderer.on('overlay-update-push', (_e, data) => cb(data)),
});