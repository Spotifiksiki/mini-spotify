import { useCallback, useState } from 'react'
import { api, useApiQuery } from '../api'
import type { Track } from '../api'
import { Button, TextField } from '../components/ui'
import { TrackCard } from '../features/catalog/TrackCard'
import { usePlayer } from '../features/player'

function SourcePicker({ choose }: { choose: (track: Track) => void }) {
 const [filters, setFilters] = useState({ q: '', page: 1 })
 const catalog = useApiQuery(useCallback(() => api.listTracks({
  q: filters.q || undefined, page: filters.page, page_size: 10,
 }), [filters]))
 return <section aria-label="Выбор трека">
  <form onSubmit={event => {
   event.preventDefault()
   setFilters({ q: String(new FormData(event.currentTarget).get('search') ?? '').trim(), page: 1 })
  }}>
   <TextField name="search" label="Название или исполнитель" type="search" />
   <Button type="submit">Найти</Button>
  </form>
  {catalog.status === 'loading' && <p role="status">Загрузка каталога…</p>}
  {catalog.status === 'error' && <div role="alert">{catalog.error.message}<Button onClick={catalog.reload}>Повторить</Button></div>}
  {catalog.status === 'success' && <>
   {!catalog.data.items.length && <p role="status">Треки не найдены</p>}
   <ul>{catalog.data.items.map(track => <li key={track.id}>
    <Button variant="ghost" onClick={() => choose(track)}>{track.artist} — {track.title}</Button>
   </li>)}</ul>
   <Button disabled={filters.page === 1} onClick={() => setFilters({ ...filters, page: filters.page - 1 })}>Назад</Button>
   <Button disabled={filters.page * catalog.data.page_size >= catalog.data.total}
     onClick={() => setFilters({ ...filters, page: filters.page + 1 })}>Далее</Button>
  </>}
 </section>
}

export default function RecommendationsPage() {
 const [source, setSource] = useState<Track | null>(null)
 const [picking, setPicking] = useState(false)
 const [page, setPage] = useState(1)
 const query = useApiQuery(useCallback(() => source ? api.getSimilar(source.id, page) : api.getPopular(page), [source, page]))
 const { state, playTrack, pause, play, addToQueue } = usePlayer()
 return <section className="page">
  <h1>{source ? 'Similar' : 'Popular'}</h1>
  <p>{source ? `Похожие на «${source.artist} — ${source.title}» по общим публичным плейлистам` : 'Популярные треки за последние семь дней'}</p>
  <Button aria-expanded={picking} onClick={() => setPicking(!picking)}>{picking ? 'Скрыть каталог' : 'Выбрать трек для Similar'}</Button>
  {source && <Button onClick={() => { setSource(null); setPage(1); setPicking(false) }}>Popular</Button>}
  {picking && <SourcePicker choose={track => { setSource(track); setPage(1); setPicking(false) }} />}
  {query.status === "loading" && <p role="status">Loading...</p>}
  {query.status === "error" && <div role="alert">{query.error.message}<Button onClick={query.reload}>Retry</Button></div>}
  {query.status === 'success' && <>
   {!query.data.items.length && <p role="status">No recommendations yet.</p>}
   <ul className="track-list">{query.data.items.map(track => <TrackCard key={track.id} track={track}
    playbackActive={state.currentTrack?.id === track.id && state.status === 'playing'}
    onTogglePlayback={() => { if (state.currentTrack?.id !== track.id) void playTrack(track, query.data.items); else if(state.status === 'playing') pause(); else void play() }}
    onAddToQueue={() => addToQueue(track)}/>)}</ul>
   <Button disabled={page === 1} onClick={() => setPage(page-1)}>Previous</Button>
   <span> {page} </span>
   <Button disabled={page * query.data.page_size >= query.data.total} onClick={() => setPage(page+1)}>Next</Button>
  </>}
 </section>
}
