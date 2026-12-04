import { currentHabitatIdx, HABITATS, ambientParticles, shootingStars, pw, ph, lerpHex, ctx, pRect, setSceneFill, resetFillStyleCache, frameChance, frameScale } from './07-habitat-state.js';
import { drawHabitatStimuli } from './habitat-interactions.js';
import { getGroundY } from './habitat-geometry.js';
import { buildStaticEnvironmentLayer } from './habitat-backgrounds.js';
import {
    drawMeadowCloudscape,
    drawMeadowDynamicAtmosphere,
    getMeadowWaterlineY,
    getMeadowWeatherMode,
    getMeadowSkyStops,
} from './meadow-diorama.js';
import {
<<<<<<< HEAD
    drawKoiPondDynamicAtmosphere,
=======
    drawKoiCloudscape,
    drawKoiWaterReflectionPass,
    drawKoiPondDynamicAtmosphere,
    getKoiWaterlineY,
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
    getKoiWeatherMode,
    getKoiSkyStops,
} from './koi-diorama.js';
import {
    drawBotanicalCloudscape,
    drawBotanicalDynamicAtmosphere,
    getBotanicalWeatherMode,
    getBotanicalSkyStops,
} from './botanical-diorama.js';
import {
    drawRainforestCloudscape,
    drawRainforestDynamicAtmosphere,
    drawRainforestForegroundRaysAndFireflies,
    drawRainforestWildlifeActors,
    getRainforestWeatherMode,
    getRainforestSkyStops,
} from './rainforest-diorama.js';
import {
    getArcticWeatherMode,
    getArcticSkyStops,
    drawArcticSkyAurora,
    drawArcticDynamicAtmosphere,
} from './arctic-diorama.js';
<<<<<<< HEAD
=======
import {
    getWetlandWeatherMode,
    getWetlandSkyStops,
    getWetlandWaterlineY,
    drawWetlandCloudscape,
    drawWetlandFarAtmosphere,
    drawWetlandWaterReflectionPass,
    drawWetlandForegroundStage,
} from './wetland-diorama.js';
import {
    getBettaSkyStops,
    drawBettaDynamicAtmosphere,
} from './betta-diorama.js';
import {
    getReefSkyStops,
    drawReefDynamicAtmosphere,
} from './reef-diorama.js';
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
import { drawHabitatFlora } from './habitat-flora-renderer.js';
import { beginAmbientWildlifeFrame, drawHabitatAmbientWildlife, drawArcticChristmasSky, drawArcticChristmasGround, registerAmbientHitbox, getAmbientReaction, drawAmbientTouchPulses } from './habitat-ambient-wildlife.js';
import { isLightMode } from './01-core-ui.js';
import { wxFxOn, drawWxSky } from './03-weather.js';
import { sceneCache } from './scene-state.js';
import { getBiomeRamp } from './pixel-palettes.js';
import { paintDitheredGradient, paintPixelLightShafts, paintVolumetricCloud, renderWaterReflection, bayer4 } from './pixel-shaders.js';
import { drawPixelSprite } from './pixel-art-engine.js';
import { SPRITE_TOUCAN, SPRITE_SLOTH, SPRITE_TREE_FROG } from './pixel-sprites.js';

const isArcticChristmasEnabled = () => (typeof window === 'undefined' ? false : window.__weArcticChristmas !== false);

// BÖLÜM BAŞI: ANİMASYONLU SAHNE VE HABİTAT EFEKTLERİ
// ============================================================================

let fallbackSunSprite = null;
let fallbackMoonSprite = null;

function getFallbackSunSprite() {
    if (fallbackSunSprite) return fallbackSunSprite;
    try {
        const off = document.createElement('canvas');
        off.width = 21;
        off.height = 21;
        const sctx = off.getContext('2d');
        if (!sctx) return null;
        for (let dy = -10; dy <= 10; dy++) {
            for (let dx = -10; dx <= 10; dx++) {
                const d2 = dx * dx + dy * dy;
                if (d2 <= 49) {
                    sctx.fillStyle = '#fef08a';
                    sctx.fillRect(10 + dx, 10 + dy, 1, 1);
                } else if (d2 <= 95) {
                    sctx.fillStyle = 'rgba(253, 224, 71, 0.45)';
                    sctx.fillRect(10 + dx, 10 + dy, 1, 1);
                }
            }
        }
        fallbackSunSprite = off;
    } catch {
        fallbackSunSprite = null;
    }
    return fallbackSunSprite;
}

function getFallbackMoonSprite() {
    if (fallbackMoonSprite) return fallbackMoonSprite;
    try {
        const off = document.createElement('canvas');
        off.width = 33;
        off.height = 33;
        const mctx = off.getContext('2d');
        if (!mctx) return null;
        for (let dy = -16; dy <= 16; dy++) {
            for (let dx = -16; dx <= 16; dx++) {
                const d2 = dx * dx + dy * dy;
                if (d2 > 100 && d2 <= 240) {
                    mctx.fillStyle = 'rgba(224, 242, 254, 0.08)';
                    mctx.fillRect(16 + dx, 16 + dy, 1, 1);
                } else if (d2 <= 100) {
                    const crescentLit = (dx - 3.5) * (dx - 3.5) + (dy - 2) * (dy - 2) > 64;
                    if (crescentLit) {
                        const mare = (dx + 4) * (dx + 4) + (dy + 1) * (dy + 1) <= 6;
                        mctx.fillStyle = mare ? '#cbd5e1' : '#fefce8';
                    } else {
                        mctx.fillStyle = 'rgba(21, 32, 56, 0.72)';
                    }
                    mctx.fillRect(16 + dx, 16 + dy, 1, 1);
                }
            }
        }
        fallbackMoonSprite = off;
    } catch {
        fallbackMoonSprite = null;
    }
    return fallbackMoonSprite;
}

export function drawHabitatEnvironment(time) {
    resetFillStyleCache();
    const hab = HABITATS[currentHabitatIdx];
    beginAmbientWildlifeFrame(hab.sceneProfile, time);
    const topCol = isLightMode ? hab.lightTop : hab.skyTop;
    const midCol = isLightMode ? hab.lightMid : hab.skyMid;
    const botCol = isLightMode ? hab.lightBot : hab.skyBot;
    const sceneWxMode = hab.sceneProfile === 'meadow'
        ? getMeadowWeatherMode()
        : (hab.sceneProfile === 'koi-pond'
            ? getKoiWeatherMode()
            : (hab.sceneProfile === 'botanical'
                ? getBotanicalWeatherMode()
                : (hab.sceneProfile === 'rainforest'
                    ? getRainforestWeatherMode()
<<<<<<< HEAD
                    : (hab.sceneProfile === 'arctic-tundra' ? getArcticWeatherMode() : ''))));
=======
                    : (hab.sceneProfile === 'arctic-tundra'
                        ? getArcticWeatherMode()
                        : (hab.sceneProfile === 'wetland' ? getWetlandWeatherMode() : '')))));
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
    const arcticXmasKey = hab.sceneProfile === 'arctic-tundra' ? (isArcticChristmasEnabled() ? 1 : 0) : 0;

    if (!sceneCache.bgCache || sceneCache.bgCache.hab !== hab.id || sceneCache.bgCache.light !== isLightMode || sceneCache.bgCache.wx !== sceneWxMode || sceneCache.bgCache.w !== pw || sceneCache.bgCache.h !== ph) {
        const off = document.createElement('canvas');
        off.width = pw; off.height = ph;
        const o = off.getContext('2d');
        const profileKeyMap = {
            meadow: 'meadow',
            'betta-aquarium': 'betta',
            wetland: 'wetland',
            botanical: 'botanical',
            reef: 'reef',
            'koi-pond': 'koi',
            rainforest: 'rainforest',
            'arctic-tundra': 'arctic',
        };
        const biomeSky = getBiomeRamp(profileKeyMap[hab.sceneProfile] || 'meadow', isLightMode).sky;
        const skyStops = hab.sceneProfile === 'meadow'
            ? getMeadowSkyStops(isLightMode, sceneWxMode)
            : (hab.sceneProfile === 'koi-pond'
                ? getKoiSkyStops(isLightMode, sceneWxMode)
                : (hab.sceneProfile === 'botanical'
                    ? getBotanicalSkyStops(isLightMode, sceneWxMode)
                    : (hab.sceneProfile === 'rainforest'
                        ? getRainforestSkyStops(isLightMode, sceneWxMode)
                        : (hab.sceneProfile === 'arctic-tundra'
                            ? getArcticSkyStops(isLightMode, sceneWxMode)
<<<<<<< HEAD
                            : [
                                topCol,
                                lerpHex(topCol, biomeSky[1] || midCol, 0.55),
                                midCol,
                                lerpHex(midCol, biomeSky[biomeSky.length - 1] || botCol, 0.55),
                                botCol,
                            ]))));
=======
                            : (hab.sceneProfile === 'wetland'
                                ? getWetlandSkyStops(isLightMode, sceneWxMode)
                                : (hab.sceneProfile === 'betta-aquarium'
                                    ? getBettaSkyStops(isLightMode)
                                    : (hab.sceneProfile === 'reef'
                                        ? getReefSkyStops(isLightMode)
                                        : [
                                            topCol,
                                            lerpHex(topCol, biomeSky[1] || midCol, 0.55),
                                            midCol,
                                            lerpHex(midCol, biomeSky[biomeSky.length - 1] || botCol, 0.55),
                                            botCol,
                                        ])))))));
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
        paintDitheredGradient(o, 0, 0, pw, ph, skyStops, 0.90);
        sceneCache.bgCache = { img: off, hab: hab.id, light: isLightMode, wx: sceneWxMode, w: pw, h: ph };
        sceneCache.staticEnvCache = null;
    }
    ctx.drawImage(sceneCache.bgCache.img, 0, 0);

    if (hab.sceneProfile === 'meadow') {
        drawMeadowCloudscape(time);
    } else if (hab.sceneProfile === 'botanical') {
        drawBotanicalCloudscape(time);
    } else if (hab.sceneProfile === 'rainforest') {
        drawRainforestCloudscape(time);
    } else if (hab.sceneProfile === 'arctic-tundra') {
        // Monumental 3-ribbon Aurora Borealis curtains, polar stars & moon/sun behind the alpine fjord peaks!
        drawArcticSkyAurora(time);
<<<<<<< HEAD
    }

    if (!wxFxOn() && (hab.sceneProfile === 'botanical' || hab.sceneProfile === 'meadow' || hab.sceneProfile === 'wetland' || hab.sceneProfile === 'arctic-tundra')) {
=======
    } else if (hab.sceneProfile === 'wetland') {
        drawWetlandCloudscape(time);
    } else if (hab.sceneProfile === 'koi-pond') {
        drawKoiCloudscape(time);
    }

    if (!wxFxOn() && (hab.sceneProfile === 'botanical' || hab.sceneProfile === 'meadow' || hab.sceneProfile === 'wetland' || hab.sceneProfile === 'arctic-tundra' || hab.sceneProfile === 'koi-pond')) {
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
        const mx = Math.round(pw * 0.80);
        const my = 32;
        if (isLightMode) {
            const sunSp = getFallbackSunSprite();
            if (sunSp) {
                ctx.drawImage(sunSp, mx - 10, my - 10);
            } else {
                for (let dy = -10; dy <= 10; dy++) {
                    for (let dx = -10; dx <= 10; dx++) {
                        const d2 = dx * dx + dy * dy;
                        if (d2 <= 49) pRect(mx + dx, my + dy, 1, 1, '#fef08a');
                        else if (d2 <= 95) pRect(mx + dx, my + dy, 1, 1, 'rgba(253, 224, 71, 0.45)');
                    }
                }
            }
<<<<<<< HEAD
            if (hab.sceneProfile !== 'meadow' && hab.sceneProfile !== 'botanical' && hab.sceneProfile !== 'arctic-tundra') {
=======
            if (hab.sceneProfile !== 'meadow' && hab.sceneProfile !== 'botanical' && hab.sceneProfile !== 'arctic-tundra' && hab.sceneProfile !== 'wetland' && hab.sceneProfile !== 'koi-pond') {
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
                for (let c = 0; c < 4; c++) {
                    const cx = Math.round(((c * 115 + time * 0.004 * (c + 1)) % (pw + 50)) - 25);
                    const cy = 22 + (c % 2) * 14;
                    paintVolumetricCloud(pRect, cx, cy, 0.88 + (c % 2) * 0.18, true, c * 11);
                }
            }
        } else {
            const moonSp = getFallbackMoonSprite();
            if (moonSp) {
                ctx.drawImage(moonSp, mx - 16, my - 16);
            } else {
                for (let dy = -9; dy <= 9; dy++) {
                    for (let dx = -9; dx <= 9; dx++) {
                        if (dx * dx + dy * dy <= 81 && (dx - 3) * (dx - 3) + (dy - 2) * (dy - 2) > 58) {
                            pRect(mx + dx, my + dy, 1, 1, 'rgba(254, 249, 195, 0.78)');
                        }
                    }
                }
            }
            if (frameChance(0.002) && shootingStars.length === 0) {
                shootingStars.push({ x: Math.random() * pw * 0.65, y: 12 + Math.random() * 40, vx: 2.6, vy: 0.9, life: 28 });
            }
            for (let i = shootingStars.length - 1; i >= 0; i--) {
                const st = shootingStars[i];
                st.x += st.vx * frameScale; st.y += st.vy * frameScale; st.life -= frameScale;
                for (let t = 0; t < 5; t++) {
                    pRect(st.x - st.vx * t * 0.6, st.y - st.vy * t * 0.6, 1, 1, `rgba(255,255,255,${(1 - t / 5) * 0.7})`);
                }
                if (st.life <= 0) shootingStars.splice(i, 1);
            }
        }
    }

    drawWxSky(time, hab.weatherSky === true, hab.sceneProfile === 'rainforest');

    if (!sceneCache.staticEnvCache || sceneCache.staticEnvCache.hab !== hab.id || sceneCache.staticEnvCache.light !== isLightMode || sceneCache.staticEnvCache.wx !== sceneWxMode || sceneCache.staticEnvCache.xmas !== arcticXmasKey || sceneCache.staticEnvCache.w !== pw || sceneCache.staticEnvCache.h !== ph) {
        sceneCache.staticEnvCache = {
            img: buildStaticEnvironmentLayer(hab),
            hab: hab.id,
            light: isLightMode,
            wx: sceneWxMode,
            xmas: arcticXmasKey,
            w: pw,
            h: ph
        };
    }
    ctx.drawImage(sceneCache.staticEnvCache.img, 0, 0);

<<<<<<< HEAD
    if (hab.sceneProfile !== 'meadow' && hab.sceneProfile !== 'koi-pond' && hab.sceneProfile !== 'botanical' && hab.sceneProfile !== 'rainforest' && hab.sceneProfile !== 'arctic-tundra' && (hab.sceneProfile === 'betta-aquarium' || hab.sceneProfile === 'reef' || isLightMode)) {
=======
    if (hab.sceneProfile !== 'meadow' && hab.sceneProfile !== 'koi-pond' && hab.sceneProfile !== 'botanical' && hab.sceneProfile !== 'rainforest' && hab.sceneProfile !== 'arctic-tundra' && hab.sceneProfile !== 'wetland' && hab.sceneProfile !== 'betta-aquarium' && hab.sceneProfile !== 'reef' && isLightMode) {
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
        paintPixelLightShafts(pRect, time, pw, ph, {
            count: 5,
            maxYRatio: 0.76,
            slope: 0.22,
            width: 11,
            color: isLightMode ? 'rgba(255, 255, 245, 0.042)' : 'rgba(125, 211, 252, 0.024)',
        });
    }

    if (hab.sceneProfile === 'meadow') {
        drawMeadowDynamicAtmosphere(time);

        // Delicate drifting dandelion seeds floating gently across the woodland clearing (above the bank!)
        const bankCeiling = getMeadowWaterlineY(ph) - 24;
        for (let d = 0; d < 4; d++) {
            const dx = Math.round(((d * 113 + time * (0.007 + (d % 2) * 0.002)) % (pw + 30)) - 15);
            const dy = Math.round(ph * 0.34 + (d * 23) % Math.max(24, Math.floor(bankCeiling - ph * 0.36)) + Math.sin(time * 0.002 + d) * 6);
            pRect(dx, dy + 1, 1, 1, isLightMode ? '#5c4b3c' : '#4a5d73');
            pRect(dx - 1, dy, 3, 1, isLightMode ? 'rgba(235, 232, 216, 0.72)' : 'rgba(190, 208, 228, 0.56)');
            pRect(dx, dy - 1, 1, 1, isLightMode ? 'rgba(248, 246, 236, 0.82)' : 'rgba(216, 228, 242, 0.68)');
        }
    }

    if (hab.sceneProfile === 'betta-aquarium') {
<<<<<<< HEAD
        for (let s = 0; s < 12; s++) {
            const sx = Math.round(((s * 79 + Math.sin(time * 0.001 + s) * 14) % (pw - 48)) + 24);
            pRect(sx, 2 + (s % 2), 10 + (s % 3) * 5, 1, isLightMode ? 'rgba(255, 255, 255, 0.48)' : 'rgba(125, 211, 252, 0.22)');
        }

        const maxTrunkX = Math.min(190, Math.floor(pw * 0.46));
        for (let x = 22; x < maxTrunkX - 16; x += 22) {
            const t = x / maxTrunkX;
            const archY = Math.round(ph - 18 - Math.sin(t * Math.PI * 0.88) * 54 + Math.cos(t * 4) * 3);
            const rhizomeY = archY - 1;
            const isBuce = (x % 44 === 0);

            pRect(x - 4, rhizomeY, 9, 2, '#064e3b');
            pRect(x - 3, rhizomeY, 7, 1, '#047857');
            [-3, 0, 3].forEach(rx => {
                pRect(x + rx, rhizomeY + 2, 1, 3, '#14532d');
            });

            [-6, -3, 0, 3, 6].forEach((lx, lIdx) => {
                const sway = Math.sin(time * 0.002 + x + lIdx) * 1.1;
                const leafX = Math.round(x + lx + sway);
                const leafY = rhizomeY - 4 - (lIdx % 2) * 2;
                const stemBaseX = x + Math.round(lx * 0.5);

                const stemSteps = Math.max(1, rhizomeY - leafY);
                for (let st = 0; st <= stemSteps; st++) {
                    const prog = st / stemSteps;
                    const sx = Math.round(stemBaseX + (leafX - stemBaseX) * prog);
                    const sy = rhizomeY - st;
                    pRect(sx, sy, 1, 1, '#14532d');
                }

                if (isBuce) {
                    pRect(leafX - 2, leafY - 2, 4, 4, isLightMode ? '#0f766e' : '#115e59');
                    pRect(leafX - 1, leafY - 3, 3, 4, isLightMode ? '#14b8a6' : '#0d9488');
                    pRect(leafX, leafY - 2, 1, 1, '#c084fc');
                    pRect(leafX - 1, leafY - 3, 1, 1, '#67e8f9');
                } else {
                    pRect(leafX - 2, leafY - 2, 5, 4, isLightMode ? '#15803d' : '#065f46');
                    pRect(leafX - 1, leafY - 3, 3, 5, isLightMode ? '#22c55e' : '#10b981');
                    pRect(leafX, leafY - 2, 1, 2, '#86efac');
                }
            });

            if (isBuce) {
                const flX = x + Math.round(Math.sin(time * 0.0025 + x) * 1.4);
                const flY = rhizomeY - 11;
                for (let sy = rhizomeY - 1; sy >= flY + 2; sy--) {
                    const prog = (rhizomeY - sy) / 10;
                    pRect(Math.round(x + (flX - x) * prog), sy, 1, 1, '#10b981');
                }
                pRect(flX - 1, flY + 2, 3, 1, '#047857');
                pRect(flX - 2, flY, 5, 2, '#f8fafc');
                pRect(flX - 1, flY - 1, 3, 3, '#ffffff');
                pRect(flX, flY - 2, 1, 2, '#fef08a');
                pRect(flX - 3, flY - 2, 7, 5, 'rgba(224, 242, 254, 0.18)');
            }
        }

        [Math.round(pw * 0.31), Math.round(pw * 0.67)].forEach((cx, cIdx) => {
            const nx = cx / Math.max(1, pw);
            const baseY = Math.round(ph - 4 - Math.pow(Math.abs(nx - 0.50) * 1.95, 1.45) * 18 - Math.sin(cx * 0.04) * 2);
            pRect(cx - 2, baseY - 1, 5, 2, '#4c0519');
            for (let blade = -2; blade <= 2; blade++) {
                const sway = Math.sin(time * 0.0018 + blade + cIdx) * 1.5;
                const bh = 10 + (2 - Math.abs(blade)) * 4;
                const tipX = Math.round(cx + blade * 3.5 + sway);
                const tipY = baseY - bh;
                for (let st = 0; st < bh - 2; st++) {
                    const prog = st / Math.max(1, bh - 2);
                    pRect(Math.round(cx + (tipX - cx) * prog), baseY - st, 1, 1, '#881337');
                }
                pRect(tipX - 2, tipY, 5, 4, blade % 2 === 0 ? '#881337' : '#9f1239');
                pRect(tipX - 1, tipY - 1, 3, 4, '#e11d48');
                pRect(tipX, tipY, 1, 2, '#fda4af');
            }
        });

        // Sağ bitki yatağı içinde kompakt seramik hava taşı (sağ ekran kenarında çizgi oluşturmaz!)
        const diffX = pw - 26;
        const diffFloorY = Math.round(ph - 4 - Math.pow(Math.abs((diffX / Math.max(1, pw)) - 0.50) * 1.95, 1.45) * 18);
        const diffY = diffFloorY - 6;
        pRect(diffX - 2, diffY + 1, 5, 3, isLightMode ? '#475569' : '#1e293b');
        pRect(diffX - 1, diffY, 3, 2, '#cbd5e1');
        for (let m = 0; m < 10; m++) {
            const mRise = ((time * 0.014 + m * 7.5) % Math.max(12, diffY - 18));
            const mx = diffX + Math.sin(time * 0.004 + m * 1.3) * 1.5;
            const my = diffY - 2 - mRise;
            pRect(mx, my, 1, 1, 'rgba(186, 230, 253, 0.62)');
        }

        for (let i = 0; i < 12; i++) {
            const cycle = (time * (0.006 + (i % 3) * 0.001) + i * 23) % Math.max(36, ph * 0.72);
            const bx = 18 + ((i * 41) % Math.max(24, pw - 36)) + Math.sin(time * 0.0008 + i) * 2;
            const by = ph - 18 - cycle;
            pRect(bx, by, 2, 2, 'rgba(186, 230, 253, 0.28)');
            pRect(bx, by, 1, 1, 'rgba(224, 242, 254, 0.58)');
        }
    }
    
if (hab.sceneProfile === 'wetland') {
        const waterHorizonY = ph - 52;
        if (sceneCache.staticEnvCache && sceneCache.staticEnvCache.img) {
            renderWaterReflection(ctx, sceneCache.staticEnvCache.img, {
                horizonY: waterHorizonY + 1,
                waterEndY: ph - 24,
                xStart: Math.round(pw * 0.28),
                xEnd: Math.round(pw * 0.72),
                sceneW: pw,
                sceneH: ph,
                rectFn: pRect,
                time,
                tintColor: isLightMode ? 'rgba(14, 98, 118, 0.56)' : 'rgba(6, 30, 46, 0.64)',
                shimmerColor: isLightMode ? 'rgba(224, 242, 254, 0.36)' : 'rgba(94, 234, 212, 0.18)',
                waveAmp: 1.4,
                verticalCompress: 1.45,
            });
        }

        // Uzak Kingdom ahşap gözetleme kulesi meşalesi & suya düşen altın yansıması
        const towX = Math.round(pw * 0.31);
        const towFlameY = waterHorizonY - 36;
        const towPulse = (0.68 + 0.25 * Math.sin(time * 0.009)).toFixed(2);
        pRect(towX - 5, towFlameY - 4, 11, 9, `rgba(251, 191, 36, ${(Number(towPulse) * 0.26).toFixed(2)})`);
        pRect(towX - 1, towFlameY - 2, 3, 4, '#f59e0b');
        pRect(towX, towFlameY - 2, 1, 3, '#fef9c3');
        for (let ry = 0; ry < 7; ry++) {
            const drift = Math.round(Math.sin(time * 0.004 + ry * 1.4) * 2.0);
            pRect(towX - 3 + drift, waterHorizonY + 3 + ry * 3, Math.max(2, 7 - ry), 1, `rgba(253, 224, 71, ${(0.34 - ry * 0.042).toFixed(2)})`);
        }

        for (let s = 0; s < 14; s++) {
            const wy = waterHorizonY + 4 + (s * 3.3);
            const sx = Math.round(((s * 67 + Math.sin(time * 0.0012 + s) * 14) % (pw * 0.56)) + pw * 0.22);
            const sw = 8 + (s % 4) * 5;
            pRect(sx, wy, sw, 1, isLightMode ? 'rgba(224, 242, 254, 0.38)' : 'rgba(94, 234, 212, 0.16)');
        }

        for (let r = 0; r < 3; r++) {
            const cycle = ((time * 0.014 + r * 33) % 100) / 100;
            const rx = Math.round(pw * (0.35 + r * 0.14) + Math.sin(r * 2.1) * 14);
            const ry = Math.round(ph - 34 + (r % 2) * 14);
            const radX = Math.round(2 + cycle * 14);
            const alpha = ((1 - cycle) * 0.35).toFixed(2);
            pRect(rx - radX, ry, 2, 1, `rgba(186, 230, 253, ${alpha})`);
            pRect(rx + radX - 1, ry, 2, 1, `rgba(186, 230, 253, ${alpha})`);
            pRect(rx - Math.round(radX * 0.6), ry - 1, Math.round(radX * 1.2), 1, `rgba(186, 230, 253, ${(alpha * 0.5).toFixed(2)})`);
        }

        setSceneFill(isLightMode ? 'rgba(255, 255, 255, 0.11)' : 'rgba(167, 243, 208, 0.04)');
        for (let m = 0; m < 5; m++) {
            const mx = Math.round(((m * 95 + time * 0.005 * (m + 1)) % (pw + 90)) - 45);
            const my = waterHorizonY - 4 + m * 5;
            ctx.fillRect(mx, my, 48 + (m % 3) * 14, 1);
        }

        const stoneX = pw - 74;
        const stoneY = ph - 18;
        pRect(stoneX - 13, stoneY + 7, 28, 4, 'rgba(2, 10, 16, 0.48)');
        pRect(stoneX - 12, stoneY + 8, 26, 1, isLightMode ? 'rgba(186, 230, 253, 0.35)' : 'rgba(45, 212, 191, 0.18)');
        pRect(stoneX - 11, stoneY, 24, 8, isLightMode ? '#23364f' : '#0c1629');
        pRect(stoneX - 9, stoneY - 3, 19, 4, isLightMode ? '#395470' : '#162742');
        pRect(stoneX - 8, stoneY - 3, 12, 1, isLightMode ? '#8fb0c9' : '#43668c');
        pRect(stoneX - 7, stoneY - 4, 14, 2, isLightMode ? '#1c634d' : '#0d2d3d');

        // Sağ kaya üzerinde yaşayan sulak alan kurbağası (SPRITE_TREE_FROG su kurbağası paletiyle)
        const pondFrogCroak = Math.sin(time * 0.006) > 0.45;
        drawPixelSprite(ctx, pRect, SPRITE_TREE_FROG, pondFrogCroak ? 'croak' : 'idle', stoneX + 1, stoneY - 3, {
            flipX: true,
            palette: {
                o: '#071321', 0: '#123a3f', 1: '#1c634d', 2: '#38995a', 3: '#7ecf63', 4: '#d4f285',
                b: '#0d9488', y: '#fde047', w: '#ecfccb', s: '#bbf7d0', f: '#65a30d',
                r: '#facc15', h: '#fef9c3', p: '#020617', k: '#ffffff',
            },
            cacheKey: `wetland_frog|${isLightMode ? 'd' : 'n'}`,
        });

        const pierShadow = isLightMode ? '#3b2313' : '#0f0d0c';
        const pierCol = isLightMode ? '#5c3a21' : '#1c1917';
        const pierHi = isLightMode ? '#854d0e' : '#332924';
        const py = ph - 40;

        pRect(0, py + 3, 64, 2, pierShadow);
        pRect(0, py, 64, 3, pierCol);
        pRect(0, py, 64, 1, pierHi);
        for (let px = 2; px < 62; px += 5) {
            pRect(px, py - 1, 4, 1, pierHi);
            pRect(px + 3, py, 1, 2, pierShadow);
        }

        for (let b = 0; b < 18; b++) {
            const bx = 16 + b;
            const by = py + 3 + Math.round(b * 0.42);
            pRect(bx, by, 2, 1, pierShadow);
            const bx2 = 38 + b;
            const by2 = py + 3 + Math.round(b * 0.45);
            pRect(bx2, by2, 2, 1, pierShadow);
        }

        [14, 36, 58].forEach((px, pIdx) => {
            const bankSurfaceY = getGroundY(px, 'wetland', pw, ph);
            const waterLineY = Math.min(ph - 10, bankSurfaceY + 4 + pIdx * 3);
            const postH = Math.max(18, waterLineY - (py - 9));

            pRect(px, py - 9, 3, postH, pierCol);
            pRect(px, py - 9, 1, postH, pierHi);
            pRect(px + 2, py - 9, 1, postH, pierShadow);
            pRect(px, py - 10, 3, 1, '#a16207');

            pRect(px - 2, waterLineY - 1, 7, 2, 'rgba(2, 10, 16, 0.48)');
            pRect(px - 3, waterLineY, 9, 1, isLightMode ? 'rgba(186, 230, 253, 0.38)' : 'rgba(45, 212, 191, 0.20)');
            for (let ry = 1; ry <= 4; ry++) {
                pRect(px, waterLineY + ry * 2, 3, 1, 'rgba(15, 23, 42, 0.30)');
            }

            if (px === 58) {
                const sway = Math.round(Math.sin(time * 0.0025) * 1);
                pRect(px + 2, py - 9, 6, 1, pierCol);
                pRect(px + 2, py - 8, 2, 1, pierShadow);
                pRect(px + 6 + sway, py - 8, 1, 2, '#475569');
                pRect(px + 4 + sway, py - 6, 5, 1, '#451a03');
                pRect(px + 5 + sway, py - 5, 3, 4, '#fef08a');
                pRect(px + 6 + sway, py - 4, 1, 2, '#ffffff');
                pRect(px + 4 + sway, py - 1, 5, 1, '#451a03');
                pRect(px + 3 + sway, py - 7, 7, 7, 'rgba(253, 224, 71, 0.22)');
                for (let ry = 0; ry < 5; ry++) {
                    const rShift = Math.sin(time * 0.004 + ry * 1.3) * 2;
                    pRect(px + 4 + rShift, waterLineY + 1 + ry * 2, 4 - Math.floor(ry * 0.5), 1, `rgba(253, 224, 71, ${(0.38 - ry * 0.06).toFixed(2)})`);
                }
            }
        });
=======
        drawBettaDynamicAtmosphere(time);
    }
    
    if (hab.sceneProfile === 'wetland') {
        drawWetlandFarAtmosphere(time);
        drawWetlandWaterReflectionPass(time);
        drawWetlandForegroundStage(time);
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
    }

    if (hab.sceneProfile === 'botanical') {
        drawBotanicalDynamicAtmosphere(time);
    }
    
    if (hab.sceneProfile === 'reef') {
        drawReefDynamicAtmosphere(time);
    }
    
    if (hab.sceneProfile === 'koi-pond') {
<<<<<<< HEAD
=======
        drawKoiWaterReflectionPass(time);
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
        drawKoiPondDynamicAtmosphere(time, sceneCache.staticEnvCache?.img || null);
    }
    
    if (hab.sceneProfile === 'arctic-tundra') {
        drawArcticDynamicAtmosphere(time, isArcticChristmasEnabled());
        if (isArcticChristmasEnabled()) {
            drawArcticChristmasSky(time);
        }
    }
    
    if (hab.sceneProfile === 'rainforest') {
        // Sık Yağmur Ormanı canlı şelale, fenerler, biyolüminesan mantarlar & nilüferler
        drawRainforestDynamicAtmosphere(time);
    }
    

    drawHabitatFlora(time, hab);
    if (hab.sceneProfile === 'rainforest') {
        // 7 ön-pişirmeli canlıyı (Muz Yiyen Maymun, Toco Tukan, Tembel Hayvan, Ağaç Kurbağası,
        // Mavi Morpho Kelebeği, Venüs Sinekkapanı ve Altın Ocelot) floranın ÖNÜNDE çiz ki otlar kesmesin!
        drawRainforestWildlifeActors(time, getAmbientReaction, registerAmbientHitbox);
        drawAmbientTouchPulses(time);
        // Ön plan hacimsel güneş/ay ışığı hüzmeleri ve kanatlı yanıp sönen ateşböcekleri!
        drawRainforestForegroundRaysAndFireflies(time);
    }
    drawHabitatAmbientWildlife(hab.sceneProfile, time);
    if (hab.sceneProfile === 'arctic-tundra' && isArcticChristmasEnabled()) {
        drawArcticChristmasGround(time);
    }

    if (hab.sceneProfile === 'koi-pond') {
<<<<<<< HEAD
        const count = Math.min(ambientParticles.length, 24);
        for (let idx = 0; idx < count; idx++) {
            const pt = ambientParticles[idx];
            pt.y += pt.speed * 0.42 * frameScale;
            pt.x += (0.06 + Math.sin(time * 0.0012 + pt.phase) * 0.22) * frameScale;
            if (pt.y > ph - 6 || pt.x > pw + 6) {
                pt.y = 8 + Math.random() * 24;
                pt.x = Math.random() * (pw * 0.85);
            }
            const lx = Math.round(pt.x);
            const ly = Math.round(pt.y);
            if (ly > 34) {
=======
        const koiWl = getKoiWaterlineY(ph);
        const count = Math.min(ambientParticles.length, 20);
        for (let idx = 0; idx < count; idx++) {
            const pt = ambientParticles[idx];
            pt.y += pt.speed * 0.36 * frameScale;
            pt.x += (0.10 + Math.sin(time * 0.0012 + pt.phase) * 0.20) * frameScale;
            if (pt.y > ph - 6 || pt.x > pw + 6) {
                pt.y = 10 + Math.random() * Math.max(24, Math.floor(koiWl * 0.45));
                pt.x = Math.random() * (pw * 0.65);
            }
            const lx = Math.round(pt.x);
            const ly = Math.round(pt.y);
            if (ly > koiWl + 4) {
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
                pRect(lx + 1, ly + 2, 2, 1, 'rgba(2, 12, 16, 0.28)');
            }
            if (idx % 3 === 0) {
                // Momiji crimson autumn maple star leaf
                const mapleCol = isLightMode ? '#d9483b' : '#b54552';
                const mapleTip = isLightMode ? '#ed7645' : '#e07279';
                pRect(lx, ly, 2, 1, mapleCol);
                pRect(lx + 1, ly - 1, 1, 3, mapleCol);
                pRect(lx, ly - 1, 1, 1, mapleTip);
            } else {
                // Delicate Kyoto Sakura blossom petal
                pRect(lx, ly, 2, 1, isLightMode ? '#fbcfe8' : '#d8b4c8');
                pRect(lx + 1, ly + 1, 1, 1, isLightMode ? '#f9a8d4' : '#be8ca6');
            }
        }
    } else if (hab.sceneProfile === 'meadow' && ambientParticles.length > 0) {
        // Warm woodland fireflies (Night) / golden sunlit pollen motes (Day) strictly hovering above the grass bank!
        const bankLim = Math.round(ph * 0.735);
        const topLim = Math.round(ph * 0.42);
        const count = Math.min(ambientParticles.length, isLightMode ? 18 : 24);
        for (let idx = 0; idx < count; idx++) {
            const pt = ambientParticles[idx];
            if (pt.y > bankLim || pt.y < topLim) {
                pt.y = topLim + Math.random() * Math.max(12, bankLim - topLim);
            }
            pt.y -= pt.speed * 0.35 * frameScale;
            pt.x += Math.sin(time * 0.0016 + pt.phase) * 0.18 * frameScale;
            if (pt.y < topLim) { pt.y = bankLim - 2; pt.x = 12 + Math.random() * (pw - 24); }
            const pulse = 0.5 + 0.5 * Math.sin(time * 0.0038 + pt.phase * 2.1);
            if (!isLightMode) {
                const gx = Math.round(pt.x);
                const gy = Math.round(pt.y);
                pRect(gx - 1, gy - 1, 3, 3, `rgba(218, 198, 92, ${(pulse * 0.18).toFixed(2)})`);
                pRect(gx, gy, 1, 1, `rgba(246, 234, 152, ${(0.25 + pulse * 0.65).toFixed(2)})`);
            } else {
                pRect(pt.x, pt.y, 1, 1, `rgba(224, 214, 174, ${(0.12 + pulse * 0.30).toFixed(2)})`);
            }
        }
    } else if (hab.sceneProfile === 'rainforest' && ambientParticles.length > 0) {
        // Soft sunlit rainforest pollen & mist motes strictly above the emerald river waterline!
        const bankLim = Math.round(ph * 0.76);
        const topLim = Math.round(ph * 0.24);
        const count = Math.min(ambientParticles.length, isLightMode ? 14 : 18);
        for (let idx = 0; idx < count; idx++) {
            const pt = ambientParticles[idx];
            if (pt.y > bankLim || pt.y < topLim) {
                pt.y = topLim + Math.random() * Math.max(12, bankLim - topLim);
            }
            pt.y -= pt.speed * 0.32 * frameScale;
            pt.x += Math.sin(time * 0.0015 + pt.phase) * 0.16 * frameScale;
            if (pt.y < topLim) { pt.y = bankLim - 2; pt.x = 14 + Math.random() * (pw - 28); }
            const pulse = 0.45 + 0.55 * Math.sin(time * 0.0036 + pt.phase * 2.0);
            if (!isLightMode) {
                pRect(pt.x, pt.y, 1, 1, idx % 2 === 0 ? `rgba(94, 234, 212, ${(0.20 + pulse * 0.45).toFixed(2)})` : `rgba(253, 224, 71, ${(0.20 + pulse * 0.48).toFixed(2)})`);
            } else {
                pRect(pt.x, pt.y, 1, 1, `rgba(240, 248, 212, ${(0.14 + pulse * 0.26).toFixed(2)})`);
            }
        }
<<<<<<< HEAD
=======
    } else if (hab.sceneProfile === 'wetland' && ambientParticles.length > 0) {
        // Warm golden twilight fireflies hovering softly over the marsh reeds (Night) / drifting sunlit cattail fluff (Day)
        const wl = getWetlandWaterlineY(ph);
        const topLim = Math.round(ph * 0.30);
        const botLim = Math.min(ph - 18, wl + 32);
        const count = Math.min(ambientParticles.length, isLightMode ? 14 : 24);
        for (let idx = 0; idx < count; idx++) {
            const pt = ambientParticles[idx];
            if (pt.y > botLim || pt.y < topLim) {
                pt.y = topLim + Math.random() * Math.max(16, botLim - topLim);
            }
            pt.y -= pt.speed * (isLightMode ? 0.24 : 0.30) * frameScale;
            pt.x += Math.sin(time * 0.0014 + pt.phase) * 0.22 * frameScale;
            if (pt.y < topLim) { pt.y = botLim - 2; pt.x = 16 + Math.random() * (pw - 32); }
            const pulse = 0.48 + 0.52 * Math.sin(time * 0.0036 + pt.phase * 2.2);
            const gx = Math.round(pt.x);
            const gy = Math.round(pt.y);
            if (!isLightMode) {
                const isMint = (idx % 3 === 0);
                pRect(gx - 1, gy - 1, 3, 3, isMint ? `rgba(94, 234, 212, ${(pulse * 0.16).toFixed(2)})` : `rgba(250, 214, 96, ${(pulse * 0.20).toFixed(2)})`);
                pRect(gx, gy, 1, 1, isMint ? `rgba(167, 243, 208, ${(0.28 + pulse * 0.65).toFixed(2)})` : `rgba(254, 243, 168, ${(0.30 + pulse * 0.65).toFixed(2)})`);
            } else {
                pRect(gx, gy, 1, 1, `rgba(245, 242, 224, ${(0.18 + pulse * 0.32).toFixed(2)})`);
            }
        }
    } else if (hab.sceneProfile === 'betta-aquarium' && ambientParticles.length > 0) {
        // Ultra-subtle suspended aquatic micro-motes & sunlit microscopic oxygen dust drifting gently in the tank current!
        const count = Math.min(ambientParticles.length, isLightMode ? 14 : 18);
        for (let idx = 0; idx < count; idx++) {
            const pt = ambientParticles[idx];
            pt.y -= pt.speed * 0.18 * frameScale;
            pt.x += (0.05 + Math.sin(time * 0.0012 + pt.phase) * 0.14) * frameScale;
            if (pt.y < 10) { pt.y = ph - 18; pt.x = 12 + Math.random() * (pw - 24); }
            if (pt.x > pw - 8) pt.x = 10;
            const pulse = 0.45 + 0.55 * Math.sin(time * 0.003 + pt.phase * 2);
            const a = (isLightMode ? (0.14 + pulse * 0.22) : (0.10 + pulse * 0.18)).toFixed(2);
            pRect(Math.round(pt.x), Math.round(pt.y), 1, 1, `rgba(216, 250, 254, ${a})`);
        }
    } else if (hab.sceneProfile === 'reef' && ambientParticles.length > 0) {
        // Ethereal bioluminescent ocean sea-snow & plankton sparks drifting serenely above the coral lagoon floor!
        const count = Math.min(ambientParticles.length, isLightMode ? 18 : 26);
        for (let idx = 0; idx < count; idx++) {
            const pt = ambientParticles[idx];
            const floorLim = getGroundY(pt.x, 'reef', pw, ph) - 12;
            pt.y -= pt.speed * 0.22 * frameScale;
            pt.x += Math.sin(time * 0.0014 + pt.phase) * 0.16 * frameScale;
            if (pt.y < 10 || pt.y > floorLim) { pt.y = Math.max(18, floorLim - 2); pt.x = 12 + Math.random() * (pw - 24); }
            const pulse = 0.42 + 0.58 * Math.sin(time * 0.0035 + pt.phase * 2.1);
            const gx = Math.round(pt.x);
            const gy = Math.round(pt.y);
            if (!isLightMode) {
                const isOrchid = (idx % 3 === 0);
                const isGold = (idx % 5 === 0);
                const a = (0.18 + pulse * 0.56).toFixed(2);
                const glowA = (pulse * 0.16).toFixed(2);
                if (idx % 2 === 0) {
                    pRect(gx - 1, gy - 1, 3, 3, isOrchid ? `rgba(232, 121, 249, ${glowA})` : `rgba(103, 232, 249, ${glowA})`);
                }
                pRect(gx, gy, 1, 1, isGold ? `rgba(254, 240, 138, ${a})` : (isOrchid ? `rgba(245, 208, 254, ${a})` : `rgba(165, 243, 252, ${a})`));
            } else {
                const a = (0.14 + pulse * 0.26).toFixed(2);
                pRect(gx, gy, 1, 1, `rgba(220, 252, 255, ${a})`);
            }
        }
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
    } else if (hab.sceneProfile !== 'arctic-tundra' && ambientParticles.length > 0) {
        setSceneFill(`rgb(${hab.rgb[0]},${hab.rgb[1]},${hab.rgb[2]})`);
        for (let idx = 0; idx < ambientParticles.length; idx++) {
            const pt = ambientParticles[idx];
            pt.y -= pt.speed * frameScale;
            pt.x += Math.sin(time * 0.002 + pt.phase) * 0.12 * frameScale;
            if (pt.y < 0) { pt.y = ph; pt.x = Math.random() * pw; }
            const alpha = Math.max(0.02, 0.25 + 0.35 * Math.sin(time * 0.004 + pt.phase));
            ctx.globalAlpha = alpha;
            const ps = Math.round(pt.size);
            ctx.fillRect(Math.round(pt.x), Math.round(pt.y), ps, ps);
        }
        ctx.globalAlpha = 1;
    }

    drawHabitatStimuli();
}

// ============================================================================
// BÖLÜM SONU: ANİMASYONLU SAHNE ÇİZİMİ
// ============================================================================
