// Puts the valley together: the farm with its barn, house, coop, pen and tractor; the wood; the
// river and its mill; the ruins; the hunters' camp; and Route 9. Every prop that has to be
// interacted with is returned in `handles`, so the gameplay layer never searches the scene graph.
import * as THREE from '../../vendor/three.module.min.js';
import { groundHeightAt } from './zones.js';
import { range, rangeInt } from './random.js';
import {
  MAT, makeBush, makeConifer, makeBroadleaf, makeDeadTree, makeRock, makeCrate, makeBarrel,
  makeHayBale, buildFence, buildBuilding, buildPen, buildTractor, buildTruck, buildBridge,
  buildRuin, buildTent, buildWatchtower, buildCampfire, buildSign, buildMailbox, mesh,
} from './props.js';
import { buildOven, buildCarvingStation, buildKitchenYard, buildCarvingKnife } from './kitchen.js';
import { buildMaze } from './maze.js';

/** Build the whole world. Returns { group, handles, colliders }. */
export function buildWorld(random, collision) {
  const group = new THREE.Group();
  group.name = 'world';
  const handles = {
    pen: null,
    barn: null,
    house: null,
    coop: null,
    shed: null,
    bridge: null,
    ruins: [],
    tower: null,
    campfire: null,
    truckHighway: null,
    truckCamp: null,
    oven: null,
    carvingStation: null,
    kitchenYard: null,
    gateYard: null,
    gateForest: null,
    gateHighway: null,
    tunnel: null,
    items: [],
    hidingSpots: [],
    lights: [],
  };
  const colliders = [];
  const add = (obj) => { group.add(obj); if (obj.traverse) obj.traverse((c) => { if (c.isMesh && c.castShadow) colliders.push(c); }); return obj; };

  // ---------------------------------------------------------------- FARM (z 26..74)
  const penPos = { x: 0, z: 52 };
  const pen = buildPen(collision, penPos.x, penPos.z);
  handles.pen = { ...pen, x: penPos.x, z: penPos.z };
  add(pen.group);

  // The barn: a tall red barn east of the pen, door facing the yard.
  const barn = buildBuilding(collision, {
    x: 15, z: 44, width: 13, depth: 10, height: 5.4,
    wallMaterial: MAT.barnWall, trimMaterial: MAT.barnTrim, doorSide: '-x', doorWidth: 2.6, tag: 'barn',
  });
  handles.barn = { ...barn, x: 15, z: 44 };
  add(barn.group);
  // Barn roof trim and a weather vane, so it reads as a barn at a glance.
  add(mesh(new THREE.BoxGeometry(9.2, 0.2, 6.2), MAT.roof, 15, barn.baseY + 7.9, 44, false));
  // Hay bales against the barn.
  for (const [bx, bz, yaw] of [[9.4, 40.4, 0.2], [9.6, 42.0, 0.05], [21.2, 47.6, 0], [20.8, 39.2, 0.4]]) {
    add(makeHayBale(bx, bz, yaw));
    collision.addCircle(bx, bz, 0.8, { top: groundHeightAt(bx, bz) + 1.5, tag: 'hay' });
  }

  // The farmer's house: west of the yard, porch facing the pen.
  const house = buildBuilding(collision, {
    x: -18, z: 40, width: 11, depth: 9, height: 4.2,
    wallMaterial: new THREE.MeshStandardMaterial({ color: 0xa9a08c, roughness: 0.9 }),
    trimMaterial: MAT.barnTrim, doorSide: '+x', doorWidth: 1.7, tag: 'house',
  });
  handles.house = { ...house, x: -18, z: 40 };
  add(house.group);
  // A porch light the dusk scene makes sense of.
  const porchLight = new THREE.PointLight(0xffcf8a, 0.85, 16, 2);
  porchLight.position.set(-12.4, house.baseY + 2.9, 40);
  group.add(porchLight);
  handles.lights.push(porchLight);

  // The coop: small, low, with a ramp.
  const coop = buildBuilding(collision, {
    x: -26, z: 52, width: 6.2, depth: 5, height: 2.5,
    wallMaterial: new THREE.MeshStandardMaterial({ color: 0x9c8f74, roughness: 0.93 }),
    trimMaterial: MAT.woodDark, doorSide: '+x', doorWidth: 1.2, tag: 'coop',
  });
  handles.coop = { ...coop, x: -26, z: 52 };
  add(coop.group);
  add(mesh(new THREE.BoxGeometry(1.4, 0.12, 1.6), MAT.plank, -22.4, coop.baseY + 0.2, 52));

  // The storage shed by the pen gate. The door is 2.6 m because a 1.5 m opening leaves only 0.35 m
  // of free line once the fence halving is applied at both jambs, and the bird's capsule is 0.92 m
  // across: the barn key inside was unreachable and the yard gate behind it was unopenable.
  const shed = buildBuilding(collision, {
    x: 8, z: 57, width: 4.6, depth: 4, height: 2.6,
    wallMaterial: MAT.woodDark, trimMaterial: MAT.wood, doorSide: '-z', doorWidth: 2.6, tag: 'shed',
  });
  handles.shed = { ...shed, x: 8, z: 57 };
  add(shed.group);

  // The yard's perimeter. The south side is closed; the north side carries the gate, because north
  // is the way to the wood and a gate on the wrong side is scenery, not a puzzle.
  add(buildFence(collision, -34, 66, -34, 30));
  add(buildFence(collision, 34, 66, 34, 30));
  add(buildFence(collision, -34, 66, 34, 66));
  add(buildFence(collision, -34, 30, -5.2, 30));
  add(buildFence(collision, 5.2, 30, 34, 30));
  // The yard gate itself: a hinged pair, kept as a handle so it can swing.
  const gateGroup = new THREE.Group();
  const gateBaseY = groundHeightAt(0, 30);
  for (const side of [-1, 1]) {
    const leaf = new THREE.Group();
    const frame = mesh(new THREE.BoxGeometry(2.55, 1.5, 0.1), MAT.wood, side * 1.28, 0.78, 0);
    leaf.add(frame);
    for (let i = 0; i < 4; i += 1) {
      leaf.add(mesh(new THREE.BoxGeometry(0.08, 1.35, 0.08), MAT.woodDark, side * (0.18 + i * 0.6), 0.78, 0.06, false));
    }
    leaf.position.set(0, 0, 0);
    gateGroup.add(leaf);
    if (side < 0) gateGroup.userData.leftLeaf = leaf;
    else gateGroup.userData.rightLeaf = leaf;
  }
  gateGroup.position.set(0, gateBaseY, 30);
  add(gateGroup);
  const yardGateSolid = collision.addBox(0, 30, 2.7, 0.14, { top: gateBaseY + 1.5, bottom: gateBaseY - 0.5, tag: 'yard-gate' });
  handles.gateYard = { group: gateGroup, x: 0, z: 30, open: false, baseY: gateBaseY, solid: yardGateSolid };

  // The tractor, parked by the barn.
  const tractor = buildTractor(6.5, 47.5, 0.8);
  add(tractor);
  collision.addBox(6.5, 47.5, 1.1, 2.0, { top: groundHeightAt(6.5, 47.5) + 2.6, tag: 'tractor' });

  // Yard clutter: crates, barrels, a woodpile, a trough.
  for (const [cx, cz, s] of [[11.2, 51.2, 0.85], [12.2, 52.1, 0.7], [-8.4, 55.4, 1.0], [-9.6, 54.0, 0.75]]) {
    add(makeCrate(cx, cz, s));
    collision.addBox(cx, cz, s / 2, s / 2, { top: groundHeightAt(cx, cz) + s, tag: 'crate' });
  }
  for (const [bx, bz] of [[13.4, 38.2], [14.2, 37.4], [-3.2, 61.4]]) {
    add(makeBarrel(bx, bz));
    collision.addCircle(bx, bz, 0.4, { top: groundHeightAt(bx, bz) + 1, tag: 'barrel' });
  }
  // The water trough: a low box the turkey can hop onto.
  add(mesh(new THREE.BoxGeometry(2.6, 0.55, 0.9), MAT.woodDark, -6.5, groundHeightAt(-6.5, 58) + 0.28, 58));
  collision.addBox(-6.5, 58, 1.35, 0.5, { top: groundHeightAt(-6.5, 58) + 0.55, tag: 'trough' });
  add(mesh(new THREE.BoxGeometry(2.4, 0.06, 0.7), new THREE.MeshStandardMaterial({ color: 0x3a5566, roughness: 0.15, metalness: 0.1 }), -6.5, groundHeightAt(-6.5, 58) + 0.5, 58, false));

  // Farmyard trees, kept clear of the buildings.
  for (const [tx, tz, kind] of [[-29, 33, 'b'], [26, 34, 'c'], [24, 60, 'b'], [-30, 63, 'c'], [2, 31, 'b'], [-14, 64, 'b']]) {
    const tree = kind === 'c' ? makeConifer(random, tx, tz, 0.9) : makeBroadleaf(random, tx, tz, 0.95);
    add(tree);
    collision.addCircle(tx, tz, 0.55, { top: groundHeightAt(tx, tz) + 8, tag: 'tree' });
  }
  add(buildSign(4.4, 33.5, 0.3));
  add(buildMailbox(-30.5, 68.4));

  // ---------------------------------------------------------------- FOREST (z -16..26)
  // Dense treeline across the whole band, with a corridor kept clear so the game is walkable.
  const forestTrees = [];
  for (let i = 0; i < 190; i += 1) {
    const z = range(random, -15, 25);
    const half = 56;
    const x = range(random, -half, half);
    // Keep the trail down the middle and the crossing approach clear.
    if (Math.abs(x) < 7.5 && z > -4) continue;
    if (Math.abs(x - 30) < 5 && z > 4) continue;
    // Spacing: skip if too close to an existing trunk.
    let tooClose = false;
    for (const t of forestTrees) {
      if ((t.x - x) ** 2 + (t.z - z) ** 2 < 12) { tooClose = true; break; }
    }
    if (tooClose) continue;
    forestTrees.push({ x, z });
    const tree = random() > 0.42 ? makeConifer(random, x, z, range(random, 0.85, 1.25)) : makeBroadleaf(random, x, z, range(random, 0.9, 1.2));
    add(tree);
    collision.addCircle(x, z, range(random, 0.5, 0.75), { top: groundHeightAt(x, z) + 9, tag: 'tree' });
  }
  // Undergrowth: bushes to crouch behind, plus rocks.
  for (let i = 0; i < 120; i += 1) {
    const z = range(random, -15.5, 25.5);
    const x = range(random, -54, 54);
    if (Math.abs(x) < 4.5 && z > -6) continue;
    add(makeBush(random, x, z, range(random, 0.9, 1.5)));
  }
  for (let i = 0; i < 55; i += 1) {
    const z = range(random, -15.5, 25.5);
    const x = range(random, -52, 52);
    if (Math.abs(x) < 5) continue;
    const s = range(random, 0.8, 1.7);
    add(makeRock(random, x, z, s));
    if (s > 1.25) collision.addCircle(x, z, s * 0.7, { top: groundHeightAt(x, z) + s * 0.8, tag: 'rock' });
  }
  // Dead trees for silhouette variety.
  for (const [dx, dz] of [[-38, 8], [41, -3], [-21, 20], [17, 14]]) {
    add(makeDeadTree(random, dx, dz, range(random, 0.9, 1.2)));
    collision.addCircle(dx, dz, 0.4, { top: groundHeightAt(dx, dz) + 6, tag: 'tree' });
  }
  // The wood's own gate at its north edge, on the way to the river.
  const woodGateY = groundHeightAt(0, -16);
  const woodGate = new THREE.Group();
  const wgFrame = mesh(new THREE.BoxGeometry(4.4, 1.7, 0.12), MAT.wood, 0, 0.85, 0);
  woodGate.add(wgFrame);
  woodGate.position.set(0, woodGateY, -16);
  add(woodGate);
  const woodGateSolid = collision.addBox(0, -16, 2.2, 0.15, { top: woodGateY + 1.7, bottom: woodGateY - 0.5, tag: 'wood-gate' });
  handles.gateForest = { group: woodGate, x: 0, z: -16, open: false, baseY: woodGateY, solid: woodGateSolid };

  // ---------------------------------------------------------------- RIVER (z -52..-16)
  // The mill: a stone building on the west bank with a wheel.
  const mill = buildBuilding(collision, {
    x: -22, z: -32, width: 8, depth: 7, height: 3.6,
    wallMaterial: new THREE.MeshStandardMaterial({ color: 0x77736a, roughness: 0.96 }),
    trimMaterial: MAT.woodDark, doorSide: '+z', doorWidth: 1.6, tag: 'mill',
  });
  add(mill.group);
  const wheel = new THREE.Group();
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    const spoke = mesh(new THREE.BoxGeometry(0.09, 2.7, 0.09), MAT.woodDark, Math.cos(a) * 1.35, Math.sin(a) * 1.35, 0, false);
    spoke.rotation.z = a;
    wheel.add(spoke);
  }
  const rimGeo = new THREE.TorusGeometry(2.7, 0.09, 5, 24);
  wheel.add(new THREE.Mesh(rimGeo, MAT.woodDark));
  wheel.position.set(-16.6, -0.4, -32);
  wheel.rotation.y = Math.PI / 2;
  add(wheel);
  handles.millWheel = wheel;

  // The mill race: a stone channel where the bridge has to go.
  add(mesh(new THREE.BoxGeometry(4.6, 1.4, 26), new THREE.MeshStandardMaterial({ color: 0x5f6b63, roughness: 0.95 }), 30, -1.9, -34, false));
  // Bank rocks.
  for (let i = 0; i < 40; i += 1) {
    const z = range(random, -50, -18);
    const side = random() > 0.5 ? 1 : -1;
    const x = side * range(random, 13, 52);
    add(makeRock(random, x, z, range(random, 0.7, 1.5)));
  }
  // Reeds along the water line.
  for (let i = 0; i < 60; i += 1) {
    const z = range(random, -49, -19);
    const x = range(random, -50, 50);
    if (Math.abs(Math.abs(z + 34) - 11) > 3) continue;
    const reed = mesh(new THREE.ConeGeometry(0.05, range(random, 0.8, 1.5), 3), new THREE.MeshStandardMaterial({ color: 0x6a7a44, roughness: 0.95 }), x, groundHeightAt(x, z) + 0.5, z, false);
    add(reed);
  }
  // The bridge deck (a handle the puzzle flips from "broken" to "crossable").
  const bridge = buildBridge(30, -34, 4.4, 27);
  bridge.visible = false; // shown once the plank bundle is placed
  add(bridge);
  handles.bridge = { group: bridge, x: 30, z: -34, placed: false, solid: null };

  // A fallen log across the narrow neck at the east: a second, harder crossing.
  const logY = groundHeightAt(52, -34);
  const log = mesh(new THREE.CylinderGeometry(0.42, 0.5, 15, 7), MAT.bark, 52, logY + 0.4, -34);
  log.rotation.z = Math.PI / 2;
  add(log);
  collision.addBox(52, -34, 7.5, 0.5, { top: logY + 0.9, bottom: logY - 0.4, tag: 'log' });

  // ---------------------------------------------------------------- VILLAGE (z -92..-52)
  // The ruins are a maze, not scenery. A turkey that can walk around every obstacle in a zone is not
  // escaping anything, so Ashby Ruins is a real labyrinth: one entrance at the south, one exit at the
  // north, six dead ends, and the traps go in the dead ends because that is where a wrong guess costs
  // you. The generator is a perfect-maze backtracker, so the exit is always reachable — the difficulty
  // is finding it, not being locked out.
  // 15 x 11 cells of 3.4 m is 51 x 37.4 m. The zone runs z -92..-52, so the maze sits from -92 to
  // -54.6 with 2.6 m of clearance at the north edge for the route to the camp gate at z = -96.
  const maze = buildMaze(collision, { seed: 0x5eed1, origin: { x: -25.9, z: -92 } });
  add(maze.group);
  handles.maze = maze;

  // A second kitchen inside the labyrinth. The brief names the oven and the carving knife as the
  // things the bird escapes, and a hazard that only exists in the last 30 m means the maze has no
  // teeth: it is a navigation puzzle with nothing hunting in it. This one sits in the dead end nearest
  // the middle of the maze, so a wrong turn can end at a lit oven rather than at a wall.
  {
    const mid = maze.deadEnds
      .map((d) => ({ d, dist: Math.hypot(d.x, d.z + 73) }))
      .sort((a, b) => a.dist - b.dist)[0]?.d ?? { x: maze.entrance.x, z: maze.entrance.z };
    const oven2 = buildOven(mid.x, mid.z, Math.PI * 0.4);
    add(oven2.group);
    collision.addBox(mid.x, mid.z, 0.85, 0.6, { top: oven2.baseY + 1.3, tag: 'oven' });
    handles.ovenMaze = oven2;

    // The carving station goes one cell back toward the entrance, so the bird meets the knife before
    // it reaches the oven and learns to keep moving.
    const stationAt = { x: mid.x + 1.9, z: mid.z + 2.2 };
    const station2 = buildCarvingStation(stationAt.x, stationAt.z, Math.PI * 1.15);
    add(station2.group);
    collision.addBox(stationAt.x, stationAt.z, 0.7, 0.45, { top: station2.baseY + 1.0, tag: 'carving-station' });
    handles.carvingStationMaze = station2;
  }
  // The ruin stubs move to the margins, outside the maze footprint and clear of the eastern corridor,
  // so they read as the remains of whatever used to be here rather than as an alternative route.
  for (const [rx, rz] of [[-44, -66], [44, -74], [-44, -84], [44, -60]]) {
    const ruin = buildRuin(random, collision, rx, rz);
    add(ruin.group);
    handles.ruins.push({ ...ruin, x: rx, z: rz });
  }
  // Seal the zone around the maze.
  //
  // A 51 m maze inside a 92 m zone is bypassable: the first seal only walled z = -54.6 from the maze
  // edges to the boundary, and a flood fill at the player's capsule size still found a route north -
  // it ran south of the maze then out past x = +/-30 and up. The labyrinth has to be the only way
  // through, so this is a three-sided box: the maze's north wall extended to the zone edges, plus
  // east and west walls the full depth of the zone, plus one south wall with a gap only at the maze
  // mouth. Anything less and the player walks around the puzzle the level is built on.
  // The box runs to the terrain edge at +/-68, not the 60 first assumed: a flood fill found the route
  // at x = -62, in the 2 m between the fence and the map edge. The wall has to meet the world border
  // or it is not a wall.
  const EDGE = 68;
  // Overlap the seal a metre into the maze's own wall. Ending the fence exactly at the maze edge
  // (-25.9) left a hairline the capsule could thread: a flood fill found the route at x = -26.5.
  add(buildFence(collision, -EDGE, -54.6, -24.9, -54.6));
  add(buildFence(collision, 24.1, -54.6, EDGE, -54.6));
  add(buildFence(collision, -EDGE, -94, -EDGE, -54.6));
  add(buildFence(collision, EDGE, -94, EDGE, -54.6));
  // The south wall, broken only at the maze's entrance mouth (x = -0.4, 3.4 m wide).
  add(buildFence(collision, -EDGE, -94, -2.2, -94));
  add(buildFence(collision, 1.4, -94, EDGE, -94));
  // A broken road that stops at the maze's south wall, so the maze is on the route rather than
  // beside it: the player has to go through, not around.
  add(mesh(new THREE.BoxGeometry(6, 0.1, 10), new THREE.MeshStandardMaterial({ color: 0x54514a, roughness: 1 }), 0, groundHeightAt(0, -95) + 0.05, -95, false));
  // Rubble and dead trees, kept outside the maze bounds so nothing spawns inside a wall.
  for (let i = 0; i < 34; i += 1) {
    let x = range(random, -46, 46);
    let z = range(random, -90, -54);
    if (maze.contains(x, z)) {
      // Push it to the margin rather than skipping, so the count stays the same.
      x = x < 0 ? range(random, -46, -30) : range(random, 30, 46);
    }
    add(makeRock(random, x, z, range(random, 0.4, 1.1)));
  }
  for (const [dx, dz] of [[-34, -70], [33, -80], [-27, -88], [8, -58]]) {
    add(makeDeadTree(random, dx, dz, range(random, 1, 1.35)));
    collision.addCircle(dx, dz, 0.42, { top: groundHeightAt(dx, dz) + 6, tag: 'tree' });
  }
  // The tunnel mouth: a dark arch in the bank behind the last ruin, shut until dug.
  const tunnelY = groundHeightAt(30, -86);
  const tunnel = new THREE.Group();
  const arch = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 2.2, 14, 1, false, 0, Math.PI), new THREE.MeshStandardMaterial({ color: 0x2a241c, roughness: 1 }));
  arch.rotation.x = Math.PI / 2;
  arch.rotation.z = Math.PI / 2;
  arch.position.set(30, tunnelY + 1.1, -86);
  tunnel.add(arch);
  // The soil plug in front of it.
  const plug = mesh(new THREE.BoxGeometry(2.9, 2.3, 1.1), new THREE.MeshStandardMaterial({ color: 0x5b4a33, roughness: 1 }), 30, tunnelY + 1.0, -85.4);
  tunnel.add(plug);
  add(tunnel);
  const plugSolid = collision.addBox(30, -85.4, 1.5, 0.55, { top: tunnelY + 2.3, bottom: tunnelY - 0.5, tag: 'tunnel-plug' });
  handles.tunnel = { group: tunnel, plug, x: 30, z: -86, dug: false, baseY: tunnelY, solid: plugSolid };

  // ---------------------------------------------------------------- CAMP (z -128..-92)
  add(buildFence(collision, -30, -96, -30, -122));
  add(buildFence(collision, 30, -96, 30, -122));
  // The south wall of the camp. Without it the gate is scenery: the camp sits open along z = -96
  // and a bird can walk in at x = -15 or x = 15 without ever touching the gate the quest asks for.
  add(buildFence(collision, -30, -96, -2.5, -96));
  add(buildFence(collision, 2.5, -96, 30, -96));
  // The gate into the camp, barred until the hunters are handled.
  const campGateY = groundHeightAt(0, -96);
  const campGate = new THREE.Group();
  campGate.add(mesh(new THREE.BoxGeometry(5.0, 1.8, 0.14), MAT.woodDark, 0, 0.9, 0));
  campGate.position.set(0, campGateY, -96);
  add(campGate);
  const campGateSolid = collision.addBox(0, -96, 2.5, 0.16, { top: campGateY + 1.8, bottom: campGateY - 0.5, tag: 'camp-gate' });
  handles.gateHighway = { group: campGate, x: 0, z: -96, open: false, baseY: campGateY, solid: campGateSolid };

  const tower = buildWatchtower(collision, -12, -112);
  add(tower.group);
  handles.tower = { ...tower, x: -12, z: -112 };

  const fire = buildCampfire(2, -108);
  add(fire.group);
  const fireLight = new THREE.PointLight(0xff8a32, 2.1, 26, 2);
  fireLight.position.set(2, groundHeightAt(2, -108) + 1.1, -108);
  group.add(fireLight);
  handles.campfire = { ...fire, x: 2, z: -108, light: fireLight };
  handles.lights.push(fireLight);

  // Tents and supplies.
  add(buildTent(-8, -104, 0.3));
  add(buildTent(10, -114, -0.5));
  for (const [cx, cz] of [[-4.5, -102], [-3.6, -103.1], [7.5, -110], [8.6, -109.2], [0, -116]]) {
    add(makeCrate(cx, cz, 0.8, MAT.woodDark));
    collision.addBox(cx, cz, 0.42, 0.42, { top: groundHeightAt(cx, cz) + 0.85, tag: 'crate' });
  }
  const campTruck = buildTruck(16, -118, 0.7, 0x4a5a3a);
  add(campTruck);
  collision.addBox(16, -118, 1.2, 2.4, { top: groundHeightAt(16, -118) + 2.2, tag: 'truck' });
  handles.truckCamp = { group: campTruck, x: 16, z: -118 };

  // ---------------------------------------------------------------- HIGHWAY (z -166..-128)
  //
  // The last thing between the bird and the road. The brief asks for the oven and the carving knife
  // by name, so they are not dressing: the oven mouth is a hazard and the knives are thrown.
  //
  // The yard sits at z = -144, which is inside the highway zone but *before* the finish line at
  // z = -152. That matters: a kitchen placed past the line would be a kitchen the player wins by
  // standing in, and the oven would never get to burn anyone.
  const kitchenYard = buildKitchenYard(collision, 22, -144);
  add(kitchenYard.group);
  handles.kitchenYard = kitchenYard;

  const oven = buildOven(17.5, -146.5, Math.PI * 0.3);
  add(oven.group);
  collision.addBox(17.5, -146.5, 1.1, 0.75, { top: oven.baseY + 1.3, tag: 'oven' });
  handles.oven = oven;

  const carvingStation = buildCarvingStation(26.5, -141.5, Math.PI * 1.1);
  add(carvingStation.group);
  collision.addBox(26.5, -141.5, 0.8, 0.5, { top: carvingStation.baseY + 1.0, tag: 'carving-station' });
  handles.carvingStation = carvingStation;

  // The last fence before the road: broken open on the west, which is where the truck stands.
  add(buildFence(collision, -52, -132, -14, -132));
  add(buildFence(collision, 8, -132, 52, -132));
  const road = mesh(new THREE.BoxGeometry(120, 0.12, 14), new THREE.MeshStandardMaterial({ color: 0x2e2e2c, roughness: 0.98 }), 0, groundHeightAt(0, -152) + 0.06, -152, false);
  add(road);
  // Centre line and edge lines.
  for (let i = 0; i < 14; i += 1) {
    const lz = -159 + i * 1.0;
    add(mesh(new THREE.BoxGeometry(0.22, 0.02, 0.62), new THREE.MeshStandardMaterial({ color: 0xd8c66a, roughness: 0.7 }), 0, groundHeightAt(0, lz) + 0.14, lz, false));
  }
  const truck = buildTruck(-4, -150, Math.PI / 2 + 0.08, 0x8a3020);
  add(truck);
  collision.addBox(-4, -150, 2.4, 1.2, { top: groundHeightAt(-4, -150) + 2.2, tag: 'truck' });
  handles.truckHighway = { group: truck, x: -4, z: -150 };
  add(buildMailbox(9.5, -145));
  add(buildSign(-14, -142, 0));
  // Roadside posts.
  for (let i = 0; i < 16; i += 1) {
    const pz = -160 + i * 0.9;
    add(mesh(new THREE.BoxGeometry(0.08, 0.9, 0.08), MAT.woodDark, 8.2, groundHeightAt(8.2, pz) + 0.45, pz, false));
  }
  // Treeline beyond the road, so the world does not end at the tarmac.
  for (let i = 0; i < 46; i += 1) {
    const x = range(random, -70, 70);
    const z = range(random, -170, -160);
    add(random() > 0.5 ? makeConifer(random, x, z, 1.1) : makeBroadleaf(random, x, z, 1.05));
  }
  // Camp boundary trees.
  for (let i = 0; i < 40; i += 1) {
    const x = range(random, -60, 60);
    const z = range(random, -130, -124);
    if (Math.abs(x) < 6) continue;
    add(makeConifer(random, x, z, range(random, 0.9, 1.3)));
  }

  // ---------------------------------------------------------------- HIDING SPOTS
  // Bushes and crates the player can actually hide inside get a marker the HUD understands.
  const hidePoints = [
    { x: -9.2, z: 54.4, kind: 'crate' },
    { x: 12.2, z: 51.2, kind: 'crate' },
    { x: -6.5, z: 58, kind: 'trough' },
    { x: -22, z: 52, kind: 'coop' },
    { x: 8, z: 57, kind: 'shed' },
    { x: 15, z: 44, kind: 'barn' },
  ];
  // Forest bush hides, placed clear of trunks.
  const bushHides = [];
  for (let i = 0; i < 90 && bushHides.length < 14; i += 1) {
    const x = range(random, -46, 46);
    const z = range(random, -14, 24);
    if (Math.abs(x) < 8) continue;
    let ok = true;
    for (const t of forestTrees) if ((t.x - x) ** 2 + (t.z - z) ** 2 < 9) ok = false;
    if (!ok) continue;
    bushHides.push({ x, z, kind: 'bush' });
    add(makeBush(random, x, z, 1.75));
  }
  handles.hidingSpots = [...hidePoints, ...bushHides];

  return { group, handles, colliders };
}
