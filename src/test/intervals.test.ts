import { afterEach, describe, expect, it, vi } from 'vitest'
import { trackIntervals } from './intervals'

afterEach(() => { vi.useRealTimers() })

describe('the intervals a test file leaves running', () => {
  it('stops every one of them, and no longer fires', () => {
    vi.useFakeTimers()
    const scope = { setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval }
    const stopAll = trackIntervals(scope)
    const tick = vi.fn()
    scope.setInterval(tick, 25)
    scope.setInterval(tick, 40)
    vi.advanceTimersByTime(50)
    expect(tick).toHaveBeenCalledTimes(3)

    stopAll()
    vi.advanceTimersByTime(1000)

    expect(tick).toHaveBeenCalledTimes(3)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('is what the setup file has put in place of the global one', () => {
    // Without it the show clock outlives the window it reads (see intervals.ts).
    expect(globalThis.setInterval.name).toBe('trackedSetInterval')
  })
})
