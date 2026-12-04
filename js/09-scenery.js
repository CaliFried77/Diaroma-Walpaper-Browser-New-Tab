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
    drawKoiCloudscape,
    drawKoiWaterReflectionPass,
    drawKoiPondDynamicAtmosphere,
    getKoiWaterlineY,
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
                    : (hab.sceneProfile === 'arctic-tundra'
                        ? getArcticWeatherMode()
                        : (hab.sceneProfile === 'wetland' ? getWetlandWeatherMode() : '')))));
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
    } else if (hab.sceneProfile === 'wetland') {
        drawWetlandCloudscape(time);
    } else if (hab.sceneProfile === 'koi-pond') {
        drawKoiCloudscape(time);
    }

    if (!wxFxOn() && (hab.sceneProfile === 'botanical' || hab.sceneProfile === 'meadow' || hab.sceneProfile === 'wetland' || hab.sceneProfile === 'arctic-tundra' || hab.sceneProfile === 'koi-pond')) {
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
            if (hab.sceneProfile !== 'meadow' && hab.sceneProfile !== 'botanical' && hab.sceneProfile !== 'arctic-tundra' && hab.sceneProfile !== 'wetland' && hab.sceneProfile !== 'koi-pond') {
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

    if (hab.sceneProfile !== 'meadow' && hab.sceneProfile !== 'koi-pond' && hab.sceneProfile !== 'botanical' && hab.sceneProfile !== 'rainforest' && hab.sceneProfile !== 'arctic-tundra' && hab.sceneProfile !== 'wetland' && hab.sceneProfile !== 'betta-aquarium' && hab.sceneProfile !== 'reef' && isLightMode) {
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
        drawBettaDynamicAtmosphere(time);
    }
    
    if (hab.sceneProfile === 'wetland') {
        drawWetlandFarAtmosphere(time);
        drawWetlandWaterReflectionPass(time);
        drawWetlandForegroundStage(time);
    }

    if (hab.sceneProfile === 'botanical') {
        drawBotanicalDynamicAtmosphere(time);
    }
    
    if (hab.sceneProfile === 'reef') {
        drawReefDynamicAtmosphere(time);
    }
    
    if (hab.sceneProfile === 'koi-pond') {
        drawKoiWaterReflectionPass(time);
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
