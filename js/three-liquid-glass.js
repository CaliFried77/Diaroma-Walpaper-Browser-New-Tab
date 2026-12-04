/* THREE LIQUID GLASS — Weightless, Transparent Three.js + WebGL 2.0 + GLSL ES 3.00 Optical Glass Engine.
   - Procedural HDR Equirectangular Sky Dome rendered into a shared THREE.WebGLRenderTarget
     (natural zenith-to-horizon radiance + soft directional sun/moon light — zero artificial bottom-stuck lamps).
   - 2-Pass Separable Optical Scattering RenderTarget (half-res, active only when glass widgets render)
     for airy, pixel-art-respectful translucency on dense reading sheets while floating widgets stay crystal-sharp.
   - Real-time GLSL ES 3.00 Dielectric Liquid Glass Shader:
     * Depth created strictly via optical thickness, Snell's Law refraction (IOR 1.50), dielectric Fresnel (F0 = 0.04)
       and natural surface reflections — ZERO heavy drop shadows, ZERO metallic grooves, ZERO embossed plastic bevels.
     * Slim, precision-polished optical meniscus tailored per widget role so crisp 16-bit pixel-art behind the glass
       retains its character while bending authentically along the curved glass rim.
     * Whisper-fine Cauchy RGB chromatic dispersion strictly at grazing edges, natural top-to-side light flow,
       and fluid mouse/touch parallax reflections + subtle refractive liquid tap ripples. */

// ============================================================================
// BÖLÜM BAŞI: THREE.JS WEBGL2 OPTİK SIVI CAM SHADER VE HDR ÇEVRE HARİTASI
// ============================================================================

export const MAX_GLASS_RECTS = 36;

// Biome-matched HDR Environment Lighting Profiles (Day & Night)
// Values > 1.0 encode genuine HDR radiance via RGBM (max range 8.0)
export const BIOME_HDR_PALETTES = Object.freeze({
    0: { // Default / Neutral Studio
        day:   { zenith: [0.46, 0.72, 1.05], horizon: [1.02, 1.12, 1.24], ground: [0.16, 0.22, 0.18], sun: [4.2, 4.0, 3.6], sunDir: [-0.46, 0.60, 0.65] },
        night: { zenith: [0.06, 0.11, 0.22], horizon: [0.20, 0.28, 0.42], ground: [0.04, 0.06, 0.09], sun: [2.2, 2.5, 3.1], sunDir: [-0.42, 0.60, 0.68] },
    },
    1: { // Kyoto Zen Garden & Koi Pond
        day:   { zenith: [0.48, 0.74, 1.02], horizon: [1.08, 1.08, 0.98], ground: [0.16, 0.26, 0.22], sun: [4.6, 4.2, 3.4], sunDir: [-0.48, 0.56, 0.67] },
        night: { zenith: [0.05, 0.09, 0.18], horizon: [0.26, 0.24, 0.22], ground: [0.06, 0.10, 0.11], sun: [2.5, 2.3, 2.0], sunDir: [-0.44, 0.56, 0.70] },
    },
    2: { // Sunlit Meadow & Honeybees
        day:   { zenith: [0.38, 0.68, 1.08], horizon: [1.06, 1.18, 1.28], ground: [0.22, 0.34, 0.16], sun: [4.8, 4.5, 3.8], sunDir: [-0.42, 0.62, 0.66] },
        night: { zenith: [0.05, 0.09, 0.20], horizon: [0.18, 0.26, 0.38], ground: [0.05, 0.08, 0.07], sun: [2.2, 2.6, 3.2], sunDir: [-0.40, 0.60, 0.69] },
    },
    3: { // Coral Lagoon & Sunken Atlantis
        day:   { zenith: [0.30, 0.80, 1.02], horizon: [0.68, 1.10, 1.20], ground: [0.12, 0.34, 0.38], sun: [4.0, 4.6, 4.5], sunDir: [-0.36, 0.66, 0.66] },
        night: { zenith: [0.04, 0.14, 0.24], horizon: [0.12, 0.36, 0.46], ground: [0.04, 0.14, 0.20], sun: [2.0, 2.9, 3.4], sunDir: [-0.36, 0.64, 0.68] },
    },
    4: { // Arctic Aurora & Fox
        day:   { zenith: [0.42, 0.68, 1.00], horizon: [1.06, 1.16, 1.26], ground: [0.36, 0.44, 0.52], sun: [4.2, 4.4, 4.7], sunDir: [-0.48, 0.52, 0.70] },
        night: { zenith: [0.06, 0.20, 0.26], horizon: [0.20, 0.52, 0.48], ground: [0.08, 0.14, 0.20], sun: [2.1, 3.4, 3.1], sunDir: [-0.38, 0.62, 0.69] },
    },
    5: { // Botanical Conservatory
        day:   { zenith: [0.44, 0.74, 1.04], horizon: [1.10, 1.14, 1.08], ground: [0.20, 0.32, 0.18], sun: [4.7, 4.4, 3.7], sunDir: [-0.44, 0.60, 0.67] },
        night: { zenith: [0.06, 0.10, 0.20], horizon: [0.28, 0.24, 0.22], ground: [0.06, 0.10, 0.07], sun: [2.7, 2.3, 1.9], sunDir: [-0.42, 0.56, 0.71] },
    },
    6: { // Tropical Rainforest
        day:   { zenith: [0.36, 0.72, 0.94], horizon: [0.98, 1.12, 0.90], ground: [0.14, 0.30, 0.18], sun: [4.5, 4.4, 3.4], sunDir: [-0.40, 0.64, 0.66] },
        night: { zenith: [0.04, 0.12, 0.16], horizon: [0.14, 0.32, 0.30], ground: [0.04, 0.10, 0.08], sun: [2.1, 2.8, 2.9], sunDir: [-0.38, 0.60, 0.70] },
    },
    7: { // Wetland Sanctuary
        day:   { zenith: [0.40, 0.70, 1.02], horizon: [1.06, 1.14, 1.06], ground: [0.18, 0.30, 0.22], sun: [4.6, 4.3, 3.6], sunDir: [-0.46, 0.58, 0.67] },
        night: { zenith: [0.05, 0.10, 0.18], horizon: [0.22, 0.26, 0.32], ground: [0.05, 0.09, 0.10], sun: [2.5, 2.5, 2.2], sunDir: [-0.42, 0.58, 0.70] },
    },
    8: { // Halfmoon Betta ADA Nature Aquarium
        day:   { zenith: [0.38, 0.80, 0.96], horizon: [0.78, 1.14, 1.14], ground: [0.16, 0.34, 0.26], sun: [4.2, 4.7, 4.4], sunDir: [-0.34, 0.68, 0.65] },
        night: { zenith: [0.05, 0.16, 0.24], horizon: [0.14, 0.36, 0.44], ground: [0.05, 0.14, 0.16], sun: [2.1, 3.0, 3.3], sunDir: [-0.36, 0.64, 0.68] },
    },
});

export function getBiomeHdrPalette(profileId, isLight) {
    const entry = BIOME_HDR_PALETTES[profileId] || BIOME_HDR_PALETTES[0];
    return isLight ? entry.day : entry.night;
}

export const FULLSCREEN_VERT_SRC = `precision highp float;
in vec3 position;
out vec2 vUv;
void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

// Procedural HDR Equirectangular Sky Dome (RGBM encoded, range 0..8 HDR)
// Clean continuous natural sky & soft directional light — zero artificial bottom-rim bounce lamps!
export const HDR_ENV_FRAG_SRC = `precision highp float;

uniform vec3 uZenithCol;
uniform vec3 uHorizonCol;
uniform vec3 uGroundCol;
uniform vec3 uSunCol;
uniform vec3 uSunDir;
uniform float uIsLight;
uniform float uOvercast;

in vec2 vUv;
out vec4 fragColor;

const float PI = 3.14159265359;

vec4 encodeRGBM(vec3 hdrCol) {
    vec3 c = max(hdrCol, vec3(0.0)) / 8.0;
    float m = clamp(max(max(c.r, c.g), max(c.b, 1e-5)), 0.0, 1.0);
    m = ceil(m * 255.0) / 255.0;
    return vec4(clamp(c / max(m, 1e-5), 0.0, 1.0), m);
}

void main() {
    // Equirectangular uv -> 3D world reflection direction (+Y up, +Z toward viewer)
    float phi = (vUv.x - 0.5) * 2.0 * PI;
    float theta = (vUv.y - 0.5) * PI;
    vec3 dir = normalize(vec3(
        cos(theta) * sin(phi),
        sin(theta),
        cos(theta) * cos(phi)
    ));

    float elev = dir.y;
    vec3 skyCol;
    if (elev >= 0.0) {
        float hFade = pow(1.0 - clamp(elev, 0.0, 1.0), 2.1);
        skyCol = mix(uZenithCol, uHorizonCol, hFade);

        // Gentle organic atmospheric cloud veil for smooth curved glass reflections
        float cloudW1 = sin(phi * 2.0 + elev * 4.2) * 0.5 + 0.5;
        float cloudW2 = cos(phi * 3.0 - elev * 6.0 + 1.1) * 0.5 + 0.5;
        float cloudBand = smoothstep(0.08, 0.48, elev) * (1.0 - smoothstep(0.60, 0.94, elev));
        float cloudVal = smoothstep(0.36, 0.88, cloudW1 * 0.6 + cloudW2 * 0.4) * cloudBand;
        skyCol += mix(vec3(0.24, 0.30, 0.38), vec3(0.76, 0.80, 0.84), uIsLight) * cloudVal * (0.34 - 0.10 * uOvercast);
    } else {
        // Calm, natural ground falloff — NO artificial bright bottom reflection bar!
        float gFade = pow(clamp(-elev, 0.0, 1.0), 0.62);
        skyCol = mix(uHorizonCol * 0.34, uGroundCol * 0.68, gFade);
    }

    // Natural HDR Sun / Moon atmospheric lobe distributed softly across upper sky
    vec3 sunD = normalize(uSunDir);
    float sDot = max(dot(dir, sunD), 0.0);
    float sunHalo = pow(sDot, 8.0) * (0.22 - 0.08 * uOvercast);
    float sunCore = pow(sDot, 64.0) * (0.68 - 0.22 * uOvercast);
    float sunSpec = smoothstep(0.988, 0.999, sDot) * (0.85 - 0.28 * uOvercast);
    skyCol += uSunCol * (sunHalo + sunCore + sunSpec);

    fragColor = encodeRGBM(skyCol);
}`;

// 9-tap Separable Optical Scattering Shader (half-res RenderTarget)
export const OPTICAL_BLUR_FRAG_SRC = `precision highp float;

uniform sampler2D uSourceTex;
uniform vec2 uTexelStep;

in vec2 vUv;
out vec4 fragColor;

void main() {
    vec3 sum = texture(uSourceTex, vUv).rgb * 0.20416369;
    vec2 s1 = uTexelStep * 1.407333;
    vec2 s2 = uTexelStep * 3.294215;
    vec2 s3 = uTexelStep * 5.201540;
    sum += (texture(uSourceTex, clamp(vUv + s1, 0.001, 0.999)).rgb +
            texture(uSourceTex, clamp(vUv - s1, 0.001, 0.999)).rgb) * 0.30400500;
    sum += (texture(uSourceTex, clamp(vUv + s2, 0.001, 0.999)).rgb +
            texture(uSourceTex, clamp(vUv - s2, 0.001, 0.999)).rgb) * 0.08270600;
    sum += (texture(uSourceTex, clamp(vUv + s3, 0.001, 0.999)).rgb +
            texture(uSourceTex, clamp(vUv - s3, 0.001, 0.999)).rgb) * 0.01120716;
    fragColor = vec4(sum, 1.0);
}`;

// Weightless, Pure-Optics Dielectric Liquid Glass Pass (GLSL ES 3.00)
export const LIQUID_GLASS_FRAG_SRC = `precision highp float;

uniform sampler2D uPostTex;
uniform sampler2D uSoftTex;
uniform sampler2D uHdrEnvTex;
uniform vec2 uViewportSize;
uniform vec2 uPointerPos;
uniform vec2 uPointerVel;
uniform float uGlassTime;
uniform float uGlassRoughness; // 0.0 (ultra-clear pixel-faithful glass) .. 1.0 (soft frosted glass)
uniform float uGlassTintAlpha; // subtle glass opacity preference (0.25 .. 1.0)
uniform int uIsLight;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform int uGlassCount;
uniform vec4 uGlassBox[${MAX_GLASS_RECTS}];    // (cx, cy, hw, hh)
uniform vec4 uGlassStyle[${MAX_GLASS_RECTS}];  // (radius, bezelW, hoverSpring, kind)
uniform vec4 uGlassMotion[${MAX_GLASS_RECTS}]; // (pressSpring, rippleAge, rippleLocalX, rippleLocalY)

in vec2 vUv;
out vec4 fragColor;

const float PI = 3.14159265359;
const float INV_2PI = 0.15915494309;
const float INV_PI = 0.31830988618;

float sdRoundBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

// C1-smooth finite-difference SDF normal (eliminates 45-deg corner miter creases on rounded glass cards!)
vec2 sdRoundBoxGrad(vec2 p, vec2 b, float r) {
    const float e = 1.35;
    float dx = sdRoundBox(p + vec2(e, 0.0), b, r) - sdRoundBox(p - vec2(e, 0.0), b, r);
    float dy = sdRoundBox(p + vec2(0.0, e), b, r) - sdRoundBox(p - vec2(0.0, e), b, r);
    float len = length(vec2(dx, dy));
    return len > 1e-4 ? vec2(dx, dy) / len : vec2(0.0, -1.0);
}

vec2 cssToUv(vec2 pCss) {
    return vec2(
        clamp(pCss.x / max(1.0, uViewportSize.x), 0.001, 0.999),
        clamp(1.0 - (pCss.y / max(1.0, uViewportSize.y)), 0.001, 0.999)
    );
}

vec3 decodeRGBM(vec4 rgbm) {
    return rgbm.rgb * (rgbm.a * 8.0);
}

vec3 sampleHdrEnv(vec3 dir) {
    vec3 d = normalize(dir);
    float u = atan(d.x, d.z) * INV_2PI + 0.5;
    float v = asin(clamp(d.y, -1.0, 1.0)) * INV_PI + 0.5;
    return decodeRGBM(texture(uHdrEnvTex, vec2(fract(u), clamp(v, 0.004, 0.996))));
}

vec3 sampleHdrEnvSoft(vec3 dir, float spread) {
    vec3 c0 = sampleHdrEnv(dir);
    if (spread < 0.025) return c0;
    vec3 up = abs(dir.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 t = normalize(cross(up, dir));
    vec3 b = cross(dir, t);
    vec3 acc = c0 * 0.44;
    acc += sampleHdrEnv(dir + t * spread) * 0.14;
    acc += sampleHdrEnv(dir - t * spread) * 0.14;
    acc += sampleHdrEnv(dir + b * spread) * 0.14;
    acc += sampleHdrEnv(dir - b * spread) * 0.14;
    return acc;
}

// Filmic ACES highlight tone mapping (keeps subtle HDR glass reflections silky & natural)
vec3 acesHighlight(vec3 x) {
    const float a = 2.51;
    const float b = 0.03;
    const float c = 2.43;
    const float d = 0.59;
    const float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

// Crisp pixel-respectful transmission with optional subtle optical scattering
vec3 sampleOpticalGlass(vec2 pCss, float frostAmount) {
    vec2 uv = cssToUv(pCss);
    vec3 sharp = texture(uPostTex, uv).rgb;
    if (frostAmount < 0.015) return sharp;
    vec3 soft = texture(uSoftTex, uv).rgb;
    if (frostAmount < 0.42) {
        return mix(sharp, soft, frostAmount * 1.45);
    }
    vec2 px = (1.0 / max(vec2(1.0), uViewportSize)) * (1.4 + frostAmount * 2.4);
    vec3 sc = soft * 0.48;
    sc += texture(uSoftTex, clamp(uv + vec2( px.x,  px.y * 0.6), 0.001, 0.999)).rgb * 0.13;
    sc += texture(uSoftTex, clamp(uv + vec2(-px.x,  px.y * 0.6), 0.001, 0.999)).rgb * 0.13;
    sc += texture(uSoftTex, clamp(uv + vec2( px.x * 0.6, -px.y), 0.001, 0.999)).rgb * 0.13;
    sc += texture(uSoftTex, clamp(uv + vec2(-px.x * 0.6, -px.y), 0.001, 0.999)).rgb * 0.13;
    return mix(sharp, sc, clamp(frostAmount, 0.0, 0.92));
}

// GGX Microfacet Specular Distribution for smooth dielectric glass sheen
float ggxSpec(vec3 N, vec3 V, vec3 L, float rough) {
    vec3 H = normalize(V + L);
    float NoH = max(dot(N, H), 0.0);
    float a = max(0.03, rough * rough);
    float a2 = a * a;
    float denom = NoH * NoH * (a2 - 1.0) + 1.0;
    return a2 / max(PI * denom * denom, 1e-4);
}

void main() {
    vec2 pCss = vec2(vUv.x, 1.0 - vUv.y) * uViewportSize;
    vec3 col = texture(uPostTex, vUv).rgb;
    float lightF = float(uIsLight);
    vec3 V = vec3(0.0, 0.0, 1.0);
    vec3 sunD = normalize(uSunDir);

    for (int i = 0; i < ${MAX_GLASS_RECTS}; i++) {
        if (i >= uGlassCount) break;
        vec4 box = uGlassBox[i];
        vec4 st = uGlassStyle[i];
        vec4 mot = uGlassMotion[i];
        vec2 center = box.xy;
        vec2 halfSize = box.zw;

        // Tight AABB reject (no giant drop-shadow apron!)
        if (abs(pCss.x - center.x) > halfSize.x + 14.0 || abs(pCss.y - center.y) > halfSize.y + 16.0) {
            continue;
        }

        float rad = min(st.x, min(halfSize.x, halfSize.y));
        float minHalf = max(4.0, min(halfSize.x, halfSize.y));
        float bezelW = clamp(st.y, 4.5, minHalf * 0.52);
        float hoverF = clamp(st.z, 0.0, 1.0);
        float kind = st.w; // 0=pill/round button, 1=card/search/music/system/focus, 2=popover/modal/drawer
        float pressF = clamp(mot.x, 0.0, 1.0);
        float rippleAge = mot.y;
        vec2 rippleLocal = mot.zw;

        // Subtle elastic tactile micro-response (never heavy jump/emboss)
        vec2 effHalf = halfSize + vec2(hoverF * 0.45 - pressF * 0.55);
        vec2 pLocal = pCss - center;
        float effRad = min(rad, min(effHalf.x, effHalf.y));
        float d = sdRoundBox(pLocal, effHalf, effRad);

        // ------------------------------------------------------------------
        // 1. FEATHER-LIGHT OPTICAL SEPARATION BREATH (ZERO EMBOSSED DROP SHADOW!)
        // ------------------------------------------------------------------
        if (d > -0.75 && d < 12.0) {
            float outMask = smoothstep(-0.75, 0.85, d);
            // Imperceptible feather-wide light attenuation (~3.5% pills/cards, ~7% modals — zero dark shadow shelf!)
            float softBreath = exp(-max(d, 0.0) * 0.16) * (kind > 1.5 ? 0.072 : 0.036) * (1.0 + 0.15 * hoverF);
            col *= (1.0 - softBreath * outMask);
        }

        // ------------------------------------------------------------------
        // 2. WEIGHTLESS PURE-OPTICS DIELECTRIC LIQUID GLASS
        // ------------------------------------------------------------------
        if (d < 0.85) {
            float edgeAA = smoothstep(0.85, -0.75, d);
            vec2 grad = sdRoundBoxGrad(pLocal, effHalf, effRad);
            float depthIn = max(-d, 0.0);

            // Detect circular icon buttons for balanced radial lens optics
            float aspectRatio = max(effHalf.x, effHalf.y) / max(1.0, min(effHalf.x, effHalf.y));
            float isCircular = smoothstep(1.30, 1.04, aspectRatio) * smoothstep(0.75, 0.96, rad / minHalf);

            // Precision-slim curved glass edge (never thick metallic/plastic capsule wall!)
            float effBezel = mix(bezelW, minHalf * 0.44, isCircular * 0.45);
            float u = clamp(depthIn / max(effBezel, 1.0), 0.0, 1.0); // 0=outer glass edge .. 1=clear interior

            // Smooth C2 dielectric meniscus slope (max ~1.28: crisp edge refraction without melting pixel art!)
            float oneMinusU = 1.0 - u;
            float smoothRim = oneMinusU * oneMinusU * (3.0 - 2.0 * oneMinusU);
            float rimSlopeMag = smoothRim * mix(1.08, 1.28, isCircular * 0.6 + (kind < 0.5 ? 0.2 : 0.0));

            // Gentle continuous convex optical curvature across glass surface so light distributes naturally
            float domeStrength = kind > 1.5
                ? 0.024
                : (kind > 0.5 ? 0.042 : mix(0.068, 0.125, isCircular));
            vec2 normP = pLocal / max(effHalf, vec2(1.0));
            vec2 domeSlope = normP * domeStrength * (1.0 - 0.14 * pressF);

            // Silky mouse/touch proximity fluid pull (zero bright hotspot dot)
            vec2 ptrWave = vec2(0.0);
            float ptrSheen = 0.0;
            bool hasPtr = uPointerPos.x > -200.0;
            if (hasPtr) {
                vec2 toPtr = pCss - uPointerPos;
                float ptrDist = length(toPtr);
                float maxR = kind > 1.5 ? 200.0 : 145.0;
                if (ptrDist < maxR) {
                    float att = exp(-ptrDist * 0.018);
                    vec2 dirPtr = ptrDist > 0.5 ? (toPtr / ptrDist) : vec2(0.0);
                    ptrWave = dirPtr * att * 0.055 * (0.45 + 0.55 * hoverF)
                            + clamp(uPointerVel * 0.0022, vec2(-0.08), vec2(0.08)) * att;
                    ptrSheen = exp(-ptrDist * 0.014) * (0.022 + 0.024 * hoverF);
                }
            }

            // Subtle physical refractive liquid ripple on click / touch tap
            vec2 clickWave = vec2(0.0);
            if (rippleAge > 0.0 && rippleAge < 1.15) {
                vec2 rVec = pLocal - rippleLocal;
                float rDist = length(rVec);
                float waveFront = rippleAge * 170.0;
                float ringEnv = exp(-abs(rDist - waveFront) * 0.085) * exp(-rippleAge * 3.6);
                float waveOsc = sin((rDist - waveFront) * 0.28);
                vec2 rDir = rDist > 0.5 ? (rVec / rDist) : vec2(0.0);
                clickWave = rDir * (waveOsc * ringEnv * 0.22);
            }

            // Physical 2D-CSS & 3D-World (+Y up) surface normals
            vec2 totalGrad = grad * (rimSlopeMag * (1.0 + 0.10 * hoverF + 0.12 * pressF))
                           + domeSlope
                           + ptrWave
                           + clickWave;
            vec3 N_css = normalize(vec3(totalGrad.x, totalGrad.y, 1.0));
            vec3 N_world = normalize(vec3(totalGrad.x, -totalGrad.y, 1.0));

            // --------------------------------------------------------------
            // 2A. PIXEL-HARMONIOUS SNELL'S LAW REFRACTION & SUBTLE DISPERSION
            // --------------------------------------------------------------
            float thicknessBase = kind > 1.5
                ? 13.0
                : (kind > 0.5 ? 12.8 : mix(9.8, 12.8, isCircular));
            float localThickness = thicknessBase * (0.65 + 0.35 * (1.0 - smoothRim * 0.45)) * (1.0 + 0.08 * hoverF - 0.06 * pressF);

            // Physical Snell refraction for clear optical glass (n_G = 1.500, n_R = 1.484, n_B = 1.518)
            vec3 refrG = refract(vec3(0.0, 0.0, -1.0), N_css, 1.0 / 1.500);
            vec2 dispG = (refrG.xy / max(abs(refrG.z), 0.36)) * localThickness;

            // Delicate lens depth pull (keeps pixel-art geometry crisp & recognizable!)
            float magFactor = kind > 1.5 ? 0.005 : (kind > 0.5 ? 0.012 : mix(0.018, 0.036, isCircular));
            vec2 lensOffset = dispG - pLocal * magFactor;

            // Pixel-Art Preserving Dual-Zone Clarity:
            // - Floating pills/buttons (kind 0): crisp clear crystal at default (zero unneeded blur!)
            // - Cards/Search/Music/System/Focus (kind 1): ultra-light optical silk (0.08..0.14) preserving pixel silhouettes
            // - Popovers/Modals (kind 2): airy translucent crystal (0.36..0.48) — legible & luminous, never muddy!
            float interiorMask = smoothstep(0.18, 0.85, u);
            float baseFrost = kind > 1.5
                ? clamp(0.38 + uGlassRoughness * 0.34, 0.32, 0.74)
                : (kind > 0.5
                    ? clamp(0.08 + uGlassRoughness * 0.34, 0.04, 0.52)
                    : clamp(uGlassRoughness * 0.28, 0.0, 0.42));
            float frostLocal = baseFrost * interiorMask;

            vec3 refractedCol = sampleOpticalGlass(pCss + lensOffset, frostLocal);

            // Whisper-delicate Cauchy RGB chromatic dispersion strictly on outer grazing bevel
            float grazing = clamp(1.0 - N_css.z, 0.0, 1.0);
            float dispWeight = smoothstep(0.08, 0.46, grazing) * (0.38 + 0.10 * hoverF);
            if (dispWeight > 0.01) {
                vec3 refrR = refract(vec3(0.0, 0.0, -1.0), N_css, 1.0 / 1.484);
                vec3 refrB = refract(vec3(0.0, 0.0, -1.0), N_css, 1.0 / 1.518);
                vec2 dispR = (refrR.xy / max(abs(refrR.z), 0.36)) * localThickness - pLocal * magFactor;
                vec2 dispB = (refrB.xy / max(abs(refrB.z), 0.36)) * localThickness - pLocal * magFactor;
                float rCh = sampleOpticalGlass(pCss + dispR, frostLocal * 0.35).r;
                float bCh = sampleOpticalGlass(pCss + dispB, frostLocal * 0.35).b;
                refractedCol = mix(refractedCol, vec3(rCh, refractedCol.g, bCh), dispWeight);
            }

            // Preserve crisp, vivid pixel-art color fidelity through pure low-iron crystal glass
            float bgLum = dot(refractedCol, vec3(0.2126, 0.7152, 0.0722));
            refractedCol = clamp(mix(vec3(bgLum), refractedCol, 1.06), 0.0, 1.0);

            // Airy, high-transparency optical body (ZERO heavy dark grey tint, ZERO plastic fog!)
            // Gently lifts dark areas with airy crystal presence, and applies light neutral contrast
            // strictly when needed over very bright snow/clouds or dense popover reading panels.
            float brightGuard = smoothstep(0.46, 0.88, bgLum);
            float subtleTint = kind > 1.5
                ? mix(0.22, 0.40, smoothstep(0.20, 0.86, bgLum)) * uGlassTintAlpha
                : (kind > 0.5
                    ? mix(0.04, 0.24, brightGuard) * uGlassTintAlpha
                    : mix(0.02, 0.18, brightGuard) * uGlassTintAlpha);
            vec3 glassBodyTint = mix(vec3(0.09, 0.11, 0.14), vec3(0.06, 0.075, 0.10), lightF);
            vec3 transmitted = mix(refractedCol, glassBodyTint, subtleTint * (0.45 + 0.55 * interiorMask));

            // Subtle crystal internal luminance on dark scenes so glass feels airy & luminous rather than gloomy
            float darkLift = (1.0 - smoothstep(0.12, 0.45, bgLum)) * (kind > 1.5 ? 0.032 : 0.042);
            transmitted += vec3(0.92, 0.96, 1.0) * (darkLift + 0.018 * hoverF);

            // --------------------------------------------------------------
            // 2B. TRUE DIELECTRIC SCHLICK FRESNEL + NATURAL HDR SKY REFLECTION
            //     (Zero metallic mirror saturation! Zero dark TIR groove!)
            // --------------------------------------------------------------
            float NoV = clamp(dot(N_world, V), 0.0, 1.0);
            float fresnel = 0.04 + 0.96 * pow(1.0 - NoV, 5.0);

            // Smooth mouse / touch environmental parallax tilt
            vec2 ptrTilt = hasPtr ? clamp((uPointerPos - center) / 420.0, vec2(-1.0), vec2(1.0)) : vec2(0.0);
            vec3 R_world = reflect(vec3(0.0, 0.0, -1.0), N_world);
            R_world = normalize(R_world + vec3(ptrTilt.x * 0.22, -ptrTilt.y * 0.18, 0.0));

            vec3 hdrEnv = sampleHdrEnvSoft(R_world, 0.08 + frostLocal * 0.18);
            vec3 reflTone = acesHighlight(hdrEnv * mix(0.55, 0.68, lightF));

            // Dielectric glass transmits ~85-95% in center and reflects gracefully up to ~28% at grazing rim
            float envMix = clamp(fresnel * (0.42 + 0.14 * hoverF), 0.0, 0.30);
            // Smooth broad diagonal surface reflection flowing naturally across the entire dome (never stuck to bottom!)
            float naturalSurfFlow = smoothstep(-0.35, 0.85, -normP.y * 0.65 - normP.x * 0.35 + ptrTilt.x * 0.25) * 0.048;
            envMix = clamp(envMix + naturalSurfFlow * (1.0 - brightGuard * 0.55), 0.0, 0.34);

            vec3 glassCol = mix(transmitted, reflTone, envMix);

            // --------------------------------------------------------------
            // 2C. NATURAL DISTRIBUTED GGX SPECULAR + SINGLE HAIRLINE FRESNEL RIM
            //     (Zero thick white border, zero double innerArc, zero bottom-stuck glare!)
            // --------------------------------------------------------------
            vec3 dynSunDir = normalize(sunD + vec3(ptrTilt.x * 0.28, -ptrTilt.y * 0.22, 0.0));
            float specBroad = ggxSpec(N_world, V, dynSunDir, 0.44) * 0.028;
            float specFine = ggxSpec(N_world, V, dynSunDir, 0.18) * 0.018 * (1.0 - interiorMask * 0.65);
            vec3 sunSpec = acesHighlight(uSunCol * (specBroad + specFine)) * (0.20 + 0.10 * lightF + 0.10 * hoverF);

            // Delicate pointer sheen distributed naturally across surface
            vec3 ptrSpec = vec3(0.95, 0.98, 1.0) * ptrSheen;

            // Single razor-thin (~1.05px) scene-harmonized organic Fresnel perimeter hairline
            // Naturally strongest where incident sky/pointer light grazes the upper-left curve,
            // smoothly fading around sides & bottom — NEVER a bright bar stuck to the bottom edge!
            float fineRim = smoothstep(1.10, 0.0, depthIn);
            vec2 skyLight2D = normalize(vec2(-0.54 + ptrTilt.x * 0.42, -0.84 + ptrTilt.y * 0.25));
            float rimLightAlign = clamp(dot(grad, skyLight2D) * 0.5 + 0.5, 0.0, 1.0);
            float rimWeight = mix(0.075, 0.39 + 0.11 * lightF + 0.12 * hoverF, pow(rimLightAlign, 1.48));
            vec3 baseRimCol = mix(vec3(0.92, 0.96, 1.0), vec3(1.0, 0.99, 0.98), lightF);
            // Blend subtle refracted scene luminance into the crystal edge so glass harmonizes with green foliage & water
            vec3 rimCol = mix(refractedCol * 1.30 + vec3(0.26), baseRimCol, 0.72);

            glassCol += sunSpec + ptrSpec;
            glassCol += rimCol * (fineRim * rimWeight);

            col = mix(col, clamp(glassCol, 0.0, 1.0), edgeAA);
        }
    }

    fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

// ============================================================================
// BÖLÜM SONU: THREE.JS WEBGL2 OPTİK SIVI CAM SHADER VE HDR ÇEVRE HARİTASI
// ============================================================================
