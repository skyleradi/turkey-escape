// Zone definitions: one continuous valley the turkey escapes through, from the pen at its
// south end to the highway at its north end. The player crosses six zones in order, so the map
// is a spine rather than a square of scattered props: every zone has a gate that asks for
// something the previous zone supplies.
//
// Coordinates are metres on the XZ plane, Y is up. The valley runs along -Z (north is -Z).

export const ZONE = Object.freeze({
  FARM: 'farm',
  FOREST: 'forest',
  RIVER: 'river',
  VILLAGE: 'village',
  CAMP: 'camp',
  HIGHWAY: 'highway',
});

/** The spine: each zone holds the Z band the player crosses it in. */
export const ZONES = Object.freeze([
  {
    id: ZONE.FARM,
    name: 'Hollow Creek Farm',
    z: [26, 74],
    ground: 0x6f7f3f,
    grass: 0x7d8f45,
    fog: 0x9fb4c4,
    hint: 'Get out of the pen. Find something that opens a lock.',
  },
  {
    id: ZONE.FOREST,
    name: 'Ridgeback Wood',
    z: [-16, 26],
    ground: 0x3f5230,
    grass: 0x4a6136,
    fog: 0x7d97a6,
    hint: 'The dog patrols the treeline. Collect what the wood gives.',
  },
  {
    id: ZONE.RIVER,
    name: 'Cold Mill Crossing',
    z: [-52, -16],
    ground: 0x5c6340,
    grass: 0x68784a,
    fog: 0x9db6c2,
    hint: 'The water is too deep to wade. Find a way across.',
  },
  {
    id: ZONE.VILLAGE,
    name: 'Ashby Ruins',
    z: [-92, -52],
    ground: 0x5e5b4a,
    grass: 0x6c7350,
    fog: 0xa8a294,
    hint: 'Nobody lives here now. Something was left behind.',
  },
  {
    id: ZONE.CAMP,
    name: "Hunters' Rest",
    z: [-128, -92],
    ground: 0x4c4a35,
    grass: 0x5a6440,
    fog: 0x8e9284,
    hint: 'Three of them, and they are awake. The watchtower sees the road.',
  },
  {
    id: ZONE.HIGHWAY,
    name: 'Route 9',
    z: [-166, -128],
    ground: 0x4a4a44,
    grass: 0x5c6446,
    fog: 0x9aa6ae,
    hint: 'The road is freedom. Cross the last fence.',
  },
]);

/** Which zone a world Z sits in (the band it names, and otherwise the nearest). */
export function zoneAt(z) {
  for (const zone of ZONES) {
    if (z >= zone.z[0] && z <= zone.z[1]) return zone;
  }
  return z > 0 ? ZONES[0] : ZONES[ZONES.length - 1];
}

/** The valley's half-width at a given Z: it narrows through the wood and widens at the river. */
export function halfWidthAt(z) {
  const base = 62;
  const wobble = Math.sin(z * 0.035) * 9 + Math.sin(z * 0.011 + 1.7) * 6;
  return base + wobble;
}

/**
 * The walkable ground height. Flat where the farm is, gently rolling elsewhere. The mill race is a
 * channel, and the crossing is a bridge the player lays: `bridgeDeck` raises the floor across it
 * once the deck is down, which is how a walkable surface is added without a second physics body.
 */
let bridgeDeck = false;
export function setBridgeDeck(on) { bridgeDeck = on; }

/** The walkable ground height. Flat where the farm is, gently rolling elsewhere. */
export function groundHeightAt(x, z) {
  if (z > 30) {
    // The farmyard is levelled: a working yard, not a hillside.
    return Math.sin(x * 0.06) * 0.12;
  }
  let h = Math.sin(z * 0.045) * 1.15 + Math.cos(x * 0.05 + z * 0.02) * 0.85;
  h += Math.sin(x * 0.017 + 2.1) * 0.6 + Math.cos(z * 0.09) * 0.28;
  // The river cuts a channel: a smooth trough centred on z = -34.
  const d = Math.abs(z + 34);
  if (d < 13) h -= (1 - d / 13) * 2.4;
  // Once the deck is laid, the crossing is solid ground at bank height.
  if (bridgeDeck && Math.abs(x - 30) < 2.4 && d < 14) h = Math.max(h, -0.2);
  // The village sits on a low rise.
  const v = Math.max(0, 1 - Math.abs(z + 72) / 22);
  h += v * 1.3;
  return h;
}
