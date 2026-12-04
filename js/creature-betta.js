import { pw, ph, frameScale, creatures, pRect, ctx, frameSmoothing } from './07-habitat-state.js';
import { isLightMode } from './01-core-ui.js';
import { findAvailableStimulus } from './creature-utils.js';
<<<<<<< HEAD
import { RasterBuffer } from './pixel-shaders.js';
=======
import { getBettaSubstrateY, getBettaLandmarks, getBettaCurrent } from './betta-diorama.js';
import { pushGpuWaterRipple } from './pixel-gpu-engine.js';
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)

/* PIXELBETTA — Show-Grade Halfmoon & Dumbo Betta Splendens Silk-Fin Engine
   - Zero-gap native-1px Uint32Array per-fish rasterizer with alpha-blended translucent silk fins
   - 7 Curated Award-Winning Real-World Betta Morphs across 3 True 3D Depth Tiers (Far -> Mid -> Near):
     * Royal Cobalt Butterfly Halfmoon (crisp snow-white outer butterfly band)
     * Platinum Red Dragon Halfmoon (armored pearlescent white dragon scales + blazing ruby veil)
     * Galaxy Nemo Koi Halfmoon (marbled tangerine, ivory, obsidian & electric turquoise galaxy flecks)
     * Blue-Teal Mustard Gas Halfmoon (deep iridescent teal + saffron-gold silk veil)
     * Lavender-Rose Dumbo Ear Halfmoon (oversized velvety snow-white fluttering Dumbo pectorals)
     * Obsidian Copper-Gold Samurai Halfmoon (charcoal velvet + burnished copper metallic armor)
     * Emerald Paradise Halfmoon (iridescent jade-turquoise + aqua-pearl translucent edge)
   - Authentic Betta splendens Anatomy & Silk Physics:
     * True 180° D-shaped Halfmoon caudal veil with traveling 2D liquid-silk folds & primary->secondary
       bifurcated fin rays, tall sweeping dorsal sail, lush trapezoidal anal curtain, twin pelvic
       streamers, fluttering translucent pectorals, upturned predatory mouth, metallic gill operculum,
       and flarable dark-crimson territorial gill beard!
   - Realistic Betta Ethology:
     * Smooth graceful 3D silk pivot turns (ZERO instant snap-flipping or glass-wall teleporting!)
     * Mutual territorial 180° Halfmoon flare displays when two Bettas pass near each other
     * Authentic labyrinth-organ atmospheric surface air sips (with live meniscus ripple + bubbles!)
     * Poised nose-up hover contemplation with rapid figure-8 pectoral fanning
     * Signature Anubias / driftwood leaf-hammock resting & alert stalk-then-dart bloodworm hunting! */

// ============================================================================
// BÖLÜM BAŞI: 7 ÖDÜLLÜ BETTA TÜRÜ, DERİNLİK KATMANLARI & UINT32 İPEK YÜZGEÇ MOTORU
// ============================================================================

const BF_MORPHS = Object.freeze({
    royal_butterfly: {
        kind: 'royal_butterfly',
        pattern: 'butterfly',
        dumbo: false,
        bodyDark: '#0e1d4a',
        bodyMid: '#1d4ed8',
        bodyHi: '#60a5fa',
        scaleSpec: '#bae6fd',
        finBase: '#1e3a8a',
        finMid: '#2563eb',
        finRay: '#7dd3fc',
        finBand: '#f1f5f9',
        finRim: '#e0f2fe',
        pecCol: [186, 224, 255],
        pecRim: [240, 249, 255],
        eyeRing: '#7dd3fc',
        beardCol: '#310b1c',
        rgb: [56, 189, 248],
    },
    red_dragon: {
        kind: 'red_dragon',
        pattern: 'dragon',
        dumbo: false,
        bodyDark: '#6b1224',
        bodyMid: '#cbd5e1',
        bodyHi: '#f8fafc',
        scaleSpec: '#ffffff',
        finBase: '#7f1d1d',
        finMid: '#dc2626',
        finRay: '#fb7185',
        finBand: '#f43f5e',
        finRim: '#fecdd3',
        pecCol: [254, 205, 211],
        pecRim: [255, 241, 242],
        eyeRing: '#fde047',
        beardCol: '#450a0a',
        rgb: [244, 63, 94],
    },
    nemo_koi: {
        kind: 'nemo_koi',
        pattern: 'koi',
        dumbo: false,
        bodyDark: '#7c2d12',
        bodyMid: '#fed7aa',
        bodyHi: '#f97316',
        scaleSpec: '#38bdf8', // Galaxy turquoise metallic flecks!
        finBase: '#b91c1c',
        finMid: '#ea580c',
        finRay: '#fdba74',
        finBand: '#fff7ed',
        finRim: '#bae6fd',
        pecCol: [254, 215, 170],
        pecRim: [255, 247, 237],
        eyeRing: '#38bdf8',
        beardCol: '#290d0b',
        rgb: [251, 146, 60],
    },
    mustard_gas: {
        kind: 'mustard_gas',
        pattern: 'mustard',
        dumbo: false,
        bodyDark: '#0b2d38',
        bodyMid: '#0f766e',
        bodyHi: '#2dd4bf',
        scaleSpec: '#99f6e4',
        finBase: '#115e59',
        finMid: '#d97706',
        finRay: '#facc15',
        finBand: '#fef08a',
        finRim: '#0f3d47',
        pecCol: [253, 224, 71],
        pecRim: [254, 249, 195],
        eyeRing: '#fde047',
        beardCol: '#14262b',
        rgb: [250, 204, 21],
    },
    dumbo_orchid: {
        kind: 'dumbo_orchid',
        pattern: 'orchid',
        dumbo: true,
        bodyDark: '#2e1065',
        bodyMid: '#7e22ce',
        bodyHi: '#d8b4fe',
        scaleSpec: '#fae8ff',
        finBase: '#581c87',
        finMid: '#a855f7',
        finRay: '#e9d5ff',
        finBand: '#fce7f3',
        finRim: '#fff1f2',
        pecCol: [248, 250, 252], // Iconic velvety snow-white Dumbo Ear pectorals!
        pecRim: [255, 255, 255],
        eyeRing: '#f5d0fe',
        beardCol: '#3b0764',
        rgb: [192, 132, 252],
    },
    black_samurai: {
        kind: 'black_samurai',
        pattern: 'samurai',
        dumbo: false,
        bodyDark: '#0d111d',
        bodyMid: '#1e2436',
        bodyHi: '#d4a359',
        scaleSpec: '#fef08a',
        finBase: '#131724',
        finMid: '#2a3045',
        finRay: '#e5b869',
        finBand: '#47506b',
        finRim: '#fde68a',
        pecCol: [232, 198, 132],
        pecRim: [254, 243, 199],
        eyeRing: '#facc15',
        beardCol: '#090b12',
        rgb: [234, 179, 8],
    },
    emerald_paradise: {
        kind: 'emerald_paradise',
        pattern: 'emerald',
        dumbo: false,
        bodyDark: '#063336',
        bodyMid: '#0d9488',
        bodyHi: '#34d399',
        scaleSpec: '#a7f3d0',
        finBase: '#0f5c5c',
        finMid: '#14b8a6',
        finRay: '#5eead4',
        finBand: '#ccfbf1',
        finRim: '#ecfeff',
        pecCol: [153, 246, 228],
        pecRim: [236, 254, 255],
        eyeRing: '#67e8f9',
        beardCol: '#062629',
        rgb: [45, 212, 191],
    },
    platinum_gold: {
        kind: 'platinum_gold',
        pattern: 'dragon',
        dumbo: false,
        bodyDark: '#78350f',
        bodyMid: '#f5d07a',
        bodyHi: '#fef9c3',
        scaleSpec: '#ffffff',
        finBase: '#b45309',
        finMid: '#eab308',
        finRay: '#fef08a',
        finBand: '#fffbeb',
        finRim: '#ffffff',
        pecCol: [254, 249, 195],
        pecRim: [255, 255, 255],
        eyeRing: '#38bdf8',
        beardCol: '#451a03',
        rgb: [250, 204, 21],
    },
});

// Ordered Far -> Mid -> Near so large foreground show Bettas naturally swim in front of distant ones!
const BF_DEPTH_TIERS = Object.freeze([
    { tier: 0, label: 'far', scale: 0.78, speedMult: 0.84, hazeMix: 0.22 },
    { tier: 1, label: 'mid', scale: 0.98, speedMult: 0.96, hazeMix: 0.06 },
    { tier: 2, label: 'near', scale: 1.24, speedMult: 1.08, hazeMix: 0.0 },
]);

const BF_SLOT_TIERS = [0, 0, 1, 1, 1, 2, 2, 1, 2, 0];
const BF_MORPH_ORDER = [
    'emerald_paradise',
    'black_samurai',
    'mustard_gas',
    'nemo_koi',
    'dumbo_orchid',
    'royal_butterfly',
    'red_dragon',
    'platinum_gold',
    'dumbo_orchid',
    'mustard_gas',
];
const BF_HOME_LANES = [0.16, 0.82, 0.28, 0.70, 0.44, 0.24, 0.62, 0.52, 0.36, 0.84];
const BF_HOME_Y_FRACS = [0.22, 0.26, 0.44, 0.34, 0.20, 0.56, 0.48, 0.30, 0.60, 0.40];

const BF_BUF_W = 88;
const BF_BUF_H = 72;
const BF_BUF_CX = 48;
const BF_BUF_CY = 36;

function bfCreateFishSurface() {
    try {
        const c = document.createElement('canvas');
        c.width = BF_BUF_W;
        c.height = BF_BUF_H;
        const cctx = c.getContext('2d');
        const img = (cctx && typeof cctx.createImageData === 'function')
            ? cctx.createImageData(BF_BUF_W, BF_BUF_H)
            : null;
        if (img && img.data && img.data.buffer) {
            return { canvas: c, ctx: cctx, img, u32: new Uint32Array(img.data.buffer) };
        }
    } catch {
        return null;
    }
    return null;
}

function bfHexRgb(hex) {
    return [
        parseInt(hex.slice(1, 3), 16),
        parseInt(hex.slice(3, 5), 16),
        parseInt(hex.slice(5, 7), 16),
    ];
}

function bfPackRgba(r, g, b, a) {
    return ((Math.max(0, Math.min(255, Math.round(a))) & 255) << 24)
        | ((Math.max(0, Math.min(255, Math.round(b))) & 255) << 16)
        | ((Math.max(0, Math.min(255, Math.round(g))) & 255) << 8)
        | (Math.max(0, Math.min(255, Math.round(r))) & 255);
}

function bfMixRgb(a, b, t) {
    const k = Math.max(0, Math.min(1, t));
    const inv = 1 - k;
    return [
        a[0] * inv + b[0] * k,
        a[1] * inv + b[1] * k,
        a[2] * inv + b[2] * k,
    ];
}

function bfApplyDepthTint(rgb, hazeMix, light, alpha = 255) {
    if (hazeMix <= 0.001) return bfPackRgba(rgb[0], rgb[1], rgb[2], alpha);
    const waterRgb = light ? [38, 138, 152] : [10, 42, 62];
    const m = bfMixRgb(rgb, waterRgb, hazeMix);
    return bfPackRgba(m[0], m[1], m[2], alpha);
}

function bfBlendPixel(data, x, y, srcU32) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= BF_BUF_W || iy < 0 || iy >= BF_BUF_H) return;
    const sa = (srcU32 >>> 24) & 255;
    if (sa === 0) return;
    const idx = iy * BF_BUF_W + ix;
    if (sa >= 250 || ((data[idx] >>> 24) & 255) === 0) {
        data[idx] = srcU32;
        return;
    }
    const dst = data[idx];
    const sr = srcU32 & 255;
    const sg = (srcU32 >>> 8) & 255;
    const sb = (srcU32 >>> 16) & 255;
    const dr = dst & 255;
    const dg = (dst >>> 8) & 255;
    const db = (dst >>> 16) & 255;
    const da = (dst >>> 24) & 255;
    const a = sa / 255;
    const inv = 1 - a;
    data[idx] = bfPackRgba(
        sr * a + dr * inv,
        sg * a + dg * inv,
        sb * a + db * inv,
        Math.min(255, da + (255 - da) * a)
    );
}

/** Smooth deterministic organic marble pattern for Galaxy Nemo Koi Betta */
function bfKoiPattern(x, y, seed) {
    const v = Math.sin(x * 0.42 + seed * 1.7 + Math.cos(y * 0.36 - seed))
        + Math.cos(y * 0.48 - x * 0.28 + seed * 0.9) * 0.72;
    return v;
}

const bfCompiledPalCache = new Map();

function bfGetCompiledMorph(morphKey, tierIdx, light) {
    const key = `${morphKey}|${tierIdx}|${light ? 1 : 0}`;
    if (bfCompiledPalCache.has(key)) return bfCompiledPalCache.get(key);
    const m = BF_MORPHS[morphKey] || BF_MORPHS.royal_butterfly;
    const haze = BF_DEPTH_TIERS[tierIdx]?.hazeMix || 0;
    // Slight cool moonlit dimming at night so Bettas feel genuinely submerged inside the aquarium LED light!
    const nightMix = light ? 0 : 0.14;
    const nightCol = [10, 34, 52];
    const prep = (hex) => {
        const raw = bfHexRgb(hex);
        return nightMix > 0 ? bfMixRgb(raw, nightCol, nightMix) : raw;
    };
    const prepArr = (rgb) => (nightMix > 0 ? bfMixRgb(rgb, nightCol, nightMix) : rgb);

    const bDark = prep(m.bodyDark);
    const bMid = prep(m.bodyMid);
    const bHi = prep(m.bodyHi);
    const sSpec = prep(m.scaleSpec);
    const fBase = prep(m.finBase);
    const fMid = prep(m.finMid);
    const fRay = prep(m.finRay);
    const fBand = prep(m.finBand);
    const fRim = prep(m.finRim);
    const pCol = prepArr(m.pecCol);
    const pRim = prepArr(m.pecRim);
    const koiInk = prep('#141724');
    const koiIvory = prep('#fff3e0');

    const out = {
        pattern: m.pattern,
        dumbo: m.dumbo,
        bodyDark: bfApplyDepthTint(bDark, haze, light, 255),
        bodyMid: bfApplyDepthTint(bMid, haze, light, 255),
        bodyHi: bfApplyDepthTint(bHi, haze, light, 255),
        scaleSpec: bfApplyDepthTint(sSpec, haze, light, 255),
        koiInk: bfApplyDepthTint(koiInk, haze, light, 255),
        koiIvory: bfApplyDepthTint(koiIvory, haze, light, 255),
        beard: bfApplyDepthTint(prep(m.beardCol), haze, light, 248),
        beardEdge: bfApplyDepthTint(prep('#7f1d1d'), haze, light, 235),
        eyePupil: bfPackRgba(8, 12, 22, 255),
        eyeRing: bfApplyDepthTint(prep(m.eyeRing), haze, light, 255),
        eyeSpec: bfPackRgba(255, 255, 255, 255),
        // Translucent liquid-silk fin ramps (varying alpha for stained-glass underwater realism!)
        finBase: bfApplyDepthTint(fBase, haze, light, 244),
        finBaseSoft: bfApplyDepthTint(fBase, haze, light, 212),
        finMid: bfApplyDepthTint(fMid, haze, light, 222),
        finMidLit: bfApplyDepthTint(bfMixRgb(fMid, fRay, 0.45), haze, light, 232),
        finRay: bfApplyDepthTint(fRay, haze, light, 244),
        finBand: bfApplyDepthTint(fBand, haze, light, 216),
        finRim: bfApplyDepthTint(fRim, haze, light, 178),
        finKoiInk: bfApplyDepthTint(koiInk, haze, light, 214),
        finKoiIvory: bfApplyDepthTint(koiIvory, haze, light, 206),
        finKoiCyan: bfApplyDepthTint(sSpec, haze, light, 228),
        pecFill: bfApplyDepthTint(pCol, haze, light, m.dumbo ? 202 : 138),
        pecRay: bfApplyDepthTint(pRim, haze, light, m.dumbo ? 236 : 185),
        pecRim: bfApplyDepthTint(pRim, haze, light, m.dumbo ? 248 : 200),
    };
    bfCompiledPalCache.set(key, out);
    return out;
}

/**
 * Rasterizes a complete Show-Grade Halfmoon Betta Splendens directly into BF_SCRATCH_U32
 * with smooth continuous S-spine flexion, foreshortened graceful 3D turns, and zero-gap 180° silk fins!
 */
function bfRasterizeBetta(fish, surf, light) {
    const data = surf.u32;
    data.fill(0);

    const c = bfGetCompiledMorph(fish.morphKey, fish.depthTier, light);
    const sc = fish.depthCfg.scale;
    const flipX = fish.facingX < 0;
    const absFace = Math.abs(fish.facingX);
    const turnBodyX = 0.54 + 0.46 * absFace;
    const turnSqueeze = 1.0 - absFace;

    const flare = fish.flareAmt;
    const phase = fish.phase;
    const swimAmp = fish.state === 'hover' || fish.state === 'leaf_rest' ? 0.55 : (fish.hunting ? 1.45 : 1.0);
    const pitch = fish.pitch;
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);

    const toBuf = (bx, by) => {
        const rx = (bx * cosP - by * sinP) * sc;
        const ry = (bx * sinP + by * cosP) * sc;
        const px = BF_BUF_CX + (flipX ? -rx : rx);
        const py = BF_BUF_CY + ry;
        return [px, py];
    };

    const invSc = 1 / sc;
    const spineYAt = (bx) => {
        if (bx >= 2.5) return 0;
        const backT = Math.min(1.6, (2.5 - bx) / 11.5);
        const sWave = Math.sin(phase * 1.15 - backT * 2.4) * (1.25 * swimAmp) * backT * backT;
        const turnArc = fish.turnBend * 3.4 * backT * backT;
        return sWave + turnArc;
    };

    const sampleFinSilk = (rNorm, isRay, foldCrest, isOuterBand, isRim, lx, ly) => {
        if (isRim) return c.finRim;
        if (c.pattern === 'butterfly' && isOuterBand) return isRay ? c.finRim : c.finBand;
        if (c.pattern === 'mustard') {
            if (rNorm < 0.28) return c.finBase;
            if (rNorm > 0.88) return c.finRim;
            return isRay ? c.finBand : (foldCrest ? c.finRay : c.finMid);
        }
        if (c.pattern === 'koi') {
            const kn = bfKoiPattern(lx * 0.85, ly * 0.85, fish.seed);
            if (kn > 0.88) return c.finKoiCyan;
            if (kn > 0.35) return isRay ? c.finRay : c.finMid;
            if (kn < -0.58) return c.finKoiInk;
            if (kn < -0.15) return c.finKoiIvory;
            return c.finBase;
        }
        if (c.pattern === 'samurai') {
            if (isRay) return rNorm > 0.4 ? c.finRay : c.finMidLit;
            if (rNorm > 0.78) return foldCrest ? c.finBand : c.finBaseSoft;
            return foldCrest ? c.finMid : c.finBase;
        }
        if (c.pattern === 'orchid' && isOuterBand) return isRay ? c.finRim : c.finBand;
        if (isRay) return rNorm > 0.36 ? c.finRay : c.finMidLit;
        if (rNorm < 0.24) return c.finBase;
        return foldCrest ? c.finMidLit : c.finMid;
    };

    const pedX = -10.8 * turnBodyX;
    const pedY = spineYAt(-10.8);
    const caudaMaxR = (16.2 + flare * 3.8 + turnSqueeze * 1.8);
    const caudaHalfAng = 0.90 + Math.pow(flare, 1.35) * 0.68;
    const dorsalMaxH = 6.8 + flare * 4.4;
    const analMaxH = 6.8 + flare * 4.2;

    // Tight pixel bounding box for fins (cuts iteration count ~2.5x while preserving 100% of every silk pixel!)
    const maxSpanX = Math.ceil((Math.abs(pedX) + caudaMaxR + 6) * sc);
    const maxSpanY = Math.ceil((Math.max(caudaMaxR, dorsalMaxH + 5, analMaxH + 5) + 5) * sc);
    const finX0 = Math.max(0, flipX ? (BF_BUF_CX - Math.ceil(12 * sc)) : (BF_BUF_CX - maxSpanX));
    const finX1 = Math.min(BF_BUF_W - 1, flipX ? (BF_BUF_CX + maxSpanX) : (BF_BUF_CX + Math.ceil(12 * sc)));
    const finY0 = Math.max(0, BF_BUF_CY - maxSpanY);
    const finY1 = Math.min(BF_BUF_H - 1, BF_BUF_CY + maxSpanY);

    for (let py = finY0; py <= finY1; py++) {
        const dyBuf = (py - BF_BUF_CY) * invSc;
        for (let px = finX0; px <= finX1; px++) {
            const dxBuf = ((flipX ? (BF_BUF_CX - px) : (px - BF_BUF_CX))) * invSc;
            // Rotate from buffer space back into body-local (bx, by)
            const bx = dxBuf * cosP + dyBuf * sinP;
            const by = -dxBuf * sinP + dyBuf * cosP;

            // 1. CAUDAL HALFMOON TAIL FAN (rooted cleanly at sleek rear peduncle, sweeping backward toward -bx!)
            const cdx = bx - pedX;
            const cdy = by - pedY;
            if (cdx <= 1.8 && cdx >= -(caudaMaxR + 4.5) && Math.abs(cdy) <= caudaMaxR + 4.5) {
                const r = Math.hypot(cdx, cdy);
                if (r >= 1.2 && r <= caudaMaxR + 2.2) {
                    const rawAng = Math.atan2(cdy, -cdx);
                    const rNormRaw = Math.min(1.15, r / caudaMaxR);
                    const silkWarp = Math.sin(rNormRaw * 4.4 - phase * 1.38 + rawAng * 2.1) * (0.11 + 0.14 * rNormRaw) * swimAmp
                        + fish.turnBend * 0.34 * rNormRaw;
                    const ang = rawAng - silkWarp;
                    const absAng = Math.abs(ang);

                    if (absAng <= caudaHalfAng) {
                        const edgeFrac = absAng / caudaHalfAng;
                        // Slightly streamlined almond taper when relaxed; crisp straight 180° D-edge when flared!
                        const taperPow = 2.6 + flare * 3.0;
                        const dEdgeRound = 1.0 - Math.pow(edgeFrac, taperPow) * (0.24 - flare * 0.14);
                        const scallop = Math.sin(ang * 13.0 + phase * 0.7) * 0.50;
                        const maxRHere = caudaMaxR * dEdgeRound + scallop;
                        if (r <= maxRHere) {
                            const rNorm = r / Math.max(1, maxRHere);
                            const rayFreq = rNorm > 0.45 ? 22.0 : 11.0;
                            const rayPhase = Math.abs(Math.sin(ang * rayFreq * 0.5));
                            const isRay = rayPhase < (rNorm > 0.45 ? 0.17 : 0.21) && rNorm > 0.14;
                            const foldVal = Math.sin(rNorm * 5.2 - phase * 1.4 + ang * 3.0);
                            const isRim = rNorm > 0.90 || (edgeFrac > 0.93 && rNorm > 0.35);
                            const isOuterBand = rNorm > 0.73;
                            const col = sampleFinSilk(rNorm, isRay, foldVal > 0.25, isOuterBand, isRim, bx, by);
                            bfBlendPixel(data, px, py, col);
                        }
                    }
                }
            }

            // 2. SWEEPING HALFMOON DORSAL SAIL FIN (starts behind mid-back & billows gracefully backward!)
            if (bx >= -17.5 * turnBodyX && bx <= 1.2 * turnBodyX && by < 1.5 && by >= -(dorsalMaxH + 5.5)) {
                const spY = spineYAt(bx);
                const dRootStart = 0.2 * turnBodyX;
                const dRootEnd = -10.4 * turnBodyX;
                const hAbove = (spY - 2.1) - by;
                if (hAbove > 0) {
                    const sweepBack = Math.pow(hAbove / Math.max(1, dorsalMaxH), 1.18) * (6.2 - flare * 1.4) * turnBodyX;
                    const uD = (dRootStart - (bx + sweepBack)) / Math.max(1, dRootStart - dRootEnd);
                    if (uD >= 0 && uD <= 1.06) {
                        const sailContour = Math.sin(Math.min(1, uD) * Math.PI * 0.86) * 0.74 + Math.pow(Math.min(1, uD), 0.75) * 0.36;
                        const ruffle = Math.sin(uD * 14.0 - phase * 1.1) * 0.50;
                        const maxH = dorsalMaxH * sailContour + ruffle;
                        if (hAbove <= maxH) {
                            const rNorm = hAbove / Math.max(1, maxH);
                            const rayWave = Math.abs(Math.sin((uD * 9.0 + rNorm * 0.8) * Math.PI));
                            const isRay = rayWave < 0.20 && rNorm > 0.12;
                            const foldVal = Math.sin(uD * 6.5 - phase * 1.3 + rNorm * 2.2);
                            const isRim = rNorm > 0.88 || uD < 0.05;
                            const col = sampleFinSilk(rNorm, isRay, foldVal > 0.2, rNorm > 0.72, isRim, bx, by);
                            bfBlendPixel(data, px, py, col);
                        }
                    }
                }
            }

            // 3. SWEEPING TRAPEZOIDAL ANAL FIN CURTAIN (starts mid-belly & flows gracefully down-back!)
            if (bx >= -16.5 * turnBodyX && bx <= 1.8 * turnBodyX && by > -1.0 && by <= (analMaxH + 5.5)) {
                const spY = spineYAt(bx);
                const aRootStart = 0.8 * turnBodyX;
                const aRootEnd = -10.4 * turnBodyX;
                const hBelow = by - (spY + 2.0);
                if (hBelow > 0) {
                    const sweepBack = Math.pow(hBelow / Math.max(1, analMaxH), 1.18) * (5.2 - flare * 1.2) * turnBodyX;
                    const uA = (aRootStart - (bx + sweepBack)) / Math.max(1, aRootStart - aRootEnd);
                    if (uA >= 0 && uA <= 1.05) {
                        const curtainShape = 0.36 + Math.pow(Math.min(1, uA), 0.66) * 0.72;
                        const ruffle = Math.sin(uA * 15.0 - phase * 1.25) * 0.55;
                        const maxH = analMaxH * curtainShape + ruffle;
                        if (hBelow <= maxH) {
                            const rNorm = hBelow / Math.max(1, maxH);
                            const rayWave = Math.abs(Math.sin((uA * 10.5 + rNorm * 0.6) * Math.PI));
                            const isRay = rayWave < 0.19 && rNorm > 0.12;
                            const foldVal = Math.sin(uA * 7.0 - phase * 1.35 + rNorm * 2.0);
                            const isRim = rNorm > 0.88 || uA < 0.05;
                            const col = sampleFinSilk(rNorm, isRay, foldVal > 0.2, rNorm > 0.74, isRim, bx, by);
                            bfBlendPixel(data, px, py, col);
                        }
                    }
                }
            }
        }
    }

    // -------------------------------------------------------------------------
    // 4. TWIN ELONGATED PELVIC (VENTRAL) STREAMER FINS (with luminous dagger tips!)
    // -------------------------------------------------------------------------
    const venLen = Math.round((8.4 + flare * 2.4) * sc);
    for (let pair = 0; pair < 2; pair++) {
        const baseBx = (3.4 - pair * 1.1) * turnBodyX;
        const baseBy = 2.3;
        for (let s = 0; s <= venLen; s++) {
            const t = s / Math.max(1, venLen);
            const sway = Math.sin(phase * 1.3 - t * 2.8 + pair * 0.8) * (0.9 + t * 1.2);
            const vbx = baseBx - t * (5.4 + flare * 0.8) * turnBodyX + sway * 0.4;
            const vby = baseBy + t * (7.8 + flare * 2.2) + Math.abs(sway) * 0.2;
            const [vx, vy] = toBuf(vbx, vby);
            const col = t > 0.72 ? c.finRim : (t > 0.36 ? c.finRay : (pair === 0 ? c.finMid : c.finBase));
            bfBlendPixel(data, vx, vy, col);
            if (t < 0.65 && sc >= 0.9) bfBlendPixel(data, vx + (flipX ? 1 : -1), vy, pair === 0 ? c.finBase : c.finMid);
        }
    }

    // -------------------------------------------------------------------------
    // 5. TERRITORIAL FLARING GILL BEARD (BRANCHIOSTEGAL MEMBRANE — ONLY during active flare!)
    // -------------------------------------------------------------------------
    if (flare > 0.66) {
        const bStrength = Math.min(1, (flare - 0.66) / 0.30);
        const bRad = (2.1 + bStrength * 1.7) * sc;
        const [bgx, bgy] = toBuf(5.2 * turnBodyX, 2.1 + bStrength * 0.7);
        for (let dy = -Math.ceil(bRad); dy <= Math.ceil(bRad); dy++) {
            for (let dx = -Math.ceil(bRad); dx <= Math.ceil(bRad); dx++) {
                const d2 = (dx * dx + dy * dy) / Math.max(0.5, bRad * bRad);
                if (d2 <= 1.0 && dy >= -bRad * 0.35) {
                    bfBlendPixel(data, bgx + dx, bgy + dy, d2 > 0.62 ? c.beardEdge : c.beard);
                }
            }
        }
    }

    // -------------------------------------------------------------------------
    // 6. SLEEK ELONGATED MUSCULAR BETTA BODY (Tight bounding box = 16x faster than full-buffer scan!)
    // -------------------------------------------------------------------------
    const bodyMinX = -11.4 * turnBodyX;
    const bodyMaxX = 9.8 * turnBodyX;
    const bRadX = Math.ceil(14 * sc);
    const bRadY = Math.ceil(10 * sc);
    const bX0 = Math.max(0, BF_BUF_CX - bRadX);
    const bX1 = Math.min(BF_BUF_W - 1, BF_BUF_CX + bRadX);
    const bY0 = Math.max(0, BF_BUF_CY - bRadY);
    const bY1 = Math.min(BF_BUF_H - 1, BF_BUF_CY + bRadY);
    for (let py = bY0; py <= bY1; py++) {
        const dyBuf = (py - BF_BUF_CY) * invSc;
        for (let px = bX0; px <= bX1; px++) {
            const dxBuf = ((flipX ? (BF_BUF_CX - px) : (px - BF_BUF_CX))) * invSc;
            const bx = dxBuf * cosP + dyBuf * sinP;
            const by = -dxBuf * sinP + dyBuf * cosP;
            if (bx < bodyMinX || bx > bodyMaxX) continue;

            const uB = bx / Math.max(0.5, turnBodyX);
            const spY = spineYAt(uB);
            // Authentic sleek 3.6:1 Betta splendens hydrodynamic torpedo silhouette!
            let topProf;
            let botProf;
            if (uB > 3.6) {
                const ht = (uB - 3.6) / 6.0;
                if (ht > 1.0) continue;
                topProf = -(2.55 * Math.pow(1 - ht, 0.80) + 0.12 * Math.sin(ht * Math.PI));
                botProf = 2.95 * Math.pow(1 - ht, 0.64) - ht * 1.10;
            } else if (uB >= -2.8) {
                const mt = (uB + 2.8) / 6.4;
                topProf = -(2.60 + Math.sin(mt * Math.PI) * 0.55);
                botProf = 2.75 + Math.sin(mt * Math.PI) * 0.50;
            } else {
                const tt = (-2.8 - uB) / 8.4;
                if (tt > 1.0) continue;
                topProf = -(2.60 * (1 - tt * 0.56));
                botProf = 2.75 * (1 - tt * 0.58);
            }

            const relY = by - spY;
            if (relY < topProf || relY > botProf) continue;
            const vNorm = (relY - topProf) / Math.max(0.5, botProf - topProf);

            const scaleCell = ((Math.floor(uB * 0.85) + Math.floor(relY * 0.95)) & 1) === 0;
            let col;
            if (c.pattern === 'koi') {
                const kn = bfKoiPattern(uB, relY, fish.seed);
                if (kn > 0.92 && vNorm < 0.68) col = c.scaleSpec;
                else if (kn > 0.25) col = vNorm < 0.38 ? c.bodyHi : c.bodyDark;
                else if (kn < -0.56) col = c.koiInk;
                else col = vNorm < 0.42 ? c.koiIvory : c.bodyMid;
            } else if (c.pattern === 'dragon') {
                if (uB > 5.8) col = vNorm < 0.45 ? c.bodyMid : c.bodyDark;
                else if (vNorm < 0.24) col = scaleCell ? c.scaleSpec : c.bodyHi;
                else if (vNorm < 0.74) col = scaleCell ? c.bodyHi : c.bodyMid;
                else col = c.bodyDark;
            } else if (c.pattern === 'samurai') {
                if (vNorm < 0.46 && uB < 5.8 && uB > -9.2) {
                    col = scaleCell ? (vNorm < 0.22 ? c.scaleSpec : c.bodyHi) : c.bodyMid;
                } else {
                    col = vNorm > 0.72 ? c.bodyDark : c.bodyMid;
                }
            } else {
                if (vNorm < 0.22) col = scaleCell ? c.scaleSpec : c.bodyHi;
                else if (vNorm < 0.56) col = (scaleCell && uB < 4.2 && uB > -8.6) ? c.bodyHi : c.bodyMid;
                else if (vNorm < 0.82) col = c.bodyMid;
                else col = c.bodyDark;
            }

            if (Math.abs(uB - (4.0 - Math.abs(relY) * 0.22)) < 0.42 && relY > -1.3 && relY < 1.9) {
                col = c.bodyDark;
            }
            if (uB > 8.6 && relY > -1.2 && relY < 0.4) {
                col = c.bodyHi;
            }

            bfBlendPixel(data, px, py, col);
        }
    }

    // -------------------------------------------------------------------------
    // 7. LUMINOUS JEWEL BETTA EYE
    // -------------------------------------------------------------------------
    const [ex, ey] = toBuf(6.7 * turnBodyX, -0.7);
    const eyeR = Math.max(1.1, 1.35 * sc);
    for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
            const d = Math.hypot(dx, dy);
            if (d <= eyeR) {
                bfBlendPixel(data, ex + dx, ey + dy, d > eyeR * 0.62 ? c.eyeRing : c.eyePupil);
            }
        }
    }
    bfBlendPixel(data, ex + (flipX ? 0.4 : -0.4), ey - 0.6, c.eyeSpec);

    // -------------------------------------------------------------------------
    // 8. FLUTTERING TRANSLUCENT PECTORAL FINS (Rapid hover beats; huge velvet Dumbo Ears!)
    // -------------------------------------------------------------------------
    const pecFreq = (fish.state === 'hover' || fish.state === 'leaf_rest') ? 3.5 : (turnSqueeze > 0.15 ? 3.8 : 2.1);
    const pecWave = Math.sin(phase * pecFreq);
    const pecLen = (c.dumbo ? 8.4 : 4.8) * (0.82 + 0.24 * pecWave);
    const pecSpread = c.dumbo ? 0.84 : 0.54;
    const pecBaseAng = 2.64 - pecWave * 0.34 - turnSqueeze * 0.35;
    const [pRootX, pRootY] = toBuf(2.8 * turnBodyX, 1.1);
    const pMinX = Math.max(0, Math.floor(pRootX - (pecLen + 2) * sc));
    const pMaxX = Math.min(BF_BUF_W - 1, Math.ceil(pRootX + (pecLen + 2) * sc));
    const pMinY = Math.max(0, Math.floor(pRootY - (pecLen + 2) * sc));
    const pMaxY = Math.min(BF_BUF_H - 1, Math.ceil(pRootY + (pecLen + 2) * sc));

    for (let py = pMinY; py <= pMaxY; py++) {
        const dyBuf = (py - BF_BUF_CY) * invSc;
        for (let px = pMinX; px <= pMaxX; px++) {
            const dxBuf = ((flipX ? (BF_BUF_CX - px) : (px - BF_BUF_CX))) * invSc;
            const bx = dxBuf * cosP + dyBuf * sinP;
            const by = -dxBuf * sinP + dyBuf * cosP;
            const pdx = bx - 2.8 * turnBodyX;
            const pdy = by - 1.1;
            const pr = Math.hypot(pdx, pdy);
            if (pr < 0.7 || pr > pecLen) continue;
            let pa = Math.atan2(pdy, pdx) - pecBaseAng;
            while (pa > Math.PI) pa -= Math.PI * 2;
            while (pa < -Math.PI) pa += Math.PI * 2;
            if (Math.abs(pa) <= pecSpread) {
                const prNorm = pr / pecLen;
                const edgeR = 1.0 - Math.pow(Math.abs(pa) / pecSpread, 3.0) * 0.18;
                if (prNorm <= edgeR) {
                    const isPecRay = Math.abs(Math.sin(pa * (c.dumbo ? 11 : 7))) < 0.22;
                    const isPecRim = prNorm > edgeR - 0.16;
                    bfBlendPixel(data, px, py, isPecRim ? c.pecRim : (isPecRay ? c.pecRay : c.pecFill));
                }
            }
        }
    }

    surf.ctx.putImageData(surf.img, 0, 0);
    return surf.canvas;
}

// ============================================================================
// BÖLÜM BAŞI: SHOW-GRADE HALFMOON BETTA KİNEMATİĞİ & ETOLOJİ MOTORU
// ============================================================================

let bfSpawnSlot = 0;

export class PixelBetta {
    constructor() {
        if (creatures.length === 0) bfSpawnSlot = 0;
        const slot = bfSpawnSlot++;
        this.depthTier = BF_SLOT_TIERS[slot % BF_SLOT_TIERS.length];
        this.depthCfg = BF_DEPTH_TIERS[this.depthTier];
        this.morphKey = BF_MORPH_ORDER[slot % BF_MORPH_ORDER.length];
        this.pal = BF_MORPHS[this.morphKey];
        this.rgb = this.pal.rgb;
        this.seed = (slot * 29 + 13) % 97;

        const homeFrac = BF_HOME_LANES[slot % BF_HOME_LANES.length];
        const homeYFrac = BF_HOME_Y_FRACS[slot % BF_HOME_Y_FRACS.length];
        this.homeXFrac = homeFrac;
        this.homeYFrac = homeYFrac;
        this.x = Math.max(44, Math.min(pw - 44, homeFrac * pw + (Math.random() - 0.5) * 28));
        const floorY = getBettaSubstrateY(this.x, pw, ph);
        this.y = Math.max(22, Math.min(floorY - 30, Math.round(ph * homeYFrac + (Math.random() - 0.5) * 18)));
        this.homeY = this.y;

        this.dir = (slot & 1) === 0 ? 1 : -1;
        this.facingX = this.dir; // Continuous [-1..+1] horizontal yaw for smooth 3D silk turns!
        this.turnBend = 0;
        this.pitch = 0;
        this.angle = this.dir === 1 ? 0 : Math.PI;
        this.baseSpeed = (0.20 + Math.random() * 0.08) * this.depthCfg.speedMult;
        this.curSpeed = this.baseSpeed * 0.7;
        this.phase = Math.random() * Math.PI * 2;

        this.state = (slot % 4 === 0) ? 'hover' : 'cruise';
        this.stateTimer = 85 + Math.random() * 140;
        this.flareAmt = 0.16;
        this.flareTarget = 0.16;
        this.flareTimer = 0;
        this.flareCooldown = 140 + (slot * 45);
        this.eatCooldown = 0;
        this.hunting = false;
        this.restTarget = null;
        this.bubbles = [];

        this.surfaceRipple = 0;
        this.rippleX = this.x;
<<<<<<< HEAD

        const themes = [
            {
                kind: 'butterfly', bodyDark: '#172554', bodyMid: '#2563eb', bodyHi: '#60a5fa',
                finBase: '#1d4ed8', finMid: '#3b82f6', finRay: '#7dd3fc', finRim: 'rgba(186, 230, 253, 0.72)',
                pec: 'rgba(147, 197, 253, 0.65)', rgb: [56, 189, 248]
            },
            {
                kind: 'dragon', bodyDark: '#7f1d1d', bodyMid: '#cbd5e1', bodyHi: '#f1f5f9',
                finBase: '#991b1b', finMid: '#e11d48', finRay: '#fb7185', finRim: 'rgba(253, 164, 175, 0.72)',
                pec: 'rgba(253, 164, 175, 0.65)', rgb: [251, 113, 133]
            },
            {
                kind: 'mustard', bodyDark: '#134e4a', bodyMid: '#0d9488', bodyHi: '#5eead4',
                finBase: '#0f766e', finMid: '#ca8a04', finRay: '#eab308', finRim: 'rgba(253, 224, 71, 0.72)',
                pec: 'rgba(253, 224, 71, 0.62)', rgb: [45, 212, 191]
            },
            {
                kind: 'koi', bodyDark: '#9a3412', bodyMid: '#fed7aa', bodyHi: '#f97316',
                finBase: '#be123c', finMid: '#ea580c', finRay: '#38bdf8', finRim: 'rgba(125, 211, 252, 0.70)',
                pec: 'rgba(253, 186, 116, 0.65)', rgb: [251, 146, 60]
            },
            {
                kind: 'orchid', bodyDark: '#1e1b4b', bodyMid: '#4338ca', bodyHi: '#818cf8',
                finBase: '#4c1d95', finMid: '#7e22ce', finRay: '#c084fc', finRim: 'rgba(232, 121, 249, 0.72)',
                pec: 'rgba(216, 180, 254, 0.65)', rgb: [192, 132, 252]
            }
        ];
        this.pal = themes[Math.floor(Math.random() * themes.length)];
        this.rgb = this.pal.rgb;
        this.seed = Math.floor(Math.random() * 100);

        this.history = [];
        for (let i = 0; i < 20; i++) {
            this.history.push({ x: this.x - this.dir * i * 0.85, y: this.y });
        }
=======
        this._surf = null;
        this._surfInit = false;
        this._lastDrawPhase = -999;
        this._lastDrawFacing = -999;
        this._lastDrawPitch = -999;
        this._lastDrawFlare = -999;
        this._lastDrawLight = null;
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
    }

    /** Preserved resize-collection hook */
    shiftHistory(_dx, _dy) {}

    spawnMicroBubble(ox = 0, oy = 0) {
        if (this.bubbles.length >= 6) this.bubbles.shift();
        this.bubbles.push({
            x: this.x + ox,
            y: this.y + oy,
            vy: 0.24 + Math.random() * 0.14,
            phase: Math.random() * Math.PI * 2,
            life: 44 + Math.floor(Math.random() * 24),
        });
    }

    update(t) {
        if (this.eatCooldown > 0) this.eatCooldown = Math.max(0, this.eatCooldown - frameScale);
        if (this.flareTimer > 0) this.flareTimer = Math.max(0, this.flareTimer - frameScale);
        if (this.flareCooldown > 0) this.flareCooldown = Math.max(0, this.flareCooldown - frameScale);
        if (this.surfaceRipple > 0) this.surfaceRipple = Math.max(0, this.surfaceRipple - 0.30 * frameScale);

        // Update personal micro-bubbles (from surface air sips & bloodworm snaps!)
        for (let i = this.bubbles.length - 1; i >= 0; i--) {
            const b = this.bubbles[i];
            b.y -= b.vy * frameScale;
            b.x += Math.sin(t * 0.006 + b.phase) * 0.12 * frameScale;
            b.life -= frameScale;
            if (b.life <= 0 || b.y < 3) this.bubbles.splice(i, 1);
        }

        const floorY = getBettaSubstrateY(this.x, pw, ph);
        const currentFlow = getBettaCurrent(this.x, this.y, t) * 0.014;
        let targetPitch = 0;
        let targetSpd = this.baseSpeed;
        this.hunting = false;
        this.flareTarget = this.flareTimer > 0 ? 0.96 : (this.state === 'hover' ? 0.34 : 0.16);

        // 1. LIVE BLOODWORM STALK & DART HUNTING!
        const worm = findAvailableStimulus(this, 'bloodworm', Math.max(420, pw * 0.88));
        if (worm) {
            this.hunting = true;
            this.state = 'cruise';
            this.restTarget = null;
            this.flareTarget = 0.72;
            const aimY = Math.min(worm.y, getBettaSubstrateY(worm.x, pw, ph) - 7);
            const dx = worm.x - this.x;
            const dy = aimY - this.y;
            const dist = Math.max(1, Math.hypot(dx, dy));

            if (Math.abs(dx) > 5) this.dir = dx >= 0 ? 1 : -1;
            targetPitch = Math.max(-0.52, Math.min(0.52, Math.atan2(dy, Math.abs(dx) + 4)));
            targetSpd = this.baseSpeed * (dist < 42 ? 2.15 : 1.55);

            if (dist < 10) {
                worm.life = 0;
                this.eatCooldown = 76;
                this.flareTimer = 54;
                this.state = 'hover';
                this.stateTimer = 58;
                this.homeY = Math.max(ph * 0.20, Math.min(floorY - 26, this.y));
                this.spawnMicroBubble(this.dir * 9, -2);
                this.spawnMicroBubble(this.dir * 7, -4);
            }
        } else {
            // 2. RARE, REGAL MUTUAL TERRITORIAL FLARE (capped to at most 1 pair at a time so tank stays serene & spread out!)
            let activeFlaringCount = 0;
            for (let i = 0; i < creatures.length; i++) {
                if (creatures[i]?.state === 'flare') activeFlaringCount++;
            }
            if (activeFlaringCount === 0 && this.state !== 'flare' && this.state !== 'surface_sip' && this.flareCooldown <= 0) {
                for (let i = 0; i < creatures.length; i++) {
                    const other = creatures[i];
                    if (!other || other === this || typeof other.x !== 'number') continue;
                    if (Math.abs((other.depthTier ?? 1) - this.depthTier) > 1) continue;
                    const dx = other.x - this.x;
                    const dy = other.y - this.y;
                    const d = Math.hypot(dx, dy);
                    if (d > 28 && d < 62 && Math.abs(dy) < 22) {
                        this.state = 'flare';
                        this.stateTimer = 76 + Math.random() * 28;
                        this.flareTimer = 86;
                        this.flareCooldown = 540;
                        this.dir = dx >= 0 ? 1 : -1;
                        if (other.state !== 'flare' && other.flareCooldown <= 0) {
                            other.state = 'flare';
                            other.stateTimer = 70 + Math.random() * 24;
                            other.flareTimer = 82;
                            other.flareCooldown = 540;
                            other.dir = dx >= 0 ? -1 : 1;
                        }
                        break;
                    }
                }
            }

            if (this.state === 'flare') {
                this.stateTimer -= frameScale;
                this.flareTarget = 1.0;
                targetSpd = 0.02;
                targetPitch = Math.sin(this.phase * 1.4) * 0.07 - 0.04;
                if (this.stateTimer <= 0) {
                    this.state = 'cruise';
                    this.stateTimer = 135 + Math.random() * 140;
                    this.dir *= -1;
                    this.homeY = Math.max(ph * 0.16, Math.min(floorY - 28, ph * this.homeYFrac + (Math.random() - 0.5) * 32));
                }
            } else if (this.state === 'surface_sip') {
                this.stateTimer -= frameScale;
                targetPitch = -0.44;
                targetSpd = this.baseSpeed * 1.30;
                this.flareTarget = 0.22;

                if (this.y <= 12 || this.stateTimer <= 0) {
                    if (this.y <= 15) {
                        this.surfaceRipple = 10;
                        this.rippleX = this.x + this.dir * 9;
                        pushGpuWaterRipple(this.rippleX / Math.max(1, pw), 4 / Math.max(1, ph), 0.72);
                        this.spawnMicroBubble(this.dir * 8, 1);
                        this.spawnMicroBubble(this.dir * 6, 3);
                    }
                    this.state = 'cruise';
                    this.stateTimer = 130 + Math.random() * 150;
                    this.homeY = ph * this.homeYFrac + (Math.random() - 0.5) * 28;
                    this.pitch = 0.28;
                }
            } else if (this.state === 'leaf_rest' && this.restTarget) {
                const dx = this.restTarget.x - this.x;
                const dy = this.restTarget.y - this.y;
                const dist = Math.hypot(dx, dy);
                if (dist > 8) {
                    if (Math.abs(dx) > 4) this.dir = dx >= 0 ? 1 : -1;
                    targetPitch = Math.max(-0.34, Math.min(0.36, Math.atan2(dy, Math.abs(dx) + 8)));
                    targetSpd = this.baseSpeed * 0.78;
                } else {
                    this.stateTimer -= frameScale;
                    targetSpd = 0.012;
                    targetPitch = -0.05 + Math.sin(this.phase * 0.45) * 0.03;
                    this.flareTarget = 0.30;
                    if (this.stateTimer <= 0) {
                        this.restTarget = null;
                        this.state = 'cruise';
                        this.stateTimer = 120 + Math.random() * 160;
                        this.homeY = ph * this.homeYFrac + (Math.random() - 0.5) * 32;
                    }
                }
            } else if (this.state === 'hover') {
                this.stateTimer -= frameScale;
                targetSpd = 0.022;
                targetPitch = this.y < ph * 0.22 ? 0.10 : (-0.06 + Math.sin(this.phase * 0.5) * 0.05);

                if (this.stateTimer <= 0) {
                    const roll = Math.random();
                    if (roll < 0.10 && this.y > ph * 0.30) {
                        this.state = 'surface_sip';
                        this.stateTimer = 110;
                    } else if (roll < 0.20) {
                        const lm = getBettaLandmarks(pw, ph);
                        const spots = lm.restSpots;
                        this.restTarget = spots[Math.floor(Math.random() * spots.length)];
                        this.state = 'leaf_rest';
                        this.stateTimer = 95 + Math.random() * 85;
                    } else {
                        this.state = 'cruise';
                        this.stateTimer = 125 + Math.random() * 170;
                        const homeX = this.homeXFrac * pw;
                        if (Math.abs(this.x - homeX) > pw * 0.24) {
                            this.dir = homeX >= this.x ? 1 : -1;
                        } else if (Math.random() < 0.42) {
                            this.dir *= -1;
                        }
                        this.homeY = Math.max(ph * 0.16, Math.min(floorY - 28, ph * this.homeYFrac + (Math.random() - 0.5) * 44));
                    }
                }
            } else {
                // Aristocratic panoramic patrol with soft home-territory lanes + personal-space separation!
                this.stateTimer -= frameScale;
                const safeHomeY = Math.max(ph * 0.15, Math.min(this.homeY, floorY - 26));
                const dyHome = safeHomeY - this.y;
                targetPitch = Math.max(-0.28, Math.min(0.30, dyHome * 0.014 + Math.sin(this.phase * 0.38) * 0.05));
                targetSpd = this.baseSpeed * (0.85 + 0.26 * Math.sin(this.phase * 0.72));

                // Gentle peer personal-space spacing so the 7 Bettas spread poetically across ALL of the 1920x1080 tank!
                for (let i = 0; i < creatures.length; i++) {
                    const other = creatures[i];
                    if (!other || other === this || typeof other.x !== 'number') continue;
                    const ox = this.x - other.x;
                    const oy = this.y - other.y;
                    const od = Math.hypot(ox, oy);
                    if (od > 1 && od < 68) {
                        if (Math.abs(ox) > 12 && Math.sign(ox) !== this.dir && Math.abs(this.facingX) > 0.85) {
                            this.dir = ox >= 0 ? 1 : -1;
                        }
                        targetPitch += Math.max(-0.18, Math.min(0.18, (oy / od) * 0.18));
                        break;
                    }
                }

                // Soft territory turning & aquarium glass-wall pivot (never clumps or wraps!)
                const marginX = Math.max(38, Math.round(32 * this.depthCfg.scale));
                const homeX = this.homeXFrac * pw;
                if (this.x < marginX && this.dir === -1) {
                    this.dir = 1;
                } else if (this.x > pw - marginX && this.dir === 1) {
                    this.dir = -1;
                } else if (this.x < homeX - pw * 0.30 && this.dir === -1) {
                    this.dir = 1;
                } else if (this.x > homeX + pw * 0.30 && this.dir === 1) {
                    this.dir = -1;
                }

                if (this.stateTimer <= 0) {
                    this.state = 'hover';
                    this.stateTimer = 55 + Math.random() * 88;
                    if (Math.random() < 0.24) this.flareTimer = 38 + Math.random() * 26;
                }
            }
        }

        // Gentle surface & aquascape floor clearances
        if (this.state !== 'surface_sip' && !worm && this.y < Math.max(18, ph * 0.14)) {
            targetPitch = Math.max(targetPitch, 0.24);
        }
        const minClear = worm ? 10 : Math.round(20 * this.depthCfg.scale);
        if (this.y > floorY - minClear) {
            targetPitch = Math.min(targetPitch, -0.32);
        }

        // Smooth graceful 3D yaw turn (continuous facingX -1..+1 + trailing tail bend inertia!)
        const prevFacing = this.facingX;
        const turnRate = this.hunting ? 0.14 : 0.068;
        this.facingX += (this.dir - this.facingX) * frameSmoothing(turnRate);
        if (Math.abs(this.facingX) < 0.04) this.facingX = this.dir * 0.04;
        const dFacing = this.facingX - prevFacing;
        const desiredBend = Math.max(-1, Math.min(1, dFacing * 11.5));
        this.turnBend += (desiredBend - this.turnBend) * frameSmoothing(0.14);

        // Slow slightly right through the apex of a 3D pivot turn so silk tail drapes naturally!
        const turnSlow = 0.42 + 0.58 * Math.abs(this.facingX);
        this.pitch += (targetPitch - this.pitch) * frameSmoothing(0.085);
        this.curSpeed += (targetSpd * turnSlow - this.curSpeed) * frameSmoothing(0.09);
        this.flareAmt += (this.flareTarget - this.flareAmt) * frameSmoothing(0.085);

        const phaseStep = this.hunting
            ? 0.125
            : (this.state === 'flare' ? 0.095 : (this.state === 'hover' || this.state === 'leaf_rest' ? 0.056 : 0.076));
        this.phase += phaseStep * frameScale;

        const headingDir = this.facingX >= 0 ? 1 : -1;
        this.angle = headingDir === 1 ? this.pitch : (Math.PI - this.pitch);

        this.x += (Math.cos(this.angle) * this.curSpeed + currentFlow) * frameScale;
        this.y += Math.sin(this.angle) * this.curSpeed * frameScale;

        // Soft aquarium glass wall clamp (keeps every Halfmoon Betta gracefully inside the glass tank!)
        this.x = Math.max(24, Math.min(pw - 24, this.x));
        this.y = Math.max(9, Math.min(floorY - 9, this.y));
    }

    draw() {
        const bx = Math.round(this.x);
        const by = Math.round(this.y);

        // Expanding meniscus surface ripple right after an atmospheric air breath!
        if (this.surfaceRipple > 0) {
            const r = Math.round((10 - this.surfaceRipple) * 1.9);
            const alpha = Math.min(0.85, this.surfaceRipple / 12).toFixed(2);
            pRect(this.rippleX - r, 2, 3, 1, `rgba(224, 248, 255, ${alpha})`);
            pRect(this.rippleX + r - 1, 2, 3, 1, `rgba(224, 248, 255, ${alpha})`);
            pRect(this.rippleX - Math.round(r * 0.5), 3, Math.round(r), 1, `rgba(255, 255, 255, ${(Number(alpha) * 0.55).toFixed(2)})`);
        }

        // Soft dappled shadow cast onto the white La Plata sand canyon whenever a Betta glides low above it!
        const floorY = getBettaSubstrateY(this.x, pw, ph);
        const altAboveFloor = floorY - this.y;
        if (altAboveFloor > 4 && altAboveFloor < 52) {
            const shFactor = 1 - altAboveFloor / 52;
            const shW = Math.round((16 + shFactor * 12) * this.depthCfg.scale);
            const shA = (shFactor * (isLightMode ? 0.24 : 0.14)).toFixed(2);
            pRect(bx - Math.floor(shW * 0.5), floorY + 1, shW, 2, `rgba(2, 12, 18, ${shA})`);
        }

        // Render Show-Grade Halfmoon Betta via per-fish cached Uint32Array surface (re-rasterizes only on visible pose step -> ~2ms CPU!)
        if (!this._surfInit) {
            this._surfInit = true;
            this._surf = bfCreateFishSurface();
        }
        if (this._surf && ctx && typeof ctx.drawImage === 'function') {
            const needRedraw = this._lastDrawLight !== isLightMode
                || Math.abs(this.phase - this._lastDrawPhase) >= 0.14
                || Math.abs(this.facingX - this._lastDrawFacing) >= 0.045
                || Math.abs(this.pitch - this._lastDrawPitch) >= 0.045
                || Math.abs(this.flareAmt - this._lastDrawFlare) >= 0.045;
            if (needRedraw) {
                bfRasterizeBetta(this, this._surf, isLightMode);
                this._lastDrawLight = isLightMode;
                this._lastDrawPhase = this.phase;
                this._lastDrawFacing = this.facingX;
                this._lastDrawPitch = this.pitch;
                this._lastDrawFlare = this.flareAmt;
            }
            ctx.drawImage(this._surf.canvas, bx - BF_BUF_CX, by - BF_BUF_CY);
        } else {
            pRect(bx - 8, by - 3, 16, 6, this.pal.bodyMid);
        }

        // Personal tiny glistening micro-bubbles rising from air sips / bloodworm snaps
        for (let i = 0; i < this.bubbles.length; i++) {
            const b = this.bubbles[i];
            const ba = Math.min(0.82, b.life / 24).toFixed(2);
            pRect(Math.round(b.x), Math.round(b.y), 2, 2, `rgba(186, 238, 252, ${(Number(ba) * 0.45).toFixed(2)})`);
            pRect(Math.round(b.x), Math.round(b.y), 1, 1, `rgba(255, 255, 255, ${ba})`);
        }
<<<<<<< HEAD

        const venBaseX = this.x + cos * 1.4 + perpX * 2.0 * upSign;
        const venBaseY = this.y + sin * 1.4 + perpY * 2.0 * upSign;
        for (let v = 0; v < 7; v++) {
            const vSway = Math.sin(this.phase - v * 0.38) * 0.65;
            const vx = venBaseX - cos * v * 0.48 + perpX * (v * 0.85 * upSign + vSway);
            const vy = venBaseY - sin * v * 0.48 + perpY * (v * 0.85 * upSign + vSway);
            pRect(vx - cos * 1.3, vy - sin * 1.3, 1, 1, v >= 5 ? this.pal.finRim : this.pal.finBase);
            pRect(vx, vy, 1, 2, v >= 5 ? this.pal.finRim : (v >= 3 ? this.pal.finRay : this.pal.finMid));
        }

        const bettaPal = [null, '#060c1a', this.pal.bodyMid, this.pal.bodyHi, this.pal.bodyDark, '#1e293b'];
        RasterBuffer.begin(this.x - 12, this.y - 12, 24, 24);
        for (let b = -5; b <= 6; b++) {
            const dorsalArch = b >= -2 && b <= 3 ? 0.45 : 0;
            const halfThick = (b > 3 ? (6.4 - b) * 0.74 : (b < -2 ? (6.2 + b) * 0.72 : 2.5)) + dorsalArch;
            for (let w = -Math.floor(halfThick); w <= Math.floor(halfThick); w++) {
                const bx = this.x + cos * b + perpX * w;
                const by = this.y + sin * b + perpY * w;
                let cIdx = 2;

                if (this.pal.kind === 'koi') {
                    if ((b + w + this.seed) % 4 === 0) cIdx = 5;
                    else if ((b * w + this.seed) % 3 === 0) cIdx = 3;
                    else if (b < -1) cIdx = 4;
                } else if (this.pal.kind === 'dragon') {
                    cIdx = ((b + w) % 2 === 0 && Math.abs(w) <= 1 && b <= 3) ? 3 : (w * upSign > 1 ? 4 : 2);
                } else {
                    if (w * upSign < 0) cIdx = ((b + w) % 2 === 0 && b <= 3) ? 3 : 2;
                    else if (w * upSign > 0) cIdx = 4;
                }
                RasterBuffer.plotWorld(bx, by, cIdx);
            }
        }
        // Seal rotation pinholes without drawing a dark ring that severs the body from its silk fins
        RasterBuffer.finalizeAndFlush(pRect, bettaPal, 0, true);

        const lipX = this.x + cos * 6.3 - perpX * 0.5 * upSign;
        const lipY = this.y + sin * 6.3 - perpY * 0.5 * upSign;
        pRect(lipX, lipY, 1, 1, this.pal.bodyHi);

        const gillCurveX = this.x + cos * 2.6 + perpX * 0.8 * upSign;
        const gillCurveY = this.y + sin * 2.6 + perpY * 0.8 * upSign;
        pRect(gillCurveX, gillCurveY, 1, 2, this.pal.bodyDark);

        if (this.flareTimer > 0) {
            const gillX = this.x + cos * 2.2 + perpX * 2.1 * upSign;
            const gillY = this.y + sin * 2.2 + perpY * 2.1 * upSign;
            pRect(gillX, gillY, 2, 2, '#991b1b');
            pRect(gillX - cos * 0.8, gillY - sin * 0.8, 1, 2, '#ef4444');
        }

        const pecFlutter = Math.sin(this.phase * (this.state === 'hover' ? 3.2 : 2.2));
        const pecReach = 2.2 + pecFlutter * 0.8;
        const pecAnchorX = this.x + cos * 1.8 + perpX * 0.8 * upSign;
        const pecAnchorY = this.y + sin * 1.8 + perpY * 0.8 * upSign;
        for (let pr = -1; pr <= 1; pr++) {
            const px = pecAnchorX - cos * pecReach * 0.5 + perpX * (pr + 0.8 * upSign);
            const py = pecAnchorY - sin * pecReach * 0.5 + perpY * (pr + 0.8 * upSign);
            pRect(px, py, 2, 2, this.pal.pec);
            pRect(px - cos * 0.8, py - sin * 0.8, 1, 1, this.pal.finRay);
        }

        const eyeX = this.x + cos * 4.5 - perpX * 0.6 * upSign;
        const eyeY = this.y + sin * 4.5 - perpY * 0.6 * upSign;
        pRect(eyeX, eyeY, 2, 2, '#090d16');
        pRect(eyeX, eyeY, 1, 1, '#e0f2fe');
=======
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
    }
}

// ============================================================================
// BÖLÜM SONU: BETTA BALIĞI SINIFI VE DAVRANIŞLARI
// ============================================================================
