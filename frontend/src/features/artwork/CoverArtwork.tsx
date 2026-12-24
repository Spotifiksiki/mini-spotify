import { useState } from 'react'

/** A broken source is local to its URL, so changing tracks can recover. */
export function CoverArtwork({ src, className = '', lazy = true }: {
    src?: string | null
    className?: string
    lazy?: boolean
}) {
    const [failedUrl, setFailedUrl] = useState<string | null>(null)
    return src && failedUrl !== src ? (
        <img className={className} src={src} alt="" loading={lazy ? 'lazy' : 'eager'}
            onError={() => setFailedUrl(src)} />
    ) : (
        <span className={`cover-artwork__fallback ${className}`} aria-hidden="true">
            <svg viewBox="0 0 48 48" fill="none"><circle cx="24" cy="24" r="18" />
                <circle cx="24" cy="24" r="11" /><circle cx="24" cy="24" r="3" /></svg>
        </span>
    )
}
