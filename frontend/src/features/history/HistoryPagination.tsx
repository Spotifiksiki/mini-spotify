import { Button } from '../../components/ui'

interface HistoryPaginationProps {
    page: number
    pageSize: number
    total: number
    isLoading: boolean
    onPageChange: (page: number) => void
}

export function HistoryPagination({
    page,
    pageSize,
    total,
    isLoading,
    onPageChange,
}: HistoryPaginationProps) {
    const totalPages = Math.max(
        1,
        Math.ceil(total / pageSize),
    )

    if (totalPages <= 1) {
        return null
    }

    return (
        <nav
            className="history-pagination"
            aria-label="Страницы истории"
        >
            <Button
                variant="secondary"
                disabled={isLoading || page <= 1}
                onClick={() => onPageChange(page - 1)}
            >
                Назад
            </Button>

            <span className="muted">
                Страница {page} из {totalPages}
            </span>

            <Button
                disabled={
                    isLoading ||
                    page >= totalPages
                }
                onClick={() => onPageChange(page + 1)}
            >
                Далее
            </Button>
        </nav>
    )
}