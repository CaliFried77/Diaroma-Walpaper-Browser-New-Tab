import { flora, pw, ph } from './07-habitat-state.js';
import { getArcticLedges } from './arctic-geometry.js';
import { getGroundY } from './habitat-geometry.js';
import { getBotanicalLandmarks, getBotanicalWisteriaAnchors } from './botanical-diorama.js';
<<<<<<< HEAD
=======
import { getWetlandLandmarks, getWetlandWillowAnchors, getWetlandSpanishMossAnchors } from './wetland-diorama.js';
import { getBettaSubstrateY, getBettaLandmarks } from './betta-diorama.js';
import { getReefFloorY, getReefLandmarks } from './reef-diorama.js';
import { getKoiWaterlineY, getKoiLandmarks } from './koi-diorama.js';
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)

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
<<<<<<< HEAD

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
=======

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
        // BÖLÜM BAŞI: BETTA AKVARYUMU BAŞLANGIÇ FLORASI (TAKASHI AMANO / ADA NATURE AQUARIUM BOTANİĞİ)
        const lm = getBettaLandmarks(pw, ph);
        const soilY = (x) => getBettaSubstrateY(x, pw, ph);
        const axoClear = (x) => Math.abs(x - lm.axoX) < 28;
        const inSandValley = (nx) => Math.abs(nx - 0.495) < 0.132;

        // 1. LUSH CONCAVE-U PLANTED AQUASCAPE STEM GROVES (Tall sweeping Vallisneria, Dutch Rotala/Ludwigia & Cabomba bushes!)
        for (let x = 6; x < pw - 26; x += 6 + Math.floor(Math.random() * 3)) {
            const nx = x / Math.max(1, pw);
            if (nx > 0.348 && nx < 0.630) continue;
            if (axoClear(x)) continue;

            const baseY = soilY(x) + 1;
            const sideFactor = Math.min(1, Math.abs(nx - 0.495) * 2.08);
            const heightScale = 0.78 + Math.pow(sideFactor, 1.05) * 0.92;
            // Cluster species organically into natural botanical Dutch-aquascape groves instead of isolated sticks!
            const inRedGrove = (nx > 0.14 && nx < 0.24) || (nx > 0.77 && nx < 0.87);
            const inOuterVal = nx < 0.13 || nx > 0.88;
            const roll = Math.random();

            if (inOuterVal ? (roll < 0.62) : (roll < 0.36 && !inRedGrove)) {
                flora.push({
                    type: 'val',
                    x,
                    baseY,
                    depth: 'far',
                    scale: 0.95 + sideFactor * 0.25,
                    h: Math.round(Math.min(ph * 0.76, (62 + Math.random() * 68) * heightScale)),
                    phase: Math.random() * Math.PI * 2
                });
            } else if (inRedGrove ? (roll < 0.72) : (roll < 0.44)) {
                flora.push({
                    type: 'ludwigia',
                    x,
                    baseY,
                    depth: sideFactor > 0.55 ? 'far' : 'mid',
                    scale: 0.92 + sideFactor * 0.22,
                    h: Math.round(Math.min(ph * 0.58, (46 + Math.random() * 48) * heightScale)),
                    phase: Math.random() * Math.PI * 2
                });
            } else {
                flora.push({
                    type: 'hornwort',
                    x,
                    baseY,
                    depth: 'far',
                    scale: 0.92 + sideFactor * 0.24,
                    h: Math.round(Math.min(ph * 0.66, (54 + Math.random() * 58) * heightScale)),
                    whorlSpan: 5 + Math.floor(Math.random() * 3),
                    glowCol: Math.random() < 0.5 ? '#5eead4' : '#82d977',
                    phase: Math.random() * Math.PI * 2
                });
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
            }
        });

        // 2. MIDGROUND SCULPTED ROSETTES (Broad-leaf Amazon Swords & Bronze-Crimson Cryptocoryne wendtii!)
        const rosetteSlots = [
            { f: 0.06, type: 'amazon_sword', sc: 1.24 },
            { f: 0.13, type: 'crypt_bush', sc: 1.12 },
            { f: 0.21, type: 'amazon_sword', sc: 1.18 },
            { f: 0.29, type: 'crypt_bush', sc: 1.06 },
            { f: 0.335, type: 'crypt_bush', sc: 0.92 },
            { f: 0.628, type: 'crypt_bush', sc: 0.96 },
            { f: 0.76, type: 'amazon_sword', sc: 1.16 },
            { f: 0.84, type: 'crypt_bush', sc: 1.14 },
            { f: 0.91, type: 'amazon_sword', sc: 1.26 },
        ];
        rosetteSlots.forEach((slot) => {
            const rx = Math.round(pw * slot.f + (Math.random() - 0.5) * 5);
            if (axoClear(rx)) return;
            flora.push({
                type: slot.type,
                x: rx,
                baseY: soilY(rx) + 1,
                depth: 'mid',
                scale: slot.sc,
                h: Math.round((slot.type === 'amazon_sword' ? 36 : 22) * slot.sc + Math.random() * 10),
                phase: Math.random() * Math.PI * 2
            });
        });

        // 3. VELVETY MONTE CARLO / HC CUBA FOREGROUND MOSS CARPET CUSHIONS
        for (let cx = 6; cx < pw - 6; cx += 5 + Math.floor(Math.random() * 3)) {
            const cnx = cx / Math.max(1, pw);
            if (inSandValley(cnx) || axoClear(cx)) continue;
            flora.push({
                type: 'carpet_tuft',
                x: cx,
                baseY: soilY(cx) + 1,
                w: 3 + Math.floor(Math.random() * 3),
                h: 3 + Math.floor(Math.random() * 3),
                hasPearl: Math.random() < 0.24,
                phase: Math.random() * Math.PI * 2
            });
        }

        // 4. ORGANIC CLUSTERED FLOATING WATER LETTUCE & RED ROOT FLOATER CANOPIES (varied sizes — ZERO uniform saucer row!)
        const floaterClusters = [
            // Calm upper-left canopy hovering directly over the Betta Bubble Nest (clear of Lily Pipe at x=15!)
            { cx: 0.11, span: 0.055, count: 5, redChance: 0.55 },
            { cx: 0.22, span: 0.065, count: 5, redChance: 0.35 },
            // Lush upper-right corner floating mat
            { cx: 0.78, span: 0.065, count: 5, redChance: 0.40 },
            { cx: 0.91, span: 0.060, count: 5, redChance: 0.60 },
        ];
        floaterClusters.forEach((cl) => {
            for (let i = 0; i < cl.count; i++) {
                const u = cl.count === 1 ? 0 : ((i / (cl.count - 1)) * 2 - 1);
                const fx = Math.max(36, Math.min(pw - 14, Math.round(pw * (cl.cx + u * cl.span) + (Math.random() - 0.5) * 6)));
                const sizeFactor = 0.72 + (1 - Math.abs(u) * 0.45) * 0.58 + (Math.random() - 0.5) * 0.25;
                flora.push({
                    type: 'pistia',
                    x: fx,
                    padW: Math.max(4, Math.round(6.2 * sizeFactor)),
                    depthOff: i % 3,
                    redRoot: Math.random() < cl.redChance,
                    rootLen: Math.round((12 + Math.random() * 24) * sizeFactor),
                    phase: Math.random() * Math.PI * 2
                });
            }
        });

        // 5. NATURAL RIVER PEBBLES & ADA COSMETIC GRAVEL SCATTERED ALONG SAND CANYON & AQUASOIL EDGES!
        for (let i = 0; i < 52; i++) {
            const px = 8 + Math.random() * (pw - 16);
            const nx = px / Math.max(1, pw);
            const inSand = inSandValley(nx) || Math.abs(px - lm.axoX) < 26;
            const py = soilY(px) + Math.floor(Math.random() * 3);
            flora.push({
                type: 'pebble',
                x: px,
                y: py,
                w: 2 + Math.floor(Math.random() * 3),
                h: 1 + Math.floor(Math.random() * 2),
                shade: inSand ? ['#a6a392', '#7a786d', '#5c757e'][i % 3] : ['#192730', '#293c47', '#302824', '#141213'][i % 4]
            });
        }

        // BÖLÜM SONU: BETTA AKVARYUMU BAŞLANGIÇ FLORASI
        
    } else if (hab.sceneProfile === 'wetland') {
        // BÖLÜM BAŞI: SULAK ALAN BAŞLANGIÇ FLORASI (3B DERİNLİK ÖLÇEKLİ, 8 TÜR, TEMİZ AĞAÇ GÖVDELERİ!)
        const lm = getWetlandLandmarks(pw, ph);
        const willowZones = [...getWetlandWillowAnchors(pw, ph)];
        willowZones.forEach((a) => {
            flora.push({
                type: 'willow_frond',
                x: a.x,
                startY: a.startY,
                len: a.len,
                phase: a.phase
            });
        });

        const mossAnchors = getWetlandSpanishMossAnchors(pw, ph);
        mossAnchors.forEach((a) => {
            flora.push({
                type: 'spanish_moss',
                x: a.x,
                startY: a.startY,
                len: a.len,
                phase: a.phase
            });
        });

        // All emergent aquatic plants & lilies collect here, then sort strictly back-to-front by sortY!
        const wetlandWaterFlora = [];

        const pushWetlandSpecies = (type, x, baseY, depth, scale, opts = {}) => {
            const leanDir = opts.leanDir !== undefined
                ? opts.leanDir
                : (x < pw * 0.28 ? 1 : (x > pw * 0.72 ? -1 : (Math.random() < 0.5 ? -1 : 1)));
            const baseItem = {
                type,
                x: Math.round(x),
                baseY: Math.round(baseY),
                sortY: Math.round(baseY),
                depth,
                scale,
                leanDir,
                phase: Math.random() * Math.PI * 2,
            };

            if (type === 'reed') {
                const rawH = opts.h !== undefined ? opts.h : (30 + Math.random() * 24) * scale;
                wetlandWaterFlora.push({
                    ...baseItem,
                    h: Math.max(15, Math.round(rawH)),
                    hasCat: opts.hasCat !== undefined ? opts.hasCat : Math.random() < 0.78,
                    twinStalk: opts.twinStalk !== undefined ? opts.twinStalk : (scale >= 0.88 && Math.random() < 0.42),
                    lean: leanDir * (0.06 + Math.random() * 0.14),
                });
            } else if (type === 'plume_reed') {
                const rawH = opts.h !== undefined ? opts.h : (34 + Math.random() * 24) * scale;
                wetlandWaterFlora.push({
                    ...baseItem,
                    h: Math.max(17, Math.round(rawH)),
                    lean: leanDir * (0.12 + Math.random() * 0.16),
                });
            } else if (type === 'arrowhead') {
                const rawH = opts.h !== undefined ? opts.h : (15 + Math.random() * 11) * scale;
                wetlandWaterFlora.push({
                    ...baseItem,
                    h: Math.max(9, Math.round(rawH)),
                    leaves: scale >= 1.1 ? 4 : (scale >= 0.75 ? 3 : 2),
                    hasBloom: opts.hasBloom !== undefined ? opts.hasBloom : Math.random() < 0.58,
                });
            } else if (type === 'sedge_tussock') {
                const rawH = opts.h !== undefined ? opts.h : (11 + Math.random() * 9) * scale;
                wetlandWaterFlora.push({
                    ...baseItem,
                    h: Math.max(6, Math.round(rawH)),
                    blades: scale >= 1.15 ? 11 : (scale >= 0.78 ? 9 : 7),
                    hasSeed: Math.random() < 0.42,
                });
            } else if (type === 'iris') {
                const rawH = opts.h !== undefined ? opts.h : (20 + Math.random() * 14) * scale;
                wetlandWaterFlora.push({
                    ...baseItem,
                    h: Math.max(13, Math.round(rawH)),
                    col: Math.random() < 0.58 ? '#facc15' : '#a855f7',
                    lean: leanDir * (0.06 + Math.random() * 0.10),
                });
            } else if (type === 'papyrus') {
                const rawH = opts.h !== undefined ? opts.h : (26 + Math.random() * 16) * scale;
                wetlandWaterFlora.push({
                    ...baseItem,
                    h: Math.max(16, Math.round(rawH)),
                    lean: leanDir * (0.08 + Math.random() * 0.14),
                });
            } else if (type === 'loosestrife') {
                const rawH = opts.h !== undefined ? opts.h : (22 + Math.random() * 14) * scale;
                wetlandWaterFlora.push({
                    ...baseItem,
                    h: Math.max(13, Math.round(rawH)),
                    hue: Math.random() < 0.52 ? '#c084fc' : '#e879f9',
                    lean: leanDir * (0.07 + Math.random() * 0.12),
                });
            }
        };

        const pickSpeciesFromBag = (bag) => bag[Math.floor(Math.random() * bag.length)];
        const farBag = ['reed', 'plume_reed', 'plume_reed', 'sedge_tussock', 'reed', 'sedge_tussock', 'iris'];
        const midBag = ['reed', 'plume_reed', 'arrowhead', 'sedge_tussock', 'iris', 'reed', 'plume_reed', 'papyrus', 'arrowhead', 'loosestrife'];
        const isletBag = ['reed', 'plume_reed', 'sedge_tussock', 'iris', 'arrowhead', 'papyrus', 'reed', 'plume_reed'];
        const nearBag = ['reed', 'plume_reed', 'arrowhead', 'sedge_tussock', 'iris', 'reed', 'arrowhead', 'plume_reed', 'papyrus'];

        // ---------------------------------------------------------------------
        // LAYER 1 — FAR PLANE (depth: 'far', scale: 0.48..0.64)
        // Small atmospheric misty reed & plume fringes along the far marsh horizon + far peat islet!
        // ---------------------------------------------------------------------
        const farBands = [
            { xStart: 0.135, xEnd: 0.212, step: 7 },
            { xStart: 0.295, xEnd: 0.390, step: 7 },
            { xStart: 0.610, xEnd: 0.678, step: 7 },
        ];
        farBands.forEach((band) => {
            for (let x = Math.round(pw * band.xStart); x <= Math.round(pw * band.xEnd); x += band.step + Math.floor(Math.random() * 4)) {
                if (Math.abs(x - lm.towerX) < 22) continue;
                if (Math.abs(x - lm.boathouseX) < 32) continue;
                if (Math.abs(x - lm.boatX) < 24) continue;
                const sc = 0.48 + Math.random() * 0.16;
                const by = lm.waterlineY + 1 + Math.floor(Math.random() * 3);
                pushWetlandSpecies(pickSpeciesFromBag(farBag), x, by, 'far', sc);
            }
        });

        // Distant central peat bar (`lm.isletFar`) — small graceful far reed & plume clump!
        if (lm.isletFar) {
            const fSpan = Math.max(6, lm.isletFar.rx - 2);
            pushWetlandSpecies('sedge_tussock', lm.isletFar.cx - fSpan, lm.isletFar.y, 'far', 0.56, { leanDir: -1 });
            pushWetlandSpecies('sedge_tussock', lm.isletFar.cx + fSpan, lm.isletFar.y, 'far', 0.56, { leanDir: 1 });
            for (let dx = -fSpan + 2; dx <= fSpan - 2; dx += 4) {
                const sp = Math.abs(dx) <= 2 ? 'plume_reed' : (dx < 0 ? 'reed' : 'iris');
                pushWetlandSpecies(sp, lm.isletFar.cx + dx, lm.isletFar.y - 1 + (dx & 1), 'far', 0.54 + Math.random() * 0.12);
            }
        }

        // ---------------------------------------------------------------------
        // LAYER 2 — MID PLANE (depth: 'mid', scale: 0.76..1.04)
        // Lush emerging shallow marsh shoals & rich multi-species gardens crowning islet1 & islet2!
        // STRICTLY CLEAR of Left Willow trunk (nx < 0.105) & Right Bald Cypress trunk (nx > 0.892)!
        // ---------------------------------------------------------------------
        // 2A. Left-mid shallow water reed bed (between willow flank & watchtower, cleanly behind pier!)
        for (let x = Math.round(pw * 0.112); x <= Math.round(pw * 0.212); x += 6 + Math.floor(Math.random() * 4)) {
            if (Math.abs(x - lm.towerX) < 22) continue;
            const t = (x - pw * 0.112) / Math.max(1, pw * 0.10);
            const by = Math.round(lm.waterlineY + 10 + (1 - t * 0.45) * 11 + Math.random() * 4);
            if (by > lm.pierDeckY - 12 && x < lm.pierEndX + 12) continue;
            const sc = 0.78 + Math.random() * 0.18;
            pushWetlandSpecies(pickSpeciesFromBag(midBag), x, by, 'mid', sc, { leanDir: 1 });
        }

        // 2B. Emerging mid-lagoon water shoals (left-behind heron & right-behind turtle snag for deep 3D layering!)
        const waterShoals = [
            { cx: 0.352, span: 0.024, y: lm.waterlineY + 15, count: 6, scMin: 0.74, scMax: 0.88 },
            { cx: 0.642, span: 0.024, y: lm.waterlineY + 19, count: 6, scMin: 0.78, scMax: 0.92 },
        ];
        waterShoals.forEach((sh) => {
            for (let i = 0; i < sh.count; i++) {
                const fFrac = (i / Math.max(1, sh.count - 1)) - 0.5;
                const sx = Math.round(pw * (sh.cx + fFrac * sh.span * 2) + (Math.random() - 0.5) * 3);
                const sy = Math.round(sh.y + Math.abs(fFrac) * 4 + (Math.random() - 0.5) * 3);
                const sc = sh.scMin + Math.random() * (sh.scMax - sh.scMin);
                const sp = i === 0 || i === sh.count - 1 ? 'sedge_tussock' : pickSpeciesFromBag(isletBag);
                pushWetlandSpecies(sp, sx, sy, 'mid', sc, { leanDir: fFrac < 0 ? -1 : 1 });
            }
        });

        // 2C. Sculpted mid-lagoon peat islets (`lm.islet2` mid-far & `lm.islet1` mid-near)
        [
            { isl: lm.islet2, scMin: 0.80, scMax: 0.95 },
            { isl: lm.islet1, scMin: 0.88, scMax: 1.05 },
        ].forEach(({ isl, scMin, scMax }) => {
            const span = Math.max(10, isl.rx - 2);
            // Lush drooping fountain sedge skirts hugging both ends of each peat islet!
            pushWetlandSpecies('sedge_tussock', isl.cx - span, isl.y + 1, 'mid', scMin, { leanDir: -1 });
            pushWetlandSpecies('sedge_tussock', isl.cx + span, isl.y + 1, 'mid', scMin, { leanDir: 1 });
            pushWetlandSpecies('arrowhead', isl.cx - Math.round(span * 0.55), isl.y + 2, 'mid', scMin * 0.95, { leanDir: -1 });
            pushWetlandSpecies('arrowhead', isl.cx + Math.round(span * 0.55), isl.y + 2, 'mid', scMin * 0.95, { leanDir: 1 });
            for (let dx = -span + 3; dx <= span - 3; dx += 4 + Math.floor(Math.random() * 2)) {
                const sc = scMin + Math.random() * (scMax - scMin);
                const sp = pickSpeciesFromBag(isletBag);
                pushWetlandSpecies(sp, isl.cx + dx, isl.y - 1 + Math.round((Math.random() - 0.5) * 2), 'mid', sc, { leanDir: dx < 0 ? -1 : 1 });
            }
        });

        // 2D. Right shallow cypress-knee reed bed (STRICTLY nx 0.790..0.888 — NEVER pasted across Bald Cypress trunk!)
        for (let x = Math.round(pw * 0.790); x <= Math.round(pw * 0.888); x += 6 + Math.floor(Math.random() * 4)) {
            if (Math.abs(x - lm.boathouseX) < 20) continue;
            const by = Math.round(lm.waterlineY + 14 + Math.random() * 14);
            if (Math.abs(x - lm.frogRockX) < 20 && by > lm.frogRockY - 22) continue;
            const sc = 0.80 + Math.random() * 0.20;
            pushWetlandSpecies(pickSpeciesFromBag(midBag), x, by, 'mid', sc, { leanDir: -1 });
        }

        // 2E. Low grounded mossy sedge tussocks ONLY at the wet foot of the willow & cypress roots (zero stems on tree bark!)
        [0.030, 0.068, 0.095].forEach((frac) => {
            pushWetlandSpecies('sedge_tussock', pw * frac, lm.waterlineY + 21, 'mid', 0.74, { h: 8, leanDir: 1 });
        });
        [0.908, 0.942, 0.974].forEach((frac) => {
            pushWetlandSpecies('sedge_tussock', pw * frac, lm.waterlineY + 25, 'mid', 0.78, { h: 9, leanDir: -1 });
        });

        // ---------------------------------------------------------------------
        // LAYER 3 — NEAR FOREGROUND PLANE (depth: 'near', scale: 1.18..1.46)
        // Rooted strictly along the bottom foreground water margin (ph - 1 .. ph) so they frame the lens
        // cleanly BELOW the left pier deck and BELOW the right Bald Cypress root flare (zero floating clusters)!
        // ---------------------------------------------------------------------
        // 3A. Bottom-left foreground vignette (strictly below pier deck — ZERO overlap with pier, Kingfisher or lantern!)
        const pierClearH = Math.max(14, (ph - 1) - (lm.pierDeckY + 10));
        const leftNearSlots = [
            { f: 0.010, type: 'reed', sc: 1.32, h: Math.min(30, pierClearH) },
            { f: 0.028, type: 'sedge_tussock', sc: 1.34, h: 17 },
            { f: 0.048, type: 'arrowhead', sc: 1.28, h: Math.min(20, pierClearH - 4) },
            { f: 0.068, type: 'plume_reed', sc: 1.26, h: Math.min(28, pierClearH - 1) },
            { f: 0.090, type: 'sedge_tussock', sc: 1.26, h: 16 },
            { f: 0.112, type: 'arrowhead', sc: 1.24, h: Math.min(18, pierClearH - 5) },
            { f: 0.136, type: 'iris', sc: 1.20, h: Math.min(22, pierClearH - 3) },
            { f: 0.158, type: 'sedge_tussock', sc: 1.20, h: 14 },
        ];
        leftNearSlots.forEach((slot) => {
            const x = Math.round(pw * slot.f + (Math.random() - 0.5) * 3);
            const by = ph - 1;
            pushWetlandSpecies(slot.type, x, by, 'near', slot.sc, { h: slot.h, leanDir: 1 });
        });

        // 3B. Low foreground water-margin accent left of the Heron (zero obstruction to Heron's hitbox/reflection!)
        [
            { f: 0.205, type: 'sedge_tussock', sc: 1.24, h: 14 },
            { f: 0.222, type: 'arrowhead', sc: 1.28, h: 18 },
            { f: 0.238, type: 'sedge_tussock', sc: 1.18, h: 12 },
        ].forEach((slot) => {
            const x = Math.round(pw * slot.f);
            const by = ph - 1;
            pushWetlandSpecies(slot.type, x, by, 'near', slot.sc, { h: slot.h, leanDir: -1 });
        });

        // 3C. Lush Bottom-Right Foreground Vignette (rooted cleanly at bottom frame edge ph - 1, framing below cypress!)
        const rightNearSlots = [
            { f: 0.896, type: 'sedge_tussock', sc: 1.22, h: 16 },
            { f: 0.908, type: 'arrowhead', sc: 1.30, h: 21 },
            { f: 0.920, type: 'iris', sc: 1.28, h: 29 },
            { f: 0.932, type: 'reed', sc: 1.34, h: 36 },
            { f: 0.944, type: 'sedge_tussock', sc: 1.36, h: 19 },
            { f: 0.952, type: 'plume_reed', sc: 1.38, h: 42 },
            { f: 0.962, type: 'arrowhead', sc: 1.36, h: 23 },
            { f: 0.970, type: 'papyrus', sc: 1.34, h: 35 },
            { f: 0.978, type: 'reed', sc: 1.42, h: 46 },
            { f: 0.986, type: 'plume_reed', sc: 1.44, h: 48 },
            { f: 0.992, type: 'sedge_tussock', sc: 1.40, h: 20 },
        ];
        rightNearSlots.forEach((slot) => {
            const x = Math.round(pw * slot.f + (Math.random() - 0.5) * 2);
            if (Math.abs(x - lm.frogRockX) < 18) return;
            const by = ph - 1;
            pushWetlandSpecies(slot.type, x, by, 'near', slot.sc, { h: slot.h, leanDir: -1 });
        });

        // ---------------------------------------------------------------------
        // LAYER 4 — DEPTH-SCALED FLOATING WATER LILIES & SACRED LOTUSES (Far r=3..4 -> Mid r=5..7 -> Near r=8..11)
        // ---------------------------------------------------------------------
        const placedLilies = [];
        const isWetlandWaterClear = (lx, ly, r) => {
            if (lx < lm.pierEndX + 12 || lx > pw - 14) return false;
            if (ly < lm.waterlineY + 6 || ly > ph - 6) return false;
            const ry = Math.ceil(r * 0.55);
            if (Math.abs(lx - lm.heronX) < 25 + r && ly > lm.heronFootY - 16) return false;
            if (lm.isletFar && Math.abs(lx - lm.isletFar.cx) < lm.isletFar.rx + 6 + r && Math.abs(ly - lm.isletFar.y) < 7 + ry) return false;
            if (Math.abs(lx - lm.islet1.cx) < lm.islet1.rx + 8 + r && Math.abs(ly - lm.islet1.y) < 10 + ry) return false;
            if (Math.abs(lx - lm.islet2.cx) < lm.islet2.rx + 8 + r && Math.abs(ly - lm.islet2.y) < 10 + ry) return false;
            if (Math.abs(lx - lm.snagX) < 29 + r && Math.abs(ly - lm.snagY) < 12 + ry) return false;
            if (Math.abs(lx - lm.frogRockX) < 24 + r && Math.abs(ly - lm.frogRockY) < 12 + ry) return false;
            if (Math.abs(lx - lm.boatX) < 26 + r && Math.abs(ly - lm.boatY) < 11 + ry) return false;
            return true;
        };

        const wetlandLilyZones = [
            // Far small lily pads near distant horizon bay
            { xStart: 0.24, xEnd: 0.44, minY: lm.waterlineY + 7, maxYFn: () => lm.waterlineY + 17, target: 3, minR: 3, maxR: 4, depth: 'far' },
            { xStart: 0.55, xEnd: 0.68, minY: lm.waterlineY + 8, maxYFn: () => lm.waterlineY + 18, target: 2, minR: 3, maxR: 4, depth: 'far' },
            // Mid-lagoon lily pads & blooming lotuses framing the islets
            { xStart: 0.19, xEnd: 0.36, minY: lm.waterlineY + 19, maxYFn: () => Math.min(ph - 22, lm.heronFootY - 14), target: 3, minR: 5, maxR: 7, depth: 'mid' },
            { xStart: 0.47, xEnd: 0.54, minY: lm.waterlineY + 18, maxYFn: () => lm.islet1.y + 12, target: 2, minR: 5, maxR: 6, depth: 'mid' },
            { xStart: 0.65, xEnd: 0.84, minY: lm.waterlineY + 20, maxYFn: () => Math.min(lm.snagY - 14, lm.frogRockY - 16), target: 3, minR: 5, maxR: 7, depth: 'mid' },
            // Near foreground hero lily pads & large sculpted sacred lotuses!
            { xStart: 0.37, xEnd: 0.61, minY: lm.islet1.y + 15, maxYFn: () => ph - 7, target: 4, minR: 8, maxR: 11, depth: 'near' },
            { xStart: 0.72, xEnd: 0.82, minY: lm.snagY + 4, maxYFn: () => ph - 7, target: 2, minR: 8, maxR: 10, depth: 'near' },
        ];

        wetlandLilyZones.forEach((zone) => {
            let count = 0;
            for (let attempt = 0; attempt < 42 && count < zone.target; attempt++) {
                const r = zone.minR + Math.floor(Math.random() * (zone.maxR - zone.minR + 1));
                const lx = Math.round(pw * (zone.xStart + Math.random() * (zone.xEnd - zone.xStart)));
                const maxY = zone.maxYFn(lx, r);
                if (zone.minY >= maxY - 1) continue;
                const ly = Math.round(zone.minY + Math.random() * (maxY - zone.minY));
                if (!isWetlandWaterClear(lx, ly, r)) continue;
                if (!canPlaceLily(placedLilies, lx, ly, r, zone.depth === 'far' ? 5 : 8, zone.depth === 'far' ? 4 : 6)) continue;
                placedLilies.push({ x: lx, y: ly, r, depth: zone.depth });
                count++;
            }
        });

        placedLilies.forEach((pad, idx) => {
            wetlandWaterFlora.push({
                type: 'lily',
                x: pad.x,
                y: pad.y,
                sortY: pad.y,
                r: pad.r,
                depth: pad.depth,
                notchDir: idx % 2 === 0 ? 1 : -1,
                flower: pad.depth === 'far' ? (idx % 3 === 0) : (idx % 2 === 0),
                flowerCol: ['#f472b6', '#fdf2f8', '#fde68a'][idx % 3],
                phase: Math.random() * Math.PI * 2
            });
        });

        // Sort EVERY aquatic wetland plant & water lily strictly back-to-front by Y for true 3D overlap!
        wetlandWaterFlora.sort((a, b) => (a.sortY || 0) - (b.sortY || 0));
        wetlandWaterFlora.forEach((item) => flora.push(item));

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
        // BÖLÜM BAŞI: MERCAN RESİFİ BAŞLANGIÇ FLORASI (ÖN PLANDA ÇEŞİT ÇEŞİT ZENGİN MERCAN BAHÇESİ!)
        const lm = getReefLandmarks(pw, ph);

        // 1. Tall Swaying Giant Pacific Kelp framing ONLY the outer left & right coral canyon flanks
        for (let x = 8; x < pw - 8; x += 22 + Math.floor(Math.random() * 8)) {
            const nx = x / Math.max(1, pw);
            if (nx > 0.125 && nx < 0.875) continue;
            const edgeFactor = Math.min(1, Math.abs(nx - 0.5) * 2.0);
            const baseY = getReefFloorY(x, pw, ph) + 4;
            flora.push({
                type: 'kelp',
                x,
                baseY,
                h: Math.round(Math.min(ph * 0.44, (36 + Math.random() * 34) * (0.76 + edgeFactor * 0.42))),
                scale: 0.90 + edgeFactor * 0.22,
                phase: Math.random() * Math.PI * 2,
            });
        }

        // 2. GRAND SPACED 3-TIER CORAL LAGOON GARDEN (8 distinct species, ZERO overlapping clutter!)
        //    Each coral verifies explicit horizontal/terrace footprint clearance so every silhouette reads crisply!
        const footprintOf = {
            sea_fan: 12,
            staghorn_coral: 11,
            brain_coral: 10,
            tube_sponge: 9,
            anemone: 10,
            feather_duster: 9,
            coral_cluster: 9,
            barrel_sponge: 9,
        };
        const placedCorals = [];
        const canPlaceCoral = (x, y, rad) => {
            for (let i = 0; i < placedCorals.length; i++) {
                const p = placedCorals[i];
                if (Math.abs(x - p.x) < (rad + p.rad + 4) && Math.abs(y - p.y) < 18) return false;
            }
            return true;
        };
        const pushCoral = (type, x, baseY, sizeMult, paletteIdx) => {
            const rad = Math.round((footprintOf[type] || 10) * Math.max(0.82, sizeMult));
            if (!canPlaceCoral(x, baseY, rad)) return false;
            placedCorals.push({ x, y: baseY, rad });
            const pIdx = ((paletteIdx % 6) + 6) % 6;
            const hue = [342, 24, 286, 174, 316, 48][pIdx];
            const phase = Math.random() * Math.PI * 2;

            if (type === 'staghorn_coral') {
                flora.push({
                    type: 'staghorn_coral',
                    x,
                    baseY,
                    h: Math.round((17 + Math.random() * 14) * sizeMult),
                    paletteIdx: pIdx,
                    hue,
                    phase,
                });
            } else if (type === 'brain_coral') {
                flora.push({
                    type: 'brain_coral',
                    x,
                    baseY,
                    r: Math.max(4, Math.round((6 + Math.floor(Math.random() * 4)) * sizeMult)),
                    paletteIdx: pIdx,
                    hue,
                    phase,
                });
            } else if (type === 'tube_sponge') {
                flora.push({
                    type: 'tube_sponge',
                    x,
                    baseY,
                    h: Math.round((16 + Math.random() * 14) * sizeMult),
                    paletteIdx: pIdx,
                    hue,
                    phase,
                });
            } else if (type === 'anemone') {
                flora.push({
                    type: 'anemone',
                    x,
                    baseY,
                    h: Math.round((12 + Math.random() * 8) * sizeMult),
                    paletteIdx: pIdx,
                    hue,
                    phase,
                });
            } else if (type === 'feather_duster') {
                flora.push({
                    type: 'feather_duster',
                    x,
                    baseY,
                    h: Math.round((14 + Math.random() * 9) * sizeMult),
                    paletteIdx: pIdx,
                    hue,
                    phase,
                });
            } else if (type === 'coral_cluster') {
                flora.push({
                    type: 'coral_cluster',
                    x,
                    baseY,
                    h: Math.round((12 + Math.random() * 7) * sizeMult),
                    paletteIdx: pIdx,
                    hue,
                    phase,
                });
            } else if (type === 'barrel_sponge') {
                flora.push({
                    type: 'barrel_sponge',
                    x,
                    baseY,
                    h: Math.round((13 + Math.random() * 9) * sizeMult),
                    w: Math.max(4, Math.round((5 + Math.floor(Math.random() * 3)) * sizeMult)),
                    paletteIdx: pIdx,
                    hue,
                    phase,
                });
            } else {
                flora.push({
                    type: 'sea_fan',
                    x,
                    baseY,
                    h: Math.round((21 + Math.random() * 16) * sizeMult),
                    lean: (Math.random() - 0.5) * 0.22,
                    paletteIdx: pIdx,
                    hue,
                    phase,
                });
            }
            return true;
        };

        // TIER A: High Sculpted Outer Coral Reef Cliffs (left nx 0.03..0.21 & right nx 0.79..0.97)
        // Gives the Coral Lagoon bold framing vertical presence on both sides!
        const cliffSlots = [
            { nx: 0.036, type: 'sea_fan', mult: 1.08, pal: 0 },
            { nx: 0.088, type: 'staghorn_coral', mult: 1.05, pal: 1 },
            { nx: 0.142, type: 'tube_sponge', mult: 1.00, pal: 5 },
            { nx: 0.196, type: 'barrel_sponge', mult: 0.96, pal: 2 },
            { nx: 0.804, type: 'barrel_sponge', mult: 0.96, pal: 3 },
            { nx: 0.858, type: 'tube_sponge', mult: 1.00, pal: 1 },
            { nx: 0.912, type: 'staghorn_coral', mult: 1.05, pal: 4 },
            { nx: 0.964, type: 'sea_fan', mult: 1.08, pal: 3 },
        ];
        cliffSlots.forEach((sl) => {
            const x = Math.round(pw * sl.nx);
            const y = getReefFloorY(x, pw, ph) - 2;
            pushCoral(sl.type, x, y, sl.mult, sl.pal);
        });

        // TIER B: Mid-Slope Reef Terraces (stepped ~22px lower on the flanking coral canyon walls for true 3D depth!)
        const midSlopeSlots = [
            { nx: 0.058, type: 'brain_coral', mult: 1.02, pal: 2 },
            { nx: 0.118, type: 'feather_duster', mult: 1.00, pal: 3 },
            { nx: 0.172, type: 'coral_cluster', mult: 0.96, pal: 0 },
            { nx: 0.228, type: 'sea_fan', mult: 0.90, pal: 5 },
            { nx: 0.778, type: 'sea_fan', mult: 0.90, pal: 2 },
            { nx: 0.832, type: 'coral_cluster', mult: 0.96, pal: 5 },
            { nx: 0.888, type: 'feather_duster', mult: 1.00, pal: 0 },
            { nx: 0.944, type: 'brain_coral', mult: 1.02, pal: 1 },
        ];
        midSlopeSlots.forEach((sl) => {
            const x = Math.round(pw * sl.nx);
            const y = Math.min(ph - 8, getReefFloorY(x, pw, ph) + 22);
            pushCoral(sl.type, x, y, sl.mult, sl.pal);
        });

        // TIER C: Spacious Foreground Lagoon Basin Rim (generous negative space around Octopus, Clownfish Anemone & Giant Clam!)
        const basinBag = [
            'coral_cluster',
            'brain_coral',
            'feather_duster',
            'barrel_sponge',
            'anemone',
            'staghorn_coral',
            'tube_sponge',
        ];
        let bCursor = 0;
        for (let x = Math.round(pw * 0.235); x <= Math.round(pw * 0.765); x += 24 + Math.floor(Math.random() * 10)) {
            if (Math.abs(x - lm.octX) < 36) continue;
            if (Math.abs(x - lm.anemX) < 25) continue;
            if (Math.abs(x - lm.clamX) < 28) continue;

            const nx = x / Math.max(1, pw);
            const inCenterWindow = nx > 0.37 && nx < 0.57;
            const mult = inCenterWindow ? 0.76 : 0.88;
            const type = basinBag[bCursor % basinBag.length];
            const pal = (bCursor * 2 + 1) % 6;
            bCursor++;
            const y = Math.min(ph - 4, getReefFloorY(x, pw, ph) + (inCenterWindow ? 2 : 0));
            pushCoral(type, x, y, mult, pal);
        }

        // Sort flora back-to-front by baseY so lower foreground corals naturally layer in front of upper cliff corals!
        flora.sort((a, b) => (a.baseY || 0) - (b.baseY || 0));

        // BÖLÜM SONU: MERCAN RESİFİ BAŞLANGIÇ FLORASI
        
    } else if (hab.sceneProfile === 'koi-pond') {
<<<<<<< HEAD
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
=======
        // BÖLÜM BAŞI: KYOTO ZEN BAHÇESİ & KOİ GÖLETİ BAŞLANGIÇ FLORASI (35° PERSPEKTİF + KIYIYA KÖKLÜ)
        const wl = getKoiWaterlineY(ph);
        const lm = getKoiLandmarks(pw, ph);

        // 1. Graceful curving foreground Kyoto bamboo framing strictly on the extreme far-right mossy terrace (behind Yukimi-dōrō!)
        const rightCulms = [
            { ox: 17, hFrac: 0.22, lean: -0.09 },
            { ox: 10, hFrac: 0.31, lean: -0.06 },
            { ox: 4, hFrac: 0.27, lean: -0.11 },
        ];
        rightCulms.forEach((rc, idx) => {
            const bx = Math.max(8, pw - rc.ox);
            const baseY = getGroundY(bx, 'koi-pond', pw, ph) - 1;
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
            flora.push({
                type: 'bamboo_stalk',
                x: bx,
                baseY,
                h: Math.round(ph * rc.hFrac),
                lean: rc.lean,
                phase: idx * 1.7 + Math.random() * 0.6
            });
        });

        // 3. Authentic Kyoto Japanese Flag Iris (Hanashōbu) clumps rooted cleanly beside the ancient Momiji roots!
        const irisCols = ['#7c3aed', '#9333ea', '#e2e8f0', '#7c3aed', '#eab308', '#8b5cf6'];
        let irisIdx = 0;
        for (let x = 38; x < pw * 0.22; x += 15 + Math.floor(Math.random() * 6)) {
            const baseY = getGroundY(x, 'koi-pond', pw, ph) - 1;
            flora.push({
                type: 'iris',
                x,
                baseY,
<<<<<<< HEAD
                h: Math.round(ph * 0.28 + Math.random() * (ph * 0.18)),
                lean: (Math.random() - 0.55) * 0.06,
=======
                h: 15 + Math.random() * 11,
                col: irisCols[irisIdx % irisCols.length],
                lean: ((irisIdx % 2 === 0 ? 1 : -1) * (0.04 + Math.random() * 0.05)),
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
                phase: Math.random() * Math.PI * 2
            });
            irisIdx++;
        }

<<<<<<< HEAD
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
=======
        // 4. Perspective-scaled Sacred Kyoto Lotus & Lily Pads (strictly in open pond water, preserving the Tea Pavilion mirror reflection lane!)
        const placedKoiLilies = [];
        for (let i = 0; i < 12; i++) {
            for (let attempt = 0; attempt < 36; attempt++) {
                const minX = 30;
                const maxX = Math.max(minX + 16, pw - 90);
                const minY = wl + 16;
                const maxY = Math.max(minY + 12, ph - 18);
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
                const lx = Math.round(minX + Math.random() * (maxX - minX));
                const ly = Math.round(minY + Math.random() * (maxY - minY));

                const depthNorm = Math.max(0, Math.min(1, (ly - wl) / Math.max(1, ph - wl)));
                const depth = depthNorm < 0.34 ? 'far' : (depthNorm < 0.68 ? 'mid' : 'near');
                const r = depth === 'far'
                    ? (4 + (i % 2))
                    : (depth === 'mid' ? (6 + (i % 2)) : (8 + (i % 2)));
                const ry = Math.ceil(r * 0.55);

                // Keep Hōrai-jima Sanctuary Island shore completely clear
                if (lx > lm.islandCx - lm.islandRx - 14 && ly < lm.islandWaterY + 18) continue;
                // Keep central Tea Pavilion golden shōji & Chōchin mirror reflection lane unobstructed!
                if (lx > lm.pavCx - Math.round(lm.pavW * 0.36) && lx < lm.pavCx + Math.round(lm.pavW * 0.44) && ly < wl + 64) continue;
                // Keep foreground mossy banks, left Momiji rocks & right Terrapin/Yukimi-dōrō terrace clear!
                if (lx < 84 && ly > ph - 34 - ry) continue;
                if (lx > pw - 172 && ly > ph - 34 - ry) continue;
                const nx = lx / Math.max(1, pw);
                if ((nx <= 0.27 || nx >= 0.72) && ly > getGroundY(lx, 'koi-pond', pw, ph) - ry - 8) continue;
                if (!canPlaceLily(placedKoiLilies, lx, ly, r, 10, 7)) continue;
                placedKoiLilies.push({ x: lx, y: ly, r, depth });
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
                depth: pad.depth,
                notchDir: idx % 2 === 0 ? 1 : -1,
                flower: idx % 2 === 0,
                flowerCol: ['#f472b6', '#fdf2f8', '#fde68a'][idx % 3],
                phase: Math.random() * Math.PI * 2
            });
        });

        // BÖLÜM SONU: KYOTO ZEN BAHÇESİ & KOİ GÖLETİ BAŞLANGIÇ FLORASI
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
