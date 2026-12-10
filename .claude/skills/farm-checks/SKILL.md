---
name: farm-checks
description: Use before finishing any change to this game — what the project's checks cover, what CI runs, and what has to be verified by hand instead.
---

# Проверки: что ловит автоматика, а что руками

## Что есть в проекте
- `tools/check.js` — единственная проверка. Он прогоняет каждый `src/*.js` через `node --check` (синтаксис), сверяет, что `config.js` экспортирует `RES`, `CROPS`, `CATS`, `BUILD`, `ANIMALS`, `CRAFT`, `ITEM_VALUE`, `QUESTS`, `UNLOCK`, `RESEARCH`, `BARN_CAP`, `WORK_ROLES`, и что `index.html` ссылается на `src/game.js`, `./vendor/three/three.module.min.js` и `styles/main.css`.
- `.github/workflows/check.yml` запускает это на каждый push и pull request. Результат смотри через `github_checks`.
- Публикация: `publish_preview` собирает превью и говорит, собралось ли.

## Чего автоматика не ловит
- Импорт несуществующего имени: `node --check` видит только синтаксис, а `import { foo } from './config.js'` без `foo` уронит игру в браузере — экран останется пустым.
- Путь к файлу без расширения или с другим регистром: модуль не загрузится, ошибки в проверке не будет.
- Ссылка на удалённое поле: правишь сигнатуру — пройди `search_files` по всем вызовам, включая `world.js`, `models.js`, `ui.js`, `fx.js`.
- Логику и баланс: цены, опыт, счастье и энергия не проверяются ничем.

## Порядок перед ответом
1. `search_files` по изменённому имени: определения и все вызовы.
2. Сверь импорты в начале файла с тем, что модуль реально экспортирует.
3. `publish_preview` — если он вернул ошибку, чини и повторяй, пока не опубликуется.
4. Скажи прямо, что проверить на телефоне не смог, если это так: у меня нет шелла, `node` здесь не запускается.
