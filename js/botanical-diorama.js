import { canvas, ctx, pw, ph, pRect, stimuli, creatures } from './07-habitat-state.js';
import { isLightMode } from './01-core-ui.js';
import { getGroundY } from './habitat-geometry.js';
import { getLiveWeatherState } from './03-weather.js';
import { hash2i } from './pixel-shaders.js';
import { isGpuCompositorActive, pushGpuWaterRipple } from './pixel-gpu-engine.js';

/* BOTANICAL DIORAMA — Museum-Grade English Botanical Conservatory & Estate
   - Painterly multi-formation volumetric clouds & multi-plane rolling valley foothills
   - Distant hillside Belvedere Gazebo & misty Renaissance Aqueduct embedded in grove
   - Lush glass-volume Kew Palm House Conservatory (verdigris wrought iron, indoor
     overlapping banana/Kentia palms, warm glowing amber doorway & limestone portico)
   - Asymmetric distinct hero trees: LEFT grand spreading gnarled Wisteria tree with
     layered canopy dome & cascades; RIGHT unified multi-lobed Sakura/Cherry tree
     clear of the climbing rose archway
   - Natural variable-width running-bond ashlar retaining wall with mossy coping overhangs
   - Hue-shifted soft tonal-edged wildlife: true side-profile Ginger Tabby Cat (46x32),
     delicate European Robin (26x22) on birdbath, and Garden Hedgehog (26x17). */

// ============================================================================
// BÖLÜM BAŞI: HIZLI UINT32ARRAY PIXEL MOTORU, PARAMETRİK SANAT & LRU ÖNBELLEK
// ============================================================================

const BOT_NOISE_SIZE = 256;
const BOT_NOISE_MASK = BOT_NOISE_SIZE - 1;
const BOT_NOISE_LUT = new Float32Array(BOT_NOISE_SIZE * BOT_NOISE_SIZE);
for (let ny = 0; ny < BOT_NOISE_SIZE; ny++) {
    for (let nx = 0; nx < BOT_NOISE_SIZE; nx++) {
        BOT_NOISE_LUT[(ny << 8) | nx] = hash2i(nx * 11 + 19, ny * 17 + 53);
    }
}

function botFastNoise(x, y) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const x0 = xi & BOT_NOISE_MASK;
    const y0 = yi & BOT_NOISE_MASK;
    const x1 = (x0 + 1) & BOT_NOISE_MASK;
    const y1 = (y0 + 1) & BOT_NOISE_MASK;
    const r0 = y0 << 8;
    const r1 = y1 << 8;
    const n00 = BOT_NOISE_LUT[r0 | x0];
    const n10 = BOT_NOISE_LUT[r0 | x1];
    const n01 = BOT_NOISE_LUT[r1 | x0];
    const n11 = BOT_NOISE_LUT[r1 | x1];
    return (n00 + (n10 - n00) * u) * (1 - v) + (n01 + (n11 - n01) * u) * v;
}

function botFastFbm(x, y) {
    return (
        botFastNoise(x, y) * 0.5714 +
        botFastNoise(x * 2.04 + 17.3, y * 2.04 + 29.1) * 0.2857 +
        botFastNoise(x * 4.11 + 47.9, y * 4.11 + 13.7) * 0.1429
    );
}

const BOT_BAYER4 = new Float32Array([
    0 / 16, 8 / 16, 2 / 16, 10 / 16,
    12 / 16, 4 / 16, 14 / 16, 6 / 16,
    3 / 16, 11 / 16, 1 / 16, 9 / 16,
    15 / 16, 7 / 16, 13 / 16, 5 / 16,
]);

function botBayer(x, y) {
    return BOT_BAYER4[((y & 3) << 2) | (x & 3)];
}

function botRandInt(a, b, mod) {
    return Math.floor(hash2i(a * 19 + 7, b * 23 + 11) * mod) % mod;
}

function botHexToU32(hex, alpha = 255) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return ((alpha & 255) << 24) | (b << 16) | (g << 8) | r;
}

function botRgbaToU32(r, g, b, a) {
    const aa = Math.max(0, Math.min(255, Math.round(a * 255)));
    return (aa << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255);
}

function botBlendU32(dst, sr, sg, sb, sa) {
    if (sa <= 0.002) return dst;
    const da = (dst >>> 24) & 255;
    if (da === 0) return botRgbaToU32(sr, sg, sb, sa);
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

function createBotSurface(w, h) {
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
        if (sa <= 0.002) return;
        const x0 = Math.max(0, Math.round(x));
        const y0 = Math.max(0, Math.round(y));
        const x1 = Math.min(w, Math.round(x) + Math.round(rw));
        const y1 = Math.min(h, Math.round(y) + Math.round(rh));
        for (let py = y0; py < y1; py++) {
            const row = py * w;
            for (let px = x0; px < x1; px++) {
                data[row + px] = botBlendU32(data[row + px], sr, sg, sb, sa);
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

function botPaintDisk(surf, cx, cy, rx, ry, col) {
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
            if (dx * dx * invRx2 + dy2 <= 1.0) surf.data[row + x] = col;
        }
    }
}

function botPaintCapsule(surf, ax, ay, bx, by, rA, rB, col) {
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * 1.6));
    for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = ax + (bx - ax) * t;
        const y = ay + (by - ay) * t;
        const r = rA + (rB - rA) * t;
        botPaintDisk(surf, x, y, r, r * 0.92, col);
    }
}

function botStampMatrix(surf, rows, ox, oy, cmap) {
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

/**
 * Continuous area-preserving Quadratic Bezier limb/trunk renderer.
 * Paints smoothly tapering, organically curving wood with directional sunlight shading,
 * bark furrows/lenticels, and subtle moss crevices — ZERO abrupt stumps or wire sticks!
 */
function botPaintBezierLimb(surf, x0, y0, cx, cy, x1, y1, rStart, rEnd, barkRamp, mossRamp, isCherry, seed) {
    const estLen = Math.hypot(cx - x0, cy - y0) + Math.hypot(x1 - cx, y1 - cy);
    const steps = Math.max(10, Math.ceil(estLen * 2.5));
    const maxBark = barkRamp.length - 1;
    const sw = surf.w;
    const sh = surf.h;
    const data = surf.data;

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
        // Normal perpendicular to limb direction
        const nx = -ty;
        const ny = tx;

        const r = rStart + (rEnd - rStart) * Math.pow(t, 0.88);
        const halfSamples = Math.max(1, Math.ceil(r * 2.2));
        for (let k = -halfSamples; k <= halfSamples; k++) {
            const u = k / halfSamples; // -1..+1 across branch width
            const d = u * r;
            const ix = Math.round(px + nx * d);
            const iy = Math.round(py + ny * d);
            if (ix < 0 || ix >= sw || iy < 0 || iy >= sh) continue;

            // Directional light from upper-left (-0.58, -0.81)
            const sunDot = (nx * -0.58 + ny * -0.81) * u;
            const n = botFastNoise(ix * 0.42 + seed * 0.3, iy * (isCherry ? 0.30 : 0.16));

            let col;
            if (isCherry) {
                const lit = 0.46 + sunDot * 0.44 + (n - 0.5) * 0.22;
                let bi = Math.max(0, Math.min(3, Math.floor(lit * 4.2)));
                // Subtle short 2px cherry bark lenticels (never loud full-width zebra bars!)
                if (
                    r >= 2.2 &&
                    Math.abs(u) < 0.58 &&
                    ((iy + botRandInt(Math.floor(ix / 3), iy, 7)) % 9 === 0) &&
                    hash2i(Math.floor(ix / 2) + seed, iy) > 0.66
                ) {
                    bi = Math.min(maxBark, 3);
                }
                col = barkRamp[bi];
            } else {
                const lit = 0.45 + sunDot * 0.46 + (n - 0.46) * 0.52;
                const bi = Math.max(0, Math.min(maxBark, Math.floor(lit * (maxBark + 0.95))));
                col = barkRamp[bi];
                // Natural velvet moss pockets on lower trunk & sunlit upper bough curves
                if (mossRamp && t < 0.38 && sunDot > 0.15 && n > 0.69) {
                    col = mossRamp[sunDot > 0.45 ? 3 : 2];
                }
            }
            data[iy * sw + ix] = col;
        }
    }
}

/**
 * Paints a delicate arching Victorian Palm House frond (curving spine + feathery leaflets)
 * blended softly behind translucent frosted glass.
 */
function botPaintPalmFrond(surf, ox, oy, dirX, liftY, len, darkRgb, midRgb, hiRgb, alpha, seed) {
    const steps = Math.max(8, Math.ceil(len * 1.4));
    for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const fx = ox + dirX * len * t;
        const fy = oy - liftY * Math.sin(t * Math.PI * 0.78) + t * t * (len * 0.34);
        const ix = Math.round(fx);
        const iy = Math.round(fy);
        const [sr, sg, sb] = t < 0.35 ? darkRgb : midRgb;
        surf.blendRect(ix, iy, 1, 1, sr, sg, sb, alpha);

        // Feathery tapering palm leaflets drooping delicately along the arched spine
        if (s >= 2 && s % 2 === 0) {
            const leafSpan = Math.max(1, Math.round(Math.sin(t * Math.PI) * (len * 0.24) + (seed & 1)));
            const [lr, lg, lb] = t > 0.45 && t < 0.82 ? hiRgb : midRgb;
            for (let l = 1; l <= leafSpan; l++) {
                const dropX = Math.round(fx + dirX * (l * 0.35));
                const dropY = Math.round(fy + l * 0.88);
                surf.blendRect(dropX, dropY, 1, 1, lr, lg, lb, alpha * (1 - l / (leafSpan + 2)));
                if (l <= Math.ceil(leafSpan * 0.55) && t < 0.78) {
                    surf.blendRect(Math.round(fx - dirX * (l * 0.25)), Math.round(fy - l * 0.55), 1, 1, hiRgb[0], hiRgb[1], hiRgb[2], alpha * 0.65);
                }
            }
        }
    }
}

function botLruGet(map, key) {
    if (!map.has(key)) return undefined;
    const val = map.get(key);
    map.delete(key);
    map.set(key, val);
    return val;
}

function botLruSet(map, key, val, maxEntries) {
    if (map.has(key)) map.delete(key);
    map.set(key, val);
    while (map.size > maxEntries) {
        const oldest = map.keys().next().value;
        map.delete(oldest);
    }
}

function botFlipH(surf) {
    const out = createBotSurface(surf.w, surf.h);
    const w = surf.w;
    for (let y = 0; y < surf.h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) out.data[row + (w - 1 - x)] = surf.data[row + x];
    }
    return out;
}

const botClamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const botEaseOutQuad = (t) => 1 - (1 - t) * (1 - t);
const botEaseInOutQuad = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

// ============================================================================
// BÖLÜM BAŞI: ASİMETRİK KOORDİNATLAR, HAVA DURUMU & PAINTERLY BOTANİK PALET
// ============================================================================

export function getBotanicalWaterlineY(height = ph) {
    return Math.round(height * 0.878);
}

/** Organic bough height curve for the LEFT Ancient Spreading Wisteria Tree. */
export function getBotanicalPergolaY(x, width = pw) {
    const reach = Math.min(162, Math.round(width * 0.25));
    if (x <= reach) {
        const t = Math.max(0, Math.min(1, x / Math.max(1, reach)));
        return Math.round(24 + Math.pow(t, 1.1) * 16 + Math.sin(x * 0.12) * 2.0);
    }
    return null;
}

export function getBotanicalWisteriaAnchors(width = pw, height = ph) {
    const startX = Math.max(8, Math.round(width * 0.018));
    const endX = Math.min(Math.round(width * 0.242), Math.round(width * 0.060) + 124);
    const baseY = Math.round(height * 0.258);
    const anchors = [];
    for (let x = startX; x <= endX; x += 6) {
        const u = (x - startX) / Math.max(1, endX - startX);
        // Arch smoothly around natural organic wisteria canopy underside
        const archOffset = Math.sin(u * Math.PI) * -6 + (u > 0.55 ? (u - 0.55) * 14 : 0);
        const branchY = Math.round(baseY + archOffset + (botRandInt(x, 29, 5) - 2));
        const len = Math.round((1 - Math.abs(u - 0.45) * 0.68) * 21 + 7 + botRandInt(x, 71, 7));
        anchors.push({
            x,
            branchY,
            len,
            hue: ['#b886cc', '#925ca6', '#dcbae8', '#8363b0'][botRandInt(x, 19, 4)],
            phase: (x * 0.37) % (Math.PI * 2),
        });
    }
    return anchors;
}

export function getBotanicalLandmarks(width = pw, height = ph) {
    const reach = Math.min(160, Math.round(width * 0.25));
    const fountainX = Math.round(width * 0.17);
    // Archway positioned cleanly at 77.5%..82.5% — generous daylight from Cherry Tree at 93.5%!
    const archLeftX = Math.round(width * 0.775);
    const archRightX = archLeftX + 32;
    const catX = Math.min(Math.round(width * 0.68), width - 142);
    const robinX = Math.max(Math.round(width * 0.30), 146);
    const domeCx = Math.round(width * 0.49);
    const leftLanternX = Math.round(width * 0.155);
    const leftLanternY = Math.round(height * 0.275);
    const lampPostX = Math.round(width * 0.735);
    const cherryX = Math.round(width * 0.935);
    return {
        reach,
        domeCx,
        fountainX,
        archLeftX,
        archRightX,
        catX,
        robinX,
        leftLanternX,
        leftLanternY,
        lampPostX,
        cherryX,
        waterlineY: getBotanicalWaterlineY(height),
    };
}

export function getBotanicalWeatherMode() {
    const live = getLiveWeatherState();
    if (!live || !live.active) return 'partly';
    if (live.snow > 0.08) return 'snow';
    if (live.rain > 0.08 || live.thunder) return 'rain';
    if (live.fog > 0.15 || live.cloud >= 78) return 'overcast';
    if (live.cloud <= 22) return 'clear';
    return 'partly';
}

export function getBotanicalSkyStops(light, mode) {
    const m = mode || 'partly';
    if (light) {
        if (m === 'rain') return ['#384d61', '#4c6478', '#627c8c', '#7c949e', '#96aaab'];
        if (m === 'snow') return ['#5c728a', '#768ca3', '#92a7ba', '#b2c3cf', '#d4dde3'];
        if (m === 'overcast') return ['#5d7c96', '#7897ad', '#97b2c2', '#b7cbd1', '#d6ded6'];
        if (m === 'clear') return ['#3b74b5', '#68a3db', '#99c9e8', '#cde4df', '#eee5c4'];
        return ['#467ab8', '#74aada', '#a6d0e4', '#d1e5dc', '#eae2c6'];
    }
    if (m === 'rain') return ['#050814', '#091124', '#0d1a30', '#112236', '#152b3b'];
    if (m === 'snow') return ['#0c1529', '#12213d', '#192d4d', '#223a5c', '#2b4769'];
    if (m === 'overcast') return ['#080e1f', '#0e1930', '#14243d', '#192f47', '#1e384e'];
    return ['#060a1b', '#0d1834', '#13264a', '#183354', '#1d405c'];
}

const BOT_PALETTES = {
    day: {
        farHills: ['#86a8b3', '#668b96', '#4a707a', '#35565e'],
        foliage: ['#162920', '#23422f', '#35613e', '#52854d', '#7eb061', '#b6d97e'],
        moss: ['#193320', '#274d2c', '#3d6e39', '#5a944a', '#82ba61'],
        stone: ['#3d4447', '#586061', '#79817d', '#9ba094', '#bcbba8'],
        ashlar: ['#495152', '#626a67', '#7f867e', '#9aa092', '#b8b6a3'],
        iron: ['#283a36', '#3d544d', '#5c756b', '#879e92'],
        bark: ['#291b1a', '#422c27', '#614338', '#85604e', '#ab856e'],
        cherryBark: ['#24171e', '#3a242c', '#54353f', '#734f57', '#947076'],
        wisteria: ['#472557', '#6c3c7e', '#925ca6', '#b886cc', '#dcbae8', '#f5e8fa'],
        cherry: ['#6e2b42', '#9e4762', '#cf748c', '#eda8b9', '#fad9e2', '#fff5f7'],
        rose: ['#591727', '#8a2538', '#bd3c4c', '#e3646c', '#f5a3a4', '#ffe4e6'],
        roseBlush: ['#70364d', '#a35670', '#cf7b93', '#eda8b9', '#fce7f3'],
        gold: ['#6e4a14', '#9c6c1e', '#c9932e', '#ecc154', '#fff0a6'],
        water: ['#123338', '#194548', '#225958', '#2d706b'],
        snow: ['#9ab0c4', '#bfd0df', '#e1ebf2', '#f7fbff'],
        mistRgb: '218, 232, 234',
        lanternRgb: [251, 198, 92],
    },
    night: {
        farHills: ['#14203b', '#122942', '#0f3045', '#0b2236'],
        foliage: ['#0a171c', '#12292b', '#1c403c', '#2a5c4f', '#428067', '#6cb085'],
        moss: ['#0a1a1c', '#122c2b', '#1d443e', '#2c6153', '#42826b'],
        stone: ['#192130', '#273347', '#3d4c63', '#5a6b82', '#8293ab'],
        ashlar: ['#1e2736', '#2e3a4d', '#43536b', '#5e708a', '#8596b0'],
        iron: ['#182738', '#273d54', '#3b5670', '#587894'],
        bark: ['#17111a', '#261d29', '#3b2e3d', '#544557', '#756478'],
        cherryBark: ['#17121c', '#261e2e', '#382c3f', '#524357', '#78687a'],
        wisteria: ['#251538', '#3c2559', '#5a3d80', '#7e60a8', '#ab90cf', '#d9c6f2'],
        cherry: ['#3d182b', '#5e2943', '#874362', '#b36b87', '#db9fb3', '#f2d3de'],
        rose: ['#330e1c', '#54192c', '#7a293f', '#a64257', '#d16b7c', '#f2b8c2'],
        roseBlush: ['#381b2d', '#592e46', '#7d4662', '#a86986', '#d6a5ba'],
        gold: ['#4a310e', '#785016', '#a87624', '#deaa49', '#fae18c'],
        water: ['#06131c', '#091d2b', '#0d293b', '#13374c'],
        snow: ['#56708c', '#7a97b3', '#a8c2d9', '#dceaf7'],
        mistRgb: '148, 178, 212',
        lanternRgb: [252, 192, 74],
    },
};

export function getBotanicalPalette(light = isLightMode) {
    return light ? BOT_PALETTES.day : BOT_PALETTES.night;
}

const BOT_PAL_U32 = {};
function getBotPalU32(light) {
    const key = light ? 'day' : 'night';
    if (BOT_PAL_U32[key]) return BOT_PAL_U32[key];
    const p = BOT_PALETTES[key];
    const conv = (arr) => arr.map((hex) => botHexToU32(hex));
    BOT_PAL_U32[key] = {
        farHills: conv(p.farHills),
        foliage: conv(p.foliage),
        moss: conv(p.moss),
        stone: conv(p.stone),
        ashlar: conv(p.ashlar),
        iron: conv(p.iron),
        bark: conv(p.bark),
        cherryBark: conv(p.cherryBark),
        wisteria: conv(p.wisteria),
        cherry: conv(p.cherry),
        rose: conv(p.rose),
        roseBlush: conv(p.roseBlush),
        gold: conv(p.gold),
        water: conv(p.water),
        snow: conv(p.snow),
    };
    return BOT_PAL_U32[key];
}

export function getBotanicalWind(x, time) {
    const live = getLiveWeatherState();
    const wind = live?.active ? (live.wind || 8) : 8;
    const breeze = 1 + Math.min(2.2, wind / 24);
    return Math.sin(time * 0.0014 + x * 0.035) * 1.45 * breeze
        + Math.cos(time * 0.0029 + x * 0.085) * 0.55 * breeze;
}

// ============================================================================
// BÖLÜM BAŞI: STATİK DERİN VADİ, SERA, 2 GERÇEK AĞAÇ VE DOĞAL TAŞ DUVAR
// ============================================================================

const botStaticSceneCache = new Map();

function botPaintOrganicCanopy(surf, cx, cy, rx, ry, ramp, seed, holeDensity = 0.14, accentColsU32 = null, snowRamp = null) {
    const x0 = Math.max(0, Math.floor(cx - rx - 3));
    const x1 = Math.min(surf.w - 1, Math.ceil(cx + rx + 3));
    const y0 = Math.max(0, Math.floor(cy - ry - 3));
    const y1 = Math.min(surf.h - 1, Math.ceil(cy + ry + 3));
    const invRx = 1 / Math.max(1, rx);
    const invRy = 1 / Math.max(1, ry);
    const data = surf.data;
    const sw = surf.w;
    const maxIdx = ramp.length - 1;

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
            const edgeNoise = (botFastFbm((x + seed) * 0.16, yEdge) - 0.5) * 0.56;
            const d = dBase + edgeNoise;
            if (d > 0.96) continue;
            if (d > 0.35 && botFastNoise((x + seed * 1.3) * 0.34, (y - seed) * 0.34) < holeDensity) continue;

            const boughN = botFastNoise((x + seed * 0.4) * 0.22, yBough);
            const lit = (-nx * 0.38 - ny * 0.68) * 0.62 + (boughN - 0.35) * 0.78 + (0.96 - d) * 0.22;
            if (snowRamp && ny < -0.24 && lit > 0.44) {
                data[row + x] = lit > 0.70 ? snowRamp[3] : snowRamp[1];
                continue;
            }
            const idx = Math.max(0, Math.min(maxIdx, Math.floor((lit + 0.42) * 3.8)));
            let col = ramp[idx];
            if (accentColsU32 && idx >= 2 && hash2i(x * 3 + seed, y * 5) > 0.87) {
                col = accentColsU32[Math.floor(hash2i(x + seed, y) * accentColsU32.length) % accentColsU32.length];
            }
            data[row + x] = col;
        }
    }
}

function botPaintCypress(surf, cx, baseY, h, foliageRamp, seed, isSnowy, snowRamp) {
    for (let y = 0; y < h; y++) {
        const t = y / Math.max(1, h);
        const bulge = Math.sin(Math.pow(t, 0.72) * Math.PI);
        const halfW = Math.max(1, Math.round(1.2 + bulge * 4.4));
        const sway = Math.round(Math.sin(t * 2.2 + seed) * 0.6);
        for (let dx = -halfW; dx <= halfW; dx++) {
            const n = botFastNoise((cx + dx) * 0.28 + seed, (baseY - y) * 0.25);
            if (Math.abs(dx) === halfW && n < 0.38) continue;
            if (isSnowy && t > 0.62 && n > 0.45 && dx <= 0) {
                surf.setPx(cx + dx + sway, baseY - y, snowRamp[2]);
                continue;
            }
            const lit = (-dx / Math.max(1, halfW)) * 0.45 + t * 0.35 + (n - 0.5) * 0.35;
            const idx = Math.max(0, Math.min(foliageRamp.length - 1, Math.floor((0.44 + lit * 0.45) * foliageRamp.length)));
            surf.setPx(cx + dx + sway, baseY - y, foliageRamp[idx]);
        }
    }
}

export function buildBotanicalStaticScene(sCtx, width = pw, height = ph) {
    const light = isLightMode;
    const mode = getBotanicalWeatherMode();
    const isSnowy = mode === 'snow';
    const isNightOrWet = !light || mode === 'rain' || mode === 'overcast';
    const cacheKey = `v6|${width}|${height}|${light ? 1 : 0}|${mode}`;
    const cached = botLruGet(botStaticSceneCache, cacheKey);
    if (cached) {
        sCtx.drawImage(cached, 0, 0);
        return;
    }

    const surf = createBotSurface(width, height);
    const pal = getBotanicalPalette(light);
    const u = getBotPalU32(light);
    const lm = getBotanicalLandmarks(width, height);
    const waterlineY = lm.waterlineY;
    const groundY = getGroundY(lm.domeCx, 'botanical', width, height);
    const snowRamp = isSnowy ? u.snow : null;

    // -------------------------------------------------------------------------
    // LAYER 1: ENVELOPING MULTI-PLANE HILLS, GROUNDED BELVEDERE & COMPLETE AQUEDUCT
    // -------------------------------------------------------------------------
    const farYArr = new Int16Array(width);
    const midYArr = new Int16Array(width);
    for (let x = 0; x < width; x++) {
        const nx = x / Math.max(1, width);
        const sideBowl = 0.52 + Math.pow(Math.abs(nx - 0.5) * 1.9, 1.2) * 0.98;
        const farH = Math.round((46 + Math.sin(nx * Math.PI * 2.2 + 0.5) * 12 + botFastFbm(x * 0.024, 1.8) * 12) * sideBowl);
        const midH = Math.round((29 + Math.cos(nx * Math.PI * 3.1 - 0.2) * 9 + botFastFbm(x * 0.044, 5.2) * 8) * sideBowl);
        farYArr[x] = groundY - farH;
        midYArr[x] = groundY - midH;
        surf.fillRect(x, farYArr[x], 1, farH, u.farHills[0]);
        surf.fillRect(x, midYArr[x], 1, midH, u.farHills[1]);
        if (isSnowy && farH > 24) surf.fillRect(x, farYArr[x], 1, 1, u.snow[1]);
    }

    // Distant Left Hillside Belvedere Dome Pavilion — Firmly Grounded On Wide Terraced Mound!
    const pavX = Math.round(width * 0.125);
    const pavBaseY = midYArr[Math.min(width - 1, Math.max(0, pavX))] - 3;
    const pavHillTop = (dx) => {
        const adx = Math.abs(dx);
        const slopeDrop = adx <= 18 ? 0 : Math.pow((adx - 18) / 14, 1.35) * 14;
        return Math.round(pavBaseY + slopeDrop);
    };
    // Wide solid hillside plateau merging smoothly into valley slope (zero floating right edge!)
    for (let dx = -34; dx <= 34; dx++) {
        const topY = pavHillTop(dx);
        const px = pavX + dx;
        if (px >= 0 && px < width && topY < groundY) {
            surf.fillRect(px, topY, 1, groundY - topY, u.farHills[1]);
        }
    }
    // Slender pointed-tip misty Italian cypresses rooted deep into the plateau (zero floating bases!)
    [
        { off: -19, h: 19 },
        { off: -14, h: 14 },
        { off: 14, h: 15 },
        { off: 19, h: 20 },
    ].forEach((cy) => {
        const cyBase = pavHillTop(cy.off) + 4;
        for (let y = 0; y < cy.h; y++) {
            const t = y / cy.h;
            const span = t > 0.78 ? 0 : Math.round(Math.sin(Math.pow(t, 0.65) * Math.PI) * 1.8);
            surf.fillRect(pavX + cy.off - span, cyBase - y, span * 2 + 1, 1, t > 0.5 ? u.farHills[1] : u.farHills[2]);
        }
    });
    // Stepped stone foundation terrace firmly anchoring Belvedere to hillside
    surf.fillRect(pavX - 13, pavBaseY, 26, 4, u.farHills[2]);
    surf.fillRect(pavX - 11, pavBaseY - 2, 22, 3, u.farHills[2]);
    [-8, -3, 2, 7].forEach((cx) => {
        surf.fillRect(pavX + cx, pavBaseY - 12, 2, 10, u.farHills[2]);
    });
    surf.fillRect(pavX - 10, pavBaseY - 14, 20, 2, u.farHills[2]);
    for (let dy = -9; dy <= 0; dy++) {
        const span = Math.round(9 * Math.sqrt(Math.max(0, 1 - (dy * dy) / 81)));
        surf.fillRect(pavX - span, pavBaseY - 14 + dy, span * 2, 1, u.farHills[1]);
    }
    // Classic small finial orb on Belvedere dome
    surf.fillRect(pavX - 1, pavBaseY - 24, 3, 2, u.farHills[2]);
    surf.fillRect(pavX, pavBaseY - 26, 1, 2, u.farHills[2]);

    // Soft Valley Mist Band + Complete Grounded Right Roman Aqueduct (ZERO cut-off arches!)
    const [mr, mg, mb] = pal.mistRgb.split(',').map((s) => Number(s.trim()));
    const spanW = 14;
    const aqStart = Math.round(width * 0.715);
    const maxAqSpan = Math.round(width * 0.965) - aqStart;
    const numArches = Math.max(4, Math.floor((maxAqSpan - 6) / spanW));
    const aqActualEnd = aqStart + numArches * spanW + 6;
    const aqTopY = groundY - Math.round(height * 0.195);
    const aqPierBase = groundY - 4;
    if (numArches >= 3) {
        // Complete horizontal frieze & cornice spanning cleanly from left abutment to right abutment
        surf.fillRect(aqStart - 1, aqTopY, (aqActualEnd - aqStart) + 2, 5, u.farHills[1]);
        surf.fillRect(aqStart, aqTopY + 4, aqActualEnd - aqStart, 1, u.farHills[2]);
        surf.fillRect(aqStart - 1, aqTopY, (aqActualEnd - aqStart) + 2, 1, isSnowy ? u.snow[1] : u.farHills[0]);

        // Solid end-abutment stone piers on BOTH ends so zero arches ever hang mid-air!
        surf.fillRect(aqStart, aqTopY + 5, 6, aqPierBase - (aqTopY + 5), u.farHills[1]);
        surf.fillRect(aqStart + 5, aqTopY + 5, 1, aqPierBase - (aqTopY + 5), u.farHills[2]);
        surf.fillRect(aqActualEnd - 6, aqTopY + 5, 6, aqPierBase - (aqTopY + 5), u.farHills[1]);
        surf.fillRect(aqActualEnd - 1, aqTopY + 5, 1, aqPierBase - (aqTopY + 5), u.farHills[2]);

        for (let a = 0; a < numArches; a++) {
            const px = aqStart + 2 + a * spanW;
            if (a > 0) {
                surf.fillRect(px, aqTopY + 5, 4, aqPierBase - (aqTopY + 5), u.farHills[1]);
                surf.fillRect(px + 3, aqTopY + 5, 1, aqPierBase - (aqTopY + 5), u.farHills[2]);
            }
            const archCx = px + 4 + Math.floor((spanW - 4) * 0.5);
            const archR = Math.floor((spanW - 4) * 0.5);
            for (let dx = -archR; dx <= archR; dx++) {
                const drop = archR - Math.round(Math.sqrt(Math.max(0, archR * archR - dx * dx)));
                if (drop > 0) surf.fillRect(archCx + dx, aqTopY + 5, 1, drop, u.farHills[1]);
            }
        }
        // Soft atmospheric perspective glaze so aqueduct recedes smoothly into valley mist
        surf.blendRect(aqStart - 1, aqTopY - 1, (aqActualEnd - aqStart) + 2, aqPierBase - aqTopY, mr, mg, mb, light ? 0.30 : 0.18);
    }

    for (let my = 0; my < 14; my++) {
        const hazeY = groundY - 36 + my;
        surf.blendRect(0, hazeY, width, 1, mr, mg, mb, Math.sin((my / 13) * Math.PI) * (light ? 0.24 : 0.15));
    }

    // Lush Overlapping Mid-Ground Arboretum Grove & Cypresses
    for (let x = 8; x < width - 8; x += 12) {
        const distCenter = Math.abs(x / Math.max(1, width) - 0.49);
        if (distCenter < 0.17) continue;
        const treeY = groundY - 6;
        const rx = Math.round(12 + distCenter * 8 + botRandInt(x, 7, 5));
        const ry = Math.round(9 + distCenter * 5 + botRandInt(x, 11, 4));
        botPaintOrganicCanopy(surf, x, treeY - ry, rx, ry, [u.foliage[0], u.foliage[1], u.foliage[2]], x * 13, 0.12, null, snowRamp);
    }
    [0.10, 0.25, 0.29, 0.70, 0.74, 0.88].forEach((f, idx) => {
        const cx = Math.round(width * f);
        botPaintCypress(surf, cx, groundY - 2, idx % 2 === 0 ? 50 : 38, u.foliage, 31 + idx * 19, isSnowy, u.snow);
    });

    // -------------------------------------------------------------------------
    // LAYER 2: SYMMETRIC VICTORIAN CONSERVATORY WITH DIVERSE INDOOR BOTANICALS
    // -------------------------------------------------------------------------
    const domeCx = lm.domeCx;
    const domeRx = Math.min(82, Math.round(width * 0.155));
    const domeRy = 52;
    const wingSpan = Math.min(64, Math.round(width * 0.115));
    const totalHalfSpan = domeRx + wingSpan;
    const plinthH = 8;
    const drumH = 26;

    const paneRgb = light ? [204, 232, 236] : [118, 168, 212];
    const litRgb = light ? [252, 232, 164] : [250, 196, 92];
    const hiRgb = light ? [255, 255, 250] : [214, 236, 255];
    const palmDark = light ? [28, 72, 50] : [18, 52, 48];
    const palmMid = light ? [50, 110, 68] : [30, 84, 68];
    const palmHi = light ? [88, 150, 86] : [48, 118, 86];
    const palmAlpha = light ? 0.56 : 0.44;
    const trunkIndoorRgb = light ? [68, 52, 44] : [42, 40, 48];

    surf.blendRect(domeCx - totalHalfSpan - 3, groundY - 1, (totalHalfSpan + 3) * 2, 4, 4, 8, 14, 0.44);

    // Helper: Broad tropical banana/bird-of-paradise paddle leaf inside glasshouse
    const paintBroadLeaf = (ox, oy, dirX, liftY, len, alpha) => {
        const steps = Math.max(8, Math.ceil(len * 1.4));
        for (let s = 1; s <= steps; s++) {
            const t = s / steps;
            const lx = Math.round(ox + dirX * len * t);
            const ly = Math.round(oy - liftY * Math.sin(t * Math.PI * 0.76) + t * t * (len * 0.30));
            const halfW = Math.max(1, Math.round(Math.sin(t * Math.PI) * 3.2));
            for (let dy = -halfW; dy <= halfW; dy++) {
                const rgb = dy === 0 ? palmHi : (dy < 0 ? palmMid : palmDark);
                surf.blendRect(lx, ly + dy, 1, 1, rgb[0], rgb[1], rgb[2], alpha * (dy === 0 ? 0.95 : 0.80));
            }
        }
    };

    // Helper: Organic blended indoor broadleaf crown (for indoor Ficus & Citrus trees!)
    const paintBlendedFoliage = (cx, cy, rx, ry, alpha, seed, fruitRgb = null) => {
        for (let dy = -ry; dy <= ry; dy++) {
            for (let dx = -rx; dx <= rx; dx++) {
                const nx = dx / Math.max(1, rx);
                const ny = dy / Math.max(1, ry);
                const d = nx * nx + ny * ny + (botFastNoise((cx + dx + seed) * 0.28, (cy + dy) * 0.28) - 0.5) * 0.42;
                if (d > 0.92) continue;
                const lit = -nx * 0.35 - ny * 0.65;
                const rgb = lit > 0.25 ? palmHi : (lit > -0.20 ? palmMid : palmDark);
                surf.blendRect(cx + dx, cy + dy, 1, 1, rgb[0], rgb[1], rgb[2], alpha);
                if (fruitRgb && hash2i(cx + dx * 3 + seed, cy + dy * 5) > 0.935 && Math.abs(dx) < rx - 2 && Math.abs(dy) < ry - 1) {
                    surf.blendRect(cx + dx, cy + dy, 2, 2, fruitRgb[0], fruitRgb[1], fruitRgb[2], Math.min(0.88, alpha + 0.22));
                }
            }
        }
    };

    // Side Arched Crystal Galleries — 100% MIRRORED SYMMETRIC ARCHES + DISTINCT BOTANICAL COLLECTIONS!
    [-1, 1].forEach((side) => {
        const xStart = side < 0 ? domeCx - domeRx - wingSpan : domeCx + domeRx;
        const xEnd = side < 0 ? domeCx - domeRx : domeCx + domeRx + wingSpan;
        const wingWallH = 22;
        const wingVaultH = 14;
        const floorY = groundY - plinthH;
        const wingMidX = Math.round((xStart + xEnd) * 0.5);

        // 1. Background translucent glass pane volume (mirrored symT so right wing joins dome seamlessly!)
        for (let wx = xStart; wx <= xEnd; wx++) {
            const localT = (wx - xStart) / Math.max(1, wingSpan);
            const symT = side < 0 ? localT : (1 - localT); // 0 = outer edge, 1 = central dome join!
            const roofLift = Math.round(Math.sin(symT * Math.PI * 0.92) * wingVaultH);
            const roofY = floorY - wingWallH - roofLift;

            surf.blendRect(wx, roofY + 1, 1, wingWallH + roofLift, paneRgb[0], paneRgb[1], paneRgb[2], light ? 0.30 : 0.18);
            if (isNightOrWet) {
                surf.blendRect(wx, roofY + 4, 1, wingWallH + roofLift - 4, litRgb[0], litRgb[1], litRgb[2], light ? 0.14 : 0.30);
            }
        }

        // 2. Grounded low tropical planting beds inside wing
        for (let wx = xStart + 4; wx <= xEnd - 4; wx++) {
            const bedH = 4 + Math.round(botFastNoise(wx * 0.28, side * 13) * 6);
            surf.blendRect(wx, floorY - bedH, 1, bedH, palmDark[0], palmDark[1], palmDark[2], palmAlpha);
            if (bedH > 6) surf.blendRect(wx, floorY - bedH, 1, 2, palmMid[0], palmMid[1], palmMid[2], palmAlpha);
        }

        // 3. Diverse Wing Flora (LEFT = Potted Victorian Citrus Tree + Ferns; RIGHT = Bamboo + Pink Orchids!)
        if (side < 0) {
            // Potted Citrus / Orange Tree with glowing miniature citrus fruits behind glass!
            const tx = wingMidX + 2;
            surf.blendRect(tx - 4, floorY - 5, 9, 5, 128, 76, 54, palmAlpha * 0.95);
            surf.blendRect(tx - 5, floorY - 6, 11, 2, 156, 98, 70, palmAlpha);
            for (let py = 5; py <= 17; py++) {
                const lean = Math.round(Math.sin((py / 17) * 1.3) * -1.2);
                surf.blendRect(tx + lean, floorY - py, py < 10 ? 2 : 1, 1, trunkIndoorRgb[0], trunkIndoorRgb[1], trunkIndoorRgb[2], palmAlpha);
            }
            const citrusRgb = light ? [245, 166, 52] : [250, 186, 72];
            paintBlendedFoliage(tx - 5, floorY - 19, 8, 6, palmAlpha * 0.92, 101, citrusRgb);
            paintBlendedFoliage(tx + 5, floorY - 18, 8, 6, palmAlpha * 0.92, 127, citrusRgb);
            paintBlendedFoliage(tx, floorY - 23, 9, 7, palmAlpha, 149, citrusRgb);
            // Delicate Boston fern beside citrus pot
            botPaintPalmFrond(surf, wingMidX - 16, floorY - 6, -0.85, 6, 10, palmDark, palmMid, palmHi, palmAlpha * 0.85, 13);
            botPaintPalmFrond(surf, wingMidX - 16, floorY - 6, 0.75, 7, 10, palmDark, palmMid, palmHi, palmAlpha * 0.85, 19);
        } else {
            // Clumping Ornamental Conservatory Bamboo & Exotic Orchid Spires!
            [-14, -7, -1, 6, 13].forEach((bOff, bIdx) => {
                const bx = wingMidX + bOff;
                const bh = 16 + (bIdx % 3) * 5;
                for (let py = 2; py < bh; py++) {
                    const sway = Math.round(Math.sin((py / bh) * 1.4 + bIdx) * 1.5);
                    surf.blendRect(bx + sway, floorY - py, 1, 1, palmMid[0], palmMid[1], palmMid[2], palmAlpha);
                    if (py > 6 && py % 5 === 0) {
                        const lSide = ((py + bIdx) & 1) === 0 ? 1 : -1;
                        surf.blendRect(bx + sway + lSide, floorY - py, 3 * lSide, 1, palmHi[0], palmHi[1], palmHi[2], palmAlpha * 0.85);
                    }
                }
            });
            // Exotic pastel conservatory orchid sprays rising from planter
            [-9, 3, 10].forEach((oOff, oIdx) => {
                const ox = wingMidX + oOff;
                const oh = 10 + (oIdx % 2) * 4;
                for (let py = 3; py < oh; py++) {
                    surf.blendRect(ox, floorY - py, 1, 1, palmDark[0], palmDark[1], palmDark[2], palmAlpha);
                }
                const orcRgb = oIdx === 1 ? [244, 158, 196] : [236, 214, 248];
                surf.blendRect(ox - 1, floorY - oh - 1, 3, 2, orcRgb[0], orcRgb[1], orcRgb[2], palmAlpha + 0.14);
                surf.blendRect(ox, floorY - oh - 3, 2, 2, orcRgb[0], orcRgb[1], orcRgb[2], palmAlpha + 0.14);
            });
        }

        // 4. Translucent frosted glass overlay + mirrored verdigris wrought-iron ribs & arch
        surf.blendRect(xStart + 1, floorY - wingWallH + 1, wingSpan - 1, wingWallH - 1, paneRgb[0], paneRgb[1], paneRgb[2], light ? 0.18 : 0.12);
        for (let wx = xStart; wx <= xEnd; wx++) {
            const localT = (wx - xStart) / Math.max(1, wingSpan);
            const symT = side < 0 ? localT : (1 - localT);
            const roofLift = Math.round(Math.sin(symT * Math.PI * 0.92) * wingVaultH);
            const roofY = floorY - wingWallH - roofLift;

            const distFromOuter = side < 0 ? (wx - xStart) : (xEnd - wx);
            if (distFromOuter % 9 === 0 || wx === xStart || wx === xEnd) {
                surf.fillRect(wx, roofY, 1, wingWallH + roofLift, u.iron[1]);
            }
            // Subtle diagonal specular reflection on wing glass roof
            if (symT > 0.20 && symT < 0.45 && (wx & 1) === 0) {
                surf.blendRect(wx, roofY + 2, 1, 4, hiRgb[0], hiRgb[1], hiRgb[2], light ? 0.34 : 0.18);
            }
            surf.setPx(wx, roofY, u.iron[2]);
            surf.setPx(wx, roofY + 1, u.iron[1]);
            if (isSnowy && (wx % 2 === 0)) surf.setPx(wx, roofY - 1, u.snow[2]);
        }
        surf.fillRect(xStart, floorY - 13, wingSpan + 1, 1, u.iron[2]);
        surf.fillRect(xStart, floorY - wingWallH, wingSpan + 1, 1, u.iron[1]);
    });

    // Central Vaulted Crystal Dome (Airy Translucent Glass + Diverse Indoor Botanical Collection!)
    const domeSpringY = groundY - plinthH - drumH;
    const domeFloorY = groundY - plinthH;
    for (let dy = -domeRy; dy <= 0; dy++) {
        const ny = dy / domeRy;
        const archShape = Math.sqrt(Math.max(0, 1 - ny * ny));
        const span = Math.round(domeRx * archShape);
        if (span <= 0) continue;
        const py = domeSpringY + dy;

        surf.blendRect(domeCx - span, py, span * 2, 1, paneRgb[0], paneRgb[1], paneRgb[2], light ? 0.28 : 0.18);
        if (isNightOrWet && dy > -domeRy + 7) {
            const warmFactor = (1 - Math.abs(dy) / domeRy) * (light ? 0.15 : 0.34);
            surf.blendRect(domeCx - span + 2, py, Math.max(1, span * 2 - 4), 1, litRgb[0], litRgb[1], litRgb[2], warmFactor);
        }
        surf.setPx(domeCx - span, py, u.iron[1]);
        surf.setPx(domeCx - span + 1, py, u.iron[2]);
        surf.setPx(domeCx + span - 1, py, u.iron[1]);
        surf.setPx(domeCx + span - 2, py, u.iron[0]);

        if (isSnowy && dy < -12 && dy > -domeRy + 4 && span > 4) {
            surf.setPx(domeCx - span + 2, py - 1, u.snow[2]);
            surf.setPx(domeCx + span - 3, py - 1, u.snow[1]);
        }
    }

    // Tall Crystal Drum Background Glass
    surf.blendRect(domeCx - domeRx, domeSpringY, domeRx * 2, drumH, paneRgb[0], paneRgb[1], paneRgb[2], light ? 0.30 : 0.18);
    if (isNightOrWet) {
        surf.blendRect(domeCx - domeRx + 2, domeSpringY + 2, domeRx * 2 - 4, drumH - 2, litRgb[0], litRgb[1], litRgb[2], light ? 0.16 : 0.34);
    }

    // Grounded Interior Tropical Planter Beds & Ferns Along the Glasshouse Floor
    for (let dx = -domeRx + 4; dx <= domeRx - 4; dx++) {
        const bx = domeCx + dx;
        const bedH = 6 + Math.round(botFastNoise(bx * 0.22, 41) * 9);
        surf.blendRect(bx, domeFloorY - bedH, 1, bedH, palmDark[0], palmDark[1], palmDark[2], palmAlpha * 0.92);
        if (bedH > 8) surf.blendRect(bx, domeFloorY - bedH, 1, 3, palmMid[0], palmMid[1], palmMid[2], palmAlpha * 0.85);
        if (bedH > 11) surf.blendRect(bx, domeFloorY - bedH, 1, 1, palmHi[0], palmHi[1], palmHi[2], palmAlpha * 0.80);
    }

    // DIVERSE CENTRAL DOME COLLECTION (NO Copy-Paste Palms!):
    // A. LEFT DOME BAY: Lush Broad-Leafed Giant Banana / Bird-of-Paradise Plant (Musa)
    const banX = domeCx - Math.round(domeRx * 0.48);
    for (let py = 0; py <= 26; py++) {
        const bend = Math.round(Math.sin((py / 26) * 1.4) * -3);
        surf.blendRect(banX + bend, domeFloorY - py, py < 12 ? 3 : 2, 1, palmDark[0], palmDark[1], palmDark[2], palmAlpha);
    }
    paintBroadLeaf(banX - 3, domeFloorY - 24, -1.0, 10, 22, palmAlpha);
    paintBroadLeaf(banX - 3, domeFloorY - 26, -0.68, 16, 20, palmAlpha * 0.95);
    paintBroadLeaf(banX - 2, domeFloorY - 26, 0.22, 18, 18, palmAlpha * 0.92);
    paintBroadLeaf(banX - 2, domeFloorY - 22, 0.92, 11, 21, palmAlpha);
    paintBroadLeaf(banX - 3, domeFloorY - 17, -0.95, 5, 16, palmAlpha * 0.88);

    // B. CENTER HERO: Towering Royal Kentia Palm + 2 Hanging Victorian Fern Baskets
    for (let py = 0; py <= 48; py++) {
        const t = py / 48;
        const tx = Math.round(domeCx + Math.sin(t * Math.PI * 0.65) * 2.5);
        const w = t < 0.36 ? 2 : 1;
        surf.blendRect(tx, domeFloorY - py, w, 1, palmDark[0], palmDark[1], palmDark[2], palmAlpha);
    }
    const heroTipX = Math.round(domeCx + Math.sin(Math.PI * 0.65) * 2.5);
    const heroTipY = domeFloorY - 48;
    botPaintPalmFrond(surf, heroTipX, heroTipY, -1.0, 9, 30, palmDark, palmMid, palmHi, palmAlpha, 41);
    botPaintPalmFrond(surf, heroTipX, heroTipY, 1.0, 10, 29, palmDark, palmMid, palmHi, palmAlpha, 43);
    botPaintPalmFrond(surf, heroTipX, heroTipY, -0.72, 15, 26, palmDark, palmMid, palmHi, palmAlpha * 0.95, 47);
    botPaintPalmFrond(surf, heroTipX, heroTipY, 0.70, 14, 25, palmDark, palmMid, palmHi, palmAlpha * 0.95, 53);
    botPaintPalmFrond(surf, heroTipX, heroTipY, -0.34, 17, 21, palmDark, palmMid, palmHi, palmAlpha * 0.90, 59);
    botPaintPalmFrond(surf, heroTipX, heroTipY, 0.36, 17, 20, palmDark, palmMid, palmHi, palmAlpha * 0.90, 61);
    botPaintPalmFrond(surf, heroTipX, heroTipY, -0.06, 18, 16, palmDark, palmMid, palmHi, palmAlpha * 0.85, 67);

    // Hanging trailing fern baskets suspended inside the dome
    [-34, 34].forEach((hbOff, hbIdx) => {
        const hx = domeCx + hbOff;
        const hy = domeSpringY - 12;
        surf.blendRect(hx, domeSpringY - 26, 1, 14, u.iron[1] & 255, (u.iron[1] >> 8) & 255, (u.iron[1] >> 16) & 255, 0.50);
        surf.blendRect(hx - 3, hy, 7, 3, 118, 74, 52, palmAlpha);
        paintBlendedFoliage(hx, hy - 1, 5, 3, palmAlpha * 0.90, 311 + hbIdx * 17, null);
        for (let tr = 0; tr < 6; tr++) {
            surf.blendRect(hx - 2 + (tr % 3) * 2, hy + 2 + tr, 1, 2, palmMid[0], palmMid[1], palmMid[2], palmAlpha * 0.72);
        }
    });

    // C. RIGHT DOME BAY: Sculptural Branching Tropical Ficus / Banyan Tree + Conservatory Orchids
    const ficX = domeCx + Math.round(domeRx * 0.48);
    for (let py = 0; py <= 26; py++) {
        const lean = Math.round(Math.sin((py / 26) * 1.6) * 2.5);
        surf.blendRect(ficX + lean, domeFloorY - py, py < 10 ? 3 : 2, 1, trunkIndoorRgb[0], trunkIndoorRgb[1], trunkIndoorRgb[2], palmAlpha);
    }
    // Forked slender branches supporting organic broadleaf ficus dome
    for (let s = 0; s < 10; s++) {
        surf.blendRect(ficX + 2 - s, domeFloorY - 24 - s, 1, 1, trunkIndoorRgb[0], trunkIndoorRgb[1], trunkIndoorRgb[2], palmAlpha * 0.9);
        surf.blendRect(ficX + 2 + s, domeFloorY - 23 - Math.round(s * 0.8), 1, 1, trunkIndoorRgb[0], trunkIndoorRgb[1], trunkIndoorRgb[2], palmAlpha * 0.9);
    }
    const blossomSpecRgb = light ? [244, 174, 206] : [250, 194, 224];
    paintBlendedFoliage(ficX - 8, domeFloorY - 33, 11, 7, palmAlpha * 0.92, 211, null);
    paintBlendedFoliage(ficX + 10, domeFloorY - 31, 11, 7, palmAlpha * 0.92, 229, null);
    paintBlendedFoliage(ficX + 1, domeFloorY - 38, 13, 8, palmAlpha, 251, blossomSpecRgb);

    // Translucent Glass Glaze + Diagonal Specular Sun-Reflection Ribbons OVER the Indoor Collection!
    for (let dy = -domeRy + 2; dy <= 0; dy++) {
        const ny = dy / domeRy;
        const span = Math.round(domeRx * Math.sqrt(Math.max(0, 1 - ny * ny)));
        if (span <= 2) continue;
        const py = domeSpringY + dy;
        surf.blendRect(domeCx - span + 2, py, span * 2 - 4, 1, paneRgb[0], paneRgb[1], paneRgb[2], light ? 0.16 : 0.10);
        if (dy < -5 && dy % 2 === 0) {
            const hiStart = Math.round(domeCx - span * 0.78);
            const hiLen = Math.max(3, Math.round(span * 0.28));
            surf.blendRect(hiStart, py, hiLen, 1, hiRgb[0], hiRgb[1], hiRgb[2], light ? 0.42 : 0.22);
        }
        if (dy % 11 === 0) {
            surf.fillRect(domeCx - span, py, span * 2, 1, u.iron[1]);
            surf.blendRect(domeCx - span + 2, py - 1, Math.max(1, span * 2 - 4), 1, hiRgb[0], hiRgb[1], hiRgb[2], 0.20);
        }
    }
    surf.blendRect(domeCx - domeRx + 2, domeSpringY + 2, domeRx * 2 - 4, drumH - 2, paneRgb[0], paneRgb[1], paneRgb[2], light ? 0.20 : 0.12);

    // Verdigris Iron Curved Dome Ribs & Drum Mullions (flush meeting both side wings!)
    [-1.0, -0.75, -0.46, -0.18, 0.18, 0.46, 0.75, 1.0].forEach((ribFrac) => {
        if (Math.abs(ribFrac) < 0.99) {
            for (let dy = -domeRy; dy <= 0; dy++) {
                const ny = dy / domeRy;
                const archSpan = domeRx * Math.sqrt(Math.max(0, 1 - ny * ny));
                surf.setPx(Math.round(domeCx + ribFrac * archSpan), domeSpringY + dy, u.iron[1]);
            }
        }
        surf.fillRect(Math.round(domeCx + ribFrac * domeRx), domeSpringY, 1, drumH, u.iron[1]);
    });
    surf.fillRect(domeCx - domeRx, domeSpringY, domeRx * 2 + 1, 2, u.iron[1]);
    surf.fillRect(domeCx - domeRx + 1, domeSpringY, domeRx * 2 - 1, 1, u.iron[3]);

    // Crown Cupola Lantern & Ornate Gilded Kew Botanical Lotus-Orb Spire (ZERO cross shape!)
    const cupolaY = domeSpringY - domeRy;
    surf.fillRect(domeCx - 12, cupolaY - 9, 24, 9, u.iron[1]);
    surf.blendRect(domeCx - 10, cupolaY - 8, 20, 7, litRgb[0], litRgb[1], litRgb[2], isNightOrWet ? 0.72 : 0.34);
    for (let cx = -14; cx <= 14; cx++) {
        const capH = Math.round(Math.cos((cx / 15) * Math.PI * 0.5) * 7);
        surf.fillRect(domeCx + cx, cupolaY - 9 - capH, 1, capH + 1, u.iron[2]);
    }
    // Sculpted Victorian botanical finial: iron collar -> gilded orb -> graceful tapered needle tip
    surf.fillRect(domeCx - 2, cupolaY - 17, 5, 1, u.iron[3]);
    surf.fillRect(domeCx - 1, cupolaY - 20, 3, 3, u.gold[2]);
    surf.setPx(domeCx - 1, cupolaY - 20, u.gold[4]);
    surf.setPx(domeCx, cupolaY - 19, u.gold[3]);
    surf.setPx(domeCx + 1, cupolaY - 18, u.gold[1]);
    surf.fillRect(domeCx, cupolaY - 25, 1, 5, u.gold[3]);
    surf.setPx(domeCx, cupolaY - 26, u.gold[4]);

    // Grand Carved Limestone Conservatory Entrance Portico + Glowing Glass Doors
    surf.fillRect(domeCx - 15, groundY - 24, 30, 3, u.ashlar[3]);
    surf.fillRect(domeCx - 16, groundY - 25, 32, 1, u.ashlar[4]);
    surf.fillRect(domeCx - 14, groundY - 22, 3, 21, u.ashlar[2]);
    surf.fillRect(domeCx + 11, groundY - 22, 3, 21, u.ashlar[2]);
    for (let dy = -18; dy <= 0; dy++) {
        const dw = dy < -10 ? Math.round(9 * Math.sqrt(Math.max(0, 1 - ((dy + 10) * (dy + 10)) / 64))) : 9;
        const doorY = groundY - 2 + dy;
        surf.blendRect(domeCx - dw, doorY, dw * 2, 1, 252, 208, 108, light ? 0.42 : 0.76);
        surf.setPx(domeCx - dw, doorY, u.iron[0]);
        surf.setPx(domeCx + dw - 1, doorY, u.iron[0]);
    }
    surf.fillRect(domeCx, groundY - 19, 1, 18, u.iron[1]);

    surf.fillRect(domeCx - totalHalfSpan - 1, groundY - plinthH, (totalHalfSpan + 1) * 2, plinthH, u.ashlar[1]);
    surf.fillRect(domeCx - totalHalfSpan - 2, groundY - plinthH, (totalHalfSpan + 2) * 2, 2, u.ashlar[4]);
    surf.blendRect(domeCx - 9, groundY - plinthH, 18, plinthH, 245, 198, 98, light ? 0.24 : 0.56);
    surf.fillRect(domeCx - 13, groundY - 2, 26, 2, u.ashlar[3]);
    [-19, 19].forEach((uxOff, uIdx) => {
        const ux = domeCx + uxOff;
        surf.fillRect(ux - 2, groundY - 5, 5, 5, u.ashlar[2]);
        surf.fillRect(ux - 3, groundY - 6, 7, 1, u.ashlar[4]);
        botPaintOrganicCanopy(surf, ux, groundY - 9, 4, 4, u.foliage, 920 + uIdx * 11, 0.08, [u.rose[3], u.roseBlush[4]], snowRamp);
    });

    // -------------------------------------------------------------------------
    // LAYER 3: SEAMLESS 3-LAYER BEZIER HERO TREES WITH LUSH CLIMBING VINES
    // -------------------------------------------------------------------------
    // LEFT: Grand Ancient Spreading Wisteria Tree
    const wBaseX = Math.round(width * 0.056);
    const wFootY = groundY + 2;
    const wForkX = Math.round(width * 0.068);
    const wForkY = Math.round(height * 0.375);
    const wBackRamp = [u.foliage[0], u.foliage[1], u.foliage[2]];

    // 3A. Back shadowed foliage volume behind upper limbs
    [
        { x: Math.round(width * 0.048), y: Math.round(height * 0.245), rx: 32, ry: 17, seed: 681 },
        { x: Math.round(width * 0.125), y: Math.round(height * 0.195), rx: 38, ry: 19, seed: 691 },
        { x: Math.round(width * 0.198), y: Math.round(height * 0.240), rx: 34, ry: 16, seed: 703 },
    ].forEach((bc) => {
        botPaintOrganicCanopy(surf, bc.x, bc.y, bc.rx, bc.ry, wBackRamp, bc.seed, 0.10, null, null);
    });

    // 3B. Grounded flared buttress roots + organic S-curved trunk + tangent-matched curved boughs
    surf.blendRect(wBaseX - 20, wFootY - 1, 42, 3, 4, 8, 14, 0.48);
    botPaintBezierLimb(surf, wBaseX - 3, wFootY - 14, wBaseX - 8, wFootY - 4, wBaseX - 15, wFootY + 1, 5.2, 2.2, u.bark, u.moss, false, 11);
    botPaintBezierLimb(surf, wBaseX + 4, wFootY - 15, wBaseX + 10, wFootY - 4, wBaseX + 17, wFootY + 1, 5.0, 2.0, u.bark, u.moss, false, 19);
    // Main trunk rising with organic gnarled S-lean from earth to primary fork
    botPaintBezierLimb(surf, wBaseX, wFootY, wBaseX + 13, Math.round(groundY - (groundY - wForkY) * 0.48), wForkX, wForkY, 8.8, 5.5, u.bark, u.moss, false, 23);

    // Lush Detailed Twining Wisteria Vine spiraling up left trunk with leaves & mini lavender blossoms!
    const wTrunkSpan = Math.max(1, wFootY - wForkY);
    for (let vy = 8; vy < wTrunkSpan - 4; vy++) {
        const t = vy / wTrunkSpan;
        const inv = 1 - t;
        const trunkX = inv * inv * wBaseX + 2 * inv * t * (wBaseX + 13) + t * t * wForkX;
        const wave = Math.sin(t * Math.PI * 3.4);
        const vineX = Math.round(trunkX + wave * (6.2 - t * 1.8));
        const vineY = wFootY - vy;
        // Woody braided vine stem
        surf.setPx(vineX, vineY, u.bark[0]);
        surf.setPx(vineX + (wave >= 0 ? -1 : 1), vineY, u.foliage[1]);
        // Staggered lush emerald leaf clusters wrapping the vine
        if (vy % 4 === 0) {
            const side = wave >= 0 ? 1 : -1;
            surf.fillRect(vineX + side, vineY - 1, 3 * side, 2, u.foliage[2]);
            surf.setPx(vineX + side * 2, vineY - 1, u.foliage[4]);
            surf.setPx(vineX, vineY, u.foliage[3]);
        }
        // Dainty dangling lavender wisteria blossom sprigs peeking off outer loops!
        if (vy % 13 === 5 && Math.abs(wave) > 0.55) {
            const side = wave >= 0 ? 1 : -1;
            const bx = vineX + side * 3;
            surf.fillRect(bx, vineY, 2, 2, u.wisteria[2]);
            surf.setPx(bx, vineY + 1, u.wisteria[4]);
            surf.setPx(bx + side, vineY + 2, u.wisteria[3]);
            surf.setPx(bx, vineY + 3, u.wisteria[5]);
        }
    }

    // Unbroken central crown leader continuing seamlessly out of trunk (zero flat cut!)
    botPaintBezierLimb(surf, wForkX, wForkY + 2, Math.round(width * 0.088), Math.round(height * 0.26), Math.round(width * 0.122), Math.round(height * 0.165), 5.2, 1.3, u.bark, u.moss, false, 31);
    // Sweeping right overarching wisteria trellis limb + secondary crown branch
    botPaintBezierLimb(surf, wForkX + 1, wForkY + 10, Math.round(width * 0.135), Math.round(height * 0.265), Math.round(width * 0.236), Math.round(height * 0.242), 4.6, 1.2, u.bark, u.moss, false, 37);
    botPaintBezierLimb(surf, Math.round(width * 0.138), Math.round(height * 0.278), Math.round(width * 0.172), Math.round(height * 0.225), Math.round(width * 0.198), Math.round(height * 0.188), 2.5, 0.9, u.bark, u.moss, false, 41);
    // Sweeping left overhanging bough + upper fork
    botPaintBezierLimb(surf, wForkX - 2, wForkY + 5, Math.round(width * 0.038), Math.round(height * 0.270), Math.round(width * 0.012), Math.round(height * 0.215), 4.1, 1.2, u.bark, u.moss, false, 43);
    botPaintBezierLimb(surf, Math.round(width * 0.042), Math.round(height * 0.285), Math.round(width * 0.055), Math.round(height * 0.220), Math.round(width * 0.068), Math.round(height * 0.175), 2.2, 0.9, u.bark, u.moss, false, 47);

    // 3C. Front sunlit billowing leaf dome partially wrapping & hiding the upper branch forks
    [
        { x: Math.round(width * 0.042), y: Math.round(height * 0.215), rx: 32, ry: 16, seed: 711 },
        { x: Math.round(width * 0.120), y: Math.round(height * 0.155), rx: 40, ry: 18, seed: 727 },
        { x: Math.round(width * 0.196), y: Math.round(height * 0.218), rx: 35, ry: 15, seed: 739 },
        { x: Math.round(width * 0.095), y: Math.round(height * 0.242), rx: 30, ry: 13, seed: 751 },
        { x: Math.round(width * 0.155), y: Math.round(height * 0.246), rx: 28, ry: 12, seed: 769 },
    ].forEach((wc) => {
        botPaintOrganicCanopy(surf, wc.x, wc.y, wc.rx, wc.ry, u.foliage, wc.seed, 0.13, [u.wisteria[3], u.wisteria[4]], snowRamp);
    });

    // RIGHT: Graceful Leaning Weeping Ornamental Sakura / Cherry Tree at x = 93.5% (Clear of Archway!)
    const chBaseX = lm.cherryX;
    const chFootY = groundY + 2;
    const chForkX = Math.round(width * 0.900);
    const chForkY = Math.round(height * 0.390);
    const chBackRamp = [u.cherry[0], u.cherry[1], u.cherry[2]];

    // 3A. Back shadowed rose-sakura blossom mass behind upper branches & fork
    [
        { x: Math.round(width * 0.808), y: Math.round(height * 0.295), rx: 32, ry: 16, seed: 787 },
        { x: Math.round(width * 0.880), y: Math.round(height * 0.215), rx: 42, ry: 21, seed: 797 },
        { x: Math.round(width * 0.952), y: Math.round(height * 0.260), rx: 34, ry: 17, seed: 809 },
        { x: Math.round(width * 0.896), y: Math.round(height * 0.295), rx: 28, ry: 14, seed: 815 },
    ].forEach((bc) => {
        botPaintOrganicCanopy(surf, bc.x, bc.y, bc.rx, bc.ry, chBackRamp, bc.seed, 0.10, null, null);
    });

    // 3B. Grounded flared cherry roots + smooth gracefully leaning trunk + curved weeping boughs
    surf.blendRect(chBaseX - 18, chFootY - 1, 36, 3, 4, 8, 14, 0.45);
    botPaintBezierLimb(surf, chBaseX - 2, chFootY - 12, chBaseX - 7, chFootY - 3, chBaseX - 13, chFootY + 1, 4.2, 1.8, u.cherryBark, null, true, 53);
    botPaintBezierLimb(surf, chBaseX + 3, chFootY - 12, chBaseX + 7, chFootY - 3, chBaseX + 12, chFootY + 1, 4.0, 1.7, u.cherryBark, null, true, 59);
    // Main leaning mahogany cherry trunk curving smoothly into graceful arc
    botPaintBezierLimb(surf, chBaseX, chFootY, chBaseX - 12, Math.round(groundY - (groundY - chForkY) * 0.48), chForkX, chForkY, 6.8, 4.3, u.cherryBark, null, true, 61);

    // Exquisite Climbing Flowering Rambling Rose / Jasmine Vine coiling up the Right Cherry Bark!
    const chTrunkSpan = Math.max(1, chFootY - chForkY);
    for (let vy = 7; vy < chTrunkSpan - 4; vy++) {
        const t = vy / chTrunkSpan;
        const inv = 1 - t;
        const trunkX = inv * inv * chBaseX + 2 * inv * t * (chBaseX - 12) + t * t * chForkX;
        const wave = Math.sin(t * Math.PI * 3.6 + 0.8);
        const vx = Math.round(trunkX + wave * (5.2 - t * 1.4));
        const vineY = chFootY - vy;
        surf.setPx(vx, vineY, u.foliage[0]);
        surf.setPx(vx + (wave >= 0 ? -1 : 1), vineY, u.foliage[2]);
        // Lush dark-jade heart leaves hugging the cherry bark
        if (vy % 4 === 0) {
            const side = wave >= 0 ? 1 : -1;
            surf.fillRect(vx + side, vineY - 1, 3 * side, 2, u.foliage[2]);
            surf.setPx(vx + side * 2, vineY - 1, u.foliage[3]);
            surf.setPx(vx, vineY, u.foliage[4]);
        }
        // Luminous blush-pink & cream climbing rosebud/jasmine blooms along the vine!
        if (vy % 9 === 3) {
            const side = wave >= 0 ? 1 : -1;
            const bx = vx + side * 2;
            const useIvory = (vy % 18 === 3);
            surf.fillRect(bx - 1, vineY - 1, 3, 2, useIvory ? u.roseBlush[3] : u.rose[2]);
            surf.setPx(bx, vineY - 1, useIvory ? u.cherry[5] : u.rose[4]);
            surf.setPx(bx + side, vineY, useIvory ? u.cherry[4] : u.rose[5]);
        }
    }

    // Unbroken central sakura leader continuing straight up into main blossom dome
    botPaintBezierLimb(surf, chForkX, chForkY + 2, Math.round(width * 0.888), Math.round(height * 0.285), Math.round(width * 0.875), Math.round(height * 0.180), 4.1, 1.1, u.cherryBark, null, true, 67);
    // Sweeping left weeping sakura limb + upward twin blossom fork
    botPaintBezierLimb(surf, chForkX - 1, chForkY + 8, Math.round(width * 0.846), Math.round(height * 0.295), Math.round(width * 0.785), Math.round(height * 0.278), 3.6, 1.0, u.cherryBark, null, true, 71);
    botPaintBezierLimb(surf, Math.round(width * 0.855), Math.round(height * 0.312), Math.round(width * 0.838), Math.round(height * 0.255), Math.round(width * 0.822), Math.round(height * 0.215), 2.2, 0.9, u.cherryBark, null, true, 73);
    // Right overhanging cherry bough curving smoothly toward frame edge
    botPaintBezierLimb(surf, chForkX + 2, chForkY + 3, Math.round(width * 0.942), Math.round(height * 0.295), Math.round(width * 0.980), Math.round(height * 0.242), 3.1, 1.0, u.cherryBark, null, true, 79);

    // 3C. Front billowing sunlit sakura blossom crown wrapping the upper forks naturally
    [
        { x: Math.round(width * 0.805), y: Math.round(height * 0.285), rx: 32, ry: 15, seed: 811 },
        { x: Math.round(width * 0.878), y: Math.round(height * 0.192), rx: 41, ry: 19, seed: 823 },
        { x: Math.round(width * 0.952), y: Math.round(height * 0.248), rx: 34, ry: 16, seed: 839 },
        { x: Math.round(width * 0.848), y: Math.round(height * 0.248), rx: 33, ry: 15, seed: 853 },
        { x: Math.round(width * 0.914), y: Math.round(height * 0.272), rx: 30, ry: 14, seed: 863 },
    ].forEach((cc) => {
        botPaintOrganicCanopy(surf, cc.x, cc.y, cc.rx, cc.ry, u.cherry, cc.seed, 0.11, [u.cherry[5], u.foliage[3]], snowRamp);
    });

    // -------------------------------------------------------------------------
    // LAYER 4: SCULPTED BAROQUE 3-TIER FOUNTAIN, LAMP POST & ROSE ARCHWAY
    // -------------------------------------------------------------------------
    const fx = lm.fountainX;
    const fy = groundY + 2;
    // Wide stepped octagonal carved limestone basin & plinth
    surf.blendRect(fx - 23, fy, 47, 4, 4, 8, 14, 0.46);
    surf.fillRect(fx - 22, fy - 2, 45, 3, u.ashlar[0]);
    surf.fillRect(fx - 21, fy - 3, 43, 2, u.ashlar[2]);
    surf.fillRect(fx - 19, fy - 9, 39, 6, u.ashlar[1]);
    surf.fillRect(fx - 18, fy - 9, 13, 6, u.ashlar[3]);
    // Recessed carved stone panels along basin front wall
    for (let px = -14; px <= 10; px += 8) {
        surf.fillRect(fx + px, fy - 8, 5, 4, u.ashlar[0]);
        surf.fillRect(fx + px + 1, fy - 7, 3, 2, px < 0 ? u.ashlar[2] : u.ashlar[1]);
    }
    // Molded coping rim + glistening basin water pool
    surf.fillRect(fx - 21, fy - 11, 43, 2, u.ashlar[4]);
    surf.fillRect(fx - 20, fy - 10, 41, 1, u.ashlar[2]);
    surf.fillRect(fx - 17, fy - 11, 35, 1, u.water[2]);
    surf.fillRect(fx - 13, fy - 11, 27, 1, u.water[3]);
    // Fluted sculpted baroque central pedestal
    surf.fillRect(fx - 8, fy - 13, 17, 2, u.ashlar[2]);
    surf.fillRect(fx - 7, fy - 14, 15, 1, u.ashlar[4]);
    surf.fillRect(fx - 5, fy - 24, 11, 10, u.ashlar[1]);
    surf.fillRect(fx - 4, fy - 24, 3, 10, u.ashlar[3]);
    surf.fillRect(fx - 1, fy - 24, 1, 10, u.ashlar[0]);
    surf.fillRect(fx + 2, fy - 24, 1, 10, u.ashlar[0]);
    surf.fillRect(fx + 4, fy - 24, 2, 10, u.ashlar[0]);
    // Graceful scalloped curved middle bowl
    surf.fillRect(fx - 10, fy - 25, 21, 2, u.ashlar[0]);
    surf.fillRect(fx - 13, fy - 27, 27, 3, u.ashlar[1]);
    surf.fillRect(fx - 12, fy - 27, 10, 2, u.ashlar[3]);
    surf.fillRect(fx - 16, fy - 29, 33, 2, u.ashlar[4]);
    surf.fillRect(fx - 13, fy - 29, 27, 1, u.water[3]);
    // Delicate upper sculpted tier & carved lotus urn finial spout
    surf.fillRect(fx - 4, fy - 35, 9, 6, u.ashlar[1]);
    surf.fillRect(fx - 3, fy - 35, 3, 6, u.ashlar[4]);
    surf.fillRect(fx - 8, fy - 37, 17, 2, u.ashlar[3]);
    surf.fillRect(fx - 7, fy - 37, 15, 1, u.water[3]);
    surf.fillRect(fx - 3, fy - 40, 7, 3, u.ashlar[2]);
    surf.fillRect(fx - 2, fy - 41, 5, 2, u.ashlar[4]);
    // Natural damp moss pockets hugging the stone basin
    surf.fillRect(fx - 18, fy - 6, 4, 2, u.moss[2]);
    surf.setPx(fx - 17, fy - 7, u.moss[3]);
    surf.fillRect(fx + 11, fy - 7, 5, 2, u.moss[2]);
    surf.fillRect(fx - 12, fy - 26, 3, 1, u.moss[2]);
    if (isSnowy) {
        surf.fillRect(fx - 20, fy - 12, 41, 1, u.snow[2]);
        surf.fillRect(fx - 15, fy - 30, 31, 1, u.snow[3]);
        surf.fillRect(fx - 7, fy - 38, 15, 1, u.snow[3]);
    }

    const lpx = lm.lampPostX;
    const lpy = groundY + 1;
    surf.fillRect(lpx - 3, lpy - 4, 7, 5, u.iron[0]);
    surf.fillRect(lpx - 2, lpy - 5, 5, 5, u.iron[2]);
    surf.fillRect(lpx - 1, lpy - 32, 3, 28, u.iron[1]);
    surf.fillRect(lpx - 1, lpy - 32, 1, 28, u.iron[3]);
    surf.fillRect(lpx - 4, lpy - 33, 9, 2, u.iron[2]);

    const gx = lm.archLeftX;
    const archSpan = lm.archRightX - lm.archLeftX;
    const archTopY = groundY + 2 - 42;
    [gx, lm.archRightX].forEach((px, pIdx) => {
        surf.blendRect(px - 2, groundY + 1, 11, 3, 4, 8, 14, 0.42);
        surf.fillRect(px - 2, groundY - 3, 11, 6, u.ashlar[0]);
        surf.fillRect(px - 1, groundY - 3, 9, 5, u.ashlar[2]);
        surf.fillRect(px, archTopY, 7, groundY - archTopY - 2, u.ashlar[2]);
        surf.fillRect(px, archTopY, 2, groundY - archTopY - 2, u.ashlar[4]);
        surf.fillRect(px + 5, archTopY, 2, groundY - archTopY - 2, u.ashlar[0]);
        for (let sy = archTopY + 6; sy < groundY - 3; sy += 7) {
            surf.fillRect(px, sy, 7, 1, u.ashlar[0]);
        }
        surf.fillRect(px - 1, archTopY - 2, 9, 2, u.ashlar[4]);
        surf.fillRect(px + (pIdx === 0 ? 1 : 4), groundY - 4, 3, 2, u.moss[2]);
    });
    const archCx = gx + Math.round(archSpan * 0.5) + 3;
    for (let a = 0; a <= 180; a += 2) {
        const rad = (a * Math.PI) / 180;
        for (let r = 12; r <= 18; r++) {
            const ax = Math.round(archCx + Math.cos(rad) * r);
            const ay = Math.round(archTopY - Math.sin(rad) * (r * 0.84));
            surf.fillRect(ax, ay, 2, 2, r >= 17 ? u.ashlar[4] : (r <= 13 ? u.ashlar[0] : u.ashlar[2]));
        }
    }
    surf.fillRect(archCx - 2, archTopY - 17, 5, 5, u.ashlar[4]);
    if (isSnowy) surf.fillRect(archCx - 11, archTopY - 16, 22, 2, u.snow[2]);

    [gx + 3, lm.archRightX + 3].forEach((stemX, sIdx) => {
        for (let vy = groundY + 1; vy >= archTopY - 2; vy--) {
            const vx = stemX + Math.round(Math.sin(vy * 0.22 + sIdx * 1.9) * 1.6);
            surf.setPx(vx, vy, u.foliage[1]);
            if (vy % 4 === 0) {
                const lSide = (vy % 8 === 0) ? -2 : 1;
                surf.fillRect(vx + lSide, vy, 3, 2, u.foliage[2]);
                surf.fillRect(vx + lSide, vy, 2, 1, u.foliage[3]);
            }
            if (vy % 7 === 0 && vy < groundY - 4) {
                const rSide = (vy % 14 === 0) ? 1 : -2;
                const rRamp = sIdx === 0 ? u.rose : u.roseBlush;
                surf.fillRect(vx + rSide - 1, vy - 1, 3, 3, rRamp[1]);
                surf.fillRect(vx + rSide, vy - 1, 2, 2, rRamp[3]);
                surf.setPx(vx + rSide, vy - 1, rRamp[4]);
            }
        }
    });
    for (let a = 22; a <= 158; a += 9) {
        const rad = (a * Math.PI) / 180;
        const vx = Math.round(archCx + Math.cos(rad) * 15);
        const vy = Math.round(archTopY - Math.sin(rad) * 12.5);
        surf.fillRect(vx - 1, vy, 3, 2, u.foliage[2]);
        if (a % 18 === 4) {
            surf.fillRect(vx - 1, vy - 1, 3, 3, u.rose[2]);
            surf.fillRect(vx, vy - 1, 2, 2, u.rose[4]);
            surf.setPx(vx, vy - 1, u.rose[5]);
        }
    }

    // -------------------------------------------------------------------------
    // LAYER 5: NATURAL VARIABLE-WIDTH RUNNING-BOND ASHLAR WALL & REFLECTING RILL
    // -------------------------------------------------------------------------
    const copingY = groundY + 4;
    const courseH = 6;
    const widthPattern = [11, 17, 13, 19, 12, 16, 14, 18];

    // Precompute non-repeating running-bond course seams per vertical course
    const wallStartY = copingY + 4;
    const wallH = Math.max(0, waterlineY - wallStartY);
    const numCourses = Math.ceil(wallH / courseH) + 1;
    const courseJoints = [];
    for (let c = 0; c < numCourses; c++) {
        const joints = new Uint8Array(width);
        let curX = (c * 7) % 13;
        let idx = c % widthPattern.length;
        while (curX < width) {
            joints[curX] = 1;
            curX += widthPattern[idx % widthPattern.length];
            idx++;
        }
        courseJoints.push(joints);
    }

    for (let x = 0; x < width; x++) {
        const mossN = botFastFbm(x * 0.22, groundY * 0.18);
        surf.fillRect(x, groundY, 1, 4, u.moss[1]);
        surf.fillRect(x, groundY, 1, 2, mossN > 0.50 ? u.moss[3] : u.moss[2]);
        if (mossN > 0.64) surf.fillRect(x, groundY - 1, 2, 1, u.moss[4]);
        if (isSnowy && mossN > 0.34) {
            surf.fillRect(x, groundY, 1, 2, mossN > 0.56 ? u.snow[3] : u.snow[2]);
        }

        // Coping stone ledge broken irregularly by overhanging moss & subtle shade
        const copeShade = mossN > 0.52 ? u.ashlar[3] : u.ashlar[4];
        surf.fillRect(x, copingY, 1, 1, isSnowy ? u.snow[3] : copeShade);
        surf.fillRect(x, copingY + 1, 1, 2, u.ashlar[2]);
        surf.setPx(x, copingY + 3, u.ashlar[0]);
        if (mossN > 0.58 && hash2i(x, 709) > 0.42) {
            surf.fillRect(x, copingY, 1, 2, u.moss[2]);
            surf.setPx(x, copingY, u.moss[3]);
        }

        for (let wy = wallStartY; wy < waterlineY; wy++) {
            const relY = wy - wallStartY;
            const course = Math.floor(relY / courseH);
            const inCourseY = relY % courseH;
            const isJointH = inCourseY === 0;
            const isJointV = courseJoints[course]?.[x] === 1;
            if (isJointH || isJointV) {
                const mossJoint = hash2i(x * 7, course * 17) > 0.72 && wy > wallStartY + 2;
                surf.setPx(x, wy, mossJoint ? u.moss[1] : u.ashlar[0]);
            } else {
                const seedMix = botRandInt(Math.floor(x / 8), course, 3);
                let col = u.ashlar[seedMix === 0 ? 1 : (seedMix === 1 ? 2 : 3)];
                if (inCourseY === 1 || (x > 0 && courseJoints[course]?.[x - 1] === 1)) col = u.ashlar[3];
                if (inCourseY === courseH - 1 || (x + 1 < width && courseJoints[course]?.[x + 1] === 1)) col = u.ashlar[1];
                if (hash2i(x * 0.6, wy * 0.6) > 0.88) col = u.ashlar[2];
                surf.setPx(x, wy, col);
            }
        }

        surf.fillRect(x, waterlineY - 2, 1, 2, u.moss[0]);

        for (let wy = waterlineY; wy < height; wy++) {
            const depth = (wy - waterlineY) / Math.max(1, height - waterlineY);
            const wi = depth < 0.25 ? 3 : (depth < 0.55 ? 2 : (depth < 0.85 ? 1 : 0));
            surf.setPx(x, wy, u.water[wi]);
        }
    }

    // Carved Vertical Buttress Pilasters & Trailing Ivy Clusters
    for (let px = 54; px < width - 40; px += 108) {
        const totalWallH = Math.max(4, waterlineY - copingY);
        surf.fillRect(px - 3, copingY, 7, totalWallH, u.ashlar[1]);
        surf.fillRect(px - 2, copingY, 3, totalWallH, u.ashlar[3]);
        surf.fillRect(px + 3, copingY + 1, 1, totalWallH - 1, u.ashlar[0]);
        surf.fillRect(px - 4, copingY, 9, 3, u.ashlar[4]);
        for (let ivy = 0; ivy < Math.min(9, totalWallH - 2); ivy++) {
            const ix = px + 4 + Math.round(Math.sin(ivy * 0.8) * 1);
            surf.setPx(ix, copingY + 2 + ivy, u.foliage[2]);
            if ((ivy & 1) === 0) surf.setPx(ix + 1, copingY + 2 + ivy, u.foliage[3]);
        }
    }

    // Flagstone Promenade Stones Leading From Conservatory Portico
    for (let i = 0; i < 20; i++) {
        const prog = i / 19;
        const px = Math.round(domeCx + (prog - 0.5) * Math.min(200, width * 0.36));
        const sw = 3 + (i % 3);
        surf.blendRect(px - sw - 1, groundY + 2, (sw + 1) * 2, 2, 4, 8, 14, 0.30);
        surf.fillRect(px - sw, groundY + 1, sw * 2, 2, u.ashlar[1]);
        surf.fillRect(px - sw + 1, groundY + 1, sw * 2 - 2, 1, isSnowy ? u.snow[2] : u.ashlar[4]);
    }

    const baked = surf.toCanvas();
    botLruSet(botStaticSceneCache, cacheKey, baked, 10);
    sCtx.drawImage(baked, 0, 0);
}

// ============================================================================
// BÖLÜM BAŞI: PAINTERLY ÇOK BİÇİMLİ BULUTLAR & DİNAMİK ATMOSFER
// ============================================================================

const botCloudSpriteCache = new Map();

function getBotCloudSprite(variant, light, mode) {
    const key = `v5|${variant}|${light ? 1 : 0}|${mode}`;
    const existing = botLruGet(botCloudSpriteCache, key);
    if (existing) return existing;

    const shapes = [
        // 0: Wide serene painterly cumulus massif
        { w: 128, h: 34, puffs: [[0.18, 0.68, 0.14], [0.34, 0.50, 0.18], [0.54, 0.38, 0.22], [0.74, 0.54, 0.17], [0.87, 0.70, 0.12]] },
        // 1: Billowing multi-crest soft alto-cumulus (organic undulating silhouette, never flat bar!)
        { w: 136, h: 30, puffs: [[0.16, 0.68, 0.13], [0.34, 0.48, 0.18], [0.54, 0.40, 0.20], [0.72, 0.56, 0.16], [0.87, 0.70, 0.12]] },
        // 2: Asymmetric high billowing summer bank
        { w: 108, h: 36, puffs: [[0.24, 0.66, 0.16], [0.46, 0.42, 0.24], [0.68, 0.54, 0.19], [0.84, 0.72, 0.13]] },
        // 3: Delicate slender billowing cloudlet
        { w: 92, h: 24, puffs: [[0.22, 0.64, 0.15], [0.46, 0.44, 0.20], [0.68, 0.56, 0.16], [0.85, 0.68, 0.11]] },
    ];
    const cfg = shapes[variant % shapes.length];
    const surf = createBotSurface(cfg.w, cfg.h);

    // Bright sunlit ivory clouds for Day clear/partly/overcast; dark slate strictly for rain!
    let pal = ['#a2bad1', '#cadceb', '#eef5fb', '#fffef7'];
    if (!light) {
        pal = mode === 'rain' ? ['#0c1526', '#16243b', '#233652', '#344c6b'] : ['#111e33', '#1c2e4a', '#2b4263', '#44638c'];
    } else if (mode === 'rain') {
        pal = ['#4d6073', '#697f94', '#8ea3b8', '#b8c8d6'];
    } else if (mode === 'overcast') {
        pal = ['#8ba1b5', '#b0c2d4', '#d7e3ee', '#f5f9fc'];
    } else if (mode === 'snow') {
        pal = ['#788ca0', '#9eb1c4', '#cad7e3', '#eef4fa'];
    }
    const uPal = pal.map((hex) => botHexToU32(hex));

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
            const n = botFastNoise(x * 0.18 + variant * 13, y * 0.22);
            if (cov + (n - 0.5) * 0.26 < 0.22) continue;
            const flatFade = y > cfg.h * 0.76 ? -0.45 : 0;
            const shade = 0.48 + topLit * 0.48 + flatFade + (botBayer(x, y) - 0.5) * 0.22;
            const idx = Math.max(0, Math.min(3, Math.floor(shade * 4)));
            surf.setPx(x, y, uPal[idx]);
        }
    }

    const baked = surf.toCanvas();
    botLruSet(botCloudSpriteCache, key, baked, 24);
    return baked;
}

export function drawBotanicalCloudscape(time) {
    const mode = getBotanicalWeatherMode();
    const light = isLightMode;
    const count = mode === 'clear' ? 2 : (mode === 'partly' ? 4 : 5);
    const live = getLiveWeatherState();
    const windVal = live?.active ? (live.wind || 8) : 8;
    const windSpeed = 0.0022 + Math.min(0.010, windVal * 0.00024);

    const offsets = [0.05, 0.26, 0.72, 0.89, 0.16];
    const heights = [12, 30, 10, 26, 40];
    for (let i = 0; i < count; i++) {
        const sp = getBotCloudSprite(i, light, mode);
        const span = pw + sp.width + 64;
        const speed = windSpeed * (0.7 + (i % 3) * 0.2);
        const cx = Math.round(((offsets[i % offsets.length] * span + time * speed) % span) - sp.width);
        const cy = heights[i % heights.length];
        // Softly veil clouds gliding past the sunlit center disc so they never bump starkly into the sun
        const sunDx = Math.abs((cx + sp.width * 0.5) - pw * 0.50);
        const nearSun = light && mode !== 'rain' && sunDx < 64 && cy < 42;
        if (nearSun) ctx.globalAlpha = 0.42 + (sunDx / 64) * 0.46;
        ctx.drawImage(sp, cx, cy);
        if (nearSun) ctx.globalAlpha = 1;
    }
}

export function drawBotanicalDynamicAtmosphere(time) {
    const light = isLightMode;
    const mode = getBotanicalWeatherMode();
    const pal = getBotanicalPalette(light);
    const lm = getBotanicalLandmarks(pw, ph);
    const groundY = getGroundY(lm.domeCx, 'botanical', pw, ph);
    const isNightOrWet = !light || mode === 'rain' || mode === 'overcast';

    if (light && (mode === 'clear' || mode === 'partly')) {
        const beamBaseX = lm.domeCx - 38;
        const beamTopY = groundY - 72;
        for (let b = 0; b < 3; b++) {
            const sway = Math.sin(time * 0.0008 + b * 1.4) * 3;
            const bx = beamBaseX + b * 24 + sway;
            for (let step = 0; step < 58; step += 2) {
                pRect(bx + step * 0.34, beamTopY + step, 6 - Math.floor(step / 26), 2, 'rgba(255, 250, 224, 0.036)');
            }
        }
    } else if (mode === 'rain') {
        for (let g = 0; g < 6; g++) {
            const phs = ((time * 0.004 + g * 0.31) % 1);
            if (phs < 0.35) {
                const rx = lm.domeCx - 52 + (g * 20);
                const ry = groundY - 56 + (g % 3) * 8;
                pRect(rx, ry, 2, 1, 'rgba(218, 240, 255, 0.65)');
            }
        }
    }

    // -------------------------------------------------------------------------
    // ENCHANTED NIGHT & DUSK CONSERVATORY INTERIOR CHANDELIERS + GARDEN LIGHTING
    // -------------------------------------------------------------------------
    const domeRx = Math.min(82, Math.round(pw * 0.155));
    const wingSpan = Math.min(64, Math.round(pw * 0.115));
    const domeSpringY = groundY - 8 - 26;
    const [lr, lg, lb] = pal.lanternRgb;

    // Helper: Soft stepped circular/elliptical pixel-art halo (zero square box edges!)
    const drawSoftGlow = (cx, cy, rx, ry, rCol, gCol, bCol, maxAlpha) => {
        if (maxAlpha <= 0.004) return;
        const layers = [
            { f: 1.00, a: maxAlpha * 0.28 },
            { f: 0.72, a: maxAlpha * 0.42 },
            { f: 0.44, a: maxAlpha * 0.65 },
        ];
        for (let i = 0; i < layers.length; i++) {
            const l = layers[i];
            const lw = Math.max(2, Math.round(rx * l.f));
            const lh = Math.max(2, Math.round(ry * l.f));
            const col = `rgba(${rCol}, ${gCol}, ${bCol}, ${l.a.toFixed(3)})`;
            // 3-band chamfered octagon approximation for silky circular pixel aura
            pRect(cx - lw, cy - Math.round(lh * 0.55), lw * 2 + 1, Math.round(lh * 1.1) + 1, col);
            pRect(cx - Math.round(lw * 0.72), cy - Math.round(lh * 0.85), Math.round(lw * 1.44) + 1, Math.round(lh * 1.7) + 1, col);
            pRect(cx - Math.round(lw * 0.45), cy - lh, Math.round(lw * 0.90) + 1, lh * 2 + 1, col);
        }
    };

    if (isNightOrWet) {
        const chPulse = 0.88 + 0.12 * Math.sin(time * 0.0052);
        const warmScale = !light ? 1.0 : 0.42;

        // 1. Central Dome Hanging Victorian Brass Chandelier + 2 Wing Pendant Globes!
        const chandeliers = [
            { x: lm.domeCx, y: domeSpringY - 22, chainTop: domeSpringY - 46, rx: 22, ry: 15, major: true },
            { x: Math.round(lm.domeCx - domeRx - wingSpan * 0.50), y: groundY - 31, chainTop: groundY - 41, rx: 13, ry: 9, major: false },
            { x: Math.round(lm.domeCx + domeRx + wingSpan * 0.50), y: groundY - 31, chainTop: groundY - 41, rx: 13, ry: 9, major: false },
        ];
        chandeliers.forEach((ch, idx) => {
            const p = 0.90 + 0.10 * Math.sin(time * 0.006 + idx * 1.9);
            pRect(ch.x, ch.chainTop, 1, Math.max(2, ch.y - ch.chainTop), 'rgba(220, 195, 130, 0.45)');
            drawSoftGlow(ch.x, ch.y, ch.rx, ch.ry, lr, lg, lb, 0.24 * p * warmScale);
            if (ch.major) {
                pRect(ch.x - 5, ch.y, 11, 1, pal.gold[2]);
                [-4, 0, 4].forEach((bx) => {
                    pRect(ch.x + bx, ch.y - 1, 1, 2, '#fef08a');
                    pRect(ch.x + bx, ch.y - 2, 1, 1, '#ffffff');
                });
            } else {
                pRect(ch.x - 1, ch.y - 1, 3, 3, '#fde68a');
                pRect(ch.x, ch.y, 1, 1, '#ffffff');
            }
        });

        // 2. Warm Golden Doorway Spill & Conservatory Flanking Urn Bollard Accents
        drawSoftGlow(lm.domeCx, groundY - 8, 16, 12, lr, lg, lb, 0.22 * chPulse * warmScale);
        [-19, 19].forEach((uOff) => {
            const bx = lm.domeCx + uOff;
            drawSoftGlow(bx, groundY - 3, 5, 4, lr, lg, lb, 0.20 * warmScale);
            pRect(bx, groundY - 3, 1, 1, '#fef08a');
        });

        // 3. Delicate Twinkling Champagne Fairy String Lights Woven Along the Climbing Rose Archway!
        const archCx = lm.archLeftX + Math.round((lm.archRightX - lm.archLeftX) * 0.5) + 3;
        const archTopY = groundY + 2 - 42;
        for (let a = 15; a <= 165; a += 18) {
            const rad = (a * Math.PI) / 180;
            const lx = Math.round(archCx + Math.cos(rad) * 15);
            const ly = Math.round(archTopY - Math.sin(rad) * 12.6);
            const tw = 0.55 + 0.45 * Math.sin(time * 0.0055 + a * 0.19);
            pRect(lx - 1, ly - 1, 3, 3, `rgba(255, 224, 146, ${(0.22 * tw * warmScale).toFixed(2)})`);
            pRect(lx, ly, 1, 1, tw > 0.72 ? '#fffbeb' : '#fde68a');
        }
        // Soft column fairy accents down rose arch pillars
        [lm.archLeftX + 3, lm.archRightX + 3].forEach((colX, cIdx) => {
            for (let sy = 8; sy <= 32; sy += 12) {
                const tw = 0.55 + 0.45 * Math.sin(time * 0.0048 + sy + cIdx * 2.1);
                pRect(colX - 1, groundY - sy - 1, 3, 3, `rgba(255, 224, 146, ${(0.18 * tw * warmScale).toFixed(2)})`);
                pRect(colX, groundY - sy, 1, 1, '#fef3c7');
            }
        });

        // 4. Subtle Cool-Aqua Fountain Basin Uplight Glow!
        const fxGlow = lm.fountainX;
        drawSoftGlow(fxGlow, groundY - 11, 16, 6, 148, 224, 248, 0.22 * chPulse * warmScale);
        drawSoftGlow(fxGlow, groundY - 27, 11, 5, 186, 236, 255, 0.18 * chPulse * warmScale);
    }

    // Left Hanging Wisteria Lantern + Right Ornate Victorian Lamp Post
    const sway = Math.round(Math.sin(time * 0.0018 + getBotanicalWind(lm.leftLanternX, time) * 0.3) * 1.2);
    pRect(lm.leftLanternX - 1, lm.leftLanternY, 3, 2, pal.iron[1]);
    for (let cy = 2; cy <= 7; cy++) {
        pRect(lm.leftLanternX + (cy > 4 ? sway : 0), lm.leftLanternY + cy, 1, 1, pal.iron[3]);
    }
    const lanPositions = [
        { x: lm.leftLanternX + sway, y: lm.leftLanternY + 7, idx: 0 },
        { x: lm.lampPostX, y: groundY - 39, idx: 1 },
    ];
    lanPositions.forEach((lp) => {
        if (isNightOrWet) {
            const pulse = 0.88 + 0.12 * Math.sin(time * 0.0072 + lp.idx * 1.7);
            const wScale = !light ? 1.0 : 0.50;
            drawSoftGlow(lp.x, lp.y + 3, 14, 11, lr, lg, lb, 0.32 * pulse * wScale);
            // Soft downward warm light cone cast by the Victorian streetlamp onto bench & flowers
            if (lp.idx === 1 && !light) {
                for (let cone = 0; cone < 28; cone += 3) {
                    const cw = 6 + Math.round(cone * 0.65);
                    pRect(lp.x - Math.floor(cw * 0.5), lp.y + 8 + cone, cw, 3, `rgba(${lr}, ${lg}, ${lb}, ${(0.060 * (1 - cone / 32) * pulse).toFixed(3)})`);
                }
            }
        }
        pRect(lp.x - 3, lp.y, 7, 1, pal.iron[1]);
        pRect(lp.x - 2, lp.y - 1, 5, 1, pal.iron[2]);
        pRect(lp.x, lp.y - 2, 1, 1, pal.gold[3]);
        pRect(lp.x - 2, lp.y + 1, 5, 5, isNightOrWet ? '#fde68a' : 'rgba(254, 249, 195, 0.72)');
        pRect(lp.x - 1, lp.y + 2, 3, 3, isNightOrWet ? '#ffffff' : '#fef9c3');
        pRect(lp.x - 2, lp.y + 1, 1, 5, pal.iron[0]);
        pRect(lp.x + 2, lp.y + 1, 1, 5, pal.iron[0]);
        pRect(lp.x - 3, lp.y + 6, 7, 1, pal.iron[1]);
    });

    // Animated Baroque 3-Tier Fountain Multi-Arc Water Plumes & Sparkling Curtains
    const fx = lm.fountainX;
    const fy = groundY + 2;
    const plumeH = 6 + Math.round(Math.sin(time * 0.0085) * 1.5);
    const jetBright = light ? '#f0f9ff' : '#e0f2fe';
    const jetMid = light ? '#bae6fd' : '#7dd3fc';
    const jetSoft = light ? 'rgba(186, 230, 253, 0.48)' : 'rgba(125, 211, 252, 0.34)';
    // Central rising frothy crown jet
    pRect(fx, fy - 41 - plumeH, 1, plumeH + 1, jetMid);
    pRect(fx - 1, fy - 41 - plumeH, 3, 1, jetBright);
    pRect(fx, fy - 42 - plumeH, 1, 1, '#ffffff');
    // Symmetrical parabolic arching water streams from top urn into upper & middle bowls
    [-1, 1].forEach((side) => {
        for (let d = 0; d < 4; d++) {
            const p = ((time * 0.0022 + d * 0.25) % 1);
            const arcX = Math.round(fx + side * (2 + p * 12));
            const arcY = Math.round(fy - 41 - Math.sin(p * Math.PI * 0.85) * 6 + p * p * 13);
            pRect(arcX, arcY, 1, 2, d % 2 === 0 ? jetBright : jetMid);
        }
        // Upper bowl cascading sheet into middle bowl
        const upX = fx + side * 6;
        const upDrop = fy - 37 + Math.floor((time * 0.020 + (side > 0 ? 4 : 0)) % 8);
        pRect(upX, fy - 37, 1, 8, jetSoft);
        pRect(upX, upDrop, 1, 2, jetBright);
        // Middle bowl twin shimmering water curtains pouring into wide lower basin
        [11, 14].forEach((cOff, cIdx) => {
            const cascadeX = fx + side * cOff;
            const cascadeY = fy - 28 + Math.floor((time * 0.024 + (side > 0 ? 5 : 0) + cIdx * 7) % 16);
            pRect(cascadeX, fy - 28, 1, 17, jetSoft);
            pRect(cascadeX, cascadeY, 1, 3, jetBright);
            pRect(cascadeX - 1, fy - 11, 3, 1, '#ffffff');
        });
    });
    // Lively sparkling surface ripples across middle & lower fountain basins
    pRect(fx - 10 + Math.round(Math.sin(time * 0.005) * 5), fy - 29, 4, 1, jetBright);
    pRect(fx - 13 - Math.round(Math.cos(time * 0.004) * 6), fy - 11, 6, 1, jetMid);
    pRect(fx + 5 + Math.round(Math.sin(time * 0.006) * 5), fy - 11, 4, 1, jetBright);

    // Gentle Drifting Sakura Petals from Right Cherry Canopy
    for (let p = 0; p < 5; p++) {
        const cycle = ((time * 0.012 + p * 23) % 100) / 100;
        const px = Math.round(lm.cherryX - 18 - cycle * 42 + Math.sin(time * 0.0025 + p) * 6);
        const py = Math.round(ph * 0.28 + cycle * (groundY - ph * 0.28));
        pRect(px, py, 2, 1, p % 2 === 0 ? pal.cherry[4] : pal.cherry[5]);
    }

    const moteCount = light ? 6 : 11;
    for (let i = 0; i < moteCount; i++) {
        const mx = Math.round(((i * 69 + Math.sin(time * 0.001 + i * 1.3) * 16 + time * (light ? 0.004 : 0.002)) % (pw - 24)) + 12);
        const my = Math.round(ph * 0.34 + (i * 19) % Math.max(24, Math.floor(ph * 0.40)) + Math.sin(time * 0.0015 + i * 1.9) * 8);
        const pulse = 0.28 + 0.56 * (0.5 + 0.5 * Math.sin(time * 0.0042 + i * 2.3));
        if (light) {
            pRect(mx, my, 1, 1, `rgba(255, 248, 208, ${(pulse * 0.72).toFixed(2)})`);
        } else {
            const col = i % 3 === 0 ? `rgba(216, 180, 254, ${pulse.toFixed(2)})` : `rgba(253, 224, 71, ${pulse.toFixed(2)})`;
            pRect(mx, my, 2, 2, `rgba(253, 224, 71, ${(pulse * 0.24).toFixed(2)})`);
            pRect(mx, my, 1, 1, col);
        }
    }
}

// ============================================================================
// BÖLÜM BAŞI: BOTANİK YANSIMA DERESİ (CANLI AYNA PASS)
// ============================================================================

let botReflectBuf = null;
let botReflectCtx = null;
let botEdgeFloraInit = null;

function ensureBotEdgePads(width, height) {
    if (botEdgeFloraInit && botEdgeFloraInit.w === width && botEdgeFloraInit.h === height) {
        return botEdgeFloraInit.items;
    }
    const items = [];
    [0.06, 0.14, 0.25, 0.37, 0.63, 0.76, 0.87, 0.94].forEach((f, idx) => {
        items.push({
            x: Math.round(width * f + (botRandInt(idx, 13, 5) - 2)),
            yOff: 3 + (idx % 3) * 4,
            w: 4 + (idx % 2) * 2,
            hasFlower: idx % 2 === 0,
            colIdx: idx % 3,
        });
    });
    botEdgeFloraInit = { w: width, h: height, items };
    return items;
}

export function drawBotanicalWaterReflectionPass(time) {
    const pal = getBotanicalPalette(isLightMode);
    const mode = getBotanicalWeatherMode();
    const isRainy = mode === 'rain';
    const waterlineY = getBotanicalWaterlineY(ph);
    const waterH = ph - waterlineY;
    if (waterH <= 2) return;

    const rScaleX = canvas.width / Math.max(1, pw);
    const rScaleY = canvas.height / Math.max(1, ph);
    const reflectSrcBottom = Math.max(12, waterlineY - 3);
    const compress = 1.75;
    const srcLogH = Math.min(reflectSrcBottom, Math.ceil(waterH * compress) + 2);
    const srcStartY = Math.max(0, reflectSrcBottom - srcLogH);

    const bufW = Math.max(1, Math.round(pw * rScaleX));
    const bufH = Math.max(1, Math.round(srcLogH * rScaleY));

    try {
        if (!botReflectBuf) botReflectBuf = document.createElement('canvas');
        if (botReflectBuf.width !== bufW || botReflectBuf.height !== bufH) {
            botReflectBuf.width = bufW;
            botReflectBuf.height = bufH;
            botReflectCtx = botReflectBuf.getContext('2d');
        }
        if (botReflectCtx) {
            botReflectCtx.imageSmoothingEnabled = false;
            botReflectCtx.drawImage(canvas, 0, Math.round(srcStartY * rScaleY), bufW, bufH, 0, 0, bufW, bufH);

            ctx.imageSmoothingEnabled = false;
            const ripBoost = isRainy ? 1.65 : 1.0;
            for (let row = 0; row < waterH; row++) {
                const depth = row / Math.max(1, waterH);
                const srcRowFromBottom = Math.min(srcLogH - 1, Math.floor(row * compress));
                const bufY = Math.max(0, srcLogH - 1 - srcRowFromBottom);
                const ripple = Math.round(
                    (Math.sin(time * 0.0021 * ripBoost + row * 0.45) * (0.4 + depth * 1.35)
                        + Math.cos(time * 0.0033 - row * 0.28) * 0.45) * ripBoost,
                );
                const alpha = (isLightMode ? 0.34 : 0.40) * (1 - depth * 0.56);
                ctx.globalAlpha = Math.max(0.08, Math.min(0.46, alpha));
                ctx.drawImage(
                    botReflectBuf,
                    0,
                    Math.round(bufY * rScaleY),
                    bufW,
                    Math.max(1, Math.round(rScaleY)),
                    ripple,
                    waterlineY + row,
                    pw,
                    1,
                );
            }
            ctx.globalAlpha = 1;
        }
    } catch {
        ctx.globalAlpha = 1;
    }

    pRect(0, waterlineY, pw, 1, isLightMode ? 'rgba(220, 240, 238, 0.38)' : 'rgba(116, 178, 198, 0.22)');
    const tintAlpha = isLightMode ? 0.22 : 0.30;
    pRect(0, waterlineY + 1, pw, waterH - 1, isLightMode ? `rgba(18, 56, 58, ${tintAlpha})` : `rgba(6, 18, 28, ${tintAlpha})`);

    const pads = ensureBotEdgePads(pw, ph);
    for (let i = 0; i < pads.length; i++) {
        const pad = pads[i];
        const py = waterlineY + Math.min(waterH - 3, pad.yOff);
        const drift = Math.round(Math.sin(time * 0.0014 + i) * 0.8);
        pRect(pad.x + drift - 1, py + 1, pad.w + 2, 1, 'rgba(2, 10, 14, 0.36)');
        pRect(pad.x + drift, py, pad.w, 2, pal.moss[2]);
        pRect(pad.x + drift + 1, py, Math.max(2, pad.w - 2), 1, pal.moss[3]);
        if (pad.hasFlower) {
            const pCol = pad.colIdx === 0 ? pal.wisteria[4] : (pad.colIdx === 1 ? pal.cherry[4] : pal.wisteria[5]);
            pRect(pad.x + drift + 1, py - 1, 2, 1, pCol);
        }
    }

    for (let p = 0; p < 7; p++) {
        const px = Math.round(((p * 89 + time * 0.007 * (1 + (p % 2) * 0.25)) % (pw - 24)) + 12);
        const py = waterlineY + 3 + (p * 5) % Math.max(4, waterH - 5);
        pRect(px, py, 2, 1, p % 2 === 0 ? pal.wisteria[4] : pal.cherry[4]);
    }

    if (isRainy && !isGpuCompositorActive()) {
        for (let r = 0; r < 5; r++) {
            const phs = ((time * 0.002 + r * 0.21) % 1);
            const rx = Math.round(((r * 97 + Math.floor(time * 0.002 + r) * 53) % (pw - 40)) + 20);
            const ry = waterlineY + 2 + ((r * 7) % Math.max(4, waterH - 5));
            const rad = Math.round(1 + phs * 6);
            const a = ((1 - phs) * 0.38).toFixed(2);
            pRect(rx - rad, ry, 2, 1, `rgba(218, 240, 255, ${a})`);
            pRect(rx + rad - 1, ry, 2, 1, `rgba(218, 240, 255, ${a})`);
        }
    }
}

// ============================================================================
// BÖLÜM BAŞI: ART-DIRECTOR 5-TONLU İÇ GÖLGELİ BAHÇE CANLILARI (SIFIR SİYAH ÇERÇEVE!)
//   1. Sculpted Ginger Tabby Cat (50x34px — canlı kuyruk, bençe parabolik zıplama, kelebek takibi)
//   2. European Garden Robin (28x24px — zıplama, banyo sıçraması, 3 kareli şakıma & uçuş)
//   3. European Garden Hedgehog (30x18px — 6 kareli paytak yürüyüş, koklama & diken kabartma)
// ============================================================================

const botWildlifeSpriteCache = new Map();

// --- 1. ART-DIRECTOR GINGER TABBY CAT MATRICES (50x34px, FACING LEFT) ---
// Legend: r=sunlit rim, w=warm ginger, m=mid ginger, s=mackerel stripe, d=dark russet,
//         k=deep shadow, c=fluffy cream, q=cream shade, p=rosy nose/inner ear,
//         e=emerald iris, b=pupil/closed lid, g=eye catchlight, v=soft whisker glint
const BOT_CAT_NAP_BASE = [
    '...............rrrrrwwwwrrrr............',
    '............rrrwwwmmmsmmmmwwrr..........',
    '..........rrwwmmmmmsmmmmmsmmmwr.........',
    '.........rwmmmmmmmsmmmmmsmmmmmmw........',
    '....m..m.wmmmmmmmmsmmmmmsmmmmmmmd.......',
    '...mpdmmwmmmmmmmmmmmmmmmmmmmmmmmmd......',
    '...rwwmmmmmmmmmmmmmmmmmmmmmmmmmmmd......',
    '..rwwmmmmmmmmmmmmmmmmmmmmmmmmmmmmd......',
    '..wbbmmmmmmmmmmmmmmmmmmmmmmmmmmmmd......',
    '.vpmmsmmmmmmmmmmmmmmmmmmmmmmmmmmdd......',
    '..qccmmmmmmmmmmmmmmmmmmmmmmmmmmddd......',
    '...qccddddmmmmmmmmmddddddmmmmmmdd.......',
    '.....cccqqqddddddddmwwmwwmddddd.........',
    '.......ccccccccqqqqqddddddd.............',
];

const BOT_CAT_NAP_TWITCH = BOT_CAT_NAP_BASE.map((row, idx) =>
    idx === 4 ? '...m...m.wmmmmmmmmsmmmmmsmmmmmmmd.......' : row
);

// Seated Regal Feline Body (without tail — tail is painted dynamically so it swishes smoothly!)
const BOT_CAT_SIT_HEAD_NORMAL = [
    '....m...m...',
    '...mpd.mpm..',
    '...rwwmmmr..',
    '..rwwmmmmw..',
    '..wgemmmmw..',
    '.vpcmmsmmw..',
    '..vccmmmmd..',
    '....ccmmw...',
];

const BOT_CAT_SIT_HEAD_BLINK = BOT_CAT_SIT_HEAD_NORMAL.map((row, idx) =>
    idx === 4 ? '..wbbmmmmw..' : row
);

const BOT_CAT_SIT_HEAD_LOOKUP = [
    '.....m..m...',
    '....mpdmpm..',
    '...rwwmmmr..',
    '..wgemmmmw..',
    '.vpcmmsmmw..',
    '..vccmmmmd..',
    '....ccmmw...',
    '....ccmmw...',
];

const BOT_CAT_SIT_BODY = [
    '.....ccmmmr.......',
    '....ccmmmmwr......',
    '....ccmmmmwwr.....',
    '...qccmmmsmmwr....',
    '...qccmmmsmmmw....',
    '...qccmmmsmmmmw...',
    '....ccmmmsmmmmmd..',
    '....qcmmsmmmmmmd..',
    '....qcmmmmmmmsmd..',
    '....qcmmdmmmmsmd..',
    '....qcmmdmmmmmmdd.',
    '....qcmddmmmmmmdd.',
    '....qcmd.mmmmddd..',
    '....qcmd.dddddd...',
    '...ccqqd..ccqqdd..',
    '..cccqq...cccqq...',
];

const BOT_CAT_GROOM_HEAD = [
    '...m...m....',
    '..mpd.mpm...',
    '..rwwmmmr...',
    '.rwwmmmmw...',
    '.wbbmmmmw...',
    'vpcmmsmmw...',
    '.vccmmmmd...',
    '...ccmmw....',
];

const BOT_CAT_STRETCH_BODY = [
    '..........................rrrrw.....',
    '........................rrwwwmmd....',
    '......................rrwwmmsmmd....',
    '.....................rwwmmsmmmmmd...',
    '...................rrwmmsmmmmmmmd...',
    '..................rwwmmmmmmmmmmmd...',
    '................rrwmmmmmmmmmmmmmmd..',
    '.....m...m.....rwwmmmmmmmmmmmdmmmd..',
    '....mpd.mpm...rwwmmmmmmmmmmmddmmmd..',
    '....rwwmmmr..rwwmmmmmmmmmmdd..dmmd..',
    '...rwwmmmmwrwwmmmmmmmmmmmdd...dmmd..',
    '...wbbmmmmmmmmmmmmmmmmmmdd....dmdd..',
    '..vpcmmmmmmmmmmmmmmmmdddd.....dmdd..',
    '...qccmmmmmmmmmmdddddd........dmd...',
    '..qccmmmmddddddd..............dmd...',
    '.cccqqdd......................ccqd..',
    'cccqq.........................cccq..',
];

// Sleek Stalking Feline Upper Body + Sculpted Short-Muzzled Cat Head (facing LEFT, dynamic tail!)
const BOT_CAT_WALK_UPPER = [
    '...m...m.............................',
    '..mpd.mpm............................',
    '..rwwmmmr............................',
    '.rwwmmmmw......rrrrrrrrwwwwrr........',
    '.wgemmmmw...rrrwwwmmmsmmmmmswrr......',
    'vpcmmsmmw.rrwwmmmmsmmmsmmmsmmmwr.....',
    '.vccmmmmwrwwmmmmmsmmmsmmmsmmmmmmw....',
    '...ccmmmmmmmmmmmmsmmmsmmmsmmmmmmmd...',
    '...qccmmmmmmmmmmmmmmmmmmmmmmmmmmmd...',
    '....qccmmmmmmmmmmmmmmmmmmmmmmmmmmdd..',
    '.....qccmmmmmmmmmmmmmmmmmmmmmmmmddd..',
    '......qddddmmmmmmmmmmmmmmmmmmmmddd...',
    '........ddddkddddddddddddddddkddd....',
];

function drawAnimatedCatTail(surf, bx, by, style, phaseIdx, pal) {
    // 4 smooth fluid tail phases so the cat feels genuinely alive even when resting or watching!
    const sway = [0, 1.8, 0.5, -1.6][phaseIdx & 3];
    const tipSway = [0, 2.8, 1.0, -2.4][phaseIdx & 3];
    let p0x = bx;
    let p0y = by;
    let cx = bx + 6;
    let cy = by - 5;
    let p1x = bx + 5;
    let p1y = by - 13;

    if (style === 'nap') {
        // Cozy curled tail tip gently twitching around sleeping haunch
        p0x = bx; p0y = by;
        cx = bx + 5; cy = by + 3;
        p1x = bx - 5 + Math.round(sway * 0.8); p1y = by + 4 + (phaseIdx === 1 ? -1 : 0);
    } else if (style === 'sit') {
        p0x = bx; p0y = by;
        cx = bx + 7 + sway * 0.7; cy = by - 4;
        p1x = bx + 5 + tipSway; p1y = by - 13;
    } else if (style === 'stretch') {
        p0x = bx; p0y = by;
        cx = bx + 4 + sway * 0.5; cy = by - 7;
        p1x = bx + 1 + tipSway * 0.7; p1y = by - 13;
    } else {
        // Sinuous upright walking / hopping S-curve tail
        p0x = bx; p0y = by;
        cx = bx + 6 + sway * 0.8; cy = by - 3;
        p1x = bx + 7 + tipSway; p1y = by - 11;
    }

    const steps = 16;
    for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const inv = 1 - t;
        const tx = inv * inv * p0x + 2 * inv * t * cx + t * t * p1x;
        const ty = inv * inv * p0y + 2 * inv * t * cy + t * t * p1y;
        const rad = 1.65 - t * 0.55;
        let col = pal.mid;
        if (t > 0.84) col = pal.cream;
        else if ((i % 4) === 0 && t > 0.15 && t < 0.80) col = pal.stripe;
        else if (t < 0.30) col = pal.dark;
        botPaintDisk(surf, tx, ty, rad, rad * 0.92, col);
        if (t < 0.82 && t > 0.1) surf.setPx(Math.round(tx), Math.round(ty - 1), pal.warm);
    }
}

function getBakedCatSprite(pose, tailPhase, light, flipX) {
    const key = `cat_v5|${pose}|t${tailPhase & 3}|${light ? 1 : 0}|${flipX ? 1 : 0}`;
    const cached = botLruGet(botWildlifeSpriteCache, key);
    if (cached) return cached;

    const W = 50;
    const H = 34;
    const footY = 31;
    const surf = createBotSurface(W, H);

    const pal = light ? {
        deep: botHexToU32('#421a0a'),
        dark: botHexToU32('#823314'),
        stripe: botHexToU32('#6b240b'),
        mid: botHexToU32('#cf6024'),
        warm: botHexToU32('#ed8e3c'),
        rim: botHexToU32('#fac175'),
        cream: botHexToU32('#faf0dc'),
        creamSh: botHexToU32('#d6c3a4'),
        pink: botHexToU32('#eb94a6'),
        eye: botHexToU32('#10b981'),
        pupil: botHexToU32('#0c121c'),
        shine: botHexToU32('#ffffff'),
        whisker: botHexToU32('#e5dcc8'),
    } : {
        deep: botHexToU32('#1f1218'),
        dark: botHexToU32('#4a251c'),
        stripe: botHexToU32('#381a14'),
        mid: botHexToU32('#8f4824'),
        warm: botHexToU32('#bc6c36'),
        rim: botHexToU32('#e6b872'),
        cream: botHexToU32('#e0d4be'),
        creamSh: botHexToU32('#aea18d'),
        pink: botHexToU32('#c77d90'),
        eye: botHexToU32('#34d399'),
        pupil: botHexToU32('#080d14'),
        shine: botHexToU32('#eef6ff'),
        whisker: botHexToU32('#b5b0a8'),
    };
    const cmap = {
        k: pal.deep,
        d: pal.dark,
        s: pal.stripe,
        m: pal.mid,
        w: pal.warm,
        r: pal.rim,
        c: pal.cream,
        q: pal.creamSh,
        p: pal.pink,
        e: pal.eye,
        b: pal.pupil,
        g: pal.shine,
        v: pal.whisker,
    };

    // Sculpted 2-segment feline limb with curved hock/wrist & soft cream paw!
    const drawCatLeg = (hipX, hipY, footX, fY, isNear, isHind) => {
        const mainC = isNear ? pal.mid : pal.dark;
        const shC = isNear ? pal.dark : pal.deep;
        const hiC = isNear ? pal.warm : pal.dark;
        const kneeBend = isHind ? 1.8 : -0.9;
        const kneeX = (hipX + footX) * 0.5 + kneeBend;
        const kneeY = (hipY + fY) * 0.5 + 0.3;
        botPaintCapsule(surf, hipX + 0.7, hipY + 0.4, kneeX + 0.7, kneeY + 0.4, isHind ? 1.9 : 1.65, 1.25, shC);
        botPaintCapsule(surf, kneeX + 0.6, kneeY + 0.4, footX + 0.6, fY - 1.1, 1.25, 1.0, shC);
        botPaintCapsule(surf, hipX, hipY, kneeX, kneeY, isHind ? 1.75 : 1.55, 1.15, mainC);
        botPaintCapsule(surf, kneeX, kneeY, footX, fY - 1.2, 1.15, 0.95, mainC);
        if (isNear) {
            surf.setPx(Math.round(hipX - 1), Math.round(hipY + 1), hiC);
            surf.setPx(Math.round(kneeX - 1), Math.round(kneeY), hiC);
        }
        surf.fillRect(Math.round(footX - 1.5), Math.round(fY - 1), 3, 2, isNear ? pal.cream : pal.creamSh);
        surf.setPx(Math.round(footX - 1.5), Math.round(fY), pal.creamSh);
    };

    if (pose === 'nap_0' || pose === 'nap_1' || pose === 'nap_twitch') {
        const breathY = pose === 'nap_1' ? 17 : 18;
        const mat = pose === 'nap_twitch' ? BOT_CAT_NAP_TWITCH : BOT_CAT_NAP_BASE;
        botStampMatrix(surf, mat, 6, breathY, cmap);
        drawAnimatedCatTail(surf, 37, 27, 'nap', tailPhase, pal);
    } else if (pose === 'sit_watch' || pose === 'sit_blink' || pose === 'sit_lookup') {
        drawAnimatedCatTail(surf, 30, 27, 'sit', tailPhase, pal);
        botStampMatrix(surf, BOT_CAT_SIT_BODY, 14, 16, cmap);
        const headMat = pose === 'sit_blink'
            ? BOT_CAT_SIT_HEAD_BLINK
            : (pose === 'sit_lookup' ? BOT_CAT_SIT_HEAD_LOOKUP : BOT_CAT_SIT_HEAD_NORMAL);
        botStampMatrix(surf, headMat, 14, 9, cmap);
    } else if (pose === 'groom_0' || pose === 'groom_1' || pose === 'groom_2') {
        drawAnimatedCatTail(surf, 30, 27, 'sit', tailPhase, pal);
        botStampMatrix(surf, BOT_CAT_SIT_BODY, 14, 16, cmap);
        const dipY = pose === 'groom_1' ? 11 : (pose === 'groom_2' ? 10 : 9);
        const dipX = pose === 'groom_1' ? 12 : 13;
        botStampMatrix(surf, BOT_CAT_GROOM_HEAD, dipX, dipY, cmap);
        // Lifted white forepaw being groomed gracefully
        const pawY = pose === 'groom_2' ? 14 : (pose === 'groom_1' ? 16 : 18);
        botPaintCapsule(surf, 17, 22, 11, pawY, 1.4, 1.15, pal.mid);
        surf.fillRect(9, pawY - 1, 3, 2, pal.cream);
    } else if (pose === 'stretch') {
        drawAnimatedCatTail(surf, 38, 17, 'stretch', tailPhase, pal);
        botStampMatrix(surf, BOT_CAT_STRETCH_BODY, 6, 15, cmap);
    } else if (pose === 'hop_up' || pose === 'hop_down') {
        const isUp = pose === 'hop_up';
        drawAnimatedCatTail(surf, 37, isUp ? 16 : 13, 'walk', tailPhase, pal);
        // Far legs extended gracefully along parabolic leap arc
        drawCatLeg(32, 20, isUp ? 39 : 36, isUp ? 27 : 21, false, true);
        drawCatLeg(16, 19, isUp ? 9 : 11, isUp ? 19 : 27, false, false);
        botStampMatrix(surf, BOT_CAT_WALK_UPPER, 6, isUp ? 8 : 7, cmap);
        drawCatLeg(34, 20, isUp ? 41 : 38, isUp ? 28 : 22, true, true);
        drawCatLeg(14, 19, isUp ? 7 : 9, isUp ? 18 : 28, true, false);
    } else {
        // Silky 8-frame articulated feline stride & playful pounce!
        const isPounce = pose.startsWith('pounce');
        const sIdx = isPounce ? (pose === 'pounce_1' ? 1 : 0) : (parseInt(pose.split('_')[1] || '0', 10) % 8);
        const phase = (sIdx / 8) * Math.PI * 2;
        const bob = isPounce ? (sIdx === 1 ? -4 : -1) : Math.round(Math.sin(phase * 2) * 0.85);
        const nfSwing = isPounce ? -4.5 : Math.sin(phase) * 4.2;
        const ffSwing = isPounce ? 2.0 : Math.sin(phase + Math.PI) * 4.2;
        const nhSwing = isPounce ? 3.2 : Math.sin(phase + Math.PI * 0.85) * 4.2;
        const fhSwing = isPounce ? -1.5 : Math.sin(phase - Math.PI * 0.15) * 4.2;

        const nfLift = isPounce ? 4.5 : Math.max(0, -Math.cos(phase)) * 2.6;
        const ffLift = isPounce ? 0 : Math.max(0, -Math.cos(phase + Math.PI)) * 2.4;
        const nhLift = isPounce ? 0 : Math.max(0, -Math.cos(phase + Math.PI * 0.85)) * 2.2;
        const fhLift = isPounce ? 0 : Math.max(0, -Math.cos(phase - Math.PI * 0.15)) * 2.2;

        drawAnimatedCatTail(surf, 39, 16 + bob, 'walk', tailPhase, pal);
        // 1. Far legs shaded softly in deep/dark russet
        drawCatLeg(31, 20 + bob, 31 + fhSwing, footY - fhLift, false, true);
        drawCatLeg(17, 20 + bob, 17 + ffSwing, footY - ffLift, false, false);
        // 2. Sculpted sleek tabby torso + short-muzzled round cat head
        botStampMatrix(surf, BOT_CAT_WALK_UPPER, 6, 8 + bob, cmap);
        // 3. Near sunlit slender feline legs + fluffy white paws
        drawCatLeg(34, 20 + bob, 34 + nhSwing, footY - nhLift, true, true);
        if (isPounce) {
            drawCatLeg(15, 19 + bob, 7, 15 + bob, true, false);
        } else {
            drawCatLeg(15, 20 + bob, 15 + nfSwing, footY - nfLift, true, false);
        }
    }

    const finalSurf = flipX ? botFlipH(surf) : surf;
    const baked = finalSurf.toCanvas();
    botLruSet(botWildlifeSpriteCache, key, baked, 96);
    return baked;
}

// --- 2. ART-DIRECTOR EUROPEAN GARDEN ROBIN (28x24px, FACING RIGHT, NO BLACK OUTLINE!) ---
// Legend: r=olive sunlit rim, b=olive-brown back, d=deep wing shadow, a=buff wing bar,
//         f=authentic blue-grey flank halo, o=vibrant orange-red breast, t=deep russet breast,
//         c=snowy down belly, q=belly shade, e=glossy bead eye, g=white catchlight,
//         k=tapered dark beak, l=slender twig leg
const BOT_ROBIN_IDLE = [
    '.............rrrr...........',
    '...........rrbbbbr..........',
    '..........rbbbbbbor.........',
    '.........rbbbegoooor........',
    '.........rbbbeooooookkk.....',
    '........rrbbboooooook.......',
    '.......rrbbbfoooooot........',
    '......rrbbbffoooooot........',
    '..d...rbbddffoooooot........',
    '...dd.rbbadffooooot.........',
    '....ddbbadddfoooott.........',
    '.....dbbdddddcccttt.........',
    '......ddddddccccqt..........',
    '.......ddddccccqq...........',
    '.........cccccqqq...........',
    '..........qqqqqq............',
    '...........l...l............',
    '...........l...l............',
    '...........l...l............',
    '..........ll..ll............',
];

const BOT_ROBIN_BLINK = BOT_ROBIN_IDLE.map((row, idx) =>
    idx === 3 ? '.........rbbbeooooor........' : row
);

const BOT_ROBIN_TAIL_BOB = [
    '.............rrrr...........',
    '...........rrbbbbr..........',
    '..........rbbbbbbor.........',
    '.........rbbbegoooor........',
    '.........rbbbeooooookkk.....',
    '.dd.....rrbbboooooook.......',
    '..dd...rrbbbfoooooot........',
    '...dd.rrbbbffoooooot........',
    '....ddrbbddffoooooot........',
    '.....drbbadffooooot.........',
    '......bbadddfoooott.........',
    '......bbdddddcccttt.........',
    '......ddddddccccqt..........',
    '.......ddddccccqq...........',
    '.........cccccqqq...........',
    '..........qqqqqq............',
    '...........l...l............',
    '...........l...l............',
    '...........l...l............',
    '..........ll..ll............',
];

const BOT_ROBIN_TILT = [
    '..............rrrr..........',
    '............rrbbbbr.........',
    '...........rbbbbbbor........',
    '..........rbbbegoooor.......',
    '.........rrbbbeooooookkk....',
    '........rrbbboooooook.......',
    '.......rrbbbfoooooot........',
    '......rrbbbffoooooot........',
    '..d...rbbddffoooooot........',
    '...dd.rbbadffooooot.........',
    '....ddbbadddfoooott.........',
    '.....dbbdddddcccttt.........',
    '......ddddddccccqt..........',
    '.......ddddccccqq...........',
    '.........cccccqqq...........',
    '..........qqqqqq............',
    '...........l...l............',
    '...........l...l............',
    '...........l...l............',
    '..........ll..ll............',
];

const BOT_ROBIN_SING_1 = [
    '.............rrrr...........',
    '...........rrbbbbr..........',
    '..........rbbbbbbor..k......',
    '.........rbbbegoooork.......',
    '.........rbbbeooooook.......',
    '........rrbbboooooookk......',
    '.......rrbbbfooooooot.......',
    '......rrbbbffooooooot.......',
    '..d...rbbddffooooooot.......',
    '...dd.rbbadffoooooot........',
    '....ddbbadddfooooot.........',
    '.....dbbdddddcccttt.........',
    '......ddddddccccqt..........',
    '.......ddddccccqq...........',
    '.........cccccqqq...........',
    '..........qqqqqq............',
    '...........l...l............',
    '...........l...l............',
    '...........l...l............',
    '..........ll..ll............',
];

const BOT_ROBIN_HOP = [
    '.............rrrr...........',
    '...........rrbbbbr..........',
    '..........rbbbbbbor.........',
    '.........rbbbegoooor........',
    '.........rbbbeooooookkk.....',
    '........rrbbboooooook.......',
    '.dd....rrbbbfoooooot........',
    '..dd..rrbbbffoooooot........',
    '...dd.rbbddffoooooot........',
    '....ddbbaddffooooot.........',
    '.....dbbdddddcccttt.........',
    '......ddddddccccqt..........',
    '.......ddddccccqq...........',
    '.........cccccqqq...........',
    '..........l..l..............',
    '.........ll.ll..............',
];

const BOT_ROBIN_FLUTTER_0 = [
    '.....ddd.....rrrr...........',
    '....dbbbd..rrbbbbr..........',
    '.....dbbbdrbbbbbbor.........',
    '......abbbdbbegoooor........',
    '.......dbbbbbeooooookkk.....',
    '........rrbbboooooook.......',
    '..dd...rrbbbfoooooot........',
    '...dd.rrbbbffoooooot........',
    '....ddbbbbbddooooot.........',
    '.....dddddddfcccttt.........',
    '.......dddddccccqq..........',
    '.........cccccqqq...........',
    '...........l..l.............',
];

const BOT_ROBIN_FLUTTER_1 = [
    '..dddd......................',
    '.dbbbad......rrrr...........',
    '..dbbbbdd..rrbbbbr..........',
    '...ddbbbbdrbbbbbbor.........',
    '.....rbbbbdbbegoooor........',
    '......rrbbbbeooooookkk......',
    '.......rrbbboooooook........',
    '..dd...rrbbbfoooooot........',
    '...dd.rrbbbbboooooot........',
    '....ddbbbbbddcccttt.........',
    '.......dddddccccqq..........',
    '.........cccccqqq...........',
    '...........l..l.............',
];

function getBakedRobinSprite(pose, light, flipX) {
    const key = `robin_v5|${pose}|${light ? 1 : 0}|${flipX ? 1 : 0}`;
    const cached = botLruGet(botWildlifeSpriteCache, key);
    if (cached) return cached;

    const W = 28;
    const H = 24;
    const surf = createBotSurface(W, H);
    const cmap = light ? {
        r: botHexToU32('#ad8361'),
        b: botHexToU32('#7f5943'),
        d: botHexToU32('#4d3328'),
        a: botHexToU32('#d4b690'),
        f: botHexToU32('#94a3b0'),
        o: botHexToU32('#f27229'),
        t: botHexToU32('#c74916'),
        c: botHexToU32('#faf0db'),
        q: botHexToU32('#cfc1a9'),
        e: botHexToU32('#0d121c'),
        g: botHexToU32('#ffffff'),
        k: botHexToU32('#334155'),
        l: botHexToU32('#4d352a'),
    } : {
        r: botHexToU32('#856b61'),
        b: botHexToU32('#5e4641'),
        d: botHexToU32('#362626'),
        a: botHexToU32('#a8907c'),
        f: botHexToU32('#697c91'),
        o: botHexToU32('#e36527'),
        t: botHexToU32('#a83c14'),
        c: botHexToU32('#ded3bd'),
        q: botHexToU32('#a89e8d'),
        e: botHexToU32('#080d14'),
        g: botHexToU32('#eef6ff'),
        k: botHexToU32('#475569'),
        l: botHexToU32('#3b2824'),
    };

    let mat = BOT_ROBIN_IDLE;
    let oy = 2;
    if (pose === 'idle_blink') mat = BOT_ROBIN_BLINK;
    else if (pose === 'tail_bob') mat = BOT_ROBIN_TAIL_BOB;
    else if (pose === 'head_tilt') mat = BOT_ROBIN_TILT;
    else if (pose === 'sing_1') mat = BOT_ROBIN_SING_1;
    else if (pose === 'hop') { mat = BOT_ROBIN_HOP; oy = 4; }
    else if (pose === 'flutter_0') { mat = BOT_ROBIN_FLUTTER_0; oy = 3; }
    else if (pose === 'flutter_1') { mat = BOT_ROBIN_FLUTTER_1; oy = 2; }
    else if (pose === 'bath_1') oy = 3;

    botStampMatrix(surf, mat, 0, oy, cmap);
    const finalSurf = flipX ? botFlipH(surf) : surf;
    const baked = finalSurf.toCanvas();
    botLruSet(botWildlifeSpriteCache, key, baked, 48);
    return baked;
}

// --- 3. ART-DIRECTOR EUROPEAN GARDEN HEDGEHOG (30x18px, FACING LEFT, NO BLACK OUTLINE!) ---
// Legend: h=sunlit cream quill tip, t=warm tan quill, m=chestnut quill, d=deep espresso quill,
//         w=velvety cream face, c=buff cheek/belly, q=underbelly shade, r=tiny rosy ear,
//         e=glossy dark eye/wet nose, g=eye catchlight, p=cute dark paw
const BOT_HEDGE_WALK = [
    '............h.h.h.h...........',
    '..........htmhmhmhmh..........',
    '........htmhmhmhmhmhmd........',
    '.......htmhmhmhmhmhmhmd.......',
    '......htmhmhmhmhmhmhmhmd......',
    '.....wrmhmhmhmhmhmhmhmhmd.....',
    '....wwwmhmhmhmhmhmhmhmhmdd....',
    '...wwgecmhmhmhmhmhmhmhmmdd....',
    '..wweecccmmmmmmmmmmmmmmmdd....',
    '.ewccccccmmmmmmmmmmmmmmmdd....',
    '..qcccccccccccccccmmmmmddd....',
    '....qqqqccccccccccccdddd......',
    '......qqqqqqqqqqqqqddd........',
];

const BOT_HEDGE_BLINK = BOT_HEDGE_WALK.map((row, idx) =>
    idx === 7 ? '...wweecmhmhmhmhmhmhmhmmdd....' : row
);

const BOT_HEDGE_SNIFF_1 = [
    '............h.h.h.h...........',
    '..........htmhmhmhmh..........',
    '........htmhmhmhmhmhmd........',
    '.......htmhmhmhmhmhmhmd.......',
    '......htmhmhmhmhmhmhmhmd......',
    '......rmhmhmhmhmhmhmhmhmd.....',
    '....wwwmhmhmhmhmhmhmhmhmdd....',
    '...wwgecmhmhmhmhmhmhmhmmdd....',
    '..wwcccccmmmmmmmmmmmmmmmdd....',
    '.wwccccccmmmmmmmmmmmmmmmdd....',
    'ewqcccccccccccccccmmmmmddd....',
    '....qqqqccccccccccccdddd......',
    '......qqqqqqqqqqqqqddd........',
];

const BOT_HEDGE_RUFFLE = [
    '..........h.h.h.h.h.h.........',
    '........h.tmhmhmhmhmh.h.......',
    '.......htmhmhmhmhmhmhmd.......',
    '......htmhmhmhmhmhmhmhmd......',
    '.....wrmhmhmhmhmhmhmhmhmd.....',
    '....wwwmhmhmhmhmhmhmhmhmdd....',
    '...wweecmhmhmhmhmhmhmhmmdd....',
    '..wwcccccmmmmmmmmmmmmmmmdd....',
    '.ewccccccmmmmmmmmmmmmmmmdd....',
    '..qcccccccccccccccmmmmmddd....',
    '....qqqqccccccccccccdddd......',
    '......qqqqqqqqqqqqqddd........',
];

const BOT_HEDGE_CURL_0 = [
    '..........h.h.h.h.............',
    '........htmhmhmhmh............',
    '.......htmhmhmhmhmmd..........',
    '......htmhmhmhmhmhmmd.........',
    '.....htmhmhmhmhmhmhmdd........',
    '.....tmhmhmhmhmhmhmmdd........',
    '.....dmmhmhmhmhmhmmmdd........',
    '......ddmmmmmmmmmmmdd.........',
    '.......qcccccccccccq..........',
    '.........qqqqqqqqq............',
];

const BOT_HEDGE_PEEK = [
    '..........h.h.h.h.............',
    '........htmhmhmhmh............',
    '.......htmhmhmhmhmmd..........',
    '......htmhmhmhmhmhmmd.........',
    '.....wrmhmhmhmhmhmhmdd........',
    '....wwgemhmhmhmhmhmmdd........',
    '...ewcccmhmhmhmhmhmmdd........',
    '.....qccccccccmmmmddd.........',
    '.......qqqqqqqqqqdd...........',
];

function getBakedHedgehogSprite(pose, light, flipX) {
    const key = `hedgehog_v5|${pose}|${light ? 1 : 0}|${flipX ? 1 : 0}`;
    const cached = botLruGet(botWildlifeSpriteCache, key);
    if (cached) return cached;

    const W = 30;
    const H = 18;
    const surf = createBotSurface(W, H);
    const cmap = light ? {
        h: botHexToU32('#dec39d'),
        t: botHexToU32('#a87e59'),
        m: botHexToU32('#704a33'),
        d: botHexToU32('#3f291e'),
        w: botHexToU32('#faf0da'),
        c: botHexToU32('#e3c79e'),
        q: botHexToU32('#b89770'),
        r: botHexToU32('#d99898'),
        e: botHexToU32('#111827'),
        g: botHexToU32('#ffffff'),
        p: botHexToU32('#664332'),
    } : {
        h: botHexToU32('#b39a7d'),
        t: botHexToU32('#80604a'),
        m: botHexToU32('#543a2f'),
        d: botHexToU32('#2c1d1c'),
        w: botHexToU32('#e0d3bc'),
        c: botHexToU32('#c2ab8e'),
        q: botHexToU32('#947f69'),
        r: botHexToU32('#ab767a'),
        e: botHexToU32('#090e18'),
        g: botHexToU32('#eef6ff'),
        p: botHexToU32('#4d342c'),
    };

    if (pose === 'curl_0' || pose === 'curl_1') {
        botStampMatrix(surf, BOT_HEDGE_CURL_0, 2, pose === 'curl_1' ? 6 : 5, cmap);
    } else if (pose === 'peek') {
        botStampMatrix(surf, BOT_HEDGE_PEEK, 2, 6, cmap);
    } else if (pose === 'ruffle') {
        botStampMatrix(surf, BOT_HEDGE_RUFFLE, 1, 2, cmap);
        surf.fillRect(8, 14, 2, 2, cmap.p);
        surf.fillRect(19, 14, 2, 2, cmap.p);
    } else {
        const isSniff = pose.startsWith('sniff');
        const stride = isSniff ? 0 : (parseInt(pose.split('_')[1] || '0', 10) % 6);
        const waddleY = isSniff ? 0 : ((stride === 1 || stride === 4) ? -1 : 0);
        const stepA = [0, 1, 2, 0, -1, -2][stride];
        const stepB = [-1, -2, 0, 1, 2, 0][stride];
        const mat = pose === 'sniff_1'
            ? BOT_HEDGE_SNIFF_1
            : (pose === 'walk_blink' ? BOT_HEDGE_BLINK : BOT_HEDGE_WALK);
        botStampMatrix(surf, mat, 1, 2 + waddleY, cmap);
        // Jaunty 6-frame trotting paws beneath warm tufted belly
        surf.fillRect(8 + stepA, 15, 2, 2, cmap.p);
        surf.fillRect(12 - stepA, 15, 2, 2, cmap.d);
        surf.fillRect(18 + stepB, 15, 2, 2, cmap.p);
        surf.fillRect(22 - stepB, 15, 2, 2, cmap.d);
    }

    const finalSurf = flipX ? botFlipH(surf) : surf;
    const baked = finalSurf.toCanvas();
    botLruSet(botWildlifeSpriteCache, key, baked, 48);
    return baked;
}

const botCat = {
    initialized: false,
    x: 0,
    dir: -1,
    mode: 'nap',
    targetX: 0,
    timer: 260,
    walkCycle: 0,
    onBench: true,
    hop: null, // { fromX, toX, fromY, toY, t, toBench }
    lastTime: 0,
};

const botRobin = {
    initialized: false,
    x: 0,
    hopOffX: 0,
    hopTargetX: 0,
    hopT: 1,
    hopStartX: 0,
    dir: 1,
    mode: 'idle',
    timer: 190,
    lastTime: 0,
};

const botHedgehog = {
    initialized: false,
    x: 0,
    dir: 1,
    mode: 'walk',
    targetX: 0,
    timer: 180,
    walkCycle: 0,
    lastTime: 0,
};

export function resetBotanicalWildlife() {
    botCat.initialized = false;
    botCat.timer = 260;
    botCat.walkCycle = 0;
    botCat.onBench = true;
    botCat.hop = null;
    botRobin.initialized = false;
    botRobin.hopOffX = 0;
    botRobin.hopTargetX = 0;
    botRobin.hopT = 1;
    botRobin.timer = 190;
    botHedgehog.initialized = false;
    botHedgehog.timer = 180;
    botHedgehog.walkCycle = 0;
}

export function drawBotanicalWildlifeActors(time, getReactionFn, registerHitboxFn) {
    const light = isLightMode;
    const mode = getBotanicalWeatherMode();
    const isRainy = mode === 'rain';
    const isSnowy = mode === 'snow';
    const pal = getBotanicalPalette(light);
    const lm = getBotanicalLandmarks(pw, ph);

    // -------------------------------------------------------------------------
    // 1. ART-DIRECTOR GINGER TABBY CAT (50x34px, SMOOTH BENCH LEAP & BUTTERFLY GAZE)
    // -------------------------------------------------------------------------
    const benchX = lm.catX;
    const benchY = getGroundY(benchX, 'botanical', pw, ph) + 1;
    const benchTopY = benchY - 5;
    const catMinX = Math.max(Math.round(pw * 0.56), benchX - 48);
    const catMaxX = Math.min(pw - 118, benchX + 26);

    if (!botCat.initialized || botCat.x < 24 || botCat.x > pw - 24) {
        botCat.initialized = true;
        botCat.x = benchX;
        botCat.dir = -1;
        botCat.mode = 'nap';
        botCat.targetX = benchX;
        botCat.onBench = true;
        botCat.hop = null;
        botCat.timer = 240;
        botCat.lastTime = time;
    }
    const catDt = Math.max(0, Math.min(4, (time - (botCat.lastTime || time)) / 16.67));
    botCat.lastTime = time;

    // Carved limestone garden bench
    pRect(benchX - 21, benchY + 1, 43, 3, 'rgba(4, 8, 14, 0.42)');
    pRect(benchX - 17, benchY - 2, 5, 4, pal.ashlar[1]);
    pRect(benchX + 12, benchY - 2, 5, 4, pal.ashlar[1]);
    pRect(benchX - 20, benchY - 4, 41, 3, pal.ashlar[2]);
    pRect(benchX - 20, benchY - 5, 41, 2, isSnowy ? pal.snow[2] : pal.ashlar[4]);
    pRect(benchX - 17, benchY - 5, 7, 1, pal.moss[2]);

    const catReact = getReactionFn ? getReactionFn('botanical_cat', time) : null;
    let curCatX = botCat.x;
    let curCatY = botCat.onBench ? benchTopY : (getGroundY(botCat.x, 'botanical', pw, ph) - 1);
    let catPose = 'nap_0';
    let catFacing = botCat.dir;
    let heartProgress = -1;
    const tailPhase = Math.floor(time / 480) & 3;

    if (catReact) {
        const p = catReact.progress;
        if (p < 0.16) {
            catPose = 'stretch';
            curCatX = benchX;
            curCatY = benchTopY;
            catFacing = -1;
            heartProgress = p / 0.16;
        } else if (p < 0.28) {
            // Smooth parabolic hop down off bench!
            const u = (p - 0.16) / 0.12;
            curCatX = Math.round(benchX - u * 16);
            curCatY = Math.round(benchTopY + (benchY - 1 - benchTopY) * u - Math.sin(u * Math.PI) * 8);
            catFacing = -1;
            catPose = u < 0.5 ? 'hop_up' : 'hop_down';
        } else if (p < 0.48) {
            const u = (p - 0.28) / 0.20;
            curCatX = Math.round(benchX - 16 - botEaseOutQuad(u) * 16);
            curCatY = benchY - 1;
            catFacing = -1;
            catPose = `walk_${Math.floor(u * 12) % 8}`;
        } else if (p < 0.66) {
            const u = (p - 0.48) / 0.18;
            curCatX = benchX - 32 - Math.round(Math.sin(u * Math.PI) * 7);
            curCatY = benchY - 1 - Math.round(Math.sin(u * Math.PI) * 9);
            catFacing = -1;
            catPose = u < 0.5 ? 'pounce_0' : 'pounce_1';
            pRect(curCatX - 20, curCatY - 16 - Math.round(Math.sin(u * Math.PI) * 6), 2, 2, '#fde047');
            pRect(curCatX - 24, curCatY - 11, 2, 2, pal.wisteria[4]);
        } else if (p < 0.86) {
            const u = (p - 0.66) / 0.20;
            curCatX = Math.round((benchX - 32) + botEaseInOutQuad(u) * 16);
            curCatY = benchY - 1;
            catFacing = 1;
            catPose = `walk_${Math.floor(u * 12) % 8}`;
            heartProgress = u;
        } else if (p < 0.96) {
            // Smooth parabolic hop back up onto bench!
            const u = (p - 0.86) / 0.10;
            curCatX = Math.round((benchX - 16) + u * 16);
            curCatY = Math.round((benchY - 1) + (benchTopY - (benchY - 1)) * u - Math.sin(u * Math.PI) * 9);
            catFacing = 1;
            catPose = u < 0.5 ? 'hop_up' : 'hop_down';
        } else {
            curCatX = benchX;
            curCatY = benchTopY;
            catPose = 'groom_1';
            catFacing = -1;
        }
    } else if (botCat.hop) {
        // Active smooth parabolic hop onto/off limestone bench!
        const hp = botCat.hop;
        hp.t = Math.min(1, hp.t + 0.055 * catDt);
        const u = hp.t;
        curCatX = Math.round(hp.fromX + (hp.toX - hp.fromX) * u);
        curCatY = Math.round(hp.fromY + (hp.toY - hp.fromY) * u - Math.sin(u * Math.PI) * 8.5);
        catFacing = hp.toX >= hp.fromX ? 1 : -1;
        catPose = u < 0.48 ? 'hop_up' : 'hop_down';
        botCat.x = curCatX;
        botCat.dir = catFacing;
        if (hp.t >= 1) {
            botCat.x = hp.toX;
            botCat.onBench = hp.toBench;
            botCat.hop = null;
        }
    } else {
        botCat.timer -= catDt;
        if (botCat.timer <= 0) {
            const roll = botRandInt(Math.floor(time * 0.011), 37, 10);
            if (isRainy || roll < 3) {
                botCat.mode = 'nap';
                botCat.targetX = benchX;
                botCat.timer = 240 + roll * 18;
            } else if (roll < 5) {
                botCat.mode = 'groom';
                botCat.targetX = benchX;
                botCat.timer = 170;
            } else if (roll < 7) {
                botCat.mode = 'watch';
                botCat.targetX = botCat.onBench ? benchX : botCat.x;
                botCat.timer = 160;
            } else if (roll === 7 && botCat.onBench) {
                botCat.mode = 'stretch';
                botCat.targetX = benchX;
                botCat.timer = 75;
            } else {
                botCat.mode = 'walk';
                botCat.targetX = Math.round(catMinX + (botRandInt(Math.floor(time * 0.017), 59, 100) / 100) * Math.max(18, catMaxX - catMinX));
                botCat.dir = botCat.targetX >= botCat.x ? 1 : -1;
                botCat.timer = 200;
            }
        }

        const wantOnBench = botCat.mode === 'nap' || botCat.mode === 'groom' || botCat.mode === 'stretch';
        if (botCat.mode === 'walk') {
            if (botCat.onBench && Math.abs(botCat.targetX - benchX) > 15) {
                // Launch graceful hop off bench toward ground!
                const offDir = botCat.targetX < benchX ? -1 : 1;
                const landX = benchX + offDir * 22;
                botCat.hop = {
                    fromX: botCat.x,
                    toX: landX,
                    fromY: benchTopY,
                    toY: getGroundY(landX, 'botanical', pw, ph) - 1,
                    t: 0,
                    toBench: false,
                };
                catPose = 'hop_up';
            } else {
                const dx = botCat.targetX - botCat.x;
                if (Math.abs(dx) < 2) {
                    botCat.x = botCat.targetX;
                    botCat.mode = botCat.onBench ? 'groom' : 'watch';
                    botCat.timer = 150;
                } else {
                    botCat.dir = dx >= 0 ? 1 : -1;
                    const step = 0.24 * catDt;
                    botCat.x += botCat.dir * step;
                    botCat.walkCycle += step * 0.44;
                }
                curCatX = Math.round(botCat.x);
                curCatY = botCat.onBench ? benchTopY : (getGroundY(curCatX, 'botanical', pw, ph) - 1);
                catFacing = botCat.dir;
                catPose = `walk_${Math.floor(botCat.walkCycle) % 8}`;
            }
        } else if (wantOnBench && !botCat.onBench) {
            const approachX = botCat.x < benchX ? benchX - 22 : benchX + 22;
            const dxApp = approachX - botCat.x;
            if (Math.abs(dxApp) > 3) {
                botCat.dir = dxApp >= 0 ? 1 : -1;
                const step = 0.24 * catDt;
                botCat.x += botCat.dir * step;
                botCat.walkCycle += step * 0.44;
                curCatX = Math.round(botCat.x);
                curCatY = getGroundY(curCatX, 'botanical', pw, ph) - 1;
                catFacing = botCat.dir;
                catPose = `walk_${Math.floor(botCat.walkCycle) % 8}`;
            } else {
                // Graceful springy hop back up onto limestone bench!
                botCat.hop = {
                    fromX: botCat.x,
                    toX: benchX,
                    fromY: getGroundY(botCat.x, 'botanical', pw, ph) - 1,
                    toY: benchTopY,
                    t: 0,
                    toBench: true,
                };
                catPose = 'hop_up';
            }
        } else {
            curCatX = botCat.onBench ? benchX : Math.round(botCat.x);
            curCatY = botCat.onBench ? benchTopY : (getGroundY(curCatX, 'botanical', pw, ph) - 1);
            catFacing = botCat.onBench ? -1 : botCat.dir;
            if (botCat.mode === 'stretch') {
                catPose = 'stretch';
            } else if (botCat.mode === 'groom') {
                const gStep = Math.floor(time / 360) % 3;
                catPose = gStep === 0 ? 'groom_0' : (gStep === 1 ? 'groom_1' : 'groom_2');
            } else if (botCat.mode === 'watch') {
                // Live butterfly tracking! Cat tilts head up & faces nearest butterfly overhead!
                let trackedBfly = null;
                let bestD = 120;
                for (let i = 0; i < creatures.length; i++) {
                    const cr = creatures[i];
                    if (cr && typeof cr.x === 'number' && typeof cr.y === 'number' && cr.y < curCatY - 12) {
                        const d = Math.hypot(cr.x - curCatX, cr.y - curCatY);
                        if (d < bestD) { bestD = d; trackedBfly = cr; }
                    }
                }
                if (trackedBfly) {
                    catFacing = trackedBfly.x >= curCatX ? 1 : -1;
                    catPose = 'sit_lookup';
                } else {
                    catPose = (time % 4800) > 4600 ? 'sit_blink' : 'sit_watch';
                }
            } else {
                const twitch = (time % 6400) > 6160;
                catPose = twitch ? 'nap_twitch' : (Math.sin(time * 0.0022) > 0.25 ? 'nap_1' : 'nap_0');
            }
        }
    }

    // Soft grounded shadow under cat (shrinks subtly while jumping in mid-air!)
    const shadowW = botCat.hop ? 16 : 26;
    const shadowY = botCat.hop ? (benchY - 1) : curCatY;
    pRect(curCatX - Math.floor(shadowW * 0.5), shadowY, shadowW, 2, 'rgba(4, 8, 14, 0.30)');
    const catImg = getBakedCatSprite(catPose, tailPhase, light, catFacing > 0);
    ctx.drawImage(catImg, Math.round(curCatX - 25), Math.round(curCatY - 31));

    if (heartProgress >= 0) {
        const hy = Math.round(curCatY - 30 - heartProgress * 8);
        pRect(curCatX - 2, hy, 2, 2, '#fb7185');
        pRect(curCatX + 1, hy, 2, 2, '#fb7185');
        pRect(curCatX - 1, hy + 1, 3, 2, '#f43f5e');
        pRect(curCatX, hy + 3, 1, 1, '#e11d48');
        if (heartProgress > 0.35) {
            const hy2 = hy + 4;
            pRect(curCatX + 6, hy2, 2, 1, '#fda4af');
            pRect(curCatX + 6, hy2 + 1, 1, 1, '#fb7185');
        }
    }

    if (registerHitboxFn) {
        registerHitboxFn('botanical_cat', curCatX - 26, curCatY - 32, curCatX + 26, curCatY + 6, 3);
    }

    // -------------------------------------------------------------------------
    // 2. ART-DIRECTOR EUROPEAN GARDEN ROBIN (28x24px — SPRINGY HOPS, BATH & TRILL!)
    // -------------------------------------------------------------------------
    const birdX = lm.robinX;
    const birdBaseY = getGroundY(birdX, 'botanical', pw, ph) + 1;

    if (!botRobin.initialized) {
        botRobin.initialized = true;
        botRobin.x = birdX;
        botRobin.hopOffX = 0;
        botRobin.hopTargetX = 0;
        botRobin.hopStartX = 0;
        botRobin.hopT = 1;
        botRobin.dir = 1;
        botRobin.mode = 'idle';
        botRobin.timer = 180;
        botRobin.lastTime = time;
    }
    const robinDt = Math.max(0, Math.min(4, (time - (botRobin.lastTime || time)) / 16.67));
    botRobin.lastTime = time;

    // Carved stone birdbath
    pRect(birdX - 11, birdBaseY, 23, 2, 'rgba(4, 8, 14, 0.36)');
    pRect(birdX - 4, birdBaseY - 7, 9, 8, pal.ashlar[1]);
    pRect(birdX - 3, birdBaseY - 7, 3, 8, pal.ashlar[3]);
    pRect(birdX - 9, birdBaseY - 9, 19, 2, pal.ashlar[2]);
    pRect(birdX - 12, birdBaseY - 11, 25, 2, isSnowy ? pal.snow[2] : pal.ashlar[4]);
    pRect(birdX - 9, birdBaseY - 11, 19, 1, pal.water[3]);
    pRect(birdX - 9, birdBaseY - 9, 4, 2, pal.moss[2]);

    const robinReact = getReactionFn ? getReactionFn('botanical_robin', time) : null;
    let curRx = birdX + Math.round(botRobin.hopOffX);
    let curRy = birdBaseY - 11;
    let robinPose = 'idle_0';
    let robinFlipX = botRobin.dir < 0;

    if (robinReact) {
        const p = robinReact.progress;
        curRx = birdX + Math.round(Math.sin(p * Math.PI * 2) * 20);
        curRy = birdBaseY - 11 - Math.round(Math.sin(p * Math.PI) * 24);
        robinFlipX = Math.cos(p * Math.PI * 2) < 0;
        robinPose = (Math.floor(p * 18) & 1) === 0 ? 'flutter_0' : 'flutter_1';
        const noteY = curRy - 18 - Math.round(p * 10);
        pRect(curRx + 7, noteY, 2, 2, '#fde047');
        pRect(curRx + 9, noteY - 2, 2, 1, '#fef08a');
        pRect(curRx + 10, noteY - 1, 1, 2, '#fde047');
    } else if (botRobin.hopT < 1) {
        // Springy little songbird hop along the birdbath rim!
        botRobin.hopT = Math.min(1, botRobin.hopT + 0.085 * robinDt);
        const u = botRobin.hopT;
        botRobin.hopOffX = botRobin.hopStartX + (botRobin.hopTargetX - botRobin.hopStartX) * u;
        curRx = birdX + Math.round(botRobin.hopOffX);
        curRy = birdBaseY - 11 - Math.round(Math.sin(u * Math.PI) * 6);
        robinPose = 'hop';
    } else {
        botRobin.timer -= robinDt;
        if (botRobin.timer <= 0) {
            const roll = botRandInt(Math.floor(time * 0.015), 83, 10);
            if (roll < 3) {
                botRobin.mode = 'sing';
            } else if (roll < 5) {
                botRobin.mode = 'head_tilt';
            } else if (roll === 5) {
                botRobin.mode = 'bath';
            } else if (roll < 8) {
                // Trigger adorable springy hop to another spot on the stone birdbath rim!
                const nextOff = (botRandInt(Math.floor(time * 0.023), 41, 13) - 6);
                botRobin.hopStartX = botRobin.hopOffX;
                botRobin.hopTargetX = nextOff;
                botRobin.hopT = 0;
                botRobin.dir = nextOff >= botRobin.hopOffX ? 1 : -1;
                botRobin.mode = 'idle';
            } else {
                botRobin.mode = 'idle';
            }
            if (botRobin.hopT >= 1) botRobin.dir = (roll & 1) === 0 ? 1 : -1;
            botRobin.timer = 95 + roll * 16;
        }
        robinFlipX = botRobin.dir < 0;
        if (botRobin.mode === 'sing') {
            const sTick = Math.floor(time / 220) % 3;
            robinPose = sTick === 1 ? 'sing_1' : (sTick === 2 ? 'tail_bob' : 'idle_0');
            if ((Math.floor(time / 440) & 1) === 0) {
                const ntY = curRy - 19 - (Math.floor(time * 0.016) % 6);
                const ntX = curRx + (botRobin.dir >= 0 ? 10 : -11);
                pRect(ntX, ntY, 2, 1, '#fde047');
                pRect(ntX + 1, ntY + 1, 1, 2, '#fef08a');
            }
        } else if (botRobin.mode === 'bath') {
            robinPose = (Math.floor(time / 200) & 1) === 0 ? 'bath_0' : 'bath_1';
            const splPhase = Math.floor(time / 160) % 3;
            if (splPhase !== 0) {
                pRect(curRx - 6 - splPhase, curRy - 3 - splPhase, 1, 1, '#bae6fd');
                pRect(curRx + 6 + splPhase, curRy - 4 - splPhase, 1, 1, '#f0f9ff');
                pRect(curRx + (splPhase === 1 ? -3 : 3), curRy - 7, 1, 1, '#e0f2fe');
            }
        } else if (botRobin.mode === 'head_tilt') {
            robinPose = 'head_tilt';
        } else {
            const bobBeat = (time % 3200) > 2920;
            robinPose = (time % 4600) > 4420 ? 'idle_blink' : (bobBeat ? 'tail_bob' : 'idle_0');
        }
    }

    const robinImg = getBakedRobinSprite(robinPose, light, robinFlipX);
    ctx.drawImage(robinImg, Math.round(curRx - 14), Math.round(curRy - 22));

    if (registerHitboxFn) {
        registerHitboxFn('botanical_robin', curRx - 16, curRy - 24, curRx + 16, curRy + 5, 2);
    }

    // -------------------------------------------------------------------------
    // 3. ART-DIRECTOR EUROPEAN GARDEN HEDGEHOG (30x18px — 6-FRAME WADDLE & SNIFF!)
    // -------------------------------------------------------------------------
    const hMinX = Math.max(Math.round(pw * 0.36), birdX + 30);
    const hMaxX = Math.min(Math.round(pw * 0.58), Math.max(hMinX + 28, benchX - 34));
    const homeHedgeX = Math.round((hMinX + hMaxX) * 0.5);

    if (!botHedgehog.initialized || botHedgehog.x < 24 || botHedgehog.x > pw - 24) {
        botHedgehog.initialized = true;
        botHedgehog.x = homeHedgeX;
        botHedgehog.dir = 1;
        botHedgehog.mode = 'walk';
        botHedgehog.targetX = Math.min(hMaxX, homeHedgeX + 20);
        botHedgehog.timer = 180;
        botHedgehog.lastTime = time;
    }
    const hDt = Math.max(0, Math.min(4, (time - (botHedgehog.lastTime || time)) / 16.67));
    botHedgehog.lastTime = time;

    const hedgeReact = getReactionFn ? getReactionFn('botanical_hedgehog', time) : null;
    let hedgePose = 'walk_0';
    let hedgeOffsetY = 0;
    let showSniffPuff = false;

    if (hedgeReact) {
        const p = hedgeReact.progress;
        if (p < 0.54) {
            hedgePose = (Math.floor(p * 12) & 1) === 0 ? 'curl_0' : 'curl_1';
            hedgeOffsetY = Math.round(Math.sin(p * Math.PI * 5) * 0.8);
        } else if (p < 0.80) {
            hedgePose = 'peek';
        } else {
            hedgePose = 'sniff_1';
            showSniffPuff = true;
        }
    } else {
        let blossomTarget = null;
        let bestDist = 125;
        for (let i = 0; i < stimuli.length; i++) {
            const st = stimuli[i];
            if (st.type === 'floating_blossom' && st.landed) {
                const d = Math.abs(st.x - botHedgehog.x);
                if (d < bestDist) {
                    bestDist = d;
                    blossomTarget = st;
                }
            }
        }
        if (blossomTarget && bestDist > 14) {
            botHedgehog.mode = 'walk';
            botHedgehog.dir = blossomTarget.x >= botHedgehog.x ? 1 : -1;
            const step = 0.22 * hDt;
            botHedgehog.x = botClamp(botHedgehog.x + botHedgehog.dir * step, hMinX, hMaxX);
            botHedgehog.walkCycle += step * 0.48;
            hedgePose = `walk_${Math.floor(botHedgehog.walkCycle) % 6}`;
        } else if (blossomTarget && bestDist <= 14) {
            botHedgehog.mode = 'sniff';
            botHedgehog.dir = blossomTarget.x >= botHedgehog.x ? 1 : -1;
            const snTick = (Math.floor(time / 230) & 1);
            hedgePose = snTick === 0 ? 'sniff_0' : 'sniff_1';
            showSniffPuff = snTick === 1;
        } else {
            botHedgehog.timer -= hDt;
            if (botHedgehog.timer <= 0) {
                const roll = botRandInt(Math.floor(time * 0.013), 107, 10);
                if (roll < 5) {
                    botHedgehog.mode = 'walk';
                    botHedgehog.targetX = hMinX + (botRandInt(Math.floor(time * 0.019), 73, 100) / 100) * Math.max(16, hMaxX - hMinX);
                    botHedgehog.dir = botHedgehog.targetX >= botHedgehog.x ? 1 : -1;
                    botHedgehog.timer = 220;
                } else if (roll === 5) {
                    botHedgehog.mode = 'ruffle';
                    botHedgehog.timer = 46;
                } else {
                    botHedgehog.mode = 'sniff';
                    botHedgehog.timer = 115 + roll * 10;
                }
            }
            if (botHedgehog.mode === 'walk') {
                const dx = botHedgehog.targetX - botHedgehog.x;
                if (Math.abs(dx) < 2) {
                    botHedgehog.mode = 'sniff';
                    botHedgehog.timer = 115;
                } else {
                    botHedgehog.dir = dx >= 0 ? 1 : -1;
                    const step = 0.17 * hDt;
                    botHedgehog.x = botClamp(botHedgehog.x + botHedgehog.dir * step, hMinX, hMaxX);
                    botHedgehog.walkCycle += step * 0.48;
                }
                hedgePose = (time % 5200) > 5040 ? 'walk_blink' : `walk_${Math.floor(botHedgehog.walkCycle) % 6}`;
            } else if (botHedgehog.mode === 'ruffle') {
                hedgePose = (Math.floor(time / 140) & 1) === 0 ? 'ruffle' : 'walk_0';
            } else {
                const snTick = (Math.floor(time / 250) & 1);
                hedgePose = snTick === 0 ? 'sniff_0' : 'sniff_1';
                showSniffPuff = snTick === 1 && ((Math.floor(time / 500) & 1) === 0);
            }
        }
    }

    const hx = Math.round(botHedgehog.x);
    const hy = getGroundY(hx, 'botanical', pw, ph) + 1 + hedgeOffsetY;
    pRect(hx - 10, hy, 21, 2, 'rgba(4, 8, 14, 0.34)');
    const hedgeImg = getBakedHedgehogSprite(hedgePose, light, botHedgehog.dir > 0);
    ctx.drawImage(hedgeImg, hx - 15, hy - 16);
    if (showSniffPuff) {
        pRect(hx + botHedgehog.dir * 15, hy - 6, 2, 1, 'rgba(255, 255, 255, 0.65)');
        pRect(hx + botHedgehog.dir * 17, hy - 8, 1, 1, 'rgba(255, 255, 255, 0.40)');
    }

    if (registerHitboxFn) {
        registerHitboxFn('botanical_hedgehog', hx - 16, hy - 18, hx + 16, hy + 4, 2);
    }

    void pushGpuWaterRipple;
}
