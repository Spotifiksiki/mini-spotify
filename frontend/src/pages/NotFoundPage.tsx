import { Link } from "react-router";

export default function NotFoundPage() {
    return(
        <section className="page">
            <h1>404 - страница не найдена</h1>
            <p className="muted">Данного адреса нет в приложении</p>
            <Link to="/" className="button">На главную</Link>
        </section>
    )
}