import { lsRaw, lsPut, lsGet, lsSet, esc } from './storage.js';
import { SVG_ICONS, isLightMode, setLightMode, closeAllPopovers } from './01-core-ui.js';
import { pw, ph, pRect, ctx, setSceneFill, frameChance, shootingStars, frameScale, HABITATS, currentHabitatIdx } from './07-habitat-state.js';
import { paintVolumetricCloud } from './pixel-shaders.js';
import { registerWeatherPreviewRenderer } from './services.js';
import {
    parseWeatherLocalTime,
    computeLiveSolarState,
    shouldRefreshWeather,
    WEATHER_SOLAR_TICK_MS,
} from './weather-solar.js';

/* WEATHER — Living Pixel Diorama
   Native ES module. Cross-file dependencies are declared with imports and exports. */
/* Live Weather Fetcher */
        let userCity = lsRaw('diorama_city') || 'İstanbul';
        const weatherTemp = document.getElementById('weatherTemp');
        const weatherCity = document.getElementById('weatherCity');
        const weatherSvgContainer = document.getElementById('weatherSvgContainer');
        const weatherDetailText = document.getElementById('weatherDetailText');
        const weatherUpdatedText = document.getElementById('weatherUpdatedText');
        const refreshWeatherBtn = document.getElementById('refreshWeatherBtn');
        const wxPillBtnEl = document.getElementById('weatherBtn');
        const wxPopoverPanelEl = document.getElementById('weatherPopover');
        const wxIsEn = () => typeof window !== 'undefined' && window.__weLang === 'en';
        const wxL = (tr, en) => (wxIsEn() ? en : tr);
        weatherSvgContainer.innerHTML = SVG_ICONS.weatherClear;

                /* ============================================================================
           WEATHER ENGINE: canlı veri, piksel ikonlar, sahne efektleri
           ============================================================================ */
        const WX = { ready: false, preview: null, live: null, data: null, airQuality: null, cloud: 0, rain: 0, snow: 0, fog: 0, thunder: false,
                     wind: 0, wx: 0, isDay: true, sunP: .5, moonP: .5, moonPhase: 0, key: '', w: 0, h: 0,
                     clouds: [], drops: [], flakes: [], stars: [], streaks: [], flash: 0, bolt: null, boltT: 120 };
        let wxFxEnabled = lsRaw('diorama_wxfx') !== 'off';
        let wxAutoTheme = lsRaw('diorama_wx_autotheme') === 'on';
        export const wxFxOn = () => WX.ready && wxFxEnabled;
        export function getLiveWeatherState() {
            const active = wxFxOn();
            return {
                active,
                cloud: active ? WX.cloud : 35,
                rain: active ? WX.rain : 0,
                snow: active ? WX.snow : 0,
                fog: active ? WX.fog : 0,
                thunder: active ? Boolean(WX.thunder) : false,
                wind: active ? WX.wind : 8,
                wx: active ? WX.wx : 0.2,
                flash: active ? WX.flash : 0,
            };
        }
        const clamp01 = (v) => Math.max(0, Math.min(1, v));

        const WX_TR = { 0: 'Açık', 1: 'Çoğunlukla açık', 2: 'Parçalı bulutlu', 3: 'Kapalı', 45: 'Sisli', 48: 'Kırağılı sis', 51: 'Hafif çise', 53: 'Çise', 55: 'Yoğun çise',
            56: 'Dondurucu çise', 57: 'Dondurucu çise', 61: 'Hafif yağmur', 63: 'Yağmur', 65: 'Şiddetli yağmur', 66: 'Dondurucu yağmur', 67: 'Dondurucu yağmur',
            71: 'Hafif kar', 73: 'Kar yağışı', 75: 'Yoğun kar', 77: 'Kar taneleri', 80: 'Hafif sağanak', 81: 'Sağanak', 82: 'Şiddetli sağanak',
            85: 'Hafif kar sağanağı', 86: 'Kar sağanağı', 95: 'Gök gürültülü fırtına', 96: 'Dolulu fırtına', 99: 'Şiddetli dolulu fırtına' };
        // ============================================================================
        // BÖLÜM BAŞI: HAVA DURUMU SINIFLANDIRMASI, İKONLAR VE AY EVRESİ
// API'den gelen hava kodları bu bölümde arayüz ve sahne profillerine çevrilir.
// ============================================================================

        function wxKind(c) {
            if (c <= 1) return 'clear'; if (c === 2) return 'partly'; if (c === 3) return 'cloud'; if (c === 45 || c === 48) return 'fog';
            if (c >= 95) return 'thunder'; if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'snow'; return 'rain';
        }
        function wxProfile(c, cloud) {
            const p = { cloud, rain: 0, snow: 0, fog: 0, thunder: false };
            if (c === 0) p.cloud = Math.min(cloud, 12); else if (c === 1) p.cloud = Math.min(cloud, 30);
            else if (c === 2) p.cloud = Math.max(35, Math.min(cloud, 70)); else if (c === 3) p.cloud = Math.max(cloud, 85);
            else if (c === 45 || c === 48) { p.fog = 1; p.cloud = Math.max(cloud, 55); }
            else if (c >= 51 && c <= 57) { p.rain = .3; p.cloud = Math.max(cloud, 70); }
            else if (c === 61 || c === 80) { p.rain = .5; p.cloud = Math.max(cloud, 80); }
            else if (c === 63 || c === 81 || c === 66) { p.rain = .75; p.cloud = Math.max(cloud, 90); }
            else if (c === 65 || c === 82 || c === 67) { p.rain = 1; p.cloud = 100; }
            else if ((c >= 71 && c <= 77) || c === 85 || c === 86) { p.snow = (c === 73 || c === 75 || c === 86) ? 1 : .5; p.cloud = Math.max(cloud, 75); }
            else if (c >= 95) { p.thunder = true; p.rain = c === 95 ? .8 : 1; p.cloud = 100; }
            return p;
        }

        /* ---- Piksel ikonlar (SVG, keskin kenarlı) ---- */
        const PX_PAL = { Y: '#fcd34d', O: '#f59e0b', W: '#f1f5f9', G: '#94a3b8', K: '#94a3b8', N: '#64748b', B: '#60a5fa', S: '#ffffff', L: '#fde047', M: '#fef08a' };
        const SPR = {
            sun: ['.....O.....', '.O...O...O.', '..O.YYY.O..', '...YYYYY...', 'O.YYYYYYY.O', 'OOYYYYYYYOO', 'O.YYYYYYY.O', '...YYYYY...', '..O.YYY.O..', '.O...O...O.', '.....O.....'],
            cloud: ['...WWW.....', '..WWWWW.WW.', '.WWWWWWWWWW', 'WWWWWWWWWWW', 'GGGGGGGGGGG'],
            rain: ['.B..B..B...', '..B..B..B..'], snow: ['.S..S..S...', '..S..S..S..'],
            bolt: ['....LL.....', '...LL......', '..LLLL.....', '....L......'], fog: ['WWWWWWWW...', '..WWWWWWWWW', 'WWWWWWW....'],
            moon: Array.from({ length: 11 }, (_, y) => Array.from({ length: 11 }, (_, x) => { const dx = x - 5, dy = y - 5; return dx * dx + dy * dy <= 25 && (dx - 2.5) ** 2 + (dy + 1.5) ** 2 > 18 ? 'M' : '.'; }).join(''))
        };
        const dark = (sp) => sp.map(r => r.replace(/W/g, 'K').replace(/G/g, 'N'));
        function pxIcon(kind, day = true, px = 28) {
            const body = day ? SPR.sun : SPR.moon, cd = dark(SPR.cloud);
            const L = { clear: [[body, 1, 0]], partly: [[body, 0, 0], [SPR.cloud, 2, 6]], cloud: [[SPR.cloud, 1, 3]], fog: [[SPR.cloud, 1, 1], [SPR.fog, 1, 6]],
                rain: [[cd, 1, 2], [SPR.rain, 1, 7]], snow: [[SPR.cloud, 1, 2], [SPR.snow, 1, 7]], thunder: [[cd, 1, 1], [SPR.bolt, 1, 6]] }[kind] || [];
            const W = 13, H = 12, g = Array.from({ length: H }, () => Array(W).fill('.'));
            L.forEach(([sp, ox, oy]) => sp.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.' && g[oy + y] && x + ox < W) g[oy + y][x + ox] = ch; })));
            let r = '';
            g.forEach((row, y) => { let x = 0; while (x < W) { const ch = row[x]; if (ch === '.') { x++; continue; } let e = x; while (e < W && row[e] === ch) e++; r += `<rect x="${x}" y="${y}" width="${e - x}" height="1" fill="${PX_PAL[ch]}"/>`; x = e; } });
            return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${px}" height="${Math.round(px * H / W)}" shape-rendering="crispEdges" aria-hidden="true">${r}</svg>`;
        }

        /* ---- Ay evresi ---- */
        function moonPhaseNow() { return (((Date.now() - Date.UTC(2000, 0, 6, 18, 14)) / 864e5) % 29.530588853 + 29.530588853) % 29.530588853 / 29.530588853; }
        function moonName(p) { return ['Yeni Ay', 'Hilal', 'İlk Dördün', 'Şişkin Ay', 'Dolunay', 'Şişkin Ay', 'Son Dördün', 'Hilal'][Math.round(p * 8) % 8]; }

        /* ---- Sahne durumu ---- */
        function wxApplyState(st) {
            const p = wxProfile(st.code, st.cloud);
            Object.assign(WX, p, { wind: st.wind, wx: -Math.sin(st.dir * Math.PI / 180) * Math.min(1, st.wind / 30), isDay: st.isDay, sunP: st.sunP, moonP: st.moonP, moonPhase: moonPhaseNow() });
        }
        const WX_PREVIEWS = [['clear', 'Açık', 0, 5], ['partly', 'Parçalı bulutlu', 2, 50], ['cloud', 'Kapalı', 3, 90], ['rain', 'Yağmur', 63, 85], ['thunder', 'Fırtına', 95, 100], ['snow', 'Kar', 73, 80], ['fog', 'Sis', 45, 60]];
        function setWxPreview(i) {
            WX.preview = i;
            if (i === null) { if (WX.live) wxApplyState(WX.live); }
            else { const [, , code, cloud] = WX_PREVIEWS[i]; wxApplyState({ code, cloud, wind: code >= 95 ? 30 : code === 63 ? 16 : 7, dir: 270, isDay: isLightMode, sunP: .45, moonP: .45 }); WX.ready = true; }
            renderWxPreviewButtons();
        }
        function renderWxPreviewButtons() {
            const box = document.getElementById('wxPreview');
            box.innerHTML = '';
            WX_PREVIEWS.forEach(([kind, label], i) => {
                const b = document.createElement('button');
                b.type = 'button';
                b.title = label;
                b.setAttribute('aria-label', label + ' önizlemesi');
                b.setAttribute('aria-pressed', WX.preview === i ? 'true' : 'false');
                b.className = 'wx-preview-button' + (WX.preview === i ? ' is-active' : '');
                b.innerHTML = pxIcon(kind, isLightMode, 28);
                b.addEventListener('click', () => setWxPreview(WX.preview === i ? null : i));
                box.appendChild(b);
            });
        }

        /* ---- Panel ---- */
        const DIRS = ['K', 'KD', 'D', 'GD', 'G', 'GB', 'B', 'KB'];
        const uvName = (u) => u < 3 ? 'Düşük' : u < 6 ? 'Orta' : u < 8 ? 'Yüksek' : u < 11 ? 'Çok yüksek' : 'Aşırı';
        const hhmm = (str) => str.slice(11, 16);

        function pixelMoonMarkup(phase) {
            const size = 9;
            const center = 4;
            const radius = 4.25;
            const normalizedPhase = ((phase % 8) + 8) % 8;
            const angle = normalizedPhase * Math.PI / 4;
            let tiles = '';

            for (let y = 0; y < size; y++) {
                const dy = y - center;
                const halfWidth = Math.sqrt(Math.max(0, radius * radius - dy * dy));
                for (let x = 0; x < size; x++) {
                    const dx = x - center;
                    if (dx * dx + dy * dy > radius * radius) continue;

                    const lit = normalizedPhase <= 4
                        ? dx >= Math.cos(angle) * halfWidth
                        : dx <= -Math.cos(angle) * halfWidth;
                    const edge = [
                        [0, -1], [1, 0], [0, 1], [-1, 0],
                    ].some(([ox, oy]) => {
                        const nx = dx + ox, ny = dy + oy;
                        return nx * nx + ny * ny > radius * radius;
                    });
                    const highlight = lit && (x <= 3 && y <= 3);
                    const color = edge ? '#817aa0'
                        : highlight ? '#fff0b8'
                            : lit ? '#f4d27c' : '#34445f';
                    tiles += `<rect x="${x * 3}" y="${y * 3}" width="3" height="3" fill="${color}"/>`;
                }
            }

            const sparkle = normalizedPhase === 0 || normalizedPhase === 4
                ? '<rect x="29" y="4" width="3" height="3" fill="#c4d8f5"/><rect x="3" y="28" width="2" height="2" fill="#a9c5ec"/>'
                : '<rect x="29" y="7" width="2" height="2" fill="#a9c5ec"/>';
            return `<svg class="wx-pixel-moon" viewBox="0 0 36 36" width="36" height="36" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${tiles}${sparkle}</svg>`;
        }
        function airQualityDescriptor(value) {
            if (value <= 20) return { label: 'İyi', tone: 'good', note: 'Hava koşulları elverişli' };
            if (value <= 40) return { label: 'Fena değil', tone: 'fair', note: 'Çoğu kişi için kabul edilebilir' };
            if (value <= 60) return { label: 'Orta', tone: 'moderate', note: 'Hassas kişiler dikkat etmeli' };
            if (value <= 80) return { label: 'Kötü', tone: 'poor', note: 'Açık hava etkinliğini azalt' };
            if (value <= 100) return { label: 'Çok kötü', tone: 'very-poor', note: 'Uzun süre dışarıda kalmamaya çalış' };
            return { label: 'Çok yüksek', tone: 'extreme', note: 'Açık havada geçirilen süreyi sınırla' };
        }

        function validAirQualityCurrent(current) {
            return !!(current && Number.isFinite(current.european_aqi)
                && Number.isFinite(current.pm2_5) && Number.isFinite(current.pm10));
        }

        // ============================================================================
        // BÖLÜM SONU: HAVA GÖRSELİ VE ÖNİZLEME YARDIMCILARI
        // BÖLÜM BAŞI: HAVA PANELİNİN HTML/ARIA GÖRÜNÜMÜ
// ============================================================================

        function renderWeatherPanel() {
            const d = WX.data, c = d.current, dy = d.daily, hr = d.hourly;
            const kind = wxKind(c.weather_code);
            const solar = WX.live || computeLiveSolarState(d, Date.now());
            const isDay = Boolean(solar.isDay);
            const dayIdx = Number.isInteger(solar.dayIdx) && dy.sunrise[solar.dayIdx] && dy.sunset[solar.dayIdx] ? solar.dayIdx : 0;
            document.getElementById('wxBigIcon').innerHTML = pxIcon(kind, isDay, 64);
            document.getElementById('wxBigTemp').textContent = `${Math.round(c.temperature_2m)}°`;
            document.getElementById('wxCondition').textContent = WX_TR[c.weather_code] || 'Bilinmiyor';
            document.getElementById('weatherDetailText').textContent = `Hissedilen ${Math.round(c.apparent_temperature)}° • En yüksek ${Math.round(dy.temperature_2m_max[0])}°, en düşük ${Math.round(dy.temperature_2m_min[0])}°`;

            const stat = (label, value, icon) => `
                <div class="wx-stat-card">
                    <span class="wx-stat-icon" aria-hidden="true">${icon}</span>
                    <span class="wx-stat-label">${label}</span>
                    <strong class="wx-stat-value">${esc(value)}</strong>
                </div>`;
            document.getElementById('wxStats').innerHTML = [
                stat('Nem', `%${Math.round(c.relative_humidity_2m)}`, '◌'),
                stat('Rüzgar', `${Math.round(c.wind_speed_10m)} km/sa ${DIRS[Math.round(c.wind_direction_10m / 45) % 8]}`, '↗'),
                stat('Yağış olasılığı', `%${dy.precipitation_probability_max[0] ?? 0}`, '⌁'),
                stat('Bulut örtüsü', `%${Math.round(c.cloud_cover)}`, '☁')
            ].join('');

            const uv = Math.max(0, Number(dy.uv_index_max[0]) || 0);
            const uvPct = Math.min(100, uv / 11 * 100);
            const phase = Math.round(moonPhaseNow() * 8) % 8;
            const live = WX.live;
            const skyPct = live ? Math.round(clamp01(live.isDay ? live.sunP : live.moonP) * 100) : 0;
            const dayState = isDay ? 'Güneş ufkun üzerinde' : 'Gece gökyüzü';
            document.getElementById('wxAstral').innerHTML = `
                <section class="wx-solar-card">
                    <div class="wx-solar-heading">
                        <span>GÜNÜN IŞIĞI</span>
                        <strong>${dayState}</strong>
                    </div>
                    <div class="wx-solar-track ${isDay ? 'is-day' : 'is-night'}" role="img" aria-label="Gün doğumu ${hhmm(dy.sunrise[dayIdx])}, gün batımı ${hhmm(dy.sunset[dayIdx])}">
                        <span class="wx-solar-glow" style="width:${skyPct}%"></span>
                        <span class="wx-solar-marker" style="left:${skyPct}%">${isDay ? '☀' : '☾'}</span>
                    </div>
                    <div class="wx-solar-times">
                        <span><i>↗</i><small>GÜN DOĞUMU</small><strong>${hhmm(dy.sunrise[dayIdx])}</strong></span>
                        <span><i>↘</i><small>GÜN BATIMI</small><strong>${hhmm(dy.sunset[dayIdx])}</strong></span>
                    </div>
                </section>
                <div class="wx-celestial-grid">
                    <section class="wx-uv-card">
                        <div class="wx-mini-heading"><span>UV ENDEKSİ</span><span>☀</span></div>
                        <div class="wx-mini-value"><strong>${Math.round(uv)}</strong><span>${uvName(uv)}</span></div>
                        <div class="wx-uv-track"><span style="width:${uvPct}%"></span></div>
                        <small>Günün en yüksek değeri</small>
                    </section>
                    <section class="wx-moon-card">
                        <div class="wx-mini-heading"><span>AY EVRESİ</span><span>GÖKYÜZÜ</span></div>
                        <div class="wx-moon-display"><span class="wx-moon-art">${pixelMoonMarkup(phase)}</span><strong>${moonName(moonPhaseNow())}</strong></div>
                        <small>Ay döngüsündeki bugünkü konum</small>
                    </section>
                </div>`;

            const airQuality = WX.airQuality;
            const airBox = document.getElementById('wxAirQuality');
            if (validAirQualityCurrent(airQuality)) {
                const quality = airQualityDescriptor(airQuality.european_aqi);
                airBox.innerHTML = `
                    <section class="wx-air-card is-${quality.tone}">
                        <div class="wx-air-main">
                            <div class="wx-air-symbol" aria-hidden="true">✺</div>
                            <div class="wx-air-copy">
                                <span>HAVA KALİTESİ · AVRUPA AQI</span>
                                <strong>${quality.label}</strong>
                                <small>${quality.note}</small>
                            </div>
                            <div class="wx-air-score"><strong>${Math.round(airQuality.european_aqi)}</strong><small>AQI</small></div>
                        </div>
                        <div class="wx-air-pollutants">
                            <span>PM2.5 <strong>${airQuality.pm2_5.toFixed(1)} <small>µg/m³</small></strong></span>
                            <span>PM10 <strong>${airQuality.pm10.toFixed(1)} <small>µg/m³</small></strong></span>
                        </div>
                        <p class="wx-air-disclaimer">CAMS model tahmini · bölgeye göre yaklaşık 11–45 km çözünürlük</p>
                    </section>`;
            } else {
                airBox.innerHTML = `
                    <section class="wx-air-card wx-air-unavailable">
                        <div class="wx-air-main">
                            <div class="wx-air-symbol" aria-hidden="true">✺</div>
                            <div class="wx-air-copy">
                                <span>HAVA KALİTESİ</span>
                                <strong>Veri bekleniyor</strong>
                                <small>Hava tahmini çalışmaya devam ediyor.</small>
                            </div>
                        </div>
                    </section>`;
            }

            const srH = +hhmm(dy.sunrise[dayIdx]).slice(0, 2), ssH = +hhmm(dy.sunset[dayIdx]).slice(0, 2);
            let i0 = solar.cityHourPrefix ? hr.time.indexOf(solar.cityHourPrefix) : -1;
            if (i0 < 0) i0 = hr.time.indexOf(c.time.slice(0, 13) + ':00');
            if (i0 < 0) i0 = 0;
            let hourlyMarkup = '';
            for (let i = i0; i < Math.min(i0 + 12, hr.time.length); i++) {
                const hour = +hr.time[i].slice(11, 13);
                const probability = hr.precipitation_probability[i] || 0;
                const label = i === i0 ? 'Şimdi' : `${String(hour).padStart(2, '0')}:00`;
                hourlyMarkup += `
                    <div class="wx-hour-card">
                        <span class="wx-hour-label">${label}</span>
                        ${pxIcon(wxKind(hr.weather_code[i]), hour >= srH && hour < ssH, 26)}
                        <strong>${Math.round(hr.temperature_2m[i])}°</strong>
                        <span class="wx-hour-rain ${probability >= 30 ? 'has-rain' : ''}">${probability >= 30 ? `%${probability}` : '—'}</span>
                    </div>`;
            }
            document.getElementById('wxHourly').innerHTML = hourlyMarkup;

            const low = Math.min(...dy.temperature_2m_min);
            const high = Math.max(...dy.temperature_2m_max);
            document.getElementById('wxDaily').innerHTML = dy.time.map((date, index) => {
                const name = index === 0 ? 'Bugün' : index === 1 ? 'Yarın'
                    : new Date(date + 'T12:00:00Z').toLocaleDateString('tr-TR', { weekday: 'short', timeZone: 'UTC' });
                const min = dy.temperature_2m_min[index];
                const max = dy.temperature_2m_max[index];
                const probability = dy.precipitation_probability_max[index] || 0;
                const left = ((min - low) / (high - low || 1) * 100).toFixed(1);
                const width = (Math.max(.08, (max - min) / (high - low || 1)) * 100).toFixed(1);
                return `
                    <div class="wx-daily-row">
                        <span class="wx-daily-name">${esc(name)}</span>
                        ${pxIcon(wxKind(dy.weather_code[index]), true, 22)}
                        <span class="wx-daily-rain ${probability >= 30 ? 'has-rain' : ''}">${probability >= 30 ? `%${probability}` : '—'}</span>
                        <span class="wx-daily-min">${Math.round(min)}°</span>
                        <span class="wx-daily-range"><i style="left:${left}%;width:${width}%"></i></span>
                        <strong class="wx-daily-max">${Math.round(max)}°</strong>
                    </div>`;
            }).join('');
        }

        // ============================================================================
        // BÖLÜM SONU: HAVA PANELİ GÖRÜNÜMÜ
        // BÖLÜM BAŞI: SERVİS YANITLARI, ÖNBELLEK VE HAVA VERİSİ İSTEKLERİ
// ============================================================================

        function validWeatherPayload(data) {
            if (!data || typeof data !== 'object' || !data.current || !data.daily || !data.hourly) return false;
            const c = data.current, dy = data.daily, hr = data.hourly;
            const finite = value => typeof value === 'number' && Number.isFinite(value);
            const currentNumbers = ['temperature_2m', 'apparent_temperature', 'relative_humidity_2m', 'weather_code', 'wind_speed_10m', 'wind_direction_10m', 'is_day', 'cloud_cover', 'precipitation'];
            if (!currentNumbers.every(key => finite(c[key])) || typeof c.time !== 'string' || !Number.isFinite(Date.parse(c.time))) return false;
            if (Number(c.relative_humidity_2m) < 0 || Number(c.relative_humidity_2m) > 100 || ![0, 1].includes(Number(c.is_day))) return false;
            const dailyArrays = ['time', 'weather_code', 'temperature_2m_max', 'temperature_2m_min', 'sunrise', 'sunset', 'uv_index_max', 'precipitation_probability_max'];
            if (!dailyArrays.every(key => Array.isArray(dy[key]) && dy[key].length >= 2 && dy[key].length <= 10)) return false;
            const dailyLength = dy.time.length;
            if (!dailyArrays.every(key => dy[key].length === dailyLength)) return false;
            if (!['weather_code', 'temperature_2m_max', 'temperature_2m_min', 'uv_index_max', 'precipitation_probability_max'].every(key => dy[key].every(finite))) return false;
            if (!dy.time.every(value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value))) return false;
            if (!dy.sunrise.every(value => typeof value === 'string' && Number.isFinite(Date.parse(value))) || !dy.sunset.every(value => typeof value === 'string' && Number.isFinite(Date.parse(value)))) return false;
            const hourlyArrays = ['time', 'temperature_2m', 'weather_code', 'precipitation_probability'];
            if (!hourlyArrays.every(key => Array.isArray(hr[key]) && hr[key].length > 0 && hr[key].length <= 240)) return false;
            const hourlyLength = hr.time.length;
            if (!hourlyArrays.every(key => hr[key].length === hourlyLength)) return false;
            if (!['temperature_2m', 'weather_code', 'precipitation_probability'].every(key => hr[key].every(finite))) return false;
            if (!hr.time.every(value => typeof value === 'string' && Number.isFinite(Date.parse(value)))) return false;
            return true;
        }

        let weatherRequestSeq = 0;
        let weatherController = null;
        let lastWeatherFetchedAt = 0;
        let lastWeatherAttemptAt = 0;
        let lastWeatherFailed = false;
        let consecutiveWeatherFailures = 0;
        let cachedWeatherCoords = null;
        let manualThemeOverrideForIsDay = null;
        const WEATHER_CACHE_KEY = 'diorama_weather_cache';

        function setRefreshWeatherBusy(busy) {
            if (!refreshWeatherBtn) return;
            refreshWeatherBtn.disabled = Boolean(busy);
            if (busy) refreshWeatherBtn.setAttribute('aria-busy', 'true');
            else refreshWeatherBtn.removeAttribute('aria-busy');
        }

        function enforceAutoThemeIfNeeded(isDay, forceThemeSync = false) {
            if (forceThemeSync) manualThemeOverrideForIsDay = null;
            if (wxAutoTheme && manualThemeOverrideForIsDay !== isDay && isLightMode !== isDay) {
                setLightMode(isDay);
                lsPut('diorama_theme', isDay ? 'light' : 'dark');
                renderWxPreviewButtons();
            }
        }

        function applyWeather(options = {}) {
            const d = WX.data; if (!validWeatherPayload(d)) return;
            const c = d.current;
            const solar = computeLiveSolarState(d, Date.now());
            const prevIsDay = WX.live ? Boolean(WX.live.isDay) : null;
            if (prevIsDay !== null && prevIsDay !== solar.isDay) {
                manualThemeOverrideForIsDay = null;
            }
            WX.live = {
                code: c.weather_code,
                cloud: c.cloud_cover,
                wind: c.wind_speed_10m,
                dir: c.wind_direction_10m,
                isDay: solar.isDay,
                sunP: solar.sunP,
                moonP: solar.moonP,
                dayIdx: solar.dayIdx,
                cityHourPrefix: solar.cityHourPrefix,
            };
            weatherTemp.textContent = `${Math.round(c.temperature_2m)}°C`;
            weatherSvgContainer.innerHTML = pxIcon(wxKind(c.weather_code), solar.isDay, 20);
            weatherSvgContainer.className = 'w-5 h-5 flex items-center justify-center';
            renderWeatherPanel();
            if (WX.preview === null) { wxApplyState(WX.live); WX.ready = true; }
            enforceAutoThemeIfNeeded(solar.isDay, Boolean(options.forceThemeSync));
            renderWxPreviewButtons();
        }

        function syncWeatherSolarAndTheme(options = {}) {
            if (!validWeatherPayload(WX.data)) return false;
            const solar = computeLiveSolarState(WX.data, Date.now());
            if (!WX.live) {
                applyWeather(options);
                return true;
            }
            const prev = WX.live;
            const isDayChanged = Boolean(prev.isDay) !== Boolean(solar.isDay);
            const dayIdxChanged = (prev.dayIdx ?? 0) !== solar.dayIdx;
            const hourChanged = (prev.cityHourPrefix || '') !== (solar.cityHourPrefix || '');
            const prevProg = prev.isDay ? prev.sunP : prev.moonP;
            const nextProg = solar.isDay ? solar.sunP : solar.moonP;
            const progDelta = Math.abs(nextProg - prevProg);

            if (isDayChanged) manualThemeOverrideForIsDay = null;
            WX.live = {
                ...prev,
                isDay: solar.isDay,
                sunP: solar.sunP,
                moonP: solar.moonP,
                dayIdx: solar.dayIdx,
                cityHourPrefix: solar.cityHourPrefix,
            };
            if (WX.preview === null && (isDayChanged || progDelta >= 0.004)) {
                wxApplyState(WX.live);
                WX.ready = true;
            }
            if (isDayChanged) {
                weatherSvgContainer.innerHTML = pxIcon(wxKind(WX.data.current.weather_code), solar.isDay, 20);
                renderWeatherPanel();
                renderWxPreviewButtons();
            } else if ((dayIdxChanged || hourChanged || progDelta >= 0.008) && wxPopoverPanelEl?.classList.contains('open')) {
                renderWeatherPanel();
            }
            enforceAutoThemeIfNeeded(solar.isDay, Boolean(options.forceThemeSync));
            return true;
        }

        function setWeatherStatus(message, tone = 'normal') {
            weatherUpdatedText.textContent = message;
            weatherUpdatedText.className = `text-[10px] mt-1 ${tone === 'error' ? 'text-amber-200' : 'text-white/45'}`;
        }

        function weatherCacheIsValid(cache) {
            const age = cache && Number.isFinite(cache.fetchedAt) ? Date.now() - cache.fetchedAt : Infinity;
            return !!(cache && typeof cache.city === 'string' && cache.city &&
                age >= 0 && age <= 72 * 60 * 60 * 1000 && validWeatherPayload(cache.data));
        }

        function restoreWeatherCache() {
            const cache = lsGet(WEATHER_CACHE_KEY, null);
            if (!weatherCacheIsValid(cache)) return false;
            WX.data = cache.data;
            WX.airQuality = validAirQualityCurrent(cache.airQuality) ? cache.airQuality : null;
            lastWeatherFetchedAt = cache.fetchedAt;
            cachedWeatherCoords = cache.coords && Number.isFinite(cache.coords.latitude) && Number.isFinite(cache.coords.longitude)
                ? cache.coords
                : null;
            weatherCity.textContent = cache.city;
            applyWeather({ forceThemeSync: true });
            const locale = wxIsEn() ? 'en-US' : 'tr-TR';
            const stamp = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(cache.fetchedAt));
            const age = Date.now() - cache.fetchedAt;
            setWeatherStatus(
                `${age > 6 * 60 * 60 * 1000 ? wxL('Eski önbellek', 'Stale cache') : wxL('Önbellek', 'Cached')} · ${stamp}`,
                age > 6 * 60 * 60 * 1000 ? 'error' : 'normal'
            );
            return true;
        }

        async function fetchWeather(city, options = {}) {
            const requestedCity = String(city || '').trim().slice(0, 80);
            if (!requestedCity) return false;
            const requestId = ++weatherRequestSeq;
            if (weatherController) weatherController.abort();
            const controller = new AbortController();
            weatherController = controller;
            let timedOut = false;
            const timeoutId = setTimeout(() => { timedOut = true; controller.abort(); }, 12000);
            const isCurrentRequest = () => requestId === weatherRequestSeq;

            lastWeatherAttemptAt = Date.now();
            setRefreshWeatherBusy(true);
            if (!options.silent) {
                setWeatherStatus(options.manual
                    ? wxL('Hava durumu güncelleniyor…', 'Refreshing weather…')
                    : wxL(`${requestedCity} aranıyor…`, `Searching ${requestedCity}…`));
            }
            try {
                if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('offline');

                let latitude;
                let longitude;
                let name = requestedCity;
                const canReuseCoords = Boolean(
                    cachedWeatherCoords
                    && typeof cachedWeatherCoords.city === 'string'
                    && cachedWeatherCoords.city.toLowerCase() === requestedCity.toLowerCase()
                    && Number.isFinite(cachedWeatherCoords.latitude)
                    && Number.isFinite(cachedWeatherCoords.longitude)
                );

                try {
                    const geoResponse = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(requestedCity)}&count=1&language=tr&format=json`, {
                        signal: controller.signal,
                        cache: 'no-store',
                        credentials: 'omit',
                        referrerPolicy: 'no-referrer'
                    });
                    if (!geoResponse.ok) throw new Error(`Konum servisi HTTP ${geoResponse.status}`);
                    const geo = await geoResponse.json();
                    if (!isCurrentRequest()) return false;
                    if (!geo || !Array.isArray(geo.results) || !geo.results.length) {
                        const currentCity = weatherCity.textContent;
                        setWeatherStatus(WX.data
                            ? wxL(`“${requestedCity}” bulunamadı · ${currentCity} gösterilmeye devam ediyor`, `“${requestedCity}” not found · keeping ${currentCity}`)
                            : wxL(`“${requestedCity}” için konum bulunamadı`, `Location not found for “${requestedCity}”`), 'error');
                        lastWeatherFailed = true;
                        consecutiveWeatherFailures += 1;
                        return false;
                    }

                    const place = geo.results.find(item => Number.isFinite(Number(item.latitude)) && Number.isFinite(Number(item.longitude)));
                    if (!place) throw new Error('Konum koordinatları geçersiz');
                    latitude = place.latitude;
                    longitude = place.longitude;
                    name = place.name || requestedCity;
                } catch (geoError) {
                    if (geoError?.name === 'AbortError' || !canReuseCoords) throw geoError;
                    latitude = cachedWeatherCoords.latitude;
                    longitude = cachedWeatherCoords.longitude;
                    name = cachedWeatherCoords.name || requestedCity;
                }

                const q = `latitude=${encodeURIComponent(latitude)}&longitude=${encodeURIComponent(longitude)}&timezone=auto&forecast_days=5` +
                    `&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m,is_day,cloud_cover,precipitation` +
                    `&hourly=temperature_2m,weather_code,precipitation_probability` +
                    `&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_probability_max`;
                const weatherResponse = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`, {
                    signal: controller.signal,
                    cache: 'no-store',
                    credentials: 'omit',
                    referrerPolicy: 'no-referrer'
                });
                if (!weatherResponse.ok) throw new Error(`Hava durumu servisi HTTP ${weatherResponse.status}`);
                const weatherData = await weatherResponse.json();
                if (!isCurrentRequest()) return false;
                if (!validWeatherPayload(weatherData)) throw new Error((weatherData && weatherData.reason) || 'Hava durumu verisi eksik veya geçersiz');

                lastWeatherFailed = false;
                consecutiveWeatherFailures = 0;
                const fetchedAt = Date.now();
                lastWeatherFetchedAt = fetchedAt;
                const resolvedCity = name || requestedCity;
                cachedWeatherCoords = { city: resolvedCity, latitude, longitude, name: resolvedCity };

                WX.data = weatherData;
                WX.airQuality = null;
                weatherCity.textContent = resolvedCity;
                applyWeather({ forceThemeSync: Boolean(options.manual || options.force) });
                userCity = resolvedCity;
                lsPut('diorama_city', userCity);
                lsSet(WEATHER_CACHE_KEY, { city: userCity, fetchedAt, data: WX.data, airQuality: WX.airQuality, coords: cachedWeatherCoords });
                const timeStr = new Date(fetchedAt).toLocaleTimeString(wxIsEn() ? 'en-US' : 'tr-TR', { hour: '2-digit', minute: '2-digit', hour12: false });
                setWeatherStatus(wxL(`Güncellendi ${timeStr}`, `Updated ${timeStr}`));
                void fetchAirQuality(latitude, longitude, requestId);
                return true;
            } catch (error) {
                if (!isCurrentRequest()) return false;
                lastWeatherFailed = true;
                consecutiveWeatherFailures += 1;
                const offline = (typeof navigator !== 'undefined' && navigator.onLine === false) || error.message === 'offline';
                const hasLastGoodData = !!WX.data;
                const message = offline
                    ? (hasLastGoodData ? wxL('Çevrimdışı · son başarılı veri gösteriliyor', 'Offline · showing last saved data') : wxL('Çevrimdışı · hava verisi henüz alınamadı', 'Offline · weather data unavailable'))
                    : timedOut
                        ? (hasLastGoodData ? wxL('Yanıt zaman aşımı · son başarılı veri gösteriliyor', 'Timed out · showing last saved data') : wxL('Yanıt zaman aşımına uğradı · veri alınamadı', 'Request timed out · data unavailable'))
                        : (hasLastGoodData ? wxL('Güncellenemedi · son başarılı veri gösteriliyor', 'Refresh failed · showing last saved data') : wxL('Hava verisi alınamadı · yeniden deneyebilirsin', 'Weather unavailable · please try again'));
                setWeatherStatus(message, 'error');
                if (!WX.data) {
                    weatherTemp.textContent = '--°C';
                    weatherDetailText.textContent = wxL('Hava durumu verisi şu anda alınamıyor', 'Weather forecast is currently unavailable');
                }
                return false;
            } finally {
                clearTimeout(timeoutId);
                if (isCurrentRequest()) {
                    weatherController = null;
                    setRefreshWeatherBusy(false);
                }
            }
        }

        async function fetchAirQuality(latitude, longitude, requestId) {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 6500);
            try {
                const params = new URLSearchParams({
                    latitude: String(latitude),
                    longitude: String(longitude),
                    timezone: 'auto',
                    current: 'european_aqi,pm2_5,pm10',
                });
                const response = await fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?${params}`, {
                    signal: controller.signal,
                    cache: 'no-store',
                    credentials: 'omit',
                    referrerPolicy: 'no-referrer',
                });
                if (!response.ok) throw new Error(`Hava kalitesi servisi HTTP ${response.status}`);
                const payload = await response.json();
                if (!validAirQualityCurrent(payload?.current) || requestId !== weatherRequestSeq) return false;
                WX.airQuality = payload.current;
                const cache = lsGet(WEATHER_CACHE_KEY, null);
                if (weatherCacheIsValid(cache) && cache.city === weatherCity.textContent) {
                    lsSet(WEATHER_CACHE_KEY, { ...cache, airQuality: WX.airQuality });
                }
                renderWeatherPanel();
                return true;
            } catch {
                if (requestId === weatherRequestSeq) {
                    WX.airQuality = null;
                    renderWeatherPanel();
                }
                return false;
            } finally {
                clearTimeout(timeoutId);
            }
        }

        function maybeRefreshWeather(reason = 'tick') {
            syncWeatherSolarAndTheme({ forceThemeSync: reason === 'manual' });
            const shouldFetch = shouldRefreshWeather({
                nowMs: Date.now(),
                lastFetchedAt: lastWeatherFetchedAt,
                lastAttemptAt: lastWeatherAttemptAt,
                lastFailed: lastWeatherFailed,
                consecutiveFailures: consecutiveWeatherFailures,
                hasData: validWeatherPayload(WX.data),
                reason,
                isHidden: typeof document !== 'undefined' ? Boolean(document.hidden) : false,
                isPaused: typeof window !== 'undefined' && window.__wePaused === true,
                isOnline: typeof navigator === 'undefined' ? true : navigator.onLine !== false,
                inFlight: Boolean(weatherController),
            });
            if (shouldFetch) {
                void fetchWeather(userCity, {
                    silent: reason !== 'manual',
                    manual: reason === 'manual',
                    force: reason === 'manual',
                });
            }
        }

        restoreWeatherCache();
        fetchWeather(userCity, { silent: true });

        if (refreshWeatherBtn) {
            refreshWeatherBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                maybeRefreshWeather('manual');
            });
        }
        if (wxPillBtnEl) {
            wxPillBtnEl.addEventListener('click', () => {
                if (wxPopoverPanelEl?.classList.contains('open')) {
                    maybeRefreshWeather('popover');
                }
            });
        }

        // Refresh on wake/focus/unpause and evaluate real-time solar state every 30s.
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) maybeRefreshWeather('wake');
        });
        window.addEventListener('focus', () => {
            maybeRefreshWeather('wake');
        });
        window.addEventListener('online', () => {
            maybeRefreshWeather('online');
        });
        window.addEventListener('offline', () => setWeatherStatus(wxL('Çevrimdışı · son başarılı veri korunuyor', 'Offline · showing last saved data'), 'error'));
        window.addEventListener('diorama:manual-theme-toggle', () => {
            if (wxAutoTheme && WX.live) manualThemeOverrideForIsDay = Boolean(WX.live.isDay);
        });
        setInterval(() => {
            maybeRefreshWeather('tick');
        }, WEATHER_SOLAR_TICK_MS);

        window.__weSyncWeatherOnWake = () => maybeRefreshWeather('wake');
        window.__weRefreshWeatherNow = () => maybeRefreshWeather('manual');
        window.__weSyncWeatherSolar = (forceThemeSync = false) => syncWeatherSolarAndTheme({ forceThemeSync });

        const fxBox = document.getElementById('wxFxToggle'), atBox = document.getElementById('wxAutoTheme');
        fxBox.checked = wxFxEnabled; atBox.checked = wxAutoTheme;
        fxBox.addEventListener('change', () => { wxFxEnabled = fxBox.checked; lsPut('diorama_wxfx', wxFxEnabled ? 'on' : 'off'); });
        atBox.addEventListener('change', () => {
            wxAutoTheme = atBox.checked;
            lsPut('diorama_wx_autotheme', wxAutoTheme ? 'on' : 'off');
            if (wxAutoTheme) {
                manualThemeOverrideForIsDay = null;
                if (!syncWeatherSolarAndTheme({ forceThemeSync: true })) {
                    void fetchWeather(userCity, { silent: true, force: true });
                }
            }
        });
        renderWxPreviewButtons();

        /* ---- Sahne parçacıkları ---- */
        // ============================================================================
        // BÖLÜM SONU: HAVA VERİSİ İSTEKLERİ VE ÖNBELLEK
        // BÖLÜM BAŞI: SAHNEDE GÜNEŞ, AY, BULUT VE HAVA EFEKTLERİ
// ============================================================================

        function ensureWx() {
            const key = `${Math.round(WX.cloud / 10)}|${WX.rain}|${WX.snow}|${WX.fog}`;
            if (WX.key === key && WX.w === pw && WX.h === ph) return;
            WX.key = key; WX.w = pw; WX.h = ph;
            const nC = WX.cloud < 8 ? 0 : Math.round(2 + WX.cloud / 100 * 7);
            WX.clouds = Array.from({ length: nC }, (_, i) => {
                const w = 26 + Math.random() * 40;
                return { x: Math.random() * (pw + 80) - 40, y: 6 + Math.random() * ph * .26, w, layer: i % 2, v: .05 + Math.random() * .09,
                    blobs: [{ dx: 0, dy: 4, w, h: 5 }, { dx: w * .15, dy: 1, w: w * .45, h: 5 }, { dx: w * .5, dy: -1, w: w * .35, h: 6 }, { dx: w * .25, dy: -2, w: w * .25, h: 4 }] };
            });
            WX.stars = Array.from({ length: 45 }, () => ({ x: Math.random() * pw, y: Math.random() * ph * .45, ph: Math.random() * 6.28 }));
            const spawn = (o, top) => Object.assign(o, { x: Math.random() * (pw + 40) - 20, y: top ? -5 - Math.random() * 30 : Math.random() * ph });
            WX.drops = Array.from({ length: Math.round(pw * .5 * WX.rain) }, () => { const d = spawn({ v: 2.2 + Math.random() * 1.6, l: 2 + Math.floor(Math.random() * 3), splash: 0 }, false); d.endY = ph * .55 + Math.random() * ph * .43; return d; });
            WX.flakes = Array.from({ length: Math.round(pw * .35 * WX.snow) }, () => spawn({ v: .25 + Math.random() * .35, ph: Math.random() * 6.28, s: Math.random() < .75 ? 1 : 2 }, false));
            WX.streaks = Array.from({ length: 7 }, () => ({ x: Math.random() * pw, y: Math.random() * ph * .7, l: 10 + Math.random() * 18, v: 2 + Math.random() * 2 }));
        }
        let sunSpriteCache = null;
        let moonSpriteCache = null;
        let moonSpritePhaseKey = -1;

        function getSunSprite() {
            if (sunSpriteCache) return sunSpriteCache;
            try {
                const off = document.createElement('canvas');
                off.width = 37;
                off.height = 37;
                const sctx = off.getContext('2d');
                if (!sctx) return null;
                for (let dy = -18; dy <= 18; dy++) for (let dx = -18; dx <= 18; dx++) {
                    const d2 = dx * dx + dy * dy;
                    let col = null;
                    if (d2 <= 36) col = '#fffef0';
                    else if (d2 <= 81) col = '#fde047';
                    else if (d2 <= 110) col = 'rgba(251, 191, 36, 0.55)';
                    else if (d2 <= 196) col = 'rgba(253, 224, 71, 0.16)';
                    else if (d2 <= 310) col = 'rgba(254, 243, 199, 0.06)';
                    if (col) {
                        sctx.fillStyle = col;
                        sctx.fillRect(18 + dx, 18 + dy, 1, 1);
                    }
                }
                sunSpriteCache = off;
            } catch {
                sunSpriteCache = null;
            }
            return sunSpriteCache;
        }

        function getMoonSprite(phase) {
            const key = Math.round(((phase % 1) + 1) % 1 * 32) % 32;
            if (moonSpriteCache && moonSpritePhaseKey === key) return moonSpriteCache;
            try {
                const off = document.createElement('canvas');
                off.width = 37;
                off.height = 37;
                const mctx = off.getContext('2d');
                if (!mctx) return null;
                const R = 11;
                const k = Math.cos((key / 32) * Math.PI * 2);
                // Soft Kingdom Two Crowns concentric moonlight halo rings
                for (let dy = -18; dy <= 18; dy++) for (let dx = -18; dx <= 18; dx++) {
                    const d2 = dx * dx + dy * dy;
                    if (d2 > R * R && d2 <= 210) {
                        mctx.fillStyle = 'rgba(224, 242, 254, 0.08)';
                        mctx.fillRect(18 + dx, 18 + dy, 1, 1);
                    } else if (d2 > 210 && d2 <= 320) {
                        mctx.fillStyle = 'rgba(186, 230, 253, 0.035)';
                        mctx.fillRect(18 + dx, 18 + dy, 1, 1);
                    }
                }
                // Sculpted lunar disc with lunar maria craters, earthshine dark side & crisp rim
                for (let dy = -R; dy <= R; dy++) {
                    const hw = Math.sqrt(R * R - dy * dy);
                    for (let dx = -Math.floor(hw); dx <= Math.floor(hw); dx++) {
                        const d2 = dx * dx + dy * dy;
                        const lit = (key / 32) < 0.5 ? dx >= k * hw : dx <= -k * hw;
                        if (!lit) {
                            mctx.fillStyle = d2 > (R - 1.2) * (R - 1.2) ? '#273654' : '#152038';
                        } else {
                            const inMare1 = (dx + 3) * (dx + 3) + (dy + 2) * (dy + 2) <= 9;
                            const inMare2 = (dx - 3) * (dx - 3) + (dy - 2) * (dy - 2) <= 6;
                            const inMare3 = (dx + 1) * (dx + 1) + (dy - 5) * (dy - 5) <= 4;
                            const isRim = d2 >= (R - 1.3) * (R - 1.3) && (dx + dy < 2);
                            mctx.fillStyle = isRim ? '#ffffff'
                                : (inMare1 || inMare2) ? '#cbd5e1'
                                    : inMare3 ? '#dde6f0'
                                        : '#fefce8';
                        }
                        mctx.fillRect(18 + dx, 18 + dy, 1, 1);
                    }
                }
                moonSpriteCache = off;
                moonSpritePhaseKey = key;
            } catch {
                moonSpriteCache = null;
            }
            return moonSpriteCache;
        }

        function drawSun(bx, by, time) {
            const sprite = getSunSprite();
            if (sprite) {
                ctx.drawImage(sprite, Math.round(bx) - 18, Math.round(by) - 18);
            } else {
                for (let dy = -14; dy <= 14; dy++) for (let dx = -14; dx <= 14; dx++) {
                    const d2 = dx * dx + dy * dy;
                    if (d2 <= 25) pRect(bx + dx, by + dy, 1, 1, '#fef9c3'); else if (d2 <= 64) pRect(bx + dx, by + dy, 1, 1, '#fde047');
                    else if (d2 <= 121) pRect(bx + dx, by + dy, 1, 1, 'rgba(253,224,71,.22)');
                }
            }
            setSceneFill('rgba(254,240,138,.75)');
            for (let k = 0; k < 8; k++) {
                const a = k * Math.PI / 4 + time * .0004, len = 3 + (Math.floor(time / 400 + k) % 2);
                for (let t = 13; t < 13 + len; t++) ctx.fillRect(Math.round(bx + Math.cos(a) * t), Math.round(by + Math.sin(a) * t), 1, 1);
            }
        }
        function drawMoon(bx, by, phase) {
            const sprite = getMoonSprite(phase);
            if (sprite) {
                ctx.drawImage(sprite, Math.round(bx) - 18, Math.round(by) - 18);
                return;
            }
            const R = 10, k = Math.cos(phase * Math.PI * 2);
            for (let dy = -R; dy <= R; dy++) {
                const hw = Math.sqrt(R * R - dy * dy);
                for (let dx = -Math.floor(hw); dx <= Math.floor(hw); dx++) {
                    const lit = phase < .5 ? dx >= k * hw : dx <= -k * hw;
                    pRect(bx + dx, by + dy, 1, 1, lit ? '#fefce8' : '#152038');
                }
            }
        }
        export function drawWxSky(time, skyOk, suppressClouds = false) {
            if (!wxFxOn()) return;
            ensureWx();
            const light = isLightMode, dim = clamp01(WX.cloud / 100);
            const wet = WX.rain > 0 || Boolean(WX.thunder);
            const isMeadowScene = HABITATS[currentHabitatIdx]?.sceneProfile === 'meadow';
            const isKoiScene = HABITATS[currentHabitatIdx]?.sceneProfile === 'koi-pond';
            const isBotanicalScene = HABITATS[currentHabitatIdx]?.sceneProfile === 'botanical';
            const isArcticScene = HABITATS[currentHabitatIdx]?.sceneProfile === 'arctic-tundra';
<<<<<<< HEAD
            const over = Math.max(WX.rain, WX.snow * .6, WX.thunder ? 1 : 0, WX.fog * .6, dim * .5);
            if (over > .05 && !isMeadowScene && !isKoiScene && !isBotanicalScene && !isArcticScene) { setSceneFill(light ? `rgba(100,116,139,${over * .28})` : `rgba(15,23,42,${over * .24})`); ctx.fillRect(0, 0, pw, ph); }
            if (!skyOk || isKoiScene) return;
=======
            const isWetlandScene = HABITATS[currentHabitatIdx]?.sceneProfile === 'wetland';
            const over = Math.max(WX.rain, WX.snow * .6, WX.thunder ? 1 : 0, WX.fog * .6, dim * .5);
            if (over > .05 && !isMeadowScene && !isKoiScene && !isBotanicalScene && !isArcticScene && !isWetlandScene) { setSceneFill(light ? `rgba(100,116,139,${over * .28})` : `rgba(15,23,42,${over * .24})`); ctx.fillRect(0, 0, pw, ph); }
            if (!skyOk) return;
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
            if (!light && dim < .88) {
                setSceneFill('#e2e8f0');
                WX.stars.forEach(st => { ctx.globalAlpha = Math.max(0, (.22 + .52 * Math.sin(time * .0025 + st.ph)) * (1 - dim * 0.8)); ctx.fillRect(Math.round(st.x), Math.round(st.y), 1, 1); });
                ctx.globalAlpha = 1;
                if (dim < .4 && frameChance(.002) && shootingStars.length === 0) shootingStars.push({ x: Math.random() * pw * .65, y: 12 + Math.random() * 40, vx: 2.6, vy: .9, life: 28 });
                for (let i = shootingStars.length - 1; i >= 0; i--) {
                    const st = shootingStars[i]; st.x += st.vx * frameScale; st.y += st.vy * frameScale; st.life -= frameScale;
                    for (let t = 0; t < 5; t++) pRect(st.x - st.vx * t * .6, st.y - st.vy * t * .6, 1, 1, `rgba(255,255,255,${(1 - t / 5) * .7})`);
                    if (st.life <= 0) shootingStars.splice(i, 1);
                }
            }
            const p = light ? (WX.isDay ? WX.sunP : .5) : (!WX.isDay ? WX.moonP : .5);
            const bx = Math.round(pw * (.14 + .72 * p)), by = Math.max(30, Math.round(ph * .32 - Math.sin(p * Math.PI) * ph * .20));
            ctx.globalAlpha = Math.max(0.55, 1 - dim * .38);
            if (light) drawSun(bx, by, time); else drawMoon(bx, by, WX.moonPhase);
            ctx.globalAlpha = 1;
            if (!suppressClouds) WX.clouds.forEach((c, cIdx) => {
<<<<<<< HEAD
                if (isMeadowScene || isBotanicalScene || isArcticScene) return;
=======
                if (isMeadowScene || isKoiScene || isBotanicalScene || isArcticScene || isWetlandScene) return;
>>>>>>> 760fc83 (Güncelleme: Tasarım Güncellemesi)
                c.x += c.v * (c.layer ? .6 : 1) * (1 + WX.wind / 20) * (WX.wx >= 0 ? 1 : -1) * frameScale;
                if (c.x > pw + 80) c.x = -c.w - 40; if (c.x < -c.w - 80) c.x = pw + 40;
                const y = Math.round(c.y + c.layer * 11);
                const scale = Math.max(0.85, Math.min(1.65, c.w / 32));
                const cacheTag = `${light ? 1 : 0}|${wet ? 1 : 0}`;
                if (c._cacheTag !== cacheTag) {
                    c._cacheTag = cacheTag;
                    c._sprite = null;
                    try {
                        const cw = Math.ceil(48 * scale);
                        const ch = Math.ceil(18 * scale);
                        const off = document.createElement('canvas');
                        off.width = cw;
                        off.height = ch;
                        const cctx = off.getContext('2d');
                        if (cctx) {
                            paintVolumetricCloud(
                                (rx, ry, rw, rh, fillCol) => {
                                    cctx.fillStyle = wet && light
                                        ? fillCol.replace('255, 255, 250', '196, 208, 224').replace('232, 245, 255', '148, 163, 184')
                                        : fillCol;
                                    cctx.fillRect(rx, ry, rw, rh);
                                },
                                Math.floor(cw * 0.5),
                                Math.floor(ch * 0.72),
                                scale,
                                light,
                                cIdx * 7
                            );
                            c._sprite = off;
                            c._ox = Math.floor(cw * 0.5);
                            c._oy = Math.floor(ch * 0.72);
                        }
                    } catch {
                        c._sprite = null;
                    }
                }
                if (c._sprite) {
                    ctx.drawImage(c._sprite, Math.round(c.x + c.w * 0.5) - c._ox, y - c._oy);
                } else {
                    paintVolumetricCloud(pRect, Math.round(c.x + c.w * 0.5), y + 4, scale, light, cIdx * 7);
                }
            });
        }
        export function drawWxFront(time) {
            if (!wxFxOn()) return;
            ensureWx();
            const sky = HABITATS[currentHabitatIdx].weatherSky === true, slant = WX.wx * 1.1 + .12;
            if (WX.fog > 0) for (let i = 0; i < 6; i++) {
                const by = ph * (.45 + i * .09), off = (time * .01 * (1 + i * .2)) % 120;
                for (let x = -120 + off; x < pw; x += 120) { pRect(x, by, 90, 5, 'rgba(226,232,240,.07)'); pRect(x + 30, by + 4, 70, 3, 'rgba(226,232,240,.05)'); }
            }
            if (sky && WX.rain > 0) WX.drops.forEach(d => {
                if (d.splash > 0) { d.splash = Math.max(0, d.splash - frameScale); pRect(d.x - 1, d.y, 1, 1, 'rgba(200,225,250,.5)'); pRect(d.x + 1, d.y, 1, 1, 'rgba(200,225,250,.5)'); pRect(d.x, d.y - 1, 1, 1, 'rgba(220,235,255,.6)');
                    if (d.splash <= 0) { d.x = Math.random() * (pw + 40) - 20; d.y = -5 - Math.random() * 30; } return; }
                d.y += d.v * (.9 + WX.rain * .3) * frameScale; d.x += slant * d.v * .5 * frameScale;
                for (let i = 0; i < d.l; i++) pRect(d.x - slant * .5 * i, d.y - i, 1, 1, `rgba(190,215,245,${.55 - i * .12})`);
                if (d.y >= d.endY) d.splash = 5;
            });
            if (sky && WX.snow > 0) WX.flakes.forEach(f => {
                f.y += f.v * frameScale; f.x += (Math.sin(time * .0015 + f.ph) * .25 + WX.wx * .35) * frameScale;
                if (f.y > ph) { f.y = -4; f.x = Math.random() * pw; }
                pRect(f.x, f.y, f.s, f.s, 'rgba(255,255,255,.88)');
            });
            if (sky && WX.wind > 22) WX.streaks.forEach(s => {
                s.x += s.v * (WX.wx >= 0 ? 1 : -1) * (WX.wind / 25) * frameScale; if (s.x > pw + 30) s.x = -30; if (s.x < -30) s.x = pw + 30;
                pRect(s.x, s.y, s.l, 1, 'rgba(255,255,255,.12)');
            });
            if (WX.thunder) {
                WX.boltT -= frameScale;
                if (WX.boltT <= 0) {
                    WX.boltT = 160 + Math.random() * 360; WX.flash = 1;
                    const pts = []; let x = pw * (.1 + Math.random() * .8);
                    for (let y = 0; y < ph * .62; y += 4) { x += (Math.random() - .5) * 7; pts.push([x, y]); }
                    WX.bolt = { pts, life: 7 };
                }
                if (WX.bolt && WX.bolt.life > 0) {
                    WX.bolt.pts.forEach(([x, y]) => { pRect(x - 1, y, 4, 4, 'rgba(255,255,255,.25)'); pRect(x, y, 2, 4, '#fef9c3'); });
                    WX.bolt.life = Math.max(0, WX.bolt.life - frameScale);
                }
                if (WX.flash > .02) { setSceneFill(`rgba(226,232,255,${WX.flash * .32})`); ctx.fillRect(0, 0, pw, ph); WX.flash *= Math.pow(.86, frameScale); }
            }
        }

        document.getElementById('weatherForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            const input = document.getElementById('cityInput');
            const val = input.value.trim().slice(0, 80);
            if (!val) return;
            const saved = await fetchWeather(val);
            if (saved) {
                input.value = '';
                closeAllPopovers(true);
            }
        });

        
registerWeatherPreviewRenderer(renderWxPreviewButtons);

// ============================================================================
        // BÖLÜM SONU: SAHNEDE HAVA EFEKTLERİ
// ============================================================================
