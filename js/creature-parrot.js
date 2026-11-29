import { pw, ph, frameScale, frameChance, creatures, pRect, frameSmoothing } from './07-habitat-state.js';
import { findAvailableStimulus } from './creature-utils.js';
import { RasterBuffer } from './pixel-shaders.js';
import { getRainforestPerchSpots } from './rainforest-diorama.js';

/* PIXELPARROT — dedicated Macaw Parrot flock behavior and 1:1 native pixel-art rendering.
   - Spread evenly across the rainforest sky via staggered home lanes + soft peer separation
   - Perches strictly on real painted Kapok & Cecropia boughs via getRainforestPerchSpots
   - Hover-feeds smoothly beside swaying tropical fruits without snapping them away mid-flight. */

const PARROT_HOME_LANES = [0.16, 0.34, 0.52, 0.70, 0.85, 0.25, 0.62, 0.78];
const PARROT_ALT_BANDS = [0.22, 0.32, 0.26, 0.38, 0.24, 0.35, 0.29, 0.42];
let parrotSpawnSlot = 0;

// ============================================================================
// BÖLÜM BAŞI: PAPAĞAN SINIFI VE DAVRANIŞLARI
// Bu dosya yalnızca ilgili canlının hareket, etkileşim ve çizim kodunu içerir.
// ============================================================================

/* ============================================================================
   CREATURE 7: DIVERSE TROPICAL RAINFOREST BIRD FLOCK (1:1 NATIVE PIXEL ART)
   Macaws (Scarlet, Blue-and-Gold, Great Green), Resplendent Quetzal,
   Paradise Tanager & Iridescent Emerald Hummingbird!
   ============================================================================ */
const PARROT_PALETTES = Object.freeze([
    {
        kind: 'macaw',
        // Scarlet Macaw (Ara macao)
        bodyHi: '#f87171', body: '#dc2626', bodyShade: '#991b1b', belly: '#c81e1e',
        wingShoulder: '#ef4444', wingCovert: '#facc15', wingGreen: '#16a34a', wingPrimary: '#1d4ed8', wingTip: '#1e3a8a', wingUnder: '#991b1b',
        tailCenter: '#dc2626', tailMid: '#991b1b', tailOuter: '#0284c7',
        face: '#fef3c7', faceLine: '#dc2626', beakUpper: '#fef3c7', beakTip: '#1e293b', beakLower: '#0f172a', eye: '#0f172a',
        rgb: [220, 38, 38]
    },
    {
        kind: 'quetzal',
        // Resplendent Quetzal (Pharomachrus mocinno — metallic emerald & crimson breast + twin streamers!)
        bodyHi: '#6ee7b7', body: '#10b981', bodyShade: '#047857', belly: '#e11d48',
        wingShoulder: '#34d399', wingCovert: '#10b981', wingGreen: '#059669', wingPrimary: '#0f766e', wingTip: '#134e4a', wingUnder: '#065f46',
        tailCenter: '#10b981', tailMid: '#34d399', tailOuter: '#6ee7b7',
        face: '#34d399', faceLine: '#047857', beakUpper: '#facc15', beakTip: '#ca8a04', beakLower: '#eab308', eye: '#0f172a',
        rgb: [16, 185, 129]
    },
    {
        kind: 'macaw',
        // Blue-and-Gold Macaw (Ara ararauna)
        bodyHi: '#38bdf8', body: '#0284c7', bodyShade: '#0369a1', belly: '#f59e0b',
        wingShoulder: '#16a34a', wingCovert: '#38bdf8', wingGreen: '#0ea5e9', wingPrimary: '#1d4ed8', wingTip: '#1e3a8a', wingUnder: '#d97706',
        tailCenter: '#0284c7', tailMid: '#0369a1', tailOuter: '#facc15',
        face: '#fef9c3', faceLine: '#1e293b', beakUpper: '#334155', beakTip: '#0f172a', beakLower: '#0f172a', eye: '#0f172a',
        rgb: [56, 189, 248]
    },
    {
        kind: 'tanager',
        // Paradise Tanager (Tangara chilensis — jewel turquoise, crimson rump & cobalt chest, sleek short tail!)
        bodyHi: '#4ade80', body: '#22c55e', bodyShade: '#0e7490', belly: '#06b6d4',
        wingShoulder: '#1e293b', wingCovert: '#e11d48', wingGreen: '#0284c7', wingPrimary: '#1d4ed8', wingTip: '#0f172a', wingUnder: '#0369a1',
        tailCenter: '#0f172a', tailMid: '#1e293b', tailOuter: '#38bdf8',
        face: '#86efac', faceLine: '#0f172a', beakUpper: '#1e293b', beakTip: '#020617', beakLower: '#0f172a', eye: '#0f172a',
        rgb: [6, 182, 212]
    },
    {
        kind: 'hummingbird',
        // Ruby-Throated Emerald Hummingbird (fast fluttering jewel bird with needle beak!)
        bodyHi: '#86efac', body: '#16a34a', bodyShade: '#065f46', belly: '#f43f5e',
        wingShoulder: '#0ea5e9', wingCovert: '#38bdf8', wingGreen: '#0284c7', wingPrimary: '#1e3a8a', wingTip: '#0f172a', wingUnder: '#0f766e',
        tailCenter: '#1e3a8a', tailMid: '#0284c7', tailOuter: '#38bdf8',
        face: '#4ade80', faceLine: '#e11d48', beakUpper: '#1e293b', beakTip: '#0f172a', beakLower: '#0f172a', eye: '#020617',
        rgb: [244, 63, 94]
    },
    {
        kind: 'macaw',
        // Great Green Macaw (Ara ambiguus)
        bodyHi: '#4ade80', body: '#16a34a', bodyShade: '#14532d', belly: '#22c55e',
        wingShoulder: '#ea580c', wingCovert: '#22c55e', wingGreen: '#0d9488', wingPrimary: '#0284c7', wingTip: '#1e3a8a', wingUnder: '#15803d',
        tailCenter: '#dc2626', tailMid: '#991b1b', tailOuter: '#0ea5e9',
        face: '#fef3c7', faceLine: '#b91c1c', beakUpper: '#334155', beakTip: '#0f172a', beakLower: '#0f172a', eye: '#0f172a',
        rgb: [34, 197, 94]
    },
]);

export class PixelParrot {
    constructor() {
        const slot = parrotSpawnSlot++;
        this.homeXFrac = PARROT_HOME_LANES[slot % PARROT_HOME_LANES.length];
        this.homeYFrac = PARROT_ALT_BANDS[slot % PARROT_ALT_BANDS.length];
        this.x = Math.max(24, Math.min(pw - 24, this.homeXFrac * pw + (Math.random() - 0.5) * 32));
        this.y = Math.max(22, Math.min(ph * 0.52, this.homeYFrac * ph + (Math.random() - 0.5) * 16));
        this.dir = (slot % 2 === 0) ? 1 : -1;
        this.vx = this.dir * (0.40 + Math.random() * 0.16);
        this.vy = (Math.random() - 0.5) * 0.10;
        this.phase = Math.random() * Math.PI * 2;
        this.palette = PARROT_PALETTES[slot % PARROT_PALETTES.length];
        this.rgb = this.palette.rgb;

        this.state = 'flying';
        this.stateTimer = 150 + Math.random() * 200;
        this.eatCooldown = 0;
        this.perchTarget = null;
        this.targetFruit = null;
        this.waypointY = this.y;
        this.headLook = 0;
        this.beakOpen = 0;
        this.tailWave = Math.random() * Math.PI * 2;
    }

    pickPerchSpot() {
        const spots = getRainforestPerchSpots(pw, ph);
        // Prefer an unoccupied perch closest to this parrot's home side!
        const homeX = this.homeXFrac * pw;
        let best = spots[0];
        let bestScore = Infinity;
        for (let i = 0; i < spots.length; i++) {
            const s = spots[i];
            let taken = false;
            for (let j = 0; j < creatures.length; j++) {
                const other = creatures[j];
                if (other && other !== this && (other.state === 'perched' || other.state === 'perching')) {
                    const ox = other.perchTarget ? other.perchTarget.x : other.x;
                    if (Math.abs(ox - s.x) < 18) { taken = true; break; }
                }
            }
            const score = Math.abs(s.x - homeX) + (taken ? 400 : 0) + Math.random() * 45;
            if (score < bestScore) {
                bestScore = score;
                best = s;
            }
        }
        return best;
    }

    update(time) {
        if (this.eatCooldown > 0) this.eatCooldown = Math.max(0, this.eatCooldown - frameScale);
        this.tailWave += 0.12 * frameScale;

        const fruit = findAvailableStimulus(this, 'tropical_fruit', Math.max(480, pw));
        if (fruit && this.state !== 'eating') {
            this.targetFruit = fruit;
            this.state = 'flying';
            this.perchTarget = null;
        }

        if (this.state === 'eating') {
            this.phase += 0.36 * frameScale;
            this.stateTimer -= frameScale;
            this.beakOpen = Math.sin(this.phase * 1.4) > 0 ? 1 : 0;

            if (this.targetFruit && this.targetFruit.life > 0) {
                this.targetFruit.beingEaten = true;
                this.targetFruit.life = Math.max(this.targetFruit.life, this.stateTimer + 4);
                const hoverBob = Math.sin(this.phase * 0.45) * 1.5;
                const targetX = this.targetFruit.x - this.dir * 12;
                // Smoothly hover right beside the fruit on the bank or water — ZERO upward teleport!
                const targetY = Math.min(ph * 0.77, this.targetFruit.y - 4 + hoverBob);
                const dxEat = targetX - this.x;
                const dyEat = targetY - this.y;
                const stepScale = frameSmoothing(0.16);
                this.x += dxEat * stepScale;
                this.y += dyEat * stepScale;
                this.vx = dxEat * 0.08;
                this.vy = dyEat * 0.08;
                if (this.stateTimer <= 4) {
                    this.targetFruit.life = 0;
                    this.targetFruit.beingEaten = false;
                }
            }

            if (this.stateTimer <= 0) {
                if (this.targetFruit) {
                    this.targetFruit.life = 0;
                    this.targetFruit.beingEaten = false;
                }
                this.state = 'flying';
                this.eatCooldown = 85;
                this.beakOpen = 0;
                this.targetFruit = null;
                this.vx = this.dir * 0.44;
                this.vy = -0.34;
                this.waypointY = Math.max(24, this.homeYFrac * ph);
                this.stateTimer = 170 + Math.random() * 190;
            }
            return;
        }

        if (this.state === 'perched') {
            this.phase += 0.04 * frameScale;
            this.stateTimer -= frameScale;
            this.vx = 0;
            this.vy = 0;

            if (frameChance(0.018)) {
                this.headLook = (Math.random() < 0.4) ? -1 : 0;
            }
            if (frameChance(0.012)) {
                this.beakOpen = this.beakOpen ? 0 : 1;
            }

            if (this.stateTimer <= 0 || fruit) {
                this.state = 'flying';
                this.headLook = 0;
                this.beakOpen = 0;
                this.dir = (this.x < pw * 0.5) ? 1 : -1;
                this.vx = this.dir * 0.44;
                this.vy = -0.18;
                this.waypointY = 24 + Math.random() * (ph * 0.34);
                this.stateTimer = 170 + Math.random() * 210;
            }
            return;
        }

        if (fruit) {
            this.phase += 0.24 * frameScale;
            const dx = fruit.x - this.x;
            const dy = fruit.y - this.y;
            const dist = Math.max(1, Math.hypot(dx, dy));

            const desiredVx = (dx / dist) * 0.72;
            const desiredVy = (dy / dist) * 0.56;
            this.vx += (desiredVx - this.vx) * frameSmoothing(0.10);
            this.vy += (desiredVy - this.vy) * frameSmoothing(0.10);

            if (Math.abs(dx) > 4) {
                this.dir = dx >= 0 ? 1 : -1;
            }
            this.beakOpen = dist < 26 ? 1 : 0;

            this.x += this.vx * frameScale;
            this.y += this.vy * frameScale;

            if (dist < 14) {
                this.state = 'eating';
                this.stateTimer = 42;
                this.targetFruit = fruit;
                fruit.claimedBy = this;
                this.vx *= 0.2;
                this.vy *= 0.2;
            }
            return;
        }

        if (this.state === 'perching' && this.perchTarget) {
            this.phase += 0.22 * frameScale;
            const dx = this.perchTarget.x - this.x;
            const dy = this.perchTarget.y - this.y;
            const dist = Math.max(1, Math.hypot(dx, dy));

            const speed = Math.min(0.54, Math.max(0.18, dist * 0.03));
            const desiredVx = (dx / dist) * speed;
            const desiredVy = (dy / dist) * speed;
            this.vx += (desiredVx - this.vx) * frameSmoothing(0.08);
            this.vy += (desiredVy - this.vy) * frameSmoothing(0.08);
            if (Math.abs(dx) > 3) this.dir = dx >= 0 ? 1 : -1;

            this.x += this.vx * frameScale;
            this.y += this.vy * frameScale;

            if (dist < 5) {
                this.x = this.perchTarget.x;
                this.y = this.perchTarget.y;
                this.state = 'perched';
                this.stateTimer = 150 + Math.random() * 200;
                this.dir = this.perchTarget.dir || ((this.x < pw * 0.5) ? 1 : -1);
                this.perchTarget = null;
            }
            return;
        }

        this.phase += 0.17 * frameScale;
        this.stateTimer -= frameScale;

        if (this.stateTimer <= 0) {
            if (Math.random() < 0.34) {
                this.perchTarget = this.pickPerchSpot();
                this.state = 'perching';
            } else {
                this.waypointY = 22 + Math.random() * (ph * 0.36);
                if (Math.random() < 0.35 && this.x > pw * 0.18 && this.x < pw * 0.82) {
                    this.dir *= -1;
                }
                this.stateTimer = 150 + Math.random() * 210;
            }
        }

        // Strong home-lane balance & peer separation so macaws NEVER stack on top of each other!
        const homeX = this.homeXFrac * pw;
        const homeDx = homeX - this.x;
        let sepX = 0;
        let sepY = 0;
        for (let i = 0; i < creatures.length; i++) {
            const other = creatures[i];
            if (!other || other === this || typeof other.x !== 'number') continue;
            const ox = this.x - other.x;
            const oy = this.y - other.y;
            const od = Math.hypot(ox, oy);
            if (od > 0.5 && od < 80) {
                const push = (80 - od) / 80;
                sepX += (ox / od) * 0.28 * push;
                sepY += (oy / od) * 0.22 * push;
            }
        }
        const homePull = Math.abs(homeDx) > pw * 0.30 ? Math.sign(homeDx) * 0.08 : 0;

        const targetVx = this.dir * (0.42 + Math.sin(time * 0.001 + this.phase * 0.2) * 0.09) + sepX + homePull;
        const dyWay = this.waypointY - this.y;
        let targetVy = Math.max(-0.34, Math.min(0.26, dyWay * 0.016 + Math.sin(time * 0.002 + this.phase * 0.3) * 0.05 + sepY));
        // If returning from eating fruit near the riverbank, climb back up smoothly with natural wingbeats (NEVER teleport!)
        if (this.y > ph * 0.50) {
            targetVy = Math.min(targetVy, -0.34);
        }

        this.vx += (targetVx - this.vx) * frameSmoothing(0.055);
        this.vy += (targetVy - this.vy) * frameSmoothing(0.055);
        if (Math.abs(this.vx) > 0.08) {
            this.dir = this.vx >= 0 ? 1 : -1;
        }

        this.x += this.vx * frameScale;
        this.y += this.vy * frameScale;

        if (this.y < 18) { this.y = 18; this.vy = Math.abs(this.vy) * 0.5 + 0.04; }
        // River-surface safety floor ONLY (prevents underwater clipping without EVER snapping birds up to mid-screen!)
        const riverSafetyY = ph * 0.77;
        if (this.y > riverSafetyY) { this.y = riverSafetyY; this.vy = -Math.abs(this.vy) * 0.4 - 0.14; }

        if (this.x < 18) { this.x = 18; this.dir = 1; this.vx = Math.abs(this.vx) + 0.12; }
        if (this.x > pw - 18) { this.x = pw - 18; this.dir = -1; this.vx = -Math.abs(this.vx) - 0.12; }
    }

    draw() {
        const p = this.palette;
        const dir = this.dir;
        const bx = Math.round(this.x);
        const by = Math.round(this.y);

        // 1:1 doğal piksel ızgarasında Selective Outline (sel-out) destekli kesintisiz çizim
        const colorToIdx = new Map();
        const idxPalette = [null, '#090d1c'];
        colorToIdx.set('#090d1c', 1);
        const getColIdx = (col) => {
            let idx = colorToIdx.get(col);
            if (!idx) {
                idx = idxPalette.length;
                idxPalette.push(col);
                colorToIdx.set(col, idx);
            }
            return idx;
        };

        RasterBuffer.begin(bx - 36, by - 20, 72, 48);
        const px = (x, y, w, h, col) => {
            const drawX = dir > 0 ? (bx + x) : (bx - x - w);
            RasterBuffer.plotSpanWorld(drawX, by + y, w, h, getColIdx(col));
        };

        if (this.state === 'perched') {
            const breath = Math.sin(this.phase) > 0.35 ? -1 : 0;
            const lookDir = this.headLook === -1 ? -1 : 1;
            const blink = Math.sin(this.phase * 0.45) > 0.96;

            // Dalın arkasından kesintisiz sarkan zarif Ara kuyruğu
            let prevTx = null;
            for (let t = 0; t < 17; t++) {
                const sway = t > 6 ? Math.round(Math.sin(this.phase * 0.55 - t * 0.14) * ((t - 6) * 0.08)) : 0;
                const tx = -4 - Math.floor(t * 0.32) + sway;
                const ty = 4 + t;
                if (prevTx !== null && Math.abs(tx - prevTx) > 0) {
                    const step = tx > prevTx ? 1 : -1;
                    for (let bxStep = prevTx; bxStep !== tx; bxStep += step) {
                        px(bxStep, ty, 1, 1, t < 12 ? p.tailCenter : p.tailOuter);
                    }
                }
                px(tx, ty, t < 11 ? 2 : 1, 1, t < 12 ? p.tailCenter : p.tailOuter);
                if (t < 10) px(tx + 1, ty, 1, 1, p.tailMid);
                prevTx = tx;
            }

            // İncik tüyleri ve dalı kavrayan zygodactyl pençeler
            px(-2, 3, 2, 1, p.bodyShade);
            px(1, 3, 2, 1, p.bodyShade);
            px(-3, 4, 2, 2, '#334155');
            px(1, 4, 2, 2, '#334155');
            px(-3, 5, 1, 1, '#0f172a');
            px(2, 5, 1, 1, '#0f172a');

            // Zarif dik gövde, göğüs ve sırt hacmi
            px(-3, -5 + breath, 6, 6, p.body);
            px(-2, -1 + breath, 5, 4, p.belly);
            px(2, -5 + breath, 2, 6, p.bodyHi);
            px(-4, -3 + breath, 2, 5, p.bodyShade);

            // Katlanmış çok katmanlı kanat telekleri (pürüzsüz konik silüet)
            px(-3, -4 + breath, 4, 3, p.wingShoulder);
            px(-4, -1 + breath, 4, 2, p.wingCovert);
            px(-4, 1 + breath, 3, 2, p.wingGreen);
            px(-5, 3 + breath, 3, 3, p.wingPrimary);
            px(-5, 6 + breath, 2, 2, p.wingTip);

            // Baş, tepe ve yüz
            const hy = -9 + breath;
            px(-2, hy, 6, 4, p.body);
            px(-1, hy - 1, 4, 1, p.bodyHi);
            px(-2, hy + 1, 1, 2, p.bodyShade);

            if (lookDir === 1) {
                px(1, hy + 1, 3, 2, p.face);
                px(1, hy + 3, 2, 1, p.faceLine);
                px(2, hy + 1, 1, 1, blink ? p.faceLine : p.eye);
                px(4, hy + 1, 2, 1, p.beakUpper);
                px(4, hy + 2, 3, 1, p.beakUpper);
                px(6, hy + 2, 1, 2, p.beakTip);
                px(5, hy + 3, 1, 1, p.beakTip);
                px(4, hy + 3 + this.beakOpen, 2, 1, p.beakLower);
            } else {
                px(-2, hy + 1, 3, 2, p.face);
                px(-1, hy + 3, 2, 1, p.faceLine);
                px(-1, hy + 1, 1, 1, blink ? p.faceLine : p.eye);
                px(-4, hy + 1, 2, 1, p.beakUpper);
                px(-5, hy + 2, 3, 1, p.beakUpper);
                px(-5, hy + 2, 1, 2, p.beakTip);
                px(-4, hy + 3, 1, 1, p.beakTip);
                px(-4, hy + 3 + this.beakOpen, 2, 1, p.beakLower);
            }
            RasterBuffer.finalizeAndFlush(pRect, idxPalette, 0, false);
            return;
        }

        if (p.kind === 'hummingbird') {
            // Ultra-fast fluttering jewel Emerald Hummingbird (16x10px, needle beak, darting hover!)
            const beat = Math.sin(this.phase * 3.4);
            const hLift = Math.round(-beat * 0.6);
            // Forked iridescent tail
            px(-7, 1 + hLift, 3, 2, p.tailCenter);
            px(-9, 2 + hLift, 2, 1, p.tailOuter);
            // Jewel emerald body + glowing ruby gorget throat!
            px(-4, -1 + hLift, 7, 3, p.body);
            px(-3, -2 + hLift, 5, 1, p.bodyHi);
            px(0, 1 + hLift, 4, 2, p.belly);
            // Head + eye + needle-thin hovering beak
            px(2, -3 + hLift, 4, 3, p.body);
            px(3, -3 + hLift, 2, 1, p.bodyHi);
            px(4, -2 + hLift, 1, 1, p.eye);
            px(6, -2 + hLift, 5, 1, p.beakUpper);
            // Rapid hummingbird figure-8 blurred wings!
            if (beat >= 0) {
                px(-2, -5 + hLift, 4, 3, p.wingCovert);
                px(-4, -7 + hLift, 4, 2, p.wingPrimary);
            } else {
                px(-1, 1 + hLift, 4, 3, p.wingCovert);
                px(-3, 3 + hLift, 3, 2, p.wingPrimary);
            }
            RasterBuffer.finalizeAndFlush(pRect, idxPalette, 0, false);
            return;
        }

        const isHovering = this.state === 'eating' || (this.state === 'perching' && Math.hypot(this.vx, this.vy) < 0.28);
        const cycle = this.phase % (Math.PI * 4);
        const isGliding = !isHovering && !this.targetFruit && cycle > Math.PI * 2.7;
        const wingSin = isGliding ? 0.12 : Math.sin(this.phase);

        const pitch = isHovering ? -1 : Math.max(-2, Math.min(2, Math.round(this.vy * 6)));
        const liftY = Math.round(-wingSin * 0.9);
        const headPitch = pitch;
        const rearPitch = -Math.sign(pitch);

        // Uzak (arka) kanat derinlik katmanı
        if (isHovering) {
            px(1, -3 + liftY, 4, 2, p.wingUnder);
            px(0, -5 + liftY, 4, 2, p.wingPrimary);
            px(-1, -7 + liftY, 3, 2, p.wingTip);
        } else if (wingSin > 0.12) {
            const farLift = Math.round(wingSin * 5);
            px(1, -2 - Math.floor(farLift * 0.4) + liftY, 4, 2, p.wingUnder);
            px(0, -4 - Math.floor(farLift * 0.8) + liftY, 4, 2, p.wingPrimary);
            px(-2, -5 - farLift + liftY, 4, 2, p.wingTip);
            px(-3, -6 - farLift + liftY, 2, 1, p.wingTip);
        }

        // Kesintisiz uzun Ara / Kuetzal kuyruğu (Tanager daha kısa çevik kuyruk taşır!)
        const tailLen = 23;
        const effectiveTail = p.kind === 'tanager' ? 9 : tailLen;
        let prevTy = null;
        for (let t = 0; t < effectiveTail; t++) {
            const tx = -7 - t;
            const waveScale = p.kind === 'quetzal' ? 0.10 : 0.06;
            const waveOffset = Math.sin(this.tailWave - t * 0.22) * (t * waveScale);
            const pitchOffset = -pitch * (t * 0.16);
            const ty = Math.round(1 + t * 0.11 + pitchOffset + waveOffset + liftY);

            if (prevTy !== null && ty !== prevTy) {
                const step = ty > prevTy ? 1 : -1;
                for (let byStep = prevTy; byStep !== ty; byStep += step) {
                    px(tx, byStep, 1, 1, t < 13 ? p.tailMid : p.tailCenter);
                }
            }
            px(tx, ty, 1, 1, p.tailCenter);
            if (t < 7) {
                px(tx, ty - 1, 1, 1, p.tailMid);
            }
            if (t >= 1 && t < (p.kind === 'quetzal' ? 21 : 14)) {
                const twinGap = p.kind === 'quetzal' ? 2 : 1;
                px(tx, ty + twinGap, 1, 1, p.tailOuter);
                if (isHovering && t >= 4 && t < 9) {
                    px(tx, ty - 1, 1, 1, p.tailOuter);
                }
            }
            prevTy = ty;
        }

        // Aerodinamik damla gövde ve yumuşak göğüs eğrisi
        px(-7, 0 + rearPitch + liftY, 3, 2, p.bodyShade);
        px(-5, -1 + rearPitch + liftY, 5, 2, p.body);
        px(0, -1 + liftY, 5, 3, p.body);
        px(-2, -2 + liftY, 6, 1, p.bodyHi);
        px(2, 0 + headPitch + liftY, 4, 2, p.bodyHi);
        px(1, 1 + headPitch + liftY, 5, 2, p.belly);
        px(-2, 2 + rearPitch + liftY, 5, 1, p.belly);
        px(-6, 2 + rearPitch + liftY, 5, 1, p.bodyShade);

        if (isHovering) {
            px(-1, 3 + liftY, 2, 2, '#334155');
            px(2, 3 + liftY, 2, 2, '#334155');
            px(2, 5 + liftY, 1, 1, '#0f172a');
        } else {
            px(-4, 3 + rearPitch + liftY, 3, 1, '#1e293b');
        }

        // Baş, krem yüz yaması, net 1px göz ve türe özgü gaga (Quetzal crest + Tanager pointed beak!)
        const hx = 5;
        const hy = -4 + headPitch + liftY;

        px(4, hy + 2, 2, 3, p.body);
        px(hx, hy + 1, 5, 3, p.body);
        px(hx + 1, hy, 4, 1, p.bodyHi);
        if (p.kind === 'quetzal') {
            px(hx + 1, hy - 1, 3, 1, p.bodyHi); // Royal golden-green Quetzal crest!
        }
        px(hx - 1, hy + 1, 1, 2, p.bodyShade);

        px(hx + 2, hy + 1, 3, 2, p.face);
        px(hx + 2, hy + 3, 2, 1, p.faceLine);
        px(hx + 3, hy + 1, 1, 1, p.eye);

        if (p.kind === 'tanager' || p.kind === 'quetzal') {
            px(hx + 5, hy + 1, 3, 1, p.beakUpper);
            px(hx + 5, hy + 2, 2, 1, p.beakLower);
        } else {
            px(hx + 5, hy + 1, 2, 1, p.beakUpper);
            px(hx + 5, hy + 2, 3, 1, p.beakUpper);
            px(hx + 7, hy + 2, 1, 2, p.beakTip);
            px(hx + 6, hy + 3, 1, 1, p.beakTip);
            px(hx + 5, hy + 3 + this.beakOpen, 2, 1, p.beakLower);
        }

        if (this.state === 'eating' && this.beakOpen) {
            px(hx + 8, hy + 3, 1, 1, '#facc15');
            px(hx + 7, hy + 4, 1, 1, '#fb7185');
        }

        // Geriye doğru zarif kıvrımlı, sivrilen uçlu yakın (ön) kanat telekleri
        if (isHovering) {
            px(-1, -2 + liftY, 4, 2, p.wingShoulder);
            px(-3, -4 + liftY, 5, 2, p.wingCovert);
            px(-5, -6 + liftY, 5, 2, p.wingGreen);
            px(-7, -8 + liftY, 5, 2, p.wingPrimary);
            px(-9, -10 + liftY, 4, 2, p.wingTip);
            px(-6, -10 + liftY, 2, 1, p.wingTip);
            px(-3, -9 + liftY, 2, 1, p.wingTip);
        } else if (isGliding || (wingSin >= -0.22 && wingSin <= 0.22)) {
            px(-1, -1 + liftY, 5, 2, p.wingShoulder);
            px(-5, -2 + liftY, 6, 2, p.wingCovert);
            px(-9, -3 + liftY, 5, 2, p.wingGreen);
            px(-12, -4 + liftY, 5, 2, p.wingPrimary);
            px(-15, -4 + liftY, 4, 1, p.wingTip);
            px(-14, -5 + liftY, 3, 1, p.wingTip);
            px(-10, -2 + liftY, 2, 1, p.wingPrimary);
        } else if (wingSin > 0.22 && wingSin <= 0.65) {
            px(-1, -2 + liftY, 5, 2, p.wingShoulder);
            px(-4, -4 + liftY, 6, 2, p.wingCovert);
            px(-7, -5 + liftY, 5, 2, p.wingGreen);
            px(-10, -6 + liftY, 5, 2, p.wingPrimary);
            px(-12, -7 + liftY, 4, 1, p.wingTip);
            px(-13, -8 + liftY, 2, 1, p.wingTip);
            px(-10, -4 + liftY, 2, 1, p.wingPrimary);
        } else if (wingSin > 0.65) {
            px(-1, -2 + liftY, 5, 2, p.wingShoulder);
            px(-3, -4 + liftY, 5, 2, p.wingCovert);
            px(-5, -6 + liftY, 6, 2, p.wingGreen);
            px(-7, -8 + liftY, 5, 2, p.wingPrimary);
            px(-9, -10 + liftY, 5, 2, p.wingPrimary);
            px(-11, -11 + liftY, 4, 1, p.wingTip);
            px(-12, -12 + liftY, 3, 1, p.wingTip);
            px(-9, -7 + liftY, 2, 1, p.wingTip);
        } else if (wingSin < -0.22 && wingSin >= -0.65) {
            px(0, 0 + liftY, 5, 2, p.wingShoulder);
            px(-3, 2 + liftY, 5, 2, p.wingCovert);
            px(-6, 4 + liftY, 5, 2, p.wingGreen);
            px(-9, 6 + liftY, 5, 2, p.wingPrimary);
            px(-11, 7 + liftY, 4, 1, p.wingTip);
            px(-12, 8 + liftY, 2, 1, p.wingTip);
        } else {
            px(0, 1 + liftY, 4, 2, p.wingShoulder);
            px(-2, 3 + liftY, 4, 2, p.wingCovert);
            px(-4, 5 + liftY, 4, 2, p.wingGreen);
            px(-6, 7 + liftY, 4, 2, p.wingPrimary);
            px(-8, 9 + liftY, 3, 2, p.wingTip);
            px(-9, 10 + liftY, 2, 1, p.wingTip);
        }
        RasterBuffer.finalizeAndFlush(pRect, idxPalette, 0, false);
    }
}

// ============================================================================
// ============================================================================

// ============================================================================
// BÖLÜM SONU: PAPAĞAN SINIFI VE DAVRANIŞLARI
// ============================================================================
