/**
 * Deterministic high-density instanced grass field generator.
 * Produces 400,000 individual grass blades packed into compact Float32Arrays
 * (zero Matrix4 overhead) carpeting the expanded spline valley meadows while
 * cleanly excluding the paved roadway and woodland lakes.
 */

import { CASTLE_PLACEMENT, desertTerrainHeight, isOnBridge, queryRiverAt } from './track';
import type { TrackData } from './types';

export const GRASS_BLADE_COUNT = 400_000;

export interface GrassBuffers {
  /** (x, y, z, scale) per blade */
  positions: Float32Array;
  /** (yawRad, lean, shade, hueShift) per blade */
  attributes: Float32Array;
  count: number;
}

export interface LakeZone {
  x: number;
  z: number;
  rx: number;
  rz: number;
  y: number;
}

export function generateInstancedGrass(
  track: TrackData,
  lakes: ReadonlyArray<LakeZone>,
  count = GRASS_BLADE_COUNT,
  seed = 202607
): GrassBuffers {
  const positions = new Float32Array(count * 4);
  const attributes = new Float32Array(count * 4);
  const samples = track.samples;
  const sampleCount = samples.length;
  const minLateral = track.halfWidth + 2.35;
  const maxLateral = 96;

  // Deterministic xorshift32 PRNG (super fast for 400k iterations)
  let s = seed >>> 0 || 1;
  const rand = (): number => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };

  let placed = 0;
  let attempts = 0;
  const maxAttempts = count * 3;
  const castleRadSq = (CASTLE_PLACEMENT.keepRadius + 4) * (CASTLE_PLACEMENT.keepRadius + 4);

  while (placed < count && attempts < maxAttempts) {
    attempts++;

    // Sample uniformly along the expanded track spline, biased toward lush embankments & meadows
    const u = rand();
    const sIdx = Math.floor(u * sampleCount) % sampleCount;
    const base = samples[sIdx];
    const side = rand() < 0.5 ? -1 : 1;

    // Dense natural grass ribbon near road edges tapering smoothly across broad valley meadows
    const r = rand();
    const distBias = r * r; // concentrates rich lush grass along immediate visible shoulders + meadows
    const lateralMag = minLateral + distBias * (maxLateral - minLateral);
    const jitterAlong = (rand() - 0.5) * 8.5;

    const wx = base.x + base.rx * side * lateralMag + base.tx * jitterAlong;
    const wz = base.z + base.rz * side * lateralMag + base.tz * jitterAlong;

    // Exclude river channel & elevated stone bridge deck so grass never floats over water
    if (isOnBridge(wx, wz)) continue;
    const rv = queryRiverAt(wx, wz);
    if (rv.dist < rv.halfW + 1.8) continue;

    // Exclude monumental roadside castle courtyard footprint
    const cdx = wx - CASTLE_PLACEMENT.x;
    const cdz = wz - CASTLE_PLACEMENT.z;
    if (cdx * cdx + cdz * cdz < castleRadSq) continue;

    // Quick lake basin exclusion so no blades grow underwater
    let inLake = false;
    for (let li = 0; li < lakes.length; li++) {
      const o = lakes[li];
      const nx = (wx - o.x) / (o.rx * 1.05);
      const nz = (wz - o.z) / (o.rz * 1.05);
      if (nx * nx + nz * nz < 1.0) {
        inLake = true;
        break;
      }
    }
    if (inLake) continue;

    // Guarantee blades never trespass onto another sweeping loop segment's road deck
    let tooCloseToRoad = false;
    for (let k = 0; k < sampleCount; k += 6) {
      const sp = samples[k];
      const dx = wx - sp.x;
      const dz = wz - sp.z;
      if (dx * dx + dz * dz < (track.halfWidth + 2.0) * (track.halfWidth + 2.0)) {
        tooCloseToRoad = true;
        break;
      }
    }
    if (tooCloseToRoad) continue;

    const wy = desertTerrainHeight(wx, wz, lateralMag, base.y) - 0.08;
    const i4 = placed * 4;

    // Slightly taller wild meadow grass further from trimmed road edge
    const edgeBoost = Math.min(1, (lateralMag - minLateral) / 14);
    const scale = 0.52 + rand() * 0.48 + edgeBoost * 0.38;

    positions[i4] = wx;
    positions[i4 + 1] = wy;
    positions[i4 + 2] = wz;
    positions[i4 + 3] = scale;

    attributes[i4] = rand() * Math.PI * 2; // yaw
    attributes[i4 + 1] = 0.14 + rand() * 0.36; // natural outward arch lean
    attributes[i4 + 2] = 0.7 + rand() * 0.52; // per-blade shade brightness
    attributes[i4 + 3] = rand(); // hue shift (deep emerald <-> warm sunlit meadow olive/gold)

    placed++;
  }

  return { positions, attributes, count: placed };
}
