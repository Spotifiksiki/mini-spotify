# Mini-Spotify — frontend

React 19 + TypeScript 6 (strict) + Vite 8 + React Router 8.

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
| `VITE_USE_MOCKS` | `true` — работаем на моках (бэкенд не нужен), `false` — на настоящем API |
| `VITE_API_BASE_URL` | адрес API, по умолчанию `/api/v1` |
| `VITE_DEV_PROXY_TARGET` | куда dev-сервер проксирует `/api` (по умолчанию `http://localhost:8000`) |

Файл `.env` не коммитится; шаблон — `.env.example`.

## Команды

| Команда | Что делает |
|---|---|
| `npm run dev` | dev-сервер Vite |
| `npm run build` | проверка типов и production-сборка в `dist/` |
| `npm run preview` | локальный просмотр сборки |
| `npm run lint` | ESLint |
| `npm run typecheck` | проверка типов TypeScript (`tsc -b`) |
| `npm run gen:api` | генерация типов из `../docs/openapi.yaml` |
| `npm test` | автоматические тесты frontend (Vitest) |
| `npm run test:auth` | тесты валидации форм авторизации |

## Mock API

При `VITE_USE_MOCKS=true` демо-аккаунт сохраняет вход после F5. Новые аккаунты существуют только до перезагрузки вкладки: их пароли не записываются в хранилище браузера, а устаревшая mock-сессия после F5 сбрасывается. Mock-сессия хранится под отдельным ключом и не используется настоящим API.

## Тестирование

Для запуска автоматических тестов:

    npm test

Тесты проверяют:

- Формирование HTTP-запросов.
- Авторизацию и обновление access-токена.
- Обработку ошибок API.
- Восстановление пользовательской сессии.
- Работу Mock API.
- Загрузку данных через useApiQuery.
- Работу компонентов и страниц приложения.

## Маршруты

`/login`, `/register`, `/catalog` (требует входа), остальные адреса — страница 404.
Для проверки без бэкенда на странице входа есть кнопка «Войти как demo».
