import { useCallback, useState } from 'react'
import { api, useApiQuery } from '../api'
import { Button, TextField } from '../components/ui'
import { TrackCard } from '../features/catalog/TrackCard'
import { usePlayer } from '../features/player'

export default function RecommendationsPage() {
 const [source, setSource] = useState('')
 const [draft, setDraft] = useState('')
 const [page, setPage] = useState(1)
 const query = useApiQuery(useCallback(() => source ? api.getSimilar(source, page) : api.getPopular(page), [source, page]))
 const { state, playTrack, pause, play, addToQueue } = usePlayer()
 return <section className="page">
  <h1>{source ? 'Similar' : 'Popular'}</h1>
  <p>Popular uses completed plays from seven days. Similar uses shared public playlists.</p>
  <form onSubmit={e => { e.preventDefault(); setPage(1); setSource(draft.trim()) }}>
   <TextField label="Source track ID for Similar" value={draft} onChange={e => setDraft(e.target.value)}/>
   <Button type="submit">Show Similar</Button>
   <Button type="button" onClick={() => { setSource(''); setPage(1) }}>Popular</Button>
  </form>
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
