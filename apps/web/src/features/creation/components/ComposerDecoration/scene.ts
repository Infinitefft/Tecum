import * as THREE from 'three';

import { fragmentShader, vertexShader } from './shaders';

// Normalized composition coordinates. Keep visual tuning independent of business state.
const VISUAL = {
  baseCount: 84000,
  count: 94500,
  compactCount: 40500,
  maxDpr: 1.6,
  cameraDistance: 6,
  fov: 30,
  fps: 45,
  flowSpeed: 1,
  morphDamping: 2.0,
  pointerDamping: 6,
  ribbonWidth: 1.7,
  frameAspect: 5.8,
  flowRate: 0.017,
  palette: [0xa5e5f5, 0xa8b9ff, 0x9781f4, 0xf1b0e9, 0xc7b5f5, 0xa4e8f3],
  layerDepth: 0.4,
  crestCurl: 0.18,
  filamentWidth: 0.044,
  backdropVisibility: 1.4,
  pointSize: 0.93,
  pointSizeVariation: 0.72,
  opacity: 0.43,
  opacityVariation: 0.34,
  foldVisibility: 0.2,
  edgeVisibility: 0.76,
  foldHighlight: 0.035,
  auxiliaryVisibility: 1.1,
  settledOpacity: 0.48,
  pointerRadiusSquared: 0.35,
  pointerLift: 0.14,
  pointerDepth: 0.32,
  // Each control point is [horizontal, vertical, depth, half-width, roll].
  spine: [
    [-1.04, -0.12, -0.1, 0.035, -0.5],
    [-0.76, 0.02, 0.2, 0.25, 0.3],
    [-0.48, -0.2, -0.3, 0.33, 1.25],
    [-0.22, -0.57, 0.15, 0.21, 2.1],
    [0.02, -0.2, 0.6, 0.3, 3.12],
    [0.24, 0.42, 0.05, 0.42, 3.82],
    [0.46, 0.18, -0.45, 0.35, 5.5],
    [0.69, -0.16, 0.2, 0.24, 6.1],
    [1.04, 0.34, -0.05, 0.065, 6.8],
  ],
  // The far sheet arches above the foreground valley, then rejoins its existing
  // controls at the main crest. Only its left-hand span has a separate path.
  backdrop: [
    [-1.04, -0.1, -0.95, 0.035, -0.3],
    [-0.76, 0.12, -0.8, 0.29, 0.1],
    [-0.48, 0.3, -1.05, 0.43, 0.65],
    [-0.22, 0.23, -1.1, 0.46, 1.1],
    [0.02, 0.09, -0.75, 0.34, 3.7],
  ],
  // Reuse the middle sheet's right-hand span as a lower, independently folded
  // veil. Its crest is later and lower than the foreground crest, not an offset copy.
  underlay: [
    [0.02, -0.3, -0.26, 0.22, 3.9],
    [0.24, -0.12, -0.5, 0.36, 4.2],
    [0.46, 0.06, -0.72, 0.34, 5.0],
    [0.69, -0.08, -0.3, 0.28, 6.2],
    [1.04, 0.22, -0.36, 0.065, 6.8],
  ],
};

function createRibbonTexture() {
  const data = new Float32Array(512 * 9 * 4);
  const tangent = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  const zAxis = new THREE.Vector3(0, 0, 1);
  for (let sheet = 0; sheet < 3; sheet++) {
    const curve = new THREE.CatmullRomCurve3(
      VISUAL.spine.map(([x, y, z], index) => {
        const auxiliary =
          sheet === 2
            ? VISUAL.backdrop[index]
            : sheet === 1
              ? VISUAL.underlay[index - 4]
              : undefined;
        if (auxiliary) return new THREE.Vector3(auxiliary[0], auxiliary[1], auxiliary[2]);
        const crest = Math.exp(-(((index - 5) / 1.35) ** 2));
        return new THREE.Vector3(
          x,
          y + sheet * 0.095 * Math.cos(index * 1.15),
          z - sheet * VISUAL.layerDepth + crest * (0.24 - sheet * 0.18),
        );
      }),
      false,
      'centripetal',
    );
    const shape = new THREE.CatmullRomCurve3(
      VISUAL.spine.map(([, , , width, roll], index) => {
        const auxiliary =
          sheet === 2
            ? VISUAL.backdrop[index]
            : sheet === 1
              ? VISUAL.underlay[index - 4]
              : undefined;
        return new THREE.Vector3(
          index / 8,
          (auxiliary?.[3] ?? width) * VISUAL.ribbonWidth * (1 - sheet * 0.15),
          auxiliary?.[4] ??
            roll + sheet * 0.65 + (sheet === 1 ? 0.55 * Math.exp(-(((index - 5) / 1.25) ** 2)) : 0),
        );
      }),
      false,
      'catmullrom',
      0.5,
    );
    for (let i = 0; i < 512; i++) {
      const t = i / 511;
      const center = curve.getPoint(t);
      const section = shape.getPoint(t);
      curve.getTangent(t, tangent);
      // Build the frame in the ribbon's wide physical proportions, not a square UV
      // domain. Otherwise steep UV slopes turn the gauze into thin projected cords.
      tangent.x *= VISUAL.frameAspect;
      tangent.normalize();
      normal.crossVectors(zAxis, tangent).normalize().applyAxisAngle(tangent, section.z);
      binormal.crossVectors(tangent, normal).normalize();
      normal.x /= VISUAL.frameAspect;
      binormal.x /= VISUAL.frameAspect;
      const write = (row: number, vector: THREE.Vector3, extra: number) => {
        const offset = ((sheet * 3 + row) * 512 + i) * 4;
        data.set([vector.x, vector.y, vector.z, extra], offset);
      };
      write(0, center, section.y);
      const crest = Math.exp(-(((t - 0.62) / 0.15) ** 2));
      write(1, normal, 0.16 + 0.11 * Math.sin(t * Math.PI) + crest * VISUAL.crestCurl);
      write(2, binormal, 0);
    }
  }
  const texture = new THREE.DataTexture(data, 512, 9, THREE.RGBAFormat, THREE.FloatType);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function createComposerScene(host: HTMLElement, container: HTMLElement, hasText: boolean) {
  const renderer = new THREE.WebGLRenderer({
    alpha: true,
    antialias: false,
    powerPreference: 'low-power',
  });
  renderer.setClearColor(0xffffff, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(VISUAL.fov, 1, 0.1, 20);
  camera.position.z = VISUAL.cameraDistance;
  const texture = createRibbonTexture();
  const seeds = new Float32Array(VISUAL.count * 4);
  const filaments = new Float32Array(VISUAL.count);
  let seed = 417;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < VISUAL.count; i++) {
    // Jittered surface sampling, never a spatial cloud or a visible row/column grid.
    seeds.set([random(), random() * 2 - 1, i % 3, random()], i * 4);
    // Two narrow, jittered surface bands supply silk grain without lines or a grid.
    filaments[i] = i % 14 < 2 && i % 3 < 2 ? (i % 14) + 1 : 0;
    if (i % 3 === 2 && i % 28 === 0) filaments[i] = 1;
    if (i >= VISUAL.baseCount) {
      // New samples stay inside the existing surface, away from its dense ridges.
      seeds[i * 4 + 1] *= 0.72;
      filaments[i] = 0;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array(VISUAL.count * 3), 3),
  );
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  geometry.setAttribute('aFilament', new THREE.BufferAttribute(filaments, 1));
  // Interleave one interior fill sample per eight original samples so the compact
  // draw range also receives exactly 12.5% more particles, without moving old ones.
  const order = new Uint32Array(VISUAL.count);
  for (let i = 0; i < VISUAL.baseCount; i++) {
    const slot = i + Math.floor(i / 8);
    order[slot] = i;
    if (i % 8 === 7) order[slot + 1] = VISUAL.baseCount + Math.floor(i / 8);
  }
  geometry.setIndex(new THREE.BufferAttribute(order, 1));
  const uniforms = {
    uRibbon: { value: texture },
    uWorld: { value: new THREE.Vector2() },
    uDpr: { value: 1 },
    uTime: { value: 0 },
    uMorph: { value: hasText ? 1 : 0 },
    uTyping: { value: 0 },
    uPointer: { value: new THREE.Vector3(0, 0, 0) },
    uVelocity: { value: new THREE.Vector2() },
    uPalette: { value: VISUAL.palette.map((color) => new THREE.Color(color)) },
    uStyle: {
      value: new THREE.Vector4(
        VISUAL.pointSize,
        VISUAL.pointSizeVariation,
        VISUAL.opacity,
        VISUAL.opacityVariation,
      ),
    },
    uPointerEffect: {
      value: new THREE.Vector3(
        VISUAL.pointerRadiusSquared,
        VISUAL.pointerLift,
        VISUAL.pointerDepth,
      ),
    },
    uFlowRate: { value: VISUAL.flowRate },
    uSettledOpacity: { value: VISUAL.settledOpacity },
    uFilamentWidth: { value: VISUAL.filamentWidth },
    uBackdropVisibility: { value: VISUAL.backdropVisibility },
    uMaterialContrast: {
      value: new THREE.Vector4(
        VISUAL.foldVisibility,
        VISUAL.edgeVisibility,
        VISUAL.foldHighlight,
        VISUAL.auxiliaryVisibility,
      ),
    },
  };
  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.NormalBlending,
    premultipliedAlpha: false,
    toneMapped: false,
    uniforms,
  });
  const points = new THREE.Points(geometry, material);
  // Positions are constructed on the GPU, so CPU bounds do not represent the surface.
  points.frustumCulled = false;
  scene.add(points);
  let validSize = false;
  let visible = true;
  let contextLost = false;
  const resize = () => {
    const { width, height } = host.getBoundingClientRect();
    validSize = width > 0 && height > 0;
    if (!validSize) return;
    const dpr = Math.min(window.devicePixelRatio || 1, VISUAL.maxDpr);
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const halfHeight = Math.tan(THREE.MathUtils.degToRad(VISUAL.fov / 2)) * VISUAL.cameraDistance;
    uniforms.uWorld.value.set(halfHeight * camera.aspect, halfHeight);
    uniforms.uDpr.value = dpr;
    geometry.setDrawRange(0, width < 600 ? VISUAL.compactCount : VISUAL.count);
    if (!document.hidden && visible && !contextLost) renderer.render(scene, camera);
  };
  let frame = 0;
  let lastTime = 0;
  let nextFrameAt = 0;
  let elapsed = 0;
  let targetMorph = hasText ? 1 : 0;
  let typing = 0;
  let disposed = false;
  // Development-only DOM diagnostics: no timers, React state or production telemetry.
  let sampleStart = 0;
  let sampleFrames = 0;
  let sampleSubmitMs = 0;
  let sampleIntervals: number[] = [];
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const pointerTarget = new THREE.Vector3();
  const velocityTarget = new THREE.Vector2();
  let lastPointerTime = 0;
  const move = (event: PointerEvent) => {
    if (event.pointerType === 'touch' || preference.matches) return;
    const rect = host.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = (2 * (event.clientX - rect.left)) / rect.width - 1;
    const y = 1 - (2 * (event.clientY - rect.top)) / rect.height;
    const delta = Math.max((event.timeStamp - lastPointerTime) / 1000, 0.016);
    if (pointerTarget.z > 0)
      velocityTarget.set(
        THREE.MathUtils.clamp((x - pointerTarget.x) / delta, -1, 1),
        THREE.MathUtils.clamp((y - pointerTarget.y) / delta, -1, 1),
      );
    pointerTarget.set(x, y, 1);
    lastPointerTime = event.timeStamp;
  };
  const leave = () => {
    pointerTarget.z = 0;
    velocityTarget.set(0, 0);
  };
  const input = (event: Event) => {
    if (event.target instanceof HTMLTextAreaElement) typing = 1;
  };
  const canAnimate = () => !disposed && validSize && visible && !document.hidden && !contextLost;
  const schedule = () => {
    if (canAnimate() && !frame) frame = requestAnimationFrame(render);
  };
  function render(now: number) {
    frame = 0;
    if (!canAnimate()) return;
    if (now < nextFrameAt) {
      schedule();
      return;
    }
    const interval = 1000 / VISUAL.fps;
    nextFrameAt = now + interval - ((now - nextFrameAt) % interval);
    const frameMs = now - (lastTime || now);
    const delta = Math.min(frameMs / 1000, 0.05);
    lastTime = now;
    if (!preference.matches) elapsed += delta * VISUAL.flowSpeed;
    uniforms.uTime.value = elapsed;
    uniforms.uMorph.value = preference.matches
      ? targetMorph
      : THREE.MathUtils.damp(uniforms.uMorph.value, targetMorph, VISUAL.morphDamping, delta);
    typing *= Math.exp(-delta * 2.8);
    uniforms.uTyping.value = preference.matches ? 0 : typing;
    const blend = 1 - Math.exp(-VISUAL.pointerDamping * delta);
    uniforms.uPointer.value.lerp(pointerTarget, blend);
    uniforms.uVelocity.value.lerp(velocityTarget, blend);
    velocityTarget.multiplyScalar(Math.exp(-delta * 5));
    const submitStart = import.meta.env.DEV ? performance.now() : 0;
    renderer.render(scene, camera);
    if (import.meta.env.DEV) recordFrame(now, frameMs, performance.now() - submitStart);
    if (!preference.matches) schedule();
  }
  // Keep diagnostic sorting and DOM writes out of the production render path.
  function recordFrame(now: number, frameMs: number, submitMs: number) {
    if (!sampleStart) sampleStart = now;
    sampleFrames++;
    sampleSubmitMs += submitMs;
    if (frameMs > 0) sampleIntervals.push(frameMs);
    if (now - sampleStart >= 2000) {
      sampleIntervals.sort((a, b) => a - b);
      host.setAttribute(
        'data-performance',
        JSON.stringify({
          fps: Math.round((sampleFrames * 1000) / (now - sampleStart)),
          frameP95Ms: Number(
            (sampleIntervals[Math.floor(sampleIntervals.length * 0.95)] ?? 0).toFixed(2),
          ),
          submitMeanMs: Number((sampleSubmitMs / sampleFrames).toFixed(2)),
          particles: geometry.drawRange.count,
          drawCalls: renderer.info.render.calls,
          dpr: renderer.getPixelRatio(),
        }),
      );
      sampleStart = now;
      sampleFrames = 0;
      sampleSubmitMs = 0;
      sampleIntervals = [];
    }
  }
  const suspendOrResume = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    lastTime = 0;
    nextFrameAt = 0;
    leave();
    sampleStart = 0;
    sampleFrames = 0;
    sampleSubmitMs = 0;
    sampleIntervals = [];
    if (import.meta.env.DEV)
      host.setAttribute(
        'data-motion',
        !canAnimate() ? 'paused' : preference.matches ? 'reduced' : 'running',
      );
    if (preference.matches) {
      uniforms.uPointer.value.set(0, 0, 0);
      uniforms.uVelocity.value.set(0, 0);
    }
    schedule();
  };
  const observer = new ResizeObserver(() => {
    resize();
    schedule();
  });
  observer.observe(host);
  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    suspendOrResume();
  });
  intersection.observe(host);
  const lost = (event: Event) => {
    event.preventDefault();
    contextLost = true;
    suspendOrResume();
  };
  const restored = () => {
    contextLost = false;
    resize();
    suspendOrResume();
  };
  renderer.domElement.addEventListener('webglcontextlost', lost);
  renderer.domElement.addEventListener('webglcontextrestored', restored);
  container.addEventListener('pointermove', move, { passive: true });
  container.addEventListener('pointerleave', leave);
  container.addEventListener('pointercancel', leave);
  container.addEventListener('input', input);
  document.addEventListener('visibilitychange', suspendOrResume);
  preference.addEventListener('change', suspendOrResume);
  window.addEventListener('blur', leave);
  resize();
  schedule();
  return {
    setHasText(value: boolean) {
      targetMorph = value ? 1 : 0;
      schedule();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      intersection.disconnect();
      container.removeEventListener('pointermove', move);
      container.removeEventListener('pointerleave', leave);
      container.removeEventListener('pointercancel', leave);
      container.removeEventListener('input', input);
      document.removeEventListener('visibilitychange', suspendOrResume);
      preference.removeEventListener('change', suspendOrResume);
      window.removeEventListener('blur', leave);
      renderer.domElement.removeEventListener('webglcontextlost', lost);
      renderer.domElement.removeEventListener('webglcontextrestored', restored);
      geometry.dispose();
      material.dispose();
      texture.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
