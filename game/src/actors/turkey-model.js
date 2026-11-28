// The turkey: an articulated rig built from primitives, not a sphere on legs. It has a plump
// feathered body, a fanned tail, two wings, a neck that cranes, a head with a wattle and a snood,
// and two legs with thighs, shanks and three-toed feet. Every joint that animation needs is a
// named Group, so animators rotate groups rather than rebuild meshes.
//
// Local space: +Z is forward (the beak end), +Y up. One unit is one metre.
import * as THREE from '../../vendor/three.module.min.js';

const FEATHER_DARK = 0x4a2f22;
const FEATHER_MID = 0x7a4a30;
const FEATHER_LIGHT = 0xa87a4e;
const WATTLE = 0xc0392b;
const BEAK = 0xe0b46a;
const LEG = 0xd8a15e;

function featherMaterial(color, roughness = 0.86) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.04, flatShading: true });
}

/** One tail feather: a tapered blade, rotated out to the fan angle. */
function tailFeather(angle, length, color) {
  const shape = new THREE.ConeGeometry(0.062, length, 4, 1);
  shape.translate(0, length / 2, 0);
  shape.scale(1, 1, 0.34);
  const mesh = new THREE.Mesh(shape, featherMaterial(color));
  mesh.rotation.z = angle;
  mesh.castShadow = true;
  return mesh;
}

/** A wing: a flattened, tapered plate that can be rotated at the shoulder. */
function buildWing(side) {
  const pivot = new THREE.Group();
  pivot.name = side > 0 ? 'wing-left' : 'wing-right';
  const shape = new THREE.SphereGeometry(0.3, 8, 6);
  shape.scale(0.28, 0.9, 1.5);
  shape.translate(0, -0.16, 0.06);
  const mesh = new THREE.Mesh(shape, featherMaterial(FEATHER_MID));
  mesh.castShadow = true;
  pivot.add(mesh);
  // Primary feathers hanging off the trailing edge.
  for (let i = 0; i < 4; i += 1) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.44 - i * 0.05, 4), featherMaterial(FEATHER_DARK));
    f.rotation.x = Math.PI * 0.5;
    f.rotation.z = 0.16 * (i - 1.5);
    f.position.set(0, -0.1 - i * 0.02, -0.2 - i * 0.07);
    pivot.add(f);
  }
  pivot.position.set(side * 0.34, 0.62, -0.02);
  pivot.rotation.z = side * 0.22;
  pivot.scale.x = side;
  return pivot;
}

/** One leg: thigh, shank, foot. The whole leg hangs from a hip group. */
function buildLeg(side) {
  const hip = new THREE.Group();
  hip.name = side > 0 ? 'leg-left' : 'leg-right';
  const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.062, 0.3, 6), featherMaterial(FEATHER_MID));
  thigh.position.y = -0.15;
  thigh.castShadow = true;
  hip.add(thigh);

  const shankPivot = new THREE.Group();
  shankPivot.name = side > 0 ? 'shank-left' : 'shank-right';
  shankPivot.position.y = -0.3;
  const shank = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.026, 0.34, 5), new THREE.MeshStandardMaterial({ color: LEG, roughness: 0.7 }));
  shank.position.y = -0.17;
  shank.castShadow = true;
  shankPivot.add(shank);

  const foot = new THREE.Group();
  foot.position.y = -0.34;
  for (let i = -1; i <= 1; i += 1) {
    const toe = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.008, 0.17, 4), new THREE.MeshStandardMaterial({ color: LEG, roughness: 0.7 }));
    toe.rotation.x = Math.PI * 0.5;
    toe.rotation.z = i * 0.42;
    toe.position.set(i * 0.045, 0.005, 0.075);
    toe.castShadow = true;
    foot.add(toe);
  }
  const heel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.008, 0.1, 4), new THREE.MeshStandardMaterial({ color: LEG, roughness: 0.7 }));
  heel.rotation.x = Math.PI * 0.5;
  heel.position.set(0, 0.005, -0.06);
  foot.add(heel);
  shankPivot.add(foot);

  hip.add(shankPivot);
  hip.position.set(side * 0.14, 0.44, 0);
  // Keep a handle to the joints the animator needs.
  hip.userData.shank = shankPivot;
  hip.userData.foot = foot;
  return hip;
}

/** Build the whole bird. Returns the root group with named joints on `root.userData`. */
export function createTurkey() {
  const root = new THREE.Group();
  root.name = 'turkey';

  // Body: an egg, wider at the breast, tapering to the tail.
  const bodyGeo = new THREE.SphereGeometry(0.5, 14, 11);
  bodyGeo.scale(0.92, 1.0, 1.28);
  bodyGeo.translate(0, 0, -0.06);
  const body = new THREE.Mesh(bodyGeo, featherMaterial(FEATHER_MID));
  body.castShadow = true;
  body.receiveShadow = true;
  root.add(body);

  // Breast plumage: lighter feathers on the front, a few overlapping shells.
  for (let i = 0; i < 5; i += 1) {
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.2 - i * 0.022, 8, 6), featherMaterial(FEATHER_LIGHT));
    shell.scale.set(1.05, 0.66, 0.5);
    shell.position.set(Math.sin(i * 1.7) * 0.12, 0.02 + i * 0.1, 0.34 - i * 0.03);
    shell.castShadow = true;
    root.add(shell);
  }

  // Tail: a fan of 9 blades on a pivot so it can snap open and shut.
  const tail = new THREE.Group();
  tail.name = 'tail';
  tail.position.set(0, 0.34, -0.48);
  const fan = [-0.95, -0.72, -0.48, -0.24, 0, 0.24, 0.48, 0.72, 0.95];
  for (let i = 0; i < fan.length; i += 1) {
    const len = 0.92 - Math.abs(fan[i]) * 0.2;
    const feather = tailFeather(fan[i], len, i % 2 === 0 ? FEATHER_DARK : FEATHER_MID);
    feather.rotation.x = -0.34 - Math.abs(fan[i]) * 0.1;
    tail.add(feather);
  }
  root.add(tail);

  // Neck: two tapered segments so it can crane and retract.
  const neck = new THREE.Group();
  neck.name = 'neck';
  neck.position.set(0, 0.42, 0.28);
  const neckLow = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.17, 0.24, 8), featherMaterial(FEATHER_MID));
  neckLow.position.y = 0.1;
  neckLow.castShadow = true;
  neck.add(neckLow);

  const head = new THREE.Group();
  head.name = 'head';
  head.position.y = 0.26;
  const neckHigh = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.115, 0.22, 8), featherMaterial(FEATHER_DARK));
  neckHigh.position.y = -0.04;
  neckHigh.castShadow = true;
  head.add(neckHigh);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), new THREE.MeshStandardMaterial({ color: 0x8fa8bd, roughness: 0.55, flatShading: true }));
  skull.scale.set(0.9, 1.0, 1.15);
  skull.position.set(0, 0.08, 0.02);
  skull.castShadow = true;
  head.add(skull);

  // Beak: a short cone plus a hooked tip.
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.16, 5), new THREE.MeshStandardMaterial({ color: BEAK, roughness: 0.5 }));
  beak.rotation.x = Math.PI * 0.5;
  beak.position.set(0, 0.07, 0.16);
  beak.castShadow = true;
  head.add(beak);

  // Snood: the fleshy flap over the beak.
  const snood = new THREE.Mesh(new THREE.SphereGeometry(0.038, 6, 5), new THREE.MeshStandardMaterial({ color: WATTLE, roughness: 0.45 }));
  snood.scale.set(0.7, 1.5, 0.7);
  snood.position.set(0, 0.115, 0.15);
  head.add(snood);

  // Wattle: the throat flap.
  const wattle = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 5), new THREE.MeshStandardMaterial({ color: WATTLE, roughness: 0.42 }));
  wattle.scale.set(0.75, 1.35, 0.75);
  wattle.position.set(0, -0.03, 0.11);
  wattle.castShadow = true;
  head.add(wattle);

  // Eyes.
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.019, 6, 5), new THREE.MeshBasicMaterial({ color: 0x120d0a }));
    eye.position.set(side * 0.062, 0.105, 0.075);
    head.add(eye);
  }

  neck.add(head);
  root.add(neck);

  const wingLeft = buildWing(1);
  const wingRight = buildWing(-1);
  root.add(wingLeft, wingRight);

  const legLeft = buildLeg(1);
  const legRight = buildLeg(-1);
  root.add(legLeft, legRight);

  // Feet sit at y=0 on the root by design, so the root's Y is the ground contact.
  root.userData = {
    body,
    tail,
    neck,
    head,
    wingLeft,
    wingRight,
    legLeft,
    legRight,
    // Animation state the rigger writes each frame.
    phase: 0,
    crouch: 0,
    flinch: 0,
  };
  return root;
}
