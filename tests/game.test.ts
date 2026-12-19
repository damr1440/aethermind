import { describe, expect, it } from 'vitest';
import {
  buildCameraBasis,
  normalize,
  projectToScreen,
  reflect,
  sub,
  v3,
} from '../src/math/vec3';
import {
  COLUMNS,
  MIRROR_PRISMS,
  SANCTUM,
  getFloorHeight,
  isPointInWater,
  resolveHorizontalCollision,
  traceRicochetPath,
} from '../src/game/world';
import {
  CAMPAIGN_TRIALS,
  computeCognitiveMetrics,
  createCognitiveTracker,
  generateGauntletTrial,
  generatePuzzleSpec,
  isPrime,
} from '../src/game/cognitive';
import { MAGIC_WEAPONS, evalElementalResonance, getOppositeElement } from '../src/game/weapons';
import { RAYTRACE_FRAG } from '../src/engine/shaders/raytrace.frag';
import { TEMPORAL_FRAG } from '../src/engine/shaders/temporal.frag';
import { DENOISE_FRAG } from '../src/engine/shaders/denoise.frag';
import { BLOOM_BLUR_FRAG, BLOOM_EXTRACT_FRAG } from '../src/engine/shaders/bloom.frag';
import { COMPOSITE_FRAG } from '../src/engine/shaders/composite.frag';
import { FULLSCREEN_VERT } from '../src/engine/shaders/fullscreen.vert';

describe('3D Camera & Vector Projection', () => {
  it('projects a point directly ahead of camera to exact screen center', () => {
    const cam = buildCameraBasis(v3(0, 2, 10), 0, 0, 72, 16 / 9);
    const p = projectToScreen(v3(0, 2, 0), cam, 1280, 720);
    expect(p.visible).toBe(true);
    expect(p.x).toBeCloseTo(640, 2);
    expect(p.y).toBeCloseTo(360, 2);
    expect(p.depth).toBeCloseTo(10, 2);
  });

  it('rejects points behind the camera', () => {
    const cam = buildCameraBasis(v3(0, 2, 10), 0, 0, 72, 16 / 9);
    const p = projectToScreen(v3(0, 2, 18), cam, 1280, 720);
    expect(p.visible).toBe(false);
  });

  it('computes exact law of optical reflection', () => {
    const r = reflect(normalize(v3(1, -1, 0)), v3(0, 1, 0));
    expect(r.x).toBeCloseTo(Math.SQRT1_2, 4);
    expect(r.y).toBeCloseTo(Math.SQRT1_2, 4);
  });
});

describe('Sanctum Architecture, Physics & Optical Ricochet', () => {
  it('computes exact floor heights across dais, bridge, pool, and altar steps', () => {
    expect(getFloorHeight(0, 0)).toBeCloseTo(SANCTUM.DAIS_INNER_H, 3);
    expect(getFloorHeight(6.2, 0)).toBeCloseTo(SANCTUM.DAIS_OUTER_H, 3);
    expect(getFloorHeight(9.5, 0)).toBeCloseTo(SANCTUM.BRIDGE_TOP_Y, 3);
    expect(getFloorHeight(7.0, 7.0)).toBeCloseTo(SANCTUM.POOL_FLOOR_Y, 3);
    expect(isPointInWater(7.0, 7.0, -0.5)).toBe(true);
    expect(isPointInWater(9.5, 0, 0.14)).toBe(false);
    expect(getFloorHeight(20.0, 0)).toBeCloseTo(SANCTUM.ALTAR_TOP_Y, 3);
  });

  it('resolves horizontal collisions cleanly against columns and arena wall', () => {
    const col = COLUMNS[0];
    const pushed = resolveHorizontalCollision(v3(col.x + 0.1, 0, col.z), 0.5);
    const d = Math.hypot(pushed.x - col.x, pushed.z - col.z);
    expect(d).toBeGreaterThanOrEqual(col.radius + 0.49);

    const clamped = resolveHorizontalCollision(v3(50, 0, 0), 0.5);
    expect(Math.hypot(clamped.x, clamped.z)).toBeLessThanOrEqual(SANCTUM.ARENA_RADIUS - 0.49);
  });

  it('physically ricochets Helios Lance rays off Floating Optical Mirror Prisms', () => {
    const mp = MIRROR_PRISMS[0];
    const origin = v3(0, mp.pos.y, 0);
    const dir = normalize(sub(mp.pos, origin));
    const trace = traceRicochetPath(origin, dir, 2);
    expect(trace.bounced).toBe(true);
    expect(trace.hitMirrorId).toBe(mp.id);
    expect(trace.hitMirrorIds).toEqual([0, 2]);
    expect(trace.points.length).toBe(4);
  });
});

describe('Cognitive Brain-Game Engine & Elemental Rules', () => {
  it('identifies primes accurately', () => {
    expect(isPrime(7)).toBe(true);
    expect(isPrime(19)).toBe(true);
    expect(isPrime(21)).toBe(false);
    expect(isPrime(1)).toBe(false);
  });

  it('generates valid Prime Sigil puzzles with exactly 2 ascending primes', () => {
    const spec = generatePuzzleSpec('prime_sigil', 2, 0, 42);
    expect(spec.targetOrder.length).toBe(2);
    const v0 = spec.nodeValues[spec.targetOrder[0]];
    const v1 = spec.nodeValues[spec.targetOrder[1]];
    expect(isPrime(v0)).toBe(true);
    expect(isPrime(v1)).toBe(true);
    expect(v0).toBeLessThan(v1);
  });

  it('generates valid Target Sum puzzles whose 2 target nodes equal the header sum', () => {
    const spec = generatePuzzleSpec('target_sum', 2, 0, 123);
    expect(spec.targetOrder.length).toBe(2);
    const sum = spec.nodeValues[spec.targetOrder[0]] + spec.nodeValues[spec.targetOrder[1]];
    expect(spec.prompt).toContain(String(sum));
  });

  it('generates valid Reverse Memory and Ascending Math puzzles', () => {
    const rev = generatePuzzleSpec('reverse_memory', 4, 0, 99);
    expect(rev.targetOrder.length).toBe(4);
    expect(rev.requireElementMatch).toBe(true);

    const asc = generatePuzzleSpec('ascending_math', 4, 0, 77);
    const sorted = asc.targetOrder.map((idx) => asc.nodeValues[idx]);
    expect(sorted).toEqual([...sorted].sort((a, b) => a - b));
  });

  it('evaluates elemental matching and Polarity Inversion correctly', () => {
    expect(MAGIC_WEAPONS.length).toBe(4);
    expect(evalElementalResonance(0, 0, false).label).toBe('RESONANT');
    expect(evalElementalResonance(0, 0, true).label).toBe('RESIST');
    expect(evalElementalResonance(getOppositeElement(0), 0, true).label).toBe('INVERTED');
    expect(evalElementalResonance(getOppositeElement(2), 2, true).multiplier).toBeGreaterThan(2.5);
  });

  it('scales Synaptic IQ and cognitive rank with mastery performance', () => {
    const t = createCognitiveTracker();
    t.shotsFired = 20;
    t.shotsHit = 18;
    t.resonantHits = 14;
    t.ricochetHits = 3;
    t.flankCrits = 2;
    t.ciphersAttempted = 2;
    t.ciphersSolvedPerfect = 2;
    t.mathSolved = 2;
    t.solveTimesSec = [4.2, 5.1];
    const m = computeCognitiveMetrics(t);
    expect(m.synapticIQ).toBeGreaterThanOrEqual(165);
    expect(['LUMINARCH', 'TRANSCENDENT']).toContain(m.rank);
  });

  it('provides 6 escalating campaign trials and procedural gauntlet waves', () => {
    expect(CAMPAIGN_TRIALS.length).toBe(6);
    expect(CAMPAIGN_TRIALS[5].enemyWaves.some((e) => e.type === 3)).toBe(true);
    const wave4 = generateGauntletTrial(4);
    expect(wave4.enemyWaves.some((e) => e.type === 3)).toBe(true);
  });
});

describe('GLSL ES 3.00 Ray-Tracing Shader Integrity', () => {
  it('declares valid GLSL ES 3.00 headers across all 6 pipeline shaders', () => {
    for (const src of [
      FULLSCREEN_VERT,
      RAYTRACE_FRAG,
      TEMPORAL_FRAG,
      DENOISE_FRAG,
      BLOOM_EXTRACT_FRAG,
      BLOOM_BLUR_FRAG,
      COMPOSITE_FRAG,
    ]) {
      expect(src.trim().startsWith('#version 300 es')).toBe(true);
      expect(src).toContain('void main()');
    }
  });
});
