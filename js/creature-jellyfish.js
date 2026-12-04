import { pw, ph, frameScale, pRect, frameSmoothing, ctx, creatures } from './07-habitat-state.js';
import { isLightMode } from './01-core-ui.js';
import { findAvailableStimulus } from './creature-utils.js';
<<<<<<< HEAD
import { getGroundY } from './habitat-geometry.js';
import { RasterBuffer } from './pixel-shaders.js';
=======
import { getReefFloorY, getReefCurrent } from './reef-diorama.js';
import { pushGpuWaterRipple } from './pixel-gpu-engine.js';
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)

/* PIXELJELLYFISH — Show-Grade Translucent Bioluminescent Jellyfish Engine.
   - 8 unique real-ocean bioluminescent species morphs across 3 true 3D depth tiers (far / mid / near)
   - Per-creature cached Uint32Array alpha-blended translucent glass bell (Fresnel rim thickness,
     4-lobe horseshoe gonads, glowing radial canals, scalloped lappets, species patterns & feeding bloom)
   - Fluid 2-phase hydrodynamic jet propulsion with trailing vortex rings, 3 lacy ruffled oral arms
     and 6 gossamer beaded stinging tentacles responding smoothly to getReefCurrent!
   - All module-private symbols strictly use jf / JF_ prefixes for Wallpaper Engine single-IIFE safety. */

// ============================================================================
// BÖLÜM BAŞI: 8 BİYOLÜMİNESAN DENİZANASI TÜRÜ & RENK DERLEME
// ============================================================================

function jfHexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function jfBlendPx(data, w, h, x, y, r, g, b, a) {
    if (a <= 0.004 || x < 0 || x >= w || y < 0 || y >= h) return;
    const idx = y * w + x;
    const dst = data[idx];
    const da = (dst >>> 24) & 255;
    if (da === 0) {
        data[idx] = (Math.min(255, Math.round(a * 255)) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255);
        return;
    }
    const dr = dst & 255;
    const dg = (dst >>> 8) & 255;
    const db = (dst >>> 16) & 255;
    const daf = da / 255;
    const inv = 1 - a;
    const outA = a + daf * inv;
    const nr = Math.round((r * a + dr * daf * inv) / Math.max(0.001, outA));
    const ng = Math.round((g * a + dg * daf * inv) / Math.max(0.001, outA));
    const nb = Math.round((b * a + db * daf * inv) / Math.max(0.001, outA));
    data[idx] = (Math.min(255, Math.round(outA * 255)) << 24) | ((nb & 255) << 16) | ((ng & 255) << 8) | (nr & 255);
}

const JF_MORPHS = Object.freeze({
    moon_jelly: {
        bellDeep: '#1d5878', bellMid: '#56c2db', bellRim: '#d8f8ff',
        core: '#fff5c4', gonad: '#e879b8',
        oralArm: 'rgba(186, 242, 255, 0.72)', oralFrill: 'rgba(244, 174, 224, 0.78)',
        tent: 'rgba(103, 212, 236, 0.48)', bead: '#ecfeff',
        aura: '#67e8f9', pattern: 'clover', rgb: [103, 232, 249],
    },
    mauve_stinger: {
        bellDeep: '#5b146e', bellMid: '#c442d8', bellRim: '#f8d4ff',
        core: '#fef08a', gonad: '#fb7185',
        oralArm: 'rgba(240, 171, 252, 0.74)', oralFrill: 'rgba(254, 218, 255, 0.80)',
        tent: 'rgba(192, 82, 218, 0.48)', bead: '#fae8ff',
        aura: '#e879f9', pattern: 'speckled', rgb: [217, 70, 239],
    },
    sea_nettle: {
        bellDeep: '#8a2c16', bellMid: '#e88b2e', bellRim: '#ffebb0',
        core: '#ffffff', gonad: '#f43f5e',
        oralArm: 'rgba(252, 211, 128, 0.76)', oralFrill: 'rgba(251, 146, 112, 0.80)',
        tent: 'rgba(217, 112, 46, 0.50)', bead: '#fef9c3',
        aura: '#fbbf24', pattern: 'sunburst', rgb: [251, 191, 36],
    },
    crystal_jelly: {
        bellDeep: '#125457', bellMid: '#34d399', bellRim: '#d1fae5',
        core: '#ecfeff', gonad: '#67e8f9',
        oralArm: 'rgba(134, 239, 172, 0.70)', oralFrill: 'rgba(209, 250, 229, 0.78)',
        tent: 'rgba(52, 211, 153, 0.46)', bead: '#ecfdf5',
        aura: '#34d399', pattern: 'canals', rgb: [52, 211, 153],
    },
    crown_atolla: {
        bellDeep: '#2e1065', bellMid: '#6d35d8', bellRim: '#7dd3fc',
        core: '#fb7185', gonad: '#e11d48',
        oralArm: 'rgba(167, 139, 250, 0.72)', oralFrill: 'rgba(251, 113, 133, 0.78)',
        tent: 'rgba(124, 58, 237, 0.48)', bead: '#bae6fd',
        aura: '#818cf8', pattern: 'crown', rgb: [139, 92, 246],
    },
    rose_chrysaora: {
        bellDeep: '#6b1846', bellMid: '#e879a8', bellRim: '#ffe4f0',
        core: '#fef3c7', gonad: '#f9a8d4',
        oralArm: 'rgba(251, 192, 218, 0.74)', oralFrill: 'rgba(255, 241, 248, 0.82)',
        tent: 'rgba(219, 96, 152, 0.48)', bead: '#fff1f2',
        aura: '#f472b6', pattern: 'sunburst', rgb: [244, 114, 182],
    },
    electric_cyan: {
        bellDeep: '#133a6e', bellMid: '#2596e8', bellRim: '#bae6fd',
        core: '#e0f2fe', gonad: '#5eead4',
        oralArm: 'rgba(125, 211, 252, 0.72)', oralFrill: 'rgba(224, 242, 254, 0.80)',
        tent: 'rgba(56, 189, 248, 0.48)', bead: '#e0f2fe',
        aura: '#38bdf8', pattern: 'canals', rgb: [56, 189, 248],
    },
    solar_opal: {
        bellDeep: '#7c2d52', bellMid: '#f28b66', bellRim: '#fff0d6',
        core: '#ffffff', gonad: '#facc15',
        oralArm: 'rgba(253, 186, 148, 0.74)', oralFrill: 'rgba(254, 240, 188, 0.82)',
        tent: 'rgba(234, 118, 84, 0.46)', bead: '#fef9c3',
        aura: '#fb923c', pattern: 'clover', rgb: [251, 146, 60],
    },
    deep_jade: {
        bellDeep: '#0c3b3e', bellMid: '#18a898', bellRim: '#a7f3d0',
        core: '#fef08a', gonad: '#38bdf8',
        oralArm: 'rgba(94, 234, 212, 0.72)', oralFrill: 'rgba(186, 252, 236, 0.80)',
        tent: 'rgba(20, 184, 166, 0.48)', bead: '#ecfdf5',
        aura: '#2dd4bf', pattern: 'speckled', rgb: [45, 212, 191],
    },
});

const JF_MORPH_ORDER = Object.freeze([
    'mauve_stinger',
    'moon_jelly',
    'sea_nettle',
    'crystal_jelly',
    'crown_atolla',
    'rose_chrysaora',
    'electric_cyan',
    'solar_opal',
    'deep_jade',
]);

// 3 True 3D Depth Tiers (far = serene background silhouettes, mid = luminous cruisers, near = hero translucent stars!)
const JF_DEPTH_TIERS = Object.freeze([
    { name: 'far', scale: 0.74, speedMult: 0.76, alphaMult: 0.78 },
    { name: 'mid', scale: 0.98, speedMult: 0.96, alphaMult: 0.94 },
    { name: 'near', scale: 1.24, speedMult: 1.08, alphaMult: 1.0 },
]);

const JF_SLOT_TIERS = Object.freeze([2, 1, 2, 0, 1, 2, 0, 1]);
const JF_HOME_LANES = Object.freeze([0.24, 0.46, 0.70, 0.14, 0.58, 0.36, 0.86, 0.79]);
const JF_HOME_Y_FRACS = Object.freeze([0.32, 0.24, 0.34, 0.42, 0.50, 0.56, 0.28, 0.46]);

const JF_COMPILED = {};
for (const key of Object.keys(JF_MORPHS)) {
    const m = JF_MORPHS[key];
    JF_COMPILED[key] = {
        deep: jfHexToRgb(m.bellDeep),
        mid: jfHexToRgb(m.bellMid),
        rim: jfHexToRgb(m.bellRim),
        core: jfHexToRgb(m.core),
        gonad: jfHexToRgb(m.gonad),
        aura: jfHexToRgb(m.aura),
        pattern: m.pattern,
    };
}

// ============================================================================
// BÖLÜM BAŞI: ÖNBELLEKLİ SAYDAM CAM ÇAN RASTERİZASYON MOTORU (64×64 UINT32)
// ============================================================================

const JF_BUF_SZ = 64;
const JF_BUF_C = 32;

function jfCreateBellSurface() {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
    const canvas = document.createElement('canvas');
    canvas.width = JF_BUF_SZ;
    canvas.height = JF_BUF_SZ;
    const cctx = canvas.getContext('2d');
    if (!cctx || typeof cctx.createImageData !== 'function') return null;
    const img = cctx.createImageData(JF_BUF_SZ, JF_BUF_SZ);
    if (!img || !img.data || !img.data.buffer) return null;
    return { canvas, ctx: cctx, img, data: new Uint32Array(img.data.buffer) };
}

function jfRasterizeBell(jelly, surf, light) {
    const data = surf.data;
    data.fill(0);
    const c = JF_COMPILED[jelly.morphKey];
    const sc = jelly.depthCfg.scale;
    const aMult = jelly.depthCfg.alphaMult;
    const contract = Math.sin(jelly.phase);
    const boost = Math.min(1, jelly.glowBoost / 45);

    // Natural hydrodynamic bell deformation: wide flattened saucer on inhale -> tall sculpted dome on contraction jet!
    const bellW = (11.8 - contract * 2.4) * sc;
    const bellH = (8.8 + contract * 2.1) * sc;
    const auraR = bellW + (light ? 3.5 : 5.8) * sc + boost * 4.2 * sc;

    // Heading transform: jelly swims toward (cos, sin) — local (-ly) points forward along heading!
    const cos = Math.cos(jelly.angle);
    const sin = Math.sin(jelly.angle);
    const perpX = -sin;
    const perpY = cos;

    const boundR = Math.min(JF_BUF_C - 1, Math.ceil(auraR + 3));
    const x0 = Math.max(0, JF_BUF_C - boundR);
    const x1 = Math.min(JF_BUF_SZ - 1, JF_BUF_C + boundR);
    const y0 = Math.max(0, JF_BUF_C - boundR);
    const y1 = Math.min(JF_BUF_SZ - 1, JF_BUF_C + boundR);

    const invW = 1 / Math.max(1, bellW);
    const invH = 1 / Math.max(1, bellH);
    const invAura = 1 / Math.max(1, auraR);
    const auraStrength = (light ? 0.14 : 0.28) + boost * 0.24;

    for (let py = y0; py <= y1; py++) {
        const dyW = py - JF_BUF_C;
        for (let px = x0; px <= x1; px++) {
            const dxW = px - JF_BUF_C;
            // Inverse rotate world pixel into bell-local coordinates:
            // lx = lateral (-bellW..+bellW), ly = axial (negative = dome apex forward, positive = trailing bell rim!)
            const lx = dxW * perpX + dyW * perpY;
            const ly = -(dxW * cos + dyW * sin);

            // 1. Soft Ethereal Bioluminescent Outer Aura Halo!
            const distAura = Math.hypot(lx, ly + bellH * 0.25) * invAura;
            if (distAura < 1.0) {
                const falloff = Math.pow(1 - distAura, 2.2) * auraStrength * aMult;
                if (falloff > 0.015) {
                    jfBlendPx(data, JF_BUF_SZ, JF_BUF_SZ, px, py, c.aura[0], c.aura[1], c.aura[2], falloff);
                }
            }

            // 2. Sculpted Translucent Glass Umbrella Bell + Undulating Scalloped Margin Lappets!
            const nx = lx * invW;
            const ny = ly * invH;
            const d2 = nx * nx + ny * ny;

            const lappetWave = Math.sin(nx * Math.PI * 5.0 + jelly.phase * 1.4) * 0.14;
            const marginLimit = 0.22 + lappetWave;
            const inDome = ly <= 0 && d2 <= 1.0;
            const inMargin = ly > 0 && ly <= bellH * marginLimit && Math.abs(nx) <= 0.96 - (ly / (bellH * 0.45)) * 0.12;
            if (!inDome && !inMargin) continue;

            // True translucent Fresnel glass physics: sheer crystal center -> luminous denser bell rim!
            const radial = Math.sqrt(Math.min(1, d2));
            const domeAngle = Math.atan2(nx, Math.max(0.05, -ny)); // -PI/2..+PI/2 across bell curve

            // Base translucent bell color & glass opacity
            let r = c.mid[0];
            let g = c.mid[1];
            let b = c.mid[2];
            let alpha = (light ? 0.44 : 0.48) + Math.pow(radial, 1.8) * 0.36;

            // Shadowed underside sub-umbrella depth near lower center
            if (ly > -bellH * 0.16 && Math.abs(nx) < 0.72) {
                r = c.deep[0];
                g = c.deep[1];
                b = c.deep[2];
                alpha = 0.62;
            }

            // Species-specific bioluminescent radial canals, sunburst stripes, speckles & crown ring!
            const canalCount = c.pattern === 'canals' ? 10 : 6;
            const isCanal = Math.abs(Math.sin(domeAngle * canalCount)) < 0.14 && radial > 0.18 && ly < 0;
            const isSunburst = c.pattern === 'sunburst' && Math.sin(domeAngle * 8) > 0.45 && radial > 0.28 && ly < -bellH * 0.08;
            const isSpeckle = c.pattern === 'speckled' && (((Math.round(lx * 1.3) * 19 + Math.round(ly * 1.3) * 31) & 15) === 0) && radial > 0.35;
            const isCrownRing = c.pattern === 'crown' && radial > 0.68 && radial < 0.84 && ly < 0;

            if (isSunburst) {
                r = c.deep[0];
                g = c.deep[1];
                b = c.deep[2];
                alpha = Math.min(0.88, alpha + 0.16);
            } else if (isCanal || isSpeckle || isCrownRing) {
                r = c.rim[0];
                g = c.rim[1];
                b = c.rim[2];
                alpha = Math.min(0.95, alpha + 0.24 + boost * 0.12);
            }

            // Sculpted 4-Lobe Glowing Horseshoe Gonad Ring & Luminous Inner Core nestled inside upper dome!
            const gdx = nx * 1.15;
            const gdy = (ny + 0.38) * 1.45;
            const gd = Math.hypot(gdx, gdy);
            const gAng = Math.atan2(gdy, gdx);
            const cloverR = 0.34 + Math.cos(gAng * 4.0) * 0.09;
            if (ly < -bellH * 0.14 && Math.abs(gd - cloverR) < 0.13) {
                r = c.gonad[0];
                g = c.gonad[1];
                b = c.gonad[2];
                alpha = 0.86 + boost * 0.12;
            } else if (ly < -bellH * 0.22 && gd < 0.22) {
                r = c.core[0];
                g = c.core[1];
                b = c.core[2];
                alpha = 0.88 + boost * 0.10;
            }

            // Crisp glowing bioluminescent outer umbrella rim & scalloped margin lappet edge!
            if (inMargin || radial > 0.84) {
                const rimMix = inMargin ? 0.85 : (radial - 0.84) / 0.16;
                r = Math.round(r + (c.rim[0] - r) * rimMix);
                g = Math.round(g + (c.rim[1] - g) * rimMix);
                b = Math.round(b + (c.rim[2] - b) * rimMix);
                alpha = Math.min(0.96, 0.72 + rimMix * 0.24);
            }

            // Glassy upper-left caustic specular crescent on crown of bell
            if (ny < -0.58 && nx > -0.62 && nx < 0.18 && radial > 0.62 && radial < 0.88) {
                r = Math.min(255, r + 58);
                g = Math.min(255, g + 58);
                b = Math.min(255, b + 58);
                alpha = Math.min(0.96, alpha + 0.22);
            }

            // Plankton-feeding bioluminescent bloom boost
            if (boost > 0.05) {
                r = Math.min(255, Math.round(r + (c.rim[0] - r) * boost * 0.45));
                g = Math.min(255, Math.round(g + (c.rim[1] - g) * boost * 0.45));
                b = Math.min(255, Math.round(b + (c.rim[2] - b) * boost * 0.45));
            }

            jfBlendPx(data, JF_BUF_SZ, JF_BUF_SZ, px, py, r, g, b, Math.min(0.96, alpha * aMult));
        }
    }

    surf.ctx.putImageData(surf.img, 0, 0);
    return surf.canvas;
}

// ============================================================================
// BÖLÜM BAŞI: DENİZANASI SINIFI VE HİDRODİNAMİK YÜZÜŞ DAVRANIŞLARI
// ============================================================================

let jfSpawnSlot = 0;

export class PixelJellyfish {
    constructor() {
        if (creatures.length === 0) jfSpawnSlot = 0;
        const slot = jfSpawnSlot++;
        this.depthTier = JF_SLOT_TIERS[slot % JF_SLOT_TIERS.length];
        this.depthCfg = JF_DEPTH_TIERS[this.depthTier];
        this.morphKey = JF_MORPH_ORDER[slot % JF_MORPH_ORDER.length];
        this.pal = JF_MORPHS[this.morphKey];
        this.rgb = this.pal.rgb;
        this.seed = (slot * 37 + 19) % 101;

        const homeFrac = JF_HOME_LANES[slot % JF_HOME_LANES.length];
        const homeYFrac = JF_HOME_Y_FRACS[slot % JF_HOME_Y_FRACS.length];
        this.homeXFrac = homeFrac;
        this.homeYFrac = homeYFrac;
        this.x = Math.max(36, Math.min(pw - 36, homeFrac * pw + (Math.random() - 0.5) * 26));
        const maxStartY = Math.max(40, getReefFloorY(this.x, pw, ph) - 34);
        this.y = Math.max(22, Math.min(maxStartY, Math.round(ph * homeYFrac + (Math.random() - 0.5) * 18)));

        // Free-roaming lagoon exploration waypoint (spans the entire 1080p screen — NEVER trapped in a tiny cage!)
        this.roamX = Math.max(42, Math.min(pw - 42, (0.10 + Math.random() * 0.80) * pw));
        this.roamY = Math.max(26, Math.min(maxStartY - 8, (0.16 + Math.random() * 0.56) * ph));
        this.roamTimer = 140 + Math.floor(Math.random() * 200);

        // Authentic jellyfish buoyancy: graceful upward/diagonal start
        this.angle = -Math.PI * 0.5 + (Math.random() - 0.5) * 1.15;
        this.targetAngle = this.angle;
        this.phase = Math.random() * Math.PI * 2;
        this.baseSpeed = (0.18 + Math.random() * 0.08) * this.depthCfg.speedMult;
        this.eatCooldown = 0;
        this.glowBoost = 0;

        // 9 silky trailing appendages: 3 broad ruffled central oral arms + 6 gossamer stinging tentacles!
        this.numTentacles = 9;
        this.segCount = 18;
        this.tentacles = [];
        for (let k = 0; k < this.numTentacles; k++) {
            const nodes = [];
            for (let s = 0; s < this.segCount; s++) {
                nodes.push({ x: this.x, y: this.y + s * 1.2 * this.depthCfg.scale });
            }
            this.tentacles.push(nodes);
        }

        // Trailing translucent vortex ring expelled during contraction jet
        this.vortexRing = null;

        this._surf = null;
        this._surfInit = false;
        this._lastDrawContract = -999;
        this._lastDrawAngle = -999;
        this._lastDrawBoost = -999;
        this._lastDrawLight = null;
    }

    shiftTentacles(dx, dy) {
        for (let k = 0; k < this.numTentacles; k++) {
            const nodes = this.tentacles[k];
            for (let s = 0; s < this.segCount; s++) {
                nodes[s].x += dx;
                nodes[s].y += dy;
            }
        }
    }

    pickFreeRoamWaypoint() {
        // Choose a fresh distant waypoint across the FULL lagoon width & water column (biased away from current spot!)
        const minX = 44;
        const maxX = Math.max(minX + 20, pw - 44);
        let bestX = minX + Math.random() * (maxX - minX);
        if (Math.abs(bestX - this.x) < pw * 0.22) {
            bestX = this.x < pw * 0.5
                ? (pw * (0.52 + Math.random() * 0.38))
                : (pw * (0.10 + Math.random() * 0.38));
        }
        bestX = Math.max(minX, Math.min(maxX, bestX));
        const floorCap = Math.max(54, getReefFloorY(bestX, pw, ph) - Math.round(36 * this.depthCfg.scale));
        const minY = Math.round(ph * 0.14);
        const maxY = Math.max(minY + 24, Math.min(floorCap, Math.round(ph * 0.74)));
        this.roamX = bestX;
        this.roamY = minY + Math.random() * (maxY - minY);
        this.roamTimer = 200 + Math.floor(Math.random() * 240);
    }

    update(t) {
        // 1. FULL-SCREEN BIOLUMINESCENT PLANKTON SWARM FORAGING!
        const plankton = findAvailableStimulus(this, 'plankton_swarm', Math.max(pw, ph) * 1.4);

        const prevSin = Math.sin(this.phase);
        const pulseRate = plankton ? 0.078 : (this.glowBoost > 0 ? 0.066 : 0.052);
        this.phase += pulseRate * frameScale;
        const curSin = Math.sin(this.phase);

        if (this.eatCooldown > 0) this.eatCooldown = Math.max(0, this.eatCooldown - frameScale);
        if (this.glowBoost > 0) this.glowBoost = Math.max(0, this.glowBoost - frameScale);

        // Emit subtle translucent vortex propulsion ring right at peak bell contraction!
        if (prevSin < 0.72 && curSin >= 0.72) {
            const cos = Math.cos(this.angle);
            const sin = Math.sin(this.angle);
            this.vortexRing = {
                x: this.x - cos * (3.5 * this.depthCfg.scale),
                y: this.y - sin * (3.5 * this.depthCfg.scale),
                vx: -cos * 0.24,
                vy: -sin * 0.24,
                perpX: -sin,
                perpY: cos,
                age: 0,
                maxAge: 28,
            };
        }
        if (this.vortexRing) {
            this.vortexRing.age += frameScale;
            this.vortexRing.x += this.vortexRing.vx * frameScale;
            this.vortexRing.y += this.vortexRing.vy * frameScale;
            if (this.vortexRing.age >= this.vortexRing.maxAge) this.vortexRing = null;
        }

        const safeFloorY = getReefFloorY(this.x, pw, ph) - (plankton ? 14 : Math.round(32 * this.depthCfg.scale));
        let sepX = 0;
        let sepY = 0;

        if (plankton) {
            const dx = plankton.x - this.x;
            const dy = plankton.y - this.y;
            const dist = Math.hypot(dx, dy);
            this.targetAngle = Math.atan2(dy, dx);
            if (dist < Math.max(14, 16 * this.depthCfg.scale)) {
                plankton.life = 0;
                this.eatCooldown = 54;
                this.glowBoost = 76;
                pushGpuWaterRipple(this.x / Math.max(1, pw), this.y / Math.max(1, ph), 0.78);
                this.pickFreeRoamWaypoint();
                this.targetAngle = Math.atan2(this.roamY - this.y, this.roamX - this.x);
            }
        } else {
            // Free-roaming across the ENTIRE lagoon (left-to-right, high-to-low, zero invisible home-lane cage!)
            this.roamTimer = (this.roamTimer || 0) - frameScale;
            const distRoam = Math.hypot(this.roamX - this.x, this.roamY - this.y);
            if (distRoam < 34 || this.roamTimer <= 0 || this.roamX < 28 || this.roamX > pw - 28) {
                this.pickFreeRoamWaypoint();
            }
            const rdx = this.roamX - this.x;
            const rdy = this.roamY - this.y;
            // Graceful drifting wave along the path toward the far waypoint
            const driftWave = Math.sin(t * 0.0009 + this.seed) * 0.24;
            this.targetAngle = Math.atan2(rdy, rdx) + driftWave;

            // Gentle soft personal-space separation so all 9 jellyfish never stack on top of each other
            for (let i = 0; i < creatures.length; i++) {
                const other = creatures[i];
                if (!other || other === this || typeof other.x !== 'number') continue;
                const ox = this.x - other.x;
                const oy = this.y - other.y;
                const od = Math.hypot(ox, oy);
                if (od > 1 && od < 58) {
                    const strength = (1 - od / 58) * 0.18;
                    sepX += (ox / od) * strength;
                    sepY += (oy / od) * strength * 0.85;
                }
            }

            // Smooth curved lagoon boundary avoidance (ONLY when free-roaming — NEVER overrides active food chase!)
            if (this.y < ph * 0.12) {
                this.roamY = Math.max(this.roamY, ph * 0.34);
                this.targetAngle = Math.atan2(this.roamY - this.y, this.roamX - this.x);
            }
            if (this.y > safeFloorY) {
                this.roamY = Math.min(this.roamY, Math.max(ph * 0.22, safeFloorY - 46));
                this.targetAngle = -Math.PI * 0.5 + (Math.random() - 0.5) * 0.5;
            }
            if (this.x < 32) {
                this.roamX = Math.max(this.roamX, pw * 0.45);
                this.targetAngle = Math.atan2(this.roamY - this.y, this.roamX - this.x);
            }
            if (this.x > pw - 32) {
                this.roamX = Math.min(this.roamX, pw * 0.55);
                this.targetAngle = Math.atan2(this.roamY - this.y, this.roamX - this.x);
            }
        }

        // Responsive angular steering: graceful slow arcs while roaming, nimble direct turn when seeking food!
        let diff = this.targetAngle - this.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.angle += diff * frameSmoothing(plankton ? 0.12 : 0.048);

        // 2-Phase Hydrodynamic Jet Pulse + Continuous Glide (truly travels across the entire screen & reaches plankton!)
        const pulse = curSin > 0 ? Math.pow(curSin, 1.45) : 0;
        const speedMult = this.depthCfg.speedMult;
        const thrust = plankton
            ? (0.34 + pulse * 0.86) * speedMult
            : (0.14 + pulse * 0.54) * speedMult;
        const currentSurge = getReefCurrent(this.x, this.y, t) * 0.022;
        // Subtle natural gentle buoyancy settle ONLY between free-roaming pulses (never fights food diving or traps height!)
        const gentleSettle = plankton ? 0 : (1 - pulse) * 0.055 * speedMult;

        this.x += (Math.cos(this.angle) * (this.baseSpeed * (plankton ? 1.4 : 1.0) + thrust) + currentSurge + sepX) * frameScale;
        this.y += (Math.sin(this.angle) * (this.baseSpeed * (plankton ? 1.4 : 1.0) + thrust) + gentleSettle + sepY) * frameScale;

        this.x = Math.max(18, Math.min(pw - 18, this.x));
        this.y = Math.max(14, Math.min(Math.max(24, safeFloorY + 6), this.y));

        // Update trailing 3 lacy ruffled oral arms + 6 gossamer stinging tentacles!
        const sc = this.depthCfg.scale;
        const cos = Math.cos(this.angle);
        const sin = Math.sin(this.angle);
        const perpX = -sin;
        const perpY = cos;
        const spanScale = (1 - curSin * 0.20) * sc;

        for (let k = 0; k < this.numTentacles; k++) {
            const isOral = (k >= 3 && k <= 5);
            const offset = (k - (this.numTentacles - 1) / 2) * (isOral ? 1.45 : 2.15) * spanScale;
            const nodes = this.tentacles[k];
            const attachDepth = (isOral ? 1.2 : 1.8) * sc;
            nodes[0].x = this.x - cos * attachDepth + perpX * offset;
            nodes[0].y = this.y - sin * attachDepth + perpY * offset;

            const segSpacing = (isOral ? 1.12 : 1.38) * sc;
            const maxSeg = segSpacing * 1.34;
            const maxSeg2 = maxSeg * maxSeg;

            for (let s = 1; s < this.segCount; s++) {
                const prev = nodes[s - 1];
                const cur = nodes[s];
                const waveAmp = (isOral ? 0.58 : 0.42) * sc;
                const sway = Math.sin(this.phase * 1.15 - s * 0.36 + k * 0.95) * waveAmp;
                // Subtle natural trailing drift + reef ocean surge
                const targetX = prev.x - cos * segSpacing + perpX * sway + currentSurge * 0.65;
                const targetY = prev.y - sin * segSpacing + perpY * sway + 0.14 * sc;
                cur.x += (targetX - cur.x) * frameSmoothing(0.36);
                cur.y += (targetY - cur.y) * frameSmoothing(0.36);

                const sdx = cur.x - prev.x;
                const sdy = cur.y - prev.y;
                const sd2 = sdx * sdx + sdy * sdy;
                if (sd2 > maxSeg2) {
                    const ratio = maxSeg / Math.sqrt(sd2);
                    cur.x = prev.x + sdx * ratio;
                    cur.y = prev.y + sdy * ratio;
                }
            }
        }
    }

    draw() {
        const p = this.pal;
        const sc = this.depthCfg.scale;
        const cos = Math.cos(this.angle);
        const sin = Math.sin(this.angle);
        const perpX = -sin;
        const perpY = cos;

        // 1. Expanding Delicate Propulsion Vortex Ring expelled beneath bell margin!
        if (this.vortexRing) {
            const vr = this.vortexRing;
            const vp = vr.age / vr.maxAge;
            const ringSpan = (5.5 + vp * 6.5) * sc;
            const va = ((1 - vp) * (isLightMode ? 0.24 : 0.36)).toFixed(2);
            const vCol = `rgba(${p.rgb[0]}, ${p.rgb[1]}, ${p.rgb[2]}, ${va})`;
            for (let s = -2; s <= 2; s++) {
                const f = s * 0.5;
                const rx = Math.round(vr.x + vr.perpX * (f * ringSpan) - cos * (Math.abs(f) * 1.2));
                const ry = Math.round(vr.y + vr.perpY * (f * ringSpan) - sin * (Math.abs(f) * 1.2));
                pRect(rx, ry, 2, 1, vCol);
            }
        }

        // 2. Flowing Gossamer Stinging Tentacles & Lacy Ruffled Oral Arms!
        for (let k = 0; k < this.numTentacles; k++) {
            const nodes = this.tentacles[k];
            const isOral = (k >= 3 && k <= 5);
            const maxS = isOral ? 14 : this.segCount;
            for (let s = 0; s < maxS; s++) {
                const pt = nodes[s];
                if (Math.abs(pt.x - this.x) > 54 * sc || Math.abs(pt.y - this.y) > 54 * sc) continue;
                const px = Math.round(pt.x);
                const py = Math.round(pt.y);

                if (isOral) {
                    // Silky lacy ribbon oral arm with undulating scalloped frills!
                    const frill = Math.sin(this.phase * 1.45 + s * 0.78 + k * 1.3) >= 0 ? 1 : -1;
                    pRect(px, py, 1, 1, s < 4 ? p.core : p.oralArm);
                    if (s < 11) {
                        const fx = Math.round(pt.x + perpX * frill);
                        const fy = Math.round(pt.y + perpY * frill);
                        pRect(fx, fy, 1, 1, s % 3 === 0 ? p.bellRim : p.oralFrill);
                        if (sc >= 1.15 && s < 7 && s % 2 === 0) {
                            pRect(Math.round(pt.x - perpX * frill), Math.round(pt.y - perpY * frill), 1, 1, p.oralArm);
                        }
                    }
                } else {
                    // Ultra-delicate 1px beaded stinging tentacle fading softly at tip
                    if (s > 13 && (s & 1) === 1) continue;
                    const isBead = (s % 4 === 2);
                    pRect(px, py, 1, 1, isBead ? p.bead : p.tent);
                }
            }
        }

        // 3. Cached Alpha-Blended Translucent Crystal Glass Bell (re-rasterizes only on visible pose step!)
        if (!this._surfInit) {
            this._surfInit = true;
            this._surf = jfCreateBellSurface();
        }
<<<<<<< HEAD

        const invBellW = 1 / Math.max(1, bellW);
        const invBellH = 1 / Math.max(1, bellH);
        const canalMidX = Math.round(bellW * 0.45);
        const canalOuterX = Math.round(bellW * 0.80);
        const coreTopY = -bellH * 0.75;

        const jellyPal = [null, p.bellShade, p.bell, p.rim, p.core, p.gonad];
        RasterBuffer.begin(this.x - 18, this.y - 18, 36, 36);

        for (let dy = -bellH; dy <= 2; dy++) {
            const ny = dy * invBellH;
            const ny2 = ny * ny;
            for (let dx = -bellW; dx <= bellW; dx++) {
                const nx = dx * invBellW;
                const distSq = nx * nx + ny2;

                if (dy >= 1) {
                    if (Math.abs(dx) > bellW - 1) continue;
                    const lappetWave = Math.sin(dx * 1.4 + this.phase) > -0.1;
                    if (dy === 2 && !lappetWave) continue;
                } else if (distSq > 1.0) {
                    continue;
                }

                let cIdx = 2;
                const isApexCap = (dy <= -bellH + 2 && distSq <= 0.85);
                const isOuterRim = (distSq > 0.76 && dy <= 0) || dy >= 1;
                const isInnerCore = (distSq < 0.22 && dy < -1 && dy > coreTopY);
                const isGonadRing = (distSq >= 0.22 && distSq <= 0.44 && dy < -1);
                const adx = Math.abs(dx);
                const isRadialCanal = (adx === 0 || adx === canalMidX || adx === canalOuterX);

                if (isApexCap) {
                    cIdx = 3;
                } else if (isOuterRim) {
                    cIdx = (dy === 2 || distSq > 0.88) ? 3 : 2;
                } else if (isInnerCore) {
                    cIdx = 4;
                } else if (isGonadRing) {
                    cIdx = (dx + dy) % 2 === 0 ? 5 : 2;
                } else if (isRadialCanal && dy < 0) {
                    cIdx = 3;
                } else if (distSq > 0.48 && dy < 0) {
                    cIdx = (dx + dy) % 2 === 0 ? 2 : 1;
                }

                const px = this.x + cos * (-dy) + perpX * dx;
                const py = this.y + sin * (-dy) + perpY * dx;
                RasterBuffer.plotWorld(px, py, cIdx);
=======
        const bx = Math.round(this.x);
        const by = Math.round(this.y);
        if (this._surf && ctx && typeof ctx.drawImage === 'function') {
            const curContract = Math.sin(this.phase);
            const curBoost = Math.min(1, this.glowBoost / 45);
            const needRedraw = this._lastDrawLight !== isLightMode
                || Math.abs(curContract - this._lastDrawContract) >= 0.085
                || Math.abs(this.angle - this._lastDrawAngle) >= 0.065
                || Math.abs(curBoost - this._lastDrawBoost) >= 0.12;
            if (needRedraw) {
                jfRasterizeBell(this, this._surf, isLightMode);
                this._lastDrawLight = isLightMode;
                this._lastDrawContract = curContract;
                this._lastDrawAngle = this.angle;
                this._lastDrawBoost = curBoost;
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
            }
            ctx.drawImage(this._surf.canvas, bx - JF_BUF_C, by - JF_BUF_C);
        } else {
            pRect(bx - 6, by - 5, 12, 8, p.bellMid);
        }
        RasterBuffer.finalizeAndFlush(pRect, jellyPal, 0, true);
    }
}

// ============================================================================
// BÖLÜM SONU: DENİZANASI SINIFI VE HİDRODİNAMİK YÜZÜŞ DAVRANIŞLARI
// ============================================================================
