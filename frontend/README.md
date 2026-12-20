# Mini-Spotify - frontend

React 19 + TypeScript 6 (strict) + Vite 8 + React Router 8.

Архитектура и состояние реализации описаны в [`docs/frontend-architecture.md`](../docs/frontend-architecture.md).

## Требования

- Node.js **24.22.1** (LTS), npm **11.19.1**. Версия Node зафиксирована в `.nvmrc`.
  - macOS / Linux: `nvm install && nvm use`
  - Windows: `nvm-windows` (`nvm install 24.22.1`, `nvm use 24.22.1`) или установщик с nodejs.org

## Быстрый старт

```bash
cd frontend
npm ci                      # установка по package-lock.json
copy .env.example .env      # macOS / Linux: cp .env.example .env
npm run dev                 # http://localhost:5173
```

## Настройки (`.env`)

| Переменная | Значение |
|---|---|
| `VITE_USE_MOCKS` | `true` - работаем на моках (бэкенд не нужен), `false` - на настоящем API |
| `VITE_API_BASE_URL` | адрес API, по умолчанию `/api/v1` |
| `VITE_DEV_PROXY_TARGET` | куда dev-сервер проксирует `/api` (по умолчанию `http://localhost:8000`) |

Файл `.env` не коммитится; шаблон - `.env.example`.

## Команды

| Команда | Что делает |
|---|---|
| `npm run dev` | dev-сервер Vite |
| `npm run build` | проверка типов и production-сборка в `dist/` |
| `npm run preview` | локальный просмотр сборки |
| `npm run lint` | ESLint |
| `npm run typecheck` | проверка типов TypeScript (`tsc -b`) |
| `npm run gen:api` | генерация типов из `../docs/openapi.yaml` |
| `npm test` | автоматические тесты mock API |

## Mock API

При `VITE_USE_MOCKS=true` демо-аккаунт сохраняет вход после F5. Новые аккаунты существуют только до перезагрузки вкладки: их пароли не записываются в хранилище браузера, а устаревшая mock-сессия после F5 сбрасывается. Mock-сессия хранится под отдельным ключом и не используется настоящим API.

Чтобы проверить каталог без backend, войдите как `demo@example.com` с паролем
`password123` и откройте `/catalog`. Карточки используют данные общего API-клиента:
обложку, исполнителя, альбом, жанр, длительность и атрибуцию. Если обложки нет
или она не загрузилась, карточка показывает заглушку.

## Маршруты

Профиль `/profile` и каталог `/catalog` требуют входа.
Для входа и регистрации используются `/login` и `/register`.
Для проверки без бэкенда на странице входа есть кнопка «Войти как demo».
В профиле отображаются имя пользователя и email текущего аккаунта из
`GET /api/v1/users/me`.

## Поиск по каталогу

Поле «Поиск треков» ищет по названию или исполнителю. Поле «Жанр» принимает
точное значение из карточки трека, например `rock`. Пустые поля снимают
соответствующие ограничения. Кнопка «Найти» начинает с первой страницы.
Кнопки «Предыдущая» и «Следующая» сохраняют применённые фильтры.

Каталог запрашивает по 20 треков через `GET /api/v1/tracks` и рассчитывает
число страниц по `total` и `page_size` из ответа.

## Тестовый звук

`public/audio/test-tone.wav` - самостоятельно сгенерированный сигнал 440 Гц длительностью 10 секунд (PCM 16-bit, mono, 8000 Гц). Его можно воспроизвести так:

```bash
python3 -c 'import math, struct, wave; p="public/audio/test-tone.wav"; w=wave.open(p,"wb"); w.setnchannels(1); w.setsampwidth(2); w.setframerate(8000); w.writeframes(b"".join(struct.pack("<h", round(6000*math.sin(2*math.pi*440*i/8000))) for i in range(80000))); w.close()'
```

## Иконки плеера

Иконки воспроизведения, паузы и громкости нарисованы в коде приложения с помощью SVG. Сторонние графические файлы не используются.
