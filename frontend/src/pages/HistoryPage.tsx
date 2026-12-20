import { useCallback, useEffect, useState } from 'react'

import { session, useApiQuery } from '../api'

import { useSessionGeneration } from '../app/useSessionGeneration'

import { Button } from '../components/ui'

import { loadListeningHistory } from '../features/history/historyService'

import { HistoryList } from '../features/history/HistoryList'

import { HistoryPagination } from '../features/history/HistoryPagination'

import { subscribeToListeningHistory } from '../features/player/analytics/listeningHistoryUpdates'

import '../features/history/history.css'

const PAGE_SIZE = 20

interface HistoryContentProps {
    generation: number
}

function HistoryContent({
    generation,
}: HistoryContentProps) {
    const [page, setPage] = useState(1)

    const load = useCallback(
        () => loadListeningHistory(
            {
                page,
                page_size: PAGE_SIZE,
            },
            generation,
        ),
        [page, generation],
    )

    const query = useApiQuery(load)

    const reload = query.reload

    useEffect(() => {
        return subscribeToListeningHistory(reload)
    }, [reload])

    return (
        <section className="page history-page">
            <h1>История прослушивания</h1>

            <p className="muted">
                Недавно прослушанные композиции
            </p>

            {query.status === 'loading' && (
                <p className="muted" role="status">
                    Загрузка истории...
                </p>
            )}

            {query.status === 'error' && (
                <div className="error" role="alert">
                    <p>{query.error.message}</p>

                    {query.error.kind !==
                        'unauthorized' && (
                        <Button onClick={reload}>
                            Повторить
                        </Button>
                    )}
                </div>
            )}

            {query.status === 'success' && (
                <>
                    {query.data.items.length === 0 ? (
                        <p
                            className="muted"
                            role="status"
                        >
                            История прослушивания
                            пока пуста.
                        </p>
                    ) : (
                        <HistoryList
                            items={query.data.items}
                        />
                    )}

                    <HistoryPagination
                        page={query.data.page}
                        pageSize={query.data.page_size}
                        total={query.data.total}
                        isLoading={false}
                        onPageChange={setPage}
                    />
                </>
            )}
        </section>
    )
}

export default function HistoryPage() {
    const generation = useSessionGeneration()

    if (!session.getToken()) {
        return null
    }

    return (
        <HistoryContent
            key={generation}
            generation={generation}
        />
    )
}