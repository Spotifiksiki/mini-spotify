import { redirect } from "react-router";
import { session, restoreSession } from '../api'

export async function requireAuth() {
    await restoreSession()
    return session.getToken() ? null : redirect('/login')
}

export async function redirectIfAuthenticated() {
    await restoreSession()
    return session.getToken() ? redirect('/catalog') : null
}

export async function restoreOnStart() {
    await restoreSession()
    return null
}