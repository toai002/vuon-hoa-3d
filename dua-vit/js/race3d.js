import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const START_Z = 32;
const FINISH_Z = -32;
const RIVER_HALF_W = 16.5;

const DUCK_COLORS = [
  { body: 0xfde047, wing: 0xfacc15, bill: 0xf97316 }, // Classic sunny yellow
  { body: 0xfef08a, wing: 0xfde047, bill: 0xea580c }, // Lemon yellow
  { body: 0x7dd3fc, wing: 0x38bdf8, bill: 0xf97316 }, // Sky blue
  { body: 0xfbcfe8, wing: 0xf472b6, bill: 0xfb923c }, // Cotton pink
  { body: 0x86efac, wing: 0x4ade80, bill: 0xf97316 }, // Mint green
  { body: 0xddd6fe, wing: 0xc084fc, bill: 0xfb923c }, // Lavender
  { body: 0xfed7aa, wing: 0xfb923c, bill: 0xea580c }, // Peach
];

const THEMES = {
  morning: {
    skyTop: '#38bdf8',
    skyMid: '#bae6fd',
    skyBottom: '#fef9c3',
    fogColor: 0xcbeeff,
    fogDensity: 0.0065,
    waterColor: 0x0ea5e9,
    sunColor: 0xfff8e7,
    sunIntensity: 1.75,
    sunPos: [25, 36, 20],
    hemiSky: 0xbae6fd,
    hemiGround: 0x15803d,
    hemiIntensity: 0.95,
    cloudColor: 0xffffff,
    fireflies: false,
    stars: false,
  },
  sunset: {
    skyTop: '#4c1d95',
    skyMid: '#f97316',
    skyBottom: '#fde68a',
    fogColor: 0xfdba74,
    fogDensity: 0.0075,
    waterColor: 0x0284c7,
    sunColor: 0xffa94d,
    sunIntensity: 1.9,
    sunPos: [-28, 14, -20],
    hemiSky: 0xfda4af,
    hemiGround: 0x3f6212,
    hemiIntensity: 0.85,
    cloudColor: 0xffedd5,
    fireflies: false,
    stars: false,
  },
  night: {
    skyTop: '#020617',
    skyMid: '#1e1b4b',
    skyBottom: '#312e81',
    fogColor: 0x17153b,
    fogDensity: 0.009,
    waterColor: 0x0369a1,
    sunColor: 0xc7d2fe,
    sunIntensity: 0.95,
    sunPos: [-16, 28, -18],
    hemiSky: 0x6366f1,
    hemiGround: 0x14532d,
    hemiIntensity: 0.78,
    cloudColor: 0x475569,
    fireflies: true,
    stars: true,
  },
};

export class DuckRace3D {
  constructor(container, { onDuckClick, onDuckSecretSelect, onLeaderChange, onBoost } = {}) {
    this.container = container;
    this.onDuckClick = onDuckClick || (() => {});
    this.onDuckSecretSelect = onDuckSecretSelect || (() => {});
    this.onLeaderChange = onLeaderChange || (() => {});
    this.onBoost = onBoost || (() => {});

    this.scene = new THREE.Scene();
    this.clock = new THREE.Clock();
    this.elapsed = 0;

    // Entities
    this.ducks = new Map(); // studentId -> duckObj
    this.duckHitMeshes = [];
    this.clouds = [];
    this.confetti = [];
    this.splashes = [];
    this.boostParticles = [];
    this.waterTex = null;

    // Camera choreography
    // Front-facing camera right in front of Start Line looking directly at the ducks' faces & student bubbles!
    this.frontCamPos = new THREE.Vector3(0, 5.4, START_Z - 16.5);
    this.frontTarget = new THREE.Vector3(0, 2.3, START_Z);
    this.camLerp = null;
    this.userOverrodeCam = false;
    this.smoothFocusZ = START_Z;
    this._tmpPos = new THREE.Vector3();
    this._tmpTarget = new THREE.Vector3();

    // Race state
    this.isRacing = false;
    this.raceElapsed = 0;
    this.raceDuration = 12;
    this.raceFinishResolve = null;
    this.activeRacers = [];
    this.lastLeaderName = '';

    // Raycaster
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.pointerDownPos = { x: 0, y: 0 };

    this.initRenderer();
    this.initCamera();
    this.initLights();
    this.initEnvironment();
    this.initParticles();
    this.applyTheme('morning');
    this.bindEvents();
    this.animate();
  }

  initRenderer() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.container.appendChild(this.renderer.domElement);
  }

  initCamera() {
    const aspect = this.container.clientWidth / this.container.clientHeight;
    this.camera = new THREE.PerspectiveCamera(48, aspect, 0.1, 260);
    this.camera.position.copy(this.frontCamPos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(this.frontTarget);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.minPolarAngle = 0.18;
    this.controls.minDistance = 5;
    this.controls.maxDistance = 68;
    this.controls.update();

    this.controls.addEventListener('start', () => {
      this.camLerp = null;
      this.userOverrodeCam = true;
    });
  }

  initLights() {
    this.hemiLight = new THREE.HemisphereLight(0xbae6fd, 0x15803d, 0.95);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff8e7, 1.75);
    this.sunLight.position.set(25, 36, 20);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 120;
    const d = 44;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
  }

  createWaterTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(0, 0, 256, 256);

    // Subtle shimmering sunlit ripples
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.35)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    for (let y = 16; y < 256; y += 32) {
      for (let x = 0; x < 256; x += 64) {
        const ox = (y % 64 === 16 ? 0 : 32) + x;
        ctx.beginPath();
        ctx.moveTo(ox, y);
        ctx.quadraticCurveTo(ox + 16, y - 6, ox + 32, y);
        ctx.stroke();
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(6, 22);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  createCheckeredTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const sz = 16;
    for (let y = 0; y < 64; y += sz) {
      for (let x = 0; x < 256; x += sz) {
        ctx.fillStyle = ((x / sz + y / sz) % 2 === 0) ? '#ffffff' : '#0f172a';
        ctx.fillRect(x, y, sz, sz);
      }
    }
    // Center banner text
    ctx.fillStyle = 'rgba(239, 68, 68, 0.92)';
    ctx.beginPath();
    ctx.roundRect(66, 10, 124, 44, 12);
    ctx.fill();
    ctx.font = '800 22px Fredoka, Nunito, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('VẠCH ĐÍCH', 128, 33);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  initEnvironment() {
    // Sky dome
    const skyGeo = new THREE.SphereGeometry(145, 32, 24);
    this.skyMat = new THREE.MeshBasicMaterial({ side: THREE.BackSide, depthWrite: false });
    this.skyMesh = new THREE.Mesh(skyGeo, this.skyMat);
    this.scene.add(this.skyMesh);

    // Sparkling 3D River Surface
    this.waterTex = this.createWaterTexture();
    const waterGeo = new THREE.PlaneGeometry(RIVER_HALF_W * 2 + 2, 120);
    waterGeo.rotateX(-Math.PI / 2);
    this.waterMat = new THREE.MeshStandardMaterial({
      map: this.waterTex,
      color: 0x38bdf8,
      roughness: 0.25,
      metalness: 0.12,
    });
    const water = new THREE.Mesh(waterGeo, this.waterMat);
    water.position.y = 0;
    water.receiveShadow = true;
    this.scene.add(water);

    // Lush Green Riverbanks on Left & Right
    const bankGeo = new THREE.BoxGeometry(36, 2.2, 130);
    const bankMat = new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.9 });
    const leftBank = new THREE.Mesh(bankGeo, bankMat);
    leftBank.position.set(-(RIVER_HALF_W + 18.2), -0.35, 0);
    leftBank.receiveShadow = true;
    this.scene.add(leftBank);

    const rightBank = new THREE.Mesh(bankGeo, bankMat);
    rightBank.position.set(RIVER_HALF_W + 18.2, -0.35, 0);
    rightBank.receiveShadow = true;
    this.scene.add(rightBank);

    // Warm Sandy Shore Strips along both water edges
    const shoreGeo = new THREE.BoxGeometry(1.4, 0.55, 130);
    const shoreMat = new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.85 });
    const shoreL = new THREE.Mesh(shoreGeo, shoreMat);
    shoreL.position.set(-(RIVER_HALF_W + 0.3), 0.2, 0);
    const shoreR = shoreL.clone();
    shoreR.position.x = RIVER_HALF_W + 0.3;
    this.scene.add(shoreL, shoreR);

    // Floating Red & White River Buoys along both banks
    const buoyGeo = new THREE.SphereGeometry(0.35, 12, 10);
    const redMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
    for (let z = START_Z + 4; z >= FINISH_Z - 6; z -= 6.5) {
      const mat = Math.round(z) % 2 === 0 ? redMat : whiteMat;
      const bL = new THREE.Mesh(buoyGeo, mat);
      bL.position.set(-(RIVER_HALF_W - 0.6), 0.12, z);
      const bR = new THREE.Mesh(buoyGeo, mat);
      bR.position.set(RIVER_HALF_W - 0.6, 0.12, z);
      this.scene.add(bL, bR);
    }

    // Start Line Floating Rope & Wooden Gate Posts
    const startRope = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, RIVER_HALF_W * 2, 8),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.5 })
    );
    startRope.rotation.z = Math.PI / 2;
    startRope.position.set(0, 0.15, START_Z - 1.5);
    this.scene.add(startRope);

    // Checkered Finish Archway ("🏁 VẠCH ĐÍCH") at FINISH_Z
    const pillarGeo = new THREE.CylinderGeometry(0.38, 0.45, 7.5, 12);
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 });
    const pLeft = new THREE.Mesh(pillarGeo, pillarMat);
    pLeft.position.set(-RIVER_HALF_W - 0.8, 3.75, FINISH_Z);
    pLeft.castShadow = true;
    const pRight = pLeft.clone();
    pRight.position.x = RIVER_HALF_W + 0.8;
    this.scene.add(pLeft, pRight);

    const bannerGeo = new THREE.BoxGeometry(RIVER_HALF_W * 2 + 2.2, 2.0, 0.35);
    const bannerMat = new THREE.MeshBasicMaterial({ map: this.createCheckeredTexture() });
    const archBanner = new THREE.Mesh(bannerGeo, bannerMat);
    archBanner.position.set(0, 6.7, FINISH_Z);
    this.scene.add(archBanner);

    // Floating checkered finish line strip on the water
    const finishWaterLine = new THREE.Mesh(
      new THREE.PlaneGeometry(RIVER_HALF_W * 2, 1.2),
      new THREE.MeshBasicMaterial({ map: this.createCheckeredTexture(), transparent: true, opacity: 0.85 })
    );
    finishWaterLine.rotation.x = -Math.PI / 2;
    finishWaterLine.position.set(0, 0.04, FINISH_Z);
    this.scene.add(finishWaterLine);

    // Stylized 3D Trees & Bushes lining both riverbanks
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7c4a2d, roughness: 0.9 });
    const pineMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.82, flatShading: true });
    const oakMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.82, flatShading: true });
    const sakuraMat = new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.72, flatShading: true });
    const puffGeo = new THREE.IcosahedronGeometry(1, 1);
    const coneGeo = new THREE.ConeGeometry(1, 1, 7);

    for (let side of [-1, 1]) {
      for (let i = 0; i < 14; i++) {
        const z = START_Z + 12 - i * 6.8 + (Math.random() - 0.5) * 2.2;
        const x = side * (RIVER_HALF_W + 3.2 + (i % 3) * 3.4);
        const tree = new THREE.Group();
        tree.position.set(x, 0.7, z);

        const kind = i % 5 === 0 ? 'sakura' : i % 2 === 0 ? 'oak' : 'pine';
        if (kind === 'pine') {
          const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.35, 2.0, 7), trunkMat);
          trunk.position.y = 1.0;
          tree.add(trunk);
          [
            { y: 2.7, rad: 1.9, h: 2.5 },
            { y: 4.3, rad: 1.45, h: 2.1 },
            { y: 5.7, rad: 0.95, h: 1.7 },
          ].forEach((t) => {
            const c = new THREE.Mesh(coneGeo, pineMat);
            c.scale.set(t.rad, t.h, t.rad);
            c.position.y = t.y;
            c.castShadow = true;
            tree.add(c);
          });
        } else {
          const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.38, 2.8, 7), trunkMat);
          trunk.position.y = 1.4;
          tree.add(trunk);
          const mat = kind === 'sakura' ? sakuraMat : oakMat;
          [
            { x: 0, y: 3.9, z: 0, s: 1.75 },
            { x: 1.0, y: 3.4, z: 0.4, s: 1.25 },
            { x: -1.0, y: 3.5, z: -0.4, s: 1.25 },
          ].forEach((pf) => {
            const m = new THREE.Mesh(puffGeo, mat);
            m.position.set(pf.x, pf.y, pf.z);
            m.scale.setScalar(pf.s);
            m.castShadow = true;
            tree.add(m);
          });
        }
        tree.scale.setScalar(0.85 + (i % 3) * 0.16);
        this.scene.add(tree);
      }
    }

    // Floating decorative lily pads near the edges
    const lilyGeo = new THREE.CircleGeometry(0.65, 16, 0.25, Math.PI * 1.85);
    lilyGeo.rotateX(-Math.PI / 2);
    const lilyMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.7, side: THREE.DoubleSide });
    for (let i = 0; i < 18; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const lily = new THREE.Mesh(lilyGeo, lilyMat);
      lily.position.set(side * (RIVER_HALF_W - 1.5 - Math.random() * 1.6), 0.03, START_Z - Math.random() * 64);
      lily.rotation.y = Math.random() * Math.PI * 2;
      this.scene.add(lily);
    }

    // Stylized Fluffy 3D Clouds
    this.cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
    for (let i = 0; i < 10; i++) {
      const group = new THREE.Group();
      for (let p = 0; p < 3; p++) {
        const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(1.5 + Math.random() * 0.9, 1), this.cloudMat);
        puff.position.set((p - 1) * 1.6, (Math.random() - 0.3) * 0.4, (Math.random() - 0.5) * 0.6);
        group.add(puff);
      }
      group.position.set((Math.random() - 0.5) * 70, 19 + (i % 4) * 2.5, 45 - i * 11);
      group.userData = { speed: 0.6 + (i % 3) * 0.35 };
      this.scene.add(group);
      this.clouds.push(group);
    }
  }

  initParticles() {
    // Night Stars
    const starCount = 300;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.42;
      const r = 105;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi) + 8;
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.starField = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: 0xffffff, size: 0.75, transparent: true, opacity: 0.9 })
    );
    this.starField.visible = false;
    this.scene.add(this.starField);

    // Fireflies / Sunlight Sparkles
    const ffCount = 85;
    const ffPos = new Float32Array(ffCount * 3);
    this.fireflyMeta = [];
    for (let i = 0; i < ffCount; i++) {
      const x = (Math.random() - 0.5) * 34;
      const y = 1.0 + Math.random() * 5.0;
      const z = FINISH_Z + Math.random() * (START_Z - FINISH_Z + 10);
      ffPos[i * 3] = x;
      ffPos[i * 3 + 1] = y;
      ffPos[i * 3 + 2] = z;
      this.fireflyMeta.push({ baseX: x, baseY: y, baseZ: z, phase: Math.random() * Math.PI * 2, speed: 0.7 + Math.random() * 0.8 });
    }
    const ffGeo = new THREE.BufferGeometry();
    ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
    this.fireflyMat = new THREE.PointsMaterial({
      color: 0xfef08a,
      size: 0.3,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.fireflies = new THREE.Points(ffGeo, this.fireflyMat);
    this.scene.add(this.fireflies);
  }

  createSkyTexture(top, mid, bottom) {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, top);
    grad.addColorStop(0.5, mid);
    grad.addColorStop(0.85, bottom);
    grad.addColorStop(1.0, bottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 16, 256);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  applyTheme(themeName) {
    const t = THEMES[themeName] || THEMES.morning;
    if (this.skyMat.map) this.skyMat.map.dispose();
    this.skyMat.map = this.createSkyTexture(t.skyTop, t.skyMid, t.skyBottom);
    this.skyMat.needsUpdate = true;

    this.scene.fog = new THREE.FogExp2(t.fogColor, t.fogDensity);
    this.waterMat.color.setHex(t.waterColor);
    this.sunLight.color.setHex(t.sunColor);
    this.sunLight.intensity = t.sunIntensity;
    this.sunLight.position.set(...t.sunPos);

    this.hemiLight.color.setHex(t.hemiSky);
    this.hemiLight.groundColor.setHex(t.hemiGround);
    this.hemiLight.intensity = t.hemiIntensity;
    this.cloudMat.color.setHex(t.cloudColor);

    this.starField.visible = t.stars;
    this.fireflyMat.size = t.fireflies ? 0.42 : 0.18;
    this.fireflyMat.color.setHex(t.fireflies ? 0xd9f99d : 0xfef9c3);
    this.fireflyMat.opacity = t.fireflies ? 0.95 : 0.45;
  }

  // Create glossy floating soap-bubble sprite containing student photo + name pill!
  createStudentBubbleTexture(student) {
    const canvas = document.createElement('canvas');
    canvas.width = 384;
    canvas.height = 460;
    const ctx = canvas.getContext('2d');
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;

    const drawAll = (img = null) => {
      ctx.clearRect(0, 0, 384, 460);

      const cx = 192;
      const cy = 165;
      const r = 124;

      // 2 Cute tiny rising mini-bubbles connecting duck to main photo bubble
      const minis = [
        { x: 192, y: 428, rad: 14 },
        { x: 184, y: 392, rad: 22 },
      ];
      for (const mb of minis) {
        const g = ctx.createRadialGradient(mb.x - mb.rad * 0.3, mb.y - mb.rad * 0.3, 2, mb.x, mb.y, mb.rad);
        g.addColorStop(0, 'rgba(255,255,255,0.92)');
        g.addColorStop(0.6, 'rgba(186,230,253,0.65)');
        g.addColorStop(1, 'rgba(56,189,248,0.85)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(mb.x, mb.y, mb.rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      // Outer shimmering iridescent soap-bubble halo
      const outerGrad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
      outerGrad.addColorStop(0, '#bae6fd');
      outerGrad.addColorStop(0.5, '#fbcfe8');
      outerGrad.addColorStop(1, '#fef08a');
      ctx.fillStyle = outerGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 10, 0, Math.PI * 2);
      ctx.fill();

      // Circular Student Photo inside the bubble
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r - 2, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      if (img) {
        ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
      } else {
        ctx.fillStyle = '#e0f2fe';
        ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
      if (student.absent) {
        ctx.fillStyle = 'rgba(71, 85, 105, 0.55)';
        ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
      ctx.restore();

      // Glossy soap-bubble specular highlight arc & white rim
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 2, 0, Math.PI * 2);
      ctx.stroke();

      // Crescent glossy bubble reflection top-left
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.beginPath();
      ctx.ellipse(cx - 56, cy - 64, 34, 16, -0.65, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx - 84, cy - 28, 10, 0, Math.PI * 2);
      ctx.fill();

      // Crisp Name Pill tucked neatly right below the bubble
      let bg = 'rgba(255, 255, 255, 0.96)';
      let border = '#38bdf8';
      let textColor = '#0f172a';
      if (student.absent) {
        bg = 'rgba(148, 163, 184, 0.92)';
        border = '#64748b';
        textColor = '#f8fafc';
      } else if (student.picked) {
        bg = 'rgba(254, 243, 199, 0.96)';
        border = '#f59e0b';
        textColor = '#78350f';
      }

      const px = 22, py = 296, pw = 340, ph = 72;
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.roundRect(px, py, pw, ph, 36);
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = border;
      ctx.stroke();

      const prefix = student.absent ? '💤 ' : student.picked ? '🏆 ' : '';
      ctx.font = '800 32px Nunito, sans-serif';
      ctx.fillStyle = textColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${prefix}${student.name}`, cx, py + ph / 2 + 1, pw - 28);

      tex.needsUpdate = true;
    };

    drawAll(null);
    if (student.photo) {
      const img = new Image();
      img.onload = () => drawAll(img);
      img.src = student.photo;
    }
    return tex;
  }

  // Build 3D Rocket Jetpack prop strapped to a duck's back
  createJetpackProp() {
    const group = new THREE.Group();
    const metalMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.72 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35, metalness: 0.2 });
    const nozzleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.6 });
    const flameOuterMat = new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.9 });
    const flameInnerMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });

    const flames = [];
    for (const side of [-1, 1]) {
      // Rocket cylinder
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.62, 10), metalMat);
      tank.position.set(side * 0.2, 0.55, 0.45);
      tank.rotation.x = 0.38;
      group.add(tank);

      // Red nose cap
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.22, 10), redMat);
      cap.position.set(side * 0.2, 0.88, 0.31);
      cap.rotation.x = 0.38;
      group.add(cap);

      // Dark thruster nozzle
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 0.14, 10), nozzleMat);
      nozzle.position.set(side * 0.2, 0.22, 0.59);
      nozzle.rotation.x = 0.38;
      group.add(nozzle);

      // Glowing flame cones
      const fGroup = new THREE.Group();
      fGroup.position.set(side * 0.2, 0.14, 0.64);
      fGroup.rotation.x = Math.PI + 0.38;

      const fOuter = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.68, 8), flameOuterMat);
      fOuter.position.y = 0.34;
      const fInner = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.44, 8), flameInnerMat);
      fInner.position.y = 0.22;
      fGroup.add(fOuter, fInner);
      group.add(fGroup);
      flames.push(fGroup);
    }

    // Center connector bar
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.14), redMat);
    bar.position.set(0, 0.55, 0.42);
    group.add(bar);

    group.visible = false;
    group.scale.setScalar(0.01);
    return { group, flames };
  }

  // Build 3D Cute Mini Fighter Airplane prop carrying the duck!
  createAirplaneProp(colorIdx = 0) {
    const group = new THREE.Group();
    const planeColors = [0xef4444, 0x0ea5e9, 0xa855f7, 0xf97316];
    const mainMat = new THREE.MeshStandardMaterial({
      color: planeColors[colorIdx % planeColors.length],
      roughness: 0.3,
      metalness: 0.25,
    });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.35 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 });
    const propMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4 });

    // Sleek open-cockpit fuselage cradling the duck
    const bodyGeo = new THREE.CylinderGeometry(0.42, 0.3, 1.95, 12);
    bodyGeo.rotateX(Math.PI / 2);
    const fuselage = new THREE.Mesh(bodyGeo, mainMat);
    fuselage.position.set(0, 0.24, 0.05);
    group.add(fuselage);

    // Rounded nose cone facing -Z
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), trimMat);
    nose.scale.set(1, 0.85, 1.15);
    nose.position.set(0, 0.24, -0.95);
    group.add(nose);

    // Swept Main Wings
    const wingGeo = new THREE.BoxGeometry(2.75, 0.09, 0.65);
    const wings = new THREE.Mesh(wingGeo, whiteMat);
    wings.position.set(0, 0.26, -0.18);
    group.add(wings);

    // Wingtip racing stripes
    for (const side of [-1, 1]) {
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.11, 0.68), mainMat);
      tip.position.set(side * 1.2, 0.26, -0.18);
      group.add(tip);
    }

    // Tail fin & horizontal stabilizer
    const vTail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.62, 0.46), trimMat);
    vTail.position.set(0, 0.62, 0.96);
    vTail.rotation.x = -0.25;
    group.add(vTail);

    const hTail = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.07, 0.36), whiteMat);
    hTail.position.set(0, 0.34, 0.96);
    group.add(hTail);

    // Fast-spinning front propeller!
    const propPivot = new THREE.Group();
    propPivot.position.set(0, 0.24, -1.42);
    const blade1 = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.11, 0.04), propMat);
    const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.88, 0.04), propMat);
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.2, 8), mainMat);
    spinner.rotation.x = -Math.PI / 2;
    spinner.position.z = -0.06;
    propPivot.add(blade1, blade2, spinner);
    group.add(propPivot);

    group.visible = false;
    group.scale.setScalar(0.01);
    return { group, propPivot };
  }

  // Build one adorable 3D cartoon duck + floating student photo bubble + booster props
  buildDuckObject(student, lanePos, colorIdx) {
    const root = new THREE.Group();
    root.position.copy(lanePos);

    const pal = DUCK_COLORS[colorIdx % DUCK_COLORS.length];
    const bodyMat = new THREE.MeshStandardMaterial({ color: pal.body, roughness: 0.35, metalness: 0.05 });
    const wingMat = new THREE.MeshStandardMaterial({ color: pal.wing, roughness: 0.35 });
    const billMat = new THREE.MeshStandardMaterial({ color: pal.bill, roughness: 0.4 });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
    const shineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const cheekMat = new THREE.MeshBasicMaterial({ color: 0xfb7185 });

    // Duck Model Group (faces -Z down the river toward Finish Line)
    const model = new THREE.Group();
    root.add(model);

    // Plump Duck Body
    const bodyGeo = new THREE.SphereGeometry(0.64, 18, 14);
    bodyGeo.scale(0.95, 0.72, 1.28);
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.position.set(0, 0.38, 0);
    body.castShadow = true;
    model.add(body);

    // Cute Upturned Tail
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.55, 10), bodyMat);
    tail.position.set(0, 0.62, 0.76);
    tail.rotation.x = 0.78;
    model.add(tail);

    // Round Head
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.45, 18, 14), bodyMat);
    head.position.set(0, 0.96, -0.52);
    head.castShadow = true;
    model.add(head);

    // Cute Little Hair Tuft on top of head
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.25, 6), wingMat);
    tuft.position.set(0, 1.44, -0.5);
    tuft.rotation.x = 0.2;
    model.add(tuft);

    // Bright Orange Duck Bill (facing -Z)
    const billGeo = new THREE.SphereGeometry(0.24, 14, 10);
    billGeo.scale(1.15, 0.48, 1.35);
    const bill = new THREE.Mesh(billGeo, billMat);
    bill.position.set(0, 0.88, -0.96);
    model.add(bill);

    // Glossy Eyes + White Sparkles + Rosy Cheeks
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 10), eyeMat);
      eye.position.set(side * 0.22, 1.04, -0.86);
      model.add(eye);

      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), shineMat);
      shine.position.set(side * 0.24, 1.07, -0.92);
      model.add(shine);

      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), cheekMat);
      cheek.scale.set(1.2, 0.7, 0.5);
      cheek.position.set(side * 0.3, 0.91, -0.82);
      model.add(cheek);
    }

    // Animated Flapping Wings
    const wingGeo = new THREE.SphereGeometry(0.32, 12, 10);
    wingGeo.scale(0.35, 0.72, 1.35);

    const leftWingPivot = new THREE.Group();
    leftWingPivot.position.set(-0.56, 0.48, -0.02);
    const lWing = new THREE.Mesh(wingGeo, wingMat);
    lWing.position.set(-0.08, -0.04, 0.08);
    leftWingPivot.add(lWing);
    model.add(leftWingPivot);

    const rightWingPivot = new THREE.Group();
    rightWingPivot.position.set(0.56, 0.48, -0.02);
    const rWing = new THREE.Mesh(wingGeo, wingMat);
    rWing.position.set(0.08, -0.04, 0.08);
    rightWingPivot.add(rWing);
    model.add(rightWingPivot);

    // Attach hidden 3D Booster Props (Jetpack & Mini Airplane) directly to the duck model
    const jetpack = this.createJetpackProp();
    model.add(jetpack.group);
    const airplane = this.createAirplaneProp(colorIdx);
    model.add(airplane.group);

    // Floating Glossy Bubble with Student Face & Name above the duck!
    const bubbleTex = this.createStudentBubbleTexture(student);
    const bubbleMat = new THREE.SpriteMaterial({ map: bubbleTex, transparent: true, depthTest: false });
    const bubbleSprite = new THREE.Sprite(bubbleMat);
    bubbleSprite.scale.set(2.55, 3.05, 1);
    bubbleSprite.position.set(0, 3.05, -0.2);
    bubbleSprite.renderOrder = 6;
    bubbleSprite.userData.studentId = student.id;
    root.add(bubbleSprite);

    // Click hitbox covering duck & bubble
    const hitbox = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.0, 4.2, 8),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitbox.position.set(0, 2.0, -0.1);
    hitbox.userData.studentId = student.id;
    root.add(hitbox);

    this.scene.add(root);
    this.duckHitMeshes.push(hitbox);

    const duckObj = {
      id: student.id,
      student,
      root,
      model,
      bodyMat,
      leftWingPivot,
      rightWingPivot,
      bubbleSprite,
      jetpack,
      airplane,
      startPos: lanePos.clone(),
      bobPhase: Math.random() * Math.PI * 2,
      swimPhase: Math.random() * Math.PI * 2,
      wingPhase: Math.random() * Math.PI * 2,
      splashAcc: 0,
      boostParticleAcc: 0,
      // Smooth race physics & booster state
      inRace: false,
      progress: 0,
      vel: 0,
      altitude: 0,
      smoothPitch: 0,
      smoothRoll: 0,
      targetRank: 999,
      waveA: 1.5 + Math.random() * 1.4,
      waveB: 3.1 + Math.random() * 1.8,
      phaseA: Math.random() * Math.PI * 2,
      phaseB: Math.random() * Math.PI * 2,
      boostIntensity: 0,
      activeProp: null, // null | 'jetpack' | 'plane'
      propScale: 0.01,
      plannedBoost: null, // { kind, startU, endU, fired }
    };

    this.applyDuckVisualState(duckObj);
    return duckObj;
  }

  applyDuckVisualState(d) {
    const s = d.student;
    if (d.bubbleSprite.material.map) d.bubbleSprite.material.map.dispose();
    d.bubbleSprite.material.map = this.createStudentBubbleTexture(s);
    d.bubbleSprite.material.needsUpdate = true;

    if (s.absent) {
      d.root.scale.setScalar(0.8);
      d.bodyMat.opacity = 0.45;
      d.bodyMat.transparent = true;
    } else {
      d.root.scale.setScalar(1.0);
      d.bodyMat.opacity = 1.0;
      d.bodyMat.transparent = false;
    }
  }

  // Line up all students neatly across the wide river starting gate (supports up to 35+ ducks cleanly!)
  setStudents(students) {
    for (const d of this.ducks.values()) {
      this.scene.remove(d.root);
    }
    this.ducks.clear();
    this.duckHitMeshes = [];
    this.isRacing = false;

    const count = students.length;
    if (count === 0) return;

    const maxPerRow = count > 24 ? 12 : 12;
    const rows = Math.ceil(count / maxPerRow);
    const bubbleScale = count > 24 ? { w: 2.2, h: 2.65 } : { w: 2.55, h: 3.05 };

    students.forEach((stu, i) => {
      const row = Math.floor(i / maxPerRow);
      const col = i % maxPerRow;
      const inThisRow = row === rows - 1 ? count - row * maxPerRow : maxPerRow;
      const usableW = RIVER_HALF_W * 1.84;
      const x = inThisRow === 1 ? 0 : -usableW / 2 + (col / (inThisRow - 1)) * usableW;
      const z = START_Z + row * 3.2;

      const duckObj = this.buildDuckObject(stu, new THREE.Vector3(x, 0, z), i);
      duckObj.bubbleSprite.scale.set(bubbleScale.w, bubbleScale.h, 1);
      this.ducks.set(stu.id, duckObj);
    });

    // Adjust Front-Facing Camera distance cleanly so ALL ducks (up to 35+) & bubbles fit in frame!
    const spread = Math.min(count, maxPerRow);
    const frontDist = Math.max(16.5, spread * 1.62 + (rows - 1) * 1.8);
    this.frontCamPos.set(0, 5.4 + rows * 0.95, START_Z - frontDist);
    this.frontTarget.set(0, 2.35, START_Z + (rows - 1) * 1.45);
    this.focusFrontView(true);
  }

  updateStudentVisual(student) {
    const d = this.ducks.get(student.id);
    if (!d) return;
    d.student = student;
    this.applyDuckVisualState(d);
  }

  resetDucksToStart() {
    this.isRacing = false;
    for (const d of this.ducks.values()) {
      d.root.position.copy(d.startPos);
      d.model.position.set(0, 0, 0);
      d.model.rotation.set(0, 0, 0);
      d.inRace = false;
      d.progress = 0;
      d.vel = 0;
      d.altitude = 0;
      d.smoothPitch = 0;
      d.smoothRoll = 0;
      d.boostIntensity = 0;
      d.activeProp = null;
      d.plannedBoost = null;
      d.propScale = 0.01;
      d.jetpack.group.visible = false;
      d.jetpack.group.scale.setScalar(0.01);
      d.airplane.group.visible = false;
      d.airplane.group.scale.setScalar(0.01);
    }
    this.focusFrontView(false);
  }

  // Snap or smoothly glide to Front-Facing camera (góc quay trực diện!)
  focusFrontView(instant = false) {
    this.userOverrodeCam = false;
    if (instant) {
      this.camLerp = null;
      this.camera.position.copy(this.frontCamPos);
      this.controls.target.copy(this.frontTarget);
      this.controls.update();
    } else {
      this.camLerp = {
        pos: this.frontCamPos.clone(),
        target: this.frontTarget.clone(),
        speed: 3.4,
      };
    }
  }

  // Smoothly glide to Panoramic Overview camera (góc toàn cảnh!)
  focusOverviewView() {
    this.userOverrodeCam = false;
    this.camLerp = {
      pos: new THREE.Vector3(24, 21, 14),
      target: new THREE.Vector3(0, 1.5, 0),
      speed: 2.6,
    };
  }

  spawnSplash(position) {
    const geo = new THREE.RingGeometry(0.18, 0.34, 12);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(position.x, 0.05, position.z + 0.65);
    this.scene.add(mesh);
    this.splashes.push({ mesh, life: 0.65, maxLife: 0.65 });
  }

  spawnFinishConfetti() {
    const palette = [0xf43f5e, 0xfbbf24, 0x34d399, 0x38bdf8, 0xa855f7, 0xfb923c];
    const pieceGeo = new THREE.PlaneGeometry(0.24, 0.16);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 45; i++) {
        const mat = new THREE.MeshBasicMaterial({ color: palette[i % palette.length], side: THREE.DoubleSide });
        const mesh = new THREE.Mesh(pieceGeo, mat);
        mesh.position.set(side * (RIVER_HALF_W - 1), 6.2, FINISH_Z);
        const vel = new THREE.Vector3(
          -side * (2.5 + Math.random() * 6.5),
          3.0 + Math.random() * 5.2,
          (Math.random() - 0.5) * 6.0
        );
        this.scene.add(mesh);
        this.confetti.push({
          mesh,
          vel,
          rotVel: new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8),
          life: 3.2 + Math.random() * 1.4,
        });
      }
    }
  }

  spawnBoostParticle(position, kind) {
    if (kind === 'jetpack') {
      // Glowing fire spark + soft smoke puff
      const isFire = Math.random() < 0.65;
      const col = isFire ? (Math.random() < 0.5 ? 0xf97316 : 0xfef08a) : 0xf1f5f9;
      const geo = new THREE.SphereGeometry(isFire ? 0.14 : 0.2, 6, 6);
      const mat = new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: isFire ? 0.95 : 0.6,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(
        position.x + (Math.random() - 0.5) * 0.45,
        position.y + 0.35 + Math.random() * 0.2,
        position.z + 0.85
      );
      this.scene.add(mesh);
      this.boostParticles.push({
        mesh,
        vel: new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.5 + Math.random() * 0.8, 2.8 + Math.random() * 1.5),
        life: 0.48,
        maxLife: 0.48,
        grow: isFire ? 0.5 : 2.2,
      });
    } else {
      // Wingtip sparkling wind trails for the Mini Airplane
      for (const side of [-1, 1]) {
        const geo = new THREE.OctahedronGeometry(0.11, 0);
        const mat = new THREE.MeshBasicMaterial({
          color: Math.random() < 0.5 ? 0xe0f2fe : 0xfef08a,
          transparent: true,
          opacity: 0.9,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(position.x + side * 1.25, position.y + 0.28, position.z + 0.2);
        this.scene.add(mesh);
        this.boostParticles.push({
          mesh,
          vel: new THREE.Vector3(side * 0.3, 0.15, 2.6),
          life: 0.45,
          maxLife: 0.45,
          grow: 0.3,
        });
      }
    }
  }

  // Start the 3D Duck Race with silky-smooth physics & exciting Jetpack / Airplane boosters!
  startRace(racerIds, orderedWinnerIds, durationSec = 12) {
    this.resetDucksToStart();
    this.raceDuration = durationSec;
    this.raceElapsed = 0;
    this.lastLeaderName = '';
    this.userOverrodeCam = false;
    this.smoothFocusZ = START_Z;
    this.camLerp = null;

    this.activeRacers = [];
    const winnerRankMap = new Map();
    orderedWinnerIds.forEach((id, idx) => winnerRankMap.set(id, idx + 1));

    const nonWinners = [];
    let nonWinIdx = 0;
    for (const id of racerIds) {
      const d = this.ducks.get(id);
      if (!d) continue;
      d.inRace = true;
      d.progress = 0;
      d.vel = 0.02;
      d.altitude = 0;
      d.activeProp = null;
      d.plannedBoost = null;
      d.waveA = 1.4 + Math.random() * 1.4;
      d.waveB = 2.6 + Math.random() * 1.6;
      d.phaseA = Math.random() * Math.PI * 2;
      d.phaseB = Math.random() * Math.PI * 2;
      d.targetRank = winnerRankMap.has(id) ? winnerRankMap.get(id) : 100 + nonWinIdx++;

      if (d.targetRank === 1) {
        d.finalProgress = 1.015;
        // Winner gets an epic Jetpack or Mini Airplane boost in the final stretch!
        d.plannedBoost = {
          kind: Math.random() < 0.5 ? 'jetpack' : 'plane',
          startU: 0.62,
          endU: 1.02,
          fired: false,
        };
      } else if (d.targetRank === 2) {
        d.finalProgress = 0.965;
        d.plannedBoost = {
          kind: Math.random() < 0.5 ? 'plane' : 'jetpack',
          startU: 0.68,
          endU: 1.02,
          fired: false,
        };
      } else if (d.targetRank === 3) {
        d.finalProgress = 0.932;
      } else {
        d.finalProgress = 0.72 + Math.random() * 0.175;
        nonWinners.push(d);
      }
      this.activeRacers.push(d);
    }

    // Give 2 random non-winning ducks a fun mid-race boost overtake so the race is full of surprises!
    const shuffledMid = [...nonWinners].sort(() => Math.random() - 0.5);
    shuffledMid.slice(0, 2).forEach((d, idx) => {
      d.plannedBoost = {
        kind: idx === 0 ? 'jetpack' : 'plane',
        startU: idx === 0 ? 0.22 : 0.40,
        endU: idx === 0 ? 0.42 : 0.58,
        fired: false,
      };
    });

    this.isRacing = true;
    return new Promise((resolve) => {
      this.raceFinishResolve = resolve;
    });
  }

  bindEvents() {
    window.addEventListener('resize', () => {
      const w = this.container.clientWidth;
      const h = this.container.clientHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    });

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', (e) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
    });

    dom.addEventListener('pointerup', (e) => {
      if (this.isRacing) return;
      const moved = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      if (moved > 6) return;

      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObjects(this.duckHitMeshes, false);
      if (hits.length > 0) {
        const studentId = hits[0].object.userData.studentId;
        if (studentId) {
          if (e.button === 2 || e.shiftKey) {
            this.onDuckSecretSelect(studentId);
          } else if (e.button === 0) {
            this.onDuckClick(studentId);
          }
        }
      }
    });

    dom.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  animate = () => {
    requestAnimationFrame(this.animate);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.elapsed += dt;

    // Scroll shimmering river water gently downstream
    if (this.waterTex) {
      this.waterTex.offset.y -= dt * 0.42;
    }

    // Drift clouds
    for (const c of this.clouds) {
      c.position.x += c.userData.speed * dt;
      if (c.position.x > 46) c.position.x = -46;
    }

    // Animate fireflies / sparkles
    const ffAttr = this.fireflies.geometry.attributes.position;
    for (let i = 0; i < this.fireflyMeta.length; i++) {
      const m = this.fireflyMeta[i];
      ffAttr.setXYZ(
        i,
        m.baseX + Math.sin(this.elapsed * m.speed + m.phase) * 0.7,
        m.baseY + Math.cos(this.elapsed * m.speed * 1.1 + m.phase) * 0.45,
        m.baseZ + Math.cos(this.elapsed * m.speed * 0.9 + m.phase) * 0.7
      );
    }
    ffAttr.needsUpdate = true;

    // Animate all ducks (idle bobbing OR active swimming race!)
    let leadDuck = null;
    let avgRaceZ = START_Z;

    if (this.isRacing) {
      this.raceElapsed += dt;
      const u = Math.min(1, this.raceElapsed / this.raceDuration);

      // Silky-smooth continuous velocity integration (zero stutter, zero backward clamping!)
      const finalBlend = THREE.MathUtils.smoothstep(u, 0.52, 1.0);
      const baseRate = 1.0 / this.raceDuration;
      let sumZ = 0;

      for (const d of this.activeRacers) {
        // Check planned Jetpack / Airplane prop activation
        let boostExtra = 0;
        if (d.plannedBoost) {
          const pb = d.plannedBoost;
          if (u >= pb.startU && u <= pb.endU) {
            if (!pb.fired) {
              pb.fired = true;
              d.activeProp = pb.kind;
              this.onBoost(d.student.name, pb.kind);
            }
            boostExtra = 0.045;
          } else if (u > pb.endU && d.activeProp) {
            d.activeProp = null;
          }
        }

        // Smooth desired reference trajectory with gentle mid-race overtakes
        const midEnvelope = Math.sin(u * Math.PI);
        const surge =
          (Math.sin(u * Math.PI * d.waveA + d.phaseA) * 0.065 +
            Math.cos(u * Math.PI * d.waveB + d.phaseB) * 0.038) *
          midEnvelope;

        const idealProgress = u * THREE.MathUtils.lerp(0.9, d.finalProgress, finalBlend) + surge + boostExtra;
        // Proportional velocity controller ensures duck ALWAYS glides forward smoothly!
        const error = idealProgress - d.progress;
        const rawDesiredVel = baseRate * 0.92 + error * 2.4;
        const clampedVel = THREE.MathUtils.clamp(rawDesiredVel, baseRate * 0.28, baseRate * 2.35);

        const velAlpha = 1 - Math.exp(-5.2 * dt);
        d.vel = THREE.MathUtils.lerp(d.vel, clampedVel, velAlpha);
        d.progress = Math.min(1.03, d.progress + d.vel * dt);
        d.boostIntensity = THREE.MathUtils.clamp(d.vel / baseRate, 0.45, 2.3);

        const newZ = THREE.MathUtils.lerp(d.startPos.z, FINISH_Z, d.progress);
        d.root.position.z = newZ;
        // Smooth gentle side-to-side swim weave
        const targetX = d.startPos.x + Math.sin(this.elapsed * 2.1 + d.bobPhase) * 0.26;
        d.root.position.x = THREE.MathUtils.lerp(d.root.position.x, targetX, 1 - Math.exp(-5 * dt));
        sumZ += newZ;

        if (!leadDuck || newZ < leadDuck.root.position.z) {
          leadDuck = d;
        }

        // Water splashes when swimming on water; fire/wind trails when boosting!
        if (d.activeProp) {
          d.boostParticleAcc += dt;
          if (d.boostParticleAcc > 0.055) {
            d.boostParticleAcc = 0;
            this.spawnBoostParticle(
              new THREE.Vector3(d.root.position.x, d.altitude, d.root.position.z),
              d.activeProp
            );
          }
        } else {
          d.splashAcc += dt * d.boostIntensity;
          if (d.splashAcc > 0.24) {
            d.splashAcc = 0;
            this.spawnSplash(d.root.position);
          }
        }
      }

      if (this.activeRacers.length > 0) {
        avgRaceZ = sumZ / this.activeRacers.length;
      }

      if (leadDuck && leadDuck.student.name !== this.lastLeaderName) {
        this.lastLeaderName = leadDuck.student.name;
        this.onLeaderChange(leadDuck.student.name);
      }

      // CINEMATIC CAMERA TRANSITION:
      // Starts at front-facing view (u=0) -> smoothly sweeps into panoramic overview (góc toàn cảnh)
      // following the pack down the river!
      if (!this.userOverrodeCam && leadDuck) {
        const overviewBlend = THREE.MathUtils.smoothstep(u, 0.0, 0.26);
        const leadZ = leadDuck.root.position.z;
        const targetFocusZ = THREE.MathUtils.lerp(avgRaceZ, leadZ, 0.58);
        this.smoothFocusZ = THREE.MathUtils.lerp(this.smoothFocusZ, targetFocusZ, 1 - Math.exp(-3.5 * dt));

        // Panoramic overview camera: elevated diagonal bird's-eye angle showing the entire river & pack!
        const overviewPos = new THREE.Vector3(21.5, 19.0, this.smoothFocusZ + 18.5);
        const overviewTarget = new THREE.Vector3(0, 1.6, this.smoothFocusZ - 6.0);

        this._tmpPos.lerpVectors(this.frontCamPos, overviewPos, overviewBlend);
        this._tmpTarget.lerpVectors(this.frontTarget, overviewTarget, overviewBlend);

        const posAlpha = 1 - Math.exp(-3.0 * dt);
        const tgtAlpha = 1 - Math.exp(-4.0 * dt);
        this.camera.position.lerp(this._tmpPos, posAlpha);
        this.controls.target.lerp(this._tmpTarget, tgtAlpha);
      }

      // Race finished!
      if (u >= 1) {
        this.isRacing = false;
        this.spawnFinishConfetti();
        if (leadDuck && !this.userOverrodeCam) {
          const lp = leadDuck.root.position;
          this.camLerp = {
            pos: new THREE.Vector3(lp.x * 0.5, 5.2, lp.z - 9.5),
            target: new THREE.Vector3(lp.x, 2.2, lp.z),
            speed: 3.2,
          };
        }
        if (this.raceFinishResolve) {
          const done = this.raceFinishResolve;
          this.raceFinishResolve = null;
          done();
        }
      }
    }

    // Smooth duck bobbing, waddling, wing-flapping, and Jetpack / Mini Airplane prop animation
    const smoothK = 1 - Math.exp(-7.5 * dt);
    for (const d of this.ducks.values()) {
      const racingNow = d.inRace && this.isRacing;
      const targetAlt = d.activeProp === 'plane' ? 1.35 : d.activeProp === 'jetpack' ? 0.58 : 0;
      d.altitude = THREE.MathUtils.lerp(d.altitude, targetAlt, 1 - Math.exp(-4.8 * dt));

      // Smoothly scale active booster prop in/out
      const wantJet = d.activeProp === 'jetpack';
      const wantPlane = d.activeProp === 'plane';
      if (wantJet) {
        d.jetpack.group.visible = true;
        d.propScale = THREE.MathUtils.lerp(d.propScale, 1.0, 1 - Math.exp(-9 * dt));
        d.jetpack.group.scale.setScalar(d.propScale);
        // Flicker rocket flames lively
        for (const f of d.jetpack.flames) {
          const fl = 0.8 + Math.sin(this.elapsed * 42 + d.bobPhase) * 0.35;
          f.scale.set(1, fl, 1);
        }
      } else if (d.jetpack.group.visible) {
        const s = THREE.MathUtils.lerp(d.jetpack.group.scale.x, 0.01, 1 - Math.exp(-10 * dt));
        d.jetpack.group.scale.setScalar(s);
        if (s < 0.04) d.jetpack.group.visible = false;
      }

      if (wantPlane) {
        d.airplane.group.visible = true;
        d.propScale = THREE.MathUtils.lerp(d.propScale, 1.0, 1 - Math.exp(-9 * dt));
        d.airplane.group.scale.setScalar(d.propScale);
        // Fast-spinning propeller!
        d.airplane.propPivot.rotation.z += dt * 36;
      } else if (d.airplane.group.visible) {
        const s = THREE.MathUtils.lerp(d.airplane.group.scale.x, 0.01, 1 - Math.exp(-10 * dt));
        d.airplane.group.scale.setScalar(s);
        if (s < 0.04) d.airplane.group.visible = false;
      }

      // Accumulate swim & wing phases incrementally (NEVER multiply elapsed * variableRate -> zero phase jitter!)
      const swimRate = racingNow ? (3.8 + Math.min(d.boostIntensity, 1.5) * 1.4) : 1.9;
      d.swimPhase += dt * swimRate;

      const wingRate = racingNow ? (8.5 + Math.min(d.boostIntensity, 1.5) * 3.0) : 2.1;
      d.wingPhase += dt * wingRate;

      const bobAmp = d.activeProp ? 0.055 : racingNow ? 0.065 : 0.045;
      const bob = Math.sin(d.swimPhase) * bobAmp;
      d.model.position.y = d.altitude + bob;

      const targetRoll = d.activeProp === 'plane'
        ? Math.sin(d.swimPhase * 0.55) * 0.11
        : Math.sin(d.swimPhase * 0.65) * (racingNow ? 0.065 : 0.03);
      const targetPitch = d.activeProp === 'jetpack' ? -0.2 : d.activeProp === 'plane' ? -0.08 : racingNow ? -0.05 : 0;

      d.smoothRoll = THREE.MathUtils.lerp(d.smoothRoll, targetRoll, smoothK);
      d.smoothPitch = THREE.MathUtils.lerp(d.smoothPitch, targetPitch, smoothK);
      d.model.rotation.z = d.smoothRoll;
      d.model.rotation.x = d.smoothPitch;

      // Smooth wing flap!
      const flap = racingNow
        ? 0.18 + Math.abs(Math.sin(d.wingPhase)) * 0.45
        : 0.06 + Math.sin(d.wingPhase) * 0.05;
      d.leftWingPivot.rotation.z = flap;
      d.rightWingPivot.rotation.z = -flap;

      // Bubble rises smoothly along with the flying duck!
      d.bubbleSprite.position.y = 3.05 + d.altitude + Math.sin(this.elapsed * 2.0 + d.bobPhase) * 0.07;
    }

    // Update boost fire/smoke/wind particles
    for (let i = this.boostParticles.length - 1; i >= 0; i--) {
      const bp = this.boostParticles[i];
      bp.life -= dt;
      const ratio = Math.max(0, bp.life / bp.maxLife);
      bp.mesh.position.addScaledVector(bp.vel, dt);
      bp.mesh.scale.setScalar(0.5 + (1 - ratio) * bp.grow);
      bp.mesh.material.opacity = ratio * 0.9;
      if (bp.life <= 0) {
        this.scene.remove(bp.mesh);
        bp.mesh.geometry.dispose();
        bp.mesh.material.dispose();
        this.boostParticles.splice(i, 1);
      }
    }

    // Update water splashes
    for (let i = this.splashes.length - 1; i >= 0; i--) {
      const sp = this.splashes[i];
      sp.life -= dt;
      const ratio = Math.max(0, sp.life / sp.maxLife);
      const grow = 1 + (1 - ratio) * 2.2;
      sp.mesh.scale.setScalar(grow);
      sp.mesh.material.opacity = ratio * 0.65;
      if (sp.life <= 0) {
        this.scene.remove(sp.mesh);
        sp.mesh.geometry.dispose();
        sp.mesh.material.dispose();
        this.splashes.splice(i, 1);
      }
    }

    // Update 3D Confetti
    for (let i = this.confetti.length - 1; i >= 0; i--) {
      const p = this.confetti[i];
      p.life -= dt;
      p.vel.y -= 6.5 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.rotVel.x * dt;
      p.mesh.rotation.y += p.rotVel.y * dt;
      p.mesh.rotation.z += p.rotVel.z * dt;
      if (p.mesh.position.y < 0.06) {
        p.mesh.position.y = 0.06;
        p.vel.multiplyScalar(0.5);
      }
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        p.mesh.material.dispose();
        this.confetti.splice(i, 1);
      }
    }

    // Smooth camera lerp
    if (this.camLerp) {
      const alpha = 1 - Math.exp(-this.camLerp.speed * dt);
      this.camera.position.lerp(this.camLerp.pos, alpha);
      this.controls.target.lerp(this.camLerp.target, alpha);
      if (
        this.camera.position.distanceTo(this.camLerp.pos) < 0.06 &&
        this.controls.target.distanceTo(this.camLerp.target) < 0.06
      ) {
        this.camLerp = null;
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };
}
