---
name: farm-models
description: Use when adding or changing a 3D object — a building, tree, animal, prop, lamp — in src/models.js, or when a new building needs its mesh and its place in the game.
---

# Модели: плоские, общие, дешёвые

Вся геометрия собрана кодом в `src/models.js`: ни одного загруженного файла моделей в проекте нет.

## Инструменты файла
- `mat(color, extra)` — один общий `MeshStandardMaterial` на цвет плюс опции; `flatShading`, `roughness 0.9`, `metalness 0`. Свой материал создавай только если `mat()` правда не хватает.
- `geo` — общий словарь геометрий (`box`, `cyl`, `cone`, `blob`, `dome`, `roof`, `tri`, `disc`, `ring`). Новую повторяющуюся форму добавь туда, а не внутрь цикла.
- `part(parent, geometry, material, x, y, z, sx, sy, sz)` — меш, который бросает тень и принимает её; `prop(...)` — то же без тени, для мелочи.
- `aoDisc(parent, r)` — плоский полупрозрачный контактный диск под объектом.
- `beam()` — балка между двумя точками; `gableRoof()` — двускатная крыша; `windowPane()` — окно, которое регистрируется для ночного свечения; `smoke()` — дым из трубы.
- `lighter(color, 0.07)` — на шаг светлее: так делается второй тон вместо нового цвета.

## Что обязана вернуть модель
- `THREE.Group` в локальных координатах, ноль — центр объекта на земле.
- `userData.type` для выбора тапом (`building`, `tree`, `stone`, `ground`, `zonesign`) и `userData.kind` — вид объекта.
- Крючки, если они есть у похожих: `crown` (качается от ветра), `phase`, `smoke`, `glow`.
- Грядкам — `setPlotProgress(mesh, progress, leaf, ripe)`.
- Если модель попадает в инстансы мира (`pushInstance` в `src/world.js`), её кроны красятся по сезону: передай `lift` для светлого верхнего яруса и поставь `mesh.userData.crown = true` на слой крон — иначе зима и осень её не перекрасят.

## Новое здание целиком
1. Запись в `BUILD` в `src/config.js`: `cat`, `name`, `icon`, `r`, `max` и до трёх `levels` (`levels[0]` — стоимость постройки).
2. `export function create<Имя>(level)` в `models.js`: уровень меняет размер, декор или число мешей.
3. `case '<id>'` в `meshFor()` в `src/game.js`.
4. Строка в `UNLOCK` и иконка в `src/icons.js`, если её ещё нет.
5. `tools/check.js` полноту не проверяет: сам сверь, что id одинаков в четырёх местах.

## Вкус проекта
- Деревенский низкий полигон: углы, ступеньки, верхняя грань светлее, нижняя темнее.
- Крыша темнее стены; светятся только стекло и огонь.
- Никаких текстур и карт нормалей: цвет и форма.
