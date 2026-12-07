import type { LoginRequest, Track, User } from "../types";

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

const trackId = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

function track(
    n: number,
    title: string,
    artist: string,
    album: string,
    genre: string,
    durationSeconds: number,
): Track {
    return {
        id: trackId(n),
        title,
        artist,
        album,
        genre,
        duration_ms: durationSeconds * 1000,
        cover_url: null,
        attribution: {
            creator: artist,
            source_url: `https://example.org/tracks/${n}`,
            license: 'CC BY 4.0',
            license_url: 'https://creativecommons.org/licenses/by/4.0/',
        },
    }
}

export const MOCK_TRACKS: Track[] = [
    track(1, 'Утренний туман', 'Северный ветер', 'Рассвет', 'ambient', 214),
    track(2, 'Ночная трасса', 'Неоновый мост', 'Город огней', 'synthwave', 187),
    track(3, 'Пыль дорог', 'Рыжий лис', 'Лесные истории', 'folk', 243),
    track(4, 'Стеклянное море', 'Северный ветер', 'Рассвет', 'ambient', 301),
    track(5, 'Бит на кухне', 'Лампа и Ко', 'Домашние сессии', 'lo-fi', 156),
    track(6, 'Электричка в семь', 'Неоновый мост', 'Город огней', 'synthwave', 199),
    track(7, 'Тихий двор', 'Лампа и Ко', 'Домашние сессии', 'lo-fi', 172),
    track(8, 'Костёр у реки', 'Рыжий лис', 'Лесные истории', 'folk', 228),
    track(9, 'Гроза в июле', 'Три грозы', 'Лето', 'rock', 265),
    track(10, 'Пульс', 'Три грозы', 'Лето', 'rock', 208),
    track(11, 'Полярный круг', 'Северный ветер', 'Рассвет', 'ambient', 342),
    track(12, 'Слайды и пыль', 'Лампа и Ко', 'Домашние сессии', 'lo-fi', 144),
]
