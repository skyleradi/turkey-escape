// Image-based lighting.
//
// A physically based material answers two questions: where does light come from, and what is around
// this surface. The first is the sun and the sky lights; the second is the environment map, and
// without one every metal in the scene has nothing to reflect and renders as a black hole, while
// every rough dielectric loses the soft directional ambient that makes a surface sit in a place
// rather than float in a void. That is the difference between "lit" and "real".
//
// The map is generated, not loaded: the same gradient sky the dome draws is painted into a small
// cube, run through PMREM, and handed to the scene. It costs one render at boot and nothing after.
import * as THREE from '../../vendor/three.module.min.js';

/**
 * Paint the sky into an equirectangular canvas: cold zenith, warm horizon, a hot spot where the sun
 * sits, and a dark band under the horizon so a downward-facing surface is not lit from below.
 */
function paintSkyEquirect(size = 512) {
  const canvas = document.createElement('canvas');
  canvas.width = size * 2;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;

  // The vertical gradient: this is the same palette the dome uses, so the reflections agree with
  // what the player sees overhead.
  const gradient = ctx.createLinearGradient(0, 0, 0, h);
  gradient.addColorStop(0.0, '#1d3450');
  gradient.addColorStop(0.28, '#3f5b78');
  gradient.addColorStop(0.46, '#8fa2b0');
  gradient.addColorStop(0.52, '#c9b393');
  gradient.addColorStop(0.58, '#e8b878');
  gradient.addColorStop(0.66, '#c98a52');
  gradient.addColorStop(0.78, '#6d5a44');
  gradient.addColorStop(1.0, '#2a2318');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);

  // The sun: a hot core with a wide falloff, placed to match the directional light's azimuth so a
  // reflection of the sun lands where the shadow says it should.
  const sunX = w * 0.72;
  const sunY = h * 0.34;
  const glow = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, h * 0.42);
  glow.addColorStop(0.0, 'rgba(255, 248, 226, 1)');
  glow.addColorStop(0.06, 'rgba(255, 232, 186, 0.92)');
  glow.addColorStop(0.22, 'rgba(255, 198, 132, 0.42)');
  glow.addColorStop(0.55, 'rgba(232, 158, 96, 0.12)');
  glow.addColorStop(1.0, 'rgba(232, 158, 96, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // A few soft cloud bands, which is what gives a metal surface something to streak across it.
  ctx.globalAlpha = 0.16;
  for (let i = 0; i < 26; i += 1) {
    const cx = Math.random() * w;
    const cy = h * (0.18 + Math.random() * 0.3);
    const rw = 40 + Math.random() * 180;
    const rh = 6 + Math.random() * 22;
    const cloud = ctx.createRadialGradient(cx, cy, 0, cx, cy, rw);
    cloud.addColorStop(0, 'rgba(255, 240, 220, 0.9)');
    cloud.addColorStop(1, 'rgba(255, 240, 220, 0)');
    ctx.fillStyle = cloud;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, rh / rw);
    ctx.beginPath();
    ctx.arc(0, 0, rw, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  return canvas;
}

/**
 * Build the environment and attach it to the scene.
 *
 * Returns the environment texture plus a `dispose`, and the raw canvas so a caller can rebuild it
 * when the palette shifts toward dusk. Rebuilding every frame would be wasteful; the game rebuilds
 * it a handful of times as the run progresses.
 */
export function createEnvironment(renderer, scene) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  let current = null;
  let currentProgress = -1;

  /**
   * Generate for a dusk progress in 0..1. The palette warms and dims as the bird nears the road, and
   * the reflections have to follow or a metal gate keeps a noon highlight at midnight.
   */
  function build(progress = 0) {
    const canvas = paintSkyEquirect(512);
    if (progress > 0.02) {
      const ctx = canvas.getContext('2d');
      // A dusk wash: pull the whole map toward ember and drop its luminance.
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = `rgba(${255 - progress * 40 | 0}, ${210 - progress * 70 | 0}, ${170 - progress * 80 | 0}, 1)`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = 'source-over';
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.mapping = THREE.EquirectangularReflectionMapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    const target = pmrem.fromEquirectangular(texture);
    texture.dispose();

    if (current) current.dispose();
    current = target;
    scene.environment = target.texture;
    // Not scene.background: the dome draws the visible sky, and the environment is only for
    // reflections and ambient. Setting both would double the sky's brightness.
    return target.texture;
  }

  build(0);

  /** Rebuild only when the palette has moved enough to matter. */
  function update(progress) {
    if (Math.abs(progress - currentProgress) < 0.08) return;
    currentProgress = progress;
    build(progress);
  }

  function dispose() {
    if (current) current.dispose();
    pmrem.dispose();
    scene.environment = null;
  }

  return { build, update, dispose, get texture() { return current?.texture ?? null; } };
}
