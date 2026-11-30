import { redirect } from "react-router";
import { session, restoreSession } from '../api'

export async function requireAuth() {
    const result = await restoreSession()

    if (result.status === 'error') {
        throw result.error
    }

    return session.getToken()
        ? null
        : redirect('/login')
}

export async function redirectIfAuthenticated() {
    const result = await restoreSession()

    if (result.status === 'error') {
        throw result.error
    }

    return session.getToken()
        ? redirect('/catalog')
        : null
}

export async function restoreOnStart() {
    await restoreSession()
    return null
}