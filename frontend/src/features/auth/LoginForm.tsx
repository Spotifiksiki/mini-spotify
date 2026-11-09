import { useState } from 'react'
import type { FormEvent } from 'react'

import { Button, TextField } from '../../components/ui'
import './auth.css'
import { validateLogin } from './validation'
import type { LoginValues } from './validation'

type LoginFormProps = {
  onSubmit?: (values: LoginValues) => void | Promise<void>
}

const initialValues: LoginValues = {
  email: '',
  password: '',
}

export function LoginForm({ onSubmit }: LoginFormProps) {
  const [errors, setErrors] = useState<Partial<Record<keyof LoginValues, string>>>({})
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [values, setValues] = useState(initialValues)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextErrors = validateLogin(values)

    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) {
      return
    }

    setIsSubmitting(true)
    try {
      await onSubmit?.(values)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <form className="auth-form" noValidate onSubmit={handleSubmit}>
      <TextField
        autoComplete="email"
        error={errors.email}
        label="Email"
        onChange={(event) => setValues({ ...values, email: event.target.value })}
        type="email"
        value={values.email}
      />
      <TextField
        autoComplete="current-password"
        error={errors.password}
        label="Password"
        onChange={(event) => setValues({ ...values, password: event.target.value })}
        type="password"
        value={values.password}
      />
      <Button disabled={isSubmitting} type="submit">
        {isSubmitting ? 'Signing in…' : 'Sign in'}
      </Button>
    </form>
  )
}
