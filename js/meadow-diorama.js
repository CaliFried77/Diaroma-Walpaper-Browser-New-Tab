import { canvas, ctx, pw, ph, pRect, setSceneFill, stimuli } from './07-habitat-state.js';
import { isLightMode } from './01-core-ui.js';
import { getLiveWeatherState } from './03-weather.js';
import { getGroundY } from './habitat-geometry.js';
import { hash2i } from './pixel-shaders.js';

/* MEADOW DIORAMA — High-Speed ImageData Kingdom Two Crowns Ecosystem Engine.
   - Blazing-fast Uint32Array ImageData static rasterizer + precomputed noise LUT + multi-key LRU caches
     (cold build ~15-30ms, cached Day/Night & weather toggle ~0ms — zero quality compromise!)
   - Weather-driven atmosphere & volumetric cloudscapes (clear / partly / overcast / rain / snow)
   - Continuous 3-plane alpine & highland mountain range with diagonal sculpted ridge lighting
   - Multi-species ancient woodland (speckled white Silver Birches + gnarled mossy Oaks)
   - Proportionally grand Thatched-Roof Apiary Pavilion (3 large hives + generous flight slots)
   - Natural world-aligned layered earth & smooth rounded river-cobble embankment
   - Jack Srom-inspired hero 64x40px Grizzly Bear (8-frame articulated gait + roar/rear/dust click reaction)
   - Hero 48x50px Regal Woodland Stag (8-frame graceful stride + interactive leaping/bounding click reaction)
   - Real-time live mirror reflection stream with raindrop splash ripples & shoreline sedge */

export function getMeadowWaterlineY(height = ph) {
    return Math.round(height * 0.825);
}

// ============================================================================
// BÖLÜM BAŞI: YÜKSEK HIZLI UINT32 PIXEL SURFACE, GÜRÜLTÜ TABLOSU VE LRU ÖNBELLEK
// ============================================================================

const NOISE_SIZE = 256;
const NOISE_MASK = NOISE_SIZE - 1;
const NOISE_LUT = new Float32Array(NOISE_SIZE * NOISE_SIZE);
for (let ny = 0; ny < NOISE_SIZE; ny++) {
    for (let nx = 0; nx < NOISE_SIZE; nx++) {
        NOISE_LUT[(ny << 8) | nx] = hash2i(nx, ny);
    }
}

function fastSmoothNoise(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const x0 = ix & NOISE_MASK;
    const y0 = iy & NOISE_MASK;
    const x1 = (x0 + 1) & NOISE_MASK;
    const y1 = (y0 + 1) & NOISE_MASK;
    const r0 = y0 << 8;
    const r1 = y1 << 8;
    const v00 = NOISE_LUT[r0 | x0];
    const v10 = NOISE_LUT[r0 | x1];
    const v01 = NOISE_LUT[r1 | x0];
    const v11 = NOISE_LUT[r1 | x1];
    return (v00 + (v10 - v00) * ux) * (1 - uy) + (v01 + (v11 - v01) * ux) * uy;
}

/** 2.5-octave fast LUT fBm — 15x faster than Math.imul 4-octave fBm with rich organic feel. */
function fastFbm(x, y) {
    return fastSmoothNoise(x, y) * 0.60
        + fastSmoothNoise(x * 2.07 + 13.4, y * 2.07 + 7.1) * 0.28
        + fastSmoothNoise(x * 4.13 + 31.7, y * 4.13 + 19.3) * 0.12;
}

const BAYER4_FLAT = new Float32Array([
    0, 8, 2, 10,
    12, 4, 14, 6,
    3, 11, 1, 9,
    15, 7, 13, 5,
].map((v) => v / 16));

function fastBayer4(x, y) {
    return BAYER4_FLAT[((y & 3) << 2) | (x & 3)];
}

function meadowRandInt(a, b, mod) {
    return Math.floor(hash2i(a, b) * mod) % mod;
}

/** Converts '#rrggbb' to little-endian ABGR Uint32 for direct ImageData writes. */
function hexToU32(hex, alpha = 255) {
    const n = parseInt(hex.slice(1), 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return ((alpha & 255) << 24) | (b << 16) | (g << 8) | r;
}

function rampToU32(arr) {
    const out = new Uint32Array(arr.length);
    for (let i = 0; i < arr.length; i++) out[i] = hexToU32(arr[i]);
    return out;
}

function rgbaToU32(r, g, b, aFloat) {
    return ((Math.max(0, Math.min(255, Math.round(aFloat * 255))) & 255) << 24)
        | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255);
}

/** Raw Uint32 pixel surface — commits thousands of pixels in ONE putImageData call! */
function createPixelSurface(w, h) {
    const data = new Uint32Array(w * h);
    const setPx = (x, y, u32) => {
        const ix = x | 0;
        const iy = y | 0;
        if (ix >= 0 && ix < w && iy >= 0 && iy < h) {
            data[iy * w + ix] = u32;
        }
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
    const blendRect = (x, y, rw, rh, sr, sg, sb, sa) => {
        if (sa <= 0.001) return;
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
                    data[row + px] = rgbaToU32(sr, sg, sb, sa);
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

function lruGet(map, key) {
    if (!map.has(key)) return undefined;
    const val = map.get(key);
    map.delete(key);
    map.set(key, val);
    return val;
}

function lruSet(map, key, val, maxEntries) {
    if (map.has(key)) map.delete(key);
    map.set(key, val);
    while (map.size > maxEntries) {
        const oldest = map.keys().next().value;
        map.delete(oldest);
    }
}

// ============================================================================
// BÖLÜM BAŞI: HAVA DURUMUNA BAĞLI PALETLER, GÖKYÜZÜ VE KOORDİNE RÜZGAR
// ============================================================================

export function getMeadowWeatherMode() {
    const wx = getLiveWeatherState();
    if (!wx.active) return 'partly';
    if (wx.snow > 0) return 'snow';
    if (wx.rain > 0 || wx.thunder) return 'rain';
    if (wx.fog > 0 || wx.cloud >= 65) return 'overcast';
    if (wx.cloud >= 25) return 'partly';
    return 'clear';
}

const MEADOW_SKY_STOPS = Object.freeze({
    day: {
        clear: ['#3871a3', '#609bc2', '#97c1cc', '#d4d6bb', '#efe3b8'],
        partly: ['#4a7eb5', '#76a8d2', '#a8cde0', '#d5e2d2', '#ece2bf'],
        overcast: ['#56738c', '#7490a6', '#97aeb8', '#bcc8c4', '#dde0d0'],
        rain: ['#293545', '#3b4959', '#526170', '#6e7b85', '#8d9699'],
        snow: ['#5c728a', '#7c93a8', '#9eb1bf', '#c2cfd6', '#e0e6e8'],
    },
    night: {
        clear: ['#070f21', '#0f1e3b', '#1b3154', '#29466b', '#3a5d7f'],
        partly: ['#0d1424', '#162238', '#22334f', '#314663', '#425973'],
        overcast: ['#0a0f1c', '#121b2c', '#1b283d', '#26364d', '#34475e'],
        rain: ['#060a14', '#0d1423', '#152034', '#1f2e45', '#2a3b54'],
        snow: ['#0c1629', '#162642', '#23395c', '#365175', '#4e6d8f'],
    },
});

export function getMeadowSkyStops(light = isLightMode, mode = getMeadowWeatherMode()) {
    const group = light ? MEADOW_SKY_STOPS.day : MEADOW_SKY_STOPS.night;
    return group[mode] || group.partly;
}

const MEADOW_PALETTES = Object.freeze({
    day: {
        cloud: ['#8ca3b8', '#b0c3d4', '#d4e1eb', '#edf3f7', '#fffef7'],
        cloudClear: ['#9cb4c9', '#c2d5e3', '#e2edf5', '#f5f9fc', '#fffef7'],
        cloudRain: ['#3b4959', '#526273', '#6f8091', '#91a2b0', '#b5c2cc'],
        cloudSnow: ['#7a8fa3', '#9eb2c4', '#c4d2de', '#e2ebf2', '#f7fbff'],
        alpine: ['#536578', '#687b8c', '#82949e', '#a3b0b3'],
        crag: ['#2c3a4a', '#3c4c5d', '#506273', '#6d7e8c'],
        hillFar: '#46584f',
        hillMid: '#374c3e',
        hillNear: '#2b3e30',
        hillRim: '#657a59',
        deepWood: ['#15201c', '#1e2e26', '#2b4032'],
        oakLeaf: ['#15231a', '#233826', '#365233', '#506f42', '#728e54'],
        birchLeaf: ['#2f442a', '#496339', '#67824a', '#8aa35f', '#aebf78'],
        oakBark: ['#191412', '#2b221c', '#42352a', '#5c4b3c', '#766350'],
        birchBark: ['#202429', '#606b73', '#96a1a6', '#c6cece', '#e4eae6'],
        rock: ['#242e3a', '#394757', '#536475', '#728496', '#96a7b8'],
        earth: ['#17120e', '#2b2118', '#413224', '#584533', '#735c45'],
        grass: ['#1f2e1c', '#324827', '#4c6737', '#6a8747', '#8ca65b'],
        timber: ['#1d1511', '#33251c', '#4d392a', '#694f3a', '#87684e'],
        thatch: ['#3d2d1b', '#5d4528', '#806238', '#a6824c', '#c9a568'],
        banner: ['#2b3142', '#434d66', '#677491', '#d6cca8'],
        snow: ['#8aa2b8', '#b4c8d9', '#d8e6f0', '#f2f7fa'],
        mistRgb: '212, 206, 178',
        mistTuple: [212, 206, 178],
        waterGlaze: 'rgba(14, 24, 19, 0.42)',
        waterDeep: '#0c1612',
        waterSheen: 'rgba(218, 212, 184, 0.16)',
        sunbeam: 'rgba(232, 220, 176, 0.045)',
    },
    night: {
        cloud: ['#101726', '#182236', '#24334c', '#364a69', '#526b8c'],
        cloudClear: ['#152136', '#20314d', '#2f4569', '#45608a', '#6885ad'],
        cloudRain: ['#090d17', '#101826', '#1a2538', '#27364f', '#3b4e6b'],
        cloudSnow: ['#1d2c42', '#2c405c', '#405a7a', '#5d7b9e', '#84a2c2'],
        alpine: ['#162236', '#21324d', '#304566', '#465f82'],
        crag: ['#0f1624', '#162133', '#223147', '#32455e'],
        hillFar: '#152230',
        hillMid: '#112029',
        hillNear: '#0d1b21',
        hillRim: '#264047',
        deepWood: ['#080e14', '#0d1820', '#14242b'],
        oakLeaf: ['#081117', '#0f1e24', '#183033', '#264746', '#3c635c'],
        birchLeaf: ['#122429', '#1e3a3d', '#2f5452', '#477269', '#679484'],
        oakBark: ['#0c0d14', '#171924', '#262836', '#393b4d', '#505266'],
        birchBark: ['#131a26', '#33445c', '#597391', '#8ba6c2', '#bdd3e8'],
        rock: ['#0f1521', '#1b2638', '#2c3d54', '#435a75', '#647e9c'],
        earth: ['#0b0a0e', '#161419', '#241f24', '#342c30', '#483e40'],
        grass: ['#0a1517', '#132626', '#1f3b38', '#30544b', '#477061'],
        timber: ['#0e0d14', '#1c1821', '#2d262f', '#423740', '#594b54'],
        thatch: ['#1c1717', '#2e2522', '#45382e', '#5e4d3d', '#7a654f'],
        banner: ['#151929', '#262e47', '#425073', '#9db1c9'],
        snow: ['#496280', '#6d8aa8', '#9eb8d1', '#cfe1f0'],
        mistRgb: '126, 152, 184',
        mistTuple: [126, 152, 184],
        waterGlaze: 'rgba(6, 12, 20, 0.50)',
        waterDeep: '#060b12',
        waterSheen: 'rgba(148, 178, 212, 0.16)',
        sunbeam: 'rgba(130, 168, 214, 0.025)',
    },
});

function compileU32Palette(p) {
    return {
        cloud: rampToU32(p.cloud),
        cloudClear: rampToU32(p.cloudClear),
        cloudRain: rampToU32(p.cloudRain),
        cloudSnow: rampToU32(p.cloudSnow),
        alpine: rampToU32(p.alpine),
        crag: rampToU32(p.crag),
        hillFar: hexToU32(p.hillFar),
        hillMid: hexToU32(p.hillMid),
        hillNear: hexToU32(p.hillNear),
        hillRim: hexToU32(p.hillRim),
        deepWood: rampToU32(p.deepWood),
        oakLeaf: rampToU32(p.oakLeaf),
        birchLeaf: rampToU32(p.birchLeaf),
        oakBark: rampToU32(p.oakBark),
        birchBark: rampToU32(p.birchBark),
        rock: rampToU32(p.rock),
        earth: rampToU32(p.earth),
        grass: rampToU32(p.grass),
        timber: rampToU32(p.timber),
        thatch: rampToU32(p.thatch),
        snow: rampToU32(p.snow),
        waterDeep: hexToU32(p.waterDeep),
        mistTuple: p.mistTuple,
    };
}

const MEADOW_PAL_U32 = {
    day: compileU32Palette(MEADOW_PALETTES.day),
    night: compileU32Palette(MEADOW_PALETTES.night),
};

export function getMeadowPalette(light = isLightMode) {
    return light ? MEADOW_PALETTES.day : MEADOW_PALETTES.night;
}

export function getMeadowWind(x, time) {
    const wx = getLiveWeatherState();
    const gustMult = wx.thunder ? 2.4 : (wx.rain > 0 ? 1.85 : (wx.snow > 0 ? 1.25 : 1.0));
    const speedMult = wx.rain > 0 || wx.thunder ? 1.45 : 1.0;
    return (Math.sin(time * 0.0014 * speedMult - x * 0.017) * 0.68
        + Math.sin(time * 0.0031 * speedMult - x * 0.036) * 0.32) * gustMult;
}

/** Exact grounded landing positions of the 3 large beehive entrance slots inside the Grand Thatched Apiary. */
export function getMeadowHiveEntrances(width = pw, height = ph) {
    const pavX = Math.round(width * 0.840);
    const baseY = getGroundY(pavX, 'meadow', width, height);
    return [
        { x: pavX - 20, y: baseY - 13 },
        { x: pavX, y: baseY - 14 },
        { x: pavX + 19, y: baseY - 13 },
    ];
}

// ============================================================================
// BÖLÜM BAŞI: AIRY PAINTERLY ÇOK BİÇİMLİ BULUTLAR (GÜNEŞ ÖNÜNDE YUMUŞAK SÖNÜMLEME!)
// ============================================================================

const meadowCloudLRU = new Map();

function getMeadowCloudSprite(variant, light, mode) {
    const key = `mc_v2|${variant}|${light ? 1 : 0}|${mode}`;
    const existing = lruGet(meadowCloudLRU, key);
    if (existing) return existing;

    const shapes = [
        // 0: Wide serene pastoral cumulus massif
        { w: 126, h: 34, puffs: [[0.18, 0.68, 0.14], [0.35, 0.50, 0.18], [0.54, 0.38, 0.22], [0.74, 0.54, 0.17], [0.87, 0.70, 0.12]] },
        // 1: Billowing sunlit highland alto-cumulus
        { w: 134, h: 30, puffs: [[0.16, 0.68, 0.13], [0.34, 0.48, 0.18], [0.54, 0.40, 0.20], [0.72, 0.56, 0.16], [0.87, 0.70, 0.12]] },
        // 2: Asymmetric high billowing alpine cloud
        { w: 108, h: 36, puffs: [[0.24, 0.66, 0.16], [0.46, 0.42, 0.24], [0.68, 0.54, 0.19], [0.84, 0.72, 0.13]] },
        // 3: Delicate slender meadow cloudlet
        { w: 90, h: 24, puffs: [[0.22, 0.64, 0.15], [0.46, 0.44, 0.20], [0.68, 0.56, 0.16], [0.85, 0.68, 0.11]] },
    ];
    const cfg = shapes[variant % shapes.length];
    const surf = createPixelSurface(cfg.w, cfg.h);
    const uPal = light ? MEADOW_PAL_U32.day : MEADOW_PAL_U32.night;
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
                const dy = (y - cfg.h * pyf) / Math.max(1, cfg.h * rf * 1.15);
                const d2 = dx * dx + dy * dy;
                if (d2 < 1.15) {
                    cov = Math.max(cov, 1 - d2);
                    topLit = Math.max(topLit, -dy * 0.75 - dx * 0.25);
                }
            }
            const n = fastSmoothNoise(x * 0.18 + variant * 13, y * 0.22);
            if (cov + (n - 0.5) * 0.26 < 0.22) continue;
            const flatFade = y > cfg.h * 0.76 ? -0.45 : 0;
            const shade = 0.48 + topLit * 0.48 + flatFade + (fastBayer4(x, y) - 0.5) * 0.20;
            const idx = Math.max(0, Math.min(ramp.length - 1, Math.floor(shade * ramp.length)));
            surf.setPx(x, y, ramp[idx]);
        }
    }

    const baked = surf.toCanvas();
    lruSet(meadowCloudLRU, key, baked, 24);
    return baked;
}

export function drawMeadowCloudscape(time) {
    const mode = getMeadowWeatherMode();
    const light = isLightMode;
    const count = mode === 'clear' ? 2 : (mode === 'partly' ? 4 : (mode === 'rain' ? 6 : 5));
    const speedMult = mode === 'rain' ? 1.85 : (mode === 'overcast' || mode === 'snow' ? 1.25 : 1.0);
    const windSpeed = 0.0024 * speedMult;

    const offsets = [0.04, 0.26, 0.72, 0.89, 0.15, 0.58];
    const heights = [10, 28, 12, 24, 38, 18];
    for (let i = 0; i < count; i++) {
        const sp = getMeadowCloudSprite(i, light, mode);
        const span = pw + sp.width + 64;
        const speed = windSpeed * (0.72 + (i % 3) * 0.18);
        const cx = Math.round(((offsets[i % offsets.length] * span + time * speed) % span) - sp.width);
        const cy = heights[i % heights.length];
        // Softly veil clouds gliding past the sunlit center disc so they never block or darken the sun!
        const sunDx = Math.abs((cx + sp.width * 0.5) - pw * 0.50);
        const nearSun = light && mode !== 'rain' && sunDx < 66 && cy < 42;
        if (nearSun) ctx.globalAlpha = 0.36 + (sunDx / 66) * 0.52;
        ctx.drawImage(sp, cx, cy);
        if (nearSun) ctx.globalAlpha = 1;
    }
}

// ============================================================================
// BÖLÜM BAŞI: HIZLI UINT32 STATİK ÇAYIR DÜNYASI (DAĞLAR, ORMAN, ARILIK, NEHİR SETİ)
// ============================================================================

const meadowStaticLRU = new Map();

function paintMeadowMountainRangeU32(surf, width, height, pathYArr, uPal, mode, light) {
    const isSnowy = mode === 'snow';
    const isRainy = mode === 'rain';
    const data = surf.data;

    // PLANE 1: Far continuous Alpine Sierra Ridge with diagonal sculpted rock spurs
    const farHeights = new Int16Array(width);
    for (let x = 0; x < width; x++) {
        const nx = x / Math.max(1, width);
        const p1 = Math.pow(1 - Math.abs(Math.sin(nx * Math.PI * 2.25 + 0.30)), 1.35) * 0.54;
        const p2 = Math.pow(1 - Math.abs(Math.sin(nx * Math.PI * 4.9 - 0.85)), 1.45) * 0.28;
        const cragDetail = fastFbm(x * 0.026, 2.7) * 0.18;
        const valleyDip = 0.54 + Math.pow(Math.abs(nx - 0.50) * 1.9, 1.30) * 0.56;
        farHeights[x] = Math.round(height * (0.13 + (p1 + p2 + cragDetail) * 0.30 * valleyDip));
    }

    const baseSnow = isSnowy ? 0.54 : (light ? 0.22 : 0.16);
    const alpineMinH = height * 0.22;
    for (let x = 0; x < width; x++) {
        const gy = pathYArr[x];
        const h = farHeights[x];
        const topY = Math.max(0, gy - h);
        const endY = Math.min(height, gy - 8);
        const invH = 1 / Math.max(1, h);
        for (let y = topY; y < endY; y++) {
            const dy = y - topY;
            const prog = dy * invH;
            const ridgeGully = fastFbm(x * 0.08, y * 0.065);
            const spurShift = Math.round(dy * 0.58 + (ridgeGully - 0.5) * 16);
            const sx = Math.max(2, Math.min(width - 3, x - spurShift));
            const sunlit = (farHeights[sx + 2] - farHeights[sx - 2]) > 0;
            const snowLine = baseSnow + (ridgeGully - 0.5) * 0.24;
            let col;
            if (prog < snowLine && (sunlit || ridgeGully > 0.62) && h > alpineMinH) {
                col = sunlit ? (prog < snowLine * 0.55 ? uPal.snow[3] : uPal.snow[2]) : uPal.snow[0];
            } else if (sunlit) {
                col = (dy < 3 || ridgeGully > 0.54) ? uPal.alpine[3] : uPal.alpine[2];
            } else {
                col = ridgeGully < 0.40 ? uPal.alpine[0] : uPal.alpine[1];
            }
            data[y * width + x] = col;
        }
    }

    const [mr, mg, mb] = uPal.mistTuple;
    const mistBaseY = Math.round(height * 0.58);
    for (let m = 0; m < 10; m++) {
        const a = Math.sin((m / 9) * Math.PI) * (isRainy ? 0.18 : (light ? 0.24 : 0.14));
        surf.blendRect(0, mistBaseY + m * 2, width, 2, mr, mg, mb, a);
    }

    // PLANE 2: Mid-distance sculpted Highland Escarpment & Scenic Valley Pass
    const midHeights = new Int16Array(width);
    for (let x = 0; x < width; x++) {
        const nx = x / Math.max(1, width);
        const m1 = Math.pow(1 - Math.abs(Math.sin(nx * Math.PI * 2.9 - 0.50)), 1.30) * 0.54;
        const m2 = Math.pow(1 - Math.abs(Math.cos(nx * Math.PI * 6.1 + 0.75)), 1.40) * 0.26;
        const cragDetail = fastFbm(x * 0.036, 8.3) * 0.20;
        const passFrame = 0.40 + Math.pow(Math.abs(nx - 0.50) * 1.95, 1.42) * 0.74;
        midHeights[x] = Math.round(height * (0.09 + (m1 + m2 + cragDetail) * 0.22 * passFrame));
    }

    for (let x = 0; x < width; x++) {
        const gy = pathYArr[x];
        const h = midHeights[x];
        const topY = Math.max(0, gy - h);
        const endY = Math.min(height, gy - 4);
        for (let y = topY; y < endY; y++) {
            const dy = y - topY;
            const strata = fastFbm(x * 0.10, y * 0.08);
            const spurShift = Math.round(dy * 0.52 + (strata - 0.5) * 12);
            const sx = Math.max(2, Math.min(width - 3, x - spurShift));
            const sunlit = (midHeights[sx + 2] - midHeights[sx - 2]) >= 0;
            const snowCap = isSnowy && dy < 4 + Math.round(strata * 6);
            let col;
            if (snowCap) {
                col = sunlit ? uPal.snow[2] : uPal.snow[0];
            } else if (sunlit) {
                col = (dy < 3 || strata > 0.58) ? uPal.crag[3] : uPal.crag[2];
            } else {
                col = strata < 0.38 ? uPal.crag[0] : uPal.crag[1];
            }
            data[y * width + x] = col;
        }
    }

    // PLANE 3: Rolling Wooded Foothills + Distant Conifer Treeline Silhouettes
    for (let x = 0; x < width; x++) {
        const nx = x / Math.max(1, width);
        const gy = pathYArr[x];
        const edgeBoost = 0.52 + Math.pow(Math.abs(nx - 0.5) * 1.88, 1.32) * 0.88;

        const farH = Math.round((24 + Math.sin(nx * Math.PI * 2.5 + 0.5) * 9 + fastFbm(x * 0.028, 1.4) * 9) * edgeBoost);
        surf.fillRect(x, gy - farH, 1, farH, uPal.hillFar);

        const midH = Math.round((16 + Math.cos(nx * Math.PI * 3.4 - 0.3) * 6 + fastFbm(x * 0.045, 4.2) * 7) * edgeBoost);
        surf.fillRect(x, gy - midH, 1, midH, uPal.hillMid);
        if (isSnowy) {
            surf.fillRect(x, gy - midH, 1, 2, uPal.snow[1]);
        } else if (fastFbm(x * 0.08, 2.2) > 0.45) {
            surf.fillRect(x, gy - midH, 1, 2, uPal.hillRim);
        }

        const nearH = Math.round(9 + Math.sin(nx * Math.PI * 4.4) * 3 + fastFbm(x * 0.075, 7.6) * 4);
        surf.fillRect(x, gy - nearH, 1, nearH, uPal.hillNear);
    }

    for (let tx = 4; tx < width - 4; tx += 5) {
        const nx = tx / Math.max(1, width);
        const gy = pathYArr[tx];
        const edgeBoost = 0.52 + Math.pow(Math.abs(nx - 0.5) * 1.88, 1.32) * 0.88;
        const hillTop = gy - Math.round((16 + Math.cos(nx * Math.PI * 3.4 - 0.3) * 6 + fastFbm(tx * 0.045, 4.2) * 7) * edgeBoost);
        const pineH = 4 + meadowRandInt(tx, 61, 7);
        for (let py = 0; py < pineH; py++) {
            const w = Math.max(1, Math.round((py / pineH) * 2.5));
            surf.fillRect(tx - w, hillTop - pineH + py, w * 2 + 1, 1, (isSnowy && py <= 1) ? uPal.snow[2] : uPal.hillMid);
        }
    }

    const mistStrength = mode === 'overcast' ? 0.34 : (isRainy ? 0.24 : (light ? 0.22 : 0.14));
    for (let m = 0; m < 10; m++) {
        const my = Math.round(height * 0.745) - 24 + m * 2;
        surf.blendRect(0, my, width, 2, mr, mg, mb, Math.sin((m / 9) * Math.PI) * mistStrength);
    }
}

function paintOrganicLeafCanopyU32(surf, cx, cy, rx, ry, leafRamp, seed, holeDensity = 0.14, snowRamp = null) {
    const x0 = Math.max(0, Math.floor(cx - rx - 3));
    const x1 = Math.min(surf.w - 1, Math.ceil(cx + rx + 3));
    const y0 = Math.max(0, Math.floor(cy - ry - 3));
    const y1 = Math.min(surf.h - 1, Math.ceil(cy + ry + 3));
    const invRx = 1 / Math.max(1, rx);
    const invRy = 1 / Math.max(1, ry);
    const data = surf.data;
    const sw = surf.w;
    const maxIdx = leafRamp.length - 1;

    for (let y = y0; y <= y1; y++) {
        const ny = (y - cy) * invRy;
        const ny2 = ny * ny;
        const row = y * sw;
        const yEdge = (y + seed * 0.7) * 0.18;
        const yBough = (y + seed * 0.9) * 0.24;
        for (let x = x0; x <= x1; x++) {
            const nx = (x - cx) * invRx;
            const dBase = nx * nx + ny2;
            if (dBase > 1.32) continue;
            const edgeNoise = (fastFbm((x + seed) * 0.16, yEdge) - 0.5) * 0.58;
            const d = dBase + edgeNoise;
            if (d > 0.96) continue;

            if (d > 0.35 && fastSmoothNoise((x + seed * 1.3) * 0.34, (y - seed) * 0.34) < holeDensity) continue;

            const boughN = fastSmoothNoise((x + seed * 0.4) * 0.22, yBough);
            const lit = (-nx * 0.38 - ny * 0.68) * 0.62 + (boughN - 0.35) * 0.78 + (0.96 - d) * 0.22;
            if (snowRamp && ny < -0.25 && lit > 0.42) {
                data[row + x] = lit > 0.68 ? snowRamp[3] : snowRamp[1];
                continue;
            }
            const idx = Math.max(0, Math.min(maxIdx, Math.floor((lit + 0.42) * 3.8)));
            data[row + x] = leafRamp[idx];
        }
    }
}

/**
 * Continuous area-preserving Quadratic Bezier limb/trunk renderer for Meadow Oaks & Silver Birches.
 * Eliminates stiff vertical poles & abrupt V-stick branches!
 */
function paintMeadowBezierLimb(surf, x0, y0, cx, cy, x1, y1, rStart, rEnd, barkRamp, mossRamp, isBirch, seed) {
    const estLen = Math.hypot(cx - x0, cy - y0) + Math.hypot(x1 - cx, y1 - cy);
    const steps = Math.max(10, Math.ceil(estLen * 2.4));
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
            const n = fastSmoothNoise(ix * 0.42 + seed * 0.3, iy * (isBirch ? 0.34 : 0.16));

            let col;
            if (isBirch) {
                const shade = sunDot > 0.32 ? 4 : (sunDot > -0.10 ? 3 : (sunDot > -0.52 ? 2 : 1));
                const subtleLenticel = r >= 1.8 && Math.abs(u) < 0.55 && ((iy + meadowRandInt(ix >> 1, iy + seed, 9)) % 10 === 0) && hash2i((ix >> 1) + seed, iy) > 0.66;
                const darkRoot = t < 0.12 && n > 0.50;
                col = (subtleLenticel || darkRoot) ? barkRamp[0] : barkRamp[shade];
            } else {
                const lit = 0.45 + sunDot * 0.46 + (n - 0.45) * 0.50;
                const bi = Math.max(0, Math.min(maxB, Math.floor(lit * (maxB + 0.95))));
                col = barkRamp[bi];
                if (mossRamp && t < 0.34 && sunDot > 0.14 && n > 0.68) {
                    col = mossRamp[sunDot > 0.45 ? 3 : 2];
                }
            }
            data[iy * sw + ix] = col;
        }
    }
}

/**
 * Artisan multi-variety woodland climbing vines for Meadow Oaks & Silver Birches.
 * Styles: 'honeysuckle' (cream-gold flowers), 'blackberry' (ruby/violet wild berries),
 * 'wildrose' (soft rose blossoms), 'emerald_ivy' (lush double-strand ivy + hanging tendrils),
 * 'delicate_birch' (subtle lower-trunk ivy accent preserving white silver-birch bark).
 */
function paintWoodlandVineU32(surf, baseX, baseY, midCtrlX, forkX, forkY, rBase, uPal, style, seed, snowRamp) {
    const isSnowy = Boolean(snowRamp);
    const trunkSpan = Math.max(1, baseY - forkY);
    const maxVy = style === 'delicate_birch' ? Math.round(trunkSpan * 0.42) : (trunkSpan - 4);
    const stemDark = uPal.grass[0];
    const leafDark = uPal.grass[1];
    const leafMid = uPal.grass[2];
    const leafHi = uPal.grass[3];
    const leafTip = uPal.grass[4] || uPal.grass[3];

    // Variety accent palettes (blossoms or wild berries — softened at night via uPal brightness check)
    const isDay = ((uPal.grass[3] & 255) > 100);
    const accent = style === 'honeysuckle'
        ? { c1: hexToU32(isDay ? '#f4d35e' : '#a88c42'), c2: hexToU32(isDay ? '#fff5cc' : '#d6c896') }
        : style === 'blackberry'
            ? { c1: hexToU32(isDay ? '#7f1d45' : '#4a1530'), c2: hexToU32(isDay ? '#c93b6b' : '#85294c') }
            : style === 'wildrose'
                ? { c1: hexToU32(isDay ? '#d96b8c' : '#8c445c'), c2: hexToU32(isDay ? '#ffd6e2' : '#c792a4') }
                : null;

    const paintLeafCluster = (lx, ly, side, size) => {
        const x0 = side > 0 ? lx : lx - size;
        // Shadow leaf base
        surf.fillRect(x0, ly, size + 1, 2, leafDark);
        // Main sunlit leaf cluster
        surf.fillRect(x0 + (side > 0 ? 0 : 1), ly - 1, size, 2, leafMid);
        // Sunlit highlight tip
        surf.setPx(side > 0 ? lx + size - 1 : lx - size + 1, ly - 1, isSnowy ? snowRamp[3] : leafHi);
        if (size >= 3) {
            surf.setPx(lx + side * 2, ly - 2, isSnowy ? snowRamp[2] : leafTip);
        }
    };

    // Main winding vine stem + secondary intertwining runner on hero oaks
    const strands = (style === 'emerald_ivy' || style === 'honeysuckle' || style === 'wildrose') ? 2 : 1;
    for (let s = 0; s < strands; s++) {
        const phaseOff = seed * 0.23 + s * Math.PI * 0.92;
        const freq = s === 0 ? (style === 'delicate_birch' ? 2.4 : 3.2) : 2.3;
        const startVy = s === 0 ? 5 : 14;
        const endVy = s === 0 ? maxVy : Math.max(startVy + 6, Math.round(maxVy * 0.78));

        for (let vy = startVy; vy < endVy; vy++) {
            const t = vy / trunkSpan;
            const inv = 1 - t;
            const tx = inv * inv * baseX + 2 * inv * t * midCtrlX + t * t * forkX;
            const wave = Math.sin(t * Math.PI * freq + phaseOff);
            const radiusScale = style === 'delicate_birch' ? 0.80 : (0.76 - s * 0.14);
            const vx = Math.round(tx + wave * (rBase * radiusScale * (1 - t * 0.30)));
            const vineY = baseY - vy;

            // Only paint front-facing vine segments crisply (natural 3D wrap around cylindrical trunk)
            const cosWrap = Math.cos(t * Math.PI * freq + phaseOff);
            surf.setPx(vx, vineY, cosWrap > -0.25 ? stemDark : leafDark);
            if (s === 0 && cosWrap > 0.15) surf.setPx(vx + (wave >= 0 ? -1 : 1), vineY, leafDark);

            const step = style === 'delicate_birch' ? 5 : (s === 0 ? 3 : 4);
            if (vy % step === 0 && cosWrap > -0.35) {
                const side = wave >= 0 ? 1 : -1;
                const leafSz = style === 'delicate_birch' ? 2 : ((vy + s) % 6 === 0 ? 3 : 2);
                paintLeafCluster(vx + side, vineY, side, leafSz);
                // Opposite micro-leaf for lush botanical fullness
                if (style !== 'delicate_birch' && (vy % 6 === 0)) {
                    surf.setPx(vx - side, vineY - 1, leafMid);
                    surf.setPx(vx - side, vineY - 2, leafHi);
                }

                // Blossoms or wild berries nestled in the sunlit foliage!
                if (accent && !isSnowy && ((vy + s * 3) % (style === 'blackberry' ? 9 : 6) === 0)) {
                    const fx = vx + side * 2;
                    const fy = vineY - 1;
                    if (style === 'blackberry') {
                        // Tiny 3-berry woodland cluster
                        surf.setPx(fx, fy, accent.c1);
                        surf.setPx(fx + side, fy + 1, accent.c1);
                        surf.setPx(fx, fy - 1, accent.c2);
                    } else {
                        // Delicate 3-pixel wildflower bloom (honeysuckle / wild rose)
                        surf.setPx(fx, fy, accent.c1);
                        surf.setPx(fx + side, fy, accent.c1);
                        surf.setPx(fx, fy - 1, accent.c2);
                        if (style === 'honeysuckle') surf.setPx(fx + side, fy - 1, accent.c2);
                    }
                }
            }
        }
    }

    // Graceful draping vine tendrils hanging from upper oak trunk & emerald ivy crown!
    if (style === 'emerald_ivy' || style === 'honeysuckle' || style === 'wildrose') {
        const tendrilCount = style === 'emerald_ivy' ? 3 : 2;
        for (let k = 0; k < tendrilCount; k++) {
            const side = k % 2 === 0 ? -1 : 1;
            const tPos = 0.72 + k * 0.08;
            const inv = 1 - tPos;
            const tx = Math.round(inv * inv * baseX + 2 * inv * tPos * midCtrlX + tPos * tPos * forkX) + side * Math.round(rBase * 0.85 + k * 2);
            const ty = Math.round(baseY - tPos * trunkSpan);
            const dropLen = (style === 'emerald_ivy' ? 9 : 6) + (k % 2) * 3;
            for (let d = 0; d < dropLen; d++) {
                const dx = tx + Math.round(Math.sin(d * 0.65 + k) * 0.9);
                const dy = ty + d;
                surf.setPx(dx, dy, d < 2 ? stemDark : leafMid);
                if (d % 3 === 1) surf.setPx(dx + side, dy, isSnowy ? snowRamp[2] : leafHi);
                if (accent && !isSnowy && d === dropLen - 2) surf.setPx(dx, dy, accent.c2);
            }
        }
    }
}

function paintSilverBirchTreeU32(surf, baseX, baseY, height, baseW, leanDir, uPal, seed, snowRamp) {
    const topY = baseY - height;
    const bark = uPal.birchBark;
    const rx = Math.round(height * 0.31);
    const ry = Math.round(height * 0.20);
    const forkX = Math.round(baseX + leanDir * 6);
    const forkY = topY + Math.round(height * 0.34);
    const backBirchRamp = new Uint32Array([uPal.birchLeaf[0], uPal.birchLeaf[1], uPal.birchLeaf[2]]);

    // 1. Back shadowed foliage volume behind upper birch forks
    paintOrganicLeafCanopyU32(surf, forkX - Math.round(rx * 0.48), topY + 20, Math.round(rx * 0.78), Math.round(ry * 0.80), backBirchRamp, seed + 5, 0.20, null);
    paintOrganicLeafCanopyU32(surf, forkX + Math.round(rx * 0.52), topY + 18, Math.round(rx * 0.80), Math.round(ry * 0.78), backBirchRamp, seed + 9, 0.20, null);

    // 2. Graceful organically leaning & curving slender Bezier silver-birch trunk + fine forked limbs!
    surf.blendRect(baseX - baseW - 5, baseY - 1, (baseW + 5) * 2, 3, 8, 12, 10, 0.46);
    const rBase = Math.max(2.6, baseW * 0.56);
    paintMeadowBezierLimb(surf, baseX - 1, baseY - 6, baseX - 4, baseY - 1, baseX - 7, baseY + 1, rBase * 0.55, 1.2, bark, null, true, seed + 1);
    paintMeadowBezierLimb(surf, baseX + 1, baseY - 6, baseX + 4, baseY - 1, baseX + 7, baseY + 1, rBase * 0.55, 1.2, bark, null, true, seed + 2);
    const birchMidX = baseX + leanDir * 9;
    paintMeadowBezierLimb(surf, baseX, baseY + 1, birchMidX, baseY - Math.round(height * 0.38), forkX, forkY, rBase, rBase * 0.52, bark, null, true, seed + 3);
    // Subtle lower-trunk delicate climbing ivy accent on silver birch
    paintWoodlandVineU32(surf, baseX, baseY, birchMidX, forkX, forkY, rBase, uPal, 'delicate_birch', seed + 19, snowRamp);
    // Seamless curving birch leaders tucking naturally into upper crown
    paintMeadowBezierLimb(surf, forkX, forkY + 1, forkX + leanDir * 4, topY + 22, forkX + leanDir * 6, topY + 6, rBase * 0.48, 0.9, bark, null, true, seed + 4);
    paintMeadowBezierLimb(surf, forkX, forkY + 4, forkX - Math.round(rx * 0.28), topY + 28, forkX - Math.round(rx * 0.56), topY + 18, rBase * 0.36, 0.8, bark, null, true, seed + 6);
    paintMeadowBezierLimb(surf, forkX, forkY + 5, forkX + Math.round(rx * 0.30), topY + 26, forkX + Math.round(rx * 0.58), topY + 16, rBase * 0.34, 0.8, bark, null, true, seed + 7);

    // 3. Front sunlit shimmering birch canopy clusters wrapping branch forks
    paintOrganicLeafCanopyU32(surf, forkX - Math.round(rx * 0.54), topY + 18, Math.round(rx * 0.78), Math.round(ry * 0.80), uPal.birchLeaf, seed + 11, 0.21, snowRamp);
    paintOrganicLeafCanopyU32(surf, forkX + Math.round(rx * 0.54), topY + 16, Math.round(rx * 0.80), Math.round(ry * 0.78), uPal.birchLeaf, seed + 29, 0.21, snowRamp);
    paintOrganicLeafCanopyU32(surf, forkX + leanDir * 3, topY + 7, rx, ry, uPal.birchLeaf, seed + 47, 0.18, snowRamp);
    paintOrganicLeafCanopyU32(surf, forkX + leanDir * 5, topY - 4, Math.round(rx * 0.72), Math.round(ry * 0.72), uPal.birchLeaf, seed + 71, 0.23, snowRamp);
}

function paintAncientOakTreeU32(surf, baseX, baseY, height, baseW, leanDir, uPal, seed, snowRamp, vineStyle = 'emerald_ivy') {
    const topY = baseY - height;
    const bark = uPal.oakBark;
    const forkY = topY + Math.round(height * 0.32);
    const forkX = Math.round(baseX + leanDir * 6);
    const rx = Math.round(height * 0.37);
    const ry = Math.round(height * 0.21);
    const rBase = Math.max(4.6, baseW * 0.58);
    const backOakRamp = new Uint32Array([uPal.oakLeaf[0], uPal.oakLeaf[1], uPal.oakLeaf[2]]);

    // 1. Back shadowed oak canopy behind primary boughs
    paintOrganicLeafCanopyU32(surf, forkX - Math.round(rx * 0.62), topY + 16, Math.round(rx * 0.84), Math.round(ry * 0.84), backOakRamp, seed + 3, 0.11, null);
    paintOrganicLeafCanopyU32(surf, forkX + Math.round(rx * 0.62), topY + 15, Math.round(rx * 0.84), Math.round(ry * 0.82), backOakRamp, seed + 7, 0.11, null);

    // 2. Grounded flared buttress roots + organic S-curved trunk + continuous tangent-matched curved boughs!
    surf.blendRect(baseX - baseW - 8, baseY - 1, (baseW + 8) * 2, 3, 6, 10, 8, 0.52);
    paintMeadowBezierLimb(surf, baseX - 2, baseY - 12, baseX - 7, baseY - 3, baseX - Math.round(baseW * 1.05), baseY + 1, rBase * 0.62, 1.8, bark, uPal.grass, false, seed + 11);
    paintMeadowBezierLimb(surf, baseX + 2, baseY - 12, baseX + 7, baseY - 3, baseX + Math.round(baseW * 1.05), baseY + 1, rBase * 0.62, 1.8, bark, uPal.grass, false, seed + 17);
    // Main continuous gnarled oak trunk
    const midCtrlX = baseX + leanDir * 9;
    const midCtrlY = baseY - Math.round((baseY - forkY) * 0.48);
    paintMeadowBezierLimb(surf, baseX, baseY + 2, midCtrlX, midCtrlY, forkX, forkY, rBase, rBase * 0.60, bark, uPal.grass, false, seed + 23);

    // Detailed, varied woodland climbing vine winding organically up the oak trunk!
    paintWoodlandVineU32(surf, baseX, baseY, midCtrlX, forkX, forkY, rBase, uPal, vineStyle, seed, snowRamp);

    // Unbroken central oak leader + sweeping left & right curved boughs
    paintMeadowBezierLimb(surf, forkX, forkY + 2, forkX + leanDir * 4, topY + 20, forkX + leanDir * 6, topY + 4, rBase * 0.56, 1.2, bark, uPal.grass, false, seed + 29);
    paintMeadowBezierLimb(surf, forkX - 1, forkY + 6, forkX - Math.round(rx * 0.36), topY + 24, forkX - Math.round(rx * 0.70), topY + 14, rBase * 0.46, 1.1, bark, uPal.grass, false, seed + 31);
    paintMeadowBezierLimb(surf, forkX + 1, forkY + 6, forkX + Math.round(rx * 0.38), topY + 22, forkX + Math.round(rx * 0.70), topY + 12, rBase * 0.46, 1.1, bark, uPal.grass, false, seed + 37);

    // 3. Front sunlit billowing oak foliage clusters hugging & hiding branch forks
    paintOrganicLeafCanopyU32(surf, forkX - Math.round(rx * 0.64), topY + 13, Math.round(rx * 0.84), Math.round(ry * 0.84), uPal.oakLeaf, seed + 13, 0.13, snowRamp);
    paintOrganicLeafCanopyU32(surf, forkX + Math.round(rx * 0.64), topY + 11, Math.round(rx * 0.86), Math.round(ry * 0.82), uPal.oakLeaf, seed + 37, 0.13, snowRamp);
    paintOrganicLeafCanopyU32(surf, forkX, topY + 2, rx, ry, uPal.oakLeaf, seed + 59, 0.12, snowRamp);
    paintOrganicLeafCanopyU32(surf, forkX + leanDir * 7, topY - 11, Math.round(rx * 0.78), Math.round(ry * 0.76), uPal.oakLeaf, seed + 83, 0.16, snowRamp);
}

function paintKingdomBoulderU32(surf, cx, baseY, rx, ry, uPal, seed, isSnowy = false) {
    const rk = uPal.rock;
    surf.blendRect(cx - rx - 1, baseY, rx * 2 + 3, 2, 6, 10, 12, 0.52);
    for (let dy = -ry; dy <= 1; dy++) {
        const ny = (dy + ry * 0.12) / Math.max(1, ry);
        for (let dx = -rx; dx <= rx; dx++) {
            const nx = dx / Math.max(1, rx);
            const wobble = (fastSmoothNoise((cx + dx + seed) * 0.22, (baseY + dy) * 0.22) - 0.5) * 0.34;
            const d = nx * nx + ny * ny * 1.15 + wobble;
            if (d > 0.95) continue;

            const facet = Math.floor(fastSmoothNoise((cx + dx + seed) * 0.18, (baseY + dy) * 0.18) * 3) / 3;
            const lit = -nx * 0.44 - ny * 0.62 + facet * 0.36;
            let idx = Math.max(0, Math.min(4, Math.floor((lit + 0.55) * 3.4)));
            if (dy >= 0) idx = Math.min(idx, 1);
            let col = rk[idx];
            if (ny < -0.42 && isSnowy) {
                col = lit > 0.25 ? uPal.snow[3] : uPal.snow[1];
            } else if (ny < -0.45 && fastSmoothNoise((cx + dx) * 0.28, (baseY + dy) * 0.28) > 0.54) {
                col = lit > 0.35 ? uPal.grass[3] : uPal.grass[2];
            }
            surf.setPx(cx + dx, baseY + dy, col);
        }
    }
}

function paintEmbeddedBankStoneU32(surf, cx, cy, rx, ry, uPal, hasMoss) {
    for (let dy = -ry; dy <= ry; dy++) {
        const span = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / ((ry + 0.4) * (ry + 0.4)))));
        if (span <= 0) continue;
        surf.fillRect(cx - span - 1, cy + dy, span * 2 + 2, 1, uPal.earth[0]);
        for (let dx = -span; dx <= span; dx++) {
            const topLit = dy <= -Math.max(0, ry - 1) && dx <= Math.floor(span * 0.45);
            const bottomDark = dy >= ry;
            let col = bottomDark ? uPal.earth[1] : (topLit ? uPal.rock[3] : (dx < 0 ? uPal.rock[2] : uPal.rock[1]));
            if (hasMoss && dy === -ry && dx <= 0) col = uPal.grass[2];
            surf.setPx(cx + dx, cy + dy, col);
        }
    }
}

function renderMeadowStaticToCanvas(width, height, light, mode) {
    const isSnowy = mode === 'snow';
    const uPal = light ? MEADOW_PAL_U32.day : MEADOW_PAL_U32.night;
    const snowRamp = isSnowy ? uPal.snow : null;
    const waterlineY = getMeadowWaterlineY(height);
    const surf = createPixelSurface(width, height);

    const pathYArr = new Int16Array(width);
    for (let x = 0; x < width; x++) pathYArr[x] = getGroundY(x, 'meadow', width, height);
    const pathY = (x) => pathYArr[Math.max(0, Math.min(width - 1, Math.round(x)))];

    // 1. CONTINUOUS 3-PLANE ALPINE & HIGHLAND MOUNTAIN RANGE
    paintMeadowMountainRangeU32(surf, width, height, pathYArr, uPal, mode, light);

    // 2. ORGANIC MULTI-DEPTH WOODLAND UNDERSTORY & IRREGULAR RECESSED TRUNKS
    const deepGroves = [
        { f: 0.02, w: 6, h: 0.46, tone: 0, tilt: 0.03 },
        { f: 0.075, w: 4, h: 0.38, tone: 1, tilt: -0.02 },
        { f: 0.115, w: 5, h: 0.42, tone: 0, tilt: 0.02 },
        { f: 0.165, w: 3, h: 0.32, tone: 1, tilt: 0.01 },
        { f: 0.215, w: 4, h: 0.36, tone: 0, tilt: -0.02 },
        { f: 0.705, w: 4, h: 0.34, tone: 1, tilt: 0.02 },
        { f: 0.755, w: 5, h: 0.44, tone: 0, tilt: -0.02 },
        { f: 0.835, w: 6, h: 0.40, tone: 0, tilt: 0.01 },
        { f: 0.895, w: 4, h: 0.48, tone: 1, tilt: -0.03 },
        { f: 0.965, w: 7, h: 0.50, tone: 0, tilt: 0.02 },
    ];
    const deepLeafRamp = new Uint32Array([uPal.deepWood[0], uPal.deepWood[1], uPal.deepWood[2], uPal.oakLeaf[1]]);
    const bushLeafRamp = new Uint32Array([uPal.deepWood[0], uPal.deepWood[1], uPal.oakLeaf[0], uPal.oakLeaf[1]]);
    deepGroves.forEach((tr, i) => {
        const tx = Math.round(width * tr.f);
        const gy = pathY(tx);
        const th = Math.round(height * tr.h);
        const col = uPal.deepWood[tr.tone];
        for (let y = 0; y < th; y++) {
            const lean = Math.round(y * tr.tilt);
            const flare = y < 12 ? Math.floor((12 - y) * 0.25) : 0;
            surf.fillRect(tx + lean - Math.floor(flare * 0.5), gy - y, tr.w + flare, 1, col);
        }
        paintOrganicLeafCanopyU32(surf, tx + Math.round(th * tr.tilt), gy - th + 6, 22 + tr.w * 2, 15 + tr.w, deepLeafRamp, 17 + i * 29, 0.14, snowRamp);
        paintOrganicLeafCanopyU32(surf, tx + (i % 2 === 0 ? 5 : -5), gy - 6, 15 + (i % 3) * 4, 9 + (i % 2) * 3, bushLeafRamp, 81 + i * 19, 0.08, snowRamp);
    });

    // 3. WEATHERED CEDAR TIMBER PALISADE FENCE (Center clearing x = 29..67%)
    const fenceX1 = Math.round(width * 0.295);
    const fenceX2 = Math.round(width * 0.672);
    for (let fx = fenceX1; fx <= fenceX2; fx += 5) {
        const nfx = fx / Math.max(1, width);
        if (nfx > 0.45 && nfx < 0.51) continue;
        const fgy = pathY(fx) - 2;
        const postH = 12 + meadowRandInt(fx, 13, 6);
        surf.fillRect(fx, fgy - postH, 4, postH + 3, uPal.timber[0]);
        surf.fillRect(fx, fgy - postH, 2, postH + 2, uPal.timber[2]);
        surf.fillRect(fx, fgy - postH, 1, postH + 1, uPal.timber[3]);
        surf.fillRect(fx + 1, fgy - postH - 1, 2, 1, isSnowy ? uPal.snow[3] : uPal.timber[4]);
    }
    for (let fx = fenceX1; fx <= fenceX2; fx++) {
        const nfx = fx / Math.max(1, width);
        if (nfx > 0.45 && nfx < 0.51) continue;
        const fgy = pathY(fx) - 2;
        surf.fillRect(fx, fgy - 10, 1, 2, uPal.timber[1]);
        surf.fillRect(fx, fgy - 10, 1, 1, isSnowy ? uPal.snow[2] : uPal.timber[3]);
        surf.fillRect(fx, fgy - 4, 1, 2, uPal.timber[1]);
    }
    const bannerX = Math.round(width * 0.34);
    const bannerBaseY = pathY(bannerX) - 1;
    surf.fillRect(bannerX - 1, bannerBaseY - 36, 2, 38, uPal.timber[0]);
    surf.fillRect(bannerX - 1, bannerBaseY - 36, 1, 37, uPal.timber[3]);
    surf.fillRect(bannerX - 1, bannerBaseY - 35, 12, 1, isSnowy ? uPal.snow[3] : uPal.timber[4]);

    // 4. HERO MULTI-SPECIES WOODLAND TREES (Ancient Mossy Oaks + White Silver Birches!)
    const leftOak1X = Math.round(width * 0.045);
    const leftBirchX = Math.round(width * 0.135);
    const leftOak2X = Math.round(width * 0.195);
    const rightOak1X = Math.round(width * 0.720);
    const rightBirchX = Math.round(width * 0.772);
    const rightOak2X = Math.round(width * 0.958);

    paintAncientOakTreeU32(surf, leftOak2X, pathY(leftOak2X), Math.round(height * 0.45), 10, 1, uPal, 103, snowRamp, 'blackberry');
    paintAncientOakTreeU32(surf, leftOak1X, pathY(leftOak1X), Math.round(height * 0.56), 14, 1, uPal, 211, snowRamp, 'honeysuckle');
    paintSilverBirchTreeU32(surf, leftBirchX, pathY(leftBirchX), Math.round(height * 0.49), 7, 1, uPal, 307, snowRamp);

    paintAncientOakTreeU32(surf, rightOak1X, pathY(rightOak1X), Math.round(height * 0.48), 11, -1, uPal, 409, snowRamp, 'wildrose');
    paintAncientOakTreeU32(surf, rightOak2X, pathY(rightOak2X), Math.round(height * 0.58), 14, -1, uPal, 503, snowRamp, 'emerald_ivy');
    paintSilverBirchTreeU32(surf, rightBirchX, pathY(rightBirchX), Math.round(height * 0.52), 7, -1, uPal, 601, snowRamp);

    // 5. STACKED CHISELED KINGDOM BOULDERS & MOSSY STONE SHRINE
    const shrineX = Math.round(width * 0.222);
    const shrineY = pathY(shrineX);
    paintKingdomBoulderU32(surf, Math.round(width * 0.085), pathY(Math.round(width * 0.085)) + 1, 13, 8, uPal, 19, isSnowy);
    paintKingdomBoulderU32(surf, Math.round(width * 0.108), pathY(Math.round(width * 0.108)) + 1, 9, 6, uPal, 29, isSnowy);

    // Sculpted Mossy Woodland Waystone Arch Shrine with Recessed Votive Alcove & Creeping Ivy!
    surf.blendRect(shrineX - 14, shrineY, 29, 3, 6, 10, 8, 0.46);
    surf.fillRect(shrineX - 13, shrineY - 3, 27, 5, uPal.rock[0]);
    surf.fillRect(shrineX - 12, shrineY - 4, 25, 2, uPal.rock[2]);
    surf.fillRect(shrineX - 11, shrineY - 4, 18, 1, isSnowy ? uPal.snow[3] : uPal.rock[4]);
    // Beveled ashlar stone shrine body + sculpted recessed arch niche
    surf.fillRect(shrineX - 8, shrineY - 25, 17, 21, uPal.rock[1]);
    surf.fillRect(shrineX - 8, shrineY - 25, 4, 21, uPal.rock[3]);
    surf.fillRect(shrineX + 6, shrineY - 25, 3, 21, uPal.rock[0]);
    for (let sy = shrineY - 20; sy < shrineY - 4; sy += 6) {
        surf.fillRect(shrineX - 8, sy, 17, 1, uPal.rock[0]);
    }
    // Arched dark votive niche (lit warmly at night by a flickering shrine candle!)
    surf.fillRect(shrineX - 3, shrineY - 20, 7, 12, uPal.rock[0]);
    surf.fillRect(shrineX - 2, shrineY - 21, 5, 1, uPal.rock[0]);
    surf.fillRect(shrineX - 2, shrineY - 19, 5, 10, hexToU32('#141923'));
    surf.fillRect(shrineX - 3, shrineY - 8, 7, 2, uPal.rock[3]);
    // Gabled pitched stone shrine roof cap + mossy crown & creeping ivy
    for (let r = 0; r <= 6; r++) {
        const rw = 11 - r;
        surf.fillRect(shrineX - rw, shrineY - 26 - r, rw * 2 + 1, 1, r % 2 === 0 ? uPal.rock[1] : uPal.rock[2]);
        surf.fillRect(shrineX - rw, shrineY - 26 - r, Math.max(2, rw), 1, isSnowy ? uPal.snow[3] : uPal.rock[4]);
    }
    if (!isSnowy) {
        surf.fillRect(shrineX - 10, shrineY - 26, 6, 2, uPal.grass[2]);
        surf.fillRect(shrineX - 8, shrineY - 27, 4, 1, uPal.grass[3]);
        for (let ivy = 0; ivy < 11; ivy++) {
            const ix = shrineX + 5 + Math.round(Math.sin(ivy * 0.7) * 1.5);
            surf.setPx(ix, shrineY - 24 + ivy, uPal.grass[2]);
            if ((ivy & 1) === 0) surf.setPx(ix + 1, shrineY - 24 + ivy, uPal.grass[3]);
        }
    }
    paintKingdomBoulderU32(surf, shrineX - 14, shrineY + 1, 8, 5, uPal, 61, isSnowy);

    const lampX = Math.round(width * 0.258);
    const lampBaseY = pathY(lampX);
    surf.fillRect(lampX - 1, lampBaseY - 30, 3, 32, uPal.timber[0]);
    surf.fillRect(lampX - 1, lampBaseY - 30, 1, 31, uPal.timber[3]);
    surf.fillRect(lampX, lampBaseY - 30, 10, 2, uPal.timber[1]);
    surf.fillRect(lampX, lampBaseY - 30, 9, 1, isSnowy ? uPal.snow[3] : uPal.timber[4]);
    for (let b = 0; b < 5; b++) {
        surf.fillRect(lampX + 1 + b, lampBaseY - 24 - b, 1, 2, uPal.timber[2]);
    }

    paintKingdomBoulderU32(surf, Math.round(width * 0.688), pathY(Math.round(width * 0.688)) + 1, 12, 8, uPal, 83, isSnowy);
    paintKingdomBoulderU32(surf, Math.round(width * 0.710), pathY(Math.round(width * 0.710)) + 1, 8, 5, uPal, 97, isSnowy);

    // 6. GRAND THATCHED-ROOF TIMBER APIARY PAVILION (~84px wide x 58px tall — harmonious with hero Bear & Stag!)
    const pavX = Math.round(width * 0.840);
    const pavY = pathY(pavX);
    const pavHalfW = 39;

    surf.blendRect(pavX - pavHalfW - 4, pavY - 1, (pavHalfW + 4) * 2, 4, 6, 10, 8, 0.56);
    surf.fillRect(pavX - pavHalfW, pavY - 5, pavHalfW * 2, 6, uPal.rock[0]);
    for (let sx = pavX - pavHalfW + 1; sx < pavX + pavHalfW - 4; sx += 9) {
        surf.fillRect(sx, pavY - 5, 7, 4, uPal.rock[2]);
        surf.fillRect(sx, pavY - 5, 6, 1, isSnowy ? uPal.snow[2] : uPal.rock[4]);
    }

    const eaveY = pavY - 38;
    surf.fillRect(pavX - pavHalfW + 2, eaveY, (pavHalfW - 2) * 2, 33, uPal.timber[0]);
    for (let px = pavX - pavHalfW + 3; px < pavX + pavHalfW - 3; px += 5) {
        surf.fillRect(px, eaveY + 1, 4, 31, uPal.timber[1]);
        surf.fillRect(px, eaveY + 1, 1, 31, uPal.timber[2]);
    }

    surf.fillRect(pavX - 32, pavY - 11, 64, 3, uPal.timber[3]);
    surf.fillRect(pavX - 32, pavY - 8, 64, 1, uPal.timber[0]);
    [pavX - 28, pavX, pavX + 26].forEach((legX) => {
        surf.fillRect(legX, pavY - 8, 3, 3, uPal.timber[2]);
        surf.fillRect(legX, pavY - 8, 1, 3, uPal.timber[4]);
    });

    const slotDark = hexToU32('#0b0806');
    const slotRim = hexToU32('#1a120d');
    // (a) Left 2-story cedar Langstroth hive
    const h1X = pavX - 20;
    surf.fillRect(h1X - 8, pavY - 28, 17, 17, uPal.thatch[1]);
    surf.fillRect(h1X - 8, pavY - 28, 10, 17, uPal.thatch[2]);
    surf.fillRect(h1X - 8, pavY - 20, 17, 1, uPal.timber[0]);
    surf.fillRect(h1X - 3, pavY - 24, 7, 2, uPal.timber[2]);
    surf.fillRect(h1X - 9, pavY - 31, 19, 3, uPal.timber[3]);
    surf.fillRect(h1X - 9, pavY - 31, 17, 1, uPal.thatch[4]);
    surf.fillRect(h1X - 4, pavY - 14, 9, 2, slotDark);
    surf.fillRect(h1X - 5, pavY - 12, 11, 1, uPal.thatch[4]);

    // (b) Center 3-story Grand Honey Hive
    const h2X = pavX;
    surf.fillRect(h2X - 9, pavY - 33, 18, 22, uPal.thatch[1]);
    surf.fillRect(h2X - 9, pavY - 33, 11, 22, uPal.thatch[3]);
    surf.fillRect(h2X - 9, pavY - 26, 18, 1, uPal.timber[0]);
    surf.fillRect(h2X - 9, pavY - 19, 18, 1, uPal.timber[0]);
    surf.fillRect(h2X - 3, pavY - 30, 7, 2, uPal.timber[2]);
    surf.fillRect(h2X - 3, pavY - 23, 7, 2, uPal.timber[2]);
    surf.fillRect(h2X - 10, pavY - 36, 20, 3, uPal.timber[3]);
    surf.fillRect(h2X - 10, pavY - 36, 18, 1, uPal.thatch[4]);
    surf.fillRect(h2X - 5, pavY - 14, 10, 2, slotDark);
    surf.fillRect(h2X - 6, pavY - 12, 12, 1, uPal.thatch[4]);

    // (c) Right Hand-Coiled Woven Golden-Straw Skep Hive
    const h3X = pavX + 19;
    for (let r = 0; r < 16; r++) {
        const half = Math.max(2, Math.round(Math.sin(((r + 2.0) / 18.0) * Math.PI) * 8.6));
        const ry = pavY - 12 - r;
        const isLightCoil = (r & 1) === 0;
        surf.fillRect(h3X - half, ry, half * 2 + 1, 1, isLightCoil ? uPal.thatch[3] : uPal.thatch[1]);
        surf.fillRect(h3X - half, ry, Math.max(3, half), 1, isLightCoil ? uPal.thatch[4] : uPal.thatch[2]);
    }
    surf.fillRect(h3X - 3, pavY - 15, 7, 4, slotDark);
    surf.fillRect(h3X - 2, pavY - 16, 5, 1, slotRim);

    [pavX - pavHalfW + 1, pavX + pavHalfW - 5].forEach((postX) => {
        surf.fillRect(postX, eaveY, 4, 34, uPal.timber[0]);
        surf.fillRect(postX, eaveY, 3, 34, uPal.timber[2]);
        surf.fillRect(postX, eaveY, 1, 33, uPal.timber[4]);
    });
    for (let b = 0; b < 5; b++) {
        surf.fillRect(pavX - pavHalfW + 5 + b, eaveY + 6 - b, 2, 2, uPal.timber[2]);
        surf.fillRect(pavX + pavHalfW - 7 - b, eaveY + 6 - b, 2, 2, uPal.timber[2]);
    }
    surf.fillRect(pavX - pavHalfW - 9, eaveY - 1, (pavHalfW + 9) * 2, 3, uPal.timber[0]);
    surf.fillRect(pavX - pavHalfW - 9, eaveY - 1, (pavHalfW + 9) * 2, 1, uPal.timber[3]);

    const roofH = 20;
    for (let r = 0; r < roofH; r++) {
        const prog = r / (roofH - 1);
        const span = Math.round((pavHalfW + 10) - prog * 13);
        const ry = eaveY - 1 - r;
        for (let dx = -span; dx <= span; dx++) {
            const sx = pavX + dx;
            if (isSnowy && r >= roofH - 7 + meadowRandInt(sx >> 1, 4, 3)) {
                surf.setPx(sx, ry, dx < 0 ? uPal.snow[3] : uPal.snow[1]);
                continue;
            }
            const straw = meadowRandInt(sx, ry * 3, 4);
            let idx = dx < -span * 0.2 ? 3 : (dx < span * 0.35 ? 2 : 1);
            if (straw === 0 && r > 1) idx = Math.min(4, idx + 1);
            if (straw === 3) idx = Math.max(0, idx - 1);
            if (r === 0) idx = 0;
            surf.setPx(sx, ry, uPal.thatch[idx]);
        }
        if (r === 0) {
            for (let dx = -span; dx <= span; dx += 3) {
                surf.fillRect(pavX + dx, ry + 1, 2, 1 + meadowRandInt(dx, 9, 3), uPal.thatch[1]);
            }
        }
    }
    surf.fillRect(pavX - (pavHalfW - 3), eaveY - roofH - 1, (pavHalfW - 3) * 2, 2, isSnowy ? uPal.snow[3] : uPal.timber[2]);
    surf.fillRect(pavX - (pavHalfW - 4), eaveY - roofH - 1, (pavHalfW - 4) * 2, 1, isSnowy ? uPal.snow[3] : uPal.thatch[4]);
    if (!isSnowy) {
        surf.fillRect(pavX - 15, eaveY - roofH - 1, 10, 1, uPal.grass[2]);
        surf.fillRect(pavX + 9, eaveY - roofH, 8, 1, uPal.grass[1]);
    }

    const logX = pavX + pavHalfW + 4;
    const logY = pathY(logX);
    surf.blendRect(logX - 2, logY - 1, 13, 2, 6, 10, 8, 0.46);
    for (let row = 0; row < 2; row++) {
        for (let l = 0; l < 3 - row; l++) {
            const lx = logX + l * 4 + row * 2;
            const ly = logY - 4 - row * 3;
            surf.fillRect(lx, ly, 4, 3, uPal.timber[0]);
            surf.fillRect(lx, ly, 3, 1, isSnowy && row === 1 ? uPal.snow[3] : uPal.timber[4]);
        }
    }
    const crockX = pavX - pavHalfW - 6;
    const crockY = pathY(crockX);
    surf.blendRect(crockX - 4, crockY - 1, 9, 2, 6, 10, 8, 0.48);
    surf.fillRect(crockX - 4, crockY - 8, 8, 7, hexToU32('#4f2c1a'));
    surf.fillRect(crockX - 3, crockY - 8, 5, 6, hexToU32('#854e2e'));
    surf.fillRect(crockX - 3, crockY - 9, 6, 2, hexToU32('#b07040'));
    surf.fillRect(crockX - 2, crockY - 9, 4, 1, hexToU32('#dda03e'));

    // 7. NATURAL WORLD-ALIGNED LAYERED EARTH & ROUNDED RIVER-COBBLE EMBANKMENT
    for (let x = 0; x < width; x++) {
        const gy = pathYArr[x];
        const turfN = fastSmoothNoise(x * 0.22, gy * 0.22);
        const lipHang = 2 + meadowRandInt(x >> 1, 5, 3);
        if (isSnowy) {
            surf.fillRect(x, gy - 1, 1, 2, turfN > 0.45 ? uPal.snow[3] : uPal.snow[2]);
            surf.fillRect(x, gy + 1, 1, lipHang, uPal.snow[1]);
            surf.fillRect(x, gy + 1, 1, Math.max(1, lipHang - 1), uPal.snow[2]);
        } else {
            surf.fillRect(x, gy - 1, 1, 2, turfN > 0.56 ? uPal.grass[4] : (turfN > 0.34 ? uPal.grass[3] : uPal.grass[2]));
            surf.fillRect(x, gy + 1, 1, lipHang, uPal.grass[1]);
            surf.fillRect(x, gy + 1, 1, Math.max(1, lipHang - 1), turfN > 0.48 ? uPal.grass[2] : uPal.grass[1]);
        }
        surf.fillRect(x, gy + 1 + lipHang, 1, 2, uPal.earth[0]);

        for (let py = gy + 5; py < waterlineY; py++) {
            const depthFromWater = waterlineY - py;
            const strataN = fastSmoothNoise(x * 0.08, py * 0.24);
            const band = Math.sin(py * 0.52 + strataN * 2.2);
            let idx;
            if (depthFromWater <= 2) idx = 0;
            else if (depthFromWater <= 5) idx = band > 0.15 ? 2 : 1;
            else idx = band > 0.45 ? 4 : (band > -0.05 ? 3 : (band > -0.55 ? 2 : 1));
            if (depthFromWater > 3 && meadowRandInt(x, py, 19) === 0) idx = Math.max(0, idx - 1);
            surf.data[py * width + x] = uPal.earth[idx];
        }
    }

    const bankMidY = Math.round((Math.round(height * 0.745) + waterlineY) * 0.5) + 1;
    for (let sx = 10; sx < width - 10; sx += 16 + meadowRandInt(sx, 37, 13)) {
        const sy = bankMidY + (meadowRandInt(sx, 41, 5) - 2);
        const rx = 3 + meadowRandInt(sx, 43, 4);
        const ry = 2 + meadowRandInt(sx, 47, 2);
        if (sy + ry < waterlineY - 1 && sy - ry > pathY(sx) + 3) {
            paintEmbeddedBankStoneU32(surf, sx, sy, rx, ry, uPal, !isSnowy && meadowRandInt(sx, 53, 3) === 0);
        }
    }

    [leftOak1X, leftBirchX, rightOak1X, rightBirchX, rightOak2X].forEach((rx, idx) => {
        const gy = pathY(rx);
        for (let side = -1; side <= 1; side += 2) {
            const len = 5 + ((idx + (side > 0 ? 2 : 0)) % 3);
            for (let step = 0; step < len; step++) {
                const t = step / Math.max(1, len);
                const px = rx + side * (1 + step);
                const py = gy - 1 + Math.round(t * 5);
                if (py < waterlineY - 3) {
                    surf.fillRect(px, py + 1, 2, 1, uPal.earth[0]);
                    surf.fillRect(px, py, step < 3 ? 2 : 1, 1, step < 2 ? uPal.oakBark[3] : uPal.oakBark[2]);
                }
            }
        }
    });

    surf.fillRect(0, waterlineY, width, height - waterlineY, uPal.waterDeep);
    return surf.toCanvas();
}

/** Builds or retrieves the cached static Meadow scene in ~0ms on repeat Day/Night/weather switches! */
export function buildMeadowStaticScene(sCtx, _sRect, width = pw, height = ph) {
    const mode = getMeadowWeatherMode();
    const key = `m_v3|${width}|${height}|${isLightMode ? 1 : 0}|${mode}`;
    let cached = lruGet(meadowStaticLRU, key);
    if (!cached) {
        cached = renderMeadowStaticToCanvas(width, height, isLightMode, mode);
        lruSet(meadowStaticLRU, key, cached, 6);
    }
    sCtx.imageSmoothingEnabled = false;
    sCtx.drawImage(cached, 0, 0, width, height);
}

// ============================================================================
// BÖLÜM BAŞI: ÖN-PİŞİRİLMİŞ FENER HALELİ CANLI ATMOSFER
// ============================================================================

const lanternGlowCache = new Map();

function getLanternGlowCanvas(radius, boostTag) {
    const key = `${radius}|${boostTag}`;
    if (lanternGlowCache.has(key)) return lanternGlowCache.get(key);
    const size = radius * 2 + 3;
    const mid = radius + 1;
    const boost = boostTag === 'hi' ? 1.25 : 0.85;
    const surf = createPixelSurface(size, size);
    const rings = [
        { r: radius, a: 0.06 * boost, rgb: [217, 119, 6] },
        { r: Math.round(radius * 0.72), a: 0.10 * boost, rgb: [245, 158, 11] },
        { r: Math.round(radius * 0.46), a: 0.17 * boost, rgb: [251, 191, 36] },
        { r: Math.max(3, Math.round(radius * 0.26)), a: 0.28 * boost, rgb: [254, 240, 138] },
    ];
    for (let i = 0; i < rings.length; i++) {
        const ring = rings[i];
        const R = ring.r;
        const [r, g, b] = ring.rgb;
        const a = Math.min(0.42, ring.a);
        for (let dy = -R; dy <= R; dy++) {
            const span = Math.round(Math.sqrt(Math.max(0, R * R - dy * dy)));
            if (span > 0) surf.blendRect(mid - span, mid + dy, span * 2 + 1, 1, r, g, b, a);
        }
    }
    const c = surf.toCanvas();
    lanternGlowCache.set(key, c);
    return c;
}

function drawWarmLanternGlow(lx, ly, time, radius) {
    const mode = getMeadowWeatherMode();
    const boostTag = (mode === 'rain' || mode === 'overcast' || !isLightMode) ? 'hi' : 'lo';
    const glowImg = getLanternGlowCanvas(radius, boostTag);
    const flick = 0.86 + 0.14 * Math.sin(time * 0.011 + lx) * Math.cos(time * 0.017);
    ctx.globalAlpha = flick;
    ctx.drawImage(glowImg, Math.round(lx) - radius - 1, Math.round(ly) - radius - 1);
    ctx.globalAlpha = 1;

    pRect(lx - 2, ly - 3, 5, 1, '#1a1412');
    pRect(lx - 2, ly + 2, 5, 1, '#1a1412');
    pRect(lx - 2, ly - 2, 1, 4, '#241c18');
    pRect(lx + 2, ly - 2, 1, 4, '#241c18');
    pRect(lx - 1, ly - 2, 3, 4, '#f59e0b');
    pRect(lx - 1, ly - 1, 3, 2, '#fcd34d');
    pRect(lx, ly - 1, 1, 2, '#fef9c3');
}

export function drawMeadowDynamicAtmosphere(time) {
    const pal = getMeadowPalette(isLightMode);
    const mode = getMeadowWeatherMode();
    const waterlineY = getMeadowWaterlineY(ph);

    if (mode === 'clear' || mode === 'partly') {
        const beamCol = mode === 'clear'
            ? (isLightMode ? 'rgba(245, 232, 184, 0.056)' : 'rgba(148, 186, 232, 0.030)')
            : pal.sunbeam;
        setSceneFill(beamCol);
        for (let s = 0; s < 4; s++) {
            const baseX = Math.round(pw * (0.14 + s * 0.23) + Math.sin(time * 0.00028 + s * 1.7) * 14);
            const beamW = 9 + (s % 2) * 5;
            for (let y = 10; y < waterlineY - 6; y += 3) {
                const xOff = Math.round(y * 0.22);
                ctx.fillRect(baseX + xOff, y, beamW, 3);
            }
        }
    }

    const mistCount = (mode === 'overcast' || mode === 'rain') ? 9 : 5;
    const mistAlpha = (mode === 'overcast') ? (isLightMode ? 0.22 : 0.13) : (isLightMode ? 0.13 : 0.07);
    for (let m = 0; m < mistCount; m++) {
        const drift = (time * (0.0045 + m * 0.0010) + m * 83) % (pw + 110);
        const mx = Math.round(drift - 55);
        const my = Math.round(ph * 0.62) + (m % 4) * 5;
        const mw = 48 + (m % 3) * 20;
        pRect(mx, my, mw, 2, `rgba(${pal.mistRgb}, ${mistAlpha.toFixed(2)})`);
        pRect(mx + 8, my - 1, mw - 16, 1, `rgba(${pal.mistRgb}, ${(mistAlpha * 0.7).toFixed(2)})`);
    }

    if (isLightMode && (mode === 'clear' || mode === 'partly')) {
        const birdCol = pal.crag[0];
        for (let b = 0; b < 3; b++) {
            const bx = Math.round(((time * (0.014 + b * 0.002) + b * 48) % (pw + 60)) - 30);
            const by = Math.round(ph * 0.20 + b * 6 + Math.sin(time * 0.002 + b * 2.1) * 4);
            const wingUp = Math.sin(time * 0.012 + b * 1.9) > 0 ? -1 : 1;
            pRect(bx, by, 2, 1, birdCol);
            pRect(bx - 2, by + wingUp, 2, 1, birdCol);
            pRect(bx + 2, by + wingUp, 2, 1, birdCol);
        }
    }

    const bannerX = Math.round(pw * 0.34);
    const bannerTopY = getGroundY(bannerX, 'meadow', pw, ph) - 35;
    const wind = getMeadowWind(bannerX, time);
    for (let py = 0; py < 14; py++) {
        const t = py / 13;
        const sway = Math.round(wind * (0.8 + t * 2.3) + Math.sin(time * 0.005 + py * 0.4) * 0.7);
        const w = py < 9 ? 8 : Math.max(1, 8 - (py - 8) * 2);
        const bx = bannerX + 2 + sway;
        pRect(bx, bannerTopY + 1 + py, w, 1, pal.banner[0]);
        if (w >= 4) pRect(bx + 1, bannerTopY + 1 + py, Math.max(1, w - 2), 1, py < 7 ? pal.banner[1] : pal.banner[2]);
        if (py >= 2 && py <= 9 && w >= 5) pRect(bx + Math.floor(w * 0.5), bannerTopY + 1 + py, 1, 1, pal.banner[3]);
    }

    // 1. Woodland Path Lantern Post (smooth radial glow + soft downward golden cone at night!)
    const lampX = Math.round(pw * 0.258) + 8;
    const lampTopY = getGroundY(lampX, 'meadow', pw, ph) - 28;
    const lampSway = Math.round(getMeadowWind(lampX, time) * 1.1);
    pRect(lampX, lampTopY, 1, 3, '#1f1916');
    pRect(lampX + lampSway, lampTopY + 2, 1, 2, '#2d2520');
    drawWarmLanternGlow(lampX + lampSway, lampTopY + 6, time, isLightMode ? 15 : 22);
    const spillY = getGroundY(lampX, 'meadow', pw, ph);
    if (!isLightMode) {
        for (let cone = 0; cone < 22; cone += 3) {
            const cw = 6 + Math.round(cone * 0.72);
            pRect(lampX - Math.floor(cw * 0.5), lampTopY + 9 + cone, cw, 3, `rgba(251, 191, 36, ${(0.055 * (1 - cone / 26)).toFixed(3)})`);
        }
    }
    pRect(lampX - 13, spillY - 1, 27, 3, `rgba(245, 158, 11, ${isLightMode ? '0.09' : '0.22'})`);

    // 2. Mossy Waystone Shrine Votive Candle Flame glowing softly inside the stone alcove!
    const shrineX = Math.round(pw * 0.222);
    const shrineY = getGroundY(shrineX, 'meadow', pw, ph);
    const isNightOrWet = !isLightMode || mode === 'rain' || mode === 'overcast';
    if (isNightOrWet) {
        const vFlick = 0.85 + 0.15 * Math.sin(time * 0.013);
        const vGlow = getLanternGlowCanvas(isLightMode ? 10 : 14, isLightMode ? 'lo' : 'hi');
        ctx.globalAlpha = vFlick * (isLightMode ? 0.45 : 0.82);
        ctx.drawImage(vGlow, shrineX - (isLightMode ? 11 : 15), shrineY - 14 - (isLightMode ? 11 : 15));
        ctx.globalAlpha = 1;
        pRect(shrineX - 1, shrineY - 11, 2, 2, '#e2d9c8');
        pRect(shrineX, shrineY - 13, 1, 2, '#f59e0b');
        pRect(shrineX, shrineY - 14, 1, 1, '#fef9c3');
    }

    // 3. Grand Thatched Apiary Eaves Lantern + Warm Interior Hive Illumination at Night!
    const pavX = Math.round(pw * 0.840);
    const pavY = getGroundY(pavX, 'meadow', pw, ph);
    const pavLampX = pavX - 42;
    const pavLampTopY = pavY - 36;
    const pavSway = Math.round(getMeadowWind(pavLampX, time) * 0.9);
    pRect(pavLampX, pavLampTopY, 1, 4, '#1f1916');
    drawWarmLanternGlow(pavLampX + pavSway, pavLampTopY + 7, time + 1200, isLightMode ? 16 : 24);
    pRect(pavLampX - 12, getGroundY(pavLampX, 'meadow', pw, ph) - 1, 28, 3, `rgba(245, 158, 11, ${isLightMode ? '0.09' : '0.24'})`);

    if (!isLightMode) {
        // Cozy hanging pendant bulb inside the thatched apiary pavilion illuminating the 3 golden hives!
        const intGlow = getLanternGlowCanvas(24, 'hi');
        const intFlick = 0.88 + 0.12 * Math.sin(time * 0.008 + 2.1);
        ctx.globalAlpha = intFlick * 0.72;
        ctx.drawImage(intGlow, pavX - 25, (pavY - 26) - 25);
        ctx.globalAlpha = 1;
        pRect(pavX, pavY - 38, 1, 4, '#241c18');
        pRect(pavX - 1, pavY - 34, 3, 2, '#fde68a');
        pRect(pavX, pavY - 34, 1, 1, '#ffffff');
        // Enchanted drifting meadow fireflies at night
        for (let f = 0; f < 10; f++) {
            const fx = Math.round(((f * 73 + Math.sin(time * 0.0011 + f * 1.7) * 18 + time * 0.003) % (pw - 24)) + 12);
            const fy = Math.round(ph * 0.42 + (f * 23) % Math.max(24, Math.floor(ph * 0.30)) + Math.sin(time * 0.0018 + f * 2.1) * 7);
            const pulse = 0.30 + 0.65 * (0.5 + 0.5 * Math.sin(time * 0.0046 + f * 2.4));
            pRect(fx - 1, fy - 1, 3, 3, `rgba(253, 224, 71, ${(pulse * 0.22).toFixed(2)})`);
            pRect(fx, fy, 1, 1, `rgba(254, 249, 195, ${pulse.toFixed(2)})`);
        }
    }
}

// ============================================================================
// BÖLÜM BAŞI: JACK SROM KALİTESİNDE EL İŞÇİLİĞİ GRIZZLY BOZ AYI (70x52px)
//             VE ASİL KOYU BOYNUZLU ORMAN GEYİĞİ (64x56px)
// ============================================================================

function paintPixelDisk(surf, cx, cy, rx, ry, colU32) {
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

function paintPixelCapsule(surf, x0, y0, x1, y1, rStart, rEnd, colU32) {
    const dist = Math.max(1, Math.hypot(x1 - x0, y1 - y0));
    const steps = Math.ceil(dist * 1.8);
    for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = x0 + (x1 - x0) * t;
        const y = y0 + (y1 - y0) * t;
        const r = rStart + (rEnd - rStart) * t;
        paintPixelDisk(surf, x, y, r, r, colU32);
    }
}

function stampPixelMatrix(surf, rows, ox, oy, colorMap) {
    const baseX = Math.round(ox);
    const baseY = Math.round(oy);
    for (let r = 0; r < rows.length; r++) {
        const line = rows[r];
        const py = baseY + r;
        if (py < 0 || py >= surf.h) continue;
        const rowOff = py * surf.w;
        for (let c = 0; c < line.length; c++) {
            const ch = line[c];
            if (ch === '.' || ch === ' ') continue;
            const col = colorMap[ch];
            if (!col) continue;
            const px = baseX + c;
            if (px >= 0 && px < surf.w) surf.data[rowOff + px] = col;
        }
    }
}

function flipSurfaceHorizontal(surf) {
    const out = createPixelSurface(surf.w, surf.h);
    const w = surf.w;
    for (let y = 0; y < surf.h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
            out.data[row + (w - 1 - x)] = surf.data[row + x];
        }
    }
    return out;
}

const bearSpriteCache = new Map();

function getBearColorSet(light, nearLantern) {
    if (light) {
        return {
            deep: hexToU32('#27160c'),
            dark: hexToU32('#452a18'),
            mid: hexToU32('#653f25'),
            warm: hexToU32('#855836'),
            rim: hexToU32('#aa784d'),
            muzzle: hexToU32('#bd9468'),
            muzzleHi: hexToU32('#dbb88e'),
            nose: hexToU32('#17100b'),
            eye: hexToU32('#110b08'),
            eyeWhite: hexToU32('#f5efe4'),
            mouth: hexToU32('#4a191b'),
            tongue: hexToU32('#944042'),
            fang: hexToU32('#f2ebdd'),
            claw: hexToU32('#1f1611'),
            glint: hexToU32('#e8dec8'),
        };
    }
    return {
        deep: hexToU32('#110f19'),
        dark: hexToU32('#221c2b'),
        mid: hexToU32('#392d3b'),
        warm: hexToU32('#56434e'),
        rim: nearLantern ? hexToU32('#c2843d') : hexToU32('#765e67'),
        muzzle: hexToU32('#8d7379'),
        muzzleHi: hexToU32('#ab9297'),
        nose: hexToU32('#08070d'),
        eye: hexToU32('#06050b'),
        eyeWhite: hexToU32('#d4e2f2'),
        mouth: hexToU32('#30141e'),
        tongue: hexToU32('#693342'),
        fang: hexToU32('#d8e0eb'),
        claw: hexToU32('#0d0b14'),
        glint: hexToU32('#b5c8de'),
    };
}

// ============================================================================
// UNIFIED JACK SROM GRIZZLY BEAR UPPER BODY + NECK + HEAD (62x25px, ZERO PINCH!)
// Authentic Jack Srom proportions: curved haunch dome -> gentle 1px inflection ->
// rounded grizzly shoulder hump -> deep 400kg barrel belly -> proud rounded ear
// -> heavy sloping bear brow -> expressive eye + white glint -> bold pale tan muzzle!
// ============================================================================
const JACK_SROM_BEAR_UPPER = [
    '............rrrrrrr............rrrrrrr........................',
    '.........rrrwwwwwwwrrr......rrrwwwwwwwrr......................',
    '.......rrwwwmmmmmmmwwwrrrrrrwwwmmmmmmmwwrr....................',
    '......rwwmmmmmmmmmmmmmmwwwwmmmmmmmmmmmmmwwrr.rrr..............',
    '.....rwmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmwwrrwkkrw............',
    '....rwmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmwwmwkkmwwrr.........',
    '...rwmmmmwwmmmmmmmmmmmmmmmmmmmmmmwwmmmmmmmmmmmmmwwwwwwr.......',
    '..dwmmmmwwwdmmmmmmmmmmmmmmmmmmmmwwwmmmmmmmmmmmmmmwwwwwwr......',
    '..dwmmmwwwwdmmmmmmmmmmmmmmmmmmmwwwwmmmmmmmmmmmmkkwwwwwwwu.....',
    '.kdwmmmwwwdmmmmmmmmmmmmmmmmmmmmmwwwmmmmmmmmmmmmgeuuuhhnnn.....',
    '.kdwmmmwwwdmmmmmmmmmmmmmmmmmmmmmwwwmmmmmmmmmmmmdeuhhhhnnn.....',
    '..dwmmmwwddmmmmmmmmmmmmmmmmmmmmmwwdmmmmmmmmmmmmdmmuuuuukk.....',
    '..dmmmmwwdmmmmmmmmmmmmmmmmmmmmmmmddmmmmmmmmmmmddmmddkkkkk.....',
    '..dmmmmmmddmmmmmmmmmmmmmmmmmmmmmmddmmmmmmmmmmddmmmhhhuuk......',
    '..dmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmdmmmmmmmmddddmdddkkk.......',
    '...dmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmddddd..............',
    '...dmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmddd.................',
    '....dmmmmmmmdmmmmmmmmmmmmmmmmmmmmmmmmmmmmdd...................',
    '....ddmmmmmmddmmmmmmmmmmmmmmmmmmmmmmmmmmdd....................',
    '.....ddmmmmdddmmmmmmmmmmmmmmmmmmmmmmmmmdd.....................',
    '......dddddddkkdddddddddddddkddddmmdddd.......................',
    '.......dkkdd..kkdkdkdddddkdk.dkkkddd..........................',
    '.........k.....k..kk...kk.....kk..............................',
];

// Blinking variant (eye peacefully closed on idle blink!)
const JACK_SROM_BEAR_UPPER_BLINK = JACK_SROM_BEAR_UPPER.map((row, idx) =>
    idx === 9 ? '.kdwmmmwwwdmmmmmmmmmmmmmmmmmmmmmwwwmmmmmmmmmmmmkkuuuhhnnn.....' : row
);

// Unified Lowered-Neck Sniff / Clover Forage Matrix (62x25px — unbroken sloping neck!)
const JACK_SROM_BEAR_SNIFF = [
    '............rrrrrrr............rrrrrrr........................',
    '.........rrrwwwwwwwrrr......rrrwwwwwwwrr......................',
    '.......rrwwwmmmmmmmwwwrrrrrrwwwmmmmmmmwwrr....................',
    '......rwwmmmmmmmmmmmmmmwwwwmmmmmmmmmmmmmwwrr..................',
    '.....rwmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmwwrr................',
    '....rwmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmwwwr...............',
    '...rwmmmmwwmmmmmmmmmmmmmmmmmmmmmmwwmmmmmmmmmwwwrr.............',
    '..dwmmmmwwwdmmmmmmmmmmmmmmmmmmmmwwwmmmmmmmmmmrrrw.............',
    '..dwmmmwwwwdmmmmmmmmmmmmmmmmmmmwwwwmmmmmmmmmrwkkrww...........',
    '.kdwmmmwwwdmmmmmmmmmmmmmmmmmmmmmwwwmmmmmmmmmwkkmmwwwr.........',
    '.kdwmmmwwwdmmmmmmmmmmmmmmmmmmmmmwwwmmmmmmmmmmmmmmwwwwr........',
    '..dwmmmwwddmmmmmmmmmmmmmmmmmmmmmwwdmmmmmmmmmmmmmmwwwww........',
    '..dmmmmwwdmmmmmmmmmmmmmmmmmmmmmmmddmmmmmmmmmmmmmkkwwwwu.......',
    '..dmmmmmmddmmmmmmmmmmmmmmmmmmmmmmddmmmmmmmmmmmmmgeuuunn.......',
    '..dmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmdmmmmmmmmmmmmdeuhhnnn......',
    '...dmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmddddmmduuuunn......',
    '...dmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmddd..dddmmkkkk......',
    '....dmmmmmmmdmmmmmmmmmmmmmmmmmmmmmmmmmmmmdd......ddmhhuk......',
    '....ddmmmmmmddmmmmmmmmmmmmmmmmmmmmmmmmmmdd........dddkk.......',
    '.....ddmmmmdddmmmmmmmmmmmmmmmmmmmmmmmmmdd.....................',
    '......dddddddkkdddddddddddddkddddmmdddd.......................',
    '.......dkkdd..kkdkdkdddddkdk.dkkkddd..........................',
    '.........k.....k..kk...kk.....kk..............................',
];

// Dew/Fur Shake variant (ruffled shaggy shoulder crest & lowered shaking head!)
const JACK_SROM_BEAR_SHAKE = [
    '............rrrrrrr...........rr.rrrr.rr......................',
    '.........rrrwwwwwwwrrr......rrwwwwwwwwwrr.....................',
    '.......rrwwwmmmmmmmwwwrrrrrrwwwmmmmmmmwwrr....................',
    '......rwwmmmmmmmmmmmmmmwwwwmmmmmmmmmmmmmwwrr..rr..............',
    '.....rwmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmwwwrwkkrw............',
    '....rwmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmwwmwkkmwwr..........',
    '...rwmmmmwwmmmmmmmmmmmmmmmmmmmmmmwwmmmmmmmmmmmmmwwwwwr........',
    '..dwmmmmwwwdmmmmmmmmmmmmmmmmmmmmwwwmmmmmmmmmmmmmmwwwwwr.......',
    '..dwmmmwwwwdmmmmmmmmmmmmmmmmmmmwwwwmmmmmmmmmmmmkkwwwwwwu......',
    '.kdwmmmwwwdmmmmmmmmmmmmmmmmmmmmmwwwmmmmmmmmmmmmkkuuuhnnn......',
    '.kdwmmmwwwdmmmmmmmmmmmmmmmmmmmmmwwwmmmmmmmmmmmmdeuhhhnnn......',
    '..dwmmmwwddmmmmmmmmmmmmmmmmmmmmmwwdmmmmmmmmmmmmdmmuuuukk......',
    '..dmmmmwwdmmmmmmmmmmmmmmmmmmmmmmmddmmmmmmmmmmmddmmddkkkk......',
    '..dmmmmmmddmmmmmmmmmmmmmmmmmmmmmmddmmmmmmmmmmddmmmhhuuk.......',
    '..dmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmdmmmmmmmmddddmdddkk........',
    '...dmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmddddd..............',
    '...dmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmddd.................',
    '....dmmmmmmmdmmmmmmmmmmmmmmmmmmmmmmmmmmmmdd...................',
    '....ddmmmmmmddmmmmmmmmmmmmmmmmmmmmmmmmmmdd....................',
    '.....ddmmmmdddmmmmmmmmmmmmmmmmmmmmmmmmmdd.....................',
    '......dddddddkkdddddddddddddkddddmmdddd.......................',
    '.......dkkdd..kkdkdkdddddkdk.dkkkddd..........................',
    '.........k.....k..kk...kk.....kk..............................',
];

// Fierce Roaring Grizzly Head (21x16px) — bold ears, brow, white eye glint, wide open roaring jaws + fangs!
const JACK_SROM_BEAR_HEAD_ROAR = [
    '.....rrr.............',
    '....rwkkrwwrrr.......',
    '...rmwkkmwwwwwr......',
    '..rwwmmmmwwwwwwu.....',
    '.rwwmmmmmkkwwuuun....',
    '.wmmmmmmmgeuuhhnn....',
    'wmmmmmmmmdeuuuukf....',
    'mmmmmmmmmdkkooooo....',
    'mmmmmmmmmkoootooo....',
    'dmmmmmmmmkoootokf....',
    'dmmmmmmmmmduhhhuk....',
    '.dmmmmmmmmmddkkk.....',
    '..ddmmmmmmdddd.......',
    '...dddddddddd........',
    '.....dddddd..........',
];

/**
 * Bakes a museum-grade Jack Srom-inspired Grizzly Bear frame (70x52px, ground line y=49).
 * Poses: idle_0, idle_1, idle_blink, walk_0..walk_7, sniff_0, sniff_1, shake_0, shake_1, rear_0..rear_4.
 */
export function getBakedBearFrame(poseName, light, flipX, nearLantern) {
    const key = `${poseName}|${light ? 1 : 0}|${flipX ? 1 : 0}|${nearLantern ? 1 : 0}`;
    const cached = lruGet(bearSpriteCache, key);
    if (cached) return cached;

    const W = 70;
    const H = 52;
    const footY = 49;
    const pal = getBearColorSet(light, nearLantern);
    const cmap = {
        k: pal.deep,
        d: pal.dark,
        m: pal.mid,
        w: pal.warm,
        r: pal.rim,
        u: pal.muzzle,
        h: pal.muzzleHi,
        n: pal.nose,
        e: pal.eye,
        g: pal.eyeWhite,
        c: pal.claw,
        o: pal.mouth,
        t: pal.tongue,
        f: pal.fang,
    };
    const surf = createPixelSurface(W, H);

    // Iconic Jack Srom curved heavy grizzly paw (planted flat OR curled gracefully backward mid-step!)
    const drawJackSromPaw = (px, py, isNear, curled = false) => {
        const x = Math.round(px);
        const y = Math.round(py);
        const mainC = isNear ? pal.mid : pal.dark;
        const hiC = isNear ? pal.warm : pal.dark;
        const darkC = isNear ? pal.dark : pal.deep;
        if (curled) {
            paintPixelDisk(surf, x - 1.5, y - 1.5, 3.8, 2.7, mainC);
            paintPixelDisk(surf, x + 1.0, y - 0.5, 2.5, 2.0, darkC);
            surf.fillRect(x - 4, y + 1, 6, 1, pal.deep);
            surf.setPx(x + 2, y, pal.claw);
            surf.setPx(x + 3, y - 1, pal.claw);
            surf.setPx(x + 1, y + 1, pal.claw);
        } else {
            paintPixelDisk(surf, x + 0.5, y - 1.7, 4.6, 2.3, mainC);
            surf.fillRect(x - 2, y - 3, 5, 1, hiC);
            surf.fillRect(x - 4, y, 10, 1, darkC);
            surf.fillRect(x - 3, y + 1, 8, 1, pal.deep);
            surf.setPx(x + 5, y, pal.claw);
            surf.setPx(x + 6, y + 1, pal.claw);
            surf.setPx(x + 4, y + 1, pal.deep);
        }
    };

    // Sculpted Jack Srom heavy 2-segment grizzly limb with curved hock/wrist & sunlit leading muscle
    const drawJackSromLeg = (hipX, hipY, kneeX, kneeY, footX, fY, isNear, isHind, lifted) => {
        const bodyC = isNear ? pal.mid : pal.dark;
        const shadeC = isNear ? pal.dark : pal.deep;
        const hiC = isNear ? pal.warm : pal.dark;

        paintPixelCapsule(surf, hipX - 1.0, hipY + 0.6, kneeX - 1.1, kneeY + 0.6, isHind ? 5.2 : 5.0, 3.8, shadeC);
        paintPixelCapsule(surf, kneeX - 1.0, kneeY + 0.6, footX - 0.9, fY - 1.2, 3.7, 3.1, shadeC);
        paintPixelCapsule(surf, hipX, hipY, kneeX, kneeY, isHind ? 5.0 : 4.8, 3.6, bodyC);
        paintPixelCapsule(surf, kneeX, kneeY, footX, fY - 1.4, 3.5, 2.9, bodyC);

        if (isNear) {
            const hxOff = isHind ? -1.5 : 1.2;
            paintPixelCapsule(surf, hipX + hxOff, hipY + 1, kneeX + hxOff * 0.7, kneeY, 1.9, 1.3, hiC);
        }

        drawJackSromPaw(footX + (isHind ? 0.8 : 1.1), fY, isNear, lifted);
    };

    if (poseName.startsWith('rear_')) {
        // EPIC 5-STAGE LEANING WIDE-SHOULDERED GRIZZLY ROAR & CLAW SLASH!
        const parsedStage = Number(poseName.split('_')[1]);
        const stage = Number.isFinite(parsedStage) ? parsedStage : 1;
        // stage 0: crouch-launch, 1: towering 70-deg roar, 2: fierce diagonal claw slash, 3: heavy landing drop, 4: alert settle
        const lift = stage === 0 ? 0.48 : (stage === 1 ? 1.0 : (stage === 2 ? 0.94 : (stage === 3 ? 0.36 : 0.12)));

        const hipX = 24;
        const hipY = footY - 11;
        // Leaning dynamically forward at ~70° (curved wild grizzly posture — NOT a straight vertical tube!)
        const shX = 32 + Math.round((1 - lift) * 9);
        const shY = footY - 16 - Math.round(lift * 16);

        // 1. Far hind leg stepped forward for wide, stable balance
        drawJackSromLeg(hipX + 5, hipY + 1, hipX + 9, footY - 6, hipX + 11, footY, false, true, false);

        // 2. Massive curved humpbacked shaggy upright torso (natural organic curve, NO straight vertical stripe!)
        paintPixelCapsule(surf, hipX - 2, hipY + 1, shX - 3, shY + 1, 11.2, 10.2, pal.dark);
        paintPixelCapsule(surf, hipX, hipY, shX - 1, shY, 10.6, 9.6, pal.mid);
        // Heavy rounded lower haunch & curved mid-back
        paintPixelDisk(surf, hipX - 2, hipY + 1, 10.4, 8.4, pal.mid);
        paintPixelDisk(surf, hipX - 5, hipY - 1, 5.4, 4.4, pal.warm);
        // Powerful arched grizzly shoulder hump curving gracefully into the neck
        paintPixelDisk(surf, shX - 4, shY - 1, 9.6, 7.2, pal.mid);
        paintPixelDisk(surf, shX - 5, shY - 4, 7.2, 3.8, pal.warm);
        // Natural selective rim only on top shoulder hump crest (NOT a vertical line down the whole back!)
        paintPixelDisk(surf, shX - 6, shY - 6, 4.2, 1.4, pal.rim);
        // Shaggy deep-shaded chest & underbelly contour
        paintPixelCapsule(surf, hipX + 5, hipY + 1, shX + 4, shY + 3, 5.0, 4.4, pal.dark);

        // 3. Far foreleg raised clear BELOW the roaring jaw (unobstructed head silhouette!)
        let farElbowX = shX + 6;
        let farElbowY = shY + 3;
        let farPawX = shX + 14;
        let farPawY = shY + 7;
        if (stage === 1) {
            farElbowX = shX + 8;
            farElbowY = shY + 2;
            farPawX = shX + 17;
            farPawY = shY + 1;
        } else if (stage === 2) {
            farElbowX = shX + 7;
            farElbowY = shY + 3;
            farPawX = shX + 15;
            farPawY = shY + 4;
        } else if (stage >= 3) {
            farElbowX = shX + 7;
            farElbowY = shY + 6;
            farPawX = shX + 11;
            farPawY = footY - 1;
        }
        paintPixelCapsule(surf, shX + 2, shY + 2, farElbowX, farElbowY, 4.3, 3.5, pal.dark);
        paintPixelCapsule(surf, farElbowX, farElbowY, farPawX, farPawY, 3.4, 2.7, pal.dark);
        drawJackSromPaw(farPawX + 1, farPawY + 1, false, stage < 3);

        // 4. Planted near hind leg (bent muscular grizzly thigh & heavy planted paw!)
        drawJackSromLeg(hipX - 4, hipY, hipX - 6, footY - 6, hipX - 2, footY, true, true, false);

        // 5. Thick sloping neck & fierce roaring grizzly head CLEAR ABOVE THE ARMS!
        paintPixelCapsule(surf, shX - 2, shY - 2, shX + 3, shY - 6, 7.0, 5.4, pal.mid);
        paintPixelCapsule(surf, shX - 3, shY - 4, shX + 2, shY - 8, 4.4, 3.2, pal.warm);
        const isRoaring = stage === 1 || stage === 2;
        if (isRoaring) {
            stampPixelMatrix(surf, JACK_SROM_BEAR_HEAD_ROAR, shX - 2, shY - 16, cmap);
        } else {
            stampPixelMatrix(surf, JACK_SROM_BEAR_UPPER.slice(3, 15).map((r) => r.slice(41)), shX - 1, shY - 13, cmap);
        }

        // 6. POWERFUL NEAR FOREARM — clearly below the jaw so the roaring face is 100% unobstructed!
        let nearElbowX = shX + 1;
        let nearElbowY = shY + 5;
        let nearPawX = shX + 10;
        let nearPawY = shY + 11;
        if (stage === 0) {
            // Lifting off the meadow grass!
            nearElbowX = shX + 2;
            nearElbowY = shY + 7;
            nearPawX = shX + 10;
            nearPawY = footY - 5;
        } else if (stage === 1) {
            // Muscular wide-open menacing guard posture (below chin, claws spread!)
            nearElbowX = shX - 1;
            nearElbowY = shY + 5;
            nearPawX = shX + 11;
            nearPawY = shY + 3;
        } else if (stage === 2) {
            // Fierce sweeping forward-down claw slash!
            nearElbowX = shX + 6;
            nearElbowY = shY + 4;
            nearPawX = shX + 19;
            nearPawY = shY + 9;
        } else if (stage === 3) {
            // Heavy controlled landing back onto grass!
            nearElbowX = shX + 4;
            nearElbowY = shY + 8;
            nearPawX = shX + 8;
            nearPawY = footY;
        } else {
            nearElbowX = shX + 3;
            nearElbowY = shY + 7;
            nearPawX = shX + 6;
            nearPawY = footY;
        }
        paintPixelCapsule(surf, shX - 2, shY + 3, nearElbowX, nearElbowY, 4.9, 3.9, pal.dark);
        paintPixelCapsule(surf, shX - 3, shY + 2, nearElbowX, nearElbowY, 4.5, 3.5, pal.mid);
        paintPixelCapsule(surf, nearElbowX, nearElbowY, nearPawX, nearPawY, 3.8, 2.9, pal.mid);
        paintPixelCapsule(surf, shX - 4, shY + 1, nearElbowX - 1, nearElbowY, 2.2, 1.5, pal.warm);
        drawJackSromPaw(nearPawX + 1, nearPawY + 1, true, stage < 3);

        if (stage === 1 || stage === 2) {
            surf.fillRect(Math.round(nearPawX + 3), Math.round(nearPawY - 1), 2, 1, pal.fang);
            surf.fillRect(Math.round(nearPawX + 4), Math.round(nearPawY + 1), 2, 1, pal.fang);
            surf.fillRect(Math.round(nearPawX + 3), Math.round(nearPawY + 3), 2, 1, pal.fang);
        }
        if (stage === 2) {
            surf.setPx(Math.round(nearPawX + 4), Math.round(nearPawY - 5), pal.glint);
            surf.setPx(Math.round(nearPawX + 6), Math.round(nearPawY - 3), pal.glint);
            surf.setPx(Math.round(nearPawX + 7), Math.round(nearPawY), pal.glint);
            surf.setPx(Math.round(nearPawX + 6), Math.round(nearPawY + 3), pal.glint);
        }
    } else {
        // Quadrupedal poses: 8-frame fluid Jack Srom walk, breathing idle + blink, clover sniff, fur shake!
        const isWalk = poseName.startsWith('walk_');
        const isSniff = poseName.startsWith('sniff_');
        const isShake = poseName.startsWith('shake_');
        const isIdle1 = poseName === 'idle_1';
        const isBlink = poseName === 'idle_blink';
        const frameIdx = isWalk ? (Number(poseName.split('_')[1]) || 0) : 0;
        const phase = (frameIdx / 8) * Math.PI * 2;
        const bodyBob = isWalk
            ? Math.round(Math.sin(phase * 2) * 0.85)
            : (isIdle1 ? -1 : (isShake && poseName === 'shake_1' ? 1 : 0));
        const shakeShiftX = isShake ? (poseName === 'shake_1' ? 1 : -1) : 0;

        // Exact Jack Srom reference quadrupedal leg spacing (clear daylight between all 4 muscular legs!)
        const nfSwing = isWalk ? Math.sin(phase) : -0.14;
        const ffSwing = isWalk ? Math.sin(phase + Math.PI) : 0.44;
        const nhSwing = isWalk ? Math.sin(phase + Math.PI * 0.85) : -0.46;
        const fhSwing = isWalk ? Math.sin(phase - Math.PI * 0.15) : 0.50;

        const nfLift = isWalk ? Math.max(0, -Math.cos(phase)) * 3.6 : 0;
        const ffLift = isWalk ? Math.max(0, -Math.cos(phase + Math.PI)) * 3.4 : 0;
        const nhLift = isWalk ? Math.max(0, -Math.cos(phase + Math.PI * 0.85)) * 3.0 : 0;
        const fhLift = isWalk ? Math.max(0, -Math.cos(phase - Math.PI * 0.15)) * 2.9 : 0;

        // Deeper heavy grizzly carriage matching Jack Srom's exact low, muscular 400kg proportions!
        const torsoX = 4 + shakeShiftX;
        const torsoY = 16 + bodyBob;
        const hipX = 16;
        const hipY = 33 + bodyBob;
        const shX = 39;
        const shY = 33 + bodyBob;

        // 1. FAR HIND LEG (shaded darker behind heavy belly)
        const fhFootX = hipX + 5 + fhSwing * 7.8;
        const fhFootY = footY - fhLift;
        const fhKneeX = (hipX + 4 + fhFootX) * 0.5 - 2.3;
        const fhKneeY = (hipY + 5 + fhFootY) * 0.5;
        drawJackSromLeg(hipX + 4, hipY + 1, fhKneeX, fhKneeY, fhFootX, fhFootY, false, true, fhLift > 1.2);

        // 2. FAR FORELEG (shaded darker behind chest)
        const ffFootX = shX + 3 + ffSwing * 7.8;
        const ffFootY = footY - ffLift;
        const ffKneeX = (shX + 2 + ffFootX) * 0.5 + 1.4;
        const ffKneeY = (shY + 5 + ffFootY) * 0.5;
        drawJackSromLeg(shX + 2, shY + 1, ffKneeX, ffKneeY, ffFootX, ffFootY, false, false, ffLift > 1.2);

        // 3. UNIFIED HAND-CRAFTED JACK SROM TORSO + NECK + HEAD (ZERO PINCH, CURVED SPINE!)
        let upperMat = JACK_SROM_BEAR_UPPER;
        if (isBlink) upperMat = JACK_SROM_BEAR_UPPER_BLINK;
        else if (isSniff) upperMat = JACK_SROM_BEAR_SNIFF;
        else if (isShake) upperMat = JACK_SROM_BEAR_SHAKE;
        const sniffDipY = (isSniff && poseName === 'sniff_1') ? 1 : 0;
        stampPixelMatrix(surf, upperMat, torsoX, torsoY + sniffDipY, cmap);

        // 4. NEAR HIND LEG (lit muscular thigh & iconic curved grizzly paw!)
        const nhFootX = hipX - 3 + nhSwing * 7.8;
        const nhFootY = footY - nhLift;
        const nhKneeX = (hipX - 3 + nhFootX) * 0.5 - 2.5;
        const nhKneeY = (hipY + 5 + nhFootY) * 0.5;
        drawJackSromLeg(hipX - 2, hipY, nhKneeX, nhKneeY, nhFootX, nhFootY, true, true, nhLift > 1.2);

        // 5. NEAR FORELEG (massive shaggy grizzly shoulder & curved forearm!)
        const nfFootX = shX - 1 + nfSwing * 7.8;
        const nfFootY = footY - nfLift;
        const nfKneeX = (shX - 1 + nfFootX) * 0.5 + 1.5;
        const nfKneeY = (shY + 5 + nfFootY) * 0.5;
        drawJackSromLeg(shX - 1, shY, nfKneeX, nfKneeY, nfFootX, nfFootY, true, false, nfLift > 1.2);
    }

    const finalSurf = flipX ? flipSurfaceHorizontal(surf) : surf;
    const img = finalSurf.toCanvas();
    lruSet(bearSpriteCache, key, img, 96);
    return img;
}

// ============================================================================
// HERO 64x56px REGAL WOODLAND STAG (HAND-CRAFTED ATHLETIC DEER + WINTER MANE
// + DARK-WALNUT 12-POINT ANTLERS + 4 SEPARATED ARTICULATED LEGS + REAL BOUND!)
// ============================================================================

const stagSpriteCache = new Map();

function getStagColorSet(light) {
    if (light) {
        return {
            deep: hexToU32('#302016'),
            dark: hexToU32('#523927'),
            mane: hexToU32('#5e402b'),
            mid: hexToU32('#845e40'),
            warm: hexToU32('#a87e59'),
            rim: hexToU32('#cca77f'),
            cream: hexToU32('#ece5d8'),
            antlerDark: hexToU32('#362214'),
            antlerMid: hexToU32('#5c3d24'),
            antlerTip: hexToU32('#8c6744'),
            hoof: hexToU32('#1a1410'),
            eye: hexToU32('#120c09'),
            eyeWhite: hexToU32('#f6f2ea'),
        };
    }
    return {
        deep: hexToU32('#0f1624'),
        dark: hexToU32('#1e2c44'),
        mane: hexToU32('#273854'),
        mid: hexToU32('#354a69'),
        warm: hexToU32('#516b8c'),
        rim: hexToU32('#7996b5'),
        cream: hexToU32('#b4c8df'),
        antlerDark: hexToU32('#1f2d42'),
        antlerMid: hexToU32('#476385'),
        antlerTip: hexToU32('#87a6c9'),
        hoof: hexToU32('#080c14'),
        eye: hexToU32('#060910'),
        eyeWhite: hexToU32('#d8e7f7'),
    };
}

// Refined aristocratic Woodland Stag Head (13x9px, facing right)
const STAG_HEAD_NORMAL = [
    '..rrr........',
    '.rwwmmw......',
    '.wmmmmmmw....',
    'wmmmmgemmmn..',
    'mmmmmmemmmnn.',
    'dmmmmmmccckk.',
    '.dmmmmcccc...',
    '..ddmmm......',
];

const STAG_HEAD_BLINK = STAG_HEAD_NORMAL.map((row, idx) =>
    idx === 3 ? 'wmmmmkkmmmn..' : (idx === 4 ? 'mmmmmmmmmmnn.' : row)
);

/**
 * Bakes a museum-grade Regal Woodland Stag frame (64x56px, ground line y=53).
 * Poses: alert_0, alert_1 (ear flick), alert_blink, walk_0..walk_7, graze_0, graze_1, leap_0..leap_3.
 */
export function getBakedStagFrame(poseName, light, flipX) {
    const key = `${poseName}|${light ? 1 : 0}|${flipX ? 1 : 0}`;
    const cached = lruGet(stagSpriteCache, key);
    if (cached) return cached;

    const W = 64;
    const H = 56;
    const footY = 53;
    const pal = getStagColorSet(light);
    const cmap = {
        k: pal.deep,
        d: pal.dark,
        m: pal.mid,
        w: pal.warm,
        r: pal.rim,
        c: pal.cream,
        n: pal.hoof,
        e: pal.eye,
        g: pal.eyeWhite,
    };
    const surf = createPixelSurface(W, H);

    // Slender 2-segment articulated deer leg (genuine hock/knee angle, razor-clean 1.1px dark cannon & cloven hoof!)
    const drawStagLeg = (hipX, hipY, kneeX, kneeY, footX, fY, isNear, isHind) => {
        const cTop = isNear ? pal.mid : pal.dark;
        const cLow = isNear ? pal.dark : pal.deep;
        paintPixelCapsule(surf, hipX, hipY, kneeX, kneeY, isHind ? (isNear ? 3.0 : 2.3) : (isNear ? 2.4 : 1.9), 1.25, cTop);
        if (isNear) {
            paintPixelCapsule(surf, hipX - 0.5, hipY, kneeX - 0.5, kneeY, 1.1, 0.7, pal.warm);
        }
        // Crisp slender cannon bone
        paintPixelCapsule(surf, kneeX, kneeY, footX, fY - 1.2, 1.1, 0.85, cLow);
        // Neat dark cloven hoof
        surf.fillRect(Math.round(footX - 1), Math.round(fY - 1), 3, 2, pal.hoof);
    };

    const drawStagCrown = (hx, hy, earTilt, blink, grazeTilt = false) => {
        // 1. Sweeping 12-point dark-walnut horn antlers (razor-sharp silhouette against snow & sky!)
        const abx = hx + (grazeTilt ? 2.5 : 0.8);
        const aby = hy - (grazeTilt ? 1.5 : 2.2);
        const tine = (x0, y0, x1, y1, r0, r1, col) => paintPixelCapsule(surf, x0, y0, x1, y1, r0, r1, col);
        if (grazeTilt) {
            // Antlers sweep proudly forward-up while grazing!
            tine(abx - 1, aby, abx - 4, aby - 7, 0.9, 0.65, pal.antlerDark);
            tine(abx - 4, aby - 7, abx - 1, aby - 12, 0.7, 0.5, pal.antlerMid);
            tine(abx - 4, aby - 7, abx - 7, aby - 11, 0.65, 0.45, pal.antlerTip);
            tine(abx + 1, aby, abx + 4, aby - 7, 0.95, 0.7, pal.antlerDark);
            tine(abx + 4, aby - 7, abx + 9, aby - 11, 0.75, 0.5, pal.antlerMid);
            tine(abx + 4, aby - 7, abx + 5, aby - 13, 0.65, 0.45, pal.antlerTip);
            tine(abx + 3, aby - 4, abx + 8, aby - 5, 0.6, 0.45, pal.antlerTip);
        } else {
            // Back antler beam (deep walnut shadow)
            tine(abx - 1.5, aby, abx - 6.0, aby - 6.5, 0.95, 0.7, pal.antlerDark);
            tine(abx - 6.0, aby - 6.5, abx - 4.5, aby - 14.0, 0.75, 0.5, pal.antlerMid);
            tine(abx - 6.0, aby - 6.5, abx - 1.8, aby - 11.8, 0.65, 0.45, pal.antlerMid);
            tine(abx - 6.0, aby - 9.8, abx - 9.2, aby - 13.0, 0.6, 0.45, pal.antlerTip);
            // Front antler beam & proud branching royal crown!
            tine(abx + 1.0, aby, abx + 4.8, aby - 6.5, 1.0, 0.75, pal.antlerDark);
            tine(abx + 4.8, aby - 6.5, abx + 8.0, aby - 14.2, 0.8, 0.55, pal.antlerMid);
            tine(abx + 4.8, aby - 6.5, abx + 2.5, aby - 13.0, 0.7, 0.45, pal.antlerTip);
            tine(abx + 6.0, aby - 10.0, abx + 10.0, aby - 12.0, 0.65, 0.45, pal.antlerTip);
            tine(abx + 3.2, aby - 4.0, abx + 7.5, aby - 5.8, 0.65, 0.45, pal.antlerTip);
        }

        // 2. Articulated pointed deer ears (perk forward, flick back, or pin sleekly on leap!)
        const earDx = -3.8 - earTilt * 2.2;
        const earDy = -3.8 + earTilt * 1.4;
        paintPixelCapsule(surf, hx - 1.5, hy - 1.0, hx + earDx, hy + earDy, 1.35, 0.7, pal.warm);
        paintPixelCapsule(surf, hx - 1.8, hy - 1.0, hx + earDx * 0.82, hy + earDy * 0.82, 0.7, 0.4, pal.deep);

        // 3. Hand-crafted slender aristocratic deer head!
        if (grazeTilt) {
            paintPixelDisk(surf, hx + 1, hy + 1, 3.0, 2.5, pal.mid);
            paintPixelCapsule(surf, hx + 1.5, hy + 1.5, hx + 5.8, hy + 5.4, 2.0, 1.05, pal.mid);
            paintPixelCapsule(surf, hx + 1.0, hy + 2.5, hx + 4.5, hy + 5.5, 1.0, 0.7, pal.cream);
            surf.fillRect(Math.round(hx + 5.5), Math.round(hy + 4.8), 2, 2, pal.hoof);
            surf.setPx(Math.round(hx + 2), Math.round(hy + 1), pal.eyeWhite);
            surf.setPx(Math.round(hx + 3), Math.round(hy + 1), pal.eye);
        } else {
            stampPixelMatrix(surf, blink ? STAG_HEAD_BLINK : STAG_HEAD_NORMAL, hx - 2, hy - 3, cmap);
        }
    };

    // Draws athletic tapered red-deer torso: deep muscular chest -> slender tucked waist -> sculpted rounded haunch!
    const drawAthleticStagTorso = (hipX, hipY, shX, shY, flagTailUp) => {
        const waistX = (hipX + shX) * 0.5 - 1;
        const waistY = (hipY + shY) * 0.5 + 0.5;
        // Selective dark underside rim
        paintPixelCapsule(surf, hipX, hipY + 0.8, waistX, waistY + 0.8, 4.7, 4.1, pal.dark);
        paintPixelCapsule(surf, waistX, waistY + 0.8, shX, shY + 0.8, 4.1, 5.5, pal.dark);
        // Main rich chestnut-fawn body (notice deep chest 5.3 vs slim waist 3.9!)
        paintPixelCapsule(surf, hipX, hipY, waistX, waistY, 4.5, 3.9, pal.mid);
        paintPixelCapsule(surf, waistX, waistY, shX, shY, 3.9, 5.3, pal.mid);
        // Sunlit warm dorsal highlight
        paintPixelCapsule(surf, hipX - 0.5, hipY - 2.0, shX - 0.5, shY - 2.4, 2.7, 3.3, pal.warm);
        // Delicate soft cream belly edge (thin & refined, NOT a blocky white rectangle!)
        paintPixelCapsule(surf, hipX + 2.5, hipY + 3.2, waistX + 1, waistY + 2.9, 1.15, 1.0, pal.cream);
        paintPixelCapsule(surf, waistX + 1, waistY + 2.9, shX - 2.5, shY + 4.0, 1.0, 1.1, pal.cream);
        // White rump patch + expressive tail
        paintPixelDisk(surf, hipX - 4.4, hipY + 0.2, 2.0, 2.5, pal.cream);
        if (flagTailUp) {
            paintPixelCapsule(surf, hipX - 4.2, hipY - 1.2, hipX - 8.2, hipY - 5.8, 1.9, 1.15, pal.cream);
            surf.setPx(Math.round(hipX - 6), Math.round(hipY - 3), pal.mid);
        } else {
            paintPixelCapsule(surf, hipX - 4.8, hipY + 0.4, hipX - 6.0, hipY + 3.8, 1.4, 0.8, pal.cream);
            surf.setPx(Math.round(hipX - 5), Math.round(hipY + 1), pal.mid);
        }
        // Subtle sunlit woodland flank dapples
        surf.setPx(Math.round(hipX + 2), Math.round(hipY - 1), pal.rim);
        surf.setPx(Math.round(hipX + 6), Math.round(hipY - 2), pal.rim);
        surf.setPx(Math.round(hipX + 10), Math.round(hipY - 1), pal.rim);
        surf.setPx(Math.round(hipX + 4), Math.round(hipY + 1), pal.rim);
    };

    // Shaggy dark-chestnut stag winter neck mane/ruff at the base of the proud arched neck!
    const drawStagNeckAndMane = (shX, shY, headX, headY) => {
        paintPixelCapsule(surf, shX + 1.0, shY + 0.2, headX - 1.0, headY + 1.2, 3.6, 2.0, pal.mid);
        paintPixelCapsule(surf, shX - 0.5, shY - 1.0, headX - 1.8, headY + 0.4, 2.0, 1.2, pal.warm);
        // Thick shaggy dark-chestnut winter stag mane cascading down the throat/brisket!
        paintPixelCapsule(surf, shX + 2.4, shY + 2.2, (shX + headX) * 0.5 + 1.6, (shY + headY) * 0.5 + 1.6, 2.6, 1.7, pal.mane);
        paintPixelCapsule(surf, shX + 3.4, shY + 1.2, headX - 0.4, headY + 2.8, 1.2, 0.85, pal.cream);
    };

    const isWalk = poseName.startsWith('walk_');
    const isLeap = poseName.startsWith('leap_');
    const isGraze = poseName.startsWith('graze_');
    const isEarFlick = poseName === 'alert_1';
    const isBlink = poseName === 'alert_blink';

    const hipX = 20;
    const shX = 38;
    let hipY = 33;
    let shY = 32;

    if (isLeap) {
        const parsedSt = Number(poseName.split('_')[1]);
        const st = Number.isFinite(parsedSt) ? parsedSt : 1;
        if (st === 0) {
            // leap_0: Startled head-snap + white flag tail up + coiled hind legs!
            hipY = 34;
            shY = 32;
            drawStagLeg(hipX + 1, hipY + 3, hipX - 2, hipY + 11, hipX + 2, footY, false, true);
            drawStagLeg(shX + 1, shY + 3, shX + 5, shY + 11, shX + 3, footY, false, false);
            drawAthleticStagTorso(hipX, hipY, shX, shY, true);
            drawStagLeg(hipX - 1, hipY + 3, hipX - 5, hipY + 11, hipX - 2, footY, true, true);
            drawStagLeg(shX - 1, shY + 3, shX + 1, shY + 11, shX - 2, footY, true, false);
            drawStagNeckAndMane(shX, shY, shX + 5, shY - 13);
            drawStagCrown(shX + 6, shY - 14, -0.35, false, false);
        } else if (st === 1) {
            // leap_1: Coiled launch — hind legs thrust off grass, front knees FOLDED gracefully beneath chest (<)!
            hipY = 32;
            shY = 28;
            // Far legs (folded front knee + driving hind!)
            drawStagLeg(hipX + 1, hipY + 2, hipX - 5, hipY + 10, hipX - 10, footY - 1, false, true);
            drawStagLeg(shX + 1, shY + 3, shX + 7, shY + 7, shX + 2, shY + 13, false, false);
            drawAthleticStagTorso(hipX, hipY, shX, shY, true);
            // Near legs (graceful tucked front knee < + powerful rear thrust!)
            drawStagLeg(hipX - 1, hipY + 2, hipX - 7, hipY + 11, hipX - 13, footY, true, true);
            drawStagLeg(shX - 1, shY + 3, shX + 8, shY + 6, shX + 3, shY + 12, true, false);
            drawStagNeckAndMane(shX, shY, shX + 7, shY - 10);
            drawStagCrown(shX + 8, shY - 11, 0.55, false, false);
        } else if (st === 2) {
            // leap_2: Sleek athletic mid-air horizontal bound (bent knees & angled hocks — ZERO stiff toothpicks!)
            hipY = 30;
            shY = 29;
            // Far legs
            drawStagLeg(hipX + 1, hipY + 2, hipX - 6, hipY + 8, hipX - 13, hipY + 14, false, true);
            drawStagLeg(shX + 1, shY + 2, shX + 9, shY + 6, shX + 6, shY + 12, false, false);
            drawAthleticStagTorso(hipX, hipY, shX, shY, true);
            // Near legs (gracefully tucked forward knee + extended hind thrust with bent hock!)
            drawStagLeg(hipX - 1, hipY + 2, hipX - 8, hipY + 9, hipX - 15, hipY + 15, true, true);
            drawStagLeg(shX - 1, shY + 2, shX + 10, shY + 5, shX + 14, shY + 9, true, false);
            drawStagNeckAndMane(shX, shY, shX + 8, shY - 9);
            drawStagCrown(shX + 9, shY - 10, 0.70, false, false);
        } else {
            // leap_3: Cushioned graceful front-hoof touchdown!
            hipY = 31;
            shY = 33;
            drawStagLeg(hipX + 1, hipY + 2, hipX - 3, hipY + 10, hipX - 6, footY - 3, false, true);
            drawStagLeg(shX + 1, shY + 2, shX + 6, shY + 10, shX + 8, footY, false, false);
            drawAthleticStagTorso(hipX, hipY, shX, shY, true);
            drawStagLeg(hipX - 1, hipY + 2, hipX - 5, hipY + 10, hipX - 9, footY - 2, true, true);
            drawStagLeg(shX - 1, shY + 2, shX + 4, shY + 10, shX + 5, footY, true, false);
            drawStagNeckAndMane(shX, shY, shX + 6, shY - 11);
            drawStagCrown(shX + 7, shY - 12, 0.25, false, false);
        }
    } else {
        const fIdx = isWalk ? (Number(poseName.split('_')[1]) || 0) : 0;
        const phAng = (fIdx / 8) * Math.PI * 2;
        const bob = isWalk ? Math.round(Math.sin(phAng * 2) * 0.7) : 0;
        hipY += bob;
        shY += bob;

        // Classic staggered noble deer stance when standing/grazing (ALL 4 SLENDER LEGS CLEANLY SEPARATED!)
        const nf = isWalk ? Math.sin(phAng) * 7.2 : 3.8;
        const ff = isWalk ? Math.sin(phAng + Math.PI) * 7.2 : -4.2;
        const nh = isWalk ? Math.sin(phAng + Math.PI * 0.85) * 6.8 : -4.0;
        const fh = isWalk ? Math.sin(phAng - Math.PI * 0.15) * 6.8 : 3.4;

        const nfL = isWalk ? Math.max(0, -Math.cos(phAng)) * 4.2 : 0;
        const ffL = isWalk ? Math.max(0, -Math.cos(phAng + Math.PI)) * 3.8 : 0;
        const nhL = isWalk ? Math.max(0, -Math.cos(phAng + Math.PI * 0.85)) * 3.4 : 0;
        const fhL = isWalk ? Math.max(0, -Math.cos(phAng - Math.PI * 0.15)) * 3.2 : 0;

        // Genuine front-knee fold when leg lifts during walk!
        const nfKneeX = shX - 1 + nf * 0.55 + (nfL > 1 ? 2.4 : 0.8);
        const ffKneeX = shX + 1 + ff * 0.55 + (ffL > 1 ? 2.4 : 0.8);
        const nhKneeX = hipX - 1 + nh * 0.35 - 2.4;
        const fhKneeX = hipX + 1 + fh * 0.35 - 1.8;

        // 1. Far legs (cleanly separated behind torso!)
        drawStagLeg(hipX + 1, hipY + 3, fhKneeX, hipY + 11.5 - fhL * 0.4, hipX + 1 + fh, footY - fhL, false, true);
        drawStagLeg(shX + 1, shY + 3, ffKneeX, shY + 11.0 - ffL * 0.5, shX + 1 + ff, footY - ffL, false, false);

        // 2. Athletic red-deer torso + subtle belly + white rump
        drawAthleticStagTorso(hipX, hipY, shX, shY, false);

        // 3. Near legs (slender, articulated, clearly separated from far legs!)
        drawStagLeg(hipX - 1, hipY + 3, nhKneeX, hipY + 11.5 - nhL * 0.4, hipX - 1 + nh, footY - nhL, true, true);
        drawStagLeg(shX - 1, shY + 3, nfKneeX, shY + 11.0 - nfL * 0.5, shX - 1 + nf, footY - nfL, true, false);

        // 4. Proud winter-maned neck + aristocratic head + dark walnut antlers!
        if (isGraze) {
            const nibbleY = poseName === 'graze_1' ? 1 : 0;
            paintPixelCapsule(surf, shX + 1, shY + 0.5, shX + 11, shY + 11.5 + nibbleY, 3.4, 2.0, pal.mid);
            paintPixelCapsule(surf, shX + 1, shY - 0.5, shX + 10, shY + 9.5 + nibbleY, 1.8, 1.2, pal.warm);
            paintPixelCapsule(surf, shX + 2, shY + 2.2, shX + 7, shY + 7.5 + nibbleY, 2.2, 1.4, pal.mane);
            drawStagCrown(shX + 11, shY + 13 + nibbleY, 0.20, false, true);
        } else {
            const nodX = isWalk ? Math.round(Math.sin(phAng * 2) * 0.9) : 0;
            const headLift = isWalk ? 11.5 : 13.0;
            const headX = shX + 5.5 + nodX;
            const headY = shY - headLift;
            drawStagNeckAndMane(shX, shY, headX, headY);
            drawStagCrown(headX + 0.5, headY - 0.5, isEarFlick ? 0.55 : -0.1, isBlink, false);
        }
    }

    // Subtle sunlit dorsal rim on body/neck
    for (let y = 1; y < H - 1; y++) {
        const row = y * W;
        for (let x = 1; x < W - 1; x++) {
            const c = surf.data[row + x];
            if ((c === pal.mid || c === pal.warm) && surf.data[(y - 1) * W + x] === 0) {
                surf.data[row + x] = pal.rim;
            }
        }
    }

    const finalSurf = flipX ? flipSurfaceHorizontal(surf) : surf;
    const img = finalSurf.toCanvas();
    lruSet(stagSpriteCache, key, img, 80);
    return img;
}

const meadowBear = {
    initialized: false,
    x: 0,
    dir: 1,
    mode: 'walk',
    timer: 200,
    walkCycle: 0,
    lastTime: 0,
    targetX: 0,
    eatTimer: 0,
};

const meadowStag = {
    initialized: false,
    x: 0,
    dir: -1,
    mode: 'alert',
    timer: 180,
    stepPhase: 0,
    lastTime: 0,
    leapStartX: 0,
    leapDir: 1,
};

export function resetMeadowWildlife() {
    meadowBear.initialized = false;
    meadowBear.lastTime = 0;
    meadowBear.eatTimer = 0;
    meadowStag.initialized = false;
    meadowStag.lastTime = 0;
}

export function drawMeadowWildlifeActors(time, getReactionFn, registerHitboxFn) {
    const pal = getMeadowPalette(isLightMode);
    const wxMode = getMeadowWeatherMode();
    const isSnowy = wxMode === 'snow';
    const isRainy = wxMode === 'rain';

    const bearReact = getReactionFn ? getReactionFn('meadow_bear', time) : null;
    const bearIsRoaring = Boolean(bearReact && bearReact.progress > 0.14 && bearReact.progress < 0.72);

    // -------------------------------------------------------------------------
    // 1. HERO REGAL WOODLAND STAG (64x56px — CENTER-RIGHT CLEARING 0.50..0.68)
    // -------------------------------------------------------------------------
    const stagMinX = Math.round(pw * 0.50);
    const stagMaxX = Math.round(pw * 0.68);
    if (!meadowStag.initialized || meadowStag.x < stagMinX - 20 || meadowStag.x > stagMaxX + 20) {
        meadowStag.initialized = true;
        meadowStag.x = Math.round(pw * 0.59);
        meadowStag.dir = -1;
        meadowStag.mode = 'alert';
        meadowStag.timer = 170;
        meadowStag.lastTime = time;
    }
    const stagDt = Math.max(0, Math.min(4, (time - (meadowStag.lastTime || time)) / 16.67));
    meadowStag.lastTime = time;

    const stagReact = getReactionFn ? getReactionFn('meadow_stag', time) : null;
    let stagPose = 'alert_0';
    let stagLiftY = 0;

    if (stagReact) {
        const p = stagReact.progress;
        if (p < 0.05) {
            meadowStag.leapStartX = meadowStag.x;
            meadowStag.leapDir = meadowStag.x > pw * 0.60 ? -1 : 1;
            meadowStag.dir = meadowStag.leapDir;
        }
        if (p < 0.14) {
            // Startled snap + white flag tail raised!
            stagPose = 'leap_0';
        } else if (p < 0.34) {
            // Explosive coiled launch!
            const lp = (p - 0.14) / 0.20;
            stagLiftY = Math.round(lp * 4);
            meadowStag.x = Math.max(stagMinX, Math.min(stagMaxX, meadowStag.x + meadowStag.leapDir * 0.78 * stagDt));
            stagPose = 'leap_1';
        } else if (p < 0.68) {
            // Sleek horizontal mid-air athletic bound!
            const lp = (p - 0.34) / 0.34;
            stagLiftY = Math.round(4 + Math.sin(lp * Math.PI) * 5.0);
            meadowStag.x = Math.max(stagMinX, Math.min(stagMaxX, meadowStag.x + meadowStag.leapDir * 1.05 * stagDt));
            stagPose = 'leap_2';
        } else if (p < 0.84) {
            // Cushioned front-hoof touchdown!
            const lp = (p - 0.68) / 0.16;
            stagLiftY = Math.round((1 - lp) * 4);
            meadowStag.x = Math.max(stagMinX, Math.min(stagMaxX, meadowStag.x + meadowStag.leapDir * 0.45 * stagDt));
            stagPose = 'leap_3';
        } else {
            stagPose = 'alert_0';
        }
    } else if (bearIsRoaring) {
        // Cross-creature ecosystem awareness: stag hears the grizzly roar & snaps alert facing the bear!
        meadowStag.mode = 'alert';
        meadowStag.dir = -1;
        meadowStag.timer = 95;
        stagPose = (Math.floor(time / 240) & 1) === 0 ? 'alert_0' : 'alert_1';
    } else {
        meadowStag.timer -= stagDt;
        if (meadowStag.timer <= 0) {
            const roll = meadowRandInt(Math.floor(time * 0.011), 77, 10);
            if (roll < 5) {
                meadowStag.mode = 'walk';
                meadowStag.timer = 105 + roll * 16;
                if (meadowStag.x < pw * 0.54) meadowStag.dir = 1;
                else if (meadowStag.x > pw * 0.65) meadowStag.dir = -1;
                else meadowStag.dir = (roll & 1) === 0 ? 1 : -1;
            } else if (roll < 8) {
                meadowStag.mode = 'graze';
                meadowStag.timer = 135 + roll * 12;
            } else {
                meadowStag.mode = 'alert';
                meadowStag.timer = 110;
            }
        }
        if (meadowStag.mode === 'walk') {
            // Calm, noble woodland stride (unhurried yet crisp & lifelike)
            const stepMove = 0.34 * stagDt;
            meadowStag.x = Math.max(stagMinX, Math.min(stagMaxX, meadowStag.x + meadowStag.dir * stepMove));
            meadowStag.stepPhase += stepMove * 0.50;
            stagPose = `walk_${Math.floor(meadowStag.stepPhase) & 7}`;
        } else if (meadowStag.mode === 'graze') {
            stagPose = (Math.floor(time / 340) % 3 === 0) ? 'graze_1' : 'graze_0';
        } else {
            const blinkTick = Math.floor(time / 160) % 22;
            const earTick = Math.floor(time / 220) % 12;
            stagPose = blinkTick === 0 ? 'alert_blink' : (earTick === 3 ? 'alert_1' : 'alert_0');
        }
    }

    const stagX = Math.round(meadowStag.x);
    const stagY = getGroundY(stagX, 'meadow', pw, ph) - 2;
    const stagShadowW = Math.max(18, 28 - stagLiftY * 2);
    pRect(stagX - Math.floor(stagShadowW * 0.5), stagY, stagShadowW, 2, 'rgba(6, 10, 8, 0.38)');
    const stagImg = getBakedStagFrame(stagPose, isLightMode, meadowStag.dir < 0);
    ctx.drawImage(stagImg, stagX - 32, stagY - 52 - stagLiftY);

    // Grass/earth hoof-kick specks on launch & touchdown during click leap!
    if (stagReact && ((stagReact.progress > 0.16 && stagReact.progress < 0.42) || (stagReact.progress > 0.68 && stagReact.progress < 0.86))) {
        const kickT = ((stagReact.progress * 7) % 1);
        const kx = stagX - meadowStag.dir * (10 + Math.round(kickT * 9));
        const ky = stagY - Math.round(Math.sin(kickT * Math.PI) * 4);
        pRect(kx, ky, 2, 1, pal.grass[3]);
        pRect(kx - meadowStag.dir * 3, ky + 1, 1, 1, pal.earth[3]);
    } else if (isSnowy && (Math.floor(time * 0.0014) & 1) === 0) {
        const bp = ((time * 0.0014) % 1);
        const brX = stagX + meadowStag.dir * (stagPose.startsWith('graze') ? 21 : 15) + Math.round(meadowStag.dir * bp * 5);
        const brY = stagY - (stagPose.startsWith('graze') ? 8 : 31) - Math.round(bp * 4);
        pRect(brX, brY, 2, 2, `rgba(226, 238, 248, ${((1 - bp) * 0.46).toFixed(2)})`);
    }

    if (registerHitboxFn) {
        registerHitboxFn('meadow_stag', stagX - 18, stagY - 46, stagX + 18, stagY + 3, 2);
    }

    // -------------------------------------------------------------------------
    // 2. HERO JACK SROM-INSPIRED GRIZZLY BEAR (70x52px — LEFT-CENTER 0.15..0.43)
    // -------------------------------------------------------------------------
    const bearMinX = Math.max(Math.round(pw * 0.15), 74);
    const bearMaxX = Math.min(Math.round(pw * 0.43), Math.max(bearMinX + 48, stagX - 48));
    const homeBearX = Math.max(Math.round(pw * 0.27), 146);
    if (!meadowBear.initialized || meadowBear.x < 28 || meadowBear.x > pw - 28) {
        meadowBear.initialized = true;
        meadowBear.x = homeBearX;
        meadowBear.dir = 1;
        meadowBear.mode = 'walk';
        meadowBear.targetX = Math.min(bearMaxX, homeBearX + 30);
        meadowBear.timer = 220;
        meadowBear.lastTime = time;
    }

    const dt = Math.max(0, Math.min(4, (time - (meadowBear.lastTime || time)) / 16.67));
    meadowBear.lastTime = time;

    if (!bearReact) {
        let nectarTarget = null;
        let bestDist = 145;
        for (let i = 0; i < stimuli.length; i++) {
            const st = stimuli[i];
            if (st.type === 'honey_nectar' && st.landed) {
                const dist = Math.abs(st.x - meadowBear.x);
                if (dist < bestDist) {
                    bestDist = dist;
                    nectarTarget = st;
                }
            }
        }

        if (nectarTarget && bestDist > 22) {
            // Ambles eagerly toward dropped honey nectar without looking rushed!
            meadowBear.mode = 'walk';
            meadowBear.dir = nectarTarget.x >= meadowBear.x ? 1 : -1;
            const moveStep = 0.48 * dt;
            meadowBear.x = Math.max(bearMinX, Math.min(bearMaxX, meadowBear.x + meadowBear.dir * moveStep));
            meadowBear.walkCycle += moveStep * 0.48;
            meadowBear.timer = 70;
        } else if (nectarTarget && bestDist <= 22) {
            // Lowers snout to happily sniff & lick honey nectar!
            meadowBear.mode = 'sniff';
            meadowBear.dir = nectarTarget.x >= meadowBear.x ? 1 : -1;
            meadowBear.timer = 95;
        } else {
            meadowBear.timer -= dt;
            if (meadowBear.timer <= 0) {
                const roll = meadowRandInt(Math.floor(time * 0.013), 43, 12);
                if (roll < 6) {
                    meadowBear.mode = 'walk';
                    const spanMax = isRainy ? Math.round(pw * 0.34) : bearMaxX;
                    meadowBear.targetX = bearMinX + (meadowRandInt(Math.floor(time * 0.017), 91, 100) / 100) * Math.max(24, spanMax - bearMinX);
                    meadowBear.dir = meadowBear.targetX >= meadowBear.x ? 1 : -1;
                    meadowBear.timer = 165;
                } else if (roll < 9) {
                    meadowBear.mode = 'sniff';
                    meadowBear.timer = 115 + roll * 10;
                } else if (roll === 9) {
                    meadowBear.mode = 'shake';
                    meadowBear.timer = 52;
                } else {
                    meadowBear.mode = 'idle';
                    meadowBear.timer = 115 + roll * 10;
                }
            }

            if (meadowBear.mode === 'walk') {
                const dx = meadowBear.targetX - meadowBear.x;
                if (Math.abs(dx) < 3) {
                    meadowBear.mode = 'sniff';
                    meadowBear.timer = 110;
                } else {
                    meadowBear.dir = dx >= 0 ? 1 : -1;
                    // Relaxed, weighty natural grizzly amble (unhurried yet lively!)
                    const moveStep = 0.34 * dt;
                    meadowBear.x = Math.max(bearMinX, Math.min(bearMaxX, meadowBear.x + meadowBear.dir * moveStep));
                    meadowBear.walkCycle += moveStep * 0.46;
                }
            }
        }
    }

    const bx = Math.round(meadowBear.x);
    const groundY = getGroundY(bx, 'meadow', pw, ph);

    let bearPose = 'idle_0';
    if (bearReact) {
        const p = bearReact.progress;
        if (p < 0.14) bearPose = 'rear_0';
        else if (p < 0.42) bearPose = 'rear_1';
        else if (p < 0.68) bearPose = 'rear_2';
        else if (p < 0.86) bearPose = 'rear_3';
        else bearPose = 'rear_4';
    } else if (meadowBear.mode === 'walk') {
        bearPose = `walk_${Math.floor(meadowBear.walkCycle) & 7}`;
    } else if (meadowBear.mode === 'sniff') {
        bearPose = (Math.floor(time / 280) % 3 === 0) ? 'sniff_1' : 'sniff_0';
    } else if (meadowBear.mode === 'shake') {
        bearPose = (Math.floor(time / 95) & 1) === 0 ? 'shake_0' : 'shake_1';
    } else {
        const blinkTick = Math.floor(time / 180) % 20;
        const breathTick = Math.floor(time / 650) & 1;
        bearPose = blinkTick === 0 ? 'idle_blink' : (breathTick === 0 ? 'idle_0' : 'idle_1');
    }

    // Grounded elliptical shadow directly beneath paws
    const shadowW = bearPose.startsWith('rear_') ? 34 : 50;
    pRect(bx - Math.floor(shadowW * 0.5), groundY, shadowW, 2, 'rgba(5, 9, 7, 0.52)');
    pRect(bx - Math.floor(shadowW * 0.38), groundY + 1, Math.floor(shadowW * 0.76), 2, 'rgba(5, 9, 7, 0.30)');

    const nearLantern = Math.abs(bx - Math.round(pw * 0.26)) < 58 || Math.abs(bx - Math.round(pw * 0.78)) < 64;
    const bearImg = getBakedBearFrame(bearPose, isLightMode, meadowBear.dir < 0, nearLantern);
    ctx.drawImage(bearImg, bx - 35, groundY - 49);

    // Expressive roar breath plume + heavy paw-slam grass/earth kick + fur-shake dew droplets!
    if (bearReact) {
        const p = bearReact.progress;
        if (p > 0.18 && p < 0.64) {
            const rt = (p - 0.18) / 0.46;
            const rx = bx + meadowBear.dir * (14 + Math.round(rt * 12));
            const ry = groundY - 36 - Math.round(rt * 7);
            const ra = ((1 - rt) * 0.58).toFixed(2);
            pRect(rx, ry, 3, 2, `rgba(${pal.mistRgb}, ${ra})`);
            pRect(rx + meadowBear.dir * 3, ry - 2, 2, 2, `rgba(${pal.mistRgb}, ${ra})`);
        } else if (p >= 0.74 && p < 0.94) {
            const dtK = (p - 0.74) / 0.20;
            const dx = bx + meadowBear.dir * (12 + Math.round(dtK * 9));
            const dy = groundY - 1 - Math.round(Math.sin(dtK * Math.PI) * 4);
            pRect(dx, dy, 2, 2, pal.earth[4]);
            pRect(dx + meadowBear.dir * 4, dy + 1, 2, 1, pal.grass[3]);
        }
    } else if (meadowBear.mode === 'shake') {
        // Sunlit dew / pollen specks flying off ruffled grizzly fur!
        for (let s = 0; s < 3; s++) {
            const st = ((time * 0.008 + s * 0.33) % 1);
            const sx = bx + Math.round((s - 1) * 14 + Math.cos(s * 2.1 + st * 4) * 6);
            const sy = groundY - 28 - Math.round(Math.sin(st * Math.PI) * 6);
            pRect(sx, sy, 1, 1, isSnowy ? pal.snow[3] : `rgba(${pal.mistRgb}, 0.72)`);
        }
    } else if (isSnowy && (Math.floor(time * 0.0012 + 0.5) & 1) === 0) {
        const bp = ((time * 0.0012 + 0.5) % 1);
        const brX = bx + meadowBear.dir * 28 + Math.round(meadowBear.dir * bp * 6);
        const brY = groundY - (bearPose.startsWith('sniff') ? 13 : 22) - Math.round(bp * 4);
        pRect(brX, brY, 3, 2, `rgba(226, 238, 248, ${((1 - bp) * 0.45).toFixed(2)})`);
    }

    if (registerHitboxFn) {
        registerHitboxFn('meadow_bear', bx - 30, groundY - 44, bx + 30, groundY + 4, 3);
    }
}

// ============================================================================
// BÖLÜM BAŞI: CANLI AYNA DERE YANSIMASI + YAĞMUR DAMLA HALKALARI + KIYI SAZLARI
// ============================================================================

let meadowReflectBuf = null;
let meadowReflectCtx = null;
let meadowShoreTufts = null;

function ensureShoreTufts(width, height) {
    if (meadowShoreTufts && meadowShoreTufts.w === width && meadowShoreTufts.h === height) {
        return meadowShoreTufts.items;
    }
    const items = [];
    const anchorFracs = [0.05, 0.11, 0.20, 0.31, 0.44, 0.55, 0.67, 0.77, 0.87, 0.94];
    anchorFracs.forEach((f, idx) => {
        const cx = Math.round(width * f + (meadowRandInt(idx, 19, 7) - 3));
        items.push({
            x: cx,
            blades: 7 + (idx % 4) * 2,
            h: 5 + (idx % 3) * 2,
            phase: idx * 1.37,
        });
    });
    meadowShoreTufts = { w: width, h: height, items };
    return items;
}

export function drawMeadowWaterReflectionPass(time) {
    const pal = getMeadowPalette(isLightMode);
    const mode = getMeadowWeatherMode();
    const isRainy = mode === 'rain';
    const isSnowy = mode === 'snow';
    const waterlineY = getMeadowWaterlineY(ph);
    const waterH = ph - waterlineY;
    if (waterH <= 2) return;

    const rScaleX = canvas.width / Math.max(1, pw);
    const rScaleY = canvas.height / Math.max(1, ph);
    const reflectSourceBottomY = Math.min(waterlineY - 2, Math.round(ph * 0.752));
    const compress = 1.65;
    const srcLogH = Math.min(reflectSourceBottomY, Math.ceil(waterH * compress) + 2);
    const srcStartY = Math.max(0, reflectSourceBottomY - srcLogH);

    const bufW = Math.max(1, Math.round(pw * rScaleX));
    const bufH = Math.max(1, Math.round(srcLogH * rScaleY));
    try {
        if (!meadowReflectBuf) meadowReflectBuf = document.createElement('canvas');
        if (meadowReflectBuf.width !== bufW || meadowReflectBuf.height !== bufH) {
            meadowReflectBuf.width = bufW;
            meadowReflectBuf.height = bufH;
            meadowReflectCtx = meadowReflectBuf.getContext('2d');
        }
        if (meadowReflectCtx) {
            meadowReflectCtx.imageSmoothingEnabled = false;
            meadowReflectCtx.drawImage(canvas, 0, Math.round(srcStartY * rScaleY), bufW, bufH, 0, 0, bufW, bufH);

            ctx.imageSmoothingEnabled = false;
            const ripBoost = isRainy ? 1.7 : 1.0;
            // Base deep stream bed beneath smoothly fading live mirror reflection (ZERO horizontal seam!)
            pRect(0, waterlineY, pw, waterH, pal.waterDeep);
            for (let row = 0; row < waterH; row++) {
                const depth = row / Math.max(1, waterH);
                const srcRowFromBottom = Math.min(srcLogH - 1, Math.floor(row * compress));
                const bufY = Math.max(0, srcLogH - 1 - srcRowFromBottom);
                const ripple = Math.round(
                    (Math.sin(time * 0.0022 * ripBoost + row * 0.42) * (0.45 + depth * 1.45)
                    + Math.cos(time * 0.0037 * ripBoost - row * 0.26) * (0.25 + depth * 0.65)) * ripBoost
                );
                // Silky continuous vertical reflection fade (eliminates the abrupt dark bottom stripe!)
                const rowAlpha = (isLightMode ? 0.64 : 0.60) * (1 - depth * 0.56);
                ctx.globalAlpha = Math.max(0.14, Math.min(0.70, rowAlpha));
                ctx.drawImage(
                    meadowReflectBuf,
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
        } else {
            pRect(0, waterlineY, pw, waterH, pal.waterDeep);
        }
    } catch {
        ctx.globalAlpha = 1;
        pRect(0, waterlineY, pw, waterH, pal.waterDeep);
    }

    // Subtle unified atmospheric stream glaze & gentle shoreline contact shadow (ZERO hard step bands!)
    const glaze = isSnowy
        ? (isLightMode ? 'rgba(32, 54, 72, 0.20)' : 'rgba(12, 24, 42, 0.28)')
        : (isRainy ? 'rgba(8, 15, 22, 0.32)' : (isLightMode ? 'rgba(14, 28, 22, 0.18)' : 'rgba(6, 12, 20, 0.24)'));
    pRect(0, waterlineY, pw, waterH, glaze);
    pRect(0, waterlineY, pw, 2, 'rgba(5, 9, 8, 0.55)');

    // Shimmering warm lantern & shrine reflections dancing smoothly across the stream
    [Math.round(pw * 0.222), Math.round(pw * 0.258) + 8, Math.round(pw * 0.840) - 42, Math.round(pw * 0.840)].forEach((lx, idx) => {
        const isSoft = idx === 0 || idx === 3;
        if (isSoft && isLightMode) return;
        for (let r = 0; r < Math.min(waterH - 4, isSoft ? 20 : 28); r += 2) {
            const drift = Math.round(Math.sin(time * 0.0032 + r * 0.6 + idx * 2) * (1.2 + r * 0.14));
            const w = Math.max(2, (isSoft ? 6 : 8) - Math.floor(r * 0.22));
            const a = ((1 - r / 30) * (isLightMode ? 0.26 : (isSoft ? 0.30 : 0.44))).toFixed(2);
            pRect(lx - Math.floor(w * 0.5) + drift, waterlineY + 3 + r, w, 1, `rgba(251, 191, 36, ${a})`);
        }
    });

    for (let s = 0; s < 16; s++) {
        const sy = waterlineY + 4 + Math.floor(((s * 17) % Math.max(8, waterH - 6)));
        const sx = Math.round(((s * 67 + time * 0.005 * (1 + (s % 3) * 0.4)) % (pw + 40)) - 20);
        const sw = 8 + (s % 4) * 6;
        pRect(sx, sy, sw, 1, pal.waterSheen);
    }

    const rippleCount = isRainy ? 10 : 2;
    for (let r = 0; r < rippleCount; r++) {
        const speed = isRainy ? 0.045 : 0.009;
        const cyc = ((time * speed + r * 37) % 100) / 100;
        const rx = Math.round(pw * (((r * 0.19 + 0.11) % 0.84) + 0.08));
        const ry = waterlineY + Math.round(waterH * (0.18 + ((r * 29) % 68) / 100));
        const rad = Math.round(1 + cyc * (isRainy ? 9 : 14));
        const alpha = ((1 - cyc) * (isRainy ? 0.42 : 0.26)).toFixed(2);
        const rCol = isRainy ? `rgba(186, 212, 232, ${alpha})` : `rgba(${pal.mistRgb}, ${alpha})`;
        pRect(rx - rad, ry, 2, 1, rCol);
        pRect(rx + rad - 1, ry, 2, 1, rCol);
        pRect(rx - Math.round(rad * 0.55), ry - 1, Math.round(rad * 1.1), 1, `rgba(${pal.mistRgb}, ${(Number(alpha) * 0.55).toFixed(2)})`);
        if (isRainy && cyc < 0.16) pRect(rx, ry - 2, 1, 2, 'rgba(218, 236, 248, 0.72)');
    }

    const tufts = ensureShoreTufts(pw, ph);
    for (let tIdx = 0; tIdx < tufts.length; tIdx++) {
        const tf = tufts[tIdx];
        const wind = getMeadowWind(tf.x, time);
        pRect(tf.x - Math.floor(tf.blades * 0.9), waterlineY + 1, Math.ceil(tf.blades * 1.8), 2, 'rgba(6, 12, 9, 0.48)');
        for (let b = 0; b < tf.blades; b++) {
            const bx = tf.x + (b - Math.floor(tf.blades * 0.5)) * 2;
            const bh = tf.h + ((b * 3 + tIdx) % 3);
            for (let y = 0; y < bh; y++) {
                const prog = y / Math.max(1, bh);
                const sway = Math.round((wind * 1.4 + (b - tf.blades * 0.5) * 0.22) * prog);
                const col = (isSnowy && y === bh - 1)
                    ? pal.snow[3]
                    : (y === bh - 1 ? pal.grass[4] : (y > bh * 0.45 ? pal.grass[3] : pal.grass[1]));
                pRect(bx + sway, waterlineY - y, 1, 1, col);
            }
        }
    }
}

// ============================================================================
// BÖLÜM SONU: MEADOW DIORAMA MOTORU
// ============================================================================
