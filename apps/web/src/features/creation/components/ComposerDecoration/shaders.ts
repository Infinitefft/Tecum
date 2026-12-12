export const vertexShader = /* glsl */ `
  uniform sampler2D uRibbon;
  uniform sampler2D uRidges;
  uniform vec2 uRidgeFrame;
  uniform float uTextFill;
  uniform vec2 uWorld;
  uniform float uDpr;
  uniform float uTime;
  uniform float uIntro;
  uniform float uMorph;
  uniform float uTyping;
  uniform vec3 uPointer;
  uniform vec2 uVelocity;
  uniform vec3 uPalette[6];
  uniform float uFlowRate;
  attribute float aGrain;
  varying vec3 vColor;
  varying float vAlpha;
  varying vec2 vFiber;

  float bell(float x) { return exp(-x * x); }

  vec3 dye(float t) {
    vec3 color = mix(uPalette[0], uPalette[1], smoothstep(0.11, 0.25, t));
    color = mix(color, uPalette[2], smoothstep(0.400, 0.525, t));
    color = mix(color, uPalette[3], smoothstep(0.53, 0.657, t));
    color = mix(color, uPalette[4], smoothstep(0.71, 0.83, t));
    return mix(color, uPalette[5], smoothstep(0.81, 0.94, t));
  }

  void main() {
    // position stores material coordinates (length, width, veil) before projection.
    float sheet = position.z;
    float grain = aGrain;
    float w = position.y;
    // Offset neighboring sheets and strands without shifting either endpoint.
    float delay = 0.082 * sin(position.x * 6.283185 + 1.1 * sheet) + 0.052 * (grain - 0.5);
    float morph = smoothstep(0.0, 1.0, uMorph + delay * uMorph * (1.0 - uMorph) * 4.0);
    float speed = 1.0 - 0.075 * sheet;
    float drift = 0.024 * sin(4.0 * w + sheet + 0.34 * uTime) + 0.025 * w;
    float t = fract(position.x + uTime * uFlowRate * speed + drift);
    vec2 size = vec2(textureSize(uRibbon, 0));
    vec2 uv = (vec2((size.x - 1.0) * t, sheet) + 0.5) / size;
    vec4 rail = texture2D(uRibbon, uv);

    // A rolled cross-section travels from the tight fold towards the loose hem.
    // Project the spine onto its guide and let depth fan out the free edge.
    float phase = 15.0 * t - 0.64 * uTime + sheet * 2.3;
    float curl = sin(phase + w * 2.1);
    float silk = step(3.5, sheet);
    float span = mix(w * w, w, mix(0.24, 0.73, silk));
    float softness = 1.0 - smoothstep(0.02, 0.12, abs(rail.x - rail.y));
    float height = mix(rail.x, rail.y, span);
    float breeze = 0.009 * sin(13.0 * t - 0.89 * uTime);
    float y = height + breeze + 0.007 * curl + 0.002 * sin(26.0 * w + phase * 2.0);
    float x = 2.0 * t - 1.0;
    // A tall mobile composer leaves two lines for copy and a wrapping toolbar.
    float aspect = uWorld.x / uWorld.y;
    float compact = 1.0 - smoothstep(1.5, 4.3, aspect);
    float amplitude = 1.0 - 0.46 * compact;
    float roll = w * (0.27 + 0.08 * sin(phase * 0.57)) * cos(t * 10.0 + sheet);
    float z = rail.z + roll;
    vec2 guide = vec2(x, (1.0 - 2.0 * y) * amplitude);
    vec3 p = vec3(guide * (1.0 - rail.z / cameraPosition.z), z);
    p.x += w * 0.022 * sin(phase * 0.65) + (grain - 0.5) * 0.0012;
    float fray = mix(0.010, 0.13, softness) + 0.066 * span;
    fray *= 1.0 - 0.78 * silk;
    p.y += (grain - 0.5) * fray;
    p.x += span * (grain - 0.5) * 0.004;
    if (sheet > 0.5 && sheet < 3.5) {
      // Vary the loose fibers without roughening the front crease.
      p.y += sin(32.0 * w + phase) * 0.009 + (grain - 0.5) * 0.025;
    }

    // Unroll the five veils from a common filament. The blue-violet centre
    // opens first; the loose outer rows trace wider arcs back into the weave.
    float open = 1.0;
    float threadOpacity = 0.0;
    float threadSlope = 0.0;
    if (uIntro < 1.0) {
      float outward = abs(x);
      float dust = smoothstep(0.85, 1.0, w);
      float start = 0.02 + 0.24 * outward + 0.025 * sheet + 0.07 * w;
      float finish = 0.68 + 0.15 * outward + 0.021 * sheet + 0.065 * w + 0.02 * grain;
      open = smoothstep(start, finish, uIntro);
      float wave = 13.5 * (t - 0.47) - 0.56 * uTime;
      float reach = 0.72 + 0.13 * smoothstep(0.0, 0.46, uIntro);
      float spine = -0.075 + amplitude * (0.094 * sin(wave) + 0.021 * sin(2.0 * wave));
      threadSlope = -amplitude * (0.094 * cos(wave) + 0.042 * cos(2.0 * wave)) * 6.75 / reach;
      float angle = phase + 4.8 * w + 0.95 * uTime;
      float radius = 0.012 + 0.064 * span + 0.018 * grain;
      float scatter = dust * (grain - 0.5) * (0.86 + 0.26 * sin(phase));
      float depth = 0.16 * sin(angle) + 0.65 * scatter;
      vec2 thread = vec2(x * reach, spine + radius * cos(angle));
      thread += vec2(0.04 * sin(phase), 0.85 * amplitude) * scatter;
      thread.y += (grain - 0.5) * 0.018;
      vec3 seed = vec3(thread * (1.0 - depth / cameraPosition.z), depth);
      float arc = 4.0 * open * (1.0 - open);
      p = mix(seed, p, open);
      p.yz += arc * vec2(amplitude * (0.052 + 0.068 * sin(angle)), 0.22 * cos(angle));
      threadOpacity = (0.019 + 0.019 * grain + 0.19 * dust) * (1.0 + 0.65 * compact)
        * (0.54 + 0.46 * smoothstep(0.0, 0.14, uIntro)) * (1.0 - 0.55 * outward);
    }

    float ridgeSlope = 0.0;
    float ridgeOpacity = 0.0;
    float highlight = 0.0;
    if (morph > 0.0) {
      vec4 ridge = texture2D(uRidges, uv);
      vec2 next = texture2D(uRidges, uv + vec2(0.004, 0.0)).xy;
      float across = mix(w * w, w, 0.27 + 0.40 * silk);
      float crest = mix(ridge.x, ridge.y, across);
      float amplitudeY = uRidgeFrame.y * (1.0 - 0.55 * uTextFill);
      ridgeSlope = (mix(next.x, next.y, across) - crest) * amplitudeY / 0.008;
      float ripple = 0.004 * sin(13.0 * t - 0.56 * uTime)
        + 0.002 * sin(phase + 9.0 * w) + 0.005 * uTyping;
      float fringe = (grain - 0.5) * (0.006 + 0.025 * across) * (1.0 - 0.81 * silk);
      if (sheet == 2.0) fringe += (grain - 0.5) * 0.044 * bell((t - 0.36) / 0.08);
      float level = uRidgeFrame.x + (0.82 - crest + fringe - ripple) * amplitudeY;
      // A wrapped mobile toolbar leaves an extra gap below the last line.
      level -= 0.09 * compact * uTextFill;
      float bend = (w - 0.10) * 0.19 * sin(9.0 * t + sheet);
      vec3 mountain = vec3(vec2(x, level) * (1.0 - ridge.z / cameraPosition.z), ridge.z + bend);
      mountain.x += 0.012 * w * sin(phase * 0.55) + 0.0012 * (grain - 0.5);
      // A narrow glint travels along the lip and catches the veils behind it.
      float lip = texture2D(uRidges, vec2(uv.x, 4.5 / size.y)).x;
      float front = texture2D(uRidges, vec2(uv.x, 0.5 / size.y)).x;
      highlight = max(bell((crest - lip - fringe) / 0.004),
        bell((crest - front - fringe) / 0.0035));
      p = mix(p, mountain, morph);

      // Curl gently on the way down or up. Zero displacement at both ends.
      float transit = 4.0 * morph * (1.0 - morph);
      p.x += transit * 0.027 * sin(phase + 2.0 * w);
      p.yz += transit * vec2(0.048 * curl, 0.20 * (w - 0.5));
      ridgeOpacity = ridge.w * (0.45 + 0.17 * grain) * (1.0 - smoothstep(0.75, 1.12, w));
      ridgeOpacity *= 1.0 - 0.57 * uTextFill;
      if (sheet == 2.0) ridgeOpacity *= 1.0 + 0.55 * bell((t - 0.59) / 0.08) * bell(w / 0.25);
      if (sheet == 0.0) ridgeOpacity *= 1.0 - 0.33 * bell((t - 0.51) / 0.10) * across;
    }

    vec2 distanceToPointer = p.xy / (1.0 - p.z / cameraPosition.z) - uPointer.xy;
    distanceToPointer.x *= aspect;
    float influence = exp(-dot(distanceToPointer, distanceToPointer) / 0.27) * uPointer.z;
    // Lift the fabric in the drag direction, preserving the local weave.
    p += vec3(0.014 * uVelocity.x, 0.083 + 0.056 * uVelocity.y, 0.08)
      * influence * mix(1.0, 0.32, morph);
    p.xy *= uWorld;
    vec4 view = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * view;
    // Align the foreground threads with the local projected slope.
    float rim = 1.0 - smoothstep(0.0, 0.48, w);
    float stretch = max(silk, 0.60 * rim);
    stretch = mix(stretch, max(stretch, 0.96 - 0.92 * span), morph);
    vFiber = vec2(0.0);
    if (stretch > 0.0) {
      vec2 next = texture2D(uRibbon, uv + vec2(0.004, 0.0)).xy;
      float slope = (mix(next.x, next.y, span) - height) * amplitude / 0.004;
      if (uIntro < 1.0) slope = mix(threadSlope, slope, open);
      slope = mix(slope, ridgeSlope, morph);
      vFiber = stretch * normalize(vec2(-slope * uWorld.y, uWorld.x));
    }
    float diameter = (1.58 + grain * 0.55 + span * 0.18) * (1.0 + stretch * 0.66);
    gl_PointSize = clamp(diameter * uDpr * cameraPosition.z / -view.z, 1.0, 7.0);
    float sheen = silk * bell((w - 0.035) * 12.0);
    vColor = mix(dye(t), vec3(1.0), 0.055 + span * 0.105 + 0.91 * sheen);
    float fade = smoothstep(0.016, 0.116, t) * (1.0 - smoothstep(0.953, 1.0, t));
    float opacity = rail.w * (0.44 + 0.34 * grain + 0.10 * rim) * (1.0 - smoothstep(0.82, 1.16, w));
    // The counter-fold dissolves above the valley and sharpens into the pink hem.
    if (sheet == 2.0) opacity *= 1.0 - 0.83 * rim * bell((t - 0.34) / 0.104);
    if (uIntro < 1.0) opacity = mix(threadOpacity, opacity, open);
    if (morph > 0.0) {
      float tint = t + 0.063 * bell((t - 0.43) / 0.162);
      vec3 pigment = mix(dye(tint), vec3(1.0), 0.018 + 0.072 * span + 0.92 * max(sheen, highlight));
      vColor = mix(vColor, pigment, morph);
      float endFade = smoothstep(0.0, 0.024, t) * (1.0 - smoothstep(0.975, 1.0, t));
      fade = mix(fade, endFade, morph);
    }
    vAlpha = fade * mix(opacity, ridgeOpacity, morph) * (1.0 - compact * 0.44);
  }
`;

export const fragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying vec2 vFiber;
  void main() {
    vec2 xy = (gl_PointCoord - 0.5) * 2.0;
    float across = dot(xy, vFiber);
    float radius = sqrt(dot(xy, xy) + 3.65 * across * across);
    float alpha = (1.0 - smoothstep(0.12, 1.0, radius)) * vAlpha;
    if (alpha < 0.005) discard;
    gl_FragColor = vec4(vColor, alpha);
    #include <colorspace_fragment>
  }
`;
