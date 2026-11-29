import { flora, pw, ph, pRect, ctx } from './07-habitat-state.js';
import { isLightMode } from './01-core-ui.js';
import { getGroundY } from './habitat-geometry.js';
import { getMeadowPalette, getMeadowWind } from './meadow-diorama.js';
import { getBotanicalPalette, getBotanicalWind } from './botanical-diorama.js';
import { getRainforestPalette, getRainforestWind } from './rainforest-diorama.js';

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
            // BÖLÜM BAŞI: AĞAÇ, SARMAŞIK VE ORMAN FLORASI
            for (let y = 0; y < f.len; y += 2) {
                const prog = y / f.len;
                const sway = Math.sin(time * 0.0015 + f.phase + y * 0.07) * (1.0 + prog * 3.0);
                const px = Math.round(f.x + sway);
                const py = f.branchY + y;
                pRect(px, py, 1, 2, '#3b1806');
                if (y > 2 && y % 4 === 0) {
                    const span = Math.max(1, Math.round((1 - prog * 0.45) * 3));
                    pRect(px - span, py, span * 2 + 1, 1, f.col);
                    pRect(px - span + 1, py - 1, Math.max(1, span * 2 - 1), 3, f.col);
                    pRect(px, py - 1, 1, 1, '#fde047');
                    pRect(px - 1, py, 1, 1, '#fca5a5');
                }
            }

        } else if (f.type === 'bamboo_stalk') {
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
                        }
                    }
                }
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
            if (!f._cols) {
                f._cols = {
                    base: `hsla(${f.hue}, 70%, 28%, 0.95)`,
                    main: `hsla(${f.hue}, 85%, 52%, 0.92)`,
                    hi: `hsla(${f.hue}, 95%, 68%, 0.95)`,
                };
            }
            const baseCol = f._cols.base;
            const mainCol = f._cols.main;
            const hiCol = f._cols.hi;
            const tipCol = '#fef08a';

            pRect(f.x - 3, baseGroundY - 1, 7, 3, baseCol);
            pRect(f.x - 2, baseGroundY - 2, 5, 2, mainCol);

            for (let b = -1; b <= 1; b++) {
                const bh = Math.round(f.h * (b === 0 ? 1 : 0.78));
                for (let y = 0; y < bh; y++) {
                    const prog = y / bh;
                    const sway = Math.sin(time * 0.001 + f.phase) * prog * 0.8;
                    const px = Math.round(f.x + b * Math.pow(prog, 1.15) * 6.5 + sway);
                    const py = baseGroundY - y;
                    const col = y >= bh - 2 ? tipCol : (y < 4 ? baseCol : (y % 2 === 0 ? hiCol : mainCol));
                    pRect(px, py, 2, 1, col);

                    if (b !== 0 && y >= Math.floor(bh * 0.50) && y <= Math.floor(bh * 0.50) + 4) {
                        const subStep = y - Math.floor(bh * 0.50);
                        const sx = px + b * (1 + Math.floor(subStep * 0.6));
                        const sy = py - subStep;
                        pRect(sx, sy, 2, 1, subStep >= 3 ? tipCol : hiCol);
                    }
                }
            }
            
        } else if (f.type === 'willow_frond') {
            const stemCol = isLightMode ? '#15803d' : '#0b4635';
            const leafCol = isLightMode ? '#22c55e' : '#10b981';
            const tipCol = isLightMode ? '#86efac' : '#34d399';
            pRect(f.x - 1, f.startY - 1, 3, 2, '#3b281e');
            for (let y = 0; y < f.len; y += 2) {
                const prog = y / f.len;
                const sway = Math.sin(time * 0.0014 + f.phase + y * 0.05) * (1.2 + prog * 4.5);
                const px = Math.round(f.x + sway);
                const py = f.startY + y;
                pRect(px, py, 1, 2, stemCol);
                if (y > 3 && y % 4 === 0) {
                    const side = (y % 8 === 0) ? -1 : 1;
                    pRect(px + side, py, 2, 1, prog > 0.72 ? tipCol : leafCol);
                    pRect(px + side * 2, py + 1, 1, 1, prog > 0.60 ? tipCol : leafCol);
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
            // BÖLÜM BAŞI: SULAK ALAN VE AKVARYUM BİTKİLERİ
            const sway = Math.sin(time * 0.0015 + f.phase) * 0.6;
            const darkCol = isLightMode ? '#15803d' : '#064e3b';
            const midCol = isLightMode ? '#16a34a' : '#047857';
            const hiCol = isLightMode ? '#4ade80' : '#10b981';
            pRect(f.x - f.w, baseGroundY - 1, f.w * 2, 2, darkCol);
            pRect(f.x - f.w + 1 + sway, baseGroundY - f.h, f.w * 2 - 2, f.h, midCol);
            pRect(f.x - 1 + sway, baseGroundY - f.h, 2, 1, hiCol);

        } else if (f.type === 'amazon_sword') {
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
                    const fillCol = b < 0 ? bladeSun : (b === 0 ? bladeMid : bladeShadow);
                    pRect(cx - halfW, cy, halfW * 2 + 1, 1, fillCol);
                    if (halfW >= 2 && b <= 0 && prog > 0.30 && prog < 0.88) {
                        pRect(cx - halfW, cy, 1, 1, bladeRim);
                    }
                    pRect(cx, cy, 1, 1, prog < 0.35 ? crownCol : bladeSun);
                }
            });

        } else if (f.type === 'hornwort') {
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
                    const oppLen = Math.max(2, leafLen - 2);
                    for (let d = 1; d <= oppLen; d++) {
                        pRect(px - side * d, py + 1 - Math.floor(d * 0.5), 1, 1, d === oppLen ? plumeHi : plumeMid);
                    }
                }
            }
            const crownSway = Math.round(f.x + Math.sin(time * 0.0016 + f.phase + f.h * 0.05) * 4.5);
            const crownY = Math.max(6, Math.round(baseGroundY - f.h));
            pRect(crownSway - 2, crownY, 5, 2, plumeHi);
            pRect(crownSway - 1, crownY - 1, 3, 1, plumeTip);

        } else if (f.type === 'pistia') {
            const drift = Math.sin(time * 0.0012 + f.phase) * 3.5;
            const px = Math.round(f.x + drift);
            pRect(px - 5, 2, 11, 2, isLightMode ? '#16a34a' : '#0f5138');
            pRect(px - 4, 1, 9, 2, isLightMode ? '#22c55e' : '#15803d');
            pRect(px - 2, 1, 5, 1, '#86efac');
            for (let r = 0; r < f.rootLen; r++) {
                const rw = Math.sin(time * 0.002 + r * 0.25 + f.phase) * 1.4;
                const rootAlpha = (0.42 * (1 - r / f.rootLen)).toFixed(2);
                pRect(px + rw, 3 + r, 1, 1, `rgba(167, 243, 208, ${rootAlpha})`);
                if (r < f.rootLen * 0.72) {
                    pRect(px - 2 + rw * 0.8, 3 + r, 1, 1, `rgba(52, 211, 153, ${rootAlpha})`);
                    pRect(px + 2 + rw * 0.8, 3 + r, 1, 1, `rgba(52, 211, 153, ${rootAlpha})`);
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
            const sheathCol = isLightMode ? '#14532d' : '#063729';
            const bladeCol = isLightMode ? '#15803d' : '#0d5946';
            const bladeHi = isLightMode ? '#22c55e' : '#10b981';
            pRect(f.x - 2, baseGroundY - 1, 5, 2, sheathCol);
            for (let blade = -1; blade <= 1; blade++) {
                const bh = f.h * (blade === 0 ? 1 : 0.78);
                for (let y = 0; y < bh; y += 2) {
                    const prog = y / bh;
                    const sway = Math.sin(time * 0.0015 + f.phase + y * 0.05) * prog * 2.4 + blade * (y * 0.15);
                    pRect(f.x + sway, baseGroundY - y, blade === 0 ? 2 : 1, 2, blade === 0 ? bladeCol : bladeHi);
                }
            }
            const topX = Math.round(f.x + Math.sin(time * 0.0015 + f.phase + f.h * 0.05) * 2.4);
            const topY = Math.round(baseGroundY - f.h);
            pRect(topX - 1, topY + 1, 3, 1, bladeCol);
            pRect(topX - 3, topY - 1, 2, 2, f.col);
            pRect(topX + 2, topY - 1, 2, 2, f.col);
            pRect(topX - 2, topY - 2, 5, 2, f.col);
            pRect(topX - 1, topY - 4, 3, 3, f.col);
            pRect(topX, topY - 2, 1, 2, '#fef9c3');

        } else if (f.type === 'papyrus') {
            const stemDark = isLightMode ? '#14532d' : '#063729';
            const stemCol = isLightMode ? '#166534' : '#0c4a38';
            const rayCol = isLightMode ? '#22c55e' : '#10b981';
            let topX = f.x;
            const topY = Math.round(baseGroundY - f.h);
            pRect(f.x - 2, baseGroundY - 1, 5, 2, stemDark);
            for (let y = 0; y < f.h; y += 2) {
                const sway = Math.sin(time * 0.0014 + f.phase + y * 0.05) * (y / f.h) * 3;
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

        } else if (f.type === 'val' || f.type === 'ludwigia') {
            pRect(f.x - 2, baseGroundY - 1, 5, 2, f.type === 'ludwigia' ? '#29091d' : '#081d2e');
            if (f.type === 'val') {
                [-1, 0, 1].forEach((ribbon) => {
                    const rh = f.h * (ribbon === 0 ? 1 : 0.84);
                    for (let y = 0; y < rh; y++) {
                        const prog = y / Math.max(1, rh);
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
                        pRect(px + 1, py - (alt < 0 ? 1 : 0), 4, 2, deepCol);
                        pRect(px + 1, py - 1 - (alt < 0 ? 1 : 0), 3, 1, midCol);
                    }
                }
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
                }
            }
            f.tipX = tipX;
            f.tipY = baseGroundY - f.h;
            
        } else if (f.type === 'lily') {
            const driftX = Math.round(f.x + Math.sin(time * 0.001 + (f.phase || 0)) * 1.2);
            const ry = Math.max(2, Math.ceil(f.r * 0.55));
            const notchDir = f.notchDir || 1;
            const topPad = Math.max(ry, f.flower ? 5 : ry);
            const botPad = Math.max(ry, 4);

            const drawLilyPixels = (rectFn, ox, oy) => {
                const padDeep = isLightMode ? '#144528' : '#062620';
                const padMid = isLightMode ? '#1f6338' : '#0c4034';
                const padLight = isLightMode ? '#33854c' : '#155c4a';
                const padRim = isLightMode ? '#6cb070' : '#2c8a72';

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
                // Crisp glistening dewdrop bead resting on pad lobe
                if (f.r >= 8) {
                    rectFn(ox - notchDir * 3, oy - 1, 1, 1, '#d8f3f8');
                }
                if (f.flower) {
                    const flCol = f.flowerCol || '#f472b6';
                    const flHi = flCol === '#fde68a' ? '#fefce8' : '#ffffff';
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
            };

            if (!f._sprite || f._spriteLight !== isLightMode || f._spriteR !== f.r || f._spriteNotch !== notchDir) {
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
                }
            }

            if (f._sprite) {
                ctx.drawImage(f._sprite, driftX - f.r - 1, Math.round(f.y) - topPad);
            } else {
                drawLilyPixels(pRect, driftX, f.y);
            }

            // BÖLÜM SONU: SULAK ALAN VE AKVARYUM BİTKİLERİ
            
       } else if (f.type === 'brain_coral') {
            // BÖLÜM BAŞI: RESİF VE DENİZ CANLILARI
            if (!f._sprite || f._spriteR !== f.r) {
                const sp = createOffscreenSprite((f.r + 1) * 2 + 1, f.r + 3);
                if (sp) {
                    const { off, sctx } = sp;
                    const ox = f.r + 1;
                    const oy = f.r;
                    sctx.fillStyle = 'rgba(5, 4, 23, 0.48)';
                    sctx.fillRect(ox - f.r - 1, oy, (f.r + 1) * 2, 2);
                    sctx.fillStyle = '#1e1b4b';
                    sctx.fillRect(ox - f.r, oy - 1, f.r * 2, 2);
                    for (let dy = -f.r; dy <= 0; dy++) {
                        const span = Math.round(f.r * Math.sqrt(Math.max(0, 1 - (dy * dy) / (f.r * f.r))));
                        for (let dx = -span; dx <= span; dx++) {
                            const groove = Math.sin(dx * 1.35 + Math.cos(dy * 1.2) * 1.5) > 0.15;
                            const isRim = dy < -f.r * 0.6 && Math.abs(dx) < span * 0.6;
                            const lightness = groove ? (isRim ? 74 : 64) : 26;
                            sctx.fillStyle = `hsla(${f.hue}, 90%, ${lightness}%, 0.92)`;
                            sctx.fillRect(ox + dx, oy + dy, 1, 1);
                        }
                    }
                    f._sprite = off;
                    f._spriteR = f.r;
                }
            }
            if (f._sprite) {
                ctx.drawImage(f._sprite, Math.round(f.x - f.r - 1), Math.round(baseGroundY - f.r));
            } else {
                pRect(f.x - f.r - 1, baseGroundY, (f.r + 1) * 2, 2, 'rgba(5, 4, 23, 0.48)');
                pRect(f.x - f.r, baseGroundY - 1, f.r * 2, 2, '#1e1b4b');
                for (let dy = -f.r; dy <= 0; dy++) {
                    const span = Math.round(f.r * Math.sqrt(Math.max(0, 1 - (dy * dy) / (f.r * f.r))));
                    for (let dx = -span; dx <= span; dx++) {
                        const groove = Math.sin(dx * 1.35 + Math.cos(dy * 1.2) * 1.5) > 0.15;
                        const isRim = dy < -f.r * 0.6 && Math.abs(dx) < span * 0.6;
                        const lightness = groove ? (isRim ? 74 : 64) : 26;
                        const col = `hsla(${f.hue}, 90%, ${lightness}%, 0.92)`;
                        pRect(f.x + dx, baseGroundY + dy, 1, 1, col);
                    }
                }
            }

        } else if (f.type === 'tube_sponge') {
            if (!f._cols) {
                const steps = 8;
                const walls = [];
                const shades = [];
                for (let s = 0; s < steps; s++) {
                    const lum = Math.round(32 + (s / (steps - 1)) * 28);
                    walls.push(`hsla(${f.hue}, 88%, ${lum}%, 0.90)`);
                    shades.push(`hsla(${f.hue}, 78%, ${Math.max(20, lum - 12)}%, 0.90)`);
                }
                f._cols = { baseShade: `hsla(${f.hue}, 75%, 24%, 0.92)`, walls, shades };
            }
            const baseShade = f._cols.baseShade;
            pRect(f.x - 5, baseGroundY, 11, 2, 'rgba(5, 4, 23, 0.45)');
            pRect(f.x - 5, baseGroundY - 2, 11, 3, baseShade);

            [-3, 0, 3].forEach((ox, idx) => {
                const th = Math.round(f.h * (idx === 1 ? 1 : (idx === 0 ? 0.76 : 0.84)));
                for (let y = 0; y < th; y++) {
                    const prog = y / th;
                    const sway = Math.sin(time * 0.0012 + f.phase + idx) * prog * 0.8;
                    const tx = Math.round(f.x + ox + sway);
                    const ty = baseGroundY - y;
                    const isTop = y >= th - 2;
                    const stepIdx = Math.min(7, Math.floor(prog * 8));
                    const wallCol = isTop ? '#fef08a' : f._cols.walls[stepIdx];
                    const shadeCol = f._cols.shades[stepIdx];
                    pRect(tx - 1, ty, 3, 1, shadeCol);
                    pRect(tx - 1, ty, 2, 1, wallCol);
                    if (y === th - 1) {
                        pRect(tx, ty, 1, 1, '#1e1b4b');
                    }
                }
            });

        } else if (f.type === 'sea_fan') {
            if (!f._cols) {
                f._cols = {
                    vein: `hsla(${f.hue}, 85%, 45%, 0.90)`,
                    mesh: `hsla(${f.hue}, 92%, 64%, 0.78)`,
                };
            }
            const stalkCol = '#311042';
            const veinCol = f._cols.vein;
            const meshCol = f._cols.mesh;
            const polypCol = '#fef08a';

            pRect(f.x - 2, baseGroundY - 1, 5, 2, stalkCol);
            pRect(f.x - 1, baseGroundY - 4, 3, 4, stalkCol);

            for (let y = 3; y < f.h; y++) {
                const prog = y / f.h;
                const sway = Math.sin(time * 0.0014 + f.phase + y * 0.08) * prog * 2.5;
                const spread = Math.round(Math.sin(prog * Math.PI * 0.92) * 7);
                const px = Math.round(f.x + sway);
                const py = baseGroundY - y;

                pRect(px, py, 1, 1, y < f.h * 0.45 ? stalkCol : veinCol);
                for (let dx = -spread; dx <= spread; dx++) {
                    const isEdge = Math.abs(dx) === spread;
                    const isMainVein = Math.abs(dx) === Math.round(spread * 0.5);
                    if (isEdge) {
                        pRect(px + dx, py, 1, 1, (y % 3 === 0) ? polypCol : meshCol);
                    } else if (isMainVein || (dx + y) % 2 === 0) {
                        pRect(px + dx, py, 1, 1, isMainVein ? veinCol : meshCol);
                    }
                }
            }

        } else if (f.type === 'kelp') {
            const holdfastCol = '#0d2b36';
            const stipeCol = '#134e4a';
            const bladeDark = '#0f766e';
            const bladeMid = '#14b8a6';
            const bladeLight = '#5eead4';
            const bulbCol = '#fde047';

            pRect(f.x - 3, baseGroundY - 2, 7, 3, holdfastCol);
            for (let y = 0; y < f.h; y++) {
                const prog = y / Math.max(1, f.h);
                const sway = Math.sin(time * 0.0014 + f.phase + y * 0.065) * Math.pow(prog, 1.2) * 5.2;
                const px = Math.round(f.x + sway);
                const py = baseGroundY - y;
                pRect(px, py, 1, 1, stipeCol);

                const leafStep = 7 + ((f.x * 3) % 3);
                if (y > 6 && (y % leafStep) === 0) {
                    const side = (((y / leafStep) | 0) & 1) === 0 ? -1 : 1;
                    const bladeLen = Math.max(3, Math.round((1 - prog * 0.30) * 6));
                    // Gaz keseciği (pneumatocyst) & süzülen dalgalı kelp yaprağı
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
            if (!f._cols) {
                const grad = [];
                for (let s = 0; s < 5; s++) {
                    grad.push(`hsla(${f.hue}, 92%, ${56 + s * 4}%, 0.88)`);
                }
                f._cols = { grad };
            }
            pRect(f.x - 4, baseGroundY, 9, 2, 'rgba(5, 4, 23, 0.45)');
            pRect(f.x - 4, baseGroundY - 2, 9, 2, '#3b0764');
            pRect(f.x - 3, baseGroundY - 4, 7, 3, '#581c87');
            pRect(f.x - 4, baseGroundY - 5, 9, 2, '#701a75');

            for (let t = -3; t <= 3; t++) {
                const tLen = Math.round(f.h * (1 - Math.abs(t) * 0.06));
                const sway = Math.sin(time * 0.003 + f.phase + t * 0.7) * 1.8;
                for (let y = 5; y <= tLen; y++) {
                    const prog = (y - 5) / Math.max(1, tLen - 5);
                    const tx = Math.round(f.x + t * (1.1 + prog * 0.5) + sway * prog);
                    const ty = baseGroundY - y;
                    const col = y >= tLen - 1 ? '#fef08a' : f._cols.grad[Math.min(4, Math.floor(prog * 5))];
                    pRect(tx, ty, 1, 1, col);
                }
            }
            // BÖLÜM SONU: RESİF VE DENİZ CANLILARI
        }
    });
}

// ============================================================================
// BÖLÜM SONU: FLORA VE BİTKİ KÜMELERİNİN HAREKETLİ ÇİZİMİ
// ============================================================================
