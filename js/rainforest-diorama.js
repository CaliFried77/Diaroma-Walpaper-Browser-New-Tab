import { canvas, ctx, pw, ph, pRect } from './07-habitat-state.js';
import { isLightMode } from './01-core-ui.js';
import { getGroundY } from './habitat-geometry.js';
import { getLiveWeatherState } from './03-weather.js';
import { hash2i } from './pixel-shaders.js';

/* RAINFOREST DIORAMA (v6) — Immersive Deep Amazon Canopy Sanctuary & Stepped Basalt Waterfall
   - 100% lush multi-plane rainforest cathedral backdrop from top to riverbank — ZERO open sky
     slabs, ZERO cartoon moss-mound dome, and ZERO 45-degree diagonal water-slide!
   - True gravity-obeying 3-tier cascading waterfall over stratified wet basalt cliff ledges
     draped in overhanging moss cushions & ferns:
       Tier 1: High split vertical veil waterfall -> broad horizontal mossy Upper Lagoon
       Tier 2: Horizontal pool overflow -> twin stepped vertical boulder falls -> Lower Plunge Pool
       Tier 3: Shallow boulder-strewn jungle stream & sparkling riffles -> gentle emerald river mouth
   - Sculptural rainforest trees with organically curved gnarled boughs, draped vine curtains,
     sculpted Nepenthes amphora pitcher plants, wild banana groves, palms, and tree ferns.
   - Pre-baked artisan wildlife & carnivorous plants (100% grounded, zero floating elements):
       1. Hanging Banana-Eating Capuchin Monkey (48x46, curved tail-wrapped swing & peel)
       2. Hero Animated Venus Flytrap (34x26 pre-baked rosette with crimson jaws & hovering fly)
       3. Winged Blinking Fireflies (distinct fluttering wing pairs + dark body + pulsing lantern)
       4. Toco Toucan (34x28), Three-Toed Sloth (40x28), Red-Eyed Tree Frog (22x15 on Alocasia),
          Iridescent Blue Morpho (20x15 on curved Hibiscus), and Spotted Rainforest Ocelot (48x28). */

// ============================================================================
// BÖLÜM BAŞI: HIZLI UINT32ARRAY MOTORU, GÜRÜLTÜ LUT & LRU ÖNBELLEK (RF_ ÖNEKİ)
// ============================================================================

const RF_NOISE_SIZE = 256;
const RF_NOISE_MASK = RF_NOISE_SIZE - 1;
const RF_NOISE_LUT = new Float32Array(RF_NOISE_SIZE * RF_NOISE_SIZE);
for (let ny = 0; ny < RF_NOISE_SIZE; ny++) {
    for (let nx = 0; nx < RF_NOISE_SIZE; nx++) {
        RF_NOISE_LUT[(ny << 8) | nx] = hash2i(nx * 13 + 31, ny * 19 + 47);
    }
}

function rfFastNoise(x, y) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const x0 = xi & RF_NOISE_MASK;
    const y0 = yi & RF_NOISE_MASK;
    const x1 = (x0 + 1) & RF_NOISE_MASK;
    const y1 = (y0 + 1) & RF_NOISE_MASK;
    const r0 = y0 << 8;
    const r1 = y1 << 8;
    const n00 = RF_NOISE_LUT[r0 | x0];
    const n10 = RF_NOISE_LUT[r0 | x1];
    const n01 = RF_NOISE_LUT[r1 | x0];
    const n11 = RF_NOISE_LUT[r1 | x1];
    return (n00 + (n10 - n00) * u) * (1 - v) + (n01 + (n11 - n01) * u) * v;
}

function rfFastFbm(x, y) {
    return (
        rfFastNoise(x, y) * 0.5714 +
        rfFastNoise(x * 2.05 + 13.7, y * 2.05 + 23.1) * 0.2857 +
        rfFastNoise(x * 4.09 + 41.3, y * 4.09 + 11.9) * 0.1429
    );
}

function rfRandInt(a, b, mod) {
    return Math.floor(hash2i(a * 17 + 11, b * 29 + 5) * mod) % mod;
}

function rfHexToU32(hex, alpha = 255) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return ((alpha & 255) << 24) | (b << 16) | (g << 8) | r;
}

function rfRampToU32(arr) {
    const out = new Uint32Array(arr.length);
    for (let i = 0; i < arr.length; i++) out[i] = rfHexToU32(arr[i]);
    return out;
}

function rfRgbaToU32(r, g, b, aFloat) {
    const aa = Math.max(0, Math.min(255, Math.round(aFloat * 255)));
    return (aa << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255);
}

function rfCreateSurface(w, h) {
    const data = new Uint32Array(w * h);
    const setPx = (x, y, u32) => {
        const ix = x | 0;
        const iy = y | 0;
        if (ix >= 0 && ix < w && iy >= 0 && iy < h) {
            data[iy * w + ix] = u32;
        }
    };
    const fillRect = (x, y, rw, rh, u32) => {
        const rx = Math.round(x);
        const ry = Math.round(y);
        const wAbs = Math.round(rw);
        const hAbs = Math.round(rh);
        const x0 = Math.max(0, wAbs >= 0 ? rx : rx + wAbs);
        const x1 = Math.min(w, wAbs >= 0 ? rx + wAbs : rx);
        const y0 = Math.max(0, hAbs >= 0 ? ry : ry + hAbs);
        const y1 = Math.min(h, hAbs >= 0 ? ry + hAbs : ry);
        for (let py = y0; py < y1; py++) {
            const row = py * w;
            for (let px = x0; px < x1; px++) data[row + px] = u32;
        }
    };
    const blendRect = (x, y, rw, rh, sr, sg, sb, sa) => {
        if (sa <= 0.002) return;
        const x0 = Math.max(0, Math.round(x));
        const y0 = Math.max(0, Math.round(y));
        const x1 = Math.min(w, Math.round(x) + Math.round(rw));
        const y1 = Math.min(h, Math.round(y) + Math.round(rh));
        const inv = 1 - sa;
        for (let py = y0; py < y1; py++) {
            const row = py * w;
            for (let px = x0; px < x1; px++) {
                const dst = data[row + px];
                const da = (dst >>> 24) & 255;
                if (da === 0) {
                    data[row + px] = rfRgbaToU32(sr, sg, sb, sa);
                } else {
                    const dr = dst & 255;
                    const dg = (dst >>> 8) & 255;
                    const db = (dst >>> 16) & 255;
                    const nr = Math.round(sr * sa + dr * inv);
                    const ng = Math.round(sg * sa + dg * inv);
                    const nb = Math.round(sb * sa + db * inv);
                    const na = Math.min(255, Math.round(da + (255 - da) * sa));
                    data[row + px] = (na << 24) | (nb << 16) | (ng << 8) | nr;
                }
            }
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
    return { w, h, data, setPx, fillRect, blendRect, toCanvas };
}

function rfLruGet(map, key) {
    if (!map.has(key)) return undefined;
    const val = map.get(key);
    map.delete(key);
    map.set(key, val);
    return val;
}

function rfLruSet(map, key, val, maxEntries) {
    if (map.has(key)) map.delete(key);
    map.set(key, val);
    while (map.size > maxEntries) {
        const oldest = map.keys().next().value;
        map.delete(oldest);
    }
}

function rfPaintDisk(surf, cx, cy, rx, ry, colU32) {
    const x0 = Math.max(0, Math.floor(cx - rx));
    const x1 = Math.min(surf.w - 1, Math.ceil(cx + rx));
    const y0 = Math.max(0, Math.floor(cy - ry));
    const y1 = Math.min(surf.h - 1, Math.ceil(cy + ry));
    const invRx = 1 / Math.max(0.5, rx);
    const invRy = 1 / Math.max(0.5, ry);
    for (let y = y0; y <= y1; y++) {
        const ny = (y - cy) * invRy;
        const ny2 = ny * ny;
        const row = y * surf.w;
        for (let x = x0; x <= x1; x++) {
            const nx = (x - cx) * invRx;
            if (nx * nx + ny2 <= 1.0) surf.data[row + x] = colU32;
        }
    }
}

function rfPaintCapsule(surf, x0, y0, x1, y1, rStart, rEnd, colU32) {
    const dist = Math.max(1, Math.hypot(x1 - x0, y1 - y0));
    const steps = Math.ceil(dist * 1.9);
    for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = x0 + (x1 - x0) * t;
        const y = y0 + (y1 - y0) * t;
        const r = rStart + (rEnd - rStart) * t;
        rfPaintDisk(surf, x, y, r, r, colU32);
    }
}

function rfFlipSurfaceH(surf) {
    const out = rfCreateSurface(surf.w, surf.h);
    const w = surf.w;
    for (let y = 0; y < surf.h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
            out.data[row + (w - 1 - x)] = surf.data[row + x];
        }
    }
    return out;
}

// ============================================================================
// BÖLÜM BAŞI: DERİN ORMAN PALETLERİ, HAVA DURUMU & GEOMETRİ
// ============================================================================

export const RAINFOREST_PALETTE = Object.freeze({
    day: {
        skyClear: ['#17443b', '#225d4c', '#32785b', '#4d966c', '#76b87c'],
        skyPartly: ['#143d36', '#1e5446', '#2d6e55', '#468a65', '#6aa875'],
        skyOvercast: ['#123431', '#1a4941', '#275f50', '#3a765e', '#568d70'],
        skyRain: ['#0f292a', '#163937', '#204d46', '#2e6155', '#437566'],
        // Deep misty forest planes (rich atmospheric depth — cool emerald haze!)
        deepCanopy: ['#0a2220', '#10312c', '#18443a', '#245c4b', '#38785d'],
        midCanopy: ['#0d2622', '#153a30', '#20523e', '#32724b', '#4f9658', '#79bd66'],
        // Hero foreground lush emerald foliage
        foliage: ['#08191c', '#102e2c', '#1a4c3b', '#2c7046', '#4c994f', '#82c85e'],
        palmLeaf: ['#0c2424', '#153e35', '#226243', '#3b884e', '#6ab55a'],
        bananaLeaf: ['#102e23', '#1c4d30', '#2f743a', '#4ea045', '#82c956'],
        bark: ['#1a1216', '#2d1e20', '#462f2c', '#66463a', '#8b654f'],
        farBark: ['#143430', '#1d453d', '#28584c'],
        earth: ['#150f0d', '#271c16', '#3d2b20', '#563e2e', '#705540'],
        // Wet basalt cliff strata (distinct cool dark slate stone vs lush green moss!)
        stone: ['#111c22', '#1d2e36', '#2d454f', '#44626c', '#698991'],
        waterDeep: '#072a33',
        waterMid: '#0d4a54',
        waterLight: '#1c7c85',
        waterFoam: '#e6fbf8',
        mistRgb: '192, 238, 218',
        biolum: ['#14b8a6', '#5eead4', '#ccfbf1'],
    },
    night: {
        skyClear: ['#040d15', '#071822', '#0c2630', '#133741', '#1c4952'],
        skyPartly: ['#040d15', '#071822', '#0c2530', '#123640', '#1a464f'],
        skyOvercast: ['#030a11', '#06141d', '#0a202a', '#102f39', '#173e47'],
        skyRain: ['#02080e', '#051018', '#091a24', '#0e2731', '#14353e'],
        deepCanopy: ['#030b12', '#07151f', '#0c222c', '#13333e', '#1c464f'],
        midCanopy: ['#040f17', '#091c26', '#102e38', '#19454b', '#26615e', '#3a8277'],
        foliage: ['#040d15', '#091c26', '#113039', '#1b4b4d', '#2b6c63', '#46947f'],
        palmLeaf: ['#051118', '#0b222b', '#133940', '#1f5856', '#358072'],
        bananaLeaf: ['#051419', '#0c282b', '#17413f', '#266254', '#3f8c6e'],
        bark: ['#0d0b14', '#181524', '#272136', '#3a324a', '#534763'],
        farBark: ['#081721', '#0e2330', '#153240'],
        earth: ['#09080e', '#14111b', '#201b29', '#2f273a', '#42384e'],
        // Wet moonlit dark basalt cliff strata
        stone: ['#091119', '#12202d', '#1d3242', '#2d4b5d', '#476b7d'],
        waterDeep: '#04121b',
        waterMid: '#072130',
        waterLight: '#103c4e',
        waterFoam: '#a7f3d0',
        mistRgb: '78, 182, 180',
        biolum: ['#0d9488', '#2dd4bf', '#99f6e4'],
    },
});

const RF_PAL_U32 = { day: {}, night: {} };
['day', 'night'].forEach((k) => {
    const p = RAINFOREST_PALETTE[k];
    RF_PAL_U32[k] = {
        deepCanopy: rfRampToU32(p.deepCanopy),
        midCanopy: rfRampToU32(p.midCanopy),
        foliage: rfRampToU32(p.foliage),
        palmLeaf: rfRampToU32(p.palmLeaf),
        bananaLeaf: rfRampToU32(p.bananaLeaf),
        bark: rfRampToU32(p.bark),
        farBark: rfRampToU32(p.farBark),
        earth: rfRampToU32(p.earth),
        stone: rfRampToU32(p.stone),
        biolum: rfRampToU32(p.biolum),
        waterDeep: rfHexToU32(p.waterDeep),
        waterMid: rfHexToU32(p.waterMid),
        waterLight: rfHexToU32(p.waterLight),
    };
});

export function getRainforestPalette(light = isLightMode) {
    return light ? RAINFOREST_PALETTE.day : RAINFOREST_PALETTE.night;
}

export function getRainforestWeatherMode() {
    try {
        const wx = getLiveWeatherState();
        if (!wx || !wx.active) return 'partly';
        if (wx.snow > 0.08) return 'rain';
        if (wx.rain > 0.08 || wx.storm) return 'rain';
        if (wx.cloudCover >= 0.72) return 'overcast';
        if (wx.cloudCover >= 0.24) return 'partly';
        return 'clear';
    } catch {
        return 'partly';
    }
}

export function getRainforestSkyStops(light = isLightMode, mode = getRainforestWeatherMode()) {
    const pal = getRainforestPalette(light);
    if (mode === 'rain') return pal.skyRain;
    if (mode === 'overcast') return pal.skyOvercast;
    if (mode === 'clear') return pal.skyClear;
    return pal.skyPartly;
}

export function getRainforestWaterlineY(height = ph) {
    return Math.round(height * 0.818);
}

export function getRainforestWind(x, time) {
    const mode = getRainforestWeatherMode();
    const gust = mode === 'rain' ? 1.48 : (mode === 'overcast' ? 1.10 : 0.84);
    return (Math.sin(time * 0.0014 + x * 0.017) * 0.72 + Math.sin(time * 0.0029 + x * 0.043) * 0.28) * gust;
}

/** Real branch perch anchors matching painted curved Kapok & Cecropia boughs (100% grounded!). */
export function getRainforestPerchSpots(width = pw, height = ph) {
    return [
        { x: Math.round(width * 0.105), y: Math.round(height * 0.36) + 25, dir: 1 },
        { x: Math.round(width * 0.175), y: Math.round(height * 0.36) + 23, dir: 1 },
        { x: Math.round(width * 0.735), y: Math.round(height * 0.280), dir: -1 },
        { x: Math.round(width * 0.845), y: Math.round(height * 0.34) + 15, dir: -1 },
    ];
}

/**
 * Unified 4-step gravity-obeying rainforest cliff & waterfall geometry (ZERO dark bottom ramp!):
 *  Tier 1: High split vertical veil (x=0.548, y=0.215->0.415) -> Pool 1 (Upper Lagoon, y=0.415)
 *  Tier 2: Mid-upper vertical veil (x=0.492, y=0.420->0.535) -> Pool 2 (Middle Terrace Pool, y=0.535)
 *  Tier 3: Mid-lower vertical veil (x=0.456, y=0.540->0.658) -> Pool 3 (Lower Cliff Basin, y=0.658)
 *  Tier 4: Final wide twin mossy rock cascades (x=0.482 & 0.524, y=0.665->waterlineY) -> River!
 */
function getWaterfallMetrics(width, height) {
    const waterlineY = getRainforestWaterlineY(height);
    const tier1X = Math.round(width * 0.548);
    const tier1Y0 = Math.round(height * 0.215);
    const upperLagoonY = Math.round(height * 0.415);
    const upperLagoonL = Math.round(width * 0.472);
    const upperLagoonR = Math.round(width * 0.592);

    const tier2aX = Math.round(width * 0.492);
    const midShelfY = Math.round(height * 0.535);
    const midPoolL = Math.round(width * 0.436);
    const midPoolR = Math.round(width * 0.538);

    const tier2bX = Math.round(width * 0.456);
    const lowPoolY = Math.round(height * 0.658);
    const lowPoolL = Math.round(width * 0.424);
    const lowPoolR = Math.round(width * 0.556);

    const tier4MainX = Math.round(width * 0.484);
    const tier4SideX = Math.round(width * 0.526);
    const mouthX = Math.round(width * 0.496);
    const mouthHalfW = Math.max(22, Math.round(width * 0.056));
    return {
        waterlineY,
        tier1X, tier1Y0,
        upperLagoonY, upperLagoonL, upperLagoonR,
        tier2aX, midShelfY, midPoolL, midPoolR,
        tier2bX, lowPoolY, lowPoolL, lowPoolR,
        tier4MainX, tier4SideX,
        mouthX, mouthHalfW,
    };
}

export function drawRainforestCloudscape(_time) {
    // Intentionally empty: 100% lush dense rainforest canopy cathedral (zero bare sky/clouds!).
}

// ============================================================================
// BÖLÜM BAŞI: DERİN ORMAN ARKA PLANI, GERÇEK BAZALT KAYALIK ŞELALE & AĞAÇLAR
// ============================================================================

const rfStaticLRU = new Map();

function rfPaintOrganicCanopy(surf, cx, cy, rx, ry, ramp, seed, edgeRough = 0.22) {
    const sw = surf.w;
    const sh = surf.h;
    const data = surf.data;
    const maxI = ramp.length - 1;
    const x0 = Math.max(0, Math.floor(cx - rx - 4));
    const x1 = Math.min(sw - 1, Math.ceil(cx + rx + 4));
    const y0 = Math.max(0, Math.floor(cy - ry - 4));
    const y1 = Math.min(sh - 1, Math.ceil(cy + ry + 4));

    for (let y = y0; y <= y1; y++) {
        const ny = (y - cy) / Math.max(1, ry);
        const row = y * sw;
        for (let x = x0; x <= x1; x++) {
            const nx = (x - cx) / Math.max(1, rx);
            const lobe = rfFastFbm(x * 0.14 + seed * 0.37, y * 0.17 + seed * 0.21);
            const dist = nx * nx + ny * ny * 1.12 + (lobe - 0.5) * (edgeRough * 2.2);
            if (dist > 0.96) continue;

            // Clustered painterly pixel leaf highlights (upper-left sun lighting + deep under-canopy shade)
            const cl = rfFastNoise(x * 0.34 + seed, y * 0.34 + seed * 0.7);
            const shade = -nx * 0.26 - ny * 0.68 + (cl - 0.44) * 0.56 + (1 - dist) * 0.16;
            let idx = Math.max(0, Math.min(maxI, Math.floor((shade + 0.56) * (maxI * 0.78))));
            if (ny > 0.46) idx = Math.min(idx, 1);
            data[row + x] = ramp[idx];
        }
    }
}

function rfPaintBezierLimb(surf, x0, y0, cx, cy, x1, y1, rStart, rEnd, barkRamp, mossRamp, seed) {
    const estLen = Math.hypot(cx - x0, cy - y0) + Math.hypot(x1 - cx, y1 - cy);
    const steps = Math.max(12, Math.ceil(estLen * 2.4));
    const sw = surf.w;
    const sh = surf.h;
    const data = surf.data;
    const maxB = barkRamp.length - 1;

    for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const inv = 1 - t;
        const px = inv * inv * x0 + 2 * inv * t * cx + t * t * x1;
        const py = inv * inv * y0 + 2 * inv * t * cy + t * t * y1;

        let tx = 2 * inv * (cx - x0) + 2 * t * (x1 - cx);
        let ty = 2 * inv * (cy - y0) + 2 * t * (y1 - cy);
        const tLen = Math.hypot(tx, ty) || 1;
        tx /= tLen;
        ty /= tLen;
        const nx = -ty;
        const ny = tx;

        const r = rStart + (rEnd - rStart) * Math.pow(t, 0.86);
        const halfSamples = Math.max(1, Math.ceil(r * 2.3));
        for (let k = -halfSamples; k <= halfSamples; k++) {
            const u = k / halfSamples;
            const d = u * r;
            const ix = Math.round(px + nx * d);
            const iy = Math.round(py + ny * d);
            if (ix < 0 || ix >= sw || iy < 0 || iy >= sh) continue;

            const sunDot = (nx * -0.56 + ny * -0.82) * u;
            const n = rfFastNoise(ix * 0.40 + seed * 0.3, iy * 0.18 + seed * 0.1);
            const lit = 0.44 + sunDot * 0.48 + (n - 0.46) * 0.48;
            const bi = Math.max(0, Math.min(maxB, Math.floor(lit * (maxB + 0.9))));
            let col = barkRamp[bi];

            if (mossRamp && ((sunDot > 0.48 && n > 0.54) || (t < 0.28 && sunDot > 0.16 && n > 0.60))) {
                col = mossRamp[Math.min(mossRamp.length - 1, sunDot > 0.56 ? 4 : 3)];
            }
            data[iy * sw + ix] = col;
        }
    }
}

function rfPaintJungleVine(surf, x0, y0, cx, cy, x1, y1, rBase, uPal, style, light, seed) {
    const f = uPal.foliage;
    const span = Math.max(12, Math.round(Math.hypot(x1 - x0, y1 - y0)));
    const accent = style === 'passionflower'
        ? { c1: rfHexToU32(light ? '#e11d48' : '#881337'), c2: rfHexToU32(light ? '#fb923c' : '#b45309'), c3: rfHexToU32(light ? '#fef08a' : '#ca8a04') }
        : style === 'orchid_vine'
            ? { c1: rfHexToU32(light ? '#c026d3' : '#701a75'), c2: rfHexToU32(light ? '#f472b6' : '#9d174d'), c3: rfHexToU32(light ? '#fdf2f8' : '#d8b4fe') }
            : style === 'biolum_moss'
                ? { c1: uPal.biolum[0], c2: uPal.biolum[1], c3: uPal.biolum[2] }
                : null;

    const strands = style === 'biolum_moss' ? 1 : 2;
    for (let s = 0; s < strands; s++) {
        const freq = s === 0 ? 3.4 : 2.2;
        const phase = seed * 0.31 + s * Math.PI * 0.88;
        const startI = s === 0 ? 6 : 16;
        const endI = s === 0 ? span - 6 : Math.round(span * 0.78);
        for (let i = startI; i < endI; i++) {
            const t = i / span;
            const inv = 1 - t;
            const bx = inv * inv * x0 + 2 * inv * t * cx + t * t * x1;
            const by = inv * inv * y0 + 2 * inv * t * cy + t * t * y1;
            const wave = Math.sin(t * Math.PI * freq + phase);
            const wrap = Math.cos(t * Math.PI * freq + phase);
            const vx = Math.round(bx + wave * (rBase * (0.78 - s * 0.12) * (1 - t * 0.25)));
            const vy = Math.round(by);

            surf.setPx(vx, vy, wrap > -0.2 ? f[1] : f[0]);
            if (i % 3 === 0 && wrap > -0.3) {
                const side = wave >= 0 ? 1 : -1;
                const xStart = side > 0 ? vx + 1 : vx - 3;
                surf.fillRect(xStart, vy, 3, 2, f[2]);
                surf.fillRect(xStart + (side > 0 ? 0 : 1), vy - 1, 2, 1, f[4]);
                surf.setPx(side > 0 ? vx + 3 : vx - 3, vy - 1, f[5]);
                if (accent && (i + s * 3) % 8 === 0) {
                    const fx = vx + side * 2;
                    surf.setPx(fx, vy - 1, accent.c1);
                    surf.setPx(fx + side, vy - 1, accent.c2);
                    surf.setPx(fx, vy - 2, accent.c3);
                }
            }
        }
    }
}

/** Sculpted wet mossy river boulder with crisp faceted top highlight & ambient shadow. */
function rfPaintBoulder(surf, cx, baseY, rx, ry, uPal, seed, mossyTop = true) {
    const rk = uPal.stone;
    const f = uPal.foliage;
    surf.blendRect(cx - rx - 1, baseY, rx * 2 + 3, 2, 3, 10, 12, 0.45);
    for (let dy = -ry; dy <= 1; dy++) {
        const ny = (dy + ry * 0.10) / Math.max(1, ry);
        for (let dx = -rx; dx <= rx; dx++) {
            const nx = dx / Math.max(1, rx);
            const w = (rfFastNoise((cx + dx + seed) * 0.26, (baseY + dy) * 0.26) - 0.5) * 0.30;
            if (nx * nx + ny * ny * 1.18 + w > 0.94) continue;
            const n = rfFastNoise((cx + dx + seed) * 0.22, (baseY + dy) * 0.22);
            const lit = -nx * 0.46 - ny * 0.64 + n * 0.30;
            let ci = Math.max(0, Math.min(4, Math.floor((lit + 0.52) * 3.8)));
            if (dy >= 0) ci = Math.min(ci, 1);
            const col = (mossyTop && ny < -0.44 && n > 0.40) ? f[lit > 0.28 ? 4 : 3] : rk[ci];
            surf.setPx(cx + dx, baseY + dy, col);
        }
    }
}

/**
 * Paint a 100% GROUNDED, ORGANICALLY SLOPED NATURAL RAINFOREST CLIFF BUTTRESS extending ALL THE WAY
 * down to `waterlineY` (ZERO floating rock bottoms! ZERO razor-sharp vertical box walls! ZERO brick grid!).
 */
function rfPaintOrganicCliffOutcrop(surf, xL, xR, yTop, yBot, uPal, seed, mossCap = true, hangVines = true) {
    const rk = uPal.stone;
    const f = uPal.foliage;
    const sw = surf.w;
    const sh = surf.h;
    const w = Math.max(14, xR - xL);
    const h = Math.max(14, yBot - yTop);
    const flare = Math.min(26, Math.round(h * 0.26)); // natural mountain-shoulder base widening!

    const topArr = new Int16Array(sw);
    topArr.fill(sh);
    for (let x = Math.max(0, xL - flare); x <= Math.min(sw - 1, xR + flare); x++) {
        let localTop;
        if (x < xL) {
            const outT = (xL - x) / Math.max(1, flare);
            const curve = Math.pow(outT, 1.15);
            const cragStep = Math.sin(outT * Math.PI * 3.0 + seed) * 3.5;
            localTop = Math.round(yTop + curve * (h * 0.88) + cragStep);
        } else if (x > xR) {
            const outT = (x - xR) / Math.max(1, flare);
            const curve = Math.pow(outT, 1.15);
            const cragStep = Math.cos(outT * Math.PI * 3.0 + seed) * 3.5;
            localTop = Math.round(yTop + curve * (h * 0.88) + cragStep);
        } else {
            const nx = (x - xL) / w;
            const topWave = Math.sin(nx * Math.PI * 2.1 + seed) * 2.5 + (rfFastFbm(x * 0.12 + seed, 1.9) - 0.5) * 5.0;
            localTop = Math.round(yTop + topWave);
        }
        localTop = Math.max(0, localTop);
        topArr[x] = localTop;
        if (localTop >= yBot) continue;

        const nxFull = (x - (xL - flare)) / Math.max(1, w + flare * 2);
        for (let y = localTop; y <= Math.min(sh - 1, yBot); y++) {
            const dy = y - localTop;
            const ny = (y - yTop) / h;
            // Diagonal natural rock cleavage planes warped by FBM — ZERO horizontal bricks!
            const warp = (rfFastFbm(x * 0.085 + seed, y * 0.085 + seed * 0.7) - 0.5) * 9.5;
            const cragA = Math.sin((x * 0.13 + y * 0.21 + warp) * 0.85 + seed);
            const cragB = Math.cos((x * 0.19 - y * 0.15 + warp * 0.7) * 0.9 + seed * 1.3);
            const ridge = cragA * 0.58 + cragB * 0.42;
            const grain = rfFastNoise(x * 0.34 + seed, y * 0.34);

            const lightVal = 0.44 + ridge * 0.34 - (nxFull - 0.32) * 0.24 - ny * 0.20 + (grain - 0.5) * 0.16;
            let ci;
            if (ridge < -0.66) {
                ci = 0;
            } else if (lightVal > 0.64) {
                ci = 4;
            } else if (lightVal > 0.48) {
                ci = 3;
            } else if (lightVal > 0.31) {
                ci = 2;
            } else {
                ci = 1;
            }
            if (dy < 3) ci = Math.min(ci, 1);
            surf.setPx(x, y, rk[ci]);
        }
    }

    // 2. Sculpted overlapping natural boulder crags along the face
    const lobeCount = Math.max(4, Math.round(w / 16));
    for (let i = 0; i < lobeCount; i++) {
        const lx = Math.round(xL + 4 + ((i + 0.5) / lobeCount) * (w - 8) + (rfRandInt(i, seed + 5, 9) - 4));
        const ly = Math.round(yTop + 10 + rfRandInt(i, seed + 13, Math.max(8, Math.round(h * 0.68))));
        const lrx = 7 + rfRandInt(i, seed + 23, 6);
        const lry = 4 + rfRandInt(i, seed + 29, 4);
        if (ly - lry > topArr[Math.max(0, Math.min(sw - 1, lx))] + 2 && ly < yBot - 2) {
            rfPaintBoulder(surf, lx, ly, lrx, lry, uPal, seed + 100 + i * 7, (i & 1) === 0);
        }
    }

    // 3. Thick overhanging lush emerald moss cap & wild hanging fern/moss drapes!
    if (mossCap) {
        for (let x = Math.max(0, xL - flare + 2); x <= Math.min(sw - 1, xR + flare - 2); x++) {
            const localTop = topArr[x];
            if (localTop >= yBot - 4) continue;
            const mossThick = 2 + Math.round(rfFastNoise(x * 0.25 + seed * 2, 4.1) * 3.6);
            for (let my = -2; my <= mossThick; my++) {
                const py = localTop + my;
                if (py < 0 || py >= sh) continue;
                const col = my <= -1 ? f[5] : (my === 0 ? f[4] : (my < mossThick ? f[3] : f[1]));
                surf.setPx(x, py, col);
            }
            if (hangVines && rfRandInt(x, seed + 17, 8) === 0 && x >= xL && x <= xR) {
                const vLen = 6 + rfRandInt(x, seed + 31, 11);
                for (let vy = 1; vy <= vLen; vy++) {
                    const py = localTop + mossThick + vy;
                    if (py < yBot - 2) {
                        const vx = x + Math.round(Math.sin(vy * 0.4 + x) * 0.8);
                        surf.setPx(vx, py, vy < 4 ? f[3] : f[4]);
                        if (vy % 3 === 0) surf.setPx(vx + 1, py, f[2]);
                    }
                }
            }
        }
    }
}

/**
 * UNIFIED 4-TIER GROUNDED ORGANIC ROCK & SILKY WATERFALL SANCTUARY!
 * - EVERY single cliff tier extends 100% solidly down to `waterlineY` (ZERO floating bottom-right rock!)
 * - Sloping jagged rocky shoulders on both flanks (ZERO straight vertical box wall edges!)
 * - Tier 4 cascades down low mossy river rocks into the mirror river just like Tiers 1–3 (ZERO dark ramp!)
 */
function rfPaintRealBasaltWaterfallSanctuary(surf, width, height, uPal) {
    const wf = getWaterfallMetrics(width, height);
    const rk = uPal.stone;
    const f = uPal.foliage;

    // 1. TIER 1 HIGH CLIFF PEAK (rooted all the way down to waterlineY!)
    rfPaintOrganicCliffOutcrop(surf, wf.tier1X - 30, wf.tier1X + 22, wf.tier1Y0, wf.waterlineY, uPal, 701, true, true);
    // 2. TIER 2 UPPER-MID CLIFF TERRACE (widens smoothly across both sides, rooted ALL THE WAY to waterlineY!)
    rfPaintOrganicCliffOutcrop(surf, wf.upperLagoonL - 12, wf.upperLagoonR + 12, wf.upperLagoonY + 3, wf.waterlineY, uPal, 731, true, true);
    // 3. TIER 3 LOWER-MID CLIFF TERRACE (broad natural mountain base rooted ALL THE WAY to waterlineY!)
    rfPaintOrganicCliffOutcrop(surf, wf.midPoolL - 16, wf.upperLagoonR + 18, wf.midShelfY + 2, wf.waterlineY, uPal, 739, true, true);
    // 4. TIER 4 LOW RIVER-EDGE MOSSY BOULDER CLIFF STEP (y = lowPoolY+2 -> waterlineY, cradles final river cascade!)
    rfPaintOrganicCliffOutcrop(surf, wf.lowPoolL - 14, wf.lowPoolR + 16, wf.lowPoolY + 3, wf.waterlineY, uPal, 755, true, false);

    // 5. Deep wet dark rock grotto recesses directly behind ALL 4 vertical silky waterfall curtains!
    for (let y = wf.tier1Y0 + 1; y <= wf.upperLagoonY; y++) {
        const jit = Math.round((rfFastNoise(y * 0.24, 2.7) - 0.5) * 2);
        surf.fillRect(wf.tier1X - 10 + jit, y, 27, 1, rk[0]);
    }
    surf.fillRect(wf.tier2aX - 7, wf.upperLagoonY + 2, 16, wf.midShelfY - wf.upperLagoonY + 2, rk[0]);
    surf.fillRect(wf.tier2bX - 8, wf.midShelfY + 1, 18, wf.lowPoolY - wf.midShelfY + 2, rk[0]);
    surf.fillRect(wf.tier4MainX - 10, wf.lowPoolY + 2, 34, wf.waterlineY - wf.lowPoolY - 1, rk[0]);

    // 6. Top waterfall crest boulders & lush overhanging canopy framing Tier 1 (NO flat rectangular water top!)
    rfPaintBoulder(surf, wf.tier1X - 11, wf.tier1Y0 + 4, 7, 4, uPal, 705, true);
    rfPaintBoulder(surf, wf.tier1X + 7, wf.tier1Y0 + 5, 5, 3, uPal, 709, true); // splitting boulder between main & side curtain!
    rfPaintBoulder(surf, wf.tier1X + 20, wf.tier1Y0 + 5, 7, 4, uPal, 710, true);
    rfPaintOrganicCanopy(surf, wf.tier1X - 20, wf.tier1Y0 - 2, 22, 10, f, 711, 0.25);
    rfPaintOrganicCanopy(surf, wf.tier1X + 22, wf.tier1Y0 + 1, 20, 9, f, 713, 0.25);
    rfPaintOrganicCanopy(surf, wf.tier1X + 2, wf.tier1Y0 - 8, 28, 9, f, 719, 0.24);

    // 7. POOL 1 (Upper Lagoon, y = upperLagoonY) — cradled tightly inside mossy weir boulders!
    for (let dy = -1; dy <= 3; dy++) {
        const inset = Math.abs(dy - 1) * 2;
        const col = dy < 1 ? uPal.waterLight : uPal.waterMid;
        surf.fillRect(wf.upperLagoonL + inset, wf.upperLagoonY + dy, Math.max(8, (wf.upperLagoonR - wf.upperLagoonL) - inset * 2), 1, col);
    }
    rfPaintBoulder(surf, wf.upperLagoonR + 2, wf.upperLagoonY + 3, 9, 5, uPal, 743, true);
    rfPaintBoulder(surf, wf.upperLagoonL - 2, wf.upperLagoonY + 3, 8, 5, uPal, 747, true);
    rfPaintBoulder(surf, wf.tier2aX + 10, wf.upperLagoonY + 4, 6, 4, uPal, 751, true);

    // 8. POOL 2 (Middle Terrace Pool, y = midShelfY) — cradled inside rounded mossy boulders!
    for (let dy = -1; dy <= 3; dy++) {
        const inset = Math.abs(dy - 1) * 2;
        const col = dy < 1 ? uPal.waterLight : uPal.waterMid;
        surf.fillRect(wf.midPoolL + inset, wf.midShelfY + dy, Math.max(8, (wf.midPoolR - wf.midPoolL) - inset * 2), 1, col);
    }
    rfPaintBoulder(surf, wf.midPoolR + 2, wf.midShelfY + 3, 9, 5, uPal, 757, true);
    rfPaintBoulder(surf, wf.midPoolL - 2, wf.midShelfY + 3, 8, 5, uPal, 761, true);

    // 9. POOL 3 (Lower Cliff Basin, y = lowPoolY) — cradles Tier 3 splash & spills into Tier 4 twin cascades!
    for (let dy = -1; dy <= 4; dy++) {
        const inset = Math.abs(dy - 1) * 2;
        const col = dy < 1 ? uPal.waterLight : uPal.waterMid;
        surf.fillRect(wf.lowPoolL + inset, wf.lowPoolY + dy, Math.max(8, (wf.lowPoolR - wf.lowPoolL) - inset * 2), 1, col);
    }
    rfPaintBoulder(surf, wf.lowPoolL - 2, wf.lowPoolY + 3, 9, 5, uPal, 781, true);
    rfPaintBoulder(surf, wf.lowPoolR + 2, wf.lowPoolY + 3, 10, 5, uPal, 787, true);
    // Mossy wet splitting boulder right at Tier 4 lip separating main cascade & companion cascade!
    rfPaintBoulder(surf, Math.round((wf.tier4MainX + wf.tier4SideX) * 0.5) + 1, wf.lowPoolY + 6, 5, 4, uPal, 793, true);
    // Low shore boulders framing the final Tier 4 river-mouth splash cleanly!
    rfPaintBoulder(surf, wf.tier4MainX - 13, wf.waterlineY - 3, 9, 5, uPal, 791, true);
    rfPaintBoulder(surf, wf.tier4SideX + 10, wf.waterlineY - 3, 10, 5, uPal, 797, true);

    // 10. Grounded lush emerald cliffside fern & bush clusters softening the rocky terraces organically!
    rfPaintOrganicCanopy(surf, wf.upperLagoonR + 10, wf.upperLagoonY + 2, 15, 8, f, 763, 0.26);
    rfPaintOrganicCanopy(surf, wf.upperLagoonL - 10, wf.upperLagoonY + 3, 14, 8, f, 767, 0.26);
    rfPaintOrganicCanopy(surf, wf.midPoolR + 12, wf.midShelfY + 4, 15, 8, f, 771, 0.26);
    rfPaintOrganicCanopy(surf, wf.midPoolL - 12, wf.midShelfY + 4, 14, 8, f, 773, 0.26);
    rfPaintOrganicCanopy(surf, wf.lowPoolR + 12, wf.lowPoolY + 1, 15, 8, f, 775, 0.26);
    rfPaintOrganicCanopy(surf, wf.lowPoolL - 12, wf.lowPoolY + 2, 14, 8, f, 779, 0.26);
}

/**
 * Lush, Graceful S-Curved Tropical Coconut/Jungle Palm with textured ringed trunk, hanging coconuts
 * & 11 HUGE, dense, overlapping drooping feather fronds (ZERO skinny straight stick spider-palm!).
 */
function rfPaintPalmTree(surf, baseX, baseY, height, leanDir, uPal, seed) {
    const topX = Math.round(baseX + leanDir * Math.round(height * 0.34));
    const topY = baseY - height;
    const ctrlX = Math.round(baseX + leanDir * Math.round(height * 0.06));
    const ctrlY = baseY - Math.round(height * 0.58);

    // Sweeping curved trunk with flared fibrous root base
    rfPaintBezierLimb(surf, baseX, baseY + 3, ctrlX, ctrlY, topX, topY + 2, 4.5, 2.0, uPal.bark, uPal.foliage, seed);
    // Crisp curved palm-trunk ring scars every ~3px for unmistakable palm bark texture
    for (let i = 3; i < 24; i += 2) {
        const t = i / 25;
        const inv = 1 - t;
        const rx = Math.round(inv * inv * baseX + 2 * inv * t * ctrlX + t * t * topX);
        const ry = Math.round(inv * inv * (baseY + 3) + 2 * inv * t * ctrlY + t * t * (topY + 2));
        const r = Math.max(1, Math.round(3.8 * (1 - t * 0.5)));
        surf.fillRect(rx - r, ry, r * 2, 1, uPal.bark[0]);
        surf.fillRect(rx - r + 1, ry - 1, Math.max(1, r), 1, uPal.bark[4]);
    }

    const pl = uPal.palmLeaf;
    const drawFrond = (ang, len, droop, backLayer) => {
        const dxD = Math.cos(ang);
        const dyD = Math.sin(ang);
        for (let s = 1; s <= len; s++) {
            const t = s / len;
            const fx = Math.round(topX + dxD * s);
            const fy = Math.round(topY + dyD * s + t * t * droop);
            surf.setPx(fx, fy, backLayer ? pl[0] : pl[1]);
            // Dense drooping feathery leaflets hanging cleanly down from the arched rachis!
            if (s > 2 && s < len) {
                const pinLen = Math.max(2, Math.round(Math.sin(t * Math.PI) * (backLayer ? 5.5 : 6.8)));
                const baseCol = backLayer ? pl[1] : (t < 0.35 ? pl[2] : (t < 0.72 ? pl[3] : pl[4]));
                const hiCol = backLayer ? pl[2] : pl[4];
                // Upper narrow lip on sunlit side + lush drooping hanging pinnae below
                surf.setPx(fx, fy - 1, hiCol);
                for (let p = 1; p <= pinLen; p++) {
                    const slant = p > 2 ? Math.sign(dxD || leanDir) : 0;
                    const pCol = p === pinLen ? pl[0] : (p <= 2 ? hiCol : baseCol);
                    surf.setPx(fx + slant, fy + p, pCol);
                }
            }
        }
    };

    // Back deep-shaded fronds for lush silhouette fullness
    drawFrond(-2.85, 27, 13, true);
    drawFrond(-2.20, 29, 12, true);
    drawFrond(-0.92, 29, 12, true);
    drawFrond(-0.25, 27, 13, true);
    drawFrond(0.32, 22, 14, true);

    // 3 plump clustered tropical coconuts nestled snugly right under the palm crown!
    rfPaintDisk(surf, topX - 2, topY + 3, 2.2, 2.2, uPal.bark[1]);
    rfPaintDisk(surf, topX + 2, topY + 3, 2.2, 2.2, uPal.bark[2]);
    rfPaintDisk(surf, topX, topY + 5, 2.2, 2.0, uPal.bark[1]);
    surf.setPx(topX - 2, topY + 2, uPal.bark[4]);
    surf.setPx(topX + 2, topY + 2, uPal.bark[4]);

    // Foreground bright arching layered palm fronds!
    drawFrond(-2.55, 32, 15, false);
    drawFrond(-1.82, 30, 12, false);
    drawFrond(-1.32, 28, 11, false);
    drawFrond(-0.62, 32, 15, false);
    drawFrond(0.05, 28, 16, false);
    drawFrond(2.75, 24, 15, false);
}

/** Lush Grounded Multi-Stem Wild Banana Clump with 7 huge glossy arched emerald paddle leaves! */
function rfPaintWildBananaTree(surf, baseX, baseY, height, leanDir, uPal, light, seed) {
    const topX = Math.round(baseX + leanDir * 5);
    const topY = baseY - height;
    const bl = uPal.bananaLeaf;
    // Broad lush multi-stalk banana base (2 overlapping sturdy green pseudostems!)
    rfPaintBezierLimb(surf, baseX, baseY + 2, baseX + leanDir * 3, baseY - Math.round(height * 0.5), topX, topY, 4.4, 2.6, bl, null, seed);
    rfPaintBezierLimb(surf, baseX - leanDir * 5, baseY + 2, baseX - leanDir * 4, baseY - Math.round(height * 0.35), baseX - leanDir * 6, baseY - Math.round(height * 0.65), 3.0, 1.8, bl, null, seed + 5);

    const leaves = [
        { ang: -2.75, len: 25, w: 4.8 },
        { ang: -2.28, len: 28, w: 5.2 },
        { ang: -1.72, len: 26, w: 5.0 },
        { ang: -1.15, len: 27, w: 5.2 },
        { ang: -0.62, len: 26, w: 5.0 },
        { ang: -0.10, len: 23, w: 4.6 },
        { ang: 0.35, len: 19, w: 4.0 },
    ];
    leaves.forEach((lf, idx) => {
        const dxD = Math.cos(lf.ang);
        const dyD = Math.sin(lf.ang);
        for (let s = 1; s <= lf.len; s++) {
            const t = s / lf.len;
            const fx = Math.round(topX + dxD * s);
            const fy = Math.round(topY + dyD * s + t * t * 10.5);
            const halfW = Math.max(1, Math.round(Math.sin(t * Math.PI) * lf.w));
            if (s > 6 && s < lf.len - 4 && (s + idx) % 8 === 0) continue; // natural wind-split notch
            for (let dw = -halfW; dw <= halfW; dw++) {
                const col = dw < -1 ? bl[4] : (dw === 0 ? bl[1] : (dw > halfW - 1 ? bl[0] : bl[2]));
                surf.setPx(fx, fy + dw, col);
            }
        }
    });

    // Hanging curved ripe banana bunch + deep burgundy blossom bell nestled right under the leaf crown!
    const bx = topX + leanDir * 5;
    const by = topY + 6;
    surf.fillRect(bx, by - 4, 1, 9, bl[1]);
    surf.fillRect(bx - 2, by, 5, 2, rfHexToU32(light ? '#eab308' : '#856719'));
    surf.fillRect(bx - 1, by + 1, 4, 2, rfHexToU32(light ? '#fde047' : '#a8872b'));
    surf.fillRect(bx - 1, by + 5, 2, 3, rfHexToU32(light ? '#881337' : '#4a0f22'));
}

/** Lush Ground-Hugging Giant Rainforest Fern Mound (replaces spindly stick tree ferns!). */
function rfPaintTreeFern(surf, baseX, baseY, height, uPal, seed) {
    const f = uPal.foliage;
    surf.blendRect(baseX - 14, baseY, 29, 2, 3, 12, 10, 0.44);
    rfPaintOrganicCanopy(surf, baseX, baseY - 4, 11, 5, new Uint32Array([f[0], f[1], f[2]]), seed, 0.26);
    const frondSpecs = [-2.78, -2.35, -1.90, -1.45, -1.00, -0.58, -0.22];
    frondSpecs.forEach((ang, idx) => {
        const len = Math.round(height * 0.55) + (idx % 2) * 5;
        for (let s = 1; s <= len; s++) {
            const t = s / len;
            const fx = Math.round(baseX + Math.cos(ang) * s);
            const fy = Math.round(baseY - 3 + Math.sin(ang) * s + t * t * 9.5);
            surf.setPx(fx, fy, f[1]);
            if (s > 1 && s % 2 === 0 && s < len) {
                const pin = Math.max(1, Math.round(Math.sin(t * Math.PI) * 3.8));
                for (let p = -pin; p <= pin; p++) {
                    surf.setPx(fx, fy + p, p < 0 ? (t > 0.5 ? f[5] : f[4]) : f[3]);
                }
            }
        }
    });
}

/** Sculptural Strangler Fig / Banyan Tree with descending aerial roots gripping soil. */
function rfPaintBanyanTree(surf, baseX, baseY, height, baseW, leanDir, uPal, light, seed) {
    const topY = baseY - height;
    const forkY = topY + Math.round(height * 0.34);
    const forkX = Math.round(baseX + leanDir * 8);
    const rBase = Math.max(4.6, baseW * 0.54);
    const backF = new Uint32Array([uPal.foliage[0], uPal.foliage[1], uPal.foliage[2], uPal.foliage[3]]);

    rfPaintOrganicCanopy(surf, forkX - 24, topY + 12, 32, 15, backF, seed + 3, 0.20);
    rfPaintOrganicCanopy(surf, forkX + 24, topY + 10, 34, 15, backF, seed + 7, 0.20);

    const midX = baseX + leanDir * 10;
    const midY = baseY - Math.round((baseY - forkY) * 0.50);
    rfPaintBezierLimb(surf, baseX, baseY + 2, midX, midY, forkX, forkY, rBase, rBase * 0.58, uPal.bark, uPal.foliage, seed + 11);
    [-1, 1].forEach((side, idx) => {
        const startX = forkX + side * (11 + idx * 4);
        const startY = forkY + 3;
        const endX = baseX + side * (11 + idx * 5);
        rfPaintBezierLimb(surf, startX, startY, (startX + endX) * 0.5 + side * 4, (startY + baseY) * 0.5, endX, baseY + 2, 1.6, 2.2, uPal.bark, uPal.foliage, seed + 19 + idx);
    });
    rfPaintJungleVine(surf, baseX, baseY - 4, midX, midY, forkX, forkY + 4, rBase, uPal, 'orchid_vine', light, seed + 29);

    rfPaintBezierLimb(surf, forkX, forkY + 2, forkX - 18, topY + 20, forkX - 36, topY + 12, rBase * 0.45, 1.3, uPal.bark, uPal.foliage, seed + 31);
    rfPaintBezierLimb(surf, forkX, forkY + 2, forkX + 18, topY + 18, forkX + 36, topY + 10, rBase * 0.45, 1.3, uPal.bark, uPal.foliage, seed + 37);

    // Rich enveloping Banyan leaf crown covering the upper fork cleanly (ZERO bare V-slingshot!)
    rfPaintOrganicCanopy(surf, forkX - 24, topY + 14, 34, 16, uPal.foliage, seed + 41, 0.21);
    rfPaintOrganicCanopy(surf, forkX + 24, topY + 13, 36, 16, uPal.foliage, seed + 43, 0.21);
    rfPaintOrganicCanopy(surf, forkX, topY + 6, 38, 17, uPal.foliage, seed + 47, 0.20);
}

/** Hero Kapok / Ceiba Giant with flaring mossy buttress roots, vines & organically arching boughs! */
function rfPaintHeroKapokTree(surf, baseX, baseY, height, baseW, leanDir, boughs, uPal, light, vineStyle, seed) {
    const topY = baseY - height;
    const forkY = topY + Math.round(height * 0.28);
    const forkX = Math.round(baseX + leanDir * 11);
    const rx = Math.round(height * 0.46);
    const ry = Math.round(height * 0.20);
    const rBase = Math.max(5.8, baseW * 0.58);
    const backFoliage = new Uint32Array([uPal.foliage[0], uPal.foliage[1], uPal.foliage[2], uPal.foliage[3]]);

    rfPaintOrganicCanopy(surf, forkX - Math.round(rx * 0.56), topY + 14, Math.round(rx * 0.82), Math.round(ry * 0.86), backFoliage, seed + 3, 0.19);
    rfPaintOrganicCanopy(surf, forkX + Math.round(rx * 0.60), topY + 13, Math.round(rx * 0.86), Math.round(ry * 0.85), backFoliage, seed + 7, 0.19);

    surf.blendRect(baseX - baseW - 12, baseY - 1, (baseW + 12) * 2, 3, 4, 12, 10, 0.55);
    rfPaintBezierLimb(surf, baseX - 2, baseY - 18, baseX - 11, baseY - 4, baseX - Math.round(baseW * 1.55), baseY + 3, rBase * 0.72, 2.1, uPal.bark, uPal.foliage, seed + 11);
    rfPaintBezierLimb(surf, baseX + 2, baseY - 18, baseX + 11, baseY - 4, baseX + Math.round(baseW * 1.55), baseY + 3, rBase * 0.72, 2.1, uPal.bark, uPal.foliage, seed + 17);
    rfPaintBezierLimb(surf, baseX, baseY - 12, baseX + leanDir * 4, baseY - 2, baseX + leanDir * 8, baseY + 3, rBase * 0.56, 1.8, uPal.bark, uPal.foliage, seed + 19);

    const midCtrlX = baseX + leanDir * 13;
    const midCtrlY = baseY - Math.round((baseY - forkY) * 0.48);
    rfPaintBezierLimb(surf, baseX, baseY + 2, midCtrlX, midCtrlY, forkX, forkY, rBase, rBase * 0.58, uPal.bark, uPal.foliage, seed + 23);

    rfPaintJungleVine(surf, baseX, baseY - 4, midCtrlX, midCtrlY, forkX, forkY + 4, rBase, uPal, vineStyle, light, seed + 29);

    // Organically arching gnarled wildlife boughs (NO rigid 90-degree rulers!)
    if (Array.isArray(boughs)) {
        boughs.forEach((bg, bIdx) => {
            const goingRight = bg.x > baseX;
            const attachY = Math.max(forkY + 6, Math.min(baseY - 24, bg.y + 16));
            const tA = Math.max(0.05, Math.min(0.95, (baseY - attachY) / Math.max(1, baseY - forkY)));
            const invA = 1 - tA;
            const attachX = Math.round(invA * invA * baseX + 2 * invA * tA * midCtrlX + tA * tA * forkX);
            const ctrlPX = Math.round(attachX + (bg.x - attachX) * 0.46);
            const ctrlPY = Math.round(bg.y - 3); // natural organic upward arch!
            const ext = bg.ext !== undefined ? bg.ext : 18;
            const endX = bg.x + (goingRight ? ext : -ext);
            const endY = bg.y + (bg.drop || 3);
            rfPaintBezierLimb(surf, attachX, attachY, ctrlPX, ctrlPY, endX, endY, Math.min(4.6, rBase * 0.52), 1.6, uPal.bark, uPal.foliage, seed + 41 + bIdx * 5);
            // Natural upturned leafy sub-fork near tip
            const forkOff = goingRight ? -8 : 8;
            rfPaintBezierLimb(surf, endX + forkOff, endY - 1, endX + forkOff * 0.3, endY - 6, endX + (goingRight ? 4 : -4), endY - 10, 1.8, 0.9, uPal.bark, uPal.foliage, seed + 45 + bIdx * 5);
            if (!bg.bareTip) {
                rfPaintOrganicCanopy(surf, endX + (goingRight ? 5 : -5), endY - 5, 14, 7, uPal.foliage, seed + 47 + bIdx * 5, 0.24);
                rfPaintOrganicCanopy(surf, endX + forkOff * 0.5, endY - 10, 10, 5, uPal.foliage, seed + 51 + bIdx * 5, 0.25);
            }
        });
    }

    rfPaintBezierLimb(surf, forkX, forkY + 2, forkX + leanDir * 6, topY + 18, forkX + leanDir * 9, topY + 4, rBase * 0.54, 1.3, uPal.bark, uPal.foliage, seed + 31);
    rfPaintBezierLimb(surf, forkX - 1, forkY + 6, forkX - Math.round(rx * 0.36), topY + 22, forkX - Math.round(rx * 0.72), topY + 12, rBase * 0.44, 1.1, uPal.bark, uPal.foliage, seed + 37);
    rfPaintBezierLimb(surf, forkX + 1, forkY + 6, forkX + Math.round(rx * 0.38), topY + 20, forkX + Math.round(rx * 0.74), topY + 10, rBase * 0.44, 1.1, uPal.bark, uPal.foliage, seed + 39);

    rfPaintOrganicCanopy(surf, forkX - Math.round(rx * 0.58), topY + 16, Math.round(rx * 0.88), Math.round(ry * 0.92), uPal.foliage, seed + 53, 0.19);
    rfPaintOrganicCanopy(surf, forkX + Math.round(rx * 0.60), topY + 15, Math.round(rx * 0.90), Math.round(ry * 0.90), uPal.foliage, seed + 59, 0.19);
    rfPaintOrganicCanopy(surf, forkX, topY + 7, Math.round(rx * 1.04), Math.round(ry * 1.05), uPal.foliage, seed + 67, 0.18);
    rfPaintOrganicCanopy(surf, forkX + leanDir * 8, topY - 6, Math.round(rx * 0.82), Math.round(ry * 0.78), uPal.foliage, seed + 73, 0.20);
}

/**
 * Sculpted curved Nepenthes Pitcher Plant (16x22 organic botanical amphora — ZERO red soda can!)
 * Hung cleanly via a curly leafy tendril directly anchored onto a liana arch.
 */
function rfPaintPitcherPlant(surf, anchorX, anchorY, tendrilLen, tiltDir, uPal, light) {
    const f = uPal.foliage;
    const pDark = rfHexToU32(light ? '#7f1d1d' : '#4c0519');
    const pMid = rfHexToU32(light ? '#be123c' : '#881337');
    const pSpot = rfHexToU32(light ? '#f43f5e' : '#be123c');
    const pJade = rfHexToU32(light ? '#65a30d' : '#1f634b');
    const pLip = rfHexToU32(light ? '#fb923c' : '#e879f9');
    const pHi = rfHexToU32(light ? '#fef08a' : '#f5d0fe');

    // Coiled descending tendril + small strap leaf attached right at liana anchor
    surf.fillRect(anchorX - 3, anchorY, 6, 2, f[3]);
    surf.setPx(anchorX - 2, anchorY - 1, f[4]);
    let tx = anchorX;
    for (let i = 0; i < tendrilLen; i++) {
        const t = i / Math.max(1, tendrilLen);
        tx = Math.round(anchorX + Math.sin(t * Math.PI * 1.4) * 2.2 * tiltDir);
        surf.setPx(tx, anchorY + i, i % 3 === 0 ? f[4] : f[2]);
    }
    const cx = tx + tiltDir;
    const topY = anchorY + tendrilLen;

    // Curly hook climbing into pitcher base
    surf.setPx(tx, topY, f[2]);
    surf.setPx(tx, topY + 1, f[2]);
    // Sculpted waisted amphora pitcher body (swollen belly, tapered neck, dappled crimson/jade!)
    for (let dy = 0; dy <= 11; dy++) {
        const ny = dy / 11;
        // Narrow rim neck -> curved waist -> plump nectar belly -> rounded base
        const halfW = ny < 0.25 ? 2.6 : (ny < 0.55 ? 2.1 + (ny - 0.25) * 3.8 : 3.2 * Math.sin((1 - (ny - 0.55) / 0.45) * Math.PI * 0.5 + 0.25));
        const x0 = Math.round(cx - halfW);
        const x1 = Math.round(cx + halfW);
        for (let px = x0; px <= x1; px++) {
            const side = (px - cx) / Math.max(1, halfW);
            const speckle = rfRandInt(px * 3, dy * 5, 5);
            let col;
            if (ny > 0.62) {
                col = side < -0.2 ? pJade : (speckle === 0 ? pSpot : pDark);
            } else {
                col = side < -0.35 ? pSpot : (speckle === 0 ? pJade : (side > 0.35 ? pDark : pMid));
            }
            surf.setPx(px, topY + dy, col);
        }
    }
    // Flared striped peristome collar lip + solidly hinged arched rain-hood lid (ZERO floating lid gap!)
    surf.fillRect(cx - 3, topY - 1, 7, 2, pLip);
    surf.setPx(cx - 2, topY - 1, pHi);
    surf.setPx(cx + 1, topY - 1, pDark);
    surf.fillRect(cx - 1, topY, 3, 1, pDark);
    // Solid neck hinge connecting back lip directly into curved rain-hood lid
    surf.fillRect(cx - 2 * tiltDir, topY - 3, 2, 2, pDark);
    surf.fillRect(cx - 3 + tiltDir, topY - 4, 6, 2, pMid);
    surf.fillRect(cx - 2 + tiltDir, topY - 4, 4, 1, pSpot);
}

function renderRainforestStaticToCanvas(width, height, light, mode) {
    const uPal = light ? RF_PAL_U32.day : RF_PAL_U32.night;
    const waterlineY = getRainforestWaterlineY(height);
    const surf = rfCreateSurface(width, height);
    const wf = getWaterfallMetrics(width, height);

    const pathYArr = new Int16Array(width);
    for (let x = 0; x < width; x++) pathYArr[x] = getGroundY(x, 'rainforest', width, height);
    const pathY = (x) => pathYArr[Math.max(0, Math.min(width - 1, Math.round(x)))];

    // 1. LAYER 0: DEEP MISTY EMERALD RAINFOREST ABYSS (ZERO OPEN SKY!)
    const lightGaps = [0.24, 0.45, 0.61, 0.76];
    const dc = uPal.deepCanopy;
    for (let y = 0; y < waterlineY; y++) {
        const ny = y / Math.max(1, waterlineY);
        const row = y * width;
        for (let x = 0; x < width; x++) {
            const nx = x / Math.max(1, width);
            const n = rfFastFbm(x * 0.055, y * 0.068);
            let gapGlow = 0;
            if (ny < 0.34) {
                for (let g = 0; g < lightGaps.length; g++) {
                    const dx = (nx - lightGaps[g]) * 9.0;
                    const dy = (ny - 0.12) * 4.8;
                    const d2 = dx * dx + dy * dy;
                    if (d2 < 1.0) gapGlow = Math.max(gapGlow, (1.0 - d2) * 0.85);
                }
            }
            const depthVal = (1 - ny) * 0.40 + n * 0.50 + gapGlow * 0.68;
            const ci = Math.max(0, Math.min(4, Math.floor(depthVal * 4.6)));
            surf.data[row + x] = dc[ci];
        }
    }

    // 2. LAYER 1: GROUNDED DISTANT EMERGENT JUNGLE TREES & CONTINUOUS UNDERSTORY (ZERO FLOATING GREEN BLOBS!)
    const farTrunks = [
        { x: 0.08, w: 9, lean: 5, crownY: 0.16, r: 36 },
        { x: 0.17, w: 7, lean: -4, crownY: 0.22, r: 32 },
        { x: 0.28, w: 10, lean: 5, crownY: 0.18, r: 38 },
        { x: 0.39, w: 8, lean: -4, crownY: 0.23, r: 34 },
        { x: 0.50, w: 10, lean: 3, crownY: 0.15, r: 40 },
        { x: 0.63, w: 9, lean: -5, crownY: 0.19, r: 38 },
        { x: 0.74, w: 8, lean: 4, crownY: 0.21, r: 34 },
        { x: 0.85, w: 11, lean: -5, crownY: 0.17, r: 38 },
        { x: 0.93, w: 9, lean: 4, crownY: 0.16, r: 36 },
    ];
    farTrunks.forEach((ft, idx) => {
        const tx = Math.round(width * ft.x);
        const topX = tx + ft.lean;
        const crownY = Math.round(height * ft.crownY);
        // Every distant canopy crown is visibly supported from the ground by its own misty trunk!
        rfPaintBezierLimb(surf, tx, waterlineY, tx + ft.lean * 0.5, Math.round((waterlineY + crownY) * 0.5), topX, crownY, ft.w * 0.62, ft.w * 0.36, uPal.farBark, null, 31 + idx * 17);
        rfPaintOrganicCanopy(surf, topX, crownY, ft.r, Math.round(ft.r * 0.48), uPal.deepCanopy, 100 + idx * 19, 0.23);
    });
    // Continuous grounded distant understory jungle hedge rising solidly from waterlineY across full width!
    for (let i = 0; i < 16; i++) {
        const cx = Math.round((i / 15) * width);
        const cy = Math.round(height * (0.64 + (i % 3) * 0.04));
        rfPaintOrganicCanopy(surf, cx, cy, 38 + (i % 4) * 6, 30 + (i % 2) * 8, uPal.midCanopy, 150 + i * 13, 0.24);
    }

    // Soft humid rainforest mist drifting between distant & midground planes
    const mistRgb = light ? [192, 238, 218] : [78, 182, 180];
    const mistCy = Math.round(height * 0.48);
    for (let dy = -30; dy <= 30; dy++) {
        const bell = Math.cos((dy / 30) * Math.PI * 0.5);
        const baseA = (light ? 0.16 : 0.08) * bell * bell;
        const py = mistCy + dy;
        if (py < 0 || py >= waterlineY) continue;
        for (let sx = 0; sx < width; sx += 4) {
            const w = 0.58 + 0.42 * rfFastNoise(sx * 0.035, py * 0.08);
            surf.blendRect(sx, py, 4, 1, mistRgb[0], mistRgb[1], mistRgb[2], baseA * w);
        }
    }

    // 3. LAYER 2: 100% GROUNDED 4-TIER ORGANIC ROCK & SILKY WATERFALL SANCTUARY!
    rfPaintRealBasaltWaterfallSanctuary(surf, width, height, uPal);

    // 4. LAYER 3: LUSH CURVED TROPICAL PALMS, BROAD WILD BANANA CLUMPS & GIANT FERN MOUNDS
    //    Positioned cleanly clear of the Monkey & Sloth branches (ZERO trunk-branch collisions!)
    rfPaintPalmTree(surf, Math.round(width * 0.245), pathY(Math.round(width * 0.245)), Math.round(height * 0.37), 1, uPal, 141);
    rfPaintWildBananaTree(surf, Math.round(width * 0.308), pathY(Math.round(width * 0.308)), Math.round(height * 0.20), -1, uPal, light, 151);
    rfPaintTreeFern(surf, Math.round(width * 0.335), pathY(Math.round(width * 0.335)), Math.round(height * 0.18), uPal, 163);
    rfPaintTreeFern(surf, Math.round(width * 0.655), pathY(Math.round(width * 0.655)), Math.round(height * 0.19), uPal, 173);
    rfPaintWildBananaTree(surf, Math.round(width * 0.688), pathY(Math.round(width * 0.688)), Math.round(height * 0.21), 1, uPal, light, 181);
    rfPaintPalmTree(surf, Math.round(width * 0.742), pathY(Math.round(width * 0.742)), Math.round(height * 0.34), -1, uPal, 193);

    // 5. LAYER 4: ASYMMETRIC HERO RAINFOREST GIANTS WITH ORGANICALLY ARCHING WILDLIFE BOUGHS!
    const toucanPerch = { x: Math.floor(width * 0.22) + 8, y: Math.floor(height * 0.36) + 22, ext: 18 };
    const rightLanternBough = { x: Math.round(width * 0.888), y: Math.round(height * 0.34) + 14, ext: 14, drop: 2 };

    rfPaintBanyanTree(surf, Math.round(width * 0.172), pathY(Math.round(width * 0.172)), Math.round(height * 0.56), 10, 1, uPal, light, 211);
    rfPaintHeroKapokTree(surf, Math.round(width * 0.052), pathY(Math.round(width * 0.052)), Math.round(height * 0.71), 15, 1, [toucanPerch], uPal, light, 'passionflower', 239);

    [0.095, 0.130, 0.195, 0.258].forEach((mf, mIdx) => {
        const mx = Math.round(width * mf);
        const my0 = toucanPerch.y + 3;
        const mLen = 7 + (mIdx % 3) * 4;
        for (let my = 0; my < mLen; my++) {
            surf.setPx(mx + (my > 4 ? (mIdx & 1 ? 1 : -1) : 0), my0 + my, my < 3 ? uPal.foliage[3] : uPal.foliage[4]);
        }
    });

    const cecropiaX = Math.round(width * 0.808);
    rfPaintHeroKapokTree(surf, cecropiaX, pathY(cecropiaX), Math.round(height * 0.63), 12, -1, [], uPal, light, 'orchid_vine', 313);
    rfPaintHeroKapokTree(surf, Math.round(width * 0.948), pathY(Math.round(width * 0.948)), Math.round(height * 0.73), 15, -1, [rightLanternBough], uPal, light, 'biolum_moss', 401);

    // EXPLICITLY PAINTED ORGANICALLY ARCHED MONKEY & SLOTH BOUGHS (originating cleanly INSIDE trunk — ZERO protruding stub!)
    const mkBranchX = Math.round(width * 0.650);
    const mkBranchY = Math.round(height * 0.278);
    rfPaintBezierLimb(surf, cecropiaX - 4, mkBranchY + 10, Math.round((cecropiaX + mkBranchX) * 0.5), mkBranchY - 4, mkBranchX - 22, mkBranchY + 3, 4.1, 1.6, uPal.bark, uPal.foliage, 331);
    rfPaintBezierLimb(surf, mkBranchX - 8, mkBranchY, mkBranchX - 15, mkBranchY - 6, mkBranchX - 24, mkBranchY - 9, 1.7, 0.9, uPal.bark, uPal.foliage, 335);
    rfPaintOrganicCanopy(surf, mkBranchX - 24, mkBranchY - 2, 13, 6, uPal.foliage, 337, 0.24);
    rfPaintOrganicCanopy(surf, mkBranchX - 16, mkBranchY - 8, 9, 5, uPal.foliage, 341, 0.24);

    const slBranchX = Math.floor(width * 0.78) - 4;
    const slBranchY = Math.floor(height * 0.34) + 20;
    rfPaintBezierLimb(surf, cecropiaX - 1, slBranchY + 5, Math.round((cecropiaX + slBranchX) * 0.5), slBranchY - 2, slBranchX - 24, slBranchY + 2, 3.8, 1.5, uPal.bark, uPal.foliage, 347);
    rfPaintOrganicCanopy(surf, slBranchX - 26, slBranchY - 1, 10, 5, uPal.foliage, 353, 0.24);

    // 6. LAYER 5: ASYMMETRIC LUSH OVERHEAD CANOPY CATHEDRAL & DRAPED VINES + NEPENTHES AMPHORAS!
    const topClusters = [
        { x: 0.02, y: 7, rx: 52, ry: 21 },
        { x: 0.14, y: 5, rx: 46, ry: 18 },
        { x: 0.27, y: 2, rx: 32, ry: 12 },
        { x: 0.39, y: 4, rx: 40, ry: 15 },
        { x: 0.53, y: 1, rx: 34, ry: 12 },
        { x: 0.67, y: 4, rx: 42, ry: 16 },
        { x: 0.81, y: 6, rx: 48, ry: 18 },
        { x: 0.95, y: 8, rx: 50, ry: 20 },
    ];
    topClusters.forEach((c, idx) => {
        rfPaintOrganicCanopy(surf, Math.round(width * c.x), c.y, c.rx, c.ry, uPal.foliage, 501 + idx * 17, 0.23);
    });

    // Asymmetric draped natural woody lianas with lush hanging philodendron leaves (NO symmetric smiley strings!)
    const lianaDrapeSpecs = [
        { x0: Math.round(width * 0.04), y0: 14, cx: Math.round(width * 0.19), cy: Math.round(height * 0.21), x1: Math.round(width * 0.34), y1: 6 },
        { x0: Math.round(width * 0.62), y0: 4, cx: Math.round(width * 0.77), cy: Math.round(height * 0.16), x1: Math.round(width * 0.95), y1: 15 },
        { x0: Math.round(width * 0.78), y0: 10, cx: Math.round(width * 0.88), cy: Math.round(height * 0.24), x1: Math.round(width * 0.98), y1: 16 },
    ];
    lianaDrapeSpecs.forEach((ln, idx) => {
        rfPaintBezierLimb(surf, ln.x0, ln.y0, ln.cx, ln.cy, ln.x1, ln.y1, 1.7, 1.2, uPal.bark, uPal.foliage, 611 + idx * 9);
        for (let k = 1; k <= 9; k++) {
            const t = k / 10;
            const inv = 1 - t;
            const lx = Math.round(inv * inv * ln.x0 + 2 * inv * t * ln.cx + t * t * ln.x1);
            const ly = Math.round(inv * inv * ln.y0 + 2 * inv * t * ln.cy + t * t * ln.y1);
            // Heart-shaped hanging vine leaves
            surf.fillRect(lx - 1, ly + 1, 3, 2, uPal.foliage[2]);
            surf.fillRect(lx - 1, ly + 2, 2, 2, uPal.foliage[3]);
            surf.setPx(lx, ly + 4, uPal.foliage[4]);
            if (k % 4 === 0) surf.setPx(lx + 1, ly + 2, rfHexToU32(light ? '#f472b6' : '#5eead4'));
        }
    });

    // Sculpted curved Nepenthes Pitcher Plants anchored cleanly onto the draped lianas!
    const lianaPt = (ln, t) => {
        const inv = 1 - t;
        return {
            x: Math.round(inv * inv * ln.x0 + 2 * inv * t * ln.cx + t * t * ln.x1),
            y: Math.round(inv * inv * ln.y0 + 2 * inv * t * ln.cy + t * t * ln.y1),
        };
    };
    const pLeft = lianaPt(lianaDrapeSpecs[0], 0.58);
    const pRight = lianaPt(lianaDrapeSpecs[1], 0.42);
    rfPaintPitcherPlant(surf, pLeft.x, pLeft.y, 10, 1, uPal, light);
    rfPaintPitcherPlant(surf, pRight.x, pRight.y, 11, -1, uPal, light);

    // 7. FALLEN MOSSY RAINFOREST LOG & 4 BIOLUMINESCENT FUNGI CLUSTERS
    const logX = Math.round(width * 0.22);
    const logY = pathY(logX);
    surf.blendRect(logX - 16, logY, 32, 3, 4, 10, 10, 0.48);
    surf.fillRect(logX - 15, logY - 4, 30, 5, uPal.bark[1]);
    surf.fillRect(logX - 14, logY - 5, 28, 3, uPal.bark[2]);
    surf.fillRect(logX - 12, logY - 5, 22, 1, uPal.bark[4]);
    surf.fillRect(logX - 9, logY - 6, 9, 2, uPal.foliage[3]);
    surf.fillRect(logX - 7, logY - 7, 6, 1, uPal.foliage[4]);
    const paintFungiCluster = (fx, fy, violet = false) => {
        const mCol = light
            ? rfHexToU32(violet ? '#d946ef' : '#fb923c')
            : (violet ? rfHexToU32('#c084fc') : uPal.biolum[1]);
        const mHi = light
            ? rfHexToU32(violet ? '#f5d0fe' : '#fef08a')
            : (violet ? rfHexToU32('#f3e8ff') : uPal.biolum[2]);
        surf.fillRect(fx, fy - 3, 1, 3, uPal.stone[4]);
        surf.fillRect(fx - 2, fy - 4, 5, 2, mCol);
        surf.fillRect(fx - 1, fy - 5, 3, 1, mHi);
        surf.fillRect(fx + 4, fy - 2, 1, 2, uPal.stone[4]);
        surf.fillRect(fx + 3, fy - 3, 3, 1, mCol);
        surf.fillRect(fx - 4, fy - 2, 1, 2, uPal.stone[4]);
        surf.fillRect(fx - 5, fy - 3, 3, 1, mCol);
    };
    paintFungiCluster(logX + 5, logY - 5, false);
    paintFungiCluster(Math.round(width * 0.095), pathY(Math.round(width * 0.095)) - 1, true);
    paintFungiCluster(Math.round(width * 0.568), pathY(Math.round(width * 0.568)) - 1, false);
    paintFungiCluster(Math.round(width * 0.895), pathY(Math.round(width * 0.895)) - 1, true);

    // 8. ORGANIC UNDULATING MOSSY RIVERBANK WITH HANGING TURF, ROOTS & CLUSTERED RIVER STONES (NO flat ruler bar!)
    for (let x = 0; x < width; x++) {
        if (x >= wf.tier4MainX - 12 && x <= wf.tier4SideX + 9) continue;
        const gy = pathYArr[x];
        const waveEdge = Math.round(Math.sin(x * 0.065) * 1.4 + (rfFastNoise(x * 0.16, 2.3) - 0.5) * 2.2);
        const topY = gy + waveEdge;
        const turfN = rfFastNoise(x * 0.24, gy * 0.24);
        const lipHang = 2 + rfRandInt(x >> 1, 7, 4);

        // Thick overhanging emerald moss turf
        surf.fillRect(x, topY - 1, 1, 2, turfN > 0.56 ? uPal.foliage[5] : (turfN > 0.34 ? uPal.foliage[4] : uPal.foliage[3]));
        surf.fillRect(x, topY + 1, 1, lipHang, uPal.foliage[1]);
        surf.fillRect(x, topY + 1, 1, Math.max(1, lipHang - 1), turfN > 0.44 ? uPal.foliage[2] : uPal.foliage[1]);
        surf.fillRect(x, topY + 1 + lipHang, 1, 2, uPal.earth[0]);

        for (let py = topY + 3 + lipHang; py < waterlineY; py++) {
            const dWater = waterlineY - py;
            const n = rfFastNoise(x * 0.11, py * 0.26);
            const band = Math.sin(py * 0.48 + n * 2.4);
            let ei = dWater <= 2 ? 0 : (band > 0.42 ? 4 : (band > -0.05 ? 3 : (band > -0.55 ? 2 : 1)));
            if (dWater > 2 && rfRandInt(x, py, 14) === 0) ei = Math.max(0, ei - 1);
            surf.data[py * width + x] = uPal.earth[ei];
        }
    }

    // Naturally clustered mossy shore stones + Tier 4 waterfall confluence boulders framing the river edge seamlessly!
    rfPaintBoulder(surf, wf.tier4MainX - 13, waterlineY - 3, 9, 5, uPal, 791, true);
    rfPaintBoulder(surf, wf.tier4SideX + 10, waterlineY - 3, 10, 5, uPal, 797, true);
    const shoreBoulders = [
        { x: 0.08, rx: 7, ry: 4 }, { x: 0.125, rx: 5, ry: 3 }, { x: 0.265, rx: 6, ry: 3 },
        { x: 0.385, rx: 6, ry: 3 }, { x: 0.595, rx: 7, ry: 4 }, { x: 0.725, rx: 6, ry: 3 },
        { x: 0.855, rx: 8, ry: 4 }, { x: 0.915, rx: 6, ry: 3 },
    ];
    shoreBoulders.forEach((sb, idx) => {
        const bx = Math.round(width * sb.x);
        rfPaintBoulder(surf, bx, waterlineY - 2, sb.rx, sb.ry, uPal, 840 + idx * 11, true);
    });

    // Smooth emerald mirror river base
    surf.fillRect(0, waterlineY, width, height - waterlineY, uPal.waterDeep);
    return surf.toCanvas();
}

export function buildRainforestStaticScene(sCtx, width = pw, height = ph) {
    const mode = getRainforestWeatherMode();
    const key = `rf_v8|${width}|${height}|${isLightMode ? 1 : 0}|${mode}`;
    let cached = rfLruGet(rfStaticLRU, key);
    if (!cached) {
        cached = renderRainforestStaticToCanvas(width, height, isLightMode, mode);
        rfLruSet(rfStaticLRU, key, cached, 6);
    }
    sCtx.imageSmoothingEnabled = false;
    sCtx.drawImage(cached, 0, 0, width, height);
}

// ============================================================================
// BÖLÜM BAŞI: 3 KADEMELİ GERÇEKÇİ ŞELALE AKIŞI, IŞIK HÜZMELERİ & ATEŞBÖCEKLERİ
// ============================================================================

const rfGlowCache = new Map();

function getRfGlowCanvas(radius, rgb) {
    const key = `${radius}|${rgb.join(',')}`;
    if (rfGlowCache.has(key)) return rfGlowCache.get(key);
    const size = radius * 2 + 3;
    const mid = radius + 1;
    const surf = rfCreateSurface(size, size);
    const rings = [
        { r: radius, a: 0.06 },
        { r: Math.round(radius * 0.72), a: 0.11 },
        { r: Math.round(radius * 0.45), a: 0.18 },
        { r: Math.max(3, Math.round(radius * 0.25)), a: 0.28 },
    ];
    for (let i = 0; i < rings.length; i++) {
        const R = rings[i].r;
        const a = rings[i].a;
        for (let dy = -R; dy <= R; dy++) {
            const span = Math.round(Math.sqrt(Math.max(0, R * R - dy * dy)));
            if (span > 0) surf.blendRect(mid - span, mid + dy, span * 2 + 1, 1, rgb[0], rgb[1], rgb[2], a);
        }
    }
    const c = surf.toCanvas();
    rfGlowCache.set(key, c);
    return c;
}

function drawRfGlow(cx, cy, radius, rgb, alpha, flicker = 1.0) {
    const img = getRfGlowCanvas(radius, rgb);
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha * flicker));
    ctx.drawImage(img, Math.round(cx) - radius - 1, Math.round(cy) - radius - 1);
    ctx.globalAlpha = 1;
}

/** Draw a silky, painterly, gravity-obeying multi-ribbon pixel-art waterfall curtain! */
function drawVerticalWaterfallCurtain(cx, y0, y1, halfWTop, halfWBot, time, seed, pal) {
    const wDeep = isLightMode ? 'rgba(20, 128, 150, 0.72)' : 'rgba(12, 86, 114, 0.64)';
    const wBody = isLightMode ? 'rgba(42, 178, 196, 0.80)' : 'rgba(24, 134, 162, 0.68)';
    const wSilk = isLightMode ? 'rgba(162, 236, 246, 0.82)' : 'rgba(104, 212, 224, 0.70)';
    const foam = pal.waterFoam;
    const spanY = Math.max(1, y1 - y0);

    // Rounded organic crest lip emerging smoothly from rocky moss spout (ZERO harsh square top bar!)
    const crestW = Math.max(2, halfWTop - 1);
    pRect(cx - crestW, y0, crestW * 2 + 1, 1, wSilk);
    pRect(cx - halfWTop, y0 + 1, halfWTop * 2 + 1, 2, wBody);
    pRect(cx - crestW + 1, y0 + 1, Math.max(2, crestW * 2 - 1), 1, foam);

    // Smooth cascading water body with shaded edges and continuous flowing vertical silk streaks!
    for (let y = y0 + 3; y < y1; y++) {
        const prog = (y - y0) / spanY;
        const hw = Math.round(halfWTop + (halfWBot - halfWTop) * prog);
        pRect(cx - hw, y, hw * 2 + 1, 1, wDeep);
        if (hw > 1) pRect(cx - hw + 1, y, hw * 2 - 1, 1, wBody);
    }

    // Continuous vertical shimmering silk ribbons sliding downward smoothly (zero noisy checkerboard dots!)
    const laneCount = Math.max(2, halfWTop + 2);
    for (let l = 0; l < laneCount; l++) {
        const u = (l + 0.5) / laneCount;
        const laneX = Math.round(cx + (u - 0.5) * (halfWTop * 2 - 1));
        const speed = 0.030 + (l % 3) * 0.009;
        const streakLen = 5 + (l % 3) * 3;
        for (let seg = 0; seg < 3; seg++) {
            const p = ((time * speed * 0.032 + l * 0.27 + seg * 0.34 + seed * 0.13) % 1);
            const sy = Math.round(y0 + 2 + p * (spanY - streakLen - 2));
            const col = (seg === 0 && (l & 1) === 0) ? foam : wSilk;
            pRect(laneX, sy, 1, Math.min(streakLen, y1 - sy - 1), col);
        }
    }

    // Billowing frothy splash pillow at plunge impact + rising drifting waterfall vapor!
    const puffW = halfWBot + 3 + Math.round(Math.sin(time * 0.009 + seed) * 1.6);
    pRect(cx - puffW, y1 - 1, puffW * 2 + 1, 2, foam);
    pRect(cx - puffW + 2, y1 - 2, Math.max(3, puffW * 2 - 3), 1, wSilk);
    for (let m = 0; m < 3; m++) {
        const mp = ((time * 0.00056 + m * 0.33 + seed * 0.1) % 1);
        const mx = cx - halfWBot + m * Math.max(3, Math.round(halfWBot)) + Math.round(Math.sin(time * 0.003 + m + seed) * 2);
        const my = y1 - 2 - Math.round(mp * 10);
        pRect(mx, my, 4, 2, `rgba(${pal.mistRgb}, ${((1 - mp) * 0.26).toFixed(2)})`);
    }
}

/** Realistic animated winged rainforest fireflies with organic blink pulses! */
const rfFireflies = Array.from({ length: 18 }, (_, i) => ({
    xFrac: 0.08 + hash2i(i * 19 + 5, 73) * 0.84,
    yFrac: 0.24 + hash2i(i * 31 + 11, 41) * 0.48,
    rx: 10 + (i % 4) * 6,
    ry: 5 + (i % 3) * 4,
    spdX: 0.00055 + (i % 5) * 0.00014,
    spdY: 0.00085 + (i % 4) * 0.00018,
    blinkRate: 0.0018 + (i % 5) * 0.00045,
    phase: i * 1.67,
    isEmerald: i % 4 === 0,
}));

export function drawRainforestDynamicAtmosphere(time) {
    const pal = getRainforestPalette(isLightMode);
    const mode = getRainforestWeatherMode();
    const wf = getWaterfallMetrics(pw, ph);
    const waterlineY = wf.waterlineY;
    const isNightOrRain = !isLightMode || mode === 'rain' || mode === 'overcast';
    const wEdge = isLightMode ? 'rgba(42, 178, 196, 0.56)' : 'rgba(24, 134, 164, 0.46)';
    const wCore = isLightMode ? 'rgba(168, 236, 244, 0.78)' : 'rgba(104, 208, 220, 0.62)';
    const foam = pal.waterFoam;

    // 1. TIER 1: HIGH SPLIT VERTICAL WATERFALL CURTAINS -> POOL 1 (UPPER LAGOON)!
    drawVerticalWaterfallCurtain(wf.tier1X - 2, wf.tier1Y0 + 1, wf.upperLagoonY, 5, 7, time, 1.1, pal);
    drawVerticalWaterfallCurtain(wf.tier1X + 12, wf.tier1Y0 + 3, wf.upperLagoonY, 2, 3, time, 3.7, pal);

    // Animated calm horizontal shimmering ripples across Pool 1
    const lagW = wf.upperLagoonR - wf.upperLagoonL - 8;
    for (let r = 0; r < 5; r++) {
        const prog = ((r * 0.21 + time * 0.00028) % 1);
        const rx = Math.round(wf.upperLagoonR - 6 - prog * lagW);
        const ry = wf.upperLagoonY + (r % 2);
        pRect(rx, ry, 5 + (r % 2) * 3, 1, r % 2 === 0 ? wCore : wEdge);
    }

    // 2. TIER 2: MIDDLE-UPPER VERTICAL CURTAIN -> POOL 2!
    drawVerticalWaterfallCurtain(wf.tier2aX, wf.upperLagoonY + 2, wf.midShelfY, 4, 6, time, 5.3, pal);
    const midW = wf.midPoolR - wf.midPoolL - 8;
    for (let r = 0; r < 4; r++) {
        const prog = ((r * 0.24 + time * 0.00026) % 1);
        const rx = Math.round(wf.midPoolR - 5 - prog * midW);
        const ry = wf.midShelfY + (r % 2);
        pRect(rx, ry, 5 + (r % 2) * 2, 1, r % 2 === 0 ? wCore : wEdge);
    }

    // 3. TIER 3: MIDDLE-LOWER VERTICAL CURTAIN -> POOL 3!
    drawVerticalWaterfallCurtain(wf.tier2bX, wf.midShelfY + 2, wf.lowPoolY, 5, 7, time, 8.9, pal);
    const lowW = wf.lowPoolR - wf.lowPoolL - 8;
    for (let r = 0; r < 5; r++) {
        const prog = ((r * 0.22 + time * 0.00024) % 1);
        const rx = Math.round(wf.lowPoolL + 4 + prog * lowW);
        const ry = wf.lowPoolY + (r % 3);
        pRect(rx, ry, 6 + (r % 2) * 2, 1, r % 2 === 0 ? wCore : wEdge);
    }

    // 4. TIER 4: FINAL WIDE TWIN SILKY MOSSY-ROCK CASCADES INTO THE MIRROR RIVER (matches Tiers 1–3 seamlessly!)
    drawVerticalWaterfallCurtain(wf.tier4MainX, wf.lowPoolY + 2, waterlineY, 7, 9, time, 11.4, pal);
    drawVerticalWaterfallCurtain(wf.tier4SideX, wf.lowPoolY + 3, waterlineY, 3, 4, time, 14.2, pal);
    // Frothy turbulent confluence wake spreading gently across the river surface!
    const confWave = Math.round(Math.sin(time * 0.0065) * 2);
    pRect(wf.tier4MainX - 11 + confWave, waterlineY, 22, 1, wCore);
    pRect(wf.tier4SideX - 6 - confWave, waterlineY, 12, 1, wCore);
    pRect(wf.tier4MainX - 8, waterlineY - 1, 16, 1, foam);
    pRect(wf.tier4SideX - 4, waterlineY - 1, 8, 1, foam);

    // 4. HANGING WOVEN BAMBOO LANTERNS WITH LEAF-CAP ROOF ANCHORED BENEATH SOLID BOUGHS!
    const lanterns = [
        { lx: Math.round(pw * 0.145), ly: Math.round(ph * 0.36) + 23 },
        { lx: Math.round(pw * 0.888), ly: Math.round(ph * 0.34) + 15 },
    ];
    lanterns.forEach((lan, idx) => {
        const sway = Math.round(getRainforestWind(lan.lx, time) * 1.2);
        const cx = lan.lx + sway;
        const cy = lan.ly + 7;
        pRect(lan.lx, lan.ly - 3, 1, 4, '#2b1e19');
        pRect(cx, lan.ly, 1, 3, '#3b2820');
        if (isNightOrRain) {
            const lf = 0.88 + 0.12 * Math.sin(time * 0.011 + idx * 2.4);
            drawRfGlow(cx, cy, isLightMode ? 14 : 22, [251, 191, 36], isLightMode ? 0.36 : 0.88, lf);
        }
        pRect(cx - 2, cy - 4, 5, 1, '#3b2820');
        pRect(cx - 3, cy - 3, 7, 1, '#261a14');
        pRect(cx - 2, cy - 2, 5, 4, isNightOrRain ? '#f59e0b' : '#b47e42');
        pRect(cx - 1, cy - 1, 3, 2, isNightOrRain ? '#fde047' : '#f3d092');
        pRect(cx - 2, cy + 2, 5, 1, '#261a14');
        pRect(cx, cy + 3, 1, 2, '#92400e');
        if (isNightOrRain) pRect(cx, cy - 1, 1, 1, '#ffffff');
    });

    // 5. MULTI-CLUSTER BIOLUMINESCENT RAINFOREST MUSHROOMS AT NIGHT!
    if (!isLightMode) {
        const fungiSpots = [
            { x: Math.round(pw * 0.22) + 5, y: getGroundY(Math.round(pw * 0.22), 'rainforest', pw, ph) - 8, rgb: [45, 212, 191] },
            { x: Math.round(pw * 0.095), y: getGroundY(Math.round(pw * 0.095), 'rainforest', pw, ph) - 4, rgb: [192, 132, 252] },
            { x: Math.round(pw * 0.568), y: getGroundY(Math.round(pw * 0.568), 'rainforest', pw, ph) - 4, rgb: [45, 212, 191] },
            { x: Math.round(pw * 0.895), y: getGroundY(Math.round(pw * 0.895), 'rainforest', pw, ph) - 4, rgb: [192, 132, 252] },
        ];
        fungiSpots.forEach((fg, idx) => {
            drawRfGlow(fg.x, fg.y, 13, fg.rgb, 0.62, 0.82 + 0.18 * Math.sin(time * 0.0038 + idx * 1.5));
        });
    }

    // 6. FLOATING TROPICAL RIVER LILY PADS WITH LOTUS BLOOMS
    const lilies = [
        { x: Math.round(pw * 0.14), y: waterlineY + 12, r: 8, flower: true },
        { x: Math.round(pw * 0.29), y: waterlineY + 18, r: 6, flower: false },
        { x: Math.round(pw * 0.71), y: waterlineY + 13, r: 8, flower: true },
        { x: Math.round(pw * 0.86), y: waterlineY + 19, r: 6, flower: false },
    ];
    lilies.forEach((pad, idx) => {
        if (pad.y >= ph - 3) return;
        const bx = Math.round(pad.x + Math.sin(time * 0.0012 + idx * 1.7) * 1.2);
        const ry = Math.max(2, Math.round(pad.r * 0.44));
        pRect(bx - pad.r, pad.y + 1, pad.r * 2 + 1, ry, 'rgba(3, 14, 16, 0.36)');
        pRect(bx - pad.r, pad.y - ry + 1, pad.r * 2 + 1, ry * 2 - 1, pal.foliage[2]);
        pRect(bx - pad.r + 1, pad.y - ry + 1, pad.r * 2 - 2, ry, pal.foliage[4]);
        pRect(bx + pad.r - 2, pad.y, 3, 1, pal.waterMid);
        if (pad.flower) {
            pRect(bx - 2, pad.y - 2, 5, 2, isLightMode ? '#f472b6' : '#c084fc');
            pRect(bx - 1, pad.y - 3, 3, 2, isLightMode ? '#fdf2f8' : '#f3e8ff');
            pRect(bx, pad.y - 2, 1, 1, '#facc15');
        }
    });
}

/**
 * Foreground Volumetric Canopy Light Shafts (Golden Sunbeams Day / Silvery Moonbeams Night)
 * & Realistic Winged Blinking Fireflies drawn ABOVE foliage & waterfall!
 */
export function drawRainforestForegroundRaysAndFireflies(time) {
    const mode = getRainforestWeatherMode();
    const waterlineY = getRainforestWaterlineY(ph);

    const shaftOrigins = [0.21, 0.39, 0.56, 0.70];
    const shaftPower = mode === 'rain' ? 0.35 : (mode === 'overcast' ? 0.65 : 1.0);
    for (let s = 0; s < shaftOrigins.length; s++) {
        const pulse = (0.78 + 0.22 * Math.sin(time * 0.00075 + s * 1.9)) * shaftPower;
        const baseX = Math.round(pw * shaftOrigins[s] + Math.sin(time * 0.00035 + s * 1.5) * 5);
        const bw = 12 + (s % 2) * 6;
        for (let y = 14; y < waterlineY - 6; y += 2) {
            const prog = (y - 14) / Math.max(1, waterlineY - 20);
            const fade = Math.sin(Math.min(1, prog * 4.5) * Math.PI * 0.5) * (1 - prog * 0.64);
            const xShift = Math.round(y * 0.24);
            const spread = Math.round(bw + prog * 18);
            const outerA = (isLightMode ? 0.052 : 0.044) * pulse * fade;
            const innerA = (isLightMode ? 0.110 : 0.088) * pulse * fade;
            if (outerA < 0.005) continue;
            ctx.fillStyle = isLightMode
                ? `rgba(232, 250, 178, ${outerA.toFixed(3)})`
                : `rgba(125, 226, 240, ${outerA.toFixed(3)})`;
            ctx.fillRect(baseX + xShift - 4, y, spread + 8, 2);
            ctx.fillStyle = isLightMode
                ? `rgba(254, 249, 195, ${innerA.toFixed(3)})`
                : `rgba(204, 251, 255, ${innerA.toFixed(3)})`;
            ctx.fillRect(baseX + xShift, y, Math.max(4, Math.round(spread * 0.52)), 2);
        }
    }

    // Crisp winged fireflies with translucent flapping wings + dark head/thorax + pulsing lantern abdomen
    const activeFireflies = isLightMode ? 6 : rfFireflies.length;
    for (let i = 0; i < activeFireflies; i++) {
        const ff = rfFireflies[i];
        const cx = Math.round(pw * ff.xFrac + Math.sin(time * ff.spdX + ff.phase) * ff.rx);
        const cy = Math.round(ph * ff.yFrac + Math.cos(time * ff.spdY + ff.phase * 1.3) * ff.ry);
        if (cy >= waterlineY - 6 || cx < 8 || cx > pw - 8) continue;

        const dir = Math.cos(time * ff.spdX + ff.phase) >= 0 ? 1 : -1;
        const rawWave = Math.sin(time * ff.blinkRate + ff.phase * 2.1);
        const glow = isLightMode
            ? (0.20 + 0.30 * Math.max(0, rawWave))
            : Math.pow(Math.max(0, rawWave * 0.55 + 0.45), 2.5);

        if (glow > 0.12) {
            const rgb = ff.isEmerald ? [110, 231, 183] : [250, 224, 92];
            drawRfGlow(cx - dir * 2, cy + 1, isLightMode ? 3 : 5, rgb, glow * (isLightMode ? 0.28 : 0.52), 1.0);
        }

        const wingBeat = Math.sin(time * 0.042 + ff.phase) > 0 ? 1 : 0;
        const wingCol = isLightMode ? 'rgba(232, 248, 240, 0.78)' : 'rgba(196, 238, 245, 0.68)';
        pRect(cx - dir, cy - 1 - wingBeat, 2, 1, wingCol);
        pRect(cx, cy - 2 - wingBeat, 1, 1, wingCol);
        pRect(cx + dir, cy, 1, 1, '#141a18');
        pRect(cx, cy, 1, 1, '#263028');
        const tailCol = ff.isEmerald
            ? `rgba(167, 243, 208, ${(0.28 + glow * 0.72).toFixed(2)})`
            : `rgba(254, 240, 120, ${(0.28 + glow * 0.72).toFixed(2)})`;
        pRect(cx - dir, cy + 1, 2, 1, tailCol);
        if (glow > 0.55) pRect(cx - dir, cy + 1, 1, 1, '#ffffff');
    }
}

// ============================================================================
// BÖLÜM BAŞI: 7 SANAT ESERİ ÖN-PİŞİRMELİ CANLI & BOTANİK SİNEKKAPAN
// (Muz Yiyen Maymun, Sinekkapan, Toco Tukan, Tembel Hayvan, Kurbağa, Morpho, Ocelot)
// ============================================================================

const rfToucanCache = new Map();
const rfMonkeyCache = new Map();
const rfSlothCache = new Map();
const rfFrogCache = new Map();
const rfMorphoCache = new Map();
const rfOcelotCache = new Map();
const rfFlytrapCache = new Map();

/**
 * Artisan 48x46px Hanging Capuchin Monkey wrapped gracefully by its prehensile tail & hand on a
 * real branch, holding a curved peeled golden banana! Harmonized warm shading Day & Night.
 */
function getBakedMonkeyFrame(pose, light, blink) {
    const key = `mk_v3|${pose}|${light ? 1 : 0}|${blink ? 1 : 0}`;
    const cached = rfLruGet(rfMonkeyCache, key);
    if (cached) return cached;

    const W = 48;
    const H = 46;
    const surf = rfCreateSurface(W, H);
    const furDeep = rfHexToU32(light ? '#26150e' : '#100d17');
    const furDark = rfHexToU32(light ? '#4d2c1c' : '#201a2a');
    const furMid = rfHexToU32(light ? '#78482e' : '#342c40');
    const furWarm = rfHexToU32(light ? '#a86b45' : '#4f435c');
    const skin = rfHexToU32(light ? '#dfb48c' : '#6c7487');
    const skinShade = rfHexToU32(light ? '#b88862' : '#50586b');
    const cheek = rfHexToU32(light ? '#d47f6a' : '#6e5266');
    const eye = rfHexToU32('#0f0a0c');
    const glint = rfHexToU32(light ? '#fff7ed' : '#cbd5e1');
    const banYellow = rfHexToU32(light ? '#eab308' : '#8f7724');
    const banHi = rfHexToU32(light ? '#fef08a' : '#bfa84b');
    const banCream = rfHexToU32(light ? '#fffbeb' : '#a9b4c4');
    const banTip = rfHexToU32('#3b2210');

    const isBite = pose === 'eat_bite';
    const isChew = pose === 'eat_chew';
    const isHappy = pose === 'swing_happy';

    // 1. Long prehensile tail coiled securely OVER & AROUND the bough (y = 2..7)
    rfPaintCapsule(surf, 25, 19, 31, 11, 2.0, 1.5, furDeep);
    rfPaintCapsule(surf, 31, 11, 27, 4, 1.5, 1.3, furMid);
    rfPaintCapsule(surf, 27, 4, 21, 5, 1.3, 1.2, furMid);
    rfPaintCapsule(surf, 21, 5, 23, 9, 1.1, 0.9, furDark); // curled gripping tail tip

    // 2. Upper gripping arm & hind leg curving naturally
    rfPaintCapsule(surf, 22, 19, 16, 8, 2.3, 1.5, furDark);
    rfPaintDisk(surf, 15.5, 6.0, 2.1, 1.6, skinShade); // fingers hooked solidly over branch!
    rfPaintCapsule(surf, 26, 22, 34, 27, 2.3, 1.6, furDark);
    rfPaintCapsule(surf, 34, 27, 30, 33, 1.6, 1.2, furMid);
    rfPaintDisk(surf, 29.5, 33.5, 1.9, 1.4, skinShade);

    // 3. Agile curved torso hanging at a natural relaxed angle beneath the bough
    rfPaintCapsule(surf, 24, 19, 20, 30, 5.0, 5.4, furDeep);
    rfPaintCapsule(surf, 24, 19, 20, 29.5, 4.4, 4.8, furMid);
    rfPaintDisk(surf, 19.5, 26.0, 3.0, 4.2, skinShade);
    rfPaintDisk(surf, 19.0, 25.5, 2.2, 3.3, skin);
    rfPaintDisk(surf, 25.2, 23.0, 2.6, 4.2, furWarm);

    // 4. Expressive sculpted Capuchin head (natural brow, rounded ears, warm tapered muzzle!)
    const hx = 18;
    const hy = isHappy ? 32 : 33;
    rfPaintDisk(surf, hx - 4.6, hy - 0.5, 1.9, 2.0, furDark);
    surf.setPx(hx - 4, hy - 1, skinShade);
    rfPaintDisk(surf, hx + 4.8, hy - 0.5, 1.9, 2.0, furDark);
    surf.setPx(hx + 4, hy - 1, skinShade);

    rfPaintDisk(surf, hx, hy, 4.9, 4.6, furDark);
    rfPaintDisk(surf, hx + 0.5, hy - 1.2, 4.0, 3.0, furMid);
    rfPaintDisk(surf, hx, hy - 2.8, 3.8, 1.7, furDeep); // dark Capuchin crown cap
    rfPaintDisk(surf, hx - 0.6, hy + 0.5, 3.4, 2.8, skin);
    rfPaintDisk(surf, hx - 0.8, hy + 2.3, 2.5, 1.8, skinShade); // tapered muzzle
    if (isChew) {
        surf.setPx(hx - 3, hy + 2, cheek);
        surf.setPx(hx + 2, hy + 2, cheek);
    }
    if (!blink) {
        surf.fillRect(hx - 2, hy - 1, 1, 2, eye);
        surf.fillRect(hx + 1, hy - 1, 1, 2, eye);
        surf.setPx(hx - 2, hy - 1, glint);
        surf.setPx(hx + 1, hy - 1, glint);
    } else {
        surf.fillRect(hx - 3, hy, 2, 1, furDark);
        surf.fillRect(hx + 1, hy, 2, 1, furDark);
    }
    if (isBite) {
        surf.fillRect(hx - 2, hy + 2, 3, 2, furDeep);
    } else if (isHappy) {
        surf.fillRect(hx - 1, hy + 2, 3, 1, furDeep);
        surf.setPx(hx - 2, hy + 1, furDark);
        surf.setPx(hx + 2, hy + 1, furDark);
    } else {
        surf.fillRect(hx - 1, hy + 2, 2, 1, furDark);
    }

    // 5. Front arm lifting a sculpted CURVED HALF-PEELED BANANA toward its mouth!
    const handX = isBite ? 12 : (isHappy ? 9 : 10);
    const handY = isBite ? 34 : (isHappy ? 29 : 33);
    rfPaintCapsule(surf, 18, 25, 13, 29, 2.1, 1.5, furMid);
    rfPaintCapsule(surf, 13, 29, handX, handY, 1.5, 1.3, furWarm);
    rfPaintDisk(surf, handX, handY, 1.7, 1.4, skinShade);

    const bx = handX - 2;
    const by = handY - 2;
    if (!isChew) {
        surf.fillRect(bx + 1, by - 3, 2, 3, banCream);
        surf.setPx(bx + 2, by - 3, banHi);
    } else {
        surf.fillRect(bx + 1, by - 2, 2, 2, banCream);
    }
    // Curved banana body + gracefully curled outer peels!
    surf.fillRect(bx, by, 3, 4, banYellow);
    surf.fillRect(bx + 1, by, 1, 3, banHi);
    surf.fillRect(bx - 2, by - 1, 2, 2, banYellow);
    surf.setPx(bx - 3, by, banYellow);
    surf.fillRect(bx + 3, by - 1, 2, 2, banYellow);
    surf.setPx(bx + 1, by + 4, banTip);

    const img = surf.toCanvas();
    rfLruSet(rfMonkeyCache, key, img, 20);
    return img;
}

/**
 * Hero 34x26px Pre-Baked Botanical Venus Flytrap (Dionaea muscipula) — ZERO Lego-block look!
 * Sculpted ground rosette of curved winged petioles, 3 rounded clam-shell traps with deep velvet
 * crimson nectar interiors and crisp individual interlocking marginal teeth (`cilia`)!
 */
function getBakedFlytrapFrame(isSnapped, light) {
    const key = `vt_v1|${isSnapped ? 1 : 0}|${light ? 1 : 0}`;
    const cached = rfLruGet(rfFlytrapCache, key);
    if (cached) return cached;

    const W = 34;
    const H = 26;
    const surf = rfCreateSurface(W, H);
    const gDark = rfHexToU32(light ? '#0f3b2e' : '#082424');
    const gMid = rfHexToU32(light ? '#1f6b3e' : '#13473e');
    const gBright = rfHexToU32(light ? '#4ca84d' : '#287a5e');
    const gLime = rfHexToU32(light ? '#9ae05c' : '#58b87e');
    const crimsonDark = rfHexToU32(light ? '#881337' : '#590c26');
    const crimsonMid = rfHexToU32(light ? '#e11d48' : '#9f1239');
    const crimsonHi = rfHexToU32(light ? '#fb7185' : '#e11d48');

    const baseY = 23;
    const cx = 17;

    // 1. Lush basal rosette of curved spreading winged petioles
    surf.blendRect(5, baseY, 24, 2, 3, 12, 10, 0.45);
    rfPaintCapsule(surf, cx, baseY, 6, baseY - 2, 2.2, 1.3, gDark);
    rfPaintCapsule(surf, cx, baseY, 28, baseY - 2, 2.2, 1.3, gDark);
    rfPaintCapsule(surf, cx - 2, baseY - 1, 9, baseY - 4, 1.8, 1.1, gMid);
    rfPaintCapsule(surf, cx + 2, baseY - 1, 25, baseY - 4, 1.8, 1.1, gMid);

    // 2. Left companion open baby trap on curved arching stem
    rfPaintCapsule(surf, cx - 3, baseY - 2, 7, 14, 1.6, 1.1, gMid);
    rfPaintDisk(surf, 6.5, 13.5, 4.2, 2.8, gBright);
    rfPaintDisk(surf, 6.5, 12.8, 3.0, 1.8, crimsonMid);
    surf.setPx(5, 12, crimsonHi);
    surf.setPx(3, 11, gLime); surf.setPx(5, 10, gLime); surf.setPx(7, 10, gLime); surf.setPx(9, 11, gLime);

    // 3. Right companion curved trap
    rfPaintCapsule(surf, cx + 3, baseY - 2, 27, 15, 1.6, 1.1, gMid);
    rfPaintDisk(surf, 27.5, 14.5, 3.8, 2.5, gBright);
    rfPaintDisk(surf, 27.5, 13.8, 2.6, 1.6, crimsonDark);
    surf.setPx(25, 12, gLime); surf.setPx(27, 11, gLime); surf.setPx(29, 12, gLime);

    // 4. Center Hero Venus Flytrap head on curved leafy stalk!
    rfPaintCapsule(surf, cx, baseY - 1, cx - 1, 13, 2.1, 1.4, gMid);
    rfPaintCapsule(surf, cx - 1, baseY - 2, cx - 1, 14, 1.0, 0.7, gBright);

    if (isSnapped) {
        // Snapped shut clam-shell dome with interlocked sharp green cilia teeth!
        rfPaintDisk(surf, cx, 10.5, 6.5, 4.4, gDark);
        rfPaintDisk(surf, cx, 10.0, 5.8, 3.8, gBright);
        rfPaintDisk(surf, cx - 1, 8.8, 4.2, 2.0, gLime);
        // Crimson seam line peaking between closed jaws
        surf.fillRect(cx - 4, 9, 9, 1, crimsonDark);
        surf.fillRect(cx - 3, 10, 7, 1, crimsonMid);
        // Crisp interlocked marginal cilia teeth sticking upward!
        for (let tx = -4; tx <= 4; tx += 2) {
            surf.fillRect(cx + tx, 5, 1, 3, gLime);
            surf.setPx(cx + tx + 1, 6, gBright);
        }
    } else {
        // Wide-open sculpted two-lobed clam-shell mouth gleaming crimson inside!
        // Back upper lobe
        rfPaintDisk(surf, cx, 9.0, 6.8, 4.0, gDark);
        rfPaintDisk(surf, cx, 8.5, 6.0, 3.4, gBright);
        rfPaintDisk(surf, cx, 9.2, 5.0, 2.6, crimsonDark);
        rfPaintDisk(surf, cx, 9.5, 4.2, 2.0, crimsonMid);
        surf.fillRect(cx - 2, 9, 5, 1, crimsonHi);
        // Front lower curving lip cup
        rfPaintDisk(surf, cx, 12.2, 6.4, 2.5, gDark);
        rfPaintDisk(surf, cx, 11.8, 5.6, 2.0, gMid);
        rfPaintDisk(surf, cx, 11.4, 4.5, 1.2, gLime);
        // Delicate spaced trigger cilia teeth curving around BOTH upper & lower jaw rims!
        [-6, -4, -2, 0, 2, 4, 6].forEach((tx, idx) => {
            const ty = Math.abs(tx) >= 5 ? 6 : 5;
            surf.setPx(cx + tx, ty, gLime);
            if (idx % 2 === 0) surf.setPx(cx + tx, ty - 1, gLime);
        });
        [-5, -2, 1, 4].forEach((tx) => {
            surf.setPx(cx + tx, 13, gLime);
        });
    }

    const img = surf.toCanvas();
    rfLruSet(rfFlytrapCache, key, img, 8);
    return img;
}

function getBakedToucanFrame(pose, light, blink) {
    const key = `t_v2|${pose}|${light ? 1 : 0}|${blink ? 1 : 0}`;
    const cached = rfLruGet(rfToucanCache, key);
    if (cached) return cached;

    const W = 34;
    const H = 28;
    const surf = rfCreateSurface(W, H);
    const dark = rfHexToU32(light ? '#101829' : '#080e1a');
    const plum = rfHexToU32(light ? '#1d2d47' : '#121f33');
    const sheen = rfHexToU32(light ? '#37547d' : '#243c5c');
    const bibW = rfHexToU32(light ? '#fffbeb' : '#dce6f2');
    const bibY = rfHexToU32(light ? '#fde047' : '#d4a63a');
    const bibR = rfHexToU32(light ? '#e11d48' : '#9f1239');
    const beakY = rfHexToU32(light ? '#facc15' : '#ca9624');
    const beakO = rfHexToU32(light ? '#f97316' : '#c45814');
    const beakR = rfHexToU32(light ? '#dc2626' : '#8f1b1b');
    const eyeRing = rfHexToU32(light ? '#38bdf8' : '#0284c7');
    const foot = rfHexToU32('#475569');

    const isCall = pose === 'call' || pose === 'wings';
    const isWings = pose === 'wings';

    rfPaintCapsule(surf, 10, 17, 5, 26, 2.3, 1.4, dark);
    rfPaintCapsule(surf, 10, 17, 6, 25, 1.2, 0.7, plum);
    surf.fillRect(8, 19, 3, 2, bibR);
    surf.fillRect(12, 20, 2, 3, foot);
    surf.fillRect(16, 20, 2, 3, foot);

    rfPaintDisk(surf, 13, 15, 6.4, 5.2, dark);
    rfPaintDisk(surf, 12.5, 14.5, 5.4, 4.4, plum);
    rfPaintDisk(surf, 11.5, 13.0, 3.6, 2.6, sheen);

    if (isWings) {
        rfPaintCapsule(surf, 11, 12, 3, 5, 3.2, 1.6, dark);
        rfPaintCapsule(surf, 11, 11, 4, 6, 2.2, 1.1, sheen);
    }

    rfPaintDisk(surf, 16.5, 12.5, 3.8, 4.2, bibW);
    rfPaintDisk(surf, 17.5, 14.2, 3.0, 2.2, bibY);
    surf.fillRect(13, 16, 6, 1, bibR);

    rfPaintDisk(surf, 16, 8, 4.4, 3.8, dark);
    rfPaintDisk(surf, 15, 7, 3.0, 2.4, plum);
    rfPaintDisk(surf, 17.5, 8.2, 2.0, 1.7, eyeRing);
    if (!blink) {
        surf.setPx(18, 8, dark);
        surf.setPx(17, 7, bibW);
    } else {
        surf.fillRect(17, 8, 2, 1, plum);
    }

    for (let bx = 0; bx < 12; bx++) {
        const t = bx / 11;
        const topEdge = Math.round(5.5 + t * t * 3.8);
        const botEdge = Math.round(9.8 + t * 0.4);
        const x = 19 + bx;
        for (let y = topEdge; y <= botEdge; y++) {
            const col = t > 0.78 ? dark : (t > 0.56 ? beakR : (y <= topEdge + 1 ? beakY : beakO));
            surf.setPx(x, y, col);
        }
    }
    const jawDrop = isCall ? 2 : 0;
    for (let bx = 0; bx < 10; bx++) {
        const t = bx / 9;
        const y = Math.round(10.5 + jawDrop + t * 0.5);
        surf.fillRect(19 + bx, y, 1, 2 - (t > 0.6 ? 1 : 0), t > 0.7 ? beakR : beakO);
    }

    const img = surf.toCanvas();
    rfLruSet(rfToucanCache, key, img, 16);
    return img;
}

/** Cozy Three-Toed Sloth (40x28px) with warm natural face (ZERO pale ghost mask!) & 3-4 hooked claws! */
function getBakedSlothFrame(pose, light, blink) {
    const key = `s_v4|${pose}|${light ? 1 : 0}|${blink ? 1 : 0}`;
    const cached = rfLruGet(rfSlothCache, key);
    if (cached) return cached;

    const W = 40;
    const H = 28;
    const surf = rfCreateSurface(W, H);
    const furDeep = rfHexToU32(light ? '#2e1f1e' : '#16121f');
    const furMid = rfHexToU32(light ? '#5a4038' : '#2d2638');
    const furWarm = rfHexToU32(light ? '#856556' : '#473c54');
    const furMoss = rfHexToU32(light ? '#55873e' : '#235c56');
    const faceCream = rfHexToU32(light ? '#d4bda0' : '#6c768a');
    const faceWarm = rfHexToU32(light ? '#b89d7d' : '#535d70');
    const faceMask = rfHexToU32(light ? '#5c4036' : '#352c40');
    const claw = rfHexToU32(light ? '#cbc2b4' : '#7b899c');
    const eye = rfHexToU32('#140d10');
    const glint = rfHexToU32(light ? '#fff7ed' : '#cbd5e1');
    const nose = rfHexToU32('#321f1c');

    const isStretch = pose === 'stretch';

    // Far limbs ALWAYS solidly hooked onto the branch
    rfPaintCapsule(surf, 26, 13, 28, 4, 2.4, 1.8, furDeep);
    surf.fillRect(27, 2, 3, 2, claw);
    rfPaintCapsule(surf, 16, 13, 14, 4, 2.2, 1.7, furDeep);
    surf.fillRect(13, 2, 3, 2, claw);

    // Shaggy rounded mossy sloth body
    rfPaintCapsule(surf, 14, 14, 26, 15, 5.6, 6.0, furDeep);
    rfPaintCapsule(surf, 14, 13.5, 26, 14.5, 5.0, 5.3, furMid);
    rfPaintDisk(surf, 20, 12.8, 6.0, 3.4, furWarm);
    surf.fillRect(18, 17, 4, 2, furMoss);
    surf.fillRect(23, 16, 3, 2, furMoss);

    // Near hind limb gripping branch
    rfPaintCapsule(surf, 28, 14, 31, 4, 2.5, 1.9, furMid);
    rfPaintCapsule(surf, 28.5, 13, 31, 5, 1.2, 0.9, furWarm);
    surf.fillRect(30, 2, 3, 2, claw);

    // Near front arm (reaching gently on stretch, hooked on branch otherwise)
    if (isStretch) {
        rfPaintCapsule(surf, 13, 14, 6, 16, 2.2, 1.6, furMid);
        rfPaintCapsule(surf, 13, 13, 7, 15, 1.1, 0.9, furWarm);
        surf.fillRect(4, 15, 3, 2, claw);
    } else {
        rfPaintCapsule(surf, 13, 13, 9, 4, 2.4, 1.8, furMid);
        rfPaintCapsule(surf, 13, 12, 9.5, 5, 1.2, 0.9, furWarm);
        surf.fillRect(8, 2, 3, 2, claw);
    }

    // Warm friendly sloth face (soft low-contrast mask so it reads warm & cozy day and night!)
    rfPaintDisk(surf, 11, 12, 4.9, 4.4, furMid);
    rfPaintDisk(surf, 11, 9.0, 4.2, 2.0, furWarm);
    rfPaintDisk(surf, 10.5, 12.4, 3.2, 2.6, faceCream);
    rfPaintDisk(surf, 10.5, 13.3, 2.5, 1.5, faceWarm);
    surf.setPx(7, 12, faceMask); surf.setPx(6, 13, faceMask);
    surf.setPx(13, 12, faceMask); surf.setPx(14, 13, faceMask);
    if (!blink) {
        surf.setPx(8, 12, eye);
        surf.setPx(12, 12, eye);
        surf.setPx(8, 11, glint);
    } else {
        surf.fillRect(8, 12, 2, 1, faceMask);
        surf.fillRect(11, 12, 2, 1, faceMask);
    }
    surf.fillRect(10, 13, 1, 1, nose);
    surf.setPx(9, 14, faceMask); surf.setPx(10, 14, faceMask); surf.setPx(11, 14, faceMask);

    const img = surf.toCanvas();
    rfLruSet(rfSlothCache, key, img, 16);
    return img;
}

function getBakedFrogFrame(pose, light, blink) {
    const key = `f_v4|${pose}|${light ? 1 : 0}|${blink ? 1 : 0}`;
    const cached = rfLruGet(rfFrogCache, key);
    if (cached) return cached;

    const W = 22;
    const H = 15;
    const surf = rfCreateSurface(W, H);
    const gDeep = rfHexToU32(light ? '#124a37' : '#0b362e');
    const gMid = rfHexToU32(light ? '#20914c' : '#1c7858');
    const gBright = rfHexToU32(light ? '#5ce05a' : '#48d67b');
    const gRim = rfHexToU32(light ? '#bbf77e' : '#86efac');
    const blueFlank = rfHexToU32(light ? '#2563eb' : '#3b82f6');
    const yellowStripe = rfHexToU32(light ? '#facc15' : '#eab308');
    const belly = rfHexToU32(light ? '#fef9c3' : '#d2dfed');
    const toe = rfHexToU32(light ? '#f97316' : '#ea580c');
    const eyeRed = rfHexToU32(light ? '#e11d48' : '#f43f5e');
    const eyeHi = rfHexToU32('#fda4af');
    const pupil = rfHexToU32('#090d16');

    const isLeap = pose === 'leap';
    const isCroak = pose === 'croak';

    if (isLeap) {
        rfPaintCapsule(surf, 7, 9, 2, 12, 1.6, 0.9, gDeep);
        surf.fillRect(1, 12, 2, 1, toe);
        rfPaintCapsule(surf, 7, 8, 14, 6, 2.7, 2.2, gMid);
        rfPaintCapsule(surf, 8, 7, 14, 5.5, 1.8, 1.4, gBright);
        surf.fillRect(9, 9, 4, 1, blueFlank);
        rfPaintCapsule(surf, 14, 8, 18, 11, 1.2, 0.8, gMid);
        surf.fillRect(17, 11, 2, 1, toe);
    } else {
        rfPaintDisk(surf, 6.5, 10.5, 3.2, 2.2, gDeep);
        rfPaintDisk(surf, 6.8, 9.8, 2.4, 1.6, gMid);
        surf.fillRect(3, 12, 4, 1, toe);
        rfPaintCapsule(surf, 6.5, 9.2, 13.5, 7.0, 3.0, 2.4, gMid);
        rfPaintCapsule(surf, 7.0, 7.8, 13.5, 6.2, 2.0, 1.6, gBright);
        surf.fillRect(8, 6, 5, 1, gRim);
        surf.fillRect(8, 9, 4, 2, blueFlank);
        surf.fillRect(9, 10, 4, 1, yellowStripe);
        if (isCroak) rfPaintDisk(surf, 15.5, 9.5, 2.2, 1.8, belly);
        else surf.fillRect(13, 9, 3, 1, belly);
        rfPaintCapsule(surf, 12.5, 9.2, 15, 12, 1.0, 0.8, gMid);
        surf.fillRect(14, 12, 3, 1, toe);
    }

    const ex = isLeap ? 14 : 13;
    const ey = isLeap ? 4 : 5;
    surf.fillRect(ex - 1, ey, 2, 2, blink ? gMid : eyeRed);
    surf.fillRect(ex + 2, ey, 2, 2, blink ? gMid : eyeRed);
    if (!blink) {
        surf.setPx(ex - 1, ey, eyeHi);
        surf.setPx(ex + 2, ey, eyeHi);
        surf.setPx(ex, ey + 1, pupil);
        surf.setPx(ex + 3, ey + 1, pupil);
    }

    const img = surf.toCanvas();
    rfLruSet(rfFrogCache, key, img, 16);
    return img;
}

function getBakedMorphoFrame(pose, light) {
    const key = `m_v4|${pose}|${light ? 1 : 0}`;
    const cached = rfLruGet(rfMorphoCache, key);
    if (cached) return cached;

    const W = 20;
    const H = 15;
    const surf = rfCreateSurface(W, H);
    const margin = rfHexToU32(light ? '#173366' : '#0f2247');
    const cDeep = rfHexToU32(light ? '#1e40af' : '#172e6e');
    const cMid = rfHexToU32(light ? '#0284c7' : '#075985');
    const cBright = rfHexToU32(light ? '#38bdf8' : '#0ea5e9');
    const cSheen = rfHexToU32(light ? '#bae6fd' : '#7dd3fc');
    const pearl = rfHexToU32(light ? '#f0f9ff' : '#cbd5e1');
    const brownDark = rfHexToU32('#3b2422');
    const brownMid = rfHexToU32('#6e4a3e');
    const ocellus = rfHexToU32('#e09b2d');

    if (pose === 'closed') {
        for (let dy = -5; dy <= 4; dy++) {
            const prog = (dy + 5) / 9;
            const span = Math.max(1, Math.round(Math.sin(prog * Math.PI) * 5.0));
            surf.fillRect(9, 8 + dy, span + 1, 1, brownDark);
            if (span > 1) surf.fillRect(10, 8 + dy, span - 1, 1, brownMid);
        }
        surf.fillRect(11, 6, 2, 2, ocellus);
        surf.setPx(11, 6, margin);
        surf.setPx(12, 9, ocellus);
        surf.fillRect(8, 7, 1, 5, margin);
        surf.setPx(7, 5, margin);
    } else {
        const span = pose === 'half' ? 0.64 : 1.0;
        const maxU = Math.max(3, Math.round(8 * span));
        const cx = 10;
        const cy = 7;
        for (let u = 1; u <= maxU; u++) {
            const nu = u / maxU;
            const fwTop = -Math.round(1 + nu * 4.8 - nu * nu * 1.0);
            const fwBot = Math.round(1 - nu * 1.2);
            for (let v = fwTop; v <= fwBot; v++) {
                const isEdge = u === maxU || v === fwTop;
                const isDot = isEdge && u === maxU && ((v & 1) === 0);
                const col = isDot ? pearl : (isEdge ? margin : (nu < 0.35 ? cDeep : (nu < 0.72 ? cMid : cSheen)));
                surf.setPx(cx - u, cy + v, col);
                surf.setPx(cx + u, cy + v, col);
            }
            if (nu <= 0.78) {
                const hnu = nu / 0.78;
                const hwBot = Math.round(1 + Math.sin(hnu * Math.PI * 0.85) * 3.8);
                for (let v = 1; v <= hwBot; v++) {
                    const isEdge = v === hwBot;
                    const col = isEdge ? margin : (hnu < 0.4 ? cDeep : cBright);
                    surf.setPx(cx - u, cy + v, col);
                    surf.setPx(cx + u, cy + v, col);
                }
            }
        }
        surf.fillRect(cx, cy - 2, 1, 7, margin);
        surf.setPx(cx - 1, cy - 3, margin);
        surf.setPx(cx + 1, cy - 3, margin);
    }

    const img = surf.toCanvas();
    rfLruSet(rfMorphoCache, key, img, 12);
    return img;
}

/** Refined Golden Spotted Rainforest Ocelot / Jaguar (48x28px) with true rosette spot rings! */
function getBakedOcelotFrame(pose, light, flipX) {
    const key = `oc_v2|${pose}|${light ? 1 : 0}|${flipX ? 1 : 0}`;
    const cached = rfLruGet(rfOcelotCache, key);
    if (cached) return cached;

    const W = 48;
    const H = 28;
    const footY = 25;
    const surf = rfCreateSurface(W, H);
    const cDeep = rfHexToU32(light ? '#3d200d' : '#18111c');
    const cDark = rfHexToU32(light ? '#874f1a' : '#37283a');
    const cMid = rfHexToU32(light ? '#c9822b' : '#5c4559');
    const cWarm = rfHexToU32(light ? '#e8aa46' : '#806678');
    const cCream = rfHexToU32(light ? '#f7e6c4' : '#a8b2c4');
    const eye = rfHexToU32(light ? '#84cc16' : '#facc15');
    const pupil = rfHexToU32('#0c0a0d');

    const drawLeg = (hx, hy, fx, fy, isNear) => {
        const kx = (hx + fx) * 0.5 + 1.0;
        const ky = (hy + fy) * 0.5;
        rfPaintCapsule(surf, hx, hy, kx, ky, isNear ? 2.1 : 1.7, 1.4, isNear ? cMid : cDark);
        rfPaintCapsule(surf, kx, ky, fx, fy - 0.8, 1.3, 1.1, isNear ? cWarm : cDark);
        surf.fillRect(Math.round(fx - 1), Math.round(fy - 1), 3, 2, isNear ? cCream : cDark);
    };

    const drawRosette = (rx, ry) => {
        surf.setPx(rx - 1, ry, cDeep);
        surf.setPx(rx + 1, ry, cDeep);
        surf.setPx(rx, ry - 1, cDeep);
        surf.setPx(rx, ry, cDark);
    };

    const isWalk = pose.startsWith('walk_');
    const isRest = pose === 'rest';
    const isDrink = pose === 'drink';
    const fIdx = isWalk ? (Number(pose.split('_')[1]) || 0) : 0;
    const phAng = (fIdx / 6) * Math.PI * 2;

    if (isRest) {
        rfPaintCapsule(surf, 13, 22, 5, 24, 1.4, 1.1, cMid);
        surf.setPx(9, 23, cDeep); surf.setPx(6, 24, cDeep);
        rfPaintCapsule(surf, 15, 21, 29, 21, 4.6, 4.4, cMid);
        rfPaintCapsule(surf, 16, 19.5, 28, 19.5, 3.0, 2.8, cWarm);
        rfPaintCapsule(surf, 19, 23.5, 31, 23.5, 1.6, 1.4, cCream);
        [[17, 20], [22, 19], [26, 20], [20, 22]].forEach(([sx, sy]) => drawRosette(sx, sy));
        rfPaintDisk(surf, 32, 17.5, 3.8, 3.3, cMid);
        rfPaintDisk(surf, 33, 16.5, 2.5, 2.0, cWarm);
        rfPaintDisk(surf, 35, 18.5, 1.8, 1.4, cCream);
        surf.fillRect(30, 13, 2, 2, cDark);
        surf.fillRect(33, 13, 2, 2, cMid);
        surf.setPx(34, 17, eye);
        surf.setPx(36, 18, pupil);
    } else {
        const bob = isWalk ? Math.round(Math.sin(phAng * 2) * 0.6) : 0;
        const hipX = 15;
        const hipY = 16 + bob;
        const shX = 29;
        const shY = 16 + bob;

        const nf = isWalk ? Math.sin(phAng) * 4.5 : 1.5;
        const ff = isWalk ? Math.sin(phAng + Math.PI) * 4.5 : -1.5;
        const nh = isWalk ? Math.sin(phAng + Math.PI * 0.85) * 4.2 : -1.8;
        const fh = isWalk ? Math.sin(phAng - Math.PI * 0.15) * 4.2 : 1.6;
        const nfL = isWalk ? Math.max(0, -Math.cos(phAng)) * 2.2 : 0;
        const ffL = isWalk ? Math.max(0, -Math.cos(phAng + Math.PI)) * 2.0 : 0;
        const nhL = isWalk ? Math.max(0, -Math.cos(phAng + Math.PI * 0.85)) * 1.8 : 0;
        const fhL = isWalk ? Math.max(0, -Math.cos(phAng - Math.PI * 0.15)) * 1.8 : 0;

        const tailTipY = 12 + Math.round(Math.sin(phAng + 1.0) * 2.5);
        rfPaintCapsule(surf, hipX - 3, hipY - 1, 5, tailTipY, 1.5, 1.1, cMid);
        surf.setPx(10, Math.round((hipY + tailTipY) * 0.5), cDeep);
        surf.setPx(6, tailTipY, cDeep);

        drawLeg(hipX + 1, hipY + 2, hipX + 1 + fh, footY - fhL, false);
        drawLeg(shX + 1, shY + 2, shX + 1 + ff, footY - ffL, false);

        rfPaintCapsule(surf, hipX, hipY + 0.5, shX, shY + 0.5, 4.1, 4.3, cDark);
        rfPaintCapsule(surf, hipX, hipY, shX, shY, 3.8, 4.0, cMid);
        rfPaintCapsule(surf, hipX, hipY - 1.5, shX, shY - 1.5, 2.3, 2.5, cWarm);
        rfPaintCapsule(surf, hipX + 2, hipY + 2.8, shX - 1, shY + 2.8, 1.2, 1.2, cCream);
        [[17, hipY], [22, hipY - 1], [26, shY], [20, hipY + 1]].forEach(([sx, sy]) => drawRosette(sx, Math.round(sy)));

        drawLeg(hipX - 1, hipY + 2, hipX - 1 + nh, footY - nhL, true);
        drawLeg(shX - 1, shY + 2, shX - 1 + nf, footY - nfL, true);

        const hx = isDrink ? shX + 7 : shX + 6;
        const hy = isDrink ? shY + 5 : shY - 4;
        rfPaintCapsule(surf, shX + 1, shY - 1, hx - 1, hy + 1, 2.8, 2.3, cMid);
        rfPaintDisk(surf, hx, hy, 3.6, 3.1, cMid);
        rfPaintDisk(surf, hx + 0.5, hy - 0.8, 2.3, 1.8, cWarm);
        rfPaintDisk(surf, hx + 2.6, hy + 1.0, 1.7, 1.3, cCream);
        surf.fillRect(hx - 2, hy - 4, 2, 2, cDark);
        surf.fillRect(hx + 1, hy - 4, 2, 2, cMid);
        surf.setPx(hx + 2, hy - 1, eye);
        surf.setPx(hx + 4, hy + 1, pupil);
    }

    const finalSurf = flipX ? rfFlipSurfaceH(surf) : surf;
    const img = finalSurf.toCanvas();
    rfLruSet(rfOcelotCache, key, img, 48);
    return img;
}

const rfOcelot = {
    initialized: false,
    x: 0,
    dir: 1,
    mode: 'walk',
    timer: 140,
    walkCycle: 0,
    lastTime: 0,
    targetX: 0,
};

export function resetRainforestWildlife() {
    rfOcelot.initialized = false;
    rfOcelot.lastTime = 0;
}

export function drawRainforestWildlifeActors(time, getReactionFn, registerHitboxFn) {
    const pal = getRainforestPalette(isLightMode);
    const wf = getWaterfallMetrics(pw, ph);

    // 1. TOCO TOUCAN (34x28px — perched on solid mossy left Kapok limb, preserves test hitbox!)
    const tx = Math.floor(pw * 0.22) + 8;
    const ty = Math.floor(ph * 0.36) + 22;
    const toucanReact = getReactionFn ? getReactionFn('rainforest_toucan', time) : null;
    const toucanHop = toucanReact ? -Math.round(Math.abs(Math.sin(toucanReact.progress * Math.PI * 2)) * 6) : 0;
    const tCycle = (time % 14000) / 14000;
    const tBreath = toucanReact ? 0 : (Math.sin(time * 0.0020) > 0.45 ? -1 : 0);
    const tBlink = !toucanReact && (time % 5400) > 5240;
    const tCall = toucanReact
        ? (Math.sin(toucanReact.progress * Math.PI * 6) > 0)
        : (tCycle >= 0.78 && tCycle < 0.92 && Math.sin((tCycle - 0.78) * Math.PI * 16) > 0);
    const tBodyY = ty + tBreath + toucanHop;

    const tPose = toucanReact ? 'wings' : (tCall ? 'call' : 'idle');
    const tImg = getBakedToucanFrame(tPose, isLightMode, tBlink);
    ctx.drawImage(tImg, tx - 14, tBodyY - 21);
    if (toucanReact) {
        const noteLift = Math.round(toucanReact.progress * 8);
        pRect(tx + 16, tBodyY - 19 - noteLift, 2, 2, '#fde047');
        pRect(tx + 19, tBodyY - 21 - noteLift, 2, 1, '#fef9c3');
    }
    if (registerHitboxFn) {
        registerHitboxFn('rainforest_toucan', tx - 12, tBodyY - 20, tx + 20, ty + 4, 3);
    }

    // 2. HANGING BANANA-EATING CAPUCHIN MONKEY (48x46px — wrapped on arched Cecropia bough!)
    const mkAnchorX = Math.round(pw * 0.650);
    const mkAnchorY = Math.round(ph * 0.278);
    const monkeyReact = getReactionFn ? getReactionFn('rainforest_monkey', time) : null;
    const mkCycle = (time % 12000) / 12000;
    const mkSway = monkeyReact
        ? Math.round(Math.sin(monkeyReact.progress * Math.PI * 4) * 3.0)
        : Math.round(Math.sin(time * 0.0014) * 1.2);
    const mkBlink = !monkeyReact && (time % 4800) > 4660;
    let mkPose = 'hang_look';
    if (monkeyReact) {
        mkPose = 'swing_happy';
    } else if (mkCycle >= 0.24 && mkCycle < 0.42) {
        mkPose = 'eat_bite';
    } else if (mkCycle >= 0.42 && mkCycle < 0.70) {
        mkPose = (Math.floor(time / 240) & 1) === 0 ? 'eat_chew' : 'hang_look';
    }
    const mkImg = getBakedMonkeyFrame(mkPose, isLightMode, mkBlink);
    ctx.drawImage(mkImg, mkAnchorX - 24 + mkSway, mkAnchorY - 5);
    if (monkeyReact) {
        const drop = Math.round(monkeyReact.progress * 10);
        pRect(mkAnchorX - 14 + mkSway, mkAnchorY + 28 + drop, 2, 2, '#fde047');
        pRect(mkAnchorX - 10 + mkSway, mkAnchorY + 24 + drop, 2, 1, '#52a152');
    }
    if (registerHitboxFn) {
        registerHitboxFn('rainforest_monkey', mkAnchorX - 18, mkAnchorY - 4, mkAnchorX + 16, mkAnchorY + 38, 3);
    }

    // 3. THREE-TOED SLOTH (40x28px — solidly hooked on mossy Cecropia bough!)
    const sx = Math.floor(pw * 0.78) - 4;
    const sy = Math.floor(ph * 0.34) + 20;
    const slothReact = getReactionFn ? getReactionFn('rainforest_sloth', time) : null;
    const sCycle = (time % 17000) / 17000;
    const sSway = slothReact
        ? Math.round(Math.sin(slothReact.progress * Math.PI * 2) * 1.6)
        : Math.round(Math.sin(time * 0.00085) * 0.9);
    const sBlink = !slothReact && (time % 6000) > 5720;
    const sStretch = Boolean(slothReact) || (sCycle >= 0.66 && sCycle < 0.88);
    const slX = sx + sSway;

    const sImg = getBakedSlothFrame(sStretch ? 'stretch' : 'idle', isLightMode, sBlink);
    ctx.drawImage(sImg, slX - 20, sy - 4);
    if (slothReact) {
        const drop = Math.round(slothReact.progress * 8);
        pRect(slX - 16, sy + 15 + drop, 2, 2, '#52a152');
        pRect(slX - 13, sy + 12 + drop, 2, 1, '#fde047');
    }
    if (registerHitboxFn) {
        registerHitboxFn('rainforest_sloth', slX - 18, sy - 4, slX + 18, sy + 23, 3);
    }

    // 4. HERO ANIMATED VENUS FLYTRAP (34x26px pre-baked botanical specimen snapping on buzzing fly!)
    const trapX = Math.round(pw * 0.338);
    const trapY = getGroundY(trapX, 'rainforest', pw, ph);
    const trapReact = getReactionFn ? getReactionFn('rainforest_flytrap', time) : null;
    const trapCycle = (time % 11000) / 11000;
    const isSnapped = Boolean(trapReact && trapReact.progress < 0.72) || (trapCycle >= 0.62 && trapCycle < 0.86);
    const snapShake = isSnapped && ((Math.floor(time / 85) & 1) === 0) ? 1 : 0;
    const vtImg = getBakedFlytrapFrame(isSnapped, isLightMode);
    ctx.drawImage(vtImg, trapX - 17 + snapShake, trapY - 23);
    if (!isSnapped) {
        const approach = trapCycle > 0.44 && trapCycle < 0.62 ? (trapCycle - 0.44) / 0.18 : 0;
        const flyX = Math.round(trapX + Math.sin(time * 0.008) * (9 * (1 - approach)));
        const flyY = Math.round(trapY - 24 + approach * 10 + Math.cos(time * 0.011) * (3 * (1 - approach)));
        pRect(flyX, flyY, 2, 1, '#0f172a');
        pRect(flyX, flyY - 1, 2, 1, 'rgba(226, 232, 240, 0.76)');
    }
    if (registerHitboxFn) {
        registerHitboxFn('rainforest_flytrap', trapX - 14, trapY - 22, trapX + 14, trapY + 2, 3);
    }

    // 5. RED-EYED TREE FROG (22x15px — poised on sculpted curling Alocasia leaf!)
    const fxHome = Math.min(Math.round(pw * 0.398), wf.tier4MainX - 24);
    const fBaseY = getGroundY(fxHome, 'rainforest', pw, ph);
    const leafY = fBaseY - 8;

    // Grounded mossy rosette + gracefully curving glossy elephant-ear leaf with central rib!
    pRect(fxHome - 8, fBaseY, 17, 2, 'rgba(3, 12, 10, 0.42)');
    pRect(fxHome - 6, fBaseY - 2, 13, 3, pal.foliage[1]);
    pRect(fxHome - 4, fBaseY - 7, 2, 7, pal.foliage[2]);
    pRect(fxHome - 2, fBaseY - 7, 2, 6, pal.foliage[3]);
    // Sculpted arched heart-leaf blade
    pRect(fxHome - 11, leafY + 2, 4, 2, pal.foliage[2]);
    pRect(fxHome + 8, leafY + 2, 4, 2, pal.foliage[2]);
    pRect(fxHome - 9, leafY, 19, 3, pal.foliage[2]);
    pRect(fxHome - 8, leafY - 1, 16, 2, pal.foliage[3]);
    pRect(fxHome - 6, leafY - 2, 12, 2, pal.foliage[4]);
    pRect(fxHome - 4, leafY - 1, 8, 1, pal.foliage[5]);

    const frogReact = getReactionFn ? getReactionFn('rainforest_frog', time) : null;
    let fJumpX = 0;
    let fJumpY = 0;
    let reactTongue = false;
    if (frogReact) {
        const fp = frogReact.progress;
        if (fp < 0.46) {
            const u = fp / 0.46;
            fJumpX = Math.round(Math.sin(u * Math.PI * 0.5) * 14);
            fJumpY = -Math.round(Math.sin(u * Math.PI) * 13);
            reactTongue = u >= 0.70;
        } else if (fp < 0.58) {
            fJumpX = 14;
            reactTongue = fp < 0.52;
        } else {
            const u = (fp - 0.58) / 0.42;
            fJumpX = Math.round((1 - u) * 14);
            fJumpY = -Math.round(Math.sin(u * Math.PI) * 11);
        }
    }
    const fx = fxHome + fJumpX;
    const fy = leafY + fJumpY;
    const frogCycle = (time % 14000) / 14000;
    const isCroaking = !frogReact && frogCycle >= 0.56 && frogCycle < 0.76 && Math.sin((frogCycle - 0.56) * Math.PI * 12) > 0;
    const tongueFlick = reactTongue || (!frogReact && frogCycle >= 0.80 && frogCycle < 0.85);
    const frogBlink = !frogReact && (time % 4600) > 4450;

    const fPose = fJumpY < -3 ? 'leap' : (isCroaking ? 'croak' : 'idle');
    const fImg = getBakedFrogFrame(fPose, isLightMode, frogBlink);
    ctx.drawImage(fImg, fx - 11, fy - 13);

    if (!tongueFlick && (frogReact || frogCycle < 0.85)) {
        const gnatX = fxHome + 14 + Math.round(Math.sin(time * 0.0032) * 2.0);
        const gnatY = leafY - 8 + Math.round(Math.cos(time * 0.0040) * 1.8);
        pRect(gnatX - 1, gnatY - 1, 3, 3, 'rgba(253, 224, 71, 0.28)');
        pRect(gnatX, gnatY, 1, 1, '#fef9c3');
    } else if (tongueFlick) {
        const tLen = frogReact ? 9 : 7;
        pRect(fx + 5, fy - 5, tLen, 1, '#f43f5e');
        pRect(fx + 5 + tLen, fy - 6, 2, 2, '#fecdd3');
    }
    if (registerHitboxFn) {
        registerHitboxFn('rainforest_frog', fx - 12, fy - 14, fx + 12, fBaseY + 2, 3);
    }

    // 6. IRIDESCENT BLUE MORPHO ON CURVED TROPICAL HIBISCUS BUSH (ZERO ugly flat red T-bar!)
    const mxHome = Math.min(pw - 110, Math.max(Math.round(pw * 0.605), wf.mouthX + wf.mouthHalfW + 20));
    const mBaseY = getGroundY(mxHome, 'rainforest', pw, ph);
    const flowerY = mBaseY - 14;

    // Lush arching leafy Hibiscus bush + graceful curved 5-petal tropical blossom!
    pRect(mxHome - 7, mBaseY, 15, 2, 'rgba(3, 12, 10, 0.40)');
    pRect(mxHome - 6, mBaseY - 4, 13, 5, pal.foliage[1]);
    pRect(mxHome - 8, mBaseY - 7, 6, 3, pal.foliage[2]);
    pRect(mxHome + 3, mBaseY - 8, 6, 3, pal.foliage[3]);
    pRect(mxHome - 3, mBaseY - 11, 7, 5, pal.foliage[2]);
    pRect(mxHome - 1, flowerY + 2, 2, 10, pal.foliage[3]);
    // Sculpted tropical Hibiscus petals (curving cup + golden stamen!)
    const hDark = isLightMode ? '#be123c' : '#881337';
    const hMid = isLightMode ? '#f43f5e' : '#be123c';
    const hHi = isLightMode ? '#fda4af' : '#fb7185';
    pRect(mxHome - 5, flowerY - 1, 4, 4, hDark);
    pRect(mxHome + 2, flowerY - 1, 4, 4, hDark);
    pRect(mxHome - 4, flowerY - 2, 3, 3, hMid);
    pRect(mxHome + 2, flowerY - 2, 3, 3, hMid);
    pRect(mxHome - 2, flowerY - 3, 5, 4, hMid);
    pRect(mxHome - 1, flowerY - 3, 3, 2, hHi);
    pRect(mxHome, flowerY - 1, 1, 2, '#facc15');
    pRect(mxHome, flowerY - 4, 1, 2, '#fef08a');

    const morphoReact = getReactionFn ? getReactionFn('rainforest_morpho', time) : null;
    let mx = mxHome;
    let my = flowerY - 1;
    let mPose = 'open';
    if (morphoReact) {
        const mp = morphoReact.progress;
        mx = mxHome + Math.round(Math.sin(mp * Math.PI * 2) * 15);
        my = flowerY - 1 - Math.round(Math.sin(mp * Math.PI) * 20);
        mPose = Math.sin(mp * Math.PI * 16) > 0 ? 'open' : 'half';
        pRect(mx - 4, my + 2, 2, 2, 'rgba(125, 211, 252, 0.72)');
        pRect(mx + 4, my + 4, 1, 1, '#fde047');
    } else {
        const mCycle = (time % 14000) / 14000;
        mPose = mCycle < 0.42 ? 'closed' : ((mCycle < 0.54 || mCycle >= 0.86) ? 'half' : 'open');
    }
    const mImg = getBakedMorphoFrame(mPose, isLightMode);
    ctx.drawImage(mImg, mx - 10, my - 12);
    if (registerHitboxFn) {
        registerHitboxFn('rainforest_morpho', mx - 11, my - 13, mx + 11, my + 4, 3);
    }

    // 7. GOLDEN SPOTTED RAINFOREST OCELOT (48x28px — calm left riverbank patrol, clear of flytrap!)
    const ocMinX = Math.round(pw * 0.11);
    const ocMaxX = Math.max(ocMinX + 34, trapX - 34);
    if (!rfOcelot.initialized || rfOcelot.x < ocMinX - 20 || rfOcelot.x > ocMaxX + 20) {
        rfOcelot.initialized = true;
        rfOcelot.x = Math.round((ocMinX + ocMaxX) * 0.55);
        rfOcelot.dir = 1;
        rfOcelot.mode = 'walk';
        rfOcelot.targetX = Math.min(ocMaxX, rfOcelot.x + 22);
        rfOcelot.timer = 150;
        rfOcelot.lastTime = time;
    }
    const dt = Math.max(0, Math.min(4, (time - (rfOcelot.lastTime || time)) / 16.67));
    rfOcelot.lastTime = time;

    rfOcelot.timer -= dt;
    if (rfOcelot.timer <= 0) {
        const roll = rfRandInt(Math.floor(time * 0.011), 89, 10);
        if (roll < 5) {
            rfOcelot.mode = 'walk';
            rfOcelot.targetX = ocMinX + (rfRandInt(Math.floor(time * 0.015), 53, 100) / 100) * Math.max(20, ocMaxX - ocMinX);
            rfOcelot.dir = rfOcelot.targetX >= rfOcelot.x ? 1 : -1;
            rfOcelot.timer = 160;
        } else if (roll < 8) {
            rfOcelot.mode = 'rest';
            rfOcelot.timer = 145 + roll * 10;
        } else {
            rfOcelot.mode = 'drink';
            rfOcelot.timer = 115;
        }
    }
    if (rfOcelot.mode === 'walk') {
        const dx = rfOcelot.targetX - rfOcelot.x;
        if (Math.abs(dx) < 3) {
            rfOcelot.mode = 'drink';
            rfOcelot.timer = 105;
        } else {
            rfOcelot.dir = dx >= 0 ? 1 : -1;
            const move = 0.32 * dt;
            rfOcelot.x = Math.max(ocMinX, Math.min(ocMaxX, rfOcelot.x + rfOcelot.dir * move));
            rfOcelot.walkCycle += move * 0.46;
        }
    }
    const ox = Math.round(rfOcelot.x);
    const oy = getGroundY(ox, 'rainforest', pw, ph);
    const ocPose = rfOcelot.mode === 'walk'
        ? `walk_${Math.floor(rfOcelot.walkCycle) % 6}`
        : (rfOcelot.mode === 'rest' ? 'rest' : 'drink');
    pRect(ox - 14, oy, 28, 2, 'rgba(3, 12, 10, 0.40)');
    const ocImg = getBakedOcelotFrame(ocPose, isLightMode, rfOcelot.dir < 0);
    ctx.drawImage(ocImg, ox - 24, oy - 25);
}

// ============================================================================
// BÖLÜM BAŞI: YATAY ÇİZGİSİZ, TAM GENİŞLİKLİ ZÜMRÜT DERE SU YANSIMASI
// ============================================================================

let rfReflectScratch = null;
let rfReflectCtx = null;

function ensureRfReflectScratch(w, h) {
    if (!rfReflectScratch) {
        rfReflectScratch = document.createElement('canvas');
        rfReflectCtx = rfReflectScratch.getContext('2d');
    }
    if (rfReflectScratch.width !== w || rfReflectScratch.height !== h) {
        rfReflectScratch.width = w;
        rfReflectScratch.height = h;
    }
    return rfReflectCtx;
}

export function drawRainforestWaterReflectionPass(time) {
    const wf = getWaterfallMetrics(pw, ph);
    const waterlineY = wf.waterlineY;
    const waterH = ph - waterlineY;
    if (waterH < 4 || !canvas) return;

    const pal = getRainforestPalette(isLightMode);
    const mode = getRainforestWeatherMode();
    const sctx = ensureRfReflectScratch(pw, waterlineY);
    if (!sctx) return;

    sctx.imageSmoothingEnabled = false;
    sctx.drawImage(canvas, 0, 0, pw, waterlineY, 0, 0, pw, waterlineY);

    pRect(0, waterlineY, pw, waterH, pal.waterDeep);

    const windAmp = mode === 'rain' ? 1.80 : 1.05;
    ctx.imageSmoothingEnabled = false;
    const baseAlpha = isLightMode ? 0.64 : 0.62;
    for (let row = 0; row < waterH; row++) {
        const depth = row / Math.max(1, waterH);
        const srcY = Math.max(0, Math.min(waterlineY - 1, Math.round(waterlineY - 1 - row * 1.48)));
        const wave = Math.round(Math.sin(time * 0.0024 + row * 0.56) * (0.45 + depth * 1.65) * windAmp);
        ctx.globalAlpha = baseAlpha * (1 - depth * 0.54);
        ctx.drawImage(rfReflectScratch, 0, srcY, pw, 1, wave, waterlineY + row, pw, 1);
    }
    ctx.globalAlpha = 1;

    pRect(0, waterlineY, pw, waterH, isLightMode ? 'rgba(10, 82, 88, 0.24)' : 'rgba(4, 22, 32, 0.34)');

    // Gentle concentric ripples spreading out where the cascading forest creek meets the river!
    for (let rIdx = 0; rIdx < 3; rIdx++) {
        const rp = ((time * 0.00065 + rIdx * 0.33) % 1);
        const rHalf = Math.round(10 + rp * 30);
        const ry = Math.min(ph - 2, waterlineY + 3 + Math.round(rp * Math.min(18, waterH - 5)));
        const ra = ((1 - rp) * (isLightMode ? 0.42 : 0.28)).toFixed(2);
        pRect(wf.mouthX - rHalf, ry, 5, 1, `rgba(214, 250, 248, ${ra})`);
        pRect(wf.mouthX + rHalf - 4, ry, 5, 1, `rgba(214, 250, 248, ${ra})`);
    }

    // Warm shimmering reflections from hanging jungle lanterns & bioluminescent log fungi!
    const lightAnchors = [
        { x: Math.round(pw * 0.145), w: 5, col: isLightMode ? 'rgba(251, 191, 36, 0.14)' : 'rgba(251, 191, 36, 0.34)' },
        { x: Math.round(pw * 0.22) + 5, w: 4, col: isLightMode ? 'rgba(94, 234, 212, 0.06)' : 'rgba(45, 212, 191, 0.28)' },
        { x: Math.round(pw * 0.888), w: 5, col: isLightMode ? 'rgba(251, 191, 36, 0.14)' : 'rgba(251, 191, 36, 0.34)' },
    ];
    for (let i = 0; i < lightAnchors.length; i++) {
        const la = lightAnchors[i];
        for (let row = 3; row < waterH - 2; row += 3) {
            const jitter = Math.round(Math.sin(time * 0.0042 + row * 0.72 + i) * 2.2);
            const sw = Math.max(2, la.w - Math.floor(row * 0.08));
            pRect(la.x - Math.floor(sw * 0.5) + jitter, waterlineY + row, sw, 1, la.col);
        }
    }

    pRect(0, waterlineY, pw, 1, isLightMode ? 'rgba(186, 238, 242, 0.26)' : 'rgba(94, 212, 206, 0.16)');
    for (let g = 0; g < 16; g++) {
        const gx = Math.round(((g * 47 + time * (0.008 + (g % 3) * 0.003)) % (pw - 16)) + 8);
        const gy = waterlineY + 3 + ((g * 7) % Math.max(3, waterH - 5));
        const gw = 4 + (g % 4) * 2;
        pRect(gx, gy, gw, 1, isLightMode ? 'rgba(220, 250, 248, 0.20)' : 'rgba(110, 212, 206, 0.14)');
    }
}

// ============================================================================
// BÖLÜM SONU: YAĞMUR ORMANI SANAT DİORAMASI
// ============================================================================
