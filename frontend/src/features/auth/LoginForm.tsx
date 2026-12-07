import { useRef, useState } from 'react'
import type { FormEvent } from 'react'

import { isApiError } from '../../api/errors'
import { Button, TextField } from '../../components/ui'
import './auth.css'
import { validateLogin } from './validation'
import type { LoginValues } from './validation'

type LoginFormProps = {
  demoCredentials?: LoginValues
  onSubmit: (values: LoginValues) => void | Promise<void>
}

const initialValues: LoginValues = {
  email: '',
  password: '',
}

export function LoginForm({ demoCredentials, onSubmit }: LoginFormProps) {
  const [errors, setErrors] = useState<Partial<Record<keyof LoginValues, string>>>({})
  const [isSubmitting, setIsSubmitting] = useState(false)
  const submitting = useRef(false)
  const [formError, setFormError] = useState('')
  const [values, setValues] = useState(initialValues)

  async function submit(credentials: LoginValues) {
    if (submitting.current) return
    setFormError('')
    const nextErrors = validateLogin(credentials)

    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) {
      return
    }

    submitting.current = true
    setIsSubmitting(true)
    try {
      await onSubmit(credentials)
    } catch (error) {
      setFormError(isApiError(error) ? error.message : 'Не удалось выполнить вход.')
    } finally {
      submitting.current = false
      setIsSubmitting(false)
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void submit(values)
  }

  return (
    <form aria-busy={isSubmitting} className="auth-form" noValidate onSubmit={handleSubmit}>
      <TextField
        autoComplete="email"
        error={errors.email}
        label="Email"
        onChange={(event) => setValues({ ...values, email: event.target.value })}
        required
        type="email"
        value={values.email}
      />
      <TextField
        autoComplete="current-password"
        error={errors.password}
        label="Пароль"
        onChange={(event) => setValues({ ...values, password: event.target.value })}
        required
        type="password"
        value={values.password}
      />
      <Button disabled={isSubmitting} type="submit">
        {isSubmitting ? 'Вход...' : 'Войти'}
      </Button>
      {demoCredentials && (
        <Button disabled={isSubmitting} variant="secondary" onClick={() => void submit(demoCredentials)}>
          Войти как demo
        </Button>
      )}
      {formError && <p className="error" role="alert">{formError}</p>}
    </form>
  )
}
