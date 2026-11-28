// The kitchen: the last zone's threat, and the two things the whole game is about.
//
// The brief is explicit — the turkey is "chased by the farmer and dodging the oven and the carving
// knife" — and until now neither existed. They are not scenery here. The oven is a hazard volume
// that roasts the bird if it is pushed into the mouth, and the carving knife is a thrown weapon the
// cook winds up and hurls, which the player dodges by breaking line of sight or by moving.
//
// Both are built from the same primitives as the rest of the world, and both report their state
// through `handles` so the HUD and the quest layer can read them without knowing how they are drawn.
import * as THREE from '../../vendor/three.module.min.js';
import { groundHeightAt } from './zones.js';
import { range } from './random.js';
import { MAT, mesh } from './props.js';

/**
 * The range: a cast-iron stove with a firebox, a hob, a flue, and a door that swings open on its
 * hinges. The oven mouth is the kill volume — the door opening is a rectangle in local space, and
 * `mouth` reports it in world space so the hazard test does not have to guess.
 */
export function buildOven(x, z, yaw = 0) {
  const group = new THREE.Group();
  const baseY = groundHeightAt(x, z);
  group.position.set(x, baseY, z);
  group.rotation.y = yaw;
  group.name = 'oven';

  const iron = new THREE.MeshStandardMaterial({ color: 0x24211e, roughness: 0.62, metalness: 0.55 });
  const ironWarm = new THREE.MeshStandardMaterial({ color: 0x2e2724, roughness: 0.7, metalness: 0.4 });

  // The body: a box with a slightly proud top plate, which is what a range looks like.
  const body = mesh(new THREE.BoxGeometry(2.0, 1.15, 1.3), iron, 0, 0.58, 0);
  group.add(body);
  const top = mesh(new THREE.BoxGeometry(2.16, 0.1, 1.42), ironWarm, 0, 1.19, 0);
  group.add(top);

  // Four legs, so the firebox sits off the floor and the silhouette has gaps in it.
  for (const [lx, lz] of [[-0.86, -0.52], [0.86, -0.52], [-0.86, 0.52], [0.86, 0.52]]) {
    group.add(mesh(new THREE.CylinderGeometry(0.055, 0.045, 0.16, 6), iron, lx, 0.08, lz, false));
  }

  // The firebox mouth: a recessed dark box, with the door hinged on its left edge.
  const mouthW = 1.16;
  const mouthH = 0.62;
  const mouthY = 0.56;
  const mouthZ = 0.66;
  const cavity = mesh(new THREE.BoxGeometry(mouthW, mouthH, 0.1), new THREE.MeshStandardMaterial({ color: 0x0a0705, roughness: 1 }), 0, mouthY, mouthZ - 0.06, false);
  group.add(cavity);

  // The embers inside: a warm emissive plane that the bloom pass picks up, so the mouth glows.
  const emberMat = new THREE.MeshStandardMaterial({
    color: 0x2a0d04,
    emissive: 0xff5a14,
    emissiveIntensity: 2.6,
    roughness: 0.9,
  });
  const embers = mesh(new THREE.PlaneGeometry(mouthW * 0.92, mouthH * 0.86), emberMat, 0, mouthY, mouthZ - 0.02, false);
  group.add(embers);
  const emberLight = new THREE.PointLight(0xff6a20, 3.4, 9, 2);
  emberLight.position.set(0, mouthY, mouthZ + 0.18);
  group.add(emberLight);

  // The door: a hinged plate with a handle and a hinge barrel.
  const doorPivot = new THREE.Group();
  doorPivot.position.set(-mouthW / 2, mouthY, mouthZ + 0.02);
  const door = mesh(new THREE.BoxGeometry(mouthW, mouthH, 0.05), ironWarm, mouthW / 2, 0, 0);
  doorPivot.add(door);
  // A handle bar across the door.
  doorPivot.add(mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.52, 6), iron, mouthW * 0.72, 0.16, 0.06, false));
  doorPivot.add(mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.52, 6), iron, mouthW * 0.72, -0.16, 0.06, false));
  group.add(doorPivot);

  // The flue: a pipe up the back and out through the roof line.
  group.add(mesh(new THREE.CylinderGeometry(0.16, 0.18, 2.1, 10), iron, 0.62, 2.2, -0.42, false));
  group.add(mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.14, 10), iron, 0.62, 3.28, -0.42, false));

  // A hob ring and a kettle, because a stove with nothing on it is a box.
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.028, 5, 14), iron);
  ring.rotation.x = Math.PI / 2;
  ring.position.set(-0.56, 1.25, 0.1);
  group.add(ring);
  const kettle = mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshStandardMaterial({ color: 0x6a6a66, roughness: 0.4, metalness: 0.7 }), -0.56, 1.42, 0.1);
  kettle.scale.y = 0.85;
  group.add(kettle);
  group.add(mesh(new THREE.CylinderGeometry(0.028, 0.02, 0.22, 6), new THREE.MeshStandardMaterial({ color: 0x6a6a66, roughness: 0.4, metalness: 0.7 }), -0.38, 1.47, 0.1, false));

  // The mouth in world space: the hazard test reads this, and it follows the group's transform.
  const mouthLocal = new THREE.Vector3(0, mouthY, mouthZ + 0.1);
  const mouthWorld = new THREE.Vector3();

  return {
    group,
    x, z, baseY, yaw,
    mouthW, mouthH,
    doorPivot,
    embers,
    emberLight,
    /** The mouth centre in world space, recomputed on demand. */
    mouth() {
      mouthWorld.copy(mouthLocal).applyMatrix4(group.matrixWorld);
      return mouthWorld;
    },
    /** How far into the mouth a world point is, 0 outside, 1 at the back of the cavity. */
    depthOf(px, py, pz) {
      const local = new THREE.Vector3(px, py, pz);
      group.worldToLocal(local);
      const dx = Math.abs(local.x);
      const dy = Math.abs(local.y - mouthY);
      const dz = local.z - mouthZ;
      if (dx > mouthW / 2 || dy > mouthH / 2) return 0;
      if (dz > 0.34 || dz < -0.5) return 0;
      // Inside the mouth rectangle: how deep past the lip.
      return Math.min(1, Math.max(0, (0.34 - dz) / 0.84));
    },
    /** Open or shut. A shut door is still a hazard, just a smaller one. */
    setDoor(open) {
      doorPivot.rotation.y = open ? -1.05 : 0;
    },
    /** Flicker the embers; called each frame with the game clock. */
    update(time, heat = 1) {
      const flicker = 0.82 + Math.sin(time * 9.3) * 0.09 + Math.sin(time * 21.7 + 1.3) * 0.05;
      emberMat.emissiveIntensity = 2.2 * flicker * heat;
      emberLight.intensity = 3.4 * flicker * heat;
    },
  };
}

/**
 * The carving knife: a long blade, a bolster, a riveted handle. Built once and reused as the
 * projectile the cook throws, so the same object is both the threat in hand and the thing in flight.
 */
export function buildCarvingKnife() {
  const group = new THREE.Group();
  group.name = 'carving-knife';

  const steel = new THREE.MeshStandardMaterial({ color: 0xc8ccd0, roughness: 0.16, metalness: 0.96 });
  const handleMat = new THREE.MeshStandardMaterial({ color: 0x3a2418, roughness: 0.62, metalness: 0.05 });

  // The blade: a tapered box, thin in Z, with a clipped point. Built from a custom geometry so the
  // spine is straight and the edge curves up to the tip, which is what a carving knife looks like.
  const L = 0.62;
  const W = 0.085;
  const shape = new THREE.Shape();
  shape.moveTo(0, -W / 2);
  shape.lineTo(L * 0.72, -W / 2);
  shape.quadraticCurveTo(L * 0.94, -W * 0.3, L, 0);
  shape.lineTo(L * 0.72, W / 2);
  shape.lineTo(0, W / 2);
  shape.lineTo(0, -W / 2);
  const bladeGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.008, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.003, bevelSegments: 1, curveSegments: 6 });
  bladeGeo.translate(0, 0, -0.004);
  const blade = new THREE.Mesh(bladeGeo, steel);
  blade.castShadow = true;
  group.add(blade);

  // The bolster: a small collar where the blade meets the handle.
  const bolster = mesh(new THREE.BoxGeometry(0.03, W * 1.25, 0.026), steel, -0.014, 0, 0, false);
  group.add(bolster);

  // The handle: a rounded slab with three rivets.
  const handle = mesh(new THREE.BoxGeometry(0.19, 0.075, 0.028), handleMat, -0.12, 0, 0);
  handle.geometry.translate(0, 0, 0);
  group.add(handle);
  for (let i = 0; i < 3; i += 1) {
    const rivet = mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.032, 6), steel, -0.06 - i * 0.055, 0, 0, false);
    rivet.rotation.x = Math.PI / 2;
    group.add(rivet);
  }

  // The blade's own local axes: +X is the point, +Y is the spine. A caller that wants to orient it
  // along a velocity turns +X toward the direction of travel.
  group.userData.bladeLength = L;
  return group;
}

/**
 * The carving station: the block, the knives, and the cook's reach. This is the source of every
 * thrown knife in the last zone, and it holds the knife that is visible on the board.
 */
export function buildCarvingStation(x, z, yaw = 0) {
  const group = new THREE.Group();
  const baseY = groundHeightAt(x, z);
  group.position.set(x, baseY, z);
  group.rotation.y = yaw;
  group.name = 'carving-station';

  // A butcher's block: thick top, four legs, a lower shelf.
  const top = mesh(new THREE.BoxGeometry(1.5, 0.14, 0.9), MAT.plank, 0, 0.92, 0);
  group.add(top);
  for (const [lx, lz] of [[-0.62, -0.34], [0.62, -0.34], [-0.62, 0.34], [0.62, 0.34]]) {
    group.add(mesh(new THREE.BoxGeometry(0.09, 0.9, 0.09), MAT.woodDark, lx, 0.45, lz, false));
  }
  group.add(mesh(new THREE.BoxGeometry(1.3, 0.05, 0.7), MAT.woodDark, 0, 0.28, 0, false));

  // The knife on the board, laid flat and angled across it.
  const restingKnife = buildCarvingKnife();
  restingKnife.position.set(-0.2, 1.02, 0.02);
  restingKnife.rotation.y = 0.24;
  restingKnife.rotation.z = 0.02;
  group.add(restingKnife);

  // A steel and a whetstone, so the station reads as a station.
  group.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.34, 6), new THREE.MeshStandardMaterial({ color: 0xb8bcc0, roughness: 0.2, metalness: 0.9 }), 0.52, 1.06, -0.2, false));
  group.add(mesh(new THREE.BoxGeometry(0.22, 0.04, 0.1), new THREE.MeshStandardMaterial({ color: 0x4a4a48, roughness: 0.98 }), 0.3, 1.02, 0.28, false));

  return { group, x, z, baseY, yaw, restingKnife };
}

/**
 * A thrown knife in flight. The state machine is deliberately small: it travels, it can hit, and it
 * sticks in whatever it lands in. The game owns the hit test; this owns the geometry and the arc.
 */
export function createThrownKnife(scene) {
  /**
   * Gravity acting on a thrown knife, m/s². `throwFrom` solves its vertical velocity against THIS
   * value and `update` integrates with it, so the solved arc and the simulated arc cannot drift.
   */
  const KNIFE_GRAVITY = 9.4;
  const model = buildCarvingKnife();
  // A thrown knife is bigger on screen than one on a board, and the player has to read it coming.
  model.scale.setScalar(1.9);
  model.visible = false;
  scene.add(model);

  const state = {
    active: false,
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    spin: 0,
    life: 0,
    stuck: false,
    stuckTimer: 0,
  };

  /**
   * Throw from a point toward a target point, with a flat arc and a fixed spin.
   *
   * The vertical aim matters more than it looks: the throw used to flatten `dir.y` to zero and then
   * give the knife a constant `vel.y = 1.1`, so every throw left the cook's hand already climbing and
   * only came back down under gravity. Measured: at 6 m the knife crossed the bird's column at 1.17 m
   * above its feet while the bird's capsule is 0.9 m tall - it flew over the turkey's head every time,
   * and the maze station, whose neighbours are 3.4 m cell walls, could never land a hit at all.
   *
   * The fix is to solve for the vertical velocity that actually reaches the target: given the
   * horizontal travel time at this speed, pick `vel.y` so the arc passes through the target's height.
   */
  function throwFrom(origin, target, speed = 15) {
    state.active = true;
    state.stuck = false;
    state.stuckTimer = 0;
    state.life = 0;
    state.pos.copy(origin);
    const dir = new THREE.Vector3().subVectors(target, origin);
    dir.y = 0;
    if (dir.lengthSq() < 0.0001) dir.set(0, 0, 1);
    const flat = dir.length();
    dir.normalize();
    state.vel.copy(dir).multiplyScalar(speed);
    // Aim at the target, not above it. Horizontal flight takes flat/speed seconds; over that time
    // gravity takes GRAVITY * t out of the vertical, so the launch velocity that lands on
    // target.y is (dy + 0.5*g*t^2) / t. The previous constant (+1.1) was a lob that overflew
    // everything closer than about 8 m.
    const tFlight = Math.max(0.08, flat / Math.max(1, speed));
    state.vel.y = (target.y - origin.y + 0.5 * KNIFE_GRAVITY * tFlight * tFlight) / tFlight;
    model.visible = true;
    model.position.copy(state.pos);
    // Point the blade along the direction of travel.
    model.rotation.set(0, Math.atan2(dir.x, dir.z) - Math.PI / 2, 0);
    return state;
  }

  /**
   * Advance one step. Returns 'flying', 'stuck' or 'gone'. The caller does the hit test against the
   * bird between the previous and current position, so a fast knife cannot tunnel through it.
   */
  function update(dt, groundAt) {
    if (!state.active) return 'gone';
    state.life += dt;

    if (state.stuck) {
      state.stuckTimer -= dt;
      if (state.stuckTimer <= 0) {
        state.active = false;
        model.visible = false;
        return 'gone';
      }
      return 'stuck';
    }

    state.pos.addScaledVector(state.vel, dt);
    state.vel.y -= KNIFE_GRAVITY * dt;
    state.spin += dt * 22;
    model.position.copy(state.pos);
    // Tumble end over end while it flies: a knife thrown by a cook is not a dart.
    model.rotation.x = state.spin;

    const ground = groundAt(state.pos.x, state.pos.z);
    if (state.pos.y <= ground + 0.05) {
      state.pos.y = ground + 0.05;
      state.stuck = true;
      state.stuckTimer = 2.6;
      model.position.copy(state.pos);
      model.rotation.x = Math.PI * 0.5;
      return 'stuck';
    }
    if (state.life > 4) {
      state.active = false;
      model.visible = false;
      return 'gone';
    }
    return 'flying';
  }

  function reset() {
    state.active = false;
    state.stuck = false;
    model.visible = false;
  }

  return { model, state, throwFrom, update, reset };
}

/**
 * The kitchen yard: a small outdoor prep area at the far end of Route 9, where the cook works. It
 * exists so the oven and the carving station have a place to stand that the player must cross.
 */
export function buildKitchenYard(collision, x, z) {
  const group = new THREE.Group();
  const baseY = groundHeightAt(x, z);
  group.position.set(x, baseY, z);
  group.name = 'kitchen-yard';

  // A plank deck, so the kitchen reads as a built place rather than a patch of road.
  const deck = mesh(new THREE.BoxGeometry(16, 0.1, 11), MAT.plank, 0, 0.05, 0, false);
  deck.receiveShadow = true;
  group.add(deck);
  // Deck edging.
  for (const [ex, ez, ew, ed] of [[0, -5.4, 16, 0.22], [0, 5.4, 16, 0.22], [-7.9, 0, 0.22, 11], [7.9, 0, 0.22, 11]]) {
    group.add(mesh(new THREE.BoxGeometry(ew, 0.24, ed), MAT.woodDark, ex, 0.12, ez, false));
  }

  // A prep table and a stack of crates, for cover.
  group.add(mesh(new THREE.BoxGeometry(2.4, 0.09, 1.0), MAT.plank, -4.6, 0.92, -2.6));
  for (const [lx, lz] of [[-5.7, -3.0], [-3.5, -3.0], [-5.7, -2.2], [-3.5, -2.2]]) {
    group.add(mesh(new THREE.BoxGeometry(0.08, 0.9, 0.08), MAT.woodDark, lx, 0.45, lz, false));
  }
  collision.addBox(x - 4.6, z - 2.6, 1.2, 0.5, { top: baseY + 0.96, tag: 'prep-table' });

  for (const [cx, cz, s] of [[5.4, -3.4, 0.9], [6.2, -2.4, 0.75], [5.8, 3.6, 0.85]]) {
    group.add(mesh(new THREE.BoxGeometry(s, s, s), MAT.wood, cx, s / 2 + 0.1, cz));
    collision.addBox(x + cx, z + cz, s / 2, s / 2, { top: baseY + s + 0.1, tag: 'crate' });
  }

  // A hanging bulb on a wire, which is the only light in the last zone that is not fire.
  const bulb = new THREE.PointLight(0xffd9a0, 1.6, 14, 2);
  bulb.position.set(0, 3.1, 0);
  group.add(bulb);
  group.add(mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshStandardMaterial({ color: 0xfff0d0, emissive: 0xffd9a0, emissiveIntensity: 3 }), 0, 3.05, 0, false));
  group.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.2, 4), new THREE.MeshStandardMaterial({ color: 0x1a1a18 }), 0, 3.7, 0, false));

  return { group, x, z, baseY, bulb };
}

export { MAT, mesh };
