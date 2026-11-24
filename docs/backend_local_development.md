
# Локальный запуск Backend Mini-Spotify

## 1. Требования

Для запуска Backend необходимы:

- Python 3.12
- uv
- Docker Engine и Docker Compose
- Git

Backend является отдельным Python-проектом внутри каталога `backend/`.
Все приведённые ниже команды, кроме клонирования репозитория,
выполняются из этого каталога.

Я лично всё делал из под VirtualBox на Ubuntu, по идее под Windows с wsl будет также всё устанавливаться.

## 2. Получение проекта

```bash
git clone https://github.com/Spotifiksiki/mini-spotify.git
cd mini-spotify/backend
```

Если изменения Backend ещё не объединены с `main`, необходимо
переключиться на соответствующую ветку разработки.

## 3. Установка зависимостей

```bash
uv sync --locked
```

Команда создаёт виртуальное окружение `.venv` и устанавливает
зависимости из `uv.lock`, включая инструменты тестирования.

## 4. Настройка переменных окружения

Создать локальный файл `.env` на основе примера:

```bash
cp .env.example .env
```

Сгенерировать пароль:

```bash
openssl rand -hex 16
```

Открыть `.env` и указать полученный пароль:

```dotenv
POSTGRES_PASSWORD=your_generated_password
```

Файл `.env` содержит секреты и не должен попадать в Git.
В репозитории хранится только `.env.example`.

Настройки подключения по умолчанию:

- Host: `127.0.0.1`
- Port: `5433`
- Database: `mini_spotify`
- User: `spotify`

## 5. Запуск PostgreSQL

```bash
docker compose -f compose.dev.yaml up -d db
```

Проверить состояние контейнера:

```bash
docker compose -f compose.dev.yaml ps
```

Ожидаемый статус: `healthy`.

Проверить готовность PostgreSQL:

```bash
docker compose -f compose.dev.yaml exec db \
  pg_isready -U spotify -d mini_spotify
```

## 6. Применение миграций

```bash
uv run alembic upgrade head
```

Проверить текущую ревизию:

```bash
uv run alembic current
```

Первоначальная миграция создаёт таблицу `users`.

## 7. Запуск FastAPI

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

```bash
uv run pytest -v
```

Тесты проверяют инициализацию приложения и работу `/health`.

## 9. Остановка PostgreSQL

```bash
docker compose -f compose.dev.yaml down
```

Команда останавливает и удаляет контейнеры, но сохраняет
именованный том PostgreSQL с данными.

Не использовать `down -v` без необходимости:
эта команда удаляет также том базы данных.

## 10. Примечания

- PostgreSQL работает в Docker на локальном порту 5433.
- FastAPI запускается непосредственно в Python-окружении.
- SQLAlchemy использует драйвер psycopg 3.
- Для изменения структуры БД используются миграции Alembic.
- Конфигурация Backend отделена от импортёра музыкального каталога.
- Перед запуском команд uv и Alembic необходимо перейти в `backend/`.
