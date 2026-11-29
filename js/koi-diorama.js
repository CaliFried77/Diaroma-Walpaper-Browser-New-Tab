import { ctx, pRect, pw, ph, setSceneFill } from './07-habitat-state.js';
import { isLightMode } from './01-core-ui.js';
import { getGroundY } from './habitat-geometry.js';
import { getLiveWeatherState } from './03-weather.js';
import { hash2i } from './pixel-shaders.js';
import { isGpuCompositorActive, pushGpuWaterRipple } from './pixel-gpu-engine.js';

/* KOI DIORAMA — Museum-Grade Kyoto Zen Garden & Koi Pond Engine
   High-speed Uint32Array ImageData + LRU cached bathymetry, Kyoto stone embankment,
   3-tier stone pagoda, vermilion Torii gate, arched Taiko bridge, crimson Momiji maple,
   Yukimi-dōrō lantern, weather-native rain ripples / winter snow, animated Shishi-odoshi
   bamboo clapper, hand-crafted Zen Pond Terrapin, and mythic Kyoto Mizuchi water-serpent. */

// ============================================================================
// BÖLÜM BAŞI: HIZLI UINT32ARRAY PIXEL MOTORU & LRU ÖNBELLEK
// ============================================================================

const KOI_NOISE_SIZE = 256;
const KOI_NOISE_LUT = new Float32Array(KOI_NOISE_SIZE * KOI_NOISE_SIZE);
for (let y = 0; y < KOI_NOISE_SIZE; y++) {
    for (let x = 0; x < KOI_NOISE_SIZE; x++) {
        KOI_NOISE_LUT[y * KOI_NOISE_SIZE + x] = hash2i(x * 7 + 31, y * 13 + 73);
    }
}

function koiFastNoise(x, y) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const x0 = xi & 255;
    const y0 = yi & 255;
    const x1 = (x0 + 1) & 255;
    const y1 = (y0 + 1) & 255;
    const r0 = y0 << 8;
    const r1 = y1 << 8;
    const n00 = KOI_NOISE_LUT[r0 | x0];
    const n10 = KOI_NOISE_LUT[r0 | x1];
    const n01 = KOI_NOISE_LUT[r1 | x0];
    const n11 = KOI_NOISE_LUT[r1 | x1];
    return (n00 + (n10 - n00) * u) + ((n01 + (n11 - n01) * u) - (n00 + (n10 - n00) * u)) * v;
}

function koiFastFbm(x, y) {
    return (
        koiFastNoise(x, y) * 0.5714 +
        koiFastNoise(x * 2.03 + 19.4, y * 2.03 + 31.7) * 0.2857 +
        koiFastNoise(x * 4.09 + 53.1, y * 4.09 + 11.3) * 0.1429
    );
}

const KOI_BAYER4 = new Float32Array([
    0 / 16, 8 / 16, 2 / 16, 10 / 16,
    12 / 16, 4 / 16, 14 / 16, 6 / 16,
    3 / 16, 11 / 16, 1 / 16, 9 / 16,
    15 / 16, 7 / 16, 13 / 16, 5 / 16,
]);

function koiBayer(x, y) {
    return KOI_BAYER4[((y & 3) << 2) | (x & 3)];
}

function koiHexToU32(hex) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return (255 << 24) | (b << 16) | (g << 8) | r;
}

function koiRgbaToU32(r, g, b, a) {
    const aa = Math.max(0, Math.min(255, Math.round(a * 255)));
    return (aa << 24) | (b << 16) | (g << 8) | r;
}

function koiBlendU32(dst, sr, sg, sb, sa) {
    const da = (dst >>> 24) & 255;
    if (da === 0) return koiRgbaToU32(sr, sg, sb, sa);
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

function createKoiSurface(w, h) {
    const data = new Uint32Array(w * h);
    const setPx = (x, y, u32) => {
        const ix = Math.round(x);
        const iy = Math.round(y);
        if (ix >= 0 && ix < w && iy >= 0 && iy < h) data[iy * w + ix] = u32;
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
        const x0 = Math.max(0, Math.round(x));
        const y0 = Math.max(0, Math.round(y));
        const x1 = Math.min(w, Math.round(x) + Math.round(rw));
        const y1 = Math.min(h, Math.round(y) + Math.round(rh));
        for (let py = y0; py < y1; py++) {
            const row = py * w;
            for (let px = x0; px < x1; px++) {
                data[row + px] = koiBlendU32(data[row + px], sr, sg, sb, sa);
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

function koiLruGet(map, key) {
    if (!map.has(key)) return undefined;
    const val = map.get(key);
    map.delete(key);
    map.set(key, val);
    return val;
}

function koiLruSet(map, key, val, maxEntries) {
    if (map.has(key)) map.delete(key);
    map.set(key, val);
    while (map.size > maxEntries) {
        const oldest = map.keys().next().value;
        map.delete(oldest);
    }
}

function koiStampMatrix(surf, rows, ox, oy, colorMap) {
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

function koiFlipH(surf) {
    const out = createKoiSurface(surf.w, surf.h);
    const w = surf.w;
    for (let y = 0; y < surf.h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) out.data[row + (w - 1 - x)] = surf.data[row + x];
    }
    return out;
}

// ============================================================================
// BÖLÜM BAŞI: KYOTO ZEN PALETLERİ & HAVA DURUMU MODU
// ============================================================================

export function getKoiWeatherMode() {
    const live = getLiveWeatherState();
    if (!live || !live.active) return 'partly';
    if (live.snow > 0.08) return 'snow';
    if (live.rain > 0.08 || live.thunder) return 'rain';
    if (live.fog > 0.15 || live.cloud >= 78) return 'overcast';
    if (live.cloud <= 22) return 'clear';
    return 'partly';
}

export function getKoiSkyStops(light, mode) {
    const m = mode || 'partly';
    if (light) {
        if (m === 'rain') return ['#182d33', '#15343b', '#102b33', '#0b2229', '#091b22'];
        if (m === 'snow') return ['#223845', '#1c3b47', '#15313d', '#0f2733', '#0b1e28'];
        if (m === 'overcast') return ['#224145', '#1d4547', '#163b3e', '#113035', '#0c2429'];
        if (m === 'clear') return ['#205759', '#195457', '#12464a', '#0d393e', '#092c32'];
        return ['#1d4f52', '#174c4f', '#113f44', '#0c3338', '#09272d'];
    }
    if (m === 'rain') return ['#050d14', '#071520', '#06121c', '#040e16', '#030a10'];
    if (m === 'snow') return ['#0a1624', '#0c1f30', '#091929', '#071421', '#050f1a'];
    return ['#06131c', '#091d2b', '#071824', '#05131e', '#040e17'];
}

const KOI_PALETTES = {
    day: {
        waterDeep: ['#071f24', '#0a2b31', '#0f3a40', '#164b50', '#1f5e62'],
        waterShallow: ['#194b4d', '#245e5c', '#31736b', '#448778'],
        stone: ['#21272b', '#363f44', '#505b60', '#707c80', '#96a1a3'],
        cobble: ['#133036', '#1c4147', '#295459', '#39696b', '#4d7e7c'],
        moss: ['#192b1e', '#26422a', '#3b6136', '#568043', '#78a156'],
        bark: ['#1c1419', '#2e2024', '#473234', '#634743', '#826158'],
        maple: ['#471219', '#751c24', '#a82a2e', '#d44537', '#ed7645'],
        vermilion: ['#4d1310', '#7d1e19', '#b02e25', '#d9483b', '#f07159'],
        gold: ['#6e4a12', '#a8741c', '#d99e2b', '#f2cb57', '#fff2a6'],
        pine: ['#213b2d', '#2e523a', '#406b4b', '#57875f', '#75a676'],
        bamboo: ['#1d3320', '#2e5230', '#487342', '#699457', '#94b872'],
        skyMist: ['#5d827c', '#7ea198'],
        snow: ['#8da4b8', '#b5cadb', '#dce8f2', '#f6fafe'],
        lanternGlowRgb: [251, 198, 86],
        mistRgb: '205, 224, 226',
    },
    night: {
        waterDeep: ['#030b12', '#05121d', '#071b29', '#0b2536', '#113245'],
        waterShallow: ['#091e2b', '#0e2b3b', '#163a4c', '#1f4b5e'],
        stone: ['#0d131c', '#192330', '#293747', '#3f5163', '#5c7082'],
        cobble: ['#071621', '#0c2130', '#132f42', '#1d4057', '#2a546e'],
        moss: ['#0a1718', '#122624', '#1d3b33', '#2c5446', '#41705c'],
        bark: ['#0d0a12', '#191421', '#292030', '#3d3042', '#544559'],
        maple: ['#260a14', '#451221', '#691c2d', '#8f2c3c', '#b54552'],
        vermilion: ['#290a0d', '#4a1418', '#702024', '#963133', '#ba4b47'],
        gold: ['#4a310c', '#7a5215', '#b07b22', '#e0b048', '#fae28c'],
        pine: ['#081217', '#101f26', '#1a2f38', '#27434d', '#385963'],
        bamboo: ['#0b1a17', '#152e26', '#224537', '#335e4a', '#497a60'],
        skyMist: ['#06131c', '#0b1e2c'],
        snow: ['#56708c', '#7a97b3', '#a8c2d9', '#d9e8f5'],
        lanternGlowRgb: [251, 186, 62],
        mistRgb: '126, 162, 188',
    },
};

const KOI_PAL_U32 = {};
function getKoiPalU32(light) {
    const key = light ? 'day' : 'night';
    if (KOI_PAL_U32[key]) return KOI_PAL_U32[key];
    const src = KOI_PALETTES[key];
    const out = {};
    for (const [k, v] of Object.entries(src)) {
        if (Array.isArray(v) && typeof v[0] === 'string') out[k] = v.map(koiHexToU32);
    }
    KOI_PAL_U32[key] = out;
    return out;
}

// ============================================================================
// BÖLÜM BAŞI: STATİK KYOTO ZEN BAHÇESİ & GÖLET TABANI (UINT32 + LRU CACHE)
// ============================================================================

const koiStaticLRU = new Map();

function paintKoiStoneBoulder(surf, cx, cy, rx, ry, stoneRamp, mossRamp, snowRamp, hasSnow, seed) {
    const x0 = Math.max(0, Math.floor(cx - rx - 2));
    const x1 = Math.min(surf.w - 1, Math.ceil(cx + rx + 2));
    const y0 = Math.max(0, Math.floor(cy - ry - 2));
    const y1 = Math.min(surf.h - 1, Math.ceil(cy + ry + 3));

    surf.blendRect(cx - rx - 1, cy + Math.round(ry * 0.35), rx * 2 + 3, Math.max(3, Math.round(ry * 0.7)), 3, 12, 18, 0.44);

    for (let y = y0; y <= y1; y++) {
        const ny = (y - cy) / Math.max(1, ry);
        const row = y * surf.w;
        for (let x = x0; x <= x1; x++) {
            const nx = (x - cx) / Math.max(1, rx);
            const warp = (koiFastNoise(x * 0.22 + seed, y * 0.22 + seed * 0.7) - 0.5) * 0.24;
            const d = nx * nx + ny * ny + warp;
            if (d > 1.0) continue;

            const nVal = koiFastFbm(x * 0.16 + seed, y * 0.16 + seed * 1.3);
            const lightDot = -nx * 0.50 - ny * 0.68 + (nVal - 0.5) * 0.48 + (koiBayer(x, y) - 0.5) * 0.18;
            let col;
            if (hasSnow && ny < -0.25 && nVal > 0.34) {
                col = ny < -0.55 ? snowRamp[3] : snowRamp[2];
            } else if (ny < -0.18 && nVal > 0.48 && Math.abs(nx) < 0.75) {
                col = ny < -0.52 ? mossRamp[4] : (lightDot > 0.15 ? mossRamp[3] : mossRamp[2]);
            } else {
                const idx = Math.max(0, Math.min(4, Math.floor((lightDot + 0.65) * 3.1)));
                col = stoneRamp[idx];
            }
            surf.data[row + x] = col;
        }
    }
}

function paintKoiFoliageCluster(surf, cx, cy, rx, ry, ramp, snowRamp, hasSnow, seed) {
    const x0 = Math.max(0, Math.floor(cx - rx - 1));
    const x1 = Math.min(surf.w - 1, Math.ceil(cx + rx + 1));
    const y0 = Math.max(0, Math.floor(cy - ry - 1));
    const y1 = Math.min(surf.h - 1, Math.ceil(cy + ry + 1));
    for (let y = y0; y <= y1; y++) {
        const ny = (y - cy) / Math.max(1, ry);
        const row = y * surf.w;
        for (let x = x0; x <= x1; x++) {
            const nx = (x - cx) / Math.max(1, rx);
            const lump = (koiFastNoise(x * 0.35 + seed, y * 0.35 + seed * 0.6) - 0.5) * 0.38;
            const d = nx * nx + ny * ny + lump;
            if (d > 1.0) continue;
            const lightDot = -nx * 0.45 - ny * 0.75 + (koiFastNoise(x * 0.5 + seed, y * 0.5) - 0.5) * 0.35 + (koiBayer(x, y) - 0.5) * 0.22;
            if (hasSnow && ny < -0.35 && lightDot > 0.25) {
                surf.data[row + x] = ny < -0.62 ? snowRamp[3] : snowRamp[2];
            } else {
                const idx = Math.max(0, Math.min(ramp.length - 1, Math.floor((lightDot + 0.62) * 3.2)));
                surf.data[row + x] = ramp[idx];
            }
        }
    }
}

function buildKoiStaticCanvas(width, height, light, wxMode) {
    const key = `${width}|${height}|${light ? 1 : 0}|${wxMode}`;
    const cached = koiLruGet(koiStaticLRU, key);
    if (cached) return cached;

    const u = getKoiPalU32(light);
    const isSnowy = wxMode === 'snow';
    const isRainy = wxMode === 'rain';
    const surf = createKoiSurface(width, height);
    const data = surf.data;

    // -------------------------------------------------------------------------
    // 1. CRYSTAL-CLEAR KYOTO POND BATHYMETRY (Shallow mossy rim -> jewel-deep center)
    // -------------------------------------------------------------------------
    const bankLineY = 31;
    const centerX = width * 0.50;
    const centerY = height * 0.56;
    const invRx = 1 / Math.max(1, width * 0.52);
    const invRy = 1 / Math.max(1, height * 0.54);

    for (let y = bankLineY; y < height; y++) {
        const row = y * width;
        const dy = (y - centerY) * invRy;
        const dy2 = dy * dy;
        for (let x = 0; x < width; x++) {
            const dx = (x - centerX) * invRx;
            const edgeDist = Math.sqrt(dx * dx * 0.85 + dy2);
            const bedNoise = (koiFastFbm(x * 0.032 + 4.1, y * 0.042 + 8.3) - 0.5) * 0.22;
            const nearTopBank = Math.max(0, 1 - (y - bankLineY) / 26) * 0.34;
            const shallowness = Math.max(0, Math.min(1, edgeDist * 0.72 + nearTopBank + bedNoise));

            const dither = (koiBayer(x, y) - 0.5) * 0.14;
            let col;
            if (shallowness > 0.74) {
                const sIdx = Math.max(0, Math.min(3, Math.floor((shallowness - 0.74) / 0.26 * 3.4 + dither)));
                col = u.waterShallow[sIdx];
            } else {
                const dIdx = Math.max(0, Math.min(4, Math.floor((shallowness / 0.74) * 4.2 + dither)));
                col = u.waterDeep[dIdx];
            }
            data[row + x] = col;
        }
    }

    if (isRainy) {
        surf.blendRect(0, bankLineY, width, height - bankLineY, 6, 18, 26, light ? 0.24 : 0.18);
    } else if (isSnowy) {
        surf.blendRect(0, bankLineY, width, height - bankLineY, 16, 36, 52, light ? 0.16 : 0.14);
    }

    // -------------------------------------------------------------------------
    // 2. SUBMERGED RIVER COBBLES & FLAT ZEN STEPPING STONES ON THE POND FLOOR
    // -------------------------------------------------------------------------
    const cobbleCount = Math.min(54, Math.max(32, Math.round((width * height) / 2400)));
    for (let i = 0; i < cobbleCount; i++) {
        const cx = Math.round(18 + hash2i(i * 19, 101) * (width - 36));
        const cy = Math.round(bankLineY + 6 + hash2i(i * 23, 211) * (height - bankLineY - 14));
        const rx = 3 + Math.floor(hash2i(i * 7, 307) * 5);
        const ry = 2 + Math.floor(hash2i(i * 11, 409) * 3);
        const distFromCenter = Math.hypot((cx - centerX) * invRx, (cy - centerY) * invRy);
        const toneShift = distFromCenter > 0.65 ? 1 : 0;

        for (let py = cy - ry; py <= cy + ry; py++) {
            if (py < bankLineY + 2 || py >= height) continue;
            const ny = (py - cy) / Math.max(1, ry);
            const row = py * width;
            for (let px = cx - rx; px <= cx + rx; px++) {
                if (px < 0 || px >= width) continue;
                const nx = (px - cx) / Math.max(1, rx);
                if (nx * nx + ny * ny > 1.0) continue;
                const lit = -nx * 0.45 - ny * 0.65;
                const cIdx = Math.max(0, Math.min(4, Math.floor((lit + 0.7) * 2.2) + toneShift));
                const cobU32 = u.cobble[cIdx];
                const cr = cobU32 & 255;
                const cg = (cobU32 >>> 8) & 255;
                const cb = (cobU32 >>> 16) & 255;
                data[row + px] = koiBlendU32(data[row + px], cr, cg, cb, 0.56);
            }
        }
    }

    // -------------------------------------------------------------------------
    // 3. UPPER KYOTO TEMPLE GARDEN BANK: MORNING MIST SKY, PINES, ISHIGAKI WALL, 3-TIER PAGODA
    // -------------------------------------------------------------------------
    const mistTop = isSnowy ? u.snow[1] : (isRainy ? (light ? koiHexToU32('#3d5459') : u.skyMist[0]) : u.skyMist[0]);
    const mistBot = isSnowy ? u.snow[2] : (isRainy ? (light ? koiHexToU32('#4e686b') : u.skyMist[1]) : u.skyMist[1]);
    for (let x = 0; x < width; x++) {
        const hillY = Math.round(11 + Math.sin(x * 0.025) * 3 + koiFastFbm(x * 0.055, 2.5) * 5);
        for (let y = 0; y < hillY; y++) {
            surf.setPx(x, y, y < 7 ? mistTop : mistBot);
        }
        surf.fillRect(x, hillY, 1, Math.max(0, bankLineY - hillY), u.pine[0]);
    }
    for (let sx = 12; sx < width - 8; sx += 16) {
        const nx = sx / Math.max(1, width);
        if (Math.abs(nx - 0.38) < 0.055 || Math.abs(nx - 0.50) < 0.045 || (nx > 0.57 && nx < 0.83)) continue;
        const r = 7 + Math.floor(hash2i(sx, 53) * 5);
        paintKoiFoliageCluster(surf, sx, 16 + (sx % 4), r, Math.round(r * 0.65), u.pine, u.snow, isSnowy, sx * 0.3);
    }

    // Weathered Kyoto dry-stone embankment (Ishigaki, y = 22..32)
    for (let x = 0; x < width; x++) {
        const stoneTop = 23 + Math.round(Math.sin(x * 0.045) * 1.3);
        const stoneBot = 32 + Math.round(Math.cos(x * 0.06) * 0.9);
        for (let y = stoneTop; y <= stoneBot; y++) {
            const rowIdx = Math.floor((y - 22) / 4);
            const blockX = x + (rowIdx & 1) * 5;
            const inMortarY = (y - 22) % 4 === 0;
            const inMortarX = blockX % 10 === 0;
            if (inMortarY || inMortarX) {
                surf.setPx(x, y, u.stone[0]);
            } else {
                const bSeed = Math.floor(blockX / 10) * 17 + rowIdx * 31;
                const bTone = (hash2i(bSeed, 91) > 0.5 ? 2 : 1) + (y === stoneTop + 1 ? 1 : 0);
                const col = (y <= stoneTop + 1 && koiFastNoise(x * 0.25, 3.1) > 0.42)
                    ? (isSnowy ? u.snow[3] : u.moss[3])
                    : u.stone[Math.min(4, bTone)];
                surf.setPx(x, y, col);
            }
        }
        if (isSnowy) {
            surf.setPx(x, stoneTop - 1, u.snow[3]);
            surf.setPx(x, stoneTop, u.snow[2]);
        }
        surf.blendRect(x, stoneBot + 1, 1, 3, 2, 10, 15, 0.58);
    }

    // -------------------------------------------------------------------------
    // 4. VERMILION KYOTO TORII GATE (toriiX = pw * 0.38, authentic kasagi eaves!)
    // -------------------------------------------------------------------------
    const toriiX = Math.round(width * 0.38);
    const toriiBaseY = 31;
    surf.fillRect(toriiX - 14, toriiBaseY - 3, 5, 4, u.stone[0]);
    surf.fillRect(toriiX - 13, toriiBaseY - 3, 3, 3, u.stone[2]);
    surf.fillRect(toriiX + 9, toriiBaseY - 3, 5, 4, u.stone[0]);
    surf.fillRect(toriiX + 10, toriiBaseY - 3, 3, 3, u.stone[2]);

    [-12, 10].forEach((ox) => {
        surf.fillRect(toriiX + ox, 12, 3, toriiBaseY - 14, u.vermilion[2]);
        surf.fillRect(toriiX + ox, 12, 1, toriiBaseY - 14, u.vermilion[3]);
        surf.fillRect(toriiX + ox + 2, 12, 1, toriiBaseY - 14, u.vermilion[0]);
    });
    surf.fillRect(toriiX - 17, 17, 34, 2, u.vermilion[2]);
    surf.fillRect(toriiX - 17, 17, 34, 1, u.vermilion[3]);
    if (isSnowy) surf.fillRect(toriiX - 16, 16, 32, 1, u.snow[3]);
    surf.fillRect(toriiX - 12, 16, 3, 4, u.vermilion[0]);
    surf.fillRect(toriiX + 10, 16, 3, 4, u.vermilion[0]);

    surf.fillRect(toriiX - 2, 12, 5, 6, u.stone[0]);
    surf.fillRect(toriiX - 1, 13, 3, 4, u.gold[2]);
    surf.setPx(toriiX, 14, u.stone[0]);
    surf.setPx(toriiX, 16, u.stone[0]);

    for (let dx = -21; dx <= 21; dx++) {
        const edgeLift = Math.abs(dx) > 14 ? Math.round((Math.abs(dx) - 14) * 0.35) : 0;
        const ky = 10 - edgeLift;
        surf.fillRect(toriiX + dx, ky, 1, 2, u.stone[0]);
        surf.fillRect(toriiX + dx, ky + 2, 1, 2, Math.abs(dx) < 19 ? u.vermilion[3] : u.vermilion[1]);
        surf.setPx(toriiX + dx, ky + 3, u.vermilion[1]);
        if (isSnowy && Math.abs(dx) <= 19) {
            surf.setPx(toriiX + dx, ky - 2, u.snow[3]);
            surf.setPx(toriiX + dx, ky - 1, u.snow[3]);
            surf.setPx(toriiX + dx, ky, u.snow[2]);
        }
    }

    // 3-Tier Kyoto Temple Stone Pagoda prominently centered on open upper terrace (pagX = width * 0.50)!
    const pagX = Math.round(width * 0.50);
    surf.fillRect(pagX - 10, 26, 20, 4, u.stone[0]);
    surf.fillRect(pagX - 9, 25, 18, 3, u.stone[2]);
    for (let tier = 0; tier < 3; tier++) {
        const tw = 10 - tier * 2;
        const ty = 22 - tier * 6;
        surf.fillRect(pagX - tw + 3, ty, (tw - 3) * 2, 5, u.stone[2]);
        surf.fillRect(pagX - tw + 3, ty, Math.max(1, tw - 3), 5, u.stone[3]);
        surf.fillRect(pagX - 1, ty + 1, 2, 2, u.gold[3]);
        surf.fillRect(pagX - tw, ty - 2, tw * 2, 2, u.stone[0]);
        surf.fillRect(pagX - tw - 1, ty - 3, 2, 1, isSnowy ? u.snow[3] : u.stone[4]);
        surf.fillRect(pagX + tw - 1, ty - 3, 2, 1, isSnowy ? u.snow[3] : u.stone[4]);
        surf.fillRect(pagX - tw + 1, ty - 2, tw * 2 - 2, 1, isSnowy ? u.snow[3] : u.stone[4]);
        if (isSnowy) surf.fillRect(pagX - tw + 1, ty - 3, tw * 2 - 2, 1, u.snow[3]);
    }
    surf.fillRect(pagX, 4, 1, 5, u.gold[4]);

    // -------------------------------------------------------------------------
    // 5. ARCHED JAPANESE TAIKO BRIDGE (pw * 0.59 .. pw * 0.80, gold giboshi finials!)
    // -------------------------------------------------------------------------
    const brStart = Math.round(width * 0.59);
    const brWidth = Math.min(92, Math.round(width * 0.21));
    [brStart - 3, brStart + brWidth - 2].forEach((px) => {
        surf.fillRect(px, 21, 6, 12, u.stone[0]);
        surf.fillRect(px + 1, 22, 4, 10, u.stone[2]);
        surf.fillRect(px + 1, 21, 4, 1, isSnowy ? u.snow[3] : u.stone[4]);
    });

    for (let bx = 0; bx <= brWidth; bx++) {
        const t = bx / Math.max(1, brWidth);
        const arch = Math.round(Math.sin(t * Math.PI) * 9);
        const wx = brStart + bx;
        const wy = 28 - arch;

        if (bx % 10 === 0 || bx === brWidth) {
            surf.fillRect(wx, wy + 3, 2, Math.max(2, 32 - wy), u.bark[0]);
        }
        surf.fillRect(wx, wy + 2, 1, 3, u.bark[1]);
        surf.fillRect(wx, wy, 1, 2, (bx & 1) === 0 ? u.vermilion[2] : u.vermilion[1]);
        surf.setPx(wx, wy - 3, u.vermilion[1]);
        surf.setPx(wx, wy - 4, u.vermilion[3]);
        surf.setPx(wx, wy - 5, isSnowy ? u.snow[3] : u.vermilion[4]);
        if (isSnowy) surf.setPx(wx, wy - 6, u.snow[2]);

        if (bx % 10 === 0 || bx === brWidth) {
            surf.fillRect(wx, wy - 6, 2, 9, u.vermilion[1]);
            surf.fillRect(wx, wy - 6, 1, 8, u.vermilion[3]);
            surf.fillRect(wx, wy - 7, 2, 1, u.gold[2]);
            surf.setPx(wx, wy - 8, isSnowy ? u.snow[3] : u.gold[4]);
        }
    }

    // -------------------------------------------------------------------------
    // 6. GNARLED UPPER-LEFT JAPANESE RED MAPLE (MOMIJI) OVERHANGING THE POND
    // -------------------------------------------------------------------------
    const mapleReach = Math.min(122, Math.round(width * 0.27));
    const leftBankY = getGroundY(0, 'koi-pond', width, height) + 2;

    for (let y = 0; y < leftBankY; y++) {
        const prog = y / Math.max(1, leftBankY);
        const lean = Math.sin((1 - prog) * Math.PI * 0.5) * 9 + Math.sin(y * 0.08) * 1.5;
        const rootFlare = prog > 0.70 ? Math.pow((prog - 0.70) / 0.30, 2) * 14 : 0;
        const tw = Math.round(10 + prog * 5 + rootFlare);
        const cx = Math.max(Math.floor(tw * 0.5), Math.round(lean + tw * 0.45));
        for (let dx = -Math.floor(tw * 0.5); dx <= Math.floor(tw * 0.5); dx++) {
            const px = cx + dx;
            if (px < 0 || px >= width) continue;
            const norm = dx / Math.max(1, tw * 0.5);
            const barkN = koiFastNoise(px * 0.45, y * 0.22);
            const idx = Math.max(0, Math.min(4, Math.floor((-norm * 0.65 + 0.55 + (barkN - 0.5) * 0.4) * 3.5)));
            const isMossy = prog > 0.55 && norm < -0.15 && barkN > 0.58;
            surf.setPx(px, y, isMossy ? u.moss[3] : u.bark[idx]);
        }
    }

    for (let s = 0; s <= mapleReach; s++) {
        const t = s / Math.max(1, mapleReach);
        const by = Math.round(6 + Math.pow(t, 1.2) * 15 + Math.sin(s * 0.08) * 1.8);
        const thick = Math.max(2, Math.round(7 * (1 - t * 0.75)));
        surf.fillRect(s, by - Math.floor(thick * 0.5), 1, thick, u.bark[0]);
        if (thick >= 3) surf.fillRect(s, by - Math.floor(thick * 0.5) + 1, 1, thick - 2, u.bark[2]);
        surf.setPx(s, by - Math.floor(thick * 0.5), u.bark[3]);
    }

    const mapleClusters = [
        { t: 0.05, dy: -2, rx: 28, ry: 12 },
        { t: 0.24, dy: -3, rx: 26, ry: 11 },
        { t: 0.46, dy: -1, rx: 24, ry: 10 },
        { t: 0.68, dy: 0, rx: 20, ry: 9 },
        { t: 0.88, dy: 1, rx: 16, ry: 7 },
    ];
    mapleClusters.forEach((cl, idx) => {
        const cx = Math.round(cl.t * mapleReach);
        const cy = Math.max(4, Math.round(6 + Math.pow(cl.t, 1.2) * 15 + cl.dy));
        paintKoiFoliageCluster(surf, cx, cy, cl.rx, cl.ry, u.maple, u.snow, isSnowy, 170 + idx * 29);
    });

    // -------------------------------------------------------------------------
    // 7. SHORELINE MOSSY CORNER BANKS & SCULPTED KYOTO GARDEN BOULDERS
    // -------------------------------------------------------------------------
    for (let x = 0; x < width; x++) {
        const nx = x / Math.max(1, width);
        if (nx > 0.28 && nx < 0.70) continue;
        const gy = getGroundY(x, 'koi-pond', width, height);
        surf.blendRect(x, gy - 3, 1, 4, 2, 10, 16, 0.48);
        for (let y = gy; y < height; y++) {
            const mn = koiFastFbm(x * 0.2, y * 0.2);
            const col = (y <= gy + 2)
                ? (isSnowy && mn > 0.45 ? u.snow[2] : (mn > 0.52 ? u.moss[4] : u.moss[3]))
                : (mn > 0.5 ? u.moss[1] : u.moss[0]);
            surf.setPx(x, y, col);
        }
    }

    [
        { cx: 22, cy: height - 10, rx: 15, ry: 8, seed: 401 },
        { cx: 48, cy: height - 6, rx: 12, ry: 6, seed: 409 },
        { cx: 70, cy: height - 4, rx: 9, ry: 4, seed: 419 },
        { cx: width - 70, cy: height - 8, rx: 13, ry: 6, seed: 431 },
    ].forEach((b) => paintKoiStoneBoulder(surf, b.cx, b.cy, b.rx, b.ry, u.stone, u.moss, u.snow, isSnowy, b.seed));

    // -------------------------------------------------------------------------
    // 8. LOWER-RIGHT KYOTO YUKIMI-DŌRŌ LANTERN & TSUKUBAI BASE
    // -------------------------------------------------------------------------
    const bx = width - 42;
    const by = height - 18;
    paintKoiStoneBoulder(surf, bx + 6, by + 12, 32, 10, u.stone, u.moss, u.snow, isSnowy, 443);

    surf.fillRect(bx - 8, by - 1, 3, 5, u.stone[0]);
    surf.fillRect(bx - 7, by - 1, 2, 4, u.stone[2]);
    surf.fillRect(bx + 5, by - 1, 3, 5, u.stone[0]);
    surf.fillRect(bx + 5, by - 1, 2, 4, u.stone[1]);
    surf.fillRect(bx - 1, by, 3, 4, u.stone[1]);

    surf.fillRect(bx - 9, by - 4, 19, 3, u.stone[1]);
    surf.fillRect(bx - 8, by - 5, 17, 2, u.stone[3]);
    surf.fillRect(bx - 6, by - 5, 13, 1, u.stone[4]);

    surf.fillRect(bx - 6, by - 13, 13, 8, u.stone[0]);
    surf.fillRect(bx - 5, by - 12, 11, 6, u.stone[1]);
    surf.fillRect(bx - 4, by - 11, 9, 5, u.gold[3]);
    surf.fillRect(bx, by - 11, 1, 5, u.stone[0]);
    surf.fillRect(bx - 4, by - 9, 9, 1, u.stone[0]);

    surf.fillRect(bx - 14, by - 15, 29, 2, u.stone[1]);
    surf.fillRect(bx - 15, by - 16, 3, 1, u.stone[4]);
    surf.fillRect(bx + 13, by - 16, 3, 1, u.stone[3]);
    surf.fillRect(bx - 12, by - 17, 25, 2, u.stone[2]);
    surf.fillRect(bx - 9, by - 19, 19, 2, u.stone[3]);
    surf.fillRect(bx - 6, by - 21, 13, 2, isSnowy ? u.snow[2] : u.stone[3]);
    surf.fillRect(bx - 4, by - 22, 9, 1, isSnowy ? u.snow[3] : u.moss[3]);
    if (isSnowy) {
        surf.fillRect(bx - 13, by - 16, 27, 1, u.snow[2]);
        surf.fillRect(bx - 10, by - 18, 21, 1, u.snow[3]);
        surf.fillRect(bx - 7, by - 20, 15, 1, u.snow[3]);
    }
    surf.fillRect(bx - 2, by - 24, 5, 2, u.stone[3]);
    surf.setPx(bx, by - 25, isSnowy ? u.snow[3] : u.stone[4]);

    surf.fillRect(bx - 16, by - 12, 3, 16, u.bamboo[1]);
    surf.fillRect(bx - 16, by - 12, 1, 16, u.bamboo[3]);
    surf.fillRect(bx - 16, by - 8, 3, 1, u.bamboo[0]);
    surf.fillRect(bx - 16, by - 3, 3, 1, u.bamboo[0]);
    surf.fillRect(bx - 21, by - 11, 7, 2, u.bamboo[3]);
    surf.fillRect(bx - 21, by - 11, 6, 1, u.bamboo[4]);
    surf.fillRect(bx - 23, by - 3, 2, 8, u.bark[1]);
    surf.fillRect(bx - 22, by - 3, 1, 8, u.bark[3]);
    surf.fillRect(bx - 19, by + 3, 4, 2, u.stone[3]);

    const img = surf.toCanvas();
    koiLruSet(koiStaticLRU, key, img, 6);
    return img;
}

export function buildKoiPondStaticScene(sCtx, width, height, light) {
    sCtx.imageSmoothingEnabled = false;
    const wxMode = getKoiWeatherMode();
    const img = buildKoiStaticCanvas(width, height, light, wxMode);
    sCtx.drawImage(img, 0, 0);
}

// ============================================================================
// BÖLÜM BAŞI: CANLI KYOTO GÖLETİ ATMOSFERİ (KAUSTİK, SHISHI-ODOSHI, YAĞMUR & YANSIMA)
// ============================================================================

const koiGlowCache = new Map();

function getKoiLanternGlow(radius, light) {
    const key = `${radius}|${light ? 1 : 0}`;
    if (koiGlowCache.has(key)) return koiGlowCache.get(key);
    const size = radius * 2 + 1;
    const surf = createKoiSurface(size, size);
    const [gr, gg, gb] = (light ? KOI_PALETTES.day : KOI_PALETTES.night).lanternGlowRgb;
    const maxAlpha = light ? 0.24 : 0.42;
    for (let y = 0; y < size; y++) {
        const dy = y - radius;
        const row = y * size;
        for (let x = 0; x < size; x++) {
            const dx = x - radius;
            const d = Math.hypot(dx, dy);
            if (d <= radius) {
                const fall = Math.pow(1 - d / radius, 1.85);
                surf.data[row + x] = koiRgbaToU32(gr, gg, gb, fall * maxAlpha);
            }
        }
    }
    const img = surf.toCanvas();
    koiGlowCache.set(key, img);
    return img;
}

const KOI_RAIN_LUT = Array.from({ length: 16 }, (_, i) => `rgba(198, 228, 238, ${(0.04 + (i / 15) * 0.50).toFixed(2)})`);
const KOI_SPLASH_LUT = Array.from({ length: 16 }, (_, i) => `rgba(224, 246, 255, ${(0.04 + (i / 15) * 0.60).toFixed(2)})`);
const KOI_SPLASH_SUB_LUT = Array.from({ length: 16 }, (_, i) => `rgba(186, 232, 245, ${(0.02 + (i / 15) * 0.36).toFixed(2)})`);
const KOI_LANTERN_BODY_LUT = Array.from({ length: 8 }, (_, i) => `rgba(254, 230, 128, ${(0.88 + (i / 7) * 0.11).toFixed(2)})`);
const KOI_LANTERN_REF_LUT = Array.from({ length: 9 }, (_, ry) => ({
    day: `rgba(251, 198, 86, ${((1 - ry / 10) * 0.30).toFixed(2)})`,
    night: `rgba(251, 198, 86, ${((1 - ry / 10) * 0.48).toFixed(2)})`,
}));
let lastShishiRippleEpoch = -1;

export function drawKoiPondDynamicAtmosphere(time, staticImg) {
    const wxMode = getKoiWeatherMode();
    const isRainy = wxMode === 'rain';
    const isSnowy = wxMode === 'snow';
    const isOvercast = wxMode === 'overcast';
    const pal = isLightMode ? KOI_PALETTES.day : KOI_PALETTES.night;
    const gpuOn = isGpuCompositorActive();

    // 1. Rippling reflections of Vermilion Torii Gate & Arched Taiko Bridge (GPU in WebGL2 mode; scaled Canvas2D fallback)
    if (!gpuOn && staticImg) {
        const scaleX = (Number(staticImg.width) || pw) / Math.max(1, pw);
        const scaleY = (Number(staticImg.height) || ph) / Math.max(1, ph);
        const drawArchReflection = (xStart, xEnd, refDepth, tintCol) => {
            const w = Math.max(1, xEnd - xStart);
            ctx.save();
            ctx.globalAlpha = isLightMode ? 0.36 : 0.44;
            for (let r = 0; r < refDepth; r++) {
                const srcY = Math.max(0, 31 - Math.floor(r * 1.15));
                const rip = Math.round(Math.sin(time * 0.0024 + r * 0.55) * (0.8 + r * 0.12));
                ctx.drawImage(
                    staticImg,
                    Math.round(xStart * scaleX),
                    Math.round(srcY * scaleY),
                    Math.max(1, Math.round(w * scaleX)),
                    Math.max(1, Math.round(scaleY)),
                    xStart + rip,
                    33 + r,
                    w,
                    1,
                );
            }
            ctx.restore();
            pRect(xStart, 33, w, refDepth, tintCol);
        };
        const toriiX = Math.round(pw * 0.38);
        drawArchReflection(Math.max(4, toriiX - 22), Math.min(pw - 4, toriiX + 22), 18, isLightMode ? 'rgba(18, 72, 74, 0.30)' : 'rgba(5, 20, 32, 0.38)');
        const pagRefX = Math.round(pw * 0.50);
        drawArchReflection(Math.max(4, pagRefX - 12), Math.min(pw - 4, pagRefX + 12), 16, isLightMode ? 'rgba(18, 72, 74, 0.28)' : 'rgba(5, 20, 32, 0.34)');
        const brStart = Math.round(pw * 0.58);
        const brEnd = Math.min(pw - 6, brStart + Math.min(96, Math.round(pw * 0.22)));
        drawArchReflection(brStart, brEnd, 18, isLightMode ? 'rgba(18, 72, 74, 0.28)' : 'rgba(5, 20, 32, 0.36)');
    }

    // 2. Sunlit / Moonlit Underwater Caustic Light Webs (!isRainy, offloaded to shader when GPU active)
    if (!gpuOn && !isRainy) {
        const causticAlpha = isOvercast
            ? (isLightMode ? 0.05 : 0.03)
            : (isLightMode ? 0.13 : 0.06);
        setSceneFill(isLightMode
            ? `rgba(182, 238, 224, ${causticAlpha.toFixed(3)})`
            : `rgba(110, 198, 224, ${causticAlpha.toFixed(3)})`);
        for (let c = 0; c < 18; c++) {
            const cy = Math.round(38 + ((c * 29) % Math.max(24, ph - 52)));
            const cx = Math.round(((c * 67 + Math.sin(time * 0.0008 + c * 1.3) * 18) % Math.max(30, pw - 50)) + 25);
            const cw = 8 + (c % 4) * 5;
            if (Math.sin(time * 0.002 + c * 1.9) > -0.25) {
                ctx.fillRect(cx, cy, cw, 1);
                ctx.fillRect(cx + 3, cy + 2, Math.max(3, cw - 6), 1);
            }
        }
    }

    // 3. Soft Reflected Sun / Moon Disc on water (clear/partly)
    if (!isRainy && !isOvercast) {
        const orbX = Math.round(pw * 0.26);
        const orbY = Math.round(ph * 0.22);
        const orbCol = isLightMode ? 'rgba(255, 245, 204, 0.20)' : 'rgba(220, 236, 255, 0.18)';
        const orbCore = isLightMode ? 'rgba(255, 252, 228, 0.34)' : 'rgba(240, 248, 255, 0.30)';
        for (let dy = -7; dy <= 7; dy++) {
            const span = Math.round(Math.sqrt(Math.max(0, 49 - dy * dy)));
            const rip = Math.round(Math.sin(time * 0.0026 + dy * 0.85) * 1.4);
            pRect(orbX - span + rip, orbY + dy, span * 2, 1, Math.abs(dy) <= 3 ? orbCore : orbCol);
        }
    }

    // 4. Weather-Native Rain Ripples (GPU shader in WebGL2 mode) or Misty Haze
    if (!gpuOn && isRainy) {
        const dropCount = 26;
        for (let r = 0; r < dropCount; r++) {
            const phaseVal = time * 0.0014 + r * 0.173;
            const epoch = Math.floor(phaseVal);
            const cyc = phaseVal - epoch;
            const rx = Math.round(16 + hash2i(r * 31 + epoch, 601) * (pw - 32));
            const ry = Math.round(36 + hash2i(r * 47 + epoch, 709) * (ph - 46));
            const radX = Math.round(1 + cyc * 9);
            const radY = Math.max(1, Math.round(radX * 0.55));
            const rCol = KOI_RAIN_LUT[Math.max(0, Math.min(15, Math.round((1 - cyc) * 15)))];
            pRect(rx - radX, ry, 2, 1, rCol);
            pRect(rx + radX - 1, ry, 2, 1, rCol);
            pRect(rx - Math.round(radX * 0.55), ry - radY, Math.max(2, Math.round(radX * 1.1)), 1, rCol);
            pRect(rx - Math.round(radX * 0.55), ry + radY, Math.max(2, Math.round(radX * 1.1)), 1, rCol);
            if (cyc < 0.16) pRect(rx, ry - 2, 1, 2, 'rgba(232, 248, 255, 0.80)');
        }
    } else if (isOvercast || isSnowy) {
        const mistCol = `rgba(${pal.mistRgb}, ${isLightMode ? '0.13' : '0.07'})`;
        for (let m = 0; m < 6; m++) {
            const mx = Math.round(((time * (0.0038 + m * 0.0008) + m * 79) % (pw + 90)) - 45);
            const my = 32 + (m % 3) * 7;
            pRect(mx, my, 46 + (m % 3) * 18, 2, mistCol);
        }
    }

    // 5. Animated Rocking Bamboo Shishi-odoshi Water Clapper
    const bx = pw - 42;
    const by = ph - 18;
    const pivotX = bx - 22;
    const pivotY = by - 3;
    const shishiEpoch = Math.floor(time / 6000);
    const shishiCyc = (time % 6000) / 6000;
    let tilt = -0.22;
    let isPouring = false;
    if (shishiCyc < 0.72) {
        tilt = -0.22 + (shishiCyc / 0.72) * 0.18;
    } else if (shishiCyc < 0.82) {
        const u = (shishiCyc - 0.72) / 0.10;
        tilt = -0.04 + Math.sin(u * Math.PI * 0.5) * 0.62;
        isPouring = u > 0.35;
    } else if (shishiCyc < 0.90) {
        const u = (shishiCyc - 0.82) / 0.08;
        tilt = 0.58 - u * 0.80;
    } else {
        const u = (shishiCyc - 0.90) / 0.10;
        tilt = -0.22 + Math.sin(u * Math.PI * 3) * 0.06 * (1 - u);
    }

    const spoutX = bx - 21;
    pRect(spoutX, by - 9, 1, 7, 'rgba(186, 232, 245, 0.52)');
    const dropY = by - 9 + Math.floor((time * 0.024) % 7);
    pRect(spoutX, dropY, 1, 2, '#e6f7ff');

    const cosT = Math.cos(tilt);
    const sinT = Math.sin(tilt);
    for (let s = -5; s <= 7; s++) {
        const rx = Math.round(pivotX - cosT * s);
        const ry = Math.round(pivotY + sinT * s);
        pRect(rx, ry, 2, 2, s === 0 ? pal.bamboo[0] : pal.bamboo[2]);
        pRect(rx, ry, 1, 1, pal.bamboo[4]);
    }
    pRect(pivotX, pivotY, 2, 2, pal.bark[0]);

    const mouthX = Math.round(pivotX - cosT * 8);
    const mouthY = Math.round(pivotY + sinT * 8);
    if (isPouring) {
        pRect(mouthX - 1, mouthY + 1, 2, 5, 'rgba(214, 242, 252, 0.78)');
        pRect(mouthX - 2, mouthY + 5, 4, 1, '#ffffff');
    }
    const splashAge = shishiCyc >= 0.76 ? (shishiCyc - 0.76) / 0.24 : -1;
    if (splashAge >= 0 && splashAge < 1) {
        if (gpuOn && lastShishiRippleEpoch !== shishiEpoch) {
            lastShishiRippleEpoch = shishiEpoch;
            pushGpuWaterRipple(mouthX / Math.max(1, pw), (by + 6) / Math.max(1, ph), 0.95, time);
        }
        if (!gpuOn) {
            const sr = Math.round(2 + splashAge * 14);
            const sLutIdx = Math.max(0, Math.min(15, Math.round((1 - splashAge) * 15)));
            const splashY = by + 6;
            pRect(mouthX - sr, splashY, 2, 1, KOI_SPLASH_LUT[sLutIdx]);
            pRect(mouthX + sr - 1, splashY, 2, 1, KOI_SPLASH_LUT[sLutIdx]);
            pRect(mouthX - Math.round(sr * 0.6), splashY + Math.round(sr * 0.45), Math.max(2, Math.round(sr * 1.2)), 1, KOI_SPLASH_SUB_LUT[sLutIdx]);
        }
    }

    // 6. Warm Flickering Yukimi-dōrō Lantern Glow & Water Reflection Column
    const flick = 0.85 + 0.15 * Math.sin(time * 0.0052) + 0.06 * Math.cos(time * 0.013);
    if (!gpuOn) {
        const glowSprite = getKoiLanternGlow(22, isLightMode);
        ctx.save();
        ctx.globalAlpha = flick;
        ctx.drawImage(glowSprite, bx - 22, by - 9 - 22);
        ctx.restore();
    }
    const lIdx = Math.max(0, Math.min(7, Math.round((flick - 0.64) / 0.42 * 7)));
    pRect(bx - 4, by - 11, 9, 5, KOI_LANTERN_BODY_LUT[lIdx]);
    pRect(bx - 2, by - 10, 5, 3, '#fffbeb');
    pRect(bx, by - 11, 1, 5, pal.stone[0]);
    pRect(bx - 4, by - 9, 9, 1, pal.stone[0]);

    for (let ry = 0; ry < 9; ry++) {
        const drift = Math.round(Math.sin(time * 0.0032 + ry * 1.1) * (1.5 + ry * 0.25));
        const rw = Math.max(2, 10 - ry);
        pRect(bx - 12 - Math.floor(rw * 0.5) + drift, by + 6 + ry * 2, rw, 1, isLightMode ? KOI_LANTERN_REF_LUT[ry].day : KOI_LANTERN_REF_LUT[ry].night);
    }
}

// ============================================================================
// BÖLÜM BAŞI: EL İŞÇİLİĞİ ZEN KAPLUMBAĞASI (38x18px) & KYOTO MIZUCHI EJDERHASI
// ============================================================================

const koiTerrapinCache = new Map();

function getTerrapinColors(light) {
    if (light) {
        return {
            o: koiHexToU32('#131f1a'),
            d: koiHexToU32('#1e3a2d'),
            m: koiHexToU32('#325e43'),
            w: koiHexToU32('#4e8255'),
            h: koiHexToU32('#7ea86c'),
            g: koiHexToU32('#c79b42'),
            y: koiHexToU32('#e8c468'),
            s: koiHexToU32('#3b6e49'),
            l: koiHexToU32('#659960'),
            r: koiHexToU32('#c94038'),
            e: koiHexToU32('#f7e89c'),
            p: koiHexToU32('#0f1412'),
            k: koiHexToU32('#e0f4fa'),
        };
    }
    return {
        o: koiHexToU32('#071014'),
        d: koiHexToU32('#102429'),
        m: koiHexToU32('#1c3d3c'),
        w: koiHexToU32('#2e5c52'),
        h: koiHexToU32('#4b8270'),
        g: koiHexToU32('#8f7034'),
        y: koiHexToU32('#bfa052'),
        s: koiHexToU32('#22473e'),
        l: koiHexToU32('#3d6e5c'),
        r: koiHexToU32('#9c3234'),
        e: koiHexToU32('#d9cf89'),
        p: koiHexToU32('#060a0d'),
        k: koiHexToU32('#9ecbd9'),
    };
}

const TERRAPIN_IDLE_MATRIX = [
    '..............ooooooo...............',
    '...........ooommhhhmmmoo............',
    '.........oommwgwwwwwgwwmoo..........',
    '........omwwmgmwwwwwmgmwwmo.........',
    '.......omwwmggwwwwwwwggmwwmo........',
    '...oooo.mwwmgmwwwwwwwmgmwwmo........',
    '..osslso.mggmmmmgggggmmmmggmo.......',
    '.osepslsoommddddmmmmmddddmmoo.......',
    '.osssrrlsooyyyyyyyyyyyyyyyyo........',
    '..osssllsoooddddddddddddddoo........',
    '...ooossssoodddd.....ddddoo.........',
    '......ooooslddo.......oddlso........',
    '.........osldo.........odlso........',
    '.........oooo...........oooo........',
];

const TERRAPIN_BLINK_MATRIX = TERRAPIN_IDLE_MATRIX.map((row, idx) =>
    idx === 7 ? '.osssslsoommddddmmmmmddddmmoo.......' : row
);

const TERRAPIN_LOOK_MATRIX = [
    '..............ooooooo...............',
    '...........ooommhhhmmmoo............',
    '.........oommwgwwwwwgwwmoo..........',
    '..oooo..omwwmgmwwwwwmgmwwmo.........',
    '.osslso.mwwmggwwwwwwwggmwwmo........',
    'osepslso.mwwmgmwwwwwwwmgmwwmo.......',
    'osssrrlso.mggmmmmgggggmmmmggmo......',
    '.osssllsoommddddmmmmmddddmmoo.......',
    '..ooosslsooyyyyyyyyyyyyyyyyo........',
    '.....ooosssoddddddddddddddoo........',
    '........oooodddd.....ddddoo.........',
    '.........oslddo.......oddlso........',
    '.........osldo.........odlso........',
    '.........oooo...........oooo........',
];

const TERRAPIN_SWIM_0 = [
    '..............ooooooo...............',
    '...........ooommhhhmmmoo............',
    '.........oommwgwwwwwgwwmoo..........',
    '........omwwmgmwwwwwmgmwwmo.........',
    '..oooo..mwwmggwwwwwwwggmwwmo........',
    '.osslso.mwwmgmwwwwwwwmgmwwmo........',
    'osepslso.mggmmmmgggggmmmmggmoo......',
    'osssrrlsoommddddmmmmmddddmmooo......',
    '.osssllsssoyyyyyyyyyyyyyyyyoo.......',
    '..ooooosllsodddddddddddddooolso.....',
    '.......oslllo...........ooollsso....',
    '......oslllo...............ooolo....',
    '......ooooo..................ooo....',
];

const TERRAPIN_SWIM_1 = [
    '..............ooooooo...............',
    '...........ooommhhhmmmoo............',
    '.........oommwgwwwwwgwwmoo..........',
    '........omwwmgmwwwwwmgmwwmo.........',
    '..oooo..mwwmggwwwwwwwggmwwmo........',
    '.osslso.mwwmgmwwwwwwwmgmwwmo........',
    'osepslso.mggmmmmgggggmmmmggmoo......',
    'osssrrlsoommddddmmmmmddddmmooo......',
    '.osssllsssoyyyyyyyyyyyyyyyyoo.......',
    '..oooooooollsoddddddddddoosllo......',
    '.........oollllo.......oolllso......',
    '..........oolllo.......oolloo.......',
    '...........ooooo........oooo........',
];

export function getBakedTerrapinFrame(poseName, light, flipX) {
    const key = `${poseName}|${light ? 1 : 0}|${flipX ? 1 : 0}`;
    const cached = koiLruGet(koiTerrapinCache, key);
    if (cached) return cached;

    const W = 38;
    const H = 18;
    const surf = createKoiSurface(W, H);
    const pal = getTerrapinColors(light);
    let mat = TERRAPIN_IDLE_MATRIX;
    if (poseName === 'blink') mat = TERRAPIN_BLINK_MATRIX;
    else if (poseName === 'look') mat = TERRAPIN_LOOK_MATRIX;
    else if (poseName === 'swim_0') mat = TERRAPIN_SWIM_0;
    else if (poseName === 'swim_1') mat = TERRAPIN_SWIM_1;

    koiStampMatrix(surf, mat, 1, 2, pal);
    const out = flipX ? koiFlipH(surf) : surf;
    const img = out.toCanvas();
    koiLruSet(koiTerrapinCache, key, img, 32);
    return img;
}

const koiMizuchiCache = new Map();

function getMizuchiColors(light, excited) {
    if (light) {
        return {
            deep: koiHexToU32('#052021'),
            dark: koiHexToU32('#0b3b3a'),
            mid: koiHexToU32('#155e57'),
            bright: koiHexToU32('#238577'),
            rim: excited ? koiHexToU32('#7af2de') : koiHexToU32('#4cb8a4'),
            belly: koiHexToU32('#9cd4c4'),
            horn: koiHexToU32('#d9cfa8'),
            hornHi: koiHexToU32('#f5eed3'),
            eye: koiHexToU32('#facc15'),
            pupil: koiHexToU32('#081214'),
            glint: koiHexToU32('#ffffff'),
        };
    }
    return {
        deep: koiHexToU32('#031217'),
        dark: koiHexToU32('#08262e'),
        mid: koiHexToU32('#10454c'),
        bright: koiHexToU32('#1d6e70'),
        rim: excited ? koiHexToU32('#80ffea') : koiHexToU32('#3fb5b0'),
        belly: koiHexToU32('#76b8ba'),
        horn: koiHexToU32('#b5c4b8'),
        hornHi: koiHexToU32('#e2efe8'),
        eye: koiHexToU32('#fde047'),
        pupil: koiHexToU32('#040a0e'),
        glint: koiHexToU32('#ffffff'),
    };
}

const MIZUCHI_HEAD_NORMAL = [
    '..hh....................',
    '...hhh..................',
    '....hh..rr..............',
    '.....rrrmmrrr...........',
    '....rrmmmbbbbmmr........',
    '...rmmbbbbbbbbbbmm......',
    '..rmmbbbbbeypbbbbbbm....',
    '.dmmbbbbbgeybbbbbbbdm...',
    '.dmmbbbbbbbbbbbbbbdddm..',
    '..dmbbbmmbbbbmmbbbddm...',
    '...dmmmccmmmmccmmmdd....',
    '....ddcccccccccccdd.....',
    '......dddddddddd........',
];

const MIZUCHI_HEAD_BLINK = MIZUCHI_HEAD_NORMAL.map((row, idx) =>
    idx === 6 ? '..rmmbbbbbdddbbbbbbm....' : (idx === 7 ? '.dmmbbbbbbbbbbbbbbbdm...' : row)
);

const MIZUCHI_HEAD_ROAR = [
    '..hh....................',
    '...hhh..................',
    '....hh..rr..............',
    '.....rrrmmrrr...........',
    '....rrmmmbbbbmmr........',
    '...rmmbbbbbbbbbbmm......',
    '..rmmbbbbbeypbbbbbbm....',
    '.dmmbbbbbgeybbbbbbbdm...',
    '.dmmbbbbbbdddddddgddm...',
    '..dmbbbmmbddd...........',
    '...dmmmccddbbmmmgm......',
    '....ddccccccccccdd......',
    '......dddddddddd........',
];

export function getBakedMizuchiHead(poseName, light, excited, flipX) {
    const key = `${poseName}|${light ? 1 : 0}|${excited ? 1 : 0}|${flipX ? 1 : 0}`;
    const cached = koiLruGet(koiMizuchiCache, key);
    if (cached) return cached;

    const W = 28;
    const H = 18;
    const surf = createKoiSurface(W, H);
    const pal = getMizuchiColors(light, excited);
    const cmap = {
        d: pal.deep,
        m: pal.dark,
        b: pal.mid,
        r: pal.rim,
        c: pal.belly,
        h: pal.horn,
        y: pal.eye,
        e: pal.eye,
        p: pal.pupil,
        g: pal.glint,
    };
    const mat = poseName === 'roar' ? MIZUCHI_HEAD_ROAR : (poseName === 'blink' ? MIZUCHI_HEAD_BLINK : MIZUCHI_HEAD_NORMAL);
    koiStampMatrix(surf, mat, 2, 2, cmap);
    surf.setPx(19, 11, pal.rim);
    surf.setPx(18, 12, pal.rim);
    surf.setPx(17, 13, pal.bright);
    surf.setPx(20, 12, pal.hornHi);
    surf.setPx(19, 13, pal.rim);

    const out = flipX ? koiFlipH(surf) : surf;
    const img = out.toCanvas();
    koiLruSet(koiMizuchiCache, key, img, 32);
    return img;
}

const koiMizuchiRoam = {
    initialized: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    targetX: 0,
    targetY: 0,
    dir: 1,
    wpIdx: 1,
    loopDir: 1,
    lastTime: 0,
};

export function resetKoiWildlife() {
    koiMizuchiRoam.initialized = false;
    koiMizuchiRoam.lastTime = 0;
}

export function drawKoiPondWildlifeActors(time, getReactionFn, registerHitboxFn) {
    // -------------------------------------------------------------------------
    // 1. MYTHIC KYOTO MIZUCHI WATER-SERPENT (koi_loch_ness — OUTER PERIMETER RING)
    // -------------------------------------------------------------------------
    const waypoints = [
        { x: Math.round(pw * 0.16), y: Math.round(ph * 0.25) },
        { x: Math.round(pw * 0.16), y: Math.round(ph * 0.46) },
        { x: Math.round(pw * 0.18), y: Math.round(ph * 0.72) },
        { x: Math.round(pw * 0.34), y: Math.round(ph * 0.89) },
        { x: Math.round(pw * 0.54), y: Math.round(ph * 0.89) },
        { x: Math.round(pw * 0.77), y: Math.round(ph * 0.68) },
        { x: Math.round(pw * 0.78), y: Math.round(ph * 0.45) },
        { x: Math.round(pw * 0.76), y: Math.round(ph * 0.25) },
        { x: Math.round(pw * 0.50), y: Math.round(ph * 0.24) },
    ];

    if (!koiMizuchiRoam.initialized || koiMizuchiRoam.x < 40 || koiMizuchiRoam.x > pw - 40 || koiMizuchiRoam.y < 36 || koiMizuchiRoam.y > ph - 6) {
        koiMizuchiRoam.initialized = true;
        koiMizuchiRoam.wpIdx = 1;
        koiMizuchiRoam.loopDir = 1;
        koiMizuchiRoam.x = waypoints[1].x;
        koiMizuchiRoam.y = waypoints[1].y;
        koiMizuchiRoam.targetX = waypoints[2].x;
        koiMizuchiRoam.targetY = waypoints[2].y;
        koiMizuchiRoam.dir = 1;
        koiMizuchiRoam.lastTime = time;
    }

    const react = getReactionFn ? getReactionFn('koi_loch_ness', time) : null;
    const phase = (time % 22000) / 22000;
    let baseEmerge = 0;
    if (phase >= 0.46 && phase < 0.56) {
        const u = (phase - 0.46) / 0.10;
        baseEmerge = 1 - (1 - u) * (1 - u);
    } else if (phase >= 0.56 && phase < 0.86) {
        baseEmerge = 1;
    } else if (phase >= 0.86) {
        const u = (phase - 0.86) / 0.14;
        baseEmerge = 1 - u * u;
    }

    let reactEmerge = 0;
    let rearExtra = 0;
    if (react) {
        const rp = react.progress;
        if (rp < 0.18) {
            const u = rp / 0.18;
            reactEmerge = 1 - (1 - u) * (1 - u);
            rearExtra = Math.round(reactEmerge * 8);
        } else if (rp < 0.76) {
            reactEmerge = 1;
            rearExtra = 8;
        } else {
            const d = (rp - 0.76) / 0.24;
            reactEmerge = 1 - d * d;
            rearExtra = Math.round(reactEmerge * 8);
        }
    }

    const curInCenterUI = koiMizuchiRoam.x > pw * 0.27 && koiMizuchiRoam.x < pw * 0.73 && koiMizuchiRoam.y < ph * 0.82;
    const safeToEmerge = koiMizuchiRoam.y >= Math.round(ph * 0.23) && !curInCenterUI;
    const emerge = Math.max(safeToEmerge ? baseEmerge : 0, reactEmerge);

    const dt = koiMizuchiRoam.lastTime ? Math.max(0, Math.min(80, time - koiMizuchiRoam.lastTime)) : 16;
    koiMizuchiRoam.lastTime = time;
    const targetWp = waypoints[koiMizuchiRoam.wpIdx] || waypoints[1];
    koiMizuchiRoam.targetX = targetWp.x;
    koiMizuchiRoam.targetY = targetWp.y;
    const dxToT = koiMizuchiRoam.targetX - koiMizuchiRoam.x;
    const dyToT = koiMizuchiRoam.targetY - koiMizuchiRoam.y;
    const distToT = Math.hypot(dxToT, dyToT);
    if (distToT < 16) {
        koiMizuchiRoam.wpIdx = (koiMizuchiRoam.wpIdx + koiMizuchiRoam.loopDir + waypoints.length) % waypoints.length;
        const nextWp = waypoints[koiMizuchiRoam.wpIdx];
        koiMizuchiRoam.targetX = nextWp.x;
        koiMizuchiRoam.targetY = nextWp.y;
    } else if (dt > 0) {
        const moveSpeed = 0.025 * (1 - emerge * 0.85);
        koiMizuchiRoam.vx = (dxToT / distToT) * moveSpeed;
        koiMizuchiRoam.vy = (dyToT / distToT) * moveSpeed;
        koiMizuchiRoam.x = Math.max(64, Math.min(pw - 90, koiMizuchiRoam.x + koiMizuchiRoam.vx * dt));
        koiMizuchiRoam.y = Math.max(58, Math.min(ph - 14, koiMizuchiRoam.y + koiMizuchiRoam.vy * dt));
        if (Math.abs(koiMizuchiRoam.vx) > 0.002) {
            koiMizuchiRoam.dir = koiMizuchiRoam.vx >= 0 ? 1 : -1;
        }
    }

    const nessX = Math.round(koiMizuchiRoam.x);
    const nessY = Math.round(koiMizuchiRoam.y);
    const dir = koiMizuchiRoam.dir;
    const subGlide = Math.sin(time * 0.0024) * 3.2;

    const coils = [
        { ox: -10, oy: 6, w: 22, h: 6, a: 0.34, s: 1.0 },
        { ox: -30, oy: 10, w: 28, h: 7, a: 0.40, s: 0.65 },
        { ox: -52, oy: 8, w: 22, h: 5, a: 0.28, s: -0.5 },
        { ox: -70, oy: 6, w: 14, h: 3, a: 0.20, s: 0.3 },
    ];
    for (let i = 0; i < coils.length; i++) {
        const c = coils[i];
        const cx = Math.round(nessX + dir * c.ox - c.w * 0.5 + subGlide * c.s);
        pRect(cx, nessY + c.oy, c.w, c.h, `rgba(2, 16, 22, ${c.a})`);
        if (i < 2) pRect(cx + 4, nessY + c.oy + 1, c.w - 8, 1, 'rgba(45, 212, 191, 0.14)');
    }

    if (emerge < 0.05 && ((time % 3200) < 1400)) {
        const bStep = ((time % 3200) / 1400);
        pRect(nessX + dir * 4, Math.round(nessY - 2 - bStep * 6), 2, 2, 'rgba(186, 238, 245, 0.52)');
        pRect(nessX - dir * 12, Math.round(nessY + 2 - bStep * 5), 2, 1, 'rgba(186, 238, 245, 0.38)');
        pRect(nessX - dir * 6, nessY, 16, 1, 'rgba(76, 184, 164, 0.26)');
    }

    if (emerge > 0.02) {
        const drawAboveWater = (x, y, w, h, col) => {
            if (y >= nessY || h <= 0) return;
            pRect(x, y, w, Math.min(h, nessY - y), col);
        };
        const colDeep = isLightMode ? '#052021' : '#031217';
        const colDark = isLightMode ? '#0b3b3a' : '#08262e';
        const colMid = isLightMode ? '#155e57' : '#10454c';
        const colRim = react ? '#7af2de' : (isLightMode ? '#4cb8a4' : '#3fb5b0');
        const colBelly = isLightMode ? '#9cd4c4' : '#76b8ba';

        const headBob = emerge > 0.85 && Math.sin(time * 0.0022) > 0.4 ? -1 : 0;
        const liftY = Math.round(emerge * (38 + rearExtra));
        const headBaseY = nessY + 8 - liftY + headBob;
        const blinkNess = !react && (time % 6300) > 6100;

        if (emerge > 0.24) {
            const humpRise = Math.round(((emerge - 0.24) / 0.76) * (10 + Math.round(rearExtra * 0.4)));
            const humpX = nessX - dir * 32;
            for (let dy = 0; dy <= humpRise; dy++) {
                const t = dy / Math.max(1, humpRise);
                const hw = Math.round(13 * Math.sin(Math.min(1, t * 0.85 + 0.15) * Math.PI * 0.5) + 3);
                const py = nessY - humpRise + dy;
                drawAboveWater(humpX - hw, py, hw * 2, 1, colDeep);
                drawAboveWater(humpX - hw + 2, py, Math.max(2, hw * 2 - 4), 1, dy < 3 ? colMid : colDark);
            }
            drawAboveWater(humpX - 5, nessY - humpRise - 2, 3, 2, colRim);
            drawAboveWater(humpX, nessY - humpRise - 3, 3, 3, colRim);
            drawAboveWater(humpX + 5, nessY - humpRise - 2, 2, 2, colRim);
            pRect(humpX - 15, nessY, 30, 2, 'rgba(224, 247, 250, 0.54)');
        }

        const neckH = Math.max(8, nessY - headBaseY + 2);
        for (let dy = 0; dy <= neckH; dy++) {
            const py = headBaseY + dy;
            if (py >= nessY) break;
            const prog = dy / Math.max(1, neckH);
            const curveX = nessX - dir * Math.round(Math.sin((1 - prog) * Math.PI * 0.88) * 6.5);
            const thick = Math.round(8 + prog * 5);
            const halfW = Math.floor(thick * 0.5);
            drawAboveWater(curveX - halfW, py, thick, 1, colDeep);
            drawAboveWater(curveX - halfW + 1, py, Math.max(3, thick - 2), 1, colDark);
            drawAboveWater(curveX - halfW + (dir > 0 ? 2 : 1), py, Math.max(2, thick - 5), 1, colMid);
            const bellyX = dir > 0 ? curveX + halfW - 2 : curveX - halfW + 1;
            drawAboveWater(bellyX, py, 1, 1, colBelly);
            if (dy % 4 === 0 && py < nessY - 2) {
                const finLen = 3 + ((dy / 4) % 2);
                const finX = dir > 0 ? curveX - halfW - finLen : curveX + halfW;
                drawAboveWater(finX, py, finLen, 2, colRim);
            }
        }

        const headPose = react ? 'roar' : (blinkNess ? 'blink' : 'normal');
        const headImg = getBakedMizuchiHead(headPose, isLightMode, Boolean(react), dir < 0);
        const drawHeadX = dir >= 0 ? nessX - 10 : nessX - 18;
        const drawHeadY = headBaseY - 12;
        const visH = Math.min(headImg.height, nessY - drawHeadY);
        if (visH > 0) {
            ctx.drawImage(headImg, 0, 0, headImg.width, visH, drawHeadX, drawHeadY, headImg.width, visH);
        }

        const dropOff = Math.floor((time * 0.015) % 10);
        drawAboveWater(nessX + dir * 11, headBaseY + dropOff, 1, 2, 'rgba(186, 246, 238, 0.78)');

        const surfHalf = Math.round(13 + emerge * 8 + (react ? 6 : 0));
        pRect(nessX - surfHalf, nessY, surfHalf * 2, 2, 'rgba(224, 247, 250, 0.68)');
        pRect(nessX - surfHalf - 7, nessY + 3, (surfHalf + 7) * 2, 1, 'rgba(76, 184, 164, 0.40)');
        pRect(nessX - surfHalf - 12, nessY + 6, (surfHalf + 12) * 2, 1, 'rgba(186, 238, 245, 0.25)');
        if (react && react.progress < 0.74) {
            const shockR = Math.round(surfHalf + react.progress * 42);
            const shockA = ((1 - react.progress / 0.74) * 0.56).toFixed(2);
            pRect(nessX - shockR, nessY + 2, shockR * 2, 1, `rgba(122, 242, 222, ${shockA})`);
        }
    }

    if (registerHitboxFn) {
        registerHitboxFn(
            'koi_loch_ness',
            Math.min(nessX - 42, nessX - dir * 56),
            nessY - (emerge > 0.04 ? 56 : 12),
            Math.max(nessX + 42, nessX + dir * 26),
            nessY + 22,
            3
        );
    }

    // -------------------------------------------------------------------------
    // 2. HAND-CRAFTED ZEN POND TERRAPIN ON MOSS-DRAPED BOULDER (koi_terrapin!)
    // -------------------------------------------------------------------------
    const rockX = pw >= 400 ? Math.min(Math.round(pw * 0.75), pw - 152) : Math.round(pw * 0.75);
    const rockY = ph - 7;
    const pal = isLightMode ? KOI_PALETTES.day : KOI_PALETTES.night;

    pRect(rockX - 20, rockY + 1, 40, 6, 'rgba(2, 10, 16, 0.50)');
    pRect(rockX - 18, rockY - 4, 36, 11, pal.stone[0]);
    pRect(rockX - 16, rockY - 6, 32, 8, pal.stone[1]);
    pRect(rockX - 14, rockY - 7, 27, 4, pal.stone[2]);
    pRect(rockX - 12, rockY - 8, 22, 2, pal.stone[3]);
    pRect(rockX - 13, rockY - 8, 19, 2, pal.moss[2]);
    pRect(rockX - 10, rockY - 9, 13, 2, pal.moss[3]);
    pRect(rockX - 6, rockY - 9, 7, 1, pal.moss[4]);

    const reedSway = Math.round(Math.sin(time * 0.002) * 1.1);
    pRect(rockX + 13, rockY - 11, 2, 8, pal.moss[1]);
    pRect(rockX + 13 + reedSway, rockY - 13, 1, 4, pal.moss[3]);
    pRect(rockX + 16, rockY - 9, 2, 6, pal.moss[2]);

    const terrReact = getReactionFn ? getReactionFn('koi_terrapin', time) : null;
    let tx = rockX;
    let ty = rockY;
    let tDir = -1;
    let swimPose = 'idle';

    if (terrReact) {
        const tp = terrReact.progress;
        if (tp < 0.14) {
            const u = tp / 0.14;
            tx = rockX - Math.round(u * 8);
            ty = rockY - Math.round(Math.sin(u * Math.PI) * 5);
            swimPose = 'swim_0';
            pRect(rockX - 20, rockY + 1, 22, 1, 'rgba(224, 247, 250, 0.78)');
            pRect(rockX - 15, rockY - 3, 2, 2, '#e6f7ff');
            pRect(rockX - 11, rockY - 2, 2, 1, '#e6f7ff');
        } else if (tp < 0.86) {
            const u = (tp - 0.14) / 0.72;
            tx = rockX - 8 - Math.round(Math.sin(u * Math.PI) * 30);
            ty = rockY - Math.round(Math.sin(u * Math.PI) * 22) - Math.round(Math.sin(u * Math.PI * 2) * 5);
            tDir = Math.cos(u * Math.PI) >= 0 ? -1 : 1;
            swimPose = (Math.floor(u * 14) & 1) === 0 ? 'swim_0' : 'swim_1';
            pRect(tx - tDir * 13, ty - 2, 2, 2, 'rgba(224, 247, 250, 0.72)');
            pRect(tx - tDir * 18, ty - 4, 1, 1, 'rgba(224, 247, 250, 0.55)');
            pRect(tx - 14, ty + 3, 28, 1, 'rgba(76, 184, 164, 0.42)');
        } else {
            const u = (tp - 0.86) / 0.14;
            tx = Math.round(rockX - 8 * (1 - u));
            ty = rockY - Math.round(Math.sin(u * Math.PI) * 4);
            tDir = 1;
            swimPose = 'look';
        }
    } else {
        const blinkTu = (time % 5400) > 5220;
        const lookPhase = (time % 14000) / 14000;
        swimPose = blinkTu ? 'blink' : ((lookPhase > 0.55 && lookPhase < 0.78) ? 'look' : 'idle');
    }

    pRect(tx - 12, ty - 6, 24, 3, 'rgba(2, 10, 14, 0.36)');
    const terrImg = getBakedTerrapinFrame(swimPose, isLightMode, tDir >= 0);
    ctx.drawImage(terrImg, tx - 19, ty - 19);

    if (registerHitboxFn) {
        registerHitboxFn('koi_terrapin', tx - 20, ty - 24, rockX + 20, rockY + 8, 2);
    }
}
