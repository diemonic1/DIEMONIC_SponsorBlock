# D!EMONIC SponsorBlock — инструкция для агента

Это **не форк**, а локальная модификация расширения [ajayyy/SponsorBlock](https://github.com/ajayyy/SponsorBlock).

## Ветки

| Ветка | Что это | Правила |
|---|---|---|
| `master` | Чистое зеркало `origin/master` (апстрим ajayyy) | Ничего не коммитить. Обновлять только `git pull --ff-only`. |
| `diemonic` | Правки D!EMONIC поверх апстрима | Только локальная. **Никогда не пушить**, upstream не настраивать. |

`origin` указывает на чужой репозиторий — пушить туда нельзя ни одну ветку.

## Как влить обновления апстрима

```sh
git status                      # рабочее дерево должно быть чистым; если нет — спросить пользователя
git switch master
git pull --ff-only              # если не fast-forward — остановиться и спросить пользователя
git switch diemonic
git merge master                # разрешить конфликты (см. ниже)
git submodule update --init --recursive
CHROMEDRIVER_SKIP_DOWNLOAD=true npm ci   # PowerShell: $env:CHROMEDRIVER_SKIP_DOWNLOAD="true"; npm ci
npm run build                   # результат в dist/
npx jest test/exporter.test.ts test/previewBar.test.ts test/urlParser.test.ts
```

- `CHROMEDRIVER_SKIP_DOWNLOAD=true` обязателен: chromedriver (нужен только для selenium-тестов) скачивается
  с storage.googleapis.com, который из региона пользователя отвечает 403, и `npm ci` падает.
- Сабмодули (`public/_locales`, `maze-utils`) не модифицируются — после мержа просто
  `git submodule update`. Если в сабмодуле оказались локальные изменения — это мусор, сбросить их.
- Не коммитить изменения `package-lock.json`, которые возникают от `npm install` (если `package.json` не менялся).
- После мержа обязательно проверить, что сборка проходит (ForkTsChecker покажет ошибки типов)
  и что в `dist/js/content.js` есть строка `diemonicDelayedSkipBadge`.

### Типичные конфликты

- `README.md` — всегда оставлять нашу версию: `git checkout --ours README.md`.
- Места с комментарием `// D!EMONIC` в файлах апстрима — сохранить нашу вставку, адаптировав под новый код апстрима.
- Если апстрим добавил новый `case`/проверку по `CategorySkipOption` (`grep -rn "CategorySkipOption\." src`),
  решить, как там должен вести себя `DelayedAutoSkip`. Правило: для движка SponsorBlock он ведёт себя как
  `ManualSkip` (показывает уведомление, не перематывает сам), перемотку делает наш отсчёт.

## Что лежит в ветке `diemonic`

Весь наш код помечен комментарием `D!EMONIC` (`grep -rn "D!EMONIC" src webpack public/options`).
Новые файлы — в `src/diemonic/` и `diemonic/`, они апстримом не затрагиваются.

### 1. Автопропуск с задержкой (`CategorySkipOption.DelayedAutoSkip`)

Новый вариант в настройках категорий: «Автопропуск с задержкой». Когда начинается сегмент такой категории,
SponsorBlock показывает обычное уведомление ручного пропуска, а в правом нижнем углу окна (position: fixed,
в полноэкранном режиме — внутри полноэкранного элемента) появляется бейдж с обратным отсчётом (5 → 1, по 1 с на шаг). По окончании — обычный пропуск (`skipToTime` с
`forceAutoSkip: true`), уведомление ручного пропуска заменяется уведомлением «пропущено» с кнопкой отмены.
Отсчёт отменяется кликом по бейджу, перемоткой за пределы сегмента, сменой видео; на паузе не идёт.

- `src/diemonic/delayedSkip.ts` — вся логика отсчёта, бейдж, константы (длительность, `PRE_SKIP_SECONDS`).
- `src/diemonic/categories.ts` — для каких категорий доступен вариант (не для `poi_*`, `chapter`, `exclusive_access`).
- `src/diemonic/configMigration.ts` — одноразовая миграция: у старых установок `ManualSkip` → `DelayedAutoSkip`
  (раньше отсчёт работал для всех «ручных» категорий). Флаг в sync-хранилище: `diemonicDelayedSkipMigrated`.
- Хуки в файлах апстрима:
  - `src/types.ts` — значение `DelayedAutoSkip` в конце enum `CategorySkipOption` (должно оставаться последним и
    больше `ShowOverlay`, т.к. код апстрима сравнивает `option > ShowOverlay`).
  - `src/content.ts` — импорт; в `skipToTime()` запуск отсчёта и сдвиг конца пропуска (`withPreSkipOffset`);
    `shouldDelayedAutoSkip()` рядом с `shouldSkip()`; `cancelDelayedSkip()` в `resetValues()`;
    в `startSponsorSchedule` `DelayedAutoSkip` обрабатывается как `ManualSkip`.
  - `src/config.ts` — вызов `migrateDiemonicConfig()` в начале `migrateOldSyncFormats()`.
  - `src/components/options/CategorySkipOptionsComponent.tsx` — пункт `delayedAutoSkip` в выпадающем списке.
  - `src/utils/skipRule.ts` — ключевое слово `Delayed Skip` в расширенных правилах пропуска.

### 2. Перемотка на 2 секунды раньше конца сегмента

Для сегментов типа «пропуск» видео перематывается на `PRE_SKIP_SECONDS` (2 с) раньше конца сегмента, чтобы не
терять начало контента. Применяется в `skipToTime()` через `withPreSkipOffset()` (не мутирует `segment.segment`).

### 3. Свои значения настроек по умолчанию (`src/config.ts`, `syncDefaults`)

`manualSkipOnFullVideo: true`; кнопки на плеере скрыты (`hide*PlayerControls: true`); `minDuration: 5`;
`skipNoticeDuration: 2`; `skipKeybind: Alt+Shift+S`; категории: `sponsor` и `selfpromo` — `DelayedAutoSkip`,
`poi_highlight` — `ShowOverlay`, `exclusive_access` — `Disabled`; цвета `sponsor`/`selfpromo` поменяны местами.

### 4. Название расширения «D!EMONIC | SponsorBlock для YouTube»

Сабмодуль `public/_locales` **не меняется**. Строки подмешиваются при сборке:
- `diemonic/locales.json` — переопределения: `"*"` — для всех языков (там `fullName`), остальные ключи — по языкам.
  Языки без своей строки берут её из `en` (default_locale).
- `diemonic/applyLocaleOverrides.js` — применяет их; вызывается из `transform` CopyPlugin в
  `webpack/webpack.common.js` (строка с `// D!EMONIC`).
- Проверка после сборки: `dist/_locales/*/messages.json` → `fullName` = «D!EMONIC | SponsorBlock для YouTube».
- `short_name` в `manifest/manifest.json` не менялся (там остаётся «SponsorBlock»).

Новые строки интерфейса (`delayedAutoSkip`, `diemonicCancelDelayedSkip`, `diemonicModification`) тоже добавлять
в `diemonic/locales.json`, а не в сабмодуль.

### 5. Пометка «Модификация от D!EMONIC» на странице настроек

- `public/options/options.html` — `<div id="diemonicModification">` внутри `#createdBy` (под «Создано Ajay Ramachandran»
  и ссылкой «Пожертвовать»).
- `public/options/options.css` — стили в конце файла (блок `/* D!EMONIC ... */`).

### 6. README.md

Заменён на короткое описание модификации и инструкцию по установке.
