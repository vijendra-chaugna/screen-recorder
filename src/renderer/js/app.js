'use strict';

const state = {
  source: null,
  webcamOn: false,
  webcamStream: null,
  screenStream: null,
  micStream: null,
  audioCtx: null,
  screenRec: null,
  webcamRec: null,
  screenChunks: [],
  webcamChunks: [],
  recording: false,
  paused: false,
  secs: 0,
  timerInt: null,
  session: null,
  sessions: [],
};

const $ = id => document.getElementById(id);

document.addEventListener('DOMContentLoaded', async () => {
  setupNav();
  await loadSources();
  setupWebcam();
  setupStartBtn();
  setupBarControls();
  setupModals();
  setupRefresh();
  await restoreSessions();
  setupOverlayActions();
});

function setupNav() {
  document.querySelectorAll('.nav-item').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
      btn.classList.add('active');
      $(`view-${btn.dataset.view}`)?.classList.add('active');
      if (btn.dataset.view === 'sessions') renderSessions();
    });
  });
}

async function loadSources() {
  const grid = $('sourcesGrid');
  grid.innerHTML = `<div class="src-loading"><div class="spin"></div><span>Scanning sources…</span></div>`;
  try {
    const sources = await window.electronAPI.getSources();
    grid.innerHTML = '';
    if (!sources?.length) {
      grid.innerHTML = `<div class="src-loading"><span>No sources found</span></div>`;
      return;
    }
    sources.forEach(src => {
      const isScreen = src.id.startsWith('screen:');
      const card = document.createElement('div');
      card.className = 'src-card';
      card.innerHTML = `
        <img class="src-thumb" src="${src.thumbnail}" alt="${src.name}"/>
        <div class="src-info">
          ${src.appIcon
            ? `<img class="src-ico" src="${src.appIcon}" onerror="this.style.display='none'">`
            : `<div class="src-ico-fb"><svg width="9" height="9" viewBox="0 0 24 24" fill="none"><rect x="2" y="4" width="20" height="14" rx="2" stroke="currentColor" stroke-width="2"/></svg></div>`}
          <span class="src-name" title="${src.name}">${src.name}</span>
        </div>
        <div class="src-badge">${isScreen ? 'Screen' : 'Window'}</div>
        <div class="src-check">
          <svg width="9" height="9" viewBox="0 0 12 12" fill="none"><path d="M2 6l3 3 5-5" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </div>`;
      card.addEventListener('click', () => {
        document.querySelectorAll('.src-card').forEach(c => c.classList.remove('sel'));
        card.classList.add('sel');
        state.source = src;
        $('startBtn').disabled = false;
        $('startHint').textContent = `Ready: ${src.name}`;
        setStatus('ready');
      });
      grid.appendChild(card);
    });
  } catch (e) {
    grid.innerHTML = `<div class="src-loading"><span>Error loading sources: ${e.message}</span></div>`;
  }
}

function setupWebcam() {
  $('webcamEnabled').addEventListener('change', async (e) => {
    state.webcamOn = e.target.checked;
    if (state.webcamOn) {
      try {
        state.webcamStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        const vid = $('camVideo');
        vid.srcObject = state.webcamStream;
        vid.classList.add('on');
        $('camOff').style.display = 'none';
        $('webcamFileRow').querySelector('.fp-dim').classList.remove('fp-dim');
        $('webcamFileRow').style.opacity = '1';
      } catch (err) {
        e.target.checked = false;
        state.webcamOn = false;
        alert('Camera permission denied.');
      }
    } else {
      stopWebcam();
    }
  });
}

function stopWebcam() {
  state.webcamStream?.getTracks().forEach(t => t.stop());
  state.webcamStream = null;
  const vid = $('camVideo');
  vid.srcObject = null;
  vid.classList.remove('on');
  $('camOff').style.display = '';
  $('webcamFileRow').style.opacity = '0.35';
}

function setupStartBtn() { $('startBtn').addEventListener('click', initiateRecording); }

// THE NEW COUNTDOWN LOGIC
async function initiateRecording() {
  if (!state.source) return;
  
  $('startBtn').disabled = true;
  
  const overlay = $('countdownOverlay');
  const text = $('countdownText');
  
  overlay.classList.add('active');
  
  for (let i = 3; i > 0; i--) {
    text.textContent = i;
    text.classList.remove('pop');
    void text.offsetWidth;
    text.classList.add('pop');
    await new Promise(r => setTimeout(r, 1000));
  }
  
  overlay.classList.remove('active');
  await new Promise(r => setTimeout(r, 200));
  await startRecording();
}

async function startRecording() {
  if (!state.source) return;
  const name = $('sessionNameInput').value.trim() || null;
  state.session = await window.electronAPI.createSession(name);

  const sysAudio = $('systemAudioEnabled').checked;
  const micAudio = $('micEnabled').checked;

  const screenConstraints = {
    video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: state.source.id } },
    audio: sysAudio ? { mandatory: { chromeMediaSource: 'desktop' } } : false
  };

  try {
    state.screenStream = await navigator.mediaDevices.getUserMedia(screenConstraints);
  } catch (e) {
    alert('Screen capture failed: ' + e.message); return;
  }

  // Audio Context Mixer
  if (sysAudio || micAudio) {
    state.audioCtx = new AudioContext();
    const dest = state.audioCtx.createMediaStreamDestination();

    if (sysAudio && state.screenStream.getAudioTracks().length > 0) {
      const sysSource = state.audioCtx.createMediaStreamSource(new MediaStream([state.screenStream.getAudioTracks()[0]]));
      sysSource.connect(dest);
    }
    
    if (micAudio) {
      try {
        state.micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const micSource = state.audioCtx.createMediaStreamSource(state.micStream);
        micSource.connect(dest);
      } catch (e) { console.warn("Mic error", e); }
    }

    state.screenStream.getAudioTracks().forEach(t => state.screenStream.removeTrack(t));
    dest.stream.getAudioTracks().forEach(t => state.screenStream.addTrack(t));
  }

  const bitrate = parseInt($('bitrateSelect').value || '5000000');

  state.screenChunks = [];
  state.screenRec = new MediaRecorder(state.screenStream, { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: bitrate });
  state.screenRec.ondataavailable = e => { if (e.data.size > 0) state.screenChunks.push(e.data); };
  state.screenRec.start(1000);

  if (state.webcamOn && state.webcamStream) {
    state.webcamChunks = [];
    state.webcamRec = new MediaRecorder(state.webcamStream, { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: Math.floor(bitrate / 2) });
    state.webcamRec.ondataavailable = e => { if (e.data.size > 0) state.webcamChunks.push(e.data); };
    state.webcamRec.start(1000);
    
    window.electronAPI.webcamOverlayShow();
  }

  state.recording = true; state.paused = false;

  window.electronAPI.overlayShow();
  window.electronAPI.overlayUpdate({ time: '00:00', paused: false });

  $('startBtn').disabled = true; $('startBtn').style.opacity = '.4';
  $('pauseBtn').disabled = false; $('stopBtn').disabled = false;
  setBarState('recording'); startTimer(); setStatus('rec');
  
  window.electronAPI.windowMinimize(); 
}

async function stopRecording() {
  if (!state.recording) return;
  state.recording = false; state.paused = false;
  stopTimer();

  if (state.screenRec?.state === 'paused') state.screenRec.resume();
  if (state.webcamRec?.state === 'paused') state.webcamRec.resume();

  await Promise.all([
    waitForStop(state.screenRec),
    state.webcamRec ? waitForStop(state.webcamRec) : Promise.resolve(),
  ]);

  const screenBlob = new Blob(state.screenChunks, { type: 'video/webm' });
  const screenBuf = await blobToBytes(screenBlob);
  await window.electronAPI.saveRecording({ type: 'screen', buffer: Array.from(new Uint8Array(screenBuf)) });

  if (state.webcamChunks.length > 0) {
    const wcBlob = new Blob(state.webcamChunks, { type: 'video/webm' });
    const wcBuf = await blobToBytes(wcBlob);
    await window.electronAPI.saveRecording({ type: 'webcam', buffer: Array.from(new Uint8Array(wcBuf)) });
  }

  state.screenStream?.getTracks().forEach(t => t.stop());
  state.micStream?.getTracks().forEach(t => t.stop());
  state.audioCtx?.close();
  
  state.screenStream = null; state.micStream = null; state.audioCtx = null;
  state.screenRec = null; state.webcamRec = null;

  $('startBtn').disabled = false; $('startBtn').style.opacity = '';
  $('pauseBtn').disabled = true; $('stopBtn').disabled = true;
  setBarState('idle'); resetTimer(); setStatus('idle');

  window.electronAPI.overlayHide();
  window.electronAPI.webcamOverlayHide();

  window.electronAPI.windowRestore();

  state.sessions.unshift({
    id: state.session.sessionId,
    name: state.session.folderName,
    path: state.session.sessionPath,
    date: new Date().toISOString(),
    hasWebcam: state.webcamChunks.length > 0,
    duration: state.secs,
  });

  await flushSessions();
  showCompleteModal();
}

function togglePause() {
  if (!state.recording) return;
  if (!state.paused) {
    state.screenRec?.pause(); state.webcamRec?.pause();
    state.paused = true; clearInterval(state.timerInt);
    setBarState('paused');
    window.electronAPI.overlayUpdate({ time: fmt(state.secs), paused: true });
    $('pauseIcon').innerHTML = `<polygon points="5,3 19,12 5,21" fill="currentColor"/>`;
  } else {
    state.screenRec?.resume(); state.webcamRec?.resume();
    state.paused = false; startTimerContinue();
    setBarState('recording');
    window.electronAPI.overlayUpdate({ time: fmt(state.secs), paused: false });
    $('pauseIcon').innerHTML = `<rect x="6" y="5" width="4" height="14" rx="1.5" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1.5" fill="currentColor"/>`;
  }
}

function setupBarControls() { $('pauseBtn').addEventListener('click', togglePause); $('stopBtn').addEventListener('click', stopRecording); }

function setBarState(state_) {
  const pill = $('recPill'), timer = $('barTimer');
  const labels = { idle: 'Idle', ready: 'Ready', recording: 'REC', paused: 'Paused' };
  pill.dataset.state = state_; $('recPillLabel').textContent = labels[state_] || state_;
  if (state_ === 'recording') timer.classList.add('rec'); else timer.classList.remove('rec');
}

function startTimer() { state.secs = 0; $('barTimer').textContent = fmt(0); startTimerContinue(); }
function startTimerContinue() {
  state.timerInt = setInterval(() => {
    state.secs++;
    const time = fmt(state.secs);
    $('barTimer').textContent = time;
    window.electronAPI.overlayUpdate({ time, paused: false });
  }, 1000);
}
function stopTimer() { clearInterval(state.timerInt); }
function resetTimer() { state.secs = 0; $('barTimer').textContent = '00:00'; }

function fmt(s) { const m = Math.floor(s / 60), sec = s % 60; return `${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`; }
function fmtFull(s) { const h = Math.floor(s/3600), m = Math.floor((s%3600)/60), sec = s%60; return [h,m,sec].map(v=>String(v).padStart(2,'0')).join(':'); }

function setStatus(s) {
  const dot = $('sDot'), lbl = $('sLabel');
  dot.className = 's-dot';
  if (s === 'rec') { dot.classList.add('rec'); lbl.textContent = 'Recording'; }
  else if (s === 'ready') { dot.classList.add('ready'); lbl.textContent = 'Ready'; }
  else { lbl.textContent = 'Idle'; }
}

function setupModals() {
  $('modalCloseBtn').addEventListener('click', () => closeModal('completeModal'));
  $('modalOpenBtn').addEventListener('click', () => { window.electronAPI.openFolder(state.session?.sessionPath); closeModal('completeModal'); });
  $('modalMergeBtn').addEventListener('click', async () => {
    $('modalMergeBtn').textContent = '⏳ Merging…'; $('modalMergeBtn').disabled = true;
    await mergeToMp4(state.session?.sessionPath);
    $('modalMergeBtn').textContent = '🎞️ Merge MP4'; $('modalMergeBtn').disabled = false;
  });
  $('modalRenameBtn').addEventListener('click', () => { closeModal('completeModal'); openRenameModal(0, true); });
  $('renameCancelBtn').addEventListener('click', () => closeModal('renameModal'));
  $('renameConfirmBtn').addEventListener('click', confirmRename);
  $('renameInput').addEventListener('keydown', e => { if (e.key === 'Enter') confirmRename(); });
  ['completeModal','renameModal'].forEach(id => { $(id).addEventListener('click', e => { if (e.target === $(id)) closeModal(id); }); });
}

function showCompleteModal() {
  const s = state.session;
  const files = [{ icon: '🎬', name: 'screen.webm' }];
  if (state.webcamChunks.length > 0) files.push({ icon: '📷', name: 'webcam.webm' });

  $('modalInfo').textContent = `Saved ${files.length === 2 ? 'screen + webcam' : 'screen recording'}${s.folderName ? ` — "${s.folderName}"` : ''}.`;
  $('modalPath').textContent = s.sessionPath || '';
  $('modalFiles').innerHTML = files.map(f => `<div class="modal-file"><span>${f.icon}</span><span>${f.name}</span></div>`).join('');
  openModal('completeModal');
}

let renameTarget = null;
function openRenameModal(idx, isCurrentSession = false) {
  if (isCurrentSession) { renameTarget = { isSession: true }; $('renameInput').value = state.session?.folderName || ''; }
  else { renameTarget = { idx }; $('renameInput').value = state.sessions[idx]?.name || ''; }
  openModal('renameModal'); setTimeout(() => $('renameInput').focus(), 80);
}

async function confirmRename() {
  const newName = $('renameInput').value.trim();
  if (!newName) { closeModal('renameModal'); return; }

  if (renameTarget?.isSession) {
    const res = await window.electronAPI.renameSession({ oldPath: state.session.sessionPath, newName });
    if (res.success) {
      state.session.sessionPath = res.newPath; state.session.folderName = newName;
      if (state.sessions[0]) { state.sessions[0].path = res.newPath; state.sessions[0].name = newName; }
    }
  } else if (renameTarget?.idx !== undefined) {
    const sess = state.sessions[renameTarget.idx];
    const res = await window.electronAPI.renameSession({ oldPath: sess.path, newName });
    if (res.success) { sess.path = res.newPath; sess.name = newName; }
    renderSessions(); await flushSessions();
  }
  closeModal('renameModal');
}

function openModal(id) { $(id).classList.add('on'); }
function closeModal(id) { $(id).classList.remove('on'); }

function renderSessions() {
  const el = $('sessionsList');
  if (!state.sessions.length) {
    el.innerHTML = `<div class="empty-state"><p>No sessions yet — start recording!</p></div>`; return;
  }
  el.innerHTML = state.sessions.map((s, i) => `
    <div class="sess-item">
      <div class="sess-ico"><svg width="16" height="16" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="3.5" fill="currentColor"/></svg></div>
      <div class="sess-info">
        <div class="sess-name">${s.name || s.id.slice(0,13) + '…'}</div>
        <div class="sess-meta">${fmtDate(s.date)} · ${fmtFull(s.duration)} · ${s.hasWebcam ? 'Screen + Webcam' : 'Screen only'}</div>
      </div>
      <div class="sess-acts">
        <button class="icon-btn" title="Open folder" onclick="openSessFolder(${i})">📁</button>
        <button class="icon-btn" title="Merge to MP4" onclick="mergeSess(${i})">🎞️</button>
        <button class="icon-btn" title="Rename" onclick="renameSess(${i})">✏️</button>
      </div>
    </div>`).join('');
}

window.openSessFolder = i => window.electronAPI.openFolder(state.sessions[i].path);
window.renameSess = i => openRenameModal(i, false);
window.mergeSess = i => mergeToMp4(state.sessions[i].path);

function setupRefresh() {
  $('refreshSources')?.addEventListener('click', loadSources);
  $('refreshSessions')?.addEventListener('click', renderSessions);
  $('changeSaveLocation')?.addEventListener('click', async () => {
    const p = await window.electronAPI.chooseSaveLocation();
    if (p) $('savePathDisplay').textContent = p;
  });
}

function waitForStop(rec) {
  return new Promise(res => {
    if (!rec || rec.state === 'inactive') { res(); return; }
    rec.onstop = res; rec.stop();
  });
}

function blobToBytes(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result); r.onerror = rej;
    r.readAsArrayBuffer(blob);
  });
}

function fmtDate(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) + ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

window.addEventListener('beforeunload', () => {
  if (state.recording) {
    state.screenRec?.stop(); state.webcamRec?.stop();
    state.screenStream?.getTracks().forEach(t => t.stop());
    state.webcamStream?.getTracks().forEach(t => t.stop());
    state.micStream?.getTracks().forEach(t => t.stop());
    state.audioCtx?.close();
  }
});

function setupOverlayActions() {
  window.electronAPI.onOverlayAction((action) => {
    if (action === 'pause') togglePause();
    if (action === 'stop') stopRecording();
  });
}

async function restoreSessions() {
  try { const saved = await window.electronAPI.loadSessions(); if (Array.isArray(saved) && saved.length) state.sessions = saved; } catch {}
}
async function flushSessions() { try { await window.electronAPI.persistSessions(state.sessions); } catch {} }

async function mergeToMp4(sessionPath) {
  try {
    const result = await window.electronAPI.mergeRecordings({ sessionPath });
    if (result.success) showToast('final.mp4 saved!'); else showToast(result.error || 'Merge failed', true);
  } catch (e) { showToast('Merge error: ' + e.message, true); }
}

function showToast(msg, isError = false) {
  let t = document.getElementById('appToast');
  if (!t) {
    t = document.createElement('div'); t.id = 'appToast';
    t.style.cssText = `position:fixed; bottom:24px; left:50%; transform:translateX(-50%); background:rgba(30,30,30,0.95); color:#fff; font-size:13px; padding:10px 20px; border-radius:20px; z-index:9999; box-shadow:0 4px 16px rgba(0,0,0,0.3); pointer-events:none; transition:opacity 0.3s;`;
    document.body.appendChild(t);
  }
  t.textContent = msg; t.style.background = isError ? 'rgba(200,50,50,0.95)' : 'rgba(30,30,30,0.95)'; t.style.opacity = '1';
  clearTimeout(t._timer); t._timer = setTimeout(() => { t.style.opacity = '0'; }, 3000);
}