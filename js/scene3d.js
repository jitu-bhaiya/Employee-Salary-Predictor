import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  getCameraPreset,
  normalizeBreakdownPillars,
  normalizeGrowthTowers,
} from './scene3dMath.js';

const DECK_TOP_Y = 0;
const PLINTH_H = 0.14;
const COLLAR_H = 0.065;
const CAP_H = 0.095;

const THEME_PALETTES = {
  light: {
    bg: 0xeef3fb,
    fog: 0xeef3fb,
    floor: 0xe5edf8,
    deckBase: '#f8fbff',
    deckRing: 'rgba(37, 99, 235, 0.14)',
    deckGrid: 'rgba(15, 23, 42, 0.07)',
    deckCenter: 'rgba(255, 255, 255, 0.92)',
    deckEdge: 'rgba(219, 231, 248, 0.95)',
    rimColor: 0xcbd5e1,
    plinthColor: 0x334155,
    collarColor: 0xe2e8f0,
    inlayColor: 0x2563eb,
    labelBg: 'rgba(255, 255, 255, 0.92)',
    labelBorder: 'rgba(148, 163, 184, 0.45)',
    labelText: '#0f172a',
    labelActiveBg: '#2563eb',
    labelActiveText: '#ffffff',
    exposure: 1.02,
    keyIntensity: 2.0,
    hemiSky: 0xe0f2fe,
    hemiGround: 0x94a3b8,
    hemiIntensity: 0.95,
    arcColor: 0x059669,
    arcEmissive: 0x10b981,
  },
  dark: {
    bg: 0x091122,
    fog: 0x091122,
    floor: 0x070d1b,
    deckBase: '#111c33',
    deckRing: 'rgba(96, 165, 250, 0.22)',
    deckGrid: 'rgba(148, 163, 184, 0.12)',
    deckCenter: 'rgba(30, 41, 69, 0.92)',
    deckEdge: 'rgba(13, 22, 41, 0.98)',
    rimColor: 0x1e293b,
    plinthColor: 0x1e293b,
    collarColor: 0x94a3b8,
    inlayColor: 0x3b82f6,
    labelBg: 'rgba(15, 23, 42, 0.92)',
    labelBorder: 'rgba(100, 116, 139, 0.45)',
    labelText: '#e2e8f0',
    labelActiveBg: '#3b82f6',
    labelActiveText: '#ffffff',
    exposure: 0.96,
    keyIntensity: 1.78,
    hemiSky: 0x93c5fd,
    hemiGround: 0x0f172a,
    hemiIntensity: 0.52,
    arcColor: 0x10b981,
    arcEmissive: 0x34d399,
  },
};

function detectSoftwareWebGL() {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return { available: false, isSoftware: false };
    const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = debugExt
      ? String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) || '')
      : String(gl.getParameter(gl.RENDERER) || '');
    const isSoftware = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { available: true, isSoftware, rendererStr };
  } catch {
    return { available: false, isSoftware: false };
  }
}

function createContactShadowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.44)');
  grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.16)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStudioDeckTexture(palette, maxAnisotropy) {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const c = size / 2;

  const radial = ctx.createRadialGradient(c, c, size * 0.04, c, c, size * 0.5);
  radial.addColorStop(0, palette.deckCenter);
  radial.addColorStop(1, palette.deckEdge);
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, size, size);

  // Subtle architectural grid
  ctx.strokeStyle = palette.deckGrid;
  ctx.lineWidth = 1.2;
  const step = size / 16;
  for (let i = step; i < size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // Concentric technical calibration rings
  ctx.strokeStyle = palette.deckRing;
  ctx.lineWidth = 2;
  [0.18, 0.31, 0.43, 0.475].forEach((r) => {
    ctx.beginPath();
    ctx.arc(c, c, size * r, 0, Math.PI * 2);
    ctx.stroke();
  });

  // Subtle radial tick marks around outer bezel
  ctx.lineWidth = 1.5;
  for (let deg = 0; deg < 360; deg += 15) {
    const rad = (deg * Math.PI) / 180;
    const inner = deg % 45 === 0 ? size * 0.445 : size * 0.46;
    const outer = size * 0.475;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(rad) * inner, c + Math.sin(rad) * inner);
    ctx.lineTo(c + Math.cos(rad) * outer, c + Math.sin(rad) * outer);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(maxAnisotropy || 4, 8);
  tex.needsUpdate = true;
  return tex;
}

function createLabelTexture(text, palette, isActive) {
  const width = 256;
  const height = 84;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, width, height);

  const r = 16;
  const pad = 6;
  const w = width - pad * 2;
  const h = height - pad * 2;
  ctx.beginPath();
  ctx.moveTo(pad + r, pad);
  ctx.lineTo(pad + w - r, pad);
  ctx.quadraticCurveTo(pad + w, pad, pad + w, pad + r);
  ctx.lineTo(pad + w, pad + h - r);
  ctx.quadraticCurveTo(pad + w, pad + h, pad + w - r, pad + h);
  ctx.lineTo(pad + r, pad + h);
  ctx.quadraticCurveTo(pad, pad + h, pad, pad + h - r);
  ctx.lineTo(pad, pad + r);
  ctx.quadraticCurveTo(pad, pad, pad + r, pad);
  ctx.closePath();

  ctx.fillStyle = isActive ? palette.labelActiveBg : palette.labelBg;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = isActive ? palette.labelActiveBg : palette.labelBorder;
  ctx.stroke();

  ctx.fillStyle = isActive ? palette.labelActiveText : palette.labelText;
  ctx.font = '700 32px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, width / 2, height / 2 + 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class SalaryScene3D {
  constructor(container, options = {}) {
    this.container = container;
    this.theme = options.theme === 'dark' ? 'dark' : 'light';
    this.mode = options.mode === 'growth' ? 'growth' : 'breakdown';
    this.onInspect = typeof options.onInspect === 'function' ? options.onInspect : () => {};

    this.disposed = false;
    this.ready = false;
    this.rafId = 0;
    this.renderPending = false;
    this.cooldownTimer = 0;
    this.lastFrameTime = 0;

    this.descriptors = [];
    this.pillarItems = [];
    this.hitMeshes = [];
    this.selectedIndex = 0;
    this.hoveredIndex = -1;

    this.cameraGoal = null;
    this.targetGoal = null;
    this.pointerDownPos = null;
    this.lastHoverCheck = 0;

    this.raycaster = new THREE.Raycaster();
    this.pointerNdc = new THREE.Vector2();

    const probe = detectSoftwareWebGL();
    this.isSoftwareGl = probe.isSoftware;

    if (!probe.available || !container) {
      this._renderFallback('3D WebGL preview is unavailable on this browser — all charts and reports remain active below.');
      return;
    }

    try {
      this._initScene();
      this.ready = true;
    } catch (err) {
      console.error('SalaryScene3D initialization failed:', err);
      this._renderFallback('3D WebGL preview could not initialize on this device.');
    }
  }

  _renderFallback(message) {
    if (!this.container) return;
    this.container.innerHTML = `<div class="stage3d-fallback">${message}</div>`;
  }

  _initScene() {
    const palette = THEME_PALETTES[this.theme];
    const width = Math.max(this.container.clientWidth || 560, 260);
    const height = Math.max(this.container.clientHeight || 310, 220);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(palette.bg);
    this.scene.fog = new THREE.Fog(palette.fog, 14, 30);

    this.camera = new THREE.PerspectiveCamera(37, width / height, 0.1, 80);
    this.activePreset = 'isometric';
    const iso = getCameraPreset('isometric', width / height);
    this.camera.position.set(...iso.position);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height, false);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = palette.exposure;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    if (!this.isSoftwareGl) {
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
    }

    this.canvas = this.renderer.domElement;
    this.canvas.className = 'stage3d-canvas';
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute(
      'aria-label',
      'Interactive 3D salary visualization. Drag to rotate, scroll to zoom, click any 3D pillar to inspect details.'
    );
    this.container.innerHTML = '';
    this.container.appendChild(this.canvas);

    // Studio environment reflection map (consistent across GPU & software GL)
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.roomEnv = new RoomEnvironment();
    this.envRenderTarget = this.pmremGenerator.fromScene(this.roomEnv, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    this.roomEnv.dispose();
    this.pmremGenerator.dispose();

    // Studio lighting rig
    this.hemiLight = new THREE.HemisphereLight(
      palette.hemiSky,
      palette.hemiGround,
      palette.hemiIntensity
    );
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff7ed, palette.keyIntensity);
    this.keyLight.position.set(6.4, 9.6, 5.8);
    if (!this.isSoftwareGl) {
      this.keyLight.castShadow = true;
      this.keyLight.shadow.mapSize.set(1024, 1024);
      this.keyLight.shadow.camera.near = 1;
      this.keyLight.shadow.camera.far = 26;
      this.keyLight.shadow.camera.left = -6.2;
      this.keyLight.shadow.camera.right = 6.2;
      this.keyLight.shadow.camera.top = 6.2;
      this.keyLight.shadow.camera.bottom = -6.2;
      this.keyLight.shadow.bias = -0.0005;
      this.keyLight.shadow.normalBias = 0.02;
    }
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x93c5fd, 0.9);
    this.rimLight.position.set(-6.5, 5.2, -5.8);
    this.scene.add(this.rimLight);

    // Controls
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.target.set(...iso.target);
    this.controls.enablePan = false;
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.075;
    this.controls.minDistance = 5.4;
    this.controls.maxDistance = 13.8;
    this.controls.minPolarAngle = 0.24;
    this.controls.maxPolarAngle = Math.PI * 0.455;
    this.controls.rotateSpeed = 0.78;
    this.controls.zoomSpeed = 0.75;
    this.controls.update();

    this.controls.addEventListener('start', () => {
      this.cameraGoal = null;
      this.targetGoal = null;
    });
    this.controls.addEventListener('change', () => {
      this.requestRender();
    });

    // Shared reusable geometries & textures
    this.contactShadowTex = createContactShadowTexture();
    this.sharedPlinthGeo = new RoundedBoxGeometry(0.84, PLINTH_H, 0.84, 3, 0.032);
    this.sharedShaftGeo = new RoundedBoxGeometry(0.66, 1, 0.66, 4, 0.075);
    this.sharedCollarGeo = new RoundedBoxGeometry(0.74, COLLAR_H, 0.74, 3, 0.022);
    this.sharedCapGeo = new RoundedBoxGeometry(0.54, CAP_H, 0.54, 3, 0.032);
    this.sharedShadowGeo = new THREE.CircleGeometry(0.62, 24);
    this.sharedLabelGeo = new THREE.PlaneGeometry(0.96, 0.315);
    this.sharedNodeGeo = new THREE.SphereGeometry(0.105, 18, 14);

    // Build architectural pedestal & dynamic groups
    this._buildPedestal();

    this.pillarsGroup = new THREE.Group();
    this.scene.add(this.pillarsGroup);

    this.growthOverlayGroup = new THREE.Group();
    this.scene.add(this.growthOverlayGroup);

    // Selection halo ring
    const haloGeo = new THREE.RingGeometry(0.54, 0.62, 32);
    this.haloMat = new THREE.MeshBasicMaterial({
      color: palette.inlayColor,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.selectionHalo = new THREE.Mesh(haloGeo, this.haloMat);
    this.selectionHalo.rotation.x = -Math.PI / 2;
    this.selectionHalo.position.set(0, DECK_TOP_Y + 0.012, 0);
    this.selectionHalo.visible = false;
    this.scene.add(this.selectionHalo);

    this._bindEvents();
    this.requestRender();
  }

  _buildPedestal() {
    const palette = THEME_PALETTES[this.theme];
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    // Infinite soft horizon studio floor
    const floorGeo = new THREE.PlaneGeometry(54, 54);
    this.floorMat = new THREE.MeshStandardMaterial({
      color: palette.floor,
      roughness: 0.92,
      metalness: 0.02,
    });
    const floorMesh = new THREE.Mesh(floorGeo, this.floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = -0.34;
    floorMesh.receiveShadow = !this.isSoftwareGl;
    this.scene.add(floorMesh);

    // Pedestal group
    const pedestal = new THREE.Group();

    // Lower chamfered dark metallic skirt
    const skirtGeo = new THREE.CylinderGeometry(4.55, 4.82, 0.22, 64);
    this.skirtMat = new THREE.MeshStandardMaterial({
      color: palette.rimColor,
      roughness: 0.36,
      metalness: 0.52,
    });
    const skirt = new THREE.Mesh(skirtGeo, this.skirtMat);
    skirt.position.y = -0.23;
    skirt.receiveShadow = !this.isSoftwareGl;
    pedestal.add(skirt);

    // Upper studio deck with procedural calibration texture
    this.deckTex = createStudioDeckTexture(palette, maxAniso);
    const deckGeo = new THREE.CylinderGeometry(4.36, 4.44, 0.14, 64);
    this.deckTopMat = new THREE.MeshStandardMaterial({
      map: this.deckTex,
      roughness: 0.58,
      metalness: 0.08,
    });
    this.deckSideMat = new THREE.MeshStandardMaterial({
      color: palette.rimColor,
      roughness: 0.3,
      metalness: 0.65,
    });
    const deck = new THREE.Mesh(deckGeo, [this.deckSideMat, this.deckTopMat, this.deckSideMat]);
    deck.position.y = -0.07;
    deck.receiveShadow = !this.isSoftwareGl;
    pedestal.add(deck);

    // Flush accent bezel ring
    const bezelGeo = new THREE.RingGeometry(4.2, 4.26, 64);
    this.bezelMat = new THREE.MeshStandardMaterial({
      color: palette.inlayColor,
      roughness: 0.25,
      metalness: 0.72,
      emissive: new THREE.Color(palette.inlayColor),
      emissiveIntensity: 0.18,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const bezel = new THREE.Mesh(bezelGeo, this.bezelMat);
    bezel.rotation.x = -Math.PI / 2;
    bezel.position.y = DECK_TOP_Y + 0.004;
    pedestal.add(bezel);

    this.scene.add(pedestal);
  }

  _bindEvents() {
    this._onResize = () => {
      if (this.disposed || !this.container || !this.renderer) return;
      const w = Math.max(this.container.clientWidth || 0, 1);
      const h = Math.max(this.container.clientHeight || 0, 1);
      if (w < 10 || h < 10) return;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
      if (!this.pointerDownPos && this.activePreset) {
        const reframed = getCameraPreset(this.activePreset, w / h);
        this.camera.position.set(...reframed.position);
        this.controls.target.set(...reframed.target);
        this.controls.update();
      }
      this.requestRender();
    };

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(this._onResize);
      this.resizeObserver.observe(this.container);
    }
    window.addEventListener('resize', this._onResize);

    this._onContextLost = (e) => {
      e.preventDefault();
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
    };
    this._onContextRestored = () => {
      this.requestRender();
    };
    this.canvas.addEventListener('webglcontextlost', this._onContextLost);
    this.canvas.addEventListener('webglcontextrestored', this._onContextRestored);

    this._onPointerDown = (e) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    this._onPointerUp = (e) => {
      if (!this.pointerDownPos) return;
      const dx = e.clientX - this.pointerDownPos.x;
      const dy = e.clientY - this.pointerDownPos.y;
      this.pointerDownPos = null;
      // Treat as a click if pointer moved < 6px
      if (Math.hypot(dx, dy) < 6) {
        const hitIdx = this._raycastPillar(e);
        if (hitIdx !== -1) {
          this.setSelectedIndex(hitIdx, true);
        }
      }
    };

    this._onPointerMove = (e) => {
      const now = performance.now();
      if (now - this.lastHoverCheck < 55) return;
      this.lastHoverCheck = now;
      if (this.pointerDownPos) return; // dragging orbit
      const hitIdx = this._raycastPillar(e);
      if (hitIdx !== this.hoveredIndex) {
        this.hoveredIndex = hitIdx;
        this.canvas.style.cursor = hitIdx !== -1 ? 'pointer' : 'grab';
        this._refreshVisualHighlights();
        this.requestRender();
      }
    };

    this._onPointerLeave = () => {
      if (this.hoveredIndex !== -1) {
        this.hoveredIndex = -1;
        this.canvas.style.cursor = 'grab';
        this._refreshVisualHighlights();
        this.requestRender();
      }
    };

    this.canvas.style.cursor = 'grab';
    this.canvas.addEventListener('pointerdown', this._onPointerDown);
    this.canvas.addEventListener('pointerup', this._onPointerUp);
    this.canvas.addEventListener('pointermove', this._onPointerMove);
    this.canvas.addEventListener('pointerleave', this._onPointerLeave);
  }

  _raycastPillar(event) {
    if (!this.hitMeshes.length) return -1;
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return -1;
    this.pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.hitMeshes, false);
    if (hits.length > 0 && typeof hits[0].object.userData.pillarIndex === 'number') {
      return hits[0].object.userData.pillarIndex;
    }
    return -1;
  }

  setTheme(theme) {
    const next = theme === 'dark' ? 'dark' : 'light';
    if (next === this.theme) return;
    this.theme = next;
    if (!this.ready) return;

    const palette = THEME_PALETTES[this.theme];
    this.scene.background.setHex(palette.bg);
    this.scene.fog.color.setHex(palette.fog);
    this.floorMat.color.setHex(palette.floor);
    this.skirtMat.color.setHex(palette.rimColor);
    this.deckSideMat.color.setHex(palette.rimColor);
    this.bezelMat.color.setHex(palette.inlayColor);
    this.bezelMat.emissive.setHex(palette.inlayColor);
    this.haloMat.color.setHex(palette.inlayColor);
    this.renderer.toneMappingExposure = palette.exposure;

    this.keyLight.intensity = palette.keyIntensity;
    this.hemiLight.color.setHex(palette.hemiSky);
    this.hemiLight.groundColor.setHex(palette.hemiGround);
    this.hemiLight.intensity = palette.hemiIntensity;

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const oldTex = this.deckTex;
    this.deckTex = createStudioDeckTexture(palette, maxAniso);
    this.deckTopMat.map = this.deckTex;
    this.deckTopMat.needsUpdate = true;
    oldTex?.dispose();

    // Update pillar colors and labels for new theme
    if (this._lastPayload) {
      this.setData(this._lastPayload.breakdown, this._lastPayload.growthPoints, this._lastPayload.formatAmount);
    } else {
      this.requestRender();
    }
  }

  setMode(mode) {
    const next = mode === 'growth' ? 'growth' : 'breakdown';
    if (next === this.mode) return;
    this.mode = next;
    this.selectedIndex = 0;
    this.hoveredIndex = -1;
    if (this._lastPayload) {
      this.setData(this._lastPayload.breakdown, this._lastPayload.growthPoints, this._lastPayload.formatAmount);
    }
  }

  setCameraPreset(presetName) {
    if (!this.ready) return;
    this.activePreset = presetName;
    const preset = getCameraPreset(presetName, this.camera.aspect);
    if (this.isSoftwareGl) {
      this.camera.position.set(...preset.position);
      this.controls.target.set(...preset.target);
      this.controls.update();
      this.cameraGoal = null;
      this.targetGoal = null;
      this.requestRender();
      return;
    }
    this.cameraGoal = new THREE.Vector3(...preset.position);
    this.targetGoal = new THREE.Vector3(...preset.target);
    this.requestRender();
  }

  setData(breakdown, growthPoints, formatAmount) {
    this._lastPayload = { breakdown, growthPoints, formatAmount };
    if (!this.ready) return;

    const descriptors =
      this.mode === 'growth'
        ? normalizeGrowthTowers(growthPoints, { theme: this.theme, formatAmount })
        : normalizeBreakdownPillars(breakdown, { theme: this.theme, formatAmount });

    this.descriptors = descriptors;
    if (this.selectedIndex >= descriptors.length) {
      this.selectedIndex = 0;
    }

    const needRebuild = this.pillarItems.length !== descriptors.length;
    if (needRebuild) {
      this._rebuildPillars(descriptors);
    } else {
      this._updatePillarsInPlace(descriptors);
    }

    this._rebuildGrowthOverlay();
    this._refreshVisualHighlights();
    this._emitInspect();
    this.requestRender();
  }

  setSelectedIndex(index, emit = true) {
    if (!this.descriptors.length) return;
    const clamped = Math.max(0, Math.min(this.descriptors.length - 1, index));
    this.selectedIndex = clamped;
    this._refreshVisualHighlights();
    if (emit) this._emitInspect();
    this.requestRender();
  }

  _emitInspect() {
    const active = this.descriptors[this.selectedIndex];
    if (active) {
      this.onInspect(active, this.mode, this.descriptors);
    }
  }

  _clearPillarMeshes() {
    while (this.pillarsGroup.children.length > 0) {
      this.pillarsGroup.remove(this.pillarsGroup.children[0]);
    }
    this.pillarItems.forEach((item) => {
      item.plinthMat.dispose();
      item.shaftMat.dispose();
      item.collarMat.dispose();
      item.capMat.dispose();
      item.shadowMat.dispose();
      item.labelTex?.dispose();
      item.labelMat.dispose();
    });
    this.pillarItems = [];
    this.hitMeshes = [];
  }

  _rebuildPillars(descriptors) {
    this._clearPillarMeshes();
    const palette = THEME_PALETTES[this.theme];

    descriptors.forEach((desc, idx) => {
      const group = new THREE.Group();
      group.position.set(desc.x, DECK_TOP_Y, desc.z);

      // 1. Contact shadow disc
      const shadowMat = new THREE.MeshBasicMaterial({
        map: this.contactShadowTex,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      });
      const shadowDisc = new THREE.Mesh(this.sharedShadowGeo, shadowMat);
      shadowDisc.rotation.x = -Math.PI / 2;
      shadowDisc.position.y = 0.007;
      group.add(shadowDisc);

      // 2. Chamfered brushed metallic plinth base
      const plinthMat = new THREE.MeshStandardMaterial({
        color: palette.plinthColor,
        roughness: 0.32,
        metalness: 0.68,
      });
      const plinth = new THREE.Mesh(this.sharedPlinthGeo, plinthMat);
      plinth.position.y = PLINTH_H / 2;
      plinth.castShadow = !this.isSoftwareGl;
      plinth.receiveShadow = !this.isSoftwareGl;
      plinth.userData.pillarIndex = idx;
      group.add(plinth);

      // 3. Core satin-lacquer sculptural shaft
      const shaftMat = new THREE.MeshPhysicalMaterial({
        color: desc.colorHex,
        roughness: 0.24,
        metalness: 0.12,
        clearcoat: 0.48,
        clearcoatRoughness: 0.18,
        envMapIntensity: 0.65,
      });
      const shaft = new THREE.Mesh(this.sharedShaftGeo, shaftMat);
      shaft.castShadow = !this.isSoftwareGl;
      shaft.receiveShadow = !this.isSoftwareGl;
      shaft.userData.pillarIndex = idx;
      group.add(shaft);

      // 4. Anodized metallic top collar
      const collarMat = new THREE.MeshStandardMaterial({
        color: palette.collarColor,
        roughness: 0.2,
        metalness: 0.84,
      });
      const collar = new THREE.Mesh(this.sharedCollarGeo, collarMat);
      collar.castShadow = !this.isSoftwareGl;
      collar.userData.pillarIndex = idx;
      group.add(collar);

      // 5. Luminous beveled accent crown cap
      const capMat = new THREE.MeshStandardMaterial({
        color: desc.accentHex,
        emissive: new THREE.Color(desc.accentHex),
        emissiveIntensity: 0.26,
        roughness: 0.18,
        metalness: 0.35,
      });
      const cap = new THREE.Mesh(this.sharedCapGeo, capMat);
      cap.castShadow = !this.isSoftwareGl;
      cap.userData.pillarIndex = idx;
      group.add(cap);

      // 6. Front angled deck label plaque
      const isSelected = idx === this.selectedIndex;
      const labelTex = createLabelTexture(desc.shortLabel, palette, isSelected);
      const labelMat = new THREE.MeshBasicMaterial({
        map: labelTex,
        transparent: true,
        polygonOffset: true,
        polygonOffsetFactor: -3,
      });
      const labelMesh = new THREE.Mesh(this.sharedLabelGeo, labelMat);
      labelMesh.position.set(0, 0.095, 0.72);
      labelMesh.rotation.x = -Math.PI * 0.32;
      labelMesh.userData.pillarIndex = idx;
      group.add(labelMesh);

      const initialHeight = this.isSoftwareGl ? desc.height : Math.max(0.2, desc.height * 0.45);
      const item = {
        index: idx,
        group,
        plinth,
        shaft,
        collar,
        cap,
        labelMesh,
        plinthMat,
        shaftMat,
        collarMat,
        capMat,
        shadowMat,
        labelMat,
        labelTex,
        labelText: desc.shortLabel,
        labelActive: isSelected,
        currentHeight: initialHeight,
        targetHeight: desc.height,
        targetX: desc.x,
        targetZ: desc.z,
      };

      this._applyPillarHeight(item, initialHeight);
      this.pillarsGroup.add(group);
      this.pillarItems.push(item);
      this.hitMeshes.push(plinth, shaft, collar, cap, labelMesh);
    });
  }

  _updatePillarsInPlace(descriptors) {
    const palette = THEME_PALETTES[this.theme];
    descriptors.forEach((desc, idx) => {
      const item = this.pillarItems[idx];
      if (!item) return;
      item.targetHeight = desc.height;
      item.targetX = desc.x;
      item.targetZ = desc.z;
      item.plinthMat.color.setHex(palette.plinthColor);
      item.collarMat.color.setHex(palette.collarColor);
      item.shaftMat.color.setHex(desc.colorHex);
      item.capMat.color.setHex(desc.accentHex);
      item.capMat.emissive.setHex(desc.accentHex);

      if (this.isSoftwareGl) {
        item.currentHeight = desc.height;
        item.group.position.set(desc.x, DECK_TOP_Y, desc.z);
        this._applyPillarHeight(item, desc.height);
      }

      const isActive = idx === this.selectedIndex;
      item.labelTex?.dispose();
      item.labelTex = createLabelTexture(desc.shortLabel, palette, isActive);
      item.labelMat.map = item.labelTex;
      item.labelMat.needsUpdate = true;
      item.labelText = desc.shortLabel;
      item.labelActive = isActive;
    });
  }

  _applyPillarHeight(item, h) {
    const shaftH = Math.max(0.14, h);
    item.shaft.scale.set(1, shaftH, 1);
    item.shaft.position.y = PLINTH_H + shaftH / 2;
    item.collar.position.y = PLINTH_H + shaftH + COLLAR_H / 2 - 0.015;
    item.cap.position.y = PLINTH_H + shaftH + COLLAR_H + CAP_H / 2 - 0.025;
  }

  _clearGrowthOverlay() {
    while (this.growthOverlayGroup.children.length > 0) {
      const child = this.growthOverlayGroup.children[0];
      this.growthOverlayGroup.remove(child);
      if (child.geometry && child.geometry !== this.sharedNodeGeo) {
        child.geometry.dispose();
      }
      if (child.material && !Array.isArray(child.material)) {
        child.material.dispose();
      }
    }
  }

  _rebuildGrowthOverlay() {
    this._clearGrowthOverlay();
    if (this.mode !== 'growth' || this.pillarItems.length < 2) return;

    const palette = THEME_PALETTES[this.theme];
    const curvePoints = this.pillarItems.map((item) => {
      const topY = PLINTH_H + item.currentHeight + COLLAR_H + CAP_H + 0.28;
      return new THREE.Vector3(item.group.position.x, topY, item.group.position.z);
    });

    const curve = new THREE.CatmullRomCurve3(curvePoints);
    const tubeGeo = new THREE.TubeGeometry(curve, 44, 0.036, 10, false);
    const tubeMat = new THREE.MeshStandardMaterial({
      color: palette.arcColor,
      emissive: new THREE.Color(palette.arcEmissive),
      emissiveIntensity: 0.34,
      roughness: 0.22,
      metalness: 0.6,
    });
    const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
    this.growthOverlayGroup.add(tubeMesh);

    const nodeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(palette.arcEmissive),
      emissiveIntensity: 0.45,
      roughness: 0.14,
      metalness: 0.4,
    });

    curvePoints.forEach((pt) => {
      const node = new THREE.Mesh(this.sharedNodeGeo, nodeMat);
      node.position.copy(pt);
      this.growthOverlayGroup.add(node);
    });
  }

  _refreshVisualHighlights() {
    const palette = THEME_PALETTES[this.theme];
    const focusIdx = this.hoveredIndex !== -1 ? this.hoveredIndex : this.selectedIndex;

    this.pillarItems.forEach((item, idx) => {
      const isSelected = idx === this.selectedIndex;
      const isHovered = idx === this.hoveredIndex;
      const scaleXZ = isHovered ? 1.07 : isSelected ? 1.04 : 1.0;
      item.group.scale.set(scaleXZ, 1, scaleXZ);
      item.capMat.emissiveIntensity = isHovered ? 0.82 : isSelected ? 0.62 : 0.24;

      if (item.labelActive !== isSelected) {
        item.labelTex?.dispose();
        item.labelTex = createLabelTexture(item.labelText, palette, isSelected);
        item.labelMat.map = item.labelTex;
        item.labelMat.needsUpdate = true;
        item.labelActive = isSelected;
      }
    });

    const focusItem = this.pillarItems[focusIdx];
    if (focusItem) {
      this.selectionHalo.visible = true;
      this.selectionHalo.position.set(
        focusItem.group.position.x,
        DECK_TOP_Y + 0.014,
        focusItem.group.position.z
      );
    } else {
      this.selectionHalo.visible = false;
    }
  }

  requestRender() {
    if (this.disposed || !this.ready) return;
    if (this.renderPending) return;
    this.renderPending = true;
    this.rafId = requestAnimationFrame((now) => this._tick(now));
  }

  _afterSoftwareDraw() {
    if (!this.isSoftwareGl || !this.renderer) return;
    const gl = this.renderer.getContext();
    if (gl && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (sync) {
        gl.flush();
        // Chromium WebGL2 enforces MAX_CLIENT_WAIT_TIMEOUT_WEBGL === 0
        gl.clientWaitSync(sync, gl.SYNC_FLUSH_COMMANDS_BIT, 0);
        gl.deleteSync(sync);
      }
    }
  }

  _tick(now) {
    this.renderPending = false;
    this.rafId = 0;
    if (this.disposed || !this.ready) return;

    const dt = this.lastFrameTime ? Math.min(0.05, (now - this.lastFrameTime) / 1000) : 0.016;
    this.lastFrameTime = now;

    let stillAnimating = false;

    // Smooth pillar height and position damping (instant on software GL)
    let growthMoved = false;
    for (const item of this.pillarItems) {
      const dh = Math.abs(item.targetHeight - item.currentHeight);
      if (dh > 0.002) {
        item.currentHeight = this.isSoftwareGl
          ? item.targetHeight
          : THREE.MathUtils.damp(item.currentHeight, item.targetHeight, 9, dt);
        this._applyPillarHeight(item, item.currentHeight);
        growthMoved = true;
        if (!this.isSoftwareGl) stillAnimating = true;
      }
      const dx = Math.abs(item.targetX - item.group.position.x);
      const dz = Math.abs(item.targetZ - item.group.position.z);
      if (dx > 0.002 || dz > 0.002) {
        item.group.position.x = this.isSoftwareGl
          ? item.targetX
          : THREE.MathUtils.damp(item.group.position.x, item.targetX, 9, dt);
        item.group.position.z = this.isSoftwareGl
          ? item.targetZ
          : THREE.MathUtils.damp(item.group.position.z, item.targetZ, 9, dt);
        growthMoved = true;
        if (!this.isSoftwareGl) stillAnimating = true;
      }
    }

    if (growthMoved && this.mode === 'growth') {
      this._rebuildGrowthOverlay();
    }

    // Smooth camera preset transition
    if (this.cameraGoal && this.targetGoal) {
      this.camera.position.lerp(this.cameraGoal, 1 - Math.exp(-7 * dt));
      this.controls.target.lerp(this.targetGoal, 1 - Math.exp(-7 * dt));
      if (
        this.camera.position.distanceTo(this.cameraGoal) < 0.02 &&
        this.controls.target.distanceTo(this.targetGoal) < 0.02
      ) {
        this.camera.position.copy(this.cameraGoal);
        this.controls.target.copy(this.targetGoal);
        this.cameraGoal = null;
        this.targetGoal = null;
      } else {
        stillAnimating = true;
      }
    }

    if (this.controls.enableDamping) {
      const changed = this.controls.update();
      if (changed) stillAnimating = true;
    } else {
      this.controls.update();
    }

    this.renderer.render(this.scene, this.camera);
    this._afterSoftwareDraw();

    if (stillAnimating) {
      if (this.isSoftwareGl) {
        window.clearTimeout(this.cooldownTimer);
        this.cooldownTimer = window.setTimeout(() => this.requestRender(), 80);
      } else {
        this.requestRender();
      }
    }
  }

  dispose() {
    this.disposed = true;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    window.clearTimeout(this.cooldownTimer);
    window.removeEventListener('resize', this._onResize);
    this.resizeObserver?.disconnect();
    if (this.canvas) {
      this.canvas.removeEventListener('webglcontextlost', this._onContextLost);
      this.canvas.removeEventListener('webglcontextrestored', this._onContextRestored);
      this.canvas.removeEventListener('pointerdown', this._onPointerDown);
      this.canvas.removeEventListener('pointerup', this._onPointerUp);
      this.canvas.removeEventListener('pointermove', this._onPointerMove);
      this.canvas.removeEventListener('pointerleave', this._onPointerLeave);
    }
    this._clearPillarMeshes();
    this._clearGrowthOverlay();
    this.sharedPlinthGeo?.dispose();
    this.sharedShaftGeo?.dispose();
    this.sharedCollarGeo?.dispose();
    this.sharedCapGeo?.dispose();
    this.sharedShadowGeo?.dispose();
    this.sharedLabelGeo?.dispose();
    this.sharedNodeGeo?.dispose();
    this.contactShadowTex?.dispose();
    this.deckTex?.dispose();
    this.envRenderTarget?.dispose();
    this.controls?.dispose();
    this.renderer?.dispose();
  }
}
