# Слой API

Один клиент на всё приложение. Импортируем только из `src/api` (файл `index.ts`).
Названия методов совпадают с `operationId` из OpenAPI.

## Как пользоваться

```tsx
import { useCallback } from 'react'
import { api, toApiError, useApiQuery } from '../api'

// 1. Чтение данных в компоненте: состояния loading / error / success
const load = useCallback(() => api.listTracks({ q: 'туман', page: 1, page_size: 20 }), [])
const query = useApiQuery(load) // query.status, query.data, query.error, query.reload

// 2. Действие (например, вход). Сессию клиент сохраняет сам, токен вручную не передаём
async function onSubmit(email: string, password: string) {
  try {
    await api.loginUser({ email, password })
    // дальше — переход на /catalog
  } catch (e) {
    const error = toApiError(e) // всегда ApiError
    console.log(error.kind, error.status, error.code, error.message) // message — текст для пользователя
  }
}

// 3. Звук: временная ссылка (15 минут) для <audio src>
const { url } = await api.createTrackAudioUrl(trackId)
```

## Мок или настоящий сервер

В `frontend/.env`: `VITE_USE_MOCKS=true` — моки (бэкенд не нужен), `false` — настоящий сервер.
В mock-режиме запросы обрабатываются в браузере; демонстрационный вход доступен только там. Тестовый пользователь: `demo@example.com` / `password123`.
В real-режиме запросы идут на `VITE_API_BASE_URL` (по умолчанию `/api/v1`); dev-сервер Vite проксирует `/api` на `VITE_DEV_PROXY_TARGET` (по умолчанию `http://localhost:8000`).

## Обновление типов

```bash
npm run gen:api   # docs/openapi.yaml -> src/api/schema.d.ts
npm run typecheck # покажет, что сломалось в клиенте и моках
```

## Синхронизация авторизации

Access-токен хранится только в памяти приложения.

Refresh-токен управляется Backend и передаётся
через HttpOnly Cookie.

Для синхронизации между вкладками используются:

- Web Locks API — сериализация операций авторизации.
- BroadcastChannel — передача состояния сессии.
- Generation ID — изоляция пользовательских сессий.

Access-токен действует 8 часов.
Обновление выполняется за 5 минут до истечения.

При сетевой ошибке автоматическое обновление
повторяется через 30 секунд.

При недоступности Web Locks или BroadcastChannel
полноценная межвкладочная синхронизация
не гарантируется.

Mock API работает отдельно от механизма
синхронизации реального HTTP API.