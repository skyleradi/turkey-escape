// The atlas: a top-down drawing of the valley, built from the collision world itself.
//
// The build shipped a minimap that was a compass rose and a dot. It told you which way you faced and
// nothing about what was in front of you, so the arena — the thing the whole run is played in — was
// invisible. A player could not see that the farmyard is a walled box with one gate on its north
// side, that the river is a single crossing wide, or that the ruins are a maze of wall stubs with
// one gap through them. Those are the level. Not drawing them is why the run read as "absurd".
//
// This module draws them. It takes the live collision world — the same circles and boxes the player
// physically collides with — and renders it to a canvas in world coordinates, so the map cannot
// disagree with the geometry: if a wall is on the map, it stops you; if a gap is on the map, you can
// walk through it. Gates are drawn from their handles, so an open gate shows open.
//
// Scale: 2.2 px per metre. The valley is 140 m wide and 255 m tall, which is 308 x 561 px — big
// enough to read a doorway, small enough to fit a panel.

const PX_PER_M = 2.2;
const PAD = 10;

/** The world bounds the atlas covers, in metres. Matches the nav grid the QA harness uses. */
export const ATLAS_BOUNDS = Object.freeze({ x0: -70, x1: 70, z0: -175, z1: 80 });

/** Colour per solid tag. Structure reads as structure: walls are pale, foliage is dark, hazards red. */
const TAG_COLOR = {
  fence: '#8d8577',
  'yard-gate': '#e8b04b',
  'wood-gate': '#e8b04b',
  'camp-gate': '#e8b04b',
  'pen-gate': '#e8b04b',
  pen: '#9aa0a4',
  barn: '#a34a3a',
  house: '#8a8272',
  shed: '#7a6a4a',
  coop: '#8a7550',
  tree: '#2f3d28',
  rock: '#5a5750',
  hay: '#b09a4a',
  barrel: '#6a5a3a',
  crate: '#7a6440',
  trough: '#6a6a60',
  tractor: '#4a6a4a',
  truck: '#4a5a3a',
  mill: '#6a6252',
  ruin: '#6f6a5e',
  'tunnel-plug': '#5b4a33',
  oven: '#c2410c',
  'carving-station': '#b91c1c',
  'prep-table': '#8a7a5a',
  tower: '#5a4a3a',
  log: '#5a4a30',
  prop: '#6a6a60',
  wall: '#8d8577',
};

const DEFAULT_COLOR = '#6a6a60';

/** The river band, in world metres. The water runs across the valley between the wood and the ruins. */
const RIVER = Object.freeze({ z0: -52, z1: -16 });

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

/**
 * Draw one solid. Circles are trees and posts, boxes are walls and crates; a yawed box is drawn
 * rotated so a diagonal fence does not read as a block.
 */
function drawSolid(ctx, solid, kind) {
  const color = TAG_COLOR[solid.tag] ?? DEFAULT_COLOR;
  ctx.fillStyle = color;
  if (kind === 'circle') {
    const { px, py } = project(solid.x, solid.z);
    ctx.beginPath();
    ctx.arc(px, py, Math.max(0.6, solid.radius * PX_PER_M), 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const { px, py } = project(solid.cx, solid.cz);
  const w = Math.max(0.8, solid.halfX * 2 * PX_PER_M);
  const h = Math.max(0.8, solid.halfZ * 2 * PX_PER_M);
  if (solid.yaw) {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-solid.yaw);
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.restore();
    return;
  }
  ctx.fillRect(px - w / 2, py - h / 2, w, h);
}

/** A zone band: a soft wash behind the geometry, labelled at its northern edge. */
function drawZone(ctx, zone) {
  const z0 = Math.min(zone.z[0], zone.z[1]);
  const z1 = Math.max(zone.z[0], zone.z[1]);
  const a = project(ATLAS_BOUNDS.x0, z0);
  const b = project(ATLAS_BOUNDS.x1, z1);
  ctx.fillStyle = zone.wash ?? 'rgba(255,255,255,.022)';
  ctx.fillRect(a.px - PAD, a.py, b.px - a.px + PAD * 2, b.py - a.py);
  ctx.strokeStyle = 'rgba(255,255,255,.07)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, a.py);
  ctx.lineTo(ctx.canvas.width, a.py);
  ctx.stroke();
  ctx.fillStyle = 'rgba(232,176,75,.42)';
  ctx.font = '600 9px ui-monospace, monospace';
  ctx.fillText(zone.name.toUpperCase(), PAD + 3, a.py + 11);
}

/**
 * The river. It is the one piece of terrain that is not a collision solid — the water is a band the
 * player cannot cross except at the bridge — so drawing only solids left the crossing looking like
 * an empty field with a gold bar in it. The band is drawn as a translucent wash with a lighter
 * centre line, which reads as water at 2 px per metre without pretending to be scenery.
 */
function drawRiver(ctx, river) {
  if (!river) return;
  const z0 = Math.min(river.z0, river.z1);
  const z1 = Math.max(river.z0, river.z1);
  const a = project(ATLAS_BOUNDS.x0, z0);
  const b = project(ATLAS_BOUNDS.x1, z1);
  ctx.fillStyle = 'rgba(58,96,120,.30)';
  ctx.fillRect(a.px - PAD, a.py, b.px - a.px + PAD * 2, b.py - a.py);
  // Two banks, so the band has edges rather than fading into the zones either side.
  ctx.strokeStyle = 'rgba(120,170,200,.34)';
  ctx.lineWidth = 1;
  for (const y of [a.py, b.py]) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(ctx.canvas.width, y);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(150,195,225,.5)';
  ctx.font = '600 8px ui-monospace, monospace';
  ctx.fillText('THE RACE', PAD + 3, a.py + (b.py - a.py) / 2 + 3);
}

/**
 * Draw a gate as a bar across its opening, gold when shut and dim green when open. The bar is drawn
 * from the handle's own half-width so a 5 m camp gate and a 3 m pen gate are visibly different.
 */
function drawGate(ctx, gate) {
  const open = Boolean(gate.open ?? gate.placed ?? gate.dug ?? gate.gateOpen);
  const { px, py } = project(gate.x, gate.z);
  const half = (gate.halfWidth ?? 2.5) * PX_PER_M;
  ctx.strokeStyle = open ? 'rgba(125,154,90,.75)' : 'rgba(232,176,75,.95)';
  ctx.lineWidth = open ? 1.6 : 2.6;
  ctx.beginPath();
  ctx.moveTo(px - half, py);
  ctx.lineTo(px + half, py);
  ctx.stroke();
  if (!open) {
    // A shut gate gets a dot at each end, so a 5 px bar still reads as a door and not a scratch.
    ctx.fillStyle = 'rgba(232,176,75,.95)';
    for (const dx of [-half, half]) {
      ctx.beginPath();
      ctx.arc(px + dx, py, 1.7, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/**
 * Build the atlas renderer against the live world.
 *
 * `refs` carries the collision world, the handles (for gates), the zone list and the player. The
 * returned draw() is cheap enough to call on every map-panel open; it is not called per frame.
 */
export function createAtlas(refs) {
  const { collision, handles, zones, player } = refs;

  /** The gates, in run order, with the half-width their bar should be drawn at. */
  function gateList() {
    const out = [];
    const pen = handles.pen;
    if (pen) out.push({ id: 'pen', x: pen.x, z: pen.z + (pen.radius ?? 3.4), open: pen.gateOpen, halfWidth: 2.2 });
    if (handles.gateYard) out.push({ id: 'yard', x: handles.gateYard.x, z: handles.gateYard.z, open: handles.gateYard.open, halfWidth: 2.7 });
    if (handles.gateForest) out.push({ id: 'wood', x: handles.gateForest.x, z: handles.gateForest.z, open: handles.gateForest.open, halfWidth: 2.4 });
    if (handles.bridge) out.push({ id: 'bridge', x: handles.bridge.x, z: handles.bridge.z, open: handles.bridge.placed, halfWidth: 3.4 });
    if (handles.gateHighway) out.push({ id: 'camp', x: handles.gateHighway.x, z: handles.gateHighway.z, open: handles.gateHighway.open, halfWidth: 2.5 });
    if (handles.tunnel) out.push({ id: 'tunnel', x: handles.tunnel.x, z: handles.tunnel.z, open: handles.tunnel.dug, halfWidth: 1.5 });
    if (handles.truckHighway) out.push({ id: 'truck', x: handles.truckHighway.x, z: handles.truckHighway.z, open: false, halfWidth: 1.6 });
    return out;
  }

  /**
   * Draw the whole valley onto `canvas`. Returns the gate list it drew, so a caller can label them
   * in the DOM without recomputing anything.
   */
  function draw(canvas, options = {}) {
    const ctx = canvas.getContext('2d');
    const size = atlasSize();
    if (canvas.width !== size.width) canvas.width = size.width;
    if (canvas.height !== size.height) canvas.height = size.height;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#0d100e';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Zone washes first, so geometry sits on top of them.
    for (const zone of zones) drawZone(ctx, zone);
    drawRiver(ctx, options.river ?? RIVER);

    // Solids: circles then boxes, so a wall drawn over a tree trunk reads correctly.
    for (const solid of collision.circles) drawSolid(ctx, solid, 'circle');
    for (const solid of collision.boxes) drawSolid(ctx, solid, 'box');

    const gates = gateList();
    for (const gate of gates) drawGate(ctx, gate);

    // The player: a bright dot with a short facing tick, so the map answers "which way am I looking".
    if (player) {
      const { px, py } = project(player.state.pos.x, player.state.pos.z);
      const yaw = player.state.yaw ?? 0;
      ctx.strokeStyle = 'rgba(255,255,255,.85)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px - Math.sin(yaw) * 9, py - Math.cos(yaw) * 9);
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(px, py, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(232,176,75,.9)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(px, py, 5.4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // A north arrow, because the map is the one place the compass can be checked against geometry.
    const nx = canvas.width - 20;
    const ny = 22;
    ctx.fillStyle = 'rgba(232,176,75,.85)';
    ctx.beginPath();
    ctx.moveTo(nx, ny - 9);
    ctx.lineTo(nx - 4.5, ny + 3);
    ctx.lineTo(nx + 4.5, ny + 3);
    ctx.closePath();
    ctx.fill();
    ctx.font = '600 8px ui-monospace, monospace';
    ctx.fillText('N', nx - 2.5, ny + 14);

    return gates;
  }

  return { draw, gateList, size: atlasSize(), bounds: ATLAS_BOUNDS, scale: PX_PER_M };
}
