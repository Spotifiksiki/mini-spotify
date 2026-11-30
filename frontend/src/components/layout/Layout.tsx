import { useEffect } from "react";
import { Outlet, useNavigate } from "react-router";
import { session, startAuthLifecycle } from "../../api";
import Navbar from "./Navbar";

export default function Layout() {
    const navigate = useNavigate()

    useEffect(() => startAuthLifecycle(), [])

    useEffect(
        () =>
            session.onExpired(() => {
                void navigate('/login', { replace: true, state: { reason: 'expired' }})
            }),
        [navigate],
    )

    return(
        <div>
            <Navbar/>
            <main className="layout__content">
                <Outlet/>
            </main>
            <footer className="layout__player" aria-label="Player">
                <span className="muted">Плеер будет здесь</span>
            </footer>
        </div>
    )
}