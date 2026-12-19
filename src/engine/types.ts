import { CameraBasis, Vec3 } from '../math/vec3';
import { PrismWallState } from '../game/world';

export type QualityPreset = 'ultra' | 'high' | 'balanced' | 'performance';
export type CameraMode = 'fps' | 'tps';
export type AtmospherePreset = 0 | 1 | 2; // 0: Golden Solstice, 1: Lunar Eclipse, 2: Storm Horizon
export type RTDebugMode = 0 | 1 | 2 | 3 | 4; // 0: Beauty, 1: Reflections, 2: Normals, 3: Lighting/GI, 4: Depth/Volumetrics

export type ElementType = 0 | 1 | 2 | 3; // 0: Solar Gold, 1: Cryo Cyan, 2: Chrono Emerald, 3: Vortex Copper

export interface RenderSettings {
  quality: QualityPreset;
  renderScale: number;
  maxBounces: number;
  volumetrics: boolean;
  temporalDenoiser: boolean;
  spatialDenoiser: boolean;
  bloomIntensity: number;
  atmosphere: AtmospherePreset;
  debugMode: RTDebugMode;
  adaptiveResolution: boolean;
}

export interface RenderEnemy {
  active: boolean;
  pos: Vec3;
  radius: number;
  type: number; // 0: Prism Sentinel, 1: Aegis Knight, 2: Mirage Weaver, 3: Archon Boss
  element: ElementType;
  yaw: number;
  hpFrac: number;
  hitFlash: number;
  shieldActive: boolean;
  phase: number;
}

export interface RenderCipherNode {
  active: boolean;
  pos: Vec3;
  element: ElementType;
  state: number; // 0: idle, 1: highlighted/cued, 2: solved, 3: error flash
  pulse: number;
}

export interface RenderBeam {
  active: boolean;
  start: Vec3;
  end: Vec3;
  color: Vec3;
  radius: number;
  intensity: number;
}

export interface RenderOrb {
  active: boolean;
  pos: Vec3;
  radius: number;
  color: Vec3;
  intensity: number;
  kind: number; // 0: projectile, 1: vortex/singularity, 2: explosion ring, 3: enemy plasma
}

export interface RenderLight {
  pos: Vec3;
  color: Vec3;
  intensity: number;
  radius: number;
}

export interface RenderPlayerState {
  pos: Vec3; // feet position
  yaw: number;
  pitch: number;
  speed: number;
  gaitPhase: number;
  airborne: number; // 0..1
  weaponId: ElementType;
  recoil: number; // 0..1
  adsFactor: number; // 0..1
  swapFactor: number; // 0..1 (dip when switching)
  weaponSpin: number; // radians for cylinder/rings
  muzzleFlash: number; // 0..1
  dashFactor: number; // 0..1
  hpFrac: number;
  shoulderSide: number; // +1 right, -1 left
}

export interface RenderFrameState {
  time: number;
  dt: number;
  frameIndex: number;
  camera: CameraBasis;
  prevCamera: CameraBasis;
  cameraBlend: number; // 0 = pure FPS, 1 = pure TPS
  cutReset: boolean; // reset temporal history on abrupt transitions
  timeDilation: number; // 0 = normal, 1 = full Chrono Stasis
  damageFlash: number; // 0..1
  surgeFlash: number; // 0..1 (combo/cipher solved)
  pulseOrigin: Vec3;
  pulseRadius: number;
  pulseIntensity: number; // 0..1
  player: RenderPlayerState;
  enemies: RenderEnemy[];
  ciphers: RenderCipherNode[];
  beams: RenderBeam[];
  orbs: RenderOrb[];
  lights: RenderLight[];
  prismWall: PrismWallState;
}

export interface RenderStats {
  fps: number;
  frameMs: number;
  renderWidth: number;
  renderHeight: number;
  raysPerSecondM: number;
  rendererName: string;
  isSoftwareRenderer: boolean;
  floatBufferSupported: boolean;
}

export const ELEMENT_COLORS: Record<ElementType, Vec3> = {
  0: { x: 1.0, y: 0.74, z: 0.24 }, // Solar Gold
  1: { x: 0.24, y: 0.85, z: 1.0 }, // Cryo Prism Cyan
  2: { x: 0.26, y: 0.94, z: 0.64 }, // Chrono Emerald
  3: { x: 1.0, y: 0.44, z: 0.18 }, // Vortex Molten Copper
};

export const QUALITY_PRESETS: Record<
  QualityPreset,
  Pick<RenderSettings, 'renderScale' | 'maxBounces' | 'volumetrics' | 'temporalDenoiser' | 'spatialDenoiser'>
> = {
  ultra: {
    renderScale: 0.9,
    maxBounces: 3,
    volumetrics: true,
    temporalDenoiser: true,
    spatialDenoiser: true,
  },
  high: {
    renderScale: 0.75,
    maxBounces: 2,
    volumetrics: true,
    temporalDenoiser: true,
    spatialDenoiser: true,
  },
  balanced: {
    renderScale: 0.62,
    maxBounces: 2,
    volumetrics: true,
    temporalDenoiser: true,
    spatialDenoiser: false,
  },
  performance: {
    renderScale: 0.48,
    maxBounces: 1,
    volumetrics: false,
    temporalDenoiser: true,
    spatialDenoiser: false,
  },
};
