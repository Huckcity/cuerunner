// The Packs page is where the person minding the radio mics finds the one in trouble and
// says who is wearing what. These tests hold what they rely on: the worst pack is the
// first card, a pack with no reading is not drawn as a pack at zero, the sentence at the
// top is the pre-show check and changes as the readings do, and a pack that changes hands
// leaves the same swap behind in the show and the log that the report is built from.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Packs } from './Packs'
import { useStore } from '../store'
import { formatClock } from '../utils/cueDefaults'
import { DEMO_PACK_COUNT, DEMO_SOURCE_ID, defaultShowSettings } from '../../../shared/show'
import type { DeviceState, Performer, RfPack, RfSwap, ShowAlert, TelemetrySource } from '../../../shared/show'
import type { RfIncident } from '../utils/rfIncidents'

const AT = 1_700_000_000_000
const FRESH = useStore.getState()
/** A time as a pack's sheet says it: hours and minutes. */
const clock = (at: number): string => formatClock(at).slice(0, 5)

function pack(overrides: Partial<RfPack> = {}): RfPack {
  return { id: 'p-1', label: 'Pack 1', channelId: 'ch-1', performerId: null, notes: '', ...overrides }
}

function device(overrides: Partial<DeviceState> = {}): DeviceState {
  return { id: 'rf:ch-1', service: 'rf', name: 'Pack 1', online: true, lastSeen: AT, ...overrides }
}

function performer(overrides: Partial<Performer> = {}): Performer {
  return { id: 'perf-1', name: 'Aldonza', role: 'lead', notes: '', channelId: null, ...overrides }
}

function alert(overrides: Partial<ShowAlert> = {}): ShowAlert {
  return { id: 1, at: AT, level: 'critical', source: 'rf', message: 'Pack 1 is down to 5%', ...overrides }
}

function swap(overrides: Partial<RfSwap> = {}): RfSwap {
  return { at: AT, packId: 'p-1', packLabel: 'Pack 1', from: null, to: 'Aldonza', ...overrides }
}

const fileOfReadings: TelemetrySource = { id: 'rack-a', label: 'Rack A', kind: 'file', target: '/readings.json', pollMs: 2000, timeoutMs: 1500 }

interface PageState {
  packs?: RfPack[]
  performers?: Performer[]
  devices?: DeviceState[]
  alerts?: ShowAlert[]
  swaps?: RfSwap[]
  incidents?: RfIncident[]
  sources?: TelemetrySource[]
}

let container: HTMLDivElement
let root: Root

// jsdom draws nothing, so it has nothing to scroll: an open word or menu asks to be brought into view.
beforeAll(() => { Element.prototype.scrollIntoView = () => {} })

beforeEach(() => {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  useStore.setState(FRESH, true)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.restoreAllMocks()
  useStore.setState(FRESH, true)
})

async function show(state: PageState = {}): Promise<void> {
  const defaults = defaultShowSettings()
  await act(async () => {
    useStore.setState({
      showSettings: {
        ...defaults,
        rf: { ...defaults.rf, sources: state.sources ?? [], plot: { packs: state.packs ?? [] }, swaps: state.swaps ?? [] },
        cast: { ...defaults.cast, performers: state.performers ?? [] }
      },
      showDevices: state.devices ?? [],
      showAlerts: state.alerts ?? [],
      rfIncidents: state.incidents ?? []
    })
    root.render(<Packs />)
  })
}

const rf = () => useStore.getState().showSettings.rf
const log = () => useStore.getState().log
const texts = (selector: string, within: ParentNode = container): string[] =>
  [...within.querySelectorAll(selector)].map(el => el.textContent ?? '')

// ── The page ──
const lead = (): string => container.querySelector('.rd-lead p')?.textContent ?? ''
const leadLevel = (): string | null => container.querySelector('.rd-lead .rd-lampdot')?.getAttribute('data-level') ?? null
const cards = (): HTMLElement[] => [...container.querySelectorAll<HTMLElement>('.rd-pk-tile')]
const labels = (): string[] => texts('.rd-pk-label')
/** Cards move as their packs' states change, so one is found by the pack it names. */
function card(label: string): HTMLElement {
  const found = cards().find(each => each.querySelector('.rd-pk-label')?.textContent === label)
  if (found === undefined) throw new Error(`no card for “${label}”`)
  return found
}
const stands = (label: string): string => card(label).querySelector('.rd-pk-words')?.textContent ?? ''

// ── Pressing things ──
const click = (el: Element): Promise<void> => act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })) })

function button(name: string, within: ParentNode = container): HTMLButtonElement {
  const found = [...within.querySelectorAll('button')].find(each => each.textContent === name)
  if (found === undefined) throw new Error(`no “${name}” to press`)
  return found
}
const offered = (name: string): boolean => [...container.querySelectorAll('button')].some(each => each.textContent === name)

/** A choice in an open menu, by what it is called (each also carries a line saying what for). */
function choice(name: string): HTMLElement {
  const found = [...container.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(each => each.querySelector('b')?.textContent === name)
  if (found === undefined) throw new Error(`no “${name}” in the menu`)
  return found
}

// ── A pack, opened ──
const sheet = (): HTMLElement | null => container.querySelector<HTMLElement>('[role="dialog"]')
function open(): HTMLElement {
  const found = sheet()
  if (found === null) throw new Error('no pack is open')
  return found
}
const openPack = (label: string): Promise<void> => click(card(label).querySelector('.rd-pk-tile-main')!)
const sentence = (): string => open().querySelector('.rd-pk-sentence')?.textContent ?? ''
const events = (): string[] => texts('.rd-pk-events li span', open())
/** The readings of the open pack: what each is called, and what is said of it. */
function readings(): Record<string, string> {
  const names = texts('.rd-pk-read dt', open())
  const said = texts('.rd-pk-read dd', open())
  return Object.fromEntries(names.map((name, index) => [name, said[index]]))
}

/** A word of the open pack's sentence that can be pressed to change it. */
function word(text: string): HTMLElement {
  const found = [...open().querySelectorAll<HTMLElement>('.rd-pk-sentence [role="button"]')].find(each => each.textContent === text)
  if (found === undefined) throw new Error(`“${text}” is not a word of the sentence: ${sentence()}`)
  return found
}
/** What an open word offers to choose from. */
const choices = (): string[] => texts('.rd-tok-pop .rd-pick-list button', open())
const pick = (name: string): Promise<void> => click(button(name, open().querySelector('.rd-tok-pop')!))

function field(name: string): HTMLInputElement {
  const found = open().querySelector<HTMLInputElement>(`input[aria-label="${name}"]`)
  if (found === null) throw new Error(`no “${name}” field`)
  return found
}

// React keeps its own record of a field's value, so it is set past that, as a keystroke would.
async function type(input: HTMLInputElement | HTMLTextAreaElement, value: string): Promise<void> {
  await act(async () => {
    const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const key = (el: Element, name: string): Promise<void> =>
  act(async () => { el.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true })) })
/** Pressing somewhere else on the sheet: how an open word is left. */
const pressElsewhere = (): Promise<void> =>
  act(async () => { open().querySelector('h2')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })) })
const leave = (el: Element): Promise<void> => act(async () => { el.dispatchEvent(new FocusEvent('focusout', { bubbles: true })) })

describe('Packs, with nothing to show', () => {
  it('says so, and brings in the pretend rack from there', async () => {
    await show()
    expect(container.querySelector('.rd-blank h2')?.textContent).toBe('No packs yet')
    expect(cards()).toHaveLength(0)

    await click(button('Try with a pretend rack'))

    expect(rf().sources.map(source => source.id)).toEqual([DEMO_SOURCE_ID])
    expect(rf().plot.packs).toHaveLength(DEMO_PACK_COUNT)
    expect(useStore.getState().showSettings.cast.performers).toHaveLength(DEMO_PACK_COUNT)
    expect(cards()).toHaveLength(DEMO_PACK_COUNT)
    expect(container.querySelector('.rd-blank')).toBeNull()

    // Once it is here it is not offered a second time: the page is the show's.
    expect(offered('Try with a pretend rack')).toBe(false)
    await click(button('Add one by hand'))
    expect(texts('[role="menuitem"] b')).not.toContain('A pretend rack')
  })

  it('leaves another service\'s devices off the page', async () => {
    await show({ devices: [device({ id: 'presence:amp', service: 'presence', name: 'Amp 1' })] })

    expect(container.querySelector('.rd-blank')).not.toBeNull()
    expect(cards()).toHaveLength(0)
  })
})

describe('Packs, the cards', () => {
  it('puts the worst first: not ready, then worth a look, then ready, each in the list\'s own order', async () => {
    await show({
      packs: [
        pack({ id: 'p-ok', label: 'Pack ok', channelId: 'ch-ok' }),
        pack({ id: 'p-low-1', label: 'Pack low one', channelId: 'ch-low-1' }),
        pack({ id: 'p-unpatched', label: 'Pack unpatched', channelId: null }),
        pack({ id: 'p-critical', label: 'Pack critical', channelId: 'ch-critical' }),
        pack({ id: 'p-offline', label: 'Pack offline', channelId: 'ch-offline' }),
        pack({ id: 'p-silent', label: 'Pack silent', channelId: 'ch-silent' }),
        pack({ id: 'p-low-2', label: 'Pack low two', channelId: 'ch-low-2' })
      ],
      devices: [
        device({ id: 'rf:ch-ok', battery: { percent: 80 }, rf: { level: -50, unit: 'dBm' } }),
        device({ id: 'rf:ch-low-1', battery: { percent: 20 } }),
        device({ id: 'rf:ch-low-2', rf: { level: -78, unit: 'dBm' } }),
        device({ id: 'rf:ch-critical', battery: { percent: 5 } }),
        device({ id: 'rf:ch-offline', online: false, battery: { percent: 90 } })
      ]
    })

    // A dying pack leads the ones that have gone quiet: it still needs a swap before the next
    // entrance. A pack with no receiver is a job waiting to be done, so it is the last of the
    // ones worth a look, ahead only of those with nothing wrong.
    expect(labels()).toEqual([
      'Pack critical', 'Pack offline', 'Pack silent',
      // Within a band the list's own order stands: the two low packs did not swap.
      'Pack low one', 'Pack low two', 'Pack unpatched',
      'Pack ok'
    ])
    expect(cards().map(each => each.getAttribute('data-level'))).toEqual(['broken', 'broken', 'broken', 'look', 'look', 'look', 'ok'])
    expect(labels().map(stands)).toEqual([
      'Battery at 5%', 'Stopped reporting', 'Not heard from. Is it switched on?',
      'Battery at 20%', 'Weak signal', 'Not linked to a receiver yet',
      'Ready'
    ])
  })

  it('draws the battery and the signal from the reading, and nothing for a reading that was not given', async () => {
    await show({
      packs: [
        pack({ id: 'p-full', label: 'Pack full', channelId: 'ch-full' }),
        pack({ id: 'p-bare', label: 'Pack bare', channelId: 'ch-bare' }),
        pack({ id: 'p-clamp', label: 'Pack clamp', channelId: 'ch-clamp' })
      ],
      devices: [
        device({ id: 'rf:ch-full', battery: { percent: 19 }, rf: { level: -62, unit: 'dBm' }, frequency: 606.5, audio: { level: 40, muted: true } }),
        device({ id: 'rf:ch-bare' }),
        device({ id: 'rf:ch-clamp', rf: { level: -100, unit: 'dBm' } })
      ]
    })

    const full = card('Pack full')
    const battery = full.querySelector<HTMLElement>('.rd-pk-batt')!
    expect(battery.textContent).toBe('19%')
    expect(battery.querySelector<HTMLElement>('b')!.style.width).toBe('19%')
    // Coloured by the show's own lines: 19% is under the one that needs a look.
    expect(battery.getAttribute('data-level')).toBe('look')
    // -62 dBm is 56% of the way from -90 to -40: three of the four bars.
    const signal = full.querySelector<HTMLElement>('.rd-pk-sig')!
    expect(signal.title).toBe('Signal -62 dBm')
    expect(signal.querySelectorAll('i[data-on="true"]')).toHaveLength(3)
    expect(signal.getAttribute('data-weak')).toBe('false')

    // No reading means no battery and no bars: absence is not a measurement.
    const bare = card('Pack bare')
    expect(bare.querySelector('.rd-pk-batt')).toBeNull()
    expect(bare.querySelector('.rd-pk-sig')).toBeNull()
    expect(stands('Pack bare')).toBe('Ready')

    // Off the bottom of the scale is the least there is to draw, and said to be weak.
    const clamp = card('Pack clamp').querySelector<HTMLElement>('.rd-pk-sig')!
    expect(clamp.querySelectorAll('i[data-on="true"]')).toHaveLength(1)
    expect(clamp.getAttribute('data-weak')).toBe('true')

    // What the transmitter said beyond that is on the pack, opened.
    await openPack('Pack full')
    expect(readings()).toMatchObject({ Battery: '19%', Signal: 'good-62 dBm', Frequency: '606.500 MHz', Sound: 'muted at the receiver' })
    expect(texts('.rd-pk-also', open())).toEqual(['Muted at the receiver'])
  })

  it('has no readings to show on a pack that gave none', async () => {
    await show({ packs: [pack()], devices: [device()] })

    await openPack('Pack 1')

    expect(open().querySelector('.rd-pk-read')).toBeNull()
  })

  it('names who wears each pack, or says nobody does yet, and gives the part they play on the pack', async () => {
    await show({
      packs: [pack({ id: 'p-cast', performerId: 'perf-1' }), pack({ id: 'p-spare', label: 'Pack spare', channelId: 'ch-2' })],
      performers: [performer()]
    })

    expect(texts('.rd-pk-who')).toEqual(['Aldonza', 'Nobody yet'])

    await openPack('Pack 1')
    expect(open().querySelector('h2')?.textContent).toBe('Aldonza')
    expect(sentence()).toBe('Pack 1 is worn by Aldonza (lead) and is heard on ch-1.')
  })

  it('shows only the alarms about packs, and puts one away', async () => {
    await show({
      packs: [pack()],
      alerts: [
        alert({ id: 7, level: 'warning', deviceId: 'rf:ch-1', message: 'Pack 1 is down to 20%' }),
        alert({ id: 8, message: 'Shure API unreachable' }),
        alert({ id: 9, deviceId: 'shure:1', message: 'Receiver offline' })
      ]
    })

    expect(texts('.rd-pk-alerts p span')).toEqual(['Pack 1 is down to 20%.'])
    expect([...container.querySelectorAll('.rd-pk-alerts p')].map(el => el.getAttribute('data-level'))).toEqual(['warning'])

    await click(container.querySelector('.rd-pk-alerts button[title="Dismiss"]')!)

    expect(useStore.getState().showAlerts.map(each => each.id)).toEqual([8, 9])
    expect(container.querySelector('.rd-pk-alerts')).toBeNull()
  })

  it('shows a channel that is reporting when the show lists no packs at all, under the name its receiver gives it', async () => {
    // A receiver found on the network and nothing typed in: the page is not empty.
    await show({
      // -83 dBm is below the show's line, and the receiver says the link is fine: its word stands.
      devices: [device({ id: 'rf:ew-dx:5364000906:0', name: '37', battery: { percent: 76 }, rf: { level: -83, unit: 'dBm', weak: false } })]
    })

    expect(container.querySelector('.rd-blank')).toBeNull()
    expect(labels()).toEqual(['37'])
    expect(stands('37')).toBe('Ready')
    expect(card('37').getAttribute('data-level')).toBe('ok')
    // Nobody has been asked who wears it, so it does not say that nobody does.
    expect(texts('.rd-pk-who')).toEqual(['Not in your list'])
    expect(lead()).toBe('The one pack is ready.')
  })

  it('shows a reporting channel beside a list that does not mention it, and sorts it by how it stands', async () => {
    await show({
      packs: [pack({ label: 'Aldonza' })],
      devices: [
        device({ id: 'rf:ch-1', name: 'Aldonza', battery: { percent: 80 } }),
        device({ id: 'rf:spare', name: 'Spare', battery: { percent: 4 } })
      ]
    })

    // The spare pack is in trouble, so it leads, listed or not.
    expect(labels()).toEqual(['Spare', 'Aldonza'])
    expect(card('Spare').getAttribute('data-level')).toBe('broken')
    expect(card('Spare').getAttribute('data-listed')).toBe('false')
    expect(card('Aldonza').getAttribute('data-listed')).toBe('true')
  })

  it('does not show a channel twice when a pack in the list already has it', async () => {
    await show({
      packs: [pack({ label: 'Aldonza' })],
      devices: [device({ id: 'rf:ch-1', name: 'Aldonza', battery: { percent: 80 } })]
    })

    expect(labels()).toEqual(['Aldonza'])
  })

  it('says what the pack itself complains of: the worst on the card, the rest on the pack', async () => {
    await show({
      packs: [pack({ label: 'Aldonza' })],
      devices: [device({
        id: 'rf:ch-1',
        battery: { percent: 90 },
        // Given the mild one first: the one that stops the pack working is still what the card says.
        warnings: [{ text: 'audio clipping' }, { text: 'encryption error — no audio', critical: true }]
      })]
    })

    expect(stands('Aldonza')).toBe('Encryption error — no audio')
    // A full battery does not make up for a pack that cannot be heard.
    expect(card('Aldonza').getAttribute('data-level')).toBe('broken')

    await openPack('Aldonza')
    expect(open().querySelector('.rd-pk-verdict')?.textContent).toBe('Encryption error — no audio')
    expect(texts('.rd-pk-also', open())).toEqual(['Audio clipping'])
  })

  it('shows the note about a pack on its card', async () => {
    await show({ packs: [pack({ notes: 'Spare — swap with 4' })] })

    expect(texts('.rd-pk-note')).toEqual(['Spare — swap with 4'])
  })
})

describe('Packs, the sentence that says whether they are ready', () => {
  const rack = (devices: DeviceState[], performers: Performer[] = []): PageState => ({
    packs: [pack({ id: 'p-1', label: 'Pack 1', channelId: 'ch-1' }), pack({ id: 'p-2', label: 'Pack 2', channelId: 'ch-2', performerId: performers[0]?.id ?? null })],
    devices,
    performers
  })

  it('says every pack is ready when they are', async () => {
    await show(rack([device({ id: 'rf:ch-1' }), device({ id: 'rf:ch-2' })]))

    expect(lead()).toBe('All 2 packs are ready.')
    expect(leadLevel()).toBe('ok')
    expect(labels().map(stands)).toEqual(['Ready', 'Ready'])
  })

  it('names what is not ready by who wears it, and counts what is only worth a look', async () => {
    await show(rack(
      [
        device({ id: 'rf:ch-1', battery: { percent: 20 } }),
        device({ id: 'rf:ch-2', warnings: [{ text: 'encryption error — no audio', critical: true }] })
      ],
      [performer({ id: 'who', name: 'Dulcinea' })]
    ))

    expect(lead()).toBe('Dulcinea\'s pack is not ready. 1 more needs a look.')
    expect(leadLevel()).toBe('broken')
    // Worst first, each with why.
    expect(labels()).toEqual(['Pack 2', 'Pack 1'])
    expect(labels().map(stands)).toEqual(['Encryption error — no audio', 'Battery at 20%'])
  })

  it('says a pack needs a look, and that the rest are ready, when nothing is worse than that', async () => {
    await show(rack([device({ id: 'rf:ch-1', battery: { percent: 20 } }), device({ id: 'rf:ch-2' })]))

    expect(lead()).toBe('Pack 1 needs a look. The other one is ready.')
    expect(leadLevel()).toBe('look')
  })

  it('counts them once there are too many to name', async () => {
    await show({
      packs: [pack({ id: 'a', label: 'A', channelId: 'a' }), pack({ id: 'b', label: 'B', channelId: 'b' }), pack({ id: 'c', label: 'C', channelId: 'c' })]
    })

    expect(lead()).toBe('3 packs are not ready.')
  })

  it('changes as the readings do, which is how it goes green', async () => {
    await show(rack([device({ id: 'rf:ch-1', battery: { percent: 5 } }), device({ id: 'rf:ch-2' })]))
    expect(lead()).toBe('Pack 1 is not ready.')
    expect(leadLevel()).toBe('broken')

    await act(async () => {
      useStore.setState({ showDevices: [device({ id: 'rf:ch-1', battery: { percent: 100 } }), device({ id: 'rf:ch-2' })] })
    })

    expect(lead()).toBe('All 2 packs are ready.')
    expect(leadLevel()).toBe('ok')
  })

  it('asks about a channel that is reporting even when no pack in the list has it', async () => {
    await show({ devices: [device({ id: 'rf:spare', name: 'Spare', battery: { percent: 4 } })] })

    expect(lead()).toBe('Spare is not ready.')
    expect(stands('Spare')).toBe('Battery at 4%')
  })

  it('does not call a rack with no packs ready', async () => {
    await show({ sources: [fileOfReadings] })

    expect(lead()).toBe('No pack has been heard from yet.')
    expect(leadLevel()).toBe('look')
    // And there is nothing to copy.
    expect(offered('Copy')).toBe(false)
  })
})

describe('Packs, copied', () => {
  function clipboard(writeText: (text: string) => Promise<void>) {
    const spy = vi.fn(writeText)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: spy }, configurable: true })
    return spy
  }

  it('copies the check as text, to send to whoever is on the deck', async () => {
    const writeText = clipboard(() => Promise.resolve())
    await show({
      packs: [pack({ label: 'Aldonza' }), pack({ id: 'p-2', label: 'Lead', channelId: 'ch-2' })],
      devices: [device({ id: 'rf:ch-1', battery: { percent: 5 } }), device({ id: 'rf:ch-2' })]
    })

    await click(button('Copy'))
    await click(choice('The check'))

    expect(writeText).toHaveBeenCalledWith(['1 of 2 packs ready.', 'NOT READY Aldonza: battery 5%'].join('\n'))
    // The button says it went.
    expect(offered('Copied')).toBe(true)
  })

  it('copies the report: what each pack has been through, and every swap', async () => {
    const writeText = clipboard(() => Promise.resolve())
    await show({
      packs: [pack({ label: 'Aldonza', performerId: 'perf-1' })],
      performers: [performer({ name: 'Dulcinea' })],
      devices: [device({ id: 'rf:ch-1', history: { lowestPercent: 6, lowestAt: AT, dropouts: 2 } })],
      swaps: [swap({ at: AT + 1000, packLabel: 'Aldonza', from: null, to: 'Dulcinea' })],
      incidents: [{ at: AT + 2000, channelId: 'ch-1', name: 'Aldonza', kind: 'dropout', text: 'went quiet', cue: { number: '47', name: 'Walk-in' } }]
    })

    await click(button('Copy'))
    await click(choice('The report'))

    const copied = writeText.mock.calls[0][0].split('\n')
    expect(copied.slice(1)).toEqual([
      `Aldonza — Dulcinea (lead), lowest 6% at ${formatClock(AT)}, 2 dropouts`,
      `  ${formatClock(AT + 2000)} went quiet during cue 47 Walk-in`,
      '',
      'Swaps (1):',
      `  ${formatClock(AT + 1000)}  Aldonza unassigned → Dulcinea`
    ])
  })

  it('says so in the log when the clipboard cannot be reached, and does not claim it copied', async () => {
    clipboard(() => Promise.reject(new Error('denied')))
    await show({ packs: [pack()], devices: [device()] })

    await click(button('Copy'))
    await click(choice('The check'))

    expect(log().map(entry => [entry.level, entry.message])).toEqual([['error', 'Could not copy the wireless report to the clipboard']])
    expect(offered('Copied')).toBe(false)
  })
})

describe('Packs, what a pack has been through', () => {
  it('says what went wrong with a pack and what was playing, on the pack', async () => {
    await show({
      packs: [pack({ label: 'Aldonza' })],
      devices: [device({ id: 'rf:ch-1', history: { dropouts: 1 } })],
      incidents: [
        { at: AT, channelId: 'ch-1', name: 'Aldonza', kind: 'dropout', text: 'went quiet', cue: { number: '47', name: 'Walk-in' } },
        { at: AT + 60_000, channelId: 'ch-1', name: 'Aldonza', kind: 'warning', text: 'audio clipping', cue: null },
        // Another pack's trouble is not this one's.
        { at: AT + 90_000, channelId: 'ch-2', name: 'Lead', kind: 'dropout', text: 'went quiet', cue: null }
      ]
    })

    expect(card('Aldonza').querySelector('.rd-pk-past')?.textContent).toBe('1 dropout')

    await openPack('Aldonza')
    expect(events()).toEqual(['Went quiet during cue 47 Walk-in', 'Audio clipping between cues'])
    expect(texts('.rd-pk-events time', open())).toEqual([clock(AT), clock(AT + 60_000)])
    // A dropout is marked as the worse of the two.
    expect([...open().querySelectorAll('.rd-pk-events .rd-lampdot')].map(el => el.getAttribute('data-level'))).toEqual(['broken', 'look'])
  })

  it('has nothing to say of the past for a pack that has had none', async () => {
    await show({ packs: [pack({ label: 'Aldonza' })], devices: [device({ id: 'rf:ch-1' })] })

    expect(card('Aldonza').querySelector('.rd-pk-past')).toBeNull()
    await openPack('Aldonza')
    expect(open().querySelector('.rd-pk-events')).toBeNull()
  })

  it('keeps the night of a channel that is in no list, so a show that lists no packs can still ask', async () => {
    await show({ devices: [device({ id: 'rf:spare', name: 'Spare', history: { lowestPercent: 6, lowestAt: AT, dropouts: 2 } })] })

    expect(card('Spare').querySelector('.rd-pk-past')?.textContent).toBe('2 dropouts')
    await openPack('Spare')
    expect(readings()).toMatchObject({ Lowest: `6% at ${clock(AT)}`, Dropouts: '2' })
  })

  it('lists each time the pack changed hands, in the order it happened, and no other pack\'s', async () => {
    await show({
      packs: [pack()],
      swaps: [
        swap({ at: AT + 1000, from: null, to: 'Aldonza' }),
        swap({ at: AT + 2000, packId: 'p-other', packLabel: 'Pack 2', from: null, to: 'Pedro' }),
        swap({ at: AT + 120_000, from: 'Aldonza', to: 'Sancho' })
      ]
    })

    expect(card('Pack 1').querySelector('.rd-pk-past')?.textContent).toBe('2 swaps')
    await openPack('Pack 1')
    expect(events()).toEqual(['Given to Aldonza', 'Went from Aldonza to Sancho'])
    expect(texts('.rd-pk-events time', open())).toEqual([clock(AT + 1000), clock(AT + 120_000)])
  })
})

// Who is wearing what is said on the pack itself. Each of these is something done in the
// middle of a show, with a performer waiting in the wings.
describe('Packs, a pack opened to say who wears it and where it is heard', () => {
  it('adds a pack that nobody wears and no receiver hears, and opens it', async () => {
    await show()

    await click(button('Add one by hand'))
    await click(choice('Just a pack'))

    // Who wears it and where it is heard are both decisions, so neither is filled in.
    expect(rf().plot.packs).toMatchObject([{ label: 'Pack 1', performerId: null, channelId: null }])
    expect(sentence()).toBe('Pack 1 is worn by nobody yet and is heard on no receiver yet.')
    expect(texts('.rd-pk-who')).toEqual(['Nobody yet'])
    expect(stands('Pack 1')).toBe('Not linked to a receiver yet')

    await click(open().querySelector('button[title="Close"]')!)
    await click(button('Add a pack'))

    expect(rf().plot.packs.map(each => each.label)).toEqual(['Pack 1', 'Pack 2'])
    expect(open().querySelector('h2')?.textContent).toBe('Pack 2')
  })

  it('removes a pack from the list', async () => {
    await show({ packs: [pack(), pack({ id: 'p-2', label: 'Pack 2', channelId: null })] })

    await openPack('Pack 1')
    await click(button('Remove this pack'))

    expect(rf().plot.packs.map(each => each.label)).toEqual(['Pack 2'])
    expect(labels()).toEqual(['Pack 2'])
    expect(sheet()).toBeNull()
  })

  it('keeps a new name when the word is left, and no sooner', async () => {
    await show({ packs: [pack({ channelId: null })] })
    await openPack('Pack 1')

    await click(word('Pack 1'))
    await type(field('Pack 1'), 'Pack 12')
    // A name half typed is not the pack's name yet.
    expect(rf().plot.packs[0].label).toBe('Pack 1')

    await pressElsewhere()

    expect(rf().plot.packs[0].label).toBe('Pack 12')
    expect(labels()).toEqual(['Pack 12'])
    // Naming a pack moves nobody: there is no swap to record.
    expect(rf().swaps).toEqual([])
    expect(log()).toHaveLength(0)
  })

  it('keeps a new name on Enter, drops it on Escape, and Escape leaves the pack open', async () => {
    await show({ packs: [pack({ channelId: null })] })
    await openPack('Pack 1')

    await click(word('Pack 1'))
    await type(field('Pack 1'), 'Pack 7')
    await key(field('Pack 1'), 'Enter')
    expect(rf().plot.packs[0].label).toBe('Pack 7')

    await click(word('Pack 7'))
    await type(field('Pack 1'), 'Never mind')
    await key(field('Pack 1'), 'Escape')

    expect(rf().plot.packs[0].label).toBe('Pack 7')
    expect(sheet()).not.toBeNull()
    expect(open().querySelector('.rd-tok-pop')).toBeNull()
  })

  it('keeps a note when it is left, without recording a swap', async () => {
    await show({ packs: [pack()] })
    await openPack('Pack 1')
    const note = open().querySelector<HTMLTextAreaElement>('textarea[aria-label="Note"]')!

    await type(note, 'Spare — swap with 4')
    expect(rf().plot.packs[0].notes).toBe('')
    await leave(note)

    expect(rf().plot.packs[0].notes).toBe('Spare — swap with 4')
    expect(texts('.rd-pk-note')).toEqual(['Spare — swap with 4'])
    expect(rf().swaps).toEqual([])
    expect(log()).toHaveLength(0)
  })

  it('gives the pack to a performer, recording one swap and one line in the log', async () => {
    await show({ packs: [pack()], performers: [performer()] })
    await openPack('Pack 1')

    await click(word('nobody yet'))
    expect(choices()).toEqual(['Nobody', 'Aldonza'])
    await pick('Aldonza')

    expect(rf().plot.packs[0].performerId).toBe('perf-1')
    expect(rf().swaps).toHaveLength(1)
    expect(rf().swaps[0]).toMatchObject({ packLabel: 'Pack 1', from: null, to: 'Aldonza' })
    expect(log()).toHaveLength(1)
    expect(log()[0]).toMatchObject({ level: 'info', label: 'RF', message: 'Swap: Pack 1 unassigned → Aldonza' })
    // The pack says what was just done to it, which is what tells the operator it landed.
    expect(sentence()).toBe('Pack 1 is worn by Aldonza (lead) and is heard on ch-1.')
    expect(events()).toEqual(['Given to Aldonza'])
    expect(card('Pack 1').querySelector('.rd-pk-past')?.textContent).toBe('1 swap')
  })

  it('records nothing when the pack is given to whoever already has it', async () => {
    await show({ packs: [pack({ performerId: 'perf-1' })], performers: [performer()] })
    await openPack('Pack 1')

    await click(word('Aldonza'))
    await pick('Aldonza')

    expect(rf().swaps).toEqual([])
    expect(log()).toHaveLength(0)
  })

  it('takes the pack off its wearer, recording that it came off', async () => {
    await show({ packs: [pack({ performerId: 'perf-1' })], performers: [performer()] })
    await openPack('Pack 1')

    await click(word('Aldonza'))
    await pick('Nobody')

    expect(rf().plot.packs[0].performerId).toBeNull()
    expect(rf().swaps).toHaveLength(1)
    expect(rf().swaps[0]).toMatchObject({ from: 'Aldonza', to: null })
    expect(log()[0].message).toBe('Swap: Pack 1 Aldonza → unassigned')
    expect(events()).toEqual(['Came off Aldonza'])
  })

  it('says which pack a performer already has, when choosing who wears this one', async () => {
    await show({
      packs: [pack(), pack({ id: 'p-2', label: 'Pack 2', channelId: 'ch-2', performerId: 'perf-2' })],
      performers: [performer(), performer({ id: 'perf-2', name: 'Sancho', role: '' })]
    })
    await openPack('Pack 1')

    await click(word('nobody yet'))

    expect(choices()).toEqual(['Nobody', 'Aldonza', 'Sancho has Pack 2'])
  })

  it('gives the pack to someone who is not in the cast yet, by name', async () => {
    await show({ packs: [pack()] })
    await openPack('Pack 1')

    await click(word('nobody yet'))
    await type(field('Someone new'), 'Understudy')
    await key(field('Someone new'), 'Enter')

    const added = useStore.getState().showSettings.cast.performers
    expect(added.map(each => each.name)).toEqual(['Understudy'])
    expect(rf().plot.packs[0].performerId).toBe(added[0].id)
    expect(log()[0].message).toBe('Swap: Pack 1 unassigned → Understudy')
  })

  it('offers the channels that are reporting, by name, and says which are taken', async () => {
    await show({
      packs: [pack({ channelId: null }), pack({ id: 'p-2', label: 'Pack 2', channelId: 'ch-1' })],
      devices: [
        device({ id: 'rf:ch-1', name: 'Handheld A' }),
        device({ id: 'rf:ch-2', name: 'Handheld B' }),
        // Not a channel of the wireless service, so not somewhere a pack can be heard.
        device({ id: 'shure:1', name: 'Receiver' })
      ]
    })
    await openPack('Pack 1')

    await click(word('no receiver yet'))
    expect(choices()).toEqual(['No receiver yet', 'Handheld A taken by Pack 2', 'Handheld B'])
    await pick('Handheld B')

    expect(rf().plot.packs[0].channelId).toBe('ch-2')
    expect(sentence()).toBe('Pack 1 is worn by nobody yet and is heard on Handheld B.')
    // Where a pack is heard is not who wears it.
    expect(rf().swaps).toEqual([])
    expect(log()).toHaveLength(0)
  })

  it('takes a channel that is not on the air today, typed by hand, and only on Enter', async () => {
    // A pack that is switched off today is still part of tonight's show.
    await show({ packs: [pack({ channelId: null })], devices: [device({ id: 'rf:ch-1', name: 'Handheld A' })] })
    await openPack('Pack 1')

    await click(word('no receiver yet'))
    await type(field('A channel that is off today'), 'ch-9')
    await pressElsewhere()
    // A stray press with something half typed links the pack to nothing.
    expect(rf().plot.packs[0].channelId).toBeNull()

    await click(word('no receiver yet'))
    await type(field('A channel that is off today'), 'ch-99')
    await key(field('A channel that is off today'), 'Enter')

    expect(rf().plot.packs[0].channelId).toBe('ch-99')
    expect(sentence()).toBe('Pack 1 is worn by nobody yet and is heard on ch-99.')
    await click(word('ch-99'))
    expect(choices()).toEqual(['No receiver yet', 'ch-99 not on the air', 'Handheld A'])
  })

  it('unlinks a pack from its receiver, which is not the same as leaving it on a stale one', async () => {
    await show({ packs: [pack()], devices: [device({ id: 'rf:ch-1', name: 'Handheld A' })] })
    await openPack('Pack 1')

    await click(word('Handheld A'))
    await pick('No receiver yet')

    expect(rf().plot.packs[0].channelId).toBeNull()
    expect(stands('Pack 1')).toBe('Not linked to a receiver yet')
  })
})

describe('Packs, a pack that is on the air and in nobody\'s list', () => {
  const spare = device({ id: 'rf:spare', name: 'Spare', battery: { percent: 80 } })

  it('joins the list when asked, heard where it already is and worn by nobody', async () => {
    await show({ devices: [spare] })

    await click(button('Add to the list', card('Spare')))

    expect(rf().plot.packs).toMatchObject([{ label: 'Spare', channelId: 'spare', performerId: null }])
    expect(cards()).toHaveLength(1)
    expect(card('Spare').getAttribute('data-listed')).toBe('true')
    expect(texts('.rd-pk-who')).toEqual(['Nobody yet'])
  })

  it('joins the list the moment someone is said to be wearing it, and stays open', async () => {
    await show({ devices: [spare], performers: [performer()] })
    await openPack('Spare')
    expect(sentence()).toBe('Spare is worn by nobody yet and is heard on Spare.')

    await click(word('nobody yet'))
    await pick('Aldonza')

    expect(rf().plot.packs).toMatchObject([{ label: 'Spare', channelId: 'spare', performerId: 'perf-1' }])
    expect(rf().swaps).toMatchObject([{ packLabel: 'Spare', from: null, to: 'Aldonza' }])
    // One card, not the pack and its channel side by side.
    expect(cards()).toHaveLength(1)
    expect(open().querySelector('h2')?.textContent).toBe('Aldonza')
  })

  it('offers to add them all at once when there are several', async () => {
    await show({ devices: [spare, device({ id: 'rf:spare-2', name: 'Spare 2' })] })

    await click(button('Add all 2 that are not in the list'))

    expect(rf().plot.packs.map(each => [each.label, each.channelId])).toEqual([['Spare', 'spare'], ['Spare 2', 'spare-2']])
    expect(cards().map(each => each.getAttribute('data-listed'))).toEqual(['true', 'true'])
  })
})
