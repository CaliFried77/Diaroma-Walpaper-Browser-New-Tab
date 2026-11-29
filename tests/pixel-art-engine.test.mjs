import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';

import { BIOME_RAMPS, getBiomeRamp } from '../js/pixel-palettes.js';
import {
  hash2i,
  fbm2,
  paintDitheredGradient,
  paintClusteredCanopy,
  paintNormalLitRock,
  paintSculptedTreeTrunk,
  renderWaterReflection,
  RasterBuffer,
} from '../js/pixel-shaders.js';
import { drawPixelSprite } from '../js/pixel-art-engine.js';
import * as AllSprites from '../js/pixel-sprites.js';
import { decodePngRgba, compileRgbaToIndexedFrames } from '../scripts/compile-sprites.mjs';

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let b = 0; b < 8; b++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodeTestRgbaPng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8-bit
  ihdr[9] = 6; // RGBA
  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter 0
    for (let x = 0; x < stride; x++) {
      raw[y * (stride + 1) + 1 + x] = rgba[y * stride + x];
    }
  }
  const idat = deflateSync(raw);
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

test('hue-shifted biome ramps exist for all 8 habitats in day and night modes', () => {
  const expectedBiomes = ['meadow', 'rainforest', 'wetland', 'botanical', 'betta', 'reef', 'koi', 'arctic'];
  for (const key of expectedBiomes) {
    assert.ok(BIOME_RAMPS[key], `Missing biome ramp: ${key}`);
    const day = getBiomeRamp(key, true);
    const night = getBiomeRamp(key, false);
    assert.ok(Array.isArray(day.sky) && day.sky.length >= 3, `${key} day sky ramp invalid`);
    assert.ok(Array.isArray(night.sky) && night.sky.length >= 3, `${key} night sky ramp invalid`);
    assert.notDeepEqual(day.sky, night.sky, `${key} day and night ramps must differ`);
  }
});

test('pixel shaders batch finite RLE spans and skip transparent rock mask pixels', () => {
  const spans = [];
  const rectFn = (x, y, w, h, col) => {
    assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(w) && Number.isFinite(h));
    assert.notEqual(col, 'transparent');
    assert.notEqual(col, 'rgba(0,0,0,0)');
    spans.push({ x, y, w, h, col });
  };

  const mockCtx = {
    fillStyle: '',
    fillRect(x, y, w, h) {
      rectFn(x, y, w, h, this.fillStyle);
    },
  };

  paintDitheredGradient(mockCtx, 0, 0, 24, 16, ['#0b1026', '#1e3a8a', '#38bdf8'], 0.9);
  assert.ok(spans.length > 16, 'Bayer dithered gradient should emit multi-tone scanline spans');

  const beforeCanopy = spans.length;
  paintClusteredCanopy(rectFn, 40, 30, 18, 10, getBiomeRamp('meadow', true).foliage, { blossoms: true });
  assert.ok(spans.length > beforeCanopy + 10, 'Clustered canopy should stamp organic leaf clusters');

  const beforeRock = spans.length;
  paintNormalLitRock(rectFn, {
    xMin: 10,
    xMax: 22,
    yTop: 10,
    yBottom: 18,
    ramp: getBiomeRamp('arctic', true).rock,
    maskFn: () => ({
      left: 10,
      right: 22,
      overrideFn: (x) => (x === 16 ? 'transparent' : null),
    }),
  });
  assert.ok(spans.length > beforeRock, 'Normal-lit rock should emit shaded spans without transparent rects');

  const beforeTrunk = spans.length;
  paintSculptedTreeTrunk(rectFn, {
    topY: 10,
    bottomY: 26,
    centerFn: () => 30,
    widthFn: () => 8,
    barkRamp: getBiomeRamp('rainforest', true).bark,
    mossRamp: getBiomeRamp('rainforest', true).foliage,
  });
  assert.ok(spans.length > beforeTrunk, 'Sculpted tree trunk should emit cylindrical bark spans');
});

test('RasterBuffer seals rotated moire pinholes and adds 1px selective outline', () => {
  const palette = [null, '#090d16', '#ef4444', '#fde047'];
  RasterBuffer.begin(10, 10, 12, 12);
  // Create a 3x3 solid ring with a 1px pinhole at (15, 15)
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      RasterBuffer.plotWorld(15 + dx, 15 + dy, 2);
    }
  }

  const filled = new Map();
  RasterBuffer.finalizeAndFlush((x, y, w, h, col) => {
    for (let px = x; px < x + w; px++) {
      filled.set(`${px},${y}`, col);
    }
  }, palette, 1, true);

  assert.equal(filled.get('15,15'), '#ef4444', 'Center 1px pinhole should be sealed');
  assert.equal(filled.get('15,13'), '#090d16', 'Top exterior neighbor should receive 1px sel-out');
  assert.equal(filled.get('13,15'), '#090d16', 'Left exterior neighbor should receive 1px sel-out');
});

test('all sculpted pixel sprites have rectangular frames and render with rim-light', () => {
  const spriteEntries = Object.entries(AllSprites).filter(([name]) => name.startsWith('SPRITE_'));
  assert.ok(spriteEntries.length >= 12, 'Expected sculpted multi-frame sprite definitions');

  for (const [name, def] of spriteEntries) {
    assert.ok(def.id && def.w > 0 && def.frames, `${name} missing metadata`);
    for (const [pose, rows] of Object.entries(def.frames)) {
      assert.ok(rows.length > 0, `${name}.${pose} is empty`);
      for (const row of rows) {
        assert.equal(row.length, def.w, `${name}.${pose} row width (${row.length}) !== w (${def.w})`);
      }
    }
  }

  const rects = [];
  drawPixelSprite(
    null,
    (x, y, w, h, col) => rects.push({ x, y, w, h, col }),
    AllSprites.SPRITE_TOUCAN,
    'idle',
    50,
    60,
    {
      flipX: true,
      palette: {
        o: '#05070f', 0: '#0f172a', 1: '#1e293b', 2: '#334155',
        y: '#facc15', w: '#ffffff', g: '#f97316', a: '#f59e0b',
        r: '#ef4444', l: '#84cc16', c: '#38bdf8', k: '#020617', f: '#475569',
      },
      rimColor: '#5eead4',
      rimSide: 'top',
    }
  );
  assert.ok(rects.length > 10, 'drawPixelSprite fallback should emit RLE spans');
  assert.ok(rects.some((r) => r.col === '#5eead4'), 'Directional night rim-light should tint top edge');
});

test('PNG sprite compiler decodes RGBA sheets into palette-indexed frames', () => {
  // 4x2 sprite sheet = two 2x2 frames
  const rgba = new Uint8Array([
    // Row 0: [Red, Transparent | Blue, Blue]
    255, 0, 0, 255,   0, 0, 0, 0,     0, 128, 255, 255,  0, 128, 255, 255,
    // Row 1: [Red, Red         | Transparent, Blue]
    255, 0, 0, 255,   255, 0, 0, 255, 0, 0, 0, 0,        0, 128, 255, 255,
  ]);
  const pngBuf = encodeTestRgbaPng(4, 2, rgba);
  const decoded = decodePngRgba(pngBuf);
  assert.equal(decoded.width, 4);
  assert.equal(decoded.height, 2);

  const compiled = compileRgbaToIndexedFrames({ ...decoded, frameW: 2, frameH: 2 });
  assert.equal(compiled.frames.length, 2);
  assert.deepEqual(compiled.frames[0], ['0.', '00']);
  assert.deepEqual(compiled.frames[1], ['11', '.1']);
  assert.equal(compiled.palette['0'], '#ff0000');
  assert.equal(compiled.palette['1'], '#0080ff');
});

test('hash2i preserves 32-bit integer precision without barcode stripes and renderWaterReflection scales for HD Wallpaper Engine', () => {
  const uniqueHashes = new Set();
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const h = hash2i(x + 300, y + 200);
      assert.ok(h >= 0 && h <= 1, 'hash2i must stay in [0, 1]');
      uniqueHashes.add(h.toFixed(5));
      const n = fbm2(x * 0.17, y * 0.13);
      assert.ok(n >= 0 && n <= 1, 'fbm2 must stay bounded in [0, 1]');
    }
  }
  assert.ok(uniqueHashes.size > 240, `Expected uniform 2D spatial hash without float53 collisions, got ${uniqueHashes.size}/256`);

  const drawCalls = [];
  const rectCalls = [];
  renderWaterReflection(
    {
      drawImage(_img, sx, sy, sw, sh, dx, dy, dw, dh) {
        drawCalls.push({ sx, sy, sw, sh, dx, dy, dw, dh });
      },
    },
    { width: 900, height: 600 }, // 2x Wallpaper Engine HD staticEnvCache for 450x300 scene
    {
      horizonY: 200,
      waterEndY: 210,
      xStart: 100,
      xEnd: 200,
      sceneW: 450,
      sceneH: 300,
      rectFn: (x, y, w, h, col) => rectCalls.push({ x, y, w, h, col }),
      time: 1000,
    }
  );
  assert.equal(drawCalls.length, 10);
  assert.equal(drawCalls[0].sx, 200, '2x HD sourceImg X should scale by 2');
  assert.equal(drawCalls[0].sw, 200, '2x HD sourceImg width should scale by 2');
  assert.ok(rectCalls.length >= 2, 'Water tint and Kingdom shimmer streaks should route through rectFn');
});
