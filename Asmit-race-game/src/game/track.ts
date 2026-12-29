import { desertNoise } from './perlin';
import type {
  BoostPad,
  JumpRamp,
  NitroCanister,
  TrackArch,
  TrackData,
  TrackHazard,
  TrackSample,
  Vec3,
} from './types';

export const TRACK_HALF_WIDTH = 9.5; // 19m wide rally track
export const BARRIER_HALF_WIDTH = 16.5; // natural forest embankment shoulder deflection

export interface CabinPlacement {
  x: number;
  z: number;
  yaw: number;
  scale: number;
  variant: 'cabin' | 'lodge';
  side: number;
  distFromRoad: number;
  nearestY: number;
}

export interface LakePlacement {
  x: number;
  z: number;
  rx: number;
  rz: number;
  y: number;
}

export interface RiverNode {
  x: number;
  y: number;
  z: number;
  width: number;
}

export interface CastlePlacement {
  x: number;
  z: number;
  yaw: number;
  scale: number;
  keepRadius: number;
}

export interface WaterfallPlacement {
  x: number;
  y: number; // base plunge pool level
  z: number;
  yaw: number; // facing outward along cascade direction
  width: number;
  height: number;
}

export interface BridgeSpec {
  x: number;
  y: number; // road deck elevation
  z: number;
  yaw: number;
  length: number;
  width: number;
}

/** Monumental medieval castle rising beside the opening straight & river bridge crossing. */
export const CASTLE_PLACEMENT: CastlePlacement = {
  x: 60,
  z: -146,
  yaw: -1.32, // faces proud portcullis gatehouse diagonally toward the bridge road
  scale: 1.0,
  keepRadius: 34,
};

/** Towering cliffside waterfall feeding the rushing river straight under the stone bridge. */
export const WATERFALL_PLACEMENT: WaterfallPlacement = {
  x: -66,
  y: -1.45,
  z: -142,
  yaw: Math.PI * 0.49, // faces east (+X) across the river gorge toward the bridge
  width: 24,
  height: 30,
};

/** Curved alpine river centerline running from the waterfall plunge pool under the bridge into the east lagoon. */
export const WORLD_RIVER_POINTS: ReadonlyArray<RiverNode> = [
  { x: -64, y: -1.4, z: -142, width: 22 },
  { x: -42, y: -1.42, z: -141, width: 26 },
  { x: -20, y: -1.44, z: -140, width: 23 },
  { x: 0, y: -1.45, z: -140, width: 22 }, // Directly beneath the arched stone bridge!
  { x: 24, y: -1.48, z: -144, width: 25 },
  { x: 52, y: -1.5, z: -178, width: 26 }, // Sweeps gracefully around the Castle's northern moat cliff
  { x: 96, y: -1.52, z: -206, width: 30 },
  { x: 158, y: -1.55, z: -214, width: 36 },
  { x: 228, y: -1.58, z: -195, width: 42 },
  { x: 288, y: -1.6, z: -156, width: 44 },
];

/** Compute closest distance, water level, and carved bed elevation to the flowing alpine river. */
export function queryRiverAt(wx: number, wz: number): { dist: number; halfW: number; waterY: number; factor: number } {
  let bestDist = Infinity;
  let bestHalfW = 12;
  let bestWaterY = -1.45;
  for (let i = 0; i < WORLD_RIVER_POINTS.length - 1; i++) {
    const a = WORLD_RIVER_POINTS[i];
    const b = WORLD_RIVER_POINTS[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const abLenSq = abx * abx + abz * abz || 1;
    const t = Math.max(0, Math.min(1, ((wx - a.x) * abx + (wz - a.z) * abz) / abLenSq));
    const px = a.x + abx * t;
    const pz = a.z + abz * t;
    const d = Math.hypot(wx - px, wz - pz);
    if (d < bestDist) {
      bestDist = d;
      bestHalfW = (a.width + (b.width - a.width) * t) * 0.5;
      bestWaterY = a.y + (b.y - a.y) * t;
    }
  }
  const margin = bestHalfW + 10;
  const factor = bestDist < margin ? Math.max(0, 1 - bestDist / margin) : 0;
  return { dist: bestDist, halfW: bestHalfW, waterY: bestWaterY, factor };
}

/** Elevated road bridge footprint over the river gorge (`z ~ -140`). */
export const BRIDGE_ZONE = {
  x: 0,
  z: -140,
  halfLength: 26,
  halfWidth: TRACK_HALF_WIDTH + 2.8,
  deckY: 4.9,
};

export function isOnBridge(wx: number, wz: number): boolean {
  return Math.abs(wx - BRIDGE_ZONE.x) < BRIDGE_ZONE.halfWidth && Math.abs(wz - BRIDGE_ZONE.z) < BRIDGE_ZONE.halfLength;
}

/**
 * Scenic woodland lakes & ponds scattered across the expanded alpine castle & waterfall circuit.
 */
export const WORLD_LAKES: ReadonlyArray<LakePlacement> = [
  // Broad castle lagoon receiving the rushing waterfall river
  { x: 315, z: -135, rx: 74, rz: 52, y: -1.6 },
  // Northern highland tarn nestled beneath the ridge switchbacks
  { x: 375, z: -480, rx: 62, rz: 44, y: 1.5 },
  // Eastern forested mirror lake inside the sweeping canyon S-curves
  { x: 485, z: 245, rx: 56, rz: 40, y: -1.4 },
  // Southern mossy valley basin lake beside the fast downhill run
  { x: 155, z: 335, rx: 64, rz: 42, y: -1.9 },
];

/**
 * Redesigned & expanded Alpine Castle & Waterfall Gorge circuit (~3,450m closed loop).
 * Starts straight down -Z onto an elevated multi-arch stone bridge spanning a rushing
 * river fed by a roaring left-cliff waterfall, flanked right by a monumental hillside castle.
 */
const CONTROL_POINTS: Vec3[] = [
  { x: 0, y: 0.0, z: 0 },
  { x: 0, y: 0.8, z: -72 },
  { x: 0, y: 4.9, z: -140 }, // Elevated arched stone bridge spanning the waterfall river!
  { x: 0, y: 2.2, z: -214 },
  { x: 18, y: 4.5, z: -315 },
  { x: 82, y: 8.2, z: -435 },
  { x: 205, y: 9.8, z: -550 },
  { x: 365, y: 6.4, z: -615 },
  { x: 525, y: 2.2, z: -580 },
  { x: 648, y: -0.4, z: -468 },
  { x: 705, y: 3.0, z: -320 },
  { x: 642, y: 7.4, z: -165 },
  { x: 535, y: 10.2, z: -32 },
  { x: 486, y: 8.0, z: 108 },
  { x: 595, y: 4.5, z: 235 },
  { x: 618, y: 0.8, z: 385 },
  { x: 515, y: -1.8, z: 505 },
  { x: 355, y: -2.6, z: 545 },
  { x: 192, y: -2.0, z: 492 },
  { x: 68, y: -0.8, z: 405 },
  { x: -38, y: 0.6, z: 295 },
  { x: -62, y: 1.0, z: 175 },
  { x: -24, y: 0.3, z: 82 },
  { x: -2, y: 0.0, z: 36 },
];

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function evalClosedSpline(points: Vec3[], u: number): Vec3 {
  const n = points.length;
  const wrapped = ((u % 1) + 1) % 1;
  const scaled = wrapped * n;
  const i = Math.floor(scaled) % n;
  const t = scaled - Math.floor(scaled);

  const p0 = points[(i - 1 + n) % n];
  const p1 = points[i];
  const p2 = points[(i + 1) % n];
  const p3 = points[(i + 2) % n];

  return {
    x: catmullRom(p0.x, p1.x, p2.x, p3.x, t),
    y: catmullRom(p0.y, p1.y, p2.y, p3.y, t),
    z: catmullRom(p0.z, p1.z, p2.z, p3.z, t),
  };
}

export function wrapS(s: number, length: number): number {
  const m = s % length;
  return m < 0 ? m + length : m;
}

export function signedArcDelta(fromS: number, toS: number, length: number): number {
  let d = (toS - fromS) % length;
  if (d > length * 0.5) d -= length;
  if (d < -length * 0.5) d += length;
  return d;
}

/** Compute the 3D surface elevation at a lateral offset on the banked spline road. */
export function roadSurfaceHeightAt(sample: TrackSample, lateral: number): number {
  const clamped = Math.max(-TRACK_HALF_WIDTH, Math.min(TRACK_HALF_WIDTH, lateral));
  const crown = Math.max(0, 1 - (clamped / TRACK_HALF_WIDTH) * (clamped / TRACK_HALF_WIDTH)) * 0.08;
  return sample.y + clamped * Math.sin(sample.bank) + crown;
}

export function sampleTrackAtS(track: TrackData, s: number): TrackSample {
  const wrapped = wrapS(s, track.length);
  const samples = track.samples;
  const count = samples.length;

  let lo = 0;
  let hi = count - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].s <= wrapped) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }

  const a = samples[lo];
  const b = samples[(lo + 1) % count];
  const segLen = lo === count - 1 ? track.length - a.s : b.s - a.s;
  const t = segLen > 1e-5 ? Math.max(0, Math.min(1, (wrapped - a.s) / segLen)) : 0;

  const tx = a.tx + (b.tx - a.tx) * t;
  const ty = a.ty + (b.ty - a.ty) * t;
  const tz = a.tz + (b.tz - a.tz) * t;
  const tLen = Math.hypot(tx, ty, tz) || 1;
  const ntx = tx / tLen;
  const nty = ty / tLen;
  const ntz = tz / tLen;

  const horizLen = Math.hypot(ntx, ntz) || 1;
  const rx = -ntz / horizLen;
  const rz = ntx / horizLen;

  const bank = a.bank + (b.bank - a.bank) * t;
  const sinB = Math.sin(bank);
  const cosB = Math.cos(bank);

  return {
    s: wrapped,
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
    tx: ntx,
    ty: nty,
    tz: ntz,
    rx,
    rz,
    curvature: a.curvature + (b.curvature - a.curvature) * t,
    bank,
    nx: -rx * sinB,
    ny: cosB,
    nz: -rz * sinB,
    yaw: Math.atan2(ntx, ntz),
  };
}

export interface TrackProjection {
  sampleIndex: number;
  s: number;
  lateral: number; // +right, -left
  sample: TrackSample;
  distSq: number;
}

export function projectToTrack(
  track: TrackData,
  x: number,
  z: number,
  hintIndex?: number
): TrackProjection {
  const samples = track.samples;
  const n = samples.length;
  let bestIdx = 0;
  let bestDistSq = Infinity;

  if (hintIndex !== undefined && hintIndex >= 0 && hintIndex < n) {
    const window = 24;
    for (let offset = -window; offset <= window; offset++) {
      const idx = (hintIndex + offset + n) % n;
      const p = samples[idx];
      const dx = x - p.x;
      const dz = z - p.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = idx;
      }
    }
  }

  if (bestDistSq > 45 * 45) {
    for (let i = 0; i < n; i++) {
      const p = samples[i];
      const dx = x - p.x;
      const dz = z - p.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
  }

  const s0 = samples[bestIdx];
  const dx = x - s0.x;
  const dz = z - s0.z;
  const hLen = Math.hypot(s0.tx, s0.tz) || 1;
  const forwardProj = (dx * s0.tx + dz * s0.tz) / hLen;
  const lateral = dx * s0.rx + dz * s0.rz;
  const s = wrapS(s0.s + forwardProj, track.length);
  const refined = sampleTrackAtS(track, s);

  return {
    sampleIndex: bestIdx,
    s,
    lateral,
    sample: refined,
    distSq: bestDistSq,
  };
}

/** Smooth continuous valley terrain height sculpted with seeded Perlin fBm & mountain ridges. */
export function desertTerrainHeight(
  x: number,
  z: number,
  distFromTrack: number,
  nearestTrackY: number
): number {
  if (distFromTrack <= TRACK_HALF_WIDTH + 4.4) {
    return nearestTrackY - 0.16;
  }

  const warpX = desertNoise.fbm2D(x * 0.0065 + 11.3, z * 0.0065 - 4.7, 2) * 32;
  const warpZ = desertNoise.fbm2D(x * 0.0065 - 6.1, z * 0.0065 + 19.2, 2) * 32;

  const broadRolling =
    desertNoise.fbm2D((x + warpX) * 0.0085, (z + warpZ) * 0.0085, 4, 2.0, 0.5) * 16.5;
  const duneRidges =
    (desertNoise.ridged2D((x + warpX * 0.55) * 0.013, (z + warpZ * 0.55) * 0.013, 3) - 0.35) * 11.0;
  const fineDetail = desertNoise.noise2D(x * 0.05, z * 0.05) * 1.15;

  const shoulderBlend = Math.min(1, Math.max(0, (distFromTrack - (TRACK_HALF_WIDTH + 4.4)) / 26));
  const ridgeNoise = 0.72 + desertNoise.ridged2D(x * 0.008 + 3.2, z * 0.008 - 7.1, 2) * 0.72;
  const valleyWall =
    distFromTrack > BARRIER_HALF_WIDTH + 8
      ? Math.pow(Math.min(1, (distFromTrack - (BARRIER_HALF_WIDTH + 8)) / 58), 1.38) *
        19.0 *
        ridgeNoise
      : 0;

  return (
    nearestTrackY -
    0.16 +
    shoulderBlend * (broadRolling + duneRidges + fineDetail + 3.2) +
    valleyWall
  );
}

/**
 * Computes scenic grounded wooden cabin & ranger lodge positions along the expanded circuit.
 * Includes two picturesque cabins framed directly in the opening spawn/title vista.
 */
export function buildCabinPlacements(track: TrackData): CabinPlacement[] {
  const specs: Array<{ frac: number; side: number; dist: number; scale: number; variant: 'cabin' | 'lodge' }> = [
    // Foreground left cabin framing the approach before the waterfall gorge & stone bridge
    { frac: 0.019, side: -1, dist: 22.5, scale: 1.05, variant: 'cabin' },
    // Village cabins past the castle & bridge overlook
    { frac: 0.095, side: 1, dist: 25.0, scale: 1.15, variant: 'lodge' },
    { frac: 0.16, side: -1, dist: 25.0, scale: 1.0, variant: 'cabin' },
    { frac: 0.22, side: 1, dist: 26.0, scale: 1.18, variant: 'lodge' },
    // Highland ridge lookout cabins
    { frac: 0.30, side: -1, dist: 26.0, scale: 0.96, variant: 'cabin' },
    { frac: 0.39, side: 1, dist: 28.0, scale: 1.2, variant: 'lodge' },
    // Eastern meadow hamlet
    { frac: 0.50, side: -1, dist: 24.0, scale: 1.02, variant: 'cabin' },
    { frac: 0.58, side: 1, dist: 26.5, scale: 1.12, variant: 'cabin' },
    // Southern timber valley lodges
    { frac: 0.69, side: -1, dist: 27.5, scale: 1.18, variant: 'lodge' },
    { frac: 0.78, side: 1, dist: 25.0, scale: 0.98, variant: 'cabin' },
    { frac: 0.87, side: -1, dist: 26.0, scale: 1.08, variant: 'cabin' },
    { frac: 0.95, side: 1, dist: 24.0, scale: 1.02, variant: 'cabin' },
  ];

  return specs.map((sp) => {
    const sample = sampleTrackAtS(track, sp.frac * track.length);
    const x = sample.x + sample.rx * sp.side * sp.dist;
    const z = sample.z + sample.rz * sp.side * sp.dist;
    // Face warm glowing front porch toward the rally road
    const yaw = Math.atan2(sample.x - x, sample.z - z);
    return {
      x,
      z,
      yaw,
      scale: sp.scale,
      variant: sp.variant,
      side: sp.side,
      distFromRoad: sp.dist,
      nearestY: sample.y,
    };
  });
}

export function buildDesertTrack(): TrackData {
  // 1. High-resolution raw spline table for accurate arc-length parameterization
  const denseCount = 2400;
  const densePts: Vec3[] = [];
  const denseArc: number[] = [0];
  let totalLength = 0;

  for (let i = 0; i < denseCount; i++) {
    densePts.push(evalClosedSpline(CONTROL_POINTS, i / denseCount));
    if (i > 0) {
      const a = densePts[i - 1];
      const b = densePts[i];
      totalLength += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      denseArc.push(totalLength);
    }
  }
  totalLength += Math.hypot(
    densePts[0].x - densePts[denseCount - 1].x,
    densePts[0].y - densePts[denseCount - 1].y,
    densePts[0].z - densePts[denseCount - 1].z
  );

  // 2. Resample uniformly by true arc length across the expanded ~3.4km castle & river loop
  const sampleCount = 720;
  const raw: Vec3[] = [];
  const sValues: number[] = [];
  let cursor = 0;

  for (let i = 0; i < sampleCount; i++) {
    const targetS = (i / sampleCount) * totalLength;
    while (cursor < denseCount - 1 && denseArc[cursor + 1] < targetS) {
      cursor++;
    }
    const sA = denseArc[cursor];
    const sB = cursor === denseCount - 1 ? totalLength : denseArc[cursor + 1];
    const t = sB > sA ? (targetS - sA) / (sB - sA) : 0;
    const pA = densePts[cursor];
    const pB = densePts[(cursor + 1) % denseCount];
    raw.push({
      x: pA.x + (pB.x - pA.x) * t,
      y: pA.y + (pB.y - pA.y) * t,
      z: pA.z + (pB.z - pA.z) * t,
    });
    sValues.push(targetS);
  }

  // 3. Tangents & raw signed curvature
  const rawCurvatures: number[] = [];
  const ds = Math.max(0.5, totalLength / sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    const prev = raw[(i - 1 + sampleCount) % sampleCount];
    const curr = raw[i];
    const next = raw[(i + 1) % sampleCount];
    const yawPrev = Math.atan2(curr.x - prev.x, curr.z - prev.z);
    const yawNext = Math.atan2(next.x - curr.x, next.z - curr.z);
    let dYaw = yawNext - yawPrev;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    rawCurvatures.push(dYaw / ds);
  }

  // 4. Smooth curvature for silky inward banking (superelevation)
  const samples: TrackSample[] = [];
  const smoothWin = 8;
  const maxBankRad = 0.16;

  for (let i = 0; i < sampleCount; i++) {
    const prev = raw[(i - 1 + sampleCount) % sampleCount];
    const curr = raw[i];
    const next = raw[(i + 1) % sampleCount];

    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    const tx = dx / len;
    const ty = dy / len;
    const tz = dz / len;
    const hLen = Math.hypot(tx, tz) || 1;
    const rx = -tz / hLen;
    const rz = tx / hLen;
    const yaw = Math.atan2(tx, tz);

    let curvSum = 0;
    for (let k = -smoothWin; k <= smoothWin; k++) {
      curvSum += rawCurvatures[(i + k + sampleCount) % sampleCount];
    }
    const smoothCurv = curvSum / (smoothWin * 2 + 1);

    const sDist = Math.min(sValues[i], totalLength - sValues[i]);
    const straightBlend = Math.min(1, Math.max(0, (sDist - 26) / 40));
    const bank = Math.max(-maxBankRad, Math.min(maxBankRad, smoothCurv * 12.5)) * straightBlend;
    const sinB = Math.sin(bank);
    const cosB = Math.cos(bank);

    samples.push({
      s: sValues[i],
      x: curr.x,
      y: curr.y,
      z: curr.z,
      tx,
      ty,
      tz,
      rx,
      rz,
      curvature: smoothCurv,
      bank,
      nx: -rx * sinB,
      ny: cosB,
      nz: -rz * sinB,
      yaw,
    });
  }

  const baseTrack: TrackData = {
    samples,
    length: totalLength,
    halfWidth: TRACK_HALF_WIDTH,
    barrierHalfWidth: BARRIER_HALF_WIDTH,
    boostPads: [],
    ramps: [],
    canisters: [],
    hazards: [],
    arches: [],
  };

  const place = (frac: number, lateral: number) => {
    const sample = sampleTrackAtS(baseTrack, frac * totalLength);
    return {
      sample,
      x: sample.x + sample.rx * lateral,
      y: sample.y,
      z: sample.z + sample.rz * lateral,
    };
  };

  // Boost pads proportioned across the expanded circuit
  const boostSpecs: Array<[number, number]> = [
    [0.06, -2.5],
    [0.14, 3.0],
    [0.23, -2.6],
    [0.32, 0.0],
    [0.42, 3.2],
    [0.52, -2.8],
    [0.61, 0.0],
    [0.71, 3.4],
    [0.80, -3.2],
    [0.89, 2.2],
    [0.95, 0.0],
  ];
  const boostPads: BoostPad[] = boostSpecs.map(([frac, lat], idx) => {
    const p = place(frac, lat);
    return {
      id: idx,
      s: p.sample.s,
      lateral: lat,
      length: 13,
      width: 4.2,
      x: p.x,
      y: p.y + 0.04,
      z: p.z,
      yaw: p.sample.yaw,
    };
  });

  // Jump ramps along long high-speed straights
  const rampSpecs: Array<[number, number, number]> = [
    [0.11, 0.0, 2.3],
    [0.28, -2.2, 2.7],
    [0.49, 1.8, 2.6],
    [0.68, -1.6, 2.5],
    [0.85, 1.2, 2.4],
  ];
  const ramps: JumpRamp[] = rampSpecs.map(([frac, lat, h], idx) => {
    const p = place(frac, lat);
    return {
      id: idx,
      s: p.sample.s,
      lateral: lat,
      length: 11.5,
      width: 5.4,
      height: h,
      x: p.x,
      y: p.y,
      z: p.z,
      yaw: p.sample.yaw,
    };
  });

  // Nitro canisters
  const canisterSpecs: Array<[number, number]> = [
    [0.08, 3.2],
    [0.18, -3.4],
    [0.25, 2.6],
    [0.34, -3.2],
    [0.43, 3.6],
    [0.54, -2.8],
    [0.63, 3.0],
    [0.72, -3.4],
    [0.81, 2.8],
    [0.88, -3.0],
    [0.93, 2.5],
  ];
  const canisters: NitroCanister[] = canisterSpecs.map(([frac, lat], idx) => {
    const p = place(frac, lat);
    return {
      id: idx,
      s: p.sample.s,
      lateral: lat,
      x: p.x,
      y: p.y + 1.05,
      z: p.z,
      respawnTimer: 0,
    };
  });

  // Trackside edge hazards
  const hazardSpecs: Array<[number, number, 'boulder' | 'barrel']> = [
    [0.09, 7.6, 'boulder'],
    [0.15, -7.8, 'barrel'],
    [0.21, 7.5, 'boulder'],
    [0.27, -7.4, 'boulder'],
    [0.35, 7.8, 'barrel'],
    [0.41, -7.6, 'boulder'],
    [0.47, 7.5, 'barrel'],
    [0.55, -7.5, 'boulder'],
    [0.60, 7.8, 'barrel'],
    [0.67, -7.6, 'boulder'],
    [0.73, 7.9, 'boulder'],
    [0.79, -7.7, 'barrel'],
    [0.86, 7.6, 'boulder'],
    [0.92, -7.5, 'barrel'],
  ];
  const hazards: TrackHazard[] = hazardSpecs.map(([frac, lat, kind], idx) => {
    const p = place(frac, lat);
    return {
      id: idx,
      s: p.sample.s,
      lateral: lat,
      radius: kind === 'boulder' ? 1.5 : 0.95,
      x: p.x,
      y: p.y,
      z: p.z,
      kind,
    };
  });

  // Iconic mossy granite natural arches spanning the expanded valley circuit
  // (placed past the opening bridge so the waterfall, stone bridge & castle vista remain wide open!)
  const archSpecs: Array<[number, number, number]> = [
    [0.14, 32, 16.0],
    [0.29, 32, 16.2],
    [0.45, 31, 15.8],
    [0.64, 33, 16.5],
    [0.83, 30, 15.4],
  ];
  const arches: TrackArch[] = archSpecs.map(([frac, span, height]) => {
    const p = place(frac, 0);
    return {
      s: p.sample.s,
      x: p.x,
      y: p.y,
      z: p.z,
      yaw: p.sample.yaw,
      span,
      height,
    };
  });

  baseTrack.boostPads = boostPads;
  baseTrack.ramps = ramps;
  baseTrack.canisters = canisters;
  baseTrack.hazards = hazards;
  baseTrack.arches = arches;

  return baseTrack;
}
