---
name: farm-save
description: Use when adding or changing saved state — a new field in the game state, a new placed object, or a change to save and load in src/game.js or to SAVE_KEY.
---

# Сохранение: старый сейв обязан открыться

Состояние лежит в `localStorage` под ключом `SAVE_KEY` (`tikha-bukhta-v4`), формат помечен `v: 3`.

## Как устроено
- `freshState()` — полное состояние новой игры: `res`, `stats`, `level`, `xp`, `house`, `mood`, `energy`, `minutes`, `quest`, `zonesOpen`, `buildings`, `animals`, `orders`, `removedDecor`, `research`, `workers`, `ship`, `gift`, `season`, `seasonT`, `weather`, `settings`.
- `writeSave()` (вызывается из `save()` с задержкой 400 мс и сам каждые `SAVE_EVERY = 8` секунд) пишет только перечисленные поля. Постройки — `id, x, z, level, rot, progress, craft`; животные — `kind, x, z, homeId, fed, ready, t`.
- `loadSave()` читает через `||` и `typeof … === 'number'`, пропускает неизвестное (`if (!BUILD[b.id]) continue`), открывает сохранённые зоны и применяет `pendingRemovedSite` до отрисовки стартового двора.

## Правила
- Новое поле — это три места: значение по умолчанию в `freshState()`, строка в `writeSave()`, чтение с запасным значением в `loadSave()`. Забыл любое — состояние тихо пропадёт.
- Старый сейв читается терпимо: `s.field ?? default`, `Array.isArray(...)`, `typeof … === 'number'`. Никогда не полагайся на то, что поле есть.
- `v` повышай, только если старый сейв действительно нельзя прочитать. Иначе игрок теряет ферму — это худшее, что может случиться в игре.
- Всё, что стоит в мире, восстанавливается через `addBuilding(id, x, z, saved)` и `spawnAnimal(kind, x, z, homeId, saved)`, с сохранённым уровнем, поворотом и прогрессом.
- `localStorage` может быть переполнен: `writeSave()` ловит ошибку и молчит. Падением это делать нельзя.
- Проверка: построй что-нибудь в Run, перезагрузи страницу и убедись, что ферма на месте, а стартовый двор не удвоился.
