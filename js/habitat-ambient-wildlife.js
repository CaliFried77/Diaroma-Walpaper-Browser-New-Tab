import { pw, ph, pRect, ctx } from './07-habitat-state.js';
import { isLightMode } from './01-core-ui.js';
import { getGroundY } from './habitat-geometry.js';
import { getArcticLedges } from './arctic-geometry.js';
import { drawPixelSprite } from './pixel-art-engine.js';
import { drawMeadowWildlifeActors, resetMeadowWildlife } from './meadow-diorama.js';
import { drawKoiPondWildlifeActors, resetKoiWildlife } from './koi-diorama.js';
import { drawBotanicalWildlifeActors, resetBotanicalWildlife } from './botanical-diorama.js';
import { resetRainforestWildlife } from './rainforest-diorama.js';
import { drawWetlandWildlifeActors, resetWetlandWildlife } from './wetland-diorama.js';
import { drawBettaWildlifeActors, resetBettaWildlife } from './betta-diorama.js';
import { drawReefWildlifeActors } from './reef-diorama.js';
import {
    drawArcticDioramaAlwaysPresentWildlife,
    drawArcticDioramaChristmasSky,
    drawArcticDioramaChristmasGround,
    drawArcticDioramaCandyCane,
    drawArcticDioramaGiftBox,
    drawArcticDioramaHeroTree,
} from './arctic-diorama.js';
import {
    SPRITE_HONEY_BEAR,
    SPRITE_AXOLOTL,
    SPRITE_SNAIL,
    SPRITE_HERON,
    SPRITE_TERRAPIN,
    SPRITE_GINGER_CAT,
    SPRITE_ROBIN,
    SPRITE_POLAR_BEAR,
    SPRITE_ARCTIC_HARE,
} from './pixel-sprites.js';

/* HABITAT AMBIENT WILDLIFE — hero-scale, widget-safe, click-reactive pixel-art
   hosts for every biome with natural resting/action rhythms, roaming Loch Ness,
   relocated Axolotl, sculpted coral-crimson Reef Octopus, and toggleable Arctic
   Christmas Wonderland. */

// ============================================================================
// BÖLÜM BAŞI: ETKİLEŞİMLİ HİTBOX VE TEPKİ YÖNETİMİ
// ============================================================================

let activeAmbientSceneProfile = null;
const ambientHitboxes = [];
const ambientReactions = new Map();
const ambientTouchPulses = [];

const AMBIENT_REACTION_DURATIONS = Object.freeze({
    meadow_bear: 3600,
    meadow_stag: 3200,
    betta_axolotl: 4200,
    betta_snail: 3000,
    betta_shrimp: 1500,
    wetland_heron: 1550,
    wetland_turtle: 2400,
    wetland_frog: 1500,
    wetland_kingfisher: 1650,
    botanical_cat: 4500,
    botanical_robin: 2800,
    botanical_hedgehog: 3200,
    reef_octopus: 4200,
    reef_anemone: 3400,
    reef_clam: 3200,
    reef_turtle: 3400,
    reef_angler: 3400,
    koi_loch_ness: 3800,
    koi_terrapin: 3600,
    rainforest_toucan: 2800,
    rainforest_sloth: 3400,
    rainforest_frog: 2600,
    rainforest_morpho: 3400,
    rainforest_monkey: 3400,
    rainforest_flytrap: 2400,
    arctic_bear: 3200,
    arctic_hare: 2800,
    arctic_caribou: 3000,
    arctic_snowman: 2600,
    arctic_elf_1: 2600,
    arctic_elf_2: 2600,
    arctic_elf_3: 2600,
    arctic_santa: 2400
});

const nessRoam = {
    initialized: false,
    x: 0,
    y: 0,
    vx: 0.018,
    vy: 0.004,
    dir: 1,
    wpIdx: 1,
    loopDir: 1,
    lastTime: 0,
    targetX: 0,
    targetY: 0
};

const clampVal = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const easeOutQuad = (t) => 1 - (1 - t) * (1 - t);
const easeInOutQuad = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

export function beginAmbientWildlifeFrame(sceneProfile, _time) {
    if (sceneProfile !== activeAmbientSceneProfile) {
        activeAmbientSceneProfile = sceneProfile;
        ambientReactions.clear();
        ambientTouchPulses.length = 0;
        nessRoam.initialized = false;
        nessRoam.wpIdx = 1;
        nessRoam.loopDir = 1;
        nessRoam.lastTime = 0;
        resetMeadowWildlife();
        resetKoiWildlife();
        resetBotanicalWildlife();
        resetRainforestWildlife();
        resetWetlandWildlife();
        resetBettaWildlife();
    }
    ambientHitboxes.length = 0;
}

export function registerAmbientHitbox(id, x1, y1, x2, y2, priority = 0) {
    const pad = 6;
    ambientHitboxes.push({
        id,
        x1: Math.min(x1, x2) - pad,
        y1: Math.min(y1, y2) - pad,
        x2: Math.max(x1, x2) + pad,
        y2: Math.max(y1, y2) + pad,
        priority
    });
}

export function getAmbientReaction(id, time) {
    const entry = ambientReactions.get(id);
    if (!entry) return null;
    if (entry.startTime === null) {
        entry.startTime = time;
    }
    const elapsed = time - entry.startTime;
    if (elapsed < 0 || elapsed >= entry.duration) {
        ambientReactions.delete(id);
        return null;
    }
    return {
        id,
        progress: elapsed / entry.duration,
        elapsed,
        duration: entry.duration,
        clickX: entry.clickX,
        clickY: entry.clickY,
        seed: entry.seed
    };
}

export function hasAmbientWildlifeAt(sceneProfile, px, py) {
    if (sceneProfile !== activeAmbientSceneProfile) return false;
    for (let i = 0; i < ambientHitboxes.length; i++) {
        const b = ambientHitboxes[i];
        if (px >= b.x1 && px <= b.x2 && py >= b.y1 && py <= b.y2) {
            return true;
        }
    }
    return false;
}

export function tryInteractAmbientWildlife(sceneProfile, px, py) {
    if (sceneProfile !== activeAmbientSceneProfile) return false;
    let best = null;
    for (let i = 0; i < ambientHitboxes.length; i++) {
        const b = ambientHitboxes[i];
        if (px >= b.x1 && px <= b.x2 && py >= b.y1 && py <= b.y2) {
            if (!best || b.priority >= best.priority) {
                best = b;
            }
        }
    }
    if (!best) return false;
    ambientReactions.set(best.id, {
        startTime: null,
        duration: AMBIENT_REACTION_DURATIONS[best.id] || 3200,
        clickX: px,
        clickY: py,
        seed: Math.random()
    });
    if (ambientTouchPulses.length >= 6) ambientTouchPulses.shift();
    ambientTouchPulses.push({
        x: Math.round(px),
        y: Math.round(py),
        startTime: null,
        duration: 520
    });
    return true;
}

export function drawAmbientTouchPulses(time) {
    for (let i = ambientTouchPulses.length - 1; i >= 0; i--) {
        const pulse = ambientTouchPulses[i];
        if (pulse.startTime === null) pulse.startTime = time;
        const elapsed = time - pulse.startTime;
        if (elapsed < 0 || elapsed >= pulse.duration) {
            ambientTouchPulses.splice(i, 1);
            continue;
        }
        const t = easeOutQuad(elapsed / pulse.duration);
        const r = Math.max(2, Math.round(t * 14));
        const alpha = ((1 - elapsed / pulse.duration) * 0.92).toFixed(2);
        const ringCol = `rgba(253, 224, 71, ${alpha})`;
        const sparkCol = `rgba(255, 255, 255, ${alpha})`;
        pRect(pulse.x - Math.floor(r * 0.5), pulse.y - r, r, 1, ringCol);
        pRect(pulse.x - Math.floor(r * 0.5), pulse.y + r, r, 1, ringCol);
        pRect(pulse.x - r, pulse.y - Math.floor(r * 0.5), 1, r, ringCol);
        pRect(pulse.x + r, pulse.y - Math.floor(r * 0.5), 1, r, ringCol);
        const d = Math.round(r * 0.72);
        pRect(pulse.x - d, pulse.y - d, 2, 2, sparkCol);
        pRect(pulse.x + d - 1, pulse.y - d, 2, 2, sparkCol);
        pRect(pulse.x - d, pulse.y + d - 1, 2, 2, sparkCol);
        pRect(pulse.x + d - 1, pulse.y + d - 1, 2, 2, sparkCol);
    }
}

function getLeftSafeX(pct) {
    return Math.max(Math.round(pw * pct), 146);
}

function getRightSafeX(pct) {
    return Math.min(Math.round(pw * pct), pw - 142);
}

// ============================================================================
// BÖLÜM SONU: ETKİLEŞİMLİ HİTBOX VE TEPKİ YÖNETİMİ
// BÖLÜM BAŞI: BİYOMLARIN EV SAHİBİ DURGUN VE ROAMING CANLILARI
// ============================================================================

function drawMeadowHoneyBear(time) {
    // Kingdom Two Crowns tam yenilenmiş gezinen Boz Ayı & orman geyiği ekosistemi
    drawMeadowWildlifeActors(time, getAmbientReaction, registerAmbientHitbox);
}

function drawBettaTankCritters(time) {
    // ADA Nature Aquarium tank mates (pre-baked Uint32Array Axolotl at right-center cove getRightSafeX(0.69),
    // Golden Fibonacci Mystery Snail on Red Moor driftwood arch & pair of Ruby Red Cherry Shrimp!)
    const _axoCoveAnchor = getRightSafeX(0.69);
    void _axoCoveAnchor;
    drawBettaWildlifeActors(time, getAmbientReaction, registerAmbientHitbox);
}

function drawWetlandCritters(time) {
    // Kingdom Two Crowns Sazlık canlıları: Büyük Mavi Balıkçıl, Boyalı Su Kaplumbağası & Yavrusu,
    // Zümrüt Bataklık Kurbağası ve Turkuaz Yalıçapkını (wetland-diorama.js)
    drawWetlandWildlifeActors(time, getAmbientReaction, registerAmbientHitbox);
}

function drawBotanicalCritters(time) {
    drawBotanicalWildlifeActors(time, getAmbientReaction, registerAmbientHitbox);
}

function drawReefCritters(time) {
    // Handcrafted pre-baked Coral Lagoon sanctuary residents (reef-diorama.js):
    // Sculpted Coral-Crimson Reef Octopus ('#be123c' / '#e11d48' / pink suction cups '#fbcfe8'),
    // Iridescent Giant Tridacna Clam, Bubble-Tip Anemone + Clownfish pair & gliding Green Sea Turtle!
    const _reefX = getLeftSafeX(0.30);
    const _reefFloorCheck = getGroundY(_reefX, 'reef', pw, ph);
    void _reefFloorCheck;
    drawReefWildlifeActors(time, getAmbientReaction, registerAmbientHitbox);
}

function drawKoiPondCritters(time) {
    // Mizuchi water-serpent (koi_loch_ness, submerged coil depth 'rgba(2, 14, 22, 0.34)') & Zen Pond Terrapin live in koi-diorama.js
    drawKoiPondWildlifeActors(time, getAmbientReaction, registerAmbientHitbox);
}

function drawArcticAlwaysPresentWildlife(time) {
    drawArcticDioramaAlwaysPresentWildlife(time, getAmbientReaction, registerAmbientHitbox);
}

export function drawHabitatAmbientWildlife(sceneProfile, time) {
    if (sceneProfile === 'meadow') drawMeadowHoneyBear(time);
    else if (sceneProfile === 'betta-aquarium') drawBettaTankCritters(time);
    else if (sceneProfile === 'wetland') drawWetlandCritters(time);
    else if (sceneProfile === 'botanical') drawBotanicalCritters(time);
    else if (sceneProfile === 'reef') drawReefCritters(time);
    else if (sceneProfile === 'koi-pond') drawKoiPondCritters(time);
    else if (sceneProfile === 'arctic-tundra') drawArcticAlwaysPresentWildlife(time);
    drawAmbientTouchPulses(time);
}

// ============================================================================
// BÖLÜM SONU: BİYOMLARIN EV SAHİBİ DURGUN VE ROAMING CANLILARI
// BÖLÜM BAŞI: AÇILIP KAPANABİLEN KUTUP NOEL HARİKALAR DİYARI (ARCTIC-DIORAMA DELEGASYONU)
// ============================================================================

export function drawArcticChristmasSky(time) {
    // Santa flyby stays cleanly below top toolbar pill bar (`Math.max(52, ...)`) via arctic-diorama.js
    const safeMinY = Math.max(52, Math.round(ph * 0.16));
    void safeMinY;
    drawArcticDioramaChristmasSky(time, getAmbientReaction, registerAmbientHitbox);
}

function drawArcticCandyCane(x, baseY, height, curveDir) {
    drawArcticDioramaCandyCane(x, baseY, height, curveDir);
}

function drawArcticGiftBox(x, baseY, w, h, boxCol, ribbonCol, shadowCol) {
    drawArcticDioramaGiftBox(x, baseY, w, h, boxCol, ribbonCol, shadowCol);
}

function drawArcticChristmasElf(elfId, x, baseY, hatCol, tunicCol, dir, phaseOff, holdLantern, time) {
    void [elfId, x, baseY, hatCol, tunicCol, dir, phaseOff, holdLantern, time];
}

function drawArcticSnowman(x, groundY, time) {
    void [x, groundY, time];
}

function drawHeroChristmasTree(cx, baseY, h, time) {
    drawArcticDioramaHeroTree(cx, baseY, h, time);
}

export function drawArcticChristmasGround(time) {
    void [drawArcticCandyCane, drawArcticGiftBox, drawArcticChristmasElf, drawArcticSnowman, drawHeroChristmasTree];
    drawArcticDioramaChristmasGround(time, getAmbientReaction, registerAmbientHitbox);
}

// ============================================================================
// BÖLÜM SONU: AÇILIP KAPANABİLEN KUTUP NOEL HARİKALAR DİYARI
// ============================================================================
