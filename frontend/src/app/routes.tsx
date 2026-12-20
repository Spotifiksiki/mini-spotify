import { redirect } from "react-router";
import type { RouteObject } from 'react-router'
import Layout from "../components/layout/Layout";
import CatalogPage from "../pages/CatalogPage";
import DiscoverPage from "../pages/DiscoverPage";
import HistoryPage from "../pages/HistoryPage";
import RecommendationsPage from '../pages/RecommendationsPage'
import FavoritesPage from '../pages/FavoritesPage'
import LoginPage from "../pages/LoginPage";
import NotFoundPage from "../pages/NotFoundPage";
import ProfilePage from '../pages/ProfilePage'
import RegisterPage from "../pages/RegisterPage";
import RouteErrorPage from "../pages/RouteErrorPage";
import PlaylistPage from '../pages/PlaylistPage'
import PlaylistsPage from '../pages/PlaylistsPage'
import { redirectIfAuthenticated, requireAuth, restoreOnStart } from "./guards";

export const routes: RouteObject[] = [
    {
        path: '/',
        element: <Layout/>,
        hydrateFallbackElement: <p className="layout__content" role="status">Проверяем сессию…</p>,
        errorElement: <RouteErrorPage/>,
        loader: restoreOnStart,
        children: [
            { index: true, loader:() => redirect('/catalog') },
            { path: 'playlists', loader: requireAuth, element: <PlaylistsPage/> },
            { path: 'playlists/:playlistId', loader: requireAuth, element: <PlaylistPage/> },
            { path: 'favorites', loader: requireAuth, element: <FavoritesPage/> },
            { path: 'login', loader: redirectIfAuthenticated, element: <LoginPage/> },
            { path: 'register', loader: redirectIfAuthenticated, element: <RegisterPage/> },
            { path: 'profile', loader: requireAuth, element: <ProfilePage/> },
            { path: 'catalog', loader: requireAuth, element: <CatalogPage/> },
            ...(import.meta.env.VITE_AI_DISCOVERY_ENABLED === 'true'
                ? [{ path: 'discover', loader: requireAuth, element: <DiscoverPage/> }]
                : []),
            { path: 'history', loader: requireAuth, element: <HistoryPage/> },
            { path: 'recommendations', loader: requireAuth, element: <RecommendationsPage/> },
            { path: '*', element: <NotFoundPage/> },
        ]
    }
]
