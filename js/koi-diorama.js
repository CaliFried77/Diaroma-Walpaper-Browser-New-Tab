<<<<<<< HEAD
import { ctx, pRect, pw, ph, setSceneFill } from './07-habitat-state.js';
=======
import { ctx, pRect, pw, ph } from './07-habitat-state.js';
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
import { isLightMode } from './01-core-ui.js';
import { getGroundY } from './habitat-geometry.js';
import { getLiveWeatherState } from './03-weather.js';
import { hash2i } from './pixel-shaders.js';
import { isGpuCompositorActive, pushGpuWaterRipple } from './pixel-gpu-engine.js';

<<<<<<< HEAD
/* KOI DIORAMA — Museum-Grade Kyoto Zen Garden & Koi Pond Engine
   High-speed Uint32Array ImageData + LRU cached bathymetry, Kyoto stone embankment,
   3-tier stone pagoda, vermilion Torii gate, arched Taiko bridge, crimson Momiji maple,
   Yukimi-dōrō lantern, weather-native rain ripples / winter snow, animated Shishi-odoshi
   bamboo clapper, hand-crafted Zen Pond Terrapin, and mythic Kyoto Mizuchi water-serpent. */
=======
/* KOI DIORAMA — Museum-Grade Kyoto Zen Garden & Mirror Koi Pond Engine (Tenryū-ji × Ginkaku-ji × Shogun)
   100% Unified 35°-Elevated Scenic Landscape Perspective (ZERO top-down vs side-view perspective clash!):
   - Upper 42% (y = 0 .. waterlineY):
     * Live Kyoto sky (sun, moon phase, stars & soft Hiroshige woodblock clouds / misty cedar mountains)
     * Distant misty Arashiyama 5-tier wooden Pagoda (Gojū-no-tō) properly scaled on the pine hillside
     * Far-left plastered earthen temple wall (Tsukiji-bei) & raked white gravel Karesansui Zen rock garden
     * Hero Kyoto Zen Tea Pavilion (Chashitsu / Shoin-zukuri) with curved double-tier Irimoya tiled roof,
       glowing warm shōji lattice screens, circular Marumado Zen window, cantilevered wooden engawa veranda
       supported by real timber pilings standing in the pond, and gently swaying paper Chōchin eaves lantern
     * Open glistening water channel crossed by an arched vermilion Taiko-bashi Drum Bridge with golden giboshi
       finials connecting the Pavilion terrace to the mossy Hōrai-jima Sanctuary Island
     * Mossy Hōrai-jima pine island with cloud-pruned Japanese Black Pine (Niwaki), granite shrine steps,
       and Vermilion Myōjin Torii Gate opening into the Arashiyama tall emerald bamboo forest
   - Lower 58% (y = waterlineY .. ph):
     * Full live horizontal-wave Mirror Pond Reflection pass reflecting the live sky, sun/moon, clouds,
       glowing Tea Pavilion, vermilion bridge, Momiji maple & Torii gate into translucent jade-indigo water!
     * Grounded foreground mossy Kyoto shoreline banks (drawn cleanly OVER the water reflection):
       - Left bank: gnarled crimson autumn Momiji Japanese maple rooted solidly in mossy earth + shoreline boulders
       - Right bank: sculpted 3-legged Yukimi-dōrō stone lantern, working rocking Shishi-odoshi bamboo water
         clapper fed by a mossy spout into a stone Tsukubai basin, basking Zen Terrapin & foreground bamboo!
     * Mythic Kyoto Mizuchi water-serpent patrolling strictly inside the outer pond cove perimeter! */
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)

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
<<<<<<< HEAD
=======
    if (sa <= 0.002) return dst;
    if (sa >= 0.996) return (255 << 24) | ((sb & 255) << 16) | ((sg & 255) << 8) | (sr & 255);
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
    const da = (dst >>> 24) & 255;
    if (da === 0) return koiRgbaToU32(sr, sg, sb, sa);
    const inv = 1 - sa;
    const dr = dst & 255;
    const dg = (dst >>> 8) & 255;
    const db = (dst >>> 16) & 255;
<<<<<<< HEAD
    const nr = Math.round(sr * sa + dr * inv);
    const ng = Math.round(sg * sa + dg * inv);
    const nb = Math.round(sb * sa + db * inv);
    const na = Math.min(255, Math.round(da + (255 - da) * sa));
    return (na << 24) | (nb << 16) | (ng << 8) | nr;
=======
    const outA = sa + (da / 255) * inv;
    const nr = Math.round((sr * sa + dr * (da / 255) * inv) / Math.max(0.001, outA));
    const ng = Math.round((sg * sa + dg * (da / 255) * inv) / Math.max(0.001, outA));
    const nb = Math.round((sb * sa + db * (da / 255) * inv) / Math.max(0.001, outA));
    return (Math.min(255, Math.round(outA * 255)) << 24) | (nb << 16) | (ng << 8) | nr;
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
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
<<<<<<< HEAD
=======
    const blendPx = (x, y, sr, sg, sb, sa) => {
        const ix = Math.round(x);
        const iy = Math.round(y);
        if (ix >= 0 && ix < w && iy >= 0 && iy < h) {
            const idx = iy * w + ix;
            data[idx] = koiBlendU32(data[idx], sr, sg, sb, sa);
        }
    };
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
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
<<<<<<< HEAD
    return { w, h, data, setPx, fillRect, blendRect, toCanvas };
=======
    return { w, h, data, setPx, fillRect, blendPx, blendRect, toCanvas };
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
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

<<<<<<< HEAD
// ============================================================================
// BÖLÜM BAŞI: KYOTO ZEN PALETLERİ & HAVA DURUMU MODU
// ============================================================================

=======
/** Smooth circular radial glow helper (ZERO rectangular bounding box!) */
function koiDrawSoftGlow(cx, cy, radius, rC, gC, bC, peakAlpha) {
    if (peakAlpha <= 0.005 || radius < 2) return;
    if (ctx && typeof ctx.createRadialGradient === 'function' && typeof ctx.arc === 'function') {
        ctx.save();
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
        grad.addColorStop(0.0, `rgba(${rC}, ${gC}, ${bC}, ${peakAlpha.toFixed(3)})`);
        grad.addColorStop(0.38, `rgba(${rC}, ${gC}, ${bC}, ${(peakAlpha * 0.44).toFixed(3)})`);
        grad.addColorStop(0.75, `rgba(${rC}, ${gC}, ${bC}, ${(peakAlpha * 0.12).toFixed(3)})`);
        grad.addColorStop(1.0, `rgba(${rC}, ${gC}, ${bC}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}

// ============================================================================
// BÖLÜM BAŞI: KYOTO ZEN GEOMETRİSİ, HAVA DURUMU & HUE-SHIFTED PALETLER
// ============================================================================

/** Unified scenic Kyoto pond horizon / far waterline (42% height — gives 42% glorious sky/mountains/temples + 58% mirror pond!) */
export function getKoiWaterlineY(height = ph) {
    return Math.round(height * 0.42);
}

/** Shared Kyoto Zen Garden architectural landmarks (1:1 alignment across static bake, reflections, flora, koi & WebGL2!) */
export function getKoiLandmarks(width = pw, height = ph) {
    const waterlineY = getKoiWaterlineY(height);
    const pavCx = Math.round(width * 0.375);
    const pavW = Math.min(148, Math.round(width * 0.235));
    const pavRight = pavCx + Math.round(pavW * 0.5);
    const bridgeStartX = pavRight + 4;
    const bridgeEndX = Math.round(width * 0.662);
    const islandCx = Math.round(width * 0.790);
    const islandRx = Math.round(width * 0.148);
    const islandWaterY = waterlineY + 11;
    const toriiX = Math.round(width * 0.795);
    const pagodaX = Math.round(width * 0.585);
    const lanternX = width - 44;
    const lanternY = height - 18;
    const chouchinX = pavCx + Math.round(pavW * 0.40);
    const chouchinY = waterlineY - 19;
    return {
        waterlineY,
        pavCx,
        pavW,
        bridgeStartX,
        bridgeEndX,
        islandCx,
        islandRx,
        islandWaterY,
        toriiX,
        pagodaX,
        lanternX,
        lanternY,
        chouchinX,
        chouchinY,
    };
}

>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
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
<<<<<<< HEAD
        if (m === 'rain') return ['#182d33', '#15343b', '#102b33', '#0b2229', '#091b22'];
        if (m === 'snow') return ['#223845', '#1c3b47', '#15313d', '#0f2733', '#0b1e28'];
        if (m === 'overcast') return ['#224145', '#1d4547', '#163b3e', '#113035', '#0c2429'];
        if (m === 'clear') return ['#205759', '#195457', '#12464a', '#0d393e', '#092c32'];
        return ['#1d4f52', '#174c4f', '#113f44', '#0c3338', '#09272d'];
    }
    if (m === 'rain') return ['#050d14', '#071520', '#06121c', '#040e16', '#030a10'];
    if (m === 'snow') return ['#0a1624', '#0c1f30', '#091929', '#071421', '#050f1a'];
    return ['#06131c', '#091d2b', '#071824', '#05131e', '#040e17'];
=======
        if (m === 'rain') return ['#3c5361', '#536c78', '#6f8791', '#8ba0a6', '#a4b5b8'];
        if (m === 'snow') return ['#627c94', '#859eb3', '#adc2d1', '#cedde6', '#e6eff5'];
        if (m === 'overcast') return ['#587482', '#738f9b', '#93aba8', '#b5c4bd', '#d2dbd0'];
        if (m === 'clear') return ['#3d7d9e', '#63a3ba', '#98c7cc', '#c9dece', '#ebe3c7'];
        return ['#4984a1', '#6fa8bc', '#a2cacb', '#d0e0ce', '#eee6cc'];
    }
    if (m === 'rain') return ['#050a14', '#091324', '#0e1d30', '#14273b', '#1a3045'];
    if (m === 'snow') return ['#0a1426', '#11213b', '#1a3152', '#264369', '#35577d'];
    return ['#060d1f', '#0a1630', '#102242', '#173054', '#1f3d63'];
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
}

const KOI_PALETTES = {
    day: {
<<<<<<< HEAD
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
=======
        // Layered Arashiyama misty mountain silhouettes (atmospheric perspective!)
        mtnFar: ['#6b8d9c', '#7fa0ab', '#98b4b8'],
        mtnMid: ['#3e636e', '#4f767c', '#638b8c', '#7ea39e'],
        mtnNear: ['#244442', '#31594e', '#43705a', '#5a8a68'],
        // Kyoto temple roof tiles (kawara slate), aged hinoki timber, plaster wall, shōji screens
        tile: ['#1b232b', '#2b3640', '#3f4d59', '#5a6b78', '#7d8f9c'],
        wood: ['#241614', '#3b241e', '#59372a', '#7a4f3b', '#9c6c52'],
        plaster: ['#9fa399', '#c2c4b8', '#dedfd2', '#f2f0e4'],
        gravel: ['#96a1a0', '#b5beba', '#cfd6d0', '#e8ece4', '#f7f8f2'],
        shoji: ['#d9c9a3', '#ede0be', '#faf0d2', '#fffbe6'],
        shojiGlow: ['#e8a638', '#f5c758', '#ffe38a', '#fff8cc'],
        // Pond bathymetry & reflection glaze
        waterDeep: ['#0b2630', '#103540', '#174852', '#205c63', '#2c7275'],
        waterShallow: ['#21585c', '#2e6e6c', '#3f857b', '#569c8b'],
        stone: ['#242b30', '#3a444a', '#556166', '#758285', '#9aa6a6'],
        cobble: ['#14343b', '#1e474f', '#2b5d61', '#3d7474', '#548c86'],
        moss: ['#192e1f', '#28472b', '#3e6637', '#5a8744', '#7eab58'],
        bark: ['#1e151a', '#322226', '#4d3536', '#694b46', '#87655b'],
        maple: ['#4d1118', '#7d1b22', '#b52b2b', '#de4835', '#f57d42'],
        vermilion: ['#4d110e', '#801c16', '#b82d23', '#e04938', '#f5755b'],
        gold: ['#6e4a12', '#a8741c', '#d99e2b', '#f2cb57', '#fff2a6'],
        pine: ['#1a3327', '#274a35', '#386344', '#4f7f55', '#6fa16d'],
        bamboo: ['#1c3621', '#2d5430', '#457541', '#669656', '#90ba70'],
        snow: ['#8da4b8', '#b5cadb', '#dce8f2', '#f6fafe'],
        lanternGlowRgb: [252, 200, 88],
        mistRgb: '218, 232, 228',
    },
    night: {
        mtnFar: ['#0d1c36', '#132747', '#1a3359'],
        mtnMid: ['#091529', '#0f213b', '#172f4f', '#213e63'],
        mtnNear: ['#06111f', '#0b1d2e', '#122b3d', '#1c3c4f'],
        tile: ['#090f1a', '#131d2e', '#1f2e45', '#304461', '#486080'],
        wood: ['#100a10', '#1d131a', '#2e1e26', '#452e36', '#5e424a'],
        plaster: ['#303c4f', '#46566e', '#61758f', '#8298b0'],
        gravel: ['#243447', '#35495e', '#4b637a', '#688299', '#8aa4b8'],
        shoji: ['#c4781d', '#e8a238', '#fad064', '#fff2b0'],
        shojiGlow: ['#d9821e', '#f5b038', '#ffd86b', '#fff5bd'],
        waterDeep: ['#040d18', '#061526', '#0a2036', '#102d47', '#173c59'],
        waterShallow: ['#0b2236', '#113047', '#19415c', '#245470'],
        stone: ['#0d141f', '#192433', '#2a394c', '#405369', '#5c738a'],
        cobble: ['#071624', '#0c2233', '#143147', '#1e425c', '#2c5775'],
        moss: ['#09171a', '#112726', '#1d3d36', '#2c5749', '#41735f'],
        bark: ['#0d0a12', '#1a1421', '#2a2030', '#3e3042', '#564559'],
        maple: ['#260a14', '#471222', '#6e1c2f', '#962e3f', '#bf4a56'],
        vermilion: ['#290a0d', '#4d1418', '#752024', '#9e3335', '#c44f4b'],
        gold: ['#4a310c', '#7a5215', '#b07b22', '#e0b048', '#fae28c'],
        pine: ['#07121a', '#0f2029', '#19303b', '#26444f', '#385c66'],
        bamboo: ['#0b1a18', '#152e27', '#224739', '#34614c', '#4b7d63'],
        snow: ['#56708c', '#7a97b3', '#a8c2d9', '#d9e8f5'],
        lanternGlowRgb: [252, 186, 62],
        mistRgb: '126, 162, 192',
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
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
<<<<<<< HEAD
// BÖLÜM BAŞI: STATİK KYOTO ZEN BAHÇESİ & GÖLET TABANI (UINT32 + LRU CACHE)
// ============================================================================

const koiStaticLRU = new Map();

function paintKoiStoneBoulder(surf, cx, cy, rx, ry, stoneRamp, mossRamp, snowRamp, hasSnow, seed) {
=======
// BÖLÜM BAŞI: KYOTO GÖKYÜZÜ BULUTLARI & VADİ SİSİ (ARKA PLAN CANLI KATMAN)
// ============================================================================

export function drawKoiCloudscape(time) {
    const light = isLightMode;
    const mode = getKoiWeatherMode();
    const wl = getKoiWaterlineY(ph);
    const isRainy = mode === 'rain';
    const isOvercast = mode === 'overcast';
    const isSnowy = mode === 'snow';

    // 0. Delicate twinkling Kyoto night stars in the upper indigo sky (clear & serene!)
    if (!light && !isRainy && !isOvercast) {
        const starMaxY = Math.max(18, Math.floor(wl * 0.48));
        for (let s = 0; s < 22; s++) {
            const sx = Math.round(hash2i(s * 17, 911) * (pw - 24) + 12);
            const sy = Math.round(hash2i(s * 29, 433) * starMaxY + 4);
            const tw = 0.28 + 0.55 * (0.5 + 0.5 * Math.sin(time * 0.0018 + s * 2.17));
            const warm = (s % 4 === 0);
            pRect(sx, sy, 1, 1, warm ? `rgba(255, 240, 200, ${tw.toFixed(2)})` : `rgba(210, 232, 255, ${tw.toFixed(2)})`);
        }
    }

    // 1. Sculpted billowy Hiroshige / Ghibli Kyoto clouds gliding softly across the mountain sky!
    const cloudCount = isRainy || isOvercast ? 5 : (mode === 'clear' ? 3 : 4);
    const cRim = light
        ? (isRainy ? 'rgba(196, 210, 214, 0.36)' : 'rgba(255, 251, 240, 0.58)')
        : (isRainy ? 'rgba(38, 56, 78, 0.30)' : 'rgba(92, 128, 166, 0.24)');
    const cMid = light
        ? (isRainy ? 'rgba(160, 178, 186, 0.32)' : 'rgba(232, 238, 232, 0.44)')
        : (isRainy ? 'rgba(26, 40, 60, 0.26)' : 'rgba(54, 82, 118, 0.20)');
    const cBot = light
        ? (isRainy ? 'rgba(122, 144, 156, 0.26)' : 'rgba(182, 204, 208, 0.30)')
        : (isRainy ? 'rgba(16, 28, 46, 0.24)' : 'rgba(28, 46, 74, 0.18)');

    const drawPuff = (px, py, rx, ry, col) => {
        for (let dy = -ry; dy <= ry; dy++) {
            const span = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / Math.max(1, ry * ry))));
            if (span > 0) pRect(px - span, py + dy, span * 2, 1, col);
        }
    };

    for (let i = 0; i < cloudCount; i++) {
        const span = pw + 220;
        const speed = 0.0020 + (i % 3) * 0.0007;
        const cx = Math.round(((i * 193 + 64 + time * speed) % span) - 110);
        const cy = Math.round(18 + (i * 17) % Math.max(20, Math.floor(wl * 0.34)));
        const sc = 0.85 + (i % 3) * 0.20;
        // Soft billowing cumulus silhouette with calm misty horizontal underside (ZERO flat 2px lines!)
        drawPuff(cx, cy + 2, Math.round(28 * sc), Math.round(4 * sc), cBot);
        drawPuff(cx - Math.round(16 * sc), cy + 1, Math.round(15 * sc), Math.round(4 * sc), cMid);
        drawPuff(cx + Math.round(17 * sc), cy + 1, Math.round(14 * sc), Math.round(3 * sc), cMid);
        drawPuff(cx - Math.round(5 * sc), cy - 1, Math.round(16 * sc), Math.round(6 * sc), cMid);
        drawPuff(cx + Math.round(8 * sc), cy, Math.round(13 * sc), Math.round(5 * sc), cMid);
        // Sunlit/moonlit warm billowy upper puffs
        drawPuff(cx - Math.round(6 * sc), cy - 3, Math.round(12 * sc), Math.round(4 * sc), cRim);
        drawPuff(cx + Math.round(7 * sc), cy - 2, Math.round(9 * sc), Math.round(3 * sc), cRim);
        // Delicate tapered trailing Kyoto silk wisp
        pRect(cx - Math.round(34 * sc), cy + 2, Math.round(68 * sc), 1, cBot);
    }

    // 2. Soft Kyoto cedar valley mist veil drifting poetically between mountain ridges
    const mistA = isRainy ? 0.14 : (isSnowy ? 0.15 : (isOvercast ? 0.11 : (light ? 0.08 : 0.06)));
    const mistCol = light ? `rgba(232, 242, 238, ${mistA})` : `rgba(74, 114, 152, ${mistA})`;
    for (let m = 0; m < 4; m++) {
        const mx = Math.round(((m * 184 + time * (0.0018 + m * 0.0004)) % (pw + 160)) - 80);
        const my = Math.round(wl * (0.58 + (m % 2) * 0.11));
        drawPuff(mx + 42, my, 44 + (m % 2) * 16, 3, mistCol);
    }
}

// ============================================================================
// BÖLÜM BAŞI: STATİK KYOTO ZEN BAHÇESİ MİMARİSİ & KIYI KATMANLARI (UINT32 + LRU)
// ============================================================================

const koiBundleLRU = new Map();

function paintKoiStoneBoulder(surf, cx, cy, rx, ry, stoneRamp, mossRamp, snowRamp, hasSnow, seed, drawWaterShadow = true) {
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
    const x0 = Math.max(0, Math.floor(cx - rx - 2));
    const x1 = Math.min(surf.w - 1, Math.ceil(cx + rx + 2));
    const y0 = Math.max(0, Math.floor(cy - ry - 2));
    const y1 = Math.min(surf.h - 1, Math.ceil(cy + ry + 3));

<<<<<<< HEAD
    surf.blendRect(cx - rx - 1, cy + Math.round(ry * 0.35), rx * 2 + 3, Math.max(3, Math.round(ry * 0.7)), 3, 12, 18, 0.44);
=======
    if (drawWaterShadow) {
        surf.blendRect(cx - rx - 1, cy + Math.round(ry * 0.35), rx * 2 + 3, Math.max(3, Math.round(ry * 0.7)), 3, 12, 18, 0.44);
    }
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)

    for (let y = y0; y <= y1; y++) {
        const ny = (y - cy) / Math.max(1, ry);
        const row = y * surf.w;
        for (let x = x0; x <= x1; x++) {
            const nx = (x - cx) / Math.max(1, rx);
<<<<<<< HEAD
            const warp = (koiFastNoise(x * 0.22 + seed, y * 0.22 + seed * 0.7) - 0.5) * 0.24;
=======
            const warp = (koiFastNoise(x * 0.22 + seed, y * 0.22 + seed * 0.7) - 0.5) * 0.26;
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
            const d = nx * nx + ny * ny + warp;
            if (d > 1.0) continue;

            const nVal = koiFastFbm(x * 0.16 + seed, y * 0.16 + seed * 1.3);
<<<<<<< HEAD
            const lightDot = -nx * 0.50 - ny * 0.68 + (nVal - 0.5) * 0.48 + (koiBayer(x, y) - 0.5) * 0.18;
            let col;
            if (hasSnow && ny < -0.25 && nVal > 0.34) {
                col = ny < -0.55 ? snowRamp[3] : snowRamp[2];
            } else if (ny < -0.18 && nVal > 0.48 && Math.abs(nx) < 0.75) {
                col = ny < -0.52 ? mossRamp[4] : (lightDot > 0.15 ? mossRamp[3] : mossRamp[2]);
=======
            const lightDot = -nx * 0.48 - ny * 0.68 + (nVal - 0.5) * 0.46 + (koiBayer(x, y) - 0.5) * 0.16;
            let col;
            if (hasSnow && ny < -0.22 && nVal > 0.32) {
                col = ny < -0.52 ? snowRamp[3] : snowRamp[2];
            } else if (ny < -0.16 && nVal > 0.46 && Math.abs(nx) < 0.78) {
                col = ny < -0.50 ? mossRamp[4] : (lightDot > 0.15 ? mossRamp[3] : mossRamp[2]);
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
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
<<<<<<< HEAD
            const lump = (koiFastNoise(x * 0.35 + seed, y * 0.35 + seed * 0.6) - 0.5) * 0.38;
            const d = nx * nx + ny * ny + lump;
            if (d > 1.0) continue;
            const lightDot = -nx * 0.45 - ny * 0.75 + (koiFastNoise(x * 0.5 + seed, y * 0.5) - 0.5) * 0.35 + (koiBayer(x, y) - 0.5) * 0.22;
            if (hasSnow && ny < -0.35 && lightDot > 0.25) {
                surf.data[row + x] = ny < -0.62 ? snowRamp[3] : snowRamp[2];
=======
            const lump = (koiFastNoise(x * 0.35 + seed, y * 0.35 + seed * 0.6) - 0.5) * 0.42;
            const d = nx * nx + ny * ny + lump;
            if (d > 1.0) continue;
            const lightDot = -nx * 0.42 - ny * 0.74 + (koiFastNoise(x * 0.5 + seed, y * 0.5) - 0.5) * 0.34 + (koiBayer(x, y) - 0.5) * 0.20;
            if (hasSnow && ny < -0.32 && lightDot > 0.22) {
                surf.data[row + x] = ny < -0.58 ? snowRamp[3] : snowRamp[2];
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
            } else {
                const idx = Math.max(0, Math.min(ramp.length - 1, Math.floor((lightDot + 0.62) * 3.2)));
                surf.data[row + x] = ramp[idx];
            }
        }
    }
}

<<<<<<< HEAD
function buildKoiStaticCanvas(width, height, light, wxMode) {
    const key = `${width}|${height}|${light ? 1 : 0}|${wxMode}`;
    const cached = koiLruGet(koiStaticLRU, key);
    if (cached) return cached;

    const u = getKoiPalU32(light);
=======
/** Organic serrated multi-lobed Kyoto Momiji autumn maple canopy pad (ZERO smooth oval pancakes!) */
function paintKoiMapleCanopyPad(surf, cx, cy, rx, ry, ramp, snowRamp, hasSnow, seed) {
    const subLobes = [
        { ox: -Math.round(rx * 0.52), oy: Math.round(ry * 0.22), lx: Math.max(5, Math.round(rx * 0.52)), ly: Math.max(4, Math.round(ry * 0.62)), s: seed + 11 },
        { ox: Math.round(rx * 0.54), oy: Math.round(ry * 0.26), lx: Math.max(5, Math.round(rx * 0.48)), ly: Math.max(4, Math.round(ry * 0.58)), s: seed + 23 },
        { ox: -Math.round(rx * 0.22), oy: -Math.round(ry * 0.18), lx: Math.max(6, Math.round(rx * 0.56)), ly: Math.max(4, Math.round(ry * 0.68)), s: seed + 37 },
        { ox: Math.round(rx * 0.24), oy: -Math.round(ry * 0.10), lx: Math.max(6, Math.round(rx * 0.52)), ly: Math.max(4, Math.round(ry * 0.64)), s: seed + 53 },
        { ox: 0, oy: Math.round(ry * 0.14), lx: Math.max(6, Math.round(rx * 0.62)), ly: Math.max(4, Math.round(ry * 0.56)), s: seed + 71 },
    ];
    for (let li = 0; li < subLobes.length; li++) {
        const lb = subLobes[li];
        const x0 = Math.max(0, Math.floor(cx + lb.ox - lb.lx - 2));
        const x1 = Math.min(surf.w - 1, Math.ceil(cx + lb.ox + lb.lx + 2));
        const y0 = Math.max(0, Math.floor(cy + lb.oy - lb.ly - 2));
        const y1 = Math.min(surf.h - 1, Math.ceil(cy + lb.oy + lb.ly + 2));
        for (let y = y0; y <= y1; y++) {
            const ny = (y - (cy + lb.oy)) / Math.max(1, lb.ly);
            const row = y * surf.w;
            for (let x = x0; x <= x1; x++) {
                const nx = (x - (cx + lb.ox)) / Math.max(1, lb.lx);
                const ang = Math.atan2(ny, nx);
                // Serrated Japanese maple palmate scallop along outer perimeter!
                const serrate = Math.sin(ang * 5.0 + lb.s) * 0.15 + (koiFastNoise(x * 0.48 + lb.s, y * 0.48) - 0.5) * 0.44;
                const d = nx * nx + ny * ny + serrate;
                if (d > 1.0) continue;
                // Delicate translucent air-gaps inside the outer maple skirt!
                if (d > 0.78 && hash2i(x * 3 + lb.s, y * 5) < 0.24) continue;
                const gNy = (y - cy) / Math.max(1, ry);
                const gNx = (x - cx) / Math.max(1, rx);
                const leafTex = (koiFastNoise(x * 0.52 + lb.s, y * 0.52) - 0.5) * 0.42;
                const lightDot = -gNx * 0.36 - gNy * 0.78 + leafTex + (koiBayer(x, y) - 0.5) * 0.18;
                if (hasSnow && gNy < -0.28 && lightDot > 0.28) {
                    surf.data[row + x] = gNy < -0.55 ? snowRamp[3] : snowRamp[2];
                } else {
                    const idx = Math.max(0, Math.min(ramp.length - 1, Math.floor((lightDot + 0.58) * 3.15)));
                    surf.data[row + x] = ramp[idx];
                }
            }
        }
    }
}

/** Paints a sculpted curved Japanese tiled roof tier (Irimoya / Pagoda kawara tiles + upturned eaves!) */
function koiPaintCurvedRoof(surf, cx, eaveY, halfW, roofH, tileRamp, snowRamp, hasSnow, drawCrest = true) {
    for (let dy = 0; dy <= roofH; dy++) {
        const t = dy / Math.max(1, roofH); // 0 = top ridge, 1 = broad bottom eave
        // Authentic concave Japanese roof sweep (narrow ridge flaring gracefully outward to upturned eaves!)
        const topW = Math.max(2, Math.round(halfW * 0.42));
        const span = Math.round(topW + Math.pow(t, 0.85) * (halfW - topW));
        const y = eaveY - roofH + dy;
        for (let dx = -span; dx <= span; dx++) {
            const u = dx / Math.max(1, span);
            // Graceful upward curl at outer eave tips!
            const tipLift = t > 0.65 && Math.abs(u) > 0.72
                ? Math.round(((Math.abs(u) - 0.72) / 0.28) * 3.2 * ((t - 0.65) / 0.35))
                : 0;
            const py = y - tipLift;
            const isTileRib = (Math.abs(dx) % 3 === 0) && dy > 1;
            const isEaveEdge = dy >= roofH - 1;
            let col;
            if (hasSnow && dy < roofH - 1 && (dy < roofH * 0.55 || koiFastNoise(cx + dx * 0.3, py * 0.3) > 0.38)) {
                col = dy <= 2 ? snowRamp[3] : snowRamp[2];
            } else if (dy === 0 && drawCrest) {
                col = tileRamp[4]; // ridge beam highlight
            } else if (isEaveEdge) {
                col = tileRamp[0]; // shadowed eave underside
            } else if (isTileRib) {
                col = u < 0.15 ? tileRamp[3] : tileRamp[1];
            } else {
                col = u < -0.25 ? tileRamp[3] : (u < 0.25 ? tileRamp[2] : tileRamp[1]);
            }
            surf.setPx(cx + dx, py, col);
        }
    }
    // Carved ridge end finials (Onigawara) on left & right ends of top ridge!
    if (drawCrest) {
        const topW = Math.max(2, Math.round(halfW * 0.42));
        surf.fillRect(cx - topW - 1, eaveY - roofH - 2, 2, 3, tileRamp[3]);
        surf.fillRect(cx + topW, eaveY - roofH - 2, 2, 3, tileRamp[2]);
    }
}

/** Paints a distant misty 5-Tier Wooden Kyoto Pagoda (Gojū-no-tō) rising out of Arashiyama pine hills! */
function koiPaintDistantPagoda(surf, cx, baseY, u, isSnowy, light) {
    const T = u.mtnMid;
    const R = u.tile;
    const W = u.wood;
    const tiers = 5;
    for (let i = 0; i < tiers; i++) {
        const ty = baseY - i * 9;
        const hw = 14 - i * 1.6;
        // Core timber story wall
        const coreW = Math.max(4, Math.round(hw * 0.56));
        surf.fillRect(cx - coreW, ty - 7, coreW * 2, 7, W[1]);
        surf.fillRect(cx - coreW, ty - 7, Math.max(2, coreW - 1), 7, W[2]);
        // Tiny glowing temple window lantern on lower 3 tiers at Night!
        if (!light && i < 3) {
            surf.fillRect(cx - 1, ty - 5, 2, 2, u.shojiGlow[2]);
        }
        // Upturned curved tiled pagoda eave
        koiPaintCurvedRoof(surf, cx, ty - 6, Math.round(hw), 4, light ? [T[0], R[1], R[2], R[3], R[4]] : R, u.snow, isSnowy, false);
    }
    // Iconic slender gilded bronze Pagoda spire (Sōrin) with ringed hōrin disks!
    const topY = baseY - tiers * 9 - 2;
    surf.fillRect(cx, topY - 12, 1, 12, u.gold[light ? 2 : 3]);
    surf.fillRect(cx - 1, topY - 4, 3, 1, u.gold[3]);
    surf.fillRect(cx - 1, topY - 7, 3, 1, u.gold[3]);
    surf.setPx(cx, topY - 13, u.gold[4]);
}

/**
 * Paints the HERO KYOTO ZEN TEMPLE TEA PAVILION (Chashitsu / Shoin-zukuri Pavilion):
 * - Double-tiered sweeping curved dark-slate Irimoya roof
 * - Warm glowing Shōji lattice sliding doors & circular Marumado Zen window
 * - Cantilevered wooden Engawa veranda deck on real cedar stilt pilings standing IN the mirror pond!
 */
function koiPaintKyotoTeaPavilion(surf, lm, u, isSnowy, light) {
    const cx = lm.pavCx;
    const wl = lm.waterlineY;
    const pavW = lm.pavW;
    const hw = Math.round(pavW * 0.5);

    const W = u.wood;
    const T = u.tile;
    const P = u.plaster;
    const S = light ? u.shoji : u.shojiGlow;

    // 1. Mossy Kyoto Stone Embankment Terrace (Ishigaki) beneath the main hall
    const deckY = wl - 11;
    for (let y = deckY + 2; y <= wl + 2; y++) {
        for (let x = cx - hw - 4; x <= cx + hw + 2; x++) {
            const rowIdx = Math.floor((y - deckY) / 4);
            const bx = x + (rowIdx & 1) * 5;
            const isMortar = ((y - deckY) % 4 === 0) || (bx % 9 === 0);
            const bSeed = Math.floor(bx / 9) * 19 + rowIdx * 29;
            const tone = hash2i(bSeed, 41) > 0.5 ? 2 : 1;
            const isWet = y >= wl - 1;
            surf.setPx(x, y, isMortar ? u.stone[0] : (isWet ? u.stone[0] : u.stone[tone]));
        }
    }

    // 2. Cantilevered Wooden Engawa Veranda Deck projecting over the pond on REAL timber pilings!
    const engLeft = cx - hw - 4;
    const engRight = cx + hw + 6;
    for (let px = engLeft + 6; px <= engRight - 6; px += 18) {
        surf.fillRect(px, deckY + 2, 3, wl + 6 - (deckY + 2), W[0]);
        surf.fillRect(px, deckY + 2, 1, wl + 5 - (deckY + 2), W[2]);
        // Subtle water surface ripple band around each submerged cedar stilt piling!
        surf.blendRect(px - 2, wl + 5, 7, 1, 210, 240, 236, light ? 0.38 : 0.22);
    }
    // Veranda timber beam & sunlit/shōji-lit cedar floor planks
    surf.fillRect(engLeft, deckY, engRight - engLeft, 3, W[1]);
    surf.fillRect(engLeft, deckY, engRight - engLeft, 1, light ? W[4] : u.gold[2]);
    surf.fillRect(engLeft, deckY + 3, engRight - engLeft, 1, W[0]);

    // 3. Lower Main Hall Structure: Aged Cedar Pillars, Cream Plaster Side Wing & Glowing Shōji Screens!
    const wallTopY = deckY - 22;
    // Left Zen Study Wing (white plaster wall + iconic circular Marumado Zen Enlightenment Window!)
    const wingLeft = cx - hw + 2;
    const wingW = Math.round(pavW * 0.28);
    surf.fillRect(wingLeft, wallTopY, wingW, 22, P[1]);
    surf.fillRect(wingLeft + 1, wallTopY + 1, wingW - 2, 20, P[2]);
    surf.fillRect(wingLeft, wallTopY + 16, wingW, 6, W[2]); // lower cedar wainscot
    // Authentic Kyoto Shoji Circular Marumado ("Window of Enlightenment") with slender bamboo Shitajimado reed lattice!
    const maruX = wingLeft + Math.round(wingW * 0.5);
    const maruY = wallTopY + 9;
    for (let dy = -5; dy <= 5; dy++) {
        for (let dx = -5; dx <= 5; dx++) {
            const d2 = dx * dx + dy * dy;
            if (d2 <= 25 && d2 >= 18) {
                surf.setPx(maruX + dx, maruY + dy, W[0]);
            } else if (d2 < 18) {
                // Slender vertical bamboo reeds + upper cross-tie (ZERO crosshair target!)
                const isReed = (dx === -2 || dx === 2) || (dy === -2 && Math.abs(dx) <= 3);
                const isShadowTwig = !light && ((dx === 1 && dy === 0) || (dx === 0 && dy === 1) || (dx === -1 && dy === 2));
                const paperCol = dy > 1 ? S[3] : (light ? S[1] : S[2]);
                surf.setPx(maruX + dx, maruY + dy, isReed ? W[2] : (isShadowTwig ? W[1] : paperCol));
            }
        }
    }

    // Center & Right Main Tea Hall: 4 Warm Glowing Shōji Lattice Sliding Panels (flush with left plaster wing, ZERO seam!)
    const hallLeft = wingLeft + wingW + 1;
    const hallRight = cx + hw - 2;
    const hallW = hallRight - hallLeft;
    const panelCount = 4;
    const panelW = Math.floor(hallW / panelCount);
    for (let i = 0; i < panelCount; i++) {
        const px = hallLeft + i * panelW;
        const pw0 = i === panelCount - 1 ? (hallRight - px) : panelW;
        // Dark timber door frame
        surf.fillRect(px, wallTopY, pw0, 22, W[0]);
        // Translucent Shōji paper interior (warm golden glow at Night!)
        for (let py = wallTopY + 2; py < deckY - 3; py++) {
            const isHBar = ((py - wallTopY) % 4 === 0);
            for (let x = px + 2; x < px + pw0 - 1; x++) {
                const isVBar = ((x - px) % 5 === 0);
                if (isHBar || isVBar) {
                    surf.setPx(x, py, W[1]);
                } else {
                    const warmP = (py - wallTopY) / 18;
                    const col = warmP > 0.55 ? S[3] : (warmP > 0.25 ? S[2] : S[1]);
                    surf.setPx(x, py, col);
                }
            }
        }
        // Lower cedar kick-panel (koshi-ita) on each shōji door
        surf.fillRect(px + 1, deckY - 4, pw0 - 2, 4, W[2]);
        surf.fillRect(px + 1, deckY - 4, pw0 - 2, 1, W[3]);
    }
    // Solid cedar corner wall & structural columns sealing the left join with the Karesansui wall!
    surf.fillRect(wingLeft - 4, wallTopY - 1, 4, 24, W[1]);
    surf.fillRect(wingLeft - 4, wallTopY - 1, 1, 24, W[0]);
    [wingLeft - 1, wingLeft + wingW, hallRight].forEach((colX) => {
        surf.fillRect(colX, wallTopY - 2, 3, 24, W[0]);
        surf.fillRect(colX + 1, wallTopY - 2, 1, 24, W[3]);
    });
    surf.fillRect(wingLeft - 4, wallTopY - 2, hallRight - wingLeft + 8, 3, W[0]);

    // Delicate wooden Engawa veranda railing (Kōran) along front deck, OPEN cleanly at right onto the flat Hirabashi bridge!
    const railEnd = engRight - 6;
    surf.fillRect(engLeft + 2, deckY - 5, railEnd - (engLeft + 2), 1, W[3]);
    surf.fillRect(engLeft + 2, deckY - 4, railEnd - (engLeft + 2), 1, W[1]);
    for (let rx = engLeft + 4; rx <= railEnd - 2; rx += 14) {
        surf.fillRect(rx, deckY - 6, 2, 6, W[2]);
        surf.setPx(rx, deckY - 7, u.gold[3]); // tiny brass post cap!
    }
    // Seamless right veranda bridgehead landing extension flush with the flat bridge deck
    surf.fillRect(engRight - 4, deckY, 8, 3, W[1]);
    surf.fillRect(engRight - 4, deckY, 8, 1, light ? W[4] : u.gold[2]);

    // 4. Lower Sweeping Curved Irimoya Eave Roof (extending cleanly past both sides of the veranda!)
    koiPaintCurvedRoof(surf, cx, wallTopY + 1, hw + 14, 11, T, u.snow, isSnowy, true);

    // 5. Upper Second-Story Kyoto Belvedere Clerestory Pavilion & Grand Sweeping Upper Roof!
    const upHW = Math.round(hw * 0.58);
    const upBotY = wallTopY - 9;
    const upTopY = upBotY - 14;
    surf.fillRect(cx - upHW, upTopY, upHW * 2, 17, W[1]);
    surf.fillRect(cx - upHW + 2, upTopY + 1, upHW * 2 - 4, 13, P[2]);
    // Upper glowing clerestory lattice windows (3 bays)
    for (let b = -1; b <= 1; b++) {
        const bx = cx + b * Math.round(upHW * 0.56);
        surf.fillRect(bx - 5, upTopY + 3, 10, 8, W[0]);
        surf.fillRect(bx - 4, upTopY + 4, 8, 6, light ? S[1] : S[2]);
        surf.fillRect(bx, upTopY + 4, 1, 6, W[1]);
        surf.fillRect(bx - 4, upTopY + 7, 8, 1, W[1]);
    }
    // Upper veranda rail
    surf.fillRect(cx - upHW - 3, upBotY - 3, upHW * 2 + 6, 1, W[3]);
    surf.fillRect(cx - upHW - 3, upBotY - 1, upHW * 2 + 6, 2, W[0]);
    // Grand Upper Curved Irimoya Tiled Roof + Authentic Sculpted Bronze Onigawara & Hōju Ridge Crest!
    koiPaintCurvedRoof(surf, cx, upTopY + 2, upHW + 14, 13, T, u.snow, isSnowy, true);
    const apexY = upTopY - 11;
    const ridgeHW = Math.max(2, Math.round((upHW + 14) * 0.42));
    // Sculpted upturned bronze-slate Onigawara gable finials on left & right ends of ridge
    surf.fillRect(cx - ridgeHW - 2, apexY - 3, 3, 3, T[3]);
    surf.setPx(cx - ridgeHW - 2, apexY - 4, u.gold[3]);
    surf.fillRect(cx + ridgeHW, apexY - 3, 3, 3, T[2]);
    surf.setPx(cx + ridgeHW + 2, apexY - 4, u.gold[3]);
    // Subtle dark-bronze temple Hōju jewel finial at center apex
    surf.fillRect(cx - 1, apexY - 2, 3, 2, T[0]);
    surf.setPx(cx, apexY - 3, u.gold[2]);
    surf.setPx(cx, apexY - 4, u.gold[3]);
}

/**
 * Paints the far-left authentic Kyoto `Karesansui` Raked White Gravel Zen Courtyard & `Tsukiji-bei` temple wall!
 */
function koiPaintKaresansuiCourtyard(surf, lm, u, isSnowy) {
    const wl = lm.waterlineY;
    const xStart = 0;
    // Extend cleanly INTO the Tea Pavilion's left structural cedar column so there is ZERO gap or opening!
    const xEnd = lm.pavCx - Math.round(lm.pavW * 0.5) + 4;
    if (xEnd <= 24) return;

    const wallTopY = wl - 26;
    const wallBotY = wl - 12;

    // 0. Lush inner-garden Japanese Black Pine & Cedar foliage peeking gracefully OVER the temple wall!
    [
        { x: Math.round(xEnd * 0.24), y: wallTopY - 3, rx: 18, ry: 7, ramp: u.pine, s: 181 },
        { x: Math.round(xEnd * 0.52), y: wallTopY - 5, rx: 22, ry: 9, ramp: u.pine, s: 193 },
        { x: Math.round(xEnd * 0.78), y: wallTopY - 3, rx: 16, ry: 7, ramp: u.pine, s: 199 },
    ].forEach((cl) => {
        paintKoiFoliageCluster(surf, cl.x, cl.y, cl.rx, cl.ry, cl.ramp, u.snow, isSnowy, cl.s);
    });

    // 1. Weathered Plastered Earthen Temple Wall (Tsukiji-bei) with dark kawara clay-tile coping roof!
    for (let x = xStart; x <= xEnd; x++) {
        const n = koiFastNoise(x * 0.25, 4.1);
        for (let y = wallTopY + 4; y <= wallBotY; y++) {
            const isBeam = (x % 22 === 0);
            const isBase = y >= wallBotY - 2;
            const isEaveShadow = y <= wallTopY + 5;
            const col = isBeam ? u.wood[1] : (isEaveShadow ? u.plaster[0] : (isBase ? u.stone[1] : (n > 0.55 ? u.plaster[2] : u.plaster[1])));
            surf.setPx(x, y, col);
        }
        // Sloped tiled coping cap atop the earthen temple wall
        const isTile = (x % 3 === 0);
        surf.setPx(x, wallTopY + 1, isSnowy ? u.snow[3] : u.tile[3]);
        surf.setPx(x, wallTopY + 2, isSnowy ? u.snow[2] : (isTile ? u.tile[2] : u.tile[1]));
        surf.setPx(x, wallTopY + 3, u.tile[0]);
    }

    // 2. Perspective-Foreshortened Hand-Raked White Gravel Courtyard (`Shirakawa-suna`)!
    const gravTopY = wallBotY + 1;
    const gravBotY = wl - 4;
    const rockCenters = [
        Math.round(xEnd * 0.34),
        Math.round(xEnd * 0.60),
        Math.round(xEnd * 0.78),
    ];
    for (let y = gravTopY; y <= gravBotY; y++) {
        for (let x = xStart; x <= xEnd; x++) {
            const dMin = Math.min(
                Math.hypot((x - rockCenters[0]) * 0.65, (y - (gravTopY + 4)) * 1.45),
                Math.hypot((x - rockCenters[1]) * 0.65, (y - (gravTopY + 5)) * 1.45),
            );
            const rakeWave = dMin < 14
                ? Math.sin(dMin * 1.85)
                : Math.sin((y - gravTopY) * 2.1 + Math.sin(x * 0.06) * 0.8);
            const col = isSnowy
                ? (rakeWave > 0.1 ? u.snow[3] : u.snow[1])
                : (rakeWave > 0.15 ? u.gravel[3] : (rakeWave > -0.35 ? u.gravel[2] : u.gravel[1]));
            surf.setPx(x, y, col);
        }
    }

    // 3. Weathered Dry-Stacked Kyoto Ishigaki Retaining Wall + Natural Mossy Shoreline Boulders (NO ruler-straight slab!)
    for (let x = xStart; x <= xEnd + 4; x++) {
        const mossDroop = koiFastNoise(x * 0.22, 6.3) > 0.56 ? 1 : 0;
        for (let y = gravBotY + 1; y <= wl + 2; y++) {
            const row = Math.floor((y - gravBotY) / 3);
            const bx = x + (row & 1) * 4;
            const isJoint = (y === gravBotY + 3) || (bx % 8 === 0);
            let col;
            if (y <= gravBotY + 1 + mossDroop && koiFastNoise(x * 0.28, y * 0.3) > 0.38) {
                col = isSnowy ? u.snow[2] : (y === gravBotY + 1 ? u.moss[4] : u.moss[2]);
            } else if (y >= wl + 1 || isJoint) {
                col = u.stone[0];
            } else {
                col = hash2i(Math.floor(bx / 8), row + 9) > 0.5 ? u.stone[2] : u.stone[1];
            }
            surf.setPx(x, y, col);
        }
    }
    // Natural shoreline granite boulders softening the Karesansui water edge
    paintKoiStoneBoulder(surf, Math.round(xEnd * 0.18), wl + 1, 11, 4, u.stone, u.moss, u.snow, isSnowy, 237, true);
    paintKoiStoneBoulder(surf, Math.round(xEnd * 0.48), wl + 2, 13, 4, u.stone, u.moss, u.snow, isSnowy, 241, true);
    paintKoiStoneBoulder(surf, Math.round(xEnd * 0.86), wl + 1, 10, 4, u.stone, u.moss, u.snow, isSnowy, 251, true);

    // 4. Sculpted Standing Zen Triad Rocks (`Sanzon-seki`) nestled in moss rings on the raked gravel!
    paintKoiStoneBoulder(surf, rockCenters[0], gravTopY + 4, 6, 4, u.stone, u.moss, u.snow, isSnowy, 201, false);
    paintKoiStoneBoulder(surf, rockCenters[1], gravTopY + 5, 8, 5, u.stone, u.moss, u.snow, isSnowy, 213, false);
    paintKoiStoneBoulder(surf, rockCenters[2], gravTopY + 6, 4, 3, u.stone, u.moss, u.snow, isSnowy, 229, false);
}

/**
 * Paints an Authentic Level Kyoto `Hirabashi` Cedar & Vermilion Garden Bridge connecting FLUSH
 * from the Tea Pavilion's open `Engawa` veranda (`bridgeStartX`, elevation `wl - 11`) straight
 * across the open mirror water channel onto the solid granite landing terrace of `Hōrai-jima` Island (`bridgeEndX`)!
 */
function koiPaintTaikoBridgeOverWater(surf, lm, u, isSnowy) {
    const x0 = lm.bridgeStartX;
    const x1 = lm.bridgeEndX;
    const span = Math.max(24, x1 - x0);
    const deckY = lm.waterlineY - 11; // Exact same elevation as Tea Pavilion Engawa & Horai-jima shrine path!

    // 1. Solid Dry-Stacked Granite Island Landing Abutment at right end (embedded cleanly into Horai-jima shore!)
    const abutX = x1 - 4;
    for (let y = deckY; y <= lm.waterlineY + 6; y++) {
        for (let x = abutX; x <= abutX + 18; x++) {
            const row = Math.floor((y - deckY) / 4);
            const bx = x + (row & 1) * 4;
            const isJoint = ((y - deckY) % 4 === 0) || (bx % 8 === 0);
            const col = y === deckY
                ? (isSnowy ? u.snow[3] : u.stone[4])
                : (isJoint || y >= lm.waterlineY + 3 ? u.stone[0] : (hash2i(Math.floor(bx / 8), row + 17) > 0.5 ? u.stone[2] : u.stone[1]));
            surf.setPx(x, y, col);
        }
    }
    surf.blendRect(abutX - 2, lm.waterlineY + 6, 22, 2, 2, 10, 16, 0.42);

    // 2. Paired Dark-Cedar Timber Bridge Piers (`Hashira`) & Cross-Braces standing solidly in the mirror water!
    [0.18, 0.42, 0.66, 0.88].forEach((f) => {
        const px = Math.round(x0 + span * f);
        const pierBot = lm.waterlineY + 6;
        // Main cedar timber post driven straight into pond
        surf.fillRect(px - 1, deckY + 3, 4, pierBot - (deckY + 3), u.wood[0]);
        surf.fillRect(px, deckY + 3, 2, pierBot - (deckY + 3) - 1, u.wood[2]);
        // Submerged stone collar & horizontal timber brace beam (`Nuki`)
        surf.fillRect(px - 2, deckY + 6, 6, 2, u.wood[1]);
        surf.fillRect(px - 2, lm.waterlineY + 2, 6, 3, u.stone[0]);
        surf.fillRect(px - 1, lm.waterlineY + 2, 4, 2, u.stone[2]);
        // Delicate glassy water contact ripple around each submerged pier
        surf.blendRect(px - 4, lm.waterlineY + 5, 10, 1, 210, 240, 236, 0.34);
    });

    // 3. Level Horizontal Structural Stringer Beams, Planked Cedar Deck & Crisp Vermilion Kyoto Railing (`Kōran`)!
    // Structural timber girders underneath walkway
    surf.fillRect(x0 - 2, deckY + 2, span + 6, 3, u.wood[0]);
    surf.fillRect(x0 - 2, deckY + 2, span + 6, 1, u.wood[2]);
    // Flush planked aged-cedar walkway deck (100% level continuity from Tea Pavilion Engawa to Island landing!)
    surf.fillRect(x0 - 2, deckY, span + 6, 2, u.wood[3]);
    surf.fillRect(x0 - 2, deckY, span + 6, 1, isSnowy ? u.snow[2] : u.wood[4]);
    for (let bx = 0; bx <= span + 2; bx += 4) {
        surf.setPx(x0 - 2 + bx, deckY + 1, u.wood[1]);
    }
    // Lower lacquered curb beam, slender middle rail & vermilion top handrail (`Kōran`)
    surf.fillRect(x0, deckY - 1, span + 2, 1, u.vermilion[0]);
    surf.fillRect(x0, deckY - 4, span + 2, 1, u.vermilion[2]);
    surf.fillRect(x0, deckY - 7, span + 2, 2, u.vermilion[2]);
    surf.fillRect(x0, deckY - 7, span + 2, 1, isSnowy ? u.snow[3] : u.vermilion[4]);

    // Evenly spaced vertical vermilion balustrade posts + golden brass `Giboshi` finials (including bridgehead posts!)
    const postCount = 6;
    for (let i = 0; i <= postCount; i++) {
        const px = Math.round(x0 + (span * i) / postCount);
        const isEndPost = (i === 0 || i === postCount);
        const postH = isEndPost ? 10 : 8;
        const postW = isEndPost ? 3 : 2;
        surf.fillRect(px - (isEndPost ? 1 : 0), deckY - postH + 1, postW, postH, u.vermilion[0]);
        surf.fillRect(px - (isEndPost ? 1 : 0), deckY - postH + 1, Math.max(1, postW - 1), postH - 1, u.vermilion[3]);
        // Golden lotus-bud Giboshi finial cap!
        surf.fillRect(px - (isEndPost ? 1 : 0), deckY - postH, postW, 1, u.gold[2]);
        surf.setPx(px, deckY - postH - 1, isSnowy ? u.snow[3] : u.gold[4]);
        if (isEndPost) surf.setPx(px, deckY - postH - 2, u.gold[3]);
    }
}

/**
 * Paints the Mossy `Hōrai-jima` Sanctuary Island, Sculpted Cloud-Pruned Japanese Black Pine (`Niwaki`),
 * Vermilion `Myōjin Torii` Shrine Gate, and Tall `Arashiyama` Bamboo Forest behind the right bank!
 */
function koiPaintHoraiIslandAndTorii(surf, lm, u, isSnowy, width) {
    const cx = lm.islandCx;
    const rx = lm.islandRx;
    const waterY = lm.islandWaterY;

    // 1. Grounded Mossy Right-Bank Terrace & Lush Feathery Arashiyama Bamboo Forest (`nx 0.85..1.0`)!
    // First ground the right shore with a mossy sloping Kyoto hillside so ZERO bamboo stands in open water!
    const bamStartX = Math.round(width * 0.845);
    for (let x = bamStartX; x < width; x++) {
        const uX = (x - bamStartX) / Math.max(1, width - bamStartX);
        const bankH = Math.round(5 + uX * 11 + Math.sin(x * 0.14) * 2);
        const topY = lm.waterlineY - bankH;
        for (let y = topY; y <= lm.waterlineY + 2; y++) {
            const p = (y - topY) / Math.max(1, (lm.waterlineY + 2) - topY);
            const n = koiFastFbm(x * 0.22, y * 0.22);
            const col = y >= lm.waterlineY
                ? u.stone[0]
                : (p < 0.55 ? (isSnowy && n > 0.40 ? u.snow[2] : (n > 0.52 ? u.moss[3] : u.moss[2])) : (n > 0.5 ? u.stone[2] : u.stone[1]));
            surf.setPx(x, y, col);
        }
    }

    // Dense atmospheric bamboo forest culms + feathery drooping Kyoto bamboo lance-leaf sprays (ZERO oval pine pads!)
    const drawBambooLeafSpray = (sx, sy, side, len, colDark, colMid, colHi, snowCol) => {
        for (let f = 0; f < 4; f++) {
            const frondLen = Math.max(4, len - f);
            const yDrift = f === 0 ? -2 : (f === 1 ? 0 : (f === 2 ? 2 : 4));
            for (let s = 1; s <= frondLen; s++) {
                const sp = s / frondLen;
                const fx = Math.round(sx + side * s * 1.15);
                const fy = Math.round(sy + yDrift + sp * sp * 2.8);
                const col = s === frondLen ? colHi : (f >= 2 ? colDark : (sp > 0.55 ? colHi : colMid));
                surf.setPx(fx, fy, col);
                if (s < frondLen - 1 && (f === 0 || f === 1)) {
                    surf.setPx(fx, fy + 1, colDark);
                }
            }
            if (isSnowy && f === 0) {
                surf.fillRect(sx + side * 2, sy - 3, side * Math.max(2, Math.floor(frondLen * 0.6)), 1, snowCol);
            }
        }
    };

    const backGroveStart = Math.round(width * 0.855);
    for (let x = backGroveStart; x < width - 1; x += 6) {
        const lean = (hash2i(x, 43) - 0.54) * 0.15;
        const h = Math.round(58 + hash2i(x, 61) * 48);
        const baseY = lm.waterlineY - 4;
        const topY = Math.max(6, baseY - h);
        for (let y = baseY; y >= topY; y--) {
            const dy = baseY - y;
            const prog = dy / Math.max(1, h);
            const sx = Math.round(x + lean * dy + Math.sin(prog * Math.PI) * (lean * 12));
            surf.setPx(sx, y, (dy % 11 === 0) ? u.bamboo[2] : u.bamboo[0]);
            if (prog > 0.36 && (dy % 8 === 0)) {
                const side = ((x + dy) & 1) === 0 ? -1 : 1;
                drawBambooLeafSpray(sx, y, side, 6 + (dy % 4), u.bamboo[0], u.bamboo[1], u.bamboo[2], u.snow[2]);
            }
        }
        // Feathery arching crown plume at top of each back bamboo culm
        const topX = Math.round(x + lean * h);
        drawBambooLeafSpray(topX, topY, -1, 8, u.bamboo[0], u.bamboo[1], u.bamboo[2], u.snow[2]);
        drawBambooLeafSpray(topX, topY + 1, 1, 7, u.bamboo[0], u.bamboo[1], u.bamboo[2], u.snow[2]);
    }
    // Foreground sculpted emerald Arashiyama bamboo culms with organic lean & lush cascading leafy sprays!
    for (let bx = Math.round(width * 0.875); bx < width - 2; bx += 11) {
        const lean = (hash2i(bx, 71) - 0.56) * 0.16;
        const h = Math.round(68 + hash2i(bx, 97) * 44);
        const baseY = lm.waterlineY - 3;
        const topY = Math.max(5, baseY - h);
        for (let y = baseY; y >= topY; y--) {
            const dy = baseY - y;
            const p = dy / Math.max(1, h);
            const sx = Math.round(bx + lean * dy + Math.sin(p * Math.PI * 0.85) * (lean * 14));
            const isNode = (dy > 4 && dy % 11 === 0);
            surf.setPx(sx, y, isNode ? u.bamboo[4] : u.bamboo[3]);
            surf.setPx(sx + 1, y, isNode ? u.bamboo[0] : u.bamboo[1]);
            if (isNode && p > 0.26) {
                const side = ((Math.round(bx) + dy) % 2 === 0) ? -1 : 1;
                drawBambooLeafSpray(sx + (side > 0 ? 1 : 0), y, side, 7 + Math.round(p * 3), u.bamboo[1], u.bamboo[2], u.bamboo[4], u.snow[3]);
                if (p > 0.62) {
                    drawBambooLeafSpray(sx + (side < 0 ? 1 : 0), y - 1, -side, 6, u.bamboo[1], u.bamboo[3], u.bamboo[4], u.snow[3]);
                }
            }
        }
        const tipX = Math.round(bx + lean * h);
        drawBambooLeafSpray(tipX, topY, -1, 9, u.bamboo[1], u.bamboo[3], u.bamboo[4], u.snow[3]);
        drawBambooLeafSpray(tipX + 1, topY + 1, 1, 8, u.bamboo[1], u.bamboo[3], u.bamboo[4], u.snow[3]);
    }

    // 2. Sculpted Level-Topped Mossy Granite `Hōrai-jima` Sanctuary Island meeting the flat bridge flush at `deckY`!
    const deckY = lm.waterlineY - 11;
    for (let x = Math.max(0, cx - rx); x <= Math.min(width - 1, cx + rx); x++) {
        const uX = (x - cx) / Math.max(1, rx);
        // Broad level mossy sanctuary plateau across the central 72% (flush at deckY), sloping cleanly into stone banks!
        const edgeSlope = Math.abs(uX) <= 0.72 ? 1.0 : Math.pow(Math.max(0, 1 - (Math.abs(uX) - 0.72) / 0.28), 0.75);
        const topY = Math.round(waterY - edgeSlope * (waterY - deckY));
        for (let y = topY; y <= waterY + 2; y++) {
            const p = (y - topY) / Math.max(1, (waterY + 2) - topY);
            const n = koiFastFbm(x * 0.22, y * 0.22);
            let col;
            if (y >= waterY) {
                col = u.stone[0]; // wet dark granite waterline edge
            } else if (p < 0.36) {
                col = isSnowy && n > 0.35 ? u.snow[3] : (n > 0.56 ? u.moss[4] : (n > 0.32 ? u.moss[3] : u.moss[2]));
            } else {
                col = n > 0.52 ? u.stone[2] : u.stone[1];
            }
            surf.setPx(x, y, col);
        }
        // Subtle water contact shadow ring under the island shore
        surf.blendRect(x, waterY + 3, 1, 2, 2, 10, 16, 0.45);
    }

    // 3. Sculpted Cloud-Pruned Japanese Black Pine (`Niwaki / Matsu`) with 100% VISIBLE BRANCH-CONNECTED SKELETON!
    const pineX = lm.bridgeEndX + 27;
    const pineBaseY = deckY - 1;
    // Root flare embedded solidly right behind the stepping-stone path (ZERO root pixels poking below stones!)
    surf.fillRect(pineX - 3, pineBaseY - 2, 6, 3, u.bark[0]);
    surf.fillRect(pineX - 2, pineBaseY - 2, 4, 2, u.bark[2]);

    // Sinuous Kyoto `Moyogi` bonsai pine trunk + 4 explicit woody limbs cradling EACH cloud-pruned foliage pad!
    const pKnee1 = { x: pineX - 8, y: pineBaseY - 13 };
    const pKnee2 = { x: pineX - 5, y: pineBaseY - 22 };
    const pApex = { x: pineX - 9, y: pineBaseY - 33 };
    // Main S-curved trunk segments (continuous, smoothly tapering, seated cleanly above deckY!)
    paintKoiWoodLimb(surf, pineX, pineBaseY - 1, pKnee1.x, pKnee1.y, 1, 4.4, 3.4, u, false);
    paintKoiWoodLimb(surf, pKnee1.x, pKnee1.y, pKnee2.x, pKnee2.y, -1, 3.4, 2.6, u, false);
    paintKoiWoodLimb(surf, pKnee2.x, pKnee2.y, pApex.x, pApex.y, -1, 2.6, 1.8, u, false);

    // Explicit branch-to-pad endpoints (every branch visibly enters the lower-center cradle of its foliage pad!)
    const padLeft = { x: pineX - 20, y: pineBaseY - 17, rx: 12, ry: 4.5 };
    const padRight = { x: pineX + 7, y: pineBaseY - 20, rx: 12, ry: 4.5 };
    const padMid = { x: pineX - 2, y: pineBaseY - 27, rx: 13, ry: 5.0 };
    const padTop = { x: pineX - 9, y: pineBaseY - 35, rx: 11, ry: 4.0 };

    // Draw visible gnarled woody branches supporting EVERY SINGLE pad before stamping the foliage pads!
    paintKoiWoodLimb(surf, pKnee1.x, pKnee1.y, padLeft.x + 2, padLeft.y + 1, 2, 2.8, 1.5, u, false);
    paintKoiWoodLimb(surf, pKnee1.x + 2, pKnee1.y - 3, padRight.x - 2, padRight.y + 1, 2, 2.8, 1.5, u, false);
    paintKoiWoodLimb(surf, pKnee2.x, pKnee2.y, padMid.x + 1, padMid.y + 1, 1, 2.4, 1.4, u, false);
    paintKoiWoodLimb(surf, pApex.x, pApex.y, padTop.x, padTop.y + 1, 0, 2.0, 1.2, u, false);

    // Paint sculpted organic serrated pine needle cushions sitting cleanly ON TOP of their supporting branches!
    [padLeft, padRight, padMid, padTop].forEach((pad, idx) => {
        paintKoiMapleCanopyPad(surf, pad.x, pad.y, pad.rx, pad.ry, u.pine, u.snow, isSnowy, 341 + idx * 19);
    });

    // Flat Kyoto Stepping-Stone Shrine Path (`Sandō` / `Tobi-ishi`) leading straight from the flat bridge through the Torii Gate into the bamboo hillside!
    const pathStart = Math.max(lm.bridgeEndX + 2, cx - Math.round(rx * 0.78));
    const pathEnd = Math.min(width - 12, lm.toriiX + 24);
    for (let px = pathStart; px <= pathEnd; px++) {
        const isStone = ((px - pathStart) % 10) < 7;
        surf.fillRect(px, deckY, 1, 2, isStone ? (isSnowy ? u.snow[2] : u.stone[3]) : u.moss[2]);
        if (isStone) surf.setPx(px, deckY, isSnowy ? u.snow[3] : u.stone[4]);
    }
    // Natural shoreline granite garden rocks anchoring the island water edges (`Gogan-ishi`)
    paintKoiStoneBoulder(surf, cx - Math.round(rx * 0.76), waterY - 1, 11, 5, u.stone, u.moss, u.snow, isSnowy, 307, true);
    paintKoiStoneBoulder(surf, cx + Math.round(rx * 0.66), waterY - 1, 13, 6, u.stone, u.moss, u.snow, isSnowy, 319, true);

    // 4. Authentic Vermilion Kyoto `Myōjin Torii` Shrine Gate crowning the island shrine path (`toriiX`, flush on `deckY`!)
    const tx = lm.toriiX;
    const tyBase = deckY + 1;
    // Granite pillar plinths (`Kamebara`) solidly embedded in the mossy island!
    surf.fillRect(tx - 17, tyBase - 3, 6, 5, u.stone[0]);
    surf.fillRect(tx - 16, tyBase - 3, 4, 4, u.stone[2]);
    surf.fillRect(tx + 11, tyBase - 3, 6, 5, u.stone[0]);
    surf.fillRect(tx + 12, tyBase - 3, 4, 4, u.stone[2]);

    // Twin crisp vertical vermilion shrine pillars (`Hashira`) — razor-straight with zero jagged step notch!
    const toriiH = 34;
    for (let s = 0; s < toriiH; s++) {
        const py = tyBase - 3 - s;
        surf.fillRect(tx - 15, py, 4, 1, u.vermilion[2]);
        surf.setPx(tx - 15, py, u.vermilion[3]);
        surf.setPx(tx - 12, py, u.vermilion[0]);
        surf.fillRect(tx + 11, py, 4, 1, u.vermilion[2]);
        surf.setPx(tx + 11, py, u.vermilion[3]);
        surf.setPx(tx + 14, py, u.vermilion[0]);
    }
    const nukiY = tyBase - toriiH + 5;
    // Lower tie-beam (`Nuki`) protruding cleanly past both pillars
    surf.fillRect(tx - 21, nukiY, 42, 3, u.vermilion[2]);
    surf.fillRect(tx - 21, nukiY, 42, 1, u.vermilion[3]);
    surf.fillRect(tx - 21, nukiY + 2, 42, 1, u.vermilion[0]);
    if (isSnowy) surf.fillRect(tx - 20, nukiY - 1, 40, 1, u.snow[3]);
    // Central carved shrine tablet (`Gakuzuka`) with golden calligraphy crest!
    surf.fillRect(tx - 3, nukiY - 7, 6, 8, u.stone[0]);
    surf.fillRect(tx - 2, nukiY - 6, 4, 6, u.gold[2]);
    surf.setPx(tx, nukiY - 5, u.stone[0]);
    surf.setPx(tx, nukiY - 3, u.stone[0]);
    // Sweeping upturned curved `Kasagi` top lintel with dark lacquer cap (`Shimaki`)!
    const kasagiY = tyBase - toriiH - 4;
    for (let dx = -27; dx <= 27; dx++) {
        const lift = Math.abs(dx) > 15 ? Math.round(Math.pow((Math.abs(dx) - 15) / 12, 1.45) * 5.2) : 0;
        const ky = kasagiY - lift;
        surf.fillRect(tx + dx, ky, 1, 2, u.tile[0]);
        surf.fillRect(tx + dx, ky + 2, 1, 3, Math.abs(dx) < 24 ? u.vermilion[3] : u.vermilion[1]);
        surf.setPx(tx + dx, ky + 4, u.vermilion[0]);
        if (isSnowy && Math.abs(dx) <= 25) {
            surf.setPx(tx + dx, ky - 2, u.snow[3]);
            surf.setPx(tx + dx, ky - 1, u.snow[2]);
        }
    }
}

/**
 * LAYER 1 (BACKGROUND STATIC SCENE):
 * Layered Arashiyama Mountains, Distant 5-Tier Pagoda, Karesansui Zen Courtyard, Hero Kyoto Tea Pavilion,
 * Open Water Channel + Arched Vermilion Taiko Bridge, Mossy Hōrai-jima Island + Torii Gate + Bamboo Grove,
 * and Deep Kyoto Pond Bathymetry below `waterlineY`!
 */
function buildKoiBackgroundCanvas(width, height, light, wxMode) {
    const u = getKoiPalU32(light);
    const lm = getKoiLandmarks(width, height);
    const wl = lm.waterlineY;
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
    const isSnowy = wxMode === 'snow';
    const isRainy = wxMode === 'rain';
    const surf = createKoiSurface(width, height);
    const data = surf.data;

    // -------------------------------------------------------------------------
<<<<<<< HEAD
    // 1. CRYSTAL-CLEAR KYOTO POND BATHYMETRY (Shallow mossy rim -> jewel-deep center)
    // -------------------------------------------------------------------------
    const bankLineY = 31;
    const centerX = width * 0.50;
    const centerY = height * 0.56;
    const invRx = 1 / Math.max(1, width * 0.52);
    const invRy = 1 / Math.max(1, height * 0.54);

    for (let y = bankLineY; y < height; y++) {
=======
    // 1. LAYERED ARASHIYAMA / HIGASHIYAMA MISTY CEDAR MOUNTAINS (3 atmospheric depth planes!)
    // -------------------------------------------------------------------------
    for (let x = 0; x < width; x++) {
        const nx = x / Math.max(1, width);
        // Far misty mountain ridge (high scenic peaks framing left & right, calm open valley center!)
        const valleyDip = Math.exp(-Math.pow((nx - 0.48) * 2.5, 2)) * 28;
        const farTopY = Math.round(wl - 72 + valleyDip + Math.sin(nx * 5.2) * 14 + koiFastFbm(x * 0.018, 1.4) * 18);
        for (let y = Math.max(6, farTopY); y < wl; y++) {
            const p = (y - farTopY) / Math.max(1, wl - farTopY);
            const col = (isSnowy && p < 0.22) ? u.snow[2] : (p < 0.25 ? u.mtnFar[2] : (p < 0.60 ? u.mtnFar[1] : u.mtnFar[0]));
            surf.setPx(x, y, col);
        }

        // Mid-distant forested hills carpeted in subtle jagged cedar tops!
        const pineTip = Math.sin(x * 0.65) * 2.2 + Math.cos(x * 1.4) * 1.4;
        const midTopY = Math.round(wl - 46 + Math.sin(nx * 4.4 + 1.2) * 11 + koiFastFbm(x * 0.032, 4.7) * 14 + pineTip);
        for (let y = Math.max(16, midTopY); y < wl; y++) {
            const p = (y - midTopY) / Math.max(1, wl - midTopY);
            const n = koiFastNoise(x * 0.16, y * 0.18);
            const col = (isSnowy && p < 0.18 && n > 0.42)
                ? u.snow[2]
                : (p < 0.22 ? u.mtnMid[3] : (p < 0.55 ? (n > 0.52 ? u.mtnMid[2] : u.mtnMid[1]) : u.mtnMid[0]));
            surf.setPx(x, y, col);
        }
    }

    // Wide natural forested cedar mountain spur anchoring the 5-Tier Wooden Kyoto Pagoda (`Gojū-no-tō`) seamlessly into the Arashiyama hills!
    const pagBaseY = wl - 22;
    for (let dx = -56; dx <= 56; dx++) {
        const uK = dx / 56;
        const spurCurve = Math.pow(Math.abs(uK), 1.65) * 20;
        const treeJag = Math.sin((lm.pagodaX + dx) * 0.72) * 1.9 + Math.cos((lm.pagodaX + dx) * 1.35) * 1.1;
        const hillTop = Math.round(pagBaseY - 3 + spurCurve + treeJag);
        const px = lm.pagodaX + dx;
        if (px < 0 || px >= width) continue;
        for (let y = hillTop; y < wl; y++) {
            const p = (y - hillTop) / Math.max(1, wl - hillTop);
            const n = koiFastNoise(px * 0.18, y * 0.22);
            const col = (isSnowy && p < 0.20 && n > 0.44)
                ? u.snow[2]
                : (p < 0.24 ? u.mtnMid[3] : (p < 0.60 ? u.mtnMid[1] : u.mtnMid[0]));
            surf.setPx(px, y, col);
        }
    }
    koiPaintDistantPagoda(surf, lm.pagodaX, pagBaseY, u, isSnowy, light);
    // Soft misty cedar treetops wrapping organically across the stone base of Tier 0
    for (let dx = -22; dx <= 22; dx++) {
        const px = lm.pagodaX + dx;
        if (px < 0 || px >= width) continue;
        const tipH = Math.round(2 + Math.max(0, 1 - (dx * dx) / 484) * 5 + Math.sin(px * 1.05) * 1.6);
        for (let y = pagBaseY - tipH; y <= pagBaseY + 6; y++) {
            surf.setPx(px, y, y < pagBaseY - tipH + 2 ? u.mtnMid[2] : u.mtnMid[0]);
        }
    }

    // Near pine-forested garden treeline framing behind the temple courtyard & Pavilion
    for (let x = 0; x < width; x++) {
        const nx = x / Math.max(1, width);
        // Dip cleanly behind the open Taiko bridge water channel so distant hills peek through!
        const channelGap = Math.exp(-Math.pow((nx - 0.58) * 10, 2)) * 22;
        const treeTip = Math.sin(x * 0.95) * 2.8 + koiFastNoise(x * 0.24, 8.2) * 4;
        const nearTopY = Math.round(wl - 24 + channelGap + Math.sin(nx * 6.5) * 6 + treeTip);
        for (let y = Math.max(24, nearTopY); y < wl; y++) {
            const p = (y - nearTopY) / Math.max(1, wl - nearTopY);
            const col = p < 0.28 ? u.mtnNear[2] : (p < 0.65 ? u.mtnNear[1] : u.mtnNear[0]);
            surf.setPx(x, y, col);
        }
    }

    // Soft Kyoto valley mist veil tucked along the mountain base behind the temple architecture!
    const mr = light ? 216 : 24;
    const mg = light ? 232 : 42;
    const mb = light ? 228 : 66;
    for (let m = 0; m < 18; m++) {
        const a = (1 - m / 18) * (light ? 0.26 : 0.18);
        surf.blendRect(0, wl - 26 + m, width, 1, mr, mg, mb, a);
    }

    // -------------------------------------------------------------------------
    // 2. DEEP KYOTO POND BATHYMETRY BELOW `waterlineY` (base pond bed under live mirror reflection!)
    // -------------------------------------------------------------------------
    const waterH = Math.max(1, height - wl);
    const centerX = width * 0.50;
    const centerY = wl + waterH * 0.55;
    const invRx = 1 / Math.max(1, width * 0.54);
    const invRy = 1 / Math.max(1, waterH * 0.58);

    for (let y = wl; y < height; y++) {
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
        const row = y * width;
        const dy = (y - centerY) * invRy;
        const dy2 = dy * dy;
        for (let x = 0; x < width; x++) {
            const dx = (x - centerX) * invRx;
            const edgeDist = Math.sqrt(dx * dx * 0.85 + dy2);
<<<<<<< HEAD
            const bedNoise = (koiFastFbm(x * 0.032 + 4.1, y * 0.042 + 8.3) - 0.5) * 0.22;
            const nearTopBank = Math.max(0, 1 - (y - bankLineY) / 26) * 0.34;
            const shallowness = Math.max(0, Math.min(1, edgeDist * 0.72 + nearTopBank + bedNoise));

=======
            const bedNoise = (koiFastFbm(x * 0.032 + 4.1, y * 0.042 + 8.3) - 0.5) * 0.20;
            const nearShore = Math.max(0, 1 - (y - wl) / 28) * 0.30;
            const shallowness = Math.max(0, Math.min(1, edgeDist * 0.70 + nearShore + bedNoise));
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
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
<<<<<<< HEAD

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
=======
    if (isRainy) {
        surf.blendRect(0, wl, width, waterH, 6, 18, 26, light ? 0.20 : 0.16);
    } else if (isSnowy) {
        surf.blendRect(0, wl, width, waterH, 16, 36, 52, light ? 0.14 : 0.12);
    }

    // Subtle foreshortened submerged river cobbles in the shallow pond margins!
    const cobbleCount = 34;
    for (let i = 0; i < cobbleCount; i++) {
        const cx = Math.round(18 + hash2i(i * 19, 101) * (width - 36));
        const cy = Math.round(wl + 10 + hash2i(i * 23, 211) * (waterH - 18));
        const depthNorm = (cy - wl) / waterH;
        const rx = Math.round((2.5 + hash2i(i * 7, 307) * 4.0) * (0.65 + depthNorm * 0.55));
        const ry = Math.max(1, Math.round(rx * 0.44)); // foreshortened 35° perspective cobble ellipse!
        for (let py = cy - ry; py <= cy + ry; py++) {
            if (py < wl + 2 || py >= height) continue;
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
            const ny = (py - cy) / Math.max(1, ry);
            const row = py * width;
            for (let px = cx - rx; px <= cx + rx; px++) {
                if (px < 0 || px >= width) continue;
                const nx = (px - cx) / Math.max(1, rx);
                if (nx * nx + ny * ny > 1.0) continue;
                const lit = -nx * 0.45 - ny * 0.65;
<<<<<<< HEAD
                const cIdx = Math.max(0, Math.min(4, Math.floor((lit + 0.7) * 2.2) + toneShift));
                const cobU32 = u.cobble[cIdx];
                const cr = cobU32 & 255;
                const cg = (cobU32 >>> 8) & 255;
                const cb = (cobU32 >>> 16) & 255;
                data[row + px] = koiBlendU32(data[row + px], cr, cg, cb, 0.56);
=======
                const cIdx = Math.max(0, Math.min(4, Math.floor((lit + 0.7) * 2.2)));
                const cobU32 = u.cobble[cIdx];
                data[row + px] = koiBlendU32(data[row + px], cobU32 & 255, (cobU32 >>> 8) & 255, (cobU32 >>> 16) & 255, 0.46);
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
            }
        }
    }

    // -------------------------------------------------------------------------
<<<<<<< HEAD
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
=======
    // 3. AUTHENTIC KYOTO ZEN GARDEN ARCHITECTURE ALONG THE FAR SHORELINE!
    // -------------------------------------------------------------------------
    // A. Left Plastered Temple Wall & Raked White Gravel Karesansui Zen Courtyard
    koiPaintKaresansuiCourtyard(surf, lm, u, isSnowy);

    // B. Hero Kyoto Zen Temple Tea Pavilion (Chashitsu / Shoin-zukuri) with glowing Shōji screens & Engawa deck!
    koiPaintKyotoTeaPavilion(surf, lm, u, isSnowy, light);

    // C. Sculpted Mossy Hōrai-jima Sanctuary Island, Cloud-Pruned Pine, Vermilion Torii Gate & Bamboo Grove!
    koiPaintHoraiIslandAndTorii(surf, lm, u, isSnowy, width);

    // D. Arched Vermilion Taiko-bashi Bridge spanning OVER the open water channel onto Hōrai-jima Island!
    koiPaintTaikoBridgeOverWater(surf, lm, u, isSnowy);

    return surf.toCanvas();
}

/**
 * LAYER 2 (FOREGROUND SHORELINE FRAME — DRAWN ON TOP OF LIVE MIRROR POND REFLECTION!):
 * - Left mossy granite bank & GROUNDED Gnarled Autumn Crimson Momiji Maple (arching gracefully across upper-left!)
 * - Right mossy granite terrace, Sculpted 3-Legged Yukimi-dōrō Stone Lantern & Shishi-odoshi Tsukubai Basin!
 */
/** Smooth rounded gnarled woody tree limb painter with organic tapering & bark shading (ZERO 90-deg flat bars!) */
function paintKoiWoodLimb(surf, x0, y0, x1, y1, bendY, wStart, wEnd, u, allowMoss = false) {
    const cx = (x0 + x1) * 0.5;
    const cy = (y0 + y1) * 0.5 + bendY;
    const dist = Math.hypot(x1 - x0, y1 - y0) + Math.abs(bendY);
    const steps = Math.max(12, Math.ceil(dist * 1.6));
    for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const it = 1 - t;
        const bx = it * it * x0 + 2 * it * t * cx + t * t * x1;
        const by = it * it * y0 + 2 * it * t * cy + t * t * y1 + Math.sin(t * 11.0) * (0.9 * (1 - t * 0.5));
        const r = Math.max(0.75, (wStart * (1 - t) + wEnd * t) * 0.5);
        const rInt = Math.ceil(r);
        const r2 = r * r;
        for (let dy = -rInt; dy <= rInt; dy++) {
            const py = Math.round(by + dy);
            if (py < 0 || py >= surf.h) continue;
            for (let dx = -rInt; dx <= rInt; dx++) {
                if (dx * dx + dy * dy > r2 + 0.35) continue;
                const px = Math.round(bx + dx);
                if (px < 0 || px >= surf.w) continue;
                const ny = dy / Math.max(0.5, r);
                const nx = dx / Math.max(0.5, r);
                const bn = koiFastNoise(px * 0.42, py * 0.28);
                const lit = -ny * 0.58 - nx * 0.32 + (bn - 0.5) * 0.42;
                if (allowMoss && ny < -0.25 && bn > 0.56) {
                    surf.setPx(px, py, bn > 0.72 ? u.moss[4] : u.moss[3]);
                } else {
                    const idx = Math.max(0, Math.min(4, Math.floor((lit + 0.58) * 3.3)));
                    surf.setPx(px, py, u.bark[idx]);
                }
            }
        }
    }
}

function buildKoiForegroundShoreCanvas(width, height, light, wxMode) {
    const u = getKoiPalU32(light);
    const lm = getKoiLandmarks(width, height);
    const isSnowy = wxMode === 'snow';
    const surf = createKoiSurface(width, height);

    // 1. Sculpted Mossy Foreground Corner Shoreline Banks (expanded bottom-left maple promontory & bottom-right lantern terrace!)
    for (let x = 0; x < width; x++) {
        const nx = x / Math.max(1, width);
        if (nx > 0.26 && nx < 0.72) continue;
        const baseGy = getGroundY(x, 'koi-pond', width, height);
        // Slightly elevated solid earth promontory on far-left edge (x < 52) anchoring the ancient Momiji roots!
        const leftMound = x < 52 ? Math.round(Math.pow(1 - x / 52, 1.45) * 14) : 0;
        const gy = baseGy - leftMound;
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
        surf.blendRect(x, gy - 3, 1, 4, 2, 10, 16, 0.48);
        for (let y = gy; y < height; y++) {
            const mn = koiFastFbm(x * 0.2, y * 0.2);
            const col = (y <= gy + 2)
<<<<<<< HEAD
                ? (isSnowy && mn > 0.45 ? u.snow[2] : (mn > 0.52 ? u.moss[4] : u.moss[3]))
=======
                ? (isSnowy && mn > 0.42 ? u.snow[2] : (mn > 0.52 ? u.moss[4] : u.moss[3]))
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
                : (mn > 0.5 ? u.moss[1] : u.moss[0]);
            surf.setPx(x, y, col);
        }
    }

<<<<<<< HEAD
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

=======
    // 2. Sculpted Mossy Kyoto Shoreline Boulders framing bottom-left promontory & bottom-right terrace
    [
        { cx: 18, cy: height - 14, rx: 22, ry: 10, seed: 401 },
        { cx: 48, cy: height - 8, rx: 16, ry: 7, seed: 409 },
        { cx: 78, cy: height - 4, rx: 11, ry: 5, seed: 419 },
        { cx: width - 74, cy: height - 8, rx: 14, ry: 6, seed: 431 },
    ].forEach((b) => paintKoiStoneBoulder(surf, b.cx, b.cy, b.rx, b.ry, u.stone, u.moss, u.snow, isSnowy, b.seed, true));

    // 3. MONUMENTAL ANCIENT KYOTO MOMIJI JAPANESE MAPLE (smooth continuous trunk, natural organic tapering moss & 100% branch-supported canopy!)
    const trunkBaseX = 8;
    const trunkBaseY = getGroundY(trunkBaseX, 'koi-pond', width, height) - 4;
    const trunkTopY = Math.round(height * 0.05); // Continuous smooth trunk all the way into upper-left crown (ZERO vertical kink!)
    const trunkH = Math.max(80, trunkBaseY - trunkTopY);

    // Smooth continuous S-curve trunk from broad flared mossy roots -> rugged mid-trunk -> graceful crown tip
    const getTrunkX = (p) => trunkBaseX + Math.sin(p * Math.PI * 1.05) * 10.5 - Math.sin(p * Math.PI * 2.0) * 2.4;
    const getTrunkAtY = (targetY) => {
        const p = Math.max(0, Math.min(1, (trunkBaseY - targetY) / trunkH));
        return { x: Math.round(getTrunkX(p)), y: Math.round(targetY), p };
    };

    for (let s = 0; s <= trunkH; s++) {
        const p = s / trunkH;
        const y = trunkBaseY - s;
        const cxT = getTrunkX(p);
        const rootFlare = p < 0.24 ? Math.pow((0.24 - p) / 0.24, 1.65) * 16 : 0;
        const knotBump = Math.sin(p * 17.0) * 1.0;
        const tw = Math.max(6, Math.round(18.5 - p * 11.5 + rootFlare + knotBump));
        const hw = Math.floor(tw * 0.5);
        for (let dx = -hw; dx <= hw; dx++) {
            const px = Math.round(cxT + dx);
            if (px < 0 || px >= width) continue;
            const norm = dx / Math.max(1, hw);
            const barkN = koiFastNoise(px * 0.34, y * 0.16);
            const mossN = koiFastFbm(px * 0.22 + 7.1, y * 0.18 + 3.4);
            const furrow = Math.sin(dx * 0.9 + koiFastNoise(px * 0.15, y * 0.12) * 4.0) * 0.22;
            const idx = Math.max(0, Math.min(4, Math.floor((-norm * 0.56 + 0.50 + (barkN - 0.5) * 0.36 + furrow) * 3.5)));
            // Smooth height-rising organic moss threshold (ZERO flat horizontal cutoff line!)
            const mossThresh = 0.42 + Math.pow(p, 1.08) * 0.56 + Math.sin(px * 0.38) * 0.05;
            const isMossy = norm < 0.14 && mossN > mossThresh;
            surf.setPx(px, y, isMossy ? (mossN > mossThresh + 0.15 ? u.moss[4] : (mossN > mossThresh + 0.07 ? u.moss[3] : u.moss[2])) : u.bark[idx]);
        }
    }
    // Thick gnarled surface roots clasping the mossy bottom-left rocks cleanly into the earth!
    paintKoiWoodLimb(surf, trunkBaseX + 4, trunkBaseY - 14, trunkBaseX + 34, trunkBaseY + 6, -4, 10, 3, u, true);
    paintKoiWoodLimb(surf, trunkBaseX + 1, trunkBaseY - 10, trunkBaseX + 20, trunkBaseY + 8, -2, 8, 3, u, true);

    // Exact quadratic Bezier evaluator so every fork springs pixel-perfectly OUT of its parent limb
    const evalLimb = (x0, y0, x1, y1, bendY, t) => {
        const cx = (x0 + x1) * 0.5;
        const cy = (y0 + y1) * 0.5 + bendY;
        const it = 1 - t;
        return {
            x: Math.round(it * it * x0 + 2 * it * t * cx + t * t * x1),
            y: Math.round(it * it * y0 + 2 * it * t * cy + t * t * y1),
        };
    };

    // 100% BRANCH-CONNECTED MOMIJI CANOPY GRAPH:
    // Every single red foliage pad has a real dark woody limb/fork ending cleanly INSIDE its lower center (ZERO floating pads, ZERO protruding dead tips!)
    const mapleReach = Math.min(164, Math.round(width * 0.26));

    // Define exact canopy pads first so every branch terminates squarely inside its target pad's cradle!
    const padTopLeft = { x: 14, y: Math.round(height * 0.05), rx: 40, ry: 17 };
    const padTopMid = { x: Math.round(mapleReach * 0.36), y: Math.round(height * 0.06), rx: 38, ry: 15 };
    const padTopRight = { x: Math.round(mapleReach * 0.68), y: Math.round(height * 0.10), rx: 32, ry: 13 };
    const padUpperInner = { x: Math.round(mapleReach * 0.22), y: Math.round(height * 0.15), rx: 34, ry: 13 };
    const padMidArch = { x: Math.round(mapleReach * 0.58), y: Math.round(height * 0.16), rx: 30, ry: 12 };
    const padFarTip = { x: Math.round(mapleReach * 0.90), y: Math.round(height * 0.19), rx: 24, ry: 10 };
    const padLowLeft = { x: Math.round(mapleReach * 0.34), y: Math.round(height * 0.28), rx: 25, ry: 10 };
    const padLowRight = { x: Math.round(mapleReach * 0.62), y: Math.round(height * 0.25), rx: 25, ry: 10 };

    // Anchor joints directly ON the continuous trunk
    const jtTop = getTrunkAtY(Math.round(height * 0.15));
    const jtMain = getTrunkAtY(Math.round(height * 0.26));
    const jtLow = getTrunkAtY(Math.round(height * 0.39));

    // Branch 1 (Upper-crown ascending fork from trunk -> padTopMid)
    paintKoiWoodLimb(surf, jtTop.x + 1, jtTop.y, padTopMid.x, padTopMid.y + 5, -6, 7.5, 2.2, u, false);

    // Branch 2 (Grand primary sweeping Limb A from trunk -> padFarTip, passing beneath padUpperInner & padMidArch)
    const limbABend = -26;
    paintKoiWoodLimb(surf, jtMain.x + 2, jtMain.y, padFarTip.x - 2, padFarTip.y + 3, limbABend, 9.5, 2.0, u, true);
    // Fork 2a: springs cleanly from Limb A (t=0.22) -> straight into padUpperInner!
    const f2a = evalLimb(jtMain.x + 2, jtMain.y, padFarTip.x - 2, padFarTip.y + 3, limbABend, 0.22);
    paintKoiWoodLimb(surf, f2a.x, f2a.y, padUpperInner.x, padUpperInner.y + 4, -4, 5.2, 2.0, u, false);
    // Fork 2b: springs cleanly from Limb A (t=0.45) -> straight into padTopRight!
    const f2b = evalLimb(jtMain.x + 2, jtMain.y, padFarTip.x - 2, padFarTip.y + 3, limbABend, 0.45);
    paintKoiWoodLimb(surf, f2b.x, f2b.y, padTopRight.x - 2, padTopRight.y + 4, -6, 5.2, 2.0, u, false);
    // Fork 2c: springs cleanly from Limb A (t=0.60) -> straight into padMidArch!
    const f2c = evalLimb(jtMain.x + 2, jtMain.y, padFarTip.x - 2, padFarTip.y + 3, limbABend, 0.60);
    paintKoiWoodLimb(surf, f2c.x, f2c.y, padMidArch.x, padMidArch.y + 4, -3, 4.0, 1.8, u, false);

    // Branch 3 (Graceful lower bough Limb B from trunk -> padLowRight, with attached inner V-fork -> padLowLeft!)
    const limbBBend = -10;
    paintKoiWoodLimb(surf, jtLow.x + 2, jtLow.y, padLowRight.x - 1, padLowRight.y + 3, limbBBend, 7.2, 2.0, u, true);
    const f3a = evalLimb(jtLow.x + 2, jtLow.y, padLowRight.x - 1, padLowRight.y + 3, limbBBend, 0.44);
    paintKoiWoodLimb(surf, f3a.x, f3a.y, padLowLeft.x + 2, padLowLeft.y + 3, -3, 4.2, 1.8, u, false);

    // Paint all 8 lush overlapping serrated Momiji foliage clusters squarely ON TOP of their supporting branch cradles!
    [
        padTopLeft,
        padTopMid,
        padTopRight,
        padUpperInner,
        padMidArch,
        padFarTip,
        padLowLeft,
        padLowRight,
    ].forEach((cl, idx) => {
        paintKoiMapleCanopyPad(surf, cl.x, Math.max(4, cl.y), cl.rx, cl.ry, u.maple, u.snow, isSnowy, 170 + idx * 31);
    });

    // 4. LOWER-RIGHT KYOTO YUKIMI-DŌRŌ ("SNOW-VIEWING") STONE LANTERN & TSUKUBAI FOUNTAIN BASE!
    const bx = lm.lanternX;
    const by = lm.lanternY;
    paintKoiStoneBoulder(surf, bx + 6, by + 12, 34, 11, u.stone, u.moss, u.snow, isSnowy, 443, true);

    // 3 curved stone lantern legs rooted solidly on the flat mossy shoreline boulder
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
    surf.fillRect(bx - 8, by - 1, 3, 5, u.stone[0]);
    surf.fillRect(bx - 7, by - 1, 2, 4, u.stone[2]);
    surf.fillRect(bx + 5, by - 1, 3, 5, u.stone[0]);
    surf.fillRect(bx + 5, by - 1, 2, 4, u.stone[1]);
    surf.fillRect(bx - 1, by, 3, 4, u.stone[1]);

<<<<<<< HEAD
=======
    // Stone pedestal platform (Chūdai)
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
    surf.fillRect(bx - 9, by - 4, 19, 3, u.stone[1]);
    surf.fillRect(bx - 8, by - 5, 17, 2, u.stone[3]);
    surf.fillRect(bx - 6, by - 5, 13, 1, u.stone[4]);

<<<<<<< HEAD
=======
    // Lantern firebox chamber (Hibukuro) with warm golden light lattice
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
    surf.fillRect(bx - 6, by - 13, 13, 8, u.stone[0]);
    surf.fillRect(bx - 5, by - 12, 11, 6, u.stone[1]);
    surf.fillRect(bx - 4, by - 11, 9, 5, u.gold[3]);
    surf.fillRect(bx, by - 11, 1, 5, u.stone[0]);
    surf.fillRect(bx - 4, by - 9, 9, 1, u.stone[0]);

<<<<<<< HEAD
=======
    // Broad graceful curved hexagonal snow-viewing umbrella roof (Kasa) + lotus bud jewel finial (Hōju)!
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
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

<<<<<<< HEAD
=======
    // Shishi-odoshi bamboo water supply spout (Kakehi) & Tsukubai stone catch-basin beside the lantern!
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
    surf.fillRect(bx - 16, by - 12, 3, 16, u.bamboo[1]);
    surf.fillRect(bx - 16, by - 12, 1, 16, u.bamboo[3]);
    surf.fillRect(bx - 16, by - 8, 3, 1, u.bamboo[0]);
    surf.fillRect(bx - 16, by - 3, 3, 1, u.bamboo[0]);
    surf.fillRect(bx - 21, by - 11, 7, 2, u.bamboo[3]);
    surf.fillRect(bx - 21, by - 11, 6, 1, u.bamboo[4]);
<<<<<<< HEAD
    surf.fillRect(bx - 23, by - 3, 2, 8, u.bark[1]);
    surf.fillRect(bx - 22, by - 3, 1, 8, u.bark[3]);
    surf.fillRect(bx - 19, by + 3, 4, 2, u.stone[3]);

    const img = surf.toCanvas();
    koiLruSet(koiStaticLRU, key, img, 6);
    return img;
=======
    surf.fillRect(bx - 23, by - 3, 2, 8, u.wood[1]);
    surf.fillRect(bx - 22, by - 3, 1, 8, u.wood[3]);
    surf.fillRect(bx - 19, by + 3, 4, 2, u.stone[3]);

    return surf.toCanvas();
}

function koiGetSceneBundle(width = pw, height = ph, light = isLightMode, wxMode = getKoiWeatherMode()) {
    const key = `koi_zen_v9|${width}|${height}|${light ? 1 : 0}|${wxMode}`;
    let bundle = koiLruGet(koiBundleLRU, key);
    if (!bundle) {
        bundle = {
            bg: buildKoiBackgroundCanvas(width, height, light, wxMode),
            fg: buildKoiForegroundShoreCanvas(width, height, light, wxMode),
        };
        koiLruSet(koiBundleLRU, key, bundle, 6);
    }
    return bundle;
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
}

export function buildKoiPondStaticScene(sCtx, width, height, light) {
    sCtx.imageSmoothingEnabled = false;
<<<<<<< HEAD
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
=======
    const bundle = koiGetSceneBundle(width, height, light, getKoiWeatherMode());
    sCtx.drawImage(bundle.bg, 0, 0);
}

// ============================================================================
// BÖLÜM BAŞI: CANLI AYNA GÖLET YANSIMASI, SHISHI-ODOSHI & KYOTO ATMOSFERİ
// ============================================================================

let koiReflectScratch = null;
let koiReflectCtx = null;

function ensureKoiReflectScratch(w, h) {
    if (typeof document === 'undefined') return null;
    if (!koiReflectScratch || koiReflectScratch.width !== w || koiReflectScratch.height !== h) {
        koiReflectScratch = document.createElement('canvas');
        koiReflectScratch.width = w;
        koiReflectScratch.height = h;
        koiReflectCtx = koiReflectScratch.getContext('2d');
        if (koiReflectCtx) koiReflectCtx.imageSmoothingEnabled = false;
    }
    return koiReflectCtx;
}

/**
 * FULL LIVE MIRROR KYOTO POND REFLECTION PASS + FOREGROUND SHORELINE FRAME!
 * Captures the live rendered upper world (`0 .. waterlineY` — including live Kyoto sky, sun/moon,
 * drifting clouds, glowing Tea Pavilion, arched vermilion Taiko bridge, Torii gate & mountains)
 * and reflects it smoothly into the pond with perspective-widening horizontal ripples, THEN stamps
 * the grounded foreground shorelines (Momiji maple, Yukimi-dōrō lantern & boulders) cleanly on top!
 */
export function drawKoiWaterReflectionPass(time) {
    const lm = getKoiLandmarks(pw, ph);
    const wl = lm.waterlineY;
    const waterH = Math.max(1, ph - wl);
    const light = isLightMode;
    const wxMode = getKoiWeatherMode();
    const isRainy = wxMode === 'rain';

    // 1. Live vertical mirror reflection of the entire Kyoto scene above `waterlineY`!
    const srcCanvas = ctx && ctx.canvas ? ctx.canvas : null;
    const sctx = srcCanvas ? ensureKoiReflectScratch(pw, wl) : null;
    if (sctx && srcCanvas && typeof ctx.drawImage === 'function') {
        sctx.clearRect(0, 0, pw, wl);
        sctx.drawImage(srcCanvas, 0, 0, pw, wl, 0, 0, pw, wl);

        const compress = 0.72;
        const maxRefRows = Math.min(waterH, Math.round(wl * 1.18));
        ctx.save();
        for (let row = 0; row < maxRefRows; row += 2) {
            const p = row / Math.max(1, waterH);
            const srcY = Math.max(0, Math.min(wl - 2, Math.floor(wl - 1 - row * compress)));
            // Perspective-widening strictly horizontal Kyoto pond ripples (calm near far shore, silkier toward foreground!)
            const rippleAmp = (isRainy ? 2.2 : 0.75) + p * (isRainy ? 2.8 : 1.9);
            const rip = Math.round(
                Math.sin(time * 0.0020 + Math.log(1 + row * 0.22) * 4.6) * rippleAmp
                + Math.cos(time * 0.0013 - row * 0.14) * (0.4 + p * 0.6)
            );
            const fade = Math.max(0.06, (light ? 0.44 : 0.50) * (1 - p * 0.66));
            ctx.globalAlpha = fade;
            ctx.drawImage(koiReflectScratch, 0, srcY, pw, 2, rip, wl + row, pw, 2);
        }
        ctx.restore();
    }

    // 2. Translucent Jade-Indigo Kyoto Pond Glaze & Subtle Far Shoreline Shadow Seam
    pRect(0, wl, pw, waterH, light ? 'rgba(12, 58, 64, 0.26)' : 'rgba(4, 16, 30, 0.34)');
    pRect(0, wl, pw, 2, light ? 'rgba(6, 26, 32, 0.34)' : 'rgba(2, 8, 18, 0.46)');
    pRect(0, wl + 2, pw, 1, light ? 'rgba(198, 236, 232, 0.22)' : 'rgba(98, 174, 214, 0.14)');

    // 3. Soft Elliptical Radial Golden Reflection Haze & Broken Horizontal Ripples beneath Tea Pavilion (ZERO rectangular edges!)
    const shojiGlowAlpha = light ? 0.07 : 0.22;
    const flick = 0.88 + 0.12 * Math.sin(time * 0.0046);
    const pavColX = lm.pavCx + Math.round(lm.pavW * 0.12);
    if (ctx && typeof ctx.createRadialGradient === 'function' && typeof ctx.arc === 'function') {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, wl + 1, pw, waterH);
        ctx.clip();
        const radX = Math.round(lm.pavW * 0.42);
        const radY = Math.min(44, Math.round(waterH * 0.24));
        ctx.translate(pavColX, wl + 4);
        ctx.scale(radX / Math.max(1, radY), 1);
        const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, radY);
        grad.addColorStop(0.0, `rgba(252, 200, 96, ${(shojiGlowAlpha * flick).toFixed(3)})`);
        grad.addColorStop(0.45, `rgba(246, 178, 74, ${(shojiGlowAlpha * 0.46 * flick).toFixed(3)})`);
        grad.addColorStop(1.0, 'rgba(246, 178, 74, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, radY, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
    // Delicate wind-broken irregular golden water shimmer flecks beneath shōji windows & Chōchin lantern
    const glintSpecs = [
        { ox: -18, dy: 8, w: 12, ph: 0.4 },
        { ox: 4, dy: 11, w: 16, ph: 1.7 },
        { ox: -8, dy: 16, w: 14, ph: 3.1 },
        { ox: 14, dy: 21, w: 10, ph: 4.5 },
        { ox: -14, dy: 27, w: 9, ph: 2.2 },
        { ox: 6, dy: 34, w: 11, ph: 5.3 },
        { ox: lm.chouchinX - pavColX, dy: 9, w: 7, ph: 0.9 },
        { ox: lm.chouchinX - pavColX, dy: 18, w: 5, ph: 2.6 },
    ];
    for (let gi = 0; gi < glintSpecs.length; gi++) {
        const g = glintSpecs[gi];
        const drift = Math.round(Math.sin(time * 0.0022 + g.ph) * 2.6);
        const shimmer = (0.55 + 0.45 * Math.sin(time * 0.0038 + g.ph * 2)) * (light ? 0.14 : 0.34) * flick;
        pRect(pavColX + g.ox - Math.floor(g.w * 0.5) + drift, wl + g.dy, g.w, 1, `rgba(255, 224, 130, ${shimmer.toFixed(3)})`);
    }

    // 4. Stamp Grounded Foreground Shorelines (Momiji Maple, Boulders, Yukimi-dōrō Lantern & Tsukubai) ON TOP of Pond!
    const bundle = koiGetSceneBundle(pw, ph, light, wxMode);
    if (bundle.fg && ctx && typeof ctx.drawImage === 'function') {
        ctx.drawImage(bundle.fg, 0, 0);
    }
}

let koiLastTerrapinRender = null;

/**
 * Post-creature foreground occlusion pass:
 * 1. Keeps the thick gnarled left Momiji maple trunk & roots strictly IN FRONT of passing Koi,
 * 2. Keeps the basking Japanese Pond Turtle & its mossy shoreline granite boulder strictly IN FRONT of Koi
 *    (so NO Koi can ever swim over the turtle or its stone!), while leaving bottom-left irises untouched!
 */
export function drawKoiForegroundMaplePass() {
    if (!ctx || typeof ctx.drawImage !== 'function') return;
    const bundle = koiGetSceneBundle(pw, ph, isLightMode, getKoiWeatherMode());
    if (bundle.fg) {
        const clipW = Math.min(pw, 66);
        const clipH = Math.max(1, ph - 22);
        ctx.drawImage(bundle.fg, 0, 0, clipW, clipH, 0, 0, clipW, clipH);
        // Also keep bottom-left mossy root base (x < 34) strictly in front of any stray fish
        ctx.drawImage(bundle.fg, 0, clipH, Math.min(pw, 34), ph - clipH, 0, clipH, Math.min(pw, 34), ph - clipH);
    }
    // Re-stamp foreground mossy Terrapin boulder & basking turtle ON TOP of Koi (100% physical occlusion!)
    if (koiLastTerrapinRender && koiLastTerrapinRender.rockCanvas && koiLastTerrapinRender.terrImg) {
        const tr = koiLastTerrapinRender;
        ctx.drawImage(tr.rockCanvas, tr.rockX - 27, tr.rockY - 17);
        pRect(tr.rockX - 21, tr.rockY + 1, 42, 1, tr.rimA);
        pRect(tr.rockX + 16, tr.rockY - 8, 1, 6, tr.moss1);
        pRect(tr.rockX + 16 + tr.reedSway, tr.rockY - 11, 1, 4, tr.moss3);
        pRect(tr.rockX + 19, tr.rockY - 7, 1, 5, tr.moss2);
        if (tr.isBasking) {
            pRect(tr.tx - 11, tr.ty - 5, 22, 2, 'rgba(2, 10, 14, 0.34)');
            ctx.drawImage(tr.terrImg, tr.tx - 19, tr.ty - 19);
        }
    }
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
}

const KOI_RAIN_LUT = Array.from({ length: 16 }, (_, i) => `rgba(198, 228, 238, ${(0.04 + (i / 15) * 0.50).toFixed(2)})`);
const KOI_SPLASH_LUT = Array.from({ length: 16 }, (_, i) => `rgba(224, 246, 255, ${(0.04 + (i / 15) * 0.60).toFixed(2)})`);
const KOI_SPLASH_SUB_LUT = Array.from({ length: 16 }, (_, i) => `rgba(186, 232, 245, ${(0.02 + (i / 15) * 0.36).toFixed(2)})`);
const KOI_LANTERN_BODY_LUT = Array.from({ length: 8 }, (_, i) => `rgba(254, 230, 128, ${(0.88 + (i / 7) * 0.11).toFixed(2)})`);
const KOI_LANTERN_REF_LUT = Array.from({ length: 9 }, (_, ry) => ({
<<<<<<< HEAD
    day: `rgba(251, 198, 86, ${((1 - ry / 10) * 0.30).toFixed(2)})`,
=======
    day: `rgba(251, 198, 86, ${((1 - ry / 10) * 0.28).toFixed(2)})`,
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
    night: `rgba(251, 198, 86, ${((1 - ry / 10) * 0.48).toFixed(2)})`,
}));
let lastShishiRippleEpoch = -1;

export function drawKoiPondDynamicAtmosphere(time, staticImg) {
<<<<<<< HEAD
=======
    void staticImg;
    const lm = getKoiLandmarks(pw, ph);
    const wl = lm.waterlineY;
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
    const wxMode = getKoiWeatherMode();
    const isRainy = wxMode === 'rain';
    const isSnowy = wxMode === 'snow';
    const isOvercast = wxMode === 'overcast';
    const pal = isLightMode ? KOI_PALETTES.day : KOI_PALETTES.night;
    const gpuOn = isGpuCompositorActive();

<<<<<<< HEAD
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
=======
    // 1. Gently Swaying Warm Paper `Chōchin` Temple Lantern Hanging from the Tea Pavilion Veranda Eaves!
    const lSway = Math.round(Math.sin(time * 0.0018) * 1.2);
    const chX = lm.chouchinX + lSway;
    const chY = lm.chouchinY;
    const chFlick = 0.88 + 0.12 * Math.sin(time * 0.0056);
    pRect(lm.chouchinX, chY - 5, 1, 5, pal.wood[0]); // hanging cord from eave
    pRect(chX - 2, chY, 5, 1, pal.wood[0]);
    pRect(chX - 2, chY + 1, 5, 5, isLightMode ? '#f59e0b' : '#f97316');
    pRect(chX - 1, chY + 2, 3, 3, '#fef08a');
    pRect(chX, chY + 3, 1, 1, '#ffffff');
    pRect(chX - 2, chY + 6, 5, 1, pal.wood[0]);
    koiDrawSoftGlow(chX, chY + 3, isLightMode ? 12 : 20, 252, 198, 84, (isLightMode ? 0.14 : 0.34) * chFlick);

    // Subtle warm ambient aura spilling out of the Tea Pavilion's glowing Shōji windows & drifting Kyoto Night Fireflies (Hotaru)!
    if (!isLightMode) {
        koiDrawSoftGlow(lm.pavCx + Math.round(lm.pavW * 0.12), wl - 22, 34, 250, 190, 76, 0.22 * chFlick);
        if (!isRainy && !isSnowy) {
            for (let f = 0; f < 10; f++) {
                const baseX = (0.09 + hash2i(f * 13, 307) * 0.82) * pw;
                const baseY = wl - 18 + hash2i(f * 23, 521) * 52;
                const fx = Math.round(baseX + Math.sin(time * 0.0009 + f * 2.1) * 14);
                const fy = Math.round(baseY + Math.cos(time * 0.0013 + f * 1.7) * 6);
                const pulse = 0.20 + 0.80 * Math.pow(0.5 + 0.5 * Math.sin(time * 0.0028 + f * 1.93), 2.0);
                const isJade = (f % 3 === 0);
                pRect(fx - 1, fy - 1, 3, 3, isJade ? `rgba(110, 231, 183, ${(pulse * 0.20).toFixed(2)})` : `rgba(253, 224, 71, ${(pulse * 0.22).toFixed(2)})`);
                pRect(fx, fy, 1, 1, isJade ? `rgba(209, 250, 229, ${(0.35 + pulse * 0.62).toFixed(2)})` : `rgba(254, 249, 195, ${(0.35 + pulse * 0.62).toFixed(2)})`);
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
            }
        }
    }

<<<<<<< HEAD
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
=======
    // 2. Weather-Native Rain Ripples (Canvas2D fallback when GPU off) or Misty Shoreline Drift
    if (!gpuOn && isRainy) {
        const dropCount = 24;
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
        for (let r = 0; r < dropCount; r++) {
            const phaseVal = time * 0.0014 + r * 0.173;
            const epoch = Math.floor(phaseVal);
            const cyc = phaseVal - epoch;
            const rx = Math.round(16 + hash2i(r * 31 + epoch, 601) * (pw - 32));
<<<<<<< HEAD
            const ry = Math.round(36 + hash2i(r * 47 + epoch, 709) * (ph - 46));
            const radX = Math.round(1 + cyc * 9);
            const radY = Math.max(1, Math.round(radX * 0.55));
=======
            const ry = Math.round(wl + 6 + hash2i(r * 47 + epoch, 709) * Math.max(20, ph - wl - 18));
            const radX = Math.round(1 + cyc * 9);
            const radY = Math.max(1, Math.round(radX * 0.44));
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
            const rCol = KOI_RAIN_LUT[Math.max(0, Math.min(15, Math.round((1 - cyc) * 15)))];
            pRect(rx - radX, ry, 2, 1, rCol);
            pRect(rx + radX - 1, ry, 2, 1, rCol);
            pRect(rx - Math.round(radX * 0.55), ry - radY, Math.max(2, Math.round(radX * 1.1)), 1, rCol);
            pRect(rx - Math.round(radX * 0.55), ry + radY, Math.max(2, Math.round(radX * 1.1)), 1, rCol);
<<<<<<< HEAD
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
=======
            if (cyc < 0.16) pRect(rx, ry - 2, 1, 2, 'rgba(232, 248, 255, 0.78)');
        }
    } else if (isOvercast || isSnowy) {
        const mistCol = `rgba(${pal.mistRgb}, ${isLightMode ? '0.12' : '0.07'})`;
        for (let m = 0; m < 5; m++) {
            const mx = Math.round(((time * (0.0032 + m * 0.0007) + m * 89) % (pw + 110)) - 55);
            const my = wl - 2 + (m % 3) * 5;
            pRect(mx, my, 52 + (m % 3) * 18, 2, mistCol);
        }
    }

    // 3. Animated Rocking Bamboo `Shishi-odoshi` Water Clapper beside the Yukimi-dōrō Lantern!
    const bx = lm.lanternX;
    const by = lm.lanternY;
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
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
<<<<<<< HEAD
    pRect(spoutX, by - 9, 1, 7, 'rgba(186, 232, 245, 0.52)');
=======
    pRect(spoutX, by - 9, 1, 7, 'rgba(186, 232, 245, 0.56)');
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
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
<<<<<<< HEAD
    pRect(pivotX, pivotY, 2, 2, pal.bark[0]);
=======
    pRect(pivotX, pivotY, 2, 2, pal.wood[0]);
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)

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

<<<<<<< HEAD
    // 6. Warm Flickering Yukimi-dōrō Lantern Glow & Water Reflection Column
    const flick = 0.85 + 0.15 * Math.sin(time * 0.0052) + 0.06 * Math.cos(time * 0.013);
    if (!gpuOn) {
        const glowSprite = getKoiLanternGlow(22, isLightMode);
        ctx.save();
        ctx.globalAlpha = flick;
        ctx.drawImage(glowSprite, bx - 22, by - 9 - 22);
        ctx.restore();
    }
=======
    // 4. Warm Flickering Yukimi-dōrō Lantern Glow & Water Reflection Column (ZERO square box!)
    const flick = 0.85 + 0.15 * Math.sin(time * 0.0052) + 0.06 * Math.cos(time * 0.013);
    koiDrawSoftGlow(bx, by - 9, isLightMode ? 18 : 28, 252, 194, 76, (isLightMode ? 0.16 : 0.34) * flick);
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
    const lIdx = Math.max(0, Math.min(7, Math.round((flick - 0.64) / 0.42 * 7)));
    pRect(bx - 4, by - 11, 9, 5, KOI_LANTERN_BODY_LUT[lIdx]);
    pRect(bx - 2, by - 10, 5, 3, '#fffbeb');
    pRect(bx, by - 11, 1, 5, pal.stone[0]);
    pRect(bx - 4, by - 9, 9, 1, pal.stone[0]);

<<<<<<< HEAD
    for (let ry = 0; ry < 9; ry++) {
        const drift = Math.round(Math.sin(time * 0.0032 + ry * 1.1) * (1.5 + ry * 0.25));
        const rw = Math.max(2, 10 - ry);
        pRect(bx - 12 - Math.floor(rw * 0.5) + drift, by + 6 + ry * 2, rw, 1, isLightMode ? KOI_LANTERN_REF_LUT[ry].day : KOI_LANTERN_REF_LUT[ry].night);
=======
    // Gentle warm lantern shimmer strictly on open pond water to the LEFT of the stone terrace boulder (ZERO water lines over dry granite!)
    for (let ry = 0; ry < 6; ry++) {
        const drift = Math.round(Math.sin(time * 0.0032 + ry * 1.1) * (1.2 + ry * 0.22));
        const rw = Math.max(2, 8 - ry);
        pRect(bx - 42 - Math.floor(rw * 0.5) + drift, by - 4 + ry * 2, rw, 1, isLightMode ? KOI_LANTERN_REF_LUT[ry].day : KOI_LANTERN_REF_LUT[ry].night);
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
    }
}

// ============================================================================
// BÖLÜM BAŞI: EL İŞÇİLİĞİ ZEN KAPLUMBAĞASI (38x18px) & KYOTO MIZUCHI EJDERHASI
// ============================================================================

const koiTerrapinCache = new Map();

function getTerrapinColors(light) {
    if (light) {
        return {
<<<<<<< HEAD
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
=======
            o: koiHexToU32('#181c16'), // soft deep umber-slate selective outline
            d: koiHexToU32('#2d3622'), // deep shaded mahogany-olive scute crevice
            m: koiHexToU32('#4a5934'), // earthy Kyoto olive-chestnut carapace
            w: koiHexToU32('#6c7d44'), // sunlit moss-olive scute facet
            h: koiHexToU32('#96a85e'), // soft warm sunlit dome crest
            g: koiHexToU32('#7d683b'), // natural warm bronze-ochre carapace rim (NO neon yellow!)
            y: koiHexToU32('#a8996c'), // muted sandy plastron belly
            s: koiHexToU32('#3b4d38'), // natural olive-slate turtle skin
            l: koiHexToU32('#5e7552'), // warm lit crown & neck highlight
            r: koiHexToU32('#ba7a43'), // subtle authentic Japanese Ishigame amber cheek stripe
            e: koiHexToU32('#e8e2b5'), // subtle eye glint
            p: koiHexToU32('#0e120f'), // dark eye pupil
            k: koiHexToU32('#d8edf2'),
        };
    }
    return {
        o: koiHexToU32('#080d12'),
        d: koiHexToU32('#121c1d'),
        m: koiHexToU32('#213430'),
        w: koiHexToU32('#334e44'),
        h: koiHexToU32('#4b6e5d'),
        g: koiHexToU32('#47422e'),
        y: koiHexToU32('#5e5b48'),
        s: koiHexToU32('#1b2e2e'),
        l: koiHexToU32('#304c47'),
        r: koiHexToU32('#6e4e32'),
        e: koiHexToU32('#a9b8a0'),
        p: koiHexToU32('#05080a'),
        k: koiHexToU32('#8cb5c4'),
    };
}

// Sculpted Japanese Pond Turtle (Mauremys japonica / Ishigame) — domed hexagonal-scute carapace, graceful arched neck & grounded webbed limbs!
const TERRAPIN_IDLE_MATRIX = [
    '................ooooooo.............',
    '............ooommwhhhwmmoo..........',
    '..........oomwwdmwwwwwmdwwmo........',
    '.........omwwmdmwwwwwwwmdmwwmo......',
    '....ooo..mwwdmmwwwwwwwwwmmdwwmo.....',
    '..olllso.mmdmwwwmdmmmmdwwwmdmmo.....',
    '.olepslso.dmwmddmgggggmddmwmddmo....',
    '.ossrrlssomdddgggggggggggdddmmo.....',
    '..oooslsssooggyyyyyyyyyyygggoo......',
    '......oosssooyydddddddddyyooosoo....',
    '.......oslssooddd.....dddooslso.....',
    '.......osllso.............oslsso....',
    '......oollloo............oollloo....',
    '....................................',
];

const TERRAPIN_BLINK_MATRIX = TERRAPIN_IDLE_MATRIX.map((row, idx) =>
    idx === 6 ? '.osssslso.dmwmddmgggggmddmwmddmo....' : row
);

const TERRAPIN_LOOK_MATRIX = [
    '................ooooooo.............',
    '............ooommwhhhwmmoo..........',
    '...ooo....oomwwdmwwwwwmdwwmo........',
    '.olllso..omwwmdmwwwwwwwmdmwwmo......',
    'olepslso.mwwdmmwwwwwwwwwmmdwwmo.....',
    'ossrrlsso.mmdmwwwmdmmmmdwwwmdmmo....',
    '.oooslssso.dmwmddmgggggmddmwmddmo...',
    '....ooslssoomdddgggggggggggdddmmo...',
    '......oossssooggyyyyyyyyyyygggoo....',
    '........oossooyydddddddddyyooosoo...',
    '........oslssooddd.....dddooslso....',
    '........osllso.............oslsso...',
    '.......oollloo............oollloo...',
    '....................................',
];

const TERRAPIN_SWIM_0 = [
    '................ooooooo.............',
    '............ooommwhhhwmmoo..........',
    '..........oomwwdmwwwwwmdwwmo........',
    '.........omwwmdmwwwwwwwmdmwwmo......',
    '...ooo...mwwdmmwwwwwwwwwmmdwwmo.....',
    '.olllso..mmdmwwwmdmmmmdwwwmdmmo.....',
    'olepslso..dmwmddmgggggmddmwmddmo....',
    'ossrrlsssomdddgggggggggggdddmmoo....',
    '.oooslsssooggyyyyyyyyyyygggoosoo....',
    '.....ooosllsooyyddddddddyyooollso...',
    '......oslllo...............ooollso..',
    '.....oslllo..................ooolo..',
    '.....ooooo.....................ooo..',
    '....................................',
];

const TERRAPIN_SWIM_1 = [
    '................ooooooo.............',
    '............ooommwhhhwmmoo..........',
    '..........oomwwdmwwwwwmdwwmo........',
    '.........omwwmdmwwwwwwwmdmwwmo......',
    '...ooo...mwwdmmwwwwwwwwwmmdwwmo.....',
    '.olllso..mmdmwwwmdmmmmdwwwmdmmo.....',
    'olepslso..dmwmddmgggggmddmwmddmo....',
    'ossrrlsssomdddgggggggggggdddmmoo....',
    '.oooslsssooggyyyyyyyyyyygggoosoo....',
    '.......oooollsoyyddddddyyoosllo.....',
    '..........oolllo........oolllso.....',
    '...........oolllo........oolloo.....',
    '............ooooo.........oooo......',
    '....................................',
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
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
<<<<<<< HEAD
    wpIdx: 1,
=======
    wpIdx: 0,
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
    loopDir: 1,
    lastTime: 0,
};

export function resetKoiWildlife() {
    koiMizuchiRoam.initialized = false;
    koiMizuchiRoam.lastTime = 0;
}

export function drawKoiPondWildlifeActors(time, getReactionFn, registerHitboxFn) {
<<<<<<< HEAD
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
=======
    const wl = getKoiWaterlineY(ph);

    // -------------------------------------------------------------------------
    // 1. MYTHIC KYOTO MIZUCHI WATER-SERPENT (koi_loch_ness — OUTER POND WATER U-ARC!)
    //    Starts at (0.16 * pw, 0.46 * ph) — 100% IN POND WATER below waterlineY (0.42 * ph),
    //    patrolling strictly around the outer pond cove WITHOUT ever entering center UI or crossing land!
    // -------------------------------------------------------------------------
    const waypoints = [
        { x: Math.round(pw * 0.16), y: Math.round(ph * 0.46) }, // Left pond cove below Karesansui terrace (test spawn!)
        { x: Math.round(pw * 0.16), y: Math.round(ph * 0.72) },
        { x: Math.round(pw * 0.34), y: Math.round(ph * 0.89) },
        { x: Math.round(pw * 0.54), y: Math.round(ph * 0.89) },
        { x: Math.round(pw * 0.78), y: Math.round(ph * 0.74) },
        { x: Math.round(pw * 0.80), y: Math.round(ph * 0.58) }, // Right pond bay cleanly below Hōrai-jima Island!
    ];

    if (!koiMizuchiRoam.initialized || koiMizuchiRoam.x < 40 || koiMizuchiRoam.x > pw - 40 || koiMizuchiRoam.y < wl + 4 || koiMizuchiRoam.y > ph - 6) {
        koiMizuchiRoam.initialized = true;
        koiMizuchiRoam.wpIdx = 0;
        koiMizuchiRoam.loopDir = 1;
        koiMizuchiRoam.x = waypoints[0].x;
        koiMizuchiRoam.y = waypoints[0].y;
        koiMizuchiRoam.targetX = waypoints[1].x;
        koiMizuchiRoam.targetY = waypoints[1].y;
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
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
<<<<<<< HEAD
    const safeToEmerge = koiMizuchiRoam.y >= Math.round(ph * 0.23) && !curInCenterUI;
=======
    const safeToEmerge = koiMizuchiRoam.y >= Math.round(ph * 0.45) && !curInCenterUI;
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
    const emerge = Math.max(safeToEmerge ? baseEmerge : 0, reactEmerge);

    const dt = koiMizuchiRoam.lastTime ? Math.max(0, Math.min(80, time - koiMizuchiRoam.lastTime)) : 16;
    koiMizuchiRoam.lastTime = time;
<<<<<<< HEAD
    const targetWp = waypoints[koiMizuchiRoam.wpIdx] || waypoints[1];
=======
    const targetWp = waypoints[koiMizuchiRoam.wpIdx] || waypoints[0];
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
    koiMizuchiRoam.targetX = targetWp.x;
    koiMizuchiRoam.targetY = targetWp.y;
    const dxToT = koiMizuchiRoam.targetX - koiMizuchiRoam.x;
    const dyToT = koiMizuchiRoam.targetY - koiMizuchiRoam.y;
    const distToT = Math.hypot(dxToT, dyToT);
<<<<<<< HEAD
    if (distToT < 16) {
        koiMizuchiRoam.wpIdx = (koiMizuchiRoam.wpIdx + koiMizuchiRoam.loopDir + waypoints.length) % waypoints.length;
        const nextWp = waypoints[koiMizuchiRoam.wpIdx];
=======
    if (distToT < 14) {
        let nextIdx = koiMizuchiRoam.wpIdx + koiMizuchiRoam.loopDir;
        if (nextIdx >= waypoints.length) {
            koiMizuchiRoam.loopDir = -1;
            nextIdx = waypoints.length - 2;
        } else if (nextIdx < 0) {
            koiMizuchiRoam.loopDir = 1;
            nextIdx = 1;
        }
        koiMizuchiRoam.wpIdx = nextIdx;
        const nextWp = waypoints[nextIdx];
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
        koiMizuchiRoam.targetX = nextWp.x;
        koiMizuchiRoam.targetY = nextWp.y;
    } else if (dt > 0) {
        const moveSpeed = 0.025 * (1 - emerge * 0.85);
        koiMizuchiRoam.vx = (dxToT / distToT) * moveSpeed;
        koiMizuchiRoam.vy = (dyToT / distToT) * moveSpeed;
<<<<<<< HEAD
        koiMizuchiRoam.x = Math.max(64, Math.min(pw - 90, koiMizuchiRoam.x + koiMizuchiRoam.vx * dt));
        koiMizuchiRoam.y = Math.max(58, Math.min(ph - 14, koiMizuchiRoam.y + koiMizuchiRoam.vy * dt));
=======
        koiMizuchiRoam.x = Math.max(64, Math.min(pw - 86, koiMizuchiRoam.x + koiMizuchiRoam.vx * dt));
        koiMizuchiRoam.y = Math.max(wl + 10, Math.min(ph - 14, koiMizuchiRoam.y + koiMizuchiRoam.vy * dt));
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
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
<<<<<<< HEAD
        const liftY = Math.round(emerge * (38 + rearExtra));
=======
        const liftY = Math.round(emerge * (36 + rearExtra));
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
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
<<<<<<< HEAD
    // 2. HAND-CRAFTED ZEN POND TERRAPIN ON MOSS-DRAPED BOULDER (koi_terrapin!)
=======
    // 2. HAND-CRAFTED ZEN POND TERRAPIN ON SCULPTED MOSS-DRAPED KYOTO BOULDER (koi_terrapin!)
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
    // -------------------------------------------------------------------------
    const rockX = pw >= 400 ? Math.min(Math.round(pw * 0.75), pw - 152) : Math.round(pw * 0.75);
    const rockY = ph - 7;
    const pal = isLightMode ? KOI_PALETTES.day : KOI_PALETTES.night;
<<<<<<< HEAD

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
=======
    const wxMode = getKoiWeatherMode();

    // Cached organic sculpted granite basking boulder (ZERO flat gray rectangle slab!)
    const rockKey = `terrapin_rock_v2|${isLightMode ? 1 : 0}|${wxMode}`;
    let rockCanvas = koiLruGet(koiTerrapinCache, rockKey);
    if (!rockCanvas) {
        const u = getKoiPalU32(isLightMode);
        const rSurf = createKoiSurface(54, 26);
        paintKoiStoneBoulder(rSurf, 27, 16, 20, 8, u.stone, u.moss, u.snow, wxMode === 'snow', 733, true);
        paintKoiStoneBoulder(rSurf, 14, 19, 9, 4, u.stone, u.moss, u.snow, wxMode === 'snow', 751, false);
        paintKoiStoneBoulder(rSurf, 41, 18, 7, 4, u.stone, u.moss, u.snow, wxMode === 'snow', 769, false);
        rockCanvas = rSurf.toCanvas();
        koiLruSet(koiTerrapinCache, rockKey, rockCanvas, 18);
    }
    ctx.drawImage(rockCanvas, rockX - 27, rockY - 17);
    // Subtle concentric glassy water contact rim around the submerged granite boulder base
    const rimA = isLightMode ? 'rgba(216, 246, 240, 0.24)' : 'rgba(110, 188, 214, 0.16)';
    pRect(rockX - 21, rockY + 1, 42, 1, rimA);

    const reedSway = Math.round(Math.sin(time * 0.002) * 1.0);
    pRect(rockX + 16, rockY - 8, 1, 6, pal.moss[1]);
    pRect(rockX + 16 + reedSway, rockY - 11, 1, 4, pal.moss[3]);
    pRect(rockX + 19, rockY - 7, 1, 5, pal.moss[2]);
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)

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

<<<<<<< HEAD
    pRect(tx - 12, ty - 6, 24, 3, 'rgba(2, 10, 14, 0.36)');
    const terrImg = getBakedTerrapinFrame(swimPose, isLightMode, tDir >= 0);
    ctx.drawImage(terrImg, tx - 19, ty - 19);

=======
    pRect(tx - 11, ty - 5, 22, 2, 'rgba(2, 10, 14, 0.34)');
    const terrImg = getBakedTerrapinFrame(swimPose, isLightMode, tDir >= 0);
    ctx.drawImage(terrImg, tx - 19, ty - 19);

    koiLastTerrapinRender = {
        rockCanvas,
        rockX,
        rockY,
        rimA,
        reedSway,
        moss1: pal.moss[1],
        moss2: pal.moss[2],
        moss3: pal.moss[3],
        terrImg,
        tx,
        ty,
        isBasking: !terrReact || terrReact.progress < 0.14 || terrReact.progress >= 0.86,
    };

>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
    if (registerHitboxFn) {
        registerHitboxFn('koi_terrapin', tx - 20, ty - 24, rockX + 20, rockY + 8, 2);
    }
}
