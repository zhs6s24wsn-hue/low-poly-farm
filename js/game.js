import * as THREE from 'three';
import {
  RES, STORE_KEYS, CROPS, CATS, BUILD, ANIMALS, CRAFT, ITEM_VALUE,
  HOUSE_NAMES, HOUSE_COST, QUESTS, xpForLevel, RESEARCH, BARN_CAP, UNLOCK, WORK_ROLES,
} from './config.js';
import * as M from './models.js';
import {
  buildWorld, animateWorld, openZone, canBuild, addBlocker, removeBlocker, worldSnapshot, coastDist, ZONES,
  instanceRecord, hideProp, showProp, spaceFree, animalSpotOk, addPathTile, addFenceSegment, buildSiteProps, buildMeadow,
  applyRemovedSiteIds, removedSiteIds, siteRecordAt, removeSiteRecord, nearestSiteRecord, removePropNear,
} from './world.js';
import * as ui from './ui.js';
import { fillIcons, ICONS } from './icons.js';
import { initFx, floatText, burst, updateFx, project } from './fx.js';
import { sfx, setSound } from './audio.js';

const SAVE_KEY = 'tikha-bukhta-v3';
// Trail tiles and fence segments the player removed, read from the save before
// the starter yard is drawn.
let pendingRemovedSite = [];

const MIN_PER_SEC = 0.6; // game minutes per second
const SAVE_EVERY = 8; // seconds between automatic saves
const OFFSET = new THREE.Vector3(20, 22, 20);
const SUN_OFFSET = new THREE.Vector3(-12, 24, 10);
const PITCH = Math.sin(Math.atan2(OFFSET.y, Math.hypot(OFFSET.x, OFFSET.z)));
const NAMES = ['Марта', 'Игнат', 'Лука', 'Вера', 'Тимка', 'Соня', 'Прохор', 'Ника'];
const ENERGY_COST = { tree: 2, stone: 3, harvest: 1, feed: 1, collect: 1, craft: 2, build: 3, zone: 8 };
const XP = { gather: 2, harvest: 4, craft: 6, order: 14, build: 8, upgrade: 12, zone: 20 };

function freshState() {
  return {
    res: {
      wood: 30, stone: 0, planks: 0, cutStone: 0, wheat: 0, carrot: 0, pumpkin: 0, corn: 0,
      egg: 0, milk: 0, wool: 0, honey: 0, cheese: 0, cloth: 0, fish: 0, flour: 0, bread: 0, furniture: 0,
      coins: 50,
    },
    stats: {
      wood: 0, stone: 0, planks: 0, cutStone: 0, wheat: 0, carrot: 0, pumpkin: 0, corn: 0,
      egg: 0, milk: 0, wool: 0, honey: 0, cheese: 0, cloth: 0, fish: 0, flour: 0, bread: 0, furniture: 0,
      ordersDone: 0, upgrades: 0,
    },
    level: 1,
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
    marketHot: 'wheat',
    marketHotTimer: 150,
    weather: { kind: 'clear', t: 70 },
    eventTimer: 150,
    settings: { sound: true, night: true, quality: 'auto' },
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
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
// The background reads as open sea, never as a beige page strip.
scene.background = new THREE.Color('#8fd0e3');
// No fog: the sea plane is huge and must stay water-coloured to the horizon.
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
sun.shadow.radius = 3;
scene.add(sun, sun.target);
const fill = new THREE.DirectionalLight('#bcd7ff', 0.3);
fill.position.set(10, 12, -12);
scene.add(fill);

const DAY_SKY = new THREE.Color('#8fd0e3');
const DUSK_SKY = new THREE.Color('#e0895f');
const NIGHT_SKY = new THREE.Color('#2f3b55');
const DAY_SUN = new THREE.Color('#fff0cd');
const DUSK_SUN = new THREE.Color('#ffb98a');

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
  return 300 + BARN_CAP[state.research.barn]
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
  return Object.entries(cost).map(([k, v]) => `${v} ${RES[k].name}`).join(', ');
}
function spend(cost) {
  for (const [k, v] of Object.entries(cost)) state.res[k] -= v;
}
function addRes(key, n) {
  if (key === 'coins') {
    state.res.coins += n;
    return;
  }
  const free = storageCapacity() - usedSpace();
  if (free <= 0) {
    ui.toast('Склад полон');
    return;
  }
  state.res[key] += Math.min(n, free);
}
function gain(key, n, pos) {
  addRes(key, n);
  state.stats[key] += n;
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
    case 'trail': return M.createPathPiece(0);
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
  if (!canAfford(def.levels[0].cost)) return false;
  return canBuild(x, z, def.r);
}

function placeBuilding() {
  if (!hasMarker) return ui.toast('Сначала выбери место на земле');
  const def = BUILD[buildKind];
  if (countKind(buildKind) >= def.max) return ui.toast(`Больше нельзя: ${def.name}`);
  if (!canAfford(def.levels[0].cost)) return ui.toast(`Нужно ${costText(def.levels[0].cost)}`);

  // Trails and fences are laid, not built: they go straight into the site props.
  if (buildKind === 'path' || buildKind === 'fence') {
    const x = marker.position.x;
    const z = marker.position.z;
    spend(def.levels[0].cost);
    if (buildKind === 'path') addPathTile(x, z, buildRot);
    else addFenceSegment(x, z, buildRot);
    buildSiteProps(scene);
    sfx('build');
    floatText(new THREE.Vector3(x, 0.6, z), buildKind === 'path' ? '+ тропа' : '+ забор', '#fff3cf');
    save();
    return;
  }

  if (!canBuild(marker.position.x, marker.position.z, def.r)) {

    ui.toast('Здесь нельзя строить');
    sfx('error');
    return;
  }
  spend(def.levels[0].cost);
  const b = addBuilding(buildKind, marker.position.x, marker.position.z, { rot: buildRot });
  if (def.animal) {
    for (let i = 0; i < 2; i++) {
      spawnAnimal(def.animal, b.x + (Math.random() - 0.5) * 2, b.z + (Math.random() - 0.5) * 2, b.mesh.uuid);
    }
  }
  if (buildKind === 'cottage') {
    for (let i = 0; i < 2; i++) spawnVillager();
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
  ui.toast(`${def.name} готов`);
  sfx('build');
  // Back to choosing: the marker leaves the new building, so the next spot can be picked.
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
    actions.push({
      label: `Купить ${ANIMALS[kind].name.toLowerCase()} — ${ANIMALS[kind].cost} монет`,
      enabled: animals.length < d.cap && state.res.coins >= ANIMALS[kind].cost,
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
    lines.push(['Жители', `${state.workers.length} нанято`]);
    lines.push(['Смысл', 'работник сам собирает урожай и запускает производство']);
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
  sfx('harvest');
  ui.closeInfo();
  render();
  save();
}

function buyAnimal(b, kind) {
  const def = ANIMALS[kind];
  if (state.res.coins < def.cost) {
    sfx('error');
    return ui.toast('Не хватает монет');
  }
  state.res.coins -= def.cost;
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
  if (!canAfford({ wheat: 2 })) {
    if (!quiet) {
      ui.toast('Нужно 2 пшеницы');
      sfx('error');
    }
    return;
  }
  spend({ wheat: 2 });
  a.fed = true;
  a.t = 0;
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
  addXp(3);
  if (!quiet) sfx('coin');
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

function makeOrder() {
  const pool = Object.keys(ITEM_VALUE);
  const items = {};
  const count = 1 + Math.floor(Math.random() * 2);
  for (let i = 0; i < count; i++) {
    const k = pool[Math.floor(Math.random() * pool.length)];
    items[k] = (items[k] || 0) + 2 + Math.floor(Math.random() * 4);
  }
  const value = Object.entries(items).reduce((sum, [k, v]) => sum + v * ITEM_VALUE[k], 0);
  return {
    items,
    reward: Math.max(12, Math.round(value * 2.2 * moodMultiplier())),
    who: NAMES[Math.floor(Math.random() * NAMES.length)],
  };
}

function fulfill(i) {
  const order = state.orders[i];
  const ok = Object.entries(order.items).every(([k, v]) => state.res[k] >= v);
  if (!ok) {
    sfx('error');
    return ui.toast('Не хватает товаров');
  }
  spend(order.items);
  state.res.coins += order.reward;
  state.stats.ordersDone++;
  state.mood = Math.min(100, state.mood + 4);
  state.orders[i] = makeOrder();
  addXp(XP.order);
  ui.toast(`${order.who} доволен: +${order.reward} монет`);
  sfx('coin');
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
  if (zn.level && state.level < zn.level) {
    sfx('error');
    return ui.toast(`Нужен ${zn.level} уровень фермы`);
  }
  if (!canAfford(zn.cost)) {
    sfx('error');
    return ui.toast(`Нужно ${costText(zn.cost)}`);
  }
  if (!payEnergy(ENERGY_COST.zone)) return;
  spend(zn.cost);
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

// Rendering the HUD and sheets ----------------------------------------------

function render() {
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

function renderOrdersSheet() {
  const rows = state.orders.map((o) => {
    const entries = Object.entries(o.items);
    return {
      icon: RES[entries[0][0]].icon,
      text: entries.map(([k, v]) => `${v} ${RES[k].name}`).join(', '),
      note: `${o.who} ждёт заказ`,
      who: o.who,
      reward: o.reward,
      can: entries.every(([k, v]) => state.res[k] >= v),
    };
  });
  if (state.ship) {
    const e = Object.entries(state.ship.items);
    rows.unshift({
      icon: 'dock',
      text: `Корабль: ${e.map(([k, v]) => `${v} ${RES[k].name}`).join(', ')}`,
      note: 'Большой заказ',
      who: 'Корабль',
      reward: state.ship.reward,
      can: e.every(([k, v]) => state.res[k] >= v),
    });
  }
  ui.renderOrders(rows, (i) => (state.ship && i === 0 ? deliverShip() : fulfill(i)));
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
  // "Участок" is a tool, not a blueprint: it removes trails and fences.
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
      hint: 'Нажми на тропинку или забор, чтобы убрать его',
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
      const locked = UNLOCK[id] > state.level;
      return {
        id,
        name: d.name,
        icon: d.icon,
        bonus: bonusText(id, d),
        locked,
        costText: locked
          ? `откроется на ${UNLOCK[id]} ур.`
          : countKind(id) >= d.max ? `построено ${countKind(id)}/${d.max}` : costText(d.levels[0].cost),
        afford: !locked && canAfford(d.levels[0].cost),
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
        ui.toast('Тапни по постройке, тропинке или забору, чтобы убрать');
        return;
      }
      yardMode = false;
      buildCat = cat;
      pickedOption = false;
      const first = Object.entries(BUILD).find(([id, d]) => d.cat === cat && UNLOCK[id] <= state.level);
      if (first) buildKind = first[0];
      renderBuildSheet();
      showMarkerIfPossible();
    },
    onPick: (id) => {
      if (UNLOCK[id] > state.level) {
        sfx('error');
        return ui.toast(`Нужен ${UNLOCK[id]} уровень фермы`);
      }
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

// Workers run their building every few seconds, without clicks.
let workerAcc = 0;
function workerTick(dt) {
  workerAcc += dt;
  if (workerAcc < 4) return;
  workerAcc = 0;
  const speed = happyFactor();
  for (const w of state.workers) {
    if (!w.building) continue;
    const b = state.buildings.find((x) => x.mesh.uuid === w.building);
    if (!b) continue;
    if (b.def.crop && b.data.progress >= 1) {
      const crop = CROPS[b.def.crop];
      addRes(b.def.crop, Math.round(levelDef(b).yield * yieldFactor()));
      state.stats[b.def.crop] += 1;
      b.data.progress = 0;
      M.setPlotProgress(b.mesh, 0, crop.leaf, crop.ripe);
      continue;
    }
    if (b.data.craft && !b.data.craft.busy && !b.data.craft.ready) {
      const recipe = CRAFT[b.id];
      if (!recipe || !canAfford(recipe.inputs)) continue;
      spend(recipe.inputs);
      b.data.craft.busy = true;
      b.data.craft.ready = false;
      b.data.craft.t = 0;
      b.data.craft.total = levelDef(b).time / speed;
    }
  }
}

function makeShip() {
  const kinds = ['bread', 'cheese', 'cloth', 'fish', 'honey', 'planks', 'furniture'];
  const items = {};
  for (let i = 0; i < 3; i++) {
    const k = kinds[Math.floor(Math.random() * kinds.length)];
    items[k] = (items[k] || 0) + 3 + Math.floor(Math.random() * 3);
  }
  const value = Object.entries(items).reduce((s, [k, v]) => s + v * ITEM_VALUE[k], 0);
  state.ship = { items, reward: Math.round(value * 1.8 * moodMultiplier()), who: 'Торговый корабль' };
  ui.toast('К причалу приплыл торговый корабль');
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
  const roll = Math.random();
  state.weather.kind = roll < 0.24 ? 'rain' : roll < 0.44 ? 'snow' : roll < 0.6 ? 'fog' : roll < 0.82 ? 'clear' : 'sun';
  state.weather.t = 80 + Math.random() * 80;
  document.body.dataset.weather = state.weather.kind;
  ui.setWeather(WEATHER[state.weather.kind]);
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
  state.eventTimer = 170 + Math.random() * 120;
  const a = Math.random() * Math.PI * 2;
  const mesh = M.createBush('#d9534a');
  mesh.position.set(-10 + Math.cos(a) * 6, 0, -6 + Math.sin(a) * 6);
  mesh.userData.type = 'event';
  M.aoDisc(mesh, 0.6);
  scene.add(mesh);
  ui.toast('На поляне появился ящик с товарами');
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
          note: job ? `работает: ${job.def.name}` : 'без дела',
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

function renderMenuSheet() {
  const problems = checkGame();
  ui.renderMenu(
    {
      settings: state.settings,
      health: { ok: problems.length === 0, problems },
      questsDone: state.quest,
      ordersDone: state.stats.ordersDone,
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
        sfx('click');
        renderMenuSheet();
      },
      onNight: () => {
        state.settings.night = !state.settings.night;
        state.minutes = state.settings.night ? 8 * 60 + 25 : 12 * 60;
        sfx('click');
        renderMenuSheet();
      },
      onQuality: (quality) => {
        state.settings.quality = quality;
        applyQuality();
        sfx('click');
        renderMenuSheet();
      },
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
      onReset: () => {
        try {
          localStorage.removeItem(SAVE_KEY);
        } catch (e) {
          // Storage can be blocked; a reload still starts a new game.
        }
        location.reload();
      },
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
  if (!scene.getObjectByProperty('type', 'ground')) problems.push('на карте нет земли');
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
const anims = [];
const regrowList = [];
const markers = [];

function rebuildHouse() {
  if (house) scene.remove(house);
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
  const isTree = rec.type === 'tree';
  const big = rec.s > 1.05;
  const cost = isTree ? (big ? ENERGY_COST.tree + 1 : ENERGY_COST.tree) : ENERGY_COST.stone;
  const amount = isTree ? (big ? 6 : 3) : 2;
  const pos = new THREE.Vector3(rec.x, 1.2, rec.z);
  if (!payEnergy(cost, pos)) return;
  gain(isTree ? 'wood' : 'stone', amount, pos);
  addXp(XP.gather, pos);
  burst(pos, isTree ? 'leaf' : 'dust', isTree ? 10 : 8);
  sfx(isTree ? 'chop' : 'mine');
  removeWorldObject(rec, isTree ? 70 : 95);
  render();
  save();
}

function removeWorldObject(rec, delay) {
  hideProp(rec);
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
    showProp(r.rec);
    regrowList.splice(i, 1);
  }
}

// A spot is free for regrowth when nothing is built on it.
function spaceFreeFor(rec) {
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
  sunPos.set(SUN_OFFSET.x, SUN_OFFSET.y, SUN_OFFSET.z).applyAxisAngle(UP_AXIS, camYaw - Math.PI / 4);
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
function zoomMax() {
  const aspect = window.innerWidth / window.innerHeight;
  return Math.min(72, 46 * Math.max(1, 1 / aspect));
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
  const x = Math.round(groundHit.x * 2) / 2;
  const z = Math.round(groundHit.z * 2) / 2;
  if (hasMarker && x === marker.position.x && z === marker.position.z) return;
  moveMarker(x, z);
  ui.setPlaceEnabled(canPlaceAt(x, z));
}

function pick(clientX, clientY, types) {
  ndc.set((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  for (const hit of ray.intersectObjects(scene.children, true)) {
    let o = hit.object;
    while (o && !o.userData.type) o = o.parent;
    if (o && (!types || types.includes(o.userData.type))) return { obj: o, point: hit.point, instanceId: hit.instanceId };
  }
  return null;
}

// Takes away a building, a trail, a fence, or a tree and stone under the finger.
function removeSiteAt(clientX, clientY) {
  ndc.set((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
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
    // A trail tile or fence segment close to the tap.
    const rec = nearestSiteRecord(p.x, p.z);
    if (rec) {
      const isFence = rec.kind === undefined;
      removeSiteRecord(rec.id);
      buildSiteProps(scene);
      floatText(new THREE.Vector3(rec.x, 0.6, rec.z), isFence ? '− забор' : '− тропа', '#ffe7c4');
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
  ui.toast('Нажми на постройку, тропинку, забор, дерево или камень');
}

// The nearest trail or fence record, for a tap that lands next to the mesh edge.


function onTap(clientX, clientY) {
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
    if (ui.currentSheet()) ui.showSheet(null);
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
    const r = 40 + Math.floor(Math.random() * 50);
    state.res.coins += r;
    addXp(20);
    scene.remove(hit.obj);
    ui.toast(`+${r} монет из ящика`);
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

// A worn trail: path tiles are collected and drawn in one instanced mesh.
// Each tile gets a stable id, so a removed tile stays removed after a reload.
function pathLine(name, x1, z1, x2, z2) {
  const len = Math.hypot(x2 - x1, z2 - z1);
  const n = Math.max(1, Math.round(len / 1.2));
  const rot = Math.atan2(-(z2 - z1), x2 - x1);
  for (let i = 0; i <= n; i++) {
    const k = i / n;
    addPathTile(x1 + (x2 - x1) * k, z1 + (z2 - z1) * k, rot, i % 3 === 0 ? 1 : 0, `${name}-${i}`);
  }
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

// Farmhands walking their round. Each has its own clothes and hat.
// The route follows the trails, so nobody walks through a fence or a wall.
const VILLAGER_ROUTE = [
  { x: -5.0, z: -0.2 }, { x: -1.4, z: 0.9 }, { x: 2.6, z: -1.6 },
  { x: 6.0, z: -3.2 }, { x: 2.6, z: -1.6 }, { x: -1.4, z: 0.9 },
  { x: -3.4, z: 1.8 }, { x: -1.4, z: 0.9 },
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

function updateBadges() {
  const hidden = Boolean(ui.currentSheet()) || !document.getElementById('info').hidden;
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
    // Write the transform only when it really moved, so it never jitters.
    if (Math.abs(p.x - (node._x || 0)) > 0.4 || Math.abs(p.y - (node._y || 0)) > 0.4) {
      node._x = p.x;
      node._y = p.y;
      node.style.transform = `translate(-50%, -100%) translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
    }
  }
}

// Windows, lanterns and the campfire glow as the evening comes.
function updateGlow(night) {
  for (const b of state.buildings) M.setGlow(b.mesh, night);
  if (house) M.setGlow(house, night);
  for (const o of glowProps) M.setGlow(o, night);
}

// Trails, fences, lamps and butterflies: always rebuilt, saved or not.
function setupSiteDecor() {
  if (siteDecorDone) return;
  siteDecorDone = true;
  const theta = Math.PI * 0.64;
  const shore = shorePoint(theta);

  // Wide trails: house -> campfire -> beds -> build yard -> shore.
  pathLine('trailA', -5.0, -0.2, -1.4, 0.9);
  pathLine('trailB', -1.4, 0.9, -5.2, 2.6);
  pathLine('trailC', -5.2, 2.6, -6.4, 2.4);
  pathLine('trailD', -1.4, 0.9, 2.6, -1.6);
  pathLine('trailE', 2.6, -1.6, 6.4, -3.4);
  pathLine('trailF', -1.4, 0.9, shore.x + 1.4, shore.z - 2.6);
  pathLine('trailG', -1.4, 0.9, -6.0, -2.0);

  // a fence around the beds, with an opening onto the trail
  fenceLine('fenceA', -8.2, 2.2, -4.0, 2.2);
  fenceLine('fenceB', -8.2, 6.2, 1.0, 6.2);
  fenceLine('fenceC', -8.2, 2.2, -8.2, 6.2);
  fenceLine('fenceD', 1.0, 2.2, 1.0, 6.2);
  fenceLine('fenceE', -1.8, 2.2, 1.0, 2.2);
  // the player's own removals, from the save, take effect before the trails are drawn
  applyRemovedSiteIds(pendingRemovedSite);

  // lanterns along the trail
  for (const [x, z] of [[-3.4, 1.6], [0.6, 0.2], [3.4, -2.4], [-6.6, 0.4], [-1.0, 5.0]]) {
    placeDecor(M.createLantern(1), x, z);
  }
  placeDecor(M.createSign(0.5), -1.0, 2.3);
  placeDecor(M.createSign(-2.0), 3.0, -1.2);
  placeDecor(M.createBench(1), -2.4, 2.0, 0.3);
  placeDecor(M.createFlowerPot(1), -4.9, 2.2, 0.2);
  placeDecor(M.createScarecrow(1), -7.2, 4.8, 0.4);
  placeDecor(M.createHaybale(1), 1.8, 3.6, 0.3);

  // Yard infrastructure: barrels by the house, a cart on the trail, a gate
  // into the beds, a bridge over the stream and a woodpile at the forest edge.
  placeDecor(M.createBarrel(), -6.6, 0.2);
  placeDecor(M.createBarrel(), -6.0, 0.6);
  placeDecor(M.createCart(), 1.4, 1.6, -0.5);
  placeDecor(M.createGate(1.2), -1.4, 6.4, 0);
  placeDecor(M.createWoodpile(), 7.6, -1.2, 0.3);
  placeDecor(M.createWoodpile(), -9.6, 2.4, 1.1);
  placeDecor(M.createBridge(3.2), -9.2, -1.2, Math.PI / 2);
  placeDecor(M.createSign(1.2), 6.8, -3.0);

  // Boats riding the water around the island: a moored fleet, not a crowd.
  for (const [theta, color] of [[Math.PI * 0.2, '#b5533c'], [Math.PI * 1.05, '#4a7ab0'], [Math.PI * 1.55, '#e8b04a']]) {
    const cx = Math.cos(theta);
    const cz = Math.sin(theta);
    // the coast along this bearing, then out into the water until it is sea
    const shore = shorePoint(theta);
    let r = Math.hypot(shore.x, shore.z) + 3.4;
    while (coastDist(cx * r, cz * r) > -1.2 && r < 120) r += 0.5;
    const boat = M.createRowboat(color);
    placeDecor(boat, cx * r, cz * r, theta + Math.PI / 2);
  }

  // A small stream beside the yard, with stepping stones across it.
  for (let i = 0; i < 9; i++) {
    const stream = M.createPathPiece(1);
    stream.scale.set(0.55, 0.4, 0.55);
    stream.traverse((o) => {
      if (o.isMesh) o.material = M.mat('#6fb6c9', { transparent: true, opacity: 0.85 });
    });
    placeDecor(stream, -10.4 + i * 0.1, -4.2 + i * 1.1, 0);
    stream.position.y = 0.03;
  }

  const bloom = ['#ffd34d', '#f7a8c4', '#ffffff', '#b9a6e8'];
  for (let i = 0; i < 5; i++) {
    const bf = M.createButterfly(bloom[i % bloom.length]);
    bf.position.set(-4 + (i % 3) * 2.4, 0.9, 4.4 + Math.floor(i / 3) * 1.4);
    bf.userData.cx = -4 + (i % 3) * 2.4;
    bf.userData.cz = 4.4 + Math.floor(i / 3) * 1.4;
    bf.userData.r = 1.2 + (i % 3) * 0.35;
    scene.add(bf);
    butterflies.push(bf);
  }

  buildSiteProps(scene);
  buildMeadow(scene);

  // Farmhands walk the yard whether the game is new or loaded from a save.
  spawnVillager();
  spawnVillager();
  spawnVillager([VILLAGER_ROUTE[3], VILLAGER_ROUTE[0], VILLAGER_ROUTE[5], VILLAGER_ROUTE[2]]);
  spawnVillager([VILLAGER_ROUTE[4], VILLAGER_ROUTE[3], VILLAGER_ROUTE[1], VILLAGER_ROUTE[0]]);
  spawnVillager([VILLAGER_ROUTE[5], VILLAGER_ROUTE[2], VILLAGER_ROUTE[3], VILLAGER_ROUTE[4]]);
  spawnVillager([VILLAGER_ROUTE[1], VILLAGER_ROUTE[4], VILLAGER_ROUTE[0], VILLAGER_ROUTE[5]]);
}

// Every pen gets animals, even in a game loaded from a save.
function fillPens() {
  for (const b of state.buildings) {
    if (!b.def.animal) continue;
    const have = state.animals.filter((a) => a.homeId === b.mesh.uuid).length;
    for (let i = have; i < 2; i++) {
      spawnAnimal(b.def.animal, b.x + (Math.random() - 0.5) * 2, b.z + (Math.random() - 0.5) * 2, b.mesh.uuid);
    }
  }
  // Free-range animals wander the yard as well, well away from the beds.
  if (!state.animals.some((a) => a.homeId === 'yard')) {
    for (let i = 0; i < 2; i++) spawnAnimal('chicken', 3.0 + i * 0.8, -0.4 + (i % 2) * 0.7, 'yard');
    spawnAnimal('sheep', 5.4, 0.6, 'yard');
  }
}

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
  if (state.buildings.length) return;

  // A clean start: a tent, a campfire and two beds of crops, nothing more.
  addBuilding('plot_carrot', -6.4, 3.4, { level: 1, progress: 1, rot: 0.02 });
  addBuilding('plot_wheat', -3.4, 4.2, { level: 1, progress: 0.5, rot: -0.03 });
}

// Save and load ------------------------------------------------------------

let saveQueued = 0;

function save() {
  clearTimeout(saveQueued);
  saveQueued = setTimeout(writeSave, 400);
}

function writeSave() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      v: 3,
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
        homeId: a.homeId,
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
  pendingRemovedSite = Array.isArray(s.removedSite) ? s.removedSite : [];
  document.body.dataset.weather = state.weather.kind;
  ui.setWeather(WEATHER[state.weather.kind]);
  Object.assign(state.settings, s.settings || {});
  setSound(state.settings.sound);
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
    spawnAnimal(a.kind, a.x, a.z, a.homeId, a);
  }
}

// Start ---------------------------------------------------------------------

buildWorld(scene);
loadSave();
rebuildHouse();
initFx(scene, camera);

// One rain cloud for the whole game: it follows the camera, no per-drop work.
const rain = M.createRain();
scene.add(rain);

const campfire = M.createCampfire();
campfire.position.set(-1, 0, 0);
M.aoDisc(campfire, 1);
scene.add(campfire);
addBlocker(-1, 0, 0.9, campfire);
announcers.push({ kind: 'fire', mesh: campfire });

const woodpile = M.createWoodpile();
woodpile.position.set(4, 0, 2);
woodpile.rotation.y = 0.4;
M.aoDisc(woodpile, 0.8);
scene.add(woodpile);
addBlocker(4, 2, 1, woodpile);

for (let i = 0; i < 3; i++) state.orders.push(makeOrder());

setupStarterFarm();
fillPens();
spawnPets();
glowNight = 1 - daylight();
updateGlow(glowNight);
document.body.dataset.weather = state.weather.kind;
ui.setWeather(WEATHER[state.weather.kind]);

fillIcons();
setSound(state.settings.sound);
applyQuality();
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 120));
if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
resize();
placeCamera();
render();

// The splash stays for a moment, then fades into the island itself.
const splash = document.getElementById('splash');
if (splash) {
  setTimeout(() => {
    splash.classList.add('hide');
    setTimeout(() => splash.remove(), 700);
  }, 1100);
}

ui.bindTabs({
  build: () => openSheet('build'),
  orders: () => openSheet('orders'),
  map: () => openSheet('map'),
  farm: () => openSheet('farm'),
  menu: () => openSheet('menu'),
});
ui.bindClose(() => {
  ui.showSheet(null);
  setGridVisible(false);
  if (ghost) ghost.visible = false;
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
    hasMarker = false;
    if (marker) marker.visible = false;
    if (ghost) ghost.visible = false;
    setGridVisible(false);
    ui.showSheet(null);
    sfx('click');
    render();
  },
});
ui.bindQuestClick(() => {
  const plot = state.buildings.find((b) => b.def.crop);
  const b = plot || state.buildings[0];
  goal.set(b ? b.x : -2, 0, b ? b.z : 0);
  ui.toast(b ? 'Смотрим на ферму' : 'Пока строек нет');
  sfx('click');
});
ui.setMinimapFocus((x, z) => {
  goal.set(x, 0, z);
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

// Graphics quality: pixel ratio, shadow map size and shadow cost.
function applyQuality() {
  const q = state.settings.quality;
  // Auto: sharp but phone-friendly. Medium: lighter for weak phones. High: opt-in.
  const cap = q === 'high' ? 2 : q === 'medium' ? 1.25 : 1.5;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap));
  const size = q === 'high' ? 2048 : 1024;

  if (sun.shadow.mapSize.x !== size) {
    sun.shadow.mapSize.set(size, size);
    if (sun.shadow.map) {
      sun.shadow.map.dispose();
      sun.shadow.map = null;
    }
  }
  renderer.shadowMap.needsUpdate = true;
  resize();
}

// If the phone struggles, soften the resolution a little, never to a blur.
let slowFrames = 0;
let quietFrames = 0;
function watchFps(dt) {
  if (state.settings.quality === 'high') return;
  if (dt > 0.032) slowFrames++;
  else quietFrames++;
  if (slowFrames > 120 && quietFrames < 40) {
    slowFrames = 0;
    quietFrames = 0;
    if (renderer.getPixelRatio() > 1) {
      renderer.setPixelRatio(1);
      resize();
      ui.toast('Качество снижено для плавности');
    }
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
  scene.background.copy(sky);
  const sunColor = sunTmp.copy(DUSK_SUN).lerp(DAY_SUN, Math.min(1, d * 1.3));
  sun.color.copy(sunColor);
  sun.intensity = (0.15 + 2.3 * d) * w.sun;
  hemi.intensity = (0.2 + 0.75 * d) * w.hemi;
  fill.intensity = 0.1 + 0.25 * d;
  // Fog closes in on a misty day, so the far shore melts away.
  if (w.fog > 0.01) {
    if (!scene.fog) scene.fog = new THREE.Fog(sky.getHex(), 30, 120);
    scene.fog.color.copy(sky);
    scene.fog.near = 120 - w.fog * 90;
    scene.fog.far = 320 - w.fog * 170;
  } else if (scene.fog) {
    scene.fog = null;
  }
  return night;
}

const clock = new THREE.Clock();

let splashGone = false;
function frame() {
  requestAnimationFrame(frame);
  if (document.hidden) return; // no work and no heat while backgrounded
  if (!splashGone) {
    // the first frame is on screen: fade the loading card away, once
    splashGone = true;
    document.getElementById('splash')?.classList.add('done');
  }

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

  // Energy, mood and the clock; sunshine is good for both.
  const sunny = state.weather.kind === 'sun';
  state.energy = Math.min(maxEnergy(), state.energy + dt * (sunny ? 0.72 : 0.5));
  if (sunny) state.mood = Math.min(100, state.mood + dt * 0.05);
  if (state.animals.some((a) => !a.fed && !a.ready)) state.mood = Math.max(0, state.mood - dt * 0.12);
  state.minutes = state.settings.night ? (state.minutes + dt * MIN_PER_SEC) % 1440 : 12 * 60;
  const minute = Math.floor(state.minutes);
  if (minute !== minuteTimer) {
    minuteTimer = minute;
    ui.setClock(state.minutes);
  }
  const night = updateSky(dt);

  // Live things in the world
  updateFx(dt);
  animateWorld(gameTime);
  updateVillagers(dt, gameTime);
  updateGhost();
  if (ui.currentSheet() === 'build' && buildCat !== 'yard') markerUnderCrosshair();
  updateBadges();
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
  shadowTimer += dt;
  if (shadowTimer > 0.35) {
    shadowTimer = 0;
    renderer.shadowMap.needsUpdate = true;
  }
  placeCamera();
  renderer.render(scene, camera);

  if (uiTimer > 0.5) {
    uiTimer = 0;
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
