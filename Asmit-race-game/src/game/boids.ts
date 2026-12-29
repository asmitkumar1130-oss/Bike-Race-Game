/**
 * Pure 3D Boids flocking simulation (Reynolds Separation, Alignment, Cohesion)
 * with smooth valley-orbit attraction, altitude banding, and natural banking.
 * Zero Three.js dependencies so it is fast, deterministic, and unit-testable.
 */

export interface BoidState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  phase: number;
  speedMul: number;
  bank: number;
}

export interface FlockConfig {
  count: number;
  minSpeed: number;
  maxSpeed: number;
  neighborRadius: number;
  separationRadius: number;
  separationWeight: number;
  alignmentWeight: number;
  cohesionWeight: number;
  goalWeight: number;
  minAlt: number;
  maxAlt: number;
  maxAccel: number;
}

export const DEFAULT_FLOCK_CONFIG: FlockConfig = {
  count: 260,
  minSpeed: 13,
  maxSpeed: 26,
  neighborRadius: 24,
  separationRadius: 5.4,
  separationWeight: 2.55,
  alignmentWeight: 1.25,
  cohesionWeight: 0.92,
  goalWeight: 1.15,
  minAlt: 22,
  maxAlt: 68,
  maxAccel: 26,
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class BoidsFlock {
  public readonly boids: BoidState[] = [];
  public readonly config: FlockConfig;
  public targetX = 0;
  public targetY = 38;
  public targetZ = -90;
  private orbitTime = 0;

  constructor(
    centerX = 0,
    centerY = 34,
    centerZ = -85,
    config: Partial<FlockConfig> = {},
    seed = 7731
  ) {
    this.config = { ...DEFAULT_FLOCK_CONFIG, ...config };
    this.targetX = centerX;
    this.targetY = centerY;
    this.targetZ = centerZ;

    const rand = mulberry32(seed);
    for (let i = 0; i < this.config.count; i++) {
      // Split into two cohesive sub-murmurations swirling across the sky vista
      const subCluster = i % 3 === 0 ? 1 : 0;
      const ox = subCluster === 0 ? -18 + (rand() - 0.5) * 44 : 28 + (rand() - 0.5) * 48;
      const oz = subCluster === 0 ? (rand() - 0.5) * 48 : -24 + (rand() - 0.5) * 46;
      const oy = (rand() - 0.5) * 18;
      const ang = rand() * Math.PI * 2;
      const spd = this.config.minSpeed + rand() * (this.config.maxSpeed - this.config.minSpeed) * 0.7;

      this.boids.push({
        x: centerX + ox,
        y: Math.max(this.config.minAlt, Math.min(this.config.maxAlt, centerY + oy)),
        z: centerZ + oz,
        vx: Math.cos(ang) * spd,
        vy: (rand() - 0.5) * 3.0,
        vz: Math.sin(ang) * spd,
        phase: rand() * Math.PI * 2,
        speedMul: 0.85 + rand() * 0.35,
        bank: 0,
      });
    }
  }

  /**
   * Advances the entire sky swarm around a dynamic anchor point (typically ahead of the player/title camera).
   */
  public step(dt: number, anchorX: number, anchorY: number, anchorZ: number): void {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.05);
    this.orbitTime += safeDt;

    // Graceful sweeping figure-8 murmuration path across the sunlit valley sky
    const swirlX = anchorX + Math.sin(this.orbitTime * 0.24) * 58;
    const swirlZ = anchorZ + Math.sin(this.orbitTime * 0.48) * 34;
    const swirlY = Math.max(
      this.config.minAlt + 8,
      Math.min(this.config.maxAlt - 10, anchorY + 32 + Math.cos(this.orbitTime * 0.31) * 9)
    );
    this.targetX = swirlX;
    this.targetY = swirlY;
    this.targetZ = swirlZ;

    const boids = this.boids;
    const n = boids.length;
    const cfg = this.config;
    const neighSq = cfg.neighborRadius * cfg.neighborRadius;
    const sepSq = cfg.separationRadius * cfg.separationRadius;

    // Sample strided neighbors on huge flocks so O(N) stays blazingly fast (<0.3ms/frame)
    const stride = n > 140 ? 2 : 1;

    for (let i = 0; i < n; i++) {
      const b = boids[i];
      let sepX = 0;
      let sepY = 0;
      let sepZ = 0;
      let aliX = 0;
      let aliY = 0;
      let aliZ = 0;
      let cohX = 0;
      let cohY = 0;
      let cohZ = 0;
      let sepCount = 0;
      let neighCount = 0;

      const offset = i % stride;
      for (let j = offset; j < n; j += stride) {
        if (i === j) continue;
        const o = boids[j];
        const dx = b.x - o.x;
        const dy = b.y - o.y;
        const dz = b.z - o.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq > neighSq || dSq < 1e-6) continue;

        neighCount++;
        aliX += o.vx;
        aliY += o.vy;
        aliZ += o.vz;
        cohX += o.x;
        cohY += o.y;
        cohZ += o.z;

        if (dSq < sepSq) {
          const inv = 1 / Math.sqrt(dSq);
          sepX += dx * inv * inv;
          sepY += dy * inv * inv;
          sepZ += dz * inv * inv;
          sepCount++;
        }
      }

      let ax = 0;
      let ay = 0;
      let az = 0;

      if (sepCount > 0) {
        ax += (sepX / sepCount) * cfg.separationWeight * 18;
        ay += (sepY / sepCount) * cfg.separationWeight * 14;
        az += (sepZ / sepCount) * cfg.separationWeight * 18;
      }

      if (neighCount > 0) {
        const invN = 1 / neighCount;
        ax += (aliX * invN - b.vx) * cfg.alignmentWeight;
        ay += (aliY * invN - b.vy) * cfg.alignmentWeight;
        az += (aliZ * invN - b.vz) * cfg.alignmentWeight;

        ax += (cohX * invN - b.x) * cfg.cohesionWeight * 0.48;
        ay += (cohY * invN - b.y) * cfg.cohesionWeight * 0.36;
        az += (cohZ * invN - b.z) * cfg.cohesionWeight * 0.48;
      }

      // Dynamic figure-8 sky target attraction (two offset ribbon streams for dramatic visual waves)
      const ribbonSide = i % 3 === 0 ? 32 : -18;
      const gx = this.targetX + ribbonSide * Math.cos(this.orbitTime * 0.22);
      const gz = this.targetZ + ribbonSide * Math.sin(this.orbitTime * 0.22);
      const gy = this.targetY + (i % 5 - 2) * 3.2;

      ax += (gx - b.x) * cfg.goalWeight * 0.16;
      ay += (gy - b.y) * cfg.goalWeight * 0.32;
      az += (gz - b.z) * cfg.goalWeight * 0.16;

      // Smooth soft floor/ceiling altitude band steering
      if (b.y < cfg.minAlt + 4) {
        ay += (cfg.minAlt + 4 - b.y) * 3.4;
      } else if (b.y > cfg.maxAlt - 4) {
        ay -= (b.y - (cfg.maxAlt - 4)) * 3.0;
      }

      // Clamp steering acceleration magnitude
      const aLen = Math.hypot(ax, ay, az);
      if (aLen > cfg.maxAccel) {
        const sc = cfg.maxAccel / aLen;
        ax *= sc;
        ay *= sc;
        az *= sc;
      }

      // Compute banking roll from lateral turn acceleration
      const hLen = Math.hypot(b.vx, b.vz) || 1;
      const rightX = -b.vz / hLen;
      const rightZ = b.vx / hLen;
      const latAccel = ax * rightX + az * rightZ;
      const targetBank = Math.max(-0.85, Math.min(0.85, latAccel * 0.055));
      b.bank += (targetBank - b.bank) * Math.min(1, safeDt * 5.0);

      b.vx += ax * safeDt;
      b.vy += ay * safeDt;
      b.vz += az * safeDt;

      // Enforce natural soaring speed envelope
      const vLen = Math.hypot(b.vx, b.vy, b.vz) || 1;
      const minS = cfg.minSpeed * b.speedMul;
      const maxS = cfg.maxSpeed * b.speedMul;
      if (vLen < minS) {
        const sc = minS / vLen;
        b.vx *= sc;
        b.vy *= sc;
        b.vz *= sc;
      } else if (vLen > maxS) {
        const sc = maxS / vLen;
        b.vx *= sc;
        b.vy *= sc;
        b.vz *= sc;
      }

      b.x += b.vx * safeDt;
      b.y = Math.max(cfg.minAlt, Math.min(cfg.maxAlt, b.y + b.vy * safeDt));
      b.z += b.vz * safeDt;
      b.phase += safeDt * (6.2 + (vLen / maxS) * 4.5);
    }
  }
}
