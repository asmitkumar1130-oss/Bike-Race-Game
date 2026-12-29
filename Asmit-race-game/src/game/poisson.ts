/**
 * Deterministic seeded Bridson's Fast Poisson Disk Sampling in 2D.
 * Guarantees natural blue-noise point spacing with minimum distance `minDist`.
 */

export interface Point2D {
  x: number;
  z: number;
}

export function poissonDiskScatter(
  minX: number,
  minZ: number,
  width: number,
  depth: number,
  minDist: number,
  seed = 4242,
  maxAttempts = 20,
  maxPoints = 600
): Point2D[] {
  if (width <= 0 || depth <= 0 || minDist <= 0) return [];

  let s = seed >>> 0;
  const rand = () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };

  const cellSize = minDist / Math.SQRT2;
  const gridW = Math.max(1, Math.ceil(width / cellSize));
  const gridD = Math.max(1, Math.ceil(depth / cellSize));
  const grid = new Int32Array(gridW * gridD).fill(-1);

  const points: Point2D[] = [];
  const active: number[] = [];

  const gridIdx = (gx: number, gz: number) => gz * gridW + gx;

  const first: Point2D = {
    x: minX + rand() * width,
    z: minZ + rand() * depth,
  };
  points.push(first);
  active.push(0);
  const fgx = Math.min(gridW - 1, Math.floor((first.x - minX) / cellSize));
  const fgz = Math.min(gridD - 1, Math.floor((first.z - minZ) / cellSize));
  grid[gridIdx(fgx, fgz)] = 0;

  const minDistSq = minDist * minDist;

  while (active.length > 0 && points.length < maxPoints) {
    const pick = Math.floor(rand() * active.length);
    const base = points[active[pick]];
    let found = false;

    for (let k = 0; k < maxAttempts; k++) {
      const angle = rand() * Math.PI * 2;
      const radius = minDist * (1 + rand());
      const nx = base.x + Math.cos(angle) * radius;
      const nz = base.z + Math.sin(angle) * radius;

      if (nx < minX || nx >= minX + width || nz < minZ || nz >= minZ + depth) {
        continue;
      }

      const gx = Math.floor((nx - minX) / cellSize);
      const gz = Math.floor((nz - minZ) / cellSize);
      if (gx < 0 || gx >= gridW || gz < 0 || gz >= gridD) continue;

      let valid = true;
      for (let dz = -2; dz <= 2 && valid; dz++) {
        const nzIdx = gz + dz;
        if (nzIdx < 0 || nzIdx >= gridD) continue;
        for (let dx = -2; dx <= 2; dx++) {
          const nxIdx = gx + dx;
          if (nxIdx < 0 || nxIdx >= gridW) continue;
          const neighbor = grid[gridIdx(nxIdx, nzIdx)];
          if (neighbor !== -1) {
            const np = points[neighbor];
            const distSq = (nx - np.x) * (nx - np.x) + (nz - np.z) * (nz - np.z);
            if (distSq < minDistSq) {
              valid = false;
              break;
            }
          }
        }
      }

      if (valid) {
        const idx = points.length;
        points.push({ x: nx, z: nz });
        active.push(idx);
        grid[gridIdx(gx, gz)] = idx;
        found = true;
        break;
      }
    }

    if (!found) {
      active.splice(pick, 1);
    }
  }

  return points;
}
