export const vertexShader = /* glsl */ `
  uniform sampler2D uRibbon;
  uniform vec2 uWorld;
  uniform float uDpr;
  uniform float uTime;
  uniform float uMorph;
  uniform float uTyping;
  uniform vec3 uPointer;
  uniform vec2 uVelocity;
  uniform vec3 uPalette[6];
  uniform vec4 uStyle;
  uniform vec3 uPointerEffect;
  uniform float uFlowRate;
  uniform float uSettledOpacity;
  uniform float uFilamentWidth;
  uniform float uBackdropVisibility;
  // Fold visibility, peripheral visibility, fold highlight, auxiliary visibility.
  uniform vec4 uMaterialContrast;
  attribute vec4 aSeed;
  attribute float aFilament;
  varying vec3 vColor;
  varying float vAlpha;

  vec4 ribbonSample(float t, float row) {
    return texture2D(uRibbon, vec2((t * 511.0 + 0.5) / 512.0, (row + 0.5) / 9.0));
  }

  void main() {
    float t = fract(aSeed.x + uTime * uFlowRate * (1.0 - aSeed.z * 0.12));
    // A mild monotonic warp keeps slightly more samples in the left-hand opening.
    t = mix(t, t * t, 0.08);
    float morph = smoothstep(0.0, 1.0, uMorph);
    float filament = step(0.5, aFilament) * (1.0 - morph);
    float band = mix(-0.28, 0.44, step(1.5, aFilament));
    band += 0.035 * sin(t * 8.0 + aSeed.z * 0.7);
    // A fine core and softer shoulders, rather than an equally dense flat stripe.
    float fiberOffset = sign(aSeed.y) * pow(abs(aSeed.y), 1.45) * uFilamentWidth * 1.35;
    float w = mix(aSeed.y, band + fiberOffset, filament);
    float body = sign(w) * pow(abs(w), 1.12);
    w = mix(w, body, (1.0 - filament) * (1.0 - morph));
    float sheet = aSeed.z;
    vec4 spine = ribbonSample(t, sheet * 3.0);
    vec4 normal = ribbonSample(t, sheet * 3.0 + 1.0);
    vec4 binormal = ribbonSample(t, sheet * 3.0 + 2.0);
    // A rolled, cupped cross-section gives the sheet a front, back and folding edge.
    vec3 p = spine.xyz + normal.xyz * w * spine.w
      + binormal.xyz * (w * w - 0.35) * normal.w;
    p += binormal.xyz * sin(t * 19.0 + w * 3.0 - uTime * 0.65) * 0.018;
    // The same particle IDs settle onto three receding ridges, with a broad depth axis.
    float x = t * 2.08 - 1.04;
    float ridge = 0.36 * exp(-pow((x + 0.50 + sheet * 0.10) / 0.24, 2.0))
      + 0.50 * exp(-pow((x - 0.16 + sheet * 0.07) / 0.31, 2.0))
      + 0.29 * exp(-pow((x - 0.77) / 0.20, 2.0));
    vec3 mountain = vec3(x, -0.65 + ridge - sheet * 0.070 - (w + 1.0) * 0.065,
      w * 0.48 - sheet * 0.40);
    mountain.y += sin(t * 24.0 + w * 3.0 - uTime * 0.35) * 0.012;
    p = mix(p, mountain, morph);
    // Briefly loosen the weave in transit, rather than fading between two systems.
    p.y += sin(morph * 3.141593) * (aSeed.w - 0.5) * 0.18;
    p.z += sin(morph * 3.141593) * (aSeed.w - 0.5) * 0.28;
    p.y -= morph * uTyping * 0.035;
    vec2 distanceToPointer = p.xy - uPointer.xy;
    distanceToPointer.x *= uWorld.x / uWorld.y;
    float influence = exp(-dot(distanceToPointer, distanceToPointer) / uPointerEffect.x) * uPointer.z;
    // A tangential lift and depth bend: never radially evacuate a circular hole.
    p += vec3(0.025 + uVelocity.x * 0.06, uPointerEffect.y + uVelocity.y * 0.08, uPointerEffect.z)
      * influence * mix(1.0, 0.38, morph);
    p.xy *= uWorld;
    vec4 view = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * view;
    gl_PointSize = clamp((uStyle.x + aSeed.w * uStyle.y) * uDpr * 6.0 / -view.z, 0.8, 3.5);

    // sRGB hex stops are converted to Linear-sRGB by THREE.Color, interpolated
    // here, then converted once to output sRGB in the fragment shader.
    vec3 col = mix(uPalette[0], uPalette[1], smoothstep(0.0, 0.25, t));
    col = mix(col, uPalette[2], smoothstep(0.25, 0.48, t));
    col = mix(col, uPalette[3], smoothstep(0.48, 0.69, t));
    col = mix(col, uPalette[4], smoothstep(0.69, 0.84, t));
    col = mix(col, uPalette[5], smoothstep(0.84, 1.0, t));
    // Material weighting only: every particle keeps its existing position and path.
    float interior = 1.0 - smoothstep(0.38, 1.0, abs(w));
    float foldCore = exp(-pow((w - band) / 0.085, 2.0));
    float crossing = exp(-pow((t - 0.64) / 0.14, 2.0)) * interior;
    float crease = clamp(filament + foldCore * 0.45 + crossing * 0.22, 0.0, 1.0) * (1.0 - morph);
    vec3 surfaceNormal = normalize(binormal.xyz - normal.xyz * (2.0 * w * normal.w / max(spine.w, 0.01)));
    float faceLight = mix(0.015, 0.05, abs(surfaceNormal.z));
    vec3 pigment = mix(col, vec3(1.0), faceLight + crease * uMaterialContrast.z);
    // Keep distant sheets paler and the outermost particles airy.
    vColor = mix(pigment, vec3(1.0), sheet * 0.045 + (1.0 - interior) * 0.035);
    float start = smoothstep(0.0, 0.075, t);
    float tail = 1.0 - smoothstep(mix(0.84, 0.94, filament), 1.0, t);
    float edge = start * tail;
    float gauze = 0.58 + 0.42 * pow(abs(w), 1.8);
    float layers = mix(exp(-sheet * 0.46), 1.0 - sheet * 0.16, morph);
    float leftBackdrop = step(1.5, sheet) * (1.0 - smoothstep(0.48, 0.66, t)) * (1.0 - morph);
    layers *= mix(1.0, uBackdropVisibility, leftBackdrop);
    layers *= mix(1.0, uMaterialContrast.w, step(0.5, sheet) * (1.0 - morph));
    layers *= 1.0 - smoothstep(0.80, 0.98, t) * step(0.5, sheet) * (1.0 - morph);
    float foreground = 1.0 + 0.20 * (1.0 - step(0.5, sheet)) * (1.0 - morph);
    float weave = 1.0 + filament * 0.55;
    float perimeter = mix(1.0, 0.78, smoothstep(0.55, 1.0, abs(w)) * (1.0 - morph));
    float materialDensity = mix(uMaterialContrast.y, 1.10, interior) + crease * uMaterialContrast.x;
    materialDensity = mix(materialDensity, 1.0, morph);
    float opening = 1.0 + 0.15 * exp(-pow((t - 0.14) / 0.14, 2.0)) * (1.0 - morph);
    vAlpha = edge * gauze * (uStyle.z + aSeed.w * uStyle.w) * layers * weave * opening * foreground * perimeter * materialDensity
      * mix(1.0, uSettledOpacity, morph) * (1.0 - uTyping * morph * 0.16);
  }
`;

export const fragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float radius = length(gl_PointCoord - 0.5) * 2.0;
    float alpha = (1.0 - smoothstep(0.32, 1.0, radius)) * vAlpha;
    if (alpha < 0.005) discard;
    gl_FragColor = vec4(vColor, alpha);
    #include <colorspace_fragment>
  }
`;
