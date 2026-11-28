// Sky, sun, fog and the day fading toward dusk as the turkey gets closer to the road.
//
// The lighting model is the whole mood, so it is worth being explicit about the ratio. Outdoors at
// a low sun the key light is five to ten times the sky fill; a scene lit at 1:1.6 has no shadows to
// speak of, because the fill lifts every shadow back to the same value as the lit side. The numbers
// here are chosen so the sun reads as a sun: a strong warm key, a cool sky fill an order of
// magnitude weaker, and a rim that only shows on edges.
import * as THREE from '../../vendor/three.module.min.js';
import { range } from './random.js';

export function createSky(scene, random) {
  const group = new THREE.Group();
  group.name = 'sky';

  // A large inverted sphere with a vertical gradient: warm at the horizon, cold overhead. The
  // gradient is finer near the horizon than at the zenith, which is where a real sky has its
  // colour change; a linear ramp reads as a painted backdrop.
  const geometry = new THREE.SphereGeometry(760, 48, 32);
  const colors = [];
  const position = geometry.attributes.position;
  const zenith = new THREE.Color(0x1b3352);
  const upper = new THREE.Color(0x4a6b8c);
  const mid = new THREE.Color(0x9fa8a4);
  const horizon = new THREE.Color(0xe8a765);
  const ember = new THREE.Color(0xc4632c);
  for (let i = 0; i < position.count; i += 1) {
    const y = position.getY(i) / 760;
    let c;
    if (y >= 0) {
      // Above the horizon: zenith → upper → mid, with the mid band squeezed near y=0.
      const t = Math.pow(Math.min(1, y * 1.15), 0.72);
      c = mid.clone().lerp(upper, Math.min(1, t * 1.9)).lerp(zenith, Math.max(0, t * 1.35 - 0.35));
    } else {
      // Below: the horizon glow falls off fast into the ground haze.
      c = horizon.clone().lerp(ember, Math.min(1, -y * 3.4));
    }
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
  const starSize = [];
  for (let i = 0; i < 620; i += 1) {
    const theta = random() * Math.PI * 2;
    const phi = Math.acos(range(random, 0.05, 1));
    const r = 720;
    starPos.push(r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
    starSize.push(range(random, 0.6, 2.4));
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  starGeo.setAttribute('size', new THREE.Float32BufferAttribute(starSize, 1));
  const starMat = new THREE.PointsMaterial({ color: 0xdfe8f5, size: 2.1, transparent: true, opacity: 0, fog: false, depthWrite: false, sizeAttenuation: false });
  const stars = new THREE.Points(starGeo, starMat);
  group.add(stars);

  // ---- The key light
  //
  // A low sun, 24 degrees up, warm and hard. Intensity is high because ACES tone mapping compresses
  // the top end: a value that looks right in linear space comes out grey after the curve.
  //
  // The azimuth matters as much as the elevation. The camera sits behind the bird looking north up
  // the valley, so a sun placed behind the camera throws every shadow north — away from the viewer,
  // hidden behind the very objects casting them. A frame can be correctly lit and still show no
  // shadow at all, which is exactly what happened here. Putting the sun ahead and to the west makes
  // the shadows fall east and toward the camera, across open ground where they read.
  const sun = new THREE.DirectionalLight(0xffd2a0, 6.2);
  sun.position.set(-46, 22, -20);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 260;
  // A frustum tight around the player: 76 m across at 2048 px is 27 texels per metre, which is
  // enough for a fence post to cast a shadow with an edge rather than a smear.
  sun.shadow.camera.left = -38;
  sun.shadow.camera.right = 38;
  sun.shadow.camera.top = 44;
  sun.shadow.camera.bottom = -44;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.022;
  sun.shadow.radius = 2.4;
  scene.add(sun);
  scene.add(sun.target);

  // ---- The fill
  //
  // Sky above, warm bounce below, both weak: this is the light that reaches a surface the sun does
  // not, and it has to be dim enough that a shadow reads as a shadow. The ground colour is the
  // valley's own dry grass, so the bounce is the right hue rather than a neutral grey.
  const hemi = new THREE.HemisphereLight(0x8fb0d4, 0x5a4a30, 0.95);
  scene.add(hemi);
  const ambient = new THREE.AmbientLight(0x6a7d92, 0.26);
  scene.add(ambient);
  // A cool rim from behind, which is what separates a silhouette from its background.
  const rim = new THREE.DirectionalLight(0x8fb4dc, 0.85);
  rim.position.set(88, 42, -130);
  scene.add(rim);

  // A disc low in the sky so the light has a source you can see, with a soft corona around it.
  const glowGeo = new THREE.CircleGeometry(18, 40);
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xfff0c6, fog: false, transparent: true, opacity: 0.96, depthWrite: false });
  const glow = new THREE.Mesh(glowGeo, glowMat);
  glow.position.set(-210, 158, 320);
  glow.lookAt(0, 0, 0);
  group.add(glow);

  const coronaGeo = new THREE.CircleGeometry(78, 40);
  const coronaMat = new THREE.MeshBasicMaterial({ color: 0xffc98a, fog: false, transparent: true, opacity: 0.24, depthWrite: false, blending: THREE.AdditiveBlending });
  const corona = new THREE.Mesh(coronaGeo, coronaMat);
  corona.position.copy(glow.position).multiplyScalar(0.999);
  corona.lookAt(0, 0, 0);
  group.add(corona);

  // Fog: the valley's own air, warm and thick at the far end. Exponential rather than linear,
  // because a linear fog has a visible wall where it starts; exp2 fades in from the first metre.
  scene.fog = new THREE.FogExp2(0xa8b6bf, 0.0042);

  scene.add(group);

  const fogDay = new THREE.Color(0xa8b6bf);
  const fogDusk = new THREE.Color(0x8a6a58);
  const sunDay = new THREE.Color(0xffd2a0);
  const sunDusk = new THREE.Color(0xff9a52);
  const hemiSkyDay = new THREE.Color(0x8fb0d4);
  const hemiSkyDusk = new THREE.Color(0x6a5a72);

  let progress = 0;

  /**
   * Follow the player with the shadow frustum, and push the palette toward dusk as they near the
   * road. `danger` warms the rim light when something is chasing.
   */
  function update(dt, playerPos, time, danger = 0) {
    const target = Math.max(0, Math.min(1, (26 - playerPos.z) / 190));
    progress += (target - progress) * Math.min(1, dt * 0.7);

    // Keep the sun's shadow box centred on the player: a moving frustum, not a huge one.
    sun.position.set(playerPos.x - 46, 22, playerPos.z - 20);
    sun.target.position.set(playerPos.x, 0, playerPos.z);
    sun.target.updateMatrixWorld();

    scene.fog.color.copy(fogDay).lerp(fogDusk, progress * 0.8);
    scene.fog.density = 0.0042 + progress * 0.0026;
    sun.color.copy(sunDay).lerp(sunDusk, progress * 0.75);
    // The sun dims as it sets, but the fill dims faster: dusk is a higher-contrast scene than noon,
    // not a flatter one, and the ratio has to widen or the last zone looks washed out.
    sun.intensity = 6.2 - progress * 2.4;
    hemi.intensity = 0.95 - progress * 0.34;
    hemi.color.copy(hemiSkyDay).lerp(hemiSkyDusk, progress);
    ambient.intensity = 0.26 - progress * 0.09;
    rim.intensity = 0.85 + progress * 0.55 + danger * 0.5;
    rim.color.setRGB(0.56 + danger * 0.34, 0.7 - danger * 0.2, 0.86 - danger * 0.36);
    stars.material.opacity = Math.max(0, (progress - 0.5) * 1.9);
    glow.material.opacity = 0.96 - progress * 0.34;
    corona.material.opacity = 0.24 + progress * 0.2;
    group.position.set(playerPos.x, 0, playerPos.z);
    stars.rotation.y = time * 0.004;
  }

  return { group, sun, hemi, ambient, rim, dome, glow, corona, stars, update, get dusk() { return progress; } };
}
