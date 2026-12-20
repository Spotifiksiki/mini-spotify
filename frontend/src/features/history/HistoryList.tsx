import { HistoryItem } from './HistoryItem'

import type {
    HistoryEntry,
} from './historyService'

interface HistoryListProps {
    items: HistoryEntry[]
}

export function HistoryList({
    items,
}: HistoryListProps) {
    return (
        <ul className="history-list">
            {items.map((entry) => (
                <HistoryItem
                    key={entry.event.id}
                    entry={entry}
                />
            ))}
        </ul>
    )
}