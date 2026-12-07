// A receiver that is changed into another kind of thing, on the Packs page: a source that
// becomes an EW-DX
// receiver has to ask for its password there and then (nothing connects without it), and the
// address is written when it is finished, because every write restarts the wireless service.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { Packs } from './Packs'
import { useStore } from '../store'
import { DEFAULT_POLL_MS, DEFAULT_TIMEOUT_MS, defaultShowSettings } from '../../../shared/show'
import type { TelemetrySource } from '../../../shared/show'
import type { EwDxCredentialStatus } from '../../../shared/ipc/show'
import { button, key, plain, press, read, settle, stage, typeInto, word, type Stage } from '../../../test/pageHands'

const nothingHeld: EwDxCredentialStatus = { hasPassword: false, encrypted: true, fingerprint: null, serial: null, moved: null }

const bridge = (): typeof window.cuerunner.show => window.cuerunner.show
const sources = (): TelemetrySource[] => useStore.getState().showSettings.rf.sources

let page: Stage

const sheet = (): HTMLElement => {
  const found = page.container.querySelector<HTMLElement>('[role="dialog"]')
  if (!found) throw new Error('no receiver is open')
  return found
}
const sentence = (): string => read(sheet().querySelector('.rd-pk-sentence'))
const password = (): HTMLInputElement | null => sheet().querySelector<HTMLInputElement>('input[aria-label="Receiver password"]')
const editor = (): HTMLInputElement | null => sheet().querySelector<HTMLInputElement>('.rd-tok-pop input')

async function open(source: TelemetrySource): Promise<void> {
  const defaults = defaultShowSettings()
  useStore.setState({ showSettings: { ...defaults, rf: { ...defaults.rf, sources: [source] } }, showServices: [] })
  await page.show(<Packs />)
  await press(page.container.querySelector('button.rd-pk-rx')!)
  await settle()
}

const bridgeRack: TelemetrySource = {
  id: 'rack-a', label: 'Rack A', kind: 'http', target: 'http://10.0.0.20/telemetry', pollMs: DEFAULT_POLL_MS, timeoutMs: DEFAULT_TIMEOUT_MS
}

beforeEach(() => {
  page = stage()
  vi.mocked(bridge().ewDxCredentials).mockReset().mockResolvedValue(nothingHeld)
  vi.mocked(bridge().ewDxForget).mockReset()
})

afterEach(() => {
  page.close()
  useStore.setState({ showSettings: defaultShowSettings(), showServices: [] })
})

describe('a receiver changed into another kind', () => {
  it('offers a Sennheiser EW-DX receiver as a kind, reached at an address a person would type', async () => {
    await open(bridgeRack)
    expect(sentence()).toBe('Rack A is a web page of readings at http://10.0.0.20/telemetry.')

    await press(word(sheet(), 'a web page of readings'))
    const kinds = [...sheet().querySelectorAll('.rd-tok-pop .rd-pick button')].map(entry => plain(entry))
    expect(kinds).toEqual(['A Sennheiser EW-DX receiver', 'A web page of readings (HTTP)', 'A file of readings'])

    await press(button(sheet(), 'A Sennheiser EW-DX receiver'))
    expect(sources()[0].kind).toBe('ew-dx')
    // Another kind of thing is reached another way, so its address is the word that opens,
    // and the hint in it is a bare address and not a web one.
    expect(editor()?.placeholder).toBe('192.168.0.50')
  })

  it('asks for the password as soon as a receiver becomes an EW-DX one, and not before', async () => {
    await open(bridgeRack)
    expect(password()).toBeNull()
    expect(bridge().ewDxCredentials).not.toHaveBeenCalled()

    await press(word(sheet(), 'a web page of readings'))
    await press(button(sheet(), 'A Sennheiser EW-DX receiver'))
    await settle()

    expect(bridge().ewDxCredentials).toHaveBeenCalledWith('rack-a')
    expect(password()).not.toBeNull()
    expect(password()!.type).toBe('password')
  })

  it('stops asking when it becomes something else', async () => {
    await open({ ...bridgeRack, kind: 'ew-dx', target: '192.168.0.50' })
    expect(password()).not.toBeNull()

    await press(word(sheet(), 'a Sennheiser EW-DX receiver'))
    await press(button(sheet(), 'A file of readings'))
    expect(password()).toBeNull()
    expect(editor()?.placeholder).toBe('/path/to/telemetry.json')
  })
})

describe('a receiver’s address', () => {
  it('is written once, when it is finished, and never a letter at a time', async () => {
    // Every write to the receivers restarts the wireless service, which drops every reading.
    await open({ ...bridgeRack, kind: 'ew-dx', target: '192.168.0.50' })
    let writes = 0
    const stop = useStore.subscribe((now, before) => { if (now.showSettings.rf !== before.showSettings.rf) writes += 1 })

    await press(word(sheet(), '192.168.0.50'))
    const field = editor()!
    for (const typed of ['1', '10', '10.', '10.0', '10.0.0', '10.0.0.7']) await typeInto(field, typed)
    expect(writes).toBe(0)
    expect(sources()[0].target).toBe('192.168.0.50')

    key('Enter', {}, field)
    stop()
    expect(writes).toBe(1)
    expect(sources()[0].target).toBe('10.0.0.7')
    expect(sentence()).toBe('Rack A is a Sennheiser EW-DX receiver at 10.0.0.7.')
  })
})
