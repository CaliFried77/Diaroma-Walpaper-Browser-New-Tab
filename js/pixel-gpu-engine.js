/* PIXEL GPU ENGINE — Unified Three.js + WebGL 2.0 + GLSL ES 3.00 Compositor & Liquid Glass Engine.
   - Single shared THREE.WebGLRenderer (WebGL 2.0) + shared THREE.WebGLRenderTarget pipeline:
     * Pass 0 (cached on biome/theme/weather change): Procedural HDR Equirectangular Environment Map
       -> hdrEnvTarget (THREE.WebGLRenderTarget, RGBM HDR radiance for realistic sky/sun reflections)
     * Pass 1: Biome pixel-art & water/caustic/lantern shader -> postTarget (THREE.WebGLRenderTarget)
     * Pass 1B (half-res, active only when widgets visible): 2-pass separable optical scattering blur
       -> blurTargetA / blurTargetB (THREE.WebGLRenderTarget)
     * Pass 2: Photorealistic GLSL ES 3.00 Liquid Glass shader -> Screen
       (3D convex dome & meniscus SDF, Snell's Law refraction, Cauchy chromatic dispersion,
        Schlick Fresnel + HDR environment mapping, GGX specular, dynamic mouse/touch light & click ripples)
   - Graceful zero-noise fallback to Canvas2D in headless/Node/non-WebGL2 runtimes. */

import * as THREE from '../vendor/three-r187.mjs';
import {
    MAX_GLASS_RECTS,
    getBiomeHdrPalette,
    FULLSCREEN_VERT_SRC,
    HDR_ENV_FRAG_SRC,
    OPTICAL_BLUR_FRAG_SRC,
    LIQUID_GLASS_FRAG_SRC,
} from './three-liquid-glass.js';

// ============================================================================
// BÖLÜM BAŞI: THREE.JS WEBGL2 PİKSEL KOMPOZİTÖR + FİZİKSEL SIVI CAM MOTORU
// ============================================================================

export { MAX_GLASS_RECTS };

export const BIOME_GPU_PROFILES = Object.freeze({
    none: { id: 0, caustics: 0.0, reflect: 0.0, shimmer: 0.0, warmth: 0.0 },
    'koi-pond': { id: 1, caustics: 1.0, reflect: 1.0, shimmer: 0.55, warmth: 0.14 },
    meadow: { id: 2, caustics: 0.0, reflect: 0.15, shimmer: 0.85, warmth: 0.12 },
    'betta-aquarium': { id: 8, caustics: 0.78, reflect: 0.0, shimmer: 0.35, warmth: 0.06 },
    reef: { id: 3, caustics: 0.80, reflect: 0.0, shimmer: 0.30, warmth: 0.10 },
    wetland: { id: 7, caustics: 0.25, reflect: 0.55, shimmer: 0.65, warmth: 0.14 },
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

// Shared flat uniform buffers (zero per-frame heap allocations)
const glassBoxes = new Float32Array(MAX_GLASS_RECTS * 4);  // (cx, cy, hw, hh)
const glassStyles = new Float32Array(MAX_GLASS_RECTS * 4); // (radius, bezelW, hoverSpring, kind)
const glassMotion = new Float32Array(MAX_GLASS_RECTS * 4); // (pressSpring, rippleAge, rippleLocalX, rippleLocalY)
let glassCount = 0;
let glassPointerX = -1000;
let glassPointerY = -1000;
let glassPointerVelX = 0;
let glassPointerVelY = 0;
let glassRoughness = 0.22;
let glassTintAlpha = 0.85;

let sourceCanvasRef = null;
let gpuCanvas = null;
let renderer = null;
let quadCamera = null;
let quadGeometry = null;

// Shared Three.js passes & RenderTargets
let sceneTexture = null;
let postTarget = null;
let blurTargetA = null;
let blurTargetB = null;
let hdrEnvTarget = null;

let biomeScene = null;
let biomeMaterial = null;
let hdrEnvScene = null;
let hdrEnvMaterial = null;
let blurScene = null;
let blurMaterial = null;
let glassScene = null;
let glassMaterial = null;

let texW = 0;
let texH = 0;
let postW = 0;
let postH = 0;
let softW = 0;
let softH = 0;
let lastCssW = 0;
let lastCssH = 0;
let lastDprCap = 1;
let lastEnvKey = '';

let gpuReady = false;
let gpuDisabled = false;
let gpuLost = false;
let contextListenersAttached = false;

// Pass 1 Biome Fragment Shader (GLSL ES 3.00 — Three.js RawShaderMaterial prepends #version 300 es)
const SCENE_FRAG_SRC = `precision highp float;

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
        float wl = max(24.0, uWaterlineY);
        if (px.y >= wl) {
            float d = px.y - wl;
            float depthNorm = clamp(d / max(1.0, lh - wl), 0.0, 1.0);
            float pondMask = smoothstep(wl - 1.0, wl + 8.0, px.y);

            // Ultra-subtle strictly horizontal broken mirror-water micro-glints (ZERO diagonal zebra stripes!)
            float rowBand = floor(d * 0.5);
            float rowRand = fract(sin(rowBand * 127.1 + 311.7) * 43758.5453);
            float hWave = sin(px.x * mix(0.06, 0.032, depthNorm) + rowRand * 6.2831 + timeSec * (0.55 + rowRand * 0.45));
            float hEnv = sin(px.x * 0.019 - timeSec * 0.32 + rowRand * 9.0);
            float rowGate = smoothstep(0.72, 0.96, fract(sin(rowBand * 41.3 + floor(timeSec * 0.45 + rowRand * 5.0) * 17.7) * 23421.631));
            if (hWave > 0.88 && hEnv > 0.35 && rowGate > 0.25 && uWeatherId != 3) {
                vec3 shimCol = lightF > 0.5 ? vec3(0.94, 0.99, 0.97) : vec3(0.56, 0.84, 0.98);
                float shimA = mix(0.05, 0.11, lightF) * rowGate * (1.0 - depthNorm * 0.45);
                col = mix(col, shimCol, shimA * pondMask);
            }

            // Interactive click / koi-bite / Shishi-odoshi ripples foreshortened to 35-deg Kyoto perspective
            float rippleGlow = 0.0;
            for (int i = 0; i < ${MAX_RIPPLES}; i++) {
                vec4 rp = uRipples[i];
                if (rp.z <= 0.0 || rp.w <= 0.0) continue;
                float age = clamp((timeSec - rp.z) / 1.60, 0.0, 1.0);
                if (age >= 1.0 || age < 0.0) continue;
                vec2 center = rp.xy * uLogicalSize;
                if (center.y < wl - 2.0) continue;
                vec2 dv = vec2(px.x - center.x, (px.y - center.y) / 0.52);
                float dist = length(dv);
                float rad1 = 2.0 + age * 16.0 * rp.w;
                float ring1 = smoothstep(1.35, 0.0, abs(dist - rad1));
                float rad2 = max(1.0, rad1 - 4.5);
                float ring2 = age > 0.18 ? smoothstep(1.15, 0.0, abs(dist - rad2)) * 0.55 : 0.0;
                rippleGlow += (ring1 + ring2) * (1.0 - age) * 0.46;
            }
            if (uWeatherId == 3) {
                float dropLim = tierF >= 2.0 ? 8.0 : 5.0;
                for (float j = 0.0; j < 8.0; j += 1.0) {
                    if (j >= dropLim) break;
                    float phs = fract(timeSec * 0.85 + j * 0.137);
                    float ep = floor(timeSec * 0.85 + j * 0.137);
                    float rx = floor(18.0 + fract(sin(ep * 12.9898 + j * 78.233) * 43758.5453) * (lw - 36.0));
                    float ry = floor(wl + 6.0 + fract(sin(ep * 39.346 + j * 11.135) * 24634.6345) * max(16.0, lh - wl - 18.0));
                    float dist = length(vec2(px.x - rx, (px.y - ry) / 0.48));
                    float ring = smoothstep(1.2, 0.0, abs(dist - (1.5 + phs * 9.5)));
                    rippleGlow += ring * (1.0 - phs) * 0.42;
                }
            }
            vec3 ripTint = lightF > 0.5 ? vec3(0.86, 0.97, 0.95) : vec3(0.58, 0.86, 0.98);
            col = mix(col, ripTint, clamp(rippleGlow * pondMask, 0.0, 0.58));
        }

        // Warm Kyoto Architectural Lantern & Tea Pavilion Shoji Blooms (1:1 with getKoiLandmarks)
        float flick = 0.88 + 0.12 * sin(timeSec * 4.8) + 0.04 * cos(timeSec * 12.3);
        float pavW = min(148.0, floor(lw * 0.235 + 0.5));
        float pavCx = floor(lw * 0.375 + 0.5);
        vec3 warmAmber = lightF > 0.5 ? vec3(1.0, 0.82, 0.42) : vec3(1.0, 0.72, 0.28);

        // 1. Tea Pavilion glowing shoji hall
        vec2 shojiPos = vec2(pavCx + floor(pavW * 0.12), wl - 21.0);
        float shojiR = tierF >= 2.0 ? 54.0 : 42.0;
        float shojiD = length(px - shojiPos);
        if (shojiD < shojiR) {
            float fall = pow(max(0.0, 1.0 - shojiD / shojiR), 2.1);
            col += warmAmber * (fall * mix(0.26, 0.06, lightF) * flick);
        }

        // 2. Hanging Chochin veranda lantern
        vec2 chochinPos = vec2(pavCx + floor(pavW * 0.40), wl - 16.0);
        float chochinR = tierF >= 2.0 ? 28.0 : 22.0;
        float chochinD = length(px - chochinPos);
        if (chochinD < chochinR) {
            float fall = pow(max(0.0, 1.0 - chochinD / chochinR), 2.0);
            col += warmAmber * (fall * mix(0.30, 0.08, lightF) * flick);
        }

        // 3. Distant 5-tier Pagoda beacons on ridge behind flat Hirabashi bridge (Night only)
        if (lightF < 0.5) {
            vec2 pagPos = vec2(floor(lw * 0.585 + 0.5), wl - 48.0);
            float pagD = length(px - pagPos);
            if (pagD < 22.0) {
                float fall = pow(max(0.0, 1.0 - pagD / 22.0), 2.1);
                col += vec3(1.0, 0.74, 0.32) * (fall * 0.18 * flick);
            }
        }

        // 4. Foreground Yukimi-doro snow-viewing stone lantern
        vec2 lanPos = vec2(lw - 44.0, lh - 27.0);
        float lanDist = length(px - lanPos);
        float lanRadius = tierF >= 2.0 ? 48.0 : 38.0;
        if (lanDist < lanRadius) {
            float fall = pow(max(0.0, 1.0 - lanDist / lanRadius), 2.15);
            float glowStr = mix(0.36, 0.14, lightF) * flick;
            col += warmAmber * (fall * glowStr);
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
    } else if (uProfileId == 3) {
        float depthNorm = clamp(px.y / max(1.0, lh), 0.0, 1.0);
        float rRipple = 0.0;
        for (int i = 0; i < ${MAX_RIPPLES}; i++) {
            vec4 rp = uRipples[i];
            if (rp.z <= 0.0 || rp.w <= 0.0) continue;
            float age = clamp((timeSec - rp.z) / 1.50, 0.0, 1.0);
            if (age >= 1.0 || age < 0.0) continue;
            vec2 center = rp.xy * uLogicalSize;
            float dist = length(px - center);
            float rad1 = 2.0 + age * 15.0 * rp.w;
            float ring1 = smoothstep(1.30, 0.0, abs(dist - rad1));
            float rad2 = max(1.0, rad1 - 4.0);
            float ring2 = age > 0.16 ? smoothstep(1.10, 0.0, abs(dist - rad2)) * 0.45 : 0.0;
            rRipple += (ring1 + ring2) * (1.0 - age) * 0.38;
        }
        if (rRipple > 0.01) {
            vec3 ripCol = lightF > 0.5 ? vec3(0.84, 0.99, 1.0) : vec3(0.56, 0.88, 1.0);
            col = mix(col, ripCol, clamp(rRipple, 0.0, 0.50));
        }

        float glowMult = lightF > 0.5 ? 0.48 : 1.0;
        float pA = 0.84 + 0.16 * sin(timeSec * 1.7);
        float pB = 0.84 + 0.16 * sin(timeSec * 2.1 + 1.5);
        float pC = 0.84 + 0.16 * sin(timeSec * 1.4 + 3.1);

        float spanM = lw + 90.0;
        float uM = fract(timeSec * 0.0074 + 0.63);
        float dirM = uM < 0.5 ? 1.0 : -1.0;
        float axM = (dirM > 0.0 ? (uM * 2.0 * spanM - 45.0) : ((2.0 - uM * 2.0) * spanM - 45.0)) + dirM * 11.0;
        float ayM = lh * 0.53 + sin(timeSec * 0.80 + 3.6) * (lh * 0.045) - 1.0;

        float dAngM = length(px - vec2(axM, ayM));
        if (dAngM < 38.0) col += vec3(0.98, 0.90, 0.48) * (pow(1.0 - dAngM / 38.0, 2.3) * 0.16 * glowMult * pB);

        vec2 bTrid = vec2(floor(lw * 0.252 + 25.0), floor(lh - 153.0));
        vec2 bDome = vec2(floor(lw * 0.500 + 21.0), floor(lh - 108.0));
        vec2 bMidR = vec2(floor(lw * 0.630), floor(lh * 0.57));
        vec2 bFarR = vec2(floor(lw * 0.848), floor(lh * 0.53));
        float dBT = length(px - bTrid);
        float dBD = length(px - bDome);
        float dBR = length(px - bMidR);
        float dBF = length(px - bFarR);
        if (dBT < 24.0) col += vec3(0.32, 0.92, 0.86) * (pow(1.0 - dBT / 24.0, 2.4) * 0.12 * glowMult * pA);
        if (dBD < 32.0) col += vec3(0.98, 0.84, 0.42) * (pow(1.0 - dBD / 32.0, 2.4) * 0.15 * glowMult * pC);
        if (dBR < 26.0) col += vec3(0.88, 0.46, 0.96) * (pow(1.0 - dBR / 26.0, 2.4) * 0.13 * glowMult * pB);
        if (dBF < 24.0) col += vec3(0.96, 0.84, 0.44) * (pow(1.0 - dBF / 24.0, 2.4) * 0.12 * glowMult * pA);

        if (lightF < 0.5) {
            vec2 clamPos = vec2(floor(lw * 0.755), lh - 22.0);
            vec2 anemPos = vec2(floor(lw * 0.625), lh - 18.0);
            vec2 octPos = vec2(max(floor(lw * 0.30), 146.0), lh - 24.0);
            float dClam = length(px - clamPos);
            float dAnem = length(px - anemPos);
            float dOct = length(px - octPos);
            if (dClam < 44.0) col += vec3(0.95, 0.78, 0.98) * (pow(1.0 - dClam / 44.0, 2.2) * 0.22 * pA);
            if (dAnem < 32.0) col += vec3(0.92, 0.36, 0.72) * (pow(1.0 - dAnem / 32.0, 2.3) * 0.15 * pB);
            if (dOct < 34.0) col += vec3(0.28, 0.86, 0.96) * (pow(1.0 - dOct / 34.0, 2.3) * 0.13 * pB);
        } else if (tierF >= 2.0) {
            float abyssWash = exp(-pow((px.x / lw - 0.50) * 1.75, 2.0)) * exp(-depthNorm * 1.45);
            col += vec3(0.62, 0.94, 0.96) * (abyssWash * 0.036);
        }
    } else if (uProfileId == 4) {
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
    } else if (uProfileId == 7) {
        float wl = max(12.0, uWaterlineY);
        if (px.y >= wl) {
            float d = px.y - wl;
            float dNorm = clamp(d / max(1.0, lh - wl), 0.0, 1.0);
            float perspY = log(1.0 + d * 0.22) * 5.2;
            float rowBand = sin(perspY - timeSec * 0.85);
            float horizBreak = sin(px.x * (0.095 - dNorm * 0.045) + timeSec * 0.55) * cos(px.x * 0.042 - timeSec * 0.35);
            if (rowBand > 0.78 && horizBreak > 0.42) {
                vec3 wShim = lightF > 0.5 ? vec3(0.86, 0.97, 0.96) : vec3(0.42, 0.84, 0.84);
                float strength = (uWeatherId == 3 ? 0.04 : 0.09) * (1.0 - dNorm * 0.55);
                col = mix(col, wShim, strength);
            }
            float rippleGlow = 0.0;
            for (int i = 0; i < ${MAX_RIPPLES}; i++) {
                vec4 rp = uRipples[i];
                if (rp.z <= 0.0 || rp.w <= 0.0) continue;
                float age = clamp((timeSec - rp.z) / 1.50, 0.0, 1.0);
                if (age >= 1.0 || age < 0.0) continue;
                vec2 center = rp.xy * uLogicalSize;
                vec2 diff = vec2(px.x - center.x, (px.y - center.y) / 0.52);
                float dist = length(diff);
                float rad1 = 2.0 + age * 15.0 * rp.w;
                float ring1 = smoothstep(1.30, 0.0, abs(dist - rad1));
                float rad2 = max(1.0, rad1 - 4.2);
                float ring2 = age > 0.18 ? smoothstep(1.10, 0.0, abs(dist - rad2)) * 0.50 : 0.0;
                rippleGlow += (ring1 + ring2) * (1.0 - age) * 0.44;
            }
            if (rippleGlow > 0.01) {
                vec3 ripTint = lightF > 0.5 ? vec3(0.86, 0.98, 0.97) : vec3(0.52, 0.88, 0.92);
                col = mix(col, ripTint, clamp(rippleGlow, 0.0, 0.55));
            }
        }
        float pierEndX = max(84.0, floor(lw * 0.160 + 0.5));
        float pierDeckY = min(lh - 34.0, floor(wl + max(24.0, lh - wl) * 0.40 + 0.5));
        vec2 pierLan = vec2(pierEndX + 4.0, pierDeckY - 5.0);
        vec2 towLan = vec2(floor(lw * 0.255 + 0.5), wl - 34.0);
        vec2 boatWin = vec2(floor(lw * 0.778 + 10.5), wl - 12.0);
        float wGlow = mix(0.30, 0.09, lightF);
        float fPier = 0.88 + 0.12 * sin(timeSec * 4.7);
        float fTow = 0.86 + 0.14 * sin(timeSec * 5.6 + 1.1);
        float dPier = length(px - pierLan);
        float dTow = length(px - towLan);
        float dBoat = length(px - boatWin);
        if (dPier < 48.0) col += vec3(1.0, 0.76, 0.28) * (pow(1.0 - dPier / 48.0, 2.15) * wGlow * fPier);
        if (dTow < 44.0) col += vec3(1.0, 0.75, 0.26) * (pow(1.0 - dTow / 44.0, 2.15) * wGlow * fTow);
        if (lightF < 0.5 || uWeatherId == 3 || uWeatherId == 2) {
            if (dBoat < 40.0) col += vec3(1.0, 0.78, 0.34) * (pow(1.0 - dBoat / 40.0, 2.25) * wGlow * 0.78);
        } else if (tierF >= 2.0) {
            float horizonGlow = exp(-abs(px.x - lw * 0.50) * 0.006) * exp(-abs(px.y - wl * 0.86) * 0.025);
            col += vec3(1.0, 0.93, 0.74) * (horizonGlow * 0.042);
        }
    } else if (uProfileId == 8) {
        float depthNorm = clamp(px.y / max(1.0, lh), 0.0, 1.0);
        float bRipple = 0.0;
        for (int i = 0; i < ${MAX_RIPPLES}; i++) {
            vec4 rp = uRipples[i];
            if (rp.z <= 0.0 || rp.w <= 0.0) continue;
            float age = clamp((timeSec - rp.z) / 1.45, 0.0, 1.0);
            if (age >= 1.0 || age < 0.0) continue;
            vec2 center = rp.xy * uLogicalSize;
            float ySquash = center.y < 14.0 ? 0.42 : 0.88;
            float dist = length(vec2(px.x - center.x, (px.y - center.y) / ySquash));
            float rad1 = 2.0 + age * 14.0 * rp.w;
            float ring1 = smoothstep(1.30, 0.0, abs(dist - rad1));
            float rad2 = max(1.0, rad1 - 3.8);
            float ring2 = age > 0.16 ? smoothstep(1.10, 0.0, abs(dist - rad2)) * 0.45 : 0.0;
            bRipple += (ring1 + ring2) * (1.0 - age) * 0.36;
        }
        if (bRipple > 0.01) {
            vec3 ripCol = lightF > 0.5 ? vec3(0.88, 0.99, 1.0) : vec3(0.50, 0.88, 0.96);
            col = mix(col, ripCol, clamp(bRipple, 0.0, 0.48));
        }

        if (tierF >= 2.0) {
            float ledWash = exp(-pow((px.x / lw - 0.50) * 1.9, 2.0)) * exp(-depthNorm * 1.55);
            col += (lightF > 0.5 ? vec3(0.84, 0.99, 0.96) : vec3(0.32, 0.72, 0.92)) * (ledWash * mix(0.028, 0.048, lightF));
        }
    }

    fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

function setLiquidBodyClass(enabled) {
    if (typeof document !== 'undefined' && document.body && document.body.classList) {
        document.body.classList.toggle('ag-webgl-liquid-active', Boolean(enabled));
    }
}

function createSceneTexture(sourceCanvas) {
    const tex = new THREE.CanvasTexture(sourceCanvas);
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = false;
    tex.flipY = true;
    tex.needsUpdate = true;
    return tex;
}

function createRenderTarget(width, height, repeatS = false) {
    return new THREE.WebGLRenderTarget(Math.max(1, width), Math.max(1, height), {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        wrapS: repeatS ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping,
        wrapT: THREE.ClampToEdgeWrapping,
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
        depthBuffer: false,
        stencilBuffer: false,
        generateMipmaps: false,
    });
}

function teardownThreeResources() {
    setLiquidBodyClass(false);
    try {
        if (sceneTexture) sceneTexture.dispose();
        if (postTarget) postTarget.dispose();
        if (blurTargetA) blurTargetA.dispose();
        if (blurTargetB) blurTargetB.dispose();
        if (hdrEnvTarget) hdrEnvTarget.dispose();
        if (biomeMaterial) biomeMaterial.dispose();
        if (hdrEnvMaterial) hdrEnvMaterial.dispose();
        if (blurMaterial) blurMaterial.dispose();
        if (glassMaterial) glassMaterial.dispose();
        if (quadGeometry) quadGeometry.dispose();
        if (renderer) renderer.dispose();
    } catch { /* ignore cleanup on lost context */ }
    sceneTexture = null;
    postTarget = null;
    blurTargetA = null;
    blurTargetB = null;
    hdrEnvTarget = null;
    biomeScene = null;
    biomeMaterial = null;
    hdrEnvScene = null;
    hdrEnvMaterial = null;
    blurScene = null;
    blurMaterial = null;
    glassScene = null;
    glassMaterial = null;
    quadGeometry = null;
    quadCamera = null;
    renderer = null;
    texW = 0;
    texH = 0;
    postW = 0;
    postH = 0;
    softW = 0;
    softH = 0;
    lastEnvKey = '';
    gpuReady = false;
}

function updateHdrEnvMap(profileId, isLight, weatherId) {
    if (!renderer || !hdrEnvTarget || !hdrEnvMaterial || !hdrEnvScene) return;
    const key = `${profileId}:${isLight}:${weatherId}`;
    if (key === lastEnvKey) return;
    lastEnvKey = key;

    const pal = getBiomeHdrPalette(profileId, Boolean(isLight));
    const overcast = (weatherId === 2 || weatherId === 3 || weatherId === 4) ? 0.65 : (weatherId === 1 ? 0.25 : 0.0);

    hdrEnvMaterial.uniforms.uZenithCol.value.set(pal.zenith[0], pal.zenith[1], pal.zenith[2]);
    hdrEnvMaterial.uniforms.uHorizonCol.value.set(pal.horizon[0], pal.horizon[1], pal.horizon[2]);
    hdrEnvMaterial.uniforms.uGroundCol.value.set(pal.ground[0], pal.ground[1], pal.ground[2]);
    hdrEnvMaterial.uniforms.uSunCol.value.set(pal.sun[0], pal.sun[1], pal.sun[2]);
    hdrEnvMaterial.uniforms.uSunDir.value.set(pal.sunDir[0], pal.sunDir[1], pal.sunDir[2]).normalize();
    hdrEnvMaterial.uniforms.uIsLight.value = isLight ? 1.0 : 0.0;
    hdrEnvMaterial.uniforms.uOvercast.value = overcast;

    renderer.setRenderTarget(hdrEnvTarget);
    renderer.render(hdrEnvScene, quadCamera);
    renderer.setRenderTarget(null);

    if (glassMaterial) {
        glassMaterial.uniforms.uSunDir.value.copy(hdrEnvMaterial.uniforms.uSunDir.value);
        glassMaterial.uniforms.uSunCol.value.set(pal.sun[0], pal.sun[1], pal.sun[2]);
    }
}

function setupThreePipeline(canvasEl) {
    teardownThreeResources();
    let gl2 = null;
    try {
        gl2 = canvasEl.getContext('webgl2', {
            alpha: false,
            antialias: false,
            depth: false,
            stencil: false,
            desynchronized: true,
            preserveDrawingBuffer: false,
            powerPreference: 'default',
        });
    } catch {
        gl2 = null;
    }
    if (
        !gl2 ||
        typeof gl2.createShader !== 'function' ||
        typeof gl2.texSubImage2D !== 'function' ||
        typeof gl2.createFramebuffer !== 'function'
    ) {
        return false;
    }

    try {
        renderer = new THREE.WebGLRenderer({
            canvas: canvasEl,
            context: gl2,
            alpha: false,
            antialias: false,
            depth: false,
            stencil: false,
            preserveDrawingBuffer: false,
            powerPreference: 'default',
        });
        renderer.autoClear = false;
        renderer.toneMapping = THREE.NoToneMapping;
        renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
        renderer.setPixelRatio(1);

        quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        quadGeometry = new THREE.PlaneGeometry(2, 2);

        // Shared offscreen RenderTargets
        postTarget = createRenderTarget(64, 64, false);
        blurTargetA = createRenderTarget(32, 32, false);
        blurTargetB = createRenderTarget(32, 32, false);
        hdrEnvTarget = createRenderTarget(256, 128, true);

        // Pass 0: Procedural HDR Equirectangular Environment Map
        hdrEnvMaterial = new THREE.RawShaderMaterial({
            glslVersion: THREE.GLSL3,
            vertexShader: FULLSCREEN_VERT_SRC,
            fragmentShader: HDR_ENV_FRAG_SRC,
            depthTest: false,
            depthWrite: false,
            uniforms: {
                uZenithCol: { value: new THREE.Vector3(0.34, 0.64, 1.05) },
                uHorizonCol: { value: new THREE.Vector3(1.1, 1.24, 1.38) },
                uGroundCol: { value: new THREE.Vector3(0.22, 0.30, 0.24) },
                uSunCol: { value: new THREE.Vector3(4.8, 4.5, 3.9) },
                uSunDir: { value: new THREE.Vector3(-0.46, 0.56, 0.69).normalize() },
                uIsLight: { value: 1.0 },
                uOvercast: { value: 0.0 },
            },
        });
        hdrEnvScene = new THREE.Scene();
        hdrEnvScene.add(new THREE.Mesh(quadGeometry, hdrEnvMaterial));

        // Pass 1: Biome pixel-art & water/caustic/lantern shader -> postTarget
        biomeMaterial = new THREE.RawShaderMaterial({
            glslVersion: THREE.GLSL3,
            vertexShader: FULLSCREEN_VERT_SRC,
            fragmentShader: SCENE_FRAG_SRC,
            depthTest: false,
            depthWrite: false,
            uniforms: {
                uSceneTex: { value: null },
                uLogicalSize: { value: new THREE.Vector2(1, 1) },
                uTime: { value: 0 },
                uProfileId: { value: 0 },
                uIsLight: { value: 0 },
                uWeatherId: { value: 0 },
                uDetailTier: { value: 1 },
                uWaterlineY: { value: 0 },
                uRipples: { value: rippleData },
            },
        });
        biomeScene = new THREE.Scene();
        biomeScene.add(new THREE.Mesh(quadGeometry, biomeMaterial));

        // Pass 1B: Separable Half-Res Optical Scattering Blur
        blurMaterial = new THREE.RawShaderMaterial({
            glslVersion: THREE.GLSL3,
            vertexShader: FULLSCREEN_VERT_SRC,
            fragmentShader: OPTICAL_BLUR_FRAG_SRC,
            depthTest: false,
            depthWrite: false,
            uniforms: {
                uSourceTex: { value: postTarget.texture },
                uTexelStep: { value: new THREE.Vector2(1 / 64, 0) },
            },
        });
        blurScene = new THREE.Scene();
        blurScene.add(new THREE.Mesh(quadGeometry, blurMaterial));

        // Pass 2: Photorealistic Three.js + GLSL ES 3.00 Liquid Glass Shader
        glassMaterial = new THREE.RawShaderMaterial({
            glslVersion: THREE.GLSL3,
            vertexShader: FULLSCREEN_VERT_SRC,
            fragmentShader: LIQUID_GLASS_FRAG_SRC,
            depthTest: false,
            depthWrite: false,
            uniforms: {
                uPostTex: { value: postTarget.texture },
                uSoftTex: { value: blurTargetA.texture },
                uHdrEnvTex: { value: hdrEnvTarget.texture },
                uViewportSize: { value: new THREE.Vector2(1280, 720) },
                uPointerPos: { value: new THREE.Vector2(-1000, -1000) },
                uPointerVel: { value: new THREE.Vector2(0, 0) },
                uGlassTime: { value: 0 },
                uGlassRoughness: { value: glassRoughness },
                uGlassTintAlpha: { value: glassTintAlpha },
                uIsLight: { value: 0 },
                uSunDir: { value: new THREE.Vector3(-0.46, 0.56, 0.69).normalize() },
                uSunCol: { value: new THREE.Vector3(4.8, 4.5, 3.9) },
                uGlassCount: { value: 0 },
                uGlassBox: { value: glassBoxes },
                uGlassStyle: { value: glassStyles },
                uGlassMotion: { value: glassMotion },
            },
        });
        glassScene = new THREE.Scene();
        glassScene.add(new THREE.Mesh(quadGeometry, glassMaterial));

        // Synthesize initial HDR environment map
        updateHdrEnvMap(0, 0, 0);

        gpuReady = true;
        gpuLost = false;
        setLiquidBodyClass(true);
        return true;
    } catch {
        teardownThreeResources();
        return false;
    }
}

export function isGpuCompositorActive() {
    return gpuReady && !gpuDisabled && !gpuLost && Boolean(renderer);
}

export function disposeGpuCompositor() {
    teardownThreeResources();
    if (sourceCanvasRef && sourceCanvasRef.style) {
        sourceCanvasRef.style.opacity = '';
    }
}

export function getGpuEngineInfo() {
    return {
        engine: 'three-webgl2-glsl3',
        threeRevision: THREE.REVISION,
        glslVersion: THREE.GLSL3,
        active: isGpuCompositorActive(),
        ready: gpuReady,
        maxGlassRects: MAX_GLASS_RECTS,
        glassCount,
        postSize: [postW, postH],
        softSize: [softW, softH],
        envSize: [256, 128],
    };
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

export function setGpuGlassRects(
    rects,
    count,
    pointerX = -1000,
    pointerY = -1000,
    roughnessOrSoftness = 0.22,
    tintAlpha = 0.85,
    pointerVelX = 0,
    pointerVelY = 0,
) {
    const safeCount = Math.max(0, Math.min(MAX_GLASS_RECTS, Math.round(Number(count) || 0)));
    glassCount = safeCount;
    glassPointerX = Number.isFinite(pointerX) ? pointerX : -1000;
    glassPointerY = Number.isFinite(pointerY) ? pointerY : -1000;
    glassPointerVelX = Number.isFinite(pointerVelX) ? pointerVelX : 0;
    glassPointerVelY = Number.isFinite(pointerVelY) ? pointerVelY : 0;

    // Supports normalized roughness (0..1) or legacy softnessPx (> 1) gracefully
    const rawRough = Number(roughnessOrSoftness);
    if (Number.isFinite(rawRough)) {
        glassRoughness = rawRough > 1.0
            ? Math.max(0.0, Math.min(1.0, (rawRough - 1.2) / 7.5))
            : Math.max(0.0, Math.min(1.0, rawRough));
    } else {
        glassRoughness = 0.22;
    }
    glassTintAlpha = Number.isFinite(Number(tintAlpha))
        ? Math.max(0.25, Math.min(1.0, Number(tintAlpha)))
        : 0.85;

    if (!rects || safeCount === 0) return;

    for (let i = 0; i < safeCount; i++) {
        const r = rects[i];
        const off = i * 4;
        if (!r) {
            glassBoxes[off] = 0;
            glassBoxes[off + 1] = 0;
            glassBoxes[off + 2] = 0;
            glassBoxes[off + 3] = 0;
            glassMotion[off] = 0;
            glassMotion[off + 1] = -1;
            glassMotion[off + 2] = 0;
            glassMotion[off + 3] = 0;
            continue;
        }
        glassBoxes[off] = r.cx;
        glassBoxes[off + 1] = r.cy;
        glassBoxes[off + 2] = r.hw;
        glassBoxes[off + 3] = r.hh;

        glassStyles[off] = r.radius;
        glassStyles[off + 1] = r.bezelW;
        glassStyles[off + 2] = Number.isFinite(r.hover) ? r.hover : 0;
        glassStyles[off + 3] = r.kind;

        glassMotion[off] = Number.isFinite(r.press) ? r.press : 0;
        glassMotion[off + 1] = Number.isFinite(r.rippleAge) ? r.rippleAge : -1;
        glassMotion[off + 2] = Number.isFinite(r.rippleLocalX) ? r.rippleLocalX : 0;
        glassMotion[off + 3] = Number.isFinite(r.rippleLocalY) ? r.rippleLocalY : 0;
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

    if (!setupThreePipeline(targetCanvas)) {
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

    if (!contextListenersAttached && typeof gpuCanvas.addEventListener === 'function') {
        contextListenersAttached = true;
        gpuCanvas.addEventListener('webglcontextlost', (ev) => {
            if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
            gpuLost = true;
            setLiquidBodyClass(false);
            if (sourceCanvasRef && sourceCanvasRef.style) sourceCanvasRef.style.opacity = '';
        });
        gpuCanvas.addEventListener('webglcontextrestored', () => {
            if (setupThreePipeline(gpuCanvas)) {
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
    if (!isGpuCompositorActive() || !gpuCanvas || !renderer) return;
    const rawW = Math.max(1, Math.round(cssW || gpuCanvas.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : logicalW) || 1280));
    const rawH = Math.max(1, Math.round(cssH || gpuCanvas.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : logicalH) || 720));
    const winDpr = typeof window !== 'undefined' ? (Number(window.devicePixelRatio) || 1) : 1;
    const tier = Math.max(1, Math.min(3, Number(detailTier) || 1));
    const dprCap = tier === 1 ? Math.min(winDpr, 1.25) : (tier === 2 ? Math.min(winDpr, 1.5) : Math.min(winDpr, 2.0));

    const targetW = Math.max(1, Math.round(rawW * dprCap));
    const targetH = Math.max(1, Math.round(rawH * dprCap));
    if (gpuCanvas.width !== targetW || gpuCanvas.height !== targetH || rawW !== lastCssW || rawH !== lastCssH || dprCap !== lastDprCap) {
        renderer.setSize(targetW, targetH, false);
        lastCssW = rawW;
        lastCssH = rawH;
        lastDprCap = dprCap;
    }

    if (postW !== targetW || postH !== targetH) {
        postW = targetW;
        postH = targetH;
        postTarget.setSize(postW, postH);

        softW = Math.max(32, Math.round(postW * 0.5));
        softH = Math.max(32, Math.round(postH * 0.5));
        blurTargetA.setSize(softW, softH);
        blurTargetB.setSize(softW, softH);
    }

    const lw = Math.max(1, Math.round(logicalW || 1));
    const lh = Math.max(1, Math.round(logicalH || 1));
    if (lw !== texW || lh !== texH) {
        texW = lw;
        texH = lh;
        if (sceneTexture) {
            sceneTexture.dispose();
            sceneTexture = null;
        }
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

    if (!sceneTexture || sceneTexture.image !== sourceCanvas) {
        if (sceneTexture) sceneTexture.dispose();
        sceneTexture = createSceneTexture(sourceCanvas);
        biomeMaterial.uniforms.uSceneTex.value = sceneTexture;
    } else {
        sceneTexture.needsUpdate = true;
    }

    const profile = BIOME_GPU_PROFILES[frameState.profile] || BIOME_GPU_PROFILES.none;
    const weatherId = WEATHER_ID_MAP[frameState.weather] ?? 0;
    const isLight = frameState.isLight ? 1 : 0;
    const timeMs = Number(frameState.time) || 0;

    // Pass 0 (zero-cost when cached): Update procedural HDR Environment Map if biome/theme/weather changed
    updateHdrEnvMap(profile.id, isLight, weatherId);

    // Pass 1: Biome Pixel Art + Water Reflections + Caustics + Ripples -> postTarget (WebGLRenderTarget)
    biomeMaterial.uniforms.uLogicalSize.value.set(lw, lh);
    biomeMaterial.uniforms.uTime.value = timeMs;
    biomeMaterial.uniforms.uProfileId.value = profile.id;
    biomeMaterial.uniforms.uIsLight.value = isLight;
    biomeMaterial.uniforms.uWeatherId.value = weatherId;
    biomeMaterial.uniforms.uDetailTier.value = tier;
    biomeMaterial.uniforms.uWaterlineY.value = Number(frameState.waterlineY) || (lh * 0.825);

    renderer.setRenderTarget(postTarget);
    renderer.render(biomeScene, quadCamera);

    // Pass 1B (only when glass widgets are visible): Separable half-res optical scattering blur -> blurTargetA
    if (glassCount > 0 && softW > 0 && softH > 0) {
        const blurSpread = 1.0 + glassRoughness * 1.65;
        blurMaterial.uniforms.uSourceTex.value = postTarget.texture;
        blurMaterial.uniforms.uTexelStep.value.set(blurSpread / softW, 0);
        renderer.setRenderTarget(blurTargetB);
        renderer.render(blurScene, quadCamera);

        blurMaterial.uniforms.uSourceTex.value = blurTargetB.texture;
        blurMaterial.uniforms.uTexelStep.value.set(0, blurSpread / softH);
        renderer.setRenderTarget(blurTargetA);
        renderer.render(blurScene, quadCamera);
    }

    // Pass 2: Photorealistic Three.js + GLSL ES 3.00 Liquid Glass Compositor -> Screen
    glassMaterial.uniforms.uPostTex.value = postTarget.texture;
    glassMaterial.uniforms.uSoftTex.value = blurTargetA.texture;
    glassMaterial.uniforms.uHdrEnvTex.value = hdrEnvTarget.texture;
    glassMaterial.uniforms.uViewportSize.value.set(cssW, cssH);
    glassMaterial.uniforms.uPointerPos.value.set(glassPointerX, glassPointerY);
    glassMaterial.uniforms.uPointerVel.value.set(glassPointerVelX, glassPointerVelY);
    glassMaterial.uniforms.uGlassTime.value = timeMs * 0.001;
    glassMaterial.uniforms.uGlassRoughness.value = glassRoughness;
    glassMaterial.uniforms.uGlassTintAlpha.value = glassTintAlpha;
    glassMaterial.uniforms.uIsLight.value = isLight;
    glassMaterial.uniforms.uGlassCount.value = glassCount;

    renderer.setRenderTarget(null);
    renderer.render(glassScene, quadCamera);
    return true;
}

// ============================================================================
// BÖLÜM SONU: THREE.JS WEBGL2 PİKSEL KOMPOZİTÖR + FİZİKSEL SIVI CAM MOTORU
// ============================================================================
