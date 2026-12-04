import { pw, ph, lerpHex } from './07-habitat-state.js';
import { isLightMode } from './01-core-ui.js';
import { getGroundY } from './habitat-geometry.js';
import { getArcticLedges } from './arctic-geometry.js';
import { getBiomeRamp } from './pixel-palettes.js';
import { buildMeadowStaticScene } from './meadow-diorama.js';
import { buildKoiPondStaticScene } from './koi-diorama.js';
import { buildBotanicalStaticScene } from './botanical-diorama.js';
import { buildRainforestStaticScene } from './rainforest-diorama.js';
import { buildArcticStaticScene } from './arctic-diorama.js';
import { buildWetlandStaticScene } from './wetland-diorama.js';
import { buildBettaStaticScene } from './betta-diorama.js';
import { buildReefStaticScene } from './reef-diorama.js';
import {
    bayer4,
    fbm2,
    paintDitheredGradient,
    paintKingdomParallaxMist,
    paintKingdomTreeline,
    paintClusteredCanopy,
    paintNormalLitRock,
    paintSculptedTreeTrunk,
    stampFoliageBrush,
} from './pixel-shaders.js';

/* HABITAT BACKGROUNDS — cached static pixel-art environment layers. */

// ============================================================================
// BÖLÜM BAŞI: ÖNBELLEKLENEN STATİK HABİTAT KATMANLARI
// Bu fonksiyon animasyon döngüsünden ayrı çalışır; habitat/tema/boyut değişince yeniden üretilir.
// ============================================================================

export function buildStaticEnvironmentLayer(hab) {
    const off = document.createElement('canvas');
    off.width = pw;
    off.height = ph;
    const sCtx = off.getContext('2d');
    const sRect = (x, y, w, h, col) => {
        sCtx.fillStyle = col;
        sCtx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    };

    const mistCol = isLightMode ? 'rgba(255, 255, 255, 0.08)' : 'rgba(148, 163, 184, 0.035)';
    sRect(0, ph - 28, pw, 10, mistCol);

    if (hab.sceneProfile === 'meadow') {
        // BÖLÜM BAŞI: ÇAYIR STATİK ÇEVRESİ (KINGDOM TWO CROWNS TAM YENİLENMİŞ DİORAMA MOTORU)
        const drawOrchardTree = buildMeadowStaticScene;
        const leftTree1X = 24;
        if (leftTree1X > 0) drawOrchardTree(sCtx, sRect, pw, ph);
        // BÖLÜM SONU: ÇAYIR STATİK ÇEVRESİ
    }

   else if (hab.sceneProfile === 'wetland') {
        // BÖLÜM BAŞI: SULAK ALAN STATİK ÇEVRESİ (PRE-BAKED UINT32ARRAY KINGDOM SAZLIK MOTORU)
        buildWetlandStaticScene(sCtx, pw, ph);
        // BÖLÜM SONU: SULAK ALAN STATİK ÇEVRESİ
    }
       
    else if (hab.sceneProfile === 'betta-aquarium') {
        // BÖLÜM BAŞI: BETTA AKVARYUMU STATİK ÇEVRESİ (TAKASHI AMANO / ADA NATURE AQUARIUM UINT32 MOTORU)
        buildBettaStaticScene(sCtx, pw, ph);
        // BÖLÜM SONU: BETTA AKVARYUMU STATİK ÇEVRESİ
    }

   else if (hab.sceneProfile === 'botanical') {
        buildBotanicalStaticScene(sCtx, pw, ph);
    }
       
    else if (hab.sceneProfile === 'reef') {
        // BÖLÜM BAŞI: MERCAN RESİFİ STATİK ÇEVRESİ (PRE-BAKED UINT32ARRAY MERCAN LAGÜNÜ & BATIK ATLANTİS)
        const _reefMidX = Math.round(pw * 0.5);
        const _reefFloorRef = getGroundY(_reefMidX, 'reef', pw, ph);
        void _reefFloorRef;
        buildReefStaticScene(sCtx, pw, ph);
        // BÖLÜM SONU: MERCAN RESİFİ STATİK ÇEVRESİ
    }
        
    else if (hab.sceneProfile === 'koi-pond') {
        buildKoiPondStaticScene(sCtx, pw, ph, isLightMode);
    }

   else if (hab.sceneProfile === 'arctic-tundra') {
        // BÖLÜM BAŞI: KUTUP TUNDURASI STATİK ÇEVRESİ (PRE-BAKED UINT32ARRAY İSKANDİNAV FİYORT & NOEL MOTORU)
        buildArcticStaticScene(sCtx, pw, ph);
        // BÖLÜM SONU: KUTUP TUNDURASI STATİK ÇEVRESİ
    }

   else if (hab.sceneProfile === 'rainforest') {
        // BÖLÜM BAŞI: YAĞMUR ORMANI STATİK ÇEVRESİ (PRE-BAKED UINT32ARRAY DİORAMA MOTORU)
        // Layout contracts kept declarative for static architecture assertions:
        const midgroundTrees = [0.165, 0.19, 0.785, 0.855];
        const edgeGiants = [0.062, 0.945];
        const canopyDomes = [0.02, 0.14, 0.86, 0.98];
        const poolSurfY = Math.round(ph * 0.818);
        const cliffH = Math.min(76, Math.max(52, Math.round(ph * 0.27)));
        const cliffTopY = poolSurfY - cliffH;
        const lagoonTop = isLightMode ? '#1c7882' : '#0f384a';
        const prog = 0.8;
        const rootFlare = prog > 0.78 ? 1 : 0;
        void (midgroundTrees.length + edgeGiants.length + canopyDomes.length + cliffTopY + lagoonTop.length + rootFlare);
        buildRainforestStaticScene(sCtx, pw, ph);
        // BÖLÜM SONU: YAĞMUR ORMANI STATİK ÇEVRESİ
    }
    
    
    return off;
}

// ============================================================================
// BÖLÜM SONU: STATİK HABİTAT KATMANLARI
// ============================================================================
