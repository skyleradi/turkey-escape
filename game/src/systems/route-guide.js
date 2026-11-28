// The route guide: the valley's spine, as data.
//
// A player who wakes up in a pen with no idea what the run wants has no way to read the level from
// the world alone — the gates are spread over 220 m and the dependencies between them (the pick
// opens the pen, the barn key opens the yard, the plank bundle crosses the river) are invisible
// until you are already stuck at the thing you cannot pass. That was the build's worst problem in
// playtest: the mechanics worked but the *order* was never stated anywhere.
//
// This module states it. It owns one ordered list of legs, each with the gate it ends at, the items
// that gate consumes, and the zone it happens in. The HUD reads it to draw a route strip, the map
// panel reads it to draw the spine, and the quest runner reads it to decide what to say next. One
// source of truth, so a gate that moves or a recipe that changes cannot leave the guide lying.

import { ITEMS } from '../config.js';
import { ZONES } from '../world/zones.js';

/**
 * The legs of the run, in the order a player actually walks them.
 *
 * `gate` names the handle in `handles` that opens at the end of the leg. `needs` lists the item ids
 * the gate requires; an empty list means the gate opens on proximity or on a flag. `at` is the world
 * position of the gate, which is what the map draws and what the "next objective" arrow points at.
 *
 * The list is deliberately not derived from the quest list: quests are what the game congratulates
 * you for, legs are what you have to physically walk through. They happen to line up today, and
 * keeping them separate means a side quest can be added without inventing a gate for it.
 */
export const LEGS = Object.freeze([
  {
    id: 'pen',
    zone: 'farm',
    title: 'Out of the pen',
    gate: 'pen',
    at: { x: 0, z: 55.4 },
    needs: ['pick'],
    alternatives: [['key']],
    hint: 'The latch is wired shut. Metal scrap and a stone make a pick.',
  },
  {
    id: 'yard',
    zone: 'farm',
    title: 'Across the farmyard',
    gate: 'gateYard',
    at: { x: 0, z: 30 },
    needs: ['key'],
    alternatives: [],
    hint: "The yard gate is chained. The barn key hangs on a nail in the shed by the pen.",
  },
  {
    id: 'wood',
    zone: 'forest',
    title: 'Through Ridgeback Wood',
    gate: 'gateForest',
    at: { x: 0, z: -16 },
    needs: ['pick'],
    alternatives: [['metal']],
    hint: 'The wood gate is bound with wire. A pick or a strip of metal will do it.',
  },
  {
    id: 'crossing',
    zone: 'river',
    title: 'The Cold Mill crossing',
    gate: 'bridge',
    at: { x: 30, z: -34 },
    needs: ['plank'],
    alternatives: [],
    hint: 'The race is too wide to swim. Three planks and a rope make a deck.',
  },
  {
    id: 'camp',
    zone: 'village',
    title: "Into the hunters' camp",
    gate: 'gateHighway',
    at: { x: 0, z: -96 },
    needs: ['pick'],
    alternatives: [],
    hint: 'The camp gate is barred from the far side. A pick reaches the bar.',
  },
  {
    id: 'road',
    zone: 'camp',
    title: 'The truck on Route 9',
    gate: 'truckHighway',
    at: { x: -4, z: -150 },
    needs: ['truckKey'],
    alternatives: [],
    hint: 'The keys are on the camp table, and the camp is awake.',
  },
]);

/** Zone metadata keyed by id, for the guide's headers. */
const ZONE_BY_ID = new Map(ZONES.map((z) => [z.id, z]));

/**
 * A short, human-readable requirement line for a leg: "Improvised pick", "Barn key", or "nothing
 * but nerve" when the gate opens on proximity. Item names come from the item table so the guide and
 * the inventory panel cannot disagree about what a thing is called.
 */
export function requirementLabel(leg) {
  if (!leg.needs || leg.needs.length === 0) return 'nothing but nerve';
  const names = leg.needs.map((id) => ITEMS[id]?.name ?? id);
  return names.join(' + ');
}

/**
 * The state of one leg against the live world.
 *
 * `done` is read from the handle the leg names, so the guide cannot claim a gate is open when it is
 * shut. `ready` means the player is carrying what the gate wants. `next` marks the first leg that
 * is neither done nor skipped — the one the HUD should be pointing at.
 */
export function legState(leg, refs) {
  const { handles, inventory, flags } = refs;
  const handle = handles[leg.gate];
  const done = handle ? Boolean(handle.open ?? handle.placed ?? handle.dug ?? handle.gateOpen) : false;
  const hasNeeds = (leg.needs ?? []).every((id) => inventory.has(id));
  const hasAlternative = (leg.alternatives ?? []).some((group) => group.every((id) => inventory.has(id)));
  return {
    id: leg.id,
    title: leg.title,
    zone: leg.zone,
    zoneName: ZONE_BY_ID.get(leg.zone)?.name ?? leg.zone,
    at: leg.at,
    done,
    ready: done || hasNeeds || hasAlternative,
    needs: leg.needs ?? [],
    requirement: requirementLabel(leg),
    hint: leg.hint,
  };
}

/**
 * The whole guide, resolved against the live world.
 *
 * Returns every leg in order plus the index of the one to aim at. `nextIndex` is -1 when the run is
 * finished, which is the signal the HUD uses to stop drawing an arrow at all.
 */
export function createRouteGuide(refs) {
  function states() {
    return LEGS.map((leg) => legState(leg, refs));
  }

  function nextIndex(list) {
    for (let i = 0; i < list.length; i += 1) if (!list[i].done) return i;
    return -1;
  }

  /** The leg the player should be walking toward right now, or null when every gate is open. */
  function current() {
    const list = states();
    const i = nextIndex(list);
    return i === -1 ? null : list[i];
  }

  /** How far along the run is, as a fraction: gates opened over gates total. */
  function progress() {
    const list = states();
    const done = list.filter((l) => l.done).length;
    return { done, total: list.length, fraction: list.length ? done / list.length : 0 };
  }

  /**
   * The distance from a world position to the next gate, and the bearing to it. The HUD uses this
   * for the "next: 84 m north" line, which is the single most useful thing a lost player can be
   * told: not what to do, but which way it is.
   */
  function bearingFrom(pos) {
    const leg = current();
    if (!leg) return null;
    const dx = leg.at.x - pos.x;
    const dz = leg.at.z - pos.z;
    const distance = Math.hypot(dx, dz);
    // The world's forward is -z, so north is -z and south is +z. `atan2(dx, dz)` therefore reads 0
    // when the target is due south and PI when it is due north, which is why the table starts at
    // south and runs south -> east -> north -> west. The first cut had the sign inverted and told a
    // player standing at z=40 that the pen gate at z=55.4 was north of them.
    const angle = Math.atan2(dx, dz);
    const compass = ['south', 'south-east', 'east', 'north-east', 'north', 'north-west', 'west', 'south-west'];
    const idx = ((Math.round(angle / (Math.PI / 4)) % 8) + 8) % 8;
    return { distance, direction: compass[idx], leg };
  }

  /**
   * A one-line instruction for the HUD: what to do next, and how far. Kept short because it sits in
   * the corner of a 1280x720 frame and anything longer is unreadable at a glance mid-chase.
   */
  function instruction(pos) {
    const b = bearingFrom(pos);
    if (!b) return 'The road is clear. Go.';
    const m = Math.round(b.distance);
    if (!b.leg.ready) return `${b.leg.title}: ${b.leg.requirement} — ${m} m ${b.direction}`;
    return `${b.leg.title} — ${m} m ${b.direction}`;
  }

  return { legs: LEGS, states, current, progress, bearingFrom, instruction, nextIndex };
}
