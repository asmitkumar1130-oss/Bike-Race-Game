/**
 * Analytic 3D two-bone Inverse Kinematics solver (law of cosines).
 * Given root (shoulder/hip), target (handlebar grip/footpeg), upper & lower
 * bone lengths, and a pole vector (preferred bend direction), returns the
 * exact mid-joint (elbow/knee) position and clamped end-effector position.
 */

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface TwoBoneIKResult {
  joint: Vec3Like;
  end: Vec3Like;
}

export function solveTwoBoneIK(
  root: Vec3Like,
  target: Vec3Like,
  len1: number,
  len2: number,
  poleHint: Vec3Like
): TwoBoneIKResult {
  const dx = target.x - root.x;
  const dy = target.y - root.y;
  const dz = target.z - root.z;
  const rawDist = Math.hypot(dx, dy, dz);

  // Clamp reachable distance within [|len1 - len2| + eps, len1 + len2 - eps]
  const minReach = Math.abs(len1 - len2) + 0.005;
  const maxReach = Math.max(minReach + 0.005, len1 + len2 - 0.005);
  const dist = Math.max(minReach, Math.min(maxReach, rawDist || minReach));

  // Unit axis from root toward target
  const invRaw = rawDist > 1e-6 ? 1 / rawDist : 0;
  const ax = rawDist > 1e-6 ? dx * invRaw : 0;
  const ay = rawDist > 1e-6 ? dy * invRaw : -1;
  const az = rawDist > 1e-6 ? dz * invRaw : 0;

  // Law of cosines for distance along axis and perpendicular bend height
  const cosAngle = (len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist);
  const clampedCos = Math.max(-1, Math.min(1, cosAngle));
  const along = len1 * clampedCos;
  const perp = Math.sqrt(Math.max(0, len1 * len1 - along * along));

  // Project poleHint onto plane perpendicular to axis
  const pdx = poleHint.x - root.x;
  const pdy = poleHint.y - root.y;
  const pdz = poleHint.z - root.z;
  const proj = pdx * ax + pdy * ay + pdz * az;
  let bx = pdx - ax * proj;
  let by = pdy - ay * proj;
  let bz = pdz - az * proj;
  let bLen = Math.hypot(bx, by, bz);

  // Fallback orthogonal vector if poleHint is collinear with target axis
  if (bLen < 1e-5) {
    if (Math.abs(ax) < 0.9) {
      bx = 1 - ax * ax;
      by = -ax * ay;
      bz = -ax * az;
    } else {
      bx = -ay * ax;
      by = 1 - ay * ay;
      bz = -ay * az;
    }
    bLen = Math.hypot(bx, by, bz) || 1;
  }
  bx /= bLen;
  by /= bLen;
  bz /= bLen;

  return {
    joint: {
      x: root.x + ax * along + bx * perp,
      y: root.y + ay * along + by * perp,
      z: root.z + az * along + bz * perp,
    },
    end: {
      x: root.x + ax * dist,
      y: root.y + ay * dist,
      z: root.z + az * dist,
    },
  };
}
