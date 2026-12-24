# D!EMONIC SponsorBlock — инструкция для агента

Это форк [diemonic1/DIEMONIC_SponsorBlock](https://github.com/diemonic1/DIEMONIC_SponsorBlock) расширения
[ajayyy/SponsorBlock](https://github.com/ajayyy/SponsorBlock) (дальше — «апстрим»). Форк публичный: в коммиты и в этот
файл не должны попадать секреты и личные данные.

## Удалённые репозитории и ветки

| Remote | Что это | Правила |
|---|---|---|
| `origin` | Форк пользователя | Пушить только сюда. |
| `upstream` | Репозиторий ajayyy | Только `fetch`. **Никогда не пушить** (адрес для push специально `DISABLED`). |

| Ветка | Что это | Правила |
|---|---|---|
| `master` | Чистая копия `upstream/master` | **Своих коммитов не делать.** Меняется только синком (см. ниже). |
| `diemonic-fork` | Все правки D!EMONIC поверх апстрима | Вся работа идёт здесь. Обновления апстрима вливаются сюда из `master`. |

- Не использовать `push --force` и не нажимать «Discard commits» в «Sync fork» на GitHub: это стирает коммиты форка.
- Коммитить и пушить обычные правки — когда об этом просит пользователь.

### Первая настройка после клонирования

```sh
git remote add upstream https://github.com/ajayyy/SponsorBlock
git remote set-url --push upstream DISABLED
git switch diemonic-fork
git submodule update --init --recursive
cp config.json.example config.json       # config.json не хранится в git, без него сборка падает
```

## Как влить обновления апстрима

Когда пользователь просит обновиться из основного репозитория, **сначала самому проверить, что `master` форка синхронизирован
с апстримом, и если нет — самому сделать синк**. Не полагаться на то, что пользователь уже нажал «Sync fork», и не просить его
об этом: шаги 1–2 делают то же самое через git.

```sh
# 0. Подготовка
git status                      # рабочее дерево должно быть чистым; если нет — спросить пользователя
git remote -v                   # если нет upstream — см. «Первая настройка»

# 1. Проверка синка
git fetch upstream master
git fetch origin
git rev-list --left-right --count upstream/master...origin/master
#   "0 0" — синк сделан;  "N 0" — форк отстал на N коммитов, нужен шаг 2;
#   второе число не 0 — в master попали чужие для апстрима коммиты: остановиться и спросить пользователя

# 2. Синк (локальный master обновить в любом случае, push нужен, если форк отстал)
git switch master
git merge --ff-only upstream/master      # если не fast-forward — остановиться и спросить пользователя
git push origin master
git rev-list --left-right --count upstream/master...origin/master   # должно стать "0 0", только потом идти дальше

# 3. Слияние в нашу ветку
git switch diemonic-fork
git merge --ff-only origin/diemonic-fork # забрать то, что могло быть отправлено с другого компьютера
git merge master                         # разрешить конфликты (см. ниже)
git submodule update --init --recursive

# 4. Сборка и проверка
CHROMEDRIVER_SKIP_DOWNLOAD=true npm ci   # PowerShell: $env:CHROMEDRIVER_SKIP_DOWNLOAD="true"; npm ci
npm run build                            # результат в dist/
npx jest test/exporter.test.ts test/previewBar.test.ts test/urlParser.test.ts test/diemonicChannelResolver.test.ts

# 5. Только если сборка и тесты прошли
git push origin diemonic-fork
```

- Если в шаге 3 `git merge master` ответил `Already up to date`, новых изменений нет: сказать об этом пользователю и закончить.
- Если сборка или тесты не проходят, ветку не пушить, пока это не исправлено.
- После слияния сравнить `config.json` с `config.json.example`: апстрим может добавить туда новые категории. Сейчас в
  `config.json` пользователя нет категории `hook`, которая есть в примере; без его согласия не добавлять.
- `CHROMEDRIVER_SKIP_DOWNLOAD=true` обязателен: chromedriver (нужен только для selenium-тестов) скачивается
  с storage.googleapis.com, который из региона пользователя отвечает 403, и `npm ci` падает.
- Сабмодули (`public/_locales`, `maze-utils`) не модифицируются — после мержа просто
  `git submodule update`. Если в сабмодуле оказались локальные изменения — это мусор, сбросить их.
- Не коммитить изменения `package-lock.json`, которые возникают от `npm install` (если `package.json` не менялся).
- После мержа обязательно проверить, что сборка проходит (ForkTsChecker покажет ошибки типов)
  и что в `dist/js/content.js` есть строка `diemonicSkipRing`, а в `dist/content.css` — блок `/* D!EMONIC ... */`.

### Типичные конфликты

- `tsconfig.json` — в `types` апстрим оставил только `node` и `chrome`; у нас добавлены `firefox-webext-browser` (иначе
  `Cannot find name 'browser'`) и `jest` (иначе тесты падают на `Cannot find name 'it'`). При конфликте сохранить оба.
- Ошибки `'Timer' is not assignable to parameter of type ... Timeout` — апстрим подтянул `@types/node` 26 при TypeScript 4.9.
  Лечится нашим `src/diemonic/nodeTimers.d.ts`. `package.json` и `package-lock.json` ради этого не менять. Когда апстрим
  исправит типы у себя, файл удалить (проверка: удалить и запустить `npm run build`).
- `src/components/options/CategoryChooserComponent.tsx` — текстовое поле со списком каналов заменено на
  `ProfileChannelsComponent` (см. п. 7), вместе с ним удалены `channelListText` и `updateChannelList()`. Если апстрим
  изменил это поле, оставить наш компонент; если поменял формат `channelSkipProfileIDs` — адаптировать компонент.
- `README.md` — всегда оставлять нашу версию: `git checkout --ours README.md`.
- Места с комментарием `// D!EMONIC` в файлах апстрима — сохранить нашу вставку, адаптировав под новый код апстрима.
- Если апстрим добавил новый `case`/проверку по `CategorySkipOption` (`grep -rn "CategorySkipOption\." src`),
  решить, как там должен вести себя `DelayedAutoSkip`. Правило: для движка SponsorBlock он ведёт себя как
  `ManualSkip` (показывает уведомление, не перематывает сам), перемотку делает наш отсчёт.
- `src/components/NoticeComponent.tsx`, `src/components/SkipNoticeComponent.tsx` — в них живёт наш вид уведомления
  с отсчётом (см. п. 1). Если апстрим переписал разметку уведомления (квадратик `sponsorSkipNoticeTimeLeft`,
  крестик `sponsorSkipNoticeCloseButton`, кнопка `sponsorSkipNoticeUnskipSection`, контейнер
  `sponsorSkipNoticeTableContainer`), перенести наши вставки на новые места и поправить селекторы в блоке
  `/* D!EMONIC */` в конце `public/content.css`. Нельзя терять: цифру отсчёта в квадратике, сочетание клавиш
  второй мелкой серой строкой, большой крестик (= отмена автопропуска), обводку-прогресс, отмену отсчёта в
  `reskip()` и `closeListener()`.
- `public/content.css` — наш блок в конце файла; при конфликте оставить и апстрим, и наш блок.
- Если апстрим поменял планирование в `startSponsorSchedule`/`getStartTimes` (например, служебное событие «конец
  сегмента»), проверить, что после автопропуска отсчёт не запускается заново (`isInSkippedTail` в `skipToTime`).

## Что лежит в ветке `diemonic-fork`

Весь наш код помечен комментарием `D!EMONIC` (`grep -rn "D!EMONIC" src webpack public/options public/content.css`).
Новые файлы — в `src/diemonic/` и `diemonic/`, они апстримом не затрагиваются.

### 1. Автопропуск с задержкой (`CategorySkipOption.DelayedAutoSkip`)

Новый вариант в настройках категорий: «Автопропуск с задержкой». Когда начинается сегмент такой категории,
SponsorBlock показывает обычное уведомление ручного пропуска, а наш отсчёт (5 → 1, по 1 с на шаг) отображается
прямо в нём (отдельного бейджа в углу экрана больше нет):
- в квадратике справа (где у апстрима «67 с» до конца сегмента) — секунды до автопропуска, шрифт крупнее;
- кнопка «Пропустить» крупнее, сочетание клавиш — второй строкой, мелким серым шрифтом;
- крестик большой (на высоту двух строк); клик по крестику закрывает уведомление и **отменяет** автопропуск;
- клик по «Пропустить» (или сочетание клавиш) пропускает сразу и отменяет отсчёт;
- вокруг уведомления — обводка, которая за 5 с заполняется белым по часовой стрелке от верхней середины
  (conic-gradient + маска; угол считается в `progressToAngle`, чтобы скорость по периметру была равномерной).

По окончании — обычный пропуск (`skipToTime` с `forceAutoSkip: true`), уведомление ручного пропуска заменяется
уведомлением «пропущено» с кнопкой отмены, которое, как и при обычном автопропуске, исчезает через `skipNoticeDuration`.
Отсчёт отменяется крестиком, кнопкой «Пропустить», перемоткой за пределы сегмента, сменой видео; на паузе не идёт.

После автопропуска видео стоит за `PRE_SKIP_SECONDS` до конца сегмента, и когда доходит до конца, срабатывает служебное
событие апстрима «конец сегмента» → снова `skipToTime`. `isInSkippedTail()` в начале нашей вставки в `skipToTime`
гасит такой вызов, иначе отсчёт/уведомление на мгновение появлялись заново.

- `src/diemonic/delayedSkip.ts` — вся логика отсчёта, константы (длительность, `PRE_SKIP_SECONDS`), подписка
  на состояние (`subscribeDelayedSkip`), `cancelDelayedSkipForSegments`, `cancelOutdatedDelayedSkip`, `isInSkippedTail`, `progressToAngle`.
- `src/diemonic/categories.ts` — для каких категорий доступен вариант (не для `poi_*`, `chapter`, `exclusive_access`).
- `src/diemonic/configMigration.ts` — одноразовая миграция: у старых установок `ManualSkip` → `DelayedAutoSkip`
  (раньше отсчёт работал для всех «ручных» категорий). Флаг в sync-хранилище: `diemonicDelayedSkipMigrated`.
  Вторая одноразовая миграция (флаг `diemonicFullVideoMigrated`) выключает `manualSkipOnFullVideo` у старых установок.
- Хуки в файлах апстрима:
  - `src/types.ts` — значение `DelayedAutoSkip` в конце enum `CategorySkipOption` (должно оставаться последним и
    больше `ShowOverlay`, т.к. код апстрима сравнивает `option > ShowOverlay`).
  - `src/content.ts` — импорт; в `skipToTime()` проверка `isInSkippedTail`, запуск отсчёта и сдвиг конца пропуска (`withPreSkipOffset`);
    `shouldDelayedAutoSkip()` рядом с `shouldSkip()`; `cancelDelayedSkip()` в `resetValues()`;
    в `startSponsorSchedule` `DelayedAutoSkip` обрабатывается как `ManualSkip`;
    в начале `channelIDChange()` — отмена устаревшего отсчёта (см. п. 7).
  - `src/config.ts` — вызов `migrateDiemonicConfig()` в начале `migrateOldSyncFormats()`.
  - `src/components/options/CategorySkipOptionsComponent.tsx` — пункт `delayedAutoSkip` в выпадающем списке.
  - `src/utils/skipRule.ts` — ключевое слово `Delayed Skip` в расширенных правилах пропуска.
  - `src/components/NoticeComponent.tsx` — пропсы `diemonicCountdown` (цифра вместо таймера в квадратике,
    подсказка на крестике) и `diemonicOverlay` (элемент обводки внутри `sponsorSkipNoticeTableContainer`).
  - `src/components/SkipNoticeComponent.tsx` — подписка на отсчёт в `componentDidMount`/`componentWillUnmount`,
    `diemonicOnCountdown`/`diemonicUpdateRing`, класс `diemonicDelayedSkip`, двухстрочная кнопка в `getSkipButton`,
    отмена отсчёта в `reskip()` и `closeListener()`.
  - `public/content.css` — блок `/* D!EMONIC ... */` в конце: размеры, обводка `.diemonicSkipRing`.

### 2. Перемотка на 2 секунды раньше конца сегмента

Для сегментов типа «пропуск» видео перематывается на `PRE_SKIP_SECONDS` (2 с) раньше конца сегмента, чтобы не
терять начало контента. Применяется в `skipToTime()` через `withPreSkipOffset()` (не мутирует `segment.segment`).

### 3. Свои значения настроек по умолчанию (`src/config.ts`, `syncDefaults`)

`manualSkipOnFullVideo: false` (как у апстрима; явно: категории должны работать одинаково и на видео с меткой
«всё видео — реклама», иначе там не работают ни автопропуск, ни автопропуск с задержкой — не возвращать `true`); кнопки на плеере скрыты (`hide*PlayerControls: true`); `minDuration: 5`;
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

Новые строки интерфейса (`delayedAutoSkip`, все ключи `diemonic*`) тоже добавлять
в `diemonic/locales.json`, а не в сабмодуль.

### 5. Пометка «Модификация от D!EMONIC» на странице настроек

- `public/options/options.html` — `<div id="diemonicModification">` внутри `#createdBy` (под «Создано Ajay Ramachandran»
  и ссылкой «Пожертвовать»).
- `public/options/options.css` — стили в конце файла (блок `/* D!EMONIC ... */`).

### 6. README.md

Заменён на короткое описание модификации и инструкцию по установке.

### 7. Каналы в профилях пропуска (страница настроек)

Профили («конфигурации») и привязка к каналам — механизм апстрима (`skipProfiles`, `channelSkipProfileIDs`,
`src/utils/skipProfiles.ts`), его логику мы не меняли. Наше — удобный список каналов в настройках профиля вместо текстового
поля: добавление по ссылке на канал или видео, `@handle`, ID или точному названию; показ названий, удаление крестиком.
Пример: чтобы самореклама на отдельных каналах только показывалась на полосе прогресса, в профиле выбрать для неё
«Показывать в полосе прокрутки» и добавить каналы. В окно расширения и на страницу видео ничего своего не добавляем —
решение пользователя.

- `src/diemonic/ProfileChannelsComponent.tsx` — список; подключён в `CategoryChooserComponent.tsx`. Канал может быть только
  в одном профиле: при добавлении в другой он переносится, об этом выводится сообщение.
- `src/diemonic/channelResolver.ts` — разбор ввода (`parseChannelInput`, тест `test/diemonicChannelResolver.test.ts`) и
  получение ID и названия со страницы канала (`link[rel=canonical]`, `og:title`; для видео — через `oembed`). Если каналы
  перестали находиться, вероятно, YouTube поменял эти теги.
- `src/config.ts` — `diemonicChannelNames` в `SBStorage` и `localDefaults`: названия каналов только для показа.
  Для каналов, добавленных из окна расширения, там пусто, и название подгружается при открытии профиля.
- `src/content.ts`, `channelIDChange()` — если отсчёт начался раньше, чем стал известен канал (или профиль поменяли во время
  отсчёта), `cancelOutdatedDelayedSkip()` отменяет его, а уведомление закрывается. При мгновенном «Автоматическом
  пропуске» сегмент в начале видео всё равно может пропуститься: от этого есть настройка апстрима `forceChannelCheck`.
- `public/options/options.css` — стили `.diemonicChannel*` в конце файла.
