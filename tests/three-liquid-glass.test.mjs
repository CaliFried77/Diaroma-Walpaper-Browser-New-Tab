import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from '../vendor/three-r187.mjs';
import {
  MAX_GLASS_RECTS,
  BIOME_HDR_PALETTES,
  getBiomeHdrPalette,
  FULLSCREEN_VERT_SRC,
  HDR_ENV_FRAG_SRC,
  OPTICAL_BLUR_FRAG_SRC,
  LIQUID_GLASS_FRAG_SRC,
} from '../js/three-liquid-glass.js';
import {
  getGpuEngineInfo,
  setGpuGlassRects,
  isGpuCompositorActive,
  disposeGpuCompositor,
} from '../js/pixel-gpu-engine.js';

test('self-hosted Three.js r187 bundle exports required WebGL2 classes without unsafe sinks', async () => {
  assert.equal(THREE.REVISION, '187');
  assert.equal(THREE.GLSL3, '300 es');
  for (const sym of [
    'WebGLRenderer',
    'WebGLRenderTarget',
    'RawShaderMaterial',
    'Scene',
    'OrthographicCamera',
    'PlaneGeometry',
    'Mesh',
    'CanvasTexture',
    'Vector2',
    'Vector3',
  ]) {
    assert.equal(typeof THREE[sym], 'function', `Missing Three.js export: ${sym}`);
  }
  const vendorSource = await readFile(new URL('../vendor/three-r187.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(vendorSource, /\beval\s*\(|new\s+Function\s*\(|document\.write\s*\(/);
  const licenseTxt = await readFile(new URL('../licenses/THREE-LICENSE.txt', import.meta.url), 'utf8');
  assert.match(licenseTxt, /MIT License/i);
  const notices = await readFile(new URL('../THIRD_PARTY_NOTICES.md', import.meta.url), 'utf8');
  assert.match(notices, /Three\.js/);
});

test('GLSL ES 3.00 Liquid Glass & HDR Environment shaders implement physical optical features', () => {
  assert.ok(MAX_GLASS_RECTS >= 32, 'Must support all floating widgets, focus HUD and popovers simultaneously');
  for (const src of [FULLSCREEN_VERT_SRC, HDR_ENV_FRAG_SRC, OPTICAL_BLUR_FRAG_SRC, LIQUID_GLASS_FRAG_SRC]) {
    assert.doesNotMatch(src, /^\s*#version\s+300\s+es/, 'RawShaderMaterial with glslVersion: THREE.GLSL3 prepends #version 300 es automatically');
    assert.match(src, /precision\s+highp\s+float;/);
  }
  // HDR environment radiance > 1.0 across all 8 biomes + default
  for (let id = 0; id <= 8; id++) {
    const day = getBiomeHdrPalette(id, true);
    const night = getBiomeHdrPalette(id, false);
    assert.ok(BIOME_HDR_PALETTES[id], `Missing HDR palette for biome profile ${id}`);
    assert.ok(Math.max(...day.sun) > 3.5, `Day sun radiance must be HDR (>3.5) for biome ${id}`);
    assert.ok(Math.max(...night.sun) > 1.8, `Night moon/lantern radiance must be HDR (>1.8) for biome ${id}`);
  }
  // Physical optical terms in LIQUID_GLASS_FRAG_SRC (zero metallic groove / zero heavy drop shadow!)
  for (const term of [
    'uPostTex',
    'uSoftTex',
    'uHdrEnvTex',
    'uGlassMotion',
    'refract(',
    '1.484',
    '1.500',
    '1.518',
    'sampleHdrEnvSoft',
    'acesHighlight',
    'ggxSpec',
    'fresnel',
    'fineRim',
    'clickWave',
  ]) {
    assert.ok(LIQUID_GLASS_FRAG_SRC.includes(term), `LIQUID_GLASS_FRAG_SRC missing optical term: ${term}`);
  }
  assert.equal(LIQUID_GLASS_FRAG_SRC.includes('tirRing'), false, 'Metallic dark inner groove must remain removed');
  assert.equal(LIQUID_GLASS_FRAG_SRC.includes('botArcGlow'), false, 'Bottom-stuck glare strip must remain removed');
  assert.equal(LIQUID_GLASS_FRAG_SRC.includes('dropShadow'), false, 'Heavy exterior drop shadow must remain removed');
});

test('GPU engine exposes Three.js WebGL2 diagnostics and degrades gracefully in headless Node', () => {
  assert.equal(isGpuCompositorActive(), false);
  const info = getGpuEngineInfo();
  assert.equal(info.engine, 'three-webgl2-glsl3');
  assert.equal(info.threeRevision, '187');
  assert.equal(info.glslVersion, '300 es');
  assert.equal(info.maxGlassRects, MAX_GLASS_RECTS);

  assert.doesNotThrow(() => {
    setGpuGlassRects([
      { cx: 120, cy: 40, hw: 60, hh: 18, radius: 18, bezelW: 11, hover: 0.75, kind: 0, press: 0.25, rippleAge: 0.15, rippleLocalX: 4, rippleLocalY: -2 },
    ], 1, 120, 40, 0.12, 0.9, 1.5, -0.5);
    assert.equal(getGpuEngineInfo().glassCount, 1);
    setGpuGlassRects([], 0);
    assert.equal(getGpuEngineInfo().glassCount, 0);
    disposeGpuCompositor();
  });
});

test('dual targets (dist/ and dist-wallpaper/) bundle Three.js cleanly with unified CSS glass overrides', async () => {
  const distHtml = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
  const distSw = await readFile(new URL('../dist/sw.js', import.meta.url), 'utf8');
  const distVendor = await readFile(new URL('../dist/vendor/three-r187.mjs', import.meta.url), 'utf8');
  const wpBundle = await readFile(new URL('../dist-wallpaper/js/wallpaper.bundle.js', import.meta.url), 'utf8');
  const baseCss = await readFile(new URL('../css/base.css', import.meta.url), 'utf8');
  const wpCss = await readFile(new URL('../wallpaper/wallpaper.css', import.meta.url), 'utf8');
  const studioCss = await readFile(new URL('../css/web-studio.css', import.meta.url), 'utf8');

  assert.match(distHtml, /rel="modulepreload" href="\.\/vendor\/three-r187\.mjs"/);
  assert.match(distSw, /\.\/vendor\/three-r187\.mjs/);
  assert.ok(distVendor.length > 100000);
  assert.match(wpBundle, /const THREE = \(function \(\) \{/);
  assert.match(wpBundle, /new THREE\.WebGLRenderer/);
  assert.match(wpBundle, /new THREE\.WebGLRenderTarget/);
  assert.match(wpBundle, /glslVersion:\s*THREE\.GLSL3/);

  for (const [name, css] of [['base.css', baseCss], ['wallpaper.css', wpCss], ['web-studio.css', studioCss]]) {
    assert.match(css, /body\.ag-webgl-liquid-active/, `${name} missing WebGL2 liquid glass active override`);
    assert.match(css, /\.focus-stage-shell/, `${name} missing .focus-stage-shell WebGL2 glass coverage`);
    assert.match(css, /\.popover-panel\.editorial-modal/, `${name} missing popover sheet WebGL2 glass coverage`);
  }
});
