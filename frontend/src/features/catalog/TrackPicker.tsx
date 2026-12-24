import './catalog.css'
import { useCallback, useState } from 'react'
import { api, useApiQuery } from '../../api'
import type { Track } from '../../api'
import { Button, TextField } from '../../components/ui'
import { CoverArtwork } from '../artwork/CoverArtwork'
import '../artwork/artwork.css'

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
   <ul className="track-picker__list">{catalog.data.items.map(track => <li key={track.id}>
    <Button className="track-picker__row" variant="ghost" onClick={() => choose(track)} title={`${track.title} — ${track.artist}`}>
      <span className="track-picker__cover"><CoverArtwork src={track.cover_url} /></span>
      <span className="track-picker__details">
       <span className="track-picker__title">{track.title}</span>
       <span className="track-picker__artist">{track.artist}</span>
      </span>
      <span className="track-picker__arrow" aria-hidden="true">›</span>
    </Button>
   </li>)}</ul>
   <div className="track-picker__pagination">
   <Button variant="secondary" disabled={filters.page === 1} onClick={() => setFilters({ ...filters, page: filters.page - 1 })}>Назад</Button>
   <span className="muted" aria-live="polite">Страница {filters.page} из {Math.max(1, Math.ceil(catalog.data.total / catalog.data.page_size))}</span>
   <Button variant="secondary" disabled={filters.page * catalog.data.page_size >= catalog.data.total}
     onClick={() => setFilters({ ...filters, page: filters.page + 1 })}>Далее</Button>
   </div>
  </>}
 </section>
}

