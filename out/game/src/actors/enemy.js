// The enemies: a farmer, a dog and three hunters, all on one state machine.
//
//   idle → patrol → suspicious → investigate → chase → search → return → patrol
//
// What changes between them is numbers (speed, sight, hearing) and a couple of behaviours: the dog
// tracks scent and follows a trail the turkey leaves, and the hunters lay and check traps. The
// state machine itself is shared, so a fix to "gives up too early" fixes all five.
import * as THREE from '../../vendor/three.module.min.js';
import { AI, STEALTH } from '../config.js';
import { groundHeightAt } from '../world/zones.js';

export const ST = Object.freeze({
  IDLE: 'idle',
  PATROL: 'patrol',
  SUSPICIOUS: 'suspicious',
  INVESTIGATE: 'investigate',
  CHASE: 'chase',
  SEARCH: 'search',
  RETURN: 'return',
  CAPTURE: 'capture',
  STUNNED: 'stunned',
});

/** A crude human: hips, torso, head, two arms, two legs, plus a hat or a dog's shape. */
function buildHumanoid(kind, colors) {
  const root = new THREE.Group();
  root.name = kind;
  const skin = new THREE.MeshStandardMaterial({ color: colors.skin, roughness: 0.82, flatShading: true });
  const cloth = new THREE.MeshStandardMaterial({ color: colors.cloth, roughness: 0.9, flatShading: true });
  const hat = new THREE.MeshStandardMaterial({ color: colors.hat, roughness: 0.88, flatShading: true });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.72, 0.32), cloth);
  torso.position.y = 1.12;
  torso.castShadow = true;
  root.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 7), skin);
  head.position.y = 1.62;
  head.castShadow = true;
  root.add(head);

  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.03, 10), hat);
  brim.position.y = 1.72;
  root.add(brim);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.16, 9), hat);
  crown.position.y = 1.8;
  root.add(crown);

  const arms = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.33, 1.4, 0);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.62, 0.14), cloth);
    arm.position.y = -0.3;
    arm.castShadow = true;
    pivot.add(arm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), skin);
    hand.position.y = -0.62;
    pivot.add(hand);
    root.add(pivot);
    arms.push(pivot);
  }

  const legs = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.14, 0.76, 0);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.76, 0.18), new THREE.MeshStandardMaterial({ color: colors.trousers, roughness: 0.92, flatShading: true }));
    leg.position.y = -0.38;
    leg.castShadow = true;
    pivot.add(leg);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.13, 0.3), new THREE.MeshStandardMaterial({ color: 0x2a2118, roughness: 0.95 }));
    boot.position.set(0, -0.76, 0.06);
    pivot.add(boot);
    root.add(pivot);
    legs.push(pivot);
  }

  // The farmer carries a pitchfork; the hunters a rifle. A prop that reads at a glance.
  if (kind === 'farmer') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.7, 5), new THREE.MeshStandardMaterial({ color: 0x6b5433, roughness: 0.9 }));
    shaft.position.set(0.42, 1.0, 0.08);
    shaft.rotation.z = 0.12;
    root.add(shaft);
    for (const tine of [-1, 0, 1]) {
      const prong = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.008, 0.3, 4), new THREE.MeshStandardMaterial({ color: 0x9aa0a4, roughness: 0.4, metalness: 0.6 }));
      prong.position.set(0.42 + tine * 0.06, 1.9, 0.08);
      root.add(prong);
    }
  } else if (kind === 'hunter') {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.05, 5), new THREE.MeshStandardMaterial({ color: 0x30302e, roughness: 0.5, metalness: 0.5 }));
    barrel.position.set(0.3, 1.15, 0.22);
    barrel.rotation.x = 0.42;
    root.add(barrel);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.13, 0.4), new THREE.MeshStandardMaterial({ color: 0x53361f, roughness: 0.85 }));
    stock.position.set(0.3, 0.94, -0.1);
    root.add(stock);
    // An orange vest: hunters read from across the valley.
    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.44, 0.36), new THREE.MeshStandardMaterial({ color: 0xd4591c, roughness: 0.75, emissive: 0x3a1204, emissiveIntensity: 0.5 }));
    vest.position.y = 1.22;
    root.add(vest);
  }

  root.userData = { arms, legs, head, torso, phase: 0 };
  return root;
}

/** A dog: a low body, four legs, a wedge head, a tail. */
function buildDog() {
  const root = new THREE.Group();
  root.name = 'dog';
  const fur = new THREE.MeshStandardMaterial({ color: 0x5a4530, roughness: 0.94, flatShading: true });
  const dark = new THREE.MeshStandardMaterial({ color: 0x33261a, roughness: 0.94, flatShading: true });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.86), fur);
  body.position.y = 0.56;
  body.castShadow = true;
  root.add(body);
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.4, 0.34), fur);
  chest.position.set(0, 0.58, 0.34);
  root.add(chest);

  const head = new THREE.Group();
  head.position.set(0, 0.72, 0.52);
  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.28), fur);
  head.add(skull);
  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.13, 0.26), dark);
  snout.position.set(0, -0.04, 0.24);
  head.add(snout);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 4), dark);
    ear.position.set(side * 0.1, 0.16, -0.02);
    ear.rotation.z = side * 0.24;
    head.add(ear);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 5, 4), new THREE.MeshBasicMaterial({ color: 0x0d0906 }));
    eye.position.set(side * 0.09, 0.04, 0.14);
    head.add(eye);
  }
  root.add(head);

  const legs = [];
  for (const [lx, lz] of [[-0.14, 0.3], [0.14, 0.3], [-0.14, -0.3], [0.14, -0.3]]) {
    const pivot = new THREE.Group();
    pivot.position.set(lx, 0.42, lz);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.42, 0.1), fur);
    leg.position.y = -0.21;
    leg.castShadow = true;
    pivot.add(leg);
    root.add(pivot);
    legs.push(pivot);
  }
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.34, 5), dark);
  tail.position.set(0, 0.66, -0.46);
  tail.rotation.x = -0.5;
  root.add(tail);

  root.userData = { legs, head, tail, phase: 0 };
  return root;
}

/**
 * One enemy. `spec` is AI.farmer / AI.dog / AI.hunter, `route` a list of {x,z} waypoints (patrol),
 * `kind` the model to build. The enemy never teleports: it walks, and it can be outrun.
 */
export function createEnemy(kind, spec, route, model, spawnRouteIndex = 0) {
  const start = route[spawnRouteIndex % route.length];
  const root = model.root;
  root.position.set(start.x, groundHeightAt(start.x, start.z), start.z);

  const brain = {
    kind,
    spec,
    root,
    model,
    route: route.map((p) => ({ ...p })),
    home: { ...start },
    state: ST.PATROL,
    routeIndex: (spawnRouteIndex + 1) % route.length,
    pos: new THREE.Vector3(start.x, groundHeightAt(start.x, start.z), start.z),
    vel: new THREE.Vector3(),
    yaw: 0,
    wait: 0,
    detect: 0,
    lastKnown: null,
    memory: 0,
    searchTimer: 0,
    searchTarget: null,
    hearTimer: 0,
    stunTimer: 0,
    alerted: false,
    attacking: false,
    bob: 0,
    // Dog only: the scent trail it is following.
    scent: null,
  };

  /** The eye height used for line-of-sight tests. */
  function eyeY() {
    return brain.pos.y + (kind === 'dog' ? 0.72 : 1.55);
  }

  function setState(next) {
    if (brain.state === next) return;
    brain.state = next;
    brain.searchTimer = 0;
  }

  /** Angle to a world point, and whether it sits within the fov cone. */
  function angleTo(x, z) {
    const dx = x - brain.pos.x;
    const dz = z - brain.pos.z;
    return Math.atan2(dx, dz);
  }

  function facingDot(tx, tz) {
    const dx = tx - brain.pos.x;
    const dz = tz - brain.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.001) return 1;
    // The model faces +Z, so its forward is (sin(yaw), cos(yaw)).
    const fx = Math.sin(brain.yaw);
    const fz = Math.cos(brain.yaw);
    return (dx * fx + dz * fz) / dist;
  }

  /**
   * How strongly this enemy notices the bird right now: 0 never, 1 point blank in the open.
   * This one function is the whole stealth system's input.
   */
  function noticeStrength(player, context) {
    const playerState = player.state;
    if (!playerState.alive) return 0;
    if (playerState.hidden) {
      // Hidden in a spot right under their nose still leaks a little—but not enough to chase.
      const d = Math.hypot(playerState.pos.x - brain.pos.x, playerState.pos.z - brain.pos.z);
      return d < 2.2 ? 0.06 : 0;
    }
    const dx = playerState.pos.x - brain.pos.x;
    const dz = playerState.pos.z - brain.pos.z;
    const dist = Math.hypot(dx, dz);
    const range = playerState.crouching ? Math.min(spec.sight, STEALTH.sightRangeSneak + 8) : spec.sight;
    if (dist > range) return 0;

    const dot = facingDot(playerState.pos.x, playerState.pos.z);
    const inCone = dot > STEALTH.fovCos;
    // Outside the cone they can still catch movement in the periphery, at a heavy discount.
    const peripheral = !inCone && dot > STEALTH.peripheroCos;

    let strength = 1 - dist / range;
    if (!inCone) strength *= peripheral ? 0.22 : 0;
    if (strength <= 0) return 0;

    // Movement: a still bird is harder to notice than a running one, but at close range a farmer
    // looking straight at it still sees it. The floor rises as the bird gets nearer.
    const speed = Math.hypot(playerState.vel.x, playerState.vel.z);
    if (speed < 0.3) {
      const close = Math.max(0, 1 - dist / (range * 0.55));
      strength *= 0.55 + close * 0.45;
    } else if (playerState.sprinting) strength *= 1.35;
    else if (playerState.crouching) strength *= 0.5;

    // Concealment: bushes, dark, and the barn's shadow.
    if (playerState.inBush) strength *= STEALTH.bushConceal;
    if (context.dark) strength *= STEALTH.darkConceal;

    // Line of sight is the final word.
    if (!context.clearLine) return 0;
    return Math.min(1, strength);
  }

  /** Walk toward a point at a given speed, sliding against the world. */
  function steerTo(tx, tz, speed, dt, collision) {
    const dx = tx - brain.pos.x;
    const dz = tz - brain.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.08) return dist;
    const ux = dx / dist;
    const uz = dz / dist;
    const wanted = Math.atan2(ux, uz);
    let delta = wanted - brain.yaw;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    brain.yaw += Math.max(-spec.turnRate * dt, Math.min(spec.turnRate * dt, delta));

    const moveX = ux * speed * dt;
    const moveZ = uz * speed * dt;
    const moved = collision.move(brain.pos.x, brain.pos.z, moveX, moveZ, 0.42, brain.pos.y);
    brain.pos.x = moved.x;
    brain.pos.z = moved.z;
    brain.pos.y = groundHeightAt(brain.pos.x, brain.pos.z);
    return dist;
  }

  /**
   * Advance the brain. `ctx` carries {player, collision, dark, time, onCapture, onAttack, traps}.
   */
  function update(dt, ctx) {
    if (brain.stunTimer > 0) {
      brain.stunTimer -= dt;
      setState(ST.STUNNED);
      brain.detect = Math.max(0, brain.detect - dt * 1.6);
      brain.root.position.copy(brain.pos);
      brain.root.rotation.y = brain.yaw;
      return;
    }
    if (brain.state === ST.STUNNED) setState(ST.PATROL);

    const player = ctx.player;
    const pState = player.state;
    const distToPlayer = Math.hypot(pState.pos.x - brain.pos.x, pState.pos.z - brain.pos.z);

    // ---- Perception
    const clear = ctx.collision.clearLine(brain.pos.x, brain.pos.z, pState.pos.x, pState.pos.z, eyeY(), player.eyeY());
    const strength = noticeStrength(player, { clearLine: clear, dark: ctx.dark });
    if (strength > 0) {
      brain.detect = Math.min(1, brain.detect + strength * STEALTH.detectRate * dt * 1.4);
      brain.lastKnown = { x: pState.pos.x, z: pState.pos.z };
      brain.memory = spec.memory;
    } else {
      // Detection decays, slower when they already saw you.
      brain.detect = Math.max(0, brain.detect - STEALTH.detectDecay * dt * (brain.alerted ? 0.55 : 1.15));
    }

    // ---- Hearing: noise above their threshold pulls them toward the sound.
    const noise = pState.noise;
    const heard = noise > 6 && distToPlayer < spec.hearing;
    if (heard) {
      brain.hearTimer = 0.3;
      brain.lastKnown = { x: pState.pos.x, z: pState.pos.z };
      if (brain.state === ST.PATROL && brain.detect < STEALTH.suspiciousAt) {
        setState(ST.SUSPICIOUS);
      }
    } else {
      brain.hearTimer = Math.max(0, brain.hearTimer - dt);
    }

    // ---- Distraction: a thrown decoy somewhere else is very interesting.
    if (ctx.distraction) {
      const d = Math.hypot(ctx.distraction.x - brain.pos.x, ctx.distraction.z - brain.pos.z);
      if (d < 22) {
        brain.lastKnown = { x: ctx.distraction.x, z: ctx.distraction.z };
        if (brain.state !== ST.CHASE) setState(ST.INVESTIGATE);
        brain.memory = Math.max(brain.memory, 4);
      }
    }

    // A hidden bird is not a target: hiding has to break a chase, or the mechanic is decorative.
    if (pState.hidden && brain.state === ST.CHASE) {
      brain.detect = Math.min(brain.detect, STEALTH.suspiciousAt - 0.01);
      brain.searchTarget = brain.lastKnown ? { ...brain.lastKnown } : { ...brain.pos };
      setState(ST.SEARCH);
      brain.searchTimer = Math.max(1.5, spec.memory * 0.6);
    }

    brain.alerted = brain.detect >= STEALTH.alertedAt;

    // ---- State transitions
    if (brain.detect >= STEALTH.chaseAt && brain.lastKnown) {
      setState(ST.CHASE);
    } else if (brain.state === ST.CHASE && brain.detect < STEALTH.suspiciousAt) {
      // Lost them: go to the last place they were seen and search.
      if (brain.lastKnown) {
        brain.searchTarget = { ...brain.lastKnown };
        setState(ST.SEARCH);
        brain.searchTimer = spec.memory * 0.5;
      } else {
        setState(ST.RETURN);
      }
    } else if (brain.state === ST.PATROL && brain.detect > STEALTH.suspiciousAt) {
      setState(ST.SUSPICIOUS);
    } else if (brain.state === ST.SUSPICIOUS && brain.detect > STEALTH.alertedAt) {
      setState(ST.INVESTIGATE);
    }

    // ---- Behaviour
    let speed = 0;
    switch (brain.state) {
      case ST.IDLE: {
        brain.wait -= dt;
        if (brain.wait <= 0) setState(ST.PATROL);
        break;
      }
      case ST.PATROL: {
        const target = brain.route[brain.routeIndex];
        if (!target) { setState(ST.IDLE); brain.wait = 1.6; break; }
        speed = spec.speed;
        const d = steerTo(target.x, target.z, speed, dt, ctx.collision);
        if (d < 1.1) {
          brain.routeIndex = (brain.routeIndex + 1) % brain.route.length;
          // Pause at each waypoint, and look around.
          brain.wait = 0.7 + ((brain.routeIndex * 37) % 11) / 12;
          if (brain.wait > 1.2) setState(ST.IDLE);
        }
        break;
      }
      case ST.SUSPICIOUS: {
        // Stop and stare toward the last known point, turning slowly.
        speed = 0;
        if (brain.lastKnown) {
          const want = angleTo(brain.lastKnown.x, brain.lastKnown.z);
          let delta = want - brain.yaw;
          while (delta > Math.PI) delta -= Math.PI * 2;
          while (delta < -Math.PI) delta += Math.PI * 2;
          brain.yaw += Math.max(-1.4 * dt, Math.min(1.4 * dt, delta));
        }
        brain.wait -= dt;
        if (brain.wait <= 0 && brain.detect < STEALTH.suspiciousAt) setState(ST.PATROL);
        if (brain.detect > STEALTH.alertedAt && brain.lastKnown) setState(ST.INVESTIGATE);
        break;
      }
      case ST.INVESTIGATE: {
        if (!brain.lastKnown) { setState(ST.RETURN); break; }
        speed = spec.speed * 1.25;
        const d = steerTo(brain.lastKnown.x, brain.lastKnown.z, speed, dt, ctx.collision);
        if (d < 1.4) {
          brain.searchTarget = { ...brain.lastKnown };
          setState(ST.SEARCH);
          brain.searchTimer = spec.memory * 0.6;
        }
        break;
      }
      case ST.CHASE: {
        const target = brain.lastKnown ?? { x: pState.pos.x, z: pState.pos.z };
        speed = spec.chaseSpeed;
        steerTo(target.x, target.z, speed, dt, ctx.collision);
        // In range: a strike.
        if (distToPlayer < spec.captureRange + 0.4 && pState.alive && !pState.hidden) {
          if (brain.kind === 'dog') ctx.onAttack(brain, spec.damage, 'the dog');
          else ctx.onAttack(brain, spec.damage, brain.kind === 'farmer' ? 'the farmer' : 'a hunter');
          brain.attacking = true;
        }
        // A chase that drags on loses the trail if the prey is out of sight.
        brain.memory -= dt;
        if (brain.memory <= 0) {
          brain.searchTarget = brain.lastKnown ? { ...brain.lastKnown } : { ...brain.pos };
          setState(ST.SEARCH);
          brain.searchTimer = Math.max(2, spec.memory * 0.7);
          brain.detect = Math.min(brain.detect, STEALTH.suspiciousAt);
        }
        break;
      }
      case ST.SEARCH: {
        // Walk to the last known point, then circle it looking for the bird.
        brain.searchTimer -= dt;
        if (!brain.searchTarget) {
          setState(ST.RETURN);
          break;
        }
        const d = Math.hypot(brain.searchTarget.x - brain.pos.x, brain.searchTarget.z - brain.pos.z);
        if (d > 1.6) {
          speed = spec.speed * 1.1;
          steerTo(brain.searchTarget.x, brain.searchTarget.z, speed, dt, ctx.collision);
        } else {
          // Sweep a circle: each visit steps the target around the search centre.
          const a = ctx.time * 0.9 + brain.routeIndex * 1.7;
          const rx = brain.searchTarget.x + Math.cos(a) * AI.searchRadius * 0.35;
          const rz = brain.searchTarget.z + Math.sin(a) * AI.searchRadius * 0.35;
          speed = spec.speed * 0.9;
          steerTo(rx, rz, speed, dt, ctx.collision);
        }
        if (brain.searchTimer <= 0) {
          brain.lastKnown = null;
          setState(ST.RETURN);
        }
        break;
      }
      case ST.RETURN: {
        const home = brain.home;
        speed = spec.speed;
        const d = steerTo(home.x, home.z, speed, dt, ctx.collision);
        if (d < 1.2) {
          brain.detect = 0;
          brain.alerted = false;
          setState(ST.PATROL);
          // Resume at the nearest waypoint.
          let best = 0;
          let bestD = Infinity;
          for (let i = 0; i < brain.route.length; i += 1) {
            const dd = (brain.route[i].x - brain.pos.x) ** 2 + (brain.route[i].z - brain.pos.z) ** 2;
            if (dd < bestD) { bestD = dd; best = i; }
          }
          brain.routeIndex = best;
        }
        break;
      }
      default:
        break;
    }

    // ---- The dog's scent trail: it drifts toward the freshest scent while searching.
    if (brain.kind === 'dog' && ctx.scent && (brain.state === ST.SEARCH || brain.state === ST.INVESTIGATE)) {
      const s = ctx.scent;
      const d = Math.hypot(s.x - brain.pos.x, s.z - brain.pos.z);
      if (d > 1.2) {
        speed = Math.max(speed, spec.speed * 1.2);
        steerTo(s.x, s.z, speed, dt, ctx.collision);
      }
    }

    // ---- Animation
    brain.bob += dt * (state_speedFactor(brain.state, spec) * 6.5 + 1.2);
    animateModel(dt, brain, speed > 0.1);

    brain.root.position.set(brain.pos.x, brain.pos.y, brain.pos.z);
    brain.root.rotation.y = brain.yaw;
  }

  return {
    brain,
    update,
    eyeY,
    setState,
    /** A distraction to investigate (thrown decoy, or a trap that snapped). */
    distract(x, z) {
      brain.lastKnown = { x, z };
      brain.memory = Math.max(brain.memory, 4.5);
      if (brain.state !== ST.CHASE) setState(ST.INVESTIGATE);
    },
    /** Knock the enemy back and briefly stun it (the smoke bundle and the trap disabler use this). */
    stun(seconds) {
      brain.stunTimer = Math.max(brain.stunTimer, seconds);
      brain.detect = 0;
      brain.lastKnown = null;
    },
  };
}

function state_speedFactor(state, spec) {
  if (state === ST.CHASE) return 1.9;
  if (state === ST.INVESTIGATE || state === ST.SEARCH) return 1.35;
  if (state === ST.PATROL) return 1;
  return 0.3;
}

/** Pose a human or a dog for this frame. */
function animateModel(dt, brain, walking) {
  const rig = brain.model;
  const factor = walking ? 1 : 0.18;
  rig.phase += dt * (brain.kind === 'dog' ? 10.5 : 6.2) * factor;
  const swing = Math.sin(rig.phase) * (brain.kind === 'dog' ? 0.7 : 0.55) * (walking ? 1 : 0.15);

  if (brain.kind === 'dog') {
    const legs = brain.model.legs;
    legs[0].rotation.x = swing;
    legs[1].rotation.x = -swing;
    legs[2].rotation.x = -swing;
    legs[3].rotation.x = swing;
    brain.model.head.rotation.x = -0.12 + Math.sin(rig.phase * 0.5) * 0.12;
    brain.model.tail.rotation.z = Math.sin(rig.phase * 1.7) * 0.4;
  } else {
    const arms = brain.model.arms;
    const legs = brain.model.legs;
    legs[0].rotation.x = swing;
    legs[1].rotation.x = -swing;
    arms[0].rotation.x = -swing * 0.75;
    arms[1].rotation.x = swing * 0.75;
    // In a chase the arms pump higher and the head leans forward.
    const chase = brain.state === ST.CHASE;
    brain.model.head.rotation.x = chase ? -0.2 : 0;
    rig.phase += 0;
  }
}

export { buildHumanoid, buildDog };
