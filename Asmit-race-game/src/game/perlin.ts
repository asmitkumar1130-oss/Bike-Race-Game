/**
 * Deterministic seeded 2D Perlin noise (improved quintic fade curve)
 * plus fractional Brownian motion (fBm) and ridged multifractal helpers.
 */

const GRAD2: ReadonlyArray<readonly [number, number]> = [
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export class PerlinNoise {
  private perm: Uint8Array;

  constructor(seed = 1337) {
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;

    // Fisher-Yates shuffle driven by a deterministic LCG
    let s = seed >>> 0;
    const nextRand = () => {
      s = (Math.imul(1664525, s) + 1013904223) >>> 0;
      return s / 4294967296;
    };

    for (let i = 255; i > 0; i--) {
      const j = Math.floor(nextRand() * (i + 1));
      const tmp = p[i];
      p[i] = p[j];
      p[j] = tmp;
    }

    this.perm = new Uint8Array(512);
    for (let i = 0; i < 512; i++) {
      this.perm[i] = p[i & 255];
    }
  }

  private gradDot(hash: number, x: number, y: number): number {
    const g = GRAD2[hash & 7];
    return g[0] * x + g[1] * y;
  }

  /** Smooth 2D Perlin noise roughly in [-1, 1]. */
  public noise2D(x: number, y: number): number {
    const xi = Math.floor(x) & 255;
    const yi = Math.floor(y) & 255;
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);

    const u = fade(xf);
    const v = fade(yf);

    const p = this.perm;
    const aa = p[p[xi] + yi];
    const ab = p[p[xi] + yi + 1];
    const ba = p[p[xi + 1] + yi];
    const bb = p[p[xi + 1] + yi + 1];

    const x1 = lerp(this.gradDot(aa, xf, yf), this.gradDot(ba, xf - 1, yf), u);
    const x2 = lerp(this.gradDot(ab, xf, yf - 1), this.gradDot(bb, xf - 1, yf - 1), u);
    return lerp(x1, x2, v);
  }

  /** Periodic 2D Perlin noise suitable for seamless tiling textures. */
  public periodicNoise2D(x: number, y: number, periodX: number, periodY: number): number {
    const mod = (n: number, m: number) => ((n % m) + m) % m;
    const xi0 = mod(Math.floor(x), periodX);
    const yi0 = mod(Math.floor(y), periodY);
    const xi1 = (xi0 + 1) % periodX;
    const yi1 = (yi0 + 1) % periodY;

    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);
    const u = fade(xf);
    const v = fade(yf);

    const p = this.perm;
    const aa = p[p[xi0 & 255] + (yi0 & 255)];
    const ab = p[p[xi0 & 255] + (yi1 & 255)];
    const ba = p[p[xi1 & 255] + (yi0 & 255)];
    const bb = p[p[xi1 & 255] + (yi1 & 255)];

    const x1 = lerp(this.gradDot(aa, xf, yf), this.gradDot(ba, xf - 1, yf), u);
    const x2 = lerp(this.gradDot(ab, xf, yf - 1), this.gradDot(bb, xf - 1, yf - 1), u);
    return lerp(x1, x2, v);
  }

  /** Multi-octave fractional Brownian motion in roughly [-1, 1]. */
  public fbm2D(x: number, y: number, octaves = 4, lacunarity = 2.0, gain = 0.5): number {
    let sum = 0;
    let amp = 0.5;
    let freq = 1.0;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * this.noise2D(x * freq, y * freq);
      norm += amp;
      freq *= lacunarity;
      amp *= gain;
    }
    return norm > 0 ? sum / norm : 0;
  }

  /** Sharp wind-carved ridged noise in [0, 1] ideal for desert dune crests. */
  public ridged2D(x: number, y: number, octaves = 3, lacunarity = 2.05, gain = 0.5): number {
    let sum = 0;
    let amp = 0.5;
    let freq = 1.0;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      const n = 1 - Math.abs(this.noise2D(x * freq, y * freq));
      sum += amp * n * n;
      norm += amp;
      freq *= lacunarity;
      amp *= gain;
    }
    return norm > 0 ? sum / norm : 0;
  }
}

/** Shared deterministic noise generator for desert terrain, rock meshes, and textures. */
export const desertNoise = new PerlinNoise(2026);
