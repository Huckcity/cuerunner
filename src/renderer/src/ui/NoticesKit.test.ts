// What a note says a time and a count with. A note is read at a glance in a dark booth, so
// when something happened is said against today ("at 21:14 today"), and how often as a word.
import { describe, it, expect } from 'vitest'
import { clock, RANKS, times, when } from './NoticesKit'

/** A moment on this machine's own calendar, so the test reads the same in any time zone. */
const local = (year: number, month: number, day: number, hour = 12, minute = 0): number => new Date(year, month - 1, day, hour, minute).getTime()
const weekday = (ms: number): string => new Date(ms).toLocaleDateString(undefined, { weekday: 'long' })

/** A Sunday evening in the booth. */
const NOW = local(2026, 12, 6, 21, 30)

describe('how much a note asks', () => {
  it('puts what must be answered first, then what failed, then what can wait', () => {
    expect(RANKS).toEqual(['decide', 'failed', 'wait'])
  })
})

describe('a time of day as the booth clock shows it', () => {
  it('is twenty-four hours with both figures of each, whatever the machine’s own habit', () => {
    expect(clock(local(2026, 12, 6, 21, 14))).toBe('21:14')
    expect(clock(local(2026, 12, 6, 9, 5))).toBe('09:05')
    expect(clock(local(2026, 12, 6, 0, 0))).toBe('00:00')
  })
})

describe('when something happened, the way it would be said', () => {
  it('says the time today', () => {
    expect(when(local(2026, 12, 6, 21, 14), NOW)).toBe('at 21:14 today')
    expect(when(local(2026, 12, 6, 0, 1), NOW)).toBe('at 00:01 today')
  })

  it('says yesterday by the calendar, not by the hours between', () => {
    expect(when(local(2026, 12, 5, 23, 58), NOW)).toBe('at 23:58 yesterday')
    expect(when(local(2026, 12, 5, 23, 58), local(2026, 12, 6, 0, 3))).toBe('at 23:58 yesterday')
  })

  it('names the weekday for the rest of the last week', () => {
    for (const back of [2, 4, 6]) {
      const at = local(2026, 12, 6 - back, 19, 45)
      expect(when(at, NOW)).toBe(`on ${weekday(at)} at 19:45`)
    }
  })

  it('gives the date from a week back, with the year only when it is not this one', () => {
    const lastWeek = when(local(2026, 11, 29, 19, 45), NOW)
    expect(lastWeek).toMatch(/^on .*29.* at 19:45$/)
    expect(lastWeek).not.toContain('2026')
    const lastYear = when(local(2025, 3, 14, 8, 0), NOW)
    expect(lastYear).toMatch(/^on .*14.* at 08:00$/)
    expect(lastYear).toContain('2025')
  })

  it('reads against the clock on the wall when it is not given one', () => {
    const justNow = Date.now()
    expect(when(justNow)).toBe(`at ${clock(justNow)} today`)
  })
})

describe('how often', () => {
  it('says once and twice as words, and counts from three', () => {
    expect(times(1)).toBe('once')
    expect(times(2)).toBe('twice')
    expect(times(3)).toBe('3 times')
    expect(times(40)).toBe('40 times')
  })
})
