export type LoginValues = {
  email: string
  password: string
}

export type RegisterValues = LoginValues & {
  login: string
}

export type FieldErrors<T extends object> = Partial<Record<keyof T, string>>

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function validateLogin(values: LoginValues): FieldErrors<LoginValues> {
  const errors: FieldErrors<LoginValues> = {}

  if (!emailPattern.test(values.email)) {
    errors.email = 'Enter a valid email address.'
  }

  if (!values.password) {
    errors.password = 'Enter your password.'
  }

  return errors
}

export function validateRegister(values: RegisterValues): FieldErrors<RegisterValues> {
  const errors: FieldErrors<RegisterValues> = validateLogin(values)

  const username = values.login.trim()

  if (!username) {
    errors.login = 'Enter a username.'
  } else if ([...username].length > 50) {
    errors.login = 'Username must be 1 to 50 characters long.'
  }

  if (values.password.length < 8) {
    errors.password = 'Password must contain at least 8 characters.'
  }

  return errors
}
