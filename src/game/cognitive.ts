import { AtmospherePreset, ElementType } from '../engine/types';
import { clamp } from '../math/vec3';

export type GameMode = 'trials' | 'gauntlet' | 'sandbox';
export type PuzzleKind = 'none' | 'memory_sequence' | 'reverse_memory' | 'prime_sigil' | 'ascending_math' | 'target_sum';

export interface TrialDefinition {
  id: number;
  title: string;
  subtitle: string;
  cognitiveFocus: string;
  rulePrompt: string;
  atmosphere: AtmospherePreset;
  inversionActive: boolean;
  puzzleKind: PuzzleKind;
  puzzleLength: number;
  enemyWaves: Array<{
    type: 0 | 1 | 2 | 3; // 0 Sentinel, 1 Aegis Knight, 2 Mirage Weaver, 3 Archon Boss
    element: ElementType;
    angleDeg: number;
    radius: number;
    hp: number;
  }>;
}

export interface CognitiveMetrics {
  spatial: number;        // Mirror ricochets & flank shield breaks
  memory: number;         // Memory cipher accuracy & streak
  logic: number;          // Elemental resonance / inversion / math sigils
  speed: number;          // Fast cognitive decision & solve times
  precision: number;      // Shot accuracy & resonant crits
  synapticIQ: number;     // Weighted composite score (80..210)
  rank: string;
}

export interface CognitiveTracker {
  shotsFired: number;
  shotsHit: number;
  resonantHits: number;
  resistHits: number;
  ricochetHits: number;
  flankCrits: number;
  ciphersAttempted: number;
  ciphersSolvedPerfect: number;
  cipherMistakes: number;
  mathSolved: number;
  mathMistakes: number;
  solveTimesSec: number[];
  dashDodges: number;
  chronoSolves: number;
}

export function createCognitiveTracker(): CognitiveTracker {
  return {
    shotsFired: 0,
    shotsHit: 0,
    resonantHits: 0,
    resistHits: 0,
    ricochetHits: 0,
    flankCrits: 0,
    ciphersAttempted: 0,
    ciphersSolvedPerfect: 0,
    cipherMistakes: 0,
    mathSolved: 0,
    mathMistakes: 0,
    solveTimesSec: [],
    dashDodges: 0,
    chronoSolves: 0,
  };
}

export function computeCognitiveMetrics(t: CognitiveTracker): CognitiveMetrics {
  const accuracy = t.shotsFired > 0 ? t.shotsHit / t.shotsFired : 0.65;
  const resonantRatio = t.shotsHit > 0 ? t.resonantHits / Math.max(1, t.shotsHit) : 0.5;
  const resistPenalty = t.resistHits * 4;

  const precision = clamp(Math.round(accuracy * 68 + resonantRatio * 34), 18, 100);
  const spatial = clamp(
    Math.round(45 + t.ricochetHits * 16 + t.flankCrits * 14 + t.dashDodges * 6),
    20,
    100
  );

  const memTotal = Math.max(1, t.ciphersAttempted);
  const memBase = t.ciphersAttempted === 0 ? 58 : (t.ciphersSolvedPerfect / memTotal) * 85 + 15;
  const memory = clamp(Math.round(memBase - t.cipherMistakes * 9 + t.ciphersSolvedPerfect * 6), 15, 100);

  const logicBase =
    48 + t.resonantHits * 3.5 + t.mathSolved * 15 - t.mathMistakes * 10 - resistPenalty;
  const logic = clamp(Math.round(logicBase), 15, 100);

  const avgSolve =
    t.solveTimesSec.length > 0
      ? t.solveTimesSec.reduce((a, b) => a + b, 0) / t.solveTimesSec.length
      : 9.0;
  const speed = clamp(Math.round(100 - (avgSolve - 3.5) * 4.8 + t.chronoSolves * 8), 22, 100);

  const composite = (spatial + memory + logic + speed + precision) / 5;
  const synapticIQ = Math.round(85 + composite * 1.18);

  let rank = 'INITIATE';
  if (synapticIQ >= 185) rank = 'TRANSCENDENT';
  else if (synapticIQ >= 165) rank = 'LUMINARCH';
  else if (synapticIQ >= 145) rank = 'ARCHIVIST';
  else if (synapticIQ >= 125) rank = 'SAVANT';
  else if (synapticIQ >= 108) rank = 'ADEPT';

  return { spatial, memory, logic, speed, precision, synapticIQ, rank };
}

export function isPrime(n: number): boolean {
  if (n < 2) return false;
  for (let i = 2; i * i <= n; i++) {
    if (n % i === 0) return false;
  }
  return true;
}

export interface ActivePuzzleSpec {
  kind: PuzzleKind;
  prompt: string;
  subPrompt: string;
  nodeLabels: string[];        // Displayed in 3D on the 4 Cipher Monoliths
  nodeElements: ElementType[]; // Elemental color of each monolith
  nodeValues: number[];        // Numeric value (for arithmetic / prime puzzles)
  targetOrder: number[];       // Ordered list of monolith indices (0..3) to shoot!
  requireElementMatch: boolean;
  progress: number;            // How many targetOrder steps completed
  cueTimer: number;            // Visual flash playback timer for Memory Ciphers
  cueActiveIdx: number;        // Currently flashing node index during memory preview (-1 if none)
  solved: boolean;
  startedAt: number;
}

const ROMAN = ['I', 'II', 'III', 'IV'];
const PRIMES_POOL = [7, 11, 13, 17, 19, 23, 29, 31];
const COMPOSITES_POOL = [9, 12, 14, 15, 18, 21, 24, 25, 27, 28, 33, 35];

function shuffle<T>(arr: T[], seed?: number): T[] {
  const out = [...arr];
  let s = seed ?? Math.floor(Math.random() * 99991);
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const j = s % (i + 1);
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

export function generatePuzzleSpec(
  kind: PuzzleKind,
  length: number,
  now: number,
  seed?: number
): ActivePuzzleSpec {
  const baseElems: ElementType[] = [0, 1, 2, 3];
  const nodeElements = shuffle(baseElems, seed);

  if (kind === 'none') {
    return {
      kind: 'none',
      prompt: 'SANCTUM FREE-ROAM & RAY-TRACING LAB',
      subPrompt: 'Test all 4 magic guns [1–4], Special Abilities [Q], Synaptic Pulse [E], and FPS/TPS [V]',
      nodeLabels: ['I', 'II', 'III', 'IV'],
      nodeElements: [0, 1, 2, 3],
      nodeValues: [1, 2, 3, 4],
      targetOrder: [],
      requireElementMatch: false,
      progress: 0,
      cueTimer: 0,
      cueActiveIdx: -1,
      solved: true,
      startedAt: now,
    };
  }

  if (kind === 'memory_sequence' || kind === 'reverse_memory') {
    const count = clamp(length, 3, 4);
    const indices = shuffle([0, 1, 2, 3], (seed ?? 137) + 17).slice(0, count);
    const isRev = kind === 'reverse_memory';
    const targetOrder = isRev ? [...indices].reverse() : indices;
    const labels = ['•', '•', '•', '•'];
    indices.forEach((nodeIdx, step) => {
      labels[nodeIdx] = ROMAN[step];
    });
    return {
      kind,
      prompt: isRev ? 'REVERSE MEMORY CIPHER' : 'RESONANCE MEMORY CIPHER',
      subPrompt: isRev
        ? 'Observe the beacon sequence — then shoot Monoliths in REVERSE order (Press [E] to replay)'
        : 'Shoot Cipher Monoliths in sequence I → II → III using matching Magic Gun element ([E] replays)',
      nodeLabels: labels,
      nodeElements,
      nodeValues: [1, 2, 3, 4],
      targetOrder,
      requireElementMatch: true,
      progress: 0,
      cueTimer: 0.01,
      cueActiveIdx: indices[0],
      solved: false,
      startedAt: now,
    };
  }

  if (kind === 'prime_sigil') {
    const primes = shuffle(PRIMES_POOL, (seed ?? 41) + 3).slice(0, 2);
    const comps = shuffle(COMPOSITES_POOL, (seed ?? 41) + 9).slice(0, 2);
    const mixed = shuffle(
      [
        { v: primes[0], p: true },
        { v: primes[1], p: true },
        { v: comps[0], p: false },
        { v: comps[1], p: false },
      ],
      (seed ?? 41) + 21
    );
    const nodeValues = mixed.map((m) => m.v);
    const targetOrder = mixed
      .map((m, idx) => ({ idx, v: m.v, p: m.p }))
      .filter((m) => m.p)
      .sort((a, b) => a.v - b.v)
      .map((m) => m.idx);

    return {
      kind,
      prompt: 'PRIME SIGIL LOCKDOWN',
      subPrompt: 'Snipe ONLY the 2 PRIME NUMBERS in ascending order (Tip: Activate Chrono Stasis [3] + [Q]!)',
      nodeLabels: nodeValues.map(String),
      nodeElements,
      nodeValues,
      targetOrder,
      requireElementMatch: false,
      progress: 0,
      cueTimer: 0,
      cueActiveIdx: -1,
      solved: false,
      startedAt: now,
    };
  }

  if (kind === 'ascending_math') {
    const vals = shuffle([4, 7, 9, 12, 15, 18, 22, 26], (seed ?? 73) + 5).slice(0, 4);
    const targetOrder = vals
      .map((v, idx) => ({ v, idx }))
      .sort((a, b) => a.v - b.v)
      .map((x) => x.idx);
    // Express each as a snappy mental arithmetic expression!
    const exprs = vals.map((v, i) => {
      if (i % 2 === 0) {
        const a = Math.floor(v / 2);
        return `${a}+${v - a}`;
      }
      const b = 3 + (i % 4);
      return `${v + b}-${b}`;
    });
    return {
      kind,
      prompt: 'ASCENDING EQUATION CIPHER',
      subPrompt: 'Solve & shoot all 4 Floating Equations from LOWEST to HIGHEST value!',
      nodeLabels: exprs,
      nodeElements,
      nodeValues: vals,
      targetOrder,
      requireElementMatch: false,
      progress: 0,
      cueTimer: 0,
      cueActiveIdx: -1,
      solved: false,
      startedAt: now,
    };
  }

  // target_sum: pick 2 values summing to target
  const a = 6 + ((seed ?? Math.floor(Math.random() * 100)) % 7);
  const b = 9 + (((seed ?? Math.floor(Math.random() * 100)) + 5) % 8);
  const targetSum = a + b;
  const decoys = [a + 3, b + 4].map((d) => (d === a || d === b ? d + 2 : d));
  const mixed = shuffle(
    [
      { v: a, ok: true },
      { v: b, ok: true },
      { v: decoys[0], ok: false },
      { v: decoys[1], ok: false },
    ],
    (seed ?? 99) + 11
  );
  const targetOrder = mixed
    .map((m, idx) => ({ idx, ok: m.ok }))
    .filter((m) => m.ok)
    .map((m) => m.idx);

  return {
    kind: 'target_sum',
    prompt: `HARMONIC SUM LOCK = ${targetSum}`,
    subPrompt: `Shoot the 2 Cipher Monoliths whose values SUM TO ${targetSum}!`,
    nodeLabels: mixed.map((m) => String(m.v)),
    nodeElements,
    nodeValues: mixed.map((m) => m.v),
    targetOrder,
    requireElementMatch: false,
    progress: 0,
    cueTimer: 0,
    cueActiveIdx: -1,
    solved: false,
    startedAt: now,
  };
}

export const CAMPAIGN_TRIALS: TrialDefinition[] = [
  {
    id: 1,
    title: 'TRIAL I · HARMONIC AWAKENING',
    subtitle: 'Elemental Resonance & Working Memory',
    cognitiveFocus: 'WORKING MEMORY + MATCHING',
    rulePrompt: 'Match weapon element [1-4] to Enemy Aura for 2.4× Crit · Solve the 3-Node Memory Cipher!',
    atmosphere: 0,
    inversionActive: false,
    puzzleKind: 'memory_sequence',
    puzzleLength: 3,
    enemyWaves: [
      { type: 0, element: 0, angleDeg: -30, radius: 10.5, hp: 110 },
      { type: 0, element: 1, angleDeg: 35, radius: 11.2, hp: 110 },
      { type: 0, element: 2, angleDeg: 145, radius: 11.5, hp: 120 },
    ],
  },
  {
    id: 2,
    title: 'TRIAL II · THE MIRROR GEOMETRY',
    subtitle: 'Spatial Ricochet & Shield Flanking',
    cognitiveFocus: 'SPATIAL REASONING',
    rulePrompt: 'Aegis Knights block frontal fire! Ricochet Helios Lance [1] off Mirror Prisms or flank in TPS [V]!',
    atmosphere: 0,
    inversionActive: false,
    puzzleKind: 'target_sum',
    puzzleLength: 2,
    enemyWaves: [
      { type: 1, element: 0, angleDeg: 0, radius: 9.2, hp: 165 },
      { type: 1, element: 1, angleDeg: 180, radius: 9.8, hp: 165 },
      { type: 0, element: 3, angleDeg: 90, radius: 12.2, hp: 125 },
      { type: 0, element: 2, angleDeg: -90, radius: 12.2, hp: 125 },
    ],
  },
  {
    id: 3,
    title: 'TRIAL III · PRIME SIGIL LOCKDOWN',
    subtitle: 'Arithmetic Filtering Under Pressure',
    cognitiveFocus: 'SPEED LOGIC',
    rulePrompt: 'Snipe ONLY Prime Numbers in ascending order · Trigger Chrono Stasis [3]+[Q] to slow time!',
    atmosphere: 2,
    inversionActive: false,
    puzzleKind: 'prime_sigil',
    puzzleLength: 2,
    enemyWaves: [
      { type: 2, element: 2, angleDeg: -45, radius: 12.5, hp: 135 },
      { type: 2, element: 1, angleDeg: 45, radius: 12.5, hp: 135 },
      { type: 1, element: 3, angleDeg: 180, radius: 10.0, hp: 175 },
      { type: 0, element: 0, angleDeg: 130, radius: 11.5, hp: 130 },
    ],
  },
  {
    id: 4,
    title: 'TRIAL IV · POLARITY INVERSION',
    subtitle: 'Executive Rule-Switching Matrix',
    cognitiveFocus: 'COGNITIVE FLEXIBILITY',
    rulePrompt: 'INVERSION ACTIVE! Strike with OPPOSITE element: Solar↔Cryo [1↔2] · Chrono↔Vortex [3↔4]!',
    atmosphere: 1,
    inversionActive: true,
    puzzleKind: 'ascending_math',
    puzzleLength: 4,
    enemyWaves: [
      { type: 0, element: 0, angleDeg: -20, radius: 11.0, hp: 150 },
      { type: 2, element: 1, angleDeg: 40, radius: 12.2, hp: 155 },
      { type: 1, element: 2, angleDeg: 160, radius: 10.2, hp: 190 },
      { type: 2, element: 3, angleDeg: -140, radius: 12.6, hp: 155 },
    ],
  },
  {
    id: 5,
    title: 'TRIAL V · CONVERGENCE MATRIX',
    subtitle: 'Reverse Memory & High-Intensity Combat',
    cognitiveFocus: 'WORKING MEMORY + SPATIAL',
    rulePrompt: 'Shoot the 4-Node Cipher in REVERSE order while neutralizing shielded Sentinels!',
    atmosphere: 2,
    inversionActive: false,
    puzzleKind: 'reverse_memory',
    puzzleLength: 4,
    enemyWaves: [
      { type: 1, element: 0, angleDeg: 25, radius: 9.8, hp: 190 },
      { type: 1, element: 3, angleDeg: -155, radius: 9.8, hp: 190 },
      { type: 2, element: 1, angleDeg: 115, radius: 13.0, hp: 160 },
      { type: 2, element: 2, angleDeg: -65, radius: 13.0, hp: 160 },
      { type: 0, element: 0, angleDeg: 180, radius: 12.0, hp: 145 },
    ],
  },
  {
    id: 6,
    title: 'TRIAL VI · ARCHON OF LIGHT',
    subtitle: 'Final Cognitive Sovereign Encounter',
    cognitiveFocus: 'FULL SYNAPTIC MASTERY',
    rulePrompt: 'Solve the Sanctum Cipher to shatter the Archon Aegis, then strike its rotating elemental core!',
    atmosphere: 1,
    inversionActive: false,
    puzzleKind: 'prime_sigil',
    puzzleLength: 2,
    enemyWaves: [
      { type: 3, element: 0, angleDeg: 0, radius: 1.5, hp: 920 },
      { type: 0, element: 1, angleDeg: 120, radius: 11.5, hp: 130 },
      { type: 0, element: 2, angleDeg: -120, radius: 11.5, hp: 130 },
    ],
  },
];

export function generateGauntletTrial(waveNum: number): TrialDefinition {
  const puzzles: PuzzleKind[] = ['memory_sequence', 'prime_sigil', 'target_sum', 'ascending_math', 'reverse_memory'];
  const pKind = puzzles[(waveNum - 1) % puzzles.length];
  const inversion = waveNum >= 3 && waveNum % 2 === 1;
  const atmo = ((waveNum - 1) % 3) as AtmospherePreset;
  const count = Math.min(7, 3 + Math.floor(waveNum * 0.8));
  const hasBoss = waveNum % 4 === 0;

  const enemyWaves: TrialDefinition['enemyWaves'] = [];
  if (hasBoss) {
    enemyWaves.push({
      type: 3,
      element: (waveNum % 4) as ElementType,
      angleDeg: 0,
      radius: 2.0,
      hp: 750 + waveNum * 90,
    });
  }
  for (let i = 0; i < count; i++) {
    const eType = (i % 3) as 0 | 1 | 2;
    enemyWaves.push({
      type: eType,
      element: ((i + waveNum) % 4) as ElementType,
      angleDeg: (i * 360) / count + waveNum * 19,
      radius: 9.5 + (i % 3) * 2.1,
      hp: 115 + waveNum * 18 + (eType === 1 ? 45 : 0),
    });
  }

  return {
    id: waveNum,
    title: `GAUNTLET WAVE ${waveNum}`,
    subtitle: inversion ? 'Polarity Inversion Protocol' : 'Escalating Synaptic Trial',
    cognitiveFocus: inversion ? 'INVERSION + LOGIC' : 'ADAPTIVE COGNITION',
    rulePrompt: inversion
      ? 'INVERSION ACTIVE! Strike with OPPOSITE weapon element (1↔2, 3↔4) & crack the Cipher!'
      : 'Match weapon elements for 2.4× Resonant Crits · Ricochet off Mirror Prisms · Solve the Cipher!',
    atmosphere: atmo,
    inversionActive: inversion,
    puzzleKind: pKind,
    puzzleLength: Math.min(4, 3 + Math.floor(waveNum / 4)),
    enemyWaves,
  };
}
