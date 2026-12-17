import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { FLOWER_TYPES } from './storage.js';

const BUTTERFLY_PALETTES = [
  { name: 'Monarch',     primary: '#fb923c', secondary: '#ea580c', accent: '#fef08a', edge: '#1e1b4b' },
  { name: 'Morpho',      primary: '#38bdf8', secondary: '#2563eb', accent: '#e0f2fe', edge: '#0f172a' },
  { name: 'Swallowtail', primary: '#fde047', secondary: '#eab308', accent: '#fffbeb', edge: '#27272a' },
  { name: 'Sakura',      primary: '#f472b6', secondary: '#db2777', accent: '#fce7f3', edge: '#4c0519' },
  { name: 'Emerald',     primary: '#34d399', secondary: '#059669', accent: '#d1fae5', edge: '#064e3b' },
];

const THEMES = {
  morning: {
    skyTop: '#38bdf8',
    skyMid: '#bae6fd',
    skyBottom: '#fef9c3',
    fogColor: 0xcbeeff,
    fogDensity: 0.011,
    sunColor: 0xfff8e7,
    sunIntensity: 1.75,
    sunPos: [18, 28, 16],
    hemiSky: 0xbae6fd,
    hemiGround: 0x4d7c0f,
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
    fogDensity: 0.013,
    sunColor: 0xffa94d,
    sunIntensity: 1.9,
    sunPos: [-24, 12, -16],
    hemiSky: 0xfda4af,
    hemiGround: 0x3f6212,
    hemiIntensity: 0.8,
    cloudColor: 0xffedd5,
    fireflies: false,
    stars: false,
  },
  night: {
    skyTop: '#020617',
    skyMid: '#1e1b4b',
    skyBottom: '#312e81',
    fogColor: 0x17153b,
    fogDensity: 0.015,
    sunColor: 0xc7d2fe,
    sunIntensity: 0.95,
    sunPos: [-12, 24, -14],
    hemiSky: 0x6366f1,
    hemiGround: 0x14532d,
    hemiIntensity: 0.72,
    cloudColor: 0x475569,
    fireflies: true,
    stars: true,
  },
};

export class Garden3D {
  constructor(container, { onFlowerClick, onFlowerSecretSelect, onTease } = {}) {
    this.container = container;
    this.onFlowerClick = onFlowerClick || (() => {});
    this.onFlowerSecretSelect = onFlowerSecretSelect || (() => {});
    this.onTease = onTease || (() => {});

    this.scene = new THREE.Scene();
    this.clock = new THREE.Clock();
    this.elapsed = 0;
    this.themeName = 'morning';

    // Entities
    this.flowers = new Map(); // studentId -> flower object
    this.flowerMeshes = [];   // for raycasting
    this.flowerAssets = null; // cached sculpted petal geometries & veined textures
    this.clouds = [];
    this.butterflies = [];
    this.confetti = [];
    this.trailParticles = [];
    this.winnerSpotlights = [];

    // Camera animation
    this.defaultCamPos = new THREE.Vector3(0, 14.5, 22.5);
    this.defaultTarget = new THREE.Vector3(0, 1.5, 0);
    this.camLerp = null; // { pos, target, speed }
    this.camZoomBlend = 0;
    this.userOverrodeFlightCam = false;
    this._tmpDesiredPos = new THREE.Vector3();
    this._tmpDesiredTarget = new THREE.Vector3();
    this._tmpWidePos = new THREE.Vector3();
    this._tmpWideTarget = new THREE.Vector3();
    this._tmpClosePos = new THREE.Vector3();
    this._tmpCloseTarget = new THREE.Vector3();

    // Picking / flight state
    this.isFlying = false;
    this.flightResolve = null;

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
    this.camera = new THREE.PerspectiveCamera(46, aspect, 0.1, 220);
    this.camera.position.copy(this.defaultCamPos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(this.defaultTarget);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.minPolarAngle = 0.25;
    this.controls.minDistance = 4.5;
    this.controls.maxDistance = 46;
    this.controls.update();

    // Stop camera auto-lerp if user drags manually
    this.controls.addEventListener('start', () => {
      this.camLerp = null;
      this.userOverrodeFlightCam = true;
    });
  }

  initLights() {
    this.hemiLight = new THREE.HemisphereLight(0xbae6fd, 0x4d7c0f, 0.95);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff8e7, 1.75);
    this.sunLight.position.set(18, 28, 16);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 85;
    const d = 26;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
  }

  getTerrainHeight(x, z) {
    const dist = Math.sqrt(x * x + z * z);
    if (dist > 16.2) {
      const edge = (dist - 16.2) / 45.8;
      return Math.sin(x * 0.12) * Math.cos(z * 0.12) * 1.5 * edge + edge * edge * 2.8;
    }
    return Math.sin(x * 0.22) * Math.cos(z * 0.22) * 0.1;
  }

  initEnvironment() {
    // Sky dome
    const skyGeo = new THREE.SphereGeometry(110, 32, 24);
    this.skyMat = new THREE.MeshBasicMaterial({ side: THREE.BackSide, depthWrite: false });
    this.skyMesh = new THREE.Mesh(skyGeo, this.skyMat);
    this.scene.add(this.skyMesh);

    // Rolling Meadow Terrain (spacious enough for 30+ flowers)
    const groundGeo = new THREE.CircleGeometry(62, 72, 0, Math.PI * 2);
    groundGeo.rotateX(-Math.PI / 2);
    const pos = groundGeo.attributes.position;
    const colors = [];
    const cCenter = new THREE.Color('#65a30d');
    const cMid = new THREE.Color('#4d7c0f');
    const cOuter = new THREE.Color('#3f6212');

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const dist = Math.sqrt(x * x + z * z);
      // Gentle rolling hills outside the inner garden clearing
      let y = 0;
      if (dist > 16.2) {
        const edge = (dist - 16.2) / 45.8;
        y = Math.sin(x * 0.12) * Math.cos(z * 0.12) * 1.5 * edge + edge * edge * 2.8;
      } else {
        y = Math.sin(x * 0.22) * Math.cos(z * 0.22) * 0.1;
      }
      pos.setY(i, y);

      const col = new THREE.Color();
      if (dist < 17) {
        col.lerpColors(cCenter, cMid, dist / 17);
      } else {
        col.lerpColors(cMid, cOuter, Math.min((dist - 17) / 28, 1));
      }
      colors.push(col.r, col.g, col.b);
    }
    groundGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    groundGeo.computeVertexNormals();

    const groundMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.02,
    });
    this.ground = new THREE.Mesh(groundGeo, groundMat);
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);

    // Garden border bushes & charming wooden picket fence ring
    const fenceRadius = 18.8;
    const postCount = 48;
    const postGeo = new THREE.BoxGeometry(0.24, 1.35, 0.14);
    const postMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.8 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.85 });

    for (let i = 0; i < postCount; i++) {
      const angle = (i / postCount) * Math.PI * 2;
      const x = Math.cos(angle) * fenceRadius;
      const z = Math.sin(angle) * fenceRadius;
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(x, 0.65, z);
      post.lookAt(0, 0.65, 0);
      post.castShadow = true;
      post.receiveShadow = true;
      this.scene.add(post);

      // Connect to next post with horizontal rail
      const nextAngle = ((i + 1) / postCount) * Math.PI * 2;
      const nx = Math.cos(nextAngle) * fenceRadius;
      const nz = Math.sin(nextAngle) * fenceRadius;
      const mx = (x + nx) / 2;
      const mz = (z + nz) / 2;
      const segLen = Math.hypot(nx - x, nz - z);

      const railGeo = new THREE.BoxGeometry(segLen, 0.12, 0.08);
      const rail1 = new THREE.Mesh(railGeo, railMat);
      rail1.position.set(mx, 0.45, mz);
      rail1.lookAt(0, 0.45, 0);
      this.scene.add(rail1);

      const rail2 = new THREE.Mesh(railGeo, railMat);
      rail2.position.set(mx, 0.95, mz);
      rail2.lookAt(0, 0.95, 0);
      this.scene.add(rail2);
    }

    // Lush decorative bushes outside the fence
    const bushMat1 = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.85 });
    const bushMat2 = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.85 });
    const bushMat3 = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.85 });
    const bushGeo = new THREE.DodecahedronGeometry(1, 1);

    for (let i = 0; i < 36; i++) {
      const angle = (i / 36) * Math.PI * 2 + 0.13;
      const r = 20.4 + (i % 3) * 1.6;
      const bx = Math.cos(angle) * r;
      const bz = Math.sin(angle) * r;
      const by = this.getTerrainHeight(bx, bz);
      const bush = new THREE.Mesh(bushGeo, i % 3 === 0 ? bushMat1 : i % 3 === 1 ? bushMat2 : bushMat3);
      const s = 1.1 + (i % 4) * 0.35;
      bush.scale.set(s * 1.25, s * 0.85, s);
      bush.position.set(bx, by + s * 0.42, bz);
      bush.castShadow = true;
      bush.receiveShadow = true;
      this.scene.add(bush);
    }

    // Surrounding Stylized 3D Trees (Oak, Pine, and Dreamy Blossom Trees)
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7c4a2d, roughness: 0.9 });
    const pineMats = [
      new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.82, flatShading: true }),
      new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.82, flatShading: true }),
    ];
    const oakMats = [
      new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.82, flatShading: true }),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.82, flatShading: true }),
      new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.82, flatShading: true }),
    ];
    const blossomMats = [
      new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.72, flatShading: true }),
      new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.72, flatShading: true }),
    ];

    const puffGeo = new THREE.IcosahedronGeometry(1, 1);
    const coneGeo = new THREE.ConeGeometry(1, 1, 7);

    const treeCount = 30;
    for (let i = 0; i < treeCount; i++) {
      const angle = (i / treeCount) * Math.PI * 2 + (i % 2) * 0.08;
      const r = 23.0 + (i % 4) * 3.8 + Math.sin(i * 2.1) * 1.2;
      const tx = Math.cos(angle) * r;
      const tz = Math.sin(angle) * r;

      // Keep the direct front camera corridor open so trees frame the garden cleanly
      if (tz > 18 && Math.abs(tx) < 9.5) continue;

      const ty = this.getTerrainHeight(tx, tz);
      const tree = new THREE.Group();
      tree.position.set(tx, ty - 0.15, tz);

      const scale = 0.85 + (i % 5) * 0.18;
      const kind = i % 5 === 0 ? 'blossom' : i % 2 === 0 ? 'oak' : 'pine';

      if (kind === 'pine') {
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.36, 2.2, 7), trunkMat);
        trunk.position.y = 1.1;
        trunk.castShadow = true;
        tree.add(trunk);

        const mat = pineMats[i % pineMats.length];
        const tiers = [
          { y: 2.8, rad: 2.1, h: 2.6 },
          { y: 4.5, rad: 1.65, h: 2.3 },
          { y: 6.0, rad: 1.1, h: 1.9 },
        ];
        for (const t of tiers) {
          const c = new THREE.Mesh(coneGeo, mat);
          c.scale.set(t.rad, t.h, t.rad);
          c.position.y = t.y;
          c.castShadow = true;
          c.receiveShadow = true;
          tree.add(c);
        }
      } else {
        // Oak or Blossoming Tree with clustered fluffy canopy
        const trunkH = 2.9 + (i % 3) * 0.45;
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.42, trunkH, 8), trunkMat);
        trunk.position.y = trunkH * 0.5;
        trunk.castShadow = true;
        tree.add(trunk);

        const canopyMat = kind === 'blossom'
          ? blossomMats[i % blossomMats.length]
          : oakMats[i % oakMats.length];

        const puffs = [
          { x: 0,    y: trunkH + 1.35, z: 0,    s: 1.85 },
          { x: 1.15, y: trunkH + 0.85, z: 0.5,  s: 1.35 },
          { x: -1.1, y: trunkH + 0.9,  z: 0.4,  s: 1.3 },
          { x: 0.3,  y: trunkH + 0.95, z: -1.1, s: 1.35 },
          { x: -0.4, y: trunkH + 1.9,  z: -0.3, s: 1.15 },
        ];
        for (const pf of puffs) {
          const m = new THREE.Mesh(puffGeo, canopyMat);
          m.position.set(pf.x, pf.y, pf.z);
          m.scale.setScalar(pf.s);
          m.castShadow = true;
          m.receiveShadow = true;
          tree.add(m);
        }
      }

      tree.scale.setScalar(scale);
      tree.rotation.y = i * 1.37;
      this.scene.add(tree);
    }

    // 2.5D Crossed-Card Grass Clumps & Lots of Cute Tiny Wildflowers (super lightweight!)
    const createCrossedCardGeo = (w, h) => {
      const g1 = new THREE.PlaneGeometry(w, h);
      g1.translate(0, h * 0.5, 0);
      const g2 = new THREE.PlaneGeometry(w, h);
      g2.rotateY(Math.PI / 2);
      g2.translate(0, h * 0.5, 0);

      // Merge 2 quads (just 4 triangles total!) into one BufferGeometry
      const merged = new THREE.BufferGeometry();
      const pos1 = g1.attributes.position.array;
      const pos2 = g2.attributes.position.array;
      const uv1 = g1.attributes.uv.array;
      const uv2 = g2.attributes.uv.array;
      const norm1 = g1.attributes.normal.array;
      const norm2 = g2.attributes.normal.array;

      const positions = new Float32Array(pos1.length + pos2.length);
      positions.set(pos1, 0);
      positions.set(pos2, pos1.length);

      const uvs = new Float32Array(uv1.length + uv2.length);
      uvs.set(uv1, 0);
      uvs.set(uv2, uv1.length);

      const normals = new Float32Array(norm1.length + norm2.length);
      normals.set(norm1, 0);
      normals.set(norm2, norm1.length);

      const idx1 = g1.index.array;
      const idx2 = g2.index.array;
      const indices = new Uint16Array(idx1.length + idx2.length);
      indices.set(idx1, 0);
      for (let k = 0; k < idx2.length; k++) {
        indices[idx1.length + k] = idx2[k] + 4;
      }

      merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      merged.setIndex(new THREE.BufferAttribute(indices, 1));
      g1.dispose();
      g2.dispose();
      return merged;
    };

    // Paint cute 2D illustrated grass & clover clump texture
    const createGrassCardTexture = (variant) => {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, 256, 256);

      const palettes = [
        ['#15803d', '#22c55e', '#86efac'],
        ['#3f6212', '#65a30d', '#bef264'],
        ['#166534', '#4ade80', '#bbf7d0'],
      ];
      const [dark, mid, light] = palettes[variant % palettes.length];

      // Draw 7 lush curved cartoon grass blades
      const blades = [
        { bx: 128, tipX: 34,  tipY: 95,  w: 18 },
        { bx: 124, tipX: 64,  tipY: 54,  w: 20 },
        { bx: 128, tipX: 102, tipY: 32,  w: 22 },
        { bx: 128, tipX: 132, tipY: 22,  w: 22 },
        { bx: 130, tipX: 168, tipY: 42,  w: 20 },
        { bx: 134, tipX: 202, tipY: 66,  w: 20 },
        { bx: 132, tipX: 228, tipY: 108, w: 18 },
      ];

      blades.forEach((b, i) => {
        const grad = ctx.createLinearGradient(b.bx, 254, b.tipX, b.tipY);
        grad.addColorStop(0, dark);
        grad.addColorStop(0.55, i % 2 === 0 ? mid : light);
        grad.addColorStop(1, light);

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(b.bx - b.w * 0.5, 256);
        ctx.quadraticCurveTo((b.bx + b.tipX) * 0.5 - 8, (256 + b.tipY) * 0.45, b.tipX, b.tipY);
        ctx.quadraticCurveTo((b.bx + b.tipX) * 0.5 + 10, (256 + b.tipY) * 0.55, b.bx + b.w * 0.5, 256);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = dark;
        ctx.lineWidth = 3;
        ctx.stroke();
      });

      // Cute tiny clover leaves near the base on variant 1
      if (variant === 1) {
        const clovers = [{ x: 76, y: 206 }, { x: 184, y: 198 }];
        for (const cl of clovers) {
          ctx.fillStyle = '#4ade80';
          ctx.strokeStyle = '#15803d';
          ctx.lineWidth = 3;
          for (let k = 0; k < 3; k++) {
            const a = (k / 3) * Math.PI * 2 - Math.PI / 2;
            ctx.beginPath();
            ctx.arc(cl.x + Math.cos(a) * 11, cl.y + Math.sin(a) * 11, 11, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }
      }

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    };

    // Paint cute 2D illustrated tiny wildflower cluster texture (3–4 mini kawaii flowers + stems)
    const createWildflowerCardTexture = (palette) => {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, 256, 256);

      // Soft grass blades behind the tiny flowers
      ctx.lineCap = 'round';
      const stems = [
        { x: 64,  y: 122, cx: 88,  r: 26, col: palette[0] },
        { x: 128, y: 74,  cx: 126, r: 30, col: palette[1] },
        { x: 192, y: 114, cx: 168, r: 27, col: palette[2] },
        { x: 102, y: 166, cx: 116, r: 21, col: palette[2] },
      ];

      // Little green grass tuft at bottom
      const tuftBlades = [
        [128, 256, 46, 174], [128, 256, 94, 152],
        [128, 256, 166, 154], [128, 256, 214, 178],
      ];
      for (const [x0, y0, tx, ty] of tuftBlades) {
        ctx.strokeStyle = '#16a34a';
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo((x0 + tx) * 0.5, (y0 + ty) * 0.55, tx, ty);
        ctx.stroke();
      }

      // Draw stems
      for (const st of stems) {
        ctx.strokeStyle = '#15803d';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(128, 256);
        ctx.quadraticCurveTo(st.cx, (256 + st.y) * 0.52, st.x, st.y);
        ctx.stroke();
      }

      // Draw cute 5-petal kawaii blossoms
      for (const st of stems) {
        ctx.save();
        ctx.translate(st.x, st.y);
        for (let p = 0; p < 5; p++) {
          const a = (p / 5) * Math.PI * 2 - Math.PI / 2;
          const px = Math.cos(a) * (st.r * 0.62);
          const py = Math.sin(a) * (st.r * 0.62);
          ctx.fillStyle = st.col;
          ctx.beginPath();
          ctx.arc(px, py, st.r * 0.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }
        // Cute sunny center
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(0, 0, st.r * 0.34, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        // Tiny white highlight dot
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(-st.r * 0.1, -st.r * 0.1, st.r * 0.11, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    };

    const dummy = new THREE.Object3D();

    // 420 Lush 2.5D Grass & Clover Clumps (3 lightweight InstancedMeshes)
    const grassCardGeo = createCrossedCardGeo(0.95, 0.62);
    for (let v = 0; v < 3; v++) {
      const count = 140;
      const mat = new THREE.MeshBasicMaterial({
        map: createGrassCardTexture(v),
        transparent: true,
        alphaTest: 0.42,
        side: THREE.DoubleSide,
      });
      const inst = new THREE.InstancedMesh(grassCardGeo, mat, count);
      for (let i = 0; i < count; i++) {
        const r = 0.9 + Math.sqrt(Math.random()) * 17.0;
        const a = Math.random() * Math.PI * 2;
        const gx = Math.cos(a) * r;
        const gz = Math.sin(a) * r;
        const gy = this.getTerrainHeight(gx, gz);
        const sc = 0.68 + Math.random() * 0.65;
        dummy.position.set(gx, gy - 0.03, gz);
        dummy.rotation.set(0, Math.random() * Math.PI, 0);
        dummy.scale.set(sc, sc * (0.85 + Math.random() * 0.35), sc);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      this.scene.add(inst);
    }

    // 360 Cute 2.5D Tiny Wildflower Clusters (~1,400+ mini flowers in just 4 tiny InstancedMeshes!)
    const wildCardGeo = createCrossedCardGeo(0.82, 0.62);
    const wildPalettes = [
      ['#ffffff', '#fde047', '#fbcfe8'], // White, buttercup, pink
      ['#f472b6', '#fb7185', '#fef08a'], // Berry pink, coral, lemon
      ['#93c5fd', '#c4b5fd', '#ffffff'], // Sky blue, lavender, white
      ['#fdba74', '#fde047', '#f9a8d4'], // Peach, sunny yellow, sakura
    ];
    wildPalettes.forEach((pal) => {
      const count = 90;
      const mat = new THREE.MeshBasicMaterial({
        map: createWildflowerCardTexture(pal),
        transparent: true,
        alphaTest: 0.4,
        side: THREE.DoubleSide,
      });
      const inst = new THREE.InstancedMesh(wildCardGeo, mat, count);
      for (let i = 0; i < count; i++) {
        const r = 1.0 + Math.sqrt(Math.random()) * 16.8;
        const a = Math.random() * Math.PI * 2;
        const wx = Math.cos(a) * r;
        const wz = Math.sin(a) * r;
        const wy = this.getTerrainHeight(wx, wz);
        const sc = 0.72 + Math.random() * 0.58;
        dummy.position.set(wx, wy - 0.02, wz);
        dummy.rotation.set(0, Math.random() * Math.PI, 0);
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      this.scene.add(inst);
    });

    // Stylized 3D Clouds
    this.cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
    for (let i = 0; i < 9; i++) {
      const group = new THREE.Group();
      const puffs = 3 + (i % 3);
      for (let p = 0; p < puffs; p++) {
        const rad = 1.3 + Math.random() * 1.1;
        const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(rad, 1), this.cloudMat);
        puff.position.set((p - (puffs - 1) / 2) * 1.4, (Math.random() - 0.3) * 0.5, (Math.random() - 0.5) * 0.7);
        group.add(puff);
      }
      const angle = (i / 9) * Math.PI * 2;
      const dist = 26 + (i % 3) * 8;
      group.position.set(Math.cos(angle) * dist, 15 + (i % 4) * 2.2, Math.sin(angle) * dist);
      group.userData = { angle, dist, speed: 0.012 + (i % 3) * 0.005, baseY: group.position.y };
      this.scene.add(group);
      this.clouds.push(group);
    }
  }

  initParticles() {
    // Twinkling night stars
    const starCount = 320;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.42;
      const r = 82;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi) + 4;
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.65, transparent: true, opacity: 0.9 });
    this.starField = new THREE.Points(starGeo, starMat);
    this.starField.visible = false;
    this.scene.add(this.starField);

    // Glowing Fireflies (for night theme) & floating golden pollen (for day)
    const ffCount = 90;
    const ffPos = new Float32Array(ffCount * 3);
    this.fireflyMeta = [];
    for (let i = 0; i < ffCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 1.5 + Math.random() * 16.5;
      const y = 0.8 + Math.random() * 4.5;
      ffPos[i * 3] = Math.cos(a) * r;
      ffPos[i * 3 + 1] = y;
      ffPos[i * 3 + 2] = Math.sin(a) * r;
      this.fireflyMeta.push({
        baseX: ffPos[i * 3],
        baseY: y,
        baseZ: ffPos[i * 3 + 2],
        phase: Math.random() * Math.PI * 2,
        speed: 0.6 + Math.random() * 0.9,
      });
    }
    const ffGeo = new THREE.BufferGeometry();
    ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
    this.fireflyMat = new THREE.PointsMaterial({
      color: 0xfef08a,
      size: 0.28,
      transparent: true,
      opacity: 0.85,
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
    this.themeName = themeName;

    if (this.skyMat.map) this.skyMat.map.dispose();
    this.skyMat.map = this.createSkyTexture(t.skyTop, t.skyMid, t.skyBottom);
    this.skyMat.needsUpdate = true;

    this.scene.fog = new THREE.FogExp2(t.fogColor, t.fogDensity);
    this.sunLight.color.setHex(t.sunColor);
    this.sunLight.intensity = t.sunIntensity;
    this.sunLight.position.set(...t.sunPos);

    this.hemiLight.color.setHex(t.hemiSky);
    this.hemiLight.groundColor.setHex(t.hemiGround);
    this.hemiLight.intensity = t.hemiIntensity;

    this.cloudMat.color.setHex(t.cloudColor);
    this.starField.visible = t.stars;

    // Fireflies glow brighter at night, soft subtle pollen during day
    this.fireflyMat.size = t.fireflies ? 0.36 : 0.16;
    this.fireflyMat.color.setHex(t.fireflies ? 0xd9f99d : 0xfef9c3);
    this.fireflyMat.opacity = t.fireflies ? 0.95 : 0.55;
  }

  // Create circular student face texture for flower center
  createFaceTexture(photoDataUrl) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;

    const drawPlaceholder = () => {
      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.arc(128, 128, 124, 0, Math.PI * 2);
      ctx.fill();
      tex.needsUpdate = true;
    };
    drawPlaceholder();

    if (photoDataUrl) {
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, 256, 256);
        ctx.save();
        ctx.beginPath();
        ctx.arc(128, 128, 118, 0, Math.PI * 2);
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(img, 0, 0, 256, 256);
        ctx.restore();

        // Warm golden ring border
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.arc(128, 128, 118, 0, Math.PI * 2);
        ctx.stroke();

        tex.needsUpdate = true;
      };
      img.src = photoDataUrl;
    }
    return tex;
  }

  // Create crisp floating nameplate sprite above/below the flower
  createNameplateTexture(student) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');

    ctx.clearRect(0, 0, 512, 128);

    // Pill background
    let bg = 'rgba(255, 255, 255, 0.92)';
    let border = '#e2e8f0';
    let textColor = '#0f172a';
    if (student.absent) {
      bg = 'rgba(148, 163, 184, 0.85)';
      border = '#64748b';
      textColor = '#f8fafc';
    } else if (student.picked) {
      bg = 'rgba(254, 243, 199, 0.94)';
      border = '#f59e0b';
      textColor = '#78350f';
    }

    const x = 36, y = 20, w = 440, h = 84, r = 42;
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = border;
    ctx.stroke();

    // Status prefix + Name
    let prefix = '';
    if (student.absent) prefix = '💤 ';
    else if (student.stars >= 3) prefix = '👑 ';
    else if (student.picked) prefix = '✅ ';

    const starSuffix = student.stars > 0 ? `  ⭐${student.stars}` : '';
    const fullText = `${prefix}${student.name}${starSuffix}`;

    ctx.font = '800 34px Nunito, sans-serif';
    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fullText, 256, 63, 405);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // Paint an adorable, colorful, storybook 2D flower crown texture (512x512 transparent canvas)
  createCute2DFlowerTexture(speciesKey, variantIndex = 0) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 512, 512);

    const cx = 256;
    const cy = 256;

    // Joyful, vibrant kawaii color palettes per species (2 cheerful variants each!)
    const configs = {
      sunflower: [
        { back: '#f97316', front1: '#facc15', front2: '#fef08a', stroke: '#b45309', ring: '#92400e', dots: '#fde047', count: 12, style: 'pointed' },
        { back: '#fb923c', front1: '#fbbf24', front2: '#fef9c3', stroke: '#c2410c', ring: '#78350f', dots: '#fef08a', count: 14, style: 'pointed' },
      ],
      daisy: [
        { back: '#bae6fd', front1: '#ffffff', front2: '#f0f9ff', stroke: '#60a5fa', ring: '#fbbf24', dots: '#ffffff', count: 10, style: 'plump' },
        { back: '#fef08a', front1: '#ffffff', front2: '#fffbeb', stroke: '#f59e0b', ring: '#fb923c', dots: '#fef9c3', count: 12, style: 'plump' },
      ],
      tulip: [
        { back: '#e11d48', front1: '#fb7185', front2: '#fecdd3', stroke: '#9f1239', ring: '#fde047', dots: '#fff1f2', count: 7, style: 'round' },
        { back: '#ea580c', front1: '#fb923c', front2: '#fed7aa', stroke: '#9a3412', ring: '#fef08a', dots: '#fff7ed', count: 7, style: 'round' },
      ],
      rose: [
        { back: '#be185d', front1: '#f472b6', front2: '#fce7f3', stroke: '#831843', ring: '#fde047', dots: '#ffffff', count: 8, style: 'scallop' },
        { back: '#7e22ce', front1: '#c084fc', front2: '#f3e8ff', stroke: '#581c87', ring: '#fde047', dots: '#faf5ff', count: 8, style: 'scallop' },
      ],
      sakura: [
        { back: '#f472b6', front1: '#fbcfe8', front2: '#ffffff', stroke: '#db2777', ring: '#f472b6', dots: '#fef08a', count: 5, style: 'heart' },
        { back: '#a78bfa', front1: '#e9d5ff', front2: '#ffffff', stroke: '#7c3aed', ring: '#c084fc', dots: '#fef08a', count: 5, style: 'heart' },
      ],
    };

    const list = configs[speciesKey] || configs.sunflower;
    const cfg = list[variantIndex % list.length];

    // Helper to draw one cute 2D petal pointing UP along -Y from (0, 0)
    const drawPetal = (len, wid, fillStyle, strokeCol, style, withHighlight) => {
      ctx.beginPath();
      if (style === 'heart') {
        // Iconic cute notched sakura petal
        ctx.moveTo(0, -68);
        ctx.bezierCurveTo(-wid * 0.95, -len * 0.52, -wid * 0.85, -len * 0.98, -wid * 0.16, -len * 0.96);
        ctx.lineTo(0, -len * 0.8);
        ctx.lineTo(wid * 0.16, -len * 0.96);
        ctx.bezierCurveTo(wid * 0.85, -len * 0.98, wid * 0.95, -len * 0.52, 0, -68);
      } else if (style === 'pointed') {
        // Cute plump sunflower petal with soft rounded tip
        ctx.moveTo(0, -66);
        ctx.bezierCurveTo(-wid * 0.85, -len * 0.45, -wid * 0.65, -len * 0.82, 0, -len);
        ctx.bezierCurveTo(wid * 0.65, -len * 0.82, wid * 0.85, -len * 0.45, 0, -66);
      } else if (style === 'scallop') {
        // Fluffy rounded rose petal
        ctx.moveTo(0, -66);
        ctx.bezierCurveTo(-wid * 1.05, -len * 0.45, -wid * 0.95, -len * 1.02, 0, -len * 0.98);
        ctx.bezierCurveTo(wid * 0.95, -len * 1.02, wid * 1.05, -len * 0.45, 0, -66);
      } else {
        // Plump kawaii rounded petal (daisy / tulip)
        ctx.moveTo(0, -66);
        ctx.bezierCurveTo(-wid * 0.92, -len * 0.48, -wid * 0.78, -len * 1.02, 0, -len);
        ctx.bezierCurveTo(wid * 0.78, -len * 1.02, wid * 0.92, -len * 0.48, 0, -66);
      }
      ctx.closePath();

      ctx.fillStyle = fillStyle;
      ctx.fill();
      ctx.lineWidth = 6.5;
      ctx.strokeStyle = strokeCol;
      ctx.lineJoin = 'round';
      ctx.stroke();

      // Kawaii glossy white highlight droplet
      if (withHighlight) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.58)';
        ctx.beginPath();
        ctx.ellipse(-wid * 0.18, -len * 0.7, wid * 0.13, len * 0.11, -0.25, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    // Layer 1: Back vibrant staggered petals (for depth & colorful pop)
    const backCount = cfg.style === 'heart' ? 5 : cfg.count;
    const backLen = cfg.style === 'heart' ? 228 : 238;
    const backWid = cfg.style === 'heart' ? 112 : cfg.count >= 10 ? 58 : 88;
    for (let i = 0; i < backCount; i++) {
      const a = (i / backCount) * Math.PI * 2 + Math.PI / backCount;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a);
      drawPetal(backLen, backWid, cfg.back, cfg.stroke, cfg.style, false);
      ctx.restore();
    }

    // Layer 2: Front bright gradient petals with kawaii gloss highlights
    const frontLen = cfg.style === 'heart' ? 236 : 228;
    const frontWid = cfg.style === 'heart' ? 124 : cfg.count >= 10 ? 54 : 84;
    for (let i = 0; i < cfg.count; i++) {
      const a = (i / cfg.count) * Math.PI * 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a);
      const grad = ctx.createLinearGradient(0, -70, 0, -frontLen);
      grad.addColorStop(0, cfg.front1);
      grad.addColorStop(1, cfg.front2);
      drawPetal(frontLen, frontWid, grad, cfg.stroke, cfg.style, true);
      ctx.restore();
    }

    // Cute scalloped decorative center ring framing the student's circular photo
    ctx.fillStyle = cfg.ring;
    ctx.beginPath();
    ctx.arc(cx, cy, 118, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = cfg.stroke;
    ctx.stroke();

    // Cheerful little dots around the ring
    ctx.fillStyle = cfg.dots;
    const dotCount = 16;
    for (let i = 0; i < dotCount; i++) {
      const a = (i / dotCount) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * 107, cy + Math.sin(a) * 107, 6.5, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // Paint a cute 2D cartoon leaf texture
  createCute2DLeafTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 128, 256);

    const grad = ctx.createLinearGradient(64, 248, 64, 16);
    grad.addColorStop(0, '#16a34a');
    grad.addColorStop(0.55, '#4ade80');
    grad.addColorStop(1, '#bbf7d0');

    ctx.beginPath();
    ctx.moveTo(64, 248);
    ctx.bezierCurveTo(10, 185, 8, 72, 64, 14);
    ctx.bezierCurveTo(120, 72, 118, 185, 64, 248);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#15803d';
    ctx.stroke();

    // Cute central vein + shine
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(64, 224);
    ctx.lineTo(64, 48);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  ensureFlowerAssets() {
    if (this.flowerAssets) return this.flowerAssets;

    const speciesKeys = ['sunflower', 'daisy', 'tulip', 'rose', 'sakura'];
    const crownTextures = {};
    for (const key of speciesKeys) {
      crownTextures[key] = [
        this.createCute2DFlowerTexture(key, 0),
        this.createCute2DFlowerTexture(key, 1),
      ];
    }

    const leafGeo = new THREE.PlaneGeometry(0.46, 0.78);
    leafGeo.translate(0, 0.39, 0);

    // Load user's custom illustrated sunflower PNG (transparent full flower + stem + leaves)
    const sunflowerImgTex = new THREE.TextureLoader().load('assets/sunflower.png');
    sunflowerImgTex.colorSpace = THREE.SRGBColorSpace;
    const sunflowerCardGeo = new THREE.PlaneGeometry(2.12, 3.18);
    sunflowerCardGeo.translate(0, 3.18 * 0.5, 0);

    this.flowerAssets = {
      crownGeo: new THREE.PlaneGeometry(2.38, 2.38),
      sunflowerCardGeo,
      sunflowerImgTex,
      leafGeo,
      leafMat: new THREE.MeshBasicMaterial({
        map: this.createCute2DLeafTexture(),
        transparent: true,
        alphaTest: 0.25,
        side: THREE.DoubleSide,
      }),
      crownTextures,
    };
    return this.flowerAssets;
  }

  // Build one lightweight, super cute colorful 2D-crowned flower for a student
  buildFlowerObject(student, position) {
    const assets = this.ensureFlowerAssets();
    const speciesKey = assets.crownTextures[student.flowerType] ? student.flowerType : 'sunflower';

    const root = new THREE.Group();
    root.position.copy(position);

    // Slight organic height variation
    const heightJitter = Math.abs(Math.sin(position.x * 3.1 + position.z)) * 0.35;
    let stemHeight = 1.65 + heightJitter;
    let baseHeadRotX = -0.58;

    const headGroup = new THREE.Group();
    const petalGroup = new THREE.Group();
    let petalMat;
    let crownMesh;
    let faceMesh;
    let hitbox;

    if (speciesKey === 'sunflower') {
      // Full illustrated custom sunflower card (crown + brown center + stem + 2 leaves)
      const cardScale = 0.94 + heightJitter * 0.3;
      stemHeight = 2.115 * cardScale;
      baseHeadRotX = -0.22;

      headGroup.position.set(0, 0, 0);
      headGroup.rotation.x = baseHeadRotX;
      headGroup.scale.setScalar(cardScale);
      root.add(headGroup);

      headGroup.add(petalGroup);
      petalMat = new THREE.MeshBasicMaterial({
        map: assets.sunflowerImgTex,
        transparent: true,
        alphaTest: 0.15,
        side: THREE.DoubleSide,
      });
      crownMesh = new THREE.Mesh(assets.sunflowerCardGeo, petalMat);
      crownMesh.userData.studentId = student.id;
      petalGroup.add(crownMesh);

      // Circular Student Face Disc positioned precisely over the sunflower's brown center
      const faceTex = this.createFaceTexture(student.photo);
      const faceMat = new THREE.MeshBasicMaterial({ map: faceTex });
      faceMesh = new THREE.Mesh(new THREE.CircleGeometry(0.49, 28), faceMat);
      faceMesh.position.set(0.006, 2.115, 0.03);
      faceMesh.userData.studentId = student.id;
      headGroup.add(faceMesh);

      hitbox = new THREE.Mesh(
        new THREE.SphereGeometry(0.98, 8, 8),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitbox.position.set(0, 2.115, 0);
      hitbox.userData.studentId = student.id;
      headGroup.add(hitbox);
    } else {
      // Deterministic cute color variant per student name
      const variantIdx = (student.name.charCodeAt(0) || 0) % 2;
      const crownTex = assets.crownTextures[speciesKey][variantIdx];

      // Lightweight green stem (stops cleanly behind the tilted flower head so it never pokes through the face)
      const stemLen = stemHeight - 0.14;
      const stemGeo = new THREE.CylinderGeometry(0.052, 0.075, stemLen, 6);
      stemGeo.translate(0, stemLen * 0.5, -0.05);
      const stemMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.7 });
      const stem = new THREE.Mesh(stemGeo, stemMat);
      stem.castShadow = true;
      root.add(stem);

      // 2 Cute 2D Illustrated Leaves
      const leaf1 = new THREE.Mesh(assets.leafGeo, assets.leafMat);
      leaf1.position.set(0.05, stemHeight * 0.36, 0.02);
      leaf1.rotation.set(0.25, 0.2, -0.95);
      root.add(leaf1);

      const leaf2 = new THREE.Mesh(assets.leafGeo, assets.leafMat);
      leaf2.position.set(-0.05, stemHeight * 0.52, -0.02);
      leaf2.rotation.set(0.2, -0.25, 0.98);
      leaf2.scale.setScalar(0.88);
      root.add(leaf2);

      // Flower Head Group (tilted slightly upward so cute 2D petals & faces shine brightly)
      headGroup.position.set(0, stemHeight, 0);
      headGroup.rotation.x = baseHeadRotX;
      root.add(headGroup);

      // Single lightweight 2D illustrated colorful flower crown
      headGroup.add(petalGroup);

      petalMat = new THREE.MeshBasicMaterial({
        map: crownTex,
        transparent: true,
        alphaTest: 0.15,
        side: THREE.DoubleSide,
      });
      crownMesh = new THREE.Mesh(assets.crownGeo, petalMat);
      crownMesh.userData.studentId = student.id;
      petalGroup.add(crownMesh);

      // Circular Student Face Disc nestled cleanly in the center of the 2D flower
      const faceTex = this.createFaceTexture(student.photo);
      const faceMat = new THREE.MeshBasicMaterial({ map: faceTex });
      faceMesh = new THREE.Mesh(new THREE.CircleGeometry(0.47, 28), faceMat);
      faceMesh.position.z = 0.03;
      faceMesh.userData.studentId = student.id;
      headGroup.add(faceMesh);

      // Invisible larger click hitbox for easy clicking
      hitbox = new THREE.Mesh(
        new THREE.SphereGeometry(0.98, 8, 8),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitbox.userData.studentId = student.id;
      headGroup.add(hitbox);
    }

    // Subtle ground halo ring (visible when picked or winner)
    const haloGeo = new THREE.RingGeometry(0.65, 0.88, 28);
    haloGeo.rotateX(-Math.PI / 2);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
    });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.position.y = 0.04;
    root.add(halo);

    // Floating Nameplate Sprite
    const labelTex = this.createNameplateTexture(student);
    const labelMat = new THREE.SpriteMaterial({ map: labelTex, transparent: true, depthTest: false });
    const labelSprite = new THREE.Sprite(labelMat);
    labelSprite.scale.set(2.35, 0.58, 1);
    labelSprite.position.set(0, stemHeight + 1.32, 0);
    labelSprite.renderOrder = 5;
    root.add(labelSprite);

    this.scene.add(root);
    this.flowerMeshes.push(hitbox, faceMesh, crownMesh);

    const flowerObj = {
      id: student.id,
      student,
      root,
      headGroup,
      petalGroup,
      petalMat,
      faceMat: faceMesh.material,
      halo,
      labelSprite,
      stemHeight,
      baseScale: 1,
      targetScale: 1,
      swayPhase: Math.random() * Math.PI * 2,
      danceSpeed: 2.1 + Math.random() * 1.15,
      baseHeadRotX,
      teaseTimer: 0,
      isWinner: false,
    };

    this.applyFlowerVisualState(flowerObj);
    return flowerObj;
  }

  applyFlowerVisualState(f) {
    const s = f.student;
    // Update nameplate texture
    if (f.labelSprite.material.map) f.labelSprite.material.map.dispose();
    f.labelSprite.material.map = this.createNameplateTexture(s);
    f.labelSprite.material.needsUpdate = true;

    if (s.absent) {
      // Sleeping / drooping flower
      f.headGroup.rotation.x = 0.55; // droop down
      f.petalGroup.scale.set(0.75, 0.75, 0.75);
      f.petalMat.opacity = 0.58;
      f.petalMat.transparent = true;
      f.halo.material.opacity = 0;
      f.targetScale = 0.88;
    } else {
      f.headGroup.rotation.x = f.baseHeadRotX;
      f.petalGroup.scale.set(1, 1, 1);
      f.petalMat.opacity = 1;
      f.petalMat.transparent = true;
      f.targetScale = f.isWinner ? 1.32 : (s.picked ? 0.94 : 1.0);
      f.halo.material.opacity = f.isWinner ? 0.95 : (s.picked ? 0.45 : 0);
      f.halo.material.color.setHex(f.isWinner ? 0xfbbf24 : 0x34d399);
    }
  }

  // Sync the 3D garden with the current class's student list
  setStudents(students) {
    // Clear previous flowers
    this.clearButterflies();
    this.clearWinnerSpotlights();
    for (const f of this.flowers.values()) {
      this.scene.remove(f.root);
    }
    this.flowers.clear();
    this.flowerMeshes = [];

    const count = students.length;
    if (count === 0) return;

    // Organic phyllotaxis (sunflower seed spiral) layout so 30+ flowers never overlap
    const goldenAngle = 2.39996323;
    const spacing = count <= 12 ? 2.85 : count <= 24 ? 2.55 : 2.45;

    students.forEach((student, i) => {
      let x = 0, z = 0;
      if (count === 1) {
        x = 0; z = 0;
      } else {
        const r = spacing * Math.sqrt(i + 0.65);
        const angle = i * goldenAngle;
        x = Math.cos(angle) * r;
        z = Math.sin(angle) * r * 0.88;
      }
      const pos = new THREE.Vector3(x, 0, z);
      const flowerObj = this.buildFlowerObject(student, pos);
      this.flowers.set(student.id, flowerObj);
    });

    // Adjust camera distance nicely for up to 30+ flowers
    const maxR = spacing * Math.sqrt(count + 0.65);
    this.defaultCamPos.set(0, Math.max(10.5, maxR * 1.08), Math.max(16.0, maxR * 1.72));
  }

  updateStudentVisual(student) {
    const f = this.flowers.get(student.id);
    if (!f) return;
    f.student = student;
    this.applyFlowerVisualState(f);
  }

  clearWinnersHighlight() {
    this.clearWinnerSpotlights();
    for (const f of this.flowers.values()) {
      if (f.isWinner) {
        f.isWinner = false;
        this.applyFlowerVisualState(f);
      }
    }
  }

  // Create painted butterfly wing texture
  createButterflyWingTexture(palette, isRainbow = false) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);

    // Draw right wing (hinge on left edge x=0)
    const drawWingShape = () => {
      ctx.beginPath();
      ctx.moveTo(4, 128);
      // Forewing (upper)
      ctx.bezierCurveTo(45, 22, 185, 8, 240, 58);
      ctx.bezierCurveTo(252, 105, 195, 134, 128, 138);
      // Hindwing (lower)
      ctx.bezierCurveTo(195, 152, 220, 215, 165, 242);
      ctx.bezierCurveTo(95, 254, 30, 200, 4, 140);
      ctx.closePath();
    };

    drawWingShape();
    if (isRainbow) {
      const grad = ctx.createLinearGradient(0, 20, 240, 240);
      grad.addColorStop(0.0, '#f43f5e');
      grad.addColorStop(0.2, '#fb923c');
      grad.addColorStop(0.4, '#facc15');
      grad.addColorStop(0.6, '#34d399');
      grad.addColorStop(0.8, '#38bdf8');
      grad.addColorStop(1.0, '#a855f7');
      ctx.fillStyle = grad;
    } else {
      const grad = ctx.createRadialGradient(80, 120, 12, 140, 120, 180);
      grad.addColorStop(0, palette.accent);
      grad.addColorStop(0.45, palette.primary);
      grad.addColorStop(1, palette.secondary);
      ctx.fillStyle = grad;
    }
    ctx.fill();

    // Dark outline
    ctx.lineWidth = 10;
    ctx.strokeStyle = isRainbow ? '#ffffff' : palette.edge;
    ctx.stroke();

    // Decorative wing spots
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.beginPath();
    ctx.arc(178, 72, 16, 0, Math.PI * 2);
    ctx.arc(204, 102, 10, 0, Math.PI * 2);
    ctx.arc(148, 196, 13, 0, Math.PI * 2);
    ctx.fill();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // Create a 3D Butterfly or Golden Bee
  createCreature(kind = 'normal', paletteIndex = 0) {
    const group = new THREE.Group();

    if (kind === 'bee') {
      // Cute 3D Golden Bee
      const bodyGeo = new THREE.SphereGeometry(0.28, 16, 12);
      bodyGeo.scale(0.85, 0.85, 1.35);

      const stripeCanvas = document.createElement('canvas');
      stripeCanvas.width = 128;
      stripeCanvas.height = 64;
      const ctx = stripeCanvas.getContext('2d');
      ctx.fillStyle = '#facc15';
      ctx.fillRect(0, 0, 128, 64);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(22, 0, 16, 64);
      ctx.fillRect(58, 0, 16, 64);
      ctx.fillRect(94, 0, 16, 64);
      const stripeTex = new THREE.CanvasTexture(stripeCanvas);
      stripeTex.colorSpace = THREE.SRGBColorSpace;

      const body = new THREE.Mesh(
        bodyGeo,
        new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.35, emissive: 0x713f12, emissiveIntensity: 0.25 })
      );
      group.add(body);

      // Cute eyes
      const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
      const eL = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), eyeMat);
      eL.position.set(0.11, 0.06, 0.32);
      const eR = eL.clone();
      eR.position.x = -0.11;
      group.add(eL, eR);

      // Translucent buzzing wings
      const wingGeo = new THREE.CircleGeometry(0.26, 16);
      wingGeo.scale(1.3, 0.75, 1);
      wingGeo.translate(0.24, 0, 0);
      const wingMat = new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
      });

      const rightPivot = new THREE.Group();
      rightPivot.position.set(0.05, 0.16, 0);
      const rWing = new THREE.Mesh(wingGeo, wingMat);
      rWing.rotation.x = -Math.PI / 2;
      rightPivot.add(rWing);

      const leftPivot = new THREE.Group();
      leftPivot.position.set(-0.05, 0.16, 0);
      const lWing = new THREE.Mesh(wingGeo, wingMat);
      lWing.rotation.x = -Math.PI / 2;
      lWing.scale.x = -1;
      leftPivot.add(lWing);

      group.add(rightPivot, leftPivot);
      group.scale.setScalar(1.35);

      return {
        group,
        leftPivot,
        rightPivot,
        kind: 'bee',
        flapSpeed: 38,
        trailColor: 0xfde047,
      };
    }

    // Normal or Rainbow Butterfly
    const isRainbow = kind === 'rainbow';
    const palette = BUTTERFLY_PALETTES[paletteIndex % BUTTERFLY_PALETTES.length];
    const wingTex = this.createButterflyWingTexture(palette, isRainbow);

    // Body
    const bodyMat = new THREE.MeshStandardMaterial({
      color: isRainbow ? 0xfef08a : 0x1e293b,
      roughness: 0.5,
      emissive: isRainbow ? 0xa855f7 : 0x000000,
      emissiveIntensity: isRainbow ? 0.5 : 0,
    });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.36, 6, 8), bodyMat);
    body.rotation.x = Math.PI / 2;
    group.add(body);

    // Antennae
    const antGeo = new THREE.CylinderGeometry(0.01, 0.01, 0.22, 5);
    const antL = new THREE.Mesh(antGeo, bodyMat);
    antL.position.set(0.05, 0.08, 0.25);
    antL.rotation.set(0.7, 0, -0.35);
    const antR = antL.clone();
    antR.position.x = -0.05;
    antR.rotation.z = 0.35;
    group.add(antL, antR);

    // Wings
    const wingGeo = new THREE.PlaneGeometry(0.75, 0.75);
    wingGeo.translate(0.375, 0, 0);
    const wingMat = new THREE.MeshBasicMaterial({
      map: wingTex,
      transparent: true,
      alphaTest: 0.2,
      side: THREE.DoubleSide,
    });

    const rightPivot = new THREE.Group();
    const rWing = new THREE.Mesh(wingGeo, wingMat);
    rWing.rotation.x = -Math.PI / 2;
    rightPivot.add(rWing);

    const leftPivot = new THREE.Group();
    const lWing = new THREE.Mesh(wingGeo, wingMat);
    lWing.rotation.x = -Math.PI / 2;
    lWing.scale.x = -1;
    leftPivot.add(lWing);

    group.add(rightPivot, leftPivot);
    group.scale.setScalar(isRainbow ? 1.5 : 1.18);

    return {
      group,
      leftPivot,
      rightPivot,
      kind,
      flapSpeed: isRainbow ? 15 : 13.5,
      trailColor: isRainbow ? 0xe879f9 : new THREE.Color(palette.primary).getHex(),
    };
  }

  clearButterflies() {
    for (const b of this.butterflies) {
      this.scene.remove(b.creature.group);
    }
    this.butterflies = [];
  }

  removeLastRoundButterflies(count) {
    if (count <= 0) return;
    const removed = this.butterflies.splice(-count, count);
    for (const b of removed) {
      this.scene.remove(b.creature.group);
      if (b.winFlower) {
        b.winFlower.isWinner = false;
        this.applyFlowerVisualState(b.winFlower);
      }
    }
    const removedSpots = this.winnerSpotlights.splice(-count, count);
    for (const s of removedSpots) {
      this.scene.remove(s);
    }
  }

  clearWinnerSpotlights() {
    for (const s of this.winnerSpotlights) {
      this.scene.remove(s);
    }
    this.winnerSpotlights = [];
  }

  spawnWinnerCelebration(flowerObj, isSpecial = false) {
    const pos = flowerObj.root.position.clone();
    const topY = flowerObj.stemHeight + 0.5;

    // Soft glowing light beam cylinder
    const beamGeo = new THREE.CylinderGeometry(0.45, 1.15, 5.5, 20, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: isSpecial ? 0xe879f9 : 0xfde047,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(pos.x, 2.75, pos.z);
    this.scene.add(beam);
    this.winnerSpotlights.push(beam);

    // 3D Confetti & Golden Sparkles burst
    const palette = [0xf43f5e, 0xfbbf24, 0x34d399, 0x38bdf8, 0xa855f7, 0xfb7185];
    const pieceGeo = new THREE.PlaneGeometry(0.16, 0.12);
    for (let i = 0; i < 42; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: palette[i % palette.length],
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(pieceGeo, mat);
      mesh.position.set(pos.x, topY, pos.z);
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.6 + Math.random() * 3.4;
      const vy = 3.2 + Math.random() * 3.8;
      this.scene.add(mesh);
      this.confetti.push({
        mesh,
        vel: new THREE.Vector3(Math.cos(angle) * speed, vy, Math.sin(angle) * speed),
        rotVel: new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8),
        life: 2.6 + Math.random() * 1.2,
      });
    }
  }

  spawnTrailSparkle(position, colorHex) {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), mat);
    mesh.position.copy(position);
    mesh.position.x += (Math.random() - 0.5) * 0.2;
    mesh.position.y += (Math.random() - 0.5) * 0.2;
    mesh.position.z += (Math.random() - 0.5) * 0.2;
    this.scene.add(mesh);
    this.trailParticles.push({ mesh, life: 0.65, maxLife: 0.65 });
  }

  // Launch 1..N butterflies with slower, graceful suspenseful decoy teases, then land on winners!
  // When keepPrevious=true, butterflies and highlighted flowers from earlier rounds remain in the garden.
  launchButterflies(winnerIds, eligibleIds, specialKind = null, keepPrevious = false) {
    if (!keepPrevious) {
      this.clearButterflies();
      this.clearWinnersHighlight();
    }

    const duration = 8.2; // slower, graceful & suspenseful flight
    const decoyPool = eligibleIds.filter((id) => !winnerIds.includes(id));
    const paletteOffset = this.butterflies.length;
    const newlyAdded = [];

    winnerIds.forEach((winId, idx) => {
      const winFlower = this.flowers.get(winId);
      if (!winFlower) return;

      const kind = idx === 0 && specialKind ? specialKind : 'normal';
      const creature = this.createCreature(kind, paletteOffset + idx);
      this.scene.add(creature.group);

      // Pick 1-2 decoy flowers for playful "pha bẻ lái"
      const decoys = [];
      const shuffledDecoys = [...decoyPool].sort(() => Math.random() - 0.5);
      if (shuffledDecoys.length >= 2) {
        decoys.push(this.flowers.get(shuffledDecoys[0]), this.flowers.get(shuffledDecoys[1]));
      } else if (shuffledDecoys.length === 1) {
        decoys.push(this.flowers.get(shuffledDecoys[0]));
      }

      // Build smooth 3D spline points
      const entryAngle = ((paletteOffset + idx) / Math.max(winnerIds.length + paletteOffset, 1)) * Math.PI * 2 + Math.random() * 0.8;
      const startPt = new THREE.Vector3(Math.cos(entryAngle) * 18, 10.5 + idx * 0.6, Math.sin(entryAngle) * 18);
      const midSky = new THREE.Vector3(Math.cos(entryAngle + 1.2) * 7.5, 6.8, Math.sin(entryAngle + 1.2) * 7.5);

      const points = [startPt, midSky];
      const teaseEvents = [];

      decoys.forEach((dec) => {
        if (!dec) return;
        const dp = dec.root.position;
        const hoverPt = new THREE.Vector3(dp.x, dec.stemHeight + 0.72, dp.z + 0.15);
        points.push(hoverPt);
        const hoverPointIndex = points.length - 1;
        // Swerve away dramatically!
        const swervePt = new THREE.Vector3(
          dp.x + (Math.random() - 0.5) * 5.2,
          dec.stemHeight + 3.6,
          dp.z + (Math.random() - 0.5) * 5.2
        );
        points.push(swervePt);
        teaseEvents.push({
          flower: dec,
          hoverPointIndex,
          zoomInT: 0,
          triggerT: 0,
          zoomOutT: 0,
          zoomedIn: false,
          fired: false,
          zoomedOut: false,
        });
      });

      // Final swoop onto the true winner's flower top
      const wp = winFlower.root.position;
      const preLand = new THREE.Vector3(wp.x + 1.2, winFlower.stemHeight + 2.6, wp.z + 1.3);
      const landPt = new THREE.Vector3(wp.x, winFlower.stemHeight + 0.62, wp.z + 0.18);
      points.push(preLand, landPt);

      // Compute exact curve parameters for each decoy tease + camera zoom-in / zoom-out
      const totalSegs = Math.max(1, points.length - 1);
      for (const ev of teaseEvents) {
        const exactT = ev.hoverPointIndex / totalSegs;
        ev.zoomInT = Math.max(0.08, exactT - 0.085);
        ev.triggerT = exactT;
        ev.zoomOutT = Math.min(0.86, exactT + 0.085);
      }

      const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.45);

      const bObj = {
        creature,
        curve,
        winFlower,
        landPt,
        t: 0,
        duration: duration + idx * 0.25,
        landed: false,
        teaseEvents,
        trailAcc: 0,
        isSpecial: Boolean(kind !== 'normal'),
        isLeadCamera: idx === 0,
      };
      this.butterflies.push(bObj);
      newlyAdded.push(bObj);
    });

    this.activeFlightButterflies = newlyAdded;
    this.camLerp = null;
    this.camZoomBlend = 0;
    this.userOverrodeFlightCam = false;

    this.isFlying = true;
    return new Promise((resolve) => {
      this.flightResolve = resolve;
    });
  }

  resetCamera() {
    this.camLerp = {
      pos: this.defaultCamPos.clone(),
      target: this.defaultTarget.clone(),
      speed: 3.5,
    };
  }

  focusOnWinner(flowerObj) {
    const wp = flowerObj.root.position;
    this.camLerp = {
      pos: new THREE.Vector3(wp.x, flowerObj.stemHeight + 2.7, wp.z + 5.2),
      target: new THREE.Vector3(wp.x, flowerObj.stemHeight + 0.3, wp.z),
      speed: 2.8,
    };
  }

  focusOnTeaseFlower(flowerObj) {
    const wp = flowerObj.root.position;
    this.camLerp = {
      pos: new THREE.Vector3(wp.x, flowerObj.stemHeight + 2.9, wp.z + 5.8),
      target: new THREE.Vector3(wp.x, flowerObj.stemHeight + 0.35, wp.z),
      speed: 4.4,
    };
  }

  zoomOutToGarden() {
    this.camLerp = {
      pos: new THREE.Vector3(0, this.defaultCamPos.y * 0.94, this.defaultCamPos.z * 0.94),
      target: new THREE.Vector3(0, 1.8, 0),
      speed: 3.1,
    };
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
      if (this.isFlying) return;
      const moved = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      if (moved > 6) return; // Was a drag, not a click

      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObjects(this.flowerMeshes, false);
      if (hits.length > 0) {
        const studentId = hits[0].object.userData.studentId;
        if (studentId) {
          // Shift + Left-Click OR Right-Click => Secretly pre-select student!
          if (e.button === 2 || e.shiftKey) {
            this.onFlowerSecretSelect(studentId);
          } else if (e.button === 0) {
            this.onFlowerClick(studentId);
          }
        }
      }
    });

    // Prevent default browser context menu on the 3D canvas so Right-Click works smoothly
    dom.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  animate = () => {
    requestAnimationFrame(this.animate);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.elapsed += dt;

    // Drift clouds gently
    for (const c of this.clouds) {
      c.userData.angle += c.userData.speed * dt;
      c.position.x = Math.cos(c.userData.angle) * c.userData.dist;
      c.position.z = Math.sin(c.userData.angle) * c.userData.dist;
      c.position.y = c.userData.baseY + Math.sin(this.elapsed * 0.5 + c.userData.angle) * 0.35;
    }

    // Animate fireflies / floating pollen
    const ffAttr = this.fireflies.geometry.attributes.position;
    for (let i = 0; i < this.fireflyMeta.length; i++) {
      const m = this.fireflyMeta[i];
      ffAttr.setXYZ(
        i,
        m.baseX + Math.sin(this.elapsed * m.speed + m.phase) * 0.65,
        m.baseY + Math.cos(this.elapsed * m.speed * 1.2 + m.phase) * 0.45,
        m.baseZ + Math.cos(this.elapsed * m.speed * 0.8 + m.phase) * 0.65
      );
    }
    ffAttr.needsUpdate = true;

    // Lively, playful flower dance animation (sway, head bob, bouncy squash-and-stretch)
    for (const f of this.flowers.values()) {
      const t = this.elapsed * f.danceSpeed + f.swayPhase;
      let rotZ = 0;
      let rotX = 0;

      if (f.student.absent) {
        // Sleepy gentle breathing
        rotZ = Math.sin(this.elapsed * 0.9 + f.swayPhase) * 0.025;
        rotX = Math.cos(this.elapsed * 0.8 + f.swayPhase) * 0.015;
        f.headGroup.rotation.z = 0;
        f.headGroup.rotation.x = 0.55;
      } else {
        // Cheerful cartoon dance sway!
        rotZ = Math.sin(t) * 0.14 + Math.sin(t * 2.0) * 0.035;
        rotX = Math.cos(t * 0.85) * 0.075;
        // Playful head tilt & rhythmic nod
        f.headGroup.rotation.z = Math.sin(t + 0.5) * 0.16;
        f.headGroup.rotation.x = f.baseHeadRotX + Math.sin(t * 2.0) * 0.07;
      }

      if (f.teaseTimer > 0) {
        f.teaseTimer = Math.max(0, f.teaseTimer - dt);
        const wobble = Math.sin(f.teaseTimer * 36) * 0.32 * (f.teaseTimer / 0.7);
        rotZ += wobble;
        const bounce = 1 + Math.sin(f.teaseTimer * 18) * 0.16;
        f.root.scale.set(bounce, bounce, bounce);
      } else {
        const cur = f.baseScale;
        f.baseScale = THREE.MathUtils.lerp(cur, f.targetScale, dt * 5);
        if (f.student.absent) {
          f.root.scale.setScalar(f.baseScale);
        } else {
          // Bouncy joyful squash-and-stretch groove
          const groove = Math.sin(t * 2.0);
          const sy = f.baseScale * (1 + groove * 0.065);
          const sxz = f.baseScale * (1 - groove * 0.032);
          f.root.scale.set(sxz, sy, sxz);
        }
      }

      f.root.rotation.z = rotZ;
      f.root.rotation.x = rotX;
    }

    // Update Butterflies
    if (this.butterflies.length > 0) {
      let allLanded = true;
      for (const b of this.butterflies) {
        const c = b.creature;
        if (!b.landed) {
          allLanded = false;
          b.t += dt / b.duration;
          const clampedT = Math.min(b.t, 1);

          // Ease-in-out timing for graceful slow-down at landing
          const easedT = clampedT < 0.85
            ? clampedT
            : 0.85 + (1 - Math.pow(1 - (clampedT - 0.85) / 0.15, 2)) * 0.15;

          const pos = b.curve.getPoint(easedT);
          const lookPos = b.curve.getPoint(Math.min(easedT + 0.02, 1));
          c.group.position.copy(pos);
          c.group.lookAt(lookPos);

          // Wing flapping
          const flap = Math.sin(this.elapsed * c.flapSpeed) * 0.95;
          c.leftPivot.rotation.z = -flap;
          c.rightPivot.rotation.z = flap;

          // Check tease decoy triggers
          for (const ev of b.teaseEvents) {
            if (!ev.fired && easedT >= ev.triggerT) {
              ev.fired = true;
              ev.flower.teaseTimer = 0.75;
              this.onTease(ev.flower.student);
            }
          }

          // Smooth cinematic camera tracking following the lead butterfly
          if (b.isLeadCamera && !this.userOverrodeFlightCam) {
            // Compute continuous smooth zoom factor:
            // rises smoothly into close-up during decoy teases & final landing, glides back out in between
            let targetZoom = THREE.MathUtils.smoothstep(easedT, 0.82, 0.99);
            let focusFlower = b.winFlower;

            for (const ev of b.teaseEvents) {
              const distT = (easedT - ev.triggerT) / 0.085;
              const bell = Math.exp(-distT * distT) * 0.92;
              if (bell > targetZoom) {
                targetZoom = bell;
                focusFlower = ev.flower;
              }
            }

            // Smoothly damp zoom blend itself so transitions never snap
            const zoomAlpha = 1 - Math.exp(-4.2 * dt);
            this.camZoomBlend = THREE.MathUtils.lerp(this.camZoomBlend, targetZoom, zoomAlpha);

            // Wide soaring follow position (tracks butterfly smoothly while keeping garden & faces in view)
            this._tmpWideTarget.set(
              pos.x * 0.78,
              THREE.MathUtils.clamp(pos.y * 0.65 + 0.7, 1.4, 5.5),
              pos.z * 0.78
            );
            this._tmpWidePos.set(
              pos.x * 0.52,
              Math.max(7.4, pos.y + 4.4),
              pos.z * 0.52 + 13.8
            );

            // Close-up flower framing position (for tease & landing)
            const fp = focusFlower.root.position;
            this._tmpCloseTarget.set(fp.x, focusFlower.stemHeight + 0.35, fp.z);
            this._tmpClosePos.set(fp.x, focusFlower.stemHeight + 2.8, fp.z + 5.5);

            this._tmpDesiredPos.lerpVectors(this._tmpWidePos, this._tmpClosePos, this.camZoomBlend);
            this._tmpDesiredTarget.lerpVectors(this._tmpWideTarget, this._tmpCloseTarget, this.camZoomBlend);

            // Frame-rate-independent exponential damping for buttery-smooth motion
            const posAlpha = 1 - Math.exp(-3.4 * dt);
            const tgtAlpha = 1 - Math.exp(-5.0 * dt);
            this.camera.position.lerp(this._tmpDesiredPos, posAlpha);
            this.controls.target.lerp(this._tmpDesiredTarget, tgtAlpha);
          }

          // Sparkle trail for special guests (and subtle trail for normal)
          b.trailAcc += dt;
          const interval = b.isSpecial ? 0.035 : 0.11;
          if (b.trailAcc >= interval) {
            b.trailAcc = 0;
            this.spawnTrailSparkle(pos, c.trailColor);
          }

          if (clampedT >= 1) {
            b.landed = true;
            c.group.position.copy(b.landPt);
            c.group.rotation.set(0.25, 0, 0);
            b.winFlower.isWinner = true;
            this.applyFlowerVisualState(b.winFlower);
            this.spawnWinnerCelebration(b.winFlower, b.isSpecial);
          }
        } else {
          // Perched gently on flower — calm wing breathing
          const calmFlap = 0.35 + Math.sin(this.elapsed * 3.2) * 0.32;
          c.leftPivot.rotation.z = -calmFlap;
          c.rightPivot.rotation.z = calmFlap;
          // Follow flower gentle sway
          c.group.position.set(
            b.winFlower.root.position.x,
            b.winFlower.stemHeight * b.winFlower.root.scale.y + 0.62,
            b.winFlower.root.position.z + 0.18
          );
        }
      }

      if (this.isFlying && allLanded) {
        this.isFlying = false;
        const latest = this.activeFlightButterflies || this.butterflies;
        // Focus camera on newest winner if 1 new butterfly landed, else wide view
        if (latest.length === 1) {
          this.focusOnWinner(latest[0].winFlower);
        } else {
          this.resetCamera();
        }
        if (this.flightResolve) {
          const done = this.flightResolve;
          this.flightResolve = null;
          done();
        }
      }
    }

    // Update 3D Confetti
    for (let i = this.confetti.length - 1; i >= 0; i--) {
      const p = this.confetti[i];
      p.life -= dt;
      p.vel.y -= 6.8 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.rotVel.x * dt;
      p.mesh.rotation.y += p.rotVel.y * dt;
      p.mesh.rotation.z += p.rotVel.z * dt;
      if (p.mesh.position.y < 0.05) {
        p.mesh.position.y = 0.05;
        p.vel.multiplyScalar(0.5);
      }
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        p.mesh.material.dispose();
        this.confetti.splice(i, 1);
      }
    }

    // Update Trail Sparkles
    for (let i = this.trailParticles.length - 1; i >= 0; i--) {
      const tp = this.trailParticles[i];
      tp.life -= dt;
      const ratio = Math.max(0, tp.life / tp.maxLife);
      tp.mesh.scale.setScalar(ratio);
      tp.mesh.material.opacity = ratio * 0.9;
      if (tp.life <= 0) {
        this.scene.remove(tp.mesh);
        tp.mesh.geometry.dispose();
        tp.mesh.material.dispose();
        this.trailParticles.splice(i, 1);
      }
    }

    // Smooth camera choreography (frame-rate independent exponential damping)
    if (this.camLerp) {
      const alpha = 1 - Math.exp(-this.camLerp.speed * dt);
      this.camera.position.lerp(this.camLerp.pos, alpha);
      this.controls.target.lerp(this.camLerp.target, alpha);
      if (
        this.camera.position.distanceTo(this.camLerp.pos) < 0.05 &&
        this.controls.target.distanceTo(this.camLerp.target) < 0.05
      ) {
        this.camLerp = null;
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };
}
