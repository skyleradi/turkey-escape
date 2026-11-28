// Hunter traps: a sprung steel jaw on the trail. Walk into one and it hurts and holds you for a
// moment; disarm it with a pick and it gives up a scrap of metal.
import * as THREE from '../../vendor/three.module.min.js';
import { groundHeightAt } from '../world/zones.js';

export function createTrap(x, z) {
  const group = new THREE.Group();
  const y = groundHeightAt(x, z);
  const steel = new THREE.MeshStandardMaterial({ color: 0x6b6f72, roughness: 0.55, metalness: 0.6 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.07, 10), steel);
  base.position.y = 0.04;
  group.add(base);
  // Two jaws, hinged, closed until sprung.
  const jaws = [];
  for (const side of [-1, 1]) {
    const jaw = new THREE.Group();
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.045, 5, 10, Math.PI), steel);
    arc.rotation.x = -Math.PI / 2;
    jaw.add(arc);
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 4) * Math.PI;
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.13, 4), steel);
      tooth.position.set(Math.cos(a) * 0.34, 0.07, Math.sin(a) * 0.34);
      jaw.add(tooth);
    }
    jaw.position.y = 0.06;
    jaw.rotation.z = side * 0.42;
    group.add(jaw);
    jaws.push(jaw);
  }
  // The chain and stake.
  const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 4), steel);
  chain.rotation.z = Math.PI / 2;
  chain.position.set(0.5, 0.05, 0);
  group.add(chain);

  group.position.set(x, y, z);
  group.rotation.y = Math.random() * Math.PI;

  return {
    x, z, y, group, jaws,
    sprung: false,
    disarmed: false,
    radius: 0.75,
    /** Spring the trap: returns true if it was armed and caught something. */
    spring() {
      if (this.sprung || this.disarmed) return false;
      this.sprung = true;
      for (let i = 0; i < jaws.length; i += 1) jaws[i].rotation.z = (i === 0 ? 1 : -1) * 0.06;
      return true;
    },
    disarm() {
      this.disarmed = true;
      this.sprung = false;
      for (let i = 0; i < jaws.length; i += 1) jaws[i].rotation.z = (i === 0 ? 1 : -1) * 1.15;
      return true;
    },
    reset() {
      this.sprung = false;
      this.disarmed = false;
      for (let i = 0; i < jaws.length; i += 1) jaws[i].rotation.z = (i === 0 ? 1 : -1) * 0.42;
    },
  };
}

/**
 * The traps the hunters left on the trails, in the wood and the ruins.
 *
 * `maze` is optional: when the ruin maze exists, its six dead ends each get a trap, which is what
 * makes a wrong turn in the labyrinth cost something. The four trail traps in the wood stay where
 * they were — an open-zone trap teaches the mechanic before the maze punishes a wrong guess.
 */
export function placeTraps(maze = null) {
  const spots = [
    [12.5, 6.5], [-15.5, 3.0], [27.0, -8.0], [-32.0, 10.5],
  ];
  const traps = spots.map(([x, z]) => createTrap(x, z));

  // Dead-end traps, one per dead end. Offset a little from the cell centre so the X on the map is not
  // hidden under the wall corner, and skipped if a dead end somehow sits on the entrance cell.
  for (const dead of maze?.deadEnds ?? []) {
    const onEntrance = Math.hypot(dead.x - (maze?.entrance?.x ?? 0), dead.z - (maze?.entrance?.z ?? 0)) < 3;
    const onExit = Math.hypot(dead.x - (maze?.exit?.x ?? 0), dead.z - (maze?.exit?.z ?? 0)) < 3;
    if (onEntrance || onExit) continue;
    traps.push(createTrap(dead.x, dead.z));
  }

  return traps;
}
