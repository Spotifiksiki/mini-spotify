import { useState } from 'react'
import { api } from '../../api'
import type { Track } from '../../api'
import { useSession } from '../../app/useSession'
import { Button, TrackActionIcon } from '../../components/ui'
import { useCollectionMutation } from './useCollectionMutation'
import './collections.css'

function SaveFavorite({ track }: { track: Track }) {
    const [saved, setSaved] = useState(false)
    const { pending, error, run } = useCollectionMutation()

    return (
        <>
            <Button className={`track-action${saved ? ' track-action--saved' : ''}`} variant="secondary" disabled={pending || saved}
                aria-label={saved ? `${track.title} в избранном` : `В избранное: ${track.title}`}
                title={saved ? 'В избранном' : 'В избранное'}
                onClick={() => void run(() => api.addFavorite(track.id), () => setSaved(true))}>
                <TrackActionIcon name={saved ? 'heart-filled' : 'heart'} />
            </Button>
            {saved && <span className="collection-sr-only" role="status">Трек добавлен в избранное.</span>}
            {error && <span className="error" role="alert">{error.status === 404 ? 'Трек недоступен.' : error.message}</span>}
        </>
    )
}

export function AddFavoriteButton({ track }: { track: Track }) {
    const { token } = useSession()
    return token ? <SaveFavorite key={track.id} track={track} /> : null
}
