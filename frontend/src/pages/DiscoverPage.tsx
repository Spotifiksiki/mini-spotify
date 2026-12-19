import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { FormEvent } from 'react'
import { api, session, toApiError, useApiQuery } from '../api'
import type { AiSearchResponse, AiSimilarResponse, Track } from '../api'
import { Button, TextField } from '../components/ui'
import { TrackCard } from '../features/catalog/TrackCard'
import { usePlayer } from '../features/player'
import { subscribeToListeningHistory } from '../features/player/analytics/listeningHistoryUpdates'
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

export default function DiscoverPage() {
    const generation = useSyncExternalStore(session.subscribe, session.getGeneration)
    return <DiscoverContent key={generation} />
}

function DiscoverContent() {
    const [draft, setDraft] = useState('')
    const [searchState, setSearchState] = useState<SearchState>({ status: 'idle' })
    const [lastQuery, setLastQuery] = useState('')
    const [similarTrackId, setSimilarTrackId] = useState<string | null>(null)
    const requestId = useRef(0)
    const searchEnabled = import.meta.env.VITE_AI_SEARCH_ENABLED === 'true'
    const forYouEnabled = import.meta.env.VITE_AI_FOR_YOU_ENABLED !== 'false'
    const forYou = useApiQuery(useCallback(() => forYouEnabled ? api.getAiForYou() : Promise.resolve(null), [forYouEnabled]))
    useEffect(() => subscribeToListeningHistory(forYou.reload), [forYou.reload])
    useEffect(() => {
        window.addEventListener('mini-spotify-preferences-updated', forYou.reload)
        return () => window.removeEventListener('mini-spotify-preferences-updated', forYou.reload)
    }, [forYou.reload])
    const loadSimilar = useCallback(
        (): Promise<AiSimilarResponse | null> => similarTrackId
            ? api.getAiSimilarTracks(similarTrackId)
            : Promise.resolve(null),
        [similarTrackId],
    )
    const similar = useApiQuery(loadSimilar)
    const { state, playTrack, play, pause, addToQueue } = usePlayer()
    const playbackActive = state.status === 'playing' || state.status === 'loading'

    useEffect(() => () => { requestId.current += 1 }, [])

    function runSearch(text: string) {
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
                        actions={<Button aria-label={`Похожие по звучанию: ${track.title}`} variant="ghost" onClick={() => setSimilarTrackId(track.id)}>
                            Похожие по звучанию
                        </Button>}
                    />
                ))}
            </ul>
        )
    }

    return (
        <div className="discover page">
            <header>
                <h1>AI Music Discovery</h1>
                <p className="muted">Поиск по описанию и рекомендации по звучанию. Обычный поиск по названию остаётся в каталоге.</p>
            </header>

            {searchEnabled && <section aria-labelledby="ai-search-heading">
                <h2 id="ai-search-heading">AI Search</h2>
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
            </section>}

            {forYouEnabled && <section aria-labelledby="for-you-heading">
                <div className="discover__heading">
                    <h2 id="for-you-heading">Для вас</h2>
                    <Button variant="ghost" onClick={forYou.reload}>Обновить</Button>
                </div>
                {forYou.status === 'loading' && <p role="status">Загружаем подборку…</p>}
                {forYou.status === 'error' && (
                    <div className="error" role="alert">
                        <p>{errorMessage(forYou.error)}</p>
                        <Button onClick={forYou.reload}>Повторить</Button>
                    </div>
                )}
                {forYou.status === 'success' && forYou.data && forYou.data.strategy === 'cold_start' && (
                    <p className="notice" role="status">
                        {forYou.data.fallback_reason === 'no_embeddings'
                            ? 'Подборка пока недоступна: для треков нет аудиоданных.'
                            : 'Пока мало ваших прослушиваний. Показываем общую подборку.'}
                    </p>
                )}
                {forYou.status === 'success' && forYou.data && forYou.data.items.length === 0 && <p role="status">Треков пока нет.</p>}
                {forYou.status === 'success' && forYou.data && renderTracks(forYou.data.items)}
            </section>}

            <section aria-labelledby="similar-heading">
                <h2 id="similar-heading">Похожие по звучанию</h2>
                {state.currentTrack && (
                    <Button variant="secondary" onClick={() => {
                        if (state.currentTrack) setSimilarTrackId(state.currentTrack.id)
                    }}>
                        Найти похожие на «{state.currentTrack.title}»
                    </Button>
                )}
                {!similarTrackId && <p className="muted">Выберите трек из подборки или запустите трек в плеере.</p>}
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
