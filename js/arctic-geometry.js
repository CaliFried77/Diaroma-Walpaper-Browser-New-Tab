/* ARCTIC GEOMETRY — responsive snow platforms and fox navigation links.
   Pure scene geometry: dimensions are supplied by the caller; no DOM or canvas state is read here. */

// ============================================================================
// BÖLÜM BAŞI: KUTUP SAHNESİ PLATFORM KOORDİNATLARI
// Genişlik ve yükseklik parametreleri aktif piksel sahne boyutlarıdır.
// ============================================================================

export function getArcticLedges(width, height) {
    const cache = getArcticLedges._cache;
    if (cache && cache.width === width && cache.height === height) {
        return cache.ledges;
    }
    const ledges = [
        // 0: Main Snowy Riverbank Path above the half-frozen Arctic Fjord River!
        { id: 0, x1: Math.round(width * 0.06), x2: Math.round(width * 0.94), yFn: (x) => {
            const bankBase = Math.round(height * 0.785);
            const gentleWave = Math.sin(x * 0.024) * 1.4 + Math.cos(x * 0.062) * 0.6;
            return Math.round(bankBase - gentleWave);
        }},
        // 1: Left Lower Glacial Ledge
        { id: 1, x1: 6, x2: Math.round(width * 0.25), yFn: (x) => Math.round(height * 0.65 + Math.sin(x * 0.06) * 1.4) },
        // 2: Left Mid Polar Bear Overlook Ledge
        { id: 2, x1: Math.round(width * 0.19), x2: Math.round(width * 0.36), yFn: (x) => Math.round(height * 0.55 + Math.cos(x * 0.06) * 1.4) },
        // 3: Left High Pine Cliff Ledge
        { id: 3, x1: 8, x2: Math.round(width * 0.18), yFn: (x) => Math.round(height * 0.44 + Math.sin(x * 0.07) * 1.4) },
        // 4: Right Lower Glacial Ledge
        { id: 4, x1: Math.round(width * 0.75), x2: width - 6, yFn: (x) => Math.round(height * 0.65 + Math.cos(x * 0.06) * 1.4) },
        // 5: Right Mid Nordic Cabin Overlook Ledge
        { id: 5, x1: Math.round(width * 0.64), x2: Math.round(width * 0.81), yFn: (x) => Math.round(height * 0.54 + Math.sin(x * 0.06) * 1.4) },
        // 6: Right High Pine Ridge Ledge
        { id: 6, x1: Math.round(width * 0.82), x2: width - 8, yFn: (x) => Math.round(height * 0.43 + Math.cos(x * 0.07) * 1.4) }
    ];
    getArcticLedges._cache = { width, height, ledges };
    return ledges;
}



/** Return the first platform surface below a dropped fish/stimulus, or the snowy riverbank. */
export function getArcticLandingY(x, dropY, width, height) {
    const bankBase = Math.round(height * 0.785);
    const gentleWave = Math.sin(x * 0.024) * 1.4 + Math.cos(x * 0.062) * 0.6;
    const valleyGround = Math.round(bankBase - gentleWave);
    let landingY = valleyGround;

    for (const ledge of getArcticLedges(width, height).slice(1)) {
        if (x < ledge.x1 || x > ledge.x2) continue;
        const surfaceY = ledge.yFn(x);
        if (surfaceY >= dropY - 12 && surfaceY < landingY) landingY = surfaceY;
    }
    return landingY;
}

// ============================================================================
// BÖLÜM SONU: PLATFORM KOORDİNATLARI
// BÖLÜM BAŞI: TİLKİLERİN KULLANABİLECEĞİ PLATFORM BAĞLANTILARI
// Bağlantı grafiği hareket kodundan ayrı tutulur; her anahtar bir platform kimliğidir.
// ============================================================================

// Graph of which platforms a fox can realistically leap between
export const ARCTIC_LEDGE_LINKS = Object.freeze({
    0: [1, 2, 4, 5],
    1: [0, 2, 3],
    2: [0, 1, 3],
    3: [1, 2],
    4: [0, 5, 6],
    5: [0, 4, 6],
    6: [4, 5]
});

// ============================================================================
// BÖLÜM SONU: KUTUP PLATFORM GEOMETRİSİ VE BAĞLANTI GRAFİĞİ
// ============================================================================
