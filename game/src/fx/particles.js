// Particles: dust, feathers, smoke, splashes and fireflies drawn as one pool of screen-facing points.
//
// One geometry and one draw call carry every effect in the game. The pool is fixed and reused in a
// ring, so a burst never allocates and never grows the buffer mid-frame. Each particle keeps its own
// velocity, gravity and drag, which is enough to make dust settle, feathers flutter and smoke climb
// without a physics step or a second material.
import * as THREE from '../../vendor/three.module.min.js';

const POOL = 900;

export function createParticles(scene) {
  const position = new Float32Array(POOL * 3);
  const tint = new Float32Array(POOL * 3);
  const scale = new Float32Array(POOL);
  const fade = new Float32Array(POOL);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(tint, 3));
  geometry.setAttribute('size', new THREE.BufferAttribute(scale, 1));
  geometry.setAttribute('alpha', new THREE.BufferAttribute(fade, 1));

  // A point sprite: round, soft at the rim, and sized in world units that shrink with distance.
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexColors: true,
    uniforms: { uPixelRatio: { value: 1 } },
    vertexShader: `
      attribute float size;
      attribute float alpha;
      uniform float uPixelRatio;
      varying float vAlpha;
      varying vec3 vTint;
      void main() {
        vAlpha = alpha;
        vTint = color;
        vec4 eye = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = size * uPixelRatio * (300.0 / max(0.001, -eye.z));
        gl_Position = projectionMatrix * eye;
      }
    `,
    fragmentShader: `
      varying float vAlpha;
      varying vec3 vTint;
      void main() {
        float r = length(gl_PointCoord - vec2(0.5));
        if (r > 0.5) discard;
        gl_FragColor = vec4(vTint, vAlpha * smoothstep(0.5, 0.1, r));
      }
    `,
  });

  const cloud = new THREE.Points(geometry, material);
  cloud.frustumCulled = false;
  cloud.renderOrder = 3;
  scene.add(cloud);

  // One record per slot, parallel to the buffers. `left` counts down to zero, then the slot is free.
  const slots = [];
  const scratch = new THREE.Color();
  for (let i = 0; i < POOL; i += 1) {
    slots.push({ left: 0, span: 1, vx: 0, vy: 0, vz: 0, pull: 0, drag: 0, size: 1, weight: 1 });
    fade[i] = 0;
    scale[i] = 0;
  }
  let next = 0;

  function emit(x, y, z, spec) {
    const slot = next;
    next = (next + 1) % POOL;

    const s = slots[slot];
    s.left = spec.life ?? 0.8;
    s.span = s.left;
    s.vx = spec.vx ?? 0;
    s.vy = spec.vy ?? 0;
    s.vz = spec.vz ?? 0;
    s.pull = spec.gravity ?? -4;
    s.drag = spec.drag ?? 1.6;
    s.size = spec.size ?? 0.5;
    s.weight = spec.fade ?? 1;

    scratch.set(spec.color ?? 0xffffff);
    position[slot * 3] = x;
    position[slot * 3 + 1] = y;
    position[slot * 3 + 2] = z;
    tint[slot * 3] = scratch.r;
    tint[slot * 3 + 1] = scratch.g;
    tint[slot * 3 + 2] = scratch.b;
    scale[slot] = s.size;
    fade[slot] = 1;
    return slot;
  }

  /** A ring of grit kicked up where a foot lands. */
  function dust(x, y, z, count = 8, spread = 1.6, color = 0xb9a887) {
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = Math.random() * spread;
      emit(x, y + 0.06, z, {
        vx: Math.cos(angle) * speed,
        vz: Math.sin(angle) * speed,
        vy: Math.random() * 0.8,
        gravity: -1.2,
        drag: 2.4,
        life: 0.5 + Math.random() * 0.5,
        size: 0.3 + Math.random() * 0.4,
        color,
      });
    }
  }

  /** Moulted feathers: a burst that hangs, then settles slowly. */
  function feathers(x, y, z, count = 10) {
    for (let i = 0; i < count; i += 1) {
      emit(x + (Math.random() - 0.5) * 0.5, y + Math.random() * 0.6, z + (Math.random() - 0.5) * 0.5, {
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

  /** A slow column that rises and spreads. */
  function smoke(x, y, z, count = 18, color = 0x8a8a86) {
    for (let i = 0; i < count; i += 1) {
      emit(x + (Math.random() - 0.5) * 1.4, y + Math.random() * 0.5, z + (Math.random() - 0.5) * 1.4, {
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

  /** Water thrown outward and pulled back down hard. */
  function splash(x, y, z, count = 14) {
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.2 + Math.random() * 2.2;
      emit(x, y, z, {
        vx: Math.cos(angle) * speed,
        vz: Math.sin(angle) * speed,
        vy: 2.0 + Math.random() * 2.0,
        gravity: -9,
        drag: 0.4,
        life: 0.6 + Math.random() * 0.5,
        size: 0.22 + Math.random() * 0.2,
        color: 0xbfd6e0,
      });
    }
  }

  /** A warm mote that drifts and never falls. */
  function firefly(x, y, z, color = 0xffd27a) {
    emit(x, y + Math.random() * 1.4, z, {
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
    for (let i = 0; i < POOL; i += 1) {
      const s = slots[i];
      if (s.left <= 0) {
        // Parked slots hold no size and no alpha, so they cost no fill on the GPU.
        if (fade[i] !== 0) { fade[i] = 0; scale[i] = 0; }
        continue;
      }

      s.left -= dt;
      if (s.left <= 0) {
        fade[i] = 0;
        scale[i] = 0;
        continue;
      }

      const keep = Math.max(0, 1 - s.drag * dt);
      s.vx *= keep;
      s.vz *= keep;
      s.vy = s.vy * keep + s.pull * dt;

      const at = i * 3;
      position[at] += s.vx * dt;
      position[at + 1] += s.vy * dt;
      position[at + 2] += s.vz * dt;

      // Fade in over the first half of the life, then out, and swell as it ages.
      const age = s.left / s.span;
      fade[i] = Math.min(1, age * 2.2) * s.weight;
      scale[i] = s.size * (0.6 + (1 - age) * 0.9);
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
    for (let i = 0; i < POOL; i += 1) {
      slots[i].left = 0;
      fade[i] = 0;
      scale[i] = 0;
    }
    geometry.attributes.alpha.needsUpdate = true;
    geometry.attributes.size.needsUpdate = true;
  }

  return { spawn: emit, dust, feathers, smoke, splash, firefly, update, setPixelRatio, clear, points: cloud };
}
