# Проверка запуска из чистого клона (#66)

21 декабря 2026 года проверена версия `main` на коммите `1e49c31`. На Windows приложение запустилось из исходников, каталог загрузился, а пользовательские данные сохранились после пересоздания контейнеров.

## Условия

Windows CMD, Docker 29.9.2, Docker Compose v5.6.1, uv и CPython 3.12.15. На машине уже использовали Docker. Для проверки создали отдельный клон и проект Compose `mini-spotify-verify-66` с новым томом PostgreSQL. До импорта в базе было 0 треков и 0 пользователей.

В исходном README для генерации ключа использовался OpenSSL, которого не было в PATH. В CMD создали новый файл `.env` из `.env.example` через Python secrets и каталог `data\audio` командой `mkdir data\audio`. См. [инструкции для CMD](../README.md#getting-started).

## Запуск и проверка

Из корня клона после подготовки окружения выполнены команды в CMD.

```cmd
docker compose -p mini-spotify-verify-66 config --quiet
docker compose -p mini-spotify-verify-66 up --build -d --wait
docker compose -p mini-spotify-verify-66 ps -a
docker compose -p mini-spotify-verify-66 exec -T backend alembic current --check-heads
curl.exe -i http://127.0.0.1:8000/health
curl.exe -i http://127.0.0.1:8080/health
curl.exe -i http://127.0.0.1:8080/login
```

PostgreSQL, backend и frontend перешли в состояние `healthy`. Сервис `migrate` завершился с кодом 0. Alembic показал `71e8a4c620d9 (head)`. Оба запроса к `/health` вернули HTTP 200 и `{"status":"ok"}`. Страница входа вернула HTML с кодом 200.

```cmd
uv run --locked python -m scripts.collect_tracks --download
docker compose -p mini-spotify-verify-66 --profile import run --build --rm -T import-tracks
docker compose -p mini-spotify-verify-66 --profile import run --build --rm -T import-tracks
set "SMOKE_BASE_URL=http://127.0.0.1:8080"
uv run --no-project --python 3.12 python -X utf8 backend\tests\smoke_e2e_compose.py
```

Загружено 250 файлов без ошибок. Первый импорт добавил 250 треков, повторный пропустил все 250. В базе было 250 треков и 250 лицензий. HTTP-проверки каталога и защищённого аудио, плейлистов и избранного, истории и похожих треков прошли. Скрипт создаёт тестовые данные.

В браузере проверены каталог, воспроизведение, история, избранное и плейлист `Test Playlist` с двумя треками. В Popular отображался `the way out`. Для него Similar показал `I Won't Be There` без исходного трека в выдаче.

## Пересоздание контейнеров

Использовали то же имя проекта и сохранили том базы. Повторный импорт после запуска не выполняли.

```cmd
docker compose -p mini-spotify-verify-66 down
docker compose -p mini-spotify-verify-66 up -d --wait
docker compose -p mini-spotify-verify-66 ps -a
docker compose -p mini-spotify-verify-66 exec -T db psql -U spotify -d mini_spotify -c "SELECT (SELECT count(*) FROM tracks) AS tracks, (SELECT count(*) FROM track_licenses) AS licenses, (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM playlists) AS playlists, (SELECT count(*) FROM listening_events) AS listening_events;"
```

Все три сервиса снова получили статус `healthy`, миграции завершились с кодом 0. SQL показал 250 треков, 250 лицензий, 6 пользователей, 1 плейлист и 2 события прослушивания. Число пользователей и событий зависит от выполненных сценариев.

В браузере после обновления страницы аккаунт остался доступен, сохранились оба трека в плейлисте, избранное и история. Музыка воспроизводилась.

## Границы проверки

Запуск из релизных архивов на отдельной чистой машине и приёмку по набору куратора в этот прогон не включали.
