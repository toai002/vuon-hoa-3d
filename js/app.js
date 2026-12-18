import { Garden3D } from './garden3d.js';
import { BG_TRACKS, soundEngine } from './audio.js';
import {
  FLOWER_TYPES,
  FLOWER_TYPE_KEYS,
  createDemoStudents,
  generateAvatarDataUrl,
  loadAppData,
  processUploadedPhoto,
  randomFlowerType,
  saveAppData,
} from './storage.js';

const SPECIAL_PERKS = {
  rainbow: [
    { title: 'Bướm Cầu Vồng: Quyền nhờ 1 bạn trợ giúp!' },
    { title: 'Bướm Cầu Vồng: Đặc quyền miễn trả lời 1 lượt!' },
    { title: 'Bướm Cầu Vồng: Được chọn thêm 1 bạn cùng trả lời!' },
  ],
  bee: [
    { title: 'Ong Vàng May Mắn: Khách mời đặc biệt ghé thăm!' },
  ],
};

// App State
let appData = loadAppData();
let butterflyCount = 1;
let forceSpecialNext = false;
let pendingSinglePhoto = null;
let replaceTargetStudentId = null;
let sessionRounds = []; // Array of { roundNum, winnerIds, special } kept across "Chọn tiếp"
let secretQueue = []; // Ordered stealth pre-selected student IDs for upcoming rounds (V1, V2, V3...)

// DOM Elements
const canvasContainer = document.getElementById('canvas-container');
const classSelect = document.getElementById('classSelect');
const statsBadge = document.getElementById('statsBadge');
const eventBanner = document.getElementById('eventBanner');
const eventBannerIcon = document.getElementById('eventBannerIcon');
const eventBannerText = document.getElementById('eventBannerText');

const btnPick = document.getElementById('btnPick');
const btnPickNext = document.getElementById('btnPickNext');
const chkNoRepeat = document.getElementById('chkNoRepeat');
const chkSpecialEvent = document.getElementById('chkSpecialEvent');
const btnForceSpecial = document.getElementById('btnForceSpecial');
const btnResetGarden = document.getElementById('btnResetGarden');
const btnCameraReset = document.getElementById('btnCameraReset');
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
const winnerSpecialBadge = document.getElementById('winnerSpecialBadge');
const winnerSpecialIcon = document.getElementById('winnerSpecialIcon');
const winnerSpecialText = document.getElementById('winnerSpecialText');
const winnerHeading = document.getElementById('winnerHeading');
const winnerList = document.getElementById('winnerList');
const sessionHistoryBox = document.getElementById('sessionHistoryBox');
const sessionHistoryList = document.getElementById('sessionHistoryList');
const btnWinnerNext = document.getElementById('btnWinnerNext');
const btnWinnerClose = document.getElementById('btnWinnerClose');
const btnWinnerRepick = document.getElementById('btnWinnerRepick');

const managerDrawer = document.getElementById('managerDrawer');
const btnOpenDrawer = document.getElementById('btnOpenDrawer');
const btnCloseDrawer = document.getElementById('btnCloseDrawer');
const newClassName = document.getElementById('newClassName');
const btnAddClass = document.getElementById('btnAddClass');
const btnRenameClass = document.getElementById('btnRenameClass');
const btnDeleteClass = document.getElementById('btnDeleteClass');
const bulkPhotoInput = document.getElementById('bulkPhotoInput');
const singleStudentName = document.getElementById('singleStudentName');
const singleFlowerType = document.getElementById('singleFlowerType');
const singlePhotoInput = document.getElementById('singlePhotoInput');
const singlePhotoStatus = document.getElementById('singlePhotoStatus');
const btnAddStudent = document.getElementById('btnAddStudent');
const studentListContainer = document.getElementById('studentListContainer');
const drawerStudentCount = document.getElementById('drawerStudentCount');
const btnFill30Demo = document.getElementById('btnFill30Demo');
const secretIndicatorDot = document.getElementById('secretIndicatorDot');
const secretDrawerNotice = document.getElementById('secretDrawerNotice');
const secretNamesText = document.getElementById('secretNamesText');
const btnClearSecret = document.getElementById('btnClearSecret');
const btnExportData = document.getElementById('btnExportData');
const importDataInput = document.getElementById('importDataInput');
const replacePhotoInput = document.getElementById('replacePhotoInput');

// Helpers
function getActiveClass() {
  return appData.classes.find((c) => c.id === appData.activeClassId) || appData.classes[0];
}

function persist() {
  saveAppData(appData);
}

let bannerTimer = null;
function showBanner(icon, text, isRainbow = false, durationMs = 3600) {
  eventBannerIcon.textContent = icon;
  eventBannerText.textContent = text;
  eventBanner.classList.toggle('rainbow', isRainbow);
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
  // Clean up any IDs that no longer exist or are absent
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

// Initialize 3D Garden
const garden = new Garden3D(canvasContainer, {
  onFlowerClick: (studentId) => {
    const cls = getActiveClass();
    const stu = cls.students.find((s) => s.id === studentId);
    if (!stu) return;
    stu.absent = !stu.absent;
    persist();
    garden.updateStudentVisual(stu);
    updateSecretIndicators();
    updateStatsAndDrawer();
    soundEngine.playToggle();
    showBanner(
      stu.absent ? '💤' : '🌸',
      stu.absent ? `${stu.name} tạm nghỉ (vắng mặt)` : `${stu.name} đã sẵn sàng trong vườn!`,
      false,
      2000
    );
  },
  onFlowerSecretSelect: (studentId) => {
    // Completely stealthy: no sound, no banner, no visual change on the 3D flower!
    toggleSecretStudent(studentId);
  },
});

// UI Rendering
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

function updateStatsAndDrawer() {
  const cls = getActiveClass();
  const present = cls.students.filter((s) => !s.absent).length;
  const eligible = getEligibleStudents().length;
  statsBadge.textContent = `${eligible}/${present} sẵn sàng`;
  drawerStudentCount.textContent = cls.students.length;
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
    const fLabel = FLOWER_TYPES[stu.flowerType]?.label || '🌻 Hướng dương';
    info.innerHTML = `
      <div class="student-name-text">${stu.absent ? '💤 ' : ''}${stu.name}</div>
      <div class="student-sub">
        <span>${fLabel}</span>
        ${stu.picked ? '<span>• ✅ Đã gọi</span>' : ''}
      </div>
    `;

    const actions = document.createElement('div');
    actions.className = 'student-row-actions';

    // Stealth pre-select button (shows round order 🎯1, 🎯2, 🎯3... inside drawer)
    const secretIdx = secretQueue.indexOf(stu.id);
    const btnSecret = document.createElement('button');
    btnSecret.className = `row-icon-btn ${secretIdx >= 0 ? 'secret-active' : ''}`;
    btnSecret.title = secretIdx >= 0
      ? `Đang lén chọn cho lượt thứ ${secretIdx + 1} (nhấp để hủy)`
      : 'Lén chọn trước theo thứ tự vòng';
    btnSecret.textContent = secretIdx >= 0 ? `🎯${secretIdx + 1}` : '🎯';
    btnSecret.addEventListener('click', () => {
      toggleSecretStudent(stu.id);
    });

    // Cycle flower species
    const btnFlower = document.createElement('button');
    btnFlower.className = 'row-icon-btn';
    btnFlower.title = 'Đổi loài hoa';
    btnFlower.textContent = '🌺';
    btnFlower.addEventListener('click', () => {
      const idx = FLOWER_TYPE_KEYS.indexOf(stu.flowerType);
      stu.flowerType = FLOWER_TYPE_KEYS[(idx + 1) % FLOWER_TYPE_KEYS.length];
      persist();
      reloadGarden();
    });

    // Toggle absent
    const btnAbsent = document.createElement('button');
    btnAbsent.className = 'row-icon-btn';
    btnAbsent.title = stu.absent ? 'Đánh dấu đi học' : 'Đánh dấu vắng mặt';
    btnAbsent.textContent = stu.absent ? '☀️' : '💤';
    btnAbsent.addEventListener('click', () => {
      stu.absent = !stu.absent;
      persist();
      garden.updateStudentVisual(stu);
      updateStatsAndDrawer();
    });

    // Edit name
    const btnEdit = document.createElement('button');
    btnEdit.className = 'row-icon-btn';
    btnEdit.title = 'Sửa tên';
    btnEdit.textContent = '✏️';
    btnEdit.addEventListener('click', () => {
      const next = prompt('Nhập tên mới cho học trò:', stu.name);
      if (next && next.trim()) {
        stu.name = next.trim();
        persist();
        garden.updateStudentVisual(stu);
        updateStatsAndDrawer();
      }
    });

    // Delete student
    const btnDel = document.createElement('button');
    btnDel.className = 'row-icon-btn';
    btnDel.title = 'Xóa học trò';
    btnDel.textContent = '🗑️';
    btnDel.addEventListener('click', () => {
      cls.students = cls.students.filter((x) => x.id !== stu.id);
      persist();
      reloadGarden();
    });

    actions.append(btnSecret, btnFlower, btnAbsent, btnEdit, btnDel);
    row.append(img, info, actions);
    studentListContainer.appendChild(row);
  }
}

function reloadGarden() {
  const cls = getActiveClass();
  sessionRounds = [];
  btnPickNext.classList.add('hidden');
  garden.setStudents(cls.students);
  updateSecretIndicators();
  updateStatsAndDrawer();
}

// Launch Butterflies!
// keepPrevious=true keeps earlier rounds' highlighted flowers & perched butterflies, and adds new butterfly(s)
async function startPicking(keepPrevious = false) {
  if (garden.isFlying) return;

  const cls = getActiveClass();
  updateSecretIndicators();

  if (!keepPrevious) {
    sessionRounds = [];
    btnPickNext.classList.add('hidden');
  }

  // Already-chosen flowers in this continuous session shouldn't be landed on twice in the same chain
  const sessionPickedIds = new Set(sessionRounds.flatMap((r) => r.winnerIds));
  const eligible = getEligibleStudents().filter((s) => !sessionPickedIds.has(s.id));

  // Take only up to `butterflyCount` from the front of the ordered multi-round secretQueue
  const chosenMap = new Map();
  const consumedSecretIds = [];

  for (const id of secretQueue) {
    if (chosenMap.size >= butterflyCount) break;
    const stu = cls.students.find((s) => s.id === id);
    if (stu && !stu.absent && !sessionPickedIds.has(stu.id)) {
      chosenMap.set(stu.id, stu);
      consumedSecretIds.push(id);
    }
  }

  if (eligible.length === 0 && chosenMap.size === 0) {
    showBanner('🔄', 'Tất cả học trò đã được chọn! Bấm "Làm mới vườn" để bắt đầu vòng mới.', false, 3500);
    return;
  }

  const remainingPool = eligible
    .filter((s) => !chosenMap.has(s.id))
    .sort(() => Math.random() - 0.5);

  while (chosenMap.size < butterflyCount && remainingPool.length > 0) {
    const next = remainingPool.shift();
    chosenMap.set(next.id, next);
  }

  const winners = Array.from(chosenMap.values());
  const winnerIds = winners.map((w) => w.id);
  const decoyPoolIds = cls.students
    .filter((s) => !s.absent && !sessionPickedIds.has(s.id))
    .map((s) => s.id);

  // Pop ONLY the consumed secret IDs; keep upcoming rounds intact in secretQueue!
  if (consumedSecretIds.length > 0) {
    secretQueue = secretQueue.filter((id) => !consumedSecretIds.includes(id));
    updateSecretIndicators();
    renderStudentDrawerList();
  }

  // Determine Special Guest event (Rainbow Butterfly or Golden Bee)
  let special = null;
  if (forceSpecialNext || (chkSpecialEvent.checked && Math.random() < 0.22)) {
    const kind = Math.random() < 0.55 ? 'rainbow' : 'bee';
    const perks = SPECIAL_PERKS[kind];
    const perk = perks[Math.floor(Math.random() * perks.length)];
    special = { kind, ...perk };
    forceSpecialNext = false;
    btnForceSpecial.classList.remove('active-glow');
  }

  btnPick.disabled = true;
  btnPickNext.disabled = true;
  winnerModal.classList.add('hidden');

  const roundNum = sessionRounds.length + 1;

  if (special) {
    soundEngine.playSpecialSpawn();
    showBanner(
      special.kind === 'rainbow' ? '🌈' : '🐝',
      special.kind === 'rainbow'
        ? `Vòng ${roundNum}: Bướm Cầu Vồng huyền bí đang bay vào vườn!`
        : `Vòng ${roundNum}: Ong Vàng May Mắn đang tìm bông hoa!`,
      special.kind === 'rainbow',
      4500
    );
  } else {
    soundEngine.playLaunch();
    showBanner(
      '🦋',
      keepPrevious
        ? `Vòng ${roundNum}: Thêm ${winners.length} chú bướm mới đang bay tìm bông hoa tiếp theo...`
        : winners.length > 1
          ? `Đang thả ${winners.length} chú bướm tìm học trò...`
          : 'Bướm đang bay tìm bông hoa may mắn...',
      false,
      2600
    );
  }

  soundEngine.startSuspenseLoop();

  await garden.launchButterflies(winnerIds, decoyPoolIds, special ? special.kind : null, keepPrevious);

  // Landed!
  soundEngine.playVictory();
  btnPick.disabled = false;
  btnPickNext.disabled = false;

  if (chkNoRepeat.checked) {
    winners.forEach((w) => {
      w.picked = true;
      garden.updateStudentVisual(w);
    });
    persist();
    updateStatsAndDrawer();
  }

  sessionRounds.push({ roundNum, winnerIds, special });
  btnPickNext.classList.remove('hidden');

  // Delay slightly so class enjoys the 3D flower zoom, celebratory fanfare & confetti before modal + voice announcement
  setTimeout(() => {
    showWinnerModal(winners, special, roundNum);
    soundEngine.speakInvite(winners.map((w) => w.name));
  }, 950);
}

function showWinnerModal(winners, special, roundNum = 1) {
  if (special) {
    winnerSpecialIcon.textContent = special.kind === 'rainbow' ? '🌈' : '🐝';
    winnerSpecialText.textContent = special.title;
    winnerSpecialBadge.classList.remove('hidden');
  } else {
    winnerSpecialBadge.classList.add('hidden');
  }

  const roundPrefix = sessionRounds.length > 1 ? `Vòng ${roundNum}: ` : '';
  winnerHeading.textContent =
    winners.length > 1
      ? `🎉 ${roundPrefix}Chúc mừng ${winners.length} học trò được chọn!`
      : `🎉 ${roundPrefix}Bướm đã đậu trên bông hoa của...`;

  winnerList.innerHTML = '';

  for (const stu of winners) {
    const item = document.createElement('div');
    item.className = winners.length === 1 ? 'winner-item single-winner' : 'winner-item';
    const fLabel = FLOWER_TYPES[stu.flowerType]?.label || '🌻 Hướng dương';

    item.innerHTML = `
      <div class="winner-avatar-ring">
        <img src="${stu.photo}" alt="${stu.name}" />
      </div>
      <div class="winner-name">${stu.name}</div>
      <div class="winner-meta">${fLabel}</div>
    `;

    winnerList.appendChild(item);
  }

  // Show accumulated session rounds history when picking multiple rounds in a row
  const cls = getActiveClass();
  if (sessionRounds.length > 1) {
    sessionHistoryBox.classList.remove('hidden');
    sessionHistoryList.innerHTML = '';
    for (const r of sessionRounds) {
      for (const id of r.winnerIds) {
        const s = cls.students.find((x) => x.id === id);
        if (!s) continue;
        const chip = document.createElement('div');
        chip.className = 'history-chip';
        chip.innerHTML = `
          <img src="${s.photo}" alt="${s.name}" />
          <span class="history-round-tag">V${r.roundNum}</span>
          <span>${s.name}</span>
        `;
        sessionHistoryList.appendChild(chip);
      }
    }
  } else {
    sessionHistoryBox.classList.add('hidden');
  }

  winnerModal.classList.remove('hidden');
}

// Event Listeners
btnPick.addEventListener('click', () => startPicking(false));
btnPickNext.addEventListener('click', () => startPicking(true));

// Right-click the Launch button to silently clear any secret pre-selection
btnPick.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (secretQueue.length > 0) {
    secretQueue = [];
    updateSecretIndicators();
    renderStudentDrawerList();
  }
});

btnClearSecret.addEventListener('click', () => {
  secretQueue = [];
  updateSecretIndicators();
  renderStudentDrawerList();
});

btnFill30Demo.addEventListener('click', () => {
  const cls = getActiveClass();
  if (cls.students.length >= 30) {
    showBanner('🌸', `Lớp hiện đã có ${cls.students.length} bông hoa rồi!`, false, 2200);
    return;
  }
  const demo = createDemoStudents(30);
  const existingNames = new Set(cls.students.map((s) => s.name));
  for (const d of demo) {
    if (cls.students.length >= 30) break;
    if (!existingNames.has(d.name)) {
      cls.students.push(d);
    }
  }
  persist();
  reloadGarden();
  garden.resetCamera();
  showBanner('🌼', `Đã bổ sung đầy đủ ${cls.students.length} bông hoa vào khu vườn 3D!`, false, 2500);
});

// Butterfly count buttons
document.getElementById('butterflyCountGroup').addEventListener('click', (e) => {
  const btn = e.target.closest('.count-btn');
  if (!btn) return;
  butterflyCount = Number(btn.dataset.count);
  document.querySelectorAll('.count-btn').forEach((b) => b.classList.toggle('active', b === btn));
  soundEngine.playToggle();
});

// Theme switcher
document.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    garden.applyTheme(btn.dataset.theme);
    soundEngine.playToggle();
  });
});

btnCameraReset.addEventListener('click', () => {
  garden.resetCamera();
  soundEngine.playToggle();
});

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
  const trackLabel = BG_TRACKS.find((t) => t.id === soundEngine.trackId)?.label || 'nhạc nền';
  showBanner('🎵', next ? `Đang phát: ${trackLabel}` : 'Đã tắt nhạc nền', false, 2000);
});

// Initialize audio UI state from saved preferences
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

btnCloseAudio.addEventListener('click', () => {
  audioPopover.classList.add('hidden');
});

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
  showBanner('🎼', `Đang phát: ${label}`, false, 2000);
});

btnTestCheer.addEventListener('click', () => {
  if (!soundEngine.soundEnabled) {
    soundEngine.setSoundEnabled(true);
    btnSound.textContent = '🔊';
    btnSound.classList.remove('muted');
  }
  soundEngine.playVictory();
});

btnForceSpecial.addEventListener('click', () => {
  forceSpecialNext = !forceSpecialNext;
  btnForceSpecial.classList.toggle('active-glow', forceSpecialNext);
  soundEngine.playToggle();
  if (forceSpecialNext) {
    showBanner('✨', 'Lượt thả bướm tiếp theo sẽ xuất hiện khách mời đặc biệt!', true, 2400);
  }
});

btnResetGarden.addEventListener('click', () => {
  const cls = getActiveClass();
  cls.students.forEach((s) => { s.picked = false; });
  sessionRounds = [];
  btnPickNext.classList.add('hidden');
  persist();
  garden.clearButterflies();
  garden.clearWinnersHighlight();
  cls.students.forEach((s) => garden.updateStudentVisual(s));
  garden.resetCamera();
  updateStatsAndDrawer();
  soundEngine.playToggle();
  showBanner('🔄', 'Khu vườn đã được làm mới — tất cả bông hoa đều sẵn sàng!', false, 2200);
});

chkNoRepeat.addEventListener('change', () => {
  updateStatsAndDrawer();
  soundEngine.playToggle();
});

// Winner modal buttons
btnWinnerNext.addEventListener('click', () => {
  winnerModal.classList.add('hidden');
  startPicking(true);
});

btnWinnerClose.addEventListener('click', () => {
  winnerModal.classList.add('hidden');
  garden.resetCamera();
});

btnWinnerRepick.addEventListener('click', () => {
  const lastRound = sessionRounds.pop();
  if (lastRound) {
    garden.removeLastRoundButterflies(lastRound.winnerIds.length);
    if (chkNoRepeat.checked) {
      const cls = getActiveClass();
      lastRound.winnerIds.forEach((id) => {
        const stu = cls.students.find((s) => s.id === id);
        if (stu) {
          stu.picked = false;
          garden.updateStudentVisual(stu);
        }
      });
      persist();
      updateStatsAndDrawer();
    }
  }
  winnerModal.classList.add('hidden');
  startPicking(sessionRounds.length > 0);
});

// Drawer open/close
btnOpenDrawer.addEventListener('click', () => managerDrawer.classList.remove('hidden'));
btnCloseDrawer.addEventListener('click', () => managerDrawer.classList.add('hidden'));

// Class CRUD
classSelect.addEventListener('change', () => {
  appData.activeClassId = classSelect.value;
  persist();
  reloadGarden();
  garden.resetCamera();
});

btnAddClass.addEventListener('click', () => {
  const name = newClassName.value.trim();
  if (!name) return;
  const newCls = { id: `cls_${Date.now()}`, name, students: [] };
  appData.classes.push(newCls);
  appData.activeClassId = newCls.id;
  newClassName.value = '';
  persist();
  reloadGarden();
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
  reloadGarden();
});

// Bulk Photo Upload -> Auto Circular Crop & Auto Name
bulkPhotoInput.addEventListener('change', async (e) => {
  const files = Array.from(e.target.files || []);
  if (!files.length) return;
  const cls = getActiveClass();

  for (const file of files) {
    try {
      const photoData = await processUploadedPhoto(file, 384);
      // Clean filename as student name
      const cleanName = file.name
        .replace(/\.[^/.]+$/, '')
        .replace(/[_-]+/g, ' ')
        .trim() || `Học trò ${cls.students.length + 1}`;
      cls.students.push({
        id: `stu_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        flowerType: randomFlowerType(),
        photo: photoData,
        stars: 0,
        picked: false,
        absent: false,
      });
    } catch (err) {
      console.error('Error processing image:', file.name, err);
    }
  }

  bulkPhotoInput.value = '';
  persist();
  reloadGarden();
  showBanner('📸', `Đã thêm ${files.length} bông hoa học trò vào vườn!`, false, 2800);
});

// Single student add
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
  const fType = singleFlowerType.value === 'random' ? randomFlowerType() : singleFlowerType.value;
  const photo = pendingSinglePhoto || generateAvatarDataUrl(name, cls.students.length);

  cls.students.push({
    id: `stu_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    flowerType: fType,
    photo,
    stars: 0,
    picked: false,
    absent: false,
  });

  singleStudentName.value = '';
  singlePhotoInput.value = '';
  pendingSinglePhoto = null;
  singlePhotoStatus.textContent = 'Chưa chọn ảnh';
  persist();
  reloadGarden();
});

// Replace existing student's photo
replacePhotoInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file || !replaceTargetStudentId) return;
  const cls = getActiveClass();
  const stu = cls.students.find((s) => s.id === replaceTargetStudentId);
  if (stu) {
    stu.photo = await processUploadedPhoto(file, 384);
    persist();
    reloadGarden();
  }
  replacePhotoInput.value = '';
  replaceTargetStudentId = null;
});

// Export / Import JSON
btnExportData.addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(appData, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `vuon-hoa-3d-lop-hoc.json`;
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
        reloadGarden();
        showBanner('💾', 'Đã nhập dữ liệu lớp học thành công!', false, 2500);
      } else {
        alert('File không đúng định dạng Vườn Hoa 3D.');
      }
    } catch {
      alert('Không thể đọc file JSON này.');
    }
  };
  reader.readAsText(file);
  importDataInput.value = '';
});

// Keyboard shortcut: Space to launch butterflies when drawer & modal are closed
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && winnerModal.classList.contains('hidden') && managerDrawer.classList.contains('hidden')) {
    if (document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'SELECT') {
      e.preventDefault();
      startPicking(sessionRounds.length > 0);
    }
  }
});

// Initial load
reloadGarden();
