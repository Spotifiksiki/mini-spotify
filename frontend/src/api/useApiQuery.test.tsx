// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { useApiQuery } from './useApiQuery'

type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void; reject: (error: Error) => void }

function deferred<T>(): Deferred<T> {
    let resolve!: (value: T) => void
    let reject!: (error: Error) => void
    const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
    return { promise, resolve, reject }
}

let container: HTMLDivElement
let root: ReturnType<typeof createRoot>
let mounted: boolean
const status = () => container.querySelector('[data-state]')?.textContent

function Harness({ load }: { load: () => Promise<string> }) {
    const query = useApiQuery(load)
    return <><div data-state>{query.status === 'success' ? query.data : query.status}</div><button onClick={query.reload}>Retry</button></>
}

beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
    mounted = true
})

afterEach(async () => {
    if (mounted) await act(async () => root.unmount())
    container.remove()
})

it('shows loading for changed parameters and ignores stale results', async () => {
    const oldResult = deferred<string>()
    const newResult = deferred<string>()
    const oldLoad = () => oldResult.promise
    const newLoad = () => newResult.promise
    await act(async () => root.render(<Harness load={oldLoad} />))
    expect(status()).toBe('loading')
    await act(async () => root.render(<Harness load={newLoad} />))
    expect(status()).toBe('loading')
    await act(async () => oldResult.resolve('stale'))
    expect(status()).toBe('loading')
    await act(async () => newResult.resolve('current'))
    expect(status()).toBe('current')
})

it('shows an error, retries, and ignores completion after unmount', async () => {
    const first = deferred<string>()
    const second = deferred<string>()
    const third = deferred<string>()
    const queue = [first, second, third]
    const load = () => queue.shift()!.promise
    await act(async () => root.render(<Harness load={load} />))
    await act(async () => first.reject(new Error('offline')))
    expect(status()).toBe('error')
    await act(async () => container.querySelector('button')!.click())
    expect(status()).toBe('loading')
    await act(async () => second.resolve('tracks'))
    expect(status()).toBe('tracks')
    await act(async () => container.querySelector('button')!.click())
    await act(async () => root.unmount())
    mounted = false
    await act(async () => third.resolve('late'))
    expect(container.textContent).toBe('')
})
