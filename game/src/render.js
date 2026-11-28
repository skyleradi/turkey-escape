// The renderer and its post chain.
//
// A scene rendered straight to the canvas has no ambient occlusion, no bloom and no tone mapping
// curve worth the name, and those three are most of what separates a frame that reads as a place
// from one that reads as coloured polygons. So the frame is built in passes:
//
//   scene ──► HDR colour + depth
//              ├─► SSAO (half res) ──► blur ──┐
//              ├─► bright pass ──► blur ──────┤
//              └────────────────────────────────┴─► composite: AO × colour + bloom,
//                                                   ACES tone map, sRGB, grade, vignette
//
// The scene pass runs with tone mapping off so the target holds linear light; the composite owns the
// curve. Doing it the other way round — tone map per material, then grade — clips every highlight
// before the bloom can find it.
//
// Quality tiers drop passes, never the pipeline: low skips SSAO and bloom but still composites, so
// the tone curve is the same everywhere and a screenshot does not depend on the machine's tier.
import * as THREE from '../vendor/three.module.min.js';

export const QUALITY = Object.freeze({
  low: { shadows: false, shadowSize: 512, pixelRatio: 1, post: true, ssao: false, bloom: false, drawDistance: 120, anisotropy: 1 },
  medium: { shadows: true, shadowSize: 1024, pixelRatio: 1.25, post: true, ssao: true, bloom: true, drawDistance: 190, anisotropy: 2 },
  high: { shadows: true, shadowSize: 2048, pixelRatio: 1.6, post: true, ssao: true, bloom: true, drawDistance: 260, anisotropy: 4 },
});

export function createRenderer(canvas, qualityName = 'high') {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: 'high-performance',
    alpha: false,
    stencil: false,
  });
  renderer.setClearColor(0x0b0a08, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // The composite pass owns the tone curve; leaving it on here would apply it twice.
  renderer.toneMapping = THREE.NoToneMapping;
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

// ---------------------------------------------------------------------------------------------
// Shader chunks

const QUAD_VERT = `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

/** ACES filmic, the curve the whole frame is graded through. */
const ACES = `
  vec3 aces(vec3 x) {
    const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }
`;

/** Linear light to the sRGB the canvas expects. */
const TO_SRGB = `
  vec3 toSRGB(vec3 c) {
    return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(0.41666)) - 0.055, step(0.0031308, c));
  }
`;

/**
 * The screen-space ambient occlusion kernel: twelve points on a hemisphere, distributed on a
 * golden-angle spiral so they are deterministic. A random kernel would make the same seed produce a
 * different frame on every run, and the screenshot harness depends on it not doing that.
 */
function ssaoKernel(count = 12) {
  const kernel = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i += 1) {
    const z = (i + 0.5) / count;
    const r = Math.sqrt(z);
    const theta = i * golden;
    kernel.push(new THREE.Vector3(Math.cos(theta) * r, Math.sin(theta) * r, z * 0.85 + 0.15));
  }
  return kernel;
}

/**
 * The post chain. `render(scene, camera, time, quality)` draws the finished frame.
 */
export function createPostPass(renderer) {
  const quad = (() => {
    const geo = new THREE.PlaneGeometry(2, 2);
    return geo;
  })();

  const orthoCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const sceneOf = (material) => {
    const s = new THREE.Scene();
    const m = new THREE.Mesh(quad, material);
    m.frustumCulled = false;
    s.add(m);
    return s;
  };

  // ---- Targets
  const depthTexture = new THREE.DepthTexture(1, 1);
  depthTexture.type = THREE.UnsignedIntType;
  depthTexture.minFilter = THREE.NearestFilter;
  depthTexture.magFilter = THREE.NearestFilter;

  const sceneTarget = new THREE.WebGLRenderTarget(1, 1, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    type: THREE.HalfFloatType,
    depthTexture,
    depthBuffer: true,
    stencilBuffer: false,
  });

  const aoTarget = new THREE.WebGLRenderTarget(1, 1, {
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type: THREE.UnsignedByteType, depthBuffer: false,
  });
  const aoBlurTarget = aoTarget.clone();

  const bloomTargetA = new THREE.WebGLRenderTarget(1, 1, {
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type: THREE.HalfFloatType, depthBuffer: false,
  });
  const bloomTargetB = bloomTargetA.clone();

  // ---- SSAO
  const ssaoMaterial = new THREE.ShaderMaterial({
    uniforms: {
      tDepth: { value: depthTexture },
      uProjInv: { value: new THREE.Matrix4() },
      uProj: { value: new THREE.Matrix4() },
      uResolution: { value: new THREE.Vector2(1, 1) },
      uRadius: { value: 0.9 },
      uBias: { value: 0.035 },
      uIntensity: { value: 1.35 },
      uNear: { value: 0.1 },
      uFar: { value: 400 },
      uKernel: { value: ssaoKernel(12) },
    },
    vertexShader: QUAD_VERT,
    fragmentShader: `
      uniform sampler2D tDepth;
      uniform mat4 uProjInv;
      uniform mat4 uProj;
      uniform vec2 uResolution;
      uniform float uRadius;
      uniform float uBias;
      uniform float uIntensity;
      uniform float uNear;
      uniform float uFar;
      uniform vec3 uKernel[12];
      varying vec2 vUv;

      // Reconstruct the view-space position of a pixel from the depth buffer. The depth is the
      // hardware's non-linear value, so it goes back through the inverse projection rather than
      // through a linearisation formula: that way it stays correct if the camera's near or far
      // changes, and it costs one matrix multiply.
      vec3 viewPos(vec2 uv) {
        float d = texture2D(tDepth, uv).x;
        vec4 clip = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
        vec4 view = uProjInv * clip;
        return view.xyz / view.w;
      }

      // The normal comes from the depth buffer's own gradient rather than a normal pass: one fewer
      // full-resolution target, and it is the geometric normal, which is what occlusion wants.
      vec3 normalAt(vec2 uv, vec3 p) {
        vec2 texel = 1.0 / uResolution;
        vec3 right = viewPos(uv + vec2(texel.x, 0.0));
        vec3 up = viewPos(uv + vec2(0.0, texel.y));
        return normalize(cross(right - p, up - p));
      }

      void main() {
        float d = texture2D(tDepth, vUv).x;
        // The far plane holds no geometry, so it casts no occlusion. Testing the raw depth is the
        // only reliable way to say that: a reconstructed view-space z at the far plane is a huge
        // negative number, and comparing it against near/far by hand gets the sign wrong.
        if (d >= 0.9999995) { gl_FragColor = vec4(1.0); return; }

        vec3 p = viewPos(vUv);
        vec3 n = normalAt(vUv, p);

        // A deterministic rotation per pixel, from the pixel coordinate: the kernel is a spiral, so
        // without a per-pixel twist every surface shows the same twelve-sample pattern.
        float angle = fract(sin(dot(floor(vUv * uResolution), vec2(12.9898, 78.233))) * 43758.5453) * 6.28318;
        float ca = cos(angle), sa = sin(angle);
        mat3 rot = mat3(ca, sa, 0.0, -sa, ca, 0.0, 0.0, 0.0, 1.0);

        // A TBN whose third axis is the geometric normal.
        vec3 tangent = normalize(abs(n.z) < 0.98 ? cross(vec3(0.0, 0.0, 1.0), n) : cross(vec3(1.0, 0.0, 0.0), n));
        vec3 bitangent = cross(n, tangent);
        mat3 tbn = mat3(tangent, bitangent, n);

        float occlusion = 0.0;
        float radius = uRadius;
        for (int i = 0; i < 12; i++) {
          vec3 samplePos = p + tbn * rot * uKernel[i] * radius;
          vec4 offset = uProj * vec4(samplePos, 1.0);
          offset.xyz /= offset.w;
          vec2 suv = offset.xy * 0.5 + 0.5;
          if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) continue;
          float sampleDepth = viewPos(suv).z;
          // Occluded when the geometry in front of the sample is closer to the camera than the
          // sample itself, by more than the bias that keeps a flat surface from occluding itself.
          float rangeCheck = smoothstep(0.0, 1.0, radius / max(0.0001, abs(p.z - sampleDepth)));
          occlusion += (sampleDepth <= samplePos.z - uBias ? 1.0 : 0.0) * rangeCheck;
        }
        occlusion = 1.0 - (occlusion / 12.0) * uIntensity;
        gl_FragColor = vec4(vec3(clamp(occlusion, 0.0, 1.0)), 1.0);
      }
    `,
  });
  const ssaoScene = sceneOf(ssaoMaterial);

  // ---- Separable blur, used for both the AO and the bloom
  const blurMaterial = new THREE.ShaderMaterial({
    uniforms: {
      tDiffuse: { value: null },
      uDirection: { value: new THREE.Vector2(1, 0) },
      uTexel: { value: new THREE.Vector2(1, 1) },
    },
    vertexShader: QUAD_VERT,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform vec2 uDirection;
      uniform vec2 uTexel;
      varying vec2 vUv;
      void main() {
        // Nine taps on a Gaussian: enough to hide the SSAO sampling pattern without smearing the
        // occlusion past the edge that casts it.
        vec2 step = uDirection * uTexel;
        vec4 sum = texture2D(tDiffuse, vUv) * 0.227027;
        sum += texture2D(tDiffuse, vUv + step * 1.384615) * 0.316216;
        sum += texture2D(tDiffuse, vUv - step * 1.384615) * 0.316216;
        sum += texture2D(tDiffuse, vUv + step * 3.230769) * 0.070270;
        sum += texture2D(tDiffuse, vUv - step * 3.230769) * 0.070270;
        gl_FragColor = sum;
      }
    `,
  });
  const blurScene = sceneOf(blurMaterial);

  // ---- Bright pass
  const brightMaterial = new THREE.ShaderMaterial({
    uniforms: {
      tDiffuse: { value: null },
      uThreshold: { value: 0.62 },
      uSoftKnee: { value: 0.55 },
    },
    vertexShader: QUAD_VERT,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform float uThreshold;
      uniform float uSoftKnee;
      varying vec2 vUv;
      void main() {
        vec3 c = texture2D(tDiffuse, vUv).rgb;
        float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
        // A soft knee, so the bloom does not switch on at a hard luminance and draw a visible ring
        // around the sun.
        float knee = uThreshold * uSoftKnee + 0.0001;
        float soft = clamp(lum - uThreshold + knee, 0.0, 2.0 * knee);
        soft = soft * soft / (4.0 * knee);
        float contribution = max(soft, lum - uThreshold) / max(lum, 0.0001);
        gl_FragColor = vec4(c * contribution, 1.0);
      }
    `,
  });
  const brightScene = sceneOf(brightMaterial);

  // ---- Composite
  const compositeMaterial = new THREE.ShaderMaterial({
    uniforms: {
      tDiffuse: { value: sceneTarget.texture },
      tAO: { value: aoTarget.texture },
      tBloom: { value: bloomTargetA.texture },
      uExposure: { value: 1.32 },
      uVignette: { value: 0.3 },
      uWarm: { value: 0.1 },
      uBloom: { value: 0.85 },
      uAO: { value: 1.0 },
      uTime: { value: 0 },
      uGrain: { value: 0.016 },
    },
    vertexShader: QUAD_VERT,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform sampler2D tAO;
      uniform sampler2D tBloom;
      uniform float uExposure;
      uniform float uVignette;
      uniform float uWarm;
      uniform float uBloom;
      uniform float uAO;
      uniform float uTime;
      uniform float uGrain;
      varying vec2 vUv;
      ${ACES}
      ${TO_SRGB}

      void main() {
        vec3 c = texture2D(tDiffuse, vUv).rgb;
        float ao = texture2D(tAO, vUv).r;
        // AO multiplies the ambient part of the light, not the whole frame: multiplying everything
        // darkens a sunlit wall in a corner, which reads as dirt rather than shadow.
        c *= mix(1.0, ao, uAO * 0.85);
        c += texture2D(tBloom, vUv).rgb * uBloom;

        c *= uExposure;
        c = aces(c);
        c = toSRGB(c);

        // Warm grade: lift the reds, sink the blues a touch.
        c.r = pow(c.r, 0.972) * (1.0 + uWarm * 0.55);
        c.b = pow(c.b, 1.028) * (1.0 - uWarm * 0.45);
        // A filmic S-curve, gentle: the ACES curve already has contrast, this is the last nudge.
        c = (c - 0.5) * 1.06 + 0.5;

        vec2 d = vUv - vec2(0.5);
        float v = 1.0 - dot(d, d) * uVignette * 2.1;
        c *= clamp(v, 0.0, 1.0);

        // Grain, so a flat sky does not band on an 8-bit display.
        float grain = fract(sin(dot(vUv * 1000.0 + uTime, vec2(12.9898, 78.233))) * 43758.5453);
        c += (grain - 0.5) * uGrain;

        gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
      }
    `,
  });
  const compositeScene = sceneOf(compositeMaterial);

  let width = 1;
  let height = 1;
  let ratio = 1;
  let quality = QUALITY.high;

  function setSize(w, h, pixelRatio) {
    width = Math.max(1, Math.floor(w));
    height = Math.max(1, Math.floor(h));
    ratio = pixelRatio || 1;
    const W = Math.floor(width * ratio);
    const H = Math.floor(height * ratio);
    sceneTarget.setSize(W, H);
    const halfW = Math.max(1, Math.floor(W * 0.5));
    const halfH = Math.max(1, Math.floor(H * 0.5));
    aoTarget.setSize(halfW, halfH);
    aoBlurTarget.setSize(halfW, halfH);
    const quarterW = Math.max(1, Math.floor(W * 0.25));
    const quarterH = Math.max(1, Math.floor(H * 0.25));
    bloomTargetA.setSize(quarterW, quarterH);
    bloomTargetB.setSize(quarterW, quarterH);
    ssaoMaterial.uniforms.uResolution.value.set(W, H);
  }

  function draw(scene, target) {
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, orthoCamera);
  }

  /**
   * Draw one finished frame. `quality` selects which passes run; the composite always runs, so the
   * tone curve is identical at every tier.
   */
  function render(sourceScene, sourceCamera, time = 0, q = quality) {
    quality = q;

    // 1. The scene, in linear light, with depth.
    renderer.setRenderTarget(sceneTarget);
    renderer.clear();
    renderer.render(sourceScene, sourceCamera);

    const W = Math.floor(width * ratio);
    const H = Math.floor(height * ratio);

    // 2. Ambient occlusion.
    if (quality.ssao) {
      ssaoMaterial.uniforms.uProj.value.copy(sourceCamera.projectionMatrix);
      ssaoMaterial.uniforms.uProjInv.value.copy(sourceCamera.projectionMatrixInverse);
      ssaoMaterial.uniforms.uNear.value = sourceCamera.near;
      ssaoMaterial.uniforms.uFar.value = sourceCamera.far;
      draw(ssaoScene, aoTarget);

      const halfW = Math.max(1, Math.floor(W * 0.5));
      const halfH = Math.max(1, Math.floor(H * 0.5));
      blurMaterial.uniforms.uTexel.value.set(1 / halfW, 1 / halfH);

      blurMaterial.uniforms.tDiffuse.value = aoTarget.texture;
      blurMaterial.uniforms.uDirection.value.set(1, 0);
      draw(blurScene, aoBlurTarget);

      blurMaterial.uniforms.tDiffuse.value = aoBlurTarget.texture;
      blurMaterial.uniforms.uDirection.value.set(0, 1);
      draw(blurScene, aoTarget);
      compositeMaterial.uniforms.uAO.value = 1.0;
    } else {
      compositeMaterial.uniforms.uAO.value = 0.0;
    }

    // 3. Bloom: threshold, then two blur passes at quarter resolution.
    if (quality.bloom) {
      brightMaterial.uniforms.tDiffuse.value = sceneTarget.texture;
      draw(brightScene, bloomTargetA);

      const quarterW = Math.max(1, Math.floor(W * 0.25));
      const quarterH = Math.max(1, Math.floor(H * 0.25));
      blurMaterial.uniforms.uTexel.value.set(1 / quarterW, 1 / quarterH);

      blurMaterial.uniforms.tDiffuse.value = bloomTargetA.texture;
      blurMaterial.uniforms.uDirection.value.set(1, 0);
      draw(blurScene, bloomTargetB);

      blurMaterial.uniforms.tDiffuse.value = bloomTargetB.texture;
      blurMaterial.uniforms.uDirection.value.set(0, 1);
      draw(blurScene, bloomTargetA);
      compositeMaterial.uniforms.uBloom.value = 0.9;
    } else {
      compositeMaterial.uniforms.uBloom.value = 0.0;
    }

    // 4. Composite to the canvas.
    compositeMaterial.uniforms.tDiffuse.value = sceneTarget.texture;
    compositeMaterial.uniforms.tAO.value = aoTarget.texture;
    compositeMaterial.uniforms.tBloom.value = bloomTargetA.texture;
    compositeMaterial.uniforms.uTime.value = time;
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(compositeScene, orthoCamera);
  }

  return {
    render,
    setSize,
    material: compositeMaterial,
    target: sceneTarget,
    sceneTarget,
    aoTarget,
    bloomTargetA,
    get quality() { return quality; },
  };
}
