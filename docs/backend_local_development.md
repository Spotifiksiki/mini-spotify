
# Локальный запуск Backend Mini-Spotify

## 1. Требования

Для запуска Backend необходимы:

- Python 3.12
- uv
- Docker Engine и Docker Compose
- Git

Backend является отдельным Python-проектом внутри каталога `backend/`.
Команды Docker Compose выполняются из корня репозитория, а команды `uv` из каталога `backend/`.

## 2. Получение проекта

```bash
git clone https://github.com/Spotifiksiki/mini-spotify.git
cd mini-spotify
```

Если изменения Backend ещё не объединены с `main`, необходимо
переключиться на соответствующую ветку разработки.

## 3. Установка зависимостей

Из каталога `backend/`:

```bash
uv sync --locked
```

Команда создаёт виртуальное окружение `.venv` и устанавливает
зависимости из `uv.lock`, включая инструменты тестирования.

## 4. Настройка переменных окружения

При первом запуске создать `.env` из соответствующего `.env.example` в корне репозитория и в каталоге `backend/`. Выполнить в каждом из этих каталогов:

```bash
cp .env.example .env
```

В командной строке Windows использовать `copy .env.example .env`. Если `.env` уже есть, пропустить копирование.

Перед созданием общей базы задать локальный пароль `POSTGRES_PASSWORD` в корневом `.env` и указать тот же пароль в `backend/.env`. Если база уже создана, использовать пароль, заданный при её инициализации. Если в корневом файле изменены `POSTGRES_DB` или `POSTGRES_USER`, указать те же значения в `backend/.env`. Файлы `.env` содержат локальные настройки и пароли.

Настройки подключения по умолчанию:

- Host: `127.0.0.1`
- Port: `5433`
- Database: `mini_spotify`
- User: `spotify`

## 5. Запуск PostgreSQL

Из корня репозитория запустить только общую базу:

```bash
docker compose up -d --wait db
```

Проверить состояние контейнера:

```bash
docker compose ps db
```

Ожидаемый статус: `healthy`.

Если порт `5433` занят прежним контейнером PostgreSQL, остановить этот контейнер. Его том можно сохранить для переноса данных.

## 6. Применение миграций

Из каталога `backend/`:

```bash
uv run alembic upgrade head
```

Проверить подключение из локального Python и текущую ревизию с параметрами общей базы из корневого `.env`:

```bash
uv run --locked --env-file ../.env alembic current
```

Первоначальная миграция создаёт таблицу `users`.

## 7. Запуск FastAPI

Из каталога `backend/` запустить FastAPI. Если контейнер backend уже занимает порт `8000`, сначала остановить его командой `docker compose stop backend` из корня репозитория.

```bash
uv run uvicorn app.main:app --reload
```

Адреса для проверки:

- Health-check: http://127.0.0.1:8000/health
- Swagger UI: http://127.0.0.1:8000/docs

Маршрут `/health` должен возвращать HTTP 200 и JSON:

```json
{"status": "ok"}
```

Для остановки FastAPI нажать `Ctrl+C`.

## 8. Запуск тестов

Из каталога `backend/` запустить обычные проверки приложения и маршрута `/health`:

```bash
uv run --locked --env-file ../.env pytest -v
```

Для интеграционного теста запустить PostgreSQL по инструкции из раздела 5. Затем из корня репозитория один раз создать отдельную тестовую базу:

```bash
docker compose exec db createdb -U spotify -O spotify mini_spotify_test
```

Если в `.env` задан другой `POSTGRES_USER`, заменить `spotify` в обоих аргументах. Если тестовая база уже существует, перейти к запуску тестов.

Из каталога `backend/` в Linux или macOS:

```bash
POSTGRES_DB=mini_spotify_test uv run --locked --env-file ../.env pytest -v
```

Из того же каталога в командной строке Windows (CMD):

```cmd
cmd /d /c "set POSTGRES_DB=mini_spotify_test&& uv run --locked --env-file ../.env pytest -v"
```

Имя тестовой базы задаётся только для этого запуска. Интеграционный тест применяет миграции к `mini_spotify_test`, проверяет таблицу `users` и пропускается при запуске с другим именем базы.

## 9. Остановка PostgreSQL

Из корня репозитория:

```bash
docker compose stop db
```

Команда останавливает базу и сохраняет её данные.

## 10. Примечания

- PostgreSQL работает в Docker на локальном порту 5433.
- FastAPI запускается непосредственно в Python-окружении.
- SQLAlchemy использует драйвер psycopg 3.
- Для изменения структуры БД используются миграции Alembic.
- Конфигурация Backend отделена от импортёра музыкального каталога.
- Перед запуском команд uv и Alembic необходимо перейти в `backend/`.
