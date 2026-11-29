import test from 'node:test';
import assert from 'node:assert/strict';

class ClassList {
  values = new Set();
  add(...names) { names.forEach((n) => this.values.add(n)); }
  remove(...names) { names.forEach((n) => this.values.delete(n)); }
  contains(n) { return this.values.has(n); }
  toggle(n, force) {
    const on = force === undefined ? !this.values.has(n) : Boolean(force);
    on ? this.values.add(n) : this.values.delete(n);
    return on;
  }
}

let nonFiniteRects = 0;
const context2d = new Proxy({
  imageSmoothingEnabled: false,
  globalAlpha: 1,
  globalCompositeOperation: 'source-over',
  fillStyle: '#000',
  fillRect(x, y, w, h) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h)) {
      nonFiniteRects += 1;
    }
  },
  clearRect() {},
  drawImage() {},
  measureText: () => ({ width: 10 }),
  createLinearGradient: () => ({ addColorStop() {} }),
  createRadialGradient: () => ({ addColorStop() {} }),
}, {
  get: (o, k) => (k in o ? o[k] : () => {}),
  set: (o, k, v) => ((o[k] = v), true),
});

class FakeElement {
  constructor(tag = 'div') {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.dataset = {};
    this.style = new Proxy({ cursor: '' }, { get: (o, k) => o[k] ?? '', set: (o, k, v) => ((o[k] = v), true) });
    this.classList = new ClassList();
    this.attributes = {};
    this.listeners = new Map();
    this.value = '';
    this.textContent = '';
    this.innerHTML = '';
    this.width = 640;
    this.height = 360;
    this.files = [];
    this.parentElement = null;
    this.isConnected = true;
    this.checked = false;
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  removeEventListener() {}
  dispatch(type, event) {
    for (const fn of this.listeners.get(type) ?? []) {
      fn(event);
    }
  }
  appendChild(c) { this.children.push(c); c.parentElement = this; return c; }
  append(...cs) { cs.forEach((c) => this.appendChild(c)); }
  replaceChildren(...cs) { this.children = []; this.append(...cs); }
  remove() {}
  click() {}
  focus() {}
  blur() {}
  reset() {}
  setAttribute(k, v) { this.attributes[k] = String(v); }
  getAttribute(k) { return this.attributes[k] ?? null; }
  removeAttribute(k) { delete this.attributes[k]; }
  setCustomValidity() {}
  reportValidity() { return true; }
  contains() { return false; }
  closest() { return null; }
  querySelector() { return new FakeElement(); }
  querySelectorAll() { return []; }
  getBoundingClientRect() {
    return this.id === 'habitatCanvas'
      ? { left: 0, top: 0, right: 1920, bottom: 1080, width: 1920, height: 1080 }
      : { left: 0, top: 0, right: 100, bottom: 40, width: 100, height: 40 };
  }
  getClientRects() { return [{ width: 1, height: 1 }]; }
  getContext() { return context2d; }
  get className() { return [...this.classList.values].join(' '); }
  set className(v) { this.classList.values = new Set(String(v).split(/\s+/).filter(Boolean)); }
}

const elements = new Map();
const getElement = (id) => {
  if (!elements.has(id)) {
    const el = new FakeElement(id === 'habitatCanvas' ? 'canvas' : 'div');
    el.id = id;
    elements.set(id, el);
  }
  return elements.get(id);
};

const storage = new Map();
const media = { matches: false, addEventListener() {}, addListener() {} };
const windowMock = {
  innerWidth: 1920,
  innerHeight: 1080,
  devicePixelRatio: 1,
  __weArcticChristmas: true,
  addEventListener() {},
  removeEventListener() {},
  dispatchEvent() {},
  matchMedia: () => media,
  location: { reload() {} },
  confirm: () => true,
};
const documentMock = {
  body: getElement('body'),
  hidden: false,
  documentElement: new FakeElement('html'),
  getElementById: getElement,
  querySelectorAll: () => [],
  querySelector: () => new FakeElement(),
  createElement: (tag) => new FakeElement(tag),
  createDocumentFragment: () => new FakeElement('fragment'),
  addEventListener() {},
  removeEventListener() {},
};

Object.assign(globalThis, {
  document: documentMock,
  window: windowMock,
  localStorage: {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: (k) => storage.delete(k),
    key: (i) => [...storage.keys()][i] ?? null,
    get length() { return storage.size; },
  },
  requestAnimationFrame: () => 1,
  cancelAnimationFrame() {},
  matchMedia: () => media,
  fetch: () => new Promise(() => {}),
  setInterval: () => 1,
  clearInterval() {},
  setTimeout: () => 1,
  clearTimeout() {},
  URL: globalThis.URL,
  Blob: globalThis.Blob,
  CustomEvent: class CustomEvent {
    constructor(type, init = {}) {
      this.type = type;
      this.detail = init.detail;
    }
  },
});

const stateMod = await import('../js/07-habitat-state.js');
const sceneryMod = await import('../js/09-scenery.js');
const { drawWxFront } = await import('../js/03-weather.js');
await import('../js/habitat-interactions.js');
const wildlifeMod = await import('../js/habitat-ambient-wildlife.js');
const { initHabitat } = await import('../js/habitat-initializer.js');
const { getGroundY } = await import('../js/habitat-geometry.js');
const { getArcticLedges } = await import('../js/arctic-geometry.js');

const { HABITATS, PIXEL_SCALE, pw, ph, canvas, creatures, stimuli, setCurrentHabitatIndex } = stateMod;
const { drawHabitatEnvironment } = sceneryMod;
const { hasAmbientWildlifeAt, getAmbientReaction } = wildlifeMod;

test('clicking ambient wildlife triggers reaction without dropping food while open clicks still drop food across all 8 biomes', () => {
  nonFiniteRects = 0;

  const scenarios = [
    {
      id: 'bees',
      reactionId: 'meadow_bear',
      target: () => {
        const x = Math.max(Math.round(pw * 0.27), 146);
        const gy = getGroundY(x, 'meadow', pw, ph) + 1;
        return { x, y: gy - 18 };
      },
      open: { x: 340, y: 60 },
    },
    {
      id: 'betta',
      reactionId: 'betta_axolotl',
      target: () => {
        const x = Math.min(Math.round(pw * 0.69), pw - 142);
        return { x, y: ph - 26 };
      },
      open: { x: 320, y: 120 },
    },
    {
      id: 'dragonfly',
      reactionId: 'wetland_heron',
      target: () => ({ x: Math.max(Math.round(pw * 0.30), 146), y: ph - 34 }),
      open: { x: 380, y: 90 },
    },
    {
      id: 'butterfly',
      reactionId: 'botanical_cat',
      target: () => {
        const x = Math.min(Math.round(pw * 0.68), pw - 142);
        const gy = getGroundY(x, 'botanical', pw, ph) + 1;
        return { x, y: gy - 12 };
      },
      open: { x: 320, y: 70 },
    },
    {
      id: 'jellyfish',
      reactionId: 'reef_octopus',
      target: () => {
        const x = Math.max(Math.round(pw * 0.30), 146);
        const nx = x / Math.max(1, pw);
        const mound = nx < 0.26 ? Math.pow((0.26 - nx) / 0.26, 1.5) * 34 : 0;
        const gy = Math.round(getGroundY(x, 'reef', pw, ph) - mound) - 2;
        return { x, y: gy - 14 };
      },
      open: { x: 320, y: 100 },
    },
    {
      id: 'koi',
      reactionId: 'koi_loch_ness',
      target: () => ({
        x: Math.round(pw * 0.16) - 10,
        y: Math.round(ph * 0.46) + 8,
      }),
      open: { x: 240, y: 120 },
    },
    {
      id: 'rainforest',
      reactionId: 'rainforest_toucan',
      target: () => ({
        x: Math.floor(pw * 0.22) + 8,
        y: Math.floor(ph * 0.36) + 22 - 8,
      }),
      open: { x: 320, y: 90 },
    },
    {
      id: 'arctic-aurora',
      reactionId: 'arctic_bear',
      target: () => {
        const x = Math.max(Math.round(pw * 0.24), 146);
        const gy = getArcticLedges(pw, ph)[2].yFn(x) + 1;
        return { x, y: gy - 16 };
      },
      open: { x: 520, y: 38 },
    },
  ];

  for (const s of scenarios) {
    const idx = HABITATS.findIndex((h) => h.id === s.id);
    assert.ok(idx !== -1, `Habitat missing: ${s.id}`);
    setCurrentHabitatIndex(idx);
    stimuli.length = 0;

    // Render frame 1 to register live hitboxes for this biome
    drawHabitatEnvironment(1000);
    const hab = HABITATS[idx];
    const hit = s.target();

    assert.equal(
      hasAmbientWildlifeAt(hab.sceneProfile, hit.x, hit.y),
      true,
      `Expected hitbox coverage for ${s.reactionId} at (${hit.x}, ${hit.y})`,
    );

    canvas.dispatch('pointermove', { clientX: hit.x * PIXEL_SCALE, clientY: hit.y * PIXEL_SCALE });
    assert.equal(canvas.style.cursor, 'pointer', `Cursor should show pointer over ${s.reactionId}`);

    // Direct click on animal triggers reaction AND suppresses food/stimulus drop
    canvas.dispatch('pointerdown', { clientX: hit.x * PIXEL_SCALE, clientY: hit.y * PIXEL_SCALE });
    assert.equal(stimuli.length, 0, `Food stimulus must NOT spawn when clicking ${s.reactionId}`);

    drawHabitatEnvironment(1200);
    const activeReact = getAmbientReaction(s.reactionId, 1200);
    assert.ok(activeReact, `Expected active reaction for ${s.reactionId}`);

    // Advance cleanly through reaction trajectory and completion
    for (const t of [1700, 2600, 3800, 6200]) {
      drawHabitatEnvironment(t);
    }
    assert.equal(getAmbientReaction(s.reactionId, 6200), null, `Reaction should complete and reset for ${s.reactionId}`);

    // Clicking empty open habitat space STILL spawns food/stimuli normally
    canvas.dispatch('pointermove', { clientX: s.open.x * PIXEL_SCALE, clientY: s.open.y * PIXEL_SCALE });
    assert.equal(canvas.style.cursor, '', `Cursor should clear on empty space in ${s.id}`);

    canvas.dispatch('pointerdown', { clientX: s.open.x * PIXEL_SCALE, clientY: s.open.y * PIXEL_SCALE });
    assert.ok(stimuli.length > 0, `Open space click in ${s.id} should still drop food/stimulus`);
  }

  assert.equal(nonFiniteRects, 0, 'Zero non-finite pixel coordinates across all interactive reaction frames');
});

test('koi-pond Loch Ness patrols outer water perimeter without entering center search UI and terrapin reacts to mousedown', () => {
  const koiIdx = HABITATS.findIndex((h) => h.id === 'koi');
  setCurrentHabitatIndex(koiIdx);
  stimuli.length = 0;

  const startX = Math.round(pw * 0.16);
  const startY = Math.round(ph * 0.46);

  drawHabitatEnvironment(1000);
  assert.equal(hasAmbientWildlifeAt('koi-pond', startX - 10, startY + 8), true);

  // Test grounded shoreline Zen Terrapin accepts left-button mousedown fallback without dropping food
  const rockX = pw >= 400 ? Math.min(Math.round(pw * 0.75), pw - 152) : Math.round(pw * 0.75);
  const terrY = ph - 14;
  assert.equal(hasAmbientWildlifeAt('koi-pond', rockX, terrY), true, 'Shoreline terrapin hitbox should be active');
  canvas.dispatch('mousedown', { type: 'mousedown', button: 0, clientX: rockX * PIXEL_SCALE, clientY: terrY * PIXEL_SCALE });
  assert.equal(stimuli.length, 0, 'Clicking terrapin via mousedown must not drop fish pellets');
  drawHabitatEnvironment(1050);
  assert.ok(getAmbientReaction('koi_terrapin', 1050), 'Terrapin should start swim-loop reaction on click');

  const centerChecks = [
    { x: Math.round(pw * 0.36), y: Math.round(ph * 0.46) },
    { x: Math.round(pw * 0.50), y: Math.round(ph * 0.54) },
    { x: Math.round(pw * 0.63), y: Math.round(ph * 0.64) },
  ];

  for (let t = 1100; t <= 26000; t += 50) {
    drawHabitatEnvironment(t);
    for (const pt of centerChecks) {
      assert.equal(
        hasAmbientWildlifeAt('koi-pond', pt.x, pt.y),
        false,
        `Loch Ness must stay outside Center UI band (${pt.x}, ${pt.y}) at t=${t}`,
      );
    }
  }

  // After patrolling along the perimeter ring, spawn point in left-mid pond should no longer hold Loch Ness
  assert.equal(
    hasAmbientWildlifeAt('koi-pond', startX - 10, startY + 8),
    false,
    'Loch Ness serpent must travel away from its spawn point along the perimeter ring',
  );
});

test('all 8 habitats, flora, water reflections, and creatures render cleanly in both Day and Night modes', () => {
  nonFiniteRects = 0;
  const themeBtn = getElement('themeToggleBtn');

  for (let themePass = 0; themePass < 2; themePass++) {
    if (themePass === 1) {
      themeBtn.dispatch('click', {});
    }
    for (let i = 0; i < HABITATS.length; i++) {
      initHabitat(i);
      assert.ok(creatures.length > 0, `Expected spawned creatures in ${HABITATS[i].id}`);
      for (const t of [1000, 1450, 2900]) {
        drawHabitatEnvironment(t);
        for (const c of creatures) {
          c.update(t);
          c.draw(t);
        }
      }
    }
  }
  // Restore initial theme state
  themeBtn.dispatch('click', {});
  assert.equal(nonFiniteRects, 0, 'Zero non-finite pixel coordinates across all 8 biomes in Day & Night');
});

test('all 7 live weather conditions (including cloudy/rainy Yalova-like sky) render without ReferenceError across all 8 biomes', () => {
  nonFiniteRects = 0;
  const wxPreviewBox = getElement('wxPreview');
  // FakeElement.innerHTML = '' does not clear children, so always use the latest rendered 7 buttons
  const latestButtons = () => wxPreviewBox.children.slice(-7);
  assert.ok(wxPreviewBox.children.length >= 7, 'Expected all 7 weather preview buttons');
  const themeBtn = getElement('themeToggleBtn');

  for (let themePass = 0; themePass < 2; themePass++) {
    if (themePass === 1) themeBtn.dispatch('click', {});
    for (let wIdx = 0; wIdx < 7; wIdx++) {
      // Activate weather condition (clear, partly, cloud, rain, thunder, snow, fog)
      latestButtons()[wIdx].dispatch('click', {});
      for (let hIdx = 0; hIdx < HABITATS.length; hIdx++) {
        initHabitat(hIdx);
        drawHabitatEnvironment(2400 + wIdx * 300);
        drawWxFront(2400 + wIdx * 300);
      }
    }
  }
  // Clear active preview & restore initial theme
  const activeBtn = latestButtons().find((b) => b.getAttribute('aria-pressed') === 'true');
  if (activeBtn) activeBtn.dispatch('click', {});
  themeBtn.dispatch('click', {});
  assert.equal(nonFiniteRects, 0, 'Zero non-finite rects across all weather x biome x theme combinations');
});

test('meadow stag reacts to direct click with leaping animation without dropping nectar', () => {
  const idx = HABITATS.findIndex((h) => h.id === 'bees');
  setCurrentHabitatIndex(idx);
  initHabitat(idx);
  stimuli.length = 0;

  const baseTime = performance.now();
  drawHabitatEnvironment(baseTime);
  const stagX = Math.round(pw * 0.59);
  const stagY = getGroundY(stagX, 'meadow', pw, ph) - 18;
  assert.equal(hasAmbientWildlifeAt('meadow', stagX, stagY), true, 'Expected meadow_stag hitbox to be active');

  canvas.dispatch('pointerdown', { clientX: stagX * PIXEL_SCALE, clientY: stagY * PIXEL_SCALE });
  assert.equal(stimuli.length, 0, 'Clicking meadow stag must not drop nectar');
  drawHabitatEnvironment(baseTime + 250);
  assert.ok(getAmbientReaction('meadow_stag', baseTime + 250), 'Meadow stag should start leaping reaction on click');
});

test('botanical garden robin and hedgehog react to direct click without dropping floating blossoms', () => {
  nonFiniteRects = 0;
  const idx = HABITATS.findIndex((h) => h.id === 'butterfly');
  setCurrentHabitatIndex(idx);
  initHabitat(idx);
  stimuli.length = 0;

  const baseTime = performance.now();
  drawHabitatEnvironment(baseTime);

  const birdX = Math.max(Math.round(pw * 0.30), 146);
  const birdY = getGroundY(birdX, 'botanical', pw, ph) - 14;
  assert.equal(hasAmbientWildlifeAt('botanical', birdX, birdY), true, 'Expected botanical_robin hitbox to be active');
  canvas.dispatch('pointerdown', { clientX: birdX * PIXEL_SCALE, clientY: birdY * PIXEL_SCALE });
  assert.equal(stimuli.length, 0, 'Clicking garden robin must not spawn floating_blossom');
  drawHabitatEnvironment(baseTime + 250);
  assert.ok(getAmbientReaction('botanical_robin', baseTime + 250), 'Garden robin should start flutter reaction on click');

  const hMinX = Math.max(Math.round(pw * 0.36), birdX + 26);
  const hMaxX = Math.min(Math.round(pw * 0.58), Math.max(hMinX + 28, Math.min(Math.round(pw * 0.68), pw - 142) - 30));
  const hedgeX = Math.round((hMinX + hMaxX) * 0.5);
  const hedgeY = getGroundY(hedgeX, 'botanical', pw, ph) - 6;
  assert.equal(hasAmbientWildlifeAt('botanical', hedgeX, hedgeY), true, 'Expected botanical_hedgehog hitbox to be active');
  canvas.dispatch('pointerdown', { clientX: hedgeX * PIXEL_SCALE, clientY: hedgeY * PIXEL_SCALE });
  assert.equal(stimuli.length, 0, 'Clicking garden hedgehog must not spawn floating_blossom');
  drawHabitatEnvironment(baseTime + 450);
  assert.ok(getAmbientReaction('botanical_hedgehog', baseTime + 450), 'Garden hedgehog should start curl/peek reaction on click');
  assert.equal(nonFiniteRects, 0, 'Zero non-finite pixel coordinates across botanical wildlife interactions');
});

test('rainforest birds smoothly eat landed riverbank fruit and climb back without vertical teleporting', () => {
  const idx = HABITATS.findIndex((h) => h.id === 'rainforest');
  setCurrentHabitatIndex(idx);
  initHabitat(idx);
  stimuli.length = 0;

  const bird = creatures[0];
  assert.ok(bird, 'Expected rainforest bird instance');
  const groundY = getGroundY(160, 'rainforest', pw, ph);
  const fruit = {
    type: 'tropical_fruit',
    kind: 'banana',
    x: 160,
    y: groundY - 4,
    baseY: groundY - 4,
    vy: 0,
    landed: true,
    onWater: false,
    phase: 0,
    life: 400,
    claimedBy: null,
    beingEaten: false,
  };
  stimuli.push(fruit);

  // Place bird right above the fruit so it immediately enters eating -> finishes -> smoothly climbs!
  bird.state = 'flying';
  bird.x = 152;
  bird.y = fruit.y - 6;
  bird.vx = 0.2;
  bird.vy = 0.1;

  let maxDeltaY = 0;
  let sawEating = false;
  let sawPostEatClimb = false;
  for (let step = 0; step < 120; step++) {
    const prevY = bird.y;
    bird.update(1000 + step * 16.67);
    const deltaY = Math.abs(bird.y - prevY);
    if (deltaY > maxDeltaY) maxDeltaY = deltaY;
    if (bird.state === 'eating') sawEating = true;
    if (sawEating && bird.state === 'flying') sawPostEatClimb = true;
  }

  assert.equal(sawEating, true, 'Expected bird to eat riverbank fruit');
  assert.equal(sawPostEatClimb, true, 'Expected bird to transition smoothly back to flying');
  assert.ok(maxDeltaY < 4.5, `Bird must never teleport vertically while eating/climbing (maxDeltaY=${maxDeltaY.toFixed(2)})`);
});
