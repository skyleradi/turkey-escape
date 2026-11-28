// The atlas: a top-down drawing of the valley, built from the live world.
//
// The build shipped a minimap that was a compass rose and a dot. It told you which way you faced and
// nothing about what was in front of you, so the arena — the thing the whole run is played in — was
// invisible. A player could not see that the farmyard is a walled box with one gate on its north
// side, that the river is a single crossing wide, or that the ruins are a maze of wall stubs with
// one gap through them. Those are the level. Not drawing them is why the run read as "absurd".
//
// The first cut of this file drew every solid as a filled rectangle scaled straight from its world
// size. That was wrong in a way only a screenshot showed: a fence stave is 0.18 m across, which at
// 2.2 px/m is 0.40 px, so all 138 farmyard fence segments came out as sub-pixel dots and the walled
// yard read as a dotted line. The map had the geometry and still did not show an arena. So this
// version draws by *category* rather than by raw size: structure gets a minimum stroke wide enough
// to read, props keep their true size, and hazards and patrols get their own layers.
//
// What it draws, innermost first:
//   zone bands, the river, structure (fences, pens, walls, buildings), props (hay, crates, troughs),
//   hazards (traps, the oven, the carving station, the tunnel plug), pickups, enemy patrols with
//   sight radii, the six gates, the route trail, and the player.
//
// Scale: 2.2 px per metre over 140 x 255 m, which is 328 x 581 px — a doorway is legible, and the
// whole valley fits a panel.

const PX_PER_M = 2.2;
const PAD = 12;

/** The world bounds the atlas covers, in metres. Matches the nav grid the QA harness uses. */
export const ATLAS_BOUNDS = Object.freeze({ x0: -70, x1: 70, z0: -175, z1: 80 });

/** The river band, in world metres. The water runs across the valley between the wood and the ruins. */
const RIVER = Object.freeze({ z0: -52, z1: -16 });

/**
 * Structure: anything that encloses the player. These are drawn at a minimum stroke of 2.4 px so a
 * 0.18 m fence stave still reads as a wall at map scale. Without this the arenas vanish.
 */
const STRUCTURE = new Set(['fence', 'pen', 'wall', 'ruin', 'tunnel-plug', 'log', 'maze']);

/** Buildings: drawn as filled footprints at true size, because their bulk is the point. */
const BUILDING = new Set(['barn', 'house', 'shed', 'coop', 'mill', 'tower', 'prep-table']);

/** Hazards: red. These are the things that hurt you, and they must be findable at a glance. */
const HAZARD = new Set(['oven', 'carving-station']);

/** Props: real size, muted colour. Cover and clutter, not walls. */
const PROP = new Set(['hay', 'crate', 'barrel', 'trough', 'tractor', 'truck', 'rock', 'tree', 'wall']);

/** Structure colour by tag. Pale stone for fences, warmer for ruins, dark for logs. */
const STRUCTURE_COLOR = {
  fence: '#a89f8c',
  pen: '#b8bec2',
  wall: '#a89f8c',
  ruin: '#9a9284',
  'tunnel-plug': '#8a6f4e',
  log: '#6a5330',
  maze: '#c0b8a4',
};

/** Building fill by tag. */
const BUILDING_COLOR = {
  barn: '#9c4436',
  house: '#8a7f6c',
  shed: '#7a6a4a',
  coop: '#8a7550',
  mill: '#6f6757',
  tower: '#5a4a3a',
  'prep-table': '#7a6a52',
};

/** Prop fill by tag. Hay is straw-yellow, crates wood, rock grey, trees dark green. */
const PROP_COLOR = {
  hay: '#b9a04e',
  crate: '#7d6440',
  barrel: '#6a5535',
  trough: '#6a6a60',
  tractor: '#4d6b4a',
  truck: '#46583c',
  rock: '#5c5952',
  tree: '#2f3d28',
  wall: '#8d8577',
};

/** Pickup dot colour by item id, so a key is distinguishable from a stone at 1.6 px. */
const PICKUP_COLOR = {
  wood: '#8a6238',
  stone: '#8d949a',
  rope: '#b39a6b',
  cloth: '#a08a6a',
  metal: '#aab2b8',
  feather: '#8a6a52',
  herb: '#6f9a48',
  corn: '#d9a833',
  bone: '#d8d2c0',
  key: '#e8b04b',
  truckKey: '#f0c040',
};

/** Enemy colour by kind: the farmer is amber, the dog rust, hunters a colder violet. */
const ENEMY_COLOR = {
  farmer: '#e08a3c',
  dog: '#c05a3a',
  hunter: '#9a6ad0',
};

const GATE_SHUT = 'rgba(232,176,75,.95)';
const GATE_OPEN = 'rgba(125,154,90,.85)';
const TRAIL_COLOR = 'rgba(232,176,75,.22)';

/**
 * World metres to atlas pixels. The z axis is flipped because the world's north is -z while a canvas
 * grows downward, and a map with north at the bottom is unreadable.
 */
function project(x, z) {
  return {
    px: PAD + (x - ATLAS_BOUNDS.x0) * PX_PER_M,
    py: PAD + (z - ATLAS_BOUNDS.z0) * PX_PER_M,
  };
}

/** The atlas canvas size for the bounds above. */
export function atlasSize() {
  return {
    width: Math.ceil((ATLAS_BOUNDS.x1 - ATLAS_BOUNDS.x0) * PX_PER_M) + PAD * 2,
    height: Math.ceil((ATLAS_BOUNDS.z1 - ATLAS_BOUNDS.z0) * PX_PER_M) + PAD * 2,
  };
}

/** A zone band: a soft wash behind the geometry, labelled at its northern edge. */
function drawZone(ctx, zone) {
  const z0 = Math.min(zone.z[0], zone.z[1]);
  const z1 = Math.max(zone.z[0], zone.z[1]);
  const a = project(ATLAS_BOUNDS.x0, z0);
  const b = project(ATLAS_BOUNDS.x1, z1);
  ctx.fillStyle = zone.wash ?? 'rgba(255,255,255,.02)';
  ctx.fillRect(a.px - PAD, a.py, b.px - a.px + PAD * 2, b.py - a.py);
  ctx.strokeStyle = 'rgba(255,255,255,.06)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, a.py);
  ctx.lineTo(ctx.canvas.width, a.py);
  ctx.stroke();
  ctx.fillStyle = 'rgba(232,176,75,.38)';
  ctx.font = '600 9px ui-monospace, monospace';
  ctx.fillText(zone.name.toUpperCase(), PAD + 3, a.py + 12);
}

/**
 * The river. It is the one piece of terrain that is not a collision solid — the water is a band the
 * player cannot cross except at the bridge — so drawing only solids left the crossing looking like an
 * empty field with a gold bar in it.
 */
function drawRiver(ctx) {
  const a = project(ATLAS_BOUNDS.x0, RIVER.z0);
  const b = project(ATLAS_BOUNDS.x1, RIVER.z1);
  ctx.fillStyle = 'rgba(58,96,120,.26)';
  ctx.fillRect(a.px - PAD, a.py, b.px - a.px + PAD * 2, b.py - a.py);
  ctx.strokeStyle = 'rgba(120,170,200,.32)';
  ctx.lineWidth = 1;
  for (const y of [a.py, b.py]) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(ctx.canvas.width, y);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(150,195,225,.45)';
  ctx.font = '600 8px ui-monospace, monospace';
  ctx.fillText('THE RACE', PAD + 3, a.py + (b.py - a.py) / 2 + 3);
}

/**
 * Draw a circle solid. Trees and posts keep their true radius, but never below 1 px, so a 0.42 m pen
 * post does not disappear.
 */
function drawCircle(ctx, solid) {
  const { px, py } = project(solid.x, solid.z);
  const r = Math.max(1, solid.radius * PX_PER_M);
  if (HAZARD.has(solid.tag)) {
    ctx.fillStyle = 'rgba(194,65,12,.85)';
    ctx.beginPath();
    ctx.arc(px, py, r + 1.5, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  if (STRUCTURE.has(solid.tag)) {
    // A pen post: a pale disc with a dark centre, so the ring reads as posts and not a blob.
    ctx.fillStyle = STRUCTURE_COLOR[solid.tag] ?? '#a89f8c';
    ctx.beginPath();
    ctx.arc(px, py, Math.max(1.4, r), 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.fillStyle = PROP_COLOR[solid.tag] ?? '#5c5952';
  ctx.beginPath();
  ctx.arc(px, py, r, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Draw a box solid. Three regimes, and getting them mixed up is what made the first atlas useless:
 *
 *  - structure (fences, walls, ruins): a stroke of at least 2.4 px, because a fence stave is 0.18 m
 *    and at 2.2 px/m that is 0.40 px — sub-pixel. The stroke is what makes an enclosure read.
 *  - buildings: a filled footprint at true size, plus a 1 px outline so the edge stays crisp.
 *  - props: true size, filled.
 *
 * A yawed box is rotated, so a diagonal fence run does not read as an axis-aligned block.
 */
function drawBox(ctx, solid) {
  const { px, py } = project(solid.cx, solid.cz);
  const w = solid.halfX * 2 * PX_PER_M;
  const h = solid.halfZ * 2 * PX_PER_M;
  const tag = solid.tag;

  ctx.save();
  ctx.translate(px, py);
  if (solid.yaw) ctx.rotate(-solid.yaw);

  if (STRUCTURE.has(tag)) {
    // Draw as a stroked rect along the thin axis. The minimum thickness is what turns 138 sub-pixel
    // staves into a visible wall.
    const alongX = w >= h;
    const thick = Math.max(2.4, alongX ? h : w);
    ctx.fillStyle = STRUCTURE_COLOR[tag] ?? '#a89f8c';
    if (alongX) ctx.fillRect(-w / 2, -thick / 2, Math.max(2.4, w), thick);
    else ctx.fillRect(-thick / 2, -h / 2, thick, Math.max(2.4, h));
    ctx.restore();
    return;
  }

  if (HAZARD.has(tag)) {
    ctx.fillStyle = 'rgba(194,65,12,.9)';
    ctx.fillRect(-w / 2, -h / 2, Math.max(3, w), Math.max(3, h));
    ctx.strokeStyle = 'rgba(255,180,120,.85)';
    ctx.lineWidth = 1;
    ctx.strokeRect(-w / 2 - 1, -h / 2 - 1, Math.max(3, w) + 2, Math.max(3, h) + 2);
    ctx.restore();
    return;
  }

  if (BUILDING.has(tag)) {
    const ww = Math.max(3, w);
    const hh = Math.max(3, h);
    ctx.fillStyle = BUILDING_COLOR[tag] ?? '#7a6f5e';
    ctx.fillRect(-ww / 2, -hh / 2, ww, hh);
    ctx.strokeStyle = 'rgba(0,0,0,.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(-ww / 2 + 0.5, -hh / 2 + 0.5, ww - 1, hh - 1);
    ctx.restore();
    return;
  }

  // Props: true size, but never smaller than a pixel or two so a crate is not invisible.
  const ww = Math.max(1.6, w);
  const hh = Math.max(1.6, h);
  ctx.fillStyle = PROP_COLOR[tag] ?? '#6a6a60';
  ctx.fillRect(-ww / 2, -hh / 2, ww, hh);
  ctx.restore();
}

/**
 * Draw the pen as a closed ring with its gate as a gap. The 22 posts are already drawn as circles; the
 * ring is what makes them read as a cage rather than a scatter of dots.
 */
function drawCage(ctx, pen) {
  if (!pen) return;
  const { px, py } = project(pen.x, pen.z);
  const r = (pen.radius ?? 3.4) * PX_PER_M;
  ctx.strokeStyle = pen.gateOpen ? 'rgba(125,154,90,.55)' : 'rgba(184,190,194,.75)';
  ctx.setLineDash(pen.gateOpen ? [] : [3, 2]);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(px, py, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(184,190,194,.5)';
  ctx.font = '600 7px ui-monospace, monospace';
  ctx.fillText('CAGE', px - 9, py + 2.5);
}

/**
 * Draw a gate as a bar across its opening, gold when shut and green when open. The bar is drawn from
 * the handle's own half-width so a 5 m camp gate and a 3 m pen gate are visibly different.
 */
function drawGate(ctx, gate) {
  const open = Boolean(gate.open);
  const { px, py } = project(gate.x, gate.z);
  const half = (gate.halfWidth ?? 2.5) * PX_PER_M;
  ctx.strokeStyle = open ? GATE_OPEN : GATE_SHUT;
  ctx.lineWidth = open ? 2 : 3.2;
  ctx.beginPath();
  ctx.moveTo(px - half, py);
  ctx.lineTo(px + half, py);
  ctx.stroke();
  if (!open) {
    // End dots, so a bar that is 5 px long still reads as a door and not a scratch.
    ctx.fillStyle = GATE_SHUT;
    for (const dx of [-half, half]) {
      ctx.beginPath();
      ctx.arc(px + dx, py, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (gate.n) {
    ctx.fillStyle = open ? GATE_OPEN : GATE_SHUT;
    ctx.font = '700 7px ui-monospace, monospace';
    ctx.fillText(String(gate.n), px + half + 2, py + 2.5);
  }
}

/** A trap: an X in hazard orange, hollow once disarmed. */
function drawTrap(ctx, trap) {
  const { px, py } = project(trap.x, trap.z);
  const s = 2.6;
  ctx.strokeStyle = trap.disarmed ? 'rgba(125,154,90,.55)' : 'rgba(232,120,60,.85)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(px - s, py - s);
  ctx.lineTo(px + s, py + s);
  ctx.moveTo(px + s, py - s);
  ctx.lineTo(px - s, py + s);
  ctx.stroke();
}

/** A pickup: a small dot in the item's colour. Keys get a halo because they are the gates' keys. */
function drawPickup(ctx, pickup) {
  if (pickup.taken) return;
  const { px, py } = project(pickup.x, pickup.z);
  const colour = PICKUP_COLOR[pickup.id] ?? '#9a9a90';
  const unique = pickup.id === 'key' || pickup.id === 'truckKey';
  if (unique) {
    ctx.fillStyle = 'rgba(232,176,75,.22)';
    ctx.beginPath();
    ctx.arc(px, py, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(px, py, unique ? 2.2 : 1.5, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * An enemy: a dot in its kind's colour, its patrol route as a dashed polyline, and a translucent disc
 * for the distance at which it notices you. This is the layer that answers "who is chasing me and
 * where will he be" — without it the map shows an arena with nothing hunting in it.
 */
function drawEnemy(ctx, enemy) {
  const route = enemy.brain?.route ?? enemy.route ?? [];
  if (route.length > 1) {
    ctx.strokeStyle = `${ENEMY_COLOR[enemy.kind] ?? '#c05a3a'}55`;
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    route.forEach((p, i) => {
      const { px, py } = project(p.x, p.z);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const pos = enemy.state?.pos ?? enemy.pos ?? route[0];
  if (!pos) return;
  const { px, py } = project(pos.x, pos.z);

  // Sight radius: a faint disc. AI.farmer sees 24 m, the dog 17, hunters 30 — but reading it off the
  // spec is fragile, so fall back to a sensible 20 m and only draw when a number is known.
  const sight = enemy.spec?.sight ?? enemy.sight;
  if (typeof sight === 'number' && sight > 0) {
    ctx.fillStyle = `${ENEMY_COLOR[enemy.kind] ?? '#c05a3a'}12`;
    ctx.beginPath();
    ctx.arc(px, py, sight * PX_PER_M, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = ENEMY_COLOR[enemy.kind] ?? '#c05a3a';
  ctx.beginPath();
  ctx.arc(px, py, 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.5)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
}

/** The trail: the six gates in run order, joined by a faint gold line. This is the escape route. */
function drawTrail(ctx, gates) {
  const ordered = gates.filter((g) => g.n).sort((a, b) => a.n - b.n);
  if (ordered.length < 2) return;
  ctx.strokeStyle = TRAIL_COLOR;
  ctx.lineWidth = 1.4;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ordered.forEach((g, i) => {
    const { px, py } = project(g.x, g.z);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.stroke();
  ctx.setLineDash([]);
}

/**
 * Build the atlas renderer against the live world.
 *
 * `refs` carries the collision world, the handles (for gates), the zone list, the player, and the
 * live arrays for traps, pickups and enemies. Everything is read at draw time, so the map reflects
 * the run as it stands: a trap already disarmed shows hollow, a pickup already taken is gone, an
 * enemy is where it actually is.
 */
export function createAtlas(refs) {
  const { collision, handles, zones, player, traps, pickups, enemies } = refs;

  /** The gates, in run order, with the half-width their bar should be drawn at. */
  function gateList() {
    const out = [];
    const pen = handles.pen;
    if (pen) out.push({ id: 'pen', n: 1, x: pen.x, z: pen.z + (pen.radius ?? 3.4), open: pen.gateOpen, halfWidth: 2.2 });
    if (handles.gateYard) out.push({ id: 'yard', n: 2, x: handles.gateYard.x, z: handles.gateYard.z, open: handles.gateYard.open, halfWidth: 2.7 });
    if (handles.gateForest) out.push({ id: 'wood', n: 3, x: handles.gateForest.x, z: handles.gateForest.z, open: handles.gateForest.open, halfWidth: 2.4 });
    if (handles.bridge) out.push({ id: 'bridge', n: 4, x: handles.bridge.x, z: handles.bridge.z, open: handles.bridge.placed, halfWidth: 3.4 });
    if (handles.gateHighway) out.push({ id: 'camp', n: 5, x: handles.gateHighway.x, z: handles.gateHighway.z, open: handles.gateHighway.open, halfWidth: 2.5 });
    if (handles.truckHighway) out.push({ id: 'truck', n: 6, x: handles.truckHighway.x, z: handles.truckHighway.z, open: Boolean(player?.state?.escaped), halfWidth: 1.6 });
    return out;
  }

  /**
   * Draw the whole valley onto `canvas`. Returns the gate list it drew, so a caller can label them in
   * the DOM without recomputing anything.
   */
  function draw(canvas) {
    const ctx = canvas.getContext('2d');
    const size = atlasSize();
    if (canvas.width !== size.width) canvas.width = size.width;
    if (canvas.height !== size.height) canvas.height = size.height;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#0b0e0c';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (const zone of zones) drawZone(ctx, zone);
    drawRiver(ctx);

    // Solids in layer order: props and trees first (ground clutter), then structure and buildings so
    // a wall always wins over a hay bale it stands behind.
    for (const solid of collision.circles) if (!STRUCTURE.has(solid.tag)) drawCircle(ctx, solid);
    for (const solid of collision.boxes) if (!STRUCTURE.has(solid.tag) && !BUILDING.has(solid.tag) && !HAZARD.has(solid.tag)) drawBox(ctx, solid);
    for (const solid of collision.boxes) if (BUILDING.has(solid.tag)) drawBox(ctx, solid);
    for (const solid of collision.boxes) if (STRUCTURE.has(solid.tag)) drawBox(ctx, solid);
    for (const solid of collision.circles) if (STRUCTURE.has(solid.tag)) drawCircle(ctx, solid);
    for (const solid of collision.boxes) if (HAZARD.has(solid.tag)) drawBox(ctx, solid);

    // The cage ring, on top of its own posts.
    drawCage(ctx, handles.pen);

    // A thin outline around the farmyard, the wood and the camp so each arena reads as a room. The
    // fences are already drawn; this is the door frame, not the wall.
    ctx.strokeStyle = 'rgba(255,255,255,.05)';
    ctx.lineWidth = 1;
    for (const zone of zones) {
      const a = project(ATLAS_BOUNDS.x0, Math.min(zone.z[0], zone.z[1]));
      const b = project(ATLAS_BOUNDS.x1, Math.max(zone.z[0], zone.z[1]));
      ctx.strokeRect(a.px - PAD + 1, a.py + 1, b.px - a.px + PAD * 2 - 2, b.py - a.py - 2);
    }

    // Hazards and traps.
    for (const trap of traps ?? []) drawTrap(ctx, trap);

    // Pickups.
    for (const pickup of pickups ?? []) drawPickup(ctx, pickup);

    // Enemies and their patrols.
    for (const enemy of enemies ?? []) drawEnemy(ctx, enemy);

    // Gates, in run order, and the trail that joins them.
    const gates = gateList();
    drawTrail(ctx, gates);
    for (const gate of gates) drawGate(ctx, gate);

    // The player: a bright dot with a facing tick, so the map answers "which way am I looking".
    if (player) {
      const { px, py } = project(player.state.pos.x, player.state.pos.z);
      const yaw = player.state.yaw ?? 0;
      ctx.strokeStyle = 'rgba(255,255,255,.9)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px - Math.sin(yaw) * 10, py - Math.cos(yaw) * 10);
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(px, py, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(232,176,75,.9)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(px, py, 5.8, 0, Math.PI * 2);
      ctx.stroke();
    }

    // A north arrow, because the map is the one place the compass can be checked against geometry.
    const nx = canvas.width - 22;
    const ny = 24;
    ctx.fillStyle = 'rgba(232,176,75,.85)';
    ctx.beginPath();
    ctx.moveTo(nx, ny - 10);
    ctx.lineTo(nx - 5, ny + 3);
    ctx.lineTo(nx + 5, ny + 3);
    ctx.closePath();
    ctx.fill();
    ctx.font = '600 8px ui-monospace, monospace';
    ctx.fillText('N', nx - 2.5, ny + 15);

    return gates;
  }

  return { draw, gateList, size: atlasSize(), bounds: ATLAS_BOUNDS, scale: PX_PER_M };
}
