import { Link, useNavigate } from 'react-router'
import { api } from '../api'
import { RegisterForm } from '../features/auth'
import type { RegisterValues } from '../features/auth'

export default function RegisterPage() {
    const navigate = useNavigate()

    async function handleRegister(values: RegisterValues) {
        await api.registerUser(values)
        await navigate('/login', {
            replace: true,
            state: { message: 'Аккаунт создан. Теперь войдите с email и паролем.' },
        })
    }

    return (
        <section className="page auth-page">
            <h1>Регистрация</h1>
            <p className="muted">Создайте аккаунт, чтобы сохранять плейлисты и историю прослушивания.</p>
            <RegisterForm onSubmit={handleRegister} />
            <p className="auth-page__footer">
                Уже есть аккаунт? <Link to="/login">Войти</Link>
            </p>
        </section>
    )
}
