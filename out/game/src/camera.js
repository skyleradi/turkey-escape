// Third-person camera: an orbit that follows the bird, pulls in when a wall or a tree would sit
// between camera and player, and shakes on a hit. Yaw and pitch are driven by the mouse; the
// position is smoothed but the aim point is not, so the bird never swims in the frame.
import * as THREE from '../vendor/three.module.min.js';
import { MOVE } from './config.js';

const MIN_DISTANCE = 2.4;
const MAX_DISTANCE = 8.6;
const DEFAULT_DISTANCE = 4.3;
const MIN_PITCH = -0.62;
const MAX_PITCH = 1.02;

export function createCameraRig(camera) {
  const state = {
    yaw: Math.PI,
    pitch: 0.24,
    distance: DEFAULT_DISTANCE,
    wantDistance: DEFAULT_DISTANCE,
    smooth: new THREE.Vector3(),
    aim: new THREE.Vector3(),
    shake: 0,
    shakeTime: 0,
    initialized: false,
    colliders: [],
  };

  const ray = new THREE.Raycaster();
  const dir = new THREE.Vector3();
  const target = new THREE.Vector3();
  const desired = new THREE.Vector3();

  /** A short list of box/sphere colliders the camera must not pass through. */
  function setColliders(list) {
    state.colliders = list;
  }

  function shake(amount) {
    state.shake = Math.max(state.shake, amount);
    state.shakeTime = 0.42;
  }

  function update(dt, playerPos, look, wheel, crouching) {
    state.yaw += look.yaw;
    state.pitch = Math.min(MAX_PITCH, Math.max(MIN_PITCH, state.pitch + look.pitch));
    if (wheel) state.wantDistance = Math.min(MAX_DISTANCE, Math.max(MIN_DISTANCE, state.wantDistance + wheel * 0.62));
    // Crouching and sneaking tuck the camera closer to the ground.
    const wanted = state.wantDistance * (crouching ? 0.82 : 1);
    state.distance += (wanted - state.distance) * Math.min(1, dt * 6.5);

    // Aim at the bird's back, a little above the body, and lead it slightly when running.
    target.set(playerPos.x, playerPos.y + 1.06, playerPos.z);

    // The camera sits behind the aim along the orbit, pulled in by whatever is in the way.
    const cosPitch = Math.cos(state.pitch);
    dir.set(
      Math.sin(state.yaw) * cosPitch,
      Math.sin(state.pitch),
      Math.cos(state.yaw) * cosPitch,
    ).normalize();

    let distance = state.distance;
    if (state.colliders.length > 0) {
      ray.set(target, dir);
      ray.far = distance + 0.4;
      const hits = ray.intersectObjects(state.colliders, false);
      if (hits.length > 0) {
        distance = Math.max(MIN_DISTANCE * 0.72, hits[0].distance - 0.34);
      }
    }

    desired.copy(target).addScaledVector(dir, distance);
    // Never let the camera sink under the ground.
    const floor = playerPos.y + 0.55;
    if (desired.y < floor) desired.y = floor;

    if (!state.initialized) {
      state.smooth.copy(desired);
      state.aim.copy(target);
      state.initialized = true;
    } else {
      const k = Math.min(1, dt * 9.5);
      state.smooth.lerp(desired, k);
      state.aim.lerp(target, Math.min(1, dt * 16));
    }

    camera.position.copy(state.smooth);
    if (state.shakeTime > 0) {
      state.shakeTime -= dt;
      const falloff = Math.max(0, state.shakeTime / 0.42);
      const amount = state.shake * falloff * falloff;
      camera.position.x += (Math.sin(state.shakeTime * 97) * 0.5 + Math.sin(state.shakeTime * 41)) * amount;
      camera.position.y += Math.cos(state.shakeTime * 83) * amount * 0.7;
      camera.position.z += Math.sin(state.shakeTime * 61) * amount * 0.5;
      if (state.shakeTime <= 0) state.shake = 0;
    }
    camera.lookAt(state.aim);
  }

  /** Point the camera down the valley at a heading (used by the title screen and respawns). */
  function faceHeading(yaw) {
    state.yaw = yaw;
    state.initialized = false;
  }

  return {
    state,
    update,
    shake,
    setColliders,
    faceHeading,
    reset() {
      state.yaw = Math.PI;
      state.pitch = 0.24;
      state.distance = DEFAULT_DISTANCE;
      state.wantDistance = DEFAULT_DISTANCE;
      state.initialized = false;
      state.shake = 0;
      state.shakeTime = 0;
    },
  };
}

export { MOVE };
