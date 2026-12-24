import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { FormEvent } from 'react'
import { api, session, toApiError, useApiQuery } from '../api'
import type { AiCapabilities, AiSearchResponse, AiSimilarResponse, Track } from '../api'
import { Button, TextField } from '../components/ui'
import { AddFavoriteButton } from '../features/collections/AddFavoriteButton'
import { TrackPicker } from '../features/catalog/TrackPicker'
import { TrackCard } from '../features/catalog/TrackCard'
import { usePlayer } from '../features/player'
import { subscribeToListeningHistory } from '../features/player/analytics/listeningHistoryUpdates'
import type { DnaPanel } from './MusicDnaPage'
import './discover.css'

type SearchState =
    | { status: 'idle' }
    | { status: 'loading' }
    | { status: 'error'; message: string }
    | { status: 'success'; data: AiSearchResponse }

function errorMessage(error: unknown): string {
    const problem = toApiError(error)
    return problem.status === 503
        ? 'Нейросетевые функции временно недоступны. Обычный каталог продолжает работать.'
        : problem.message
}

type DiscoveryProps = { panel: DnaPanel; onSelectPanel: (panel: DnaPanel) => void }

export default function DiscoverPage(props: DiscoveryProps) {
    const generation = useSyncExternalStore(session.subscribe, session.getGeneration)
    return <DiscoveryGate key={generation} {...props} />
}

function DiscoveryGate(props: DiscoveryProps) {
    const capabilities = useApiQuery(api.getAiCapabilities)
    if (capabilities.status === 'loading') return <p hidden={props.panel === 'catalog' || props.panel === 'portrait'} role="status">Проверяем доступность поиска по звучанию…</p>
    if (capabilities.status === 'error') return <section hidden={props.panel === 'catalog' || props.panel === 'portrait'}>
        <span className="muted">AI Discovery</span>
        <p role="alert">{errorMessage(capabilities.error)}</p>
        <Button onClick={capabilities.reload}>Повторить</Button>
    </section>
    return <DiscoverContent capabilities={capabilities.data} onRefresh={capabilities.reload} {...props} />
}

function DiscoverContent({ capabilities, onRefresh, panel, onSelectPanel }: DiscoveryProps & { capabilities: AiCapabilities; onRefresh: () => void }) {
    const [draft, setDraft] = useState('')
    const [searchState, setSearchState] = useState<SearchState>({ status: 'idle' })
    const [lastQuery, setLastQuery] = useState('')
    const [similarTrackId, setSimilarTrackId] = useState<string | null>(null)
    const requestId = useRef(0)
    const searchEnabled = capabilities.search
    const forYouEnabled = capabilities.for_you
    const [showPicker, setShowPicker] = useState(false)
    const [similarTitle, setSimilarTitle] = useState('')
    const forYou = useApiQuery(useCallback(() => forYouEnabled ? api.getAiForYou() : Promise.resolve(null), [forYouEnabled]))
    useEffect(() => subscribeToListeningHistory(forYou.reload), [forYou.reload])
    useEffect(() => {
        window.addEventListener('mini-spotify-preferences-updated', forYou.reload)
        return () => window.removeEventListener('mini-spotify-preferences-updated', forYou.reload)
    }, [forYou.reload])
    const loadSimilar = useCallback(
        (): Promise<AiSimilarResponse | null> => capabilities.similarity && similarTrackId
            ? api.getAiSimilarTracks(similarTrackId)
            : Promise.resolve(null),
        [similarTrackId, capabilities.similarity],
    )
    const similar = useApiQuery(loadSimilar)
    const similarHeading = useRef<HTMLHeadingElement>(null)
    const scrollOnSimilarResult = useRef(false)
    useEffect(() => {
        if (!scrollOnSimilarResult.current || panel !== 'similar') return
        similarHeading.current?.focus({ preventScroll: true })
        if (similar.status === 'loading') return
        scrollOnSimilarResult.current = false
        similarHeading.current?.scrollIntoView?.({ block: 'start', behavior: 'instant' })
    }, [similar.status, similarTrackId, panel])

    function selectSimilar(track: Track) {
        scrollOnSimilarResult.current = true
        onSelectPanel('similar')
        setSimilarTitle(track.title)
        setShowPicker(false)
        if (similarTrackId === track.id) similar.reload()
        else setSimilarTrackId(track.id)
    }
    const { state, playTrack, play, pause, addToQueue } = usePlayer()
    const playbackActive = state.status === 'playing' || state.status === 'loading'

    useEffect(() => () => { requestId.current += 1 }, [])

    function runSearch(text: string) {
        if (!searchEnabled) return
        const currentRequest = ++requestId.current
        const query = text.trim()
        if (!query) {
            setLastQuery('')
            setSearchState({ status: 'error', message: 'Введите описание музыки.' })
            return
        }
        setLastQuery(query)
        setSearchState({ status: 'loading' })
        void api.searchAiTracks(query).then(
            (data) => {
                if (currentRequest === requestId.current) setSearchState({ status: 'success', data })
            },
            (error: unknown) => {
                if (currentRequest === requestId.current) {
                    setSearchState({ status: 'error', message: errorMessage(error) })
                }
            },
        )
    }

    function submitSearch(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        runSearch(draft)
    }

    function togglePlayback(track: Track, tracks: Track[]) {
        if (state.currentTrack?.id !== track.id) void playTrack(track, tracks)
        else if (playbackActive) pause()
        else void play()
    }

    function renderTracks(tracks: Track[]) {
        return (
            <ul className="track-list">
                {tracks.map((track) => (
                    <TrackCard
                        key={track.id}
                        track={track}
                        playbackActive={state.currentTrack?.id === track.id && playbackActive}
                        onTogglePlayback={() => togglePlayback(track, tracks)}
                        onAddToQueue={() => addToQueue(track)}
                        actions={<>
                            <AddFavoriteButton track={track} />
                            <Button disabled={!capabilities.similarity} aria-label={`Похожие по звучанию: ${track.title}`} variant="ghost" onClick={() => selectSimilar(track)}>
                                Похожие по звучанию
                            </Button>
                        </>}
                    />
                ))}
            </ul>
        )
    }

    return (
        <div className="discover" hidden={panel === 'catalog' || panel === 'portrait'}>
            <header>
                <div className="discover__heading">
                    <span className="muted">AI Discovery</span>
                    <Button variant="ghost" onClick={onRefresh}>Проверить доступность</Button>
                </div>
                <p className="muted">Поиск по описанию и рекомендации по звучанию. Обычный поиск по названию остаётся в каталоге.</p>
            </header>

            <section aria-labelledby="ai-search-heading" hidden={panel !== 'search'}>
                <h2 id="ai-search-heading">Поиск по описанию</h2>
                {!searchEnabled && <p className="notice" role="status">Поиск по описанию сейчас недоступен. Поиск по названию и исполнителю доступен в каталоге.</p>}
                <fieldset disabled={!searchEnabled} className="discover__fieldset">
                <p className="muted">Опишите музыку на английском. Поиск запускается после нажатия кнопки.</p>
                <form className="discover__search" onSubmit={submitSearch} role="search">
                    <TextField
                        label="Описание музыки"
                        type="search"
                        maxLength={500}
                        value={draft}
                        onChange={(event) => setDraft(event.target.value)}
                        hint="Например: relaxing acoustic guitar music"
                    />
                    <Button type="submit" disabled={searchState.status === 'loading'}>Найти по звучанию</Button>
                </form>
                <div className="discover__examples" aria-label="Примеры запросов">
                    {['relaxing acoustic guitar music', 'upbeat electronic instrumental'].map((example) => (
                        <Button key={example} variant="ghost" onClick={() => { setDraft(example); runSearch(example) }}>
                            {example}
                        </Button>
                    ))}
                </div>
                </fieldset>
                {searchState.status === 'loading' && <p role="status">Ищем музыку…</p>}
                {searchState.status === 'error' && (
                    <div className="error" role="alert">
                        <p>{searchState.message}</p>
                        {lastQuery && <Button onClick={() => runSearch(lastQuery)}>Повторить поиск</Button>}
                    </div>
                )}
                {searchState.status === 'success' && searchState.data.items.length === 0 && (
                    <p role="status">По этому описанию треков не найдено.</p>
                )}
                {searchState.status === 'success' && renderTracks(searchState.data.items.map((item) => item.track))}
            </section>

            <section aria-labelledby="for-you-heading" hidden={panel !== 'for-you'}>
                <div className="discover__heading">
                    <h2 id="for-you-heading">Для вас</h2>
                    <Button disabled={!forYouEnabled} variant="ghost" onClick={forYou.reload}>Обновить</Button>
                </div>
                <p className="muted">Подборка учитывает избранное, ваши плейлисты и историю прослушивания.</p>
                {!forYouEnabled && <p className="notice" role="status">Персональная подборка сейчас недоступна.</p>}
                {forYouEnabled && forYou.status === 'loading' && <p role="status">Загружаем подборку…</p>}
                {forYou.status === 'error' && (
                    <div className="error" role="alert">
                        <p>{errorMessage(forYou.error)}</p>
                        <Button onClick={forYou.reload}>Повторить</Button>
                    </div>
                )}
                {forYou.status === 'success' && forYou.data && forYou.data.strategy === 'cold_start' && (
                    <p className="notice" role="status">
                        {forYou.data.fallback_reason === 'no_embeddings'
                            ? 'Пока показываем общую подборку: рекомендации по звучанию ещё недоступны.'
                            : 'Пока мало ваших прослушиваний. Показываем общую подборку.'}
                    </p>
                )}
                {forYou.status === 'success' && forYou.data && forYou.data.items.length === 0 && <p role="status">Треков пока нет.</p>}
                {forYou.status === 'success' && forYou.data && renderTracks(forYou.data.items)}
            </section>

            <section aria-labelledby="similar-heading" hidden={panel !== 'similar'}>
                <h2 id="similar-heading" ref={similarHeading} tabIndex={-1}>Похожие по звучанию</h2>
                {!capabilities.similarity && <p className="notice" role="status">Подбор похожих по звучанию сейчас недоступен.</p>}
                <Button disabled={!capabilities.similarity} variant="secondary" aria-expanded={showPicker} onClick={() => setShowPicker(value => !value)}>
                    {showPicker ? 'Скрыть выбор трека' : 'Выбрать трек из каталога'}
                </Button>
                {showPicker && capabilities.similarity && <TrackPicker choose={track => {
                    selectSimilar(track)
                }} />}
                {similarTrackId && <p>Похожие на «{similarTitle}»</p>}
                {capabilities.similarity && state.currentTrack && (
                    <Button variant="secondary" onClick={() => {
                        if (state.currentTrack) selectSimilar(state.currentTrack)
                    }}>
                        Найти похожие на «{state.currentTrack.title}»
                    </Button>
                )}
                {!similarTrackId && <p className="muted">Выберите трек из каталога, подборки или текущего плеера.</p>}
                {similarTrackId && similar.status === 'loading' && <p role="status">Ищем похожие треки…</p>}
                {similarTrackId && similar.status === 'error' && (
                    <div className="error" role="alert">
                        <p>{errorMessage(similar.error)}</p>
                        <Button onClick={similar.reload}>Повторить</Button>
                    </div>
                )}
                {similarTrackId && similar.status === 'success' && similar.data?.items.length === 0 && (
                    <p role="status">Похожих треков пока нет.</p>
                )}
                {similarTrackId && similar.status === 'success' && similar.data &&
                    renderTracks(similar.data.items.map((item) => item.track))}
            </section>
        </div>
    )
}
