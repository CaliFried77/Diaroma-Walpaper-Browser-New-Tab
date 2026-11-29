import { pw, ph, frameScale, frameChance, flora, creatures, pRect } from './07-habitat-state.js';
import { isLightMode } from './01-core-ui.js';
import { findAvailableStimulus } from './creature-utils.js';
import { getGroundY } from './habitat-geometry.js';
import { getMeadowHiveEntrances } from './meadow-diorama.js';

/* PIXELBEE — Detailed Artisan Honeybee & Plush Woodland Bumblebee Colony.
   - Spread gracefully across the entire meadow via staggered home-forage territories and
     gentle peer separation (never clumps all bees onto the right apiary!).
   - Rich 1px artisan detail: translucent veined sunlit wings, fuzzy banded golden abdomen,
     sunlit thorax rim, curved antennae, hind-leg golden pollen baskets, and natural hovering
     nectar sipping. Stays flying freely in all weather. */

// ============================================================================
// BÖLÜM BAŞI: ARI SINIFI VE DENGELİ DAĞILIMLI EKOLOJİK DAVRANIŞLAR
// ============================================================================

const BEE_HOME_LANES = [0.12, 0.24, 0.38, 0.52, 0.66, 0.78, 0.18, 0.45, 0.72];
const BEE_ALT_BANDS = [24, 42, 58, 30, 50, 66, 26, 46, 62];
let beeSpawnSlot = 0;

export class PixelBee {
    constructor() {
        const slot = beeSpawnSlot++;
        this.homeXFrac = BEE_HOME_LANES[slot % BEE_HOME_LANES.length];
        this.cruiseAlt = BEE_ALT_BANDS[slot % BEE_ALT_BANDS.length] + (Math.random() - 0.5) * 8;
        this.altPhase = Math.random() * Math.PI * 2;
        const laneX = this.homeXFrac * Math.max(80, pw);
        this.x = Math.max(24, Math.min(pw - 24, laneX + (Math.random() - 0.5) * 40));
        const gy = getGroundY(this.x, 'meadow', pw, ph);
        this.y = Math.max(Math.round(ph * 0.36), gy - this.cruiseAlt);

        this.dir = Math.random() < 0.5 ? 1 : -1;
        this.vx = this.dir * (0.34 + Math.random() * 0.18);
        this.vy = (Math.random() - 0.5) * 0.14;
        this.phase = Math.random() * Math.PI * 2;

        const roll = Math.random();
        this.species = roll < 0.54 ? 'honey' : (roll < 0.86 ? 'bumble' : 'carpenter');
        this.isBumble = this.species !== 'honey';
        this.rgb = this.species === 'carpenter' ? [168, 152, 204] : [238, 184, 76];

        this.sipTimer = 0;
        this.eatCooldown = 55 + Math.floor(Math.random() * 65);
        this.perchedFlower = null;
        this.targetFlower = null;
        this.hasPollen = slot % 4 === 0;
        this.visitingHive = null;
        this.sipNectar = null;
        this.sipSpot = null;
        this.trail = [];
    }

    update() {
        this.phase += (this.sipTimer > 0 && !this.sipNectar ? 0.14 : 0.46) * frameScale;
        if (this.eatCooldown > 0) this.eatCooldown = Math.max(0, this.eatCooldown - frameScale);

        if (this.sipTimer > 0) {
            this.sipTimer = Math.max(0, this.sipTimer - frameScale);
            this.vx *= Math.pow(0.76, frameScale);
            this.vy *= Math.pow(0.76, frameScale);

            if (this.sipNectar) {
                // Lively hovering nectar sip beside the wildflower crown!
                this.sipNectar.life = Math.max(this.sipNectar.life, this.sipTimer + 4);
                const hoverX = this.sipNectar.x + Math.sin(this.phase * 0.25) * 3.0;
                const hoverY = this.sipNectar.y - 4 + Math.cos(this.phase * 0.35) * 1.5;
                this.x += (hoverX - this.x) * Math.min(1, 0.25 * frameScale);
                this.y += (hoverY - this.y) * Math.min(1, 0.25 * frameScale);
            } else if (this.perchedFlower) {
                this.perchedFlower.beeWeight = 1;
                const tx = this.perchedFlower.tipX !== undefined ? this.perchedFlower.tipX : this.perchedFlower.x;
                const ty = this.perchedFlower.tipY !== undefined
                    ? this.perchedFlower.tipY
                    : (getGroundY(this.perchedFlower.x, 'meadow', pw, ph) - (this.perchedFlower.h || 14));
                this.x = tx;
                this.y = ty - 3;
            } else if (this.visitingHive) {
                this.x = this.visitingHive.x;
                this.y = this.visitingHive.y;
            } else if (this.sipSpot) {
                this.x = this.sipSpot.x;
                this.y = this.sipSpot.y;
            }

            if (this.sipTimer === 0) {
                if (this.perchedFlower) {
                    this.hasPollen = true;
                    this.perchedFlower.beeWeight = 0;
                }
                if (this.sipNectar) {
                    this.sipNectar.life = 0;
                    this.hasPollen = true;
                }
                if (this.visitingHive) this.hasPollen = false;
                this.perchedFlower = null;
                this.targetFlower = null;
                this.visitingHive = null;
                this.sipNectar = null;
                this.sipSpot = null;

                // Lift gracefully back into a varied mid-air meadow flight corridor after leaving flower/hive!
                this.cruiseAlt = 24 + Math.random() * 44;
                const homeX = this.homeXFrac * pw;
                const awayDir = homeX >= this.x ? 1 : -1;
                this.vx = awayDir * (0.40 + Math.random() * 0.14);
                this.vy = -0.34 - Math.random() * 0.18;
                this.dir = this.vx >= 0 ? 1 : -1;
                this.eatCooldown = 120 + Math.floor(Math.random() * 75);
            }
            return;
        }

        const nectar = findAvailableStimulus(this, 'honey_nectar', Math.max(360, pw * 0.85));
        if (nectar) {
            this.targetFlower = null;
            const targetY = nectar.y - 4;
            const dx = nectar.x - this.x;
            const dy = targetY - this.y;
            const dist = Math.max(1, Math.hypot(dx, dy));
            if (dist < 8 && nectar.landed !== false) {
                this.sipNectar = nectar;
                nectar.claimedBy = this;
                this.sipTimer = 36;
                return;
            }
            this.vx += (dx / dist) * 0.062 * frameScale;
            this.vy += (dy / dist) * 0.062 * frameScale;
        } else if (this.eatCooldown === 0 && this.hasPollen) {
            const entrances = getMeadowHiveEntrances(pw, ph);
            if (!this._homeSlot) {
                this._homeSlot = entrances[Math.floor(Math.random() * entrances.length)];
            }
            const target = this._homeSlot;
            const dx = target.x - this.x;
            const dy = target.y - this.y;
            const dist = Math.max(1, Math.hypot(dx, dy));
            this.vx += (dx / dist) * 0.048 * frameScale;
            this.vy += (dy / dist) * 0.048 * frameScale;
            if (dist < 7) {
                this.visitingHive = { x: target.x, y: target.y };
                this._homeSlot = null;
                this.sipTimer = 34;
                return;
            }
        } else {
            // Soft horizontal meadow territory & peer separation so bees spread gracefully across the whole field!
            const homeX = this.homeXFrac * pw;
            const homeDx = homeX - this.x;
            if (Math.abs(homeDx) > pw * 0.22) {
                this.vx += Math.sign(homeDx) * 0.028 * frameScale;
            }
            for (let i = 0; i < creatures.length; i++) {
                const other = creatures[i];
                if (!other || other === this || typeof other.x !== 'number') continue;
                const ox = this.x - other.x;
                const oy = this.y - other.y;
                const od = Math.hypot(ox, oy);
                if (od > 0.5 && od < 36) {
                    const push = (36 - od) / 36;
                    this.vx += (ox / od) * 0.032 * push * frameScale;
                    this.vy += (oy / od) * 0.024 * push * frameScale;
                }
            }

            if (this.eatCooldown === 0) {
                if (!this.targetFlower && frameChance(0.032)) {
                    let pick = null;
                    let seen = 0;
                    for (let idx = 0; idx < flora.length; idx++) {
                        const item = flora[idx];
                        if (item.type === 'sunflower' || item.type === 'foxglove' || (item.type === 'meadow' && item.hasBloom)) {
                            if (Math.abs(item.x - homeX) < pw * 0.28) {
                                seen++;
                                if (Math.random() * seen < 1) pick = item;
                            }
                        }
                    }
                    this.targetFlower = pick;
                }

                if (this.targetFlower) {
                    const fx = this.targetFlower.tipX !== undefined ? this.targetFlower.tipX : this.targetFlower.x;
                    const fy = (this.targetFlower.tipY !== undefined
                        ? this.targetFlower.tipY
                        : (getGroundY(this.targetFlower.x, 'meadow', pw, ph) - (this.targetFlower.h || 14))) - 3;
                    const dx = fx - this.x;
                    const dy = fy - this.y;
                    const dist = Math.max(1, Math.hypot(dx, dy));
                    this.vx += (dx / dist) * 0.048 * frameScale;
                    this.vy += (dy / dist) * 0.048 * frameScale;
                    if (dist < 6) {
                        this.perchedFlower = this.targetFlower;
                        this.sipTimer = 42 + Math.floor(Math.random() * 34);
                        return;
                    }
                } else {
                    const gyHere = getGroundY(this.x, 'meadow', pw, ph);
                    const desiredY = Math.max(Math.round(ph * 0.36), gyHere - this.cruiseAlt + Math.sin(this.phase * 0.08 + this.altPhase) * 10);
                    this.vx += (Math.random() - 0.5) * 0.028 * frameScale;
                    this.vy += ((desiredY - this.y) * 0.0028 + (Math.random() - 0.5) * 0.016) * frameScale;
                }
            } else {
                const gyHere = getGroundY(this.x, 'meadow', pw, ph);
                const desiredY = Math.max(Math.round(ph * 0.36), gyHere - this.cruiseAlt + Math.sin(this.phase * 0.08 + this.altPhase) * 10);
                this.vx += (Math.random() - 0.5) * 0.026 * frameScale;
                this.vy += ((desiredY - this.y) * 0.0032 + Math.sin(this.phase * 0.14) * 0.010 + (Math.random() - 0.5) * 0.014) * frameScale;
            }
        }

        const maxSpd = nectar ? 0.78 : 0.56;
        const spd = Math.hypot(this.vx, this.vy);
        if (spd > maxSpd) {
            this.vx = (this.vx / spd) * maxSpd;
            this.vy = (this.vy / spd) * maxSpd;
        } else if (spd < 0.18) {
            this.vx += this.dir * 0.035 * frameScale;
        }

        if (Math.abs(this.vx) > 0.05) this.dir = this.vx >= 0 ? 1 : -1;

        const groundY = getGroundY(this.x, 'meadow', pw, ph);
        const ceilingY = Math.round(ph * 0.34);
        const floorLim = groundY - (nectar || this.targetFlower ? 4 : 15);
        if (this.y < ceilingY && !nectar) this.vy += 0.032 * frameScale;
        if (this.y < 24) this.vy += 0.048 * frameScale;
        if (this.y > floorLim) this.vy -= 0.046 * frameScale;

        this.x += this.vx * frameScale;
        this.y += this.vy * frameScale;

        if (this.x < 14) { this.x = 14; this.vx = Math.abs(this.vx) + 0.12; this.dir = 1; }
        if (this.x > pw - 14) { this.x = pw - 14; this.vx = -Math.abs(this.vx) - 0.12; this.dir = -1; }

        if (this.hasPollen && !this.perchedFlower && !this.visitingHive && frameChance(0.20)) {
            this.trail.push({ x: this.x, y: this.y + 1, life: 12 });
            if (this.trail.length > 4) this.trail.shift();
        }
        for (let i = this.trail.length - 1; i >= 0; i--) {
            this.trail[i].life -= frameScale;
            if (this.trail[i].life <= 0) this.trail.splice(i, 1);
        }
    }

    draw() {
        const dir = this.dir;
        const bx = Math.round(this.x);
        const by = Math.round(this.y);
        const isPerched = this.sipTimer > 0 && !this.sipNectar;
        const px = (offX, offY, col) => pRect(bx + offX * dir, by + offY, 1, 1, col);

        // Delicate pollen dust glints behind pollen-carrying bees
        for (let i = 0; i < this.trail.length; i++) {
            const tr = this.trail[i];
            const alpha = ((tr.life / 14) * (isLightMode ? 0.56 : 0.68)).toFixed(2);
            pRect(tr.x - dir * 5, tr.y, 1, 1, `rgba(236, 192, 86, ${alpha})`);
        }

        // Grounded soft shadow projected onto meadow grass when skimming low
        const gy = getGroundY(bx, 'meadow', pw, ph);
        const heightAboveGround = gy - by;
        if (heightAboveGround > 2 && heightAboveGround < 30) {
            const shA = (0.30 * (1 - heightAboveGround / 30)).toFixed(2);
            pRect(bx - 2, gy, 5, 1, `rgba(6, 10, 8, ${shA})`);
        }

        // Layered translucent veined wings (100% symmetric via px(offX, offY))
        const wingBeat = isPerched ? 0 : (Math.sin(this.phase * 2.8) > 0 ? 1 : 0);
        const wingEdge = this.species === 'carpenter'
            ? 'rgba(208, 196, 238, 0.68)'
            : 'rgba(232, 242, 250, 0.72)';
        const wingVein = 'rgba(255, 255, 250, 0.55)';
        if (isPerched) {
            for (let x = -4; x <= 0; x++) px(x, -2, wingEdge);
            for (let x = -3; x <= -1; x++) px(x, -3, wingVein);
        } else {
            // Back wing
            const bh = 3 + wingBeat;
            for (let y = 2; y <= bh; y++) {
                px(-2, -y, wingEdge);
                px(-1, -y, wingEdge);
            }
            // Front sunlit wing
            const fh = 4 + wingBeat;
            for (let y = 2; y <= fh; y++) {
                px(0, -y, wingEdge);
                px(1, -y, y === fh ? wingVein : wingEdge);
            }
            px(0, -fh - 1, wingVein);
        }

        // Crisp dark charcoal & warm golden-ochre artisan palettes
        const o = '#15110e';
        const stripeDark = this.species === 'carpenter' ? '#2c2542' : '#ad721a';
        const stripeMid = this.species === 'carpenter' ? '#4f4678' : '#db9c2a';
        const stripeHi = this.species === 'carpenter' ? '#8c80b8' : '#f7d560';
        const thoraxCol = this.species === 'carpenter' ? '#362e52' : '#c28320';
        const eyeCol = '#1f2937';
        const eyeGlint = '#cbd5e1';

        // Tiny tucked legs underneath thorax & abdomen
        px(-1, 3, o);
        px(1, 3, o);
        px(2, 3, o);

        if (this.species === 'bumble') {
            // Plush fuzzy woodland bumblebee (11x7px, 100% pixel-symmetric for dir = ±1!)
            // Rear white-buff fuzzy tail tip (-5..-4)
            px(-5, 0, o); px(-5, 1, o);
            px(-4, -1, '#ebe4d1'); px(-4, 0, '#f5f0e1'); px(-4, 1, '#d6ccb4'); px(-4, 2, o);
            // Striped rounded fuzzy abdomen (-3..0)
            px(-3, -2, o); px(-3, -1, stripeHi); px(-3, 0, stripeMid); px(-3, 1, stripeDark); px(-3, 2, o);
            px(-2, -2, o); px(-2, -1, o); px(-2, 0, o); px(-2, 1, o); px(-2, 2, o);
            px(-1, -2, o); px(-1, -1, stripeHi); px(-1, 0, stripeMid); px(-1, 1, stripeDark); px(-1, 2, o);
            px(0, -2, o); px(0, -1, o); px(0, 0, o); px(0, 1, o); px(0, 2, o);
            // Fuzzy golden thorax collar (1..2)
            px(1, -2, stripeHi); px(1, -1, stripeHi); px(1, 0, thoraxCol); px(1, 1, stripeDark); px(1, 2, o);
            px(2, -2, o); px(2, -1, thoraxCol); px(2, 0, thoraxCol); px(2, 1, o); px(2, 2, o);
            // Head, eye & curved antenna (3..5)
            px(3, -1, o); px(3, 0, eyeCol); px(3, 1, o);
            px(4, -1, eyeGlint); px(4, 0, o); px(4, 1, o);
            px(4, -2, o); px(5, -3, o);
        } else {
            // Artisan Honeybee / Violet Carpenter Bee (10x6px, 100% pixel-symmetric for dir = ±1!)
            // Tapered stinger tip (-5)
            px(-5, 1, o);
            // Striped tapered abdomen (-4..0)
            px(-4, 0, o); px(-4, 1, stripeDark); px(-4, 2, o);
            px(-3, -1, stripeHi); px(-3, 0, stripeMid); px(-3, 1, stripeDark); px(-3, 2, o);
            px(-2, -1, o); px(-2, 0, o); px(-2, 1, o); px(-2, 2, o);
            px(-1, -1, stripeHi); px(-1, 0, stripeMid); px(-1, 1, stripeDark); px(-1, 2, o);
            px(0, -1, o); px(0, 0, o); px(0, 1, o); px(0, 2, o);
            // Fuzzy domed thorax (1..2)
            px(1, -2, stripeHi); px(1, -1, stripeMid); px(1, 0, thoraxCol); px(1, 1, stripeDark); px(1, 2, o);
            px(2, -1, thoraxCol); px(2, 0, thoraxCol); px(2, 1, o);
            // Sculpted head, compound eye glint & delicate antenna (3..5)
            px(3, -1, o); px(3, 0, eyeCol); px(3, 1, o);
            px(4, -1, eyeGlint); px(4, 0, o);
            px(4, -2, o); px(5, -3, o);
        }

        // Glowing golden hind-leg pollen basket (corbicula) when carrying pollen back to hive!
        if (this.hasPollen) {
            px(-1, 2, '#f5cf47');
            px(-2, 2, '#d99a26');
        }
    }
}

// ============================================================================
// BÖLÜM SONU: ARI SINIFI VE EKOLOJİK DAVRANIŞLARI
// ============================================================================
