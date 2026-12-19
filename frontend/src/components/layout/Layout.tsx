import { useEffect, useSyncExternalStore } from "react";
import { Outlet, useNavigate } from "react-router";
import { session } from "../../api";
import Navbar from "./Navbar";
import { PlayerProvider, PlayerBar } from '../../features/player'
import { useSession } from '../../app/useSession'

export default function Layout() {
    const generation = useSyncExternalStore(session.subscribe, session.getGeneration)
    const navigate = useNavigate()
    const { isAuthenticated } = useSession()

    useEffect(
        () =>
            session.onExpired(() => {
                void navigate('/login', { replace: true, state: { reason: 'expired' }})
            }),
        [navigate],
    )

    return(
        <PlayerProvider>
            <div className={
                isAuthenticated
                    ? 'layout layout--authenticated'
                    : 'layout'
            }>
                <Navbar/>
                <main className="layout__content">
                    <Outlet key={generation}/>
                </main>
                {isAuthenticated && (
                    <footer className="layout__player" aria-label="Player">
                        <PlayerBar/>
                    </footer>
                )}
            </div>
        </PlayerProvider>
    )
}