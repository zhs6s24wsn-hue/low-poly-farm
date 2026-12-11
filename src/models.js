import * as THREE from 'three';

// One material per colour and options, shared by every mesh that uses it.
const materials = new Map();
export function mat(color, extra = {}) {
  const key = color + JSON.stringify(extra);
  if (!materials.has(key)) {
    materials.set(key, new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9, metalness: 0, ...extra }));
  }
  return materials.get(key);
}

function lighter(color, amount = 0.07) {
  return '#' + new THREE.Color(color).offsetHSL(0, 0, amount).getHexString();
}

const triGeo = new THREE.BufferGeometry();
triGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 0, 1, 0], 3));
triGeo.computeVertexNormals();

// Shared geometry: every mesh reuses these buffers.
const geo = {
  trunk: new THREE.CylinderGeometry(0.1, 0.14, 1, 6),
  blob: new THREE.IcosahedronGeometry(1, 1),
  cone: new THREE.ConeGeometry(1, 1, 7),
  dome: new THREE.SphereGeometry(1, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2),
  roof: new THREE.ConeGeometry(1, 1, 4),
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 8),
  pole: new THREE.CylinderGeometry(0.05, 0.05, 1, 5),
  stone: new THREE.DodecahedronGeometry(0.45, 0),
  rock: new THREE.DodecahedronGeometry(1, 0),
  leaf: new THREE.ConeGeometry(0.22, 1.5, 4),
  tuft: new THREE.ConeGeometry(0.07, 0.35, 4),
  bloom: new THREE.IcosahedronGeometry(0.09, 0),
  sprout: new THREE.ConeGeometry(0.2, 0.6, 5),
  flame: new THREE.ConeGeometry(0.22, 0.6, 5),
  puff: new THREE.IcosahedronGeometry(0.18, 0),
  disc: new THREE.CircleGeometry(1, 18).rotateX(-Math.PI / 2),
  ring: new THREE.RingGeometry(0.92, 1.06, 24).rotateX(-Math.PI / 2),
  tri: triGeo,
};
// A soft round falloff, drawn once: the contact shadow fades out at its edge
// instead of ending in a hard polygon. Shared by every disc.
function softShadowTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.8)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const aoMat = new THREE.MeshBasicMaterial({
  color: '#2a1e10', transparent: true, opacity: 0.2, depthWrite: false,
  // pushed back a little in depth, so the disc wins against the meadow it lies on
  polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  map: softShadowTexture(),
});
// The shared contact-shadow material, for the instanced discs of the forest too.
export function aoMatShared() {
  return aoMat;
}

// A small tileable grain, drawn once on a canvas: the ground and the water read
// as surfaces with a little relief instead of flat colour.
let grain = null;
export function grainTexture(repeat = 24) {
  if (!grain) {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(size, size);
    let seed = 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < size * size; i++) {
      const v = 140 + Math.floor(rnd() * 115);
      img.data[i * 4] = v;
      img.data[i * 4 + 1] = v;
      img.data[i * 4 + 2] = v;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    grain = new THREE.CanvasTexture(canvas);
    grain.wrapS = THREE.RepeatWrapping;
    grain.wrapT = THREE.RepeatWrapping;
    grain.colorSpace = THREE.SRGBColorSpace;
  }
  grain.repeat.set(repeat, repeat);
  return grain;
}

// The meadow's own skin: soft clumps of deeper green, clover, a few dry blades
// and warm soil flecks, drawn once on a canvas and tiled over the ground. It is
// near white, so the season's colours still come from the ground's own vertices.
let lawn = null;
export function lawnTexture(repeat = 30) {
  if (!lawn) {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    let seed = 23;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    ctx.fillStyle = '#f7f9ef';
    ctx.fillRect(0, 0, size, size);
    // clumps of a deeper, cooler green under the sunlit blades
    for (let i = 0; i < 900; i++) {
      const x = rnd() * size;
      const y = rnd() * size;
      const r = 1.5 + rnd() * 7;
      ctx.fillStyle = `rgba(96, 124, 76, ${0.03 + rnd() * 0.05})`;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * (0.6 + rnd() * 0.5), rnd() * 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    // warm dry blades and clover, the flecks that keep the lawn from one tone
    for (let i = 0; i < 2400; i++) {
      const x = rnd() * size;
      const y = rnd() * size;
      const len = 1.4 + rnd() * 3.6;
      ctx.strokeStyle = rnd() < 0.24
        ? `rgba(196, 176, 118, ${0.05 + rnd() * 0.09})`
        : `rgba(255, 255, 244, ${0.06 + rnd() * 0.12})`;
      ctx.lineWidth = 0.6 + rnd() * 0.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rnd() - 0.5) * 1.4, y - len);
      ctx.stroke();
    }
    // small bare patches: the soil shows where the grass is thin
    for (let i = 0; i < 120; i++) {
      const x = rnd() * size;
      const y = rnd() * size;
      const r = 2 + rnd() * 5;
      ctx.fillStyle = `rgba(186, 158, 108, ${0.04 + rnd() * 0.06})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    lawn = new THREE.CanvasTexture(canvas);
    lawn.wrapS = THREE.RepeatWrapping;
    lawn.wrapT = THREE.RepeatWrapping;
    lawn.colorSpace = THREE.SRGBColorSpace;
  }
  lawn.repeat.set(repeat, repeat);
  return lawn;
}

export function part(parent, geometry, material, x, y, z, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function prop(parent, geometry, material, x, y, z, sx = 1, sy = 1, sz = 1) {
  const m = part(parent, geometry, material, x, y, z, sx, sy, sz);
  m.castShadow = false;
  return m;
}

// A flat translucent disc under an object: a cheap contact shadow. It is a soft
// round gradient (not a hard-edged polygon), lifted a touch off the ground and
// pushed back in depth, so it never flickers into the uneven meadow.
export function aoDisc(parent, r) {
  const m = new THREE.Mesh(geo.disc, aoMat);
  m.scale.set(r, 1, r);
  m.position.y = 0.045;
  m.renderOrder = -1;
  parent.add(m);
  return m;
}

// A beam from one point to another, used for fences and scaffolding.
function beam(parent, x1, y1, z1, x2, y2, z2, w, color) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dy, dz);
  const m = part(parent, geo.box, mat(color), (x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2, w, w, len);
  m.lookAt(new THREE.Vector3(x2, y2, z2));
  return m;
}

// Two slanted slabs, tile rows, a ridge and both gable ends.
function gableRoof(g, y, halfW, depth, roofColor, wallColor) {
  const a = 0.62;
  const h = halfW * Math.tan(a);
  const len = halfW / Math.cos(a);
  // A dark band under the eaves: it cuts the roof off the wall, so the building
  // keeps a hard silhouette against the meadow instead of melting into it.
  part(g, geo.box, mat(lighter(roofColor, -0.14)), 0, y - 0.02, 0, halfW * 2 + 0.2, 0.1, depth + 0.36);
  for (const side of [-1, 1]) {
    const slab = part(g, geo.box, mat(roofColor), (side * halfW) / 2, y + h / 2, 0, len, 0.16, depth + 0.34);
    slab.rotation.z = -side * a;
    for (let i = 1; i <= 2; i++) {
      const k = i / 3;
      const tx = (side * halfW * k) / 2;
      // the tile rows catch the light in a lighter tone, so a roof has relief
      prop(g, geo.box, mat(lighter(roofColor, 0.1 + i * 0.05)), tx, y + h * (1 - k * 0.5) + 0.1, 0, len * 0.94, 0.05, depth + 0.36);
    }
    // a thin warm edge along the eave, catching the sun
    const edge = part(g, geo.box, mat(lighter(roofColor, 0.22)), (side * halfW) / 2, y + 0.05, 0, len, 0.07, depth + 0.4);
    edge.rotation.z = -side * a;
    edge.castShadow = false;
  }
  // ridge cap, a shade lighter and a little proud of the slabs
  part(g, geo.box, mat(lighter(roofColor, 0.16)), 0, y + h + 0.06, 0, 0.28, 0.18, depth + 0.4);
  part(g, geo.box, mat(lighter(roofColor, -0.18)), 0, y + h - 0.03, 0, 0.34, 0.08, depth + 0.42);
  part(g, geo.tri, mat(wallColor, { side: THREE.DoubleSide }), 0, y, depth / 2 - 0.02, halfW, h, 1);
  part(g, geo.tri, mat(wallColor, { side: THREE.DoubleSide }), 0, y, -depth / 2 + 0.02, halfW, h, 1).rotation.y = Math.PI;
  return h;
}

// A lit window: frame, glass and a sill. Registers the glass for the night glow.
function windowPane(g, x, y, z, w = 0.5, h = 0.55, rotY = 0) {
  // a dark frame and a light sill keep the window readable from the camera
  const frame = part(g, geo.box, mat('#4a2f18'), x, y, z, w + 0.14, h + 0.14, 0.06);
  frame.rotation.y = rotY;
  const glass = part(g, geo.box, mat('#ffe9b0', { emissive: '#ffc85a', emissiveIntensity: 0.32 }), x, y, z + 0.04, w, h, 0.04);
  glass.rotation.y = rotY;
  glass.castShadow = false;
  if (rotY === 0) prop(g, geo.box, mat('#f2dfba'), x, y - h / 2 - 0.06, z + 0.08, w + 0.24, 0.09, 0.13);
  return glass;
}

// Chimney smoke puffs, drifting up and fading.
function smoke(g, x, y, z, n = 3) {
  const list = [];
  for (let i = 0; i < n; i++) {
    const p = part(g, geo.puff, mat('#e9e4dc'), x, y, z);
    p.castShadow = false;
    p.material.transparent = true;
    list.push({ mesh: p, age: i * 1.1, x, y, z });
  }
  g.userData.smoke = list;
}

function banner(g, level) {
  for (let i = 0; i < level - 1; i++) {
    const x = -0.35 + i * 0.35;
    part(g, geo.pole, mat('#8b6239'), x, 1.5, -0.55, 1, 1.1, 1);
    part(g, geo.box, mat(i % 2 ? '#e8a13c' : '#b5533c'), x + 0.12, 1.95, -0.55, 0.12, 0.26, 0.02);
  }
}

// Nature --------------------------------------------------------------------

export function createTree(kind, color, s = 1) {
  const g = new THREE.Group();
  const crown = new THREE.Group();
  g.userData.crown = crown;
  g.userData.phase = Math.random() * Math.PI * 2;
  if (kind === 'pine') {
    part(g, geo.trunk, mat('#6b4a2e'), 0, 0.5, 0, 0.7, 1, 0.7);
    [[1.0, 1.3, 1.0], [1.7, 1.05, 0.78], [2.3, 0.9, 0.55]].forEach(([y, h, r], i) => {
      part(crown, geo.cone, mat(i === 2 ? lighter(color) : color), 0, y, 0, r, h, r);
    });
  } else if (kind === 'birch') {
    part(g, geo.trunk, mat('#f1ede4'), 0, 0.9, 0, 0.8, 1.8, 0.8);
    part(crown, geo.blob, mat(color), 0, 2.2, 0, 0.7, 0.9, 0.7);
    part(crown, geo.blob, mat(lighter(color)), 0.35, 2.55, 0.2, 0.4, 0.45, 0.4);
  } else {
    part(g, geo.trunk, mat('#7a5232'), 0, 0.5, 0, 1, 1.1, 1);
    part(crown, geo.blob, mat(color), 0, 1.8, 0, 0.95, 0.85, 0.95);
    part(crown, geo.blob, mat(lighter(color)), 0.45, 1.55, 0.25, 0.55, 0.5, 0.55);
    part(crown, geo.blob, mat(color), -0.4, 1.6, -0.3, 0.6, 0.55, 0.6);
  }
  g.add(crown);
  g.scale.setScalar(s);
  return g;
}

export function createPalm(s = 1) {
  const g = new THREE.Group();
  const crown = new THREE.Group();
  crown.position.set(-0.2, 2.6, 0);
  g.userData.crown = crown;
  g.userData.phase = Math.random() * Math.PI * 2;
  const trunk = part(g, geo.trunk, mat('#a27d4f'), 0, 1.3, 0, 0.8, 2.6, 0.8);
  trunk.rotation.z = 0.15;
  for (let i = 0; i < 6; i++) {
    const arm = new THREE.Group();
    arm.rotation.y = (i / 6) * Math.PI * 2;
    const leaf = part(arm, geo.leaf, mat(i % 2 ? '#5f9a3e' : '#7fb84f'), 0.7, -0.15, 0);
    leaf.rotation.z = -Math.PI / 2 - 0.5;
    crown.add(arm);
  }
  g.add(crown);
  g.scale.setScalar(s);
  return g;
}

export function createBush(color, s = 1) {
  const g = new THREE.Group();
  part(g, geo.blob, mat(color), 0, 0.35, 0, 0.55, 0.45, 0.55);
  part(g, geo.blob, mat(lighter(color)), 0.3, 0.28, 0.15, 0.4, 0.35, 0.4);
  const berry = mat('#d9533c');
  for (let i = 0; i < 3; i++) {
    prop(g, geo.bloom, berry, (Math.random() - 0.5) * 0.7, 0.45 + Math.random() * 0.2, (Math.random() - 0.5) * 0.7);
  }
  g.scale.setScalar(s);
  return g;
}

const BLOOMS = ['#fff3c4', '#f7a8c4', '#ffd34d', '#ffffff', '#b9a6e8'];
export function createFlowers() {
  const g = new THREE.Group();
  const color = BLOOMS[Math.floor(Math.random() * BLOOMS.length)];
  for (let i = 0; i < 5; i++) {
    prop(g, geo.tuft, mat('#6f9d3c'), (Math.random() - 0.5) * 0.8, 0.15, (Math.random() - 0.5) * 0.8, 0.8, 0.8, 0.8);
    prop(g, geo.bloom, mat(color), (Math.random() - 0.5) * 0.9, 0.28, (Math.random() - 0.5) * 0.9);
  }
  return g;
}

export function createGrassTuft() {
  const g = new THREE.Group();
  const color = Math.random() < 0.5 ? '#5e8e3a' : '#a7c84f';
  for (let i = 0; i < 3; i++) {
    const blade = prop(g, geo.tuft, mat(color), (Math.random() - 0.5) * 0.3, 0.17, (Math.random() - 0.5) * 0.3, 1, 0.6 + Math.random() * 0.9, 1);
    blade.rotation.z = (Math.random() - 0.5) * 0.4;
  }
  g.userData.phase = Math.random() * Math.PI * 2;
  return g;
}

export function createMushroom() {
  const g = new THREE.Group();
  prop(g, geo.cyl, mat('#f1e6cf'), 0, 0.1, 0, 0.1, 0.2, 0.1);
  prop(g, geo.blob, mat('#d9533c'), 0, 0.22, 0, 0.2, 0.13, 0.2);
  prop(g, geo.bloom, mat('#fff8ea'), 0.07, 0.3, 0.05, 0.5, 0.3, 0.5);
  return g;
}

export function createStone() {
  const g = new THREE.Group();
  const s = 0.7 + Math.random() * 0.5;
  part(g, geo.stone, mat('#9b9690'), 0, 0.3 * s, 0, s, s * 0.8, s);
  part(g, geo.stone, mat('#84807a'), 0.5 * s, 0.15 * s, 0.3 * s, 0.55 * s, 0.5 * s, 0.55 * s);
  g.rotation.y = Math.random() * Math.PI * 2;
  return g;
}

export function createBoulder() {
  const g = new THREE.Group();
  const s = 1.3 + Math.random() * 0.7;
  part(g, geo.rock, mat('#8f8a83'), 0, 0.45 * s, 0, s, s * 0.75, s * 0.9).rotation.set(0.3, 0.6, 0.1);
  part(g, geo.rock, mat('#a09b93'), 0.6 * s, 0.25 * s, 0.4 * s, 0.5 * s, 0.4 * s, 0.45 * s);
  g.rotation.y = Math.random() * Math.PI * 2;
  return g;
}

export function createPebbles() {
  const g = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    prop(g, geo.stone, mat(i % 2 ? '#bdb6a8' : '#cbc4b4'), (Math.random() - 0.5) * 1.2, 0.05, (Math.random() - 0.5) * 1.2, 0.7, 0.4, 0.7);
  }
  return g;
}

export function createReeds() {
  const g = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const x = (Math.random() - 0.5) * 0.9;
    const z = (Math.random() - 0.5) * 0.9;
    const h = 0.9 + Math.random() * 0.7;
    prop(g, geo.pole, mat('#7c9a3e'), x, h / 2, z, 1.4, h, 1.4);
    prop(g, geo.blob, mat('#6b4a2e'), x, h * 0.9, z, 0.08, 0.2, 0.08);
  }
  g.userData.phase = Math.random() * Math.PI * 2;
  return g;
}

// Home ----------------------------------------------------------------------

// A timber-framed farmhouse: stone footing, panelled walls, tiles, chimney, porch.
export function createHouse(level = 1) {
  const g = new THREE.Group();
  const wood = '#e2c79c';
  const dark = '#6b4a2e';

  // stone footing
  part(g, geo.box, mat('#9b9690'), 0, 0.14, 0, 3.2, 0.28, 2.6);
  part(g, geo.box, mat('#8b8680'), 0, 0.3, 0.9, 3.0, 0.12, 0.3);

  // walls and timber posts
  part(g, geo.box, mat(wood), 0, 1.05, 0, 3.0, 1.5, 2.4);
  for (const x of [-1.45, -0.5, 0.5, 1.45]) part(g, geo.box, mat(dark), x, 1.05, 1.21, 0.14, 1.5, 0.1);
  for (const y of [0.34, 1.1, 1.78]) part(g, geo.box, mat(dark), 0, y, 1.21, 3.0, 0.13, 0.1);
  for (const x of [-1.45, 1.45]) part(g, geo.box, mat(dark), x, 1.05, -1.21, 0.14, 1.5, 0.1);

  // door with a frame and a step
  part(g, geo.box, mat('#8a5a3a'), 0, 0.75, 1.22, 0.8, 1.15, 0.1);
  part(g, geo.box, mat('#6b4a2e'), 0, 1.34, 1.22, 0.95, 0.12, 0.12);
  prop(g, geo.box, mat('#a8703f'), 0, 0.12, 1.45, 0.95, 0.14, 0.4);

  // windows (registered for the evening glow)
  const glow = [];
  glow.push(windowPane(g, -1.0, 1.2, 1.23, 0.5, 0.5));
  glow.push(windowPane(g, 1.0, 1.2, 1.23, 0.5, 0.5));
  glow.push(windowPane(g, 1.52, 1.2, 0.2, 0.4, 0.5, Math.PI / 2));
  windowPane(g, 0, 1.1, -1.23, 0.5, 0.5).rotation.y = 0;

  // porch: deck, posts, small roof, crates
  prop(g, geo.box, mat('#a8703f'), 0, 0.16, 1.9, 2.2, 0.16, 0.9);
  for (const x of [-0.95, 0.95]) part(g, geo.pole, mat(dark), x, 0.75, 2.28, 1.4, 1.2, 1.4);
  part(g, geo.box, mat('#b5533c'), 0, 1.42, 2.1, 2.3, 0.12, 1.1);
  part(g, geo.box, mat('#a0703f'), 0.7, 0.3, 2.0, 0.34, 0.3, 0.34);
  part(g, geo.box, mat('#c08a52'), -0.72, 0.28, 2.02, 0.3, 0.26, 0.3);

  // roof, chimney and smoke
  gableRoof(g, 1.8, 1.6, 2.6, '#b5533c', wood);
  part(g, geo.box, mat('#a8523a'), 0.95, 2.45, -0.55, 0.5, 1.5, 0.5);
  part(g, geo.box, mat('#8a4230'), 0.95, 3.2, -0.55, 0.6, 0.16, 0.6);
  for (let i = 0; i < 3; i++) part(g, geo.box, mat(lighter('#a8523a', i * 0.06)), 0.95, 1.95 + i * 0.35, -0.55, 0.54, 0.1, 0.54);
  smoke(g, 0.95, 3.4, -0.55, 3);

  // a flower box under the front window
  part(g, geo.box, mat('#8a5a3a'), -1.0, 0.92, 1.3, 0.6, 0.14, 0.18);
  for (const x of [-1.2, -1.0, -0.8]) prop(g, geo.bloom, mat(x === -1.0 ? '#ffd34d' : '#f7a8c4'), x, 1.02, 1.3, 1.4, 1.4, 1.4);

  if (level >= 3) {
    part(g, geo.box, mat(wood), 0, 2.6, 0, 2.2, 0.9, 1.8);
    for (const x of [-1.2, -0.4, 0.4, 1.2]) part(g, geo.box, mat(dark), x, 2.6, 0.91, 0.12, 0.9, 0.08);
    windowPane(g, 0, 2.65, 0.93, 0.55, 0.45);
    glow.push(windowPane(g, -0.85, 2.65, 0.93, 0.35, 0.35));
    glow.push(windowPane(g, 0.85, 2.65, 0.93, 0.35, 0.35));
    gableRoof(g, 3.05, 1.2, 1.9, '#b5533c', wood);
    part(g, geo.box, mat('#a8523a'), 0.95, 3.6, -0.4, 0.44, 1.4, 0.44);
  }
  if (level >= 2) {
    for (const x of [-0.75, 0.75]) {
      part(g, geo.box, mat('#8a5a3a'), x, 1.55, 1.32, 0.5, 0.14, 0.2);
      for (let i = 0; i < 2; i++) prop(g, geo.bloom, mat('#f7a8c4'), x - 0.15 + i * 0.3, 1.63, 1.32, 1.4, 1.4, 1.4);
    }
  }

  banner(g, level);
  g.userData.glows = glow;
  return g;
}

// Fields ---------------------------------------------------------------------

export function createPlot(level = 1) {
  const g = new THREE.Group();
  // tilled bed with furrows and a stone border
  part(g, geo.box, mat('#6b4a2e'), 0, 0.14, 0, 2.6, 0.28, 2.0);
  for (let i = 0; i < 3; i++) prop(g, geo.box, mat('#7d5735'), 0, 0.3, -0.6 + i * 0.6, 2.4, 0.06, 0.34);
  for (const x of [-1.2, 1.2]) part(g, geo.stone, mat('#b6b0a3'), x, 0.18, 0.95, 0.5, 0.4, 0.4);
  // fence around the bed
  for (let i = 0; i < 8; i++) {
    const x = -1.4 + i * 0.4;
    part(g, geo.pole, mat('#8b6239'), x, 0.32, 1.12, 0.8, 0.62, 0.8);
    part(g, geo.pole, mat('#8b6239'), x, 0.32, -1.12, 0.8, 0.62, 0.8);
  }
  beam(g, -1.4, 0.46, 1.12, 1.4, 0.46, 1.12, 0.07, '#a0703f');
  beam(g, -1.4, 0.24, 1.12, 1.4, 0.24, 1.12, 0.07, '#a0703f');
  beam(g, -1.4, 0.46, -1.12, 1.4, 0.46, -1.12, 0.07, '#a0703f');
  // crops
  g.userData.crops = [];
  const cols = 3 + level;
  for (let i = 0; i < cols; i++) {
    const x = -1.05 + (i / (cols - 1)) * 2.1;
    for (const z of [-0.55, 0, 0.55]) {
      const c = part(g, geo.sprout, mat('#7fb24a'), x, 0.34, z);
      c.visible = false;
      g.userData.crops.push(c);
    }
  }
  // a little signpost at the corner
  part(g, geo.pole, mat('#6b4a2e'), 1.45, 0.5, 1.25, 1, 1, 1);
  part(g, geo.box, mat('#c08a52'), 1.45, 0.95, 1.25, 0.34, 0.24, 0.05);

  banner(g, level);
  return g;
}

export function setPlotProgress(g, p, leaf, ripe) {
  for (const c of g.userData.crops) {
    c.visible = Boolean(leaf);
    if (!leaf) continue;
    const s = (0.35 + 0.65 * p) * (p >= 1 ? 1.2 : 1);
    c.scale.setScalar(s);
    c.position.y = 0.34 + 0.3 * s;
    c.material = mat(p >= 1 ? ripe : leaf);
  }
}

export function createGreenhouse(level = 1) {
  const g = new THREE.Group();
  const glass = mat('#bfe6ef', { transparent: true, opacity: 0.42, roughness: 0.25 });
  part(g, geo.box, mat('#8b6239'), 0, 0.14, 0, 2.6, 0.28, 2.0);
  for (let i = 0; i < 4; i++) {
    const x = -1.15 + (i % 2) * 2.3;
    const z = -0.85 + Math.floor(i / 2) * 1.7;
    part(g, geo.box, mat('#8b6239'), x, 0.95, z, 0.14, 1.6, 0.14);
    part(g, geo.box, mat('#a0703f'), x, 1.7, 0, 0.12, 0.12, 1.9);
  }
  part(g, geo.box, glass, 0, 0.95, 0, 2.3, 1.4, 1.7);
  gableRoof(g, 1.68, 1.25, 1.9, '#cfe9ee', '#bfe6ef');
  part(g, geo.box, mat('#a0703f'), 0, 1.68, 0, 2.5, 0.1, 1.8);
  for (let i = 0; i < 4; i++) part(g, geo.box, mat('#8b6239'), -0.9 + i * 0.6, 1.85, 0.9, 0.1, 0.3, 0.1);
  for (let i = 0; i < 3; i++) {
    part(g, geo.sprout, mat(i === 1 ? '#f0922c' : '#7fb24a'), -0.7 + i * 0.7, 0.42, 0, 0.9, 0.9, 0.9);
    prop(g, geo.blob, mat(i === 1 ? '#f0922c' : '#a7c84f'), -0.7 + i * 0.7, 0.72, 0, 0.14, 0.12, 0.14);
  }
  for (let i = 0; i < 2; i++) part(g, geo.box, mat('#8b6239'), -0.7 + i * 1.4, 0.16, 1.1, 0.6, 0.3, 0.3);
  banner(g, level);
  return g;
}

// Animals --------------------------------------------------------------------

export function createCoop(level = 1) {
  const g = new THREE.Group();
  part(g, geo.box, mat('#e7c48c'), 0, 0.42, 0, 1.6, 0.84, 1.3);
  for (const x of [-0.75, 0.75]) part(g, geo.box, mat('#8b6239'), x, 0.42, 0.66, 0.12, 0.84, 0.1);
  part(g, geo.box, mat('#4a3424'), 0, 0.3, 0.66, 0.42, 0.5, 0.06);
  gableRoof(g, 0.86, 0.95, 1.5, '#b5533c', '#e7c48c');
  part(g, geo.box, mat('#8b6239'), 0, 0.9, 0.72, 0.6, 0.1, 0.3);
  part(g, geo.box, mat('#a0703f'), 0, 0.14, 0.95, 0.7, 0.28, 1.3).rotation.x = 0.5;
  g.userData.birds = [];
  for (let i = 0; i < 2 + level; i++) {
    const bird = new THREE.Group();
    part(bird, geo.blob, mat('#fbf7ee'), 0, 0.1, 0, 0.16, 0.14, 0.2);
    part(bird, geo.blob, mat('#fbf7ee'), 0, 0.24, 0.08, 0.09, 0.09, 0.09);
    part(bird, geo.cone, mat('#f2a33a'), 0, 0.22, 0.19, 0.03, 0.06, 0.03).rotation.x = Math.PI / 2;
    part(bird, geo.blob, mat('#d94a3c'), 0, 0.32, 0.08, 0.03, 0.03, 0.03);
    const x = -0.7 + (i % 4) * 0.4;
    const z = 0.8 + Math.floor(i / 4) * 0.5;
    bird.position.set(x, 0, z);
    g.add(bird);
    g.userData.birds.push({ mesh: bird, phase: Math.random() * 6, x, z });
  }
  for (let i = 0; i < 2; i++) part(g, geo.cyl, mat('#a0703f'), 0.85, 0.36, -0.5 + i * 0.35, 0.14, 0.3, 0.14);
  banner(g, level);
  return g;
}

function fenceRing(g, r, n, color = '#8b6239') {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    part(g, geo.pole, mat(color), Math.cos(a) * r, 0.45, Math.sin(a) * r, 1, 0.95, 1);
    const b = a + Math.PI / n;
    const len = 2 * r * Math.sin(Math.PI / n);
    const mid = r * Math.cos(Math.PI / n);
    for (const h of [0.3, 0.62]) {
      const rail = part(g, geo.box, mat('#a0703f'), Math.cos(b) * mid, h, Math.sin(b) * mid, len, 0.07, 0.07);
      rail.rotation.y = -(b + Math.PI / 2);
    }
  }
}

export function createPen(level = 1) {
  const g = new THREE.Group();
  fenceRing(g, 1.5 + level * 0.12, 12);
  part(g, geo.box, mat('#8b6239'), 0.7, 0.14, -0.8, 0.8, 0.28, 0.36);
  part(g, geo.box, mat('#5c3d20'), 0.7, 0.24, -0.8, 0.62, 0.1, 0.26);
  prop(g, geo.blob, mat('#e8c55a'), -0.7, 0.3, 0.7, 0.34, 0.26, 0.34);
  prop(g, geo.blob, mat('#f5f2ea'), 0.2, 0.34, 0.7, 0.26, 0.24, 0.3);
  part(g, geo.pole, mat('#6b4a2e'), -1.1, 0.7, -0.9, 1, 1.3, 1);
  part(g, geo.box, mat('#c08a52'), -1.1, 1.32, -0.9, 0.34, 0.24, 0.05);
  banner(g, level);
  return g;
}

export function createBarn(level = 1) {
  const g = new THREE.Group();
  // a stone plinth lifts the timber off the wet grass
  part(g, geo.box, mat('#9b9690'), 0, 0.09, 0, 2.3, 0.18, 1.9);
  part(g, geo.box, mat('#b5533c'), 0, 0.6, 0, 2.2, 1.2, 1.8);
  for (const x of [-1.1, 0, 1.1]) part(g, geo.box, mat('#f3e2cf'), x, 0.6, 0.91, 0.1, 1.2, 0.08);
  part(g, geo.box, mat('#f3e2cf'), 0, 0.6, 0.91, 2.1, 0.1, 0.08);
  part(g, geo.box, mat('#5c3d20'), 0, 0.5, 0.93, 0.9, 0.9, 0.06);
  part(g, geo.box, mat('#8a3a28'), 0.9, 0.32, 0.93, 0.5, 0.6, 0.05).rotation.z = 0.4;
  gableRoof(g, 1.2, 1.3, 2.0, '#8a3a28', '#b5533c');
  part(g, geo.box, mat('#5c3d20'), 0, 1.55, 0.95, 0.5, 0.4, 0.06);
  prop(g, geo.box, mat('#e8c55a'), -0.6, 1.4, 0.2, 0.7, 0.3, 0.7);
  part(g, geo.cyl, mat('#a0703f'), 1.3, 0.3, -0.9, 0.24, 0.5, 0.24);
  part(g, geo.cyl, mat('#a0703f'), 1.6, 0.24, -0.5, 0.2, 0.4, 0.2);
  // crates and a barrel by the door, the way a working barn looks
  part(g, geo.box, mat('#c08a52'), -1.45, 0.2, 1.1, 0.46, 0.4, 0.46);
  part(g, geo.box, mat('#a0703f'), -1.45, 0.5, 1.1, 0.4, 0.3, 0.4);
  part(g, geo.cyl, mat('#8b6239'), 1.55, 0.28, 1.15, 0.3, 0.56, 0.3);
  banner(g, level);
  return g;
}

// Production ----------------------------------------------------------------

export function createSawmill(level = 1) {
  const g = new THREE.Group();
  part(g, geo.box, mat('#a0703f'), 0, 0.12, 0, 2.4, 0.24, 1.8);
  for (const [x, z] of [[-1.1, -0.8], [1.1, -0.8], [-1.1, 0.8], [1.1, 0.8]]) {
    part(g, geo.box, mat('#8b6239'), x, 0.95, z, 0.16, 1.6, 0.16);
  }
  gableRoof(g, 1.7, 1.25, 1.9, '#8a5a3a', '#c08a52');
  part(g, geo.box, mat('#c08a52'), 0, 1.62, 0, 2.3, 0.14, 1.8);
  // saw bench with a blade
  part(g, geo.box, mat('#8b6239'), 0.2, 0.5, 0.2, 1.3, 0.16, 0.5);
  const blade = part(g, geo.cyl, mat('#cfd3d6'), 0.2, 0.74, 0.2, 0.4, 0.04, 0.4);
  blade.rotation.x = Math.PI / 2;
  part(g, geo.pole, mat('#6b4a2e'), 0.2, 0.6, 0.2, 1, 0.4, 1);
  // log stack and fresh planks
  for (let i = 0; i < 3 + level; i++) {
    const log = part(g, geo.cyl, mat(i % 2 ? '#a0703f' : '#8b6239'), -0.9 + (i % 2) * 0.34, 0.16 + Math.floor(i / 2) * 0.26, 0.95, 0.13, 1.2, 0.13);
    log.rotation.z = Math.PI / 2;
  }
  for (let i = 0; i < 3; i++) part(g, geo.box, mat('#d9b98a'), 0.9, 0.15 + i * 0.1, -0.7, 1.0, 0.08, 0.5);
  prop(g, geo.blob, mat('#e8d3ae'), 1.0, 0.14, 0.75, 0.28, 0.14, 0.28);
  // a barrel and a tool
  part(g, geo.cyl, mat('#a0703f'), -1.25, 0.3, 0.9, 0.26, 0.5, 0.26);
  beam(g, 1.2, 0.2, 1.1, 1.5, 1.1, 1.1, 0.07, '#8b6239');
  banner(g, level);
  return g;
}

export function createQuarry(level = 1) {
  const g = new THREE.Group();
  part(g, geo.box, mat('#bdb6a8'), 0, 0.2, 0, 2.6, 0.4, 2.0);
  // rock arch
  for (let i = 0; i < 3; i++) {
    part(g, geo.rock, mat('#9b9690'), -1.0 + i * 0.1, 0.7 + i * 0.5, -0.7, 0.7, 0.6, 0.6).rotation.set(0.2, i, 0.1);
    part(g, geo.rock, mat('#a8a29a'), 1.0 - i * 0.1, 0.7 + i * 0.5, -0.7, 0.7, 0.6, 0.6).rotation.set(0.1, -i, 0.3);
  }
  part(g, geo.rock, mat('#8f8a83'), 0, 1.9, -0.7, 0.9, 0.5, 0.6);
  part(g, geo.box, mat('#4a3a2c'), 0, 1.0, -0.75, 0.9, 1.2, 0.4);
  // scaffolding
  for (const x of [-1.3, 1.3]) part(g, geo.pole, mat('#8b6239'), x, 0.9, 0.6, 1, 1.8, 1);
  beam(g, -1.3, 0.9, 0.6, 0, 1.7, 0.6, 0.1, '#8b6239');
  beam(g, 1.3, 0.9, 0.6, 0, 1.7, 0.6, 0.1, '#8b6239');
  part(g, geo.box, mat('#c08a52'), 0.2, 1.5, 0.6, 1.6, 0.12, 0.4);
  // cart with ore and a pickaxe
  part(g, geo.box, mat('#8b6239'), -0.6, 0.32, 0.9, 1.0, 0.3, 0.6);
  for (const x of [-0.9, -0.3]) {
    const wheel = part(g, geo.cyl, mat('#5c3d20'), x, 0.2, 1.2, 0.22, 0.1, 0.22);
    wheel.rotation.z = Math.PI / 2;
  }
  for (let i = 0; i < 3; i++) prop(g, geo.stone, mat('#7a6a5a'), -0.8 + i * 0.3, 0.55, 0.9, 0.5, 0.5, 0.5);
  beam(g, -0.2, 0.2, 1.35, 0.5, 1.5, 1.2, 0.07, '#8b6239');
  part(g, geo.box, mat('#9b9690'), 0.55, 1.52, 1.18, 0.4, 0.12, 0.16);
  banner(g, level);
  return g;
}

export function createMill(level = 1) {
  const g = new THREE.Group();
  // stone base and a timber tower
  part(g, geo.cyl, mat('#a8a29a'), 0, 0.3, 0, 1.0, 0.6, 1.0);
  part(g, geo.cyl, mat('#e2c79c'), 0, 1.5, 0, 0.82, 1.8, 0.82);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    part(g, geo.box, mat('#6b4a2e'), Math.cos(a) * 0.8, 1.5, Math.sin(a) * 0.8, 0.1, 1.8, 0.1);
  }
  part(g, geo.dome, mat('#8a5a3a'), 0, 2.4, 0, 0.9, 0.7, 0.9);
  part(g, geo.pole, mat('#6b4a2e'), 0, 2.9, 0, 1.2, 0.5, 1.2);
  part(g, geo.box, mat('#5c3d20'), 0, 0.55, 0.83, 0.4, 0.75, 0.08);
  windowPane(g, 0, 1.7, 0.84, 0.35, 0.35);
  // sails
  const blades = new THREE.Group();
  blades.position.set(0, 2.15, 0.9);
  const sails = 4 + level;
  for (let i = 0; i < sails; i++) {
    const arm = new THREE.Group();
    arm.rotation.z = (i * Math.PI * 2) / sails;
    part(arm, geo.box, mat('#8b6239'), 0, 0.7, 0, 0.1, 1.4, 0.1);
    part(arm, geo.box, mat('#f6efdd'), 0.16, 0.75, 0.02, 0.34, 1.1, 0.04);
    blades.add(arm);
  }
  g.add(blades);
  g.userData.blades = blades;
  // sacks at the door
  prop(g, geo.blob, mat('#e8d3ae'), 0.7, 0.24, 0.7, 0.22, 0.22, 0.22);
  prop(g, geo.blob, mat('#d9c39a'), 0.95, 0.2, 0.5, 0.18, 0.18, 0.18);
  banner(g, level);
  return g;
}

export function spinMill(g, dt) {
  if (g.userData.blades) g.userData.blades.rotation.z += dt * 0.7;
}

export function createBakery(level = 1) {
  const g = new THREE.Group();
  part(g, geo.box, mat('#e8d3ae'), 0, 0.5, 0, 1.9, 1.0, 1.5);
  gableRoof(g, 1.0, 1.1, 1.7, '#b5533c', '#e8d3ae');
  // stone oven with fire inside
  part(g, geo.box, mat('#b6b0a3'), 0.6, 0.55, 0.85, 1.1, 0.9, 0.7);
  part(g, geo.dome, mat('#a8a29a'), 0.6, 1.0, 0.85, 0.6, 0.45, 0.38);
  part(g, geo.box, mat('#2c1a10'), 0.6, 0.42, 1.21, 0.5, 0.36, 0.06);
  const fire = part(g, geo.flame, mat('#f2902f', { emissive: '#f06a20', emissiveIntensity: 0.9 }), 0.6, 0.42, 1.2, 0.5, 0.5, 0.28);
  fire.castShadow = false;
  part(g, geo.box, mat('#a8523a'), 0.85, 1.9, 0.7, 0.34, 1.1, 0.34);
  smoke(g, 0.85, 2.5, 0.7, 3);
  // counter with bread under a striped awning
  part(g, geo.box, mat('#8b6239'), -0.6, 0.4, 1.1, 1.3, 0.12, 0.5);
  for (const x of [-1.2, -0.05]) part(g, geo.pole, mat('#6b4a2e'), x, 0.7, 1.3, 1, 0.7, 1);
  for (let i = 0; i < 4; i++) {
    part(g, geo.box, mat(i % 2 ? '#f6efdd' : '#c9533c'), -1.2 + i * 0.35, 1.1, 1.3, 0.38, 0.06, 0.62);
  }
  for (let i = 0; i < 4; i++) prop(g, geo.blob, mat('#d99a4e'), -1.0 + i * 0.28, 0.5, 1.1, 0.16, 0.12, 0.22);
  part(g, geo.cyl, mat('#a0703f'), 1.1, 0.3, 0.3, 0.24, 0.5, 0.24);
  windowPane(g, -0.5, 0.7, 0.76, 0.4, 0.4);
  banner(g, level);
  return g;
}

export function createWorkshop(level = 1) {
  const g = new THREE.Group();
  part(g, geo.box, mat('#d9b98a'), 0, 0.5, 0, 1.9, 1.0, 1.5);
  gableRoof(g, 1.0, 1.1, 1.7, '#8a5a3a', '#d9b98a');
  part(g, geo.box, mat('#5c3d20'), 0, 0.4, 0.76, 0.44, 0.7, 0.06);
  windowPane(g, 0.55, 0.72, 0.76, 0.4, 0.4);
  // anvil and a workbench
  part(g, geo.box, mat('#6b4a2e'), 1.2, 0.3, 0.9, 0.34, 0.5, 0.34);
  part(g, geo.box, mat('#9b9690'), 1.2, 0.6, 0.9, 0.5, 0.16, 0.3);
  part(g, geo.cone, mat('#8f8a83'), 1.2, 0.55, 0.9, 0.16, 0.2, 0.16).rotation.x = Math.PI;
  part(g, geo.box, mat('#a0703f'), 0.2, 0.42, 1.0, 1.2, 0.12, 0.5);
  for (const x of [0.0, 0.4]) part(g, geo.pole, mat('#6b4a2e'), x, 0.2, 1.0, 1, 0.4, 1);
  for (let i = 0; i < 3; i++) part(g, geo.box, mat('#d9b98a'), 0.2, 0.52 + i * 0.1, 1.0, 0.7, 0.07, 0.3);
  // plank stack and a toolbox
  for (let i = 0; i < 3 + level; i++) part(g, geo.box, mat(i % 2 ? '#c08a52' : '#a0703f'), -1.02, 0.14 + i * 0.12, 0.9, 0.9, 0.1, 0.5);
  part(g, geo.box, mat('#c9533c'), -1.05, 0.5, 0.2, 0.4, 0.3, 0.3);
  banner(g, level);
  return g;
}

// A little market stall: striped awning, counter with goods, coin sign.
export function createMarket(level = 1) {
  const g = new THREE.Group();
  part(g, geo.box, mat('#a0703f'), 0, 0.12, 0, 2.4, 0.24, 1.8);
  for (const x of [-1.05, 1.05]) {
    part(g, geo.box, mat('#8b6239'), x, 0.95, 0.7, 0.14, 1.7, 0.14);
    part(g, geo.box, mat('#8b6239'), x, 0.95, -0.7, 0.14, 1.7, 0.14);
  }
  // striped awning
  for (let i = 0; i < 6; i++) {
    const c = i % 2 ? '#f6efdd' : '#c9533c';
    part(g, geo.box, mat(c), -1.0 + i * 0.4, 1.8, 0, 0.4, 0.08, 2.0);
  }
  part(g, geo.box, mat('#8b6239'), 0, 1.72, 0, 2.3, 0.1, 0.2);
  // counter and crates of goods
  part(g, geo.box, mat('#c08a52'), 0, 0.6, 0.55, 2.0, 0.16, 0.6);
  part(g, geo.box, mat('#a0703f'), 0, 0.3, 0.55, 2.0, 0.5, 0.6);
  for (let i = 0; i < 3; i++) {
    prop(g, geo.blob, mat(i === 0 ? '#f0922c' : i === 1 ? '#e8c55a' : '#d9533c'), -0.6 + i * 0.6, 0.76, 0.55, 0.22, 0.16, 0.22);
  }
  for (let i = 0; i < level; i++) {
    part(g, geo.box, mat('#c08a52'), -1.3 + i * 0.55, 0.28, -0.6, 0.5, 0.4, 0.5);
    prop(g, geo.blob, mat('#8fb74a'), -1.3 + i * 0.55, 0.52, -0.6, 0.2, 0.12, 0.2);
  }
  // coin sign on a post
  part(g, geo.pole, mat('#6b4a2e'), 1.3, 1.0, 0.9, 1, 1.6, 1);
  part(g, geo.cyl, mat('#f5c451'), 1.3, 1.9, 0.9, 0.28, 0.06, 0.28).rotation.x = Math.PI / 2;
  banner(g, level);
  return g;
}

// A tall barn for grain and tools, with a wide door and a lean-to.
export function createStorage(level = 1) {
  const g = new THREE.Group();
  // a stone plinth under the timber walls
  part(g, geo.box, mat('#9b9690'), 0, 0.08, 0, 2.7, 0.16, 2.1);
  part(g, geo.box, mat('#b5533c'), 0, 0.78, 0, 2.6, 1.56, 2.0);
  for (const x of [-1.3, 0, 1.3]) part(g, geo.box, mat('#f3e2cf'), x, 0.78, 1.01, 0.12, 1.56, 0.1);
  part(g, geo.box, mat('#f3e2cf'), 0, 0.78, 1.01, 2.6, 0.12, 0.1);
  // wide double door with cross braces
  part(g, geo.box, mat('#6b4a2e'), 0, 0.66, 1.03, 1.3, 1.1, 0.06);
  for (const x of [-0.32, 0.32]) part(g, geo.box, mat('#5c3d20'), x, 0.66, 1.05, 0.56, 1.0, 0.05);
  for (const x of [-0.32, 0.32]) part(g, geo.box, mat('#8b6239'), x, 0.66, 1.07, 0.5, 0.1, 0.03).rotation.z = 0.9;
  for (const x of [-0.32, 0.32]) prop(g, geo.box, mat('#d9b98a'), x, 0.2, 1.08, 0.5, 0.06, 0.04).rotation.z = -0.9;
  // hay loft and gables
  gableRoof(g, 1.56, 1.5, 2.2, '#8a3a28', '#b5533c');
  part(g, geo.box, mat('#5c3d20'), 0, 2.05, 1.02, 0.6, 0.5, 0.06);
  prop(g, geo.box, mat('#e8c55a'), 0, 2.05, 0.98, 0.52, 0.42, 0.1);
  // lean-to with a canopy
  part(g, geo.box, mat('#a0703f'), -1.9, 0.14, 0, 1.2, 0.24, 2.2);
  for (const z of [-0.9, 0.9]) part(g, geo.pole, mat('#8b6239'), -2.2, 0.7, z, 1, 1.3, 1);
  part(g, geo.box, mat('#8a5a3a'), -1.95, 1.34, 0, 1.7, 0.14, 2.4);
  // logs, sacks and barrels outside
  for (let i = 0; i < 3; i++) {
    const log = part(g, geo.cyl, mat(i % 2 ? '#a0703f' : '#8b6239'), -1.9, 0.3 + i * 0.24, 0.7, 0.16, 1.1, 0.16);
    log.rotation.z = Math.PI / 2;
  }
  for (let i = 0; i < 2; i++) prop(g, geo.blob, mat('#e8d3ae'), -1.6 + i * 0.4, 0.3, -0.8, 0.26, 0.26, 0.26);
  for (let i = 0; i < 2; i++) {
    part(g, geo.cyl, mat('#a0703f'), 1.5, 0.3, 0.4 - i * 0.7, 0.26, 0.5, 0.26);
    part(g, geo.cyl, mat('#6b4a2e'), 1.5, 0.5, 0.4 - i * 0.7, 0.27, 0.06, 0.27);
  }
  windowPane(g, 1.32, 1.1, 0.5, 0.4, 0.4, Math.PI / 2);
  banner(g, level);
  return g;
}

export function createCottage(level = 1) {
  const g = new THREE.Group();
  part(g, geo.box, mat('#9b9690'), 0, 0.1, 0, 1.8, 0.2, 1.5);
  part(g, geo.box, mat('#e2c79c'), 0, 0.62, 0, 1.6, 0.86, 1.3);
  for (const x of [-0.8, 0, 0.8]) part(g, geo.box, mat('#6b4a2e'), x, 0.62, 0.66, 0.1, 0.86, 0.06);
  for (const y of [0.24, 0.72, 1.04]) part(g, geo.box, mat('#6b4a2e'), 0, y, 0.66, 1.6, 0.08, 0.06);
  part(g, geo.box, mat('#8a5a3a'), 0, 0.5, 0.67, 0.4, 0.7, 0.06);
  windowPane(g, 0.55, 0.72, 0.67, 0.34, 0.36);
  gableRoof(g, 1.05, 1.0, 1.5, level > 2 ? '#a8452f' : '#b5533c', '#e2c79c');
  part(g, geo.box, mat('#a8523a'), 0.45, 1.5, -0.3, 0.26, 0.9, 0.26);
  smoke(g, 0.45, 2.0, -0.3, 2);
  part(g, geo.box, mat('#8a5a3a'), -0.55, 0.55, 0.72, 0.44, 0.1, 0.18);
  for (const x of [-0.7, -0.4]) prop(g, geo.bloom, mat('#f7a8c4'), x, 0.64, 0.72, 1.4, 1.4, 1.4);
  banner(g, level);
  g.userData.glows = [mat('#ffe39a', { emissive: '#ffc85a', emissiveIntensity: 0.25 })];
  return g;
}

export function createPlaza(level = 1) {
  const g = new THREE.Group();
  part(g, geo.cyl, mat('#c9c3b6'), 0, 0.08, 0, 2.2, 0.16, 2.2);
  part(g, geo.cyl, mat('#b6b0a3'), 0, 0.16, 0, 1.5, 0.12, 1.5);
  part(g, geo.cyl, mat('#a8a29a'), 0, 0.3, 0, 0.9, 0.3, 0.9);
  part(g, geo.cyl, mat('#8fbfd0', { roughness: 0.25 }), 0, 0.42, 0, 0.8, 0.1, 0.8);
  part(g, geo.cyl, mat('#a8a29a'), 0, 0.65, 0, 0.22, 0.5, 0.22);
  part(g, geo.dome, mat('#c9c3b6'), 0, 0.9, 0, 0.5, 0.4, 0.5);
  prop(g, geo.blob, mat('#cfeef6'), 0, 1.15, 0, 0.16, 0.2, 0.16);
  for (let i = 0; i < 4 + level; i++) {
    const a = (i / (4 + level)) * Math.PI * 2;
    const bench = part(g, geo.box, mat('#8b6239'), Math.cos(a) * 1.75, 0.32, Math.sin(a) * 1.75, 0.6, 0.14, 0.34);
    bench.rotation.y = -a;
    for (const s of [-0.2, 0.2]) part(g, geo.box, mat('#5c3d20'), Math.cos(a) * 1.75 + s * Math.sin(a), 0.16, Math.sin(a) * 1.75 - s * Math.cos(a), 0.08, 0.3, 0.08);
    part(g, geo.box, mat('#a0703f'), Math.cos(a) * 1.5, 0.55, Math.sin(a) * 1.5, 0.5, 0.08, 0.18).rotation.y = -a;
    prop(g, geo.bloom, mat(i % 2 ? '#f7a8c4' : '#ffd34d'), Math.cos(a) * 1.35, 0.4, Math.sin(a) * 1.35, 1.6, 1.6, 1.6);
  }
  banner(g, level);
  return g;
}

// Decor ----------------------------------------------------------------------

export function createLantern(level = 1) {
  const g = new THREE.Group();
  part(g, geo.box, mat('#8b6239'), 0, 0.08, 0, 0.4, 0.16, 0.4);
  part(g, geo.pole, mat('#4a3424'), 0, 0.9, 0, 1.3, 1.8, 1.3);
  part(g, geo.box, mat('#4a3424'), 0.22, 1.8, 0, 0.5, 0.1, 0.1);
  part(g, geo.box, mat('#8b6239'), 0.22, 1.9, 0, 0.2, 0.1, 0.2);
  const lamp = part(g, geo.box, mat('#ffd978', { emissive: '#ffb040', emissiveIntensity: 0.3 + level * 0.1 }), 0.22, 1.62, 0, 0.28, 0.32, 0.28);
  part(g, geo.roof, mat('#8b6239'), 0.22, 1.82, 0, 0.34, 0.2, 0.34).rotation.y = Math.PI / 4;
  if (level > 1) prop(g, geo.box, mat('#ffd978', { emissive: '#ffb040', emissiveIntensity: 0.3 }), 0.22, 1.45, 0, 0.34, 0.06, 0.34);
  g.userData.glows = [lamp.material];
  return g;
}

export function createFlowerPot(level = 1) {
  const g = new THREE.Group();
  part(g, geo.cyl, mat('#c96b3c'), 0, 0.2, 0, 0.3, 0.4, 0.3);
  prop(g, geo.blob, mat('#f7a8c4'), -0.15, 0.55, 0.05, 0.14, 0.12, 0.14);
  prop(g, geo.blob, mat('#ffd34d'), 0.15, 0.6, -0.05, 0.14, 0.12, 0.14);
  prop(g, geo.blob, mat('#ffffff'), 0, 0.7, 0, 0.12, 0.1, 0.12);
  if (level > 1) {
    prop(g, geo.blob, mat('#b9a6e8'), 0, 0.5, 0.18, 0.12, 0.1, 0.12);
    prop(g, geo.tuft, mat('#4d7a2a'), 0, 0.42, -0.16, 1.4, 0.9, 1.4);
  }
  return g;
}

export function createBench(level = 1) {
  const g = new THREE.Group();
  part(g, geo.box, mat('#a0703f'), 0, 0.42, 0, 0.9, 0.1, 0.3);
  for (const x of [-0.35, 0.35]) part(g, geo.box, mat('#5c3d20'), x, 0.2, 0, 0.08, 0.4, 0.3);
  if (level > 1) part(g, geo.box, mat('#a0703f'), 0, 0.62, -0.16, 0.9, 0.1, 0.12);
  if (level > 2) {
    for (const x of [-0.4, 0.4]) part(g, geo.pole, mat('#5c3d20'), x, 0.3, 0.2, 1.2, 0.6, 1.2);
  }
  return g;
}

export function createScarecrow(level = 1) {
  const g = new THREE.Group();
  part(g, geo.pole, mat('#6b4a2e'), 0, 0.9, 0, 1, 1.8, 1);
  part(g, geo.box, mat('#6b4a2e'), 0, 1.3, 0, 1.2, 0.1, 0.1);
  part(g, geo.blob, mat('#f0d9a8'), 0, 1.95, 0, 0.2, 0.2, 0.2);
  part(g, geo.box, mat('#c96b3c'), 0, 0.9, 0, 0.4, 0.6, 0.3);
  part(g, geo.cone, mat(level > 1 ? '#8a5a3a' : '#c9b48a'), 0, 2.12, 0, 0.3, 0.2, 0.3);
  if (level > 2) prop(g, geo.blob, mat('#d9533c'), 0.42, 1.45, 0, 0.12, 0.12, 0.12);
  return g;
}

export function createHaybale(level = 1) {
  const g = new THREE.Group();
  part(g, geo.cyl, mat('#e8c55a'), 0, 0.45, 0, 0.45, 0.9, 0.45).rotation.z = Math.PI / 2;
  if (level > 1) part(g, geo.cyl, mat('#d9b04a'), 0.55, 0.32, 0.12, 0.34, 0.7, 0.34).rotation.z = Math.PI / 2;
  if (level > 2) part(g, geo.cyl, mat('#e8c55a'), -0.1, 0.95, 0, 0.34, 0.7, 0.34).rotation.z = Math.PI / 2;
  return g;
}

// A stone well with a bucket, a winch and a tiled roof.
export function createWell(level = 1) {
  const g = new THREE.Group();
  // stone drum
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    part(g, geo.box, mat(i % 2 ? '#9b9690' : '#8b8680'), Math.cos(a) * 0.62, 0.28, Math.sin(a) * 0.62, 0.34, 0.34, 0.24).rotation.y = -a;
  }
  part(g, geo.box, mat('#a8a29a'), 0, 0.48, 0, 1.4, 0.12, 1.4);
  part(g, geo.cyl, mat('#4ab6c9', { roughness: 0.25 }), 0, 0.5, 0, 0.5, 0.06, 0.5);
  // posts, beam, winch
  for (const x of [-0.5, 0.5]) {
    part(g, geo.box, mat('#6b4a2e'), x, 1.0, 0, 0.14, 1.1, 0.14);
    part(g, geo.box, mat('#8b6239'), x, 0.5, 0, 0.24, 0.1, 0.24);
  }
  part(g, geo.box, mat('#8b6239'), 0, 1.5, 0, 1.2, 0.12, 0.12);
  part(g, geo.cyl, mat('#5c3d20'), 0, 1.32, 0, 0.16, 0.5, 0.16).rotation.z = Math.PI / 2;
  part(g, geo.pole, mat('#c9b48a'), 0.36, 1.1, 0, 0.12, 0.9, 0.12);
  part(g, geo.cyl, mat('#a0703f'), 0.36, 0.78, 0, 0.18, 0.2, 0.18);
  part(g, geo.cyl, mat('#4ab6c9'), 0.36, 0.88, 0, 0.15, 0.04, 0.15);
  // roof
  gableRoof(g, 1.56, 0.7, 1.2, '#b5533c', '#e8d3ae');
  if (level > 1) {
    for (const x of [-1.0, 1.0]) part(g, geo.cyl, mat('#a0703f'), x, 0.3, 0.6, 0.2, 0.4, 0.2);
  }
  banner(g, level);
  return g;
}

// Pier ------------------------------------------------------------------------

// A plank pier reaching into the sea, a rowing boat, barrels and a lantern.
export function createDock(level = 1) {
  const g = new THREE.Group();
  // deck planks
  for (let i = 0; i < 8; i++) {
    part(g, geo.box, mat(i % 2 ? '#b57a42' : '#a0703f'), 0, 0.28, i * 0.9, 2.2, 0.12, 0.8);
  }
  // posts down into the water
  for (let i = 0; i < 4; i++) {
    for (const x of [-1.0, 1.0]) {
      part(g, geo.cyl, mat('#6b4a2e'), x, -0.3 + (i % 2) * 0.1, i * 2.2, 0.16, 1.6, 0.16);
    }
  }
  // railings
  for (const x of [-1.05, 1.05]) {
    for (let i = 0; i < 4; i++) part(g, geo.box, mat('#8b6239'), x, 0.6, i * 2.4 + 0.4, 0.12, 0.6, 0.12);
    beam(g, x, 0.85, 0.3, x, 0.85, 6.6, 0.08, '#a0703f');
    beam(g, x, 0.6, 0.3, x, 0.6, 6.6, 0.06, '#8b6239');
  }
  // the boat beside the pier
  const boat = new THREE.Group();
  boat.position.set(1.9, 0.1, 3.2);
  boat.rotation.y = 0.15;
  for (let i = 0; i < 3; i++) {
    part(boat, geo.box, mat(i % 2 ? '#c9533c' : '#b5533c'), -0.35 + i * 0.35, 0.2, 0, 0.34, 0.34, 2.4);
    part(boat, geo.box, mat('#6b4a2e'), -0.35 + i * 0.35, 0.36, 0, 0.3, 0.06, 2.3);
  }
  part(boat, geo.cone, mat('#c9533c'), 0, 0.28, 1.35, 0.4, 0.7, 0.55).rotation.x = Math.PI / 2;
  part(boat, geo.box, mat('#e8d3ae'), 0, 0.42, -0.2, 0.8, 0.08, 0.4);
  part(boat, geo.box, mat('#c9b48a'), 0.4, 0.3, -0.6, 0.06, 0.06, 1.8).rotation.x = 0.2;
  boat.castShadow = true;
  g.add(boat);
  // barrels, crate and a rope coil
  for (let i = 0; i < 2; i++) {
    part(g, geo.cyl, mat('#a0703f'), -0.6, 0.62, 5.4 + i * 0.7, 0.28, 0.5, 0.28);
    part(g, geo.cyl, mat('#6b4a2e'), -0.6, 0.84, 5.4 + i * 0.7, 0.3, 0.06, 0.3);
  }
  part(g, geo.box, mat('#c08a52'), 0.5, 0.5, 5.8, 0.5, 0.4, 0.5);
  for (const w of [-0.18, 0.18]) part(g, geo.box, mat('#8b6239'), 0.5, 0.5, 5.8 + w, 0.52, 0.06, 0.06);
  // lantern at the pier head
  part(g, geo.pole, mat('#4a3424'), 1.0, 0.9, 6.6, 1, 1.6, 1);
  const lamp = part(g, geo.box, mat('#ffd978', { emissive: '#ffb040', emissiveIntensity: 0.35 }), 1.0, 1.6, 6.6, 0.26, 0.3, 0.26);
  part(g, geo.roof, mat('#8b6239'), 1.0, 1.8, 6.6, 0.32, 0.2, 0.32).rotation.y = Math.PI / 4;
  g.userData.glows = [lamp.material];
  // rope coil and a fishing rod
  part(g, geo.cyl, mat('#c9b48a'), -0.8, 0.36, 0.6, 0.2, 0.08, 0.2);
  beam(g, -0.7, 0.3, 0.4, -0.2, 1.4, 0.6, 0.06, '#8b6239');
  banner(g, level);
  return g;
}

export function createFenceRail(len = 1.5) {
  const g = new THREE.Group();
  part(g, geo.box, mat('#8b6239'), 0, 0.35, 0, 0.14, 0.7, 0.14);
  part(g, geo.box, mat('#a0703f'), 0, 0.5, 0, len, 0.08, 0.06);
  part(g, geo.box, mat('#a0703f'), 0, 0.28, 0, len, 0.08, 0.06);
  return g;
}

export function createSign(rot = 0) {
  const g = new THREE.Group();
  part(g, geo.box, mat('#6b4a2e'), 0, 0.4, 0, 0.12, 0.8, 0.12);
  const board = part(g, geo.box, mat('#c08a52'), 0.18, 0.82, 0, 0.7, 0.34, 0.06);
  board.rotation.z = -0.06;
  part(g, geo.box, mat('#8b6239'), 0.18, 0.82, 0, 0.72, 0.04, 0.07);
  const arrow = part(g, geo.cone, mat('#8b6239'), 0.56, 0.82, 0, 0.12, 0.18, 0.12);
  arrow.rotation.z = -Math.PI / 2;
  const board2 = part(g, geo.box, mat('#b57a42'), -0.16, 0.5, 0, 0.56, 0.28, 0.05);
  board2.rotation.z = 0.06;
  const arrow2 = part(g, geo.cone, mat('#8b6239'), -0.46, 0.5, 0, 0.1, 0.15, 0.1);
  arrow2.rotation.z = Math.PI / 2;
  g.rotation.y = rot;
  return g;
}

// t: seconds; moving makes the arms and legs swing.
export function animateVillager(g, t, moving) {
  const swing = moving ? Math.sin(t * 8) * 0.5 : 0;
  const [legL, legR] = g.userData.legs;
  const [armL, armR] = g.userData.arms;
  legL.rotation.x = swing;
  legR.rotation.x = -swing;
  armL.rotation.x = -swing * 0.7;
  armR.rotation.x = swing * 0.7;
  g.position.y = moving ? Math.abs(Math.sin(t * 7)) * 0.05 : 0;
}

// Campfire -------------------------------------------------------------------

export function createCampfire() {
  const g = new THREE.Group();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    part(g, geo.stone, mat(i % 2 ? '#8e8a84' : '#9b9690'), Math.cos(a) * 0.66, 0.12, Math.sin(a) * 0.66, 0.6, 0.5, 0.6);
  }
  part(g, geo.box, mat('#6b4a2e'), 0, 0.14, 0, 1.1, 0.22, 0.22);
  part(g, geo.box, mat('#6b4a2e'), 0, 0.14, 0, 0.22, 0.22, 1.1);
  const flame = part(g, geo.flame, mat('#f2902f', { emissive: '#f06a20', emissiveIntensity: 0.8 }), 0, 0.5, 0);
  flame.castShadow = false;
  g.userData.flame = flame;
  g.userData.puffs = [];
  for (let i = 0; i < 4; i++) {
    const p = part(g, geo.puff, mat('#d9d4cc'), 0, 0.9, 0);
    p.castShadow = false;
    p.material.transparent = true;
    g.userData.puffs.push({ mesh: p, age: i * 0.7 });
  }
  const light = new THREE.PointLight('#ffb060', 0, 10, 2);
  light.position.set(0, 1.1, 0);
  g.add(light);
  g.userData.light = light;
  return g;
}

export function updateCampfire(g, t, dt, glow = 1) {
  const f = g.userData.flame;
  f.scale.set(1 + 0.08 * Math.sin(t * 13), 1 + 0.15 * Math.sin(t * 9), 1 + 0.08 * Math.cos(t * 11));
  g.userData.light.intensity = glow * 2.4;
  for (const p of g.userData.puffs) {
    p.age += dt;
    if (p.age > 3) p.age = 0;
    const k = p.age / 3;
    p.mesh.position.set(Math.sin(p.age * 1.7) * 0.25 * k, 0.9 + k * 2.4, Math.cos(p.age * 1.3) * 0.2 * k);
    p.mesh.scale.setScalar(0.5 + k * 1.2);
    p.mesh.material.opacity = 0.75 * (1 - k);
  }
}

export function createWoodpile() {
  const g = new THREE.Group();
  for (let row = 0; row < 3; row++) {
    const n = 3 - row;
    for (let i = 0; i < n; i++) {
      const log = part(g, geo.cyl, mat('#a0703f'), 0, 0.14 + row * 0.25, (i - (n - 1) / 2) * 0.3, 0.12, 1.8, 0.12);
      log.rotation.z = Math.PI / 2;
    }
  }
  part(g, geo.pole, mat('#6b4a2e'), 0.75, 0.5, 0.5, 1, 1, 1);
  beam(g, 0.75, 0.2, 0.6, 0.55, 1.1, 0.2, 0.06, '#8b6239');
  part(g, geo.box, mat('#9b9690'), 0.55, 1.12, 0.2, 0.26, 0.12, 0.2);
  return g;
}

// Animals --------------------------------------------------------------------

export function createAnimal(kind) {
  const g = new THREE.Group();
  if (kind === 'chicken') {
    part(g, geo.blob, mat('#fbf7ee'), 0, 0.3, 0, 0.26, 0.22, 0.32);
    part(g, geo.blob, mat('#fbf7ee'), 0, 0.55, 0.12, 0.16, 0.16, 0.16);
    part(g, geo.cone, mat('#f2a33a'), 0, 0.5, 0.3, 0.05, 0.1, 0.05).rotation.x = Math.PI / 2;
    part(g, geo.blob, mat('#d94a3c'), 0, 0.68, 0.12, 0.05, 0.05, 0.05);
    for (const x of [-0.07, 0.07]) part(g, geo.pole, mat('#f2a33a'), x, 0.07, 0, 0.6, 0.14, 0.6);
  } else if (kind === 'cow') {
    part(g, geo.box, mat('#fbf7ee'), 0, 0.55, 0, 0.9, 0.55, 0.5);
    part(g, geo.blob, mat('#6b4a2e'), 0.18, 0.62, 0.06, 0.3, 0.22, 0.2);
    part(g, geo.box, mat('#fbf7ee'), 0, 0.62, 0.36, 0.42, 0.42, 0.3);
    part(g, geo.box, mat('#f2b8b0'), 0, 0.5, 0.52, 0.22, 0.14, 0.06);
    for (const [x, z] of [[-0.3, -0.18], [0.3, -0.18], [-0.3, 0.18], [0.3, 0.18]]) {
      part(g, geo.box, mat('#5c3d20'), x, 0.14, z, 0.12, 0.28, 0.12);
    }
  } else {
    part(g, geo.blob, mat('#f5f2ea'), 0, 0.42, 0, 0.42, 0.34, 0.5);
    part(g, geo.blob, mat('#4a3c34'), 0, 0.55, 0.3, 0.17, 0.16, 0.17);
    for (const [x, z] of [[-0.15, -0.15], [0.15, -0.15], [-0.15, 0.15], [0.15, 0.15]]) {
      part(g, geo.box, mat('#4a3c34'), x, 0.12, z, 0.08, 0.24, 0.08);
    }
  }
  g.userData.tx = 0;
  g.userData.tz = 0;
  g.userData.wait = Math.random() * 3;
  return g;
}

// ok(x, z, homeMesh) decides whether a spot is open ground; a new wander target
// is only taken when it passes, so animals never head into a fence or a building.
export function moveAnimal(g, dt, ok) {
  const u = g.userData;
  if (!u.home) return;
  if (u.wait > 0) {
    u.wait -= dt;
    return;
  }
  const dx = u.tx - g.position.x;
  const dz = u.tz - g.position.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.12) {
    for (let tries = 0; tries < 8; tries++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * u.home.r;
      const x = u.home.x + Math.cos(a) * r;
      const z = u.home.z + Math.sin(a) * r;
      if (!ok || ok(x, z, u.homeMesh)) {
        u.tx = x;
        u.tz = z;
        break;
      }
    }
    u.wait = 1.5 + Math.random() * 4;
    return;
  }
  const step = Math.min(d, 0.55 * dt);
  g.position.x += (dx / d) * step;
  g.position.z += (dz / d) * step;
  // turn smoothly towards where it is going
  const want = Math.atan2(dx, dz);
  let diff = want - g.rotation.y;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  g.rotation.y += diff * Math.min(1, dt * 6);
}

// Smoke above a chimney.
export function updateSmoke(g, dt) {
  if (!g.userData.smoke) return;
  for (const p of g.userData.smoke) {
    p.age += dt;
    if (p.age > 3.4) p.age = 0;
    const k = p.age / 3.4;
    p.mesh.position.set(p.x + Math.sin(p.age * 1.6) * 0.25 * k, p.y + k * 2.6, p.z + Math.cos(p.age * 1.2) * 0.2 * k);
    p.mesh.scale.setScalar(0.6 + k * 2.2);
    p.mesh.material.opacity = 0.7 * (1 - k);
  }
}

// Windows and lamps glow as the evening comes. Entries may be meshes or materials.
export function setGlow(g, k) {
  if (!g.userData.glows) return;
  for (const m of g.userData.glows) {
    const value = 0.12 + k * 1.3;
    if (m.isMesh) m.material.emissiveIntensity = value;
    else m.emissiveIntensity = value;
  }
}

// Build mode: a ring and a disc on the ground, green when the spot is free.
export function createMarker() {
  const g = new THREE.Group();
  const fill = new THREE.Mesh(geo.disc, new THREE.MeshBasicMaterial({ color: '#5ec03a', transparent: true, opacity: 0.28, depthWrite: false }));
  fill.position.y = 0.05;
  const ring = new THREE.Mesh(geo.ring, new THREE.MeshBasicMaterial({ color: '#5ec03a', transparent: true, opacity: 0.9, depthWrite: false }));
  ring.position.y = 0.07;
  g.add(fill, ring);
  g.userData.fill = fill;
  g.userData.ring = ring;
  return g;
}

export function setMarker(g, ok, r) {
  const color = ok ? '#5ec03a' : '#e0553c';
  g.userData.fill.material.color.set(color);
  g.userData.ring.material.color.set(color);
  g.scale.set(r, 1, r);
}

// A translucent copy of a building, moved around while choosing where to build.
export function ghostOf(source) {
  const clone = source.clone(true);
  clone.traverse((o) => {
    if (!o.isMesh) return;
    o.material = o.material.clone();
    o.material.transparent = true;
    o.material.opacity = 0.62;
    o.material.depthWrite = false;
    o.castShadow = false;
    o.receiveShadow = false;
  });
  return clone;
}


// New farm buildings and props ----------------------------------------------

// A tall board that marks a patch of land still to be cleared.
export function createZoneSign() {
  const g = new THREE.Group();
  part(g, geo.box, mat('#6b4a2e'), 0, 1.8, 0, 0.22, 3.6, 0.22);
  part(g, geo.box, mat('#c08a52'), 0, 3.2, 0.13, 1.7, 0.9, 0.12);
  part(g, geo.box, mat('#8b6239'), 0, 3.2, 0.2, 1.5, 0.14, 0.04);
  part(g, geo.box, mat('#8b6239'), 0, 2.95, 0.2, 1.1, 0.12, 0.04);
  part(g, geo.cone, mat('#b5533c'), 1.05, 3.35, 0.13, 0.24, 0.4, 0.1).rotation.z = -Math.PI / 2;
  part(g, geo.cyl, mat('#9b9690'), 0, 0.1, 0, 0.4, 0.2, 0.4);
  part(g, geo.box, mat('#e8c55a'), -0.72, 2.75, 0.13, 0.22, 0.22, 0.06);
  return g;
}

// A row of bee hives on stands, with bees humming around.
export function createApiary(level = 1) {
  const g = new THREE.Group();
  for (let i = 0; i < 2 + level; i++) {
    const x = -0.9 + i * 0.65;
    part(g, geo.box, mat('#8b6239'), x, 0.2, 0, 0.4, 0.4, 0.4);
    part(g, geo.box, mat('#e8c55a'), x, 0.62, 0, 0.44, 0.44, 0.44);
    part(g, geo.box, mat('#d9b04a'), x, 0.62, 0.23, 0.46, 0.08, 0.04);
    part(g, geo.roof, mat('#8a5a3a'), x, 0.92, 0, 0.5, 0.22, 0.5).rotation.y = Math.PI / 4;
    part(g, geo.box, mat('#4a3424'), x, 0.44, 0.21, 0.12, 0.06, 0.04);
  }
  // flowers beside the hives
  for (let i = 0; i < 5; i++) {
    prop(g, geo.tuft, mat('#5e8e3a'), 1.1 + (i % 2) * 0.3, 0.15, -0.6 + i * 0.35, 0.9, 0.9, 0.9);
    prop(g, geo.bloom, mat(i % 2 ? '#ffd34d' : '#f7a8c4'), 1.1 + (i % 2) * 0.3, 0.3, -0.6 + i * 0.35);
  }
  g.userData.bees = [];
  for (let i = 0; i < 6; i++) {
    const bee = prop(g, geo.bloom, mat('#f2c33a'), 0, 0.8, 0, 0.6, 0.6, 0.6);
    g.userData.bees.push({ mesh: bee, phase: Math.random() * 6, r: 0.7 + Math.random() * 0.5 });
  }
  banner(g, level);
  return g;
}

export function animateApiary(g, t) {
  if (!g.userData.bees) return;
  for (const b of g.userData.bees) {
    b.mesh.position.x = Math.cos(t * 1.4 + b.phase) * b.r;
    b.mesh.position.z = Math.sin(t * 1.1 + b.phase) * b.r;
    b.mesh.position.y = 0.9 + Math.sin(t * 3 + b.phase) * 0.2;
  }
}

// A stone cheese dairy with wheels on the shelf.
export function createDairy(level = 1) {
  const g = new THREE.Group();
  part(g, geo.box, mat('#e8d3ae'), 0, 0.55, 0, 1.9, 1.1, 1.5);
  part(g, geo.box, mat('#9b9690'), 0, 0.12, 0, 2.0, 0.24, 1.6);
  gableRoof(g, 1.1, 1.1, 1.7, '#8a5a3a', '#e8d3ae');
  part(g, geo.box, mat('#5c3d20'), 0, 0.45, 0.76, 0.4, 0.7, 0.06);
  windowPane(g, 0.6, 0.75, 0.76, 0.4, 0.4);
  part(g, geo.box, mat('#a8523a'), -0.6, 1.7, -0.4, 0.34, 1.1, 0.34);
  smoke(g, -0.6, 2.3, -0.4, 2);
  // shelves with cheese wheels
  for (let i = 0; i < 2; i++) {
    part(g, geo.box, mat('#8b6239'), 0.9, 0.6 + i * 0.4, 0.4, 0.6, 0.08, 0.4);
    for (let k = 0; k < 2; k++) {
      part(g, geo.cyl, mat('#e8c55a'), 0.75 + k * 0.3, 0.75 + i * 0.4, 0.4, 0.16, 0.14, 0.16);
    }
  }
  // milk churns
  for (let i = 0; i < 2; i++) {
    part(g, geo.cyl, mat('#b6b0a3'), -1.2, 0.3, -0.4 + i * 0.5, 0.22, 0.5, 0.22);
    part(g, geo.cyl, mat('#8f8a83'), -1.2, 0.58, -0.4 + i * 0.5, 0.18, 0.08, 0.18);
  }
  banner(g, level);
  return g;
}

// A timber weaving shed with a loom and rolls of cloth.
export function createWeaver(level = 1) {
  const g = new THREE.Group();
  part(g, geo.box, mat('#d9b98a'), 0, 0.55, 0, 1.9, 1.1, 1.5);
  gableRoof(g, 1.1, 1.1, 1.7, '#8a3a28', '#d9b98a');
  part(g, geo.box, mat('#5c3d20'), 0, 0.45, 0.76, 0.4, 0.7, 0.06);
  windowPane(g, -0.6, 0.75, 0.76, 0.4, 0.4);
  // the loom
  for (const x of [-0.5, 0.5]) part(g, geo.pole, mat('#6b4a2e'), x, 0.75, 1.1, 1.4, 1.1, 1.4);
  part(g, geo.box, mat('#8b6239'), 0, 1.2, 1.1, 1.2, 0.12, 0.4);
  for (let i = 0; i < 4; i++) {
    part(g, geo.box, mat(i % 2 ? '#e8d3ae' : '#c9533c'), -0.45 + i * 0.3, 0.9 - i * 0.06, 1.15, 0.16, 0.5, 0.06);
  }
  part(g, geo.cyl, mat('#c9533c'), 1.1, 0.3, 0.6, 0.18, 0.4, 0.18);
  part(g, geo.cyl, mat('#e8d3ae'), 1.4, 0.24, 0.3, 0.16, 0.3, 0.16);
  // drying cloth on a line
  beam(g, -1.4, 1.9, 0.9, 1.4, 1.9, 0.9, 0.05, '#8b6239');
  for (let i = 0; i < 3; i++) part(g, geo.box, mat(i % 2 ? '#f6efdd' : '#d9b98a'), -0.8 + i * 0.8, 1.6, 0.9, 0.5, 0.6, 0.04);
  banner(g, level);
  return g;
}

// A fishing pier: a small jetty, a boat, nets and crates of fish.
export function createFishpier(level = 1) {
  const g = new THREE.Group();
  for (let i = 0; i < 5; i++) part(g, geo.box, mat(i % 2 ? '#b57a42' : '#a0703f'), 0, 0.22, i * 0.8, 1.8, 0.12, 0.7);
  for (let i = 0; i < 3; i++) {
    for (const x of [-0.8, 0.8]) part(g, geo.cyl, mat('#6b4a2e'), x, -0.3, i * 1.8, 0.14, 1.4, 0.14);
  }
  // a small hut
  part(g, geo.box, mat('#d9b98a'), 0, 0.75, -1.1, 1.4, 1.0, 1.1);
  gableRoof(g, 1.25, 0.8, 1.3, '#8a5a3a', '#d9b98a');
  part(g, geo.box, mat('#5c3d20'), 0, 0.6, -0.55, 0.34, 0.7, 0.06);
  // nets drying and fish crates
  beam(g, -0.9, 1.7, 1.6, 0.9, 1.7, 1.6, 0.06, '#8b6239');
  for (let i = 0; i < 3; i++) part(g, geo.box, mat('#8b9aa8'), -0.7 + i * 0.6, 1.35, 1.6, 0.5, 0.5, 0.03);
  for (let i = 0; i < 2; i++) {
    part(g, geo.box, mat('#c08a52'), 0.6, 0.4, 0.8 + i * 0.7, 0.5, 0.35, 0.45);
    prop(g, geo.blob, mat('#8fb0c9'), 0.6, 0.6, 0.8 + i * 0.7, 0.2, 0.1, 0.16);
  }
  // the boat, bobbing beside the jetty
  const boat = new THREE.Group();
  boat.position.set(1.6, 0.05, 2.4);
  for (let i = 0; i < 3; i++) part(boat, geo.box, mat(i % 2 ? '#8b6239' : '#a0703f'), -0.3 + i * 0.3, 0.2, 0, 0.3, 0.3, 2.0);
  part(boat, geo.cone, mat('#8b6239'), 0, 0.26, 1.1, 0.34, 0.6, 0.5).rotation.x = Math.PI / 2;
  part(boat, geo.box, mat('#e8d3ae'), 0, 0.36, -0.2, 0.7, 0.08, 0.3);
  beam(boat, 0.2, 0.3, -0.4, 0.9, 1.3, -0.4, 0.06, '#c9b48a');
  g.add(boat);
  g.userData.boat = boat;
  for (let i = 0; i < level; i++) part(g, geo.cyl, mat('#a0703f'), -0.7 + i * 0.4, 0.32, 2.6, 0.2, 0.22, 0.2);
  banner(g, level);
  return g;
}

export function animateFishpier(g, t) {
  if (!g.userData.boat) return;
  const b = g.userData.boat;
  b.position.y = 0.05 + Math.sin(t * 1.6) * 0.05;
  b.rotation.z = Math.sin(t * 1.3) * 0.05;
  b.rotation.y = Math.sin(t * 0.5) * 0.06;
}

// Chickens pottering about in front of the coop.
export function animateCoop(g, t) {
  if (!g.userData.birds) return;
  for (const b of g.userData.birds) {
    b.mesh.position.x = b.x + Math.sin(t * 0.7 + b.phase) * 0.4;
    b.mesh.position.z = b.z + Math.cos(t * 0.55 + b.phase) * 0.3;
    b.mesh.rotation.y = Math.sin(t * 0.7 + b.phase) * 0.9;
    b.mesh.position.y = Math.abs(Math.sin(t * 4.5 + b.phase)) * 0.04;
  }
}


// Wind ----------------------------------------------------------------

// Shared by every blade of grass: the game sets wind.value to the clock.
export const wind = { value: 0 };

export function windMat(color) {
  const m = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 1 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = wind;
    shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      float sway = sin(uTime * 1.7 + position.x * 3.0) * 0.05;
      #ifdef USE_INSTANCING
        sway += sin(uTime * 1.1 + instanceMatrix[3][0] * 0.7 + instanceMatrix[3][2] * 0.6) * 0.06;
      #endif
      sway *= max(position.y, 0.0) * 4.0;
      transformed.x += sway;
      transformed.z += sway * 0.5;`
    );
  };
  return m;
}


// The meadow ---------------------------------------------------------------

// How tall one tuft of grass stands, in world units.
const GRASS_H = 0.62;

// The two ends of the grass: dark and saturated at the roots, warm and light at
// the tips, so a clump melts into the ground instead of reading as spikes. A
// season sets both colours; the tufts themselves are never rebuilt.
export const grassTint = {
  root: new THREE.Color('#3f6a26'),
  tip: new THREE.Color('#a8cf5f'),
};

// One tuft: three crossed tapered blades, six triangles for a whole clump. The
// geometry is shared by every tuft of the meadow, so the grass is one draw call.
export function grassTuftGeometry() {
  const pos = [];
  const blade = (angle, lean, h, w) => {
    const cx = Math.cos(angle);
    const cz = Math.sin(angle);
    // the roots sit on a line across the blade, the tip leans with the wind
    const tx = cx * lean;
    const tz = cz * lean;
    const w0 = w;
    const w1 = w * 0.3;
    const ax = -cz * w0;
    const az = cx * w0;
    const bx = cz * w0;
    const bz = -cx * w0;
    const cx1 = tx - cz * w1;
    const cz1 = tz + cx * w1;
    const cx2 = tx + cz * w1;
    const cz2 = tz - cx * w1;
    pos.push(ax, 0, az, bx, 0, bz, cx1, h, cz1);
    pos.push(cx1, h, cz1, bx, 0, bz, cx2, h, cz2);
  };
  blade(0, 0.06, GRASS_H, 0.08);
  blade(Math.PI / 3, -0.05, GRASS_H * 0.86, 0.072);
  blade(-Math.PI / 3, 0.045, GRASS_H * 0.94, 0.066);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.computeVertexNormals();
  return geometry;
}

// Grass moves on the GPU: the roots stay planted and only the tips bend, in the
// same wind as the crowns, and the colour runs from the roots to the tips.
export function grassMat() {
  const m = new THREE.MeshStandardMaterial({
    color: '#ffffff', flatShading: true, roughness: 1, side: THREE.DoubleSide,
  });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = wind;
    shader.uniforms.uRoot = { value: grassTint.root };
    shader.uniforms.uTip = { value: grassTint.tip };
    shader.vertexShader = 'uniform float uTime;\nvarying float vGrass;\n'
      + shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float up = clamp(position.y / ${GRASS_H.toFixed(2)}, 0.0, 1.0);
        float gust = sin(uTime * 1.6 + position.x * 4.0 + position.z * 2.0) * 0.05;
        #ifdef USE_INSTANCING
          gust += sin(uTime * 0.8 + instanceMatrix[3][0] * 0.5 + instanceMatrix[3][2] * 0.4) * 0.08;
        #endif
        // the tip bends twice as far as the middle: the root never leaves the soil
        transformed.x += gust * up * up;
        transformed.z += gust * 0.55 * up * up;
        vGrass = up;`
      );
    shader.fragmentShader = 'uniform vec3 uRoot;\nuniform vec3 uTip;\nvarying float vGrass;\n'
      + shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb *= mix(uRoot, uTip, vGrass * vGrass * (3.0 - 2.0 * vGrass));`
      );
  };
  return m;
}


// Living villagers and detailed animals -------------------------------------

const SHIRTS = ['#d9a566', '#7f9fbf', '#c98d8d', '#8fb08a', '#c9b98a', '#a88fc0'];
const HATS = ['#e8c55a', '#c9b48a', '#8b6239', '#e0a0a0', '#a8c0a0', '#c0a8d0'];

// variant picks the clothes and the hat, so a farm has six different people.
export function createLivestockVillager(variant = 0) {
  const g = new THREE.Group();
  const shirt = SHIRTS[variant % SHIRTS.length];
  const hat = HATS[(variant + 2) % HATS.length];
  const legs = [];
  for (const x of [-0.09, 0.09]) {
    const leg = part(g, geo.box, mat('#5c6b8a'), x, 0.19, 0, 0.12, 0.38, 0.14);
    legs.push(leg);
    prop(g, geo.box, mat('#4a3424'), x, 0.05, 0.04, 0.15, 0.1, 0.2);
  }
  part(g, geo.cyl, mat(shirt), 0, 0.5, 0, 0.19, 0.3, 0.16);
  part(g, geo.box, mat('#f1e6cf'), 0, 0.52, 0.1, 0.24, 0.26, 0.06);
  const arms = [];
  for (const x of [-0.22, 0.22]) {
    const arm = part(g, geo.box, mat(variant % 2 ? '#e2c79c' : lighter(shirt, 0.08)), x, 0.52, 0, 0.1, 0.3, 0.12);
    arms.push(arm);
  }
  part(g, geo.blob, mat('#f0d0a8'), 0, 0.78, 0, 0.13, 0.14, 0.13);
  prop(g, geo.blob, mat('#3a2a1c'), 0.03, 0.79, 0.09, 0.05, 0.04, 0.03);
  prop(g, geo.blob, mat('#4a3424'), -0.04, 0.73, 0.08, 0.05, 0.04, 0.03);
  part(g, geo.cyl, mat(hat), 0, 0.87, 0, 0.25, 0.03, 0.25);
  part(g, geo.cyl, mat(lighter(hat, -0.06)), 0, 0.93, 0, 0.14, 0.11, 0.14);
  part(g, geo.cyl, mat(hat), 0, 0.985, 0, 0.15, 0.02, 0.15);
  if (variant % 3 === 0) part(g, geo.box, mat('#e8c55a'), 0.2, 0.48, 0.06, 0.05, 0.34, 0.05).rotation.z = -0.3;
  g.userData.legs = legs;
  g.userData.arms = arms;
  return g;
}

export function createVillager(variant = 0) {
  return createLivestockVillager(variant);
}

// A hen: body, head, a three-lobed comb, beak, wattle, tail, wings and legs.
function chicken() {
  const g = new THREE.Group();
  const legs = [];
  // a white hen or a warm brown one, so a yard is never all the same bird
  const brown = Math.random() < 0.3;
  const coat = brown ? '#e6cb9c' : '#fbf7ee';
  const shade = brown ? '#d3b07a' : '#f3ecdd';
  part(g, geo.blob, mat(coat), 0, 0.34, 0, 0.3, 0.26, 0.36);
  part(g, geo.blob, mat(shade), 0.16, 0.32, 0.06, 0.15, 0.13, 0.22);
  // the tail fans up and back, three feathers of falling length
  for (let i = 0; i < 3; i++) {
    const tail = part(g, geo.cone, mat(i % 2 ? shade : coat), (i - 1) * 0.07, 0.42 + i * 0.03, -0.32, 0.11, 0.34 - i * 0.06, 0.1);
    tail.rotation.x = -0.9;
  }
  const head = new THREE.Group();
  head.position.set(0, 0.6, 0.24);
  part(head, geo.blob, mat(coat), 0, 0, 0, 0.17, 0.16, 0.17);
  // the comb is the brightest thing on a hen: three red lobes over the head
  part(head, geo.blob, mat('#d94a3c'), 0, 0.15, -0.03, 0.08, 0.07, 0.1);
  part(head, geo.blob, mat('#c73f33'), 0, 0.2, 0.05, 0.06, 0.06, 0.06);
  part(head, geo.blob, mat('#e0574a'), 0, 0.14, 0.1, 0.05, 0.05, 0.05);
  part(head, geo.cone, mat('#f2a33a'), 0, 0.02, 0.18, 0.055, 0.11, 0.055).rotation.x = Math.PI / 2;
  prop(head, geo.blob, mat('#d94a3c'), 0, -0.07, 0.15, 0.05, 0.07, 0.035);
  prop(head, geo.blob, mat('#2a1a10'), 0.09, 0.05, 0.13, 0.028, 0.028, 0.02);
  prop(head, geo.blob, mat('#2a1a10'), -0.09, 0.05, 0.13, 0.028, 0.028, 0.02);
  g.add(head);
  const wings = [];
  for (const x of [-0.27, 0.27]) {
    const w = part(g, geo.box, mat(shade), x, 0.4, 0, 0.05, 0.2, 0.28);
    w.rotation.z = x > 0 ? -0.12 : 0.12;
    // a second, lighter feather panel under the wing, so it has volume
    const f = part(g, geo.box, mat(coat), x * 1.05, 0.33, 0.02, 0.04, 0.12, 0.2);
    f.rotation.z = x > 0 ? -0.16 : 0.16;
    f.castShadow = false;
    wings.push(w, f);
  }
  for (const x of [-0.09, 0.09]) {
    const leg = part(g, geo.pole, mat('#e8a13c'), x, 0.12, 0, 0.9, 0.24, 0.9);
    legs.push(leg);
    prop(g, geo.box, mat('#e8a13c'), x, 0.02, 0.06, 0.14, 0.04, 0.22);
  }
  g.userData = { ...g.userData, legs, head, wings, kind: 'chicken' };
  return g;
}

function sheep() {
  const g = new THREE.Group();
  const legs = [];
  for (let i = 0; i < 4; i++) {
    const x = i % 2 ? 0.2 : -0.2;
    const z = i < 2 ? 0.24 : -0.24;
    const leg = part(g, geo.box, mat('#4a3c34'), x, 0.14, z, 0.09, 0.28, 0.09);
    legs.push(leg);
    prop(g, geo.box, mat('#3a2c24'), x, 0.02, z, 0.11, 0.05, 0.12);
  }
  // a fleece: the body and a ring of wool puffs, so the sheep is a cloud of wool
  part(g, geo.blob, mat('#f2eee4'), 0, 0.46, 0, 0.46, 0.35, 0.45);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    part(g, geo.blob, mat(i % 2 ? '#fbf8f2' : '#eae4d6'),
      Math.cos(a) * 0.3, 0.48 + (i % 2) * 0.12, Math.sin(a) * 0.28, 0.22, 0.2, 0.22);
  }
  const head = new THREE.Group();
  head.position.set(0, 0.56, 0.42);
  part(head, geo.blob, mat('#4a3c34'), 0, 0, 0, 0.17, 0.17, 0.22);
  prop(head, geo.blob, mat('#f5f2ea'), 0, 0.15, -0.03, 0.13, 0.09, 0.13);
  for (const x of [-0.18, 0.18]) {
    const ear = part(head, geo.cone, mat('#4a3c34'), x, 0.04, 0, 0.07, 0.13, 0.06);
    ear.rotation.z = x > 0 ? -1.1 : 1.1;
  }
  prop(head, geo.blob, mat('#2a1a10'), 0.085, 0.03, 0.16, 0.03, 0.03, 0.02);
  prop(head, geo.blob, mat('#2a1a10'), -0.085, 0.03, 0.16, 0.03, 0.03, 0.02);
  // a small bell under the chin, so a sheep reads at a glance from above
  prop(head, geo.blob, mat('#e8c55a'), 0, -0.12, 0.1, 0.05, 0.05, 0.05);
  g.add(head);
  const tail = part(g, geo.blob, mat('#fbf8f2'), 0, 0.5, -0.46, 0.11, 0.11, 0.11);
  g.userData = { ...g.userData, legs, head, tail, kind: 'sheep' };
  return g;
}

function cow() {
  const g = new THREE.Group();
  const legs = [];
  for (let i = 0; i < 4; i++) {
    const x = i % 2 ? 0.26 : -0.26;
    const z = i < 2 ? 0.35 : -0.35;
    const leg = part(g, geo.box, mat('#4a3c34'), x, 0.16, z, 0.11, 0.32, 0.12);
    legs.push(leg);
    prop(g, geo.box, mat('#3a2c24'), x, 0.02, z, 0.14, 0.05, 0.15);
  }
  part(g, geo.box, mat('#fbf7ee'), 0, 0.62, 0, 0.92, 0.56, 0.5);
  part(g, geo.box, mat('#3a2c24'), 0.12, 0.72, 0.18, 0.3, 0.3, 0.18);
  part(g, geo.box, mat('#3a2c24'), -0.24, 0.56, -0.2, 0.26, 0.24, 0.16);
  part(g, geo.box, mat('#f2b8b0'), 0, 0.46, 0, 0.34, 0.2, 0.34);
  const head = new THREE.Group();
  head.position.set(0, 0.74, 0.4);
  part(head, geo.box, mat('#fbf7ee'), 0, 0, 0, 0.38, 0.34, 0.36);
  part(head, geo.box, mat('#e8b8b0'), 0, -0.08, 0.19, 0.28, 0.18, 0.1);
  prop(head, geo.blob, mat('#3a2c24'), 0.08, 0.04, 0.2, 0.03, 0.03, 0.02);
  prop(head, geo.blob, mat('#3a2c24'), -0.08, 0.04, 0.2, 0.03, 0.03, 0.02);
  for (const x of [-0.22, 0.22]) {
    const horn = part(head, geo.cone, mat('#dbcfb8'), x, 0.24, 0, 0.06, 0.16, 0.06);
    horn.rotation.z = x > 0 ? -0.6 : 0.6;
    const ear = part(head, geo.cone, mat('#fbf7ee'), x * 1.15, 0.08, 0, 0.08, 0.16, 0.05);
    ear.rotation.z = x > 0 ? -1.3 : 1.3;
  }
  g.add(head);
  const tail = new THREE.Group();
  tail.position.set(0, 0.7, -0.28);
  part(tail, geo.box, mat('#fbf7ee'), 0, -0.2, 0, 0.06, 0.42, 0.06);
  prop(tail, geo.blob, mat('#3a2c24'), 0, -0.42, 0, 0.07, 0.1, 0.07);
  g.add(tail);
  g.userData = { ...g.userData, legs, head, tail, kind: 'cow' };
  return g;
}

// The animals the game spawns: detailed, with parts for their walk.
export function createLivestock(kind) {
  const g = kind === 'chicken' ? chicken() : kind === 'sheep' ? sheep() : cow();
  g.userData.phase = Math.random() * 6;
  g.userData.tx = 0;
  g.userData.tz = 0;
  g.userData.wait = Math.random() * 3;
  return g;
}

// Walking legs, a pecking chicken, a grazing head and a swishing tail.
export function animateAnimal(g, t, dt) {
  const u = g.userData;
  if (!u || !u.legs) return;
  const dx = g.position.x - (u.lastX ?? g.position.x);
  const dz = g.position.z - (u.lastZ ?? g.position.z);
  u.lastX = g.position.x;
  u.lastZ = g.position.z;
  const moving = Math.hypot(dx, dz) / Math.max(0.02, dt) > 0.15;
  const stride = Math.sin(t * 9 + u.phase);
  const swing = stride * (moving ? 0.5 : 0);
  u.legs.forEach((leg, i) => {
    leg.rotation.x = swing * (i % 2 ? -1 : 1);
  });
  // a light step: the body lifts on every stride and rocks with it, so an
  // animal walks instead of sliding over the meadow (small, so the contact
  // shadow under it stays on the ground)
  g.position.y = moving ? Math.abs(stride) * 0.018 : g.position.y * Math.max(0, 1 - dt * 8);
  g.rotation.z = moving ? stride * 0.05 : g.rotation.z * Math.max(0, 1 - dt * 6);
  if (u.head) {
    if (!moving && u.kind === 'chicken') u.head.rotation.x = Math.max(0, Math.sin(t * 5 + u.phase)) * 0.85;
    else if (!moving && u.kind === 'cow') u.head.rotation.x = 0.28 + Math.sin(t * 0.9) * 0.1;
    else u.head.rotation.x = Math.sin(t * 2 + u.phase) * 0.08 + (moving ? 0.06 : 0);
  }
  if (u.tail) u.tail.rotation.z = Math.sin(t * 3 + u.phase) * 0.25;
  if (u.wings) u.wings.forEach((w, i) => { w.rotation.z = Math.sin(t * 5 + i + u.phase) * 0.12; });
}

// Butterflies drifting over the flowers.
export function createButterfly(color = '#ffd34d') {
  const g = new THREE.Group();
  const wings = [];
  for (const x of [-1, 1]) {
    const w = part(g, geo.box, mat(color), x * 0.09, 0, 0, 0.16, 0.02, 0.13);
    wings.push(w);
  }
  g.userData = { wings, phase: Math.random() * 6, cx: 0, cz: 0, r: 1.5 };
  return g;
}

export function animateButterfly(g, t) {
  const u = g.userData;
  if (!u || !u.wings) return;
  const a = t * 0.5 + u.phase;
  g.position.set(u.cx + Math.cos(a) * u.r, 0.9 + Math.sin(t * 1.7 + u.phase) * 0.25, u.cz + Math.sin(a) * u.r);
  g.rotation.y = -a;
  const flap = Math.sin(t * 14 + u.phase) * 0.9;
  u.wings[0].rotation.z = flap;
  u.wings[1].rotation.z = -flap;
}


// A yard cat and a farm dog: small four-legged pets with a head, ears and tail.
export function createPet(kind) {
  const g = new THREE.Group();
  const body = kind === 'dog' ? 0.24 : 0.17;
  const coat = kind === 'dog' ? '#c8a06a' : '#8f8a86';
  const dark = kind === 'dog' ? '#8a6236' : '#6f6a68';
  const legs = [];
  for (let i = 0; i < 4; i++) {
    const x = i % 2 ? body * 0.6 : -body * 0.6;
    const z = i < 2 ? body * 0.8 : -body * 0.8;
    const leg = part(g, geo.box, mat(dark), x, body * 0.45, z, 0.07, body * 0.9, 0.07);
    legs.push(leg);
  }
  part(g, geo.box, mat(coat), 0, body, 0, body * 1.1, body * 0.9, body * 2.1);
  const head = new THREE.Group();
  head.position.set(0, body * 1.3, body * 1.2);
  part(head, geo.box, mat(coat), 0, 0, 0, body * 0.9, body * 0.8, body * 0.9);
  part(head, geo.box, mat(dark), 0, -body * 0.15, body * 0.5, body * 0.5, body * 0.4, body * 0.35);
  for (const x of [-1, 1]) {
    const ear = part(head, geo.cone, mat(dark), x * body * 0.35, body * 0.45, -body * 0.1, body * 0.16, body * 0.4, body * 0.16);
    ear.rotation.z = x * 0.25;
    prop(head, geo.bloom, mat('#2a1a10'), x * body * 0.22, body * 0.06, body * 0.46, 0.5, 0.5, 0.5);
  }
  g.add(head);
  const tail = new THREE.Group();
  tail.position.set(0, body * 1.15, -body * 1.05);
  part(tail, geo.box, mat(coat), 0, kind === 'dog' ? body * 0.5 : body * 0.35, 0, 0.06, body * (kind === 'dog' ? 1.1 : 0.7), 0.06);
  g.add(tail);
  g.userData = { ...g.userData, legs, head, tail, kind };
  g.userData.phase = Math.random() * 6;
  g.userData.tx = 0;
  g.userData.tz = 0;
  g.userData.wait = Math.random() * 2;
  return g;
}


// A faint grid for the build mode: thin lines over the meadow, hidden otherwise.
export function createBuildGrid(size = 44, step = 1) {
  const pts = [];
  for (let i = -size; i <= size; i += step) {
    pts.push(-size, 0, i, size, 0, i);
    pts.push(i, 0, -size, i, 0, size);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const mat2 = new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.16, depthWrite: false });
  const grid = new THREE.LineSegments(geo, mat2);
  grid.position.y = 0.12;
  grid.visible = false;
  grid.frustumCulled = false;
  return grid;
}


// Falling weather: one point cloud, moved entirely on the GPU by a time uniform.
// Rain is a quick cold streak, snow a slow white flake: the same cloud serves both.
export function createRain() {
  const n = 700;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 60;
    pos[i * 3 + 1] = Math.random() * 22;
    pos[i * 3 + 2] = (Math.random() - 0.5) * 60;
  }
  const geoRain = new THREE.BufferGeometry();
  geoRain.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const matRain = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uSpeed: { value: 14 },
      uSize: { value: 2 },
      uColor: { value: new THREE.Color('#b8d6f2') },
      uOpacity: { value: 0.55 },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uSpeed;
      uniform float uSize;
      void main() {
        vec3 p = position;
        p.y = mod(p.y - uTime * uSpeed, 22.0);
        // flakes drift sideways while the rain falls straight
        p.x += sin(uTime * 0.9 + p.z * 0.7) * uSpeed * 0.06;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = uSize;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      void main() {
        gl_FragColor = vec4(uColor, uOpacity);
      }`,
  });
  const rain = new THREE.Points(geoRain, matRain);
  rain.frustumCulled = false;
  rain.visible = false;
  return rain;
}

// kind is 'rain' or anything else. Snow is drawn on the screen itself, so that
// turning the map never makes the snowflakes turn with it; only rain lives here.
export function animateRain(cloud, t, kind) {
  const on = kind === 'rain';
  cloud.visible = on;
  if (!on) return;
  const u = cloud.material.uniforms;
  u.uTime.value = t;
  u.uSpeed.value = 14;
  u.uSize.value = 2;
  u.uColor.value.set('#b8d6f2');
  u.uOpacity.value = 0.55;
}

// Infrastructure props: barrels, a cart, a gate, a small bridge.
export function createBarrel() {
  const g = new THREE.Group();
  part(g, geo.cyl, mat('#a0703f'), 0, 0.32, 0, 0.3, 0.64, 0.3);
  part(g, geo.cyl, mat('#6b4a2e'), 0, 0.2, 0, 0.32, 0.07, 0.32);
  part(g, geo.cyl, mat('#6b4a2e'), 0, 0.46, 0, 0.32, 0.07, 0.32);
  part(g, geo.cyl, mat('#c9b48a'), 0, 0.65, 0, 0.26, 0.04, 0.26);
  return g;
}

export function createCart() {
  const g = new THREE.Group();
  part(g, geo.box, mat('#a0703f'), 0, 0.42, 0, 1.2, 0.16, 0.7);
  for (const x of [-0.5, 0.5]) {
    part(g, geo.box, mat('#8b6239'), x, 0.52, 0.36, 0.1, 0.34, 0.08);
    const wheel = part(g, geo.cyl, mat('#5c3d20'), x, 0.26, 0.34, 0.24, 0.08, 0.24);
    wheel.rotation.z = Math.PI / 2;
  }
  part(g, geo.box, mat('#8b6239'), 0, 0.3, -0.55, 0.1, 0.1, 0.7);
  part(g, geo.box, mat('#c08a52'), 0, 0.56, -0.1, 0.7, 0.3, 0.5);
  return g;
}

export function createGate(half = 1.1) {
  const g = new THREE.Group();
  for (const x of [-half, half]) {
    part(g, geo.box, mat('#6b4a2e'), x, 0.55, 0, 0.18, 1.1, 0.18);
    part(g, geo.box, mat('#8b6239'), x, 1.14, 0, 0.24, 0.1, 0.24);
  }
  part(g, geo.box, mat('#a0703f'), 0, 1.05, 0, half * 2 + 0.3, 0.1, 0.1);
  // one leaf of the gate, slightly open
  const leaf = part(g, geo.box, mat('#b57a42'), -half * 0.45, 0.72, 0.06, half * 0.9, 0.62, 0.06);
  leaf.rotation.y = 0.35;
  part(g, geo.box, mat('#8b6239'), -half * 0.9, 0.55, 0.2, 0.08, 0.5, 0.08);
  return g;
}

export function createBridge(len = 3) {
  const g = new THREE.Group();
  for (let i = 0; i < Math.ceil(len / 0.6); i++) {
    part(g, geo.box, mat(i % 2 ? '#b57a42' : '#a0703f'), 0, 0.2, -len / 2 + i * 0.6, 1.4, 0.1, 0.54);
  }
  for (const x of [-0.68, 0.68]) {
    part(g, geo.box, mat('#8b6239'), x, 0.6, 0, 0.1, 0.1, len);
    for (let i = 0; i < Math.ceil(len / 1.2); i++) {
      part(g, geo.box, mat('#6b4a2e'), x, 0.42, -len / 2 + i * 1.2, 0.12, 0.44, 0.12);
    }
  }
  return g;
}


// A small rowboat riding the waves off the coast: hull, bench, oar. Bobbing is
// done by the caller, so this stays a plain static group.
export function createRowboat(color = '#b5533c') {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    part(g, geo.box, mat(i % 2 ? color : '#c9533c'), -0.35 + i * 0.35, 0.18, 0, 0.34, 0.34, 2.2);
  }
  part(g, geo.cone, mat(color), 0, 0.22, 1.2, 0.4, 0.6, 0.5).rotation.x = Math.PI / 2;
  part(g, geo.box, mat('#e8d3ae'), 0, 0.36, -0.15, 0.8, 0.08, 0.36);
  part(g, geo.box, mat('#6b4a2e'), 0, 0.4, 0.3, 0.9, 0.06, 0.1);
  beam(g, 0.4, 0.3, -0.6, 0.9, 1.3, -0.4, 0.06, '#c9b48a');
  return g;
}
