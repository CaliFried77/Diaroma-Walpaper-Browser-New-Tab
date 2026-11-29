import { pw, ph, pRect, ctx } from './07-habitat-state.js';
import { isLightMode } from './01-core-ui.js';
import { getGroundY } from './habitat-geometry.js';
import { getArcticLedges } from './arctic-geometry.js';
import { drawPixelSprite } from './pixel-art-engine.js';
import { drawMeadowWildlifeActors, resetMeadowWildlife } from './meadow-diorama.js';
import { drawKoiPondWildlifeActors, resetKoiWildlife } from './koi-diorama.js';
import { drawBotanicalWildlifeActors, resetBotanicalWildlife } from './botanical-diorama.js';
import { resetRainforestWildlife } from './rainforest-diorama.js';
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
    betta_axolotl: 4400,
    betta_snail: 3200,
    wetland_heron: 3200,
    wetland_turtle: 3200,
    botanical_cat: 4500,
    botanical_robin: 2800,
    botanical_hedgehog: 3200,
    reef_octopus: 4200,
    reef_anemone: 3400,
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
    const soilY = (x) => {
        const nx = x / Math.max(1, pw);
        const mound = Math.pow(Math.abs(nx - 0.50) * 1.95, 1.45) * 18;
        return Math.round(ph - 4 - mound - Math.sin(x * 0.04) * 2);
    };

    // 1. Yeniden Konumlandırılmış Pembe Aksolotl (~42x20px): Sağ-orta açık koydaki kum yatağında sola bakar, tıklayınca suda yüzüp döner!
    const homeX = getRightSafeX(0.69);
    const homeY = Math.min(ph - 20, soilY(homeX) - 6);

    // Aksolotl için özel açık renkli yumuşak dere kumu & çakıl yatağı
    pRect(homeX - 18, homeY + 3, 36, 4, isLightMode ? '#cbd5e1' : '#334155');
    pRect(homeX - 15, homeY + 2, 30, 2, isLightMode ? '#e2e8f0' : '#475569');
    pRect(homeX + 13, homeY + 1, 5, 3, isLightMode ? '#94a3b8' : '#1e293b');

    const axoReact = getAmbientReaction('betta_axolotl', time);
    const loopX = (t) => -Math.sin(t * Math.PI) * 58 + Math.sin(t * Math.PI * 2) * 14;
    const loopY = (t) => -Math.sin(t * Math.PI) * 44 - Math.sin(t * Math.PI * 2) * 8;

    let curX = homeX;
    let curY = homeY;
    let facingDir = -1;
    let isSwimming = false;
    let swimKick = 0;

    if (axoReact) {
        const p = axoReact.progress;
        if (p < 0.12) {
            curY = Math.round(homeY - easeOutQuad(p / 0.12) * 4);
            isSwimming = true;
            for (let b = 0; b < 4; b++) {
                pRect(homeX - 10 + b * 5, Math.round(homeY - 12 - b * 4 - (p / 0.12) * 10), 2, 2, 'rgba(224, 242, 254, 0.78)');
            }
        } else if (p < 0.84) {
            const u = (p - 0.12) / 0.72;
            const ox = loopX(u);
            const oy = loopY(u);
            const prevU = Math.max(0, u - 0.02);
            const dxVel = ox - loopX(prevU);
            curX = clampVal(Math.round(homeX + ox), 146, pw - 142);
            curY = clampVal(Math.round(homeY + oy), 34, homeY + 2);
            facingDir = Math.abs(dxVel) > 0.15 ? (dxVel >= 0 ? 1 : -1) : -1;
            isSwimming = true;
            swimKick = Math.round(Math.sin(u * Math.PI * 14) * 2.4);
            for (let b = 0; b < 4; b++) {
                const trailU = Math.max(0, u - b * 0.035);
                const bx = clampVal(Math.round(homeX + loopX(trailU) - facingDir * 12), 142, pw - 138);
                const by = clampVal(Math.round(homeY + loopY(trailU) - b * 3 - 4), 28, ph - 12);
                pRect(bx, by, b % 2 === 0 ? 2 : 1, 2, 'rgba(224, 242, 254, 0.65)');
            }
        } else {
            const landT = (p - 0.84) / 0.16;
            curY = Math.round(homeY - (1 - easeOutQuad(landT)) * 2);
            facingDir = -1;
        }
    }

    const phase = (time % 16000) / 16000;
    const breath = isSwimming ? Math.round(Math.sin(time * 0.014) * 0.8) : (Math.sin(time * 0.0022) > 0.3 ? -1 : 0);
    const yawnWindow = !isSwimming && phase > 0.56 && phase < 0.66;

    if (!isSwimming) {
        pRect(curX - 18, curY + 2, 36, 3, 'rgba(2, 8, 16, 0.36)');
    }

    const axoPal = {
        o: '#4c0519',
        f: 'rgba(249, 168, 212, 0.62)',
        1: '#db2777',
        2: '#f472b6',
        3: '#f9a8d4',
        4: '#fdf2f8',
        g: '#e11d48',
        r: '#be185d',
        e: '#090d16',
        p: '#ffffff',
        k: '#090d16',
    };
    drawPixelSprite(ctx, pRect, SPRITE_AXOLOTL, isSwimming ? 'swim' : 'idle', curX, curY + 2 + breath, {
        palette: axoPal,
        flipX: facingDir < 0,
        rimColor: isLightMode ? null : '#67e8f9',
        rimSide: 'top',
        cacheKey: `axo|${isLightMode ? 'd' : 'n'}`,
    });

    if (yawnWindow) {
        for (let b = 0; b < 3; b++) {
            const bprog = ((phase - 0.56) / 0.10 + b * 0.28) % 1;
            const bx = facingDir >= 0 ? curX + 12 + b : curX - 13 - b;
            pRect(bx, Math.round(curY - 8 - bprog * 14), 2, 2, 'rgba(224, 242, 254, 0.72)');
        }
    }

    registerAmbientHitbox('betta_axolotl', curX - 24, curY - 15, curX + 24, curY + 10, 3);

    // 2. Fibonacci Altın Elma Salyangozu (SPRITE_SNAIL — kütük kemeri üzerine tam oturur, tıklayınca kabuğuna çekilir!)
    const maxTrunkX = Math.min(190, Math.floor(pw * 0.46));
    const snX = Math.min(Math.round(maxTrunkX * 0.57), Math.round(pw * 0.17));
    const tArch = snX / Math.max(1, maxTrunkX);
    const snY = Math.round(ph - 18 - Math.sin(tArch * Math.PI * 0.88) * 54 + Math.cos(tArch * 4) * 3) + 1;

    const snailReact = getAmbientReaction('betta_snail', time);
    let snailTucked = false;
    let shellRock = 0;
    if (snailReact) {
        const sp = snailReact.progress;
        shellRock = sp < 0.22 ? Math.round(Math.sin(sp * Math.PI * 10) * 1.4) : 0;
        if (sp >= 0.08 && sp < 0.68) {
            snailTucked = true;
        }
        if (sp < 0.28) {
            pRect(snX + 8, Math.round(snY - 14 - sp * 45), 2, 2, 'rgba(224, 242, 254, 0.75)');
            pRect(snX + 5, Math.round(snY - 17 - sp * 35), 1, 1, 'rgba(224, 242, 254, 0.65)');
        }
    }

    pRect(snX - 10, snY - 1, 20, 2, 'rgba(2, 8, 16, 0.38)');
    drawPixelSprite(ctx, pRect, SPRITE_SNAIL, snailTucked ? 'tucked' : 'glide', snX + shellRock, snY + 3, {
        palette: {
            o: '#271105', 0: '#78350f', 1: '#b45309', 2: '#d97706', 3: '#f59e0b', 4: '#fde047',
            w: '#ffffff', f: '#fef3c7', e: '#fcd34d', p: '#090d16',
        },
        rimColor: isLightMode ? null : '#5eead4',
        rimSide: 'top',
        cacheKey: `snail|${isLightMode ? 'd' : 'n'}`,
    });

    registerAmbientHitbox('betta_snail', snX - 15, snY - 21, snX + 16, snY + 5, 2);
}

function drawWetlandCritters(time) {
    // 1. Sazlığın Asil Ev Sahibi: Mavi Balıkçıl (SPRITE_HERON, tıklayınca kanat açıp ürkek sıçrar!)
    const hx = getLeftSafeX(0.30);
    const groundHeronY = ph - 14;
    const react = getAmbientReaction('wetland_heron', time);

    let lift = 0;
    let wingOpen = false;
    let isSquawking = false;
    if (react) {
        const p = react.progress;
        lift = Math.round(Math.sin(p * Math.PI) * 11);
        wingOpen = p >= 0.05 && p < 0.88;
        isSquawking = p >= 0.06 && p < 0.44;
    }

    const hy = groundHeronY - lift;
    const phase = (time % 17000) / 17000;
    const blink = !wingOpen && (time % 5100) > 4920;

    pRect(hx - 7, groundHeronY + 2, 15, 2, 'rgba(2, 12, 18, 0.35)');
    if (react && react.progress < 0.65) {
        pRect(hx - 10, groundHeronY, 22, 1, 'rgba(224, 242, 254, 0.72)');
        pRect(hx - 6, groundHeronY - 3, 2, 2, '#e0f2fe');
        pRect(hx + 7, groundHeronY - 4, 2, 2, '#bae6fd');
    }
    if (!wingOpen) {
        pRect(hx - 5, groundHeronY + 1, 12, 1, 'rgba(186, 230, 253, 0.38)');
    }
    if (!wingOpen && phase >= 0.76 && phase < 0.84) {
        const sp = Math.round(((phase - 0.76) / 0.08) * 9);
        pRect(hx + 16 - sp, groundHeronY, sp * 2, 1, 'rgba(224, 242, 254, 0.65)');
    }

    drawPixelSprite(ctx, pRect, SPRITE_HERON, wingOpen ? 'wings' : 'idle', hx + 2, hy + (wingOpen ? 8 : 8), {
        palette: {
            o: '#090d1c', 0: '#162033', 1: '#263954', 2: '#3f5a7a', 3: '#6888ab', 4: '#a3c1de',
            w: '#f8fafc', s: '#cbd5e1', e: blink ? '#cbd5e1' : '#facc15', p: blink ? '#cbd5e1' : '#090d1c',
            k: '#090d1c', Y: '#f59e0b', f: '#334155',
        },
        rimColor: isLightMode ? null : '#5eead4',
        rimSide: 1,
        cacheKey: `heron|${isLightMode ? 'd' : 'n'}|${blink ? 1 : 0}`,
    });
    if (isSquawking) {
        pRect(hx + 18, hy - 35, 2, 1, '#ffffff');
        pRect(hx + 20, hy - 33, 3, 1, '#fef08a');
    }

    registerAmbientHitbox('wetland_heron', hx - 14, hy - 44, hx + 22, groundHeronY + 5, 3);

    // 2. Su Kaplumbağası (SPRITE_TERRAPIN — tıklayınca kabuğa gizlenip su dalgalandırır)
    const snagX = Math.round(pw * 0.66);
    const snagBankY = getGroundY(snagX + 8, 'wetland', pw, ph) + 1;
    const tuX = snagX - 3;
    const tuY = snagBankY - 8;
    const tReact = getAmbientReaction('wetland_turtle', time);
    const hideFully = tReact ? tReact.progress < 0.72 : false;
    const rockTu = tReact && tReact.progress < 0.25 ? Math.round(Math.sin(tReact.progress * Math.PI * 12)) : 0;
    const blinkTu = (time % 4600) > 4420;

    pRect(tuX - 8, tuY - 1, 17, 3, isLightMode ? '#50383c' : '#1d2036');
    if (tReact && tReact.progress < 0.45) {
        pRect(tuX - 13, tuY + 2, 26, 1, 'rgba(186, 230, 253, 0.55)');
    }
    drawPixelSprite(ctx, pRect, SPRITE_TERRAPIN, hideFully ? 'swim' : 'idle', tuX + rockTu, tuY + 1, {
        palette: {
            o: '#081721', 0: '#0f333b', 1: '#18594b', 2: '#338f56', 3: '#7ac958', 4: '#d4f274',
            a: '#d97706', y: '#f59e0b', r: '#ef4444', f: '#365314',
            e: blinkTu ? '#338f56' : '#fef08a', p: blinkTu ? '#338f56' : '#090d16',
        },
        cacheKey: `wturtle|${isLightMode ? 'd' : 'n'}|${blinkTu ? 1 : 0}`,
    });

    registerAmbientHitbox('wetland_turtle', tuX - 17, tuY - 13, tuX + 14, tuY + 6, 2);
}

function drawBotanicalCritters(time) {
    drawBotanicalWildlifeActors(time, getAmbientReaction, registerAmbientHitbox);
}

function drawReefCritters(time) {
    const reefFloorY = (x) => {
        const nx = x / Math.max(1, pw);
        const sideMound = nx < 0.26 ? Math.pow((0.26 - nx) / 0.26, 1.5) * 34
                        : (nx > 0.74 ? Math.pow((nx - 0.74) / 0.26, 1.5) * 34 : 0);
        return Math.round(getGroundY(x, 'reef', pw, ph) - sideMound);
    };

    // 1. TAMAMEN YENİDEN TASARLANAN MERCAN-KIZIL BİYOLÜMİNESAN AHTAPOT (~52x38px, tıklayınca mürekkep bulutuyla yukarı fırlar!)
    const octX = getLeftSafeX(0.30);
    const floorY = reefFloorY(octX) - 2;
    const octReact = getAmbientReaction('reef_octopus', time);

    let crouch = 0;
    let jetY = 0;
    let isJetting = false;
    let flashBoost = false;

    if (octReact) {
        const p = octReact.progress;
        flashBoost = p < 0.22;
        if (p < 0.12) {
            crouch = Math.round(easeOutQuad(p / 0.12) * 3);
        } else if (p < 0.44) {
            isJetting = true;
            jetY = -Math.round(easeOutQuad((p - 0.12) / 0.32) * 28);
        } else if (p < 0.90) {
            isJetting = true;
            jetY = -Math.round((1 - easeInOutQuad((p - 0.44) / 0.46)) * 28);
        }
        // Zemin noktasında dağılan koyu lacivert mürekkep bulutu
        if (p >= 0.12 && p < 0.78) {
            const inkT = (p - 0.12) / 0.66;
            const alpha = ((1 - inkT) * 0.76).toFixed(2);
            const colInkA = `rgba(15, 23, 42, ${alpha})`;
            const colInkB = `rgba(30, 27, 75, ${(Number(alpha) * 0.85).toFixed(2)})`;
            const spread = Math.round(inkT * 22);
            pRect(octX - 11 - spread, floorY - 12 - Math.round(inkT * 10), 14, 9, colInkA);
            pRect(octX - 3 + Math.round(spread * 0.4), floorY - 16 - Math.round(inkT * 14), 16, 11, colInkB);
            pRect(octX - 16 - Math.round(spread * 0.6), floorY - 6, 11, 7, colInkB);
            pRect(octX + 6 + spread, floorY - 8, 10, 6, colInkA);
        }
    }

    const baseY = floorY + crouch + jetY;
    const phase = (time % 16000) / 16000;
    const mantlePulse = isJetting ? 0 : (Math.sin(time * 0.0020) > 0.35 ? -1 : 0);
    const blink = !isJetting && (time % 5200) > 5010;
    const biolumi = flashBoost || (phase > 0.46 && phase < 0.70);
    const wave = Math.sin(time * 0.0026);

    const ocOutline = '#4c0519';
    const ocDeep = '#881337';
    const ocMid = '#be123c';
    const ocBright = '#e11d48';
    const ocHi = '#fb7185';
    const ocCup = '#fbcfe8';
    const ocellusCore = flashBoost ? '#a5f3fc' : (biolumi ? '#67e8f9' : '#22d3ee');

    if (!isJetting) {
        pRect(octX - 24, floorY + 1, 48, 3, 'rgba(5, 4, 23, 0.46)');
    }

    // Organik 5 kıvrımlı dokunaç & pembe vantuz dizileri
    const drawTentacleArc = (points, isBack) => {
        for (let i = 0; i < points.length; i++) {
            const pt = points[i];
            const rx = octX + pt[0];
            const ry = baseY + pt[1];
            const r = pt[2];
            pRect(rx - r, ry - 1, r * 2, r + 1, isBack ? ocOutline : ocDeep);
            pRect(rx - Math.max(1, r - 1), ry - 1, Math.max(1, r * 2 - 2), r, isBack ? ocDeep : ocMid);
            if (!isBack && r >= 3) pRect(rx - r + 1, ry - 1, r, 1, ocBright);
            if (i % 2 === 1 && r >= 2) pRect(rx, ry + r - 1, 2, 1, ocCup);
        }
    };

    if (isJetting && octReact && octReact.progress < 0.44) {
        // Roket gibi yükselirken alta doğru uzanan ince dokunaçlar
        const trail = Math.round(Math.sin(time * 0.025) * 2);
        [-10, -5, 0, 5, 10].forEach((tx, idx) => {
            for (let s = 0; s < 5; s++) {
                const wx = octX + tx + (s >= 3 ? trail * (idx % 2 === 0 ? 1 : -1) : 0);
                const wy = baseY - 2 + s * 4;
                const w = Math.max(1, 3 - Math.floor(s * 0.45));
                pRect(wx - 1, wy, w + 1, 4, s > 2 ? ocDeep : ocMid);
                if (s % 2 === 1) pRect(wx, wy + 2, 1, 1, ocCup);
            }
        });
    } else {
        const lift = Math.round(wave * 2) + (isJetting ? -2 : 0);
        // Arka sol & arka sağ kıvrık dokunaçlar
        drawTentacleArc([[-9, -4, 4], [-14, -2, 3], [-19, -3, 3], [-23, -6, 2], [-25, -9, 1]], true);
        drawTentacleArc([[8, -5, 4], [13, -6 + lift, 3], [17, -10 + lift, 3], [19, -15 + lift, 2], [17, -19 + lift, 1]], true);
        // Ön sol kayaya sarılan, orta yayılan ve ön sağ meraktan sallanan dokunaçlar
        drawTentacleArc([[-7, -3, 4], [-12, 0, 4], [-18, 0, 3], [-23, -2, 2], [-26, -5, 2]], false);
        drawTentacleArc([[-3, -2, 4], [-5, 1, 3], [-1, 2, 3], [4, 1, 2], [8, 0, 2]], false);
        drawTentacleArc([[5, -3, 4], [11, 0, 4], [17, 1, 3], [22, -2, 2], [25, -6, 2]], false);
    }

    // Doğal eğimli armut biçimli manto kubbesi (satır satır organik çizim)
    const domeCenterX = octX - 2;
    const domeTop = baseY - 33 + mantlePulse;
    const domeHeight = 19;
    for (let dy = 0; dy < domeHeight; dy++) {
        const t = dy / (domeHeight - 1);
        const bulge = Math.sin(Math.pow(t, 0.72) * Math.PI);
        const halfW = Math.max(2, Math.round(3 + bulge * 8.5));
        const lean = Math.round((1 - t) * -3);
        const rowX = domeCenterX + lean;
        const rowY = domeTop + dy;
        pRect(rowX - halfW - 1, rowY, halfW * 2 + 2, 1, ocOutline);
        pRect(rowX - halfW, rowY, halfW * 2, 1, t > 0.72 ? ocDeep : ocMid);
        pRect(rowX - halfW + 1, rowY, Math.max(2, Math.round(halfW * 1.3)), 1, ocBright);
        if (t < 0.45 && halfW >= 5) {
            pRect(rowX - Math.floor(halfW * 0.5), rowY, Math.max(2, Math.floor(halfW * 0.7)), 1, t < 0.2 ? '#fda4af' : ocHi);
        }
    }

    // Yan sifon hunisi & biyolüminesan camgöbeği göz-benek (ocelli) halkaları
    pRect(octX + 8, baseY - 19 + mantlePulse, 5, 3, ocDeep);
    pRect(octX + 12, baseY - 18 + mantlePulse, 2, 2, ocBright);
    pRect(octX - 8, baseY - 26 + mantlePulse, 4, 3, ocOutline);
    pRect(octX - 7, baseY - 25 + mantlePulse, 2, 2, ocellusCore);
    pRect(octX - 3, baseY - 21 + mantlePulse, 4, 3, ocOutline);
    pRect(octX - 2, baseY - 20 + mantlePulse, 2, 2, ocellusCore);
    pRect(octX + 3, baseY - 25 + mantlePulse, 3, 2, ocOutline);
    pRect(octX + 4, baseY - 25 + mantlePulse, 1, 1, ocellusCore);

    // İfade dolu ahtapot başı, çıkıntılı kaşlar ve yatay dikdörtgen gözbebekleri
    pRect(octX - 10, baseY - 16, 20, 12, ocMid);
    pRect(octX - 8, baseY - 15, 16, 9, ocBright);
    pRect(octX - 9, baseY - 17, 7, 3, ocHi);
    pRect(octX + 2, baseY - 17, 7, 3, ocHi);
    pRect(octX - 8, baseY - 14, 5, 5, blink ? ocDeep : '#fbbf24');
    pRect(octX + 3, baseY - 14, 5, 5, blink ? ocDeep : '#fbbf24');
    if (!blink) {
        pRect(octX - 7, baseY - 13, 3, 2, '#fef08a');
        pRect(octX + 4, baseY - 13, 3, 2, '#fef08a');
        pRect(octX - 7, baseY - 12, 4, 2, '#090d16');
        pRect(octX + 4, baseY - 12, 4, 2, '#090d16');
        pRect(octX - 8, baseY - 14, 1, 1, '#ffffff');
        pRect(octX + 3, baseY - 14, 1, 1, '#ffffff');
    }

    registerAmbientHitbox('reef_octopus', octX - 28, baseY - 35, octX + 28, baseY + 6, 3);

    // 2. Mercanda Şakayık ve Palyaço Balığı (~26x18px — tıklayınca balığı içeri saklanıp neşeli tur atar!)
    const anemX = Math.min(Math.round(pw * 0.62), getRightSafeX(0.66));
    const anemY = reefFloorY(anemX) - 2;
    const anemReact = getAmbientReaction('reef_anemone', time);
    const sw = Math.sin(time * 0.0022);
    const hideCurl = anemReact && anemReact.progress < 0.25 ? 1 : 0;

    pRect(anemX - 10, anemY - 3, 20, 4, '#831843');
    for (let t = -8; t <= 8; t += 4) {
        const th = (hideCurl ? 5 : 8) + ((Math.abs(t) + 1) % 3) * 2;
        const ts = hideCurl ? -Math.sign(t) : Math.round(sw * (t >= 0 ? 1.3 : 0.8));
        pRect(anemX + t, anemY - th, 3, th, '#db2777');
        pRect(anemX + t + ts, anemY - th - 2, 3, 2, '#f472b6');
        pRect(anemX + t + ts, anemY - th - 3, 2, 1, '#fbcfe8');
    }

    let cfX = anemX + 2;
    let cfY = anemY - 9;
    let cfDir = 1;
    let cfHide = false;
    if (anemReact) {
        const ap = anemReact.progress;
        if (ap < 0.22) {
            cfHide = true;
        } else if (ap < 0.86) {
            const loopU = (ap - 0.22) / 0.64;
            cfX = anemX + Math.round(Math.sin(loopU * Math.PI * 2) * 14);
            cfY = anemY - 12 - Math.round(Math.sin(loopU * Math.PI) * 11);
            cfDir = Math.cos(loopU * Math.PI * 2) >= 0 ? 1 : -1;
            pRect(cfX - cfDir * 7, cfY + 1, 2, 2, 'rgba(224, 242, 254, 0.72)');
        }
    } else if (phase > 0.45 && phase < 0.78) {
        cfX += Math.round(Math.sin(((phase - 0.45) / 0.33) * Math.PI) * 5);
    }

    if (!cfHide) {
        const cfRect = (ox, oy, w, h, col) => pRect(cfDir >= 0 ? cfX + ox : cfX - ox - w, cfY + oy, w, h, col);
        cfRect(-6, -3, 12, 6, '#f97316');
        cfRect(-9, -2, 3, 4, '#ea580c');
        cfRect(-2, -3, 2, 6, '#ffffff');
        cfRect(2, -3, 2, 6, '#ffffff');
        cfRect(4, -2, 1, 2, '#0f172a');
    }

    registerAmbientHitbox('reef_anemone', anemX - 16, anemY - 21, anemX + 19, anemY + 4, 2);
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
