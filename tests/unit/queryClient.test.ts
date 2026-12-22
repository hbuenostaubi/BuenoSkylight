import { afterEach, describe, expect, it, vi } from 'vitest'
import { MutationObserver, onlineManager } from '@tanstack/react-query'
import { createQueryClient } from '../../src/renderer/src/api/queryClient'

// The kiosk's queries/mutations are local IPC calls. A browser `offline` event
// (Wi-Fi drop on the Pi) must not pause them — that made chore taps do nothing.
describe('renderer query client', () => {
  afterEach(() => onlineManager.setOnline(true))

  it('runs mutations while the browser reports offline', async () => {
    onlineManager.setOnline(false)
    const client = createQueryClient()
    const fn = vi.fn(async (input: { choreId: string }) => ({ ok: input.choreId }))
    const observer = new MutationObserver(client, { mutationFn: fn })
    await expect(observer.mutate({ choreId: 'c1' })).resolves.toEqual({ ok: 'c1' })
    expect(fn).toHaveBeenCalledTimes(1)
    expect(client.getMutationCache().getAll().every((m) => !m.state.isPaused)).toBe(true)
  })

  it('fetches queries while the browser reports offline', async () => {
    onlineManager.setOnline(false)
    const client = createQueryClient()
    const data = await client.fetchQuery({ queryKey: ['choresDay', '2026-12-22'], queryFn: async () => ['row'] })
    expect(data).toEqual(['row'])
  })
})
