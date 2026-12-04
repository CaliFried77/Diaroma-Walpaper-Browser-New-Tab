import { stimuli, canvas, ctx, PIXEL_SCALE, HABITATS, currentHabitatIdx, pw, ph, frameScale, pRect } from './07-habitat-state.js';
import { getArcticLandingY } from './arctic-geometry.js';
import { getGroundY } from './habitat-geometry.js';
import { tryInteractAmbientWildlife, hasAmbientWildlifeAt } from './habitat-ambient-wildlife.js';
import { pushGpuWaterRipple } from './pixel-gpu-engine.js';
<<<<<<< HEAD
=======
import { getWetlandWaterlineY } from './wetland-diorama.js';
import { getBettaSubstrateY } from './betta-diorama.js';
import { getReefFloorY } from './reef-diorama.js';
import { getKoiWaterlineY, getKoiLandmarks } from './koi-diorama.js';
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)

/* HABITAT INTERACTIONS — user input that spawns food/stimuli or triggers direct ambient wildlife reactions. */

function getCanvasLogicalPoint(e) {
    const rect = typeof canvas.getBoundingClientRect === 'function' ? canvas.getBoundingClientRect() : null;
    if (rect && rect.width >= Math.max(120, pw) && rect.height >= Math.max(80, ph)) {
        return {
            px: (e.clientX - rect.left) * (pw / rect.width),
            py: (e.clientY - rect.top) * (ph / rect.height)
        };
    }
    return {
        px: e.clientX / PIXEL_SCALE,
        py: e.clientY / PIXEL_SCALE
    };
}

// ============================================================================
// BÖLÜM BAŞI: SAHNEYE TIKLAYARAK YEM VE UYARAN BIRAKMA YA DA CANLIYA DOKUNMA
// Her habitatın interactionProfile değeri doğru uyaran türünü belirler.
// ============================================================================

let lastPointerDownAt = 0;

canvas.addEventListener('pointermove', (e) => {
    if (!canvas || !canvas.style) return;
    const { px, py } = getCanvasLogicalPoint(e);
    const activeHabitat = HABITATS[currentHabitatIdx];
    canvas.style.cursor = (activeHabitat && hasAmbientWildlifeAt(activeHabitat.sceneProfile, px, py))
        ? 'pointer'
        : '';
});

function handleCanvasPress(e) {
    if (typeof e.button === 'number' && e.button !== 0) return;
    const now = Date.now();
    if (e && e.type === 'pointerdown') {
        lastPointerDownAt = now;
    } else if (e && e.type === 'mousedown' && now - lastPointerDownAt < 400) {
        return;
    }

    const { px, py } = getCanvasLogicalPoint(e);
    const activeHabitat = HABITATS[currentHabitatIdx];
    if (activeHabitat && tryInteractAmbientWildlife(activeHabitat.sceneProfile, px, py)) {
        return;
    }
    const interactionProfile = activeHabitat.interactionProfile;

    if (interactionProfile === 'nectar') {
        for (let i = 0; i < 3; i++) {
            const offset = (i - 1) * (7 + Math.random() * 4);
            const bx = Math.max(16, Math.min(pw - 16, px + offset));
            const groundY = getGroundY(bx, 'meadow', pw, ph);
            // Always lands solidly onto the earth bank and sprouts a grounded wildflower (zero floating blossoms!)
            const bloomH = 8 + i * 2 + Math.floor(Math.random() * 4);
            const targetY = groundY - bloomH;
            const startsInAir = py < groundY - 4;
            stimuli.push({
                type: 'honey_nectar',
                x: bx,
                y: startsInAir ? Math.min(py, groundY - 6) : groundY,
                baseY: startsInAir ? Math.min(py, groundY - 6) : groundY,
                targetY,
                bloomH,
                grow: startsInAir ? 0 : 1,
                vy: 0.55,
                landed: !startsInAir,
                variant: i % 3,
                phase: Math.random() * Math.PI * 2,
                ripple: 0,
                life: 520,
                claimedBy: null
            });
        }
    } else if (interactionProfile === 'blossom') {
        const paletteChoices = [
            { kind: 'sakura', hi: '#fff1f5', color: '#f7b2c7', shade: '#c95d7e', core: '#fde047' },
            { kind: 'wisteria', hi: '#f5e8ff', color: '#cfa3eb', shade: '#7e48a3', core: '#fef08a' },
            { kind: 'tearose', hi: '#fffbeb', color: '#fcd378', shade: '#d4822a', core: '#ffffff' },
        ];
        for (let i = 0; i < 3; i++) {
            const bx = Math.max(14, Math.min(pw - 14, px + (i - 1) * 14));
            const groundY = getGroundY(bx, 'botanical', pw, ph);
            const by = Math.max(14, Math.min(groundY - 4, py + (Math.random() - 0.5) * 12));
            const pick = paletteChoices[i % paletteChoices.length];
            stimuli.push({
                type: 'floating_blossom',
                kind: pick.kind,
                x: bx,
                y: by,
                vx: (Math.random() - 0.5) * 0.05,
                vy: 0.07 + Math.random() * 0.035,
                landed: by >= groundY - 4,
                beingSipped: false,
                phase: Math.random() * Math.PI * 2,
                hi: pick.hi,
                color: pick.color,
                petalShade: pick.shade,
                core: pick.core,
                life: 720,
                claimedBy: null
            });
        }
    } else if (interactionProfile === 'bloodworm') {
        pushGpuWaterRipple(px / Math.max(1, pw), Math.max(6, py) / Math.max(1, ph), 0.75);
        for (let i = 0; i < 3; i++) {
            const bx = Math.max(14, Math.min(pw - 14, px + (i - 1) * 8 + (Math.random() - 0.5) * 4));
            const by = Math.max(8, Math.min(ph - 16, py + (Math.random() - 0.5) * 6));
            stimuli.push({
                type: 'bloodworm',
                x: bx,
                y: by,
                vy: 0.12 + Math.random() * 0.05,
                landed: false,
                dir: Math.random() < 0.5 ? 1 : -1,
                bubbleLife: 24,
                phase: Math.random() * Math.PI * 2,
                life: 340,
                claimedBy: null
            });
        }
    } else if (interactionProfile === 'midge') {
        const wl = getWetlandWaterlineY(ph);
        if (py >= wl - 12) {
            pushGpuWaterRipple(px / Math.max(1, pw), Math.max(wl + 2, py) / Math.max(1, ph), 0.88);
        }
        for (let i = 0; i < 3; i++) {
            const bx = Math.max(16, Math.min(pw - 16, px + (i - 1) * 10 + (Math.random() - 0.5) * 5));
            const by = Math.max(22, Math.min(ph - 22, py + (Math.random() - 0.5) * 10));
            const overWater = by >= wl - 18;
            const waterSurfaceY = Math.max(wl + 4, Math.min(ph - 8, by + 10));
            stimuli.push({
                type: 'midge',
                x: bx,
                y: overWater ? waterSurfaceY - 2 : by,
                baseX: bx,
                baseY: by,
                emergeY: overWater ? waterSurfaceY : null,
                ripple: overWater ? (i === 1 ? 1 : 0.4) : 0,
                variant: i % 3,
                phase: Math.random() * Math.PI * 2,
                life: 320,
                claimedBy: null
            });
        }
    } else if (interactionProfile === 'plankton') {
        pushGpuWaterRipple(px / Math.max(1, pw), Math.max(8, py) / Math.max(1, ph), 0.78);
        for (let i = 0; i < 2; i++) {
            const bx = Math.max(18, Math.min(pw - 18, px + (i - 0.5) * 14));
            const maxDepthY = getReefFloorY(bx, pw, ph) - 12;
            const by = Math.max(14, Math.min(maxDepthY, py + (Math.random() - 0.5) * 10));
            stimuli.push({
                type: 'plankton_swarm',
                x: bx,
                y: by,
                phase: Math.random() * Math.PI * 2,
                life: 620,
                claimedBy: null
            });
        }
    } else if (interactionProfile === 'pellet') {
<<<<<<< HEAD
        pushGpuWaterRipple(px / Math.max(1, pw), py / Math.max(1, ph), 0.92);
=======
        const wl = getKoiWaterlineY(ph);
        const lm = getKoiLandmarks(pw, ph);
        const ripY = Math.max(wl + 6, Math.min(ph - 12, py));
        pushGpuWaterRipple(px / Math.max(1, pw), ripY / Math.max(1, ph), 0.92);
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
        for (let i = 0; i < 3; i++) {
            const rawX = Math.max(20, Math.min(pw - 24, px + (i - 1) * 6 + (Math.random() - 0.5) * 4));
            const nx = rawX / Math.max(1, pw);
            const inIslandX = rawX > lm.islandCx - lm.islandRx - 8 && rawX < lm.islandCx + lm.islandRx + 8;
            const minWaterY = inIslandX ? lm.islandWaterY + 12 : wl + 8;
            const maxWaterY = (nx <= 0.30 || nx >= 0.68)
                ? Math.max(minWaterY + 4, getGroundY(rawX, 'koi-pond', pw, ph) - 10)
                : ph - 12;
            const rawY = Math.max(minWaterY, Math.min(maxWaterY, py + (Math.random() - 0.5) * 8));
            stimuli.push({
                type: 'koi_pellet',
                x: rawX,
                y: rawY,
                baseY: rawY,
                phase: Math.random() * Math.PI * 2,
                ripple: 1,
                life: 260,
                claimedBy: null
            });
        }
    } else if (interactionProfile === 'fruit') {
        // Spawn a trio of realistic gravity-falling rainforest fruits (Mango, Cut Dragonfruit, Golden Banana Hand / Papaya)
        // They fall gently from the click height and settle naturally onto the mossy riverbank or float on the river — ZERO floating mid-air fruit!
        const kinds = ['mango', 'dragonfruit', 'banana', 'papaya'];
        const basePick = Math.floor(Math.random() * 4);
        for (let i = 0; i < 3; i++) {
            const offset = (i - 1) * 12;
            const fruitX = Math.max(16, Math.min(pw - 16, px + offset + (Math.random() - 0.5) * 4));
            const groundY = getGroundY(fruitX, 'rainforest', pw, ph);
            const waterlineY = Math.round(ph * 0.818);
            const inRiverMouth = Math.abs(fruitX - Math.round(pw * 0.495)) < Math.max(16, Math.round(pw * 0.040));
            const targetY = inRiverMouth ? (waterlineY + 4 + (i % 2) * 3) : (groundY - 4);
            const startY = Math.max(18, Math.min(targetY, py + (Math.random() - 0.5) * 8));
            const alreadyLanded = startY >= targetY - 2;
            stimuli.push({
                type: 'tropical_fruit',
                kind: kinds[(basePick + i) % kinds.length],
                x: fruitX,
                y: alreadyLanded ? targetY : startY,
                baseY: targetY,
                vy: alreadyLanded ? 0 : (0.55 + Math.random() * 0.15),
                landed: alreadyLanded,
                onWater: inRiverMouth,
                phase: Math.random() * Math.PI * 2,
                life: 480,
                claimedBy: null,
                beingEaten: false
            });
        }
    } else if (interactionProfile === 'cloudberry') {
        // Spawn 2 freshly caught glistening Arctic Char / Salmon fish that leap out of the river or splash onto snow ledges and flop energetically!
        const waterlineY = Math.round(ph * 0.822);
        const fromRiver = py >= Math.round(ph * 0.74);
        if (fromRiver) {
            pushGpuWaterRipple(px / Math.max(1, pw), waterlineY / Math.max(1, ph), 0.90);
        }
        for (let i = 0; i < 2; i++) {
            const spread = (i === 0 ? -1 : 1) * (9 + Math.random() * 5);
            const bx = Math.max(18, Math.min(pw - 18, px + spread));
            const landY = getArcticLandingY(bx, fromRiver ? 0 : py, pw, ph);
            stimuli.push({
                type: 'cloudberry',
                x: fromRiver ? Math.max(18, Math.min(pw - 18, px + (i === 0 ? -3 : 3))) : bx,
                targetX: bx,
                y: fromRiver ? (waterlineY + 3) : Math.min(py, landY - 10),
                targetY: landY - 2,
                vx: fromRiver ? ((i === 0 ? -0.42 : 0.42) + (Math.random() - 0.5) * 0.14) : ((i === 0 ? -0.22 : 0.22)),
                vy: fromRiver ? (-2.35 - i * 0.28) : (-0.75 - i * 0.2),
                landed: false,
                fromRiver,
                splashX: px,
                splashY: waterlineY + 1,
                splashLife: fromRiver ? 22 : 12,
                dir: i === 0 ? -1 : 1,
                species: i % 2, // 0: silver Arctic salmon, 1: coral-bellied Arctic char
                phase: i * 2.4 + Math.random() * 1.4,
                life: 440,
                claimedBy: null
            });
        }
    }
}

canvas.addEventListener('pointerdown', handleCanvasPress);
canvas.addEventListener('mousedown', handleCanvasPress);

document.addEventListener('pointerdown', (e) => {
    if (e.target === document.body || e.target === document.documentElement) {
        handleCanvasPress(e);
    }
});

// ============================================================================
// BÖLÜM SONU: SAHNEYE TIKLAYARAK YEM VE UYARAN BIRAKMA
// ============================================================================

// ============================================================================
// BÖLÜM BAŞI: YEM VE UYARANLARIN ANİMASYONU, ÇİZİMİ VE ÖMRÜ
// Bu fonksiyon her sahne karesinde çağrılır; süresi biten uyaranları da temizler.
// ============================================================================

export function drawHabitatStimuli() {
    for (let i = stimuli.length - 1; i >= 0; i--) {
        const s = stimuli[i];
        s.life -= frameScale;

        if (s.type === 'tropical_fruit') {
            s.phase += (s.beingEaten ? 0.16 : 0.08) * frameScale;
            const groundY = getGroundY(s.x, 'rainforest', pw, ph);
            const waterlineY = Math.round(ph * 0.818);
            const targetY = s.baseY !== undefined ? s.baseY : (groundY - 4);

            // Crisp, natural gravity fall from canopy down to mossy riverbank or river surface!
            if (!s.landed) {
                s.vy = Math.min(2.15, (s.vy || 0.65) + 0.095 * frameScale);
                s.y += s.vy * frameScale;
                s.x += Math.sin(s.phase * 0.9) * 0.06 * frameScale;
                if (s.y >= targetY) {
                    s.y = targetY;
                    s.vy = 0;
                    s.landed = true;
                }
            }

            const fx = Math.round(s.x);
            const bobY = (s.landed && s.onWater) ? Math.round(Math.sin(s.phase * 0.8) * 0.9) : 0;
            const fy = Math.round(s.y) + bobY;

            // Grounded leaf bed shadow OR shimmering water ripple ring when resting on river!
            if (s.landed) {
                if (s.onWater) {
                    const ripR = 5 + Math.round((s.phase * 1.4) % 5);
                    pRect(fx - ripR, fy + 3, ripR * 2 + 1, 1, 'rgba(186, 238, 250, 0.34)');
                } else {
                    pRect(fx - 6, groundY - 1, 13, 2, 'rgba(3, 12, 10, 0.44)');
                    pRect(fx - 5, groundY - 2, 11, 2, '#143836');
                    pRect(fx - 4, groundY - 3, 9, 1, '#30784a');
                }
            } else {
                // Tiny falling green twig leaf tumbling beside the dropping fruit
                pRect(fx + Math.round(Math.cos(s.phase * 1.6) * 5), fy - 5, 2, 1, '#52a152');
            }

            // Delicate aroma sparkles when freshly dropped or being eaten by a bird
            if (s.beingEaten || !s.landed) {
                const sparkX = fx + Math.round(Math.cos(s.phase * 1.5) * 6);
                const sparkY = fy - 2 + Math.round(Math.sin(s.phase * 1.5) * 4);
                pRect(sparkX, sparkY, 1, 1, 'rgba(254, 240, 138, 0.78)');
            }

            if (s.kind === 'mango' || (!s.kind && i % 4 === 0)) {
                // Rounded Sunburst Tropical Mango (organic tapered silhouette — ZERO boxy block!)
                pRect(fx - 2, fy - 2, 5, 1, '#ef4444');
                pRect(fx - 3, fy - 1, 7, 3, '#ea580c');
                pRect(fx - 2, fy + 2, 6, 2, '#f59e0b');
                pRect(fx, fy + 3, 3, 1, '#facc15');
                pRect(fx - 2, fy - 1, 2, 1, '#fef9c3');
                pRect(fx, fy - 4, 1, 2, '#451a03');
                pRect(fx + 1, fy - 4, 3, 1, '#1f5944');
                pRect(fx + 2, fy - 5, 2, 1, '#87cf62');
            } else if (s.kind === 'dragonfruit' || s.kind === 'guava') {
                // Organic Oval Halved Dragonfruit (chamfered rounded pink rind, snow flesh & seeds!)
                pRect(fx - 2, fy - 3, 5, 1, '#ec4899');
                pRect(fx - 4, fy - 2, 9, 4, '#be185d');
                pRect(fx - 3, fy + 2, 7, 1, '#9d174d');
                pRect(fx - 5, fy - 1, 1, 2, '#52a152');
                pRect(fx + 5, fy - 1, 1, 2, '#52a152');
                pRect(fx - 3, fy - 1, 7, 3, '#f8fafc');
                pRect(fx - 2, fy - 2, 5, 1, '#fdf2f8');
                pRect(fx - 2, fy, 1, 1, '#0f172a');
                pRect(fx, fy - 1, 1, 1, '#0f172a');
                pRect(fx + 2, fy, 1, 1, '#0f172a');
                pRect(fx - 1, fy + 1, 1, 1, '#0f172a');
            } else if (s.kind === 'papaya') {
                // Organic Tapered Halved Papaya (rounded pear-oval silhouette, coral flesh & dark seed core!)
                pRect(fx - 2, fy - 3, 5, 1, '#65a30d');
                pRect(fx - 4, fy - 2, 9, 4, '#3f6212');
                pRect(fx - 3, fy + 2, 7, 1, '#365314');
                pRect(fx - 3, fy - 1, 7, 3, '#f97316');
                pRect(fx - 2, fy - 2, 5, 1, '#fb923c');
                pRect(fx - 1, fy, 3, 2, '#1c1917');
                pRect(fx, fy, 1, 1, '#78716c');
            } else {
                // Crescent-Curved Ripe Golden Jungle Banana Cluster (unmistakable arching crescent — ZERO blocky square!)
                pRect(fx - 3, fy - 4, 2, 2, '#3f6212'); // green crown stem
                pRect(fx - 4, fy - 2, 3, 2, '#ca8a04');
                pRect(fx - 3, fy, 4, 2, '#eab308');
                pRect(fx - 1, fy + 1, 5, 2, '#facc15');
                pRect(fx + 2, fy, 3, 2, '#eab308');
                pRect(fx - 1, fy, 4, 1, '#fef9c3'); // curved sunlit highlight
                pRect(fx + 4, fy - 1, 1, 1, '#451a03'); // curved dark banana tip
                // Second tucked companion banana behind
                pRect(fx - 2, fy - 3, 3, 1, '#eab308');
                pRect(fx, fy - 2, 3, 1, '#facc15');
                pRect(fx + 3, fy - 2, 1, 1, '#451a03');
            }

        } else if (s.type === 'cloudberry') {
            // Twin freshly caught flopping Arctic Salmon / Arctic Char fish!
            if (!s.landed) {
                s.vy = Math.min(2.4, s.vy + 0.125 * frameScale);
                s.x = Math.max(14, Math.min(pw - 14, s.x + (s.vx || 0) * frameScale));
                s.y += s.vy * frameScale;
                if (s.vy > 0 && s.y >= s.targetY) {
                    s.y = s.targetY;
                    s.landed = true;
                    s.splashLife = 16;
                    s.splashX = s.x;
                    s.splashY = s.targetY;
                }
            }
            if (s.splashLife > 0) s.splashLife -= frameScale;
            s.phase += 0.24 * frameScale;

            // Lively periodic flopping bursts on the snow (rest -> arch -> spring flop -> tail slap!)
            const burst = Math.sin(s.phase * 0.28);
            const flopping = s.landed && burst > -0.18;
            const wiggle = flopping ? Math.sin(s.phase * 2.1) : Math.sin(s.phase * 0.6) * 0.25;
            const hopY = flopping ? Math.max(0, Math.round(Math.abs(Math.sin(s.phase * 1.05)) * 3.6)) : 0;
            const d = s.dir || 1;
            const bx = Math.round(s.x);
            const by = Math.round(s.y) - hopY;

            // Sparkling splash rings & water droplets when leaping out of river or hitting snow!
            if (s.splashLife > 0) {
                const sp = 1 - s.splashLife / 22;
                const spAlpha = Math.max(0.1, (1 - sp) * 0.78).toFixed(2);
                const sx = Math.round(s.splashX || bx);
                const sy = Math.round(s.splashY || by);
                const rad = Math.round(2 + sp * 11);
                pRect(sx - rad, sy, 2, 1, `rgba(224, 242, 254, ${spAlpha})`);
                pRect(sx + rad - 1, sy, 2, 1, `rgba(224, 242, 254, ${spAlpha})`);
                pRect(sx - Math.round(rad * 0.5), sy - Math.round(Math.sin(sp * Math.PI) * 6), 1, 1, `rgba(255, 255, 255, ${spAlpha})`);
                pRect(sx + Math.round(rad * 0.4), sy - Math.round(Math.sin(sp * Math.PI) * 8), 1, 1, `rgba(186, 230, 253, ${spAlpha})`);
            }

            // Soft snow contact shadow underneath the flopping fish
            if (s.landed) {
                pRect(bx - 6, Math.round(s.y) + 1, 13, 2, 'rgba(15, 28, 52, 0.30)');
            }

            // Crisp hand-crafted pixel Arctic Salmon / Char (13x5px with animated curving spine & slapping forked tail!)
            const backCol = s.species === 1 ? '#0f766e' : '#0369a1';
            const midCol = s.species === 1 ? '#7dd3fc' : '#bae6fd';
            const hiCol = '#f8fafc';
            const bellyCol = s.species === 1 ? '#fb7185' : '#fdba74';
            const finCol = s.species === 1 ? '#f43f5e' : '#38bdf8';

            const arch = flopping ? Math.round(wiggle * 1.35) : 0;
            const tailKick = Math.round(wiggle * 2.1);

            // Forked flapping tail fin
            const tailX = bx - d * 5;
            pRect(tailX - d * 2, by - 2 + tailKick, 2, 2, backCol);
            pRect(tailX - d * 2, by + 1 + tailKick, 2, 2, backCol);
            pRect(tailX - d, by - 1 + Math.round(tailKick * 0.6), 2, 3, midCol);

            // Gleaming curved silvery body segments
            pRect(bx - 3, by - 2 - arch, 7, 1, backCol);
            pRect(bx - 4, by - 1 - arch, 9, 2, midCol);
            pRect(bx - 2, by - 1 - arch, 5, 1, hiCol); // bright metallic scale glint!
            pRect(bx - 3, by + 1 - Math.round(arch * 0.5), 7, 1, bellyCol);

            // Dorsal & pectoral fins
            pRect(bx - d, by - 3 - arch, 3, 1, finCol);
            pRect(bx + d, by + 1 - Math.round(arch * 0.5), 2, 1, finCol);

            // Sculpted fish head, gill curve & bright eye
            const headX = bx + d * 4;
            pRect(headX, by - 1 - Math.round(arch * 0.5), 2, 2, midCol);
            pRect(headX + d, by - Math.round(arch * 0.5), 1, 1, backCol);
            pRect(headX - d, by - 1 - Math.round(arch * 0.5), 1, 2, backCol); // gill line
            pRect(headX, by - 1 - Math.round(arch * 0.5), 1, 1, '#090d16'); // crisp dark eye

            // Tiny sparkling water droplets flicked off during lively snow flops!
            if (flopping && hopY >= 2) {
                pRect(tailX - d * 3, by - 3, 1, 1, 'rgba(224, 242, 254, 0.90)');
                pRect(bx + d * 2, by - 4, 1, 1, 'rgba(255, 255, 255, 0.85)');
            }

        } else if (s.type === 'honey_nectar') {
            const groundY = getGroundY(s.x, 'meadow', pw, ph);
            const bloomH = s.bloomH || 10;

            if (s.landed === false) {
                // Falling golden nectar seed lands all the way onto the soil before sprouting!
                s.vy = Math.min(2.1, (s.vy || 0.55) + 0.08 * frameScale);
                s.baseY += s.vy * frameScale;
                if (s.baseY >= groundY) {
                    s.baseY = groundY;
                    s.landed = true;
                    s.grow = 0.15;
                }
                s.y = s.baseY;
                const dx = Math.round(s.x);
                const dy = Math.round(s.y);
                pRect(dx, dy - 3, 1, 2, 'rgba(232, 186, 86, 0.55)');
                pRect(dx - 1, dy - 1, 3, 2, '#c99234');
                pRect(dx, dy - 1, 1, 1, '#f0dca0');
            } else {
                s.grow = Math.min(1, (s.grow ?? 1) + 0.06 * frameScale);
                s.phase += 0.09 * frameScale;
                const curH = Math.max(3, Math.round(bloomH * s.grow));
                const sway = Math.sin(s.phase * 0.7) * 1.1;
                const cupX = Math.round(s.x + sway);
                const cupY = groundY - curH;
                s.y = cupY;

                // Rooted soil shadow & basal leaves directly on groundY
                pRect(s.x - 2, groundY, 5, 2, 'rgba(6, 10, 8, 0.40)');
                pRect(s.x - 2, groundY - 1, 5, 2, '#243820');
                pRect(s.x - 3, groundY - 2, 2, 1, '#466033');
                pRect(s.x + 2, groundY - 2, 2, 1, '#466033');

                for (let sy = 1; sy < curH; sy++) {
                    const prog = sy / curH;
                    const sx = Math.round(s.x + sway * Math.pow(prog, 1.2));
                    const py = groundY - sy;
                    pRect(sx, py, 1, 1, '#39522c');
                    if (sy === Math.floor(curH * 0.5)) {
                        pRect(sx + (s.variant === 1 ? -2 : 1), py, 2, 1, '#587340');
                    }
                }

                // Richer artisan Meadow wildflower bloom (Buttercup / Scarlet Poppy / Honey Clover)
                const petalDeep = s.variant === 1 ? '#8f2424' : (s.variant === 2 ? '#8f5282' : '#9c6b14');
                const petalMid = s.variant === 1 ? '#d9483b' : (s.variant === 2 ? '#cf82bd' : '#ebb838');
                const petalHi = s.variant === 1 ? '#fca5a5' : (s.variant === 2 ? '#f5d0fe' : '#fef08a');
                // Sculpted 5-pixel organic bloom crown + calyx
                pRect(cupX - 1, cupY + 1, 3, 1, '#2f4a24');
                pRect(cupX - 3, cupY - 1, 7, 2, petalDeep);
                pRect(cupX - 2, cupY - 2, 5, 3, petalMid);
                pRect(cupX - 3, cupY - 1, 2, 1, petalHi);
                pRect(cupX + 2, cupY - 1, 2, 1, petalHi);
                pRect(cupX - 1, cupY - 3, 3, 1, petalHi);
                pRect(cupX, cupY - 1, 1, 1, s.variant === 1 ? '#1e1b18' : '#ffffff');
                // Companion bud peeking beside main stem
                pRect(cupX + (s.variant === 1 ? -3 : 3), cupY + 2, 2, 2, petalMid);
                pRect(cupX + (s.variant === 1 ? -3 : 3), cupY + 2, 1, 1, petalHi);

                // Warm shimmering golden nectar pollen motes rising softly
                for (let m = 0; m < 2; m++) {
                    const a = s.phase * 0.85 + m * Math.PI;
                    const mx = cupX + Math.round(Math.cos(a) * 4.0);
                    const my = cupY - 4 - Math.round((0.5 + 0.5 * Math.sin(a)) * 3.5);
                    pRect(mx, my, 1, 1, 'rgba(254, 240, 138, 0.80)');
                }
            }

        } else if (s.type === 'floating_blossom') {
            s.phase += 0.075 * frameScale;
            const groundY = getGroundY(s.x, 'botanical', pw, ph);

            if (!s.landed && !s.beingSipped) {
                s.x += (s.vx + Math.sin(s.phase * 0.85) * 0.14) * frameScale;
                s.x = Math.max(12, Math.min(pw - 12, s.x));
                s.y += (Math.max(0.08, s.vy) + Math.cos(s.phase * 0.65) * 0.025) * frameScale;
                if (s.y >= groundY - 3) {
                    s.y = groundY - 3;
                    s.landed = true;
                }
            } else if (s.landed) {
                s.y = groundY - 3;
            } else if (s.beingSipped) {
                // Gently bob in place while butterfly hovers and drinks its nectar!
                s.y += Math.sin(s.phase * 1.4) * 0.05 * frameScale;
            }

            const bx = Math.round(s.x);
            const by = Math.round(s.y);
            const hi = s.hi || '#fff5f7';
            const main = s.color || '#f7b2c7';
            const shade = s.petalShade || '#c95d7e';
            const core = s.core || '#fde047';

            if (s.landed) {
                // Grounded freshly fallen flower nestled on tiny emerald leaves (zero boxy halo!)
                pRect(bx - 4, groundY, 9, 2, 'rgba(4, 8, 14, 0.36)');
                pRect(bx - 4, by + 2, 9, 1, '#23422f');
                pRect(bx - 5, by + 1, 3, 1, '#35613e');
                pRect(bx + 3, by + 1, 3, 1, '#52854d');
            } else {
                // Delicate fluttering calyx leaf beneath drifting blossom
                const leafWag = Math.sin(s.phase) > 0 ? 1 : 0;
                pRect(bx - 3, by + 2 + leafWag, 2, 1, '#52854d');
                pRect(bx + 2, by + 2 - leafWag, 2, 1, '#35613e');
            }

            // Sculpted layered 5-petal artisan pixel blossom (Sakura / Wisteria / English Tea Rose!)
            // Top petal
            pRect(bx - 1, by - 4, 3, 2, main);
            pRect(bx - 1, by - 4, 2, 1, hi);
            // Upper-left & upper-right sweeping petals
            pRect(bx - 4, by - 2, 3, 2, main);
            pRect(bx - 4, by - 2, 2, 1, hi);
            pRect(bx + 2, by - 2, 3, 2, main);
            pRect(bx + 2, by - 2, 2, 1, hi);
            // Lower-left & lower-right shaded cup petals
            pRect(bx - 3, by + 1, 3, 2, shade);
            pRect(bx - 2, by + 1, 2, 1, main);
            pRect(bx + 1, by + 1, 3, 2, shade);
            pRect(bx + 1, by + 1, 2, 1, main);
            // Inner petal throat & glowing golden pollen stamen
            pRect(bx - 1, by - 2, 3, 3, shade);
            pRect(bx - 1, by - 1, 3, 2, main);
            pRect(bx, by - 1, 1, 1, core);
            pRect(bx - 1, by - 1, 1, 1, '#ffffff');
            // Orbiting micro-petal / nectar sparkle (replaces flat yellow square box!)
            const spA = s.phase * 1.4;
            pRect(Math.round(bx + Math.cos(spA) * 5.2), Math.round(by + Math.sin(spA) * 4.2), 1, 1, hi);
            pRect(Math.round(bx - Math.cos(spA * 0.8) * 4.5), Math.round(by - 3 - Math.sin(spA * 0.8) * 2.2), 1, 1, 'rgba(254, 240, 138, 0.85)');

        } else if (s.type === 'bloodworm') {
            const floorY = getBettaSubstrateY(s.x, pw, ph);
            if (s.bubbleLife > 0) {
                s.bubbleLife -= frameScale;
                const bp = 1 - s.bubbleLife / 24;
                pRect(Math.round(s.x + Math.sin(bp * 8) * 2), Math.round(s.y - 4 - bp * 12), 1, 1, `rgba(224, 248, 255, ${(1 - bp).toFixed(2)})`);
            }

            if (!s.landed) {
                s.phase += 0.22 * frameScale;
                s.y += s.vy * 0.45 * frameScale;
                s.x = Math.max(12, Math.min(pw - 12, s.x + (0.04 + Math.sin(s.phase * 0.72) * 0.11) * frameScale));
                if (s.y >= floorY - 3) {
                    s.y = floorY - 2;
                    s.landed = true;
                }
                // Lively wriggling S-curved live ruby bloodworm (Chironomus larva) with crisp highlights!
                for (let seg = 0; seg < 8; seg++) {
                    const wave = Math.sin(s.phase + seg * 0.78) * 2.1;
                    const wx = Math.round(s.x + wave);
                    const wy = Math.round(s.y + seg * 0.82 - 3);
                    const col = seg === 0 ? '#3b0714' : (seg % 2 === 0 ? '#e11d48' : '#9f1239');
                    pRect(wx, wy, 2, 1, col);
                    if (seg === 2 || seg === 5) pRect(wx, wy, 1, 1, '#fda4af');
                }
            } else {
                s.phase += 0.12 * frameScale;
                s.y = floorY - 2;
                const dir = s.dir || 1;
                pRect(s.x - 4, floorY, 9, 1, 'rgba(2, 10, 18, 0.44)');
                for (let seg = 0; seg < 8; seg++) {
                    const sx = Math.round(s.x + (seg - 3.5) * dir);
                    const arch = Math.round(Math.sin(s.phase + seg * 0.82) * 0.9);
                    const sy = Math.round(floorY - 2 + arch);
                    const col = seg === 0 ? '#3b0714' : (seg % 2 === 0 ? '#e11d48' : '#9f1239');
                    pRect(sx, sy, 1, 2, col);
                    if (seg === 3 || seg === 5) pRect(sx, sy, 1, 1, '#fda4af');
                }
            }

        } else if (s.type === 'midge') {
            // Delicate Emerging Marsh Mayfly / Golden Water Midge (gossamer wings, slender curved abdomen & twin tail cerci!)
            s.phase += 0.22 * frameScale;
            const desiredY = s.baseY + Math.sin(s.phase * 1.6) * 2.2;
            s.y += (desiredY - s.y) * Math.min(1, 0.08 * frameScale);
            s.x = s.baseX + Math.sin(s.phase * 0.9) * 4.4;
            const mx = Math.round(s.x);
            const my = Math.round(s.y);
            const wingUp = Math.sin(s.phase * 3.8) > 0;

            // Crisp concentric emergence ripple strictly on the lagoon water surface!
            if (s.ripple > 0 && s.ripple < 14 && s.emergeY !== null) {
                s.ripple += 0.16 * frameScale;
                const r = Math.round(s.ripple);
                const rAlpha = ((1 - s.ripple / 14) * 0.44).toFixed(2);
                const ry = Math.round(s.emergeY);
                pRect(Math.round(s.baseX) - r, ry, 2, 1, `rgba(216, 244, 250, ${rAlpha})`);
                pRect(Math.round(s.baseX) + r - 1, ry, 2, 1, `rgba(216, 244, 250, ${rAlpha})`);
                pRect(Math.round(s.baseX) - Math.round(r * 0.55), ry - 1, Math.round(r * 1.1), 1, `rgba(186, 238, 248, ${(Number(rAlpha) * 0.52).toFixed(2)})`);
            }

            // Soft golden twilight aura so the delicate aquatic insect reads vividly against both sky & dark marsh
            const glowPulse = (0.14 + 0.10 * Math.sin(s.phase * 1.4)).toFixed(2);
            pRect(mx - 3, my - 3, 7, 6, `rgba(253, 224, 71, ${glowPulse})`);

            // Delicate fluttering gossamer twin mayfly wings
            if (wingUp) {
                pRect(mx - 3, my - 3, 3, 2, 'rgba(224, 246, 255, 0.80)');
                pRect(mx + 1, my - 3, 3, 2, 'rgba(224, 246, 255, 0.80)');
                pRect(mx - 2, my - 3, 2, 1, '#ffffff');
                pRect(mx + 1, my - 3, 2, 1, '#ffffff');
            } else {
                pRect(mx - 4, my - 1, 3, 2, 'rgba(204, 238, 252, 0.72)');
                pRect(mx + 2, my - 1, 3, 2, 'rgba(204, 238, 252, 0.72)');
            }
            // Slender olive-amber thorax, arched abdomen & twin delicate tail cerci filaments
            pRect(mx - 1, my - 1, 3, 2, '#5c6b22');
            pRect(mx, my - 1, 2, 1, '#fde047');
            pRect(mx - 2, my + 1, 2, 1, '#849630');
            pRect(mx - 3, my + 2, 1, 1, 'rgba(254, 240, 138, 0.75)');
            pRect(mx - 1, my + 2, 1, 1, 'rgba(254, 240, 138, 0.65)');

        } else if (s.type === 'plankton_swarm') {
            s.phase += 0.08 * frameScale;
            s.y = Math.max(14, s.y - 0.016 * frameScale);
            const cx = Math.round(s.x + Math.sin(s.phase * 0.65) * 1.4);
            const cy = Math.round(s.y);

            // Soft ethereal circular bioluminescent dinoflagellate cloud aura (100% smooth radial gradient — ZERO rectangular box!)
            if (ctx && typeof ctx.createRadialGradient === 'function' && typeof ctx.arc === 'function') {
                ctx.save();
                const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, 11);
                g.addColorStop(0, 'rgba(240, 171, 252, 0.24)');
                g.addColorStop(0.45, 'rgba(103, 232, 249, 0.14)');
                g.addColorStop(1, 'rgba(103, 232, 249, 0)');
                ctx.fillStyle = g;
                ctx.beginPath();
                ctx.arc(cx, cy, 11, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }

            // 8 swirling luminous plankton organisms with sparkling tails!
            for (let k = 0; k < 8; k++) {
                const r = 1.8 + (k % 4) * 1.65;
                const ang = s.phase * (k % 2 === 0 ? 1.05 : -0.85) + k * 0.82;
                const px = Math.round(cx + Math.cos(ang) * r);
                const py = Math.round(cy + Math.sin(ang * 1.08) * (r * 0.82));
                const tailX = Math.round(cx + Math.cos(ang - 0.35) * r);
                const tailY = Math.round(cy + Math.sin((ang - 0.35) * 1.08) * (r * 0.82));
                const isPink = k % 3 === 0;
                const isGold = k % 3 === 1;
                pRect(tailX, tailY, 1, 1, isPink ? 'rgba(232, 121, 249, 0.55)' : (isGold ? 'rgba(253, 224, 71, 0.52)' : 'rgba(56, 189, 248, 0.55)'));
                pRect(px, py, 2, 1, isPink ? '#f0abfc' : (isGold ? '#fde68a' : '#67e8f9'));
                pRect(px, py, 1, 1, '#ffffff');
            }
            pRect(cx, cy, 2, 2, '#fef08a');
            pRect(cx, cy, 1, 1, '#ffffff');

        } else if (s.type === 'koi_pellet') {
            s.phase = (s.phase || 0) + 0.09 * frameScale;
            s.ripple += 0.16 * frameScale;
            const bobY = (s.baseY !== undefined ? s.baseY : s.y) + Math.sin(s.phase) * 0.6;
            s.y = bobY;
            const px = Math.round(s.x);
            const py = Math.round(bobY);

            if (s.ripple < 15) {
                const alpha = ((1 - s.ripple / 15) * 0.35).toFixed(2);
                for (let a = 0; a < Math.PI * 2; a += 0.55) {
                    pRect(px + Math.cos(a) * s.ripple, py + Math.sin(a) * (s.ripple * 0.65), 1, 1, `rgba(224, 242, 254, ${alpha})`);
                }
            }

            pRect(px - 2, py + 2, 5, 1, 'rgba(2, 10, 18, 0.42)');
            pRect(px - 2, py, 4, 2, '#92400e');
            pRect(px - 1, py - 1, 3, 2, '#d97706');
            pRect(px, py - 1, 2, 1, '#fbbf24');
            pRect(px, py - 1, 1, 1, '#fef08a');
        }

        if (s.life <= 0) stimuli.splice(i, 1);
    }
}

// ============================================================================
// BÖLÜM SONU: YEM VE UYARANLARIN ANİMASYONU, ÇİZİMİ VE ÖMRÜ
// ============================================================================
