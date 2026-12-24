import { useEffect, useRef, useState } from 'react'
import { CoverArtwork } from './CoverArtwork'
import './artwork.css'

export function VinylRecord({ coverUrl, isPlaying = false }: {
    coverUrl?: string | null
    isPlaying?: boolean
}) {
    const element = useRef<HTMLDivElement>(null)
    const [visible, setVisible] = useState(true)
    useEffect(() => {
        if (!isPlaying) return
        let intersects = true
        const update = () => setVisible(intersects && document.visibilityState !== 'hidden')
        const observer = typeof IntersectionObserver !== 'undefined'
            ? new IntersectionObserver(([entry]) => { intersects = entry.isIntersecting; update() })
            : null
        if (element.current) observer?.observe(element.current)
        document.addEventListener('visibilitychange', update)
        update()
        return () => { observer?.disconnect(); document.removeEventListener('visibilitychange', update) }
    }, [isPlaying])
    return (
        <div ref={element} className="vinyl-record" aria-hidden="true" data-playing={isPlaying && visible}>
            <div className="vinyl-record__platter">
                <div className="vinyl-record__label">
                    <CoverArtwork src={coverUrl} lazy={false} />
                </div>
            </div>
        </div>
    )
}
