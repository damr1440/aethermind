export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface CameraBasis {
  pos: Vec3;
  forward: Vec3;
  right: Vec3;
  up: Vec3;
  fovY: number;
  aspect: number;
  tanHalfFov: number;
}

export function v3(x = 0, y = 0, z = 0): Vec3 {
  return { x, y, z };
}

export function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scale(a: Vec3, s: number): Vec3 {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

export function addScaled(a: Vec3, b: Vec3, s: number): Vec3 {
  return { x: a.x + b.x * s, y: a.y + b.y * s, z: a.z + b.z * s };
}

export function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function lenSq(a: Vec3): number {
  return a.x * a.x + a.y * a.y + a.z * a.z;
}

export function len(a: Vec3): number {
  return Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
}

export function dist(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function normalize(a: Vec3): Vec3 {
  const l = Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
  if (l < 1e-8) return { x: 0, y: 0, z: -1 };
  return { x: a.x / l, y: a.y / l, z: a.z / l };
}

export function reflect(incident: Vec3, normal: Vec3): Vec3 {
  const d = 2 * dot(incident, normal);
  return {
    x: incident.x - d * normal.x,
    y: incident.y - d * normal.y,
    z: incident.z - d * normal.z,
  };
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpV3(a: Vec3, b: Vec3, t: number): Vec3 {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  };
}

export function clamp(x: number, min: number, max: number): number {
  return x < min ? min : x > max ? max : x;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export function dampV3(current: Vec3, target: Vec3, lambda: number, dt: number): Vec3 {
  const f = 1 - Math.exp(-lambda * dt);
  return {
    x: current.x + (target.x - current.x) * f,
    y: current.y + (target.y - current.y) * f,
    z: current.z + (target.z - current.z) * f,
  };
}

export function buildCameraBasis(
  pos: Vec3,
  yaw: number,
  pitch: number,
  fovDeg: number,
  aspect: number
): CameraBasis {
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const sy = Math.sin(yaw);
  const cy = Math.cos(yaw);

  const forward = normalize({ x: sy * cp, y: sp, z: -cy * cp });
  const right = normalize(cross(forward, { x: 0, y: 1, z: 0 }));
  const up = cross(right, forward);
  const fovY = (fovDeg * Math.PI) / 180;
  const tanHalfFov = Math.tan(fovY * 0.5);

  return { pos, forward, right, up, fovY, aspect, tanHalfFov };
}

export function buildCameraLookAt(
  pos: Vec3,
  target: Vec3,
  fovDeg: number,
  aspect: number
): CameraBasis {
  const forward = normalize(sub(target, pos));
  const worldUp = Math.abs(forward.y) > 0.99 ? { x: 0, y: 0, z: 1 } : { x: 0, y: 1, z: 0 };
  const right = normalize(cross(forward, worldUp));
  const up = cross(right, forward);
  const fovY = (fovDeg * Math.PI) / 180;
  const tanHalfFov = Math.tan(fovY * 0.5);

  return { pos, forward, right, up, fovY, aspect, tanHalfFov };
}

export interface ScreenProjection {
  x: number;
  y: number;
  depth: number;
  visible: boolean;
  ndcX: number;
  ndcY: number;
}

export function projectToScreen(
  worldPos: Vec3,
  cam: CameraBasis,
  screenWidth: number,
  screenHeight: number
): ScreenProjection {
  const d = sub(worldPos, cam.pos);
  const z = dot(d, cam.forward);
  if (z <= 0.05) {
    return { x: -1000, y: -1000, depth: z, visible: false, ndcX: 0, ndcY: 0 };
  }
  const ndcX = dot(d, cam.right) / (z * cam.aspect * cam.tanHalfFov);
  const ndcY = dot(d, cam.up) / (z * cam.tanHalfFov);
  const x = (ndcX * 0.5 + 0.5) * screenWidth;
  const y = (0.5 - ndcY * 0.5) * screenHeight;
  const visible = ndcX >= -1.15 && ndcX <= 1.15 && ndcY >= -1.15 && ndcY <= 1.15;
  return { x, y, depth: z, visible, ndcX, ndcY };
}
