import * as THREE from 'three';
import {
  mat, wind, windMat, lawnTexture, grassTuftGeometry, grassMat, grassTint,
  createTree, createPalm, createStone, createBoulder, createBush, createMushroom, createReeds,
  createZoneSign, aoMatShared,
} from './models.js';

export const HALF = 62;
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
// The meadow's two ends: deep and cool at the roots, warm and light at the tips.
// Winter keeps the green under a dusting of snow instead of losing it.
const SEASON_GRASS_TINT = {
  spring: ['#3f6a26', '#a8cf5f'],
  summer: ['#4a6b21', '#bacd58'],
  autumn: ['#5f5c22', '#c6b25e'],
  winter: ['#7b8a6c', '#dbe4e3'],
};
// How much of the meadow a season shows: flowers close in autumn, and winter
// leaves only the blades that are still standing in the snow.
const SEASON_MEADOW = {
  spring: { flowers: 1, pebbles: 1 },
  summer: { flowers: 0.7, pebbles: 1 },
  autumn: { flowers: 0, pebbles: 1 },
  winter: { flowers: 0, pebbles: 1 },
};
const SEASON_GRASS_COUNT = { spring: 1, summer: 1, autumn: 0.85, winter: 0.6 };
// A multiplier on the water's own colours: warm in autumn, pale in winter.
const SEASON_SEA = { spring: '#ffffff', summer: '#ffffff', autumn: '#ffe6c4', winter: '#d8edf6' };
let season = 'summer';
let snowy = false; // snowfall covers the island, whatever the season
const SEABED = '#4d8c9c';
const SHALLOW = new THREE.Color('#9fe8d6');
const TURQ = new THREE.Color('#43c8c9');
const MID = new THREE.Color('#33a6c4');
const DEEP = new THREE.Color('#1f6fa8');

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
let shoreFoam = null; // the foam line at the waterline, whiter under the snow
let groundGeo = null;
const waterTime = { value: 0 };
const treeData = []; // forest records, drawn as instanced meshes
const stoneData = [];
const bushData = [];
const instanceMeshes = [];
const meadowLayers = []; // flowers and pebbles, thinner in the cold
let rockLayer = null; // the stone instances, whitened by snow
const zoneDiscs = []; // filled coves, painted with the rest of the ground
const UP = new THREE.Vector3(0, 1, 0);
// A matrix that shrinks an instance to nothing: a hidden tree, stone or disc.
const hiddenMatrix = new THREE.Matrix4().makeScale(0, 0, 0);

export function addBlocker(x, z, r, obj) {
  blockers.push({ x, z, r, obj });
}

// Frees the ground where a building stood, when it is sold or moved.
export function removeBlocker(obj) {
  for (let i = blockers.length - 1; i >= 0; i--) {
    if (blockers[i].obj === obj) blockers.splice(i, 1);
  }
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

// Where an animal may stand: on dry land, clear of the sea edge.
export function animalSpotOk(x, z) {
  return coastDist(x, z) >= 2.2;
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
  if (d > 0.8) {
    c.set(SEASON_SAND[s]);
    // a wet band just above the waterline: darker sand, so the shore reads as an edge
    const wet = Math.max(0, 1 - Math.abs(d - 0.852) / 0.012);
    return wet > 0 ? c.lerp(mixC.set(s === 'winter' ? '#b9c6c4' : '#c4a36a'), wet * 0.7) : c;
  }
  if (zone && !zone.open) return c.set(s === 'winter' ? '#c8d1ce' : LOCKED[0]);
  // soft, slowly changing shades of the season instead of hard patches
  const g = SEASON_GRASS[s];
  const a = 0.5 + 0.5 * Math.sin(cx * 0.09 + cz * 0.06 + 1.3);
  const b = 0.5 + 0.5 * Math.sin(cx * 0.05 - cz * 0.11 + 2.7);
  c.set(g[0]).lerp(mixA.set(g[1]), a).lerp(mixB.set(g[2]), b * 0.35);
  const w = 0.18 * Math.sin(cx * 0.21 + cz * 0.17);
  if (w > 0) c.lerp(mixC.set(g[3]), w);
  else c.offsetHSL(0, 0, w * 0.35);
  // Sunlit and shaded stretches a few metres across: the eye reads a meadow as
  // one place, not as a flat plate of green.
  const patch = noise2(cx * 0.06 + 3.1, cz * 0.06 + 8.7);
  c.offsetHSL((patch - 0.5) * 0.012, 0.04 * (0.5 - patch), (patch - 0.5) * 0.1);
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

// Paints the ground again, on the island's own heights.
export function repaintGround() {
  if (groundGeo) paintGround(true);
}

// The meadow's grass: every tuft of the island in one draw call, and the few
// flowers and pebbles that go with it in one more each.
let grassMesh = null;
let grassPlaced = 0;
const grassSpots = [];

export function buildMeadow(scene) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const col = new THREE.Color();

  // Grass grows in stands, not in a grid: one patch of ground takes a whole
  // clump, so the meadow has thick places and thin ones.
  const spots = [];
  const tuft = (x, z) => {
    if (Math.abs(x) > HALF - 3 || Math.abs(z) > HALF - 3) return;
    if (coastDist(x, z) < 3) return;
    // the farmhouse stands on its own footing, with no blades inside it
    if (Math.hypot(x + 5, z + 1) < 2.2) return;
    // a building already placed keeps its own ground bare
    for (const a of grassCleared) {
      if (Math.hypot(a.x - x, a.z - z) <= a.r) return;
    }
    spots.push([x, z]);
  };
  const clump = (x, z, r, n) => {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.sqrt(Math.random()) * r;
      tuft(x + Math.cos(a) * d, z + Math.sin(a) * d);
    }
  };

  // The open meadow, thinner in the middle of the glade where the beds of the
  // farm go, so a field has its own space from the start.
  for (let c = 0; c < 210; c++) {
    const x = rand(HALF - 5);
    const z = rand(HALF - 5);
    if (coastDist(x, z) < 5) continue;
    const inGlade = Math.hypot(x * 0.85, z) < 10;
    clump(x, z, 1.4 + Math.random() * 1.5, inGlade ? 2 + Math.floor(Math.random() * 3) : 6 + Math.floor(Math.random() * 7));
  }
  // Around the farmhouse: the meadow comes right up to the porch.
  for (let i = 0; i < 28; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 2.8 + Math.random() * 3.4;
    clump(-5 + Math.cos(a) * r, -1 + Math.sin(a) * r, 1.0, 2 + Math.floor(Math.random() * 3));
  }
  // The edge of the glade: a loose ring of grass, so the farm reads as a
  // clearing in the meadow and not as a bare square.
  for (let i = 0; i < 110; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 14 + Math.random() * 9;
    clump(Math.cos(a) * r * 1.05, Math.sin(a) * r * 0.85, 1.2, 4 + Math.floor(Math.random() * 5));
  }
  // At the foot of the forest and of every stone: grass stands where the ground
  // is shaded, so the props are in the meadow instead of on it.
  for (let i = 0; i < treeData.length; i += 3) {
    const t = treeData[i];
    if (t.gone) continue;
    clump(t.x, t.z, 1.1, 2 + Math.floor(Math.random() * 3));
  }
  for (const s of stoneData) {
    clump(s.x, s.z, 1.0, 1 + Math.floor(Math.random() * 3));
  }

  grassMesh = new THREE.InstancedMesh(grassTuftGeometry(), grassMat(), Math.max(1, spots.length));
  grassMesh.castShadow = false;
  grassMesh.receiveShadow = false;
  // The grass is not a tap target: no userData.type, so a tap passes to the
  // ground under it and the meadow never swallows a tap on a building.
  grassSpots.length = 0;
  for (let i = 0; i < spots.length; i++) {
    const [x, z] = spots[i];
    pos.set(x, heightAt(x, z) - 0.02, z);
    q.setFromAxisAngle(UP, Math.random() * Math.PI * 2);
    const s = 0.7 + Math.random() * 0.6;
    scl.set(s, s * (0.85 + Math.random() * 0.45), s);
    m.compose(pos, q, scl);
    grassMesh.setMatrixAt(i, m);
    // every tuft takes a shade of its own, so a stand is never one flat green
    col.setScalar(0.88 + Math.random() * 0.16);
    col.offsetHSL(0, 0, (Math.random() - 0.5) * 0.04);
    grassMesh.setColorAt(i, col);
    grassSpots.push({ x, z, alive: true });
  }
  grassMesh.count = spots.length;
  grassPlaced = spots.length;
  grassMesh.instanceMatrix.needsUpdate = true;
  if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
  scene.add(grassMesh);

  // Flowers and pebbles between the grass, one small instanced layer each.
  const small = [
    { kind: 'flowers', geometry: new THREE.IcosahedronGeometry(0.075, 0), n: 320, colors: ['#ffd34d', '#f76d9c', '#fff0c0', '#f79a4a', '#c9b4f0'], y: 0.3, scale: [0.8, 1.2] },
    { kind: 'pebbles', geometry: new THREE.DodecahedronGeometry(0.07, 0), n: 120, colors: ['#bfb8a8', '#a9a294'], y: 0.05, scale: [0.8, 1.2] },
  ];
  for (const layer of small) {
    const mesh = new THREE.InstancedMesh(layer.geometry, windMat('#ffffff'), layer.n);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    let placed = 0;
    for (let i = 0; i < layer.n * 5 && placed < layer.n; i++) {
      const x = rand(HALF - 4);
      const z = rand(HALF - 4);
      if (coastDist(x, z) < 4) continue;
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
    meadowLayers.push({ mesh, placed, kind: layer.kind });
  }

  paintMeadow();
}

// The meadow wears the season: the roots and the tips of the grass take its two
// colours, and the flowers close in the cold. Nothing is rebuilt for it.
function paintMeadow() {
  const s = look();
  const tint = SEASON_GRASS_TINT[s];
  grassTint.root.set(tint[0]);
  grassTint.tip.set(tint[1]);
  if (grassMesh) grassMesh.count = Math.round(grassPlaced * SEASON_GRASS_COUNT[s]);
  const have = SEASON_MEADOW[s];
  for (const layer of meadowLayers) layer.mesh.count = Math.round(layer.placed * (have[layer.kind] ?? 1));
}

// A building takes the grass under it away without rebuilding the meadow: the
// tufts are still in the buffer, they are only set to nothing. A building placed
// before the meadow was laid is remembered, so no tuft grows under it at all.
const grassCleared = [];
export function clearGrassAt(x, z, r) {
  grassCleared.push({ x, z, r: r + 0.5 });
  if (!grassMesh) return;
  const reach = r + 0.5;
  let changed = false;
  for (let i = 0; i < grassSpots.length; i++) {
    const s = grassSpots[i];
    if (!s.alive || Math.hypot(s.x - x, s.z - z) > reach) continue;
    s.alive = false;
    grassMesh.setMatrixAt(i, hiddenMatrix);
    changed = true;
  }
  if (changed) grassMesh.instanceMatrix.needsUpdate = true;
}

function buildGround(scene) {
  const size = HALF * 2;
  // fine enough vertices that the meadow, the snow and the shade of a building
  // are painted smoothly, without a visible grid on the ground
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
      // the lawn: clumps of deeper green, dry blades and bare soil, tiled over
      // the whole island, and the same canvas gives it a little relief
      map: lawnTexture(30),
      bumpMap: lawnTexture(30),
      bumpScale: 0.07,
      roughness: 0.95,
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
  // The wave plane covers the island and its bay: fine enough here that the
  // colour ramp and the fishing pier sit on a smooth surface, while a plain
  // plane far below it carries the sea to the horizon.
  const geometry = new THREE.PlaneGeometry(460, 460, 120, 120).rotateX(-Math.PI / 2);
  const pos = geometry.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const foam = new Float32Array(pos.count);
  const depth = new Float32Array(pos.count);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const d = coastDist(pos.getX(i), pos.getZ(i));
    // the sea runs from a bright turquoise over the shallows, through the
    // green of the reef, into a deep saturated blue further out
    const t = Math.min(1, Math.abs(d) / 15);
    if (t < 0.4) c.copy(SHALLOW).lerp(TURQ, t / 0.4);
    else if (t < 0.78) c.copy(TURQ).lerp(MID, (t - 0.4) / 0.38);
    else c.copy(MID).lerp(DEEP, (t - 0.78) / 0.22);
    colors.set([c.r, c.g, c.b], i * 3);
    depth[i] = t;
    // foam lives at the waterline and dies a few metres out
    foam[i] = Math.max(0, 1 - Math.abs(d) / 3.2);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aFoam', new THREE.BufferAttribute(foam, 1));
  geometry.setAttribute('aDepth', new THREE.BufferAttribute(depth, 1));

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, flatShading: true, transparent: true, opacity: 0.84, roughness: 0.22,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = waterTime;
    shader.vertexShader = 'uniform float uTime;\nattribute float aFoam;\nattribute float aDepth;\n'
      + 'varying float vFoam;\nvarying float vDepth;\nvarying vec3 vWorld;\n'
      + shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vFoam = aFoam;
        vDepth = aDepth;
        // three crossing wave trains, so the surface rolls instead of pulsing
        transformed.y += 0.07 * sin(transformed.x * 0.4 + uTime * 1.0) * cos(transformed.z * 0.36 + uTime * 0.7);
        transformed.y += 0.03 * sin(transformed.x * 0.9 - uTime * 1.5 + transformed.z * 0.6);
        transformed.y += 0.015 * sin(transformed.x * 2.1 + transformed.z * 1.9 + uTime * 2.2);
        vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );
    // the surface catches the light in slow bands, and the shore gets a foam
    // line that rolls in and out with the waves
    shader.fragmentShader = 'uniform float uTime;\nvarying float vFoam;\nvarying float vDepth;\nvarying vec3 vWorld;\n'
      + shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
        float ripple = sin(vWorld.x * 0.55 + uTime * 0.7) * cos(vWorld.z * 0.5 - uTime * 0.55);
        gl_FragColor.rgb *= 0.97 + 0.07 * ripple;
        // the shallows keep a warmer green, the open sea stays deep and cool
        gl_FragColor.rgb += vec3(0.035, 0.075, 0.06) * (1.0 - vDepth);
        float pulse = 0.55 + 0.45 * sin(vFoam * 26.0 + uTime * 1.6);
        float reach = smoothstep(0.32, 0.92, vFoam + 0.1 * sin(uTime * 1.2 - vFoam * 8.0));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.97, 0.99, 1.0), reach * pulse * 0.8);`
      );
  };

  water = new THREE.Mesh(geometry, material);
  water.position.y = -0.25;
  scene.add(water);

  // A foam ring right on the waterline: a couple of hundred points, so the
  // shore stays crisp while the sea plane is coarse out in the bay.
  const steps = 240;
  const foamPos = [];
  const foamEdge = [];
  for (let i = 0; i <= steps; i++) {
    const th = (i / steps) * Math.PI * 2;
    const r = coastRadius(th);
    const cx = Math.cos(th);
    const cz = Math.sin(th);
    // the inner edge is tucked under the sand, the outer one dies in the sea
    foamPos.push(cx * (r - 0.8), 0, cz * (r - 0.8));
    foamPos.push(cx * (r + 2.2), 0, cz * (r + 2.2));
    foamEdge.push(1, 0);
  }
  const foamGeo = new THREE.BufferGeometry();
  foamGeo.setAttribute('position', new THREE.Float32BufferAttribute(foamPos, 3));
  foamGeo.setAttribute('aEdge', new THREE.Float32BufferAttribute(foamEdge, 1));
  const foamIndex = [];
  for (let i = 0; i < steps; i++) {
    const a = i * 2;
    foamIndex.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  foamGeo.setIndex(foamIndex);
  const foamMaterial = new THREE.MeshBasicMaterial({
    color: '#ffffff', transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide,
  });
  foamMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = waterTime;
    shader.vertexShader = 'attribute float aEdge;\nvarying float vEdge;\n'
      + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n        vEdge = aEdge;');
    shader.fragmentShader = 'uniform float uTime;\nvarying float vEdge;\n'
      + shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
        // the surf rolls in and out instead of standing still on the sand
        float pulse = 0.5 + 0.5 * sin(uTime * 1.3 + vEdge * 5.0);
        gl_FragColor.a *= vEdge * (0.45 + 0.5 * pulse);`
      );
  };
  const foamRing = new THREE.Mesh(foamGeo, foamMaterial);
  foamRing.position.y = -0.16;
  foamRing.renderOrder = 1;
  scene.add(foamRing);
  shoreFoam = foamRing;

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

// Fences are records with an id, so the player can take a segment away. They are
// drawn as two instanced meshes, rebuilt when the list changes.
const fenceSegs = [];
let sitePropsMesh = [];

export function addFenceSegment(x, z, rot, id = null) {
  const rec = { id: id || `f${fenceSegs.length}`, x, z, rot, removed: false };
  fenceSegs.push(rec);
  return rec;
}

// Removes a fence segment by id, returning whether it existed.
export function removeSiteRecord(id) {
  const rec = fenceSegs.find((f) => f.id === id);
  if (!rec || rec.removed) return false;
  rec.removed = true;
  return true;
}

// The record of a tapped fence part, or null. Rails carry two entries per
// segment in their records, so the same lookup covers them.
export function siteRecordAt(hit) {
  const mesh = hit.obj;
  if (!mesh || !mesh.userData.records || hit.instanceId === undefined) return null;
  const rec = mesh.userData.records[hit.instanceId];
  return rec && !rec.removed ? rec : null;
}

// The nearest fence record, for a tap that lands near a mesh edge.
export function nearestSiteRecord(x, z) {
  let best = null;
  let bestD = 1.4;
  for (const rec of fenceSegs) {
    if (rec.removed) continue;
    const d = Math.hypot(rec.x - x, rec.z - z);
    if (d < bestD) {
      bestD = d;
      best = rec;
    }
  }
  return best;
}

// Pebbles on the wet sand at the waterline, and low tussocks in the meadow: two
// instanced layers that break up the flat ground. Winter hides the tussocks.
let pebbleMesh = null;
let hummockMesh = null;
function buildNatureDetail(scene) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const c = new THREE.Color();

  // the water line sits near 86% of the way to the coast: pebbles lie just above it
  const pebbles = [];
  for (let i = 0; i < 900 && pebbles.length < 150; i++) {
    const th = Math.random() * Math.PI * 2;
    const d = 0.84 + Math.random() * 0.02;
    pebbles.push([Math.cos(th) * coastRadius(th) * d, Math.sin(th) * coastRadius(th) * d]);
  }
  const stones = ['#cfc7b4', '#b9b2a2', '#d8cfbb', '#a9a28f'];
  pebbleMesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.16, 0), mat('#ffffff'), Math.max(1, pebbles.length));
  pebbleMesh.castShadow = false;
  pebbleMesh.receiveShadow = true;
  pebbles.forEach(([x, z], i) => {
    q.setFromAxisAngle(UP, Math.random() * Math.PI * 2);
    s.set(0.8 + Math.random() * 0.7, 0.55 + Math.random() * 0.3, 0.8 + Math.random() * 0.7);
    p.set(x, heightAt(x, z) + 0.02, z);
    m.compose(p, q, s);
    pebbleMesh.setMatrixAt(i, m);
    pebbleMesh.setColorAt(i, c.set(stones[Math.floor(Math.random() * stones.length)]));
  });
  pebbleMesh.count = pebbles.length;
  pebbleMesh.instanceMatrix.needsUpdate = true;
  if (pebbleMesh.instanceColor) pebbleMesh.instanceColor.needsUpdate = true;
  if (pebbles.length) scene.add(pebbleMesh);

  // tussocks: flattened domes on open meadow, clear of the glade, the trees and the coast
  const hummocks = [];
  for (let i = 0; i < 600 && hummocks.length < 90; i++) {
    const x = rand(HALF - 6);
    const z = rand(HALF - 6);
    if (coastDist(x, z) < 8 || inClearing(x, z)) continue;
    if (!spaceFree(x, z, 1.2)) continue;
    hummocks.push([x, z]);
  }
  const greens = ['#6f9d3c', '#7aa83a', '#628f35'];
  hummockMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2),
    mat('#ffffff'),
    Math.max(1, hummocks.length)
  );
  hummockMesh.castShadow = false;
  hummockMesh.receiveShadow = true;
  hummocks.forEach(([x, z], i) => {
    q.setFromAxisAngle(UP, Math.random() * Math.PI * 2);
    const r = 0.7 + Math.random() * 0.8;
    s.set(r, r * 0.32, r);
    p.set(x, heightAt(x, z) - 0.02, z);
    m.compose(p, q, s);
    hummockMesh.setMatrixAt(i, m);
    hummockMesh.setColorAt(i, c.set(greens[Math.floor(Math.random() * greens.length)]));
  });
  hummockMesh.count = hummocks.length;
  hummockMesh.visible = season !== 'winter';
  hummockMesh.instanceMatrix.needsUpdate = true;
  if (hummockMesh.instanceColor) hummockMesh.instanceColor.needsUpdate = true;
  if (hummocks.length) scene.add(hummockMesh);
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
  return fenceSegs.filter((r) => r.removed).map((r) => r.id);
}

// Applies a saved list of removed ids before the props are drawn.
export function applyRemovedSiteIds(ids) {
  for (const id of ids || []) removeSiteRecord(id);
}

export function buildSiteProps(scene) {
  // drop the previous meshes, if any, so a rebuild never doubles them
  for (const m of sitePropsMesh) {
    scene.remove(m);
    m.dispose();
  }
  sitePropsMesh = [];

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
  bush: { r: 0.5, type: 'bush', make: () => createBush(pick(GREENS), 0.9 + Math.random() * 0.5) },
  mushroom: { r: 0, make: createMushroom },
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
    if (kind === 'bush') {
      // a bush is scenery only: no tap, no gathering, but it still takes room
      const rec = {
        type: 'bush', kind: 'bush', x, z, zone: zi, r: k.r, s: 0.9 + Math.random() * 0.5,
        rot: Math.random() * Math.PI * 2, color: pick(GREENS), gone: false, parts: [],
      };
      rec.userData = rec;
      addBlocker(x, z, rec.r, rec);
      zoneProps.push(rec);
      bushData.push(rec);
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

// The instanced layers one tree is drawn into, and the free places kept in them
// for the young trees that grow where a felled one stood.
let treeLayers = null;
let treeContact = null;
let treeLimit = 0;
const TREE_HEADROOM = 140;

// Draws one tree into the instanced layers: a trunk, the flare of its roots and
// its crown, so a young tree can be added to the forest at any time.
function paintTree(t) {
  const s = t.s;
  // every trunk takes a shade of its own bark, a little warmer or greyer
  tmpColor.setScalar(0.88 + hash(t.x * 1.7, t.z * 2.3) * 0.24);
  pushInstance(treeLayers.trunks, t, t.x, 0.5 * s, t.z, 0.7 * s, 1.02 * s, 0.7 * s, t.rot, tmpColor);
  pushInstance(treeLayers.roots, t, t.x, 0.05 * s, t.z, 0.42 * s, 0.26 * s, 0.42 * s, t.rot, null);
  if (t.kind === 'pine') {
    // a deep skirt, a middle tier and a light crown, each turned from the last,
    // so the silhouette is a fir and not one narrow cone
    const tiers = [[0.98, 1.3, 1.02, 0, 0.01], [1.66, 1.02, 0.8, 0.55, 0.055], [2.28, 0.82, 0.52, 1.15, 0.11]];
    for (let i = 0; i < tiers.length; i++) {
      const [y, h, r, turn, lift] = tiers[i];
      const lean = 0.035 + hash(t.x + i, t.z - i) * 0.05;
      pushInstance(treeLayers.pineTier, t,
        t.x + Math.cos(t.rot + turn) * lean * s, y * s, t.z + Math.sin(t.rot + turn) * lean * s,
        r * s, h * s, r * s, t.rot + turn, tmpColor.set(t.color), lift);
    }
  } else if (t.kind === 'birch') {
    tmpColor.set('#a7c84f');
    pushInstance(treeLayers.leafBlob, t, t.x, 2.0 * s, t.z, 0.62 * s, 0.8 * s, 0.62 * s, t.rot, tmpColor);
    pushInstance(treeLayers.leafBlob, t, t.x + 0.3 * s, 2.32 * s, t.z + 0.2 * s, 0.44 * s, 0.46 * s, 0.44 * s, t.rot + 0.8, tmpColor, 0.05);
    pushInstance(treeLayers.leafBlob, t, t.x - 0.18 * s, 2.58 * s, t.z - 0.1 * s, 0.3 * s, 0.34 * s, 0.3 * s, t.rot + 1.6, tmpColor, 0.11);
  } else {
    // a rounded crown in three blobs: a wide base, a shoulder and a lit top
    tmpColor.set(t.color);
    pushInstance(treeLayers.leafBlob, t, t.x, 1.72 * s, t.z, 0.94 * s, 0.84 * s, 0.94 * s, t.rot, tmpColor);
    pushInstance(treeLayers.leafBlob, t, t.x + 0.44 * s, 1.5 * s, t.z + 0.26 * s, 0.56 * s, 0.5 * s, 0.56 * s, t.rot + 0.85, tmpColor, 0.04);
    pushInstance(treeLayers.leafBlob, t, t.x - 0.2 * s, 2.16 * s, t.z - 0.12 * s, 0.5 * s, 0.5 * s, 0.5 * s, t.rot + 1.7, tmpColor, 0.1);
  }
  // a soft contact shadow, so a young tree does not float over the meadow
  if (treeContact) {
    const index = treeContact.count;
    treeContact.count = index + 1;
    tmpQ.identity();
    tmpM.compose(tmpP.set(t.x, 0.03, t.z), tmpQ, tmpS.set(0.8 * s, 1, 0.8 * s));
    treeContact.setMatrixAt(index, tmpM);
    treeContact.instanceMatrix.needsUpdate = true;
    // the disc goes away with the tree it belongs to, and comes back with it
    t.shadow = { mesh: treeContact, index, m: tmpM.clone() };
  }
}

// A felled tree leaves a sapling behind: a young one grows on free ground near
// it, so the island's wood never runs out. Returns the new record, or null.
export function sproutTree(x, z) {
  if (!treeLayers || treeData.length >= treeLimit) return null;
  for (let i = 0; i < 16; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 1.6 + Math.random() * 3.2;
    const tx = x + Math.cos(a) * r;
    const tz = z + Math.sin(a) * r;
    if (coastDist(tx, tz) < 5) continue;
    if (zoneIndexAt(tx, tz) === 0 && inClearing(tx, tz)) continue;
    if (!spaceFree(tx, tz, 0.6)) continue;
    const rec = makeTreeRecord(tx, tz, zoneIndexAt(tx, tz));
    // a sapling: a thin trunk and a small crown, not a felled giant again
    rec.r = 0.42;
    rec.s = 0.4 + Math.random() * 0.22;
    addBlocker(tx, tz, rec.r, rec);
    worldObjects.push(rec);
    zoneProps.push(rec);
    treeData.push(rec);
    paintTree(rec);
    // the layers were drawn once already: the new tree asks them to re-upload
    for (const mesh of [treeLayers.pineTier, treeLayers.leafBlob, treeLayers.trunks, treeLayers.roots]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    return rec;
  }
  return null;
}

// The whole forest, every stone and every bush in a handful of draw calls.
function buildInstances(scene) {
  const trunkGeo = new THREE.CylinderGeometry(0.09, 0.17, 1, 6);
  const rootGeo = new THREE.ConeGeometry(1, 1, 6);
  const coneGeo = new THREE.ConeGeometry(1, 1, 7);
  const blobGeo = new THREE.IcosahedronGeometry(1, 0);
  const stoneGeo = new THREE.DodecahedronGeometry(0.45, 0);

  const treeRoom = treeData.length + TREE_HEADROOM;
  const pineTier = layer(scene, coneGeo, '#ffffff', treeData, false, treeRoom * 3);
  const leafBlob = layer(scene, blobGeo, '#ffffff', treeData, false, treeRoom * 3);
  const trunks = layer(scene, trunkGeo, '#7a5232', treeData, false, treeRoom);
  // the flare of roots at the foot of every trunk, so no tree stands on a stick
  const roots = layer(scene, rootGeo, '#7a5232', treeData, false, treeRoom);
  const rocks = layer(scene, stoneGeo, '#9b9690', stoneData, false, stoneData.length);
  const bushes = layer(scene, blobGeo, '#ffffff', bushData, false, bushData.length * 2);
  // A bush is only scenery: a tap goes past it, to the ground underneath.
  bushes.userData.type = '';

  // The two crown layers answer to a season; trunks and rocks keep their colour.
  pineTier.userData.crown = true;
  leafBlob.userData.crown = true;
  rockLayer = rocks;
  treeLayers = { pineTier, leafBlob, trunks, roots };
  treeLimit = treeData.length + TREE_HEADROOM;

  // Baked contact shadows under the forest, the stones and the bushes: one
  // instanced layer of soft dark discs, so every prop sits on the meadow. It is
  // made first, because every tree paints its own disc as it is drawn.
  const discGeo = new THREE.CircleGeometry(1, 10).rotateX(-Math.PI / 2);
  // one shared soft material for every contact disc, the same one the buildings
  // use: a single texture for the whole island
  const discMat = aoMatShared();
  const contact = new THREE.InstancedMesh(discGeo, discMat,
    treeData.length + TREE_HEADROOM + stoneData.length + bushData.length);
  // every slot starts hidden: an unused disc must never sit at the origin,
  // where it would show as a dark spot on the meadow
  for (let i = 0; i < contact.instanceMatrix.count; i++) contact.setMatrixAt(i, hiddenMatrix);
  contact.castShadow = false;
  contact.receiveShadow = false;
  contact.renderOrder = -1;
  treeContact = contact;
  tmpQ.identity();

  const color = new THREE.Color();
  for (const t of treeData) paintTree(t);
  for (const s of stoneData) {
    pushInstance(rocks, s, s.x, 0.3 * s.s, s.z, s.s, s.s * 0.8, s.s, s.rot, null);
  }
  for (const b of bushData) {
    const s = b.s;
    pushInstance(bushes, b, b.x, 0.34 * s, b.z, 0.58 * s, 0.46 * s, 0.58 * s, b.rot, color.set(b.color));
    // a lighter tuft on the sunny side, so a bush is not one flat green ball
    pushInstance(bushes, b, b.x + 0.28 * s, 0.3 * s, b.z + 0.16 * s, 0.4 * s, 0.34 * s, 0.4 * s, b.rot,
      liftColor.set(b.color).offsetHSL(0, 0, 0.08));
  }

  // the trees painted their own shadows first, then the stones and the bushes
  let placedShadows = treeData.length;
  for (const s of stoneData) {
    const r = 0.6 * s.s;
    tmpM.compose(tmpP.set(s.x, 0.03, s.z), tmpQ, tmpS.set(r, 1, r));
    contact.setMatrixAt(placedShadows++, tmpM);
  }
  for (const b of bushData) {
    const r = 0.5 * b.s;
    tmpM.compose(tmpP.set(b.x, 0.03, b.z), tmpQ, tmpS.set(r, 1, r));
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
export function hideProp(rec) {
  rec.gone = true;
  for (const part of rec.parts || []) {
    part.mesh.setMatrixAt(part.index, hiddenMatrix);
    part.mesh.instanceMatrix.needsUpdate = true;
  }
  if (rec.shadow) {
    rec.shadow.mesh.setMatrixAt(rec.shadow.index, hiddenMatrix);
    rec.shadow.mesh.instanceMatrix.needsUpdate = true;
  }
}

export function showProp(rec) {
  rec.gone = false;
  for (const part of rec.parts || []) {
    part.mesh.setMatrixAt(part.index, part.m);
    part.mesh.instanceMatrix.needsUpdate = true;
  }
  if (rec.shadow) {
    rec.shadow.mesh.setMatrixAt(rec.shadow.index, rec.shadow.m);
    rec.shadow.mesh.instanceMatrix.needsUpdate = true;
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
  // the meadow takes the season in its own colours, without a rebuild
  paintMeadow();
  const crowns = SEASON_CROWNS[s];
  // winter keeps a dusting of snow on the upper tiers of every crown
  const snowy = s === 'winter';
  for (const t of treeData) {
    const list = t.kind === 'pine' ? crowns.pine : crowns.leaf;
    tmpColor.set(list[t.tone % list.length]);
    for (const part of t.parts) {
      if (!part.crown) continue;
      const c = part.lift ? liftColor.set(tmpColor).offsetHSL(0, 0, part.lift) : tmpColor;
      // the higher the tier, the more snow it carries, so a crown reads as cold
      if (snowy && part.lift > 0.02) c.lerp(mixA.set('#eef4f2'), Math.min(0.7, part.lift * 4.4));
      part.mesh.setColorAt(part.index, c);
      if (part.mesh.instanceColor) part.mesh.instanceColor.needsUpdate = true;
    }
  }
  if (rockLayer) rockLayer.material.color.set(s === 'winter' ? '#e4eae7' : '#9b9690');
  // A filled cove is dry land like the meadow: it wears the same shades.
  for (const disc of zoneDiscs) disc.material = mat(SEASON_GRASS[s][0]);
  // The sea picks up the look too, a tint over the water's own colours, and the
  // surf turns to a pale icy edge in the cold.
  if (water) water.material.color.set(SEASON_SEA[s]);
  if (hummockMesh) hummockMesh.visible = s !== 'winter';
  if (shoreFoam) {
    shoreFoam.material.color.set(s === 'winter' ? '#e8f3fb' : '#ffffff');
    shoreFoam.material.opacity = s === 'winter' ? 0.85 : 0.6;
  }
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
  buildGround(scene);
  buildWater(scene);

  // Forest belt around the meadow: dense, so there is plenty to clear, and dense
  // enough that the island stays wooded however much the player fells.
  scatter(scene, 'tree', 920);
  scatter(scene, 'palm', 16, { tries: 80 });
  // stones and boulders: plenty of them, so a load of stone is never a search
  // across the whole island, while the meadow still stays open
  scatter(scene, 'stone', 130);
  scatter(scene, 'boulder', 34);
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

  buildNatureDetail(scene);
  buildInstances(scene);
}

