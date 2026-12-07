import { useRef, useState } from 'react'
import type { FormEvent } from 'react'

import { isApiError } from '../../api/errors'
import { Button, TextField } from '../../components/ui'
import './auth.css'
import { validateRegister } from './validation'
import type { RegisterValues } from './validation'

type RegisterFormProps = {
  onSubmit: (values: RegisterValues) => void | Promise<void>
}

const initialValues: RegisterValues = {
  email: '',
  login: '',
  password: '',
}

export function RegisterForm({ onSubmit }: RegisterFormProps) {
  const [errors, setErrors] = useState<Partial<Record<keyof RegisterValues, string>>>({})
  const [isSubmitting, setIsSubmitting] = useState(false)
  const submitting = useRef(false)
  const [formError, setFormError] = useState('')
  const [values, setValues] = useState(initialValues)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current) return
    setFormError('')
    const nextErrors = validateRegister(values)

    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) {
      return
    }

    submitting.current = true
    setIsSubmitting(true)
    try {
      await onSubmit({ ...values, login: values.login.trim() })
    } catch (error) {
      if (isApiError(error)) {
        setFormError(error.status === 409
          ? 'Этот email или имя пользователя уже зарегистрированы.'
          : error.message)
      } else {
        setFormError('Не удалось создать аккаунт.')
      }
    } finally {
      submitting.current = false
      setIsSubmitting(false)
    }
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
        autoComplete="username"
        error={errors.login}
        label="Имя пользователя"
        onChange={(event) => setValues({ ...values, login: event.target.value })}
        required
        value={values.login}
      />
      <TextField
        autoComplete="new-password"
        error={errors.password}
        hint="Не менее 8 символов."
        label="Пароль"
        onChange={(event) => setValues({ ...values, password: event.target.value })}
        required
        type="password"
        value={values.password}
      />
      <Button disabled={isSubmitting} type="submit">
        {isSubmitting ? 'Создание аккаунта...' : 'Создать аккаунт'}
      </Button>
      {formError && <p className="error" role="alert">{formError}</p>}
    </form>
  )
}
