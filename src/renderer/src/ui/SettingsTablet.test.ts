// Turning the tablet view on. It is opened with a code in its address, and with no code it
// serves nobody, so switching it on is what makes one.
import { describe, expect, it } from 'vitest'
import type { CompanionSettings } from '../../../shared/show'
import { tabletOn } from './SettingsTablet'

const tablet = (patch: Partial<CompanionSettings> = {}): CompanionSettings => ({ enabled: false, port: 8787, token: '', ...patch })

describe('turning the tablet view on and off', () => {
  it('makes a code when it is turned on without one', () => {
    const change = tabletOn(tablet(), true)
    expect(change.enabled).toBe(true)
    expect(change.token).toMatch(/^[0-9a-f]{8}$/)
  })

  it('makes a different code each time', () => {
    expect(tabletOn(tablet(), true).token).not.toBe(tabletOn(tablet(), true).token)
  })

  it('keeps the code it has: a tablet already pointed at it still opens', () => {
    expect(tabletOn(tablet({ token: 'abcd1234' }), true)).toEqual({ enabled: true })
  })

  it('turns off without making or losing a code', () => {
    expect(tabletOn(tablet({ enabled: true, token: 'abcd1234' }), false)).toEqual({ enabled: false })
    expect(tabletOn(tablet({ enabled: true }), false)).toEqual({ enabled: false })
  })
})
