import './catalog.css'
import { useCallback, useState } from 'react'
import { api, useApiQuery } from '../../api'
import type { Track } from '../../api'
import { Button, TextField } from '../../components/ui'

export function TrackPicker({ choose }: { choose: (track: Track) => void }) {
 const [filters, setFilters] = useState({ q: '', page: 1 })
 const catalog = useApiQuery(useCallback(() => api.listTracks({
  q: filters.q || undefined, page: filters.page, page_size: 10,
 }), [filters]))
 return <section className="track-picker" aria-label="Выбор трека">
  <form className="track-picker__form" onSubmit={event => {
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

