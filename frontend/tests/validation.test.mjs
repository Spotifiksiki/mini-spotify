import assert from 'node:assert/strict'
import test from 'node:test'
import { validateLogin, validateRegister } from '../src/features/auth/validation.ts'

test('login requires a valid email and a password', () => {
  assert.deepEqual(validateLogin({ email: 'invalid', password: '' }), {
    email: 'Введите корректный email.',
    password: 'Введите пароль.',
  })
  assert.deepEqual(validateLogin({ email: 'demo@example.com', password: 'password123' }), {})
})

test('registration requires a username of 1–50 characters and an eight-character password', () => {
  const valid = { email: 'new@example.com', login: '🎵'.repeat(50), password: 'password' }
  assert.deepEqual(validateRegister(valid), {})
  assert.ok(validateRegister({ ...valid, login: ' ' }).login)
  assert.ok(validateRegister({ ...valid, login: '🎵'.repeat(51) }).login)
  assert.ok(validateRegister({ ...valid, password: 'short' }).password)
  assert.ok(validateRegister({ ...valid, password: '🎵'.repeat(4) }).password)
  assert.deepEqual(validateRegister({ ...valid, password: '🎵'.repeat(8) }), {})
})
