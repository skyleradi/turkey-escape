// Everything that stands on the ground: trees, bushes, fences, the barn, the house, the coop,
// the shed, the truck, the bridge, the ruins, the camp and the roadside. Each builder returns its
// meshes and registers its own collision, so the world and the physics can never drift apart.
import * as THREE from '../../vendor/three.module.min.js';
import { range, rangeInt } from './random.js';
import { groundHeightAt, halfWidthAt } from './zones.js';
import { barkMaps, plankMaps, stoneMaps, metalMaps } from './textures.js';

// A tiny deterministic RNG for the texture painters: the materials are module-level singletons, so
// they cannot wait for the world's seed.
function textureRandom() {
  let s = 0x9e3779b9;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const TR = textureRandom();
const BARK = barkMaps(TR);
const PLANK = plankMaps(TR);
const STONE = stoneMaps(TR);
const METAL = metalMaps(TR);

// The material set. Every entry is a MeshStandardMaterial carrying the full map triple, because a
// colour alone cannot tell the renderer how rough a surface is or which way its grain runs: without
// a roughness map a plank and a steel hinge answer the sun identically, and the whole scene reads as
// one material painted in different colours.
//
// `flatShading` is deliberately absent everywhere: it was on all of these before, which quantised
// every normal to a facet and made the low-poly look a limitation rather than a choice. Smooth
// normals plus a normal map give the same silhouette with real surface detail inside it.
const MAT = {
  bark: new THREE.MeshStandardMaterial({ color: 0x6a5040, roughness: 0.95, metalness: 0, ...BARK }),
  barkLight: new THREE.MeshStandardMaterial({ color: 0x7a5c42, roughness: 0.95, metalness: 0, ...BARK }),
  leafDark: new THREE.MeshStandardMaterial({ color: 0x2f4423, roughness: 0.82, metalness: 0 }),
  leafMid: new THREE.MeshStandardMaterial({ color: 0x40602c, roughness: 0.8, metalness: 0 }),
  leafAutumn: new THREE.MeshStandardMaterial({ color: 0x9b5a1e, roughness: 0.78, metalness: 0 }),
  leafGold: new THREE.MeshStandardMaterial({ color: 0xb87a24, roughness: 0.76, metalness: 0 }),
  bush: new THREE.MeshStandardMaterial({ color: 0x37502a, roughness: 0.86, metalness: 0 }),
  rock: new THREE.MeshStandardMaterial({ color: 0x6d6b63, roughness: 1, metalness: 0, ...STONE }),
  wood: new THREE.MeshStandardMaterial({ color: 0xa8865a, roughness: 0.9, metalness: 0, ...PLANK }),
  woodDark: new THREE.MeshStandardMaterial({ color: 0x5b452c, roughness: 0.93, metalness: 0, ...PLANK }),
  plank: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0, ...PLANK }),
  barnWall: new THREE.MeshStandardMaterial({ color: 0x8c3b2a, roughness: 0.84, metalness: 0, ...PLANK }),
  barnTrim: new THREE.MeshStandardMaterial({ color: 0xe8ded0, roughness: 0.78, metalness: 0 }),
  roof: new THREE.MeshStandardMaterial({ color: 0x40372f, roughness: 0.88, metalness: 0.05, ...STONE }),
  metal: new THREE.MeshStandardMaterial({ color: 0x9aa2a8, roughness: 0.42, metalness: 0.82, ...METAL }),
  rust: new THREE.MeshStandardMaterial({ color: 0x7b4a2c, roughness: 0.82, metalness: 0.28, ...METAL }),
  concrete: new THREE.MeshStandardMaterial({ color: 0x8d8b82, roughness: 0.95, metalness: 0, ...STONE }),
  canvas: new THREE.MeshStandardMaterial({ color: 0x6f6a4e, roughness: 0.9, metalness: 0, side: THREE.DoubleSide }),
  hay: new THREE.MeshStandardMaterial({ color: 0xb9984a, roughness: 0.96, metalness: 0 }),
};

function mesh(geometry, material, x, y, z, castShadow = true) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  return m;
}

/** A conifer: trunk plus three stacked cones. */
export function makeConifer(random, x, z, scale = 1) {
  const group = new THREE.Group();
  const y = groundHeightAt(x, z);
  const h = range(random, 5.2, 9.4) * scale;
  const trunkH = h * 0.34;
  group.add(mesh(new THREE.CylinderGeometry(0.16 * scale, 0.3 * scale, trunkH, 6), MAT.bark, 0, trunkH / 2, 0));
  const tiers = rangeInt(random, 3, 4);
  for (let i = 0; i < tiers; i += 1) {
    const t = i / tiers;
    const r = (1.65 - t * 0.95) * scale;
    const ch = (h - trunkH) * 0.52;
    const cone = mesh(new THREE.ConeGeometry(r, ch, 7), i % 2 === 0 ? MAT.leafDark : MAT.leafMid, 0, trunkH + ch * 0.42 + t * (h - trunkH) * 0.44, 0);
    group.add(cone);
  }
  group.position.set(x, y, z);
  group.rotation.y = random() * Math.PI * 2;
  return group;
}

/** A broadleaf in autumn: trunk, a few boughs, three foliage clusters. */
export function makeBroadleaf(random, x, z, scale = 1) {
  const group = new THREE.Group();
  const y = groundHeightAt(x, z);
  const h = range(random, 4.6, 7.8) * scale;
  group.add(mesh(new THREE.CylinderGeometry(0.19 * scale, 0.36 * scale, h * 0.62, 6), MAT.barkLight, 0, h * 0.31, 0));
  const palette = [MAT.leafAutumn, MAT.leafGold, MAT.leafDark, MAT.leafMid];
  const leaves = rangeInt(random, 3, 4);
  for (let i = 0; i < leaves; i += 1) {
    const r = range(random, 1.15, 1.95) * scale;
    const geo = new THREE.IcosahedronGeometry(r, 0);
    geo.scale(1, range(random, 0.62, 0.86), 1);
    const blob = mesh(geo, palette[rangeInt(random, 0, palette.length - 1)],
      range(random, -0.9, 0.9) * scale,
      h * 0.62 + range(random, 0.1, 1.1) * scale,
      range(random, -0.9, 0.9) * scale);
    group.add(blob);
  }
  group.position.set(x, y, z);
  group.rotation.y = random() * Math.PI * 2;
  return group;
}

/** A low bush you can crouch behind. */
export function makeBush(random, x, z, scale = 1) {
  const y = groundHeightAt(x, z);
  const geo = new THREE.IcosahedronGeometry(range(random, 0.7, 1.15) * scale, 0);
  geo.scale(1.25, range(random, 0.62, 0.86), 1.15);
  const b = mesh(geo, MAT.bush, x, y + 0.42 * scale, z);
  b.rotation.y = random() * Math.PI;
  return b;
}

/** A stone: a squashed icosahedron, half-buried. */
export function makeRock(random, x, z, scale = 1) {
  const y = groundHeightAt(x, z);
  const geo = new THREE.IcosahedronGeometry(range(random, 0.4, 0.95) * scale, 0);
  geo.scale(1.2, range(random, 0.5, 0.8), 1.05);
  const r = mesh(geo, MAT.rock, x, y + 0.2 * scale, z);
  r.rotation.set(random(), random() * Math.PI, random() * 0.4);
  return r;
}

/** Build a fence run: posts every 2.4 m with two rails. Registers collision. */
export function buildFence(collision, x1, z1, x2, z2, options = {}) {
  const group = new THREE.Group();
  const solid = options.solid !== false;
  const len = Math.hypot(x2 - x1, z2 - z1);
  const posts = Math.max(1, Math.round(len / 2.4));
  const yaw = Math.atan2(x2 - x1, z2 - z1);
  for (let i = 0; i <= posts; i += 1) {
    const t = i / posts;
    const x = x1 + (x2 - x1) * t;
    const z = z1 + (z2 - z1) * t;
    const y = groundHeightAt(x, z);
    const post = mesh(new THREE.BoxGeometry(0.13, 1.42, 0.13), MAT.woodDark, x, y + 0.7, z);
    post.rotation.y = yaw;
    group.add(post);
  }
  for (const railY of [0.52, 1.02]) {
    const rail = mesh(new THREE.BoxGeometry(0.09, 0.13, len), MAT.wood, (x1 + x2) / 2, groundHeightAt((x1 + x2) / 2, (z1 + z2) / 2) + railY, (z1 + z2) / 2);
    rail.rotation.y = yaw;
    group.add(rail);
  }
  if (solid) collision.addFence(x1, z1, x2, z2, { top: 1.5, tag: 'fence' });
  return group;
}

/**
 * A building: four walls with a doorway and window gaps, a pitched roof, a floor. The doorway side
 * is given as one of '+z' '-z' '+x' '-x'. Returns the group and its interior spawn point.
 */
export function buildBuilding(collision, options) {
  const {
    x, z, width, depth, height, wallMaterial = MAT.barnWall,
    trimMaterial = MAT.barnTrim, roofMaterial = MAT.roof,
    doorSide = '+z', doorWidth = 1.9, windows = true, tag = 'building',
  } = options;
  const group = new THREE.Group();
  const baseY = groundHeightAt(x, z);
  const halfW = width / 2;
  const halfD = depth / 2;
  const t = 0.24;

  // Floor.
  group.add(mesh(new THREE.BoxGeometry(width, 0.16, depth), MAT.woodDark, x, baseY + 0.08, z, false));

  /** One wall as up to three slabs, leaving a doorway where asked. */
  function wall(cx, cz, w, d, alongX, withDoor) {
    if (!withDoor) {
      const m = mesh(new THREE.BoxGeometry(w, height, d), wallMaterial, cx, baseY + height / 2, cz);
      group.add(m);
      return;
    }
    const span = alongX ? w : d;
    const gap = Math.min(doorWidth, span * 0.7);
    const side = (span - gap) / 2;
    const heightAbove = 0.9;
    if (alongX) {
      group.add(mesh(new THREE.BoxGeometry(side, height, d), wallMaterial, cx - (gap + side) / 2, baseY + height / 2, cz));
      group.add(mesh(new THREE.BoxGeometry(side, height, d), wallMaterial, cx + (gap + side) / 2, baseY + height / 2, cz));
      group.add(mesh(new THREE.BoxGeometry(gap, height - (height - heightAbove), d), wallMaterial, cx, baseY + height - (height - heightAbove) / 2 - 0.02, cz));
    } else {
      group.add(mesh(new THREE.BoxGeometry(w, height, side), wallMaterial, cx, baseY + height / 2, cz - (gap + side) / 2));
      group.add(mesh(new THREE.BoxGeometry(w, height, side), wallMaterial, cx, baseY + height / 2, cz + (gap + side) / 2));
      group.add(mesh(new THREE.BoxGeometry(w, height - (height - heightAbove), gap), wallMaterial, cx, baseY + height - (height - heightAbove) / 2 - 0.02, cz));
    }
  }

  const north = doorSide === '-z';
  const south = doorSide === '+z';
  const east = doorSide === '+x';
  const west = doorSide === '-x';

  wall(x, z - halfD, width, t, true, north);
  wall(x, z + halfD, width, t, true, south);
  wall(x - halfW, z, t, depth, false, west);
  wall(x + halfW, z, t, depth, false, east);

  // Collision: four walls, with the doorway left open as two shorter runs.
  if (north) {
    collision.addFence(x - halfW, z - halfD, x - doorWidth / 2, z - halfD, { top: height, tag });
    collision.addFence(x + doorWidth / 2, z - halfD, x + halfW, z - halfD, { top: height, tag });
  } else collision.addFence(x - halfW, z - halfD, x + halfW, z - halfD, { top: height, tag });
  if (south) {
    collision.addFence(x - halfW, z + halfD, x - doorWidth / 2, z + halfD, { top: height, tag });
    collision.addFence(x + doorWidth / 2, z + halfD, x + halfW, z + halfD, { top: height, tag });
  } else collision.addFence(x - halfW, z + halfD, x + halfW, z + halfD, { top: height, tag });
  if (west) {
    collision.addFence(x - halfW, z - halfD, x - halfW, z - doorWidth / 2, { top: height, tag });
    collision.addFence(x - halfW, z + doorWidth / 2, x - halfW, z + halfD, { top: height, tag });
  } else collision.addFence(x - halfW, z - halfD, x - halfW, z + halfD, { top: height, tag });
  if (east) {
    collision.addFence(x + halfW, z - halfD, x + halfW, z - doorWidth / 2, { top: height, tag });
    collision.addFence(x + halfW, z + doorWidth / 2, x + halfW, z + halfD, { top: height, tag });
  } else collision.addFence(x + halfW, z - halfD, x + halfW, z + halfD, { top: height, tag });

  // Gable roof: two slabs leaning against a ridge.
  const ridge = baseY + height + Math.min(width, depth) * 0.32;
  const slope = Math.hypot(halfW + 0.35, ridge - (baseY + height));
  const angle = Math.atan2(ridge - (baseY + height), halfW + 0.35);
  for (const side of [-1, 1]) {
    const slab = mesh(new THREE.BoxGeometry(slope, 0.16, depth + 0.7), roofMaterial, x + side * (halfW / 2 + 0.16), (baseY + height + ridge) / 2, z);
    slab.rotation.z = -side * angle;
    group.add(slab);
  }
  // Gable ends.
  for (const side of [-1, 1]) {
    const tri = new THREE.Shape();
    tri.moveTo(-halfW, 0);
    tri.lineTo(halfW, 0);
    tri.lineTo(0, ridge - (baseY + height));
    tri.closePath();
    const geo = new THREE.ShapeGeometry(tri);
    const gable = mesh(geo, wallMaterial, x, baseY + height, z + side * halfD, false);
    gable.rotation.y = side > 0 ? 0 : Math.PI;
    group.add(gable);
  }

  // Trim: corner boards and a band over the door.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      group.add(mesh(new THREE.BoxGeometry(0.2, height, 0.2), trimMaterial, x + sx * halfW, baseY + height / 2, z + sz * halfD, false));
    }
  }

  if (windows) {
    for (const side of [-1, 1]) {
      const win = mesh(new THREE.BoxGeometry(0.9, 0.8, 0.06), new THREE.MeshStandardMaterial({ color: 0x2a3a44, roughness: 0.25, metalness: 0.3 }), x + side * halfW * 0.55, baseY + height * 0.62, z + (south ? halfD : -halfD) + (south ? 0.04 : -0.04), false);
      group.add(win);
    }
  }

  return {
    group,
    baseY,
    interior: { x, z: z + (south ? -depth * 0.22 : depth * 0.22) },
    yaw: 0,
  };
}

/** The turkey pen: a ring of wire with a gate. Returns the group and the gate hinge. */
export function buildPen(collision, x, z) {
  const group = new THREE.Group();
  const baseY = groundHeightAt(x, z);
  const r = 3.4;
  const wire = new THREE.MeshStandardMaterial({ color: 0x9aa0a4, roughness: 0.6, metalness: 0.4, transparent: true, opacity: 0.72, side: THREE.DoubleSide });
  for (let i = 0; i < 26; i += 1) {
    const a = (i / 26) * Math.PI * 2;
    // The gate gap, in radians, wide enough to walk through without clipping the wire.
    if (a > Math.PI * 0.34 && a < Math.PI * 0.66) continue;
    const px = x + Math.cos(a) * r;
    const pz = z + Math.sin(a) * r;
    const post = mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.5, 5), MAT.metal, px, groundHeightAt(px, pz) + 0.75, pz, false);
    group.add(post);
  }
  // Wire panels between the posts.
  for (let i = 0; i < 13; i += 1) {
    const a0 = (i / 13) * Math.PI * 2;
    const a1 = ((i + 1) / 13) * Math.PI * 2;
    if (a0 > Math.PI * 0.34 && a1 < Math.PI * 0.66) continue;
    const x0 = x + Math.cos(a0) * r;
    const z0 = z + Math.sin(a0) * r;
    const x1 = x + Math.cos(a1) * r;
    const z1 = z + Math.sin(a1) * r;
    const panel = mesh(new THREE.BoxGeometry(Math.hypot(x1 - x0, z1 - z0), 1.3, 0.04), wire, (x0 + x1) / 2, groundHeightAt((x0 + x1) / 2, (z0 + z1) / 2) + 0.72, (z0 + z1) / 2, false);
    panel.rotation.y = Math.atan2(x1 - x0, z1 - z0) + Math.PI / 2;
    group.add(panel);
  }
  // Collision ring, with a gap at the gate.
  for (let i = 0; i < 26; i += 1) {
    const a = (i / 26) * Math.PI * 2;
    if (a > Math.PI * 0.34 && a < Math.PI * 0.66) continue;
    collision.addCircle(x + Math.cos(a) * r, z + Math.sin(a) * r, 0.42, { top: 1.5, tag: 'pen' });
  }
  // The gate itself: a hinged frame the player watches swing.
  const gate = new THREE.Group();
  const gateW = r * Math.sin(Math.PI * 0.16) * 2.6;
  const frame = mesh(new THREE.BoxGeometry(gateW, 1.15, 0.06), MAT.metal, gateW / 2, 0.6, 0, false);
  gate.add(frame);
  gate.add(mesh(new THREE.BoxGeometry(0.06, 1.2, 0.06), MAT.woodDark, 0.03, 0.6, 0, false));
  gate.add(mesh(new THREE.BoxGeometry(0.06, 1.2, 0.06), MAT.woodDark, gateW - 0.03, 0.6, 0, false));
  gate.position.set(x + Math.cos(Math.PI * 0.5) * r, baseY, z + Math.sin(Math.PI * 0.5) * r);
  gate.rotation.y = -Math.PI / 2;
  group.add(gate);

  // The ring of posts leaves a gap for the gate; without a solid in that gap the pen holds
  // nothing and the bird walks out on frame one. Returned so opening the gate can remove it.
  const gateSolid = collision.addBox(x, z + r, 1.5, 0.12, { top: baseY + 1.5, bottom: baseY - 0.4, tag: 'pen-gate' });

  return { group, gate, gateOpen: false, baseY, radius: r, gateSolid };
}

/** A hay bale: a cylinder on its side. */
export function makeHayBale(x, z, yaw = 0) {
  const y = groundHeightAt(x, z);
  const geo = new THREE.CylinderGeometry(0.78, 0.78, 1.15, 10);
  geo.rotateZ(Math.PI / 2);
  const bale = mesh(geo, MAT.hay, x, y + 0.78, z);
  bale.rotation.y = yaw;
  return bale;
}

/** A crate or barrel. */
export function makeCrate(x, z, size = 0.9, material = MAT.wood, yOff = 0) {
  const y = groundHeightAt(x, z);
  return mesh(new THREE.BoxGeometry(size, size, size), material, x, y + size / 2 + yOff, z);
}

export function makeBarrel(x, z) {
  const y = groundHeightAt(x, z);
  const b = mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.95, 10), MAT.rust, x, y + 0.475, z);
  return b;
}

/** The farm tractor: a body, a big rear pair, a small front pair, an exhaust and a cab. */
export function buildTractor(x, z, yaw = 0) {
  const group = new THREE.Group();
  const y = groundHeightAt(x, z);
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x2f6b3a, roughness: 0.7, metalness: 0.25 });
  group.add(mesh(new THREE.BoxGeometry(1.5, 0.85, 2.9), bodyMat, 0, 0.95, 0));
  group.add(mesh(new THREE.BoxGeometry(1.15, 0.9, 1.1), bodyMat, 0, 1.7, -0.6));
  group.add(mesh(new THREE.BoxGeometry(1.2, 0.55, 0.85), new THREE.MeshStandardMaterial({ color: 0x1d2a20, roughness: 0.3, metalness: 0.1 }), 0, 1.85, -0.55, false));
  for (const side of [-1, 1]) {
    for (const [wheelZ, r, w] of [[-0.85, 0.82, 0.42], [1.0, 0.52, 0.3]]) {
      const wheel = mesh(new THREE.CylinderGeometry(r, r, w, 14), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.95 }), side * 0.78, r, wheelZ);
      wheel.rotation.z = Math.PI / 2;
      group.add(wheel);
      const hub = mesh(new THREE.CylinderGeometry(r * 0.42, r * 0.42, w + 0.06, 10), MAT.rust, side * 0.78, r, wheelZ);
      hub.rotation.z = Math.PI / 2;
      group.add(hub);
    }
  }
  const pipe = mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.9, 6), MAT.metal, 0.42, 1.9, 0.95);
  group.add(pipe);
  group.position.set(x, y, z);
  group.rotation.y = yaw;
  return group;
}

/** A pick-up truck. The escape vehicle at the highway, and the hunters' at the camp. */
export function buildTruck(x, z, yaw, bodyColor = 0x7a2b22) {
  const group = new THREE.Group();
  const y = groundHeightAt(x, z);
  const body = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.55, metalness: 0.35 });
  group.add(mesh(new THREE.BoxGeometry(1.95, 0.75, 4.6), body, 0, 0.85, 0));
  group.add(mesh(new THREE.BoxGeometry(1.85, 0.72, 1.95), body, 0, 1.6, -0.28));
  group.add(mesh(new THREE.BoxGeometry(1.7, 0.6, 1.5), new THREE.MeshStandardMaterial({ color: 0x1c2830, roughness: 0.2, metalness: 0.2 }), 0, 1.72, -0.2, false));
  group.add(mesh(new THREE.BoxGeometry(1.85, 0.12, 2.2), MAT.metal, 0, 1.28, 1.2, false));
  for (const side of [-1, 1]) {
    for (const wz of [-1.35, 1.45]) {
      const wheel = mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.3, 12), new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.96 }), side * 0.95, 0.44, wz);
      wheel.rotation.z = Math.PI / 2;
      group.add(wheel);
    }
  }
  group.position.set(x, y, z);
  group.rotation.y = yaw;
  return group;
}

/** A dead tree: leaning trunk with two bare branches, no leaves. */
export function makeDeadTree(random, x, z, scale = 1) {
  const group = new THREE.Group();
  const y = groundHeightAt(x, z);
  const h = range(random, 3.4, 6.2) * scale;
  const trunk = mesh(new THREE.CylinderGeometry(0.1 * scale, 0.3 * scale, h, 5), MAT.bark, 0, h / 2, 0);
  trunk.rotation.z = range(random, -0.09, 0.09);
  group.add(trunk);
  for (let i = 0; i < 3; i += 1) {
    const bl = range(random, 0.9, 1.9) * scale;
    const b = mesh(new THREE.CylinderGeometry(0.03 * scale, 0.1 * scale, bl, 4), MAT.bark, 0, h * range(random, 0.5, 0.88), 0);
    b.rotation.z = range(random, 0.5, 1.25) * (random() > 0.5 ? 1 : -1);
    b.rotation.y = random() * Math.PI;
    b.position.x = Math.sin(b.rotation.z) * bl * 0.4;
    group.add(b);
  }
  group.position.set(x, y, z);
  return group;
}

/** A bridge deck across the mill race, with railings. */
export function buildBridge(x, z, width, length) {
  const group = new THREE.Group();
  for (let i = 0; i < 7; i += 1) {
    const pz = z - length / 2 + (i / 6) * length;
    group.add(mesh(new THREE.BoxGeometry(width, 0.14, length / 6.4), MAT.plank, x + (i % 2 === 0 ? 0.05 : -0.05), 0.14, pz));
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i += 1) {
      const pz = z - length / 2 + (i / 3) * length;
      group.add(mesh(new THREE.BoxGeometry(0.1, 0.9, 0.1), MAT.woodDark, x + side * width / 2, 0.55, pz, false));
    }
    const rail = mesh(new THREE.BoxGeometry(0.08, 0.1, length), MAT.wood, x + side * width / 2, 0.95, z, false);
    group.add(rail);
  }
  return group;
}

/** A ruined cottage: two standing walls and a fallen one. */
export function buildRuin(random, collision, x, z) {
  const group = new THREE.Group();
  const baseY = groundHeightAt(x, z);
  const w = range(random, 5.5, 7.5);
  const d = range(random, 5, 6.5);
  const h = range(random, 2.4, 3.6);
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x8a8272, roughness: 0.97 });
  const sides = [
    [x, z - d / 2, w, 0.3, h],
    [x - w / 2, z, 0.3, d, h * 0.72],
    [x + w / 2, z, 0.3, d * 0.5, h * 1.05],
  ];
  for (const [wx, wz, ww, wd, wh] of sides) {
    group.add(mesh(new THREE.BoxGeometry(ww, wh, wd), wallMat, wx, baseY + wh / 2, wz));
    collision.addBox(wx, wz, ww / 2, wd / 2, { top: baseY + wh, bottom: baseY - 1, tag: 'ruin' });
  }
  // Rubble where the fourth wall fell.
  for (let i = 0; i < 7; i += 1) {
    const rx = x + range(random, -w / 2, w / 2);
    const rz = z + d / 2 + range(random, -0.4, 0.9);
    const geo = new THREE.BoxGeometry(range(random, 0.3, 0.9), range(random, 0.2, 0.5), range(random, 0.3, 0.8));
    group.add(mesh(geo, wallMat, rx, groundHeightAt(rx, rz) + 0.15, rz));
  }
  return { group, baseY, interior: { x, z } };
}

/** A tent at the hunters' camp. */
export function buildTent(x, z, yaw) {
  const group = new THREE.Group();
  const y = groundHeightAt(x, z);
  const ridge = 2.1;
  const shape = new THREE.Shape();
  shape.moveTo(-1.7, 0);
  shape.lineTo(1.7, 0);
  shape.lineTo(0, ridge);
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape);
  const canvas = new THREE.Mesh(geo, MAT.canvas);
  canvas.position.set(x, y, z);
  canvas.rotation.y = yaw;
  group.add(canvas);
  const back = new THREE.Mesh(geo, MAT.canvas);
  back.position.set(x + Math.cos(yaw) * 2.2, y, z - Math.sin(yaw) * 2.2);
  back.rotation.y = yaw;
  group.add(back);
  // The tent's roof: two sloping slabs.
  for (const side of [-1, 1]) {
    const slab = mesh(new THREE.BoxGeometry(2.0, 0.06, 2.4), MAT.canvas, x + side * 0.75, y + ridge * 0.5, z, false);
    slab.rotation.z = side * 0.72;
    slab.rotation.y = yaw;
    group.add(slab);
  }
  return group;
}

/** A watchtower: four legs, a deck, a rail, a ladder. */
export function buildWatchtower(collision, x, z) {
  const group = new THREE.Group();
  const y = groundHeightAt(x, z);
  const h = 4.6;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = mesh(new THREE.CylinderGeometry(0.11, 0.15, h, 5), MAT.woodDark, x + sx * 0.9, y + h / 2, z + sz * 0.9);
      group.add(leg);
      collision.addCircle(x + sx * 0.9, z + sz * 0.9, 0.2, { top: y + h, tag: 'tower' });
    }
  }
  const deck = mesh(new THREE.BoxGeometry(2.5, 0.16, 2.5), MAT.plank, x, y + h, z);
  group.add(deck);
  for (const [dx, dz, w, d] of [[0, -1.2, 2.5, 0.1], [0, 1.2, 2.5, 0.1], [-1.2, 0, 0.1, 2.5]]) {
    group.add(mesh(new THREE.BoxGeometry(w, 0.9, d), MAT.woodDark, x + dx, y + h + 0.5, z + dz, false));
  }
  // Roof.
  for (const side of [-1, 1]) {
    const slab = mesh(new THREE.BoxGeometry(1.5, 0.08, 2.8), MAT.roof, x + side * 0.66, y + h + 1.72, z, false);
    slab.rotation.z = side * 0.42;
    group.add(slab);
  }
  // Ladder rungs on the +x face.
  for (let i = 0; i < 7; i += 1) {
    group.add(mesh(new THREE.BoxGeometry(0.7, 0.06, 0.06), MAT.wood, x + 1.0, y + 0.5 + i * 0.62, z + 0.9, false));
  }
  return { group, y: y + h };
}

/** A campfire: logs, stones, and a flame cone the game flickers. */
export function buildCampfire(x, z) {
  const group = new THREE.Group();
  const y = groundHeightAt(x, z);
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    group.add(mesh(new THREE.IcosahedronGeometry(0.2, 0), MAT.rock, x + Math.cos(a) * 0.85, y + 0.1, z + Math.sin(a) * 0.85));
  }
  for (let i = 0; i < 4; i += 1) {
    const log = mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.15, 5), MAT.bark, x, y + 0.2, z);
    log.rotation.z = Math.PI / 2;
    log.rotation.y = (i / 4) * Math.PI;
    log.position.y = y + 0.16 + (i % 2) * 0.11;
    group.add(log);
  }
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xff9a3c, transparent: true, opacity: 0.88 });
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.1, 6), flameMat);
  flame.position.set(x, y + 0.72, z);
  group.add(flame);
  return { group, flame, light: null };
}

/** A signboard with a plank and two posts. */
export function buildSign(x, z, yaw = 0) {
  const group = new THREE.Group();
  const y = groundHeightAt(x, z);
  for (const side of [-1, 1]) {
    group.add(mesh(new THREE.BoxGeometry(0.09, 1.5, 0.09), MAT.woodDark, x + side * 0.5, y + 0.75, z, false));
  }
  const board = mesh(new THREE.BoxGeometry(1.25, 0.62, 0.07), MAT.plank, x, y + 1.35, z, false);
  board.rotation.y = yaw;
  group.add(board);
  return group;
}

/** A wire letterbox at the roadside. */
export function buildMailbox(x, z) {
  const group = new THREE.Group();
  const y = groundHeightAt(x, z);
  group.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.1, 5), MAT.woodDark, x, y + 0.55, z, false));
  group.add(mesh(new THREE.BoxGeometry(0.32, 0.3, 0.52), MAT.rust, x, y + 1.2, z));
  return group;
}

export { MAT, mesh, halfWidthAt };
