import { isRouteErrorResponse, Link, useRouteError } from "react-router";

export default function RouteErrorPage() {
    const error = useRouteError()
    const text = isRouteErrorResponse(error)
        ? `${error.status} ${error.statusText}`
        : error instanceof Error
            ? error.message
            : 'Неизвестная ошибка'

    return(
        <section>
            <h1>Что-то пошло не так</h1>
            <p className="error">{text}</p>
            <Link to="/" className="button">На главную</Link>
        </section>
    )
}