import { Link, useLocation, useNavigate } from 'react-router'
import { api, demoLoginCredentials } from '../api'
import { LoginForm } from '../features/auth'
import type { LoginValues } from '../features/auth'

type LoginLocationState = {
    message?: string
    reason?: 'expired' | 'logout_failed'
}

export default function LoginPage() {
    const navigate = useNavigate()
    const location = useLocation() as { state: LoginLocationState | null }

    async function handleLogin(values: LoginValues) {
        await api.loginUser(values)
        await navigate('/catalog', { replace: true })
    }

    return (
        <section className="page auth-page">
            <h1>Вход</h1>
            {location.state?.reason === 'expired' && (
                <p className="notice" role="status">Сессия истекла. Войдите снова.</p>
            )}
            {location.state?.reason === 'logout_failed' && (
                <p className="notice" role="alert">
                    Не удалось завершить сессию на сервере. {location.state.message}
                </p>
            )}
            {location.state?.reason !== 'logout_failed' && location.state?.message && (
                <p className="notice" role="status">{location.state.message}</p>
            )}
            <p className="muted">Введите email и пароль от своего аккаунта.</p>
            <LoginForm demoCredentials={demoLoginCredentials} onSubmit={handleLogin} />
            <p className="auth-page__footer">
                Нет аккаунта? <Link to="/register">Зарегистрироваться</Link>
            </p>
        </section>
    )
}
