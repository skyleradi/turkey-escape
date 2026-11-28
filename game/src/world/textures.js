// Procedural textures, painted into a canvas at load and handed to three.js as a CanvasTexture.
//
// The game ships no image files: every surface here is generated from the seeded random the world is
// built with, so a seed always paints the same valley. Ground and water are per-pixel fields; bark,
// planks and sky are drawn with canvas calls, which is cheaper than a pixel loop for what they need.
import * as THREE from '../../vendor/three.module.min.js';

/**
 * A tileable value-noise field: a lattice of random values, sampled with smooth interpolation and
 * wrapped at the period so the texture repeats without a seam.
 */
function latticeNoise(period, random) {
  const grid = new Float32Array(period * period);
  for (let i = 0; i < grid.length; i += 1) grid[i] = random();

  const at = (ix, iy) => grid[((iy % period) + period) % period * period + (((ix % period) + period) % period)];
  // Smoothstep, so the field has no visible lattice edges.
  const ease = (t) => t * t * (3 - 2 * t);

  return (x, y) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = ease(x - x0);
    const fy = ease(y - y0);
    const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx;
    const bottom = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx;
    return top * (1 - fy) + bottom * fy;
  };
}

/** Several octaves summed and normalised, which is what turns flat noise into a surface. */
function layered(octaves, x, y) {
  let sum = 0;
  let weight = 0;
  let amplitude = 1;
  for (const noise of octaves) {
    sum += noise(x, y) * amplitude;
    weight += amplitude;
    amplitude *= 0.5;
  }
  return sum / weight;
}

/** A blank canvas and its 2D context, sized square. */
function surface(size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return { canvas, ctx: canvas.getContext('2d') };
}

/** Wrap and colour-space a canvas as a repeating three.js texture. */
function asTexture(canvas, repeatX, repeatY) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Pasture: four octaves of noise give the patchiness of grazed grass, and a scatter of dry patches
 * and stones painted over the top keeps it from reading as a single flat green at close range.
 */
export function groundTexture(random, size = 512) {
  const { canvas, ctx } = surface(size);
  const field = ctx.createImageData(size, size);
  const octaves = [
    latticeNoise(4, random),
    latticeNoise(8, random),
    latticeNoise(16, random),
    latticeNoise(32, random),
  ];

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const n = layered(octaves, (x / size) * 4, (y / size) * 4);
      // Push the midtones apart so the field reads as patches rather than a smooth gradient.
      const patch = Math.min(1, Math.max(0, (n - 0.35) * 2.4));
      const grit = (random() - 0.5) * 16;
      const i = (y * size + x) * 4;
      field.data[i] = Math.min(255, Math.max(0, 96 + patch * 46 + grit));
      field.data[i + 1] = Math.min(255, Math.max(0, 112 + patch * 34 + grit));
      field.data[i + 2] = Math.min(255, Math.max(0, 62 + patch * 22 + grit * 0.7));
      field.data[i + 3] = 255;
    }
  }
  ctx.putImageData(field, 0, 0);

  // Dry patches and a few stones, painted rather than noised, so they have edges.
  for (let i = 0; i < 90; i += 1) {
    const x = random() * size;
    const y = random() * size;
    const r = 3 + random() * 16;
    ctx.fillStyle = `rgba(${150 + random() * 40 | 0}, ${132 + random() * 30 | 0}, ${86 + random() * 26 | 0}, ${0.06 + random() * 0.12})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = asTexture(canvas, 48, 48);
  texture.anisotropy = 4;
  return texture;
}

/** Bark: vertical streaks in two tones, light and dark, which is all a trunk needs at this scale. */
export function barkTexture(random, size = 128) {
  const { canvas, ctx } = surface(size);
  ctx.fillStyle = '#4a3626';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 220; i += 1) {
    const x = random() * size;
    const w = 0.6 + random() * 2.4;
    ctx.fillStyle = random() > 0.5
      ? `rgba(${110 + random() * 40 | 0}, ${84 + random() * 30 | 0}, ${56 + random() * 22 | 0}, ${0.2 + random() * 0.3})`
      : `rgba(${34 + random() * 20 | 0}, ${24 + random() * 16 | 0}, ${16 + random() * 12 | 0}, ${0.2 + random() * 0.35})`;
    ctx.fillRect(x, 0, w, size);
  }

  return asTexture(canvas, 2, 3);
}

/** Planks: five boards, each a slightly different shade, with grain and a shadow line between. */
export function plankTexture(random, size = 128) {
  const { canvas, ctx } = surface(size);
  ctx.fillStyle = '#9c7a4e';
  ctx.fillRect(0, 0, size, size);

  const boards = 5;
  const height = size / boards;
  for (let b = 0; b < boards; b += 1) {
    const y = b * height;
    const shade = 0.86 + random() * 0.28;
    ctx.fillStyle = `rgb(${Math.min(255, 156 * shade) | 0}, ${Math.min(255, 122 * shade) | 0}, ${Math.min(255, 78 * shade) | 0})`;
    ctx.fillRect(0, y + 1, size, height - 2);

    // Grain: a few long curves per board, not straight lines.
    for (let i = 0; i < 16; i += 1) {
      const gy = y + 2 + random() * (height - 4);
      ctx.strokeStyle = `rgba(90, 66, 40, ${0.08 + random() * 0.14})`;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(size * 0.3, gy + (random() - 0.5) * 3, size * 0.7, gy + (random() - 0.5) * 3, size, gy);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(40, 28, 16, 0.5)';
    ctx.fillRect(0, y, size, 1.4);
  }

  return asTexture(canvas, 1, 1);
}

/**
 * Water: a ripple normal map rather than a colour map, so the river catches the sun without a
 * custom shader. The blue channel is held high, which is what a tangent-space normal wants.
 */
export function waterTexture(random, size = 256) {
  const { canvas, ctx } = surface(size);
  const field = ctx.createImageData(size, size);
  const octaves = [
    latticeNoise(4, random),
    latticeNoise(8, random),
    latticeNoise(16, random),
  ];

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (x / size) * 3;
      const v = (y / size) * 3;
      const here = layered(octaves, u, v);
      // The slope of the field is the normal: sample a step away in each axis.
      const dx = layered(octaves, u + 0.02, v) - here;
      const dy = layered(octaves, u, v + 0.02) - here;
      const i = (y * size + x) * 4;
      field.data[i] = Math.min(255, Math.max(0, 128 + dx * 900));
      field.data[i + 1] = Math.min(255, Math.max(0, 128 + dy * 900));
      field.data[i + 2] = 235;
      field.data[i + 3] = 255;
    }
  }
  ctx.putImageData(field, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(6, 3);
  return texture;
}

/** Sky: a vertical gradient, cold at the zenith and warm where it meets the hills. */
export function skyTexture(size = 256) {
  const { canvas, ctx } = surface(size);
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
