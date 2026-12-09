import * as THREE from 'three';

// Floating texts over the world and small particle bursts.

let scene = null;
let camera = null;
let layer = null;

const texts = [];
const parts = [];
const pool = [];
const puffGeo = new THREE.IcosahedronGeometry(0.1, 0);
const tmp = new THREE.Vector3();

const COLORS = {
  leaf: '#6fae3c',
  dust: '#dcc7a0',
  spark: '#ffb347',
  water: '#8fe0cf',
  gold: '#f5c451',
};

export function initFx(sceneRef, cameraRef) {
  scene = sceneRef;
  camera = cameraRef;
  layer = document.getElementById('float');
}

// World point to screen pixels.
export function project(x, y, z) {
  tmp.set(x, y, z).project(camera);
  return {
    x: (tmp.x * 0.5 + 0.5) * window.innerWidth,
    y: (-tmp.y * 0.5 + 0.5) * window.innerHeight,
    visible: tmp.z < 1,
  };
}

export function floatText(pos, text, color = '#ffffff') {
  if (!layer) return;
  const el = document.createElement('div');
  el.className = 'float';
  el.textContent = text;
  el.style.color = color;
  layer.appendChild(el);
  texts.push({ el, x: pos.x, y: pos.y, z: pos.z, life: 0, dur: 1.3 });
}

export function burst(pos, kind = 'dust', n = 8) {
  if (!scene) return;
  for (let i = 0; i < n; i++) {
    const m = pool.pop() || new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial());
    m.material.color.set(COLORS[kind] || COLORS.dust);
    m.visible = true;
    m.position.set(
      pos.x + (Math.random() - 0.5) * 0.6,
      pos.y + Math.random() * 0.5,
      pos.z + (Math.random() - 0.5) * 0.6
    );
    m.scale.setScalar(0.6 + Math.random());
    scene.add(m);
    parts.push({
      m,
      life: 0,
      dur: 0.55 + Math.random() * 0.4,
      vx: (Math.random() - 0.5) * 1.8,
      vy: 1.1 + Math.random() * 1.5,
      vz: (Math.random() - 0.5) * 1.8,
    });
  }
}

export function updateFx(dt) {
  for (let i = texts.length - 1; i >= 0; i--) {
    const t = texts[i];
    t.life += dt;
    const k = t.life / t.dur;
    if (k >= 1) {
      t.el.remove();
      texts.splice(i, 1);
      continue;
    }
    const p = project(t.x, t.y + k * 1.4, t.z);
    t.el.style.transform = `translate(-50%, -50%) translate(${p.x}px, ${p.y}px)`;
    t.el.style.opacity = String(Math.max(0, 1 - k * k));
  }
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life += dt;
    if (p.life >= p.dur) {
      p.m.visible = false;
      pool.push(p.m);
      parts.splice(i, 1);
      continue;
    }
    p.vy -= 6.5 * dt;
    p.m.position.x += p.vx * dt;
    p.m.position.y += p.vy * dt;
    p.m.position.z += p.vz * dt;
    p.m.scale.multiplyScalar(1 - 0.7 * dt);
  }
}

export function clearFx() {
  for (const t of texts) t.el.remove();
  texts.length = 0;
  for (const p of parts) {
    p.m.visible = false;
    pool.push(p.m);
  }
  parts.length = 0;
}
