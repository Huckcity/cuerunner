// Send it now: the cue's message out of the panel without running the cue, and what happened
// to it, said beside the button in the wire's own words when it did not go.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { SendNow } from './sends-kit'
import { button, press, stage, type Stage } from '../../../../test/cueHands'

describe('Send it now', () => {
  let on: Stage

  beforeEach(() => { on = stage() })
  afterEach(() => {
    on.close()
    vi.useRealTimers()
  })

  const send = (): HTMLButtonElement => button(on.container, 'Send it now')
  const result = (): HTMLElement | null => on.container.querySelector('[role="status"]')

  it('sends once, and says it was sent', async () => {
    const wire = vi.fn(async () => ({ ok: true }))
    await on.show(<SendNow send={wire} />)
    expect(result()).toBeNull()

    await press(send())

    expect(wire).toHaveBeenCalledTimes(1)
    expect(result()?.textContent).toBe('Sent')
    expect(result()?.dataset.ok).toBe('true')
  })

  it('says why a send did not leave, in the socket’s words', async () => {
    await on.show(<SendNow send={async () => ({ ok: false, error: 'getaddrinfo ENOTFOUND desk' })} />)
    await press(send())

    expect(result()?.textContent).toBe('Not sent: getaddrinfo ENOTFOUND desk')
    expect(result()?.dataset.ok).toBe('false')
  })

  it('says a fault as a failure rather than throwing it at the window', async () => {
    await on.show(<SendNow send={async () => { throw new Error('the port went away') }} />)
    await press(send())

    expect(result()?.textContent).toBe('Not sent: the port went away')
    // The button is back: the next try is one press away.
    expect(send().disabled).toBe(false)
  })

  it('lets "Sent" go after a moment, and leaves a failure standing until the next try', async () => {
    vi.useFakeTimers()
    let ok = true
    await on.show(<SendNow send={async () => (ok ? { ok: true } : { ok: false, error: 'no route to host' })} />)

    await press(send())
    expect(result()?.textContent).toBe('Sent')
    act(() => { vi.advanceTimersByTime(2500) })
    expect(result()).toBeNull()

    ok = false
    await press(send())
    act(() => { vi.advanceTimersByTime(60_000) })
    expect(result()?.textContent).toBe('Not sent: no route to host')
  })

  it('is not offered with nothing to send, and says what is missing', async () => {
    const wire = vi.fn(async () => ({ ok: true }))
    await on.show(<SendNow send={wire} blocked="Choose a message first" />)

    expect(send().disabled).toBe(true)
    expect(send().title).toBe('Choose a message first')
    await press(send())
    expect(wire).not.toHaveBeenCalled()
  })
})
