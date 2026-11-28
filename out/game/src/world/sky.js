// Sky, sun, fog and the day fading toward dusk as the turkey gets closer to the road. One
// directional light plus a hemisphere fill does the whole mood; the palette is Thanksgiving: low
// gold sun, burnt-orange afterglow, cold blue shadow.
import * as THREE from '../../vendor/three.module.min.js';
import { range } from './random.js';

export function createSky(scene, random) {
  const group = new THREE.Group();
  group.name = 'sky';

  // A large inverted sphere with a vertical gradient: warm at the horizon, cold overhead.
  const geometry = new THREE.SphereGeometry(760, 28, 18);
  const colors = [];
  const position = geometry.attributes.position;
  const top = new THREE.Color(0x2b4363);
  const mid = new THREE.Color(0xa08a6c);
  const bottom = new THREE.Color(0xdc9f57);
  for (let i = 0; i < position.count; i += 1) {
    const y = position.getY(i) / 760;
    const c = y > 0 ? mid.clone().lerp(top, Math.min(1, y * 1.4)) : mid.clone().lerp(bottom, Math.min(1, -y * 2.2));
    colors.push(c.r, c.g, c.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
  const dome = new THREE.Mesh(geometry, material);
  dome.renderOrder = -1;
  group.add(dome);

  // Stars, faint, only visible as the sky darkens.
  const starGeo = new THREE.BufferGeometry();
  const starPos = [];
  for (let i = 0; i < 420; i += 1) {
    const theta = random() * Math.PI * 2;
    const phi = Math.acos(range(random, 0.05, 1));
    const r = 720;
    starPos.push(
      r * Math.sin(phi) * Math.cos(theta),
      r * Math.cos(phi),
      r * Math.sin(phi) * Math.sin(theta),
    );
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xdfe8f5, size: 2.1, transparent: true, opacity: 0, fog: false, depthWrite: false, sizeAttenuation: false });
  const stars = new THREE.Points(starGeo, starMat);
  group.add(stars);

  const sun = new THREE.DirectionalLight(0xffd9a8, 2.4);
  sun.position.set(-46, 30, 52);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 30;
  sun.shadow.camera.far = 300;
  sun.shadow.camera.left = -38;
  sun.shadow.camera.right = 38;
  sun.shadow.camera.top = 44;
  sun.shadow.camera.bottom = -44;
  sun.shadow.bias = -0.0011;
  sun.shadow.normalBias = 0.032;
  // Not children of `group`: the dome follows the player, the light must not.
  scene.add(sun);
  scene.add(sun.target);

  // Warm bounce from the sunlit side, cold fill from the sky.
  const hemi = new THREE.HemisphereLight(0x9fbcd8, 0x4a3e2a, 1.05);
  scene.add(hemi);
  const ambient = new THREE.AmbientLight(0x7a8a9c, 0.3);
  scene.add(ambient);
  const rim = new THREE.DirectionalLight(0x86a8cc, 0.6);
  rim.position.set(88, 42, -130);
  scene.add(rim);

  // A disc low in the sky so the light has a source you can see.
  const glowGeo = new THREE.CircleGeometry(18, 32);
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xfff0c6, fog: false, transparent: true, opacity: 0.94, depthWrite: false });
  const glow = new THREE.Mesh(glowGeo, glowMat);
  glow.position.set(-210, 158, 320);
  glow.lookAt(0, 0, 0);
  group.add(glow);

  // Fog: the valley's own air, warm and thick at the far end.
  scene.fog = new THREE.Fog(0xa8b6bf, 62, 300);

  scene.add(group);

  const fogColorDay = new THREE.Color(0xa8b6bf);
  const fogColorDusk = new THREE.Color(0x8a7a72);
  const sunDay = new THREE.Color(0xffd9a8);
  const sunDusk = new THREE.Color(0xffb070);

  let progress = 0;

  /**
   * Follow the player with the shadow frustum, and push the palette toward dusk as they near the
   * road. `danger` warms the rim light when something is chasing.
   */
  function update(dt, playerPos, time, danger = 0) {
    // Dusk rises as the player goes north (negative Z).
    const target = Math.max(0, Math.min(1, (26 - playerPos.z) / 190));
    progress += (target - progress) * Math.min(1, dt * 0.7);

    // Keep the sun's shadow box centred on the player: a moving frustum, not a huge one.
    sun.position.set(playerPos.x - 46, 30, playerPos.z + 52);
    sun.target.position.set(playerPos.x, 0, playerPos.z);
    sun.target.updateMatrixWorld();

    // Palette.
    scene.fog.color.copy(fogColorDay).lerp(fogColorDusk, progress * 0.75);
    scene.fog.near = 62 - progress * 16;
    scene.fog.far = 300 - progress * 82;
    sun.color.copy(sunDay).lerp(sunDusk, progress * 0.7);
    sun.intensity = 3.15 - progress * 0.6;
    hemi.intensity = 1.05 - progress * 0.25;
    rim.intensity = 0.6 + progress * 0.5 + danger * 0.35;
    rim.color.setRGB(0.52 + danger * 0.3, 0.66 - danger * 0.16, 0.8 - danger * 0.3);
    stars.material.opacity = Math.max(0, (progress - 0.55) * 1.6);
    glow.material.opacity = 0.94 - progress * 0.3;
    // The dome follows the player so it never clips.
    group.position.set(playerPos.x, 0, playerPos.z);
    // A slow drift on the star field.
    stars.rotation.y = time * 0.004;
  }

  return { group, sun, hemi, ambient, rim, dome, glow, stars, update, get dusk() { return progress; } };
}
