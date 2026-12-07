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
    errors.email = 'Введите корректный email.'
  }

  if (!values.password) {
    errors.password = 'Введите пароль.'
  }

  return errors
}

export function validateRegister(values: RegisterValues): FieldErrors<RegisterValues> {
  const errors: FieldErrors<RegisterValues> = validateLogin(values)

  const username = values.login.trim()

  if (!username) {
    errors.login = 'Введите имя пользователя.'
  } else if ([...username].length > 50) {
    errors.login = 'Имя пользователя должно содержать от 1 до 50 символов.'
  }

  if ([...values.password].length < 8) {
    errors.password = 'Пароль должен содержать не менее 8 символов.'
  }

  return errors
}
