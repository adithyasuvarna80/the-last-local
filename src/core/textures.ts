// Procedural PBR texture generation: albedo + normal + roughness maps built from
// seamless fractal noise on canvases. Swap any of these for real scanned textures
// (e.g. from ambientCG / Poly Haven) by loading files into the same material slots.
import * as THREE from 'three';

// ---------- seeded RNG + periodic value noise (tileable) ----------
function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class PeriodicNoise {
  private lattice: Float32Array;
  constructor(private period: number, rng: () => number) {
    this.lattice = new Float32Array(period * period);
    for (let i = 0; i < this.lattice.length; i++) this.lattice[i] = rng();
  }
  sample(x: number, y: number): number {
    const p = this.period;
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const x0 = ((xi % p) + p) % p, y0 = ((yi % p) + p) % p;
    const x1 = (x0 + 1) % p, y1 = (y0 + 1) % p;
    const sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf);
    const L = this.lattice;
    const a = L[y0 * p + x0], b = L[y0 * p + x1], c = L[y1 * p + x0], d = L[y1 * p + x1];
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }
}

/** Tileable fBm returning values in 0..1. */
function makeFbm(seed: number, basePeriod: number, octaves: number) {
  const rng = mulberry32(seed);
  const layers: PeriodicNoise[] = [];
  for (let o = 0; o < octaves; o++) layers.push(new PeriodicNoise(basePeriod * 2 ** o, rng));
  return (u: number, v: number): number => {
    let sum = 0, amp = 0.5, norm = 0;
    for (let o = 0; o < octaves; o++) {
      const f = basePeriod * 2 ** o;
      sum += layers[o].sample(u * f, v * f) * amp;
      norm += amp;
      amp *= 0.5;
    }
    return sum / norm;
  };
}

type RGB = [number, number, number];
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

export interface SurfaceSpec {
  size?: number;
  seed: number;
  colorA: RGB; // dark tone (0-255)
  colorB: RGB; // light tone
  /** base noise period in lattice cells across the tile */
  freq?: number;
  octaves?: number;
  contrast?: number;
  normalStrength?: number;
  roughness?: number;
  roughnessVar?: number;
  metalness?: number;
  /** optional overlay tint blended by a second noise (stains, moss, rust) */
  stain?: { color: RGB; amount: number; freq?: number; seedOffset?: number; heightEffect?: number };
  /** draws extra features (cracks, bricks, planks) into albedo & height canvases */
  features?: (a: CanvasRenderingContext2D, h: CanvasRenderingContext2D, size: number, rng: () => number) => void;
  repeat?: [number, number];
}

function canvasOf(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d', { willReadFrequently: true })!];
}

function normalFromHeight(hCtx: CanvasRenderingContext2D, size: number, strength: number): HTMLCanvasElement {
  const src = hCtx.getImageData(0, 0, size, size).data;
  const [nc, nctx] = canvasOf(size);
  const out = nctx.createImageData(size, size);
  const H = (x: number, y: number) => src[(((y + size) % size) * size + ((x + size) % size)) * 4] / 255;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * strength;
      const dy = (H(x, y + 1) - H(x, y - 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      out.data[i] = ((-dx / len) * 0.5 + 0.5) * 255;
      out.data[i + 1] = ((dy / len) * 0.5 + 0.5) * 255; // OpenGL convention (+Y up)
      out.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      out.data[i + 3] = 255;
    }
  }
  nctx.putImageData(out, 0, 0);
  return nc;
}

function asTexture(c: HTMLCanvasElement, rep: [number, number], srgb: boolean): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rep[0], rep[1]);
  t.anisotropy = 8;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return t;
}

export function buildSurface(spec: SurfaceSpec): THREE.MeshStandardMaterial {
  const size = spec.size ?? 512;
  const rng = mulberry32(spec.seed * 7919 + 13);
  const base = makeFbm(spec.seed, spec.freq ?? 4, spec.octaves ?? 5);
  const detail = makeFbm(spec.seed + 101, (spec.freq ?? 4) * 4, 3);
  const stainN = spec.stain ? makeFbm(spec.seed + 303 + (spec.stain.seedOffset ?? 0), spec.stain.freq ?? 3, 5) : null;

  const [aC, aCtx] = canvasOf(size);
  const [hC, hCtx] = canvasOf(size);
  const aImg = aCtx.createImageData(size, size);
  const hImg = hCtx.createImageData(size, size);
  const contrast = spec.contrast ?? 1.4;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      let n = base(u, v) * 0.8 + detail(u, v) * 0.2;
      n = clamp01((n - 0.5) * contrast + 0.5);
      let col = mix(spec.colorA, spec.colorB, n);
      let hgt = n;
      if (stainN && spec.stain) {
        const s = clamp01((stainN(u, v) - (1 - spec.stain.amount)) * 4);
        col = mix(col, spec.stain.color, s * 0.85);
        hgt = lerp(hgt, hgt * 0.6 + 0.2, s * (spec.stain.heightEffect ?? 0.5));
      }
      const i = (y * size + x) * 4;
      aImg.data[i] = col[0]; aImg.data[i + 1] = col[1]; aImg.data[i + 2] = col[2]; aImg.data[i + 3] = 255;
      const hv = hgt * 255;
      hImg.data[i] = hImg.data[i + 1] = hImg.data[i + 2] = hv; hImg.data[i + 3] = 255;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  hCtx.putImageData(hImg, 0, 0);
  spec.features?.(aCtx, hCtx, size, rng);

  const normalC = normalFromHeight(hCtx, size, spec.normalStrength ?? 2.2);

  // roughness: from height contrast (low spots rougher) around a base value
  const [rC, rCtx] = canvasOf(size);
  const hData = hCtx.getImageData(0, 0, size, size).data;
  const rImg = rCtx.createImageData(size, size);
  const rBase = spec.roughness ?? 0.85, rVar = spec.roughnessVar ?? 0.18;
  for (let i = 0; i < size * size; i++) {
    const r = clamp01(rBase + (0.5 - hData[i * 4] / 255) * rVar * 2);
    // glTF packs roughness in the green channel
    rImg.data[i * 4] = 0; rImg.data[i * 4 + 1] = r * 255; rImg.data[i * 4 + 2] = 0; rImg.data[i * 4 + 3] = 255;
  }
  rCtx.putImageData(rImg, 0, 0);

  const rep: [number, number] = [1, 1]; // world-scale UVs are applied per-mesh (worldScaleBoxUVs / withRepeat)
  return new THREE.MeshStandardMaterial({
    map: asTexture(aC, rep, true),
    normalMap: asTexture(normalC, rep, false),
    roughnessMap: asTexture(rC, rep, false),
    roughness: 1,
    metalness: spec.metalness ?? 0,
  });
}

// ---------- feature helpers ----------
function crack(ctx: CanvasRenderingContext2D, rng: () => number, size: number, color: string, width: number, len: number) {
  let x = rng() * size, y = rng() * size;
  let ang = rng() * Math.PI * 2;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (let i = 0; i < len; i++) {
    ang += (rng() - 0.5) * 0.9;
    x += Math.cos(ang) * (6 + rng() * 10);
    y += Math.sin(ang) * (6 + rng() * 10);
    ctx.lineTo(x, y);
  }
  ctx.stroke();
}

function drawBricks(a: CanvasRenderingContext2D, h: CanvasRenderingContext2D, size: number, rng: () => number, rows: number, cols: number) {
  const bh = size / rows, bw = size / cols;
  a.save(); h.save();
  for (let r = 0; r < rows; r++) {
    const off = r % 2 ? bw / 2 : 0;
    for (let c = -1; c < cols + 1; c++) {
      const x = c * bw + off, y = r * bh;
      const shade = (rng() - 0.5) * 36;
      a.fillStyle = `rgba(${shade > 0 ? 255 : 0},${shade > 0 ? 220 : 0},${shade > 0 ? 200 : 0},${Math.abs(shade) / 255})`;
      a.fillRect(x, y, bw, bh);
      h.fillStyle = `rgba(255,255,255,${rng() * 0.12})`;
      h.fillRect(x, y, bw, bh);
    }
  }
  a.strokeStyle = 'rgba(20,22,22,0.85)'; a.lineWidth = 3;
  h.strokeStyle = '#000'; h.lineWidth = 4;
  for (const ctx of [a, h]) {
    for (let r = 0; r <= rows; r++) { ctx.beginPath(); ctx.moveTo(0, r * bh); ctx.lineTo(size, r * bh); ctx.stroke(); }
    for (let r = 0; r < rows; r++) {
      const off = r % 2 ? bw / 2 : 0;
      for (let c = -1; c <= cols; c++) { ctx.beginPath(); ctx.moveTo(c * bw + off, r * bh); ctx.lineTo(c * bw + off, (r + 1) * bh); ctx.stroke(); }
    }
  }
  a.restore(); h.restore();
}

function drawPlanks(a: CanvasRenderingContext2D, h: CanvasRenderingContext2D, size: number, rng: () => number, count: number) {
  const pw = size / count;
  for (let i = 0; i < count; i++) {
    const shade = (rng() - 0.5) * 50;
    a.fillStyle = `rgba(${shade > 0 ? 200 : 0},${shade > 0 ? 160 : 0},${shade > 0 ? 120 : 0},${Math.abs(shade) / 255})`;
    a.fillRect(i * pw, 0, pw, size);
    // grain streaks
    for (let g = 0; g < 14; g++) {
      const gx = i * pw + rng() * pw;
      a.strokeStyle = `rgba(10,6,3,${0.1 + rng() * 0.2})`; a.lineWidth = 1;
      h.strokeStyle = `rgba(0,0,0,${0.15 + rng() * 0.2})`;
      for (const ctx of [a, h]) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx + (rng() - 0.5) * 6, size); ctx.stroke(); }
    }
    a.strokeStyle = 'rgba(0,0,0,0.9)'; a.lineWidth = 3;
    h.strokeStyle = '#000'; h.lineWidth = 4;
    for (const ctx of [a, h]) { ctx.beginPath(); ctx.moveTo(i * pw, 0); ctx.lineTo(i * pw, size); ctx.stroke(); }
  }
}

function drawTiles(a: CanvasRenderingContext2D, h: CanvasRenderingContext2D, size: number, rng: () => number, n: number) {
  const s = size / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const shade = (rng() - 0.5) * 30;
    a.fillStyle = `rgba(${shade > 0 ? 255 : 0},${shade > 0 ? 255 : 0},${shade > 0 ? 255 : 0},${Math.abs(shade) / 255})`;
    a.fillRect(x * s, y * s, s, s);
  }
  a.strokeStyle = 'rgba(10,12,12,0.9)'; a.lineWidth = 3;
  h.strokeStyle = '#000'; h.lineWidth = 4;
  for (const ctx of [a, h]) {
    for (let i = 0; i <= n; i++) {
      ctx.beginPath(); ctx.moveTo(i * s, 0); ctx.lineTo(i * s, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * s); ctx.lineTo(size, i * s); ctx.stroke();
    }
  }
}

// ---------- material library ----------
export interface Materials {
  plaster: THREE.MeshStandardMaterial;
  plasterDark: THREE.MeshStandardMaterial;
  brick: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  floorTile: THREE.MeshStandardMaterial;
  mud: THREE.MeshStandardMaterial;
  ballast: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  rust: THREE.MeshStandardMaterial;
  trainPaint: THREE.MeshStandardMaterial;
  trainFloor: THREE.MeshStandardMaterial;
  bark: THREE.MeshStandardMaterial;
  leaves: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  water: THREE.MeshStandardMaterial;
  cloth: THREE.MeshStandardMaterial;
  paper: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  glassDroplets: THREE.MeshStandardMaterial;
  sleeper: THREE.MeshStandardMaterial;
}

export function makeDropletTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvasOf(512);
  const rng = mulberry32(99);
  ctx.clearRect(0, 0, 512, 512);
  for (let i = 0; i < 170; i++) {
    const x = rng() * 512, y = rng() * 512, r = 1.5 + rng() * 5;
    const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r);
    g.addColorStop(0, 'rgba(210,230,240,0.55)');
    g.addColorStop(0.6, 'rgba(120,150,170,0.25)');
    g.addColorStop(1, 'rgba(60,80,100,0.05)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(x, y, r * 0.8, r * 1.15, 0, 0, Math.PI * 2); ctx.fill();
    if (rng() < 0.3) { // runnel
      ctx.strokeStyle = 'rgba(150,180,200,0.12)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rng() - 0.5) * 4, y + 20 + rng() * 60); ctx.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function buildMaterials(onProgress?: (p: number) => void): Materials {
  const total = 14;
  let done = 0;
  const tick = () => onProgress?.(++done / total);

  const plaster = buildSurface({
    seed: 11, colorA: [42, 50, 54], colorB: [96, 108, 108], freq: 3, contrast: 1.5, normalStrength: 2.6, roughness: 0.92,
    stain: { color: [30, 46, 36], amount: 0.5, freq: 3 },
    features: (a, h, s, rng) => {
      for (let i = 0; i < 14; i++) crack(a, rng, s, 'rgba(10,14,16,0.75)', 1.6, 14);
      for (let i = 0; i < 14; i++) crack(h, rng, s, 'rgba(0,0,0,0.9)', 2.6, 14);
      // vertical water streaks
      for (let i = 0; i < 28; i++) {
        const x = rng() * s;
        const g = a.createLinearGradient(0, 0, 0, s);
        g.addColorStop(0, 'rgba(14,20,18,0.0)'); g.addColorStop(0.3, 'rgba(14,20,18,0.28)'); g.addColorStop(1, 'rgba(14,20,18,0.0)');
        a.fillStyle = g; a.fillRect(x, 0, 2 + rng() * 6, s);
      }
    },
  }); tick();

  const plasterDark = buildSurface({
    seed: 12, colorA: [24, 28, 30], colorB: [62, 70, 72], freq: 3, contrast: 1.6, normalStrength: 2.4, roughness: 0.95,
    stain: { color: [18, 30, 22], amount: 0.55, freq: 2 },
  }); tick();

  const brick = buildSurface({
    seed: 21, colorA: [74, 40, 32], colorB: [128, 74, 58], freq: 6, contrast: 1.3, normalStrength: 3.2, roughness: 0.9,
    stain: { color: [30, 46, 30], amount: 0.45, freq: 3 },
    features: (a, h, s, rng) => drawBricks(a, h, s, rng, 12, 6),
  }); tick();

  const concrete = buildSurface({
    seed: 31, colorA: [46, 50, 54], colorB: [96, 100, 100], freq: 4, contrast: 1.5, normalStrength: 2.0, roughness: 0.88,
    stain: { color: [20, 22, 22], amount: 0.5, freq: 3 },
    features: (a, h, s, rng) => { for (let i = 0; i < 8; i++) crack(a, rng, s, 'rgba(8,10,12,0.7)', 1.5, 10); },
  }); tick();

  const floorTile = buildSurface({
    seed: 41, colorA: [34, 38, 38], colorB: [88, 90, 84], freq: 5, contrast: 1.4, normalStrength: 2.6, roughness: 0.6, roughnessVar: 0.3,
    stain: { color: [20, 28, 24], amount: 0.5, freq: 3 },
    features: (a, h, s, rng) => { drawTiles(a, h, s, rng, 4); for (let i = 0; i < 6; i++) crack(a, rng, s, 'rgba(8,10,12,0.7)', 1.5, 10); },
  }); tick();

  const mud = buildSurface({
    seed: 51, colorA: [18, 15, 12], colorB: [58, 46, 34], freq: 5, octaves: 6, contrast: 1.8, normalStrength: 3.4, roughness: 0.45, roughnessVar: 0.35,
    stain: { color: [20, 30, 18], amount: 0.4, freq: 4 },
  }); tick();

  const ballast = buildSurface({
    seed: 61, colorA: [22, 21, 20], colorB: [96, 92, 86], freq: 24, octaves: 3, contrast: 2.6, normalStrength: 5.0, roughness: 0.95,
  }); tick();

  const wood = buildSurface({
    seed: 71, colorA: [32, 20, 12], colorB: [88, 58, 36], freq: 3, contrast: 1.3, normalStrength: 2.4, roughness: 0.8,
    stain: { color: [14, 10, 8], amount: 0.45, freq: 3 },
    features: (a, h, s, rng) => drawPlanks(a, h, s, rng, 4),
  }); tick();

  const rust = buildSurface({
    seed: 81, colorA: [36, 28, 24], colorB: [116, 62, 32], freq: 4, contrast: 1.8, normalStrength: 2.8, roughness: 0.7, metalness: 0.55,
    stain: { color: [50, 54, 58], amount: 0.45, freq: 3 },
  }); tick();

  const trainPaint = buildSurface({
    seed: 91, colorA: [58, 70, 76], colorB: [116, 128, 130], freq: 3, contrast: 1.2, normalStrength: 1.2, roughness: 0.5, metalness: 0.35,
    stain: { color: [40, 32, 24], amount: 0.35, freq: 3 },
  }); tick();

  const trainFloor = buildSurface({
    seed: 92, colorA: [26, 30, 30], colorB: [70, 72, 66], freq: 8, contrast: 1.5, normalStrength: 2.2, roughness: 0.75,
  }); tick();

  const bark = buildSurface({
    seed: 101, colorA: [22, 17, 13], colorB: [70, 56, 42], freq: 4, octaves: 6, contrast: 2.0, normalStrength: 4.0, roughness: 0.95,
    stain: { color: [34, 50, 30], amount: 0.5, freq: 3 },
  }); tick();

  const leaves = new THREE.MeshStandardMaterial({ color: 0x1b2e1d, roughness: 0.85, side: THREE.DoubleSide });
  const steel = new THREE.MeshStandardMaterial({ color: 0x77828d, roughness: 0.35, metalness: 0.9 });
  const water = new THREE.MeshStandardMaterial({ color: 0x0a1014, roughness: 0.04, metalness: 0.15, transparent: true, opacity: 0.88 });
  const cloth = new THREE.MeshStandardMaterial({ color: 0x4d4a44, roughness: 1 });
  const paper = new THREE.MeshStandardMaterial({ color: 0xd8c9a2, roughness: 0.95 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xc89a3e, roughness: 0.28, metalness: 0.9 });
  const glassDroplets = new THREE.MeshStandardMaterial({
    map: makeDropletTexture(), transparent: true, roughness: 0.05, metalness: 0, color: 0xaaccdd, opacity: 0.55, depthWrite: false,
  });
  const sleeper = buildSurface({
    seed: 111, colorA: [44, 44, 42], colorB: [86, 84, 80], freq: 6, contrast: 1.4, normalStrength: 2.2, roughness: 0.9,
  }); tick();

  return {
    plaster, plasterDark, brick, concrete, floorTile, mud, ballast, wood, rust, trainPaint, trainFloor,
    bark, leaves, steel, water, cloth, paper, brass, glassDroplets, sleeper,
  };
}

/** Clone a material with a different UV repeat so one tileable map can cover differently sized surfaces. */
export function withRepeat(m: THREE.MeshStandardMaterial, rx: number, ry: number): THREE.MeshStandardMaterial {
  const c = m.clone();
  for (const key of ['map', 'normalMap', 'roughnessMap'] as const) {
    const t = m[key];
    if (t) {
      const cl = t.clone();
      cl.needsUpdate = true;
      cl.wrapS = cl.wrapT = THREE.RepeatWrapping;
      cl.repeat.set(rx, ry);
      c[key] = cl;
    }
  }
  return c;
}

/** Re-map a box's UVs to world-scale so textures don't stretch on large walls. */
export function worldScaleBoxUVs(geo: THREE.BoxGeometry, w: number, h: number, d: number, tile = 2): void {
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const faces: [number, number][] = [
    [d, h], [d, h], // +x, -x
    [w, d], [w, d], // +y, -y
    [w, h], [w, h], // +z, -z
  ];
  for (let f = 0; f < 6; f++) {
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, (uv.getX(i) * faces[f][0]) / tile, (uv.getY(i) * faces[f][1]) / tile);
    }
  }
  uv.needsUpdate = true;
}

/** Lightweight procedural night-sky environment map so metals, rails and wet puddles catch reflections. */
export function buildNightEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, '#070c18');
  g.addColorStop(0.45, '#132138');
  g.addColorStop(0.55, '#1b1918');
  g.addColorStop(1, '#050608');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 128);

  const moon = ctx.createRadialGradient(64, 34, 0, 64, 34, 34);
  moon.addColorStop(0, 'rgba(200, 222, 255, 0.85)');
  moon.addColorStop(0.35, 'rgba(110, 145, 195, 0.3)');
  moon.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = moon;
  ctx.fillRect(0, 0, 256, 128);

  const sodium = ctx.createRadialGradient(196, 68, 0, 196, 68, 30);
  sodium.addColorStop(0, 'rgba(255, 160, 72, 0.5)');
  sodium.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = sodium;
  ctx.fillRect(0, 0, 256, 128);

  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(tex).texture;
  tex.dispose();
  pmrem.dispose();
  return env;
}
