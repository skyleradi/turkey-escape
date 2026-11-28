// The kitchen's two threats, as a system.
//
// The oven is a volume: the bird is pushed toward the mouth by the cook, and if it ends up inside the
// cavity it is done. The carving knife is a projectile: the cook winds up, throws, and the knife
// travels with a hit test swept between the previous and current position so a fast throw cannot
// tunnel through a small bird.
//
// Both are owned here rather than in the enemy brains, because they are hazards of the place, not
// behaviours of a character. The cook decides when to throw; this decides whether the throw lands.
import * as THREE from '../../vendor/three.module.min.js';
import { createThrownKnife } from '../world/kitchen.js';

/** How close to the oven mouth counts as "being shoved in", in metres. */
const OVEN_REACH = 1.5;
/** Seconds between throws, and how long the cook telegraphs before releasing. */
const THROW_COOLDOWN = 2.6;
const THROW_WINDUP = 0.55;

export function createKitchenHazards(scene, handles, options = {}) {
  // The oven and the carving station can appear more than once: the highway has the last kitchen and
  // the ruin maze has one of its own, so a wrong turn in the labyrinth can end at a lit oven. The
  // first pair stays `oven`/`station` for the callers that only know about one.
  const oven = handles.oven;
  const station = handles.carvingStation;
  const extraStations = [handles.carvingStationMaze].filter((s) => s && s !== station);
  const stations = [station, ...extraStations].filter(Boolean);
  const extraOvens = [handles.ovenMaze, handles.ovenHighway].filter((o) => o && o !== oven);
  const ovens = [oven, ...extraOvens].filter(Boolean);

  const knives = [];
  const MAX_KNIVES = 3;
  for (let i = 0; i < MAX_KNIVES; i += 1) knives.push(createThrownKnife(scene));

  const state = {
    /** How hot the oven is running, 0..1. Drives the ember flicker and the damage rate. */
    heat: 0,
    /** Seconds until the cook can throw again. */
    cooldown: 0,
    /** Seconds left in the current wind-up, or 0. */
    windup: 0,
    /** True on the frame a knife is released, so the caller can play a sound. */
    justThrew: false,
    /** Knives thrown since the run started, for the score screen. */
    thrown: 0,
    /** True when the bird is inside the oven mouth. */
    inOven: false,
    /** How deep in the oven the bird is, 0..1. */
    ovenDepth: 0,
  };

  const prevPlayerPos = new THREE.Vector3();
  let hasPrev = false;

  /** Reset for a new run. */
  function reset() {
    state.heat = 0;
    state.cooldown = 0;
    state.windup = 0;
    state.justThrew = false;
    state.thrown = 0;
    state.inOven = false;
    state.ovenDepth = 0;
    for (const k of knives) k.reset();
    hasPrev = false;
  }

  /** Find a free knife slot, or reuse the oldest. */
  function freeKnife() {
    for (const k of knives) if (!k.state.active) return k;
    return knives[0];
  }

  /**
   * Advance the hazards. `ctx` carries {player, dt, time, groundAt, onOvenDamage, onKnifeHit}.
   *
   * Returns nothing; the caller reads `state` for the HUD.
   */
  function update(dt, ctx) {
    const { player, time, groundAt, onOvenDamage, onKnifeHit } = ctx;
    const p = player.state;
    state.justThrew = false;

    // ---- The oven
    //
    // The mouth is a rectangle in the oven's local space, but the oven body is solid: a bird cannot
    // walk into a stove, and a kill volume sealed inside a collision box is a hazard nobody can ever
    // trigger. So the test is one of reach, not of entry. The bird burns when it is pressed against
    // the open mouth — which is exactly the situation the cook creates by cornering it there — and
    // the damage scales with how deep into the recess it is leaning.
    //
    // It is not instant death: heat damages fast, which leaves a moment to scramble clear. That
    // moment is the whole point. A one-frame kill is unfair; a two-second burn is a rescue.
    // Every oven in the world is checked, not just the highway one. The maze kitchen is a real oven
    // with a real mouth: if it only animated and never burned, the dead end it sits in would be a
    // decoration with a fire painted on it.
    let deepest = 0;
    let nearestHeat = 0;
    let nearestOven = oven;
    for (const stove of ovens) {
      const mouth = stove.mouth();
      const dx = p.pos.x - mouth.x;
      const dz = p.pos.z - mouth.z;
      const reach = Math.hypot(dx, dz);

      // Which side of the oven is the bird on? The mouth faces +Z in the oven's local frame, so a
      // bird behind the stove is not in front of the fire.
      const facing = new THREE.Vector3(Math.sin(stove.yaw), 0, Math.cos(stove.yaw));
      const towardBird = new THREE.Vector3(dx, 0, dz);
      const inFront = towardBird.lengthSq() > 1e-6
        ? towardBird.normalize().dot(facing) > 0.25
        : true;

      // How far up the bird's body is inside the mouth's vertical band. The mouth sits at 0.53 m and
      // the bird's chest is at 0.4 m above its feet, so a bird standing on the ground is level with
      // the fire.
      const chestY = p.pos.y + 0.4;
      const dy = Math.abs(chestY - mouth.y);
      const vertical = dy < stove.mouthH * 0.5 + 0.45;

      // Depth: 1 pressed right into the recess, 0 at the edge of reach.
      const depth = inFront && vertical ? Math.max(0, 1 - reach / OVEN_REACH) : 0;

      const distToOven = Math.hypot(p.pos.x - stove.x, p.pos.z - stove.z);
      const wantHeat = Math.max(0, 1 - distToOven / 14);
      stove.update(time, 0.55 + wantHeat * 0.75);
      // The door swings open when the bird is close, which is the visual tell that it is live.
      stove.setDoor(distToOven < 9);

      if (wantHeat > nearestHeat) { nearestHeat = wantHeat; nearestOven = stove; }
      if (depth > deepest) deepest = depth;
      if (depth > 0.12 && p.alive) {
        // At the edge it is a warning; pressed into the recess it is fatal fast.
        const rate = 26 + depth * 118;
        onOvenDamage(rate * dt, depth);
      }
    }
    state.ovenDepth = deepest;
    state.inOven = deepest > 0.12;
    state.heat += (nearestHeat - state.heat) * Math.min(1, dt * 2.2);
    if (nearestOven && nearestOven !== oven) {
      // Keep the single-oven callers (audio, the HUD's heat readout) pointed at whichever stove is
      // actually hot, so the fire sound does not play from a cold kitchen across the valley.
      state.activeOven = nearestOven;
    }

    // ---- The knives
    //
    // The cook throws when the bird is in the kitchen yard and in line of sight. The wind-up is a
    // real delay: a knife with no telegraph is a coin flip, and the brief asks for a game that is
    // fair to a narrow escape.
    // Every carving station throws, not just the highway one. The maze station is the cook who works
    // the labyrinth: without it the dead end it stands in is a red box with a knife painted on it.
    state.cooldown = Math.max(0, state.cooldown - dt);
    let inRangeOf = null;
    let nearestStation = null;
    let nearestDist = Infinity;
    // The comment above has always claimed the cook throws "in line of sight", but the test was pure
    // distance, so a cook with a 3.4 m maze wall between it and the bird threw straight through the
    // wall. That is not a scary hazard, it is an unfair one: the player cannot read it and cannot
    // dodge it. `blocked` is the same solid test the movement code uses, so the knife and the bird
    // agree about what a wall is.
    const canSee = options.blockedAt ?? null;
    for (const post of stations) {
      const dx = p.pos.x - post.x;
      const dz = p.pos.z - post.z;
      const dist = Math.hypot(dx, dz);
      if (dist < nearestDist) { nearestDist = dist; nearestStation = post; }
      let sees = true;
      if (canSee && dist <= 22) {
        // Sample the straight line between the cook's hand and the bird at 0.5 m steps.
        const steps = Math.max(2, Math.ceil(dist / 0.5));
        for (let s = 1; s < steps; s += 1) {
          const f = s / steps;
          if (canSee(post.x + dx * f, post.z + dz * f, post.baseY + 1.2)) { sees = false; break; }
        }
      }
      const inRange = dist < 22 && dist > 2.2 && p.alive && !p.hidden && sees;
      if (inRange && !inRangeOf) inRangeOf = post;
    }

    if (state.windup > 0) {
      state.windup -= dt;
      if (state.windup <= 0) {
        // Release: aim at where the bird is now, with a small lead so a straight line is punished.
        const from = state.windupFrom ?? station;
        // Aim at the bird's body, not its feet: `p.pos.y` is the base of the capsule, so a throw
        // solved to that height ploughs into the ground in front of it and never reaches the chest.
        const target = new THREE.Vector3(
          p.pos.x + p.vel.x * 0.18,
          p.pos.y + 0.55,
          p.pos.z + p.vel.z * 0.18,
        );
        const origin = new THREE.Vector3(from.x, from.baseY + 1.5, from.z);
        const knife = freeKnife();
        knife.throwFrom(origin, target, 15.5 + Math.random() * 4);
        state.thrown += 1;
        state.justThrew = true;
        state.cooldown = THROW_COOLDOWN;
        state.windupFrom = null;
      }
    } else if (inRangeOf && state.cooldown <= 0) {
      state.windup = THROW_WINDUP;
      // Remember which cook started the throw, so the knife leaves the right station.
      state.windupFrom = inRangeOf;
    }
    if (nearestStation && nearestStation !== station) state.activeStation = nearestStation;

    // ---- Knives in flight, with a swept hit test
    for (const knife of knives) {
      if (!knife.state.active) continue;
      const before = knife.state.pos.clone();
      const result = knife.update(dt, groundAt);
      if (result === 'flying' && p.alive && !p.hidden) {
        // Sweep the segment the knife travelled this step against the bird's capsule. A point test
        // would let a 20 m/s knife skip straight through a 0.46 m radius bird at 60 Hz.
        const hit = segmentHitsCapsule(before, knife.state.pos, p.pos, 0.52, 0.9);
        if (hit) {
          onKnifeHit(30, knife);
          knife.state.active = false;
          knife.model.visible = false;
        }
      }
    }

    prevPlayerPos.copy(p.pos);
    hasPrev = true;
  }

  /**
   * Does the segment a→b pass within `radius` of the vertical capsule at `centre` of the given
   * height? Solved in the XZ plane for the radius, then checked for the Y overlap: a knife that
   * passes over the bird's back is a miss, and that has to be true.
   */
  function segmentHitsCapsule(a, b, centre, radius, height) {
    const ax = a.x; const az = a.z;
    const bx = b.x; const bz = b.z;
    const dx = bx - ax; const dz = bz - az;
    const fx = ax - centre.x; const fz = az - centre.z;
    const a2 = dx * dx + dz * dz;
    if (a2 < 1e-8) {
      return Math.hypot(fx, fz) <= radius && overlapsY(a.y, b.y, centre.y, height);
    }
    let t = -(fx * dx + fz * dz) / a2;
    t = Math.max(0, Math.min(1, t));
    const cx = ax + dx * t;
    const cz = az + dz * t;
    const distSq = (cx - centre.x) ** 2 + (cz - centre.z) ** 2;
    if (distSq > radius * radius) return false;
    const yAt = a.y + (b.y - a.y) * t;
    return overlapsY(yAt, yAt, centre.y, height);
  }

  function overlapsY(y0, y1, baseY, height) {
    const lo = Math.min(y0, y1);
    const hi = Math.max(y0, y1);
    return hi >= baseY - 0.1 && lo <= baseY + height;
  }

  /** The nearest active knife, for the HUD's warning arrow. */
  function nearestKnife(pos) {
    let best = null;
    let bestD = Infinity;
    for (const k of knives) {
      if (!k.state.active || k.state.stuck) continue;
      const d = k.state.pos.distanceToSquared(pos);
      if (d < bestD) { bestD = d; best = k; }
    }
    return best;
  }

  return {
    state,
    update,
    reset,
    nearestKnife,
    knives,
    get oven() { return oven; },
    get station() { return station; },
  };
}
