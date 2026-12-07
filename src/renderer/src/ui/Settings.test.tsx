// Settings: every connection to other gear is one row of the same shape — a light, a
// sentence that says how it stands, a switch — and pressing it opens that connection's own
// set-up, written the same way. A build with no MIDI says so on the row and in the set-up,
// and never looks like a machine that only has nothing plugged in.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { Settings } from './Settings'
import { useNav } from './nav'
import { useStore } from '../store'
import { defaultShowSettings } from '../../../shared/show'
import { defaultTimecodeSettings } from '../../../shared/timecode'
import type { RedundancySettings } from '../../../shared/redundancy'
import { setTimecodeSettings } from '../engine/timecodeStatus'
import { button, hasButton, key, leave, plain, press, read, settle, stage, typeInto, word, type Stage } from '../../../test/pageHands'

let page: Stage

/** A machine that has never been paired: off, live, and alone. */
const alone: RedundancySettings = {
  enabled: false, name: 'test-machine', id: 'test-machine-id', role: 'live', port: 53110,
  peerHost: '', peerPort: 53110, token: '', timeoutMs: 3000, takeover: 'manual'
}

/** The row of a connection, by its name. */
function row(name: string): HTMLElement {
  const rows = [...page.container.querySelectorAll<HTMLElement>('.rd-row')]
  const found = rows.find(entry => plain(entry.querySelector('.rd-row-say b')) === name)
  if (!found) throw new Error(`no row is named "${name}"; the rows say ${JSON.stringify(rows.map(entry => plain(entry.querySelector('.rd-row-say'))))}`)
  return found
}
const says = (name: string): string => plain(row(name).querySelector('.rd-row-say'))
const lamp = (name: string): string | null => row(name).querySelector('.rd-lampdot')?.getAttribute('data-level') ?? null
const lever = (name: string): HTMLButtonElement => row(name).querySelector<HTMLButtonElement>(`[role="switch"][aria-label="${name}"]`)!
const sheet = (): HTMLElement | null => page.container.querySelector<HTMLElement>('.rd-sheet')
const sheetTitle = (): string => plain(sheet()?.querySelector('header h2'))
/** A sentence of the open sheet, by something it says, without any editor hanging under it. */
function sentence(holding: string): string {
  const found = [...sheet()!.querySelectorAll('.rd-row-say, .rd-st-standing p')].map(read).filter(text => text.includes(holding))
  if (found.length !== 1) throw new Error(`${found.length} sentences hold "${holding}"`)
  return found[0]
}
const editor = (): HTMLElement => sheet()!.querySelector<HTMLElement>('.rd-tok-pop')!

beforeEach(() => {
  page = stage()
  vi.mocked(window.cuerunner.midi.status).mockReset().mockResolvedValue({ available: true, error: null })
  vi.mocked(window.cuerunner.midi.listPorts).mockReset().mockResolvedValue([])
  vi.mocked(window.cuerunner.midi.listInputPorts).mockReset().mockResolvedValue([])
  useNav.setState({ view: 'settings', setting: null, sheet: null })
  setTimecodeSettings(defaultTimecodeSettings())
  useStore.setState({
    showSettings: defaultShowSettings(),
    redundancySettings: alone,
    midiSettings: { outputPortName: '' },
    showServices: [
      { id: 'osc-in', label: 'OSC input', state: 'running', detail: 'listening on port 53000', since: 0 },
      { id: 'presence', label: 'Network presence', state: 'stopped', detail: 'disabled', since: 0 },
      { id: 'companion', label: 'Companion', state: 'stopped', detail: 'disabled', since: 0 }
    ]
  })
})

afterEach(() => {
  page.close()
  useStore.setState({ showSettings: defaultShowSettings(), showServices: [] })
})

describe('Settings', () => {
  it('gives every connection the same shape: a light, a sentence and a switch', async () => {
    await page.show(<Settings />)

    for (const name of ['Remote control', 'MIDI', 'Tablet view', 'Network watch', 'Backup machine', 'Timecode']) {
      expect(lamp(name), `${name} has no light`).not.toBeNull()
      expect(lever(name), `${name} has no switch`).not.toBeNull()
      expect(hasButton(row(name), 'Set up'), `${name} cannot be set up`).toBe(true)
    }
  })

  it('offers no switch for a connection this computer has not read yet', async () => {
    // The backup's settings are this computer's and arrive after the window: a switch drawn
    // before them would be pressed blind.
    useStore.setState({ redundancySettings: null })
    await page.show(<Settings />)
    expect(lever('Backup machine')).toBeNull()
    expect(lever('Remote control')).not.toBeNull()
  })

  it('says how a connection that is on stands, and what one that is off is for', async () => {
    await page.show(<Settings />)

    expect(says('Remote control')).toBe('Remote control is on, listening on port 53000.')
    expect(lamp('Remote control')).toBe('ok')
    expect(lever('Remote control').getAttribute('aria-checked')).toBe('true')

    // "Stopped" is not a failure: it means nobody has switched it on, so the row says why one would.
    expect(says('Tablet view')).toBe('Tablet view lets a tablet or phone follow the show.')
    expect(lamp('Tablet view')).toBe('off')
    expect(lever('Tablet view').getAttribute('aria-checked')).toBe('false')
    expect(says('Network watch')).toBe('Network watch notices sound gear on the network coming and going.')
  })

  it('says a connection that has failed is not working, with why', async () => {
    useStore.setState({
      showServices: [{ id: 'osc-in', label: 'OSC input', state: 'failed', detail: 'port 53000 is in use', since: 0 }]
    })
    await page.show(<Settings />)

    expect(says('Remote control')).toBe('Remote control is not working.Port 53000 is in use.')
    expect(lamp('Remote control')).toBe('broken')

    useStore.setState({
      showServices: [{ id: 'osc-in', label: 'OSC input', state: 'degraded', detail: 'rack unreachable', since: 0 }]
    })
    await settle()
    expect(says('Remote control')).toBe('Remote control is having trouble.Rack unreachable.')
    expect(lamp('Remote control')).toBe('look')
  })

  it('switches a connection on through its switch, and writes it to the show', async () => {
    await page.show(<Settings />)
    expect(useStore.getState().showSettings.presence.enabled).toBe(false)

    await press(lever('Network watch'))
    expect(useStore.getState().showSettings.presence.enabled).toBe(true)
    expect(lever('Network watch').getAttribute('aria-checked')).toBe('true')

    await press(lever('Remote control'))
    expect(useStore.getState().showSettings.oscIn.enabled).toBe(false)
    expect(says('Remote control')).toBe('Remote control lets other gear on the network press GO.')
  })

  it('gives the tablet view a code as it is switched on, and opens on the address to hand out', async () => {
    await page.show(<Settings />)
    await press(lever('Tablet view'))

    // Without a code it serves nobody, so switching it on is never left half done.
    const companion = useStore.getState().showSettings.companion
    expect(companion.enabled).toBe(true)
    expect(companion.token).not.toBe('')
    expect(sheetTitle()).toBe('Tablet view')
    expect(plain(sheet()!.querySelector('.rd-st-join code'))).toContain(`:${companion.port}/?token=${companion.token}`)
  })

  it('opens a connection’s set-up from its row, and closes it on Escape', async () => {
    await page.show(<Settings />)
    expect(sheet()).toBeNull()

    await press(button(row('Remote control'), 'Set up'))
    expect(sheetTitle()).toBe('Remote control')

    key('Escape')
    expect(sheet()).toBeNull()

    // The sentence itself is a way in too.
    await press(row('Network watch').querySelector('.rd-st-press')!)
    expect(sheetTitle()).toBe('Network watch')
  })

  it('opens on the set-up another page asked for', async () => {
    useNav.getState().openSetting('midi')
    await page.show(<Settings />)

    expect(sheetTitle()).toBe('MIDI')
    // The asking is forgotten: coming back to Settings later does not open it again.
    expect(useNav.getState().setting).toBeNull()
  })

  // ── MIDI ──

  it('says on the row and in the set-up that this copy has no MIDI, and why', async () => {
    vi.mocked(window.cuerunner.midi.status).mockResolvedValue({ available: false, error: 'the MIDI module is not installed in this build' })
    const settings = defaultShowSettings()
    useStore.setState({ showSettings: { ...settings, midiIn: { enabled: true, portNames: [] } } })
    await page.show(<Settings />)

    expect(says('MIDI')).toBe('MIDI is on, but this copy of CueRunner has no MIDI.')
    expect(lamp('MIDI')).toBe('look')

    await press(button(row('MIDI'), 'Set up'))
    expect(plain(sheet()!.querySelector('.rd-st-caution')))
      .toBe('This copy of CueRunner has no MIDI: the MIDI module is not installed in this build. MIDI cues will not send, and no controller is heard.')
    expect(sentence('with nothing to hear')).toBe('On, with nothing to hear.')

    // And not the sentence that is true of a different machine: one with nothing plugged in.
    await press(word(sheet()!, 'every controller'))
    expect(plain(editor())).toBe('This copy has no MIDI.')
    expect(sheet()!.textContent).not.toContain('No MIDI controller is plugged in')
  })

  it('does not claim MIDI works when the question itself fails', async () => {
    vi.mocked(window.cuerunner.midi.status).mockRejectedValue(new Error('no handler'))
    const settings = defaultShowSettings()
    useStore.setState({ showSettings: { ...settings, midiIn: { enabled: true, portNames: [] } } })
    await page.show(<Settings />)

    expect(says('MIDI')).toBe('MIDI is on, but this copy of CueRunner has no MIDI.')
    await press(button(row('MIDI'), 'Set up'))
    expect(plain(sheet()!.querySelector('.rd-st-caution'))).toContain('MIDI could not be checked')
  })

  it('says nothing of the kind on a machine whose MIDI works', async () => {
    const settings = defaultShowSettings()
    useStore.setState({ showSettings: { ...settings, midiIn: { enabled: true, portNames: [] } } })
    await page.show(<Settings />)
    expect(says('MIDI')).toBe('MIDI is on.')

    await press(button(row('MIDI'), 'Set up'))
    expect(sheet()!.querySelector('.rd-st-caution')).toBeNull()
    await press(word(sheet()!, 'every controller'))
    expect(plain(editor())).toContain('No MIDI controller is plugged in.')
  })

  it('chooses which controllers are heard, and keeps one that is unplugged in the list to be let go', async () => {
    vi.mocked(window.cuerunner.midi.listInputPorts).mockResolvedValue(['Desk', 'Pedal'])
    const settings = defaultShowSettings()
    useStore.setState({ showSettings: { ...settings, midiIn: { enabled: true, portNames: ['Launchpad'] } } })
    await page.show(<Settings />)
    await press(button(row('MIDI'), 'Set up'))
    expect(sentence('It listens to')).toContain('It listens to Launchpad.')

    await press(word(sheet()!, 'Launchpad'))
    expect([...editor().querySelectorAll('[role="switch"]')].map(entry => [plain(entry), entry.getAttribute('aria-checked')]))
      .toEqual([['Desk', 'false'], ['Pedal', 'false'], ['Launchpad (not plugged in)', 'true']])

    await press(button(editor(), 'Desk'))
    expect(useStore.getState().showSettings.midiIn.portNames).toEqual(['Launchpad', 'Desk'])
    await press(button(editor(), 'Launchpad (not plugged in)'))
    expect(useStore.getState().showSettings.midiIn.portNames).toEqual(['Desk'])
    expect(sentence('It listens to')).toContain('It listens to Desk.')
  })

  it('chooses the port the show’s MIDI cues go out on', async () => {
    vi.mocked(window.cuerunner.midi.listPorts).mockResolvedValue(['Synth'])
    await page.show(<Settings />)
    await press(button(row('MIDI'), 'Set up'))
    expect(sentence('MIDI cues are sent on')).toContain('MIDI cues are sent on no port yet.')

    await press(word(sheet()!, 'no port yet'))
    await press(button(editor(), 'Synth'))
    expect(useStore.getState().midiSettings.outputPortName).toBe('Synth')
    expect(sentence('MIDI cues are sent on')).toContain('MIDI cues are sent on Synth.')
  })

  // ── Network watch ──

  it('keeps the protocol’s own names behind the word that changes them', async () => {
    await page.show(<Settings />)
    await press(button(row('Network watch'), 'Set up'))

    // What it is for is said in the gear's name; the mDNS service types are not on the face of it.
    expect(sentence('It looks for')).toContain('It looks for Dante gear that announces itself on the network.')
    expect(read(sheet())).not.toContain('_netaudio')

    await press(word(sheet()!, 'Dante gear'))
    expect(editor().querySelector('input')!.value).toBe('_netaudio-arc._udp.local, _netaudio-cmc._udp.local')
  })

  it('does not move a setting on every letter typed, and refuses a number it cannot take', async () => {
    await page.show(<Settings />)
    await press(button(row('Network watch'), 'Set up'))
    await press(word(sheet()!, '30 seconds'))
    const field = editor().querySelector('input')!
    const after = (): number => useStore.getState().showSettings.presence.goneAfterSeconds

    await typeInto(field, '4')
    await typeInto(field, '45')
    expect(after()).toBe(30)
    await leave(field)
    expect(after()).toBe(45)

    await typeInto(field, '3')
    expect(plain(editor().querySelector('em'))).toBe('From 5 to 3600.')
    await leave(field)
    expect(after()).toBe(45)
  })

  // ── Remote control ──

  it('holds a port until the field is left: a listener is live the moment its port changes', async () => {
    await page.show(<Settings />)
    await press(button(row('Remote control'), 'Set up'))
    await press(word(sheet()!, String(defaultShowSettings().oscIn.port)))
    const field = editor().querySelector('input')!
    const port = (): number => useStore.getState().showSettings.oscIn.port

    await typeInto(field, '5')
    await typeInto(field, '5400')
    await typeInto(field, '54000')
    expect(port()).toBe(defaultShowSettings().oscIn.port)

    key('Enter', {}, field)
    expect(port()).toBe(54000)
    expect(sentence('Other gear sends OSC to')).toContain('port 54000.')
  })

  // ── This computer ──

  it('says where sound comes out, and opens Sound to change it', async () => {
    await page.show(<Settings />)
    const sound = [...page.container.querySelectorAll<HTMLElement>('.rd-row')].find(entry => plain(entry).includes('Sound comes out of'))!
    expect(plain(sound.querySelector('.rd-row-say'))).toBe('Sound comes out of this computer\'s usual output.')

    await press(button(sound, 'Change'))
    expect(useNav.getState().sheet).toBe('sound')
  })

  // ── Running the show ──

  it('says the window GO ignores a second press in as it was set, to the hundredth under a second', async () => {
    const before = useStore.getState().triggerGuard
    const said = (): string => plain([...page.container.querySelectorAll<HTMLElement>('.rd-row')].find(entry => plain(entry).startsWith('GO '))!)
    try {
      useStore.setState({ triggerGuard: { ...before, windowMs: 450 } })
      await page.show(<Settings />)
      // Typed in steps of a twentieth of a second: 0.45 read back as "0.5s" is not what was set.
      expect(said()).toBe('GO ignores a second press within 0.45s.')

      useStore.setState({ triggerGuard: { ...before, windowMs: 300 } })
      await settle()
      expect(said()).toBe('GO ignores a second press within 0.3s.')

      useStore.setState({ triggerGuard: { ...before, windowMs: 1500 } })
      await settle()
      expect(said()).toBe('GO ignores a second press within 1.5s.')
    } finally {
      useStore.setState({ triggerGuard: before })
    }
  })
})
