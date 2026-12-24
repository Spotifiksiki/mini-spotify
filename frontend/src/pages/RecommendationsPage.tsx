import { useCallback, useState } from 'react'
import { api, useApiQuery } from '../api'
import type { Track } from '../api'
import { Button } from '../components/ui'
import { AddFavoriteButton } from '../features/collections/AddFavoriteButton'
import { TrackPicker } from '../features/catalog/TrackPicker'
import { TrackCard } from '../features/catalog/TrackCard'
import { usePlayer } from '../features/player'
import { MusicDnaCard } from '../features/history/MusicDnaCard'

export default function RecommendationsPage() {
 const [source, setSource] = useState<Track | null>(null)
 const [picking, setPicking] = useState(false)
 const [page, setPage] = useState(1)
 const query = useApiQuery(useCallback(() => source ? api.getSimilar(source.id, page) : api.getPopular(page), [source, page]))
 const { state, playTrack, pause, play, addToQueue } = usePlayer()
 return <section className="page music-dna-page">
  <MusicDnaCard />
  <h2>{source ? 'Похожие треки' : 'Популярные треки'}</h2>
  <p>{source ? `Похожие на «${source.artist} — ${source.title}» по общим публичным плейлистам` : 'Популярные треки за последние семь дней'}</p>
  <Button aria-expanded={picking} onClick={() => setPicking(!picking)}>{picking ? 'Скрыть каталог' : 'Найти похожие на трек'}</Button>
  {source && <Button onClick={() => { setSource(null); setPage(1); setPicking(false) }}>Популярные треки</Button>}
  {picking && <TrackPicker choose={track => { setSource(track); setPage(1); setPicking(false) }} />}
  {query.status === "loading" && <p role="status">Загружаем рекомендации…</p>}
  {query.status === "error" && <div role="alert">{query.error.message}<Button onClick={query.reload}>Повторить</Button></div>}
  {query.status === 'success' && <>
   {!query.data.items.length && <p role="status">Рекомендаций пока нет.</p>}
   <ul className="track-list">{query.data.items.map(track => <TrackCard key={track.id} track={track}
    playbackActive={state.currentTrack?.id === track.id && (state.status === 'playing' || state.status === 'loading')}
    onTogglePlayback={() => { if (state.currentTrack?.id !== track.id) void playTrack(track, query.data.items); else if(state.status === 'playing' || state.status === 'loading') pause(); else void play() }}
    onAddToQueue={() => addToQueue(track)} actions={<AddFavoriteButton track={track} />}/>)}</ul>
   <Button disabled={page === 1} onClick={() => setPage(page-1)}>Предыдущая</Button>
   <span> {page} </span>
   <Button disabled={page * query.data.page_size >= query.data.total} onClick={() => setPage(page+1)}>Следующая</Button>
  </>}
 </section>
}
