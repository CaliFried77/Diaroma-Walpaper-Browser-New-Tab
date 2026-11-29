import { flora, pw, ph } from './07-habitat-state.js';
import { getArcticLedges } from './arctic-geometry.js';
import { getGroundY } from './habitat-geometry.js';
import { getBotanicalLandmarks, getBotanicalWisteriaAnchors } from './botanical-diorama.js';

/* HABITAT FLORA GENERATOR — creates habitat-specific plant and scenery data. */

// ============================================================================
// BÖLÜM BAŞI: BİYOMA GÖRE FLORA YERLEŞİMİ
// Yalnızca bitki verisini üretir; çizim davranışı habitat-flora-renderer.js içindedir.
// ============================================================================

function canPlaceLily(placedLilies, lx, ly, r, padMarginX = 7, padMarginY = 5) {
    for (let i = 0; i < placedLilies.length; i++) {
        const p = placedLilies[i];
        if (
            Math.abs(lx - p.x) < (r + p.r + padMarginX) &&
            Math.abs(ly - p.y) < (Math.ceil((r + p.r) * 0.6) + padMarginY)
        ) {
            return false;
        }
    }
    return true;
}

export function populateHabitatFlora(hab) {
if (hab.sceneProfile === 'meadow') {
        // BÖLÜM BAŞI: ÇAYIR BAŞLANGIÇ FLORASI (100% ZEMİNE KÖKLÜ, KÜMELİ & DOĞAL TONLU)
        // Büyük arılık pavyonu (0.742..0.940) ve sınır taşı temeli (0.200..0.245) temiz bırakılır
        const isBlockedBase = (nx) => (nx > 0.742 && nx < 0.940) || (nx > 0.200 && nx < 0.245);

        // 1. Küçük yosunlu dere taşları (zemin kenarına gömülü)
        [0.06, 0.16, 0.36, 0.50, 0.65, 0.955].forEach((pos, idx) => {
            const sx = Math.round(pw * pos + (Math.random() - 0.5) * 6);
            const sgy = getGroundY(sx, 'meadow', pw, ph);
            flora.push({
                type: 'meadow_stone',
                x: sx,
                baseY: sgy + 1,
                rx: 3 + (idx % 3),
                ry: 2 + (idx % 2),
                hasMoss: idx % 2 === 0
            });
        });

        // 2. Ağaç kökleri, kayalar ve sunak dibine yuvalanmış orman eğrelti otları
        [0.08, 0.14, 0.205, 0.248, 0.705, 0.745, 0.785, 0.925].forEach((pos, idx) => {
            const fx = Math.round(pw * pos + (Math.random() - 0.5) * 4);
            flora.push({
                type: 'meadow_fern',
                x: fx,
                baseY: getGroundY(fx, 'meadow', pw, ph) + 1,
                h: 7 + (idx % 3) * 2,
                dir: idx % 2 === 0 ? 1 : -1,
                phase: Math.random() * Math.PI * 2
            });
        });

        // 3. Sürekli doğal çayır çimi & yonca halısı (yapı temellerini temiz bırakır)
        for (let tx = 6; tx < pw - 6; tx += 4 + Math.floor(Math.random() * 3)) {
            const tnx = tx / Math.max(1, pw);
            if (isBlockedBase(tnx)) continue;
            const tgy = getGroundY(tx, 'meadow', pw, ph);
            flora.push({
                type: 'meadow_tuft',
                x: tx,
                baseY: tgy + 1,
                h: 4 + Math.floor(Math.random() * 5),
                hasClover: Math.random() < 0.28,
                cloverCol: Math.random() < 0.62 ? '#dcd7c4' : '#b88f96',
                phase: Math.random() * Math.PI * 2
            });
        }

        // 4. Doğal kır çiçeği kümeleri (konfeti gibi saçılmak yerine organik öbekler halinde!)
        const meadowPatches = [
            { center: 0.12, span: 0.045, count: 5, palette: ['daisy', 'buttercup'] },
            { center: 0.32, span: 0.055, count: 6, palette: ['lavender', 'daisy', 'poppy'] },
            { center: 0.43, span: 0.045, count: 5, palette: ['daisy', 'buttercup', 'lavender'] },
            { center: 0.57, span: 0.055, count: 6, palette: ['buttercup', 'poppy', 'daisy'] },
            { center: 0.67, span: 0.050, count: 6, palette: ['lavender', 'daisy', 'buttercup'] },
            { center: 0.93, span: 0.040, count: 4, palette: ['daisy', 'lavender'] },
        ];
        meadowPatches.forEach((patch, pIdx) => {
            for (let i = 0; i < patch.count; i++) {
                const offset = ((i / Math.max(1, patch.count - 1)) - 0.5) * 2 * patch.span;
                const nx = Math.max(0.03, Math.min(0.97, patch.center + offset + (Math.random() - 0.5) * 0.012));
                if (isBlockedBase(nx)) continue;
                const x = Math.round(pw * nx);
                const baseY = getGroundY(x, 'meadow', pw, ph) + 1;
                const roll = Math.random();

                if (roll < 0.14 && (pIdx === 1 || pIdx === 4)) {
                    flora.push({
                        type: 'sunflower',
                        x,
                        baseY,
                        h: 18 + Math.floor(Math.random() * 7),
                        headR: 3,
                        phase: Math.random() * Math.PI * 2
                    });
                } else if (roll < 0.34) {
                    flora.push({
                        type: 'foxglove',
                        x,
                        baseY,
                        h: 15 + Math.floor(Math.random() * 8),
                        hue: Math.random() < 0.55 ? '#9684ad' : '#b8828c',
                        phase: Math.random() * Math.PI * 2
                    });
                } else {
                    const kind = patch.palette[Math.floor(Math.random() * patch.palette.length)];
                    flora.push({
                        type: 'meadow',
                        x,
                        baseY,
                        h: 9 + Math.floor(Math.random() * 9),
                        hasBloom: Math.random() < 0.88,
                        kind,
                        phase: Math.random() * Math.PI * 2
                    });
                }
            }
        });

        // BÖLÜM SONU: ÇAYIR BAŞLANGIÇ FLORASI
   } else if (hab.sceneProfile === 'betta-aquarium') {
        // BÖLÜM BAŞI: BETTA AKVARYUMU BAŞLANGIÇ FLORASI
        const soilY = (x) => {
            const nx = x / Math.max(1, pw);
            if (Math.abs(nx - 0.50) < 0.085) {
                return ph - 5 - Math.round(Math.cos((nx - 0.50) * 18) * 2);
            }
            const mound = Math.pow(Math.abs(nx - 0.50) * 1.95, 1.45) * 18;
            return Math.round(ph - 4 - mound - Math.sin(x * 0.04) * 2);
        };

        for (let cx = 10; cx < pw - 10; cx += 6 + Math.floor(Math.random() * 4)) {
            const cnx = cx / Math.max(1, pw);
            if (Math.abs(cnx - 0.50) < 0.095) continue;
            flora.push({
                type: 'carpet_tuft',
                x: cx,
                baseY: soilY(cx) + 1,
                w: 3 + Math.floor(Math.random() * 3),
                h: 3 + Math.floor(Math.random() * 3),
                phase: Math.random() * Math.PI * 2
            });
        }

        for (let x = 10; x < pw - 10; x += 8 + Math.floor(Math.random() * 5)) {
            const nx = x / Math.max(1, pw);
            const inCenterPath = nx > 0.41 && nx < 0.59;
            if (inCenterPath) continue;
            if (Math.abs(x - Math.min(Math.round(pw * 0.69), pw - 142)) < 22) continue;

            const baseY = soilY(x) + 1;
            const moundScale = 0.72 + Math.pow(Math.abs(nx - 0.5) * 1.9, 1.2) * 0.52;
            const kindRoll = Math.random();

            if (kindRoll < 0.34) {
                flora.push({
                    type: 'hornwort',
                    x,
                    baseY,
                    h: (42 + Math.random() * 52) * moundScale,
                    whorlSpan: 4 + Math.floor(Math.random() * 3),
                    glowCol: Math.random() < 0.5 ? '#34d399' : '#2dd4bf',
                    phase: Math.random() * Math.PI * 2
                });
            } else if (kindRoll < 0.62) {
                flora.push({
                    type: 'ludwigia',
                    x,
                    baseY,
                    h: (32 + Math.random() * 44) * moundScale,
                    phase: Math.random() * Math.PI * 2
                });
            } else if (kindRoll < 0.84) {
                flora.push({
                    type: 'val',
                    x,
                    baseY,
                    h: (36 + Math.random() * 48) * moundScale,
                    phase: Math.random() * Math.PI * 2
                });
            } else {
                flora.push({
                    type: 'amazon_sword',
                    x,
                    baseY,
                    h: (28 + Math.random() * 30) * moundScale,
                    phase: Math.random() * Math.PI * 2
                });
            }
        }
        for (let fx = 44; fx < pw - 14; fx += 18 + Math.floor(Math.random() * 14)) {
            flora.push({
                type: 'pistia',
                x: fx,
                rootLen: 12 + Math.random() * 18,
                phase: Math.random() * Math.PI * 2
            });
        }
        for (let i = 0; i < 48; i++) {
            const px = 8 + Math.random() * (pw - 16);
            const nx = px / Math.max(1, pw);
            const inSand = Math.abs(nx - 0.50) < 0.085;
            const py = soilY(px) + Math.floor(Math.random() * 3);
            flora.push({
                type: 'pebble',
                x: px,
                y: py,
                w: 2 + Math.floor(Math.random() * 4),
                h: 1 + Math.floor(Math.random() * 2),
                shade: inSand ? ['#94a3b8', '#64748b'][i % 2] : ['#0f293a', '#16384c', '#1e4959', '#091d2b'][i % 4]
            });
        }

        // BÖLÜM SONU: BETTA AKVARYUMU BAŞLANGIÇ FLORASI
        
    } else if (hab.sceneProfile === 'wetland') {
        // BÖLÜM BAŞI: SULAK ALAN BAŞLANGIÇ FLORASI
        const reach = Math.min(145, Math.round(pw * 0.26));
        const willowZones = [
            { startX: 6, endX: reach - 4, isLeft: true },
            { startX: pw - reach + 4, endX: pw - 6, isLeft: false }
        ];
        willowZones.forEach(zone => {
            for (let x = zone.startX; x <= zone.endX; x += 5 + Math.floor(Math.random() * 4)) {
                const t = zone.isLeft ? (x / reach) : ((pw - x) / reach);
                const branchY = Math.round(6 + Math.pow(t, 1.2) * 14 + Math.sin(x * 0.08) * 1.5);
                const len = Math.round((1 - t * 0.55) * 48 + 14 + Math.random() * 14);
                flora.push({
                    type: 'willow_frond',
                    x: Math.round(x),
                    startY: branchY,
                    len,
                    phase: Math.random() * Math.PI * 2
                });
            }
        });

        for (let x = 6; x < pw - 6; x += 6 + Math.floor(Math.random() * 5)) {
            const nx = x / Math.max(1, pw);
            const inLeftBank = nx < 0.34;
            const inRightBank = nx > 0.66;
            const inMidIsland = (nx > 0.41 && nx < 0.48) || (nx > 0.55 && nx < 0.61);

            if (!inLeftBank && !inRightBank && !inMidIsland) continue;
            if (x > 10 && x < 64) continue;
            if (Math.abs(x - (pw - 74)) < 16) continue;

            const baseY = inMidIsland
                ? Math.round(ph - 22 + Math.sin(x * 0.2) * 2)
                : getGroundY(x, 'wetland', pw, ph) + Math.round((Math.random() - 0.5) * 3);

            const edgeScale = (nx < 0.16 || nx > 0.84) ? 1.22 : (inMidIsland ? 0.78 : 1.0);
            const r = Math.random();

            if (r < 0.42) {
                const h = Math.round((46 + Math.random() * 56) * edgeScale);
                flora.push({
                    type: 'reed',
                    x,
                    baseY,
                    h,
                    hasCat: Math.random() < 0.78,
                    tilt: (Math.random() - 0.5) * 0.10,
                    phase: Math.random() * Math.PI * 2
                });
            } else if (r < 0.65) {
                flora.push({
                    type: 'iris',
                    x,
                    baseY,
                    h: Math.round((30 + Math.random() * 32) * edgeScale),
                    col: Math.random() < 0.6 ? '#facc15' : '#c084fc',
                    phase: Math.random() * Math.PI * 2
                });
            } else if (r < 0.82) {
                flora.push({
                    type: 'loosestrife',
                    x,
                    baseY,
                    h: Math.round((32 + Math.random() * 34) * edgeScale),
                    hue: Math.random() < 0.5 ? '#e879f9' : '#f472b6',
                    phase: Math.random() * Math.PI * 2
                });
            } else {
                flora.push({
                    type: 'papyrus',
                    x,
                    baseY,
                    h: Math.round((34 + Math.random() * 38) * edgeScale),
                    phase: Math.random() * Math.PI * 2
                });
            }
        }

        const placedLilies = [];
        const isWetlandWaterClear = (lx, ly, r) => {
            if (lx < 68 || lx > pw - 68 || Math.abs(lx - (pw - 74)) < 18) return false;
            const ry = Math.ceil(r * 0.55);
            // Avoid overlapping mid-water mossy islands or right bank snag
            if (Math.abs(lx - Math.round(pw * 0.44)) < 25 + r && Math.abs(ly - (ph - 21)) < 9 + ry) return false;
            if (Math.abs(lx - Math.round(pw * 0.58)) < 22 + r && Math.abs(ly - (ph - 25)) < 8 + ry) return false;
            if (Math.abs(lx - Math.round(pw * 0.66)) < 18 + r && ly > ph - 26) return false;
            const nx = lx / Math.max(1, pw);
            if ((nx <= 0.37 || nx >= 0.63) && ly > getGroundY(lx, 'wetland', pw, ph) - ry - 4) return false;
            return true;
        };

        const wetlandLilyZones = [
            { xStart: 0.18, xEnd: 0.37, minY: ph - 45, maxYFn: (lx, r) => Math.min(ph - 16, getGroundY(lx, 'wetland', pw, ph) - Math.ceil(r * 0.55) - 5), target: 3, minR: 4, maxR: 6 },
            { xStart: 0.49, xEnd: 0.54, minY: ph - 45, maxYFn: () => ph - 30, target: 1, minR: 4, maxR: 5 },
            { xStart: 0.38, xEnd: 0.62, minY: ph - 14, maxYFn: () => ph - 6, target: 3, minR: 6, maxR: 8 },
            { xStart: 0.64, xEnd: 0.80, minY: ph - 45, maxYFn: (lx, r) => Math.min(ph - 20, getGroundY(lx, 'wetland', pw, ph) - Math.ceil(r * 0.55) - 6), target: 3, minR: 4, maxR: 6 }
        ];

        wetlandLilyZones.forEach(zone => {
            let count = 0;
            for (let attempt = 0; attempt < 32 && count < zone.target; attempt++) {
                const r = zone.minR + Math.floor(Math.random() * (zone.maxR - zone.minR + 1));
                const lx = Math.round(pw * (zone.xStart + Math.random() * (zone.xEnd - zone.xStart)));
                const maxY = zone.maxYFn(lx, r);
                if (zone.minY >= maxY - 1) continue;
                const ly = Math.round(zone.minY + Math.random() * (maxY - zone.minY));
                if (!isWetlandWaterClear(lx, ly, r)) continue;
                if (!canPlaceLily(placedLilies, lx, ly, r, 7, 5)) continue;
                placedLilies.push({ x: lx, y: ly, r });
                count++;
            }
        });

        placedLilies.sort((a, b) => a.y - b.y);
        placedLilies.forEach((pad, idx) => {
            flora.push({
                type: 'lily',
                x: pad.x,
                y: pad.y,
                r: pad.r,
                notchDir: idx % 2 === 0 ? 1 : -1,
                flower: idx % 2 === 0,
                flowerCol: ['#fde047', '#f472b6', '#f8fafc'][idx % 3],
                phase: Math.random() * Math.PI * 2
            });
        });

        // BÖLÜM SONU: SULAK ALAN BAŞLANGIÇ FLORASI
        
   } else if (hab.sceneProfile === 'botanical') {
        // BÖLÜM BAŞI: BOTANİK BAHÇE BAŞLANGIÇ FLORASI (SOL SALKIM AĞACI + DÜZ TERAS KÖKLÜ)
        const lm = getBotanicalLandmarks(pw, ph);
        const wAnchors = getBotanicalWisteriaAnchors(pw, ph);
        wAnchors.forEach(a => {
            flora.push({
                type: 'wisteria_cluster',
                x: a.x,
                branchY: a.branchY,
                len: a.len,
                hue: a.hue,
                phase: a.phase
            });
        });

        for (let x = 14; x < pw - 14; x += 7 + Math.floor(Math.random() * 5)) {
            const nx = x / Math.max(1, pw);
            // Keep Conservatory portal, Sun-Bench Cat, Robin Birdbath, Fountain, Lamp Post, Cherry & Rose Arch clean!
            if (Math.abs(nx - 0.49) < 0.06) continue;
            if (Math.abs(x - lm.catX) < 25) continue;
            if (Math.abs(x - lm.robinX) < 16) continue;
            if (Math.abs(x - lm.fountainX) < 22) continue;
            if (Math.abs(x - lm.lampPostX) < 10) continue;
            if (Math.abs(x - lm.cherryX) < 10) continue;
            if (Math.abs(x - (lm.archLeftX + 3)) < 8 || Math.abs(x - (lm.archRightX + 3)) < 8) continue;

            const baseY = getGroundY(x, 'botanical', pw, ph);
            const r = Math.random();

            if (r < 0.24 && (nx < 0.40 || nx > 0.60)) {
                flora.push({
                    type: 'buddleia',
                    x,
                    baseY,
                    h: 19 + Math.random() * 14,
                    hue: ['#b886cc', '#dcbae8', '#925ca6', '#a474c4'][Math.floor(Math.random() * 4)],
                    tilt: (nx < 0.5 ? 1 : -1) * (0.10 + Math.random() * 0.12),
                    phase: Math.random() * Math.PI * 2
                });
            } else if (r < 0.42 && (nx < 0.38 || nx > 0.62)) {
                flora.push({
                    type: 'hydrangea',
                    x,
                    baseY,
                    r: 5 + Math.floor(Math.random() * 3),
                    hue: ['#7ca6d8', '#b886cc', '#cf7b93'][Math.floor(Math.random() * 3)],
                    phase: Math.random() * Math.PI * 2
                });
            } else if (r < 0.62) {
                flora.push({
                    type: 'botanical_rose',
                    x,
                    baseY,
                    h: 9 + Math.floor(Math.random() * 4),
                    variant: Math.floor(Math.random() * 3),
                    phase: Math.random() * Math.PI * 2
                });
            } else if (r < 0.74) {
                flora.push({
                    type: 'fern',
                    x,
                    baseY,
                    h: 13 + Math.random() * 14,
                    dir: Math.random() < 0.5 ? 1 : -1,
                    phase: Math.random() * Math.PI * 2
                });
            } else if (r < 0.86) {
                flora.push({
                    type: 'foxglove',
                    x,
                    baseY,
                    h: 20 + Math.random() * 18,
                    hue: Math.random() < 0.5 ? '#cf7b93' : '#925ca6',
                    phase: Math.random() * Math.PI * 2
                });
            } else {
                flora.push({
                    type: 'glow_mushroom',
                    x,
                    baseY,
                    h: 3 + Math.random() * 2.5,
                    capR: 2,
                    col: Math.random() < 0.5 ? '#c77f63' : '#946ca8',
                    phase: Math.random() * Math.PI * 2
                });
            }
        }

        // BÖLÜM SONU: BOTANİK BAHÇE BAŞLANGIÇ FLORASI
        
    } else if (hab.sceneProfile === 'reef') {
        // BÖLÜM BAŞI: MERCAN RESİFİ BAŞLANGIÇ FLORASI
        const ruinX = Math.round(pw * 0.26);
        const clamX = Math.floor(pw * 0.72);
        const rightColX = Math.round(pw * 0.76);

        for (let x = 10; x < pw - 10; x += 9 + Math.floor(Math.random() * 6)) {
            if (Math.abs(x - clamX) < 14) continue;
            if (Math.abs(x - (ruinX - 11)) < 7 || Math.abs(x - (ruinX + 19)) < 7 || Math.abs(x - (rightColX + 4)) < 7) continue;

            const nx = x / Math.max(1, pw);
            const sideMound = nx < 0.26 ? Math.pow((0.26 - nx) / 0.26, 1.5) * 34
                            : (nx > 0.74 ? Math.pow((nx - 0.74) / 0.26, 1.5) * 34 : 0);
            const baseY = Math.round(getGroundY(x, 'reef', pw, ph) - sideMound);
            const r = Math.random();
            const hue = [285, 325, 190, 165, 45][Math.floor(Math.random() * 5)];

            if ((nx < 0.24 || nx > 0.76) && r < 0.38) {
                flora.push({
                    type: 'kelp',
                    x,
                    baseY,
                    h: 48 + Math.random() * 54,
                    phase: Math.random() * Math.PI * 2
                });
            } else if (r < 0.25) {
                flora.push({
                    type: 'staghorn_coral',
                    x,
                    baseY,
                    h: 16 + Math.random() * 18,
                    hue,
                    phase: Math.random() * Math.PI * 2
                });
            } else if (r < 0.45) {
                flora.push({
                    type: 'brain_coral',
                    x,
                    baseY,
                    r: 6 + Math.floor(Math.random() * 5),
                    hue,
                    phase: Math.random() * Math.PI * 2
                });
            } else if (r < 0.65) {
                flora.push({
                    type: 'tube_sponge',
                    x,
                    baseY,
                    h: 15 + Math.random() * 20,
                    hue,
                    phase: Math.random() * Math.PI * 2
                });
            } else if (r < 0.82) {
                flora.push({
                    type: 'anemone',
                    x,
                    baseY,
                    h: 14 + Math.random() * 12,
                    hue,
                    phase: Math.random() * Math.PI * 2
                });
            } else {
                flora.push({
                    type: 'sea_fan',
                    x,
                    baseY,
                    h: 22 + Math.random() * 26,
                    hue,
                    phase: Math.random() * Math.PI * 2
                });
            }
        }

        // BÖLÜM SONU: MERCAN RESİFİ BAŞLANGIÇ FLORASI
        
    } else if (hab.sceneProfile === 'koi-pond') {
        // BÖLÜM BAŞI: KOİ GÖLETİ BAŞLANGIÇ FLORASI
        const mapleReach = Math.min(118, Math.round(pw * 0.26));
        for (let x = 8; x <= mapleReach - 4; x += 7 + Math.floor(Math.random() * 4)) {
            const t = x / mapleReach;
            const branchY = Math.round(6 + Math.pow(t, 1.2) * 14 + Math.sin(x * 0.09) * 1.5);
            const len = Math.round((1 - t * 0.55) * 22 + 8 + Math.random() * 8);
            flora.push({
                type: 'maple_bough',
                x: Math.round(x),
                branchY,
                len,
                col: ['#ef4444', '#dc2626', '#f97316', '#fb7185'][Math.floor(Math.random() * 4)],
                phase: Math.random() * Math.PI * 2
            });
        }

        const bambooStart = Math.max(pw - 54, Math.round(pw * 0.86));
        for (let x = bambooStart; x < pw - 6; x += 8 + Math.floor(Math.random() * 4)) {
            const baseY = getGroundY(x, 'koi-pond', pw, ph) - 2;
            flora.push({
                type: 'bamboo_stalk',
                x,
                baseY,
                h: Math.round(ph * 0.28 + Math.random() * (ph * 0.18)),
                lean: (Math.random() - 0.55) * 0.06,
                phase: Math.random() * Math.PI * 2
            });
        }

        for (let x = 10; x < pw * 0.28; x += 8 + Math.floor(Math.random() * 6)) {
            const baseY = getGroundY(x, 'koi-pond', pw, ph) - 1;
            if (Math.random() < 0.55) {
                flora.push({
                    type: 'iris',
                    x,
                    baseY,
                    h: 20 + Math.random() * 20,
                    col: Math.random() < 0.65 ? '#c084fc' : '#facc15',
                    phase: Math.random() * Math.PI * 2
                });
            } else {
                flora.push({
                    type: 'papyrus',
                    x,
                    baseY,
                    h: 22 + Math.random() * 24,
                    phase: Math.random() * Math.PI * 2
                });
            }
        }

        for (let i = 0; i < 8; i++) {
            flora.push({
                type: 'pebble',
                x: 24 + Math.random() * (pw - 48),
                y: 38 + Math.random() * (ph - 50),
                w: 4 + Math.floor(Math.random() * 4),
                h: 2 + Math.floor(Math.random() * 3),
                shade: ['#0f2d38', '#153a47', '#1d4854', '#0b222b'][i % 4]
            });
        }

        const placedKoiLilies = [];
        for (let i = 0; i < 12; i++) {
            for (let attempt = 0; attempt < 30; attempt++) {
                const r = 7 + Math.floor(Math.random() * 5);
                const ry = Math.ceil(r * 0.55);
                const minX = 32 + r;
                const maxX = Math.max(minX + 4, pw - 82 - r);
                const minY = 36 + ry;
                const maxY = Math.max(minY + 4, ph - 14 - ry);
                const lx = Math.round(minX + Math.random() * (maxX - minX));
                const ly = Math.round(minY + Math.random() * (maxY - minY));
                if (lx < 82 && ly > ph - 22 - r) continue;
                const nx = lx / Math.max(1, pw);
                if ((nx <= 0.28 || nx >= 0.70) && ly > getGroundY(lx, 'koi-pond', pw, ph) - ry - 5) continue;
                if (!canPlaceLily(placedKoiLilies, lx, ly, r, 8, 6)) continue;
                placedKoiLilies.push({ x: lx, y: ly, r });
                break;
            }
        }
        placedKoiLilies.sort((a, b) => a.y - b.y);
        placedKoiLilies.forEach((pad, idx) => {
            flora.push({
                type: 'lily',
                x: pad.x,
                y: pad.y,
                r: pad.r,
                notchDir: idx % 2 === 0 ? 1 : -1,
                flower: idx % 2 === 0,
                flowerCol: ['#f472b6', '#fdf2f8', '#fde68a'][idx % 3],
                phase: Math.random() * Math.PI * 2
            });
        });

        // BÖLÜM SONU: KOİ GÖLETİ BAŞLANGIÇ FLORASI
    } else if (hab.sceneProfile === 'rainforest') {
        // BÖLÜM BAŞI: YAĞMUR ORMANI BAŞLANGIÇ FLORASI (SIK ORMAN KIYISI, SARMAŞIKLAR & EPİFİTLER)
        const mouthX = Math.round(pw * 0.495);
        const mouthClearHalfW = Math.max(28, Math.round(pw * 0.068));
        for (let x = 8; x < pw - 8; x += 10 + Math.floor(Math.random() * 8)) {
            if (Math.abs(x - mouthX) < mouthClearHalfW) continue;
            const nx = x / Math.max(1, pw);
            // Keep Hero Venus flytrap (0.338), frog leaf (0.398), and morpho hibiscus (0.608) uncluttered!
            if (Math.abs(nx - 0.338) < 0.038 || Math.abs(nx - 0.398) < 0.032 || Math.abs(nx - 0.608) < 0.036) continue;

            const roll = Math.random();
            const isOcelotZone = nx > 0.12 && nx < 0.30;
            const scaleM = isOcelotZone ? 0.66 : 0.90;
            if (roll < 0.28) {
                flora.push({
                    type: 'tropical_leaf',
                    x,
                    h: Math.round((15 + Math.random() * 11) * scaleM),
                    dir: Math.random() < 0.5 ? -1 : 1,
                    hue: '#1d523f',
                    phase: Math.random() * Math.PI * 2
                });
            } else if (roll < 0.52) {
                flora.push({
                    type: 'jungle_fern',
                    x,
                    h: Math.round((13 + Math.random() * 10) * scaleM),
                    dir: Math.random() < 0.5 ? -1 : 1,
                    phase: Math.random() * Math.PI * 2
                });
            } else if (roll < 0.72) {
                flora.push({
                    type: 'bromeliad',
                    x,
                    h: Math.round((11 + Math.random() * 7) * scaleM),
                    hue: Math.random() < 0.5 ? '#e11d48' : '#ea580c',
                    phase: Math.random() * Math.PI * 2
                });
            } else if (roll < 0.87) {
                flora.push({
                    type: 'heliconia',
                    x,
                    h: Math.round((16 + Math.random() * 9) * scaleM),
                    dir: Math.random() < 0.5 ? -1 : 1,
                    hue: ['#e11d48', '#f97316', '#eab308'][Math.floor(Math.random() * 3)],
                    phase: Math.random() * Math.PI * 2
                });
            } else {
                flora.push({
                    type: 'orchid',
                    x,
                    h: Math.round((13 + Math.random() * 8) * scaleM),
                    hue: Math.random() < 0.5 ? '#d946ef' : '#f472b6',
                    phase: Math.random() * Math.PI * 2
                });
            }
        }

        // Epifitler sol Kapok ve sağ Cecropia/dev ağaçların GERÇEK dal kabuğu koordinatlarına oturtulur (sıfır havada epifit!)
        const branchForkSpecs = [
            { x: Math.round(pw * 0.095), y: Math.floor(ph * 0.36) + 27 },
            { x: Math.round(pw * 0.165), y: Math.floor(ph * 0.36) + 22 },
            { x: Math.round(pw * 0.778), y: Math.round(ph * 0.278) + 6 },
            { x: Math.round(pw * 0.916), y: Math.round(ph * 0.34) + 19 }
        ];
        branchForkSpecs.forEach((pt, i) => {
            flora.push({
                type: 'epiphyte',
                x: pt.x,
                y: pt.y,
                hue: ['#f472b6', '#e879f9', '#facc15'][i % 3],
                phase: i * 1.1
            });
        });

        // Üst kanopi örtüsünden doğal olarak sarkan gür orman sarmaşıkları (lianas)
        const vineXPositions = [
            pw * 0.04, pw * 0.11, pw * 0.21, pw * 0.36, pw * 0.63,
            pw * 0.76, pw * 0.88, pw * 0.96
        ];
        vineXPositions.forEach((vx, i) => {
            flora.push({
                type: 'canopy_vine',
                x: Math.round(vx),
                startY: 4 + (i % 3) * 3,
                len: 26 + (i % 3) * 12,
                phase: i * 0.9,
                hue: i % 2 === 0 ? '#1d523f' : '#30784a'
            });
        });

        const monsteraAnchors = [
            { x: 0.035, h: 24, dir: 1 },
            { x: 0.145, h: 21, dir: -1 },
            { x: 0.855, h: 22, dir: 1 },
            { x: 0.965, h: 25, dir: -1 }
        ];
        monsteraAnchors.forEach((plant, i) => {
            flora.push({
                type: 'monstera',
                x: Math.round(pw * plant.x),
                h: plant.h + Math.random() * 4,
                dir: plant.dir,
                hue: i % 2 === 0 ? '#1d523f' : '#123330',
                phase: i * 1.3
            });
        });

        // BÖLÜM SONU: YAĞMUR ORMANI BAŞLANGIÇ FLORASI
        
    } else if (hab.sceneProfile === 'arctic-tundra') {
        // BÖLÜM BAŞI: KUTUP TUNDURASI BAŞLANGIÇ FLORASI (SEYREK, DOĞAL & TÜM KARAKTER/YAPILARA TAM MESAFELİ)
        const ledges = getArcticLedges(pw, ph);
        ledges.forEach(l => {
            for (let x = l.x1 + 14; x < l.x2 - 14; x += 34 + Math.floor(Math.random() * 20)) {
                const nx = x / Math.max(1, pw);
                // Keep valley landmarks completely uncluttered (Lavvu/Snowman, Runestone, Frozen Lake, Caribou, Campfire/Hero Tree, Elves)
                if (l.id === 0 && (nx > 0.21 && nx < 0.77)) continue;
                // Keep Polar Bear & spruce clear on ledges[2]
                if (l.id === 2 && (nx > 0.20 && nx < 0.35)) continue;
                // Keep Nordic Cabin, Trail Lantern & Elf clear on ledges[5]
                if (l.id === 5 && (nx > 0.62 && nx < 0.82)) continue;
                // Keep pine trunk bases clear on outer cliff ledges
                if (l.id === 3 && (Math.abs(nx - 0.045) < 0.032 || Math.abs(nx - 0.125) < 0.032)) continue;
                if (l.id === 6 && (Math.abs(nx - 0.945) < 0.032 || Math.abs(nx - 0.865) < 0.032)) continue;
                if (l.id === 1 && (Math.abs(nx - 0.115) < 0.032 || Math.abs(nx - 0.185) < 0.025)) continue;
                if (l.id === 4 && (Math.abs(nx - 0.895) < 0.032 || Math.abs(nx - 0.820) < 0.025)) continue;
                const by = l.yFn(x);
                const r = Math.random();
                if (r < 0.42) {
                    flora.push({ type: 'cotton_grass', x, baseY: by, h: 5 + Math.random() * 3, phase: Math.random() * Math.PI * 2 });
                } else if (r < 0.72) {
                    flora.push({ type: 'arctic_crystal', x, baseY: by, h: 5 + Math.random() * 4, col: Math.random() < 0.5 ? '#7dd3fc' : '#a5f3fc' });
                } else {
                    flora.push({ type: 'arctic_berry_bush', x, baseY: by, r: 4 + Math.floor(Math.random() * 2), phase: Math.random() * Math.PI * 2 });
                }
            }
        });
        // BÖLÜM SONU: KUTUP TUNDURASI BAŞLANGIÇ FLORASI
    }
}

// ============================================================================
// BÖLÜM SONU: BİYOMA GÖRE FLORA YERLEŞİMİ
// ============================================================================
