import * as THREE from 'three';
import {
  mat, wind, windMat, grainTexture, createTree, createPalm, createStone, createBoulder, createPebbles,
  createReeds, createBush, createFlowers, createGrassTuft, createMushroom, createZoneSign,
} from './models.js';

export const HALF = 62;
const PATH = [[-6, -13], [-6, -4], [-2, 2], [4, 6], [14, 8]];
const GRASS = ['#8fb74a', '#7fab3e', '#9cc553', '#6f9e3c', '#86b04a', '#93bd4e'];
const LOCKED = ['#5d7f3c', '#567535', '#64863f'];
const GREENS = ['#8db342', '#7aa83a', '#a7c84f', '#5e8e3a', '#6f9d3c'];
const PINES = ['#2f5a3a', '#365f3f', '#41703f', '#2a4d36'];
const AUTUMN = ['#e08a3c', '#d9722c', '#e8b04a'];
const SAND = '#e8cf93';

// Seasons: the island turns through the year. A season recolours the ground and
// the crowns in place, so nothing is rebuilt and no vertex is moved.
const SEASON_GRASS = {
  spring: ['#9ac95c', '#8abc50', '#a8d268', '#7cae46'],
  summer: GRASS,
  autumn: ['#b9a349', '#a68f3d', '#c4ad57', '#8f7a35'],
  // winter grass stays green and cold under the snow, so white patches show on it
  winter: ['#8fa46a', '#81985f', '#9bb073', '#6f8752'],
};
const SEASON_CROWNS = {
  spring: {
    pine: ['#3f6b46', '#4a7a4e', '#35603d', '#427a50'],
    leaf: ['#93c65a', '#a6d268', '#84bb4c'],
  },
  summer: { pine: PINES, leaf: GREENS },
  autumn: {
    pine: ['#3d5c40', '#476645', '#35543a', '#405f3e'],
    leaf: ['#e08a3c', '#d9722c', '#e8b04a'],
  },
  winter: {
    pine: ['#3b5c48', '#446651', '#e2eae6', '#36543f'],
    leaf: ['#a3b89c', '#b2c6ab', '#e8efea'],
  },
};
const SEASON_SAND = { spring: SAND, summer: SAND, autumn: '#dcc48b', winter: '#dbe3e1' };
// Cleared trails: warm sandy earth, a little colder and greyer under the snow.
const SEASON_PATH = { spring: '#cdb083', summer: '#d0b78c', autumn: '#c4a87c', winter: '#c9bda8' };
// A multiplier on the water's own colours: warm in autumn, pale in winter.
const SEASON_SEA = { spring: '#ffffff', summer: '#ffffff', autumn: '#ffe6c4', winter: '#d8edf6' };
let season = 'summer';
let snowy = false; // snowfall covers the island, whatever the season
const SEABED = '#4d8c9c';
const SHALLOW = new THREE.Color('#8fe0cf');
const MID = new THREE.Color('#4ab6c9');
const DEEP = new THREE.Color('#2c86b8');

// Land zones. The first is open; the rest are cleared on the map tab.
// A 'fill' zone is a cove of sea that becomes land once it is filled in.
export const ZONES = [
  { name: 'Стартовая долина', x: 0, z: 0, r: 26, open: true, cost: null },
  { name: 'Восточная опушка', x: 34, z: 0, r: 13, open: false, level: 1, cost: { coins: 120, wood: 120 } },
  { name: 'Северный лес', x: -6, z: -30, r: 13, open: false, level: 2, cost: { coins: 180, wood: 180 } },
  { name: 'Луг у реки', x: -28, z: 6, r: 11, open: false, level: 2, cost: { coins: 220, wood: 220 } },
  { name: 'Южный берег', x: 6, z: 28, r: 11, open: false, level: 3, cost: { coins: 260, wood: 260 } },
  { name: 'Бухта', x: 50, z: -20, r: 11, open: false, kind: 'fill', level: 4, cost: { coins: 360, stone: 80 } },
  { name: 'Дальний мыс', x: -44, z: -28, r: 11, open: false, level: 5, cost: { coins: 420, wood: 300, stone: 120 } },
  { name: 'Западный луг', x: -34, z: 22, r: 12, open: false, kind: 'fill', level: 3, cost: { coins: 300, stone: 60 } },
  { name: 'Тихий залив', x: 30, z: 30, r: 12, open: false, kind: 'fill', level: 5, cost: { coins: 480, wood: 260, stone: 140 } },
];

const blockers = [];
const worldObjects = []; // gatherable trees and stones
const zoneProps = []; // everything that belongs to a zone
const swayers = []; // tree crowns, grass and reeds that move in the wind
let water = null;
let groundGeo = null;
const waterTime = { value: 0 };
const treeData = []; // forest records, drawn as instanced meshes
const stoneData = [];
const instanceMeshes = [];
const meadowLayers = []; // the meadow is hidden under the snow
let rockLayer = null; // the stone instances, whitened by snow
const zoneDiscs = []; // filled coves, painted with the rest of the ground
const UP = new THREE.Vector3(0, 1, 0);

export function addBlocker(x, z, r, obj) {
  blockers.push({ x, z, r, obj });
}

// Frees the ground where a building stood, when it is sold or moved.
export function removeBlocker(obj) {
  for (let i = blockers.length - 1; i >= 0; i--) {
    if (blockers[i].obj === obj) blockers.splice(i, 1);
  }
}

export function distToLine(x, z, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z));
  }
  return best;
}

// The island is a wobbly circle: coastRadius gives its edge at each angle.
function coastRadius(th) {
  return 44 + 5.2 * Math.sin(3 * th + 1) + 3.4 * Math.sin(5 * th + 2.3) + 1.7 * Math.sin(9 * th + 0.5);
}

export function coastDist(x, z) {
  return coastRadius(Math.atan2(z, x)) - Math.hypot(x, z);
}

function ratio(x, z) {
  return Math.hypot(x, z) / coastRadius(Math.atan2(z, x));
}

export function zoneIndexAt(x, z) {
  return ZONES.findIndex((zn) => Math.hypot(zn.x - x, zn.z - z) <= zn.r);
}

export function spaceFree(x, z, r, except = null) {
  return blockers.every((b) => b.obj.userData.gone || b.obj === except || Math.hypot(b.x - x, b.z - z) >= b.r + r);
}

// Where an animal may stand: on dry land, clear of the sea edge and the trails.
export function animalSpotOk(x, z) {
  if (coastDist(x, z) < 2.2) return false;
  return !nearPath(x, z);
}

// A building needs open land: not in the sea, not on the beach, clear space.
export function canBuild(x, z, r) {
  const zone = ZONES.find((zn) => zn.open && Math.hypot(zn.x - x, zn.z - z) <= zn.r - r);
  if (!zone) return false;
  // Filled coves are dry land, even though the coast line has not moved.
  if (zone.kind !== 'fill' && coastDist(x, z) < 3.2 + r) return false;
  return spaceFree(x, z, r);
}

function hash(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function rand(s) {
  return (Math.random() * 2 - 1) * s;
}

function inClearing(x, z) {
  return x > -24 && x < 16 && z > -18 && z < 18;
}

// Flat land up to 84% of the way to the coast, then a slope into the sea.
function heightAt(x, z) {
  const d = ratio(x, z);
  if (d <= 0.84) return (hash(x, z) - 0.5) * 0.1;
  return Math.max(-2, -(d - 0.84) * 10);
}

const mixA = new THREE.Color();
const mixB = new THREE.Color();
const mixC = new THREE.Color();

// The look the island shows: a snowfall covers it exactly like winter does.
function look() {
  return snowy ? 'winter' : season;
}

// Smooth value noise: the snow lies in irregular regions, never in a checkerboard.
function noise2(x, z) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = x - xi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi);
  const b = hash(xi + 1, zi);
  const c = hash(xi, zi + 1);
  const d = hash(xi + 1, zi + 1);
  return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
}

// How deep the snow lies here: 0 is green grass, 1 is a full white cover. Three
// sizes of region are mixed, so one meadow is buried, the next only dusted.
function snowCover(x, z) {
  const n = 0.6 * noise2(x * 0.14, z * 0.14)
    + 0.28 * noise2(x * 0.34 + 7.3, z * 0.34 + 2.1)
    + 0.12 * noise2(x * 0.78 + 3.1, z * 0.78 + 5.7);
  return Math.min(1, Math.max(0, (n - 0.44) / 0.16));
}

function colorAt(cx, cz, c) {
  const s = look();
  const zi = zoneIndexAt(cx, cz);
  const zone = zi >= 0 ? ZONES[zi] : null;
  if (zone && zone.kind === 'fill' && zone.open) return c.set(s === 'winter' ? '#e9efec' : '#8fb74a');
  const d = ratio(cx, cz);
  if (d > 1) return c.set(SEABED);
  if (d > 0.8) return c.set(SEASON_SAND[s]);
  if (zone && !zone.open) return c.set(s === 'winter' ? '#c8d1ce' : LOCKED[0]);
  // soft, slowly changing shades of the season instead of hard patches
  const g = SEASON_GRASS[s];
  const a = 0.5 + 0.5 * Math.sin(cx * 0.09 + cz * 0.06 + 1.3);
  const b = 0.5 + 0.5 * Math.sin(cx * 0.05 - cz * 0.11 + 2.7);
  c.set(g[0]).lerp(mixA.set(g[1]), a).lerp(mixB.set(g[2]), b * 0.35);
  const w = 0.18 * Math.sin(cx * 0.21 + cz * 0.17);
  if (w > 0) c.lerp(mixC.set(g[3]), w);
  else c.offsetHSL(0, 0, w * 0.35);
  // In winter the snow lies in regions of its own depth: thick white in one
  // meadow, a light dusting in the next, and the grass shows where it is thin.
  if (s === 'winter') {
    const snow = snowCover(cx, cz);
    c.lerp(mixB.set('#f7fbfc'), Math.pow(snow, 0.85));
    // a cool blue shade in the deep snow, so drifts read as cold volume
    if (snow > 0.4) c.offsetHSL(0.54, 0.06, -0.035 * (snow - 0.4));
  }
  return c;
}

// Colours every vertex: shared vertices blend, so the meadow reads smoothly.
// With relief, deep snow also lifts the ground a little, so it reads as a drift.
function paintGround(relief = false) {
  const pos = groundGeo.attributes.position;
  const colors = groundGeo.attributes.color;
  const c = new THREE.Color();
  const drifting = relief && season === 'winter';
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    colorAt(x, z, c);
    const v = 0.96 + 0.07 * hash(x * 1.7, z * 1.9);
    colors.setXYZ(i, c.r * v, c.g * v, c.b * v);
    if (relief) pos.setY(i, heightAt(x, z) + (drifting ? 0.24 * snowCover(x, z) : 0));
  }
  if (relief) {
    pos.needsUpdate = true;
    groundGeo.computeVertexNormals();
  }
  colors.needsUpdate = true;
}

// A trail was laid or taken away: the ground itself is painted again, and the
// trail rises a hair above it, so the two never flicker against each other.
export function repaintGround() {
  if (groundGeo) paintGround(true);
}

// Thousands of blades, clover, daisies and pebbles in one draw call each.
export function buildMeadow(scene) {
  const layers = [
    { geometry: new THREE.ConeGeometry(0.06, 0.42, 4), n: 1300, colors: ['#6f9e3c', '#7fab3e', '#8fb74a', '#a7c84f'], y: 0.18, scale: [0.9, 1.7], base: '#ffffff' },
    { geometry: new THREE.IcosahedronGeometry(0.07, 0), n: 420, colors: ['#ffd34d', '#f76d9c', '#fff0c0', '#f79a4a'], y: 0.26, scale: [0.8, 1.2] },
    { geometry: new THREE.DodecahedronGeometry(0.07, 0), n: 120, colors: ['#bfb8a8', '#a9a294'], y: 0.05, scale: [0.8, 1.2] },
  ];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const col = new THREE.Color();

  for (const layer of layers) {
    const mesh = new THREE.InstancedMesh(layer.geometry, windMat(layer.base || '#ffffff'), layer.n);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    let placed = 0;
    for (let i = 0; i < layer.n * 6 && placed < layer.n; i++) {
      const x = rand(HALF - 3);
      const z = rand(HALF - 3);
      const dc = coastDist(x, z);
      if (dc < 3) continue;
      // keep the trails clear, but let grass and flowers grow on the meadow
      if (distToLine(x, z, PATH) < 1.0) continue;
      // nothing grows on a trail: it is bare, light earth
      if (nearPath(x, z)) continue;
      pos.set(x, layer.y + heightAt(x, z), z);
      q.setFromAxisAngle(UP, Math.random() * Math.PI * 2);
      const s = layer.scale[0] + Math.random() * (layer.scale[1] - layer.scale[0]);
      scl.set(s, s, s);
      m.compose(pos, q, scl);
      mesh.setMatrixAt(placed, m);
      col.set(layer.colors[Math.floor(Math.random() * layer.colors.length)]);
      mesh.setColorAt(placed, col);
      placed++;
    }
    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    scene.add(mesh);
    meadowLayers.push({ mesh, placed });
  }
}

function buildGround(scene) {
  const size = HALF * 2;
  // fine enough vertices that a cleared trail paints as an even brown strip
  groundGeo = new THREE.PlaneGeometry(size, size, 160, 160).rotateX(-Math.PI / 2);
  const pos = groundGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  groundGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3));
  groundGeo.computeVertexNormals();
  paintGround(true);

  const ground = new THREE.Mesh(
    groundGeo,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.95,
      // a canvas grain gives the meadow a little relief without any texture file
      bumpMap: grainTexture(30),
      bumpScale: 0.045,
    })
  );
  ground.receiveShadow = true;
  ground.userData.type = 'ground';
  scene.add(ground);

  const seabed = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), mat(SEABED));
  seabed.position.y = -2;
  scene.add(seabed);
}

// A large sea. The waves move on the GPU, so no vertices are touched each frame.
function buildWater(scene) {
  const geometry = new THREE.PlaneGeometry(2000, 2000, 60, 60).rotateX(-Math.PI / 2);
  const pos = geometry.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const foam = new Float32Array(pos.count);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const d = coastDist(pos.getX(i), pos.getZ(i));
    const t = Math.min(1, Math.abs(d) / 10);
    if (t < 0.5) c.copy(SHALLOW).lerp(MID, t * 2);
    else c.copy(MID).lerp(DEEP, (t - 0.5) * 2);
    colors.set([c.r, c.g, c.b], i * 3);
    // foam lives at the waterline and fades a couple of units out
    foam[i] = Math.max(0, 1 - Math.abs(d) / 2.6);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aFoam', new THREE.BufferAttribute(foam, 1));

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, flatShading: true, transparent: true, opacity: 0.82, roughness: 0.24,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = waterTime;
    shader.vertexShader = 'uniform float uTime;\nattribute float aFoam;\nvarying float vFoam;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vFoam = aFoam;
      transformed.y += 0.05 * sin(transformed.x * 0.45 + uTime * 1.1) * cos(transformed.z * 0.4 + uTime * 0.8);
      transformed.y += 0.022 * sin(transformed.x * 1.1 - uTime * 1.6 + transformed.z * 0.7);`
    );
    // the shore gets a soft white foam line that moves with the waves
    shader.fragmentShader = 'uniform float uTime;\nvarying float vFoam;\n' + shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `#include <dithering_fragment>
      float foamRipple = 0.6 + 0.4 * sin(vFoam * 26.0 + uTime * 1.6);
      float foamBand = smoothstep(0.4, 0.95, vFoam) * foamRipple;
      gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.96, 0.99, 1.0), foamBand * 0.85);`
    );
  };

  water = new THREE.Mesh(geometry, material);
  water.position.y = -0.25;
  scene.add(water);

  // A flat ocean reaching the horizon, so the map never ends in a visible edge.
  // It takes the colour of the deep water at the edge of the wave plane, so the
  // seam at the far edge of the wave plane does not show as a band.
  const far = new THREE.Mesh(new THREE.PlaneGeometry(20000, 20000).rotateX(-Math.PI / 2), mat('#' + DEEP.getHexString()));
  far.position.y = -0.32;
  scene.add(far);
}

// Wind and water move in shaders; only the palms are turned here.
export function animateWorld(t) {
  wind.value = t;
  waterTime.value = t;
  for (const o of swayers) {
    const sway = Math.sin(t * 1.3 + o.userData.phase) * 0.035;
    if (o.userData.crown) o.userData.crown.rotation.z = sway;
  }
}

function place(scene, obj, x, z, r, type, zone) {
  obj.position.set(x, 0, z);
  obj.rotation.y = Math.random() * Math.PI * 2;
  obj.userData.zone = zone;
  if (type) obj.userData.type = type;
  scene.add(obj);
  if (r) addBlocker(x, z, r, obj);
  if (type) worldObjects.push(obj);
  zoneProps.push(obj);
  if (obj.userData.crown || obj.userData.phase) swayers.push(obj);
}

// Paths and fences are records with an id, so the player can remove or move
// them. They are drawn as two instanced meshes, rebuilt when the list changes.
const pathTiles = [];
const fenceSegs = [];
const sitePaths = [];
let sitePropsMesh = [];

export function addPathTile(x, z, rot, kind = 0, id = null) {
  const rec = { id: id || `p${pathTiles.length}`, x, z, rot, kind, removed: false };
  pathTiles.push(rec);
  sitePaths.push(rec);
  return rec;
}

// True when (x, z) sits on one of the farm trails.
function nearPath(x, z) {
  for (const p of sitePaths) {
    if (p.removed) continue;
    if (Math.abs(p.x - x) < 1.0 && Math.abs(p.z - z) < 1.0) return true;
  }
  return false;
}

export function addFenceSegment(x, z, rot, id = null) {
  const rec = { id: id || `f${fenceSegs.length}`, x, z, rot, removed: false };
  fenceSegs.push(rec);
  return rec;
}

// Removes a trail tile or fence segment by id, returning whether it existed.
export function removeSiteRecord(id) {
  const rec = pathTiles.find((t) => t.id === id) || fenceSegs.find((f) => f.id === id);
  if (!rec || rec.removed) return false;
  rec.removed = true;
  return true;
}

// The record of a tapped trail tile or fence part, or null. Rails carry two
// entries per segment in their records, so the same lookup covers them.
export function siteRecordAt(hit) {
  const mesh = hit.obj;
  if (!mesh || !mesh.userData.records || hit.instanceId === undefined) return null;
  const rec = mesh.userData.records[hit.instanceId];
  return rec && !rec.removed ? rec : null;
}

// The nearest trail or fence record, for a tap that lands near a mesh edge.
export function nearestSiteRecord(x, z) {
  let best = null;
  let bestD = 1.4;
  for (const list of [pathTiles, fenceSegs]) {
    for (const rec of list) {
      if (rec.removed) continue;
      const d = Math.hypot(rec.x - x, rec.z - z);
      if (d < bestD) {
        bestD = d;
        best = rec;
      }
    }
  }
  return best;
}

// Takes the nearest tree or stone out of the world, returning it or null.
export function removePropNear(x, z, radius = 2.4) {
  let best = null;
  let bestD = radius;
  for (const list of [treeData, stoneData]) {
    for (const rec of list) {
      if (rec.gone) continue;
      const d = Math.hypot(rec.x - x, rec.z - z);
      if (d < bestD) {
        bestD = d;
        best = rec;
      }
    }
  }
  if (best) hideProp(best);
  return best;
}

// The ids of everything the player has taken away, for saving.
export function removedSiteIds() {
  return [...pathTiles, ...fenceSegs].filter((r) => r.removed).map((r) => r.id);
}

// Applies a saved list of removed ids before the props are drawn.
export function applyRemovedSiteIds(ids) {
  for (const id of ids || []) removeSiteRecord(id);
}

let pathMesh = null; // one ribbon of packed earth for every trail on the island
let pathScene = null;
// Half the width of the trail. The same the whole way, so the road reads as one
// strip and never as a string of loose parts.
const PATH_HALF = 0.78;

// The cells the trails run through, snapped to the grid and free of doubles.
function pathCells() {
  const cells = new Map();
  for (const t of sitePaths) {
    if (t.removed) continue;
    const x = Math.round(t.x);
    const z = Math.round(t.z);
    cells.set(`${x}:${z}`, { x, z });
  }
  return cells;
}

// Which cells touch which. Straight neighbours always join; two cells that only
// meet at a corner join too, unless a cell between them already carries the road.
function pathLinks(cells) {
  const has = (x, z) => cells.has(`${x}:${z}`);
  const adj = new Map();
  for (const [key, c] of cells) {
    const list = [];
    for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      if (has(c.x + dx, c.z + dz)) list.push(`${c.x + dx}:${c.z + dz}`);
    }
    for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const ox = c.x + dx;
      const oz = c.z + dz;
      if (has(ox, oz) && !has(ox, c.z) && !has(c.x, oz)) list.push(`${ox}:${oz}`);
    }
    adj.set(key, list);
  }
  return adj;
}

// The road as a few runs of cells, each in the order a walk takes them: every
// end and every fork starts a run, and a ring that is left walks round itself.
function pathRuns(cells, adj) {
  const used = new Set();
  const edge = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const walk = (from, to) => {
    const keys = [from, to];
    used.add(edge(from, to));
    let prev = from;
    let cur = to;
    while (adj.get(cur).length === 2) {
      const next = adj.get(cur).find((n) => n !== prev && !used.has(edge(cur, n)));
      if (!next) break;
      used.add(edge(cur, next));
      keys.push(next);
      prev = cur;
      cur = next;
    }
    return keys;
  };
  const runs = [];
  const starts = [];
  const rings = [];
  for (const [key] of cells) {
    if (adj.get(key).length === 2) rings.push(key);
    else starts.push(key);
  }
  for (const key of starts) {
    if (!adj.get(key).length) {
      // a cell laid on its own is still the player's trail: a small pad
      runs.push({ keys: [key], closed: false });
      continue;
    }
    for (const to of adj.get(key)) {
      if (!used.has(edge(key, to))) runs.push({ keys: walk(key, to), closed: false });
    }
  }
  for (const key of rings) {
    for (const to of adj.get(key)) {
      if (used.has(edge(key, to))) continue;
      const keys = walk(key, to);
      // a ring comes back to its first cell: it is closed once, not twice
      if (keys.length > 1 && keys[keys.length - 1] === key) keys.pop();
      runs.push({ keys, closed: true });
    }
  }
  return runs;
}

// The trails are one ribbon, not a row of tiles: the cells are walked in order,
// and a strip of even width is drawn through them with the ground's own height,
// so straight runs, corners and forks are one continuous road of warm earth.
function buildPaths(scene) {
  pathScene = scene;
  if (pathMesh) {
    scene.remove(pathMesh);
    pathMesh.geometry.dispose();
  }
  pathMesh = null;

  const cells = pathCells();
  if (!cells.size) return;
  const adj = pathLinks(cells);
  const runs = pathRuns(cells, adj);

  const base = new THREE.Color(SEASON_PATH[look()]);
  const color = new THREE.Color();
  const positions = [];
  const colors = [];
  const index = [];

  // Three vertices across the trail: the trodden middle and its two edges, so
  // the rim can be a shade darker without any texture over the geometry.
  const emit = (stations) => {
    if (stations.length < 2) return;
    const start = positions.length / 3;
    for (const st of stations) {
      for (const [side, lift] of [[1, 0.012], [0, 0], [-1, -0.014]]) {
        const px = st.x + st.nx * st.w * side;
        const pz = st.z + st.nz * st.w * side;
        positions.push(px, heightAt(px, pz) + 0.07, pz);
        color.copy(base).offsetHSL(0, 0, lift + (hash(px * 3.7, pz * 3.1) - 0.5) * 0.05);
        colors.push(color.r, color.g, color.b);
      }
    }
    for (let i = 0; i < stations.length - 1; i++) {
      const a = start + i * 3;
      const b = a + 3;
      index.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2);
    }
  };

  // The stations of one run: every cell gives a point and the direction across
  // the road there. A run that really ends is rounded off; one that ends at a
  // fork stops square, so the road it meets covers the join.
  const stationsOf = (run, adj) => {
    const pts = run.keys.map((k) => cells.get(k));
    const n = pts.length;
    if (n === 1) {
      const p = pts[0];
      return [
        { x: p.x - PATH_HALF * 0.9, z: p.z, nx: 0, nz: 1, w: PATH_HALF * 0.45 },
        { x: p.x - PATH_HALF * 0.45, z: p.z, nx: 0, nz: 1, w: PATH_HALF },
        { x: p.x + PATH_HALF * 0.45, z: p.z, nx: 0, nz: 1, w: PATH_HALF },
        { x: p.x + PATH_HALF * 0.9, z: p.z, nx: 0, nz: 1, w: PATH_HALF * 0.45 },
      ];
    }
    const list = [];
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const a = i > 0 ? pts[i - 1] : run.closed ? pts[n - 1] : null;
      const b = i < n - 1 ? pts[i + 1] : run.closed ? pts[0] : null;
      let dx = 0;
      let dz = 0;
      if (b) { dx += b.x - p.x; dz += b.z - p.z; }
      if (a) { dx += p.x - a.x; dz += p.z - a.z; }
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;
      // at a corner the mitre holds both edges the same distance apart, so the
      // road keeps its width through the turn instead of pinching
      let m = 1;
      if (a && b) {
        const back = Math.hypot(p.x - a.x, p.z - a.z) || 1;
        const bn = -(p.z - a.z) / back;
        const bz = (p.x - a.x) / back;
        m = Math.min(1.6, 1 / Math.max(0.6, Math.abs(bn * nx + bz * nz)));
      }
      list.push({ x: p.x, z: p.z, nx, nz, w: PATH_HALF * m });
    }
    // a ring meets itself again, so there is no end to round off
    if (run.closed) {
      list.push({ ...list[0] });
      return list;
    }
    const dir = (end, inner) => {
      let dx = end.x - inner.x;
      let dz = end.z - inner.z;
      const len = Math.hypot(dx, dz) || 1;
      return [dx / len, dz / len];
    };
    const tip = (end, inner) => {
      const [dx, dz] = dir(end, inner);
      return [
        { x: end.x + dx * PATH_HALF * 0.95, z: end.z + dz * PATH_HALF * 0.95, nx: end.nx, nz: end.nz, w: PATH_HALF * 0.4 },
        { x: end.x + dx * PATH_HALF * 0.5, z: end.z + dz * PATH_HALF * 0.5, nx: end.nx, nz: end.nz, w: PATH_HALF * 0.85 },
      ];
    };
    // at a fork the road reaches through the join, under the arm it meets
    const join = (end, inner) => {
      const [dx, dz] = dir(end, inner);
      return { x: end.x + dx * PATH_HALF * 0.72, z: end.z + dz * PATH_HALF * 0.72, nx: end.nx, nz: end.nz, w: PATH_HALF };
    };
    const open = (key) => adj.get(key).length <= 1;
    const head = open(run.keys[0]) ? tip(list[0], list[1]) : [join(list[0], list[1])];
    const tail = open(run.keys[n - 1]) ? tip(list[n - 1], list[n - 2]).reverse() : [join(list[n - 1], list[n - 2])];
    return [...head, ...list, ...tail];
  };

  for (const run of runs) emit(stationsOf(run, adj));
  if (!index.length) return;

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  pathMesh = new THREE.Mesh(geometry, mat('#ffffff', { vertexColors: true, side: THREE.DoubleSide }));
  pathMesh.userData.type = 'ground';
  pathMesh.receiveShadow = true;
  scene.add(pathMesh);
}

export function buildSiteProps(scene) {
  // drop the previous meshes, if any, so a rebuild never doubles them
  for (const m of sitePropsMesh) {
    scene.remove(m);
    m.dispose();
  }
  sitePropsMesh = [];

  buildPaths(scene);

  const fences = fenceSegs.filter((f) => !f.removed);
  if (fences.length) {
    const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 0.7, 0.14), mat('#8b6239'), fences.length);
    const rails = new THREE.InstancedMesh(new THREE.BoxGeometry(1.55, 0.08, 0.06), mat('#a0703f'), fences.length * 2);
    posts.castShadow = true;
    rails.castShadow = true;
    // a fence segment is one post plus two rails: each rail maps back to its segment
    posts.userData.records = fences;
    rails.userData.records = fences.flatMap((f) => [f, f]);
    posts.userData.siteKind = 'fence';
    rails.userData.siteKind = 'fence';
    fences.forEach((s, i) => {
      tmpQ.setFromAxisAngle(UP, s.rot);
      tmpM.compose(tmpP.set(s.x, 0.35, s.z), tmpQ, tmpS.set(1, 1, 1));
      posts.setMatrixAt(i, tmpM);
      for (let k = 0; k < 2; k++) {
        tmpM.compose(tmpP.set(s.x, k ? 0.5 : 0.28, s.z), tmpQ, tmpS.set(1, 1, 1));
        rails.setMatrixAt(i * 2 + k, tmpM);
      }
    });
    posts.instanceMatrix.needsUpdate = true;
    rails.instanceMatrix.needsUpdate = true;
    scene.add(posts, rails);
    sitePropsMesh.push(posts, rails);
  }
}


function makeTree() {
  const pine = Math.random() < 0.5;
  const color = Math.random() < 0.12 ? pick(AUTUMN) : pick(pine ? PINES : GREENS);
  const kind = pine ? 'pine' : Math.random() < 0.25 ? 'birch' : 'round';
  return createTree(kind, color, 0.8 + Math.random() * 0.5);
}

const KINDS = {
  tree: { r: 0.55, type: 'tree', make: makeTree },
  palm: { r: 0.6, type: 'tree', coast: 6, make: () => createPalm(0.8 + Math.random() * 0.4) },
  stone: { r: 0.5, type: 'stone', make: createStone },
  boulder: { r: 1.0, type: 'stone', make: createBoulder },
  bush: { r: 0.5, make: () => createBush(pick(GREENS), 0.9 + Math.random() * 0.5) },
  flowers: { r: 0, make: createFlowers },
  tuft: { r: 0, make: createGrassTuft },
  mushroom: { r: 0, make: createMushroom },
  pebbles: { r: 0, make: createPebbles },
  reeds: { r: 0, shore: true, make: createReeds },
};

function randomPoint(zone) {
  if (!zone) return [rand(HALF - 2), rand(HALF - 2)];
  const a = Math.random() * Math.PI * 2;
  const r = Math.sqrt(Math.random()) * zone.r;
  return [zone.x + Math.cos(a) * r, zone.z + Math.sin(a) * r];
}

// Places up to count objects of a kind, anywhere on land or inside one zone.
function scatter(scene, kind, count, { zone = null, tries = 10 } = {}) {
  const k = KINDS[kind];
  let placed = 0;
  for (let n = 0; n < count * tries && placed < count; n++) {
    const [x, z] = randomPoint(zone);
    const dc = coastDist(x, z);
    // Nothing with a trunk or a rock may stand on the beach or in the sea.
    if (k.shore) {
      if (dc > 2.0 || dc < 0.2) continue;
    } else if (k.r > 0) {
      if (dc < 5) continue;
    } else if (dc < 3) {
      continue;
    }
    if (k.coast && dc > k.coast) continue;
    const zi = zoneIndexAt(x, z);
    if (zi === 0 && inClearing(x, z)) continue;
    if (k.r && !spaceFree(x, z, k.r)) continue;
    if (kind === 'tree' || kind === 'stone') {
      const rec = kind === 'tree' ? makeTreeRecord(x, z, zi) : makeStoneRecord(x, z, zi);
      addBlocker(x, z, rec.r, rec);
      worldObjects.push(rec);
      zoneProps.push(rec);
      (kind === 'tree' ? treeData : stoneData).push(rec);
      placed++;
      continue;
    }
    place(scene, k.make(), x, z, k.r, k.type, zi);
    placed++;
  }
}

function makeTreeRecord(x, z, zone) {
  const pine = Math.random() < 0.5;
  const kind = pine ? 'pine' : Math.random() < 0.25 ? 'birch' : 'round';
  const color = Math.random() < 0.12 ? pick(AUTUMN) : pick(pine ? PINES : GREENS);
  const rec = {
    type: 'tree', kind, x, z, zone, r: 0.55, s: 0.8 + Math.random() * 0.5,
    rot: Math.random() * Math.PI * 2, color, gone: false, parts: [],
    // which shade of the seasonal crown palette this tree wears
    tone: Math.floor(Math.random() * 3),
  };
  rec.userData = rec;
  return rec;
}

function makeStoneRecord(x, z, zone) {
  const rec = {
    type: 'stone', kind: 'stone', x, z, zone, r: 0.5, s: 0.7 + Math.random() * 0.5,
    rot: Math.random() * Math.PI * 2, gone: false, parts: [],
  };
  rec.userData = rec;
  return rec;
}

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpP = new THREE.Vector3();
const tmpS = new THREE.Vector3();
const tmpColor = new THREE.Color();
const liftColor = new THREE.Color();

function pushInstance(mesh, rec, px, py, pz, sx, sy, sz, rot, color, lift = 0) {
  tmpQ.setFromAxisAngle(UP, rot);
  tmpM.compose(tmpP.set(px, py, pz), tmpQ, tmpS.set(sx, sy, sz));
  const index = mesh.count;
  mesh.count += 1;
  mesh.setMatrixAt(index, tmpM);
  if (color) mesh.setColorAt(index, color);
  mesh.userData.records[index] = rec;
  // A crown part is recoloured by a season; lift marks its lighter top tier.
  rec.parts.push({ mesh, index, m: tmpM.clone(), crown: Boolean(mesh.userData.crown), lift });
}

function layer(scene, geometry, color, records, castShadow, capacity) {
  const mesh = new THREE.InstancedMesh(geometry, windMat(color), Math.max(1, capacity));
  mesh.count = 0;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = false;
  mesh.userData.type = records.length ? records[0].type : 'tree';
  mesh.userData.records = [];
  mesh.userData.crown = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(mesh);
  instanceMeshes.push(mesh);
  return mesh;
}

// The whole forest and every stone in a handful of draw calls.
function buildInstances(scene) {
  const trunkGeo = new THREE.CylinderGeometry(0.1, 0.14, 1, 5);
  const coneGeo = new THREE.ConeGeometry(1, 1, 6);
  const blobGeo = new THREE.IcosahedronGeometry(1, 0);
  const stoneGeo = new THREE.DodecahedronGeometry(0.45, 0);

  const pineTier = layer(scene, coneGeo, '#ffffff', treeData, false, treeData.length * 3);
  const leafBlob = layer(scene, blobGeo, '#ffffff', treeData, false, treeData.length * 2);
  const trunks = layer(scene, trunkGeo, '#7a5232', treeData, false, treeData.length);
  const rocks = layer(scene, stoneGeo, '#9b9690', stoneData, false, stoneData.length);

  // The two crown layers answer to a season; trunks and rocks keep their colour.
  pineTier.userData.crown = true;
  leafBlob.userData.crown = true;
  rockLayer = rocks;

  const color = new THREE.Color();
  for (const t of treeData) {
    const s = t.s;
    pushInstance(trunks, t, t.x, 0.5 * s, t.z, 0.7 * s, 1 * s, 0.7 * s, t.rot, null);
    color.set(t.color);
    if (t.kind === 'pine') {
      [[1.0, 1.3, 1.0], [1.7, 1.05, 0.78], [2.3, 0.9, 0.55]].forEach(([y, h, r], i) => {
        // the top tier is a shade lighter, and a season keeps that lift
        pushInstance(pineTier, t, t.x, y * s, t.z, r * s, h * s, r * s, t.rot, color, i === 2 ? 0.07 : 0);
      });
    } else if (t.kind === 'birch') {
      color.set('#a7c84f');
      pushInstance(leafBlob, t, t.x, 2.2 * s, t.z, 0.7 * s, 0.9 * s, 0.7 * s, t.rot, color);
      pushInstance(leafBlob, t, t.x + 0.35 * s, 2.55 * s, t.z + 0.2 * s, 0.4 * s, 0.45 * s, 0.4 * s, t.rot, color);
    } else {
      pushInstance(leafBlob, t, t.x, 1.8 * s, t.z, 0.95 * s, 0.85 * s, 0.95 * s, t.rot, color);
      pushInstance(leafBlob, t, t.x + 0.45 * s, 1.55 * s, t.z + 0.25 * s, 0.55 * s, 0.5 * s, 0.55 * s, t.rot, color, 0.07);
    }
  }
  for (const s of stoneData) {
    pushInstance(rocks, s, s.x, 0.3 * s.s, s.z, s.s, s.s * 0.8, s.s, s.rot, null);
  }

  // Baked contact shadows under the forest and the stones: one instanced layer
  // of soft dark discs, so every prop sits on the meadow instead of floating.
  const discGeo = new THREE.CircleGeometry(1, 10).rotateX(-Math.PI / 2);
  const discMat = mat('#2a1e10', { transparent: true, opacity: 0.2, depthWrite: false });
  const contact = new THREE.InstancedMesh(discGeo, discMat, treeData.length + stoneData.length);
  contact.castShadow = false;
  contact.receiveShadow = false;
  contact.renderOrder = -1;
  tmpQ.identity();
  let placedShadows = 0;
  for (const t of treeData) {
    const r = 0.8 * t.s;
    tmpM.compose(tmpP.set(t.x, 0.03, t.z), tmpQ, tmpS.set(r, 1, r));
    contact.setMatrixAt(placedShadows++, tmpM);
  }
  for (const s of stoneData) {
    const r = 0.6 * s.s;
    tmpM.compose(tmpP.set(s.x, 0.03, s.z), tmpQ, tmpS.set(r, 1, r));
    contact.setMatrixAt(placedShadows++, tmpM);
  }
  contact.count = placedShadows;
  contact.instanceMatrix.needsUpdate = true;
  scene.add(contact);
  instanceMeshes.push(contact);

  for (const mesh of instanceMeshes) {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
}

export function instanceRecord(mesh, instanceId) {
  return mesh.userData.records ? mesh.userData.records[instanceId] || null : null;
}

// Takes a tree or stone out of the world without touching the other instances.
// A prop placed as a group has no instance parts, so it is only guarded here.
const hiddenMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
export function hideProp(rec) {
  rec.gone = true;
  for (const part of rec.parts || []) {
    part.mesh.setMatrixAt(part.index, hiddenMatrix);
    part.mesh.instanceMatrix.needsUpdate = true;
  }
}

export function showProp(rec) {
  rec.gone = false;
  for (const part of rec.parts || []) {
    part.mesh.setMatrixAt(part.index, part.m);
    part.mesh.instanceMatrix.needsUpdate = true;
  }
}

// A season recolours the island in place: the ground, the crowns and the meadow.
// Nothing is rebuilt here, so opening the game in a new season costs one repaint.
export function applySeason(name) {
  if (!SEASON_GRASS[name]) return;
  season = name;
  paintSeason();
}

// Snowfall is weather, not a season: its snow covers the island while it falls.
export function setSnow(on) {
  if (snowy === on) return;
  snowy = on;
  paintSeason();
}

function paintSeason() {
  const s = look();
  if (groundGeo) paintGround(true);
  // the trails wear the season too, so they are laid again in its colour
  if (pathScene) buildPaths(pathScene);
  const crowns = SEASON_CROWNS[s];
  for (const t of treeData) {
    const list = t.kind === 'pine' ? crowns.pine : crowns.leaf;
    tmpColor.set(list[t.tone % list.length]);
    for (const part of t.parts) {
      if (!part.crown) continue;
      const c = part.lift ? liftColor.set(tmpColor).offsetHSL(0, 0, part.lift) : tmpColor;
      part.mesh.setColorAt(part.index, c);
      if (part.mesh.instanceColor) part.mesh.instanceColor.needsUpdate = true;
    }
  }
  // Snow lies in patches over the meadow, so the grass still shows through it.
  for (const m of meadowLayers) m.mesh.count = m.placed;
  if (rockLayer) rockLayer.material.color.set(s === 'winter' ? '#e4eae7' : '#9b9690');
  // A filled cove is dry land like the meadow: it wears the same shades.
  for (const disc of zoneDiscs) disc.material = mat(SEASON_GRASS[s][0]);
  // The sea picks up the look too, a tint over the water's own colours.
  if (water) water.material.color.set(SEASON_SEA[s]);
}

// Opens a zone: a cove becomes grass. Returns what stands there, to be cleared.
export function openZone(scene, i) {
  const zn = ZONES[i];
  zn.open = true;
  if (zn.kind === 'fill') {
    const disc = new THREE.Mesh(new THREE.CircleGeometry(zn.r, 26).rotateX(-Math.PI / 2), mat(SEASON_GRASS[look()][0]));
    disc.position.set(zn.x, 0.06, zn.z);
    disc.receiveShadow = true;
    disc.userData.type = 'ground';
    scene.add(disc);
    zoneDiscs.push(disc);
  }
  paintGround();
  return zoneProps.filter((o) => o.userData.zone === i && !o.userData.gone);
}

// What the minimap needs.
export function worldSnapshot() {
  return {
    zones: ZONES.map((z) => ({ x: z.x, z: z.z, r: z.r, open: z.open })),
    trees: treeData.filter((t) => !t.gone).map((t) => ({ x: t.x, z: t.z })),
    stones: stoneData.filter((s) => !s.gone).map((s) => ({ x: s.x, z: s.z })),
    half: HALF,
  };
}

export function buildWorld(scene) {
  // The island comes with one trail: a main road from the porch, past the beds
  // and out to the middle of the clearing, with two clear forks. Every cell
  // touches the next one, so the road is joined from end to end.
  const trail = [
    // main: porch -> beds -> the middle of the clearing
    [-3, 0], [-2, 0], [-1, 0], [0, 0], [1, 0], [1, 1], [1, 2], [2, 3], [3, 3],
    // fork to the vegetable beds
    [-1, -1], [-1, -2], [-2, -2], [-3, -2],
    // fork to the coop yard
    [2, 1], [3, 1],
  ];
  for (const [x, z] of trail) addPathTile(x, z, 0);
  buildGround(scene);
  buildWater(scene);

  // Forest belt around the meadow: dense, so there is plenty to clear.
  scatter(scene, 'tree', 760);
  scatter(scene, 'palm', 16, { tries: 80 });
  scatter(scene, 'stone', 40);
  scatter(scene, 'boulder', 14);
  scatter(scene, 'bush', 90);
  scatter(scene, 'mushroom', 24);
  scatter(scene, 'reeds', 26);

  // Dense forest in each zone: clearing a closed zone is what opens it.
  ZONES.forEach((zn) => {
    if (zn.kind === 'fill' || zn.open) return;
    const count = Math.round(zn.r * zn.r * 0.4);
    scatter(scene, 'tree', count, { zone: zn, tries: 8 });
    scatter(scene, 'bush', Math.round(count * 0.22), { zone: zn, tries: 6 });
  });

  // A sign at the heart of every closed zone; tapping it opens the map.
  ZONES.forEach((zn, i) => {
    if (zn.open) return;
    // stand the sign on dry land, at the edge of the zone nearest the island
    let sx = zn.x;
    let sz = zn.z;
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      const tx = zn.x + Math.cos(a) * zn.r * 0.55;
      const tz = zn.z + Math.sin(a) * zn.r * 0.55;
      if (coastDist(tx, tz) > 4) {
        sx = tx;
        sz = tz;
        break;
      }
    }
    place(scene, createZoneSign(), sx, sz, 0, 'zonesign', i);
  });

  buildInstances(scene);
}

