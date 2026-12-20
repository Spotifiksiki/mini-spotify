import { useSyncExternalStore } from 'react'
import { api, session, useApiQuery } from '../api'
import { useSession } from '../app/useSession'
import { Button } from '../components/ui'
import './profile.css'

function ProfileDetails() {
    const query = useApiQuery(api.getCurrentUser)

    if (query.status === 'loading') {
        return <p className="muted" role="status">Загружаем профиль…</p>
    }

    if (query.status === 'error') {
        if (query.error.kind === 'unauthorized') {
            return <p className="notice" role="status">Сессия истекла. Войдите снова.</p>
        }

        return (
            <div className="error" role="alert">
                <p>{query.error.message}</p>
                <Button onClick={query.reload}>Повторить</Button>
            </div>
        )
    }

    const { login, email } = query.data
    return (
        <dl className="profile-details">
            <div>
                <dt>Имя пользователя</dt>
                <dd>{login}</dd>
            </div>
            <div>
                <dt>Email</dt>
                <dd>{email}</dd>
            </div>
        </dl>
    )
}

export default function ProfilePage() {
    const { token } = useSession()
    const generation = useSyncExternalStore(session.subscribe, session.getGeneration)

    if (!token) return null

    return (
        <section className="profile-page" aria-labelledby="profile-title">
            <h1 id="profile-title">Профиль</h1>
            <ProfileDetails key={generation} />
        </section>
    )
}
