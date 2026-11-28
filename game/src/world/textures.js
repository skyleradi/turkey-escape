// Procedural PBR textures, painted into a canvas at load and handed to three.js.
//
// Every surface here is generated from the seeded random the world is built with, so a seed always
// paints the same valley. Each painter returns a *set* of maps rather than one colour image: an
// albedo, a tangent-space normal derived from a height field, and a roughness map. That triple is
// what separates a surface that catches the sun like grass from one that catches it like painted
// cardboard — a flat colour under a directional light reads as a flat plane no matter how many
// polygons it has, because there is no per-texel variation in how the light leaves the surface.
//
// The height field is the single source of truth: albedo is painted on top of it, the normal map is
// its gradient, and roughness is its inverse. Nothing can disagree with anything else.
import * as THREE from '../../vendor/three.module.min.js';

/**
 * A tileable value-noise field: a lattice of random values, sampled with smooth interpolation and
 * wrapped at the period so the texture repeats without a seam.
 */
function latticeNoise(period, random) {
  const grid = new Float32Array(period * period);
  for (let i = 0; i < grid.length; i += 1) grid[i] = random();

  const at = (ix, iy) => grid[((iy % period) + period) % period * period + (((ix % period) + period) % period)];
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
function asTexture(canvas, repeatX, repeatY, srgb = true) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return texture;
}

/**
 * Turn a height field into a tangent-space normal map.
 *
 * The gradient is taken with a Sobel-ish central difference and scaled by `strength`, which is the
 * only knob that matters: too low and the surface stays flat, too high and every texel looks like a
 * pebble. The green channel is flipped because three.js samples normal maps with +Y up the image,
 * while canvas rows run down.
 */
function normalFromHeight(height, size, strength = 2.0) {
  const { canvas, ctx } = surface(size);
  const field = ctx.createImageData(size, size);
  const at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      // The surface normal of a height field is (-dH/dx, -dH/dy, 1), normalised and remapped to
      // the 0..1 range a texture channel holds.
      const len = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      field.data[i] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      field.data[i + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      field.data[i + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
      field.data[i + 3] = 255;
    }
  }
  ctx.putImageData(field, 0, 0);
  return canvas;
}

/** A roughness map from a scalar field: 0 is a mirror, 1 is chalk. */
function roughnessFromField(rough, size) {
  const { canvas, ctx } = surface(size);
  const field = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i += 1) {
    const v = Math.round(Math.min(1, Math.max(0, rough[i])) * 255);
    field.data[i * 4] = v;
    field.data[i * 4 + 1] = v;
    field.data[i * 4 + 2] = v;
    field.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(field, 0, 0);
  return canvas;
}

/**
 * Pasture. Four octaves give the patchiness of grazed grass; the height field adds the nap of
 * individual blades so the sun catches the field at a grazing angle instead of sliding over it.
 */
export function groundMaps(random, size = 512) {
  const octaves = [
    latticeNoise(4, random), latticeNoise(8, random),
    latticeNoise(16, random), latticeNoise(32, random), latticeNoise(64, random),
  ];
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const { canvas, ctx } = surface(size);
  const field = ctx.createImageData(size, size);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (x / size) * 4;
      const v = (y / size) * 4;
      const n = layered(octaves, u, v);
      // A second, much finer field is the blade nap: it only shows in the normal map.
      const nap = layered(octaves, u * 9, v * 9);
      const patch = Math.min(1, Math.max(0, (n - 0.35) * 2.4));
      const grit = (random() - 0.5) * 14;
      const i = y * size + x;
      height[i] = n * 0.55 + nap * 0.45;
      rough[i] = 0.72 + patch * 0.16 + (nap - 0.5) * 0.1;
      field.data[i * 4] = Math.min(255, Math.max(0, 84 + patch * 52 + grit));
      field.data[i * 4 + 1] = Math.min(255, Math.max(0, 102 + patch * 40 + grit));
      field.data[i * 4 + 2] = Math.min(255, Math.max(0, 54 + patch * 24 + grit * 0.7));
      field.data[i * 4 + 3] = 255;
    }
  }
  ctx.putImageData(field, 0, 0);

  // Dry patches, painted rather than noised, so they have edges a player can read as ground.
  for (let i = 0; i < 110; i += 1) {
    const x = random() * size;
    const y = random() * size;
    const r = 3 + random() * 18;
    ctx.fillStyle = `rgba(${150 + random() * 40 | 0}, ${132 + random() * 30 | 0}, ${86 + random() * 26 | 0}, ${0.05 + random() * 0.11})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // A scatter of clover and dead leaf, which is what a real field has in it.
  for (let i = 0; i < 220; i += 1) {
    const x = random() * size;
    const y = random() * size;
    const r = 0.8 + random() * 2.2;
    const warm = random() > 0.55;
    ctx.fillStyle = warm
      ? `rgba(${128 + random() * 50 | 0}, ${86 + random() * 30 | 0}, ${34 + random() * 20 | 0}, ${0.18 + random() * 0.3})`
      : `rgba(${58 + random() * 30 | 0}, ${84 + random() * 34 | 0}, ${40 + random() * 20 | 0}, ${0.16 + random() * 0.28})`;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.5 + random() * 0.7), random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  const map = asTexture(canvas, 46, 46);
  map.anisotropy = 8;
  return {
    map,
    normalMap: asTexture(normalFromHeight(height, size, 3.2), 46, 46, false),
    roughnessMap: asTexture(roughnessFromField(rough, size), 46, 46, false),
  };
}

/** Bark: vertical ridges cut into the height field, so the trunk has real relief under the sun. */
export function barkMaps(random, size = 256) {
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const { canvas, ctx } = surface(size);
  ctx.fillStyle = '#4a3626';
  ctx.fillRect(0, 0, size, size);

  // The ridges: long vertical strokes, each a raised band in the height field.
  const ridges = [];
  for (let i = 0; i < 90; i += 1) {
    ridges.push({ x: random() * size, w: 1.2 + random() * 5, h: 0.3 + random() * 0.7, shade: random() });
  }
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let v = 0.35;
      for (const r of ridges) {
        // Wrap horizontally so the texture tiles.
        let d = Math.abs(x - r.x);
        if (d > size / 2) d = size - d;
        if (d < r.w) v = Math.max(v, r.h * (1 - d / r.w) + 0.2);
      }
      // A fine grain over the ridges.
      v += (random() - 0.5) * 0.06;
      height[y * size + x] = v;
      rough[y * size + x] = 0.9 - v * 0.12;
    }
  }

  for (const r of ridges) {
    ctx.fillStyle = r.shade > 0.5
      ? `rgba(${112 + r.shade * 40 | 0}, ${86 + r.shade * 28 | 0}, ${58 + r.shade * 20 | 0}, 0.5)`
      : `rgba(${32 + r.shade * 20 | 0}, ${22 + r.shade * 16 | 0}, ${14 + r.shade * 12 | 0}, 0.6)`;
    ctx.fillRect(r.x, 0, r.w, size);
  }
  // Knots and cracks: dark, short, and irregular.
  for (let i = 0; i < 14; i += 1) {
    const x = random() * size;
    const y = random() * size;
    ctx.strokeStyle = `rgba(24, 16, 10, ${0.5 + random() * 0.4})`;
    ctx.lineWidth = 0.8 + random() * 1.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (random() - 0.5) * 6, y + 12 + random() * 40);
    ctx.stroke();
  }

  return {
    map: asTexture(canvas, 2, 3),
    normalMap: asTexture(normalFromHeight(height, size, 3.6), 2, 3, false),
    roughnessMap: asTexture(roughnessFromField(rough, size), 2, 3, false),
  };
}

/** Planks: five boards with a shadow line between and grain cut into the height field. */
export function plankMaps(random, size = 256) {
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const { canvas, ctx } = surface(size);
  ctx.fillStyle = '#9c7a4e';
  ctx.fillRect(0, 0, size, size);

  const boards = 5;
  const boardH = size / boards;
  for (let b = 0; b < boards; b += 1) {
    const y0 = b * boardH;
    const shade = 0.84 + random() * 0.3;
    ctx.fillStyle = `rgb(${Math.min(255, 154 * shade) | 0}, ${Math.min(255, 120 * shade) | 0}, ${Math.min(255, 76 * shade) | 0})`;
    ctx.fillRect(0, y0 + 1, size, boardH - 2);

    for (let y = Math.floor(y0); y < y0 + boardH; y += 1) {
      for (let x = 0; x < size; x += 1) {
        // Grain: a slow wave along the board, plus fine fibre.
        const g = Math.sin((x / size) * Math.PI * 6 + b * 2.1 + Math.sin(y * 0.4) * 0.6) * 0.5 + 0.5;
        const fibre = random() * 0.25;
        const i = y * size + x;
        height[i] = 0.5 + g * 0.16 - fibre * 0.1;
        rough[i] = 0.82 + g * 0.1;
      }
    }

    for (let i = 0; i < 18; i += 1) {
      const gy = y0 + 2 + random() * (boardH - 4);
      ctx.strokeStyle = `rgba(88, 64, 38, ${0.07 + random() * 0.15})`;
      ctx.lineWidth = 0.6 + random() * 0.8;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(size * 0.3, gy + (random() - 0.5) * 4, size * 0.7, gy + (random() - 0.5) * 4, size, gy);
      ctx.stroke();
    }

    // The gap between boards is a real groove, not a painted line.
    ctx.fillStyle = 'rgba(34, 22, 12, 0.72)';
    ctx.fillRect(0, y0, size, 1.6);
    for (let x = 0; x < size; x += 1) {
      height[Math.floor(y0) * size + x] = 0.12;
      height[(Math.floor(y0) + 1) * size + x] = 0.2;
    }
  }
  // Nail heads, each a small dome in the height field.
  for (let b = 0; b < boards; b += 1) {
    for (const nx of [size * 0.12, size * 0.88]) {
      const ny = b * boardH + boardH * 0.5;
      ctx.fillStyle = 'rgba(58, 46, 34, 0.85)';
      ctx.beginPath();
      ctx.arc(nx, ny, 2.1, 0, Math.PI * 2);
      ctx.fill();
      for (let dy = -3; dy <= 3; dy += 1) {
        for (let dx = -3; dx <= 3; dx += 1) {
          const d = Math.hypot(dx, dy);
          if (d > 3) continue;
          const px = Math.round(nx + dx);
          const py = Math.round(ny + dy);
          if (px < 0 || py < 0 || px >= size || py >= size) continue;
          height[py * size + px] = 0.62 + (1 - d / 3) * 0.3;
          rough[py * size + px] = 0.42;
        }
      }
    }
  }

  return {
    map: asTexture(canvas, 1, 1),
    normalMap: asTexture(normalFromHeight(height, size, 3.0), 1, 1, false),
    roughnessMap: asTexture(roughnessFromField(rough, size), 1, 1, false),
  };
}

/** Stone: chipped, pitted, with lichen in the hollows. */
export function stoneMaps(random, size = 256) {
  const octaves = [latticeNoise(6, random), latticeNoise(12, random), latticeNoise(24, random), latticeNoise(48, random)];
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const { canvas, ctx } = surface(size);
  const field = ctx.createImageData(size, size);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (x / size) * 5;
      const v = (y / size) * 5;
      const n = layered(octaves, u, v);
      const i = y * size + x;
      height[i] = n;
      rough[i] = 0.82 + n * 0.14;
      const g = 96 + n * 74;
      field.data[i * 4] = Math.min(255, g * 1.02);
      field.data[i * 4 + 1] = Math.min(255, g);
      field.data[i * 4 + 2] = Math.min(255, g * 0.93);
      field.data[i * 4 + 3] = 255;
    }
  }
  ctx.putImageData(field, 0, 0);

  // Lichen: a cold green-grey crust in the low spots.
  for (let i = 0; i < 60; i += 1) {
    const x = random() * size;
    const y = random() * size;
    const r = 2 + random() * 9;
    ctx.fillStyle = `rgba(${96 + random() * 40 | 0}, ${108 + random() * 34 | 0}, ${72 + random() * 28 | 0}, ${0.1 + random() * 0.22})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Pits: small dark holes with a raised lip, which is what sells stone at close range.
  for (let i = 0; i < 130; i += 1) {
    const x = random() * size;
    const y = random() * size;
    const r = 0.7 + random() * 2.4;
    ctx.fillStyle = `rgba(52, 50, 46, ${0.3 + random() * 0.4})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    for (let dy = -3; dy <= 3; dy += 1) {
      for (let dx = -3; dx <= 3; dx += 1) {
        const d = Math.hypot(dx, dy);
        if (d > 3) continue;
        const px = Math.round(x + dx);
        const py = Math.round(y + dy);
        if (px < 0 || py < 0 || px >= size || py >= size) continue;
        height[py * size + px] -= (1 - d / 3) * 0.22;
      }
    }
  }

  return {
    map: asTexture(canvas, 1, 1),
    normalMap: asTexture(normalFromHeight(height, size, 3.4), 1, 1, false),
    roughnessMap: asTexture(roughnessFromField(rough, size), 1, 1, false),
  };
}

/** Rusted metal: pitting, scale, and the dull orange bloom of oxidation. */
export function metalMaps(random, size = 256) {
  const octaves = [latticeNoise(8, random), latticeNoise(16, random), latticeNoise(32, random)];
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const { canvas, ctx } = surface(size);
  const field = ctx.createImageData(size, size);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const n = layered(octaves, (x / size) * 6, (y / size) * 6);
      const i = y * size + x;
      height[i] = n;
      // Rust is rough where the metal is smooth: the two materials interleave.
      const rust = Math.min(1, Math.max(0, (n - 0.42) * 3.2));
      rough[i] = 0.3 + rust * 0.62;
      field.data[i * 4] = Math.min(255, 118 + rust * 74);
      field.data[i * 4 + 1] = Math.min(255, 120 + rust * 24);
      field.data[i * 4 + 2] = Math.min(255, 124 - rust * 46);
      field.data[i * 4 + 3] = 255;
    }
  }
  ctx.putImageData(field, 0, 0);

  return {
    map: asTexture(canvas, 2, 2),
    normalMap: asTexture(normalFromHeight(height, size, 2.2), 2, 2, false),
    roughnessMap: asTexture(roughnessFromField(rough, size), 2, 2, false),
  };
}

/**
 * Water: a ripple normal map rather than a colour map, so the river catches the sun without a
 * custom shader. Two directions of travel are baked in so the surface never looks frozen.
 */
export function waterTexture(random, size = 256) {
  const octaves = [latticeNoise(4, random), latticeNoise(8, random), latticeNoise(16, random), latticeNoise(32, random)];
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (x / size) * 3;
      const v = (y / size) * 3;
      // Stretch the field along X so the ripples read as current, not as a pond.
      height[y * size + x] = layered(octaves, u * 0.6, v * 1.7);
    }
  }
  const texture = new THREE.CanvasTexture(normalFromHeight(height, size, 2.6));
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(6, 3);
  texture.colorSpace = THREE.NoColorSpace;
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

/** Back-compat: the old single-map painters, for callers that only want an albedo. */
export function groundTexture(random, size = 512) { return groundMaps(random, size).map; }
export function barkTexture(random, size = 128) { return barkMaps(random, size).map; }
export function plankTexture(random, size = 128) { return plankMaps(random, size).map; }
