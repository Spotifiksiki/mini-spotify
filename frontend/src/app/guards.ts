import { redirect } from "react-router";
import { session } from '../api'

export function requireAuth() {
    return session.getToken() ? null : redirect('/login')
}

export function redirectIfAuthenticated() {
    return session.getToken() ? redirect('/catalog') : null
}