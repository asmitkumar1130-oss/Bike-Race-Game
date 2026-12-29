import * as THREE from 'three';
import { desertNoise } from './perlin';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeColorTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function finalizeDataTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createRoadTextures(anisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);
  const [roughCanvas, rCtx] = makeCanvas(size, size);

  // Rain-soaked woodland rally tarmac base with dark muddy forest shoulders
  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0.0, '#3a291c');
  grad.addColorStop(0.06, '#4b3727');
  grad.addColorStop(0.11, '#3d3c39');
  grad.addColorStop(0.2, '#313231');
  grad.addColorStop(0.5, '#3a3b38');
  grad.addColorStop(0.8, '#313231');
  grad.addColorStop(0.89, '#3d3c39');
  grad.addColorStop(0.94, '#4b3727');
  grad.addColorStop(1.0, '#3a291c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Bump & roughness bases (bright = rougher matte asphalt/sand)
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, size, size);

  // Fine asphalt & sand grit speckles (deterministic PRNG)
  let seed = 4217;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 6500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 1 + rand() * 3;
    const shade = rand();
    if (shade > 0.5) {
      ctx.fillStyle = `rgba(218, 175, 122, ${0.06 + rand() * 0.08})`;
      bCtx.fillStyle = `rgba(200, 200, 200, ${0.14})`;
      rCtx.fillStyle = `rgba(245, 245, 245, ${0.18})`;
    } else {
      ctx.fillStyle = `rgba(28, 22, 18, ${0.08 + rand() * 0.1})`;
      bCtx.fillStyle = `rgba(70, 70, 70, ${0.14})`;
      rCtx.fillStyle = `rgba(170, 170, 170, ${0.18})`;
    }
    ctx.fillRect(x, y, w, w);
    bCtx.fillRect(x, y, w, w);
    rCtx.fillRect(x, y, w, w);
  }

  // Crisp rally rumble kerb stripes visible cleanly inside the road shoulders (slightly glossier painted stripes)
  const stripes = 10;
  const stripeH = size / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#d94420' : '#fff0d4';
    ctx.fillRect(size * 0.08, i * stripeH, size * 0.036, stripeH);
    ctx.fillRect(size * 0.884, i * stripeH, size * 0.036, stripeH);
    rCtx.fillStyle = '#a8a8a8';
    rCtx.fillRect(size * 0.08, i * stripeH, size * 0.036, stripeH);
    rCtx.fillRect(size * 0.884, i * stripeH, size * 0.036, stripeH);
    bCtx.fillStyle = i % 2 === 0 ? '#9c9c9c' : '#6c6c6c';
    bCtx.fillRect(size * 0.08, i * stripeH, size * 0.036, stripeH);
    bCtx.fillRect(size * 0.884, i * stripeH, size * 0.036, stripeH);
  }

  // Weathered solid side lines
  ctx.fillStyle = 'rgba(255, 240, 214, 0.88)';
  ctx.fillRect(size * 0.128, 0, 6, size);
  ctx.fillRect(size * 0.872 - 6, 0, 6, size);

  // Subtle dusty center dashed racing line
  ctx.fillStyle = 'rgba(247, 198, 110, 0.86)';
  ctx.fillRect(size * 0.5 - 6, size * 0.06, 12, size * 0.36);
  ctx.fillRect(size * 0.5 - 6, size * 0.56, 12, size * 0.36);

  // Darker worn rubber tire grooves (smoother roughness catches warm desert glint)
  ctx.fillStyle = 'rgba(24, 19, 15, 0.18)';
  ctx.fillRect(size * 0.31, 0, size * 0.07, size);
  ctx.fillRect(size * 0.62, 0, size * 0.07, size);
  rCtx.fillStyle = 'rgba(130, 130, 130, 0.55)';
  rCtx.fillRect(size * 0.31, 0, size * 0.07, size);
  rCtx.fillRect(size * 0.62, 0, size * 0.07, size);

  // Muddy woodland drift wisps & fallen pine needles near shoulders
  for (let i = 0; i < 40; i++) {
    const left = i % 2 === 0;
    const x = left ? size * (0.04 + rand() * 0.14) : size * (0.82 + rand() * 0.14);
    const y = rand() * size;
    const r = 12 + rand() * 26;
    const wisp = ctx.createRadialGradient(x, y, 2, x, y, r);
    wisp.addColorStop(0, 'rgba(66, 46, 30, 0.38)');
    wisp.addColorStop(1, 'rgba(66, 46, 30, 0)');
    ctx.fillStyle = wisp;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    rCtx.fillStyle = 'rgba(215, 215, 215, 0.28)';
    rCtx.fillRect(x - r * 0.6, y - r * 0.6, r * 1.2, r * 1.2);
  }

  return {
    map: finalizeColorTexture(canvas, anisotropy, 1, 52),
    bumpMap: finalizeDataTexture(bumpCanvas, anisotropy, 1, 52),
    roughnessMap: finalizeDataTexture(roughCanvas, anisotropy, 1, 52),
  };
}

export function createSandTextures(anisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const d = img.data;
  const bd = bImg.data;

  // Seamless periodic Perlin noise blended with subtle wind-swept sand ripples
  const period = 6;
  for (let y = 0; y < size; y++) {
    const ny = (y / size) * period;
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * period;
      const macro = desertNoise.periodicNoise2D(nx, ny, period, period);
      const mid = desertNoise.periodicNoise2D(nx * 2, ny * 2, period * 2, period * 2) * 0.5;
      const grain = desertNoise.periodicNoise2D(nx * 8, ny * 8, period * 8, period * 8) * 0.22;

      // Perlin-warped wind ripple crests
      const warp = macro * 1.45 + mid * 0.55;
      const ripple = Math.sin((y / size) * Math.PI * 12 + warp * 2.2) * 0.38;
      const h = Math.max(-1, Math.min(1, macro * 0.5 + mid * 0.35 + ripple + grain));

      const idx = (y * size + x) * 4;
      // Rich Mojave golden-ochre sand palette driven by height
      const t = h * 0.5 + 0.5;
      d[idx] = Math.round(142 + t * 88);     // R
      d[idx + 1] = Math.round(86 + t * 76);  // G
      d[idx + 2] = Math.round(44 + t * 52);  // B
      d[idx + 3] = 255;

      const bv = Math.round(t * 255);
      bd[idx] = bv;
      bd[idx + 1] = bv;
      bd[idx + 2] = bv;
      bd[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  return {
    map: finalizeColorTexture(canvas, anisotropy, 22, 22),
    bumpMap: finalizeDataTexture(bumpCanvas, anisotropy, 22, 22),
  };
}

export function createSandstoneTexture(anisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const d = img.data;
  const bd = bImg.data;

  const palette: ReadonlyArray<readonly [number, number, number]> = [
    [138, 56, 30],
    [186, 94, 52],
    [118, 46, 26],
    [206, 126, 74],
    [164, 76, 40],
    [106, 42, 24],
    [214, 142, 88],
    [148, 66, 36],
  ];

  // Domain-warped periodic Perlin sandstone strata for natural canyon rock veining
  const period = 4;
  for (let y = 0; y < size; y++) {
    const ny = (y / size) * period;
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * period;
      const warp =
        desertNoise.periodicNoise2D(nx, ny, period, period) * 0.42 +
        desertNoise.periodicNoise2D(nx * 2, ny * 2, period * 2, period * 2) * 0.16;
      const detail =
        desertNoise.periodicNoise2D(nx * 6, ny * 6, period * 6, period * 6) * 0.18;

      const bandPos = (((y / size + warp * 0.25) % 1) + 1) % 1 * palette.length;
      const i0 = Math.floor(bandPos) % palette.length;
      const i1 = (i0 + 1) % palette.length;
      const f = bandPos - Math.floor(bandPos);
      const blend = f * f * (3 - 2 * f);

      const c0 = palette[i0];
      const c1 = palette[i1];
      const shade = 0.88 + detail * 0.55;

      const idx = (y * size + x) * 4;
      d[idx] = Math.min(255, Math.max(0, Math.round((c0[0] + (c1[0] - c0[0]) * blend) * shade)));
      d[idx + 1] = Math.min(255, Math.max(0, Math.round((c0[1] + (c1[1] - c0[1]) * blend) * shade)));
      d[idx + 2] = Math.min(255, Math.max(0, Math.round((c0[2] + (c1[2] - c0[2]) * blend) * shade)));
      d[idx + 3] = 255;

      // Craggy ledge heightmap for bump mapping arches, mesas, and boulders
      const seam = Math.abs(Math.sin(bandPos * Math.PI));
      const bv = Math.min(255, Math.max(0, Math.round((seam * 0.65 + (detail * 0.5 + 0.5) * 0.35) * 255)));
      bd[idx] = bv;
      bd[idx + 1] = bv;
      bd[idx + 2] = bv;
      bd[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  return {
    map: finalizeColorTexture(canvas, anisotropy, 2, 2),
    bumpMap: finalizeDataTexture(bumpCanvas, anisotropy, 2, 2),
  };
}

export function createGravelTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#a87442';
  ctx.fillRect(0, 0, size, size);

  let seed = 9183;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 3600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1 + rand() * 3.2;
    const tone = rand();
    ctx.fillStyle =
      tone > 0.65
        ? `rgba(218, 174, 118, ${0.42 + rand() * 0.35})`
        : tone > 0.3
          ? `rgba(142, 92, 48, ${0.45 + rand() * 0.35})`
          : `rgba(82, 52, 28, ${0.4 + rand() * 0.3})`;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.6 + rand() * 0.5), rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalizeColorTexture(canvas, anisotropy, 1, 1);
}

export function createAlkaliSiltTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const d = img.data;

  // Voronoi-style sun-baked cracked Mojave desert playa mudflat near oasis banks
  const cells = 18;
  const pts: Array<{ x: number; y: number }> = [];
  let seed = 5501;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < cells; i++) {
    pts.push({ x: rand(), y: rand() });
  }

  for (let y = 0; y < size; y++) {
    const py = y / size;
    for (let x = 0; x < size; x++) {
      const px = x / size;
      let d1 = 9;
      let d2 = 9;
      for (let i = 0; i < cells; i++) {
        let dx = Math.abs(px - pts[i].x);
        let dy = Math.abs(py - pts[i].y);
        if (dx > 0.5) dx = 1 - dx;
        if (dy > 0.5) dy = 1 - dy;
        const dist = Math.hypot(dx, dy);
        if (dist < d1) {
          d2 = d1;
          d1 = dist;
        } else if (dist < d2) {
          d2 = dist;
        }
      }
      const edge = d2 - d1;
      const crack = edge < 0.016 ? 0.52 + (edge / 0.016) * 0.48 : 1.0;
      const grain = desertNoise.periodicNoise2D(px * 8, py * 8, 8, 8) * 0.08;
      const idx = (y * size + x) * 4;
      d[idx] = Math.round(Math.min(255, (218 + grain * 45) * crack));
      d[idx + 1] = Math.round(Math.min(255, (194 + grain * 40) * crack));
      d[idx + 2] = Math.round(Math.min(255, (148 + grain * 30) * crack));
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finalizeColorTexture(canvas, anisotropy, 1, 1);
}

export function createCactusTextures(anisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const d = img.data;
  const bd = bImg.data;

  const ribs = 10;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const ribWave = Math.cos((x / size) * Math.PI * 2 * ribs) * 0.5 + 0.5;
      const noise = desertNoise.periodicNoise2D((x / size) * 4, (y / size) * 4, 4, 4) * 0.14;
      const h = Math.max(0, Math.min(1, ribWave * 0.85 + noise));

      const idx = (y * size + x) * 4;
      d[idx] = Math.round(58 + h * 46);
      d[idx + 1] = Math.round(88 + h * 58);
      d[idx + 2] = Math.round(44 + h * 30);
      d[idx + 3] = 255;

      const bv = Math.round(h * 255);
      bd[idx] = bv;
      bd[idx + 1] = bv;
      bd[idx + 2] = bv;
      bd[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  // Subtle dusty spine tufts along rib crests
  ctx.fillStyle = 'rgba(226, 214, 178, 0.58)';
  for (let r = 0; r < ribs; r++) {
    const cx = Math.round((r / ribs) * size);
    for (let y = 12; y < size; y += 22) {
      ctx.fillRect(cx - 1, y - 1, 2, 2);
    }
  }

  return {
    map: finalizeColorTexture(canvas, anisotropy, 1, 2),
    bumpMap: finalizeDataTexture(bumpCanvas, anisotropy, 1, 2),
  };
}

export function createTireTextures(anisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);

  ctx.fillStyle = '#181615';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#383838';
  bCtx.fillRect(0, 0, size, size);

  // Knobby desert rally tread blocks
  const rows = 12;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const offset = r % 2 === 0 ? 0 : 18;
    ctx.fillStyle = '#2d2824';
    bCtx.fillStyle = '#e5e5e5';
    for (let c = 0; c < 4; c++) {
      const x = (c * 64 + offset) % size;
      ctx.fillRect(x + 4, y + 3, 28, rowH - 7);
      bCtx.fillRect(x + 4, y + 3, 28, rowH - 7);
    }
    // Dusty ochre soil trapped in tread grooves
    ctx.fillStyle = 'rgba(182, 130, 78, 0.16)';
    ctx.fillRect(0, y, size, 3);
  }

  return {
    map: finalizeColorTexture(canvas, anisotropy, 4, 2),
    bumpMap: finalizeDataTexture(bumpCanvas, anisotropy, 4, 2),
  };
}

export function createCarbonFiberTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#201e1d';
  ctx.fillRect(0, 0, size, size);

  const cell = 16;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const diag = ((x + y) / cell) % 2 === 0;
      ctx.fillStyle = diag ? '#3a3734' : '#262422';
      ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
      ctx.fillStyle = diag ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.22)';
      ctx.fillRect(x + 2, y + 2, cell * 0.45, cell * 0.45);
    }
  }
  return finalizeColorTexture(canvas, anisotropy, 4, 4);
}

export function createSteelTrussTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#38302b';
  ctx.fillRect(0, 0, size, size);

  // Subtle horizontal brushed steel grain + desert dust wash
  let seed = 3107;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let y = 0; y < size; y += 2) {
    const alpha = 0.04 + rand() * 0.06;
    ctx.fillStyle = rand() > 0.5 ? `rgba(210, 195, 178, ${alpha})` : `rgba(18, 14, 12, ${alpha})`;
    ctx.fillRect(0, y, size, 2);
  }

  // Welded structural panel seams & bolts
  ctx.strokeStyle = 'rgba(18, 12, 10, 0.55)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, size - 4, size / 2 - 4);
  ctx.strokeRect(2, size / 2 + 2, size - 4, size / 2 - 4);

  const rivetPositions = [
    [16, 16], [size - 16, 16], [16, size / 2 - 16], [size - 16, size / 2 - 16],
    [16, size / 2 + 16], [size - 16, size / 2 + 16], [16, size - 16], [size - 16, size - 16],
  ];
  for (const [rx, ry] of rivetPositions) {
    ctx.fillStyle = '#5a5048';
    ctx.beginPath();
    ctx.arc(rx, ry, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle warm sand weathering near bottom
  const dust = ctx.createLinearGradient(0, size * 0.65, 0, size);
  dust.addColorStop(0, 'rgba(196, 136, 78, 0)');
  dust.addColorStop(1, 'rgba(196, 136, 78, 0.24)');
  ctx.fillStyle = dust;
  ctx.fillRect(0, 0, size, size);

  return finalizeColorTexture(canvas, anisotropy, 1, 2);
}

export function createHazardBaseTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, 0, size, size);

  // Diagonal charcoal-black industrial safety chevrons
  ctx.fillStyle = '#26201c';
  for (let i = -size; i < size * 2; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 32, 0);
    ctx.lineTo(i - 64, size);
    ctx.lineTo(i - 96, size);
    ctx.closePath();
    ctx.fill();
  }

  // Weathered concrete grit speckles & top border
  ctx.fillStyle = 'rgba(204, 152, 92, 0.24)';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#d4a040';
  ctx.fillRect(0, 0, size, 18);
  ctx.fillRect(0, size - 18, size, 18);

  return finalizeColorTexture(canvas, anisotropy, 1, 1);
}

export function createFlagTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const [canvas, ctx] = makeCanvas(w, h);

  // Sunlit amber woven rally pennant fabric
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical/horizontal ripstop fabric weave
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  for (let x = 0; x < w; x += 8) ctx.fillRect(x, 0, 2, h);
  for (let y = 0; y < h; y += 8) ctx.fillRect(0, y, w, 2);

  // Bold cream horizontal stripes + dark checkered trim near flying edge
  ctx.fillStyle = '#fff5dc';
  ctx.fillRect(0, h * 0.2, w, 34);
  ctx.fillRect(0, h * 0.72, w, 34);

  // Bold desert mountain chevron emblem centered on banner
  ctx.fillStyle = '#1e1612';
  ctx.beginPath();
  ctx.moveTo(w * 0.16, h * 0.57);
  ctx.lineTo(w * 0.44, h * 0.38);
  ctx.lineTo(w * 0.62, h * 0.51);
  ctx.lineTo(w * 0.76, h * 0.42);
  ctx.lineTo(w * 0.9, h * 0.57);
  ctx.closePath();
  ctx.fill();

  return finalizeColorTexture(canvas, anisotropy, 1, 1);
}

/**
 * Generates a tileable tangent-space RGB normal map canvas from a scalar heightfield.
 */
function buildNormalCanvas(heights: Float32Array, size: number, strength: number): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const sample = (x: number, y: number) => heights[((y + size) % size) * size + ((x + size) % size)];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (sample(x - 1, y) - sample(x + 1, y)) * strength;
      const dy = (sample(x, y - 1) - sample(x, y + 1)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);
      const idx = (y * size + x) * 4;
      d[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

/**
 * PBR Tree Bark Texture Set: deep furrowed cedar/redwood bark ridges laced with damp emerald moss.
 */
export function createBarkTextures(anisotropy: number): PbrTextureSet {
  const size = 256;
  const [colCanvas, ctx] = makeCanvas(size, size);
  const [rghCanvas, rCtx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const heights = new Float32Array(size * size);
  const d = img.data;
  const rd = rImg.data;

  for (let y = 0; y < size; y++) {
    const ny = (y / size) * 4;
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * 8;
      const warp = desertNoise.periodicNoise2D(nx, ny, 8, 4) * 0.9;
      const furrow = Math.sin((x / size) * Math.PI * 2 * 11 + warp * 2.1) * 0.5 + 0.5;
      const plates = desertNoise.periodicNoise2D(nx * 2, ny * 3, 16, 12) * 0.5 + 0.5;
      const fine = desertNoise.periodicNoise2D(nx * 4, ny * 6, 32, 24) * 0.2;
      const h = Math.max(0, Math.min(1, furrow * 0.65 + plates * 0.28 + fine));
      heights[y * size + x] = h;

      // Deep dark fissures, warm weathered cedar ridges, damp moss tucked inside cracks
      const mossMask = Math.max(0, Math.min(1, (0.38 - h) * 3.0 * (0.4 + 0.6 * plates)));
      let r = 46 + h * 74;
      let g = 33 + h * 48;
      let b = 24 + h * 34;
      r = r * (1 - mossMask) + 46 * mossMask;
      g = g * (1 - mossMask) + 86 * mossMask;
      b = b * (1 - mossMask) + 38 * mossMask;

      const idx = (y * size + x) * 4;
      d[idx] = Math.round(Math.min(255, Math.max(0, r)));
      d[idx + 1] = Math.round(Math.min(255, Math.max(0, g)));
      d[idx + 2] = Math.round(Math.min(255, Math.max(0, b)));
      d[idx + 3] = 255;

      // Damp bark ridges catch subtle rain glint; mossy fissures remain matte
      const rv = Math.round(Math.min(255, Math.max(105, (0.88 - h * 0.28 + mossMask * 0.16) * 255)));
      rd[idx] = rv;
      rd[idx + 1] = rv;
      rd[idx + 2] = rv;
      rd[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  const normCanvas = buildNormalCanvas(heights, size, 5.4);

  return {
    map: finalizeColorTexture(colCanvas, anisotropy, 1, 3),
    normalMap: finalizeDataTexture(normCanvas, anisotropy, 1, 3),
    roughnessMap: finalizeDataTexture(rghCanvas, anisotropy, 1, 3),
  };
}

/**
 * PBR Wet Mud Texture Set: rain-churned woodland clay mud, pebbles, organic litter & glossy wet ruts.
 */
export function createMudTextures(anisotropy: number): PbrTextureSet {
  const size = 256;
  const [colCanvas, ctx] = makeCanvas(size, size);
  const [rghCanvas, rCtx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const heights = new Float32Array(size * size);
  const d = img.data;
  const rd = rImg.data;

  for (let y = 0; y < size; y++) {
    const ny = (y / size) * 5;
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * 5;
      const blob = desertNoise.periodicNoise2D(nx, ny, 5, 5) * 0.5 + 0.5;
      const churn = desertNoise.periodicNoise2D(nx * 2, ny * 2, 10, 10) * 0.5 + 0.5;
      const grit = desertNoise.periodicNoise2D(nx * 6, ny * 6, 30, 30) * 0.16;
      const h = Math.max(0, Math.min(1, blob * 0.55 + churn * 0.35 + grit));
      heights[y * size + x] = h;

      // Low depressions hold wet glossy rainwater slicks; raised clods stay rich matte umber
      const wetness = Math.max(0, Math.min(1, (0.52 - h) * 2.6));
      const shade = 0.65 + h * 0.65;
      const r = (74 * shade) * (1 - wetness * 0.35);
      const g = (52 * shade) * (1 - wetness * 0.32);
      const b = (36 * shade) * (1 - wetness * 0.28);

      const idx = (y * size + x) * 4;
      d[idx] = Math.round(Math.min(255, Math.max(0, r)));
      d[idx + 1] = Math.round(Math.min(255, Math.max(0, g)));
      d[idx + 2] = Math.round(Math.min(255, Math.max(0, b)));
      d[idx + 3] = 255;

      const rv = Math.round(Math.min(255, Math.max(38, (0.86 - wetness * 0.68) * 255)));
      rd[idx] = rv;
      rd[idx + 1] = rv;
      rd[idx + 2] = rv;
      rd[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Scatter tiny wet pebbles and pine-needle flecks
  let seed = 8821;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 420; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const pr = 1 + rand() * 2.6;
    ctx.fillStyle = rand() > 0.45 ? 'rgba(98, 92, 82, 0.55)' : 'rgba(54, 72, 36, 0.42)';
    ctx.beginPath();
    ctx.ellipse(px, py, pr, pr * 0.7, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  const normCanvas = buildNormalCanvas(heights, size, 4.6);
  return {
    map: finalizeColorTexture(colCanvas, anisotropy, 1, 1),
    normalMap: finalizeDataTexture(normCanvas, anisotropy, 1, 1),
    roughnessMap: finalizeDataTexture(rghCanvas, anisotropy, 1, 1),
  };
}

/**
 * PBR Worn Leather Texture Set: distressed saddle-brown pebbled hide with scuffs, creases & soft sheen.
 */
export function createWornLeatherTextures(anisotropy: number): PbrTextureSet {
  const size = 256;
  const [colCanvas, ctx] = makeCanvas(size, size);
  const [rghCanvas, rCtx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const heights = new Float32Array(size * size);
  const d = img.data;
  const rd = rImg.data;

  // Voronoi-style leather pebble cells + macro hide wear patina
  const cells = 120;
  const pts: Array<{ x: number; y: number }> = [];
  let seed = 3391;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < cells; i++) {
    pts.push({ x: rand(), y: rand() });
  }

  for (let y = 0; y < size; y++) {
    const py = y / size;
    for (let x = 0; x < size; x++) {
      const px = x / size;
      let d1 = 9;
      let d2 = 9;
      for (let i = 0; i < cells; i++) {
        let dx = Math.abs(px - pts[i].x);
        let dy = Math.abs(py - pts[i].y);
        if (dx > 0.5) dx = 1 - dx;
        if (dy > 0.5) dy = 1 - dy;
        const dist = dx * dx + dy * dy;
        if (dist < d1) {
          d2 = d1;
          d1 = dist;
        } else if (dist < d2) {
          d2 = dist;
        }
      }
      const edge = Math.min(1, Math.sqrt(d2) - Math.sqrt(d1));
      const pebble = Math.min(1, edge * 18);
      const patina = desertNoise.periodicNoise2D(px * 4, py * 4, 4, 4) * 0.5 + 0.5;
      const h = Math.max(0, Math.min(1, pebble * 0.65 + patina * 0.35));
      heights[y * size + x] = h;

      // Rich worn saddle-brown leather with lighter rubbed edges/patina
      const wear = Math.max(0, patina - 0.38) * 1.4;
      const idx = (y * size + x) * 4;
      d[idx] = Math.round(Math.min(255, 86 + h * 36 + wear * 52));
      d[idx + 1] = Math.round(Math.min(255, 50 + h * 26 + wear * 34));
      d[idx + 2] = Math.round(Math.min(255, 29 + h * 16 + wear * 18));
      d[idx + 3] = 255;

      // Burnished worn spots are smoother/glossier; creases stay rougher
      const rv = Math.round(Math.min(255, Math.max(76, (0.76 - wear * 0.28 - pebble * 0.1) * 255)));
      rd[idx] = rv;
      rd[idx + 1] = rv;
      rd[idx + 2] = rv;
      rd[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Subtle distressed scratch creases & stitch seams
  ctx.strokeStyle = 'rgba(186, 134, 86, 0.32)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 42; i++) {
    const sx = rand() * size;
    const sy = rand() * size;
    const ang = rand() * Math.PI * 2;
    const len = 10 + rand() * 34;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(38, 20, 10, 0.55)';
  ctx.setLineDash([6, 4]);
  ctx.lineWidth = 1.8;
  ctx.strokeRect(10, 10, size - 20, size - 20);

  const normCanvas = buildNormalCanvas(heights, size, 3.2);
  return {
    map: finalizeColorTexture(colCanvas, anisotropy, 2, 2),
    normalMap: finalizeDataTexture(normCanvas, anisotropy, 2, 2),
    roughnessMap: finalizeDataTexture(rghCanvas, anisotropy, 2, 2),
  };
}

/**
 * Tangent-space RG River Flow Map texture (R = u velocity, G = v velocity, centered at 0.5).
 * Encodes downstream current plus realistic bank eddies and mid-stream curl swirls.
 */
export function createFlowMapTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const d = img.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    // Edge bank drag slows water near shore (v = 0 or 1), faster rushing current mid-channel
    const channelProfile = 0.35 + 0.65 * Math.sin(v * Math.PI);
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const nx = u * 4;
      const ny = v * 4;
      // Divergence-free-ish curl perturbation around the base downstream flow (+u)
      const eps = 0.08;
      const pUp = desertNoise.periodicNoise2D(nx, ny + eps, 4, 4);
      const pDn = desertNoise.periodicNoise2D(nx, ny - eps, 4, 4);
      const pRt = desertNoise.periodicNoise2D(nx + eps, ny, 4, 4);
      const pLt = desertNoise.periodicNoise2D(nx - eps, ny, 4, 4);
      const swirlU = (pUp - pDn) * 1.45;
      const swirlV = -(pRt - pLt) * 1.85;

      const fx = Math.max(-1, Math.min(1, 0.72 * channelProfile + swirlU * 0.45));
      const fy = Math.max(-1, Math.min(1, swirlV * 0.52 + Math.sin(u * Math.PI * 4) * 0.12));

      const idx = (y * size + x) * 4;
      d[idx] = Math.round((fx * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((fy * 0.5 + 0.5) * 255);
      d[idx + 2] = 128;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finalizeDataTexture(canvas, anisotropy, 1, 1);
}

/**
 * Seamless multi-octave ridged Turbulence texture driving river caustics, whitewater eddies,
 * and accelerating waterfall foam streaks.
 */
export function createTurbulenceTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const d = img.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Domain-warped multi-octave periodic turbulence
      const wX = desertNoise.periodicNoise2D(u * 4, v * 4, 4, 4) * 0.65;
      const wY = desertNoise.periodicNoise2D(u * 4 + 2.1, v * 4 + 1.3, 4, 4) * 0.65;
      const n1 = Math.abs(desertNoise.periodicNoise2D((u + wX * 0.12) * 6, (v + wY * 0.12) * 6, 6, 6));
      const n2 = Math.abs(desertNoise.periodicNoise2D((u - wY * 0.08) * 12, (v + wX * 0.08) * 12, 12, 12));
      const n3 = desertNoise.periodicNoise2D(u * 24, v * 24, 24, 24) * 0.5 + 0.5;
      // Sharp billowing ridged crests for realistic frothy foam ribbons
      const ridge1 = Math.pow(1 - Math.min(1, n1 * 1.45), 2.1);
      const ridge2 = Math.pow(1 - Math.min(1, n2 * 1.45), 1.8);
      const val = Math.max(0, Math.min(1, ridge1 * 0.56 + ridge2 * 0.30 + n3 * 0.18));

      const b = Math.round(val * 255);
      const idx = (y * size + x) * 4;
      d[idx] = b;
      d[idx + 1] = b;
      d[idx + 2] = b;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finalizeDataTexture(canvas, anisotropy, 1, 1);
}

/**
 * PBR Dressed Ashlar Castle Stonework (warm aged limestone blocks, mortar seams, faint moss weathering).
 */
export function createCastleStoneTextures(anisotropy: number): PbrTextureSet {
  const size = 512;
  const [colCanvas, ctx] = makeCanvas(size, size);
  const [rghCanvas, rCtx] = makeCanvas(size, size);
  const heights = new Float32Array(size * size);

  ctx.fillStyle = '#5c5850';
  ctx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, size, size);

  let seed = 8821;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const rows = 16;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const cols = 8;
    const colW = size / cols;
    const xOffset = (r % 2) * (colW * 0.5);
    const sy = r * rowH;

    for (let c = -1; c <= cols; c++) {
      const sx = c * colW + xOffset;
      const bw = colW - 4;
      const bh = rowH - 4;
      const tone = 0.72 + rand() * 0.28;
      const warm = (rand() - 0.35) * 18;
      const moss = rand() > 0.82;
      const cr = Math.round(moss ? 104 * tone : Math.min(255, 162 * tone + warm));
      const cg = Math.round(moss ? 122 * tone : Math.min(255, 156 * tone + warm * 0.7));
      const cb = Math.round(moss ? 92 * tone : Math.min(255, 144 * tone));
      ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
      ctx.fillRect(sx + 2, sy + 2, bw, bh);

      const rv = Math.round(moss ? 230 : 165 + rand() * 55);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(sx + 2, sy + 2, bw, bh);

      for (let py = Math.max(0, Math.floor(sy)); py < Math.min(size, Math.floor(sy + rowH)); py++) {
        for (let px = Math.max(0, Math.floor(sx)); px < Math.min(size, Math.floor(sx + colW)); px++) {
          const isMortar = px < sx + 3 || px > sx + colW - 3 || py < sy + 3 || py > sy + rowH - 3;
          const micro = desertNoise.noise2D(px * 0.08, py * 0.08) * 0.14;
          heights[py * size + px] = isMortar ? 0.12 : Math.max(0.25, Math.min(1, 0.74 + micro));
        }
      }
    }
  }

  // Subtle vertical rainwater streak weathering near joints
  for (let i = 0; i < 42; i++) {
    const sx = rand() * size;
    const len = 30 + rand() * 140;
    const g = ctx.createLinearGradient(0, 0, 0, len);
    g.addColorStop(0, 'rgba(38, 44, 34, 0.24)');
    g.addColorStop(1, 'rgba(38, 44, 34, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(sx, rand() * (size - len), 6 + rand() * 14, len);
  }

  const normCanvas = buildNormalCanvas(heights, size, 4.4);
  return {
    map: finalizeColorTexture(colCanvas, anisotropy, 2, 2),
    normalMap: finalizeDataTexture(normCanvas, anisotropy, 2, 2),
    roughnessMap: finalizeDataTexture(rghCanvas, anisotropy, 2, 2),
  };
}

/**
 * PBR Dark Blue-Slate Castle Spire & Roof Shingle Textures.
 */
export function createSlateRoofTextures(anisotropy: number): PbrTextureSet {
  const size = 256;
  const [colCanvas, ctx] = makeCanvas(size, size);
  const [rghCanvas, rCtx] = makeCanvas(size, size);
  const heights = new Float32Array(size * size);

  ctx.fillStyle = '#1d2430';
  ctx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#8e8e8e';
  rCtx.fillRect(0, 0, size, size);

  let seed = 9412;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const rows = 14;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const cols = 12;
    const colW = size / cols;
    const offset = (r % 2) * (colW * 0.5);
    const sy = r * rowH;
    for (let c = -1; c <= cols; c++) {
      const sx = c * colW + offset;
      const shade = 0.72 + rand() * 0.42;
      ctx.fillStyle = `rgb(${Math.round(44 * shade)},${Math.round(56 * shade)},${Math.round(74 * shade)})`;
      ctx.fillRect(sx + 1, sy + 1, colW - 2, rowH - 2);
      const rv = Math.round(108 + rand() * 58);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(sx + 1, sy + 1, colW - 2, rowH - 2);
      for (let py = Math.max(0, Math.floor(sy)); py < Math.min(size, Math.floor(sy + rowH)); py++) {
        const slope = ((py - sy) / rowH) * 0.65 + 0.25;
        for (let px = Math.max(0, Math.floor(sx)); px < Math.min(size, Math.floor(sx + colW)); px++) {
          heights[py * size + px] = slope;
        }
      }
    }
  }

  const normCanvas = buildNormalCanvas(heights, size, 3.8);
  return {
    map: finalizeColorTexture(colCanvas, anisotropy, 2, 2),
    normalMap: finalizeDataTexture(normCanvas, anisotropy, 2, 2),
    roughnessMap: finalizeDataTexture(rghCanvas, anisotropy, 2, 2),
  };
}

/**
 * Soft notched alpha-cut Cherry / Alpine Blossom Petal texture.
 */
export function createPetalTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(size * 0.5, size * 0.62, size * 0.06, size * 0.5, size * 0.46, size * 0.44);
  grad.addColorStop(0, '#ffd4e0');
  grad.addColorStop(0.55, '#fff0f5');
  grad.addColorStop(1, '#ffc4d6');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.88);
  ctx.bezierCurveTo(size * 0.14, size * 0.72, size * 0.16, size * 0.22, size * 0.44, size * 0.12);
  ctx.quadraticCurveTo(size * 0.5, size * 0.22, size * 0.56, size * 0.12);
  ctx.bezierCurveTo(size * 0.84, size * 0.22, size * 0.86, size * 0.72, size * 0.5, size * 0.88);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * PBR Damp Mossy Forest Floor Texture Set (emerald moss, fallen pine needles & loam).
 */
export function createForestFloorTextures(anisotropy: number): PbrTextureSet {
  const size = 256;
  const [colCanvas, ctx] = makeCanvas(size, size);
  const [rghCanvas, rCtx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const heights = new Float32Array(size * size);
  const d = img.data;
  const rd = rImg.data;

  for (let y = 0; y < size; y++) {
    const ny = (y / size) * 6;
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * 6;
      const macro = desertNoise.periodicNoise2D(nx, ny, 6, 6) * 0.5 + 0.5;
      const mid = desertNoise.periodicNoise2D(nx * 2, ny * 2, 12, 12) * 0.5 + 0.5;
      const fine = desertNoise.periodicNoise2D(nx * 6, ny * 6, 36, 36) * 0.2;
      const h = Math.max(0, Math.min(1, macro * 0.55 + mid * 0.35 + fine));
      heights[y * size + x] = h;

      // Blend rich woodland loam brown into lush damp emerald moss patches
      const moss = Math.max(0, Math.min(1, (h - 0.28) * 1.65));
      const r = 46 * (1 - moss) + (48 + mid * 34) * moss;
      const g = 38 * (1 - moss) + (88 + macro * 42) * moss;
      const b = 26 * (1 - moss) + (34 + fine * 22) * moss;

      const idx = (y * size + x) * 4;
      d[idx] = Math.round(Math.min(255, Math.max(0, r)));
      d[idx + 1] = Math.round(Math.min(255, Math.max(0, g)));
      d[idx + 2] = Math.round(Math.min(255, Math.max(0, b)));
      d[idx + 3] = 255;

      const rv = Math.round(Math.min(255, Math.max(110, (0.86 - macro * 0.22) * 255)));
      rd[idx] = rv;
      rd[idx + 1] = rv;
      rd[idx + 2] = rv;
      rd[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Subtle fallen golden-brown pine needles
  let seed = 6619;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  ctx.strokeStyle = 'rgba(112, 78, 42, 0.36)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 420; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const ang = rand() * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + Math.cos(ang) * 7, py + Math.sin(ang) * 7);
    ctx.stroke();
  }

  const normCanvas = buildNormalCanvas(heights, size, 3.8);
  return {
    map: finalizeColorTexture(colCanvas, anisotropy, 1, 1),
    normalMap: finalizeDataTexture(normCanvas, anisotropy, 1, 1),
    roughnessMap: finalizeDataTexture(rghCanvas, anisotropy, 1, 1),
  };
}

/**
 * PBR Wet Mossy Granite Cliff Texture Set (slate-grey strata laced with emerald moss).
 */
export function createMossyRockTextures(anisotropy: number): PbrTextureSet {
  const size = 256;
  const [colCanvas, ctx] = makeCanvas(size, size);
  const [rghCanvas, rCtx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const heights = new Float32Array(size * size);
  const d = img.data;
  const rd = rImg.data;

  for (let y = 0; y < size; y++) {
    const ny = (y / size) * 4;
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * 4;
      const n1 = desertNoise.periodicNoise2D(nx, ny, 4, 4) * 0.5 + 0.5;
      const n2 = desertNoise.periodicNoise2D(nx * 2, ny * 2, 8, 8) * 0.5 + 0.5;
      const n3 = desertNoise.periodicNoise2D(nx * 4, ny * 4, 16, 16) * 0.5 + 0.5;
      const crack = Math.max(0, 1 - Math.abs(n2 - 0.5) * 9.0) * 0.28;
      const h = Math.max(0, Math.min(1, n1 * 0.45 + n2 * 0.35 + n3 * 0.2 - crack));
      heights[y * size + x] = h;

      // Dark wet granite slate with organic irregular emerald moss patches
      const moss = Math.max(0, Math.min(1, (n1 * 0.6 + n2 * 0.4 - 0.48) * 3.4));
      const base = 36 + h * 58;
      const r = base * (1 - moss) + (34 + n3 * 16) * moss;
      const g = (base * 1.04) * (1 - moss) + (68 + n3 * 28) * moss;
      const b = (base * 1.07) * (1 - moss) + (32 + n3 * 14) * moss;

      const idx = (y * size + x) * 4;
      d[idx] = Math.round(Math.min(255, Math.max(0, r)));
      d[idx + 1] = Math.round(Math.min(255, Math.max(0, g)));
      d[idx + 2] = Math.round(Math.min(255, Math.max(0, b)));
      d[idx + 3] = 255;

      const rv = Math.round(Math.min(255, Math.max(92, (0.64 - h * 0.20 + moss * 0.28) * 255)));
      rd[idx] = rv;
      rd[idx + 1] = rv;
      rd[idx + 2] = rv;
      rd[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  const normCanvas = buildNormalCanvas(heights, size, 4.8);

  return {
    map: finalizeColorTexture(colCanvas, anisotropy, 2, 2),
    normalMap: finalizeDataTexture(normCanvas, anisotropy, 2, 2),
    roughnessMap: finalizeDataTexture(rghCanvas, anisotropy, 2, 2),
  };
}

export function createStartBannerTexture(anisotropy: number): THREE.CanvasTexture {
  // Match physical gantry aspect ratio (~21.4 : 2.8 => ~7.6 : 1) so typography is unstretched
  const w = 1536;
  const h = 200;
  const [canvas, ctx] = makeCanvas(w, h);

  ctx.fillStyle = '#18100c';
  ctx.fillRect(0, 0, w, h);

  // Checkered left & right rally flags
  const cell = 25;
  for (let r = 0; r < h / cell; r++) {
    for (let c = 0; c < 6; c++) {
      const white = (r + c) % 2 === 0;
      ctx.fillStyle = white ? '#fff4e0' : '#1b120d';
      ctx.fillRect(c * cell, r * cell, cell, cell);
      ctx.fillRect(w - (c + 1) * cell, r * cell, cell, cell);
    }
  }

  // Amber top & bottom stripes
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(150, 0, w - 300, 14);
  ctx.fillRect(150, h - 14, w - 300, 14);

  // Crisp unstretched title text on gantry
  ctx.fillStyle = '#fff5e4';
  ctx.font = 'italic 700 96px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SOLAR DRIFT', w * 0.5, h * 0.53);

  return finalizeColorTexture(canvas, anisotropy, 1, 1);
}

export function createCheckeredLineTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 64;
  const [canvas, ctx] = makeCanvas(w, h);
  const cell = 32;
  for (let r = 0; r < h / cell; r++) {
    for (let c = 0; c < w / cell; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#fff5e2' : '#1e1612';
      ctx.fillRect(c * cell, r * cell, cell, cell);
    }
  }
  return finalizeColorTexture(canvas, anisotropy, 1, 1);
}

export function createBoostPadTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const [canvas, ctx] = makeCanvas(w, h);

  ctx.fillStyle = '#13202a';
  ctx.fillRect(0, 0, w, h);

  // Glowing side rails
  ctx.fillStyle = '#0ea5e9';
  ctx.fillRect(8, 0, 14, h);
  ctx.fillRect(w - 22, 0, 14, h);

  // Forward chevrons
  for (let i = 0; i < 4; i++) {
    const cy = i * 128 + 64;
    ctx.strokeStyle = i % 2 === 0 ? '#38bdf8' : '#fbbf24';
    ctx.lineWidth = 26;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(46, cy + 40);
    ctx.lineTo(w * 0.5, cy - 36);
    ctx.lineTo(w - 46, cy + 40);
    ctx.stroke();
  }

  return finalizeColorTexture(canvas, anisotropy, 1, 1);
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(18, 10, 4, 0.72)');
  grad.addColorStop(0.55, 'rgba(24, 14, 6, 0.36)');
  grad.addColorStop(1, 'rgba(24, 14, 6, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * High-resolution alpha-cut conifer branch & pine-needle spray texture.
 * Transparent background with central woody twig, lateral shoots, and hundreds of layered needles.
 */
export function createPineNeedleBranchTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);

  let seed = 88421;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const drawNeedlesAlong = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    count: number,
    maxLen: number,
    width: number,
    shadeBias: number
  ) => {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const baseAng = Math.atan2(dy, dx);
    for (let i = 0; i < count; i++) {
      const t = i / Math.max(1, count - 1);
      const px = x0 + dx * t;
      const py = y0 + dy * t;
      for (const side of [-1, 1]) {
        const taper = 0.52 + 0.62 * Math.sin(Math.min(1, t * 0.92 + 0.08) * Math.PI);
        const len = maxLen * taper * (0.72 + rand() * 0.48);
        const spread = side * (0.48 + rand() * 0.62);
        const ang = baseAng + spread;
        const tipX = px + Math.cos(ang) * len;
        const tipY = py + Math.sin(ang) * len;
        const tone = Math.max(0, Math.min(1, t * 0.55 + shadeBias + (rand() - 0.3) * 0.42));
        const r = Math.round(28 + tone * 46);
        const g = Math.round(62 + tone * 78);
        const b = Math.round(28 + tone * 30);

        ctx.strokeStyle = `rgb(${r},${g},${b})`;
        ctx.lineWidth = width * (1.05 + rand() * 0.5);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.quadraticCurveTo(
          (px + tipX) * 0.5 + side * 4,
          (py + tipY) * 0.5 - 3,
          tipX,
          tipY
        );
        ctx.stroke();
      }
    }
  };

  // Central woody stem running bottom -> top with gentle organic curve
  ctx.strokeStyle = '#3c2a1b';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.96);
  ctx.quadraticCurveTo(size * 0.48, size * 0.55, size * 0.5, size * 0.14);
  ctx.stroke();

  // Back dark shadow needle pass for lush volumetric depth
  const sideShoots: Array<{ t: number; side: number; len: number; ang: number }> = [
    { t: 0.18, side: -1, len: 185, ang: -0.62 },
    { t: 0.21, side: 1, len: 180, ang: 0.62 },
    { t: 0.33, side: -1, len: 170, ang: -0.58 },
    { t: 0.36, side: 1, len: 168, ang: 0.56 },
    { t: 0.49, side: -1, len: 148, ang: -0.54 },
    { t: 0.52, side: 1, len: 146, ang: 0.52 },
    { t: 0.64, side: -1, len: 118, ang: -0.48 },
    { t: 0.67, side: 1, len: 116, ang: 0.48 },
    { t: 0.78, side: -1, len: 84, ang: -0.44 },
    { t: 0.81, side: 1, len: 80, ang: 0.44 },
  ];

  // Woody lateral twigs
  ctx.strokeStyle = '#362618';
  ctx.lineWidth = 5;
  for (const s of sideShoots) {
    const sx = size * 0.5;
    const sy = size * (0.96 - s.t * 0.8);
    const ex = sx + Math.sin(s.ang) * s.len;
    const ey = sy - Math.cos(s.ang) * s.len;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    drawNeedlesAlong(sx, sy, ex, ey, 16, 46, 7.2, -0.18);
  }

  // Main stem dark under-needles + bright outer needle sprays
  drawNeedlesAlong(size * 0.5, size * 0.92, size * 0.5, size * 0.14, 34, 62, 7.5, -0.16);
  for (const s of sideShoots) {
    const sx = size * 0.5;
    const sy = size * (0.96 - s.t * 0.8);
    const ex = sx + Math.sin(s.ang) * s.len;
    const ey = sy - Math.cos(s.ang) * s.len;
    drawNeedlesAlong(sx, sy, ex, ey, 18, 42, 5.2, 0.28);
  }
  drawNeedlesAlong(size * 0.5, size * 0.9, size * 0.5, size * 0.1, 32, 52, 5.4, 0.34);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(8, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Alpha-cut feathered woodland fern frond texture with paired serrated pinnae leaflets.
 */
export function createFernFrondTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const [canvas, ctx] = makeCanvas(w, h);
  ctx.clearRect(0, 0, w, h);

  // Stem spine
  ctx.strokeStyle = '#25421f';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h * 0.98);
  ctx.lineTo(w * 0.5, h * 0.04);
  ctx.stroke();

  const pairs = 22;
  for (let i = 0; i < pairs; i++) {
    const t = i / (pairs - 1);
    const py = h * (0.92 - t * 0.84);
    const env = Math.sin(Math.pow(t, 0.72) * Math.PI);
    const len = 108 * Math.max(0.16, env);
    for (const side of [-1, 1]) {
      const shade = Math.round(78 + t * 56);
      ctx.fillStyle = `rgb(${Math.round(shade * 0.58)}, ${shade + 42}, ${Math.round(shade * 0.44)})`;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, py + 8);
      ctx.quadraticCurveTo(
        w * 0.5 + side * len * 0.55,
        py - 16,
        w * 0.5 + side * len,
        py - 6
      );
      ctx.quadraticCurveTo(
        w * 0.5 + side * len * 0.52,
        py + 10,
        w * 0.5,
        py - 4
      );
      ctx.closePath();
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(8, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Soft feathered radial canopy ground shadow texture dappled with sunlit needle gaps.
 */
export function createSoftCanopyShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(8, 16, 11, 0.62)');
  grad.addColorStop(0.45, 'rgba(10, 20, 14, 0.42)');
  grad.addColorStop(0.78, 'rgba(12, 22, 16, 0.16)');
  grad.addColorStop(1, 'rgba(12, 22, 16, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Punch subtle sunlit dapple flecks through the outer canopy shadow ring
  let seed = 9091;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 24; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = 16 + rand() * 34;
    const cx = size * 0.5 + Math.cos(ang) * rad;
    const cy = size * 0.5 + Math.sin(ang) * rad;
    const r = 4 + rand() * 9;
    const fg = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    fg.addColorStop(0, 'rgba(0,0,0,0.52)');
    fg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * PBR Silver Birch / Aspen Bark Texture Set: papery chalk-white bark with dark horizontal lenticels.
 */
export function createBirchBarkTextures(anisotropy: number): PbrTextureSet {
  const size = 256;
  const [colCanvas, ctx] = makeCanvas(size, size);
  const [rghCanvas, rCtx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const heights = new Float32Array(size * size);
  const d = img.data;
  const rd = rImg.data;

  for (let y = 0; y < size; y++) {
    const ny = (y / size) * 8;
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * 4;
      const paper = desertNoise.periodicNoise2D(nx, ny, 4, 8) * 0.5 + 0.5;
      const band = desertNoise.periodicNoise2D(nx * 2, ny * 6, 8, 48) * 0.5 + 0.5;
      const baseScar = y > size * 0.78 ? Math.min(1, (y / size - 0.78) * 4.2) * (0.45 + paper * 0.55) : 0;
      const h = Math.max(0, Math.min(1, 0.72 + paper * 0.22 - baseScar * 0.5));
      heights[y * size + x] = h;

      // Subtle dark lenticel dashes
      const knotMask = band < 0.23 && paper > 0.35 ? (0.23 - band) * 3.8 : 0;
      const dark = Math.min(1, knotMask + baseScar * 0.85);

      const r = (188 + paper * 26) * (1 - dark) + 42 * dark;
      const g = (181 + paper * 24) * (1 - dark) + 37 * dark;
      const b = (166 + paper * 20) * (1 - dark) + 33 * dark;

      const idx = (y * size + x) * 4;
      d[idx] = Math.round(Math.min(255, Math.max(0, r)));
      d[idx + 1] = Math.round(Math.min(255, Math.max(0, g)));
      d[idx + 2] = Math.round(Math.min(255, Math.max(0, b)));
      d[idx + 3] = 255;

      const rv = Math.round(Math.min(255, Math.max(120, (0.72 + dark * 0.24) * 255)));
      rd[idx] = rv;
      rd[idx + 1] = rv;
      rd[idx + 2] = rv;
      rd[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Crisp horizontal papery bark striations
  let seed = 4119;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 110; i++) {
    const sx = rand() * size;
    const sy = rand() * size;
    const len = 10 + rand() * 34;
    ctx.fillStyle = rand() > 0.35 ? 'rgba(42, 34, 28, 0.72)' : 'rgba(92, 82, 68, 0.45)';
    ctx.fillRect(sx, sy, len, 1.8 + rand() * 3.2);
  }

  const normCanvas = buildNormalCanvas(heights, size, 3.6);
  return {
    map: finalizeColorTexture(colCanvas, anisotropy, 1, 2),
    normalMap: finalizeDataTexture(normCanvas, anisotropy, 1, 2),
    roughnessMap: finalizeDataTexture(rghCanvas, anisotropy, 1, 2),
  };
}

/**
 * Alpha-cut broadleaf twig & foliage cluster texture.
 * 'birch': sunlit golden-chartreuse/amber serrated aspen leaves.
 * 'oak': lush deep olive-emerald & warm russet oak/maple leaves.
 */
export function createBroadleafClusterTexture(
  anisotropy: number,
  species: 'birch' | 'oak'
): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);

  let seed = species === 'birch' ? 61231 : 94711;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Delicate dark branching twigs anchoring the leaf spray
  ctx.strokeStyle = species === 'birch' ? '#4a3d33' : '#3a2b1e';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.94);
  ctx.quadraticCurveTo(size * 0.47, size * 0.55, size * 0.5, size * 0.16);
  ctx.stroke();

  const branches = [
    [0.5, 0.74, 0.24, 0.54],
    [0.5, 0.7, 0.78, 0.5],
    [0.49, 0.5, 0.2, 0.3],
    [0.51, 0.46, 0.8, 0.28],
    [0.5, 0.32, 0.34, 0.14],
    [0.5, 0.3, 0.68, 0.14],
  ];
  ctx.lineWidth = 4;
  for (const [x0, y0, x1, y1] of branches) {
    ctx.beginPath();
    ctx.moveTo(size * x0, size * y0);
    ctx.lineTo(size * x1, size * y1);
    ctx.stroke();
  }

  // Paint ~130 crisp layered leaves around the cluster with rich natural hue variation
  const leafCount = species === 'birch' ? 145 : 125;
  for (let i = 0; i < leafCount; i++) {
    const ang = rand() * Math.PI * 2;
    const dist = Math.pow(rand(), 0.62) * (size * 0.41);
    const lx = size * 0.5 + Math.cos(ang) * dist;
    const ly = size * 0.47 + Math.sin(ang) * dist * 0.96;
    const rot = rand() * Math.PI * 2;
    const lw = (species === 'birch' ? 22 : 28) + rand() * 22;
    const lh = lw * (species === 'birch' ? 0.68 : 0.78);
    const t = rand();

    let r: number;
    let g: number;
    let b: number;
    if (species === 'birch') {
      // Warm golden autumn-break birch mixed with fresh chartreuse highlights
      if (t < 0.52) {
        r = 166 + rand() * 68;
        g = 148 + rand() * 58;
        b = 34 + rand() * 24;
      } else if (t < 0.82) {
        r = 112 + rand() * 48;
        g = 138 + rand() * 52;
        b = 38 + rand() * 26;
      } else {
        r = 198 + rand() * 42;
        g = 110 + rand() * 44;
        b = 32 + rand() * 20;
      }
    } else {
      // Rich woodland olive-emerald oak with subtle sunlit bronze-russet tips
      if (t < 0.76) {
        r = 44 + rand() * 54;
        g = 86 + rand() * 66;
        b = 32 + rand() * 28;
      } else {
        r = 116 + rand() * 54;
        g = 88 + rand() * 42;
        b = 34 + rand() * 20;
      }
    }

    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(rot);
    ctx.fillStyle = `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
    ctx.beginPath();
    ctx.moveTo(-lw * 0.5, 0);
    if (species === 'oak') {
      // Lobed oak/maple silhouette
      ctx.quadraticCurveTo(-lw * 0.3, -lh * 0.7, -lw * 0.05, -lh * 0.48);
      ctx.quadraticCurveTo(lw * 0.2, -lh * 0.78, lw * 0.5, 0);
      ctx.quadraticCurveTo(lw * 0.2, lh * 0.78, -lw * 0.05, lh * 0.48);
      ctx.quadraticCurveTo(-lw * 0.3, lh * 0.7, -lw * 0.5, 0);
    } else {
      // Pointed birch leaf blade
      ctx.quadraticCurveTo(0, -lh * 0.72, lw * 0.56, 0);
      ctx.quadraticCurveTo(0, lh * 0.72, -lw * 0.5, 0);
    }
    ctx.closePath();
    ctx.fill();

    // Fine central vein highlight
    ctx.strokeStyle = `rgba(${Math.min(255, Math.round(r + 36))}, ${Math.min(255, Math.round(g + 36))}, ${Math.min(255, Math.round(b + 20))}, 0.55)`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-lw * 0.4, 0);
    ctx.lineTo(lw * 0.36, 0);
    ctx.stroke();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(8, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * PBR Timber Cabin Log-Wall Texture Set: warm weathered cedar logs with dark chinking seams.
 */
export function createWoodCabinTextures(anisotropy: number): PbrTextureSet {
  const size = 256;
  const [colCanvas, ctx] = makeCanvas(size, size);
  const [rghCanvas, rCtx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const heights = new Float32Array(size * size);
  const d = img.data;
  const rd = rImg.data;
  const courses = 8;

  for (let y = 0; y < size; y++) {
    const coursePos = ((y / size) * courses) % 1;
    const courseIdx = Math.floor((y / size) * courses);
    const bulge = Math.sin(coursePos * Math.PI);
    const seam = coursePos < 0.08 || coursePos > 0.92 ? 0.25 : 1.0;

    for (let x = 0; x < size; x++) {
      const grain = desertNoise.periodicNoise2D((x / size) * 4 + courseIdx * 1.7, (y / size) * 18, 4, 18) * 0.5 + 0.5;
      const fine = desertNoise.periodicNoise2D((x / size) * 12, (y / size) * 32, 12, 32) * 0.2;
      const h = Math.max(0, Math.min(1, bulge * 0.72 + grain * 0.22 + fine) * seam);
      heights[y * size + x] = h;

      // Warm honey-walnut weathered timber logs with dark chinking lines
      const tone = 0.76 + (courseIdx % 3) * 0.08 + grain * 0.26;
      const r = seam < 0.5 ? 58 : 138 * tone * (0.65 + bulge * 0.42);
      const g = seam < 0.5 ? 48 : 88 * tone * (0.65 + bulge * 0.42);
      const b = seam < 0.5 ? 38 : 52 * tone * (0.65 + bulge * 0.42);

      const idx = (y * size + x) * 4;
      d[idx] = Math.round(Math.min(255, Math.max(0, r)));
      d[idx + 1] = Math.round(Math.min(255, Math.max(0, g)));
      d[idx + 2] = Math.round(Math.min(255, Math.max(0, b)));
      d[idx + 3] = 255;

      const rv = Math.round(Math.min(255, Math.max(105, (0.86 - bulge * 0.2 + fine * 0.1) * 255)));
      rd[idx] = rv;
      rd[idx + 1] = rv;
      rd[idx + 2] = rv;
      rd[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const normCanvas = buildNormalCanvas(heights, size, 4.8);
  return {
    map: finalizeColorTexture(colCanvas, anisotropy, 2, 1),
    normalMap: finalizeDataTexture(normCanvas, anisotropy, 2, 1),
    roughnessMap: finalizeDataTexture(rghCanvas, anisotropy, 2, 1),
  };
}

/**
 * PBR Dark Weathered Cedar Roof Shingle Texture Set with subtle moss specks.
 */
export function createRoofShingleTextures(anisotropy: number): PbrTextureSet {
  const size = 256;
  const [colCanvas, ctx] = makeCanvas(size, size);
  const [rghCanvas, rCtx] = makeCanvas(size, size);
  const heights = new Float32Array(size * size);

  ctx.fillStyle = '#2d241f';
  ctx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#b4b4b4';
  rCtx.fillRect(0, 0, size, size);

  let seed = 51923;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const rows = 10;
  const rowH = size / rows;
  const cols = 8;
  const colW = size / cols;

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : colW * 0.5;
    for (let c = -1; c <= cols; c++) {
      const sx = c * colW + offset;
      const sy = r * rowH;
      const shade = 0.72 + rand() * 0.52;
      const moss = rand() > 0.76 ? 1 : 0;
      const cr = Math.round(moss ? 52 * shade : 66 * shade);
      const cg = Math.round(moss ? 78 * shade : 52 * shade);
      const cb = Math.round(moss ? 42 * shade : 44 * shade);
      ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
      ctx.fillRect(sx + 1, sy + 1, colW - 2, rowH - 2);
      ctx.strokeStyle = 'rgba(12, 9, 7, 0.7)';
      ctx.lineWidth = 2;
      ctx.strokeRect(sx + 1, sy + 1, colW - 2, rowH - 2);

      const rv = Math.round(moss ? 225 : 132 + rand() * 64);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(sx + 1, sy + 1, colW - 2, rowH - 2);

      for (let py = Math.max(0, Math.floor(sy)); py < Math.min(size, Math.floor(sy + rowH)); py++) {
        const slope = ((py - sy) / rowH) * 0.65 + 0.25;
        for (let px = Math.max(0, Math.floor(sx)); px < Math.min(size, Math.floor(sx + colW)); px++) {
          const edge = px === Math.floor(sx) || py === Math.floor(sy + rowH - 1) ? 0.15 : 1;
          heights[py * size + px] = slope * edge;
        }
      }
    }
  }

  const normCanvas = buildNormalCanvas(heights, size, 4.2);
  return {
    map: finalizeColorTexture(colCanvas, anisotropy, 2, 2),
    normalMap: finalizeDataTexture(normCanvas, anisotropy, 2, 2),
    roughnessMap: finalizeDataTexture(rghCanvas, anisotropy, 2, 2),
  };
}

export function createSkyDomeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: new THREE.Vector3(-0.35, 0.24, -0.9).normalize() },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(worldPos.xyz);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vWorldDir;
      uniform vec3 uSunDir;

      void main() {
        vec3 d = normalize(vWorldDir);
        float h = clamp(d.y, 0.0, 1.0);

        // Rich golden-hour Mojave desert sky gradient
        vec3 horizon = vec3(0.92, 0.67, 0.44);
        vec3 midSky = vec3(0.45, 0.62, 0.80);
        vec3 zenith = vec3(0.16, 0.33, 0.60);

        vec3 col = mix(horizon, midSky, smoothstep(0.0, 0.28, h));
        col = mix(col, zenith, smoothstep(0.22, 0.85, h));

        // Warm dusty glow band near the horizon
        float dust = exp(-abs(d.y) * 9.0);
        col = mix(col, vec3(0.96, 0.72, 0.45), dust * 0.48);

        // Crisp desert sun disc + warm halo
        float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
        col += vec3(1.0, 0.72, 0.36) * pow(sunDot, 12.0) * 0.45;
        col += vec3(1.0, 0.94, 0.78) * smoothstep(0.9965, 0.9985, sunDot) * 1.6;

        // Subtle below-horizon warm ground bounce
        if (d.y < 0.0) {
          col = mix(horizon, vec3(0.68, 0.44, 0.24), clamp(-d.y * 4.0, 0.0, 1.0));
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}
