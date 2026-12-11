import * as THREE from 'three';
import {
  RES, STORE_KEYS, CROPS, CATS, BUILD, ANIMALS, CRAFT, ITEM_VALUE,
  HOUSE_NAMES, HOUSE_COST, QUESTS, MILESTONES, RES_SOURCE, xpForLevel, RESEARCH, BARN_CAP, UNLOCK, WORK_ROLES,
  SEASONS, SEASON_WEATHER, ORDER_SLOTS, ORDER_REFRESH_SEC, DAILY_BONUS, FREE_SEEDS,
  MAINTENANCE_MODE, MAINTENANCE_MESSAGE, VERSION, OFFLINE_MAX_SEC, resName,
  AUTHOR, CHANGELOG,
} from './config.js';
import * as M from './models.js';
import {
  buildWorld, animateWorld, openZone, canBuild, addBlocker, removeBlocker, worldSnapshot, coastDist, ZONES,
  instanceRecord, hideProp, showProp, applySeason, setSnow, spaceFree, animalSpotOk, addFenceSegment, buildSiteProps, buildMeadow, clearGrassAt,
  applyRemovedSiteIds, removedSiteIds, siteRecordAt, removeSiteRecord, nearestSiteRecord, removePropNear, sproutTree,
} from './world.js';
import * as ui from './ui.js';
import { fillIcons, ICONS } from './icons.js';
import { initFx, floatText, burst, updateFx, project } from './fx.js';
import { sfx, setSound, startMusic, tickMusic } from './audio.js';
import { setHaptics, triggerHaptic } from './haptics.js';
import { initTelegram } from './telegram.js';

const SAVE_KEY = 'tikha-bukhta-v4';
// Trail tiles and fence segments the player removed, read from the save before
// the starter yard is drawn.
let pendingRemovedSite = [];

const MIN_PER_SEC = 0.6; // game minutes per second
const SAVE_EVERY = 8; // seconds between automatic saves
const OFFSET = new THREE.Vector3(20, 22, 20);
const SUN_OFFSET = new THREE.Vector3(-12, 24, 10);
const PITCH = Math.sin(Math.atan2(OFFSET.y, Math.hypot(OFFSET.x, OFFSET.z)));
const NAMES = ['Марта', 'Игнат', 'Лука', 'Вера', 'Тимка', 'Соня', 'Прохор', 'Ника'];
const ENERGY_COST = { tree: 1, stone: 2, harvest: 1, feed: 1, collect: 1, craft: 2, build: 3, zone: 8 };
const XP = { gather: 2, harvest: 5, craft: 6, product: 8, order: 15, build: 8, upgrade: 12, zone: 20 };

function freshState() {
  return {
    res: {
      wood: 30, stone: 0, planks: 0, wheat: 0, carrot: 0, pumpkin: 0, corn: 0,
      egg: 0, milk: 0, wool: 0, honey: 0, cheese: 0, cloth: 0, fish: 0, flour: 0, bread: 0, furniture: 0,
      coins: 50,
    },
    stats: {
      wood: 0, stone: 0, planks: 0, wheat: 0, carrot: 0, pumpkin: 0, corn: 0,
      egg: 0, milk: 0, wool: 0, honey: 0, cheese: 0, cloth: 0, fish: 0, flour: 0, bread: 0, furniture: 0,
      ordersDone: 0, upgrades: 0, ships: 0,
    },
    level: 1,
    milestones: [],
    xp: 0,
    house: 1,
    mood: 55,
    energy: 60,
    minutes: 8 * 60 + 25,
    quest: 0,
    zonesOpen: 1,
    buildings: [],
    animals: [],
    orders: [],
    removedDecor: [],
    research: { tools: 0, barn: 0, seeds: 0 },
    workers: [{ name: 'Марта', role: 'farmer', building: null }],
    ship: null,
    shipTimer: 90,
    gift: false,
    season: realSeason(),
    seasonT: 0,
    marketHot: 'wheat',
    marketHotTimer: 150,
    weather: { kind: 'clear', t: 70 },
    eventTimer: 150,
    settings: { sound: true, night: true, quality: 'auto', season: null, haptics: true },
    tutorial: 0,
    lastBonus: '',
    lastActiveAt: 0,
    daily: null,
    refreshAt: 0,
  };
}

let state = freshState();
let gameTime = 0;
let last = performance.now();
let saveTimer = 0;
let uiTimer = 0;
let minuteTimer = -1;
let hintShown = false;
let glowNight = -1;
let shadowTimer = 0;
let badgeTimer = 0;
// Where the camera and the sun stood when the shadow map was last drawn.
const shadowWatch = { x: 1e9, z: 1e9, yaw: 0, pitch: 0, lift: -1 };

// Camera and pointer state
const target = new THREE.Vector3(-2, 0, 0);
const goal = target.clone();
let zoom = 26;
const pointers = new Map();
let moved = false;
let pinchStart = 0;
let zoomStart = zoom;

// Build mode
let buildKind = 'plot_wheat';
let buildCat = 'farm';
let buildRot = 0;
let marker = null;
let hasMarker = false;
let pickedOption = false;
let yardMode = false; // "Участок": the panel closes and taps remove things
let moving = null; // the building being moved
let camYaw = Math.PI / 4;
let yawGoal = Math.PI / 4;
let camPitch = 0.66;
let pitchGoal = 0.66;
let twistStart = null;
let pitchStart = null;

// Scene
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// Shadows refresh a few times a second instead of on every frame.
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
// A touch above one: the leaf texture is near white, so the meadow keeps its
// bright sunny green instead of turning a shade flat.
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
// The background reads as open sea, never as a beige page strip.
scene.background = new THREE.Color('#8fd0e3');
// No fog by default: the sea plane is huge and must stay water to the horizon.
// The weather turns this one object on and off, so the frame allocates nothing.
const sceneFog = new THREE.Fog('#8fd0e3', 30, 120);
scene.fog = null;

const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 12000);

const hemi = new THREE.HemisphereLight('#fff3da', '#6f8a4e', 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#ffe1b4', 2.3);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 150 });
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.bias = -0.0008;
sun.shadow.radius = 2;
scene.add(sun, sun.target);
const fill = new THREE.DirectionalLight('#bcd7ff', 0.3);
fill.position.set(10, 12, -12);
scene.add(fill);

const DAY_SKY = new THREE.Color('#8fd0e3');
const DUSK_SKY = new THREE.Color('#e0895f');
const NIGHT_SKY = new THREE.Color('#2f3b55');
const DAY_SUN = new THREE.Color('#fff0cd');
const DUSK_SUN = new THREE.Color('#ffb98a');
// The sky light's bounce: warm by day, cool and dim at night.
const DAY_GROUND = new THREE.Color('#8f8a52');
const NIGHT_GROUND = new THREE.Color('#3f4a48');
// A season lays its own bounce on the ground: grass in spring, straw in autumn,
// snow in winter, so the same light never makes the island look the same.
const SEASON_BOUNCE = {
  spring: new THREE.Color('#93ac60'),
  summer: DAY_GROUND,
  autumn: new THREE.Color('#a3864a'),
  winter: new THREE.Color('#c8d4d0'),
};
// The hemisphere light's own colours: what comes from the sky and from the sun.
const DAY_LIGHT = new THREE.Color('#eef5ff');
const NIGHT_LIGHT = new THREE.Color('#6f7fa0');
const DUSK_LIGHT = new THREE.Color('#ffd9b0');
// Each season lays its own thin wash over the sky.
const SEASON_SKY = {
  spring: new THREE.Color('#a4e0ef'),
  summer: new THREE.Color('#8fd0e3'),
  autumn: new THREE.Color('#f3c9a0'),
  winter: new THREE.Color('#dae9f2'),
};

// Small helpers ----------------------------------------------------------

function res(key) {
  return state.res[key];
}
function levelDef(b) {
  return b.def.levels[b.level - 1];
}
function maxEnergy() {
  return 60 + 15 * popMax();
}
function popMax() {
  const cottages = state.buildings.filter((b) => b.id === 'cottage')
    .reduce((sum, b) => sum + levelDef(b).res, 0);
  return state.house + 1 + cottages;
}
function storageCapacity() {
  // 400 units before research and storages: enough for a farm that gathers wood,
  // stone, crops and the goods of its animals at the same time.
  return 400 + BARN_CAP[state.research.barn]
    + state.buildings.filter((b) => b.id === 'storage')
      .reduce((sum, b) => sum + levelDef(b).cap, 0);
}
function energyFactor() {
  return 1 - 0.15 * state.research.tools;
}
function yieldFactor() {
  return 1 + 0.08 * state.research.seeds;
}
function happyFactor() {
  return state.mood >= 80 ? 1.25 : state.mood < 30 ? 0.7 : 1;
}
function usedSpace() {
  return STORE_KEYS.reduce((sum, k) => sum + state.res[k], 0);
}
function moodMultiplier() {
  return 1 + state.mood / 200;
}
function canAfford(cost) {
  return Object.entries(cost).every(([k, v]) => state.res[k] >= v);
}
function costText(cost) {
  return Object.entries(cost).map(([k, v]) => `${v} ${resName(k, v)}`).join(', ');
}

// A farm level never locks the game: a blueprint or an animal above the level
// can still be taken at once, for half again the coins.
function earlyCost(cost, level) {
  if (!level || state.level >= level) return cost;
  const out = { ...cost };
  if (out.coins) out.coins = Math.round(out.coins * 1.5);
  else out.coins = Math.max(10, Math.round((cost.wood || 0) / 2));
  return out;
}
function spend(cost) {
  // Nothing may go below zero: an order is checked before it is paid.
  for (const [k, v] of Object.entries(cost)) state.res[k] = Math.max(0, (state.res[k] || 0) - v);
}

// The one place that decides whether every item of an order is in the barn.
function canFulfillOrder(items) {
  return Object.entries(items).every(([k, n]) => (state.res[k] || 0) >= n);
}

// The goods the farm can already make at its level: an order never asks for a
// product whose building is still locked, so it can always be completed.
function unlockedGoods() {
  const goods = new Set(['wood', 'stone']);
  for (const [id, def] of Object.entries(BUILD)) {
    if ((UNLOCK[id] || 1) > state.level) continue;
    if (def.crop) goods.add(def.crop);
    if (CRAFT[id]) Object.keys(CRAFT[id].outputs).forEach((k) => goods.add(k));
    if (def.animal) goods.add(ANIMALS[def.animal].product);
  }
  return [...goods].filter((k) => ITEM_VALUE[k]);
}
// The goods the farm can make right now: its own buildings are already there,
// and what lies in the barn can be handed over too, so an order for them never
// needs a new purchase first.
function producibleGoods() {
  const goods = new Set(['wood', 'stone']);
  for (const b of state.buildings) {
    if (b.def.crop) goods.add(b.def.crop);
    if (CRAFT[b.id]) Object.keys(CRAFT[b.id].outputs).forEach((k) => goods.add(k));
    if (b.def.animal) goods.add(ANIMALS[b.def.animal].product);
  }
  for (const k of STORE_KEYS) {
    if ((state.res[k] || 0) > 0) goods.add(k);
  }
  return [...goods].filter((k) => k !== 'coins' && ITEM_VALUE[k]);
}

// What an order or a ship may ask for: mostly what the farm makes now, and
// sometimes what it can unlock at its level, so a board never demands a product
// whose building is still out of reach.
function orderPool() {
  const now = producibleGoods();
  const all = unlockedGoods();
  if (!now.length) return all;
  return Math.random() < 0.75 ? now : all;
}

let overflowToastAt = 0;

// The farm is built from these: they are never sold off to make room, so a barn
// that is full can always be spent on a building.
const BUILD_MATERIALS = ['wood', 'stone', 'planks'];

// Makes room for n of a good by selling what the barn can spare: the cheapest
// goods first, and never the materials a farm is built from. Returns the coins.
function makeRoom(n, keep) {
  let coins = 0;
  const order = STORE_KEYS
    .filter((k) => k !== keep && !BUILD_MATERIALS.includes(k) && state.res[k] > 0)
    .sort((a, b) => (ITEM_VALUE[a] || 1) - (ITEM_VALUE[b] || 1));
  for (const k of order) {
    const free = storageCapacity() - usedSpace();
    if (free >= n) break;
    const take = Math.min(state.res[k], n - free);
    if (take <= 0) continue;
    state.res[k] -= take;
    coins += Math.round(take * (ITEM_VALUE[k] || 1));
  }
  return coins;
}

function addRes(key, n) {
  if (key === 'coins') {
    state.res.coins += n;
    return;
  }
  // A full barn must never stop the game. Room is made by selling the goods a
  // farm cannot build from, and wood, stone, planks and cut stone always fit, so
  // a tree that is felled brings wood the farm can build with.
  let coins = 0;
  const room = Math.max(0, storageCapacity() - usedSpace());
  if (n > room) coins += makeRoom(n - room, key);
  let got = Math.min(n, Math.max(0, storageCapacity() - usedSpace()));
  if (BUILD_MATERIALS.includes(key)) got = n;
  state.res[key] += got;
  const rest = n - got;
  let sold = 0;
  if (rest > 0) sold = Math.round(rest * (ITEM_VALUE[key] || 1));
  // the goods sold to make room and the ones that did not fit pay the same way
  coins += sold;
  if (coins > 0) state.res.coins += coins;
  if (coins > 0 && gameTime - overflowToastAt > 3) {
    overflowToastAt = gameTime;
    ui.toast(sold > 0
      ? `Склад полон: продано ${rest} × ${RES[key].name} за ${coins} монет`
      : `Склад полон: лишнее продано за ${coins} монет`);
    sfx('coin');
  }
}
function gain(key, n, pos) {
  addRes(key, n);
  state.stats[key] += n;
  // the daily tasks count what came into the barn
  if (key === 'wheat' || key === 'egg') bumpDaily(key, n);
  const p = pos || new THREE.Vector3(target.x, 0.8, target.z);
  floatText(p, `+${n} ${RES[key].name}`, '#fff6d8');
}
function payEnergy(n, pos) {
  const cost = n * energyFactor();
  if (state.energy < cost) {
    ui.toast('Нет энергии: отдохни у дома');
    sfx('error');
    return false;
  }
  state.energy -= cost;
  if (pos) floatText(pos, `-${n} энергии`, '#ffd0a0');
  return true;
}
function addXp(n, pos) {
  state.xp += n;
  let next = xpForLevel(state.level);
  while (state.xp >= next) {
    state.xp -= next;
    state.level++;
    const coins = 20 + state.level * 10;
    state.res.coins += coins;
    state.energy = maxEnergy();
    ui.toast(`Уровень фермы ${state.level}! +${coins} монет`);
    sfx('level');
    triggerHaptic('medium');
    floatText(pos || new THREE.Vector3(-5, 2, -1), `Уровень ${state.level}!`, '#ffe9a8');
    next = xpForLevel(state.level);
  }
}
function countKind(prefix) {
  return state.buildings.filter((b) => b.id.startsWith(prefix)).length;
}
function growthBonus() {
  const green = state.buildings.filter((b) => b.id === 'greenhouse')
    .reduce((sum, b) => sum + levelDef(b).bonus, 0);
  const wells = state.buildings.filter((b) => b.def.growth)
    .reduce((sum, b) => sum + levelDef(b).bonus, 0);
  return 1 + green + wells;
}
function happinessFromDecor() {
  return state.buildings.reduce((sum, b) => sum + (b.def.levels[b.level - 1].mood || 0), 0);
}

// Buildings --------------------------------------------------------------

function meshFor(id, level) {
  if (id.startsWith('plot')) return M.createPlot(level);
  switch (id) {
    case 'greenhouse': return M.createGreenhouse(level);
    case 'coop': return M.createCoop(level);
    case 'pen': return M.createPen(level);
    case 'barn': return M.createBarn(level);
    case 'sawmill': return M.createSawmill(level);
    case 'quarry': return M.createQuarry(level);
    case 'mill': return M.createMill(level);
    case 'well': return M.createWell(level);
    case 'apiary': return M.createApiary(level);
    case 'dairy': return M.createDairy(level);
    case 'weaver': return M.createWeaver(level);
    case 'fishpier': return M.createFishpier(level);
    case 'dock': return M.createDock(level);
    case 'bakery': return M.createBakery(level);
    case 'workshop': return M.createWorkshop(level);
    case 'storage': return M.createStorage(level);
    case 'market': return M.createMarket(level);
    case 'cottage': return M.createCottage(level);
    case 'plaza': return M.createPlaza(level);
    case 'lantern': return M.createLantern(level);
    case 'fence': return M.createFenceRail(1.5);
    case 'campfire': return M.createCampfire();
    case 'flowerpot': return M.createFlowerPot(level);
    case 'bench': return M.createBench(level);
    case 'scarecrow': return M.createScarecrow(level);
    case 'haybale': return M.createHaybale(level);
    default: return new THREE.Group();
  }
}

function addBuilding(id, x, z, saved) {
  const def = BUILD[id];
  const level = saved && saved.level ? saved.level : 1;
  const mesh = meshFor(id, level);
  mesh.position.set(x, 0, z);
  mesh.rotation.y = saved && typeof saved.rot === 'number' ? saved.rot : Math.random() * Math.PI * 2;
  mesh.userData.type = 'building';
  mesh.userData.kind = id;
  if (def.crop) {
    mesh.userData.progress = saved && saved.progress ? saved.progress : 0;
    const crop = CROPS[def.crop];
    M.setPlotProgress(mesh, mesh.userData.progress, crop.leaf, crop.ripe);
  }
  M.aoDisc(mesh, def.r * 1.1);
  scene.add(mesh);
  addBlocker(x, z, def.r * 0.95, mesh);
  // the meadow gives the ground up under a building, without a rebuild
  clearGrassAt(x, z, def.r);
  const b = { id, def, level, mesh, x, z, data: mesh.userData };
  if (def.craft) {
    b.data.craft = saved && saved.craft
      ? { busy: saved.craft.busy, ready: saved.craft.ready, t: saved.craft.t, total: saved.craft.total }
      : { busy: false, ready: false, t: 0, total: 0 };
  }
  state.buildings.push(b);
  return b;
}

function canPlaceAt(x, z) {
  const def = BUILD[buildKind];
  if (countKind(buildKind) >= def.max) return false;
  const cost = earlyCost(def.levels[0].cost, UNLOCK[buildKind]);
  if (!canAfford(cost)) return false;
  return canBuild(x, z, def.r);
}

function placeBuilding() {
  if (!hasMarker) return ui.toast('Сначала выбери место на земле');
  const def = BUILD[buildKind];
  if (countKind(buildKind) >= def.max) return ui.toast(`Больше нельзя: ${def.name}`);
  const cost = earlyCost(def.levels[0].cost, UNLOCK[buildKind]);
  if (!canAfford(cost)) return ui.toast(`Нужно ${costText(cost)}`);

  // A fence is laid, not built: it goes straight into the ground.
  if (buildKind === 'fence') {
    const x = marker.position.x;
    const z = marker.position.z;
    spend(cost);
    addFenceSegment(x, z, buildRot);
    buildSiteProps(scene);
    sfx('build');
    triggerHaptic('light');
    floatText(new THREE.Vector3(x, 0.6, z), '+ забор', '#fff3cf');
    save();
    return;
  }

  if (!canBuild(marker.position.x, marker.position.z, def.r)) {

    ui.toast('Здесь нельзя строить');
    sfx('error');
    return;
  }
  spend(cost);
  const b = addBuilding(buildKind, marker.position.x, marker.position.z, { rot: buildRot });
  if (buildKind === 'cottage') {
    for (let i = 0; i < 2; i++) spawnVillager();
    spawnPets();
    spawnGulls(); // a lived-in home brings a cat and a dog with it
  }
  const p = new THREE.Vector3(b.x, 1, b.z);
  burst(p, 'dust', 12);
  b.mesh.scale.setScalar(0.15);
  anims.push({
    t: 0,
    dur: 0.45,
    fn: (k) => b.mesh.scale.setScalar(0.15 + k * 0.95 + Math.sin(k * Math.PI) * 0.12),
    done: () => b.mesh.scale.setScalar(1),
  });
  floatText(p, `${def.name}`, '#fff3cf');
  addXp(XP.build, p);
  bumpDaily('built');
  tutorAdvance(0);
  ui.toast(`${def.name} готов`);
  sfx('build');
  triggerHaptic('light');
  pickedOption = false;
  hasMarker = false;
  if (marker) marker.visible = false;
  if (ghost) ghost.visible = false;
  renderBuildSheet();
  render();
  save();
}

function upgradeBuilding(b) {
  const next = b.def.levels[b.level];
  if (!next) return ui.toast('Максимальный уровень');
  if (!canAfford(next.cost)) {
    ui.toast(`Нужно ${costText(next.cost)}`);
    sfx('error');
    return;
  }
  spend(next.cost);
  const { x, z } = b;
  const rot = b.mesh.rotation.y;
  const progress = b.data.progress || 0;
  scene.remove(b.mesh);
  state.buildings.splice(state.buildings.indexOf(b), 1);
  const nb = addBuilding(b.id, x, z, { level: b.level + 1, rot, progress });
  state.stats.upgrades++;
  addXp(XP.upgrade, new THREE.Vector3(x, 1.4, z));
  burst(new THREE.Vector3(x, 0.6, z), 'dust', 12);
  burst(new THREE.Vector3(x, 1.1, z), 'spark', 8);
  // a new level lands with a small bounce, so the upgrade is felt on the map
  nb.mesh.scale.setScalar(0.72);
  anims.push({
    t: 0,
    dur: 0.42,
    fn: (k) => nb.mesh.scale.setScalar(0.72 + k * 0.28 + Math.sin(k * Math.PI) * 0.08),
    done: () => nb.mesh.scale.setScalar(1),
  });
  triggerHaptic('light');
  ui.toast(`${b.def.name}: уровень ${nb.level}`);
  sfx('build');
  ui.closeInfo();
  render();
  save();
}

// What a building does, for its card.
function effectText(b) {
  const d = levelDef(b);
  switch (b.id) {
    case 'greenhouse': return `рост грядок +${Math.round(d.bonus * 100)}%`;
    case 'well': return `рост грядок +${Math.round(d.bonus * 100)}%`;
    case 'dock': return `счастье +${d.mood}, лодка у причала`;
    case 'market': return `скупает товары за ${Math.round(d.cut * 100)}% цены`;
    case 'storage': return `склад +${d.cap}`;
    case 'cottage': return `жители +${d.res}, счастье +${d.mood}`;
    case 'plaza': return `счастье +${d.mood}`;
    default:
      if (b.def.crop) return `урожай ${d.yield}, рост ${Math.round(d.grow)} с`;
      if (b.def.animal) return `мест ${d.cap}, готовность ${Math.round(d.time)} с`;
      if (b.def.craft) return `выход ${d.out}, время ${Math.round(d.time)} с`;
      if (b.def.levels[0].mood) return `счастье +${d.mood}`;
      return 'украшение';
  }
}

function sellBuilding(b) {
  for (const [k, v] of Object.entries(b.def.levels[0].cost)) addRes(k, Math.floor(v * 0.5));
  dropSnowCap(b.mesh);
  scene.remove(b.mesh);
  removeBlocker(b.mesh);
  state.buildings.splice(state.buildings.indexOf(b), 1);
  const el = badges.get(b);
  if (el) el.remove();
  badges.delete(b);
  // Its animals and farmhands leave with the building, so nothing is left behind.
  const id = b.mesh.uuid;
  for (const a of state.animals.filter((x) => x.homeId === id)) {
    scene.remove(a.mesh);
    state.animals.splice(state.animals.indexOf(a), 1);
  }
  if (b.id === 'cottage') {
    const extra = Math.max(0, state.workers.length - (countKind('cottage') + 1));
    for (let i = 0; i < extra; i++) state.workers.pop();
  }
  ui.closeInfo();
  ui.toast(`${b.def.name}: снесён`);
  sfx('coin');
  render();
  save();
}

function openBuilding(b) {
  const lines = [
    ['Уровень', `${b.level} / ${b.def.levels.length}`],
    ['Эффект', effectText(b)],
  ];
  const actions = [];

  if (b.def.crop) {
    const crop = CROPS[b.def.crop];
    const d = levelDef(b);
    lines.push(['Культура', crop.name]);
    lines.push(['Созревание', `${Math.round((b.data.progress || 0) * 100)}%`]);
    lines.push(['Урожай', `${d.yield} ${crop.name.toLowerCase()}`]);
    actions.push({
      label: 'Собрать урожай',
      enabled: b.data.progress >= 1,
      onClick: () => harvestPlot(b),
    });
  } else if (b.def.animal) {
    const kind = b.def.animal;
    const animals = state.animals.filter((a) => a.homeId === b.mesh.uuid);
    const d = levelDef(b);
    lines.push(['Животные', `${animals.length} / ${d.cap}`]);
    lines.push(['Продукт', RES[ANIMALS[kind].product].name]);
    const early = state.level < ANIMALS[kind].level;
    const cost = early ? Math.round(ANIMALS[kind].cost * 1.5) : ANIMALS[kind].cost;
    actions.push({
      label: `Купить ${ANIMALS[kind].name.toLowerCase()} — ${cost} монет${early ? ` (раньше ${ANIMALS[kind].level} ур.)` : ''}`,
      enabled: animals.length < d.cap && state.res.coins >= cost,
      onClick: () => buyAnimal(b, kind),
    });
    actions.push({
      label: 'Покормить всех',
      enabled: animals.some((a) => !a.fed && !a.ready) && state.res.wheat >= 2,
      onClick: () => {
        for (const a of animals) feedAnimal(a, true);
        ui.closeInfo();
        render();
        save();
      },
    });
    if (animals.length) {
      actions.push({
        label: 'Собрать всё',
        enabled: animals.some((a) => a.ready),
        onClick: () => {
          for (const a of animals) collectAnimal(a, true);
          ui.closeInfo();
          render();
          save();
        },
      });
    }
  } else if (b.def.craft) {
    const recipe = CRAFT[b.id];
    const d = levelDef(b);
    const st = b.data.craft;
    lines.push(['Рецепт', `${Object.entries(recipe.inputs).map(([k, v]) => `${v} ${RES[k].name}`).join(' + ')}`]);
    lines.push(['Получается', `${d.out} ${RES[Object.keys(recipe.outputs)[0]].name}`]);
    lines.push(['Статус', st.ready ? 'готово' : st.busy ? `${Math.round((st.t / st.total) * 100)}%` : 'свободно']);
    actions.push({
      label: st.ready ? 'Забрать' : st.busy ? 'Ускорить' : recipe.verb,
      enabled: st.ready || st.busy || canAfford(recipe.inputs),
      onClick: () => craftAction(b),
    });
  } else if (b.id === 'cottage') {
    lines.push(['Жители', `${state.workers.length} нанято из ${countKind('cottage') + 1}`]);
    lines.push(['Работа', 'сам собирает урожай, забирает готовое и запускает производство']);
    lines.push(['Статус', 'если не хватает товаров, житель ждёт: над постройкой виден ⏳']);
    for (const role of Object.keys(WORK_ROLES)) {
      actions.push({
        label: `Нанять: ${WORK_ROLES[role].name} — ${costText(WORK_ROLES[role].cost)}`,
        enabled: canAfford(WORK_ROLES[role].cost),
        onClick: () => hire(role),
      });
    }
  } else if (b.id === 'market') {
    const cut = levelDef(b).cut;
    lines.push(['Скупка', `${Math.round(cut * 100)}% от цены`]);
    if (state.marketHot) {
      lines.push(['Горячий товар', `${RES[state.marketHot].name} (+25%)`]);
    }
    lines.push(['Совет', 'продавай излишки, когда склад заполнен']);
    const goods = STORE_KEYS.filter((k) => state.res[k] > 0);
    goods.slice(0, 5).forEach((k) => {
      const bonus = k === state.marketHot ? 0.25 : 0;
      const price = Math.max(1, Math.round(state.res[k] * (ITEM_VALUE[k] || 1) * (levelDef(b).cut + bonus)));
      actions.push({
        label: `Продать ${RES[k].name} (${state.res[k]}) — ${price} монет`,
        onClick: () => sellGoods(b, k),
      });
    });
    if (!goods.length) lines.push(['Товары', 'склад пуст']);
  } else if (b.id === 'storage') {
    lines.push(['Склад', `${usedSpace()} / ${storageCapacity()}`]);
  }

  actions.push({
    label: 'Повернуть',
    onClick: () => {
      b.mesh.rotation.y += Math.PI / 4;
      sfx('click');
      save();
    },
  });
  actions.push({
    label: 'Перенести',
    onClick: () => {
      moving = b;
      ui.closeInfo();
      ui.toast('Нажми на новое место');
    },
  });
  actions.push({
    label: 'Снести (вернётся половина)',
    danger: true,
    onClick: () => sellBuilding(b),
  });

  const next = b.def.levels[b.level];
  if (next) {
    lines.push(['Улучшение', costText(next.cost)]);
    lines.push(['После улучшения', nextLevelText(b, next)]);
    actions.push({
      label: `Улучшить до ${b.level + 1} уровня`,
      enabled: canAfford(next.cost),
      onClick: () => upgradeBuilding(b),
    });
  }

  ui.openInfo({ title: b.def.name, badge: `ур. ${b.level}`, lines, actions });
}

// Selling at the market turns spare goods into coins.
function sellGoods(b, key) {
  const amount = state.res[key];
  if (amount <= 0) return;
  const bonus = key === state.marketHot ? 0.25 : 0;
  const coins = Math.max(1, Math.round(amount * (ITEM_VALUE[key] || 1) * (levelDef(b).cut + bonus)));
  state.res[key] = 0;
  state.res.coins += coins;
  state.mood = Math.min(100, state.mood + 1);
  addXp(4);
  ui.closeInfo();
  ui.toast(`${RES[key].name}: +${coins} монет`);
  sfx('coin');
  render();
  save();
}

function openHouse() {
  const level = state.house;
  const lines = [
    ['Дом', HOUSE_NAMES[level]],
    ['Кроватей', String(level)],
    ['Жителей', `${popMax()}`],
    ['Счастье', `${Math.round(state.mood)}`],
    ['Энергия', `${Math.floor(state.energy)} / ${maxEnergy()}`],
  ];
  const actions = [];
  if (level < 4) {
    const next = HOUSE_COST[level];
    lines.push(['Улучшение', costText(next)]);
    actions.push({
      label: 'Улучшить дом',
      enabled: canAfford(next),
      onClick: () => {
        if (!canAfford(next)) {
          sfx('error');
          return ui.toast(`Нужно ${costText(next)}`);
        }
        spend(next);
        state.house++;
        rebuildHouse();
        state.mood = Math.min(100, state.mood + 4);
        addXp(XP.upgrade, new THREE.Vector3(-5, 1.6, -1));
        ui.closeInfo();
        ui.toast(`Дом улучшен: ${HOUSE_NAMES[state.house]}`);
        sfx('build');
        render();
        save();
      },
    });
  }
  actions.push({
    label: 'Отдохнуть (+25 энергии)',
    enabled: state.energy < maxEnergy() - 1,
    onClick: () => {
      state.minutes = (state.minutes + 45) % 1440;
      state.energy = Math.min(maxEnergy(), state.energy + 25);
      ui.closeInfo();
      ui.toast('Отдых пошёл на пользу');
      sfx('harvest');
      render();
      save();
    },
  });
  ui.openInfo({ title: HOUSE_NAMES[level], badge: `дом`, lines, actions });
}

// Crops, animals and production -----------------------------------------

function harvestPlot(b) {
  if (b.data.progress < 1) return ui.toast('Ещё не созрело');
  if (!payEnergy(ENERGY_COST.harvest)) return;
  const crop = CROPS[b.def.crop];
  const amount = Math.round(levelDef(b).yield * yieldFactor());
  gain(b.def.crop, amount, new THREE.Vector3(b.x, 1, b.z));
  b.data.progress = 0;
  M.setPlotProgress(b.mesh, 0, crop.leaf, crop.ripe);
  burst(new THREE.Vector3(b.x, 0.5, b.z), 'leaf', 8);
  addXp(XP.harvest, new THREE.Vector3(b.x, 1.2, b.z));
  tutorAdvance(1);
  sfx('harvest');
  triggerHaptic('light');
  ui.closeInfo();
  render();
  save();
}

function buyAnimal(b, kind) {
  const def = ANIMALS[kind];
  // An animal above the farm level can be taken at once, for half more coins.
  const cost = state.level < def.level ? Math.round(def.cost * 1.5) : def.cost;
  if (state.res.coins < cost) {
    sfx('error');
    return ui.toast(`Не хватает монет: нужно ${cost}`);
  }
  state.res.coins -= cost;
  const x = b.x + (Math.random() - 0.5) * 1.6;
  const z = b.z + (Math.random() - 0.5) * 1.6;
  spawnAnimal(kind, x, z, b.mesh.uuid);
  state.mood = Math.min(100, state.mood + 2);
  ui.closeInfo();
  ui.toast(`Куплено: ${def.name.toLowerCase()}`);
  sfx('coin');
  burst(new THREE.Vector3(x, 0.4, z), 'spark', 6);
  render();
  save();
}

function spawnAnimal(kind, x, z, homeId, saved) {
  const mesh = M.createLivestock(kind);
  mesh.traverse((o) => {
    if (o.isMesh) o.castShadow = false;
  });
  mesh.position.set(x, 0, z);
  mesh.userData.type = 'animal';
  mesh.userData.kind = kind;
  // yard animals roam their own patch; penned ones stay inside their fence
  const home = homeId === 'yard' ? null : state.buildings.find((b) => b.mesh.uuid === homeId);
  mesh.userData.home = home
    ? { x: home.x, z: home.z, r: home.def.r * 0.62 }
    : { x, z, r: homeId === 'yard' ? 1.8 : 2.6 };
  mesh.userData.homeMesh = home ? home.mesh : null;
  mesh.userData.tx = x;
  mesh.userData.tz = z;
  M.aoDisc(mesh, 0.5);
  scene.add(mesh);
  const a = {
    kind,
    mesh,
    fed: saved ? saved.fed : false,
    ready: saved ? saved.ready : false,
    t: saved ? saved.t : 0,
    homeId: home ? home.mesh.uuid : homeId,
  };
  state.animals.push(a);
  return a;
}

const ANIMAL_TIME = { chicken: 18, sheep: 26, cow: 32 };

function animalTime(a) {
  const home = state.buildings.find((b) => b.mesh.uuid === a.homeId);
  return home ? levelDef(home).time : ANIMAL_TIME[a.kind] || 20;
}

function feedAnimal(a, quiet) {
  if (a.fed || a.ready) return;
  // A farm can never be stuck without feed: without wheat the animals eat the
  // grass of the meadow, and there is always grass.
  const cost = state.res.wheat >= 2 ? 2 : 0;
  if (cost === 0 && !quiet) ui.toast('Корма нет — покормили травой с луга');
  spend({ wheat: cost });
  a.fed = true;
  a.t = 0;
  bumpDaily('fed');
  tutorAdvance(2);
  if (!quiet) {
    ui.toast('Покормлено');
    sfx('click');
  }
}

function collectAnimal(a, quiet) {
  if (!a.ready) return;
  if (!quiet && !payEnergy(ENERGY_COST.collect)) return;
  const amount = 2;
  gain(ANIMALS[a.kind].product, amount, new THREE.Vector3(a.mesh.position.x, 1, a.mesh.position.z));
  a.fed = false;
  a.ready = false;
  a.t = 0;
  state.mood = Math.min(100, state.mood + 1);
  burst(new THREE.Vector3(a.mesh.position.x, 0.4, a.mesh.position.z), 'spark', 6);
  bumpDaily(ANIMALS[a.kind].product);
  tutorAdvance(2);
  addXp(XP.product);
  if (!quiet) {
    sfx('coin');
    triggerHaptic('light');
  }
  render();
  save();
}

function craftAction(b) {
  const recipe = CRAFT[b.id];
  const d = levelDef(b);
  const st = b.data.craft;
  if (st.ready) {
    const key = Object.keys(recipe.outputs)[0];
    gain(key, d.out, new THREE.Vector3(b.x, 1.2, b.z));
    st.ready = false;
    addXp(XP.craft);
    ui.closeInfo();
    sfx('harvest');
  } else if (st.busy) {
    if (!payEnergy(3)) return;
    st.t = st.total;
    ui.toast('Ускорено');
  } else {
    if (!canAfford(recipe.inputs)) {
      sfx('error');
      return ui.toast(`Нужно ${costText(recipe.inputs)}`);
    }
    if (!payEnergy(ENERGY_COST.craft)) return;
    spend(recipe.inputs);
    st.busy = true;
    st.ready = false;
    st.t = 0;
    st.total = d.time;
    ui.toast(`${recipe.name} работает`);
    sfx('click');
  }
  render();
  save();
}

// Orders -----------------------------------------------------------------

function makeOrder(slot = 0) {
  // only what the farm can already make: a locked building never blocks an order
  const pool = orderPool();
  const items = {};
  // a board of different sizes: two quick jobs, two medium, one big one
  const big = slot >= 4;
  const count = big ? 3 : slot < 2 ? 1 : 2;
  for (let i = 0; i < count; i++) {
    const k = pool[Math.floor(Math.random() * pool.length)];
    items[k] = (items[k] || 0) + (big ? 4 : slot < 2 ? 1 : 2) + Math.floor(Math.random() * 3);
  }
  const value = Object.entries(items).reduce((sum, [k, v]) => sum + v * ITEM_VALUE[k], 0);
  return {
    items,
    reward: Math.max(12, Math.round(value * (big ? 2.6 : 2.2) * moodMultiplier())),
    who: NAMES[Math.floor(Math.random() * NAMES.length)],
    big,
  };
}

function fulfill(i) {
  const order = state.orders[i];
  if (!canFulfillOrder(order.items)) {
    sfx('error');
    triggerHaptic('light');
    const miss = Object.entries(order.items).find(([k, n]) => (state.res[k] || 0) < n);
    const name = resName(miss[0], miss[1]);
    ui.openInfo({
      title: 'Не хватает товаров',
      lines: [
        ['Нужно', `${miss[1]} ${name}`],
        ['Есть', `${state.res[miss[0]] || 0} ${name}`],
        ['Где взять', RES_SOURCE[miss[0]] || 'собери на острове'],
      ],
      actions: [{
        label: 'Открыть справочник',
        onClick: () => {
          ui.closeInfo();
          openGuide();
        },
      }],
    });
    return;
  }
  spend(order.items);
  state.res.coins += order.reward;
  state.stats.ordersDone++;
  state.mood = Math.min(100, state.mood + 4);
  state.orders[i] = makeOrder(i);
  bumpDaily('ordersDone');
  tutorAdvance(3);
  // an order always pays experience, more for a large one
  addXp(Math.min(50, 15 + Math.round(order.reward / 10)));
  ui.toast(`${order.who} доволен: +${order.reward} монет`);
  sfx('coin');
  triggerHaptic('medium');
  render();
  save();
}

// Zones -------------------------------------------------------------------

function unlockZone(i) {
  const zn = ZONES[i];
  if (zn.open) {
    goal.set(zn.x, 0, zn.z);
    ui.showSheet(null);
    return;
  }
  // An early zone is not locked: it costs half again the coins.
  const cost = earlyCost(zn.cost, zn.level || 1);
  if (!canAfford(cost)) {
    sfx('error');
    return ui.toast(`Нужно ${costText(cost)}`);
  }
  if (!payEnergy(ENERGY_COST.zone)) return;
  spend(cost);
  const props = openZone(scene, i);
  for (const obj of props) {
    if (obj.parts) {
      hideProp(obj);
    } else {
      obj.userData.gone = true;
      scene.remove(obj);
    }
    burst(new THREE.Vector3(obj.x ?? obj.position.x, 0.5, obj.z ?? obj.position.z), 'leaf', 3);
  }
  state.zonesOpen++;
  addXp(XP.zone, new THREE.Vector3(zn.x, 1.5, zn.z));
  ui.toast(`${zn.name} открыт`);
  sfx('build');
  render();
  save();
}

// Quests -------------------------------------------------------------------

function questInfo() {
  const q = QUESTS[state.quest];
  if (!q) return null;
  return {
    icon: q.icon,
    text: q.text,
    value: q.value(state),
    goal: q.goal,
    reward: q.reward.coins,
  };
}

function checkQuests() {
  while (state.quest < QUESTS.length) {
    const q = QUESTS[state.quest];
    if (q.value(state) < q.goal) break;
    state.quest++;
    state.res.coins += q.reward.coins;
    addXp(q.reward.xp);
    ui.toast(`Задание выполнено: +${q.reward.coins} монет`);
    sfx('coin');
  }
}

// Вехи фермы. В отличие от заданий, веха — это разовая награда за первое
// достижение, и её видно во вкладке «Прогресс» меню. Проверка идёт в общем
// тике раз в полсекунды, поэтому в кадре ничего не считается.
function checkMilestones() {
  for (const m of MILESTONES) {
    if (state.milestones.includes(m.id)) continue;
    if ((m.value(state) || 0) < m.goal) continue;
    state.milestones.push(m.id);
    state.res.coins += m.reward.coins || 0;
    addXp(m.reward.xp || 0);
    ui.toast(`Веха: ${m.name} — +${m.reward.coins} монет`);
    sfx('level');
  }
}

// Rendering the HUD and sheets ----------------------------------------------

function render() {
  // Anything built, sold or upgraded changed the shadows with it.
  renderer.shadowMap.needsUpdate = true;
  checkQuests();
  ui.renderStats({
    wood: state.res.wood,
    stone: state.res.stone,
    coins: state.res.coins,
    pop: Math.min(popMax(), popMax()),
    popMax: popMax(),
    mood: state.mood,
    energy: state.energy,
    level: state.level,
    xp: state.xp,
    xpNext: xpForLevel(state.level),
  });
  ui.setQuest(questInfo());
  ui.setClock(state.minutes);
  const sheet = ui.currentSheet();
  if (sheet === 'orders') renderOrdersSheet();
  if (sheet === 'map') renderMapSheet();
  if (sheet === 'build') renderBuildSheet();
  if (sheet === 'farm') renderFarmSheet();
  if (sheet === 'menu') renderMenuSheet();
}

// Что логичнее сделать сейчас: короткий совет в «Заказах», чтобы игрок всегда
// видел следующий шаг и из него не получался тупик.
function nextStepHint() {
  if (!state.buildings.some((b) => b.id === 'dock') && canAfford(BUILD.dock.levels[0].cost)) {
    return 'Построй причал (Строить → Декор): он платит за морские поставки';
  }
  if (!state.buildings.some((b) => b.def.crop) && canAfford(BUILD.plot_wheat.levels[0].cost)) {
    return 'Построй грядку пшеницы: Строить → Фермерство';
  }
  if (state.energy < 15) {
    return 'Энергия кончается: отдохни у дома (меню → Дом) или подожди немного';
  }
  if (state.orders.some((o) => canFulfillOrder(o.items))) {
    return 'Сдай готовый заказ: он платит монеты и опыт';
  }
  if (state.ship) return 'Загрузи корабль у причала: он платит больше заказов';
  const ready = readyOnFarm();
  if (ready > 0) return `Собери готовое: на ферме ждёт ${ready}`;
  return 'Собери урожай и продай лишнее на рынке, чтобы накопить монеты';
}

function renderOrdersSheet() {
  // Every row carries the order it belongs to: the ship row and the hint row
  // stand first, and the index of an order never shifts with them.
  const rows = state.orders.map((o, index) => {
    const entries = Object.entries(o.items);
    const miss = entries.find(([k, n]) => (state.res[k] || 0) < n);
    return {
      index,
      icon: RES[entries[0][0]].icon,
      text: entries.map(([k, v]) => `${v} ${resName(k, v)}`).join(', '),
      // the progress is shown with where the missing good comes from, so a red
      // line in the sheet never leaves the player without a next step
      note: entries.map(([k, n]) => `${resName(k, n)} ${state.res[k] || 0}/${n}`).join(', ')
        + (miss ? ` · ${RES_SOURCE[miss[0]] || 'на острове'}` : ''),
      who: o.who,
      reward: o.reward,
      can: canFulfillOrder(o.items),
    };
  });
  if (state.ship) {
    const e = Object.entries(state.ship.items);
    const miss = e.find(([k, n]) => (state.res[k] || 0) < n);
    rows.unshift({
      index: 'ship',
      icon: 'dock',
      text: `Корабль: ${e.map(([k, v]) => `${v} ${resName(k, v)}`).join(', ')}`,
      note: e.map(([k, n]) => `${resName(k, n)} ${state.res[k] || 0}/${n}`).join(', ')
        + (miss ? ` · ${RES_SOURCE[miss[0]] || 'на острове'}` : ''),
      who: 'Корабль',
      reward: state.ship.reward,
      can: canFulfillOrder(state.ship.items),
    });
  }
  const btn = document.getElementById('orders-refresh');
  if (btn) {
    const left = state.refreshAt > gameTime ? Math.ceil((state.refreshAt - gameTime) / 60) : 0;
    btn.textContent = left ? `Обновить заказ (через ${left} мин или 15 монет)` : 'Обновить заказы';
  }
  // Sea deliveries need the pier: without it the sheet says where to build it,
  // instead of an empty wait for a ship that never comes.
  const dock = state.buildings.find((b) => b.id === 'dock');
  if (!state.ship) {
    rows.unshift({
      icon: 'dock',
      text: dock ? 'Морские поставки' : 'Морские поставки: нужен причал',
      note: dock
        ? `корабль придёт: ${Math.max(1, Math.ceil(state.shipTimer / 60))} мин · причал ${dock.level} ур.`
        : 'Строить → Декор → Причал, потом улучшай: награда растёт',
      who: 'Причал',
      reward: 0,
      can: false,
      hint: true,
    });
  }
  // The next step stands at the very top, then the pier, then the orders: the
  // player always reads what to do before the wish list of the customers.
  rows.unshift({
    icon: 'orders',
    text: 'Что дальше',
    note: nextStepHint(),
    who: 'Совет',
    reward: 0,
    can: false,
    hint: true,
  });
  rows.push({
    icon: 'orders',
    text: 'Где взять товары',
    note: 'рецепты переработки и постройки — в «Справочнике»',
    who: 'Подсказка',
    reward: 0,
    can: true,
    open: openGuide,
    button: 'Справочник',
  });
  ui.renderOrders(rows, (i) => (i === 'ship' ? deliverShip() : fulfill(i)));
}

function renderMapSheet() {
  const snapshot = worldSnapshot();
  const buildings = state.buildings.map((b) => ({
    x: b.x,
    z: b.z,
    color: b.def.cat === 'farm' ? '#c8d24f' : b.def.cat === 'animals' ? '#e8a13c' : b.def.cat === 'home' ? '#e0606a' : b.def.cat === 'decor' ? '#a87cd8' : '#c08a52',
  }));
  ui.renderMap(
    {
      snapshot,
      buildings,
      target: { x: target.x, z: target.z },
      zones: ZONES.map((z, index) => ({
        index,
        name: z.name,
        open: z.open,
        note: z.open ? 'здесь можно строить' : z.kind === 'fill' ? 'засыпь бухту, чтобы получить землю' : 'расчисти лес, чтобы получить землю',
        costText: z.cost ? costText(z.cost) : '',
        can: z.cost ? canAfford(z.cost) : false,
      })),
    },
    unlockZone
  );
}

function renderBuildSheet() {
  // "Участок" is a tool, not a blueprint: it takes fences away.
  if (buildCat === 'yard') {
    ui.renderBuild(CATS, buildCat, [], null, {
      onCat: (cat) => {
        buildCat = cat;
        pickedOption = false;
        renderBuildSheet();
        showMarkerIfPossible();
      },
      onPick: () => {},
      picked: false,
      name: 'Убрать',
      rotatable: false,
      canPlace: false,
      hint: 'Нажми на забор, чтобы убрать его',
    });
    setGridVisible(false);
    if (ghost) ghost.visible = false;
    if (marker) marker.visible = false;
    return;
  }
  // Locked blueprints stay visible with the level they need, so the list is
  // never empty and the player can see what is coming.
  const options = Object.entries(BUILD)
    .filter(([, d]) => d.cat === buildCat)
    .map(([id, d]) => {
      // An early blueprint is not locked: it is offered for half again the coins.
      const early = UNLOCK[id] > state.level;
      const cost = earlyCost(d.levels[0].cost, UNLOCK[id]);
      return {
        id,
        name: d.name,
        icon: d.icon,
        bonus: bonusText(id, d),
        locked: early,
        costText: countKind(id) >= d.max
          ? `построено ${countKind(id)}/${d.max}`
          : early ? `${costText(cost)} (раньше ${UNLOCK[id]} ур.)` : costText(d.levels[0].cost),
        afford: canAfford(cost) && countKind(id) < d.max,
      };
    });
  if (options.length && !options.some((o) => o.id === buildKind && !o.locked)) {
    const firstOpen = options.find((o) => !o.locked);
    if (firstOpen) buildKind = firstOpen.id;
  }
  ui.renderBuild(CATS, buildCat, options, buildKind, {
    onCat: (cat) => {
      if (cat === 'yard') {
        // The removal tool closes the sheet, so the whole map is visible.
        yardMode = true;
        pickedOption = false;
        ui.showSheet(null);
        setGridVisible(false);
        if (ghost) ghost.visible = false;
        if (marker) marker.visible = false;
        ui.toast('Тапни по постройке или забору, чтобы убрать');
        return;
      }
      yardMode = false;
      buildCat = cat;
      pickedOption = false;
      const first = Object.entries(BUILD).find(([id, d]) => d.cat === cat) || null;
      if (first) buildKind = first[0];
      renderBuildSheet();
      showMarkerIfPossible();
    },
    onPick: (id) => {
      buildKind = id;
      pickedOption = true;
      renderBuildSheet();
      showMarkerIfPossible();
      updateGhost();
      ui.toast(`Веди пальцем по земле и нажми «Поставить»`);
    },
    picked: pickedOption,
    name: BUILD[buildKind].name,
    rotatable: buildKind.startsWith('plot') || buildKind === 'bench' || buildKind === 'cottage',
    canPlace: hasMarker && canPlaceAt(marker.position.x, marker.position.z),
  });
}

function researchAction(id) {
  const r = RESEARCH.find((x) => x.id === id);
  const level = state.research[id];
  if (!r || level >= r.max) return;
  const cost = r.costs[level];
  if (!canAfford(cost)) {
    sfx('error');
    return ui.toast(`Нужно ${costText(cost)}`);
  }
  if (!payEnergy(4)) return;
  spend(cost);
  state.research[id]++;
  state.mood = Math.min(100, state.mood + 1);
  addXp(25);
  sfx('build');
  ui.toast(`${r.name}: ${r.note[state.research[id] - 1]}`);
  renderFarmSheet();
  save();
}

function workerAction(i) {
  const w = state.workers[i];
  if (w.building) {
    w.building = null;
    ui.toast(`${w.name} отдыхает`);
  } else {
    const role = WORK_ROLES[w.role];
    const job = state.buildings.find((b) => b.id.startsWith(role.building)
      && !state.workers.some((x) => x.building === b.mesh.uuid));
    if (!job) return ui.toast('Нет свободной постройки');
    w.building = job.mesh.uuid;
    ui.toast(`${w.name} работает на ${job.def.name}`);
  }
  renderFarmSheet();
  render();
  save();
}

function hire(role) {
  const def = WORK_ROLES[role];
  if (state.workers.length >= countKind('cottage') + 1) return ui.toast('Построй ещё домик для жителя');
  if (!canAfford(def.cost)) {
    sfx('error');
    return ui.toast(`Нужно ${costText(def.cost)}`);
  }
  spend(def.cost);
  state.workers.push({ name: NAMES[Math.floor(Math.random() * NAMES.length)], role, building: null });
  state.mood = Math.min(100, state.mood + 1);
  ui.closeInfo();
  ui.toast(`Нанят ${def.name.toLowerCase()}`);
  sfx('coin');
  render();
  save();
}

// Workers run their building once a second, without clicks. One lookup table per
// tick keeps the loop small, and a worker without goods waits instead of stopping.
let workerAcc = 0;
function workerTick(dt) {
  workerAcc += dt;
  if (workerAcc < 1) return;
  workerAcc = 0;
  const byUuid = new Map();
  for (const b of state.buildings) byUuid.set(b.mesh.uuid, b);
  const speed = happyFactor();
  for (const w of state.workers) {
    w.idle = '';
    if (!w.building) continue;
    const b = byUuid.get(w.building);
    if (!b) continue;
    if (b.def.crop && b.data.progress >= 1) {
      const crop = CROPS[b.def.crop];
      gain(b.def.crop, Math.round(levelDef(b).yield * yieldFactor()), new THREE.Vector3(b.x, 1, b.z));
      b.data.progress = 0;
      M.setPlotProgress(b.mesh, 0, crop.leaf, crop.ripe);
      continue;
    }
    const recipe = CRAFT[b.id];
    if (!recipe) { w.idle = 'rest'; continue; }
    // finished goods go to the barn by themselves
    if (b.data.craft.ready) {
      const out = Object.keys(recipe.outputs)[0];
      gain(out, levelDef(b).out, new THREE.Vector3(b.x, 1, b.z));
      b.data.craft.ready = false;
      continue;
    }
    if (b.data.craft.busy) continue;
    if (!canAfford(recipe.inputs)) {
      w.idle = 'wait';
      continue;
    }
    spend(recipe.inputs);
    b.data.craft.busy = true;
    b.data.craft.ready = false;
    b.data.craft.t = 0;
    b.data.craft.total = levelDef(b).time / speed;
  }
}

// A sea delivery comes to the pier only, and a better pier pays better: without
// the dock the ship never arrives, the orders sheet says how to build it.
function makeShip() {
  const dock = state.buildings.find((b) => b.id === 'dock');
  if (!dock) {
    state.shipTimer = 60; // look again a minute later, without a toast
    return;
  }
  const kinds = orderPool();
  const items = {};
  for (let i = 0; i < 3; i++) {
    const k = kinds[Math.floor(Math.random() * kinds.length)];
    items[k] = (items[k] || 0) + 3 + Math.floor(Math.random() * 3);
  }
  const value = Object.entries(items).reduce((s, [k, v]) => s + v * ITEM_VALUE[k], 0);
  // a better pier sells further: +25% for every level above the first
  const lift = 1 + 0.25 * (dock.level - 1);
  state.ship = { items, reward: Math.round(value * 1.8 * moodMultiplier() * lift), who: 'Торговый корабль' };
  ui.toast(`К причалу приплыл торговый корабль: ${state.ship.reward} монет`);
  sfx('coin');
  render();
}

function deliverShip() {
  const s = state.ship;
  if (!s) return;
  if (!Object.entries(s.items).every(([k, v]) => state.res[k] >= v)) {
    sfx('error');
    return ui.toast('Корабль ещё не загружен');
  }
  spend(s.items);
  state.res.coins += s.reward;
  state.stats.ships = (state.stats.ships || 0) + 1;
  state.ship = null;
  state.shipTimer = 240;
  state.mood = Math.min(100, state.mood + 6);
  addXp(60);
  ui.toast(`Корабль ушёл: +${s.reward} монет`);
  sfx('coin');
  render();
  save();
}

function weatherTick(dt) {
  state.weather.t -= dt;
  state.marketHotTimer -= dt;
  if (state.marketHotTimer <= 0) {
    state.marketHotTimer = 150 + Math.random() * 90;
    const goods = STORE_KEYS.filter((k) => ITEM_VALUE[k]);
    state.marketHot = goods[Math.floor(Math.random() * goods.length)];
  }
  if (state.weather.t > 0) return;
  state.weather.t = 80 + Math.random() * 80;
  applyWeather(weatherPick());
  if (state.weather.kind === 'rain') {
    ui.toast('Дождь: грядки растут на 50% быстрее');
    state.mood = Math.max(0, state.mood - 1);
  } else if (state.weather.kind === 'snow') {
    ui.toast('Снег: грядки растут медленнее, но жители довольны');
    state.mood = Math.min(100, state.mood + 1);
  } else if (state.weather.kind === 'sun') {
    ui.toast('Солнечно: энергия и настроение растут быстрее');
    state.mood = Math.min(100, state.mood + 2);
  } else if (state.weather.kind === 'fog') {
    ui.toast('Туман: спокойный день на ферме');
  } else {
    ui.toast('Ясно');
  }
  sfx('click');
}

const WEATHER = {
  clear: { name: 'Ясно', icon: '☀️' },
  sun: { name: 'Солнечно', icon: '🌞' },
  rain: { name: 'Дождь', icon: '🌧️' },
  snow: { name: 'Снег', icon: '❄️' },
  fog: { name: 'Туман', icon: '🌫️' },
};

// The season the island is in now.
function seasonDef() {
  return SEASONS[state.season % SEASONS.length];
}

// The island keeps the real calendar, so December is winter in the game too:
// winter (Dec–Feb), spring (Mar–May), summer (Jun–Aug), autumn (Sep–Nov).
function realSeason() {
  const m = new Date().getMonth(); // 0 = January
  if (m === 11 || m < 2) return 3;
  if (m < 5) return 0;
  if (m < 8) return 1;
  return 2;
}

// Night and day are read from the same clock the sky follows.
function isNight() {
  return state.settings.night && daylight() < 0.12;
}

// The chip names the season by day, and the night at night: but a rain, a snow
// or a fog at night is worth naming too, so it never hides the weather.
function refreshWeatherChip() {
  const s = seasonDef();
  const kind = state.weather.kind;
  const night = isNight();
  if (night && kind !== 'rain' && kind !== 'snow' && kind !== 'fog') {
    ui.setWeather({ icon: '🌙', name: `Ночь · ${s.name}` });
    return;
  }
  const w = WEATHER[kind] || WEATHER.clear;
  // the season stays in the chip at night too, so winter never disappears
  ui.setWeather({ icon: w.icon, name: `${w.name} · ${s.name}` });
}

// The weather everywhere it shows: the chip, the snow cover and the falling sky.
function applyWeather(kind) {
  state.weather.kind = kind;
  document.body.dataset.weather = kind;
  setSnow(kind === 'snow');
  refreshWeatherChip();
}

// Each season brings its own weather: winter snows, autumn rains, summer shines.
function weatherPick() {
  const shares = SEASON_WEATHER[seasonDef().id] || SEASON_WEATHER.summer;
  let r = Math.random();
  for (const [kind, share] of Object.entries(shares)) {
    r -= share;
    if (r <= 0) return kind;
  }
  return 'clear';
}

// The season comes from the real calendar, so there is no in-game season timer.

// Weather changes the light and the air, never with per-frame allocations.
const weatherLightNow = { sun: 1, hemi: 1, sky: 0, fog: 0 };
const weatherLightTarget = { sun: 1, hemi: 1, sky: 0, fog: 0 };

function weatherLight(d, night) {
  const kind = state.weather.kind;
  // Sunshine is genuinely brighter than a normal day; rain, snow and fog dim it.
  weatherLightTarget.sun = kind === 'rain' ? 0.6 : kind === 'fog' ? 0.72 : kind === 'snow' ? 0.9 : kind === 'sun' ? 1.35 : 1;
  weatherLightTarget.hemi = kind === 'rain' ? 0.78 : kind === 'fog' ? 0.95 : kind === 'snow' ? 1.08 : kind === 'sun' ? 1.3 : 1;
  weatherLightTarget.sky = kind === 'rain' ? 0.4 : kind === 'fog' ? 0.5 : kind === 'snow' ? 0.6 : kind === 'sun' ? 0.2 : 0;
  weatherLightTarget.fog = kind === 'fog' ? 1 : 0;
  // ease so the change is a soft transition, not a jump
  const k = 0.9;
  weatherLightNow.sun += (weatherLightTarget.sun - weatherLightNow.sun) * k;
  weatherLightNow.hemi += (weatherLightTarget.hemi - weatherLightNow.hemi) * k;
  weatherLightNow.sky += (weatherLightTarget.sky - weatherLightNow.sky) * k;
  weatherLightNow.fog += (weatherLightTarget.fog - weatherLightNow.fog) * k;
  return weatherLightNow;
}

function eventTick(dt) {
  state.eventTimer -= dt;
  if (state.eventTimer > 0) return;
  state.eventTimer = 140 + Math.random() * 110;
  // the sea brings something to the shore: a barrel, or a crate on the meadow
  if (Math.random() < 0.5) {
    const theta = Math.random() * Math.PI * 2;
    const shore = shorePoint(theta);
    placeEvent(M.createBarrel(), shore.x * 0.9, shore.z * 0.9);
    ui.toast('К берегу прибило бочку с товарами');
  } else {
    const a = Math.random() * Math.PI * 2;
    placeEvent(M.createBush('#d9534a'), -10 + Math.cos(a) * 6, -6 + Math.sin(a) * 6);
    ui.toast('На поляне появился ящик с товарами');
  }
}

// A gift the sea or the meadow left: it belongs to the world and is taken by a tap.
function placeEvent(mesh, x, z) {
  mesh.position.set(x, 0, z);
  mesh.userData.type = 'event';
  mesh.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  M.aoDisc(mesh, 0.6);
  scene.add(mesh);
}

// Night gift: once a night, after dark, a neighbour leaves a basket at the door,
// so the evening has something to come back for.
const giftSpot = new THREE.Vector3();
function nightGift(night) {
  if (night < 0.5) {
    state.gift = false; // a new night brings a new basket
    return;
  }
  if (night < 0.7 || state.gift) return;
  state.gift = true;
  const pool = STORE_KEYS.filter((k) => ITEM_VALUE[k]);
  const key = pool[Math.floor(Math.random() * pool.length)];
  const n = 2 + Math.floor(Math.random() * 3);
  addRes(key, n);
  giftSpot.set(house ? house.position.x : -2, 1.2, house ? house.position.z : -2);
  floatText(giftSpot, `+${n} ${RES[key].name}`, '#fff6d8');
  burst(giftSpot, 'spark', 5);
  addXp(4);
  ui.toast('Ночной гость принёс корзину');
  sfx('coin');
}

function renderFarmSheet() {
  const animals = state.animals.map((a, index) => {
    const home = state.buildings.find((b) => b.mesh.uuid === a.homeId);
    const time = home ? levelDef(home).time : animalTime(a);
    return {
      index,
      icon: ANIMALS[a.kind].icon,
      name: ANIMALS[a.kind].name,
      note: a.ready ? 'Продукт готов' : a.fed ? `Растёт ${Math.round((a.t / time) * 100)}%` : 'Нужно покормить',
      ready: a.ready,
      canFeed: state.res.wheat >= 2,
    };
  });
  const craft = state.buildings.filter((b) => b.def.craft).map((b, index) => {
    const recipe = CRAFT[b.id];
    const st = b.data.craft;
    return {
      index,
      icon: recipe.icon,
      name: recipe.name,
      note: st.ready ? 'Готово, забери' : st.busy ? `Работает ${Math.round((st.t / st.total) * 100)}%` : Object.entries(recipe.inputs).map(([k, v]) => `${v} ${RES[k].name}`).join(' + '),
      ready: st.ready,
      canStart: canAfford(recipe.inputs),
    };
  });
  const summary = [
    { icon: 'build', name: 'Дом', value: HOUSE_NAMES[state.house] },
    { icon: 'pop', name: 'Жители', value: popMax() },
    { icon: 'mood', name: 'Счастье', value: Math.round(state.mood) },
    { icon: 'build', name: 'Постройки', value: state.buildings.length },
    { icon: 'coin', name: 'Заказы', value: state.stats.ordersDone },
    { icon: 'orders', name: 'Задания', value: state.quest },
  ];
  ui.renderFarm(
    {
      summary,
      animals,
      craft,
      research: RESEARCH.map((r) => ({
        id: r.id,
        name: r.name,
        icon: r.icon,
        level: state.research[r.id],
        max: r.max,
        note: r.note[Math.min(r.max - 1, state.research[r.id])],
        pips: [0, 1, 2].map((i) => `<i class="${i < state.research[r.id] ? 'on' : ''}"></i>`).join(''),
        costText: r.costs[state.research[r.id]] ? costText(r.costs[state.research[r.id]]) : '',
        can: r.costs[state.research[r.id]] ? canAfford(r.costs[state.research[r.id]]) : false,
      })),
      workers: state.workers.map((w, index) => {
        const role = WORK_ROLES[w.role];
        const job = w.building ? state.buildings.find((b) => b.mesh.uuid === w.building) : null;
        return {
          index,
          icon: role.icon,
          name: `${w.name} · ${role.name.toLowerCase()}`,
          note: job
            ? w.idle === 'wait' ? `ждёт товары: ${job.def.name}`
              : `работает: ${job.def.name}`
            : 'без дела',
          action: job ? 'Снять' : 'Назначить',
          disabled: !job && !state.buildings.some((b) => b.id.startsWith(role.building)),
        };
      }),
      used: usedSpace(),
      capacity: storageCapacity(),
      store: STORE_KEYS.map((k) => ({ icon: RES[k].icon, name: RES[k].name, value: state.res[k] })),
    },
    {
      collect: (i) => {
        collectAnimal(state.animals[i]);
        renderFarmSheet();
      },
      feed: (i) => {
        feedAnimal(state.animals[i]);
        renderFarmSheet();
        render();
      },
      craft: (i) => {
        const b = state.buildings.filter((x) => x.def.craft)[i];
        craftAction(b);
        renderFarmSheet();
      },
      research: (id) => researchAction(id),
      worker: (i) => workerAction(i),
    }
  );
}

// The player's card at the top of the menu: their Telegram name and photo inside
// Telegram, a plain farmer in a browser.
let tgUser = null;
function playerProfile() {
  return {
    name: tgUser ? tgUser.name : 'Фермер',
    sub: `Тихая бухта · ур. ${state.level}`,
    photo: tgUser ? tgUser.photo : null,
  };
}

// The author's profile opens with the game's own topic: a player can send stars
// or a gift there. Outside Telegram the same link opens in a new tab.
function supportAuthor() {
  const tg = window.Telegram?.WebApp;
  if (tg && typeof tg.openTelegramLink === 'function') {
    tg.openTelegramLink(AUTHOR.link);
    return;
  }
  window.open(AUTHOR.link, '_blank', 'noopener');
}

// What was added and changed, newest first: the menu row shows the last version.
function openUpdates() {
  ui.renderUpdates({ author: AUTHOR, changelog: CHANGELOG, onSupport: supportAuthor });
  ui.showSheet('updates');
  sfx('click');
}

function renderMenuSheet() {
  const problems = checkGame();
  ui.renderMenu(
    {
      profile: playerProfile(),
      settings: state.settings,
      season: state.season,
      version: VERSION,
      author: AUTHOR,
      news: CHANGELOG[0] ? `${CHANGELOG[0].version} · ${CHANGELOG[0].date}` : '',
      guide: guideData(),
      health: { ok: problems.length === 0, problems },
      questsDone: state.quest,
      ordersDone: state.stats.ordersDone,
      milestones: MILESTONES.map((m) => ({
        icon: m.icon,
        name: m.name,
        got: Math.min(m.goal, Math.max(0, Math.round(m.value(state) || 0))),
        goal: m.goal,
        done: state.milestones.includes(m.id),
      })),
      buildings: state.buildings.length,
      pop: popMax(),
      mood: state.mood,
      level: state.level,
      canRest: state.energy < maxEnergy() - 1,
    },
    {
      onSound: () => {
        state.settings.sound = !state.settings.sound;
        setSound(state.settings.sound);
        if (state.settings.sound) startMusic();
        sfx('click');
        renderMenuSheet();
      },
      onNight: () => {
        state.settings.night = !state.settings.night;
        state.minutes = state.settings.night ? 8 * 60 + 25 : 12 * 60;
        sfx('click');
        renderMenuSheet();
      },
      onHaptics: () => {
        state.settings.haptics = !(state.settings.haptics !== false);
        setHaptics(state.settings.haptics);
        triggerHaptic('light');
        sfx('click');
        renderMenuSheet();
        save();
      },
      onQuality: (quality) => {
        state.settings.quality = quality;
        applyQuality();
        sfx('click');
        renderMenuSheet();
      },
      onSeason: (index) => setSeason(index),
      onSupport: () => supportAuthor(),
      onUpdates: () => openUpdates(),
      onCheck: () => {
        const problems = checkGame();
        if (problems.length) {
          sfx('error');
          ui.toast(`Проблем: ${problems.length}`);
        } else {
          sfx('harvest');
          ui.toast('Проверка пройдена: игра и данные в порядке');
        }
        renderMenuSheet();
      },
      onSave: () => {
        writeSave();
        ui.toast('Игра сохранена');
        sfx('coin');
      },
      onReset: () => confirmReset(),
    }
  );
}

// A self-check of the data and the models the game relies on. The same checks
// run on GitHub in tools/check.js, before a broken build can reach the phone.
function checkGame() {
  const problems = [];
  for (const [id, d] of Object.entries(BUILD)) {
    if (!d.levels || !d.levels.length) problems.push(`${id}: нет уровней`);
    else if (typeof d.levels[0].cost !== 'object') problems.push(`${id}: нет цены`);
    if (!(d.r > 0)) problems.push(`${id}: нет радиуса`);
  }
  for (const q of QUESTS) {
    try {
      const value = q.value(state);
      if (!Number.isFinite(value)) problems.push(`задание: ${q.text}`);
    } catch (e) {
      problems.push(`задание: ${q.text}`);
    }
  }
  const factories = [
    'createPlot', 'createCoop', 'createPen', 'createBarn', 'createWell',
    'createMarket', 'createCottage', 'createVillager', 'createLivestock',
    'createRain', 'createBuildGrid', 'createMarker',
  ];
  for (const name of factories) {
    if (typeof M[name] !== 'function') problems.push(`модель: ${name}`);
  }
  // The ground carries its kind in userData; Object3D.type only says 'Mesh'.
  if (!scene.children.some((o) => o.userData.type === 'ground')) problems.push('на карте нет земли');
  for (const key of STORE_KEYS) {
    if (!RES[key]) problems.push(`ресурс: ${key}`);
  }
  return problems;
}

function openSheet(name) {
  const current = ui.currentSheet();
  ui.showSheet(current === name ? null : name);
  const sheet = ui.currentSheet();
  if (sheet === 'build') {
    yardMode = false;
    if (buildCat === 'yard') buildCat = 'farm';
    if (!hintShown && state.settings.hints) {
      hintShown = true;
      ui.toast('Выбери постройку, двигай карту пальцем, затем «Поставить»');
    }
    if (!marker) createMarker();
    showMarkerIfPossible();
    markerUnderCrosshair();
    updateGhost();
  }
  setGridVisible(sheet === 'build');
  if (ui.currentSheet() !== 'build' && ghost) ghost.visible = false;
  render();
}

// House and world -------------------------------------------------------------

let house = null;
const announcers = [];
let fireLight = null; // the campfire's one warm light for the evening
const anims = [];
const regrowList = [];
const markers = [];

function rebuildHouse() {
  if (house) {
    dropSnowCap(house);
    scene.remove(house);
  }
  house = M.createHouse(state.house);
  house.position.set(-5, 0, -1);
  house.userData.type = 'house';
  M.aoDisc(house, 2.4);
  scene.add(house);
  addBlocker(-5, -1, 1.8, house);
}

function createMarker() {
  marker = M.createMarker();
  scene.add(marker);
  hasMarker = false;
}

// The faint placement grid only exists while the build sheet is open.
let buildGrid = null;
function setGridVisible(on) {
  if (!buildGrid) {
    buildGrid = M.createBuildGrid(40, 1);
    scene.add(buildGrid);
  }
  buildGrid.visible = on;
}

// Leaves build mode completely: no ring, no ghost and no grid on the map.
function stopBuilding() {
  pickedOption = false;
  hasMarker = false;
  if (marker) marker.visible = false;
  if (ghost) ghost.visible = false;
  setGridVisible(false);
}

function showMarkerIfPossible() {
  if (!marker || ui.currentSheet() !== 'build' || buildCat === 'yard') {
    // the "yard" tab is a removal tool: no ghost and no green ring on the map
    if (marker) marker.visible = false;
    return;
  }
  if (!hasMarker) {
    marker.position.set(target.x, 0, target.z);
    hasMarker = true;
  }
  marker.visible = true;
  refreshMarker();
  updateGhost();
}

function refreshMarker() {
  const ok = canPlaceAt(marker.position.x, marker.position.z);
  M.setMarker(marker, ok, BUILD[buildKind].r);
  marker.rotation.y = buildRot;
}

function moveMarker(x, z) {
  marker.position.set(x, 0, z);
  hasMarker = true;
  refreshMarker();
  updateGhost();
}

// Gathering -----------------------------------------------------------------

function gather(rec) {
  if (!rec || rec.gone) return;
  // A palm or a bush comes as a group with its own position, not as an instance.
  const x = rec.parts ? rec.x : rec.position.x;
  const z = rec.parts ? rec.z : rec.position.z;
  const isTree = rec.type === 'tree';
  const big = rec.s > 1.05;
  const cost = isTree ? (big ? ENERGY_COST.tree + 1 : ENERGY_COST.tree) : ENERGY_COST.stone;
  // a big tree gives a bigger load, so a barn fills with wood and not with trips
  const amount = isTree ? (big ? 7 : 4) : 2;
  const pos = new THREE.Vector3(x, 1.2, z);
  if (!payEnergy(cost, pos)) return;
  gain(isTree ? 'wood' : 'stone', amount, pos);
  addXp(XP.gather, pos);
  burst(pos, isTree ? 'leaf' : 'dust', isTree ? 10 : 8);
  sfx(isTree ? 'chop' : 'mine');
  removeWorldObject(rec, isTree ? 20 : 26);
  // the wood of the island is not spent for good: a young tree grows near the
  // felled one, so the forest is always there for the next load
  if (isTree && Math.random() < 0.65) sproutTree(x, z);
  render();
  save();
}

function removeWorldObject(rec, delay) {
  // A tree or a stone is an instance record; a palm or a bush is a plain group.
  if (rec.parts) hideProp(rec);
  else {
    rec.userData.gone = true;
    scene.remove(rec);
  }
  regrowList.push({ rec, at: gameTime + delay });
}

function updateRegrow() {
  for (let i = regrowList.length - 1; i >= 0; i--) {
    const r = regrowList[i];
    if (gameTime < r.at) continue;
    if (!spaceFreeFor(r.rec)) {
      r.at = gameTime + 10;
      continue;
    }
    if (r.rec.parts) showProp(r.rec);
    else if (!r.rec.parent) {
      r.rec.userData.gone = false;
      scene.add(r.rec);
    }
    regrowList.splice(i, 1);
  }
}

// A spot is free for regrowth when nothing is built on it.
function spaceFreeFor(rec) {
  if (!rec.parts) return true; // a palm or a bush simply comes back
  return spaceFree(rec.x, rec.z, 0.6);
}

// Camera ------------------------------------------------------------------

function resize() {
  // The canvas covers the screen with CSS; size the buffer from the canvas
  // itself, so an iOS toolbar never leaves a strip of page background below.
  const w = canvas.clientWidth || window.innerWidth;
  const h = canvas.clientHeight || window.innerHeight;
  renderer.setSize(w, h, false);
  updateProjection();
}

// Zoom only changes the frustum: the drawing buffer is never reallocated.
function updateProjection() {
  const w = canvas.clientWidth || window.innerWidth;
  const h = canvas.clientHeight || window.innerHeight;
  const aspect = w / h;
  camera.left = (-zoom * aspect) / 2;
  camera.right = (zoom * aspect) / 2;
  camera.top = zoom / 2;
  camera.bottom = -zoom / 2;
  camera.updateProjectionMatrix();
}

function placeCamera() {
  camera.position.copy(target).add(camOffset());
  camera.lookAt(target);
  camera.updateMatrixWorld();
  // The one sun climbs with the clock: long shadows at dawn and dusk, short at
  // noon. It keeps turning with the camera, so a turned view keeps its modelling.
  sunPos.set(SUN_OFFSET.x, 8 + 22 * sunLift(), SUN_OFFSET.z).applyAxisAngle(UP_AXIS, camYaw - Math.PI / 4);
  sun.position.copy(target).add(sunPos);
  sun.target.position.copy(target);
  sun.target.updateMatrixWorld();
}

// The camera circles its target; shared vectors keep the loop allocation-free.
const camPos = new THREE.Vector3();
const sunPos = new THREE.Vector3();
const UP_AXIS = new THREE.Vector3(0, 1, 0);
const skyTmp = new THREE.Color();
const sunTmp = new THREE.Color();
const sunTmp2 = new THREE.Color();

function camOffset() {
  const d = 34;
  return camPos.set(
    Math.cos(camYaw) * Math.cos(camPitch) * d,
    Math.sin(camPitch) * d,
    Math.sin(camYaw) * Math.cos(camPitch) * d
  );
}

function pinchDist() {
  const [a, b] = [...pointers.values()];
  return Math.hypot(a.x - b.x, a.y - b.y);
}

const panRight = new THREE.Vector3();
const panAway = new THREE.Vector3();
const panStep = new THREE.Vector3();

function pan(dx, dy) {
  const k = zoom / window.innerHeight;
  // Screen axes on the ground, turned with the camera, so a finger always
  // drags the map the way it moves.
  panRight.set(Math.cos(camYaw - Math.PI / 2), 0, Math.sin(camYaw - Math.PI / 2));
  panAway.set(-Math.cos(camYaw), 0, -Math.sin(camYaw));
  panStep.set(0, 0, 0)
    .addScaledVector(panRight, -dx * k)
    .addScaledVector(panAway, (dy * k) / Math.sin(camPitch));
  goal.add(panStep);
  clampTarget();
}

function clampTarget() {
  // Keep the island comfortably in frame: the view never slides off to empty sea.
  const lim = Math.max(14, 34 - zoom * 0.12);
  goal.x = THREE.MathUtils.clamp(goal.x, -lim, lim);
  goal.z = THREE.MathUtils.clamp(goal.z, -lim, lim);
}

// Zoom limits: close enough to see a bed, never so far that the map floats
// in empty water. The cap depends on the screen shape.
const ZOOM_MIN = 12;
// The furthest view still shows the island and its shore, but leaves a good look
// at the whole bay instead of a close-up. The cap follows the screen shape.
function zoomMax() {
  const aspect = window.innerWidth / window.innerHeight;
  return Math.min(60, 44 * Math.max(1, 1 / aspect));
}

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY });
  if (pointers.size === 1) moved = false;
  if (pointers.size === 2) {
    pinchStart = pinchDist();
    zoomStart = zoom;
    twistStart = null;
    pitchStart = null;
    moved = true;
  }
});

canvas.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x;
  const dy = e.clientY - p.y;
  p.x = e.clientX;
  p.y = e.clientY;
  if (pointers.size === 1) {
    if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) > 10) moved = true;
    // One finger always pans the map, in build mode too: the ghost stays
    // under the crosshair in the middle of the screen.
    if (moved) pan(dx, dy);
  } else if (pointers.size === 2 && pinchStart > 0) {
    zoom = THREE.MathUtils.clamp((zoomStart * pinchStart) / pinchDist(), ZOOM_MIN, zoomMax());
    updateProjection();
    const list = [...pointers.values()];
    const angle = Math.atan2(list[1].y - list[0].y, list[1].x - list[0].x);
    if (twistStart === null) {
      twistStart = angle;
    } else {
      let turn = angle - twistStart;
      if (turn > Math.PI) turn -= Math.PI * 2;
      if (turn < -Math.PI) turn += Math.PI * 2;
      // A dead zone keeps a plain pinch from spinning the map.
      if (Math.abs(turn) > 0.02) {
        yawGoal -= turn;
        twistStart = angle;
      }
    }
  }
});

canvas.addEventListener('pointerup', (e) => {
  if (!pointers.has(e.pointerId)) return;
  const wasTap = pointers.size === 1 && !moved;
  pointers.delete(e.pointerId);
  if (pointers.size < 2) {
    pinchStart = 0;
    twistStart = null;
    pitchStart = null;
  }
  if (pointers.size === 0) moved = false;
  if (wasTap) onTap(e.clientX, e.clientY);
});
canvas.addEventListener('pointercancel', (e) => pointers.delete(e.pointerId));

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  zoom = THREE.MathUtils.clamp(zoom + e.deltaY * 0.03, ZOOM_MIN, zoomMax());
  updateProjection();
}, { passive: false });

const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const centerNdc = new THREE.Vector2(0, 0);
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const groundHit = new THREE.Vector3();

// The ground point under the middle of the screen, where the ghost sits.
function markerUnderCrosshair() {
  if (!marker) return;
  ray.setFromCamera(centerNdc, camera);
  if (!ray.ray.intersectPlane(groundPlane, groundHit)) return;
  const x = Math.round(groundHit.x);
  const z = Math.round(groundHit.z);
  if (hasMarker && x === marker.position.x && z === marker.position.z) return;
  moveMarker(x, z);
  ui.setPlaceEnabled(canPlaceAt(x, z));
}

// Screen pixels to the camera's space. The canvas rectangle is used, not the
// window: in a Telegram full-screen view the window is taller than the canvas,
// and the tap would land somewhere else entirely (a tree across the map).
function setNdc(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  ndc.set(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1
  );
  return ndc;
}

function pick(clientX, clientY, types) {
  ray.setFromCamera(setNdc(clientX, clientY), camera);
  for (const hit of ray.intersectObjects(scene.children, true)) {
    let o = hit.object;
    while (o && !o.userData.type) o = o.parent;
    if (o && (!types || types.includes(o.userData.type))) return { obj: o, point: hit.point, instanceId: hit.instanceId };
  }
  return null;
}

// Takes away a building, a trail, a fence, or a tree and stone under the finger.
function removeSiteAt(clientX, clientY) {
  ray.setFromCamera(setNdc(clientX, clientY), camera);
  for (const hit of ray.intersectObjects(scene.children, true)) {
    let node = hit.object;
    while (node && !node.userData.type) node = node.parent;
    if (node && node.userData.type === 'building') {
      const b = state.buildings.find((x) => x.mesh === node);
      if (b) {
        sellBuilding(b);
        return;
      }
    }
    if (node && node.userData.type === 'decor') {
      const id = node.userData.decorId;
      scene.remove(node);
      if (id && !state.removedDecor.includes(id)) state.removedDecor.push(id);
      ui.toast('Убрано');
      sfx('mine');
      render();
      save();
      return;
    }
    const p = hit.point;
    if (!p) continue;
    // A fence segment close to the tap.
    const rec = nearestSiteRecord(p.x, p.z);
    if (rec) {
      removeSiteRecord(rec.id);
      buildSiteProps(scene); // the fence is drawn again without the segment
      floatText(new THREE.Vector3(rec.x, 0.6, rec.z), '− забор', '#ffe7c4');
      sfx('mine');
      save();
      return;
    }
    // A tree or a stone: clearing it also frees the ground under it.
    const prop = removePropNear(p.x, p.z);
    if (prop) {
      floatText(new THREE.Vector3(prop.x, 1, prop.z), prop.type === 'stone' ? '− камень' : '− дерево', '#ffe7c4');
      burst(new THREE.Vector3(prop.x, 0.8, prop.z), prop.type === 'stone' ? 'dust' : 'leaf', 8);
      sfx('chop');
      save();
      return;
    }
  }
  ui.toast('Нажми на постройку, забор, дерево или камень');
}

function onTap(clientX, clientY) {
  if (MAINTENANCE_MODE) return; // the island is closed for works
  sfx('click');
  if (yardMode) {
    // "Участок" is a removal tool: the sheet is closed, everything is visible.
    removeSiteAt(clientX, clientY);
    return;
  }
  if (ui.currentSheet() === 'build') {
    const ground = pick(clientX, clientY, ['ground']);
    if (!ground) {
      ui.toast('Нажми на землю');
      return;
    }
    const x = Math.round(ground.point.x * 2) / 2;
    const z = Math.round(ground.point.z * 2) / 2;
    if (hasMarker && Math.hypot(x - marker.position.x, z - marker.position.z) < 0.6 && canPlaceAt(x, z)) {
      placeBuilding();
      return;
    }
    moveMarker(x, z);
    renderBuildSheet();
    return;
  }
  const hit = pick(clientX, clientY);
  const type = hit ? hit.obj.userData.type : null;

  if (moving) {
    const ground = pick(clientX, clientY, ['ground']);
    if (!ground) return ui.toast('Нажми на землю');
    const x = Math.round(ground.point.x * 2) / 2;
    const z = Math.round(ground.point.z * 2) / 2;
    if (!canBuild(x, z, moving.def.r)) {
      sfx('error');
      return ui.toast('Здесь нельзя');
    }
    removeBlocker(moving.mesh);
    moving.x = x;
    moving.z = z;
    moving.mesh.position.set(x, 0, z);
    addBlocker(x, z, moving.def.r * 0.95, moving.mesh);
    moving = null;
    ui.toast('Перенесено');
    sfx('build');
    render();
    save();
    return;
  }

  if (!hit || type === 'ground') {
    // Closing the sheet takes the ring, the ghost and the grid off the map.
    if (ui.currentSheet()) {
      ui.showSheet(null);
      stopBuilding();
      return;
    }
    // A finger is wider than a small coop: a tap close to a building opens it.
    const near = nearestBuildingAt(clientX, clientY);
    if (near) tapBuilding(near.mesh);
    return;
  }
  if (hit.obj.isInstancedMesh) {
    const rec = instanceRecord(hit.obj, hit.instanceId);
    if (rec) gather(rec);
    return;
  }
  if (type === 'tree' || type === 'stone') gather(hit.obj);
  else if (type === 'animal') tapAnimal(hit.obj);
  else if (type === 'building') tapBuilding(hit.obj);
  else if (type === 'event') {
    // A find on the shore or on the meadow: coins, and often a load of goods.
    const r = 40 + Math.floor(Math.random() * 50);
    state.res.coins += r;
    let extra = '';
    if (Math.random() < 0.5) {
      const kinds = ['wood', 'stone', 'planks', 'egg', 'wool', 'honey'];
      const k = kinds[Math.floor(Math.random() * kinds.length)];
      const n = 3 + Math.floor(Math.random() * 4);
      addRes(k, n);
      extra = ` и ${n} ${resName(k, n)}`;
    }
    addXp(20);
    scene.remove(hit.obj);
    ui.toast(`Находка: +${r} монет${extra}`);
    sfx('coin');
    render();
    save();
  }
  else if (type === 'house') openHouse();
  else if (type === 'zonesign') {
    ui.showSheet('map');
    renderMapSheet();
  }
}

function tapAnimal(mesh) {
  const a = state.animals.find((x) => x.mesh === mesh);
  if (!a) return;
  if (a.ready) collectAnimal(a);
  else if (!a.fed) feedAnimal(a);
  else ui.toast(`Растёт ${Math.round((a.t / animalTime(a)) * 100)}%`);
}

function tapBuilding(mesh) {
  const b = state.buildings.find((x) => x.mesh === mesh);
  if (!b) return;
  if (b.def.crop && b.data.progress >= 1) {
    harvestPlot(b);
    return;
  }
  openBuilding(b);
}

// The living starter farm ----------------------------------------------------

const glowProps = []; // lanterns and anything with lit windows
const villagers = [];
const butterflies = [];
let siteDecorDone = false;
const badges = new Map();
let ghost = null;

// The nearest land point in a direction from the island centre.
function shorePoint(theta) {
  const cx = Math.cos(theta);
  const cz = Math.sin(theta);
  for (let r = 70; r > 6; r -= 0.5) {
    if (coastDist(cx * r, cz * r) > 1.6) return { x: cx * r, z: cz * r };
  }
  return { x: cx * 18, z: cz * 18 };
}

// Yard props get a stable id in the order they are placed, so one the player
// takes away stays away after a reload.
const decorProps = [];
let decorId = 0;

function placeDecor(obj, x, z, rot, type) {
  const id = `d${decorId++}`;
  obj.userData.decorId = id;
  if (state.removedDecor.includes(id)) return obj;
  obj.traverse((o) => {
    if (o.isMesh) o.castShadow = false;
  });
  obj.position.set(x, 0, z);
  obj.rotation.y = rot === undefined ? Math.random() * Math.PI * 2 : rot;
  obj.userData.type = 'decor';
  if (type) obj.userData.type = type;
  scene.add(obj);
  decorProps.push(obj);
  if (obj.userData.glows) glowProps.push(obj);
  return obj;
}

// A line of fence posts and rails, also instanced, with stable ids.
function fenceLine(name, x1, z1, x2, z2) {
  const len = Math.hypot(x2 - x1, z2 - z1);
  const n = Math.max(1, Math.round(len / 1.5));
  const rot = Math.atan2(-(z2 - z1), x2 - x1);
  for (let i = 0; i < n; i++) {
    const k = (i + 0.5) / n;
    addFenceSegment(x1 + (x2 - x1) * k, z1 + (z2 - z1) * k, rot, `${name}-${i}`);
  }
}


// A short line under the name of a building card.
function bonusText(id, def) {
  const d = def.levels[0];
  if (def.crop) return `Урожай ${d.yield} · рост ${Math.round(d.grow)} с`;
  if (def.animal) return `${d.cap} мест · ${RES[ANIMALS[def.animal].product].name}`;
  if (def.craft) {
    const recipe = CRAFT[id];
    return `${recipe.verb}: ${Object.keys(recipe.outputs).map((k) => RES[k].name).join(', ')}`;
  }
  if (def.growth) return `Рост грядок +${Math.round(d.bonus * 100)}%`;
  if (id === 'storage') return `Склад +${d.cap}`;
  if (id === 'dock') return `Счастье +${d.mood} · лодка`;
  if (id === 'plaza') return `Счастье +${d.mood}`;
  if (d.mood) return `Счастье +${d.mood}`;
  return 'Украшение фермы';
}

// A translucent copy of the chosen building, moved around the grid.
function updateGhost() {
  const want = ui.currentSheet() === 'build' && buildCat !== 'yard' && hasMarker && marker;
  if (!want) {
    if (ghost) ghost.visible = false;
    return;
  }
  if (!ghost || ghost.userData.kind !== buildKind) {
    if (ghost) scene.remove(ghost);
    ghost = M.ghostOf(meshFor(buildKind, 1));
    ghost.userData.kind = buildKind;
    scene.add(ghost);
  }
  ghost.visible = true;
  ghost.position.set(marker.position.x, 0.03, marker.position.z);
  ghost.rotation.y = buildRot;
}

// Farmhands walk the trails of the starting valley, so nobody crosses a fence.
const VILLAGER_ROUTE = [
  { x: -3, z: 0 }, { x: -1, z: 0 }, { x: 0, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 1 },
  { x: 1, z: 2 }, { x: 2, z: 3 }, { x: 3, z: 3 }, { x: 1, z: 2 }, { x: 1, z: 1 },
  { x: 2, z: 1 }, { x: 3, z: 1 }, { x: 1, z: 1 }, { x: -1, z: -1 }, { x: -2, z: -2 },
  { x: -3, z: -2 }, { x: -2, z: -2 }, { x: -1, z: -1 }, { x: -1, z: 0 },
];

function spawnVillager(routes = VILLAGER_ROUTE) {
  const mesh = M.createVillager(villagers.length);
  mesh.traverse((o) => {
    if (o.isMesh) o.castShadow = false;
  });
  mesh.position.set(routes[0].x, 0, routes[0].z);
  scene.add(mesh);
  villagers.push({
    mesh,
    routes,
    i: 1 % routes.length,
    wait: Math.random() * 2,
    speed: 0.9 + Math.random() * 0.45,
  });
}

function updateVillagers(dt, t) {
  for (const v of villagers) {
    const mesh = v.mesh;
    if (v.wait > 0) {
      v.wait -= dt;
      // idle: turn slowly to look around
      mesh.rotation.y += Math.sin(t * 0.6 + v.i) * dt * 0.5;
      M.animateVillager(mesh, t, false);
      continue;
    }
    const p = v.routes[v.i];
    const dx = p.x - mesh.position.x;
    const dz = p.z - mesh.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.2) {
      v.i = (v.i + 1) % v.routes.length;
      v.wait = 1.2 + Math.random() * 2.6;
      continue;
    }
    const step = Math.min(d, v.speed * dt);
    mesh.position.x += (dx / d) * step;
    mesh.position.z += (dz / d) * step;
    // face the direction of travel, turning smoothly
    const want = Math.atan2(dx, dz);
    let diff = want - mesh.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    mesh.rotation.y += diff * Math.min(1, dt * 8);
    M.animateVillager(mesh, t, true);
  }
}

// A small button over a building: progress or a ready product.
function badgeEl(b) {
  let el = badges.get(b);
  if (!el) {
    el = document.createElement('button');
    el.className = 'badge3d';
    el.addEventListener('click', () => {
      // A tap on the badge does the thing the badge shows: it collects the eggs
      // of an animal house in one touch, or opens the house to feed it.
      if (b.def.animal) {
        const ready = state.animals.filter((a) => a.homeId === b.mesh.uuid && a.ready);
        if (ready.length) {
          for (const a of ready) collectAnimal(a, true);
          return;
        }
        tapBuilding(b.mesh);
        return;
      }
      if (b.data.craft) craftAction(b);
      else if (b.def.crop) harvestPlot(b);
    });
    document.getElementById('float').appendChild(el);
    badges.set(b, el);
  }
  return el;
}

// Badges are cheap to place, so they follow the camera exactly.
// Animals ask this before walking somewhere: open ground, but their own pen is fine.
function freeForAnimal(x, z, homeMesh) {
  if (!spaceFree(x, z, 0.45, homeMesh)) return false;
  return animalSpotOk(x, z);
}

// Animals never stand in a vegetable bed: they are pushed out of the plot.
function keepOutOfPlots(mesh) {
  for (const b of state.buildings) {
    if (!b.def.crop) continue;
    const dx = mesh.position.x - b.x;
    const dz = mesh.position.z - b.z;
    if (Math.abs(dx) > 1.6 || Math.abs(dz) > 1.3) continue;
    // push out along the shorter side
    if (Math.abs(dx) / 1.6 > Math.abs(dz) / 1.3) mesh.position.x = b.x + Math.sign(dx || 1) * 1.7;
    else mesh.position.z = b.z + Math.sign(dz || 1) * 1.4;
  }
}

// The info panel and the quick-collect button, looked up once: getElementById
// on every frame is wasted work.
const infoEl = document.getElementById('info');
const quickEl = document.getElementById('quick');

function updateBadges() {
  // The labels follow the map in the very same frame as the camera, with
  // subpixel positions: no timer, no lag and no rounding to whole pixels.
  const hidden = Boolean(ui.currentSheet()) || !infoEl.hidden;
  if (hidden) {
    // nothing of the map is visible: no label has to be placed at all
    for (const el of badges.values()) el.style.display = 'none';
    if (quickEl) quickEl.hidden = true;
    return;
  }
  if (quickEl) {
    const ready = readyOnFarm();
    quickEl.hidden = ready === 0;
    if (ready) quickEl.textContent = `Собрать (${ready})`;
  }
  for (const b of state.buildings) {
    const st = b.data.craft;
    let icon = null;
    let text = '';
    let ready = false;
    if (st) {
      icon = CRAFT[b.id].icon;
      if (st.ready) ready = true;
      else if (st.busy) text = `${Math.round((st.t / st.total) * 100)}%`;
      else icon = null;
    } else if (b.def.crop && b.data.progress >= 1) {
      icon = CROPS[b.def.crop].icon;
      ready = true;
    } else {
      // a farmhand who cannot work shows it over his building: waiting or rest
      const w = state.workers.find((x) => x.building === b.mesh.uuid);
      if (w && w.idle) {
        icon = 'bolt';
        text = w.idle === 'rest' ? '💤' : '⏳';
      }
    }
    const el = badges.get(b);
    if (!icon) {
      if (el) el.style.display = 'none';
      continue;
    }
    const node = badgeEl(b);
    const stateKey = icon + (ready ? '!' : text);
    if (node.dataset.key !== stateKey) {
      node.dataset.key = stateKey;
      node.innerHTML = `<span class="ico">${ICONS[icon]}</span>${ready ? '' : `<span>${text}</span>`}`;
    }
    node.classList.toggle('ready', ready);
    if (hidden) {
      node.style.display = 'none';
      continue;
    }
    const p = project(b.x, 1.7, b.z);
    // keep the label clear of the HUD on top and the dock at the bottom
    if (p.y < 150 || p.y > window.innerHeight - 110 || p.x < 0 || p.x > window.innerWidth) {
      node.style.display = 'none';
      continue;
    }
    if (node.style.display === 'none') node.style.display = 'flex';
    // Write the transform every frame in subpixel precision, on the GPU layer.
    node.style.transform = `translate3d(${p.x.toFixed(2)}px, ${p.y.toFixed(2)}px, 0) translate(-50%, -100%)`;
  }

  // Animals speak before the player looks into the building: a feed icon while
  // one is hungry, the product icon pulsing when something is ready to collect.
  for (const b of state.buildings) {
    if (!b.def.animal) continue;
    let count = 0;
    let ready = false;
    let hungry = false;
    for (const a of state.animals) {
      if (a.homeId !== b.mesh.uuid) continue;
      count++;
      if (a.ready) ready = true;
      else if (!a.fed) hungry = true;
    }
    if (!count) continue;
    const icon = ready ? ANIMALS[b.def.animal].icon : hungry ? 'wheat' : null;
    const node = badgeEl(b);
    if (!icon) {
      node.style.display = 'none';
      continue;
    }
    const key = icon + (ready ? '!' : '?');
    if (node.dataset.key !== key) {
      node.dataset.key = key;
      node.innerHTML = `<span class="ico">${ICONS[icon]}</span>`;
    }
    node.classList.toggle('ready', ready);
    const p = project(b.x, 2.0, b.z);
    if (p.y < 150 || p.y > window.innerHeight - 110 || p.x < 0 || p.x > window.innerWidth) {
      node.style.display = 'none';
      continue;
    }
    node.style.display = 'flex';
    node.style.transform = `translate3d(${p.x.toFixed(2)}px, ${p.y.toFixed(2)}px, 0) translate(-50%, -100%)`;
  }
}

// Windows, lanterns and the house glow as the evening comes.
function updateGlow(night) {
  for (const b of state.buildings) M.setGlow(b.mesh, night);
  if (house) M.setGlow(house, night);
  for (const o of glowProps) M.setGlow(o, night);
}

// A dusting of snow on the roofs: one thin white slab per building, sized from
// its own bounds. Built only when snow starts, never measured per frame.
const snowCaps = new Map();

// A light cap of snow on the roof: it is sized from the widest mesh of the
// building (its roof), never from a mast or smoke above it, so it lies on the
// tiles instead of floating in the air.
function snowCapFor(mesh) {
  const whole = new THREE.Box3().setFromObject(mesh);
  const span = new THREE.Vector3();
  whole.getSize(span);
  // roofs live in the upper half of a building, the stone footing does not
  const cut = whole.min.y + span.y * 0.55;
  const box = new THREE.Box3();
  const size = new THREE.Vector3();
  let widest = null;
  mesh.traverse((o) => {
    if (!o.isMesh) return;
    box.setFromObject(o);
    if (box.max.y < cut) return;
    box.getSize(size);
    const area = size.x * size.z;
    if (!widest || area > widest.area) {
      widest = {
        area,
        w: size.x,
        d: size.z,
        y: box.max.y,
        cx: (box.min.x + box.max.x) / 2,
        cz: (box.min.z + box.max.z) / 2,
      };
    }
  });
  if (!widest) return null;
  const cap = new THREE.Mesh(
    new THREE.BoxGeometry(widest.w * 0.86, 0.08, widest.d * 0.86),
    M.mat('#edf3f1')
  );
  cap.position.set(widest.cx, widest.y + 0.02, widest.cz);
  cap.castShadow = false;
  return cap;
}

function dropSnowCap(mesh) {
  const cap = snowCaps.get(mesh);
  if (!cap) return;
  scene.remove(cap);
  snowCaps.delete(mesh);
}

function updateSnowCaps() {
  const on = seasonDef().id === 'winter' || state.weather.kind === 'snow';
  for (let i = -1; i < state.buildings.length; i++) {
    const mesh = i < 0 ? house : state.buildings[i].mesh;
    if (!mesh) continue;
    const cap = snowCaps.get(mesh);
    if (on && !cap) {
      const newCap = snowCapFor(mesh);
      if (!newCap) continue;
      scene.add(newCap);
      snowCaps.set(mesh, newCap);
    } else if (!on && cap) {
      dropSnowCap(mesh);
    }
  }
}

// Trails, fences, lamps and butterflies: always rebuilt, saved or not.
function setupSiteDecor() {
  if (siteDecorDone) return;
  siteDecorDone = true;
  // The player's own removals, from the save, take effect before anything else.
  applyRemovedSiteIds(pendingRemovedSite);
  buildSiteProps(scene);
  buildMeadow(scene);

  // A new farm starts with the house alone: a couple of residents and the
  // meadow, nothing else. Trails, fences and decor are the player's to build.
  spawnVillager();
  spawnVillager();
}

// Animals are never given for free: the player buys each one, at its own level.

// A cat and a dog wander the yard, so the farm feels lived in.
const pets = [];
function spawnPets() {
  if (pets.length) return;
  const spots = [['cat', -3.4, 1.8], ['dog', -1.2, -0.6]];
  for (const [kind, x, z] of spots) {
    const mesh = M.createPet(kind);
    mesh.position.set(x, 0, z);
    mesh.userData.type = 'pet';
    mesh.userData.home = { x, z, r: 5 };
    mesh.userData.tx = x;
    mesh.userData.tz = z;
    mesh.traverse((o) => {
      if (o.isMesh) o.castShadow = false;
    });
    M.aoDisc(mesh, 0.3);
    scene.add(mesh);
    pets.push(mesh);
  }
}

function setupStarterFarm() {
  setupSiteDecor();
  // A new island starts with the house alone: everything else is the player's.
}

// Save and load ------------------------------------------------------------

let saveQueued = 0;

function save() {
  clearTimeout(saveQueued);
  saveQueued = setTimeout(writeSave, 400);
}

// Leaving the page must not lose the last seconds of play: a hidden or closed
// page saves at once, without waiting for the debounce or the 8-second tick.
function flushSave() {
  clearTimeout(saveQueued);
  writeSave();
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) flushSave();
});
window.addEventListener('pagehide', flushSave);

function writeSave() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      v: 3,
      lastActiveAt: Date.now(),
      res: state.res,
      stats: state.stats,
      level: state.level,
      xp: state.xp,
      house: state.house,
      mood: state.mood,
      energy: state.energy,
      minutes: state.minutes,
      quest: state.quest,
      zonesOpen: state.zonesOpen,
      research: state.research,
      workers: state.workers,
      removedDecor: state.removedDecor,
      gift: state.gift,
      season: state.season,
      seasonT: state.seasonT,
      milestones: state.milestones,
      tutorial: state.tutorial,
      lastBonus: state.lastBonus,
      daily: state.daily,
      refreshAt: state.refreshAt,
      weather: state.weather,
      settings: state.settings,
      zones: ZONES.map((z) => z.open),
      removedSite: removedSiteIds(),
      buildings: state.buildings.map((b) => ({
        id: b.id,
        x: b.x,
        z: b.z,
        level: b.level,
        rot: b.mesh.rotation.y,
        progress: b.data.progress || 0,
        craft: b.data.craft || null,
      })),
      animals: state.animals.map((a) => ({
        kind: a.kind,
        x: a.mesh.position.x,
        z: a.mesh.position.z,
        // the index of its own building, because a mesh uuid changes on reload
        home: state.buildings.findIndex((b) => b.mesh.uuid === a.homeId),
        fed: a.fed,
        ready: a.ready,
        t: a.t,
      })),
    }));
  } catch (e) {
    // A full storage quota only costs us this save, not the game.
  }
}

function loadSave() {
  let s = null;
  try {
    s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
  } catch (e) {
    s = null;
  }
  if (!s || s.v !== 3) return;
  Object.assign(state.res, s.res || {});
  // The old "cut stone" is gone: what was kept of it turns into plain stone.
  if (state.res.cutStone) {
    state.res.stone = (state.res.stone || 0) + state.res.cutStone * 2;
    delete state.res.cutStone;
  }
  Object.assign(state.stats, s.stats || {});
  state.level = s.level || 1;
  state.xp = s.xp || 0;
  state.house = s.house || 1;
  state.mood = typeof s.mood === 'number' ? s.mood : 55;
  state.energy = typeof s.energy === 'number' ? s.energy : 60;
  state.minutes = typeof s.minutes === 'number' ? s.minutes : 505;
  state.quest = s.quest || 0;
  state.zonesOpen = s.zonesOpen || 1;
  if (s.research) Object.assign(state.research, s.research);
  if (Array.isArray(s.workers) && s.workers.length) state.workers = s.workers;
  if (s.weather) Object.assign(state.weather, s.weather);
  if (Array.isArray(s.removedDecor)) state.removedDecor = s.removedDecor;
  state.gift = Boolean(s.gift);
  // The player's own season wins over the calendar; an old save has none and the
  // real month decides it. The season object must not shadow the save itself,
  // or the choice would be lost on every reload.
  const wanted = SEASONS.findIndex((one) => one.id === (s.settings && s.settings.season));
  state.season = wanted >= 0 ? wanted : realSeason();
  state.seasonT = typeof s.seasonT === 'number' ? s.seasonT : 0;
  state.milestones = Array.isArray(s.milestones) ? s.milestones : [];
  state.tutorial = typeof s.tutorial === 'number' ? s.tutorial : 0;
  state.lastBonus = typeof s.lastBonus === 'string' ? s.lastBonus : '';
  state.daily = s.daily && typeof s.daily === 'object' ? s.daily : null;
  state.refreshAt = typeof s.refreshAt === 'number' ? s.refreshAt : 0;
  const lastAt = typeof s.lastActiveAt === 'number' ? s.lastActiveAt : 0;
  pendingRemovedSite = Array.isArray(s.removedSite) ? s.removedSite : [];
  applyWeather(state.weather.kind);
  Object.assign(state.settings, s.settings || {});
  setSound(state.settings.sound);
  setHaptics(state.settings.haptics !== false);
  applyQuality();

  (s.zones || []).forEach((open, i) => {
    if (!open || !ZONES[i] || ZONES[i].open) return;
    for (const obj of openZone(scene, i)) {
      if (obj.parts) hideProp(obj);
      else {
        obj.userData.gone = true;
        scene.remove(obj);
      }
    }
  });

  for (const b of s.buildings || []) {
    if (!BUILD[b.id]) continue;
    addBuilding(b.id, b.x, b.z, b);
  }
  for (const a of s.animals || []) {
    if (!ANIMALS[a.kind]) continue;
    // An animal lives in its own building; free-range animals from an older save
    // have no home and simply leave.
    const home = typeof a.home === 'number' ? state.buildings[a.home] : null;
    if (!home) continue;
    spawnAnimal(a.kind, a.x, a.z, home.mesh.uuid, a);
  }
  // Everything is in the world: what the farm did while the player was away.
  if (lastAt) applyOffline(lastAt);
}

// ---------------------------------------------------------------------------
// Ежедневные задания, обучение, сезон и технические работы.

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

// The day's counters start at zero and are saved with the farm.
function dailyState() {
  const today = todayKey();
  if (!state.daily || state.daily.day !== today) {
    state.daily = {
      day: today,
      got: { wheat: 0, egg: 0, ordersDone: 0, fed: 0, built: 0 },
      claimed: [],
    };
  }
  return state.daily;
}

function bumpDaily(key, n = 1) {
  const daily = dailyState();
  if (key in daily.got) daily.got[key] += n;
}

const DAILY_TASKS = [
  { key: 'wheat', text: 'Собери 5 пшеницы', goal: 5, icon: 'wheat', reward: { coins: 60, xp: 40 } },
  { key: 'egg', text: 'Собери 3 яйца', goal: 3, icon: 'egg', reward: { coins: 70, xp: 45 } },
  { key: 'ordersDone', text: 'Выполни 3 заказа', goal: 3, icon: 'orders', reward: { coins: 90, xp: 60 } },
  { key: 'fed', text: 'Покорми животных 5 раз', goal: 5, icon: 'pen', reward: { coins: 60, xp: 40 } },
  { key: 'built', text: 'Построй 2 постройки', goal: 2, icon: 'build', reward: { coins: 80, xp: 50 } },
];

function dailyTasks() {
  const daily = dailyState();
  return DAILY_TASKS.map((t, index) => {
    const got = Math.min(t.goal, daily.got[t.key] || 0);
    return { ...t, index, got, done: got >= t.goal, claimed: daily.claimed.includes(t.key) };
  });
}

function claimDaily(index) {
  const task = dailyTasks()[index];
  if (!task || !task.done || task.claimed) return;
  dailyState().claimed.push(task.key);
  state.res.coins += task.reward.coins;
  addXp(task.reward.xp);
  sfx('coin');
  ui.toast(`Задание выполнено: +${task.reward.coins} монет`);
  render();
  save();
}

function renderTasksSheet() {
  ui.renderTasks(dailyTasks(), claimDaily);
}

// Справочник открывается вкладкой меню, а не отдельной панелью над картой.
function openGuide() {
  ui.setMenuTab('guide');
  ui.showSheet('menu');
  renderMenuSheet();
}

function guideData() {
  return {
    crops: Object.entries(CROPS).map(([id, c]) => ({
      icon: c.icon,
      name: c.name,
      note: `растёт ${c.grow} с · ${BUILD[`plot_${id}`] ? BUILD[`plot_${id}`].name : 'грядка'}`,
      open: true,
    })),
    animals: Object.entries(ANIMALS).map(([id, a]) => ({
      icon: a.icon,
      name: a.name,
      note: `корм: пшеница → ${RES[a.product].name} · ${BUILD[a.home].name} · ${a.level} ур.`,
      open: state.level >= a.level,
    })),
    craft: Object.entries(CRAFT).map(([id, r]) => ({
      icon: r.icon,
      name: r.name,
      note: `${Object.entries(r.inputs).map(([k, n]) => `${n} ${resName(k, n)}`).join(' + ')} → ${Object.entries(r.outputs).map(([k, n]) => `${n} ${resName(k, n)}`).join(', ')}`,
      open: (UNLOCK[id] || 1) <= state.level,
    })),
  };
}

// The season can be chosen in the menu: it applies at once, no reload. A tap on
// the season the farm already keeps still repaints it, so a snow that a save
// carried over never leaves a summer island under a winter picture.
function setSeason(index) {
  const season = SEASONS[index];
  if (!season) return;
  state.season = index;
  state.settings.season = season.id;
  document.body.dataset.season = season.id;
  // the weather of the new season comes first, so its air and its snow are
  // settled before the island is repainted in the season's colours
  applyWeather(weatherPick());
  applySeason(season.id);
  refreshWeatherChip();
  updateSnowCaps();
  ui.toast(`${season.icon} ${season.name}: остров переменился`);
  sfx('level');
  renderMenuSheet();
  render();
  save();
}

// The order board can be redrawn once in ORDER_REFRESH_SEC.
function refreshOrders() {
  // An inconvenient order is never a dead end: it can be redrawn for a few coins
  // while the free refresh is still on cooldown.
  const coins = 15;
  if (state.refreshAt > gameTime) {
    if (state.res.coins < coins) {
      const left = Math.ceil((state.refreshAt - gameTime) / 60);
      sfx('error');
      return ui.toast(`Обновить можно через ${left} мин или за ${coins} монет`);
    }
    state.res.coins -= coins;
    ui.toast(`Заказ обновлён: −${coins} монет`);
  } else {
    ui.toast('Заказы обновлены');
  }
  state.orders = [];
  for (let i = 0; i < ORDER_SLOTS; i++) state.orders.push(makeOrder(i));
  state.refreshAt = gameTime + ORDER_REFRESH_SEC;
  sfx('click');
  renderOrdersSheet();
  save();
}

// Onboarding: four steps that the player walks through by acting.
const TUTOR = [
  { icon: 'plot', text: 'Построй грядку: «Строить» → «Фермерство» → «Грядка моркови», затем поставь её на землю.' },
  { icon: 'carrot', text: 'Урожай созрел: нажми на грядку и собери морковь.' },
  { icon: 'coop', text: 'Построй курятник, купи курицу и покорми её — яйца приносят монеты.' },
  { icon: 'orders', text: 'Открой «Заказы», сдай товары и получи монеты.' },
  { icon: 'mood', text: 'Задания дня — в карточке под часами: за них дают монеты и опыт.' },
  { icon: 'coin', text: 'В «Меню» можно выбрать сезон острова и включить звук.' },
];

function showTutor(step) {
  const box = document.getElementById('tutor');
  if (!box) return;
  state.tutorial = step;
  if (step >= TUTOR.length) {
    box.hidden = true;
    ui.toast('Обучение пройдено: заказы, животные и задания ждут в меню');
    save();
    return;
  }
  const t = TUTOR[step];
  const ico = document.getElementById('tutor-ico');
  if (ico) ico.innerHTML = ICONS[t.icon] || ICONS.build;
  const text = document.getElementById('tutor-text');
  if (text) text.textContent = `Шаг ${step + 1} из ${TUTOR.length}: ${t.text}`;
  box.hidden = false;
  save();
}

function hideTutor() {
  const box = document.getElementById('tutor');
  if (box) box.hidden = true;
}

function tutorAdvance(step) {
  if (state.tutorial === step) showTutor(step + 1);
}

// A daily bonus for coming back to the farm.
function dailyBonus() {
  const today = todayKey();
  if (state.lastBonus === today) return;
  state.lastBonus = today;
  state.res.coins += DAILY_BONUS.coins;
  // a couple of free seeds, so the farm can never be stuck without crops
  state.res.wheat += FREE_SEEDS;
  state.energy = Math.min(maxEnergy(), state.energy + DAILY_BONUS.energy);
  addXp(DAILY_BONUS.xp);
  ui.toast(`Ежедневный бонус: +${DAILY_BONUS.coins} монет`);
  sfx('level');
  render();
  save();
}

// Maintenance: a screen over the game, with the field and the buttons closed.
function applyMaintenance() {
  if (!MAINTENANCE_MODE) return;
  document.body.classList.add('maint');
  const box = document.getElementById('maintenance');
  if (box) box.hidden = false;
  const text = document.getElementById('maint-text');
  if (text) text.textContent = MAINTENANCE_MESSAGE;
  document.getElementById('splash')?.remove();
}

// ---------------------------------------------------------------------------
// Офлайн-прогресс, быстрый сбор, чайки и подтверждение сброса.

// What the farm did while the player was away: crops and products finish, and the
// residents earn a little. At most eight hours count, so balance holds.
function applyOffline(lastAt) {
  const elapsed = Math.min(OFFLINE_MAX_SEC, Math.max(0, (Date.now() - lastAt) / 1000));
  if (elapsed < 300) return; // under five minutes is not worth a card
  let crops = 0;
  let products = 0;
  for (const b of state.buildings) {
    const d = levelDef(b);
    if (b.def.crop && b.data.progress < 1) {
      const crop = CROPS[b.def.crop];
      b.data.progress = Math.min(1, b.data.progress + elapsed / d.grow);
      M.setPlotProgress(b.mesh, b.data.progress, crop.leaf, crop.ripe);
      if (b.data.progress >= 1) crops++;
    }
    const st = b.data.craft;
    if (st && st.busy) {
      st.t += elapsed;
      if (st.t >= st.total) {
        st.busy = false;
        st.ready = true;
      }
    }
  }
  for (const a of state.animals) {
    if (a.fed && !a.ready) {
      a.t += elapsed;
      if (a.t >= animalTime(a)) {
        a.ready = true;
        products++;
      }
    }
  }
  const minutes = Math.floor(elapsed / 60);
  const coins = Math.min(240, Math.round(minutes * 0.5 * popMax()));
  const hours = Math.floor(elapsed / 3600);
  const mins = Math.floor((elapsed % 3600) / 60);
  const lines = [['Тебя не было', hours ? `${hours} ч ${mins} мин` : `${mins} мин`]];
  if (crops) lines.push(['Созрело грядок', String(crops)]);
  if (products) lines.push(['Готово продукции', String(products)]);
  if (coins) lines.push(['Жители заработали', `${coins} монет`]);
  ui.openInfo({
    title: 'Пока тебя не было',
    lines,
    actions: [{
      label: 'Забрать',
      onClick: () => {
        if (coins) state.res.coins += coins;
        state.energy = maxEnergy();
        ui.closeInfo();
        sfx('coin');
        render();
        save();
      },
    }],
  });
  sfx('coin');
}

// What the next level of a building changes, in one line.
function nextLevelText(b, next) {
  const now = levelDef(b);
  const parts = [];
  if (next.cap) parts.push(`мест ${now.cap} → ${next.cap}`);
  if (next.out) parts.push(`выход ${now.out} → ${next.out}`);
  if (next.yield) parts.push(`урожай ${now.yield} → ${next.yield}`);
  if (next.time) parts.push(`производство ${now.time} → ${next.time} с`);
  if (next.grow) parts.push(`рост ${now.grow} → ${next.grow} с`);
  if (next.bonus) parts.push(`рост +${Math.round(next.bonus * 100)}%`);
  if (next.mood) parts.push(`счастье +${next.mood}`);
  if (next.cut) parts.push(`скупка ${Math.round(next.cut * 100)}%`);
  if (next.res) parts.push(`жителей +${next.res}`);
  return parts.length ? parts.join(', ') : 'крепче и красивее';
}

// Everything that is ready on the farm, without the player looking for it.
function readyOnFarm() {
  let n = 0;
  for (const b of state.buildings) {
    if (b.def.crop && b.data.progress >= 1) n++;
    if (b.data.craft && b.data.craft.ready) n++;
  }
  for (const a of state.animals) if (a.ready) n++;
  return n;
}

function collectAll() {
  for (const b of state.buildings) {
    if (b.def.crop && b.data.progress >= 1) harvestPlot(b);
    if (b.data.craft && b.data.craft.ready) craftAction(b);
  }
  for (const a of state.animals) if (a.ready) collectAnimal(a, true);
  sfx('harvest');
  render();
  save();
}

// Three gulls circle over the bay: cheap, one draw call, moved by the clock.
const gulls = [];

function spawnGulls() {
  for (let i = 0; i < 3; i++) {
    const bird = M.createButterfly('#f4f7f8');
    bird.scale.setScalar(2.2);
    bird.userData.r = 15 + i * 5;
    bird.userData.fly = 9 + i * 2;
    scene.add(bird);
    gulls.push(bird);
  }
}

function animateGulls(t) {
  for (const g of gulls) {
    const a = t * 0.22 + g.userData.r;
    g.position.set(
      Math.cos(a) * g.userData.r,
      g.userData.fly + Math.sin(t * 0.8 + g.userData.r) * 0.7,
      Math.sin(a) * g.userData.r
    );
    M.animateButterfly(g, t * 2 + g.userData.r);
  }
}

// A reset needs a second tap: a saved farm is never lost by accident.
function confirmReset() {
  ui.openInfo({
    title: 'Сбросить прогресс?',
    lines: [['Ферма', 'будет удалена полностью'], ['Вернуть', 'будет нельзя']],
    actions: [{
      label: 'Да, стереть всё',
      danger: true,
      onClick: () => {
        try {
          localStorage.removeItem(SAVE_KEY);
        } catch (e) {
          // storage can be blocked: a reload still starts a new farm
        }
        location.reload();
      },
    }],
  });
}

// The building under a tap, or the closest one to that point on the ground: a
// finger is wider than a small coop, so a tap near it opens it too.
function nearestBuildingAt(clientX, clientY) {
  const hit = pick(clientX, clientY, ['ground']);
  if (!hit || !hit.point) return null;
  let best = null;
  let bestD = Infinity;
  for (const b of state.buildings) {
    const d = Math.hypot(b.x - hit.point.x, b.z - hit.point.z);
    if (d < bestD && d <= b.def.r + 1.4) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------

// Loading progress: the island is built in one synchronous pass, so each step sets
// the bar and yields once, letting the browser paint it before the next step.
function loadingStep(p, text) {
  const splash = document.getElementById('splash');
  if (splash) {
    splash.querySelector('.splash-bar i').style.width = `${Math.round(p * 100)}%`;
    splash.querySelector('.splash-sub').textContent = text;
  }
  return new Promise((done) => setTimeout(done, 16));
}

function hideSplash() {
  const splash = document.getElementById('splash');
  if (!splash) return;
  splash.classList.add('hide');
  setTimeout(() => splash.remove(), 700);
}

tgUser = initTelegram();
await loadingStep(0.05, 'Просыпаемся на острове…');
buildWorld(scene);
await loadingStep(0.35, 'Сажаем деревья и траву…');
loadSave();
document.body.dataset.season = seasonDef().id;
refreshWeatherChip();
rebuildHouse();
initFx(scene, camera);

// One rain cloud for the whole game: it follows the camera, no per-drop work.
const rain = M.createRain();
scene.add(rain);

// The evening's one real light: the warm windows of the house, cheap and small.
fireLight = new THREE.PointLight('#ffb469', 0, 12, 2);
fireLight.position.set(-5, 1.4, -1);
scene.add(fireLight);

for (let i = 0; i < ORDER_SLOTS; i++) state.orders.push(makeOrder(i));

await loadingStep(0.6, 'Ставим дом и жителей…');
setupStarterFarm();
// The saved season repaints the island, the meadow included, before the first frame.
applySeason(seasonDef().id);
glowNight = 1 - daylight();
updateGlow(glowNight);
// A save from another season may carry weather this season never has.
if (!SEASON_WEATHER[seasonDef().id][state.weather.kind]) {
  state.weather.kind = weatherPick();
  state.weather.t = 90;
}
applyWeather(state.weather.kind);

await loadingStep(0.85, 'Оживляем ферму…');
fillIcons();
setSound(state.settings.sound);
setHaptics(state.settings.haptics !== false);
window.addEventListener('pointerdown', () => startMusic(), { once: true });
applyQuality();
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 120));
if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
resize();
placeCamera();
render();

// The bar reaches the end, the card holds a moment, then the island shows.
await loadingStep(1, 'Готово');
setTimeout(hideSplash, 450);

ui.bindTabs({
  build: () => openSheet('build'),
  orders: () => openSheet('orders'),
  friends: () => openSheet('friends'),
  farm: () => openSheet('farm'),
  menu: () => openSheet('menu'),
});
ui.bindClose(() => {
  ui.showSheet(null);
  stopBuilding();
  render();
});
ui.bindBuildControls({
  onRotate: () => {
    buildRot = (buildRot + Math.PI / 4) % (Math.PI * 2);
    if (hasMarker) {
      marker.rotation.y = buildRot;
      refreshMarker();
    }
    sfx('click');
    renderBuildSheet();
  },
  onPlace: () => placeBuilding(),
  onCancel: () => {
    stopBuilding();
    ui.showSheet(null);
    sfx('click');
    render();
  },
});
ui.bindQuestClick(() => {
  ui.showSheet('tasks');
  renderTasksSheet();
  sfx('click');
});

// The «?» button opens the onboarding again, and the day's tasks after it.
document.getElementById('help')?.addEventListener('click', () => {
  if (state.tutorial < TUTOR.length) showTutor(state.tutorial);
  else {
    ui.showSheet('tasks');
    renderTasksSheet();
  }
  sfx('click');
});
document.getElementById('tutor-next')?.addEventListener('click', () => showTutor(state.tutorial + 1));
document.getElementById('tutor-skip')?.addEventListener('click', () => {
  state.tutorial = TUTOR.length;
  hideTutor();
  ui.toast('Подсказки всегда можно открыть кнопкой «?»');
  save();
});
document.getElementById('orders-refresh')?.addEventListener('click', () => refreshOrders());
document.getElementById('quick')?.addEventListener('click', () => collectAll());
document.getElementById('maint-retry')?.addEventListener('click', () => location.reload());

// Первый запуск: обучение, ежедневный бонус, а при техработах — экран работ.
applyMaintenance();
dailyBonus();
if (state.tutorial < TUTOR.length) showTutor(state.tutorial);
ui.setMinimapFocus((x, z) => {
  // a tap on the map must never throw the view out into the open sea
  const lim = Math.max(14, 34 - zoom * 0.12);
  goal.set(THREE.MathUtils.clamp(x, -lim, lim), 0, THREE.MathUtils.clamp(z, -lim, lim));
  target.copy(goal);
  renderMapSheet();
});
document.getElementById('cam-rot')?.remove();
document.getElementById('cam-home')?.remove();

function daylight() {
  if (!state.settings.night) return 0.8; // a bright, settled day
  const h = state.minutes / 60;
  return Math.max(0, Math.sin(((h - 5.5) / 13) * Math.PI));
}

// How high the sun stands: 1 at noon, low at dawn and dusk, waiting at night.
function sunLift() {
  if (!state.settings.night) return 0.6; // a settled day, an even shadow
  return 0.12 + 0.88 * daylight();
}

// A new size needs a fresh map: dispose the old one, so the GPU frees it.
function setShadowSize(size) {
  if (sun.shadow.mapSize.x === size) return;
  sun.shadow.mapSize.set(size, size);
  if (sun.shadow.map) {
    sun.shadow.map.dispose();
    sun.shadow.map = null;
  }
  renderer.shadowMap.needsUpdate = true;
}

// Graphics quality: pixel ratio and the cost of the shadow pass.
function applyQuality() {
  const q = state.settings.quality;
  // Auto: sharp but phone-friendly. Medium: lighter for weak phones. High: opt-in.
  // Never above 2x the phone's own ratio: more pixels only cost the frame rate.
  const cap = q === 'medium' ? 1.25 : 2;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap));
  // One map covers the whole island: 1024 is enough for soft rural shadows. The
  // medium setting drops it to 512, for the phones that struggle with the pass.
  setShadowSize(q === 'medium' ? 512 : 1024);
  renderer.shadowMap.needsUpdate = true;
  resize();
}

// If the phone struggles, soften the resolution a little, never to a blur, and
// only then the shadow map: after the frame rate, the shadow pass is the cost.
let slowFrames = 0;
let quietFrames = 0;
function watchFps(dt) {
  if (state.settings.quality === 'high') return;
  if (dt > 0.032) slowFrames++;
  else quietFrames++;
  if (slowFrames <= 120 || quietFrames >= 40) return;
  slowFrames = 0;
  quietFrames = 0;
  if (renderer.getPixelRatio() > 1) {
    renderer.setPixelRatio(1);
    resize();
    ui.toast('Качество снижено для плавности');
    return;
  }
  if (sun.shadow.mapSize.x > 512) {
    setShadowSize(512);
    ui.toast('Тени стали легче для плавности');
  }
}

function updateSky(dt) {
  const d = daylight();
  const night = 1 - d;
  const sky = skyTmp.copy(NIGHT_SKY).lerp(DAY_SKY, Math.min(1, d * 1.25));
  const dusk = Math.max(0, 1 - Math.abs(d - 0.28) / 0.28);
  sky.lerp(DUSK_SKY, dusk * 0.55);
  const w = weatherLight(d, night);
  if (w.sky > 0.01) sky.lerp(sunTmp2.set(state.weather.kind === 'fog' ? '#c9d6d8' : '#9fb6c4'), w.sky * 0.45);
  // The season tints the sky a little by day, so summer and winter read apart.
  const tint = SEASON_SKY[seasonDef().id];
  if (tint && d > 0.05) sky.lerp(tint, 0.18 * d);
  scene.background.copy(sky);
  const sunColor = sunTmp.copy(DUSK_SUN).lerp(DAY_SUN, Math.min(1, d * 1.3));
  sun.color.copy(sunColor);
  sun.intensity = (0.15 + 2.15 * d) * w.sun;
  // A moonlit floor keeps the night readable, and still a night.
  hemi.intensity = Math.max(0.44, 0.22 + 0.78 * d + 0.32 * dusk) * w.hemi;
  // The sky's own tint above: a cool daylight blue, warm at dusk, so a surface
  // turned up to the sky is never lit like one turned away from it.
  hemi.color.copy(NIGHT_LIGHT).lerp(DAY_LIGHT, Math.min(1, d * 1.3));
  hemi.color.lerp(DUSK_LIGHT, dusk * 0.5);
  // The ground's bounce takes the season, so winter is not lit like summer.
  hemi.groundColor.copy(NIGHT_GROUND).lerp(SEASON_BOUNCE[seasonDef().id] || DAY_GROUND, Math.min(1, d * 1.4));
  fill.intensity = Math.max(0.26, 0.1 + 0.25 * d);
  // The house windows are the one real light of the evening, and only after dark.
  if (fireLight) fireLight.intensity = 1.8 * night * night;
  // Fog closes in on a misty day, so the far shore melts away.
  if (w.fog > 0.01) {
    scene.fog = sceneFog;
    sceneFog.color.copy(sky);
    sceneFog.near = 120 - w.fog * 90;
    sceneFog.far = 320 - w.fog * 170;
  } else if (scene.fog) {
    scene.fog = null;
  }
  return night;
}

const clock = new THREE.Clock();

function frame() {
  requestAnimationFrame(frame);
  if (document.hidden) return; // no work and no heat while backgrounded

  const dt = Math.min(clock.getDelta(), 0.05);
  gameTime += dt;
  saveTimer += dt;
  uiTimer += dt;

  // Object animations
  for (let i = anims.length - 1; i >= 0; i--) {
    const a = anims[i];
    a.t += dt;
    const p = Math.min(1, a.t / a.dur);
    a.fn(p);
    if (p >= 1) {
      a.done();
      anims.splice(i, 1);
    }
  }
  updateRegrow();
  workerTick(dt);
  weatherTick(dt);
  eventTick(dt);
  if (state.shipTimer > 0) {
    state.shipTimer -= dt;
    if (state.shipTimer <= 0 && !state.ship) makeShip();
  }

  // Buildings: crops and production
  const growth = growthBonus()
    * (state.weather.kind === 'rain' ? 1.5 : state.weather.kind === 'snow' ? 0.7 : 1);
  for (const b of state.buildings) {
    if (b.def.crop && b.data.progress < 1) {
      const d = levelDef(b);
      b.data.progress = Math.min(1, b.data.progress + (dt * growth) / d.grow);
      const crop = CROPS[b.def.crop];
      M.setPlotProgress(b.mesh, b.data.progress, crop.leaf, crop.ripe);
    }
    const st = b.data.craft;
    if (st && st.busy) {
      st.t += dt;
      if (st.t >= st.total) {
        st.busy = false;
        st.ready = true;
        burst(new THREE.Vector3(b.x, 1.2, b.z), 'spark', 5);
      }
    }
  }

  // Animals
  for (const a of state.animals) {
    if (a.fed && !a.ready) {
      a.t += dt;
      if (a.t >= animalTime(a)) {
        a.ready = true;
        burst(new THREE.Vector3(a.mesh.position.x, 0.8, a.mesh.position.z), 'spark', 4);
      }
    }
    M.moveAnimal(a.mesh, dt, freeForAnimal);
    keepOutOfPlots(a.mesh);
    M.animateAnimal(a.mesh, gameTime, dt);
  }
  for (const bf of butterflies) M.animateButterfly(bf, gameTime);
  for (const pet of pets) {
    M.moveAnimal(pet, dt, freeForAnimal);
    keepOutOfPlots(pet);
    M.animateAnimal(pet, gameTime, dt);
  }

  // Energy, mood and the clock; sunshine is good for both, while rain and fog
  // slow the rest down, and the night restores slower than the day.
  const sunny = state.weather.kind === 'sun';
  const damp = state.weather.kind === 'rain' || state.weather.kind === 'fog' ? 0.8 : 1;
  state.energy = Math.min(maxEnergy(), state.energy + dt * (sunny ? 0.72 : 0.5) * damp * (0.55 + 0.45 * daylight()));
  if (sunny) state.mood = Math.min(100, state.mood + dt * 0.05);
  if (state.animals.some((a) => !a.fed && !a.ready)) state.mood = Math.max(0, state.mood - dt * 0.12);
  state.minutes = state.settings.night ? (state.minutes + dt * MIN_PER_SEC) % 1440 : 12 * 60;
  const minute = Math.floor(state.minutes);
  if (minute !== minuteTimer) {
    minuteTimer = minute;
    ui.setClock(state.minutes);
  }
  const night = updateSky(dt);
  nightGift(night);
  // Falling weather follows the camera; rain and snow share one shader cloud.
  rain.position.set(target.x, 0, target.z);
  M.animateRain(rain, gameTime, state.weather.kind);
  tickMusic();

  // Live things in the world
  updateFx(dt);
  animateWorld(gameTime);
  animateGulls(gameTime);
  updateVillagers(dt, gameTime);
  updateGhost();
  if (ui.currentSheet() === 'build' && buildCat !== 'yard') markerUnderCrosshair();
  for (const an of announcers) {
    if (an.kind === 'fire') M.updateCampfire(an.mesh, gameTime, dt, 0.25 + night);
  }
  for (const b of state.buildings) {
    if (b.id === 'mill') M.spinMill(b.mesh, dt);
    if (b.id === 'campfire') M.updateCampfire(b.mesh, gameTime, dt, 0.25 + night);
    M.animateCoop(b.mesh, gameTime);
    M.animateApiary(b.mesh, gameTime);
    M.animateFishpier(b.mesh, gameTime);
    M.updateSmoke(b.mesh, dt);
  }
  if (house) M.updateSmoke(house, dt);

  // Camera eases towards its goal: smooth, with no inertia fighting the lerp.
  camYaw += (yawGoal - camYaw) * Math.min(1, dt * 10);
  camPitch += (pitchGoal - camPitch) * Math.min(1, dt * 10);
  target.lerp(goal, Math.min(1, dt * 12));
  watchFps(dt);
  // The shadows change only when the view or the sun moves. Nothing here casts a
  // shadow by itself (animals, pets and villagers do not), so a still map can
  // skip the whole shadow pass and keep the same picture.
  shadowTimer += dt;
  if (shadowTimer > 0.35) {
    shadowTimer = 0;
    const lift = sunLift();
    if (Math.abs(target.x - shadowWatch.x) > 0.08
      || Math.abs(target.z - shadowWatch.z) > 0.08
      || Math.abs(camYaw - shadowWatch.yaw) > 0.002
      || Math.abs(camPitch - shadowWatch.pitch) > 0.002
      || Math.abs(lift - shadowWatch.lift) > 0.002) {
      shadowWatch.x = target.x;
      shadowWatch.z = target.z;
      shadowWatch.yaw = camYaw;
      shadowWatch.pitch = camPitch;
      shadowWatch.lift = lift;
      renderer.shadowMap.needsUpdate = true;
    }
  }
  placeCamera();
  // The world labels are placed right after the camera, in the same frame.
  updateBadges();
  renderer.render(scene, camera);

  if (uiTimer > 0.5) {
    uiTimer = 0;
    // Snow arrives on new roofs and leaves when it thaws.
    updateSnowCaps();
    if (Math.abs(night - glowNight) > 0.02) {
      glowNight = night;
      updateGlow(night);
    }
    ui.renderStats({
      wood: state.res.wood,
      stone: state.res.stone,
      coins: state.res.coins,
      pop: popMax(),
      popMax: popMax(),
      mood: state.mood,
      energy: state.energy,
      level: state.level,
      xp: state.xp,
      xpNext: xpForLevel(state.level),
    });
    ui.setQuest(questInfo());
    // Вехи проверяются здесь же, раз в полсекунды: в кадре ничего не считается.
    checkMilestones();
    const sheet = ui.currentSheet();
    if (sheet === 'farm') renderFarmSheet();
    else if (sheet === 'orders') renderOrdersSheet();
    else if (sheet === 'map') renderMapSheet();
    if (hasMarker && ui.currentSheet() === 'build') refreshMarker();
  }

  if (saveTimer > SAVE_EVERY) {
    saveTimer = 0;
    writeSave();
  }
}

requestAnimationFrame(frame);
