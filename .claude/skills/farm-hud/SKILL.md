---
name: farm-hud
description: Use when changing the interface — HUD, sheets, panels, buttons, toasts, minimap or touch controls — in index.html, src/ui.js, src/icons.js or styles/main.css.
---

# Интерфейс: HTML поверх канваса

HUD не рисуется в canvas. Разметка — `index.html`, поведение — `src/ui.js`, вид — `styles/main.css`, иконки — `src/icons.js`.

## Как устроено
- `ui.js` отдаёт наружу `renderStats`, `setWeather`, `setClock`, `setQuest`, `toast`, `showSheet(name)` / `currentSheet()`, `setMinimapFocus`, `bindQuestClick`, `fillIcons`.
- Шторки перечислены в `SHEETS` (`build`, `orders`, `map`, `farm`, `menu`): у каждой свой `id` в HTML, показ через `hidden`, вкладки — `#tabs button[data-tab]`. Новая панель — запись в `SHEETS`, секция в `index.html` и функция отрисовки в `game.js` (`renderBuildSheet`, `renderOrdersSheet`, …).
- Иконки — готовые SVG-строки из `icons.js`, вставляются через `innerHTML` только из `ICONS`.
- `toast(msg)` живёт 1700 мс; звуки — `sfx('click' | 'error' | 'coin' | 'level')`.

## Правила
- Текст интерфейса по-русски, названия ресурсов берутся из `RES[...].name`, а не пишутся в разметке заново.
- В `innerHTML` попадают только свои строки и `ICONS`; числа и имена — через `textContent`.
- Отступы у краёв считаются от `var(--safe-top)` и `var(--safe-bottom)` (они учитывают и вырез телефона, и шапку Telegram в полноэкранном режиме) — так сделаны `#hud`, `#quest`, `#dock`, `#toast` и переменная `--dock`. Новый элемент у края обязан их учитывать, иначе уедет под вырез или под домашнюю полосу.
- Кнопка на телефоне — не меньше 44 px по короткой стороне; мелкие иконки вплотную друг к другу не ставим.
- Тап по миру идёт через `onTap()`: сначала животное, потом постройка, потом дерево и камень, потом след. Новый кликабельный объект добавляй в этот порядок, а не отдельным слушателем.
- Камера: один жест — одно значение (`pinchDist`, `pan`, `twistStart`, `pitchStart`); новые пороги не должны ломать существующие.
- Панель не закрывает сцену без причины: на карте и на стройке игрок продолжает видеть остров.
- Проверяй в Run на телефоне: длинное название не должно рвать строку, а шторка — уезжать под док.
