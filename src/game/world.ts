import { Vec3, v3, add, sub, dot, scale, normalize, clamp, reflect } from '../math/vec3';

/**
 * Exact architectural geometry constants shared 1:1 with the WebGL2 Ray-Tracing Shader.
 * Keeping CPU physics, collision, ricochet raycasts, and GPU ray tracing synchronized
 * guarantees that bullets bounce off the exact mirror edges you see and characters stand
 * cleanly on marble steps and causeways.
 */
export const SANCTUM = {
  ARENA_RADIUS: 23.8,
  WALL_INNER_R: 24.4,
  DAIS_OUTER_R: 7.2,
  DAIS_OUTER_H: 0.36,
  DAIS_INNER_R: 5.5,
  DAIS_INNER_H: 0.72,
  POOL_INNER_R: 7.2,
  POOL_OUTER_R: 12.2,
  POOL_FLOOR_Y: -0.52,
  WATER_Y: -0.05,
  BRIDGE_HALF_W: 1.65,
  BRIDGE_TOP_Y: 0.14,
  COLUMN_RING_R: 13.8,
  COLUMN_RADIUS: 0.92,
  COLUMN_HEIGHT: 11.6,
  COLUMN_COUNT: 8,
  ALTAR_START_R: 17.5,
  ALTAR_END_R: 23.6,
  ALTAR_HALF_W: 3.1,
  ALTAR_TOP_Y: 1.48,
  STAIR_START_R: 15.1,
  ROOF_Y: 11.6,
  OCULUS_R: 11.2,
} as const;

export interface ColumnDef {
  x: number;
  z: number;
  radius: number;
  height: number;
}

export interface MirrorPrismDef {
  id: number;
  pos: Vec3;
  yaw: number;
  normal: Vec3;
  right: Vec3;
  halfWidth: number;
  halfHeight: number;
  halfThick: number;
}

export interface PrismWallState {
  active: boolean;
  pos: Vec3;
  yaw: number;
  normal: Vec3;
  right: Vec3;
  halfWidth: number;
  halfHeight: number;
  halfThick: number;
  remainingTime: number;
  maxTime: number;
}

export const COLUMNS: ColumnDef[] = Array.from({ length: SANCTUM.COLUMN_COUNT }, (_, i) => {
  const angle = ((i + 0.5) * Math.PI * 2) / SANCTUM.COLUMN_COUNT;
  return {
    x: Math.cos(angle) * SANCTUM.COLUMN_RING_R,
    z: Math.sin(angle) * SANCTUM.COLUMN_RING_R,
    radius: SANCTUM.COLUMN_RADIUS,
    height: SANCTUM.COLUMN_HEIGHT,
  };
});

/**
 * 4 floating Mirror Prisms hovering diagonally above the reflecting mirror pool.
 * Angled cleanly inward so players can bounce Helios Lance solar rays around shields
 * or bank shots across the Sanctum.
 */
export const MIRROR_PRISMS: MirrorPrismDef[] = [0, 1, 2, 3].map((i) => {
  const angle = ((i + 0.5) * Math.PI) / 2; // 45, 135, 225, 315 deg
  const radius = 10.6;
  const x = Math.cos(angle) * radius;
  const z = Math.sin(angle) * radius;
  // Face inward toward the center dais with a crisp slight cant for dramatic trick-shot angles
  const inward = normalize({ x: -x, y: 0, z: -z });
  const yaw = Math.atan2(inward.x, inward.z);
  const right = normalize({ x: inward.z, y: 0, z: -inward.x });
  return {
    id: i,
    pos: { x, y: 2.55, z },
    yaw,
    normal: inward,
    right,
    halfWidth: 1.05,
    halfHeight: 1.45,
    halfThick: 0.14,
  };
});

export interface WorldHit {
  hit: boolean;
  t: number;
  pos: Vec3;
  normal: Vec3;
  kind: 'floor' | 'column' | 'wall' | 'mirror' | 'prism_wall' | 'roof';
  mirrorId?: number;
}

/**
 * Exact floor elevation at world (x, z) including central dais tiers,
 * sunken reflecting mirror pool, 4 marble bridges, and 4 raised altar staircases.
 */
export function getFloorHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);

  // Central tiered marble dais
  if (r <= SANCTUM.DAIS_INNER_R) {
    return SANCTUM.DAIS_INNER_H;
  }
  if (r <= SANCTUM.DAIS_OUTER_R) {
    return SANCTUM.DAIS_OUTER_H;
  }

  // Reflecting pool vs 4 cardinal marble causeways
  if (r > SANCTUM.POOL_INNER_R && r < SANCTUM.POOL_OUTER_R) {
    const onXBridge = Math.abs(z) <= SANCTUM.BRIDGE_HALF_W;
    const onZBridge = Math.abs(x) <= SANCTUM.BRIDGE_HALF_W;
    if (onXBridge || onZBridge) {
      return SANCTUM.BRIDGE_TOP_Y;
    }
    return SANCTUM.POOL_FLOOR_Y;
  }

  // 4 Raised Cardinal Elemental Altar Terraces + Approach Stairs
  const ax = Math.abs(x);
  const az = Math.abs(z);

  // Check ±X altars
  if (az <= SANCTUM.ALTAR_HALF_W && ax >= SANCTUM.STAIR_START_R && ax <= SANCTUM.ALTAR_END_R) {
    if (ax >= SANCTUM.ALTAR_START_R) return SANCTUM.ALTAR_TOP_Y;
    const t = clamp((ax - SANCTUM.STAIR_START_R) / (SANCTUM.ALTAR_START_R - SANCTUM.STAIR_START_R), 0, 1);
    return t * SANCTUM.ALTAR_TOP_Y;
  }

  // Check ±Z altars
  if (ax <= SANCTUM.ALTAR_HALF_W && az >= SANCTUM.STAIR_START_R && az <= SANCTUM.ALTAR_END_R) {
    if (az >= SANCTUM.ALTAR_START_R) return SANCTUM.ALTAR_TOP_Y;
    const t = clamp((az - SANCTUM.STAIR_START_R) / (SANCTUM.ALTAR_START_R - SANCTUM.STAIR_START_R), 0, 1);
    return t * SANCTUM.ALTAR_TOP_Y;
  }

  return 0.0;
}

export function isPointInWater(x: number, z: number, feetY: number): boolean {
  const r = Math.hypot(x, z);
  if (r <= SANCTUM.POOL_INNER_R || r >= SANCTUM.POOL_OUTER_R) return false;
  if (Math.abs(x) <= SANCTUM.BRIDGE_HALF_W || Math.abs(z) <= SANCTUM.BRIDGE_HALF_W) return false;
  return feetY < SANCTUM.WATER_Y + 0.1;
}

/**
 * Resolves horizontal capsule collision against arena boundary, columns,
 * mirror prisms (if low), and optional player-deployed Cryo Prism Wall.
 */
export function resolveHorizontalCollision(
  pos: Vec3,
  radius: number,
  prismWall?: PrismWallState
): Vec3 {
  let x = pos.x;
  let z = pos.z;

  // Keep inside outer cloister perimeter
  const maxR = SANCTUM.ARENA_RADIUS - radius;
  const distCenter = Math.hypot(x, z);
  if (distCenter > maxR) {
    const k = maxR / distCenter;
    x *= k;
    z *= k;
  }

  // Push out of the 8 fluted marble columns
  for (const col of COLUMNS) {
    const dx = x - col.x;
    const dz = z - col.z;
    const d = Math.hypot(dx, dz);
    const minD = col.radius + radius;
    if (d < minD && d > 1e-5) {
      const push = (minD - d) / d;
      x += dx * push;
      z += dz * push;
    }
  }

  // Avoid stepping up sheer side walls of raised altars when below their height
  const altarWallMargin = radius;
  const checkAltarSide = (along: number, across: number): [number, number] => {
    if (
      along > SANCTUM.ALTAR_START_R - altarWallMargin &&
      along < SANCTUM.ALTAR_END_R &&
      Math.abs(across) < SANCTUM.ALTAR_HALF_W + altarWallMargin &&
      pos.y < SANCTUM.ALTAR_TOP_Y - 0.55
    ) {
      // Only block if entering from the side rather than walking up the stairs
      if (Math.abs(across) > SANCTUM.ALTAR_HALF_W - 0.35) {
        const sign = across >= 0 ? 1 : -1;
        return [along, sign * (SANCTUM.ALTAR_HALF_W + altarWallMargin)];
      }
    }
    return [along, across];
  };

  if (Math.abs(x) > Math.abs(z)) {
    const sx = x >= 0 ? 1 : -1;
    const [na, nc] = checkAltarSide(Math.abs(x), z);
    x = sx * na;
    z = nc;
  } else {
    const sz = z >= 0 ? 1 : -1;
    const [na, nc] = checkAltarSide(Math.abs(z), x);
    z = sz * na;
    x = nc;
  }

  // Optional collision with active Borealis Prism Wall
  if (prismWall && prismWall.active && pos.y < prismWall.pos.y + prismWall.halfHeight) {
    const rel = { x: x - prismWall.pos.x, y: 0, z: z - prismWall.pos.z };
    const alongN = dot(rel, prismWall.normal);
    const alongR = dot(rel, prismWall.right);
    const limitN = prismWall.halfThick + radius;
    const limitR = prismWall.halfWidth + radius * 0.5;
    if (Math.abs(alongN) < limitN && Math.abs(alongR) < limitR) {
      const sign = alongN >= 0 ? 1 : -1;
      const push = limitN - Math.abs(alongN);
      x += prismWall.normal.x * sign * push;
      z += prismWall.normal.z * sign * push;
    }
  }

  return { x, y: pos.y, z };
}

/**
 * Ray intersection against an oriented vertical slab (Mirror Prism or Cryo Prism Wall).
 */
function intersectOrientedSlab(
  ro: Vec3,
  rd: Vec3,
  center: Vec3,
  normal: Vec3,
  right: Vec3,
  halfW: number,
  halfH: number,
  halfT: number
): { t: number; normal: Vec3 } | null {
  const up = { x: 0, y: 1, z: 0 };
  const rel = sub(ro, center);

  const ox = dot(rel, right);
  const oy = dot(rel, up);
  const oz = dot(rel, normal);

  const dx = dot(rd, right);
  const dy = dot(rd, up);
  const dz = dot(rd, normal);

  const invX = Math.abs(dx) > 1e-7 ? 1 / dx : 1e9;
  const invY = Math.abs(dy) > 1e-7 ? 1 / dy : 1e9;
  const invZ = Math.abs(dz) > 1e-7 ? 1 / dz : 1e9;

  const t1x = (-halfW - ox) * invX;
  const t2x = (halfW - ox) * invX;
  const t1y = (-halfH - oy) * invY;
  const t2y = (halfH - oy) * invY;
  const t1z = (-halfT - oz) * invZ;
  const t2z = (halfT - oz) * invZ;

  const tminX = Math.min(t1x, t2x);
  const tmaxX = Math.max(t1x, t2x);
  const tminY = Math.min(t1y, t2y);
  const tmaxY = Math.max(t1y, t2y);
  const tminZ = Math.min(t1z, t2z);
  const tmaxZ = Math.max(t1z, t2z);

  const tEnter = Math.max(tminX, tminY, tminZ);
  const tExit = Math.min(tmaxX, tmaxY, tmaxZ);

  if (tExit < 0 || tEnter > tExit) return null;
  const t = tEnter > 0.001 ? tEnter : tExit;
  if (t <= 0.001) return null;

  let hitNormal: Vec3;
  if (tEnter === tminZ) {
    hitNormal = dz > 0 ? scale(normal, -1) : normal;
  } else if (tEnter === tminX) {
    hitNormal = dx > 0 ? scale(right, -1) : right;
  } else {
    hitNormal = dy > 0 ? { x: 0, y: -1, z: 0 } : { x: 0, y: 1, z: 0 };
  }
  return { t, normal: hitNormal };
}

/**
 * Exact CPU raycast against Sanctum world architecture, Mirror Prisms, and active Prism Wall.
 * Used for:
 * - Third-person spring-arm camera obstacle pullback
 * - Weapon hitscan / Helios Lance laser ricochet physics
 * - Real-time ricochet preview sightline in ADS
 * - Enemy line-of-sight checks
 */
export function raycastWorld(
  ro: Vec3,
  rd: Vec3,
  maxDist = 80,
  prismWall?: PrismWallState,
  includeMirrors = true
): WorldHit {
  let bestT = maxDist;
  let bestNormal = v3(0, 1, 0);
  let bestKind: WorldHit['kind'] = 'floor';
  let bestMirrorId: number | undefined;
  let found = false;

  // 1. Horizontal plane intersection (approximate ground + dais/altar height check)
  if (rd.y < -1e-5) {
    // Check highest possible dais/altar elevation steps first via fast coarse march
    const tGround = (0 - ro.y) / rd.y;
    if (tGround > 0.01 && tGround < bestT) {
      const gx = ro.x + rd.x * tGround;
      const gz = ro.z + rd.z * tGround;
      if (Math.hypot(gx, gz) <= SANCTUM.WALL_INNER_R + 0.5) {
        bestT = tGround;
        bestNormal = v3(0, 1, 0);
        bestKind = 'floor';
        found = true;
      }
    }
    // Check central dais top planes
    for (const [rLim, hVal] of [
      [SANCTUM.DAIS_INNER_R, SANCTUM.DAIS_INNER_H],
      [SANCTUM.DAIS_OUTER_R, SANCTUM.DAIS_OUTER_H],
    ] as const) {
      const td = (hVal - ro.y) / rd.y;
      if (td > 0.01 && td < bestT) {
        const px = ro.x + rd.x * td;
        const pz = ro.z + rd.z * td;
        if (Math.hypot(px, pz) <= rLim) {
          bestT = td;
          bestNormal = v3(0, 1, 0);
          bestKind = 'floor';
          found = true;
        }
      }
    }
  }

  // 2. Outer cloister circular wall (cylinder R = WALL_INNER_R)
  const a = rd.x * rd.x + rd.z * rd.z;
  if (a > 1e-7) {
    const b = 2 * (ro.x * rd.x + ro.z * rd.z);
    const c = ro.x * ro.x + ro.z * ro.z - SANCTUM.WALL_INNER_R * SANCTUM.WALL_INNER_R;
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sq = Math.sqrt(disc);
      const tWall = (-b + sq) / (2 * a);
      if (tWall > 0.01 && tWall < bestT) {
        const py = ro.y + rd.y * tWall;
        if (py >= -0.6 && py <= SANCTUM.ROOF_Y + 2.0) {
          const px = ro.x + rd.x * tWall;
          const pz = ro.z + rd.z * tWall;
          bestT = tWall;
          bestNormal = normalize({ x: -px, y: 0, z: -pz });
          bestKind = 'wall';
          found = true;
        }
      }
    }
  }

  // 3. Roof ring outside the Pantheon oculus
  if (rd.y > 1e-5) {
    const tRoof = (SANCTUM.ROOF_Y - ro.y) / rd.y;
    if (tRoof > 0.01 && tRoof < bestT) {
      const px = ro.x + rd.x * tRoof;
      const pz = ro.z + rd.z * tRoof;
      const pr = Math.hypot(px, pz);
      if (pr >= SANCTUM.OCULUS_R && pr <= SANCTUM.WALL_INNER_R + 1.0) {
        bestT = tRoof;
        bestNormal = v3(0, -1, 0);
        bestKind = 'roof';
        found = true;
      }
    }
  }

  // 4. Eight fluted marble columns
  for (const col of COLUMNS) {
    const ocx = ro.x - col.x;
    const ocz = ro.z - col.z;
    const ca = rd.x * rd.x + rd.z * rd.z;
    if (ca < 1e-7) continue;
    const cb = 2 * (ocx * rd.x + ocz * rd.z);
    const cc = ocx * ocx + ocz * ocz - col.radius * col.radius;
    const disc = cb * cb - 4 * ca * cc;
    if (disc < 0) continue;
    const tCol = (-cb - Math.sqrt(disc)) / (2 * ca);
    if (tCol > 0.01 && tCol < bestT) {
      const py = ro.y + rd.y * tCol;
      if (py >= 0 && py <= col.height) {
        const px = ro.x + rd.x * tCol;
        const pz = ro.z + rd.z * tCol;
        bestT = tCol;
        bestNormal = normalize({ x: px - col.x, y: 0, z: pz - col.z });
        bestKind = 'column';
        found = true;
      }
    }
  }

  // 5. Four Floating Mirror Prisms (ricochet surfaces!)
  if (includeMirrors) {
    for (const mp of MIRROR_PRISMS) {
      const res = intersectOrientedSlab(
        ro,
        rd,
        mp.pos,
        mp.normal,
        mp.right,
        mp.halfWidth,
        mp.halfHeight,
        mp.halfThick
      );
      if (res && res.t < bestT) {
        bestT = res.t;
        bestNormal = res.normal;
        bestKind = 'mirror';
        bestMirrorId = mp.id;
        found = true;
      }
    }
  }

  // 6. Player-deployed Borealis Cryo Prism Wall
  if (prismWall && prismWall.active) {
    const res = intersectOrientedSlab(
      ro,
      rd,
      prismWall.pos,
      prismWall.normal,
      prismWall.right,
      prismWall.halfWidth,
      prismWall.halfHeight,
      prismWall.halfThick
    );
    if (res && res.t < bestT) {
      bestT = res.t;
      bestNormal = res.normal;
      bestKind = 'prism_wall';
      bestMirrorId = 99;
      found = true;
    }
  }

  return {
    hit: found,
    t: bestT,
    pos: add(ro, scale(rd, bestT)),
    normal: bestNormal,
    kind: bestKind,
    mirrorId: bestMirrorId,
  };
}

/**
 * Computes a multi-bounce ricochet laser path off Mirror Prisms / Cryo Prism Walls.
 */
export function traceRicochetPath(
  origin: Vec3,
  dir: Vec3,
  maxBounces: number,
  prismWall?: PrismWallState
): { points: Vec3[]; bounced: boolean; hitMirrorId?: number; hitMirrorIds: number[] } {
  const points: Vec3[] = [origin];
  const hitMirrorIds: number[] = [];
  let ro = origin;
  let rd = normalize(dir);
  let bounced = false;
  let hitMirrorId: number | undefined;

  for (let b = 0; b <= maxBounces; b++) {
    const hit = raycastWorld(ro, rd, 65, prismWall, true);
    points.push(hit.pos);
    if (hit.hit && (hit.kind === 'mirror' || hit.kind === 'prism_wall') && b < maxBounces) {
      bounced = true;
      if (hitMirrorId === undefined) hitMirrorId = hit.mirrorId;
      if (hit.mirrorId !== undefined) hitMirrorIds.push(hit.mirrorId);
      rd = normalize(reflect(rd, hit.normal));
      ro = add(hit.pos, scale(hit.normal, 0.04));
    } else {
      break;
    }
  }

  return { points, bounced, hitMirrorId, hitMirrorIds };
}
