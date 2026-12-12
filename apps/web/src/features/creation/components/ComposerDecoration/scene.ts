import * as THREE from 'three';

import { fragmentShader, vertexShader } from './shaders';

const VISUAL = {
  maxDpr: 2,
  cameraDistance: 6,
  fov: 30,
  fps: 60,
  introSeconds: 1.45,
  settleSeconds: 1.2,
  riseSeconds: 1.4,
  pointerDamping: 9,
  flowRate: 0.032,
  palette: [0x8adeff, 0xa6b8fa, 0x7865ed, 0xffa8e8, 0xbaacfa, 0x94eaff],
};

// One section every 5% of the frame. The fold and its open edge are heights
// measured down from the top. Signed separation lets a veil turn over itself.
const veils = [
  {
    // Front fold: a long blue trough, then the sharp violet return.
    fold: [70, 60, 52, 47, 49, 58, 69, 76, 74, 67, 53, 39, 31, 34, 42, 54, 63, 56, 52, 41, 30],
    edge: [86, 77, 75, 76, 78, 83, 85, 88, 93, 82, 80, 93, 86, 79, 78, 84, 93, 78, 69, 66, 43],
    depth: [-2, 0, 2, 4, 5, 4, 3, 4, 6, 8, 9, 7, 4, 1, -1, -2, 0, 3, 4, 2, 0],
    weight: [0, 9, 18, 38, 46, 40, 25, 7, 12, 21, 32, 69, 72, 22, 14, 34, 37, 40, 25, 18, 0],
    lanes: 76,
  },
  {
    // The back veil arches above the left opening and rolls over the summit.
    fold: [60, 54, 50, 48, 46, 34, 30, 43, 58, 64, 49, 31, 19, 19, 32, 49, 61, 53, 52, 42, 30],
    edge: [36, 33, 27, 21, 30, 19, 16, 12, 22, 48, 26, 13, 10, 12, 23, 40, 45, 27, 13, 9, 10],
    depth: [-6, -7, -5, -3, -2, -3, -5, -7, -8, -6, -3, 1, 3, 2, 1, -2, -4, -5, -3, -2, -1],
    weight: [0, 18, 26, 41, 18, 14, 18, 34, 70, 48, 36, 30, 34, 24, 32, 25, 26, 47, 45, 25, 0],
    lanes: 52,
  },
  {
    // A loose curtain behind the crossing, opening into a pink counter-fold.
    fold: [61, 52, 48, 49, 56, 66, 71, 73, 70, 62, 58, 64, 68, 61, 56, 59, 63, 55, 52, 40, 29],
    edge: [76, 78, 68, 57, 34, 21, 32, 31, 39, 35, 32, 30, 33, 42, 47, 49, 50, 44, 36, 27, 32],
    depth: [-7, -6, -4, -2, -4, -6, -5, -2, 0, -2, -4, -5, -5, -2, 1, 3, 2, 0, -3, -6, -7],
    weight: [0, 9, 12, 15, 27, 33, 43, 73, 91, 55, 30, 49, 36, 54, 56, 48, 37, 32, 31, 21, 0],
    lanes: 46,
  },
  {
    // Fine translucent skin between the two crests and the distant right arc.
    fold: [70, 65, 56, 48, 52, 64, 73, 79, 81, 73, 61, 45, 32, 33, 43, 35, 33, 41, 49, 39, 29],
    edge: [44, 42, 32, 26, 29, 46, 59, 71, 66, 61, 51, 26, 16, 19, 59, 69, 68, 64, 41, 26, 15],
    depth: [0, 1, 0, -1, -3, -4, -4, -3, -2, 1, 2, 0, -2, -4, -5, -6, -7, -6, -5, -4, -3],
    weight: [0, 12, 25, 31, 28, 26, 10, 8, 31, 68, 60, 48, 24, 12, 34, 29, 12, 8, 28, 21, 0],
    lanes: 32,
  },
  {
    // Narrow foreground silk twists up from the valley, then under the pink veil.
    fold: [70, 61, 51, 47, 49, 58, 69, 76, 74, 65, 52, 31, 20, 20, 30, 51, 61, 56, 52, 40, 29],
    edge: [76, 67, 58, 52, 60, 74, 85, 91, 96, 87, 69, 41, 28, 31, 53, 60, 70, 62, 48, 34, 24],
    depth: [1, 2, 2, 4, 3, 4, 4, 6, 7, 8, 9, 8, 6, 5, 4, 3, 5, 5, 4, 1, 0],
    weight: [0, 2, 9, 26, 33, 39, 31, 12, 33, 68, 84, 63, 45, 28, 34, 35, 38, 36, 18, 17, 0],
    lanes: 42,
  },
];

// The same five sheets settle into independent ridges. Coordinates use the
// reference frame: the foot at 82% lines up with the top of the controls.
const ridges = [
  {
    // Broad, blue-violet face dropping away below the central crest.
    fold: [76, 73, 70, 71, 74, 77, 78, 77, 75, 71, 66, 65, 68, 73, 77, 79, 78, 76, 73, 67, 63],
    edge: [80, 80, 82, 83, 83, 83, 83, 84, 85, 86, 85, 86, 85, 85, 85, 86, 87, 88, 86, 85, 80],
    depth: [0, 1, 2, 3, 2, 1, 0, 1, 3, 5, 6, 5, 3, 1, 0, -1, 0, 1, 2, 3, 2],
    weight: [7, 16, 41, 42, 35, 32, 21, 35, 63, 66, 65, 48, 42, 33, 25, 20, 18, 25, 33, 26, 9],
  },
  {
    // Backlit spray at the summit and a low, blue shoulder on the left.
    fold: [74, 72, 66, 63, 68, 74, 73, 71, 68, 65, 63, 61, 65, 70, 68, 69, 75, 74, 69, 64, 64],
    edge: [60, 60, 65, 77, 79, 77, 74, 65, 59, 56, 56, 59, 62, 66, 67, 69, 74, 68, 58, 53, 59],
    depth: [-4, -5, -5, -4, -3, -4, -5, -5, -4, -2, -1, -1, -2, -4, -4, -5, -6, -5, -4, -4, -3],
    weight: [7, 13, 9, 15, 13, 7, 8, 22, 36, 36, 34, 14, 9, 12, 10, 7, 6, 10, 17, 17, 6],
  },
  {
    // Counter-curve under the peak; opens into a pink fold just right of center.
    fold: [76, 73, 71, 73, 76, 77, 76, 75, 75, 79, 78, 74, 71, 73, 77, 79, 78, 75, 73, 69, 65],
    edge: [70, 65, 62, 66, 71, 68, 67, 66, 63, 60, 63, 71, 83, 84, 83, 80, 76, 68, 63, 62, 60],
    depth: [-4, -3, -3, -2, -1, -2, -2, -3, -4, -3, -1, 1, 4, 5, 4, 3, 1, -1, -2, -3, -4],
    weight: [6, 10, 13, 14, 15, 12, 31, 63, 55, 38, 34, 26, 77, 73, 43, 17, 11, 15, 17, 14, 7],
  },
  {
    // Distant, pale undulations behind the denser folds.
    fold: [75, 73, 68, 66, 64, 62, 65, 69, 67, 62, 60, 61, 60, 61, 67, 68, 65, 63, 66, 67, 65],
    edge: [64, 68, 75, 78, 76, 73, 84, 86, 79, 73, 70, 73, 74, 76, 80, 82, 80, 77, 76, 79, 80],
    depth: [-8, -7, -6, -6, -7, -7, -8, -7, -6, -6, -7, -8, -7, -5, -4, -5, -7, -7, -8, -7, -6],
    weight: [4, 9, 9, 12, 10, 8, 24, 40, 35, 36, 29, 27, 27, 34, 69, 54, 21, 9, 13, 18, 10],
  },
  {
    // Silken lip, with a light-catching edge sweeping across the blue trough.
    fold: [76, 72, 70, 71, 74, 77, 78, 77, 74, 69, 63, 61, 64, 71, 77, 79, 78, 76, 73, 67, 63],
    edge: [78, 76, 75, 76, 78, 81, 82, 82, 81, 76, 66, 65, 68, 75, 80, 82, 81, 80, 78, 75, 71],
    depth: [1, 3, 5, 4, 3, 2, 2, 3, 5, 7, 8, 7, 6, 5, 5, 4, 3, 2, 3, 5, 5],
    weight: [6, 19, 34, 32, 24, 23, 23, 41, 71, 80, 71, 55, 40, 38, 27, 19, 16, 19, 29, 29, 12],
  },
];

function createRibbonTexture(profiles: typeof ridges) {
  // Cubic interpolation of each rail at fixed horizontal intervals. Baking the
  // sections once keeps spline evaluation off the animation path.
  const samples = 512;
  const data = new Uint16Array(samples * profiles.length * 4);
  profiles.forEach(({ fold, edge, depth, weight }, row) => {
    [fold, edge, depth, weight].forEach((rail, channel) => {
      const last = rail.length - 1;
      for (let i = 0; i < samples; i++) {
        const x = (i * last) / (samples - 1);
        const j = Math.min(last - 1, Math.floor(x));
        const f = x - j;
        const a = rail[Math.max(0, j - 1)];
        const b = rail[j];
        const c = rail[j + 1];
        const d = rail[Math.min(last, j + 2)];
        const slope = (c - a) / 2;
        const bend = (2 * a - 5 * b + 4 * c - d) / 2;
        const value = b + f * (slope + f * (bend + f * (c - b - slope - bend)));
        data[(row * samples + i) * 4 + channel] = THREE.DataUtils.toHalfFloat(
          value / (channel === 2 ? 10 : 100),
        );
      }
    });
  });
  const texture = new THREE.DataTexture(
    data,
    samples,
    profiles.length,
    THREE.RGBAFormat,
    THREE.HalfFloatType,
  );
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const columns = 504;
const lanes = veils.reduce((total, veil) => total + veil.lanes, 0);

function createParticles() {
  const positions = new Float32Array(columns * lanes * 3);
  const grain = new Float32Array(columns * lanes);
  let seed = 417;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  // Interleave columns across the whole length, so a shorter draw range still
  // covers every veil. Small offsets retain the grain of woven strands.
  let particle = 0;
  for (let col = 0; col < columns; col++) {
    // The stride is coprime to 504, so each column is visited exactly once.
    const phase = ((col * 197) % columns) / columns;
    veils.forEach((veil, sheet) => {
      for (let row = 0; row < veil.lanes; row++) {
        positions[particle * 3] = phase + ((random() - 0.5) * 0.57) / columns;
        positions[particle * 3 + 1] = (row + 0.32 + random() * 0.36) / veil.lanes;
        positions[particle * 3 + 2] = sheet;
        grain[particle++] = random();
      }
    });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aGrain', new THREE.BufferAttribute(grain, 1));
  return geometry;
}

export function createComposerScene(
  host: HTMLElement,
  container: HTMLElement,
  hasText: boolean,
  playIntro: boolean,
) {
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
  const texture = createRibbonTexture(veils);
  const ridgeTexture = createRibbonTexture(ridges);
  const textarea = container.querySelector('textarea');
  const measure = document.createElement('canvas').getContext('2d');
  const geometry = createParticles();
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const uniforms = {
    uRibbon: { value: texture },
    uRidges: { value: ridgeTexture },
    uRidgeFrame: { value: new THREE.Vector2() },
    uTextFill: { value: 0 },
    uWorld: { value: new THREE.Vector2() },
    uDpr: { value: 1 },
    uTime: { value: 0 },
    uIntro: { value: playIntro && !hasText && !preference.matches ? 0 : 1 },
    uMorph: { value: hasText ? 1 : 0 },
    uTyping: { value: 0 },
    uPointer: { value: new THREE.Vector3(0, 0, 0) },
    uVelocity: { value: new THREE.Vector2() },
    uPalette: { value: VISUAL.palette.map((color) => new THREE.Color(color)) },
    uFlowRate: { value: VISUAL.flowRate },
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
  let textFill = 0;
  // Only the last visible line can overlap the peak. Estimate wrapping on input
  // and resize without changing the live field's height, selection or scroll.
  function measureTextFill() {
    if (!textarea || !measure) return;
    if (textarea.scrollHeight > textarea.clientHeight) {
      textFill = 1;
      return;
    }
    const style = getComputedStyle(textarea);
    measure.font = style.font;
    measure.letterSpacing = style.letterSpacing;
    const width =
      textarea.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    let lines = 0;
    for (const line of textarea.value.split('\n')) {
      lines += Math.max(1, Math.ceil(measure.measureText(line).width / Math.max(width, 1)));
    }
    const remaining = textarea.clientHeight - lines * parseFloat(style.lineHeight);
    textFill = 1 - THREE.MathUtils.smoothstep(remaining, 12, 32);
  }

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
    // Anchor the foot just beyond the text area, including when the toolbar wraps.
    const foot = textarea ? textarea.offsetTop + textarea.offsetHeight + 15 : height * 0.72;
    const ridgeHeight = Math.min(68, foot * 0.38);
    uniforms.uRidgeFrame.value.set(1 - (2 * foot) / height, (2 * ridgeHeight) / (height * 0.26));
    measureTextFill();
    const activeColumns = Math.round(columns * THREE.MathUtils.clamp(width / 1036, 0.36, 1));
    geometry.setDrawRange(0, activeColumns * lanes);
    if (!document.hidden && visible && !contextLost) renderer.render(scene, camera);
  };
  let frame = 0;
  let lastTime = 0;
  let nextFrameAt = 0;
  let elapsed = 0;
  let introSpeed = 1;
  let targetMorph = hasText ? 1 : 0;
  let morphVelocity = 0;
  let typing = 0;
  let disposed = false;
  // Development-only DOM diagnostics: no timers, React state or production telemetry.
  let sampleStart = 0;
  let sampleFrames = 0;
  let sampleSubmitMs = 0;
  let sampleIntervals: number[] = [];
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
    if (pointerTarget.z < 0.02) {
      uniforms.uPointer.value.set(x, y, 0);
    } else {
      velocityTarget.set((x - pointerTarget.x) / delta, (y - pointerTarget.y) / delta);
      velocityTarget.clampLength(0, 1);
    }
    pointerTarget.set(x, y, 1);
    lastPointerTime = event.timeStamp;
  };
  const leave = () => {
    pointerTarget.z = 0;
    velocityTarget.set(0, 0);
  };
  const canAnimate = () => !disposed && validSize && visible && !document.hidden && !contextLost;
  const schedule = () => {
    if (canAnimate() && !frame) frame = requestAnimationFrame(render);
  };
  const input = (event: Event) => {
    if (event.target !== textarea) return;
    typing = 1;
    measureTextFill();
    schedule();
  };

  function advanceMorph(delta: number) {
    typing *= Math.exp(-delta * 2.8);
    uniforms.uTyping.value = THREE.MathUtils.damp(uniforms.uTyping.value, typing, 12, delta);
    uniforms.uTextFill.value = THREE.MathUtils.damp(uniforms.uTextFill.value, textFill, 9, delta);
    // Let the opening coast to a stop while the current shape flows into the ridges.
    // If cleared mid-transition, continue unfolding from this same point.
    if (uniforms.uIntro.value < 1) {
      introSpeed = THREE.MathUtils.damp(introSpeed, 1 - targetMorph, 16, delta);
      const progress = uniforms.uIntro.value + (delta * introSpeed) / VISUAL.introSeconds;
      uniforms.uIntro.value = Math.min(1, progress);
    }
    if (uniforms.uMorph.value === targetMorph) return;

    // Keep position and momentum on reversal. Per-particle easing lives in GLSL.
    const speed = targetMorph ? 1 / VISUAL.settleSeconds : -1 / VISUAL.riseSeconds;
    morphVelocity = THREE.MathUtils.damp(morphVelocity, speed, 19, delta);
    const progress = uniforms.uMorph.value + delta * morphVelocity;
    uniforms.uMorph.value = THREE.MathUtils.clamp(progress, 0, 1);
    if (uniforms.uMorph.value === targetMorph) morphVelocity = 0;
    // At full settlement the opening has no weight. Retire it before any later rise.
    if (uniforms.uMorph.value === 1) uniforms.uIntro.value = 1;
  }

  function render(now: number) {
    frame = 0;
    if (!canAnimate()) return;
    if (preference.matches) {
      morphVelocity = 0;
      uniforms.uIntro.value = 1;
      uniforms.uMorph.value = targetMorph;
      uniforms.uTextFill.value = textFill;
      uniforms.uTyping.value = 0;
      uniforms.uPointer.value.set(0, 0, 0);
      uniforms.uVelocity.value.set(0, 0);
      renderer.render(scene, camera);
      if (import.meta.env.DEV) {
        host.setAttribute('data-motion', 'reduced');
        host.removeAttribute('data-performance');
      }
      return;
    }
    if (now < nextFrameAt) {
      schedule();
      return;
    }
    const interval = 1000 / VISUAL.fps;
    nextFrameAt = now + interval - ((now - nextFrameAt) % interval);
    const frameMs = now - (lastTime || now);
    const delta = Math.min(frameMs / 1000, 0.05);
    lastTime = now;
    elapsed += delta;
    uniforms.uTime.value = elapsed;
    advanceMorph(delta);
    const blend = 1 - Math.exp(-VISUAL.pointerDamping * delta);
    uniforms.uPointer.value.lerp(pointerTarget, blend);
    uniforms.uVelocity.value.lerp(velocityTarget, blend);
    pointerTarget.z *= Math.exp(-delta * 1.9);
    velocityTarget.multiplyScalar(Math.exp(-delta * 5));
    const submitStart = import.meta.env.DEV ? performance.now() : 0;
    renderer.render(scene, camera);
    if (import.meta.env.DEV) recordFrame(now, frameMs, performance.now() - submitStart);
    schedule();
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
      ridgeTexture.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
