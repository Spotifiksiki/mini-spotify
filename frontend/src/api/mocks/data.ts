import type { LoginRequest, Track, User } from "../types";
import tracks from './tracks.json'

export interface MockUser extends User {
    password: string
}

export const DEMO_CREDENTIALS = {
    email: 'demo@example.com',
    password: 'password123',
} satisfies LoginRequest

export const MOCK_USERS: MockUser[] = [
    {
        id: '00000000-0000-4000-8000-00000000a001',
        ...DEMO_CREDENTIALS,
        login: 'Demo',
    },
    {
        id: '00000000-0000-4000-8000-00000000a002',
        email: 'ilya@example.com',
        password: 'password123',
        login: 'Илья',
  },
]

export const MOCK_TRACKS: Track[] = tracks
