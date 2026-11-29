/* PIXEL SHADERS — Kingdom Two Crowns Inspired 2D Pixel-Art Lighting, Tiered Foliage Silhouettes,
   Clean Chiseled Rock & Bark Clusters, Horizon Mist, Mirror Water Reflection & Gap-Free Rasterizer. */

export const BAYER4 = Object.freeze([
    [0, 8, 2, 10],
    [12, 4, 14, 6],
    [3, 11, 1, 9],
    [15, 7, 13, 5],
]);

export function bayer4(x, y) {
    return (BAYER4[y & 3][x & 3] + 0.5) * 0.0625;
}

/** Pure 32-bit integer spatial hash (uses Math.imul on every multiply to prevent float53 precision loss!). */
export function hash2i(x, y) {
    let n = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

export function valueNoise2(x, y) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const a = hash2i(xi, yi);
    const b = hash2i(xi + 1, yi);
    const c = hash2i(xi, yi + 1);
    const d = hash2i(xi + 1, yi + 1);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

export function fbm2(x, y) {
    return (
        valueNoise2(x, y) * 0.58 +
        valueNoise2(x * 2.03 + 13.7, y * 2.03 + 9.3) * 0.29 +
        valueNoise2(x * 4.11 + 29.1, y * 4.11 + 3.7) * 0.13
    );
}

export function ridgeNoise2(x, y) {
    const n1 = 1 - Math.abs(valueNoise2(x, y) * 2 - 1);
    const n2 = 1 - Math.abs(valueNoise2(x * 2.07 + 7.1, y * 2.07 + 19.4) * 2 - 1);
    return n1 * 0.70 + n2 * 0.30;
}

function parseColorRgb(str) {
    if (!str || typeof str !== 'string') return [15, 23, 42];
    const s = str.trim();
    if (s.startsWith('#')) {
        const hex = s.length === 4
            ? s[1] + s[1] + s[2] + s[2] + s[3] + s[3]
            : s.slice(1, 7);
        return [
            parseInt(hex.slice(0, 2), 16) || 0,
            parseInt(hex.slice(2, 4), 16) || 0,
            parseInt(hex.slice(4, 6), 16) || 0,
        ];
    }
    const m = s.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [15, 23, 42];
}

/**
 * Paint a silky Kingdom Two Crowns multi-band atmospheric sky/water gradient (28 quantized horizontal bands).
 * Eliminates ugly coarse 3px checkerboard waffle meshes while keeping crisp 16-bit pixel-art horizon bands!
 */
export function paintDitheredGradient(targetCtx, x0, y0, w, h, ramp, _ditherSpread = 0.25) {
    if (!targetCtx || !ramp || ramp.length === 0 || w <= 0 || h <= 0) return;
    if (ramp.length === 1) {
        targetCtx.fillStyle = ramp[0];
        targetCtx.fillRect(Math.round(x0), Math.round(y0), Math.round(w), Math.round(h));
        return;
    }
    const startX = Math.round(x0);
    const startY = Math.round(y0);
    const width = Math.round(w);
    const height = Math.round(h);

    const rgbStops = ramp.map(parseColorRgb);
    const maxSeg = rgbStops.length - 1;
    const bandCount = Math.min(height, Math.max(18, Math.min(36, Math.round(height * 0.16))));
    const bands = new Array(bandCount);
    for (let b = 0; b < bandCount; b++) {
        const pos = (b / Math.max(1, bandCount - 1)) * maxSeg;
        const seg = Math.min(maxSeg - 1, Math.floor(pos));
        const t = pos - seg;
        const c1 = rgbStops[seg];
        const c2 = rgbStops[seg + 1];
        bands[b] = `rgb(${Math.round(c1[0] + (c2[0] - c1[0]) * t)},${Math.round(c1[1] + (c2[1] - c1[1]) * t)},${Math.round(c1[2] + (c2[2] - c1[2]) * t)})`;
    }

    for (let dy = 0; dy < height; dy++) {
        const py = startY + dy;
        const bPos = (dy / Math.max(1, height - 1)) * (bandCount - 1);
        const bIdx = Math.min(bandCount - 2, Math.floor(bPos));
        const bFrac = bPos - bIdx;

        // Clean solid horizontal atmospheric band across 82% of each band; subtle 1px seam weave only at the boundary!
        if (bFrac < 0.84) {
            targetCtx.fillStyle = bands[bIdx];
            targetCtx.fillRect(startX, py, width, 1);
        } else {
            targetCtx.fillStyle = bands[bIdx];
            targetCtx.fillRect(startX, py, width, 1);
            targetCtx.fillStyle = bands[bIdx + 1];
            const offset = (py & 1) * 2;
            for (let dx = offset; dx < width; dx += 4) {
                targetCtx.fillRect(startX + dx, py, Math.min(2, width - dx), 1);
            }
        }
    }
}

/** Paint a Kingdom Two Crowns distant pine/spruce forest treeline silhouette across a ridge. */
export function paintKingdomTreeline(rectFn, xStart, xEnd, baseYFn, scaleFn, color, seed = 0) {
    const step = 5;
    for (let cx = Math.round(xStart); cx <= Math.round(xEnd); cx += step) {
        const jitter = Math.round((hash2i(cx, seed + 11) - 0.5) * 3);
        const tx = cx + jitter;
        const s = scaleFn ? scaleFn(tx) : 1;
        if (s <= 0.15) continue;
        const baseY = Math.round(baseYFn(tx));
        const h = Math.max(8, Math.round((13 + hash2i(tx, seed + 37) * 12) * s));
        const maxHalfW = Math.max(2, Math.round(h * 0.28));
        // Spire tip
        rectFn(tx, baseY - h, 1, h + 3, color);
        // Tiered Nordic/Kingdom pine boughs widening downward
        for (let dy = 2; dy <= h; dy++) {
            const prog = dy / h;
            const tierNotch = (dy % 4 === 0) ? -1 : 0;
            const hw = Math.max(1, Math.round(prog * maxHalfW + tierNotch));
            rectFn(tx - hw, baseY - h + dy, hw * 2 + 1, 1, color);
        }
    }
}

/** Kingdom Two Crowns atmospheric horizon / forest-floor mist band with crisp pixel-stepped fade. */
export function paintKingdomParallaxMist(rectFn, pw, centerY, halfHeight, color) {
    if (!rectFn || halfHeight < 2) return;
    const cy = Math.round(centerY);
    const hh = Math.round(halfHeight);
    for (let dy = -hh; dy <= hh; dy++) {
        const py = cy + dy;
        const fade = 1 - Math.abs(dy) / (hh + 1);
        if (fade > 0.62) {
            rectFn(0, py, pw, 1, color);
        } else if (fade > 0.25) {
            const step = fade > 0.44 ? 2 : 4;
            const span = fade > 0.44 ? 2 : 2;
            const offset = (py & 1) * 2;
            for (let x = offset; x < pw; x += step) {
                rectFn(x, py, Math.min(span, pw - x), 1, color);
            }
        }
    }
}

/** Soft diagonal sunbeams / underwater light shafts without stair-stepped blocks. */
export function paintPixelLightShafts(rectFn, time, pw, ph, {
    count = 4,
    maxYRatio = 0.78,
    slope = 0.20,
    width = 12,
    color = 'rgba(254, 249, 195, 0.055)',
} = {}) {
    const maxY = Math.min(ph, Math.round(ph * maxYRatio));
    const spacing = Math.max(54, Math.round(pw / Math.max(1, count)));
    for (let r = 0; r < count; r++) {
        const baseX = ((r * spacing + Math.round(spacing * 0.30) + Math.sin(time * 0.0004 + r * 1.4) * 8) % pw + pw) % pw;
        for (let y = 0; y < maxY; y += 2) {
            const fade = 1 - (y / maxY) * 0.72;
            if (fade <= 0.14) continue;
            const cx = Math.round(baseX + y * slope);
            const coreSpan = Math.max(3, width - 4);
            rectFn(cx - Math.floor(coreSpan * 0.5), y, coreSpan, 2, color);
            if (((y >> 1) & 1) === 0) {
                rectFn(cx - Math.floor(width * 0.5), y, 2, 2, color);
                rectFn(cx + Math.floor(width * 0.5) - 1, y, 2, 2, color);
            }
        }
    }
}

// Kingdom Two Crowns inspired broad, cohesive leaf-bough stamps (0 = shadow, 1 = mid, 2 = lit, 3 = crown rim)
const FOLIAGE_BRUSHES = Object.freeze({
    sm: [
        '..2332..',
        '.122221.',
        '11221110',
        '.011000.',
        '..0..0..',
    ],
    md: [
        '...233332...',
        '.122333221..',
        '12222222110.',
        '112211111000',
        '.0110001000.',
        '..00...00...',
    ],
    lg: [
        '....23333332....',
        '..122333332221..',
        '.12222332222110.',
        '1222112211111000',
        '011110110000000.',
        '.0010.000..000..',
        '..0....0....0...',
    ],
});

export function stampFoliageBrush(rectFn, cx, cy, sizeKey, ramp, baseIdx, flipX = false) {
    const brush = FOLIAGE_BRUSHES[sizeKey] || FOLIAGE_BRUSHES.md;
    const bh = brush.length;
    const bw = brush[0].length;
    const ox = Math.round(cx - bw * 0.5);
    const oy = Math.round(cy - bh * 0.5);
    const maxIdx = ramp.length - 1;

    for (let r = 0; r < bh; r++) {
        const row = brush[r];
        let runCol = null;
        let runStart = 0;
        let runLen = 0;
        for (let c = 0; c < bw; c++) {
            const ch = row[flipX ? bw - 1 - c : c];
            if (ch === '.') {
                if (runLen > 0) {
                    rectFn(ox + runStart, oy + r, runLen, 1, runCol);
                    runLen = 0;
                    runCol = null;
                }
                continue;
            }
            const toneOffset = ch.charCodeAt(0) - 48; // '0'->0, '1'->1, '2'->2, '3'->3
            const idx = Math.max(0, Math.min(maxIdx, baseIdx + toneOffset - 1));
            const col = ramp[idx];
            if (col === runCol) {
                runLen++;
            } else {
                if (runLen > 0) rectFn(ox + runStart, oy + r, runLen, 1, runCol);
                runCol = col;
                runStart = c;
                runLen = 1;
            }
        }
        if (runLen > 0) rectFn(ox + runStart, oy + r, runLen, 1, runCol);
    }
}

/** Paint a Kingdom Two Crowns tiered canopy: deep forest silhouette + broad overlapping boughs + hanging leaf tips. */
export function paintClusteredCanopy(rectFn, cx, cy, rx, ry, ramp, {
    lightDirX = -0.55,
    lightDirY = -0.80,
    seed = 0,
    blossoms = false,
    blossomCols = ['#fda4af', '#fff1f2', '#fef08a'],
} = {}) {
    if (!ramp || ramp.length < 4 || rx < 3 || ry < 3) return;
    const maxIdx = ramp.length - 1;

    // 1. Cohesive Kingdom-style scalloped dark interior silhouette with hanging bottom leaf fringes
    for (let dy = -ry + 1; dy <= ry; dy++) {
        const ny = dy / ry;
        const baseSpan = rx * Math.sqrt(Math.max(0, 1 - ny * ny * 0.94));
        const lobe = Math.sin(dy * 0.55 + seed * 0.7) * 2.5 + (valueNoise2((dy + seed) * 0.25, cx * 0.08) - 0.5) * 4;
        const span = Math.max(0, Math.round(baseSpan * 0.90 + lobe));
        if (span > 1) {
            const coreCol = dy > ry * 0.18 ? ramp[0] : ramp[1];
            rectFn(cx - span, cy + dy, span * 2, 1, coreCol);
        }
    }

    // Hanging Kingdom-style vertical leaf tassels under the lower bough rim
    for (let dx = -rx + 4; dx <= rx - 4; dx += 4) {
        const edgeRatio = Math.abs(dx) / Math.max(1, rx);
        if (edgeRatio > 0.88) continue;
        const baseBotY = cy + Math.round(ry * Math.sqrt(Math.max(0, 1 - edgeRatio * edgeRatio)) * 0.86);
        const hangLen = 2 + Math.round(hash2i(cx + dx, seed + 17) * 3);
        rectFn(cx + dx, baseBotY, 2, hangLen, ramp[0]);
    }

    // 2. Broad overlapping horizontal bough clusters ordered from deep shadow -> sunlit crown rim
    const stepX = rx >= 28 ? 10 : 7;
    const stepY = ry >= 14 ? 5 : 4;
    const brushKey = rx >= 28 ? 'lg' : (rx >= 15 ? 'md' : 'sm');
    const stamps = [];

    for (let gy = ry - 2; gy >= -ry + 2; gy -= stepY) {
        const ny = gy / ry;
        const rowSpan = Math.round(rx * Math.sqrt(Math.max(0, 1 - ny * ny * 0.90)));
        for (let gx = -rowSpan + 2; gx <= rowSpan - 2; gx += stepX) {
            const jx = Math.round((hash2i(gx + cx + seed, gy * 3) - 0.5) * 4);
            const jy = Math.round((hash2i(gx * 5, gy + cy + seed) - 0.5) * 2);
            const px = gx + jx;
            const py = gy + jy;
            const nx = px / Math.max(1, rx);
            const nyNorm = py / Math.max(1, ry);
            const lightDot = nx * lightDirX + nyNorm * lightDirY;
            stamps.push({ px, py, lightDot, flip: ((gx + gy + seed) & 1) === 1 });
        }
    }

    stamps.sort((a, b) => a.lightDot - b.lightDot);
    for (let i = 0; i < stamps.length; i++) {
        const st = stamps[i];
        let baseIdx = 1;
        if (st.lightDot > 0.36) baseIdx = Math.max(2, maxIdx - 2);
        else if (st.lightDot > 0.04) baseIdx = Math.max(1, maxIdx - 3);
        else if (st.lightDot < -0.26) baseIdx = 1;
        stampFoliageBrush(rectFn, cx + st.px, cy + st.py, brushKey, ramp, baseIdx, st.flip);
    }

    // 3. Crisp Kingdom-style blossom clusters on upper sunlit boughs
    if (blossoms && blossomCols.length >= 2) {
        for (let i = 0; i < stamps.length; i += 2) {
            const st = stamps[i];
            if (st.lightDot < -0.05) continue;
            const bx = Math.round(cx + st.px + (st.flip ? -1 : 1));
            const by = Math.round(cy + st.py - 1);
            rectFn(bx - 1, by + 1, 3, 1, ramp[0]);
            rectFn(bx - 1, by, 3, 1, blossomCols[0]);
            rectFn(bx, by - 1, 2, 1, blossomCols[1] || blossomCols[0]);
            if (i % 4 === 0 && blossomCols[2]) rectFn(bx, by, 1, 1, blossomCols[2]);
        }
    }
}

/** Paint a clean chiseled Kingdom-style rock cliff or boulder (bold quantized facets, zero noisy salt-and-pepper grain). */
export function paintNormalLitRock(rectFn, {
    xMin,
    xMax,
    yTop,
    yBottom,
    maskFn,
    ramp,
    lightX = -0.58,
    lightY = -0.56,
    lightZ = 0.59,
    scaleX = 0.085,
    scaleY = 0.095,
    ridgeWeight = 0.48,
    curvatureStrength = 0.52,
    seed = 0,
}) {
    if (!ramp || ramp.length < 3) return;
    const maxIdx = ramp.length - 1;
    const startY = Math.round(yTop);
    const endY = Math.round(yBottom);
    const minX = Math.round(xMin);
    const maxX = Math.round(xMax);

    const sampleH = (x, y) => {
        // Snap sampling slightly so stone forms broad angular Kingdom-style facets instead of per-pixel fuzz
        const qx = Math.floor(x * 0.5) * 2;
        const qy = Math.floor(y * 0.5) * 2;
        const sx = (qx + seed * 17) * scaleX;
        const sy = (qy + seed * 11) * scaleY;
        return fbm2(sx, sy) * (1 - ridgeWeight) + ridgeNoise2(sx * 1.15, sy * 0.90) * ridgeWeight;
    };

    for (let y = startY; y <= endY; y++) {
        const bounds = maskFn ? maskFn(y) : { left: minX, right: maxX };
        if (!bounds || bounds.right < bounds.left) continue;
        const left = Math.max(minX, Math.round(bounds.left));
        const right = Math.min(maxX, Math.round(bounds.right));
        const midX = (left + right) * 0.5;
        const halfSpan = Math.max(1, (right - left) * 0.5);

        let runCol = null;
        let runStart = left;
        let runLen = 0;

        for (let x = left; x <= right; x++) {
            const customCol = bounds.overrideFn ? bounds.overrideFn(x, y) : null;
            if (customCol === 'transparent' || customCol === 'rgba(0,0,0,0)') {
                if (runLen > 0) {
                    rectFn(runStart, y, runLen, 1, runCol);
                    runLen = 0;
                    runCol = null;
                }
                continue;
            }
            let col = customCol;
            if (!col) {
                // Crisp 1px Kingdom-style sunlit rim on exposed left/upper rock edge
                if (x <= left + 1 && lightX < 0) {
                    col = ramp[Math.min(maxIdx, maxIdx - (x === left ? 0 : 1))];
                } else if (x >= right - 1 && lightX < 0) {
                    col = ramp[0];
                } else {
                    const h0 = sampleH(x, y);
                    const dhx = sampleH(x + 2, y) - h0;
                    const dhy = sampleH(x, y + 2) - h0;
                    const domeNx = ((x - midX) / halfSpan) * curvatureStrength;
                    let nx = -dhx * 2.6 + domeNx;
                    let ny = -dhy * 2.6 - 0.18;
                    let nz = 1.0;
                    const inv = 1 / Math.hypot(nx, ny, nz);
                    nx *= inv;
                    ny *= inv;
                    nz *= inv;

                    const dot = Math.max(0, nx * lightX + ny * lightY + nz * lightZ);
                    const idx = Math.max(0, Math.min(maxIdx - 1, Math.floor(dot * (maxIdx + 0.35))));
                    col = ramp[idx];
                }
            }

            if (col === runCol) {
                runLen++;
            } else {
                if (runLen > 0) rectFn(runStart, y, runLen, 1, runCol);
                runCol = col;
                runStart = x;
                runLen = 1;
            }
        }
        if (runLen > 0) rectFn(runStart, y, runLen, 1, runCol);
    }
}

/** Paint a Kingdom Two Crowns sculpted tree trunk: clean vertical bark strips + sharp directional rim light + clumped moss. */
export function paintSculptedTreeTrunk(rectFn, {
    topY,
    bottomY,
    centerFn,
    widthFn,
    barkRamp,
    mossRamp = null,
    lightSide = -1,
    canopyShadowRows = 10,
    seed = 0,
}) {
    if (!barkRamp || barkRamp.length < 3) return;
    const maxIdx = barkRamp.length - 1;
    const y0 = Math.round(topY);
    const y1 = Math.round(bottomY);

    for (let y = y0; y <= y1; y++) {
        const cx = centerFn(y);
        const w = Math.max(2, Math.round(widthFn(y)));
        const left = Math.round(cx - w * 0.5);
        const right = left + w - 1;
        const inCanopyShadow = y - y0 < canopyShadowRows;

        let runCol = null;
        let runStart = left;
        let runLen = 0;

        for (let x = left; x <= right; x++) {
            const rel = ((x - (left + right) * 0.5) / Math.max(1, w * 0.5)) * (-lightSide);
            // Smooth vertical bark channels (low Y frequency -> long clean vertical bark lines, zero noise confetti!)
            const strip = valueNoise2((x + seed * 7) * 0.55, (y + seed * 3) * 0.045);
            const mossPatch = mossRamp && mossRamp.length >= 4
                ? valueNoise2((x + seed * 19) * 0.22, (y + seed * 13) * 0.09)
                : 0;

            let col;
            if (inCanopyShadow && y - y0 < Math.floor(canopyShadowRows * 0.55)) {
                col = barkRamp[0];
            } else if (mossPatch > 0.72 && !inCanopyShadow && rel > -0.25 && x > left && x < right) {
                col = mossPatch > 0.80 ? mossRamp[3] : mossRamp[2];
            } else if ((lightSide < 0 && x === left) || (lightSide > 0 && x === right)) {
                // Crisp 1px Kingdom-style moonlight/sunlight rim along the lit trunk edge!
                col = inCanopyShadow ? barkRamp[Math.max(1, maxIdx - 2)] : barkRamp[maxIdx];
            } else if ((lightSide < 0 && x === right) || (lightSide > 0 && x === left)) {
                col = barkRamp[0];
            } else {
                const lit = Math.max(0, rel * 0.42 + 0.46 + (strip - 0.5) * 0.34 - (inCanopyShadow ? 0.22 : 0));
                const idx = Math.max(0, Math.min(maxIdx - 1, Math.floor(lit * maxIdx)));
                col = barkRamp[idx];
            }

            if (col === runCol) {
                runLen++;
            } else {
                if (runLen > 0) rectFn(runStart, y, runLen, 1, runCol);
                runCol = col;
                runStart = x;
                runLen = 1;
            }
        }
        if (runLen > 0) rectFn(runStart, y, runLen, 1, runCol);
    }
}

/** Paint wide, stratified Kingdom Two Crowns horizon clouds with flat undersides & crisp 1px sunlit rims. */
export function paintVolumetricCloud(rectFn, cx, cy, scale, isLightMode, _seed = 0) {
    const rim = isLightMode ? 'rgba(255, 255, 250, 0.95)' : 'rgba(203, 227, 250, 0.28)';
    const body = isLightMode ? 'rgba(232, 245, 255, 0.88)' : 'rgba(116, 138, 170, 0.22)';
    const base = isLightMode ? 'rgba(165, 208, 240, 0.78)' : 'rgba(40, 56, 84, 0.26)';

    const s = Math.max(0.75, scale);
    const lobes = [
        [-Math.round(15 * s), Math.round(1.5 * s), Math.round(3.6 * s)],
        [-Math.round(9 * s), Math.round(0.2 * s), Math.round(5.0 * s)],
        [-Math.round(2 * s), -Math.round(1.8 * s), Math.round(6.6 * s)],
        [Math.round(6 * s), -Math.round(0.8 * s), Math.round(5.4 * s)],
        [Math.round(13 * s), Math.round(1.2 * s), Math.round(3.8 * s)],
    ];
    const minX = cx - Math.round(21 * s);
    const maxX = cx + Math.round(21 * s);
    const minY = cy - Math.round(9 * s);
    const maxY = cy + Math.round(2.5 * s);

    const insideAt = (x, y) => {
        if (y > maxY) return false;
        for (let i = 0; i < lobes.length; i++) {
            const [ox, oy, r] = lobes[i];
            const dx = x - (cx + ox);
            const dy = y - (cy + oy);
            if (dx * dx + dy * dy <= r * r) return true;
        }
        return false;
    };

    for (let y = minY; y <= maxY; y++) {
        let runCol = null;
        let runStart = minX;
        let runLen = 0;

        for (let x = minX; x <= maxX; x++) {
            if (!insideAt(x, y)) {
                if (runLen > 0) {
                    rectFn(runStart, y, runLen, 1, runCol);
                    runLen = 0;
                    runCol = null;
                }
                continue;
            }
            const isTopRim = !insideAt(x, y - 1);
            const isFlatBase = y >= maxY - 1;
            const col = isTopRim ? rim : (isFlatBase ? base : body);
            if (col === runCol) {
                runLen++;
            } else {
                if (runLen > 0) rectFn(runStart, y, runLen, 1, runCol);
                runCol = col;
                runStart = x;
                runLen = 1;
            }
        }
        if (runLen > 0) rectFn(runStart, y, runLen, 1, runCol);
    }
}

/**
 * Kingdom Two Crowns mirror-water scanline reflection pass.
 * Automatically adapts to Wallpaper Engine HD/Ultra canvas scaling (1x/2x/3x)
 * and uses rectFn so 07-habitat-state's lastFillStyle cache never desyncs!
 */
export function renderWaterReflection(ctx, sourceImg, {
    horizonY,
    waterEndY,
    xStart = 0,
    xEnd = 0,
    sceneW = 0,
    sceneH = 0,
    rectFn = null,
    time = 0,
    tintColor = 'rgba(8, 47, 73, 0.54)',
    shimmerColor = 'rgba(186, 230, 253, 0.24)',
    waveAmp = 1.5,
    verticalCompress = 1.45,
}) {
    const wSpan = Math.round(xEnd - xStart);
    if (!ctx || !sourceImg || wSpan <= 2 || waterEndY <= horizonY) return;
    const hY = Math.round(horizonY);
    const endY = Math.round(waterEndY);
    const sx = Math.round(xStart);

    // Support 1x Web AND 2x/3x Wallpaper Engine staticEnvCache canvases seamlessly!
    const imgW = Number(sourceImg.width) || sceneW || wSpan;
    const imgH = Number(sourceImg.height) || sceneH || endY;
    const scaleX = sceneW > 0 ? imgW / sceneW : 1;
    const scaleY = sceneH > 0 ? imgH / sceneH : 1;

    for (let wy = hY; wy < endY; wy++) {
        const depth = wy - hY;
        const srcY = Math.max(0, Math.round(hY - 1 - depth * verticalCompress));
        const shift = Math.round(Math.sin(wy * 0.72 + time * 0.0042) * Math.min(3.5, waveAmp * (0.35 + depth * 0.07)));
        ctx.drawImage(
            sourceImg,
            Math.round(sx * scaleX),
            Math.round(srcY * scaleY),
            Math.max(1, Math.round(wSpan * scaleX)),
            Math.max(1, Math.round(scaleY)),
            sx + shift,
            wy,
            wSpan,
            1
        );
    }

    const paintRect = rectFn || ((rx, ry, rw, rh, col) => {
        ctx.fillStyle = col;
        ctx.fillRect(rx, ry, rw, rh);
    });
    paintRect(sx, hY, wSpan, endY - hY, tintColor);

    // Kingdom Two Crowns crisp shoreline highlight & shimmering horizontal water streaks
    paintRect(sx + 1, hY, Math.max(1, wSpan - 2), 1, shimmerColor);
    for (let wy = hY + 3; wy < endY - 1; wy += 4) {
        const streakW = Math.max(4, Math.round(wSpan * 0.22));
        const drift = Math.round(((wy * 19 + Math.sin(time * 0.002 + wy) * 9) % Math.max(1, wSpan - streakW)));
        paintRect(sx + Math.abs(drift), wy, streakW, 1, shimmerColor);
    }
}

/**
 * Reusable zero-GC 2D pixel scratchpad for rotated / spine-articulated creatures.
 * Eliminates forward-rotation moire holes and optionally adds a crisp 1px Selective Outline (sel-out).
 */
const GRID_MAX = 112;
const gridData = new Uint8Array(GRID_MAX * GRID_MAX);

export const RasterBuffer = {
    originX: 0,
    originY: 0,
    w: 0,
    h: 0,

    begin(minX, minY, width, height) {
        this.originX = Math.round(minX);
        this.originY = Math.round(minY);
        this.w = Math.max(1, Math.min(GRID_MAX, Math.round(width)));
        this.h = Math.max(1, Math.min(GRID_MAX, Math.round(height)));
        gridData.fill(0, 0, this.w * this.h);
    },

    plotWorld(wx, wy, colorIdx) {
        const lx = Math.round(wx) - this.originX;
        const ly = Math.round(wy) - this.originY;
        if (lx >= 0 && lx < this.w && ly >= 0 && ly < this.h) {
            gridData[ly * this.w + lx] = colorIdx;
        }
    },

    plotSpanWorld(wx, wy, spanW, spanH, colorIdx) {
        const x0 = Math.max(0, Math.round(wx) - this.originX);
        const y0 = Math.max(0, Math.round(wy) - this.originY);
        const x1 = Math.min(this.w - 1, Math.round(wx + spanW) - 1 - this.originX);
        const y1 = Math.min(this.h - 1, Math.round(wy + spanH) - 1 - this.originY);
        for (let y = y0; y <= y1; y++) {
            const rowOff = y * this.w;
            for (let x = x0; x <= x1; x++) {
                gridData[rowOff + x] = colorIdx;
            }
        }
    },

    /** Fill single-pixel moire pinholes caused by rotated geometry and optionally add 1px sel-out. */
    finalizeAndFlush(rectFn, palette, outlineIdx = 0, sealPinholes = true) {
        const w = this.w;
        const h = this.h;

        if (sealPinholes) {
            for (let y = 1; y < h - 1; y++) {
                const row = y * w;
                for (let x = 1; x < w - 1; x++) {
                    const idx = row + x;
                    if (gridData[idx] !== 0) continue;
                    const up = gridData[idx - w];
                    const down = gridData[idx + w];
                    const left = gridData[idx - 1];
                    const right = gridData[idx + 1];
                    if (up !== 0 && down !== 0 && (left !== 0 || right !== 0)) {
                        gridData[idx] = up;
                    } else if (left !== 0 && right !== 0 && (up !== 0 || down !== 0)) {
                        gridData[idx] = left;
                    }
                }
            }
        }

        if (outlineIdx > 0) {
            for (let y = 1; y < h - 1; y++) {
                const row = y * w;
                for (let x = 1; x < w - 1; x++) {
                    const idx = row + x;
                    if (gridData[idx] !== 0) continue;
                    const n1 = gridData[idx - w];
                    const n2 = gridData[idx + w];
                    const n3 = gridData[idx - 1];
                    const n4 = gridData[idx + 1];
                    if ((n1 > 0 && n1 < 250) || (n2 > 0 && n2 < 250) || (n3 > 0 && n3 < 250) || (n4 > 0 && n4 < 250)) {
                        gridData[idx] = 255;
                    }
                }
            }
        }

        for (let y = 0; y < h; y++) {
            const row = y * w;
            let runIdx = 0;
            let runStart = 0;
            let runLen = 0;
            for (let x = 0; x < w; x++) {
                const raw = gridData[row + x];
                const cIdx = raw === 255 ? outlineIdx : raw;
                if (cIdx === 0) {
                    if (runLen > 0) {
                        const col = palette[runIdx];
                        if (col) rectFn(this.originX + runStart, this.originY + y, runLen, 1, col);
                        runLen = 0;
                        runIdx = 0;
                    }
                    continue;
                }
                if (cIdx === runIdx) {
                    runLen++;
                } else {
                    if (runLen > 0) {
                        const col = palette[runIdx];
                        if (col) rectFn(this.originX + runStart, this.originY + y, runLen, 1, col);
                    }
                    runIdx = cIdx;
                    runStart = x;
                    runLen = 1;
                }
            }
            if (runLen > 0) {
                const col = palette[runIdx];
                if (col) rectFn(this.originX + runStart, this.originY + y, runLen, 1, col);
            }
        }
    },
};
