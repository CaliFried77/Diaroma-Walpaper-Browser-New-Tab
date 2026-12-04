import { pw, ph, frameScale, frameChance, flora, creatures, pRect, ctx, frameSmoothing } from './07-habitat-state.js';
import { isLightMode } from './01-core-ui.js';
import { findAvailableStimulus } from './creature-utils.js';
import { getWetlandWaterlineY } from './wetland-diorama.js';

/* PIXELDRAGONFLY — True Side-View / 3/4-Perspective 3D Depth-Scaled Odonata Engine
   - Built strictly for side-view diorama perspective (NEVER overhead top-down crosses!):
     * Faces cleanly left or right with subtle pitch tilt (-18°..+18°) matching climb/dive velocity
     * True 3D side-view wing geometry: far-side wing pair behind synthorax + near-side translucent
       gossamer forewing & hindwing sweeping in counter-phase (up-back / forward-down) with crisp
       costa leading edge, delicate cross-venation lattice, iridescent sheen & pterostigma cells!
     * Sculpted domed compound eyes, diagonal-striped synthorax, 3 tucked articulated legs &
       10-segment flexing tapered abdomen with forked terminal claspers!
   - 3 True Perspective Depth Tiers (spawned Far -> Mid -> Near so closer dragonflies naturally
     overlap distant ones at native 1px detail — NOT upscaled blocky pixels!):
     * Tier 0 (Far):  scale 0.68 (~24px) — subtly atmospheric, patrolling near far shore & tower
     * Tier 1 (Mid):  scale 0.96 (~34px) — vibrant mid-lagoon & peat-islet patrols
     * Tier 2 (Near): scale 1.24 (~44px) — hero foreground scale with razor-sharp entomological detail!
   - 5 Distinct Authentic Species: Emperor Dragonfly, Scarlet Darter, Emerald Hawker,
     Golden-Ringed Dragonfly, and Banded Demoiselle Damselfly! */

// ============================================================================
// BÖLÜM BAŞI: 5 YUSUFÇUK TÜRÜ, YAN PROFİL 3B KANAT & DERİNLİK ÖLÇEKLİ SPRITE MOTORU
// ============================================================================

const DFLY_SPECIES = Object.freeze({
    emperor: {
        kind: 'emperor',
        outline: '#0b1829',
        thoraxDark: '#166534',
        thoraxMid: '#22c55e',
        thoraxHi: '#86efac',
        bodyDark: '#0369a1',
        bodyMid: '#38bdf8',
        bodyHi: '#bae6fd',
        segRing: '#0f172a',
        eyeDark: '#0d9488',
        eyeMid: '#2dd4bf',
        eyeHi: '#ecfeff',
        wingTint: [208, 240, 255],
        farWingTint: [148, 198, 224],
        veinTint: [142, 210, 246],
        stigma: '#0c4a6e',
        basalPatch: null,
        wingBand: null,
        slender: false,
        rgb: [56, 189, 248],
    },
    scarlet: {
        kind: 'scarlet',
        outline: '#2b0910',
        thoraxDark: '#991b1b',
        thoraxMid: '#dc2626',
        thoraxHi: '#fca5a5',
        bodyDark: '#b91c1c',
        bodyMid: '#ef4444',
        bodyHi: '#fecaca',
        segRing: '#450a0a',
        eyeDark: '#9a3412',
        eyeMid: '#f97316',
        eyeHi: '#fef08a',
        wingTint: [254, 242, 214],
        farWingTint: [204, 178, 146],
        veinTint: [248, 194, 124],
        stigma: '#7f1d1d',
        basalPatch: [245, 158, 11],
        wingBand: null,
        slender: false,
        rgb: [239, 68, 68],
    },
    emerald: {
        kind: 'emerald',
        outline: '#061f1a',
        thoraxDark: '#065f46',
        thoraxMid: '#10b981',
        thoraxHi: '#a7f3d0',
        bodyDark: '#0f766e',
        bodyMid: '#14b8a6',
        bodyHi: '#bef264',
        segRing: '#042f2e',
        eyeDark: '#15803d',
        eyeMid: '#4ade80',
        eyeHi: '#f0fdf4',
        wingTint: [212, 250, 236],
        farWingTint: [146, 204, 188],
        veinTint: [116, 222, 192],
        stigma: '#064e3b',
        basalPatch: null,
        wingBand: null,
        slender: false,
        rgb: [52, 211, 153],
    },
    golden: {
        kind: 'golden',
        outline: '#14120c',
        thoraxDark: '#242016',
        thoraxMid: '#ca8a04',
        thoraxHi: '#fef08a',
        bodyDark: '#1c1917',
        bodyMid: '#292524',
        bodyHi: '#facc15',
        segRing: '#eab308',
        eyeDark: '#15803d',
        eyeMid: '#22c55e',
        eyeHi: '#dcfce7',
        wingTint: [252, 247, 216],
        farWingTint: [198, 186, 150],
        veinTint: [234, 198, 108],
        stigma: '#422006',
        basalPatch: null,
        wingBand: null,
        slender: false,
        rgb: [250, 204, 21],
    },
    demoiselle: {
        kind: 'demoiselle',
        outline: '#09102b',
        thoraxDark: '#1e3a8a',
        thoraxMid: '#2563eb',
        thoraxHi: '#93c5fd',
        bodyDark: '#1d4ed8',
        bodyMid: '#3b82f6',
        bodyHi: '#7dd3fc',
        segRing: '#0f172a',
        eyeDark: '#1e40af',
        eyeMid: '#38bdf8',
        eyeHi: '#e0f2fe',
        wingTint: [198, 230, 252],
        farWingTint: [132, 174, 218],
        veinTint: [120, 184, 242],
        stigma: '#172554',
        basalPatch: null,
        wingBand: [29, 78, 216],
        slender: true,
        rgb: [96, 165, 250],
    },
});

// Ordered Far -> Mid -> Near so foreground dragonflies naturally paint in front of distant ones!
const DFLY_DEPTH_TIERS = Object.freeze([
    { tier: 0, label: 'far', scale: 0.68, w: 34, h: 28, speedMult: 0.78, hazeMix: 0.24 },
    { tier: 1, label: 'mid', scale: 0.96, w: 46, h: 36, speedMult: 0.98, hazeMix: 0.06 },
    { tier: 2, label: 'near', scale: 1.26, w: 58, h: 46, speedMult: 1.15, hazeMix: 0.0 },
]);

const DFLY_SLOT_TIERS = [0, 0, 1, 1, 1, 2, 2, 1, 2, 0];
const DFLY_SPECIES_KEYS = ['demoiselle', 'emerald', 'emperor', 'scarlet', 'golden', 'emperor', 'scarlet', 'emerald', 'demoiselle', 'golden'];
const DFLY_HOME_LANES = [0.24, 0.72, 0.36, 0.56, 0.78, 0.28, 0.64, 0.46, 0.82, 0.18];
const DFLY_PHASE_STEPS = 6;
const DFLY_PITCH_LEVELS = [-0.28, -0.14, 0.0, 0.14, 0.28];
const DFLY_MAX_CACHE = 420;
const DFLY_SPRITE_CACHE = new Map();

function dflyParseHex(hex) {
    return [
        parseInt(hex.slice(1, 3), 16),
        parseInt(hex.slice(3, 5), 16),
        parseInt(hex.slice(5, 7), 16),
    ];
}

function dflyPackRgba(r, g, b, a = 255) {
    return ((Math.max(0, Math.min(255, Math.round(a))) & 255) << 24)
        | ((Math.max(0, Math.min(255, Math.round(b))) & 255) << 16)
        | ((Math.max(0, Math.min(255, Math.round(g))) & 255) << 8)
        | (Math.max(0, Math.min(255, Math.round(r))) & 255);
}

function dflyTintHex(hex, hazeMix, hazeRgb, alpha = 255) {
    const [r, g, b] = dflyParseHex(hex);
    if (hazeMix <= 0.001) return dflyPackRgba(r, g, b, alpha);
    const inv = 1 - hazeMix;
    return dflyPackRgba(
        r * inv + hazeRgb[0] * hazeMix,
        g * inv + hazeRgb[1] * hazeMix,
        b * inv + hazeRgb[2] * hazeMix,
        alpha
    );
}

function dflyBlendPx(data, w, h, x, y, srcU32) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= w || iy < 0 || iy >= h) return;
    const sa = (srcU32 >>> 24) & 255;
    if (sa === 0) return;
    const idx = iy * w + ix;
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
    data[idx] = dflyPackRgba(
        sr * a + dr * inv,
        sg * a + dg * inv,
        sb * a + db * inv,
        Math.min(255, da + (255 - da) * a)
    );
}

function dflyLruGet(key) {
    if (!DFLY_SPRITE_CACHE.has(key)) return undefined;
    const val = DFLY_SPRITE_CACHE.get(key);
    DFLY_SPRITE_CACHE.delete(key);
    DFLY_SPRITE_CACHE.set(key, val);
    return val;
}

function dflyLruSet(key, val) {
    if (DFLY_SPRITE_CACHE.has(key)) DFLY_SPRITE_CACHE.delete(key);
    DFLY_SPRITE_CACHE.set(key, val);
    while (DFLY_SPRITE_CACHE.size > DFLY_MAX_CACHE) {
        const oldest = DFLY_SPRITE_CACHE.keys().next().value;
        DFLY_SPRITE_CACHE.delete(oldest);
    }
}

function dflyCompilePalette(pal, hazeMix, light) {
    const hazeRgb = light ? [174, 206, 208] : [22, 48, 66];
    const [wr, wg, wb] = pal.wingTint;
    const [fr, fg, fb] = pal.farWingTint;
    const [vr, vg, vb] = pal.veinTint;
    return {
        outline: dflyTintHex(pal.outline, hazeMix, hazeRgb, 255),
        thoraxDark: dflyTintHex(pal.thoraxDark, hazeMix, hazeRgb, 255),
        thoraxMid: dflyTintHex(pal.thoraxMid, hazeMix, hazeRgb, 255),
        thoraxHi: dflyTintHex(pal.thoraxHi, hazeMix, hazeRgb, 255),
        bodyDark: dflyTintHex(pal.bodyDark, hazeMix, hazeRgb, 255),
        bodyMid: dflyTintHex(pal.bodyMid, hazeMix, hazeRgb, 255),
        bodyHi: dflyTintHex(pal.bodyHi, hazeMix, hazeRgb, 255),
        segRing: dflyTintHex(pal.segRing, hazeMix, hazeRgb, 255),
        eyeDark: dflyTintHex(pal.eyeDark, hazeMix, hazeRgb, 255),
        eyeMid: dflyTintHex(pal.eyeMid, hazeMix, hazeRgb, 255),
        eyeHi: dflyTintHex(pal.eyeHi, hazeMix, hazeRgb, 255),
        stigma: dflyTintHex(pal.stigma, hazeMix, hazeRgb, 236),
        wingFill: dflyPackRgba(wr, wg, wb, Math.round(138 * (1 - hazeMix * 0.25))),
        wingGlint: dflyPackRgba(Math.min(255, wr + 30), Math.min(255, wg + 26), Math.min(255, wb + 22), 186),
        farWingFill: dflyPackRgba(fr, fg, fb, Math.round(108 * (1 - hazeMix * 0.25))),
        farWingRim: dflyPackRgba(fr, fg, fb, 165),
        veinCol: dflyPackRgba(vr, vg, vb, 212),
        costaCol: dflyPackRgba(Math.min(255, vr + 42), Math.min(255, vg + 42), Math.min(255, vb + 40), 238),
        basalCol: pal.basalPatch ? dflyPackRgba(pal.basalPatch[0], pal.basalPatch[1], pal.basalPatch[2], 195) : 0,
        bandCol: pal.wingBand ? dflyPackRgba(pal.wingBand[0], pal.wingBand[1], pal.wingBand[2], 196) : 0,
        bandHi: pal.wingBand ? dflyPackRgba(96, 165, 250, 215) : 0,
    };
}

/**
 * Paints ONE true side-view / 3/4-perspective translucent dragonfly wing blade
 * rooted at (rootX, rootY), extending at angle `ang` (in radians, sweeping back/up or forward/down)
 * with authentic tapered dragonfly wing profile, leading costa vein, cross-venation & pterostigma!
 */
function dflyPaintSideWing(data, w, h, rootX, rootY, length, maxChord, ang, isFar, isGlint, c, flipX) {
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    const nx = -sin;
    const ny = cos;

    const minX = Math.max(0, Math.floor(rootX - length - maxChord - 2));
    const maxX = Math.min(w - 1, Math.ceil(rootX + length + maxChord + 2));
    const minY = Math.max(0, Math.floor(rootY - length - maxChord - 2));
    const maxY = Math.min(h - 1, Math.ceil(rootY + length + maxChord + 2));

    for (let py = minY; py <= maxY; py++) {
        for (let px = minX; px <= maxX; px++) {
            const dx = px - rootX;
            const dy = py - rootY;
            const u = dx * cos + dy * sin; // distance along wing span [0..length]
            if (u < 0.6 || u > length) continue;
            const v = dx * nx + dy * ny;   // perpendicular across wing chord
            const s = u / length;
            // Realistic dragonfly wing contour: slender base, graceful full mid-blade, rounded tip
            const halfC = maxChord * Math.pow(Math.max(0, 1 - s), 0.36) * (0.34 + 0.80 * Math.sin(s * Math.PI * 0.90));
            if (halfC < 0.35 || Math.abs(v) > halfC) continue;

            const edge = Math.abs(v) / halfC;
            const isLeading = v < -halfC * 0.56;
            const drawX = flipX ? (w - 1 - px) : px;

            let col;
            if (isFar) {
                if (s > 0.74 && s < 0.90 && v < -halfC * 0.15) col = c.stigma;
                else if (isLeading || edge > 0.78 || s > 0.93) col = c.farWingRim;
                else if (c.bandCol && s > 0.34 && s < 0.72) col = c.bandCol;
                else col = c.farWingFill;
            } else {
                if (s > 0.74 && s < 0.90 && v < -halfC * 0.15) col = c.stigma;
                else if (isLeading) col = c.costaCol;
                else if (edge > 0.76 || s > 0.93) col = c.veinCol;
                else if (c.basalCol && s < 0.25) col = c.basalCol;
                else if (c.bandCol && s > 0.32 && s < 0.72) {
                    col = (Math.abs(v) < halfC * 0.34 && s > 0.44 && s < 0.62) ? c.bandHi : c.bandCol;
                } else {
                    // Longitudinal main vein + subtle crisp cross-veins
                    const crossVein = (Math.floor(u * 0.42) !== Math.floor((u - 0.38) * 0.42)) && edge < 0.72;
                    if (Math.abs(v) < 0.32 || crossVein) col = c.veinCol;
                    else col = isGlint ? c.wingGlint : c.wingFill;
                }
            }
            dflyBlendPx(data, w, h, drawX, py, col);
        }
    }
}

/**
 * Renders a native-1px TRUE SIDE-VIEW Dragonfly sprite (facing RIGHT before optional flipX)
 * at the exact depth tier scale (`far` / `mid` / `near`), with pitch tilt & 3D counter-phase wings!
 */
function dflyRenderSideViewSprite(speciesKey, tierIdx, pitchIdx, phaseIdx, isPerched, flipX, light) {
    const pal = DFLY_SPECIES[speciesKey] || DFLY_SPECIES.emperor;
    const cfg = DFLY_DEPTH_TIERS[tierIdx] || DFLY_DEPTH_TIERS[1];
    const sc = cfg.scale;
    const w = cfg.w;
    const h = cfg.h;
    const data = new Uint32Array(w * h);
    const c = dflyCompilePalette(pal, cfg.hazeMix, light);

    const cx = Math.round(w * 0.56);
    const cy = Math.round(h * (isPerched ? 0.62 : 0.58));
    const pitch = isPerched ? -0.06 : (DFLY_PITCH_LEVELS[pitchIdx] || 0);
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);

    // Transform body-local side coordinates (bx: +right toward head, by: +down) into sprite space
    const bodyToPx = (bx, by) => [
        cx + (bx * cosP - by * sinP) * sc,
        cy + (bx * sinP + by * cosP) * sc,
    ];
    const plotDisk = (bx, by, rx, ry, col) => {
        const [sx, sy] = bodyToPx(bx, by);
        const rX = Math.max(0.55, rx * sc);
        const rY = Math.max(0.55, ry * sc);
        const x0 = Math.floor(sx - rX - 1);
        const x1 = Math.ceil(sx + rX + 1);
        const y0 = Math.floor(sy - rY - 1);
        const y1 = Math.ceil(sy + rY + 1);
        for (let py = y0; py <= y1; py++) {
            for (let px = x0; px <= x1; px++) {
                const dx = (px - sx) / rX;
                const dy = (py - sy) / rY;
                if (dx * dx + dy * dy <= 1.0) {
                    const rxOut = flipX ? (w - 1 - px) : px;
                    dflyBlendPx(data, w, h, rxOut, py, col);
                }
            }
        }
    };

    // Wing kinematics in TRUE SIDE VIEW (angles in radians, 0 = right, -PI = left, -PI/2 = straight up)
    const phAng = (phaseIdx / DFLY_PHASE_STEPS) * Math.PI * 2;
    const foreWave = Math.sin(phAng);
    const hindWave = Math.cos(phAng);

    // 1. FAR-SIDE WING PAIR (drawn BEHIND the body for genuine 3D depth!)
    const [wRootFx, wRootFy] = bodyToPx(0.8, -1.8);
    const [wRootHx, wRootHy] = bodyToPx(-1.2, -1.6);
    if (isPerched) {
        const restLift = (phaseIdx & 1) ? -0.08 : 0.03;
        dflyPaintSideWing(data, w, h, wRootFx + 0.5 * sc, wRootFy - 0.6 * sc, 15.2 * sc, 2.5 * sc, -2.42 + restLift, true, false, c, flipX);
        dflyPaintSideWing(data, w, h, wRootHx + 0.3 * sc, wRootHy - 0.5 * sc, 14.0 * sc, 2.7 * sc, -2.58 + restLift, true, false, c, flipX);
    } else {
        // Far wings angled slightly higher & shifted up-back so twin translucent pairs shimmer cleanly!
        const farForeAng = -2.28 + foreWave * 0.42 + pitch;
        const farHindAng = -2.52 + hindWave * 0.38 + pitch;
        dflyPaintSideWing(data, w, h, wRootFx, wRootFy - 0.8 * sc, 15.6 * sc, (2.1 + 0.55 * Math.abs(foreWave)) * sc, farForeAng, true, false, c, flipX);
        dflyPaintSideWing(data, w, h, wRootHx, wRootHy - 0.7 * sc, 14.5 * sc, (2.3 + 0.55 * Math.abs(hindWave)) * sc, farHindAng, true, false, c, flipX);
    }

    // 2. ARTICULATED SLENDER LEGS (clasping reed tip when perched; neatly tucked forward under thorax in flight!)
    const legPairs = isPerched
        ? [[-1.5, 2.0, -3.2, 5.4], [0.5, 2.2, 0.2, 5.6], [2.4, 2.0, 4.2, 5.2]]
        : [[-1.2, 1.8, -0.2, 3.8], [0.8, 2.0, 2.2, 4.0], [2.2, 1.8, 4.0, 3.4]];
    for (let l = 0; l < legPairs.length; l++) {
        const [x0, y0, x1, y1] = legPairs[l];
        const steps = Math.max(3, Math.ceil(5 * sc));
        for (let s = 0; s <= steps; s++) {
            const t = s / steps;
            const [lx, ly] = bodyToPx(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
            const rxOut = flipX ? (w - 1 - Math.round(lx)) : Math.round(lx);
            dflyBlendPx(data, w, h, rxOut, Math.round(ly), c.outline);
        }
    }

    // 3. LONG SLEEK 10-SEGMENT TAPERED ABDOMEN (true side profile trailing gracefully to the left!)
    const abLen = pal.slender ? 18.0 : 16.8;
    const abSteps = Math.max(12, Math.ceil(abLen * sc * 1.4));
    for (let i = 0; i <= abSteps; i++) {
        const t = i / abSteps; // 0 = thorax base, 1 = tail tip
        const bx = -2.2 - t * abLen;
        // Gentle natural curve (slight upward obelisk arch when perched, sleek streamlined curve in flight!)
        const curveY = isPerched
            ? (0.4 - t * 2.2)
            : (0.4 + Math.sin(t * Math.PI) * 0.9 - pitch * t * 3.0);
        const halfH = (pal.slender ? 0.68 : 1.05) * (t < 0.16 ? (1.12 - t * 0.8) : (0.94 - t * 0.26));
        const segIdx = Math.floor(t * 10);
        const segFrac = (t * 10) - segIdx;
        const isRing = segFrac > 0.76;

        let mainCol = c.bodyMid;
        let topCol = c.bodyHi;
        let botCol = c.bodyDark;
        if (pal.kind === 'golden') {
            mainCol = isRing ? c.bodyHi : c.bodyMid;
            topCol = isRing ? c.thoraxHi : c.bodyDark;
        } else if (isRing) {
            mainCol = c.segRing;
            topCol = c.bodyDark;
        } else if (pal.kind === 'emerald' && segFrac < 0.34) {
            topCol = c.bodyHi;
        }

        plotDisk(bx, curveY, 0.75, halfH, botCol);
        plotDisk(bx, curveY - halfH * 0.18, 0.70, Math.max(0.45, halfH * 0.78), mainCol);
        if (sc >= 0.85) plotDisk(bx, curveY - halfH * 0.52, 0.55, Math.max(0.35, halfH * 0.34), topCol);
    }
    // Delicate forked terminal claspers (cerci) at tip of abdomen
    const tailEndX = -2.2 - abLen;
    const tailEndY = isPerched ? -1.8 : (0.4 - pitch * 3.0);
    plotDisk(tailEndX - 1.0, tailEndY - 0.4, 0.55, 0.40, c.outline);
    plotDisk(tailEndX - 1.2, tailEndY + 0.5, 0.55, 0.40, c.outline);

    // 4. SCULPTED DEEP-CHESTED SYNTHORAX (with sunlit upper shoulder & diagonal metallic side stripes!)
    const thRx = pal.slender ? 2.4 : 3.2;
    const thRy = pal.slender ? 1.8 : 2.5;
    plotDisk(0.3, 0.2, thRx, thRy, c.thoraxDark);
    plotDisk(0.5, -0.2, thRx * 0.88, thRy * 0.84, c.thoraxMid);
    plotDisk(0.8, -0.9, thRx * 0.65, thRy * 0.44, c.thoraxHi);
    // Authentic oblique side stripe across the dragonfly's synthorax
    if (sc >= 0.85) {
        plotDisk(-0.4, 0.3, 0.55, 1.35, c.thoraxHi);
        plotDisk(1.2, 0.1, 0.50, 1.20, c.thoraxDark);
    }

    // 5. LARGE WRAP-AROUND COMPOUND EYE & SCULPTED HEAD (front right!)
    const headX = pal.slender ? 3.4 : 4.2;
    const headY = -0.7;
    const eyeR = pal.slender ? 1.55 : 1.95;
    plotDisk(headX, headY, eyeR, eyeR * 1.06, c.eyeDark);
    plotDisk(headX - 0.15, headY - 0.2, eyeR * 0.84, eyeR * 0.88, c.eyeMid);
    plotDisk(headX + 0.25, headY - 0.65, eyeR * 0.45, eyeR * 0.42, c.eyeHi); // crisp sunlit compound eye catchlight!
    // Lower face / labrum
    plotDisk(headX + 0.9, headY + 1.1, 0.72, 0.65, c.thoraxDark);

    // 6. NEAR-SIDE FOREGROUND TRANSLUCENT GOSSAMER WINGS (in front of body — vivid counter-phase sweep!)
    if (isPerched) {
        const restLift = (phaseIdx & 1) ? -0.10 : 0.02;
        dflyPaintSideWing(data, w, h, wRootHx, wRootHy + 0.2 * sc, 15.0 * sc, 2.9 * sc, -2.72 + restLift, false, false, c, flipX);
        dflyPaintSideWing(data, w, h, wRootFx, wRootFy + 0.1 * sc, 16.4 * sc, 2.6 * sc, -2.56 + restLift, false, true, c, flipX);
    } else {
        // Side-view counter-phase sweep: forewing & hindwing alternate between high swept-back upstroke
        // and crisp forward-angled downstroke (showing realistic 3/4 translucent wing planes!)
        const nearForeAng = -2.02 + foreWave * 0.62 + pitch;
        const nearHindAng = -2.38 + hindWave * 0.58 + pitch;
        const foreChord = (2.15 + 0.85 * Math.cos(phAng * 0.5)) * sc;
        const hindChord = (2.45 + 0.85 * Math.sin(phAng * 0.5)) * sc;
        dflyPaintSideWing(data, w, h, wRootHx, wRootHy + 0.2 * sc, 15.2 * sc, hindChord, nearHindAng, false, hindWave > 0.25, c, flipX);
        dflyPaintSideWing(data, w, h, wRootFx, wRootFy + 0.1 * sc, 16.8 * sc, foreChord, nearForeAng, false, foreWave > 0.25, c, flipX);
    }

    const canvasEl = document.createElement('canvas');
    canvasEl.width = w;
    canvasEl.height = h;
    const cctx = canvasEl.getContext('2d');
    const imgData = (cctx && typeof cctx.createImageData === 'function') ? cctx.createImageData(w, h) : null;
    if (imgData && imgData.data && imgData.data.buffer) {
        new Uint32Array(imgData.data.buffer).set(data);
        cctx.putImageData(imgData, 0, 0);
    }
    return canvasEl;
}

function getDflySideSprite(speciesKey, tierIdx, pitchIdx, phaseIdx, isPerched, flipX, light) {
    const key = isPerched
        ? `dfs_v4p|${speciesKey}|${tierIdx}|${phaseIdx & 1}|${flipX ? 1 : 0}|${light ? 1 : 0}`
        : `dfs_v4f|${speciesKey}|${tierIdx}|${pitchIdx}|${phaseIdx}|${flipX ? 1 : 0}|${light ? 1 : 0}`;
    const cached = dflyLruGet(key);
    if (cached) return cached;
    const sprite = dflyRenderSideViewSprite(speciesKey, tierIdx, pitchIdx, phaseIdx, isPerched, flipX, light);
    dflyLruSet(key, sprite);
    return sprite;
}

// ============================================================================
// BÖLÜM BAŞI: YAN PROFİL 3B DERİNLİKLİ YUSUFÇUK KİNEMATİĞİ
// ============================================================================

let dflySpawnSlot = 0;

export class PixelDragonfly {
    constructor() {
        // Reset slot counter cleanly whenever habitat reinitializes
        if (creatures.length === 0) dflySpawnSlot = 0;
        const slot = dflySpawnSlot++;
        this.depthTier = DFLY_SLOT_TIERS[slot % DFLY_SLOT_TIERS.length];
        this.depthCfg = DFLY_DEPTH_TIERS[this.depthTier];
        this.speciesKey = DFLY_SPECIES_KEYS[slot % DFLY_SPECIES_KEYS.length];
        this.pal = DFLY_SPECIES[this.speciesKey];
        this.rgb = this.pal.rgb;

        this.homeXFrac = DFLY_HOME_LANES[slot % DFLY_HOME_LANES.length];
        const wl = getWetlandWaterlineY(ph);
        this.x = Math.max(26, Math.min(pw - 26, this.homeXFrac * pw + (Math.random() - 0.5) * 34));
        // Altitude band matches depth plane: far dragonflies hover nearer the misty horizon, near ones span full foreground!
        const minY = Math.max(34, Math.round(ph * (this.depthTier === 0 ? 0.30 : 0.18)));
        const maxY = Math.min(ph - 28, Math.round(this.depthTier === 0 ? (wl + 10) : (this.depthTier === 1 ? (wl + 42) : (ph - 26))));
        this.y = minY + Math.random() * Math.max(28, maxY - minY);

        this.dir = Math.random() < 0.5 ? -1 : 1;
        this.vx = this.dir * 0.55 * this.depthCfg.speedMult;
        this.vy = 0;
        this.pitch = 0;
        this.phase = Math.random() * Math.PI * 2;
        this.eatCooldown = 0;

        this.perchedReed = null;
        this.perched = false;
        this.hoverTimer = 18 + Math.floor(Math.random() * 44);
        this.targetX = this.x + this.dir * 54;
        this.targetY = this.y;
        this.glints = [];
    }

    pickNextDestination() {
        const wl = getWetlandWaterlineY(ph);
        const homeX = this.homeXFrac * pw;
        let bestPerch = null;
        let seen = 0;
        const wantDepth = this.depthCfg.label;
        for (let idx = 0; idx < flora.length; idx++) {
            const item = flora[idx];
            if ((item.type === 'reed' || item.type === 'plume_reed' || item.type === 'papyrus' || item.type === 'iris') && item.h > 15) {
                if (Math.abs(item.x - homeX) > pw * 0.34) continue;
                // Match perch depth tier so small far dragonflies land on small far reeds and big near ones on big near reeds!
                if (item.depth && item.depth !== wantDepth && !(wantDepth === 'near' && item.depth === 'mid')) continue;
                seen++;
                if (Math.random() * seen < 1) bestPerch = item;
            }
        }

        if (bestPerch && Math.random() < 0.34) {
            this.perchedReed = bestPerch;
            this.perched = false;
            this.targetX = bestPerch.tipX !== undefined ? bestPerch.tipX : bestPerch.x;
            this.targetY = (bestPerch.tipY !== undefined ? bestPerch.tipY : ((bestPerch.baseY || wl) - bestPerch.h)) - 2;
            this.hoverTimer = 90 + Math.floor(Math.random() * 110);
        } else {
            this.perchedReed = null;
            this.perched = false;
            const span = this.depthTier === 0 ? 0.24 : 0.26;
            const minX = Math.max(24, homeX - pw * span);
            const maxX = Math.min(pw - 24, homeX + pw * span);
            this.targetX = minX + Math.random() * Math.max(24, maxX - minX);
            const minY = Math.max(32, Math.round(ph * (this.depthTier === 0 ? 0.28 : 0.17)));
            const maxY = Math.min(ph - 26, Math.round(this.depthTier === 0 ? (wl + 14) : (this.depthTier === 1 ? (wl + 48) : (ph - 24))));
            this.targetY = minY + Math.random() * Math.max(26, maxY - minY);
            this.hoverTimer = 32 + Math.floor(Math.random() * 58);
        }
    }

    update(t) {
        if (this.eatCooldown > 0) this.eatCooldown = Math.max(0, this.eatCooldown - frameScale);

        for (let i = this.glints.length - 1; i >= 0; i--) {
            const g = this.glints[i];
            g.x += g.vx * frameScale;
            g.y += g.vy * frameScale;
            g.life -= frameScale;
            if (g.life <= 0) this.glints.splice(i, 1);
        }

        const midge = findAvailableStimulus(this, 'midge', Math.max(440, pw * 0.88));
        if (midge) {
            if (this.perchedReed) this.perchedReed.dflyWeight = 0;
            this.perched = false;
            this.perchedReed = null;
            this.targetX = midge.x;
            this.targetY = midge.y;
            const distM = Math.hypot(this.targetX - this.x, this.targetY - this.y);
            if (distM < 10) {
                midge.life = 0;
                this.eatCooldown = 64;
                this.hoverTimer = 26;
                this.vx *= 0.16;
                this.vy *= 0.16;
                for (let k = 0; k < 5; k++) {
                    const a = (k / 5) * Math.PI * 2 + Math.random() * 0.5;
                    this.glints.push({
                        x: midge.x,
                        y: midge.y,
                        vx: Math.cos(a) * 0.34,
                        vy: Math.sin(a) * 0.28 - 0.08,
                        life: 18,
                    });
                }
                return;
            }
        }

        if (this.perched && this.perchedReed) {
            this.phase += 0.04 * frameScale;
            this.perchedReed.dflyWeight = 1;
            const rx = this.perchedReed.tipX !== undefined ? this.perchedReed.tipX : this.perchedReed.x;
            const ry = this.perchedReed.tipY !== undefined
                ? this.perchedReed.tipY
                : ((this.perchedReed.baseY || ph) - (this.perchedReed.h || 34));
            this.x = rx;
            this.y = ry - Math.round(2 * this.depthCfg.scale);
            this.vx = 0;
            this.vy = 0;
            this.pitch = 0;
            this.hoverTimer -= frameScale;
            if (this.hoverTimer <= 0) {
                this.perchedReed.dflyWeight = 0;
                this.perched = false;
                this.perchedReed = null;
                this.vy = -0.38;
                this.pickNextDestination();
            }
            return;
        }

        if (this.perchedReed) {
            this.targetX = this.perchedReed.tipX !== undefined ? this.perchedReed.tipX : this.perchedReed.x;
            this.targetY = (this.perchedReed.tipY !== undefined
                ? this.perchedReed.tipY
                : ((this.perchedReed.baseY || ph) - (this.perchedReed.h || 34))) - Math.round(2 * this.depthCfg.scale);
        }

        this.phase += (midge ? 0.66 : 0.52) * frameScale;

        // Soft same-depth peer spacing so dragonflies stay balanced across the panorama
        if (!midge && !this.perchedReed && frameChance(0.18)) {
            for (let i = 0; i < creatures.length; i++) {
                const other = creatures[i];
                if (!other || other === this || typeof other.x !== 'number') continue;
                const ox = this.x - other.x;
                const oy = this.y - other.y;
                const od = Math.hypot(ox, oy);
                if (od > 1 && od < 36) {
                    this.targetX = Math.max(24, Math.min(pw - 24, this.x + (ox / od) * 34));
                    this.targetY = Math.max(34, Math.min(ph - 30, this.y + (oy / od) * 20));
                    break;
                }
            }
        }

        const dx = this.targetX - this.x;
        const dy = this.targetY - this.y;
        const dist = Math.hypot(dx, dy);

        if (dist > 6) {
            const baseMax = midge ? 1.48 : (this.pal.slender ? 0.72 : 0.96);
            const maxSpd = baseMax * this.depthCfg.speedMult;
            const spd = Math.min(maxSpd, Math.max(0.22, dist * 0.055));
            const desiredVx = (dx / dist) * spd;
            const desiredVy = (dy / dist) * spd;
            this.vx += (desiredVx - this.vx) * frameSmoothing(0.15);
            this.vy += (desiredVy - this.vy) * frameSmoothing(0.15);

            if (Math.abs(this.vx) > 0.06) {
                this.dir = this.vx >= 0 ? 1 : -1;
            }
            // Subtle natural side-view pitch tilt matching climb/dive slope!
            const targetPitch = Math.max(-0.28, Math.min(0.28, (this.vy / Math.max(0.25, Math.abs(this.vx) + 0.35)) * 0.34));
            this.pitch += (targetPitch - this.pitch) * frameSmoothing(0.18);

            this.x = Math.max(16, Math.min(pw - 16, this.x + this.vx * frameScale));
            this.y = Math.max(24, Math.min(ph - 20, this.y + this.vy * frameScale));
        } else {
            if (this.perchedReed) {
                this.perched = true;
                this.perchedReed.dflyWeight = 1;
                this.dir = (this.x < pw * 0.5) ? 1 : -1;
            } else {
                // Iconic dead-level precision dragonfly hover!
                this.vx *= Math.pow(0.75, frameScale);
                this.vy *= Math.pow(0.75, frameScale);
                this.pitch += (0 - this.pitch) * frameSmoothing(0.20);
                this.y += Math.sin(t * 0.008 + this.phase) * 0.075 * frameScale;
                this.hoverTimer -= frameScale;
                if (this.hoverTimer <= 0) {
                    this.pickNextDestination();
                }
            }
        }
    }

    draw() {
        const bx = Math.round(this.x);
        const by = Math.round(this.y);
        const cfg = this.depthCfg;
        const waterlineY = getWetlandWaterlineY(ph);

        // Soft depth-scaled mirrored shimmer reflection on the calm lagoon surface!
        if (!this.perched && by > waterlineY - 46 && by < ph - 12) {
            const heightAbove = Math.max(2, by - (waterlineY - 46));
            const reflY = Math.min(ph - 4, Math.round(waterlineY + heightAbove * 0.70 + 10));
            const proximity = 1 - Math.min(1, Math.abs(by - reflY) / 96);
            const rAlpha = ((0.10 + proximity * 0.16) * (0.7 + this.depthTier * 0.16)).toFixed(2);
            const rip = Math.round(Math.sin(this.phase * 0.25) * 1.4);
            const rw = Math.round(16 * cfg.scale);
            const bw = Math.round(9 * cfg.scale);
            pRect(bx - Math.floor(rw * 0.5) + rip, reflY, rw, 1, `rgba(212, 242, 250, ${rAlpha})`);
            pRect(bx - Math.floor(bw * 0.5) - rip, reflY + 1, bw, 1, `rgba(${this.rgb[0]}, ${this.rgb[1]}, ${this.rgb[2]}, ${(Number(rAlpha) * 1.15).toFixed(2)})`);
        }

        // Quantize subtle side-view pitch into 5 crisp levels (-0.28..+0.28)
        const pitchIdx = Math.max(0, Math.min(4, Math.round(((this.pitch + 0.28) / 0.56) * 4)));
        const phaseIdx = this.perched
            ? ((Math.sin(this.phase * 1.2) > 0.35) ? 1 : 0)
            : (Math.floor(this.phase * 1.5) % DFLY_PHASE_STEPS + DFLY_PHASE_STEPS) % DFLY_PHASE_STEPS;

        const sprite = getDflySideSprite(this.speciesKey, this.depthTier, pitchIdx, phaseIdx, this.perched, this.dir < 0, isLightMode);
        const anchorX = this.dir < 0 ? Math.round(cfg.w * 0.44) : Math.round(cfg.w * 0.56);
        const anchorY = Math.round(cfg.h * (this.perched ? 0.62 : 0.58));
        if (ctx && typeof ctx.drawImage === 'function') {
            ctx.drawImage(sprite, bx - anchorX, by - anchorY);
        } else {
            pRect(bx - 4, by - 1, 8, 2, this.pal.bodyMid);
        }

        for (let i = 0; i < this.glints.length; i++) {
            const g = this.glints[i];
            const ga = Math.max(0.12, (g.life / 18) * 0.90).toFixed(2);
            pRect(g.x, g.y, 1, 1, `rgba(254, 249, 195, ${ga})`);
        }
    }
}

// ============================================================================
// BÖLÜM SONU: YUSUFÇUK SINIFI VE DAVRANIŞLARI
// ============================================================================
