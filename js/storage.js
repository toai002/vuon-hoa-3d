// Multi-class storage, default demo students, and automatic circular photo cropper

const STORAGE_KEY = 'vuon_hoa_3d_data_v1';

export const FLOWER_TYPES = {
  sunflower: { id: 'sunflower', label: '🌻 Hướng dương', petalColor: '#fbbf24', innerColor: '#f59e0b' },
  daisy:     { id: 'daisy',     label: '🌼 Hoa cúc',      petalColor: '#ffffff', innerColor: '#fef08a' },
  tulip:     { id: 'tulip',     label: '🌷 Hoa tulip',    petalColor: '#fb7185', innerColor: '#f43f5e' },
  rose:      { id: 'rose',      label: '🌹 Hoa hồng',     petalColor: '#ec4899', innerColor: '#db2777' },
  sakura:    { id: 'sakura',    label: '🌸 Hoa anh đào',  petalColor: '#fbcfe8', innerColor: '#f9a8d4' },
};

export const FLOWER_TYPE_KEYS = Object.keys(FLOWER_TYPES);

export function randomFlowerType() {
  return FLOWER_TYPE_KEYS[Math.floor(Math.random() * FLOWER_TYPE_KEYS.length)];
}

// Generate a charming illustrated circular face avatar for demo / students without photos
export function generateAvatarDataUrl(name, seedIndex = 0) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const bgPalettes = [
    ['#fef08a', '#fde047'],
    ['#bae6fd', '#7dd3fc'],
    ['#fbcfe8', '#f9a8d4'],
    ['#bbf7d0', '#86efac'],
    ['#ddd6fe', '#c4b5fd'],
    ['#fed7aa', '#fdba74'],
  ];
  const hairColors = ['#3b2f2f', '#1f2937', '#5c3a21', '#4a2c2a', '#2c1e1e'];
  const skinTones = ['#ffe0bd', '#fcd5b5', '#f5cba7', '#ffdbac'];

  const pal = bgPalettes[seedIndex % bgPalettes.length];
  const hair = hairColors[seedIndex % hairColors.length];
  const skin = skinTones[seedIndex % skinTones.length];
  const isGirl = seedIndex % 2 === 0;

  // Soft radial background
  const grad = ctx.createRadialGradient(128, 110, 20, 128, 128, 130);
  grad.addColorStop(0, pal[0]);
  grad.addColorStop(1, pal[1]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Back hair for girls
  if (isGirl) {
    ctx.fillStyle = hair;
    ctx.beginPath();
    ctx.arc(128, 132, 74, 0, Math.PI * 2);
    ctx.fill();
    // Pigtails
    ctx.beginPath();
    ctx.arc(58, 148, 28, 0, Math.PI * 2);
    ctx.arc(198, 148, 28, 0, Math.PI * 2);
    ctx.fill();
  }

  // Shoulders / uniform collar
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(128, 245, 78, 52, 0, Math.PI, Math.PI * 2);
  ctx.fill();
  // Cute red scarf / tie
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.moveTo(108, 200);
  ctx.lineTo(148, 200);
  ctx.lineTo(128, 232);
  ctx.closePath();
  ctx.fill();

  // Ears
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(64, 138, 14, 0, Math.PI * 2);
  ctx.arc(192, 138, 14, 0, Math.PI * 2);
  ctx.fill();

  // Face
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(128, 134, 62, 0, Math.PI * 2);
  ctx.fill();

  // Top hair bangs
  ctx.fillStyle = hair;
  ctx.beginPath();
  ctx.arc(128, 116, 63, Math.PI * 1.05, Math.PI * 1.95);
  ctx.quadraticCurveTo(165, 112, 128, 102);
  ctx.quadraticCurveTo(92, 112, 66, 110);
  ctx.fill();

  // Rosy cheeks
  ctx.fillStyle = 'rgba(244, 114, 182, 0.35)';
  ctx.beginPath();
  ctx.ellipse(94, 148, 13, 8, 0, 0, Math.PI * 2);
  ctx.ellipse(162, 148, 13, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Eyes
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(105, 134, 8, 0, Math.PI * 2);
  ctx.arc(151, 134, 8, 0, Math.PI * 2);
  ctx.fill();

  // Eye sparkles
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(108, 131, 3, 0, Math.PI * 2);
  ctx.arc(154, 131, 3, 0, Math.PI * 2);
  ctx.fill();

  // Happy smile
  ctx.strokeStyle = '#991b1b';
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(128, 148, 18, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  // Small initials badge in corner? No, keep face super clean!
  return canvas.toDataURL('image/jpeg', 0.86);
}

// Crop any uploaded image to a clean 384x384 square portrait (centered) for sharp display
export function processUploadedPhoto(file, size = 384) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');

        // Center crop (slightly biased toward top-center for human faces)
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = Math.max(0, (img.height - minSide) * 0.3);

        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

const DEMO_NAMES_30 = [
  'Minh Anh', 'Gia Bảo', 'Khánh Linh', 'Đức Huy', 'Thảo Vy', 'Tuấn Kiệt',
  'Ngọc Hân', 'Hoàng Nam', 'Bảo Trâm', 'Quang Minh', 'Hà My', 'Trọng Nghĩa',
  'Phương Nhi', 'Anh Khoa', 'Thanh Trúc', 'Nhật Minh', 'Yến Nhi', 'Hải Đăng',
  'Tường Vy', 'Gia Huy', 'Mai Phương', 'Minh Quân', 'Kim Ngân', 'Bảo Long',
  'Khả Hân', 'Tiến Đạt', 'Ngọc Diệp', 'Chí Thiện', 'Lan Anh', 'Việt Hoàng',
];

export function createDemoStudents(count = 30) {
  return DEMO_NAMES_30.slice(0, count).map((name, idx) => ({
    id: `stu_demo_${idx}_${Date.now()}`,
    name,
    flowerType: FLOWER_TYPE_KEYS[idx % FLOWER_TYPE_KEYS.length],
    photo: generateAvatarDataUrl(name, idx),
    stars: 0,
    picked: false,
    absent: false,
  }));
}

function createDefaultState() {
  const students = createDemoStudents(30);

  const defaultClassId = 'cls_default_5a';
  return {
    activeClassId: defaultClassId,
    classes: [
      {
        id: defaultClassId,
        name: 'Lớp 5A (Mẫu)',
        students,
      },
    ],
  };
}

export function loadAppData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const def = createDefaultState();
      saveAppData(def);
      return def;
    }
    const parsed = JSON.parse(raw);
    if (!parsed.classes || !parsed.classes.length) {
      return createDefaultState();
    }
    // Auto-upgrade the untouched 12-student default sample class to 30 flowers
    const defaultCls = parsed.classes.find((c) => c.id === 'cls_default_5a');
    if (defaultCls && defaultCls.students.length === 12 && defaultCls.name === 'Lớp 5A (Mẫu)') {
      const existingNames = new Set(defaultCls.students.map((s) => s.name));
      const extra = DEMO_NAMES_30.filter((n) => !existingNames.has(n)).slice(0, 18);
      extra.forEach((name, i) => {
        const idx = 12 + i;
        defaultCls.students.push({
          id: `stu_demo_ext_${idx}_${Date.now()}`,
          name,
          flowerType: FLOWER_TYPE_KEYS[idx % FLOWER_TYPE_KEYS.length],
          photo: generateAvatarDataUrl(name, idx),
          stars: 0,
          picked: false,
          absent: false,
        });
      });
      saveAppData(parsed);
    }
    return parsed;
  } catch (err) {
    console.warn('Could not load saved data, creating default:', err);
    return createDefaultState();
  }
}

export function saveAppData(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch (err) {
    console.error('LocalStorage quota exceeded:', err);
    return false;
  }
}
