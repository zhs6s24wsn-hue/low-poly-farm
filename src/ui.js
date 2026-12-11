import { ICONS } from './icons.js';

// One lookup per element, kept for the whole game: the HUD is read every frame
// and getElementById on every call is wasted work.
const elements = new Map();
const $ = (id) => {
  let el = elements.get(id);
  if (el) return el;
  el = document.getElementById(id);
  if (el) elements.set(id, el);
  return el;
};
let toastTimer = 0;
let sheet = null;
let menuTab = 'settings';
let farmTab = 'stock';

// Меню и Ферма открываются на нужной вкладке снаружи.
export function setMenuTab(tab) {
  menuTab = tab;
}

export function setFarmTab(tab) {
  farmTab = tab;
}
let mapData = null;
let mapFocus = null;
let mapBound = false;

export function renderStats(s) {
  $('v-wood').textContent = s.wood;
  $('v-stone').textContent = s.stone;
  $('v-coins').textContent = s.coins;
  $('v-pop').textContent = `${s.pop}/${s.popMax}`;
  $('v-mood').textContent = Math.round(s.mood);
  $('v-energy').textContent = Math.floor(s.energy);
  $('lvl-num').textContent = s.level;
  $('lvl-fill').style.width = `${Math.min(100, (s.xp / s.xpNext) * 100)}%`;
}

export function setWeather(w) {
  const el = $('w-chip');
  if (!el || !w) return;
  el.textContent = `${w.icon} ${w.name}`;
}

export function setClock(minutes) {
  const h = String(Math.floor(minutes / 60)).padStart(2, '0');
  const m = String(Math.floor(minutes % 60)).padStart(2, '0');
  $('v-clock').textContent = `${h}:${m}`;
}

// The quest card: icon, text, progress bar and reward.
export function setQuest(q) {
  const card = $('quest');
  if (!q) {
    card.classList.add('done');
    $('q-ico').innerHTML = ICONS.mood;
    $('q-text').textContent = 'Все задания выполнены';
    $('q-fill').style.width = '100%';
    $('q-reward').innerHTML = '';
    return;
  }
  card.classList.remove('done');
  $('q-ico').innerHTML = ICONS[q.icon] || ICONS.orders;
  $('q-text').textContent = q.text;
  $('q-fill').style.width = `${Math.min(100, (q.value / q.goal) * 100)}%`;
  $('q-reward').innerHTML = `${ICONS.coin}<span>${q.reward}</span>`;
}

export function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 1700);
}

const SHEETS = {
  build: 'build-panel', orders: 'orders', map: 'map', farm: 'farm', menu: 'menu', tasks: 'tasks',
  updates: 'updates', friends: 'friends',
};

// A closing panel slides away for a moment before it is hidden, so switching
// tabs reads as one move instead of a jump cut.
function closeSheet(key, el) {
  if (!el || el.hidden) return;
  el.classList.add('closing');
  setTimeout(() => {
    if (sheet === key) {
      el.classList.remove('closing');
      return;
    }
    el.hidden = true;
    el.classList.remove('closing');
  }, 160);
}

export function showSheet(name) {
  sheet = name;
  for (const [key, id] of Object.entries(SHEETS)) {
    const el = $(id);
    if (key === name) {
      el.hidden = false;
      el.classList.remove('closing');
    } else if (el && !el.hidden) {
      closeSheet(key, el);
    }
  }
  $('info').hidden = true;
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  if (name === 'map') drawMinimap();
}

export function currentSheet() {
  return sheet;
}

export function closeAll() {
  showSheet(null);
}

function rowEl(icon, title, sub, right) {
  const el = document.createElement('div');
  el.className = 'row';
  el.innerHTML = `<span class="ico">${ICONS[icon] || ''}</span>
    <span class="row-text"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span>
    ${right ? `<span class="row-right">${right}</span>` : ''}`;
  return el;
}

function goButton(label, onClick, { disabled = false, danger = false, wide = false } = {}) {
  const btn = document.createElement('button');
  btn.className = 'go' + (danger ? ' danger' : '') + (wide ? ' wide' : '');
  btn.textContent = label;
  btn.disabled = disabled;
  if (onClick) btn.addEventListener('click', onClick);
  return btn;
}

export function openInfo(info) {
  showSheet(null);
  $('info-title').textContent = info.title;
  $('info-badge').textContent = info.badge || '';
  $('info-badge').hidden = !info.badge;
  $('info-lines').innerHTML = info.lines
    .map(([k, v]) => `<div class="kv"><span>${k}</span><b>${v}</b></div>`)
    .join('');
  const box = $('info-actions');
  box.innerHTML = '';
  (info.actions || []).forEach((a) => {
    box.appendChild(goButton(a.label, () => {
      a.onClick();
    }, { disabled: a.enabled === false, danger: a.danger, wide: true }));
  });
  $('info').hidden = false;
}

export function closeInfo() {
  $('info').hidden = true;
}

export function renderTasks(rows, onClaim) {
  const box = $('task-list');
  box.innerHTML = '';
  rows.forEach((t, i) => {
    const note = t.claimed ? 'получено' : t.done ? 'готово — забери награду' : `${t.got} / ${t.goal}`;
    const right = t.claimed ? '<span class="ok">✓</span>' : `${ICONS.coin}${t.reward.coins}`;
    const el = rowEl(t.icon, t.text, note, right);
    if (t.done && !t.claimed) {
      el.appendChild(goButton('Забрать', () => onClaim(i)));
    } else if (!t.done) {
      el.appendChild(goButton(`${t.got}/${t.goal}`, () => {}, { disabled: true }));
    }
    box.appendChild(el);
  });
  if (!rows.length) box.innerHTML = '<p class="muted">Заданий на сегодня нет</p>';
}

// Справочник: культуры, животные и рецепты, без подсказок поверх поля.
export function renderGuide(data) {
  const box = $('guide-body');
  const scroll = box.closest('.sheet-body');
  const top = scroll ? scroll.scrollTop : 0;
  box.innerHTML = '';

  const group = (title, list) => {
    const h = document.createElement('div');
    h.className = 'group-head';
    h.textContent = title;
    box.appendChild(h);
    for (const r of list) {
      const right = r.open ? '' : '<span class="guide-lock">рано</span>';
      const el = rowEl(r.icon, r.name, r.note, right);
      if (!r.open) el.classList.add('locked-row');
      box.appendChild(el);
    }
  };

  const notes = data.notes || [];
  if (notes.length) {
    box.insertAdjacentHTML('beforeend',
      `<p class="muted small">${notes.join(' · ')}</p>`);
  }
  group('Культуры и сбор', data.crops);
  group('Животные и продукция', data.animals);
  group('Переработка и рецепты', data.craft);
  if (scroll) scroll.scrollTop = top;
}

export function renderOrders(rows, onFulfill) {
  const box = $('order-list');
  // A redraw keeps the list's place, so a scrolled order never jumps away.
  const scroll = box.closest('.sheet-body');
  const top = scroll ? scroll.scrollTop : 0;
  box.innerHTML = '';
  if (!rows.length) box.innerHTML = '<p class="muted">Заказов пока нет</p>';
  rows.forEach((r, i) => {
    // A hint row has no order behind it: no coin card and no button, only text.
    const el = rowEl(r.icon, r.text, r.note, r.hint ? '' : `${ICONS.coin}${r.reward}`);
    // the progress turns red when something of the order is missing
    if (!r.can && !r.hint) el.querySelector('.row-text small')?.classList.add('short');
    const tag = document.createElement('span');
    tag.className = 'who';
    tag.textContent = r.who;
    el.querySelector('.row-text').prepend(tag);
    if (r.hint) {
      el.classList.add('hint-row');
      box.appendChild(el);
      return;
    }
    // A row may open a section instead of handing over goods: the guide, a tab.
    if (r.open) {
      el.appendChild(goButton(r.button || 'Открыть', r.open));
      box.appendChild(el);
      return;
    }
    el.appendChild(goButton(r.can ? 'Сдать' : 'Мало', () => onFulfill(r.index ?? i), { disabled: !r.can }));
    box.appendChild(el);
  });
  if (scroll) scroll.scrollTop = top;
}

export function renderMap(data, onZone) {
  mapData = data;
  const box = $('zone-list');
  box.innerHTML = '';
  data.zones.forEach((z) => {
    const el = rowEl(z.open ? 'map' : 'lock', z.name, z.note, z.open ? '<span class="ok">открыто</span>' : z.costText);
    el.appendChild(goButton(z.open ? 'Показать' : 'Расчистить', () => onZone(z.index), { disabled: !z.open && !z.can }));
    box.appendChild(el);
  });
  if (!mapBound) {
    mapBound = true;
    const canvas = $('minimap');
    canvas.addEventListener('click', (e) => {
      if (!mapData || !mapFocus) return;
      const rect = canvas.getBoundingClientRect();
      const px = ((e.clientX - rect.left) / rect.width) * canvas.width;
      const py = ((e.clientY - rect.top) / rect.height) * canvas.height;
      const half = mapData.snapshot.half;
      const k = canvas.width / (half * 2);
      mapFocus(px / k - half, py / k - half);
    });
  }
  drawMinimap();
}

// Draws the island, its zones, the trees, the buildings and the camera target.
function drawMinimap() {
  if (!mapData) return;
  const canvas = $('minimap');
  const ctx = canvas.getContext('2d');
  const s = canvas.width;
  const half = mapData.snapshot.half;
  const k = s / (half * 2);
  const mx = (x) => (x + half) * k;
  const snap = mapData.snapshot;

  ctx.clearRect(0, 0, s, s);
  ctx.fillStyle = '#4fa6bd';
  ctx.fillRect(0, 0, s, s);

  ctx.beginPath();
  ctx.arc(s / 2, s / 2, (half - 9) * k, 0, Math.PI * 2);
  ctx.fillStyle = '#e8cf93';
  ctx.fill();

  for (const z of snap.zones) {
    ctx.beginPath();
    ctx.arc(mx(z.x), mx(z.z), z.r * k, 0, Math.PI * 2);
    ctx.fillStyle = z.open ? '#8fb74a' : '#5d7f3c';
    ctx.fill();
  }

  ctx.fillStyle = '#39602c';
  for (const t of snap.trees) ctx.fillRect(mx(t.x) - 1, mx(t.z) - 1, 2.4, 2.4);
  ctx.fillStyle = '#8a857d';
  for (const t of snap.stones) ctx.fillRect(mx(t.x) - 1, mx(t.z) - 1, 2.2, 2.2);

  for (const b of mapData.buildings) {
    ctx.fillStyle = b.color;
    ctx.fillRect(mx(b.x) - 3, mx(b.z) - 3, 6, 6);
  }

  ctx.beginPath();
  ctx.arc(mx(mapData.target.x), mx(mapData.target.z), 5, 0, Math.PI * 2);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2;
  ctx.stroke();
}

export function setMinimapFocus(fn) {
  mapFocus = fn;
}

export function renderBuild(cats, activeCat, options, selectedId, h) {
  const picked = Boolean(selectedId && h.picked);
  $('build-pick').hidden = picked;
  $('build-act').hidden = !picked;
  $('build-panel').classList.toggle('picked', picked);
  if (picked) $('build-act-name').textContent = h.name || 'Выбери место на карте';

  const chips = $('build-cats');
  chips.innerHTML = '';
  for (const c of cats) {
    const b = document.createElement('button');
    b.className = 'chip' + (c.id === activeCat ? ' on' : '');
    b.textContent = c.name;
    b.addEventListener('click', () => h.onCat(c.id));
    chips.appendChild(b);
  }

  const box = $('build-options');
  box.innerHTML = '';
  if (!options.length) {
    if (h.hint) {
      const p = document.createElement('p');
      p.className = 'hint';
      p.textContent = h.hint;
      box.appendChild(p);
    } else {
      box.innerHTML = '<p class="muted">В этой категории пока пусто</p>';
    }
  }
  for (const o of options) {
    const b = document.createElement('button');
    b.className = 'opt' + (o.id === selectedId ? ' selected' : '') + (o.afford && !o.locked ? '' : ' poor') + (o.locked ? ' locked' : '');
    b.innerHTML = `<span class="ico big">${ICONS[o.icon] || ''}</span>
      <span><b>${o.name}</b><small>${o.costText}</small></span>`;
    b.addEventListener('click', () => h.onPick(o.id));
    box.appendChild(b);
  }

  $('b-rotate').hidden = !h.rotatable;
  $('b-place').disabled = !h.canPlace;
}

export function renderFarm(data, h) {
  const box = $('farm-body');
  // A redraw keeps the panel's place: progress changed, not the page.
  const scroll = box.closest('.sheet-body');
  const top = scroll ? scroll.scrollTop : 0;
  box.innerHTML = '';

  const head = (text) => {
    const el = document.createElement('div');
    el.className = 'group-head';
    el.textContent = text;
    box.appendChild(el);
  };

  // Две вкладки: склад и улучшения, чтобы контент не обрезался снизу.
  const tabs = document.createElement('div');
  tabs.className = 'chips sheet-tabs';
  [['stock', 'Склад'], ['up', 'Улучшения']].forEach(([id, name]) => {
    const b = document.createElement('button');
    b.className = 'chip' + (farmTab === id ? ' on' : '');
    b.textContent = name;
    b.addEventListener('click', () => {
      farmTab = id;
      renderFarm(data, h);
    });
    tabs.appendChild(b);
  });
  box.appendChild(tabs);

  if (farmTab === 'stock') {
    const stats = document.createElement('div');
    stats.className = 'stats-grid';
    data.summary.forEach((s) => {
      const el = document.createElement('div');
      el.className = 'stats-cell';
      el.innerHTML = `<span class="ico">${ICONS[s.icon] || ''}</span><b>${s.value}</b><small>${s.name}</small>`;
      stats.appendChild(el);
    });
    box.appendChild(stats);

    head(`Склад: занято ${data.used} из ${data.capacity}`);
    const bar = document.createElement('div');
    bar.className = 'cap-bar' + (data.used >= data.capacity ? ' full' : '');
    bar.innerHTML = `<i style="width:${Math.min(100, (data.used / data.capacity) * 100)}%"></i>`;
    box.appendChild(bar);

    // what is in the barn comes first, empty slots are grouped below it
    const grid = document.createElement('div');
    grid.className = 'store';
    for (const s of data.store.filter((x) => x.value > 0)) {
      const el = document.createElement('div');
      el.className = 'store-item';
      el.innerHTML = `<span class="ico">${ICONS[s.icon] || ''}</span><b>${s.value}</b><small>${s.name}</small>`;
      grid.appendChild(el);
    }
    box.appendChild(grid);

    const empty = data.store.filter((x) => x.value <= 0);
    if (empty.length) {
      const emptyGrid = document.createElement('div');
      emptyGrid.className = 'store empty';
      for (const s of empty) {
        const el = document.createElement('div');
        el.className = 'store-item';
        el.innerHTML = `<span class="ico">${ICONS[s.icon] || ''}</span><b>0</b><small>${s.name}</small>`;
        emptyGrid.appendChild(el);
      }
      const more = document.createElement('button');
      more.className = 'go ghost wide';
      more.textContent = `Показать пустые: ${empty.length}`;
      more.dataset.toggle = 'off';
      emptyGrid.hidden = true;
      more.addEventListener('click', () => {
        emptyGrid.hidden = !emptyGrid.hidden;
        more.textContent = emptyGrid.hidden ? `Показать пустые: ${empty.length}` : 'Скрыть пустые';
      });
      box.appendChild(more);
      box.appendChild(emptyGrid);
    }
    if (scroll) scroll.scrollTop = top;
    return;
  }

  head('Животные');
  if (!data.animals.length) box.insertAdjacentHTML('beforeend', '<p class="muted">Построй курятник, загон или хлев, чтобы завести животных.</p>');
  data.animals.forEach((a) => {
    const el = rowEl(a.icon, a.name, a.note, a.ready ? '<span class="ok">готово</span>' : '');
    el.appendChild(goButton(a.ready ? 'Собрать' : 'Покормить', () => (a.ready ? h.collect(a.index) : h.feed(a.index)), { disabled: !a.ready && !a.canFeed }));
    box.appendChild(el);
  });

  head('Производство');
  if (!data.craft.length) box.insertAdjacentHTML('beforeend', '<p class="muted">Лесопилка, мельница и пекарня превратят сырьё в товары.</p>');
  data.craft.forEach((c) => {
    const el = rowEl(c.icon, c.name, c.note, c.ready ? '<span class="ok">готово</span>' : '');
    el.appendChild(goButton(c.ready ? 'Забрать' : 'Запустить', () => h.craft(c.index), { disabled: !c.ready && !c.canStart }));
    box.appendChild(el);
  });

  head('Исследования');
  data.research.forEach((r) => {
    const el = document.createElement('div');
    el.className = 'research';
    el.innerHTML = `<span class="r-ico ico">${ICONS[r.icon] || ''}</span>
      <span class="r-body"><b>${r.name}</b><small>${r.note}</small>
      <span class="pips">${r.pips}</span></span>`;
    el.appendChild(goButton(r.level >= r.max ? 'Максимум' : r.costText, () => h.research(r.id), {
      disabled: r.level >= r.max || !r.can,
    }));
    box.appendChild(el);
  });

  head(`Работники: ${data.workers.length}`);
  if (!data.workers.length) {
    box.insertAdjacentHTML('beforeend', '<p class="muted">Построй домик жителя, чтобы нанять работника.</p>');
  }
  data.workers.forEach((w) => {
    const el = rowEl(w.icon, w.name, w.note, '');
    el.appendChild(goButton(w.action, () => h.worker(w.index), { disabled: w.disabled }));
    box.appendChild(el);
  });
  if (scroll) scroll.scrollTop = top;
}

// The player's card at the top of the menu: a Telegram photo, or the first letter
// of the name while there is none (or it fails to load).
function profileCard(p) {
  const el = document.createElement('div');
  el.className = 'profile';
  const avatar = document.createElement('div');
  avatar.className = 'avatar';
  avatar.textContent = (p.name || '?').trim().charAt(0).toUpperCase();
  if (p.photo) {
    const img = new Image();
    img.alt = '';
    img.onload = () => avatar.replaceChildren(img);
    img.src = p.photo;
  }
  const info = document.createElement('div');
  info.className = 'profile-info';
  const name = document.createElement('b');
  name.textContent = p.name;
  const sub = document.createElement('span');
  sub.textContent = p.sub;
  info.append(name, sub);
  el.append(avatar, info);
  return el;
}

// Справочник: культуры, животные и рецепты, строками без обрезки.
function guideSection(box, data) {
  const group = (title, list) => {
    const h = document.createElement('div');
    h.className = 'group-head';
    h.textContent = title;
    box.appendChild(h);
    if (!list.length) {
      box.insertAdjacentHTML('beforeend', '<p class="muted small">Пока нечего показать</p>');
      return;
    }
    for (const r of list) {
      const el = rowEl(r.icon, r.name, r.note, r.open ? '' : '<span class="guide-lock">рано</span>');
      if (!r.open) el.classList.add('locked-row');
      box.appendChild(el);
    }
  };
  group('Культуры и сбор', data.crops);
  group('Животные и продукция', data.animals);
  group('Переработка и рецепты', data.craft);
}

// Обновления: карточка автора и что добавилось или поменялось, версия за версией.
export function renderUpdates(data) {
  const box = $('updates-body');
  box.innerHTML = '';
  const author = data.author || {};
  if (author.tag) {
    const card = document.createElement('div');
    card.className = 'upd-author';
    card.innerHTML = `<span class="ico big">${ICONS.gift}</span>
      <span class="upd-author-text"><b></b><small></small></span>`;
    card.querySelector('b').textContent = 'Поддержать автора';
    card.querySelector('small').textContent = `${author.tag} · звёзды и подарки в профиле`;
    card.appendChild(goButton('Открыть', data.onSupport));
    box.appendChild(card);
  }
  for (const entry of data.changelog || []) {
    const ver = document.createElement('div');
    ver.className = 'upd-ver';
    ver.innerHTML = '<span></span><small></small>';
    ver.querySelector('span').textContent = entry.version || '';
    ver.querySelector('small').textContent = entry.date || '';
    box.appendChild(ver);
    const list = document.createElement('ul');
    list.className = 'upd-list';
    for (const line of entry.lines || []) {
      const li = document.createElement('li');
      li.textContent = line;
      list.appendChild(li);
    }
    box.appendChild(list);
  }
}

export function renderMenu(data, h) {
  const box = $('menu-body');
  box.innerHTML = '';
  if (data.profile) box.appendChild(profileCard(data.profile));

  // Автор и что нового: две строки с кнопками, каждая не меньше 44 px. Они
  // стоят выше вкладок, поэтому видны в меню на любой вкладке.
  const support = rowEl('gift', 'Поддержать автора', data.author ? data.author.tag : '', '');
  support.appendChild(goButton('Звёзды', h.onSupport));
  box.appendChild(support);
  const news = rowEl('news', 'Что нового', data.news || 'список изменений', '');
  news.appendChild(goButton('Открыть', h.onUpdates));
  box.appendChild(news);

  // Три вкладки меню: настройки, прогресс и справочник.
  const tabs = document.createElement('div');
  tabs.className = 'chips menu-tabs';
  [['settings', 'Настройки'], ['progress', 'Прогресс'], ['guide', 'Справочник']].forEach(([id, name]) => {
    const b = document.createElement('button');
    b.className = 'chip' + (menuTab === id ? ' on' : '');
    b.textContent = name;
    b.addEventListener('click', () => {
      menuTab = id;
      renderMenu(data, h);
    });
    tabs.appendChild(b);
  });
  box.appendChild(tabs);

  if (menuTab === 'progress') {
    // headings are built here, because the settings helpers below come later
    const groupHead = (text) => {
      const el = document.createElement('div');
      el.className = 'group-head';
      el.textContent = text;
      box.appendChild(el);
    };
    const health = data.health || { ok: true, problems: [] };
    groupHead('Состояние игры');
    const checkRow = rowEl(health.ok ? 'mood' : 'lock',
      'Игра и данные',
      health.ok ? 'всё в порядке' : `${health.problems.length} проблем(ы)`,
      '');
    checkRow.appendChild(goButton('Проверить', h.onCheck));
    box.appendChild(checkRow);
    if (!health.ok) {
      for (const p of health.problems) {
        box.insertAdjacentHTML('beforeend', `<div class="kv"><span>${p}</span><b>!</b></div>`);
      }
    }
    groupHead('Прогресс фермы');
    [
      ['Уровень фермы', data.level],
      ['Заданий выполнено', data.questsDone],
      ['Заказов сдано', data.ordersDone],
      ['Построек', data.buildings],
      ['Жителей', data.pop],
      ['Счастье', `${Math.round(data.mood)}%`],
    ].forEach(([k, v]) => box.insertAdjacentHTML('beforeend', `<div class="kv"><span>${k}</span><b>${v}</b></div>`));
    // Вехи: награда приходит сама, здесь видно, что уже взято и что впереди.
    groupHead('Вехи');
    for (const m of data.milestones || []) {
      const right = m.done ? '<span class="ok">✓ взято</span>' : `${m.got}/${m.goal}`;
      const el = rowEl(m.icon, m.name, m.done ? 'награда получена' : `веха: ${m.got} из ${m.goal}`, right);
      if (m.done) el.classList.add('done-row');
      box.appendChild(el);
    }
    groupHead('Жесты');
    box.insertAdjacentHTML('beforeend', `<div class="help">
      <div class="kv"><span>Один палец</span><b>двигать карту</b></div>
      <div class="kv"><span>Два пальца</span><b>приблизить / отдалить</b></div>
      <div class="kv"><span>Два пальца по кругу</span><b>повернуть камеру</b></div>
      <div class="kv"><span>Короткий тап</span><b>собрать / открыть</b></div>
    </div>`);
    return;
  }

  if (menuTab === 'guide') {
    guideSection(box, data.guide || { crops: [], animals: [], craft: [] });
    return;
  }

  const head = (text) => {
    const el = document.createElement('div');
    el.className = 'group-head';
    el.textContent = text;
    box.appendChild(el);
  };

  const toggle = (icon, label, on, onClick) => {
    const el = rowEl(icon, label, on ? 'включено' : 'выключено', '');
    const btn = document.createElement('button');
    btn.className = 'switch' + (on ? ' on' : '');
    btn.setAttribute('aria-label', label);
    btn.addEventListener('click', onClick);
    el.appendChild(btn);
    box.appendChild(el);
  };

  head('Настройки');
  toggle('mood', 'Звук', data.settings.sound, h.onSound);
  toggle('clock', 'Смена дня и ночи', data.settings.night, h.onNight);
  toggle('bolt', 'Виброотклик', data.settings.haptics !== false, h.onHaptics);

  const quality = document.createElement('div');
  quality.className = 'quality';
  quality.innerHTML = '<span>Качество графики</span>';
  const chips = document.createElement('div');
  chips.className = 'chips';
  [['auto', 'Авто'], ['medium', 'Среднее'], ['high', 'Высокое']].forEach(([id, name]) => {
    const b = document.createElement('button');
    b.className = 'chip' + (data.settings.quality === id ? ' on' : '');
    b.textContent = name;
    b.addEventListener('click', () => h.onQuality(id));
    chips.appendChild(b);
  });
  quality.appendChild(chips);
  box.appendChild(quality);

  // Сезон на острове: применяется сразу, без перезагрузки страницы.
  head('Сезон на острове');
  const seasonRow = document.createElement('div');
  seasonRow.className = 'chips season-chips';
  const SEASONS = [
    ['🌸 Весна', 'весна'],
    ['☀️ Лето', 'лето'],
    ['🍂 Осень', 'осень'],
    ['❄️ Зима', 'зима'],
  ];
  SEASONS.forEach(([label], index) => {
    const b = document.createElement('button');
    b.className = 'chip' + (data.season === index ? ' on' : '');
    b.textContent = label;
    b.addEventListener('click', () => h.onSeason(index));
    seasonRow.appendChild(b);
  });
  box.appendChild(seasonRow);

  // Справочник живёт во вкладке меню, а не отдельной панелью над картой.
  head('Сохранение');
  box.appendChild(goButton('Сохранить игру', h.onSave, { wide: true }));
  box.appendChild(goButton('Сбросить прогресс', h.onReset, { wide: true, danger: true }));
  const build = document.createElement('div');
  build.className = 'build-ver';
  build.textContent = `Сборка ${data.version || '—'}`;
  box.appendChild(build);
}

export function bindTabs(map) {
  document.querySelectorAll('#tabs button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const fn = map[btn.dataset.tab];
      if (fn) fn();
    });
  });
}

export function setPlaceEnabled(on) {
  const btn = $('b-place');
  if (btn) btn.disabled = !on;
}

export function bindBuildControls(h) {
  $('b-rotate').addEventListener('click', h.onRotate);
  $('b-place').addEventListener('click', h.onPlace);
  $('b-cancel').addEventListener('click', h.onCancel);
}

export function bindClose(fn) {
  document.querySelectorAll('[data-close]').forEach((el) => el.addEventListener('click', fn));
}

export function bindQuestClick(fn) {
  $('quest').addEventListener('click', fn);
}
