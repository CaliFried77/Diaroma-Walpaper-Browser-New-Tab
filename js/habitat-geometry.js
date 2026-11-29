/* HABITAT GEOMETRY — shared ground curves for all habitat scene profiles.
   Pure calculations: viewport dimensions are explicit parameters; no DOM or canvas access. */

// ============================================================================
// BÖLÜM BAŞI: HABİTAT ZEMİN EĞRİLERİ
// ============================================================================

export function getGroundY(x, profile, width, height) {
    const nx = x / Math.max(1, width);
    if (profile === 'meadow') {
        // Kingdom Two Crowns grounded woodland path above the thick earth embankment & mirror stream
        const bankBase = Math.round(height * 0.745);
        const gentleWave = Math.sin(x * 0.022) * 1.4 + Math.cos(x * 0.058) * 0.6;
        return Math.round(bankBase - gentleWave);
    }
    if (profile === 'rainforest') {
        // Grounded mossy rainforest riverbank above the full-width emerald mirror river & waterfall lagoon
        const bankBase = Math.round(height * 0.775);
        const gentleWave = Math.sin(x * 0.025) * 1.5 + Math.cos(x * 0.062) * 0.7;
        return Math.round(bankBase - gentleWave);
    }
    if (profile === 'wetland') {
        const bankFactor = Math.max(0, Math.abs(nx - 0.5) - 0.14) / 0.36;
        const bankLift = Math.pow(bankFactor, 1.35) * 26;
        return Math.round(height - 6 - bankLift - Math.sin(x * 0.04) * 2);
    }
    if (profile === 'botanical') {
        return Math.round(height * 0.805);
    }
    if (profile === 'reef') {
        const shelfLift = Math.pow(Math.abs(nx - 0.5) * 1.95, 1.5) * 22;
        return Math.round(height - 5 - shelfLift - Math.sin(x * 0.045) * 2.5 - Math.cos(x * 0.11) * 1.5);
    }
    if (profile === 'koi-pond') {
        const cornerBank = Math.max(0, Math.abs(nx - 0.48) - 0.24) / 0.28;
        return Math.round(height - 4 - Math.pow(cornerBank, 1.4) * 18 - Math.sin(x * 0.04) * 2);
    }
    if (profile === 'arctic-tundra') {
        // Snowy Nordic riverbank path above the full-width half-frozen Arctic fjord river!
        const bankBase = Math.round(height * 0.785);
        const gentleWave = Math.sin(x * 0.024) * 1.4 + Math.cos(x * 0.062) * 0.6;
        return Math.round(bankBase - gentleWave);
    }
    return height;
}

// ============================================================================
// BÖLÜM SONU: HABİTAT ZEMİN EĞRİLERİ
// ============================================================================
