import { NavLink, useNavigate } from "react-router";
import { api, toApiError } from '../../api';
import { useSession } from "../../app/useSession";

const linkClass = ({ isActive }: { isActive: boolean }) => (isActive ? 'nav-link nav-link--active' : 'nav-link')

export default function Navbar(){
    const { isAuthenticated } = useSession()
    const navigate = useNavigate()

    async function handleLogout(){
        try {
            await api.logoutUser()
            void navigate('/login')
        } catch (error) {
            void navigate('/login', { state: { reason: 'logout_failed', message: toApiError(error).message } })
        }
    }

    return(
        <header className="navbar">
            <NavLink to="/" className="navbar__brand">
                Mini-Spotify
            </NavLink>
            <nav className="navbar__links" aria-label="Main navigation">
                {isAuthenticated ? (
                    <>
                        <NavLink to="/profile" className={linkClass}>
                            Профиль
                        </NavLink>
                        <NavLink to="/catalog" className={linkClass}>
                            Каталог
                        </NavLink>
                        {import.meta.env.VITE_AI_DISCOVERY_ENABLED === 'true' && (
                            <NavLink to="/discover" className={linkClass}>AI Discovery</NavLink>
                        )}
                        <NavLink to="/history" className={linkClass}>
                            История
                        </NavLink>
                        <NavLink to="/playlists" className={linkClass}>Плейлисты</NavLink>
                        <NavLink to="/favorites" className={linkClass}>Избранное</NavLink>
                        <NavLink to="/recommendations" className={linkClass}>Popular / Similar</NavLink>
                        <button type="button" className="button button--ghost" onClick={() => void handleLogout()}>
                            Выйти
                        </button>
                    </>
                ) : (
                    <>
                        <NavLink to="/login" className={linkClass}>
                            Вход
                        </NavLink>
                        <NavLink to="/register" className={linkClass}>
                            Регистрация
                        </NavLink>
                    </>
                )}
            </nav>
        </header>
    )
}
