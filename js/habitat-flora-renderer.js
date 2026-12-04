import { flora, pw, ph, pRect, ctx } from './07-habitat-state.js';
import { isLightMode } from './01-core-ui.js';
import { getGroundY } from './habitat-geometry.js';
import { getMeadowPalette, getMeadowWind } from './meadow-diorama.js';
import { getBotanicalPalette, getBotanicalWind } from './botanical-diorama.js';
import { getRainforestPalette, getRainforestWind } from './rainforest-diorama.js';
<<<<<<< HEAD
=======
import { getWetlandPalette, getWetlandWind } from './wetland-diorama.js';
import { getBettaPalette, getBettaCurrent } from './betta-diorama.js';
import { getReefCurrent } from './reef-diorama.js';

// Curated Hue-Shifted Reef Coral Palettes (6 vivid foreground coral species families — Day & Night adaptive!)
const FLORA_REEF_CORALS = Object.freeze({
    day: [
        ['#52172f', '#8c2646', '#c94962', '#f28794', '#ffe0dc'], // Coral Vermilion / Rose
        ['#592b1b', '#944a27', '#cf7838', '#f2ad5a', '#fff0b8'], // Warm Apricot-Gold
        ['#3a194d', '#672c80', '#9a4fb0', '#cb87db', '#f5d9ff'], // Royal Reef Orchid
        ['#0f4247', '#1a6e6e', '#2ea396', '#67d4bc', '#cbfaf0'], // Seafoam Turquoise
        ['#4a1438', '#7d2458', '#b5437c', '#e37ba9', '#ffd4e8'], // Deep Reef Magenta
        ['#4d3b14', '#856820', '#bf9b34', '#ebd05b', '#fef6b8'], // Golden Sun-Coral
    ],
    night: [
        ['#26091f', '#4f1438', '#872452', '#c74872', '#ff9eb5'], // Bioluminescent Crimson
        ['#2e1318', '#592922', '#8f492e', '#cc7a43', '#ffd285'], // Deep Amber-Coral
        ['#1e0a36', '#3c1866', '#6830a3', '#a05ee0', '#e3b8ff'], // Electric Violet
        ['#062130', '#0e4257', '#1b7387', '#38b5c7', '#8cf5ff'], // Bioluminescent Cyan
        ['#29082b', '#521552', '#87287d', '#c74eb0', '#ff9ee8'], // Abyssal Orchid
        ['#2b210d', '#544218', '#8c7026', '#cfa93e', '#fff099'], // Glowing Sun-Polyp Gold
    ],
});

function floraReefCoralRamp(f, light) {
    const set = light ? FLORA_REEF_CORALS.day : FLORA_REEF_CORALS.night;
    const idx = typeof f.paletteIdx === 'number' ? Math.abs(f.paletteIdx) % set.length : Math.abs(Math.round(f.x || 0)) % set.length;
    return set[idx];
}
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)

function createOffscreenSprite(w, h) {
    try {
        const off = document.createElement('canvas');
        off.width = Math.max(1, Math.ceil(w));
        off.height = Math.max(1, Math.ceil(h));
        const sctx = off.getContext('2d');
        return sctx ? { off, sctx } : null;
    } catch {
        return null;
    }
}

function floraWetPalette(wPal, depth, light) {
    if (depth === 'far') {
        return {
            stem: wPal.midHill[0],
            dark: wPal.midHill[1],
            mid: wPal.midHill[2],
            hi: wPal.midHill[3],
            tip: light ? '#a5c4a6' : '#32656e',
            plumeDark: light ? '#7b8a78' : '#213a45',
            plumeMid: light ? '#a5b39c' : '#375a66',
            plumeHi: light ? '#ccd6be' : '#58828c',
            catDark: light ? '#3f342d' : '#1b1d26',
            catMid: light ? '#5c4738' : '#2d2b36',
            catHi: light ? '#7d624a' : '#433f4a',
            ripple: light ? 'rgba(208, 232, 228, 0.24)' : 'rgba(84, 178, 174, 0.12)',
        };
    }
    if (depth === 'near') {
        return {
            stem: wPal.willowLeaf[0],
            dark: wPal.reed[0],
            mid: wPal.reed[2],
            hi: wPal.reed[3],
            tip: light ? '#a4d672' : '#4fa88f',
            plumeDark: light ? '#7d643d' : '#253c47',
            plumeMid: light ? '#b59760' : '#436973',
            plumeHi: light ? '#ede0b9' : '#85b3b8',
            catDark: light ? '#2b1206' : '#180d0b',
            catMid: light ? '#592912' : '#381e15',
            catHi: light ? '#914920' : '#5e3523',
            ripple: light ? 'rgba(220, 244, 240, 0.36)' : 'rgba(94, 224, 212, 0.18)',
        };
    }
    return {
        stem: wPal.reed[0],
        dark: wPal.reed[1],
        mid: wPal.reed[2],
        hi: wPal.reed[3],
        tip: wPal.reed[4],
        plumeDark: light ? '#876f47' : '#273e48',
        plumeMid: light ? '#ba9e6a' : '#426670',
        plumeHi: light ? '#e8dab0' : '#7ba6ad',
        catDark: light ? '#331507' : '#1b0f0c',
        catMid: light ? '#5e2d15' : '#3d2217',
        catHi: light ? '#8f4c22' : '#633a27',
        ripple: light ? 'rgba(216, 242, 238, 0.30)' : 'rgba(94, 224, 212, 0.15)',
    };
}

function floraDrawWetlandWaterBase(x, y, halfSpan, rippleCol) {
    const hw = Math.max(2, Math.round(halfSpan));
    pRect(x - hw, y, hw * 2 + 1, 2, 'rgba(3, 14, 20, 0.44)');
    pRect(x - hw - 1, y + 1, hw * 2 + 3, 1, rippleCol);
}

/* HABITAT FLORA RENDERER — animated drawing for habitat plants and small scenery details. */

// ============================================================================
// BÖLÜM BAŞI: FLORA VE BİTKİ KÜMELERİNİN HAREKETLİ ÇİZİMİ
// Bitki verileri initHabitat tarafından hazırlanır; bu modül yalnızca her karede çizer.
// ============================================================================

export function drawHabitatFlora(time, hab) {
    flora.forEach(f => {
        const baseGroundY = f.baseY !== undefined ? f.baseY : getGroundY(f.x, hab.sceneProfile, pw, ph);

        if (f.type === 'pebble') {
            // BÖLÜM BAŞI: ZEMİN VE KUTUP DETAYLARI
            pRect(f.x, f.y, f.w, f.h, isLightMode ? 'rgba(15, 55, 65, 0.35)' : f.shade);

        } else if (f.type === 'cotton_grass') {
            // Delicate windswept frosted tundra sedge blades with tiny pearl frost tips (ZERO white lamps!)
            const sway = Math.sin(time * 0.0015 + f.phase) * 0.9;
            const bladeDark = isLightMode ? '#3b586e' : '#1b3552';
            const bladeMid = isLightMode ? '#5e7e94' : '#315778';
            const tipFrost = isLightMode ? '#f0f9ff' : '#bae6fd';
            pRect(f.x - 2, baseGroundY - 1, 5, 1, bladeDark);
            [-2, 0, 2].forEach((off, idx) => {
                const bh = Math.max(4, Math.min(7, Math.round(f.h * (idx === 1 ? 0.95 : 0.72))));
                for (let y = 0; y < bh; y++) {
                    const prog = y / Math.max(1, bh);
                    const sx = Math.round(f.x + off + (off * 0.45 + sway) * prog);
                    pRect(sx, baseGroundY - y, 1, 1, y < 2 ? bladeDark : bladeMid);
                }
                const tipX = Math.round(f.x + off + off * 0.45 + sway);
                pRect(tipX, baseGroundY - bh, 1, 1, tipFrost);
            });

        } else if (f.type === 'arctic_crystal') {
            // Sculpted translucent 3-spire glacial ice crystal cluster tucked in snow!
            const iceDeep = isLightMode ? '#2b5e85' : '#0e4a73';
            const iceMid = isLightMode ? '#67b4db' : '#22a6cf';
            const iceHi = isLightMode ? '#e0f4ff' : '#a5f3fc';
            const ch = Math.max(4, Math.min(8, Math.round(f.h * 0.78)));
            pRect(f.x - 3, baseGroundY - 1, 7, 2, isLightMode ? '#a8c6e3' : '#2c4a73');
            // Center tallest spire
            pRect(f.x - 1, baseGroundY - ch, 2, ch, iceMid);
            pRect(f.x - 1, baseGroundY - ch, 1, Math.max(2, ch - 1), iceHi);
            pRect(f.x + 1, baseGroundY - Math.max(2, ch - 2), 1, Math.max(2, ch - 2), iceDeep);
            // Left angled side crystal
            const lh = Math.max(3, ch - 2);
            pRect(f.x - 3, baseGroundY - lh, 2, lh, iceMid);
            pRect(f.x - 3, baseGroundY - lh, 1, lh - 1, iceHi);
            // Right short side crystal + occasional twinkle
            const rh = Math.max(2, ch - 3);
            pRect(f.x + 2, baseGroundY - rh, 2, rh, iceDeep);
            pRect(f.x + 2, baseGroundY - rh, 1, rh - 1, iceMid);
            if (Math.sin(time * 0.0028 + f.x) > 0.72) {
                pRect(f.x - 1, baseGroundY - ch - 1, 1, 1, '#ffffff');
            }

        } else if (f.type === 'arctic_berry_bush') {
            // Low snow-dusted Arctic dwarf juniper & lingonberry cushion
            const leafDeep = isLightMode ? '#14383d' : '#0a212b';
            const leafMid = isLightMode ? '#1f5252' : '#143b42';
            const snowCap = isLightMode ? '#f0f9ff' : '#b8dcf2';
            const r = Math.min(4, Math.max(3, f.r - 1));
            pRect(f.x - r, baseGroundY - 1, r * 2 + 1, 2, 'rgba(7, 13, 25, 0.30)');
            pRect(f.x - r, baseGroundY - 3, r * 2 + 1, 3, leafDeep);
            pRect(f.x - r + 1, baseGroundY - 4, r * 2 - 1, 2, leafMid);
            pRect(f.x - r + 1, baseGroundY - 5, Math.max(3, r * 2 - 2), 1, snowCap);
            pRect(f.x - 1, baseGroundY - 3, 1, 1, '#e11d48');
            pRect(f.x + 2, baseGroundY - 2, 1, 1, '#f43f5e');

            // BÖLÜM SONU: ZEMİN VE KUTUP DETAYLARI
        } else if (f.type === 'maple_bough') {
            // BÖLÜM BAŞI: AĞAÇ, SARMAŞIK VE ORMAN FLORASI (GRACEFUL SWAYING ANGLED KYOTO MOMIJI TWIG SPRAYS)
            const twigCol = isLightMode ? '#40251d' : '#1b111c';
            const leafDeep = isLightMode ? '#7d1e24' : '#3d1024';
            const leafMain = isLightMode ? f.col : '#751f36';
            const leafHi = isLightMode ? '#f29b4b' : '#ad4255';
            const sway = Math.sin(time * 0.0014 + f.phase) * 1.4;
            const dir = f.dir || 1;
            const steps = Math.max(6, Math.min(12, Math.round(f.len || 10)));
            for (let s = 0; s < steps; s++) {
                const prog = s / steps;
                const px = Math.round(f.x + dir * s * 0.95 + sway * prog);
                const py = Math.round(f.branchY + Math.pow(prog, 1.35) * 5.2);
                pRect(px, py, 1, 1, twigCol);
                if (s >= 2 && s % 3 === 0) {
                    // Delicate 5px palmate Momiji leaf tuft fluttering at the twig tip
                    const offY = (s % 6 === 0) ? -1 : 1;
                    pRect(px - 2, py + offY, 5, 1, leafDeep);
                    pRect(px - 1, py + offY - 1, 3, 2, leafMain);
                    pRect(px, py + offY - 1, 1, 1, leafHi);
                }
            }

        } else if (f.type === 'bamboo_stalk') {
<<<<<<< HEAD
            const culmShadow = isLightMode ? '#082421' : '#031114';
            const culmMid = isLightMode ? '#1a6e47' : '#0d3f3b';
            const culmHi = isLightMode ? '#3ba154' : '#186354';
            const nodeCol = isLightMode ? '#9ae067' : '#2e9676';
            const leafMid = isLightMode ? '#3ba154' : '#186354';
            const leafTip = isLightMode ? '#84d962' : '#6ee7b7';
            const segStep = 11 + ((f.x * 3) % 6);
            const segPhase = (f.x * 7) % segStep;

            pRect(f.x - 1, baseGroundY - 1, 5, 2, culmShadow);
            for (let y = 0; y < f.h; y += 2) {
                const prog = y / f.h;
                const sway = Math.sin(time * 0.0012 + f.phase) * Math.pow(prog, 1.3) * 3.4 + f.lean * y;
                const px = Math.round(f.x + sway);
                const py = baseGroundY - y;
                // 3B silindirik bambu gövdesi (sol aydınlık, orta yeşil, sağ koyu çivit gölge)
                pRect(px, py, 3, 2, culmMid);
                pRect(px, py, 1, 2, culmHi);
                pRect(px + 2, py, 1, 2, culmShadow);

                if (y > 8 && ((y + segPhase) % segStep) < 2) {
                    pRect(px - 1, py, 5, 1, nodeCol);
                    pRect(px - 1, py + 1, 5, 1, culmShadow);
                    if (((y + f.x) % 3) !== 0) {
                        const side = (((y >> 1) + f.x) & 1) === 0 ? -1 : 1;
                        const bx = side > 0 ? px + 3 : px - 1;
                        // Zarif sarkan 3 yapraklı Japon bambu demeti
                        for (let b = 0; b < 3; b++) {
                            const reach = (5 - b) * side;
                            const droop = b === 0 ? -1 : (b === 1 ? 1 : 3);
                            pRect(bx, py + (b - 1), Math.round(reach * 0.6), 1, leafMid);
                            pRect(bx + Math.round(reach * 0.5), py + droop, Math.round(reach * 0.6), 1, b === 0 ? leafTip : leafMid);
=======
            const isKoi = hab.sceneProfile === 'koi-pond';
            const culmShadow = isLightMode ? '#0b2b26' : '#05141c';
            const culmMid = isLightMode ? (isKoi ? '#246646' : '#1a6e47') : '#0c3034';
            const culmHi = isLightMode ? (isKoi ? '#4c945c' : '#3ba154') : '#184e4c';
            const nodeCol = isLightMode ? (isKoi ? '#8ac478' : '#9ae067') : '#296b5e';
            const leafMid = isLightMode ? (isKoi ? '#367a4c' : '#3ba154') : '#12423f';
            const leafTip = isLightMode ? (isKoi ? '#78b86a' : '#84d962') : '#296e62';
            const segStep = 12 + ((f.x * 3) % 5);
            const segPhase = (f.x * 7) % segStep;

            pRect(f.x - 1, baseGroundY - 1, 4, 2, culmShadow);
            let topPx = f.x;
            let topPy = baseGroundY - f.h;
            for (let y = 0; y < f.h; y += 2) {
                const prog = y / Math.max(1, f.h);
                const sway = Math.sin(time * 0.0012 + f.phase) * Math.pow(prog, 1.35) * 2.6 + f.lean * Math.pow(prog, 1.2) * f.h;
                const px = Math.round(f.x + sway);
                const py = baseGroundY - y;
                topPx = px;
                topPy = py;
                const stalkW = (isKoi && prog > 0.78) ? 1 : ((isKoi && prog > 0.45) ? 2 : 3);
                pRect(px, py, stalkW, 2, culmMid);
                pRect(px, py, 1, 2, culmHi);
                if (stalkW >= 3) pRect(px + 2, py, 1, 2, culmShadow);

                if (y > 10 && ((y + segPhase) % segStep) < 2) {
                    pRect(px - 1, py, stalkW + 1, 1, nodeCol);
                    pRect(px, py + 1, stalkW, 1, culmShadow);
                    if (prog > 0.22) {
                        const side = isKoi ? -1 : ((((y >> 1) + f.x) & 1) === 0 ? -1 : 1);
                        const bx = side > 0 ? px + stalkW : px - 1;
                        // Delicate drooping Kyoto feathery bamboo lance-leaf spray
                        const frondCount = isKoi ? 4 : 3;
                        for (let b = 0; b < frondCount; b++) {
                            const reach = (7 - b) * side;
                            const droop = b === 0 ? -2 : (b === 1 ? 0 : (b === 2 ? 2 : 4));
                            pRect(bx, py + (b - 1), Math.round(reach * 0.65), 1, b >= 2 ? culmShadow : leafMid);
                            pRect(bx + Math.round(reach * 0.55), py + droop, Math.round(reach * 0.65), 1, b === 0 ? leafTip : leafMid);
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
                        }
                    }
                }
            }
            // Feathery drooping Kyoto bamboo crown plume at top of stalk (ZERO chopped-off pole tip!)
            if (isKoi) {
                [-1, 1].forEach((side) => {
                    for (let b = 0; b < 3; b++) {
                        const reach = (7 - b * 1.5) * side;
                        const droop = b === 0 ? -2 : (b === 1 ? 0 : 2);
                        pRect(topPx, topPy + b - 1, Math.round(reach * 0.6), 1, leafMid);
                        pRect(topPx + Math.round(reach * 0.5), topPy + droop, Math.round(reach * 0.6), 1, b === 0 ? leafTip : leafMid);
                    }
                });
            }

        } else if (f.type === 'sea_vine') {
            for (let y = 0; y < f.len; y += 2) {
                const prog = y / f.len;
                const sway = Math.sin(time * 0.0014 + f.phase + y * 0.06) * (1.0 + prog * 3.5);
                const px = f.x + sway;
                const py = f.startY + y;
                pRect(px, py, 1, 2, '#0f766e');
                if (y % 6 === 0) {
                    pRect(px - 1, py, 3, 1, f.col);
                }
            }

        } else if (f.type === 'staghorn_coral') {
            const ramp = floraReefCoralRamp(f, isLightMode);
            const surge = getReefCurrent(f.x, baseGroundY, time) * 0.45;
            pRect(f.x - 4, baseGroundY, 9, 2, 'rgba(3, 10, 24, 0.40)');
            pRect(f.x - 3, baseGroundY - 2, 7, 3, ramp[0]);
            pRect(f.x - 2, baseGroundY - 3, 5, 2, ramp[1]);

            // Sculpted branching Acropora staghorn antlers with glowing growing polyp tips!
            [-1, 0, 1].forEach((b) => {
                const bh = Math.round(f.h * (b === 0 ? 1.0 : (b < 0 ? 0.80 : 0.72)));
                for (let y = 0; y < bh; y++) {
                    const prog = y / Math.max(1, bh);
                    const sway = surge * prog;
                    const px = Math.round(f.x + b * Math.pow(prog, 1.18) * 7.5 + sway);
                    const py = baseGroundY - y;
                    const col = y >= bh - 2 ? ramp[4] : (y < 4 ? ramp[0] : (prog > 0.62 ? ramp[3] : ramp[2]));
                    pRect(px, py, 2, 1, ramp[1]);
                    pRect(px, py, 1, 1, col);

                    if (b !== 0 && y >= Math.floor(bh * 0.44) && y <= Math.floor(bh * 0.44) + 5) {
                        const sub = y - Math.floor(bh * 0.44);
                        const sx = px + b * (1 + Math.floor(sub * 0.65));
                        const sy = py - sub;
                        pRect(sx, sy, 2, 1, sub >= 4 ? ramp[4] : ramp[2]);
                        pRect(sx, sy, 1, 1, sub >= 3 ? ramp[4] : ramp[3]);
                    }
                    if (b === 0 && y === Math.floor(bh * 0.56)) {
                        const dir = ((Math.round(f.x) & 1) === 0) ? 1 : -1;
                        for (let s = 1; s <= 4; s++) {
                            pRect(px + dir * s, py - s, 1, 1, s === 4 ? ramp[4] : ramp[3]);
                        }
                    }
                }
            });
            
        } else if (f.type === 'willow_frond') {
            const wPal = getWetlandPalette(isLightMode);
            const wWind = getWetlandWind(f.x, time);
            // Cohesive silky drooping weeping-willow curtain (continuous visible stem + connected leaf pairs — zero floating night dots!)
            const stemCol = wPal.willowLeaf[2];
            const leafMid = wPal.willowLeaf[3];
            const leafHi = wPal.willowLeaf[4];
            const tipCol = isLightMode ? wPal.willowLeaf[5] : wPal.willowLeaf[4];
            for (let y = 0; y < f.len; y++) {
                const prog = y / Math.max(1, f.len);
                const sway = (Math.sin(time * 0.0014 + f.phase + y * 0.045) * 1.2 + wWind * 1.55) * (0.30 + prog * 1.45);
                const px = Math.round(f.x + sway);
                const py = f.startY + y;
                pRect(px, py, 1, 1, prog > 0.80 ? leafMid : stemCol);
                if (y > 2 && y % 3 === 0) {
                    const side = (y % 6 === 0) ? -1 : 1;
                    const col = prog > 0.72 ? tipCol : (prog > 0.30 ? leafHi : leafMid);
                    pRect(px + side, py, 1, 2, col);
                    if (prog < 0.78 && y % 6 === 0) {
                        pRect(px - side, py + 1, 1, 1, leafMid);
                    }
                }
            }

        } else if (f.type === 'spanish_moss') {
            const wPal = getWetlandPalette(isLightMode);
            const wWind = getWetlandWind(f.x, time);
            const mDark = wPal.spanishMoss[0];
            const mMid = wPal.spanishMoss[1];
            const mLit = wPal.spanishMoss[2];
            const mHi = wPal.spanishMoss[3];
            for (let y = 0; y < f.len; y += 2) {
                const prog = y / Math.max(1, f.len);
                const sway = (Math.sin(time * 0.0011 + f.phase + y * 0.065) * 1.1 + wWind * 1.3) * (0.3 + prog * 1.35);
                const px = Math.round(f.x + sway);
                const py = f.startY + y;
                const width = prog < 0.38 ? 3 : (prog < 0.76 ? 2 : 1);
                pRect(px - Math.floor(width * 0.5), py, width, 2, prog < 0.3 ? mDark : mMid);
                if (y % 4 === 0) {
                    pRect(px - Math.floor(width * 0.5), py, 1, 1, prog > 0.65 ? mHi : mLit);
                }
            }

       } else if (f.type === 'canopy_vine') {
            const rPal = getRainforestPalette(isLightMode);
            const rWind = getRainforestWind(f.x, time);
            for (let y = 0; y < f.len; y += 2) {
                const progress = y / Math.max(1, f.len);
                const sway = (Math.sin(time * 0.0012 + f.phase + y * 0.04) * 1.4 + rWind * 1.6) * (0.4 + progress * 1.3);
                const px = Math.round(f.x + sway);
                const py = f.startY + y;
                pRect(px, py, 1, 2, rPal.foliage[1]);
                if (y > 4 && y % 6 === 0) {
                    const side = (y % 12 === 0) ? 1 : -1;
                    const lx = side > 0 ? px + 1 : px - 3;
                    pRect(lx, py, 3, 2, rPal.foliage[3]);
                    pRect(side > 0 ? px + 2 : px - 3, py, 2, 1, rPal.foliage[4]);
                    if (y % 18 === 0) {
                        pRect(side > 0 ? px + 2 : px - 2, py - 1, 1, 1, isLightMode ? '#f472b6' : '#5eead4');
                    }
                }
            }

        } else if (f.type === 'tropical_leaf') {
            const rPal = getRainforestPalette(isLightMode);
            const stem = rPal.foliage[0];
            const leafShadow = rPal.foliage[2];
            const leafMid = rPal.foliage[3];
            const leafSun = rPal.foliage[4];
            const sway = getRainforestWind(f.x, time) * 1.4;
            pRect(f.x - 3, baseGroundY, 7, 1, 'rgba(4, 12, 10, 0.36)');
            for (let blade = -1; blade <= 1; blade++) {
                const length = Math.round(f.h * (blade === 0 ? 1 : 0.78));
                const spread = blade * 6.5 + f.dir * 2.0;
                for (let step = 0; step < length; step++) {
                    const t = step / Math.max(1, length);
                    const arch = Math.pow(t, 1.35) * (spread + sway);
                    const droop = t > 0.76 ? Math.round((t - 0.76) * 7) : 0;
                    const cx = Math.round(f.x + arch);
                    const cy = baseGroundY - step + droop;
                    const halfW = Math.max(1, Math.round(Math.sin(t * Math.PI) * 3.0));
                    const mainCol = blade <= 0 && t > 0.45 ? leafMid : leafShadow;
                    pRect(cx - halfW, cy, halfW * 2 + 1, 1, mainCol);
                    if (halfW >= 2 && blade <= 0) {
                        pRect(cx - halfW, cy, Math.max(1, halfW - 1), 1, t > 0.58 ? leafSun : leafMid);
                    }
                    pRect(cx, cy, 1, 1, t > 0.4 ? leafSun : stem);
                }
            }
            pRect(f.x - 2, baseGroundY - 2, 4, 3, stem);

        } else if (f.type === 'monstera') {
            const rPal = getRainforestPalette(isLightMode);
            const sway = getRainforestWind(f.x, time) * 1.2;
            const stemCol = rPal.foliage[0];
            const leafDark = rPal.foliage[2];
            const leafLight = rPal.foliage[3];
            const leafRim = rPal.foliage[4];
            pRect(f.x - 4, baseGroundY, 9, 2, 'rgba(4, 12, 10, 0.38)');
            for (let blade = -2; blade <= 2; blade++) {
                const length = f.h * (blade === 0 ? 1 : (Math.abs(blade) === 1 ? 0.82 : 0.66));
                const lateralReach = blade * 6.5 * f.dir;
                for (let step = 0; step < length; step += 2) {
                    const progress = step / Math.max(1, length);
                    const centerX = Math.round(f.x + lateralReach * Math.pow(progress, 1.2) + sway * progress);
                    const droop = progress > 0.75 ? Math.round((progress - 0.75) * 6) : 0;
                    const py = baseGroundY - step + droop;
                    const halfW = Math.max(1, Math.round(Math.sin(progress * Math.PI) * 4.4));
                    const leafCol = blade * f.dir <= 0 ? leafLight : leafDark;
                    pRect(centerX - halfW, py, halfW * 2 + 1, 2, leafCol);
                    if (halfW >= 3 && progress > 0.35 && progress < 0.85) {
                        pRect(centerX - halfW, py, 2, 1, leafRim);
                    }
                    pRect(centerX, py, 1, 2, stemCol);

                    if (step > 6 && step < length - 6 && step % 8 === 0 && halfW >= 3) {
                        const cut = Math.max(1, Math.floor(halfW * 0.5));
                        pRect(centerX - cut, py, 2, 1, stemCol);
                        pRect(centerX + cut - 1, py, 2, 1, stemCol);
                    }
                }
            }
            pRect(f.x - 3, baseGroundY - 3, 7, 4, stemCol);

        } else if (f.type === 'jungle_fern') {
            const rPal = getRainforestPalette(isLightMode);
            const stemCol = rPal.foliage[0];
            const leafletDark = rPal.foliage[2];
            const leafletMid = rPal.foliage[3];
            const leafletTip = rPal.foliage[4];
            pRect(f.x - 2, baseGroundY, 5, 1, 'rgba(4, 12, 10, 0.34)');
            pRect(f.x - 2, baseGroundY - 1, 5, 2, stemCol);
            for (let frond = -2; frond <= 2; frond++) {
                const direction = frond === 0 ? (f.dir || 1) : Math.sign(frond);
                const length = Math.round(f.h * (0.68 + (2 - Math.abs(frond)) * 0.16));
                const spread = frond === 0 ? direction * 3.5 : frond * 5.2;
                for (let step = 0; step < length; step++) {
                    const t = step / Math.max(1, length);
                    const sway = getRainforestWind(f.x, time) * t * 1.2;
                    const px = Math.round(f.x + spread * Math.pow(t, 1.45) + sway);
                    const py = baseGroundY - step + Math.round(Math.pow(t, 2.4) * 4);
                    pRect(px, py, 1, 1, stemCol);
                    if (step > 2 && step % 2 === 0) {
                        const pinna = Math.max(1, Math.round(Math.sin(t * Math.PI) * 2.8));
                        const col = t > 0.68 ? leafletTip : (frond <= 0 ? leafletMid : leafletDark);
                        pRect(px - pinna, py, pinna * 2 + 1, 1, col);
                    }
                }
            }

        } else if (f.type === 'heliconia') {
            // Graceful arching Lobster-Claw Heliconia rostrata (lush paddle leaves + curving pendant bracts — ZERO straight ladder!)
            const rPal = getRainforestPalette(isLightMode);
            const sway = getRainforestWind(f.x, time) * 1.3;
            const stemCol = rPal.foliage[1];
            const leafDark = rPal.foliage[2];
            const leafHi = rPal.foliage[4];
            const dir = f.dir || 1;
            const bractDeep = isLightMode ? '#9f1239' : '#6b0f2a';
            const bractCol = isLightMode ? (f.hue === '#eab308' ? '#ea580c' : f.hue) : '#9f1239';
            const tipGold = isLightMode ? '#fde047' : '#a38928';

            pRect(f.x - 4, baseGroundY, 9, 1, 'rgba(4, 12, 10, 0.36)');
            [-1, 1].forEach(side => {
                const lh = Math.round(f.h * 0.76);
                for (let s = 0; s < lh; s++) {
                    const t = s / Math.max(1, lh);
                    const lx = Math.round(f.x + side * Math.pow(t, 1.3) * 6.5 + sway * t * 0.5);
                    const ly = baseGroundY - s + (t > 0.72 ? Math.round((t - 0.72) * 5) : 0);
                    const lw = Math.max(1, Math.round(Math.sin(t * Math.PI) * 2.4));
                    pRect(lx - lw, ly, lw * 2 + 1, 1, side < 0 ? leafHi : leafDark);
                    pRect(lx, ly, 1, 1, stemCol);
                }
            });

            // Arching curved flower stem bending gently outward at top into hanging lobster-claw bracts!
            let tipX = f.x;
            const topY = Math.round(baseGroundY - f.h);
            for (let y = 0; y < f.h; y++) {
                const prog = y / Math.max(1, f.h);
                tipX = Math.round(f.x + dir * Math.pow(prog, 1.6) * 5.5 + sway * prog);
                pRect(tipX, baseGroundY - y, 1, 1, stemCol);
            }
            // Curving drooping pendant spike with 3 staggered crimson-gold lobster-claw bracts
            for (let b = 0; b < 3; b++) {
                const bx = tipX + dir * (2 + b);
                const by = topY + 1 + b * 3;
                pRect(bx - (dir > 0 ? 1 : 0), by - 1, 2, 2, stemCol);
                pRect(dir > 0 ? bx : bx - 3, by, 4, 2, bractCol);
                pRect(dir > 0 ? bx : bx - 2, by + 1, 3, 1, bractDeep);
                pRect(dir > 0 ? bx + 3 : bx - 3, by + 1, 1, 1, tipGold);
            }

        } else if (f.type === 'epiphyte') {
            const rPal = getRainforestPalette(isLightMode);
            const x = f.x;
            const y = f.y;
            const sway = getRainforestWind(x, time) * 0.45;
            const leafDark = rPal.foliage[1];
            const leafMid = rPal.foliage[3];
            const leafHi = rPal.foliage[4];
            const bractCol = isLightMode ? f.hue : '#7e226b';
            const bractTip = isLightMode ? '#fef08a' : '#a855f7';

            [-3, -2, -1, 0, 1, 2, 3].forEach(blade => {
                for (let s = 0; s < 5; s++) {
                    const lx = Math.round(x + blade * (0.9 + s * 0.42) + sway * (s / 5));
                    const ly = y - s + Math.floor(Math.abs(blade) * 0.55);
                    pRect(lx, ly, 1, 1, s < 2 ? leafDark : (s > 3 ? leafHi : leafMid));
                }
            });
            const flX = Math.round(x + sway);
            pRect(flX - 1, y - 4, 3, 2, bractCol);
            pRect(flX, y - 5, 1, 2, bractTip);

        } else if (f.type === 'bromeliad') {
            const rPal = getRainforestPalette(isLightMode);
            const centerX = f.x;
            const leafDark = rPal.foliage[1];
            const leafMid = rPal.foliage[3];
            const leafHi = rPal.foliage[4];
            const bractCol = isLightMode ? f.hue : (f.hue === '#e11d48' ? '#881337' : '#9a3412');
            const bractTip = isLightMode ? '#facc15' : '#b45309';
            pRect(centerX - 4, baseGroundY, 9, 1, 'rgba(4, 12, 10, 0.34)');
            for (let blade = -3; blade <= 3; blade++) {
                const bh = Math.round(f.h * (0.60 + (3 - Math.abs(blade)) * 0.12));
                const dir = blade === 0 ? 1 : Math.sign(blade);
                for (let y = 0; y < bh; y++) {
                    const prog = y / Math.max(1, bh);
                    const arch = blade * 2.4 * Math.pow(prog, 1.25);
                    const droop = prog > 0.72 ? Math.round((prog - 0.72) * 4) : 0;
                    const px = Math.round(centerX + arch);
                    const py = baseGroundY - y + droop;
                    const col = Math.abs(blade) % 2 === 0 ? (prog > 0.6 ? leafHi : leafMid) : leafDark;
                    pRect(px - 1, py, 2, 1, col);
                    if (prog < 0.25) pRect(px + dir, py, 1, 1, leafDark);
                }
            }
            const bractY = Math.round(baseGroundY - f.h * 0.55);
            for (let by = 0; by < 5; by++) {
                const bw = by < 2 ? 1 : (by < 4 ? 2 : 1);
                pRect(centerX - bw, bractY - by, bw * 2 + 1, 1, bractCol);
            }
            pRect(centerX, bractY - 5, 1, 2, bractTip);

        } else if (f.type === 'orchid') {
            // Arching Rainforest Moth Orchid Spray (broad glossy leaves + graceful cascading 2-bloom spray — ZERO pink lollipop!)
            const rPal = getRainforestPalette(isLightMode);
            const stemCol = rPal.foliage[1];
            const leafDark = rPal.foliage[2];
            const leafHi = rPal.foliage[4];
            const dir = ((f.x & 1) === 0) ? 1 : -1;
            const petalMid = isLightMode ? f.hue : '#7e226b';
            const petalHi = isLightMode ? '#fbcfe8' : '#c084fc';
            const lipCol = isLightMode ? '#be185d' : '#9d174d';

            pRect(f.x - 4, baseGroundY, 9, 1, 'rgba(4, 12, 10, 0.34)');
            pRect(f.x - 5, baseGroundY - 2, 5, 2, leafDark);
            pRect(f.x - 4, baseGroundY - 3, 3, 1, leafHi);
            pRect(f.x + 1, baseGroundY - 2, 5, 2, leafDark);
            pRect(f.x + 2, baseGroundY - 3, 3, 1, leafHi);

            let topX = f.x;
            let midX = f.x;
            const hEff = Math.max(9, Math.round(f.h * 0.85));
            const midStep = Math.floor(hEff * 0.65);
            for (let y = 0; y < hEff; y++) {
                const prog = y / Math.max(1, hEff);
                const sway = getRainforestWind(f.x, time) * prog * 1.1 + dir * Math.pow(prog, 1.5) * 4.5;
                topX = Math.round(f.x + sway);
                if (y === midStep) midX = topX;
                pRect(topX, baseGroundY - y, 1, 1, stemCol);
            }
            // Cascading twin orchid blossoms along the arching spray
            const drawBloom = (bx, by) => {
                pRect(bx - 2, by, 5, 2, petalMid);
                pRect(bx - 1, by - 1, 3, 2, petalHi);
                pRect(bx, by + 1, 1, 1, lipCol);
            };
            drawBloom(midX + dir * 2, baseGroundY - midStep);
            drawBloom(topX + dir, baseGroundY - hEff + 1);

            // BÖLÜM SONU: AĞAÇ, SARMAŞIK VE ORMAN FLORASI

        } else if (f.type === 'meadow_stone') {
            // BÖLÜM BAŞI: ÇAYIR VE ÇİÇEKLİ BİTKİLER (100% KÖKLÜ & DOĞAL TONLU)
            const mPal = getMeadowPalette(isLightMode);
            pRect(f.x - f.rx, baseGroundY, f.rx * 2, 2, 'rgba(6, 10, 8, 0.45)');
            for (let dy = -f.ry; dy <= 0; dy++) {
                const span = Math.max(1, Math.round(f.rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / ((f.ry + 1) * (f.ry + 1))))));
                pRect(f.x - span, baseGroundY + dy, span * 2, 1, dy === 0 ? mPal.rock[0] : mPal.rock[2]);
                if (dy < 0) pRect(f.x - span, baseGroundY + dy, Math.max(1, span), 1, mPal.rock[3]);
                if (dy === -f.ry) {
                    pRect(f.x - span + 1, baseGroundY + dy, Math.max(1, span * 2 - 2), 1, mPal.rock[4]);
                    if (f.hasMoss) {
                        pRect(f.x - Math.floor(span * 0.6), baseGroundY + dy, Math.max(2, Math.floor(span * 1.1)), 1, mPal.grass[2]);
                    }
                }
            }

        } else if (f.type === 'meadow_fern') {
            const mPal = getMeadowPalette(isLightMode);
            const wind = getMeadowWind(f.x, time);
            pRect(f.x - 2, baseGroundY, 5, 2, 'rgba(6, 10, 8, 0.35)');
            pRect(f.x - 2, baseGroundY - 1, 5, 2, mPal.grass[0]);
            [-1, 0, 1].forEach((frond) => {
                const fh = Math.round(f.h * (frond === 0 ? 1 : 0.78));
                for (let y = 0; y < fh; y++) {
                    const prog = y / Math.max(1, fh);
                    const arch = Math.pow(prog, 1.35) * (frond * 5 + f.dir * 1.5) + wind * prog * 1.3;
                    const px = Math.round(f.x + arch);
                    const py = baseGroundY - y;
                    pRect(px, py, 1, 1, mPal.grass[1]);
                    if (y > 1 && y % 2 === 0 && y < fh - 1) {
                        const pwLeaf = Math.max(1, Math.round((1 - prog) * 2.5));
                        pRect(px - pwLeaf, py, pwLeaf * 2 + 1, 1, frond <= 0 ? mPal.grass[3] : mPal.grass[2]);
                    }
                }
            });

        } else if (f.type === 'meadow_tuft') {
            const mPal = getMeadowPalette(isLightMode);
            const wind = getMeadowWind(f.x, time) * 1.4;
            pRect(f.x - 2, baseGroundY, 5, 1, mPal.grass[0]);
            [-2, -1, 0, 1, 2].forEach((b, bIdx) => {
                const bh = Math.max(3, f.h - Math.abs(b));
                for (let y = 0; y < bh; y++) {
                    const prog = y / Math.max(1, bh);
                    const bx = Math.round(f.x + b + (b * 0.55 + wind) * prog);
                    const col = y === bh - 1 ? mPal.grass[4] : (bIdx % 2 === 0 ? mPal.grass[3] : mPal.grass[1]);
                    pRect(bx, baseGroundY - y, 1, 1, col);
                }
            });
            if (f.hasClover) {
                const cx = Math.round(f.x + wind * 0.5);
                const cy = baseGroundY - Math.max(2, Math.floor(f.h * 0.58));
                pRect(cx - 1, cy, 3, 1, mPal.grass[2]);
                pRect(cx - 1, cy - 1, 3, 1, isLightMode ? f.cloverCol : '#8f9cab');
                pRect(cx, cy - 2, 1, 1, isLightMode ? '#efece0' : '#bac6d4');
            }

        } else if (f.type === 'sunflower') {
            const mPal = getMeadowPalette(isLightMode);
            f._bend = (f._bend || 0) * 0.84 + (f.beeWeight ? 1.4 : 0) * 0.16;
            f.beeWeight = 0;
            const wind = getMeadowWind(f.x, time) * 1.8 + f._bend * 0.6;
            const effH = Math.max(8, Math.round(f.h - f._bend));
            let topX = f.x;
            const topY = baseGroundY - effH;

            pRect(f.x - 2, baseGroundY, 5, 2, 'rgba(6, 10, 8, 0.36)');
            pRect(f.x - 2, baseGroundY - 1, 5, 2, mPal.grass[0]);
            pRect(f.x - 3, baseGroundY - 2, 2, 1, mPal.grass[2]);
            pRect(f.x + 2, baseGroundY - 2, 2, 1, mPal.grass[2]);

            for (let y = 0; y < effH; y++) {
                const prog = y / Math.max(1, effH);
                const px = Math.round(f.x + wind * Math.pow(prog, 1.3));
                const py = baseGroundY - y;
                if (y === effH - 1) topX = px;
                pRect(px, py, 2, 1, mPal.grass[1]);
                pRect(px, py, 1, 1, mPal.grass[3]);
                if (y === Math.floor(effH * 0.38) || y === Math.floor(effH * 0.64)) {
                    const side = y === Math.floor(effH * 0.64) ? -1 : 1;
                    pRect(px + side, py, 3 * side, 1, mPal.grass[2]);
                    pRect(px + side, py - 1, 2 * side, 1, mPal.grass[3]);
                }
            }
            const hr = f.headR || 3;
            pRect(topX - 1, topY + 2, 3, 2, mPal.grass[1]);
            const petalDark = isLightMode ? '#a87d2e' : '#7a612d';
            const petalMid = isLightMode ? '#cfa042' : '#a3823b';
            const petalHi = isLightMode ? '#e6c268' : '#c9a653';
            const seedDark = isLightMode ? '#3b2616' : '#241a18';
            const seedMid = isLightMode ? '#5e3f24' : '#3d2d25';
            for (let dy = -hr; dy <= hr; dy++) {
                for (let dx = -hr; dx <= hr; dx++) {
                    const d2 = dx * dx + dy * dy;
                    if (d2 <= 2) {
                        pRect(topX + dx, topY + dy, 1, 1, (dx + dy) % 2 === 0 ? seedDark : seedMid);
                    } else if (d2 <= hr * hr + 1) {
                        const col = dy < 0 ? petalHi : ((dx + dy) % 2 === 0 ? petalMid : petalDark);
                        pRect(topX + dx, topY + dy, 1, 1, col);
                    }
                }
            }
            f.tipX = topX;
            f.tipY = topY;

        } else if (f.type === 'foxglove' || f.type === 'loosestrife') {
            const isMeadow = hab.sceneProfile === 'meadow';
            const isBot = hab.sceneProfile === 'botanical';
<<<<<<< HEAD
            const mPal = isMeadow ? getMeadowPalette(isLightMode) : (isBot ? getBotanicalPalette(isLightMode) : null);
            const weight = (f.beeWeight || f.bflyWeight) ? 1.3 : 0;
            f._bend = (f._bend || 0) * 0.84 + weight * 0.16;
            f.beeWeight = 0;
            f.bflyWeight = 0;
            const stemShade = isMeadow
                ? mPal.grass[1]
                : (isBot ? mPal.foliage[2] : (isLightMode ? '#15803d' : '#115e59'));
            const rosetteCol = isMeadow
                ? mPal.grass[2]
                : (isBot ? mPal.foliage[3] : (isLightMode ? '#16a34a' : '#0f5138'));
            const bellCol = isMeadow
                ? (isLightMode ? f.hue : '#6d698c')
                : f.hue;
            const bellRim = isMeadow
                ? (isLightMode ? '#dfd8cc' : '#9ea4bd')
                : (isBot ? mPal.wisteria[5] : '#fdf4ff');
            const wind = isMeadow
                ? (getMeadowWind(f.x, time) * 1.8 + f._bend * 0.6)
                : (isBot ? (getBotanicalWind(f.x, time) * 1.5 + f._bend * 0.6) : Math.sin(time * 0.0017 + f.phase) * 2.4);
            const effH = Math.max(7, Math.round(f.h - f._bend));
            let topX = f.x;

            pRect(f.x - 2, baseGroundY, 5, 2, 'rgba(6, 10, 8, 0.34)');
            pRect(f.x - 3, baseGroundY - 1, 7, 2, stemShade);
            pRect(f.x - 4, baseGroundY - 2, 3, 1, rosetteCol);
            pRect(f.x + 2, baseGroundY - 2, 3, 1, rosetteCol);

            for (let y = 0; y < effH; y++) {
                const prog = y / Math.max(1, effH);
                const px = Math.round(f.x + wind * Math.pow(prog, 1.3));
                const py = baseGroundY - y;
                topX = px;
                pRect(px, py, 1, 1, stemShade);

                if (y === Math.floor(effH * 0.25)) {
                    const lSide = y % 2 === 0 ? -2 : 1;
                    pRect(px + lSide, py, 2, 1, rosetteCol);
                }

                if (prog > 0.40 && y % 3 === 0) {
                    const side = (y % 6 === 0) ? -1 : 1;
                    pRect(px + side, py, 1, 1, stemShade);
                    if (prog > 0.85) {
                        pRect(px + side, py, 2, 1, bellCol);
                    } else {
                        const bellX = px + (side < 0 ? -2 : 1);
                        pRect(bellX, py, 2, 2, bellCol);
                        pRect(bellX + (side < 0 ? 0 : 1), py, 1, 1, bellRim);
=======
            const isWet = hab.sceneProfile === 'wetland';
            if (isWet && f.type === 'loosestrife') {
                // Arching Purple Marsh Loosestrife (Lythrum salicaria) — depth-scaled curved leafy stem + tapered magenta spire!
                const wPal = getWetlandPalette(isLightMode);
                const wp = floraWetPalette(wPal, f.depth || 'mid', isLightMode);
                const sc = f.scale || 1;
                f._bend = (f._bend || 0) * 0.85 + (f.dflyWeight ? 1.2 : 0) * 0.15;
                f.dflyWeight = 0;
                const effH = Math.max(11, Math.round(f.h - f._bend));
                const wWind = getWetlandWind(f.x, time) * (1.2 + sc * 0.7) + f._bend * 0.5;
                const lean = (f.lean || 0) * effH;
                const bellDeep = f.depth === 'far'
                    ? (isLightMode ? '#765884' : '#32294a')
                    : (isLightMode ? '#742878' : '#40225e');
                const bellCol = f.depth === 'far'
                    ? (isLightMode ? '#9c78ac' : '#4f3d6e')
                    : (isLightMode ? '#a84ba6' : '#65388a');
                const bellRim = f.depth === 'far'
                    ? (isLightMode ? '#ccb0d6' : '#7a659c')
                    : (isLightMode ? '#e5b8e8' : '#a17ac4');

                floraDrawWetlandWaterBase(f.x, baseGroundY, 2 + sc * 1.5, wp.ripple);
                pRect(f.x - 2, baseGroundY - 1, 5, 2, wp.stem);
                // Arching lower willow-like marsh leaves at base
                [-1, 1].forEach((side) => {
                    const lh = Math.max(4, Math.round(effH * 0.34));
                    for (let ly = 0; ly < lh; ly++) {
                        const lp = ly / lh;
                        const lx = Math.round(f.x + side * Math.pow(lp, 1.35) * (4.5 * sc));
                        pRect(lx, baseGroundY - ly, 1, 1, side < 0 ? wp.hi : wp.mid);
                    }
                });

                let topX = f.x;
                for (let y = 0; y < effH; y++) {
                    const prog = y / Math.max(1, effH);
                    const px = Math.round(f.x + lean * Math.pow(prog, 1.45) + wWind * Math.pow(prog, 1.3));
                    const py = baseGroundY - y;
                    topX = px;
                    pRect(px, py, 1, 1, prog < 0.45 ? wp.stem : wp.mid);
                    if (prog > 0.16 && prog < 0.50 && y % 4 === 0) {
                        const s = ((y >> 2) & 1) === 0 ? -1 : 1;
                        pRect(px + s, py, Math.max(1, Math.round(2 * sc)) * s, 1, wp.hi);
                    }
                    if (prog >= 0.48) {
                        const sp = (prog - 0.48) / 0.52;
                        const rad = Math.max(1, Math.round((1.5 - sp * 1.1) * Math.max(0.8, sc)));
                        if (y % 2 === 0) {
                            pRect(px - rad, py, rad * 2 + 1, 1, bellDeep);
                            pRect(px - Math.max(0, rad - 1), py, Math.max(1, rad * 2 - 1), 1, bellCol);
                        } else {
                            pRect(px - Math.max(0, rad - 1), py, Math.max(1, rad), 1, bellRim);
                        }
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
                    }
                }
                pRect(topX, baseGroundY - effH - 1, 1, 2, bellRim);
                f.tipX = topX;
                f.tipY = baseGroundY - effH - 1;
            } else {
                const mPal = isMeadow ? getMeadowPalette(isLightMode) : (isBot ? getBotanicalPalette(isLightMode) : null);
                const weight = (f.beeWeight || f.bflyWeight) ? 1.3 : 0;
                f._bend = (f._bend || 0) * 0.84 + weight * 0.16;
                f.beeWeight = 0;
                f.bflyWeight = 0;
                const stemShade = isMeadow
                    ? mPal.grass[1]
                    : (isBot ? mPal.foliage[2] : (isLightMode ? '#15803d' : '#115e59'));
                const rosetteCol = isMeadow
                    ? mPal.grass[2]
                    : (isBot ? mPal.foliage[3] : (isLightMode ? '#16a34a' : '#0f5138'));
                const bellCol = isMeadow
                    ? (isLightMode ? f.hue : '#6d698c')
                    : f.hue;
                const bellRim = isMeadow
                    ? (isLightMode ? '#dfd8cc' : '#9ea4bd')
                    : (isBot ? mPal.wisteria[5] : '#fdf4ff');
                const wind = isMeadow
                    ? (getMeadowWind(f.x, time) * 1.8 + f._bend * 0.6)
                    : (isBot ? (getBotanicalWind(f.x, time) * 1.5 + f._bend * 0.6) : Math.sin(time * 0.0017 + f.phase) * 2.4);
                const effH = Math.max(7, Math.round(f.h - f._bend));
                let topX = f.x;

                pRect(f.x - 2, baseGroundY, 5, 2, 'rgba(6, 10, 8, 0.34)');
                pRect(f.x - 3, baseGroundY - 1, 7, 2, stemShade);
                pRect(f.x - 4, baseGroundY - 2, 3, 1, rosetteCol);
                pRect(f.x + 2, baseGroundY - 2, 3, 1, rosetteCol);

                for (let y = 0; y < effH; y++) {
                    const prog = y / Math.max(1, effH);
                    const px = Math.round(f.x + wind * Math.pow(prog, 1.3));
                    const py = baseGroundY - y;
                    topX = px;
                    pRect(px, py, 1, 1, stemShade);

                    if (y === Math.floor(effH * 0.25)) {
                        const lSide = y % 2 === 0 ? -2 : 1;
                        pRect(px + lSide, py, 2, 1, rosetteCol);
                    }

                    if (prog > 0.40 && y % 3 === 0) {
                        const side = (y % 6 === 0) ? -1 : 1;
                        pRect(px + side, py, 1, 1, stemShade);
                        if (prog > 0.85) {
                            pRect(px + side, py, 2, 1, bellCol);
                        } else {
                            const bellX = px + (side < 0 ? -2 : 1);
                            pRect(bellX, py, 2, 2, bellCol);
                            pRect(bellX + (side < 0 ? 0 : 1), py, 1, 1, bellRim);
                        }
                    }
                }
                pRect(topX, baseGroundY - effH - 1, 1, 2, bellCol);
                f.tipX = topX;
                f.tipY = baseGroundY - effH;
            }
<<<<<<< HEAD
            pRect(topX, baseGroundY - effH - 1, 1, 2, bellCol);
            f.tipX = topX;
            f.tipY = baseGroundY - effH;
=======
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)

       } else if (f.type === 'buddleia') {
            const bPal = getBotanicalPalette(isLightMode);
            f._bend = (f._bend || 0) * 0.84 + (f.bflyWeight ? 1.4 : 0) * 0.16;
            f.bflyWeight = 0;
            const stemCol = bPal.foliage[2];
            const leafCol = bPal.foliage[3];
            const bWind = getBotanicalWind(f.x, time) * 1.2 + f._bend * 0.6;
            const effH = Math.max(10, Math.round(f.h - f._bend));
            let tipX = f.x;
            let tipY = baseGroundY - effH;

            pRect(f.x - 5, baseGroundY, 11, 2, 'rgba(4, 8, 14, 0.32)');
            pRect(f.x - 4, baseGroundY - 3, 9, 3, bPal.foliage[0]);
            pRect(f.x - 3, baseGroundY - 4, 7, 2, stemCol);

            // Arching multi-spray butterfly bush panicles (natural soft orchid/lilac plumes!)
            [-0.4, 0.35].forEach((branchTilt, bIdx) => {
                const bh = bIdx === 0 ? effH : Math.round(effH * 0.78);
                for (let y = 2; y < bh; y++) {
                    const prog = y / bh;
                    const sway = bWind * Math.pow(prog, 1.3) + ((f.tilt || 0) + branchTilt) * y * 0.55;
                    const px = Math.round(f.x + sway);
                    const py = baseGroundY - y;
                    if (bIdx === 0) { tipX = px; tipY = py; }
                    pRect(px, py, 1, 1, stemCol);
                    if (y % 4 === 0 && prog < 0.6) {
                        pRect(px - 2, py, 2, 1, leafCol);
                        pRect(px + 1, py, 2, 1, leafCol);
                    }
                    if (prog > 0.55 && y % 2 === 0) {
                        const rad = prog < 0.78 ? 2 : 1;
                        pRect(px - rad, py, rad * 2 + 1, 2, bPal.wisteria[2]);
                        pRect(px - Math.max(0, rad - 1), py, rad * 2, 1, f.hue);
                        if (y % 4 === 0) pRect(px, py, 1, 1, bPal.wisteria[5]);
                    }
                }
            });
            f.tipX = tipX;
            f.tipY = tipY;

        } else if (f.type === 'hydrangea') {
            const bPal = getBotanicalPalette(isLightMode);
            f._bend = (f._bend || 0) * 0.84 + (f.bflyWeight ? 1.1 : 0) * 0.16;
            f.bflyWeight = 0;
            const sway = getBotanicalWind(f.x, time) * 0.75 + f._bend * 0.4;
            const r = Math.max(4, Math.round(f.r || 6));
            const cx = Math.round(f.x + sway);
            const cy = baseGroundY - r - 3;

            pRect(f.x - r - 3, baseGroundY, (r + 3) * 2, 2, 'rgba(4, 8, 14, 0.36)');
            // Layered scalloped garden foliage mound cupping the hydrangea umbels
            for (let by = 0; by < 6; by++) {
                const bw = r + 4 - Math.floor(by * 0.6);
                const ox = Math.round(f.x - bw + sway * (by / 10));
                pRect(ox, baseGroundY - by, bw * 2, 1, by < 2 ? bPal.foliage[0] : (by < 4 ? bPal.foliage[1] : bPal.foliage[2]));
            }
            [-r + 1, 0, r - 1].forEach((lx) => {
                pRect(f.x + lx - 2, baseGroundY - 6, 4, 2, bPal.foliage[2]);
                pRect(f.x + lx - 1, baseGroundY - 7, 3, 1, bPal.foliage[3]);
            });

            // 3 staggered organic painterly flower umbels (zero geometric grid!)
            const umbels = [
                { ox: -Math.round(r * 0.48), oy: 1, ur: Math.max(3, Math.round(r * 0.62)) },
                { ox: Math.round(r * 0.46), oy: 2, ur: Math.max(3, Math.round(r * 0.58)) },
                { ox: 0, oy: -2, ur: Math.max(3, Math.round(r * 0.72)) },
            ];
            umbels.forEach((u, uIdx) => {
                const ux = cx + u.ox;
                const uy = cy + u.oy;
                for (let dy = -u.ur; dy <= u.ur; dy++) {
                    const span = Math.round(u.ur * Math.sqrt(Math.max(0, 1 - (dy * dy) / (u.ur * u.ur))));
                    for (let dx = -span; dx <= span; dx++) {
                        const n = ((Math.abs(dx * 7 + dy * 13 + f.x + uIdx)) % 11) / 11;
                        if (Math.abs(dx) === span && n < 0.45) continue;
                        const lit = (-dx - dy) / Math.max(1, u.ur * 2) + (n - 0.5) * 0.55;
                        const col = lit > 0.34 ? bPal.wisteria[5] : (lit > 0.05 ? f.hue : (lit > -0.22 ? bPal.wisteria[2] : bPal.foliage[1]));
                        pRect(ux + dx, uy + dy, 1, 1, col);
                    }
                }
                pRect(ux - 1, uy - 1, 1, 1, bPal.gold[4]);
            });
            f.tipX = cx;
            f.tipY = cy - r - 1;

        } else if (f.type === 'botanical_rose') {
            const bPal = getBotanicalPalette(isLightMode);
            f._bend = (f._bend || 0) * 0.84 + (f.bflyWeight ? 1.0 : 0) * 0.16;
            f.bflyWeight = 0;
            const wind = Math.round(getBotanicalWind(f.x, time) * 0.55 + f._bend * 0.35);
            const rRamp = f.variant === 1 ? bPal.roseBlush : (f.variant === 2 ? bPal.wisteria : bPal.rose);
            const h = Math.max(7, Math.round(f.h || 9));

            // Lush multi-bloom English Rose shrub mound (NOT a lollipop stick!)
            pRect(f.x - 6, baseGroundY, 13, 2, 'rgba(4, 8, 14, 0.34)');
            for (let by = 0; by < h; by++) {
                const prog = by / h;
                const span = Math.max(2, Math.round(6 - prog * 3.5));
                const col = by < 2 ? bPal.foliage[0] : (by < 5 ? bPal.foliage[1] : bPal.foliage[2]);
                pRect(f.x - span + Math.round(wind * prog), baseGroundY - by, span * 2 + 1, 1, col);
            }
            pRect(f.x - 4 + wind, baseGroundY - h + 2, 3, 2, bPal.foliage[3]);
            pRect(f.x + 2 + wind, baseGroundY - h + 3, 3, 2, bPal.foliage[3]);

            const buds = [
                { ox: -3, oy: -4 },
                { ox: 0, oy: -h },
                { ox: 3, oy: -5 },
            ];
            buds.forEach((b) => {
                const bx = f.x + b.ox + wind;
                const by = baseGroundY + b.oy;
                pRect(bx - 1, by - 1, 3, 3, rRamp[1]);
                pRect(bx - 1, by - 1, 2, 2, rRamp[3]);
                pRect(bx, by - 1, 1, 1, rRamp[4]);
            });
            f.tipX = f.x + wind;
            f.tipY = baseGroundY - h - 1;

        } else if (f.type === 'meadow') {
            const mPal = getMeadowPalette(isLightMode);
            f._bend = (f._bend || 0) * 0.84 + (f.beeWeight ? 1.4 : 0) * 0.16;
            f.beeWeight = 0;
            const stemShade = mPal.grass[1];
            const leafAccent = mPal.grass[3];
            const wind = getMeadowWind(f.x, time) * 1.7 + f._bend * 0.55;
            const maxH = Math.max(5, Math.round(f.h - f._bend));
            let topX = f.x;

            // Grounded contact shadow & basal turf leaves (zero floating stems!)
            pRect(f.x - 2, baseGroundY, 5, 1, 'rgba(6, 10, 8, 0.34)');
            pRect(f.x - 1, baseGroundY - 1, 3, 2, mPal.grass[0]);
            pRect(f.x - 2, baseGroundY - 2, 1, 2, leafAccent);
            pRect(f.x + 2, baseGroundY - 2, 1, 2, leafAccent);

            for (let y = 0; y < maxH; y++) {
                const prog = y / Math.max(1, maxH);
                const px = Math.round(f.x + wind * Math.pow(prog, 1.35));
                const py = baseGroundY - y;
                topX = px;
                pRect(px, py, 1, 1, stemShade);

                if (y === Math.floor(maxH * 0.44)) {
                    const side = (f.x % 2 === 0) ? -1 : 1;
                    pRect(px + side, py, 2 * side, 1, leafAccent);
                }

                if (f.hasBloom && f.kind === 'lavender' && y > maxH - 7 && y % 2 === 0) {
                    const lavDeep = isLightMode ? '#74638c' : '#52527a';
                    const lavLit = isLightMode ? '#9c8cb5' : '#7b7ea6';
                    pRect(px - 1, py, 3, 1, y >= maxH - 3 ? lavLit : lavDeep);
                    if (y === maxH - 1) pRect(px, py - 1, 1, 1, isLightMode ? '#cbc0d9' : '#a8aec9');
                }
            }

            const headY = baseGroundY - maxH;
            if (f.hasBloom) {
                if (f.kind === 'daisy') {
                    pRect(topX - 1, headY + 1, 3, 1, stemShade);
                    pRect(topX - 2, headY - 1, 5, 2, isLightMode ? '#ded9c5' : '#9eabba');
                    pRect(topX - 1, headY - 2, 3, 3, isLightMode ? '#f0ece0' : '#c6d2de');
                    pRect(topX, headY - 1, 1, 1, isLightMode ? '#c9963a' : '#b89444');
                } else if (f.kind === 'poppy') {
                    pRect(topX - 1, headY + 1, 3, 1, stemShade);
                    pRect(topX - 2, headY - 1, 5, 2, isLightMode ? '#963b34' : '#6e323b');
                    pRect(topX - 2, headY - 2, 5, 2, isLightMode ? '#b85046' : '#8c444e');
                    pRect(topX, headY - 1, 1, 1, '#1f1617');
                } else if (f.kind === 'buttercup') {
                    pRect(topX - 1, headY + 1, 3, 1, stemShade);
                    pRect(topX - 2, headY - 1, 5, 2, isLightMode ? '#b88930' : '#856c35');
                    pRect(topX - 1, headY - 2, 3, 2, isLightMode ? '#deb859' : '#b3954d');
                    pRect(topX, headY - 2, 1, 1, isLightMode ? '#f0dca0' : '#d6c183');
                } else if (f.kind === 'echinacea') {
                    pRect(topX - 1, headY + 1, 3, 1, stemShade);
                    pRect(topX - 2, headY, 5, 1, isLightMode ? '#a87082' : '#6e5673');
                    pRect(topX - 1, headY - 1, 3, 2, isLightMode ? '#7a4b2b' : '#4a3533');
                } else if (f.kind === 'nightbloom') {
                    pRect(topX - 1, headY + 1, 3, 1, stemShade);
                    pRect(topX - 2, headY - 1, 5, 2, '#5a87a8');
                    pRect(topX - 1, headY - 2, 3, 2, '#8eb8d4');
                }
            }
            f.tipX = topX;
            f.tipY = headY;

            // BÖLÜM SONU: ÇAYIR VE ÇİÇEKLİ BİTKİLER
        } else if (f.type === 'carpet_tuft') {
            // BÖLÜM BAŞI: SULAK ALAN VE AKVARYUM BİTKİLERİ (MONTE CARLO HALISI, CRYPTOCORYNE, AMAZON SWORD, VAL, LUDWIGIA & PISTIA)
            const bPal = getBettaPalette(isLightMode);
            const flow = getBettaCurrent(f.x, baseGroundY, time) * 0.45;
            pRect(f.x - f.w, baseGroundY, f.w * 2, 1, 'rgba(2, 10, 16, 0.42)');
            pRect(f.x - f.w, baseGroundY - 1, f.w * 2, 2, bPal.moss[1]);
            pRect(f.x - f.w + 1 + Math.round(flow), baseGroundY - f.h, Math.max(2, f.w * 2 - 2), f.h, bPal.moss[3]);
            pRect(f.x - 1 + Math.round(flow), baseGroundY - f.h, Math.max(2, f.w - 1), 1, bPal.moss[4]);
            if (f.hasPearl && isLightMode) {
                pRect(f.x + Math.round(flow), baseGroundY - f.h - 1, 1, 1, 'rgba(232, 254, 255, 0.85)');
            }

        } else if (f.type === 'crypt_bush') {
            // NEW: Wavy Bronze-Crimson Cryptocoryne wendtii rosette nestled in ADA aquasoil!
            const bPal = getBettaPalette(isLightMode);
            const sc = f.scale || 1;
            const flow = getBettaCurrent(f.x, baseGroundY, time) * 0.9;
            const cDeep = isLightMode ? '#3b181c' : '#210e16';
            const cDark = isLightMode ? '#5e2824' : '#381920';
            const cMid = isLightMode ? '#87422e' : '#572a2e';
            const cLit = isLightMode ? '#b56c42' : '#7d4645';
            const cRim = isLightMode ? '#d99e62' : '#a87066';

            pRect(f.x - Math.round(4 * sc), baseGroundY, Math.round(8 * sc + 1), 2, 'rgba(2, 10, 16, 0.45)');
            pRect(f.x - 3, baseGroundY - 2, 7, 3, cDeep);
            [-2, -1, 0, 1, 2].forEach((b) => {
                const bh = Math.max(8, Math.round(f.h * (b === 0 ? 1 : (Math.abs(b) === 1 ? 0.86 : 0.68))));
                const spread = b * 4.4 * sc;
                for (let y = 0; y < bh; y++) {
                    const p = y / Math.max(1, bh);
                    const undul = Math.sin(p * Math.PI * 3.0 + b) * 0.8;
                    const cx = Math.round(f.x + spread * Math.pow(p, 1.25) + flow * p + undul);
                    const droop = p > 0.68 ? Math.round((p - 0.68) * 6.5 * sc) : 0;
                    const cy = baseGroundY - y + droop;
                    const halfW = Math.max(1, Math.round(Math.sin(p * Math.PI * 0.92) * (2.6 * sc)));
                    pRect(cx - halfW, cy, halfW * 2 + 1, 1, b <= 0 ? cMid : cDark);
                    if (halfW >= 2 && b <= 0 && p > 0.35) {
                        pRect(cx - halfW, cy, Math.max(1, halfW), 1, p > 0.72 ? cRim : cLit);
                    }
                    pRect(cx, cy, 1, 1, p < 0.3 ? cDeep : cLit);
                }
            });

        } else if (f.type === 'amazon_sword') {
<<<<<<< HEAD
            const crownCol = isLightMode ? '#082830' : '#081d2e';
            const bladeShadow = isLightMode ? '#0f4a47' : '#0f3647';
            const bladeMid = isLightMode ? '#18755c' : '#185761';
            const bladeSun = isLightMode ? '#30ab6b' : '#25807d';
            const bladeRim = isLightMode ? '#72de7e' : '#7ef5df';
            pRect(f.x - 4, baseGroundY - 2, 9, 3, crownCol);
            [-2, -1, 0, 1, 2].forEach((b) => {
                const bh = Math.round(f.h * (b === 0 ? 1 : (Math.abs(b) === 1 ? 0.88 : 0.72)));
                const spread = b * 5.2;
                for (let y = 0; y < bh; y++) {
                    const prog = y / Math.max(1, bh);
                    const sway = Math.sin(time * 0.0014 + f.phase + b * 0.45) * Math.pow(prog, 1.3) * 2.8;
                    const arch = spread * Math.pow(prog, 1.25);
                    const droop = prog > 0.72 ? Math.round((prog - 0.72) * 8) : 0;
                    const cx = Math.round(f.x + arch + sway);
                    const cy = baseGroundY - y + droop;
                    const halfW = Math.max(1, Math.round(Math.sin(prog * Math.PI * 0.94) * 3.8));
=======
            const bPal = getBettaPalette(isLightMode);
            const sc = f.scale || 1;
            const flow = getBettaCurrent(f.x, baseGroundY, time) * 1.1;
            const crownCol = bPal.stemGreen[0];
            const bladeShadow = bPal.stemGreen[1];
            const bladeMid = bPal.stemGreen[2];
            const bladeSun = bPal.stemGreen[3];
            const bladeRim = bPal.stemGreen[4];
            pRect(f.x - Math.round(4 * sc), baseGroundY, Math.round(8 * sc + 1), 2, 'rgba(2, 10, 16, 0.44)');
            pRect(f.x - 4, baseGroundY - 2, 9, 3, crownCol);
            [-2, -1, 0, 1, 2].forEach((b) => {
                const bh = Math.round(f.h * (b === 0 ? 1 : (Math.abs(b) === 1 ? 0.88 : 0.72)));
                const spread = b * 5.2 * sc;
                for (let y = 0; y < bh; y++) {
                    const prog = y / Math.max(1, bh);
                    const sway = (Math.sin(time * 0.0014 + f.phase + b * 0.45) * 1.6 + flow) * Math.pow(prog, 1.3);
                    const arch = spread * Math.pow(prog, 1.25);
                    const droop = prog > 0.72 ? Math.round((prog - 0.72) * 8 * sc) : 0;
                    const cx = Math.round(f.x + arch + sway);
                    const cy = baseGroundY - y + droop;
                    const halfW = Math.max(1, Math.round(Math.sin(prog * Math.PI * 0.94) * (3.5 * sc)));
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
                    const fillCol = b < 0 ? bladeSun : (b === 0 ? bladeMid : bladeShadow);
                    pRect(cx - halfW, cy, halfW * 2 + 1, 1, fillCol);
                    if (halfW >= 2 && b <= 0 && prog > 0.30 && prog < 0.88) {
                        pRect(cx - halfW, cy, 1, 1, bladeRim);
                    }
                    pRect(cx, cy, 1, 1, prog < 0.35 ? crownCol : bladeSun);
                }
            });

        } else if (f.type === 'hornwort') {
<<<<<<< HEAD
            const stemDark = isLightMode ? '#0f4a47' : '#0f3647';
            const plumeMid = isLightMode ? '#18755c' : '#185761';
            const plumeHi = isLightMode ? '#30ab6b' : '#3eb3a1';
            const plumeTip = !isLightMode ? f.glowCol : '#cbf79c';
            pRect(f.x - 2, baseGroundY - 1, 5, 2, stemDark);
            for (let y = 0; y < f.h; y++) {
                const prog = y / Math.max(1, f.h);
                const sway = Math.sin(time * 0.0016 + f.phase + y * 0.05) * Math.pow(prog, 1.25) * 4.5;
                const px = Math.round(f.x + sway);
                const py = baseGroundY - y;
                if (py < 6) break;
                pRect(px, py, 1, 1, stemDark);
                // Natural staggered broadleaf fern-like fronds instead of ladder rungs
                if (y > 4 && y % 6 === 0) {
                    const side = (((y / 6) | 0) & 1) === 0 ? -1 : 1;
                    const leafLen = Math.max(3, Math.round((f.whorlSpan + 1) * (1.0 - prog * 0.30)));
                    for (let d = 1; d <= leafLen; d++) {
                        const lx = px + side * d;
                        const ly = py - Math.round(Math.sin((d / leafLen) * Math.PI) * 2.2);
                        pRect(lx, ly, 1, d < leafLen ? 2 : 1, d <= 2 ? plumeMid : (d === leafLen ? plumeTip : plumeHi));
                    }
                    // Smaller counter-leaf on opposite side
=======
            const bPal = getBettaPalette(isLightMode);
            const flow = getBettaCurrent(f.x, baseGroundY - f.h * 0.5, time) * 1.6;
            const stemDark = bPal.stemGreen[0];
            const plumeMid = f.depth === 'far' ? bPal.farPlant[2] : bPal.stemGreen[2];
            const plumeHi = f.depth === 'far' ? bPal.farPlant[3] : bPal.stemGreen[3];
            const plumeTip = isLightMode ? bPal.stemGreen[4] : bPal.buce[4];
            pRect(f.x - 2, baseGroundY - 1, 5, 2, stemDark);
            for (let y = 0; y < f.h; y++) {
                const prog = y / Math.max(1, f.h);
                const sway = (Math.sin(time * 0.0015 + f.phase + y * 0.045) * 2.4 + flow) * Math.pow(prog, 1.25);
                const px = Math.round(f.x + sway);
                const py = baseGroundY - y;
                if (py < 8) break;
                pRect(px, py, 1, 1, stemDark);
                if (y > 4 && y % 6 === 0) {
                    const side = (((y / 6) | 0) & 1) === 0 ? -1 : 1;
                    const leafLen = Math.max(3, Math.round((f.whorlSpan + 1) * (1.0 - prog * 0.28)));
                    for (let d = 1; d <= leafLen; d++) {
                        const lx = px + side * d;
                        const ly = py - Math.round(Math.sin((d / leafLen) * Math.PI) * 2.0);
                        pRect(lx, ly, 1, d < leafLen ? 2 : 1, d <= 2 ? plumeMid : (d === leafLen ? plumeTip : plumeHi));
                    }
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
                    const oppLen = Math.max(2, leafLen - 2);
                    for (let d = 1; d <= oppLen; d++) {
                        pRect(px - side * d, py + 1 - Math.floor(d * 0.5), 1, 1, d === oppLen ? plumeHi : plumeMid);
                    }
                }
            }
<<<<<<< HEAD
            const crownSway = Math.round(f.x + Math.sin(time * 0.0016 + f.phase + f.h * 0.05) * 4.5);
            const crownY = Math.max(6, Math.round(baseGroundY - f.h));
=======
            const crownSway = Math.round(f.x + Math.sin(time * 0.0015 + f.phase + f.h * 0.045) * 2.4 + flow);
            const crownY = Math.max(8, Math.round(baseGroundY - f.h));
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
            pRect(crownSway - 2, crownY, 5, 2, plumeHi);
            pRect(crownSway - 1, crownY - 1, 3, 1, plumeTip);

        } else if (f.type === 'pistia') {
            // Organic Clustered Water Lettuce (Pistia) & Red Root Floaters with varied rosette sizes & delicate roots!
            const bPal = getBettaPalette(isLightMode);
            const drift = Math.sin(time * 0.0010 + f.phase) * 2.4 + getBettaCurrent(f.x, 4, time) * 0.55;
            const px = Math.round(f.x + drift);
            const pwHalf = Math.max(3, f.padW || 6);
            const topY = f.depthOff ? Math.min(2, f.depthOff) : 0;
            const isRed = Boolean(f.redRoot);
            const padDark = isRed ? (isLightMode ? '#5c2630' : '#381524') : bPal.moss[1];
            const padMid = isRed ? (isLightMode ? '#9c3d46' : '#5e2235') : bPal.moss[3];
            const padHi = isRed ? (isLightMode ? '#d9786a' : '#8c3d52') : bPal.moss[5];

            // Asymmetric organic overlapping leaf cluster hanging right from the surface meniscus
            pRect(px - pwHalf, topY + 3, pwHalf * 2 + 1, 1, 'rgba(2, 12, 20, 0.28)');
            pRect(px - pwHalf, topY + 1, pwHalf * 2 + 1, 2, padDark);
            pRect(px - pwHalf + 1, topY, Math.max(3, pwHalf * 2 - 2), 2, padMid);
            pRect(px - Math.floor(pwHalf * 0.6), topY, Math.max(2, Math.floor(pwHalf * 0.9)), 1, padHi);
            if (pwHalf >= 6) {
                pRect(px - pwHalf - 2, topY + 1, 3, 2, padMid);
                pRect(px + pwHalf, topY + 1, 3, 2, padDark);
            }

            // Silky swaying underwater roots trailing gracefully with the Lily-Pipe surface current!
            for (let r = 0; r < f.rootLen; r++) {
                const prog = r / Math.max(1, f.rootLen);
                const rw = Math.sin(time * 0.0018 + r * 0.20 + f.phase) * (1.1 + prog * 1.5) + prog * 4.4;
                const aMain = (0.44 * (1 - prog * 0.78)).toFixed(2);
                const aSide = (0.30 * (1 - prog * 0.80)).toFixed(2);
                const rootMain = isRed
                    ? `rgba(${isLightMode ? '224, 108, 120' : '186, 72, 98'}, ${aMain})`
                    : `rgba(${isLightMode ? '186, 232, 204' : '96, 184, 168'}, ${aMain})`;
                const rootSide = isRed
                    ? `rgba(${isLightMode ? '194, 82, 98' : '142, 48, 76'}, ${aSide})`
                    : `rgba(${isLightMode ? '132, 198, 168' : '64, 148, 138'}, ${aSide})`;
                pRect(px + rw, topY + 3 + r, 1, 1, rootMain);
                if (r < f.rootLen * 0.74) {
                    pRect(px - Math.max(1, Math.floor(pwHalf * 0.35)) + rw * 0.85, topY + 3 + r, 1, 1, rootSide);
                    pRect(px + Math.max(1, Math.floor(pwHalf * 0.35)) + rw * 0.85, topY + 3 + r, 1, 1, rootSide);
                }
                if (pwHalf >= 6 && r > 3 && r % 5 === 0 && r < f.rootLen * 0.68) {
                    pRect(px - 3 + rw * 0.9, topY + 3 + r, 1, 1, rootSide);
                    pRect(px + 3 + rw * 0.9, topY + 3 + r, 1, 1, rootSide);
                }
            }
            
       } else if (f.type === 'wisteria_cluster') {
            const bPal = getBotanicalPalette(isLightMode);
            const anchorY = f.branchY;
            const wWind = getBotanicalWind(f.x, time) * 1.35;
            pRect(f.x - 1, anchorY - 1, 3, 2, bPal.bark[1]);
            pRect(f.x - 3, anchorY, 6, 1, bPal.foliage[1]);
            pRect(f.x - 2, anchorY + 1, 4, 1, bPal.foliage[3]);

            const len = Math.max(8, Math.round(f.len || 16));
            for (let y = 1; y < len; y++) {
                const prog = y / len;
                const sway = (Math.sin(time * 0.0014 + f.phase + y * 0.09) * 1.35 + wWind) * prog;
                const px = Math.round(f.x + sway);
                const py = anchorY + y;
                // Tapered central stem + organic alternating grape-like blossom florets
                pRect(px, py, 1, 1, bPal.foliage[1]);
                if (y > 2 && y % 2 === 0) {
                    const bellR = prog < 0.35 ? 2 : (prog < 0.72 ? 1 : 0);
                    const jitter = ((y + Math.round(f.x)) % 3) - 1;
                    pRect(px - bellR, py, bellR * 2 + 1, 1, bPal.wisteria[2]);
                    pRect(px + jitter, py, Math.max(1, bellR), 2, f.hue);
                    if (y % 4 === 0) {
                        pRect(px + Math.min(1, jitter), py, 1, 1, bPal.wisteria[4]);
                    }
                    if (prog > 0.75) {
                        pRect(px, py + 1, 1, 1, bPal.wisteria[5]);
                    }
                }
            }

        } else if (f.type === 'fern') {
            const isBot = hab.sceneProfile === 'botanical';
            const bPal = isBot ? getBotanicalPalette(isLightMode) : null;
            const fBaseCol = bPal ? bPal.foliage[1] : '#14532d';
            const fStemCol = bPal ? bPal.foliage[2] : (isLightMode ? '#15803d' : '#065f46');
            const fPinnaCol = bPal ? bPal.foliage[3] : (isLightMode ? '#22c55e' : '#10b981');
            pRect(f.x - 2, baseGroundY, 5, 1, 'rgba(4, 8, 14, 0.30)');
            pRect(f.x - 2, baseGroundY - 1, 5, 2, fBaseCol);
            for (let i = 1; i <= 3; i++) {
                const side = (i === 2) ? -f.dir : f.dir;
                const fh = f.h * (0.65 + i * 0.12);
                const swayBase = isBot ? getBotanicalWind(f.x, time) * 0.85 : Math.sin(time * 0.0016 + f.phase) * 1.5;
                for (let y = 0; y < fh; y++) {
                    const prog = y / fh;
                    const curve = Math.pow(prog, 1.4) * 5.5 * side + swayBase * prog;
                    const px = Math.round(f.x + curve);
                    const py = baseGroundY - y;
                    pRect(px, py, 1, 1, fStemCol);
                    if (y % 2 === 0 && y < fh - 2) {
                        const pinna = Math.max(1, Math.round((1 - prog) * 2.8));
                        pRect(px - pinna, py, pinna * 2 + 1, 1, fPinnaCol);
                    }
                }
            }

        } else if (f.type === 'glow_mushroom') {
            const isBot = hab.sceneProfile === 'botanical';
            if (isBot) {
                // Cozy mossy woodland garden mushroom cluster (no tall golf-tee sticks!)
                const bPal = getBotanicalPalette(isLightMode);
                const stemH = Math.max(3, Math.min(5, Math.round(f.h)));
                const cx = Math.round(f.x);
                const cy = Math.round(baseGroundY - stemH);
                pRect(cx - 3, baseGroundY, 8, 1, 'rgba(4, 8, 14, 0.30)');
                pRect(cx - 3, baseGroundY - 1, 7, 2, bPal.moss[1]);
                pRect(cx - 2, baseGroundY - 1, 5, 1, bPal.moss[2]);
                // Main plump shaded garden mushroom
                pRect(cx - 1, baseGroundY - stemH, 2, stemH, isLightMode ? '#e8dfd0' : '#c7c1b4');
                pRect(cx, baseGroundY - stemH, 1, stemH, isLightMode ? '#cfc4b0' : '#9c9689');
                pRect(cx - 2, cy, 5, 1, f.col);
                pRect(cx - 1, cy - 1, 3, 1, f.col);
                pRect(cx - 1, cy - 1, 2, 1, bPal.wisteria[5]);
                // Tiny companion baby mushroom beside it
                pRect(cx + 2, baseGroundY - 2, 1, 2, isLightMode ? '#e8dfd0' : '#c7c1b4');
                pRect(cx + 1, baseGroundY - 3, 3, 1, f.col);
                if (!isLightMode) {
                    pRect(cx - 3, cy - 2, 8, 4, 'rgba(250, 212, 134, 0.16)');
                }
            } else {
                const sway = Math.sin(time * 0.0018 + f.phase) * 0.6;
                pRect(f.x - 2, baseGroundY, 5, 1, 'rgba(4, 8, 14, 0.34)');
                pRect(f.x - 2, baseGroundY - 1, 5, 2, isLightMode ? '#14532d' : '#064e3b');
                for (let y = 0; y < f.h; y++) {
                    pRect(f.x + sway * (y / f.h), baseGroundY - y, 1, 1, '#e2e8f0');
                }
                const cx = Math.round(f.x + sway);
                const cy = Math.round(baseGroundY - f.h);
                pRect(cx - f.capR + 1, cy + 1, Math.max(1, (f.capR - 1) * 2 + 1), 1, '#94a3b8');
                pRect(cx - f.capR, cy, f.capR * 2 + 1, 2, f.col);
                pRect(cx - f.capR + 1, cy - 1, (f.capR - 1) * 2 + 1, 1, '#e0f2fe');
                if (!isLightMode) {
                    pRect(cx - f.capR - 1, cy - 2, f.capR * 2 + 3, 4, 'rgba(56, 189, 248, 0.22)');
                }
            }

        } else if (f.type === 'iris') {
            const isWet = hab.sceneProfile === 'wetland';
            const wPal = isWet ? getWetlandPalette(isLightMode) : null;
            f._bend = (f._bend || 0) * 0.85 + (f.dflyWeight ? 1.2 : 0) * 0.15;
            f.dflyWeight = 0;

            if (isWet && wPal) {
                // Sculpted Depth-Scaled Marsh Flag Iris — gracefully arching 5-blade sword fan + 3-fall blossom!
                const sc = f.scale || 1;
                const wp = floraWetPalette(wPal, f.depth || 'mid', isLightMode);
                const effH = Math.max(11, Math.round(f.h - f._bend));
                const wSway = getWetlandWind(f.x, time) * (1.1 + sc * 0.65) + f._bend * 0.5;
                const lean = (f.lean || 0) * effH;
                floraDrawWetlandWaterBase(f.x, baseGroundY, 2.5 + sc * 2, wp.ripple);
                pRect(f.x - Math.round(2 * sc), baseGroundY - 1, Math.max(3, Math.round(4 * sc + 1)), 2, wp.stem);

                // 5 curved radiating sword-blades fanning organically outward with subtle tip droop!
                const bladeSpecs = sc < 0.72 ? [-1.1, 0, 1.1] : [-1.8, -0.9, 0.9, 1.8];
                for (let b = 0; b < bladeSpecs.length; b++) {
                    const fan = bladeSpecs[b];
                    const bh = Math.max(6, Math.round(effH * (0.94 - Math.abs(fan) * 0.14)));
                    for (let y = 0; y < bh; y++) {
                        const p = y / Math.max(1, bh);
                        const arch = fan * Math.pow(p, 1.38) * (4.6 * sc) + wSway * p * 0.75;
                        const droop = p > 0.72 ? Math.round((p - 0.72) * 3.8 * sc) : 0;
                        const bw = (sc >= 1.1 && p < 0.55) ? 2 : 1;
                        pRect(Math.round(f.x + arch), baseGroundY - y + droop, bw, 1, p > 0.76 ? wp.tip : (fan < 0 ? wp.hi : wp.mid));
                    }
                }

                // Gracefully curving central flower stalk
                let topX = f.x;
                const topY = Math.round(baseGroundY - effH);
                for (let y = 0; y < effH; y++) {
                    const p = y / Math.max(1, effH);
                    topX = Math.round(f.x + lean * Math.pow(p, 1.35) + wSway * Math.pow(p, 1.2));
                    pRect(topX, baseGroundY - y, 1, 1, p < 0.35 ? wp.stem : wp.mid);
                }

                // Sculpted 3-fall iris blossom (scaled to depth plane!)
                const isYellow = f.col === '#facc15';
                const petDeep = f.depth === 'far'
                    ? (isYellow ? (isLightMode ? '#9c8a48' : '#4a543c') : (isLightMode ? '#6d5791' : '#352e59'))
                    : (isYellow ? (isLightMode ? '#b45309' : '#713f12') : (isLightMode ? '#6d28d9' : '#4c1d95'));
                const petMid = f.depth === 'far'
                    ? (isYellow ? (isLightMode ? '#ccb866' : '#6c7854') : (isLightMode ? '#987ec2' : '#564785'))
                    : (isYellow ? (isLightMode ? '#eab308' : '#a16207') : (isLightMode ? '#8b5cf6' : '#7c3aed'));
                const petHi = f.depth === 'far'
                    ? (isYellow ? (isLightMode ? '#e6d899' : '#8e9e74') : (isLightMode ? '#c1ace0' : '#7d6eb0'))
                    : (isYellow ? (isLightMode ? '#fef08a' : '#facc15') : (isLightMode ? '#ddd6fe' : '#c4b5fd'));

                pRect(topX - 1, topY + 1, 3, 1, wp.dark);
                if (sc < 0.72) {
                    pRect(topX - 1, topY - 1, 3, 2, petMid);
                    pRect(topX, topY - 2, 1, 2, petHi);
                } else {
                    const fW = sc >= 1.15 ? 4 : 3;
                    // Drooping left & right falls
                    pRect(topX - fW, topY - 1, 2, 2, petDeep);
                    pRect(topX - fW + 1, topY - 2, 2, 2, petMid);
                    pRect(topX + fW - 1, topY - 1, 2, 2, petDeep);
                    pRect(topX + fW - 2, topY - 2, 2, 2, petMid);
                    // Upright central standards & bright throat signal
                    pRect(topX - 1, topY - 4, 3, 3, petMid);
                    pRect(topX - 1, topY - 4, 2, 2, petHi);
                    pRect(topX, topY - 1, 1, 2, isYellow ? '#fffbeb' : '#fef08a');
                }
                f.tipX = topX;
                f.tipY = topY - (sc < 0.72 ? 2 : 4);
            } else {
                // Sculpted Kyoto Hanashōbu Japanese Flag Iris — gracefully arching 5-blade sword fan + 3-fall blossom!
                const sheathCol = isLightMode ? '#143d2c' : '#081f21';
                const bladeMid = isLightMode ? '#246642' : '#10383a';
                const bladeHi = isLightMode ? '#4a965a' : '#1d5c57';
                const bladeTip = isLightMode ? '#7bc472' : '#327d70';
                const effH = Math.max(10, Math.round(f.h - f._bend));
                const leanSpan = (f.lean || 0) * effH;
                const wSway = Math.sin(time * 0.0014 + f.phase) * 1.4;
                pRect(f.x - 3, baseGroundY - 1, 7, 2, sheathCol);

                // Gracefully arching sword-blades fanning outward with subtle drooping tips
                [-1.6, -0.8, 0.8, 1.6].forEach((fan) => {
                    const bh = Math.max(7, Math.round(effH * (0.94 - Math.abs(fan) * 0.14)));
                    for (let y = 0; y < bh; y++) {
                        const p = y / Math.max(1, bh);
                        const arch = fan * Math.pow(p, 1.4) * 4.5 + wSway * p * 0.7;
                        const droop = p > 0.72 ? Math.round((p - 0.72) * 3.5) : 0;
                        pRect(Math.round(f.x + arch), baseGroundY - y + droop, 1, 1, p > 0.78 ? bladeTip : (fan < 0 ? bladeHi : bladeMid));
                    }
                });

                // Curving flower stem
                let topX = f.x;
                const topY = Math.round(baseGroundY - effH);
                for (let y = 0; y < effH; y++) {
                    const p = y / Math.max(1, effH);
                    topX = Math.round(f.x + leanSpan * Math.pow(p, 1.3) + wSway * Math.pow(p, 1.2));
                    pRect(topX, baseGroundY - y, 1, 1, p < 0.35 ? sheathCol : bladeMid);
                }

                // Hue-shifted sculpted 3-fall Kyoto Hanashōbu iris blossom (harmonized Day & Night!)
                const isYellow = f.col === '#eab308' || f.col === '#facc15';
                const isWhite = f.col === '#e2e8f0';
                const petDeep = isYellow
                    ? (isLightMode ? '#a16207' : '#574018')
                    : (isWhite ? (isLightMode ? '#94a3b8' : '#475569') : (isLightMode ? '#5b21b6' : '#311b5e'));
                const petMid = isYellow
                    ? (isLightMode ? '#eab308' : '#8f7024')
                    : (isWhite ? (isLightMode ? '#e2e8f0' : '#8ba0b8') : (isLightMode ? '#7c3aed' : '#553594'));
                const petHi = isYellow
                    ? (isLightMode ? '#fef08a' : '#c9aa4b')
                    : (isWhite ? (isLightMode ? '#ffffff' : '#bfd2e6') : (isLightMode ? '#c4b5fd' : '#8b6ec7'));

                pRect(topX - 1, topY + 1, 3, 1, sheathCol);
                pRect(topX - 4, topY - 1, 2, 2, petDeep);
                pRect(topX - 3, topY - 2, 2, 2, petMid);
                pRect(topX + 3, topY - 1, 2, 2, petDeep);
                pRect(topX + 2, topY - 2, 2, 2, petMid);
                pRect(topX - 1, topY - 4, 3, 3, petMid);
                pRect(topX - 1, topY - 4, 2, 2, petHi);
                pRect(topX, topY - 1, 1, 2, isLightMode ? '#fde047' : '#b89a3e');
                f.tipX = topX;
                f.tipY = topY - 4;
            }

        } else if (f.type === 'papyrus') {
            const isWet = hab.sceneProfile === 'wetland';
            const wPal = isWet ? getWetlandPalette(isLightMode) : null;
            f._bend = (f._bend || 0) * 0.85 + (f.dflyWeight ? 1.3 : 0) * 0.15;
            f.dflyWeight = 0;

            if (isWet && wPal) {
                // Authentic Arching Umbrella Sedge (Cyperus) — curving slender stalk + radiating cascading starburst bracts!
                const sc = f.scale || 1;
                const wp = floraWetPalette(wPal, f.depth || 'mid', isLightMode);
                const effH = Math.max(13, Math.round(f.h - f._bend));
                const wSway = getWetlandWind(f.x, time) * (1.2 + sc * 0.65) + f._bend * 0.6;
                const lean = (f.lean || 0) * effH;
                floraDrawWetlandWaterBase(f.x, baseGroundY, 2 + sc * 1.8, wp.ripple);
                pRect(f.x - 2, baseGroundY - 1, 5, 2, wp.stem);

                // Short sheathing basal grass blades
                [-1, 1].forEach((side) => {
                    const bh = Math.max(4, Math.round(effH * 0.30));
                    for (let y = 0; y < bh; y++) {
                        const p = y / bh;
                        pRect(Math.round(f.x + side * Math.pow(p, 1.3) * 4 * sc), baseGroundY - y, 1, 1, wp.mid);
                    }
                });

                let topX = f.x;
                const topY = Math.round(baseGroundY - effH);
                for (let y = 0; y < effH; y++) {
                    const p = y / Math.max(1, effH);
                    topX = Math.round(f.x + lean * Math.pow(p, 1.45) + wSway * Math.pow(p, 1.25));
                    pRect(topX, baseGroundY - y, (sc >= 1.15 && p < 0.55) ? 2 : 1, 1, p < 0.4 ? wp.stem : wp.mid);
                }

                // Radiating arched-and-drooping umbrella rays (NOT a flat mushroom cap!)
                const rayCount = sc >= 1.1 ? 9 : (sc >= 0.75 ? 7 : 5);
                const rayLen = Math.max(3, Math.round(6.2 * sc));
                pRect(topX - 1, topY, 3, 1, wp.catMid);
                for (let r = 0; r < rayCount; r++) {
                    const u = (r / Math.max(1, rayCount - 1)) * 2 - 1; // -1..+1
                    const ang = -Math.PI * 0.5 + u * 1.38;
                    for (let s = 1; s <= rayLen; s++) {
                        const sp = s / rayLen;
                        const rx = Math.round(topX + Math.cos(ang) * s * 1.25 + wSway * 0.25 * sp);
                        const ry = Math.round(topY + Math.sin(ang) * s * 0.92 + sp * sp * 3.6 * sc);
                        pRect(rx, ry, 1, 1, s === rayLen ? wp.plumeHi : (sp > 0.5 ? wp.tip : wp.hi));
                    }
                }
                f.tipX = topX;
                f.tipY = topY - Math.round(2 * sc);
            } else {
                const stemDark = isLightMode ? '#14532d' : '#063729';
                const stemCol = isLightMode ? '#166534' : '#0c4a38';
                const rayCol = isLightMode ? '#22c55e' : '#10b981';
                const effH = Math.max(12, Math.round(f.h - f._bend));
                let topX = f.x;
                const topY = Math.round(baseGroundY - effH);
                pRect(f.x - 2, baseGroundY - 1, 5, 2, stemDark);
                for (let y = 0; y < effH; y += 2) {
                    const prog = y / Math.max(1, effH);
                    const sway = Math.sin(time * 0.0014 + f.phase + y * 0.05) * 3 * prog;
                    topX = Math.round(f.x + sway);
                    pRect(topX, baseGroundY - y, 2, 2, stemCol);
                }
                pRect(topX - 1, topY, 4, 2, '#78350f');
                for (let r = -5; r <= 5; r++) {
                    const arch = Math.abs(r) < 3 ? 2 : 1;
                    pRect(topX + r, topY - arch, 1, 2, rayCol);
                    if (Math.abs(r) % 2 === 1) {
                        pRect(topX + r, topY - arch - 1, 1, 1, '#fde68a');
                    }
                }
                f.tipX = topX;
                f.tipY = topY - 2;
            }

        } else if (f.type === 'val' || f.type === 'ludwigia') {
<<<<<<< HEAD
            pRect(f.x - 2, baseGroundY - 1, 5, 2, f.type === 'ludwigia' ? '#29091d' : '#081d2e');
            if (f.type === 'val') {
=======
            const bPal = getBettaPalette(isLightMode);
            const flow = getBettaCurrent(f.x, baseGroundY - f.h * 0.5, time) * 1.65;
            pRect(f.x - 2, baseGroundY - 1, 5, 2, f.type === 'ludwigia' ? bPal.stemRed[0] : bPal.stemGreen[0]);
            if (f.type === 'val') {
                const vColL = f.depth === 'far' ? bPal.farPlant[3] : bPal.stemGreen[4];
                const vColM = f.depth === 'far' ? bPal.farPlant[2] : bPal.stemGreen[3];
                const vColR = f.depth === 'far' ? bPal.farPlant[1] : bPal.stemGreen[1];
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
                [-1, 0, 1].forEach((ribbon) => {
                    const rh = f.h * (ribbon === 0 ? 1 : 0.84);
                    for (let y = 0; y < rh; y++) {
                        const prog = y / Math.max(1, rh);
<<<<<<< HEAD
                        const sway = Math.sin(time * 0.0015 + f.phase + y * 0.055 + ribbon * 0.5) * Math.pow(prog, 1.3) * 5.0 + ribbon * prog * 2.8;
                        const px = Math.round(f.x + ribbon + sway);
                        const py = baseGroundY - y;
                        if (py < 6) break;
                        const w = prog < 0.72 ? 2 : 1;
                        const col = ribbon < 0
                            ? (isLightMode ? '#72de7e' : '#3eb3a1')
                            : ribbon === 0
                                ? (isLightMode ? '#30ab6b' : '#25807d')
                                : (isLightMode ? '#18755c' : '#185761');
                        pRect(px, py, w, 1, col);
                    }
                });
            } else {
                // Organic alternating broadleaf Rotala/Ludwigia clusters (replaces stacked Christmas-tree triangles!)
                for (let y = 0; y < f.h; y++) {
                    const prog = y / Math.max(1, f.h);
                    const sway = Math.sin(time * 0.0015 + f.phase + y * 0.06) * Math.pow(prog, 1.2) * 3.8;
                    const px = Math.round(f.x + sway);
                    const py = baseGroundY - y;
                    if (py < 6) break;
                    pRect(px, py, 1, 1, '#4d1030');
                    if (y > 4 && y % 5 === 0) {
                        const alt = ((y / 5) & 1) === 0 ? 1 : -1;
                        const deepCol = isLightMode ? '#691233' : '#4d1030';
                        const midCol = prog > 0.55 ? '#e3405c' : '#a62145';
                        const rimCol = prog > 0.65 ? '#fecdd3' : '#fc798d';
                        // Left rounded oval leaf
                        pRect(px - 4, py - (alt > 0 ? 1 : 0), 4, 2, midCol);
                        pRect(px - 3, py - 1 - (alt > 0 ? 1 : 0), 2, 1, rimCol);
                        // Right shaded oval leaf
=======
                        const sway = (Math.sin(time * 0.0014 + f.phase + y * 0.048 + ribbon * 0.5) * 3.0 + flow) * Math.pow(prog, 1.32) + ribbon * prog * 2.8;
                        const px = Math.round(f.x + ribbon + sway);
                        const py = baseGroundY - y;
                        if (py < 8) break;
                        const w = prog < 0.70 ? 2 : 1;
                        pRect(px, py, w, 1, ribbon < 0 ? vColL : (ribbon === 0 ? vColM : vColR));
                    }
                });
            } else {
                // Dutch Rotala rotundifolia / Ludwigia Super Red with rich wine-crimson upper leaves swaying in the current!
                for (let y = 0; y < f.h; y++) {
                    const prog = y / Math.max(1, f.h);
                    const sway = (Math.sin(time * 0.0014 + f.phase + y * 0.052) * 2.2 + flow) * Math.pow(prog, 1.25);
                    const px = Math.round(f.x + sway);
                    const py = baseGroundY - y;
                    if (py < 8) break;
                    pRect(px, py, 1, 1, bPal.stemRed[0]);
                    if (y > 4 && y % 5 === 0) {
                        const alt = ((y / 5) & 1) === 0 ? 1 : -1;
                        const deepCol = bPal.stemRed[1];
                        const midCol = prog > 0.52 ? bPal.stemRed[3] : bPal.stemRed[2];
                        const rimCol = prog > 0.64 ? bPal.stemRed[4] : bPal.stemRed[3];
                        pRect(px - 4, py - (alt > 0 ? 1 : 0), 4, 2, midCol);
                        pRect(px - 3, py - 1 - (alt > 0 ? 1 : 0), 2, 1, rimCol);
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
                        pRect(px + 1, py - (alt < 0 ? 1 : 0), 4, 2, deepCol);
                        pRect(px + 1, py - 1 - (alt < 0 ? 1 : 0), 3, 1, midCol);
                    }
                }
<<<<<<< HEAD
                const topPx = Math.round(f.x + Math.sin(time * 0.0015 + f.phase + f.h * 0.06) * 3.8);
                const topPy = Math.max(6, Math.round(baseGroundY - f.h));
                pRect(topPx - 2, topPy - 1, 5, 2, '#fc798d');
                pRect(topPx - 1, topPy - 2, 3, 1, '#fecdd3');
            }

        } else if (f.type === 'reed') {
            const stemCol = isLightMode ? '#154045' : '#122e45';
            const bladeCol = isLightMode ? '#206b52' : '#1b4a5e';
            const bladeHi = isLightMode ? '#3e9e5e' : '#28707d';
            let tipX = f.x;
            pRect(f.x - 2, baseGroundY - 1, 5, 2, stemCol);

            // Kökten doğal yay çizerek yükselen bağlı saz yaprakları (kopuk nokta bırakmaz!)
            [-1, 1].forEach((side) => {
                const bh = Math.round(f.h * (side < 0 ? 0.58 : 0.46));
                for (let y = 0; y < bh; y++) {
                    const bProg = y / Math.max(1, bh);
                    const bSway = Math.sin(time * 0.0015 + f.phase + y * 0.05) * bProg * 2.2;
                    const bx = Math.round(f.x + side * Math.pow(bProg, 1.35) * 6.5 + bSway);
                    pRect(bx, baseGroundY - y, 1, 1, side < 0 ? bladeHi : bladeCol);
                }
            });

            for (let y = 0; y < f.h; y++) {
                const prog = y / Math.max(1, f.h);
                const sway = Math.sin(time * 0.0015 + f.phase + y * 0.045) * prog * 3.5 + (f.tilt || 0) * y;
                const px = f.x + sway;
                const py = baseGroundY - y;
                tipX = px;
                pRect(px, py, 1, 1, stemCol);

                if (f.hasCat && y > f.h - 17 && y < f.h - 5) {
                    pRect(px - 1, py, 3, 1, '#3b1806');
                    pRect(px - 1, py, 2, 1, '#5c2d16');
                    pRect(px, py, 1, 1, '#78350f');
                    if (y === Math.floor(f.h - 6)) {
                        pRect(px - 1, py - 1, 2, 1, '#fef3c7');
                    }
                }
                if (f.hasCat && y >= f.h - 5) {
                    pRect(px, py, 1, 1, '#d97706');
=======
                const topPx = Math.round(f.x + Math.sin(time * 0.0014 + f.phase + f.h * 0.052) * 2.2 + flow);
                const topPy = Math.max(8, Math.round(baseGroundY - f.h));
                pRect(topPx - 2, topPy - 1, 5, 2, bPal.stemRed[3]);
                pRect(topPx - 1, topPy - 2, 3, 1, bPal.stemRed[4]);
            }

        } else if (f.type === 'reed') {
            // Arching Broadleaf Cattail Clump (Typha latifolia) — depth-scaled curved sword fan + leaning velvet spike!
            const wPal = getWetlandPalette(isLightMode);
            const sc = f.scale || 1;
            const wp = floraWetPalette(wPal, f.depth || 'mid', isLightMode);
            f._bend = (f._bend || 0) * 0.86 + (f.dflyWeight ? 1.5 : 0) * 0.14;
            f.dflyWeight = 0;
            const effH = Math.max(13, Math.round(f.h - f._bend));
            const windBase = getWetlandWind(f.x, time) * (1.3 + sc * 0.85) + f._bend * 0.7;
            const lean = (f.lean !== undefined ? f.lean : (f.tilt || 0)) * effH;

            floraDrawWetlandWaterBase(f.x, baseGroundY, 2.5 + sc * 2.2, wp.ripple);
            pRect(f.x - Math.round(2 * sc), baseGroundY - 1, Math.max(3, Math.round(4 * sc + 1)), 2, wp.stem);

            // 4–6 gracefully arching broad ribbon leaves fanning outward left & right with natural tip droop!
            const blades = sc < 0.72
                ? [{ s: -1, h: 0.62, sp: 5.5 }, { s: 1, h: 0.54, sp: 5.2 }]
                : (sc >= 1.15
                    ? [{ s: -1.35, h: 0.52, sp: 11 }, { s: -0.7, h: 0.74, sp: 7.5 }, { s: 0.7, h: 0.68, sp: 7.2 }, { s: 1.35, h: 0.48, sp: 10.5 }]
                    : [{ s: -1.15, h: 0.56, sp: 8 }, { s: -0.55, h: 0.72, sp: 5.5 }, { s: 0.65, h: 0.62, sp: 6.5 }, { s: 1.15, h: 0.48, sp: 7.8 }]);
            for (let bi = 0; bi < blades.length; bi++) {
                const bl = blades[bi];
                const bh = Math.max(6, Math.round(effH * bl.h));
                for (let y = 0; y < bh; y++) {
                    const p = y / Math.max(1, bh);
                    const bSway = (windBase * 0.65 + Math.sin(time * 0.0015 + f.phase + bi + y * 0.05) * 0.65) * p;
                    const arch = Math.sign(bl.s) * Math.pow(p, 1.45) * bl.sp * sc + bSway;
                    const droop = p > 0.68 ? Math.round(Math.pow((p - 0.68) / 0.32, 1.6) * 4.5 * sc) : 0;
                    const bw = (sc >= 1.12 && p < 0.52) ? 2 : 1;
                    pRect(Math.round(f.x + arch), baseGroundY - y + droop, bw, 1, p > 0.78 ? wp.tip : (bl.s < 0 ? wp.hi : wp.mid));
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
                }
            }

            // Optional companion shorter tilted cattail culm for lush multi-stem clump silhouette!
            const drawCulm = (ox, culmH, culmLean, showCat) => {
                let cTipX = f.x + ox;
                const catLen = Math.max(5, Math.round(10 * sc));
                const catBot = culmH - catLen - Math.max(2, Math.round(3 * sc));
                const catTop = culmH - Math.max(2, Math.round(3 * sc));
                const catW = sc >= 1.15 ? 4 : (sc >= 0.72 ? 3 : 2);
                for (let y = 0; y < culmH; y++) {
                    const prog = y / Math.max(1, culmH);
                    const sway = (windBase + Math.sin(time * 0.0015 + f.phase + y * 0.045) * 0.85) * Math.pow(prog, 1.28)
                        + culmLean * Math.pow(prog, 1.38);
                    const px = Math.round(f.x + ox + sway);
                    const py = baseGroundY - y;
                    cTipX = px;
                    pRect(px, py, (sc >= 1.22 && prog < 0.38) ? 2 : 1, 1, prog > 0.45 ? wp.mid : wp.stem);

                    if (showCat && y >= catBot && y <= catTop) {
                        const isCap = (y === catBot || y === catTop);
                        const wEff = isCap ? Math.max(2, catW - 1) : catW;
                        const xOff = -Math.floor(wEff * 0.5);
                        pRect(px + xOff, py, wEff, 1, wp.catDark);
                        if (wEff >= 3) {
                            pRect(px + xOff, py, wEff - 1, 1, wp.catMid);
                            pRect(px + xOff, py, 1, 1, wp.catHi);
                        } else {
                            pRect(px + xOff, py, 1, 1, wp.catMid);
                        }
                        if (y === catTop && f.depth !== 'far') {
                            pRect(px, py - 1, 1, 1, isLightMode ? '#fef3c7' : '#a8a29e');
                        }
                    } else if (showCat && y > catTop) {
                        pRect(px, py, 1, 1, f.depth === 'far' ? wp.plumeMid : (isLightMode ? '#c2832b' : '#785a3a'));
                    }
                }
                return cTipX;
            };

            if (f.twinStalk) {
                drawCulm((f.leanDir || 1) * -Math.round(3 * sc), Math.round(effH * 0.78), -lean * 0.85, Math.random !== undefined && ((Math.round(f.x) & 1) === 0));
            }
            const tipX = drawCulm(0, effH, lean, f.hasCat);
            f.tipX = tipX;
            f.tipY = baseGroundY - effH;

        } else if (f.type === 'plume_reed') {
            // NEW: Feathery Golden Marsh Phragmites — gracefully bowed culm + wind-swept silky seed plume!
            const wPal = getWetlandPalette(isLightMode);
            const sc = f.scale || 1;
            const wp = floraWetPalette(wPal, f.depth || 'mid', isLightMode);
            f._bend = (f._bend || 0) * 0.86 + (f.dflyWeight ? 1.5 : 0) * 0.14;
            f.dflyWeight = 0;
            const effH = Math.max(15, Math.round(f.h - f._bend));
            const windRaw = getWetlandWind(f.x, time);
            const windBase = windRaw * (1.5 + sc * 0.9) + f._bend * 0.7;
            const curveDir = f.leanDir || 1;
            const archSpan = (f.lean || (curveDir * 0.16)) * effH;

            floraDrawWetlandWaterBase(f.x, baseGroundY, 2 + sc * 2, wp.ripple);
            pRect(f.x - 1, baseGroundY - 1, 3, 2, wp.stem);

            // Graceful sheathing reed leaves curving off lower half of the slender culm
            let tipX = f.x;
            let tipY = baseGroundY - effH;
            const plumeStart = Math.floor(effH * 0.66);
            const plumeDir = Math.sign(archSpan + windBase * 1.4) || curveDir;

            for (let y = 0; y < effH; y++) {
                const prog = y / Math.max(1, effH);
                const sway = (windBase + Math.sin(time * 0.0014 + f.phase + y * 0.04) * 0.9) * Math.pow(prog, 1.35);
                const archX = archSpan * Math.pow(prog, 1.72);
                const droopY = prog > 0.74 ? Math.round(Math.pow((prog - 0.74) / 0.26, 1.7) * 3.8 * sc) : 0;
                const px = Math.round(f.x + archX + sway);
                const py = baseGroundY - y + droopY;
                tipX = px;
                tipY = py;
                pRect(px, py, 1, 1, prog > 0.66 ? wp.plumeDark : (prog > 0.3 ? wp.mid : wp.stem));

                // Long narrow fluttering Phragmites side leaves along lower-mid stalk
                if (y > 3 && y < plumeStart - 2 && y % Math.max(5, Math.round(7 * sc)) === 0) {
                    const side = (((y / 5) | 0) & 1) === 0 ? -1 : 1;
                    const lLen = Math.max(3, Math.round((5.5 - prog * 2.2) * sc));
                    for (let ls = 1; ls <= lLen; ls++) {
                        const lp = ls / lLen;
                        pRect(px + side * ls, py - Math.round(ls * 0.45) + Math.round(lp * lp * 2.4), 1, 1, lp > 0.65 ? wp.tip : wp.hi);
                    }
                }

                // Soft asymmetrical wind-swept feathery plume panicle along upper 34%!
                if (y >= plumeStart) {
                    const pp = (y - plumeStart) / Math.max(1, effH - plumeStart);
                    const wisp = Math.max(1, Math.round(Math.sin(pp * Math.PI * 0.94) * (4.2 * sc)));
                    const shift = plumeDir * Math.round(wisp * 0.45);
                    pRect(px + shift - Math.floor(wisp * 0.5), py, wisp, 1, wp.plumeDark);
                    if (wisp >= 2) {
                        pRect(px + shift - Math.floor(wisp * 0.35), py, Math.max(1, wisp - 1), 1, wp.plumeMid);
                    }
                    if (y % 2 === 0) {
                        pRect(px + plumeDir * Math.max(1, Math.floor(wisp * 0.55)), py - 1, Math.max(1, Math.floor(wisp * 0.5)), 1, wp.plumeHi);
                    }
                }
            }
            pRect(tipX + plumeDir, tipY, 1, 1, wp.plumeHi);
            f.tipX = tipX;
            f.tipY = tipY - 1;

        } else if (f.type === 'arrowhead') {
            // NEW: Broadleaf Sagittaria (Arrowhead) — sculpted arrow-shaped emerald leaves + snow-white 3-petal blossoms!
            const wPal = getWetlandPalette(isLightMode);
            const sc = f.scale || 1;
            const wp = floraWetPalette(wPal, f.depth || 'mid', isLightMode);
            const sway = getWetlandWind(f.x, time) * (0.65 + sc * 0.45);
            const leafCount = f.leaves || 3;
            floraDrawWetlandWaterBase(f.x, baseGroundY, 3 + sc * 2.5, wp.ripple);

            for (let li = 0; li < leafCount; li++) {
                const frac = leafCount === 1 ? 0 : ((li / (leafCount - 1)) * 2 - 1);
                const petH = Math.max(5, Math.round(f.h * (0.72 + (1 - Math.abs(frac)) * 0.28)));
                const spread = frac * (7.5 * sc) + sway * 0.5;
                let lx = f.x;
                let ly = baseGroundY - petH;
                for (let s = 0; s < petH; s++) {
                    const p = s / petH;
                    lx = Math.round(f.x + spread * Math.pow(p, 1.3));
                    ly = baseGroundY - s;
                    pRect(lx, ly, 1, 1, wp.stem);
                }

                // Sculpted iconic sagittate (arrow-shaped) leaf blade with sharp apex & twin downward barbs!
                const lw = Math.max(2, Math.round(3.4 * sc));
                const lh = Math.max(4, Math.round(5.8 * sc));
                // Upper spearhead triangle (tip pointing slightly outward)
                const leanTip = Math.round(frac * 1.4);
                for (let row = 0; row < lh; row++) {
                    const rp = row / Math.max(1, lh - 1); // 0 = pointed top apex, 1 = widest base
                    const halfW = Math.max(0, Math.round(rp * lw));
                    const rx = lx + Math.round(leanTip * (1 - rp));
                    const ry = ly - lh + 2 + row;
                    pRect(rx - halfW, ry, halfW * 2 + 1, 1, wp.dark);
                    if (halfW >= 1) {
                        pRect(rx - halfW, ry, Math.max(1, halfW + 1), 1, rp < 0.45 ? wp.tip : wp.hi);
                    }
                    pRect(rx, ry, 1, 1, wp.mid); // crisp center vein
                }
                // Twin downward arrow-barbs flanking the petiole attachment!
                const barbLen = Math.max(2, Math.round(2.4 * sc));
                for (let b = 1; b <= barbLen; b++) {
                    pRect(lx - lw - Math.floor(b * 0.4), ly + 1 + b, 1, 1, wp.hi);
                    pRect(lx + lw + Math.floor(b * 0.4), ly + 1 + b, 1, 1, wp.dark);
                }
            }

            // Delicate white 3-petal Sagittaria blossom stalk rising above arrow leaves!
            if (f.hasBloom) {
                const flH = Math.round(f.h * 1.24);
                const dir = f.leanDir || 1;
                let fx = f.x;
                for (let y = 0; y < flH; y++) {
                    const p = y / Math.max(1, flH);
                    fx = Math.round(f.x + dir * Math.pow(p, 1.4) * 3.5 * sc + sway * p);
                    pRect(fx, baseGroundY - y, 1, 1, wp.mid);
                }
                const petWhite = isLightMode ? '#f8fafc' : '#cbd5e1';
                const petShade = isLightMode ? '#dbe7e4' : '#8ba6b5';
                const flCenter = isLightMode ? '#facc15' : '#ca8a04';
                const drawFloret = (bx, by) => {
                    pRect(bx - 1, by, 3, 1, petShade);
                    pRect(bx - 1, by - 1, 3, 1, petWhite);
                    pRect(bx, by - 2, 1, 1, petWhite);
                    pRect(bx, by - 1, 1, 1, flCenter);
                };
                drawFloret(fx, baseGroundY - flH);
                if (sc >= 0.85) {
                    drawFloret(fx - dir * 2, baseGroundY - Math.round(flH * 0.82));
                }
            }

        } else if (f.type === 'sedge_tussock') {
            // NEW: Fountain Marsh Sedge Dome (Carex) — 7..11 arching drooping blades grounding islets, banks & corners!
            const wPal = getWetlandPalette(isLightMode);
            const sc = f.scale || 1;
            const wp = floraWetPalette(wPal, f.depth || 'mid', isLightMode);
            const sway = getWetlandWind(f.x, time) * (0.75 + sc * 0.45);
            const count = f.blades || 9;

            floraDrawWetlandWaterBase(f.x, baseGroundY, 3 + sc * 3.2, wp.ripple);
            pRect(f.x - Math.round(2.5 * sc), baseGroundY - 1, Math.max(4, Math.round(5 * sc + 1)), 2, wp.stem);

            for (let i = 0; i < count; i++) {
                const u = count === 1 ? 0 : ((i / (count - 1)) * 2 - 1); // -1..+1
                const bh = Math.max(5, Math.round(f.h * (0.64 + (1 - Math.abs(u)) * 0.42)));
                const reach = u * (9.5 * sc);
                let tipX = f.x;
                let tipY = baseGroundY - bh;
                for (let s = 0; s < bh; s++) {
                    const p = s / Math.max(1, bh);
                    const ax = f.x + reach * Math.pow(p, 1.32) + sway * p;
                    const droop = Math.pow(p, 2.3) * (3.2 + Math.abs(u) * 4.2) * sc;
                    tipX = Math.round(ax);
                    tipY = Math.round(baseGroundY - s + droop);
                    const col = p > 0.78 ? wp.tip : (u < 0 ? wp.hi : (p < 0.35 ? wp.stem : wp.mid));
                    pRect(tipX, tipY, 1, 1, col);
                }
                if (f.hasSeed && (i === 2 || i === count - 3)) {
                    pRect(tipX, tipY + 1, 1, 2, wp.plumeHi);
                }
            }

        } else if (f.type === 'lily') {
            const driftX = Math.round(f.x + Math.sin(time * 0.001 + (f.phase || 0)) * (f.depth === 'far' ? 0.6 : 1.2));
            const ry = Math.max(2, Math.ceil(f.r * 0.55));
            const notchDir = f.notchDir || 1;
            const isFarPad = f.depth === 'far' || f.r <= 4;
            const isHeroPad = f.r >= 9;
            const topPad = Math.max(ry, f.flower ? (isHeroPad ? 7 : 5) : ry);
            const botPad = Math.max(ry, 4);

            const drawLilyPixels = (rectFn, ox, oy) => {
<<<<<<< HEAD
                const padDeep = isLightMode ? '#144528' : '#062620';
                const padMid = isLightMode ? '#1f6338' : '#0c4034';
                const padLight = isLightMode ? '#33854c' : '#155c4a';
                const padRim = isLightMode ? '#6cb070' : '#2c8a72';
=======
                const padDeep = isFarPad
                    ? (isLightMode ? '#244f42' : '#082026')
                    : (isLightMode ? '#144528' : '#062620');
                const padMid = isFarPad
                    ? (isLightMode ? '#376b56' : '#0f3638')
                    : (isLightMode ? '#1f6338' : '#0c4034');
                const padLight = isFarPad
                    ? (isLightMode ? '#528a6c' : '#1b4f4d')
                    : (isLightMode ? '#33854c' : '#155c4a');
                const padRim = isFarPad
                    ? (isLightMode ? '#7db08c' : '#2f7069')
                    : (isLightMode ? '#6cb070' : '#2c8a72');
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)

                rectFn(ox - f.r + 1, oy + 2, f.r * 2 - 2, Math.max(2, Math.ceil(ry * 0.85)), 'rgba(2, 10, 16, 0.42)');
                for (let dy = -ry; dy <= ry; dy++) {
                    for (let dx = -f.r; dx <= f.r; dx++) {
                        const normDist = (dx * dx) / (f.r * f.r) + (dy * dy) / (ry * ry);
                        if (normDist <= 1) {
                            const ndx = dx * notchDir;
                            if (ndx > 1 && Math.abs(dy) <= Math.floor((ndx - 1) * 0.34)) continue;
                            let col = padMid;
                            if (normDist > 0.76 && dy <= 0) {
                                col = padRim;
                            } else if (normDist < 0.22) {
                                col = padDeep;
                            } else if (Math.abs(Math.abs(dx) - Math.abs(dy) * 2) <= 1 && normDist < 0.82) {
                                col = dy < 0 ? padLight : padDeep;
                            } else if (dy < 0 && normDist > 0.42) {
                                col = padLight;
                            }
                            rectFn(ox + dx, oy + dy, 1, 1, col);
                        }
                    }
                }
<<<<<<< HEAD
                // Crisp glistening dewdrop bead resting on pad lobe
=======
                // Crisp glistening dewdrop bead resting on near/mid pad lobe
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
                if (f.r >= 8) {
                    rectFn(ox - notchDir * 3, oy - 1, 1, 1, '#d8f3f8');
                }
                if (f.flower) {
                    const flCol = f.flowerCol || '#f472b6';
                    const flHi = flCol === '#fde68a' ? '#fefce8' : '#ffffff';
<<<<<<< HEAD
                    rectFn(ox - 4, oy, 9, 1, padDeep);
                    rectFn(ox - 4, oy - 1, 9, 1, flCol);
                    rectFn(ox - 3, oy - 2, 7, 1, flCol);
                    rectFn(ox - 2, oy - 3, 5, 2, flHi);
                    rectFn(ox - 3, oy - 3, 1, 1, flHi);
                    rectFn(ox + 2, oy - 3, 1, 1, flHi);
                    rectFn(ox - 1, oy - 4, 3, 1, flHi);
                    rectFn(ox, oy - 2, 1, 1, '#f59e0b');
                    rectFn(ox, oy - 3, 1, 1, '#fde047');
=======
                    if (isFarPad) {
                        // Delicate tiny distant lotus bud proportional to small far pad!
                        rectFn(ox - 1, oy, 3, 1, padDeep);
                        rectFn(ox - 1, oy - 1, 3, 1, flCol);
                        rectFn(ox, oy - 2, 1, 1, flHi);
                    } else if (isHeroPad) {
                        // Sculpted multi-layered hero foreground sacred lotus blossom!
                        rectFn(ox - 5, oy, 11, 1, padDeep);
                        rectFn(ox - 5, oy - 1, 11, 1, flCol);
                        rectFn(ox - 4, oy - 2, 9, 1, flCol);
                        rectFn(ox - 3, oy - 3, 7, 2, flHi);
                        rectFn(ox - 4, oy - 3, 1, 1, flHi);
                        rectFn(ox + 3, oy - 3, 1, 1, flHi);
                        rectFn(ox - 2, oy - 4, 5, 1, flHi);
                        rectFn(ox - 1, oy - 5, 3, 1, flHi);
                        rectFn(ox - 1, oy - 2, 3, 1, '#f59e0b');
                        rectFn(ox, oy - 3, 1, 1, '#fde047');
                    } else {
                        rectFn(ox - 4, oy, 9, 1, padDeep);
                        rectFn(ox - 4, oy - 1, 9, 1, flCol);
                        rectFn(ox - 3, oy - 2, 7, 1, flCol);
                        rectFn(ox - 2, oy - 3, 5, 2, flHi);
                        rectFn(ox - 3, oy - 3, 1, 1, flHi);
                        rectFn(ox + 2, oy - 3, 1, 1, flHi);
                        rectFn(ox - 1, oy - 4, 3, 1, flHi);
                        rectFn(ox, oy - 2, 1, 1, '#f59e0b');
                        rectFn(ox, oy - 3, 1, 1, '#fde047');
                    }
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
                }
            };

            if (!f._sprite || f._spriteLight !== isLightMode || f._spriteR !== f.r || f._spriteNotch !== notchDir || f._spriteDepth !== f.depth) {
                const sp = createOffscreenSprite(f.r * 2 + 4, topPad + botPad + 2);
                if (sp) {
                    const { off, sctx } = sp;
                    drawLilyPixels((rx, ryPos, rw, rh, col) => {
                        sctx.fillStyle = col;
                        sctx.fillRect(rx, ryPos, rw, rh);
                    }, f.r + 1, topPad);
                    f._sprite = off;
                    f._spriteLight = isLightMode;
                    f._spriteR = f.r;
                    f._spriteNotch = notchDir;
                    f._spriteDepth = f.depth;
                }
            }

            if (f._sprite) {
                ctx.drawImage(f._sprite, driftX - f.r - 1, Math.round(f.y) - topPad);
            } else {
                drawLilyPixels(pRect, driftX, f.y);
            }

            // BÖLÜM SONU: SULAK ALAN VE AKVARYUM BİTKİLERİ
            
        } else if (f.type === 'brain_coral') {
            // BÖLÜM BAŞI: RESİF VE DENİZ CANLILARI (HUE-SHIFTED DIPLORIA MERCANLAR & KELP)
            const ramp = floraReefCoralRamp(f, isLightMode);
            if (!f._sprite || f._spriteR !== f.r || f._spriteLight !== isLightMode) {
                const sp = createOffscreenSprite((f.r + 2) * 2 + 1, f.r + 4);
                if (sp) {
                    const { off, sctx } = sp;
                    const ox = f.r + 2;
                    const oy = f.r + 1;
                    sctx.fillStyle = 'rgba(3, 10, 24, 0.44)';
                    sctx.fillRect(ox - f.r - 1, oy, (f.r + 1) * 2, 2);
                    sctx.fillStyle = ramp[0];
                    sctx.fillRect(ox - f.r, oy - 1, f.r * 2, 2);
                    for (let dy = -f.r; dy <= 0; dy++) {
                        const span = Math.round(f.r * Math.sqrt(Math.max(0, 1 - (dy * dy) / (f.r * f.r))));
                        for (let dx = -span; dx <= span; dx++) {
                            const groove = Math.sin(dx * 1.25 + Math.cos(dy * 1.15) * 1.65) > 0.12;
                            const lit = (-dx * 0.35 - dy * 0.85) / Math.max(1, f.r);
                            const col = groove ? (lit > 0.52 ? ramp[4] : (lit > 0.15 ? ramp[3] : ramp[2])) : ramp[0];
                            sctx.fillStyle = col;
                            sctx.fillRect(ox + dx, oy + dy, 1, 1);
                        }
                    }
                    f._sprite = off;
                    f._spriteR = f.r;
                    f._spriteLight = isLightMode;
                }
            }
            if (f._sprite) {
                ctx.drawImage(f._sprite, Math.round(f.x - f.r - 2), Math.round(baseGroundY - f.r - 1));
            } else {
                pRect(f.x - f.r, baseGroundY - f.r, f.r * 2, f.r, ramp[2]);
            }

        } else if (f.type === 'tube_sponge') {
            const ramp = floraReefCoralRamp(f, isLightMode);
            const surge = getReefCurrent(f.x, baseGroundY, time) * 0.65;
            pRect(f.x - 5, baseGroundY, 11, 2, 'rgba(3, 10, 24, 0.42)');
            pRect(f.x - 5, baseGroundY - 2, 11, 3, ramp[0]);

            [-3, 0, 3].forEach((ox, idx) => {
                const th = Math.round(f.h * (idx === 1 ? 1.0 : (idx === 0 ? 0.72 : 0.84)));
                for (let y = 0; y < th; y++) {
                    const prog = y / Math.max(1, th);
                    const sway = (surge + Math.sin(time * 0.0014 + f.phase + idx) * 0.65) * prog;
                    const tx = Math.round(f.x + ox + sway);
                    const ty = baseGroundY - y;
                    const isRim = y >= th - 2;
                    pRect(tx - 1, ty, 3, 1, isRim ? ramp[3] : (prog > 0.45 ? ramp[1] : ramp[0]));
                    pRect(tx - 1, ty, 2, 1, isRim ? ramp[4] : (prog > 0.55 ? ramp[3] : ramp[2]));
                    if (y === th - 1) {
                        pRect(tx, ty, 1, 1, '#081226'); // dark hollow osculum mouth
                    }
                }
            });

        } else if (f.type === 'sea_fan') {
            const ramp = floraReefCoralRamp(f, isLightMode);
            const surge = getReefCurrent(f.x, baseGroundY, time) * 1.45;
            const lean = (f.lean || 0) * f.h;
            pRect(f.x - 3, baseGroundY, 7, 1, 'rgba(3, 10, 24, 0.36)');
            pRect(f.x - 2, baseGroundY - 2, 5, 3, ramp[0]);
            pRect(f.x - 1, baseGroundY - 4, 3, 3, ramp[1]);

            // Organic asymmetrical multi-lobed branching Gorgonian Sea Fan (3 fanning coral boughs + notched lacy lattice — ZERO egg ovals!)
            const lobes = [
                { dir: -1, hMult: 0.82, reach: 0.72 },
                { dir: 0, hMult: 1.0, reach: 0.16 },
                { dir: 1, hMult: 0.76, reach: 0.68 },
            ];
            for (let y = 3; y < f.h; y++) {
                const prog = y / Math.max(1, f.h);
                const sway = (surge + Math.sin(time * 0.0014 + f.phase + y * 0.07) * 1.15) * Math.pow(prog, 1.25);
                const baseX = f.x + lean * prog + sway;
                const py = baseGroundY - y;
                // Organic irregular notched width with scalloped lobes (wider upper crown, forked tips!)
                const crownWave = 0.78 + 0.28 * Math.sin(prog * 9.5 + f.phase) + (prog > 0.55 ? 0.18 : 0);
                const halfSpread = Math.max(1, Math.round(Math.pow(prog, 0.62) * (1.0 - Math.pow(Math.max(0, prog - 0.72) / 0.28, 1.8) * 0.55) * 9.5 * crownWave));
                const px = Math.round(baseX);

                // Draw the 3 primary branching skeletal ribs fanning outward from the stem!
                lobes.forEach((lb) => {
                    if (prog <= lb.hMult) {
                        const lp = prog / lb.hMult;
                        const bx = Math.round(baseX + lb.dir * Math.pow(lp, 1.15) * (halfSpread * lb.reach));
                        pRect(bx, py, 1, 1, lp < 0.45 ? ramp[0] : ramp[1]);
                    }
                });

                // Delicate lacy reticulated coral fan webbing connecting the ribs (with organic clefts near crown!)
                for (let dx = -halfSpread; dx <= halfSpread; dx++) {
                    const adx = Math.abs(dx);
                    // Organic cleft notch at the top crown between left, middle & right lobes!
                    if (prog > 0.76 && Math.abs(adx - Math.round(halfSpread * 0.48)) <= 1) continue;
                    const isEdge = adx === halfSpread || (prog > 0.90 && (dx + y) % 2 === 0);
                    if (isEdge) {
                        pRect(px + dx, py, 1, 1, (y % 2 === 0) ? ramp[4] : ramp[3]);
                    } else if (((dx * 3 + y * 2 + Math.round(f.phase * 5)) & 3) === 0) {
                        pRect(px + dx, py, 1, 1, prog > 0.62 ? ramp[3] : ramp[2]);
                    }
                }
            }

        } else if (f.type === 'kelp') {
<<<<<<< HEAD
            const holdfastCol = '#0d2b36';
            const stipeCol = '#134e4a';
            const bladeDark = '#0f766e';
            const bladeMid = '#14b8a6';
            const bladeLight = '#5eead4';
            const bulbCol = '#fde047';
=======
            const surge = getReefCurrent(f.x, baseGroundY, time) * 2.2;
            const holdfastCol = isLightMode ? '#0a333b' : '#051a26';
            const stipeCol = isLightMode ? '#115452' : '#0b3640';
            const bladeDark = isLightMode ? '#167365' : '#105459';
            const bladeMid = isLightMode ? '#29a385' : '#1d827d';
            const bladeLight = isLightMode ? '#6dd9ad' : '#4ec4b8';
            const bulbCol = isLightMode ? '#f0c96c' : '#5eead4';
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)

            pRect(f.x - 3, baseGroundY - 2, 7, 3, holdfastCol);
            for (let y = 0; y < f.h; y++) {
                const prog = y / Math.max(1, f.h);
<<<<<<< HEAD
                const sway = Math.sin(time * 0.0014 + f.phase + y * 0.065) * Math.pow(prog, 1.2) * 5.2;
=======
                const sway = (surge + Math.sin(time * 0.0014 + f.phase + y * 0.06) * 2.4) * Math.pow(prog, 1.25);
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
                const px = Math.round(f.x + sway);
                const py = baseGroundY - y;
                pRect(px, py, 1, 1, stipeCol);

<<<<<<< HEAD
                const leafStep = 7 + ((f.x * 3) % 3);
                if (y > 6 && (y % leafStep) === 0) {
                    const side = (((y / leafStep) | 0) & 1) === 0 ? -1 : 1;
                    const bladeLen = Math.max(3, Math.round((1 - prog * 0.30) * 6));
                    // Gaz keseciği (pneumatocyst) & süzülen dalgalı kelp yaprağı
=======
                const leafStep = 6 + ((f.x * 3) % 3);
                if (y > 5 && (y % leafStep) === 0) {
                    const side = (((y / leafStep) | 0) & 1) === 0 ? -1 : 1;
                    const bladeLen = Math.max(3, Math.round((1 - prog * 0.28) * 6.5));
                    // Natural gas bladder (pneumatocyst) & undulating kelp frond blade
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
                    pRect(px + side, py, 1, 1, bulbCol);
                    for (let b = 2; b <= bladeLen; b++) {
                        const bx = px + side * b;
                        const by = py + Math.round(Math.sin(time * 0.002 + b * 0.6 + f.phase) * 0.6 + (b > 3 ? 1 : 0));
                        const bh = b < bladeLen ? 2 : 1;
                        pRect(bx, by, 1, bh, b === bladeLen ? bladeLight : (b <= 3 ? bladeMid : bladeDark));
                    }
                }
            }

        } else if (f.type === 'anemone') {
            const ramp = floraReefCoralRamp(f, isLightMode);
            const surge = getReefCurrent(f.x, baseGroundY, time) * 0.85;
            pRect(f.x - 5, baseGroundY, 11, 2, 'rgba(3, 10, 24, 0.42)');
            pRect(f.x - 4, baseGroundY - 2, 9, 2, ramp[0]);
            pRect(f.x - 3, baseGroundY - 4, 7, 3, ramp[1]);
            pRect(f.x - 4, baseGroundY - 5, 9, 2, ramp[2]);

            for (let t = -3; t <= 3; t++) {
                const tLen = Math.round(f.h * (1 - Math.abs(t) * 0.06));
                const sway = surge + Math.sin(time * 0.0028 + f.phase + t * 0.7) * 1.4;
                for (let y = 5; y <= tLen; y++) {
                    const prog = (y - 5) / Math.max(1, tLen - 5);
                    const tx = Math.round(f.x + t * (1.15 + prog * 0.55) + sway * prog);
                    const ty = baseGroundY - y;
                    if (y >= tLen - 1) {
                        pRect(tx, ty, 2, 2, ramp[3]);
                        pRect(tx, ty, 1, 1, ramp[4]);
                    } else {
                        pRect(tx, ty, 1, 1, prog > 0.5 ? ramp[3] : ramp[2]);
                    }
                }
            }

        } else if (f.type === 'feather_duster') {
            // NEW: Delicate Sabellastarte Feather Duster Tubeworm Blooms (twin calcareous stalks + feathery radial crowns!)
            const ramp = floraReefCoralRamp(f, isLightMode);
            const surge = getReefCurrent(f.x, baseGroundY, time) * 0.95;
            const tubeDark = isLightMode ? '#293e4a' : '#121f33';
            const tubeLit = isLightMode ? '#5b7682' : '#2f4563';
            pRect(f.x - 4, baseGroundY, 9, 2, 'rgba(3, 10, 24, 0.42)');

            const stalks = [
                { ox: -2, hMult: 1.0, lean: -1.8, r: 4.4 },
                { ox: 3, hMult: 0.72, lean: 2.2, r: 3.4 },
            ];
            stalks.forEach((st, idx) => {
                const sh = Math.max(7, Math.round(f.h * st.hMult));
                let tipX = f.x + st.ox;
                let tipY = baseGroundY - sh;
                for (let y = 0; y < sh; y++) {
                    const p = y / sh;
                    tipX = Math.round(f.x + st.ox + st.lean * p * p + surge * p * 0.6);
                    tipY = baseGroundY - y;
                    pRect(tipX, tipY, 2, 1, tubeDark);
                    pRect(tipX, tipY, 1, 1, tubeLit);
                }
                // Delicate banded spiral-plume radioles fanning outward from tube rim!
                const fanWave = Math.sin(time * 0.0026 + f.phase + idx * 1.6) * 0.8;
                for (let a = -3; a <= 3; a++) {
                    const ang = -Math.PI * 0.5 + a * 0.34 + fanWave * 0.14;
                    const rLen = Math.max(3, Math.round(st.r * (1 - Math.abs(a) * 0.08)));
                    for (let s = 1; s <= rLen; s++) {
                        const px = Math.round(tipX + Math.cos(ang) * s);
                        const py = Math.round(tipY + Math.sin(ang) * s);
                        const col = s === rLen ? ramp[4] : (s % 2 === 0 ? ramp[3] : ramp[1]);
                        pRect(px, py, 1, 1, col);
                    }
                }
                pRect(tipX, tipY, 1, 1, ramp[4]);
            });

        } else if (f.type === 'coral_cluster') {
            // NEW: Bioluminescent Goniopora / Sun-Coral Flower-Polyp Bouquet (fleshy stalks + tiny 5-point star polyps!)
            const ramp = floraReefCoralRamp(f, isLightMode);
            const surge = getReefCurrent(f.x, baseGroundY, time) * 0.55;
            pRect(f.x - 5, baseGroundY, 11, 2, 'rgba(3, 10, 24, 0.44)');
            pRect(f.x - 4, baseGroundY - 2, 9, 3, ramp[0]);
            pRect(f.x - 3, baseGroundY - 4, 7, 3, ramp[1]);

            const buds = [
                [-4, 0.72, -1],
                [-1, 1.0, 0],
                [2, 0.86, 1],
                [5, 0.64, 1],
            ];
            buds.forEach(([ox, hm, side], idx) => {
                const bh = Math.max(5, Math.round(f.h * hm));
                const sway = Math.round((surge + Math.sin(time * 0.0022 + f.phase + idx) * 0.9) * 0.8);
                const bx = Math.round(f.x + ox + sway);
                const by = baseGroundY - bh;
                for (let y = 2; y < bh; y++) {
                    const p = y / bh;
                    pRect(Math.round(f.x + ox * (0.55 + p * 0.45) + sway * p), baseGroundY - y, 1, 1, y < bh - 2 ? ramp[1] : ramp[2]);
                }
                // Tiny glowing flower-polyp head (cross petals + luminous stamen!)
                pRect(bx - 1, by - 1, 3, 3, ramp[2]);
                pRect(bx - 2, by, 5, 1, ramp[3]);
                pRect(bx, by - 2, 1, 5, ramp[3]);
                pRect(bx, by, 1, 1, ramp[4]);
                void side;
            });

        } else if (f.type === 'barrel_sponge') {
            // NEW: Sculpted Xestospongia Giant Barrel Sponge (fluted vertical ribs, hollow dark crater rim & glowing pores!)
            const ramp = floraReefCoralRamp(f, isLightMode);
            const h = Math.max(8, f.h || 14);
            const wMax = Math.max(4, f.w || 6);
            pRect(f.x - wMax, baseGroundY, wMax * 2 + 1, 2, 'rgba(3, 10, 24, 0.44)');
            for (let y = 0; y < h; y++) {
                const p = y / Math.max(1, h - 1);
                // Sculpted barrel chalice curve (narrower foot, rounded belly, slight flaring fluted lip!)
                const profile = 0.64 + Math.sin(p * Math.PI * 0.85) * 0.36 + (p > 0.82 ? (p - 0.82) * 0.55 : 0);
                const hw = Math.max(2, Math.round(wMax * profile));
                const py = baseGroundY - y;
                for (let dx = -hw; dx <= hw; dx++) {
                    const isRim = y >= h - 2;
                    const isCrevice = Math.abs(dx) % 3 === 1 && y > 1 && y < h - 2;
                    let col;
                    if (isRim) {
                        col = Math.abs(dx) <= hw - 2 && y === h - 1 ? '#070f22' : (dx < 0 ? ramp[4] : ramp[3]);
                    } else if (dx === -hw) {
                        col = ramp[3];
                    } else if (dx === hw) {
                        col = ramp[0];
                    } else if (isCrevice) {
                        col = ramp[0];
                    } else {
                        col = dx < 0 ? ramp[2] : ramp[1];
                    }
                    pRect(f.x + dx, py, 1, 1, col);
                }
                // Subtle bioluminescent pore bead on the fluted barrel ribs at Night
                if (!isLightMode && y === Math.floor(h * 0.55)) {
                    pRect(f.x - 1, py, 1, 1, ramp[4]);
                }
            }
            // BÖLÜM SONU: RESİF VE DENİZ CANLILARI
        }
    });
}

// ============================================================================
// BÖLÜM SONU: FLORA VE BİTKİ KÜMELERİNİN HAREKETLİ ÇİZİMİ
// ============================================================================
