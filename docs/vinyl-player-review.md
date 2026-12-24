# Виниловый плеер и проверка интерфейса

Проверен каталог из 250 треков, 36 источников Internet Archive. Найдены оригинальные изображения для 22 источников (224 трека). У остальных 14 источников (26 треков) в сохранённых метаданных нет отдельного файла обложки: миниатюры Archive показывают waveform. Они не используются как обложки; оставлен `default.svg`.

## Что изменено

- Обложка текущего трека передаётся в плеер; ранее `TrackInfo` поддерживал `coverUrl`, но `PlayerBar` его не передавал.
- Виниловая пластинка с оригинальной обложкой на этикетке. Пауза сохраняет угол; загрузка, ошибка, окончание воспроизведения и reduced motion останавливают вращение. Скрытая вкладка и пластинка вне экрана также останавливают анимацию.
- Очередь остаётся в пределах экрана даже при раскрытом виниловом виде.
- Крупный вид открывается нажатием на пластинку. Escape и кнопка сворачивания возвращают фокус к ней.
- Фон плеера использует текущую обложку; оригинальные файлы не перекрашены.
- Карточки каталога, избранного, плейлистов и рекомендаций используют общую виниловую обложку-конверт.
- Добавлены `/covers` proxy для Vite и проверка доступности AI через backend.
- `--update-covers` обновляет только `cover_url` существующих записей, сохраняя остальные поля и лицензии. Обычный импорт сохраняет прежнее поведение.

## Реализовано, но не видно на исходном скриншоте

| Функция | Где открыть / условие |
|---|---|
| AI Discovery и похожие по звучанию | `/discover`, пункт «По звучанию» виден всегда; действия доступны при backend `AI_DISCOVERY_ENABLED=true` |
| Поиск музыки по текстовому описанию | В «По звучанию»; backend `AI_SEARCH_ENABLED=true` и работающий ML text service |
| Подборка «Для вас» | В «По звучанию»; backend `AI_FOR_YOU_ENABLED` |
| Обычные Popular / Similar | `/recommendations`, кнопка выбора исходного трека; это отдельный алгоритм от AI similarity |
| Очередь: предыдущие, текущий, следующие; очистка разделов | Кнопка «Очередь» со счётчиком справа в нижнем плеере |
| Громкость, mute и восстановление уровня | Постоянный регулятор и кнопка динамика |
| Время и перемотка | Полоса прогресса; время отображается постоянно |
| Публичные / приватные плейлисты, редактирование, удаление, порядок треков | `/playlists` → конкретный плейлист |
| История с длительностью и статусом прослушивания | `/history` |

AI не включён принудительно: доступность AI зависит от backend, индекса и модели. Живой backend/ML и PostgreSQL здесь не запускались.

## Применение к существующей базе

После обновления файлов обложек и frontend повторите импорт с новым флагом (использует уже существующие аудиофайлы):

```sh
docker compose --profile import run --rm import-tracks /catalog/tracks.json --audio-root /catalog/audio --update-covers
```

Для сборки списка обложек: `python scripts/collect_covers.py`. Скрипт загружает только изображения. Источники и лицензии: `data/covers/manifest.json`.

## Обложки, которых нет в сохранённых источниках

| Исполнитель — трек | Источник |
|---|---|
| krai — crestfallen (instrumental) | [2018.08.16-crestfallen-instr](https://archive.org/details/2018.08.16-crestfallen-instr) |
| krai — 2024 | [2023remix](https://archive.org/details/2023remix) |
| krai — stray dog | [2025.02.04-stray-dog](https://archive.org/details/2025.02.04-stray-dog) |
| krai — метод тёрки | [2025.05.30](https://archive.org/details/2025.05.30) |
| krai — an owl, it seems | [an-owl](https://archive.org/details/an-owl) |
| MVRCK383 — DIVA (prod. Vin ace) | [diva_20201118](https://archive.org/details/diva_20201118) |
| krai — dn1-4 | [dn1-4](https://archive.org/details/dn1-4) |
| jim||krai — 2 | [jk002](https://archive.org/details/jk002) |
| KONTRABANDA — Алкоголь (KalashnikoFF Remix) | [kontrabandadjjararemix](https://archive.org/details/kontrabandadjjararemix) |
| KONTRABANDA — Íåçíàêîìêà (Dj Jara Remix) | [kontrabandadjjararemix](https://archive.org/details/kontrabandadjjararemix) |
| krai — miss u | [kraimissu](https://archive.org/details/kraimissu) |
| krai — На заброшенных крышах (lo-fi retro radio version) | [nazakrysalofi](https://archive.org/details/nazakrysalofi) |
| krai — кусочек надежды | [piece-of-hope](https://archive.org/details/piece-of-hope) |
| krai — pun-pun hop (dirty bass mix) | [pun-pun-hop](https://archive.org/details/pun-pun-hop) |
| krai — pun-pun hop (dirty-wobbly bass vocalless mix).mp3 | [pun-pun-hop](https://archive.org/details/pun-pun-hop) |
| Asup — Une expérience solo | [rfa004](https://archive.org/details/rfa004) |
| Asup — Memorable V.2 | [rfa004](https://archive.org/details/rfa004) |
| Asup — They do NOT know me | [rfa004](https://archive.org/details/rfa004) |
| Asup — Destination Unknown | [rfa004](https://archive.org/details/rfa004) |
| Asup — NDSTWTRST Interlude | [rfa004](https://archive.org/details/rfa004) |
| Asup — Audio Sermon V.2 | [rfa004](https://archive.org/details/rfa004) |
| Asup — 600ML | [rfa004](https://archive.org/details/rfa004) |
| Asup — Gil speaking over a sloppy beat | [rfa004](https://archive.org/details/rfa004) |
| Asup — Zone out | [rfa004](https://archive.org/details/rfa004) |
| Asup — N'zeto | [rfa004](https://archive.org/details/rfa004) |
| Asup — Toxic dust (Instrumental) | [rfa004](https://archive.org/details/rfa004) |

## Проверки

- Frontend: production build, ESLint, 311 тестов — успешно.
- Python: 40 тестов — успешно; 27 PostgreSQL-зависимых проверок пропущены без TEST_DATABASE_URL. SQLite-проверка обновления обложек проходит, PostgreSQL здесь не проверялся.
- Ruff для изменённых Python-файлов — успешно.
- Независимая проверка motion evidence: resume / rotation / pause и reduced motion — приняты; частота кадров на физических устройствах не оценивалась.
- Playwright CLI + Chromium: 19 проверок, включая точную остановку угла, продолжение, переключение обложки/фона, reduced motion, Escape/фокус, очередь и ширины 320/375/768/1280 px.
- Запись без звука использует существующий локальный test-tone из репозитория и mock API с настоящими метаданными каталога. Исходные музыкальные записи не загружались. Это проверка интерфейса, не production streaming.
- Axe: 0 нарушений в плеере (20 прошедших правил); это автоматическая проверка, не полное подтверждение WCAG. Геометрия открытой очереди проверена на четырёх ширинах.
- Проверка screen reader и физических мобильных устройств не проводилась.

## Использованные навыки

Из каждого указанного репозитория выбран и установлен локально в Cloud workspace
один относящийся к задаче навык. Копии: `/workspace/installed-skills`;
исходные репозитории: `/workspace/skill-sources`. Это локальная установка
этой рабочей среды, не изменение глобальных настроек аккаунта.

| Источник | Навык / применение |
|---|---|
| microsoft/playwright-cli | playwright-cli — браузерные проверки и запись |
| openai/skills | playwright — CLI workflow, snapshots и артефакты |
| github/awesome-copilot | web-design-reviewer — размеры экрана, переполнение, визуальный обзор |
| obra/superpowers | verification-before-completion — подтверждение сборкой и тестами |
| vercel-labs/agent-skills | react-best-practices — компонентная композиция и условный рендеринг |
| pbakaus/impeccable | impeccable — animate и craft floor: движение как состояние воспроизведения |
| nextlevelbuilder/ui-ux-pro-max-skill | ui-ux-pro-max — найденные рекомендации reduced motion и ограничения лишней анимации |
| anthropics/skills | webapp-testing — проверка живого приложения и скриншоты |
| addyosmani/agent-skills | frontend-ui-engineering — доступные кнопки, фокус, адаптация и обработка ошибок |

Загрузчик Impeccable не смог записать свой engine cache вне workspace.
Рекомендации прочитаны напрямую; motion evidence снят через Playwright,
без заявления о полном замере производительности движком Impeccable.

## Дополнительная проверка перед мерджем

- Исходный CI `51551025091` прошёл все 6 jobs: frontend, catalog-tests,
  backend-tests, ml-unit и обе Compose-проверки. PostgreSQL-ветка импорта
  проверена в CI (61 passed, 6 intentional skips для неприменимых SQLite-кейсов).
- Найдено и исправлено наложение прогресса на обложку при сообщении об ошибке:
  прогресс и очередь теперь привязаны к блоку управления, независимо от высоты
  ошибки и раскрытого винилового вида. Проверены 320/375/768/1280 px с ошибкой
  и без неё; повторная axe-проверка не выявила нарушений в плеере.
- В тестовый Docker-образ добавлены каталог и файлы обложек. Docker context
  включает эти fixtures, но по-прежнему исключает `data/audio` и источники.
- В CI добавлены запуск тестового Docker-образа с PostgreSQL, обновление
  старых cover_url с последующим идемпотентным запуском, проверка всех 23
  уникальных cover_url (22 изображения и заглушка) по байтам через backend
  и через nginx. Доступность файлов сопоставляется с URL из реального API.

## Доработка ранее скрытых функций

Подробный текущий список и назначение элементов управления: [ui-functionality.md](ui-functionality.md).
VITE_AI_* больше не управляют видимостью: frontend использует конфигурацию backend.
