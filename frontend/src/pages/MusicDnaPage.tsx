import { useState } from 'react'
import { useSessionGeneration } from '../app/useSessionGeneration'
import { Button } from '../components/ui'
import { MusicDnaCard } from '../features/history/MusicDnaCard'
import DiscoverPage from './DiscoverPage'
import RecommendationsPage from './RecommendationsPage'

const sections = [
    { id: 'portrait', label: 'Мой портрет' },
    { id: 'for-you', label: 'Для вас' },
    { id: 'search', label: 'Поиск по звучанию' },
    { id: 'similar', label: 'Похожие по звучанию' },
    { id: 'catalog', label: 'Популярные' },
] as const

export type DnaPanel = typeof sections[number]['id']

export default function MusicDnaPage() {
    const generation = useSessionGeneration()
    return <MusicDnaContent key={generation} />
}

function MusicDnaContent() {
    const [active, setActive] = useState<DnaPanel>('portrait')
    return <div className="page music-dna-page">
        {active !== 'portrait' && <h1>Music DNA</h1>}
        <nav className="dna-navigation" aria-label="Подборки Music DNA">
            {sections.map(section => <Button key={section.id}
                variant={active === section.id ? 'primary' : 'secondary'}
                data-dna-panel={section.id}
                aria-pressed={active === section.id}
                onClick={() => setActive(section.id)}>{section.label}</Button>)}
        </nav>
        <div hidden={active !== 'portrait'}><MusicDnaCard /></div>
        <DiscoverPage panel={active} onSelectPanel={setActive} />
        <div hidden={active !== 'catalog'} className="dna-panel">
            <RecommendationsPage />
        </div>
    </div>
}
