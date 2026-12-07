// The Activity page answers two questions: is everything all right, and what happened. It
// says what the services and devices report and nothing else — a wired pack does not grow a
// signal reading, a healthy connection is not offered a retry, and nothing is said about
// alarms when none stands — and under that it keeps the session's one history.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { Activity } from './Activity'
import { useNav } from './nav'
import { useStore } from '../store'
import { formatClock } from '../utils/cueDefaults'
import { button, hasButton, plain, press, read, settle, stage, typeInto, word, type Stage } from '../../../test/pageHands'
import type { DeviceState, ServiceStatus, ShowAlert, ShowEvent } from '../../../shared/show'

const AT = 1_700_000_000_000

function service(overrides: Partial<ServiceStatus> = {}): ServiceStatus {
  return { id: 'osc-in', label: 'OSC in', state: 'running', detail: 'listening on 0.0.0.0:53000', since: AT, ...overrides }
}

function device(overrides: Partial<DeviceState> = {}): DeviceState {
  return { id: 'shure:1', service: 'shure', name: 'SM58 #1', online: true, lastSeen: AT, ...overrides }
}

function alert(overrides: Partial<ShowAlert> = {}): ShowAlert {
  return { id: 1, at: AT, level: 'critical', source: 'shure', message: 'Shure API unreachable', ...overrides }
}

const EVENTS: ShowEvent[] = [
  { kind: 'osc', at: AT + 1000, from: '192.168.1.4:8000', address: '/cue/1/go', args: [{ type: 'i', value: 1 }] },
  { kind: 'midi', at: AT + 3000, device: 'Launchpad', message: { kind: 'noteOn', channel: 1, note: 60, velocity: 100 } },
  { kind: 'alert', at: AT + 4000, alert: alert({ at: AT + 4000, level: 'warning', source: 'rf', message: 'Pack 2 battery low' }) },
  { kind: 'service', at: AT + 5000, service: service({ state: 'failed', detail: 'connection refused' }) }
]

describe('Activity', () => {
  let page: Stage

  beforeEach(() => {
    page = stage()
    vi.mocked(window.cuerunner.show.restart).mockReset().mockResolvedValue({ ok: true })
    useStore.setState({ showServices: [], showDevices: [], showAlerts: [], showEvents: [], log: [] })
    useNav.setState({ view: 'activity', setting: null })
  })

  afterEach(() => {
    page.close()
    useStore.setState({ showServices: [], showDevices: [], showAlerts: [], showEvents: [], log: [] })
  })

  interface ShowState { services?: ServiceStatus[]; devices?: DeviceState[]; alerts?: ShowAlert[]; events?: ShowEvent[] }

  async function show(state: ShowState = {}): Promise<void> {
    useStore.setState({
      showServices: state.services ?? [],
      showDevices: state.devices ?? [],
      showAlerts: state.alerts ?? [],
      showEvents: state.events ?? []
    })
    await page.show(<Activity />)
  }

  const lead = (): string => plain(page.container.querySelector('.rd-lead p'))
  /** Every row above the history: what it says, and the light before it. */
  const rows = (): Array<{ says: string; level: string | null; row: HTMLElement }> =>
    [...page.container.querySelectorAll<HTMLElement>('.rd-row')].map(row => ({
      says: plain(row.querySelector('.rd-row-say')),
      level: row.querySelector('.rd-lampdot')?.getAttribute('data-level') ?? null,
      row
    }))
  const rowSaying = (text: string): HTMLElement => {
    const found = rows().find(entry => entry.says.includes(text))
    if (!found) throw new Error(`no row says "${text}"; the rows are ${JSON.stringify(rows().map(entry => entry.says))}`)
    return found.row
  }
  /** The history's lines: who, and what. */
  const lines = (): Array<{ at: string; who: string; what: string; problem: boolean }> =>
    [...page.container.querySelectorAll<HTMLElement>('.rd-ac-line')].map(line => ({
      at: plain(line.querySelector('time')),
      who: plain(line.querySelector('b')),
      what: plain(line.querySelector('span:last-child')),
      problem: line.getAttribute('data-problem') === 'true'
    }))

  // ── How things stand ──

  it('says nothing needs a look in a show with nothing connected, and lists nothing', async () => {
    await show()
    expect(lead()).toBe('Nothing needs a look.')
    expect(rows()).toEqual([])
    expect(page.container.textContent).not.toContain('Connected')
    expect(hasButton(page.container, 'Dismiss')).toBe(false)
  })

  it('says everything is connected when it is, and lists what is', async () => {
    await show({ services: [service()], devices: [device(), device({ id: 'shure:2', name: 'SM58 #2' })] })
    expect(lead()).toBe('Everything is connected.')
    expect(rows().map(entry => entry.says)).toEqual([
      'Remote control (OSC)Listening on 0.0.0.0:53000.',
      'SM58 #1',
      'SM58 #2'
    ])
    expect(rows().every(entry => entry.level === 'ok')).toBe(true)
  })

  /** The show's desk, reached over the network at this address. */
  const deskAt = (host: string, tcpPort = 51325): void => {
    const settings = useStore.getState().showSettings
    useStore.setState({ showSettings: { ...settings, desk: { ...settings.desk, host, tcpPort } } })
  }

  it('calls a desk on the network by what each link is for, once, with its address under it', async () => {
    deskAt('10.0.0.5')
    await show({
      services: [
        service({ id: 'midi-tcp', label: 'Desk (MIDI over TCP)', detail: 'connected to 10.0.0.5:51325' }),
        service({ id: 'sq-native', label: 'Desk (SQ native control)', detail: 'connected to 10.0.0.5:51326' })
      ],
      devices: [
        device({ id: 'midi-tcp:10.0.0.5:51325', service: 'midi-tcp', name: '10.0.0.5:51325' }),
        device({ id: 'sq-native:10.0.0.5:51326', service: 'sq-native', name: '10.0.0.5:51326', online: false })
      ],
      alerts: [alert({ level: 'warning', source: 'sq-native', deviceId: 'sq-native:10.0.0.5:51326', message: 'The desk closed the link' })]
    })
    expect(rows().map(entry => entry.says)).toEqual([
      `The desk closed the link.${formatClock(AT)}, from Sound desk’s DCA link`,
      'Sound desk10.0.0.5, port 51325',
      'Sound desk’s DCA link is not answering.10.0.0.5, port 51326'
    ])
  })

  it('leaves out a link to an address the show no longer points its desk at', async () => {
    deskAt('10.0.0.5', 40000)
    await show({
      services: [service({ id: 'midi-tcp', label: 'Desk (MIDI over TCP)', detail: 'connected to 10.0.0.5:40000' })],
      devices: [
        device({ id: 'midi-tcp:10.0.0.9:51325', service: 'midi-tcp', name: '10.0.0.9:51325', online: false }),
        device({ id: 'midi-tcp:10.0.0.5:51325', service: 'midi-tcp', name: '10.0.0.5:51325', online: false }),
        device({ id: 'midi-tcp:10.0.0.5:40000', service: 'midi-tcp', name: '10.0.0.5:40000' })
      ]
    })
    expect(rows().map(entry => entry.says)).toEqual(['Sound desk10.0.0.5, port 40000'])
  })

  it('names a desk whose link is in trouble once, among the troubles, and not again as connected', async () => {
    deskAt('10.0.0.5')
    await show({
      services: [service({ id: 'midi-tcp', label: 'Desk (MIDI over TCP)', state: 'degraded', detail: 'connection refused' })],
      devices: [device({ id: 'midi-tcp:10.0.0.5:51325', service: 'midi-tcp', name: '10.0.0.5:51325', online: false })]
    })
    expect(rows().map(entry => entry.says)).toEqual(['Sound desk is having trouble.Connection refused.'])
  })

  it('still lists a desk’s connection while no link to it has reported', async () => {
    await show({ services: [service({ id: 'midi-tcp', label: 'Desk (MIDI over TCP)', state: 'starting', detail: 'dialling 10.0.0.5:51325' })] })
    expect(rows().map(entry => entry.says)).toEqual(['Sound desk is starting…Dialling 10.0.0.5:51325.'])
  })

  it('offers another try only for a connection that is not working', async () => {
    await show({
      services: [
        service(),
        service({ id: 'shure', label: 'Shure API', state: 'failed', detail: 'connection refused' }),
        service({ id: 'midi-in', label: 'MIDI in', state: 'degraded', detail: 'no input ports' })
      ]
    })

    expect(lead()).toBe('2 things need a look.')
    const failed = rowSaying('Shure API has stopped working.')
    const troubled = rowSaying('MIDI in is having trouble.')
    const healthy = rowSaying('Remote control (OSC)')
    expect(plain(failed)).toContain('Connection refused.')
    expect(plain(troubled)).toContain('No input ports.')
    expect(failed.querySelector('.rd-lampdot')?.getAttribute('data-level')).toBe('broken')
    expect(troubled.querySelector('.rd-lampdot')?.getAttribute('data-level')).toBe('look')
    expect(hasButton(healthy, 'Try again')).toBe(false)
    expect(hasButton(troubled, 'Try again')).toBe(true)

    await press(button(failed, 'Try again'))
    expect(window.cuerunner.show.restart).toHaveBeenCalledTimes(1)
    expect(window.cuerunner.show.restart).toHaveBeenCalledWith('shure')
  })

  it('says under the row why a connection would not be tried again', async () => {
    await show({ services: [service({ id: 'shure', label: 'Shure API', state: 'failed', detail: 'connection refused' })] })

    vi.mocked(window.cuerunner.show.restart).mockResolvedValue({ ok: false, error: 'the rack is switched off' })
    await press(button(rowSaying('Shure API'), 'Try again'))
    expect(plain(rowSaying('Shure API'))).toContain('The rack is switched off.')

    // A call that fails outright is said the same way, and never left dangling.
    vi.mocked(window.cuerunner.show.restart).mockRejectedValue(new Error('no such service'))
    await press(button(rowSaying('Shure API'), 'Try again'))
    expect(plain(rowSaying('Shure API'))).toContain('No such service.')
  })

  it('reads out only what a device reports, each number with its name', async () => {
    await show({
      devices: [
        device({ id: 'a', name: 'SM58 #1', battery: { percent: 42, minutes: 18 }, rf: { level: -62, unit: 'dBm' }, audio: { level: 80 }, frequency: 606.5 }),
        device({ id: 'b', name: 'IEM pack', battery: { percent: 90 } }),
        device({ id: 'c', name: 'ULXD', rf: { level: 80, unit: 'percent' }, audio: { level: 0, muted: true } }),
        device({ id: 'd', name: 'Wired pack', online: false })
      ]
    })

    expect(rows().map(entry => entry.says)).toEqual([
      'SM58 #1battery 42%, about 18 min left, signal −62 dBm, level 80%, 606.500 MHz',
      'IEM packbattery 90%',
      'ULXDsignal 80%, level 0%, muted',
      'Wired pack is not answering.'
    ])
    // The one that has gone quiet is the one thing to look at.
    expect(rows().map(entry => entry.level)).toEqual(['ok', 'ok', 'ok', 'look'])
    expect(lead()).toBe('1 thing needs a look.')
  })

  it('shows each alarm at its level, says where it came from, and puts it away', async () => {
    await show({
      devices: [device({ id: 'rf:ch2', name: 'Sancho' })],
      alerts: [
        alert({ id: 7, level: 'warning', message: 'battery low — 19% left', deviceId: 'rf:ch2', source: 'rf' }),
        alert({ id: 8, level: 'info', message: 'OSC listener started', source: 'osc-in' })
      ]
    })

    const low = rowSaying('Battery low. 19% left.')
    expect(low.querySelector('.rd-lampdot')?.getAttribute('data-level')).toBe('look')
    expect(plain(low)).toContain(`${formatClock(AT)}, from Sancho`)
    expect(plain(rowSaying('OSC listener started.'))).toContain('from Remote control (OSC)')
    // Something said for information is not something to look at.
    expect(lead()).toBe('1 thing needs a look.')

    await press(button(low, 'Dismiss'))
    expect(useStore.getState().showAlerts.map(entry => entry.id)).toEqual([8])
    expect(lead()).toBe('Everything is connected.')

    await press(button(rowSaying('OSC listener started.'), 'Dismiss'))
    expect(hasButton(page.container, 'Dismiss')).toBe(false)
  })

  it('puts every alarm away at once when there is more than one', async () => {
    await show({ alerts: [alert({ id: 1 }), alert({ id: 2, level: 'warning', message: 'Dante endpoint left the network' })] })
    expect(lead()).toBe('2 things need a look.')

    await press(button(page.container, 'Dismiss all'))
    expect(useStore.getState().showAlerts).toEqual([])
    expect(lead()).toBe('Nothing needs a look.')
  })

  it('sends the way to switch a connection on to Settings, and does not list what is off as trouble', async () => {
    await show({ services: [service(), service({ id: 'companion', label: 'Companion', state: 'stopped', detail: 'disabled' })] })
    expect(lead()).toBe('Everything is connected.')
    expect(rows().map(entry => entry.says)).toEqual(['Remote control (OSC)Listening on 0.0.0.0:53000.'])

    await press(button(page.container, '1 more is switched off'))
    expect(useNav.getState().view).toBe('settings')
  })

  // ── What happened ──

  it('says nothing has happened yet, then writes each line down as it happens', async () => {
    await show()
    expect(lines()).toEqual([])
    expect(page.container.textContent).toContain('Nothing has happened yet.')

    useStore.getState().appendLog([{ level: 'info', message: 'started', label: '4 · Strings Patch' }])
    await settle()
    useStore.getState().appendLog([{ level: 'error', message: 'No MIDI output port is set for this cue', label: '4 · Strings Patch' }])
    await settle()

    expect(lines().map(line => [line.who, line.what, line.problem])).toEqual([
      ['4 Strings Patch', 'started', false],
      ['4 Strings Patch', 'No MIDI output port is set for this cue', true]
    ])
    expect(page.container.textContent).not.toContain('Nothing has happened yet.')
  })

  it('says what came in from outside in plain words, in its place by time', async () => {
    useStore.setState({ log: [{ id: 1, at: AT + 2000, level: 'info', message: 'completed in 2000ms', label: '1 · Walk-in' }] })
    await show({ events: EVENTS })

    // The alarm and the service's change of state are said above, where they stand.
    expect(lines().map(line => [line.at, line.who, line.what])).toEqual([
      [formatClock(AT + 1000), 'Remote control', '/cue/1/go from 192.168.1.4:8000 1'],
      [formatClock(AT + 2000), '1 Walk-in', 'completed in 2000ms'],
      [formatClock(AT + 3000), 'MIDI', 'noteOn ch1 60/100']
    ])
  })

  it('shows either half of the history, or only what went wrong', async () => {
    useStore.setState({
      log: [
        { id: 1, at: AT, level: 'info', message: 'started', label: '1 · Walk-in' },
        { id: 2, at: AT + 500, level: 'error', message: 'request failed', label: '6 · Trigger Video' }
      ]
    })
    await show({ events: EVENTS })
    const choose = async (from: string, to: string): Promise<void> => {
      await press(word(page.container, from))
      await press(button(page.container.querySelector('.rd-tok-pop')!, to))
    }
    expect(lines()).toHaveLength(4)

    await choose('everything', 'what the cues did')
    expect(lines().map(line => line.what)).toEqual(['started', 'request failed'])
    expect(read(page.container.querySelector('.rd-ac-bar .rd-say'))).toBe('Showing what the cues did')

    await choose('what the cues did', 'what came in')
    expect(lines().map(line => line.who)).toEqual(['Remote control', 'MIDI'])

    await choose('what came in', 'problems')
    expect(lines().map(line => line.what)).toEqual(['request failed'])
  })

  it('finds a line by what it says, and says so when nothing matches', async () => {
    useStore.setState({
      log: [
        { id: 1, at: AT, level: 'info', message: 'started', label: '1 · Walk-in' },
        { id: 2, at: AT + 500, level: 'info', message: 'started', label: '6 · Trigger Video' }
      ]
    })
    await show()
    const find = page.container.querySelector<HTMLInputElement>('input[aria-label="Find in what happened"]')!

    await typeInto(find, 'video')
    expect(lines().map(line => line.who)).toEqual(['6 Trigger Video'])

    await typeInto(find, 'thunder')
    expect(lines()).toEqual([])
    expect(page.container.textContent).toContain('Nothing matches.')
  })

  it('says a line that happened twice in a row once, with the count', async () => {
    await show()
    useStore.getState().appendLog([{ level: 'info', message: 'tick' }, { level: 'info', message: 'tick' }, { level: 'info', message: 'tock' }])
    await settle()
    expect(lines().map(line => line.what)).toEqual(['tick×2', 'tock'])
  })

  it('clears both halves from the screen at once, and says the file still has them', async () => {
    useStore.getState().appendLog([{ level: 'info', message: 'started' }])
    await show({ events: EVENTS })
    expect(lines()).toHaveLength(3)

    await press(button(page.container, 'Clear the screen. The log file keeps everything.'))

    expect(useStore.getState().log).toEqual([])
    expect(useStore.getState().showEvents).toEqual([])
    expect(lines()).toEqual([])
    expect(page.container.textContent).toContain('Cleared from the screen. The log file keeps everything.')
    // And what is written after that is shown again.
    useStore.getState().appendLog([{ level: 'info', message: 'started again' }])
    await settle()
    expect(lines().map(line => line.what)).toEqual(['started again'])
  })
})
