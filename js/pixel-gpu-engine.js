/* PIXEL GPU ENGINE — Zero-Dependency WebGL2 2-Pass Pixel-Art & Physical Liquid Glass Engine.
   - Pass 1: Renders biome shaders (Koi water mirror reflections, animated underwater caustics,
     dynamic lantern point light, concentric ripples, crisp integer pixel-art) into an offscreen FBO.
   - Pass 2: Composites up to 28 true optical Liquid Glass droplets/pills/widgets via exact
     Rounded-Box SDF 3D meniscus normals, Snell's Law curved edge refraction, RGB chromatic
     dispersion, Fresnel mercury catchlights, and live cursor liquid waves — ~0.15ms GPU!
   - Graceful zero-noise fallback to Canvas2D in headless/Node/non-WebGL2 runtimes. */

// ============================================================================
// BÖLÜM BAŞI: WEBGL2 PİKSEL KOMPOZİTÖR + FİZİKSEL SIVI CAM MOTORU
// ============================================================================

export const BIOME_GPU_PROFILES = Object.freeze({
    none: { id: 0, caustics: 0.0, reflect: 0.0, shimmer: 0.0, warmth: 0.0 },
    'koi-pond': { id: 1, caustics: 1.0, reflect: 1.0, shimmer: 0.55, warmth: 0.14 },
    meadow: { id: 2, caustics: 0.0, reflect: 0.15, shimmer: 0.85, warmth: 0.12 },
    'betta-aquarium': { id: 3, caustics: 0.72, reflect: 0.0, shimmer: 0.25, warmth: 0.08 },
    reef: { id: 3, caustics: 0.80, reflect: 0.0, shimmer: 0.30, warmth: 0.10 },
    wetland: { id: 4, caustics: 0.20, reflect: 0.30, shimmer: 0.65, warmth: 0.06 },
    botanical: { id: 5, caustics: 0.0, reflect: 0.35, shimmer: 0.45, warmth: 0.14 },
    rainforest: { id: 6, caustics: 0.0, reflect: 0.35, shimmer: 0.55, warmth: 0.14 },
    'arctic-tundra': { id: 4, caustics: 0.0, reflect: 0.10, shimmer: 0.35, warmth: 0.02 },
});

const WEATHER_ID_MAP = Object.freeze({
    clear: 0,
    partly: 1,
    overcast: 2,
    rain: 3,
    snow: 4,
});

const MAX_RIPPLES = 16;
const rippleData = new Float32Array(MAX_RIPPLES * 4);
let rippleCursor = 0;
let gpuClockMs = 0;

export const MAX_GLASS_RECTS = 28;
const glassBoxes = new Float32Array(MAX_GLASS_RECTS * 4);  // (cx, cy, hw, hh)
const glassStyles = new Float32Array(MAX_GLASS_RECTS * 4); // (radius, bezelW, hover, kind)
let glassCount = 0;
let glassPointerX = -1000;
let glassPointerY = -1000;
let glassSoftnessPx = 1.3;

let sourceCanvasRef = null;
let gpuCanvas = null;
let gl = null;
let sceneProgram = null;
let glassProgram = null;
let vao = null;
let sceneTex = null;
let postFbo = null;
let postTex = null;
let texW = 0;
let texH = 0;
let postW = 0;
let postH = 0;
let gpuReady = false;
let gpuDisabled = false;
let gpuLost = false;
let sceneUniforms = null;
let glassUniforms = null;
let lastCssW = 0;
let lastCssH = 0;
let lastDprCap = 1;

const VERT_SHADER_SRC = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
    float x = float((gl_VertexID & 1) << 2) - 1.0;
    float y = float((gl_VertexID & 2) << 1) - 1.0;
    vUv = vec2(x * 0.5 + 0.5, y * 0.5 + 0.5);
    gl_Position = vec4(x, y, 0.0, 1.0);
}`;

const SCENE_FRAG_SRC = `#version 300 es
precision highp float;

uniform sampler2D uSceneTex;
uniform vec2 uLogicalSize;
uniform float uTime;
uniform int uProfileId;
uniform int uIsLight;
uniform int uWeatherId;
uniform int uDetailTier;
uniform float uWaterlineY;
uniform vec4 uRipples[${MAX_RIPPLES}];

in vec2 vUv;
out vec4 fragColor;

vec3 sampleLogical(vec2 screenUv) {
    vec2 px = clamp(floor(screenUv * uLogicalSize), vec2(0.0), uLogicalSize - 1.0) + 0.5;
    vec2 texUv = vec2(px.x / uLogicalSize.x, 1.0 - (px.y / uLogicalSize.y));
    return texture(uSceneTex, texUv).rgb;
}

float causticPattern(vec2 p, float t) {
    vec2 q = p * 0.145;
    float a = sin(q.x * 1.4 + t * 0.9 + cos(q.y * 1.2 - t * 0.65));
    float b = sin(q.y * 1.5 - t * 0.8 + sin(q.x * 1.1 + t * 0.55));
    float c = abs(a + b);
    return smoothstep(0.32, 0.0, c);
}

void main() {
    vec2 screenUv = vec2(vUv.x, 1.0 - vUv.y);
    vec2 px = floor(screenUv * uLogicalSize);
    float lw = max(1.0, uLogicalSize.x);
    float lh = max(1.0, uLogicalSize.y);
    float lightF = float(uIsLight);
    float tierF = float(clamp(uDetailTier, 1, 3));
    float timeSec = uTime * 0.001;

    vec3 col = sampleLogical(screenUv);

    if (uProfileId == 1) {
        if (px.y >= 33.0 && px.y < 51.0) {
            float depth = px.y - 33.0;
            float toriiX = floor(lw * 0.38 + 0.5);
            float pagX = floor(lw * 0.50 + 0.5);
            float brStart = floor(lw * 0.58 + 0.5);
            float brEnd = min(lw - 6.0, brStart + min(96.0, floor(lw * 0.22 + 0.5)));

            float inTorii = step(max(4.0, toriiX - 22.0), px.x) * step(px.x, min(lw - 4.0, toriiX + 22.0));
            float inPag = step(max(4.0, pagX - 12.0), px.x) * step(px.x, min(lw - 4.0, pagX + 12.0)) * step(depth, 15.9);
            float inBridge = step(brStart, px.x) * step(px.x, brEnd);
            float refMask = clamp(inTorii + inPag + inBridge, 0.0, 1.0);

            if (refMask > 0.5) {
                float srcY = max(0.0, 31.0 - floor(depth * 1.15));
                float rip = floor(sin(uTime * 0.0024 + depth * 0.55) * (0.8 + depth * 0.12) + 0.5);
                vec2 refUv = vec2(clamp(px.x - rip, 0.0, lw - 1.0) / lw, srcY / lh);
                vec3 refCol = sampleLogical(refUv);
                float refAlpha = mix(0.42, 0.34, lightF) * (1.0 - depth / 22.0);
                vec3 tintCol = lightF > 0.5 ? vec3(0.07, 0.28, 0.29) : vec3(0.02, 0.08, 0.13);
                col = mix(col, mix(refCol, tintCol, 0.32), refAlpha);
            }
        }

        if (px.y > 32.0) {
            float pondMask = smoothstep(32.0, 42.0, px.y);
            float rippleGlow = 0.0;
            for (int i = 0; i < ${MAX_RIPPLES}; i++) {
                vec4 rp = uRipples[i];
                if (rp.z <= 0.0 || rp.w <= 0.0) continue;
                float age = clamp((timeSec - rp.z) / 1.55, 0.0, 1.0);
                if (age >= 1.0 || age < 0.0) continue;
                vec2 center = rp.xy * uLogicalSize;
                vec2 d = vec2(px.x - center.x, (px.y - center.y) / 0.68);
                float dist = length(d);
                float rad1 = 2.0 + age * 15.0 * rp.w;
                float ring1 = smoothstep(1.35, 0.0, abs(dist - rad1));
                float rad2 = max(1.0, rad1 - 4.5);
                float ring2 = age > 0.18 ? smoothstep(1.15, 0.0, abs(dist - rad2)) * 0.55 : 0.0;
                rippleGlow += (ring1 + ring2) * (1.0 - age) * 0.48;
            }
            if (uWeatherId == 3) {
                float dropLim = tierF >= 2.0 ? 8.0 : 5.0;
                for (float j = 0.0; j < 8.0; j += 1.0) {
                    if (j >= dropLim) break;
                    float phs = fract(timeSec * 0.85 + j * 0.137);
                    float ep = floor(timeSec * 0.85 + j * 0.137);
                    float rx = floor(18.0 + fract(sin(ep * 12.9898 + j * 78.233) * 43758.5453) * (lw - 36.0));
                    float ry = floor(38.0 + fract(sin(ep * 39.346 + j * 11.135) * 24634.6345) * (lh - 50.0));
                    float dist = length(vec2(px.x - rx, (px.y - ry) / 0.58));
                    float ring = smoothstep(1.2, 0.0, abs(dist - (1.5 + phs * 9.5)));
                    rippleGlow += ring * (1.0 - phs) * 0.42;
                }
            }
            vec3 ripTint = lightF > 0.5 ? vec3(0.84, 0.97, 0.96) : vec3(0.56, 0.86, 0.96);
            col = mix(col, ripTint, clamp(rippleGlow * pondMask, 0.0, 0.62));
        }

        if (uWeatherId != 3 && px.y > 35.0) {
            float cStrength = (uWeatherId == 2 ? 0.35 : 1.0) * mix(0.055, 0.115, lightF) * (0.85 + 0.15 * tierF);
            float caus = causticPattern(px, timeSec);
            float edgeFade = smoothstep(35.0, 48.0, px.y);
            vec3 cCol = lightF > 0.5 ? vec3(0.72, 0.96, 0.90) : vec3(0.42, 0.80, 0.92);
            col += cCol * (caus * cStrength * edgeFade);
        }

        vec2 lanPos = vec2(lw - 42.0, lh - 27.0);
        float flick = 0.86 + 0.14 * sin(timeSec * 5.2) + 0.05 * cos(timeSec * 13.0);
        float lanDist = length(px - lanPos);
        float lanRadius = tierF >= 2.0 ? 48.0 : 38.0;
        if (lanDist < lanRadius) {
            float fall = pow(max(0.0, 1.0 - lanDist / lanRadius), 2.15);
            vec3 glowRgb = lightF > 0.5 ? vec3(1.0, 0.80, 0.36) : vec3(1.0, 0.72, 0.24);
            float glowStr = mix(0.36, 0.18, lightF) * flick;
            col += glowRgb * (fall * glowStr);
        }
    } else if (uProfileId == 2) {
        float wl = max(12.0, uWaterlineY);
        if (px.y >= wl) {
            float d = px.y - wl;
            float wave = sin(px.x * 0.22 + timeSec * 2.2 + d * 0.9) * cos(px.x * 0.08 - timeSec * 1.4);
            if (wave > 0.62) {
                vec3 shimCol = lightF > 0.5 ? vec3(0.86, 0.95, 1.0) : vec3(0.54, 0.78, 0.96);
                col = mix(col, shimCol, (uWeatherId == 3 ? 0.06 : 0.14) * clamp(1.0 - d / 26.0, 0.2, 1.0));
            }
        }
        if (lightF < 0.5 || uWeatherId == 3 || uWeatherId == 2) {
            float mGlow = mix(0.28, 0.08, lightF);
            vec2 mLamp = vec2(floor(lw * 0.258 + 8.0), floor(lh * 0.745 - 22.0));
            vec2 mApiary = vec2(floor(lw * 0.840 - 42.0), floor(lh * 0.745 - 29.0));
            vec2 mHives = vec2(floor(lw * 0.840), floor(lh * 0.745 - 20.0));
            vec2 mShrine = vec2(floor(lw * 0.222), floor(lh * 0.745 - 15.0));
            float mf1 = 0.90 + 0.10 * sin(timeSec * 4.4);
            float mf2 = 0.91 + 0.09 * sin(timeSec * 3.8 + 1.5);
            float dl = length(px - mLamp);
            float da = length(px - mApiary);
            float dh = length((px - mHives) * vec2(0.75, 1.0));
            float ds = length(px - mShrine);
            if (dl < 44.0) col += vec3(1.0, 0.74, 0.28) * (pow(1.0 - dl / 44.0, 2.15) * mGlow * mf1);
            if (da < 46.0) col += vec3(1.0, 0.75, 0.28) * (pow(1.0 - da / 46.0, 2.15) * mGlow * mf2);
            if (dh < 54.0) col += vec3(1.0, 0.78, 0.34) * (pow(1.0 - dh / 54.0, 2.35) * mGlow * 0.72);
            if (ds < 30.0) col += vec3(1.0, 0.80, 0.38) * (pow(1.0 - ds / 30.0, 2.30) * mGlow * 0.56 * mf1);
        } else if (tierF >= 2.0) {
            float hBand = exp(-abs(px.y - wl * 0.72) * 0.035);
            col += vec3(1.0, 0.90, 0.66) * (hBand * 0.040);
        }
    } else if (uProfileId == 3 && px.y > 10.0) {
        float caus = causticPattern(px * 0.85, timeSec * 0.85);
        float cFade = smoothstep(lh, 10.0, px.y) * 0.65;
        vec3 aqTint = lightF > 0.5 ? vec3(0.66, 0.94, 0.96) : vec3(0.32, 0.72, 0.88);
        col += aqTint * (caus * cFade * 0.085);
    } else if (uProfileId == 4) {
        // Arctic Aurora: half-frozen fjord river shimmer + warm Nordic Cabin bloom + subtle aurora sky breath!
        float wl = max(12.0, uWaterlineY);
        if (px.y >= wl) {
            float d = px.y - wl;
            float wave = sin(px.x * 0.20 + timeSec * 2.1 + d * 0.85) * cos(px.x * 0.09 - timeSec * 1.3);
            if (wave > 0.66) {
                vec3 iceShim = lightF > 0.5 ? vec3(0.84, 0.96, 1.0) : vec3(0.46, 0.84, 0.96);
                col = mix(col, iceShim, (uWeatherId == 4 ? 0.06 : 0.13) * clamp(1.0 - d / 26.0, 0.2, 1.0));
            }
        }
        vec2 cabWin = vec2(floor(lw * 0.73 + 4.0), floor(lh * 0.54 - 11.0));
        float dCab = length(px - cabWin);
        float cabFlick = 0.90 + 0.10 * sin(timeSec * 4.2);
        if (dCab < 44.0) {
            col += vec3(1.0, 0.76, 0.30) * (pow(1.0 - dCab / 44.0, 2.2) * mix(0.24, 0.08, lightF) * cabFlick);
        }
        if (lightF < 0.5) {
            float aurBand = exp(-abs(px.y - lh * 0.19) * 0.028) * exp(-abs(px.x - lw * 0.52) * 0.0045);
            col += vec3(0.22, 0.84, 0.74) * (aurBand * 0.032);
        }
    } else if (uProfileId == 5) {
        float wl = max(12.0, uWaterlineY);
        if (px.y >= wl) {
            float d = px.y - wl;
            float wave = sin(px.x * 0.20 + timeSec * 2.1 + d * 0.85) * cos(px.x * 0.09 - timeSec * 1.3);
            if (wave > 0.66) {
                vec3 rCol = lightF > 0.5 ? vec3(0.86, 0.96, 0.95) : vec3(0.56, 0.80, 0.96);
                col = mix(col, rCol, (uWeatherId == 3 ? 0.06 : 0.13) * clamp(1.0 - d / 24.0, 0.2, 1.0));
            }
        }
        if (lightF < 0.5 || uWeatherId == 3 || uWeatherId == 2) {
            float glowStr = mix(0.28, 0.08, lightF);
            vec2 l1 = vec2(floor(lw * 0.155 + 0.5), floor(lh * 0.275 + 10.0));
            vec2 l2 = vec2(floor(lw * 0.735 + 0.5), floor(lh * 0.805 - 39.0));
            vec2 domeCh = vec2(floor(lw * 0.49 + 0.5), floor(lh * 0.58));
            vec2 domeDoor = vec2(floor(lw * 0.49 + 0.5), floor(lh * 0.77));
            vec2 wingL = vec2(floor(lw * 0.34 + 0.5), floor(lh * 0.72));
            vec2 wingR = vec2(floor(lw * 0.64 + 0.5), floor(lh * 0.72));
            vec2 archGlow = vec2(floor(lw * 0.80 + 0.5), floor(lh * 0.68));
            vec2 fountGlow = vec2(floor(lw * 0.17 + 0.5), floor(lh * 0.74));
            float flick1 = 0.90 + 0.10 * sin(timeSec * 4.5);
            float flick2 = 0.92 + 0.08 * sin(timeSec * 3.7 + 1.4);
            float d1 = length(px - l1);
            float d2 = length(px - l2);
            float dc = length((px - domeCh) * vec2(0.66, 1.0));
            float dd = length((px - domeDoor) * vec2(0.82, 1.0));
            float dwL = length((px - wingL) * vec2(0.75, 1.0));
            float dwR = length((px - wingR) * vec2(0.75, 1.0));
            float da = length((px - archGlow) * vec2(0.85, 1.0));
            float df = length((px - fountGlow) * vec2(0.85, 1.0));
            if (d1 < 42.0) col += vec3(1.0, 0.74, 0.28) * (pow(1.0 - d1 / 42.0, 2.15) * glowStr * flick1);
            if (d2 < 44.0) col += vec3(1.0, 0.75, 0.30) * (pow(1.0 - d2 / 44.0, 2.15) * glowStr * flick2);
            if (dc < 78.0) col += vec3(1.0, 0.78, 0.36) * (pow(1.0 - dc / 78.0, 2.35) * glowStr * 0.85);
            if (dd < 46.0) col += vec3(1.0, 0.80, 0.40) * (pow(1.0 - dd / 46.0, 2.2) * glowStr * 0.72);
            if (dwL < 42.0) col += vec3(1.0, 0.76, 0.34) * (pow(1.0 - dwL / 42.0, 2.3) * glowStr * 0.52);
            if (dwR < 42.0) col += vec3(1.0, 0.76, 0.34) * (pow(1.0 - dwR / 42.0, 2.3) * glowStr * 0.52);
            if (da < 36.0) col += vec3(1.0, 0.82, 0.48) * (pow(1.0 - da / 36.0, 2.3) * glowStr * 0.42 * flick2);
            if (df < 30.0) col += vec3(0.72, 0.90, 1.0) * (pow(1.0 - df / 30.0, 2.3) * glowStr * 0.36);
        } else if (tierF >= 2.0) {
            float sunWash = exp(-abs(px.x - lw * 0.49) * 0.009) * exp(-abs(px.y - lh * 0.44) * 0.015);
            col += vec3(1.0, 0.92, 0.72) * (sunWash * 0.045);
        }
    } else if (uProfileId == 6) {
        float wl = max(12.0, uWaterlineY);
        if (px.y >= wl) {
            float d = px.y - wl;
            float wave = sin(px.x * 0.21 + timeSec * 2.2 + d * 0.85) * cos(px.x * 0.09 - timeSec * 1.4);
            if (wave > 0.64) {
                vec3 rfShim = lightF > 0.5 ? vec3(0.82, 0.98, 0.96) : vec3(0.42, 0.86, 0.84);
                col = mix(col, rfShim, (uWeatherId == 3 ? 0.06 : 0.14) * clamp(1.0 - d / 24.0, 0.2, 1.0));
            }
        }
        if (lightF < 0.5 || uWeatherId == 3 || uWeatherId == 2) {
            float rGlow = mix(0.28, 0.08, lightF);
            vec2 rfLanL = vec2(floor(lw * 0.145), floor(lh * 0.36 + 29.0));
            vec2 rfLanR = vec2(floor(lw * 0.888), floor(lh * 0.34 + 22.0));
            vec2 rfFungi1 = vec2(floor(lw * 0.22 + 4.0), floor(lh * 0.775 - 8.0));
            vec2 rfFungi2 = vec2(floor(lw * 0.565), floor(lh * 0.775 - 4.0));
            vec2 rfFungi3 = vec2(floor(lw * 0.895), floor(lh * 0.775 - 4.0));
            vec2 rfMoonGap = vec2(floor(lw * 0.52), floor(lh * 0.16));
            float f1 = 0.88 + 0.12 * sin(timeSec * 4.8);
            float f2 = 0.90 + 0.10 * sin(timeSec * 3.9 + 1.8);
            float dLL = length(px - rfLanL);
            float dLR = length(px - rfLanR);
            float dFg1 = length(px - rfFungi1);
            float dFg2 = length(px - rfFungi2);
            float dFg3 = length(px - rfFungi3);
            float dMg = length((px - rfMoonGap) * vec2(0.42, 1.0));
            if (dLL < 46.0) col += vec3(1.0, 0.76, 0.30) * (pow(1.0 - dLL / 46.0, 2.15) * rGlow * f1);
            if (dLR < 46.0) col += vec3(1.0, 0.76, 0.30) * (pow(1.0 - dLR / 46.0, 2.15) * rGlow * f2);
            if (dFg1 < 30.0) col += vec3(0.22, 0.92, 0.82) * (pow(1.0 - dFg1 / 30.0, 2.25) * rGlow * 0.68);
            if (dFg2 < 26.0) col += vec3(0.22, 0.92, 0.82) * (pow(1.0 - dFg2 / 26.0, 2.30) * rGlow * 0.58);
            if (dFg3 < 26.0) col += vec3(0.76, 0.52, 0.98) * (pow(1.0 - dFg3 / 26.0, 2.30) * rGlow * 0.58);
            if (lightF < 0.5 && dMg < 95.0) col += vec3(0.45, 0.88, 0.92) * (pow(1.0 - dMg / 95.0, 2.4) * 0.085);
        } else if (tierF >= 2.0) {
            float canopyGlow = exp(-abs(px.x - lw * 0.50) * 0.007) * exp(-abs(px.y - lh * 0.28) * 0.012);
            col += vec3(0.98, 0.95, 0.68) * (canopyGlow * 0.055);
        }
    }

    fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

const GLASS_FRAG_SRC = `#version 300 es
precision highp float;

uniform sampler2D uPostTex;
uniform vec2 uViewportSize;
uniform vec2 uPointerPos;
uniform float uGlassTime;
uniform float uGlassSoftness;
uniform int uIsLight;
uniform int uGlassCount;
uniform vec4 uGlassBox[${MAX_GLASS_RECTS}];
uniform vec4 uGlassStyle[${MAX_GLASS_RECTS}];

in vec2 vUv;
out vec4 fragColor;

float sdRoundBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

vec2 sdRoundBoxGrad(vec2 p, vec2 b, float r) {
    vec2 s = vec2(p.x >= 0.0 ? 1.0 : -1.0, p.y >= 0.0 ? 1.0 : -1.0);
    vec2 q = abs(p) - b + r;
    if (max(q.x, q.y) < 0.0) {
        return q.x > q.y ? vec2(s.x, 0.0) : vec2(0.0, s.y);
    }
    vec2 m = max(q, 0.0);
    float len = length(m);
    return len > 1e-4 ? s * (m / len) : vec2(0.0, -1.0);
}

vec2 cssToUv(vec2 pCss) {
    return vec2(
        clamp(pCss.x / max(1.0, uViewportSize.x), 0.001, 0.999),
        clamp(1.0 - (pCss.y / max(1.0, uViewportSize.y)), 0.001, 0.999)
    );
}

// 13-tap Golden-Angle Vogel Disc optical liquid blur (silky smooth, zero cross artifacts or grey fog)
vec3 sampleVogelDisc(vec2 pCss, float radiusPx) {
    vec2 uv0 = cssToUv(pCss);
    if (radiusPx < 0.35) {
        return texture(uPostTex, uv0).rgb;
    }
    vec2 pxToUv = 1.0 / max(vec2(1.0), uViewportSize);
    vec3 acc = vec3(0.0);
    float wSum = 0.0;
    const float GOLDEN_ANGLE = 2.39996323;
    for (int k = 0; k < 13; k++) {
        float fk = float(k);
        float rNorm = sqrt((fk + 0.5) / 13.0);
        float ang = fk * GOLDEN_ANGLE;
        vec2 tapCss = pCss + vec2(cos(ang), sin(ang)) * (rNorm * radiusPx);
        float w = exp(-1.6 * rNorm * rNorm);
        acc += texture(uPostTex, cssToUv(tapCss)).rgb * w;
        wSum += w;
    }
    return acc / max(0.001, wSum);
}

void main() {
    vec2 pCss = vec2(vUv.x, 1.0 - vUv.y) * uViewportSize;
    vec3 col = texture(uPostTex, vUv).rgb;
    float lightF = float(uIsLight);
    vec3 L1 = normalize(vec3(-0.62, -0.78, 0.24));

    for (int i = 0; i < ${MAX_GLASS_RECTS}; i++) {
        if (i >= uGlassCount) break;
        vec4 box = uGlassBox[i];
        vec4 st = uGlassStyle[i];
        vec2 center = box.xy;
        vec2 halfSize = box.zw;

        if (abs(pCss.x - center.x) > halfSize.x + 22.0 || abs(pCss.y - center.y) > halfSize.y + 24.0) {
            continue;
        }

        float rad = min(st.x, min(halfSize.x, halfSize.y));
        float bezelW = max(4.0, min(st.y, min(halfSize.x, halfSize.y) * 0.72));
        float hoverF = st.z;
        float kind = st.w; // 0=pill, 1=card/search/widget, 2=popover

        float d = sdRoundBox(pCss - center, halfSize, rad);

        // Clean neutral elevation shadow + subtle pure-white downward transmitted caustic outside glass
        if (d > -0.75) {
            float dSh = sdRoundBox(pCss - center - vec2(0.0, 5.0), halfSize, rad);
            float sh = exp(-max(dSh, 0.0) * 0.13) * 0.34 * step(-0.75, dSh);
            float nearRimSh = exp(-max(d, 0.0) * 0.42) * 0.15;
            float maskOut = smoothstep(-0.75, 0.90, d);
            col *= (1.0 - clamp((sh + nearRimSh) * maskOut, 0.0, 0.46));

            if (d > 0.0 && d < 8.0) {
                float lowerBias = clamp((pCss.y - center.y) / max(1.0, halfSize.y), 0.0, 1.0);
                float caustic = exp(-d * 0.65) * lowerBias * (0.055 + 0.03 * hoverF);
                col += vec3(1.0) * caustic;
            }
        }

        if (d < 0.85) {
            float edgeAA = smoothstep(0.85, -0.75, d);
            vec2 grad = sdRoundBoxGrad(pCss - center, halfSize, rad);
            float t = clamp(-d / bezelW, 0.0, 1.0); // 0 at outer rim -> 1 in crystal center

            // Tight Spherical-Cap Meniscus Slope (IOR 1.50 physical Snell's Law refraction)
            float hSlope = clamp(1.0 - t, 0.0, 1.0);
            float domeZ = sqrt(max(0.06, 1.0 - hSlope * hSlope));

            // Gentle interactive cursor ripple near pointer
            vec2 toPtr = pCss - uPointerPos;
            float ptrDist = length(toPtr);
            vec2 ptrWave = vec2(0.0);
            float ptrSpot = 0.0;
            if (ptrDist < 105.0 && uPointerPos.x > -200.0) {
                float pAtt = exp(-ptrDist * 0.028);
                float rippleOsc = cos(ptrDist * 0.18 - uGlassTime * 4.2);
                ptrWave = (ptrDist > 0.5 ? (toPtr / ptrDist) : vec2(0.0)) * pAtt * (0.30 + 0.18 * rippleOsc);
                ptrSpot = exp(-ptrDist * 0.022) * 0.10;
            }

            vec3 N = normalize(vec3(grad * hSlope + ptrWave * 0.22, domeZ));
            vec3 refr = refract(vec3(0.0, 0.0, -1.0), N, 1.0 / 1.50);
            vec2 refractPx = refr.xy * (bezelW * 2.15) - (pCss - center) * (0.015 * (1.0 - t * 0.5)) + ptrWave * 4.5;

            // Dual-Zone blur: razor-sharp refractive lip (0.45px) -> silky creamy Vogel interior
            float targetSoft = kind > 1.5 ? uGlassSoftness * 1.35 : (kind > 0.5 ? uGlassSoftness : uGlassSoftness * 0.72);
            float blurCenter = mix(0.45, targetSoft, smoothstep(0.08, 0.88, t));
            vec3 glassCol = sampleVogelDisc(pCss + refractPx, blurCenter);

            // Authentic physical RGB chromatic dispersion strictly on the curved glass lip
            if (hSlope > 0.04) {
                float rEdge = texture(uPostTex, cssToUv(pCss + refractPx * 0.88)).r;
                float bEdge = texture(uPostTex, cssToUv(pCss + refractPx * 1.12)).b;
                glassCol = mix(glassCol, vec3(rEdge, glassCol.g, bEdge), smoothstep(0.04, 0.45, hSlope) * 0.65);
            }

            // Pure achromatic saturation lift & adaptive neutral charcoal absorption (ZERO BLUE CAST!)
            float bgLum = dot(glassCol, vec3(0.299, 0.587, 0.114));
            glassCol = clamp(mix(vec3(bgLum), glassCol, 1.16) * (1.02 + 0.03 * hoverF), 0.0, 1.0);

            float lumScale = clamp(bgLum * 1.25, 0.0, 1.0);
            float baseTint = kind > 1.5 ? mix(0.32, 0.44, lumScale) : (kind > 0.5 ? mix(0.22, 0.38, lumScale) : mix(0.18, 0.34, lumScale));
            float tintMix = clamp(baseTint + lightF * 0.06, 0.0, 0.52);
            glassCol = mix(glassCol, vec3(0.05, 0.05, 0.055), tintMix);

            // Micro inner optical dark crease just inside the outer bright lip (machined glass depth)
            float innerCrease = smoothstep(-3.4, -2.0, d) * (1.0 - smoothstep(-2.0, -0.8, d));
            glassCol *= (1.0 - innerCrease * 0.12);

            // Razor-sharp Apple 1.2px diagonal specular catchlight hairline + tight 38-power gloss (zero cloudy corner blobs!)
            float rimLine = smoothstep(1.35, 0.0, max(-d, 0.0));
            float diag = dot(grad, normalize(vec2(-0.62, -0.78)));
            float rimStrength = 0.10 + pow(max(diag, 0.0), 1.8) * (0.58 + 0.16 * hoverF) + pow(max(-diag, 0.0), 2.2) * (0.34 + 0.10 * hoverF);
            float specGloss = pow(max(dot(N, L1), 0.0), 38.0) * (0.28 + 0.10 * hoverF);

            glassCol += vec3(1.0) * (rimLine * rimStrength + specGloss + ptrSpot);
            col = mix(col, clamp(glassCol, 0.0, 1.0), edgeAA);
        }
    }

    fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

function compileShader(type, source) {
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, source);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
    }
    return sh;
}

function linkProgram(vsSrc, fsSrc) {
    const vs = compileShader(gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) {
        if (vs) gl.deleteShader(vs);
        if (fs) gl.deleteShader(fs);
        return null;
    }
    const prog = gl.createProgram();
    if (!prog) {
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        return null;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        gl.deleteProgram(prog);
        return null;
    }
    return prog;
}

function setLiquidBodyClass(enabled) {
    if (typeof document !== 'undefined' && document.body && document.body.classList) {
        document.body.classList.toggle('ag-webgl-liquid-active', Boolean(enabled));
    }
}

function teardownGlResources() {
    setLiquidBodyClass(false);
    if (!gl) return;
    try {
        if (postFbo) gl.deleteFramebuffer(postFbo);
        if (postTex) gl.deleteTexture(postTex);
        if (sceneTex) gl.deleteTexture(sceneTex);
        if (vao) gl.deleteVertexArray(vao);
        if (sceneProgram) gl.deleteProgram(sceneProgram);
        if (glassProgram) gl.deleteProgram(glassProgram);
    } catch { /* ignore cleanup on lost context */ }
    postFbo = null;
    postTex = null;
    sceneTex = null;
    vao = null;
    sceneProgram = null;
    glassProgram = null;
    sceneUniforms = null;
    glassUniforms = null;
    texW = 0;
    texH = 0;
    postW = 0;
    postH = 0;
    gpuReady = false;
}

function setupGlPipeline(canvasEl) {
    teardownGlResources();
    let ctx = null;
    try {
        ctx = canvasEl.getContext('webgl2', {
            alpha: false,
            antialias: false,
            depth: false,
            stencil: false,
            desynchronized: true,
            preserveDrawingBuffer: false,
            powerPreference: 'low-power',
        });
    } catch {
        ctx = null;
    }
    if (
        !ctx ||
        typeof ctx.createShader !== 'function' ||
        typeof ctx.texSubImage2D !== 'function' ||
        typeof ctx.createFramebuffer !== 'function' ||
        typeof ctx.drawArrays !== 'function'
    ) {
        return false;
    }

    gl = ctx;
    sceneProgram = linkProgram(VERT_SHADER_SRC, SCENE_FRAG_SRC);
    glassProgram = linkProgram(VERT_SHADER_SRC, GLASS_FRAG_SRC);
    if (!sceneProgram || !glassProgram) {
        teardownGlResources();
        gl = null;
        return false;
    }

    vao = gl.createVertexArray();
    sceneTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, sceneTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    postTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, postTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    postFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, postFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, postTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);

    sceneUniforms = {
        sceneTex: gl.getUniformLocation(sceneProgram, 'uSceneTex'),
        logicalSize: gl.getUniformLocation(sceneProgram, 'uLogicalSize'),
        time: gl.getUniformLocation(sceneProgram, 'uTime'),
        profileId: gl.getUniformLocation(sceneProgram, 'uProfileId'),
        isLight: gl.getUniformLocation(sceneProgram, 'uIsLight'),
        weatherId: gl.getUniformLocation(sceneProgram, 'uWeatherId'),
        detailTier: gl.getUniformLocation(sceneProgram, 'uDetailTier'),
        waterlineY: gl.getUniformLocation(sceneProgram, 'uWaterlineY'),
        ripples: gl.getUniformLocation(sceneProgram, 'uRipples[0]'),
    };

    glassUniforms = {
        postTex: gl.getUniformLocation(glassProgram, 'uPostTex'),
        viewportSize: gl.getUniformLocation(glassProgram, 'uViewportSize'),
        pointerPos: gl.getUniformLocation(glassProgram, 'uPointerPos'),
        glassTime: gl.getUniformLocation(glassProgram, 'uGlassTime'),
        glassSoftness: gl.getUniformLocation(glassProgram, 'uGlassSoftness'),
        isLight: gl.getUniformLocation(glassProgram, 'uIsLight'),
        glassCount: gl.getUniformLocation(glassProgram, 'uGlassCount'),
        glassBox: gl.getUniformLocation(glassProgram, 'uGlassBox[0]'),
        glassStyle: gl.getUniformLocation(glassProgram, 'uGlassStyle[0]'),
    };

    gl.useProgram(sceneProgram);
    gl.uniform1i(sceneUniforms.sceneTex, 0);
    gl.useProgram(glassProgram);
    gl.uniform1i(glassUniforms.postTex, 0);

    gpuReady = true;
    gpuLost = false;
    setLiquidBodyClass(true);
    return true;
}

export function isGpuCompositorActive() {
    return gpuReady && !gpuDisabled && !gpuLost && Boolean(gl);
}

export function pushGpuWaterRipple(normX, normY, strength = 0.85, timeMs = null) {
    const nx = Number(normX);
    const ny = Number(normY);
    if (!Number.isFinite(nx) || !Number.isFinite(ny)) return;
    const rawMs = Number.isFinite(timeMs) ? timeMs : (gpuClockMs > 0 ? gpuClockMs : (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    const tSec = rawMs * 0.001;
    const off = rippleCursor * 4;
    rippleData[off] = Math.max(0.0, Math.min(1.0, nx));
    rippleData[off + 1] = Math.max(0.0, Math.min(1.0, ny));
    rippleData[off + 2] = tSec;
    rippleData[off + 3] = Math.max(0.2, Math.min(1.6, Number(strength) || 0.85));
    rippleCursor = (rippleCursor + 1) % MAX_RIPPLES;
}

export function setGpuGlassRects(rects, count, pointerX = -1000, pointerY = -1000, softnessPx = 1.3) {
    const safeCount = Math.max(0, Math.min(MAX_GLASS_RECTS, Math.round(Number(count) || 0)));
    glassCount = safeCount;
    glassPointerX = Number.isFinite(pointerX) ? pointerX : -1000;
    glassPointerY = Number.isFinite(pointerY) ? pointerY : -1000;
    glassSoftnessPx = Math.max(0.2, Math.min(5.0, Number(softnessPx) || 1.3));
    if (!rects || safeCount === 0) return;

    for (let i = 0; i < safeCount; i++) {
        const r = rects[i];
        const off = i * 4;
        if (!r) {
            glassBoxes[off] = 0;
            glassBoxes[off + 1] = 0;
            glassBoxes[off + 2] = 0;
            glassBoxes[off + 3] = 0;
            continue;
        }
        glassBoxes[off] = r.cx;
        glassBoxes[off + 1] = r.cy;
        glassBoxes[off + 2] = r.hw;
        glassBoxes[off + 3] = r.hh;
        glassStyles[off] = r.radius;
        glassStyles[off + 1] = r.bezelW;
        glassStyles[off + 2] = r.hover;
        glassStyles[off + 3] = r.kind;
    }
}

export function initGpuCompositor(sourceCanvas) {
    if (gpuDisabled || gpuReady) return gpuReady;
    if (
        !sourceCanvas ||
        typeof document === 'undefined' ||
        typeof WebGL2RenderingContext === 'undefined' ||
        !sourceCanvas.parentElement
    ) {
        return false;
    }

    sourceCanvasRef = sourceCanvas;
    let targetCanvas = document.getElementById('habitatGpuCanvas');
    const createdNew = !targetCanvas;
    if (!targetCanvas) {
        targetCanvas = document.createElement('canvas');
        targetCanvas.id = 'habitatGpuCanvas';
        targetCanvas.className = 'fixed inset-0 w-full h-full z-0 pointer-events-none';
        targetCanvas.setAttribute('aria-hidden', 'true');
        targetCanvas.setAttribute('tabindex', '-1');
    }

    if (!setupGlPipeline(targetCanvas)) {
        gpuDisabled = true;
        return false;
    }

    gpuCanvas = targetCanvas;
    if (createdNew) {
        const parent = sourceCanvas.parentElement;
        if (typeof parent.insertBefore === 'function' && sourceCanvas.nextSibling !== gpuCanvas) {
            parent.insertBefore(gpuCanvas, sourceCanvas.nextSibling || null);
        } else if (typeof parent.appendChild === 'function') {
            parent.appendChild(gpuCanvas);
        }
    }

    if (typeof gpuCanvas.addEventListener === 'function') {
        gpuCanvas.addEventListener('webglcontextlost', (ev) => {
            if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
            gpuLost = true;
            setLiquidBodyClass(false);
            if (sourceCanvasRef && sourceCanvasRef.style) sourceCanvasRef.style.opacity = '';
        });
        gpuCanvas.addEventListener('webglcontextrestored', () => {
            if (setupGlPipeline(gpuCanvas)) {
                if (sourceCanvasRef && sourceCanvasRef.style) sourceCanvasRef.style.opacity = '0';
            }
        });
    }

    if (sourceCanvas.style) {
        sourceCanvas.style.opacity = '0';
    }
    return true;
}

export function resizeGpuCompositor(logicalW, logicalH, cssW = 0, cssH = 0, detailTier = 1) {
    if (!isGpuCompositorActive() || !gpuCanvas) return;
    const rawW = Math.max(1, Math.round(cssW || gpuCanvas.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : logicalW) || 1280));
    const rawH = Math.max(1, Math.round(cssH || gpuCanvas.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : logicalH) || 720));
    const winDpr = typeof window !== 'undefined' ? (Number(window.devicePixelRatio) || 1) : 1;
    const tier = Math.max(1, Math.min(3, Number(detailTier) || 1));
    const dprCap = tier === 1 ? 1.0 : (tier === 2 ? Math.min(winDpr, 1.5) : Math.min(winDpr, 2.0));

    const targetW = Math.max(1, Math.round(rawW * dprCap));
    const targetH = Math.max(1, Math.round(rawH * dprCap));
    if (gpuCanvas.width !== targetW || gpuCanvas.height !== targetH || rawW !== lastCssW || rawH !== lastCssH || dprCap !== lastDprCap) {
        gpuCanvas.width = targetW;
        gpuCanvas.height = targetH;
        lastCssW = rawW;
        lastCssH = rawH;
        lastDprCap = dprCap;
    }

    if (postW !== targetW || postH !== targetH) {
        postW = targetW;
        postH = targetH;
        gl.bindTexture(gl.TEXTURE_2D, postTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, postW, postH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }

    const lw = Math.max(1, Math.round(logicalW || 1));
    const lh = Math.max(1, Math.round(logicalH || 1));
    if (lw !== texW || lh !== texH) {
        texW = lw;
        texH = lh;
        gl.bindTexture(gl.TEXTURE_2D, sceneTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, texW, texH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
}

export function presentGpuFrame(sourceCanvas, frameState = {}) {
    if (Number.isFinite(frameState.time)) {
        gpuClockMs = Number(frameState.time);
    }
    if (!gpuReady && !gpuDisabled) {
        initGpuCompositor(sourceCanvas);
    }
    if (!isGpuCompositorActive() || !sourceCanvas) return false;

    const lw = Math.max(1, Math.round(frameState.pw || sourceCanvas.width || 1));
    const lh = Math.max(1, Math.round(frameState.ph || sourceCanvas.height || 1));
    const cssW = sourceCanvas.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : lw);
    const cssH = sourceCanvas.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : lh);
    const tier = Math.max(1, Math.min(3, Number(frameState.detailTier) || 1));

    if (texW !== lw || texH !== lh || cssW !== lastCssW || cssH !== lastCssH || postW !== gpuCanvas.width || postH !== gpuCanvas.height) {
        resizeGpuCompositor(lw, lh, cssW, cssH, tier);
    }

    const profile = BIOME_GPU_PROFILES[frameState.profile] || BIOME_GPU_PROFILES.none;
    const weatherId = WEATHER_ID_MAP[frameState.weather] ?? 0;
    const isLight = frameState.isLight ? 1 : 0;
    const timeMs = Number(frameState.time) || 0;

    // PASS 1: Scene + Water Mirror Reflections + Underwater Caustics + Ripples -> postFbo
    gl.bindFramebuffer(gl.FRAMEBUFFER, postFbo);
    gl.viewport(0, 0, postW, postH);
    gl.useProgram(sceneProgram);
    gl.bindVertexArray(vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sceneTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);

    gl.uniform2f(sceneUniforms.logicalSize, lw, lh);
    gl.uniform1f(sceneUniforms.time, timeMs);
    gl.uniform1i(sceneUniforms.profileId, profile.id);
    gl.uniform1i(sceneUniforms.isLight, isLight);
    gl.uniform1i(sceneUniforms.weatherId, weatherId);
    gl.uniform1i(sceneUniforms.detailTier, tier);
    gl.uniform1f(sceneUniforms.waterlineY, Number(frameState.waterlineY) || (lh * 0.825));
    gl.uniform4fv(sceneUniforms.ripples, rippleData);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // PASS 2: Physical Liquid Glass (3D Meniscus SDF + Snell's Law Edge Refraction + RGB Dispersion) -> Screen
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gpuCanvas.width, gpuCanvas.height);
    gl.useProgram(glassProgram);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, postTex);

    gl.uniform2f(glassUniforms.viewportSize, cssW, cssH);
    gl.uniform2f(glassUniforms.pointerPos, glassPointerX, glassPointerY);
    gl.uniform1f(glassUniforms.glassTime, timeMs * 0.001);
    gl.uniform1f(glassUniforms.glassSoftness, glassSoftnessPx);
    gl.uniform1i(glassUniforms.isLight, isLight);
    gl.uniform1i(glassUniforms.glassCount, glassCount);
    if (glassCount > 0) {
        gl.uniform4fv(glassUniforms.glassBox, glassBoxes);
        gl.uniform4fv(glassUniforms.glassStyle, glassStyles);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
}

// ============================================================================
// BÖLÜM SONU: WEBGL2 PİKSEL KOMPOZİTÖR + FİZİKSEL SIVI CAM MOTORU
// ============================================================================
