import { recordRenderFrame } from './performance-monitor.js';
import { cachedGlassCards, popovers, setPopoverOpen, shortcutModal, closeShortcutModal, toggleZenMode, refreshGlassCardCache, isLightMode } from './01-core-ui.js';
import { pw, ph, canvas, HABITATS, currentHabitatIdx, creatures, pinnedHabitatId, prefersReducedMotion, BASE_FRAME_MS, MAX_FRAME_DELTA_MS, REDUCED_MOTION_QUERY, setPinnedHabitatId, setFrameScale, setPrefersReducedMotion } from './07-habitat-state.js';
import { initHabitat } from './habitat-initializer.js';
import { drawHabitatEnvironment } from './09-scenery.js';
import { drawMeadowWaterReflectionPass, getMeadowWaterlineY, getMeadowWeatherMode } from './meadow-diorama.js';
<<<<<<< HEAD
import { getKoiWeatherMode } from './koi-diorama.js';
import { drawBotanicalWaterReflectionPass, getBotanicalWaterlineY, getBotanicalWeatherMode } from './botanical-diorama.js';
import { drawRainforestWaterReflectionPass, getRainforestWaterlineY, getRainforestWeatherMode } from './rainforest-diorama.js';
import { drawArcticWaterReflectionPass, getArcticWaterlineY, getArcticWeatherMode } from './arctic-diorama.js';
import { initGpuCompositor, presentGpuFrame, setGpuGlassRects, isGpuCompositorActive, MAX_GLASS_RECTS } from './pixel-gpu-engine.js';
=======
import { getKoiWeatherMode, getKoiWaterlineY, drawKoiForegroundMaplePass } from './koi-diorama.js';
import { drawBotanicalWaterReflectionPass, getBotanicalWaterlineY, getBotanicalWeatherMode } from './botanical-diorama.js';
import { drawRainforestWaterReflectionPass, getRainforestWaterlineY, getRainforestWeatherMode } from './rainforest-diorama.js';
import { drawArcticWaterReflectionPass, getArcticWaterlineY, getArcticWeatherMode } from './arctic-diorama.js';
import { getWetlandWaterlineY, getWetlandWeatherMode } from './wetland-diorama.js';
import { initGpuCompositor, presentGpuFrame, setGpuGlassRects, isGpuCompositorActive, getGpuEngineInfo, MAX_GLASS_RECTS } from './pixel-gpu-engine.js';
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
import { drawWxFront } from './03-weather.js';
import { lsPut, esc } from './storage.js';

/* GLASS-RENDERER — Living Pixel Diorama
   Native ES module. Cross-file dependencies are declared with imports and exports. */
/* ============================================================================
           9. TRUE 1:1 ZERO-LAG OPTICAL LIQUID GLASS REFRACTION PASS
              - Runs at a controlled 30fps cadence after creatures draw
              - Uses exact 1:1 spatial alignment (sx, sy, sw, sh) so creatures inside
                the glass match their outside body position with zero offset!
              - MULTI-CREATURE GLOW FIX: Renders an individual radial bioluminescent
                bloom directly onto the lens canvas for EVERY creature simultaneously
                passing underneath or near the glass card (not just the single closest!).
           ============================================================================ */
        // ============================================================================
        // BÖLÜM BAŞI: CAM YÜZEYİ KIRILMA VE IŞIK EFEKTİ
// Sahne canvas'ından cam kartlarına örnek alır; maliyetli işlem ayrı aralıkla çalışır.
// ============================================================================

        const bloomSpriteCache = new Map();
        const gpuGlassPool = Array.from({ length: MAX_GLASS_RECTS }, () => ({
<<<<<<< HEAD
            cx: 0, cy: 0, hw: 0, hh: 0, radius: 18, bezelW: 12, hover: 0, kind: 0,
        }));
        const gpuVisitedNodes = new Set();
        let gpuRectCount = 0;
        let gpuLastMeasureAt = 0;
        let livePointerX = -1000;
        let livePointerY = -1000;

        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
            document.addEventListener('pointermove', (e) => {
                livePointerX = e.clientX;
                livePointerY = e.clientY;
            }, { passive: true });
            document.addEventListener('pointerleave', () => {
                livePointerX = -1000;
                livePointerY = -1000;
=======
            el: null,
            cx: 0, cy: 0, hw: 0, hh: 0,
            radius: 18, bezelW: 12,
            hover: 0, kind: 0,
            press: 0, rippleAge: -1, rippleLocalX: 0, rippleLocalY: 0,
        }));
        const gpuVisitedNodes = new Set();
        const glassSpringMap = new WeakMap();
        let gpuRectCount = 0;
        let gpuLastMeasureAt = 0;
        let gpuLastPhysicsTs = 0;
        let gpuAnySpringActive = false;
        let rawPointerX = -1000;
        let rawPointerY = -1000;
        let smoothPointerX = -1000;
        let smoothPointerY = -1000;
        let pointerVelX = 0;
        let pointerVelY = 0;
        let pointerActive = false;
        let pressedGlassEl = null;

        const GLASS_WIDGET_SELECTOR = '.optical-pill, .optical-glass, .focus-stage-shell, .popover-panel.open, #desktopLauncherDrawer, #shortcutModal:not(.hidden) .editorial-modal';

        function getGlassSpringState(el) {
            let st = glassSpringMap.get(el);
            if (!st) {
                st = { hover: 0, press: 0, rippleStartMs: -1, rippleLocalX: 0, rippleLocalY: 0 };
                glassSpringMap.set(el, st);
            }
            return st;
        }

        function triggerGlassTapRipple(targetEl, clientX, clientY) {
            if (!targetEl || typeof targetEl.closest !== 'function') return;
            const glassEl = targetEl.closest(GLASS_WIDGET_SELECTOR);
            if (!glassEl || typeof glassEl.getBoundingClientRect !== 'function') return;
            const rect = glassEl.getBoundingClientRect();
            if (!rect || rect.width < 4 || rect.height < 4) return;
            const st = getGlassSpringState(glassEl);
            st.rippleStartMs = performance.now();
            st.rippleLocalX = clientX - (rect.left + rect.width * 0.5);
            st.rippleLocalY = clientY - (rect.top + rect.height * 0.5);
            st.press = 1.0;
            pressedGlassEl = glassEl;
            if (typeof window.__weTrackGlassTransition === 'function') {
                window.__weTrackGlassTransition(320);
            }
        }

        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
            document.addEventListener('pointermove', (e) => {
                rawPointerX = e.clientX;
                rawPointerY = e.clientY;
                pointerActive = true;
            }, { passive: true });
            document.addEventListener('pointerdown', (e) => {
                rawPointerX = e.clientX;
                rawPointerY = e.clientY;
                pointerActive = true;
                triggerGlassTapRipple(e.target instanceof Element ? e.target : null, e.clientX, e.clientY);
            }, { passive: true });
            const releasePointerPress = () => {
                pressedGlassEl = null;
            };
            document.addEventListener('pointerup', releasePointerPress, { passive: true });
            document.addEventListener('pointercancel', releasePointerPress, { passive: true });
            document.addEventListener('pointerleave', () => {
                pointerActive = false;
                pressedGlassEl = null;
                rawPointerX = -1000;
                rawPointerY = -1000;
            }, { passive: true });

            // Dedicated passive mobile touch listeners for instant optical reflection tilt & tap ripples
            document.addEventListener('touchstart', (e) => {
                const touch = e.touches && e.touches[0];
                if (!touch) return;
                rawPointerX = touch.clientX;
                rawPointerY = touch.clientY;
                pointerActive = true;
                triggerGlassTapRipple(e.target instanceof Element ? e.target : null, touch.clientX, touch.clientY);
            }, { passive: true });
            document.addEventListener('touchmove', (e) => {
                const touch = e.touches && e.touches[0];
                if (!touch) return;
                rawPointerX = touch.clientX;
                rawPointerY = touch.clientY;
                pointerActive = true;
            }, { passive: true });
            document.addEventListener('touchend', () => {
                pressedGlassEl = null;
            }, { passive: true });
            document.addEventListener('touchcancel', () => {
                pressedGlassEl = null;
                pointerActive = false;
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
            }, { passive: true });
        }

        function syncGpuGlassGeometry(forceMeasure = false) {
            if (!isGpuCompositorActive()) return;
            const docBody = typeof document !== 'undefined' ? document.body : null;
            if (!docBody || !docBody.classList) {
<<<<<<< HEAD
                setGpuGlassRects(gpuGlassPool, 0, -1000, -1000, 1.3);
=======
                setGpuGlassRects(gpuGlassPool, 0, -1000, -1000, 0.08, 0.85, 0, 0);
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
                return;
            }
            const zenHidden = docBody.classList.contains('zen-active') && !docBody.classList.contains('zen-revealed');
            if (zenHidden) {
<<<<<<< HEAD
                setGpuGlassRects(gpuGlassPool, 0, -1000, -1000, 1.3);
=======
                setGpuGlassRects(gpuGlassPool, 0, -1000, -1000, 0.08, 0.85, 0, 0);
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
                return;
            }

            const nowTs = performance.now();
<<<<<<< HEAD
            const isTracking = forceMeasure || nowTs < glassTrackUntil;
            const needMeasure = isTracking || Boolean(window.__weGlassRectsDirty) || gpuRectCount === 0 || (nowTs - gpuLastMeasureAt > 420);
=======
            const dtSec = gpuLastPhysicsTs > 0 ? Math.min(0.06, Math.max(0.004, (nowTs - gpuLastPhysicsTs) * 0.001)) : (1 / 60);
            gpuLastPhysicsTs = nowTs;

            // Smooth spring-damped pointer & velocity tracking (desktop mouse + mobile touch)
            if (pointerActive && rawPointerX > -200) {
                if (smoothPointerX < -200) {
                    smoothPointerX = rawPointerX;
                    smoothPointerY = rawPointerY;
                    pointerVelX = 0;
                    pointerVelY = 0;
                } else {
                    const ptrAlpha = 1 - Math.exp(-dtSec * 20);
                    const nextX = smoothPointerX + (rawPointerX - smoothPointerX) * ptrAlpha;
                    const nextY = smoothPointerY + (rawPointerY - smoothPointerY) * ptrAlpha;
                    pointerVelX = pointerVelX * 0.72 + ((nextX - smoothPointerX) / dtSec) * 0.025;
                    pointerVelY = pointerVelY * 0.72 + ((nextY - smoothPointerY) / dtSec) * 0.025;
                    smoothPointerX = nextX;
                    smoothPointerY = nextY;
                }
            } else {
                smoothPointerX = -1000;
                smoothPointerY = -1000;
                pointerVelX *= 0.8;
                pointerVelY *= 0.8;
            }

            const isTracking = forceMeasure || nowTs < glassTrackUntil || gpuAnySpringActive;
            const needMeasure = isTracking || Boolean(window.__weGlassRectsDirty) || gpuRectCount === 0 || (nowTs - gpuLastMeasureAt > 360);
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)

            if (needMeasure && typeof document.querySelectorAll === 'function') {
                const winW = window.innerWidth || 1280;
                const winH = window.innerHeight || 720;
                const hasOpenPopover = Boolean(popovers.some((p) => p?.panel?.classList?.contains('open')));
                const topbarHidden = docBody.classList.contains('we-topbar-hidden');
                const topbarAutoIdle = docBody.classList.contains('we-topbar-autohide')
                    && !docBody.classList.contains('we-topbar-hover')
                    && !hasOpenPopover;

                gpuVisitedNodes.clear();
<<<<<<< HEAD
                let count = 0;
                const nodes = document.querySelectorAll('.optical-pill, .optical-glass, .popover-panel.open, #desktopLauncherDrawer');
                for (let i = 0; i < nodes.length && count < MAX_GLASS_RECTS; i++) {
=======
                const openSheets = [];
                const measured = [];
                const nodes = document.querySelectorAll(GLASS_WIDGET_SELECTOR);
                for (let i = 0; i < nodes.length; i++) {
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
                    const el = nodes[i];
                    if (!el || gpuVisitedNodes.has(el)) continue;
                    gpuVisitedNodes.add(el);
                    if (el.id === 'wePopoverGlassPlate' || el.hidden) continue;
                    if (typeof el.closest === 'function') {
<<<<<<< HEAD
                        const hiddenAnc = el.closest('[hidden], .popover-panel:not(.open)');
=======
                        const hiddenAnc = el.closest('[hidden], .popover-panel:not(.open), #shortcutModal.hidden');
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
                        if (hiddenAnc && hiddenAnc !== el) continue;
                    }
                    if (el.classList?.contains('we-liquid-pill') && el.id !== 'weSettingsBtn' && (topbarHidden || topbarAutoIdle)) continue;
                    if (el.classList?.contains('popover-panel') && !el.classList?.contains('open')) continue;
<<<<<<< HEAD
=======
                    if (el.id === 'desktopLauncherDrawer' && !el.classList?.contains('open') && !el.classList?.contains('is-open')) {
                        const stComp = typeof window.getComputedStyle === 'function' ? window.getComputedStyle(el) : null;
                        if (stComp && (stComp.display === 'none' || stComp.visibility === 'hidden' || Number(stComp.opacity) < 0.05)) continue;
                    }
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
                    if (typeof el.getBoundingClientRect !== 'function') continue;

                    const rect = el.getBoundingClientRect();
                    if (!rect || rect.width < 4 || rect.height < 4 || rect.right <= 0 || rect.bottom <= 0 || rect.left >= winW || rect.top >= winH) continue;

<<<<<<< HEAD
                    const slot = gpuGlassPool[count++];
=======
                    const isModalOrPopover = el.classList?.contains('popover-panel')
                        || el.classList?.contains('editorial-modal')
                        || el.id === 'desktopLauncherDrawer';
                    const isFocusHud = el.classList?.contains('focus-stage-shell');
                    const isTopPill = Boolean(el.closest?.('.main-header'));
                    const zLayer = isModalOrPopover ? 3 : (isFocusHud ? 2 : (isTopPill ? 1 : 0));

                    if (isModalOrPopover) {
                        openSheets.push(rect);
                    }
                    measured.push({ el, rect, isModalOrPopover, isFocusHud, zLayer });
                }

                // Overlap-aware occlusion: smoothly hide ONLY background elements covered by an open popover/modal
                const overlapsAnySheet = (r, pad = 2) => {
                    for (let s = 0; s < openSheets.length; s++) {
                        const o = openSheets[s];
                        if (r.right > o.left + pad && r.left < o.right - pad && r.bottom > o.top + pad && r.top < o.bottom - pad) {
                            return true;
                        }
                    }
                    return false;
                };
                const heroElements = [
                    document.getElementById('heroClock')?.parentElement,
                    document.getElementById('greetingLabel')?.parentElement,
                ];
                for (let h = 0; h < heroElements.length; h++) {
                    const heroEl = heroElements[h];
                    if (heroEl && typeof heroEl.getBoundingClientRect === 'function') {
                        const hr = heroEl.getBoundingClientRect();
                        heroEl.classList?.toggle('ag-occluded-by-popover', openSheets.length > 0 && overlapsAnySheet(hr, 4));
                    }
                }

                // Sort strictly by visual z-layer so open popovers/modals ALWAYS composite on top of background glass!
                measured.sort((a, b) => a.zLayer - b.zLayer);

                let count = 0;
                for (let i = 0; i < measured.length && count < MAX_GLASS_RECTS; i++) {
                    const item = measured[i];
                    const { el, rect, isModalOrPopover, isFocusHud, zLayer } = item;
                    const occluded = zLayer === 0 && openSheets.length > 0 && overlapsAnySheet(rect, 2);
                    el.classList?.toggle('ag-occluded-by-popover', occluded);
                    if (occluded) continue;

                    const slot = gpuGlassPool[count++];
                    slot.el = el;
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
                    slot.cx = rect.left + rect.width * 0.5;
                    slot.cy = rect.top + rect.height * 0.5;
                    slot.hw = rect.width * 0.5;
                    slot.hh = rect.height * 0.5;

<<<<<<< HEAD
                    if (el.classList?.contains('popover-panel') || el.id === 'desktopLauncherDrawer') {
                        slot.kind = 2;
                        slot.radius = 28;
                        slot.bezelW = 10.0;
                    } else if (el.id === 'searchForm' || el.id === 'weMusicWidget' || el.id === 'weSystemWidget') {
                        slot.kind = 1;
                        slot.radius = 26;
                        slot.bezelW = 8.5;
                    } else {
                        slot.kind = 0;
                        slot.radius = Math.min(rect.height * 0.5, 40);
                        slot.bezelW = 6.5;
=======
                    const minDim = Math.min(rect.width, rect.height);
                    const isCardWidget = el.id === 'searchForm'
                        || el.id === 'weMusicWidget'
                        || el.id === 'weSystemWidget'
                        || isFocusHud;

                    if (isModalOrPopover) {
                        slot.kind = 2;
                        slot.radius = Math.min(26, minDim * 0.5);
                        slot.bezelW = 11.0;
                    } else if (isCardWidget) {
                        slot.kind = 1;
                        slot.radius = Math.min(isFocusHud ? 22 : 24, minDim * 0.5);
                        slot.bezelW = Math.max(8.0, Math.min(10.5, minDim * 0.16));
                    } else {
                        slot.kind = 0;
                        const isRoundBtn = Math.abs(rect.width - rect.height) < 8;
                        slot.radius = Math.min(minDim * 0.5, 40);
                        slot.bezelW = isRoundBtn
                            ? Math.max(6.5, Math.min(9.0, minDim * 0.24))
                            : Math.max(5.5, Math.min(7.5, minDim * 0.20));
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
                    }
                }
                gpuRectCount = count;
                gpuLastMeasureAt = nowTs;
            }

<<<<<<< HEAD
            for (let i = 0; i < gpuRectCount; i++) {
                const s = gpuGlassPool[i];
                s.hover = (livePointerX >= s.cx - s.hw && livePointerX <= s.cx + s.hw && livePointerY >= s.cy - s.hh && livePointerY <= s.cy + s.hh) ? 1.0 : 0.0;
            }
            const blurSetting = Number.isFinite(Number(window.__weGlassBlurPx)) ? Number(window.__weGlassBlurPx) : 2.2;
            const softnessPx = Math.max(1.2, Math.min(9.5, 2.6 + blurSetting * 1.15));
            setGpuGlassRects(gpuGlassPool, gpuRectCount, livePointerX, livePointerY, softnessPx);
=======
            // Update per-widget spring hover, tactile press & propagating liquid ripple
            const hoverRate = 1 - Math.exp(-dtSec * (prefersReducedMotion ? 24 : 13));
            const pressRate = 1 - Math.exp(-dtSec * (prefersReducedMotion ? 28 : 18));
            let anySpringMoving = false;
            for (let i = 0; i < gpuRectCount; i++) {
                const s = gpuGlassPool[i];
                const st = s.el ? getGlassSpringState(s.el) : null;
                const isHoverHit = pointerActive && smoothPointerX >= s.cx - s.hw && smoothPointerX <= s.cx + s.hw
                    && smoothPointerY >= s.cy - s.hh && smoothPointerY <= s.cy + s.hh;
                const isExpanded = Boolean(s.el?.classList?.contains('is-popover-open'));
                const targetHover = (isHoverHit || isExpanded) ? 1.0 : 0.0;
                const targetPress = (pressedGlassEl && pressedGlassEl === s.el) ? 1.0 : 0.0;

                if (st) {
                    const prevH = st.hover;
                    const prevP = st.press;
                    st.hover += (targetHover - st.hover) * hoverRate;
                    st.press += (targetPress - st.press) * pressRate;
                    if (st.hover < 0.004) st.hover = 0;
                    if (st.press < 0.004) st.press = 0;
                    if (Math.abs(st.hover - prevH) > 0.002 || Math.abs(st.press - prevP) > 0.002) {
                        anySpringMoving = true;
                    }

                    s.hover = st.hover;
                    s.press = st.press;
                    if (st.rippleStartMs > 0 && !prefersReducedMotion) {
                        const ageSec = (nowTs - st.rippleStartMs) * 0.001;
                        if (ageSec >= 0 && ageSec < 1.35) {
                            s.rippleAge = ageSec;
                            s.rippleLocalX = st.rippleLocalX;
                            s.rippleLocalY = st.rippleLocalY;
                        } else {
                            st.rippleStartMs = -1;
                            s.rippleAge = -1;
                        }
                    } else {
                        s.rippleAge = -1;
                    }
                } else {
                    s.hover = targetHover;
                    s.press = 0;
                    s.rippleAge = -1;
                }
            }
            gpuAnySpringActive = anySpringMoving;

            // Map user glassBlur (0..8, default 2.2) to pixel-faithful optical roughness:
            // Default ~0.03 keeps pixel-art razor-crisp through floating glass; higher blur adds airy frost
            const blurSetting = Number.isFinite(Number(window.__weGlassBlurPx)) ? Number(window.__weGlassBlurPx) : 2.2;
            const opticalRoughness = Math.max(0.0, Math.min(1.0, Math.max(0, blurSetting - 2.0) / 6.0));
            const opacityPct = Number.isFinite(Number(window.__weGlassOpacityPct)) ? Number(window.__weGlassOpacityPct) : 90;
            const tintAlpha = Math.max(0.25, Math.min(1.0, opacityPct / 100));

            setGpuGlassRects(
                gpuGlassPool,
                gpuRectCount,
                smoothPointerX,
                smoothPointerY,
                opticalRoughness,
                tintAlpha,
                pointerVelX,
                pointerVelY,
            );
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
        }

        let lastRectMeasureTime = 0;
        let glassTickCount = 0;
        let glassTrackUntil = 0;
        let glassTrackRafId = null;

        function stepGlassTransitionTrack(now) {
            glassTrackRafId = null;
            if (document.hidden || window.__wePaused || document.body.classList.contains('zen-active')) return;
            updateOpticalLiquidGlass(true);
            if (now < glassTrackUntil) {
                glassTrackRafId = requestAnimationFrame(stepGlassTransitionTrack);
            }
        }

        window.__weTrackGlassTransition = (durationMs = 360) => {
            const until = performance.now() + Math.max(80, Math.min(1000, Number(durationMs) || 360));
            if (until > glassTrackUntil) glassTrackUntil = until;
            window.__weGlassRectsDirty = true;
            if (glassTrackRafId === null && !document.hidden && !window.__wePaused) {
                glassTrackRafId = requestAnimationFrame(stepGlassTransitionTrack);
            }
        };

        function getBloomSprite(rgb) {
            const key = `${rgb[0]},${rgb[1]},${rgb[2]}`;
            if (bloomSpriteCache.has(key)) return bloomSpriteCache.get(key);
            let sprite = null;
            try {
                const off = document.createElement('canvas');
                off.width = 32;
                off.height = 32;
                const sctx = off.getContext('2d');
                if (sctx && typeof sctx.createRadialGradient === 'function') {
                    const grad = sctx.createRadialGradient(16, 16, 0, 16, 16, 16);
                    grad.addColorStop(0, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 1)`);
                    grad.addColorStop(0.55, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.42)`);
                    grad.addColorStop(1, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0)`);
                    sctx.fillStyle = grad;
                    sctx.fillRect(0, 0, 32, 32);
                    sprite = off;
                }
            } catch {
                sprite = null;
            }
            bloomSpriteCache.set(key, sprite);
            return sprite;
        }

        export function updateOpticalLiquidGlass(forceTrack = false) {
            if (document.body.classList.contains('zen-active')) return;
            const winW = window.innerWidth;
            const winH = window.innerHeight;
            if (!winW || !winH || !cachedGlassCards.length) return;

            const nowTs = performance.now();
            const isTracking = forceTrack === true || nowTs < glassTrackUntil;
            if (!isTracking) {
                glassTickCount = (glassTickCount + 1) & 0x3fffffff;
            }
            const needMeasure = isTracking || Boolean(window.__weGlassRectsDirty) || (nowTs - lastRectMeasureTime > 600);
            const hasOpenPopover = Boolean(popovers.some((p) => p.panel?.classList?.contains('open')));
            const topbarHidden = document.body.classList.contains('we-topbar-hidden');
            const topbarAutoIdle = document.body.classList.contains('we-topbar-autohide')
                && !document.body.classList.contains('we-topbar-hover')
                && !hasOpenPopover;

            // PHASE 1 (READ ONLY): visibility filtering + batched getBoundingClientRect reads (zero reflow thrashing!)
            for (let idx = 0; idx < cachedGlassCards.length; idx++) {
                const card = cachedGlassCards[idx];
                const el = card.el;
                card._active = false;

                const hiddenPopover = el.closest('.popover-panel');
                if (hiddenPopover && !hiddenPopover.classList.contains('open')) continue;
                if (!el.isConnected) continue;
                if (el.id === 'wePopoverGlassPlate') continue;
                if (el.closest('[hidden]')) continue;
                if (el.classList.contains('we-liquid-pill') && el.id !== 'weSettingsBtn' && (topbarHidden || topbarAutoIdle)) continue;

                if (needMeasure || !card.rect) {
                    card.rect = el.getBoundingClientRect();
                }
                const rect = card.rect;
                if (!rect || rect.width < 1 || rect.height < 1 || rect.right <= 0 || rect.bottom <= 0 || rect.left >= winW || rect.top >= winH) continue;
                card._active = true;
            }
            if (needMeasure) {
                window.__weGlassRectsDirty = false;
                lastRectMeasureTime = nowTs;
            }

            // PHASE 2 (STYLE WRITE ONLY — GPU-native backdrop-filter handles blur/refraction with 0px Canvas copy!):
            // Only update nearby creature bioluminescent aura CSS custom properties & keep legacy lens canvases at 1x1.
            for (let idx = 0; idx < cachedGlassCards.length; idx++) {
                const card = cachedGlassCards[idx];
                const lens = card.lens;
                if (lens && (lens.width > 1 || lens.height > 1)) {
                    lens.width = 1;
                    lens.height = 1;
                    card.width = 1;
                    card.height = 1;
                }
                if (!card._active) continue;
                if (!isTracking && !card._hadCreature && ((glassTickCount + idx) % 3 !== 0)) continue;

                const el = card.el;
                const rect = card.rect;
                const sx = Math.max(0, Math.min(pw - 1, (rect.left / winW) * pw));
                const sy = Math.max(0, Math.min(ph - 1, (rect.top / winH) * ph));
                const sw = Math.max(1, Math.min(pw - sx, (rect.width / winW) * pw));
                const sh = Math.max(1, Math.min(ph - sy, (rect.height / winH) * ph));

                let bestGlow = 0;
                let glowRGB = HABITATS[currentHabitatIdx].rgb;
                let localGlowX = -200;
                let localGlowY = -200;
                const isTopPill = el.classList.contains('we-liquid-pill');
                const pad = 16;

                for (let i = 0; i < creatures.length; i++) {
                    const c = creatures[i];
                    if (c.x < sx - pad || c.x > sx + sw + pad || c.y < sy - pad || c.y > sy + sh + pad) continue;
                    const dx = c.x < sx ? sx - c.x : (c.x > sx + sw ? c.x - (sx + sw) : 0);
                    const dy = c.y < sy ? sy - c.y : (c.y > sy + sh ? c.y - (sy + sh) : 0);
                    const intensity = Math.max(0, 1 - Math.hypot(dx, dy) / pad);
                    if (intensity > bestGlow) {
                        bestGlow = intensity;
                        glowRGB = c.rgb || HABITATS[currentHabitatIdx].rgb;
                        localGlowX = ((c.x - sx) / sw) * rect.width;
                        localGlowY = ((c.y - sy) / sh) * rect.height;
                    }
                }

                const qGlowX = localGlowX < -100 ? -200 : Math.round(localGlowX * 0.5) * 2;
                const qGlowY = localGlowY < -100 ? -200 : Math.round(localGlowY * 0.5) * 2;
                const qGlowAlpha = Math.round(bestGlow * (isTopPill ? 0.22 : 0.26) * 100);
                if (
                    card.gX !== qGlowX ||
                    card.gY !== qGlowY ||
                    card.gR !== glowRGB[0] ||
                    card.gG !== glowRGB[1] ||
                    card.gB !== glowRGB[2] ||
                    card.gA !== qGlowAlpha
                ) {
                    el.style.setProperty('--creature-x', `${qGlowX}px`);
                    el.style.setProperty('--creature-y', `${qGlowY}px`);
                    el.style.setProperty('--glow-r', glowRGB[0]);
                    el.style.setProperty('--glow-g', glowRGB[1]);
                    el.style.setProperty('--glow-b', glowRGB[2]);
                    el.style.setProperty('--glow-alpha', (qGlowAlpha * 0.01).toFixed(2));
                    card.gX = qGlowX;
                    card.gY = qGlowY;
                    card.gR = glowRGB[0];
                    card.gG = glowRGB[1];
                    card.gB = glowRGB[2];
                    card.gA = qGlowAlpha;
                }
                card._hadCreature = bestGlow > 0;
            }
        }

        // ============================================================================
        // BÖLÜM SONU: CAM YÜZEYİ EFEKTİ
        // BÖLÜM BAŞI: HABİTAT SEÇİM MENÜSÜ VE SABİTLEME
// ============================================================================

        const habitatListContainer = document.getElementById('habitatListContainer');
        const pinHabitatBtn = document.getElementById('pinHabitatBtn');
        const pinHabitatText = document.getElementById('pinHabitatText');

        export function renderHabitatMenu() {
            if (typeof window.__weCustomRenderHabitatMenu === 'function') {
                window.__weCustomRenderHabitatMenu();
                return;
            }
            if (!habitatListContainer) return;
            habitatListContainer.innerHTML = '';
            const isPinned = Boolean(pinnedHabitatId);
            pinHabitatText.textContent = isPinned ? 'Sabitlendi' : 'Rastgele';
            pinHabitatBtn.className = isPinned
                ? 'px-2.5 py-1 rounded-xl text-[11px] font-medium bg-amber-400/20 border border-amber-300/40 text-amber-200 flex items-center gap-1.5 transition'
                : 'px-2.5 py-1 rounded-xl text-[11px] font-medium bg-white/[0.06] hover:bg-white/15 border border-white/12 text-white/75 flex items-center gap-1.5 transition';

            HABITATS.forEach((h, idx) => {
                const active = idx === currentHabitatIdx;
                const row = document.createElement('button');
                row.type = 'button';
                row.className = `w-full px-3 py-2 rounded-2xl flex items-center justify-between text-left transition ${active ? 'bg-white/15 border border-white/25 text-white' : 'hover:bg-white/[0.06] border border-transparent text-white/75 hover:text-white'}`;
                row.setAttribute('aria-pressed', active ? 'true' : 'false');
                if (active) row.setAttribute('aria-current', 'true');
                else row.removeAttribute('aria-current');
                row.innerHTML = `
                    <div class="flex items-center gap-2.5 min-w-0">
                        <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${h.dotColor}"></span>
                        <div class="truncate">
                            <div class="text-xs font-medium truncate">${esc(h.name)}</div>
                            <div class="text-[11px] text-white/50 truncate">${esc(h.hint)}</div>
                        </div>
                    </div>
                    ${active ? '<span class="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/15 text-white/90">Aktif</span>' : ''}
                `;
                row.addEventListener('click', () => {
                    initHabitat(idx);
                    if (pinnedHabitatId) {
                        setPinnedHabitatId(HABITATS[currentHabitatIdx].id);
                        lsPut('diorama_pinned_habitat', pinnedHabitatId);
                    }
                    renderHabitatMenu();
                });
                habitatListContainer.appendChild(row);
            });
        }

        pinHabitatBtn.addEventListener('click', () => {
            if (pinnedHabitatId) {
                setPinnedHabitatId(null);
                try { localStorage.removeItem('diorama_pinned_habitat'); } catch (e) {}
            } else {
                setPinnedHabitatId(HABITATS[currentHabitatIdx].id);
                lsPut('diorama_pinned_habitat', pinnedHabitatId);
            }
            renderHabitatMenu();
        });

        document.getElementById('habitatCycleBtn').addEventListener('click', (e) => {
            e.stopPropagation();
            initHabitat(currentHabitatIdx + 1);
            if (pinnedHabitatId) {
                setPinnedHabitatId(HABITATS[currentHabitatIdx].id);
                lsPut('diorama_pinned_habitat', pinnedHabitatId);
            }
            renderHabitatMenu();
        });

        // ============================================================================
        // BÖLÜM SONU: HABİTAT SEÇİM MENÜSÜ
        // BÖLÜM BAŞI: SAHNE BAŞLANGICI, ANİMASYON DÖNGÜSÜ VE KLAVYE KISAYOLLARI
// ============================================================================

        const gpuFrameState = {
            profile: 'none',
            time: 0,
            isLight: false,
            weather: 'clear',
            detailTier: 1,
            pw: 0,
            ph: 0,
            waterlineY: 0,
        };

        initHabitat(currentHabitatIdx);
        initGpuCompositor(canvas);
<<<<<<< HEAD
=======
        if (typeof window !== 'undefined') window.__weGpuEngineInfo = getGpuEngineInfo;
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
        renderHabitatMenu();

        let animationFrameId = null;
        let lastFrameTime = 0;
        let lastGlassUpdateTime = 0;
        let sceneTime = performance.now();

        function animate(timestamp) {
            if (document.hidden || window.__wePaused) {
                animationFrameId = null;
                lastFrameTime = 0;
                return;
            }

            const defaultSceneFps = prefersReducedMotion ? 15 : 30;
            const targetSceneFps = Math.max(15, Math.min(240, Number(window.__weSceneFps) || defaultSceneFps));
            const minFrameInterval = targetSceneFps >= 140 ? 0 : (1000 / targetSceneFps) - 2.2;
            if (lastFrameTime && timestamp - lastFrameTime < minFrameInterval) {
                animationFrameId = requestAnimationFrame(animate);
                return;
            }

            const elapsed = lastFrameTime ? timestamp - lastFrameTime : BASE_FRAME_MS;
            const safeElapsed = Math.min(MAX_FRAME_DELTA_MS, Math.max(1, elapsed));
            const motionMultiplier = prefersReducedMotion ? 0.35 : 1;
            const speedMult = motionMultiplier * Math.max(0.25, Math.min(3.0, Number(window.__weCreatureSpeed) || 1.0));
            setFrameScale((safeElapsed / BASE_FRAME_MS) * speedMult);
            sceneTime += safeElapsed * speedMult;
            lastFrameTime = timestamp;

            const renderStartedAt = performance.now();
            let glassMs = 0;
            try {
                drawHabitatEnvironment(sceneTime);

                for (let i = 0; i < creatures.length; i++) {
                    creatures[i].update(sceneTime);
                    creatures[i].draw();
                }

                const curProf = HABITATS[currentHabitatIdx]?.sceneProfile;
                if (curProf === 'meadow') {
                    drawMeadowWaterReflectionPass(sceneTime);
                } else if (curProf === 'botanical') {
                    drawBotanicalWaterReflectionPass(sceneTime);
                } else if (curProf === 'rainforest') {
                    drawRainforestWaterReflectionPass(sceneTime);
                } else if (curProf === 'arctic-tundra') {
                    drawArcticWaterReflectionPass(sceneTime);
<<<<<<< HEAD
=======
                } else if (curProf === 'koi-pond') {
                    drawKoiForegroundMaplePass();
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
                }

                drawWxFront(sceneTime);

                const activeHab = HABITATS[currentHabitatIdx];
                gpuFrameState.profile = activeHab?.sceneProfile || 'none';
                gpuFrameState.time = sceneTime;
                gpuFrameState.isLight = isLightMode;
                gpuFrameState.weather = gpuFrameState.profile === 'koi-pond'
                    ? getKoiWeatherMode()
                    : (gpuFrameState.profile === 'meadow'
                        ? getMeadowWeatherMode()
                        : (gpuFrameState.profile === 'botanical'
                            ? getBotanicalWeatherMode()
                            : (gpuFrameState.profile === 'rainforest'
                                ? getRainforestWeatherMode()
<<<<<<< HEAD
                                : (gpuFrameState.profile === 'arctic-tundra' ? getArcticWeatherMode() : 'clear'))));
=======
                                : (gpuFrameState.profile === 'arctic-tundra'
                                    ? getArcticWeatherMode()
                                    : (gpuFrameState.profile === 'wetland' ? getWetlandWeatherMode() : 'clear')))));
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
                gpuFrameState.detailTier = Number(window.__weDetailTier) || 1;
                gpuFrameState.pw = pw;
                gpuFrameState.ph = ph;
                gpuFrameState.waterlineY = gpuFrameState.profile === 'meadow'
                    ? getMeadowWaterlineY(ph)
                    : (gpuFrameState.profile === 'botanical'
                        ? getBotanicalWaterlineY(ph)
                        : (gpuFrameState.profile === 'rainforest'
                            ? getRainforestWaterlineY(ph)
<<<<<<< HEAD
                            : (gpuFrameState.profile === 'arctic-tundra' ? getArcticWaterlineY(ph) : 33)));
=======
                            : (gpuFrameState.profile === 'arctic-tundra'
                                ? getArcticWaterlineY(ph)
                                : (gpuFrameState.profile === 'wetland'
                                    ? getWetlandWaterlineY(ph)
                                    : (gpuFrameState.profile === 'koi-pond' ? getKoiWaterlineY(ph) : 33)))));
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
                syncGpuGlassGeometry(performance.now() < glassTrackUntil);
                presentGpuFrame(canvas, gpuFrameState);

                // Controlled glass cadence (default 20 Hz, configurable via settings).
                const defaultGlassFps = prefersReducedMotion ? 10 : 20;
                const targetGlassFps = Math.max(10, Math.min(144, Number(window.__weGlassFps) || defaultGlassFps));
                const glassInterval = targetGlassFps >= 115 ? 0 : (1000 / targetGlassFps) - 1.5;
                if (!document.body.classList.contains('zen-active') && timestamp - lastGlassUpdateTime >= glassInterval) {
                    const glassStartedAt = performance.now();
                    updateOpticalLiquidGlass();
                    glassMs = performance.now() - glassStartedAt;
                    lastGlassUpdateTime = timestamp;
                }
            } catch (err) {
                console.error('[Diorama frame error]', err);
            }
            recordRenderFrame(timestamp, performance.now() - renderStartedAt, glassMs);

            animationFrameId = requestAnimationFrame(animate);
        }

        function startAnimationLoop() {
            if (document.hidden || window.__wePaused || animationFrameId !== null) return;
            lastFrameTime = 0;
            lastGlassUpdateTime = 0;
            animationFrameId = requestAnimationFrame(animate);
        }

        function stopAnimationLoop() {
            if (animationFrameId !== null) cancelAnimationFrame(animationFrameId);
            animationFrameId = null;
            if (glassTrackRafId !== null) {
                cancelAnimationFrame(glassTrackRafId);
                glassTrackRafId = null;
            }
            lastFrameTime = 0;
        }

        window.__weSetScenePaused = (paused) => {
            window.__wePaused = Boolean(paused);
            if (window.__wePaused) stopAnimationLoop();
            else startAnimationLoop();
        };

        document.addEventListener('visibilitychange', () => {
            if (document.hidden) stopAnimationLoop();
            else startAnimationLoop();
        });

        const handleMotionPreferenceChange = (event) => {
            setPrefersReducedMotion(event.matches);
            lastFrameTime = 0;
        };
        if (typeof REDUCED_MOTION_QUERY.addEventListener === 'function') {
            REDUCED_MOTION_QUERY.addEventListener('change', handleMotionPreferenceChange);
        } else if (typeof REDUCED_MOTION_QUERY.addListener === 'function') {
            REDUCED_MOTION_QUERY.addListener(handleMotionPreferenceChange);
        }

        shortcutModal.addEventListener('click', (e) => { if (e.target === shortcutModal) closeShortcutModal(); });
        document.addEventListener('keydown', (e) => {
            const modalIsOpen = !shortcutModal.classList.contains('hidden');
            if (modalIsOpen) {
                if (e.key === 'Escape') {
                    e.preventDefault();
                    closeShortcutModal();
                    return;
                }
                if (e.key === 'Tab') {
                    const focusable = Array.from(shortcutModal.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'))
                        .filter(el => el.getClientRects().length > 0);
                    if (!focusable.length) { e.preventDefault(); return; }
                    const first = focusable[0], last = focusable[focusable.length - 1];
                    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
                    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
                }
                return;
            }
            if (e.altKey && (e.key === 'z' || e.key === 'Z')) {
                e.preventDefault();
                toggleZenMode();
                return;
            }
            if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
                const active = document.activeElement;
                const isTyping = active && (['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName) || active.isContentEditable);
                if (!isTyping) {
                    e.preventDefault();
                    document.getElementById('searchInput')?.focus();
                    return;
                }
            }
            if (e.key === 'Escape') {
                const openEntry = popovers.find(p => p.panel.classList.contains('open'));
                if (openEntry) {
                    e.preventDefault();
                    setPopoverOpen(openEntry, false, true);
                }
            }
        });
        document.getElementById('shortcutUrlInput').addEventListener('input', (e) => e.target.setCustomValidity(''));

        window.addEventListener('load', () => {
            refreshGlassCardCache();
            startAnimationLoop();
        }, { once: true });

// ============================================================================
        // BÖLÜM SONU: SAHNE BAŞLANGICI, ANİMASYON DÖNGÜSÜ VE KLAVYE KISAYOLLARI
// ============================================================================
