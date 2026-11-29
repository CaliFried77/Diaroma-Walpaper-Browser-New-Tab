#!/usr/bin/env node
/**
 * Zero-dependency PNG Sprite Sheet -> Palette-Indexed ES Module Compiler.
 * Usage:
 *   node scripts/compile-sprites.mjs <input.png> <output.js> [--frame-w=32] [--frame-h=32] [--name=MY_SPRITE]
 *
 * Allows artists to author pixel art frames in Aseprite, LibreSprite, or Piskel, export as RGBA PNG,
 * and compile directly into CORS-safe / file:// Wallpaper Engine compatible ES modules!
 */
import { readFile, writeFile } from 'node:fs/promises';
import { inflateSync } from 'node:zlib';
import { resolve } from 'node:path';

const CHAR_POOL = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ!#$%&*+-=?@^_~';

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

export function decodePngRgba(buffer) {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i++) {
    if (buffer[i] !== sig[i]) throw new Error('Invalid PNG signature.');
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks = [];
  let paletteBytes = null;
  let trnsBytes = null;

  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString('ascii');
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length;

    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      if (bitDepth !== 8) throw new Error('Only 8-bit PNG sprite sheets are supported (got ' + bitDepth + '-bit).');
      if (![2, 3, 6].includes(colorType)) throw new Error('Supported PNG color types: RGB(2), Indexed(3), RGBA(6).');
    } else if (type === 'PLTE') {
      paletteBytes = data;
    } else if (type === 'tRNS') {
      trnsBytes = data;
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }

  const raw = inflateSync(Buffer.concat(idatChunks));
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : 1;
  const stride = width * bpp;
  const unfiltered = new Uint8Array(height * stride);

  for (let y = 0; y < height; y++) {
    const filterType = raw[y * (stride + 1)];
    const rowIn = y * (stride + 1) + 1;
    const rowOut = y * stride;
    const prevOut = (y - 1) * stride;

    for (let x = 0; x < stride; x++) {
      const byte = raw[rowIn + x];
      const left = x >= bpp ? unfiltered[rowOut + x - bpp] : 0;
      const up = y > 0 ? unfiltered[prevOut + x] : 0;
      const upLeft = y > 0 && x >= bpp ? unfiltered[prevOut + x - bpp] : 0;

      if (filterType === 0) unfiltered[rowOut + x] = byte;
      else if (filterType === 1) unfiltered[rowOut + x] = (byte + left) & 255;
      else if (filterType === 2) unfiltered[rowOut + x] = (byte + up) & 255;
      else if (filterType === 3) unfiltered[rowOut + x] = (byte + ((left + up) >> 1)) & 255;
      else if (filterType === 4) unfiltered[rowOut + x] = (byte + paethPredictor(left, up, upLeft)) & 255;
      else throw new Error('Unsupported PNG scanline filter: ' + filterType);
    }
  }

  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    if (colorType === 6) {
      rgba[i * 4] = unfiltered[i * 4];
      rgba[i * 4 + 1] = unfiltered[i * 4 + 1];
      rgba[i * 4 + 2] = unfiltered[i * 4 + 2];
      rgba[i * 4 + 3] = unfiltered[i * 4 + 3];
    } else if (colorType === 2) {
      rgba[i * 4] = unfiltered[i * 3];
      rgba[i * 4 + 1] = unfiltered[i * 3 + 1];
      rgba[i * 4 + 2] = unfiltered[i * 3 + 2];
      rgba[i * 4 + 3] = 255;
    } else if (colorType === 3 && paletteBytes) {
      const idx = unfiltered[i];
      rgba[i * 4] = paletteBytes[idx * 3] || 0;
      rgba[i * 4 + 1] = paletteBytes[idx * 3 + 1] || 0;
      rgba[i * 4 + 2] = paletteBytes[idx * 3 + 2] || 0;
      rgba[i * 4 + 3] = trnsBytes && idx < trnsBytes.length ? trnsBytes[idx] : 255;
    }
  }

  return { width, height, rgba };
}

export function compileRgbaToIndexedFrames({ width, height, rgba, frameW = width, frameH = height }) {
  const palette = {};
  const colorToSymbol = new Map();
  let nextSym = 0;

  const cols = Math.max(1, Math.floor(width / frameW));
  const rows = Math.max(1, Math.floor(height / frameH));
  const frames = [];

  for (let fy = 0; fy < rows; fy++) {
    for (let fx = 0; fx < cols; fx++) {
      const matrix = [];
      for (let py = 0; py < frameH; py++) {
        let line = '';
        for (let px = 0; px < frameW; px++) {
          const idx = ((fy * frameH + py) * width + (fx * frameW + px)) * 4;
          const r = rgba[idx];
          const g = rgba[idx + 1];
          const b = rgba[idx + 2];
          const a = rgba[idx + 3];
          if (a < 24) {
            line += '.';
            continue;
          }
          const css = a >= 250
            ? '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')
            : `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(2)})`;
          let sym = colorToSymbol.get(css);
          if (!sym) {
            if (nextSym >= CHAR_POOL.length) {
              throw new Error('Sprite exceeds 76 unique colors; quantize palette in Aseprite first.');
            }
            sym = CHAR_POOL[nextSym++];
            colorToSymbol.set(css, sym);
            palette[sym] = css;
          }
          line += sym;
        }
        matrix.push(line);
      }
      frames.push(matrix);
    }
  }

  return { palette, frames, frameW, frameH };
}

if (import.meta.url === 'file://' + process.argv[1]?.replace(/\\/g, '/') || process.argv[1]?.endsWith('compile-sprites.mjs')) {
  const args = process.argv.slice(2);
  if (args.length >= 2) {
    const inputPath = resolve(args[0]);
    const outputPath = resolve(args[1]);
    const findOpt = (prefix, fallback) => {
      const hit = args.find((a) => a.startsWith(prefix));
      return hit ? hit.slice(prefix.length) : fallback;
    };
    const decoded = decodePngRgba(await readFile(inputPath));
    const frameW = Number(findOpt('--frame-w=', decoded.width)) || decoded.width;
    const frameH = Number(findOpt('--frame-h=', decoded.height)) || decoded.height;
    const exportName = findOpt('--name=', 'COMPILED_SPRITE');
    const compiled = compileRgbaToIndexedFrames({ ...decoded, frameW, frameH });

    const code = `/* Auto-generated by scripts/compile-sprites.mjs — file:// & CSP safe */\n` +
      `export const ${exportName} = Object.freeze({\n` +
      `  width: ${compiled.frameW},\n` +
      `  height: ${compiled.frameH},\n` +
      `  palette: ${JSON.stringify(compiled.palette, null, 2)},\n` +
      `  frames: ${JSON.stringify(compiled.frames, null, 2)},\n` +
      `});\n`;
    await writeFile(outputPath, code, 'utf8');
    console.log(`Compiled ${compiled.frames.length} frame(s) (${compiled.frameW}x${compiled.frameH}) -> ${outputPath}`);
  }
}
