import './ui.css'

type ActionIconName = 'play' | 'pause' | 'queue' | 'heart' | 'heart-filled'

export function TrackActionIcon({ name }: { name: ActionIconName }) {
    return (
        <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="22" height="22"
            fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            {name === 'play' && <path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none" />}
            {name === 'pause' && <path d="M9 5v14M15 5v14" strokeWidth="3" />}
            {name === 'queue' && <path d="M3 6h13M3 11h13M3 16h8M17 15v6M14 18h6" />}
            {(name === 'heart' || name === 'heart-filled') && <path
                d="M20.8 8.6c0 4.1-4.3 7.3-8.8 11.1C7.5 15.9 3.2 12.7 3.2 8.6A4.6 4.6 0 0 1 12 6.5a4.6 4.6 0 0 1 8.8 2.1Z"
                fill={name === 'heart-filled' ? 'currentColor' : 'none'} />}
        </svg>
    )
}

export function TrackCoverButton({ title, active, onToggle }: {
    title: string
    active: boolean
    onToggle: () => void
}) {
    const action = active ? 'Пауза' : 'Воспроизвести'
    return (
        <button type="button" className="track-cover__button"
            aria-label={`${action} с обложки: ${title}`} title={`${action}: ${title}`} onClick={onToggle}>
            <span className="track-cover__indicator"><TrackActionIcon name={active ? 'pause' : 'play'} /></span>
        </button>
    )
}
