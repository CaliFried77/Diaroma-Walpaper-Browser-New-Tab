import { ctx, pw, ph, pRect } from './07-habitat-state.js';
import { isLightMode } from './01-core-ui.js';
import { hash2i } from './pixel-shaders.js';
import { pushGpuWaterRipple } from './pixel-gpu-engine.js';

/* BETTA AQUASCAPE DIORAMA — Takashi Amano / ADA IAPLC Nature Aquarium Pixel-Art Engine
   - High-speed Uint32Array ImageData rasterizer + precomputed LUT noise + Bayer4 + multi-key LRU caches
   - 4-Plane Underwater Atmospheric Perspective:
     * Plane 1: Luminous 6500K ADA WRGB crystal water column (Day) / Moonlit Sapphire LED (Night)
                + lush misty concave-U background stem forest rising high along left & right walls
     * Plane 2: Asymmetric faceted Iwagumi Seiryu / Ohko Mountain Stone massifs (grounded wide bases,
                stepped angular crags, subtle calcite micro-fissures, moss cushions — zero pointy cones!)
                framing a winding white La Plata cosmetic sand trail vanishing smoothly into rear mist
     * Plane 3: Mathematically-connected sweeping Red Moor / Spider Driftwood centerpiece arch (left) +
                balancing gnarled wood root (right), dressed with Christmas Moss, Anubias nana &
                iridescent Bucephalandra rosettes (100% exact Bezier joins — ZERO floating twigs!)
     * Plane 4: Organic curved ADA Amazonia Aquasoil terraces blending smoothly into the sand canyon
                and right-center Axolotl sand cove (zero hard vertical cuts!), river retaining pebbles,
                sculpted Marimo moss balls, subtle blown-glass ADA Lily Pipe, CO2 Diffuser & Betta Bubble Nest
   - Live Dynamic Atmosphere:
     * Shimmering underside surface meniscus, delicate volumetric light shafts, ultra-fine CO2 mist,
       plant O2 pearling, and a tranquil background school of 5 miniature Cardinal Neon Tetras!
   - 4 Handcrafted Interactive Tank Mates:
     * Leucistic Pink Axolotl (betta_axolotl, 48x26px), Golden Fibonacci Mystery Snail (betta_snail),
       and Pair of Ruby Red Cherry Shrimp (betta_shrimp)! */

// ============================================================================
// BÖLÜM BAŞI: HIZLI UINT32 PIXEL SURFACE, GÜRÜLTÜ TABLOSU & LRU ÖNBELLEK
// ============================================================================

const BT_NOISE_SIZE = 256;
const BT_NOISE_MASK = BT_NOISE_SIZE - 1;
const BT_NOISE_LUT = new Float32Array(BT_NOISE_SIZE * BT_NOISE_SIZE);
for (let ny = 0; ny < BT_NOISE_SIZE; ny++) {
    for (let nx = 0; nx < BT_NOISE_SIZE; nx++) {
        BT_NOISE_LUT[(ny << 8) | nx] = hash2i(nx * 19 + 41, ny * 29 + 53);
    }
}

function btFastNoise(x, y) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const x0 = xi & BT_NOISE_MASK;
    const y0 = yi & BT_NOISE_MASK;
    const x1 = (x0 + 1) & BT_NOISE_MASK;
    const y1 = (y0 + 1) & BT_NOISE_MASK;
    const r0 = y0 << 8;
    const r1 = y1 << 8;
    const n00 = BT_NOISE_LUT[r0 | x0];
    const n10 = BT_NOISE_LUT[r0 | x1];
    const n01 = BT_NOISE_LUT[r1 | x0];
    const n11 = BT_NOISE_LUT[r1 | x1];
    return (n00 + (n10 - n00) * u) * (1 - v) + (n01 + (n11 - n01) * u) * v;
}

function btFastFbm(x, y) {
    return (
        btFastNoise(x, y) * 0.56 +
        btFastNoise(x * 2.04 + 17.1, y * 2.04 + 13.7) * 0.29 +
        btFastNoise(x * 4.09 + 37.3, y * 4.09 + 29.1) * 0.15
    );
}

const BT_BAYER4 = new Float32Array([
    0 / 16, 8 / 16, 2 / 16, 10 / 16,
    12 / 16, 4 / 16, 14 / 16, 6 / 16,
    3 / 16, 11 / 16, 1 / 16, 9 / 16,
    15 / 16, 7 / 16, 13 / 16, 5 / 16,
]);

function btBayer(x, y) {
    return BT_BAYER4[((y & 3) << 2) | (x & 3)];
}

function btRandInt(a, b, mod) {
    return Math.floor(hash2i(a * 17 + 11, b * 31 + 7) * mod) % mod;
}

function btHexToU32(hex, alpha = 255) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return ((alpha & 255) << 24) | (b << 16) | (g << 8) | r;
}

function btRampToU32(arr) {
    const out = new Uint32Array(arr.length);
    for (let i = 0; i < arr.length; i++) out[i] = btHexToU32(arr[i]);
    return out;
}

function btRgbaToU32(r, g, b, aFloat) {
    const aa = Math.max(0, Math.min(255, Math.round(aFloat * 255)));
    return (aa << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255);
}

function btBlendU32(dst, sr, sg, sb, sa) {
    if (sa <= 0.002) return dst;
    const da = (dst >>> 24) & 255;
    if (da === 0) return btRgbaToU32(sr, sg, sb, sa);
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

function btCreateSurface(w, h) {
    const data = new Uint32Array(w * h);
    const setPx = (x, y, u32) => {
        const ix = Math.round(x);
        const iy = Math.round(y);
        if (ix >= 0 && ix < w && iy >= 0 && iy < h) data[iy * w + ix] = u32;
    };
    const blendPx = (x, y, sr, sg, sb, sa) => {
        const ix = Math.round(x);
        const iy = Math.round(y);
        if (ix >= 0 && ix < w && iy >= 0 && iy < h) {
            data[iy * w + ix] = btBlendU32(data[iy * w + ix], sr, sg, sb, sa);
        }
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
                data[row + px] = btBlendU32(data[row + px], sr, sg, sb, sa);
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
    return { w, h, data, setPx, blendPx, fillRect, blendRect, toCanvas };
}

function btFlipSurfaceH(surf) {
    const out = btCreateSurface(surf.w, surf.h);
    const w = surf.w;
    for (let y = 0; y < surf.h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) out.data[row + (w - 1 - x)] = surf.data[row + x];
    }
    return out;
}

function btPaintDisk(surf, cx, cy, rx, ry, colU32) {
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

function btPaintCapsule(surf, ax, ay, bx, by, rA, rB, colU32) {
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * 1.8));
    for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = ax + (bx - ax) * t;
        const y = ay + (by - ay) * t;
        const r = rA + (rB - rA) * t;
        btPaintDisk(surf, x, y, r, r * 0.94, colU32);
    }
}

/** Exact quadratic Bezier point evaluation so EVERY child branch joins 100% solidly inside its parent trunk! */
function btEvalBezier(x0, y0, cx, cy, x1, y1, t) {
    const inv = 1 - t;
    return [
        inv * inv * x0 + 2 * inv * t * cx + t * t * x1,
        inv * inv * y0 + 2 * inv * t * cy + t * t * y1,
    ];
}

function btPaintBezierWood(surf, x0, y0, cx, cy, x1, y1, rStart, rEnd, woodRamp, mossRamp, seed) {
    const estLen = Math.hypot(cx - x0, cy - y0) + Math.hypot(x1 - cx, y1 - cy);
    const steps = Math.max(12, Math.ceil(estLen * 2.5));
    const sw = surf.w;
    const sh = surf.h;
    const data = surf.data;
    const maxW = woodRamp.length - 1;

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
        const halfSamples = Math.max(1, Math.ceil(r * 2.2));
        for (let k = -halfSamples; k <= halfSamples; k++) {
            const u = k / halfSamples;
            const d = u * r;
            const ix = Math.round(px + nx * d);
            const iy = Math.round(py + ny * d);
            if (ix < 0 || ix >= sw || iy < 0 || iy >= sh) continue;

            const ledDot = (nx * -0.28 + ny * -0.96) * u;
            const grain = btFastNoise(ix * 0.24 + seed * 0.5, iy * 0.42);
            const lit = 0.46 + ledDot * 0.48 + (grain - 0.46) * 0.42;
            let col = woodRamp[Math.max(0, Math.min(maxW, Math.floor(lit * (maxW + 0.92))))];
            if (mossRamp && ledDot > 0.36 && grain > 0.58 && t > 0.10 && t < 0.88) {
                col = mossRamp[ledDot > 0.65 ? 4 : 3];
            }
            data[iy * sw + ix] = col;
        }
    }
}

function btLruGet(map, key) {
    if (!map.has(key)) return undefined;
    const val = map.get(key);
    map.delete(key);
    map.set(key, val);
    return val;
}

function btLruSet(map, key, val, maxEntries) {
    if (map.has(key)) map.delete(key);
    map.set(key, val);
    while (map.size > maxEntries) {
        const oldest = map.keys().next().value;
        map.delete(oldest);
    }
}

// ============================================================================
// BÖLÜM BAŞI: AKVARYUM GEOMETRİSİ, PALETLER & SU AKINTISI SÖZLEŞMELERİ
// ============================================================================

export function getBettaSubstrateY(x, width = pw, height = ph) {
    const nx = x / Math.max(1, width);
    const canyonCenter = 0.495;
    const canyonHalf = 0.132;
    const dxC = Math.abs(nx - canyonCenter);
    if (dxC < canyonHalf) {
        const edge = dxC / canyonHalf;
        return Math.round(height - 8 - Math.pow(edge, 2.4) * 3 - Math.cos(edge * Math.PI * 0.5) * 1.4);
    }
    const axoCenter = Math.min(Math.round(width * 0.69), width - 142) / Math.max(1, width);
    const axoDist = Math.abs(nx - axoCenter);
    const moundBase = Math.pow(Math.min(1, Math.max(0, dxC - 0.04) * 2.02), 1.42) * Math.min(24, height * 0.072);
    let y = height - 8 - moundBase - Math.sin(x * 0.036) * 1.5;
    if (axoDist < 0.088) {
        const coveBlend = Math.cos((axoDist / 0.088) * Math.PI * 0.5);
        const coveTarget = height - 13;
        y = y * (1 - coveBlend * 0.74) + coveTarget * (coveBlend * 0.74);
    }
    return Math.round(Math.max(height * 0.72, Math.min(height - 6, y)));
}

/** Exact Red Moor Driftwood main arch curve (matches btPaintBezierWood control points 1:1!) */
function btGetLeftArchParams(width, height) {
    const x0 = -8;
    const y0 = height * 0.80;
    const endX = Math.min(238, Math.round(width * 0.372));
    const cx = endX * 0.46;
    const cy = height * 0.46;
    const x1 = endX;
    const y1 = getBettaSubstrateY(endX, width, height) + 4;
    return { x0, y0, cx, cy, x1, y1 };
}

export function getBettaDriftwoodArchY(x, width = pw, height = ph) {
    const p = btGetLeftArchParams(width, height);
    const t = Math.max(0, Math.min(1, (x - p.x0) / Math.max(1, p.x1 - p.x0)));
    const [, py] = btEvalBezier(p.x0, p.y0, p.cx, p.cy, p.x1, p.y1, t);
    return Math.round(py);
}

export function getBettaLandmarks(width = pw, height = ph) {
    const p = btGetLeftArchParams(width, height);
    const maxArchX = p.x1;
    const axoX = Math.min(Math.round(width * 0.69), width - 142);
    const axoSoilY = getBettaSubstrateY(axoX, width, height);
    const axoY = Math.min(height - 19, axoSoilY - 4);

    // Golden Mystery Snail rides smoothly along the exact upper crest of the Red Moor driftwood arch
    const [snBx, snBy] = btEvalBezier(p.x0, p.y0, p.cx, p.cy, p.x1, p.y1, 0.44);
    const snailX = Math.round(snBx);
    const snailY = Math.round(snBy) - 6;

    // Pair of Ruby Cherry Shrimp perches (1 solidly on driftwood arch, 1 on front-right Marimo moss ball)
    const [sh1x, sh1y] = btEvalBezier(p.x0, p.y0, p.cx, p.cy, p.x1, p.y1, 0.70);
    const shrimp1X = Math.round(sh1x);
    const shrimp1Y = Math.round(sh1y) - 4;
    const marimoRightX = Math.round(width * 0.605);
    const shrimp2X = marimoRightX;
    const shrimp2Y = getBettaSubstrateY(marimoRightX, width, height) - 8;

    const lilyPipeX = 15;
    const lilyPipeY = 20;
    const diffuserX = width - 22;
    const diffuserY = getBettaSubstrateY(diffuserX, width, height) - 10;
    const bubbleNestX = Math.round(width * 0.145);
    const bubbleNestY = 5;

    const [r1x, r1y] = btEvalBezier(p.x0, p.y0, p.cx, p.cy, p.x1, p.y1, 0.28);
    const [r2x, r2y] = btEvalBezier(p.x0, p.y0, p.cx, p.cy, p.x1, p.y1, 0.58);
    const restSpots = [
        { x: Math.round(r1x), y: Math.round(r1y) - 14 },
        { x: Math.round(r2x), y: Math.round(r2y) - 14 },
        { x: Math.round(width * 0.495), y: Math.max(48, Math.round(height - 76)) },
        { x: Math.round(width * 0.80), y: getBettaSubstrateY(Math.round(width * 0.80), width, height) - 34 },
    ];

    return {
        maxArchX,
        axoX,
        axoY,
        snailX,
        snailY,
        shrimp1X,
        shrimp1Y,
        shrimp2X,
        shrimp2Y,
        marimoRightX,
        lilyPipeX,
        lilyPipeY,
        diffuserX,
        diffuserY,
        bubbleNestX,
        bubbleNestY,
        restSpots,
    };
}

/** Smooth continuous ADA Lily-Pipe aquarium circulation current */
export function getBettaCurrent(x, y, time) {
    const depth = y / Math.max(1, ph);
    const gentleFlow = (1 - depth * 0.55) * 0.70;
    const wave = Math.sin(time * 0.0011 - x * 0.015 + y * 0.012) * 0.65
        + Math.cos(time * 0.0021 - x * 0.028) * 0.35;
    return gentleFlow + wave;
}

const BT_SKY_STOPS = Object.freeze({
    day: ['#7ed4d8', '#3ba7b5', '#1b7a8c', '#0e5266', '#083242'],
    night: ['#0b263d', '#081e33', '#061729', '#04101e', '#020a14'],
});

export function getBettaSkyStops(light = isLightMode) {
    return light ? BT_SKY_STOPS.day : BT_SKY_STOPS.night;
}

const BT_PALETTES = Object.freeze({
    day: {
        farPlant: ['#10424f', '#175a61', '#227570', '#399680'],
        farRed: ['#292d44', '#40314b', '#5d3951', '#7d4a5c'],
        stone: ['#1c2830', '#2b3b45', '#40535e', '#596e78', '#7d9299', '#a8babd'],
        wood: ['#211511', '#3b2419', '#5c3824', '#825132', '#a87048', '#cc9668'],
        shipWood: ['#161c24', '#262b33', '#3e3838', '#5e4e44', '#856b56', '#b09274'],
        shipDark: ['#09131a', '#11212b'],
        shipBrass: ['#203f3b', '#386b60', '#63a38c', '#d1c17e'],
        shipSail: ['#56706f', '#89a19a', '#c9d6c7'],
        soil: ['#141213', '#211c1b', '#302824', '#453932'],
        sand: ['#5c6d6b', '#8e9285', '#bebaa8', '#dfdacc', '#f2eee0'],
        moss: ['#0c2e28', '#154d3b', '#22734b', '#3c9e59', '#6ec96b', '#a8e37f'],
        stemGreen: ['#0d362e', '#175943', '#268253', '#45b064', '#82d977'],
        stemRed: ['#451026', '#751935', '#ad2843', '#de4b58', '#f78686'],
        buce: ['#0f2e3b', '#174957', '#246b73', '#4a9999', '#8cd4cc'],
        glass: ['#a8dfe8', '#d6f5fa', '#ffffff'],
        causticRgb: '214, 250, 246',
        mistRgb: '148, 218, 222',
    },
    night: {
        farPlant: ['#051824', '#082433', '#0d3442', '#174b59'],
        farRed: ['#121426', '#1e1930', '#2e1f38', '#442b47'],
        stone: ['#09101a', '#131e2c', '#1e2f42', '#2e455c', '#466178', '#6a879e'],
        wood: ['#100b0d', '#1e1416', '#30201f', '#47302a', '#634438', '#825e4c'],
        shipWood: ['#060c14', '#0f1926', '#1b2838', '#2c3d50', '#455c70', '#6e8ea6'],
        shipDark: ['#03070e', '#07111d'],
        shipBrass: ['#0e2228', '#1d3f46', '#397074', '#76b3b0'],
        shipSail: ['#182d3d', '#2b4a5e', '#4f7a92'],
        soil: ['#09090d', '#121218', '#1c1b22', '#292730'],
        sand: ['#1b2c38', '#334857', '#4f6878', '#6f8b9c', '#95b2c2'],
        moss: ['#061a1c', '#0b2e2d', '#13473e', '#206b55', '#369470', '#5dc293'],
        stemGreen: ['#061d20', '#0c3332', '#155046', '#24755e', '#43a37e'],
        stemRed: ['#290a1b', '#47122a', '#6e1e38', '#99334d', '#c75a6f'],
        buce: ['#081a26', '#0e2d3d', '#194657', '#2d6d7d', '#58a3ad'],
        glass: ['#447c96', '#7bc4de', '#cff2fc'],
        causticRgb: '94, 214, 228',
        mistRgb: '56, 148, 174',
    },
});

function btCompileU32(p) {
    return {
        farPlant: btRampToU32(p.farPlant),
        farRed: btRampToU32(p.farRed),
        stone: btRampToU32(p.stone),
        wood: btRampToU32(p.wood),
        shipWood: btRampToU32(p.shipWood),
        shipDark: btRampToU32(p.shipDark),
        shipBrass: btRampToU32(p.shipBrass),
        shipSail: btRampToU32(p.shipSail),
        soil: btRampToU32(p.soil),
        sand: btRampToU32(p.sand),
        moss: btRampToU32(p.moss),
        stemGreen: btRampToU32(p.stemGreen),
        stemRed: btRampToU32(p.stemRed),
        buce: btRampToU32(p.buce),
        glass: btRampToU32(p.glass),
    };
}

const BT_PAL_U32 = {
    day: btCompileU32(BT_PALETTES.day),
    night: btCompileU32(BT_PALETTES.night),
};

export function getBettaPalette(light = isLightMode) {
    return light ? BT_PALETTES.day : BT_PALETTES.night;
}

// ============================================================================
// BÖLÜM BAŞI: STATİK ADA NATURE AQUARIUM HARDSCAPE (ASYMETRİK TAŞLAR, BAĞLI KÜTÜK, KUM VADİSİ)
// ============================================================================

const btStaticLRU = new Map();

/**
 * Paints an authentic asymmetric faceted Iwagumi Seiryu Mountain Stone massif
 * (broad grounded base, stepped angular shoulders, crisp facets & natural moss pockets — ZERO pointy cones or zebra stripes!)
 */
function btPaintIwagumiRock(surf, cfg, stoneRamp, mossRamp) {
    const { bx, topY, baseW, lean, asymL = 0.95, asymR = 1.05, shoulder = 0.42, seed } = cfg;
    const h = Math.max(14, surf.h - topY);
    const sw = surf.w;
    const sh = surf.h;
    const data = surf.data;
    const maxS = stoneRamp.length - 1;

    for (let y = Math.max(0, Math.round(topY)); y < sh; y++) {
        const prog = (y - topY) / h; // 0 = craggy peak, 1 = wide buried base
        // Stepped organic angular mountain profile (broadens in fractured terraces rather than a straight triangle!)
        const stepL = prog > shoulder ? 0.24 : 0;
        const stepR = prog > (shoulder + 0.14) ? 0.22 : 0;
        const nL = (btFastFbm(seed * 1.1, y * 0.11) - 0.5) * 9.0;
        const nR = (btFastFbm(seed * 2.3 + 7, y * 0.11) - 0.5) * 9.0;
        const halfBase = baseW * 0.52;
        const leftSpan = Math.max(3, Math.round((4.5 + (Math.pow(prog, 0.74) + stepL) * halfBase * asymL) + nL));
        const rightSpan = Math.max(3, Math.round((4.5 + (Math.pow(prog, 0.78) + stepR) * halfBase * asymR) + nR));
        const cx = Math.round(bx + (1 - prog) * h * lean);
        const x0 = Math.max(0, cx - leftSpan);
        const x1 = Math.min(sw - 1, cx + rightSpan);
        const row = y * sw;

        for (let x = x0; x <= x1; x++) {
            // Divide rock into 3 broad angled planar stone faces (left lit face, central ridge, right shadow face!)
            const ridgeX = cx + Math.round(Math.sin(prog * 5.2 + seed) * (baseW * 0.08));
            const u = (x - ridgeX) / Math.max(4, (x < ridgeX ? leftSpan : rightSpan));
            const facetLight = u < 0 ? (0.68 - Math.abs(u) * 0.18) : (0.34 - Math.min(1, u) * 0.28);
            const microCrack = btFastFbm((x + seed * 5) * 0.20, (y + seed * 3) * 0.18);
            // Delicate oblique slate bedding grain (subtle natural mineral texture — NO thick zebra stripes!)
            const grain = Math.sin((x * 0.14 * (lean >= 0 ? 1 : -1) + y * 0.30) + microCrack * 3.2) * 0.09;
            const lit = facetLight + (1 - prog) * 0.14 + (microCrack - 0.48) * 0.32 + grain;

            let col;
            if (microCrack < 0.22 && prog > 0.16) {
                col = stoneRamp[0]; // crisp dark mineral shadow crevice
            } else if (mossRamp && prog > 0.24 && prog < 0.84 && u < 0.15 && microCrack > 0.69) {
                // Lush velvet aquatic moss clinging to upper shadowed rock ledges
                col = microCrack > 0.78 ? mossRamp[4] : mossRamp[2];
            } else if (Math.abs(x - ridgeX) <= 1 && prog < 0.78 && microCrack > 0.56) {
                // Crisp sunlit rock-ridge highlight edge
                col = stoneRamp[maxS];
            } else {
                const idx = Math.max(0, Math.min(maxS - 1, Math.floor((lit + (btBayer(x, y) - 0.5) * 0.12) * maxS)));
                col = stoneRamp[idx];
            }
            data[row + x] = col;
        }
    }
}

/** Paints a sculpted rosette of broad-leaf Anubias nana or iridescent Bucephalandra rooted on wood/stone */
function btPaintEpiphyteRosette(surf, cx, cy, leafCount, scale, leafRamp, isBuce, seed) {
    surf.fillRect(cx - Math.round(3 * scale), cy, Math.round(6 * scale + 1), 2, leafRamp[0]);
    for (let i = 0; i < leafCount; i++) {
        const u = leafCount === 1 ? 0 : ((i / (leafCount - 1)) * 2 - 1);
        const reachX = u * 7.8 * scale + (btRandInt(i + seed, 13, 3) - 1);
        const reachY = -(4.8 + (1 - Math.abs(u)) * 4.5) * scale;
        const tipX = Math.round(cx + reachX);
        const tipY = Math.round(cy + reachY);

        const steps = Math.max(4, Math.ceil(Math.hypot(reachX, reachY)));
        for (let s = 0; s <= steps; s++) {
            const t = s / steps;
            surf.setPx(cx + reachX * t * 0.72, cy + reachY * t * 0.78, leafRamp[0]);
        }

        const rx = Math.max(2, Math.round((isBuce ? 2.5 : 3.3) * scale));
        const ry = Math.max(2, Math.round((isBuce ? 2.1 : 2.5) * scale));
        for (let dy = -ry; dy <= ry; dy++) {
            for (let dx = -rx; dx <= rx; dx++) {
                const d2 = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry);
                if (d2 > 1.0) continue;
                const lit = (-dx * 0.35 - dy * 0.75) / Math.max(1, ry);
                let col = lit > 0.35 ? leafRamp[4] : (lit > -0.05 ? leafRamp[3] : (lit > -0.45 ? leafRamp[2] : leafRamp[1]));
                if (dy === 0 && Math.abs(dx) < rx - 1) col = leafRamp[1];
                if (isBuce && dx === -1 && dy === -1) col = leafRamp[4];
                surf.setPx(tipX + dx, tipY + dy, col);
            }
        }
    }
}

/** Paints a velvet spherical Marimo Moss Ball with fine fuzzy rim */
function btPaintMarimoBall(surf, cx, cy, r, mossRamp, seed) {
    btPaintDisk(surf, cx, cy + r - 1, r + 1.5, 2.2, btRgbaToU32(2, 10, 16, 0.52));
    for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
            const dist = Math.hypot(dx, dy);
            const fuzz = (btFastNoise((dx + seed * 9) * 0.65, (dy + seed * 5) * 0.65) - 0.5) * 1.1;
            if (dist + fuzz > r + 0.35) continue;
            const lit = (-dx * 0.42 - dy * 0.78) / Math.max(1, r) + (btBayer(cx + dx, cy + dy) - 0.5) * 0.22;
            const idx = Math.max(0, Math.min(mossRamp.length - 1, Math.floor((lit + 0.68) * (mossRamp.length * 0.62))));
            surf.setPx(cx + dx, cy + dy, mossRamp[idx]);
        }
    }
}

/** Paints a sleek blown-glass ADA Lily Pipe outflow (upper-left) & Frosted CO2 Ceramic Diffuser (lower-right) */
function btPaintAquascapeGlassware(surf, width, height, lm, uPal, light) {
    const g = uPal.glass;
    const lx = lm.lilyPipeX;
    const ly = lm.lilyPipeY;
    // Sleek blown-glass vertical drop tube
    surf.blendRect(lx - 5, 0, 4, ly - 2, light ? 215 : 130, light ? 248 : 204, light ? 255 : 235, light ? 0.28 : 0.22);
    for (let y = 0; y < ly - 2; y++) {
        surf.blendPx(lx - 5, y, 240, 252, 255, light ? 0.62 : 0.40);
        surf.blendPx(lx - 2, y, 185, 232, 248, light ? 0.38 : 0.25);
    }
    // Graceful flared Lily Pipe glass funnel curving softly rightward
    for (let s = 0; s < 12; s++) {
        const t = s / 11;
        const px = lx - 4 + s;
        const py = Math.round(ly - 2 + Math.sin(t * Math.PI * 0.5) * 2.5 - t * 3.5);
        const halfH = Math.round(1.8 + t * 3.2);
        surf.blendRect(px, py - halfH, 1, halfH * 2 + 1, light ? 220 : 140, light ? 248 : 212, 255, light ? 0.20 : 0.14);
        surf.blendPx(px, py - halfH, 255, 255, 255, light ? 0.72 : 0.48);
        surf.blendPx(px, py + halfH, 190, 238, 252, light ? 0.44 : 0.30);
    }

    // Subtle Frosted Glass CO2 Ceramic Diffuser tucked near the lower-right planted wall
    const dx = lm.diffuserX;
    const dy = lm.diffuserY;
    for (let y = Math.max(0, dy - 38); y < dy + 4; y++) {
        surf.blendPx(dx + 4, y, 204, 242, 255, light ? 0.32 : 0.20);
    }
    surf.blendRect(dx - 3, dy, 7, 5, light ? 198 : 120, light ? 236 : 190, light ? 248 : 220, light ? 0.34 : 0.26);
    surf.fillRect(dx - 2, dy, 5, 2, light ? btHexToU32('#e8f4f8') : btHexToU32('#94b8c9'));
    surf.fillRect(dx - 2, dy, 3, 1, g[2]);
    surf.blendPx(dx - 3, dy + 1, 255, 255, 255, 0.55);
}

/** Alpha-blends a packed Uint32 color onto the surface */
function btBlendCol(surf, x, y, u32, alpha) {
    surf.blendPx(x, y, u32 & 255, (u32 >>> 8) & 255, (u32 >>> 16) & 255, alpha);
}

/** Draws a crisp 1px pixel line with optional natural catenary sag (for hemp ship rigging & anchor chain) */
function btPaintPixelLine(surf, x0, y0, x1, y1, u32, alpha = 1.0, sag = 0, dashed = false) {
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.35));
    for (let i = 0; i <= steps; i++) {
        if (dashed && (i % 3 === 2)) continue;
        const t = i / steps;
        const px = x0 + (x1 - x0) * t;
        const py = y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * sag;
        if (alpha >= 0.99) surf.setPx(px, py, u32);
        else btBlendCol(surf, px, py, u32, alpha);
    }
}

/** Paints a 3D-shaded cylindrical wooden spar / broken mast / bowsprit with subtle grain & optional moss */
function btPaintShipSpar(surf, ax, ay, bx, by, rA, rB, woodRamp, mossRamp, seed) {
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.max(1, Math.hypot(dx, dy));
    const steps = Math.ceil(len * 2.2);
    const nx = -dy / len;
    const ny = dx / len;
    const maxW = woodRamp.length - 1;
    for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const cx = ax + dx * t;
        const cy = ay + dy * t;
        const r = rA + (rB - rA) * t;
        const samples = Math.max(1, Math.ceil(r * 2.2));
        for (let k = -samples; k <= samples; k++) {
            const u = k / samples;
            // Jagged splintered break at the top 8% of a snapped mast
            if (t > 0.92 && Math.sin(u * 9.0 + seed) + (1 - t) * 14 < 0.2) continue;
            const px = Math.round(cx + nx * (u * r));
            const py = Math.round(cy + ny * (u * r));
            if (px < 0 || px >= surf.w || py < 0 || py >= surf.h) continue;
            const litDot = (nx * -0.45 + ny * -0.89) * u;
            const grain = btFastNoise(px * 0.35 + seed, py * 0.35);
            const lit = 0.44 + litDot * 0.46 + (grain - 0.5) * 0.30;
            let col = woodRamp[Math.max(0, Math.min(maxW, Math.floor(lit * (maxW + 0.85))))];
            if (mossRamp && litDot > 0.30 && grain > 0.66 && t > 0.12 && t < 0.88) {
                col = mossRamp[litDot > 0.58 ? 3 : 2];
            }
            surf.setPx(px, py, col);
        }
    }
}

/**
 * PLANE 1: Handcrafted Crisp Pixel-Art Distant Botanical Aquascape Forest
 * Replaces blurry oil-paint noise walls with individually rendered Vallisneria ribbons,
 * sculpted Amazon Sword / Java Fern frond rosettes, and Dutch-style paired-leaf Rotala & Hygrophila stem groves!
 */
function btPaintFarBotanicalBackdrop(surf, width, height, uPal, light) {
    const aFar = light ? 0.38 : 0.50;
    const aMid = light ? 0.52 : 0.64;

    // 1A. Ultra-distant subtle concave-U Vallisneria gigantea ribbon grass blades (crisp tapered 1px tips!)
    const ribbonCount = Math.max(46, Math.round(width * 0.088));
    for (let i = 0; i < ribbonCount; i++) {
        const nx = (i + 0.35 + (btRandInt(i, 17, 10) - 5) * 0.06) / ribbonCount;
        const distC = Math.abs(nx - 0.495);
        const sideFactor = Math.pow(Math.min(1, distC / 0.48), 1.15);
        // Tall dramatic concave wings on left & right; low serene clearing behind the central sunken shipwreck!
        const maxH = height * (distC < 0.16 ? (0.09 + btRandInt(i, 31, 8) * 0.010) : (0.14 + sideFactor * 0.44));
        const bladeH = Math.round(maxH * (0.72 + btRandInt(i, 43, 35) / 100));
        const bx = Math.round(nx * width);
        const baseY = getBettaSubstrateY(bx, width, height) + 2;
        const swayAmp = (2.2 + (i % 4) * 1.4) * (nx < 0.5 ? 1 : -1);
        const lean = (nx < 0.5 ? 1 : -1) * (3 + btRandInt(i, 59, 9));
        const phase = i * 1.13;
        const baseW = bladeH > height * 0.30 ? 3 : 2;
        const alpha = aFar * (0.78 + (i % 3) * 0.11);

        for (let s = 0; s <= bladeH; s++) {
            const t = s / Math.max(1, bladeH); // 0 = base, 1 = crisp pointed tip
            const py = baseY - s;
            if (py < 18) break;
            const curve = Math.sin(t * 2.5 + phase) * swayAmp * Math.sin(t * Math.PI) + t * t * lean;
            const px = Math.round(bx + curve);
            const curW = t > 0.82 ? 1 : (t > 0.46 ? Math.max(1, baseW - 1) : baseW);
            for (let dx = 0; dx < curW; dx++) {
                const isLitEdge = dx === 0 && t > 0.18;
                const ci = isLitEdge ? (t > 0.65 ? 3 : 2) : (t < 0.25 ? 0 : 1);
                btBlendCol(surf, px + dx, py, uPal.farPlant[ci], alpha);
            }
        }
    }

    // 1B. Sculpted Distant Broad-Leaf Echinodorus (Amazon Sword) & Java Fern Rosettes behind rock shoulders
    const farRosettes = [
        { nx: 0.055, blades: 6, len: 56, spread: 0.68, seed: 11 },
        { nx: 0.145, blades: 5, len: 46, spread: 0.64, seed: 23 },
        { nx: 0.265, blades: 6, len: 42, spread: 0.72, seed: 37 },
        { nx: 0.345, blades: 5, len: 34, spread: 0.65, seed: 41 },
        { nx: 0.655, blades: 5, len: 34, spread: 0.65, seed: 53 },
        { nx: 0.735, blades: 6, len: 44, spread: 0.70, seed: 61 },
        { nx: 0.855, blades: 5, len: 48, spread: 0.66, seed: 73 },
        { nx: 0.945, blades: 6, len: 58, spread: 0.68, seed: 89 },
    ];
    for (let r = 0; r < farRosettes.length; r++) {
        const ros = farRosettes[r];
        const rx = Math.round(width * ros.nx);
        const ry = getBettaSubstrateY(rx, width, height) + 2;
        for (let b = 0; b < ros.blades; b++) {
            const u = ros.blades === 1 ? 0 : ((b / (ros.blades - 1)) * 2 - 1);
            const ang = -Math.PI * 0.5 + u * ros.spread + (btRandInt(r * 13 + b, 7, 5) - 2) * 0.04;
            const bLen = Math.round(ros.len * (height / 360) * (0.78 + (1 - Math.abs(u)) * 0.30));
            const maxHalfW = Math.max(2, Math.round(bLen * 0.105));
            const bend = u * 7.5;
            for (let s = 3; s <= bLen; s++) {
                const t = s / Math.max(1, bLen);
                const cx = rx + Math.cos(ang) * s + t * t * bend;
                const cy = ry + Math.sin(ang) * s;
                if (cy < 20) break;
                // Crisp lance-leaf taper: slender petiole -> lush broad mid-blade -> sharp point!
                const bladeEnv = Math.sin(Math.pow(t, 0.78) * Math.PI);
                const hw = Math.max(0, Math.round(bladeEnv * maxHalfW));
                const perpX = -Math.sin(ang);
                const perpY = Math.cos(ang);
                for (let w = -hw; w <= hw; w++) {
                    const lx = Math.round(cx + perpX * w);
                    const ly = Math.round(cy + perpY * w);
                    const isMidrib = w === 0 && t > 0.12 && t < 0.86;
                    const isTopRim = w === -hw && t > 0.25;
                    const ci = isMidrib ? 0 : (isTopRim ? 3 : (t > 0.55 ? 2 : 1));
                    btBlendCol(surf, lx, ly, uPal.farPlant[ci], aMid * (0.75 + t * 0.20));
                }
            }
        }
    }

    // 1C. Dutch-Style Distant Paired-Leaf Stem Groves (Smoky Burgundy Rotala & Crisp Jade Hygrophila/Bacopa!)
    const drawFarStemGrove = (nxStart, nxEnd, count, minHFrac, maxHFrac, ramp, alpha, seed) => {
        for (let i = 0; i < count; i++) {
            const frac = count === 1 ? 0.5 : (i / (count - 1));
            const dome = Math.sin(frac * Math.PI); // arched botanical bouquet silhouette (ZERO flat boxes!)
            const nx = nxStart + (nxEnd - nxStart) * frac + (btRandInt(seed + i, 19, 5) - 2) * 0.004;
            const bx = Math.round(nx * width);
            const baseY = getBettaSubstrateY(bx, width, height) + 1;
            const stemH = Math.round(height * (minHFrac + (maxHFrac - minHFrac) * (0.35 + dome * 0.65)) * (0.86 + btRandInt(seed + i, 29, 24) / 100));
            const lean = (nx < 0.5 ? 1 : -1) * (2.5 + btRandInt(seed + i, 37, 6));
            const phase = seed * 0.7 + i * 1.4;

            for (let s = 0; s <= stemH; s++) {
                const t = s / Math.max(1, stemH);
                const sx = Math.round(bx + Math.sin(t * 2.8 + phase) * 2.4 + t * t * lean);
                const sy = baseY - s;
                if (sy < 22) break;
                // Slender 1px stem stalk
                btBlendCol(surf, sx, sy, ramp[0], alpha * 0.95);

                // Crisp paired opposite pixel leaves every 3..4px along stem!
                if (s >= 5 && s % 4 === 0) {
                    const leafSpan = t > 0.82 ? 2 : (t > 0.35 ? 3 : 2);
                    const ciLit = t > 0.68 ? 3 : (t > 0.36 ? 2 : 1);
                    const ciShd = t > 0.68 ? 2 : 1;
                    // Left leaf (angled slightly upward)
                    for (let lx = 1; lx <= leafSpan; lx++) {
                        const ly = sy - (lx >= 2 ? 1 : 0);
                        btBlendCol(surf, sx - lx, ly, ramp[lx === leafSpan ? ciLit : ciShd], alpha);
                        if (lx < leafSpan) btBlendCol(surf, sx - lx, ly + 1, ramp[ciShd], alpha * 0.85);
                    }
                    // Right leaf (angled slightly upward)
                    for (let lx = 1; lx <= leafSpan; lx++) {
                        const ly = sy - (lx >= 2 ? 1 : 0);
                        btBlendCol(surf, sx + lx, ly, ramp[lx === leafSpan ? ciLit : ciShd], alpha);
                        if (lx < leafSpan) btBlendCol(surf, sx + lx, ly + 1, ramp[ciShd], alpha * 0.85);
                    }
                }
            }
            // Delicate sunlit rosette crown tip at top of stem
            const topX = Math.round(bx + Math.sin(2.8 + phase) * 2.4 + lean);
            const topY = Math.max(22, baseY - stemH);
            btBlendCol(surf, topX, topY - 1, ramp[3], alpha);
            btBlendCol(surf, topX - 1, topY, ramp[2], alpha * 0.9);
            btBlendCol(surf, topX + 1, topY, ramp[2], alpha * 0.9);
        }
    };

    // Left & right smoky burgundy-plum Rotala rotundifolia domes
    drawFarStemGrove(0.145, 0.275, 11, 0.22, 0.44, uPal.farRed, aMid * 0.92, 101);
    drawFarStemGrove(0.735, 0.875, 11, 0.22, 0.45, uPal.farRed, aMid * 0.92, 211);
    // Flanking crisp jade-emerald Hygrophila / Bacopa leafy stem walls
    drawFarStemGrove(0.015, 0.140, 10, 0.30, 0.54, uPal.farPlant, aMid, 307);
    drawFarStemGrove(0.285, 0.375, 8, 0.14, 0.30, uPal.farPlant, aMid * 0.88, 401);
    drawFarStemGrove(0.625, 0.725, 8, 0.14, 0.31, uPal.farPlant, aMid * 0.88, 503);
    drawFarStemGrove(0.875, 0.985, 10, 0.30, 0.55, uPal.farPlant, aMid, 607);
    // Delicate low background sprigs tucked low behind the sunken shipwreck berm
    drawFarStemGrove(0.390, 0.605, 12, 0.06, 0.13, uPal.farPlant, aFar * 0.95, 709);
}

/**
 * CENTERPIECE: Museum-Grade Handcrafted Sunken Historic Wooden Shipwreck (Caravel / Galleon Ornament)
 * Authentic weathered maritime wreck with planked oak hull, jagged mid-hull breach exposing dark hollow cavern
 * & curved interior ribs, arched stern gallery windows, oxidized verdigris-bronze portholes, snapped mainmast
 * with crow's nest, angled broken yardarm, frayed moss-stained parchment sail shreds (ZERO skull/pirate flag!),
 * delicate 1px catenary rigging, corroded antique ship's anchor & chain, Java moss, Anubias, and buried sand apron!
 */
function btPaintSunkenShipwreck(surf, cx, baseY, width, height, uPal, light) {
    const sc = Math.max(0.84, Math.min(1.18, height / 360));
    const tilt = -0.155; // Graceful ~9° sunken list: stern settled left-low, bowsprit & prow rising up-right!
    const cosT = Math.cos(tilt);
    const sinT = Math.sin(tilt);
    const W = uPal.shipWood;
    const D = uPal.shipDark;
    const B = uPal.shipBrass;
    const S = uPal.shipSail;
    const M = uPal.moss;

    // Exact forward & inverse ship-local transforms (u = length -46..+62, v = height, negative v is UP!)
    const toW = (u, v) => [
        cx + (u * cosT - v * sinT) * sc,
        baseY + (u * sinT + v * cosT) * sc,
    ];
    const toLocal = (wx, wy) => {
        const dx = (wx - cx) / sc;
        const dy = (wy - baseY) / sc;
        return [
            dx * cosT + dy * sinT,
            -dx * sinT + dy * cosT,
        ];
    };

    // Continuous historic caravel/galleon hull silhouette functions
    const deckV = (u) => {
        if (u < -16) {
            // Raised stepped stern quarterdeck / poop castle
            const k = Math.min(1, (-16 - u) / 28);
            return -22.5 - k * 10.5 - (u < -22 ? 2.5 : 0);
        }
        if (u <= 17) {
            // Sweeping lower midship waist
            const k = u / 17;
            return -19.2 - k * k * 2.8;
        }
        // Proud upward-curving bow forecastle & prow stem
        const k = Math.min(1, (u - 17) / 27);
        return -22.0 - Math.pow(k, 1.32) * 13.5;
    };

    const keelV = (u) => {
        if (u < -42) return -16;
        if (u < -36) return 6 - (-36 - u) * 3.2; // angled sternpost
        if (u <= 20) return 9.5 - Math.abs(u) * 0.06; // deep buried keel belly
        // Graceful curved clipper/caravel cutwater bow stem rising to prow tip!
        const k = Math.min(1, (u - 20) / 24);
        return 8.3 - Math.pow(k, 1.65) * 41.5;
    };

    // Jagged weathered breach in upper midship waist revealing the shadowed interior cavern & curved ribs!
    const breachFloorV = (u) => {
        if (u < -11.5 || u > 11.5) return -999;
        const arch = Math.cos((u / 11.5) * Math.PI * 0.5);
        const jag = Math.round(Math.sin(u * 1.45) * 1.8 + Math.cos(u * 2.7) * 1.1);
        return -19.5 + arch * 12.2 + jag;
    };

    const maxHullBoundX = Math.ceil(68 * sc);
    const maxHullBoundY = Math.ceil(84 * sc);

    // ------------------------------------------------------------------
    // LAYER 0: Subtle contact shadow hugging strictly underneath the buried hull keel (no front-sand smudge!)
    // ------------------------------------------------------------------
    btPaintDisk(surf, cx - 2 * sc, baseY + 1.5 * sc, 41 * sc, 3.0 * sc, btRgbaToU32(3, 12, 18, light ? 0.36 : 0.52));

    // ------------------------------------------------------------------
    // LAYER 1: Broken Masts, Crow's Nest, Broken Yardarm, Tattered Linen Sails (NO SKULL!) & Rigging
    // (Drawn BEFORE the front hull wall so mast bases step authentically down inside the wooden deck!)
    // ------------------------------------------------------------------

    // 1a. Shorter jagged snapped Mizzen Mast Stub on stern quarterdeck
    const [mz0x, mz0y] = toW(-29, -24);
    const [mz1x, mz1y] = toW(-31, -50);
    btPaintShipSpar(surf, mz0x, mz0y, mz1x, mz1y, 1.8 * sc, 0.9 * sc, W, M, 31);

    // 1b. Mainmast rising heroically from mid-deck up to jagged splintered peak
    const [m0x, m0y] = toW(-3, -10);
    const [m1x, m1y] = toW(-4, -71);
    btPaintShipSpar(surf, m0x, m0y, m1x, m1y, 2.7 * sc, 1.35 * sc, W, M, 17);

    // Oxidized iron mast-wrapping rings along mainmast
    [-26, -37, -56].forEach((mv) => {
        const [rx0, ry0] = toW(-5.5, mv);
        const [rx1, ry1] = toW(-1.2, mv);
        btPaintPixelLine(surf, rx0, ry0, rx1, ry1, B[1], 1.0);
        btPaintPixelLine(surf, rx0, ry0 - 1, rx1, ry1 - 1, B[2], 0.85);
    });

    // 1c. Sculpted Wooden Crow's Nest Platform basket near top of mainmast (v = -48..-43)
    for (let dy = -5; dy <= 1; dy++) {
        const halfW = dy < -2 ? 7.2 : (dy < 0 ? 6.0 : 4.2);
        for (let dx = -Math.ceil(halfW); dx <= Math.ceil(halfW); dx++) {
            const [px, py] = toW(-3.5 + dx, -44 + dy);
            const isRim = dy === -5;
            const isSeam = Math.abs(dx) % 3 === 0 && dy > -5 && dy < 0;
            const col = isRim ? W[5] : (isSeam ? W[0] : (dy >= 0 ? W[1] : (dx < 0 ? W[4] : W[3])));
            surf.setPx(px, py, col);
        }
    }

    // 1d. Broken Diagonal Yardarm Spar crossing the mainmast asymmetrically
    const [ya0x, ya0y] = toW(-25, -56);
    const [ya1x, ya1y] = toW(18, -42);
    btPaintShipSpar(surf, ya0x, ya0y, ya1x, ya1y, 1.3 * sc, 1.5 * sc, W, M, 53);

    // 1e. Sweeping Angled Bowsprit Spar jutting cleanly into open water clear of the right Seiryu stone!
    const [bs0x, bs0y] = toW(33, -24);
    const [bs1x, bs1y] = toW(54, -37);
    btPaintShipSpar(surf, bs0x, bs0y, bs1x, bs1y, 2.2 * sc, 0.85 * sc, W, M, 71);

    // 1f. Tattered Weathered Ancient Linen Sail Shreds draped from broken yardarm (ZERO skull/pirate flag!)
    const sailSteps = Math.ceil(38 * sc);
    for (let i = 0; i <= sailSteps; i++) {
        const t = i / sailSteps;
        if (t < 0.06 || t > 0.90) continue;
        // Organic ragged torn vertical strips hanging from yardarm curve
        const uBase = -23 + t * 39;
        const vTop = -55 + t * 13.5;
        const tearGap = Math.sin(t * 16.5) * 0.5 + Math.cos(t * 27.0 + 1.2) * 0.5;
        const hangLen = (11 + Math.sin(t * Math.PI) * 14 + tearGap * 7.5) * (t > 0.54 && t < 0.65 ? 0.35 : 1.0);
        if (hangLen < 2.5) continue;
        for (let s = 1; s <= hangLen; s++) {
            const p = s / Math.max(1, hangLen);
            // Gentle billow rightward with aquarium circulation current
            const uCur = uBase + Math.sin(p * Math.PI * 0.85) * 4.2 + p * 2.6;
            const vCur = vTop + s;
            const [sx, sy] = toW(uCur, vCur);
            // Frayed translucent bottom cloth wisps
            if (p > 0.82 && btBayer(Math.round(sx), Math.round(sy)) > 0.55) continue;
            const fold = Math.sin(t * 22 + p * 2.4);
            const col = p > 0.78 ? S[0] : (fold > 0.30 ? S[2] : (fold > -0.25 ? S[1] : S[0]));
            const alpha = (light ? 0.72 : 0.62) * (1 - p * 0.22);
            btBlendCol(surf, sx, sy, col, alpha);
        }
    }
    // Small delicate tattered linen jib ribbon dangling beneath the bowsprit
    for (let i = 0; i < 11; i++) {
        const t = i / 10;
        const uBase = 40 + t * 11;
        const vTop = -28.5 - t * 7.0;
        const hLen = 4.5 + Math.sin(t * Math.PI) * 6 + (i % 2);
        for (let s = 1; s <= hLen; s++) {
            const p = s / hLen;
            const [sx, sy] = toW(uBase + p * 2.5, vTop + s);
            if (p > 0.78 && (i & 1)) continue;
            btBlendCol(surf, sx, sy, p < 0.45 ? S[2] : S[1], light ? 0.62 : 0.50);
        }
    }

    // 1g. Fine 1px Catenary Hemp Rigging Shrouds & Stays connecting masts to hull rails & bowsprit
    const rigCol = W[1];
    const rigAlpha = light ? 0.66 : 0.54;
    const riggingPairs = [
        [[-4, -46], [-24, -30], 2.5],
        [[-4, -46], [-15, -21], 2.0],
        [[-3, -46], [20, -23], 3.2],
        [[-4, -64], [50, -34], 5.0], // graceful forestay sweeping to bowsprit!
        [[-22, -55], [-29, -46], 2.2],
        [[-30, -47], [-41, -35], 1.8],
        [[36, -26], [51, -35], 1.0],
    ];
    riggingPairs.forEach(([a, b, sag]) => {
        const [x0, y0] = toW(a[0], a[1]);
        const [x1, y1] = toW(b[0], b[1]);
        btPaintPixelLine(surf, x0, y0, x1, y1, rigCol, rigAlpha, sag * sc);
    });

    // ------------------------------------------------------------------
    // LAYER 2: Deep Hollow Interior Cavern & Exposed Curved Oak Ribs inside Midship Breach!
    // ------------------------------------------------------------------
    const xMin = Math.max(0, Math.floor(cx - maxHullBoundX));
    const xMax = Math.min(surf.w - 1, Math.ceil(cx + maxHullBoundX));
    const yMin = Math.max(0, Math.floor(baseY - maxHullBoundY));
    const yMax = Math.min(surf.h - 1, Math.ceil(baseY + 18 * sc));

    for (let wy = yMin; wy <= yMax; wy++) {
        for (let wx = xMin; wx <= xMax; wx++) {
            const [u, v] = toLocal(wx, wy);
            if (u < -44 || u > 44) continue;
            const dV = deckV(u);
            const kV = keelV(u);
            if (v < dV || v > kV) continue;

            // Inside the jagged midship hull breach -> paint shadowed hollow interior + 5 curved oak ribs!
            const bFloor = breachFloorV(u);
            if (v < bFloor) {
                const ribWave = Math.abs(((u + 13.5) % 4.8) - 2.4);
                const isRib = ribWave < 0.72 && v > dV + 1.5;
                if (isRib) {
                    const ribLit = ribWave < 0.30 ? W[3] : W[1];
                    surf.setPx(wx, wy, ribLit);
                } else {
                    const depthShade = (v - dV) / Math.max(1, bFloor - dV);
                    const backPlank = Math.abs((v % 4.0)) < 0.7 ? D[0] : (depthShade > 0.55 ? D[1] : D[0]);
                    surf.setPx(wx, wy, backPlank);
                }
                continue;
            }

            // ------------------------------------------------------------------
            // LAYER 3: Sculpted Planked Oak Outer Hull (3D curvature + horizontal strakes + butt seams + nails!)
            // ------------------------------------------------------------------
            const hullH = Math.max(1, kV - dV);
            const vNorm = (v - dV) / hullH; // 0 = upper gunwale rail, 1 = bottom buried keel
            // Sheer-following curved horizontal planks!
            const sheerOffset = dV * 0.42;
            const plankY = v - sheerOffset;
            const plankIdx = Math.floor(plankY / 3.8);
            const plankFrac = ((plankY % 3.8) + 3.8) % 3.8;
            const isHorizSeam = plankFrac < 0.68;
            const buttPhase = ((plankIdx * 17 + 5) % 19);
            const isButtJoint = Math.abs((((u + buttPhase) % 19) + 19) % 19) < 0.65;
            const isNail = Math.abs((((u + buttPhase + 1.6) % 19) + 19) % 19) < 0.55 && Math.abs(plankFrac - 2.0) < 0.65;

            // Raised horizontal rubbing strake trim rails following the hull curve
            const isTopRail = v < dV + 1.8;
            const isRubStrake = Math.abs(v - (dV + 7.2)) < 0.95 || Math.abs(v - (dV + 14.8)) < 0.85;
            const isBreachEdge = bFloor > -100 && v < bFloor + 1.5;
            const isBowStem = u > 34 && Math.abs(v - kV) < 2.2;
            const isSternEdge = u < -41.5;

            const grain = btFastNoise(u * 0.42, v * 0.85);
            // Smooth 3D convex hull shading (bright sunlit upper sheer -> cool sunken shadow bottom!)
            const baseLit = 0.76 - vNorm * 0.52 + (u > 14 ? 0.10 : (u < -26 ? -0.06 : 0)) + (grain - 0.5) * 0.24;

            let col;
            if (isBreachEdge) {
                col = grain > 0.45 ? W[4] : W[2]; // fresh splintered wood rim around hull breach!
            } else if (isTopRail || isBowStem) {
                col = grain > 0.35 ? W[5] : W[4];
            } else if (isRubStrake) {
                col = vNorm < 0.5 ? W[4] : W[3];
            } else if (isHorizSeam || isButtJoint || isSternEdge) {
                col = W[0];
            } else if (isNail) {
                col = W[1];
            } else {
                const wi = Math.max(1, Math.min(5, Math.floor((baseLit + (btBayer(wx, wy) - 0.5) * 0.14) * 5.2)));
                col = W[wi];
            }
            surf.setPx(wx, wy, col);
        }
    }

    // ------------------------------------------------------------------
    // LAYER 3B: Ornate Stern Quarterdeck Architecture (Arched Gallery Windows, Baluster Rail, Antique Lantern!)
    // ------------------------------------------------------------------
    // 3 arched mullioned stern gallery windows nestled into the raised stern castle
    [-38, -32, -26].forEach((wu) => {
        const wTop = deckV(wu) + 4.5;
        for (let dv = 0; dv <= 6; dv++) {
            for (let du = -2; du <= 2; du++) {
                if (dv === 0 && Math.abs(du) === 2) continue; // graceful rounded arch top!
                const [px, py] = toW(wu + du, wTop + dv);
                const isFrame = dv === 0 || dv === 6 || Math.abs(du) === 2;
                const isMullion = du === 0 || dv === 3;
                let col;
                if (isFrame) col = dv <= 1 ? B[3] : B[2];
                else if (isMullion) col = B[1];
                else col = (du === -1 && dv === 1) ? B[3] : D[0];
                surf.setPx(px, py, col);
            }
        }
    });

    // Carved wooden stern quarterdeck baluster handrail (u: -43..-18)
    for (let u = -43; u <= -18; u++) {
        const dV = deckV(u);
        const [rx, ry] = toW(u, dV - 3.6);
        surf.setPx(rx, ry, W[5]); // sunlit top rail
        const [rx2, ry2] = toW(u, dV - 2.8);
        surf.setPx(rx2, ry2, W[2]);
        if (Math.abs(u) % 3 === 0) {
            for (let pv = 1; pv <= 3; pv++) {
                const [px, py] = toW(u, dV - pv);
                surf.setPx(px, py, W[3]);
            }
        }
    }

    // Antique oxidized bronze stern lantern housing on stern taffrail (classic non-pirate galleon detail!)
    const [lx, ly] = toW(-43, deckV(-43) - 6.5);
    surf.fillRect(lx - 1, ly - 1, 3, 4, B[1]);
    surf.setPx(lx, ly - 2, B[2]);
    surf.setPx(lx, ly, B[3]);
    surf.setPx(lx, ly + 1, light ? B[2] : D[1]);

    // 4 Oxidized Verdigris-Bronze Circular Portholes along intact planked hull
    const portholes = [
        [-22, deckV(-22) + 12.5],
        [-14, deckV(-14) + 11.5],
        [15, deckV(15) + 11.5],
        [24, deckV(24) + 12.0],
    ];
    portholes.forEach(([pu, pv]) => {
        const [pcx, pcy] = toW(pu, pv);
        const rOut = 2.6 * sc;
        const rIn = 1.45 * sc;
        for (let dy = -Math.ceil(rOut); dy <= Math.ceil(rOut); dy++) {
            for (let dx = -Math.ceil(rOut); dx <= Math.ceil(rOut); dx++) {
                const d = Math.hypot(dx, dy);
                if (d > rOut) continue;
                if (d <= rIn) {
                    surf.setPx(pcx + dx, pcy + dy, D[0]);
                } else {
                    const col = (dx <= 0 && dy <= 0) ? B[3] : (dy < 0 ? B[2] : B[0]);
                    surf.setPx(pcx + dx, pcy + dy, col);
                }
            }
        }
    });

    // Carved Bow Figurehead Scrollwork curling gracefully under the bowsprit
    const [fgX, fgY] = toW(42.5, -31.5);
    btPaintDisk(surf, fgX, fgY, 2.2 * sc, 2.2 * sc, W[4]);
    surf.setPx(fgX - 1, fgY - 1, W[5]);
    surf.setPx(fgX + 1, fgY + 1, B[2]);

    // ------------------------------------------------------------------
    // LAYER 5: Living Aquascape Overgrowth (Velvet Java Moss + Sprouting Anubias/Bucephalandra!)
    // ------------------------------------------------------------------
    const mossPatches = [
        [-38, deckV(-38) - 1, 5.5, 2.0],
        [-22, deckV(-22) - 1, 4.5, 1.8],
        [20, deckV(20) - 0.5, 5.0, 1.8],
        [-4, -49, 4.5, 1.6], // lush moss tuft perched on crow's nest rim!
        [-31, -50, 2.4, 1.6], // moss tuft crowning snapped mizzen stub!
        [-11, -13, 3.5, 2.2], // moss clinging to jagged breach timber!
        [8, -12, 3.2, 1.8],
    ];
    mossPatches.forEach(([mu, mv, rx, ry], idx) => {
        const [mx, my] = toW(mu, mv);
        for (let dy = -Math.ceil(ry * sc); dy <= Math.ceil(ry * sc); dy++) {
            for (let dx = -Math.ceil(rx * sc); dx <= Math.ceil(rx * sc); dx++) {
                const n = btFastNoise((dx + idx * 7) * 0.65, (dy + idx * 5) * 0.65);
                const d2 = (dx * dx) / Math.max(1, rx * rx * sc * sc) + (dy * dy) / Math.max(1, ry * ry * sc * sc);
                if (d2 + (n - 0.5) * 0.45 > 1.0) continue;
                const mi = dy < 0 ? (n > 0.45 ? 4 : 3) : (n > 0.5 ? 2 : 1);
                surf.setPx(mx + dx, my + dy, M[mi]);
            }
        }
    });

    // 2 Miniature sculpted epiphytes sprouting naturally right out of the hull breach & buried keel!
    const [epAx, epAy] = toW(-5, -9);
    btPaintEpiphyteRosette(surf, Math.round(epAx), Math.round(epAy), 4, 0.84 * sc, uPal.moss, false, 91);
    const [epBx, epBy] = toW(-31, 4);
    btPaintEpiphyteRosette(surf, Math.round(epBx), Math.round(epBy), 4, 0.88 * sc, uPal.buce, true, 103);

    // ------------------------------------------------------------------
    // LAYER 6: Seamless Feathered White La Plata Sand Drift cradling the buried keel (ZERO pillow edge!)
    // ------------------------------------------------------------------
    const apronLeft = Math.round(cx - 43 * sc);
    const apronRight = Math.round(cx + 34 * sc);
    for (let x = Math.max(0, apronLeft); x <= Math.min(surf.w - 1, apronRight); x++) {
        const t = (x - apronLeft) / Math.max(1, apronRight - apronLeft);
        const env = Math.pow(Math.sin(t * Math.PI), 1.55); // smoothly 0 at both ends (zero vertical side step!)
        const driftH = Math.round((env * 4.8 + (1 - t) * env * 1.8 + btFastNoise(x * 0.16, 6.2) * 1.4 * env) * sc);
        if (driftH < 1) continue;
        const gyFloor = getBettaSubstrateY(x, width, height);
        const topSandY = Math.max(0, gyFloor - driftH);
        const botSandY = Math.min(surf.h - 1, gyFloor + 5);
        // Subtle 1px dark ambient-occlusion crease strictly where sand meets the submerged hull wood
        btBlendCol(surf, x, topSandY - 1, D[0], (light ? 0.36 : 0.50) * env);
        for (let y = topSandY; y <= botSandY; y++) {
            const p = (y - topSandY) / Math.max(1, botSandY - topSandY);
            const grain = (btFastNoise(x * 0.62, y * 0.62) - 0.5) * 0.18;
            // Match exact foreground Plane 4 sand palette so drift melts invisibly into the sandy floor!
            const bright = 0.58 + (1 - p) * 0.28 + grain;
            const si = Math.max(2, Math.min(4, Math.floor((bright + (btBayer(x, y) - 0.5) * 0.16) * 4.5)));
            const fadeBot = p > 0.58 ? (1 - (p - 0.58) / 0.42) : 1.0;
            const alpha = Math.min(1, env * 1.55) * fadeBot;
            btBlendCol(surf, x, y, uPal.sand[si], alpha);
        }
    }

    // ------------------------------------------------------------------
    // LAYER 7: Antique Corroded Iron Ship's Anchor & Chain resting visibly on the bright foreground sand!
    // ------------------------------------------------------------------
    const [hawX, hawY] = toW(33, -18);
    const ancX = Math.round(cx + 32 * sc);
    const ancY = Math.round(getBettaSubstrateY(ancX, width, height) + 2);
    btPaintPixelLine(surf, hawX, hawY, ancX - 2, ancY - 5, B[0], 0.92, 3.8 * sc, true);
    btPaintPixelLine(surf, hawX + 1, hawY, ancX - 1, ancY - 5, B[2], 0.58, 3.8 * sc, true);
    // Soft shadow right under anchor on bright white sand
    btPaintDisk(surf, ancX + 1, ancY + 1, 6 * sc, 1.8 * sc, btRgbaToU32(4, 14, 22, light ? 0.32 : 0.46));
    // Crisp half-buried fluke anchor tilted naturally on the open white sand
    btPaintPixelLine(surf, ancX - 3, ancY - 6, ancX + 2, ancY + 1, B[0], 1.0); // central shank
    btPaintPixelLine(surf, ancX - 2, ancY - 6, ancX + 3, ancY + 1, B[2], 0.85);
    btPaintPixelLine(surf, ancX - 6, ancY - 3, ancX, ancY - 6, B[1], 1.0); // cross stock bar
    btPaintPixelLine(surf, ancX - 2, ancY + 1, ancX + 6, ancY - 2, B[0], 1.0, 2.4); // twin curved flukes
    surf.setPx(ancX - 3, ancY, B[3]); // sunlit left fluke barb
    surf.setPx(ancX + 6, ancY - 3, B[2]); // right fluke barb

    // Small smooth river pebbles nestled organically along the buried ship keel
    const keelPebbles = [[-33, 1, 3, 1.8], [-15, 2, 3.5, 1.8], [6, 2, 3, 1.6], [20, 1.5, 3, 1.6]];
    keelPebbles.forEach(([pu, pv, rx, ry]) => {
        const px = Math.round(cx + pu * sc);
        const py = Math.round(getBettaSubstrateY(px, width, height) + pv);
        btPaintDisk(surf, px, py + 1, rx * sc, ry * sc, uPal.stone[1]);
        btPaintDisk(surf, px - 0.5, py, rx * 0.72 * sc, ry * 0.70 * sc, uPal.stone[3]);
        surf.setPx(px - 1, py - 1, uPal.stone[4]);
    });
}

export function buildBettaStaticScene(targetCtx, width = pw, height = ph) {
    const light = isLightMode;
    const key = `bt_static_v5|${width}x${height}|${light ? 1 : 0}`;
    let baked = btLruGet(btStaticLRU, key);

    if (!baked) {
        const surf = btCreateSurface(width, height);
        const uPal = light ? BT_PAL_U32.day : BT_PAL_U32.night;
        const lm = getBettaLandmarks(width, height);

        // 1. PLANE 1: Crisp Handcrafted Pixel-Art Distant Botanical Forest (Vallisneria, Swords, Rotala, Hygrophila!)
        btPaintFarBotanicalBackdrop(surf, width, height, uPal, light);

        // 2. PLANE 2: Seamless Grounded White La Plata Sand Clearing (naturally nestled beneath framing rocks & shipwreck!)
        // NO steep ramp cutoff and NO dark gaps beside rocks!
        const sandLeft = Math.round(width * 0.25);
        const sandRight = Math.round(width * 0.76);
        for (let x = sandLeft; x <= sandRight; x++) {
            const nx = x / Math.max(1, width);
            const distC = Math.abs(nx - 0.495);
            // Gentle natural aquarium floor slope: slightly deeper at center clearing, softly tapering under flanking rocks!
            const backSlope = Math.round(23 - Math.pow(distC / 0.26, 1.5) * 9 + Math.sin(x * 0.045) * 1.8 + btFastFbm(x * 0.05, 3.1) * 3.2);
            const sandBackY = Math.max(Math.round(height * 0.87), height - Math.max(10, backSlope));

            // Soft low rear aquasoil/pebble berm directly anchoring the back edge of the sand clearing into the distant flora
            const bermH = 5 + Math.round(btFastNoise(x * 0.12, 8.4) * 3);
            for (let by = sandBackY - bermH; by < sandBackY; by++) {
                const bp = (by - (sandBackY - bermH)) / Math.max(1, bermH);
                const col = bp < 0.35 ? uPal.moss[1] : (bp < 0.68 ? uPal.soil[2] : uPal.soil[1]);
                const ba = (light ? 0.52 : 0.66) * (0.45 + bp * 0.55);
                btBlendCol(surf, x, by, col, ba);
            }

            // Grounded gently rolling white La Plata sand bed with organic water-current sand ripples
            for (let y = sandBackY; y < height; y++) {
                const p = (y - sandBackY) / Math.max(1, height - sandBackY); // 0 = rear berm, 1 = front glass
                const ripple = Math.sin(y * 0.72 + Math.cos(x * 0.032) * 2.0 + btFastNoise(x * 0.14, y * 0.18) * 1.4) * 0.14;
                const grain = (btFastNoise(x * 0.56, y * 0.56) - 0.5) * 0.15;
                const bright = 0.24 + Math.pow(p, 0.72) * 0.68 + ripple + grain;
                const si = Math.max(0, Math.min(4, Math.floor((bright + (btBayer(x, y) - 0.5) * 0.14) * 4.6)));
                const col = uPal.sand[si];
                if (p < 0.14) {
                    const fade = p / 0.14;
                    btBlendCol(surf, x, y, col, 0.45 + fade * 0.55);
                } else {
                    surf.setPx(x, y, col);
                }
            }
        }

        // 3. PLANE 2B: Sculpted Asymmetric Faceted Iwagumi Seiryu Mountain Massifs framing the Shipwreck Stage!
        // Grounded solidly ON TOP of the sand clearing so ZERO hollow dark triangles exist at rock bases!
        const stones = [
            // Left stage-framing Seiryu mountain massif (widened clearing for grand sunken shipwreck!)
            { bx: Math.round(width * 0.308), topY: Math.round(height * 0.67), baseW: Math.round(width * 0.128), lean: 0.22, asymL: 1.15, asymR: 0.85, shoulder: 0.38, seed: 11 },
            // Right stage-framing Seiryu mountain massif (clean air gap for bowsprit & backdrops Axolotl cove!)
            { bx: Math.round(width * 0.640), topY: Math.round(height * 0.65), baseW: Math.round(width * 0.104), lean: -0.22, asymL: 0.86, asymR: 1.12, shoulder: 0.42, seed: 23 },
            // Left low grounding shoulder boulder supporting the Red Moor driftwood arch
            { bx: Math.round(width * 0.205), topY: Math.round(height * 0.73), baseW: Math.round(width * 0.120), lean: 0.18, asymL: 1.12, asymR: 0.92, shoulder: 0.45, seed: 37 },
            // Right grand Iwagumi Oyaishi massif + lower Fukuishi companion stone!
            { bx: Math.round(width * 0.870), topY: Math.round(height * 0.59), baseW: Math.round(width * 0.160), lean: -0.20, asymL: 1.05, asymR: 1.15, shoulder: 0.34, seed: 53 },
            { bx: Math.round(width * 0.782), topY: Math.round(height * 0.74), baseW: Math.round(width * 0.100), lean: -0.26, asymL: 0.90, asymR: 1.10, shoulder: 0.44, seed: 67 },
        ];
        stones.forEach((st) => {
            btPaintIwagumiRock(surf, st, uPal.stone, uPal.moss);
        });

        // 4. PLANE 3: Mathematically-Connected Red Moor / Spider Driftwood Centerpiece Arch (ZERO floating twigs!)
        const pL = btGetLeftArchParams(width, height);
        // Primary sweeping gnarled Red Moor arch
        btPaintBezierWood(surf, pL.x0, pL.y0, pL.cx, pL.cy, pL.x1, pL.y1, 10.2, 2.4, uPal.wood, uPal.moss, 101);

        // Exact child branch #1: upper sweeping Spiderwood bough springing solidly from t=0.25 of main arch!
        const [u1x, u1y] = btEvalBezier(pL.x0, pL.y0, pL.cx, pL.cy, pL.x1, pL.y1, 0.25);
        const u1cx = pL.x1 * 0.52;
        const u1cy = height * 0.42;
        const u1x1 = pL.x1 * 0.88;
        const u1y1 = height * 0.49;
        btPaintBezierWood(surf, u1x, u1y + 1, u1cx, u1cy, u1x1, u1y1, 5.0, 1.1, uPal.wood, uPal.moss, 107);

        // Exact child twig #2: graceful ascending Spiderwood fork springing solidly from t=0.38 of upper bough!
        const [t2x, t2y] = btEvalBezier(u1x, u1y + 1, u1cx, u1cy, u1x1, u1y1, 0.38);
        btPaintBezierWood(surf, t2x, t2y, t2x + width * 0.045, t2y - height * 0.09, t2x + width * 0.105, t2y - height * 0.15, 2.5, 0.7, uPal.wood, null, 113);

        // Exact downward root buttresses gripping down into the left aquasoil & stones!
        const [r1x, r1y] = btEvalBezier(pL.x0, pL.y0, pL.cx, pL.cy, pL.x1, pL.y1, 0.18);
        btPaintBezierWood(surf, r1x, r1y + 2, r1x + 12, height * 0.80, r1x + 26, getBettaSubstrateY(r1x + 26, width, height) + 5, 5.2, 2.0, uPal.wood, uPal.moss, 127);

        const [r2x, r2y] = btEvalBezier(pL.x0, pL.y0, pL.cx, pL.cy, pL.x1, pL.y1, 0.56);
        btPaintBezierWood(surf, r2x, r2y + 2, r2x + 12, height * 0.78, r2x + 22, getBettaSubstrateY(r2x + 22, width, height) + 5, 3.6, 1.5, uPal.wood, uPal.moss, 131);

        const [r3x, r3y] = btEvalBezier(pL.x0, pL.y0, pL.cx, pL.cy, pL.x1, pL.y1, 0.78);
        btPaintBezierWood(surf, r3x, r3y + 1, r3x + 14, height * 0.82, r3x + 26, getBettaSubstrateY(r3x + 26, width, height) + 4, 2.4, 0.9, uPal.wood, null, 137);

        // Balancing Right Spiderwood Arch & 100%-Connected Child Branches (clear of Axolotl cove!)
        const rX0 = width + 6;
        const rY0 = height * 0.74;
        const rCx = width * 0.855;
        const rCy = height * 0.58;
        const rX1 = Math.round(width * 0.745);
        const rY1 = getBettaSubstrateY(rX1, width, height) + 4;
        btPaintBezierWood(surf, rX0, rY0, rCx, rCy, rX1, rY1, 7.2, 1.8, uPal.wood, uPal.moss, 211);

        // Exact child branch springing solidly from t=0.42 of right arch (reaches gracefully up-left!)
        const [rb1x, rb1y] = btEvalBezier(rX0, rY0, rCx, rCy, rX1, rY1, 0.42);
        btPaintBezierWood(surf, rb1x, rb1y + 1, rb1x - width * 0.045, rb1y - height * 0.075, rb1x - width * 0.105, rb1y - height * 0.135, 3.4, 0.85, uPal.wood, uPal.moss, 223);

        // Exact downward anchor root springing solidly from t=0.58 of right arch!
        const [rb2x, rb2y] = btEvalBezier(rX0, rY0, rCx, rCy, rX1, rY1, 0.58);
        btPaintBezierWood(surf, rb2x, rb2y + 2, rb2x - 8, height * 0.80, rb2x - 18, getBettaSubstrateY(rb2x - 18, width, height) + 4, 3.2, 1.2, uPal.wood, uPal.moss, 229);

        // 4B. Sculpted Epiphytic Anubias nana & Iridescent Bucephalandra rosettes rooted squarely on exact wood points!
        const [ep1x, ep1y] = btEvalBezier(pL.x0, pL.y0, pL.cx, pL.cy, pL.x1, pL.y1, 0.24);
        const [ep2x, ep2y] = btEvalBezier(pL.x0, pL.y0, pL.cx, pL.cy, pL.x1, pL.y1, 0.60);
        const [ep3x, ep3y] = btEvalBezier(pL.x0, pL.y0, pL.cx, pL.cy, pL.x1, pL.y1, 0.84);
        const [ep4x, ep4y] = btEvalBezier(rX0, rY0, rCx, rCy, rX1, rY1, 0.44);
        const epiphytes = [
            { x: Math.round(ep1x), y: Math.round(ep1y) - 2, n: 5, sc: 1.18, buce: false, s: 31 },
            { x: Math.round(ep2x), y: Math.round(ep2y) - 2, n: 5, sc: 1.06, buce: true, s: 43 },
            { x: Math.round(ep3x), y: Math.round(ep3y) - 1, n: 4, sc: 0.94, buce: false, s: 59 },
            { x: Math.round(ep4x), y: Math.round(ep4y) - 2, n: 5, sc: 1.06, buce: true, s: 71 },
            { x: Math.round(width * 0.230), y: Math.round(height * 0.77), n: 4, sc: 0.96, buce: false, s: 83 },
        ];
        epiphytes.forEach((ep) => {
            btPaintEpiphyteRosette(surf, ep.x, ep.y, ep.n, ep.sc, ep.buce ? uPal.buce : uPal.moss, ep.buce, ep.s);
        });

        // 5. PLANE 4: Organic Layered Aquasoil Terraces & Seamless Curved Sand Transitions (ZERO vertical wall cuts!)
        const axoCenter = lm.axoX / Math.max(1, width);
        for (let x = 0; x < width; x++) {
            const nx = x / Math.max(1, width);
            const gy = getBettaSubstrateY(x, width, height);
            const distCanyon = Math.abs(nx - 0.495);
            const distAxo = Math.abs(nx - axoCenter);
            const sandWeightCanyon = Math.max(0, 1 - Math.max(0, distCanyon - 0.122) / 0.026);
            const sandWeightAxo = Math.max(0, 1 - Math.max(0, distAxo - 0.056) / 0.026);
            const sandWeight = Math.max(sandWeightCanyon, sandWeightAxo);

            for (let y = gy; y < height; y++) {
                const dy = y - gy;
                const grain = btFastNoise(x * 0.78, y * 0.78);
                // Smooth diagonal organic soil-over-sand taper instead of hard vertical rectangle!
                const depthSandProb = sandWeight - (dy / Math.max(8, height - gy)) * (1 - sandWeight) * 0.65;
                if (depthSandProb > 0.48 + (btBayer(x, y) - 0.5) * 0.26) {
                    const col = dy < 2
                        ? (grain > 0.42 ? uPal.sand[4] : uPal.sand[3])
                        : (dy < 6 ? (grain > 0.48 ? uPal.sand[3] : uPal.sand[2]) : uPal.sand[1]);
                    surf.setPx(x, y, col);
                } else {
                    let col;
                    if (dy < 2) {
                        col = grain > 0.55 ? uPal.moss[3] : (grain > 0.26 ? uPal.moss[2] : uPal.moss[1]);
                    } else if (dy < 4) {
                        col = grain > 0.52 ? uPal.soil[3] : uPal.soil[2];
                    } else {
                        col = grain > 0.62 ? uPal.soil[2] : (grain > 0.24 ? uPal.soil[1] : uPal.soil[0]);
                    }
                    surf.setPx(x, y, col);
                }
            }
        }

        // 5B. CENTERPIECE: Museum-Grade Sunken Historic Wooden Shipwreck nestled solidly in the white La Plata sand clearing!
        btPaintSunkenShipwreck(surf, Math.round(width * 0.484), height - 15, width, height, uPal, light);

        // Grounded Seiryu retaining stones naturally lining the widened sand clearing & Axolotl cove transitions
        const borderRocks = [
            { x: Math.round(width * 0.356), rx: 8, ry: 4 },
            { x: Math.round(width * 0.614), rx: 7, ry: 4 },
            { x: Math.round(width * 0.386), rx: 4, ry: 2 },
            { x: Math.round(width * 0.588), rx: 4, ry: 2 },
            { x: lm.axoX - 28, rx: 6, ry: 3 },
            { x: lm.axoX + 26, rx: 7, ry: 3 },
        ];
        borderRocks.forEach((rk, idx) => {
            const ry = getBettaSubstrateY(rk.x, width, height);
            btPaintDisk(surf, rk.x, ry + 1, rk.rx + 1, 2, btRgbaToU32(2, 10, 16, 0.45));
            for (let dy = -rk.ry; dy <= 2; dy++) {
                const span = Math.round(rk.rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / ((rk.ry + 1.6) * (rk.ry + 1.6)))));
                for (let dx = -span; dx <= span; dx++) {
                    const lit = (-dx * 0.45 - dy * 0.78) / Math.max(1, rk.rx);
                    const si = Math.max(0, Math.min(5, Math.floor((lit + 0.68) * 3.8)));
                    surf.setPx(rk.x + dx, ry + dy, uPal.stone[si]);
                }
            }
            if (idx < 2 || idx === 5) surf.fillRect(rk.x - 2, ry - rk.ry, 4, 1, uPal.moss[3]);
        });

        // Velvet Marimo Moss Balls nestled naturally along the front aquascape transition
        const marimos = [
            { x: Math.round(width * 0.326), r: 6 },
            { x: Math.round(width * 0.352), r: 4 },
            { x: lm.marimoRightX, r: 6 },
            { x: Math.round(width * 0.632), r: 4 },
        ];
        marimos.forEach((mb, idx) => {
            const my = getBettaSubstrateY(mb.x, width, height) - mb.r + 2;
            btPaintMarimoBall(surf, mb.x, my, mb.r, uPal.moss, 19 + idx * 11);
        });

        // Subtle high-tech ADA Blown-Glass Lily Pipe & CO2 Diffuser
        btPaintAquascapeGlassware(surf, width, height, lm, uPal, light);

        baked = surf.toCanvas();
        btLruSet(btStaticLRU, key, baked, 8);
    }

    if (targetCtx && typeof targetCtx.drawImage === 'function') {
        targetCtx.drawImage(baked, 0, 0);
    }
    return baked;
}

// ============================================================================
// BÖLÜM BAŞI: DİNAMİK AKVARYUM ATMOSFERİ (IŞIK HÜZMELERİ, KÖPÜK YUVA, CO2 & TETRA SÜRÜSÜ)
// ============================================================================

export function drawBettaDynamicAtmosphere(time) {
    const lm = getBettaLandmarks(pw, ph);
    const light = isLightMode;
    const pal = getBettaPalette(light);

    // 1. Calm Static Crystal-Clear Waterline Hairline (NO distracting constantly moving top-screen wave effect!)
    pRect(0, 0, pw, 1, light ? 'rgba(222, 250, 252, 0.36)' : 'rgba(94, 198, 224, 0.16)');
    pRect(0, 1, pw, 1, light ? 'rgba(156, 232, 240, 0.18)' : 'rgba(56, 148, 184, 0.08)');

    // 2. Soft Volumetric Diagonal Aquascape LED Light Shafts streaming gently down toward the sunken shipwreck
    const shaftBases = [0.22, 0.42, 0.56, 0.74];
    const shaftCol = light ? 'rgba(224, 252, 248, 0.036)' : 'rgba(96, 212, 232, 0.018)';
    for (let r = 0; r < shaftBases.length; r++) {
        const bx = Math.round(pw * shaftBases[r] + Math.sin(time * 0.00055 + r * 1.9) * 10);
        const maxY = Math.round(ph * 0.86);
        const wBeam = 14 + (r === 1 || r === 2 ? 8 : 0);
        for (let y = 4; y < maxY; y += 3) {
            const cx = Math.round(bx + y * 0.15);
            pRect(cx - Math.floor(wBeam * 0.5), y, wBeam, 3, shaftCol);
        }
    }

    // 2B. Tranquil Micro-Bubble Trickle drifting lazily up out of the Sunken Shipwreck's shadowed hull breach!
    const wreckBubX = Math.round(pw * 0.484);
    const wreckBubStartY = ph - 32;
    for (let b = 0; b < 3; b++) {
        const prog = ((time * (0.00011 + b * 0.000018) + b * 0.33) % 1);
        const bx = Math.round(wreckBubX + (b - 1) * 4 + Math.sin(time * 0.0024 + b * 2.1) * (1.8 + prog * 3.5));
        const by = Math.round(wreckBubStartY - prog * Math.max(40, wreckBubStartY - 12));
        const sz = b === 1 ? 2 : 1;
        pRect(bx, by, sz, sz, `rgba(${pal.causticRgb}, ${light ? '0.32' : '0.20'})`);
        if (sz === 2) pRect(bx, by, 1, 1, light ? 'rgba(255, 255, 255, 0.75)' : 'rgba(186, 238, 252, 0.48)');
    }

    // 3. Delicate Glistening Betta Bubble Nest tucked calmly under the upper-left floating leaves!
    const nx = lm.bubbleNestX;
    const ny = lm.bubbleNestY;
    const nestBob = Math.round(Math.sin(time * 0.0018) * 0.6);
    const bubbleOffsets = [
        [-11, 0, 2], [-8, 1, 3], [-5, 0, 2], [-2, 1, 3], [1, 0, 2], [4, 1, 3], [7, 0, 2], [10, 0, 2],
        [-7, 3, 2], [-3, 3, 2], [1, 3, 2], [5, 3, 2],
    ];
    for (let i = 0; i < bubbleOffsets.length; i++) {
        const [ox, oy, sz] = bubbleOffsets[i];
        const bx = nx + ox;
        const by = ny + oy + nestBob;
        pRect(bx, by, sz, sz, light ? 'rgba(220, 248, 252, 0.44)' : 'rgba(128, 214, 235, 0.24)');
        pRect(bx, by, 1, 1, light ? 'rgba(255, 255, 255, 0.88)' : 'rgba(204, 244, 255, 0.55)');
    }

    // 4. Subtle Lily-Pipe Outflow Micro-Current Shimmer Trails
    for (let c = 0; c < 6; c++) {
        const prog = ((time * 0.00045 + c * 0.17) % 1);
        const cx = Math.round(lm.lilyPipeX + 9 + prog * (pw * 0.20));
        const cy = Math.round(lm.lilyPipeY - 2 + Math.sin(prog * Math.PI * 2 + c) * 3.0 + prog * 7);
        const ca = ((1 - prog) * (light ? 0.42 : 0.22)).toFixed(2);
        pRect(cx, cy, 2, 1, `rgba(228, 252, 255, ${ca})`);
    }

    // 5. Tranquil Background School of 5 Miniature Iridescent Cardinal Neon Tetras (3D Depth Scale Cue!)
    const schoolSpan = pw + 70;
    const rawSchool = ((time * 0.0075) % (schoolSpan * 2));
    const schoolDir = rawSchool < schoolSpan ? 1 : -1;
    const schoolLeadX = schoolDir > 0 ? (rawSchool - 35) : (schoolSpan * 2 - rawSchool - 35);
    const schoolBaseY = Math.round(ph * 0.30 + Math.sin(time * 0.0009) * 14);
    const tetraOffsets = [
        [0, 0, 0],
        [-11, -5, 0.9],
        [-13, 6, 1.8],
        [-22, -2, 2.7],
        [-25, 4, 3.6],
    ];
    const tNeon = light ? 'rgba(56, 224, 245, 0.72)' : 'rgba(34, 211, 238, 0.62)';
    const tRuby = light ? 'rgba(235, 68, 92, 0.68)' : 'rgba(225, 45, 78, 0.54)';
    const tTail = light ? 'rgba(196, 238, 245, 0.40)' : 'rgba(128, 198, 218, 0.30)';
    for (let i = 0; i < tetraOffsets.length; i++) {
        const [ox, oy, phOff] = tetraOffsets[i];
        const tx = Math.round(schoolLeadX + ox * schoolDir + Math.sin(time * 0.003 + phOff) * 1.4);
        const ty = Math.round(schoolBaseY + oy + Math.cos(time * 0.0024 + phOff) * 2.2);
        if (tx < -8 || tx > pw + 8) continue;
        const tailX = schoolDir > 0 ? tx - 2 : tx + 4;
        const headX = schoolDir > 0 ? tx + 3 : tx;
        pRect(tailX, ty, 1, 2, tTail);
        pRect(tx, ty, 4, 1, tNeon);
        pRect(tx + (schoolDir > 0 ? 0 : 1), ty + 1, 3, 1, tRuby);
        pRect(headX, ty, 1, 1, light ? '#102a38' : '#081824');
    }

    // 6. Ultra-Fine CO2 Ceramic Diffuser Pearling Mist
    for (let m = 0; m < 16; m++) {
        const maxRise = Math.max(30, lm.diffuserY - 8);
        const prog = ((time * (0.00018 + (m % 3) * 0.00003) + m * 0.063) % 1);
        const mx = Math.round(lm.diffuserX - Math.pow(prog, 1.35) * 24 + Math.sin(time * 0.0032 + m * 1.7) * (1.4 + prog * 3.2));
        const my = Math.round(lm.diffuserY - 1 - prog * maxRise);
        const ma = ((0.22 + (1 - prog) * 0.48) * (light ? 1.0 : 0.72)).toFixed(2);
        pRect(mx, my, 1, 1, `rgba(224, 248, 255, ${ma})`);
    }

    // 7. Occasional Natural Oxygen Pearling Micro-Bubbles rising off the planted terraces
    const pearlCols = [0.14, 0.27, 0.36, 0.62, 0.78, 0.89];
    for (let i = 0; i < pearlCols.length; i++) {
        const pxBase = Math.round(pw * pearlCols[i]);
        const startY = getBettaSubstrateY(pxBase, pw, ph) - 10;
        const cycle = ((time * (0.00009 + (i % 2) * 0.00002) + i * 0.19) % 1);
        const bx = Math.round(pxBase + Math.sin(time * 0.002 + i * 2.3) * 3.5);
        const by = Math.round(startY - cycle * Math.max(30, startY - 10));
        pRect(bx, by, 2, 2, `rgba(${pal.causticRgb}, ${light ? '0.26' : '0.16'})`);
        pRect(bx, by, 1, 1, light ? 'rgba(255, 255, 255, 0.68)' : 'rgba(186, 238, 252, 0.45)');
    }
}

// ============================================================================
// BÖLÜM BAŞI: EL YAPIMI PİKSEL SANATI AKVARYUM CANLILARI (AKSOLOTL, SALYANGOZ, KARİDES)
// ============================================================================

const btWildlifeLRU = new Map();

function getBakedBettaAxolotl(pose, gillPulse, light, blink, flipX = false) {
    const key = `bt_axo_v1|${pose}|${gillPulse}|${light ? 1 : 0}|${blink ? 1 : 0}|${flipX ? 1 : 0}`;
    const cached = btLruGet(btWildlifeLRU, key);
    if (cached) return cached;

    const W = 48;
    const H = 26;
    const surf = btCreateSurface(W, H);

    const skinDeep = btHexToU32(light ? '#c97d9d' : '#854b6e');
    const skinMid = btHexToU32(light ? '#f2b8cf' : '#ba7ca0');
    const skinLit = btHexToU32(light ? '#fce0eb' : '#dfb0cc');
    const skinHi = btHexToU32(light ? '#fff5f9' : '#f2d9e8');
    const gillDeep = btHexToU32(light ? '#9f1239' : '#7a1033');
    const gillMid = btHexToU32(light ? '#e11d48' : '#be185d');
    const gillHi = btHexToU32(light ? '#fb7185' : '#f472b6');
    const finCol = btRgbaToU32(light ? 252 : 210, light ? 212 : 162, light ? 228 : 196, light ? 0.62 : 0.48);
    const finRim = btRgbaToU32(light ? 255 : 155, light ? 245 : 230, light ? 250 : 245, light ? 0.78 : 0.56);
    const eyeCol = btHexToU32('#0b101d');
    const eyeSpec = btHexToU32('#ffffff');
    const smileCol = btHexToU32(light ? '#9c4c6d' : '#632946');
    const rimCol = !light ? btHexToU32('#67e8f9') : 0;

    const isSwim = pose === 'swim';
    const wag = isSwim ? (gillPulse === 1 ? 2 : -2) : (gillPulse === 1 ? 1 : 0);
    const cy = 17;

    for (let x = 3; x <= 29; x++) {
        const t = (x - 3) / 26;
        const tailWave = Math.sin(t * Math.PI * 1.6) * wag * (1 - t);
        const spineY = cy - 1 + tailWave;
        const crestH = Math.round((t < 0.25 ? t * 14 : (3.6 - (t - 0.25) * 2.2)));
        const ventralH = t < 0.55 ? Math.round(Math.sin((t / 0.55) * Math.PI) * 2.6) : 0;
        for (let dy = -crestH; dy <= ventralH; dy++) {
            const py = Math.round(spineY + dy);
            if (py >= 0 && py < H) {
                const isEdge = dy === -crestH || dy === ventralH;
                const col = isEdge ? finRim : finCol;
                const sa = ((col >>> 24) & 255) / 255;
                surf.blendPx(x, py, col & 255, (col >>> 8) & 255, (col >>> 16) & 255, sa);
            }
        }
    }

    for (let x = 5; x <= 32; x++) {
        const t = (x - 5) / 27;
        const tailWave = Math.sin(t * Math.PI * 1.5) * wag * (1 - t);
        const sy = cy + tailWave;
        const halfH = t < 0.45 ? (0.8 + (t / 0.45) * 3.1) : (3.9 - (t - 0.45) * 0.5);
        for (let dy = -Math.ceil(halfH); dy <= Math.ceil(halfH); dy++) {
            const u = dy / Math.max(0.8, halfH);
            if (Math.abs(u) > 1.0) continue;
            const col = u < -0.52 ? skinHi : (u < 0.05 ? skinLit : (u < 0.58 ? skinMid : skinDeep));
            surf.setPx(x, sy + dy, col);
        }
    }

    if (isSwim) {
        btPaintCapsule(surf, 19, cy + 2, 14, cy + 4, 1.3, 0.9, skinDeep);
        btPaintCapsule(surf, 29, cy + 2, 24, cy + 4, 1.3, 0.9, skinMid);
    } else {
        btPaintCapsule(surf, 19, cy + 2, 17, cy + 6, 1.4, 1.0, skinDeep);
        surf.fillRect(15, cy + 6, 4, 1, skinMid);
        btPaintCapsule(surf, 29, cy + 2, 31, cy + 6, 1.5, 1.1, skinMid);
        surf.fillRect(30, cy + 6, 4, 1, skinLit);
    }

    btPaintDisk(surf, 36, cy - 0.5, 5.8, 4.4, skinMid);
    btPaintDisk(surf, 36.2, cy - 1.5, 5.0, 3.2, skinLit);
    btPaintDisk(surf, 36.5, cy - 2.6, 3.6, 1.5, skinHi);
    surf.fillRect(37, cy + 1, 4, 1, smileCol);
    surf.setPx(36, cy, smileCol);
    if (blink) {
        surf.fillRect(38, cy - 2, 2, 1, smileCol);
    } else {
        surf.fillRect(38, cy - 3, 2, 2, eyeCol);
        surf.setPx(39, cy - 3, eyeSpec);
    }

    const flare = gillPulse === 1 ? 1.15 : 0.95;
    const branches = [
        { ang: -2.42, len: 7.5 * flare },
        { ang: -2.85, len: 8.2 * flare },
        { ang: -3.32, len: 7.0 * flare },
    ];
    const gx = 32;
    const gy = cy - 1.5;
    branches.forEach((br) => {
        const ex = gx + Math.cos(br.ang) * br.len;
        const ey = gy + Math.sin(br.ang) * br.len;
        const steps = Math.ceil(br.len * 1.6);
        for (let s = 0; s <= steps; s++) {
            const t = s / steps;
            const px = Math.round(gx + (ex - gx) * t);
            const py = Math.round(gy + (ey - gy) * t);
            surf.setPx(px, py, t < 0.35 ? gillDeep : gillMid);
            if (s > 2 && s % 2 === 0) {
                surf.setPx(px, py - 1, gillHi);
                surf.setPx(px - 1, py + 1, gillMid);
            }
        }
        surf.setPx(Math.round(ex), Math.round(ey), gillHi);
    });

    if (rimCol) {
        for (let y = 1; y < H - 6; y++) {
            const row = y * W;
            for (let x = 6; x < W - 4; x++) {
                const cur = surf.data[row + x];
                if (((cur >>> 24) & 255) > 220 && ((surf.data[(y - 1) * W + x] >>> 24) & 255) < 40) {
                    if (cur !== gillHi && cur !== gillMid && cur !== gillDeep && cur !== eyeCol) {
                        surf.data[row + x] = rimCol;
                    }
                }
            }
        }
    }

    const outSurf = flipX ? btFlipSurfaceH(surf) : surf;
    const img = outSurf.toCanvas();
    btLruSet(btWildlifeLRU, key, img, 32);
    return img;
}

function getBakedBettaSnail(tucked, tentaclePhase, light) {
    const key = `bt_snl_v1|${tucked ? 1 : 0}|${tentaclePhase}|${light ? 1 : 0}`;
    const cached = btLruGet(btWildlifeLRU, key);
    if (cached) return cached;

    const W = 24;
    const H = 20;
    const surf = btCreateSurface(W, H);

    const shDeep = btHexToU32(light ? '#5c2b0a' : '#3d1d0c');
    const shDark = btHexToU32(light ? '#9c4e12' : '#693414');
    const shMid = btHexToU32(light ? '#d98a1e' : '#9c631c');
    const shLit = btHexToU32(light ? '#f5c242' : '#c99738');
    const shHi = btHexToU32(light ? '#fef3b8' : '#e8d084');
    const footDark = btHexToU32(light ? '#b89f78' : '#6e6357');
    const footLit = btHexToU32(light ? '#ebd8b5' : '#a89b88');
    const eyeCol = btHexToU32('#090d16');

    const footY = 17;
    if (!tucked) {
        surf.fillRect(4, footY - 1, 15, 2, footDark);
        surf.fillRect(6, footY - 2, 13, 2, footLit);
        btPaintDisk(surf, 18, footY - 2.5, 2.6, 2.0, footLit);
        const lift = tentaclePhase === 1 ? -1 : 0;
        surf.setPx(19, footY - 5, footLit);
        surf.setPx(20, footY - 6 + lift, footLit);
        surf.setPx(21, footY - 7 + lift, shHi);
        surf.setPx(20, footY - 4, footDark);
        surf.setPx(22, footY - 4 + lift, footLit);
        surf.setPx(19, footY - 3, eyeCol);
    } else {
        surf.fillRect(6, footY - 1, 10, 2, shDeep);
    }

    const sx = 11;
    const sy = 10;
    const r = 6.2;
    for (let dy = -6; dy <= 6; dy++) {
        for (let dx = -6; dx <= 6; dx++) {
            const dist = Math.hypot(dx, dy);
            if (dist > r) continue;
            const ang = Math.atan2(dy, dx);
            const spiral = Math.sin(dist * 1.9 - ang * 1.0);
            const lit = (-dx * 0.48 - dy * 0.72) / r;
            let col;
            if (dist > r - 0.9) col = shDeep;
            else if (spiral < -0.78 && dist < 5.0) col = shDeep;
            else if (lit > 0.42) col = shHi;
            else if (lit > 0.10) col = shLit;
            else if (lit > -0.28) col = shMid;
            else col = shDark;
            surf.setPx(sx + dx, sy + dy, col);
        }
    }
    surf.setPx(sx - 2, sy - 3, shHi);

    const img = surf.toCanvas();
    btLruSet(btWildlifeLRU, key, img, 12);
    return img;
}

function getBakedBettaShrimp(pose, light, flipX = false) {
    const key = `bt_shr_v1|${pose}|${light ? 1 : 0}|${flipX ? 1 : 0}`;
    const cached = btLruGet(btWildlifeLRU, key);
    if (cached) return cached;

    const W = 18;
    const H = 12;
    const surf = btCreateSurface(W, H);

    const shDeep = btHexToU32(light ? '#7f1d1d' : '#591119');
    const shMid = btHexToU32(light ? '#dc2626' : '#a81c2e');
    const shHi = btHexToU32(light ? '#fb7185' : '#e04f66');
    const eyeCol = btHexToU32('#090d16');

    const isDart = pose === 'dart';
    const cy = isDart ? 6 : 8;
    for (let a = 0; a < 5; a++) {
        surf.blendPx(13 + a, cy - 2 - Math.floor(a * 0.5), 254, 215, 222, light ? 0.75 : 0.50);
        surf.blendPx(13 + a, cy - 1 - Math.floor(a * 0.2), 254, 205, 211, light ? 0.55 : 0.35);
    }
    surf.fillRect(2, cy - 1, 3, 2, shDeep);
    surf.fillRect(4, cy - 2, 4, 3, shMid);
    surf.fillRect(7, cy - 3, 5, 3, shMid);
    surf.fillRect(6, cy - 3, 5, 1, shHi);
    surf.fillRect(11, cy - 2, 3, 2, shMid);
    surf.setPx(13, cy - 2, eyeCol);
    if (!isDart) {
        surf.setPx(8, cy + 1, shDeep);
        surf.setPx(10, cy + 1, shDeep);
        surf.setPx(12, cy + 1, shMid);
    } else {
        surf.blendPx(1, cy, 224, 248, 255, 0.75);
    }

    const outSurf = flipX ? btFlipSurfaceH(surf) : surf;
    const img = outSurf.toCanvas();
    btLruSet(btWildlifeLRU, key, img, 12);
    return img;
}

// ============================================================================
// BÖLÜM BAŞI: AKVARYUM CANLILARININ CANLI ANİMASYONU & TIKLAMA ETKİLEŞİMİ
// ============================================================================

const btWildlifeState = {
    lastAxoBubble: 0,
    lastShrimpDart: 0,
};

export function resetBettaWildlife() {
    btWildlifeState.lastAxoBubble = 0;
    btWildlifeState.lastShrimpDart = 0;
}

export function drawBettaWildlifeActors(time, getReactionFn, registerHitboxFn) {
    const lm = getBettaLandmarks(pw, ph);
    const light = isLightMode;

    // 1. LEUCISTIC PINK AXOLOTL (`betta_axolotl`) — Right-Center Soft Sand Cove!
    const homeX = lm.axoX;
    const homeY = lm.axoY;
    const axoReact = getReactionFn ? getReactionFn('betta_axolotl', time) : null;
    const axoBlink = !axoReact && (time % 5400) > 5240;
    const gillPulse = (Math.floor(time / 680) & 1);
    const breath = !axoReact && Math.sin(time * 0.0024) > 0.35 ? -1 : 0;

    let curX = homeX;
    let curY = homeY;
    let facingDir = -1;
    let isSwimming = false;

    const loopX = (t) => -Math.sin(t * Math.PI) * 58 + Math.sin(t * Math.PI * 2) * 14;
    const loopY = (t) => -Math.sin(t * Math.PI) * 44 - Math.sin(t * Math.PI * 2) * 8;

    if (axoReact) {
        const p = axoReact.progress;
        if (p < 0.12) {
            const u = p / 0.12;
            curY = Math.round(homeY - (1 - (1 - u) * (1 - u)) * 5);
            isSwimming = true;
            if (time - btWildlifeState.lastAxoBubble > 500) {
                btWildlifeState.lastAxoBubble = time;
                pushGpuWaterRipple(homeX / Math.max(1, pw), homeY / Math.max(1, ph), 0.72);
            }
            for (let b = 0; b < 4; b++) {
                pRect(homeX - 10 + b * 6, Math.round(homeY - 12 - b * 4 - u * 12), 2, 2, 'rgba(224, 248, 255, 0.74)');
            }
        } else if (p < 0.84) {
            const u = (p - 0.12) / 0.72;
            const ox = loopX(u);
            const oy = loopY(u);
            const prevU = Math.max(0, u - 0.02);
            const dxVel = ox - loopX(prevU);
            curX = Math.max(120, Math.min(pw - 110, Math.round(homeX + ox)));
            curY = Math.max(36, Math.min(homeY + 2, Math.round(homeY + oy)));
            facingDir = Math.abs(dxVel) > 0.12 ? (dxVel >= 0 ? 1 : -1) : -1;
            isSwimming = true;
            for (let b = 0; b < 4; b++) {
                const trailU = Math.max(0, u - b * 0.035);
                const bx = Math.max(116, Math.min(pw - 106, Math.round(homeX + loopX(trailU) - facingDir * 14)));
                const by = Math.max(28, Math.min(ph - 12, Math.round(homeY + loopY(trailU) - b * 3 - 4)));
                pRect(bx, by, b % 2 === 0 ? 2 : 1, 2, 'rgba(224, 248, 255, 0.62)');
            }
        } else {
            const u = (p - 0.84) / 0.16;
            curY = Math.round(homeY - (1 - u) * 3);
            facingDir = -1;
        }
    }

    if (!isSwimming) {
        pRect(curX - 19, curY + 5, 38, 3, 'rgba(2, 10, 18, 0.36)');
    }

    const axoImg = getBakedBettaAxolotl(isSwimming ? 'swim' : 'idle', isSwimming ? (Math.floor(time / 160) & 1) : gillPulse, light, axoBlink, facingDir < 0);
    ctx.drawImage(axoImg, curX - 24, curY - 17 + breath);

    const yawnCycle = (time % 14000) / 14000;
    if (!isSwimming && yawnCycle > 0.56 && yawnCycle < 0.66) {
        for (let b = 0; b < 3; b++) {
            const bp = ((yawnCycle - 0.56) / 0.10 + b * 0.28) % 1;
            const bx = facingDir >= 0 ? curX + 14 + b : curX - 15 - b;
            pRect(bx, Math.round(curY - 7 - bp * 15), 2, 2, 'rgba(224, 248, 255, 0.72)');
        }
    }

    if (registerHitboxFn) {
        registerHitboxFn('betta_axolotl', curX - 24, curY - 18, curX + 24, curY + 9, 3);
    }

    // 2. GOLDEN MYSTERY APPLE SNAIL (`betta_snail`) — riding solidly along exact Red Moor arch Bezier!
    const pL = btGetLeftArchParams(pw, ph);
    const snT = 0.44 + Math.sin(time * 0.00018) * 0.05;
    const [snBx, snBy] = btEvalBezier(pL.x0, pL.y0, pL.cx, pL.cy, pL.x1, pL.y1, snT);
    const snX = Math.round(snBx);
    const snY = Math.round(snBy) - 6;
    const snailReact = getReactionFn ? getReactionFn('betta_snail', time) : null;

    let snailTucked = false;
    let shellRock = 0;
    if (snailReact) {
        const sp = snailReact.progress;
        shellRock = sp < 0.22 ? Math.round(Math.sin(sp * Math.PI * 10) * 1.4) : 0;
        if (sp >= 0.08 && sp < 0.68) snailTucked = true;
        if (sp < 0.30) {
            pRect(snX + 6, Math.round(snY - 13 - sp * 42), 2, 2, 'rgba(224, 248, 255, 0.78)');
            pRect(snX + 3, Math.round(snY - 17 - sp * 32), 1, 1, 'rgba(224, 248, 255, 0.64)');
        }
    }

    pRect(snX - 8, snY, 16, 2, 'rgba(2, 8, 16, 0.38)');
    const snImg = getBakedBettaSnail(snailTucked, Math.floor(time / 750) & 1, light);
    ctx.drawImage(snImg, snX - 12 + shellRock, snY - 17);

    if (registerHitboxFn) {
        registerHitboxFn('betta_snail', snX - 11, snY - 15, snX + 11, snY + 2, 2);
    }

    // 3. PAIR OF RUBY RED CHERRY SHRIMP (`betta_shrimp`)
    const shrimpReact = getReactionFn ? getReactionFn('betta_shrimp', time) : null;
    const sh1T = 0.70 + Math.sin(time * 0.00055) * 0.03;
    const [sh1Bx, sh1By] = btEvalBezier(pL.x0, pL.y0, pL.cx, pL.cy, pL.x1, pL.y1, sh1T);
    const shrimpPair = [
        { x: Math.round(sh1Bx), y: Math.round(sh1By) - 4, flip: false },
        { x: lm.shrimp2X + Math.round(Math.sin(time * 0.00055 + 2.4) * 3), y: lm.shrimp2Y, flip: true },
    ];
    shrimpPair.forEach((sh) => {
        let sx = sh.x;
        let sy = sh.y;
        let isDart = false;
        const flip = sh.flip;

        if (shrimpReact) {
            const p = shrimpReact.progress;
            const arc = Math.sin(p * Math.PI);
            sx = Math.round(sx + (flip ? 1 : -1) * arc * 26);
            sy = Math.round(sy - arc * 16 - Math.sin(p * Math.PI * 3) * 3);
            isDart = p > 0.06 && p < 0.88;
        }

        const shImg = getBakedBettaShrimp(isDart ? 'dart' : 'graze', light, flip);
        ctx.drawImage(shImg, sx - 9, sy - 9);
        if (registerHitboxFn) {
            registerHitboxFn('betta_shrimp', sx - 9, sy - 9, sx + 9, sy + 4, 2);
        }
    });
}

// ============================================================================
// BÖLÜM SONU: BETTA AKVARYUMU DİORAMA MOTORU
// ============================================================================
