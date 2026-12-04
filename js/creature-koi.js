import { pw, ph, frameScale, frameChance, pRect, frameSmoothing, creatures, flora } from './07-habitat-state.js';
import { findAvailableStimulus } from './creature-utils.js';
import { getGroundY } from './habitat-geometry.js';
<<<<<<< HEAD
=======
import { getKoiWaterlineY, getKoiLandmarks } from './koi-diorama.js';
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
import { RasterBuffer } from './pixel-shaders.js';
import { pushGpuWaterRipple } from './pixel-gpu-engine.js';

/* PIXELKOI — Exhibition-grade Nishikigoi varieties, true biomechanical path +
<<<<<<< HEAD
   carangiform S-wave swimming physics, proportional Japanese caudal fan & GPU ripples. */
=======
   carangiform S-wave swimming physics, perspective depth scaling & GPU ripples. */
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)

// ============================================================================
// BÖLÜM BAŞI: KOİ BALIĞI SINIFI, BİYOMEKANİK S-DALGA FİZİĞİ VE HİRENAGA KUYRUK
// ============================================================================
<<<<<<< HEAD
=======

function getKoiTerrapinRockX() {
    return pw >= 400 ? Math.min(Math.round(pw * 0.75), pw - 152) : Math.round(pw * 0.75);
}
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)

function getKoiWaterFloorY(x) {
    const nx = x / Math.max(1, pw);
    let floorY = ph - 14;
    if (nx <= 0.30 || nx >= 0.68) {
        floorY = getGroundY(x, 'koi-pond', pw, ph) - 10;
    }
    if (x < 56) {
        floorY = Math.min(floorY, ph - 34);
    }
    // Keep Koi smoothly outside the basking Japanese Pond Turtle's mossy granite boulder!
    const rockX = getKoiTerrapinRockX();
    const dxRock = Math.abs(x - rockX);
    if (dxRock < 40) {
        const rockArch = Math.cos((dxRock / 40) * Math.PI * 0.5);
        floorY = Math.min(floorY, ph - 14 - Math.round(rockArch * 28));
    }
    return floorY;
}

function getKoiWaterTopY(x, lm) {
    if (x > lm.islandCx - lm.islandRx - 10 && x < lm.islandCx + lm.islandRx + 14) {
        return lm.islandWaterY + 12;
    }
    return lm.waterlineY + 11;
}

const KOI_VARIETIES = [
    {
        kind: 'kohaku',
        outline: '#3b1216',
        base: '#faf6ee',
        shade: '#cad4de',
        patch1: '#dc2626',
        patch2: '#991b1b',
        fin: 'rgba(254, 234, 234, 0.54)',
        finRay: 'rgba(255, 252, 248, 0.86)',
        finTip: 'rgba(255, 255, 255, 0.34)',
        rgb: [248, 113, 113],
    },
    {
        kind: 'tancho',
        outline: '#1e293b',
        base: '#ffffff',
        shade: '#d8e1eb',
        patch1: '#dc2626',
        patch2: '#f8fafc',
        fin: 'rgba(248, 250, 252, 0.58)',
        finRay: 'rgba(255, 255, 255, 0.90)',
        finTip: 'rgba(241, 245, 249, 0.36)',
        rgb: [239, 68, 68],
    },
    {
        kind: 'showa',
        outline: '#0f172a',
        base: '#f4f5f7',
        shade: '#c7cfd9',
        patch1: '#e11d48',
        patch2: '#141b26',
        fin: 'rgba(241, 245, 249, 0.56)',
        finRay: 'rgba(254, 212, 218, 0.86)',
        finTip: 'rgba(255, 241, 242, 0.34)',
        rgb: [251, 113, 133],
    },
    {
        kind: 'ogon',
        outline: '#5c3b08',
        base: '#fde047',
        shade: '#ca8a04',
        patch1: '#f59e0b',
        patch2: '#fef9c3',
        fin: 'rgba(254, 249, 195, 0.56)',
        finRay: 'rgba(255, 253, 232, 0.90)',
        finTip: 'rgba(254, 243, 199, 0.36)',
        rgb: [250, 204, 21],
    },
    {
        kind: 'asagi',
        outline: '#172554',
        base: '#93c5fd',
        shade: '#2563eb',
        patch1: '#1d4ed8',
        patch2: '#e11d48',
        fin: 'rgba(254, 205, 211, 0.56)',
        finRay: 'rgba(224, 242, 254, 0.86)',
        finTip: 'rgba(254, 226, 226, 0.34)',
        rgb: [96, 165, 250],
    },
    {
        kind: 'shusui',
        outline: '#0f172a',
        base: '#e2e8f0',
        shade: '#64748b',
        patch1: '#1d4ed8',
        patch2: '#ea580c',
        fin: 'rgba(224, 242, 254, 0.56)',
        finRay: 'rgba(248, 250, 252, 0.88)',
        finTip: 'rgba(224, 242, 254, 0.34)',
        rgb: [125, 211, 252],
    },
];

// Precomputed zero-GC Canvas2D fallback ripple colors
const KOI_RIPPLE_WHITE_LUT = Array.from({ length: 16 }, (_, i) => `rgba(255, 255, 255, ${(0.04 + (i / 15) * 0.62).toFixed(2)})`);
const KOI_RIPPLE_TEAL_LUT = Array.from({ length: 16 }, (_, i) => `rgba(186, 246, 240, ${(0.02 + (i / 15) * 0.34).toFixed(2)})`);
const KOI_SHADOW_COLOR = 'rgba(2, 12, 18, 0.23)';
const KOI_SHADOW_PALETTE = [null, KOI_SHADOW_COLOR];

// Refined 15-node Nishikigoi body profile (spine[0..14]): plump muscular shoulders -> sleek caudal peduncle
const KOI_BODY_RADII = [2.2, 3.3, 4.1, 4.5, 4.5, 4.3, 3.9, 3.5, 3.1, 2.7, 2.3, 1.9, 1.5, 1.1, 0.78];

let koiVarietyCursor = 0;

function normalizeAngleDiff(angle) {
    let a = angle;
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
}

const KOI_VARIETIES = [
    {
        kind: 'kohaku',
        outline: '#3b1216',
        base: '#faf6ee',
        shade: '#cad4de',
        patch1: '#dc2626',
        patch2: '#991b1b',
        fin: 'rgba(254, 234, 234, 0.54)',
        finRay: 'rgba(255, 252, 248, 0.86)',
        finTip: 'rgba(255, 255, 255, 0.34)',
        rgb: [248, 113, 113],
    },
    {
        kind: 'tancho',
        outline: '#1e293b',
        base: '#ffffff',
        shade: '#d8e1eb',
        patch1: '#dc2626',
        patch2: '#f8fafc',
        fin: 'rgba(248, 250, 252, 0.58)',
        finRay: 'rgba(255, 255, 255, 0.90)',
        finTip: 'rgba(241, 245, 249, 0.36)',
        rgb: [239, 68, 68],
    },
    {
        kind: 'showa',
        outline: '#0f172a',
        base: '#f4f5f7',
        shade: '#c7cfd9',
        patch1: '#e11d48',
        patch2: '#141b26',
        fin: 'rgba(241, 245, 249, 0.56)',
        finRay: 'rgba(254, 212, 218, 0.86)',
        finTip: 'rgba(255, 241, 242, 0.34)',
        rgb: [251, 113, 133],
    },
    {
        kind: 'ogon',
        outline: '#5c3b08',
        base: '#fde047',
        shade: '#ca8a04',
        patch1: '#f59e0b',
        patch2: '#fef9c3',
        fin: 'rgba(254, 249, 195, 0.56)',
        finRay: 'rgba(255, 253, 232, 0.90)',
        finTip: 'rgba(254, 243, 199, 0.36)',
        rgb: [250, 204, 21],
    },
    {
        kind: 'asagi',
        outline: '#172554',
        base: '#93c5fd',
        shade: '#2563eb',
        patch1: '#1d4ed8',
        patch2: '#e11d48',
        fin: 'rgba(254, 205, 211, 0.56)',
        finRay: 'rgba(224, 242, 254, 0.86)',
        finTip: 'rgba(254, 226, 226, 0.34)',
        rgb: [96, 165, 250],
    },
    {
        kind: 'shusui',
        outline: '#0f172a',
        base: '#e2e8f0',
        shade: '#64748b',
        patch1: '#1d4ed8',
        patch2: '#ea580c',
        fin: 'rgba(224, 242, 254, 0.56)',
        finRay: 'rgba(248, 250, 252, 0.88)',
        finTip: 'rgba(224, 242, 254, 0.34)',
        rgb: [125, 211, 252],
    },
];

// Precomputed zero-GC Canvas2D fallback ripple colors
const KOI_RIPPLE_WHITE_LUT = Array.from({ length: 16 }, (_, i) => `rgba(255, 255, 255, ${(0.04 + (i / 15) * 0.62).toFixed(2)})`);
const KOI_RIPPLE_TEAL_LUT = Array.from({ length: 16 }, (_, i) => `rgba(186, 246, 240, ${(0.02 + (i / 15) * 0.34).toFixed(2)})`);
const KOI_SHADOW_COLOR = 'rgba(2, 12, 18, 0.23)';
const KOI_SHADOW_PALETTE = [null, KOI_SHADOW_COLOR];

// Refined 15-node Nishikigoi body profile (spine[0..14]): plump muscular shoulders -> sleek caudal peduncle
const KOI_BODY_RADII = [2.2, 3.3, 4.1, 4.5, 4.5, 4.3, 3.9, 3.5, 3.1, 2.7, 2.3, 1.9, 1.5, 1.1, 0.78];

let koiVarietyCursor = 0;

function normalizeAngleDiff(angle) {
    let a = angle;
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
}

export class PixelKoi {
    constructor(forcedVarietyIdx = -1) {
<<<<<<< HEAD
        this.x = Math.round(pw * 0.20 + Math.random() * (pw * 0.60));
        this.y = 38 + Math.random() * Math.max(24, ph - 78);
=======
        const wl = getKoiWaterlineY(ph);
        const lm = getKoiLandmarks(pw, ph);
        this.x = Math.round(pw * 0.16 + Math.random() * (pw * 0.66));
        const minSpawnY = getKoiWaterTopY(this.x, lm) + 8;
        const maxSpawnY = Math.max(minSpawnY + 14, getKoiWaterFloorY(this.x) - 10);
        this.y = minSpawnY + Math.random() * (maxSpawnY - minSpawnY);
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
        this.angle = Math.random() * Math.PI * 2;
        this.targetAngle = this.angle;
        this.angVel = 0;
        this.sizeScale = 0.92 + Math.random() * 0.22;
<<<<<<< HEAD
=======
        this.perspScale = this.computePerspScale(wl);
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
        this.speed = (0.24 + Math.random() * 0.11) * (0.95 + (this.sizeScale - 1) * 0.4);
        this.phase = Math.random() * Math.PI * 2;
        this.eatCooldown = 0;
        this.biteRipple = 0;
        this.biteX = this.x;
        this.biteY = this.y;
        this.underLily = false;
        this.depthBlend = 0;

        const vIdx = forcedVarietyIdx >= 0 ? (forcedVarietyIdx % KOI_VARIETIES.length) : ((koiVarietyCursor++) % KOI_VARIETIES.length);
        this.pal = KOI_VARIETIES[vIdx];
        this.rgb = this.pal.rgb;
        this.seed = Math.floor(Math.random() * 100);
        this.finPalette = [null, this.pal.fin, this.pal.finRay, this.pal.finTip];
        this.bodyPalette = [null, this.pal.outline, this.pal.base, this.pal.shade, this.pal.patch1, this.pal.patch2, '#ffffff'];

        // spine[0..14] = muscular Nishikigoi body + peduncle, spine[14..19] = proportional caudal fan
        this.spineLen = 20;
<<<<<<< HEAD
        this.segLen = 1.26 * this.sizeScale;
=======
        this.segLen = 1.26 * this.sizeScale * this.perspScale;
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
        this.path = [];
        this.spine = [];
        for (let i = 0; i < this.spineLen; i++) {
            const px = this.x - Math.cos(this.angle) * i * this.segLen;
            const py = this.y - Math.sin(this.angle) * i * this.segLen;
            this.path.push({ x: px, y: py });
            this.spine.push({ x: px, y: py });
        }
    }

    computePerspScale(wl = getKoiWaterlineY(ph)) {
        const depthNorm = Math.max(0, Math.min(1, (this.y - wl) / Math.max(1, ph - wl)));
        return 0.66 + depthNorm * 0.48;
    }

    shiftSpine(dx, dy) {
        for (let i = 0; i < this.spineLen; i++) {
            this.path[i].x += dx;
            this.path[i].y += dy;
            this.spine[i].x += dx;
            this.spine[i].y += dy;
        }
    }

    update() {
<<<<<<< HEAD
=======
        const wl = getKoiWaterlineY(ph);
        const lm = getKoiLandmarks(pw, ph);
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
        const pellet = findAvailableStimulus(this, 'koi_pellet', Math.max(380, pw * 0.88));
        const swimBeat = pellet ? 0.145 : 0.092;
        this.phase += swimBeat * frameScale;
        if (this.eatCooldown > 0) this.eatCooldown = Math.max(0, this.eatCooldown - frameScale);
        if (this.biteRipple > 0) this.biteRipple = Math.max(0, this.biteRipple - 0.34 * frameScale);

        if (pellet) {
            const dx = pellet.x - this.x;
            const dy = pellet.y - this.y;
            const dist = Math.hypot(dx, dy);
            this.targetAngle = Math.atan2(dy, dx);
            if (dist < 8.5) {
                pellet.life = 0;
                this.eatCooldown = 78;
                this.biteRipple = 12;
                this.biteX = pellet.x;
                this.biteY = pellet.y;
                this.targetAngle += (Math.random() - 0.5) * 1.15;
                pushGpuWaterRipple(this.biteX / Math.max(1, pw), this.biteY / Math.max(1, ph), 1.0);
            }
        } else {
            let avoidX = 0;
            let avoidY = 0;
            for (let i = 0; i < creatures.length; i++) {
                const other = creatures[i];
                if (!other || other === this) continue;
                const dx = this.x - other.x;
                const dy = this.y - other.y;
                const d2 = dx * dx + dy * dy;
                if (d2 > 1 && d2 < 460) {
                    const inv = 1 / Math.sqrt(d2);
                    avoidX += dx * inv;
                    avoidY += dy * inv;
                }
            }
            if (avoidX !== 0 || avoidY !== 0) {
                this.targetAngle = Math.atan2(
                    Math.sin(this.targetAngle) + avoidY * 0.24,
                    Math.cos(this.targetAngle) + avoidX * 0.24,
                );
            } else if (frameChance(0.015)) {
                this.targetAngle += (Math.random() - 0.5) * 0.78;
            }
        }

        const topWaterY = getKoiWaterTopY(this.x, lm);
        const maxFloorY = getKoiWaterFloorY(this.x);
<<<<<<< HEAD
        if (this.y < 37) {
            this.targetAngle = Math.cos(this.angle) >= 0 ? 0.42 : Math.PI - 0.42;
=======
        if (this.y < topWaterY + 5) {
            this.targetAngle = Math.cos(this.angle) >= 0 ? 0.42 : Math.PI - 0.42;
        }
        if (this.y < lm.islandWaterY + 16 && this.x > lm.islandCx - lm.islandRx - 22 && this.x < lm.islandCx - lm.islandRx + 6) {
            this.targetAngle = Math.PI * 0.68;
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
        }
        if (this.y > maxFloorY) {
            this.targetAngle = this.x < pw * 0.5 ? -0.45 : -Math.PI + 0.45;
        }
<<<<<<< HEAD
        if (this.x > pw - 74 && this.y > ph - 48) {
            this.targetAngle = Math.PI + (Math.random() - 0.5) * 0.40;
        }
        if (this.x < 72 && this.y > ph - 38) {
=======
        const rockX = getKoiTerrapinRockX();
        if (Math.abs(this.x - rockX) < 46 && this.y > ph - 46) {
            this.targetAngle = this.x < rockX ? -Math.PI * 0.72 : -Math.PI * 0.28;
        }
        if (this.x > pw - 86 && this.y > ph - 54) {
            this.targetAngle = Math.PI + (Math.random() - 0.5) * 0.40;
        }
        if (this.x < 88 && this.y > ph - 48) {
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
            this.targetAngle = (Math.random() - 0.5) * 0.40;
        }

        const diff = normalizeAngleDiff(this.targetAngle - this.angle);
        const turnGain = pellet ? 0.016 : 0.0085;
        const drag = Math.pow(0.84, frameScale);
        this.angVel = this.angVel * drag + diff * turnGain * frameScale;
        const maxTurn = (pellet ? 0.095 : 0.055) * frameScale;
        if (this.angVel > maxTurn) this.angVel = maxTurn;
        else if (this.angVel < -maxTurn) this.angVel = -maxTurn;
        this.angle += this.angVel;

<<<<<<< HEAD
        const kickPulse = Math.pow(Math.abs(Math.sin(this.phase)), 1.5);
        const surge = pellet ? 1.56 : (0.80 + 0.34 * kickPulse);
        const spd = this.speed * surge;
        this.x += Math.cos(this.angle) * spd * frameScale;
        this.y += Math.sin(this.angle) * spd * frameScale;
        this.y = Math.max(33, Math.min(getKoiWaterFloorY(this.x) + 4, this.y));
=======
        this.perspScale = this.computePerspScale(wl);
        const effScale = this.sizeScale * this.perspScale;
        this.segLen = 1.26 * effScale;

        const kickPulse = Math.pow(Math.abs(Math.sin(this.phase)), 1.5);
        const surge = pellet ? 1.56 : (0.80 + 0.34 * kickPulse);
        const depthSpd = 0.76 + 0.32 * ((this.perspScale - 0.66) / 0.48);
        const spd = this.speed * surge * depthSpd;
        this.x += Math.cos(this.angle) * spd * frameScale;
        this.y += Math.sin(this.angle) * spd * frameScale;
        const clampedTopY = getKoiWaterTopY(this.x, lm) - 2;
        this.y = Math.max(clampedTopY, Math.min(getKoiWaterFloorY(this.x) + 2, this.y));
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)

        if (this.x < -42) {
            const d = pw + 84;
            this.x += d;
            this.shiftSpine(d, 0);
        } else if (this.x > pw + 42) {
            const d = -(pw + 84);
            this.x += d;
            this.shiftSpine(d, 0);
        }

        this.underLily = false;
        for (let i = 0; i < flora.length; i++) {
            const f = flora[i];
            if (f.type === 'lily' && Math.hypot(this.x - f.x, this.y - f.y) < f.r + 4) {
                this.underLily = true;
                break;
            }
        }
        const targetDepth = this.underLily ? 1.0 : (pellet ? 0.0 : 0.35);
        this.depthBlend += (targetDepth - this.depthBlend) * frameSmoothing(0.08);

        // 1. Pure wave-free follow-the-leader path spine (ZERO oscillating drift accumulation!)
        this.path[0].x = this.x;
        this.path[0].y = this.y;
        let prevLinkAngle = this.angle + Math.PI;
        const maxCurve = 0.22;

        for (let i = 1; i < this.spineLen; i++) {
            const prev = this.path[i - 1];
            const cur = this.path[i];
            const dx = cur.x - prev.x;
            const dy = cur.y - prev.y;
            const rawAngle = (dx * dx + dy * dy) > 1e-6 ? Math.atan2(dy, dx) : prevLinkAngle;
            let rel = normalizeAngleDiff(rawAngle - prevLinkAngle);
            if (rel > maxCurve) rel = maxCurve;
            else if (rel < -maxCurve) rel = -maxCurve;
            const finalAng = prevLinkAngle + rel;
            cur.x = prev.x + Math.cos(finalAng) * this.segLen;
            cur.y = prev.y + Math.sin(finalAng) * this.segLen;
            prevLinkAngle = finalAng;
        }

        // 2. Transverse carangiform travelling S-wave computed cleanly perpendicular to path[]
        const ampScale = pellet ? 1.25 : (0.72 + 0.35 * kickPulse);
        const denom = Math.max(1, this.spineLen - 1);
        for (let i = 0; i < this.spineLen; i++) {
            const pCur = this.path[i];
            const pPrev = i > 0 ? this.path[i - 1] : pCur;
            const pNext = i < this.spineLen - 1 ? this.path[i + 1] : pCur;
            let tx = pPrev.x - pNext.x;
            let ty = pPrev.y - pNext.y;
            const tLen = Math.hypot(tx, ty);
            let perpX;
            let perpY;
            if (tLen > 1e-4) {
                tx /= tLen;
                ty /= tLen;
                perpX = -ty;
                perpY = tx;
            } else {
                perpX = -Math.sin(this.angle);
                perpY = Math.cos(this.angle);
            }
            const u = i / denom;
<<<<<<< HEAD
            const waveOffset = Math.sin(this.phase - u * 5.2) * (0.12 + 3.6 * Math.pow(u, 2.35)) * this.sizeScale * ampScale;
=======
            const waveOffset = Math.sin(this.phase - u * 5.2) * (0.12 + 3.6 * Math.pow(u, 2.35)) * effScale * ampScale;
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
            this.spine[i].x = pCur.x + perpX * waveOffset;
            this.spine[i].y = pCur.y + perpY * waveOffset;
        }
    }

    /** Plot all translucent fins & proportional forked Japanese caudal tail once into RasterBuffer. */
    plotFinsAndTail(offX = 0, offY = 0, shadowOnly = false) {
<<<<<<< HEAD
        const sc = this.sizeScale;
=======
        const sc = this.sizeScale * (this.perspScale || 1);
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
        const memIdx = 1;
        const rayIdx = shadowOnly ? 1 : 2;
        const tipIdx = shadowOnly ? 1 : 3;

        // A. Paired Teardrop-Paddle Pectoral Fins at spine[4] (proportional 7.4*sc)
        const pecNode = this.spine[4];
        if (Math.abs(pecNode.x - this.x) < 52) {
            const rowBase = Math.sin(this.phase * 0.90) * 0.20;
            const turnBias = Math.max(-0.20, Math.min(0.20, this.angVel * 4.0));
            const maxLen = 7.4 * sc;

            for (let side = -1; side <= 1; side += 2) {
                const finAng = this.angle + side * (Math.PI * 0.52 + rowBase - side * turnBias);
                const dirX = Math.cos(finAng);
                const dirY = Math.sin(finAng);
                const normX = -dirY * side;
                const normY = dirX * side;

                for (let r = 1.9; r <= maxLen; r += 0.42) {
                    const u = (r - 1.9) / Math.max(0.5, maxLen - 1.9);
                    const bladeHalf = (0.75 + Math.sin(Math.pow(u, 0.72) * Math.PI) * 2.25) * sc;
                    for (let w = -bladeHalf * 0.45; w <= bladeHalf; w += 0.42) {
                        const isLead = w > bladeHalf - 0.72 || r < 2.4;
                        const isTip = !isLead && u > 0.78;
                        const idx = isLead ? rayIdx : (isTip ? tipIdx : memIdx);
                        RasterBuffer.plotWorld(
                            pecNode.x + dirX * r + normX * w + offX,
                            pecNode.y + dirY * r + normY * w + offY,
                            idx,
                        );
                    }
                }
            }
        }

        // B. Delicate Paired Pelvic Fins at spine[9]
        const venNode = this.spine[9];
        if (Math.abs(venNode.x - this.x) < 52) {
            const vFlutter = Math.sin(this.phase * 0.92 - 1.1) * 0.14;
            const maxLen = 4.2 * sc;
            for (let side = -1; side <= 1; side += 2) {
                const vAng = this.angle + side * (Math.PI * 0.68 + vFlutter);
                const dirX = Math.cos(vAng);
                const dirY = Math.sin(vAng);
                const normX = -dirY * side;
                const normY = dirX * side;
                for (let r = 1.3; r <= maxLen; r += 0.45) {
                    const u = (r - 1.3) / Math.max(0.5, maxLen - 1.3);
                    const hw = (0.45 + Math.sin(Math.pow(u, 0.75) * Math.PI) * 1.15) * sc;
                    for (let w = -hw * 0.4; w <= hw; w += 0.45) {
                        const isRay = w > hw - 0.58;
                        RasterBuffer.plotWorld(
                            venNode.x + dirX * r + normX * w + offX,
                            venNode.y + dirY * r + normY * w + offY,
                            isRay ? rayIdx : memIdx,
                        );
                    }
                }
            }
        }

        // C. Proportional Crescent-Forked Japanese Nishikigoi Caudal Fin (spine[14..19], ~28% total length)
        const tailStartIdx = 14;
        const totalSegs = this.spineLen - 1 - tailStartIdx;
        for (let i = tailStartIdx; i < this.spineLen - 1; i++) {
            const p0 = this.spine[i];
            const p1 = this.spine[i + 1];
            if (Math.abs(p0.x - this.x) > 56) continue;

            const segAng = Math.atan2(p0.y - p1.y, p0.x - p1.x);
            const tPerpX = -Math.sin(segAng);
            const tPerpY = Math.cos(segAng);

            const t0 = (i - tailStartIdx) / totalSegs;
            const t1 = (i + 1 - tailStartIdx) / totalSegs;

            for (let sub = 0; sub < 5; sub++) {
                const t = t0 + (t1 - t0) * (sub / 5);
                const st = sub / 5;
                const sx = p0.x + (p1.x - p0.x) * st;
                const sy = p0.y + (p1.y - p0.y) * st;

                const swell = Math.sin(Math.min(1.0, t * 0.92) * Math.PI * 0.56);
                const tipRound = t > 0.82 ? 1.0 - Math.pow((t - 0.82) / 0.18, 1.6) * 0.30 : 1.0;
                const outerHalfW = (0.75 + swell * 3.8 + t * 0.45) * tipRound * sc;
                const innerNotch = t > 0.38 ? Math.pow((t - 0.38) / 0.62, 1.35) * (2.3 * sc) : -0.1;

                for (let w = -outerHalfW; w <= outerHalfW; w += 0.40) {
                    const absW = Math.abs(w);
                    if (innerNotch >= 0 && absW < innerNotch) continue;
                    const lobeSpan = Math.max(0.35, outerHalfW - Math.max(0, innerNotch));
                    const lobeU = (absW - Math.max(0, innerNotch)) / lobeSpan;
                    const isOuterRay = lobeU > 0.82 || lobeU < 0.16 || (Math.abs(lobeU - 0.50) < 0.10 && t > 0.25);
                    const isTip = t > 0.80 && !isOuterRay;
                    const idx = isOuterRay ? rayIdx : (isTip ? tipIdx : memIdx);
                    RasterBuffer.plotWorld(sx + tPerpX * w + offX, sy + tPerpY * w + offY, idx);
                }
            }
        }
    }

    /** Plot crisp opaque Nishikigoi torso + markings into active RasterBuffer (spine[0..14]). */
    plotBodyTorso(offX = 0, offY = 0, shadowOnly = false) {
<<<<<<< HEAD
        const sc = this.sizeScale;
=======
        const sc = this.sizeScale * (this.perspScale || 1);
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
        const cos = Math.cos(this.angle);
        const sin = Math.sin(this.angle);

        for (let i = 14; i >= 0; i--) {
            const pt = this.spine[i];
            if (Math.abs(pt.x - this.x) > 54) continue;
            const prev = i > 0 ? this.spine[i - 1] : pt;
            const next = i < this.spineLen - 1 ? this.spine[i + 1] : pt;
            const tangAng = Math.atan2(prev.y - next.y, prev.x - next.x);
            const pX = -Math.sin(tangAng);
            const pY = Math.cos(tangAng);

            const rad = (KOI_BODY_RADII[i] || 0.78) * sc;
            const rad2 = rad * rad;
            const innerEdge2 = (rad - 0.85) * (rad - 0.85);
            const rInt = Math.ceil(rad);

            for (let dy = -rInt; dy <= rInt; dy++) {
                const dy2 = dy * dy;
                if (dy2 > rad2) continue;
                for (let dx = -rInt; dx <= rInt; dx++) {
                    const d2 = dx * dx + dy2;
                    if (d2 > rad2) continue;

                    if (shadowOnly) {
                        RasterBuffer.plotWorld(pt.x + dx + offX, pt.y + dy + offY, 1);
                        continue;
                    }

                    const isEdge = d2 > innerEdge2;
                    const lat = dx * pX + dy * pY;
                    let cIdx = isEdge ? 3 : 2;

                    if (this.pal.kind === 'tancho') {
                        if (i >= 1 && i <= 3 && Math.abs(lat) <= 1.8 * sc) cIdx = 4;
                    } else if (this.pal.kind === 'asagi') {
                        if (Math.abs(lat) > rad * 0.56 && i >= 1 && i <= 11) cIdx = 5;
                        else if (((dx + dy + i) & 1) === 0 && i >= 2 && i <= 12) cIdx = 4;
                    } else if (this.pal.kind === 'shusui') {
                        if (i >= 2 && i <= 12 && Math.abs(Math.abs(lat) - 1.3 * sc) <= 0.85) cIdx = 4;
                        else if (i >= 2 && i <= 10 && Math.abs(lat) > rad * 0.64) cIdx = 5;
                    } else if (this.pal.kind === 'ogon') {
                        if (Math.abs(lat) <= 0.9 * sc && (i & 1) === 0 && i >= 2 && i <= 11) cIdx = 6;
                        else if (isEdge || Math.abs(lat) > rad * 0.62) cIdx = 3;
                        else if ((i + Math.round(lat)) % 4 === 0) cIdx = 4;
                    } else if (this.pal.kind === 'showa') {
                        if ((i >= 2 && i <= 5 && lat >= -1.6 * sc) || (i >= 8 && i <= 11 && lat <= 1.6 * sc)) cIdx = 4;
                        else if ((i === 6 || i === 7 || i === 12) && lat * (i === 7 ? 1 : -1) > -1.2 * sc) cIdx = 5;
                    } else {
                        if ((i >= 1 && i <= 5 && lat >= -1.8 * sc) || (i >= 8 && i <= 11 && lat <= 2.2 * sc)) cIdx = 4;
                    }
                    RasterBuffer.plotWorld(pt.x + dx, pt.y + dy, cIdx);
                }
            }
        }

        if (!shadowOnly) {
            const head = this.spine[0];
            const snoutX = head.x + cos * 1.4 * sc;
            const snoutY = head.y + sin * 1.4 * sc;
            for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                    if (dx * dx + dy * dy <= 1.4) {
                        RasterBuffer.plotWorld(snoutX + dx, snoutY + dy, 2);
                    }
                }
            }
        }
    }

    draw() {
        const cos = Math.cos(this.angle);
        const sin = Math.sin(this.angle);
        const perpX = -sin;
        const perpY = cos;
<<<<<<< HEAD
        const sc = this.sizeScale;
        const shadowX = Math.round(2.5 + (1 - this.depthBlend * 0.45) * 1.8);
        const shadowY = Math.round(4.0 + (1 - this.depthBlend * 0.40) * 2.2);
=======
        const ps = this.perspScale || 1;
        const sc = this.sizeScale * ps;
        const shadowX = Math.round((2.4 + (1 - this.depthBlend * 0.45) * 1.6) * ps);
        const shadowY = Math.round((3.8 + (1 - this.depthBlend * 0.40) * 2.0) * ps);
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)

        // 1. Unified Soft Underwater Pond-Bed Shadow (single-pass RasterBuffer)
        RasterBuffer.begin(this.x - 42 + shadowX, this.y - 42 + shadowY, 88, 88);
        this.plotFinsAndTail(shadowX, shadowY, true);
        this.plotBodyTorso(shadowX, shadowY, true);
        RasterBuffer.finalizeAndFlush(pRect, KOI_SHADOW_PALETTE, 0, true);

        // 2. Single-Pass Silky Pectorals, Pelvic Fins & Proportional Crescent Caudal Fan
        RasterBuffer.begin(this.x - 42, this.y - 42, 88, 88);
        this.plotFinsAndTail(0, 0, false);
        RasterBuffer.finalizeAndFlush(pRect, this.finPalette, 0, true);

        // 3. Crisp Opaque Nishikigoi Torso (soft natural rim shading)
        RasterBuffer.begin(this.x - 38, this.y - 38, 80, 80);
        this.plotBodyTorso(0, 0, false);
        RasterBuffer.finalizeAndFlush(pRect, this.bodyPalette, 0, true);

        // 4. Dorsal Silk Crest over Upper Spine (spine[4..12])
        RasterBuffer.begin(this.x - 34, this.y - 34, 72, 72);
        const crestDenom = Math.max(1, this.spineLen - 1);
        for (let i = 4; i < 12; i++) {
            const p0 = this.spine[i];
            const p1 = this.spine[i + 1];
            if (Math.abs(p0.x - this.x) > 54) continue;
            const segAng = Math.atan2(p0.y - p1.y, p0.x - p1.x);
            const dPerpX = -Math.sin(segAng);
            const dPerpY = Math.cos(segAng);
            for (let sub = 0; sub < 3; sub++) {
                const st = sub / 3;
                const sx = p0.x + (p1.x - p0.x) * st;
                const sy = p0.y + (p1.y - p0.y) * st;
                const sway = Math.sin(this.phase - ((i + st) / crestDenom) * 5.2) * 0.9 * sc;
                RasterBuffer.plotWorld(sx + dPerpX * sway * 0.45, sy + dPerpY * sway * 0.45, 1);
                RasterBuffer.plotWorld(sx + dPerpX * sway, sy + dPerpY * sway, 2);
            }
        }
        RasterBuffer.finalizeAndFlush(pRect, this.finPalette, 0, false);

        // 5. Expressive Dark Eyes + Flowing Whiskered Barbels (Hige)
        const head = this.spine[0];
        const snoutX = head.x + cos * 1.4 * sc;
        const snoutY = head.y + sin * 1.4 * sc;
        const eyeX = head.x + cos * 0.8 * sc;
        const eyeY = head.y + sin * 0.8 * sc;
        pRect(eyeX + perpX * 2.2 * sc, eyeY + perpY * 2.2 * sc, 1, 1, '#090d16');
        pRect(eyeX - perpX * 2.2 * sc, eyeY - perpY * 2.2 * sc, 1, 1, '#090d16');

        const barbCol = this.pal.kind === 'tancho' ? '#fda4af' : this.pal.patch1;
        const barbBend = Math.sin(this.phase) * 0.35;
<<<<<<< HEAD
        pRect(snoutX + cos * 1.1 + perpX * (1.8 + barbBend), snoutY + sin * 1.1 + perpY * (1.8 + barbBend), 1, 1, barbCol);
        pRect(snoutX + cos * 1.1 - perpX * (1.8 - barbBend), snoutY + sin * 1.1 - perpY * (1.8 - barbBend), 1, 1, barbCol);

        // 6. Expanding Concentric Feeding Gulp Ripple (zero-GC Canvas2D fallback LUT)
        if (this.biteRipple > 0) {
            const prog = (12 - this.biteRipple) / 12;
            const r1 = 2 + prog * 14;
            const r2 = Math.max(1, r1 - 4);
=======
        pRect(snoutX + cos * 1.1 * ps + perpX * (1.8 * ps + barbBend), snoutY + sin * 1.1 * ps + perpY * (1.8 * ps + barbBend), 1, 1, barbCol);
        pRect(snoutX + cos * 1.1 * ps - perpX * (1.8 * ps - barbBend), snoutY + sin * 1.1 * ps - perpY * (1.8 * ps - barbBend), 1, 1, barbCol);

        // 6. Expanding Concentric Feeding Gulp Ripple (foreshortened to 35-deg Kyoto perspective)
        if (this.biteRipple > 0) {
            const prog = (12 - this.biteRipple) / 12;
            const r1 = (2 + prog * 14) * ps;
            const r2 = Math.max(1, r1 - 4 * ps);
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
            const cIdx = Math.max(0, Math.min(15, Math.round((1 - prog) * 15)));
            const col1 = KOI_RIPPLE_WHITE_LUT[cIdx];
            const col2 = KOI_RIPPLE_TEAL_LUT[cIdx];
            for (let a = 0; a < Math.PI * 2; a += 0.45) {
<<<<<<< HEAD
                pRect(this.biteX + Math.cos(a) * r1, this.biteY + Math.sin(a) * r1 * 0.68, 1, 1, col1);
                if (prog > 0.2) {
                    pRect(this.biteX + Math.cos(a) * r2, this.biteY + Math.sin(a) * r2 * 0.68, 1, 1, col2);
=======
                pRect(this.biteX + Math.cos(a) * r1, this.biteY + Math.sin(a) * r1 * 0.52, 1, 1, col1);
                if (prog > 0.2) {
                    pRect(this.biteX + Math.cos(a) * r2, this.biteY + Math.sin(a) * r2 * 0.52, 1, 1, col2);
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
                }
            }
        }
    }
}

// ============================================================================
// BÖLÜM SONU: KOİ BALIĞI SINIFI, BİYOMEKANİK S-DALGA FİZİĞİ VE HİRENAGA KUYRUK
// ============================================================================
