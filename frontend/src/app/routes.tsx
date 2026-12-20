import RecommendationsPage from '../pages/RecommendationsPage'
import { createBrowserRouter, redirect } from "react-router";
import Layout from "../components/layout/Layout";
import CatalogPage from "../pages/CatalogPage";
import LoginPage from "../pages/LoginPage";
import NotFoundPage from "../pages/NotFoundPage";
import RegisterPage from "../pages/RegisterPage";
import RouteErrorPage from "../pages/RouteErrorPage";
import { redirectIfAuthenticated, requireAuth, restoreOnStart } from "./guards";

export const router = createBrowserRouter([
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
            { path: 'catalog', loader: requireAuth, element: <CatalogPage/> },
            { path: 'recommendations', loader: requireAuth, element: <RecommendationsPage/> },
            { path: '*', element: <NotFoundPage/> },
        ]
    }
])
