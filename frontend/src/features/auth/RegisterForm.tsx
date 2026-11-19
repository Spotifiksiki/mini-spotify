import { useState } from 'react'
import type { FormEvent } from 'react'

import { Button, TextField } from '../../components/ui'
import './auth.css'
import { validateRegister } from './validation'
import type { RegisterValues } from './validation'

type RegisterFormProps = {
  onSubmit?: (values: RegisterValues) => void | Promise<void>
}

const initialValues: RegisterValues = {
  email: '',
  login: '',
  password: '',
}

export function RegisterForm({ onSubmit }: RegisterFormProps) {
  const [errors, setErrors] = useState<Partial<Record<keyof RegisterValues, string>>>({})
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [values, setValues] = useState(initialValues)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextErrors = validateRegister(values)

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
        autoComplete="username"
        error={errors.login}
        label="Username"
        maxLength={50}
        minLength={1}
        onChange={(event) => setValues({ ...values, login: event.target.value })}
        required
        value={values.login}
      />
      <TextField
        autoComplete="new-password"
        error={errors.password}
        hint="At least 8 characters."
        label="Password"
        onChange={(event) => setValues({ ...values, password: event.target.value })}
        type="password"
        value={values.password}
      />
      <Button disabled={isSubmitting} type="submit">
        {isSubmitting ? 'Creating account…' : 'Create account'}
      </Button>
    </form>
  )
}
