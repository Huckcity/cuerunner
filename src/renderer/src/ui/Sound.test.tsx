// Sound, as the person at the desk meets it. The transport's meter and volume are always
// there: the volume is this machine's, sent to every engine the window meets, and the meter
// says when the sound is not where the operator thinks it is. Pressing it opens the sheet,
// which says where sound comes out in a sentence, what is wrong in the engine's own words,
// and gives the one press that brings a lost device back.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { SoundKey, SoundSheet } from './Sound'
import { setClipped } from './SoundParts'
import { useNav } from './nav'
import { useStore } from '../store'
import { audioEngine } from '../engine/audioEngineClient'
import type { AudioEngineInfo } from '../engine/audioEngineClient'
import { resetAudioRoutingSync } from '../engine/audioRouting'
import { ENGINE_SILENCE_GRACE_MS } from '../hooks/useAudioEngineInfo'
import { METER_POLL_MS } from '../utils/levels'
import { AUDIO_CHANNELS, type AudioOutputStatus } from '../../../shared/audio'
import type { OutputPatch } from '../../../shared/audioRouting'
import { ASIO_NOTICE } from '../../../shared/trademarks'
import { button, hasButton, plain, press, read, slide, stage, type Stage } from '../../../test/pageHands'

vi.mock('../engine/audioEngineClient')

const engine = vi.mocked(audioEngine)

let page: Stage
/** The engine's reading of itself as the mock gives it: the silent backend. */
let silent: AudioEngineInfo

/** A reading from an engine with a device in force. */
function reading(overrides: Partial<AudioEngineInfo> = {}): AudioEngineInfo {
  return { ...silent, backend: 'pulseaudio', deviceId: 'sink-9', deviceName: 'Acceptance Sink', ...overrides } as AudioEngineInfo
}

const wrapped = (reason: string): Error =>
  new Error(`Error invoking remote method '${AUDIO_CHANNELS.configure}': AudioEngineError: ${reason}`)

async function wait(ms: number): Promise<void> {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}

beforeEach(async () => {
  silent = await engine.info.getMockImplementation()!() as AudioEngineInfo
  vi.useFakeTimers()
  localStorage.clear()
  resetAudioRoutingSync()
  page = stage()
  engine.info.mockResolvedValue(reading())
  useNav.setState({ sheet: null })
  useStore.setState({ audioSettings: { outputDeviceId: 'default' }, audioDeviceError: null, cues: [], running: new Map() })
})

afterEach(() => {
  page.close()
  setClipped(false)
  vi.useRealTimers()
  vi.clearAllMocks()
  engine.info.mockReset().mockImplementation(async () => silent)
  engine.configure.mockReset().mockImplementation(async () => { throw new Error('not configured in this test') })
  engine.outputs.mockReset().mockResolvedValue([])
  engine.outputStatus.mockReset().mockResolvedValue([])
  engine.outputOpen.mockReset().mockImplementation(async () => { throw new Error('no output devices in this test') })
  engine.meters.mockReset().mockImplementation(async () => ({ at: 0, master: 1, peaks: [0, 0] }))
  engine.onSessionChange.mockReset().mockImplementation(() => () => {})
})

// ── The transport ────────────────────────────────────────────────────────────

describe('the meter and volume in the transport', () => {
  const key = (): HTMLButtonElement => page.container.querySelector<HTMLButtonElement>('.rd-so-open')!
  const volume = (): HTMLInputElement => page.container.querySelector<HTMLInputElement>('input[aria-label="Volume"]')!

  it('sends this machine’s volume to the engine, and again to an engine that replaces it', async () => {
    localStorage.setItem('cuerunner.master.db', '-6')
    let replaced: (() => void) | null = null
    engine.onSessionChange.mockImplementation(cb => { replaced = cb as () => void; return () => {} })
    await page.show(<SoundKey />)

    expect(engine.master).toHaveBeenLastCalledWith(expect.closeTo(0.501, 3))
    expect(volume().value).toBe('-6')
    expect(volume().title).toContain('−6.0 dB')

    engine.master.mockClear()
    act(() => { replaced?.() })
    expect(engine.master).toHaveBeenCalledWith(expect.closeTo(0.501, 3))
  })

  it('moves the volume with the fader and keeps it on this machine', async () => {
    await page.show(<SoundKey />)
    await slide(volume(), -12)

    expect(engine.master).toHaveBeenLastCalledWith(expect.closeTo(0.251, 3))
    expect(localStorage.getItem('cuerunner.master.db')).toBe('-12')
  })

  it('draws the meter from the engine’s reading, and marks an output that reached full scale', async () => {
    engine.meters.mockResolvedValue({ at: 0, master: 1, peaks: [1, Math.pow(10, -30 / 20)] })
    await page.show(<SoundKey />)
    expect(key().dataset.clipped).toBe('false')

    await wait(METER_POLL_MS)
    const covers = [...page.container.querySelectorAll<HTMLElement>('.rd-so-cover')]
    expect(covers[0].style.transform).toBe('scaleX(0)')
    expect(covers[1].style.transform).toBe('scaleX(0.5)')
    expect(key().dataset.clipped).toBe('true')
  })

  it('says nothing while the engine answers and has what the show asked for', async () => {
    await page.show(<SoundKey />)
    expect(key().dataset.trouble).toBe('false')
    expect(key().title).toBe('Sound')
  })

  it('says sound needs a look when the device was refused, and opens the sheet that fixes it', async () => {
    useStore.setState({ audioDeviceError: "requested audio device 'Dante Virtual Soundcard' was not found" })
    await page.show(<SoundKey />)

    expect(key().dataset.trouble).toBe('true')
    expect(key().title).toBe('Sound needs a look')

    await press(key())
    expect(useNav.getState().sheet).toBe('sound')
  })

  it('does not report a backend that has no device to refuse with', async () => {
    // The silent engine a test or a dev run uses refuses every device request by
    // definition: that is not a fault anybody can act on.
    engine.info.mockResolvedValue(silent)
    useStore.setState({ audioDeviceError: 'device configuration is unavailable with the silent backend' })
    await page.show(<SoundKey />)
    expect(key().dataset.trouble).toBe('false')
  })

  it('says the engine is not answering once it has stayed silent, and not for one refused reading', async () => {
    engine.info.mockRejectedValue(new Error('audio engine is not running'))
    await page.show(<SoundKey />)
    // An engine still starting as the window opens refuses the first reading.
    expect(key().dataset.trouble).toBe('false')

    await wait(ENGINE_SILENCE_GRACE_MS)
    expect(key().dataset.trouble).toBe('true')
    expect(key().title).toBe('Sound needs a look')

    // And it goes when the engine is back.
    engine.info.mockResolvedValue(reading())
    await wait(4000)
    expect(key().dataset.trouble).toBe('false')
  })

  it('stays quiet when the engine answers before the grace is up', async () => {
    engine.info.mockRejectedValueOnce(new Error('audio engine is not running'))
    await page.show(<SoundKey />)
    // The next poll, four seconds on, is answered.
    await wait(ENGINE_SILENCE_GRACE_MS + 1000)
    expect(key().dataset.trouble).toBe('false')
  })
})

// ── The sheet ────────────────────────────────────────────────────────────────

describe('the Sound sheet', () => {
  const sheet = (): HTMLElement => page.container.querySelector<HTMLElement>('.rd-sheet')!
  const sentence = (): string => read(sheet().querySelector('.rd-so-say'))
  const warnings = (): string[] => [...sheet().querySelectorAll('.rd-so-warn p')].map(plain)
  const editor = (): HTMLElement => sheet().querySelector<HTMLElement>('.rd-tok-pop')!
  /** A word of the sentence, by what it says. */
  function word(says: string): HTMLElement {
    const words = [...sheet().querySelectorAll<HTMLElement>('[role="button"].rd-tok')]
    const found = words.find(entry => plain(entry) === says)
    if (!found) throw new Error(`no word says "${says}"; the words are ${JSON.stringify(words.map(entry => plain(entry) || entry.title))}`)
    return found
  }
  const addWord = (): HTMLElement | null => sheet().querySelector<HTMLElement>('.rd-so-say .rd-tok-add')

  async function open(): Promise<void> {
    await page.show(<SoundSheet onClose={() => {}} />)
    await wait(0)
  }

  it('says where sound comes out, at what rate and with what buffer', async () => {
    await open()
    expect(sentence()).toBe("Sound comes out of this computer's usual output, which is Acceptance Sink through Windows audio, at 48 kHz with a medium buffer.")
  })

  it('forgets the device when the audio system changes, because the device belongs to the old one', async () => {
    useStore.setState({ audioSettings: { outputDeviceId: 'speakers-3', backend: 'auto' } })
    await open()

    await press(word('Windows audio'))
    await press(button(editor(), 'ASIO'))

    // One change, both fields: the device was listed by the system the show just left,
    // and the new one would refuse the id rather than substitute a device of its own.
    expect(useStore.getState().audioSettings).toEqual({ outputDeviceId: 'default', backend: 'asio' })
  })

  it("shows Steinberg's logo and notice beside the ASIO choice, and only where ASIO is offered", async () => {
    const bridge = window.cuerunner as unknown as { platform: string }
    const platform = bridge.platform
    try {
      bridge.platform = 'win32'
      await open()
      await press(word('Windows audio'))
      const mark = editor().querySelector('.rd-so-asio')
      expect(mark?.querySelector('img')?.getAttribute('alt')).toBe('ASIO Compatible')
      expect(mark?.textContent).toContain(ASIO_NOTICE)
      page.close()

      // Where ASIO does not exist, the sentence does not mention an audio system at all.
      bridge.platform = 'darwin'
      page = stage()
      await open()
      expect(sentence()).toBe("Sound comes out of this computer's usual output, which is Acceptance Sink, at 48 kHz with a medium buffer.")
      expect(sheet().querySelector('.rd-so-asio')).toBeNull()
      expect(sheet().textContent).not.toContain('ASIO')
    } finally {
      bridge.platform = platform
    }
  })

  it('leaves keeping other apps off the device to systems that can be asked, and not to ASIO', async () => {
    await open()
    await press(addWord()!)
    await press(button(editor(), 'Keep other apps off this device'))
    expect(useStore.getState().audioSettings.exclusive).toBe(true)
    page.close()

    // An engine running ASIO holds the device alone: there is nothing for the operator to choose.
    useStore.setState({ audioSettings: { outputDeviceId: 'default', backend: 'asio' } })
    engine.info.mockResolvedValue(reading({ backend: 'asio', exclusive: true }))
    page = stage()
    await open()
    expect(sentence()).toContain('through ASIO')
    expect(addWord()).toBeNull()
    expect(sentence()).not.toContain('other apps')
  })

  it('sends the settings already in force when the device is opened again', async () => {
    useStore.setState({
      audioSettings: { outputDeviceId: 'sink-9', backend: 'auto', sampleRate: 48000, channels: 8, exclusive: true, bufferFrames: 256 }
    })
    engine.configure.mockResolvedValue(reading())
    await open()
    await press(button(sheet(), 'Chasing a crackle or a delay?'))
    await press(button(sheet(), 'Open the device again'))

    // The lever is the window's own device request: the show's settings and nothing else.
    // Nothing is pretended to have changed — the engine reopens a lost device on exactly this ask.
    expect(engine.configure).toHaveBeenLastCalledWith({
      backend: 'auto', deviceId: 'sink-9', sampleRate: 48000, channels: 8, exclusive: true, bufferFrames: 256
    })
  })

  it('says the device was refused in the engine’s own words, and clears it once another try succeeds', async () => {
    const loss = 'audio device stopped unexpectedly'
    useStore.setState({ audioDeviceError: loss })
    engine.info.mockResolvedValue(reading({ deviceName: 'Old Output', lastError: loss, warnings: [loss] }))
    await open()

    expect(warnings()).toEqual([`The sound output would not open.${loss}`])
    expect(sentence()).toContain('which is Old Output')

    engine.configure.mockResolvedValue(reading({ deviceName: 'Acceptance Sink', lastError: null, warnings: [] }))
    await press(button(sheet(), 'Try again'))

    // A configure that took answers the refusal, and the reading it returned is what the
    // sheet shows — the operator sees the device back without waiting for the next poll.
    expect(useStore.getState().audioDeviceError).toBeNull()
    expect(warnings()).toEqual([])
    expect(sentence()).toContain('which is Acceptance Sink')
  })

  it('keeps the engine’s own words when opening the device again is refused', async () => {
    engine.configure.mockImplementation(() => Promise.reject(wrapped("requested audio device 'gone' was not found")))
    await open()
    await press(button(sheet(), 'Chasing a crackle or a delay?'))
    await press(button(sheet(), 'Open the device again'))

    // The engine's sentence, not the IPC plumbing around it — and said where the press was made.
    expect(warnings()).toEqual(["The device would not open.requested audio device 'gone' was not found"])

    await press(button(sheet(), 'Sound'))
    expect(warnings()).toEqual(["The sound output would not open.requested audio device 'gone' was not found"])
  })

  it('offers no lever to a backend that has no device', async () => {
    // Every device request is refused there by design: an offer that can only ever produce a
    // refusal nobody can act on is not an offer.
    for (const backend of ['silent', 'none']) {
      engine.info.mockResolvedValue({ ...silent, backend, deviceName: '' } as AudioEngineInfo)
      useStore.setState({ audioDeviceError: 'device configuration is unavailable with the silent backend' })
      page.close()
      page = stage()
      await open()

      expect(warnings(), backend).toEqual([])
      expect(sheet().textContent).toContain('This copy is running silent, so nothing will be heard.')
      expect(hasButton(sheet(), 'Try again')).toBe(false)

      await press(button(sheet(), 'Chasing a crackle or a delay?'))
      expect(hasButton(sheet(), 'Open the device again')).toBe(false)
    }
    expect(engine.configure).not.toHaveBeenCalled()
  })

  it('offers another try while the engine cannot be reached, and says why that try failed', async () => {
    engine.info.mockImplementation(() => Promise.reject(new Error('the engine is not running')))
    engine.configure.mockImplementation(() => Promise.reject(wrapped('the engine could not be started')))
    await open()

    // Nothing has been asked yet, and there is only the one thing to say.
    expect(warnings()).toEqual(['The sound engine is not answering.'])
    const again = button(sheet(), 'Try again')
    expect(again.disabled).toBe(false)

    await press(again)
    // No reading named a backend and the engine cannot be reached, so there is nothing to
    // hide the refusal behind — and nothing else would say the press did anything at all.
    expect(warnings()).toEqual(['The sound engine is not answering.the engine could not be started'])
  })

  // ── Outputs with a name ──

  const status = (overrides: Partial<AudioOutputStatus>): AudioOutputStatus => ({
    slot: 0, device: 'test:out-b', name: 'Test output B', channels: 2, sampleRate: 48000, running: true, failed: false,
    synthetic: true, error: null, latencyMs: 18.4, targetMs: 23.8, deviceLatencyMs: 0, driftPpm: 12.34, periodFrames: 512,
    underruns: 0, overruns: 0, resyncs: 0, playedFrames: 48000, startedAtMs: 0, ...overrides
  })

  const patch = (id: string, deviceId: string, channels: number[]): OutputPatch =>
    ({ id, name: id === 'fold' ? 'Foldback' : 'Mains', deviceId, channels, gainDb: 0, muted: false })

  const output = (id: string): HTMLElement => sheet().querySelector<HTMLElement>(`.rd-so-out[data-patch="${id}"]`)!

  async function openWith(patches: OutputPatch[]): Promise<void> {
    engine.outputs.mockResolvedValue([
      { id: 'test:out-a', name: 'Test output A', channels: 2, sampleRate: 0, isDefault: false, synthetic: true },
      { id: 'test:out-b', name: 'Test output B', channels: 2, sampleRate: 0, isDefault: false, synthetic: true }
    ])
    useStore.setState({ audioSettings: { outputDeviceId: 'default', outputPatches: patches } })
    await open()
    // Two readings of the devices: an output playing somewhere else is only said on the second.
    await wait(2100)
  }

  it('offers every output device for a named output, and says nothing of one that is playing', async () => {
    engine.outputStatus.mockResolvedValue([status({})])
    await openWith([patch('mains', '', [0, 1]), patch('fold', 'test:out-b', [0, 1])])

    expect(read(output('mains').querySelector('p'))).toBe('Mains is outputs 1–2')
    expect(read(output('fold').querySelector('p'))).toBe('Foldback is outputs 1–2 of Test output B')
    expect(warnings()).toEqual([])

    await press(word('Test output B'))
    expect([...editor().querySelectorAll('.rd-pick button')].map(plain)).toEqual(['The main output', 'Test output A', 'Test output B'])
    expect(editor().querySelector('.rd-pick button[data-on="true"]')?.textContent).toBe('Test output B')

    await press(button(editor(), 'Test output A'))
    expect(useStore.getState().audioSettings.outputPatches?.find(entry => entry.id === 'fold')?.deviceId).toBe('test:out-a')
  })

  it('takes an output’s sockets as they are pressed, numbered from one', async () => {
    engine.info.mockResolvedValue(reading({ channels: 8 }))
    await openWith([patch('fold', '', [0, 1])])

    await press(word('1–2'))
    for (const socket of ['1', '2', '5', '6']) await press(button(editor(), socket))

    expect(useStore.getState().audioSettings.outputPatches?.[0].channels).toEqual([4, 5])
    expect(read(output('fold').querySelector('p'))).toBe('Foldback is outputs 5–6')
    expect(plain(editor().querySelector('em'))).toBe('Left on 5, right on 6.')
  })

  it('keeps and shows a socket the device it is on now does not have, for a show moved to a smaller interface', async () => {
    // Made on an eight-output interface, opened on a machine whose device has two.
    engine.info.mockResolvedValue(reading({ channels: 2 }))
    await openWith([patch('fold', '', [4, 5])])

    expect(useStore.getState().audioSettings.outputPatches?.[0].channels).toEqual([4, 5])
    expect(read(output('fold').querySelector('p'))).toMatch(/^Foldback is outputs 5–6.*so 5–6 cannot be heard\./)
    // Its sockets are still there to be seen and let go of; only sockets nothing uses stop at the device's two.
    await press(word('5–6'))
    expect([...editor().querySelectorAll('.rd-so-socks button')].map(plain)).toEqual(['1', '2', '3', '4', '5', '6'])
    expect([...editor().querySelectorAll('.rd-so-socks button[data-on="true"]')].map(plain)).toEqual(['5', '6'])
  })

  it('says a device was lost and why, where its output plays meanwhile, and reconnects it', async () => {
    engine.outputStatus.mockResolvedValue([status({ running: false, failed: true, error: 'the device stopped unexpectedly' })])
    engine.outputOpen.mockResolvedValue(status({}))
    await openWith([patch('fold', 'test:out-b', [2, 3])])

    expect(warnings()).toEqual(['Test output B was lost (the device stopped unexpectedly). Until it is back, Foldback plays on the main output.'])
    expect(plain(output('fold').querySelector('small'))).toBe('On the main output for now.')

    await press(button(sheet(), 'Reconnect'))
    expect(engine.outputOpen).toHaveBeenCalledWith({ device: 'test:out-b' })
  })

  it('says why a reconnect did not take, in place of the loss', async () => {
    engine.outputStatus.mockResolvedValue([status({ running: false, failed: true, error: 'the device stopped unexpectedly' })])
    engine.outputOpen.mockRejectedValue(new Error('Test output B is still unplugged'))
    await openWith([patch('fold', 'test:out-b', [2, 3])])

    await press(button(sheet(), 'Reconnect'))
    expect(warnings()).toEqual(['Test output B is still unplugged. Until it is back, Foldback plays on the main output.'])
  })

  it('says where an output plays when this machine does not have its device, and looks for it again', async () => {
    engine.outputStatus.mockResolvedValue([])
    await openWith([patch('fold', 'usb-on-the-other-machine', [2, 3])])

    expect(warnings()).toEqual(['usb-on-the-other-machine is not connected to this machine. Until it is back, Foldback plays on the main output.'])
    await press(word('usb-on-the-other-machine'))
    expect(plain(editor().querySelector('.rd-pick button[data-on="true"]'))).toBe('usb-on-the-other-machine (not connected)')

    // It was never open, so there is nothing to reopen: the devices are listed again instead.
    engine.outputs.mockClear()
    await press(button(sheet(), 'Look again'))
    expect(engine.outputOpen).not.toHaveBeenCalled()
    expect(engine.outputs).toHaveBeenCalled()
  })
})
