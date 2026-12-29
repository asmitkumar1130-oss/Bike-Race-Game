/**
 * Spatial chunk streaming manager with load/unload hysteresis to prevent thrashing.
 * Computes exact sets of chunks to load and unload around a moving world position.
 */

export interface ChunkCoord {
  cx: number;
  cz: number;
  key: string;
}

export interface ChunkDelta {
  load: ChunkCoord[];
  unload: string[];
}

export function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export class ChunkStreamManager {
  public readonly chunkSize: number;
  public readonly loadRadius: number;
  public readonly unloadRadius: number;
  private loaded = new Map<string, ChunkCoord>();

  constructor(chunkSize = 110, loadRadius = 3, unloadRadius = 4) {
    this.chunkSize = chunkSize;
    this.loadRadius = loadRadius;
    this.unloadRadius = Math.max(loadRadius + 1, unloadRadius);
  }

  public worldToChunk(x: number, z: number): { cx: number; cz: number } {
    return {
      cx: Math.floor(x / this.chunkSize),
      cz: Math.floor(z / this.chunkSize),
    };
  }

  public getLoadedCount(): number {
    return this.loaded.size;
  }

  public getLoadedKeys(): string[] {
    return Array.from(this.loaded.keys());
  }

  public update(focusX: number, focusZ: number): ChunkDelta {
    const { cx: centerX, cz: centerZ } = this.worldToChunk(focusX, focusZ);
    const load: ChunkCoord[] = [];
    const unload: string[] = [];

    // 1. Load missing chunks within Chebyshev loadRadius
    for (let dz = -this.loadRadius; dz <= this.loadRadius; dz++) {
      for (let dx = -this.loadRadius; dx <= this.loadRadius; dx++) {
        const cx = centerX + dx;
        const cz = centerZ + dz;
        const key = chunkKey(cx, cz);
        if (!this.loaded.has(key)) {
          const coord: ChunkCoord = { cx, cz, key };
          this.loaded.set(key, coord);
          load.push(coord);
        }
      }
    }

    // 2. Unload distant chunks beyond unloadRadius (hysteresis prevents border flicker)
    for (const [key, coord] of this.loaded.entries()) {
      const dist = Math.max(Math.abs(coord.cx - centerX), Math.abs(coord.cz - centerZ));
      if (dist > this.unloadRadius) {
        this.loaded.delete(key);
        unload.push(key);
      }
    }

    return { load, unload };
  }
}
