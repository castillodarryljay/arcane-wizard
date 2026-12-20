import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ArcaneAudio } from './audio';
import { AvatarRig } from './avatarRig';
import {
  CLASSES,
  createCustomizationState,
  setCustomizationClass,
} from './customization';
import { GestureDrillTracker } from './gestureDrill';
import { GestureRecognizer } from './gestureRecognizer';
import {
  formatCameraError,
  HandTracker,
  listVideoCameras,
} from './handTracking';
import { LanMultiplayer, type LanMessage } from './lanMultiplayer';
import { MagicCircleSystem } from './magicCircles';
import { MovementController } from './movementController';
import {
  awardHitXp,
  awardWinXp,
  enemyDamageForLevel,
  enemyFireIntervalForLevel,
  enemyMaxHpForLevel,
  levelFromXp,
  loadProgression,
  XP_PER_LEVEL,
  xpProgressInLevel,
} from './progression';
import {
  loadCalibration,
  loadSettings,
  saveCalibration,
  saveSettings,
} from './settings';
import {
  computeSpellHitEffect,
  cooldownRemainingRatio,
  SPELL_SPECS,
  tryConsumeSpell,
  type SpellId,
} from './spellRules';
import { SpellSystem } from './spellSystem';
import type {
  CalibrationData,
  CameraDeviceInfo,
  CustomizationState,
  DuelMode,
  GameScreen,
  GameSettings,
  GestureName,
  HudSnapshot,
  InputMode,
  LanConnectionState,
  MageClassId,
  ProgressionState,
  RunSummary,
} from './types';
import { applyFastHudRefs, type HudDomRefs } from './ui';

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onCalibrationProgress: (progress: {
    pct: number;
    moveDetected: boolean;
    castDetected: boolean;
    brightness: number;
    lowLight: boolean;
    done: boolean;
    hint: string;
  }) => void;
  onCamerasChange: (cameras: CameraDeviceInfo[]) => void;
  onCameraError: (message: string | null) => void;
  onLanStateChange: (state: LanConnectionState, detail?: string) => void;
}

const _aimDir = new THREE.Vector3();
const _enemyToCam = new THREE.Vector3();
const _camBasePos = new THREE.Vector3(0, 1.65, 8);
const _lookTarget = new THREE.Vector3(0, 1.7, -5.5);
const _remoteOrigin = new THREE.Vector3();
const _remoteDir = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _dummy = new THREE.Object3D();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function createRuneFloorTexture(): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    const bg = ctx.createRadialGradient(cx, cy, 20, cx, cy, size * 0.5);
    bg.addColorStop(0, '#2c1e4a');
    bg.addColorStop(0.55, '#1e1336');
    bg.addColorStop(1, '#140c24');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 1400; i++) {
      const rx = Math.random() * size;
      const ry = Math.random() * size;
      const alpha = 0.03 + Math.random() * 0.05;
      ctx.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha * 1.4})`;
      ctx.fillRect(rx, ry, 2, 2);
    }

    ctx.strokeStyle = 'rgba(233, 196, 106, 0.36)';
    ctx.lineWidth = 3;
    [100, 155, 222].forEach((r) => {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    });

    ctx.strokeStyle = 'rgba(138, 92, 226, 0.28)';
    ctx.lineWidth = 2;
    [128, 190].forEach((r) => {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    });

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 100, cy + Math.sin(a) * 100);
      ctx.lineTo(cx + Math.cos(a) * 222, cy + Math.sin(a) * 222);
      ctx.strokeStyle = 'rgba(233, 196, 106, 0.22)';
      ctx.stroke();

      const gx = cx + Math.cos(a + Math.PI / 8) * 190;
      const gy = cy + Math.sin(a + Math.PI / 8) * 190;
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(a + Math.PI / 8);
      ctx.strokeStyle = 'rgba(233, 196, 106, 0.55)';
      ctx.lineWidth = 2;
      ctx.strokeRect(-7, -7, 14, 14);
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class ArcaneGameEngine {
  private readonly mountEl: HTMLElement;
  private readonly callbacks: EngineCallbacks;
  private readonly hudRefs: HudDomRefs;
  private readonly isSoftwareGl: boolean;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly cam: THREE.PerspectiveCamera;
  private readonly ambientDust: THREE.InstancedMesh;
  private readonly dustBase: { x: number; y: number; z: number; phase: number; speed: number }[] = [];
  private readonly disposableGeos: THREE.BufferGeometry[] = [];
  private readonly disposableMats: THREE.Material[] = [];
  private readonly disposableTextures: THREE.Texture[] = [];
  private envTarget: THREE.WebGLRenderTarget | null = null;

  private readonly handTracker = new HandTracker();
  private readonly gestureRecognizer = new GestureRecognizer(0.12);
  private readonly movementController: MovementController;
  private readonly spellSystem: SpellSystem;
  private readonly magicCircles: MagicCircleSystem;
  private readonly avatarRig: AvatarRig;
  private readonly drillTracker = new GestureDrillTracker();
  private readonly lan: LanMultiplayer;
  private readonly audio = new ArcaneAudio();

  private settings: GameSettings;
  private calibration: CalibrationData;
  private customization: CustomizationState;
  private progression: ProgressionState;

  // Game state
  private screen: GameScreen = 'title';
  private inputMode: InputMode = 'webcam';
  private duelMode: DuelMode = 'duel';
  private pendingDuelMode: DuelMode = 'duel';
  private hp = 100;
  private readonly maxHp = 100;
  private hpGhost = 100;
  private mp = 100;
  private readonly maxMp = 100;
  private ehp = 120;
  private eMax = 120;
  private ehpGhost = 120;
  private enemyLevel = 1;
  private shieldRemaining = 0;
  private burnRemaining = 0;
  private slowRemaining = 0;
  private chargeSec = 0;
  private damageFlash = 0;
  private trauma = 0;
  private hitstopTimer = 0;
  private combo = 0;
  private comboResetTimer = 0;
  private roundBanner: string | null = null;
  private roundBannerTimer = 0;
  private runSummary: RunSummary | null = null;

  // LAN remote player state
  private opponentClass: MageClassId | null = null;
  private remoteX = 0;
  private remoteZ = -6;
  private remoteShield = false;
  private remoteHp = 100;
  private lastLanStateSendSec = 0;

  // Run stats
  private runXpEarned = 0;
  private runHitsLanded = 0;
  private runDamageTaken = 0;
  private runElapsed = 0;

  // Timers & input
  private cooldowns: Record<string, number> = {};
  private enemyNextShotAt = 2.0;
  private aim = new THREE.Vector2(0, 0);
  private keysPressed = new Set<string>();
  private mouseDownRight = false;
  private mouseDownLeft = false;
  private lastFrameSec = 0;
  private elapsedSec = 0;
  private lastHudPushSec = 0;
  private frameId = 0;
  private disposed = false;

  // Tracking status
  private lastMoveGesture: GestureName = 'none';
  private lastCastGesture: GestureName = 'none';
  private lastHandStatus: HudSnapshot['handStatus'] = 'practice';
  private lastLowLight = false;
  private lastBrightness = 120;
  private handsSeenAt = 0;

  // Calibration sampling accumulator
  private calHoldSec = 0;
  private calMoveSum = { x: 0, y: 0, span: 0 };
  private calCastSum = { x: 0, y: 0, span: 0 };
  private calBrightSum = 0;
  private calSamples = 0;

  constructor(mountEl: HTMLElement, hudRefs: HudDomRefs, callbacks: EngineCallbacks) {
    this.mountEl = mountEl;
    this.hudRefs = hudRefs;
    this.callbacks = callbacks;

    this.settings = loadSettings();
    this.calibration = loadCalibration();
    this.customization = createCustomizationState();
    this.progression = loadProgression();
    this.movementController = new MovementController(this.calibration);
    this.audio.setMuted(this.settings.muted);

    this.lan = new LanMultiplayer({
      onStateChange: (state, detail) => {
        this.callbacks.onLanStateChange(state, detail);
        if (state === 'connected') {
          this.lan.send({ type: 'hello', mageClass: this.customization.mageClass });
        } else if (state === 'disconnected' && this.duelMode === 'lan_pvp' && this.screen === 'playing') {
          this.roundBanner = 'Opponent disconnected';
          this.roundBannerTimer = 3.0;
        }
        this.pushHudSnapshot(true);
      },
      onMessage: (msg) => this.handleLanMessage(msg),
    });

    this.isSoftwareGl = detectSoftwareGl();

    const width = Math.max(1, mountEl.clientWidth || window.innerWidth);
    const height = Math.max(1, mountEl.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(width, height);
    mountEl.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x120920);
    this.scene.fog = new THREE.FogExp2(0x120920, 0.028);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envTarget.texture;
    pmrem.dispose();

    this.cam = new THREE.PerspectiveCamera(68, width / height, 0.05, 120);
    const isPortraitInit = width / height < 1;
    this.cam.position.set(0, isPortraitInit ? 2.2 : 2.65, isPortraitInit ? 12.2 : 10.6);
    _lookTarget.set(0, isPortraitInit ? 0.55 : 1.7, -5.5);
    this.cam.lookAt(_lookTarget);
    this.scene.add(this.cam);

    const hemi = new THREE.HemisphereLight(0xb2a4ff, 0x26163b, 1.05);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffe0ad, 1.75);
    key.position.set(10, 18, 12);
    if (!this.isSoftwareGl) {
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.near = 2;
      key.shadow.camera.far = 45;
      key.shadow.camera.left = -18;
      key.shadow.camera.right = 18;
      key.shadow.camera.top = 18;
      key.shadow.camera.bottom = -18;
      key.shadow.bias = -0.0005;
      key.shadow.normalBias = 0.02;
    }
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x7c5dff, 0.9);
    rim.position.set(-12, 8, -14);
    this.scene.add(rim);

    this.buildArena();
    this.ambientDust = this.buildAmbientDust();

    this.spellSystem = new SpellSystem(this.scene);
    this.magicCircles = new MagicCircleSystem(this.scene);
    this.avatarRig = new AvatarRig(
      this.scene,
      this.cam,
      this.customization.handColors.move,
      this.customization.handColors.cast,
    );

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.cam);
    }

    this.bindEvents();
    this.syncBodyState();
    this.resetRoundValues(1);
    this.pushHudSnapshot(true);

    // Draw first frame immediately so title view is never blank
    this.renderer.render(this.scene, this.cam);

    this.lastFrameSec = performance.now() / 1000;
    this.scheduleNextFrame();

    void listVideoCameras().then((cams) => {
      if (!this.disposed) this.callbacks.onCamerasChange(cams);
    });
  }

  private buildArena(): void {
    const terrainGeo = new THREE.PlaneGeometry(180, 180);
    const terrainMat = new THREE.MeshStandardMaterial({
      color: 0x160d29,
      roughness: 0.95,
      metalness: 0.05,
    });
    const terrain = new THREE.Mesh(terrainGeo, terrainMat);
    terrain.rotation.x = -Math.PI / 2;
    terrain.position.y = -0.04;
    terrain.receiveShadow = true;
    this.scene.add(terrain);
    this.disposableGeos.push(terrainGeo);
    this.disposableMats.push(terrainMat);

    const floorTex = createRuneFloorTexture();
    floorTex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this.disposableTextures.push(floorTex);

    const floorGeo = new THREE.CylinderGeometry(16, 17, 0.24, 48);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.12,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.y = -0.12;
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.disposableGeos.push(floorGeo);
    this.disposableMats.push(floorMat);

    const trimGeo = new THREE.TorusGeometry(15.6, 0.12, 8, 64);
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xe9c46a,
      emissive: 0x422d08,
      emissiveIntensity: 0.3,
      roughness: 0.25,
      metalness: 0.9,
    });
    const trim = new THREE.Mesh(trimGeo, goldMat);
    trim.rotation.x = Math.PI / 2;
    trim.position.y = 0.04;
    this.scene.add(trim);
    this.disposableGeos.push(trimGeo);
    this.disposableMats.push(goldMat);

    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x3b2c63,
      roughness: 0.82,
      metalness: 0.12,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x251a40,
      roughness: 0.48,
      metalness: 0.55,
    });
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x9f75ff,
      emissive: 0x6c42d9,
      emissiveIntensity: 0.9,
      roughness: 0.15,
      metalness: 0.25,
    });
    const baseGeo = new THREE.BoxGeometry(1.4, 0.5, 1.4);
    const shaftGeo = new THREE.CylinderGeometry(0.42, 0.52, 4.4, 8);
    const capGeo = new THREE.BoxGeometry(1.2, 0.35, 1.2);
    const spireGeo = new THREE.OctahedronGeometry(0.32, 0);
    this.disposableGeos.push(baseGeo, shaftGeo, capGeo, spireGeo);
    this.disposableMats.push(stoneMat, capMat, crystalMat);

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const heightBoost = (i % 3) * 0.55;
      const pillar = new THREE.Group();
      pillar.position.set(Math.cos(a) * 15, 0, Math.sin(a) * 15);
      pillar.rotation.y = -a;

      const base = new THREE.Mesh(baseGeo, capMat);
      base.position.y = 0.25;
      base.receiveShadow = true;
      base.castShadow = true;
      pillar.add(base);

      const shaft = new THREE.Mesh(shaftGeo, stoneMat);
      shaft.scale.y = 1 + heightBoost * 0.22;
      const shaftH = 4.4 * shaft.scale.y;
      shaft.position.y = 0.5 + shaftH * 0.5;
      shaft.castShadow = true;
      pillar.add(shaft);

      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.y = 0.5 + shaftH + 0.175;
      pillar.add(cap);

      const spire = new THREE.Mesh(spireGeo, crystalMat);
      spire.scale.y = 1.65;
      spire.position.y = 0.5 + shaftH + 0.95;
      pillar.add(spire);

      this.scene.add(pillar);
    }

    const archColGeo = new THREE.BoxGeometry(1.1, 7.6, 1.1);
    const archBeamGeo = new THREE.BoxGeometry(7.2, 0.9, 1.3);
    const archCrestGeo = new THREE.TorusGeometry(2.6, 0.16, 8, 32, Math.PI);
    this.disposableGeos.push(archColGeo, archBeamGeo, archCrestGeo);

    const archGroup = new THREE.Group();
    archGroup.position.set(0, 0, -14.8);
    const leftCol = new THREE.Mesh(archColGeo, stoneMat);
    leftCol.position.set(-2.9, 3.8, 0);
    const rightCol = new THREE.Mesh(archColGeo, stoneMat);
    rightCol.position.set(2.9, 3.8, 0);
    const beam = new THREE.Mesh(archBeamGeo, capMat);
    beam.position.set(0, 7.7, 0);
    const crest = new THREE.Mesh(archCrestGeo, goldMat);
    crest.position.set(0, 7.9, 0);
    archGroup.add(leftCol, rightCol, beam, crest);
    this.scene.add(archGroup);
  }

  private buildAmbientDust(): THREE.InstancedMesh {
    const count = 48;
    const geo = new THREE.OctahedronGeometry(0.06, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xd9b8ff, transparent: true, opacity: 0.72 });
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.frustumCulled = false;

    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 3 + Math.random() * 14;
      const y = 0.6 + Math.random() * 6.5;
      this.dustBase.push({
        x: Math.cos(angle) * radius,
        y,
        z: Math.sin(angle) * radius - 2,
        phase: Math.random() * Math.PI * 2,
        speed: 0.4 + Math.random() * 0.8,
      });
      _dummy.position.set(this.dustBase[i].x, y, this.dustBase[i].z);
      _dummy.scale.setScalar(0.6 + Math.random() * 0.9);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    this.scene.add(mesh);
    this.disposableGeos.push(geo);
    this.disposableMats.push(mat);
    return mesh;
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const width = Math.max(1, this.mountEl.clientWidth || window.innerWidth);
    const height = Math.max(1, this.mountEl.clientHeight || window.innerHeight);
    this.cam.aspect = width / height;
    this.cam.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLSelectElement ||
      e.target instanceof HTMLTextAreaElement
    ) {
      return;
    }

    if (this.screen === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      this.startPracticeMode('gesture_practice');
      return;
    }

    if (e.code === 'KeyM') {
      this.updateSettings({ muted: !this.settings.muted });
      return;
    }

    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (this.screen === 'playing') this.pauseGame();
      else if (this.screen === 'paused') this.resumeGame();
      return;
    }

    this.keysPressed.add(e.code);

    if (this.screen !== 'playing' || e.repeat) return;

    if (e.code === 'Digit1') this.tryCastSpell('bolt');
    else if (e.code === 'Digit2') this.tryCastSpell('twin');
    else if (e.code === 'Digit3') this.tryCastSpell('orb');
    else if (e.code === 'Digit4') this.tryCastSpell('blast');
    else if (e.code === 'Digit5') this.tryCastSpell('big');
    else if (e.code === 'Space' || e.code === 'KeyQ') {
      e.preventDefault();
      this.tryCastSpell('shield');
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keysPressed.delete(e.code);
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.screen !== 'playing') return;
    if (this.inputMode === 'webcam' && (this.lastHandStatus === 'both' || this.lastHandStatus === 'cast_only')) {
      return;
    }

    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    this.aim.set(THREE.MathUtils.clamp(nx, -1, 1), THREE.MathUtils.clamp(ny, -1, 1));
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.screen !== 'playing') return;
    if (e.target !== this.renderer.domElement) return;
    this.audio.unlock();
    if (e.button === 0) {
      this.mouseDownLeft = true;
      this.tryCastSpell('bolt');
    } else if (e.button === 2) {
      this.mouseDownRight = true;
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (e.button === 0) this.mouseDownLeft = false;
    if (e.button === 2) {
      if (this.screen === 'playing' && this.mouseDownRight && this.chargeSec > 0.8) {
        this.tryCastSpell('big');
      } else if (this.screen === 'playing' && this.mouseDownRight) {
        this.tryCastSpell('blast');
      }
      this.mouseDownRight = false;
      this.chargeSec = 0;
    }
  };

  private handleContextMenu = (e: MouseEvent): void => {
    if (this.screen === 'playing' && e.target === this.renderer.domElement) {
      e.preventDefault();
    }
  };

  private handleBlur = (): void => {
    this.keysPressed.clear();
    this.mouseDownLeft = false;
    this.mouseDownRight = false;
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('contextmenu', this.handleContextMenu);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleBlur);
  }

  private unbindEvents(): void {
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('contextmenu', this.handleContextMenu);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleBlur);
  }

  // ---------- LAN / Hotspot WebRTC API ----------
  public async createLanOffer(): Promise<string> {
    return this.lan.createHostOffer();
  }

  public async acceptLanAnswer(answerCode: string): Promise<void> {
    return this.lan.acceptGuestAnswer(answerCode);
  }

  public async joinLanOffer(offerCode: string): Promise<string> {
    return this.lan.joinWithOffer(offerCode);
  }

  public disconnectLan(): void {
    this.lan.close(true);
    this.opponentClass = null;
    this.avatarRig.resetOpponentTint();
    this.pushHudSnapshot(true);
  }

  public async startLanMatch(useCamera: boolean): Promise<boolean> {
    if (!this.lan.isConnected()) return false;
    this.duelMode = 'lan_pvp';
    this.pendingDuelMode = 'lan_pvp';
    this.lan.send({ type: 'hello', mageClass: this.customization.mageClass });
    if (useCamera) {
      return this.startWebcamDuel(true, 'lan_pvp');
    }
    this.startPracticeMode('lan_pvp');
    return true;
  }

  private handleLanMessage(msg: LanMessage): void {
    switch (msg.type) {
      case 'hello':
        this.opponentClass = msg.mageClass;
        this.avatarRig.setOpponentTint(CLASSES[msg.mageClass].color);
        this.pushHudSnapshot(true);
        break;
      case 'state':
        // Mirror opponent position so players face each other across the sanctum!
        this.remoteX = -msg.x;
        this.remoteZ = -msg.z + 2; // opponent z=8 maps to -6
        this.remoteShield = msg.shield;
        this.remoteHp = msg.hp;
        if (this.duelMode === 'lan_pvp') {
          this.ehp = Math.max(0, msg.hp);
        }
        break;
      case 'cast': {
        if (this.duelMode !== 'lan_pvp' || this.screen !== 'playing') break;
        const oppClass = msg.mageClass;
        _remoteOrigin.set(-msg.ox, msg.oy, -msg.oz + 2);
        _remoteDir.set(-msg.dx, msg.dy, -msg.dz).normalize();
        const spec = SPELL_SPECS[msg.spellId];
        if (msg.spellId !== 'shield') {
          this.spellSystem.spawnProjectile(
            _remoteOrigin,
            _remoteDir,
            false,
            spec.damage,
            spec.speed,
            oppClass,
            { size: spec.size, home: false },
          );
          this.magicCircles.spawnCastCircle(
            _remoteOrigin,
            _remoteDir,
            CLASSES[oppClass].color,
            msg.spellId === 'big' ? 1.8 : 1.0,
            0.42,
            msg.spellId === 'big' ? 'charge' : 'cast',
            0.9,
          );
        } else {
          this.magicCircles.spawnCastCircle(_remoteOrigin, new THREE.Vector3(0, 0, 1), 0x66ffcc, 1.5, 0.55, 'shield', 0.4);
        }
        this.audio.play('enemyCast');
        break;
      }
      case 'hit': {
        if (this.duelMode !== 'lan_pvp' || this.screen !== 'playing') break;
        if (this.shieldRemaining > 0) {
          this.audio.play('shield');
        } else {
          this.hp = Math.max(0, this.hp - msg.damage);
          this.runDamageTaken += msg.damage;
          this.damageFlash = 0.72;
          this.trauma = Math.min(1, this.trauma + (msg.heavy ? 0.38 : 0.18));
          this.audio.play('hurt');
          if (this.hp <= 0) {
            this.lan.send({ type: 'ko' });
            this.finishDuel('defeat');
          }
        }
        break;
      }
      case 'ko': {
        if (this.duelMode === 'lan_pvp' && this.screen === 'playing') {
          this.ehp = 0;
          this.progression = awardWinXp(this.progression, 1);
          this.runXpEarned += 25;
          this.finishDuel('victory');
        }
        break;
      }
      case 'rematch':
        if (this.duelMode === 'lan_pvp') {
          this.restartDuel();
        }
        break;
      case 'bye':
        if (this.duelMode === 'lan_pvp') {
          this.roundBanner = 'Opponent left the LAN duel';
          this.roundBannerTimer = 3.0;
          this.pushHudSnapshot(true);
        }
        break;
    }
  }

  public attachMediaElements(video: HTMLVideoElement | null, overlay: HTMLCanvasElement | null): void {
    this.handTracker.attachElements(video, overlay);
  }

  public getSettings(): GameSettings {
    return { ...this.settings };
  }

  public getCalibration(): CalibrationData {
    return { ...this.calibration };
  }

  public getMageClass(): MageClassId {
    return this.customization.mageClass;
  }

  public setMageClass(mageClass: MageClassId): void {
    this.customization = setCustomizationClass(this.customization, mageClass);
    if (this.lan.isConnected()) {
      this.lan.send({ type: 'hello', mageClass });
    }
    this.pushHudSnapshot(true);
  }

  public updateSettings(patch: Partial<GameSettings>): void {
    const cameraChanged = patch.cameraId !== undefined && patch.cameraId !== this.settings.cameraId;
    this.settings = { ...this.settings, ...patch };
    saveSettings(this.settings);
    this.audio.setMuted(this.settings.muted);

    if (cameraChanged && this.inputMode === 'webcam' && this.handTracker.isReady()) {
      void this.handTracker
        .start(this.settings.cameraId)
        .then((cams) => this.callbacks.onCamerasChange(cams))
        .catch((err) => this.callbacks.onCameraError(formatCameraError(err)));
    }
    this.pushHudSnapshot(true);
  }

  public async refreshCameras(): Promise<void> {
    const cams = await listVideoCameras();
    this.callbacks.onCamerasChange(cams);
  }

  public async startWebcamDuel(skipCalibration = false, mode: DuelMode = 'duel'): Promise<boolean> {
    this.audio.unlock();
    this.callbacks.onCameraError(null);
    this.pendingDuelMode = mode;
    try {
      const cams = await this.handTracker.start(this.settings.cameraId);
      this.callbacks.onCamerasChange(cams);
      if (!this.settings.cameraId && this.handTracker.getActiveCameraId()) {
        this.settings = { ...this.settings, cameraId: this.handTracker.getActiveCameraId() };
        saveSettings(this.settings);
      }
      this.inputMode = 'webcam';
      this.duelMode = mode;
      if (!skipCalibration && !this.calibration.completed) {
        this.beginCalibration();
      } else {
        this.beginDuel();
      }
      return true;
    } catch (err) {
      this.callbacks.onCameraError(formatCameraError(err));
      return false;
    }
  }

  public startPracticeMode(mode: DuelMode = 'gesture_practice'): void {
    this.audio.unlock();
    this.callbacks.onCameraError(null);
    this.inputMode = 'practice';
    this.duelMode = mode;
    this.pendingDuelMode = mode;
    this.lastHandStatus = 'practice';
    this.lastLowLight = false;
    this.avatarRig.hideHands();
    this.beginDuel();
  }

  public beginCalibration(): void {
    this.screen = 'calibration';
    this.calHoldSec = 0;
    this.calMoveSum = { x: 0, y: 0, span: 0 };
    this.calCastSum = { x: 0, y: 0, span: 0 };
    this.calBrightSum = 0;
    this.calSamples = 0;
    this.gestureRecognizer.resetAll();
    this.syncBodyState();
    this.pushHudSnapshot(true);
  }

  public skipCalibrationAndPlay(): void {
    this.duelMode = this.pendingDuelMode;
    this.beginDuel();
  }

  public async recalibrateFromSettings(): Promise<void> {
    if (this.inputMode === 'webcam' && this.handTracker.isReady()) {
      this.beginCalibration();
    } else {
      const ok = await this.startWebcamDuel(false, this.duelMode);
      if (ok) this.beginCalibration();
    }
  }

  private beginDuel(): void {
    this.resetRoundValues(this.duelMode === 'lan_pvp' ? 1 : this.enemyLevel);
    if (this.duelMode === 'gesture_practice') {
      this.drillTracker.reset();
      this.avatarRig.resetOpponentTint();
    } else if (this.duelMode === 'lan_pvp' && this.opponentClass) {
      this.avatarRig.setOpponentTint(CLASSES[this.opponentClass].color);
    } else {
      this.avatarRig.resetOpponentTint();
    }
    this.runXpEarned = 0;
    this.runHitsLanded = 0;
    this.runDamageTaken = 0;
    this.runElapsed = 0;
    this.runSummary = null;
    this.screen = 'playing';
    this.keysPressed.clear();
    this.mouseDownLeft = false;
    this.mouseDownRight = false;
    this.movementController.reset();
    this.gestureRecognizer.resetAll();
    _camBasePos.set(0, 1.65, 8);
    this.cam.position.copy(_camBasePos);
    this.cam.rotation.set(0, 0, 0);
    this.aim.set(0, 0);
    this.syncBodyState();
    this.pushHudSnapshot(true);
  }

  private resetRoundValues(enemyLevel: number): void {
    this.enemyLevel = Math.max(1, enemyLevel);
    this.hp = this.maxHp;
    this.hpGhost = this.maxHp;
    this.mp = this.maxMp;
    this.eMax = this.duelMode === 'lan_pvp' ? 100 : this.duelMode === 'gesture_practice' ? 160 : enemyMaxHpForLevel(this.enemyLevel);
    this.ehp = this.eMax;
    this.ehpGhost = this.eMax;
    this.remoteHp = 100;
    this.shieldRemaining = 0;
    this.burnRemaining = 0;
    this.slowRemaining = 0;
    this.chargeSec = 0;
    this.damageFlash = 0;
    this.trauma = 0;
    this.hitstopTimer = 0;
    this.combo = 0;
    this.comboResetTimer = 0;
    this.cooldowns = {};
    this.enemyNextShotAt = this.elapsedSec + 2.0;
    this.spellSystem.clearShots();
    this.magicCircles.clear();
    this.avatarRig.setShield(false, this.elapsedSec);
  }

  private finishDuel(outcome: 'victory' | 'defeat'): void {
    this.audio.play(outcome === 'victory' ? 'victory' : 'defeat');
    this.runSummary = {
      outcome,
      duelMode: this.duelMode,
      mageClass: this.customization.mageClass,
      opponentClass: this.opponentClass ?? undefined,
      enemyLevel: this.enemyLevel,
      level: levelFromXp(this.progression.xp),
      xpEarned: this.runXpEarned,
      hitsLanded: this.runHitsLanded,
      damageTaken: Math.round(this.runDamageTaken),
      elapsedSeconds: Math.round(this.runElapsed),
      enemyHpRemaining: Math.max(0, Math.round(this.ehp)),
      enemyMaxHp: this.eMax,
    };
    this.screen = 'gameover';
    this.keysPressed.clear();
    this.mouseDownLeft = false;
    this.mouseDownRight = false;
    this.syncBodyState();
    this.pushHudSnapshot(true);
  }

  public pauseGame(): void {
    if (this.screen !== 'playing') return;
    this.screen = 'paused';
    this.keysPressed.clear();
    this.mouseDownLeft = false;
    this.mouseDownRight = false;
    this.syncBodyState();
    this.pushHudSnapshot(true);
  }

  public resumeGame(): void {
    if (this.screen !== 'paused') return;
    this.screen = 'playing';
    this.lastFrameSec = performance.now() / 1000;
    this.syncBodyState();
    this.pushHudSnapshot(true);
  }

  public restartDuel(notifyLan = false): void {
    if (notifyLan && this.duelMode === 'lan_pvp' && this.lan.isConnected()) {
      this.lan.send({ type: 'rematch' });
    }
    this.beginDuel();
  }

  public returnToTitle(): void {
    this.screen = 'title';
    this.keysPressed.clear();
    this.mouseDownLeft = false;
    this.mouseDownRight = false;
    this.avatarRig.hideHands();
    this.avatarRig.setShield(false, this.elapsedSec);
    this.avatarRig.resetOpponentTint();
    this.spellSystem.clearShots();
    this.magicCircles.clear();
    this.syncBodyState();
    this.pushHudSnapshot(true);
  }

  private syncBodyState(): void {
    document.body.dataset.state =
      this.screen === 'calibration' ? 'title' : this.screen;
  }

  private tryCastSpell(spellId: SpellId): boolean {
    const res = tryConsumeSpell(this.cooldowns, this.mp, spellId, this.elapsedSec);
    if (!res.ok) return false;
    this.mp = res.mp;

    const classColor = CLASSES[this.customization.mageClass].color;
    _raycaster.setFromCamera(this.aim, this.cam);
    _aimDir.copy(_raycaster.ray.direction);

    if (spellId === 'shield') {
      this.shieldRemaining = 3.0;
      this.audio.play('shield');
      this.spellSystem.castPlayerSpell('shield', _camBasePos, _aimDir, this.customization.mageClass);
      this.magicCircles.spawnCastCircle(_camBasePos, _aimDir, 0x66ffcc, 1.5, 0.65, 'shield', 1.65);
    } else {
      this.spellSystem.castPlayerSpell(spellId, _camBasePos, _aimDir, this.customization.mageClass);
      const circleScale = spellId === 'big' ? 2.15 : spellId === 'blast' ? 1.45 : spellId === 'twin' ? 1.25 : 0.95;
      const circleKind = spellId === 'big' ? 'charge' : 'cast';
      this.magicCircles.spawnCastCircle(_camBasePos, _aimDir, classColor, circleScale, spellId === 'big' ? 0.72 : 0.45, circleKind, 1.55);
      if (spellId === 'big') {
        // Double outer rune ring on Charged Spell
        this.magicCircles.spawnCastCircle(_camBasePos, _aimDir, 0xffe27a, 2.75, 0.85, 'cast', 1.85);
        this.trauma = Math.min(1, this.trauma + 0.32);
      } else if (spellId === 'blast') {
        this.trauma = Math.min(1, this.trauma + 0.16);
      }
      this.audio.play(spellId);
    }

    // Track guided Gesture Practice drill
    if (this.duelMode === 'gesture_practice') {
      const drillRes = this.drillTracker.recordCast(spellId);
      if (drillRes.matched) {
        this.audio.play('calibrate');
        this.roundBanner = `Nice! ${drillRes.step.name} ✓`;
        this.roundBannerTimer = 1.6;
        this.pushHudSnapshot(true);
      }
    }

    // Sync cast over LAN/Hotspot WebRTC DataChannel
    if (this.duelMode === 'lan_pvp' && this.lan.isConnected()) {
      this.lan.send({
        type: 'cast',
        spellId,
        ox: _camBasePos.x,
        oy: _camBasePos.y,
        oz: _camBasePos.z,
        dx: _aimDir.x,
        dy: _aimDir.y,
        dz: _aimDir.z,
        mageClass: this.customization.mageClass,
      });
    }

    return true;
  }

  private castFromGesture(gesture: GestureName): void {
    if (gesture === 'point') this.tryCastSpell('bolt');
    else if (gesture === 'peace') this.tryCastSpell('twin');
    else if (gesture === 'pinch') this.tryCastSpell('orb');
    else if (gesture === 'palm') {
      if (this.chargeSec > 0.8) {
        if (this.tryCastSpell('big')) this.chargeSec = 0;
      } else {
        this.tryCastSpell('blast');
      }
    }
    if (gesture !== 'fist') this.chargeSec = 0;
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext | null;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick(): void {
    if (this.disposed) return;

    const nowSec = performance.now() / 1000;
    const rawDt = nowSec - this.lastFrameSec;
    this.lastFrameSec = nowSec;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsedSec += dt;

    for (let i = 0; i < this.dustBase.length; i++) {
      const d = this.dustBase[i];
      _dummy.position.set(
        d.x + Math.sin(this.elapsedSec * d.speed * 0.4 + d.phase) * 0.4,
        d.y + Math.sin(this.elapsedSec * d.speed + d.phase) * 0.55,
        d.z,
      );
      _dummy.rotation.set(this.elapsedSec * 0.5 + d.phase, this.elapsedSec * 0.3, 0);
      _dummy.scale.setScalar(0.8);
      _dummy.updateMatrix();
      this.ambientDust.setMatrixAt(i, _dummy.matrix);
    }
    this.ambientDust.instanceMatrix.needsUpdate = true;

    this.magicCircles.update(dt);

    if (this.screen === 'title') {
      this.updateTitleCamera(dt);
      this.avatarRig.updateEnemy(dt, this.elapsedSec, 0.55, false, false, 0, 2.2);
    } else if (this.screen === 'calibration') {
      this.updateTitleCamera(dt);
      this.avatarRig.updateEnemy(dt, this.elapsedSec, 0.4, false, false, 0, 2.0);
      this.updateCalibration(dt);
    } else if (this.screen === 'playing') {
      this.updatePlaying(dt);
    } else if (this.screen === 'paused' || this.screen === 'gameover') {
      this.damageFlash = Math.max(0, this.damageFlash - dt * 2.5);
      this.trauma = Math.max(0, this.trauma - dt * 2.2);
    }

    this.renderer.render(this.scene, this.cam);

    applyFastHudRefs(this.hudRefs, {
      hpPct: this.hp / this.maxHp,
      hpGhostPct: this.hpGhost / this.maxHp,
      mpPct: this.mp / this.maxMp,
      ehpPct: this.ehp / this.eMax,
      ehpGhostPct: this.ehpGhost / this.eMax,
      chargeRatio: Math.min(1, this.chargeSec / 0.8),
      aimX: this.aim.x,
      aimY: this.aim.y,
      damageFlash: this.damageFlash,
    });

    if (this.elapsedSec - this.lastHudPushSec >= 0.1) {
      this.pushHudSnapshot(false);
    }

    this.scheduleNextFrame();
  }

  private updateTitleCamera(dt: number): void {
    const t = this.elapsedSec * 0.22;
    const targetX = Math.sin(t) * 6.5;
    const targetZ = 9.2 + Math.cos(t * 0.7) * 1.4;
    this.cam.position.x = THREE.MathUtils.damp(this.cam.position.x, targetX, 2.2, dt);
    this.cam.position.y = THREE.MathUtils.damp(this.cam.position.y, 2.65, 2.2, dt);
    this.cam.position.z = THREE.MathUtils.damp(this.cam.position.z, targetZ, 2.2, dt);
    this.cam.lookAt(_lookTarget);
  }

  private updateCalibration(dt: number): void {
    if (!this.handTracker.isReady()) return;
    const res = this.handTracker.detectFrame(this.settings.leftHanded);
    if (!res) return;

    this.lastLowLight = res.lowLight;
    this.lastBrightness = res.brightness;
    const { move, cast } = res.hands;

    const gM = move ? this.gestureRecognizer.smooth('move', this.gestureRecognizer.classify(move.lm, this.settings.gestureSensitivity), this.elapsedSec) : 'none';
    const gC = cast ? this.gestureRecognizer.smooth('cast', this.gestureRecognizer.classify(cast.lm, this.settings.gestureSensitivity), this.elapsedSec) : 'none';

    const moveOk = Boolean(move && gM === 'palm');
    const castOk = Boolean(cast && gC === 'palm');

    let hint = 'Raise both open palms into the camera frame';
    if (moveOk && castOk && move && cast) {
      this.calHoldSec += dt;
      this.calMoveSum.x += 1 - move.lm[9].x;
      this.calMoveSum.y += move.lm[9].y;
      this.calMoveSum.span += move.span;
      this.calCastSum.x += 1 - cast.lm[9].x;
      this.calCastSum.y += cast.lm[9].y;
      this.calCastSum.span += cast.span;
      this.calBrightSum += res.brightness;
      this.calSamples += 1;
      hint = 'Hold steady... calibrating neutral position';
    } else {
      this.calHoldSec = Math.max(0, this.calHoldSec - dt * 0.7);
      if (moveOk && !castOk) hint = 'Keep your Cast hand open inside the frame';
      else if (!moveOk && castOk) hint = 'Keep your Move hand open inside the frame';
    }

    const pct = Math.min(1, this.calHoldSec / 1.4);
    const done = pct >= 1 && this.calSamples > 0;
    if (done) {
      const n = this.calSamples;
      this.calibration = {
        completed: true,
        neutralMove: { x: this.calMoveSum.x / n, y: this.calMoveSum.y / n },
        neutralCast: { x: this.calCastSum.x / n, y: this.calCastSum.y / n },
        moveSpan: this.calMoveSum.span / n,
        castSpan: this.calCastSum.span / n,
        baselineBrightness: Math.round(this.calBrightSum / n),
      };
      saveCalibration(this.calibration);
      this.movementController.setCalibration(this.calibration);
      this.audio.play('calibrate');
      this.duelMode = this.pendingDuelMode;
      this.beginDuel();
    }

    this.callbacks.onCalibrationProgress({
      pct,
      moveDetected: moveOk,
      castDetected: castOk,
      brightness: res.brightness,
      lowLight: res.lowLight,
      done,
      hint,
    });
  }

  private updatePlaying(dt: number): void {
    this.damageFlash = Math.max(0, this.damageFlash - dt * 3.0);
    this.trauma = Math.max(0, this.trauma - dt * 2.4);
    this.hpGhost = THREE.MathUtils.damp(this.hpGhost, this.hp, 4.5, dt);
    this.ehpGhost = THREE.MathUtils.damp(this.ehpGhost, this.ehp, 4.5, dt);

    if (this.roundBannerTimer > 0) {
      this.roundBannerTimer = Math.max(0, this.roundBannerTimer - dt);
      if (this.roundBannerTimer === 0) this.roundBanner = null;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.applyCameraShake();
      return;
    }

    this.runElapsed += dt;
    if (this.comboResetTimer > 0) {
      this.comboResetTimer -= dt;
      if (this.comboResetTimer <= 0) this.combo = 0;
    }

    let moveVec = this.movementController.computeKeyboardMove(this.keysPressed);

    if (this.inputMode === 'webcam' && this.handTracker.isReady()) {
      const res = this.handTracker.detectFrame(this.settings.leftHanded);
      if (res) {
        this.lastLowLight = res.lowLight;
        this.lastBrightness = res.brightness;
        const { move, cast } = res.hands;

        this.avatarRig.hideHands();
        let gMove: GestureName = 'none';
        let gCast: GestureName = 'none';

        if (move) {
          this.avatarRig.poseHand('move', move.lm);
          gMove = this.gestureRecognizer.smooth(
            'move',
            this.gestureRecognizer.classify(move.lm, this.settings.gestureSensitivity),
            this.elapsedSec,
          );
        } else {
          this.gestureRecognizer.resetSlot('move');
        }

        if (cast) {
          this.avatarRig.poseHand('cast', cast.lm);
          gCast = this.gestureRecognizer.smooth(
            'cast',
            this.gestureRecognizer.classify(cast.lm, this.settings.gestureSensitivity),
            this.elapsedSec,
          );
        } else {
          this.gestureRecognizer.resetSlot('cast');
        }

        this.lastMoveGesture = gMove;
        this.lastCastGesture = gCast;

        if (move && cast) {
          this.lastHandStatus = 'both';
          this.handsSeenAt = this.elapsedSec;
        } else if (move) {
          this.lastHandStatus = 'move_only';
          this.handsSeenAt = this.elapsedSec;
        } else if (cast) {
          this.lastHandStatus = 'cast_only';
          this.handsSeenAt = this.elapsedSec;
        } else if (this.elapsedSec - this.handsSeenAt > 0.25) {
          this.lastHandStatus = 'lost';
        }

        const handMove = this.movementController.computeHandMove(
          move,
          gMove,
          this.settings.gestureSensitivity,
        );
        if (Math.hypot(handMove.x, handMove.z) > 0.01) {
          moveVec = handMove;
        }

        if (cast) {
          const tip = cast.lm[8];
          const targetAimX = -(tip.x * 2 - 1);
          const targetAimY = -(tip.y * 2 - 1);
          this.aim.x = THREE.MathUtils.damp(this.aim.x, THREE.MathUtils.clamp(targetAimX, -1, 1), 16, dt);
          this.aim.y = THREE.MathUtils.damp(this.aim.y, THREE.MathUtils.clamp(targetAimY, -1, 1), 16, dt);

          if (gCast === 'fist') {
            this.chargeSec = Math.min(2.0, this.chargeSec + dt);
          }
          this.castFromGesture(gCast);
        }

        if (
          this.gestureRecognizer.isShieldPose(
            move,
            cast,
            gMove,
            gCast,
            this.settings.gestureSensitivity,
          )
        ) {
          this.tryCastSpell('shield');
        }
      }
    } else {
      this.lastHandStatus = 'practice';
      if (this.mouseDownRight) {
        this.chargeSec = Math.min(2.0, this.chargeSec + dt);
      } else if (this.mouseDownLeft) {
        this.tryCastSpell('bolt');
      }
    }

    // Update live charging magic circle in front of aim direction
    _raycaster.setFromCamera(this.aim, this.cam);
    _aimDir.copy(_raycaster.ray.direction);
    this.magicCircles.updateChargeCircle(
      this.chargeSec > 0.05,
      _camBasePos,
      _aimDir,
      CLASSES[this.customization.mageClass].color,
      Math.min(1, this.chargeSec / 0.8),
      dt,
    );

    const nextPos = this.movementController.stepPosition(
      { x: _camBasePos.x, z: _camBasePos.z },
      moveVec,
      dt,
    );
    _camBasePos.x = nextPos.x;
    _camBasePos.z = nextPos.z;
    this.applyCameraShake();

    this.shieldRemaining = Math.max(0, this.shieldRemaining - dt);
    this.avatarRig.setShield(this.shieldRemaining > 0, this.elapsedSec);
    this.magicCircles.updateShieldFloor(this.shieldRemaining > 0, _camBasePos, dt);

    // Send local state over LAN/Hotspot WebRTC at ~15Hz
    if (this.duelMode === 'lan_pvp' && this.lan.isConnected() && this.elapsedSec - this.lastLanStateSendSec >= 0.066) {
      this.lastLanStateSendSec = this.elapsedSec;
      this.lan.send({
        type: 'state',
        x: _camBasePos.x,
        z: _camBasePos.z,
        shield: this.shieldRemaining > 0,
        charge: Math.min(1, this.chargeSec / 0.8),
        hp: Math.max(0, Math.round(this.hp)),
      });
    }

    // Update enemy / dummy / remote LAN opponent
    const speedMul = this.slowRemaining > 0 ? 0.4 : 1.0;
    this.slowRemaining = Math.max(0, this.slowRemaining - dt);
    if (this.burnRemaining > 0 && this.duelMode !== 'lan_pvp') {
      this.ehp -= 4 * dt;
      this.burnRemaining = Math.max(0, this.burnRemaining - dt);
    }

    if (this.duelMode === 'lan_pvp') {
      this.avatarRig.updateRemoteOpponent(
        dt,
        this.elapsedSec,
        this.remoteX,
        this.remoteZ,
        this.remoteShield,
        this.burnRemaining > 0,
        this.slowRemaining > 0,
      );
    } else if (this.duelMode === 'gesture_practice') {
      // Gentle bobbing harmless target dummy (never shoots back)
      this.avatarRig.updateEnemy(dt, this.elapsedSec, 0.35, this.burnRemaining > 0, this.slowRemaining > 0, 0, 2.8);
    } else {
      const timeUntilShot = this.enemyNextShotAt - this.elapsedSec;
      const windupRatio = timeUntilShot > 0 && timeUntilShot < 0.55 ? 1 - timeUntilShot / 0.55 : 0;
      this.avatarRig.updateEnemy(dt, this.elapsedSec, speedMul, this.burnRemaining > 0, this.slowRemaining > 0, windupRatio);

      if (this.elapsedSec >= this.enemyNextShotAt) {
        const interval = enemyFireIntervalForLevel(this.enemyLevel) / speedMul;
        this.enemyNextShotAt = this.elapsedSec + interval;
        _enemyToCam.subVectors(_camBasePos, this.avatarRig.enemyGroup.position).normalize();
        this.spellSystem.spawnProjectile(
          this.avatarRig.enemyGroup.position,
          _enemyToCam,
          false,
          enemyDamageForLevel(this.enemyLevel),
          10,
          this.customization.mageClass,
          { size: 0.22 },
        );
        this.magicCircles.spawnCastCircle(
          this.avatarRig.enemyGroup.position,
          _enemyToCam,
          0xc864ff,
          1.2,
          0.45,
          'cast',
          0.95,
        );
        this.audio.play('enemyCast');
      }
    }

    // Projectiles & collisions
    const events = this.spellSystem.update(
      dt,
      _camBasePos,
      this.avatarRig.enemyGroup.position,
      this.customization.mageClass,
    );

    const hitColor = CLASSES[this.customization.mageClass].color;
    for (let i = 0; i < events.enemyHits.length; i++) {
      const hit = events.enemyHits[i];
      const fx = computeSpellHitEffect(this.customization.mageClass, hit.damage);
      if (this.duelMode === 'lan_pvp') {
        if (!this.remoteShield) {
          this.lan.send({ type: 'hit', damage: Math.round(fx.damage), heavy: hit.heavy });
        }
        this.progression = awardHitXp(this.progression);
        this.runXpEarned += 2;
      } else {
        this.ehp -= fx.damage;
        if (fx.burnSec > 0) this.burnRemaining = fx.burnSec;
        if (fx.slowSec > 0) this.slowRemaining = fx.slowSec;
        if (this.duelMode === 'duel') {
          this.progression = awardHitXp(this.progression);
          this.runXpEarned += 2;
        }
      }

      this.runHitsLanded += 1;
      this.combo += 1;
      this.comboResetTimer = 3.0;

      this.magicCircles.spawnImpactCircle(hit.pos, _camBasePos, hitColor, hit.heavy ? 2.2 : 1.3, 0.42);
      this.avatarRig.triggerEnemyHitFlash(hit.heavy);
      this.audio.play('hit');
      if (hit.heavy) {
        this.hitstopTimer = 0.045;
        this.trauma = Math.min(1, this.trauma + 0.26);
      } else {
        this.trauma = Math.min(1, this.trauma + 0.09);
      }
    }

    for (let i = 0; i < events.playerHits.length; i++) {
      const hit = events.playerHits[i];
      if (this.duelMode === 'lan_pvp') {
        // Remote hits are caster-authoritative via `hit` DataChannel event; just play visual spark
        this.magicCircles.spawnImpactCircle(hit.pos, this.avatarRig.enemyGroup.position, 0xff5a80, 1.4, 0.35);
      } else if (this.shieldRemaining > 0) {
        this.audio.play('shield');
        this.spellSystem.spawnBurst(hit.pos, 0x66ffcc, 12, 4.5, 0.35);
        this.magicCircles.spawnImpactCircle(hit.pos, _camBasePos, 0x66ffcc, 1.5, 0.4);
      } else {
        this.hp -= hit.damage;
        this.runDamageTaken += hit.damage;
        this.damageFlash = 0.72;
        this.trauma = Math.min(1, this.trauma + 0.38);
        this.combo = 0;
        this.audio.play('hurt');
      }
    }

    // Mana regeneration (generous fast regen in Gesture Practice Mode!)
    const mpRegen = this.duelMode === 'gesture_practice' ? 42 : 8;
    this.mp = Math.min(this.maxMp, this.mp + mpRegen * dt);

    // Win/defeat/respawn checks
    if (this.duelMode === 'gesture_practice') {
      if (this.ehp <= 0) {
        this.ehp = this.eMax;
        this.ehpGhost = this.eMax;
        this.avatarRig.triggerEnemyKo();
        this.spellSystem.spawnBurst(this.avatarRig.enemyGroup.position, 0xe9c46a, 24, 6.2, 0.65);
        this.roundBanner = 'Training Dummy Reset!';
        this.roundBannerTimer = 1.6;
        this.audio.play('victory');
      }
    } else if (this.duelMode === 'duel') {
      if (this.ehp <= 0) {
        const defeated = this.enemyLevel;
        this.progression = awardWinXp(this.progression, defeated);
        this.runXpEarned += 25;
        this.audio.play('victory');
        this.avatarRig.triggerEnemyKo();
        this.spellSystem.spawnBurst(this.avatarRig.enemyGroup.position, 0xe9c46a, 28, 7.0, 0.7);
        this.enemyLevel = defeated + 1;
        this.eMax = enemyMaxHpForLevel(this.enemyLevel);
        this.ehp = this.eMax;
        this.ehpGhost = this.eMax;
        this.burnRemaining = 0;
        this.slowRemaining = 0;
        this.hp = Math.min(this.maxHp, this.hp + 30);
        this.roundBanner = `Sentinel ${defeated} Defeated · +25 XP · Next: Lv ${this.enemyLevel}`;
        this.roundBannerTimer = 2.6;
        this.pushHudSnapshot(true);
      } else if (this.hp <= 0) {
        this.hp = 0;
        this.finishDuel('defeat');
      }
    }
  }

  private applyCameraShake(): void {
    const shake = this.trauma * this.trauma;
    const ox = (Math.random() - 0.5) * 0.28 * shake;
    const oy = (Math.random() - 0.5) * 0.22 * shake;
    this.cam.position.set(_camBasePos.x + ox, _camBasePos.y + oy, _camBasePos.z);
    this.cam.rotation.set(oy * 0.08, -ox * 0.08, ox * 0.05);
  }

  private pushHudSnapshot(force: boolean): void {
    if (!force && this.elapsedSec - this.lastHudPushSec < 0.1) return;
    this.lastHudPushSec = this.elapsedSec;

    this.callbacks.onHudUpdate({
      screen: this.screen,
      inputMode: this.inputMode,
      duelMode: this.duelMode,
      mageClass: this.customization.mageClass,
      opponentClass: this.opponentClass,
      lanConnected: this.lan.isConnected(),
      level: levelFromXp(this.progression.xp),
      xp: this.progression.xp,
      xpInLevel: xpProgressInLevel(this.progression.xp),
      xpPerLevel: XP_PER_LEVEL,
      wins: this.progression.wins,
      hp: Math.max(0, Math.round(this.hp)),
      maxHp: this.maxHp,
      mp: Math.max(0, Math.round(this.mp)),
      maxMp: this.maxMp,
      ehp: Math.max(0, Math.round(this.ehp)),
      eMax: this.eMax,
      enemyLevel: this.enemyLevel,
      shieldActive: this.shieldRemaining > 0,
      shieldRemaining: Number(this.shieldRemaining.toFixed(1)),
      chargeRatio: Math.min(1, this.chargeSec / 0.8),
      burnActive: this.burnRemaining > 0,
      slowActive: this.slowRemaining > 0,
      gestureMove: this.lastMoveGesture,
      gestureCast: this.lastCastGesture,
      handStatus: this.lastHandStatus,
      lowLight: this.lastLowLight,
      brightness: this.lastBrightness,
      cooldowns: {
        bolt: cooldownRemainingRatio(this.cooldowns, 'bolt', this.elapsedSec),
        twin: cooldownRemainingRatio(this.cooldowns, 'twin', this.elapsedSec),
        orb: cooldownRemainingRatio(this.cooldowns, 'orb', this.elapsedSec),
        blast: cooldownRemainingRatio(this.cooldowns, 'blast', this.elapsedSec),
        big: cooldownRemainingRatio(this.cooldowns, 'big', this.elapsedSec),
        shield: cooldownRemainingRatio(this.cooldowns, 'shield', this.elapsedSec),
      },
      combo: this.combo,
      roundBanner: this.roundBanner,
      drill: this.duelMode === 'gesture_practice' ? this.drillTracker.toSnapshot() : null,
      summary: this.runSummary,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.unbindEvents();

    this.lan.close(false);
    this.handTracker.dispose();
    this.avatarRig.dispose();
    this.spellSystem.dispose();
    this.magicCircles.dispose();
    this.audio.dispose();

    this.disposableGeos.forEach((g) => g.dispose());
    this.disposableMats.forEach((m) => m.dispose());
    this.disposableTextures.forEach((t) => t.dispose());
    if (this.envTarget) this.envTarget.dispose();

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.mountEl) {
      this.mountEl.removeChild(this.renderer.domElement);
    }
  }
}
