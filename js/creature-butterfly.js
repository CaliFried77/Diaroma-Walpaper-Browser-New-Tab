import { pw, ph, frameScale, frameChance, flora, creatures, pRect, ctx } from './07-habitat-state.js';
import { isLightMode } from './01-core-ui.js';
import { findAvailableStimulus } from './creature-utils.js';
import { getGroundY } from './habitat-geometry.js';

/* PIXELBUTTERFLY — High-Detail 38x38px True-Pixel 360°-Heading Butterflies
   - Larger, unhurried, museum-grade butterflies rendered at true 1px detail (38x38px
     inverse-mapped sprite cache, NOT upscaled blocky pixels!).
   - 5 distinct entomological wing architectures (not identical recolors!):
     * morpho      — Blue Morpho: indigo velvet border + twin icy pearl dots + shimmering cyan disc
     * monarch     — Monarch: stained-glass dark radial vein cells + golden-tangerine panes + ivory margin dots
     * swallowtail — Tiger Swallowtail: buttercup-gold wings + charcoal tiger bars + cobalt/ruby eyespots + twin tails
     * emerald     — Emerald Birdwing: forest-jade border + chartreuse-malachite sunlit bands + gold eyespots
     * amethyst    — Purple Emperor: deep royal plum scalloped border + orchid/rose shimmer + lacy swallowtail tails
   - Stays gracefully fluttering across the garden in all weather (zero rain sheltering).
   - Calm, dreamy gliding pace (0.38..0.54 px/frame) with responsive 1.80x chase burst for blossoms. */

// ============================================================================
// BÖLÜM BAŞI: YÜKSEK DETAYLI 38x38px 360° TERS-EŞLEMELİ KELEBEK MOTORU & LRU
// ============================================================================

const BFLY_SPECIES = Object.freeze({
    morpho: {
        pattern: 'morpho',
        border: '#0a2242',
        vein: '#0369a1',
        base: '#0284c7',
        mid: '#38bdf8',
        hi: '#bae6fd',
        rim: '#f0f9ff',
        accent: '#7dd3fc',
        eye: '#fde047',
        eyeRing: '#0f172a',
        under: '#5c4033',
        body: '#152033',
        hasTail: false,
        rgb: [56, 189, 248],
    },
    monarch: {
        pattern: 'monarch',
        border: '#24110b',
        vein: '#2b140c',
        base: '#c2410c',
        mid: '#f97316',
        hi: '#fbbf24',
        rim: '#fffbeb',
        accent: '#fde68a',
        eye: '#fef08a',
        eyeRing: '#3b1508',
        under: '#a35224',
        body: '#1c110d',
        hasTail: false,
        rgb: [251, 146, 60],
    },
    swallowtail: {
        pattern: 'swallowtail',
        border: '#261d0a',
        vein: '#3d2c0b',
        base: '#d99a08',
        mid: '#facc15',
        hi: '#fef08a',
        rim: '#ffffff',
        accent: '#38bdf8',
        eye: '#ef4444',
        eyeRing: '#1e293b',
        under: '#bfa856',
        body: '#211c12',
        hasTail: true,
        rgb: [250, 204, 21],
    },
    emerald: {
        pattern: 'emerald',
        border: '#07291e',
        vein: '#065f46',
        base: '#059669',
        mid: '#34d399',
        hi: '#a7f3d0',
        rim: '#ecfdf5',
        accent: '#bef264',
        eye: '#fde047',
        eyeRing: '#064e3b',
        under: '#275948',
        body: '#0f211b',
        hasTail: false,
        rgb: [52, 211, 153],
    },
    amethyst: {
        pattern: 'amethyst',
        border: '#240c40',
        vein: '#581c87',
        base: '#7e22ce',
        mid: '#c084fc',
        hi: '#f5d0fe',
        rim: '#ffffff',
        accent: '#f472b6',
        eye: '#fde047',
        eyeRing: '#3b0764',
        under: '#533075',
        body: '#1d102e',
        hasTail: true,
        rgb: [192, 132, 252],
    },
});

const BFLY_SPECIES_KEYS = ['morpho', 'monarch', 'swallowtail', 'emerald', 'amethyst'];
const BFLY_ANGLE_STEPS = 24;
const BFLY_FLAP_LEVELS = [0.40, 0.50, 0.60, 0.71, 0.81, 0.91, 1.00];
const BFLY_SPRITE_SIZE = 38;
const BFLY_SPRITE_HALF = 19;
const BFLY_MAX_CACHE = 380;
const BFLY_SPRITE_CACHE = new Map();

function bflyHexToU32(hex) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return (255 << 24) | (b << 16) | (g << 8) | r;
}

function bflyLruGet(key) {
    if (!BFLY_SPRITE_CACHE.has(key)) return undefined;
    const val = BFLY_SPRITE_CACHE.get(key);
    BFLY_SPRITE_CACHE.delete(key);
    BFLY_SPRITE_CACHE.set(key, val);
    return val;
}

function bflyLruSet(key, val) {
    if (BFLY_SPRITE_CACHE.has(key)) BFLY_SPRITE_CACHE.delete(key);
    BFLY_SPRITE_CACHE.set(key, val);
    while (BFLY_SPRITE_CACHE.size > BFLY_MAX_CACHE) {
        const oldest = BFLY_SPRITE_CACHE.keys().next().value;
        BFLY_SPRITE_CACHE.delete(oldest);
    }
}

function bflyBuildPaletteU32(pal) {
    return {
        border: bflyHexToU32(pal.border),
        vein: bflyHexToU32(pal.vein),
        base: bflyHexToU32(pal.base),
        mid: bflyHexToU32(pal.mid),
        hi: bflyHexToU32(pal.hi),
        rim: bflyHexToU32(pal.rim),
        accent: bflyHexToU32(pal.accent),
        eye: bflyHexToU32(pal.eye),
        eyeRing: bflyHexToU32(pal.eyeRing),
        under: bflyHexToU32(pal.under),
        body: bflyHexToU32(pal.body),
        bodyHi: bflyHexToU32('#475569'),
        gold: bflyHexToU32('#fde047'),
    };
}

/**
 * Evaluates high-detail anatomical 4-lobed butterfly pixel at body-space coordinates
 * inside a 38x38px true-pixel sprite canvas (ZERO block upscaling!).
 *   v: forward-back axis (+v = head/antennae, -v = abdomen/tails)
 *   wAbs: perpendicular distance from centerline
 *   flap: wing open ratio in [0.40..1.00]
 */
function bflySampleFlightPixel(v, wAbs, flap, pal, c) {
    // 1. Velvet thorax, segmented tapered abdomen & head with specular eye/collar
    if (v >= -6.6 && v <= 3.3) {
        let halfBody;
        if (v > 1.7) {
            halfBody = 1.15 - Math.abs(v - 2.4) * 0.42; // rounded head
        } else if (v > -1.4) {
            halfBody = 1.32 - Math.abs(v - 0.1) * 0.18; // sculpted velvet thorax
        } else {
            halfBody = Math.max(0.38, 0.96 - (-1.4 - v) * 0.11); // tapered abdomen
        }
        if (wAbs <= halfBody) {
            if (v >= 2.0 && v <= 2.9 && wAbs >= 0.45 && wAbs <= 1.05) return c.hi; // tiny compound eye glint
            if (v >= 0.6 && v <= 1.4 && wAbs < 0.65) return c.bodyHi; // sunlit thorax collar
            if (v < -1.5 && ((Math.round(v * -1.4) & 1) === 0) && wAbs < 0.55) return c.bodyHi; // abdomen segment
            return c.body;
        }
    }

    // 2. Graceful flaring curved antennae with distinct clubbed tips
    if (v >= 3.0 && v <= 7.4) {
        const tAnt = (v - 3.0) / 4.4;
        const antTarget = 0.55 + Math.pow(tAnt, 1.18) * 3.15;
        const antHalfW = v >= 6.4 ? 0.68 : 0.44;
        if (Math.abs(wAbs - antTarget) <= antHalfW) {
            return v >= 6.5 ? c.hi : c.body;
        }
    }

    // 3. Detailed species-specific 4-lobed wings (inverse-foreshortened by continuous flap)
    const u = wAbs / flap;
    const isGlint = flap < 0.68;
    const pat = pal.pattern;

    // --- FOREWING: Wide graceful sweeping teardrop upper lobe (u in [0.80..13.8]) ---
    if (u >= 0.80 && u <= 13.8) {
        const s = (u - 0.80) / 13.0;
        const vMid = 0.45 + 4.25 * Math.pow(s, 0.80);
        const hFw = 3.92 * Math.pow(Math.max(0, 1 - s), 0.44) * (0.38 + 0.80 * Math.sin(s * Math.PI * 0.88));
        const distFw = Math.abs(v - vMid);
        if (hFw > 0.25 && distFw <= hFw) {
            const edgeRatio = distFw / hFw;
            const signedV = (v - vMid) / hFw; // +1 = leading front costa, -1 = trailing inner margin
            const outerMargin = s > 0.80 || edgeRatio > 0.77 || (signedV > 0.72 && s > 0.15);

            if (outerMargin) {
                // Staggered pearl/ivory marginal spots along outer wing rim!
                if (flap >= 0.52 && s > 0.54 && s < 0.94 && edgeRatio > 0.52 && edgeRatio < 0.92 && signedV < 0.78) {
                    const spotWave = Math.sin(v * 2.15 + u * 0.65);
                    if (spotWave > 0.74) return c.rim;
                    if (pat === 'monarch' && spotWave < -0.78 && s > 0.76) return c.accent;
                }
                return c.border;
            }

            // Species-distinct wing architecture inside the forewing!
            const ang = Math.atan2(v - 0.35, u);
            if (pat === 'monarch') {
                // Iconic black-veined stained-glass Monarch cells
                const radialVein = Math.abs(Math.sin(ang * 11.5)) > 0.92;
                const cellArc = Math.abs(s - 0.56) < 0.038 && signedV > -0.45;
                if (radialVein || cellArc) return c.vein;
                if (s > 0.26 && s < 0.62 && signedV > -0.1) return isGlint ? c.rim : c.hi;
                if (s > 0.12 && s < 0.76) return isGlint ? c.hi : c.mid;
                return c.base;
            }

            if (pat === 'swallowtail') {
                // Tiger Swallowtail bold dark charcoal bars from leading edge + fine veins
                const tigerBar1 = s > 0.20 && s < 0.32 && signedV > 0.05;
                const tigerBar2 = s > 0.44 && s < 0.55 && signedV > -0.15;
                const tigerBar3 = s > 0.66 && s < 0.75 && signedV > 0.12;
                if (tigerBar1 || tigerBar2 || tigerBar3) return c.border;
                if (s > 0.22 && Math.abs(Math.sin(ang * 10.5)) > 0.955) return c.vein;
                if (s > 0.16 && s < 0.68 && signedV > -0.25) return isGlint ? c.rim : c.hi;
                return c.mid;
            }

            // Morpho / Emerald / Amethyst iridescent multi-band sheen + fine radial veins
            if (s > 0.20 && s < 0.78 && Math.abs(Math.sin(ang * 10.0)) > 0.95) return c.vein;
            if (s > 0.28 && s < 0.58 && signedV > -0.10) return isGlint ? c.rim : c.hi;
            if (s > 0.56 && s < 0.76 && signedV > 0.15) return c.accent;
            if (s > 0.14 && s < 0.76) return isGlint ? c.hi : c.mid;
            return c.base;
        }
    }

    // --- HINDWING: Rounded scalloped lower lobe (u in [0.60..9.6]) ---
    if (u >= 0.60 && u <= 9.6) {
        const sh = (u - 0.60) / 9.0;
        const vhMid = -2.05 - 3.15 * Math.sin(sh * Math.PI * 0.66);
        const scallop = 0.42 * Math.sin(sh * Math.PI * 3.5);
        const hHw = (3.65 + scallop) * Math.pow(Math.max(0, 1 - sh), 0.48) * (0.50 + 0.62 * Math.sin(sh * Math.PI * 0.86));
        const distHw = Math.abs(v - vhMid);
        if (hHw > 0.22 && distHw <= hHw) {
            const edgeRatio = distHw / hHw;
            const eyeDist = Math.hypot(u - 4.8, v + 5.1);

            // Ornate ringed jewel eyespot on each hindwing!
            if (eyeDist < 0.72) return c.rim;
            if (eyeDist < 1.32) return c.eye;
            if (eyeDist < 1.85) return c.eyeRing;

            // Swallowtail cobalt-blue iridescent crescent scales along dark hindwing margin!
            if (pat === 'swallowtail' && edgeRatio > 0.56 && edgeRatio <= 0.80 && sh > 0.22 && sh < 0.84 && v < vhMid) {
                return (Math.round(u * 1.4) & 1) === 0 ? c.accent : c.border;
            }

            if (edgeRatio > 0.76 || sh > 0.80) {
                if (flap >= 0.52 && sh > 0.42 && edgeRatio > 0.56 && Math.sin(u * 2.1 + v * 1.2) > 0.70) return c.rim;
                return c.border;
            }

            const angH = Math.atan2(v + 1.5, u);
            if (pat === 'monarch' && Math.abs(Math.sin(angH * 9.5)) > 0.92) return c.vein;
            if (sh > 0.22 && sh < 0.66) return isGlint ? c.hi : c.mid;
            return c.base;
        }
    }

    // --- TWIN GRACEFUL CURVED SWALLOWTAIL STREAMERS (Swallowtail & Amethyst) ---
    if (pal.hasTail && v <= -6.4 && v >= -11.4) {
        const tTail = (-6.4 - v) / 5.0;
        const tailU = 4.4 + tTail * 1.65 + Math.sin(tTail * Math.PI) * 0.45;
        const tailHalfW = 0.82 - tTail * 0.34;
        if (Math.abs(u - tailU) <= tailHalfW) {
            if (v < -10.1) return c.rim;
            return tTail > 0.45 && Math.abs(u - tailU) < 0.28 ? c.accent : c.border;
        }
    }

    return 0;
}

/**
 * Renders a detailed 38x38px side-profile folded-wing butterfly sipping nectar on a flower (facing RIGHT).
 */
function bflyRenderPerchedSurface(speciesKey, flapIdx, flipX) {
    const pal = BFLY_SPECIES[speciesKey] || BFLY_SPECIES.morpho;
    const c = bflyBuildPaletteU32(pal);
    const w = BFLY_SPRITE_SIZE;
    const h = BFLY_SPRITE_SIZE;
    const data = new Uint32Array(w * h);

    const breathe = flapIdx / (BFLY_FLAP_LEVELS.length - 1);
    const cx = 19.0;
    const cy = 22.5;

    for (let py = 0; py < h; py++) {
        for (let px = 0; px < w; px++) {
            const rx = flipX ? (w - 1 - px) : px;
            const dx = rx - cx;
            const dy = py - cy;
            let col = 0;

            // 3 delicate articulated legs resting gracefully on the blossom petal
            if (dy >= 1.8 && dy <= 5.4) {
                const tLeg = (dy - 1.8) / 3.6;
                if (
                    Math.abs(dx - (-1.4 - tLeg * 1.1)) < 0.46 ||
                    Math.abs(dx - (0.6 - tLeg * 0.3)) < 0.46 ||
                    Math.abs(dx - (2.4 + tLeg * 1.2)) < 0.46
                ) {
                    col = c.body;
                }
            }

            // Sculpted tilted thorax + tapered segmented abdomen + head
            if (dx >= -5.6 && dx <= 4.0) {
                const bodyY = -0.24 * dx + 0.6;
                const halfH = dx > 2.2 ? 1.1 : (dx > -1.0 ? 1.25 : Math.max(0.45, 0.95 - (-1.0 - dx) * 0.11));
                if (Math.abs(dy - bodyY) <= halfH) {
                    if (dx >= 2.7 && dy < bodyY) col = c.hi;
                    else if (dx < -1.4 && (Math.round(-dx) & 1) === 0 && Math.abs(dy - bodyY) < 0.45) col = c.bodyHi;
                    else col = c.body;
                }
            }

            // Curled golden nectar proboscis sipping downward + graceful flaring antennae upward
            if (dx >= 3.8 && dx <= 6.8 && Math.abs(dy - (0.4 + (dx - 3.8) * 1.25)) <= 0.46) {
                col = c.gold;
            }
            if (dx >= 3.4 && dx <= 7.8 && Math.abs(dy - (-0.8 - (dx - 3.4) * 0.98)) <= 0.48) {
                col = dx > 6.8 ? c.hi : c.body;
            }

            // Detailed folded upright forewing + lower hindwing sweeping back & upward (-x, -y)
            if (!col) {
                const ang = -0.66 - breathe * 0.16;
                const ca = Math.cos(ang);
                const sa = Math.sin(ang);
                const wx = -(dx * ca + dy * sa);
                const wy = -dx * sa + dy * ca;
                if (wx >= 0.6 && wx <= 14.2) {
                    const s = (wx - 0.6) / 13.6;
                    const halfH = (3.85 + breathe * 0.9) * Math.pow(Math.max(0, 1 - s), 0.46) * (0.44 + 0.74 * Math.sin(s * Math.PI * 0.86));
                    const dW = Math.abs(wy + 0.85 * s);
                    if (halfH > 0.25 && dW <= halfH) {
                        const edge = dW / halfH;
                        const eyeD = Math.hypot(wx - 5.8, wy + 1.2);
                        if (eyeD < 0.65) col = c.rim;
                        else if (eyeD < 1.25) col = c.eye;
                        else if (eyeD < 1.75) col = c.eyeRing;
                        else if (edge > 0.78 || s > 0.83) {
                            col = (s > 0.58 && Math.sin(wx * 2.0 + wy * 1.5) > 0.65) ? c.rim : c.border;
                        } else if (wy > 0.9 && s < 0.66) {
                            col = c.under;
                        } else if (pal.pattern === 'monarch' && Math.abs(Math.sin(Math.atan2(wy, wx) * 10.0)) > 0.92) {
                            col = c.vein;
                        } else if (s > 0.24 && s < 0.70 && wy < 0.3) {
                            col = c.hi;
                        } else {
                            col = c.mid;
                        }
                    }
                }
                if (!col && pal.hasTail && dx >= -9.2 && dx <= -4.4 && dy >= 0.4 && dy <= 5.2) {
                    if (Math.abs((dx + 4.8) + (dy - 0.4) * 0.88) < 0.68) {
                        col = dy > 4.0 ? c.rim : c.border;
                    }
                }
            }

            if (col) data[py * w + px] = col;
        }
    }

    const canvasEl = document.createElement('canvas');
    canvasEl.width = w;
    canvasEl.height = h;
    const cctx = canvasEl.getContext('2d');
    const imgData = (cctx && typeof cctx.createImageData === 'function')
        ? cctx.createImageData(w, h)
        : null;
    if (imgData && imgData.data && imgData.data.buffer) {
        new Uint32Array(imgData.data.buffer).set(data);
        cctx.putImageData(imgData, 0, 0);
    }
    return canvasEl;
}

function getBflyRotatedSprite(speciesKey, angleIdx, flapIdx, isPerched, flipX, light) {
    const key = isPerched
        ? `v5p|${speciesKey}|${flapIdx}|${flipX ? 1 : 0}|${light ? 1 : 0}`
        : `v5f|${speciesKey}|${angleIdx}|${flapIdx}|${light ? 1 : 0}`;
    const cached = bflyLruGet(key);
    if (cached) return cached;

    let canvasEl;
    if (isPerched) {
        canvasEl = bflyRenderPerchedSurface(speciesKey, flapIdx, flipX);
    } else {
        const pal = BFLY_SPECIES[speciesKey] || BFLY_SPECIES.morpho;
        const c = bflyBuildPaletteU32(pal);
        const w = BFLY_SPRITE_SIZE;
        const h = BFLY_SPRITE_SIZE;
        const data = new Uint32Array(w * h);

        const angle = (angleIdx / BFLY_ANGLE_STEPS) * Math.PI * 2;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const flap = BFLY_FLAP_LEVELS[flapIdx] || 0.81;
        const center = BFLY_SPRITE_HALF - 0.5;

        for (let py = 0; py < h; py++) {
            const dy = py - center;
            const row = py * w;
            for (let px = 0; px < w; px++) {
                const dx = px - center;
                // Hole-free inverse rotation into body coordinates
                const v = dx * cos + dy * sin;
                const wAbs = Math.abs(-dx * sin + dy * cos);
                const col = bflySampleFlightPixel(v, wAbs, flap, pal, c);
                if (col) data[row + px] = col;
            }
        }

        canvasEl = document.createElement('canvas');
        canvasEl.width = w;
        canvasEl.height = h;
        const cctx = canvasEl.getContext('2d');
        const imgData = (cctx && typeof cctx.createImageData === 'function')
            ? cctx.createImageData(w, h)
            : null;
        if (imgData && imgData.data && imgData.data.buffer) {
            new Uint32Array(imgData.data.buffer).set(data);
            cctx.putImageData(imgData, 0, 0);
        }
    }

    bflyLruSet(key, canvasEl);
    return canvasEl;
}

// ============================================================================
// BÖLÜM BAŞI: DENGELİ DAĞILIMLI SAKİN SÜZÜLÜŞ & DOĞAL NEKTAR EMME YAPAY ZEKASI
// ============================================================================

const BFLY_HOME_LANES = [0.12, 0.25, 0.38, 0.50, 0.62, 0.75, 0.88, 0.20, 0.70, 0.44];
let bflySpawnSlot = 0;

export class PixelButterfly {
    constructor() {
        const slot = bflySpawnSlot++;
        this.speciesKey = BFLY_SPECIES_KEYS[slot % BFLY_SPECIES_KEYS.length];
        this.pal = BFLY_SPECIES[this.speciesKey];
        this.rgb = this.pal.rgb;

        // Evenly staggered home territory across the whole garden (prevents one-sided clumping!)
        this.homeXFrac = BFLY_HOME_LANES[slot % BFLY_HOME_LANES.length];
        const laneX = this.homeXFrac * Math.max(80, pw);
        this.x = Math.max(28, Math.min(pw - 28, laneX + (Math.random() - 0.5) * 44));
        const gy = getGroundY(this.x, 'botanical', pw, ph);
        this.y = 38 + Math.random() * Math.max(24, gy - 66);

        this.dir = Math.random() < 0.5 ? 1 : -1;
        this.angle = this.dir > 0 ? (Math.random() - 0.5) * 0.72 : Math.PI + (Math.random() - 0.5) * 0.72;
        this.targetAngle = this.angle;
        // Calm, dreamy botanical glide speed with strong chase burst for clicked blossoms
        this.speed = 0.38 + Math.random() * 0.16;
        this.phase = Math.random() * Math.PI * 2;
        this.sipTimer = 0;
        this.eatCooldown = 20 + Math.floor(Math.random() * 40);
        this.perchedFlower = null;
        this.sipBlossom = null;
        this.sipOrbit = 0;
        this.dustMotes = [];
    }

    update() {
        if (this.eatCooldown > 0) this.eatCooldown = Math.max(0, this.eatCooldown - frameScale);

        for (let i = this.dustMotes.length - 1; i >= 0; i--) {
            const m = this.dustMotes[i];
            m.x += (m.vx || 0) * frameScale;
            m.y += (m.vy !== undefined ? m.vy : 0.06) * frameScale;
            m.life -= frameScale;
            if (m.life <= 0) this.dustMotes.splice(i, 1);
        }

        const blossom = this.sipBlossom
            ? null
            : findAvailableStimulus(this, 'floating_blossom', Math.max(460, pw * 0.88));
        if (blossom && this.perchedFlower) {
            this.perchedFlower.bflyWeight = 0;
            this.perchedFlower = null;
            this.sipTimer = 0;
        }

        if (this.sipTimer > 0) {
            this.sipTimer = Math.max(0, this.sipTimer - frameScale);

            if (this.sipBlossom) {
                // Graceful HOVERING feed right beside the blossom (never freezes with dangling legs in mid-air!)
                this.phase += 0.25 * frameScale;
                this.sipOrbit += 0.11 * frameScale;
                this.sipBlossom.beingSipped = true;
                this.sipBlossom.life = Math.max(this.sipBlossom.life, this.sipTimer + 4);
                const hoverSide = this.dir >= 0 ? -1 : 1;
                const desiredX = this.sipBlossom.x + hoverSide * 5 + Math.cos(this.sipOrbit) * 2.2;
                const desiredY = this.sipBlossom.y - 5 + Math.sin(this.sipOrbit * 1.4) * 2.0;
                this.x += (desiredX - this.x) * Math.min(1, 0.22 * frameScale);
                this.y += (desiredY - this.y) * Math.min(1, 0.22 * frameScale);
                this.angle = Math.atan2(this.sipBlossom.y - this.y, this.sipBlossom.x - this.x);
                if (frameChance(0.24)) {
                    this.dustMotes.push({
                        x: this.sipBlossom.x + (Math.random() - 0.5) * 6,
                        y: this.sipBlossom.y - 2 + (Math.random() - 0.5) * 4,
                        vx: (Math.random() - 0.5) * 0.12,
                        vy: -0.10 - Math.random() * 0.06,
                        gold: true,
                        life: 20,
                    });
                }
            } else if (this.perchedFlower) {
                this.phase += 0.055 * frameScale;
                this.perchedFlower.bflyWeight = 1;
                const tx = this.perchedFlower.tipX !== undefined ? this.perchedFlower.tipX : this.perchedFlower.x;
                const ty = this.perchedFlower.tipY !== undefined
                    ? this.perchedFlower.tipY
                    : (getGroundY(this.perchedFlower.x, 'botanical', pw, ph) - (this.perchedFlower.h || 18));
                this.x = tx;
                this.y = ty - 5;
            }

            if (this.sipTimer === 0) {
                if (this.perchedFlower) this.perchedFlower.bflyWeight = 0;
                if (this.sipBlossom) {
                    this.sipBlossom.life = 0;
                    this.sipBlossom.beingSipped = false;
                    for (let d = 0; d < 4; d++) {
                        this.dustMotes.push({
                            x: this.sipBlossom.x + (Math.random() - 0.5) * 8,
                            y: this.sipBlossom.y + (Math.random() - 0.5) * 6,
                            vx: (Math.random() - 0.5) * 0.20,
                            vy: -0.12 + Math.random() * 0.10,
                            gold: d % 2 === 0,
                            life: 26,
                        });
                    }
                }
                this.perchedFlower = null;
                this.sipBlossom = null;
                this.targetAngle = -Math.PI * 0.5 + (Math.random() - 0.5) * 1.4;
                this.eatCooldown = 80 + Math.floor(Math.random() * 45);
            }
            return;
        }

        const flapRate = blossom ? 0.27 : 0.175;
        this.phase += flapRate * frameScale;

        if (blossom) {
            const dx = blossom.x - this.x;
            const dy = (blossom.y - 5) - this.y;
            const dist = Math.hypot(dx, dy);
            this.targetAngle = Math.atan2(dy, dx);
            if (dist < 11) {
                this.sipBlossom = blossom;
                this.sipOrbit = 0;
                blossom.claimedBy = this;
                blossom.beingSipped = true;
                this.sipTimer = 44;
                return;
            }
        } else {
            // Soft horizontal territory balancing + gentle peer repulsion so butterflies NEVER clump on one side!
            const homeX = this.homeXFrac * pw;
            const distHome = homeX - this.x;
            if (Math.abs(distHome) > pw * 0.20 && frameChance(0.06)) {
                const desiredY = Math.max(46, Math.min(getGroundY(homeX, 'botanical', pw, ph) - 42, this.y + (Math.random() - 0.5) * 32));
                this.targetAngle = Math.atan2(desiredY - this.y, distHome);
            } else {
                let repX = 0;
                let repY = 0;
                for (let i = 0; i < creatures.length; i++) {
                    const other = creatures[i];
                    if (!other || other === this || typeof other.x !== 'number') continue;
                    const ox = this.x - other.x;
                    const oy = this.y - other.y;
                    const od = Math.hypot(ox, oy);
                    if (od > 0.5 && od < 46) {
                        const push = (46 - od) / 46;
                        repX += (ox / od) * push;
                        repY += (oy / od) * push;
                    }
                }
                if (Math.hypot(repX, repY) > 0.25) {
                    this.targetAngle = Math.atan2(repY, repX);
                } else if (this.eatCooldown === 0 && frameChance(0.016)) {
                    let fl = null;
                    let seen = 0;
                    for (let idx = 0; idx < flora.length; idx++) {
                        const item = flora[idx];
                        if (
                            item.type === 'buddleia' ||
                            item.type === 'hydrangea' ||
                            item.type === 'foxglove' ||
                            item.type === 'botanical_rose'
                        ) {
                            seen++;
                            if (Math.random() * seen < 1) fl = item;
                        }
                    }
                    if (fl) {
                        const fx = fl.tipX !== undefined ? fl.tipX : fl.x;
                        const fy = fl.tipY !== undefined ? fl.tipY : ((fl.baseY || ph) - (fl.h || 20));
                        const d = Math.hypot(fx - this.x, fy - this.y);
                        if (d < 135) {
                            this.targetAngle = Math.atan2(fy - 5 - this.y, fx - this.x);
                            if (d < 10) {
                                this.perchedFlower = fl;
                                fl.bflyWeight = 1;
                                this.sipTimer = 64 + Math.floor(Math.random() * 64);
                                return;
                            }
                        }
                    }
                } else if (frameChance(0.025)) {
                    this.targetAngle += (Math.random() - 0.5) * 1.05;
                }
            }
        }

        const safeGroundY = getGroundY(this.x, 'botanical', pw, ph) - (blossom ? 8 : 24);
        if (this.y < 30) this.targetAngle = Math.PI * 0.36;
        if (this.y > safeGroundY) this.targetAngle = -Math.PI * 0.36;
        if (this.x < 28) this.targetAngle = (Math.random() - 0.5) * 0.52;
        if (this.x > pw - 28) this.targetAngle = Math.PI + (Math.random() - 0.5) * 0.52;

        let diff = this.targetAngle - this.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const turnRate = blossom ? 0.135 : 0.068;
        this.angle += diff * (1 - Math.pow(1 - turnRate, frameScale));

        const downstrokeLift = -Math.cos(this.phase) * 0.15;
        const spd = this.speed * (blossom ? 1.80 : 1.0);
        const vx = Math.cos(this.angle) * spd;
        const vy = Math.sin(this.angle) * spd + downstrokeLift;
        this.x += vx * frameScale;
        this.y += vy * frameScale;
        if (Math.abs(vx) > 0.03) this.dir = vx >= 0 ? 1 : -1;
    }

    draw() {
        // Use perched-with-legs pose ONLY when resting solidly on a rooted garden flower (NOT mid-air blossoms!)
        const isPerched = this.sipTimer > 0 && Boolean(this.perchedFlower);
        const flapRaw = isPerched
            ? (0.5 + 0.5 * Math.sin(this.phase * 1.05))
            : (0.5 + 0.5 * Math.sin(this.phase));
        const flapIdx = Math.max(0, Math.min(BFLY_FLAP_LEVELS.length - 1, Math.round(flapRaw * (BFLY_FLAP_LEVELS.length - 1))));

        const normAng = ((this.angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const angleIdx = Math.round((normAng / (Math.PI * 2)) * BFLY_ANGLE_STEPS) % BFLY_ANGLE_STEPS;

        const sprite = getBflyRotatedSprite(this.speciesKey, angleIdx, flapIdx, isPerched, this.dir < 0, isLightMode);
        if (ctx && typeof ctx.drawImage === 'function') {
            ctx.drawImage(sprite, Math.round(this.x - BFLY_SPRITE_HALF), Math.round(this.y - BFLY_SPRITE_HALF));
        } else {
            pRect(this.x - 2, this.y - 2, 4, 4, this.pal.mid);
        }

        for (let i = 0; i < this.dustMotes.length; i++) {
            const m = this.dustMotes[i];
            const alpha = Math.max(0.1, (m.life / 26) * 0.88).toFixed(2);
            const col = m.gold
                ? `rgba(254, 240, 138, ${alpha})`
                : `rgba(${this.rgb[0]}, ${this.rgb[1]}, ${this.rgb[2]}, ${alpha})`;
            pRect(m.x, m.y, 1, 1, col);
        }
    }
}

// ============================================================================
// BÖLÜM SONU: YÜKSEK DETAYLI 360° KELEBEK MOTORU VE DAVRANIŞLARI
// ============================================================================
