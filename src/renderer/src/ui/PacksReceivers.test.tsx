// The receivers on the Packs page: finding them on the network, and what this computer
// holds to be let into one. Both are answered by main, so these tests drive the bridge the
// window talks through and hold what the operator is told: that it looks only when asked,
// that "nobody answered" and "could not look" are different sentences, that a password is
// held without saying what it is, why one was refused, and that the certificate a first
// connection saw turns up without the receiver being opened a second time.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Packs } from './Packs'
import { useStore } from '../store'
import { DEFAULT_POLL_MS, DEFAULT_TIMEOUT_MS, defaultShowSettings } from '../../../shared/show'
import type { ServiceStatus, TelemetrySource } from '../../../shared/show'
import type { EwDxCredentialResult, EwDxCredentialStatus, EwDxDiscoverResult, EwDxFound } from '../../../shared/ipc/show'

const AT = 1_700_000_000_000
const FRESH = useStore.getState()

const FINGERPRINT =
  '8D:24:BA:47:B0:EE:13:37:DF:E1:5A:A8:85:9D:D2:D7:7E:68:9D:9F:C4:6A:9C:FF:CB:30:21:12:A1:44:56:F1'

const em4: EwDxFound = {
  address: '192.168.0.194',
  port: 443,
  name: 'EWDXEM4D-001B663BDD13',
  product: 'EWDX4CHDS',
  model: 'EW-DX EM 4 Dante',
  serial: '5364000906'
}

const rackA = (target = '192.168.0.194'): TelemetrySource => ({
  id: 'rack-a', label: 'Rack A', kind: 'ew-dx', target, pollMs: DEFAULT_POLL_MS, timeoutMs: DEFAULT_TIMEOUT_MS
})

const wireless = (overrides: Partial<ServiceStatus> = {}): ServiceStatus => ({
  id: 'rf', label: 'Wireless', state: 'running', detail: 'polling Rack A', since: AT, ...overrides
})

const none: EwDxCredentialStatus = { hasPassword: false, encrypted: true, fingerprint: null, serial: null, moved: null }
const held: EwDxCredentialStatus = { hasPassword: true, encrypted: true, fingerprint: FINGERPRINT, serial: null, moved: null }

let container: HTMLDivElement
let root: Root
const bridge = () => window.cuerunner.show

// jsdom draws nothing, so it has nothing to scroll: an open word or menu asks to be brought into view.
beforeAll(() => { Element.prototype.scrollIntoView = () => {} })

beforeEach(() => {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  useStore.setState(FRESH, true)
  // Each test starts from a computer that holds nothing, on a network with nobody on it.
  vi.mocked(bridge().ewDxDiscover).mockReset()
  vi.mocked(bridge().ewDxCredentials).mockReset()
  vi.mocked(bridge().ewDxSetPassword).mockReset()
  vi.mocked(bridge().ewDxTrustAgain).mockReset()
  vi.mocked(bridge().ewDxForget).mockReset()
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.useRealTimers()
  useStore.setState(FRESH, true)
})

async function show(sources: TelemetrySource[] = [], services: ServiceStatus[] = [wireless()]): Promise<void> {
  const defaults = defaultShowSettings()
  await act(async () => {
    useStore.setState({ showSettings: { ...defaults, rf: { ...defaults.rf, sources } }, showServices: services })
    root.render(<Packs />)
  })
}

const sources = (): TelemetrySource[] => useStore.getState().showSettings.rf.sources
const text = (): string => container.textContent ?? ''
const click = (el: Element): Promise<void> => act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })) })

function button(name: string, within: ParentNode = container): HTMLButtonElement {
  const found = [...within.querySelectorAll('button')].find(each => each.textContent === name)
  if (found === undefined) throw new Error(`no “${name}” to press`)
  return found
}
const offered = (name: string): boolean => [...container.querySelectorAll('button')].some(each => each.textContent === name)

function choice(name: string): HTMLElement {
  const found = [...container.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(each => each.querySelector('b')?.textContent === name)
  if (found === undefined) throw new Error(`no “${name}” in the menu`)
  return found
}

/** What is said about looking for receivers: one sentence, or nothing. */
const said = (): string | null => container.querySelector('.rd-pk-found-say')?.textContent ?? null
/** The receivers a look turned up and is offering, each as the sentence on its row. */
const found = (): string[] => [...container.querySelectorAll('.rd-rows > div.rd-row .rd-row-say')].map(el => el.textContent ?? '')

const sheet = (): HTMLElement | null => container.querySelector<HTMLElement>('[role="dialog"]')
function open(): HTMLElement {
  const up = sheet()
  if (up === null) throw new Error('no receiver is open')
  return up
}
/** Opens a receiver by pressing its row, and waits for what this computer holds for it. */
async function openReceiver(name: string): Promise<void> {
  const row = [...container.querySelectorAll<HTMLElement>('button.rd-pk-rx')].find(each => each.querySelector('b')?.textContent === name)
  if (row === undefined) throw new Error(`no receiver called “${name}”`)
  await click(row)
}
const password = (): HTMLInputElement | null => open().querySelector<HTMLInputElement>('input[aria-label="Receiver password"]')
/** What is known of the open receiver: what each thing is called, and what is said of it. */
function known(): Record<string, HTMLElement> {
  const names = [...open().querySelectorAll('.rd-pk-read dt')].map(el => el.textContent ?? '')
  const values = [...open().querySelectorAll<HTMLElement>('.rd-pk-read dd')]
  return Object.fromEntries(names.map((name, index) => [name, values[index]]))
}

// React keeps its own record of a field's value, so it is set past that, as a keystroke would.
async function type(input: HTMLInputElement, value: string): Promise<void> {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const key = (el: Element, name: string): Promise<void> =>
  act(async () => { el.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true })) })

describe('looking for receivers on the network', () => {
  const discover = () => vi.mocked(bridge().ewDxDiscover)

  it('looks only when asked, and says so while it does', async () => {
    let finish: (result: EwDxDiscoverResult) => void = () => undefined
    discover().mockReturnValue(new Promise(resolve => { finish = resolve }))
    await show()

    // Opening the page puts nothing on the network, and has nothing to say about looking.
    expect(discover()).not.toHaveBeenCalled()
    expect(said()).toBeNull()

    await click(button('Look for receivers'))

    expect(discover()).toHaveBeenCalledTimes(1)
    expect(said()).toBe('Looking on the network…')
    expect(button('Look for receivers').disabled).toBe(true)

    await act(async () => finish({ receivers: [], error: null }))
    expect(button('Look for receivers').disabled).toBe(false)
  })

  it('offers each receiver it found, by model and address, and adds one waiting for its password', async () => {
    discover().mockResolvedValue({ receivers: [em4], error: null })
    await show()

    await click(button('Look for receivers'))
    expect(found()).toEqual(['Found a EW-DX EM 4 Dante at 192.168.0.194.'])

    await click(button('Add'))

    expect(sources()).toMatchObject([{ label: 'EW-DX EM 4 Dante', kind: 'ew-dx', target: '192.168.0.194', pollMs: DEFAULT_POLL_MS, timeoutMs: DEFAULT_TIMEOUT_MS }])
    // It has told us everything but its password, so it opens with the cursor there.
    expect(open().querySelector('h2')?.textContent).toBe('EW-DX EM 4 Dante')
    expect(document.activeElement).toBe(password())
    // And it is not offered a second time.
    expect(found()).toEqual([])
    expect(offered('Add')).toBe(false)
  })

  it('does not offer a receiver that is already here, however its address was typed', async () => {
    discover().mockResolvedValue({ receivers: [em4], error: null })
    await show([rackA('https://192.168.0.194')])

    await click(button('Look for receivers'))

    expect(found()).toEqual([])
    expect(said()).toBe('Every receiver that answered is already here.')
  })

  it('says nobody answered, when the network was there and no receiver was', async () => {
    discover().mockResolvedValue({ receivers: [], error: null })
    await show()

    await click(button('Look for receivers'))

    expect(said()).toBe('No receivers answered. They need to be on the same network as this computer.')
  })

  it('says it could not look, which is not the same as nobody being there', async () => {
    discover().mockResolvedValue({ receivers: [], error: 'this computer is not on a network' })
    await show()

    await click(button('Look for receivers'))

    expect(said()).toBe('Could not look: this computer is not on a network')
  })

  it('treats a look that failed outright as one that could not be made, and can look again', async () => {
    discover().mockRejectedValueOnce(new Error('the bridge fell over'))
    await show()
    await click(button('Look for receivers'))
    expect(said()).toBe('Could not look: the bridge fell over')

    discover().mockResolvedValue({ receivers: [em4], error: null })
    await click(button('Look for receivers'))

    expect(found()).toEqual(['Found a EW-DX EM 4 Dante at 192.168.0.194.'])
  })

  it('looks from the page of a show that already has receivers, and says so on the button', async () => {
    let finish: (result: EwDxDiscoverResult) => void = () => undefined
    discover().mockReturnValue(new Promise(resolve => { finish = resolve }))
    await show([rackA('10.0.0.9')])

    await click(button('Look for receivers'))
    expect(button('Looking…').disabled).toBe(true)

    await act(async () => finish({ receivers: [em4], error: null }))
    expect(found()).toEqual(['Found a EW-DX EM 4 Dante at 192.168.0.194.'])
  })

  it('takes one that does not announce itself by its address, typed by hand', async () => {
    await show()

    await click(button('Add one by hand'))
    await click(choice('A Sennheiser EW-DX receiver'))

    // It has no address yet, so that is the word that is open.
    const address = open().querySelector<HTMLInputElement>('input[aria-label="192.168.0.50"]')!
    expect(document.activeElement).toBe(address)
    await type(address, '192.0.2.10')
    await key(address, 'Enter')

    expect(sources()).toMatchObject([{ label: 'EW-DX receiver', kind: 'ew-dx', target: '192.0.2.10' }])
    expect(open().querySelector('.rd-pk-sentence')?.textContent).toBe('EW-DX receiver is a Sennheiser EW-DX receiver at 192.0.2.10. ')
  })
})

describe('what this computer holds for an EW-DX receiver', () => {
  const credentials = () => vi.mocked(bridge().ewDxCredentials)

  it('asks a computer that holds nothing for the password, and says where it comes from', async () => {
    await show([rackA()])
    await openReceiver('Rack A')

    expect(password()!.type).toBe('password')
    expect(text()).toContain('The password is set in Sennheiser WSM, where third-party access is turned on.')
    expect(known()).toEqual({})
  })

  it('keeps Save out of reach until something has been typed', async () => {
    await show([rackA()])
    await openReceiver('Rack A')
    expect(button('Save').disabled).toBe(true)

    await type(password()!, 'a password')

    expect(button('Save').disabled).toBe(false)
  })

  it('saves the password, and says one is held without saying what it is', async () => {
    vi.mocked(bridge().ewDxSetPassword).mockResolvedValue({ ok: true, ...held, fingerprint: null })
    await show([rackA()])
    await openReceiver('Rack A')

    await type(password()!, 'Correct-horse')
    await click(button('Save'))

    expect(bridge().ewDxSetPassword).toHaveBeenCalledWith('rack-a', 'Correct-horse')
    expect(text()).toContain('This computer holds its password.')
    // Nowhere on the page, in a box or out of one.
    expect(password()).toBeNull()
    expect(container.innerHTML).not.toContain('Correct-horse')
    expect(text()).not.toContain('third-party access')
  })

  it('saves on Enter as well', async () => {
    vi.mocked(bridge().ewDxSetPassword).mockResolvedValue({ ok: true, ...held })
    await show([rackA()])
    await openReceiver('Rack A')

    await type(password()!, 'Correct-horse')
    await key(password()!, 'Enter')

    expect(bridge().ewDxSetPassword).toHaveBeenCalledTimes(1)
    expect(bridge().ewDxSetPassword).toHaveBeenCalledWith('rack-a', 'Correct-horse')
  })

  it('says why a password was refused, under the box, and keeps what was typed', async () => {
    const refused: EwDxCredentialResult = { ok: false, error: 'That password was refused' }
    vi.mocked(bridge().ewDxSetPassword).mockResolvedValue(refused)
    await show([rackA()])
    await openReceiver('Rack A')

    await type(password()!, 'Correct-horse')
    await click(button('Save'))

    expect(open().querySelector('[role="alert"]')?.textContent).toBe('That password was refused')
    expect(password()!.value).toBe('Correct-horse')
    expect(password()!.getAttribute('aria-invalid')).toBe('true')
    expect(text()).not.toContain('This computer holds its password.')

    // The reason is about what was in the box, so it goes when the box changes.
    await type(password()!, 'Correct-horse2')
    expect(open().querySelector('[role="alert"]')).toBeNull()
    expect(password()!.getAttribute('aria-invalid')).toBeNull()
  })

  it('changes a held password only when a new one is saved, and can keep the old one', async () => {
    credentials().mockResolvedValue(held)
    vi.mocked(bridge().ewDxSetPassword).mockResolvedValue({ ok: true, ...held })
    await show([rackA()])
    await openReceiver('Rack A')
    expect(password()).toBeNull()

    await click(button('Change it'))
    await type(password()!, 'half typed')
    await click(button('Keep the old one'))

    expect(bridge().ewDxSetPassword).not.toHaveBeenCalled()
    expect(text()).toContain('This computer holds its password.')

    await click(button('Change it'))
    // What was typed and given up is not still in the box.
    expect(password()!.value).toBe('')
    await type(password()!, 'A-new-one')
    await click(button('Save'))

    expect(bridge().ewDxSetPassword).toHaveBeenCalledWith('rack-a', 'A-new-one')
    expect(password()).toBeNull()
  })

  it('shows the certificate a connection has seen, short, with the whole of it on hover', async () => {
    credentials().mockResolvedValue(held)
    await show([rackA()])
    await openReceiver('Rack A')

    const shown = known().Certificate.querySelector<HTMLElement>('[title]')!
    expect(shown.textContent).toBe('8D:24:BA:47…56:F1')
    expect(shown.title).toBe(FINGERPRINT)
    expect(text()).toContain('Trust again if you replaced the receiver.')
  })

  it('looks again when the service moves, because the first connection is what sees the certificate', async () => {
    credentials().mockResolvedValueOnce({ ...held, fingerprint: null, serial: '5364000906' })
    await show([rackA()], [wireless({ state: 'starting', detail: '' })])
    await openReceiver('Rack A')
    expect(known().Certificate).toBeUndefined()

    credentials().mockResolvedValue({ ...held, serial: '5364000906' })
    await act(async () => { useStore.setState({ showServices: [wireless()] }) })

    expect(known().Certificate).toBeDefined()
  })

  it('forgets the certificate when told to trust again, and the row goes with it', async () => {
    credentials().mockResolvedValue({ ...held, serial: '5364000906' })
    vi.mocked(bridge().ewDxTrustAgain).mockResolvedValue({ ok: true, ...held, serial: '5364000906', fingerprint: null })
    await show([rackA()])
    await openReceiver('Rack A')

    await click(button('Trust again'))

    expect(bridge().ewDxTrustAgain).toHaveBeenCalledWith('rack-a')
    expect(known().Certificate).toBeUndefined()
    expect(known().Serial).toBeDefined()
  })

  it('says why when it could not trust again', async () => {
    credentials().mockResolvedValue({ ...held, serial: '5364000906' })
    vi.mocked(bridge().ewDxTrustAgain).mockResolvedValue({ ok: false, error: 'The receiver did not answer' })
    await show([rackA()])
    await openReceiver('Rack A')

    await click(button('Trust again'))

    expect(open().querySelector('[role="alert"]')?.textContent).toBe('The receiver did not answer')
    // Nothing was forgotten.
    expect(known().Certificate).toBeDefined()
  })

  it('shows which receiver it is by the serial on its label, whatever its address is today', async () => {
    credentials().mockResolvedValue({ ...held, serial: '5364000906' })
    await show([rackA()])
    await openReceiver('Rack A')

    expect(known().Serial.textContent).toBe('5364000906')
    expect(text()).not.toContain('It is now at')
  })

  it('says where the receiver was found when this computer followed it to a new address, and can take that address', async () => {
    credentials().mockResolvedValue({ ...held, serial: '5364000906', moved: { from: '192.168.0.194', to: '192.168.0.210' } })
    await show([rackA()])
    await openReceiver('Rack A')

    expect(text()).toContain('It is now at 192.168.0.210. The show still says 192.168.0.194.')

    await click(button('Use the new address'))

    expect(sources()[0].target).toBe('192.168.0.210')
    // The show and the receiver agree again, so there is nothing left to say.
    expect(text()).not.toContain('It is now at')
  })

  it('says nothing about a move once the show names another address, because that was the operator\'s word', async () => {
    credentials().mockResolvedValue({ ...held, serial: '5364000906', moved: { from: '192.168.0.194', to: '192.168.0.210' } })
    await show([rackA('10.9.9.9')])
    await openReceiver('Rack A')

    expect(known().Serial).toBeDefined()
    expect(text()).not.toContain('It is now at')
  })

  it('says so when the password is kept without a keychain', async () => {
    credentials().mockResolvedValue({ ...held, encrypted: false, fingerprint: null })
    await show([rackA()])
    await openReceiver('Rack A')

    expect(text()).toContain('Kept without encryption, because this computer has no keychain.')
  })

  it('does not mention a keychain when the password is kept in one', async () => {
    credentials().mockResolvedValue({ ...held, serial: '5364000906' })
    await show([rackA()])
    await openReceiver('Rack A')

    expect(text()).toContain('This computer holds its password.')
    expect(text()).not.toContain('Kept without encryption')
  })

  it('forgets what this computer held for a receiver when it is removed from the show', async () => {
    credentials().mockResolvedValue(held)
    await show([rackA()])
    await openReceiver('Rack A')

    await click(button('Remove this receiver'))

    expect(bridge().ewDxForget).toHaveBeenCalledWith('rack-a')
    expect(sources()).toEqual([])
    expect(sheet()).toBeNull()
  })

  it('asks no password of a receiver of another kind, and has nothing to forget when it goes', async () => {
    await show([{ ...rackA('/readings.json'), kind: 'file' }])
    await openReceiver('Rack A')

    expect(password()).toBeNull()
    expect(credentials()).not.toHaveBeenCalled()

    await click(button('Remove this receiver'))

    expect(sources()).toEqual([])
    expect(bridge().ewDxForget).not.toHaveBeenCalled()
  })

  // A first connection teaches this computer the certificate and the serial and says nothing
  // else, so the open receiver looks again by itself while it is waiting to know them — and
  // not for ever.
  describe('waiting to learn the receiver', () => {
    const learned = { ...held, serial: '5364000906' }
    const unknown = { ...held, fingerprint: null, serial: null }
    const passMs = async (ms: number): Promise<void> => {
      await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
    }

    beforeEach(() => { vi.useFakeTimers() })

    it('looks again a second later, and shows the certificate and serial once the first connection has taught them', async () => {
      credentials().mockResolvedValueOnce(unknown).mockResolvedValue(learned)
      await show([rackA()])
      await openReceiver('Rack A')
      expect(known()).toEqual({})
      expect(text()).toContain('This computer has not reached the receiver yet.')

      await passMs(1000)

      expect(known().Certificate).toBeDefined()
      expect(known().Serial.textContent).toBe('5364000906')
      expect(text()).not.toContain('has not reached the receiver')
    })

    it('stops asking once it knows both', async () => {
      credentials().mockResolvedValueOnce(unknown).mockResolvedValue(learned)
      await show([rackA()])
      await openReceiver('Rack A')
      await passMs(1000)
      const asked = credentials().mock.calls.length

      await passMs(10_000)

      expect(credentials().mock.calls.length).toBe(asked)
    })

    it('does not ask for ever of a receiver that never answers', async () => {
      credentials().mockResolvedValue(unknown)
      await show([rackA()])
      await openReceiver('Rack A')

      // A second at a time, as real time passes: each look is set up by the draw before it.
      for (let second = 0; second < 120; second += 1) await passMs(1000)

      // The first look is the sheet's own, then sixty more, and then it leaves it alone.
      expect(credentials().mock.calls.length).toBe(61)
    })

    it('does not look again at all for a receiver this computer has no password for', async () => {
      credentials().mockResolvedValue(none)
      await show([rackA()])
      await openReceiver('Rack A')

      await passMs(10_000)

      expect(credentials()).toHaveBeenCalledTimes(1)
    })
  })
})
