// Particles: dust puffs, feathers, smoke, splashes and fireflies, all from one pooled buffer of
// points. One geometry, one draw call, and a ring buffer of live particles so a burst never
// allocates mid-frame.
import * as THREE from '../../vendor/three.module.min.js';

const MAX = 900;

export function createParticles(scene) {
  const positions = new Float32Array(MAX * 3);
  const colors = new Float32Array(MAX * 3);
  const sizes = new Float32Array(MAX);
  const alphas = new Float32Array(MAX);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('alpha', new THREE.BufferAttribute(alphas, 1));

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexColors: true,
    uniforms: { uPixelRatio: { value: 1 } },
    vertexShader: `
      attribute float size;
      attribute float alpha;
      varying float vAlpha;
      varying vec3 vColor;
      uniform float uPixelRatio;
      void main() {
        vAlpha = alpha;
        vColor = color;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = size * uPixelRatio * (300.0 / max(0.001, -mv.z));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        vec2 d = gl_PointCoord - vec2(0.5);
        float r = length(d);
        if (r > 0.5) discard;
        float soft = smoothstep(0.5, 0.1, r);
        gl_FragColor = vec4(vColor, vAlpha * soft);
      }
    `,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 3;
  scene.add(points);

  // Live particle state, parallel to the buffers.
  const state = new Array(MAX);
  for (let i = 0; i < MAX; i += 1) {
    state[i] = { life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0, gravity: 0, drag: 0, size: 1, color: new THREE.Color(), fade: 1 };
    alphas[i] = 0;
    sizes[i] = 0;
  }
  let cursor = 0;

  function spawn(x, y, z, options = {}) {
    const i = cursor;
    cursor = (cursor + 1) % MAX;
    const s = state[i];
    s.life = options.life ?? 0.8;
    s.maxLife = s.life;
    s.vx = options.vx ?? 0;
    s.vy = options.vy ?? 0;
    s.vz = options.vz ?? 0;
    s.gravity = options.gravity ?? -4;
    s.drag = options.drag ?? 1.6;
    s.size = options.size ?? 0.5;
    s.fade = options.fade ?? 1;
    s.color.set(options.color ?? 0xffffff);
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
    colors[i * 3] = s.color.r;
    colors[i * 3 + 1] = s.color.g;
    colors[i * 3 + 2] = s.color.b;
    sizes[i] = s.size;
    alphas[i] = 1;
    return i;
  }

  /** A ring of dust at the bird's feet. */
  function dust(x, y, z, count = 8, spread = 1.6, color = 0xb9a887) {
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const speed = Math.random() * spread;
      spawn(x, y + 0.06, z, {
        vx: Math.cos(a) * speed,
        vz: Math.sin(a) * speed,
        vy: Math.random() * 0.8,
        gravity: -1.2,
        drag: 2.4,
        life: 0.5 + Math.random() * 0.5,
        size: 0.3 + Math.random() * 0.4,
        color,
      });
    }
  }

  /** Feathers: a burst that flutters down slowly. */
  function feathers(x, y, z, count = 10) {
    for (let i = 0; i < count; i += 1) {
      spawn(x + (Math.random() - 0.5) * 0.5, y + Math.random() * 0.6, z + (Math.random() - 0.5) * 0.5, {
        vx: (Math.random() - 0.5) * 2.2,
        vy: 1.4 + Math.random() * 1.6,
        vz: (Math.random() - 0.5) * 2.2,
        gravity: -1.1,
        drag: 0.9,
        life: 1.6 + Math.random() * 1.4,
        size: 0.34 + Math.random() * 0.3,
        color: Math.random() > 0.4 ? 0x6b4a33 : 0xd8cdb8,
      });
    }
  }

  /** Smoke: a slow, rising, grey column. */
  function smoke(x, y, z, count = 18, color = 0x8a8a86) {
    for (let i = 0; i < count; i += 1) {
      spawn(x + (Math.random() - 0.5) * 1.4, y + Math.random() * 0.5, z + (Math.random() - 0.5) * 1.4, {
        vx: (Math.random() - 0.5) * 0.9,
        vy: 0.8 + Math.random() * 1.1,
        vz: (Math.random() - 0.5) * 0.9,
        gravity: 0.1,
        drag: 0.6,
        life: 2.2 + Math.random() * 1.6,
        size: 1.4 + Math.random() * 1.4,
        color,
      });
    }
  }

  /** A splash ring on water. */
  function splash(x, y, z, count = 14) {
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const speed = 1.2 + Math.random() * 2.2;
      spawn(x, y, z, {
        vx: Math.cos(a) * speed,
        vz: Math.sin(a) * speed,
        vy: 2.0 + Math.random() * 2.0,
        gravity: -9,
        drag: 0.4,
        life: 0.6 + Math.random() * 0.5,
        size: 0.22 + Math.random() * 0.2,
        color: 0xbfd6e0,
      });
    }
  }

  /** Fireflies: slow, warm motes that drift at dusk. */
  function firefly(x, y, z, color = 0xffd27a) {
    spawn(x, y + Math.random() * 1.4, z, {
      vx: (Math.random() - 0.5) * 0.4,
      vy: 0.1 + Math.random() * 0.25,
      vz: (Math.random() - 0.5) * 0.4,
      gravity: 0,
      drag: 0.2,
      life: 3.5 + Math.random() * 3,
      size: 0.16 + Math.random() * 0.12,
      color,
    });
  }

  function update(dt) {
    for (let i = 0; i < MAX; i += 1) {
      const s = state[i];
      if (s.life <= 0) {
        if (alphas[i] !== 0) { alphas[i] = 0; sizes[i] = 0; }
        continue;
      }
      s.life -= dt;
      if (s.life <= 0) {
        alphas[i] = 0;
        sizes[i] = 0;
        continue;
      }
      const damp = Math.max(0, 1 - s.drag * dt);
      s.vx *= damp;
      s.vz *= damp;
      s.vy = s.vy * damp + s.gravity * dt;
      positions[i * 3] += s.vx * dt;
      positions[i * 3 + 1] += s.vy * dt;
      positions[i * 3 + 2] += s.vz * dt;
      const t = s.life / s.maxLife;
      alphas[i] = Math.min(1, t * 2.2) * s.fade;
      sizes[i] = s.size * (0.6 + (1 - t) * 0.9);
    }
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.color.needsUpdate = true;
    geometry.attributes.size.needsUpdate = true;
    geometry.attributes.alpha.needsUpdate = true;
  }

  function setPixelRatio(ratio) {
    material.uniforms.uPixelRatio.value = ratio;
  }

  function clear() {
    for (let i = 0; i < MAX; i += 1) {
      state[i].life = 0;
      alphas[i] = 0;
      sizes[i] = 0;
    }
    geometry.attributes.alpha.needsUpdate = true;
    geometry.attributes.size.needsUpdate = true;
  }

  return { spawn, dust, feathers, smoke, splash, firefly, update, setPixelRatio, clear, points };
}
