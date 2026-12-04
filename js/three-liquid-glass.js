/* THREE LIQUID GLASS — Weightless, Transparent Three.js + WebGL 2.0 + GLSL ES 3.00 Optical Glass Engine.
   - Procedural HDR Equirectangular Sky Dome rendered into a shared THREE.WebGLRenderTarget
     (natural zenith-to-horizon radiance + soft directional sun/moon light — zero artificial bottom-stuck lamps).
   - 2-Pass Separable Optical Scattering RenderTarget (quarter-res, active only when glass widgets render)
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

// Buzlu Kehribar pixel-frost pass (GLSL ES 3.00).
// Inside each widget rect the scene is replaced by its blurred copy, sampled on the scene's own
// logical pixel grid, so the frost and the panel corners stay pixel-crisp. Tint, rim and text are CSS.
export const FROST_GLASS_FRAG_SRC = `precision highp float;

uniform sampler2D uPostTex;
uniform sampler2D uSoftTex;
uniform vec2 uViewportSize;
uniform float uPixelCss; // CSS px per logical scene pixel (PIXEL_SCALE); 1.0 = smooth frost
uniform int uGlassCount;
uniform vec4 uGlassBox[${MAX_GLASS_RECTS}];   // (cx, cy, hw, hh)
uniform vec4 uGlassStyle[${MAX_GLASS_RECTS}]; // (radius, bezelW, hoverSpring, kind)

in vec2 vUv;
out vec4 fragColor;

float sdRoundBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

void main() {
    vec2 pCss = vec2(vUv.x, 1.0 - vUv.y) * uViewportSize;
    vec3 col = texture(uPostTex, vUv).rgb;
    float cellSize = max(1.0, uPixelCss);
    vec2 cell = (floor(pCss / cellSize) + 0.5) * cellSize;

    for (int i = 0; i < ${MAX_GLASS_RECTS}; i++) {
        if (i >= uGlassCount) break;
        vec4 box = uGlassBox[i];
        if (abs(pCss.x - box.x) > box.z + cellSize || abs(pCss.y - box.y) > box.w + cellSize) continue;
        float rad = min(uGlassStyle[i].x, min(box.z, box.w));
        if (sdRoundBox(cell - box.xy, box.zw, rad) > 0.0) continue;

        vec2 uv = clamp(vec2(cell.x / max(1.0, uViewportSize.x), 1.0 - cell.y / max(1.0, uViewportSize.y)), 0.001, 0.999);
        vec3 frost = texture(uSoftTex, uv).rgb;
        float lum = dot(frost, vec3(0.2126, 0.7152, 0.0722));
        col = mix(vec3(lum), frost, 1.12);
        break; // nested rects (pills inside the bar) sample the same frost
    }

    fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

// ============================================================================
// BÖLÜM SONU: THREE.JS WEBGL2 OPTİK SIVI CAM SHADER VE HDR ÇEVRE HARİTASI
// ============================================================================
