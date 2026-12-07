import * as THREE from 'three';
import type { CountryCode } from './types.ts';

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

// Fast deterministic pseudo-noise for crisp organic procedural surfaces
function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function heightBufferToNormalCanvas(heights: Float32Array, w: number, h: number, strength = 2.6): HTMLCanvasElement {
  const [canvas, ctx] = createCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const data = img.data;
  for (let y = 0; y < h; y++) {
    const ym = (y - 1 + h) % h;
    const yp = (y + 1) % h;
    for (let x = 0; x < w; x++) {
      const xm = (x - 1 + w) % w;
      const xp = (x + 1) % w;
      const hL = heights[y * w + xm];
      const hR = heights[y * w + xp];
      const hD = heights[ym * w + x];
      const hU = heights[yp * w + x];

      const dx = (hL - hR) * strength;
      const dy = (hD - hU) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * w + x) * 4;
      data[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function smoothNoise2d(x: number, y: number, period: number, seed: number): number {
  const gx = (x / 512) * period;
  const gy = (y / 512) * period;
  const x0 = Math.floor(gx) % period;
  const y0 = Math.floor(gy) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const tx = gx - Math.floor(gx);
  const ty = gy - Math.floor(gy);
  const ux = tx * tx * (3 - 2 * tx);
  const uy = ty * ty * (3 - 2 * ty);

  const v00 = hash2d(x0 + seed, y0 + seed * 1.7);
  const v10 = hash2d(x1 + seed, y0 + seed * 1.7);
  const v01 = hash2d(x0 + seed, y1 + seed * 1.7);
  const v11 = hash2d(x1 + seed, y1 + seed * 1.7);

  const a = v00 + (v10 - v00) * ux;
  const b = v01 + (v11 - v01) * ux;
  return a + (b - a) * uy;
}

export function createSkyDomeTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(1024, 512);
  // Crisp Mediterranean daylight sky matched cleanly to horizon fog (#9ab8cf) at equator (y=256)
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#1e5aa3');
  grad.addColorStop(0.24, '#367ec9');
  grad.addColorStop(0.42, '#62a8e5');
  grad.addColorStop(0.49, '#8cbce0');
  grad.addColorStop(0.55, '#9ab8cf');
  grad.addColorStop(1.0, '#6e8ea8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Bright warm afternoon sun & atmospheric halo
  const sunGrad = ctx.createRadialGradient(735, 198, 6, 735, 198, 220);
  sunGrad.addColorStop(0.0, 'rgba(255, 252, 232, 0.96)');
  sunGrad.addColorStop(0.08, 'rgba(255, 240, 196, 0.72)');
  sunGrad.addColorStop(0.28, 'rgba(253, 218, 152, 0.28)');
  sunGrad.addColorStop(0.65, 'rgba(186, 215, 240, 0.08)');
  sunGrad.addColorStop(1.0, 'rgba(154, 184, 207, 0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(0, 0, 1024, 512);

  // Soft sunlit cumulus / cirrus cloud wisps (toroidally wrapped at x=0/1024 for zero sky seam)
  for (let i = 0; i < 40; i++) {
    const cxBase = hash2d(i, 3) * 1024;
    const cy = 78 + hash2d(i, 9) * 135;
    const rw = 85 + hash2d(i, 14) * 165;
    const rh = 12 + hash2d(i, 21) * 20;
    for (const shift of [0, -1024, 1024]) {
      const cx = cxBase + shift;
      if (cx + rw < 0 || cx - rw > 1024) continue;
      const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rw);
      cg.addColorStop(0, 'rgba(255, 255, 255, 0.24)');
      cg.addColorStop(0.55, 'rgba(242, 248, 255, 0.1)');
      cg.addColorStop(1, 'rgba(242, 248, 255, 0)');
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, rh / rw);
      ctx.translate(-cx, -cy);
      ctx.fillStyle = cg;
      ctx.fillRect(cx - rw, cy - rw, rw * 2, rw * 2);
      ctx.restore();
    }
  }

  // Distant atmospheric blue-green Atlas ridge silhouette along horizon (periodic at u=0/1)
  ctx.fillStyle = '#7d9db8';
  ctx.beginPath();
  ctx.moveTo(0, 268);
  for (let x = 0; x <= 1024; x += 16) {
    const theta = (x / 1024) * Math.PI * 2;
    const ridge = Math.sin(theta * 3) * 6 + Math.cos(theta * 7) * 4 + Math.sin(theta * 11) * 2.2;
    ctx.lineTo(x, 254 - Math.abs(ridge));
  }
  ctx.lineTo(1024, 300);
  ctx.lineTo(0, 300);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function createApocalypticSkyDomeTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(1024, 512);
  // WWIII Post-Nuclear orange-red apocalyptic sky matched seamlessly to horizon fog (#9a3412)
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#2a0705');
  grad.addColorStop(0.22, '#691509');
  grad.addColorStop(0.38, '#a42c0d');
  grad.addColorStop(0.49, '#c94916');
  grad.addColorStop(0.56, '#9a3412');
  grad.addColorStop(1.0, '#5a1e0c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Nuclear ember horizon glow
  const glow = ctx.createRadialGradient(520, 224, 18, 520, 224, 340);
  glow.addColorStop(0.0, 'rgba(255, 165, 64, 0.72)');
  glow.addColorStop(0.24, 'rgba(234, 72, 20, 0.45)');
  glow.addColorStop(0.65, 'rgba(130, 24, 10, 0.16)');
  glow.addColorStop(1.0, 'rgba(40, 8, 5, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1024, 512);

  // Dark soot & ash cloud bands drifting across the red sky (toroidally wrapped)
  for (let i = 0; i < 55; i++) {
    const cxBase = hash2d(i, 71) * 1024;
    const cy = 60 + hash2d(i, 89) * 160;
    const rw = 80 + hash2d(i, 43) * 170;
    const rh = 14 + hash2d(i, 57) * 24;
    for (const shift of [0, -1024, 1024]) {
      const cx = cxBase + shift;
      if (cx + rw < 0 || cx - rw > 1024) continue;
      const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rw);
      cg.addColorStop(0, i % 3 === 0 ? 'rgba(42, 10, 6, 0.38)' : 'rgba(235, 88, 28, 0.2)');
      cg.addColorStop(0.6, 'rgba(105, 24, 10, 0.14)');
      cg.addColorStop(1, 'rgba(80, 20, 8, 0)');
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, rh / rw);
      ctx.translate(-cx, -cy);
      ctx.fillStyle = cg;
      ctx.fillRect(cx - rw, cy - rw, rw * 2, rw * 2);
      ctx.restore();
    }
  }

  // Smoky burnt-crimson distant horizon ridge silhouette (periodic at u=0/1)
  ctx.fillStyle = '#7c280e';
  ctx.beginPath();
  ctx.moveTo(0, 272);
  for (let x = 0; x <= 1024; x += 16) {
    const theta = (x / 1024) * Math.PI * 2;
    const ridge = Math.sin(theta * 3) * 5 + Math.cos(theta * 7) * 3 + Math.sin(theta * 11) * 1.8;
    ctx.lineTo(x, 257 - Math.abs(ridge));
  }
  ctx.lineTo(1024, 300);
  ctx.lineTo(0, 300);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function createForestGroundTextures(maxAnisotropy: number) {
  const size = 512;
  const [albedoCanvas, ctx] = createCanvas(size, size);
  const [roughCanvas, rCtx] = createCanvas(size, size);
  const heights = new Float32Array(size * size);

  const albedoImg = ctx.createImageData(size, size);
  const roughImg = rCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Seamless 4-octave value noise (zero periodic polka-dot artifact)
      const o1 = smoothNoise2d(x, y, 4, 11);
      const o2 = smoothNoise2d(x, y, 8, 29);
      const o3 = smoothNoise2d(x, y, 16, 53);
      const o4 = smoothNoise2d(x, y, 32, 97);
      const micro = hash2d(x * 1.3, y * 1.3);
      // High-detail neutral organic soil/grain albedo tinted by per-vertex biome colors
      // (forest moss, dense heavy-pine humus, golden coastal sand, wet surf & seabed)
      const val = o1 * 0.42 + o2 * 0.28 + o3 * 0.18 + o4 * 0.12;

      heights[y * size + x] = val * 0.8 + micro * 0.2;

      const grain = 196 + val * 38 + micro * 16;
      const idx = (y * size + x) * 4;
      albedoImg.data[idx] = Math.min(255, Math.round(grain));
      albedoImg.data[idx + 1] = Math.min(255, Math.round(grain * 0.99));
      albedoImg.data[idx + 2] = Math.min(255, Math.round(grain * 0.94));
      albedoImg.data[idx + 3] = 255;

      const rough = Math.round(196 + micro * 50);
      roughImg.data[idx] = rough;
      roughImg.data[idx + 1] = rough;
      roughImg.data[idx + 2] = rough;
      roughImg.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(albedoImg, 0, 0);
  rCtx.putImageData(roughImg, 0, 0);

  // Subtle organic micro-flecks & pine-needle stipple
  ctx.lineWidth = 1.0;
  for (let i = 0; i < 1600; i++) {
    const px = hash2d(i, 11) * size;
    const py = hash2d(i, 29) * size;
    const ang = hash2d(i, 47) * Math.PI * 2;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(135, 115, 92, 0.22)' : 'rgba(90, 108, 78, 0.20)';
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + Math.cos(ang) * 4.5, py + Math.sin(ang) * 4.5);
    ctx.stroke();
  }

  const normalCanvas = heightBufferToNormalCanvas(heights, size, size, 2.6);

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(36, 36);
  map.anisotropy = maxAnisotropy;

  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(36, 36);
  normalMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(36, 36);
  roughnessMap.anisotropy = maxAnisotropy;

  return { map, normalMap, roughnessMap };
}

export function createWoodPlankTexture(maxAnisotropy: number) {
  const size = 256;
  const [canvas, ctx] = createCanvas(size, size);
  const heights = new Float32Array(size * size);

  ctx.fillStyle = '#4c3828';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    const plank = Math.floor(y / 32);
    const localY = y % 32;
    const isSeam = localY < 2;
    for (let x = 0; x < size; x++) {
      const grain = Math.sin(x * 0.08 + plank * 3.1 + Math.sin(y * 0.4) * 1.5) * 0.5 + 0.5;
      const noise = hash2d(x * 0.5, y * 0.5);
      const h = isSeam ? 0.1 : 0.45 + grain * 0.35 + noise * 0.15;
      heights[y * size + x] = h;
      const shade = isSeam ? 0.42 : 0.85 + grain * 0.25 + (plank % 2) * 0.08;
      const r = Math.round(78 * shade);
      const g = Math.round(57 * shade);
      const b = Math.round(41 * shade);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }

  const normalCanvas = heightBufferToNormalCanvas(heights, size, size, 3.0);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.anisotropy = maxAnisotropy;

  return { map, normalMap };
}

export function createStoneTexture(maxAnisotropy: number) {
  const size = 256;
  const [canvas, ctx] = createCanvas(size, size);
  const heights = new Float32Array(size * size);
  const img = ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const strata = Math.sin(y * 0.07 + Math.sin(x * 0.05) * 2.2) * 0.5 + 0.5;
      const grain = hash2d(x * 0.6, y * 0.6);
      const pit = hash2d(Math.floor(x / 4), Math.floor(y / 4));
      const h = strata * 0.45 + pit * 0.35 + grain * 0.2;
      heights[y * size + x] = h;
      const v = Math.round(62 + h * 58);
      const idx = (y * size + x) * 4;
      img.data[idx] = v;
      img.data[idx + 1] = v + 3;
      img.data[idx + 2] = v + 7;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const normalCanvas = heightBufferToNormalCanvas(heights, size, size, 3.2);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.anisotropy = maxAnisotropy;

  return { map, normalMap };
}

export function createBarkTexture(maxAnisotropy: number) {
  const [canvas, ctx] = createCanvas(128, 128);
  ctx.fillStyle = '#3f2b1d';
  ctx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 4) {
    ctx.fillStyle = x % 8 === 0 ? '#2b1c12' : '#4d3626';
    ctx.fillRect(x, 0, 2 + (x % 3), 128);
  }
  for (let i = 0; i < 240; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(20,12,8,0.45)' : 'rgba(85,62,42,0.35)';
    ctx.fillRect(hash2d(i, 1) * 128, hash2d(i, 2) * 128, 2, 10 + (i % 12));
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

const camoCache = new Map<CountryCode, THREE.CanvasTexture>();

export function createCamoTexture(country: CountryCode): THREE.CanvasTexture {
  const cached = camoCache.get(country);
  if (cached) return cached;

  const size = 256;
  const [canvas, ctx] = createCanvas(size, size);
  const palettes: Record<CountryCode, [string, string, string, string]> = {
    usa: ['#55604a', '#3d4535', '#877b5a', '#262b21'],
    russia: ['#3a4f3c', '#243226', '#566c4e', '#1a231c'],
    china: ['#415243', '#2d3b2f', '#6b7b61', '#1e2820'],
    algeria: ['#706347', '#504833', '#968159', '#313525'],
    uk: ['#615b48', '#464334', '#8e8464', '#2d2b22'],
  };
  const pal = palettes[country];
  ctx.fillStyle = pal[0];
  ctx.fillRect(0, 0, size, size);

  // Crisp Synty-style angular polygonal camo facets (seamless wrap + multi-scale)
  for (let i = 0; i < 95; i++) {
    ctx.fillStyle = pal[(i % 3) + 1];
    const cx = hash2d(i, 31) * size;
    const cy = hash2d(i, 67) * size;
    const r1 = 12 + hash2d(i, 11) * 26;
    const r2 = 10 + hash2d(i, 17) * 22;
    const ang = hash2d(i, 43) * Math.PI * 2;
    for (const ox of [0, -size, size]) {
      for (const oy of [0, -size, size]) {
        const px = cx + ox;
        const py = cy + oy;
        if (px < -40 || px > size + 40 || py < -40 || py > size + 40) continue;
        ctx.beginPath();
        ctx.moveTo(px + Math.cos(ang) * r1, py + Math.sin(ang) * r2);
        ctx.lineTo(px + Math.cos(ang + 1.3) * r2, py + Math.sin(ang + 1.3) * r1);
        ctx.lineTo(px + Math.cos(ang + 2.6) * r1 * 0.9, py + Math.sin(ang + 2.6) * r2 * 0.9);
        ctx.lineTo(px + Math.cos(ang + 4.1) * r2 * 0.85, py + Math.sin(ang + 4.1) * r1 * 0.85);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  // Subtle tactical ripstop micro-weave & seam lines
  ctx.strokeStyle = 'rgba(15, 18, 15, 0.14)';
  ctx.lineWidth = 1;
  for (let g = 0; g < size; g += 16) {
    ctx.beginPath();
    ctx.moveTo(g, 0);
    ctx.lineTo(g, size);
    ctx.moveTo(0, g);
    ctx.lineTo(size, g);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  camoCache.set(country, tex);
  return tex;
}

let glowHaloTexCache: THREE.CanvasTexture | null = null;
export function createGlowHaloTexture(): THREE.CanvasTexture {
  if (glowHaloTexCache) return glowHaloTexCache;
  const [canvas, ctx] = createCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.24, 'rgba(255, 240, 200, 0.72)');
  grad.addColorStop(0.58, 'rgba(255, 210, 140, 0.18)');
  grad.addColorStop(1.0, 'rgba(255, 180, 90, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  glowHaloTexCache = tex;
  return tex;
}

const corrugatedCache = new Map<string, THREE.CanvasTexture>();
export function createCorrugatedContainerTexture(
  baseHex = '#3c4e3d',
  maxAnisotropy = 4
): THREE.CanvasTexture {
  const key = `${baseHex}_${maxAnisotropy}`;
  const existing = corrugatedCache.get(key);
  if (existing) return existing;

  const size = 256;
  const [canvas, ctx] = createCanvas(size, size);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  // Bold vertical corrugated ribs + recessed shadows (Synty POLYGON shipping container aesthetic)
  for (let x = 0; x < size; x += 16) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.11)';
    ctx.fillRect(x, 0, 6, size);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
    ctx.fillRect(x + 6, 0, 5, size);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
    ctx.fillRect(x + 11, 0, 5, size);
  }
  // Top & bottom welded structural frame rails + subtle weathering
  ctx.fillStyle = 'rgba(15, 20, 24, 0.38)';
  ctx.fillRect(0, 0, size, 16);
  ctx.fillRect(0, size - 16, size, 16);
  ctx.fillStyle = 'rgba(245, 158, 11, 0.75)';
  ctx.fillRect(18, 28, 42, 10);
  ctx.fillStyle = 'rgba(226, 232, 240, 0.55)';
  ctx.fillRect(18, 44, 28, 5);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  corrugatedCache.set(key, tex);
  return tex;
}

let militaryCrateTexCache: THREE.CanvasTexture | null = null;
export function createMilitaryCrateTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  if (militaryCrateTexCache) return militaryCrateTexCache;
  const size = 256;
  const [canvas, ctx] = createCanvas(size, size);
  ctx.fillStyle = '#4c593c';
  ctx.fillRect(0, 0, size, size);
  // Perimeter reinforcement frame & X-bracing slats
  ctx.strokeStyle = '#2d3623';
  ctx.lineWidth = 22;
  ctx.strokeRect(11, 11, size - 22, size - 22);
  ctx.fillStyle = '#3b462e';
  ctx.fillRect(22, 64, size - 44, 14);
  ctx.fillRect(22, size - 78, size - 44, 14);
  // Hardware corner brackets & stencil hazard band
  ctx.fillStyle = '#1f2428';
  for (const [bx, by] of [
    [6, 6],
    [size - 28, 6],
    [6, size - 28],
    [size - 28, size - 28],
  ]) {
    ctx.fillRect(bx, by, 22, 22);
  }
  ctx.fillStyle = '#eab308';
  ctx.fillRect(58, 110, 140, 32);
  ctx.fillStyle = '#1e293b';
  ctx.font = 'bold 20px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('7.62 NATO', 128, 133);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  militaryCrateTexCache = tex;
  return tex;
}

let sandbagTexCache: THREE.CanvasTexture | null = null;
export function createSandbagTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  if (sandbagTexCache) return sandbagTexCache;
  const size = 128;
  const [canvas, ctx] = createCanvas(size, size);
  ctx.fillStyle = '#9c8b68';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 6) {
    for (let x = 0; x < size; x += 6) {
      ctx.fillStyle = (x + y) % 12 === 0 ? 'rgba(65, 52, 34, 0.14)' : 'rgba(224, 210, 178, 0.12)';
      ctx.fillRect(x, y, 4, 4);
    }
  }
  ctx.strokeStyle = 'rgba(54, 42, 26, 0.35)';
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, size - 8, size - 8);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  sandbagTexCache = tex;
  return tex;
}

const flagCache = new Map<CountryCode, THREE.CanvasTexture>();

export function getCountryFlagTexture(country: CountryCode): THREE.CanvasTexture {
  const cached = flagCache.get(country);
  if (cached) return cached;

  const [canvas, ctx] = createCanvas(128, 84);
  if (country === 'usa') {
    for (let i = 0; i < 13; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#b22234' : '#ffffff';
      ctx.fillRect(0, (i * 84) / 13, 128, 84 / 13 + 1);
    }
    ctx.fillStyle = '#3c3b6e';
    ctx.fillRect(0, 0, 56, 45);
    ctx.fillStyle = '#ffffff';
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 5; c++) {
        ctx.fillRect(6 + c * 10, 6 + r * 10, 3, 3);
      }
    }
  } else if (country === 'russia') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 128, 28);
    ctx.fillStyle = '#0039a6';
    ctx.fillRect(0, 28, 128, 28);
    ctx.fillStyle = '#d52b1e';
    ctx.fillRect(0, 56, 128, 28);
  } else if (country === 'china') {
    ctx.fillStyle = '#de2910';
    ctx.fillRect(0, 0, 128, 84);
    ctx.fillStyle = '#ffde00';
    ctx.beginPath();
    ctx.arc(24, 24, 9, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(42 + (i % 2) * 5, 12 + i * 7, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (country === 'algeria') {
    ctx.fillStyle = '#006233';
    ctx.fillRect(0, 0, 64, 84);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(64, 0, 64, 84);
    ctx.fillStyle = '#d21034';
    ctx.beginPath();
    ctx.arc(64, 42, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(69, 42, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d21034';
    ctx.beginPath();
    ctx.arc(72, 42, 5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = '#012169';
    ctx.fillRect(0, 0, 128, 84);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(128, 84);
    ctx.moveTo(128, 0);
    ctx.lineTo(0, 84);
    ctx.stroke();
    ctx.strokeStyle = '#c8102e';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(52, 0, 24, 84);
    ctx.fillRect(0, 30, 128, 24);
    ctx.fillStyle = '#c8102e';
    ctx.fillRect(57, 0, 14, 84);
    ctx.fillRect(0, 35, 128, 14);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  flagCache.set(country, tex);
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(64, 64);
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
  grad.addColorStop(0.65, 'rgba(0, 0, 0, 0.22)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

export type AircraftLiveryKind = 'f35' | 'su57' | 'su30' | 'mig29' | 'hunter';
const aircraftTexCache = new Map<string, THREE.CanvasTexture>();

export function createAircraftLiveryTexture(
  kind: AircraftLiveryKind,
  maxAnisotropy = 4
): THREE.CanvasTexture {
  const cacheKey = `${kind}_${maxAnisotropy}`;
  const existing = aircraftTexCache.get(cacheKey);
  if (existing) return existing;

  const size = 512;
  const [canvas, ctx] = createCanvas(size, size);

  if (kind === 'f35') {
    // F-35 Have-Glass V dark radar-absorbent charcoal grey + lighter zig-zag RAM sawtooth seam lines
    ctx.fillStyle = '#404852';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#6c7684';
    ctx.lineWidth = 5;
    for (let y = 32; y < size; y += 64) {
      ctx.beginPath();
      for (let x = 0; x <= size; x += 16) {
        ctx.lineTo(x, y + (x % 32 === 0 ? -7 : 7));
      }
      ctx.stroke();
    }
    ctx.fillStyle = '#55606e';
    for (let i = 0; i < 18; i++) {
      const px = hash2d(i, 5) * (size - 80);
      const py = hash2d(i, 12) * (size - 50);
      ctx.fillRect(px, py, 54, 34);
      ctx.strokeStyle = '#7b8694';
      ctx.lineWidth = 2;
      ctx.strokeRect(px, py, 54, 34);
    }
    // Subtle dark low-vis USAF star bar stencil
    ctx.fillStyle = 'rgba(28, 34, 42, 0.65)';
    ctx.fillRect(196, 240, 120, 22);
  } else if (kind === 'su57') {
    // Su-57 Felon geometric pixelated splinter Arctic/slate camouflage (pale ice-grey + slate-blue blocks)
    ctx.fillStyle = '#a3b3c2';
    ctx.fillRect(0, 0, size, size);
    const splinters: Array<[number, number, number, number, string]> = [
      [0, 40, 220, 120, '#364654'],
      [180, 90, 190, 95, '#596d7f'],
      [80, 220, 260, 130, '#2c3a47'],
      [290, 180, 180, 110, '#6a7e91'],
      [30, 360, 210, 110, '#465868'],
      [260, 340, 220, 135, '#2b3844'],
    ];
    for (const [sx, sy, sw, sh, col] of splinters) {
      ctx.fillStyle = col;
      // Stepped pixel-splinter edges like PAK FA T-50-4 digital scheme
      ctx.fillRect(sx, sy, sw, sh);
      ctx.fillRect(sx + 24, sy - 18, sw - 48, 22);
      ctx.fillRect(sx + 18, sy + sh - 4, sw - 54, 22);
    }
    // Subtle titanium panel lines
    ctx.strokeStyle = 'rgba(18, 24, 30, 0.25)';
    ctx.lineWidth = 2;
    for (let g = 64; g < size; g += 64) {
      ctx.beginPath();
      ctx.moveTo(0, g);
      ctx.lineTo(size, g);
      ctx.stroke();
    }
  } else if (kind === 'su30') {
    // Su-30SM Russian Aerospace Forces Sky-Blue / Steel-Blue Flanker camouflage
    ctx.fillStyle = '#89a7bd';
    ctx.fillRect(0, 0, size, size);
    const blobs = ['#45637b', '#62839c', '#364f63'];
    for (let i = 0; i < 22; i++) {
      ctx.fillStyle = blobs[i % blobs.length];
      ctx.beginPath();
      const cx = hash2d(i, 7) * size;
      const cy = hash2d(i, 19) * size;
      ctx.ellipse(cx, cy, 45 + (i % 4) * 24, 26 + (i % 3) * 18, hash2d(i, 3) * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(20, 32, 46, 0.24)';
    ctx.lineWidth = 2;
    for (let x = 0; x < size; x += 64) {
      ctx.strokeRect(x, 0, 64, 512);
    }
  } else if (kind === 'mig29') {
    // MiG-29 Fulcrum pale gull-grey with olive-charcoal upper dorsal splinter + panel seams
    ctx.fillStyle = '#b4bdc4';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#5e6b6b';
    for (let i = 0; i < 16; i++) {
      ctx.beginPath();
      const cx = hash2d(i, 41) * size;
      const cy = hash2d(i, 73) * size;
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + 84, cy + 14);
      ctx.lineTo(cx + 68, cy + 56);
      ctx.lineTo(cx - 16, cy + 44);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(30, 36, 42, 0.28)';
    ctx.lineWidth = 2;
    for (let g = 48; g < size; g += 48) {
      ctx.beginPath();
      ctx.moveTo(0, g);
      ctx.lineTo(size, g);
      ctx.stroke();
    }
  } else {
    // Hunter Attack Helicopter matte dark tactical olive-charcoal gunship splinter camouflage + stencil lines
    ctx.fillStyle = '#252d24';
    ctx.fillRect(0, 0, size, size);
    const camoBlocks: Array<[number, number, number, number, string]> = [
      [18, 24, 155, 92, '#1a211b'],
      [190, 48, 178, 108, '#323d2e'],
      [340, 140, 155, 118, '#171d18'],
      [40, 210, 195, 110, '#2e382b'],
      [215, 290, 210, 125, '#19201a'],
      [12, 370, 168, 112, '#344030'],
    ];
    for (const [cx, cy, cw, ch, col] of camoBlocks) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(cx, cy + 16);
      ctx.lineTo(cx + cw * 0.72, cy);
      ctx.lineTo(cx + cw, cy + ch * 0.68);
      ctx.lineTo(cx + cw * 0.24, cy + ch);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(12, 16, 13, 0.5)';
    ctx.lineWidth = 2.5;
    for (let y = 0; y < size; y += 64) {
      for (let x = 0; x < size; x += 64) {
        ctx.strokeRect(x + 2, y + 2, 60, 60);
      }
    }
    // Subtle tactical warning chevron stencil
    ctx.fillStyle = 'rgba(217, 179, 54, 0.52)';
    ctx.fillRect(204, 248, 104, 10);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  aircraftTexCache.set(cacheKey, tex);
  return tex;
}

let weaponTexBundle: {
  gunmetalMap: THREE.CanvasTexture;
  walnutMap: THREE.CanvasTexture;
  railBump: THREE.CanvasTexture;
} | null = null;

export function getWeaponSurfaceTextures(maxAnisotropy = 4) {
  if (weaponTexBundle) return weaponTexBundle;

  // Brushed anisotropic anodized gunmetal with micro-scratch grain
  const [gmCanvas, gmCtx] = createCanvas(256, 256);
  gmCtx.fillStyle = '#252c36';
  gmCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const streak = 28 + Math.round(hash2d(y, 13) * 22);
    gmCtx.fillStyle = `rgb(${streak}, ${streak + 5}, ${streak + 11})`;
    gmCtx.fillRect(0, y, 256, 1);
  }
  gmCtx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
  gmCtx.lineWidth = 2;
  gmCtx.strokeRect(4, 4, 248, 248);
  const gunmetalMap = new THREE.CanvasTexture(gmCanvas);
  gunmetalMap.colorSpace = THREE.SRGBColorSpace;
  gunmetalMap.wrapS = gunmetalMap.wrapT = THREE.RepeatWrapping;
  gunmetalMap.anisotropy = maxAnisotropy;

  // Rich varnished walnut wood for AK-47 & RPG-7 furniture
  const [wCanvas, wCtx] = createCanvas(256, 256);
  wCtx.fillStyle = '#733f20';
  wCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const wave = Math.sin(y * 0.14) * 14;
    wCtx.fillStyle = y % 6 === 0 ? 'rgba(42, 18, 6, 0.42)' : 'rgba(148, 86, 44, 0.22)';
    wCtx.fillRect(0, y + (wave % 2), 256, 2);
  }
  const walnutMap = new THREE.CanvasTexture(wCanvas);
  walnutMap.colorSpace = THREE.SRGBColorSpace;
  walnutMap.wrapS = walnutMap.wrapT = THREE.RepeatWrapping;
  walnutMap.anisotropy = maxAnisotropy;

  // Ribbed Picatinny / knurled grip bump map (linear data map!)
  const [rCanvas, rCtx] = createCanvas(128, 128);
  for (let y = 0; y < 128; y++) {
    const tooth = (y % 16) < 8 ? 225 : 45;
    rCtx.fillStyle = `rgb(${tooth},${tooth},${tooth})`;
    rCtx.fillRect(0, y, 128, 1);
  }
  const railBump = new THREE.CanvasTexture(rCanvas);
  railBump.wrapS = railBump.wrapT = THREE.RepeatWrapping;
  railBump.repeat.set(1, 5);
  railBump.anisotropy = maxAnisotropy;

  weaponTexBundle = { gunmetalMap, walnutMap, railBump };
  return weaponTexBundle;
}

export interface UniversityTexturePack {
  ochreWallMap: THREE.CanvasTexture;
  creamWallMap: THREE.CanvasTexture;
  stuccoBump: THREE.CanvasTexture;
  breezeBlockMap: THREE.CanvasTexture;
  courtyardTileMap: THREE.CanvasTexture;
  labTileMap: THREE.CanvasTexture;
  asphaltRoadMap: THREE.CanvasTexture;
  curbStripMap: THREE.CanvasTexture;
  signInformaticsMap: THREE.CanvasTexture;
  signEedisMap: THREE.CanvasTexture;
  signPaiiseMap: THREE.CanvasTexture;
  whiteboardMap: THREE.CanvasTexture;
  laptopScreenMap: THREE.CanvasTexture;
}

let cachedUdlPack: UniversityTexturePack | null = null;

export function createUniversityTexturePack(maxAnisotropy = 4): UniversityTexturePack {
  if (cachedUdlPack) return cachedUdlPack;

  // 1. Mustard-ochre exterior stucco (Département d'Informatique) + subtle bump
  const [ochreCanvas, oCtx] = createCanvas(256, 256);
  const [bumpCanvas, bCtx] = createCanvas(256, 256);
  oCtx.fillStyle = '#d6b265';
  oCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    const px = hash2d(i, 7) * 256;
    const py = hash2d(i, 19) * 256;
    const sz = 2 + (i % 5);
    oCtx.fillStyle = i % 2 === 0 ? 'rgba(229, 198, 126, 0.25)' : 'rgba(176, 138, 66, 0.2)';
    oCtx.fillRect(px, py, sz, sz);
    const bv = i % 2 === 0 ? 175 : 95;
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(px, py, sz, sz);
  }
  const ochreWallMap = new THREE.CanvasTexture(ochreCanvas);
  ochreWallMap.colorSpace = THREE.SRGBColorSpace;
  ochreWallMap.wrapS = ochreWallMap.wrapT = THREE.RepeatWrapping;
  ochreWallMap.repeat.set(3, 1.5);
  ochreWallMap.anisotropy = maxAnisotropy;

  const stuccoBump = new THREE.CanvasTexture(bumpCanvas);
  stuccoBump.wrapS = stuccoBump.wrapT = THREE.RepeatWrapping;
  stuccoBump.repeat.set(4, 2);
  stuccoBump.anisotropy = maxAnisotropy;

  // 2. Cream pebble-dash stucco (PAIISE Café & South 2-story classroom wing)
  const [creamCanvas, cCtx] = createCanvas(256, 256);
  cCtx.fillStyle = '#dfd3b8';
  cCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1100; i++) {
    const px = hash2d(i, 41) * 256;
    const py = hash2d(i, 83) * 256;
    cCtx.fillStyle = i % 2 === 0 ? 'rgba(247, 240, 224, 0.35)' : 'rgba(172, 158, 132, 0.28)';
    cCtx.fillRect(px, py, 2 + (i % 3), 2 + (i % 3));
  }
  const creamWallMap = new THREE.CanvasTexture(creamCanvas);
  creamWallMap.colorSpace = THREE.SRGBColorSpace;
  creamWallMap.wrapS = creamWallMap.wrapT = THREE.RepeatWrapping;
  creamWallMap.repeat.set(3, 2);
  creamWallMap.anisotropy = maxAnisotropy;

  // 3. Perforated Moucharabieh Concrete Breeze-Block Wall
  const [bzCanvas, bzCtx] = createCanvas(256, 256);
  bzCtx.fillStyle = '#d8cfb9';
  bzCtx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const bx = col * 32;
      const by = row * 32;
      bzCtx.strokeStyle = '#b4a98f';
      bzCtx.lineWidth = 2;
      bzCtx.strokeRect(bx + 1, by + 1, 30, 30);
      bzCtx.fillStyle = '#31373d';
      bzCtx.fillRect(bx + 7, by + 7, 18, 18);
      bzCtx.fillStyle = '#d8cfb9';
      bzCtx.fillRect(bx + 13, by + 13, 6, 6);
    }
  }
  const breezeBlockMap = new THREE.CanvasTexture(bzCanvas);
  breezeBlockMap.colorSpace = THREE.SRGBColorSpace;
  breezeBlockMap.wrapS = breezeBlockMap.wrapT = THREE.RepeatWrapping;
  breezeBlockMap.repeat.set(5, 2);
  breezeBlockMap.anisotropy = maxAnisotropy;

  // 4. Sandstone / Terracotta Courtyard Walkway Paving Tiles
  const [ctCanvas, ctCtx] = createCanvas(256, 256);
  ctCtx.fillStyle = '#d2c2a3';
  ctCtx.fillRect(0, 0, 256, 256);
  ctCtx.strokeStyle = '#9c8b6e';
  ctCtx.lineWidth = 3;
  for (let g = 0; g <= 256; g += 32) {
    ctCtx.beginPath();
    ctCtx.moveTo(g, 0);
    ctCtx.lineTo(g, 256);
    ctCtx.moveTo(0, g);
    ctCtx.lineTo(256, g);
    ctCtx.stroke();
  }
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      ctCtx.strokeStyle = 'rgba(138, 120, 92, 0.35)';
      ctCtx.lineWidth = 1.5;
      ctCtx.strokeRect(c * 32 + 6, r * 32 + 6, 20, 20);
    }
  }
  const courtyardTileMap = new THREE.CanvasTexture(ctCanvas);
  courtyardTileMap.colorSpace = THREE.SRGBColorSpace;
  courtyardTileMap.wrapS = courtyardTileMap.wrapT = THREE.RepeatWrapping;
  courtyardTileMap.repeat.set(6, 4);
  courtyardTileMap.anisotropy = maxAnisotropy;

  // 5. Bright Glossy White EEDIS Lab Ceramic Tile Floor
  const [ltCanvas, ltCtx] = createCanvas(256, 256);
  ltCtx.fillStyle = '#eef2f6';
  ltCtx.fillRect(0, 0, 256, 256);
  ltCtx.strokeStyle = '#cbd5e1';
  ltCtx.lineWidth = 2;
  for (let g = 0; g <= 256; g += 32) {
    ltCtx.beginPath();
    ltCtx.moveTo(g, 0);
    ltCtx.lineTo(g, 256);
    ltCtx.moveTo(0, g);
    ltCtx.lineTo(256, g);
    ltCtx.stroke();
  }
  const labTileMap = new THREE.CanvasTexture(ltCanvas);
  labTileMap.colorSpace = THREE.SRGBColorSpace;
  labTileMap.wrapS = labTileMap.wrapT = THREE.RepeatWrapping;
  labTileMap.repeat.set(5, 4);
  labTileMap.anisotropy = maxAnisotropy;

  // 6. Sunlit Campus Asphalt Roadway + Dashed Markings
  const [rdCanvas, rdCtx] = createCanvas(256, 256);
  rdCtx.fillStyle = '#5f646b';
  rdCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1600; i++) {
    const px = hash2d(i, 15) * 256;
    const py = hash2d(i, 27) * 256;
    rdCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(25,28,32,0.14)';
    rdCtx.fillRect(px, py, 2, 2);
  }
  rdCtx.fillStyle = 'rgba(241, 245, 249, 0.72)';
  for (let x = 8; x < 256; x += 48) {
    rdCtx.fillRect(x, 124, 24, 7);
  }
  const asphaltRoadMap = new THREE.CanvasTexture(rdCanvas);
  asphaltRoadMap.colorSpace = THREE.SRGBColorSpace;
  asphaltRoadMap.wrapS = asphaltRoadMap.wrapT = THREE.RepeatWrapping;
  asphaltRoadMap.repeat.set(8, 1);
  asphaltRoadMap.anisotropy = maxAnisotropy;

  // 7. Algerian Campus Red & White Painted Curb Blocks
  const [cbCanvas, cbCtx] = createCanvas(256, 64);
  for (let i = 0; i < 8; i++) {
    cbCtx.fillStyle = i % 2 === 0 ? '#c81e1e' : '#f8fafc';
    cbCtx.fillRect(i * 32, 0, 32, 64);
  }
  const curbStripMap = new THREE.CanvasTexture(cbCanvas);
  curbStripMap.colorSpace = THREE.SRGBColorSpace;
  curbStripMap.wrapS = curbStripMap.wrapT = THREE.RepeatWrapping;
  curbStripMap.repeat.set(14, 1);
  curbStripMap.anisotropy = maxAnisotropy;

  // 8. Facade Signboard: قسم الإعلام الآلي / DÉPARTEMENT D'INFORMATIQUE
  const [siCanvas, siCtx] = createCanvas(512, 160);
  siCtx.fillStyle = '#11161d';
  siCtx.fillRect(0, 0, 512, 160);
  siCtx.strokeStyle = '#f8fafc';
  siCtx.lineWidth = 6;
  siCtx.strokeRect(8, 8, 496, 144);
  siCtx.fillStyle = '#f8fafc';
  siCtx.textAlign = 'center';
  siCtx.font = 'bold 54px sans-serif';
  siCtx.fillText('قسم الإعلام الآلي', 256, 82);
  siCtx.fillStyle = '#93c5fd';
  siCtx.font = 'bold 21px sans-serif';
  siCtx.fillText("DÉPARTEMENT D'INFORMATIQUE · UDL SBA", 256, 126);
  const signInformaticsMap = new THREE.CanvasTexture(siCanvas);
  signInformaticsMap.colorSpace = THREE.SRGBColorSpace;
  signInformaticsMap.anisotropy = maxAnisotropy;

  // 9. EEDIS Lab Exterior Sign
  const [seCanvas, seCtx] = createCanvas(512, 128);
  seCtx.fillStyle = '#0f2342';
  seCtx.fillRect(0, 0, 512, 128);
  seCtx.strokeStyle = '#e2e8f0';
  seCtx.lineWidth = 5;
  seCtx.strokeRect(6, 6, 500, 116);
  seCtx.fillStyle = '#ffffff';
  seCtx.textAlign = 'center';
  seCtx.font = 'bold 27px sans-serif';
  seCtx.fillText('LABORATOIRE DE RECHERCHE EEDIS', 256, 58);
  seCtx.fillStyle = '#fbbf24';
  seCtx.font = '600 18px sans-serif';
  seCtx.fillText('FACULTÉ DES SCIENCES EXACTES · UDL', 256, 94);
  const signEedisMap = new THREE.CanvasTexture(seCanvas);
  signEedisMap.colorSpace = THREE.SRGBColorSpace;
  signEedisMap.anisotropy = maxAnisotropy;

  // 10. PAIISE Café Wall Mural Sign
  const [spCanvas, spCtx] = createCanvas(256, 160);
  spCtx.fillStyle = '#e4dac4';
  spCtx.fillRect(0, 0, 256, 160);
  spCtx.fillStyle = '#1e293b';
  spCtx.font = 'bold 34px sans-serif';
  spCtx.fillText('PAIISE', 38, 68);
  spCtx.font = 'italic 30px serif';
  spCtx.fillText('Café', 68, 112);
  spCtx.fillStyle = '#0f4c81';
  spCtx.font = 'bold 32px sans-serif';
  spCtx.fillText('>>', 158, 92);
  const signPaiiseMap = new THREE.CanvasTexture(spCanvas);
  signPaiiseMap.colorSpace = THREE.SRGBColorSpace;
  signPaiiseMap.anisotropy = maxAnisotropy;

  // 11. 3-Panel Blue-Framed Whiteboard inside EEDIS Research Lab
  const [wbCanvas, wbCtx] = createCanvas(512, 192);
  wbCtx.fillStyle = '#f8fafc';
  wbCtx.fillRect(0, 0, 512, 192);
  wbCtx.strokeStyle = '#1d4ed8';
  wbCtx.lineWidth = 8;
  wbCtx.strokeRect(4, 4, 504, 184);
  wbCtx.lineWidth = 4;
  wbCtx.beginPath();
  wbCtx.moveTo(128, 4);
  wbCtx.lineTo(128, 188);
  wbCtx.moveTo(384, 4);
  wbCtx.lineTo(384, 188);
  wbCtx.stroke();
  wbCtx.fillStyle = '#1e3a8a';
  wbCtx.font = 'bold 17px monospace';
  wbCtx.fillText('EEDIS // WHITEBOX CIPHER LAB', 148, 38);
  wbCtx.strokeStyle = '#2563eb';
  wbCtx.lineWidth = 2;
  wbCtx.strokeRect(156, 58, 86, 44);
  wbCtx.strokeRect(272, 58, 86, 44);
  wbCtx.beginPath();
  wbCtx.moveTo(242, 80);
  wbCtx.lineTo(272, 80);
  wbCtx.stroke();
  wbCtx.fillStyle = '#dc2626';
  wbCtx.font = '14px monospace';
  wbCtx.fillText('20 KEYS -> [E] UNLOCK', 164, 144);
  const whiteboardMap = new THREE.CanvasTexture(wbCanvas);
  whiteboardMap.colorSpace = THREE.SRGBColorSpace;
  whiteboardMap.anisotropy = maxAnisotropy;

  // 12. Whitebox Laptop Terminal Screen
  const [lsCanvas, lsCtx] = createCanvas(256, 160);
  lsCtx.fillStyle = '#07111e';
  lsCtx.fillRect(0, 0, 256, 160);
  lsCtx.strokeStyle = '#64748b';
  lsCtx.lineWidth = 3;
  lsCtx.strokeRect(6, 6, 244, 148);
  lsCtx.fillStyle = '#e2e8f0';
  lsCtx.font = 'bold 17px monospace';
  lsCtx.fillText('WHITEBOX TERMINAL', 28, 44);
  lsCtx.fillStyle = '#38bdf8';
  lsCtx.font = 'bold 13px monospace';
  lsCtx.fillText('EEDIS LAB // UDL', 28, 72);
  lsCtx.fillStyle = '#34d399';
  lsCtx.font = '13px monospace';
  lsCtx.fillText('> PRESS [E] TO OPEN', 28, 114);
  const laptopScreenMap = new THREE.CanvasTexture(lsCanvas);
  laptopScreenMap.colorSpace = THREE.SRGBColorSpace;

  cachedUdlPack = {
    ochreWallMap,
    creamWallMap,
    stuccoBump,
    breezeBlockMap,
    courtyardTileMap,
    labTileMap,
    asphaltRoadMap,
    curbStripMap,
    signInformaticsMap,
    signEedisMap,
    signPaiiseMap,
    whiteboardMap,
    laptopScreenMap,
  };
  return cachedUdlPack;
}
