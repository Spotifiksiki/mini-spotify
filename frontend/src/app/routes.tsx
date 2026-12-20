import { redirect } from "react-router";
import type { RouteObject } from 'react-router'
import Layout from "../components/layout/Layout";
import CatalogPage from "../pages/CatalogPage";
import HistoryPage from "../pages/HistoryPage";
import LoginPage from "../pages/LoginPage";
import NotFoundPage from "../pages/NotFoundPage";
import ProfilePage from '../pages/ProfilePage'
import RegisterPage from "../pages/RegisterPage";
import RouteErrorPage from "../pages/RouteErrorPage";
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
            { path: 'login', loader: redirectIfAuthenticated, element: <LoginPage/> },
            { path: 'register', loader: redirectIfAuthenticated, element: <RegisterPage/> },
            { path: 'profile', loader: requireAuth, element: <ProfilePage/> },
            { path: 'catalog', loader: requireAuth, element: <CatalogPage/> },
            { path: 'history', loader: requireAuth, element: <HistoryPage/> },
            { path: '*', element: <NotFoundPage/> },
        ]
    }
]
