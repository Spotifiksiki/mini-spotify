import { useId, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import type { ApiError, PlaylistWrite } from '../../api'
import { Button, TextField } from '../../components/ui'
import './collections.css'

export const collectionPageSize = 20

export function CollectionPagination({ page, lastPage, onChange, disabled = false }: {
    page: number
    lastPage: number
    onChange: (page: number) => void
    disabled?: boolean
}) {
    if (page === 1 && lastPage <= 1) return null

    return (
        <nav className="collection-pagination" aria-label="Страницы списка">
            <Button variant="secondary" disabled={disabled || page <= 1} onClick={() => onChange(Math.min(page - 1, lastPage))}>
                Предыдущая
            </Button>
            <span className="muted">{page <= lastPage ? `Страница ${page} из ${lastPage}` : `Страница ${page}`}</span>
            <Button variant="secondary" disabled={disabled || page >= lastPage} onClick={() => onChange(page + 1)}>
                Следующая
            </Button>
        </nav>
    )
}

export function CollectionError({ error, retry, messages }: {
    error: ApiError
    retry?: () => void
    messages?: Partial<Record<number, string>>
}) {
    const message = error.status === undefined ? error.message : (messages?.[error.status] ?? error.message)
    return (
        <div className="collection-error error" role="alert">
            <p>{message}</p>
            {retry && error.kind !== 'unauthorized' && <Button onClick={retry}>Повторить</Button>}
        </div>
    )
}

export function PlaylistForm({ initial, pending, onSave, children }: {
    initial?: PlaylistWrite
    pending: boolean
    onSave: (body: PlaylistWrite) => void
    children: ReactNode
}) {
    const [name, setName] = useState(initial?.name ?? '')
    const [visibility, setVisibility] = useState(initial?.visibility ?? 'private')
    const visibilityId = useId()

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        const trimmedName = name.trim()
        if (pending || !trimmedName) return
        setName(trimmedName)
        onSave({ name: trimmedName, visibility })
    }

    return (
        <form className="collection-form" onSubmit={submit}>
            <TextField label="Название плейлиста" required value={name} disabled={pending}
                onChange={(event) => setName(event.target.value)} />
            <div className="ui-field">
                <label className="ui-field__label" htmlFor={visibilityId}>Видимость</label>
                <select id={visibilityId} className="ui-field__input" value={visibility} disabled={pending}
                    onChange={(event) => setVisibility(event.target.value === 'public' ? 'public' : 'private')}>
                    <option value="private">Приватный</option>
                    <option value="public">Публичный</option>
                </select>
            </div>
            <Button type="submit" disabled={pending || !name.trim()}>{children}</Button>
        </form>
    )
}
