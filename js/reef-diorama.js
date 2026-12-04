import { pw, ph, pRect, ctx } from './07-habitat-state.js';
import { isLightMode } from './01-core-ui.js';
import { getGroundY } from './habitat-geometry.js';

/* REEF DIORAMA — Painterly Coral Lagoon Amphitheater & Post-Apocalyptic Sunken Atlantis Engine.
   - 3 Separate 100% OPAQUE Pre-Baked Uint32Array Planes cached via LRU:
     * Plane 1A (`farCity`): Ultra-distant solid opaque atmospheric Atlantis skyline with ashlar masonry,
       sunken rose windows, catenary ruin chains, Colossal Eroded Poseidon Statue & abyssal trench mist!
     * Plane 1B (`midCity`): Mid-distant solid opaque post-apocalyptic drowned metropolis — crumbling
       Art-Deco/Atlantean towers with open vaulted arches, broken stone aqueducts & Grand Shattered-Dome
       Pantheon Basilica with curved dome-hugging ivy, spiral column vines & ONLY 7 rare glowing blossoms!
     * Plane 2 (`reefFront`): Painterly Sculpted Coral Lagoon Amphitheater — stratified coral-limestone
       cliffs with deep shadow overhangs, coralline algae bands, shadow-grounded multi-tier Acropora table
       corals, luminous sunlit-dappled coral sand basin & subtle dark foreground canyon framing!
   - 3 Small Distant Deep-Sea Anglerfish ("fener balığı") swimming BETWEEN the Atlantis city planes:
     * Pure circular `destination-in` masked stone illumination (MATHEMATICALLY ZERO rectangular light boxes!),
       organically illuminating ONLY nearby carved masonry, columns, dome ribs & vines!
   - Cinematic Volumetric God-Rays, Calm Snell's-Window Water Surface Canopy & Drifting Marine Snow.
   - Naturalistic, Wild, Non-Childish Pre-Baked Foreground Wildlife (`reef_octopus`, `reef_clam`, `reef_anemone`, `reef_turtle`).
   - All module-private symbols strictly use cr / CR_ prefixes for Wallpaper Engine single-IIFE safety. */

// ============================================================================
// BÖLÜM BAŞI: HIZLI BAYER4, HASH GÜRÜLTÜ & UINT32 YÜZEY ARAÇLARI
// ============================================================================

const CR_BAYER4 = new Float32Array([
    0 / 16, 8 / 16, 2 / 16, 10 / 16,
    12 / 16, 4 / 16, 14 / 16, 6 / 16,
    3 / 16, 11 / 16, 1 / 16, 9 / 16,
    15 / 16, 7 / 16, 13 / 16, 5 / 16,
]);

function crBayer(x, y) {
    return CR_BAYER4[((y & 3) << 2) | (x & 3)];
}

function crHash2(ix, iy) {
    let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

const CR_NOISE_SZ = 64;
const CR_NOISE_MASK = CR_NOISE_SZ - 1;
const CR_NOISE_LUT = new Float32Array(CR_NOISE_SZ * CR_NOISE_SZ);
for (let y = 0; y < CR_NOISE_SZ; y++) {
    for (let x = 0; x < CR_NOISE_SZ; x++) {
        CR_NOISE_LUT[y * CR_NOISE_SZ + x] = crHash2(x + 211, y + 547);
    }
}

function crFastNoise(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const x0 = ix & CR_NOISE_MASK;
    const y0 = iy & CR_NOISE_MASK;
    const x1 = (ix + 1) & CR_NOISE_MASK;
    const y1 = (iy + 1) & CR_NOISE_MASK;
    const r0 = y0 * CR_NOISE_SZ;
    const r1 = y1 * CR_NOISE_SZ;
    const a = CR_NOISE_LUT[r0 + x0];
    const b = CR_NOISE_LUT[r0 + x1];
    const c = CR_NOISE_LUT[r1 + x0];
    const d = CR_NOISE_LUT[r1 + x1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function crFastFbm(x, y) {
    return crFastNoise(x, y) * 0.62 + crFastNoise(x * 2.07 + 7.1, y * 2.03 + 3.9) * 0.38;
}

function crHexToU32(hex) {
    const n = parseInt(hex.slice(1), 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return (255 << 24) | (b << 16) | (g << 8) | r;
}

function crRgbaToU32(r, g, b, a = 1) {
    const ai = Math.max(0, Math.min(255, Math.round(a * 255)));
    return (ai << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255);
}

function crRampToU32(arr) {
    return arr.map(crHexToU32);
}

function crBlendU32(dst, sr, sg, sb, sa) {
    if (sa <= 0.002) return dst;
    if (sa >= 0.996) return (255 << 24) | ((sb & 255) << 16) | ((sg & 255) << 8) | (sr & 255);
    const da = (dst >>> 24) & 255;
    if (da === 0) return crRgbaToU32(sr, sg, sb, sa);
    const dr = dst & 255;
    const dg = (dst >>> 8) & 255;
    const db = (dst >>> 16) & 255;
    const inv = 1 - sa;
    const outA = sa + (da / 255) * inv;
    const r = Math.round((sr * sa + dr * (da / 255) * inv) / Math.max(0.001, outA));
    const g = Math.round((sg * sa + dg * (da / 255) * inv) / Math.max(0.001, outA));
    const b = Math.round((sb * sa + db * (da / 255) * inv) / Math.max(0.001, outA));
    return (Math.min(255, Math.round(outA * 255)) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255);
}

function crCreateSurface(w, h) {
    const data = new Uint32Array(w * h);
    const setPx = (x, y, u32) => {
        const ix = Math.round(x);
        const iy = Math.round(y);
        if (ix >= 0 && ix < w && iy >= 0 && iy < h) data[iy * w + ix] = u32;
    };
    const clearPx = (x, y) => {
        const ix = Math.round(x);
        const iy = Math.round(y);
        if (ix >= 0 && ix < w && iy >= 0 && iy < h) data[iy * w + ix] = 0;
    };
    const blendPx = (x, y, sr, sg, sb, sa) => {
        const ix = Math.round(x);
        const iy = Math.round(y);
        if (ix >= 0 && ix < w && iy >= 0 && iy < h) {
            const idx = iy * w + ix;
            data[idx] = crBlendU32(data[idx], sr, sg, sb, sa);
        }
    };
    const blendCol = (x, y, u32, alpha) => {
        blendPx(x, y, u32 & 255, (u32 >>> 8) & 255, (u32 >>> 16) & 255, alpha);
    };
    const fillRect = (x, y, rw, rh, u32) => {
        const x0 = Math.max(0, Math.round(x));
        const y0 = Math.max(0, Math.round(y));
        const x1 = Math.min(w, Math.round(x) + Math.round(rw));
        const y1 = Math.min(h, Math.round(y) + Math.round(rh));
        for (let py = y0; py < y1; py++) {
            const row = py * w;
            for (let px = x0; px < x1; px++) data[row + px] = u32;
        }
    };
    const toCanvas = () => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const cctx = c.getContext('2d');
        const imgData = (cctx && typeof cctx.createImageData === 'function')
            ? cctx.createImageData(w, h)
            : null;
        if (imgData && imgData.data && imgData.data.buffer) {
            new Uint32Array(imgData.data.buffer).set(data);
            cctx.putImageData(imgData, 0, 0);
        }
        return c;
    };
    return { w, h, data, setPx, clearPx, blendPx, blendCol, fillRect, toCanvas };
}

function crFlipSurfaceH(surf) {
    const out = crCreateSurface(surf.w, surf.h);
    const w = surf.w;
    for (let y = 0; y < surf.h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) out.data[row + (w - 1 - x)] = surf.data[row + x];
    }
    return out;
}

function crPaintDisk(surf, cx, cy, rx, ry, colU32, alpha = 1.0) {
    const x0 = Math.max(0, Math.floor(cx - rx - 1));
    const x1 = Math.min(surf.w - 1, Math.ceil(cx + rx + 1));
    const y0 = Math.max(0, Math.floor(cy - ry - 1));
    const y1 = Math.min(surf.h - 1, Math.ceil(cy + ry + 1));
    const invRx2 = 1 / Math.max(0.25, rx * rx);
    const invRy2 = 1 / Math.max(0.25, ry * ry);
    const sr = colU32 & 255;
    const sg = (colU32 >>> 8) & 255;
    const sb = (colU32 >>> 16) & 255;
    for (let y = y0; y <= y1; y++) {
        const dy = y - cy;
        const dy2 = dy * dy * invRy2;
        const row = y * surf.w;
        for (let x = x0; x <= x1; x++) {
            const dx = x - cx;
            if (dx * dx * invRx2 + dy2 <= 1.0) {
                surf.data[row + x] = alpha >= 0.99
                    ? colU32
                    : crBlendU32(surf.data[row + x], sr, sg, sb, alpha);
            }
        }
    }
}

/** Smooth circular radial pixel halo blended onto a Uint32Array surface (ZERO sharp oval or box edges!) */
function crPaintSoftPixelHalo(surf, cx, cy, rx, ry, colU32, peakAlpha) {
    const x0 = Math.max(0, Math.floor(cx - rx));
    const x1 = Math.min(surf.w - 1, Math.ceil(cx + rx));
    const y0 = Math.max(0, Math.floor(cy - ry));
    const y1 = Math.min(surf.h - 1, Math.ceil(cy + ry));
    const sr = colU32 & 255;
    const sg = (colU32 >>> 8) & 255;
    const sb = (colU32 >>> 16) & 255;
    for (let y = y0; y <= y1; y++) {
        const dy = (y - cy) / Math.max(1, ry);
        const dy2 = dy * dy;
        const row = y * surf.w;
        for (let x = x0; x <= x1; x++) {
            const dx = (x - cx) / Math.max(1, rx);
            const d2 = dx * dx + dy2;
            if (d2 >= 1.0) continue;
            const falloff = Math.pow(1.0 - Math.sqrt(d2), 2.25);
            const a = peakAlpha * falloff;
            if (a > 0.008) {
                surf.data[row + x] = crBlendU32(surf.data[row + x], sr, sg, sb, a);
            }
        }
    }
}

function crLruGet(map, key) {
    if (!map.has(key)) return undefined;
    const val = map.get(key);
    map.delete(key);
    map.set(key, val);
    return val;
}

function crLruSet(map, key, val, maxEntries) {
    if (map.has(key)) map.delete(key);
    map.set(key, val);
    while (map.size > maxEntries) {
        const oldest = map.keys().next().value;
        map.delete(oldest);
    }
}

function crEaseOutQuad(t) {
    const c = Math.max(0, Math.min(1, t));
    return 1 - (1 - c) * (1 - c);
}

function crEaseInOutQuad(t) {
    const c = Math.max(0, Math.min(1, t));
    return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

// ============================================================================
// BÖLÜM BAŞI: GENİŞ MERCAN LAGÜNÜ ZEMİN GEOMETRİSİ & SANATSAL PALETLER
// ============================================================================

/**
 * Hero Coral Lagoon seafloor & flanking reef terrace contour!
 * Strictly preserves central floor (`nx 0.26..0.74`) so reef_octopus test coordinates match 1:1,
 * while lifting both outer coral reef cliffs (`nx < 0.26` & `nx > 0.74`) to frame the lagoon dramatically!
 */
export function getReefFloorY(x, width = pw, height = ph) {
    const nx = x / Math.max(1, width);
    const maxFlankLift = Math.min(78, Math.round(height * 0.215));
    const sideMound = nx < 0.26
        ? Math.pow((0.26 - nx) / 0.26, 1.32) * maxFlankLift
        : (nx > 0.74 ? Math.pow((nx - 0.74) / 0.26, 1.32) * maxFlankLift : 0);
    return Math.round(getGroundY(x, 'reef', width, height) - sideMound);
}

export function getReefLandmarks(width = pw, height = ph) {
    const octX = Math.max(Math.round(width * 0.30), 146);
    const octFloorY = getReefFloorY(octX, width, height) - 2;

    const anemX = Math.min(Math.round(width * 0.625), Math.min(Math.round(width * 0.66), width - 142));
    const anemY = getReefFloorY(anemX, width, height) - 2;

    const clamX = Math.round(width * 0.742);
    const clamY = getReefFloorY(clamX, width, height) - 1;

    // 7 rare, precious glowing abyssal flowers anchored EXACTLY inside dark post-apocalyptic vine clusters!
    const sc = Math.max(0.85, Math.min(1.18, height / 360));
    const statueScale = Math.max(0.85, height / 360) * 1.18;
    const statueBaseY = height - 20;
    const tridentBarX = Math.round(width * 0.252) + Math.round(21 * statueScale);
    const tridentBarY = statueBaseY - Math.round(118 * statueScale) + 6;
    const basilicaBaseY = height - 16;
    const drumTopY = Math.round(basilicaBaseY - 76 * sc);
    const drumBotY = Math.round(basilicaBaseY - 46 * sc);

    // Exact dome-breach vine anchor following the spherical dome contour (`u ≈ 0.36, theta ≈ 0.68`)
    const domeBlossomX = Math.round(width * 0.50 + 21 * sc);
    const domeBlossomY = drumTopY - Math.round(16 * sc);

    const rareBlossoms = [
        { x: Math.round(width * 0.128), y: Math.round(height * 0.56), tint: 'cyan', phase: 0.4 },
        { x: tridentBarX, y: tridentBarY, tint: 'aqua', phase: 1.7 },
        { x: Math.round(width * 0.376), y: Math.round(height * 0.58), tint: 'cyan', phase: 2.8 },
        { x: domeBlossomX, y: domeBlossomY, tint: 'gold', phase: 0.9 },
        { x: Math.round(width * 0.500 - 27 * sc), y: drumBotY + Math.round(16 * sc), tint: 'aqua', phase: 3.6 },
        { x: Math.round(width * 0.630), y: Math.round(height * 0.57), tint: 'orchid', phase: 4.5 },
        { x: Math.round(width * 0.848), y: Math.round(height * 0.53), tint: 'gold', phase: 5.3 },
    ];

    return {
        octX,
        octFloorY,
        anemX,
        anemY,
        clamX,
        clamY,
        rareBlossoms,
    };
}

/** Gentle continuous deep-ocean surge current */
export function getReefCurrent(x, y, time) {
    const depth = y / Math.max(1, ph);
    const surge = Math.sin(time * 0.00105 - x * 0.012 + depth * 1.4) * 0.85
        + Math.cos(time * 0.00185 + x * 0.022) * 0.35;
    return surge * (1.15 - depth * 0.35);
}

const CR_SKY_STOPS = Object.freeze({
    // Painterly Pelagic Turquoise-Abyssal Day (bright oceanic clarity near surface fading into haunting deep-sea indigo!)
    day: ['#2c94a8', '#176b85', '#0e4c69', '#09314d', '#051c33'],
    // Cinematic Midnight Abyssal Sanctuary (rich deep pelagic indigo-slate, luminous moonlight depth!)
    night: ['#040e24', '#061836', '#041129', '#030b1c', '#02050f'],
});

export function getReefSkyStops(light = isLightMode) {
    return light ? CR_SKY_STOPS.day : CR_SKY_STOPS.night;
}

const CR_PALETTES = Object.freeze({
    day: {
        // Plane 1A (100% OPAQUE): Ultra-distant atmospheric Atlantis stone (compressed low-contrast pelagic hues!)
        cityFar: ['#0d415c', '#124e6b', '#185e7c', '#247391'],
        cityFarVine: ['#0a3d49', '#0f4e56', '#176165'],
        // Plane 1B (100% OPAQUE): Mid-distant crumbling drowned Atlantis stone (sculpted ashlar depth!)
        cityMid: ['#07263b', '#0d364f', '#144963', '#205f79', '#347d96'],
        cityVoid: ['#03111f', '#061d30'],
        // Post-apocalyptic dark natural underwater ivy & velvet sea-moss (90% non-glowing botanical reclamation!)
        ruinVine: ['#052129', '#0a363b', '#13504d', '#216e60', '#388e74'],
        // Rare sparse glowing abyssal blossoms tucked inside dark vines
        bioCyan: ['#0e5e70', '#1ba3b5', '#67e8f9', '#ecfeff'],
        bioAqua: ['#0d594c', '#18997e', '#5eead4', '#ecfdf5'],
        bioGold: ['#6e4814', '#b88224', '#facc15', '#fef9c3'],
        bioOrchid: ['#4f165c', '#8f2ea3', '#e879f9', '#fdf4ff'],
        // Painterly Stratified Foreground Reef Limestone (warm sunlit limestone crests -> deep cool crevice shadows!)
        rock: ['#0a1a2b', '#142d45', '#21445e', '#356078', '#528194', '#7ca8b5', '#a5cbd1'],
        // Natural encrusting reef coralline plum-rose crust (replaces noisy neon pixel confetti!)
        coralline: ['#38223d', '#5c3354', '#85496d', '#ad6c89'],
        sand: ['#547987', '#86a3a9', '#bcc5b0', '#e0dac5', '#f5efe0'],
        moss: ['#0b3b3d', '#135e57', '#228c75', '#49bd96', '#82e0b6'],
        // 4 Sculpted Acropora Table & Pillar Coral Palettes
        tableCoralA: ['#541939', '#8c2856', '#c74876', '#f07da0', '#ffc2d1'],
        tableCoralB: ['#0f454a', '#1b7370', '#33ab99', '#6de0c2', '#bdfae5'],
        tableCoralC: ['#5c2b17', '#964924', '#d17634', '#f2aa52', '#ffe399'],
        tableCoralD: ['#36144f', '#612485', '#9544b8', '#ca7ae6', '#f2ccff'],
        rayRgb: '196, 245, 252',
    },
    night: {
        cityFar: ['#041026', '#071936', '#0c244a', '#153666'],
        cityFarVine: ['#041322', '#072030', '#0c2d3d'],
        cityMid: ['#030918', '#07142d', '#0d2246', '#183868', '#2a568f'],
        cityVoid: ['#01040b', '#030816'],
        ruinVine: ['#020c14', '#051a24', '#0a2b34', '#134449', '#216361'],
        bioCyan: ['#0a3f57', '#1687a6', '#4be3f7', '#d8f9ff'],
        bioAqua: ['#083b3b', '#127a6d', '#3ed9ad', '#ccfbf1'],
        bioGold: ['#4f3010', '#96651c', '#f5c754', '#fef08a'],
        bioOrchid: ['#380d4a', '#70208c', '#d066eb', '#f5d0fe'],
        rock: ['#050a18', '#0b152b', '#132445', '#1f3761', '#315280', '#4c739e', '#739bc2'],
        coralline: ['#1e102e', '#361a4a', '#572969', '#7d448f'],
        sand: ['#102138', '#1f3959', '#335578', '#4d7596', '#729bb8'],
        moss: ['#052129', '#0a3d45', '#136666', '#24998c', '#52dbbf'],
        tableCoralA: ['#2b0b26', '#541447', '#8a246c', '#c74896', '#ff99d1'],
        tableCoralB: ['#062433', '#0d4559', '#197387', '#33b3c4', '#85f5ff'],
        tableCoralC: ['#331514', '#5e271e', '#944429', '#d1733d', '#ffba73'],
        tableCoralD: ['#1c0936', '#3a1566', '#672ca3', '#a05be0', '#e2b5ff'],
        rayRgb: '86, 184, 228',
    },
});

function crCompileU32(p) {
    return {
        cityFar: crRampToU32(p.cityFar),
        cityFarVine: crRampToU32(p.cityFarVine),
        cityMid: crRampToU32(p.cityMid),
        cityVoid: crRampToU32(p.cityVoid),
        ruinVine: crRampToU32(p.ruinVine),
        bioCyan: crRampToU32(p.bioCyan),
        bioAqua: crRampToU32(p.bioAqua),
        bioGold: crRampToU32(p.bioGold),
        bioOrchid: crRampToU32(p.bioOrchid),
        rock: crRampToU32(p.rock),
        coralline: crRampToU32(p.coralline),
        sand: crRampToU32(p.sand),
        moss: crRampToU32(p.moss),
        tableCoralA: crRampToU32(p.tableCoralA),
        tableCoralB: crRampToU32(p.tableCoralB),
        tableCoralC: crRampToU32(p.tableCoralC),
        tableCoralD: crRampToU32(p.tableCoralD),
    };
}

const CR_PAL_U32 = {
    day: crCompileU32(CR_PALETTES.day),
    night: crCompileU32(CR_PALETTES.night),
};

export function getReefPalette(light = isLightMode) {
    return light ? CR_PALETTES.day : CR_PALETTES.night;
}

// ============================================================================
// BÖLÜM BAŞI: ORGANİK POST-APOKALİPTİK SARMAŞIKLAR & ANTİK ATLANTİS MİMARİSİ
// ============================================================================

const crStaticBundleLRU = new Map();

/**
 * Paints ONE organic, shaded leaf/moss cushion cluster using fBm edge erosion + top-left pelagic light!
 * Replaces rigid rectangular moss slabs with painterly Studio-Ghibli / Kingdom-Two-Crowns clustered foliage!
 */
function crPaintOrganicLeafClump(surf, cx, cy, rx, ry, vineRamp, seed) {
    const maxV = vineRamp.length - 1;
    const x0 = Math.max(0, Math.floor(cx - rx - 2));
    const x1 = Math.min(surf.w - 1, Math.ceil(cx + rx + 2));
    const y0 = Math.max(0, Math.floor(cy - ry - 2));
    const y1 = Math.min(surf.h - 1, Math.ceil(cy + ry + 2));
    for (let y = y0; y <= y1; y++) {
        const dy = (y - cy) / Math.max(1, ry);
        for (let x = x0; x <= x1; x++) {
            const dx = (x - cx) / Math.max(1, rx);
            const n = crFastFbm(x * 0.34 + seed, y * 0.34 + seed * 0.6);
            const dist = Math.sqrt(dx * dx + dy * dy) + (n - 0.5) * 0.52;
            if (dist > 1.0) continue;
            const lit = 0.52 - dx * 0.28 - dy * 0.42 + (n - 0.5) * 0.34;
            const ci = Math.max(0, Math.min(maxV, Math.floor((lit + (crBayer(x, y) - 0.5) * 0.14) * (maxV + 0.6))));
            surf.setPx(x, y, vineRamp[ci]);
        }
    }
}

/**
 * Paints ONE delicate, current-swept, asymmetrical tapering underwater sea-vine tendril!
 * Curves gently with the ocean current instead of stiff parallel vertical comb lines!
 */
function crPaintFlowingVineTendril(surf, x0, y0, len, driftX, vineRamp, seed) {
    const maxV = vineRamp.length - 1;
    for (let s = 0; s < len; s++) {
        const p = s / Math.max(1, len);
        const curve = driftX * Math.pow(p, 1.45) + Math.sin(s * 0.34 + seed) * (1.2 + p * 0.9);
        const wx = Math.round(x0 + curve);
        const wy = Math.round(y0 + s);
        const col = p > 0.72
            ? vineRamp[Math.min(maxV, 2)]
            : (s % 3 === 0 ? vineRamp[Math.min(maxV, 3)] : vineRamp[1]);
        surf.setPx(wx, wy, col);
        // Delicate asymmetric alternating kelp leaflets along upper/mid tendril (never thick blocky strips!)
        if (p < 0.78 && (s % 3 === 1)) {
            const side = ((Math.floor(s / 3) + seed) & 1) === 0 ? 1 : -1;
            surf.setPx(wx + side, wy, p < 0.30 ? vineRamp[Math.min(maxV, 3)] : vineRamp[Math.min(maxV, 2)]);
            if (p < 0.38 && s % 6 === 1) {
                surf.setPx(wx + side, wy + 1, vineRamp[0]);
            }
        }
    }
}

/**
 * Natural clustered post-apocalyptic moss & trailing vines hugging a weathered ruin ledge or arch corner!
 * Zero flat horizontal bar — staggered organic foliage cushions + ONLY 2..4 asymmetric curving tendrils!
 */
function crPaintOrganicRuinOvergrowth(surf, cx, cy, spanW, vineRamp, seed, dropScale = 1.0) {
    const clumpCount = Math.max(2, Math.min(5, Math.round(spanW / 4.2)));
    for (let i = 0; i < clumpCount; i++) {
        const u = clumpCount === 1 ? 0 : ((i / (clumpCount - 1)) * 2 - 1);
        const rx = 2.6 + crHash2(seed + i * 7, cy) * 2.4;
        const ry = 1.8 + crHash2(seed + i * 13, cx) * 1.9;
        const lx = cx + u * (spanW * 0.72) + (crHash2(i, seed) - 0.5) * 2.5;
        const ly = cy + Math.abs(u) * 2.2 + (crHash2(seed, i * 11) - 0.5) * 2.2;
        crPaintOrganicLeafClump(surf, lx, ly, rx, ry, vineRamp, seed + i * 19);
    }
    const tendrilCount = Math.max(2, Math.min(4, Math.round(spanW / 4.5)));
    for (let t = 0; t < tendrilCount; t++) {
        const u = tendrilCount === 1 ? 0 : ((t / (tendrilCount - 1)) * 2 - 1);
        const tx = Math.round(cx + u * (spanW * 0.65));
        const ty = Math.round(cy + 1 + Math.abs(u) * 2.0);
        const tLen = Math.max(6, Math.round((8 + crHash2(seed + t * 23, tx) * 15) * dropScale));
        const drift = (t % 2 === 0 ? 1 : -1) * (1.5 + crHash2(tx, seed) * 2.5) + 1.2; // gentle pelagic right-drift
        crPaintFlowingVineTendril(surf, tx, ty, tLen, drift, vineRamp, seed + t * 31);
    }
}

/** Paints organic twisting dark sea-ivy climbing UP vertical fluted columns & tower walls! */
function crPaintCreepingIvyWeb(surf, x0, yBot, heightSpan, lean, vineRamp, seed) {
    const maxV = vineRamp.length - 1;
    for (let s = 0; s < heightSpan; s++) {
        const p = s / Math.max(1, heightSpan);
        const cx = Math.round(x0 + lean * s + Math.sin(s * 0.28 + seed) * 2.4);
        const cy = yBot - s;
        surf.setPx(cx, cy, p > 0.65 ? vineRamp[Math.min(maxV, 2)] : vineRamp[1]);
        if (s % 3 === 0) {
            const side = ((s / 3 + seed) | 0) % 2 === 0 ? 1 : -1;
            surf.setPx(cx + side, cy, vineRamp[Math.min(maxV, 3)]);
            if (s % 6 === 0 && p > 0.15 && p < 0.85) {
                crPaintOrganicLeafClump(surf, cx + side * 1.5, cy, 2.2, 1.7, vineRamp, seed + s);
            }
        }
    }
}

/**
 * RARE, PRECIOUS GLOWING ABYSSAL FLOWER (tucked sparingly inside dark post-apocalyptic foliage!)
 */
function crPaintRareBioBlossom(surf, cx, cy, bioRamp, light) {
    crPaintSoftPixelHalo(surf, cx, cy, 10, 10, bioRamp[1], light ? 0.24 : 0.42);
    crPaintSoftPixelHalo(surf, cx, cy, 5, 5, bioRamp[2], light ? 0.36 : 0.56);
    surf.setPx(cx, cy - 2, bioRamp[2]);
    surf.setPx(cx, cy + 2, bioRamp[2]);
    surf.setPx(cx - 2, cy, bioRamp[2]);
    surf.setPx(cx + 2, cy, bioRamp[2]);
    surf.setPx(cx - 1, cy - 1, bioRamp[2]);
    surf.setPx(cx + 1, cy - 1, bioRamp[2]);
    surf.setPx(cx - 1, cy + 1, bioRamp[1]);
    surf.setPx(cx + 1, cy + 1, bioRamp[1]);
    surf.setPx(cx, cy, bioRamp[3]);
}

/** Paints a delicate sagging underwater catenary chain/cable silhouette draped between sunken Atlantis towers! */
function crPaintSunkenChain(surf, x0, y0, x1, y1, sag, colU32) {
    const steps = Math.max(12, Math.round(Math.hypot(x1 - x0, y1 - y0)));
    for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const px = Math.round(x0 + (x1 - x0) * t);
        const py = Math.round(y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * sag);
        // Alternating link thickness for ancient sunken mooring-chain feel!
        surf.setPx(px, py, colU32);
        if (i % 4 === 0) surf.setPx(px, py + 1, colU32);
    }
}

/**
 * Paints a 100% SOLID OPAQUE ancient Atlantis / BioShock Art-Deco tower with weathered ashlar masonry,
 * vaulted Gothic lancet arches, subtle rose-window cutouts, eroded crowns & organic clustered vines!
 */
function crPaintAtlantisTower(surf, cfg, ramp, voidRamp, vineRamp, openArches, addOvergrowth) {
    const {
        cx, baseY, w, h,
        tiers = 3,
        crown = 'spire', // 'spire' | 'broken' | 'dome' | 'obelisk'
        roseWin = false,
        seed = 13,
    } = cfg;
    const maxR = ramp.length - 1;
    const topY = Math.max(12, baseY - h);
    const roseY = topY + Math.round(h * 0.30);

    for (let y = topY; y <= baseY; y++) {
        const p = (y - topY) / Math.max(1, h);

        let tierRatio = 1.0;
        if (crown === 'obelisk') {
            tierRatio = p < 0.14 ? (0.08 + (p / 0.14) * 0.54) : (0.62 + p * 0.38);
        } else if (crown === 'dome') {
            if (p < 0.22) {
                const dp = p / 0.22;
                tierRatio = 0.16 + Math.sin(dp * Math.PI * 0.5) * 0.58;
            } else if (p < 0.48) {
                tierRatio = 0.74;
            } else {
                tierRatio = 1.0;
            }
        } else {
            const stepIdx = Math.min(tiers - 1, Math.floor(p * tiers));
            tierRatio = 0.40 + (stepIdx / Math.max(1, tiers - 1)) * 0.60;
            if (crown === 'spire' && p < 0.20) {
                // Stepped Art-Deco needle finial rather than a plain cone
                tierRatio = p < 0.08 ? 0.07 : (p < 0.14 ? 0.22 : 0.38);
            }
        }

        const halfW = Math.max(1, Math.round((w * 0.5) * tierRatio));
        const x0 = Math.max(0, cx - halfW);
        const x1 = Math.min(surf.w - 1, cx + halfW);
        const isBrokenCut = crown === 'broken' && p < 0.20;

        for (let x = x0; x <= x1; x++) {
            const u = (x - cx) / Math.max(1, halfW);
            if (isBrokenCut) {
                const jag = Math.sin(u * 4.8 + seed) * 0.075 + Math.cos(u * 9.6 + seed * 2) * 0.045 + (u > 0.12 ? 0.06 : -0.02);
                if (p < 0.09 + jag) continue;
            }

            // Optional Gothic Rose-Window circular cutout on grand citadel faces!
            if (roseWin && halfW >= 10) {
                const rdx = x - cx;
                const rdy = y - roseY;
                const rd2 = rdx * rdx + rdy * rdy;
                if (rd2 <= 25 && rd2 >= 5 && (Math.abs(rdx) > 1 && Math.abs(rdy) > 1)) {
                    if (openArches) {
                        surf.clearPx(x, y);
                        continue;
                    }
                    surf.setPx(x, y, voidRamp[0]);
                    continue;
                }
            }

            const isLeftEdge = x <= x0 + 1;
            const isRightEdge = x >= x1 - 1;
            const isRib = Math.abs(x - cx) % 6 === 0;
            const isCornice = (y - topY) % 24 === 0;
            // Subtle staggered ashlar stone-block courses & weathered water streaks!
            const courseRow = Math.floor((y - topY) / 5);
            const isBlockMortar = ((y - topY) % 5 === 0) || (((x + (courseRow & 1) * 4) % 9) === 0);
            const erode = crFastNoise(x * 0.22 + seed, y * 0.22);
            const crackLine = Math.abs(crFastFbm(x * 0.11 + seed * 1.3, y * 0.09) - 0.5) < 0.015 && p > 0.14;

            // Vaulted ancient lancet arch cutouts (2–3 per tier — ZERO modern skyscraper grids!)
            let isArchCutout = false;
            let isArchShadowRim = false;
            if (halfW >= 8 && p > 0.36 && p < 0.88) {
                const bandMod = (y - topY) % 44;
                if (bandMod >= 10 && bandMod <= 33) {
                    const archH = bandMod - 10;
                    const archCount = halfW >= 18 ? 3 : (halfW >= 11 ? 2 : 1);
                    const spacing = Math.max(7, Math.floor((halfW * 1.55) / archCount));
                    for (let ai = 0; ai < archCount; ai++) {
                        const acx = cx + Math.round((ai - (archCount - 1) * 0.5) * spacing);
                        const adx = Math.abs(x - acx);
                        const maxAw = archH < 5 ? Math.max(1, Math.round(Math.sqrt(archH / 5) * 3.0)) : 3;
                        if (adx <= maxAw) {
                            if (openArches && adx < maxAw && archH > 1) {
                                isArchCutout = true;
                            } else {
                                isArchShadowRim = true;
                            }
                            break;
                        }
                    }
                }
            }

            if (isArchCutout) {
                surf.clearPx(x, y);
                continue;
            }

            let col;
            if (isArchShadowRim || crackLine) {
                col = voidRamp[0];
            } else if (isLeftEdge) {
                col = ramp[maxR];
            } else if (isRightEdge) {
                col = ramp[0];
            } else if (isCornice) {
                col = u < 0.25 ? ramp[Math.min(maxR, 3)] : ramp[0];
            } else if (isRib) {
                col = u < 0 ? ramp[Math.min(maxR, 2)] : ramp[1];
            } else {
                const mortarDip = isBlockMortar ? -0.10 : 0.0;
                const lit = 0.46 - u * 0.28 - p * 0.10 + (erode - 0.5) * 0.22 + mortarDip;
                const ci = Math.max(0, Math.min(maxR - 1, Math.floor((lit + (crBayer(x, y) - 0.5) * 0.14) * maxR)));
                col = ramp[ci];
            }
            surf.setPx(x, y, col);
        }
    }

    // Organic clustered post-apocalyptic ivy & creeping moss hugging real setbacks & broken ledges!
    if (addOvergrowth && vineRamp && h > 48) {
        const sideDir = (seed % 2 === 0) ? -1 : 1;
        crPaintOrganicRuinOvergrowth(surf, cx + sideDir * Math.round(w * 0.16), topY + Math.round(h * 0.36), Math.max(7, Math.round(w * 0.32)), vineRamp, seed, 1.0);
        crPaintOrganicRuinOvergrowth(surf, cx - sideDir * Math.round(w * 0.18), topY + Math.round(h * 0.60), Math.max(6, Math.round(w * 0.26)), vineRamp, seed + 17, 0.85);
        crPaintCreepingIvyWeb(surf, cx + sideDir * Math.round(w * 0.22), baseY - 12, Math.round(h * 0.44), -sideDir * 0.12, vineRamp, seed + 31);
        if (crown === 'broken') {
            crPaintOrganicRuinOvergrowth(surf, cx + sideDir * 3, topY + Math.round(h * 0.15), Math.max(6, Math.round(w * 0.24)), vineRamp, seed + 53, 0.72);
        }
    }
}

/** Paints a 100% SOLID OPAQUE multi-arch flooded Atlantean stone Aqueduct with organic moss pockets! */
function crPaintSunkenAqueduct(surf, xStart, xEnd, deckY, baseY, archSpan, ramp, vineRamp, addOvergrowth) {
    const x0 = Math.max(0, Math.min(xStart, xEnd));
    const x1 = Math.min(surf.w - 1, Math.max(xStart, xEnd));
    const maxR = ramp.length - 1;
    const archR = Math.max(5, Math.floor(archSpan * 0.36));
    const breakCenter = Math.round((x0 + x1) * 0.50);

    for (let x = x0; x <= x1; x++) {
        const distBreak = Math.abs(x - breakCenter);
        if (distBreak < 10) continue;
        const crumbDrop = distBreak < 18 ? Math.round((18 - distBreak) * 0.55) : 0;

        const relX = (x - x0) % archSpan;
        const archDx = relX - archSpan * 0.5;
        const inArchX = Math.abs(archDx) < archR;
        const archCutY = inArchX
            ? (deckY + 6 + archR - Math.round(Math.sqrt(Math.max(0, archR * archR - archDx * archDx))))
            : baseY + 1;

        for (let y = deckY + crumbDrop; y <= baseY; y++) {
            if (inArchX && y >= archCutY) continue;
            const isTop = y <= deckY + crumbDrop + 1;
            const isArchRim = inArchX && y >= archCutY - 2;
            const isPierEdge = !inArchX && (relX <= 1 || relX >= archSpan - 2);
            const isCourse = (y - deckY) % 6 === 0;
            let col;
            if (isTop) col = ramp[maxR];
            else if (isArchRim) col = ramp[Math.min(maxR, 3)];
            else if (isPierEdge) col = relX <= 1 ? ramp[Math.min(maxR, 2)] : ramp[0];
            else col = (isCourse || (x + y) % 7 === 0) ? ramp[0] : ramp[1];
            surf.setPx(x, y, col);
        }

        // Organic mossy cushions & sparse drifting vines hugging select arch piers (never repetitive curtains!)
        if (addOvergrowth && vineRamp && relX === 2 && distBreak > 18 && (((x / archSpan) | 0) % 2 === 0)) {
            crPaintOrganicRuinOvergrowth(surf, x + 2, deckY + crumbDrop + 2, 7, vineRamp, x, 0.78);
        }
    }
}

/**
 * Paints organic, DOME-CONTOUR-HUGGING post-apocalyptic sea-ivy & creeping moss around the
 * shattered Pantheon Basilica dome breach & curved ribs (ZERO flat horizontal bar / comb teeth!).
 */
function crPaintDomeOvergrowth(surf, cx, drumTopY, domeRx, domeRy, vineRamp, sc) {
    // 1. Follow the EXACT diagonal jagged rim of the collapsed upper-right dome breach!
    const breachPts = [
        { u: 0.14, t: 0.76, rx: 3.4, ry: 2.6 },
        { u: 0.24, t: 0.64, rx: 4.2, ry: 3.0 },
        { u: 0.36, t: 0.50, rx: 4.8, ry: 3.2 },
        { u: 0.48, t: 0.36, rx: 4.4, ry: 3.0 },
        { u: 0.60, t: 0.22, rx: 3.8, ry: 2.6 },
        { u: 0.72, t: 0.10, rx: 3.6, ry: 2.4 },
    ];
    breachPts.forEach((bp, idx) => {
        const spanAtT = domeRx * Math.sqrt(Math.max(0, 1 - bp.t * bp.t));
        const px = cx + bp.u * spanAtT;
        const py = drumTopY - bp.t * domeRy;
        crPaintOrganicLeafClump(surf, px, py, bp.rx * sc, bp.ry * sc, vineRamp, 41 + idx * 17);
        // Only 3 varied, gently curving tendrils draping naturally out of the breached stone cavity!
        if (idx === 1 || idx === 2 || idx === 4) {
            const len = Math.round((10 + idx * 3.5) * sc);
            crPaintFlowingVineTendril(surf, px, py + 2, len, 2.2 + (idx % 2) * 1.4, vineRamp, 83 + idx * 19);
        }
    });

    // 2. Subtle organic mossy patina hugging the lower-left weathered dome rim (curved along dome base!)
    for (let i = 0; i < 4; i++) {
        const u = -0.84 + i * 0.17;
        const t = 0.08 + i * 0.05;
        const spanAtT = domeRx * Math.sqrt(Math.max(0, 1 - t * t));
        const px = cx + u * spanAtT;
        const py = drumTopY - t * domeRy;
        crPaintOrganicLeafClump(surf, px, py, (3.2 + (i % 2)) * sc, 2.2 * sc, vineRamp, 109 + i * 13);
        if (i === 1) {
            crPaintFlowingVineTendril(surf, px, py + 2, Math.round(13 * sc), -1.8, vineRamp, 131);
        }
    }
}

/**
 * Paints the 100% SOLID OPAQUE centerpiece GRAND SUNKEN ATLANTIS PANTHEON BASILICA:
 * spherical shaded coffered ribbed dome (OPEN shattered breach revealing curved ribs), carved classical
 * column capitals & plinth bases, tumbled broken column drums, and contour-hugging organic sea-ivy!
 */
function crPaintGrandAtlantisBasilica(surf, cx, baseY, width, height, uPal) {
    const R = uPal.cityMid;
    const V = uPal.cityVoid;
    const VN = uPal.ruinVine;
    const sc = Math.max(0.85, Math.min(1.18, height / 360));

    const domeRx = Math.round(48 * sc);
    const domeRy = Math.round(37 * sc);
    const drumTopY = Math.round(baseY - 76 * sc);
    const drumBotY = Math.round(baseY - 46 * sc);
    const colonnadeBotY = Math.round(baseY - 8 * sc);

    // 1. Monumental Terraced Foundation & Weathered Grand Steps
    for (let y = colonnadeBotY; y <= surf.h - 1; y++) {
        const dy = y - colonnadeBotY;
        const hw = Math.round((64 + dy * 0.72) * sc);
        for (let x = Math.max(0, cx - hw); x <= Math.min(surf.w - 1, cx + hw); x++) {
            const isStep = dy % 4 === 0;
            const col = isStep ? R[3] : (crFastNoise(x * 0.25, y * 0.25) > 0.55 ? R[1] : R[0]);
            surf.setPx(x, y, col);
        }
    }

    // 2. Monumental Shattered Ribbed Rotunda Dome (3D spherical chiaroscuro + coffered stone rings + OPEN breach!)
    for (let dy = -domeRy; dy <= 0; dy++) {
        const t = -dy / Math.max(1, domeRy);
        const span = Math.round(domeRx * Math.sqrt(Math.max(0, 1 - t * t)));
        const y = drumTopY + dy;
        for (let dx = -span; dx <= span; dx++) {
            const x = cx + dx;
            const u = dx / Math.max(1, span);
            const jag = Math.sin(u * 14 + t * 9) * 0.045;
            const isBreach = u > 0.12 && t > 0.14 && (u + t * 0.72 + jag) > 0.70;
            const ribWave = Math.abs(Math.sin(u * Math.PI * 4.0));
            const isRib = ribWave < 0.13;
            const isRing = Math.abs(Math.sin(t * Math.PI * 5.0)) < 0.08;
            if (isBreach) {
                if (isRib && t < 0.88) {
                    surf.setPx(x, y, u > 0.45 ? R[2] : R[3]);
                } else {
                    surf.clearPx(x, y);
                }
                continue;
            }
            const isLeftRim = dx <= -span + 2;
            const sphereLit = 0.54 - u * 0.42 + t * 0.24 + (crFastNoise(x * 0.3, y * 0.3) - 0.5) * 0.16;
            let col;
            if (isLeftRim) col = R[4];
            else if (isRib) col = u < 0.1 ? R[3] : R[2];
            else if (isRing) col = R[0];
            else {
                const ci = Math.max(0, Math.min(3, Math.floor((sphereLit + (crBayer(x, y) - 0.5) * 0.12) * 3.6)));
                col = R[ci];
            }
            surf.setPx(x, y, col);
        }
    }
    // Fractured stepped oculus lantern pinnacle on dome crown
    const oculusY = drumTopY - domeRy;
    for (let s = 0; s < Math.round(18 * sc); s++) {
        const hw = s < 5 ? 3 : (s < 11 ? 2 : 1);
        for (let dx = -hw; dx <= hw; dx++) {
            surf.setPx(cx + dx, oculusY - s, dx < 0 ? R[4] : R[1]);
        }
    }

    // 3. Upper Arched Clerestory Drum Ring with carved dentil cornice
    for (let y = drumTopY; y < drumBotY; y++) {
        const hw = Math.round(50 * sc);
        const row = y - drumTopY;
        const isCornice = row <= 2 || row >= (drumBotY - drumTopY - 3);
        const isDentil = row === 3 && ((y + 1) > 0);
        for (let dx = -hw; dx <= hw; dx++) {
            const x = cx + dx;
            const u = dx / Math.max(1, hw);
            const winMod = ((dx + hw) % 10);
            const isArch = !isCornice && row > 5 && row < (drumBotY - drumTopY - 5) && winMod >= 3 && winMod <= 7;
            let col;
            if (isArch) {
                col = V[0];
            } else if (isCornice) {
                col = row <= 1 ? R[4] : R[0];
            } else if (isDentil && (Math.abs(dx) % 3 === 0)) {
                col = R[3];
            } else {
                col = dx <= -hw + 2 ? R[4] : (u < 0 ? R[2] : (dx >= hw - 2 ? R[0] : R[1]));
            }
            surf.setPx(x, y, col);
        }
    }

    // 4. Grand Colonnaded Lower Portico (open flooded outer bays + 9 classical fluted columns with carved capitals & plinths!)
    const portHW = Math.round(58 * sc);
    for (let y = drumBotY; y < colonnadeBotY; y++) {
        for (let dx = -Math.round(portHW * 0.56); dx <= Math.round(portHW * 0.56); dx++) {
            surf.setPx(cx + dx, y, V[0]);
        }
    }
    for (let c = -4; c <= 4; c++) {
        const colX = cx + Math.round(c * 13 * sc);
        const broken = c === 2 || c === -3;
        const cTop = broken ? (drumBotY + Math.round(15 * sc)) : drumBotY;
        for (let y = cTop; y < colonnadeBotY; y++) {
            const isCap = !broken && y <= drumBotY + 2;
            const isBase = y >= colonnadeBotY - 2;
            const hw = (isCap || isBase) ? 3 : 2;
            for (let dx = -hw; dx <= hw; dx++) {
                const col = dx === -hw ? R[4] : (dx === hw ? R[0] : (dx === 0 ? R[3] : R[1]));
                surf.setPx(colX + dx, y, col);
            }
        }
    }

    // 5. CONTOUR-HUGGING ORGANIC OVERGROWTH (ZERO flat horizontal bar / comb-teeth on the dome!)
    crPaintDomeOvergrowth(surf, cx, drumTopY, domeRx, domeRy, VN, sc);
    // Creeping ivy spiraling naturally UP the outer fractured sanctuary columns from their plinth bases!
    crPaintCreepingIvyWeb(surf, cx - Math.round(39 * sc), colonnadeBotY - 1, Math.round(35 * sc), 0.12, VN, 71);
    crPaintCreepingIvyWeb(surf, cx + Math.round(26 * sc), colonnadeBotY - 1, Math.round(26 * sc), -0.09, VN, 79);
    crPaintOrganicRuinOvergrowth(surf, cx + Math.round(38 * sc), drumBotY + 1, Math.round(8 * sc), VN, 67, 0.85);
}

/**
 * Paints a 100% SOLID OPAQUE Colossal Eroded Atlantean Poseidon Guardian Statue silhouette
 * rising out of the misty canyon — broad robed shoulders, crested helm, towering ornate 3-pronged Trident!
 */
function crPaintColossalStatueSilhouette(surf, cx, baseY, heightScale, ramp, vineRamp) {
    const h = Math.round(118 * heightScale);
    const topY = baseY - h;

    // 1. Stepped Monolithic Pedestal
    for (let y = baseY - Math.round(h * 0.24); y <= baseY; y++) {
        const step = y < baseY - Math.round(h * 0.20) ? 16 : 19;
        const hw = Math.round(step * heightScale);
        for (let dx = -hw; dx <= hw; dx++) {
            const col = dx <= -hw + 2 ? ramp[3] : (dx >= hw - 2 ? ramp[0] : ramp[1]);
            surf.setPx(cx + dx, y, col);
        }
    }

    // 2. Heroic Draped Classical Torso, Broad Mantle Shoulders & Flowing Robe Folds
    const torsoTop = topY + Math.round(h * 0.24);
    const torsoBot = baseY - Math.round(h * 0.23);
    for (let y = torsoTop; y < torsoBot; y++) {
        const p = (y - torsoTop) / Math.max(1, torsoBot - torsoTop);
        const shoulderBulge = Math.exp(-Math.pow((p - 0.10) * 4.5, 2)) * 5.2;
        const hw = Math.round((10.5 + shoulderBulge + p * 4.5) * heightScale);
        for (let dx = -hw; dx <= hw; dx++) {
            const fold = Math.sin(dx * 0.65 + p * 4.5) > 0.25 ? ramp[2] : ramp[1];
            const col = dx <= -hw + 2 ? ramp[3] : (dx >= hw - 2 ? ramp[0] : fold);
            surf.setPx(cx + dx, y, col);
        }
    }

    // 3. Weathered Classical Crowned/Crested Head Silhouette
    const headY = topY + Math.round(h * 0.16);
    crPaintDisk(surf, cx, headY, 6.2 * heightScale, 7.8 * heightScale, ramp[1], 1.0);
    crPaintDisk(surf, cx - 2.2 * heightScale, headY - 0.5, 2.8 * heightScale, 5.5 * heightScale, ramp[3], 1.0);
    for (let s = -2; s <= 2; s++) {
        const spH = Math.round((5 - Math.abs(s)) * heightScale);
        for (let k = 0; k < spH; k++) {
            surf.setPx(cx + Math.round(s * 2.4 * heightScale), headY - Math.round(7 * heightScale) - k, s <= 0 ? ramp[3] : ramp[2]);
        }
    }

    // 4. Outstretched Raised Right Arm gripping a Towering Three-Pronged Atlantean Trident!
    const trX = cx + Math.round(21 * heightScale);
    for (let s = 0; s <= Math.round(18 * heightScale); s++) {
        const t = s / Math.max(1, 18 * heightScale);
        const ax = cx + Math.round((9 + t * 12) * heightScale);
        const ay = torsoTop + Math.round((6 - t * 10) * heightScale);
        for (let th = -2; th <= 2; th++) {
            surf.setPx(ax, ay + th, th <= -1 ? ramp[3] : ramp[1]);
        }
    }
    const trTopY = topY - Math.round(14 * heightScale);
    for (let y = trTopY; y <= baseY - Math.round(h * 0.14); y++) {
        surf.setPx(trX, y, ramp[3]);
        surf.setPx(trX + 1, y, ramp[1]);
    }
    const barY = trTopY + Math.round(14 * heightScale);
    const prongSpan = Math.round(7.5 * heightScale);
    for (let dx = -prongSpan; dx <= prongSpan; dx++) {
        surf.setPx(trX + dx, barY, ramp[3]);
        surf.setPx(trX + dx, barY + 1, ramp[1]);
    }
    for (let p = 0; p < Math.round(15 * heightScale); p++) {
        const curve = p < 4 ? Math.round((4 - p) * 0.35) : 0;
        surf.setPx(trX, barY - p - Math.round(3 * heightScale), ramp[3]);
        surf.setPx(trX - prongSpan + curve, barY - p, ramp[3]);
        surf.setPx(trX - prongSpan + curve + 1, barY - p, ramp[1]);
        if (p < Math.round(10 * heightScale)) {
            surf.setPx(trX + prongSpan - curve, barY - p, ramp[2]);
        }
    }

    // Organic sea-vine clusters draped across the Trident crossbar & statue shoulder
    crPaintOrganicRuinOvergrowth(surf, trX, barY + 3, 6, vineRamp, 88, 0.85);
    crPaintOrganicRuinOvergrowth(surf, cx - Math.round(9 * heightScale), torsoTop + Math.round(8 * heightScale), 6, vineRamp, 93, 0.78);
}

/**
 * PLANE 1A (100% SOLID OPAQUE): Ultra-Distant Atmospheric Atlantis Skyline & Poseidon Statue!
 */
function crBuildFarAtlantisLayer(width, height, uPal, light) {
    const surf = crCreateSurface(width, height);
    const F = uPal.cityFar;
    const V = uPal.cityVoid;
    const FV = uPal.cityFarVine;

    const farTowers = [
        { cx: Math.round(width * 0.042), w: Math.round(width * 0.088), h: Math.round(height * 0.68), tiers: 4, crown: 'spire', seed: 11 },
        { cx: Math.round(width * 0.140), w: Math.round(width * 0.072), h: Math.round(height * 0.74), tiers: 4, crown: 'broken', roseWin: true, seed: 19 },
        { cx: Math.round(width * 0.365), w: Math.round(width * 0.072), h: Math.round(height * 0.66), tiers: 4, crown: 'spire', seed: 37 },
        { cx: Math.round(width * 0.635), w: Math.round(width * 0.074), h: Math.round(height * 0.65), tiers: 4, crown: 'broken', roseWin: true, seed: 47 },
        { cx: Math.round(width * 0.755), w: Math.round(width * 0.094), h: Math.round(height * 0.72), tiers: 4, crown: 'spire', seed: 59 },
        { cx: Math.round(width * 0.870), w: Math.round(width * 0.082), h: Math.round(height * 0.66), tiers: 3, crown: 'dome', seed: 67 },
        { cx: Math.round(width * 0.956), w: Math.round(width * 0.076), h: Math.round(height * 0.59), tiers: 3, crown: 'obelisk', seed: 73 },
    ];
    farTowers.forEach((ft) => {
        crPaintAtlantisTower(surf, { ...ft, baseY: height - 10 }, F, V, FV, false, true);
    });

    // Atmospheric sunken mooring-chain silhouettes sagging delicately between distant spires (pure BioShock storytelling!)
    crPaintSunkenChain(surf, Math.round(width * 0.155), Math.round(height * 0.36), Math.round(width * 0.352), Math.round(height * 0.42), 14, F[2]);
    crPaintSunkenChain(surf, Math.round(width * 0.648), Math.round(height * 0.40), Math.round(width * 0.742), Math.round(height * 0.36), 11, F[2]);

    // Distant high broken sky-bridges connecting the far megatowers
    crPaintSunkenAqueduct(surf, Math.round(width * 0.05), Math.round(width * 0.22), Math.round(height * 0.48), height - 12, 22, F, FV, true);
    crPaintSunkenAqueduct(surf, Math.round(width * 0.65), Math.round(width * 0.94), Math.round(height * 0.45), height - 12, 24, F, FV, true);

    // Colossal Eroded Atlantean Poseidon Statue framed in the misty left-center canyon!
    crPaintColossalStatueSilhouette(
        surf,
        Math.round(width * 0.252),
        height - 20,
        Math.max(0.85, height / 360) * 1.18,
        F,
        FV,
    );

    // Opaque-preserving pelagic depth haze & deep abyssal trench mist at base (keeps alpha = 255 solid!)
    const hazeR = light ? 17 : 5;
    const hazeG = light ? 80 : 18;
    const hazeB = light ? 108 : 40;
    const trenchR = light ? 9 : 2;
    const trenchG = light ? 46 : 9;
    const trenchB = light ? 72 : 24;
    for (let y = 10; y < height; y++) {
        const p = y / Math.max(1, height);
        const topHaze = (light ? 0.30 : 0.22) * (1 - p * 0.55);
        const trenchMist = p > 0.64 ? ((p - 0.64) / 0.36) * (light ? 0.42 : 0.48) : 0;
        const row = y * width;
        for (let x = 0; x < width; x++) {
            const dst = surf.data[row + x];
            if (((dst >>> 24) & 255) === 0) continue;
            let dr = dst & 255;
            let dg = (dst >>> 8) & 255;
            let db = (dst >>> 16) & 255;
            dr = Math.round(dr * (1 - topHaze) + hazeR * topHaze);
            dg = Math.round(dg * (1 - topHaze) + hazeG * topHaze);
            db = Math.round(db * (1 - topHaze) + hazeB * topHaze);
            if (trenchMist > 0.01) {
                dr = Math.round(dr * (1 - trenchMist) + trenchR * trenchMist);
                dg = Math.round(dg * (1 - trenchMist) + trenchG * trenchMist);
                db = Math.round(db * (1 - trenchMist) + trenchB * trenchMist);
            }
            surf.data[row + x] = (255 << 24) | (db << 16) | (dg << 8) | dr;
        }
    }

    // Rare glowing flower seated inside the Poseidon Trident crossbar vines!
    const lm = getReefLandmarks(width, height);
    const trBlossom = lm.rareBlossoms[1];
    crPaintRareBioBlossom(surf, trBlossom.x, trBlossom.y, uPal.bioAqua, light);

    return surf.toCanvas();
}

/**
 * PLANE 1B (100% SOLID OPAQUE): Mid-Distant Post-Apocalyptic Drowned Metropolis!
 */
function crBuildMidAtlantisLayer(width, height, uPal, light) {
    const surf = crCreateSurface(width, height);
    const M = uPal.cityMid;
    const V = uPal.cityVoid;
    const VN = uPal.ruinVine;

    const midTowers = [
        { cx: Math.round(width * 0.105), w: Math.round(width * 0.082), h: Math.round(height * 0.54), tiers: 3, crown: 'broken', roseWin: true, seed: 101 },
        { cx: Math.round(width * 0.205), w: Math.round(width * 0.056), h: Math.round(height * 0.37), tiers: 2, crown: 'broken', seed: 113 },
        { cx: Math.round(width * 0.375), w: Math.round(width * 0.058), h: Math.round(height * 0.49), tiers: 3, crown: 'obelisk', seed: 127 },
        { cx: Math.round(width * 0.628), w: Math.round(width * 0.060), h: Math.round(height * 0.51), tiers: 3, crown: 'broken', roseWin: true, seed: 139 },
        { cx: Math.round(width * 0.745), w: Math.round(width * 0.084), h: Math.round(height * 0.52), tiers: 3, crown: 'dome', seed: 149 },
        { cx: Math.round(width * 0.872), w: Math.round(width * 0.086), h: Math.round(height * 0.57), tiers: 4, crown: 'spire', seed: 163 },
    ];
    midTowers.forEach((mt) => {
        crPaintAtlantisTower(surf, { ...mt, baseY: height - 8 }, M, V, VN, true, true);
    });

    // Multi-arch ruined aqueducts linking the mid-distant city towers toward the central Grand Basilica
    crPaintSunkenAqueduct(surf, Math.round(width * 0.11), Math.round(width * 0.37), Math.round(height * 0.64), height - 10, 19, M, VN, true);
    crPaintSunkenAqueduct(surf, Math.round(width * 0.63), Math.round(width * 0.87), Math.round(height * 0.60), height - 10, 19, M, VN, true);

    // GRAND CENTERPIECE: Sunken Shattered-Dome Atlantean Pantheon Basilica with contour-hugging organic sea-ivy!
    crPaintGrandAtlantisBasilica(surf, Math.round(width * 0.50), height - 16, width, height, uPal);

    // Opaque-preserving pelagic depth haze & deep abyssal trench mist around the sunken city foundations!
    const hazeR = light ? 14 : 4;
    const hazeG = light ? 66 : 15;
    const hazeB = light ? 92 : 34;
    const trenchR = light ? 8 : 2;
    const trenchG = light ? 40 : 8;
    const trenchB = light ? 64 : 21;
    for (let y = 14; y < height; y++) {
        const p = y / Math.max(1, height);
        const hMix = (light ? 0.18 : 0.12) * (1 - p * 0.45);
        const trenchMist = p > 0.72 ? ((p - 0.72) / 0.28) * (light ? 0.36 : 0.42) : 0;
        const row = y * width;
        for (let x = 0; x < width; x++) {
            const dst = surf.data[row + x];
            if (((dst >>> 24) & 255) === 0) continue;
            let dr = dst & 255;
            let dg = (dst >>> 8) & 255;
            let db = (dst >>> 16) & 255;
            dr = Math.round(dr * (1 - hMix) + hazeR * hMix);
            dg = Math.round(dg * (1 - hMix) + hazeG * hMix);
            db = Math.round(db * (1 - hMix) + hazeB * hMix);
            if (trenchMist > 0.01) {
                dr = Math.round(dr * (1 - trenchMist) + trenchR * trenchMist);
                dg = Math.round(dg * (1 - trenchMist) + trenchG * trenchMist);
                db = Math.round(db * (1 - trenchMist) + trenchB * trenchMist);
            }
            surf.data[row + x] = (255 << 24) | (db << 16) | (dg << 8) | dr;
        }
    }

    // ONLY 6 RARE PRECIOUS GLOWING FLOWERS tucked sparingly inside dark post-apocalyptic vines!
    const lm = getReefLandmarks(width, height);
    lm.rareBlossoms.forEach((bl, idx) => {
        if (idx === 1) return;
        const ramp = bl.tint === 'gold'
            ? uPal.bioGold
            : (bl.tint === 'orchid' ? uPal.bioOrchid : (bl.tint === 'aqua' ? uPal.bioAqua : uPal.bioCyan));
        crPaintRareBioBlossom(surf, bl.x, bl.y, ramp, light);
    });

    return surf.toCanvas();
}

// ============================================================================
// BÖLÜM BAŞI: SANATSAL & GERÇEKÇİ MERCAN LAGÜNÜ AMFİTİYATROSU (ÖN PLAN)
// ============================================================================

/**
 * Paints a painterly 3D stratified coral-limestone reef cliff / bommie:
 * - Sedimentary strata layers, deep shadow overhangs, velvet coralline algae & sea-moss ledges (ZERO noisy confetti!)
 * - Multi-tiered scalloped Acropora table corals with cast underside contact shadows!
 */
function crPaintCoralBommie(surf, cfg, uPal, light) {
    const { cx, rx, topY, seed, tableCorals = [], pillarCorals = [] } = cfg;
    const R = uPal.rock;
    const CA = uPal.coralline;
    const MS = uPal.moss;
    const maxR = R.length - 1;
    const h = Math.max(1, surf.h - topY);

    const startY = Math.max(0, topY - 7);
    for (let y = startY; y < surf.h; y++) {
        const prog = Math.max(0, (y - topY) / h);
        const terrace = Math.sin(prog * Math.PI * 3.6 + seed) * 0.095;
        const baseSpan = rx * (0.35 + Math.pow(prog, 0.56) * 0.80 + terrace);
        const roughL = (crFastFbm(seed * 1.7, y * 0.13) - 0.5) * 9;
        const roughR = (crFastFbm(seed * 2.9 + 11, y * 0.13) - 0.5) * 9;
        const x0 = Math.max(0, Math.round(cx - baseSpan + roughL));
        const x1 = Math.min(surf.w - 1, Math.round(cx + baseSpan + roughR));
        const row = y * surf.w;

        for (let x = x0; x <= x1; x++) {
            const u = (x - cx) / Math.max(1, baseSpan);
            const edgeSlope = u * u * 11;
            const ridgeJitter = Math.sin(x * 0.14 + seed) * 3.2 + (crFastFbm(x * 0.16 + seed, seed * 0.7) - 0.5) * 8.5;
            const localTopY = topY + edgeSlope + ridgeJitter;
            if (y < localTopY) continue;

            const depthFromCrest = y - localTopY;
            const fbm = crFastFbm(x * 0.13 + seed, y * 0.15 + seed * 0.7);
            const strata = Math.sin(y * 0.28 + fbm * 3.4 + u * 1.4);
            const grain = (crFastNoise(x * 0.52, y * 0.52) - 0.5) * 0.14;
            // Deep shadowy reef overhang crevices beneath protruding limestone ledges!
            const isOverhangShadow = strata < -0.76 && depthFromCrest > 8 && fbm < 0.54;
            const isLedgeTop = strata > 0.74 && depthFromCrest > 5 && fbm > 0.44;
            const lit = 0.54 - u * 0.34 - prog * 0.28 + strata * 0.14 + (fbm - 0.48) * 0.36 + grain;

            let col;
            if (isOverhangShadow || (fbm < 0.21 && depthFromCrest > 7)) {
                col = R[0]; // deep sculptural reef shadow crevice!
            } else if (depthFromCrest < 2.4) {
                col = fbm > 0.54 ? R[maxR] : (fbm > 0.34 ? R[maxR - 1] : MS[3]);
            } else if (isLedgeTop && fbm > 0.56 && prog < 0.72) {
                // Organic encrusting reef coralline algae (soft plum-rose crust) OR velvet sea-moss along sunlit ledges!
                col = (fbm > 0.70) ? CA[2] : (u < 0.15 ? MS[2] : CA[1]);
            } else if (depthFromCrest < 5.5 && fbm > 0.50) {
                col = fbm > 0.68 ? MS[2] : R[maxR - 1];
            } else {
                const idx = Math.max(0, Math.min(maxR - 1, Math.floor((lit + (crBayer(x, y) - 0.5) * 0.12) * (maxR + 0.2))));
                col = R[idx];
            }
            surf.data[row + x] = col;
        }
    }

    // Sculpted 3D Multi-Tiered Acropora Table Corals with REAL cast contact shadows underneath!
    const coralRamps = [uPal.tableCoralA, uPal.tableCoralB, uPal.tableCoralC, uPal.tableCoralD];
    tableCorals.forEach((tc) => {
        const ramp = coralRamps[tc.kind % coralRamps.length];
        const tx = Math.round(cx + tc.ox);
        const ty = Math.round(topY + tc.oy);
        // Deep cast contact shadow on the reef cliff directly beneath the coral canopy!
        crPaintDisk(surf, tx, ty + 4.5, tc.w * 0.92, 3.2, crRgbaToU32(2, 8, 18, 0.56));
        // Rooted calcareous pedicel base stalk
        surf.fillRect(tx - 3, ty + 1, 7, 5, ramp[0]);
        surf.fillRect(tx - 2, ty + 1, 5, 3, ramp[1]);

        // Helper to paint one scalloped organic table-coral tier
        const paintPlate = (px, py, plateW) => {
            for (let dy = -3; dy <= 2; dy++) {
                const span = Math.round(plateW * (dy <= 0 ? (1.0 - Math.abs(dy + 1) * 0.14) : (0.72 - dy * 0.22)));
                for (let dx = -span; dx <= span; dx++) {
                    const scallop = Math.sin(dx * 0.82 + px) * 0.5;
                    if (dy === -3 && scallop < 0.12) continue;
                    const isRim = Math.abs(dx) >= span - 1 || dy <= -2;
                    const col = isRim
                        ? (dy <= -2 ? ramp[4] : ramp[3])
                        : (dy >= 1 ? ramp[0] : (Math.abs(dx) % 2 === 0 ? ramp[2] : ramp[1]));
                    surf.setPx(px + dx, py + dy, col);
                }
            }
        };
        // Primary wide plate + offset stepped upper rosette shelf (organic layered silhouette — zero flat pancake!)
        paintPlate(tx, ty, tc.w);
        paintPlate(tx + (tc.ox >= 0 ? -3 : 3), ty - 3, Math.max(6, Math.round(tc.w * 0.58)));
    });

    // Sculpted Pillar Coral clusters studding the limestone steps!
    pillarCorals.forEach((pc) => {
        const ramp = coralRamps[pc.kind % coralRamps.length];
        const px = Math.round(cx + pc.ox);
        const py = Math.round(topY + pc.oy);
        crPaintDisk(surf, px, py + 1, 7.5, 2.2, crRgbaToU32(2, 8, 18, 0.48));
        for (let s = -1; s <= 1; s++) {
            const pH = Math.round(pc.h * (s === 0 ? 1.0 : 0.72));
            const ox = s * 4;
            for (let dy = 0; dy < pH; dy++) {
                const hw = dy === pH - 1 ? 1 : 2;
                for (let dx = -hw; dx <= hw; dx++) {
                    const isPolyp = ((dx + dy) & 1) === 0 && dy > pH * 0.45;
                    const col = dy >= pH - 2 ? ramp[4] : (dx === -hw ? ramp[3] : (dx === hw ? ramp[0] : (isPolyp ? ramp[3] : ramp[2])));
                    surf.setPx(px + ox + dx, py - dy, col);
                }
            }
        }
    });
    void light;
}

/** Paints scattered white-sand lagoon details (starfish, smooth coral cobbles, glowing mushroom corals!) */
function crPaintForegroundSandDetails(surf, width, height, uPal, light) {
    const CA = uPal.tableCoralA;
    const CC = uPal.tableCoralC;
    const CB = uPal.tableCoralB;
    const stars = [
        { nx: 0.435, ramp: CA },
        { nx: 0.548, ramp: CC },
    ];
    stars.forEach((st) => {
        const sx = Math.round(width * st.nx);
        const sy = getReefFloorY(sx, width, height) + 2;
        const arms = [[0, -3], [3, -1], [2, 2], [-2, 2], [-3, -1]];
        surf.setPx(sx, sy, st.ramp[4]);
        arms.forEach(([ax, ay]) => {
            surf.setPx(sx + Math.round(ax * 0.5), sy + Math.round(ay * 0.5), st.ramp[3]);
            surf.setPx(sx + ax, sy + ay, st.ramp[2]);
        });
    });

    // Smooth weathered coral cobbles tucked along the rock-to-sand seams for seamless grounding!
    [0.245, 0.345, 0.468, 0.592, 0.708].forEach((nx, i) => {
        const px = Math.round(width * nx);
        const py = getReefFloorY(px, width, height) + (i % 2);
        crPaintDisk(surf, px, py + 1.5, 4.5, 1.5, crRgbaToU32(3, 10, 22, 0.42));
        crPaintDisk(surf, px, py, 3.8, 2.0, uPal.rock[2]);
        crPaintDisk(surf, px - 0.8, py - 0.8, 2.4, 1.1, uPal.rock[4]);
    });

    // Cleanly spaced glowing mushroom coral accents along the foreground coral-sand transition!
    [0.378, 0.498, 0.678].forEach((nx, idx) => {
        const mx = Math.round(width * nx);
        const my = getReefFloorY(mx, width, height);
        const ramp = idx === 1 ? CB : (idx === 0 ? uPal.tableCoralD : CC);
        crPaintDisk(surf, mx, my + 1, 5.5, 1.8, crRgbaToU32(3, 10, 22, 0.44));
        crPaintDisk(surf, mx, my - 1, 5.0, 2.8, ramp[1]);
        crPaintDisk(surf, mx - 0.5, my - 2, 4.0, 1.8, ramp[3]);
        surf.setPx(mx - 1, my - 2, ramp[4]);
        surf.setPx(mx + 1, my - 2, light ? ramp[4] : uPal.bioCyan[3]);
    });
}

/**
 * PLANE 2 (100% SOLID OPAQUE HERO STAGE): Expanded Painterly Coral Lagoon Amphitheater!
 */
function crBuildReefForegroundLayer(width, height, uPal, light) {
    const surf = crCreateSurface(width, height);

    // 1. Wide Luminous White Coral-Sand Lagoon Basin Floor with soft natural sunlit caustic ripples!
    const sandLeft = Math.round(width * 0.14);
    const sandRight = Math.round(width * 0.86);
    for (let x = sandLeft; x <= sandRight; x++) {
        const nx = x / Math.max(1, width);
        const distC = Math.abs(nx - 0.50);
        const floorY = getReefFloorY(x, width, height);
        const backOffset = Math.round(18 - Math.pow(distC / 0.36, 1.35) * 8 + Math.sin(x * 0.045) * 1.8);
        const sandBackY = Math.max(Math.round(height * 0.82), floorY - Math.max(6, backOffset));

        // Organic low coral-limestone lagoon rim berm cleanly separating bright lagoon sand from the deep Atlantis abyss!
        const bermH = 5 + Math.round(crFastNoise(x * 0.14, 3.1) * 3);
        for (let by = sandBackY - bermH; by < sandBackY; by++) {
            const bp = (by - (sandBackY - bermH)) / bermH;
            const n = crFastNoise(x * 0.24, by * 0.24);
            const col = bp < 0.28 ? uPal.rock[4] : (n > 0.52 ? uPal.rock[2] : uPal.rock[1]);
            surf.setPx(x, by, col);
        }
        for (let y = sandBackY; y < height; y++) {
            const p = (y - sandBackY) / Math.max(1, height - sandBackY);
            const ripple = Math.sin(y * 0.65 + Math.cos(x * 0.036) * 2.2 + crFastNoise(x * 0.14, y * 0.18) * 1.4) * 0.15;
            // Subtle organic sunlit dapple pockets across the sandy lagoon floor (Day)
            const dapple = light ? Math.max(0, Math.sin(x * 0.06 + y * 0.08) * Math.cos(x * 0.04 - y * 0.10)) * 0.16 : 0;
            const grain = (crFastNoise(x * 0.60, y * 0.60) - 0.5) * 0.14;
            const bright = 0.26 + Math.pow(p, 0.68) * 0.62 + ripple + dapple + grain;
            const si = Math.max(0, Math.min(4, Math.floor((bright + (crBayer(x, y) - 0.5) * 0.14) * 4.6)));
            surf.setPx(x, y, uPal.sand[si]);
        }
    }

    // 2. GRAND STRATIFIED CORAL REEF CLIFFS & LAGOON OUTCROPS (~38% height on outer framing flanks!)
    const bommies = [
        {
            cx: Math.round(width * 0.045),
            rx: Math.round(width * 0.175),
            topY: height - Math.round(Math.min(136, height * 0.375)),
            seed: 59,
            tableCorals: [
                { ox: Math.round(width * 0.072), oy: 18, w: 18, kind: 0 },
                { ox: Math.round(width * 0.025), oy: 42, w: 15, kind: 1 },
                { ox: Math.round(width * 0.095), oy: 66, w: 16, kind: 2 },
                { ox: Math.round(width * 0.048), oy: 92, w: 14, kind: 3 },
            ],
            pillarCorals: [
                { ox: Math.round(width * 0.056), oy: 34, h: 14, kind: 3 },
                { ox: Math.round(width * 0.088), oy: 84, h: 12, kind: 1 },
            ],
        },
        {
            cx: Math.round(width * 0.178),
            rx: Math.round(width * 0.125),
            topY: height - Math.round(Math.min(86, height * 0.24)),
            seed: 67,
            tableCorals: [
                { ox: -Math.round(width * 0.018), oy: 14, w: 16, kind: 2 },
                { ox: Math.round(width * 0.044), oy: 34, w: 15, kind: 0 },
                { ox: Math.round(width * 0.012), oy: 56, w: 13, kind: 1 },
            ],
            pillarCorals: [
                { ox: Math.round(width * 0.024), oy: 26, h: 12, kind: 3 },
            ],
        },
        {
            cx: Math.round(width * 0.300),
            rx: Math.round(width * 0.068),
            topY: height - Math.round(Math.min(26, height * 0.072)),
            seed: 71,
            tableCorals: [
                { ox: -14, oy: 6, w: 10, kind: 1 },
            ],
            pillarCorals: [],
        },
        {
            cx: Math.round(width * 0.565),
            rx: Math.round(width * 0.072),
            topY: height - Math.round(Math.min(28, height * 0.078)),
            seed: 74,
            tableCorals: [
                { ox: -6, oy: 5, w: 12, kind: 3 },
                { ox: 12, oy: 11, w: 10, kind: 2 },
            ],
            pillarCorals: [
                { ox: 4, oy: 8, h: 10, kind: 0 },
            ],
        },
        {
            cx: Math.round(width * 0.822),
            rx: Math.round(width * 0.128),
            topY: height - Math.round(Math.min(88, height * 0.245)),
            seed: 77,
            tableCorals: [
                { ox: -Math.round(width * 0.046), oy: 15, w: 16, kind: 0 },
                { ox: Math.round(width * 0.022), oy: 36, w: 15, kind: 1 },
                { ox: -Math.round(width * 0.016), oy: 58, w: 14, kind: 3 },
            ],
            pillarCorals: [
                { ox: -Math.round(width * 0.022), oy: 28, h: 12, kind: 2 },
            ],
        },
        {
            cx: Math.round(width * 0.955),
            rx: Math.round(width * 0.175),
            topY: height - Math.round(Math.min(140, height * 0.388)),
            seed: 83,
            tableCorals: [
                { ox: -Math.round(width * 0.074), oy: 18, w: 18, kind: 1 },
                { ox: -Math.round(width * 0.028), oy: 44, w: 15, kind: 2 },
                { ox: -Math.round(width * 0.095), oy: 68, w: 16, kind: 3 },
                { ox: -Math.round(width * 0.048), oy: 94, w: 14, kind: 0 },
            ],
            pillarCorals: [
                { ox: -Math.round(width * 0.056), oy: 36, h: 14, kind: 0 },
                { ox: -Math.round(width * 0.088), oy: 86, h: 12, kind: 2 },
            ],
        },
    ];
    bommies.forEach((bm) => crPaintCoralBommie(surf, bm, uPal, light));

    // 3. Scattered starfish, cobbles & glowing mushroom corals
    crPaintForegroundSandDetails(surf, width, height, uPal, light);

    // 4. Subtle dark foreground canyon-edge vignette silhouettes at bottom-left & bottom-right corners for 3D cinema framing!
    const vigDark = crRgbaToU32(light ? 6 : 2, light ? 18 : 6, light ? 30 : 14, light ? 0.42 : 0.55);
    const vigSpan = Math.round(width * 0.055);
    for (let y = height - 42; y < height; y++) {
        const p = (y - (height - 42)) / 42;
        const reach = Math.round(vigSpan * Math.pow(p, 0.72));
        for (let dx = 0; dx < reach; dx++) {
            const fade = 1 - dx / Math.max(1, reach);
            surf.blendCol(dx, y, vigDark, fade * 0.78);
            surf.blendCol(width - 1 - dx, y, vigDark, fade * 0.78);
        }
    }

    return surf.toCanvas();
}

/** Retrieves (or builds & LRU-caches) all 3 opaque depth planes (`farCity`, `midCity`, `reefFront`). */
function crGetReefSceneBundle(width = pw, height = ph, light = isLightMode) {
    const key = `rf_atlantis_v5|${width}x${height}|${light ? 1 : 0}`;
    let bundle = crLruGet(crStaticBundleLRU, key);
    if (!bundle) {
        const uPal = light ? CR_PAL_U32.day : CR_PAL_U32.night;
        bundle = {
            farCity: crBuildFarAtlantisLayer(width, height, uPal, light),
            midCity: crBuildMidAtlantisLayer(width, height, uPal, light),
            reefFront: crBuildReefForegroundLayer(width, height, uPal, light),
        };
        crLruSet(crStaticBundleLRU, key, bundle, 6);
    }
    return bundle;
}

/** Paints Plane 1A (`farCity`) onto the static environment buffer; `drawReefDynamicAtmosphere` interleaves Anglerfish, `midCity` & `reefFront`! */
export function buildReefStaticScene(targetCtx, width = pw, height = ph) {
    const bundle = crGetReefSceneBundle(width, height, isLightMode);
    if (targetCtx && typeof targetCtx.drawImage === 'function') {
        targetCtx.drawImage(bundle.farCity, 0, 0);
    }
    return bundle.farCity;
}

// ============================================================================
// BÖLÜM BAŞI: GERÇEK DAİRESEL TAŞ AYDINLATMA, VOLÜMETRİK IŞIKLAR & FENER BALIKLARI
// ============================================================================

const crWildlifeLRU = new Map();
let crLightPatchCanvas = null;
let crLightPatchCtx = null;

/** Smooth circular Canvas2D radial glow helper (ZERO rectangular glow boxes!) */
function crDrawSoftGlow(cx, cy, radius, rC, gC, bC, peakAlpha) {
    if (peakAlpha <= 0.005 || radius < 2) return;
    if (ctx && typeof ctx.createRadialGradient === 'function' && typeof ctx.arc === 'function') {
        ctx.save();
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
        grad.addColorStop(0, `rgba(${rC}, ${gC}, ${bC}, ${peakAlpha.toFixed(3)})`);
        grad.addColorStop(0.36, `rgba(${rC}, ${gC}, ${bC}, ${(peakAlpha * 0.44).toFixed(3)})`);
        grad.addColorStop(0.72, `rgba(${rC}, ${gC}, ${bC}, ${(peakAlpha * 0.11).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${rC}, ${gC}, ${bC}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}

/**
 * PURE CIRCULAR REAL-TIME STRUCTURE ILLUMINATION (`destination-in` masked — MATHEMATICALLY ZERO SQUARE BOX!):
 * 1. Paints ONLY a silky circular radial light pool (`alpha = 0` strictly inside the canvas bounds!)
 * 2. Masks that circular light STRICTLY by the solid masonry & vine silhouette of `layerCanvas` (`destination-in`)
 *    -> Open dark ocean stays 0%, outside the circle stays 0%, ONLY nearby carved stone & vines softly illuminate!
 */
function crIlluminateStructurePatch(layerCanvas, lx, ly, radius, coreRgb, rimRgb, intensity) {
    if (!layerCanvas || !ctx || typeof ctx.drawImage !== 'function' || typeof document === 'undefined' || intensity <= 0.02) {
        return;
    }
    const rEff = Math.max(10, Math.min(58, Math.round(radius)));
    const sz = rEff * 2 + 8; // generous 4px zero-alpha safety collar around full circle so ZERO edge clip can ever occur!
    if (!crLightPatchCanvas || crLightPatchCanvas.width !== sz || crLightPatchCanvas.height !== sz) {
        crLightPatchCanvas = document.createElement('canvas');
        crLightPatchCanvas.width = sz;
        crLightPatchCanvas.height = sz;
        crLightPatchCtx = crLightPatchCanvas.getContext('2d');
    }
    const sctx = crLightPatchCtx;
    if (!sctx || typeof sctx.createRadialGradient !== 'function' || typeof sctx.drawImage !== 'function' || typeof sctx.arc !== 'function') {
        return;
    }

    const half = Math.floor(sz * 0.5);
    const sx = Math.round(lx) - half;
    const sy = Math.round(ly) - half;
    const srcX = Math.max(0, sx);
    const srcY = Math.max(0, sy);
    const srcX1 = Math.min(layerCanvas.width, sx + sz);
    const srcY1 = Math.min(layerCanvas.height, sy + sz);
    const sw = srcX1 - srcX;
    const sh = srcY1 - srcY;
    if (sw <= 1 || sh <= 1) return;

    const dstX = srcX - sx;
    const dstY = srcY - sy;

    // Step 1: Paint ONLY a silky smooth circular radial lantern falloff onto an empty canvas (corners = 100% alpha 0!)
    sctx.globalCompositeOperation = 'source-over';
    sctx.clearRect(0, 0, sz, sz);
    const grad = sctx.createRadialGradient(half, half, 0, half, half, rEff);
    grad.addColorStop(0.0, `rgba(${coreRgb[0]}, ${coreRgb[1]}, ${coreRgb[2]}, 0.92)`);
    grad.addColorStop(0.24, `rgba(${rimRgb[0]}, ${rimRgb[1]}, ${rimRgb[2]}, 0.50)`);
    grad.addColorStop(0.56, `rgba(${rimRgb[0]}, ${rimRgb[1]}, ${rimRgb[2]}, 0.14)`);
    grad.addColorStop(0.84, `rgba(${rimRgb[0]}, ${rimRgb[1]}, ${rimRgb[2]}, 0.03)`);
    grad.addColorStop(1.0, `rgba(${rimRgb[0]}, ${rimRgb[1]}, ${rimRgb[2]}, 0)`);
    sctx.fillStyle = grad;
    sctx.beginPath();
    sctx.arc(half, half, rEff, 0, Math.PI * 2);
    sctx.fill();

    // Step 2: Mask that circular light STRICTLY by the solid stone & vine silhouette (`destination-in`)!
    //         Empty water becomes alpha 0; outer corners remain alpha 0 -> ZERO rectangular artifact EVER!
    sctx.globalCompositeOperation = 'destination-in';
    sctx.drawImage(layerCanvas, srcX, srcY, sw, sh, dstX, dstY, sw, sh);

    // Step 3: Additively project the stone-masked circular lantern light back onto the scene!
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.max(0, Math.min(1, intensity));
    ctx.drawImage(crLightPatchCanvas, dstX, dstY, sw, sh, srcX, srcY, sw, sh);
    ctx.restore();
}

/** Calm Snell's-Window ocean underside surface canopy (100% seamless vertical fade — ZERO horizontal cutoff seam!) */
function crDrawOceanSurfaceCanopy(time, light) {
    if (ctx && typeof ctx.createLinearGradient === 'function') {
        ctx.save();
        const shimmer = 0.90 + 0.10 * Math.sin(time * 0.00055);
        const hCanopy = 34;
        const grad = ctx.createLinearGradient(0, 0, 0, hCanopy);
        if (light) {
            grad.addColorStop(0.0, `rgba(186, 246, 252, ${(0.24 * shimmer).toFixed(3)})`);
            grad.addColorStop(0.35, `rgba(124, 222, 240, ${(0.10 * shimmer).toFixed(3)})`);
            grad.addColorStop(0.75, `rgba(64, 174, 198, ${(0.025 * shimmer).toFixed(3)})`);
            grad.addColorStop(1.0, 'rgba(44, 148, 168, 0)');
        } else {
            grad.addColorStop(0.0, `rgba(96, 186, 232, ${(0.13 * shimmer).toFixed(3)})`);
            grad.addColorStop(0.40, `rgba(42, 118, 172, ${(0.045 * shimmer).toFixed(3)})`);
            grad.addColorStop(1.0, 'rgba(12, 42, 84, 0)');
        }
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, pw, hCanopy);
        ctx.restore();
    }
    pRect(0, 0, pw, 1, light ? 'rgba(210, 248, 255, 0.36)' : 'rgba(84, 174, 222, 0.14)');
    pRect(0, 1, pw, 1, light ? 'rgba(148, 226, 242, 0.14)' : 'rgba(46, 124, 178, 0.06)');
}

/** Soft, feathered, widening volumetric underwater god-rays descending through the sunken Atlantis valley! */
function crDrawVolumetricGodRays(time, light, rayRgb) {
    if (ctx && typeof ctx.createLinearGradient === 'function' && typeof ctx.beginPath === 'function') {
        const rays = [
            { xFrac: 0.22, topW: 16, botW: 42, skew: 0.18, amp: 8, phase: 0.2, alpha: light ? 0.068 : 0.026 },
            { xFrac: 0.42, topW: 22, botW: 56, skew: 0.16, amp: 10, phase: 1.7, alpha: light ? 0.082 : 0.032 },
            { xFrac: 0.56, topW: 20, botW: 52, skew: 0.17, amp: 9, phase: 3.1, alpha: light ? 0.076 : 0.028 },
            { xFrac: 0.76, topW: 16, botW: 40, skew: 0.19, amp: 7, phase: 4.4, alpha: light ? 0.060 : 0.022 },
        ];
        const maxY = Math.round(ph * 0.88);
        ctx.save();
        for (let i = 0; i < rays.length; i++) {
            const r = rays[i];
            const drift = Math.sin(time * 0.00038 + r.phase) * r.amp;
            const pulse = 0.84 + 0.16 * Math.sin(time * 0.00095 + r.phase * 1.6);
            const xTop = pw * r.xFrac + drift;
            const xBot = xTop + maxY * r.skew;

            const grad = ctx.createLinearGradient(xTop, 0, xBot, maxY);
            grad.addColorStop(0.0, `rgba(${rayRgb}, ${(r.alpha * 1.15 * pulse).toFixed(3)})`);
            grad.addColorStop(0.42, `rgba(${rayRgb}, ${(r.alpha * 0.65 * pulse).toFixed(3)})`);
            grad.addColorStop(0.82, `rgba(${rayRgb}, ${(r.alpha * 0.18 * pulse).toFixed(3)})`);
            grad.addColorStop(1.0, `rgba(${rayRgb}, 0)`);

            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.moveTo(xTop - r.topW * 0.5, 0);
            ctx.lineTo(xTop + r.topW * 0.5, 0);
            ctx.lineTo(xBot + r.botW * 0.5, maxY);
            ctx.lineTo(xBot - r.botW * 0.5, maxY);
            ctx.closePath();
            ctx.fill();
        }
        ctx.restore();
    }
}

/**
 * Pre-baked SMALL distant 40x24 eerie Abyssal Anglerfish ("fener balığı") — generous padding so esca halo NEVER clips!
 */
function getBakedDistantAnglerfish(lureSwing, flipX, light, deepLayer) {
    const key = `rf_ang_v4|${lureSwing}|${flipX ? 1 : 0}|${light ? 1 : 0}|${deepLayer ? 1 : 0}`;
    const cached = crLruGet(crWildlifeLRU, key);
    if (cached) return cached;

    const W = 40;
    const H = 24;
    const surf = crCreateSurface(W, H);

    const outCol = crHexToU32(deepLayer
        ? (light ? '#0c374f' : '#030b1c')
        : (light ? '#082236' : '#020714'));
    const bodyDeep = crHexToU32(deepLayer
        ? (light ? '#10435c' : '#06152e')
        : (light ? '#0f3047' : '#071329'));
    const bodyMid = crHexToU32(deepLayer
        ? (light ? '#175470' : '#0c2142')
        : (light ? '#184461' : '#0e2245'));
    const bodyRim = crHexToU32(deepLayer
        ? (light ? '#2a758f' : '#1b3e6e')
        : (light ? '#33708c' : '#254f82'));
    const fangCol = crHexToU32(deepLayer ? '#9ae8f0' : '#d8f6fa');
    const eyeCol = crHexToU32(deepLayer ? '#7dd3fc' : '#a5f3fc');
    const stalkCol = crHexToU32(deepLayer ? '#21617a' : '#2c6480');
    const escaCore = crHexToU32('#ffffff');
    const escaMid = crHexToU32(deepLayer ? '#93f2fc' : '#fef08a');
    const escaAura = crHexToU32(deepLayer ? '#38bdf8' : '#67e8f9');

    // 1. Delicate ragged caudal tail & spiny dorsal crest (x = 4..10, y = 13)
    for (let dy = -4; dy <= 4; dy++) {
        const reach = 5 - Math.abs(dy) * 0.45;
        for (let dx = 0; dx < reach; dx++) {
            if (Math.abs(dy) === 4 && dx < 1) continue;
            surf.blendCol(5 + dx, 13 + dy, (dy % 2 === 0) ? bodyRim : bodyMid, 0.78);
        }
    }
    surf.setPx(11, 8, bodyRim);
    surf.setPx(13, 7, bodyRim);
    surf.setPx(15, 8, bodyRim);

    // 2. Compact hunched Melanocetus body (x = 9..24, y = 8..18)
    for (let dy = -5; dy <= 5; dy++) {
        const hw = Math.round(7.2 * Math.sqrt(Math.max(0, 1 - (dy * dy) / 28)));
        for (let dx = -hw; dx <= hw; dx++) {
            const px = 16 + dx;
            const py = 13 + dy;
            if (dx > 3 && dy > -1 && dy < 3) continue;
            const isOut = Math.abs(dx) === hw || Math.abs(dy) === 5;
            const col = isOut ? outCol : (dy <= -3 ? bodyRim : (dy > 2 ? bodyDeep : bodyMid));
            surf.setPx(px, py, col);
        }
    }
    for (let dx = 2; dx <= 7; dx++) {
        surf.setPx(16 + dx, 16 - Math.round((dx - 2) * 0.38), bodyDeep);
    }
    surf.setPx(21, 12, fangCol);
    surf.setPx(23, 12, fangCol);
    surf.setPx(21, 15, fangCol);
    surf.setPx(23, 14, fangCol);
    surf.setPx(20, 10, eyeCol);
    surf.setPx(20, 9, outCol);

    // 3. Arching Illicium fishing rod & glowing dangling Esca lantern (cleanly centered away from sprite edges!)
    const sw = lureSwing === 1 ? -1 : (lureSwing === 2 ? 1 : 0);
    const escaX = 29 + sw;
    const escaY = 11 + (lureSwing === 1 ? -1 : 0);
    for (let s = 0; s <= 14; s++) {
        const t = s / 14;
        const inv = 1 - t;
        const sx = inv * inv * 20 + 2 * inv * t * 27 + t * t * escaX;
        const sy = inv * inv * 8 + 2 * inv * t * 3 + t * t * (escaY - 1);
        surf.setPx(sx, sy, stalkCol);
    }
    crPaintSoftPixelHalo(surf, escaX, escaY, 6.0, 6.0, escaAura, 0.50);
    surf.setPx(escaX - 1, escaY, escaMid);
    surf.setPx(escaX + 1, escaY, escaMid);
    surf.setPx(escaX, escaY - 1, escaMid);
    surf.setPx(escaX, escaY + 1, escaMid);
    surf.setPx(escaX, escaY, escaCore);

    const out = (flipX ? crFlipSurfaceH(surf) : surf).toCanvas();
    crLruSet(crWildlifeLRU, key, out, 24);
    return out;
}

/** Computes exact proportional world positions of all 3 small distant Atlantis Anglerfish (1:1 sync with WebGL2!) */
export function getReefAnglerPositions(time, width = pw, height = ph) {
    const spanA = width + 80;
    const uA = ((time * 0.0000058 + 0.16) % 1.0);
    const dirA = uA < 0.5 ? 1 : -1;
    const xA = dirA > 0 ? (uA * 2.0 * spanA - 40) : ((2.0 - uA * 2.0) * spanA - 40);
    const yA = height * 0.41 + Math.sin(time * 0.00062 + 0.8) * (height * 0.045);

    const spanB = width + 90;
    const uB = ((time * 0.0000050 + 0.66) % 1.0);
    const dirB = uB < 0.5 ? 1 : -1;
    const xB = dirB > 0 ? (uB * 2.0 * spanB - 45) : ((2.0 - uB * 2.0) * spanB - 45);
    const yB = height * 0.57 + Math.sin(time * 0.00074 + 2.4) * (height * 0.040);

    const spanM = width + 90;
    const uM = ((time * 0.0000074 + 0.63) % 1.0);
    const dirM = uM < 0.5 ? 1 : -1;
    const xM = dirM > 0 ? (uM * 2.0 * spanM - 45) : ((2.0 - uM * 2.0) * spanM - 45);
    const yM = height * 0.53 + Math.sin(time * 0.00080 + 3.6) * (height * 0.045);

    return {
        farA: { x: xA, y: yA, dir: dirA, lureX: xA + dirA * 8, lureY: yA - 1 },
        farB: { x: xB, y: yB, dir: dirB, lureX: xB + dirB * 9, lureY: yB - 1 },
        midA: { x: xM, y: yM, dir: dirM, lureX: xM + dirM * 10, lureY: yM - 1 },
    };
}

/**
 * Interleaved 3D Depth Renderer for the Painterly Coral Lagoon & Sunken Atlantis:
 *   Plane 1A (`farCity`) ->
 *   `farA` & `farB` small deep Anglerfish + circular `destination-in` `farCity` stone light ->
 *   Plane 1B (`midCity`, 100% opaque occluding `farA`/`farB`!) ->
 *   `midA` small mid-ruin Anglerfish + circular `destination-in` `midCity` stone light + lantern-minnows ->
 *   Rare glowing flower pollen specks + soft feathered volumetric god-rays + marine snow ->
 *   Plane 2 (`reefFront`, 100% opaque Hero Coral Lagoon!) ->
 *   Calm Snell's-window water surface canopy & deep-reef micro-bubble vents!
 */
export function drawReefDynamicAtmosphere(time) {
    const lm = getReefLandmarks(pw, ph);
    const light = isLightMode;
    const pal = getReefPalette(light);
    const bundle = crGetReefSceneBundle(pw, ph, light);
    const anglers = getReefAnglerPositions(time, pw, ph);

    // 1. DEEP ATLANTIS ANGLERFISH (`farA`, `farB`) — SWIMMING BEHIND `midCity`!
    [
        { ang: anglers.farA, w: 28, h: 17, phase: 0.0 },
        { ang: anglers.farB, w: 30, h: 18, phase: 2.1 },
    ].forEach(({ ang, w, h, phase }) => {
        if (ang.x <= -36 || ang.x >= pw + 36) return;
        const ax = Math.round(ang.x);
        const ay = Math.round(ang.y);
        const lx = Math.round(ang.lureX);
        const ly = Math.round(ang.lureY);
        const pulse = 0.84 + 0.16 * Math.sin(time * 0.005 + phase);
        const swing = Math.floor((time * 0.0032 + phase) % 3);

        // Pure circular `destination-in` stone illumination on `farCity` (ZERO square box!)
        crIlluminateStructurePatch(bundle.farCity, lx, ly, 34, [215, 250, 255], [76, 218, 240], (light ? 0.38 : 0.68) * pulse);
        crDrawSoftGlow(lx, ly, 16, 96, 232, 248, (light ? 0.13 : 0.26) * pulse);
        crDrawSoftGlow(lx, ly, 6, 230, 252, 255, (light ? 0.22 : 0.40) * pulse);

        const sp = getBakedDistantAnglerfish(swing, ang.dir < 0, light, true);
        if (sp && ctx && typeof ctx.drawImage === 'function') {
            ctx.save();
            ctx.globalAlpha = light ? 0.78 : 0.88;
            ctx.drawImage(sp, ax - Math.round(w * 0.5), ay - Math.round(h * 0.5), w, h);
            ctx.restore();
        } else {
            pRect(ax - 6, ay - 3, 12, 6, '#142645');
        }
    });

    // 2. PLANE 1B (`midCity`, 100% SOLID OPAQUE) — DRAWN ON TOP OF `farA` & `farB`!
    if (bundle.midCity && ctx && typeof ctx.drawImage === 'function') {
        ctx.drawImage(bundle.midCity, 0, 0);
    }

    // 3. MID-CITY RUIN ANGLERFISH (`midA`, SMALL 34×20 padded) — IN FRONT OF `midCity`, BEHIND `reefFront`!
    const midAng = anglers.midA;
    if (midAng.x > -38 && midAng.x < pw + 38) {
        const ax = Math.round(midAng.x);
        const ay = Math.round(midAng.y);
        const lx = Math.round(midAng.lureX);
        const ly = Math.round(midAng.lureY);
        const pulse = 0.86 + 0.14 * Math.sin(time * 0.0058 + 1.1);
        const swing = Math.floor((time * 0.0036) % 3);

        // Pure circular `destination-in` real-time stone & vine illumination onto `midCity` ONLY (ZERO square box!)
        crIlluminateStructurePatch(bundle.midCity, lx, ly, 46, [255, 242, 168], [96, 234, 248], (light ? 0.46 : 0.82) * pulse);
        crDrawSoftGlow(lx, ly, 16, 108, 238, 250, (light ? 0.14 : 0.28) * pulse);
        crDrawSoftGlow(lx, ly, 7, 254, 244, 166, (light ? 0.26 : 0.48) * pulse);

        const sp = getBakedDistantAnglerfish(swing, midAng.dir < 0, light, false);
        if (sp && ctx && typeof ctx.drawImage === 'function') {
            ctx.save();
            ctx.globalAlpha = light ? 0.88 : 0.96;
            ctx.drawImage(sp, ax - 17, ay - 10, 34, 20);
            ctx.restore();
        } else {
            pRect(ax - 7, ay - 4, 14, 8, '#142645');
        }
    }

    // 4. SLEEK RIBBON SCHOOL OF 9 TINY ABYSSAL LANTERN-MINNOWS WEAVING BETWEEN RUINS
    const schoolSpan = pw + 110;
    const rawS = (time * 0.0064 + 170) % (schoolSpan * 2);
    const sDir = rawS < schoolSpan ? 1 : -1;
    const leadX = sDir > 0 ? (rawS - 55) : (schoolSpan * 2 - rawS - 55);
    const baseY = Math.round(ph * 0.49 + Math.sin(time * 0.00082) * 15);
    const offsets = [
        [0, 0, 0.0],
        [-7, -4, 0.5],
        [-9, 3, 1.0],
        [-16, -2, 1.5],
        [-19, 5, 2.0],
        [-25, -5, 2.6],
        [-28, 2, 3.1],
        [-34, -2, 3.7],
        [-38, 4, 4.3],
    ];
    const fBody = light ? 'rgba(22, 118, 144, 0.62)' : 'rgba(18, 52, 92, 0.72)';
    const fTail = light ? 'rgba(42, 146, 168, 0.40)' : 'rgba(32, 86, 132, 0.48)';
    const fGlow = light ? 'rgba(148, 248, 252, 0.84)' : 'rgba(116, 244, 252, 0.94)';
    for (let i = 0; i < offsets.length; i++) {
        const [ox, oy, phOff] = offsets[i];
        const fx = Math.round(leadX + ox * sDir + Math.sin(time * 0.0026 + phOff) * 1.4);
        const fy = Math.round(baseY + oy + Math.cos(time * 0.0021 + phOff) * 2.2);
        if (fx < -8 || fx > pw + 8) continue;
        const tailX = sDir > 0 ? fx - 1 : fx + 3;
        const cheekX = sDir > 0 ? fx + 2 : fx;
        pRect(tailX, fy, 1, 1, fTail);
        pRect(fx, fy, 3, 1, fBody);
        pRect(fx + 1, fy + 1, 1, 1, fBody);
        if (Math.sin(time * 0.0048 + phOff * 2.4) > -0.25) {
            pRect(cheekX, fy, 1, 1, fGlow);
        }
    }

    // 5. RARE SPARSE GLOWING ABYSSAL FLOWER BREATHING & DRIFTING SPORES (ONLY 7 tiny accents!)
    lm.rareBlossoms.forEach((bl, idx) => {
        const breathe = 0.56 + 0.44 * Math.sin(time * 0.0018 + bl.phase);
        const [rC, gC, bC] = bl.tint === 'gold'
            ? [250, 212, 98]
            : (bl.tint === 'orchid' ? [232, 121, 249] : (bl.tint === 'aqua' ? [94, 234, 212] : [103, 232, 249]));
        crDrawSoftGlow(bl.x, bl.y, 12, rC, gC, bC, breathe * (light ? 0.14 : 0.28));
        for (let k = 0; k < 2; k++) {
            const spProg = ((time * (0.00014 + k * 0.00004) + idx * 0.29 + k * 0.45) % 1);
            const px = Math.round(bl.x + (k === 0 ? -2 : 2) + Math.sin(time * 0.002 + idx + k) * 2.0);
            const py = Math.round(bl.y - 1 - spProg * 12);
            pRect(px, py, 1, 1, `rgba(${rC}, ${gC}, ${bC}, ${((1 - spProg) * (light ? 0.45 : 0.78)).toFixed(2)})`);
        }
    });

    // 6. CINEMATIC FEATHERED VOLUMETRIC UNDERWATER GOD-RAYS & DRIFTING MARINE SNOW MOTES!
    crDrawVolumetricGodRays(time, light, pal.rayRgb);
    const snowCol = light ? 'rgba(216, 248, 254, ' : 'rgba(134, 212, 242, ';
    for (let m = 0; m < 22; m++) {
        const speed = 0.003 + (m % 3) * 0.0018;
        const mx = Math.round(((m * 89 + time * speed * (m % 2 === 0 ? 1 : -0.7)) % pw + pw) % pw);
        const my = Math.round(((m * 53 + time * (0.0012 + (m % 4) * 0.0005)) % Math.max(40, Math.round(ph * 0.84))));
        const tw = 0.14 + 0.18 * (0.5 + 0.5 * Math.sin(time * 0.0022 + m * 1.7));
        pRect(mx, my, 1, 1, `${snowCol}${tw.toFixed(2)})`);
    }

    // 7. PLANE 2 (`reefFront`, 100% SOLID OPAQUE HERO CORAL LAGOON AMPHITHEATER!)
    if (bundle.reefFront && ctx && typeof ctx.drawImage === 'function') {
        ctx.drawImage(bundle.reefFront, 0, 0);
    }

    // 8. Calm Snell's-Window Ocean Surface Canopy (ZERO moving honeycomb grid!)
    crDrawOceanSurfaceCanopy(time, light);

    // 9. Natural Micro-Bubble Streams rising lazily from the Foreground Coral Reef Vents!
    const vents = [
        { x: Math.round(pw * 0.135), y: getReefFloorY(Math.round(pw * 0.135), pw, ph) - 4 },
        { x: Math.round(pw * 0.435), y: getReefFloorY(Math.round(pw * 0.435), pw, ph) - 3 },
        { x: Math.round(pw * 0.565), y: getReefFloorY(Math.round(pw * 0.565), pw, ph) - 3 },
        { x: Math.round(pw * 0.865), y: getReefFloorY(Math.round(pw * 0.865), pw, ph) - 5 },
    ];
    for (let i = 0; i < 12; i++) {
        const v = vents[i % vents.length];
        const maxRise = Math.max(40, v.y - 10);
        const prog = ((time * (0.00010 + (i % 3) * 0.000022) + i * 0.091) % 1);
        const bx = Math.round(v.x + Math.sin(time * 0.0022 + i * 1.9) * (1.5 + prog * 4.0));
        const by = Math.round(v.y - prog * maxRise);
        const sz = (i % 3 === 0) ? 2 : 1;
        pRect(bx, by, sz, sz, light ? 'rgba(202, 246, 255, 0.34)' : 'rgba(96, 224, 248, 0.26)');
        if (sz === 2) pRect(bx, by, 1, 1, i % 4 === 0 && !light ? '#f0abfc' : '#ecfeff');
    }
}

// ============================================================================
// BÖLÜM BAŞI: GERÇEKÇİ ÖN-PİŞİRMELİ RESİF CANLILARI (DOĞAL AHTAPOT, İSTİRİDYE, PALYAÇO, KAPLUMBAĞA)
// ============================================================================

/**
 * Pre-baked 72x48 NATURALISTIC, WILD, NON-CHILDISH Deep-Reef Day Octopus (`Octopus cyanea`)!
 */
function getBakedReefOctopus(pose, waveStep, light, blink, camoRipple) {
    const key = `rf_oct_v3|${pose}|${waveStep}|${light ? 1 : 0}|${blink ? 1 : 0}|${camoRipple ? 1 : 0}`;
    const cached = crLruGet(crWildlifeLRU, key);
    if (cached) return cached;

    const W = 72;
    const H = 48;
    const surf = crCreateSurface(W, H);
    const cx = 36;
    const floorY = 42;

    const ocOut = crHexToU32(light ? '#42081a' : '#2e0512');
    const ocDeep = crHexToU32(light ? '#73102d' : '#5e0b24');
    const ocShadow = crHexToU32('#881337');
    const ocMid = crHexToU32('#be123c');
    const ocTerracotta = crHexToU32(camoRipple ? '#dc4b68' : '#cf3050');
    const ocBright = crHexToU32('#e11d48');
    const ocHi = crHexToU32(camoRipple ? '#f79c8e' : '#ed6b78');
    const ocRim = crHexToU32(light ? '#f7b2ba' : '#c95773');
    const ocCup = crHexToU32('#fbcfe8');
    const ocCupShade = crHexToU32('#d17f9c');
    const ocEyeIris = crHexToU32(light ? '#d9a441' : '#b8852c');
    const ocEyeHi = crHexToU32(light ? '#f5d484' : '#deb45b');
    const ocPupil = crHexToU32('#080910');

    const drawTaperedArm = (pts, isBack, showSuckers) => {
        for (let i = 0; i < pts.length - 1; i++) {
            const [ax, ay, ar] = pts[i];
            const [bx, by, br] = pts[i + 1];
            const steps = Math.max(6, Math.ceil(Math.hypot(bx - ax, by - ay) * 2.5));
            for (let s = 0; s <= steps; s++) {
                const t = s / steps;
                const px = cx + ax + (bx - ax) * t;
                const py = floorY + ay + (by - ay) * t;
                const r = ar + (br - ar) * t;
                const n = crFastNoise(px * 0.42, py * 0.42);
                crPaintDisk(surf, px, py + 0.35, r + 0.65, r + 0.55, isBack ? ocDeep : ocOut);
                const mainCol = isBack
                    ? (n > 0.52 ? ocMid : ocShadow)
                    : (n > 0.55 ? ocTerracotta : ocMid);
                crPaintDisk(surf, px, py - 0.15, Math.max(0.65, r - 0.25), Math.max(0.65, r - 0.32), mainCol);
                if (r >= 1.4) {
                    const ridgeCol = isBack ? ocTerracotta : (n > 0.52 ? ocHi : ocBright);
                    crPaintDisk(surf, px - 0.3, py - r * 0.45, Math.max(0.5, r * 0.52), Math.max(0.45, r * 0.34), ridgeCol);
                }
            }
            if (showSuckers && ar >= 1.4) {
                const mx = cx + (ax + bx) * 0.5;
                const my = floorY + (ay + by) * 0.5 + ar * 0.68;
                surf.setPx(mx - 1, my, ocCupShade);
                surf.setPx(mx, my, ocCup);
                if (ar >= 2.1) surf.setPx(mx + 1, my, ocCupShade);
            }
        }
    };

    const isJet = pose === 'jet';
    const isCrouch = pose === 'crouch';
    const lift = waveStep === 1 ? -1.8 : (waveStep === 2 ? 1.2 : 0);
    const mantleShiftY = isCrouch ? 2 : (waveStep === 1 ? -1 : 0);

    if (isJet) {
        const sw = waveStep === 1 ? 2 : -2;
        [[-10, 1], [-5, -1], [0, 1], [5, -1], [9, 1]].forEach(([tx, dir]) => {
            drawTaperedArm([
                [tx * 0.55, -12, 2.8],
                [tx * 0.78 + sw * dir * 0.35, -4, 2.2],
                [tx * 0.92 + sw * dir * 0.65, 2, 1.5],
                [tx * 0.85 - sw * dir * 0.45, 5, 0.8],
            ], Math.abs(tx) >= 9, Math.abs(tx) < 6);
        });
    } else {
        drawTaperedArm([[-3, -11, 3.6], [-11, -8, 3.1], [-19, -5, 2.4], [-26, -9 + lift, 1.6], [-23, -14 + lift, 0.9]], true, true);
        drawTaperedArm([[7, -11, 3.5], [15, -9, 2.9], [22, -12 + lift, 2.2], [27, -17 + lift, 1.5], [24, -21 + lift, 0.8]], true, true);
        drawTaperedArm([[-2, -10, 4.1], [-9, -4, 3.4], [-17, 0, 2.6], [-25, -1, 1.8], [-29, -5, 1.0]], false, true);
        drawTaperedArm([[0, -9, 3.8], [-5, -2, 3.0], [-1, 2, 2.3], [6, 1, 1.6], [10, -2, 0.9]], false, true);
        drawTaperedArm([[5, -10, 4.0], [12, -4, 3.3], [19, 0, 2.5], [26, -2 + lift * 0.5, 1.8], [30, -7 + lift, 1.0], [27, -10 + lift, 0.7]], false, true);
        drawTaperedArm([[3, -9, 3.6], [9, -2, 2.7], [15, 2, 2.0], [21, 1, 1.2]], false, true);
    }

    const headCx = cx + 3;
    const headCy = (isJet ? 21 : 24) + mantleShiftY;
    const mantleLen = 22;
    const tiltCos = isJet ? -0.18 : -0.82;
    const tiltSin = isJet ? -0.98 : -0.57;
    const perpX = -tiltSin;
    const perpY = tiltCos;

    crPaintDisk(surf, headCx - 1, headCy + 5, 9.5, 6.2, ocOut);
    crPaintDisk(surf, headCx - 1, headCy + 4.5, 8.6, 5.4, ocMid);
    crPaintDisk(surf, headCx, headCy + 3, 6.8, 4.0, ocTerracotta);

    for (let s = -2; s <= mantleLen; s += 0.65) {
        const t = Math.max(0, Math.min(1, s / mantleLen));
        const rad = 2.4 + Math.sin(Math.pow(t, 0.70) * Math.PI) * 8.2;
        const mx = headCx + tiltCos * s;
        const my = headCy + tiltSin * s;
        for (let k = -Math.ceil(rad) - 1; k <= Math.ceil(rad) + 1; k += 0.75) {
            const ak = Math.abs(k);
            if (ak > rad + 0.9) continue;
            const px = Math.round(mx + perpX * k);
            const py = Math.round(my + perpY * k);
            if (ak > rad - 0.15) {
                surf.setPx(px, py, ocOut);
                continue;
            }
            const u = k / Math.max(1, rad);
            const mottle = crFastFbm(px * 0.36, py * 0.36);
            const band = Math.sin(t * Math.PI * 5.0 + mottle * 2.5);
            const lit = 0.48 + u * 0.38 + (mottle - 0.5) * 0.30 + (band > 0.35 ? 0.14 : -0.08);
            let col;
            if (camoRipple && band > 0.62 && u > 0.15) col = ocRim;
            else if (lit > 0.78 && u > 0.42) col = ocHi;
            else if (lit > 0.58) col = ocBright;
            else if (lit > 0.40) col = ocTerracotta;
            else if (lit > 0.24) col = ocMid;
            else col = ocShadow;
            surf.setPx(px, py, col);
        }
    }
    [0.28, 0.54, 0.76].forEach((pt) => {
        const px = Math.round(headCx + tiltCos * (pt * mantleLen) + perpX * 8.0);
        const py = Math.round(headCy + tiltSin * (pt * mantleLen) + perpY * 8.0);
        surf.setPx(px, py, ocOut);
        surf.setPx(px, py - 1, ocHi);
    });

    crPaintDisk(surf, headCx - 8, headCy + 4, 2.7, 1.7, ocOut);
    surf.fillRect(headCx - 9, headCy + 3, 3, 2, ocShadow);

    crPaintDisk(surf, headCx + 7, headCy - 4, 2.4, 1.8, ocShadow);
    surf.setPx(headCx + 7, headCy - 5, ocOut);
    const ex = headCx + 4;
    const ey = headCy - 1;
    crPaintDisk(surf, ex, ey - 1.8, 4.2, 2.2, ocOut);
    crPaintDisk(surf, ex, ey - 1.3, 3.4, 1.6, ocHi);
    crPaintDisk(surf, ex, ey + 0.4, 2.9, 2.1, ocOut);
    if (blink) {
        surf.fillRect(ex - 2, ey, 5, 1, ocShadow);
    } else {
        surf.fillRect(ex - 2, ey - 1, 5, 3, ocEyeIris);
        surf.fillRect(ex - 1, ey - 1, 3, 1, ocEyeHi);
        surf.fillRect(ex - 2, ey, 5, 1, ocPupil);
        surf.setPx(ex - 1, ey - 1, crHexToU32('#fff7ed'));
    }

    const out = surf.toCanvas();
    crLruSet(crWildlifeLRU, key, out, 28);
    return out;
}

/** Pre-baked 44x30 sculpted Scalloped Fan-Shell Giant Tridacna Clam with zigzag ribbed valves & mother-of-pearl orb! */
function getBakedGiantClam(openStep, light, flash) {
    const key = `rf_clam_v2|${openStep}|${light ? 1 : 0}|${flash ? 1 : 0}`;
    const cached = crLruGet(crWildlifeLRU, key);
    if (cached) return cached;

    const W = 44;
    const H = 30;
    const surf = crCreateSurface(W, H);
    const cx = 22;
    const hingeY = 25;
    const openAngle = openStep === 0 ? 0.10 : (openStep === 1 ? 0.28 : 0.48);

    const shOut = crHexToU32(light ? '#102436' : '#080e24');
    const shDark = crHexToU32(light ? '#1e3c54' : '#131d42');
    const shMid = crHexToU32(light ? '#3d6682' : '#263870');
    const shLit = crHexToU32(light ? '#719db5' : '#4a64a8');
    const shHi = crHexToU32(light ? '#b0d4de' : '#85a2db');
    const mDeep = crHexToU32('#3b0a4f');
    const mMid = crHexToU32('#8a1c82');
    const mBright = crHexToU32('#d946cf');
    const mCyan = crHexToU32(flash ? '#a5f3fc' : '#38bdf8');
    const pearlGlow = crRgbaToU32(254, 240, 178, flash ? 0.62 : 0.34);

    const upperPivotY = hingeY - 4;
    const upperLift = Math.round(openAngle * 14);
    for (let y = Math.max(1, upperPivotY - 11 - upperLift); y <= upperPivotY - 1; y++) {
        const dy = (upperPivotY - 1) - y;
        const maxH = 10 + upperLift;
        const t = dy / Math.max(1, maxH);
        const fanW = Math.round(4 + Math.sin(Math.pow(t, 0.58) * Math.PI * 0.86) * 14);
        for (let dx = -fanW; dx <= fanW; dx++) {
            const rayAngle = Math.atan2(dx, Math.max(2, dy + 4));
            const ribWave = Math.cos(rayAngle * 11.0);
            const scallopEdge = Math.round(ribWave * 1.4);
            if (dy > maxH - 2 + scallopEdge) continue;
            const isRim = Math.abs(dx) >= fanW - 1 || dy >= maxH - 3 + scallopEdge;
            let col;
            if (isRim && dy >= maxH - 2 + scallopEdge) col = shHi;
            else if (ribWave > 0.35) col = t > 0.5 ? shHi : shLit;
            else if (ribWave > -0.25) col = shMid;
            else col = shDark;
            surf.setPx(cx + dx, y, col);
        }
    }

    const mouthY = upperPivotY - Math.round(upperLift * 0.55);
    const cavityH = Math.max(2, Math.round(3 + upperLift * 0.72));
    for (let dy = -cavityH; dy <= 1; dy++) {
        const span = Math.round(13.5 * Math.sqrt(Math.max(0.15, 1 - (dy * dy) / Math.max(4, (cavityH + 2) * (cavityH + 2)))));
        for (let dx = -span; dx <= span; dx++) {
            const zig = Math.sin(dx * 0.75) * 1.4;
            const py = mouthY + dy;
            const isLip = dy <= -cavityH + 1 + Math.round(zig * 0.5) || dy >= 0;
            let col = mDeep;
            if (isLip) col = Math.sin(dx * 1.15) > 0.15 ? mCyan : mBright;
            else if (Math.abs(dx) > 5) col = mMid;
            surf.setPx(cx + dx, py, col);
        }
    }

    if (openStep >= 1) {
        const pearlY = mouthY - Math.max(1, Math.floor(cavityH * 0.35));
        crPaintSoftPixelHalo(surf, cx, pearlY, 6.2, 5.0, pearlGlow, 0.44);
        crPaintDisk(surf, cx, pearlY, 3.4, 3.0, crHexToU32('#f5d588'));
        crPaintDisk(surf, cx - 0.5, pearlY - 0.6, 2.2, 2.0, crHexToU32('#fef5d4'));
        surf.setPx(cx - 1, pearlY - 1, crHexToU32('#ffffff'));
    }

    for (let dy = 0; dy <= 9; dy++) {
        const t = dy / 9;
        const cupW = Math.round(16 * Math.cos(t * Math.PI * 0.44) + 2);
        for (let dx = -cupW; dx <= cupW; dx++) {
            const rayAngle = Math.atan2(dx, Math.max(2, (11 - dy)));
            const ribWave = Math.cos(rayAngle * 11.0);
            const zigLip = dy < 2 ? Math.round(ribWave * 1.2) : 0;
            const py = upperPivotY - 1 + dy + zigLip;
            const isOutline = dy >= 8 || Math.abs(dx) === cupW;
            let col;
            if (isOutline) col = shOut;
            else if (dy <= 1 && ribWave > 0.15) col = shHi;
            else if (ribWave > 0.32) col = t < 0.5 ? shLit : shMid;
            else if (ribWave > -0.25) col = shMid;
            else col = shDark;
            surf.setPx(cx + dx, py, col);
        }
    }

    const out = surf.toCanvas();
    crLruSet(crWildlifeLRU, key, out, 16);
    return out;
}

/** Pre-baked 18x12 crisp Ocellaris Clownfish */
function getBakedClownfish(tailBeat, flipX, light) {
    const key = `rf_cf_v1|${tailBeat}|${flipX ? 1 : 0}|${light ? 1 : 0}`;
    const cached = crLruGet(crWildlifeLRU, key);
    if (cached) return cached;

    const W = 18;
    const H = 12;
    const surf = crCreateSurface(W, H);
    const orDeep = crHexToU32(light ? '#c2410c' : '#9a3412');
    const orMid = crHexToU32(light ? '#f97316' : '#ea580c');
    const orHi = crHexToU32(light ? '#fdba74' : '#fb923c');
    const blk = crHexToU32('#0f172a');
    const wht = crHexToU32(light ? '#ffffff' : '#e2e8f0');

    const tShift = tailBeat === 1 ? -1 : 1;
    surf.fillRect(1, 3 + tShift, 4, 6, blk);
    surf.fillRect(2, 4 + tShift, 3, 4, orMid);

    for (let dy = -3; dy <= 3; dy++) {
        const hw = dy === -3 || dy === 3 ? 4 : (dy === -2 || dy === 2 ? 5 : 6);
        for (let dx = -hw; dx <= hw; dx++) {
            const px = 10 + dx;
            const py = 6 + dy;
            let col = dy < -1 ? orHi : (dy > 1 ? orDeep : orMid);
            if (dx === -2 || dx === 2) col = blk;
            if (dx === -1 || dx === 3) col = wht;
            if (dx === 0 || dx === 4) col = blk;
            surf.setPx(px, py, col);
        }
    }
    surf.fillRect(7, 2, 5, 1, blk);
    surf.fillRect(8, 3, 4, 1, orHi);
    surf.fillRect(9, 9, 3, 1, blk);
    surf.setPx(14, 5, blk);
    surf.setPx(14, 4, wht);

    const out = (flipX ? crFlipSurfaceH(surf) : surf).toCanvas();
    crLruSet(crWildlifeLRU, key, out, 16);
    return out;
}

/** Pre-baked 44x22 tranquil Green Sea Turtle */
function getBakedSeaTurtle(strokePhase, flipX, light) {
    const key = `rf_tur_v1|${strokePhase}|${flipX ? 1 : 0}|${light ? 1 : 0}`;
    const cached = crLruGet(crWildlifeLRU, key);
    if (cached) return cached;

    const W = 44;
    const H = 22;
    const surf = crCreateSurface(W, H);

    const shOut = crHexToU32(light ? '#0c292b' : '#061524');
    const shDeep = crHexToU32(light ? '#1a4a42' : '#0f3042');
    const shMid = crHexToU32(light ? '#2d6e58' : '#1b4f5e');
    const shHi = crHexToU32(light ? '#569c74' : '#357b87');
    const shRim = crHexToU32(light ? '#8ec499' : '#63b3bd');
    const skinDark = crHexToU32(light ? '#1f4f45' : '#103442');
    const skinMid = crHexToU32(light ? '#3c7d63' : '#245d69');
    const skinHi = crHexToU32(light ? '#78b88e' : '#4b959e');
    const eyeCol = crHexToU32('#08101c');

    const fLift = strokePhase === 0 ? -4 : (strokePhase === 1 ? 0 : 4);
    for (let s = 0; s < 10; s++) {
        const t = s / 9;
        surf.fillRect(Math.round(28 - t * 6), Math.round(12 + t * (4 + fLift * 0.5)), 3, 2, skinDark);
    }
    surf.fillRect(4, 12, 6, 3, skinDark);
    surf.fillRect(5, 12, 4, 2, skinMid);
    surf.fillRect(30, 9, 6, 4, skinMid);
    surf.fillRect(31, 9, 5, 2, skinHi);
    crPaintDisk(surf, 37, 10, 4.2, 2.8, skinMid);
    crPaintDisk(surf, 36.5, 9, 3.2, 1.6, skinHi);
    surf.fillRect(34, 12, 5, 1, skinDark);
    surf.setPx(38, 9, eyeCol);
    surf.setPx(38, 8, crHexToU32('#d8f5fa'));

    for (let dy = -6; dy <= 3; dy++) {
        const hw = Math.round(11.5 * Math.sqrt(Math.max(0, 1 - (dy * dy) / 42)));
        for (let dx = -hw; dx <= hw; dx++) {
            const px = 20 + dx;
            const py = 10 + dy;
            if (dy >= 2) {
                surf.setPx(px, py, shRim);
                continue;
            }
            const isScuteSeam = ((dx + 20) % 5 === 0) || (dy === -2 && Math.abs(dx) < hw - 2);
            const lit = -dy * 0.14 - dx * 0.02 + 0.35;
            const col = isScuteSeam ? shOut : (lit > 0.82 ? shRim : (lit > 0.58 ? shHi : (lit > 0.32 ? shMid : shDeep)));
            surf.setPx(px, py, col);
        }
    }

    for (let s = 0; s <= 14; s++) {
        const t = s / 14;
        const fx = Math.round(26 - t * 11);
        const fy = Math.round(12 + t * (5 + fLift) - Math.sin(t * Math.PI) * (fLift < 0 ? 3 : 0));
        const thick = Math.max(1, Math.round(3.6 - t * 2.4));
        for (let k = 0; k < thick; k++) {
            surf.setPx(fx, fy + k, k === 0 ? skinHi : (k === thick - 1 ? skinDark : skinMid));
        }
    }

    const out = (flipX ? crFlipSurfaceH(surf) : surf).toCanvas();
    crLruSet(crWildlifeLRU, key, out, 24);
    return out;
}

export function drawReefWildlifeActors(time, getReaction, registerHitbox) {
    const lm = getReefLandmarks(pw, ph);
    const light = isLightMode;

    // 1. TRANQUIL GLIDING GREEN SEA TURTLE (upper lagoon cruiser — clickable!)
    const turReact = getReaction('reef_turtle', time);
    const span = pw + 110;
    const rawT = (time * 0.0085) % (span * 2);
    const turDir = rawT < span ? 1 : -1;
    let turX = Math.round(turDir > 0 ? (rawT - 55) : (span * 2 - rawT - 55));
    let turY = Math.round(ph * 0.21 + Math.sin(time * 0.00075) * 14);
    let turStroke = Math.floor((time * 0.0022) % 3);
    if (turReact) {
        const tp = turReact.progress;
        turY -= Math.round(Math.sin(tp * Math.PI) * 14);
        turX += Math.round(turDir * crEaseOutQuad(tp) * 26);
        turStroke = Math.floor((time * 0.0075) % 3);
        if (tp < 0.7) {
            const bx = turX - turDir * 20;
            const by = turY + Math.round(Math.sin(time * 0.02) * 3);
            pRect(bx, by, 2, 2, 'rgba(208, 248, 255, 0.58)');
            pRect(bx - turDir * 5, by - 3, 1, 1, '#ecfeff');
        }
    }
    if (turX > -30 && turX < pw + 30) {
        const turSp = getBakedSeaTurtle(turStroke, turDir < 0, light);
        if (turSp && ctx && typeof ctx.drawImage === 'function') {
            ctx.drawImage(turSp, turX - 22, turY - 11);
        } else {
            pRect(turX - 12, turY - 5, 24, 10, '#2d6e58');
        }
        registerHitbox('reef_turtle', turX - 22, turY - 11, turX + 22, turY + 11, 2);
    }

    // 2. IRIDESCENT SCALLOPED GIANT TRIDACNA CLAM (clickable!)
    const clamReact = getReaction('reef_clam', time);
    let clamOpenStep = Math.sin(time * 0.0018) > 0.25 ? 2 : (Math.sin(time * 0.0018) > -0.35 ? 1 : 0);
    let clamFlash = false;
    if (clamReact) {
        const cp = clamReact.progress;
        if (cp < 0.22) {
            clamOpenStep = 0;
        } else {
            clamOpenStep = 2;
            clamFlash = cp < 0.65;
            for (let b = 0; b < 4; b++) {
                const bt = Math.max(0, Math.min(1, (cp - 0.22) / 0.78));
                const bx = Math.round(lm.clamX + (b - 1.5) * 4 + Math.sin(bt * 8 + b) * 3);
                const by = Math.round(lm.clamY - 10 - bt * (26 + b * 6));
                pRect(bx, by, 2, 2, `rgba(254, 240, 138, ${((1 - bt) * 0.85).toFixed(2)})`);
                pRect(bx, by, 1, 1, '#ffffff');
            }
        }
    }
    pRect(lm.clamX - 14, lm.clamY + 1, 28, 3, 'rgba(3, 10, 24, 0.46)');
    const clamSp = getBakedGiantClam(clamOpenStep, light, clamFlash);
    if (clamSp && ctx && typeof ctx.drawImage === 'function') {
        ctx.drawImage(clamSp, lm.clamX - 22, lm.clamY - 27);
    } else {
        pRect(lm.clamX - 10, lm.clamY - 8, 20, 8, '#375c78');
    }
    registerHitbox('reef_clam', lm.clamX - 18, lm.clamY - 24, lm.clamX + 18, lm.clamY + 4, 2);

    // 3. REALISTIC NATURALISTIC DEEP-REEF OCTOPUS (exact test hitbox at octX!)
    const octX = lm.octX;
    const floorY = lm.octFloorY;
    const octReact = getReaction('reef_octopus', time);

    let pose = 'idle';
    let jetY = 0;
    let crouch = 0;
    let camoRipple = false;

    if (octReact) {
        const p = octReact.progress;
        camoRipple = p < 0.34;
        if (p < 0.14) {
            pose = 'crouch';
            crouch = Math.round(crEaseOutQuad(p / 0.14) * 3);
        } else if (p < 0.48) {
            pose = 'jet';
            jetY = -Math.round(crEaseOutQuad((p - 0.14) / 0.34) * 30);
        } else if (p < 0.92) {
            pose = 'idle';
            jetY = -Math.round((1 - crEaseInOutQuad((p - 0.48) / 0.44)) * 30);
        }
        if (p >= 0.14 && p < 0.82) {
            const inkT = (p - 0.14) / 0.68;
            const alpha = ((1 - inkT) * 0.74).toFixed(2);
            const inkDark = `rgba(10, 14, 30, ${alpha})`;
            const inkMid = `rgba(22, 22, 52, ${(Number(alpha) * 0.82).toFixed(2)})`;
            const spread = Math.round(inkT * 24);
            const puffs = [
                [-10 - spread * 0.8, -10 - inkT * 8, 7, 5, inkDark],
                [2 + spread * 0.5, -14 - inkT * 12, 8, 6, inkMid],
                [-14 - spread * 0.5, -5 - inkT * 3, 6, 4, inkMid],
                [8 + spread * 0.9, -7 - inkT * 5, 6, 4, inkDark],
                [0, -9 - inkT * 16, 5, 4, inkMid],
            ];
            puffs.forEach(([ox, oy, rx, ry, col]) => {
                pRect(Math.round(octX + ox - rx), Math.round(floorY + oy - ry * 0.6), Math.round(rx * 2), Math.round(ry * 1.2), col);
                pRect(Math.round(octX + ox - rx * 0.7), Math.round(floorY + oy - ry), Math.round(rx * 1.4), Math.round(ry * 2), col);
            });
        }
    }

    const baseY = floorY + crouch + jetY;
    const waveStep = Math.floor((time * 0.0020) % 3);
    const blink = pose !== 'jet' && (time % 5800) > 5640;
    const periodicCamo = ((time % 15000) / 15000) > 0.55 && ((time % 15000) / 15000) < 0.72;

    if (pose !== 'jet') {
        pRect(octX - 24, floorY + 1, 48, 3, 'rgba(3, 8, 22, 0.44)');
    }
    const octSp = getBakedReefOctopus(pose, waveStep, light, blink, camoRipple || periodicCamo);
    if (octSp && ctx && typeof ctx.drawImage === 'function') {
        ctx.drawImage(octSp, octX - 36, baseY - 42);
    } else {
        pRect(octX - 16, baseY - 26, 32, 24, '#be123c');
    }
    registerHitbox('reef_octopus', octX - 28, baseY - 36, octX + 28, baseY + 6, 3);

    // 4. ORGANIC BUBBLE-TIP SEA ANEMONE ROSETTE & PAIR OF OCELLARIS CLOWNFISH (clickable!)
    const anemX = lm.anemX;
    const anemY = lm.anemY;
    const anemReact = getReaction('reef_anemone', time);
    const sw = Math.sin(time * 0.0022);
    const hideCurl = anemReact && anemReact.progress < 0.24 ? 1 : 0;

    pRect(anemX - 12, anemY + 1, 24, 2, 'rgba(3, 10, 22, 0.44)');
    pRect(anemX - 10, anemY - 2, 20, 3, light ? '#5e1439' : '#3a0a29');
    pRect(anemX - 8, anemY - 5, 16, 4, light ? '#8c2254' : '#5e1441');
    pRect(anemX - 6, anemY - 6, 12, 2, light ? '#b5346e' : '#851e59');

    const tentSpecs = [
        { u: -1.0, len: 10, back: true },
        { u: -0.78, len: 13, back: true },
        { u: -0.52, len: 15, back: true },
        { u: -0.22, len: 16, back: true },
        { u: 0.14, len: 16, back: true },
        { u: 0.48, len: 15, back: true },
        { u: 0.78, len: 13, back: true },
        { u: 1.0, len: 10, back: true },
        { u: -0.68, len: 11, back: false },
        { u: -0.18, len: 12, back: false },
        { u: 0.36, len: 12, back: false },
        { u: 0.80, len: 10, back: false },
    ];
    const colStemBack = light ? '#99255a' : '#701549';
    const colStemMid = light ? '#cf3e7c' : '#a82268';
    const colBulb = light ? '#f484b4' : '#ec4899';
    const colTip = light ? '#ffe4f0' : '#fbcfe8';

    for (let ti = 0; ti < tentSpecs.length; ti++) {
        const ts = tentSpecs[ti];
        const effLen = Math.max(5, Math.round(ts.len * (hideCurl ? 0.52 : 1.0)));
        const baseX = anemX + Math.round(ts.u * 7);
        const baseY0 = anemY - (ts.back ? 5 : 3);
        const fanReach = ts.u * (hideCurl ? 2.5 : 8.8);
        const swayAmp = (hideCurl ? 0.4 : 2.1) * Math.sin(time * 0.0024 + ti * 0.85);
        let tipX = baseX;
        let tipY = baseY0 - effLen;
        for (let s = 0; s <= effLen; s++) {
            const p = s / Math.max(1, effLen);
            const curveX = baseX + fanReach * Math.pow(p, 1.35) + (swayAmp + sw * 0.9) * Math.pow(p, 1.2);
            const curveY = baseY0 - s + Math.abs(ts.u) * Math.pow(p, 2.1) * 3.0;
            tipX = Math.round(curveX);
            tipY = Math.round(curveY);
            pRect(tipX, tipY, p < 0.45 ? 2 : 1, 1, ts.back ? colStemBack : colStemMid);
        }
        pRect(tipX - 1, tipY - 1, 3, 2, colBulb);
        pRect(tipX, tipY - 1, 1, 1, colTip);
    }

    let cfX = anemX + 2;
    let cfY = anemY - 10;
    let cfDir = 1;
    let cfHide = false;
    if (anemReact) {
        const ap = anemReact.progress;
        if (ap < 0.22) {
            cfHide = true;
        } else if (ap < 0.88) {
            const loopU = (ap - 0.22) / 0.66;
            cfX = anemX + Math.round(Math.sin(loopU * Math.PI * 2) * 16);
            cfY = anemY - 12 - Math.round(Math.sin(loopU * Math.PI) * 13);
            cfDir = Math.cos(loopU * Math.PI * 2) >= 0 ? 1 : -1;
            pRect(cfX - cfDir * 9, cfY, 2, 2, 'rgba(220, 248, 255, 0.72)');
        }
    } else {
        const drift = Math.sin(time * 0.0014);
        cfX += Math.round(drift * 6);
        cfY += Math.round(Math.cos(time * 0.0021) * 2);
        cfDir = Math.cos(time * 0.0014) >= 0 ? 1 : -1;
    }

    if (!cfHide) {
        const beat = Math.floor((time * 0.008) % 2);
        const cfSp = getBakedClownfish(beat, cfDir < 0, light);
        if (cfSp && ctx && typeof ctx.drawImage === 'function') {
            ctx.drawImage(cfSp, cfX - 9, cfY - 6);
            const mateX = anemX - cfDir * 7 + Math.round(Math.cos(time * 0.0017) * 3);
            const mateY = anemY - 7 + Math.round(Math.sin(time * 0.0025) * 1.5);
            const mateSp = getBakedClownfish(1 - beat, cfDir >= 0, light);
            ctx.drawImage(mateSp, mateX - 7, mateY - 5, 14, 10);
        } else {
            pRect(cfX - 6, cfY - 3, 12, 6, '#f97316');
        }
    }

    registerHitbox('reef_anemone', anemX - 18, anemY - 22, anemX + 19, anemY + 4, 2);
}

// ============================================================================
// BÖLÜM SONU: SANATSAL MERCAN LAGÜNÜ & POST-APOKALİPTİK BATIK ATLANTİS MOTORU
// ============================================================================
