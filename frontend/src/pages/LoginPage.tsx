import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { api, toApiError } from '../api'

export default function LoginPage() {
    const navigate = useNavigate()
    const location = useLocation() as { state: { reason?: string; message?: string } | null }
    const [error, setError] = useState<string | null>(null)
    const [busy, setBusy] = useState(false)

    async function loginAsDemo() {
        setBusy(true)
        setError(null)
        try {
            await api.loginUser({ email: 'demo@example.com', password: 'password123' })
            void navigate('/catalog')
        } catch(e) {
            setError(toApiError(e).message)
        } finally {
            setBusy(false)
        }
    }

    return (
        <section className="page">
            <h1>Вход</h1>
            {location.state?.reason === 'expired' && <p className='notice'>Сессия истекла. Войдите снова.</p>}
            {location.state?.reason === 'logout_failed' && <p className='notice' role='alert'>Не удалось завершить сессию на сервере. {location.state.message}</p>}
            <p className="muted">Заглушка страницы входа</p>
            {import.meta.env.VITE_USE_MOCKS === 'true' && <button type='button' className='button' onClick={() => void loginAsDemo()} disabled={busy}>
                {busy
                    ? 'Входим...'
                    : 'Войти как demo (проверка каркаса)'
                }
            </button>}
            {error && <p className='error' role='alert'>{error}</p>}
        </section>
    )
}
