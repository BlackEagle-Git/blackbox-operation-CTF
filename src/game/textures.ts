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
  // Smooth alpine dusk sky matched cleanly to horizon fog (#233443) at equator (y=256)
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#0a121d');
  grad.addColorStop(0.26, '#132131');
  grad.addColorStop(0.44, '#1e3244');
  grad.addColorStop(0.5, '#273c4d');
  grad.addColorStop(0.56, '#233443');
  grad.addColorStop(1.0, '#16222c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Subtle low-angle golden sun bloom near horizon (y=236)
  const sunGrad = ctx.createRadialGradient(735, 236, 4, 735, 236, 210);
  sunGrad.addColorStop(0.0, 'rgba(255, 238, 198, 0.55)');
  sunGrad.addColorStop(0.18, 'rgba(240, 182, 106, 0.24)');
  sunGrad.addColorStop(0.55, 'rgba(180, 128, 82, 0.08)');
  sunGrad.addColorStop(1.0, 'rgba(35, 52, 67, 0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(0, 0, 1024, 512);

  // Soft high-altitude wispy cloud layers
  for (let i = 0; i < 36; i++) {
    const cx = hash2d(i, 3) * 1024;
    const cy = 95 + hash2d(i, 9) * 125;
    const rw = 95 + hash2d(i, 14) * 170;
    const rh = 10 + hash2d(i, 21) * 18;
    const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rw);
    cg.addColorStop(0, 'rgba(195, 210, 228, 0.08)');
    cg.addColorStop(1, 'rgba(195, 210, 228, 0)');
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, rh / rw);
    ctx.translate(-cx, -cy);
    ctx.fillStyle = cg;
    ctx.fillRect(cx - rw, cy - rw, rw * 2, rw * 2);
    ctx.restore();
  }

  // Gentle distant horizon mountain silhouette right at equator (y=252..262)
  ctx.fillStyle = '#20313f';
  ctx.beginPath();
  ctx.moveTo(0, 266);
  for (let x = 0; x <= 1024; x += 16) {
    const ridge = Math.sin(x * 0.018) * 5 + Math.cos(x * 0.043) * 4;
    ctx.lineTo(x, 255 - Math.abs(ridge));
  }
  ctx.lineTo(1024, 300);
  ctx.lineTo(0, 300);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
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
      const val = o1 * 0.42 + o2 * 0.28 + o3 * 0.18 + o4 * 0.12;

      heights[y * size + x] = val * 0.8 + micro * 0.2;

      // Natural organic forest moss, pine duff & damp earth blend
      const earthMix = Math.max(0, Math.min(1, (0.44 - val) * 3.2));
      const r = 28 + val * 22 + earthMix * 16 + micro * 7;
      const g = 46 + val * 30 - earthMix * 14 + micro * 8;
      const b = 22 + val * 14 + micro * 5;

      const idx = (y * size + x) * 4;
      albedoImg.data[idx] = Math.min(255, Math.round(r));
      albedoImg.data[idx + 1] = Math.min(255, Math.round(g));
      albedoImg.data[idx + 2] = Math.min(255, Math.round(b));
      albedoImg.data[idx + 3] = 255;

      const rough = Math.round(200 + micro * 50);
      roughImg.data[idx] = rough;
      roughImg.data[idx + 1] = rough;
      roughImg.data[idx + 2] = rough;
      roughImg.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(albedoImg, 0, 0);
  rCtx.putImageData(roughImg, 0, 0);

  // Scattered fine pine needles
  ctx.lineWidth = 1.1;
  for (let i = 0; i < 1800; i++) {
    const px = hash2d(i, 11) * size;
    const py = hash2d(i, 29) * size;
    const ang = hash2d(i, 47) * Math.PI * 2;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(62, 46, 28, 0.38)' : 'rgba(24, 48, 22, 0.36)';
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + Math.cos(ang) * 5, py + Math.sin(ang) * 5);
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

  const [canvas, ctx] = createCanvas(128, 128);
  const palettes: Record<CountryCode, [string, string, string, string]> = {
    usa: ['#4b5542', '#3a4233', '#7a6f51', '#272c22'],
    russia: ['#354937', '#222f24', '#506449', '#19211b'],
    china: ['#3d4c3e', '#2c392e', '#65735c', '#1e2720'],
    algeria: ['#685c42', '#4c4530', '#8c7853', '#2f3224'],
    uk: ['#5b5543', '#423f31', '#857c5e', '#2d2b22'],
  };
  const pal = palettes[country];
  ctx.fillStyle = pal[0];
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 160; i++) {
    ctx.fillStyle = pal[(i % 3) + 1];
    const rx = hash2d(i, 31) * 128;
    const ry = hash2d(i, 67) * 128;
    ctx.fillRect(rx, ry, 6 + (i % 14), 5 + (i % 10));
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  camoCache.set(country, tex);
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

export function createPrinceFlagTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(512, 256);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 12;
  ctx.strokeRect(10, 10, 492, 236);

  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 46px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('THE PRINCE', 256, 110);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText('OF THE GAME', 256, 165);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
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

export type AircraftLiveryKind = 'f35' | 'su57' | 'su30' | 'mig29' | 'blackhawk';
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
    // UH-60 Black Hawk matte dark tactical CARC green-charcoal with rivet panel lines
    ctx.fillStyle = '#2d372b';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(15, 20, 15, 0.45)';
    ctx.lineWidth = 3;
    for (let y = 0; y < size; y += 64) {
      for (let x = 0; x < size; x += 64) {
        ctx.strokeRect(x + 2, y + 2, 60, 60);
      }
    }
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
  gmCtx.fillStyle = '#20262e';
  gmCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const streak = 24 + Math.round(hash2d(y, 13) * 18);
    gmCtx.fillStyle = `rgb(${streak}, ${streak + 4}, ${streak + 9})`;
    gmCtx.fillRect(0, y, 256, 1);
  }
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
