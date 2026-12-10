---
name: farm-performance
description: Use when the game slows down on a phone, or before adding many objects, new meshes or per-frame work — instancing, draw calls, shadow cadence, pixel ratio, allocation-free loops.
---

# Производительность: телефон и много объектов

Игра идёт в браузере на телефоне, и кадр уже нагружен: остров, лес, животные, HUD. Бюджет важнее красоты.

## Как устроено
- Лес и камни — четыре `InstancedMesh` в `buildInstances()` (`src/world.js`): `pineTier`, `leafBlob`, `trunks`, `rocks`. Ёмкость выделяется заранее, `mesh.count` растёт через `pushInstance()`, матрицы с `DynamicDrawUsage`.
- Луг в `buildMeadow()` — три инстансных слоя: 1300 травинок, 380 цветов, 180 камешков, по одному draw call на слой.
- Собранное дерево не удаляется из сцены: `hideProp()` ставит матрицу в ноль, `showProp()` возвращает. `scene.remove` в игровом цикле — нет.
- Волны и ветер считаются в шейдере (`onBeforeCompile` и общие униформы `wind`, `waterTime` из `windMat`), вершины из JS не двигаются.
- Тени пересчитываются несколько раз в секунду: `shadowTimer` и `renderer.shadowMap.needsUpdate`.
- Разрешение ограничено: `applyQuality()` ставит pixelRatio по настройке (`high` — до 3, `auto` — до 2, `medium` — 1.25; ниже 2 картинка на телефоне читается как мыло), `watchFps()` сбрасывает до 1, если кадр дольше 32 мс на 120 кадрах подряд, и только потом снижает тень до 512 через `setShadowSize()`.
- В кадре ничего не аллоцируется: временные `Matrix4`, `Quaternion`, `Vector3`, `Color` лежат в модуле (`tmpM`, `tmpQ`, `tmpP`, `tmpS`), погодные коэффициенты — в общих объектах.

## Правила
- Объектов сотни — инстансы. Единичные (дом, мельница, причал) — обычные `Group`.
- Каждый инстанс-слой обязан писать запись на индекс в `mesh.userData.records`, иначе тап перестанет находить объект (`instanceRecord`, `siteRecordAt`).
- Новый `THREE.*` внутри `frame()`, `updateVillagers()`, `workerTick()`, `weatherTick()` — баг: создай объект один раз и переиспользуй.
- `dt` в кадре зажат до `0.05`, на этом держится вся анимация; зажим не убирай.
- При `document.hidden` кадр не делает ничего. Не перекладывай туда работу, которая должна идти «в фоне».
- Ухудшать картинку можно (pixelRatio, размер shadow map), ломать игру нельзя: падение качества — это смена чисел, а не выключенная механика.
- Добавил больше ~1500 инстансов — проверь в Run на телефоне, лаги видно сразу.
