/* PIXEL ART ENGINE — Palette-Indexed Pixel Sprite Baker, Rim-Light Shader & Offscreen Cache.
   100% compatible with Cloudflare Workers CSP, offline Service Worker, file:// Wallpaper Engine,
   and 10-glass-renderer.js canvas sampling (zero external <img> CORS taint). */

const spriteBitmapCache = new Map();
const MAX_SPRITE_CACHE = 360;

function buildPaletteSignature(palette, rimColor, rimSide) {
    let sig = '';
    const keys = Object.keys(palette).sort();
    for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        sig += k + ':' + palette[k] + ';';
    }
    if (rimColor) sig += '|R:' + rimColor + ':' + rimSide;
    return sig;
}

function renderSpriteMatrixRle(rectFn, rows, w, h, palette, flipX, rimColor, rimSide, offsetX = 0, offsetY = 0) {
    const chAt = (r, c) => {
        if (r < 0 || r >= h || c < 0 || c >= w) return '.';
        const row = rows[r];
        if (!row) return '.';
        const srcC = flipX ? (w - 1 - c) : c;
        return srcC < row.length ? row[srcC] : '.';
    };
    const isEmpty = (r, c) => {
        const ch = chAt(r, c);
        return ch === '.' || ch === ' ';
    };
    const isExteriorEdge = (r, c, dr, dc) => (
        isEmpty(r + dr, c + dc) || (chAt(r + dr, c + dc) === 'o' && isEmpty(r + dr * 2, c + dc * 2))
    );

    for (let r = 0; r < h; r++) {
        const row = rows[r] || '';
        let runCol = null;
        let runStart = 0;
        let runLen = 0;

        for (let c = 0; c < w; c++) {
            const srcC = flipX ? (w - 1 - c) : c;
            const ch = srcC < row.length ? row[srcC] : '.';
            let col = (ch === '.' || ch === ' ') ? null : (palette[ch] || null);

            // Subtle 1px Kingdom-style moonlight/firelight rim on upper/outer fur & plumage only
            const skipRim = ch === 'o' || ch === 'e' || ch === 'p' || ch === 'f' || ch === 'n';
            if (col && rimColor && !skipRim) {
                if (rimSide === 1 && isExteriorEdge(r, c, 0, 1)) {
                    col = rimColor;
                } else if (rimSide === -1 && isExteriorEdge(r, c, 0, -1)) {
                    col = rimColor;
                } else if (rimSide === 'top' && isExteriorEdge(r, c, -1, 0)) {
                    col = rimColor;
                }
            }

            if (!col) {
                if (runLen > 0) {
                    rectFn(offsetX + runStart, offsetY + r, runLen, 1, runCol);
                    runLen = 0;
                    runCol = null;
                }
                continue;
            }
            if (col === runCol) {
                runLen++;
            } else {
                if (runLen > 0) rectFn(offsetX + runStart, offsetY + r, runLen, 1, runCol);
                runCol = col;
                runStart = c;
                runLen = 1;
            }
        }
        if (runLen > 0) rectFn(offsetX + runStart, offsetY + r, runLen, 1, runCol);
    }
}

/**
 * Draw a palette-indexed pixel-art sprite frame at logical coordinates (x, y).
 * Automatically bakes and caches an offscreen <canvas> bitmap for single-blit 60 FPS rendering.
 */
export function drawPixelSprite(ctx, pRectFallback, spriteDef, poseName, x, y, {
    palette,
    flipX = false,
    rimColor = null,
    rimSide = 0,
    cacheKey = '',
} = {}) {
    if (!spriteDef || !palette) return;
    const rows = spriteDef.frames[poseName] || spriteDef.frames.idle;
    if (!rows || !rows.length) return;

    const w = spriteDef.w || (rows[0] ? rows[0].length : 0);
    const h = rows.length;
    if (!w || !h) return;
    const ax = spriteDef.anchorX !== undefined ? (flipX ? (w - spriteDef.anchorX) : spriteDef.anchorX) : Math.floor(w * 0.5);
    const ay = spriteDef.anchorY !== undefined ? spriteDef.anchorY : h;
    const drawX = Math.round(x - ax);
    const drawY = Math.round(y - ay);

    const palSig = cacheKey || buildPaletteSignature(palette, rimColor, rimSide);
    const fullKey = `${spriteDef.id}|${poseName}|${flipX ? 1 : 0}|${palSig}`;

    let cached = spriteBitmapCache.get(fullKey);
    if (cached === undefined) {
        cached = null;
        if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
            try {
                const off = document.createElement('canvas');
                off.width = w;
                off.height = h;
                const sctx = off.getContext('2d');
                if (sctx && typeof sctx.fillRect === 'function') {
                    renderSpriteMatrixRle(
                        (rx, ry, rw, rh, col) => {
                            sctx.fillStyle = col;
                            sctx.fillRect(rx, ry, rw, rh);
                        },
                        rows, w, h, palette, flipX, rimColor, rimSide, 0, 0
                    );
                    cached = off;
                }
            } catch {
                cached = null;
            }
        }
        if (spriteBitmapCache.size >= MAX_SPRITE_CACHE) {
            const oldestKey = spriteBitmapCache.keys().next().value;
            spriteBitmapCache.delete(oldestKey);
        }
        spriteBitmapCache.set(fullKey, cached);
    }

    if (cached && ctx && typeof ctx.drawImage === 'function') {
        ctx.drawImage(cached, drawX, drawY);
    } else if (pRectFallback) {
        renderSpriteMatrixRle(pRectFallback, rows, w, h, palette, flipX, rimColor, rimSide, drawX, drawY);
    }
}
