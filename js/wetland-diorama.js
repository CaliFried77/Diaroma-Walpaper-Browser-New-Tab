import { canvas, ctx, pw, ph, pRect } from './07-habitat-state.js';
import { isLightMode } from './01-core-ui.js';
import { getLiveWeatherState } from './03-weather.js';
import { hash2i } from './pixel-shaders.js';
import { pushGpuWaterRipple } from './pixel-gpu-engine.js';

/* WETLAND DIORAMA — Museum-Grade Kingdom Two Crowns Marshland & Emperor Dragonfly Sanctuary
   - High-speed Uint32Array ImageData rasterizer + precomputed LUT noise + multi-key LRU caches
   - Weather-driven luminous marsh skies & painterly multi-formation volumetric clouds
     (integrates seamlessly with live drawWxSky Sun, Moon phase & twinkling stars)
   - Multi-plane atmospheric fenland depth:
     * Plane 1: Misty distant fen ridges & estuary hills
     * Plane 2: Distant marsh alder & swamp-cypress treeline + horizon parallax mist veil
     * Mid-Shore: Kingdom Timber Marsh Watchtower (with flickering oil beacon) on left promontory
       + Reed-Thatched Marsh Boathouse (warm glowing window + tethered bobbing wooden punt) on right shore
     * Asymmetric Hero Trees (zero copy-paste!):
       - LEFT: Gnarled Ancient Weeping Willow with sweeping Bezier boughs & trailing curtains
       - RIGHT: Fluted-Trunk Ancient Bald Cypress with buttressed roots, cypress knees & Spanish moss
   - Live rippling full-width mirror marsh lagoon reflection pass (sky, clouds, beacon, boathouse, trees)
   - Foreground grounded marsh stage:
     * Weathered Timber Fisherman's Pier with swaying wrought-iron amber storm lantern
     * Sculpted mossy mid-lagoon peat islets, sunken cypress snag & mossy granite boulder
   - 4 Handcrafted interactive hero ambient wildlife species (zero blobby capsules!):
     * Great Blue Heron (wetland_heron, 64x64px — stalking, fish-strike & grand wing-spread click reaction)
     * Basking Painted Pond Turtle + Baby Hatchling (wetland_turtle — splash dive & underwater swim loop)
     * Emerald Marsh Bullfrog (wetland_frog — vocal-sac croak ripples, tongue-flick & parabolic lily hop)
     * Iridescent Common Kingfisher (wetland_kingfisher — rhythmic bob & water-skimming flash dive) */

// ============================================================================
// BÖLÜM BAŞI: HIZLI UINT32 PIXEL SURFACE, GÜRÜLTÜ TABLOSU & LRU ÖNBELLEK
// ============================================================================

const WET_NOISE_SIZE = 256;
const WET_NOISE_MASK = WET_NOISE_SIZE - 1;
const WET_NOISE_LUT = new Float32Array(WET_NOISE_SIZE * WET_NOISE_SIZE);
for (let ny = 0; ny < WET_NOISE_SIZE; ny++) {
    for (let nx = 0; nx < WET_NOISE_SIZE; nx++) {
        WET_NOISE_LUT[(ny << 8) | nx] = hash2i(nx * 13 + 31, ny * 23 + 47);
    }
}

function wetFastNoise(x, y) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const x0 = xi & WET_NOISE_MASK;
    const y0 = yi & WET_NOISE_MASK;
    const x1 = (x0 + 1) & WET_NOISE_MASK;
    const y1 = (y0 + 1) & WET_NOISE_MASK;
    const r0 = y0 << 8;
    const r1 = y1 << 8;
    const n00 = WET_NOISE_LUT[r0 | x0];
    const n10 = WET_NOISE_LUT[r0 | x1];
    const n01 = WET_NOISE_LUT[r1 | x0];
    const n11 = WET_NOISE_LUT[r1 | x1];
    return (n00 + (n10 - n00) * u) * (1 - v) + (n01 + (n11 - n01) * u) * v;
}

function wetFastFbm(x, y) {
    return (
        wetFastNoise(x, y) * 0.58 +
        wetFastNoise(x * 2.05 + 19.3, y * 2.05 + 11.7) * 0.28 +
        wetFastNoise(x * 4.11 + 43.1, y * 4.11 + 27.9) * 0.14
    );
}

const WET_BAYER4 = new Float32Array([
    0 / 16, 8 / 16, 2 / 16, 10 / 16,
    12 / 16, 4 / 16, 14 / 16, 6 / 16,
    3 / 16, 11 / 16, 1 / 16, 9 / 16,
    15 / 16, 7 / 16, 13 / 16, 5 / 16,
]);

function wetBayer(x, y) {
    return WET_BAYER4[((y & 3) << 2) | (x & 3)];
}

function wetRandInt(a, b, mod) {
    return Math.floor(hash2i(a * 17 + 9, b * 29 + 13) * mod) % mod;
}

function wetHexToU32(hex, alpha = 255) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return ((alpha & 255) << 24) | (b << 16) | (g << 8) | r;
}

function wetRampToU32(arr) {
    const out = new Uint32Array(arr.length);
    for (let i = 0; i < arr.length; i++) out[i] = wetHexToU32(arr[i]);
    return out;
}

function wetRgbaToU32(r, g, b, aFloat) {
    const aa = Math.max(0, Math.min(255, Math.round(aFloat * 255)));
    return (aa << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255);
}

function wetBlendU32(dst, sr, sg, sb, sa) {
    if (sa <= 0.002) return dst;
    const da = (dst >>> 24) & 255;
    if (da === 0) return wetRgbaToU32(sr, sg, sb, sa);
    const inv = 1 - sa;
    const dr = dst & 255;
    const dg = (dst >>> 8) & 255;
    const db = (dst >>> 16) & 255;
    const nr = Math.round(sr * sa + dr * inv);
    const ng = Math.round(sg * sa + dg * inv);
    const nb = Math.round(sb * sa + db * inv);
    const na = Math.min(255, Math.round(da + (255 - da) * sa));
    return (na << 24) | (nb << 16) | (ng << 8) | nr;
}

function wetCreateSurface(w, h) {
    const data = new Uint32Array(w * h);
    const setPx = (x, y, u32) => {
        const ix = Math.round(x);
        const iy = Math.round(y);
        if (ix >= 0 && ix < w && iy >= 0 && iy < h) data[iy * w + ix] = u32;
    };
    const fillRect = (x, y, rw, rh, u32) => {
        const rx = Math.round(x);
        const ry = Math.round(y);
        const wa = Math.round(rw);
        const ha = Math.round(rh);
        const x0 = Math.max(0, wa >= 0 ? rx : rx + wa);
        const x1 = Math.min(w, wa >= 0 ? rx + wa : rx);
        const y0 = Math.max(0, ha >= 0 ? ry : ry + ha);
        const y1 = Math.min(h, ha >= 0 ? ry + ha : ry);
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
        for (let py = y0; py < y1; py++) {
            const row = py * w;
            for (let px = x0; px < x1; px++) {
                data[row + px] = wetBlendU32(data[row + px], sr, sg, sb, sa);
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

function wetStampMatrix(surf, rows, ox, oy, cmap) {
    for (let r = 0; r < rows.length; r++) {
        const line = rows[r];
        const py = oy + r;
        if (py < 0 || py >= surf.h) continue;
        const rowOff = py * surf.w;
        for (let c = 0; c < line.length; c++) {
            const ch = line[c];
            if (ch === '.' || ch === ' ') continue;
            const col = cmap[ch];
            if (!col) continue;
            const px = ox + c;
            if (px >= 0 && px < surf.w) surf.data[rowOff + px] = col;
        }
    }
}

function wetFlipSurfaceH(surf) {
    const out = wetCreateSurface(surf.w, surf.h);
    const w = surf.w;
    for (let y = 0; y < surf.h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) out.data[row + (w - 1 - x)] = surf.data[row + x];
    }
    return out;
}

function wetPaintDisk(surf, cx, cy, rx, ry, colU32) {
    const x0 = Math.max(0, Math.floor(cx - rx - 1));
    const x1 = Math.min(surf.w - 1, Math.ceil(cx + rx + 1));
    const y0 = Math.max(0, Math.floor(cy - ry - 1));
    const y1 = Math.min(surf.h - 1, Math.ceil(cy + ry + 1));
    const invRx2 = 1 / Math.max(0.25, rx * rx);
    const invRy2 = 1 / Math.max(0.25, ry * ry);
    for (let y = y0; y <= y1; y++) {
        const dy = y - cy;
        const dy2 = dy * dy * invRy2;
        const row = y * surf.w;
        for (let x = x0; x <= x1; x++) {
            const dx = x - cx;
            if (dx * dx * invRx2 + dy2 <= 1.0) surf.data[row + x] = colU32;
        }
    }
}

function wetPaintCapsule(surf, ax, ay, bx, by, rA, rB, colU32) {
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * 1.8));
    for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = ax + (bx - ax) * t;
        const y = ay + (by - ay) * t;
        const r = rA + (rB - rA) * t;
        wetPaintDisk(surf, x, y, r, r * 0.94, colU32);
    }
}

function wetLruGet(map, key) {
    if (!map.has(key)) return undefined;
    const val = map.get(key);
    map.delete(key);
    map.set(key, val);
    return val;
}

function wetLruSet(map, key, val, maxEntries) {
    if (map.has(key)) map.delete(key);
    map.set(key, val);
    while (map.size > maxEntries) {
        const oldest = map.keys().next().value;
        map.delete(oldest);
    }
}

// ============================================================================
// BÖLÜM BAŞI: KOORDİNAT SÖZLEŞMELERİ, PALETLER & HAVA DURUMU
// ============================================================================

export function getWetlandWaterlineY(height = ph) {
    return Math.round(height * 0.725);
}

export function getWetlandLandmarks(width = pw, height = ph) {
    const waterlineY = getWetlandWaterlineY(height);
    const waterH = Math.max(24, height - waterlineY);
    const towerX = Math.round(width * 0.255);
    const boathouseX = Math.round(width * 0.778);
    const boatX = Math.round(width * 0.708);
    const boatY = waterlineY + 10;
    const pierEndX = Math.max(84, Math.round(width * 0.160));
    const pierDeckY = Math.min(height - 34, Math.round(waterlineY + waterH * 0.40));
    const pierPosts = [
        Math.round(pierEndX * 0.18),
        Math.round(pierEndX * 0.56),
        pierEndX - 6,
    ];
    const lanternX = pierEndX + 4;
    const lanternY = pierDeckY - 6;
    const kingfisherX = pierPosts[1] + 1;
    const kingfisherY = pierDeckY - 10;

    const heronX = Math.max(Math.round(width * 0.30), 146);
    const heronFootY = height - 14;

    const isletFar = {
        cx: Math.round(width * 0.505),
        y: Math.round(waterlineY + waterH * 0.12),
        rx: Math.min(16, Math.max(11, Math.round(width * 0.023))),
        ry: 3,
    };
    const islet1 = {
        cx: Math.round(width * 0.415),
        y: Math.round(waterlineY + waterH * 0.36),
        rx: Math.min(28, Math.max(18, Math.round(width * 0.040))),
        ry: 5,
    };
    const islet2 = {
        cx: Math.round(width * 0.585),
        y: Math.round(waterlineY + waterH * 0.27),
        rx: Math.min(24, Math.max(16, Math.round(width * 0.035))),
        ry: 4,
    };

    const snagX = Math.round(width * 0.675);
    const snagY = Math.max(waterlineY + 26, height - 24);
    const frogRockX = Math.round(width * 0.855);
    const frogRockY = Math.max(waterlineY + 28, height - 17);

    return {
        waterlineY,
        waterH,
        towerX,
        towerY: waterlineY + 2,
        boathouseX,
        boathouseY: waterlineY + 3,
        boatX,
        boatY,
        pierEndX,
        pierDeckY,
        pierPosts,
        lanternX,
        lanternY,
        kingfisherX,
        kingfisherY,
        heronX,
        heronFootY,
        isletFar,
        islet1,
        islet2,
        snagX,
        snagY,
        frogRockX,
        frogRockY,
    };
}

export function getWetlandWeatherMode() {
    try {
        const wx = getLiveWeatherState();
        if (!wx || !wx.active) return 'partly';
        if (wx.snow > 0) return 'snow';
        if (wx.rain > 0 || wx.thunder) return 'rain';
        if (wx.fog > 0 || wx.cloud >= 65) return 'overcast';
        if (wx.cloud >= 25) return 'partly';
        return 'clear';
    } catch {
        return 'partly';
    }
}

const WET_SKY_STOPS = Object.freeze({
    day: {
        clear: ['#3476a3', '#5ea4c2', '#97cdd1', '#d6e3c9', '#f2e4b8'],
        partly: ['#3f7fa8', '#6cacca', '#a3d1d4', '#d8e4cd', '#f0e4be'],
        overcast: ['#4e6a7c', '#6c8795', '#8da5ac', '#b2c3c1', '#d2dcd4'],
        rain: ['#22323f', '#334756', '#485f6d', '#617881', '#7f9398'],
        snow: ['#516b81', '#718ca0', '#94adbb', '#b9cad3', '#dbe5e9'],
    },
    night: {
        clear: ['#050d1c', '#0b1a30', '#122b45', '#1b4059', '#26576c'],
        partly: ['#07101f', '#0e1f36', '#16314a', '#21455e', '#2d5b70'],
        overcast: ['#080e1a', '#0f1b2b', '#17293d', '#22394f', '#2f4c61'],
        rain: ['#040912', '#0a1421', '#112030', '#1a2e40', '#243d50'],
        snow: ['#091426', '#12243d', '#1c3757', '#2b4e70', '#3f6a8c'],
    },
});

export function getWetlandSkyStops(light = isLightMode, mode = getWetlandWeatherMode()) {
    const grp = light ? WET_SKY_STOPS.day : WET_SKY_STOPS.night;
    return grp[mode] || grp.partly;
}

const WET_PALETTES = Object.freeze({
    day: {
        cloud: ['#88a4b5', '#aec4d1', '#d2e2e8', '#ecf4f5', '#fffef5'],
        cloudClear: ['#98b4c4', '#bfd4e0', '#e0edf2', '#f4f9fa', '#fffef5'],
        cloudRain: ['#374957', '#4e6270', '#6a7f8c', '#8ca0ab', '#b0c0c8'],
        cloudSnow: ['#7890a3', '#9cb3c4', '#c2d3de', '#e0ecf2', '#f5fbff'],
        farHill: ['#648a94', '#799ea2', '#95b6b2', '#b5cec0'],
        midHill: ['#385f5d', '#49746b', '#608c78', '#7fa683'],
        treeline: ['#1f4240', '#2a564d', '#3a6e59'],
        willowLeaf: ['#122b26', '#1d4434', '#2e6140', '#4a854b', '#76ad58', '#aed173'],
        cypressLeaf: ['#0f2421', '#1a382c', '#295037', '#3f6c42', '#628c4d', '#91b366'],
        spanishMoss: ['#475f52', '#647d6b', '#879e88', '#b0c2a8'],
        bark: ['#191416', '#2c2120', '#46342c', '#644a3a', '#86664e', '#a88768'],
        cypressBark: ['#1c1518', '#332425', '#523a35', '#735347', '#96715e', '#b8947b'],
        thatch: ['#3d2e1b', '#5e4729', '#82643a', '#a8854e', '#ccb070'],
        peat: ['#111c19', '#1e3026', '#2e4733', '#446340', '#61824f'],
        rock: ['#243340', '#384b59', '#526875', '#728a96', '#9bb0b8'],
        moss: ['#173629', '#255237', '#3c7344', '#639c52', '#9ac468'],
        reed: ['#123332', '#1d4f43', '#2e7050', '#4d965c', '#82bf6b'],
        snow: ['#8aa2b8', '#b4c8d9', '#d8e6f0', '#f2f7fa'],
        waterRamp: ['#2e6c78', '#225967', '#174656', '#103544', '#0a2531'],
        waterDeep: '#0a232e',
        waterSheen: 'rgba(220, 240, 238, 0.24)',
        mistTuple: [204, 224, 212],
        mistRgb: '204, 224, 212',
    },
    night: {
        cloud: ['#0d1826', '#142438', '#1e364f', '#2e4e6b', '#486e8c'],
        cloudClear: ['#101f33', '#19304a', '#264666', '#3a6185', '#5884a8'],
        cloudRain: ['#070e17', '#0d1724', '#152436', '#21354a', '#324c63'],
        cloudSnow: ['#17273b', '#243b54', '#365573', '#527696', '#799eb8'],
        farHill: ['#0b1c2c', '#122b3e', '#1b3e52', '#28566a'],
        midHill: ['#081724', '#0e2433', '#163544', '#214b58'],
        treeline: ['#05101a', '#0a1c28', '#112c38'],
        willowLeaf: ['#051017', '#0a1e26', '#113038', '#1c474d', '#2c6666', '#498b82'],
        cypressLeaf: ['#040d14', '#081821', '#0e2730', '#183c42', '#265457', '#3d7470'],
        spanishMoss: ['#172b36', '#26424d', '#3a5e66', '#588285'],
        bark: ['#090a12', '#141621', '#232433', '#353748', '#4b4d61', '#686a7d'],
        cypressBark: ['#0b0a14', '#181624', '#292436', '#3e364a', '#574c61', '#75687d'],
        thatch: ['#161419', '#252126', '#383134', '#4f4444', '#6b5d56'],
        peat: ['#060e14', '#0c1c21', '#142c2e', '#1f423e', '#325e52'],
        rock: ['#0d1521', '#182536', '#273a4f', '#3d556e', '#5d7b94'],
        moss: ['#07171c', '#0e292d', '#18403e', '#285e52', '#42856c'],
        reed: ['#071821', '#0e2c36', '#18454a', '#266660', '#3f917c'],
        snow: ['#496280', '#6d8aa8', '#9eb8d1', '#cfe1f0'],
        waterRamp: ['#0c2638', '#081e2e', '#061624', '#040f1a', '#030a12'],
        waterDeep: '#04101a',
        waterSheen: 'rgba(94, 224, 212, 0.16)',
        mistTuple: [86, 152, 160],
        mistRgb: '86, 152, 160',
    },
});

function wetCompileU32(p) {
    return {
        cloud: wetRampToU32(p.cloud),
        cloudClear: wetRampToU32(p.cloudClear),
        cloudRain: wetRampToU32(p.cloudRain),
        cloudSnow: wetRampToU32(p.cloudSnow),
        farHill: wetRampToU32(p.farHill),
        midHill: wetRampToU32(p.midHill),
        treeline: wetRampToU32(p.treeline),
        willowLeaf: wetRampToU32(p.willowLeaf),
        cypressLeaf: wetRampToU32(p.cypressLeaf),
        spanishMoss: wetRampToU32(p.spanishMoss),
        bark: wetRampToU32(p.bark),
        cypressBark: wetRampToU32(p.cypressBark),
        thatch: wetRampToU32(p.thatch),
        peat: wetRampToU32(p.peat),
        rock: wetRampToU32(p.rock),
        moss: wetRampToU32(p.moss),
        reed: wetRampToU32(p.reed),
        snow: wetRampToU32(p.snow),
        waterRamp: wetRampToU32(p.waterRamp),
        waterDeep: wetHexToU32(p.waterDeep),
        mistTuple: p.mistTuple,
    };
}

const WET_PAL_U32 = {
    day: wetCompileU32(WET_PALETTES.day),
    night: wetCompileU32(WET_PALETTES.night),
};

export function getWetlandPalette(light = isLightMode) {
    return light ? WET_PALETTES.day : WET_PALETTES.night;
}

export function getWetlandWind(x, time) {
    const wx = getLiveWeatherState();
    const gust = wx.thunder ? 2.1 : (wx.rain > 0 ? 1.65 : (wx.snow > 0 ? 1.2 : 1.0));
    const speed = wx.rain > 0 || wx.thunder ? 1.35 : 1.0;
    return (Math.sin(time * 0.0013 * speed - x * 0.016) * 0.68
        + Math.sin(time * 0.0029 * speed - x * 0.034) * 0.32) * gust;
}

// ============================================================================
// BÖLÜM BAŞI: SÖĞÜT VE BATAKLIK SERVİSİ GERÇEK DAL ÇAPALARI (SIFIR HAVADA SARMAŞIK!)
// ============================================================================

export function getWetlandWillowAnchors(width = pw, height = ph) {
    const anchors = [];
    const boughs = [
        // Sweeping outer drooping bough (left willow)
        { x0: width * 0.068, y0: height * 0.16, cx: width * 0.155, cy: height * 0.14, x1: width * 0.228, y1: height * 0.215, count: 11, lenBase: 46 },
        // Lower riverside bough arching above the pier
        { x0: width * 0.064, y0: height * 0.25, cx: width * 0.125, cy: height * 0.23, x1: width * 0.184, y1: height * 0.285, count: 7, lenBase: 38 },
        // Outer far-left fringe near screen edge
        { x0: width * 0.008, y0: height * 0.19, cx: width * 0.032, cy: height * 0.18, x1: width * 0.058, y1: height * 0.21, count: 5, lenBase: 44 },
    ];
    let idx = 0;
    boughs.forEach((b) => {
        for (let i = 0; i < b.count; i++) {
            const t = (i + 0.35) / b.count;
            const inv = 1 - t;
            const bx = inv * inv * b.x0 + 2 * inv * t * b.cx + t * t * b.x1;
            const by = inv * inv * b.y0 + 2 * inv * t * b.cy + t * t * b.y1;
            const len = Math.round((b.lenBase * (0.68 + 0.44 * Math.sin(t * Math.PI * 0.85))) + wetRandInt(idx, 17, 14));
            anchors.push({
                x: Math.round(bx),
                startY: Math.round(by),
                len: Math.max(18, Math.min(Math.round(height * 0.22), len)),
                phase: idx * 0.77,
            });
            idx++;
        }
    });
    return anchors;
}

export function getWetlandSpanishMossAnchors(width = pw, height = ph) {
    const anchors = [];
    // Anchored STRICTLY underneath the overhanging left-extending Bald Cypress boughs (NEVER pasted across the trunk bark!)
    const tiers = [
        { xStart: width * 0.782, xEnd: width * 0.902, y: height * 0.168, count: 6, lenBase: 26 },
        { xStart: width * 0.818, xEnd: width * 0.905, y: height * 0.258, count: 5, lenBase: 22 },
        { xStart: width * 0.858, xEnd: width * 0.906, y: height * 0.346, count: 3, lenBase: 17 },
    ];
    let idx = 0;
    tiers.forEach((tier) => {
        for (let i = 0; i < tier.count; i++) {
            const t = i / Math.max(1, tier.count - 1);
            const sx = Math.round(tier.xStart + t * (tier.xEnd - tier.xStart) + (wetRandInt(idx, 23, 3) - 1));
            const sy = Math.round(tier.y + Math.sin(t * Math.PI) * 2.5);
            anchors.push({
                x: sx,
                startY: sy,
                len: tier.lenBase + wetRandInt(idx, 41, 10),
                phase: idx * 0.93,
            });
            idx++;
        }
    });
    return anchors;
}

// ============================================================================
// BÖLÜM BAŞI: HAVA DURUMUNA DUYARLI HACİMSEL SAZLIK BULUTLARI
// ============================================================================

const wetCloudLRU = new Map();

function getWetlandCloudSprite(variant, light, mode) {
    const key = `wc_v1|${variant}|${light ? 1 : 0}|${mode}`;
    const cached = wetLruGet(wetCloudLRU, key);
    if (cached) return cached;

    const shapes = [
        { w: 132, h: 32, puffs: [[0.16, 0.70, 0.14], [0.34, 0.50, 0.18], [0.54, 0.38, 0.22], [0.73, 0.54, 0.17], [0.88, 0.70, 0.12]] },
        { w: 118, h: 28, puffs: [[0.18, 0.68, 0.14], [0.40, 0.46, 0.20], [0.64, 0.50, 0.18], [0.84, 0.68, 0.12]] },
        { w: 146, h: 34, puffs: [[0.14, 0.72, 0.13], [0.30, 0.54, 0.17], [0.50, 0.38, 0.21], [0.70, 0.48, 0.19], [0.87, 0.68, 0.13]] },
        { w: 94, h: 22, puffs: [[0.22, 0.66, 0.15], [0.48, 0.46, 0.21], [0.74, 0.60, 0.15]] },
    ];
    const cfg = shapes[variant % shapes.length];
    const surf = wetCreateSurface(cfg.w, cfg.h);
    const uPal = light ? WET_PAL_U32.day : WET_PAL_U32.night;
    const ramp = mode === 'rain'
        ? uPal.cloudRain
        : (mode === 'snow' ? uPal.cloudSnow : (mode === 'clear' ? uPal.cloudClear : uPal.cloud));

    for (let y = 0; y < cfg.h; y++) {
        for (let x = 0; x < cfg.w; x++) {
            let cov = 0;
            let topLit = -999;
            for (let p = 0; p < cfg.puffs.length; p++) {
                const [pxf, pyf, rf] = cfg.puffs[p];
                const dx = (x - cfg.w * pxf) / Math.max(1, cfg.w * rf);
                const dy = (y - cfg.h * pyf) / Math.max(1, cfg.h * rf * 1.18);
                const d2 = dx * dx + dy * dy;
                if (d2 < 1.15) {
                    cov = Math.max(cov, 1 - d2);
                    topLit = Math.max(topLit, -dy * 0.78 - dx * 0.22);
                }
            }
            const n = wetFastNoise(x * 0.17 + variant * 17, y * 0.21);
            if (cov + (n - 0.5) * 0.25 < 0.22) continue;
            const flatFade = y > cfg.h * 0.76 ? -0.44 : 0;
            const shade = 0.48 + topLit * 0.48 + flatFade + (wetBayer(x, y) - 0.5) * 0.20;
            const idx = Math.max(0, Math.min(ramp.length - 1, Math.floor(shade * ramp.length)));
            surf.setPx(x, y, ramp[idx]);
        }
    }

    const baked = surf.toCanvas();
    wetLruSet(wetCloudLRU, key, baked, 24);
    return baked;
}

export function drawWetlandCloudscape(time) {
    const mode = getWetlandWeatherMode();
    const light = isLightMode;
    const count = mode === 'clear' ? 2 : (mode === 'partly' ? 4 : (mode === 'rain' ? 6 : 5));
    const speedMult = mode === 'rain' ? 1.75 : (mode === 'overcast' || mode === 'snow' ? 1.25 : 1.0);
    const windSpeed = 0.0022 * speedMult;

    const offsets = [0.06, 0.32, 0.68, 0.88, 0.20, 0.54];
    const heights = [12, 30, 14, 26, 40, 20];
    for (let i = 0; i < count; i++) {
        const sp = getWetlandCloudSprite(i, light, mode);
        const span = pw + sp.width + 64;
        const speed = windSpeed * (0.74 + (i % 3) * 0.16);
        const cx = Math.round(((offsets[i % offsets.length] * span + time * speed) % span) - sp.width);
        const cy = heights[i % heights.length];
        const sunDx = Math.abs((cx + sp.width * 0.5) - pw * 0.50);
        const nearCenter = light && mode !== 'rain' && sunDx < 68 && cy < 44;
        if (nearCenter) ctx.globalAlpha = 0.38 + (sunDx / 68) * 0.50;
        ctx.drawImage(sp, cx, cy);
        if (nearCenter) ctx.globalAlpha = 1;
    }
}

// ============================================================================
// BÖLÜM BAŞI: STATİK SAZLIK DÜNYASI (TEPE, ORMAN, KULE, KAYIKHANE, SÖĞÜT & SERVİ)
// ============================================================================

const wetStaticLRU = new Map();

function wetPaintBezierLimb(surf, x0, y0, cx, cy, x1, y1, rStart, rEnd, barkRamp, mossRamp, seed) {
    const estLen = Math.hypot(cx - x0, cy - y0) + Math.hypot(x1 - cx, y1 - cy);
    const steps = Math.max(10, Math.ceil(estLen * 2.5));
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

        const r = rStart + (rEnd - rStart) * Math.pow(t, 0.88);
        const halfSamples = Math.max(1, Math.ceil(r * 2.2));
        for (let k = -halfSamples; k <= halfSamples; k++) {
            const u = k / halfSamples;
            const d = u * r;
            const ix = Math.round(px + nx * d);
            const iy = Math.round(py + ny * d);
            if (ix < 0 || ix >= sw || iy < 0 || iy >= sh) continue;

            const sunDot = (nx * -0.58 + ny * -0.81) * u;
            const n = wetFastNoise(ix * 0.38 + seed * 0.3, iy * 0.16);
            const lit = 0.44 + sunDot * 0.48 + (n - 0.46) * 0.50;
            let col = barkRamp[Math.max(0, Math.min(maxB, Math.floor(lit * (maxB + 0.95))))];
            if (mossRamp && t < 0.42 && sunDot > 0.12 && n > 0.67) {
                col = mossRamp[sunDot > 0.42 ? 3 : 2];
            }
            data[iy * sw + ix] = col;
        }
    }
}

function wetPaintLeafCluster(surf, cx, cy, rx, ry, leafRamp, seed, holeDensity = 0.13, flatBottom = false, snowRamp = null) {
    const x0 = Math.max(0, Math.floor(cx - rx - 3));
    const x1 = Math.min(surf.w - 1, Math.ceil(cx + rx + 3));
    const y0 = Math.max(0, Math.floor(cy - ry - 3));
    const y1 = Math.min(surf.h - 1, Math.ceil(cy + ry + 3));
    const invRx = 1 / Math.max(1, rx);
    const invRy = 1 / Math.max(1, ry);
    const sw = surf.w;
    const data = surf.data;
    const maxIdx = leafRamp.length - 1;

    for (let y = y0; y <= y1; y++) {
        const nyRaw = (y - cy) * invRy;
        const ny = flatBottom && nyRaw > 0.25 ? nyRaw * 1.45 : nyRaw;
        const ny2 = ny * ny;
        const row = y * sw;
        const yEdge = (y + seed * 0.7) * 0.18;
        const yBough = (y + seed * 0.9) * 0.24;
        for (let x = x0; x <= x1; x++) {
            const nx = (x - cx) * invRx;
            const dBase = nx * nx + ny2;
            if (dBase > 1.32) continue;
            const edgeNoise = (wetFastFbm((x + seed) * 0.16, yEdge) - 0.5) * 0.56;
            const d = dBase + edgeNoise;
            if (d > 0.96) continue;
            if (d > 0.36 && wetFastNoise((x + seed * 1.3) * 0.34, (y - seed) * 0.34) < holeDensity) continue;

            const boughN = wetFastNoise((x + seed * 0.4) * 0.22, yBough);
            const lit = (-nx * 0.36 - nyRaw * 0.68) * 0.64 + (boughN - 0.36) * 0.76 + (0.96 - d) * 0.22;
            if (snowRamp && nyRaw < -0.22 && lit > 0.44) {
                data[row + x] = lit > 0.70 ? snowRamp[3] : snowRamp[1];
                continue;
            }
            const idx = Math.max(0, Math.min(maxIdx, Math.floor((lit + 0.42) * (maxIdx + 0.6))));
            data[row + x] = leafRamp[idx];
        }
    }
}

function wetPaintFarLandscapeU32(surf, width, height, waterlineY, uPal, mode, light) {
    const isSnowy = mode === 'snow';
    const isRainy = mode === 'rain';
    const data = surf.data;
    const [mr, mg, mb] = uPal.mistTuple;

    // 1. PLANE 1: Distant Misty Fenland Hills framing an open serene estuary gap in the center
    // Use smooth macro slope for ridge shading (ZERO vertical noise-derivative striping!)
    const farSmooth = new Float32Array(width);
    const farH = new Int16Array(width);
    for (let x = 0; x < width; x++) {
        const nx = x / Math.max(1, width);
        const sideLift = 0.34 + Math.pow(Math.abs(nx - 0.50) * 1.92, 1.38) * 0.92;
        const macro = (26 + Math.sin(nx * Math.PI * 2.4 + 0.35) * 11 + Math.cos(nx * Math.PI * 4.6 - 0.7) * 4.5) * sideLift;
        farSmooth[x] = macro;
        const detail = wetFastFbm(x * 0.022, 2.3) * 8 * sideLift;
        farH[x] = Math.round(macro + detail);
    }

    for (let x = 0; x < width; x++) {
        const h = farH[x];
        const topY = Math.max(8, waterlineY - h);
        for (let y = topY; y < waterlineY; y++) {
            const dy = y - topY;
            const prog = dy / Math.max(1, h);
            const n = wetFastFbm(x * 0.055, y * 0.05);
            // Smooth diagonal ridge face shading without high-frequency column banding
            const sx = Math.max(4, Math.min(width - 5, x - Math.round(dy * 0.45)));
            const sunlit = (farSmooth[sx + 4] - farSmooth[sx - 4]) <= 0.15;
            let col;
            if (isSnowy && dy < 4 + n * 4) {
                col = sunlit ? uPal.snow[2] : uPal.snow[0];
            } else if (prog < 0.22 && sunlit) {
                col = uPal.farHill[3];
            } else if (prog < 0.54) {
                col = sunlit ? uPal.farHill[2] : uPal.farHill[1];
            } else {
                col = n > 0.52 ? uPal.farHill[1] : uPal.farHill[0];
            }
            data[y * width + x] = col;
        }
    }

    // Soft atmospheric valley mist separating Plane 1 and Plane 2
    const farMistY = waterlineY - 30;
    for (let m = 0; m < 12; m++) {
        const bell = Math.sin((m / 11) * Math.PI);
        surf.blendRect(0, farMistY + m * 2, width, 2, mr, mg, mb, bell * (light ? 0.24 : 0.13));
    }

    // 2. PLANE 2: Mid-distance Fenland Forest Ridge (marsh alders, distant willows & cypress spires)
    for (let x = 0; x < width; x++) {
        const nx = x / Math.max(1, width);
        const centerOpen = 0.28 + Math.pow(Math.abs(nx - 0.50) * 1.96, 1.45) * 1.05;
        const h = Math.round((14 + Math.cos(nx * Math.PI * 3.8 + 0.5) * 5 + wetFastFbm(x * 0.048, 6.2) * 8) * centerOpen);
        const topY = Math.max(12, waterlineY - h);
        for (let y = topY; y < waterlineY; y++) {
            const dy = y - topY;
            const col = dy < 2
                ? (isSnowy ? uPal.snow[1] : uPal.midHill[3])
                : (dy < 6 ? uPal.midHill[2] : (dy < 12 ? uPal.midHill[1] : uPal.midHill[0]));
            data[y * width + x] = col;
        }
    }

    // Sculpted distant marshland treeline silhouettes (varied irregular fen-alder groves + tapered swamp cypresses — zero uniform dots!)
    for (let tx = 6; tx < width - 6; tx += 5 + wetRandInt(tx, 13, 6)) {
        const nx = tx / Math.max(1, width);
        const distCenter = Math.abs(nx - 0.50);
        if (distCenter < 0.145) continue; // Keep central estuary basin poetically open!
        const scale = Math.min(1.38, 0.38 + Math.pow(distCenter, 1.15) * 1.65);
        const baseY = waterlineY - 3;
        const kind = wetRandInt(tx, 37, 5);
        const th = Math.round((8 + wetRandInt(tx, 51, 13)) * scale);
        if (kind === 0) {
            // Flat-topped distant swamp cypress silhouette
            surf.fillRect(tx, baseY - th, 2, th + 3, uPal.treeline[0]);
            const topW = Math.max(3, Math.round(th * 0.42));
            wetPaintDisk(surf, tx + 1, baseY - th + 3, topW, 3.0, uPal.treeline[2]);
            wetPaintDisk(surf, tx, baseY - th + 6, topW * 0.78, 2.4, uPal.treeline[1]);
        } else if (kind === 1) {
            // Tall slender marsh poplar / alder spire
            const rx = Math.max(2, Math.round(th * 0.28));
            const ry = Math.max(4, Math.round(th * 0.54));
            surf.fillRect(tx, baseY - Math.round(th * 0.45), 1, Math.round(th * 0.45) + 3, uPal.treeline[0]);
            wetPaintDisk(surf, tx, baseY - Math.round(th * 0.58), rx, ry, uPal.treeline[1]);
            wetPaintDisk(surf, tx - 1, baseY - Math.round(th * 0.68), rx * 0.65, ry * 0.65, uPal.treeline[2]);
        } else {
            // Layered asymmetric fen willow grove cluster
            const rx = Math.max(3, Math.round(th * 0.48));
            const ry = Math.max(3, Math.round(th * 0.36));
            surf.fillRect(tx, baseY - Math.round(th * 0.42), 2, Math.round(th * 0.42) + 3, uPal.treeline[0]);
            wetPaintDisk(surf, tx - 1, baseY - Math.round(th * 0.54), rx, ry, uPal.treeline[0]);
            wetPaintDisk(surf, tx + 1, baseY - Math.round(th * 0.62), rx * 0.85, ry * 0.80, uPal.treeline[1]);
            wetPaintDisk(surf, tx - 1, baseY - Math.round(th * 0.72), rx * 0.55, ry * 0.52, uPal.treeline[2]);
        }
    }

    // 2B. Distant Receding Marsh Estuary Water-Channel Ribbon & S-Curve Inlet (creates true 3D horizon vanishing depth!)
    const channelY = waterlineY - 11;
    const chLeft = Math.round(width * 0.32);
    const chRight = Math.round(width * 0.68);
    for (let y = channelY; y < waterlineY - 1; y++) {
        const p = (y - channelY) / 10;
        const curve = Math.round(Math.sin(p * Math.PI * 1.15) * width * 0.018);
        const inset = Math.round(Math.pow(1 - p, 1.25) * width * 0.11);
        const segX = chLeft + inset + curve;
        const segW = Math.max(10, (chRight - chLeft) - inset * 2);
        const col = p < 0.35 ? uPal.farHill[3] : (p < 0.70 ? uPal.farHill[2] : uPal.waterRamp[0]);
        surf.fillRect(segX, y, segW, 1, col);
        if (y % 3 === 0) {
            surf.blendRect(segX + Math.round(segW * 0.16), y, Math.max(6, Math.round(segW * 0.68)), 1, mr, mg, mb, light ? 0.42 : 0.20);
        }
    }

    // Staggered overlapping mid-far mossy marshland capes (3 receding depth planes pulling the eye into the estuary!)
    for (let x = 0; x < width; x++) {
        const nx = x / Math.max(1, width);
        const farLeftSpit = nx < 0.44 ? Math.sin((1 - nx / 0.44) * Math.PI * 0.5) * 4.5 : 0;
        const farRightSpit = nx > 0.56 ? Math.sin(((nx - 0.56) / 0.44) * Math.PI * 0.5) * 4.5 : 0;
        const midLeftCape = nx < 0.38 ? Math.sin((1 - nx / 0.38) * Math.PI * 0.5) * 7.5 : 0;
        const midRightCape = nx > 0.62 ? Math.sin(((nx - 0.62) / 0.38) * Math.PI * 0.5) * 7.5 : 0;
        const farH2 = Math.round(Math.max(farLeftSpit, farRightSpit));
        if (farH2 > 0) {
            const topF = waterlineY - 4 - farH2;
            for (let dy = 0; dy <= farH2; dy++) {
                surf.setPx(x, topF + dy, dy === 0 ? uPal.farHill[2] : uPal.midHill[2]);
            }
        }
        const capeH = Math.round(Math.max(midLeftCape, midRightCape));
        if (capeH > 0) {
            const top = waterlineY - capeH;
            for (let dy = 0; dy <= capeH; dy++) {
                surf.setPx(x, top + dy, dy === 0 ? uPal.midHill[3] : (dy <= 2 ? uPal.midHill[1] : uPal.peat[2]));
            }
        }
    }

    // 3. Soft low marsh sedge shoreline skirt along far waterline
    for (let x = 0; x < width; x++) {
        const nx = x / Math.max(1, width);
        const inBay = nx > 0.37 && nx < 0.63;
        const rimH = inBay
            ? (wetFastNoise(x * 0.18, 9.2) > 0.56 ? 2 : 1)
            : Math.round(3 + wetFastFbm(x * 0.12, 4.1) * 5);
        for (let dy = 0; dy < rimH; dy++) {
            const col = dy === rimH - 1 ? uPal.peat[3] : (dy === 0 ? uPal.peat[0] : uPal.peat[2]);
            surf.setPx(x, waterlineY - dy, col);
        }
        // Subtle waterline reflection shadow skirt directly under far bank
        surf.blendRect(x, waterlineY, 1, 2, 4, 16, 22, 0.42);
    }

    // Horizon marsh mist ribbon hugging the water edge
    const mistStr = mode === 'overcast' ? 0.30 : (isRainy ? 0.22 : (light ? 0.22 : 0.13));
    for (let m = 0; m < 8; m++) {
        const a = Math.sin((m / 7) * Math.PI) * mistStr;
        surf.blendRect(0, waterlineY - 8 + m, width, 1, mr, mg, mb, a);
    }
}

/** Kingdom Two Crowns Wooden Marsh Watchtower on Mossy Stilts (Left-Mid Promontory) */
function wetPaintMarshWatchtower(surf, tx, baseY, uPal, isSnowy) {
    const bk = uPal.bark;
    const ms = uPal.moss;
    const sn = uPal.snow;

    // Grounded mossy peat hummock supporting the stilt foundations
    wetPaintDisk(surf, tx, baseY + 1, 18, 3.5, uPal.peat[1]);
    wetPaintDisk(surf, tx - 2, baseY, 14, 2.2, ms[2]);
    wetPaintDisk(surf, tx + 3, baseY, 10, 2.0, ms[3]);

    // 4 Sturdy Timber Stilts rising cleanly out of the mossy shore
    const postPositions = [-9, -3, 3, 9];
    const deckY = baseY - 27;
    postPositions.forEach((ox, idx) => {
        const w = (idx === 0 || idx === 3) ? 3 : 2;
        surf.fillRect(tx + ox, deckY, w, 28, bk[0]);
        surf.fillRect(tx + ox, deckY, Math.max(1, w - 1), 28, bk[2]);
        surf.fillRect(tx + ox, deckY, 1, 26, bk[4]);
        // Moss creep at water-soaked timber base
        surf.fillRect(tx + ox, baseY - 4, w, 4, ms[1]);
        surf.setPx(tx + ox, baseY - 3, ms[3]);
    });

    // Horizontal cross-ledger & diagonal X timber bracing between outer stilts
    surf.fillRect(tx - 9, baseY - 14, 21, 2, bk[1]);
    surf.fillRect(tx - 9, baseY - 14, 20, 1, bk[3]);
    for (let s = 0; s < 13; s++) {
        const lx = tx - 7 + Math.round(s * 1.25);
        const ly1 = deckY + 2 + s;
        const ly2 = baseY - 15 - s;
        surf.fillRect(lx, ly1, 2, 1, bk[2]);
        surf.fillRect(lx, ly2, 2, 1, bk[1]);
    }
    // Lower X-brace below ledger
    for (let s = 0; s < 10; s++) {
        const lx = tx - 7 + Math.round(s * 1.5);
        surf.setPx(lx, baseY - 12 + s, bk[2]);
        surf.setPx(lx, baseY - 3 - s, bk[1]);
    }

    // Corbelled timber lookout gallery deck & crenellated wooden parapet
    surf.fillRect(tx - 13, deckY - 2, 28, 4, bk[0]);
    surf.fillRect(tx - 13, deckY - 2, 27, 2, bk[3]);
    surf.fillRect(tx - 13, deckY - 2, 25, 1, bk[5]);
    // Corbel support brackets
    surf.fillRect(tx - 11, deckY + 2, 2, 2, bk[1]);
    surf.fillRect(tx + 11, deckY + 2, 2, 2, bk[1]);
    // Parapet merlons
    [-12, -6, 0, 6, 11].forEach((mx) => {
        surf.fillRect(tx + mx, deckY - 6, 4, 4, bk[1]);
        surf.fillRect(tx + mx, deckY - 6, 3, 3, bk[3]);
        surf.fillRect(tx + mx, deckY - 6, 3, 1, bk[5]);
    });
    surf.fillRect(tx - 12, deckY - 4, 26, 2, bk[2]);

    // Open Beacon Lantern Belfry Pillars
    const eaveY = deckY - 15;
    surf.fillRect(tx - 8, eaveY, 2, 11, bk[0]);
    surf.fillRect(tx - 8, eaveY, 1, 11, bk[4]);
    surf.fillRect(tx + 8, eaveY, 2, 11, bk[0]);
    surf.fillRect(tx + 8, eaveY, 1, 11, bk[3]);
    // Hanging iron chain + wrought-iron fire brazier bowl (flame animated dynamically!)
    surf.fillRect(tx, eaveY, 1, 4, uPal.rock[1]);
    surf.fillRect(tx - 2, eaveY + 6, 5, 2, uPal.rock[0]);
    surf.fillRect(tx - 1, eaveY + 8, 3, 1, uPal.rock[1]);

    // Steeply pitched weathered cedar-shingle roof (simple wooden spire tip, NO cross!)
    for (let r = 0; r <= 11; r++) {
        const hw = 14 - Math.round(r * 1.15);
        if (hw < 0) break;
        const ry = eaveY - r;
        const rowCol = r % 2 === 0 ? bk[1] : bk[2];
        surf.fillRect(tx - hw, ry, hw * 2 + 2, 1, rowCol);
        // Sunlit left roof slope
        const litW = Math.max(1, Math.round(hw * 0.95));
        surf.fillRect(tx - hw, ry, litW, 1, isSnowy ? sn[3] : (r % 2 === 0 ? bk[4] : bk[3]));
        if (isSnowy && r > 1) {
            surf.fillRect(tx - hw + 1, ry, Math.max(1, hw * 2 - 2), 1, sn[2]);
        } else if (r <= 3 && (r & 1) === 0) {
            // Subtle mossy shingle eaves
            surf.fillRect(tx + 2, ry, Math.max(2, hw - 3), 1, ms[2]);
        }
    }
    // Simple tapered wooden finial spire
    surf.fillRect(tx, eaveY - 15, 2, 4, bk[3]);
    surf.setPx(tx, eaveY - 16, bk[5]);
}

/** Cozy Reed-Thatched Marsh Boathouse on Right Shore (with warm glowing window & small dock) */
function wetPaintMarshBoathouse(surf, bx, baseY, uPal, isSnowy, light) {
    const bk = uPal.bark;
    const th = uPal.thatch;
    const ms = uPal.moss;
    const sn = uPal.snow;

    // Grounded mossy bank hummock behind/under boathouse
    wetPaintDisk(surf, bx + 4, baseY + 1, 28, 4, uPal.peat[1]);
    wetPaintDisk(surf, bx + 8, baseY, 22, 2.5, ms[2]);

    // Timber pilings supporting boathouse and its left mini landing dock
    const deckY = baseY - 6;
    [-25, -17, -9, 1, 11, 20].forEach((ox) => {
        surf.fillRect(bx + ox, deckY, 2, 11, bk[0]);
        surf.fillRect(bx + ox, deckY, 1, 10, bk[3]);
        surf.fillRect(bx + ox, baseY - 1, 2, 3, ms[1]);
    });

    // Left mini timber landing dock + mooring bollard for the tethered rowboat
    surf.fillRect(bx - 28, deckY - 1, 20, 2, bk[1]);
    surf.fillRect(bx - 28, deckY - 1, 19, 1, bk[4]);
    surf.fillRect(bx - 26, deckY - 5, 3, 5, bk[2]);
    surf.fillRect(bx - 26, deckY - 5, 2, 1, bk[5]);

    // Clapboard Timber Boathouse Walls (`bx - 10 .. bx + 22`, height 17px)
    const wallTop = deckY - 17;
    surf.fillRect(bx - 10, wallTop, 32, 17, bk[1]);
    for (let wy = wallTop; wy < deckY; wy += 2) {
        surf.fillRect(bx - 10, wy, 32, 1, bk[2]);
        surf.fillRect(bx - 10, wy, 20, 1, bk[3]);
    }
    // Corner framing beams & doorway slip on left
    surf.fillRect(bx - 10, wallTop, 2, 17, bk[0]);
    surf.fillRect(bx + 20, wallTop, 2, 17, bk[0]);
    surf.fillRect(bx - 6, deckY - 11, 8, 11, bk[0]);
    surf.fillRect(bx - 5, deckY - 10, 6, 10, wetHexToU32('#0b131c'));
    surf.fillRect(bx - 6, deckY - 12, 8, 1, bk[4]);

    // Mullioned Warm Window on right wall (glows warm amber dynamically at night/rain!)
    const winX = bx + 7;
    const winY = wallTop + 5;
    surf.fillRect(winX - 1, winY - 1, 9, 8, bk[0]);
    surf.fillRect(winX, winY, 7, 6, light ? wetHexToU32('#c28c46') : wetHexToU32('#f59e0b'));
    surf.fillRect(winX + 1, winY + 1, 5, 4, light ? wetHexToU32('#e8cb8e') : wetHexToU32('#fef08a'));
    // Mullion cross-bars
    surf.fillRect(winX + 3, winY, 1, 6, bk[1]);
    surf.fillRect(winX, winY + 3, 7, 1, bk[1]);

    // Small weathered stone chimney on right roof slope
    surf.fillRect(bx + 12, wallTop - 15, 5, 10, uPal.rock[1]);
    surf.fillRect(bx + 12, wallTop - 15, 2, 10, uPal.rock[3]);
    surf.fillRect(bx + 11, wallTop - 16, 7, 2, uPal.rock[2]);

    // Thick Sculpted Layered Reed-Thatch Gabled Roof
    for (let r = 0; r <= 12; r++) {
        const ry = wallTop + 1 - r;
        const lSpan = 15 - Math.round(r * 1.05);
        const rSpan = 26 - Math.round(r * 1.05);
        if (bx - lSpan >= bx + rSpan) break;
        const wRoof = (bx + rSpan) - (bx - lSpan);
        for (let dx = 0; dx < wRoof; dx++) {
            const px = bx - lSpan + dx;
            const progX = dx / Math.max(1, wRoof);
            const reedTex = wetFastNoise(px * 0.45, ry * 0.35);
            let col;
            if (isSnowy && r > 1 && progX < 0.72) {
                col = r > 7 ? sn[3] : sn[2];
            } else if (r <= 2 && reedTex > 0.62) {
                col = ms[2]; // mossy thatch eaves
            } else {
                const ti = Math.max(0, Math.min(4, Math.floor((0.68 - progX * 0.52 + (reedTex - 0.5) * 0.45) * 4.8)));
                col = th[ti];
            }
            surf.setPx(px, ry, col);
        }
    }
    // Thatched ridge cap
    surf.fillRect(bx - 1, wallTop - 12, 13, 2, isSnowy ? sn[3] : th[4]);
    surf.fillRect(bx - 1, wallTop - 10, 13, 1, th[1]);
}

/** LEFT HERO TREE: Ancient Gnarled Weeping Willow (Salix babylonica) anchored on left mossy bank */
function wetPaintLeftWeepingWillow(surf, width, height, waterlineY, uPal, isSnowy) {
    const bk = uPal.bark;
    const lf = uPal.willowLeaf;
    const ms = uPal.moss;
    const sn = isSnowy ? uPal.snow : null;

    const baseX = Math.round(width * 0.045);
    const baseY = waterlineY + 14;

    // Grounded mossy peat bank peninsula anchoring the willow roots cleanly above water
    for (let x = 0; x < Math.round(width * 0.19); x++) {
        const t = x / Math.max(1, Math.round(width * 0.19));
        const bankTop = Math.round(waterlineY + 2 + Math.pow(t, 1.45) * 14 + Math.sin(x * 0.08) * 1.2);
        const bankBot = Math.min(height - 1, bankTop + Math.round((1 - t * 0.65) * 20));
        for (let y = bankTop; y <= bankBot; y++) {
            const dy = y - bankTop;
            const n = wetFastNoise(x * 0.22, y * 0.22);
            const col = dy < 3 ? (isSnowy ? uPal.snow[2] : (n > 0.45 ? ms[3] : ms[2]))
                : (dy < 7 ? uPal.peat[2] : uPal.peat[0]);
            surf.setPx(x, y, col);
        }
        surf.blendRect(x, bankBot, 1, 3, 3, 14, 20, 0.45);
    }

    // Back canopy shadow volume painted behind the branches for lush depth
    const backClusters = [
        { cx: width * 0.03, cy: height * 0.14, rx: 38, ry: 22, s: 11 },
        { cx: width * 0.10, cy: height * 0.10, rx: 44, ry: 23, s: 23 },
        { cx: width * 0.17, cy: height * 0.14, rx: 34, ry: 18, s: 37 },
        { cx: width * 0.21, cy: height * 0.20, rx: 24, ry: 14, s: 49 },
    ];
    backClusters.forEach((c) => {
        wetPaintLeafCluster(surf, c.cx, c.cy, c.rx, c.ry, [lf[0], lf[1], lf[2], lf[2]], c.s, 0.10, false, null);
    });

    // Flared mossy root buttresses gripping the peat bank
    wetPaintBezierLimb(surf, baseX - 18, baseY + 6, baseX - 8, baseY - 6, baseX - 2, baseY - 26, 6.2, 4.2, bk, ms, 101);
    wetPaintBezierLimb(surf, baseX + 26, baseY + 5, baseX + 14, baseY - 5, baseX + 5, baseY - 26, 5.5, 3.8, bk, ms, 102);
    wetPaintBezierLimb(surf, baseX + 10, baseY + 9, baseX + 7, baseY - 4, baseX + 3, baseY - 24, 5.0, 3.8, bk, ms, 103);

    // Sweeping gnarled main trunk rising gracefully upward with organic lean over the marsh
    const forkX = Math.round(width * 0.072);
    const forkY = Math.round(height * 0.275);
    wetPaintBezierLimb(surf, baseX + 1, baseY + 2, baseX + 18, Math.round(height * 0.50), forkX, forkY, 12.8, 7.6, bk, ms, 110);

    // 4 Flowing primary & secondary weeping willow boughs (area-preserving taper, zero harsh joints!)
    wetPaintBezierLimb(surf, forkX, forkY + 3, width * 0.145, height * 0.14, width * 0.228, height * 0.215, 6.4, 1.8, bk, ms, 111);
    wetPaintBezierLimb(surf, forkX - 2, forkY + 1, width * 0.09, height * 0.10, width * 0.165, height * 0.08, 5.8, 1.8, bk, ms, 112);
    wetPaintBezierLimb(surf, forkX + 2, forkY + 12, width * 0.128, height * 0.23, width * 0.188, height * 0.285, 4.4, 1.4, bk, ms, 113);
    wetPaintBezierLimb(surf, forkX - 4, forkY + 2, width * 0.03, height * 0.17, width * 0.004, height * 0.20, 5.4, 2.2, bk, ms, 114);

    // Sunlit foreground clustered willow canopy domes + sweeping lush outer weeping arch
    const frontClusters = [
        { cx: width * 0.025, cy: height * 0.10, rx: 35, ry: 20, s: 61 },
        { cx: width * 0.095, cy: height * 0.075, rx: 43, ry: 21, s: 73 },
        { cx: width * 0.168, cy: height * 0.12, rx: 34, ry: 18, s: 89 },
        { cx: width * 0.218, cy: height * 0.188, rx: 24, ry: 14, s: 97 },
        { cx: width * 0.142, cy: height * 0.215, rx: 26, ry: 13, s: 109 },
        { cx: width * 0.055, cy: height * 0.195, rx: 25, ry: 13, s: 127 },
    ];
    frontClusters.forEach((c) => {
        wetPaintLeafCluster(surf, c.cx, c.cy, c.rx, c.ry, lf, c.s, 0.14, false, sn);
    });
}

/** RIGHT HERO TREE: Ancient Fluted Bald Cypress (Taxodium distichum) with Cypress Knees & Tiered Pads */
function wetPaintRightBaldCypress(surf, width, height, waterlineY, uPal, isSnowy) {
    const bk = uPal.cypressBark;
    const lf = uPal.cypressLeaf;
    const ms = uPal.moss;
    const sn = isSnowy ? uPal.snow : null;

    const baseX = Math.round(width * 0.948);
    const baseY = waterlineY + 15;

    // Grounded right mossy peat bank supporting the Bald Cypress & its protruding knees
    const bankStart = Math.round(width * 0.80);
    for (let x = bankStart; x < width; x++) {
        const t = (width - 1 - x) / Math.max(1, width - bankStart);
        const bankTop = Math.round(waterlineY + 2 + Math.pow(t, 1.45) * 14 + Math.cos(x * 0.08) * 1.2);
        const bankBot = Math.min(height - 1, bankTop + Math.round((1 - t * 0.68) * 22));
        for (let y = bankTop; y <= bankBot; y++) {
            const dy = y - bankTop;
            const n = wetFastNoise(x * 0.22, y * 0.22);
            const col = dy < 3 ? (isSnowy ? uPal.snow[2] : (n > 0.45 ? ms[3] : ms[2]))
                : (dy < 7 ? uPal.peat[2] : uPal.peat[0]);
            surf.setPx(x, y, col);
        }
        surf.blendRect(x, bankBot, 1, 3, 3, 14, 20, 0.45);
    }

    // Iconic Bald Cypress Knees (pneumatophores) rising organically from the mossy shallows
    const knees = [
        { ox: -54, oy: 4, h: 9, w: 3 },
        { ox: -44, oy: 6, h: 13, w: 4 },
        { ox: -34, oy: 3, h: 11, w: 3 },
        { ox: -25, oy: 8, h: 15, w: 4 },
        { ox: -16, oy: 5, h: 10, w: 3 },
    ];
    knees.forEach((kn, idx) => {
        const kx = baseX + kn.ox;
        const ky = baseY + kn.oy;
        surf.blendRect(kx - kn.w, ky, kn.w * 2 + 1, 2, 3, 14, 20, 0.42);
        for (let y = 0; y < kn.h; y++) {
            const p = y / kn.h;
            const hw = Math.max(1, Math.round(kn.w * (1 - p * 0.65)));
            surf.fillRect(kx - hw, ky - y, hw * 2, 1, bk[1]);
            surf.fillRect(kx - hw, ky - y, Math.max(1, hw), 1, p > 0.65 ? bk[4] : bk[3]);
            if (y < 3) surf.setPx(kx - hw, ky - y, ms[2 + (idx & 1)]);
        }
        surf.setPx(kx - 1, ky - kn.h, bk[4]);
    });

    // Back canopy sculpted irregular ancient Bald Cypress dome behind trunk (unified natural crown — ZERO shelf-rack!)
    const backPads = [
        { cx: width * 0.855, cy: height * 0.145, rx: 48, ry: 18, s: 201 },
        { cx: width * 0.935, cy: height * 0.115, rx: 46, ry: 20, s: 211 },
        { cx: width * 0.885, cy: height * 0.245, rx: 40, ry: 13, s: 223 },
    ];
    backPads.forEach((p) => {
        wetPaintLeafCluster(surf, p.cx, p.cy, p.rx, p.ry, [lf[0], lf[1], lf[2], lf[2]], p.s, 0.08, false, null);
    });

    // Wide fluted bell-shaped Bald Cypress trunk tapering organically into crooked crown limbs!
    const topY = Math.round(height * 0.18);
    for (let y = topY; y <= baseY + 6; y++) {
        const prog = (y - topY) / Math.max(1, baseY + 6 - topY);
        const bellFlare = prog > 0.58 ? Math.pow((prog - 0.58) / 0.42, 1.85) * 17 : 0;
        const halfW = Math.round(4.6 + prog * 6.4 + bellFlare);
        const swayX = Math.round(Math.sin(prog * Math.PI) * -4);
        const cx = baseX + swayX;
        for (let dx = -halfW; dx <= halfW; dx++) {
            const px = cx + dx;
            if (px < 0 || px >= width) continue;
            const u = dx / Math.max(1, halfW); // -1 left (sunlit), +1 right (shaded)
            const flute = Math.sin(u * Math.PI * 3.5 + wetFastNoise(px * 0.2, y * 0.06) * 1.4) * 0.26;
            const n = wetFastNoise(px * 0.35, y * 0.14);
            const lit = 0.48 - u * 0.44 + flute + (n - 0.5) * 0.28;
            let col = bk[Math.max(0, Math.min(bk.length - 1, Math.floor(lit * bk.length)))];
            if (prog > 0.76 && u < 0.2 && n > 0.56) {
                col = ms[u < -0.35 ? 3 : 2];
            }
            surf.setPx(px, y, col);
        }
    }

    // Organic crooked crown fork + gracefully curved tiered cypress limbs (no exposed flat bark stub at top!)
    wetPaintBezierLimb(surf, baseX - 2, height * 0.20, width * 0.91, height * 0.12, width * 0.855, height * 0.095, 4.4, 1.5, bk, ms, 230);
    wetPaintBezierLimb(surf, baseX - 4, height * 0.185, width * 0.855, height * 0.155, width * 0.778, height * 0.172, 4.4, 1.4, bk, ms, 231);
    wetPaintBezierLimb(surf, baseX - 5, height * 0.265, width * 0.875, height * 0.245, width * 0.815, height * 0.260, 4.0, 1.3, bk, ms, 232);
    wetPaintBezierLimb(surf, baseX - 4, height * 0.350, width * 0.895, height * 0.338, width * 0.855, height * 0.348, 3.4, 1.2, bk, ms, 233);

    // Unified majestic ancient Bald Cypress foliage crown (overlapping irregular feathery pads + arched upper dome!)
    const frontPads = [
        { cx: width * 0.915, cy: height * 0.075, rx: 48, ry: 17, s: 241 },
        { cx: width * 0.835, cy: height * 0.132, rx: 44, ry: 14, s: 251 },
        { cx: width * 0.790, cy: height * 0.162, rx: 28, ry: 10, s: 263 },
        { cx: width * 0.955, cy: height * 0.155, rx: 32, ry: 14, s: 267 },
        { cx: width * 0.865, cy: height * 0.236, rx: 38, ry: 11, s: 271 },
        { cx: width * 0.955, cy: height * 0.225, rx: 30, ry: 11, s: 277 },
        { cx: width * 0.892, cy: height * 0.324, rx: 29, ry: 9, s: 283 },
    ];
    frontPads.forEach((p, idx) => {
        wetPaintLeafCluster(surf, p.cx, p.cy, p.rx, p.ry, lf, p.s, 0.12, idx >= 4, sn);
    });
}

export function buildWetlandStaticScene(targetCtx, width = pw, height = ph) {
    const mode = getWetlandWeatherMode();
    const light = isLightMode;
    const key = `wet_static_v1|${width}x${height}|${light ? 1 : 0}|${mode}`;
    let baked = wetLruGet(wetStaticLRU, key);

    if (!baked) {
        const surf = wetCreateSurface(width, height);
        const uPal = light ? WET_PAL_U32.day : WET_PAL_U32.night;
        const lm = getWetlandLandmarks(width, height);
        const isSnowy = mode === 'snow';

        // 1. Far misty fenland hills, distant treeline & shoreline skirt
        wetPaintFarLandscapeU32(surf, width, height, lm.waterlineY, uPal, mode, light);

        // 2. Base deep marsh lagoon bathymetry gradient (underneath live reflection pass)
        const waterH = Math.max(1, height - lm.waterlineY);
        for (let y = lm.waterlineY; y < height; y++) {
            const p = (y - lm.waterlineY) / waterH;
            const segF = p * (uPal.waterRamp.length - 1);
            const seg = Math.min(uPal.waterRamp.length - 2, Math.floor(segF));
            const frac = segF - seg;
            const row = y * width;
            for (let x = 0; x < width; x++) {
                surf.data[row + x] = frac > wetBayer(x, y) ? uPal.waterRamp[seg + 1] : uPal.waterRamp[seg];
            }
        }

        // 3. Left-mid Kingdom Wooden Marsh Watchtower & Right-mid Reed-Thatched Boathouse
        wetPaintMarshWatchtower(surf, lm.towerX, lm.towerY, uPal, isSnowy);
        wetPaintMarshBoathouse(surf, lm.boathouseX, lm.boathouseY, uPal, isSnowy, light);

        // 4. Asymmetric Hero Framing Trees (Left Weeping Willow + Right Bald Cypress)
        wetPaintLeftWeepingWillow(surf, width, height, lm.waterlineY, uPal, isSnowy);
        wetPaintRightBaldCypress(surf, width, height, lm.waterlineY, uPal, isSnowy);

        baked = surf.toCanvas();
        wetLruSet(wetStaticLRU, key, baked, 10);
    }

    if (targetCtx && typeof targetCtx.drawImage === 'function') {
        targetCtx.drawImage(baked, 0, 0);
    }
    return baked;
}

// ============================================================================
// BÖLÜM BAŞI: DİNAMİK UZAK ATMOSFER (KULE MEŞALESİ, KAYIKHANE DUMANI & SİS)
// ============================================================================

export function drawWetlandFarAtmosphere(time) {
    const lm = getWetlandLandmarks(pw, ph);
    const mode = getWetlandWeatherMode();
    const light = isLightMode;
    const pal = getWetlandPalette(light);

    // 1. Subtle diagonal golden marsh sunbeams (clear/partly Day) or soft silver moonlight shafts (Night)
    if (mode !== 'rain' && mode !== 'overcast') {
        const rayCol = light ? 'rgba(254, 243, 199, 0.042)' : 'rgba(125, 226, 218, 0.022)';
        const rayBases = [0.22, 0.44, 0.64];
        for (let r = 0; r < rayBases.length; r++) {
            const bx = Math.round(pw * rayBases[r] + Math.sin(time * 0.00035 + r * 2.1) * 8);
            for (let y = 8; y < lm.waterlineY - 4; y += 2) {
                const cx = Math.round(bx + y * 0.24);
                const w = 8 + (r === 1 ? 4 : 0);
                pRect(cx - Math.floor(w * 0.5), y, w, 2, rayCol);
            }
        }
    }

    // 2. Flickering Watchtower Beacon Flame & Warm Radial Halo (reflected cleanly into the lagoon!)
    const tx = lm.towerX;
    const flameY = lm.towerY - 36;
    const flick = 0.78 + 0.22 * Math.sin(time * 0.0095) + 0.08 * Math.cos(time * 0.021);
    const haloAlpha = (light ? 0.14 : 0.34) * flick;
    pRect(tx - 8, flameY - 7, 17, 15, `rgba(251, 191, 36, ${(haloAlpha * 0.40).toFixed(2)})`);
    pRect(tx - 5, flameY - 4, 11, 9, `rgba(253, 224, 71, ${(haloAlpha * 0.75).toFixed(2)})`);
    const swayFlame = Math.round(Math.sin(time * 0.015) * 0.7);
    pRect(tx - 1, flameY - 1, 3, 3, '#f59e0b');
    pRect(tx + swayFlame, flameY - 3, 2, 2, '#fde047');
    pRect(tx, flameY - 1, 1, 2, '#fffbeb');

    // 3. Boathouse Warm Window Halo & Gentle Chimney Smoke Wisps
    const winX = lm.boathouseX + 10;
    const winY = lm.boathouseY - 15;
    if (!light || mode === 'rain' || mode === 'overcast') {
        const wFlick = 0.88 + 0.12 * Math.sin(time * 0.0042 + 1.2);
        pRect(winX - 7, winY - 5, 15, 12, `rgba(251, 191, 36, ${(0.18 * wFlick).toFixed(2)})`);
        pRect(winX - 4, winY - 3, 9, 8, `rgba(253, 224, 71, ${(0.24 * wFlick).toFixed(2)})`);
    }
    // Delicate curling hearth smoke rising from boathouse chimney
    const chimX = lm.boathouseX + 14;
    const chimY = lm.boathouseY - 39;
    for (let s = 0; s < 4; s++) {
        const prog = ((time * 0.00024 + s * 0.25) % 1);
        const sx = Math.round(chimX + Math.sin(prog * Math.PI * 2 + s) * 4 + prog * 7);
        const sy = Math.round(chimY - prog * 22);
        const sa = ((1 - prog) * (light ? 0.24 : 0.14)).toFixed(2);
        pRect(sx, sy, prog > 0.5 ? 3 : 2, 2, `rgba(${pal.mistRgb}, ${sa})`);
    }

    // 4. Slow Drifting Fenland Mist Ribbons skimming the far waterline
    for (let m = 0; m < 4; m++) {
        const span = pw + 120;
        const mx = Math.round(((m * 168 + time * (0.0038 + (m % 2) * 0.0014)) % span) - 60);
        const my = lm.waterlineY - 5 + (m % 3) * 2;
        const mw = 46 + (m % 3) * 18;
        pRect(mx, my, mw, 1, `rgba(${pal.mistRgb}, ${light ? '0.16' : '0.07'})`);
        pRect(mx + 10, my - 1, Math.round(mw * 0.65), 1, `rgba(${pal.mistRgb}, ${light ? '0.10' : '0.04'})`);
    }

    // 5. Tiny Distant Atmospheric Marsh Birds gliding serenely across the far horizon gap (3D scale cue!)
    if (mode !== 'rain') {
        const birdCol = light ? 'rgba(42, 74, 82, 0.56)' : 'rgba(128, 176, 192, 0.36)';
        const span = pw * 0.52;
        const baseBx = Math.round(pw * 0.26 + ((time * 0.0045) % span));
        const baseBy = Math.round(lm.waterlineY - 58 + Math.sin(time * 0.0008) * 6);
        const offsets = [[0, 0, 0], [-10, 5, 1.4], [-18, -3, 2.8]];
        for (let i = 0; i < offsets.length; i++) {
            const [ox, oy, phOff] = offsets[i];
            const bx = baseBx + ox;
            const by = baseBy + oy;
            if (bx < pw * 0.24 || bx > pw * 0.76) continue;
            const flap = Math.sin(time * 0.007 + phOff) > 0 ? -1 : 0;
            pRect(bx - 2, by + flap, 2, 1, birdCol);
            pRect(bx, by, 1, 1, birdCol);
            pRect(bx + 1, by + flap, 2, 1, birdCol);
        }
    }
}

// ============================================================================
// BÖLÜM BAŞI: CANLI AYNA GÖLET YANSIMASI (GÖKYÜZÜ, BULUT, KULE, KAYIKHANE & AĞAÇLAR)
// ============================================================================

let wetReflectBuf = null;
let wetReflectCtx = null;

export function drawWetlandWaterReflectionPass(time) {
    const lm = getWetlandLandmarks(pw, ph);
    const pal = getWetlandPalette(isLightMode);
    const mode = getWetlandWeatherMode();
    const isRainy = mode === 'rain';
    const isSnowy = mode === 'snow';
    const waterlineY = lm.waterlineY;
    const waterH = ph - waterlineY;
    if (waterH <= 2) return;

    const rScaleX = canvas.width / Math.max(1, pw);
    const rScaleY = canvas.height / Math.max(1, ph);
    const compress = 1.48;
    const srcLogH = Math.min(waterlineY, Math.ceil(waterH * compress) + 2);
    const srcStartY = Math.max(0, waterlineY - srcLogH);

    const bufW = Math.max(1, Math.round(pw * rScaleX));
    const bufH = Math.max(1, Math.round(srcLogH * rScaleY));
    try {
        if (!wetReflectBuf) wetReflectBuf = document.createElement('canvas');
        if (wetReflectBuf.width !== bufW || wetReflectBuf.height !== bufH) {
            wetReflectBuf.width = bufW;
            wetReflectBuf.height = bufH;
            wetReflectCtx = wetReflectBuf.getContext('2d');
        }
        if (wetReflectCtx && typeof wetReflectCtx.drawImage === 'function') {
            wetReflectCtx.imageSmoothingEnabled = false;
            wetReflectCtx.drawImage(canvas, 0, Math.round(srcStartY * rScaleY), bufW, bufH, 0, 0, bufW, bufH);

            ctx.imageSmoothingEnabled = false;
            const ripBoost = isRainy ? 1.65 : 1.0;
            for (let row = 0; row < waterH; row++) {
                const depth = row / Math.max(1, waterH);
                const srcRowFromBottom = Math.min(srcLogH - 1, Math.floor(row * compress));
                const bufY = Math.max(0, srcLogH - 1 - srcRowFromBottom);
                const ripple = Math.round(
                    (Math.sin(time * 0.0020 * ripBoost + row * 0.36) * (0.45 + depth * 1.55)
                    + Math.cos(time * 0.0033 * ripBoost - row * 0.22) * (0.25 + depth * 0.65)) * ripBoost
                );
                // Silky continuous vertical reflection fade (zero hard horizontal banding!)
                const rowAlpha = (isLightMode ? 0.66 : 0.62) * (1 - depth * 0.58);
                ctx.globalAlpha = Math.max(0.14, Math.min(0.72, rowAlpha));
                ctx.drawImage(
                    wetReflectBuf,
                    0,
                    Math.round(bufY * rScaleY),
                    bufW,
                    Math.max(1, Math.round(rScaleY)),
                    ripple,
                    waterlineY + row,
                    pw,
                    1
                );
            }
            ctx.globalAlpha = 1;
        }
    } catch {
        ctx.globalAlpha = 1;
    }

    // Gentle unified marsh glaze & crisp shimmering horizon water edge
    const glaze = isSnowy
        ? (isLightMode ? 'rgba(30, 56, 72, 0.20)' : 'rgba(8, 22, 36, 0.28)')
        : (isRainy ? 'rgba(6, 18, 26, 0.30)' : (isLightMode ? 'rgba(10, 44, 52, 0.16)' : 'rgba(4, 16, 26, 0.22)'));
    pRect(0, waterlineY, pw, waterH, glaze);
    pRect(0, waterlineY, pw, 1, isLightMode ? 'rgba(220, 242, 238, 0.42)' : 'rgba(94, 224, 212, 0.22)');

    // Dancing golden beacon & boathouse window reflections across the mirror lagoon
    const reflSources = [
        { x: lm.towerX, maxR: Math.min(waterH - 6, 46), str: isLightMode ? 0.34 : 0.56, wBase: 8 },
        { x: lm.boathouseX + 10, maxR: Math.min(waterH - 8, 32), str: isLightMode ? 0.14 : 0.42, wBase: 7 },
    ];
    reflSources.forEach((src, idx) => {
        for (let r = 0; r < src.maxR; r += 2) {
            const p = r / Math.max(1, src.maxR);
            const drift = Math.round(Math.sin(time * 0.0034 + r * 0.52 + idx * 2.1) * (1.2 + p * 2.8));
            const rw = Math.max(2, Math.round(src.wBase * (1 - p * 0.55)));
            const a = ((1 - p) * src.str).toFixed(2);
            pRect(src.x - Math.floor(rw * 0.5) + drift, waterlineY + 3 + r, rw, 1, `rgba(253, 224, 71, ${a})`);
        }
    });

    // Perspective-scaled horizontal marsh surface sheen streaks (fine & tight near horizon, wider in foreground!)
    for (let s = 0; s < 18; s++) {
        const depthNorm = Math.pow((s + 0.5) / 18, 1.45);
        const sy = waterlineY + 3 + Math.floor(depthNorm * Math.max(8, waterH - 8));
        const speed = 0.0022 + depthNorm * 0.0046;
        const sx = Math.round(((s * 79 + time * speed) % (pw + 48)) - 24);
        const sw = Math.round(4 + depthNorm * 14 + (s % 3) * 2);
        pRect(sx, sy, sw, 1, pal.waterSheen);
    }

    // Concentric surface ripples (more frequent & crisp in rain!)
    const rippleCount = isRainy ? 12 : 4;
    for (let r = 0; r < rippleCount; r++) {
        const speed = isRainy ? 0.044 : 0.011;
        const cyc = ((time * speed + r * 31) % 100) / 100;
        const rx = Math.round(pw * (((r * 0.17 + 0.22) % 0.62) + 0.18));
        const ry = waterlineY + Math.round(waterH * (0.14 + ((r * 23) % 72) / 100));
        const rad = Math.round(2 + cyc * (isRainy ? 9 : 13));
        const alpha = ((1 - cyc) * (isRainy ? 0.42 : 0.28)).toFixed(2);
        const rCol = isRainy ? `rgba(186, 224, 240, ${alpha})` : `rgba(${pal.mistRgb}, ${alpha})`;
        pRect(rx - rad, ry, 2, 1, rCol);
        pRect(rx + rad - 1, ry, 2, 1, rCol);
        pRect(rx - Math.round(rad * 0.55), ry - 1, Math.round(rad * 1.1), 1, `rgba(${pal.mistRgb}, ${(Number(alpha) * 0.55).toFixed(2)})`);
        if (isRainy && cyc < 0.16) pRect(rx, ry - 2, 1, 2, 'rgba(220, 242, 250, 0.72)');
    }
}

// ============================================================================
// BÖLÜM BAŞI: ÖN PLAN SAZLIK SAHNESİ (KAYIK, ADACIKLAR, İSKELE, KÜTÜK & KAYA)
// ============================================================================

const wetPropLRU = new Map();

function getBakedPeatIslet(rx, ry, light, seed) {
    const key = `islet_v1|${rx}|${ry}|${light ? 1 : 0}|${seed}`;
    const cached = wetLruGet(wetPropLRU, key);
    if (cached) return cached;

    const w = rx * 2 + 8;
    const h = ry * 2 + 10;
    const cx = Math.floor(w * 0.5);
    const cy = Math.floor(h * 0.54);
    const surf = wetCreateSurface(w, h);
    const uPal = light ? WET_PAL_U32.day : WET_PAL_U32.night;

    // Submerged dark water contact shadow
    wetPaintDisk(surf, cx, cy + 3, rx + 1, ry * 0.72, wetRgbaToU32(3, 14, 20, 0.48));
    // Sculpted mossy peat tussock body
    for (let dy = -ry; dy <= 2; dy++) {
        const span = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / ((ry + 2.2) * (ry + 2.2)))));
        for (let dx = -span; dx <= span; dx++) {
            const n = wetFastNoise((dx + seed * 7) * 0.32, (dy + seed * 3) * 0.35);
            let col;
            if (dy >= 1) col = uPal.peat[0];
            else if (dy === 0) col = n > 0.5 ? uPal.peat[2] : uPal.peat[1];
            else if (dy < -ry + 2) col = dx < 2 ? uPal.moss[4] : uPal.moss[3];
            else col = n > 0.45 ? uPal.moss[3] : uPal.moss[2];
            surf.setPx(cx + dx, cy + dy, col);
        }
    }
    // Delicate overhanging sedge tips & tiny yellow marsh marigold dots
    for (let dx = -rx + 4; dx <= rx - 4; dx += 4) {
        const hBlade = 2 + wetRandInt(dx + seed, 19, 3);
        surf.fillRect(cx + dx, cy - ry - hBlade + 1, 1, hBlade, uPal.reed[3]);
    }
    surf.setPx(cx - 5, cy - ry + 1, wetHexToU32(light ? '#facc15' : '#94a3b8'));
    surf.setPx(cx + 6, cy - ry + 2, wetHexToU32(light ? '#fde047' : '#cbd5e1'));

    const img = surf.toCanvas();
    wetLruSet(wetPropLRU, key, img, 16);
    return img;
}

function getBakedWoodenPunt(light) {
    const key = `punt_v1|${light ? 1 : 0}`;
    const cached = wetLruGet(wetPropLRU, key);
    if (cached) return cached;

    const w = 38;
    const h = 16;
    const surf = wetCreateSurface(w, h);
    const uPal = light ? WET_PAL_U32.day : WET_PAL_U32.night;
    const bk = uPal.bark;

    // Flat-bottomed weathered wooden marsh skiff/punt (facing left toward open lagoon)
    for (let dy = 0; dy < 7; dy++) {
        const leftX = 3 + dy;
        const rightX = 34 - Math.floor(dy * 0.85);
        const col = dy === 0 ? bk[4] : (dy <= 2 ? bk[3] : (dy <= 4 ? bk[2] : bk[1]));
        surf.fillRect(leftX, 6 + dy, rightX - leftX, 1, col);
    }
    // Dark recessed interior cockpit & wooden bench thwarts
    surf.fillRect(7, 6, 23, 2, bk[0]);
    surf.fillRect(12, 6, 4, 2, bk[4]);
    surf.fillRect(21, 6, 4, 2, bk[4]);
    // Gunwale rim highlight & plank seam
    surf.fillRect(3, 6, 31, 1, bk[5]);
    surf.fillRect(6, 9, 25, 1, bk[0]);
    // Wooden oar resting diagonally across gunwale
    for (let s = 0; s < 14; s++) {
        surf.setPx(14 + s, 5 - Math.floor(s * 0.25), bk[5]);
    }
    surf.fillRect(27, 1, 4, 2, bk[4]);

    const img = surf.toCanvas();
    wetLruSet(wetPropLRU, key, img, 4);
    return img;
}

function getBakedMossyBoulder(light) {
    const key = `frogrock_v1|${light ? 1 : 0}`;
    const cached = wetLruGet(wetPropLRU, key);
    if (cached) return cached;

    const w = 36;
    const h = 20;
    const cx = 18;
    const cy = 12;
    const surf = wetCreateSurface(w, h);
    const uPal = light ? WET_PAL_U32.day : WET_PAL_U32.night;

    // Contact water shadow
    wetPaintDisk(surf, cx, cy + 4, 16, 3.8, wetRgbaToU32(3, 12, 18, 0.52));
    // Sculpted 3D normal-lit river granite boulder with lush emerald moss cap
    for (let dy = -7; dy <= 4; dy++) {
        for (let dx = -14; dx <= 14; dx++) {
            const nx = dx / 13.5;
            const ny = (dy + 1) / 6.5;
            const d2 = nx * nx + ny * ny + (wetFastNoise((dx + 19) * 0.25, (dy + 11) * 0.25) - 0.5) * 0.22;
            if (d2 > 1.0) continue;
            const lightDot = -nx * 0.52 - ny * 0.72 + (wetFastNoise(dx * 0.35 + 4, dy * 0.35) - 0.5) * 0.35;
            let col;
            if (dy <= -3 && nx > -0.78 && nx < 0.72 && lightDot > -0.1) {
                col = lightDot > 0.38 ? uPal.moss[4] : (lightDot > 0.08 ? uPal.moss[3] : uPal.moss[2]);
            } else {
                const ri = Math.max(0, Math.min(4, Math.floor((lightDot + 0.65) * 3.4)));
                col = uPal.rock[ri];
            }
            surf.setPx(cx + dx, cy + dy, col);
        }
    }
    const img = surf.toCanvas();
    wetLruSet(wetPropLRU, key, img, 4);
    return img;
}

function getBakedCypressSnag(light) {
    const key = `snag_v1|${light ? 1 : 0}`;
    const cached = wetLruGet(wetPropLRU, key);
    if (cached) return cached;

    const w = 52;
    const h = 22;
    const surf = wetCreateSurface(w, h);
    const uPal = light ? WET_PAL_U32.day : WET_PAL_U32.night;
    const bk = uPal.cypressBark;
    const ms = uPal.moss;

    // Underwater log shadow
    wetPaintDisk(surf, 25, 16, 22, 3.2, wetRgbaToU32(3, 12, 18, 0.48));
    // Arching half-submerged mossy cypress log (turtle basking perch!)
    wetPaintBezierLimb(surf, 4, 15, 24, 9, 46, 15, 3.0, 4.6, bk, ms, 311);
    // Small gnarled broken branch stub on the right end
    wetPaintBezierLimb(surf, 37, 11, 41, 7, 45, 4, 2.0, 0.9, bk, ms, 312);
    // Soft velvet moss cushions along upper basking ridge
    for (let x = 13; x <= 33; x++) {
        if (wetFastNoise(x * 0.35, 3.2) > 0.38) {
            surf.setPx(x, 10, ms[3]);
            if (x % 3 === 0) surf.setPx(x, 9, ms[4]);
        }
    }

    const img = surf.toCanvas();
    wetLruSet(wetPropLRU, key, img, 4);
    return img;
}

function getBakedShoreBanks(width, height, light, mode) {
    const key = `shorebanks_v1|${width}x${height}|${light ? 1 : 0}|${mode}`;
    const cached = wetLruGet(wetPropLRU, key);
    if (cached) return cached;

    const waterlineY = getWetlandWaterlineY(height);
    const stripTop = Math.max(0, waterlineY - 4);
    const stripH = Math.min(height - stripTop, 42);
    const surf = wetCreateSurface(width, stripH);
    const uPal = light ? WET_PAL_U32.day : WET_PAL_U32.night;
    const isSnowy = mode === 'snow';
    const ms = uPal.moss;
    const bk = uPal.bark;
    const cbk = uPal.cypressBark;

    // 1. Left Willow Mossy Peat Bank & Flared Gnarled Root Buttresses emerging cleanly over the water reflection!
    const leftSpan = Math.round(width * 0.19);
    for (let x = 0; x < leftSpan; x++) {
        const t = x / Math.max(1, leftSpan);
        const bankTop = Math.round((waterlineY - stripTop) + 1 + Math.pow(t, 1.45) * 14 + Math.sin(x * 0.08) * 1.2);
        const bankBot = Math.min(stripH - 3, bankTop + Math.round((1 - t * 0.65) * 20));
        for (let y = bankTop; y <= bankBot; y++) {
            const dy = y - bankTop;
            const n = wetFastNoise(x * 0.22, (y + stripTop) * 0.22);
            const col = dy < 3 ? (isSnowy ? uPal.snow[2] : (n > 0.45 ? ms[3] : ms[2]))
                : (dy < 7 ? uPal.peat[2] : uPal.peat[0]);
            surf.setPx(x, y, col);
        }
        surf.blendRect(x, bankBot + 1, 1, 3, 3, 14, 20, 0.50);
    }
    const wBaseX = Math.round(width * 0.045);
    const wBaseY = (waterlineY - stripTop) + 14;
    wetPaintBezierLimb(surf, wBaseX - 18, wBaseY + 6, wBaseX - 8, wBaseY - 6, wBaseX - 2, 0, 6.2, 4.4, bk, ms, 101);
    wetPaintBezierLimb(surf, wBaseX + 26, wBaseY + 5, wBaseX + 14, wBaseY - 5, wBaseX + 5, 0, 5.5, 4.0, bk, ms, 102);
    wetPaintBezierLimb(surf, wBaseX + 10, wBaseY + 9, wBaseX + 7, wBaseY - 4, wBaseX + 3, 0, 5.2, 4.0, bk, ms, 103);
    // Crisp continuous lower willow trunk joining seamlessly above waterline
    wetPaintBezierLimb(surf, wBaseX + 1, wBaseY + 2, wBaseX + 6, wBaseY - 8, wBaseX + 9, 0, 12.6, 11.4, bk, ms, 110);

    // 2. Right Bald Cypress Mossy Bank, Buttressed Fluted Base & Iconic Protruding Cypress Knees!
    const bankStart = Math.round(width * 0.80);
    for (let x = bankStart; x < width; x++) {
        const t = (width - 1 - x) / Math.max(1, width - bankStart);
        const bankTop = Math.round((waterlineY - stripTop) + 1 + Math.pow(t, 1.45) * 14 + Math.cos(x * 0.08) * 1.2);
        const bankBot = Math.min(stripH - 3, bankTop + Math.round((1 - t * 0.68) * 22));
        for (let y = bankTop; y <= bankBot; y++) {
            const dy = y - bankTop;
            const n = wetFastNoise(x * 0.22, (y + stripTop) * 0.22);
            const col = dy < 3 ? (isSnowy ? uPal.snow[2] : (n > 0.45 ? ms[3] : ms[2]))
                : (dy < 7 ? uPal.peat[2] : uPal.peat[0]);
            surf.setPx(x, y, col);
        }
        surf.blendRect(x, bankBot + 1, 1, 3, 3, 14, 20, 0.50);
    }

    const cBaseX = Math.round(width * 0.948);
    const cBaseY = (waterlineY - stripTop) + 15;
    const topY = Math.round(height * 0.18);
    const absBaseY = waterlineY + 15;
    for (let y = 0; y <= Math.min(stripH - 2, cBaseY + 6); y++) {
        const absY = stripTop + y;
        const prog = (absY - topY) / Math.max(1, absBaseY + 6 - topY);
        const bellFlare = prog > 0.58 ? Math.pow((prog - 0.58) / 0.42, 1.85) * 17 : 0;
        const halfW = Math.round(4.6 + prog * 6.4 + bellFlare);
        const swayX = Math.round(Math.sin(prog * Math.PI) * -4);
        const cx = cBaseX + swayX;
        for (let dx = -halfW; dx <= halfW; dx++) {
            const px = cx + dx;
            if (px < 0 || px >= width) continue;
            const u = dx / Math.max(1, halfW);
            const flute = Math.sin(u * Math.PI * 3.5 + wetFastNoise(px * 0.2, absY * 0.06) * 1.4) * 0.26;
            const n = wetFastNoise(px * 0.35, absY * 0.14);
            const lit = 0.48 - u * 0.44 + flute + (n - 0.5) * 0.28;
            let col = cbk[Math.max(0, Math.min(cbk.length - 1, Math.floor(lit * cbk.length)))];
            if (prog > 0.76 && u < 0.2 && n > 0.56) col = ms[u < -0.35 ? 3 : 2];
            surf.setPx(px, y, col);
        }
    }

    // Crisp Sculpted Bald Cypress Knees emerging cleanly above the water reflection!
    const knees = [
        { ox: -56, oy: 7, h: 11, w: 3 },
        { ox: -45, oy: 10, h: 15, w: 4 },
        { ox: -35, oy: 6, h: 12, w: 3 },
        { ox: -25, oy: 12, h: 16, w: 4 },
        { ox: -16, oy: 8, h: 11, w: 3 },
    ];
    knees.forEach((kn, idx) => {
        const kx = cBaseX + kn.ox;
        const ky = Math.min(stripH - 3, cBaseY + kn.oy);
        surf.blendRect(kx - kn.w - 1, ky, kn.w * 2 + 2, 2, 3, 14, 20, 0.50);
        for (let y = 0; y < kn.h; y++) {
            const p = y / kn.h;
            const hw = Math.max(1, Math.round(kn.w * (1 - p * 0.65)));
            surf.fillRect(kx - hw, ky - y, hw * 2, 1, cbk[1]);
            surf.fillRect(kx - hw, ky - y, Math.max(1, hw), 1, p > 0.62 ? cbk[4] : cbk[3]);
            if (y < 3) surf.setPx(kx - hw, ky - y, ms[2 + (idx & 1)]);
        }
        surf.setPx(kx - 1, ky - kn.h, cbk[5]);
    });

    const img = surf.toCanvas();
    wetLruSet(wetPropLRU, key, img, 8);
    return img;
}

export function drawWetlandForegroundStage(time) {
    const lm = getWetlandLandmarks(pw, ph);
    const light = isLightMode;
    const pal = getWetlandPalette(light);
    const mode = getWetlandWeatherMode();

    // 0. Solid Foreground Mossy Tree Banks, Willow Root Crown & Protruding Bald Cypress Knees (above water reflection!)
    const shoreImg = getBakedShoreBanks(pw, ph, light, mode);
    ctx.drawImage(shoreImg, 0, Math.max(0, lm.waterlineY - 4));

    // 1. Tethered Wooden Punt (Rowboat) bobbing softly beside the right boathouse dock
    const boatBob = Math.round(Math.sin(time * 0.0020) * 1.1);
    const bx = lm.boatX;
    const by = lm.boatY + boatBob;
    // Soft water reflection & ripple beneath boat hull
    pRect(bx - 16, by + 6, 32, 3, 'rgba(3, 14, 20, 0.44)');
    pRect(bx - 18, by + 7, 36, 1, light ? 'rgba(216, 240, 238, 0.34)' : 'rgba(94, 224, 212, 0.16)');
    const puntImg = getBakedWoodenPunt(light);
    ctx.drawImage(puntImg, bx - 19, by - 7);
    // Slack curved mooring rope connecting boat bow to boathouse bollard
    const bollardX = lm.boathouseX - 25;
    const bollardY = lm.boathouseY - 10;
    for (let s = 0; s <= 12; s++) {
        const t = s / 12;
        const rx = Math.round((bx + 14) + (bollardX - (bx + 14)) * t);
        const ry = Math.round((by - 1) + (bollardY - (by - 1)) * t + Math.sin(t * Math.PI) * 3.5);
        pRect(rx, ry, 1, 1, pal.thatch[3]);
    }

    // 2. Three Depth-Graded Mid-Lagoon Mossy Peat Islets (far small bar -> mid-right -> mid-left!)
    [lm.isletFar, lm.islet2, lm.islet1].forEach((isl, idx) => {
        const img = getBakedPeatIslet(isl.rx, isl.ry, light, 11 + idx * 17);
        ctx.drawImage(img, isl.cx - Math.floor(img.width * 0.5), isl.y - Math.floor(img.height * 0.54));
        const ripShift = Math.round(Math.sin(time * 0.002 + idx * 2) * (0.8 + idx * 0.4));
        pRect(isl.cx - isl.rx + 2 + ripShift, isl.y + (idx === 0 ? 2 : 3), (isl.rx - 2) * 2, 1, light ? 'rgba(216, 242, 240, 0.30)' : 'rgba(94, 224, 212, 0.14)');
    });

    // 3. Weathered Timber Fisherman's Pier & Gently Swaying Wrought-Iron Storm Lantern (Left Foreground)
    const py = lm.pierDeckY;
    const pierW = lm.pierEndX;
    const bk = pal.bark;
    // Diagonal timber bracing under pier deck
    for (let b = 0; b < 18; b++) {
        const offY = Math.round(b * 0.52);
        pRect(lm.pierPosts[0] + 3 + b, py + 3 + offY, 2, 1, bk[0]);
        pRect(lm.pierPosts[1] + 3 + b, py + 3 + offY, 2, 1, bk[0]);
    }
    // Sturdy moss-ringed pier pilings plunging into the lagoon with reflections
    lm.pierPosts.forEach((px, idx) => {
        const waterBaseY = Math.min(ph - 6, py + 22 + idx * 4);
        const postH = waterBaseY - (py - 9);
        pRect(px, py - 9, 4, postH, bk[1]);
        pRect(px, py - 9, 1, postH, bk[4]);
        pRect(px + 3, py - 9, 1, postH, bk[0]);
        pRect(px, py - 10, 4, 1, bk[5]); // weathered sunlit piling cap
        // Moss collar right above waterline
        pRect(px, waterBaseY - 4, 4, 4, pal.moss[1]);
        pRect(px, waterBaseY - 3, 2, 2, pal.moss[3]);
        // Waterline contact shadow, ripple & dark piling reflection
        pRect(px - 2, waterBaseY, 8, 2, 'rgba(3, 12, 18, 0.48)');
        pRect(px - 4, waterBaseY + 1, 12, 1, light ? 'rgba(216, 242, 240, 0.36)' : 'rgba(94, 224, 212, 0.18)');
        for (let ry = 1; ry <= 6; ry++) {
            const rShift = Math.round(Math.sin(time * 0.0026 + ry + idx) * 1.1);
            pRect(px + rShift, waterBaseY + ry * 2, 4, 1, 'rgba(6, 18, 28, 0.34)');
        }
    });
    // Horizontal pier stringer & individual textured cedar deck planks
    pRect(0, py + 3, pierW, 2, bk[0]);
    pRect(0, py, pierW, 3, bk[2]);
    pRect(0, py, pierW, 1, bk[4]);
    for (let px = 2; px < pierW - 2; px += 6) {
        pRect(px, py - 1, 5, 1, bk[4]);
        pRect(px, py - 1, 2, 1, bk[5]);
        pRect(px + 4, py, 1, 3, bk[0]);
    }
    // Graceful sagging mooring rope connecting pier posts (leaves center post top clean for Kingfisher!)
    const drawPierRope = (xA, xB) => {
        const span = Math.max(1, xB - xA);
        for (let s = 0; s <= span; s++) {
            const t = s / span;
            const ry = Math.round((py - 6) + Math.sin(t * Math.PI) * 3.8);
            pRect(xA + s, ry, 1, 1, t < 0.5 ? pal.thatch[3] : pal.thatch[2]);
        }
    };
    drawPierRope(lm.pierPosts[0] + 4, lm.pierPosts[1] - 1);
    drawPierRope(lm.pierPosts[1] + 4, lm.pierPosts[2] - 1);

    // Coiled mooring rope resting neatly on the pier near the first post
    const ropeX = lm.pierPosts[0] + 10;
    pRect(ropeX, py - 2, 6, 2, pal.thatch[2]);
    pRect(ropeX + 1, py - 3, 4, 2, pal.thatch[4]);
    pRect(ropeX + 2, py - 2, 2, 1, pal.thatch[1]);

    // Ornate curved wrought-iron lantern arm & swaying warm amber storm lantern at outer pier post
    const postOuter = lm.pierPosts[2];
    const sway = Math.round(Math.sin(time * 0.0022) * 1.1);
    const lx = postOuter + 9 + sway;
    const ly = py - 5;
    pRect(postOuter + 3, py - 9, 8, 1, '#1e293b');
    pRect(postOuter + 4, py - 8, 2, 1, '#334155');
    pRect(postOuter + 9, py - 8, 2, 1, '#1e293b');
    pRect(lx, py - 8, 1, 3, '#475569'); // chain
    // Warm flickering radial lantern glow
    const lFlick = 0.84 + 0.16 * Math.sin(time * 0.0075);
    const lGlowA = (light ? 0.16 : 0.34) * lFlick;
    pRect(lx - 7, ly - 5, 15, 14, `rgba(251, 191, 36, ${(lGlowA * 0.45).toFixed(2)})`);
    pRect(lx - 4, ly - 2, 9, 8, `rgba(253, 224, 71, ${(lGlowA * 0.85).toFixed(2)})`);
    // Lantern brass hood, glass core & base
    pRect(lx - 2, ly - 1, 5, 1, '#334155');
    pRect(lx - 1, ly - 2, 3, 1, '#475569');
    pRect(lx - 2, ly, 5, 4, '#f59e0b');
    pRect(lx - 1, ly, 3, 4, '#fde047');
    pRect(lx, ly + 1, 1, 2, '#ffffff');
    pRect(lx - 2, ly + 4, 5, 1, '#1e293b');
    // Dancing warm amber reflection column right below the pier lantern!
    const lWaterY = Math.min(ph - 4, py + 26);
    for (let r = 0; r < Math.min(26, ph - lWaterY); r += 2) {
        const dShift = Math.round(Math.sin(time * 0.0038 + r * 0.7) * (1.2 + r * 0.12));
        const rw = Math.max(2, 6 - Math.floor(r * 0.16));
        const ra = ((1 - r / 26) * (light ? 0.30 : 0.52) * lFlick).toFixed(2);
        pRect(lx - Math.floor(rw * 0.5) + dShift, lWaterY + r, rw, 1, `rgba(253, 224, 71, ${ra})`);
    }

    // 4. Sunken Mossy Cypress Snag (Right-Center Foreground — Turtle Basking Perch)
    const snagImg = getBakedCypressSnag(light);
    ctx.drawImage(snagImg, lm.snagX - 26, lm.snagY - 14);
    pRect(lm.snagX - 22, lm.snagY + 3, 44, 1, light ? 'rgba(216, 242, 240, 0.30)' : 'rgba(94, 224, 212, 0.14)');

    // 5. Sculpted Mossy Granite Frog Boulder (Right Foreground)
    const rockImg = getBakedMossyBoulder(light);
    ctx.drawImage(rockImg, lm.frogRockX - 18, lm.frogRockY - 12);
    pRect(lm.frogRockX - 15, lm.frogRockY + 5, 30, 1, light ? 'rgba(216, 242, 240, 0.34)' : 'rgba(94, 224, 212, 0.16)');
}

// ============================================================================
// BÖLÜM BAŞI: EL YAPIMI PİKSEL SANATI SAZLIK CANLILARI (4 ETKİLEŞİMLİ KAHRAMAN!)
// 1. Büyük Mavi Balıkçıl (64x64px)   2. Boyalı Su Kaplumbağası & Yavrusu (40x24px)
// 3. Zümrüt Bataklık Kurbağası       4. Turkuaz Yalıçapkını (İskele Direğinde)
// ============================================================================

const wetWildlifeLRU = new Map();

/**
 * 1. HERO GREAT BLUE HERON (64x64px baked frames, anchor at x=30, footY=60)
 * Hand-sculpted layered slate-blue plumage, sinuous S-curved neck, flowing black occipital plumes,
 * golden-amber spear bill, articulated wading legs & massive spread wings on click!
 */
function getBakedWetlandHeron(pose, light, blink) {
    const key = `heron_v3|${pose}|${light ? 1 : 0}|${blink ? 1 : 0}`;
    const cached = wetLruGet(wetWildlifeLRU, key);
    if (cached) return cached;

    const W = 68;
    const H = 66;
    const surf = wetCreateSurface(W, H);

    // Hue-shifted Great Blue Heron plumage palette (zero flat grey blocks!)
    const deep = wetHexToU32(light ? '#1b2b40' : '#0f1c2e');
    const dark = wetHexToU32(light ? '#2d4561' : '#1b314a');
    const mid = wetHexToU32(light ? '#4a6b8a' : '#2e4e6e');
    const lit = wetHexToU32(light ? '#789ab8' : '#4f7696');
    const silver = wetHexToU32(light ? '#b5cde0' : '#85adc9');
    const white = wetHexToU32(light ? '#f2f6fa' : '#cce0ed');
    const cream = wetHexToU32(light ? '#dce7f0' : '#a4c0d4');
    const plume = wetHexToU32('#0d1624');
    const legDark = wetHexToU32(light ? '#4d5d66' : '#3d586e');
    const legMid = wetHexToU32(light ? '#879aa3' : '#6c92ad');
    const legHi = wetHexToU32(light ? '#cbd9e0' : '#b2d5eb');
    const billDark = wetHexToU32('#b86f18');
    const billMain = wetHexToU32('#eab308');
    const billHi = wetHexToU32('#fef08a');
    const eyeCol = wetHexToU32('#fde047');
    const pupil = wetHexToU32('#090d16');
    const rim = !light ? wetHexToU32('#5eead4') : 0;

    const isWings = pose.startsWith('wings_');
    const wingStage = isWings ? Number(pose.split('_')[1]) : 0;
    const isStalk = pose === 'stalk';
    const isStrike = pose === 'strike';
    const breath = pose === 'idle_1' ? 1 : 0;

    const footY = 60;
    const hipX = 29;
    const hipY = 39 + breath;

    // A. Articulated slender wading legs with crisp knee/ankle joints & unmistakable splayed 4-toed heron feet!
    if (isWings) {
        // Clearly visible backlit wading legs dangling & trailing gracefully beneath the lifted heron!
        const legSwing = wingStage === 1 ? -2 : (wingStage === 3 ? 2 : 0);
        // Rear leg (darker shaded inner leg + bright ankle/toes)
        wetPaintCapsule(surf, hipX - 3, hipY + 3, hipX - 8 + legSwing, hipY + 12, 1.15, 0.90, legDark);
        wetPaintCapsule(surf, hipX - 8 + legSwing, hipY + 12, hipX - 11 + legSwing, hipY + 21, 0.90, 0.78, legMid);
        surf.setPx(hipX - 8 + legSwing, hipY + 12, legHi);
        // Unmistakable splayed rear heron foot (3 long front toes + rear hallux toe!)
        const rfX = hipX - 11 + legSwing;
        const rfY = hipY + 21;
        surf.fillRect(rfX - 4, rfY, 4, 1, legMid);
        surf.fillRect(rfX - 2, rfY + 1, 4, 1, legHi);
        surf.fillRect(rfX + 1, rfY + 2, 3, 1, legHi);
        surf.fillRect(rfX + 1, rfY, 3, 1, legMid);

        // Front leg (vivid sunlit front highlight so legs & toes POP cleanly against dark lagoon water!)
        wetPaintCapsule(surf, hipX + 3, hipY + 3, hipX + legSwing * 0.5, hipY + 12, 1.20, 0.95, legMid);
        wetPaintCapsule(surf, hipX + legSwing * 0.5, hipY + 12, hipX - 2 + legSwing, hipY + 22, 0.95, 0.82, legHi);
        surf.setPx(hipX + legSwing * 0.5, hipY + 12, white);
        // Unmistakable splayed front heron foot (clearly spread long slender toes!)
        const ffX = hipX - 2 + legSwing;
        const ffY = hipY + 22;
        surf.fillRect(ffX - 4, ffY, 4, 1, legMid);
        surf.fillRect(ffX - 1, ffY + 1, 5, 1, legHi);
        surf.fillRect(ffX + 2, ffY + 2, 3, 1, legHi);
        surf.fillRect(ffX + 2, ffY, 4, 1, white);
        // Feathered upper thighs
        wetPaintDisk(surf, hipX - 3, hipY + 3, 2.5, 2.6, dark);
        wetPaintDisk(surf, hipX + 3, hipY + 3, 2.6, 2.7, mid);
    } else {
        // Rear leg stepped slightly back, front leg braced firmly in shallow water with spread toes
        wetPaintCapsule(surf, hipX - 2, hipY + 2, hipX - 5, hipY + 11, 1.08, 0.82, legDark);
        wetPaintCapsule(surf, hipX - 5, hipY + 11, hipX - 3, footY, 0.82, 0.70, legMid);
        surf.fillRect(hipX - 6, footY, 7, 1, legMid);
        surf.fillRect(hipX - 4, footY + 1, 4, 1, legDark);
        // Front leg
        wetPaintCapsule(surf, hipX + 3, hipY + 2, hipX + 2, hipY + 11, 1.10, 0.88, legMid);
        wetPaintCapsule(surf, hipX + 2, hipY + 11, hipX + 4, footY, 0.88, 0.74, legHi);
        surf.fillRect(hipX + 1, footY, 8, 1, legHi);
        surf.fillRect(hipX + 3, footY + 1, 5, 1, legMid);
        // Feathered upper thighs
        wetPaintDisk(surf, hipX - 2, hipY + 3, 2.3, 2.5, dark);
        wetPaintDisk(surf, hipX + 3, hipY + 3, 2.4, 2.6, mid);
    }

    // B. Back Spread Wing (drawn behind torso — 4-stage full upstroke/mid/downstroke wingbeat cycle!)
    if (isWings) {
        const lift = wingStage === 1 ? -16 : (wingStage === 2 ? -6 : (wingStage === 3 ? 6 : -3));
        const tipSlope = wingStage === 3 ? 4 : -6;
        const wSpanX = wingStage === 1 ? 24 : (wingStage === 3 ? 21 : 20);
        for (let s = 0; s <= 24; s++) {
            const t = s / 24;
            const wx = hipX - 2 - t * wSpanX;
            const wy = (hipY - 5) + lift * Math.sin(t * Math.PI * 0.78) + t * tipSlope;
            const featherLen = Math.round(7 + Math.sin(t * Math.PI) * 6);
            surf.fillRect(wx, wy, 2, featherLen, t > 0.62 ? deep : dark);
            surf.fillRect(wx, wy, 2, Math.max(2, Math.floor(featherLen * 0.45)), mid);
            if (t < 0.75) surf.setPx(wx, wy, lit);
            if (t > 0.55 && (s % 3 === 0)) {
                surf.fillRect(wx - 1, wy + featherLen - 2, 2, 3, plume);
            }
        }
    }

    // C. Sculpted Torso, Layered Folded Wing Coverts & Tapered Tail Plumes
    const bodyTilt = isStrike ? 4 : (isStalk ? 2 : 0);
    // Tapered dark tail feathers sloping down-left
    wetPaintCapsule(surf, hipX - 14, hipY + 4 - bodyTilt * 0.4, hipX - 5, hipY + 1, 1.6, 4.4, deep);
    wetPaintCapsule(surf, hipX - 11, hipY + 3 - bodyTilt * 0.4, hipX - 4, hipY, 1.4, 3.8, dark);
    // Main oval plumage body (upper sunlit slate -> mid blue-grey -> cool belly -> snowy chest plumes!)
    wetPaintDisk(surf, hipX, hipY - 2, 10.5, 6.2, dark);
    wetPaintDisk(surf, hipX - 0.5, hipY - 3, 9.6, 5.2, mid);
    wetPaintDisk(surf, hipX - 1.5, hipY - 4.5, 7.6, 3.4, lit);
    wetPaintDisk(surf, hipX - 2.0, hipY - 5.2, 5.2, 1.8, silver);
    // Shaggy cascading snowy-white chest plumes at front breast
    wetPaintDisk(surf, hipX + 7.5, hipY - 2.5 + bodyTilt * 0.3, 4.2, 4.4, cream);
    wetPaintDisk(surf, hipX + 8.5, hipY - 3.5 + bodyTilt * 0.3, 3.2, 3.2, white);
    // Dark navy-black shoulder patch (signature Great Blue Heron field mark!)
    wetPaintDisk(surf, hipX + 3.5, hipY - 5.5, 3.4, 2.0, plume);
    // Crisp layered scapular & covert feather scallops across the folded wing
    if (!isWings) {
        for (let f = 0; f < 4; f++) {
            surf.fillRect(hipX - 8 + f * 3, hipY - 3 + (f & 1), 3, 1, deep);
            surf.fillRect(hipX - 7 + f * 3, hipY - 4 + (f & 1), 2, 1, silver);
        }
    }

    // D. Sinuous S-Curved Neck, White Crown, Black Eye-Plume & Golden Spear Bill!
    let headX = hipX + 12;
    let headY = hipY - 20 + breath;
    if (isStalk) {
        headX = hipX + 17;
        headY = hipY - 14;
    } else if (isStrike) {
        headX = hipX + 20;
        headY = hipY + 8;
    } else if (isWings) {
        headX = hipX + 14;
        headY = hipY - 22;
    }

    const neckStartX = hipX + 7;
    const neckStartY = hipY - 4;
    const neckCtrlX = isStrike ? (hipX + 18) : (isStalk ? (hipX + 10) : (hipX + 5));
    const neckCtrlY = isStrike ? (hipY - 5) : (hipY - 13);
    // Neck shaded back + bright cream-white front throat stripe
    const nSteps = 22;
    for (let i = 0; i <= nSteps; i++) {
        const t = i / nSteps;
        const inv = 1 - t;
        const nx = inv * inv * neckStartX + 2 * inv * t * neckCtrlX + t * t * headX;
        const ny = inv * inv * neckStartY + 2 * inv * t * neckCtrlY + t * t * headY;
        const r = 2.7 - t * 0.85;
        wetPaintDisk(surf, nx - 0.5, ny, r, r, mid);
        wetPaintDisk(surf, nx + 0.6, ny, r * 0.72, r * 0.78, cream);
        if (i % 4 === 0 && t > 0.15 && t < 0.85) {
            surf.setPx(nx + 0.2, ny, deep); // delicate vertical heron neck streaks!
        }
    }

    // Head, snowy white crown & iconic swept-back black occipital plume
    wetPaintDisk(surf, headX, headY, 3.6, 2.7, white);
    wetPaintDisk(surf, headX - 0.5, headY - 1.2, 3.0, 1.4, white);
    // Bold black eyebrow stripe sweeping behind eye into long graceful trailing crest plumes!
    surf.fillRect(headX - 3, headY - 2, 6, 1, plume);
    wetPaintCapsule(surf, headX - 3, headY - 2, headX - 10, headY - 4 + (isStrike ? 4 : 0), 0.9, 0.45, plume);
    surf.setPx(headX - 11, headY - 3 + (isStrike ? 4 : 0), dark);
    // Expressive bright golden eye (blinks naturally!)
    if (blink) {
        surf.fillRect(headX + 1, headY - 1, 2, 1, mid);
    } else {
        surf.fillRect(headX + 1, headY - 1, 2, 2, eyeCol);
        surf.setPx(headX + 2, headY - 1, pupil);
    }

    // Long razor-sharp golden-amber heron spear bill!
    const billAng = isStrike ? 0.58 : (isStalk ? 0.18 : 0.04);
    const bCos = Math.cos(billAng);
    const bSin = Math.sin(billAng);
    for (let b = 0; b <= 11; b++) {
        const bx = headX + 3 + b * bCos;
        const by = headY + b * bSin;
        const thick = b < 4 ? 2 : 1;
        surf.fillRect(bx, by, 1, thick, b < 8 ? billMain : billDark);
        if (b < 7) surf.setPx(bx, by, billHi);
    }

    // E. Foreground Spread Wing (4-phase sweeping upstroke -> mid -> powerful downstroke!)
    if (isWings) {
        const lift = wingStage === 1 ? -18 : (wingStage === 2 ? -7 : (wingStage === 3 ? 6 : -4));
        const tipSlope = wingStage === 3 ? 4 : -5;
        const wSpanX = wingStage === 1 ? 23 : (wingStage === 3 ? 21 : 19);
        for (let s = 0; s <= 24; s++) {
            const t = s / 24;
            const wx = hipX + 1 + t * wSpanX;
            const wy = (hipY - 4) + lift * Math.sin(t * Math.PI * 0.76) + t * tipSlope;
            const featherLen = Math.round(7 + Math.sin(t * Math.PI) * 6);
            surf.fillRect(wx, wy, 2, featherLen, t > 0.65 ? deep : mid);
            surf.fillRect(wx, wy, 2, Math.max(2, Math.floor(featherLen * 0.48)), lit);
            if (t < 0.78) surf.setPx(wx, wy, silver);
            if (t > 0.55 && (s % 3 === 0)) {
                surf.fillRect(wx + 1, wy + featherLen - 2, 2, 3, plume);
            }
        }
    }

    // Subtle 1px teal moonlight rim along upper crown & back plumage at night (preserving warm golden spear-bill!)
    if (rim) {
        for (let y = 1; y < H - 18; y++) {
            const row = y * W;
            for (let x = 2; x < W - 2; x++) {
                const cur = surf.data[row + x];
                if (cur !== 0 && surf.data[(y - 1) * W + x] === 0) {
                    if (cur !== plume && cur !== billMain && cur !== billHi && cur !== billDark && cur !== eyeCol && cur !== pupil) {
                        surf.data[row + x] = rim;
                    }
                }
            }
        }
    }

    const img = surf.toCanvas();
    wetLruSet(wetWildlifeLRU, key, img, 32);
    return img;
}

/**
 * 2. BASKING PAINTED POND TURTLE + TINY BABY HATCHLING (40x24px baked frames)
 * Hexagonal olive-emerald carapace with golden-amber scute sutures & crimson marginal edge!
 */
function getBakedWetlandTurtle(pose, light, blink) {
    const key = `wturt_v2|${pose}|${light ? 1 : 0}|${blink ? 1 : 0}`;
    const cached = wetLruGet(wetWildlifeLRU, key);
    if (cached) return cached;

    const W = 40;
    const H = 24;
    const surf = wetCreateSurface(W, H);

    const shDeep = wetHexToU32(light ? '#0c2420' : '#06151a');
    const shDark = wetHexToU32(light ? '#184232' : '#0e2c2b');
    const shMid = wetHexToU32(light ? '#2b6641' : '#1b4a42');
    const shLit = wetHexToU32(light ? '#4d8f50' : '#30705e');
    const scuteGold = wetHexToU32(light ? '#d4a638' : '#7a8a48');
    const marginRed = wetHexToU32(light ? '#c94332' : '#7d3034');
    const skinDark = wetHexToU32(light ? '#1c4f3b' : '#113336');
    const skinMid = wetHexToU32(light ? '#378252' : '#235c50');
    const skinStripe = wetHexToU32(light ? '#e8c958' : '#8cb87a');
    const cheekRed = wetHexToU32('#ef4444');
    const eyeCol = wetHexToU32('#fef08a');
    const pupil = wetHexToU32('#090d16');

    const isTucked = pose === 'tucked';
    const isSwim = pose === 'swim';
    const cx = 21;
    const cy = 15;

    // Legs / webbed feet
    if (isSwim) {
        // Sweeping outstretched swimming flippers
        wetPaintCapsule(surf, cx - 7, cy + 2, cx - 13, cy + 5, 2.0, 1.2, skinDark);
        wetPaintCapsule(surf, cx + 8, cy + 2, cx + 14, cy + 4, 2.0, 1.2, skinMid);
    } else if (!isTucked) {
        // Sturdy clawed feet gripping the mossy cypress log
        surf.fillRect(cx - 9, cy + 2, 4, 4, skinDark);
        surf.fillRect(cx - 10, cy + 5, 4, 1, skinMid);
        surf.fillRect(cx + 5, cy + 2, 4, 4, skinMid);
        surf.fillRect(cx + 5, cy + 5, 5, 1, skinStripe);
    }

    // Little pointed tail on right
    if (!isTucked) {
        surf.fillRect(cx + 9, cy + 1, 4, 2, skinDark);
        surf.setPx(cx + 13, cy + 2, skinMid);
    }

    // Domed Painted Turtle Carapace with organic hexagonal scute facets & crimson marginal rim (NO straight + cross!)
    for (let dy = -7; dy <= 2; dy++) {
        const span = Math.round(10.5 * Math.sqrt(Math.max(0, 1 - ((dy + 1) * (dy + 1)) / 49)));
        for (let dx = -span; dx <= span; dx++) {
            let col;
            if (dy >= 1) {
                col = (Math.abs(dx) % 3 === 1) ? marginRed : shDeep;
            } else if (dy === 0) {
                col = shDark;
            } else {
                // Organic curved hexagonal scute seams
                const hexSeam = (dy === -2 && Math.abs(dx) < span - 1 && (Math.abs(dx) % 4 === 1 || Math.abs(dx) % 4 === 2))
                    || (dy === -5 && Math.abs(dx) <= 4)
                    || (Math.abs(dx - (dy * 0.35)) < 0.75 && dy > -5 && dy < 0)
                    || (Math.abs(dx + 5 + dy * 0.25) < 0.70 && dy > -5 && dy < 0)
                    || (Math.abs(dx - 5 - dy * 0.25) < 0.70 && dy > -5 && dy < 0);
                const lit = (-dx * 0.42 - dy * 0.82) / 10;
                col = hexSeam ? shDeep : (lit > 0.38 ? shLit : (lit > 0.04 ? shMid : shDark));
                if (dy === -6 && dx >= -3 && dx <= 1) col = scuteGold; // warm sunlit top ridge sheen
            }
            surf.setPx(cx + dx, cy + dy, col);
        }
    }
    // Golden plastron underside edge
    surf.fillRect(cx - 8, cy + 2, 17, 1, scuteGold);

    // Stretched inquisitive neck & painted head (facing LEFT toward open marsh!)
    if (!isTucked) {
        const neckUp = isSwim ? 0 : -2;
        wetPaintCapsule(surf, cx - 8, cy - 1, cx - 14, cy - 3 + neckUp, 2.1, 1.8, skinDark);
        wetPaintCapsule(surf, cx - 8, cy - 1.5, cx - 14, cy - 3.5 + neckUp, 1.4, 1.2, skinMid);
        surf.fillRect(cx - 13, cy - 2 + neckUp, 5, 1, skinStripe); // golden neck stripe
        // Head + crimson ear-patch + bright golden eye
        wetPaintDisk(surf, cx - 15, cy - 4 + neckUp, 3.0, 2.3, skinMid);
        surf.fillRect(cx - 14, cy - 3 + neckUp, 2, 1, cheekRed);
        if (!blink) {
            surf.fillRect(cx - 17, cy - 5 + neckUp, 2, 2, eyeCol);
            surf.setPx(cx - 17, cy - 5 + neckUp, pupil);
        } else {
            surf.fillRect(cx - 17, cy - 4 + neckUp, 2, 1, skinDark);
        }
    }

    // Adorable tiny baby hatchling turtle perched piggyback on the basking parent (when idle!)
    if (!isSwim && !isTucked) {
        const bx = cx + 2;
        const by = cy - 8;
        surf.fillRect(bx - 3, by, 7, 2, shDark);
        surf.fillRect(bx - 2, by - 1, 5, 2, shLit);
        surf.setPx(bx, by - 1, scuteGold);
        surf.fillRect(bx - 5, by - 1, 2, 2, skinMid);
        surf.setPx(bx - 5, by - 1, eyeCol);
    }

    const img = surf.toCanvas();
    wetLruSet(wetWildlifeLRU, key, img, 16);
    return img;
}

/**
 * 3. EMERALD MARSH BULLFROG (26x22px baked frames — facing LEFT toward lagoon)
 * Prominent golden-ringed bulging eyes, mottled jade-olive back, inflatable vocal sac & leap pose!
 */
function getBakedWetlandFrog(pose, light, blink) {
    const key = `wfrog_v2|${pose}|${light ? 1 : 0}|${blink ? 1 : 0}`;
    const cached = wetLruGet(wetWildlifeLRU, key);
    if (cached) return cached;

    const W = 26;
    const H = 22;
    const surf = wetCreateSurface(W, H);

    const fDeep = wetHexToU32(light ? '#0c291e' : '#06181a');
    const fDark = wetHexToU32(light ? '#1b4f32' : '#0f332f');
    const fMid = wetHexToU32(light ? '#338042' : '#1f5e48');
    const fLit = wetHexToU32(light ? '#6ab352' : '#3d8f66');
    const fHi = wetHexToU32(light ? '#b5db74' : '#73c78e');
    const belly = wetHexToU32(light ? '#e3e8b5' : '#8cb39c');
    const sacCol = wetHexToU32(light ? '#f6e79d' : '#a6c493');
    const sacHi = wetHexToU32(light ? '#fffbe0' : '#d6ebd1');
    const eyeGold = wetHexToU32('#facc15');
    const pupil = wetHexToU32('#090d16');

    const isCroak = pose === 'croak';
    const isLeap = pose === 'leap';
    const cx = 13;
    const cy = isLeap ? 11 : 15;

    if (isLeap) {
        // Extended aerodynamic mid-leap frog silhouette!
        wetPaintCapsule(surf, cx + 2, cy + 1, cx + 10, cy + 5, 2.4, 1.1, fDark);
        wetPaintCapsule(surf, cx + 1, cy + 1, cx + 9, cy + 4, 1.6, 0.8, fMid);
        wetPaintDisk(surf, cx - 1, cy - 1, 5.6, 3.6, fMid);
        wetPaintDisk(surf, cx - 1.5, cy - 2, 4.4, 2.2, fLit);
        wetPaintCapsule(surf, cx - 4, cy + 1, cx - 8, cy + 4, 1.3, 0.8, fLit);
        // Bulging eyes
        wetPaintDisk(surf, cx - 4, cy - 4.5, 2.0, 2.0, fLit);
        surf.fillRect(cx - 5, cy - 5, 2, 2, eyeGold);
        surf.setPx(cx - 5, cy - 5, pupil);
    } else {
        // Grounded folded powerful hind haunches
        wetPaintDisk(surf, cx + 4, cy + 1, 4.2, 3.6, fDeep);
        wetPaintDisk(surf, cx + 4, cy + 0.5, 3.4, 2.8, fDark);
        wetPaintDisk(surf, cx + 3.5, cy - 0.5, 2.2, 1.6, fMid);
        surf.fillRect(cx + 1, cy + 4, 7, 1, fDark);

        // Plump crouched body & sunlit mottled emerald back
        wetPaintDisk(surf, cx, cy, 6.2, 4.6, fDark);
        wetPaintDisk(surf, cx - 0.5, cy - 1, 5.4, 3.8, fMid);
        wetPaintDisk(surf, cx - 1, cy - 2.2, 4.2, 2.2, fLit);
        surf.setPx(cx - 1, cy - 3, fHi);
        surf.setPx(cx + 2, cy - 2, fDeep); // natural olive dorsal spot
        surf.setPx(cx, cy - 1, fDeep);

        // Front supporting webbed foreleg
        wetPaintCapsule(surf, cx - 4, cy + 1, cx - 6, cy + 4, 1.2, 0.9, fMid);
        surf.fillRect(cx - 8, cy + 4, 4, 1, fDark);

        // Cream belly / Inflated glistening vocal sac when croaking!
        if (isCroak) {
            wetPaintDisk(surf, cx - 6.5, cy + 1.5, 3.8, 3.4, sacCol);
            wetPaintDisk(surf, cx - 7.0, cy + 0.8, 2.4, 2.0, sacHi);
        } else {
            wetPaintDisk(surf, cx - 4.5, cy + 1.2, 2.6, 1.8, belly);
        }

        // Twin prominent golden-ringed marsh frog eyes atop head!
        wetPaintDisk(surf, cx - 4.5, cy - 4.8, 2.1, 2.1, fMid);
        wetPaintDisk(surf, cx - 1.2, cy - 5.2, 2.0, 2.0, fLit);
        if (blink) {
            surf.fillRect(cx - 6, cy - 5, 2, 1, fDark);
            surf.fillRect(cx - 2, cy - 5, 2, 1, fDark);
        } else {
            surf.fillRect(cx - 6, cy - 6, 2, 2, eyeGold);
            surf.setPx(cx - 6, cy - 5, pupil);
            surf.fillRect(cx - 2, cy - 6, 2, 2, eyeGold);
            surf.setPx(cx - 2, cy - 5, pupil);
        }
    }

    const img = surf.toCanvas();
    wetLruSet(wetWildlifeLRU, key, img, 16);
    return img;
}

/**
 * 4. IRIDESCENT COMMON KINGFISHER (26x22px baked frames — perched on pier piling, facing RIGHT!)
 * Electric azure-turquoise back, warm burnt-orange breast, white throat patch & dagger fishing bill!
 */
function getBakedWetlandKingfisher(pose, light, blink, flipX = false) {
    const key = `wking_v1|${pose}|${light ? 1 : 0}|${blink ? 1 : 0}|${flipX ? 1 : 0}`;
    const cached = wetLruGet(wetWildlifeLRU, key);
    if (cached) return cached;

    const W = 26;
    const H = 22;
    const surf = wetCreateSurface(W, H);

    const azDeep = wetHexToU32('#0a3b5c');
    const azMid = wetHexToU32('#0284c7');
    const azBright = wetHexToU32('#22d3ee');
    const azHi = wetHexToU32('#a5f3fc');
    const chestDeep = wetHexToU32('#9a3412');
    const chestMid = wetHexToU32('#ea580c');
    const chestHi = wetHexToU32('#fb923c');
    const white = wetHexToU32('#f8fafc');
    const bill = wetHexToU32('#0f172a');
    const billHi = wetHexToU32('#475569');
    const feet = wetHexToU32('#dc2626');

    const isDive = pose === 'dive';
    const isBob = pose === 'bob';
    const cx = 11;
    const cy = isBob ? 12 : 11;

    if (isDive) {
        // Sweeping turquoise darting flight silhouette with open sapphire wings!
        wetPaintCapsule(surf, cx - 7, cy + 1, cx + 4, cy, 1.8, 2.8, azMid);
        wetPaintCapsule(surf, cx - 2, cy - 1, cx - 7, cy - 7, 2.4, 1.1, azDeep);
        wetPaintCapsule(surf, cx - 1, cy - 1, cx - 5, cy - 6, 1.6, 0.8, azBright);
        wetPaintDisk(surf, cx + 2, cy + 1, 3.2, 2.0, chestMid);
        wetPaintDisk(surf, cx + 4, cy - 1, 2.5, 2.2, azMid);
        surf.setPx(cx + 5, cy - 1, bill);
        surf.fillRect(cx + 6, cy - 1, 6, 1, bill);
        surf.fillRect(cx + 6, cy - 2, 4, 1, billHi);
    } else {
        // Tiny crimson feet gripping pier post
        surf.fillRect(cx - 1, 17, 2, 3, feet);
        surf.fillRect(cx + 1, 17, 2, 3, feet);
        surf.fillRect(cx - 2, 19, 5, 1, feet);

        // Short stubby cobalt tail flicking down-left
        wetPaintCapsule(surf, cx - 5, cy + 5, cx - 2, cy + 2, 1.2, 1.8, azDeep);
        surf.setPx(cx - 4, cy + 4, azBright);

        // Plump burnt-orange chest & electric-turquoise back/wing
        wetPaintDisk(surf, cx + 1, cy + 2, 4.4, 4.8, chestDeep);
        wetPaintDisk(surf, cx + 1.5, cy + 1.5, 3.6, 4.0, chestMid);
        wetPaintDisk(surf, cx + 2.2, cy + 1.0, 2.2, 2.6, chestHi);

        wetPaintDisk(surf, cx - 2, cy + 1, 3.6, 4.6, azDeep);
        wetPaintDisk(surf, cx - 2.2, cy + 0.2, 2.8, 3.8, azMid);
        surf.fillRect(cx - 3, cy - 2, 2, 4, azBright);
        surf.setPx(cx - 2, cy - 1, azHi); // electric iridescent feather fleck

        // Signature white throat/neck patch & orange cheek
        surf.fillRect(cx + 1, cy - 2, 3, 2, white);
        surf.fillRect(cx + 2, cy - 3, 2, 1, chestHi);

        // Large rounded kingfisher head & long slate dagger fishing bill!
        wetPaintDisk(surf, cx + 1, cy - 4.5, 3.4, 2.8, azMid);
        wetPaintDisk(surf, cx + 0.5, cy - 5.5, 2.6, 1.5, azBright);
        if (!blink) {
            surf.setPx(cx + 3, cy - 5, bill);
            surf.setPx(cx + 2, cy - 5, white);
        }
        surf.fillRect(cx + 4, cy - 5, 7, 2, bill);
        surf.fillRect(cx + 4, cy - 5, 5, 1, billHi);
        surf.fillRect(cx + 10, cy - 4, 2, 1, bill);
    }

    const outSurf = flipX ? wetFlipSurfaceH(surf) : surf;
    const img = outSurf.toCanvas();
    wetLruSet(wetWildlifeLRU, key, img, 24);
    return img;
}

// ============================================================================
// BÖLÜM BAŞI: SAZLIK CANLILARININ CANLI ANİMASYONU & TIKLAMA ETKİLEŞİMİ
// ============================================================================

const wetWildlifeState = {
    lastHeronSplash: 0,
    lastTurtleSplash: 0,
    lastFrogSplash: 0,
    lastKingSplash: 0,
};

export function resetWetlandWildlife() {
    wetWildlifeState.lastHeronSplash = 0;
    wetWildlifeState.lastTurtleSplash = 0;
    wetWildlifeState.lastFrogSplash = 0;
    wetWildlifeState.lastKingSplash = 0;
}

export function drawWetlandWildlifeActors(time, getReactionFn, registerHitboxFn) {
    const lm = getWetlandLandmarks(pw, ph);
    const light = isLightMode;
    const pal = getWetlandPalette(light);

    // -------------------------------------------------------------------------
    // 1. GREAT BLUE HERON (`wetland_heron`) — Wading in left-center shallows!
    // -------------------------------------------------------------------------
    const hx = lm.heronX;
    const footY = lm.heronFootY;
    const hReact = getReactionFn ? getReactionFn('wetland_heron', time) : null;
    const hCycle = (time % 16000) / 16000;
    const hBlink = !hReact && (time % 4800) > 4630;

    let hLift = 0;
    let hPose = (Math.floor(time / 950) & 1) === 0 ? 'idle_0' : 'idle_1';
    if (hReact) {
        const p = hReact.progress;
        // Snappy, energetic takeoff curve (fast liftoff, natural 4-phase powerful wingbeats, crisp touchdown — ZERO slow motion!)
        hLift = Math.round(Math.pow(Math.sin(p * Math.PI), 0.68) * 19);
        const beatCycle = ['wings_1', 'wings_2', 'wings_3', 'wings_2'];
        if (p < 0.08) hPose = 'wings_0';
        else if (p < 0.86) hPose = beatCycle[Math.floor(p * 12) % 4];
        else hPose = 'wings_0';
        if (p > 0.03 && p < 0.16 && time - wetWildlifeState.lastHeronSplash > 500) {
            wetWildlifeState.lastHeronSplash = time;
            pushGpuWaterRipple(hx / Math.max(1, pw), footY / Math.max(1, ph), 0.95);
        }
    } else if (hCycle > 0.68 && hCycle < 0.80) {
        hPose = 'stalk';
    } else if (hCycle >= 0.80 && hCycle < 0.85) {
        hPose = 'strike';
    }

    // Soft inverted wading reflection & concentric ankle ripples in the shallow lagoon!
    const ankleRipple = Math.round(((time * 0.010) % 7));
    pRect(hx - 8, footY + 1, 18, 2, 'rgba(3, 14, 22, 0.38)');
    pRect(hx - 6 - ankleRipple, footY + 1, 3, 1, `rgba(${pal.mistRgb}, ${((1 - ankleRipple / 7) * 0.38).toFixed(2)})`);
    pRect(hx + 6 + ankleRipple, footY + 1, 3, 1, `rgba(${pal.mistRgb}, ${((1 - ankleRipple / 7) * 0.38).toFixed(2)})`);
    // Subtle shimmering mirrored leg/body reflection below feet
    for (let ry = 1; ry <= 8 && footY + ry < ph; ry += 2) {
        const wShift = Math.round(Math.sin(time * 0.003 + ry) * 1.2);
        pRect(hx - 3 + wShift, footY + ry + 1, ry < 5 ? 8 : 12, 1, light ? 'rgba(74, 107, 138, 0.22)' : 'rgba(79, 118, 150, 0.18)');
    }

    const heronImg = getBakedWetlandHeron(hPose, light, hBlink);
    ctx.drawImage(heronImg, hx - 30, footY - 60 - hLift);

    // Spraying sparkling water droplets on wing-spread liftoff OR fish-strike splash!
    if (hReact && hReact.progress < 0.65) {
        const sp = hReact.progress / 0.65;
        const rad = Math.round(6 + sp * 14);
        const alpha = ((1 - sp) * 0.72).toFixed(2);
        pRect(hx - rad, footY, 3, 1, `rgba(224, 246, 250, ${alpha})`);
        pRect(hx + rad - 2, footY, 3, 1, `rgba(224, 246, 250, ${alpha})`);
        pRect(hx - 6, footY - 3 - Math.round(Math.sin(sp * Math.PI) * 6), 2, 2, '#e0f2fe');
        pRect(hx + 8, footY - 4 - Math.round(Math.sin(sp * Math.PI) * 8), 2, 2, '#bae6fd');
        if (hReact.progress > 0.10 && hReact.progress < 0.44) {
            pRect(hx + 22, footY - 44 - hLift, 2, 1, '#ffffff');
            pRect(hx + 25, footY - 46 - hLift, 3, 1, '#fef08a');
        }
    } else if (hPose === 'strike') {
        const spT = (hCycle - 0.80) / 0.05;
        const spR = Math.round(3 + spT * 10);
        pRect(hx + 21 - spR, footY - 2, spR * 2, 1, 'rgba(224, 246, 250, 0.68)');
        pRect(hx + 20, footY - 6 - Math.round(Math.sin(spT * Math.PI) * 5), 2, 1, '#f8fafc'); // flashing silver minnow glint!
    }

    if (registerHitboxFn) {
        // Strictly covers (Math.max(Math.round(pw * 0.30), 146), ph - 34) across all viewport sizes!
        registerHitboxFn('wetland_heron', hx - 18, footY - 54 - hLift, hx + 24, footY + 4, 3);
    }

    // -------------------------------------------------------------------------
    // 2. BASKING PAINTED POND TURTLE + BABY (`wetland_turtle`) — Mossy Cypress Snag!
    // -------------------------------------------------------------------------
    const tHomeX = lm.snagX - 4;
    const tHomeY = lm.snagY - 5;
    const tReact = getReactionFn ? getReactionFn('wetland_turtle', time) : null;
    const tBlink = !tReact && (time % 4400) > 4240;

    let tx = tHomeX;
    let ty = tHomeY;
    let tPose = 'idle';
    let tAlpha = 1;
    if (tReact) {
        const p = tReact.progress;
        if (p < 0.14) {
            tPose = 'tucked';
            tx = tHomeX + Math.round(Math.sin(p * Math.PI * 16));
        } else if (p < 0.30) {
            // Slides off the log into the clear marsh water with a splash!
            const u = (p - 0.14) / 0.16;
            tPose = 'swim';
            tx = Math.round(tHomeX - u * 16);
            ty = Math.round(tHomeY + u * 10);
            if (u > 0.45 && time - wetWildlifeState.lastTurtleSplash > 700) {
                wetWildlifeState.lastTurtleSplash = time;
                pushGpuWaterRipple(tx / Math.max(1, pw), (ty + 4) / Math.max(1, ph), 0.85);
            }
        } else if (p < 0.80) {
            // Graceful submerged swim arc in the open water beside the log!
            const u = (p - 0.30) / 0.50;
            tPose = 'swim';
            tx = Math.round(tHomeX - 16 - Math.sin(u * Math.PI) * 26);
            ty = Math.round(tHomeY + 10 + Math.sin(u * Math.PI * 2) * 3);
            tAlpha = 0.72;
            // Expanding surface swim wake & bubbles
            pRect(tx + 8, ty + 2, 4, 1, 'rgba(216, 244, 248, 0.48)');
            pRect(tx + 12, ty + 1, 2, 1, 'rgba(216, 244, 248, 0.32)');
        } else {
            // Climbs smoothly back onto its warm mossy log perch
            const u = (p - 0.80) / 0.20;
            tPose = 'idle';
            tx = Math.round(tHomeX - (1 - u) * 16);
            ty = Math.round(tHomeY + (1 - u) * 10);
        }
    }

    const turtImg = getBakedWetlandTurtle(tPose, light, tBlink);
    if (tAlpha < 0.99) ctx.globalAlpha = tAlpha;
    ctx.drawImage(turtImg, tx - 21, ty - 15);
    if (tAlpha < 0.99) ctx.globalAlpha = 1;

    if (tReact && tReact.progress >= 0.18 && tReact.progress < 0.42) {
        const sp = (tReact.progress - 0.18) / 0.24;
        const r = Math.round(4 + sp * 13);
        const a = ((1 - sp) * 0.65).toFixed(2);
        pRect(tHomeX - 16 - r, tHomeY + 11, 2, 1, `rgba(220, 246, 250, ${a})`);
        pRect(tHomeX - 16 + r, tHomeY + 11, 2, 1, `rgba(220, 246, 250, ${a})`);
    }

    if (registerHitboxFn) {
        registerHitboxFn('wetland_turtle', tx - 17, ty - 12, tx + 15, ty + 8, 2);
    }

    // -------------------------------------------------------------------------
    // 3. EMERALD MARSH BULLFROG (`wetland_frog`) — Mossy Granite Boulder!
    // -------------------------------------------------------------------------
    const fHomeX = lm.frogRockX - 1;
    const fHomeY = lm.frogRockY - 6;
    const fReact = getReactionFn ? getReactionFn('wetland_frog', time) : null;
    const fBlink = !fReact && (time % 5300) > 5150;
    const croakWave = Math.sin(time * 0.0052);
    const isIdleCroak = !fReact && croakWave > 0.56;
    const tongueWindow = !fReact && ((time % 9200) > 8960 && (time % 9200) < 9120);

    let fx = fHomeX;
    let fy = fHomeY;
    let fPose = isIdleCroak ? 'croak' : 'idle';
    if (fReact) {
        const p = fReact.progress;
        if (p < 0.36) {
            // Energetic parabolic leap out toward the left lily water!
            const u = p / 0.36;
            fPose = 'leap';
            fx = Math.round(fHomeX - u * 28);
            fy = Math.round(fHomeY + u * 6 - Math.sin(u * Math.PI) * 18);
        } else if (p < 0.64) {
            // Lands on a shimmering splash ripple, puffs vocal sac happily!
            fPose = 'croak';
            fx = fHomeX - 28;
            fy = fHomeY + 6;
            const ringT = (p - 0.36) / 0.28;
            const r = Math.round(4 + ringT * 12);
            pRect(fx - r, fy + 4, 2, 1, `rgba(220, 246, 250, ${((1 - ringT) * 0.68).toFixed(2)})`);
            pRect(fx + r - 1, fy + 4, 2, 1, `rgba(220, 246, 250, ${((1 - ringT) * 0.68).toFixed(2)})`);
            if (ringT < 0.15 && time - wetWildlifeState.lastFrogSplash > 600) {
                wetWildlifeState.lastFrogSplash = time;
                pushGpuWaterRipple(fx / Math.max(1, pw), (fy + 4) / Math.max(1, ph), 0.78);
            }
        } else {
            // Springs cleanly back onto its mossy granite boulder!
            const u = (p - 0.64) / 0.36;
            fPose = 'leap';
            fx = Math.round(fHomeX - (1 - u) * 28);
            fy = Math.round(fHomeY + (1 - u) * 6 - Math.sin(u * Math.PI) * 16);
        }
    }

    const frogImg = getBakedWetlandFrog(fPose, light, fBlink);
    ctx.drawImage(frogImg, fx - 13, fy - 15);

    // Subtle concentric croak sound/water ripple ring around boulder when croaking
    if (isIdleCroak) {
        const crT = (croakWave - 0.56) / 0.44;
        const rad = Math.round(16 + crT * 9);
        pRect(lm.frogRockX - rad, lm.frogRockY + 5, 2, 1, `rgba(${pal.mistRgb}, ${((1 - crT) * 0.45).toFixed(2)})`);
        pRect(lm.frogRockX + rad - 1, lm.frogRockY + 5, 2, 1, `rgba(${pal.mistRgb}, ${((1 - crT) * 0.45).toFixed(2)})`);
    } else if (tongueWindow) {
        // Lightning-fast pink frog tongue flick!
        pRect(fx - 13, fy - 3, 7, 1, '#fb7185');
        pRect(fx - 14, fy - 4, 2, 2, '#fda4af');
    }

    if (registerHitboxFn) {
        registerHitboxFn('wetland_frog', fx - 12, fy - 12, fx + 12, fy + 8, 2);
    }

    // -------------------------------------------------------------------------
    // 4. IRIDESCENT COMMON KINGFISHER (`wetland_kingfisher`) — Left Pier Post!
    // -------------------------------------------------------------------------
    const kHomeX = lm.kingfisherX;
    const kHomeY = lm.kingfisherY;
    const kReact = getReactionFn ? getReactionFn('wetland_kingfisher', time) : null;
    const kBlink = !kReact && (time % 4200) > 4060;
    const kBob = !kReact && Math.sin(time * 0.0044) > 0.68;

    let kx = kHomeX;
    let ky = kHomeY;
    let kPose = kBob ? 'bob' : 'idle';
    if (kReact) {
        const p = kReact.progress;
        kPose = 'dive';
        // Flashing turquoise skim-dive out over the foreground lagoon and looping gracefully back!
        const arc = Math.sin(p * Math.PI);
        kx = Math.round(kHomeX + arc * 68);
        ky = Math.round(kHomeY + Math.sin(p * Math.PI * 1.65) * 26 - (p > 0.55 ? Math.sin((p - 0.55) / 0.45 * Math.PI) * 14 : 0));
        if (p > 0.36 && p < 0.52) {
            // Sparkling turquoise splash wake where kingfisher skims the mirror lagoon!
            pRect(kx - 5, ky + 6, 10, 1, 'rgba(224, 246, 250, 0.72)');
            pRect(kx - 2, ky + 3, 2, 2, '#a5f3fc');
            pRect(kx + 3, ky + 4, 2, 1, '#ffffff');
            if (time - wetWildlifeState.lastKingSplash > 700) {
                wetWildlifeState.lastKingSplash = time;
                pushGpuWaterRipple(kx / Math.max(1, pw), (ky + 6) / Math.max(1, ph), 0.72);
            }
        }
    }

    const kFlip = Boolean(kReact && kReact.progress > 0.50);
    const kingImg = getBakedWetlandKingfisher(kPose, light, kBlink, kFlip);
    ctx.drawImage(kingImg, kx - (kFlip ? 15 : 11), ky - 19);

    if (registerHitboxFn) {
        registerHitboxFn('wetland_kingfisher', kx - 11, ky - 19, kx + 14, ky + 4, 2);
    }
}

// ============================================================================
// BÖLÜM SONU: SAZLIK & İMPARATOR YUSUFÇUK DİORAMA MOTORU
// ============================================================================
