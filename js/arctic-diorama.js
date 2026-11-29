import { canvas, ctx, pw, ph, pRect } from './07-habitat-state.js';
import { isLightMode } from './01-core-ui.js';
import { getGroundY } from './habitat-geometry.js';
import { getArcticLedges } from './arctic-geometry.js';
import { getLiveWeatherState } from './03-weather.js';
import { hash2i } from './pixel-shaders.js';

/* ARCTIC AURORA DIORAMA (arc_v4) — Studio-Grade Half-Frozen Scandinavian Fjord Sanctuary & Toggleable Christmas Wonderland
   - Artistic Philosophy (matching Meadow, Botanical & Rainforest masterpiece standard):
       1. Subtle, Poetic Aurora Borealis: ONE delicate, airy gossamer silk curtain arcing softly across an open
          starry polar night sky (stars visible right through it — ZERO heavy opaque neon bars!).
       2. Full-Width Half-Frozen Arctic Fjord River (`y = 0.822 * ph .. ph`):
          * Live rippling vertical mirror reflections of sky, Aurora, peaks, cabin, campfire/tree & wildlife!
          * Sculpted 3D shoreline shelf ice jutting organically from left & right icy banks with cyan ice edges
          * 4 sculpted pixel ice floes drifting & bobbing gently down the open reflective cold-water current!
       3. Hand-Crafted Pixel-Art Wildlife (NO blobby capsules, NO harsh black border boxes!):
          * Living Patrolling Polar Bear (`64x48px`, ASCII pixel-matrix torso + 2-segment articulated heavy legs,
            8-frame smooth walk, snow-sniff, fur-shake, frost breath & 5-stage upright roar on click!)
          * Living Walking Wild Arctic Caribou (Normal Mode, `62x54px`, articulated slender 2-segment legs,
            shaggy snowy winter neck mane, sweeping ivory antlers, 8-frame stroll, grazing & graceful leap!)
          * Hand-Crafted Pixel-Matrix Arctic Hare (sitting, ear-twitching & crisp leaping sprite!)
       4. Equal Depth for Normal Mode (Sami Lavvu Tent + Sled, Carved Norse Runestone, Roaring Campfire + Log Bench,
          Walking Caribou, Hooded Trail Lantern, Cabin with Skis) AND Christmas Mode (Santa Sleigh + 4 Reindeer,
          Monumental Christmas Tree + Gifts, Natural-Shaded Snowman, 3 Lively Moving Elves, 3 Candy Canes, Cabin Lights)! */

// ============================================================================
// BÖLÜM BAŞI: HIZLI UINT32ARRAY MOTORU, MATRİS DAMGACI & LRU ÖNBELLEK
// ============================================================================

const ARC_NOISE_SIZE = 256;
const ARC_NOISE_MASK = ARC_NOISE_SIZE - 1;
const ARC_NOISE_LUT = new Float32Array(ARC_NOISE_SIZE * ARC_NOISE_SIZE);
for (let ny = 0; ny < ARC_NOISE_SIZE; ny++) {
    for (let nx = 0; nx < ARC_NOISE_SIZE; nx++) {
        ARC_NOISE_LUT[(ny << 8) | nx] = hash2i(nx * 17 + 23, ny * 29 + 41);
    }
}

function arcFastNoise(x, y) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const x0 = xi & ARC_NOISE_MASK;
    const y0 = yi & ARC_NOISE_MASK;
    const x1 = (x0 + 1) & ARC_NOISE_MASK;
    const y1 = (y0 + 1) & ARC_NOISE_MASK;
    const r0 = y0 << 8;
    const r1 = y1 << 8;
    const n00 = ARC_NOISE_LUT[r0 | x0];
    const n10 = ARC_NOISE_LUT[r0 | x1];
    const n01 = ARC_NOISE_LUT[r1 | x0];
    const n11 = ARC_NOISE_LUT[r1 | x1];
    return (n00 + (n10 - n00) * u) * (1 - v) + (n01 + (n11 - n01) * u) * v;
}

function arcFastFbm(x, y) {
    return (
        arcFastNoise(x, y) * 0.5714 +
        arcFastNoise(x * 2.04 + 17.3, y * 2.04 + 29.1) * 0.2857 +
        arcFastNoise(x * 4.08 + 37.9, y * 4.08 + 13.7) * 0.1429
    );
}

function arcRandInt(a, b, mod) {
    return Math.floor(hash2i(a * 19 + 7, b * 31 + 13) * mod) % mod;
}

function arcHexToU32(hex, alpha = 255) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return ((alpha & 255) << 24) | (b << 16) | (g << 8) | r;
}

function arcRampToU32(arr) {
    const out = new Uint32Array(arr.length);
    for (let i = 0; i < arr.length; i++) out[i] = arcHexToU32(arr[i]);
    return out;
}

function arcRgbaToU32(r, g, b, aFloat) {
    const aa = Math.max(0, Math.min(255, Math.round(aFloat * 255)));
    return (aa << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255);
}

function arcCreateSurface(w, h) {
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
                    data[row + px] = arcRgbaToU32(sr, sg, sb, sa);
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

function arcStampMatrix(surf, rows, ox, oy, cmap) {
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

function arcLruGet(map, key) {
    if (!map.has(key)) return undefined;
    const val = map.get(key);
    map.delete(key);
    map.set(key, val);
    return val;
}

function arcLruSet(map, key, val, maxEntries) {
    if (map.has(key)) map.delete(key);
    map.set(key, val);
    while (map.size > maxEntries) {
        const oldest = map.keys().next().value;
        map.delete(oldest);
    }
}

function arcPaintDisk(surf, cx, cy, rx, ry, colU32) {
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

function arcPaintCapsule(surf, x0, y0, x1, y1, rStart, rEnd, colU32) {
    const dist = Math.max(1, Math.hypot(x1 - x0, y1 - y0));
    const steps = Math.ceil(dist * 1.9);
    for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = x0 + (x1 - x0) * t;
        const y = y0 + (y1 - y0) * t;
        const r = rStart + (rEnd - rStart) * t;
        arcPaintDisk(surf, x, y, r, r, colU32);
    }
}

function arcFlipSurfaceH(surf) {
    const out = arcCreateSurface(surf.w, surf.h);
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
// BÖLÜM BAŞI: İSKANDİNAV KUTUP PALETLERİ, SU SEVİYESİ & HAVA DURUMU
// ============================================================================

export function getArcticWaterlineY(height = ph) {
    return Math.round(height * 0.822);
}

export const ARCTIC_PALETTE = Object.freeze({
    day: {
        skyClear: ['#355580', '#547aa3', '#7f9fc2', '#bcc5d6', '#ebd1c3'],
        skyPartly: ['#3b597d', '#5b7d9e', '#849fb8', '#bdc6d4', '#e3d0c8'],
        skyOvercast: ['#475c75', '#647b94', '#869bb0', '#adbcc9', '#cfd9e0'],
        skySnow: ['#3f556e', '#5a728c', '#7a91a8', '#a0b2c4', '#c2d0db'],
        farPeakLit: ['#7896b5', '#9ab4cf', '#dce8f2'],
        farPeakShade: ['#4e6a8c', '#6380a3', '#7d9ab8'],
        midPeakLit: ['#526f91', '#7492b3', '#cde0f0'],
        midPeakShade: ['#2d4563', '#3e597a', '#537294'],
        rock: ['#1d2c42', '#2b405c', '#3b5575', '#506d91', '#6f8eb3'],
        iceVein: ['#56a8d4', '#8ad0f0', '#d8f1fc'],
        snow: ['#7c9ec2', '#a8c6e0', '#cfe2f2', '#ecf4fc', '#ffffff'],
        pine: ['#0e242c', '#183d42', '#245759', '#36756e', '#529688'],
        wood: ['#2b1710', '#4a291c', '#6e3f2a', '#945a3d', '#bd7e59'],
        waterDeep: '#184461',
        iceShelf: ['#3e84ab', '#7dc3e6', '#c5e7fa', '#eef8ff'],
        taigaFar: ['#3f5c7d', '#547394', '#88a8c4'],
    },
    night: {
        skyClear: ['#030714', '#061124', '#0b1d38', '#112c4d', '#183d61'],
        skyPartly: ['#040917', '#081326', '#0d203b', '#143050', '#1c4263'],
        skyOvercast: ['#060c1a', '#0b1629', '#122238', '#1b304a', '#24405e'],
        skySnow: ['#050b17', '#0a1526', '#102036', '#182e48', '#203e5c'],
        farPeakLit: ['#214566', '#336485', '#68a6bd'],
        farPeakShade: ['#0b1930', '#122642', '#1b3657'],
        midPeakLit: ['#1a3857', '#2b5475', '#5894ad'],
        midPeakShade: ['#091529', '#11233d', '#193254'],
        rock: ['#0d1729', '#16253d', '#223757', '#324d73', '#496b94'],
        iceVein: ['#14779e', '#38b7d9', '#9ce8fa'],
        snow: ['#2c4a73', '#4b739e', '#78a5cc', '#b8dcf2', '#e8f6ff'],
        pine: ['#06131c', '#0b232e', '#143945', '#21535e', '#367a7e'],
        wood: ['#1a0f14', '#301d21', '#4d2f2f', '#6e4742', '#94675c'],
        waterDeep: '#061826',
        iceShelf: ['#144c6e', '#2d82ab', '#79c2e3', '#cfeefa'],
        taigaFar: ['#0c1d33', '#152d4a', '#2b5275'],
    },
});

const ARC_PAL_U32 = { day: {}, night: {} };
['day', 'night'].forEach((k) => {
    const p = ARCTIC_PALETTE[k];
    ARC_PAL_U32[k] = {
        farPeakLit: arcRampToU32(p.farPeakLit),
        farPeakShade: arcRampToU32(p.farPeakShade),
        midPeakLit: arcRampToU32(p.midPeakLit),
        midPeakShade: arcRampToU32(p.midPeakShade),
        rock: arcRampToU32(p.rock),
        iceVein: arcRampToU32(p.iceVein),
        snow: arcRampToU32(p.snow),
        pine: arcRampToU32(p.pine),
        wood: arcRampToU32(p.wood),
        waterDeep: arcHexToU32(p.waterDeep),
        iceShelf: arcRampToU32(p.iceShelf),
        taigaFar: arcRampToU32(p.taigaFar),
    };
});

export function getArcticPalette(light = isLightMode) {
    return light ? ARCTIC_PALETTE.day : ARCTIC_PALETTE.night;
}

export function getArcticWeatherMode() {
    try {
        const wx = getLiveWeatherState();
        if (!wx || !wx.active) return 'clear';
        if (wx.snow > 0.08 || wx.rain > 0.08 || wx.storm) return 'snow';
        if (wx.cloudCover >= 0.72) return 'overcast';
        if (wx.cloudCover >= 0.24) return 'partly';
        return 'clear';
    } catch {
        return 'clear';
    }
}

export function getArcticSkyStops(light = isLightMode, mode = getArcticWeatherMode()) {
    const pal = getArcticPalette(light);
    if (mode === 'snow') return pal.skySnow;
    if (mode === 'overcast') return pal.skyOvercast;
    if (mode === 'partly') return pal.skyPartly;
    return pal.skyClear;
}

export function getArcticWind(x, time) {
    const mode = getArcticWeatherMode();
    const gust = mode === 'snow' ? 1.55 : (mode === 'overcast' ? 1.12 : 0.80);
    return (Math.sin(time * 0.0012 + x * 0.015) * 0.7 + Math.sin(time * 0.0026 + x * 0.038) * 0.3) * gust;
}

export function isArcticChristmasOn() {
    return typeof window === 'undefined' ? false : window.__weArcticChristmas !== false;
}

// ============================================================================
// BÖLÜM BAŞI: STATİK LOFOTEN DAĞLARI, FALEZLER, KIYI SETİ, ÇAMLAR & KULÜBE
// ============================================================================

const arcStaticLRU = new Map();

function arcPaintFjordRange(surf, width, height, peaks, litRamp, shadeRamp, baseYFn, seed, snowDepth) {
    for (let pIdx = 0; pIdx < peaks.length; pIdx++) {
        const pk = peaks[pIdx];
        const peakX = Math.round(width * pk.cx);
        const peakY = Math.round(height * pk.cy);
        const spanL = Math.round(width * pk.wL);
        const spanR = Math.round(width * pk.wR);
        const x0 = Math.max(0, peakX - spanL);
        const x1 = Math.min(width - 1, peakX + spanR);
        const tilt = pk.tilt || 0.14;
        const pSeed = seed + pIdx * 31;

        for (let x = x0; x <= x1; x++) {
            const isLeft = x <= peakX;
            const span = isLeft ? spanL : spanR;
            const t = Math.abs(x - peakX) / Math.max(1, span);
            const baseY = Math.min(height - 1, baseYFn(x) + 2);
            const shoulder = Math.pow(t, 1.38) * 0.78 + Math.sin(t * Math.PI * 0.5) * 0.22 * t;
            const ridgeWave = Math.sin(t * 5.2 + pIdx * 1.9) * 3.5 * t * (1 - t * 0.5)
                + (arcFastNoise(x * 0.032 + pSeed, 2.4) - 0.5) * 4.8 * (0.25 + t * 0.75);
            const topY = Math.max(8, Math.round(peakY + shoulder * (baseY - peakY) + ridgeWave));
            if (topY >= baseY) continue;

            for (let y = topY; y <= baseY; y++) {
                const dy = y - topY;
                const drop = y - peakY;
                const hFrac = drop / Math.max(1, baseY - peakY);
                const spineWarp = Math.sin(drop * 0.065 + pIdx * 1.4) * 5.5
                    + (arcFastFbm(x * 0.045 + pSeed, y * 0.045 + pSeed * 0.5) - 0.5) * 14.0;
                const spineX = peakX + drop * tilt + spineWarp;
                const isLit = x <= spineX;

                const diagU = (isLit ? (x + y * 0.55) : (x - y * 0.55)) * 0.055;
                const strata = arcFastFbm(diagU + pSeed, y * 0.048 + pIdx * 7);
                const couloir = arcFastFbm((x - y * 0.42) * 0.085 + pSeed, y * 0.035);

                const snowBand = snowDepth * (isLit ? 1.05 : 0.40) * (1 - hFrac * 0.65) + (couloir - 0.46) * 11;
                let col;
                if (dy < Math.max(2, snowBand) && (isLit || dy < 4 + couloir * 4)) {
                    col = isLit ? litRamp[2] : shadeRamp[2];
                } else if (isLit) {
                    col = strata > 0.53 ? litRamp[1] : litRamp[0];
                } else {
                    col = strata > 0.56 ? shadeRamp[1] : shadeRamp[0];
                }
                surf.setPx(x, y, col);
            }
        }
    }
}

function arcPaintDistantTaiga(surf, width, height, valleyY, uPal, light) {
    const tf = uPal.taigaFar;
    const sn = uPal.snow;
    for (let tx = 8; tx < width - 8; tx += 7 + arcRandInt(tx, 19, 5)) {
        const nx = tx / Math.max(1, width);
        const inValleyCenter = nx > 0.34 && nx < 0.66;
        const baseY = valleyY(tx) - 2;
        const h = Math.round((inValleyCenter ? 12 : 16) + arcRandInt(tx, 29, 8));
        const topY = baseY - h;
        for (let y = topY; y <= baseY; y++) {
            const p = (y - topY) / Math.max(1, h);
            const hw = Math.max(1, Math.round(p * (h * 0.25) + Math.sin(y * 1.15) * 0.6));
            surf.fillRect(tx - hw, y, hw * 2 + 1, 1, p < 0.32 ? tf[2] : (p < 0.68 ? tf[1] : tf[0]));
            if (p < 0.52 && (y % 4 === 0)) {
                surf.fillRect(tx - hw, y, Math.max(1, hw), 1, light ? sn[3] : sn[2]);
            }
        }
    }
    const mistRgb = light ? [208, 222, 238] : [44, 96, 134];
    const mistY = Math.round(height * 0.72);
    for (let dy = -12; dy <= 10; dy++) {
        const bell = Math.cos((dy / 13) * Math.PI * 0.5);
        const py = mistY + dy;
        if (py >= 0 && py < height) {
            surf.blendRect(0, py, width, 1, mistRgb[0], mistRgb[1], mistRgb[2], (light ? 0.26 : 0.14) * bell * bell);
        }
    }
}

function arcPaintSnowSpruce(surf, cx, baseY, h, uPal, seed, christmasLights = false) {
    const sn = uPal.snow;
    const pn = uPal.pine;
    const wd = uPal.wood;

    surf.blendRect(cx - Math.round(h * 0.28), baseY - 1, Math.round(h * 0.56), 3, 6, 14, 28, 0.36);
    surf.fillRect(cx - 2, baseY - 9, 4, 10, wd[0]);
    surf.fillRect(cx - 1, baseY - 9, 2, 9, wd[2]);
    arcPaintDisk(surf, cx, baseY - 1, Math.max(4, Math.round(h * 0.16)), 2.2, sn[3]);
    arcPaintDisk(surf, cx - 1, baseY - 2, Math.max(3, Math.round(h * 0.12)), 1.4, sn[4]);

    const tiers = Math.max(5, Math.round(h / 7.2));
    for (let t = 0; t < tiers; t++) {
        const prog = t / Math.max(1, tiers - 1);
        const tierBotY = baseY - 5 - Math.round(prog * (h - 10));
        const tierH = Math.max(5, Math.round((h / tiers) * 1.65));
        const maxW = Math.max(3, Math.round(2.5 + Math.pow(1 - prog * 0.84, 1.05) * (h * 0.30)));

        for (let dy = 0; dy < tierH; dy++) {
            const ry = dy / Math.max(1, tierH - 1);
            const py = tierBotY - tierH + dy;
            const halfW = Math.max(1, Math.round(Math.pow(ry, 0.85) * maxW));
            for (let dx = -halfW; dx <= halfW; dx++) {
                const n = arcFastNoise((cx + dx + seed) * 0.35, (py + t * 5) * 0.35);
                if (dy === tierH - 1 && ((Math.abs(dx) + t) % 3 === 1) && Math.abs(dx) > 1) continue;
                const sideLight = -dx / Math.max(1, halfW);
                const snowDepth = 1.5 + n * 2.0 + (sideLight > 0 ? 0.7 : -0.3);
                let col;
                if (dy < snowDepth) {
                    if (dy <= 1 && sideLight >= -0.2) col = sn[4];
                    else if (dy <= 2 || sideLight > 0.1) col = sn[3];
                    else col = sn[2];
                } else if (dy < snowDepth + 1.0) {
                    col = sn[1];
                } else {
                    const pVal = sideLight * 0.52 + (n - 0.5) * 0.58 - (ry > 0.82 ? 0.32 : 0);
                    const pi = Math.max(0, Math.min(4, Math.floor((pVal + 0.55) * 3.8)));
                    col = pn[pi];
                }
                surf.setPx(cx + dx, py, col);
            }
        }
        if (christmasLights && t > 0 && t < tiers - 1 && maxW >= 5) {
            const bCol = arcHexToU32(t % 2 === 0 ? '#fde047' : '#ef4444');
            surf.setPx(cx - Math.round(maxW * 0.55), tierBotY - 2, bCol);
            surf.setPx(cx + Math.round(maxW * 0.50), tierBotY - 1, arcHexToU32(t % 2 === 0 ? '#38bdf8' : '#fde047'));
        }
    }
    surf.fillRect(cx, baseY - h - 2, 1, 3, sn[4]);
    surf.setPx(cx - 1, baseY - h, sn[3]);
}

function arcPaintGlacialCliffMassif(surf, ledge, width, height, attachSide, uPal, waterlineY) {
    const rk = uPal.rock;
    const sn = uPal.snow;
    const iv = uPal.iceVein;
    const seed = 700 + ledge.id * 37;
    const flare = 14;
    const spanX1 = attachSide === 'left' ? 0 : Math.max(0, ledge.x1 - flare);
    const spanX2 = attachSide === 'right' ? width - 1 : Math.min(width - 1, ledge.x2 + flare);

    for (let x = spanX1; x <= spanX2; x++) {
        const clampedX = Math.max(ledge.x1, Math.min(ledge.x2, x));
        const ly = ledge.yFn(clampedX);
        const valleyY = getGroundY(x, 'arctic-tundra', width, height);
        const hSpan = Math.max(12, valleyY - ly + 4);

        let topY = ly;
        if (attachSide !== 'left' && x < ledge.x1) {
            const outT = (ledge.x1 - x) / Math.max(1, flare);
            topY = Math.round(ly + Math.pow(outT, 1.18) * hSpan * 0.94);
        } else if (attachSide !== 'right' && x > ledge.x2) {
            const outT = (x - ledge.x2) / Math.max(1, flare);
            topY = Math.round(ly + Math.pow(outT, 1.18) * hSpan * 0.94);
        }
        const botY = Math.min(waterlineY - 1, valleyY + 3);
        if (topY >= botY) continue;

        const nx = (x - spanX1) / Math.max(1, spanX2 - spanX1);
        for (let y = topY; y <= botY; y++) {
            const dy = y - topY;
            const ny = dy / Math.max(1, botY - topY);
            const warp = (arcFastFbm(x * 0.045 + seed, y * 0.045 + seed * 0.4) - 0.5) * 8.0;
            const planeA = Math.sin((x * 0.085 + y * 0.13 + warp) * 0.78 + seed);
            const planeB = Math.cos((x * 0.105 - y * 0.095 + warp * 0.6) * 0.80 + seed * 1.3);
            const ridge = planeA * 0.58 + planeB * 0.42;
            const crevice = arcFastFbm((x + ledge.id * 17) * 0.14, y * 0.08);

            let col;
            if (crevice > 0.84 && ridge > 0.25 && dy > 10 && y < botY - 8) {
                col = crevice > 0.88 ? iv[1] : iv[0];
            } else {
                const lit = 0.46 + ridge * 0.28 - (nx - 0.35) * 0.18 - ny * 0.20;
                let ci = ridge < -0.74 ? 0 : (lit > 0.66 ? 4 : (lit > 0.49 ? 3 : (lit > 0.33 ? 2 : 1)));
                if (dy < 5) ci = Math.min(ci, 1);
                if (dy < 2) ci = 0;
                col = rk[ci];
            }
            surf.setPx(x, y, col);
        }

        const driftH = 3 + Math.round(arcFastNoise(x * 0.14 + seed, 5.2) * 3.0);
        for (let d = 0; d < driftH; d++) {
            const py = valleyY + 1 - d;
            if (py >= topY + 4 && py < waterlineY) {
                surf.setPx(x, py, d === driftH - 1 ? sn[4] : (d >= driftH - 2 ? sn[3] : sn[2]));
            }
        }
    }

    for (let x = Math.max(0, ledge.x1 - 2); x <= Math.min(width - 1, ledge.x2 + 2); x++) {
        const clampedX = Math.max(ledge.x1, Math.min(ledge.x2, x));
        const ly = ledge.yFn(clampedX);
        const edgeFade = Math.min(x - (ledge.x1 - 2), (ledge.x2 + 2) - x);
        const overhang = 2 + Math.round(arcFastNoise(x * 0.24 + seed, 3.1) * 2.2);
        surf.fillRect(x, ly - 2, 1, 2, sn[4]);
        surf.fillRect(x, ly, 1, 2, sn[3]);
        surf.fillRect(x, ly + 2, 1, overhang, sn[1]);
        surf.setPx(x, ly + 2 + overhang, sn[0]);

        if (edgeFade > 6 && arcFastNoise(x * 0.38 + seed, 7.3) > 0.77 && (x % 4 === 0)) {
            const icLen = 3 + arcRandInt(x, seed, 4);
            for (let iy = 1; iy <= icLen; iy++) {
                surf.setPx(x, ly + 2 + overhang + iy, iy <= 2 ? iv[2] : (iy < icLen ? iv[1] : iv[0]));
            }
        }
    }
}

function arcPaintNordicCabin(surf, cabX, cabY, uPal, light, christmas) {
    const rk = uPal.rock;
    const wd = uPal.wood;
    const sn = uPal.snow;
    const iv = uPal.iceVein;

    surf.blendRect(cabX - 23, cabY - 1, 47, 3, 5, 12, 26, 0.42);
    surf.fillRect(cabX - 19, cabY - 4, 38, 4, rk[0]);
    for (let sx = cabX - 18; sx <= cabX + 14; sx += 5) {
        surf.fillRect(sx, cabY - 4, 4, 3, rk[2]);
        surf.fillRect(sx, cabY - 4, 2, 1, rk[4]);
    }

    const chX = cabX + 9;
    surf.fillRect(chX, cabY - 34, 7, 18, rk[0]);
    surf.fillRect(chX + 1, cabY - 34, 5, 17, rk[2]);
    surf.fillRect(chX + 1, cabY - 34, 2, 17, rk[3]);
    surf.fillRect(chX - 1, cabY - 35, 9, 2, rk[3]);
    surf.fillRect(chX, cabY - 36, 7, 1, sn[4]);

    surf.fillRect(cabX - 18, cabY - 19, 36, 15, wd[0]);
    for (let ly = cabY - 18; ly < cabY - 4; ly += 2) {
        surf.fillRect(cabX - 17, ly, 34, 1, wd[2]);
        surf.fillRect(cabX - 16, ly, 22, 1, wd[3]);
        surf.fillRect(cabX - 20, ly, 3, 2, wd[1]);
        surf.setPx(cabX - 19, ly, wd[4]);
        surf.fillRect(cabX + 17, ly, 3, 2, wd[0]);
        surf.setPx(cabX + 18, ly, wd[3]);
    }

    for (let g = 1; g <= 13; g++) {
        const gw = Math.max(1, 18 - Math.floor(g * 1.38));
        surf.fillRect(cabX - gw, cabY - 19 - g, gw * 2, 1, g % 2 === 0 ? wd[2] : wd[1]);
    }
    surf.fillRect(cabX - 3, cabY - 26, 6, 5, wd[0]);
    surf.fillRect(cabX - 2, cabY - 25, 4, 3, arcHexToU32('#fbbf24'));
    surf.fillRect(cabX - 1, cabY - 25, 2, 2, arcHexToU32('#fef08a'));

    surf.fillRect(cabX - 12, cabY - 15, 7, 11, wd[0]);
    surf.fillRect(cabX - 11, cabY - 14, 5, 10, wd[1]);
    surf.fillRect(cabX - 11, cabY - 14, 2, 10, wd[2]);
    surf.setPx(cabX - 8, cabY - 9, arcHexToU32('#facc15'));

    if (christmas) {
        surf.fillRect(cabX - 11, cabY - 13, 5, 5, arcHexToU32('#15803d'));
        surf.setPx(cabX - 9, cabY - 11, wd[1]);
        surf.setPx(cabX - 11, cabY - 13, arcHexToU32('#22c55e'));
        surf.fillRect(cabX - 10, cabY - 14, 3, 1, arcHexToU32('#ef4444'));
    } else {
        surf.fillRect(cabX - 16, cabY - 15, 1, 11, wd[4]);
        surf.fillRect(cabX - 15, cabY - 14, 1, 10, arcHexToU32('#dc2626'));
        surf.setPx(cabX - 17, cabY - 16, wd[4]);
        surf.setPx(cabX - 16, cabY - 16, arcHexToU32('#f87171'));
    }

    surf.fillRect(cabX - 2, cabY - 16, 14, 9, wd[0]);
    surf.fillRect(cabX - 1, cabY - 15, 12, 7, arcHexToU32('#f59e0b'));
    surf.fillRect(cabX, cabY - 14, 10, 5, arcHexToU32('#fef08a'));
    surf.fillRect(cabX + 3, cabY - 15, 1, 7, wd[0]);
    surf.fillRect(cabX + 7, cabY - 15, 1, 7, wd[0]);
    surf.fillRect(cabX - 1, cabY - 11, 12, 1, wd[0]);
    surf.fillRect(cabX - 3, cabY - 7, 16, 2, sn[4]);

    for (let row = 0; row < 2; row++) {
        for (let log = 0; log < 3; log++) {
            const lx = cabX + 13 + log * 2;
            const ly = cabY - 6 - row * 2;
            surf.fillRect(lx, ly, 2, 2, wd[0]);
            surf.setPx(lx, ly, wd[4]);
        }
    }

    for (let r = 0; r <= 16; r++) {
        const halfW = 24 - Math.round(r * 1.48);
        if (halfW < 0) break;
        const ry = cabY - 18 - r;
        surf.fillRect(cabX - halfW - 1, ry + 1, (halfW + 1) * 2, 2, wd[0]);
        surf.fillRect(cabX - halfW, ry - 2, halfW * 2 + 1, 3, sn[3]);
        surf.fillRect(cabX - halfW, ry - 3, Math.max(2, halfW + 1), 2, sn[4]);
        if (r === 0) {
            for (let ex = cabX - halfW; ex <= cabX + halfW; ex += 4) {
                surf.fillRect(ex, ry + 2, 1, 3, iv[2]);
                surf.setPx(ex, ry + 5, iv[1]);
            }
        }
    }
    surf.fillRect(cabX - 2, cabY - 36, 5, 2, sn[4]);
}

/**
 * Monumental Ancient Great Nordic Spruce (`~86px` tall, centered at `x = 0.50 * width`)!
 * Built with the EXACT SAME lush scalloped snow-draped drooping-bough pixel craft as `arcPaintSnowSpruce`,
 * bridging the central mountain valley gap majestically in BOTH modes:
 *  - Normal Mode: Ancient Sentinel Nordic Spruce on a snow-draped granite knoll with two carved stone lanterns.
 *  - Christmas Mode: That EXACT SAME monumental snow-laden spruce transformed into a Grand Scandinavian Christmas Tree
 *    with woven curved golden garlands & richly shaded 3D jewel glass baubles tucked naturally among snowy boughs!
 */
function arcPaintGreatArcticSpruce(surf, cx, baseY, h, uPal, christmas) {
    const sn = uPal.snow;
    const pn = uPal.pine;
    const wd = uPal.wood;
    const rk = uPal.rock;
    const seed = 521;

    // Grounded snow-draped granite root knoll & soft cast shadow
    surf.blendRect(cx - 28, baseY - 2, 57, 4, 5, 12, 26, 0.42);
    arcPaintDisk(surf, cx - 14, baseY - 1, 8, 3.2, rk[1]);
    arcPaintDisk(surf, cx - 15, baseY - 2, 6, 2.0, sn[3]);
    arcPaintDisk(surf, cx + 15, baseY - 1, 7, 3.0, rk[1]);
    arcPaintDisk(surf, cx + 14, baseY - 2, 5, 1.8, sn[3]);

    // Thick gnarled Nordic cedar trunk with spreading root flares
    surf.fillRect(cx - 4, baseY - 15, 9, 16, wd[0]);
    surf.fillRect(cx - 3, baseY - 15, 5, 15, wd[2]);
    surf.fillRect(cx - 2, baseY - 15, 2, 14, wd[3]);
    surf.fillRect(cx - 6, baseY - 3, 13, 3, wd[1]);
    arcPaintDisk(surf, cx, baseY - 1, 12, 3.0, sn[3]);
    arcPaintDisk(surf, cx - 2, baseY - 2, 9, 1.8, sn[4]);

    // 11 lush overlapping scalloped drooping snow-heavy spruce bough tiers!
    const tiers = 11;
    const baubleColors = [
        [arcHexToU32('#991b1b'), arcHexToU32('#ef4444'), arcHexToU32('#fecaca')],
        [arcHexToU32('#1e40af'), arcHexToU32('#38bdf8'), arcHexToU32('#e0f2fe')],
        [arcHexToU32('#b45309'), arcHexToU32('#facc15'), arcHexToU32('#fef9c3')],
        [arcHexToU32('#86198f'), arcHexToU32('#e879f9'), arcHexToU32('#fae8ff')],
    ];
    const goldDark = arcHexToU32('#b45309');
    const goldMid = arcHexToU32('#f59e0b');
    const goldHi = arcHexToU32('#fef08a');

    for (let t = 0; t < tiers; t++) {
        const prog = t / (tiers - 1);
        const tierBotY = baseY - 10 - Math.round(prog * (h - 16));
        const tierH = Math.max(6, Math.round((h / tiers) * 1.82));
        const maxW = Math.max(3, Math.round(3.0 + Math.pow(1 - prog * 0.86, 1.08) * (h * 0.34)));

        for (let dy = 0; dy < tierH; dy++) {
            const ry = dy / Math.max(1, tierH - 1);
            const py = tierBotY - tierH + dy;
            const halfW = Math.max(1, Math.round(Math.pow(ry, 0.82) * maxW));
            for (let dx = -halfW; dx <= halfW; dx++) {
                const n = arcFastNoise((cx + dx + seed) * 0.32, (py + t * 5) * 0.32);
                // Organic drooping pine needle fingers along bottom edge of each tier!
                if (dy === tierH - 1 && ((Math.abs(dx) + t) % 3 === 1) && Math.abs(dx) > 1) continue;
                if (dy === tierH - 2 && ((Math.abs(dx) + t * 2) % 5 === 2) && Math.abs(dx) > halfW - 3) continue;

                const sideLight = -dx / Math.max(1, halfW);
                // Sculpted soft snow pillows draping naturally over upper needles (lighter snow on festive tree so deep pine & ornaments shine!)
                const snowDepth = (christmas ? 1.25 : 1.75) + n * (christmas ? 1.65 : 2.35) + (sideLight > 0 ? 0.65 : -0.35);
                let col;
                if (dy < snowDepth) {
                    if (dy <= 1 && sideLight >= -0.2) col = sn[4];
                    else if (dy <= 2 || sideLight > 0.12) col = sn[3];
                    else col = sn[2];
                } else if (dy < snowDepth + 1.0) {
                    col = sn[1];
                } else {
                    const pVal = sideLight * 0.54 + (n - 0.5) * 0.60 - (ry > 0.80 ? 0.34 : 0);
                    const pi = Math.max(0, Math.min(4, Math.floor((pVal + 0.56) * 3.85)));
                    col = pn[pi];
                }
                surf.setPx(cx + dx, py, col);
            }
        }

        // Christmas Mode: Draped golden bead garlands & shaded 3D glass baubles nestled naturally on the organic spruce boughs!
        if (christmas && t > 0 && t < tiers - 1 && maxW >= 6) {
            const garW = Math.max(3, maxW - 3);
            const garY = tierBotY - 3;
            for (let gx = -garW; gx <= garW; gx++) {
                const u = gx / Math.max(1, garW);
                const sag = Math.round((1 - u * u) * 2.4);
                const gy = garY + sag;
                if ((gx + t) % 2 === 0) {
                    surf.setPx(cx + gx, gy, Math.abs(gx) % 4 === 0 ? goldHi : goldMid);
                    surf.setPx(cx + gx, gy + 1, goldDark);
                }
            }
            // 2–3 richly shaded 3D glass baubles with white specular catchlights per bough tier!
            const count = maxW >= 16 ? 3 : 2;
            for (let b = 0; b < count; b++) {
                const frac = count === 3 ? (b === 0 ? -0.62 : (b === 1 ? 0.04 : 0.62)) : (b === 0 ? -0.52 : 0.50);
                const bx = cx + Math.round(garW * frac);
                const by = garY + (b % 2 === 0 ? 0 : 1);
                const palB = baubleColors[(t * 2 + b) % baubleColors.length];
                surf.fillRect(bx - 1, by - 1, 3, 3, palB[0]);
                surf.fillRect(bx - 1, by - 1, 2, 2, palB[1]);
                surf.setPx(bx - 1, by - 1, palB[2]);
            }
        }
    }

    // Crisp tapered snowy spruce spire crown
    surf.fillRect(cx, baseY - h - 3, 1, 4, sn[4]);
    surf.setPx(cx - 1, baseY - h, sn[3]);
    surf.setPx(cx + 1, baseY - h + 1, pn[3]);
}

function renderArcticStaticToCanvas(width, height, light, mode, christmas) {
    const surf = arcCreateSurface(width, height);
    const uPal = light ? ARC_PAL_U32.day : ARC_PAL_U32.night;
    const waterlineY = getArcticWaterlineY(height);
    const valleyY = (x) => getGroundY(x, 'arctic-tundra', width, height);

    // 1. LAYER 0: FAR LOFOTEN ALPINE FJORD PEAKS (DIAGONAL RIDGES + WIDE OPEN VALLEY!)
    const farPeaks = [
        { cx: 0.06, cy: 0.25, wL: 0.24, wR: 0.22, tilt: 0.16 },
        { cx: 0.25, cy: 0.32, wL: 0.20, wR: 0.24, tilt: -0.10 },
        { cx: 0.45, cy: 0.49, wL: 0.22, wR: 0.24, tilt: 0.12 },
        { cx: 0.62, cy: 0.47, wL: 0.22, wR: 0.22, tilt: -0.14 },
        { cx: 0.78, cy: 0.31, wL: 0.24, wR: 0.20, tilt: 0.15 },
        { cx: 0.94, cy: 0.24, wL: 0.22, wR: 0.24, tilt: -0.12 },
    ];
    arcPaintFjordRange(surf, width, height, farPeaks, uPal.farPeakLit, uPal.farPeakShade, valleyY, 107, 13);

    const mistRgb = light ? [220, 224, 236] : [54, 118, 156];
    const farMistY = Math.round(height * 0.56);
    for (let dy = -26; dy <= 22; dy++) {
        const bell = Math.cos((dy / 26) * Math.PI * 0.5);
        const py = farMistY + dy;
        if (py >= 0 && py < waterlineY) {
            surf.blendRect(0, py, width, 1, mistRgb[0], mistRgb[1], mistRgb[2], (light ? 0.28 : 0.16) * bell * bell);
        }
    }

    // 2. LAYER 1: MIDGROUND FJORD SHOULDERS & ATMOSPHERIC DISTANT TAIGA
    const midPeaks = [
        { cx: 0.10, cy: 0.42, wL: 0.24, wR: 0.24, tilt: 0.18 },
        { cx: 0.32, cy: 0.51, wL: 0.18, wR: 0.16, tilt: 0.14 },
        { cx: 0.68, cy: 0.50, wL: 0.16, wR: 0.18, tilt: -0.16 },
        { cx: 0.90, cy: 0.41, wL: 0.24, wR: 0.24, tilt: -0.14 },
    ];
    arcPaintFjordRange(surf, width, height, midPeaks, uPal.midPeakLit, uPal.midPeakShade, valleyY, 223, 9);
    arcPaintDistantTaiga(surf, width, height, valleyY, uPal, light);

    // 3. LAYER 2: 100% GROUNDED 3-TIER GLACIAL CLIFF TERRACES, SNOWY PINES & NORDIC CABIN!
    const ledges = getArcticLedges(width, height);

    arcPaintGlacialCliffMassif(surf, ledges[3], width, height, 'left', uPal, waterlineY);
    arcPaintGlacialCliffMassif(surf, ledges[6], width, height, 'right', uPal, waterlineY);
    arcPaintSnowSpruce(surf, Math.round(width * 0.045), ledges[3].yFn(Math.round(width * 0.045)) + 1, 44, uPal, 301, christmas);
    arcPaintSnowSpruce(surf, Math.round(width * 0.122), ledges[3].yFn(Math.round(width * 0.122)) + 1, 35, uPal, 307, christmas);
    arcPaintSnowSpruce(surf, Math.round(width * 0.945), ledges[6].yFn(Math.round(width * 0.945)) + 1, 46, uPal, 313, christmas);
    arcPaintSnowSpruce(surf, Math.round(width * 0.868), ledges[6].yFn(Math.round(width * 0.868)) + 1, 35, uPal, 319, christmas);

    arcPaintGlacialCliffMassif(surf, ledges[2], width, height, 'none', uPal, waterlineY);
    arcPaintGlacialCliffMassif(surf, ledges[5], width, height, 'none', uPal, waterlineY);
    arcPaintSnowSpruce(surf, Math.round(width * 0.322), ledges[2].yFn(Math.round(width * 0.322)) + 1, 36, uPal, 331, christmas);
    const cabX = Math.round(width * 0.730);
    const cabY = ledges[5].yFn(cabX) + 1;
    arcPaintNordicCabin(surf, cabX, cabY, uPal, light, christmas);
    arcPaintSnowSpruce(surf, Math.round(width * 0.656), ledges[5].yFn(Math.round(width * 0.656)) + 1, 32, uPal, 337, christmas);

    arcPaintGlacialCliffMassif(surf, ledges[1], width, height, 'left', uPal, waterlineY);
    arcPaintGlacialCliffMassif(surf, ledges[4], width, height, 'right', uPal, waterlineY);
    arcPaintSnowSpruce(surf, Math.round(width * 0.115), ledges[1].yFn(Math.round(width * 0.115)) + 1, 48, uPal, 349, christmas);
    arcPaintSnowSpruce(surf, Math.round(width * 0.895), ledges[4].yFn(Math.round(width * 0.895)) + 1, 50, uPal, 353, christmas);

    // 3B. MONUMENTAL CENTERPIECE: ANCIENT GREAT NORDIC SPRUCE (Normal) / GRAND CHRISTMAS TREE (Christmas) AT x = 0.50!
    const greatTreeX = Math.round(width * 0.50);
    const greatTreeY = valleyY(greatTreeX) + 1;
    arcPaintGreatArcticSpruce(surf, greatTreeX, greatTreeY, Math.min(92, Math.max(68, Math.round(height * 0.255))), uPal, christmas);

    // 4. LAYER 3: SNOWY RIVERBANK EMBANKMENT (`valleyY .. waterlineY`) + FROSTED RIVER BOULDERS!
    for (let x = 0; x < width; x++) {
        const gy = valleyY(x);
        const lipHang = 2 + Math.round(arcFastNoise(x * 0.22, 4.1) * 2.2);
        // Thick crisp snowy walking surface along the riverbank!
        surf.fillRect(x, gy - 1, 1, 2, uPal.snow[4]);
        surf.fillRect(x, gy + 1, 1, 2, uPal.snow[3]);
        surf.fillRect(x, gy + 3, 1, lipHang, uPal.snow[1]);
        // Sculpted frozen stone & frost-crust embankment plunging cleanly into the river!
        for (let py = gy + 3 + lipHang; py < waterlineY; py++) {
            const n = arcFastFbm(x * 0.14, py * 0.18);
            const depthToWater = waterlineY - py;
            const ci = depthToWater <= 2 ? 0 : (n > 0.62 ? 3 : (n > 0.36 ? 2 : 1));
            surf.setPx(x, py, uPal.rock[ci]);
        }
        // Subtle tiny icicles clinging to the riverbank snow overhang
        if (arcFastNoise(x * 0.42, 9.1) > 0.78 && (x % 5 === 0)) {
            const icH = 2 + arcRandInt(x, 11, 3);
            for (let iy = 0; iy < icH && gy + 3 + lipHang + iy < waterlineY - 1; iy++) {
                surf.setPx(x, gy + 3 + lipHang + iy, iy === 0 ? uPal.iceVein[2] : uPal.iceVein[1]);
            }
        }
    }

    // Rounded snow-capped river boulders embedded naturally into the embankment
    for (let sx = 18; sx < width - 18; sx += 26 + arcRandInt(sx, 73, 18)) {
        const gy = valleyY(sx);
        const sy = Math.min(waterlineY - 2, gy + 6 + arcRandInt(sx, 41, 3));
        const rx = 4 + arcRandInt(sx, 23, 4);
        const ry = 2 + arcRandInt(sx, 19, 2);
        arcPaintDisk(surf, sx, sy, rx, ry, uPal.rock[1]);
        arcPaintDisk(surf, sx - 1, sy - 1, Math.max(2, rx - 1), Math.max(1, ry - 1), uPal.rock[3]);
        surf.fillRect(sx - rx + 2, sy - ry, Math.max(2, rx * 2 - 4), 1, uPal.snow[3]);
    }

    // Base deep cold river fill below waterlineY (live mirror reflection + shelf ice & drifting floes run in drawArcticWaterReflectionPass!)
    surf.fillRect(0, waterlineY, width, height - waterlineY, uPal.waterDeep);

    return surf.toCanvas();
}

export function buildArcticStaticScene(sCtx, width = pw, height = ph, christmas = isArcticChristmasOn()) {
    const mode = getArcticWeatherMode();
    const key = `arc_v6|${width}|${height}|${isLightMode ? 1 : 0}|${mode}|${christmas ? 1 : 0}`;
    let cached = arcLruGet(arcStaticLRU, key);
    if (!cached) {
        cached = renderArcticStaticToCanvas(width, height, isLightMode, mode, christmas);
        arcLruSet(arcStaticLRU, key, cached, 6);
    }
    sCtx.imageSmoothingEnabled = false;
    sCtx.drawImage(cached, 0, 0, width, height);
}

// ============================================================================
// BÖLÜM BAŞI: ZARİF & DOĞAL KUZEY IŞIKLARI, AY/GÜNEŞ & DİNAMİK ATMOSFER
// ============================================================================

const arcGlowCache = new Map();

function getArcGlowCanvas(radius, rgb) {
    const key = `${radius}|${rgb.join(',')}`;
    if (arcGlowCache.has(key)) return arcGlowCache.get(key);
    const size = radius * 2 + 3;
    const mid = radius + 1;
    const surf = arcCreateSurface(size, size);
    const rings = [
        { r: radius, a: 0.06 },
        { r: Math.round(radius * 0.72), a: 0.11 },
        { r: Math.round(radius * 0.45), a: 0.18 },
        { r: Math.max(3, Math.round(radius * 0.24)), a: 0.28 },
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
    arcGlowCache.set(key, c);
    return c;
}

function drawArcGlow(cx, cy, radius, rgb, alpha, flicker = 1.0) {
    const img = getArcGlowCanvas(radius, rgb);
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha * flicker));
    ctx.drawImage(img, Math.round(cx) - radius - 1, Math.round(cy) - radius - 1);
    ctx.globalAlpha = 1;
}

const arcStars = Array.from({ length: 68 }, (_, i) => ({
    xFrac: 0.02 + hash2i(i * 17 + 3, 59) * 0.96,
    yFrac: 0.03 + hash2i(i * 23 + 7, 37) * 0.44,
    phase: i * 1.43,
    bright: i % 5 === 0,
    tint: i % 7 === 0 ? '#bae6fd' : (i % 9 === 0 ? '#fef08a' : '#f8fafc'),
}));

const arcSnowflakes = Array.from({ length: 30 }, (_, i) => ({
    xFrac: hash2i(i * 29 + 5, 83),
    yFrac: hash2i(i * 41 + 11, 19),
    speed: 0.0075 + (i % 5) * 0.0032,
    swayAmp: 2.5 + (i % 4) * 2.2,
    phase: i * 1.19,
    big: i % 7 === 0,
}));

const arcDayWisps = [
    { xFrac: 0.14, yFrac: 0.16, w: 46, spd: 0.0014 },
    { xFrac: 0.36, yFrac: 0.11, w: 54, spd: 0.0010 },
    { xFrac: 0.72, yFrac: 0.17, w: 48, spd: 0.0013 },
    { xFrac: 0.89, yFrac: 0.12, w: 42, spd: 0.0011 },
];

/**
 * Draw serene open starry polar sky + SINGLE delicate, painterly gossamer Aurora Borealis veil
 * (refined & airy — lets the starry sky, crescent moon & flying birds breathe cleanly!).
 */
export function drawArcticSkyAurora(time) {
    const mode = getArcticWeatherMode();
    const wxAtten = mode === 'snow' ? 0.56 : (mode === 'overcast' ? 0.72 : 1.0);

    if (!isLightMode) {
        // 1. Crisp open polar starfield across the deep midnight sky (Live Moon phase & arc are drawn by drawWxSky!)
        for (let i = 0; i < arcStars.length; i++) {
            const st = arcStars[i];
            const tw = 0.34 + 0.66 * Math.pow(0.5 + 0.5 * Math.sin(time * 0.0022 + st.phase), 2.0);
            const sx = Math.round(pw * st.xFrac);
            const sy = Math.round(ph * st.yFrac);
            ctx.globalAlpha = tw * wxAtten;
            pRect(sx, sy, 1, 1, st.tint);
            if (st.bright && tw > 0.72) {
                ctx.globalAlpha = tw * 0.34 * wxAtten;
                pRect(sx - 1, sy, 3, 1, st.tint);
                pRect(sx, sy - 1, 1, 3, st.tint);
            }
        }
        ctx.globalAlpha = 1;

        // 2. POETIC GOSSAMER AURORA BOREALIS VEIL (Sweet-spot translucency letting stars & live Moon shine cleanly!)
        const step = 2;
        const ribbons = [
            {
                xStart: 0.16, xEnd: 0.86, yBase: ph * 0.22, amp: 12, freq: 0.0115, spd: 0.00046, rayH: 38, strength: 0.64,
                rimRgb: [128, 250, 204], loRgb: [36, 218, 178], midRgb: [52, 188, 224], topRgb: [158, 102, 240],
            },
            {
                xStart: 0.06, xEnd: 0.56, yBase: ph * 0.13, amp: 9, freq: 0.0145, spd: -0.00038, rayH: 28, strength: 0.36,
                rimRgb: [104, 232, 248], loRgb: [48, 212, 176], midRgb: [86, 168, 244], topRgb: [176, 118, 248],
            },
        ];

        for (let b = 0; b < ribbons.length; b++) {
            const bd = ribbons[b];
            const x0 = Math.round(pw * bd.xStart);
            const x1 = Math.round(pw * bd.xEnd);
            const span = Math.max(1, x1 - x0);
            for (let x = x0; x <= x1; x += step) {
                const u = (x - x0) / span;
                const env = Math.pow(Math.sin(u * Math.PI), 1.45);
                const fold = Math.sin(x * bd.freq + time * bd.spd + b * 2.1) * bd.amp
                    + Math.cos(x * bd.freq * 1.9 - time * bd.spd * 1.3 + b) * (bd.amp * 0.36);
                const ray = 0.42 + 0.58 * Math.pow(0.5 + 0.5 * Math.sin(x * 0.072 + time * 0.0013 + b * 1.8), 1.7);
                const a = bd.strength * wxAtten * env * ray;
                if (a < 0.025) continue;

                const botY = Math.round(bd.yBase + fold - Math.sin(u * Math.PI) * 5);
                const h = Math.round(bd.rayH * (0.68 + ray * 0.48));
                const topY = Math.max(3, botY - h);
                const hTop = Math.max(2, Math.round(h * 0.34));
                const hMid = Math.max(2, Math.round(h * 0.34));
                const hLo = Math.max(2, h - hTop - hMid);

                pRect(x, topY, step, hTop, `rgba(${bd.topRgb[0]}, ${bd.topRgb[1]}, ${bd.topRgb[2]}, ${(a * 0.19).toFixed(3)})`);
                pRect(x, topY + hTop, step, hMid, `rgba(${bd.midRgb[0]}, ${bd.midRgb[1]}, ${bd.midRgb[2]}, ${(a * 0.34).toFixed(3)})`);
                pRect(x, topY + hTop + hMid, step, hLo, `rgba(${bd.loRgb[0]}, ${bd.loRgb[1]}, ${bd.loRgb[2]}, ${(a * 0.48).toFixed(3)})`);
                pRect(x, botY - 2, step, 2, `rgba(${bd.rimRgb[0]}, ${bd.rimRgb[1]}, ${bd.rimRgb[2]}, ${(a * 0.68).toFixed(3)})`);
            }
        }
    } else {
        // Delicate pastel arctic cirrus wisps (Live orbiting Sun is drawn by drawWxSky!)
        for (let i = 0; i < arcDayWisps.length; i++) {
            const wc = arcDayWisps[i];
            const cx = Math.round(((wc.xFrac * pw + time * wc.spd) % (pw + 70)) - 35);
            const cy = Math.round(ph * wc.yFrac);
            const hw = Math.round(wc.w * 0.5);
            pRect(cx - hw, cy, wc.w, 2, 'rgba(248, 242, 240, 0.34)');
            pRect(cx - Math.round(hw * 0.72), cy - 2, Math.round(wc.w * 0.72), 2, 'rgba(255, 250, 248, 0.50)');
            pRect(cx - Math.round(hw * 0.42), cy - 3, Math.round(wc.w * 0.42), 1, 'rgba(255, 255, 255, 0.60)');
            pRect(cx - Math.round(hw * 0.85), cy + 2, Math.round(wc.w * 0.85), 1, 'rgba(180, 198, 224, 0.30)');
        }
    }
}

// Pre-baked Cozy Sami Lavvu Arctic Tent + Wooden Sled (Natural shaded pixel craft — NO harsh black box!)
const arcLavvuCache = new Map();

function getBakedSamiLavvu(light) {
    const key = `lv_v4|${light ? 1 : 0}`;
    const cached = arcLruGet(arcLavvuCache, key);
    if (cached) return cached;

    const W = 46;
    const H = 36;
    const surf = arcCreateSurface(W, H);
    const pole = arcHexToU32(light ? '#4f2c1c' : '#321c14');
    const poleHi = arcHexToU32(light ? '#8f583d' : '#633c2e');
    const cEdge = arcHexToU32(light ? '#5a6f87' : '#263a54');
    const cDark = arcHexToU32(light ? '#7c8fa6' : '#3c5473');
    const cMid = arcHexToU32(light ? '#c9d4de' : '#7390ad');
    const cHi = arcHexToU32(light ? '#f2efe9' : '#b8d0e3');
    const sn = arcHexToU32(light ? '#ffffff' : '#e0f2fe');
    const bandR = arcHexToU32('#c83232');
    const bandG = arcHexToU32('#eab308');
    const glowO = arcHexToU32('#f59e0b');
    const glowY = arcHexToU32('#fef08a');

    const cx = 21;
    const baseY = 34;
    arcPaintCapsule(surf, cx - 5, 11, cx + 4, 2, 0.85, 0.65, pole);
    arcPaintCapsule(surf, cx + 5, 11, cx - 4, 2, 0.85, 0.65, poleHi);
    arcPaintCapsule(surf, cx, 11, cx, 2, 0.75, 0.55, pole);

    for (let y = 9; y <= baseY; y++) {
        const t = (y - 9) / (baseY - 9);
        const hw = Math.max(2, Math.round(2 + t * 15));
        for (let dx = -hw; dx <= hw; dx++) {
            const side = dx / Math.max(1, hw);
            let col;
            if (Math.abs(dx) === hw) col = cEdge;
            else if (y === baseY - 3) col = bandR;
            else if (y === baseY - 2) col = bandG;
            else if (side < -0.25 && y < baseY - 5) col = sn;
            else if (side < 0.2) col = cHi;
            else if (side < 0.65) col = cMid;
            else col = cDark;
            surf.setPx(cx + dx, y, col);
        }
    }
    arcPaintCapsule(surf, cx - 2, 10, cx - 8, baseY - 1, 0.5, 0.5, cDark);
    arcPaintCapsule(surf, cx + 2, 10, cx + 8, baseY - 1, 0.5, 0.5, cDark);

    for (let dy = 0; dy < 11; dy++) {
        const ahw = Math.max(1, Math.round(Math.sin((dy / 11) * Math.PI * 0.68) * 4.5));
        const py = baseY - 10 + dy;
        surf.fillRect(cx - ahw, py, ahw * 2 + 1, 1, glowO);
        if (ahw >= 2) surf.fillRect(cx - ahw + 1, py, ahw * 2 - 1, 1, glowY);
    }
    surf.fillRect(cx - 5, baseY - 9, 2, 9, pole);
    surf.fillRect(cx + 4, baseY - 9, 2, 9, pole);

    // Cozy tiny wooden Nordic expedition sled beside the tent
    const sx = cx + 13;
    surf.fillRect(sx, baseY - 1, 10, 1, poleHi);
    surf.setPx(sx + 10, baseY - 2, poleHi);
    surf.fillRect(sx + 1, baseY - 4, 8, 2, pole);
    surf.fillRect(sx + 1, baseY - 5, 7, 1, sn);
    surf.setPx(sx + 2, baseY - 2, pole);
    surf.setPx(sx + 7, baseY - 2, pole);

    const img = surf.toCanvas();
    arcLruSet(arcLavvuCache, key, img, 6);
    return img;
}

export function drawArcticDynamicAtmosphere(time, christmas = isArcticChristmasOn()) {
    const ledges = getArcticLedges(pw, ph);
    const cabX = Math.round(pw * 0.730);
    const cabY = ledges[5].yFn(cabX) + 1;
    const waterlineY = getArcticWaterlineY(ph);

    // 1. Nordic Cabin warm hearth glow & gently curling chimney woodsmoke
    const cabPulse = 0.86 + 0.14 * Math.sin(time * 0.0042);
    drawArcGlow(cabX + 4, cabY - 12, isLightMode ? 13 : 24, [251, 191, 36], isLightMode ? 0.22 : 0.56, cabPulse);
    pRect(cabX - 1, cabY - 14, 4, 2, `rgba(254, 249, 195, ${(0.80 * cabPulse).toFixed(2)})`);
    pRect(cabX + 4, cabY - 14, 3, 2, `rgba(254, 249, 195, ${(0.80 * cabPulse).toFixed(2)})`);
    pRect(cabX - 9, cabY - 2, 20, 2, `rgba(253, 224, 71, ${(isLightMode ? 0.10 : 0.24 * cabPulse).toFixed(2)})`);

    const flueX = cabX + 12;
    const flueY = cabY - 36;
    for (let s = 0; s < 6; s++) {
        const rise = ((time * 0.010 + s * 5.4) % 34);
        const sx = Math.round(flueX + Math.sin(time * 0.0018 + s * 0.9) * (0.8 + rise * 0.16) + rise * 0.15);
        const sy = Math.round(flueY - rise);
        const alpha = ((1 - rise / 34) * (isLightMode ? 0.34 : 0.42)).toFixed(2);
        const sz = 2 + Math.floor(rise / 11);
        pRect(sx, sy, sz, 2, `rgba(226, 232, 240, ${alpha})`);
    }

    // 2. NORMAL MODE EXCLUSIVE NORDIC SANCTUARY LANDMARKS (along the snowy riverbank!)
    if (!christmas) {
        // A. Cozy Glowing Sami Lavvu Tent + Wooden Sled on left riverbank (x = 0.248)
        const lvX = Math.round(pw * 0.248);
        const lvY = getGroundY(lvX, 'arctic-tundra', pw, ph) + 1;
        const lvFlick = 0.88 + 0.12 * Math.sin(time * 0.0065);
        drawArcGlow(lvX - 2, lvY - 8, isLightMode ? 12 : 24, [251, 178, 60], isLightMode ? 0.20 : 0.56, lvFlick);
        pRect(lvX - 18, lvY - 1, 38, 3, 'rgba(7, 13, 25, 0.36)');
        ctx.drawImage(getBakedSamiLavvu(isLightMode), lvX - 23, lvY - 35);
        pRect(lvX - 8, lvY - 1, 14, 2, `rgba(253, 224, 71, ${(isLightMode ? 0.12 : 0.30 * lvFlick).toFixed(2)})`);
        for (let s = 0; s < 4; s++) {
            const rise = ((time * 0.0085 + s * 6.5) % 24);
            const sx = Math.round(lvX - 2 + Math.sin(time * 0.0016 + s) * (0.8 + rise * 0.14) + rise * 0.10);
            const sy = Math.round(lvY - 33 - rise);
            pRect(sx, sy, 2, 2, `rgba(226, 232, 240, ${((1 - rise / 24) * 0.36).toFixed(2)})`);
        }

        // B. Sculpted Ancient Norse Runestone on left-center riverbank (x = 0.342)
        const runeX = Math.round(pw * 0.342);
        const runeY = getGroundY(runeX, 'arctic-tundra', pw, ph) + 1;
        const runePulse = 0.65 + 0.35 * Math.sin(time * 0.0030);
        drawArcGlow(runeX, runeY - 14, isLightMode ? 10 : 19, [56, 212, 248], isLightMode ? 0.16 : 0.48, runePulse);
        pRect(runeX - 8, runeY - 1, 17, 3, 'rgba(7, 13, 25, 0.38)');
        pRect(runeX - 6, runeY - 12, 13, 12, isLightMode ? '#2b4263' : '#142340');
        pRect(runeX - 5, runeY - 22, 11, 11, isLightMode ? '#38557a' : '#1f365c');
        pRect(runeX - 4, runeY - 26, 9, 5, isLightMode ? '#4a6b94' : '#2d4b78');
        pRect(runeX - 2, runeY - 28, 5, 2, isLightMode ? '#6588b0' : '#406694');
        pRect(runeX - 5, runeY - 22, 2, 21, isLightMode ? '#8eb0d4' : '#527aa6');
        pRect(runeX - 4, runeY - 27, 7, 2, '#f0f9ff');
        pRect(runeX - 8, runeY - 4, 4, 4, isLightMode ? '#4b688a' : '#243c61');
        pRect(runeX + 5, runeY - 3, 4, 3, isLightMode ? '#3b5575' : '#1a2e4d');
        const rCol = `rgba(125, 232, 255, ${(0.58 + 0.42 * runePulse).toFixed(2)})`;
        pRect(runeX, runeY - 22, 1, 15, rCol);
        pRect(runeX - 2, runeY - 20, 5, 1, rCol);
        pRect(runeX - 3, runeY - 16, 7, 1, rCol);
        pRect(runeX - 2, runeY - 12, 5, 1, rCol);
        pRect(runeX, runeY - 19, 1, 9, '#ffffff');

        // C. Crackling Stone Campfire & Rustic Snowy Log Bench on right riverbank (x = 0.676)
        const fireX = Math.round(pw * 0.676);
        const fireY = getGroundY(fireX, 'arctic-tundra', pw, ph) + 1;
        const fireFlick = 0.85 + 0.15 * Math.sin(time * 0.016) + 0.06 * Math.cos(time * 0.029);
        drawArcGlow(fireX, fireY - 8, isLightMode ? 16 : 30, [251, 146, 60], isLightMode ? 0.26 : 0.70, fireFlick);
        pRect(fireX - 11, fireY - 1, 23, 3, 'rgba(7, 13, 25, 0.40)');
        pRect(fireX - 9, fireY - 3, 19, 3, isLightMode ? '#2b405c' : '#16253d');
        pRect(fireX - 8, fireY - 5, 4, 3, isLightMode ? '#6f8eb3' : '#3d5e85');
        pRect(fireX + 5, fireY - 5, 4, 3, isLightMode ? '#6f8eb3' : '#3d5e85');
        pRect(fireX - 2, fireY - 4, 5, 2, isLightMode ? '#506d91' : '#2a4466');
        pRect(fireX - 5, fireY - 6, 11, 2, '#451a03');
        pRect(fireX - 4, fireY - 7, 9, 1, '#78350f');
        const fH = 8 + Math.round(Math.sin(time * 0.019) * 2.2);
        pRect(fireX - 4, fireY - 5 - Math.floor(fH * 0.62), 9, Math.floor(fH * 0.68), '#dc2626');
        pRect(fireX - 3, fireY - 5 - fH, 7, fH, '#f59e0b');
        pRect(fireX - 2, fireY - 4 - Math.floor(fH * 0.76), 5, Math.floor(fH * 0.72), '#fde047');
        pRect(fireX - 1, fireY - 4 - Math.floor(fH * 0.42), 3, 3, '#ffffff');
        for (let em = 0; em < 5; em++) {
            const ep = ((time * 0.00078 + em * 0.20) % 1);
            const ex = fireX + Math.round(Math.sin(time * 0.005 + em * 2.1) * (2.5 + ep * 5));
            const ey = fireY - 10 - Math.round(ep * 20);
            pRect(ex, ey, 1, 1, `rgba(253, 224, 71, ${((1 - ep) * 0.90).toFixed(2)})`);
        }
        const bX = fireX + 21;
        const bY = getGroundY(bX, 'arctic-tundra', pw, ph) + 1;
        pRect(bX - 11, bY - 1, 23, 2, 'rgba(7, 13, 25, 0.34)');
        pRect(bX - 9, bY - 5, 3, 5, '#2b1710');
        pRect(bX + 7, bY - 5, 3, 5, '#2b1710');
        pRect(bX - 12, bY - 7, 25, 3, '#6e3f2a');
        pRect(bX - 11, bY - 7, 23, 1, '#bd7e59');
        pRect(bX - 10, bY - 8, 8, 1, '#f0f9ff');
        pRect(bX + 4, bY - 8, 6, 1, '#e0f2fe');

        // D. Hooded Scandinavian Timber Trail Lantern Post on cabin overlook edge (x = 0.646 on ledges[5])
        const lpX = Math.round(pw * 0.646);
        const lpY = ledges[5].yFn(lpX) + 1;
        pRect(lpX - 1, lpY - 16, 2, 16, '#2b1710');
        pRect(lpX, lpY - 16, 1, 16, '#6e3f2a');
        pRect(lpX - 5, lpY - 16, 7, 2, '#4a291c');
        pRect(lpX - 5, lpY - 17, 6, 1, '#f0f9ff');
        drawArcGlow(lpX - 3, lpY - 11, isLightMode ? 9 : 16, [253, 224, 71], isLightMode ? 0.22 : 0.60, cabPulse);
        pRect(lpX - 5, lpY - 14, 5, 5, '#4a291c');
        pRect(lpX - 4, lpY - 13, 3, 3, '#f59e0b');
        pRect(lpX - 3, lpY - 12, 1, 2, '#fef9c3');

        // E. Twin Low Carved Nordic Stone Lanterns flanking the Great Center Sentinel Spruce (x = 0.50)!
        const gtX = Math.round(pw * 0.50);
        const lanternFlick = 0.88 + 0.12 * Math.sin(time * 0.0055);
        [-19, 19].forEach((offX) => {
            const lx = gtX + offX;
            const ly = getGroundY(lx, 'arctic-tundra', pw, ph) + 1;
            drawArcGlow(lx, ly - 6, isLightMode ? 7 : 14, [251, 191, 36], isLightMode ? 0.16 : 0.48, lanternFlick);
            pRect(lx - 3, ly - 3, 7, 3, isLightMode ? '#3b5575' : '#1b2e4d');
            pRect(lx - 2, ly - 8, 5, 5, isLightMode ? '#506d91' : '#294469');
            pRect(lx - 1, ly - 7, 3, 3, '#f59e0b');
            pRect(lx, ly - 6, 1, 2, '#fef9c3');
            pRect(lx - 3, ly - 9, 7, 1, isLightMode ? '#7c9ec2' : '#4a6b94');
            pRect(lx - 2, ly - 10, 5, 1, '#f0f9ff');
        });
    }

    // 3. Steady, Peaceful Falling Arctic Snowflakes (ZERO time * sin(time) erratic sideways swinging!)
    const wxMode = getArcticWeatherMode();
    const snowDensity = wxMode === 'snow' ? arcSnowflakes.length : 18;
    const steadyDriftSpd = wxMode === 'snow' ? 0.0042 : 0.0018;
    for (let i = 0; i < snowDensity; i++) {
        const fl = arcSnowflakes[i];
        const y = ((fl.yFrac * waterlineY + time * fl.speed) % waterlineY);
        const x = ((fl.xFrac * pw + time * steadyDriftSpd + Math.sin(time * 0.0013 + fl.phase) * fl.swayAmp) % pw + pw) % pw;
        const alpha = isLightMode ? (fl.big ? 0.72 : 0.48) : (fl.big ? 0.78 : 0.52);
        pRect(Math.round(x), Math.round(y), fl.big ? 2 : 1, fl.big ? 2 : 1, `rgba(240, 249, 255, ${alpha})`);
    }
}

// ============================================================================
// BÖLÜM BAŞI: YARISI DONMUŞ, YARISI AKAN CANLI YANSIMALI KUTUP DERESİ!
// ============================================================================

let arcReflectScratch = null;
let arcReflectScratchCtx = null;

function ensureArcReflectScratch(w, h) {
    if (!arcReflectScratch || arcReflectScratch.width !== w || arcReflectScratch.height !== h) {
        arcReflectScratch = document.createElement('canvas');
        arcReflectScratch.width = Math.max(1, w);
        arcReflectScratch.height = Math.max(1, h);
        arcReflectScratchCtx = arcReflectScratch.getContext('2d');
    }
    return arcReflectScratchCtx;
}

const ARC_DRIFT_FLOES = [
    { x0: 0.27, yFrac: 0.26, rx: 14, ry: 3, spd: 0.0038, ph: 0.4 },
    { x0: 0.46, yFrac: 0.58, rx: 18, ry: 4, spd: 0.0031, ph: 1.9 },
    { x0: 0.63, yFrac: 0.34, rx: 12, ry: 3, spd: 0.0044, ph: 3.5 },
    { x0: 0.38, yFrac: 0.76, rx: 10, ry: 2, spd: 0.0036, ph: 5.1 },
];

/**
 * Full-Width Half-Frozen Arctic Fjord River Pass (runs right after creatures & stimuli in 10-glass-renderer.js):
 *  - Crisp live rippling mirrored reflections of Aurora, fjord mountains, glowing cabin, campfire/tree & wildlife
 *  - Sculpted 3D shoreline shelf ice jutting organically out from left & right frozen banks
 *  - 4 sculpted faceted pixel ice floes drifting & bobbing smoothly down the open reflective cold-water current!
 */
export function drawArcticWaterReflectionPass(time) {
    const waterlineY = getArcticWaterlineY(ph);
    const waterH = ph - waterlineY;
    if (waterH <= 2) return;

    const pal = getArcticPalette(isLightMode);
    const sctx = ensureArcReflectScratch(pw, waterlineY);
    if (!sctx) return;

    // 1. Capture live rendered scene above waterlineY and draw silky rippled vertical reflection!
    sctx.imageSmoothingEnabled = false;
    sctx.drawImage(canvas, 0, 0, pw, waterlineY, 0, 0, pw, waterlineY);

    pRect(0, waterlineY, pw, waterH, pal.waterDeep);

    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = isLightMode ? 0.64 : 0.72;
    for (let row = 0; row < waterH; row++) {
        const prog = row / Math.max(1, waterH);
        const srcY = Math.max(0, Math.min(waterlineY - 1, Math.round(waterlineY - 1 - row * 1.45)));
        const wave = Math.round(Math.sin(time * 0.0022 + row * 0.38) * (0.7 + prog * 1.9)
            + Math.cos(time * 0.0014 - row * 0.22) * 0.5);
        ctx.drawImage(arcReflectScratch, 0, srcY, pw, 1, wave, waterlineY + row, pw, 1);
    }
    ctx.globalAlpha = 1;

    // Cold glacial river tint & subtle animated current ripples
    pRect(0, waterlineY, pw, waterH, isLightMode ? 'rgba(18, 66, 98, 0.26)' : 'rgba(4, 18, 32, 0.36)');
    pRect(0, waterlineY, pw, 1, isLightMode ? 'rgba(216, 240, 255, 0.44)' : 'rgba(120, 210, 240, 0.24)');

    // Shimmering open-water current lines & warm hearth/tree vertical reflections
    for (let r = 0; r < 14; r++) {
        const ry = waterlineY + 3 + ((r * 5) % Math.max(4, waterH - 5));
        const rx = Math.round(((r * 73 + time * (0.007 + (r % 3) * 0.002)) % (pw + 30)) - 15);
        const rw = 5 + (r % 4) * 4;
        pRect(rx, ry, rw, 1, isLightMode ? 'rgba(224, 244, 255, 0.34)' : 'rgba(130, 224, 235, 0.16)');
    }

    // 2. HALF-FROZEN JAGGED SHORELINE SHELF ICE (Angular fractured ice plates anchored along left & right icy shores!)
    const shIce = pal.iceShelf; // [rimDark, rimCyan, crustMid, snowTop]
    const leftMaxX = Math.round(pw * 0.25);
    const rightMinX = Math.round(pw * 0.75);

    for (let x = 0; x < pw; x++) {
        let shelfDepth = 0;
        if (x < leftMaxX) {
            const t = 1 - x / Math.max(1, leftMaxX);
            // Angular fractured stepped glacier shelf contour (NO smooth sine wave!)
            const block = Math.floor(x / 7);
            const stepJag = (hash2i(block * 13 + 5, 41) - 0.45) * 9.5;
            const fineJag = (arcFastNoise(x * 0.28, 1.9) - 0.5) * 4.0;
            shelfDepth = Math.round(Math.max(0, Math.pow(t, 0.68) * (waterH * 0.80) + stepJag + fineJag));
        } else if (x > rightMinX) {
            const t = (x - rightMinX) / Math.max(1, pw - rightMinX);
            const block = Math.floor(x / 7);
            const stepJag = (hash2i(block * 17 + 9, 67) - 0.45) * 9.5;
            const fineJag = (arcFastNoise(x * 0.28 + 3.1, 4.7) - 0.5) * 4.0;
            shelfDepth = Math.round(Math.max(0, Math.pow(t, 0.68) * (waterH * 0.80) + stepJag + fineJag));
        } else {
            const fringe = 1 + Math.round(arcFastNoise(x * 0.22, 2.3) * 3.2);
            if (fringe > 2) shelfDepth = fringe;
        }
        if (shelfDepth <= 0) continue;
        const clampedD = Math.min(waterH - 2, shelfDepth);
        const edgeY = waterlineY + clampedD;
        pRect(x, edgeY + 2, 1, 2, 'rgba(2, 10, 20, 0.48)');
        pRect(x, edgeY, 1, 2, shIce[0]);
        pRect(x, edgeY - 1, 1, 1, shIce[1]);
        if (clampedD > 2) {
            pRect(x, waterlineY, 1, clampedD - 1, shIce[2]);
            const snowD = Math.max(1, Math.round((clampedD - 1) * (0.48 + arcFastNoise(x * 0.14, 6.2) * 0.30)));
            pRect(x, waterlineY, 1, snowD, shIce[3]);
            // Diagonal glacial fracture lines across the frozen shelf ice!
            const crackY = waterlineY + ((x * 2 + 5) % Math.max(4, clampedD));
            if ((x % 19 === 0 || x % 31 === 0) && clampedD > 7 && crackY < edgeY - 2) {
                pRect(x, crackY, 2, 1, shIce[1]);
                pRect(x + 1, crackY + 1, 1, 1, shIce[0]);
            }
        }
    }

    // 3. 4 ORGANIC ANGULAR DRIFTING ICE FLOES (+ tiny trailing ice chunks!) bobbing down the open center current!
    const openL = Math.round(pw * 0.17);
    const openSpan = Math.round(pw * 0.66);
    const floeShapes = [
        // Hand-sculpted irregular broken polygonal ice plates (row span offsets [dx, width])
        [[-8, 17], [-12, 24], [-10, 22], [-5, 14]],
        [[-11, 21], [-16, 33], [-18, 35], [-13, 27], [-6, 15]],
        [[-6, 14], [-11, 22], [-9, 19], [-4, 10]],
        [[-5, 11], [-9, 18], [-7, 15]],
    ];
    for (let i = 0; i < ARC_DRIFT_FLOES.length; i++) {
        const fl = ARC_DRIFT_FLOES[i];
        const shape = floeShapes[i % floeShapes.length];
        const rawX = ((fl.x0 * openSpan + time * fl.spd) % (openSpan + 44)) - 22;
        const fx = Math.round(openL + rawX);
        const fy = Math.round(waterlineY + Math.max(5, Math.min(waterH - 7, Math.round(waterH * fl.yFrac)))
            + Math.sin(time * 0.0022 + fl.ph) * 0.65);

        // Water shadow & gentle silver current wake ripples trailing the broken ice plate
        const lastRow = shape[shape.length - 1];
        const midRow = shape[Math.floor(shape.length / 2)];
        pRect(fx + midRow[0] - 2, fy + shape.length + 1, midRow[1] + 4, 2, 'rgba(2, 10, 20, 0.42)');
        pRect(fx + midRow[0] - 5, fy + shape.length, 4, 1, isLightMode ? 'rgba(224, 245, 255, 0.46)' : 'rgba(145, 224, 245, 0.26)');
        pRect(fx + midRow[0] + midRow[1] + 2, fy + shape.length, 4, 1, isLightMode ? 'rgba(224, 245, 255, 0.40)' : 'rgba(145, 224, 245, 0.22)');

        // Bevelled 2px glacial-cyan vertical ice rim beneath each faceted row
        for (let r = 0; r < shape.length; r++) {
            const [dx, w] = shape[r];
            pRect(fx + dx, fy + r + 2, w, 1, shIce[0]);
            pRect(fx + dx, fy + r + 1, w, 1, shIce[1]);
        }
        // Faceted snowy crystal crust top + subtle fracture notch
        for (let r = 0; r < shape.length; r++) {
            const [dx, w] = shape[r];
            pRect(fx + dx, fy + r, w, 1, r < shape.length - 1 ? shIce[3] : shIce[2]);
            if (r === 1 && w > 12) pRect(fx + dx + Math.floor(w * 0.62), fy + r, 2, 1, shIce[2]);
        }
        pRect(fx + shape[0][0] + 2, fy, Math.max(3, Math.floor(shape[0][1] * 0.45)), 1, '#ffffff');
        // Tiny satellite broken ice chip drifting beside each major floe!
        const chipX = fx + lastRow[0] + lastRow[1] + 5;
        const chipY = fy + shape.length - 1;
        pRect(chipX, chipY + 1, 4, 1, shIce[0]);
        pRect(chipX, chipY, 4, 1, shIce[3]);
    }
}

// ============================================================================
// BÖLÜM BAŞI: EL ÇİZİMİ PİKSEL-MATRİS & EKLEMLİ KUTUP AYISI, GEYİK & TAVŞAN!
// ============================================================================

const arcBearCache = new Map();
const arcCaribouCache = new Map();
const arcHareCache = new Map();
const arcSantaCache = new Map();
const arcSnowmanCache = new Map();
const arcElfCache = new Map();

// Hand-Crafted Polar Bear Upper Torso + Streamlined Arctic Neck & Head (54x21px, facing RIGHT)
// Inspired directly by our beloved Jack Srom Meadow Bear, sculpted leaner & sleeker for a true Arctic Polar Bear!
const POLAR_BEAR_UPPER = [
    '............rrrrrr............rrrrrr..................',
    '.........rrrwwwwwwrrr......rrrwwwwwwrr................',
    '.......rrwwwmmmmmmwwwrrrrrrwwwmmmmmmwwrr..............',
    '......rwwmmmmmmmmmmmmmwwwwmmmmmmmmmmmmwwrr............',
    '.....rwmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmwwrr..........',
    '....rwmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmwwrr..rr....',
    '...rwmmmmwwmmmmmmmmmmmmmmmmmmmmmmwwmmmmmmmmmwwrwwrw...',
    '..dwmmmmwwwdmmmmmmmmmmmmmmmmmmmmwwwmmmmmmmmmmrwdmrww..',
    '..dwmmmwwwwdmmmmmmmmmmmmmmmmmmmwwwwmmmmmmmmmmmmmmwwwr.',
    '.kdwmmmwwwdmmmmmmmmmmmmmmmmmmmmmwwwmmmmmmmmmmmmmgewwu.',
    '.kdwmmmwwwdmmmmmmmmmmmmmmmmmmmmmwwwmmmmmmmmmmmmmdeuunn',
    '..dwmmmwwddmmmmmmmmmmmmmmmmmmmmmwwdmmmmmmmmmmmmmmmuuun',
    '..dmmmmwwdmmmmmmmmmmmmmmmmmmmmmmmddmmmmmmmmmmmmmmdukk.',
    '..dmmmmmmddmmmmmmmmmmmmmmmmmmmmmmddmmmmmmmmmmmmmddmk..',
    '...dmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmdmmmmmmmmmmdddd...',
    '...dmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmdddd........',
    '....dmmmmmmmdmmmmmmmmmmmmmmmmmmmmmmmmmmmmdd...........',
    '....ddmmmmmmddmmmmmmmmmmmmmmmmmmmmmmmmmmdd............',
    '.....ddmmmmdddmmmmmmmmmmmmmmmmmmmmmmmmmdd.............',
    '......dddddddkkdddddddddddddkddddmmdddd...............',
    '........dkdd...kkdkdddddkdk..dkkkddd..................',
];

const POLAR_BEAR_UPPER_BLINK = POLAR_BEAR_UPPER.map((row, idx) =>
    idx === 9 ? row.replace('ge', 'dd') : (idx === 10 ? row.replace('de', 'dm') : row)
);

const POLAR_BEAR_SNIFF = [
    '............rrrrrr............rrrrrr..................',
    '.........rrrwwwwwwrrr......rrrwwwwwwrr................',
    '.......rrwwwmmmmmmwwwrrrrrrwwwmmmmmmwwrr..............',
    '......rwwmmmmmmmmmmmmmwwwwmmmmmmmmmmmmwwrr............',
    '.....rwmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmwwrr..........',
    '....rwmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmwwrr........',
    '...rwmmmmwwmmmmmmmmmmmmmmmmmmmmmmwwmmmmmmmmmmwwr......',
    '..dwmmmmwwwdmmmmmmmmmmmmmmmmmmmmwwwmmmmmmmmmmrwwr.....',
    '..dwmmmwwwwdmmmmmmmmmmmmmmmmmmmwwwwmmmmmmmmmrwdmrw....',
    '.kdwmmmwwwdmmmmmmmmmmmmmmmmmmmmmwwwmmmmmmmmmmmmmmwwr..',
    '.kdwmmmwwwdmmmmmmmmmmmmmmmmmmmmmwwwmmmmmmmmmmmmmmwwwr.',
    '..dwmmmwwddmmmmmmmmmmmmmmmmmmmmmwwdmmmmmmmmmmmmmgewwu.',
    '..dmmmmwwdmmmmmmmmmmmmmmmmmmmmmmmddmmmmmmmmmmmmmdeuunn',
    '..dmmmmmmddmmmmmmmmmmmmmmmmmmmmmmddmmmmmmmmmmmmmmmuuun',
    '...dmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmdmmmmmmmmmmmmdukk.',
    '...dmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmddddd..ddk..',
    '....dmmmmmmmdmmmmmmmmmmmmmmmmmmmmmmmmmmmmdd...........',
    '....ddmmmmmmddmmmmmmmmmmmmmmmmmmmmmmmmmmdd............',
    '.....ddmmmmdddmmmmmmmmmmmmmmmmmmmmmmmmmdd.............',
    '......dddddddkkdddddddddddddkddddmmdddd...............',
    '........dkdd...kkdkdddddkdk..dkkkddd..................',
];

const POLAR_BEAR_HEAD_ROAR = [
    '....rrr.............',
    '...rwdrwwrrr........',
    '..rmwdmwwwwwr.......',
    '.rwwmmmmwwwwwu......',
    '.wmmmmmmgeuuunn.....',
    'wmmmmmmmdeuuukf.....',
    'mmmmmmmmkkooooo.....',
    'dmmmmmmmkoootoo.....',
    'dmmmmmmmkoootkf.....',
    '.dmmmmmmmduuuuk.....',
    '..ddmmmmmmddkk......',
    '....dddddddd........',
];

function getPolarBearColorSet(light) {
    if (light) {
        return {
            deep: arcHexToU32('#476280'),
            dark: arcHexToU32('#7c9bb8'),
            mid: arcHexToU32('#c8dced'),
            warm: arcHexToU32('#ecf5fc'),
            rim: arcHexToU32('#ffffff'),
            muzzle: arcHexToU32('#dceaf5'),
            nose: arcHexToU32('#141c29'),
            eye: arcHexToU32('#0b111c'),
            eyeWhite: arcHexToU32('#ffffff'),
            claw: arcHexToU32('#324861'),
            mouth: arcHexToU32('#3b1824'),
            tongue: arcHexToU32('#d96b78'),
            fang: arcHexToU32('#f8fafc'),
        };
    }
    return {
        deep: arcHexToU32('#1a3352'),
        dark: arcHexToU32('#375d85'),
        mid: arcHexToU32('#7aa8cc'),
        warm: arcHexToU32('#bce0f5'),
        rim: arcHexToU32('#e8f6ff'),
        muzzle: arcHexToU32('#a5d1eb'),
        nose: arcHexToU32('#080d17'),
        eye: arcHexToU32('#060a12'),
        eyeWhite: arcHexToU32('#f0f9ff'),
        claw: arcHexToU32('#1f3b5c'),
        mouth: arcHexToU32('#2b111c'),
        tongue: arcHexToU32('#a84d5e'),
        fang: arcHexToU32('#e0f2fe'),
    };
}

/**
 * Museum-Grade Hand-Crafted Polar Bear Frame (`62x44px`, ground line y = 41).
 * 8-frame fluid lumbering walk, breathing idle, blinking, snow-sniffing, and 4-stage upright roar!
 * Uses organic 5-tone fur shading + selective underside shadow (ZERO harsh black box outline!).
 */
function getBakedPolarBearFrame(poseName, light, flipX) {
    const key = `pb_v4|${poseName}|${light ? 1 : 0}|${flipX ? 1 : 0}`;
    const cached = arcLruGet(arcBearCache, key);
    if (cached) return cached;

    const W = 62;
    const H = 44;
    const footY = 41;
    const pal = getPolarBearColorSet(light);
    const cmap = {
        k: pal.deep,
        d: pal.dark,
        m: pal.mid,
        w: pal.warm,
        r: pal.rim,
        u: pal.muzzle,
        n: pal.nose,
        e: pal.eye,
        g: pal.eyeWhite,
        o: pal.mouth,
        t: pal.tongue,
        f: pal.fang,
    };
    const surf = arcCreateSurface(W, H);

    const drawBearPaw = (px, py, isNear, curled) => {
        const x = Math.round(px);
        const y = Math.round(py);
        const mainC = isNear ? pal.mid : pal.dark;
        const hiC = isNear ? pal.warm : pal.dark;
        const darkC = isNear ? pal.dark : pal.deep;
        if (curled) {
            arcPaintDisk(surf, x - 1.2, y - 1.2, 3.2, 2.3, mainC);
            arcPaintDisk(surf, x + 0.8, y - 0.4, 2.2, 1.8, darkC);
            surf.fillRect(x - 3, y + 1, 5, 1, pal.deep);
            surf.setPx(x + 2, y, pal.claw);
        } else {
            arcPaintDisk(surf, x + 0.4, y - 1.4, 3.9, 2.0, mainC);
            surf.fillRect(x - 2, y - 2, 4, 1, hiC);
            surf.fillRect(x - 3, y, 8, 1, darkC);
            surf.fillRect(x - 2, y + 1, 6, 1, pal.deep);
            surf.setPx(x + 4, y, pal.claw);
            surf.setPx(x + 5, y + 1, pal.claw);
        }
    };

    const drawArticulatedBearLeg = (hipX, hipY, kneeX, kneeY, footX, fY, isNear, isHind, lifted) => {
        const bodyC = isNear ? pal.mid : pal.dark;
        const shadeC = isNear ? pal.dark : pal.deep;
        const hiC = isNear ? pal.warm : pal.dark;
        arcPaintCapsule(surf, hipX - 0.8, hipY + 0.5, kneeX - 0.9, kneeY + 0.5, isHind ? 4.3 : 4.1, 3.1, shadeC);
        arcPaintCapsule(surf, kneeX - 0.8, kneeY + 0.5, footX - 0.7, fY - 1.0, 3.0, 2.5, shadeC);
        arcPaintCapsule(surf, hipX, hipY, kneeX, kneeY, isHind ? 4.1 : 3.9, 2.9, bodyC);
        arcPaintCapsule(surf, kneeX, kneeY, footX, fY - 1.2, 2.9, 2.4, bodyC);
        if (isNear) {
            const hxOff = isHind ? -1.2 : 1.0;
            arcPaintCapsule(surf, hipX + hxOff, hipY + 1, kneeX + hxOff * 0.7, kneeY, 1.6, 1.1, hiC);
        }
        drawBearPaw(footX + (isHind ? 0.6 : 0.9), fY, isNear, lifted);
    };

    if (poseName.startsWith('rear_')) {
        const st = Number(poseName.split('_')[1]) || 1;
        const lift = st === 0 ? 0.45 : (st === 1 ? 1.0 : (st === 2 ? 0.92 : 0.35));
        const hipX = 22;
        const hipY = footY - 10;
        const shX = 29 + Math.round((1 - lift) * 8);
        const shY = footY - 14 - Math.round(lift * 13);

        drawArticulatedBearLeg(hipX + 4, hipY + 1, hipX + 7, footY - 5, hipX + 9, footY, false, true, false);
        arcPaintCapsule(surf, hipX - 2, hipY + 1, shX - 2, shY + 1, 9.2, 8.2, pal.dark);
        arcPaintCapsule(surf, hipX, hipY, shX - 1, shY, 8.6, 7.6, pal.mid);
        arcPaintDisk(surf, hipX - 3, hipY - 1, 4.6, 3.8, pal.warm);
        arcPaintDisk(surf, shX - 4, shY - 3, 5.8, 3.2, pal.warm);
        arcPaintDisk(surf, shX - 5, shY - 5, 3.4, 1.2, pal.rim);

        const farPawX = st === 1 ? shX + 14 : (st === 2 ? shX + 12 : shX + 9);
        const farPawY = st === 1 ? shY + 1 : (st === 2 ? shY + 4 : footY - 2);
        arcPaintCapsule(surf, shX + 2, shY + 2, shX + 7, shY + 3, 3.5, 2.8, pal.dark);
        arcPaintCapsule(surf, shX + 7, shY + 3, farPawX, farPawY, 2.7, 2.2, pal.dark);
        drawBearPaw(farPawX + 1, farPawY + 1, false, st < 3);

        drawArticulatedBearLeg(hipX - 3, hipY, hipX - 5, footY - 5, hipX - 2, footY, true, true, false);

        arcPaintCapsule(surf, shX - 2, shY - 2, shX + 3, shY - 5, 5.6, 4.3, pal.mid);
        arcPaintCapsule(surf, shX - 3, shY - 4, shX + 2, shY - 7, 3.4, 2.4, pal.warm);
        arcStampMatrix(surf, POLAR_BEAR_HEAD_ROAR, shX - 2, shY - 14, cmap);

        const nearPawX = st === 1 ? shX + 9 : (st === 2 ? shX + 16 : shX + 6);
        const nearPawY = st === 1 ? shY + 3 : (st === 2 ? shY + 8 : footY);
        arcPaintCapsule(surf, shX - 2, shY + 2, shX + 3, shY + 4, 3.9, 3.1, pal.mid);
        arcPaintCapsule(surf, shX + 3, shY + 4, nearPawX, nearPawY, 3.0, 2.3, pal.mid);
        drawBearPaw(nearPawX + 1, nearPawY + 1, true, st < 3);
    } else {
        const isWalk = poseName.startsWith('walk_');
        const isSniff = poseName.startsWith('sniff_');
        const isIdle1 = poseName === 'idle_1';
        const isBlink = poseName === 'idle_blink';
        const frameIdx = isWalk ? (Number(poseName.split('_')[1]) || 0) : 0;
        const phase = (frameIdx / 8) * Math.PI * 2;
        const bodyBob = isWalk ? Math.round(Math.sin(phase * 2) * 0.75) : (isIdle1 ? -1 : 0);

        const nfSwing = isWalk ? Math.sin(phase) : -0.14;
        const ffSwing = isWalk ? Math.sin(phase + Math.PI) : 0.44;
        const nhSwing = isWalk ? Math.sin(phase + Math.PI * 0.85) : -0.44;
        const fhSwing = isWalk ? Math.sin(phase - Math.PI * 0.15) : 0.48;

        const nfLift = isWalk ? Math.max(0, -Math.cos(phase)) * 3.0 : 0;
        const ffLift = isWalk ? Math.max(0, -Math.cos(phase + Math.PI)) * 2.8 : 0;
        const nhLift = isWalk ? Math.max(0, -Math.cos(phase + Math.PI * 0.85)) * 2.5 : 0;
        const fhLift = isWalk ? Math.max(0, -Math.cos(phase - Math.PI * 0.15)) * 2.4 : 0;

        const torsoX = 4;
        const torsoY = 12 + bodyBob;
        const hipX = 14;
        const hipY = 27 + bodyBob;
        const shX = 34;
        const shY = 27 + bodyBob;

        // 1. Far hind leg
        const fhFootX = hipX + 4 + fhSwing * 6.5;
        const fhFootY = footY - fhLift;
        drawArticulatedBearLeg(hipX + 3, hipY + 1, (hipX + 3 + fhFootX) * 0.5 - 1.8, (hipY + 4 + fhFootY) * 0.5, fhFootX, fhFootY, false, true, fhLift > 1.0);
        // 2. Far foreleg
        const ffFootX = shX + 3 + ffSwing * 6.5;
        const ffFootY = footY - ffLift;
        drawArticulatedBearLeg(shX + 2, shY + 1, (shX + 2 + ffFootX) * 0.5 + 1.2, (shY + 4 + ffFootY) * 0.5, ffFootX, ffFootY, false, false, ffLift > 1.0);
        // 3. Hand-crafted polar bear upper torso + head matrix
        const mat = isBlink ? POLAR_BEAR_UPPER_BLINK : (isSniff ? POLAR_BEAR_SNIFF : POLAR_BEAR_UPPER);
        arcStampMatrix(surf, mat, torsoX, torsoY + (poseName === 'sniff_1' ? 1 : 0), cmap);
        // 4. Near hind leg
        const nhFootX = hipX - 2 + nhSwing * 6.5;
        const nhFootY = footY - nhLift;
        drawArticulatedBearLeg(hipX - 2, hipY, (hipX - 2 + nhFootX) * 0.5 - 2.0, (hipY + 4 + nhFootY) * 0.5, nhFootX, nhFootY, true, true, nhLift > 1.0);
        // 5. Near foreleg
        const nfFootX = shX - 1 + nfSwing * 6.5;
        const nfFootY = footY - nfLift;
        drawArticulatedBearLeg(shX - 1, shY, (shX - 1 + nfFootX) * 0.5 + 1.3, (shY + 4 + nfFootY) * 0.5, nfFootX, nfFootY, true, false, nfLift > 1.0);
    }

    const outSurf = flipX ? arcFlipSurfaceH(surf) : surf;
    const img = outSurf.toCanvas();
    arcLruSet(arcBearCache, key, img, 64);
    return img;
}

// Hand-Crafted Aristocratic Arctic Caribou / Reindeer Head (13x8px, facing RIGHT)
const CARIBOU_HEAD_NORMAL = [
    '..rrr........',
    '.rwwmmw......',
    '.wmmmmmmw....',
    'wmmmmgemmmn..',
    'mmmmmmemmmnn.',
    'dmmmmmmccckk.',
    '.dmmmmcccc...',
    '..ddmmm......',
];
const CARIBOU_HEAD_BLINK = CARIBOU_HEAD_NORMAL.map((row, idx) =>
    idx === 3 ? 'wmmmmkkmmmn..' : (idx === 4 ? 'mmmmmmmmmmnn.' : row)
);

function getCaribouColorSet(light) {
    if (light) {
        return {
            deep: arcHexToU32('#36241b'),
            dark: arcHexToU32('#5c4132'),
            mane: arcHexToU32('#dfe8f0'),
            mid: arcHexToU32('#8c6b57'),
            warm: arcHexToU32('#b08f78'),
            rim: arcHexToU32('#d6bfb0'),
            cream: arcHexToU32('#f4f7fa'),
            antlerDark: arcHexToU32('#8f7556'),
            antlerMid: arcHexToU32('#c4a882'),
            antlerTip: arcHexToU32('#efe0c4'),
            hoof: arcHexToU32('#1a1410'),
            eye: arcHexToU32('#0f0a08'),
            eyeWhite: arcHexToU32('#ffffff'),
        };
    }
    return {
        deep: arcHexToU32('#171a26'),
        dark: arcHexToU32('#2f3547'),
        mane: arcHexToU32('#a5c2d9'),
        mid: arcHexToU32('#535b70'),
        warm: arcHexToU32('#768199'),
        rim: arcHexToU32('#9fb0c9'),
        cream: arcHexToU32('#d8ebf7'),
        antlerDark: arcHexToU32('#4c6078'),
        antlerMid: arcHexToU32('#89a5c2'),
        antlerTip: arcHexToU32('#d4e8f7'),
        hoof: arcHexToU32('#080c14'),
        eye: arcHexToU32('#060910'),
        eyeWhite: arcHexToU32('#e0f2fe'),
    };
}

/**
 * Museum-Grade Hand-Crafted Walking Wild Arctic Caribou / Reindeer (`60x52px`, ground line y = 49).
 * Uses the EXACT same athletic articulated 2-segment deer anatomy as our Meadow Stag!
 */
function getBakedCaribouFrame(poseName, light, flipX) {
    const key = `cb_v4|${poseName}|${light ? 1 : 0}|${flipX ? 1 : 0}`;
    const cached = arcLruGet(arcCaribouCache, key);
    if (cached) return cached;

    const W = 60;
    const H = 52;
    const footY = 49;
    const pal = getCaribouColorSet(light);
    const cmap = {
        k: pal.deep, d: pal.dark, m: pal.mid, w: pal.warm, r: pal.rim,
        c: pal.cream, n: pal.hoof, e: pal.eye, g: pal.eyeWhite,
    };
    const surf = arcCreateSurface(W, H);

    const drawCaribouLeg = (hipX, hipY, kneeX, kneeY, footX, fY, isNear, isHind) => {
        const cTop = isNear ? pal.mid : pal.dark;
        const cLow = isNear ? pal.dark : pal.deep;
        arcPaintCapsule(surf, hipX, hipY, kneeX, kneeY, isHind ? (isNear ? 2.8 : 2.1) : (isNear ? 2.2 : 1.7), 1.15, cTop);
        if (isNear) arcPaintCapsule(surf, hipX - 0.5, hipY, kneeX - 0.5, kneeY, 1.0, 0.6, pal.warm);
        arcPaintCapsule(surf, kneeX, kneeY, footX, fY - 1.2, 1.0, 0.8, cLow);
        surf.fillRect(Math.round(footX - 1), Math.round(fY - 1), 3, 2, pal.hoof);
    };

    const drawAntlersAndHead = (hx, hy, earTilt, blink, grazeTilt) => {
        const abx = hx + (grazeTilt ? 2.2 : 0.8);
        const aby = hy - (grazeTilt ? 1.4 : 2.0);
        const tine = (x0, y0, x1, y1, r0, r1, col) => arcPaintCapsule(surf, x0, y0, x1, y1, r0, r1, col);
        if (grazeTilt) {
            tine(abx - 1, aby, abx - 4, aby - 6, 0.85, 0.6, pal.antlerDark);
            tine(abx - 4, aby - 6, abx - 1, aby - 11, 0.65, 0.45, pal.antlerMid);
            tine(abx + 1, aby, abx + 4, aby - 6, 0.9, 0.65, pal.antlerDark);
            tine(abx + 4, aby - 6, abx + 8, aby - 10, 0.7, 0.45, pal.antlerTip);
            tine(abx + 4, aby - 6, abx + 5, aby - 12, 0.6, 0.4, pal.antlerTip);
        } else {
            // Sweeping curved tundra caribou rack!
            tine(abx - 1.5, aby, abx - 5.5, aby - 6.0, 0.9, 0.65, pal.antlerDark);
            tine(abx - 5.5, aby - 6.0, abx - 3.5, aby - 13.0, 0.7, 0.45, pal.antlerMid);
            tine(abx - 5.5, aby - 6.0, abx - 1.5, aby - 11.0, 0.6, 0.4, pal.antlerTip);
            tine(abx + 1.0, aby, abx + 4.5, aby - 6.0, 0.95, 0.7, pal.antlerDark);
            tine(abx + 4.5, aby - 6.0, abx + 7.5, aby - 13.5, 0.75, 0.5, pal.antlerMid);
            tine(abx + 4.5, aby - 6.0, abx + 2.2, aby - 12.2, 0.65, 0.45, pal.antlerTip);
            tine(abx + 5.5, aby - 9.5, abx + 9.5, aby - 11.5, 0.6, 0.4, pal.antlerTip);
            tine(abx + 3.0, aby - 3.5, abx + 7.2, aby - 5.2, 0.6, 0.4, pal.antlerTip);
        }
        const earDx = -3.4 - earTilt * 2.0;
        const earDy = -3.4 + earTilt * 1.2;
        arcPaintCapsule(surf, hx - 1.4, hy - 1.0, hx + earDx, hy + earDy, 1.25, 0.65, pal.warm);
        arcPaintCapsule(surf, hx - 1.6, hy - 1.0, hx + earDx * 0.8, hy + earDy * 0.8, 0.65, 0.35, pal.deep);
        if (grazeTilt) {
            arcPaintDisk(surf, hx + 1, hy + 1, 2.8, 2.3, pal.mid);
            arcPaintCapsule(surf, hx + 1.4, hy + 1.4, hx + 5.2, hy + 4.8, 1.8, 0.95, pal.mid);
            arcPaintCapsule(surf, hx + 1.0, hy + 2.2, hx + 4.2, hy + 5.0, 0.9, 0.6, pal.cream);
            surf.fillRect(Math.round(hx + 5.0), Math.round(hy + 4.4), 2, 2, pal.hoof);
            surf.setPx(Math.round(hx + 2), Math.round(hy + 1), pal.eyeWhite);
            surf.setPx(Math.round(hx + 3), Math.round(hy + 1), pal.eye);
        } else {
            arcStampMatrix(surf, blink ? CARIBOU_HEAD_BLINK : CARIBOU_HEAD_NORMAL, Math.round(hx - 2), Math.round(hy - 3), cmap);
        }
    };

    const drawTorso = (hipX, hipY, shX, shY, flagUp) => {
        const wx = (hipX + shX) * 0.5 - 1;
        const wy = (hipY + shY) * 0.5 + 0.5;
        arcPaintCapsule(surf, hipX, hipY + 0.7, wx, wy + 0.7, 4.4, 3.8, pal.dark);
        arcPaintCapsule(surf, wx, wy + 0.7, shX, shY + 0.7, 3.8, 5.1, pal.dark);
        arcPaintCapsule(surf, hipX, hipY, wx, wy, 4.2, 3.6, pal.mid);
        arcPaintCapsule(surf, wx, wy, shX, shY, 3.6, 4.9, pal.mid);
        arcPaintCapsule(surf, hipX - 0.5, hipY - 1.8, shX - 0.5, shY - 2.2, 2.5, 3.0, pal.warm);
        arcPaintCapsule(surf, hipX + 2.2, hipY + 3.0, shX - 2.2, shY + 3.6, 1.1, 1.0, pal.cream);
        arcPaintDisk(surf, hipX - 4.1, hipY + 0.2, 2.0, 2.4, pal.cream);
        if (flagUp) arcPaintCapsule(surf, hipX - 4.0, hipY - 1.0, hipX - 7.5, hipY - 5.2, 1.8, 1.0, pal.cream);
        else arcPaintCapsule(surf, hipX - 4.5, hipY + 0.4, hipX - 5.6, hipY + 3.4, 1.3, 0.8, pal.cream);
    };

    const drawNeckAndMane = (shX, shY, headX, headY) => {
        arcPaintCapsule(surf, shX + 1.0, shY + 0.2, headX - 1.0, headY + 1.0, 3.4, 1.9, pal.mane);
        arcPaintCapsule(surf, shX - 0.5, shY - 1.0, headX - 1.6, headY + 0.4, 1.8, 1.1, pal.cream);
        // Thick shaggy snow-white winter caribou throat ruff!
        arcPaintCapsule(surf, shX + 2.4, shY + 2.0, (shX + headX) * 0.5 + 1.5, (shY + headY) * 0.5 + 1.4, 2.6, 1.7, pal.cream);
    };

    const isWalk = poseName.startsWith('walk_');
    const isLeap = poseName.startsWith('leap_');
    const isGraze = poseName.startsWith('graze_');
    const isBlink = poseName === 'alert_blink';
    const isEarFlick = poseName === 'alert_1';
    const hipX = 19;
    const shX = 36;
    let hipY = 30;
    let shY = 29;

    if (isLeap) {
        const st = Number(poseName.split('_')[1]) || 1;
        hipY = st === 2 ? 27 : 29;
        shY = st === 1 ? 25 : (st === 2 ? 26 : 30);
        drawCaribouLeg(hipX + 1, hipY + 2, hipX - 5, hipY + 9, hipX - 11, st === 2 ? hipY + 13 : footY - 1, false, true);
        drawCaribouLeg(shX + 1, shY + 2, shX + 8, shY + 6, shX + 4, shY + 12, false, false);
        drawTorso(hipX, hipY, shX, shY, true);
        drawCaribouLeg(hipX - 1, hipY + 2, hipX - 7, hipY + 9, hipX - 13, st === 2 ? hipY + 14 : footY, true, true);
        drawCaribouLeg(shX - 1, shY + 2, shX + 9, shY + 5, shX + 12, shY + 9, true, false);
        drawNeckAndMane(shX, shY, shX + 7, shY - 9);
        drawAntlersAndHead(shX + 8, shY - 10, 0.55, false, false);
    } else {
        const fIdx = isWalk ? (Number(poseName.split('_')[1]) || 0) : 0;
        const phAng = (fIdx / 8) * Math.PI * 2;
        const bob = isWalk ? Math.round(Math.sin(phAng * 2) * 0.65) : 0;
        hipY += bob;
        shY += bob;

        const nf = isWalk ? Math.sin(phAng) * 6.5 : 3.5;
        const ff = isWalk ? Math.sin(phAng + Math.PI) * 6.5 : -3.8;
        const nh = isWalk ? Math.sin(phAng + Math.PI * 0.85) * 6.2 : -3.6;
        const fh = isWalk ? Math.sin(phAng - Math.PI * 0.15) * 6.2 : 3.2;
        const nfL = isWalk ? Math.max(0, -Math.cos(phAng)) * 3.8 : 0;
        const ffL = isWalk ? Math.max(0, -Math.cos(phAng + Math.PI)) * 3.4 : 0;
        const nhL = isWalk ? Math.max(0, -Math.cos(phAng + Math.PI * 0.85)) * 3.0 : 0;
        const fhL = isWalk ? Math.max(0, -Math.cos(phAng - Math.PI * 0.15)) * 2.8 : 0;

        drawCaribouLeg(hipX + 1, hipY + 2, hipX + fh * 0.35 - 2.2, (hipY + footY) * 0.5 - fhL * 0.4, hipX + fh, footY - fhL, false, true);
        drawCaribouLeg(shX + 1, shY + 2, shX + ff * 0.45 + 1.5, (shY + footY) * 0.5 - ffL * 0.5, shX + ff, footY - ffL, false, false);
        drawTorso(hipX, hipY, shX, shY, false);
        drawCaribouLeg(hipX - 1, hipY + 2, hipX + nh * 0.35 - 2.5, (hipY + footY) * 0.5 - nhL * 0.4, hipX + nh, footY - nhL, true, true);
        drawCaribouLeg(shX - 1, shY + 2, shX + nf * 0.45 + 1.8, (shY + footY) * 0.5 - nfL * 0.5, shX + nf, footY - nfL, true, false);

        if (isGraze) {
            const gDip = poseName === 'graze_1' ? 1.5 : 0;
            drawNeckAndMane(shX, shY, shX + 10, footY - 8 + gDip);
            drawAntlersAndHead(shX + 10, footY - 9 + gDip, 0.15, false, true);
        } else {
            drawNeckAndMane(shX, shY, shX + 5, shY - 11);
            drawAntlersAndHead(shX + 6, shY - 12, isEarFlick ? -0.45 : 0, isBlink, false);
        }
    }

    const outSurf = flipX ? arcFlipSurfaceH(surf) : surf;
    const img = outSurf.toCanvas();
    arcLruSet(arcCaribouCache, key, img, 64);
    return img;
}

// Hand-Crafted Crisp Pixel-Matrix Arctic Hare (18x15px, facing RIGHT — ZERO blobby circles!)
const HARE_IDLE = [
    '........tt.tt.....',
    '........mm.mw.....',
    '........mw.pw.....',
    '.........mw.ww....',
    '.........wwwwww...',
    '........wwwwwewp..',
    '.......mwwwwwwwn..',
    '....rwwwwwwww.....',
    '..rwwwwwwwwwm.....',
    '.rwwmmmmwwwwm.....',
    '.rwmmmmmmwwwm.....',
    '..ddmmmmmwwwm.....',
    '...ddmmmmddmm.....',
    '....dddd..ddd.....',
];
const HARE_HOP = [
    '.......tt.........',
    '........mmw.......',
    '.........mwww.....',
    '..........wwwewp..',
    '........rwwwwwwn..',
    '......rwwwwwww....',
    '....rwwmmmmmwwm...',
    '..rwwmmmmmmmwwwm..',
    '.rmmdddmmmm..mww..',
    '.dm....ddd....dm..',
    'dd................',
    '..................',
];

function getBakedArcticHare(pose, light, flipX) {
    const key = `ah_v4|${pose}|${light ? 1 : 0}|${flipX ? 1 : 0}`;
    const cached = arcLruGet(arcHareCache, key);
    if (cached) return cached;

    const W = 18;
    const H = 15;
    const surf = arcCreateSurface(W, H);
    const cmap = {
        d: arcHexToU32(light ? '#5e7a99' : '#264b73'),
        m: arcHexToU32(light ? '#adc6de' : '#6ea2c9'),
        w: arcHexToU32(light ? '#ecf5fc' : '#c2e4f7'),
        r: arcHexToU32('#ffffff'),
        t: arcHexToU32('#1e293b'),
        p: arcHexToU32('#f9a8d4'),
        e: arcHexToU32('#090d16'),
        n: arcHexToU32('#fb7185'),
    };
    arcStampMatrix(surf, pose === 'hop' ? HARE_HOP : HARE_IDLE, 0, pose === 'hop' ? 1 : 1, cmap);
    const outSurf = flipX ? arcFlipSurfaceH(surf) : surf;
    const img = outSurf.toCanvas();
    arcLruSet(arcHareCache, key, img, 12);
    return img;
}

/**
 * Always-present Living Arctic Wildlife:
 *  - Patrolling & Roaring Hand-Crafted Polar Bear on ledges[2] (starts right at test anchor at time=1000!)
 *  - Hand-Crafted Pixel-Matrix Arctic Hare on left-center riverbank
 *  - Normal-Mode Exclusive Living Walking & Grazing Wild Arctic Caribou on right-center riverbank!
 */
export function drawArcticDioramaAlwaysPresentWildlife(time, getReactionFn, registerHitboxFn) {
    const ledges = getArcticLedges(pw, ph);

    // 1. LIVING PATROLLING POLAR BEAR on ledges[2]
    const anchorBearX = Math.max(Math.round(pw * 0.24), 146);
    const minBX = Math.max(ledges[2].x1 + 22, Math.round(pw * 0.218));
    const maxBX = Math.min(ledges[2].x2 - 22, Math.round(pw * 0.285));
    const bearReact = getReactionFn ? getReactionFn('arctic_bear', time) : null;

    // Gentle 36-second natural patrol loop starting dead-center at anchorBearX (for exact t=1000 test hitbox!)
    const cycleT = ((Math.max(0, time - 1000)) % 36000) / 36000;
    let bx = anchorBearX;
    let bDir = 1;
    let bearPose = 'idle_0';
    if (bearReact) {
        const rp = bearReact.progress;
        const st = rp < 0.16 ? 0 : (rp < 0.44 ? 1 : (rp < 0.72 ? 2 : 3));
        bearPose = `rear_${st}`;
    } else if (cycleT < 0.14) {
        // Calm idle breathing & blinking at overlook
        const blink = (time % 5400) > 5220;
        bearPose = blink ? 'idle_blink' : (Math.sin(time * 0.0020) > 0.35 ? 'idle_1' : 'idle_0');
        bDir = 1;
    } else if (cycleT < 0.34) {
        // Stroll slowly right toward ledge spruce
        const u = (cycleT - 0.14) / 0.20;
        bx = Math.round(anchorBearX + (maxBX - anchorBearX) * u);
        bDir = 1;
        bearPose = `walk_${Math.floor((time * 0.0046) % 8)}`;
    } else if (cycleT < 0.48) {
        // Pause & sniff snowy breeze
        bx = maxBX;
        bDir = 1;
        bearPose = Math.sin(time * 0.005) > 0 ? 'sniff_1' : 'sniff_0';
    } else if (cycleT < 0.76) {
        // Lumber calmly back left across snowy overlook
        const u = (cycleT - 0.48) / 0.28;
        bx = Math.round(maxBX - (maxBX - minBX) * u);
        bDir = -1;
        bearPose = `walk_${Math.floor((time * 0.0046) % 8)}`;
    } else if (cycleT < 0.86) {
        // Peaceful gaze out over the Arctic river
        bx = minBX;
        bDir = -1;
        bearPose = (time % 5100) > 4940 ? 'idle_blink' : 'idle_0';
    } else {
        // Return calmly to overlook center
        const u = (cycleT - 0.86) / 0.14;
        bx = Math.round(minBX + (anchorBearX - minBX) * u);
        bDir = 1;
        bearPose = `walk_${Math.floor((time * 0.0046) % 8)}`;
    }

    const groundY = ledges[2].yFn(bx) + 1;
    pRect(bx - 18, groundY - 1, 37, 3, 'rgba(15, 28, 52, 0.28)');
    const pbImg = getBakedPolarBearFrame(bearPose, isLightMode, bDir < 0);
    ctx.drawImage(pbImg, bx - 31, groundY - 41);

    // Delicate frosty breath vapor puff from Polar Bear's snout
    const puff = (time * 0.0065) % 22;
    if (puff < 11 || bearReact) {
        const snoutX = bx + bDir * 24;
        const snoutY = groundY - (bearReact ? 28 : 20);
        const alpha = bearReact ? '0.62' : ((1 - puff / 11) * 0.45).toFixed(2);
        pRect(Math.round(snoutX + bDir * puff * 0.45), Math.round(snoutY - puff * 0.45), 3, 2, `rgba(224, 242, 254, ${alpha})`);
    }
    if (registerHitboxFn) {
        registerHitboxFn('arctic_bear', bx - 22, groundY - 38, bx + 22, groundY + 4, 3);
    }

    // 2. HAND-CRAFTED ARCTIC HARE on snowy left-center riverbank (x = 0.415 * pw)
    const hareHomeX = Math.round(pw * 0.415);
    const hareReact = getReactionFn ? getReactionFn('arctic_hare', time) : null;
    let hopOffsetX = 0;
    let hopOffsetY = 0;
    let hDir = 1;
    if (hareReact) {
        const hp = hareReact.progress;
        const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
        if (hp < 0.5) {
            const u = hp / 0.5;
            hopOffsetX = -Math.round(ease(u) * 18);
            hopOffsetY = -Math.round(Math.sin(u * Math.PI) * 11);
            hDir = -1;
        } else {
            const u = (hp - 0.5) / 0.5;
            hopOffsetX = -Math.round((1 - ease(u)) * 18);
            hopOffsetY = -Math.round(Math.sin(u * Math.PI) * 11);
            hDir = 1;
        }
    }
    const curHx = hareHomeX + hopOffsetX;
    const hareGroundY = getGroundY(curHx, 'arctic-tundra', pw, ph);
    const curHy = hareGroundY + hopOffsetY;

    pRect(curHx - 5, hareGroundY - 1, 11, 2, 'rgba(15, 28, 52, 0.26)');
    if (hareReact && Math.abs(hareReact.progress - 0.5) < 0.08) {
        pRect(curHx - 7, hareGroundY - 3, 2, 2, '#ffffff');
        pRect(curHx + 5, hareGroundY - 3, 2, 2, '#e0f2fe');
    }
    const hImg = getBakedArcticHare(hopOffsetY < -2 ? 'hop' : 'idle', isLightMode, hDir < 0);
    ctx.drawImage(hImg, curHx - 9, curHy - 13);
    if (registerHitboxFn) {
        registerHitboxFn('arctic_hare', curHx - 10, curHy - 15, curHx + 10, curHy + 3, 2);
    }

    // 3. NORMAL-MODE EXCLUSIVE: LIVING WALKING & GRAZING WILD ARCTIC CARIBOU (gracefully flanking Great Center Spruce!)
    if (!isArcticChristmasOn()) {
        const cbMinX = Math.round(pw * 0.562);
        const cbMaxX = Math.round(pw * 0.632);
        const cbReact = getReactionFn ? getReactionFn('arctic_caribou', time) : null;
        const cbT = (time % 34000) / 34000;
        let cbX = cbMaxX;
        let cbDir = -1;
        let cbPose = 'alert_0';
        let cbLiftY = 0;

        if (cbReact) {
            const rp = cbReact.progress;
            cbPose = `leap_${rp < 0.22 ? 0 : (rp < 0.52 ? 1 : (rp < 0.80 ? 2 : 3))}`;
            cbLiftY = -Math.round(Math.sin(rp * Math.PI) * 10);
            cbDir = -1;
            cbX = Math.round((cbMinX + cbMaxX) * 0.55);
        } else if (cbT < 0.24) {
            cbX = cbMaxX;
            cbDir = -1;
            cbPose = Math.sin(time * 0.004) > 0 ? 'graze_1' : 'graze_0';
        } else if (cbT < 0.52) {
            const u = (cbT - 0.24) / 0.28;
            cbX = Math.round(cbMaxX - (cbMaxX - cbMinX) * u);
            cbDir = -1;
            cbPose = `walk_${Math.floor((time * 0.0052) % 8)}`;
        } else if (cbT < 0.72) {
            cbX = cbMinX;
            cbDir = 1;
            cbPose = (time % 4600) > 4420 ? 'alert_blink' : (Math.sin(time * 0.0024) > 0.6 ? 'alert_1' : 'alert_0');
        } else {
            const u = (cbT - 0.72) / 0.28;
            cbX = Math.round(cbMinX + (cbMaxX - cbMinX) * u);
            cbDir = 1;
            cbPose = `walk_${Math.floor((time * 0.0052) % 8)}`;
        }

        const cbGroundY = getGroundY(cbX, 'arctic-tundra', pw, ph) + 1;
        pRect(cbX - 15, cbGroundY - 1, 31, 3, 'rgba(15, 28, 52, 0.28)');
        const cbImg = getBakedCaribouFrame(cbPose, isLightMode, cbDir < 0);
        ctx.drawImage(cbImg, cbX - 30, cbGroundY - 49 + cbLiftY);
        if (registerHitboxFn) {
            registerHitboxFn('arctic_caribou', cbX - 20, cbGroundY - 44 + cbLiftY, cbX + 20, cbGroundY + 3, 3);
        }
    }
}

// ============================================================================
// BÖLÜM BAŞI: EL ÇİZİMİ PİKSEL-MATRİS NOEL BABA, REN GEYİKLERİ, ELFLER & BÜYÜK NOEL AĞACI!
// ============================================================================

// Hand-Crafted Storybook Pixel-Art Santa Claus in Ornate Baroque Golden-Runner Sleigh (44x24px, facing RIGHT!)
const SANTA_SLEIGH_BASE = [
    '.......................rrR..................',
    '.....................wrrRRr.................',
    '......................wwwwww................',
    '.......................ssns.................',
    '..........pp..........sssscs................',
    '.........pbbp........swwwwww................',
    '.......GGbbybG......wwwwwSww................',
    '......Gggbbybgg....rRRRRRRRRr...............',
    '.....GgggggggggG..rRRknnykkRRr..............',
    '....GggggggggggG..rRRkRRRRkRRr..............',
    '...kGggggggggggG..wwwwwwwwwwww..............',
    '..krRggggggggggGrrRRRRRRRRRRRRr......RRr....',
    '..krrRrrrrrrrrrrrrrrrrrrrrrrrrrr...rRRRr....',
    '...kyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyRRr......',
    '....krRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRr.......',
    '....krrRRRRRRRRRyyRRRRRRRRRRyyRRRRr.........',
    '.....krrRRRRRRRRRRRRRRRRRRRRRRRRr...........',
    '......krrrrrrrrrrrrrrrrrrrrrrrrr............',
    '........kkkkkkkkkkkkkkkkkkkkkk..........yy..',
    '...........gg.............gg...........yy...',
    '...........gg.............gg..........yy....',
    '....gyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyy.....',
    '...g........................................',
];

function getBakedSantaSleigh(wave) {
    const key = `sn_v6|${wave ? 1 : 0}`;
    const cached = arcLruGet(arcSantaCache, key);
    if (cached) return cached;

    const W = 44;
    const H = 24;
    const surf = arcCreateSurface(W, H);
    const cmap = {
        g: arcHexToU32('#b45309'),
        y: arcHexToU32('#fde047'),
        k: arcHexToU32('#7f1d1d'),
        r: arcHexToU32('#b91c1c'),
        R: arcHexToU32('#ef4444'),
        w: arcHexToU32('#ffffff'),
        S: arcHexToU32('#cbd5e1'),
        s: arcHexToU32('#fed7aa'),
        c: arcHexToU32('#fb7185'),
        n: arcHexToU32('#0f172a'),
        G: arcHexToU32('#14532d'),
        p: arcHexToU32('#f472b6'),
        b: arcHexToU32('#38bdf8'),
    };
    arcStampMatrix(surf, SANTA_SLEIGH_BASE, 0, 1, cmap);
    // Waving crimson sleeve & white winter mitten!
    if (wave) {
        surf.fillRect(29, 7, 3, 2, cmap.R);
        surf.fillRect(31, 5, 2, 2, cmap.R);
        surf.fillRect(32, 4, 2, 2, cmap.w);
    } else {
        surf.fillRect(29, 9, 4, 2, cmap.R);
        surf.fillRect(33, 9, 2, 2, cmap.w);
    }

    const img = surf.toCanvas();
    arcLruSet(arcSantaCache, key, img, 8);
    return img;
}

// Hand-Crafted 4-Frame Galloping Miniature Reindeer Matrices (22x16px, facing RIGHT!)
const REINDEER_HEAD_BODY = [
    '...............y.yy...',
    '..............yy.y....',
    '...............y......',
    '..............bB......',
    '..............bBBBn...',
    '.............bBBBBBn..',
    '............rRBBBBB...',
    '......w....rryB.......',
    '.....wbbbbBBBBB.......',
    '....dbbbbbBBBBb.......',
    '.....ddbbbbbbbd.......',
];
const REINDEER_LEGS_4 = [
    // Frame 0: Full dramatic mid-air stretch!
    [
        '...dd..........bb.....',
        '..dd............bb....',
        '.kk..............kk...',
    ],
    // Frame 1: Front tucked, hind driving
    [
        '....dd........bb......',
        '.....dd......bb.......',
        '......kk....kk........',
    ],
    // Frame 2: Gathered athletic mid-bound!
    [
        '......dd....bb........',
        '.......dd..bb.........',
        '........kkkk..........',
    ],
    // Frame 3: Front reaching forward, hind sweeping back
    [
        '....dd.........bb.....',
        '...dd...........bb....',
        '..kk.............kk...',
    ],
];

function getBakedGallopReindeer(stepIdx, isRudolph) {
    const key = `rd_v6|${stepIdx}|${isRudolph ? 1 : 0}`;
    const cached = arcLruGet(arcSantaCache, key);
    if (cached) return cached;

    const W = 22;
    const H = 16;
    const surf = arcCreateSurface(W, H);
    const cmap = {
        k: arcHexToU32('#2b1307'),
        d: arcHexToU32('#5c2910'),
        b: arcHexToU32('#8c4319'),
        B: arcHexToU32('#c26b29'),
        w: arcHexToU32('#f8fafc'),
        y: arcHexToU32('#fde047'),
        r: arcHexToU32('#b91c1c'),
        R: arcHexToU32('#ef4444'),
        n: arcHexToU32('#0f172a'),
    };
    const bodyBob = (stepIdx === 0 || stepIdx === 2) ? 0 : 1;
    arcStampMatrix(surf, REINDEER_HEAD_BODY, 0, bodyBob, cmap);
    arcStampMatrix(surf, REINDEER_LEGS_4[stepIdx % 4], 0, 11 + bodyBob, cmap);
    // Crisp dark eye & Rudolph's glowing ruby nose!
    surf.setPx(17, 4 + bodyBob, cmap.n);
    if (isRudolph) {
        surf.fillRect(19, 5 + bodyBob, 2, 2, cmap.R);
        surf.setPx(20, 5 + bodyBob, arcHexToU32('#fecaca'));
    }

    const img = surf.toCanvas();
    arcLruSet(arcSantaCache, key, img, 16);
    return img;
}

export function drawArcticDioramaChristmasSky(time, getReactionFn, registerHitboxFn) {
    const travelW = pw + 260;
    const leadX = Math.round(((time * 0.015) % travelW) - 130);
    const sleighY = Math.max(52, Math.round(ph * 0.15 + Math.sin(time * 0.0018) * 3.0));
    if (leadX < -125 || leadX > pw + 115) return;

    const santaReact = getReactionFn ? getReactionFn('arctic_santa', time) : null;
    const extraDust = santaReact ? 12 : 0;
    const slX = leadX - 28;

    for (let st = 0; st < 20 + extraDust; st++) {
        const sx = slX - 18 - st * 4;
        const sy = sleighY + 2 + Math.round(Math.sin(time * 0.008 + st * 0.85) * (santaReact ? 5 : 2.6)) + (st % 3);
        const alpha = Math.max(0.08, (santaReact ? 0.95 : 0.86) - st * 0.036).toFixed(2);
        pRect(sx, sy, st % 4 === 0 ? 2 : 1, 1, st % 2 === 0 ? `rgba(253, 224, 71, ${alpha})` : `rgba(186, 230, 253, ${alpha})`);
    }

    drawArcGlow(slX + 16, sleighY - 6, 11, [253, 224, 71], isLightMode ? 0.14 : 0.30, 1.0);
    const waveToggle = santaReact ? (Math.sin(time * 0.025) > 0) : (Math.sin(time * 0.006) > 0.25);
    const slImg = getBakedSantaSleigh(waveToggle);
    ctx.drawImage(slImg, slX - 18, sleighY - 19);
    pRect(slX + 17, sleighY - 5, 66, 1, 'rgba(253, 224, 71, 0.72)');

    for (let r = 0; r < 4; r++) {
        const rx = slX + 24 + r * 17;
        const bob = Math.round(Math.sin(time * 0.008 + r * 1.1) * 1.2);
        const stepIdx = Math.floor((time * 0.0085 + r * 0.7) % 4);
        const rdImg = getBakedGallopReindeer(stepIdx, r === 3);
        ctx.drawImage(rdImg, rx - 10, sleighY - 11 + bob);
        if (r === 3) {
            drawArcGlow(rx + 10, sleighY - 5 + bob, santaReact ? 10 : 7, [239, 68, 68], santaReact ? 0.85 : 0.58, 0.8 + 0.2 * Math.sin(time * 0.012));
        }
    }

    if (registerHitboxFn) {
        registerHitboxFn('arctic_santa', slX - 18, sleighY - 20, slX + 92, sleighY + 11, 4);
    }
}

/** Natural-Shaded Classic 3-Sphere Snowman (28x36px) */
function getBakedSnowman(light, armWave) {
    const key = `sm_v4|${light ? 1 : 0}|${armWave}`;
    const cached = arcLruGet(arcSnowmanCache, key);
    if (cached) return cached;

    const W = 28;
    const H = 36;
    const surf = arcCreateSurface(W, H);
    const snEdge = arcHexToU32(light ? '#6889ad' : '#31547a');
    const snDark = arcHexToU32(light ? '#9ebdd9' : '#5b8ab3');
    const snMid = arcHexToU32(light ? '#dcebfa' : '#a8d3f0');
    const snHi = arcHexToU32('#ffffff');
    const twig = arcHexToU32('#451a03');
    const coal = arcHexToU32('#0f172a');
    const red = arcHexToU32('#dc2626');
    const redHi = arcHexToU32('#f87171');
    const gold = arcHexToU32('#facc15');
    const carrot = arcHexToU32('#f97316');

    const cx = 14;
    arcPaintDisk(surf, cx, 29, 8.2, 6.4, snEdge);
    arcPaintDisk(surf, cx - 0.3, 28.4, 7.6, 5.8, snDark);
    arcPaintDisk(surf, cx - 0.8, 27.6, 6.8, 5.1, snMid);
    arcPaintDisk(surf, cx - 1.6, 26.2, 4.8, 3.6, snHi);

    arcPaintDisk(surf, cx, 19.5, 6.2, 5.1, snEdge);
    arcPaintDisk(surf, cx - 0.4, 19.0, 5.6, 4.6, snMid);
    arcPaintDisk(surf, cx - 1.2, 17.8, 4.0, 3.1, snHi);
    surf.fillRect(cx, 18, 2, 2, coal);
    surf.fillRect(cx, 22, 2, 2, coal);

    arcPaintCapsule(surf, cx - 6, 19, cx - 11, 16 + armWave, 0.85, 0.65, twig);
    surf.setPx(cx - 12, 15 + armWave, twig);
    arcPaintCapsule(surf, cx + 6, 19, cx + 11, 16 - armWave, 0.85, 0.65, twig);
    surf.setPx(cx + 12, 15 - armWave, twig);

    surf.fillRect(cx - 5, 14, 11, 2, red);
    surf.fillRect(cx - 4, 14, 2, 2, gold);
    surf.fillRect(cx + 1, 14, 2, 2, gold);
    surf.fillRect(cx + 3, 16, 3, 5, red);
    surf.fillRect(cx + 4, 17, 2, 1, redHi);
    surf.fillRect(cx + 3, 20, 3, 1, gold);

    arcPaintDisk(surf, cx, 10, 4.8, 4.2, snDark);
    arcPaintDisk(surf, cx - 0.4, 9.6, 4.3, 3.8, snMid);
    arcPaintDisk(surf, cx - 1.0, 8.8, 3.4, 2.8, snHi);
    surf.setPx(cx - 2, 9, coal);
    surf.setPx(cx + 2, 9, coal);
    surf.fillRect(cx, 10, 5, 2, carrot);
    surf.fillRect(cx + 3, 10, 2, 1, gold);
    surf.fillRect(cx - 2, 12, 4, 1, coal);

    const img = surf.toCanvas();
    arcLruSet(arcSnowmanCache, key, img, 12);
    return img;
}

// Hand-Crafted Storybook Pixel-Art Christmas Elf Matrices (16x22px, facing RIGHT!)
const ELF_UPPER = [
    '..wwhh..........',
    '..wHhhh.........',
    '....hHhhh.......',
    '.....hHhhhh.....',
    '....wwwwwwww....',
    '....wSSSSSSw....',
    '...eessssssse...',
    '....ssnsnsns....',
    '....sscsscss....',
    '.....ssssss.....',
    '....wwwwwwww....',
    '...ttTTTTTTtt...',
    '...ttTTTTTTtt...',
    '...dtkkggkktt...',
    '...dttTTTTttt...',
    '...dttTTTTttt...',
    '...wwwwwwwwww...',
];
const ELF_UPPER_BLINK = ELF_UPPER.map((row, idx) =>
    idx === 7 ? '....sseeesss....' : row
);
const ELF_LEGS = [
    // step 0: standing neatly
    [
        '.....hw..wh.....',
        '.....wh..hw.....',
        '....kkk..kkk....',
        '...gkkk..kkkg...',
    ],
    // step 1: left foot forward
    [
        '....hw....wh....',
        '....wh....hw....',
        '...kkk....kkk...',
        '..gkkk....kkkg..',
    ],
    // step 2: right foot forward
    [
        '......hw.wh.....',
        '.....wh...hw....',
        '....kkk...kkk...',
        '...gkkk...kkkg..',
    ],
];

/** Hand-Crafted Storybook Pixel-Art Christmas Elf (16x22px, crisp fur trim, pointed cap & curled boots!) */
function getBakedChristmasElf(hatHex, tunicHex, dir, blink, step) {
    const key = `el_v6|${hatHex}|${tunicHex}|${dir}|${blink ? 1 : 0}|${step}`;
    const cached = arcLruGet(arcElfCache, key);
    if (cached) return cached;

    const W = 16;
    const H = 22;
    const surf = arcCreateSurface(W, H);
    const shadeHex = (hex, mul) => {
        const r = Math.min(255, Math.round(parseInt(hex.slice(1, 3), 16) * mul));
        const g = Math.min(255, Math.round(parseInt(hex.slice(3, 5), 16) * mul));
        const b = Math.min(255, Math.round(parseInt(hex.slice(5, 7), 16) * mul));
        return (255 << 24) | (b << 16) | (g << 8) | r;
    };
    const cmap = {
        h: arcHexToU32(hatHex),
        H: shadeHex(hatHex, 1.25),
        T: arcHexToU32(tunicHex),
        t: shadeHex(tunicHex, 0.78),
        d: shadeHex(tunicHex, 0.56),
        w: arcHexToU32('#ffffff'),
        S: arcHexToU32('#cbd5e1'),
        s: arcHexToU32('#fed7aa'),
        e: arcHexToU32('#f5b982'),
        c: arcHexToU32('#fb7185'),
        g: arcHexToU32('#facc15'),
        n: arcHexToU32('#0f172a'),
        k: arcHexToU32('#1e293b'),
    };
    arcStampMatrix(surf, blink ? ELF_UPPER_BLINK : ELF_UPPER, 0, 1, cmap);
    arcStampMatrix(surf, ELF_LEGS[step % 3], 0, 18, cmap);

    const outSurf = dir < 0 ? arcFlipSurfaceH(surf) : surf;
    const img = outSurf.toCanvas();
    arcLruSet(arcElfCache, key, img, 36);
    return img;
}

export function drawArcticDioramaCandyCane(x, baseY, height, curveDir) {
    pRect(x - 2, baseY - 1, 7, 2, 'rgba(15, 28, 52, 0.28)');
    for (let y = 0; y < height - 5; y++) {
        const stripe = Math.floor(y / 2) % 2 === 0;
        pRect(x, baseY - y, 3, 1, stripe ? '#ffffff' : '#dc2626');
        pRect(x, baseY - y, 1, 1, stripe ? '#f0f9ff' : '#f87171');
    }
    const topY = baseY - height + 5;
    pRect(x + curveDir, topY - 2, 3, 2, '#dc2626');
    pRect(x + curveDir * 3, topY - 4, 4, 3, '#ffffff');
    pRect(x + curveDir * 6, topY - 3, 3, 3, '#dc2626');
    pRect(x + curveDir * 7, topY, 3, 3, '#ffffff');
    pRect(x + curveDir * 7, topY + 3, 2, 1, '#dc2626');
}

export function drawArcticDioramaGiftBox(x, baseY, w, h, boxCol, ribbonCol, shadowCol) {
    pRect(x - 1, baseY, w + 3, 2, 'rgba(7, 13, 25, 0.34)');
    pRect(x, baseY - h, w, h, boxCol);
    pRect(x + w - 2, baseY - h, 2, h, shadowCol);
    pRect(x - 1, baseY - h, w + 2, 2, boxCol);
    const midX = x + Math.floor(w * 0.5) - 1;
    const midY = baseY - Math.ceil(h * 0.5);
    pRect(midX, baseY - h, 2, h, ribbonCol);
    pRect(x, midY, w, 2, ribbonCol);
    pRect(midX - 2, baseY - h - 2, 2, 2, ribbonCol);
    pRect(midX + 2, baseY - h - 2, 2, 2, ribbonCol);
}

/**
 * Animated Twinkling Fairy Lights & Radiant Golden Star of Bethlehem crowning our Monumental
 * Organic Great Center Spruce (`arcPaintGreatArcticSpruce`) in Christmas Mode!
 */
export function drawArcticDioramaHeroTree(cx, baseY, h, time) {
    const bulbCols = ['#fde047', '#ef4444', '#38bdf8', '#f472b6', '#ffffff'];
    const glowRgbs = [[253, 224, 71], [248, 113, 113], [56, 189, 248], [244, 114, 182], [248, 250, 252]];
    const tiers = 10;
    for (let t = 1; t < tiers; t++) {
        const prog = t / tiers;
        const ty = baseY - 12 - Math.round(prog * (h - 18));
        const maxW = Math.max(3, Math.round(2.5 + Math.pow(1 - prog * 0.86, 1.08) * (h * 0.30)));
        const count = maxW >= 14 ? 3 : 2;
        for (let b = 0; b < count; b++) {
            const frac = count === 3 ? (b === 0 ? -0.68 : (b === 1 ? 0.06 : 0.66)) : (b === 0 ? -0.56 : 0.54);
            const lx = cx + Math.round(maxW * frac);
            const ly = ty + (b === 1 ? 1 : -1);
            const tw = 0.52 + 0.48 * Math.sin(time * 0.0042 + t * 1.7 + b * 2.3);
            const cIdx = (t * 2 + b) % bulbCols.length;
            if (!isLightMode && tw > 0.62) {
                drawArcGlow(lx, ly, 5, glowRgbs[cIdx], 0.24 * tw, 1.0);
            }
            pRect(lx, ly, 2, 2, bulbCols[cIdx]);
            if (tw > 0.78) pRect(lx, ly, 1, 1, '#ffffff');
        }
    }

    // Radiant sculpted golden 5-point Star of Bethlehem crowning the snowy spruce spire!
    const starY = baseY - h - 4;
    const starPulse = 0.84 + 0.16 * Math.sin(time * 0.0045);
    drawArcGlow(cx, starY, isLightMode ? 10 : 20, [253, 224, 71], isLightMode ? 0.38 : 0.78, starPulse);
    pRect(cx - 3, starY - 1, 7, 2, '#f59e0b');
    pRect(cx - 1, starY - 4, 3, 8, '#f59e0b');
    pRect(cx - 2, starY - 2, 5, 4, '#fde047');
    pRect(cx - 1, starY - 1, 3, 2, '#fef9c3');
    pRect(cx, starY - 1, 1, 2, '#ffffff');
}

export function drawArcticDioramaChristmasGround(time, getReactionFn, registerHitboxFn) {
    const ledges = getArcticLedges(pw, ph);
    const cabX = Math.round(pw * 0.730);
    const cabY = ledges[5].yFn(cabX) + 1;
    const cabPineX = Math.round(pw * 0.656);
    const cabPineY = ledges[5].yFn(cabPineX) + 1;
    const bulbPalette = ['#ef4444', '#fde047', '#38bdf8', '#22c55e'];

    // 1. Twinkling Cabin Roofline Fairy Lights & Star-Crowned Cabin Spruce
    drawArcGlow(cabPineX, cabPineY - 34, isLightMode ? 6 : 10, [253, 224, 71], 0.54, 0.85 + 0.15 * Math.sin(time * 0.004));
    pRect(cabPineX - 2, cabPineY - 34, 5, 2, '#fde047');
    pRect(cabPineX, cabPineY - 36, 1, 5, '#ffffff');
    [
        { dx: -4, dy: -25, p: 0 }, { dx: 3, dy: -22, p: 1 }, { dx: -5, dy: -16, p: 2 },
        { dx: 2, dy: -14, p: 3 }, { dx: 5, dy: -10, p: 4 }, { dx: -4, dy: -9, p: 5 },
    ].forEach((o) => {
        const idx = (o.p + Math.floor(time * 0.0022)) % bulbPalette.length;
        pRect(cabPineX + o.dx, cabPineY + o.dy, 2, 2, bulbPalette[idx]);
    });

    for (let lx = -21; lx <= 21; lx += 4) {
        const idx = (Math.abs(lx) + Math.floor(time * 0.0026)) % bulbPalette.length;
        const slopeOff = Math.round(Math.abs(lx) * 0.65);
        pRect(cabX + lx, cabY - 33 + slopeOff, 2, 2, bulbPalette[idx]);
    }

    // 2. MONUMENTAL GRAND CENTER CHRISTMAS TREE OVERLAY (`x = 0.50 * pw`!) + 5 Wrapped Gift Boxes!
    const greatTreeX = Math.round(pw * 0.50);
    const greatTreeY = getGroundY(greatTreeX, 'arctic-tundra', pw, ph) + 1;
    const greatTreeH = Math.min(92, Math.max(68, Math.round(ph * 0.255)));
    drawArcticDioramaHeroTree(greatTreeX, greatTreeY, greatTreeH, time);

    drawArcticDioramaGiftBox(greatTreeX - 22, greatTreeY, 10, 9, '#dc2626', '#fde047', '#991b1b');
    drawArcticDioramaGiftBox(greatTreeX - 10, greatTreeY, 9, 8, '#16a34a', '#ef4444', '#14532d');
    drawArcticDioramaGiftBox(greatTreeX + 3, greatTreeY, 10, 9, '#2563eb', '#ffffff', '#1e40af');
    drawArcticDioramaGiftBox(greatTreeX + 15, greatTreeY, 8, 7, '#a855f7', '#fde047', '#6b21a8');
    drawArcticDioramaGiftBox(cabX + 12, cabY, 8, 7, '#a855f7', '#fde047', '#6b21a8');

    // 2B. Festive North-Pole Wooden Lantern Post on right riverbank (`x = 0.688`) balancing the left Snowman!
    const npX = Math.round(pw * 0.688);
    const npY = getGroundY(npX, 'arctic-tundra', pw, ph) + 1;
    const npPulse = 0.88 + 0.12 * Math.sin(time * 0.005);
    pRect(npX - 3, npY - 1, 9, 2, 'rgba(7, 13, 25, 0.30)');
    for (let y = 0; y < 22; y++) {
        pRect(npX, npY - y, 3, 1, Math.floor(y / 3) % 2 === 0 ? '#dc2626' : '#ffffff');
    }
    pRect(npX - 5, npY - 19, 13, 4, '#6e3f2a');
    pRect(npX - 4, npY - 18, 11, 2, '#945a3d');
    pRect(npX - 5, npY - 20, 11, 1, '#f0f9ff');
    drawArcGlow(npX + 1, npY - 25, isLightMode ? 9 : 18, [253, 224, 71], isLightMode ? 0.24 : 0.62, npPulse);
    pRect(npX - 1, npY - 27, 5, 5, '#4a291c');
    pRect(npX, npY - 26, 3, 3, '#f59e0b');
    pRect(npX + 1, npY - 25, 1, 2, '#fef9c3');
    pRect(npX - 2, npY - 28, 7, 1, '#f0f9ff');
    drawArcticDioramaGiftBox(npX + 8, npY, 9, 8, '#ef4444', '#fde047', '#991b1b');

    // 3. Natural-Shaded Classic Snowman with Tipping Hat on left riverbank (`x = 0.305`)
    const snowX = Math.max(Math.round(pw * 0.305), 144);
    const snowY = getGroundY(snowX, 'arctic-tundra', pw, ph) + 1;
    const snowReact = getReactionFn ? getReactionFn('arctic_snowman', time) : null;
    const armWave = snowReact ? Math.round(Math.sin(snowReact.progress * Math.PI * 6) * 2) : (Math.sin(time * 0.0024) > 0.5 ? -1 : 0);
    const hatLift = snowReact ? -Math.round(Math.sin(snowReact.progress * Math.PI) * 5) : 0;

    pRect(snowX - 9, snowY - 1, 19, 3, 'rgba(15, 28, 52, 0.30)');
    const smImg = getBakedSnowman(isLightMode, armWave);
    ctx.drawImage(smImg, snowX - 14, snowY - 35);
    pRect(snowX - 6, snowY - 29 + hatLift, 13, 2, '#0f172a');
    pRect(snowX - 4, snowY - 34 + hatLift, 9, 5, '#1e293b');
    pRect(snowX - 4, snowY - 30 + hatLift, 9, 1, '#ef4444');
    if (snowReact) {
        pRect(snowX - 11, snowY - 32, 2, 2, '#e0f2fe');
        pRect(snowX + 9, snowY - 31, 2, 2, '#ffffff');
    }
    if (registerHitboxFn) {
        registerHitboxFn('arctic_snowman', snowX - 13, snowY - 35, snowX + 14, snowY + 3, 2);
    }
    drawArcticDioramaGiftBox(snowX + 12, snowY, 8, 7, '#ef4444', '#ffffff', '#991b1b');

    // 4. 3 Clean Zero-Overlap Peppermint Candy Canes
    drawArcticDioramaCandyCane(Math.round(pw * 0.185), ledges[1].yFn(Math.round(pw * 0.185)), 19, 1);
    drawArcticDioramaCandyCane(Math.round(pw * 0.822), ledges[4].yFn(Math.round(pw * 0.822)), 19, -1);
    const cRightX = npX + 22;
    drawArcticDioramaCandyCane(cRightX, getGroundY(cRightX, 'arctic-tundra', pw, ph), 21, -1);

    // 5. 3 Hand-Crafted Storybook Christmas Elves (patrol gently, swing lantern & cheer joyfully!)
    const drawElfActor = (elfId, homeX, yFn, hatHex, tunicHex, baseDir, phaseOff, holdLantern, patrolAmp) => {
        const react = getReactionFn ? getReactionFn(elfId, time) : null;
        const patrolAng = time * 0.00050 + phaseOff * Math.PI * 2;
        const patrolWave = Math.sin(patrolAng);
        const isMoving = Math.abs(Math.cos(patrolAng)) > 0.38 && patrolAmp > 0;
        const ex = Math.round(homeX + patrolWave * patrolAmp);
        const ey = yFn(ex) + 1;
        const dir = isMoving ? (Math.cos(patrolAng) >= 0 ? 1 : -1) : baseDir;
        const step = isMoving ? (1 + (Math.floor(time * 0.0065 + phaseOff * 5) % 2)) : 0;
        const hop = react ? -Math.round(Math.abs(Math.sin(react.progress * Math.PI * 2)) * 6)
            : (isMoving && Math.sin(time * 0.013) > 0.6 ? -1 : 0);
        const blink = !react && ((time + Math.round(phaseOff * 2000)) % 4900) > 4720;
        const by = ey + hop;

        pRect(ex - 4, ey, 9, 2, 'rgba(7, 13, 25, 0.28)');
        const eImg = getBakedChristmasElf(hatHex, tunicHex, dir, blink, step);
        ctx.drawImage(eImg, ex - 8, by - 22);
        if (holdLantern) {
            const waveOff = (react || isMoving) ? Math.round(Math.sin(time * 0.012) * 1.2) : 0;
            const lx = ex + dir * 6;
            const ly = by - 9 + waveOff;
            drawArcGlow(lx + 1, ly + 1, react ? 10 : 8, [253, 224, 71], react ? 0.72 : 0.46, 1.0);
            pRect(lx, ly - 1, 3, 4, '#451a03');
            pRect(lx, ly, 2, 2, '#fde047');
        }
        if (react) {
            pRect(ex - 5, by - 23, 2, 2, '#fde047');
            pRect(ex + 5, by - 22, 2, 2, '#ffffff');
        }
        if (registerHitboxFn) {
            registerHitboxFn(elfId, ex - 8, ey - 23, ex + 8, ey + 3, 2);
        }
    };

    const valleyYFn = (x) => getGroundY(x, 'arctic-tundra', pw, ph);
    drawElfActor('arctic_elf_1', Math.round(pw * 0.790), ledges[5].yFn, '#dc2626', '#16a34a', -1, 0.1, true, 5);
    drawElfActor('arctic_elf_2', npX - 20, valleyYFn, '#16a34a', '#dc2626', -1, 0.4, false, 7);
    const elf3HomeX = snowX - 27;
    if (elf3HomeX > 110) {
        drawElfActor('arctic_elf_3', elf3HomeX, valleyYFn, '#2563eb', '#15803d', 1, 0.7, false, 6);
    }
}

// ============================================================================
// BÖLÜM SONU: YARISI DONMUŞ DERELİ KUTUP DİORAMA MOTORU (ARC_V4)
// ============================================================================
