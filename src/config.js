// Game data: resources, crops, buildings with their levels, animals, recipes, quests.

export const RES = {
  wood: { name: 'дерево', icon: 'wood' },
  stone: { name: 'камень', icon: 'stone' },
  planks: { name: 'доски', icon: 'planks' },
  wheat: { name: 'пшеница', icon: 'wheat' },
  carrot: { name: 'морковь', icon: 'carrot' },
  pumpkin: { name: 'тыква', icon: 'pumpkin' },
  egg: { name: 'яйца', icon: 'egg' },
  milk: { name: 'молоко', icon: 'milk' },
  wool: { name: 'шерсть', icon: 'wool' },
  corn: { name: 'кукуруза', icon: 'corn' },
  honey: { name: 'мёд', icon: 'honey' },
  cheese: { name: 'сыр', icon: 'cheese' },
  cloth: { name: 'ткань', icon: 'cloth' },
  fish: { name: 'рыба', icon: 'fish' },
  flour: { name: 'мука', icon: 'flour' },
  bread: { name: 'хлеб', icon: 'bread' },
  furniture: { name: 'мебель', icon: 'furniture' },
  coins: { name: 'монеты', icon: 'coin' },
};

// Everything except coins takes warehouse space.
export const STORE_KEYS = Object.keys(RES).filter((k) => k !== 'coins');

// Откуда берётся каждый товар: короткая подсказка в заказе, когда его не
// хватает, чтобы игрок не искал ответ по всему меню.
export const RES_SOURCE = {
  wood: 'руби деревья: тап по дереву',
  stone: 'камни и валуны на острове',
  planks: 'лесопилка: дерево → доски',
  wheat: 'грядка пшеницы',
  carrot: 'грядка моркови',
  pumpkin: 'грядка тыквы',
  corn: 'грядка кукурузы',
  egg: 'курятник: покорми и забери',
  milk: 'хлев: покорми и забери',
  wool: 'загон: покорми и забери',
  honey: 'пасека',
  cheese: 'сыроварня: молоко → сыр',
  cloth: 'ткацкая: шерсть → ткань',
  fish: 'рыбацкий пирс',
  flour: 'мельница: пшеница → мука',
  bread: 'пекарня: мука и яйца → хлеб',
  furniture: 'мастерская: доски и камень → мебель',
  coins: 'заказы, находки и продажа лишнего',
};

export const CROPS = {
  wheat: { name: 'Пшеница', icon: 'wheat', leaf: '#cbb854', ripe: '#e6c25a', grow: 22 },
  carrot: { name: 'Морковь', icon: 'carrot', leaf: '#7fb24a', ripe: '#f0922c', grow: 15 },
  pumpkin: { name: 'Тыква', icon: 'pumpkin', leaf: '#6fae3c', ripe: '#ef8a2c', grow: 34 },
  corn: { name: 'Кукуруза', icon: 'corn', leaf: '#8fbf4a', ripe: '#f2c33a', grow: 26 },
};

export const CATS = [
  { id: 'farm', name: 'Фермерство' },
  { id: 'animals', name: 'Животные' },
  { id: 'craft', name: 'Производство' },
  { id: 'home', name: 'Жильё' },
  { id: 'decor', name: 'Декор' },
  { id: 'yard', name: 'Участок' },
];

// Every building has up to three levels. levels[0] is the cost of building it;
// levels[1] and levels[2] are the costs of the upgrades. Level effects are read
// from the entry of the current level.
export const BUILD = {
  plot_wheat: {
    cat: 'farm', name: 'Грядка пшеницы', icon: 'wheat', crop: 'wheat', r: 1.5, max: 10,
    levels: [
      { cost: { wood: 12 }, yield: 4, grow: 22 },
      { cost: { wood: 20, coins: 15 }, yield: 6, grow: 19 },
      { cost: { wood: 30, planks: 4, coins: 30 }, yield: 8, grow: 16 },
    ],
  },
  plot_carrot: {
    cat: 'farm', name: 'Грядка моркови', icon: 'carrot', crop: 'carrot', r: 1.5, max: 10,
    levels: [
      { cost: { wood: 10 }, yield: 3, grow: 15 },
      { cost: { wood: 18, coins: 15 }, yield: 5, grow: 13 },
      { cost: { wood: 28, planks: 4, coins: 30 }, yield: 7, grow: 11 },
    ],
  },
  plot_pumpkin: {
    cat: 'farm', name: 'Грядка тыквы', icon: 'pumpkin', crop: 'pumpkin', r: 1.5, max: 8,
    levels: [
      { cost: { wood: 16 }, yield: 2, grow: 34 },
      { cost: { wood: 26, coins: 20 }, yield: 3, grow: 29 },
      { cost: { wood: 36, planks: 6, coins: 40 }, yield: 4, grow: 24 },
    ],
  },
  greenhouse: {
    cat: 'farm', name: 'Теплица', icon: 'greenhouse', r: 2.0, max: 1,
    levels: [
      { cost: { wood: 80, planks: 10, coins: 40 }, bonus: 0.2 },
      { cost: { planks: 20, coins: 80 }, bonus: 0.35 },
      { cost: { planks: 30, stone: 25, coins: 150 }, bonus: 0.5 },
    ],
  },
  coop: {
    cat: 'animals', name: 'Курятник', icon: 'coop', r: 1.6, max: 2, animal: 'chicken',
    levels: [
      { cost: { wood: 40, coins: 20 }, cap: 3, time: 18 },
      { cost: { wood: 60, planks: 8, coins: 50 }, cap: 4, time: 15 },
      { cost: { planks: 12, coins: 90 }, cap: 6, time: 12 },
    ],
  },
  pen: {
    cat: 'animals', name: 'Загон', icon: 'pen', r: 1.8, max: 2, animal: 'sheep',
    levels: [
      { cost: { wood: 45, stone: 15 }, cap: 2, time: 26 },
      { cost: { wood: 65, planks: 8, coins: 60 }, cap: 3, time: 22 },
      { cost: { planks: 14, stone: 15, coins: 100 }, cap: 4, time: 18 },
    ],
  },
  barn: {
    cat: 'animals', name: 'Хлев', icon: 'barn', r: 2.0, max: 1, animal: 'cow',
    levels: [
      { cost: { wood: 70, stone: 30 }, cap: 1, time: 32 },
      { cost: { wood: 100, planks: 14, coins: 90 }, cap: 2, time: 27 },
      { cost: { planks: 24, stone: 30, coins: 160 }, cap: 3, time: 22 },
    ],
  },
  sawmill: {
    cat: 'craft', name: 'Лесопилка', icon: 'sawmill', r: 1.7, max: 1, craft: 'sawmill',
    levels: [
      { cost: { wood: 50, stone: 20 }, time: 18, out: 2 },
      { cost: { wood: 80, planks: 10 }, time: 14, out: 3 },
      { cost: { planks: 20, stone: 25, coins: 60 }, time: 10, out: 4 },
    ],
  },
  quarry: {
    cat: 'craft', name: 'Каменоломня', icon: 'quarry', r: 1.7, max: 1, craft: 'quarry',
    levels: [
      { cost: { wood: 55, stone: 25 }, time: 22, out: 2 },
      { cost: { wood: 85, planks: 12 }, time: 17, out: 3 },
      { cost: { planks: 22, stone: 30, coins: 70 }, time: 13, out: 4 },
    ],
  },
  mill: {
    cat: 'craft', name: 'Мельница', icon: 'mill', r: 1.7, max: 1, craft: 'mill',
    levels: [
      { cost: { wood: 60, stone: 20 }, time: 20, out: 2 },
      { cost: { wood: 90, planks: 12, coins: 60 }, time: 16, out: 3 },
      { cost: { planks: 24, stone: 20, coins: 110 }, time: 12, out: 4 },
    ],
  },
  bakery: {
    cat: 'craft', name: 'Пекарня', icon: 'bakery', r: 1.7, max: 1, craft: 'bakery',
    levels: [
      { cost: { wood: 70, stone: 25 }, time: 28, out: 2 },
      { cost: { wood: 100, planks: 14, coins: 70 }, time: 23, out: 3 },
      { cost: { planks: 26, stone: 25, coins: 120 }, time: 18, out: 4 },
    ],
  },
  workshop: {
    cat: 'craft', name: 'Мастерская', icon: 'workshop', r: 1.7, max: 1, craft: 'workshop',
    levels: [
      { cost: { wood: 80, planks: 10 }, time: 30, out: 1 },
      { cost: { planks: 18, stone: 20, coins: 80 }, time: 25, out: 2 },
      { cost: { planks: 30, stone: 40, coins: 140 }, time: 20, out: 3 },
    ],
  },
  well: {
    cat: 'farm', name: 'Колодец', icon: 'well', r: 1.2, max: 2, growth: true,
    levels: [
      { cost: { wood: 30, stone: 15 }, bonus: 0.15 },
      { cost: { wood: 45, planks: 6, coins: 30 }, bonus: 0.25 },
      { cost: { planks: 12, stone: 20, coins: 60 }, bonus: 0.35 },
    ],
  },
  plot_corn: {
    cat: 'farm', name: 'Грядка кукурузы', icon: 'corn', crop: 'corn', r: 1.5, max: 8,
    levels: [
      { cost: { wood: 14 }, yield: 3, grow: 26 },
      { cost: { wood: 22, coins: 18 }, yield: 5, grow: 22 },
      { cost: { wood: 32, planks: 5, coins: 35 }, yield: 7, grow: 18 },
    ],
  },
  apiary: {
    cat: 'animals', name: 'Пасека', icon: 'honey', r: 1.6, max: 2, craft: 'apiary',
    levels: [
      { cost: { wood: 50, coins: 30 }, time: 30, out: 1 },
      { cost: { wood: 70, planks: 10, coins: 70 }, time: 24, out: 2 },
      { cost: { planks: 16, coins: 120 }, time: 18, out: 3 },
    ],
  },
  dairy: {
    cat: 'craft', name: 'Сыроварня', icon: 'cheese', r: 1.8, max: 1, craft: 'dairy',
    levels: [
      { cost: { wood: 80, stone: 30 }, time: 28, out: 1 },
      { cost: { wood: 110, planks: 14, coins: 90 }, time: 22, out: 2 },
      { cost: { planks: 24, stone: 25, coins: 160 }, time: 17, out: 3 },
    ],
  },
  weaver: {
    cat: 'craft', name: 'Ткацкая', icon: 'cloth', r: 1.8, max: 1, craft: 'weaver',
    levels: [
      { cost: { wood: 85, stone: 25 }, time: 30, out: 1 },
      { cost: { wood: 120, planks: 16, coins: 90 }, time: 24, out: 2 },
      { cost: { planks: 26, stone: 20, coins: 170 }, time: 18, out: 3 },
    ],
  },
  fishpier: {
    cat: 'craft', name: 'Рыбацкий пирс', icon: 'fish', r: 2.2, max: 1, craft: 'fishpier',
    levels: [
      { cost: { wood: 70, coins: 40 }, time: 26, out: 2 },
      { cost: { wood: 100, planks: 14, coins: 90 }, time: 20, out: 3 },
      { cost: { planks: 24, coins: 160 }, time: 15, out: 4 },
    ],
  },
  market: {
    cat: 'craft', name: 'Рынок', icon: 'coin', r: 1.8, max: 1,
    levels: [
      { cost: { wood: 60, coins: 40 }, cut: 0.5 },
      { cost: { wood: 90, planks: 12, coins: 90 }, cut: 0.6 },
      { cost: { planks: 20, stone: 20, coins: 160 }, cut: 0.7 },
    ],
  },
  storage: {
    cat: 'craft', name: 'Склад', icon: 'storage', r: 1.7, max: 3,
    levels: [
      { cost: { wood: 45 }, cap: 150 },
      { cost: { wood: 70, planks: 10 }, cap: 220 },
      { cost: { planks: 20, coins: 60 }, cap: 300 },
    ],
  },
  cottage: {
    cat: 'home', name: 'Домик жителя', icon: 'cottage', r: 1.6, max: 3,
    levels: [
      { cost: { wood: 60, coins: 40 }, res: 1, mood: 2 },
      { cost: { wood: 90, planks: 12, coins: 80 }, res: 2, mood: 3 },
      { cost: { planks: 20, stone: 25, coins: 150 }, res: 3, mood: 4 },
    ],
  },
  plaza: {
    cat: 'home', name: 'Площадь', icon: 'plaza', r: 2.0, max: 1,
    levels: [
      { cost: { wood: 40, stone: 30 }, mood: 8 },
      { cost: { stone: 75 }, mood: 12 },
      { cost: { stone: 50, coins: 100 }, mood: 16 },
    ],
  },
  fence: { cat: 'decor', name: 'Забор', icon: 'fence', r: 0.8, max: 200, levels: [{ cost: { wood: 2 } }] },
  campfire: { cat: 'decor', name: 'Костёр', icon: 'campfire', r: 0.9, max: 3, levels: [{ cost: { wood: 12, stone: 4 } }] },
  lantern: {
    cat: 'decor', name: 'Фонарь', icon: 'lantern', r: 0.5, max: 20, light: true,    levels: [
      { cost: { wood: 8, coins: 5 }, mood: 1 },
      { cost: { wood: 12, planks: 2, coins: 12 }, mood: 2 },
      { cost: { planks: 4, coins: 25 }, mood: 3 },
    ],
  },
  flowerpot: {
    cat: 'decor', name: 'Кашпо', icon: 'flowerpot', r: 0.5, max: 20,
    levels: [
      { cost: { wood: 5, coins: 3 }, mood: 1 },
      { cost: { wood: 8, coins: 10 }, mood: 2 },
      { cost: { planks: 3, coins: 20 }, mood: 3 },
    ],
  },
  bench: {
    cat: 'decor', name: 'Скамья', icon: 'bench', r: 0.7, max: 10,
    levels: [
      { cost: { wood: 10 }, mood: 1 },
      { cost: { wood: 16, coins: 12 }, mood: 2 },
      { cost: { planks: 4, coins: 24 }, mood: 3 },
    ],
  },
  scarecrow: {
    cat: 'decor', name: 'Пугало', icon: 'scarecrow', r: 0.6, max: 6,
    levels: [
      { cost: { wood: 12 }, mood: 1 },
      { cost: { wood: 18, coins: 10 }, mood: 2 },
      { cost: { planks: 4, coins: 20 }, mood: 3 },
    ],
  },
  dock: {
    cat: 'decor', name: 'Причал', icon: 'dock', r: 2.4, max: 1,
    levels: [
      { cost: { wood: 40, coins: 20 }, mood: 4 },
      { cost: { wood: 60, planks: 10, coins: 40 }, mood: 6 },
      { cost: { planks: 16, stone: 15, coins: 80 }, mood: 8 },
    ],
  },
  haybale: {
    cat: 'decor', name: 'Сноп', icon: 'haybale', r: 0.7, max: 12,
    levels: [
      { cost: { wood: 6 }, mood: 1 },
      { cost: { wood: 10, coins: 8 }, mood: 2 },
      { cost: { planks: 3, coins: 16 }, mood: 3 },
    ],
  },
};

// Animals are bought, never given: each one needs a farm level and its own home.
export const ANIMALS = {
  chicken: { name: 'Курица', icon: 'egg', product: 'egg', home: 'coop', cost: 25, amount: 2, level: 1 },
  sheep: { name: 'Овца', icon: 'wool', product: 'wool', home: 'pen', cost: 45, amount: 1, level: 2 },
  cow: { name: 'Корова', icon: 'milk', product: 'milk', home: 'barn', cost: 70, amount: 1, level: 4 },
};

export const CRAFT = {
  sawmill: { name: 'Лесопилка', icon: 'sawmill', verb: 'Пилить', inputs: { wood: 4 }, outputs: { planks: 1 } },
  quarry: { name: 'Каменоломня', icon: 'quarry', verb: 'Добыть', inputs: { wood: 4 }, outputs: { stone: 4 } },
  mill: { name: 'Мельница', icon: 'mill', verb: 'Молоть', inputs: { wheat: 4 }, outputs: { flour: 1 } },
  bakery: { name: 'Пекарня', icon: 'bakery', verb: 'Печь', inputs: { flour: 3, egg: 2 }, outputs: { bread: 1 } },
  workshop: { name: 'Мастерская', icon: 'workshop', verb: 'Собирать', inputs: { planks: 3, stone: 5 }, outputs: { furniture: 1 } },
  apiary: { name: 'Пасека', icon: 'honey', verb: 'Собрать мёд', inputs: {}, outputs: { honey: 1 } },
  dairy: { name: 'Сыроварня', icon: 'cheese', verb: 'Варить сыр', inputs: { milk: 3 }, outputs: { cheese: 1 } },
  weaver: { name: 'Ткацкая', icon: 'cloth', verb: 'Ткать', inputs: { wool: 3 }, outputs: { cloth: 1 } },
  fishpier: { name: 'Рыбацкий пирс', icon: 'fish', verb: 'Отправить лодку', inputs: { wheat: 2 }, outputs: { fish: 2 } },
};

// What one unit of a good is worth in coins when an order asks for it.
export const ITEM_VALUE = {
  wood: 1, stone: 2, planks: 4, wheat: 2, carrot: 2, pumpkin: 4, corn: 3,
  egg: 5, milk: 6, wool: 5, honey: 8, cheese: 10, cloth: 11, fish: 7, flour: 7, bread: 10, furniture: 16,
};

export const HOUSE_NAMES = ['', 'Палатка', 'Две палатки', 'Домик', 'Большой дом'];
export const HOUSE_COST = [null, { wood: 120 }, { wood: 250, stone: 80 }, { wood: 400, planks: 40, coins: 150 }];

// The quest chain. Each quest shows its progress and pays coins and experience.
const count = (s, prefix) => s.buildings.filter((b) => b.id.startsWith(prefix)).length;
const countLevel = (s, prefix, level) => s.buildings.filter((b) => b.id.startsWith(prefix) && b.level >= level).length;

export const QUESTS = [
  { icon: 'wood', text: 'Расчисти 3 дерева', goal: 9, value: (s) => s.stats.wood, reward: { coins: 30, xp: 30 } },
  { icon: 'carrot', text: 'Собери 6 моркови', goal: 6, value: (s) => s.stats.carrot, reward: { coins: 40, xp: 35 } },
  { icon: 'build', text: 'Построй курятник', goal: 1, value: (s) => count(s, 'coop'), reward: { coins: 50, xp: 40 } },
  { icon: 'egg', text: 'Собери 3 яйца', goal: 3, value: (s) => s.stats.egg, reward: { coins: 60, xp: 45 } },
  { icon: 'pen', text: 'Построй загон для скота', goal: 1, value: (s) => count(s, 'pen'), reward: { coins: 70, xp: 50 } },
  { icon: 'mill', text: 'Построй мельницу', goal: 1, value: (s) => count(s, 'mill'), reward: { coins: 80, xp: 55 } },
  { icon: 'flour', text: 'Смели 2 муки', goal: 2, value: (s) => s.stats.flour, reward: { coins: 90, xp: 60 } },
  { icon: 'orders', text: 'Сдай 2 заказа', goal: 2, value: (s) => s.stats.ordersDone, reward: { coins: 110, xp: 70 } },
  { icon: 'lock', text: 'Расширь ферму: открой зону', goal: 1, value: (s) => s.zonesOpen - 1, reward: { coins: 130, xp: 80 } },
  { icon: 'pop', text: 'Заведи 4 животных', goal: 4, value: (s) => s.animals.length, reward: { coins: 140, xp: 80 } },
  { icon: 'sawmill', text: 'Построй лесопилку', goal: 1, value: (s) => count(s, 'sawmill'), reward: { coins: 150, xp: 90 } },
  { icon: 'honey', text: 'Построй пасеку', goal: 1, value: (s) => count(s, 'apiary'), reward: { coins: 160, xp: 95 } },
  { icon: 'cheese', text: 'Свари сыр', goal: 1, value: (s) => s.stats.cheese, reward: { coins: 180, xp: 100 } },
  { icon: 'cloth', text: 'Сотки ткань', goal: 1, value: (s) => s.stats.cloth, reward: { coins: 190, xp: 110 } },
  { icon: 'fish', text: 'Привези 2 рыбы', goal: 2, value: (s) => s.stats.fish, reward: { coins: 200, xp: 110 } },
  { icon: 'build', text: 'Улучши дом до 3 уровня', goal: 1, value: (s) => (s.house >= 3 ? 1 : 0), reward: { coins: 220, xp: 120 } },
  { icon: 'orders', text: 'Сдай 6 заказов', goal: 6, value: (s) => s.stats.ordersDone, reward: { coins: 260, xp: 140 } },
  { icon: 'map', text: 'Открой 3 зоны острова', goal: 3, value: (s) => s.zonesOpen - 1, reward: { coins: 300, xp: 160 } },
  { icon: 'build', text: 'Прокачай 3 постройки до 3 уровня', goal: 3, value: (s) => countLevel(s, '', 3), reward: { coins: 340, xp: 180 } },
  { icon: 'mood', text: 'Подними счастье до 85', goal: 85, value: (s) => Math.round(s.mood), reward: { coins: 420, xp: 220 } },
];

// Вехи фермы: первая цель каждого дела и награда за неё. Игра проверяет их в
// общем тике, а список живёт во вкладке «Прогресс» меню, без панелей над картой.
export const MILESTONES = [
  { id: 'wood50', name: 'Первая поленница', icon: 'wood', goal: 50, reward: { coins: 40, xp: 20 }, value: (s) => s.stats.wood },
  { id: 'orders5', name: 'Пять заказов', icon: 'orders', goal: 5, reward: { coins: 60, xp: 30 }, value: (s) => s.stats.ordersDone },
  { id: 'build10', name: 'Десять построек', icon: 'build', goal: 10, reward: { coins: 80, xp: 40 }, value: (s) => s.buildings.length },
  { id: 'crops20', name: 'Урожай с полей', icon: 'wheat', goal: 20, reward: { coins: 70, xp: 30 }, value: (s) => s.stats.wheat + s.stats.carrot + s.stats.pumpkin + s.stats.corn },
  { id: 'zones2', name: 'Второй участок', icon: 'map', goal: 2, reward: { coins: 90, xp: 40 }, value: (s) => s.zonesOpen },
  { id: 'craft10', name: 'Своё производство', icon: 'sawmill', goal: 10, reward: { coins: 100, xp: 50 }, value: (s) => s.stats.planks + s.stats.flour + s.stats.bread + s.stats.cheese + s.stats.cloth },
  { id: 'ships3', name: 'Морская торговля', icon: 'dock', goal: 3, reward: { coins: 120, xp: 60 }, value: (s) => s.stats.ships || 0 },
  { id: 'animals6', name: 'Целый двор', icon: 'pop', goal: 6, reward: { coins: 130, xp: 60 }, value: (s) => s.animals.length },
];

// Farm level: experience needed for the next level. Deliberately slow.
export function xpForLevel(level) {
  return 200 + level * 180 + level * level * 120;
}

// The research tree, shown in the farm sheet. Three levels of each.
export const RESEARCH = [
  {
    id: 'tools', name: 'Инструменты', icon: 'build', max: 3,
    note: ['энергия на сбор −15%', 'энергия на сбор −30%', 'энергия на сбор −45%'],
    costs: [
      { coins: 150, planks: 8 },
      { coins: 300, planks: 18, stone: 15 },
      { coins: 600, planks: 30, stone: 35 },
    ],
  },
  {
    id: 'barn', name: 'Амбар', icon: 'storage', max: 3,
    note: ['склад +150', 'склад +300', 'склад +500'],
    costs: [
      { coins: 180, wood: 120 },
      { coins: 360, planks: 20 },
      { coins: 700, planks: 36, stone: 30 },
    ],
  },
  {
    id: 'seeds', name: 'Селекция семян', icon: 'wheat', max: 3,
    note: ['урожай +8%', 'урожай +16%', 'урожай +25%'],
    costs: [
      { coins: 160, wheat: 20 },
      { coins: 340, carrot: 30 },
      { coins: 680, pumpkin: 24 },
    ],
  },
];

// How much the warehouse holds before research and storage upgrades.
export const BARN_CAP = [150, 300, 500];

// Which farm level opens each blueprint.
export const UNLOCK = {
  plot_wheat: 1, plot_carrot: 1, well: 1, storage: 1, sawmill: 1,
  coop: 1, cottage: 1, dock: 1, lantern: 1, flowerpot: 1, bench: 1, scarecrow: 1, haybale: 1,
  plot_pumpkin: 2, plot_corn: 2, pen: 2, quarry: 2, market: 1,
  mill: 3, apiary: 3, fishpier: 3, plaza: 3,
  bakery: 4, workshop: 4, dairy: 4, weaver: 4, barn: 4,
};

export const WORK_ROLES = {
  farmer: { name: 'Фермер', icon: 'carrot', building: 'plot', cost: { coins: 80 } },
  lumberjack: { name: 'Лесоруб', icon: 'wood', building: 'sawmill', cost: { coins: 100 } },
  miner: { name: 'Шахтёр', icon: 'stone', building: 'quarry', cost: { coins: 120 } },
  baker: { name: 'Пекарь', icon: 'bread', building: 'bakery', cost: { coins: 140 } },
};

// Seasons: the island turns through the year. Each one lasts SEASON_SECONDS of
// play and recolours the ground, the trees and the meadow in src/world.js.
export const SEASON_SECONDS = 300;
export const SEASONS = [
  { id: 'spring', name: 'Весна', icon: '🌸' },
  { id: 'summer', name: 'Лето', icon: '☀️' },
  { id: 'autumn', name: 'Осень', icon: '🍂' },
  { id: 'winter', name: 'Зима', icon: '❄️' },
];

// Which weather each season brings, as shares of the weather roll. Winter never
// rains and summer never snows, so a season looks and feels like itself.
export const SEASON_WEATHER = {
  spring: { rain: 0.3, clear: 0.3, sun: 0.25, fog: 0.15 },
  summer: { sun: 0.45, clear: 0.35, rain: 0.15, fog: 0.05 },
  autumn: { rain: 0.4, fog: 0.25, clear: 0.25, sun: 0.1 },
  winter: { snow: 0.55, fog: 0.2, clear: 0.15, sun: 0.1 },
};


// Order board: how many orders are open at once and how often they can be redrawn.
export const ORDER_SLOTS = 5;
export const ORDER_REFRESH_SEC = 300;

// The daily bonus for coming back, and the base seeds that never run out.
export const DAILY_BONUS = { coins: 40, xp: 30, energy: 30 };
export const FREE_SEEDS = 2;

// Technical works: one flag turns the whole game into a maintenance screen.
export const MAINTENANCE_MODE = false;
export const MAINTENANCE_MESSAGE =
  'Сейчас идут технические работы. Обновляем остров и добавляем новые механики. Зайдите чуть позже!';


// Build version, shown in the menu so testers know what they run.
export const VERSION = 'v0.5.1';

// Кто сделал ферму: профиль, куда игрок может отправить звёзды или подарок.
export const AUTHOR = {
  name: 'Егор',
  tag: '@Egor2727',
  link: 'https://t.me/Egor2727',
};

// Что добавилось и что поменялось, новые версии сверху. Строки короткие: их
// читают с телефона, и каждая говорит об одном деле.
export const CHANGELOG = [
  {
    version: 'v0.5.1',
    date: 'декабрь 2026',
    lines: [
      'Заказы и корабли просят только то, что ферма уже может дать',
      'Подсказка «где взять» прямо в заказе, когда товара не хватает',
      'Строка «Что дальше» и кнопка «Справочник» в «Заказах»',
      'Сдача заказа: сначала проверка, потом списание, потом награда',
    ],
  },
  {
    version: 'v0.5.0',
    date: 'декабрь 2026',
    lines: [
      'Морские поставки: корабль у причала привозит заказ подороже',
      'Чем выше уровень причала, тем больше платит корабль',
      'Подсказка в «Заказах», если причала ещё нет',
      'Вехи фермы: за первую поленницу, заказы и участки дают монеты',
      'На берегу и на поляне иногда находят ящик с монетами и товаром',
    ],
  },
  {
    version: 'v0.4.1',
    date: 'декабрь 2026',
    lines: [
      'Один вид камня: «тёсаного камня» больше нет, везде обычный камень',
      'Камней на острове больше: искать их стало проще',
      'Каменоломня теперь добывает камень, ей нужно только дерево',
      'Старый запас тёсаного камня перешёл в обычный камень',
    ],
  },
  {
    version: 'v0.4.0',
    date: 'декабрь 2026',
    lines: [
      'Берег: влажная полоса песка и галька у самой воды',
      'Луг: низкие кочки травы и мягкие переходы у кромки',
      'Амбар и склад стоят на каменном цоколе',
      'У амбара ящики и бочка, у склада бочки и поленница',
    ],
  },
  {
    version: 'v0.3.0',
    date: 'декабрь 2026',
    lines: [
      'Тропинки убраны: дорожки больше не рисуются поверх земли',
      'Новый луг: густая трава пучками, цветы, клевер и мягкая земля',
      'Деревья стали выше и объёмнее, у ели три яруса кроны',
      'Море глубокое: бирюза у берега, синий в глубине и пена у кромки',
      'Крыши, окна и цоколь построек читаются отчётливее',
      'Животные объёмнее и ходят, покачиваясь, а не скользят',
      'Склад больше не съедает дерево, камень и доски',
      'Срубленное дерево возвращается, рядом вырастает саженец',
      'Кнопки «Поддержать автора» и «Что нового» в меню',
    ],
  },
  {
    version: 'v0.2.0',
    date: 'осень 2026',
    lines: [
      'День и ночь, погода и сезоны: весна, лето, осень, зима',
      'Смена сезона в меню, сезон держится после перезапуска',
      'Заказы, задания дня, исследования и жители',
      'Сохранение прогресса и жизнь фермы, пока игрока нет',
    ],
  },
  {
    version: 'v0.1.0',
    date: 'лето 2026',
    lines: [
      'Первая ферма на острове: дом, грядки, животные и постройки',
      'Сбор дерева, камня и урожая, крафт и рынок',
      'Открытие участков карты и первый урожай',
    ],
  },
];

// Offline time counts up to eight hours: a long absence cannot break balance.
export const OFFLINE_MAX_SEC = 8 * 3600;


// Склонения названий: [одна штука, две, пять]. Так в заказах пишется
// «1 доска», «2 доски», «5 досок», «3 яйца», «5 пшеницы».
export const RES_FORMS = {
  wood: ['дерево', 'дерева', 'деревьев'],
  stone: ['камень', 'камня', 'камней'],
  planks: ['доска', 'доски', 'досок'],
  wheat: ['пшеница', 'пшеницы', 'пшеницы'],
  carrot: ['морковь', 'моркови', 'моркови'],
  pumpkin: ['тыква', 'тыквы', 'тыкв'],
  egg: ['яйцо', 'яйца', 'яиц'],
  milk: ['молоко', 'молока', 'молока'],
  wool: ['шерсть', 'шерсти', 'шерсти'],
  corn: ['кукуруза', 'кукурузы', 'кукуруз'],
  honey: ['мёд', 'мёда', 'мёда'],
  cheese: ['сыр', 'сыра', 'сыров'],
  cloth: ['ткань', 'ткани', 'тканей'],
  fish: ['рыба', 'рыбы', 'рыб'],
  flour: ['мука', 'муки', 'муки'],
  bread: ['хлеб', 'хлеба', 'хлебов'],
  furniture: ['мебель', 'мебели', 'мебели'],
  coins: ['монета', 'монеты', 'монет'],
};

// Название ресурса в нужной форме по числу.
export function resName(key, n = 1) {
  const f = RES_FORMS[key] || [RES[key] ? RES[key].name : key, RES[key] ? RES[key].name : key, RES[key] ? RES[key].name : key];
  const ten = n % 100;
  const one = n % 10;
  if (ten >= 11 && ten <= 14) return f[2];
  if (one === 1) return f[0];
  if (one >= 2 && one <= 4) return f[1];
  return f[2];
}
