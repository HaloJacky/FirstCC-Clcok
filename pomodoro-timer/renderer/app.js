/* ============================================
   Pomodoro Timer — Core Logic
   ============================================ */

// --- Configuration ---
const MODES = {
  work: { label: '工作', duration: 25 * 60, color: '#e74c3c' },
  shortBreak: { label: '短休', duration: 5 * 60, color: '#2ecc71' },
  longBreak: { label: '长休', duration: 15 * 60, color: '#3498db' },
};

const LONG_BREAK_INTERVAL = 4; // Every 4 work sessions → long break

// --- DOM refs ---
const timerTimeEl = document.getElementById('timerTime');
const timerLabelEl = document.getElementById('timerLabel');
const ringProgressEl = document.getElementById('ringProgress');
const playBtn = document.getElementById('playBtn');
const resetBtn = document.getElementById('resetBtn');
const skipBtn = document.getElementById('skipBtn');
const pinBtn = document.getElementById('pinBtn');
const modeTabs = document.querySelectorAll('.mode-tab');
const sessionDots = document.querySelectorAll('.session-dot');
const playIcon = playBtn.querySelector('.play-icon');
const pauseIcon = playBtn.querySelector('.pause-icon');

// --- Ring geometry ---
const RING_RADIUS = 88;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS; // ≈ 552.92
ringProgressEl.style.strokeDasharray = RING_CIRCUMFERENCE;
ringProgressEl.style.strokeDashoffset = '0';

// --- State ---
let state = {
  mode: 'work',
  timeLeft: MODES.work.duration,
  totalTime: MODES.work.duration,
  isRunning: false,
  completedSessions: 0,
  intervalId: null,
  isPinned: false,
};

// --- Audio ---
let audioCtx = null;

function getAudioContext() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  return audioCtx;
}

function playBeep(frequency, duration, type = 'sine', volume = 0.15) {
  try {
    const ctx = getAudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(frequency, ctx.currentTime);
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + duration);
  } catch (_) {
    // Silently fail if audio not available
  }
}

function playStartSound() {
  playBeep(800, 0.1, 'sine', 0.08);
  setTimeout(() => playBeep(1000, 0.1, 'sine', 0.08), 80);
}

function playEndSound() {
  const notes = [523, 659, 784, 1047]; // C5 E5 G5 C6
  notes.forEach((freq, i) => {
    setTimeout(() => playBeep(freq, 0.3, 'triangle', 0.12), i * 150);
  });
}

function playClickSound() {
  playBeep(600, 0.05, 'sine', 0.05);
}

// --- Notification ---
function notify(title, body) {
  // Electron notification
  if (window.pomodoroAPI) {
    window.pomodoroAPI.showNotification(title, body);
  }
  // In-app toast fallback
  showToast(body || title);
}

function showToast(message) {
  // Remove existing toast
  const existing = document.querySelector('.toast');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  document.body.appendChild(toast);

  requestAnimationFrame(() => {
    toast.classList.add('show');
  });

  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.remove(), 400);
  }, 2500);
}

// --- Update UI ---
function updateTimerDisplay() {
  const mins = Math.floor(state.timeLeft / 60);
  const secs = state.timeLeft % 60;
  timerTimeEl.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function updateRing() {
  const progress = 1 - state.timeLeft / state.totalTime;
  const offset = RING_CIRCUMFERENCE * progress;
  ringProgressEl.style.strokeDashoffset = offset;

  // Update mode class for color
  ringProgressEl.classList.remove('mode-shortBreak', 'mode-longBreak', 'paused');
  if (state.mode === 'shortBreak') ringProgressEl.classList.add('mode-shortBreak');
  if (state.mode === 'longBreak') ringProgressEl.classList.add('mode-longBreak');
  if (!state.isRunning && state.timeLeft < state.totalTime) ringProgressEl.classList.add('paused');

  // Update tray
  if (window.pomodoroAPI) {
    window.pomodoroAPI.setTrayProgress(progress);
    const mins = Math.floor(state.timeLeft / 60);
    window.pomodoroAPI.setDockBadge(state.isRunning ? String(mins) : '');
  }
}

function updatePlayButton() {
  if (state.isRunning) {
    playIcon.style.display = 'none';
    pauseIcon.style.display = 'block';
    playBtn.classList.add('running');
  } else {
    playIcon.style.display = 'block';
    pauseIcon.style.display = 'none';
    playBtn.classList.remove('running');
  }
}

function updateModeTabs() {
  modeTabs.forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.mode === state.mode);
  });
}

function updateSessionDots() {
  sessionDots.forEach((dot, i) => {
    dot.classList.toggle('completed', i < state.completedSessions % LONG_BREAK_INTERVAL);
  });
}

function updateLabel() {
  if (state.isRunning) {
    timerLabelEl.textContent = MODES[state.mode].label + '中...';
  } else if (state.timeLeft < state.totalTime) {
    timerLabelEl.textContent = '已暂停';
  } else {
    timerLabelEl.textContent = '准备开始';
  }
}

function refreshUI() {
  updateTimerDisplay();
  updateRing();
  updatePlayButton();
  updateModeTabs();
  updateSessionDots();
  updateLabel();
}

// --- Timer control ---
function startTimer() {
  if (state.timeLeft <= 0) {
    resetToMode(state.mode);
  }

  state.isRunning = true;
  playStartSound();

  state.intervalId = setInterval(() => {
    state.timeLeft--;

    if (state.timeLeft <= 0) {
      timerComplete();
    }

    updateTimerDisplay();
    updateRing();
  }, 1000);

  updatePlayButton();
  updateLabel();

  if (window.pomodoroAPI) {
    const mins = Math.floor(state.timeLeft / 60);
    window.pomodoroAPI.setDockBadge(String(Math.max(1, mins)));
  }
}

function pauseTimer() {
  state.isRunning = false;
  clearInterval(state.intervalId);
  state.intervalId = null;
  playClickSound();

  updatePlayButton();
  updateRing();
  updateLabel();

  if (window.pomodoroAPI) {
    window.pomodoroAPI.setDockBadge('');
  }
}

function resetToMode(mode) {
  const wasRunning = state.isRunning;

  state.isRunning = false;
  clearInterval(state.intervalId);
  state.intervalId = null;
  state.mode = mode;
  state.timeLeft = MODES[mode].duration;
  state.totalTime = MODES[mode].duration;

  updateRing();
  updatePlayButton();
  updateLabel();

  if (window.pomodoroAPI) {
    window.pomodoroAPI.setDockBadge('');
  }

  if (!wasRunning) playClickSound();
}

function resetTimer() {
  resetToMode(state.mode);
  updateModeTabs();
  updateTimerDisplay();
  showToast('已重置');
}

function skipTimer() {
  if (state.isRunning || state.timeLeft < state.totalTime) {
    playClickSound();
  }
  timerComplete();
}

function switchMode(mode) {
  if (state.isRunning) {
    // Confirm before switching during active session
    if (!confirm(`当前${MODES[state.mode].label}时段仍在进行中，确定切换吗？`)) {
      return;
    }
  }
  resetToMode(mode);
  updateModeTabs();
  updateTimerDisplay();
  refreshUI();
}

function timerComplete() {
  clearInterval(state.intervalId);
  state.intervalId = null;
  state.isRunning = false;
  state.timeLeft = 0;

  playEndSound();
  updateTimerDisplay();
  updateRing();
  updatePlayButton();

  if (window.pomodoroAPI) {
    window.pomodoroAPI.setDockBadge('');
  }

  const currentMode = state.mode;

  if (currentMode === 'work') {
    state.completedSessions++;
    updateSessionDots();
    notify('🍅 工作时段结束！', '休息一下吧～');

    // Determine break type
    const nextMode =
      state.completedSessions % LONG_BREAK_INTERVAL === 0 ? 'longBreak' : 'shortBreak';

    // Auto-switch after a short delay
    setTimeout(() => {
      resetToMode(nextMode);
      updateModeTabs();
      updateTimerDisplay();
      startTimer();
      notify('☕ 休息时间', MODES[nextMode].label + '开始');
    }, 2000);
  } else {
    notify('☕ 休息结束！', '准备开始新的工作时段');
    // Auto-switch back to work
    setTimeout(() => {
      resetToMode('work');
      updateModeTabs();
      updateTimerDisplay();
      startTimer();
      notify('🍅 工作开始', '专注 25 分钟');
    }, 2000);
  }
}

// --- Event listeners ---
playBtn.addEventListener('click', () => {
  if (state.isRunning) {
    pauseTimer();
  } else {
    startTimer();
  }
});

resetBtn.addEventListener('click', resetTimer);
skipBtn.addEventListener('click', skipTimer);

pinBtn.addEventListener('click', () => {
  state.isPinned = !state.isPinned;
  pinBtn.classList.toggle('active', state.isPinned);

  if (window.pomodoroAPI) {
    window.pomodoroAPI.setAlwaysOnTop(state.isPinned);
  }

  showToast(state.isPinned ? '窗口已置顶' : '窗口置顶已取消');
});

modeTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    switchMode(tab.dataset.mode);
  });
});

// --- Keyboard shortcuts ---
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && e.target === document.body) {
    e.preventDefault();
    if (state.isRunning) {
      pauseTimer();
    } else {
      startTimer();
    }
  } else if (e.code === 'KeyR' && e.target === document.body) {
    resetTimer();
  } else if (e.code === 'KeyS' && e.target === document.body && !e.metaKey) {
    skipTimer();
  }
});

// --- Initial render ---
ringProgressEl.style.strokeDashoffset = '0';
refreshUI();
