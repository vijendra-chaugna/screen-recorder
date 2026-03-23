# CaptureKit
<img width="1375" height="972" alt="Screenshot 2026-03-24 002353" src="https://github.com/user-attachments/assets/239ce12e-3534-4471-a28e-00ac3dba3376" />

## Overview
CaptureKit is a desktop application built with Electron that allows users to view all available screens and windows, select a source, and record their screen. It also provides the ability to optionally record webcam video simultaneously. Each recording session is saved into a uniquely named folder based on a UUID inside a local `videos/` directory.

## Features
- **Screen & Window Selection:** Preview and choose specific displays or application windows to record.
- **Webcam Support:** Toggle a floating, picture-in-picture webcam preview that records alongside the screen. The webcam preview is designed to be invisible to the screen capture.
- **Audio Mixing:** Captures both system desktop audio and microphone inputs simultaneously using the Web Audio API.
- **Session Management:** Automatically saves screen and webcam recordings as separate WebM files in UUID-named directories. Users can view, open the folder, and rename recording sessions directly within the app.
- **MP4 Merging:** Merge separate screen and webcam WebM files into a single `final.mp4` file using FFmpeg, placing the webcam feed in the top-right corner.
- **Live Overlay:** Displays a live timer and controls (pause/resume/stop) in a floating window during recording.
- **Recording Countdown:** Includes a 3-2-1 visual countdown before recording starts.

## Tech Stack
- **Framework:** Electron  
- **Frontend:** HTML, CSS, Vanilla JavaScript  
- **Media Handling:** MediaRecorder API, Web Audio API, DesktopCapturer  
- **Video Processing:** FFmpeg  

## Prerequisites
Before running this application, ensure you have the following installed:

1. **Node.js** – Required to run the Electron application  
2. **FFmpeg** – Required for the "Merge MP4" functionality  
   - Ensure FFmpeg is installed and added to your system's PATH

## Installation & Setup
1. Clone the repository:
   ```bash
   git clone https://github.com/vijendra-chaugna/screen-recorder.git
   cd screen-recorder
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

## Running the Application
Start the application in development mode:

```bash
npm start
```

## Directory Structure
Recordings are saved in your system's Documents folder under:

Documents/ScreenRecorder/videos/

Each session generates a structure similar to:

videos/
  ├── 4a12ffac-b243-4fa3-8c9f-1123dfeaa342/
  │   ├── screen.webm
  │   ├── webcam.webm
  │   └── final.mp4

## Known Limitations & Edge Cases
- **Permissions:** If camera or microphone permissions are denied, the app disables the respective feature gracefully.
- **FFmpeg Dependency:** The merge feature requires FFmpeg. If not installed, an error notification is shown.
- **Unexpected Closures:** If the app closes during recording, files may be incomplete or corrupted despite cleanup attempts.
- **macOS Permissions:** Requires Screen Recording permissions in System Settings; otherwise, capture sources may not appear correctly.

