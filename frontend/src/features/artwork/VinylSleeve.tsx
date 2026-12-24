import { CoverArtwork } from './CoverArtwork'
import { VinylRecord } from './VinylRecord'

export function VinylSleeve({ coverUrl }: { coverUrl?: string | null }) {
    return (
        <div className="vinyl-sleeve" aria-hidden="true">
            <VinylRecord coverUrl={coverUrl} />
            <div className="vinyl-sleeve__front"><CoverArtwork src={coverUrl} /></div>
        </div>
    )
}
