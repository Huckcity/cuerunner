// Whether AppKit really skips its "reopen windows?" alert can only be seen on a Mac that has
// crash history, and `e2e/relaunch-after-crash.spec.ts` makes that history on the hosted Mac.
// What is pinned here is the contract with the OS: the key AppKit reads, its type and value,
// and that no other platform is touched.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ignoreSavedWindowState, IGNORE_SAVED_WINDOW_STATE } from './windowRestore'

const { setUserDefault } = vi.hoisted(() => ({ setUserDefault: vi.fn() }))

vi.mock('electron', () => ({ systemPreferences: { setUserDefault } }))

describe('ignoreSavedWindowState', () => {
  beforeEach(() => setUserDefault.mockClear())

  it("tells AppKit on a Mac to ignore the app's saved window state", () => {
    ignoreSavedWindowState('darwin')

    expect(setUserDefault).toHaveBeenCalledTimes(1)
    expect(setUserDefault).toHaveBeenCalledWith('ApplePersistenceIgnoreState', 'boolean', true)
    expect(IGNORE_SAVED_WINDOW_STATE).toBe('ApplePersistenceIgnoreState')
  })

  it('leaves Windows and Linux alone', () => {
    ignoreSavedWindowState('win32')
    ignoreSavedWindowState('linux')

    expect(setUserDefault).not.toHaveBeenCalled()
  })
})
