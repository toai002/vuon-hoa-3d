import { DuckRace3D } from './race3d.js';
import { BG_TRACKS, soundEngine } from './audio.js';
import {
  createDemoStudents,
  generateAvatarDataUrl,
  loadAppData,
  processUploadedPhoto,
  saveAppData,
} from './storage.js';

// App State
let appData = loadAppData();
let winnerCount = 1;
let totalRounds = 1; // 1, 3, 5, or 0 (unlimited ∞)
let currentRound = 0;
let raceDurationSec = 12;
let pendingSinglePhoto = null;
let replaceTargetStudentId = null;
let lastRaceWinnerIds = [];
let secretQueue = []; // Stealth ordered pre-selected student IDs for upcoming rounds (V1, V2, V3...)
let isCountingDown = false;

// DOM Elements
const canvasContainer = document.getElementById('canvas-container');
const classSelect = document.getElementById('classSelect');
const statsBadge = document.getElementById('statsBadge');
const roundBadge = document.getElementById('roundBadge');
const countdownOverlay = document.getElementById('countdownOverlay');
const countdownText = document.getElementById('countdownText');
const liveLeaderPill = document.getElementById('liveLeaderPill');
const liveLeaderText = document.getElementById('liveLeaderText');
const eventBanner = document.getElementById('eventBanner');
const eventBannerIcon = document.getElementById('eventBannerIcon');
const eventBannerText = document.getElementById('eventBannerText');

const btnStartRace = document.getElementById('btnStartRace');
const secretIndicatorDot = document.getElementById('secretIndicatorDot');
const chkNoRepeat = document.getElementById('chkNoRepeat');
const btnResetRace = document.getElementById('btnResetRace');
const btnCamFront = document.getElementById('btnCamFront');
const btnCamOverview = document.getElementById('btnCamOverview');
const btnSound = document.getElementById('btnSound');
const btnMusic = document.getElementById('btnMusic');
const btnAudioPanel = document.getElementById('btnAudioPanel');
const audioPopover = document.getElementById('audioPopover');
const btnCloseAudio = document.getElementById('btnCloseAudio');
const sfxVolumeSlider = document.getElementById('sfxVolumeSlider');
const sfxVolumeVal = document.getElementById('sfxVolumeVal');
const musicVolumeSlider = document.getElementById('musicVolumeSlider');
const musicVolumeVal = document.getElementById('musicVolumeVal');
const bgTrackSelect = document.getElementById('bgTrackSelect');
const btnTestCheer = document.getElementById('btnTestCheer');

const winnerModal = document.getElementById('winnerModal');
const winnerPosterPhoto = document.getElementById('winnerPosterPhoto');
const winnerPosterName = document.getElementById('winnerPosterName');
const winnerRankOverride = document.getElementById('winnerRankOverride');
const winnerTabsBar = document.getElementById('winnerTabsBar');
const btnWinnerNext = document.getElementById('btnWinnerNext');
const btnWinnerRepick = document.getElementById('btnWinnerRepick');
const btnWinnerClose = document.getElementById('btnWinnerClose');

const managerDrawer = document.getElementById('managerDrawer');
const btnOpenDrawer = document.getElementById('btnOpenDrawer');
const btnCloseDrawer = document.getElementById('btnCloseDrawer');
const newClassName = document.getElementById('newClassName');
const btnAddClass = document.getElementById('btnAddClass');
const btnRenameClass = document.getElementById('btnRenameClass');
const btnDeleteClass = document.getElementById('btnDeleteClass');
const bulkPhotoInput = document.getElementById('bulkPhotoInput');
const singleStudentName = document.getElementById('singleStudentName');
const singlePhotoInput = document.getElementById('singlePhotoInput');
const singlePhotoStatus = document.getElementById('singlePhotoStatus');
const btnAddStudent = document.getElementById('btnAddStudent');
const studentListContainer = document.getElementById('studentListContainer');
const drawerStudentCount = document.getElementById('drawerStudentCount');
const btnFill35Demo = document.getElementById('btnFill35Demo');
const secretDrawerNotice = document.getElementById('secretDrawerNotice');
const secretNamesText = document.getElementById('secretNamesText');
const btnClearSecret = document.getElementById('btnClearSecret');
const btnExportData = document.getElementById('btnExportData');
const importDataInput = document.getElementById('importDataInput');
const replacePhotoInput = document.getElementById('replacePhotoInput');

function getActiveClass() {
  return appData.classes.find((c) => c.id === appData.activeClassId) || appData.classes[0];
}

function persist() {
  saveAppData(appData);
}

let bannerTimer = null;
function showBanner(icon, text, durationMs = 2600) {
  eventBannerIcon.textContent = icon;
  eventBannerText.textContent = text;
  eventBanner.classList.remove('hidden');
  clearTimeout(bannerTimer);
  if (durationMs > 0) {
    bannerTimer = setTimeout(() => eventBanner.classList.add('hidden'), durationMs);
  }
}

function toggleSecretStudent(studentId) {
  const cls = getActiveClass();
  const stu = cls.students.find((s) => s.id === studentId);
  if (!stu || stu.absent) return;

  if (secretQueue.includes(studentId)) {
    secretQueue = secretQueue.filter((id) => id !== studentId);
  } else {
    secretQueue.push(studentId);
  }
  updateSecretIndicators();
  renderStudentDrawerList();
}

function updateSecretIndicators() {
  const cls = getActiveClass();
  secretQueue = secretQueue.filter((id) => {
    const s = cls.students.find((x) => x.id === id);
    return s && !s.absent;
  });

  const hasSecret = secretQueue.length > 0;
  secretIndicatorDot.classList.toggle('hidden', !hasSecret);
  secretDrawerNotice.classList.toggle('hidden', !hasSecret);
  if (hasSecret) {
    const labeled = secretQueue
      .map((id, i) => {
        const name = cls.students.find((s) => s.id === id)?.name;
        return name ? `V${i + 1}: ${name}` : null;
      })
      .filter(Boolean);
    secretNamesText.textContent = labeled.join(' → ');
  }
}

// Initialize 3D Duck Race
const race = new DuckRace3D(canvasContainer, {
  onDuckClick: (studentId) => {
    const cls = getActiveClass();
    const stu = cls.students.find((s) => s.id === studentId);
    if (!stu) return;
    stu.absent = !stu.absent;
    persist();
    race.updateStudentVisual(stu);
    updateSecretIndicators();
    updateStatsAndDrawer();
    soundEngine.playToggle();
    showBanner(
      stu.absent ? '💤' : '🦆',
      stu.absent ? `${stu.name} tạm nghỉ (vắng mặt)` : `${stu.name} đã sẵn sàng đua!`,
      1900
    );
  },
  onDuckSecretSelect: (studentId) => {
    // 100% stealthy: no banner, no sound, no visible mark on the 3D duck!
    toggleSecretStudent(studentId);
  },
  onLeaderChange: (name) => {
    liveLeaderText.textContent = `Đang dẫn đầu: ${name}`;
  },
  onBoost: (studentName, kind) => {
    soundEngine.playBoost(kind);
    showBanner(
      kind === 'plane' ? '✈️' : '🚀',
      kind === 'plane'
        ? `${studentName} cưỡi Phi Cơ tăng tốc vút bay!`
        : `${studentName} bật Jetpack tên lửa tăng tốc!`,
      2200
    );
  },
});

function renderClassDropdown() {
  classSelect.innerHTML = '';
  for (const cls of appData.classes) {
    const opt = document.createElement('option');
    opt.value = cls.id;
    opt.textContent = `${cls.name} (${cls.students.length})`;
    if (cls.id === appData.activeClassId) opt.selected = true;
    classSelect.appendChild(opt);
  }
}

function getEligibleStudents() {
  const cls = getActiveClass();
  const noRepeat = chkNoRepeat.checked;
  return cls.students.filter((s) => !s.absent && (!noRepeat || !s.picked));
}

function getVisibleTrackStudents() {
  const cls = getActiveClass();
  // When "Ẩn quán quân vòng trước" is checked, hide previous champions from the 3D river!
  if (chkNoRepeat.checked) {
    return cls.students.filter((s) => !s.picked);
  }
  return cls.students;
}

function updateRoundBadge() {
  if (totalRounds === 1 && currentRound === 0) {
    roundBadge.classList.add('hidden');
    return;
  }
  roundBadge.classList.remove('hidden');
  if (totalRounds === 0) {
    roundBadge.textContent = `Vòng ${Math.max(1, currentRound)} (∞)`;
  } else {
    const shown = Math.min(Math.max(1, currentRound), totalRounds);
    roundBadge.textContent = currentRound >= totalRounds
      ? `Xong ${totalRounds}/${totalRounds} vòng`
      : `Vòng ${shown}/${totalRounds}`;
  }
}

function updateStatsAndDrawer() {
  const cls = getActiveClass();
  const present = cls.students.filter((s) => !s.absent).length;
  const eligible = getEligibleStudents().length;
  statsBadge.textContent = `${eligible}/${present} sẵn sàng`;
  drawerStudentCount.textContent = cls.students.length;
  updateRoundBadge();
  renderClassDropdown();
  renderStudentDrawerList();
}

function renderStudentDrawerList() {
  const cls = getActiveClass();
  studentListContainer.innerHTML = '';

  if (cls.students.length === 0) {
    studentListContainer.innerHTML = '<p class="helper-text">Chưa có học trò nào. Hãy tải ảnh hoặc thêm học trò ở trên!</p>';
    return;
  }

  for (const stu of cls.students) {
    const row = document.createElement('div');
    row.className = `student-row ${stu.absent ? 'is-absent' : ''}`;

    const img = document.createElement('img');
    img.className = 'student-thumb';
    img.src = stu.photo;
    img.title = 'Nhấp để đổi ảnh học trò';
    img.addEventListener('click', () => {
      replaceTargetStudentId = stu.id;
      replacePhotoInput.click();
    });

    const info = document.createElement('div');
    info.className = 'student-info';
    info.innerHTML = `
      <div class="student-name-text">${stu.absent ? '💤 ' : ''}${stu.name}</div>
      <div class="student-sub">
        <span>🦆 Tay đua</span>
        ${stu.picked ? '<span>• 🏆 Đã về nhất</span>' : ''}
      </div>
    `;

    const actions = document.createElement('div');
    actions.className = 'student-row-actions';

    const secretIdx = secretQueue.indexOf(stu.id);
    const btnSecret = document.createElement('button');
    btnSecret.className = `row-icon-btn ${secretIdx >= 0 ? 'secret-active' : ''}`;
    btnSecret.title = secretIdx >= 0
      ? `Đang lén chọn về nhất lượt thứ ${secretIdx + 1} (nhấp để hủy)`
      : 'Lén chọn về nhất theo thứ tự vòng';
    btnSecret.textContent = secretIdx >= 0 ? `🎯${secretIdx + 1}` : '🎯';
    btnSecret.addEventListener('click', () => toggleSecretStudent(stu.id));

    const btnAbsent = document.createElement('button');
    btnAbsent.className = 'row-icon-btn';
    btnAbsent.title = stu.absent ? 'Đánh dấu đi học' : 'Đánh dấu vắng mặt';
    btnAbsent.textContent = stu.absent ? '☀️' : '💤';
    btnAbsent.addEventListener('click', () => {
      stu.absent = !stu.absent;
      persist();
      race.updateStudentVisual(stu);
      updateSecretIndicators();
      updateStatsAndDrawer();
    });

    const btnEdit = document.createElement('button');
    btnEdit.className = 'row-icon-btn';
    btnEdit.title = 'Sửa tên';
    btnEdit.textContent = '✏️';
    btnEdit.addEventListener('click', () => {
      const next = prompt('Nhập tên mới cho học trò:', stu.name);
      if (next && next.trim()) {
        stu.name = next.trim();
        persist();
        race.updateStudentVisual(stu);
        updateStatsAndDrawer();
      }
    });

    const btnDel = document.createElement('button');
    btnDel.className = 'row-icon-btn';
    btnDel.title = 'Xóa học trò';
    btnDel.textContent = '🗑️';
    btnDel.addEventListener('click', () => {
      cls.students = cls.students.filter((x) => x.id !== stu.id);
      persist();
      reloadTrack();
    });

    actions.append(btnSecret, btnAbsent, btnEdit, btnDel);
    row.append(img, info, actions);
    studentListContainer.appendChild(row);
  }
}

function reloadTrack() {
  race.setStudents(getVisibleTrackStudents());
  updateSecretIndicators();
  updateStatsAndDrawer();
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function runCountdown() {
  isCountingDown = true;
  countdownOverlay.classList.remove('hidden');
  const steps = ['3', '2', '1', 'XUẤT PHÁT!'];
  for (let i = 0; i < steps.length; i++) {
    const isGo = i === steps.length - 1;
    countdownText.textContent = steps[i];
    countdownText.style.animation = 'none';
    void countdownText.offsetWidth;
    countdownText.style.animation = 'countPop 0.65s cubic-bezier(0.34, 1.56, 0.64, 1)';
    soundEngine.playCountdownBeep(isGo);
    await sleep(isGo ? 650 : 750);
  }
  countdownOverlay.classList.add('hidden');
  isCountingDown = false;
}

// Start the 3D Duck Race!
async function startDuckRace() {
  if (race.isRacing || isCountingDown) return;

  const cls = getActiveClass();
  updateSecretIndicators();

  // If fixed multi-round series just completed, auto-reset for a fresh series when starting again
  if (totalRounds > 1 && currentRound >= totalRounds) {
    cls.students.forEach((s) => { s.picked = false; });
    currentRound = 0;
    persist();
    reloadTrack();
  }

  const eligible = getEligibleStudents();
  const chosenMap = new Map();
  const consumedSecretIds = [];

  for (const id of secretQueue) {
    if (chosenMap.size >= winnerCount) break;
    const stu = cls.students.find((s) => s.id === id);
    if (stu && !stu.absent && (!chkNoRepeat.checked || !stu.picked)) {
      chosenMap.set(stu.id, stu);
      consumedSecretIds.push(id);
    }
  }

  if (eligible.length === 0 && chosenMap.size === 0) {
    showBanner('🔄', 'Tất cả học trò đã về nhất! Bấm "Làm mới đường đua" để đưa các chú vịt trở lại.', 3500);
    return;
  }

  const remainingPool = eligible
    .filter((s) => !chosenMap.has(s.id))
    .sort(() => Math.random() - 0.5);

  while (chosenMap.size < winnerCount && remainingPool.length > 0) {
    const next = remainingPool.shift();
    chosenMap.set(next.id, next);
  }

  const winners = Array.from(chosenMap.values());
  const winnerIds = winners.map((w) => w.id);

  // Sync visible ducks on the river (previous round champions are completely hidden!)
  const visibleStudents = getVisibleTrackStudents();
  race.setStudents(visibleStudents);
  const racerIds = visibleStudents.filter((s) => !s.absent).map((s) => s.id);

  currentRound += 1;
  updateRoundBadge();

  if (consumedSecretIds.length > 0) {
    secretQueue = secretQueue.filter((id) => !consumedSecretIds.includes(id));
    updateSecretIndicators();
    renderStudentDrawerList();
  }

  btnStartRace.disabled = true;
  winnerModal.classList.add('hidden');

  // Step 1: Position remaining ducks at Start Line & show Front-Facing camera (trực diện) during 3-2-1!
  race.focusFrontView(true);
  if (totalRounds !== 1) {
    showBanner('🏁', totalRounds === 0 ? `Bắt đầu Vòng ${currentRound}!` : `Bắt đầu Vòng ${currentRound}/${totalRounds}!`, 1800);
  }
  await runCountdown();

  // Step 2: Launch race -> camera smoothly transitions from front-facing to panoramic overview!
  liveLeaderText.textContent = 'Các chú vịt đang tăng tốc!';
  liveLeaderPill.classList.remove('hidden');
  soundEngine.startRaceLoop();

  await race.startRace(racerIds, winnerIds, raceDurationSec);

  // Step 3: Finish line crossed -> Fanfare + Applause & Cheering + Full-Screen Modal + Voice!
  liveLeaderPill.classList.add('hidden');
  soundEngine.playVictory();
  btnStartRace.disabled = false;

  if (chkNoRepeat.checked) {
    winners.forEach((w) => {
      w.picked = true;
      race.updateStudentVisual(w);
    });
    persist();
    updateStatsAndDrawer();
  }

  lastRaceWinnerIds = winnerIds;

  setTimeout(() => {
    showWinnerModal(winners);
    soundEngine.speakInvite(winners.map((w) => w.name));
  }, 950);
}

function renderPosterForWinner(stu, rankIdx) {
  winnerPosterPhoto.src = stu.photo;
  winnerPosterPhoto.alt = stu.name;
  winnerPosterName.textContent = stu.name;
  if (rankIdx > 0) {
    winnerRankOverride.textContent = `HẠNG ${rankIdx + 1}`;
    winnerRankOverride.classList.remove('hidden');
  } else {
    winnerRankOverride.classList.add('hidden');
  }
}

function showWinnerModal(winners) {
  if (!winners.length) return;
  renderPosterForWinner(winners[0], 0);

  if (winners.length > 1) {
    const medals = ['🥇', '🥈', '🥉'];
    winnerTabsBar.innerHTML = '';
    winners.forEach((stu, idx) => {
      const btn = document.createElement('button');
      btn.className = `poster-tab-btn ${idx === 0 ? 'active' : ''}`;
      btn.textContent = `${medals[idx] || `#${idx + 1}`} ${stu.name}`;
      btn.addEventListener('click', () => {
        winnerTabsBar.querySelectorAll('.poster-tab-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        renderPosterForWinner(stu, idx);
      });
      winnerTabsBar.appendChild(btn);
    });
    winnerTabsBar.classList.remove('hidden');
  } else {
    winnerTabsBar.classList.add('hidden');
  }

  winnerModal.classList.remove('hidden');
}

// Event Listeners
btnStartRace.addEventListener('click', startDuckRace);

// Right-click Start button to silently clear secret queue
btnStartRace.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (secretQueue.length > 0) {
    secretQueue = [];
    updateSecretIndicators();
    renderStudentDrawerList();
  }
});

document.getElementById('winnerCountGroup').addEventListener('click', (e) => {
  const btn = e.target.closest('.count-btn');
  if (!btn) return;
  winnerCount = Number(btn.dataset.count);
  document.querySelectorAll('#winnerCountGroup .count-btn').forEach((b) => b.classList.toggle('active', b === btn));
  soundEngine.playToggle();
});

document.getElementById('roundCountGroup').addEventListener('click', (e) => {
  const btn = e.target.closest('.count-btn');
  if (!btn) return;
  totalRounds = Number(btn.dataset.rounds);
  currentRound = 0;
  document.querySelectorAll('#roundCountGroup .count-btn').forEach((b) => b.classList.toggle('active', b === btn));
  // Automatically turn on "Ẩn quán quân vòng trước" when choosing multi-round mode
  if (totalRounds !== 1 && !chkNoRepeat.checked) {
    chkNoRepeat.checked = true;
    reloadTrack();
  } else {
    updateRoundBadge();
  }
  soundEngine.playToggle();
  showBanner(
    '🏁',
    totalRounds === 0
      ? 'Chế độ đua nhiều vòng (∞) — quán quân vòng trước sẽ tự ẩn ở vòng sau!'
      : totalRounds === 1
        ? 'Chế độ đua 1 vòng'
        : `Chế độ đua ${totalRounds} vòng — quán quân vòng trước sẽ tự ẩn ở vòng sau!`,
    2200
  );
});

document.getElementById('durationGroup').addEventListener('click', (e) => {
  const btn = e.target.closest('.count-btn');
  if (!btn) return;
  raceDurationSec = Number(btn.dataset.sec);
  document.querySelectorAll('#durationGroup .count-btn').forEach((b) => b.classList.toggle('active', b === btn));
  soundEngine.playToggle();
});

document.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    race.applyTheme(btn.dataset.theme);
    soundEngine.playToggle();
  });
});

btnCamFront.addEventListener('click', () => {
  race.focusFrontView(false);
  soundEngine.playToggle();
});

btnCamOverview.addEventListener('click', () => {
  race.focusOverviewView();
  soundEngine.playToggle();
});

// Audio controls
btnSound.addEventListener('click', () => {
  const next = !soundEngine.soundEnabled;
  soundEngine.setSoundEnabled(next);
  btnSound.textContent = next ? '🔊' : '🔇';
  btnSound.classList.toggle('muted', !next);
});

btnMusic.addEventListener('click', () => {
  const next = !soundEngine.musicEnabled;
  soundEngine.setMusicEnabled(next);
  btnMusic.classList.toggle('muted', !next);
  const label = BG_TRACKS.find((t) => t.id === soundEngine.trackId)?.label || 'nhạc nền';
  showBanner('🎵', next ? `Đang phát: ${label}` : 'Đã tắt nhạc nền', 2000);
});

btnSound.textContent = soundEngine.soundEnabled ? '🔊' : '🔇';
btnSound.classList.toggle('muted', !soundEngine.soundEnabled);
btnMusic.classList.toggle('muted', !soundEngine.musicEnabled);

sfxVolumeSlider.value = Math.round(soundEngine.sfxVolume * 100);
sfxVolumeVal.textContent = `${sfxVolumeSlider.value}%`;
musicVolumeSlider.value = Math.round(soundEngine.musicVolume * 100);
musicVolumeVal.textContent = `${musicVolumeSlider.value}%`;

BG_TRACKS.forEach((t) => {
  const opt = document.createElement('option');
  opt.value = t.id;
  opt.textContent = t.label;
  if (t.id === soundEngine.trackId) opt.selected = true;
  bgTrackSelect.appendChild(opt);
});

btnAudioPanel.addEventListener('click', (e) => {
  e.stopPropagation();
  audioPopover.classList.toggle('hidden');
});

btnCloseAudio.addEventListener('click', () => audioPopover.classList.add('hidden'));

document.addEventListener('click', (e) => {
  if (!audioPopover.classList.contains('hidden') && !audioPopover.contains(e.target) && e.target !== btnAudioPanel) {
    audioPopover.classList.add('hidden');
  }
});

sfxVolumeSlider.addEventListener('input', () => {
  const pct = Number(sfxVolumeSlider.value);
  sfxVolumeVal.textContent = `${pct}%`;
  soundEngine.setSfxVolume(pct / 100);
});

musicVolumeSlider.addEventListener('input', () => {
  const pct = Number(musicVolumeSlider.value);
  musicVolumeVal.textContent = `${pct}%`;
  soundEngine.setMusicVolume(pct / 100);
});

bgTrackSelect.addEventListener('change', () => {
  soundEngine.setTrack(bgTrackSelect.value);
  if (!soundEngine.musicEnabled) {
    soundEngine.setMusicEnabled(true);
    btnMusic.classList.remove('muted');
  }
  const label = BG_TRACKS.find((t) => t.id === bgTrackSelect.value)?.label || '';
  showBanner('🎼', `Đang phát: ${label}`, 2000);
});

btnTestCheer.addEventListener('click', () => {
  if (!soundEngine.soundEnabled) {
    soundEngine.setSoundEnabled(true);
    btnSound.textContent = '🔊';
    btnSound.classList.remove('muted');
  }
  soundEngine.playVictory();
});

btnResetRace.addEventListener('click', () => {
  const cls = getActiveClass();
  cls.students.forEach((s) => { s.picked = false; });
  currentRound = 0;
  persist();
  reloadTrack();
  soundEngine.playToggle();
  showBanner('🔄', 'Tất cả chú vịt đã trở lại vạch xuất phát!', 2200);
});

chkNoRepeat.addEventListener('change', () => {
  reloadTrack();
  soundEngine.playToggle();
});

// Modal buttons
btnWinnerNext.addEventListener('click', () => {
  winnerModal.classList.add('hidden');
  startDuckRace();
});

btnWinnerRepick.addEventListener('click', () => {
  if (lastRaceWinnerIds.length && chkNoRepeat.checked) {
    const cls = getActiveClass();
    lastRaceWinnerIds.forEach((id) => {
      const stu = cls.students.find((s) => s.id === id);
      if (stu) stu.picked = false;
    });
    currentRound = Math.max(0, currentRound - 1);
    persist();
    reloadTrack();
  }
  winnerModal.classList.add('hidden');
  startDuckRace();
});

btnWinnerClose.addEventListener('click', () => {
  winnerModal.classList.add('hidden');
  // Refresh track immediately so previous champion duck(s) are already hidden for the next round!
  reloadTrack();
});

// Drawer controls
btnOpenDrawer.addEventListener('click', () => managerDrawer.classList.remove('hidden'));
btnCloseDrawer.addEventListener('click', () => managerDrawer.classList.add('hidden'));
btnClearSecret.addEventListener('click', () => {
  secretQueue = [];
  updateSecretIndicators();
  renderStudentDrawerList();
});

classSelect.addEventListener('change', () => {
  appData.activeClassId = classSelect.value;
  persist();
  reloadTrack();
});

btnAddClass.addEventListener('click', () => {
  const name = newClassName.value.trim();
  if (!name) return;
  const newCls = { id: `cls_${Date.now()}`, name, students: [] };
  appData.classes.push(newCls);
  appData.activeClassId = newCls.id;
  newClassName.value = '';
  persist();
  reloadTrack();
});

btnRenameClass.addEventListener('click', () => {
  const cls = getActiveClass();
  const next = prompt('Nhập tên mới cho lớp:', cls.name);
  if (next && next.trim()) {
    cls.name = next.trim();
    persist();
    updateStatsAndDrawer();
  }
});

btnDeleteClass.addEventListener('click', () => {
  if (appData.classes.length <= 1) {
    alert('Cần giữ lại ít nhất 1 lớp học!');
    return;
  }
  const cls = getActiveClass();
  if (!confirm(`Bạn có chắc muốn xóa "${cls.name}"?`)) return;
  appData.classes = appData.classes.filter((c) => c.id !== cls.id);
  appData.activeClassId = appData.classes[0].id;
  persist();
  reloadTrack();
});

bulkPhotoInput.addEventListener('change', async (e) => {
  const files = Array.from(e.target.files || []);
  if (!files.length) return;
  const cls = getActiveClass();

  for (const file of files) {
    try {
      const photoData = await processUploadedPhoto(file, 384);
      const cleanName = file.name
        .replace(/\.[^/.]+$/, '')
        .replace(/[_-]+/g, ' ')
        .trim() || `Học trò ${cls.students.length + 1}`;
      cls.students.push({
        id: `duck_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        photo: photoData,
        picked: false,
        absent: false,
      });
    } catch (err) {
      console.error('Error processing image:', file.name, err);
    }
  }
  bulkPhotoInput.value = '';
  persist();
  reloadTrack();
  showBanner('📸', `Đã thêm ${files.length} chú vịt học trò vào đường đua!`, 2600);
});

singlePhotoInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  pendingSinglePhoto = await processUploadedPhoto(file, 384);
  singlePhotoStatus.textContent = `✅ ${file.name}`;
});

btnAddStudent.addEventListener('click', () => {
  const name = singleStudentName.value.trim();
  if (!name) {
    singleStudentName.focus();
    return;
  }
  const cls = getActiveClass();
  const photo = pendingSinglePhoto || generateAvatarDataUrl(name, cls.students.length);
  cls.students.push({
    id: `duck_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    photo,
    picked: false,
    absent: false,
  });
  singleStudentName.value = '';
  singlePhotoInput.value = '';
  pendingSinglePhoto = null;
  singlePhotoStatus.textContent = 'Chưa chọn ảnh';
  persist();
  reloadTrack();
});

replacePhotoInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file || !replaceTargetStudentId) return;
  const cls = getActiveClass();
  const stu = cls.students.find((s) => s.id === replaceTargetStudentId);
  if (stu) {
    stu.photo = await processUploadedPhoto(file, 384);
    persist();
    reloadTrack();
  }
  replacePhotoInput.value = '';
  replaceTargetStudentId = null;
});

btnFill35Demo.addEventListener('click', () => {
  const cls = getActiveClass();
  if (cls.students.length >= 35) {
    showBanner('🦆', `Lớp hiện đã có ${cls.students.length} học trò rồi!`, 2000);
    return;
  }
  const demo = createDemoStudents(35);
  const existingNames = new Set(cls.students.map((s) => s.name));
  for (const d of demo) {
    if (cls.students.length >= 35) break;
    if (!existingNames.has(d.name)) cls.students.push(d);
  }
  persist();
  reloadTrack();
  showBanner('🐣', `Đã bổ sung đầy đủ ${cls.students.length} chú vịt vào đường đua!`, 2400);
});

btnExportData.addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(appData, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'dua-vit-3d-lop-hoc.json';
  a.click();
  URL.revokeObjectURL(url);
});

importDataInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const imported = JSON.parse(reader.result);
      if (imported && Array.isArray(imported.classes) && imported.classes.length > 0) {
        appData = imported;
        persist();
        reloadTrack();
        showBanner('💾', 'Đã nhập danh sách lớp học thành công!', 2500);
      } else {
        alert('File không đúng định dạng lớp học.');
      }
    } catch {
      alert('Không thể đọc file JSON này.');
    }
  };
  reader.readAsText(file);
  importDataInput.value = '';
});

// Space to start race quickly
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && winnerModal.classList.contains('hidden') && managerDrawer.classList.contains('hidden')) {
    if (document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'SELECT') {
      e.preventDefault();
      startDuckRace();
    }
  }
});

// Initial load
reloadTrack();
