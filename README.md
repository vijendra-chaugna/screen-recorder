# CaptureKit — Screen & Webcam Recorder

A beautiful, feature-rich desktop screen and webcam recorder built with Electron.

![CaptureKit](https://img.shields.io/badge/Electron-28-blue) ![TypeScript](https://img.shields.io/badge/JS-ES2022-yellow) ![License](https://img.shields.io/badge/license-MIT-green)

---

## Features

- 🖥️ **Screen & Window Recording** — List and preview all available screens and application windows
- 📷 **Webcam Recording** — Toggle webcam recording on/off with live preview
- ⏱️ **Live Timer** — See recording duration in real time
- 📁 **Session Management** — Each session saved to `Documents/ScreenRecorder/videos/<uuid>/`
- ✏️ **Rename Sessions** — Rename any session before or after recording
- 🗂️ **Sessions History** — View and manage all your recorded sessions
- 🎛️ **Export Settings** — Configure video bitrate (2.5 → 15 Mbps)
- 📂 **Open Folder** — One-click to reveal recordings in Finder / Explorer
- 🎨 **Beautiful UI** — Dark futuristic design with smooth animations

---

## Recordings Location

All recordings are saved to:
```
~/Documents/ScreenRecorder/videos/<session-folder>/
├── screen.webm       ← Always present
└── webcam.webm       ← Only if webcam was enabled
```

---

## Setup & Installation

### Prerequisites
- **Node.js** v18+ — [nodejs.org](https://nodejs.org)
- **npm** v9+

### Steps

```bash
# 1. Clone or extract the project
cd screen-recorder

# 2. Install dependencies
npm install

# 3. Start the app
npm start
```

That's it! The app will launch immediately.

---

## How to Use

1. **Select a Source** — Click any screen or window thumbnail in the grid
2. **Toggle Webcam** (optional) — Enable with the toggle switch; grant camera permission when prompted
3. **Name Your Session** (optional) — Type a name in the Session Name field
4. **Click "Start Recording"** — The timer begins immediately
5. **Click "Stop Recording"** — Files are saved and a completion dialog appears
6. **Open Folder** — Click the button to reveal the session folder in Finder/Explorer

---

## Project Structure

```
screen-recorder/
├── package.json
├── src/
│   ├── main/
│   │   ├── main.js          ← Electron main process
│   │   └── preload.js       ← Secure IPC bridge
│   └── renderer/
│       ├── index.html       ← App UI
│       ├── css/
│       │   └── style.css    ← All styles
│       └── js/
│           └── app.js       ← All renderer logic
└── README.md
```

---

## Suggested Stack

- **Electron** v28
- **Vanilla JS** (ES2022) — easily upgradeable to TypeScript
- **HTML5 MediaRecorder API** for recording
- **WebM/VP9** as output format

---

## Known Limitations & Edge Cases

### Permission Issues
- **macOS**: Requires Screen Recording permission in System Preferences → Privacy & Security → Screen Recording. On first run, you may need to restart the app after granting permission.
- **Camera denied**: If camera permission is denied, webcam recording is automatically disabled and an alert is shown.

### File Size
- Large recordings (bitrate × duration) can produce big `.webm` files. For very long sessions, the `ondataavailable` interval of 1 second helps by chunking data — but the full Blob is still assembled in memory before saving. For recordings longer than 30 minutes at high bitrate, consider 2.5 Mbps setting.

### App Close Mid-Recording
- A `beforeunload` listener attempts to stop all recorders gracefully, but files may be incomplete if the process is force-killed. Always use the Stop button for clean recordings.

### Audio
- System audio capture on **Windows** works natively via `chromeMediaSource: 'desktop'`.
- On **macOS**, system audio capture requires a virtual audio driver (e.g., BlackHole, Loopback). Microphone audio works on all platforms.
- Current build records video only (no mic/system audio mixed in) — this is a deliberate choice to keep files clean and separable.

### Webcam Recorder Fallback
- If VP9 codec is unavailable (rare), MediaRecorder falls back to the browser's default codec. The output file is still valid `.webm`.

### File Merge (Future)
- Creating a merged `final.mp4` from `screen.webm` + `webcam.webm` using ffmpeg is planned but not implemented. You can merge manually:
  ```bash
  ffmpeg -i screen.webm -i webcam.webm -filter_complex "[1:v]scale=320:-1[wc];[0:v][wc]overlay=W-w-10:H-h-10" output.mp4
  ```

---

## Recommended: Screen Recording Demo

We recommend recording a quick demo of the app using the app itself! Steps:
1. Launch CaptureKit
2. Select "Entire Screen" as source
3. Start recording and demonstrate the features
4. Stop and save — you'll have a `screen.webm` demo ready

---

## License

MIT — free to use, modify, and distribute.
