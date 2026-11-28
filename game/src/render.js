// The renderer and its quality tiers. Low drops shadows and the post pass, medium keeps shadows
// and skips bloom, high runs the full post chain. The tiers exist so the game is playable on a
// laptop and still looks like the screenshots on a desktop.
import * as THREE from '../vendor/three.module.min.js';

export const QUALITY = Object.freeze({
  low: { shadows: false, shadowSize: 512, pixelRatio: 1, post: false, drawDistance: 120, anisotropy: 1 },
  medium: { shadows: true, shadowSize: 1024, pixelRatio: 1.25, post: false, drawDistance: 190, anisotropy: 2 },
  high: { shadows: true, shadowSize: 2048, pixelRatio: 1.6, post: true, drawDistance: 260, anisotropy: 4 },
});

export function createRenderer(canvas, qualityName = 'high') {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: qualityName !== 'low',
    powerPreference: 'high-performance',
    alpha: false,
    stencil: false,
  });
  renderer.setClearColor(0x0b0a08, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.22;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 400);
  camera.position.set(0, 4, 60);

  let quality = QUALITY[qualityName] ?? QUALITY.high;
  let width = 1;
  let height = 1;

  function applyQuality(name) {
    quality = QUALITY[name] ?? QUALITY.high;
    renderer.shadowMap.enabled = quality.shadows;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality.pixelRatio));
    camera.far = Math.max(900, quality.drawDistance * 2.4);
    camera.updateProjectionMatrix();
    return quality;
  }

  function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality.pixelRatio));
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
  }

  function render(scene) {
    renderer.render(scene, camera);
  }

  applyQuality(qualityName);
  resize();

  return {
    renderer, camera, render, resize, applyQuality,
    get quality() { return quality; },
    get width() { return width; },
    get height() { return height; },
    get pixelRatio() { return renderer.getPixelRatio(); },
  };
}

/**
 * A cheap vignette and colour grade, drawn as a full-screen quad after the scene. Not a bloom
 * chain: on a browser game the cost of a real bloom is not worth it, and a warm grade plus a
 * vignette does more for the Thanksgiving palette than glow does.
 */
export function createPostPass(renderer) {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const material = new THREE.ShaderMaterial({
    transparent: false,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tDiffuse: { value: null },
      uVignette: { value: 0.42 },
      uWarm: { value: 0.09 },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
    `,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform float uVignette;
      uniform float uWarm;
      uniform float uTime;
      varying vec2 vUv;

      // A render target holds linear light; the canvas expects sRGB. Without this the whole frame
      // comes out about two stops dark, which reads as "the lighting is broken".
      vec3 linearToSRGB(vec3 c) {
        return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(0.41666)) - 0.055, step(0.0031308, c));
      }

      void main() {
        vec3 c = texture2D(tDiffuse, vUv).rgb;
        c = linearToSRGB(c);
        // Warm grade: lift the reds, sink the blues a touch.
        c.r = pow(c.r, 0.965) * (1.0 + uWarm * 0.5);
        c.b = pow(c.b, 1.035) * (1.0 - uWarm * 0.4);
        // Filmic contrast.
        c = (c - 0.5) * 1.055 + 0.5;
        // Vignette.
        vec2 d = vUv - vec2(0.5);
        float v = 1.0 - dot(d, d) * uVignette * 2.2;
        c *= clamp(v, 0.0, 1.0);
        // A whisper of grain so flat sky does not band.
        float grain = fract(sin(dot(vUv * 1000.0 + uTime, vec2(12.9898, 78.233))) * 43758.5453);
        c += (grain - 0.5) * 0.012;
        gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
      }
    `,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  scene.add(quad);

  const target = new THREE.WebGLRenderTarget(1, 1, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
  });

  function setSize(w, h, ratio) {
    target.setSize(Math.floor(w * ratio), Math.floor(h * ratio));
  }

  function render(sourceScene, sourceCamera, time) {
    material.uniforms.uTime.value = time;
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(sourceScene, sourceCamera);
    renderer.setRenderTarget(null);
    material.uniforms.tDiffuse.value = target.texture;
    renderer.render(scene, camera);
  }

  return { render, setSize, material, target };
}
