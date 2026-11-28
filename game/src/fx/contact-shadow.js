// A contact shadow: the soft dark pool directly under a character. Real shadow maps give the
// silhouette, but a bird standing on grass needs the small, tight darkness at its feet or it reads
// as pasted onto the ground. One textured quad, drawn just above the terrain, following the actor.
import * as THREE from '../../vendor/three.module.min.js';
import { groundHeightAt } from '../world/zones.js';

/** A radial gradient painted once and shared by every contact shadow in the game. */
let sharedTexture = null;
function contactTexture() {
  if (sharedTexture) return sharedTexture;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(0,0,0,0.62)');
  gradient.addColorStop(0.45, 'rgba(0,0,0,0.34)');
  gradient.addColorStop(0.75, 'rgba(0,0,0,0.1)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  sharedTexture = new THREE.CanvasTexture(canvas);
  return sharedTexture;
}

/**
 * Attach a contact shadow to an actor. `radius` is in metres; the quad is drawn at y = ground + a
 * few millimetres so it never z-fights the terrain.
 */
export function createContactShadow(scene, radius = 0.55) {
  const geometry = new THREE.PlaneGeometry(radius * 2.6, radius * 2.6);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({
    map: contactTexture(),
    transparent: true,
    depthWrite: false,
    opacity: 0.85,
    // Drawn after the ground but before the actors, so it never covers the bird's own feet.
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;
  scene.add(mesh);

  /** Follow an actor: position on the ground, and fade out as it leaves the floor. */
  function update(pos, airborne = 0) {
    const ground = groundHeightAt(pos.x, pos.z);
    mesh.position.set(pos.x, ground + 0.02, pos.z);
    // The higher the actor, the wider and fainter the pool.
    const lift = Math.max(0, pos.y - ground);
    const spread = 1 + lift * 0.32;
    mesh.scale.set(spread, 1, spread);
    material.opacity = Math.max(0.08, 0.85 - lift * 0.3 - airborne * 0.2);
  }

  function setVisible(on) {
    mesh.visible = on;
  }

  return { mesh, update, setVisible, material };
}
