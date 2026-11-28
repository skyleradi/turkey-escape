// The ground: one vertex-coloured mesh for the whole valley, plus the water sheet, the outer land
// that keeps the horizon from being a void, and the grass tufts that give the farm its nap.
//
// Colour is baked per vertex from the same height function the player walks on, so what you see and
// what you stand on can never disagree.
import * as THREE from '../../vendor/three.module.min.js';
import { groundHeightAt, halfWidthAt, zoneAt } from './zones.js';
import { range } from './random.js';
import { groundMaps, waterTexture } from './textures.js';

const SEGMENTS_Z = 200;
const SEGMENTS_X = 104;

/** The ground colour at a point: zone palette, darkened in hollows, lightened on crests. */
function colorAt(x, z, h) {
  const zone = zoneAt(z);
  const color = new THREE.Color(zone.ground);
  const edge = Math.min(1, Math.abs(x) / Math.max(1, halfWidthAt(z)));
  color.offsetHSL(0, -0.07 * edge, 0.05 * edge);
  color.offsetHSL(0, 0, h * 0.03);
  // The riverbank is wet gravel.
  const dRiver = Math.abs(z + 34);
  if (dRiver < 15) {
    color.lerp(new THREE.Color(0x6a6a5c), (1 - dRiver / 15) * 0.72);
  }
  // Trodden dirt across the farmyard.
  if (z > 34 && z < 66 && Math.abs(x) < 30) {
    color.lerp(new THREE.Color(0x7a6647), 0.4);
  }
  // The road at the far end.
  if (z < -140) color.lerp(new THREE.Color(0x3a3a3a), 0.82);
  // A dust track down the middle of the wood, so the trail reads.
  if (z < 26 && z > -16 && Math.abs(x) < 3.4) {
    color.lerp(new THREE.Color(0x6d5c40), 0.5);
  }
  return color;
}

/** Build the ground mesh. */
function buildGroundMesh(random) {
  const zStart = 82;
  const zEnd = -172;
  const positions = [];
  const colors = [];
  const indices = [];

  for (let iz = 0; iz <= SEGMENTS_Z; iz += 1) {
    const t = iz / SEGMENTS_Z;
    const z = zStart + (zEnd - zStart) * t;
    const half = halfWidthAt(z);
    for (let ix = 0; ix <= SEGMENTS_X; ix += 1) {
      const u = ix / SEGMENTS_X;
      const x = (u * 2 - 1) * half;
      const h = groundHeightAt(x, z);
      positions.push(x, h, z);
      const c = colorAt(x, z, h);
      colors.push(c.r, c.g, c.b);
    }
  }

  const row = SEGMENTS_X + 1;
  for (let iz = 0; iz < SEGMENTS_Z; iz += 1) {
    for (let ix = 0; ix < SEGMENTS_X; ix += 1) {
      const a = iz * row + ix;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  // The texture multiplies the baked vertex colour: the zone palette stays, but the ground gains
  // the mottling and grain that a flat colour never has.
  // A standard material, not Lambert: the ground is the largest surface in every frame, and it is
  // the one that has to answer the sun. Lambert has no specular term at all, so a grazing sun slides
  // over the field without catching the grass, which is most of why a lit plane reads as flat.
  const maps = groundMaps(random);
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: maps.map,
    normalMap: maps.normalMap,
    roughnessMap: maps.roughnessMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 1,
    metalness: 0,
    // A touch of sheen where the grass is wet, without lifting the whole field.
    envMapIntensity: 0.35,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return mesh;
}

/** A wide skirt beyond the playable valley so the horizon is land, not a void. */
function buildOuterLand() {
  const geometry = new THREE.PlaneGeometry(1600, 1600, 1, 1);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.MeshLambertMaterial({ color: 0x46512f });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(0, -3.2, -44);
  mesh.receiveShadow = false;
  mesh.name = 'outer-land';
  return mesh;
}

/** The water sheet in the river channel. */
function buildWater(random) {
  const geometry = new THREE.PlaneGeometry(320, 34, 1, 1);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.MeshPhongMaterial({
    color: 0x31485a,
    transparent: true,
    opacity: 0.86,
    shininess: 96,
    specular: 0x9fc4d8,
    normalMap: waterTexture(random),
    normalScale: new THREE.Vector2(0.55, 0.55),
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(0, -1.5, -34);
  mesh.name = 'water';
  return mesh;
}

/**
 * Grass tufts: instanced crossed quads, tinted by zone, that sway in the wind. Instanced so the
 * whole valley's grass is one draw call. Each clump is three thin blades, not one wide card: a
 * single quad at this scale reads as a floating slab, three narrow ones read as grass.
 */
function buildGrass(random) {
  const COUNT = 14000;
  const geometry = new THREE.BufferGeometry();
  const verts = [];
  const uvs = [];
  const indices = [];
  // Three narrow blades per clump, each a tapered triangle pair.
  const BLADES = 3;
  for (let blade = 0; blade < BLADES; blade += 1) {
    const a = (blade / BLADES) * Math.PI + 0.4;
    const w = 0.035;
    const dx = Math.cos(a) * w;
    const dz = Math.sin(a) * w;
    const lean = (blade - 1) * 0.05;
    const base = blade * 4;
    verts.push(
      -dx, 0, -dz,
      dx, 0, dz,
      dx * 0.35 + lean, 0.34, dz * 0.35 + lean,
      -dx * 0.35 + lean, 0.34, -dz * 0.35 + lean,
    );
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const material = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.InstancedMesh(geometry, material, COUNT);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const data = [];
  let placed = 0;
  for (let attempt = 0; attempt < COUNT * 4 && placed < COUNT; attempt += 1) {
    const z = range(random, -168, 78);
    const half = halfWidthAt(z) * 0.96;
    const x = range(random, -half, half);
    // No grass on the road, in the water, or in the yard's trodden middle.
    if (z < -140 && Math.abs(x) < 9) continue;
    if (Math.abs(z + 34) < 12) continue;
    if (z > 36 && z < 64 && Math.abs(x) < 26) continue;
    const rotation = random() * Math.PI;
    dummy.position.set(x, groundHeightAt(x, z), z);
    dummy.rotation.set(0, rotation, 0);
    const scale = range(random, 0.75, 1.45);
    dummy.scale.set(scale, scale * range(random, 0.7, 1.5), scale);
    dummy.updateMatrix();
    mesh.setMatrixAt(placed, dummy.matrix);
    const zone = zoneAt(z);
    color.set(zone.grass);
    color.offsetHSL(range(random, -0.02, 0.02), range(random, -0.1, 0.1), range(random, -0.1, 0.1));
    mesh.setColorAt(placed, color);
    data.push({ x, z, rotation, phase: random() * Math.PI * 2, height: scale });
    placed += 1;
  }
  mesh.count = placed;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.name = 'grass';
  return { mesh, data };
}

/**
 * Build the terrain and everything that belongs to the ground. Returns the meshes plus an update
 * that sways the grass and scrolls the water.
 */
export function createTerrain(scene, random) {
  const group = new THREE.Group();
  group.name = 'terrain-group';

  const ground = buildGroundMesh(random);
  group.add(ground);
  group.add(buildOuterLand());
  const water = buildWater(random);
  group.add(water);
  const grass = buildGrass(random);
  group.add(grass.mesh);

  scene.add(group);

  const dummy = new THREE.Object3D();
  let windTime = 0;

  function update(dt, time) {
    windTime += dt;
    // Sway the grass. The blade geometry has its base at y=0, so the instance transform is just
    // position + a small lean; nothing here moves the blade off the ground.
    const mesh = grass.mesh;
    const count = mesh.count;
    for (let i = 0; i < count; i += 1) {
      const d = grass.data[i];
      dummy.position.set(d.x, groundHeightAt(d.x, d.z), d.z);
      dummy.rotation.y = d.rotation;
      const sway = Math.sin(windTime * 1.6 + d.phase) * 0.11 + Math.sin(windTime * 3.7 + d.phase * 1.7) * 0.05;
      dummy.rotation.z = sway;
      dummy.rotation.x = sway * 0.45;
      const s = d.height;
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    // Water shimmer.
    water.material.opacity = 0.82 + Math.sin(time * 0.9) * 0.04;
  }

  return { group, ground, water, grass, update };
}

export { colorAt };
