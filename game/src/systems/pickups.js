// Pickups in the world: corn, wood, stone, rope, cloth, metal, herb, feathers and the odd key.
// Each one is a small mesh that bobs and turns, plus a collider-free trigger the player walks over.
import * as THREE from '../../vendor/three.module.min.js';
import { groundHeightAt } from '../world/zones.js';
import { range, rangeInt } from '../world/random.js';

const LOOK = {
  corn: { color: 0xd9a833, geometry: () => new THREE.ConeGeometry(0.13, 0.42, 7) },
  wood: { color: 0x7a5a34, geometry: () => new THREE.BoxGeometry(0.13, 0.7, 0.13) },
  stone: { color: 0x777369, geometry: () => new THREE.IcosahedronGeometry(0.16, 0) },
  rope: { color: 0xb39a6b, geometry: () => new THREE.TorusGeometry(0.14, 0.045, 5, 10) },
  cloth: { color: 0x9d4038, geometry: () => new THREE.BoxGeometry(0.3, 0.2, 0.06) },
  metal: { color: 0x8d949a, geometry: () => new THREE.BoxGeometry(0.2, 0.06, 0.32) },
  herb: { color: 0x5d8b3a, geometry: () => new THREE.ConeGeometry(0.1, 0.34, 5) },
  feather: { color: 0x6b4a33, geometry: () => new THREE.ConeGeometry(0.06, 0.38, 4) },
  bone: { color: 0xdad2bd, geometry: () => new THREE.CylinderGeometry(0.025, 0.045, 0.42, 5) },
  key: { color: 0xc9a227, geometry: () => new THREE.BoxGeometry(0.07, 0.07, 0.3) },
};

/**
 * Spawn one pickup. `id` picks the look; `amount` how many it is worth. The mesh is added to the
 * returned group so the caller can put it in the scene, and `item.mesh` is what the game animates.
 */
export function createPickup(id, x, z, amount = 1, yOverride = null) {
  const group = new THREE.Group();
  const look = LOOK[id] ?? LOOK.stone;
  const material = new THREE.MeshStandardMaterial({ color: look.color, roughness: 0.7, emissive: new THREE.Color(look.color).multiplyScalar(0.16) });
  const mesh = new THREE.Mesh(look.geometry(), material);
  const y = yOverride ?? groundHeightAt(x, z) + 0.52;
  mesh.position.y = 0.24;
  mesh.castShadow = true;
  group.add(mesh);

  // A faint ring on the ground marks it as takeable without a HUD marker on every twig.
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.26, 0.34, 12), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = -0.46;
  group.add(ring);

  group.position.set(x, y, z);
  return {
    id,
    amount,
    x,
    z,
    baseY: y,
    mesh: group,
    spin: Math.random() * Math.PI * 2,
    taken: false,
    radius: 1.05,
  };
}

/**
 * Scatter the pickups a playthrough needs. The counts are tuned so the crafting list is reachable
 * but not free: you have to walk the whole valley to finish every recipe.
 */
export function scatterPickups(random) {
  const pickups = [];
  const push = (id, x, z, amount = 1) => {
    const p = createPickup(id, x, z, amount);
    pickups.push(p);
    return p;
  };

  // --- Inside the pen. The latch is wired shut and the hint says "something metal would pry it",
  // so the metal has to be within reach of a bird that cannot leave yet: scrap wire off the pen
  // itself, and a stone to strike it against. Without these two the run is a soft-lock — the pen
  // gate needs a pick (metal + stone) or the barn key, and both used to spawn outside the wire.
  push('metal', 1.5, 50.8, 1);
  push('stone', -1.6, 53.2, 1);

  // --- Farmyard: corn in the coop, metal at the tractor, rope by the barn, cloth on the line.
  push('corn', -25.2, 50.4, 2);
  push('corn', -27.4, 53.6, 1);
  push('corn', 11.4, 43.2, 1);
  push('metal', 9.0, 48.2, 1);
  push('metal', 20.6, 41.4, 1);
  push('rope', 12.8, 46.2, 1);
  push('rope', -23.5, 55.0, 1);
  push('cloth', -6.0, 62.0, 1);
  push('cloth', 7.2, 55.6, 1);
  push('wood', 2.2, 60.4, 2);
  push('stone', -12.4, 57.2, 1);
  push('feather', 1.4, 55.2, 2);
  push('feather', -2.2, 49.4, 1);
  // The barn key: on the nail inside the shed, found by exploring.
  const key = push('key', 8.0, 55.6, 1);
  key.unique = true;

  // --- Wood: the forest floor. Resources thin out as you go north.
  const woodSpots = [[-18, 12], [-26, 2], [22, 18], [34, 6], [-12, -6], [16, -10], [-38, 14], [42, -12], [-30, -2], [28, 20]];
  for (const [x, z] of woodSpots) push('wood', x, z, rangeInt(random, 1, 2));
  const herbSpots = [[-24, 16], [30, -2], [-40, 4], [12, -14], [38, 12], [-16, -13]];
  for (const [x, z] of herbSpots) push('herb', x, z, 1);
  const stoneSpots = [[-34, 8], [44, 2], [-8, -12], [20, 8], [-46, 18]];
  for (const [x, z] of stoneSpots) push('stone', x, z, 1);
  push('cloth', -20, 6, 1);
  push('rope', 24, 12, 1);
  push('bone', -28, -8, 1);
  push('bone', 36, -14, 1);

  // --- River: rope and stone on the banks, a metal off the mill wheel.
  for (const [x, z] of [[-14, -22], [8, -26], [44, -30], [-38, -44], [18, -46]]) push('rope', x, z, 1);
  for (const [x, z] of [[-10, -30], [40, -40], [-30, -48], [26, -20]]) push('stone', x, z, 1);
  push('metal', -15.2, -30.4, 1);
  push('wood', 34, -22, 2);
  push('wood', 26, -46, 2);

  // --- Ruins: cloth, metal, bones, and the hunters' traps.
  for (const [x, z] of [[-19, -65], [13, -73], [-7, -83], [25, -61], [2, -70]]) push('cloth', x, z, 1);
  for (const [x, z] of [[-22, -68], [15, -76], [27, -64]]) push('metal', x, z, 1);
  for (const [x, z] of [[-9, -86], [6, -62], [20, -88]]) push('bone', x, z, 1);
  push('herb', -24, -78, 1);
  push('corn', 10, -80, 1);
  push('wood', -4, -90, 2);

  // --- Camp: the truck key on the table, corn in a crate, metal by the truck.
  const truckKey = push('key', 1.2, -115.4, 1);
  truckKey.unique = true;
  truckKey.kind = 'truckKey';
  push('corn', -4.0, -101.2, 2);
  push('metal', 14.4, -116.0, 1);
  push('rope', 9.4, -111.0, 1);
  push('cloth', -7.6, -103.0, 1);

  return pickups;
}

export { LOOK, range };
