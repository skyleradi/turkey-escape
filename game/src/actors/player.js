// The turkey, as the game drives it: a capsule with intent. Handles acceleration, sprint, sneak,
// jump, glide, stamina, hunger, health, the model's animation and the noise it makes.
import * as THREE from '../../vendor/three.module.min.js';
import { MOVE, SURVIVAL, STEALTH } from '../config.js';
import { createTurkey } from './turkey-model.js';
import { groundHeightAt } from '../world/zones.js';

export function createPlayer(spawn) {
  const model = createTurkey();
  const state = {
    pos: new THREE.Vector3(spawn.x, groundHeightAt(spawn.x, spawn.z), spawn.z),
    vel: new THREE.Vector3(),
    yaw: Math.PI,
    speed: 0,
    grounded: true,
    gliding: false,
    crouching: false,
    sprinting: false,
    moving: false,
    health: SURVIVAL.maxHealth,
    stamina: SURVIVAL.maxStamina,
    hunger: SURVIVAL.maxHunger,
    detected: 0,
    noise: 0,
    hidden: false,
    hideSpot: null,
    phase: 0,
    flinch: 0,
    hurtCooldown: 0,
    regenTimer: 0,
    alive: true,
    caught: false,
    escaped: false,
    distanceTravelled: 0,
    lastSafePos: new THREE.Vector3(spawn.x, groundHeightAt(spawn.x, spawn.z), spawn.z),
  };

  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const wish = new THREE.Vector3();

  /** Damage the bird from a source, with a short invulnerability so a chase is survivable. */
  function hurt(amount, cause) {
    if (state.hurtCooldown > 0 || !state.alive) return false;
    state.health = Math.max(0, state.health - amount);
    state.hurtCooldown = 0.85;
    state.flinch = 1;
    state.regenTimer = SURVIVAL.regenDelay;
    if (state.health <= 0) {
      state.alive = false;
      state.caught = true;
    }
    return cause;
  }

  /**
   * Damage that ignores the invulnerability window.
   *
   * A hit from a farmer is a discrete event and the cooldown is what makes a chase survivable: two
   * farmers cannot both land a blow on the same frame. Heat is not a discrete event. Standing in an
   * oven applies damage every frame, and routing it through `hurt` would mean the bird takes one
   * tick of damage, becomes immune for 0.85 s, and can stand in the fire indefinitely. This is the
   * path for a hazard that is continuously present.
   */
  function damageOverTime(amount, cause) {
    if (!state.alive) return false;
    state.health = Math.max(0, state.health - amount);
    state.flinch = Math.min(1, state.flinch + amount * 0.05);
    state.regenTimer = SURVIVAL.regenDelay;
    if (state.health <= 0) {
      state.alive = false;
      state.caught = true;
    }
    return cause;
  }

  function heal(amount) {
    state.health = Math.min(SURVIVAL.maxHealth, state.health + amount);
  }

  function eat(amount) {
    state.hunger = Math.min(SURVIVAL.maxHunger, state.hunger + amount);
  }

  /**
   * Advance the bird. `intent` is {forward, strafe, run, crouch, jump, glide, look} already resolved
   * from the input layer against the camera. `collision` moves and slides the capsule.
   */
  function update(dt, intent, collision, cameraYaw) {
    if (!state.alive) return;

    state.hurtCooldown = Math.max(0, state.hurtCooldown - dt);
    state.flinch = Math.max(0, state.flinch - dt * 2.6);
    state.regenTimer = Math.max(0, state.regenTimer - dt);

    // Turn the intent into a world-space direction relative to where the camera looks.
    forward.set(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
    right.set(Math.cos(cameraYaw), 0, -Math.sin(cameraYaw));
    wish.set(0, 0, 0);
    wish.addScaledVector(forward, intent.forward);
    wish.addScaledVector(right, intent.strafe);
    const wishLen = wish.length();
    state.moving = wishLen > 0.08;
    if (wishLen > 0.0001) wish.normalize();

    state.crouching = intent.crouch && state.grounded;
    const wantsSprint = intent.run && !state.crouching && state.stamina > 4;
    state.sprinting = wantsSprint && state.moving;

    // Target speed by posture.
    let target = 0;
    if (state.moving) {
      target = state.crouching ? MOVE.sneak : (state.sprinting ? MOVE.sprint : (intent.run ? MOVE.run : MOVE.walk));
    }

    // Horizontal velocity chases the target; in the air the control is looser.
    const control = state.grounded ? 1 : 0.42;
    const accel = (state.moving ? MOVE.accel : MOVE.decel) * control * dt;
    const desiredX = wish.x * target;
    const desiredZ = wish.z * target;
    state.vel.x += (desiredX - state.vel.x) * Math.min(1, accel);
    state.vel.z += (desiredZ - state.vel.z) * Math.min(1, accel);

    // Face the direction of travel, smoothly.
    if (state.moving) {
      const wanted = Math.atan2(wish.x, wish.z);
      let delta = wanted - state.yaw;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      state.yaw += delta * Math.min(1, MOVE.turnRate * dt);
    }

    // Jump and glide.
    if (intent.jump && state.grounded) {
      state.vel.y = MOVE.jumpSpeed;
      state.grounded = false;
      state.stamina = Math.max(0, state.stamina - SURVIVAL.jumpDrain);
      state.regenTimer = SURVIVAL.regenDelay;
      state.phase = 0.1;
    }
    state.gliding = false;
    if (!state.grounded && intent.glide && state.vel.y < 0 && state.stamina > 2) {
      state.gliding = true;
      state.vel.y = Math.max(state.vel.y, MOVE.glideFall);
      state.stamina = Math.max(0, state.stamina - SURVIVAL.glideDrain * dt);
      state.regenTimer = SURVIVAL.regenDelay;
    } else {
      state.vel.y += MOVE.gravity * dt;
    }

    // Move, slide against the world, and settle onto the ground.
    const before = { x: state.pos.x, z: state.pos.z };
    const moved = collision.move(state.pos.x, state.pos.z, state.vel.x * dt, state.vel.z * dt, MOVE.radius, state.pos.y);
    state.pos.x = moved.x;
    state.pos.z = moved.z;
    if (moved.hitX) state.vel.x *= 0.28;
    if (moved.hitZ) state.vel.z *= 0.28;

    state.pos.y += state.vel.y * dt;
    const floor = groundHeightAt(state.pos.x, state.pos.z);
    if (state.pos.y <= floor + 0.001) {
      if (!state.grounded && state.vel.y < -6) {
        // A hard landing costs a little health and a bigger flinch.
        if (state.vel.y < -11) hurt(Math.min(18, (-state.vel.y - 11) * 2.2), 'fall');
        state.flinch = Math.max(state.flinch, 0.5);
      }
      state.pos.y = floor;
      state.vel.y = 0;
      state.grounded = true;
      // Remember solid, safe ground to respawn on.
      if (state.detected < 0.5) state.lastSafePos.copy(state.pos);
    } else {
      state.grounded = false;
    }

    // Keep the bird inside the valley.
    state.pos.x = Math.max(-70, Math.min(70, state.pos.x));
    state.pos.z = Math.max(-168, Math.min(78, state.pos.z));

    // Stamina and hunger.
    if (state.sprinting) {
      state.stamina = Math.max(0, state.stamina - SURVIVAL.sprintDrain * dt);
      state.regenTimer = SURVIVAL.regenDelay;
    } else if (state.regenTimer <= 0) {
      state.stamina = Math.min(SURVIVAL.maxStamina, state.stamina + SURVIVAL.staminaRegen * dt);
    }
    if (state.hunger > 0) {
      state.hunger = Math.max(0, state.hunger - SURVIVAL.hungerDrain * dt);
    } else if (state.hurtCooldown <= 0) {
      state.health = Math.max(0, state.health - SURVIVAL.starveDamage * dt);
      if (state.health <= 0) { state.alive = false; state.caught = true; }
    }
    if (state.health < SURVIVAL.maxHealth && state.hunger > 35 && state.regenTimer <= 0) {
      state.health = Math.min(SURVIVAL.maxHealth, state.health + SURVIVAL.healthRegen * dt);
    }

    // Noise: what the world hears. Hiding muffles it.
    let noiseTarget = 0;
    if (state.moving) {
      noiseTarget = state.crouching ? STEALTH.noiseSneak : (state.sprinting ? STEALTH.noiseSprint : (intent.run ? STEALTH.noiseRun : STEALTH.noiseWalk));
    }
    if (state.hidden) noiseTarget *= 0.35;
    state.noise += (noiseTarget - state.noise) * Math.min(1, STEALTH.noiseDecay * dt);

    // Distance travelled scores.
    state.distanceTravelled += Math.hypot(state.pos.x - before.x, state.pos.z - before.z);

    // Drive the model.
    model.position.copy(state.pos);
    model.rotation.y = state.yaw;
  }

  /** Animate the rig. Separate from update so a paused frame still poses the bird. */
  function animate(dt, time) {
    const rig = model.userData;
    const speed01 = Math.min(1, Math.hypot(state.vel.x, state.vel.z) / MOVE.sprint);
    rig.phase += dt * (2.2 + speed01 * 9.5) * (state.moving ? 1 : 0.45);
    const swing = Math.sin(rig.phase) * (0.28 + speed01 * 0.62) * (state.moving ? 1 : 0.12);

    // Legs alternate; the shank counter-rotates so the foot stays flat-ish.
    rig.legLeft.rotation.x = swing;
    rig.legRight.rotation.x = -swing;
    rig.legLeft.userData.shank.rotation.x = -swing * 0.7;
    rig.legRight.userData.shank.rotation.x = swing * 0.7;

    // Body bob and roll.
    const bob = Math.abs(Math.sin(rig.phase)) * 0.045 * (state.moving ? 1 : 0.3);
    rig.body.position.y = bob - state.flinch * 0.06;
    rig.body.rotation.z = Math.sin(rig.phase) * 0.05 * (state.moving ? 1 : 0.2);
    // Sneaking flattens the bird; running pitches it forward.
    const crouchT = state.crouching ? 1 : 0;
    rig.crouch += (crouchT - rig.crouch) * Math.min(1, dt * 9);
    model.scale.set(1, 1 - rig.crouch * 0.26, 1 + rig.crouch * 0.05);
    rig.body.rotation.x = -rig.crouch * 0.2 + speed01 * 0.13 + state.flinch * 0.16;

    // Neck: cranes up when idle and alert, pulled back when sprinting or hurt.
    const neckWant = state.crouching ? 0.72 : (state.sprinting ? 0.86 : 1);
    rig.neck.scale.y += (neckWant - rig.neck.scale.y) * Math.min(1, dt * 7);
    rig.neck.rotation.x = -0.12 + Math.sin(time * 1.3) * 0.05 - speed01 * 0.22 + state.flinch * 0.3;
    // Head cocks and scans when standing still.
    if (!state.moving) {
      rig.head.rotation.y = Math.sin(time * 1.05) * 0.34;
      rig.head.rotation.x = Math.sin(time * 1.7) * 0.08;
    } else {
      rig.head.rotation.y += (0 - rig.head.rotation.y) * Math.min(1, dt * 6);
      rig.head.rotation.x += (0 - rig.head.rotation.x) * Math.min(1, dt * 6);
    }

    // Wings: tucked normally, flared for a glide, a brief flap on a hurt.
    const flap = state.gliding ? Math.sin(time * 13) * 0.24 + 0.7 : (state.flinch * 0.9);
    for (const wing of [rig.wingLeft, rig.wingRight]) {
      wing.rotation.z += ((wing === rig.wingLeft ? 1 : -1) * (0.22 + flap) - wing.rotation.z) * Math.min(1, dt * 10);
      wing.rotation.x = speed01 * 0.16 + (state.gliding ? 0.3 : 0);
    }

    // Tail: fanned when alarmed or in the air, tucked when sneaking.
    const fan = state.detected > 0.5 || state.gliding ? 1 : (state.crouching ? 0.35 : 0.55);
    rig.tail.rotation.x += (-0.2 - (1 - fan) * 0.35 - rig.tail.rotation.x) * Math.min(1, dt * 6);
    rig.tail.scale.setScalar(0.9 + fan * 0.22 + Math.sin(time * 3.1) * 0.02);
  }

  function respawn(x, z) {
    state.pos.set(x, groundHeightAt(x, z), z);
    state.vel.set(0, 0, 0);
    state.health = Math.max(38, state.health);
    state.stamina = SURVIVAL.maxStamina;
    state.alive = true;
    state.caught = false;
    state.detected = 0;
    state.hidden = false;
    state.hideSpot = null;
    state.hurtCooldown = 1.4;
    state.flinch = 0;
  }

  return {
    model,
    state,
    update,
    animate,
    hurt,
    damageOverTime,
    heal,
    eat,
    respawn,
    /** The bird's eye height, for sight tests. */
    eyeY() { return state.pos.y + (state.crouching ? 0.55 : 0.92); },
  };
}
