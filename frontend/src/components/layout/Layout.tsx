import { useEffect } from "react";
import { Outlet, useNavigate } from "react-router";
import { session } from "../../api";
import Navbar from "./Navbar";
import { PlayerProvider } from '../../features/player'

export default function Layout() {
    const navigate = useNavigate()

    useEffect(
        () =>
            session.onExpired(() => {
                void navigate('/login', { replace: true, state: { reason: 'expired' }})
            }),
        [navigate],
    )

    return(
        <PlayerProvider>
            <div>
                <Navbar/>
                <main className="layout__content">
                    <Outlet/>
                </main>
                <footer className="layout__player" aria-label="Player">
                    <span className="muted">Плеер будет здесь</span>
                </footer>
            </div>
        </PlayerProvider>
    )
}