import { afterEach, expect, it, vi } from 'vitest'
import { requireAuth } from '../../app/guards'
import { createMockApi } from '../../api/mocks/mockApi'
import { session } from '../../api/session'

afterEach(() => {
  session.clear()
  vi.unstubAllGlobals()
})

it('stores the access token in memory and protects the catalog route', async () => {
  const api = createMockApi({ latencyMs: 0 })
  const tokens = await api.loginUser({ email: 'demo@example.com', password: 'password123' })

  expect(session.getToken()).toBe(tokens.access_token)
  expect(await requireAuth()).toBeNull()

  await api.logoutUser()
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
  const redirect = await requireAuth()
  expect(session.getToken()).toBeNull()
  expect(redirect).toBeInstanceOf(Response)
  expect(redirect?.headers.get('Location')).toBe('/login')
})
