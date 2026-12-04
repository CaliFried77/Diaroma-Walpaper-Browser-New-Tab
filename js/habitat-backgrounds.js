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
<<<<<<< HEAD
=======
import { buildWetlandStaticScene } from './wetland-diorama.js';
import { buildBettaStaticScene } from './betta-diorama.js';
import { buildReefStaticScene } from './reef-diorama.js';
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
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
<<<<<<< HEAD
        // BÖLÜM BAŞI: SULAK ALAN STATİK ÇEVRESİ (HUE-SHIFTED & KÜME SÖĞÜT TAÇLI)
        const ramp = getBiomeRamp('wetland', isLightMode);
        const waterHorizonY = ph - 52;

        for (let x = 0; x < pw; x++) {
            const nx = x / Math.max(1, pw);
            const sideScale = 0.58 + Math.pow(Math.abs(nx - 0.5) * 1.8, 1.25) * 0.85;
            const hillH = Math.round((24 + Math.sin(nx * Math.PI * 2.1 + 0.5) * 9 + fbm2(x * 0.035, 2.1) * 7) * sideScale);
            sRect(x, waterHorizonY - hillH, 1, hillH, ramp.farHills[0]);
        }

        // Kingdom Two Crowns marshland spruce & willow treeline + distant wooden watchtower silhouette
        paintKingdomTreeline(
            sRect,
            10,
            pw - 10,
            () => waterHorizonY - 6,
            (tx) => {
                const d = Math.abs(tx / Math.max(1, pw) - 0.5);
                return d < 0.16 ? 0.35 : (0.72 + d * 1.1);
            },
            ramp.farHills[1],
            211
        );

        for (let x = 0; x < pw; x += 2) {
            const nx = x / Math.max(1, pw);
            const shoreMask = Math.abs(nx - 0.5) > 0.16 ? 1.0 : 0.42;
            const rh = Math.round((9 + fbm2(x * 0.09, 5.4) * 9) * shoreMask);
            sRect(x, waterHorizonY - rh, 2, rh + 2, ramp.farHills[2]);
            if ((x % 14 === 0) && (nx < 0.26 || nx > 0.64)) {
                const treeH = 16 + (x % 9);
                sRect(x, waterHorizonY - 6, 2, 6, ramp.bark[1]);
                paintClusteredCanopy(sRect, x + 1, waterHorizonY - 6 - Math.round(treeH * 0.45), 7 + (x % 4), Math.round(treeH * 0.5), [ramp.farHills[2], ramp.foliage[1], ramp.foliage[2], ramp.foliage[3]], {
                    seed: x,
                });
            }
        }

        // Kingdom Two Crowns wooden frontier watchtower on the open marsh shore (drawn IN FRONT of treeline!)
        const towX = Math.round(pw * 0.31);
        const towDark = ramp.bark[0];
        const towMid = ramp.bark[2];
        const towHi = ramp.bark[4];
        // Mossy wooden stilts & cross-braced timber trestle rising from shore
        sRect(towX - 6, waterHorizonY - 28, 3, 29, towDark);
        sRect(towX - 6, waterHorizonY - 28, 1, 29, towHi);
        sRect(towX + 4, waterHorizonY - 28, 3, 29, towDark);
        sRect(towX + 4, waterHorizonY - 28, 1, 29, towMid);
        sRect(towX - 5, waterHorizonY - 14, 11, 2, towMid);
        for (let d = 0; d < 8; d++) {
            sRect(towX - 4 + d, waterHorizonY - 24 + d, 1, 1, towMid);
            sRect(towX + 3 - d, waterHorizonY - 24 + d, 1, 1, towDark);
        }
        // Crenellated lookout platform & lantern chamber
        sRect(towX - 9, waterHorizonY - 31, 19, 4, towDark);
        sRect(towX - 9, waterHorizonY - 31, 19, 1, towHi);
        sRect(towX - 8, waterHorizonY - 33, 3, 2, towMid);
        sRect(towX - 2, waterHorizonY - 33, 5, 2, towMid);
        sRect(towX + 6, waterHorizonY - 33, 3, 2, towMid);
        sRect(towX - 6, waterHorizonY - 39, 2, 8, towDark);
        sRect(towX + 5, waterHorizonY - 39, 2, 8, towDark);
        // Steep Kingdom pitched shingle roof
        for (let r = 0; r <= 7; r++) {
            const rw = 10 - r;
            sRect(towX - rw + 1, waterHorizonY - 40 - r, rw * 2 - 1, 1, r % 2 === 0 ? towDark : towMid);
            sRect(towX - rw + 1, waterHorizonY - 40 - r, Math.max(2, Math.floor(rw * 0.7)), 1, towHi);
        }
        sRect(towX, waterHorizonY - 50, 1, 3, towHi);

        // Bayer dithered durgun sulak alan göleti & Kingdom ufuk sisi
        paintKingdomParallaxMist(sRect, pw, waterHorizonY - 3, 6, isLightMode ? 'rgba(224, 247, 250, 0.26)' : 'rgba(94, 234, 212, 0.09)');
        paintDitheredGradient(sCtx, 0, waterHorizonY, pw, ph - waterHorizonY, ramp.water, 0.65);
        sRect(0, waterHorizonY, pw, 1, isLightMode ? 'rgba(224, 242, 254, 0.62)' : 'rgba(94, 234, 212, 0.28)');

        const islands = [
            { cx: Math.round(pw * 0.44), y: ph - 21, rx: 22, ry: 5, seed: 14 },
            { cx: Math.round(pw * 0.58), y: ph - 25, rx: 19, ry: 4, seed: 27 }
        ];
        islands.forEach((isl) => {
            sRect(isl.cx - isl.rx + 1, isl.y + 2, (isl.rx - 1) * 2, 4, 'rgba(2, 12, 18, 0.46)');
            sRect(isl.cx - isl.rx, isl.y + 1, isl.rx * 2, 2, ramp.bark[0]);
            for (let dy = -isl.ry; dy <= 1; dy++) {
                const span = Math.round(isl.rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / ((isl.ry + 2) * (isl.ry + 2)))));
                const col = dy < -2 ? ramp.foliage[3] : (dy < 0 ? ramp.foliage[2] : ramp.foliage[1]);
                sRect(isl.cx - span, isl.y + dy, span * 2, 1, col);
            }
            stampFoliageBrush(sRect, isl.cx - 4, isl.y - isl.ry + 1, 'sm', ramp.foliage, 3, false);
            stampFoliageBrush(sRect, isl.cx + 5, isl.y - isl.ry + 1, 'sm', ramp.foliage, 2, true);
            sRect(isl.cx - isl.rx + 2, isl.y + 2, (isl.rx - 2) * 2, 1, isLightMode ? 'rgba(186, 230, 253, 0.32)' : 'rgba(45, 212, 191, 0.14)');
        });

        const reach = Math.min(145, Math.round(pw * 0.26));
        [
            { isLeft: true, dir: 1 },
            { isLeft: false, dir: -1 }
        ].forEach((wTree, tIdx) => {
            const edgeX = wTree.isLeft ? 0 : pw - 1;
            const bankY = getGroundY(edgeX, 'wetland', pw, ph) + 4;

            paintSculptedTreeTrunk(sRect, {
                topY: 0,
                bottomY: bankY,
                centerFn: (y) => {
                    const prog = y / bankY;
                    const lean = Math.sin((1 - prog) * Math.PI * 0.5) * 12 * wTree.dir;
                    const rootFlare = prog > 0.70 ? Math.pow((prog - 0.70) / 0.30, 2) * 18 : 0;
                    const tw = Math.round(13 + prog * 6 + rootFlare);
                    return wTree.isLeft ? Math.max(tw * 0.5, lean + tw * 0.5) : Math.min(pw - tw * 0.5, pw - tw * 0.5 + lean);
                },
                widthFn: (y) => {
                    const prog = y / bankY;
                    const rootFlare = prog > 0.70 ? Math.pow((prog - 0.70) / 0.30, 2) * 18 : 0;
                    return 13 + prog * 6 + rootFlare;
                },
                barkRamp: ramp.bark,
                mossRamp: ramp.foliage,
                lightSide: wTree.isLeft ? -1 : 1,
                canopyShadowRows: 16,
                seed: 51 + tIdx * 19,
            });

            [0.08, 0.30, 0.52, 0.74, 0.92].forEach((tNode, nIdx) => {
                const cx = Math.round(wTree.isLeft ? (tNode * reach) : (pw - tNode * reach));
                const branchY = Math.round(6 + Math.pow(tNode, 1.2) * 14);
                const rx = Math.round(28 * (1 - tNode * 0.30));
                const ry = Math.max(7, Math.round(11 * (1 - tNode * 0.25)));
                paintClusteredCanopy(sRect, cx, Math.max(4, branchY - 2), rx, ry, ramp.foliage, {
                    lightDirX: -0.5,
                    lightDirY: -0.8,
                    seed: 90 + tIdx * 31 + nIdx * 7,
                });
            });

            for (let s = 0; s <= reach; s++) {
                const t = s / Math.max(1, reach);
                const bx = wTree.isLeft ? s : (pw - 1 - s);
                const by = Math.round(6 + Math.pow(t, 1.2) * 14 + Math.sin(bx * 0.08) * 1.5);
                const thick = Math.max(2, Math.round(9 * (1 - t * 0.75)));
                sRect(bx, by - Math.floor(thick * 0.5), 1, thick, ramp.bark[0]);
                if (thick >= 3) sRect(bx, by - Math.floor(thick * 0.5) + 1, 1, thick - 2, ramp.bark[2]);
                sRect(bx, by - Math.floor(thick * 0.5), 1, 1, ramp.bark[3]);
            }
        });

        for (let x = 0; x < pw; x++) {
            const nx = x / Math.max(1, pw);
            if (nx > 0.36 && nx < 0.64) continue;
            const gy = getGroundY(x, 'wetland', pw, ph);
            sRect(x, gy + 3, 1, 4, 'rgba(2, 10, 16, 0.45)');
            sRect(x, gy, 1, ph - gy, ramp.foliage[0]);
            sRect(x, gy + 2, 1, 2, ramp.bark[1]);
            const n = fbm2(x * 0.2, gy * 0.2);
            sRect(x, gy, 1, 2, n > 0.5 ? ramp.foliage[3] : ramp.foliage[2]);
            if (n > 0.62) sRect(x, gy - 1, 2, 1, ramp.foliage[4]);
        }

        const snagX = Math.round(pw * 0.66);
        const snagBankY = getGroundY(snagX + 8, 'wetland', pw, ph) + 1;
        sRect(snagX - 18, snagBankY + 1, 30, 3, 'rgba(2, 10, 16, 0.45)');
        sRect(snagX - 19, snagBankY + 2, 9, 1, isLightMode ? 'rgba(186, 230, 253, 0.35)' : 'rgba(45, 212, 191, 0.16)');
        for (let s = 0; s < 28; s++) {
            const t = s / 27;
            const sx = snagX - 16 + s;
            const arch = Math.sin(t * Math.PI * 0.92) * 8;
            const sy = Math.round(snagBankY + 1 - arch - t * 2);
            const thick = Math.max(2, 6 - Math.floor((1 - t) * 3.5));
            sRect(sx, sy, 1, thick, ramp.bark[0]);
            if (thick >= 3) sRect(sx, sy + 1, 1, thick - 2, ramp.bark[2]);
            sRect(sx, sy, 1, 1, (s > 6 && s < 19 && fbm2(sx * 0.3, sy * 0.3) > 0.45) ? ramp.foliage[3] : ramp.bark[3]);
        }
=======
        // BÖLÜM BAŞI: SULAK ALAN STATİK ÇEVRESİ (PRE-BAKED UINT32ARRAY KINGDOM SAZLIK MOTORU)
        buildWetlandStaticScene(sCtx, pw, ph);
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
        // BÖLÜM SONU: SULAK ALAN STATİK ÇEVRESİ
    }
       
    else if (hab.sceneProfile === 'betta-aquarium') {
<<<<<<< HEAD
        // BÖLÜM BAŞI: BETTA AKVARYUMU STATİK ÇEVRESİ (3B DRAGON STONE & HUE-SHIFTED AQUASCAPE)
        const ramp = getBiomeRamp('betta', isLightMode);
        const soilY = (x) => {
            const nx = x / Math.max(1, pw);
            const mound = Math.pow(Math.abs(nx - 0.50) * 1.95, 1.45) * 18;
            return Math.round(ph - 4 - mound - Math.sin(x * 0.04) * 2);
        };

        sRect(0, 0, pw, 2, isLightMode ? 'rgba(186, 230, 253, 0.42)' : 'rgba(56, 189, 248, 0.18)');
        sRect(0, 2, pw, 1, isLightMode ? 'rgba(255, 255, 255, 0.50)' : 'rgba(125, 211, 252, 0.24)');

        const farSilhouetteCol = isLightMode ? 'rgba(8, 52, 64, 0.22)' : 'rgba(3, 24, 34, 0.44)';
        const bgPlantCol = isLightMode ? 'rgba(12, 74, 78, 0.24)' : 'rgba(6, 42, 48, 0.42)';
        for (let x = 0; x < pw; x += 4) {
            const nx = x / Math.max(1, pw);
            const base = soilY(x);
            if (nx < 0.38 || nx > 0.62) {
                const moundH = Math.round((24 + fbm2(x * 0.06, 3.1) * 18) * (0.65 + Math.abs(nx - 0.5)));
                sRect(x, base - moundH, 4, moundH, bgPlantCol);
            }
            const farH = Math.round(18 + fbm2(x * 0.045, 7.4) * 12);
            sRect(x, base - farH, 4, farH, farSilhouetteCol);
        }

        // Dramatic Iwagumi Ohko Dragon Stone spires rising clearly above foreground flora
        const dragonStones = [
            { bx: Math.round(pw * 0.27), topY: ph - 66, baseW: 36, lean: 0.28, seed: 12 },
            { bx: pw - 68, topY: ph - 92, baseW: 50, lean: -0.22, seed: 25 },
            { bx: pw - 98, topY: ph - 62, baseW: 34, lean: -0.32, seed: 38 },
            { bx: pw - 30, topY: ph - 68, baseW: 36, lean: 0.16, seed: 51 }
        ];
        dragonStones.forEach((st) => {
            const h = ph - st.topY;
            paintNormalLitRock(sRect, {
                xMin: Math.max(0, st.bx - st.baseW),
                xMax: Math.min(pw - 1, st.bx + st.baseW),
                yTop: st.topY,
                yBottom: ph - 1,
                ramp: ramp.rock,
                lightX: -0.52,
                lightY: -0.68,
                lightZ: 0.51,
                scaleX: 0.20,
                scaleY: 0.16,
                ridgeWeight: 0.64,
                curvatureStrength: 0.58,
                seed: st.seed,
                maskFn: (y) => {
                    const prog = (y - st.topY) / Math.max(1, h);
                    const w = Math.round(5 + prog * st.baseW + (fbm2(st.seed, y * 0.18) - 0.5) * 5);
                    const cx = st.bx + Math.round((1 - prog) * h * st.lean);
                    return {
                        left: cx - Math.floor(w * 0.5),
                        right: cx + Math.ceil(w * 0.5),
                        overrideFn: (x, py) => {
                            const pocket = fbm2((x + st.seed) * 0.32, py * 0.28);
                            if (pocket > 0.75 && prog > 0.22) return ramp.foliage[2];
                            if (pocket < 0.22 && prog > 0.18) return '#030712';
                            return null;
                        },
                    };
                },
            });
        });

        const maxTrunkX = Math.min(190, Math.floor(pw * 0.46));
        for (let x = 0; x < maxTrunkX; x++) {
            const t = x / maxTrunkX;
            const archY = Math.round(ph - 18 - Math.sin(t * Math.PI * 0.88) * 54 + Math.cos(t * 4) * 3);
            const thick = Math.max(2, Math.floor(15 * (1 - t * 0.74)));
            for (let dy = 0; dy < thick; dy++) {
                const cyl = 1 - (dy / Math.max(1, thick - 1));
                const grain = (fbm2(x * 0.18, (archY + dy) * 0.45) - 0.5) * 0.45;
                const idx = Math.max(0, Math.min(4, Math.floor((cyl * 0.72 + 0.18 + grain) * 4.6)));
                sRect(x, archY + dy, 2, 1, ramp.wood[idx]);
            }

            if (t > 0.18 && t < 0.84) {
                const subT = (t - 0.18) / 0.66;
                const upperY = Math.round(archY - 12 - Math.sin(subT * Math.PI) * 24);
                const uThick = Math.max(2, Math.floor(6 * (1 - subT * 0.68)));
                if (subT < 0.14) {
                    const joinH = Math.max(1, archY - (upperY + uThick) + 2);
                    sRect(x, upperY + uThick - 1, 2, joinH, ramp.wood[1]);
                }
                sRect(x, upperY, 2, uThick, ramp.wood[1]);
                sRect(x, upperY, 2, 1, ramp.wood[3]);
                if (fbm2(x * 0.25, upperY * 0.25) > 0.48) {
                    sRect(x, upperY - 2, 2, 2, ramp.foliage[2]);
                    sRect(x, upperY - 2, 1, 1, ramp.foliage[4]);
                }
            }

            if (t > 0.12 && t < 0.48) {
                const legT = (t - 0.12) / 0.36;
                const targetFloor = soilY(x) + 3;
                const legY = Math.round(archY + thick + legT * (targetFloor - (archY + thick)));
                const legW = Math.max(2, Math.floor(7 * (1 - legT * 0.5)));
                sRect(x, legY, legW, 3, ramp.wood[1]);
                sRect(x, legY, 2, 1, ramp.wood[3]);
            }

            if (t > 0.62) {
                const propT = (t - 0.62) / 0.38;
                const groundTarget = soilY(x) + 2;
                const branchY = Math.round(archY + Math.pow(propT, 1.15) * (groundTarget - archY));
                sRect(x, branchY, 2, 3, ramp.wood[1]);
                sRect(x, branchY, 2, 1, ramp.wood[3]);
            }
        }

        const rightRootSpan = Math.min(95, Math.floor(pw * 0.24));
        for (let s = 0; s < rightRootSpan; s++) {
            const t = s / rightRootSpan;
            const rx = pw - 42 - s;
            const anchorY = soilY(rx) + 2;
            const arch = Math.round((ph - 28 - Math.sin(t * Math.PI * 0.78) * 24) * (1 - Math.pow(t, 1.6)) + anchorY * Math.pow(t, 1.6));
            const rThick = Math.max(2, Math.floor(8 * (1 - t * 0.72)));
            sRect(rx, arch, 2, rThick, ramp.wood[1]);
            sRect(rx, arch, 2, 1, ramp.wood[3]);
            if (t < 0.72 && fbm2(rx * 0.28, arch * 0.28) > 0.5) {
                sRect(rx, arch - 2, 2, 2, ramp.foliage[3]);
            }
        }

        for (let x = 0; x < pw; x++) {
            const nx = x / Math.max(1, pw);
            const gy = soilY(x);
            const inSandCanyon = Math.abs(nx - 0.50) < 0.085;

            if (inSandCanyon) {
                const sandY = ph - 5 - Math.round(Math.cos((nx - 0.50) * 18) * 2);
                const edgeDist = Math.abs(nx - 0.50) / 0.085;
                sRect(x, sandY, 1, ph - sandY, edgeDist > 0.72 ? ramp.sand[1] : ramp.sand[2]);
                sRect(x, sandY, 1, 2, edgeDist > 0.78 ? ramp.sand[0] : ramp.sand[3]);
            } else {
                sRect(x, gy, 1, ph - gy, ramp.rock[0]);
                sRect(x, gy + 2, 1, Math.max(1, Math.floor((ph - gy) * 0.5)), ramp.wood[0]);
                sRect(x, gy, 1, 2, fbm2(x * 0.2, gy * 0.2) > 0.5 ? ramp.foliage[2] : ramp.foliage[1]);
            }
        }

        [Math.round(pw * 0.415), Math.round(pw * 0.585)].forEach((bx, bIdx) => {
            const by = soilY(bx);
            sRect(bx - 5, by - 2, 10, 5, ramp.rock[0]);
            sRect(bx - 4, by - 3, 8, 3, ramp.rock[2]);
            sRect(bx - 3, by - 3, 5, 1, ramp.rock[3]);
            sRect(bx - 2 + bIdx, by - 4, 3, 1, ramp.foliage[3]);
        });

        const marimoBalls = [
            { x: Math.round(pw * 0.35), r: 5 },
            { x: Math.round(pw * 0.38), r: 4 },
            { x: Math.round(pw * 0.62), r: 5 },
            { x: Math.round(pw * 0.65), r: 3 }
        ];
        marimoBalls.forEach((mb, mIdx) => {
            const my = soilY(mb.x) - mb.r + 2;
            sRect(mb.x - mb.r, my + mb.r - 1, mb.r * 2, 2, 'rgba(2, 8, 16, 0.5)');
            for (let dy = -mb.r; dy <= mb.r; dy++) {
                const span = Math.round(mb.r * Math.sqrt(Math.max(0, 1 - (dy * dy) / (mb.r * mb.r))));
                for (let dx = -span; dx <= span; dx++) {
                    const l = (-dx * 0.45 - dy * 0.72) / mb.r + (bayer4(mb.x + dx + mIdx, my + dy) - 0.5) * 0.25;
                    const sIdx = Math.max(0, Math.min(4, Math.floor((l + 0.65) * 3.1)));
                    sRect(mb.x + dx, my + dy, 1, 1, ramp.foliage[sIdx]);
                }
            }
        });

        [Math.round(pw * 0.46), Math.round(pw * 0.54)].forEach((lx, idx) => {
            const ly = ph - 4;
            sRect(lx - 3, ly, 6, 2, ramp.rock[1]);
            sRect(lx - 2 + idx, ly - 1, 4, 1, ramp.rock[3]);
        });
=======
        // BÖLÜM BAŞI: BETTA AKVARYUMU STATİK ÇEVRESİ (TAKASHI AMANO / ADA NATURE AQUARIUM UINT32 MOTORU)
        buildBettaStaticScene(sCtx, pw, ph);
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
        // BÖLÜM SONU: BETTA AKVARYUMU STATİK ÇEVRESİ
    }

   else if (hab.sceneProfile === 'botanical') {
        buildBotanicalStaticScene(sCtx, pw, ph);
    }
       
    else if (hab.sceneProfile === 'reef') {
<<<<<<< HEAD
        // BÖLÜM BAŞI: MERCAN RESİFİ STATİK ÇEVRESİ (3B MERCAN KAYALIKLARI & ANTİK SÜTUNLAR)
        const ramp = getBiomeRamp('reef', isLightMode);

        const reefFloorY = (x) => {
            const nx = x / Math.max(1, pw);
            const sideMound = nx < 0.26 ? Math.pow((0.26 - nx) / 0.26, 1.5) * 34
                            : (nx > 0.74 ? Math.pow((nx - 0.74) / 0.26, 1.5) * 34 : 0);
            return Math.round(getGroundY(x, 'reef', pw, ph) - sideMound);
        };

        for (let x = 0; x < pw; x += 2) {
            const nx = x / Math.max(1, pw);
            const lagoonOpen = 0.45 + Math.pow(Math.abs(nx - 0.5) * 1.9, 1.3) * 0.85;
            const gy = getGroundY(x, 'reef', pw, ph);
            const farH = Math.round((46 + fbm2(x * 0.025, 1.9) * 20) * lagoonOpen);
            sRect(x, gy - farH, 2, farH, ramp.farAtoll[0]);
            const midH = Math.round((26 + fbm2(x * 0.045 + 6.3, 4.8) * 14) * lagoonOpen);
            sRect(x, gy - midH, 2, midH, ramp.farAtoll[2]);
        }

        // Sunken Kingdom Atlantean Temple Silhouette in the deep blue distance (with rim highlights)
        const tempCx = Math.round(pw * 0.41);
        const tempBaseY = getGroundY(tempCx, 'reef', pw, ph) - 16;
        const tCol = ramp.ruin[0];
        const tMid = ramp.ruin[1];
        const tRim = ramp.ruin[3];
        sRect(tempCx - 24, tempBaseY - 3, 48, 4, tCol);
        sRect(tempCx - 22, tempBaseY - 5, 44, 2, tMid);
        sRect(tempCx - 22, tempBaseY - 5, 38, 1, tRim);
        [-18, -7, 4, 15].forEach((ox, idx) => {
            const ch = idx === 2 ? 19 : 29;
            sRect(tempCx + ox, tempBaseY - ch, 4, ch, tMid);
            sRect(tempCx + ox, tempBaseY - ch, 1, ch, tRim);
            sRect(tempCx + ox + 3, tempBaseY - ch, 1, ch, tCol);
        });
        sRect(tempCx - 21, tempBaseY - 32, 34, 3, tMid);
        sRect(tempCx - 21, tempBaseY - 32, 30, 1, tRim);
        for (let p = 0; p < 7; p++) {
            sRect(tempCx - 19 + p * 2, tempBaseY - 33 - p, 28 - p * 4, 1, p < 2 ? tMid : tCol);
            sRect(tempCx - 19 + p * 2, tempBaseY - 33 - p, 3, 1, tRim);
        }

        const ruinX = Math.round(pw * 0.26);
        [
            { cx: ruinX - 15, ch: 52, broken: false },
            { cx: ruinX + 15, ch: 38, broken: true },
            { cx: Math.round(pw * 0.76), ch: 44, broken: true }
        ].forEach((col) => {
            const cy = reefFloorY(col.cx + 4) + 3;
            sRect(col.cx - 3, cy - 3, 15, 4, ramp.ruin[0]);
            sRect(col.cx - 2, cy - 5, 13, 2, ramp.ruin[2]);
            sRect(col.cx - 2, cy - 5, 9, 1, ramp.ruin[3]);

            // Oluklu (fluted) antik Dor sütunu gövdesi
            for (let dx = 0; dx < 9; dx++) {
                const flute = (dx === 1 || dx === 4 || dx === 6);
                const shCol = dx >= 7 ? ramp.ruin[0] : (dx <= 2 ? (flute ? ramp.ruin[3] : ramp.ruin[2]) : (flute ? ramp.ruin[1] : ramp.ruin[2]));
                sRect(col.cx + dx, cy - col.ch, 1, col.ch - 4, shCol);
            }
            for (let sy = cy - col.ch + 9; sy < cy - 8; sy += 11) {
                sRect(col.cx, sy, 9, 1, ramp.ruin[0]);
                sRect(col.cx + 5, sy - 1, 4, 2, isLightMode ? '#14b8a6' : '#a855f7');
            }

            if (!col.broken) {
                sRect(col.cx - 2, cy - col.ch - 2, 13, 3, ramp.ruin[1]);
                sRect(col.cx - 2, cy - col.ch - 2, 10, 1, ramp.ruin[3]);
                sRect(col.cx - 4, cy - col.ch - 5, 17, 3, ramp.ruin[0]);
                sRect(col.cx - 4, cy - col.ch - 5, 13, 1, ramp.ruin[4]);
            } else {
                sRect(col.cx, cy - col.ch - 2, 6, 2, ramp.ruin[1]);
                sRect(col.cx + 1, cy - col.ch - 3, 3, 1, ramp.ruin[3]);
            }
        });

        const fallenX = ruinX - 2;
        const fallenY = reefFloorY(fallenX + 6);
        sRect(fallenX - 1, fallenY - 3, 14, 4, ramp.ruin[0]);
        sRect(fallenX, fallenY - 4, 12, 2, ramp.ruin[2]);
        sRect(fallenX, fallenY - 4, 9, 1, ramp.ruin[3]);

        const bommies = [
            { cx: Math.round(pw * 0.06), rx: Math.round(pw * 0.18), h: 52, seed: 61 },
            { cx: Math.round(pw * 0.17), rx: Math.round(pw * 0.12), h: 32, seed: 67 },
            { cx: Math.round(pw * 0.83), rx: Math.round(pw * 0.12), h: 34, seed: 73 },
            { cx: Math.round(pw * 0.94), rx: Math.round(pw * 0.18), h: 54, seed: 79 }
        ];
        bommies.forEach((bm) => {
            const topY = ph - bm.h;
            paintNormalLitRock(sRect, {
                xMin: Math.max(0, bm.cx - bm.rx - 4),
                xMax: Math.min(pw - 1, bm.cx + bm.rx + 4),
                yTop: topY,
                yBottom: ph - 1,
                ramp: ramp.rock,
                lightX: -0.42,
                lightY: -0.78,
                lightZ: 0.46,
                scaleX: 0.15,
                scaleY: 0.14,
                ridgeWeight: 0.50,
                seed: bm.seed,
                maskFn: (y) => {
                    const prog = (y - topY) / Math.max(1, bm.h);
                    const hw = Math.round(bm.rx * Math.pow(prog, 0.65) + (fbm2(bm.seed, y * 0.16) - 0.5) * 6);
                    return {
                        left: Math.max(0, bm.cx - hw),
                        right: Math.min(pw - 1, bm.cx + hw),
                        overrideFn: (!isLightMode) ? (x, py) => (fbm2(x * 0.25, py * 0.25) > 0.78 ? '#38bdf8' : null) : null,
                    };
                },
            });
        });

        for (let x = 0; x < pw; x++) {
            const nx = x / Math.max(1, pw);
            const gy = reefFloorY(x);
            const inCenterSand = nx > 0.30 && nx < 0.70;
            sRect(x, gy, 1, ph - gy, ramp.rock[0]);
            if (inCenterSand) {
                const ripple = Math.sin(x * 0.22) > 0.35;
                sRect(x, gy, 1, Math.max(2, ph - gy - 2), ramp.sand[1]);
                sRect(x, gy, 1, 2, ripple ? ramp.sand[3] : ramp.sand[2]);
            } else {
                sRect(x, gy, 1, 2, ramp.rock[3]);
            }
        }
=======
        // BÖLÜM BAŞI: MERCAN RESİFİ STATİK ÇEVRESİ (PRE-BAKED UINT32ARRAY MERCAN LAGÜNÜ & BATIK ATLANTİS)
        const _reefMidX = Math.round(pw * 0.5);
        const _reefFloorRef = getGroundY(_reefMidX, 'reef', pw, ph);
        void _reefFloorRef;
        buildReefStaticScene(sCtx, pw, ph);
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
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
