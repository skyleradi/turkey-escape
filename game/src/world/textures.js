// Procedural textures, painted into canvases at load time. The game ships no image files: every
// texture here is noise and a few strokes, which keeps the entry small and means the ground, the
// bark and the water all share one generator.
//
// Everything is tileable: the noise wraps at the edges, so a 2 m repeat across a whole field never
// shows a seam.
import * as THREE from '../../vendor/three.module.min.js';

/** A small, fast value-noise field that wraps at `period`. */
function makeValueNoise(period, random) {
  const grid = new Float32Array(period * period);
  for (let i = 0; i < grid.length; i += 1) grid[i] = random();
  return (x, y) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    // Smoothstep for a soft, non-blocky interpolation.
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const wrap = (n) => ((n % period) + period) % period;
    const a = grid[wrap(yi) * period + wrap(xi)];
    const b = grid[wrap(yi) * period + wrap(xi + 1)];
    const c = grid[wrap(yi + 1) * period + wrap(xi)];
    const d = grid[wrap(yi + 1) * period + wrap(xi + 1)];
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  };
}

/** Fractal noise: four octaves of value noise, each one finer and weaker. */
function fbm(noiseFns, x, y) {
  let value = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let total = 0;
  for (const noise of noiseFns) {
    value += noise(x * frequency, y * frequency) * amplitude;
    total += amplitude;
    amplitude *= 0.5;
    frequency *= 2.07;
  }
  return value / total;
}

function canvas2d(size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return { canvas, ctx: canvas.getContext('2d') };
}

/**
 * Ground: a mottled earth texture. Two noises at different scales give the patchiness of grazed
 * pasture; a scatter of darker specks gives it grain at close range.
 */
export function groundTexture(random, size = 512) {
  const { canvas, ctx } = canvas2d(size);
  const image = ctx.createImageData(size, size);
  const octaves = [
    makeValueNoise(4, random),
    makeValueNoise(8, random),
    makeValueNoise(16, random),
    makeValueNoise(32, random),
  ];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (x / size) * 4;
      const v = (y / size) * 4;
      const n = fbm(octaves, u, v);
      // Grass-green base with a warm, dusty variation, so the ground is never one flat colour.
      const patch = Math.max(0, Math.min(1, (n - 0.35) * 2.4));
      const r = 96 + patch * 46;
      const g = 112 + patch * 34;
      const b = 62 + patch * 22;
      const grain = (random() - 0.5) * 16;
      const i = (y * size + x) * 4;
      image.data[i] = Math.max(0, Math.min(255, r + grain));
      image.data[i + 1] = Math.max(0, Math.min(255, g + grain));
      image.data[i + 2] = Math.max(0, Math.min(255, b + grain * 0.7));
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  // A few dry patches and stones painted over the noise.
  for (let i = 0; i < 90; i += 1) {
    const x = random() * size;
    const y = random() * size;
    const r = 3 + random() * 16;
    ctx.fillStyle = `rgba(${150 + random() * 40 | 0}, ${132 + random() * 30 | 0}, ${86 + random() * 26 | 0}, ${0.06 + random() * 0.12})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(48, 48);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Bark: vertical streaks, dark and light, for trunks. */
export function barkTexture(random, size = 128) {
  const { canvas, ctx } = canvas2d(size);
  ctx.fillStyle = '#4a3626';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 220; i += 1) {
    const x = random() * size;
    const w = 0.6 + random() * 2.4;
    const light = random() > 0.5;
    ctx.fillStyle = light
      ? `rgba(${110 + random() * 40 | 0}, ${84 + random() * 30 | 0}, ${56 + random() * 22 | 0}, ${0.2 + random() * 0.3})`
      : `rgba(${34 + random() * 20 | 0}, ${24 + random() * 16 | 0}, ${16 + random() * 12 | 0}, ${0.2 + random() * 0.35})`;
    ctx.fillRect(x, 0, w, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 3);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Planks: horizontal boards with grain and a nail at each end. */
export function plankTexture(random, size = 128) {
  const { canvas, ctx } = canvas2d(size);
  ctx.fillStyle = '#9c7a4e';
  ctx.fillRect(0, 0, size, size);
  const boards = 5;
  for (let b = 0; b < boards; b += 1) {
    const y = (b / boards) * size;
    const h = size / boards;
    const shade = 0.86 + random() * 0.28;
    ctx.fillStyle = `rgb(${Math.min(255, 156 * shade) | 0}, ${Math.min(255, 122 * shade) | 0}, ${Math.min(255, 78 * shade) | 0})`;
    ctx.fillRect(0, y + 1, size, h - 2);
    // Grain.
    for (let i = 0; i < 16; i += 1) {
      ctx.strokeStyle = `rgba(90, 66, 40, ${0.08 + random() * 0.14})`;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      const gy = y + 2 + random() * (h - 4);
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(size * 0.3, gy + (random() - 0.5) * 3, size * 0.7, gy + (random() - 0.5) * 3, size, gy);
      ctx.stroke();
    }
    // A shadow line between boards.
    ctx.fillStyle = 'rgba(40, 28, 16, 0.5)';
    ctx.fillRect(0, y, size, 1.4);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, 1);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Water: a soft ripple normal map, so the river catches the sun without a shader. */
export function waterTexture(random, size = 256) {
  const { canvas, ctx } = canvas2d(size);
  const image = ctx.createImageData(size, size);
  const octaves = [
    makeValueNoise(4, random),
    makeValueNoise(8, random),
    makeValueNoise(16, random),
  ];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (x / size) * 3;
      const v = (y / size) * 3;
      const n = fbm(octaves, u, v);
      const i = (y * size + x) * 4;
      // A normal map: the noise becomes a slope in x and y.
      const dx = fbm(octaves, u + 0.02, v) - n;
      const dy = fbm(octaves, u, v + 0.02) - n;
      image.data[i] = Math.max(0, Math.min(255, 128 + dx * 900));
      image.data[i + 1] = Math.max(0, Math.min(255, 128 + dy * 900));
      image.data[i + 2] = 235;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(6, 3);
  return texture;
}

/** Sky: a vertical gradient used as the dome's map, warm at the horizon. */
export function skyTexture(size = 256) {
  const { canvas, ctx } = canvas2d(size);
  const gradient = ctx.createLinearGradient(0, 0, 0, size);
  gradient.addColorStop(0, '#243c5c');
  gradient.addColorStop(0.42, '#6b7f96');
  gradient.addColorStop(0.66, '#b9a184');
  gradient.addColorStop(0.84, '#e0a765');
  gradient.addColorStop(1, '#c98a52');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
