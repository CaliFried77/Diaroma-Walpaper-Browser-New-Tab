import { pw, ph, frameScale, creatures, pRect, ctx } from './07-habitat-state.js';
import { isLightMode } from './01-core-ui.js';
import { findAvailableStimulus } from './creature-utils.js';
import { getArcticLedges, ARCTIC_LEDGE_LINKS } from './arctic-geometry.js';
import { RasterBuffer } from './pixel-shaders.js';

/* PIXELARCTICFOX (af_v4) — Hand-Crafted Pixel-Art Arctic Foxes + Majestic Snowy Owl & Fork-Tailed Arctic Tern!
   - Foxes: True hand-crafted ASCII pixel-art matrices + slender 2-segment articulated legs + flowing brush tail
     (8-frame silky fox trot, cozy tail-curled sit with blinking, crouched stalk, arched ledge leap, playful
     fish-pounce & peer anti-clumping spacing — ZERO fat capsule blobs, ZERO harsh black box outlines!).
   - Sky Birds: Hand-drawn 1:1 native pixel-art Snowy Owl & Fork-Tailed Arctic Tern using multi-tier stepped
     feathered wings + organic flap-and-glide soaring rhythm (same craft as our Rainforest Macaws!). */

// ============================================================================
// BÖLÜM BAŞI: EL ÇİZİMİ PİKSEL-MATRİS KUTUP TİLKİSİ SPRITE MOTORU
// ============================================================================

const foxSpriteCache = new Map();

function fxHexToU32(hex, a = 255) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return ((a & 255) << 24) | (b << 16) | (g << 8) | r;
}

function fxCreateSurf(w, h) {
    const data = new Uint32Array(w * h);
    const setPx = (x, y, c) => {
        const ix = x | 0;
        const iy = y | 0;
        if (ix >= 0 && ix < w && iy >= 0 && iy < h) data[iy * w + ix] = c;
    };
    const fillRect = (x, y, rw, rh, c) => {
        const x0 = Math.max(0, Math.round(x));
        const y0 = Math.max(0, Math.round(y));
        const x1 = Math.min(w, Math.round(x) + Math.round(rw));
        const y1 = Math.min(h, Math.round(y) + Math.round(rh));
        for (let py = y0; py < y1; py++) {
            const row = py * w;
            for (let px = x0; px < x1; px++) data[row + px] = c;
        }
    };
    const stamp = (rows, ox, oy, cmap) => {
        for (let r = 0; r < rows.length; r++) {
            const line = rows[r];
            const py = oy + r;
            if (py < 0 || py >= h) continue;
            const rowOff = py * w;
            for (let c = 0; c < line.length; c++) {
                const ch = line[c];
                if (ch === '.' || ch === ' ') continue;
                const col = cmap[ch];
                if (!col) continue;
                const px = ox + c;
                if (px >= 0 && px < w) data[rowOff + px] = col;
            }
        }
    };
    const line = (x0, y0, x1, y1, col, thick = 1) => {
        const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.6));
        for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            const px = Math.round(x0 + (x1 - x0) * t);
            const py = Math.round(y0 + (y1 - y0) * t);
            setPx(px, py, col);
            if (thick > 1) setPx(px + 1, py, col);
        }
    };
    const toCanvas = (flipX) => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const cctx = c.getContext('2d');
        const img = (cctx && typeof cctx.createImageData === 'function') ? cctx.createImageData(w, h) : null;
        if (img && img.data && img.data.buffer) {
            const dst = new Uint32Array(img.data.buffer);
            if (!flipX) {
                dst.set(data);
            } else {
                for (let y = 0; y < h; y++) {
                    const row = y * w;
                    for (let x = 0; x < w; x++) dst[row + (w - 1 - x)] = data[row + x];
                }
            }
            cctx.putImageData(img, 0, 0);
        }
        return c;
    };
    return { setPx, fillRect, stamp, line, toCanvas };
}

// Dainty, sleek, unmistakably cute Arctic Fox upper torso & head (19x9px, facing RIGHT!)
const FOX_TORSO_TROT = [
    '.............p.w...',
    '............pm.wp..',
    '............rwwww..',
    '...........rwwgewwn',
    '.......rrrrwwwwmw..',
    '...rrrrwwwwwwww....',
    '..rwwmmmmmwwww.....',
    '.dwmmmmmmmmww......',
    '..ddmmm..ddm.......',
];

// Sleek upright sitting Arctic Fox with CLEAR silhouette gap to its big curving fluffy brush tail (22x14px)!
const FOX_SIT_NORMAL = [
    '............p.w.......',
    '...........pm.wp......',
    '...........rwwww......',
    '..........rwwgewwn....',
    '..........rwwwwmw.....',
    '.........rwwwwww......',
    '........rwwmmwww......',
    '.......rwwmmmmww......',
    '..rrr..rwwmmmmww......',
    '.rwwwr.rwwmmmmww......',
    'rwwwwwrrwwmmmmww......',
    'dwwwwwwwwwmmmmdw......',
    '.ddmwwwwwwwmm.dk......',
    '...ddmmmmdd...kk......',
];
const FOX_SIT_BLINK = FOX_SIT_NORMAL.map((row, idx) =>
    idx === 3 ? '..........rwwmmwwn....' : row
);

// Crouched playful stalk / pre-pounce Arctic Fox (22x10px)
const FOX_CROUCH = [
    '...............p.w....',
    '..............pm.wp...',
    '....rrr.......rwwww...',
    '..rrwwwrr....rwwgewwn.',
    '.rwwwwwwwrrrrwwwwmw...',
    '.dwwmmmmmmwwwwwwww....',
    '..ddmmmmmmmmmmwww.....',
    '...dm..ddmmm..dm......',
    '..kk..........kk......',
];

// Graceful arched aerodynamic leap (26x14px — nimble lithe fox, streaming snowy plume tail!)
const FOX_LEAP = [
    '..................p.w.....',
    '.................pm.wp....',
    '.................rwwww....',
    '...............rrwwgewwn..',
    '.........rrrrrrwwwwmw.....',
    '.....rrrrwwwwwwwwww.......',
    '..rrrwwwmmmmmmwwww..w.....',
    '.rwwwwwmmmmmmmmww....w....',
    '.dwwmmmdmmmmdddw......k...',
    '..ddm....ddm..............',
    '...dm.....dm..............',
    '..kk.....kk...............',
];

// Adorable springy snow-dive pounce onto flopping Arctic fish (24x15px)
const FOX_POUNCE = [
    '.rrr......................',
    'rwwwr.....................',
    'dwwwwr....................',
    '.dwwwmrr..................',
    '...dwwmmrrr...............',
    '.....dmmmmwwr....p.w......',
    '.....ddmmmmwwr..pm.wp.....',
    '......dm..dmmwwrrwwww.....',
    '.....dm....ddmwwrwwgewwn..',
    '....kk.......dwwrwwwwmw...',
    '...............ww..ww.....',
    '................kk..kk....',
];

const FOX_COATS = Object.freeze([
    {
        id: 'snow',
        deepD: '#4c6887', shadeD: '#9ab5d1', mainD: '#dceaf7', hiD: '#ffffff', earD: '#8ca5bf',
        deepN: '#1d3c63', shadeN: '#487aa6', mainN: '#a4d0ed', hiN: '#e8f6ff', earN: '#3c668f',
        rgb: [224, 242, 254],
    },
    {
        id: 'frost',
        deepD: '#6e5e4e', shadeD: '#baa894', mainD: '#ebe0d1', hiD: '#fffaf2', earD: '#9e8973',
        deepN: '#2b3752', shadeN: '#5b7091', mainN: '#b6c9de', hiN: '#edf4fc', earN: '#4a5c7a',
        rgb: [254, 243, 199],
    },
    {
        id: 'silver',
        deepD: '#3e5470', shadeD: '#7b94b0', mainD: '#c3d4e6', hiD: '#ebf3fa', earD: '#5d7694',
        deepN: '#183052', shadeN: '#39628c', mainN: '#84b5d9', hiN: '#c9e8fc', earN: '#2b5078',
        rgb: [186, 230, 253],
    },
]);

function getBakedArcticFox(pose, coat, light, flipX) {
    const key = `af_v5|${pose}|${coat.id}|${light ? 1 : 0}|${flipX ? 1 : 0}`;
    if (foxSpriteCache.has(key)) return foxSpriteCache.get(key);

    const W = 30;
    const H = 18;
    const s = fxCreateSurf(W, H);
    const cDeep = fxHexToU32(light ? coat.deepD : coat.deepN);
    const cShade = fxHexToU32(light ? coat.shadeD : coat.shadeN);
    const cMain = fxHexToU32(light ? coat.mainD : coat.mainN);
    const cHi = fxHexToU32(light ? coat.hiD : coat.hiN);
    const cEar = fxHexToU32(light ? coat.earD : coat.earN);
    const cDark = fxHexToU32('#0b1329');
    const cEyeW = fxHexToU32('#ffffff');

    const cmap = {
        k: cDark, d: cDeep, m: cShade, w: cMain, r: cHi, p: cEar, n: cDark, e: cDark, g: cEyeW,
    };

    if (pose === 'sit' || pose === 'sit_blink') {
        s.stamp(pose === 'sit_blink' ? FOX_SIT_BLINK : FOX_SIT_NORMAL, 4, 3, cmap);
    } else if (pose === 'crouch') {
        s.stamp(FOX_CROUCH, 4, 8, cmap);
    } else if (pose === 'leap') {
        s.stamp(FOX_LEAP, 2, 3, cmap);
    } else if (pose === 'pounce') {
        s.stamp(FOX_POUNCE, 3, 4, cmap);
    } else {
        // Silky 8-frame dainty Arctic Fox trot!
        const fIdx = Number(pose.split('_')[1]) || 0;
        const phAng = (fIdx / 8) * Math.PI * 2;
        const bob = Math.round(Math.sin(phAng * 2) * 0.5);
        const footY = 16;

        // 1. Lush undulating curved brush tail waving gracefully behind the hips!
        const tailWave = Math.sin(phAng + 0.6) * 1.4;
        for (let t = 0; t <= 9; t++) {
            const p = t / 9;
            const tx = 11 - t;
            const ty = Math.round(10 + bob - Math.sin(p * Math.PI * 0.85) * 2.0 + tailWave * p);
            const thick = p < 0.25 ? 2 : (p < 0.78 ? 3 : 2);
            s.fillRect(tx, ty, 1, thick, cMain);
            s.setPx(tx, ty, cHi);
            s.setPx(tx, ty + thick - 1, p > 0.65 ? cHi : cShade);
            if (p > 0.70) s.setPx(tx, ty + 1, cHi);
        }

        // 2. Dainty slender 2-segment fox legs with dark velvet winter paws!
        const nf = Math.sin(phAng) * 3.4;
        const ff = Math.sin(phAng + Math.PI) * 3.4;
        const nh = Math.sin(phAng + Math.PI * 0.85) * 3.2;
        const fh = Math.sin(phAng - Math.PI * 0.15) * 3.2;

        const nfL = Math.max(0, -Math.cos(phAng)) * 1.9;
        const ffL = Math.max(0, -Math.cos(phAng + Math.PI)) * 1.8;
        const nhL = Math.max(0, -Math.cos(phAng + Math.PI * 0.85)) * 1.7;
        const fhL = Math.max(0, -Math.cos(phAng - Math.PI * 0.15)) * 1.6;

        const drawFoxLeg = (hx, hy, fx, fy, isNear, isHind) => {
            const mx = (hx + fx) * 0.5 + (isHind ? -1.1 : 0.8);
            const my = (hy + fy) * 0.5 - 0.3;
            s.line(hx, hy, mx, my, isNear ? cMain : cShade, 1);
            s.line(mx, my, fx, fy - 1, isNear ? cShade : cDeep, 1);
            s.setPx(Math.round(fx), Math.round(fy - 1), cDeep);
            s.setPx(Math.round(fx + 1), Math.round(fy), cDark);
        };

        drawFoxLeg(13, 11 + bob, 13 + fh, footY - fhL, false, true);
        drawFoxLeg(20, 11 + bob, 20 + ff, footY - ffL, false, false);
        s.stamp(FOX_TORSO_TROT, 9, 3 + bob, cmap);
        drawFoxLeg(12, 11 + bob, 12 + nh, footY - nhL, true, true);
        drawFoxLeg(19, 11 + bob, 19 + nf, footY - nfL, true, false);
    }

    const img = s.toCanvas(flipX);
    if (foxSpriteCache.size > 160) foxSpriteCache.clear();
    foxSpriteCache.set(key, img);
    return img;
}

// ============================================================================
// BÖLÜM BAŞI: 1:1 EL ÇİZİMİ KAR BAYKUŞU & KUTUP SUMRUSU (ARCTIC TERN)
// ============================================================================

/**
 * Hand-drawn 1:1 pixel-art Arctic Sky Birds (af_v6) with silky-smooth continuous
 * 2-bone articulated wing kinematics (Shoulder → Carpal Wrist → Tapered Primary Feathers)
 * and smooth cosine flap-to-glide transitions (zero discrete frame snapping!).
 */
function drawHandCraftedArcticBird(bx, by, dir, phase, vy, species, light) {
    const colorToIdx = new Map();
    const idxPalette = [null];
    const getColIdx = (col) => {
        let idx = colorToIdx.get(col);
        if (!idx) {
            idx = idxPalette.length;
            idxPalette.push(col);
            colorToIdx.set(col, idx);
        }
        return idx;
    };

    // Smooth continuous periodic flap-then-soar cycle (zero abrupt snaps or dead zones!)
    const period = Math.PI * 10;
    const cycleRad = ((phase % period) + period) % period;
    let glideBlend = 0;
    if (cycleRad > Math.PI * 6.2 && cycleRad < Math.PI * 7.2) {
        glideBlend = 0.5 - 0.5 * Math.cos(cycleRad - Math.PI * 6.2);
    } else if (cycleRad >= Math.PI * 7.2 && cycleRad <= Math.PI * 8.8) {
        glideBlend = 1;
    } else if (cycleRad > Math.PI * 8.8 && cycleRad < Math.PI * 9.8) {
        glideBlend = 0.5 + 0.5 * Math.cos(cycleRad - Math.PI * 8.8);
    }

    // Natural avian wave: inner wrist leads, outer primary tips trail smoothly behind by ~0.72 rad
    const rawWrist = Math.max(-1, Math.min(1, Math.sin(phase) + 0.14 * Math.sin(phase * 2 - 0.6)));
    const rawTip = Math.max(-1, Math.min(1, Math.sin(phase - 0.72) + 0.10 * Math.sin((phase - 0.72) * 2 - 0.5)));
    const thermalBreath = Math.sin(phase * 0.42) * 0.05;
    const glideWrist = (species === 'tern' ? 0.30 : 0.22) + thermalBreath;
    const glideTip = (species === 'tern' ? 0.42 : 0.34) + Math.sin(phase * 0.42 - 0.4) * 0.06;

    const uWrist = rawWrist * (1 - glideBlend) + glideWrist * glideBlend;
    const uTip = rawTip * (1 - glideBlend) + glideTip * glideBlend;
    const bodyBob = Math.round(-uWrist * 1.15);
    const pitch = Math.max(-1, Math.min(1, Math.round(vy * 4.5)));

    RasterBuffer.begin(bx - 28, by - 22, 56, 44);
    const px = (rx, ry, w, h, col) => {
        const ix = Math.round(rx);
        const iy = Math.round(ry);
        const drawX = dir > 0 ? (bx + ix) : (bx - ix - w);
        RasterBuffer.plotSpanWorld(drawX, by + iy, w, h, getColIdx(col));
    };

    const drawArticulatedWing = (sx, sy, wx, wy, tx, ty, cRoot, cWrist, cTip, cols, isOwl, isNear) => {
        // Segment 1: Shoulder -> Carpal Wrist (inner secondary coverts)
        const armSteps = 10;
        for (let i = 0; i <= armSteps; i++) {
            const t = i / armSteps;
            const x = sx + (wx - sx) * t;
            const y = sy + (wy - sy) * t - Math.sin(t * Math.PI) * 0.65;
            const chord = Math.max(1, Math.round(cRoot + (cWrist - cRoot) * t));
            const topY = Math.round(y - chord * 0.45);
            if (isNear) {
                px(x, topY, 2, 1, cols.hi);
                if (chord >= 2) px(x, topY + 1, 2, Math.max(1, chord - 2), cols.mid);
                if (chord >= 3) {
                    const trailCol = (isOwl && i % 3 === 1) ? cols.bar : cols.shade;
                    px(x, topY + chord - 1, 2, 1, trailCol);
                }
            } else {
                px(x, topY, 2, 1, cols.mid);
                if (chord >= 2) px(x, topY + 1, 2, chord - 1, cols.shade);
            }
        }

        // Segment 2: Carpal Wrist -> Sweeping Primary Wingtip
        const handSteps = 12;
        for (let i = 1; i <= handSteps; i++) {
            const t = i / handSteps;
            const arch = Math.sin(t * Math.PI) * (isOwl ? 1.1 : 0.85);
            const x = wx + (tx - wx) * t;
            const y = wy + (ty - wy) * t - arch;
            const chord = Math.max(1, Math.round(cWrist + (cTip - cWrist) * Math.pow(t, 0.85)));
            const topY = Math.round(y - chord * 0.4);
            const isOuterTip = t > 0.76;
            const leadCol = isNear ? (isOuterTip ? cols.shade : cols.hi) : cols.shade;
            const bodyCol = isNear ? (isOuterTip ? cols.tip : cols.mid) : cols.tip;
            const edgeCol = isNear ? ((isOwl && i % 3 === 0) ? cols.bar : (t > 0.55 ? cols.tip : cols.shade)) : cols.tip;

            px(x, topY, isOuterTip ? 1 : 2, 1, leadCol);
            if (chord >= 2) {
                px(x, topY + 1, isOuterTip ? 1 : 2, Math.max(1, chord - 2), bodyCol);
                px(x, topY + chord - 1, isOuterTip ? 1 : 2, 1, edgeCol);
            }
        }

        // Crisp slotted primary tip feathers for authentic bird silhouette
        if (isOwl && isNear) {
            px(tx - 1, ty - 1, 2, 1, cols.tip);
            px(tx - 2, ty + 1, 2, 1, cols.tip);
            px(tx, ty + 2, 1, 1, cols.bar);
        } else if (!isOwl && isNear) {
            px(tx - 1, ty, 2, 1, cols.tip);
        }
    };

    if (species === 'tern') {
        // SLEEK FORK-TAILED ARCTIC TERN (Sterna paradisaea — silvery scimitar wings, charcoal cap & coral beak)
        const cols = {
            hi: light ? '#ffffff' : '#ebf7ff',
            mid: light ? '#d8e6f3' : '#b4d6ec',
            shade: light ? '#95b0ca' : '#6c9ec2',
            bar: light ? '#56728e' : '#3a6085',
            tip: light ? '#3f5770' : '#2a4a6b'
        };
        const cap = '#1e293b';
        const beak = '#ef4444';

        const sx = 0;
        const sy = -0.5 + bodyBob;
        const wx = sx - 3.4 - Math.abs(uWrist) * 0.8;
        const wy = sy - uWrist * 5.2 - 0.6;
        const tx = wx - 8.2 - (1 - Math.abs(uTip)) * 1.4;
        const ty = wy - uTip * 4.6 - uWrist * 0.9;

        // 1. Far scimitar wing (smooth 3D depth on both upstroke & downstroke)
        drawArticulatedWing(
            sx + 1.8, sy - 0.8,
            wx + 2.4, wy * 0.78 + sy * 0.22 - 0.6,
            tx + 4.0, ty * 0.76 + sy * 0.24 - 0.8,
            2.0, 1.5, 1.0, cols, false, false
        );

        // 2. Deeply forked graceful swallowtail (fans subtly on glide)
        const forkSpread = glideBlend > 0.3 ? 1 : 0;
        px(-6, 0 + bodyBob, 3, 1, cols.mid);
        px(-9, -1 + bodyBob, 3, 1, cols.hi);
        px(-11, -2 - forkSpread + bodyBob, 2, 1, cols.shade);
        px(-9, 1 + bodyBob, 3, 1, cols.mid);
        px(-11, 2 + forkSpread + bodyBob, 2, 1, cols.shade);

        // 3. Sleek streamlined seabird body, dark cap & crisp coral beak
        px(-4, -1 + bodyBob, 8, 2, cols.hi);
        px(-3, 1 + bodyBob, 6, 1, cols.mid);
        px(4, -2 + pitch + bodyBob, 3, 2, cols.hi);
        px(4, -3 + pitch + bodyBob, 3, 1, cap);
        px(6, -2 + pitch + bodyBob, 1, 1, '#090d16');
        px(7, -2 + pitch + bodyBob, 3, 1, beak);

        // 4. Near sweeping continuous 2-bone scimitar wing
        drawArticulatedWing(sx, sy, wx, wy, tx, ty, 2.5, 2.0, 1.0, cols, false, true);
    } else {
        // MAJESTIC SNOWY OWL (Bubo scandiacus — broad barred snowy wings, golden eye & serene silent glide)
        const cols = {
            hi: '#ffffff',
            mid: light ? '#e8f2fa' : '#cce4f5',
            shade: light ? '#a5bfd6' : '#79a8cc',
            bar: light ? '#556e87' : '#3a6285',
            tip: light ? '#3b5066' : '#254463'
        };
        const eyeGold = '#facc15';
        const dark = '#0f172a';

        const sx = 0.5;
        const sy = -0.5 + bodyBob;
        const wx = sx - 5.0 - Math.abs(uWrist) * 1.2;
        const wy = sy - uWrist * 5.6;
        const tx = wx - 7.0 - (1 - Math.abs(uTip)) * 2.0;
        const ty = wy - uTip * 5.0 - uWrist * 1.1;

        // 1. Far broad snowy wing (smoothly visible behind back & belly)
        drawArticulatedWing(
            sx + 2.2, sy - 0.8,
            wx + 2.8, wy * 0.78 + sy * 0.22 - 0.7,
            tx + 4.6, ty * 0.76 + sy * 0.24 - 0.9,
            2.8, 2.2, 1.0, cols, true, false
        );

        // 2. Broad rounded fanned snowy owl tail with faint barring
        px(-9, 0 + bodyBob, 4, 2, cols.mid);
        px(-10, 1 + bodyBob, 3, 1, cols.shade);
        px(-8, 1 + bodyBob, 1, 1, cols.bar);

        // 3. Plump aerodynamic snowy owl body + feathered tucked talons
        px(-5, -1 + bodyBob, 10, 3, cols.mid);
        px(-3, -2 + bodyBob, 7, 1, cols.hi);
        px(-4, 2 + bodyBob, 7, 1, cols.shade);
        px(-2, 3 + bodyBob, 2, 1, cols.bar);

        // 4. Sculpted round snowy owl facial disc + piercing golden eye + dark curved beak
        const hx = 4;
        const hy = -3 + pitch + bodyBob;
        px(hx, hy, 5, 4, cols.hi);
        px(hx + 1, hy - 1, 3, 1, cols.hi);
        px(hx, hy + 2, 2, 2, cols.mid);
        px(hx + 3, hy + 1, 1, 1, eyeGold);
        px(hx + 4, hy + 1, 1, 1, dark);
        px(hx + 5, hy + 2, 2, 1, dark);
        px(hx + 6, hy + 3, 1, 1, dark);

        // 5. Near broad continuous 2-bone Snowy Owl wing with authentic feather barring & slotted tips!
        drawArticulatedWing(sx, sy, wx, wy, tx, ty, 3.6, 3.0, 1.2, cols, true, true);
    }

    RasterBuffer.finalizeAndFlush(pRect, idxPalette, 0, false);
}

// ============================================================================
// BÖLÜM BAŞI: KUTUP TİLKİSİ, KAR BAYKUŞU & KUTUP SUMRUSU DAVRANIŞ SINIFI
// ============================================================================

let arcticSpawnCounter = 0;
const FOX_START_LEDGES = [0, 1, 4, 3, 6];

export class PixelArcticFox {
    constructor() {
        const idx = arcticSpawnCounter++;
        const slot = idx % 7;
        // 5 Hand-Crafted Arctic Foxes + 1 Majestic Snowy Owl + 1 Graceful Fork-Tailed Arctic Tern!
        this.isOwl = (slot === 5 || slot === 6);
        this.birdSpecies = slot === 6 ? 'tern' : 'owl';

        if (this.isOwl) {
            this.x = Math.random() * pw;
            this.baseYFrac = slot === 6 ? 0.34 : 0.20;
            this.y = Math.round(ph * this.baseYFrac);
            this.dir = slot === 6 ? -1 : 1;
            this.vx = this.dir * (slot === 6 ? 0.34 : 0.26);
            this.vy = 0;
            this.phase = Math.random() * Math.PI * 2;
            this.rgb = [224, 242, 254];
            return;
        }

        const ledges = getArcticLedges(pw, ph);
        this.ledgeId = FOX_START_LEDGES[slot % FOX_START_LEDGES.length];
        const l = ledges[this.ledgeId];
        const slotFrac = (slot === 0) ? 0.26 : (0.28 + (slot * 0.17) % 0.52);
        this.x = Math.round(l.x1 + 12 + Math.max(8, (l.x2 - l.x1 - 24)) * slotFrac);
        this.y = l.yFn(this.x);
        this.dir = Math.random() < 0.5 ? 1 : -1;
        this.state = (slot % 2 === 0) ? 'walk' : 'sit';
        this.stateTimer = 70 + Math.random() * 110;
        this.targetX = this.x;
        this.walkCycle = Math.random() * 8;
        this.phase = Math.random() * Math.PI * 2;
        this.coat = FOX_COATS[slot % FOX_COATS.length];
        this.rgb = this.coat.rgb;

        this.jumpStart = null;
        this.jumpEnd = null;
        this.jumpProgress = 0;
        this.jumpDuration = 28;
        this.nextLedgeId = this.ledgeId;
        this.pounceTimer = 0;
        this.crouchTimer = 0;
        this.snowPuffs = [];
        this.eatCooldown = 0;
    }

    getMaxLeapDx() {
        return Math.min(54, Math.round(pw * 0.12));
    }

    getMaxLeapDy() {
        return Math.round(ph * 0.23);
    }

    /** Pick an adjacent ledge reachable within a realistic nimble fox leap (never cross-screen!). */
    pickReachableRandomJump(ledges) {
        const maxDx = this.getMaxLeapDx();
        const maxDy = this.getMaxLeapDy();
        const links = (ARCTIC_LEDGE_LINKS[this.ledgeId] || []).filter((id) => id !== 2);
        const candidates = [];

        for (let i = 0; i < links.length; i++) {
            const nl = ledges[links[i]];
            if (!nl) continue;
            const lo = Math.max(nl.x1 + 10, this.x - maxDx);
            const hi = Math.min(nl.x2 - 10, this.x + maxDx);
            if (lo > hi) continue;
            const midX = (lo + hi) * 0.5;
            if (Math.abs(nl.yFn(midX) - this.y) > maxDy) continue;
            candidates.push({ id: nl.id, lo, hi });
        }
        if (candidates.length === 0) return null;
        const pick = candidates[Math.floor(Math.random() * candidates.length)];
        return {
            id: pick.id,
            x: pick.lo + Math.random() * (pick.hi - pick.lo)
        };
    }

    startJump(targetLedgeId, destX) {
        const ledges = getArcticLedges(pw, ph);
        const destLedge = ledges[targetLedgeId];
        if (!destLedge) return;
        const maxDx = this.getMaxLeapDx() + 4;
        const reachX = Math.max(this.x - maxDx, Math.min(this.x + maxDx, destX));
        const clampedX = Math.max(destLedge.x1 + 10, Math.min(destLedge.x2 - 10, reachX));
        const destY = destLedge.yFn(clampedX);

        this.state = 'jump';
        this.jumpStart = { x: this.x, y: this.y };
        this.jumpEnd = { x: clampedX, y: destY };
        this.jumpProgress = 0;
        const dist = Math.hypot(clampedX - this.x, destY - this.y);
        this.jumpDuration = Math.max(20, Math.min(38, Math.round(dist * 0.48)));
        this.nextLedgeId = targetLedgeId;
        this.dir = clampedX >= this.x ? 1 : -1;
    }

    update(time) {
        if (this.isOwl) {
            const isTern = this.birdSpecies === 'tern';
            this.phase += (isTern ? 0.135 : 0.095) * frameScale;
            this.x += this.vx * frameScale;
            // Graceful gentle thermal wave; Arctic Tern occasionally dips playfully down toward the frozen river!
            const targetY = isTern
                ? ph * (0.31 + Math.sin(time * 0.00052 + this.phase * 0.03) * 0.11)
                : ph * (0.19 + Math.sin(time * 0.00038 + this.phase * 0.025) * 0.05);
            const dy = (targetY - this.y) * 0.022;
            this.vy = Math.max(-0.22, Math.min(0.22, dy));
            this.y += this.vy * frameScale;
            if (this.x > pw + 26) this.x = -24;
            if (this.x < -26) this.x = pw + 24;
            this.y = Math.max(20, Math.min(ph * 0.48, this.y));
            this.dir = this.vx >= 0 ? 1 : -1;
            return;
        }

        const ledges = getArcticLedges(pw, ph);
        const curLedge = ledges[this.ledgeId] || ledges[0];
        if (this.eatCooldown > 0) this.eatCooldown = Math.max(0, this.eatCooldown - frameScale);

        // Keep grounded foxes strictly inside their snow ledge bounds (even after viewport resizes!)
        if (this.state !== 'jump') {
            this.x = Math.max(curLedge.x1 + 10, Math.min(curLedge.x2 - 10, this.x));
        }

        for (let i = this.snowPuffs.length - 1; i >= 0; i--) {
            this.snowPuffs[i].life -= frameScale;
            if (this.snowPuffs[i].life <= 0) this.snowPuffs.splice(i, 1);
        }

        if (this.state === 'jump') {
            this.jumpProgress += frameScale / Math.max(1, this.jumpDuration);
            if (this.jumpProgress >= 1) {
                this.x = this.jumpEnd.x;
                this.y = this.jumpEnd.y;
                this.ledgeId = this.nextLedgeId;
                this.state = 'sit';
                this.stateTimer = 45 + Math.random() * 80;
                this.snowPuffs.push({ x: this.x, y: this.y, life: 16 });
            } else {
                const t = this.jumpProgress;
                const arcH = Math.min(20, 9 + Math.abs(this.jumpEnd.y - this.jumpStart.y) * 0.25);
                this.x = this.jumpStart.x + (this.jumpEnd.x - this.jumpStart.x) * t;
                this.y = this.jumpStart.y + (this.jumpEnd.y - this.jumpStart.y) * t - Math.sin(t * Math.PI) * arcH;
            }
            return;
        }

        if (this.state === 'pounce') {
            this.pounceTimer -= frameScale;
            const prog = 1 - Math.max(0, this.pounceTimer / 28);
            const hop = Math.sin(prog * Math.PI) * 13;
            this.y = curLedge.yFn(this.x) - hop;
            if (this.pounceTimer <= 0) {
                this.y = curLedge.yFn(this.x);
                this.state = 'sit';
                this.stateTimer = 55;
                this.snowPuffs.push({ x: this.x + this.dir * 5, y: this.y, life: 18 });
            }
            return;
        }

        if (this.state === 'crouch') {
            this.crouchTimer -= frameScale;
            this.y = curLedge.yFn(this.x);
            if (this.crouchTimer <= 0) {
                this.state = 'pounce';
                this.pounceTimer = 28;
            }
            return;
        }

        // Look for flopping fresh Arctic fish (`type === 'cloudberry'`)
        const fish = findAvailableStimulus(this, 'cloudberry', Math.max(420, pw));
        if (fish) {
            let bestLedgeId = 0;
            let bestDist = Infinity;
            for (const l of ledges) {
                if (fish.x >= l.x1 - 8 && fish.x <= l.x2 + 8) {
                    const ly = l.yFn(Math.max(l.x1, Math.min(l.x2, fish.x)));
                    const d = Math.abs(ly - (fish.targetY || fish.y));
                    if (d < bestDist) { bestDist = d; bestLedgeId = l.id; }
                }
            }

            if (bestLedgeId === this.ledgeId) {
                const dx = fish.x - this.x;
                if (Math.abs(dx) < 16 && fish.landed) {
                    this.dir = dx >= 0 ? 1 : -1;
                    this.state = 'crouch';
                    this.crouchTimer = 14;
                    this.eatCooldown = 75;
                    fish.life = 14; // consumed right as fox lands its joyful pounce!
                    fish.claimedBy = this;
                    return;
                }
                this.state = 'walk';
                this.targetX = Math.max(curLedge.x1 + 10, Math.min(curLedge.x2 - 10, fish.x));
            } else {
                const maxDx = this.getMaxLeapDx();
                const maxDy = this.getMaxLeapDy();
                const links = ARCTIC_LEDGE_LINKS[this.ledgeId] || [];
                let hopId = null;
                if (links.includes(bestLedgeId)) {
                    const dl = ledges[bestLedgeId];
                    const sampleX = Math.max(dl.x1 + 10, Math.min(dl.x2 - 10, fish.x));
                    if (Math.abs(dl.yFn(sampleX) - this.y) <= maxDy) {
                        hopId = bestLedgeId;
                    }
                }
                if (hopId === null) {
                    // Step via intermediate ledge (e.g. 0 -> 4 -> 5 or 5 -> 4 -> 0) instead of super-leaping!
                    if (this.ledgeId === 0 && (bestLedgeId === 5 || bestLedgeId === 6)) hopId = 4;
                    else if (this.ledgeId === 0 && (bestLedgeId === 2 || bestLedgeId === 3)) hopId = 1;
                    else if (this.ledgeId === 5 && bestLedgeId === 0) hopId = 4;
                    else if (links.includes(0) && Math.abs(ledges[0].yFn(this.x) - this.y) <= maxDy) hopId = 0;
                    else if (links.length > 0) hopId = links[0];
                }
                if (hopId !== null && ledges[hopId]) {
                    const nh = ledges[hopId];
                    const desiredLandX = Math.max(nh.x1 + 10, Math.min(nh.x2 - 10, fish.x));
                    const takeoffX = Math.max(curLedge.x1 + 10, Math.min(curLedge.x2 - 10, desiredLandX));
                    // Walk cleanly to the jump-off point on our current ledge FIRST before leaping!
                    if (Math.abs(desiredLandX - this.x) > maxDx && Math.abs(takeoffX - this.x) > 8) {
                        this.state = 'walk';
                        this.targetX = takeoffX;
                    } else {
                        const safeLandX = Math.max(nh.x1 + 10, Math.min(nh.x2 - 10, Math.max(this.x - maxDx, Math.min(this.x + maxDx, desiredLandX))));
                        this.startJump(hopId, safeLandX);
                        return;
                    }
                }
            }
        }

        if (this.state === 'sit') {
            this.y = curLedge.yFn(this.x);
            this.stateTimer -= frameScale;
            if (this.stateTimer <= 0) {
                const jumpPick = Math.random() < 0.34 ? this.pickReachableRandomJump(ledges) : null;
                if (jumpPick) {
                    this.startJump(jumpPick.id, jumpPick.x);
                } else {
                    this.state = 'walk';
                    this.stateTimer = 90 + Math.random() * 140;
                    this.targetX = curLedge.x1 + 10 + Math.random() * Math.max(8, curLedge.x2 - curLedge.x1 - 20);
                }
            }
            return;
        }

        this.phase += 0.16 * frameScale;
        this.stateTimer -= frameScale;

        // Soft peer anti-clumping repulsion on the same ledge!
        if (!fish) {
            for (let j = 0; j < creatures.length; j++) {
                const other = creatures[j];
                if (!other || other === this || other.isOwl || other.ledgeId !== this.ledgeId) continue;
                const sep = this.x - other.x;
                if (Math.abs(sep) < 26) {
                    this.targetX = Math.max(curLedge.x1 + 12, Math.min(curLedge.x2 - 12, this.x + (sep >= 0 ? 34 : -34)));
                }
            }
        }

        const dx = this.targetX - this.x;
        if (Math.abs(dx) > 4) {
            this.dir = dx >= 0 ? 1 : -1;
            const walkSpd = fish ? 0.48 : 0.26;
            const step = walkSpd * frameScale;
            this.x += this.dir * step;
            this.x = Math.max(curLedge.x1 + 8, Math.min(curLedge.x2 - 8, this.x));
            this.y = curLedge.yFn(this.x);
            this.walkCycle += step * 0.42;
        } else {
            const jumpPick = Math.random() < 0.36 ? this.pickReachableRandomJump(ledges) : null;
            if (jumpPick) {
                this.startJump(jumpPick.id, jumpPick.x);
            } else {
                this.state = 'sit';
                this.stateTimer = 75 + Math.random() * 110;
                this.dir = (this.x < pw * 0.5) ? 1 : -1;
            }
        }
    }

    draw(time = 0) {
        const bx = Math.round(this.x);
        const by = Math.round(this.y);
        const dir = this.dir;

        if (this.isOwl) {
            drawHandCraftedArcticBird(bx, by, dir, this.phase, this.vy, this.birdSpecies, isLightMode);
            return;
        }

        for (const sp of this.snowPuffs) {
            const rise = Math.round((16 - sp.life) * 0.24);
            pRect(sp.x - 4, sp.y - 2 - rise, 2, 1, 'rgba(255, 255, 255, 0.85)');
            pRect(sp.x + 2, sp.y - 3 - rise, 2, 1, 'rgba(224, 242, 254, 0.75)');
            pRect(sp.x, sp.y - 4 - rise, 1, 1, 'rgba(255, 255, 255, 0.60)');
        }

        if (this.state !== 'jump') {
            pRect(bx - 6, by - 1, 13, 2, 'rgba(15, 23, 42, 0.25)');
        }

        const isBlink = this.state === 'sit' && ((time + Math.round(this.phase * 900)) % 4800) > 4640;
        const foxPose = this.state === 'sit'
            ? (isBlink ? 'sit_blink' : 'sit')
            : (this.state === 'crouch'
                ? 'crouch'
                : (this.state === 'jump'
                    ? 'leap'
                    : (this.state === 'pounce'
                        ? 'pounce'
                        : `trot_${Math.floor(this.walkCycle) % 8}`)));

        const img = getBakedArcticFox(foxPose, this.coat, isLightMode, dir < 0);
        ctx.drawImage(img, bx - 15, by - 16);
    }
}

// ============================================================================
// BÖLÜM SONU: EL ÇİZİMİ KUTUP TİLKİSİ, KAR BAYKUŞU & KUTUP SUMRUSU (AF_V6)
// ============================================================================
