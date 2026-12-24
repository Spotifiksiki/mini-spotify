import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { session, useApiQuery } from '../../api'
import { useSessionGeneration } from '../../app/useSessionGeneration'
import { Button } from '../../components/ui'
import { subscribeToListeningHistory } from '../player/analytics/listeningHistoryUpdates'
import { loadListeningHistory } from './historyService'
import { DNA_HISTORY_LIMIT, dnaRibbons, summarizeMusicDna } from './musicDna'
import type { MusicDna } from './musicDna'
import './musicDna.css'

function duration(ms: number) {
    if (ms > 0 && ms < 60_000) return '< 1 мин'
    const minutes = Math.floor(ms / 60_000)
    return minutes >= 60 ? `${Math.floor(minutes / 60)} ч ${minutes % 60} мин` : `${minutes} мин`
}

function Portrait({ profile, artRef }: { profile: MusicDna; artRef: React.RefObject<SVGSVGElement | null> }) {
    const ribbons = useMemo(() => dnaRibbons(profile), [profile])
    return <svg ref={artRef} className="dna-art" viewBox="0 0 600 600" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs>
            <linearGradient id="dna-green" x1="0" y1="0" x2="1" y2="1">
                <stop stopColor="#0d5133"/><stop offset=".42" stopColor="#b0ffd0"/><stop offset=".65" stopColor="#68d99a"/><stop offset="1" stopColor="#0e5638"/>
            </linearGradient>
            <linearGradient id="dna-silver" x1="1" y1="0" x2="0" y2="1">
                <stop stopColor="#354a41"/><stop offset=".52" stopColor="#d7efe5"/><stop offset="1" stopColor="#638374"/>
            </linearGradient>
            <filter id="dna-soft" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="1.05"/></filter>
            <radialGradient id="dna-halo"><stop stopColor="#247c41" stopOpacity=".22"/><stop offset="1" stopColor="#080d0a" stopOpacity="0"/></radialGradient>
        </defs>
        <circle cx="300" cy="300" r="290" fill="url(#dna-halo)"/>
        {ribbons.map((paths, layer) => <g key={layer} className={`dna-ribbon dna-ribbon--${layer}`} fill="none"
            stroke={layer === 1 ? 'url(#dna-silver)' : 'url(#dna-green)'} strokeWidth="1.55" filter="url(#dna-soft)" opacity={profile.listens ? .48 : .28}>
            {paths.map((path, index) => <path key={index} d={path} />)}
        </g>)}
    </svg>
}

async function savePortrait(art: SVGSVGElement, profile: MusicDna) {
    const copy = art.cloneNode(true) as SVGSVGElement
    copy.setAttribute('width', '600')
    copy.setAttribute('height', '600')
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml;charset=utf-8' }))
    try {
        const image = new Image()
        image.src = url
        await image.decode()
        const canvas = document.createElement('canvas')
        canvas.width = 900
        canvas.height = 1040
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('canvas unavailable')
        ctx.fillStyle = '#080d0a'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.fillStyle = '#5def8d'
        ctx.font = 'bold 25px sans-serif'
        ctx.fillText('MINI-SPOTIFY / MUSIC DNA', 48, 62)
        ctx.drawImage(image, 70, 80, 760, 760)
        ctx.fillStyle = '#f2fff5'
        ctx.font = 'bold 38px sans-serif'
        ctx.fillText(profile.genres[0]?.name ?? 'Музыкальный портрет', 48, 865, 804)
        ctx.font = '24px sans-serif'
        ctx.fillText(`Исполнитель: ${profile.artist ?? '—'}`, 48, 910, 804)
        ctx.fillText(`${duration(profile.playedMs)} · ${profile.uniqueTracks} треков · ${profile.listens} прослушиваний`, 48, 950, 804)
        ctx.fillStyle = '#a4b7aa'
        ctx.font = '20px sans-serif'
        ctx.fillText(`История: последние ${profile.events} из максимум ${DNA_HISTORY_LIMIT} событий`, 48, 995, 804)
        const link = document.createElement('a')
        link.download = 'music-dna.png'
        link.href = canvas.toDataURL('image/png')
        link.click()
    } finally {
        URL.revokeObjectURL(url)
    }
}

function MusicDnaContent({ generation }: { generation: number }) {
    const load = useCallback(() => loadListeningHistory({ page: 1, page_size: DNA_HISTORY_LIMIT }, generation), [generation])
    const query = useApiQuery(load)
    useEffect(() => subscribeToListeningHistory(query.reload), [query.reload])
    const data = query.status === 'success' ? query.data : null
    const profile = useMemo(() => summarizeMusicDna(data?.items ?? []), [data])
    const art = useRef<SVGSVGElement>(null)
    const [saveError, setSaveError] = useState(false)
    const [comparisonUrl, setComparisonUrl] = useState('')
    const [compareError, setCompareError] = useState(false)
    useEffect(() => () => { if (comparisonUrl) URL.revokeObjectURL(comparisonUrl) }, [comparisonUrl])
    const ready = query.status === 'success'
    return <section className="dna-card" aria-labelledby="dna-heading">
        <div className="dna-copy">
            <span className="dna-eyebrow">ВАША МУЗЫКАЛЬНАЯ ВСЕЛЕННАЯ</span>
            <h1 id="dna-heading">Music DNA</h1>
            <p className="dna-intro">Музыка, которая формирует вас.</p>
            <p className="muted">Уникальная форма вашего вкуса меняется с историей прослушиваний. Последние {DNA_HISTORY_LIMIT} завершённых событий плеера.</p>
            {query.status === 'loading' && <p role="status">Собираем ваш музыкальный портрет…</p>}
            {query.status === 'error' && <div role="alert">Не удалось загрузить историю. <Button variant="ghost" onClick={query.reload}>Повторить</Button></div>}
            {ready && <>
                {!profile.listens && <p className="dna-empty">Пока это демонстрационный узор. Послушайте несколько треков, чтобы раскрыть свой DNA.</p>}
                <dl className="dna-stats">
                    <div><dt>Время звучания</dt><dd>{duration(profile.playedMs)}</dd></div>
                    <div><dt>Разных треков</dt><dd>{profile.uniqueTracks}</dd></div>
                    <div><dt>Любимый исполнитель</dt><dd>{profile.artist ?? '—'}</dd></div>
                </dl>
                {!!profile.genres.length && <div className="dna-genres" aria-label="Распределение жанров по времени">
                    {profile.genres.slice(0, 4).map(genre => <div key={genre.name}><span>{genre.name}</span><span>{Math.round(genre.share * 100)}%</span>
                        <div className="dna-meter"><span style={{ width: `${genre.share * 100}%` }} /></div>
                    </div>)}
                </div>}
                <div className="dna-actions">
                    <Button disabled={!profile.listens} onClick={() => {
                        setSaveError(false)
                        if (art.current) void savePortrait(art.current, profile).catch(() => setSaveError(true))
                    }}>Сохранить PNG</Button>
                    <label className="dna-compare">Сравнить с другом<input type="file" accept="image/png" aria-label="Загрузить PNG портрета друга" onChange={event => {
                        const file = event.target.files?.[0]
                        if (file) {
                            const valid = file.type === 'image/png' && file.size <= 10 * 1024 * 1024
                            setCompareError(!valid)
                            if (valid) setComparisonUrl(URL.createObjectURL(file))
                        }
                        event.target.value = ''
                    }} /></label>
                </div>
                {compareError && <p role="alert">Выберите PNG размером до 10 МБ.</p>}
                {saveError && <p role="alert">Не удалось сохранить изображение. Попробуйте ещё раз.</p>}
            </>}
        </div>
        <div className="dna-visual">
            <Portrait profile={profile} artRef={art}/>
            <span className="dna-caption">{ready && profile.listens ? 'ВАШ ЗВУКОВОЙ ОТПЕЧАТОК' : 'ПРЕВЬЮ ПОРТРЕТА'}</span>
        </div>
        {comparisonUrl && <div className="dna-comparison">
            <div><h2>Портрет друга</h2><p className="muted">Изображение открыто только на вашем устройстве.</p><Button variant="ghost" onClick={() => setComparisonUrl('')}>Закрыть сравнение</Button></div>
            <img src={comparisonUrl} alt="Загруженный музыкальный портрет друга" onError={() => { setCompareError(true); setComparisonUrl('') }} />
        </div>}
    </section>
}

export function MusicDnaCard() {
    const generation = useSessionGeneration()
    return session.getToken() ? <MusicDnaContent key={generation} generation={generation} /> : null
}
