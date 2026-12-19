import {
  AtmospherePreset,
  CameraMode,
  ELEMENT_COLORS,
  ElementType,
  RenderBeam,
  RenderCipherNode,
  RenderEnemy,
  RenderFrameState,
  RenderLight,
  RenderOrb,
} from '../engine/types';
import {
  CameraBasis,
  Vec3,
  add,
  addScaled,
  buildCameraBasis,
  buildCameraLookAt,
  clamp,
  damp,
  dist,
  dot,
  lerp,
  normalize,
  reflect,
  scale,
  sub,
  v3,
} from '../math/vec3';
import {
  MIRROR_PRISMS,
  PrismWallState,
  getFloorHeight,
  isPointInWater,
  raycastWorld,
  resolveHorizontalCollision,
  traceRicochetPath,
} from './world';
import { MAGIC_WEAPONS, evalElementalResonance } from './weapons';
import {
  ActivePuzzleSpec,
  CAMPAIGN_TRIALS,
  CognitiveMetrics,
  CognitiveTracker,
  GameMode,
  TrialDefinition,
  computeCognitiveMetrics,
  createCognitiveTracker,
  generateGauntletTrial,
  generatePuzzleSpec,
} from './cognitive';
import { SanctumAudio } from '../audio/sound';

export type GamePhase = 'title' | 'playing' | 'paused' | 'trial_complete' | 'victory' | 'defeat';

export interface FloatingCallout {
  id: number;
  worldPos: Vec3;
  text: string;
  subText?: string;
  color: string;
  age: number;
  maxAge: number;
  scale: number;
}

export interface EnemyEntity {
  id: number;
  type: 0 | 1 | 2 | 3; // 0 Sentinel, 1 Aegis Knight, 2 Weaver, 3 Archon Boss
  element: ElementType;
  pos: Vec3;
  vel: Vec3;
  radius: number;
  yaw: number;
  hp: number;
  maxHp: number;
  hitFlash: number;
  shieldActive: boolean;
  shieldBreakTimer: number;
  chillTimer: number;
  fireCooldown: number;
  strafeDir: number;
  strafeTimer: number;
  phase: number;
  bossPhase: number;
  bossElemTimer: number;
  bossStaggerTimer: number;
  invulnerable: boolean;
}

export interface CipherMonolith {
  index: number;
  pos: Vec3;
  element: ElementType;
  label: string;
  value: number;
  state: number; // 0 idle, 1 cued, 2 solved, 3 error
  pulse: number;
  errorTimer: number;
}

interface ActiveBeam {
  start: Vec3;
  end: Vec3;
  color: Vec3;
  radius: number;
  age: number;
  maxAge: number;
  intensity: number;
}

interface ProjectileOrb {
  pos: Vec3;
  vel: Vec3;
  radius: number;
  color: Vec3;
  intensity: number;
  fromPlayer: boolean;
  kind: 'vortex' | 'singularity' | 'enemy_plasma' | 'explosion';
  element: ElementType;
  damage: number;
  age: number;
  maxAge: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  mode: GameMode;
  trialIndex: number;
  trialTotal: number;
  trialTitle: string;
  trialSubtitle: string;
  cognitiveFocus: string;
  rulePrompt: string;
  inversionActive: boolean;
  puzzle: ActivePuzzleSpec;
  score: number;
  combo: number;
  bestScore: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  weaponId: ElementType;
  weaponCharges: number[];
  specialCooldowns: number[];
  specialMaxCooldowns: number[];
  pulseCooldown: number;
  pulseMaxCooldown: number;
  dashCharges: number;
  dashMaxCharges: number;
  dashRechargeFrac: number;
  timeDilation: number;
  cameraMode: CameraMode;
  shoulderSide: number;
  adsFactor: number;
  pointerLocked: boolean;
  hitmarkerTimer: number;
  hitmarkerKind: 'normal' | 'crit' | 'ricochet' | 'blocked';
  enemiesRemaining: number;
  bossActive: boolean;
  bossName: string;
  bossHpFrac: number;
  bossElement: ElementType;
  bossInvulnerable: boolean;
  metrics: CognitiveMetrics;
  camera: CameraBasis;
  enemies: EnemyEntity[];
  ciphers: CipherMonolith[];
  callouts: FloatingCallout[];
  ricochetPreview: Vec3[];
  bannerText: string;
  bannerSub: string;
  bannerTimer: number;
  pulseExposeTimer: number;
  atmosphereHint: AtmospherePreset;
}

const CIPHER_POSITIONS: Vec3[] = [
  v3(-4.55, 1.56, -4.55), // NW dais corner
  v3(4.55, 1.56, -4.55),  // NE dais corner
  v3(4.55, 1.56, 4.55),   // SE dais corner
  v3(-4.55, 1.56, 4.55),  // SW dais corner
];

const BRAZIER_LIGHT_POSITIONS: Vec3[] = [
  v3(18.2, 2.9, 2.45),
  v3(-18.2, 2.9, -2.45),
  v3(2.45, 2.9, 18.2),
  v3(-2.45, 2.9, -18.2),
];

export class GameEngine {
  private audio: SanctumAudio;
  private phase: GamePhase = 'title';
  private mode: GameMode = 'trials';
  private trialIndex = 0;
  private currentTrial: TrialDefinition = CAMPAIGN_TRIALS[0];

  private time = 0;
  private frameIndex = 0;
  private score = 0;
  private combo = 1;
  private comboTimer = 0;
  private bestScore = 0;

  // Player state
  private playerPos = v3(0, 0.72, 4.2);
  private playerVel = v3(0, 0, 0);
  private yaw = 0;
  private pitch = -0.04;
  private grounded = true;
  private coyoteTimer = 0;
  private gaitPhase = 0;
  private lastFootstepCycle = 0;
  private hp = 100;
  private maxHp = 100;
  private shield = 60;
  private maxShield = 60;
  private shieldRegenDelay = 0;
  private invulnTimer = 0;

  // Camera
  private cameraMode: CameraMode = 'fps';
  private cameraBlend = 0; // 0 = FPS, 1 = TPS
  private shoulderSide = 1; // +1 right, -1 left
  private currentFov = 72;
  private camera: CameraBasis;
  private prevCamera: CameraBasis;
  private cutReset = true;
  private aspect = 16 / 9;

  // Weapons & Abilities
  private weaponId: ElementType = 0;
  private weaponCharges = [100, 100, 100, 100];
  private fireCooldown = 0;
  private specialCooldowns = [0, 0, 0, 0];
  private weaponRecoil = 0;
  private weaponSpin = 0;
  private swapFactor = 0;
  private muzzleFlash = 0;
  private adsFactor = 0;

  // Universal abilities & FX
  private dashCharges = 2;
  private readonly dashMaxCharges = 2;
  private dashRecharge = 0;
  private readonly dashRechargeTime = 3.0;
  private dashFactor = 0;
  private chronoTimer = 0;
  private timeDilation = 0;
  private pulseCooldown = 0;
  private readonly pulseMaxCooldown = 6.5;
  private pulseOrigin = v3(0, 1.5, 0);
  private pulseRadius = 0;
  private pulseIntensity = 0;
  private pulseExposeTimer = 0;
  private damageFlash = 0;
  private surgeFlash = 0;

  // Hitmarker & Banner
  private hitmarkerTimer = 0;
  private hitmarkerKind: 'normal' | 'crit' | 'ricochet' | 'blocked' = 'normal';
  private bannerText = '';
  private bannerSub = '';
  private bannerTimer = 0;

  // World entities
  private enemies: EnemyEntity[] = [];
  private nextEntityId = 1;
  private ciphers: CipherMonolith[] = [];
  private puzzle: ActivePuzzleSpec;
  private beams: ActiveBeam[] = [];
  private orbs: ProjectileOrb[] = [];
  private callouts: FloatingCallout[] = [];
  private nextCalloutId = 1;
  private ricochetPreview: Vec3[] = [];

  private prismWall: PrismWallState = {
    active: false,
    pos: v3(0, -10, 0),
    yaw: 0,
    normal: v3(0, 0, -1),
    right: v3(1, 0, 0),
    halfWidth: 1.7,
    halfHeight: 1.3,
    halfThick: 0.13,
    remainingTime: 0,
    maxTime: 10,
  };

  // Input & Controls
  private keys = new Set<string>();
  private mouseFireHeld = false;
  private mouseAdsHeld = false;
  private mouseSensitivity = 0.0022;
  private pointerLocked = false;
  private dragLookActive = false;
  private lastDragX = 0;
  private lastDragY = 0;

  // Cognitive telemetry
  private tracker: CognitiveTracker = createCognitiveTracker();
  private trialCompleteTimer = 0;
  private onAtmosphereChange?: (atmo: AtmospherePreset) => void;

  constructor(audio: SanctumAudio, onAtmosphereChange?: (atmo: AtmospherePreset) => void) {
    this.audio = audio;
    this.onAtmosphereChange = onAtmosphereChange;
    this.camera = buildCameraLookAt(v3(0, 5.2, 17.5), v3(0, 1.4, 0), 62, this.aspect);
    this.prevCamera = { ...this.camera };
    this.puzzle = generatePuzzleSpec('none', 0, 0);

    try {
      const saved = localStorage.getItem('aethermind_best_score');
      if (saved) this.bestScore = parseInt(saved, 10) || 0;
    } catch {
      // ignore storage errors
    }

    // Populate cinematic showcase entities on title screen
    this.setupTitleShowcase();
  }

  public setAspect(aspect: number): void {
    this.aspect = Math.max(0.5, aspect);
  }

  public setSensitivity(sens: number): void {
    this.mouseSensitivity = clamp(sens, 0.0006, 0.006);
  }

  public getSensitivity(): number {
    return this.mouseSensitivity;
  }

  public setPointerLocked(locked: boolean): void {
    this.pointerLocked = locked;
  }

  public getPhase(): GamePhase {
    return this.phase;
  }

  public getCameraMode(): CameraMode {
    return this.cameraMode;
  }

  public setCameraMode(mode: CameraMode): void {
    if (this.cameraMode !== mode) {
      this.cameraMode = mode;
      this.cutReset = true;
    }
  }

  public toggleCameraMode(): void {
    this.setCameraMode(this.cameraMode === 'fps' ? 'tps' : 'fps');
    this.showBanner(
      this.cameraMode === 'tps' ? 'THIRD-PERSON OPERATIVE' : 'FIRST-PERSON ARCANE SIGHT',
      this.cameraMode === 'tps' ? 'Wider tactical awareness · Press [B] to swap shoulder' : 'Precision ray-traced weapon optics',
      2.1
    );
  }

  public swapShoulder(): void {
    this.shoulderSide = -this.shoulderSide;
  }

  public pause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.mouseFireHeld = false;
      this.mouseAdsHeld = false;
      this.keys.clear();
    }
  }

  public resume(): void {
    if (this.phase === 'paused') {
      this.phase = 'playing';
      this.cutReset = true;
    }
  }

  public returnToTitle(): void {
    this.phase = 'title';
    this.mouseFireHeld = false;
    this.mouseAdsHeld = false;
    this.keys.clear();
    this.setupTitleShowcase();
    this.cutReset = true;
  }

  private setupTitleShowcase(): void {
    this.enemies = [];
    this.beams = [];
    this.orbs = [];
    this.callouts = [];
    this.prismWall.active = false;
    this.ciphers = CIPHER_POSITIONS.map((pos, idx) => ({
      index: idx,
      pos: { ...pos },
      element: idx as ElementType,
      label: ['I', 'II', 'III', 'IV'][idx],
      value: idx + 1,
      state: idx === 0 ? 1 : 0,
      pulse: idx === 0 ? 0.6 : 0,
      errorTimer: 0,
    }));

    // Place 3 majestic hovering constructs orbiting the Sanctum on the live title canvas
    this.spawnEnemy(3, 0, v3(0, 3.2, -1.5), 900);
    this.spawnEnemy(0, 1, v3(-8.5, 2.6, -5.5), 140);
    this.spawnEnemy(2, 2, v3(8.5, 2.7, -5.5), 140);
  }

  public startGame(mode: GameMode, startCamera?: CameraMode): void {
    this.audio.unlock();
    this.mode = mode;
    if (startCamera) this.cameraMode = startCamera;
    this.cameraBlend = this.cameraMode === 'tps' ? 1 : 0;
    this.phase = 'playing';
    this.score = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.tracker = createCognitiveTracker();
    this.trialIndex = 0;

    this.resetPlayerForTrial();

    if (mode === 'sandbox') {
      this.loadSandbox();
    } else if (mode === 'gauntlet') {
      this.loadTrial(generateGauntletTrial(1));
    } else {
      this.loadTrial(CAMPAIGN_TRIALS[0]);
    }
    this.cutReset = true;
  }

  public nextTrial(): void {
    if (this.mode === 'trials') {
      this.trialIndex++;
      if (this.trialIndex >= CAMPAIGN_TRIALS.length) {
        this.phase = 'victory';
        return;
      }
      this.phase = 'playing';
      this.resetPlayerForTrial();
      this.loadTrial(CAMPAIGN_TRIALS[this.trialIndex]);
    } else if (this.mode === 'gauntlet') {
      this.trialIndex++;
      this.phase = 'playing';
      this.resetPlayerForTrial();
      this.loadTrial(generateGauntletTrial(this.trialIndex + 1));
    }
    this.cutReset = true;
  }

  public retryTrial(): void {
    this.phase = 'playing';
    this.resetPlayerForTrial();
    if (this.mode === 'sandbox') {
      this.loadSandbox();
    } else if (this.mode === 'gauntlet') {
      this.loadTrial(generateGauntletTrial(this.trialIndex + 1));
    } else {
      this.loadTrial(CAMPAIGN_TRIALS[this.trialIndex]);
    }
    this.cutReset = true;
  }

  private resetPlayerForTrial(): void {
    this.playerPos = v3(0, 0.14, 9.6); // Standing on the South Marble Bridge looking across the reflecting pool & dais!
    this.playerVel = v3(0, 0, 0);
    this.yaw = 0; // Looking North (-Z) across the central dais & Pantheon colonnade
    this.pitch = -0.02;
    this.grounded = true;
    this.hp = this.maxHp;
    this.shield = this.maxShield;
    this.invulnTimer = 3.2; // Brief Sanctum Entry Grace so player can read the cipher cue
    this.weaponCharges = [100, 100, 100, 100];
    this.specialCooldowns = [0, 0, 0, 0];
    this.pulseCooldown = 0;
    this.dashCharges = this.dashMaxCharges;
    this.chronoTimer = 0;
    this.timeDilation = 0;
    this.prismWall.active = false;
    this.beams = [];
    this.orbs = [];
    this.callouts = [];
    this.damageFlash = 0;
    this.surgeFlash = 0;
    this.trialCompleteTimer = 0;
  }

  private loadSandbox(): void {
    this.currentTrial = {
      id: 0,
      title: 'SANCTUM RAY-TRACING LAB',
      subtitle: 'Free-Roam Magic Weapons & Optics Sandbox',
      cognitiveFocus: 'OPTICS & MAGIC SANDBOX',
      rulePrompt: 'Switch guns [1-4], Abilities [Q], Synaptic Pulse [E], FPS/TPS [V], Settings/RT Lab [P]',
      atmosphere: 0,
      inversionActive: false,
      puzzleKind: 'none',
      puzzleLength: 0,
      enemyWaves: [],
    };
    this.enemies = [];
    this.puzzle = generatePuzzleSpec('none', 0, this.time);
    this.ciphers = CIPHER_POSITIONS.map((pos, idx) => ({
      index: idx,
      pos: { ...pos },
      element: idx as ElementType,
      label: ['I', 'II', 'III', 'IV'][idx],
      value: idx + 1,
      state: 0,
      pulse: 0,
      errorTimer: 0,
    }));

    // Spawn respawning target practice constructs (Sentinel, Shielded Knight, Weaver)
    this.spawnEnemy(0, 0, v3(-6.2, 2.3, -4.5), 240);
    this.spawnEnemy(1, 1, v3(0.0, 1.5, -5.2), 280);
    this.spawnEnemy(2, 2, v3(6.2, 2.4, -4.5), 240);

    this.showBanner('RAY-TRACING SANCTUM LAB', 'Test all 4 Magic Guns, Mirror Ricochets & FPS/TPS [V]', 3.6);
  }

  private loadTrial(trial: TrialDefinition): void {
    this.currentTrial = trial;
    this.enemies = [];
    this.beams = [];
    this.orbs = [];

    if (this.onAtmosphereChange) {
      this.onAtmosphereChange(trial.atmosphere);
    }

    this.puzzle = generatePuzzleSpec(trial.puzzleKind, trial.puzzleLength, this.time, Math.floor(Math.random() * 100000));
    this.ciphers = CIPHER_POSITIONS.map((pos, idx) => ({
      index: idx,
      pos: { ...pos },
      element: this.puzzle.nodeElements[idx],
      label: this.puzzle.nodeLabels[idx],
      value: this.puzzle.nodeValues[idx],
      state: 0,
      pulse: 0,
      errorTimer: 0,
    }));

    if (trial.puzzleKind !== 'none') {
      this.tracker.ciphersAttempted++;
    }

    for (const spec of trial.enemyWaves) {
      const rad = (spec.angleDeg * Math.PI) / 180;
      const x = Math.sin(rad) * spec.radius;
      const z = -Math.cos(rad) * spec.radius;
      const y = spec.type === 3 ? 3.2 : spec.type === 1 ? getFloorHeight(x, z) + 1.05 : 2.35;
      this.spawnEnemy(spec.type, spec.element, v3(x, y, z), spec.hp);
    }

    // In Trial VI (Archon Boss), Boss starts shielded until initial Cipher is solved!
    const boss = this.enemies.find((e) => e.type === 3);
    if (boss && !this.puzzle.solved) {
      boss.invulnerable = true;
    }

    this.showBanner(trial.cognitiveFocus, trial.rulePrompt, 3.2);
  }

  private spawnEnemy(type: 0 | 1 | 2 | 3, element: ElementType, pos: Vec3, hp: number): void {
    const radius = type === 3 ? 1.85 : type === 1 ? 0.92 : 0.78;
    this.enemies.push({
      id: this.nextEntityId++,
      type,
      element,
      pos: { ...pos },
      vel: v3(0, 0, 0),
      radius,
      yaw: Math.atan2(this.playerPos.x - pos.x, this.playerPos.z - pos.z),
      hp,
      maxHp: hp,
      hitFlash: 0,
      shieldActive: type === 1,
      shieldBreakTimer: 0,
      chillTimer: 0,
      fireCooldown: 3.0 + Math.random() * 2.4,
      strafeDir: Math.random() < 0.5 ? -1 : 1,
      strafeTimer: 2 + Math.random() * 2.5,
      phase: Math.random() * Math.PI * 2,
      bossPhase: 1,
      bossElemTimer: 11,
      bossStaggerTimer: 0,
      invulnerable: false,
    });
  }

  // ---------------- Input Events ----------------
  public onKeyDown(code: string): void {
    this.keys.add(code);
    if (this.phase === 'title') return;

    if (code === 'Escape' || code === 'KeyP') {
      if (this.phase === 'playing') this.pause();
      else if (this.phase === 'paused') this.resume();
      return;
    }

    if (this.phase !== 'playing') return;

    if (code === 'Digit1') this.selectWeapon(0);
    else if (code === 'Digit2') this.selectWeapon(1);
    else if (code === 'Digit3') this.selectWeapon(2);
    else if (code === 'Digit4') this.selectWeapon(3);
    else if (code === 'KeyV') this.toggleCameraMode();
    else if (code === 'KeyB') this.swapShoulder();
    else if (code === 'KeyQ') this.triggerSpecialAbility();
    else if (code === 'KeyE' || code === 'Tab') this.triggerSynapticPulse();
    else if (code === 'KeyF' || code === 'ControlLeft' || code === 'KeyC') this.triggerDash();
    else if (code === 'Space') this.triggerJump();
    else if (code === 'KeyJ') this.fireActiveWeapon();
  }

  public onKeyUp(code: string): void {
    this.keys.delete(code);
  }

  public onMouseMove(dx: number, dy: number, isPointerLocked: boolean): void {
    if (this.phase !== 'playing') return;
    if (!isPointerLocked && !this.dragLookActive) return;
    const adsScale = lerp(1.0, 0.56, this.adsFactor);
    this.yaw += dx * this.mouseSensitivity * adsScale;
    this.pitch = clamp(this.pitch - dy * this.mouseSensitivity * adsScale, -1.32, 1.32);
  }

  public onMouseDown(button: number, clientX: number, clientY: number, isPointerLocked: boolean): void {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    if (button === 0) {
      this.mouseFireHeld = true;
      this.fireActiveWeapon();
      if (!isPointerLocked) {
        this.dragLookActive = true;
        this.lastDragX = clientX;
        this.lastDragY = clientY;
      }
    } else if (button === 2) {
      this.mouseAdsHeld = true;
    }
  }

  public onMouseUp(button: number): void {
    if (button === 0) {
      this.mouseFireHeld = false;
      this.dragLookActive = false;
    } else if (button === 2) {
      this.mouseAdsHeld = false;
    }
  }

  public onDragMove(clientX: number, clientY: number): void {
    if (!this.dragLookActive || this.pointerLocked || this.phase !== 'playing') return;
    const dx = clientX - this.lastDragX;
    const dy = clientY - this.lastDragY;
    this.lastDragX = clientX;
    this.lastDragY = clientY;
    this.onMouseMove(dx * 1.4, dy * 1.4, false);
  }

  public onWheel(deltaY: number): void {
    if (this.phase !== 'playing') return;
    const dir = deltaY > 0 ? 1 : -1;
    const next = ((this.weaponId + dir + 4) % 4) as ElementType;
    this.selectWeapon(next);
  }

  public selectWeapon(id: ElementType): void {
    if (id === this.weaponId) return;
    this.weaponId = id;
    this.swapFactor = 1.0;
    this.fireCooldown = Math.max(this.fireCooldown, 0.14);
  }

  // ---------------- Core Simulation Step ----------------
  public update(rawDt: number): RenderFrameState {
    const dt = Math.min(rawDt, 0.05);
    this.frameIndex++;
    this.prevCamera = {
      pos: { ...this.camera.pos },
      forward: { ...this.camera.forward },
      right: { ...this.camera.right },
      up: { ...this.camera.up },
      fovY: this.camera.fovY,
      aspect: this.camera.aspect,
      tanHalfFov: this.camera.tanHalfFov,
    };

    if (this.phase === 'title') {
      this.time += dt;
      this.updateTitleCamera(dt);
      this.updateTitleEntities(dt);
      const rs = this.buildRenderFrameState(dt);
      this.cutReset = false;
      return rs;
    }

    if (this.phase === 'paused' || this.phase === 'trial_complete' || this.phase === 'victory' || this.phase === 'defeat') {
      // Gentle slow ambient drift so ray-traced water & reflections remain gloriously alive!
      this.time += dt * 0.35;
      const rs = this.buildRenderFrameState(dt * 0.35);
      this.cutReset = false;
      return rs;
    }

    // Active Gameplay Update
    this.time += dt;

    // Chrono Stasis Time Dilation!
    if (this.chronoTimer > 0) {
      this.chronoTimer = Math.max(0, this.chronoTimer - dt);
      this.timeDilation = damp(this.timeDilation, 1.0, 9.0, dt);
    } else {
      this.timeDilation = damp(this.timeDilation, 0.0, 6.0, dt);
    }
    this.audio.setChronoMuffle(this.timeDilation);

    const worldDt = dt * lerp(1.0, 0.22, this.timeDilation);

    this.updatePlayer(dt);
    this.updateCamera(dt);
    this.updateWeaponsAndAbilities(dt);
    this.updatePuzzleCues(dt);
    this.updateEnemies(worldDt);
    this.updateProjectilesAndBeams(dt, worldDt);
    this.updateCallouts(dt);
    this.updateRicochetPreview();
    this.checkTrialCompletion(dt);

    const frameState = this.buildRenderFrameState(dt);
    this.cutReset = false;
    return frameState;
  }

  private updateTitleCamera(dt: number): void {
    const orbitAngle = this.time * 0.14;
    const camR = 16.2 + Math.sin(this.time * 0.25) * 1.4;
    const camPos = v3(
      Math.sin(orbitAngle) * camR,
      4.4 + Math.sin(this.time * 0.32) * 0.9,
      Math.cos(orbitAngle) * camR
    );
    const lookTarget = v3(0, 1.8 + Math.cos(this.time * 0.28) * 0.35, 0);
    this.camera = buildCameraLookAt(camPos, lookTarget, 60, this.aspect);
    this.cameraBlend = 0; // Hide player model during title flythrough
    void dt;
  }

  private updateTitleEntities(dt: number): void {
    for (const e of this.enemies) {
      e.phase += dt;
      if (e.type === 3) {
        e.pos.y = 3.1 + Math.sin(this.time * 1.1) * 0.35;
        e.yaw = this.time * 0.45;
      } else {
        const ang = e.phase * 0.35 + (e.id * Math.PI);
        e.pos.x = Math.cos(ang) * 9.8;
        e.pos.z = Math.sin(ang) * 9.8;
        e.pos.y = 2.4 + Math.sin(this.time * 1.8 + e.id) * 0.28;
        e.yaw = Math.atan2(-e.pos.x, -e.pos.z);
      }
    }
    for (const c of this.ciphers) {
      c.pulse = 0.25 + 0.25 * Math.sin(this.time * 2.2 + c.index * 1.5);
    }
  }

  private updatePlayer(dt: number): void {
    // Arrow-key look fallback (handy on laptops/trackpads or without pointer lock)
    const lookSpeed = 1.95;
    if (this.keys.has('ArrowLeft')) this.yaw -= lookSpeed * dt;
    if (this.keys.has('ArrowRight')) this.yaw += lookSpeed * dt;
    if (this.keys.has('ArrowUp')) this.pitch = clamp(this.pitch + lookSpeed * 0.7 * dt, -1.3, 1.3);
    if (this.keys.has('ArrowDown')) this.pitch = clamp(this.pitch - lookSpeed * 0.7 * dt, -1.3, 1.3);

    // Movement input
    let moveFwd = 0;
    let moveRight = 0;
    if (this.keys.has('KeyW')) moveFwd += 1;
    if (this.keys.has('KeyS')) moveFwd -= 1;
    if (this.keys.has('KeyD')) moveRight += 1;
    if (this.keys.has('KeyA')) moveRight -= 1;

    const fwd = v3(Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = v3(Math.cos(this.yaw), 0, Math.sin(this.yaw));

    let wish = add(scale(fwd, moveFwd), scale(right, moveRight));
    const wishLen = Math.hypot(wish.x, wish.z);
    if (wishLen > 1e-4) {
      wish = scale(wish, 1 / wishLen);
    }

    const sprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const inWater = isPointInWater(this.playerPos.x, this.playerPos.z, this.playerPos.y);
    const maxSpeed = (sprinting ? 10.6 : 7.4) * (this.adsFactor > 0.3 ? 0.72 : 1.0) * (inWater ? 0.85 : 1.0);

    const accel = this.grounded ? 14.0 : 5.2;
    this.playerVel.x = damp(this.playerVel.x, wish.x * maxSpeed, accel, dt);
    this.playerVel.z = damp(this.playerVel.z, wish.z * maxSpeed, accel, dt);

    // Gravity & floor snapping
    this.playerVel.y -= 24.0 * dt;
    this.playerPos = addScaled(this.playerPos, this.playerVel, dt);
    this.playerPos = resolveHorizontalCollision(this.playerPos, 0.52, this.prismWall);

    const groundY = getFloorHeight(this.playerPos.x, this.playerPos.z);
    if (this.playerPos.y <= groundY + 0.02 && this.playerVel.y <= 0) {
      this.playerPos.y = groundY;
      this.playerVel.y = 0;
      this.grounded = true;
      this.coyoteTimer = 0.14;
    } else {
      this.grounded = false;
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    // Gait cycle & footsteps
    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    if (this.grounded && horizSpeed > 0.6) {
      this.gaitPhase += dt * horizSpeed * 1.45;
      const stepCycle = Math.floor(this.gaitPhase / Math.PI);
      if (stepCycle !== this.lastFootstepCycle) {
        this.lastFootstepCycle = stepCycle;
        this.audio.playFootstep(inWater);
      }
    }

    // Shield regeneration & dash recharge
    this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    this.dashFactor = damp(this.dashFactor, 0, 7.5, dt);
    if (this.dashCharges < this.dashMaxCharges) {
      this.dashRecharge += dt;
      if (this.dashRecharge >= this.dashRechargeTime) {
        this.dashRecharge = 0;
        this.dashCharges++;
      }
    }

    if (this.shieldRegenDelay > 0) {
      this.shieldRegenDelay -= dt;
    } else if (this.shield < this.maxShield) {
      this.shield = Math.min(this.maxShield, this.shield + 14 * dt);
    }

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 1;
    }
  }

  private updateCamera(dt: number): void {
    const targetBlend = this.cameraMode === 'tps' ? 1 : 0;
    this.cameraBlend = damp(this.cameraBlend, targetBlend, 14.0, dt);

    const weapon = MAGIC_WEAPONS[this.weaponId];
    const targetAds = this.mouseAdsHeld ? 1 : 0;
    this.adsFactor = damp(this.adsFactor, targetAds, 14.0, dt);

    const targetFov = lerp(72, weapon.adsFov, this.adsFactor) + this.dashFactor * 9.0;
    this.currentFov = damp(this.currentFov, targetFov, 12.0, dt);

    // FPS Eye Position
    const eyePos = add(this.playerPos, v3(0, 1.66, 0));
    const lookBasis = buildCameraBasis(eyePos, this.yaw, this.pitch, this.currentFov, this.aspect);

    // TPS Spring-Arm Over-The-Shoulder Camera with Exact World Collision Avoidance!
    const tpsDist = lerp(3.65, 2.35, this.adsFactor);
    const tpsShoulder = lerp(0.72, 0.58, this.adsFactor) * this.shoulderSide;
    const pivot = add(this.playerPos, v3(0, 1.72, 0));
    const idealTpsPos = add(
      add(pivot, scale(lookBasis.right, tpsShoulder)),
      scale(lookBasis.forward, -tpsDist)
    );
    // Keep camera smoothly clear of floor, columns, and outer cloister walls
    const armVec = sub(idealTpsPos, pivot);
    const armLen = Math.hypot(armVec.x, armVec.y, armVec.z);
    let safeTpsPos = idealTpsPos;
    if (armLen > 0.05) {
      const armDir = scale(armVec, 1 / armLen);
      const hit = raycastWorld(pivot, armDir, armLen + 0.35, undefined, false);
      if (hit.hit && hit.t < armLen + 0.25) {
        const pull = Math.max(0.65, hit.t - 0.32);
        safeTpsPos = addScaled(pivot, armDir, pull);
      }
    }
    const minCamFloor = getFloorHeight(safeTpsPos.x, safeTpsPos.z) + 0.42;
    if (safeTpsPos.y < minCamFloor) safeTpsPos.y = minCamFloor;

    const camPos = v3(
      lerp(eyePos.x, safeTpsPos.x, this.cameraBlend),
      lerp(eyePos.y, safeTpsPos.y, this.cameraBlend),
      lerp(eyePos.z, safeTpsPos.z, this.cameraBlend)
    );

    this.camera = buildCameraBasis(camPos, this.yaw, this.pitch, this.currentFov, this.aspect);
  }

  private updateWeaponsAndAbilities(dt: number): void {
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.weaponRecoil = damp(this.weaponRecoil, 0, 13.0, dt);
    this.swapFactor = damp(this.swapFactor, 0, 12.0, dt);
    this.muzzleFlash = damp(this.muzzleFlash, 0, 22.0, dt);
    this.damageFlash = damp(this.damageFlash, 0, 5.5, dt);
    this.surgeFlash = damp(this.surgeFlash, 0, 3.8, dt);
    this.hitmarkerTimer = Math.max(0, this.hitmarkerTimer - dt);
    this.bannerTimer = Math.max(0, this.bannerTimer - dt);
    this.pulseExposeTimer = Math.max(0, this.pulseExposeTimer - dt);

    // Recharge magic weapon energy & ability cooldowns
    const cdMult = this.mode === 'sandbox' ? 2.4 : 1.0;
    for (let i = 0; i < 4; i++) {
      const w = MAGIC_WEAPONS[i];
      this.weaponCharges[i] = Math.min(w.maxCharge, this.weaponCharges[i] + w.rechargeRate * dt * (this.mode === 'sandbox' ? 1.8 : 1.0));
      this.specialCooldowns[i] = Math.max(0, this.specialCooldowns[i] - dt * cdMult);
    }
    this.pulseCooldown = Math.max(0, this.pulseCooldown - dt * cdMult);

    // Synaptic Pulse Wavefront expansion
    if (this.pulseIntensity > 0.005) {
      this.pulseRadius += 28.0 * dt;
      this.pulseIntensity = Math.max(0, 1 - this.pulseRadius / 38.0);
    }

    // Active Borealis Cryo Prism Wall timer
    if (this.prismWall.active) {
      this.prismWall.remainingTime -= dt;
      if (this.prismWall.remainingTime <= 0) {
        this.prismWall.active = false;
      }
    }

    // Continuous fire when holding LMB
    if (this.mouseFireHeld && this.fireCooldown <= 0) {
      this.fireActiveWeapon();
    }
  }

  private triggerJump(): void {
    if (this.grounded || this.coyoteTimer > 0) {
      this.playerVel.y = 9.4;
      this.grounded = false;
      this.coyoteTimer = 0;
    }
  }

  private triggerDash(): void {
    if (this.dashCharges <= 0) return;
    this.dashCharges--;
    this.dashFactor = 1.0;
    this.invulnTimer = 0.34;

    const fwd = v3(Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = v3(Math.cos(this.yaw), 0, Math.sin(this.yaw));
    let dir = v3(0, 0, 0);
    if (this.keys.has('KeyW')) dir = add(dir, fwd);
    if (this.keys.has('KeyS')) dir = sub(dir, fwd);
    if (this.keys.has('KeyD')) dir = add(dir, right);
    if (this.keys.has('KeyA')) dir = sub(dir, right);
    if (Math.hypot(dir.x, dir.z) < 0.01) dir = fwd;
    dir = normalize(dir);

    this.playerVel.x = dir.x * 19.5;
    this.playerVel.z = dir.z * 19.5;
    this.audio.playDash();

    // Check if an enemy orb was close (cognitive dodge bonus!)
    for (const o of this.orbs) {
      if (!o.fromPlayer && dist(o.pos, add(this.playerPos, v3(0, 1.2, 0))) < 4.5) {
        this.tracker.dashDodges++;
        this.addCallout(add(this.playerPos, v3(0, 2.2, 0)), 'PHASE DODGE', '+75', '#4be3a8');
        this.addScore(75);
        break;
      }
    }
  }

  public triggerSynapticPulse(): void {
    if (this.pulseCooldown > 0) return;
    this.pulseCooldown = this.pulseMaxCooldown;
    this.pulseOrigin = add(this.playerPos, v3(0, 1.3, 0));
    this.pulseRadius = 0.2;
    this.pulseIntensity = 1.0;
    this.pulseExposeTimer = 5.5;
    this.audio.playSynapticPulse();

    // Replay memory cipher sequence if active!
    if ((this.puzzle.kind === 'memory_sequence' || this.puzzle.kind === 'reverse_memory') && !this.puzzle.solved) {
      this.puzzle.cueTimer = 0.01;
    }

    this.showBanner(
      'SYNAPTIC PULSE ACTIVE',
      'Weakpoints exposed (+40% Crit) · Cipher sequence illuminated',
      2.4
    );
  }

  public triggerSpecialAbility(): void {
    const w = MAGIC_WEAPONS[this.weaponId];
    if (this.specialCooldowns[this.weaponId] > 0) return;
    this.specialCooldowns[this.weaponId] = w.specialCooldown;
    this.audio.playSpecialAbility(this.weaponId);

    const aimTarget = this.computeCrosshairWorldTarget();
    const muzzle = this.getMuzzleWorldPos();

    if (this.weaponId === 0) {
      // [1] HELIOS SOLAR PRISM OVERDRIVE: Blazing refracting beam splitting across up to 3 enemies!
      this.weaponRecoil = 1.0;
      this.muzzleFlash = 1.0;
      const targets = [...this.enemies]
        .sort((a, b) => dist(a.pos, aimTarget) - dist(b.pos, aimTarget))
        .slice(0, 3);

      if (targets.length === 0) {
        this.spawnBeam(muzzle, aimTarget, ELEMENT_COLORS[0], 0.14, 4.5, 0.45);
      } else {
        const primary = targets[0];
        this.spawnBeam(muzzle, primary.pos, ELEMENT_COLORS[0], 0.15, 5.2, 0.5);
        this.damageEnemy(primary, 135, 0, true, false, primary.pos);
        if (primary.shieldActive) {
          primary.shieldActive = false;
          primary.shieldBreakTimer = 6.0;
          this.addCallout(primary.pos, 'AEGIS SHATTERED!', 'SOLAR OVERDRIVE', '#ffd060');
        }
        for (let i = 1; i < targets.length; i++) {
          this.spawnBeam(primary.pos, targets[i].pos, ELEMENT_COLORS[0], 0.10, 4.2, 0.46);
          this.damageEnemy(targets[i], 105, 0, true, false, targets[i].pos);
        }
      }
      this.surgeFlash = 0.65;
      this.showBanner('SOLAR PRISM OVERDRIVE', 'Refracted beam shattered arcane armor!', 2.0);
    } else if (this.weaponId === 1) {
      // [2] BOREALIS MIRROR AEGIS: Conjure real-time ray-traced refractive crystal wall!
      const flatFwd = normalize(v3(Math.sin(this.yaw), 0, -Math.cos(this.yaw)));
      const placePos = addScaled(this.playerPos, flatFwd, 4.1);
      const ground = getFloorHeight(placePos.x, placePos.z);
      const wallNormal = scale(flatFwd, -1); // faces back toward player so Helios shots bounce cleanly!
      const wallRight = normalize(v3(wallNormal.z, 0, -wallNormal.x));
      this.prismWall = {
        active: true,
        pos: v3(placePos.x, ground + 1.32, placePos.z),
        yaw: this.yaw,
        normal: wallNormal,
        right: wallRight,
        halfWidth: 1.7,
        halfHeight: 1.3,
        halfThick: 0.13,
        remainingTime: 10.0,
        maxTime: 10.0,
      };
      this.showBanner('MIRROR AEGIS CONJURED', 'Blocks plasma & reflects Solar Lance beams for 10s', 2.4);
    } else if (this.weaponId === 2) {
      // [3] AEON-VI CHRONO STASIS: Dilate Sanctum time to 22% speed for 4.5s!
      this.chronoTimer = 4.6;
      this.weaponSpin += Math.PI * 2;
      this.showBanner('CHRONO STASIS FIELD', 'World time dilated to 22% · Decode & strike!', 2.6);
    } else {
      // [4] AETHER VORTEX SINGULARITY COLLAPSE: Pulls constructs into a glowing gravity convergence!
      this.weaponRecoil = 0.95;
      this.muzzleFlash = 1.0;
      const dir = normalize(sub(aimTarget, muzzle));
      this.orbs.push({
        pos: { ...muzzle },
        vel: scale(dir, 22),
        radius: 0.44,
        color: ELEMENT_COLORS[3],
        intensity: 4.8,
        fromPlayer: true,
        kind: 'singularity',
        element: 3,
        damage: 110,
        age: 0,
        maxAge: 2.2,
      });
      this.showBanner('SINGULARITY COLLAPSE', 'Gravitational convergence pulls & breaks shields!', 2.2);
    }
  }

  private getMuzzleWorldPos(): Vec3 {
    if (this.cameraBlend < 0.5) {
      // FPS muzzle aligned with weapon model
      return add(
        add(this.camera.pos, scale(this.camera.forward, 0.72)),
        add(scale(this.camera.right, lerp(0.18, 0.0, this.adsFactor)), scale(this.camera.up, -0.13))
      );
    }
    // TPS operative's right hand weapon tip
    const fwd = v3(Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = v3(Math.cos(this.yaw), 0, Math.sin(this.yaw));
    return add(
      add(this.playerPos, v3(0, 1.38, 0)),
      add(scale(fwd, 0.75), scale(right, 0.25))
    );
  }

  private computeCrosshairWorldTarget(): Vec3 {
    const ro = this.camera.pos;
    const rd = this.camera.forward;
    let bestT = 70;

    const worldHit = raycastWorld(ro, rd, bestT, this.prismWall, true);
    if (worldHit.hit) bestT = worldHit.t;

    // Check enemies & cipher spheres
    for (const e of this.enemies) {
      const t = this.intersectSphere(ro, rd, e.pos, e.radius * 1.15);
      if (t !== null && t < bestT) bestT = t;
    }
    for (const c of this.ciphers) {
      const t = this.intersectSphere(ro, rd, add(c.pos, v3(0, 0.2, 0)), 0.82);
      if (t !== null && t < bestT) bestT = t;
    }
    return addScaled(ro, rd, bestT);
  }

  public fireActiveWeapon(): void {
    const w = MAGIC_WEAPONS[this.weaponId];
    if (this.fireCooldown > 0 || this.weaponCharges[this.weaponId] < w.chargeCost) return;

    this.fireCooldown = w.fireInterval;
    this.weaponCharges[this.weaponId] = Math.max(0, this.weaponCharges[this.weaponId] - w.chargeCost);
    this.weaponRecoil = Math.min(1.0, this.weaponRecoil + w.recoilKick);
    this.muzzleFlash = 1.0;
    this.tracker.shotsFired++;
    this.audio.playWeaponFire(this.weaponId, this.timeDilation);

    if (this.weaponId === 2) {
      this.weaponSpin += Math.PI / 3; // Crisp 6-chamber cylinder advance!
    } else if (this.weaponId === 0) {
      this.weaponSpin += 0.9;
    }

    const muzzle = this.getMuzzleWorldPos();
    const target = this.computeCrosshairWorldTarget();
    const aimDir = normalize(sub(target, muzzle));

    if (this.weaponId === 0) {
      // HELIOS LANCE: Optical Ray-Traced Ricochet Beam (up to 2 mirror bounces!)
      this.fireRicochetBeam(muzzle, aimDir, w.baseDamage, 2);
    } else if (this.weaponId === 1) {
      // BOREALIS SHARDCASTER: 7-shard Cryo Prism scatter burst!
      const spread = lerp(0.068, 0.036, this.adsFactor);
      for (let i = 0; i < 7; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const rad = i === 0 ? 0 : spread * (0.6 + 0.4 * (i % 2));
        const dir = normalize(
          add(
            aimDir,
            add(scale(this.camera.right, Math.cos(ang) * rad), scale(this.camera.up, Math.sin(ang) * rad))
          )
        );
        this.fireHitscanShot(muzzle, dir, w.baseDamage, 1, 0.032, 0.16);
      }
    } else if (this.weaponId === 2) {
      // AEON-VI CHRONO REVOLVER: Heavy precision temporal slug
      this.fireHitscanShot(muzzle, aimDir, w.baseDamage, 2, 0.055, 0.24);
    } else {
      // AETHER VORTEX: Glowing Gravity Well Orb projectile
      this.orbs.push({
        pos: { ...muzzle },
        vel: scale(aimDir, 25.0),
        radius: 0.28,
        color: ELEMENT_COLORS[3],
        intensity: 3.6,
        fromPlayer: true,
        kind: 'vortex',
        element: 3,
        damage: w.baseDamage,
        age: 0,
        maxAge: 2.6,
      });
    }
  }

  private fireRicochetBeam(origin: Vec3, dir: Vec3, baseDamage: number, maxBounces: number): void {
    let ro = origin;
    let rd = normalize(dir);
    let bounced = false;

    for (let b = 0; b <= maxBounces; b++) {
      const hit = this.traceShotSegment(ro, rd, 65, true);
      this.spawnBeam(ro, hit.pos, ELEMENT_COLORS[0], bounced ? 0.075 : 0.052, bounced ? 4.4 : 3.2, 0.24);

      if (hit.enemy) {
        this.damageEnemy(hit.enemy, baseDamage, 0, bounced, false, hit.pos);
        break;
      }
      if (hit.cipher) {
        this.handleCipherHit(hit.cipher, 0);
        break;
      }
      if (hit.worldHit && (hit.worldHit.kind === 'mirror' || hit.worldHit.kind === 'prism_wall') && b < maxBounces) {
        bounced = true;
        this.spawnImpactOrb(hit.pos, ELEMENT_COLORS[0], 0.22, 0.2);
        rd = normalize(reflect(rd, hit.worldHit.normal));
        ro = addScaled(hit.pos, hit.worldHit.normal, 0.05);
      } else {
        this.spawnImpactOrb(hit.pos, ELEMENT_COLORS[0], 0.16, 0.16);
        break;
      }
    }
  }

  private fireHitscanShot(
    origin: Vec3,
    dir: Vec3,
    damage: number,
    elem: ElementType,
    beamRadius: number,
    duration: number
  ): void {
    const hit = this.traceShotSegment(origin, dir, 62, false);
    this.spawnBeam(origin, hit.pos, ELEMENT_COLORS[elem], beamRadius, 2.8, duration);
    this.spawnImpactOrb(hit.pos, ELEMENT_COLORS[elem], 0.18, 0.18);

    if (hit.enemy) {
      this.damageEnemy(hit.enemy, damage, elem, false, false, hit.pos);
    } else if (hit.cipher) {
      this.handleCipherHit(hit.cipher, elem);
    }
  }

  private traceShotSegment(
    ro: Vec3,
    rd: Vec3,
    maxDist: number,
    includeMirrors: boolean
  ): {
    pos: Vec3;
    t: number;
    enemy?: EnemyEntity;
    cipher?: CipherMonolith;
    worldHit?: ReturnType<typeof raycastWorld>;
  } {
    const worldHit = raycastWorld(ro, rd, maxDist, this.prismWall, includeMirrors);
    let bestT = worldHit.hit ? worldHit.t : maxDist;
    let bestEnemy: EnemyEntity | undefined;
    let bestCipher: CipherMonolith | undefined;

    for (const e of this.enemies) {
      const t = this.intersectSphere(ro, rd, e.pos, e.radius * 1.18);
      if (t !== null && t < bestT) {
        bestT = t;
        bestEnemy = e;
        bestCipher = undefined;
      }
    }

    for (const c of this.ciphers) {
      const t = this.intersectSphere(ro, rd, add(c.pos, v3(0, 0.25, 0)), 0.85);
      if (t !== null && t < bestT) {
        bestT = t;
        bestCipher = c;
        bestEnemy = undefined;
      }
    }

    return {
      pos: addScaled(ro, rd, bestT),
      t: bestT,
      enemy: bestEnemy,
      cipher: bestCipher,
      worldHit: !bestEnemy && !bestCipher ? worldHit : undefined,
    };
  }

  private damageEnemy(
    enemy: EnemyEntity,
    baseDamage: number,
    weaponElem: ElementType,
    isRicochet: boolean,
    isAoE: boolean,
    hitPos: Vec3
  ): void {
    this.tracker.shotsHit++;

    // Archon Boss Seal Invulnerability check!
    if (enemy.invulnerable) {
      this.hitmarkerTimer = 0.22;
      this.hitmarkerKind = 'blocked';
      this.audio.playHit('blocked');
      this.addCallout(hitPos, 'SEALED — SOLVE CIPHER!', undefined, '#e6b14a');
      return;
    }

    // Obsidian Aegis Knight Frontal Shield check!
    if (enemy.shieldActive && !isAoE) {
      const enemyFwd = v3(Math.sin(enemy.yaw), 0, Math.cos(enemy.yaw));
      const toHit = normalize(sub(hitPos, enemy.pos));
      const frontDot = dot(enemyFwd, toHit);
      if (frontDot > 0.25 && !isRicochet) {
        this.hitmarkerTimer = 0.22;
        this.hitmarkerKind = 'blocked';
        this.audio.playHit('blocked');
        this.addCallout(hitPos, 'AEGIS BLOCKED', 'FLANK OR RICOCHET!', '#9eb0c4');
        return;
      }
    }

    const res = evalElementalResonance(weaponElem, enemy.element, this.currentTrial.inversionActive);
    let mult = res.multiplier;
    let label = res.label === 'NORMAL' ? '' : res.label;
    let color = '#f4efe6';

    if (res.label === 'RESONANT' || res.label === 'INVERTED') {
      this.tracker.resonantHits++;
      color = '#ffd262';
    } else if (res.label === 'RESIST') {
      this.tracker.resistHits++;
      color = '#ff6b52';
    }

    // Flank Back-Core Crit on Aegis Knight!
    const enemyFwd = v3(Math.sin(enemy.yaw), 0, Math.cos(enemy.yaw));
    const hitDir = normalize(sub(hitPos, enemy.pos));
    let isFlankCrit = false;
    if (enemy.type === 1 && dot(enemyFwd, hitDir) < -0.25) {
      mult *= 2.1;
      isFlankCrit = true;
      this.tracker.flankCrits++;
      label = 'FLANK CORE!';
      color = '#4be3a8';
    }

    // Optical Mirror Ricochet Execution Multiplier!
    if (isRicochet) {
      mult *= 3.0;
      this.tracker.ricochetHits++;
      label = 'RICOCHET CRIT!';
      color = '#ffd86b';
      this.surgeFlash = 0.55;
    }

    // Synaptic Pulse weakpoint expose bonus
    if (this.pulseExposeTimer > 0) {
      mult *= 1.4;
    }
    if (enemy.bossStaggerTimer > 0) {
      mult *= 1.8;
    }

    // Cryo Chill slow effect
    if (weaponElem === 1) {
      enemy.chillTimer = 3.2;
    }

    const finalDmg = Math.round(baseDamage * mult);
    enemy.hp -= finalDmg;
    enemy.hitFlash = 1.0;

    // Hitmarker & Audio feedback
    this.hitmarkerTimer = 0.22;
    if (enemy.hp <= 0) {
      this.hitmarkerKind = isRicochet ? 'ricochet' : 'crit';
      this.audio.playHit(isRicochet ? 'ricochet' : 'kill');
    } else if (isRicochet) {
      this.hitmarkerKind = 'ricochet';
      this.audio.playHit('ricochet');
    } else if (mult >= 2.0 || isFlankCrit) {
      this.hitmarkerKind = 'crit';
      this.audio.playHit('crit');
    } else {
      this.hitmarkerKind = 'normal';
      this.audio.playHit('normal');
    }

    this.addCallout(
      add(hitPos, v3(0, 0.45, 0)),
      `${finalDmg}`,
      label || undefined,
      color,
      mult >= 2.2 ? 1.25 : 1.0
    );

    // Boss Phase 2 Seal Trigger at 60% HP & Phase 3 Inversion at 32% HP!
    if (enemy.type === 3 && enemy.hp > 0) {
      if (enemy.bossPhase === 1 && enemy.hp / enemy.maxHp < 0.62) {
        enemy.bossPhase = 2;
        enemy.invulnerable = true;
        this.puzzle = generatePuzzleSpec('target_sum', 2, this.time, Math.floor(this.time * 1000));
        this.applyPuzzleToCiphers();
        this.tracker.ciphersAttempted++;
        this.showBanner('ARCHON AEGIS SEALED!', this.puzzle.subPrompt, 4.2);
      } else if (enemy.bossPhase === 2 && enemy.hp / enemy.maxHp < 0.32) {
        enemy.bossPhase = 3;
        this.currentTrial = { ...this.currentTrial, inversionActive: true };
        if (this.onAtmosphereChange) this.onAtmosphereChange(1);
        this.showBanner('ECLIPSE INVERSION FINALE!', 'Archon inverted polarity — strike with OPPOSITE element!', 4.2);
      }
    }

    if (enemy.hp <= 0) {
      this.handleEnemyKilled(enemy, isRicochet);
    }
  }

  private handleEnemyKilled(enemy: EnemyEntity, byRicochet: boolean): void {
    this.spawnImpactOrb(enemy.pos, ELEMENT_COLORS[enemy.element], enemy.radius * 1.4, 0.42);
    this.enemies = this.enemies.filter((e) => e.id !== enemy.id);

    const pts = (enemy.type === 3 ? 1500 : enemy.type === 1 ? 350 : 220) * (byRicochet ? 2 : 1);
    this.combo = Math.min(8, this.combo + 1);
    this.comboTimer = 6.5;
    this.addScore(pts);

    // Restore a crisp pulse of Aether Shield on kill
    this.shield = Math.min(this.maxShield, this.shield + 14);

    // In Sandbox mode, cleanly respawn training dummy after a quick visual burst
    if (this.mode === 'sandbox') {
      const nextElem = ((enemy.element + 1) % 4) as ElementType;
      this.spawnEnemy(enemy.type, nextElem, v3(enemy.pos.x, enemy.pos.y, enemy.pos.z), enemy.maxHp);
      this.addCallout(add(enemy.pos, v3(0, 1.2, 0)), 'CONSTRUCT REFORMED', 'SANDBOX LAB', '#4fd1e8');
    }
  }

  private applyPuzzleToCiphers(): void {
    for (let i = 0; i < this.ciphers.length; i++) {
      this.ciphers[i].element = this.puzzle.nodeElements[i];
      this.ciphers[i].label = this.puzzle.nodeLabels[i];
      this.ciphers[i].value = this.puzzle.nodeValues[i];
      this.ciphers[i].state = 0;
      this.ciphers[i].pulse = 0;
      this.ciphers[i].errorTimer = 0;
    }
  }

  private handleCipherHit(node: CipherMonolith, weaponElem: ElementType): void {
    if (this.mode === 'sandbox') {
      node.state = 1;
      node.pulse = 1.0;
      this.audio.playCipherStep(node.index, false, false);
      this.addCallout(add(node.pos, v3(0, 1.3, 0)), `${MAGIC_WEAPONS[node.element].elementName} RESONANCE`, undefined, '#ffd262');
      return;
    }

    if (this.puzzle.solved || this.puzzle.targetOrder.length === 0) return;

    const expectedIdx = this.puzzle.targetOrder[this.puzzle.progress];
    // For target_sum, either remaining member of targetOrder is valid!
    const isOrderFlexible = this.puzzle.kind === 'target_sum';
    const remainingTargets = this.puzzle.targetOrder.slice(this.puzzle.progress);

    const indexValid = isOrderFlexible
      ? remainingTargets.includes(node.index) && node.state !== 2
      : node.index === expectedIdx;

    const elemValid = !this.puzzle.requireElementMatch || weaponElem === node.element;

    if (indexValid && elemValid) {
      // Swap into current slot if flexible order
      if (isOrderFlexible && node.index !== expectedIdx) {
        const swapPos = this.puzzle.targetOrder.indexOf(node.index, this.puzzle.progress);
        if (swapPos >= 0) {
          this.puzzle.targetOrder[swapPos] = expectedIdx;
          this.puzzle.targetOrder[this.puzzle.progress] = node.index;
        }
      }

      node.state = 2; // Solved!
      node.pulse = 1.0;
      this.puzzle.progress++;
      const solvedNow = this.puzzle.progress >= this.puzzle.targetOrder.length;
      this.audio.playCipherStep(this.puzzle.progress - 1, solvedNow, false);

      if (this.timeDilation > 0.3) this.tracker.chronoSolves++;

      if (solvedNow) {
        this.puzzle.solved = true;
        const solveTime = Math.max(1, this.time - this.puzzle.startedAt);
        this.tracker.solveTimesSec.push(solveTime);
        if (this.puzzle.kind === 'memory_sequence' || this.puzzle.kind === 'reverse_memory') {
          this.tracker.ciphersSolvedPerfect++;
        } else {
          this.tracker.mathSolved++;
        }
        this.onCipherSolved();
      } else {
        this.addCallout(
          add(node.pos, v3(0, 1.35, 0)),
          `CIPHER ${this.puzzle.progress}/${this.puzzle.targetOrder.length}`,
          '+150 SYNAPSE',
          '#4be3a8'
        );
        this.addScore(150);
      }
    } else {
      // Wrong node or wrong element!
      node.state = 3;
      node.errorTimer = 1.1;
      node.pulse = 1.0;
      this.audio.playCipherStep(0, false, true);

      if (this.puzzle.kind === 'memory_sequence' || this.puzzle.kind === 'reverse_memory') {
        this.tracker.cipherMistakes++;
      } else {
        this.tracker.mathMistakes++;
      }

      // Reset progress gently & replay cue so player can recover cleanly!
      this.puzzle.progress = 0;
      for (const c of this.ciphers) {
        if (c.state === 2) c.state = 0;
      }
      if (this.puzzle.kind === 'memory_sequence' || this.puzzle.kind === 'reverse_memory') {
        this.puzzle.cueTimer = 0.01;
      }

      const reason = !elemValid
        ? `USE ${MAGIC_WEAPONS[node.element].elementName} [${node.element + 1}]!`
        : 'WRONG SEQUENCE!';
      this.addCallout(add(node.pos, v3(0, 1.4, 0)), reason, 'CIPHER RESET', '#ff5c47');
    }
  }

  private onCipherSolved(): void {
    this.surgeFlash = 1.0;
    this.combo = Math.min(8, this.combo + 2);
    this.comboTimer = 8.0;
    this.addScore(550);
    this.hp = Math.min(this.maxHp, this.hp + 20);
    this.shield = this.maxShield;

    // Unleash Harmonic Surge: strip all shields, break Archon Seal, and stun/damage constructs!
    for (const e of this.enemies) {
      e.shieldActive = false;
      e.shieldBreakTimer = 9.0;
      if (e.invulnerable) {
        e.invulnerable = false;
        e.bossStaggerTimer = 8.5;
      }
      e.hp -= e.type === 3 ? 95 : 55;
      e.hitFlash = 1.0;
      this.spawnBeam(v3(0, 2.5, 0), e.pos, ELEMENT_COLORS[0], 0.12, 4.5, 0.55);
      if (e.hp <= 0) {
        this.handleEnemyKilled(e, false);
      }
    }

    this.showBanner('CIPHER SOLVED · HARMONIC SURGE!', 'Enemy Shields Shattered · +550 Synaptic Bonus!', 3.2);
  }

  private updatePuzzleCues(dt: number): void {
    for (const c of this.ciphers) {
      c.pulse = damp(c.pulse, 0, 3.2, dt);
      if (c.errorTimer > 0) {
        c.errorTimer -= dt;
        if (c.errorTimer <= 0 && c.state === 3) c.state = 0;
      }
    }

    if (
      (this.puzzle.kind === 'memory_sequence' || this.puzzle.kind === 'reverse_memory') &&
      !this.puzzle.solved &&
      this.puzzle.cueTimer > 0
    ) {
      this.puzzle.cueTimer += dt;
      // Display sequence order (forward order I->II->III->IV; if reverse_memory, targetOrder is reversed!)
      const displayOrder =
        this.puzzle.kind === 'reverse_memory'
          ? [...this.puzzle.targetOrder].reverse()
          : this.puzzle.targetOrder;
      const stepDur = 0.92;
      const idx = Math.floor(this.puzzle.cueTimer / stepDur);
      if (idx < displayOrder.length) {
        const nodeIdx = displayOrder[idx];
        this.puzzle.cueActiveIdx = nodeIdx;
        for (const c of this.ciphers) {
          if (c.state !== 2 && c.state !== 3) {
            c.state = c.index === nodeIdx ? 1 : 0;
            if (c.index === nodeIdx) c.pulse = 0.85;
          }
        }
      } else {
        this.puzzle.cueTimer = 0;
        this.puzzle.cueActiveIdx = -1;
        for (const c of this.ciphers) {
          if (c.state === 1) c.state = 0;
        }
      }
    }
  }

  private updateEnemies(worldDt: number): void {
    const playerCenter = add(this.playerPos, v3(0, 1.25, 0));

    for (const e of this.enemies) {
      e.phase += worldDt;
      e.hitFlash = damp(e.hitFlash, 0, 8.0, worldDt);
      e.chillTimer = Math.max(0, e.chillTimer - worldDt);
      e.bossStaggerTimer = Math.max(0, e.bossStaggerTimer - worldDt);

      if (e.shieldBreakTimer > 0) {
        e.shieldBreakTimer -= worldDt;
        if (e.shieldBreakTimer <= 0 && e.type === 1) {
          e.shieldActive = true;
        }
      }

      // Boss rotates its elemental resonance periodically!
      if (e.type === 3) {
        e.bossElemTimer -= worldDt;
        if (e.bossElemTimer <= 0) {
          e.bossElemTimer = 10.5;
          e.element = ((e.element + 1) % 4) as ElementType;
          this.addCallout(add(e.pos, v3(0, 2.2, 0)), `ELEMENT SHIFT: ${MAGIC_WEAPONS[e.element].elementName}`, undefined, MAGIC_WEAPONS[e.element].accentHex);
        }
      }

      const slowFactor = e.chillTimer > 0 ? 0.52 : 1.0;
      const toPlayer = sub(playerCenter, e.pos);
      const flatDist = Math.hypot(toPlayer.x, toPlayer.z);
      const targetYaw = Math.atan2(toPlayer.x, toPlayer.z);

      // Smooth yaw tracking (slower on Aegis Knights so flanking feels deeply rewarding!)
      const turnRate = e.type === 1 ? 2.1 : 5.2;
      let diff = targetYaw - e.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      e.yaw += clamp(diff, -turnRate * worldDt * slowFactor, turnRate * worldDt * slowFactor);

      // In Sandbox mode, dummies hover gently without attacking
      if (this.mode === 'sandbox') {
        e.pos.y += Math.sin(e.phase * 2.0) * 0.25 * worldDt;
        continue;
      }

      // Movement AI per archetype
      e.strafeTimer -= worldDt;
      if (e.strafeTimer <= 0) {
        e.strafeTimer = 2.2 + Math.random() * 2.4;
        e.strafeDir = -e.strafeDir;
      }

      const fwd = flatDist > 0.1 ? v3(toPlayer.x / flatDist, 0, toPlayer.z / flatDist) : v3(0, 0, 1);
      const right = v3(-fwd.z, 0, fwd.x);

      let moveSpeed = 3.2 * slowFactor;
      let wishVel = v3(0, 0, 0);

      if (e.type === 0) {
        // Prism Sentinel: orbits smoothly at 9-13m
        const radialPush = flatDist < 8.5 ? -0.6 : flatDist > 13.5 ? 0.8 : 0.0;
        wishVel = scale(add(scale(fwd, radialPush), scale(right, e.strafeDir * 0.85)), moveSpeed);
        e.pos.y = damp(e.pos.y, 2.45 + Math.sin(e.phase * 2.3) * 0.35, 4.0, worldDt);
      } else if (e.type === 1) {
        // Obsidian Aegis Knight: marches methodically toward player with shield raised
        moveSpeed = 2.6 * slowFactor;
        const radialPush = flatDist > 6.5 ? 0.9 : flatDist < 4.5 ? -0.3 : 0.15;
        wishVel = scale(add(scale(fwd, radialPush), scale(right, e.strafeDir * 0.35)), moveSpeed);
        const gy = getFloorHeight(e.pos.x, e.pos.z) + 1.05;
        e.pos.y = damp(e.pos.y, gy, 8.0, worldDt);
      } else if (e.type === 2) {
        // Mirage Weaver: agile fast flanking strafer
        moveSpeed = 4.9 * slowFactor;
        const radialPush = flatDist < 10.0 ? -0.7 : flatDist > 15.0 ? 0.75 : 0.0;
        wishVel = scale(add(scale(fwd, radialPush), scale(right, e.strafeDir)), moveSpeed);
        e.pos.y = damp(e.pos.y, 2.75 + Math.sin(e.phase * 3.1) * 0.45, 5.0, worldDt);
      } else {
        // Archon of Light Boss: glides slowly around central dais
        const bAng = this.time * 0.25;
        const targetPos = v3(Math.cos(bAng) * 3.2, 3.2 + Math.sin(e.phase * 1.4) * 0.35, Math.sin(bAng) * 3.2);
        wishVel = scale(sub(targetPos, e.pos), 1.4 * slowFactor);
      }

      e.vel.x = damp(e.vel.x, wishVel.x, 4.0, worldDt);
      e.vel.z = damp(e.vel.z, wishVel.z, 4.0, worldDt);
      e.pos.x += e.vel.x * worldDt;
      e.pos.z += e.vel.z * worldDt;
      if (e.type === 3) e.pos.y += wishVel.y * worldDt;

      const resolved = resolveHorizontalCollision(e.pos, e.radius * 0.85, this.prismWall);
      e.pos.x = resolved.x;
      e.pos.z = resolved.z;

      // Enemy Firing AI (dodgeable glowing ray-traced plasma orbs!)
      if (e.bossStaggerTimer <= 0) {
        e.fireCooldown -= worldDt * slowFactor;
        if (e.fireCooldown <= 0 && flatDist < 26) {
          e.fireCooldown = e.type === 3 ? 1.65 : e.type === 2 ? 2.1 : 2.9 + Math.random() * 1.2;
          const aim = normalize(sub(playerCenter, e.pos));
          const orbSpeed = e.type === 2 ? 14.5 : e.type === 3 ? 13.0 : 11.5;
          const count = e.type === 3 ? 3 : e.type === 2 ? 2 : 1;

          for (let s = 0; s < count; s++) {
            const spread = count === 1 ? 0 : (s - (count - 1) * 0.5) * 0.14;
            const shotDir = normalize(add(aim, scale(right, spread)));
            this.orbs.push({
              pos: addScaled(e.pos, shotDir, e.radius + 0.3),
              vel: scale(shotDir, orbSpeed),
              radius: e.type === 3 ? 0.32 : 0.22,
              color: ELEMENT_COLORS[e.element],
              intensity: 3.6,
              fromPlayer: false,
              kind: 'enemy_plasma',
              element: e.element,
              damage: e.type === 3 ? 16 : 12,
              age: 0,
              maxAge: 4.5,
            });
          }
        }
      }
    }
  }

  private updateProjectilesAndBeams(dt: number, worldDt: number): void {
    // Update beams
    for (let i = this.beams.length - 1; i >= 0; i--) {
      this.beams[i].age += dt;
      if (this.beams[i].age >= this.beams[i].maxAge) {
        this.beams.splice(i, 1);
      }
    }

    const playerCenter = add(this.playerPos, v3(0, 1.15, 0));

    // Update projectiles & explosions
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i];
      const stepDt = o.fromPlayer ? dt : worldDt;
      o.age += stepDt;
      if (o.age >= o.maxAge) {
        if (o.kind === 'vortex' || o.kind === 'singularity') {
          this.detonateVortex(o);
        }
        this.orbs.splice(i, 1);
        continue;
      }

      if (o.kind === 'explosion') {
        o.radius += 5.5 * dt;
        o.intensity = Math.max(0, o.intensity * (1 - dt * 3.8));
        continue;
      }

      const prevPos = { ...o.pos };
      o.pos = addScaled(o.pos, o.vel, stepDt);

      // Singularity orb pulls nearby enemies inward while in flight!
      if (o.kind === 'singularity' || o.kind === 'vortex') {
        const pullR = o.kind === 'singularity' ? 10.5 : 5.5;
        const pullForce = o.kind === 'singularity' ? 18.0 : 8.5;
        for (const e of this.enemies) {
          const d = dist(e.pos, o.pos);
          if (d < pullR && d > 0.4) {
            const toOrb = normalize(sub(o.pos, e.pos));
            e.vel = addScaled(e.vel, toOrb, pullForce * dt);
          }
        }
      }

      // Check world / Cryo Prism Wall collision
      const moveVec = sub(o.pos, prevPos);
      const moveLen = Math.hypot(moveVec.x, moveVec.y, moveVec.z);
      if (moveLen > 1e-4) {
        const wh = raycastWorld(prevPos, scale(moveVec, 1 / moveLen), moveLen + o.radius * 0.5, this.prismWall, false);
        if (wh.hit) {
          if (o.kind === 'vortex' || o.kind === 'singularity') {
            o.pos = wh.pos;
            this.detonateVortex(o);
          } else if (wh.kind === 'prism_wall') {
            this.spawnImpactOrb(wh.pos, ELEMENT_COLORS[1], 0.35, 0.24);
            this.addCallout(wh.pos, 'AEGIS BLOCKED', undefined, '#4fd1e8', 0.85);
          }
          this.orbs.splice(i, 1);
          continue;
        }
      }

      if (o.fromPlayer) {
        // Hit enemy or cipher
        let impacted = false;
        for (const e of this.enemies) {
          if (dist(o.pos, e.pos) < e.radius + o.radius + 0.35) {
            this.detonateVortex(o);
            impacted = true;
            break;
          }
        }
        if (!impacted) {
          for (const c of this.ciphers) {
            if (dist(o.pos, add(c.pos, v3(0, 0.25, 0))) < 1.05) {
              this.handleCipherHit(c, o.element);
              this.detonateVortex(o);
              impacted = true;
              break;
            }
          }
        }
        if (impacted) {
          this.orbs.splice(i, 1);
        }
      } else {
        // Enemy plasma hitting player!
        if (dist(o.pos, playerCenter) < 0.72 + o.radius) {
          this.damagePlayer(o.damage);
          this.orbs.splice(i, 1);
        }
      }
    }
  }

  private detonateVortex(orb: ProjectileOrb): void {
    const blastRadius = orb.kind === 'singularity' ? 10.5 : 5.6;
    this.spawnImpactOrb(orb.pos, ELEMENT_COLORS[3], orb.kind === 'singularity' ? 1.2 : 0.75, 0.42);
    this.audio.playHit('crit');

    for (const e of [...this.enemies]) {
      const d = dist(e.pos, orb.pos);
      if (d <= blastRadius) {
        const falloff = clamp(1 - (d / blastRadius) * 0.45, 0.45, 1.0);
        if (orb.kind === 'singularity') {
          // Pull violently toward singularity center & shatter shields!
          const pull = sub(orb.pos, e.pos);
          e.pos = addScaled(e.pos, pull, 0.45);
          if (e.shieldActive) {
            e.shieldActive = false;
            e.shieldBreakTimer = 7.0;
          }
        }
        this.damageEnemy(e, orb.damage * falloff, 3, false, true, e.pos);
      }
    }
  }

  private damagePlayer(amount: number): void {
    if (this.invulnTimer > 0 || this.mode === 'sandbox') return;
    this.damageFlash = 1.0;
    this.shieldRegenDelay = 3.2;
    this.audio.playPlayerDamage();

    let rem = amount;
    if (this.shield > 0) {
      const absorbed = Math.min(this.shield, rem);
      this.shield -= absorbed;
      rem -= absorbed;
    }
    if (rem > 0) {
      this.hp = Math.max(0, this.hp - rem);
    }

    if (this.hp <= 0) {
      this.phase = 'defeat';
      this.mouseFireHeld = false;
      this.mouseAdsHeld = false;
    }
  }

  private updateRicochetPreview(): void {
    // Show real-time optical reflection laser preview when aiming Helios Lance [1] at a Mirror Prism or Cryo Wall!
    if (this.weaponId !== 0) {
      this.ricochetPreview = [];
      return;
    }
    const muzzle = this.getMuzzleWorldPos();
    const target = this.computeCrosshairWorldTarget();
    const dir = normalize(sub(target, muzzle));
    const trace = traceRicochetPath(muzzle, dir, 2, this.prismWall);
    this.ricochetPreview = trace.bounced ? trace.points : [];
  }

  private checkTrialCompletion(dt: number): void {
    if (this.mode === 'sandbox') return;
    if (this.enemies.length === 0 && (this.puzzle.solved || this.puzzle.kind === 'none')) {
      this.trialCompleteTimer += dt;
      if (this.trialCompleteTimer >= 1.25) {
        this.addScore(400);
        if (this.mode === 'trials' && this.trialIndex >= CAMPAIGN_TRIALS.length - 1) {
          this.phase = 'victory';
        } else {
          this.phase = 'trial_complete';
        }
        this.mouseFireHeld = false;
        this.mouseAdsHeld = false;
      }
    } else if (this.enemies.length === 0 && !this.puzzle.solved) {
      // Remind player cleanly if enemies are clear and only the Brain Cipher remains!
      if (this.bannerTimer <= 0) {
        this.showBanner('CONSTRUCTS NEUTRALIZED', `Complete the Cipher to finish: ${this.puzzle.prompt}`, 3.0);
      }
    }
  }

  private addScore(points: number): void {
    this.score += Math.round(points * this.combo);
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      try {
        localStorage.setItem('aethermind_best_score', String(this.bestScore));
      } catch {
        // ignore
      }
    }
  }

  private spawnBeam(start: Vec3, end: Vec3, color: Vec3, radius: number, intensity: number, maxAge: number): void {
    this.beams.push({ start: { ...start }, end: { ...end }, color: { ...color }, radius, age: 0, maxAge, intensity });
    if (this.beams.length > 8) this.beams.shift();
  }

  private spawnImpactOrb(pos: Vec3, color: Vec3, radius: number, maxAge: number): void {
    this.orbs.push({
      pos: { ...pos },
      vel: v3(0, 0, 0),
      radius,
      color: { ...color },
      intensity: 4.0,
      fromPlayer: true,
      kind: 'explosion',
      element: 0,
      damage: 0,
      age: 0,
      maxAge,
    });
  }

  private addCallout(worldPos: Vec3, text: string, subText?: string, color = '#f5eedc', scale = 1.0): void {
    this.callouts.push({
      id: this.nextCalloutId++,
      worldPos: { ...worldPos },
      text,
      subText,
      color,
      age: 0,
      maxAge: 1.25,
      scale,
    });
    if (this.callouts.length > 18) this.callouts.shift();
  }

  private updateCallouts(dt: number): void {
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.age += dt;
      c.worldPos.y += 0.65 * dt;
      if (c.age >= c.maxAge) this.callouts.splice(i, 1);
    }
  }

  private showBanner(title: string, sub: string, duration = 3.0): void {
    this.bannerText = title;
    this.bannerSub = sub;
    this.bannerTimer = duration;
  }

  private intersectSphere(ro: Vec3, rd: Vec3, center: Vec3, radius: number): number | null {
    const oc = sub(ro, center);
    const b = dot(oc, rd);
    const c = dot(oc, oc) - radius * radius;
    const h = b * b - c;
    if (h < 0) return null;
    const t = -b - Math.sqrt(h);
    return t > 0.05 ? t : null;
  }

  // ---------------- Build GPU Render State & Dynamic Point Light Pool ----------------
  private buildRenderFrameState(dt: number): RenderFrameState {
    const renderEnemies: RenderEnemy[] = this.enemies.map((e) => ({
      active: true,
      pos: e.pos,
      radius: e.radius,
      type: e.type,
      element: e.element,
      yaw: e.yaw,
      hpFrac: clamp(e.hp / e.maxHp, 0, 1),
      hitFlash: e.hitFlash,
      shieldActive: e.shieldActive,
      phase: e.phase,
    }));

    const renderCiphers: RenderCipherNode[] = this.ciphers.map((c) => ({
      active: true,
      pos: c.pos,
      element: c.element,
      state: c.state,
      pulse: c.pulse,
    }));

    const renderBeams: RenderBeam[] = this.beams.map((b) => {
      const fade = clamp(1 - b.age / b.maxAge, 0, 1);
      return {
        active: true,
        start: b.start,
        end: b.end,
        color: b.color,
        radius: b.radius * (0.4 + 0.6 * fade),
        intensity: b.intensity * fade * fade,
      };
    });

    const renderOrbs: RenderOrb[] = this.orbs.slice(0, 12).map((o) => ({
      active: true,
      pos: o.pos,
      radius: o.radius,
      color: o.color,
      intensity: o.intensity,
      kind: o.kind === 'singularity' ? 1 : o.kind === 'explosion' ? 2 : o.fromPlayer ? 0 : 3,
    }));

    // Build top-8 real-time dynamic point lights for GI & wet-marble reflections!
    const lights: RenderLight[] = [];

    // 1. Weapon muzzle / active crystal glow illuminating nearby columns & wet floor
    if (this.phase === 'playing') {
      const mPos = this.getMuzzleWorldPos();
      const wCol = ELEMENT_COLORS[this.weaponId];
      lights.push({
        pos: mPos,
        color: wCol,
        intensity: 1.4 + this.muzzleFlash * 9.0,
        radius: 5.5 + this.muzzleFlash * 9.0,
      });
    }

    // 2. Active flying orbs / explosions cast colored dynamic light across marble & water!
    for (const o of this.orbs) {
      if (lights.length >= 6) break;
      lights.push({
        pos: o.pos,
        color: o.color,
        intensity: o.intensity * 1.45,
        radius: 9.0,
      });
    }

    // 3. Boss or nearest glowing enemy core
    for (const e of this.enemies) {
      if (lights.length >= 6) break;
      lights.push({
        pos: e.pos,
        color: ELEMENT_COLORS[e.element],
        intensity: e.type === 3 ? 6.5 : 2.6,
        radius: e.type === 3 ? 16.0 : 8.5,
      });
    }

    // 4. Fill remaining slots with flickering warm altar braziers!
    for (const bp of BRAZIER_LIGHT_POSITIONS) {
      if (lights.length >= 8) break;
      const flk = 0.85 + 0.2 * Math.sin(this.time * 9.2 + bp.x);
      lights.push({
        pos: bp,
        color: v3(1.0, 0.54, 0.18),
        intensity: 4.8 * flk,
        radius: 14.5,
      });
    }

    const speed = Math.hypot(this.playerVel.x, this.playerVel.z);

    return {
      time: this.time,
      dt,
      frameIndex: this.frameIndex,
      camera: this.camera,
      prevCamera: this.prevCamera,
      cameraBlend: this.cameraBlend,
      cutReset: this.cutReset,
      timeDilation: this.timeDilation,
      damageFlash: this.damageFlash,
      surgeFlash: this.surgeFlash,
      pulseOrigin: this.pulseOrigin,
      pulseRadius: this.pulseRadius,
      pulseIntensity: this.pulseIntensity,
      player: {
        pos: this.playerPos,
        yaw: this.yaw,
        pitch: this.pitch,
        speed,
        gaitPhase: this.gaitPhase,
        airborne: this.grounded ? 0 : 1,
        weaponId: this.weaponId,
        recoil: this.weaponRecoil,
        adsFactor: this.adsFactor,
        swapFactor: this.phase === 'title' ? 2.0 : this.swapFactor,
        weaponSpin: this.weaponSpin,
        muzzleFlash: this.muzzleFlash,
        dashFactor: this.dashFactor,
        hpFrac: clamp(this.hp / this.maxHp, 0, 1),
        shoulderSide: this.shoulderSide,
      },
      enemies: renderEnemies,
      ciphers: renderCiphers,
      beams: renderBeams,
      orbs: renderOrbs,
      lights,
      prismWall: this.prismWall,
    };
  }

  public getHudSnapshot(): HudSnapshot {
    const boss = this.enemies.find((e) => e.type === 3);
    return {
      phase: this.phase,
      mode: this.mode,
      trialIndex: this.trialIndex,
      trialTotal: this.mode === 'trials' ? CAMPAIGN_TRIALS.length : this.trialIndex + 1,
      trialTitle: this.currentTrial.title,
      trialSubtitle: this.currentTrial.subtitle,
      cognitiveFocus: this.currentTrial.cognitiveFocus,
      rulePrompt: this.currentTrial.rulePrompt,
      inversionActive: this.currentTrial.inversionActive,
      puzzle: this.puzzle,
      score: this.score,
      combo: this.combo,
      bestScore: this.bestScore,
      hp: Math.ceil(this.hp),
      maxHp: this.maxHp,
      shield: Math.ceil(this.shield),
      maxShield: this.maxShield,
      weaponId: this.weaponId,
      weaponCharges: [...this.weaponCharges],
      specialCooldowns: [...this.specialCooldowns],
      specialMaxCooldowns: MAGIC_WEAPONS.map((w) => w.specialCooldown),
      pulseCooldown: this.pulseCooldown,
      pulseMaxCooldown: this.pulseMaxCooldown,
      dashCharges: this.dashCharges,
      dashMaxCharges: this.dashMaxCharges,
      dashRechargeFrac: this.dashRecharge / this.dashRechargeTime,
      timeDilation: this.timeDilation,
      cameraMode: this.cameraMode,
      shoulderSide: this.shoulderSide,
      adsFactor: this.adsFactor,
      pointerLocked: this.pointerLocked,
      hitmarkerTimer: this.hitmarkerTimer,
      hitmarkerKind: this.hitmarkerKind,
      enemiesRemaining: this.enemies.length,
      bossActive: Boolean(boss),
      bossName: 'ARCHON OF LIGHT',
      bossHpFrac: boss ? clamp(boss.hp / boss.maxHp, 0, 1) : 0,
      bossElement: boss ? boss.element : 0,
      bossInvulnerable: boss ? boss.invulnerable : false,
      metrics: computeCognitiveMetrics(this.tracker),
      camera: this.camera,
      enemies: this.enemies,
      ciphers: this.ciphers,
      callouts: this.callouts,
      ricochetPreview: this.ricochetPreview,
      bannerText: this.bannerText,
      bannerSub: this.bannerSub,
      bannerTimer: this.bannerTimer,
      pulseExposeTimer: this.pulseExposeTimer,
      atmosphereHint: this.currentTrial.atmosphere,
    };
  }
}

export { MIRROR_PRISMS };
