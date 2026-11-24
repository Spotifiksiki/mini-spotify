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
npm run dev                 # http://localhost:5173
```

## Команды

| Команда | Что делает |
|---|---|
| `npm run dev` | dev-сервер Vite |
| `npm run build` | проверка типов и production-сборка в `dist/` |
| `npm run preview` | локальный просмотр сборки |
| `npm run lint` | ESLint |
| `npm run typecheck` | проверка типов TypeScript (`tsc -b`) |

## Маршруты

`/login`, `/register`, `/catalog` (требует входа), остальные адреса — страница 404.
