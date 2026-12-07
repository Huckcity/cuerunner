// The desk the mics are sent to. Which desk it is and where it is are the Mics page's opening
// sentence, each a word that is pressed to change it; what is set once and left — its port,
// its MIDI channel, how many of its DCAs the show uses, the keys on it that step the scenes —
// is the desk's own sheet. These tests hold what each word writes, that a count or a port is
// kept once when its word is left, what a smaller count takes with it, and that the page says
// plainly what a desk cannot be told.
import { describe, it, expect, beforeEach, afterEach, type Mock } from 'vitest'
import { act } from 'react'
import { Mics } from './Mics'
import { useStore } from '../store'
import type { DeskSettings, ServiceStatus } from '../../../shared/show'
import {
  button, cast, dca, desk, edits, editor, enter, field, has, key, mic, on, open, person, plain, press, scene, scenes,
  sentenceOf, setShow, sheet, stage, type, undo, type Show, type Stage
} from '../../../test/micsHands'

// A show with one mic somebody wears, so the page is its grid and not its first question.
const CAST = { channels: [mic('ch-1', 'Ruth'), mic('ch-2', 'Bea')], performers: [person('p1', 'Ruth', 'ch-1')] }
const SQ: Partial<DeskSettings> = { kind: 'midi-tcp', profile: 'sq', host: '10.0.0.5' }
const dcas = (count: number) => Array.from({ length: count }, (_, index) => dca(`dca-${index + 1}`))

describe('Mics: the desk', () => {
  let page: Stage
  let listPorts: Mock

  beforeEach(() => {
    page = stage()
    listPorts = window.cuerunner.midi.listPorts as unknown as Mock
    listPorts.mockReset().mockResolvedValue([])
  })
  afterEach(() => {
    page.close()
    listPorts.mockReset().mockResolvedValue([])
  })

  async function show(state: Show & { ports?: string[]; midiOut?: string; services?: ServiceStatus[] } = {}): Promise<HTMLElement> {
    listPorts.mockResolvedValue(state.ports ?? [])
    await setShow({ ...state, cast: { ...CAST, ...state.cast } })
    await act(async () => {
      useStore.setState({ midiSettings: { ...useStore.getState().midiSettings, outputPortName: state.midiOut ?? '' }, showServices: state.services ?? [] })
    })
    await page.draw(<Mics />)
    return page.container
  }

  /** The page's opening sentence. */
  const lead = (): string => plain(page.container.querySelector('.rd-lead p'))
  /** The light beside it, or null where the sentence needs none. */
  const lamp = (): string | null => page.container.querySelector('.rd-lead .rd-lampdot')?.getAttribute('data-level') ?? null
  const leadEl = (): HTMLElement => page.container.querySelector<HTMLElement>('.rd-lead')!
  /** Presses one of the choices an open word offers. */
  const choose = async (says: string): Promise<void> => { await press(button(editor(page.container), says)) }
  const service = (state: ServiceStatus['state'], more: Partial<ServiceStatus> = {}): ServiceStatus =>
    ({ id: 'midi-tcp', label: 'Desk', state, detail: '', since: 0, ...more })

  describe('the opening sentence', () => {
    it('says a new show sends its mics over OSC to this computer, and takes the desk’s address where it stands', async () => {
      await show()
      expect(lead()).toBe('Mics are sent to a desk that takes OSC at this computer.')

      const pop = await open(leadEl(), 'this computer')
      await type(field(pop, '192.168.1.20'), '10.0.0.5')
      // Half an address is not an address: the desk is not moved until the word is left.
      expect(desk().host).toBe('127.0.0.1')
      await key('Enter', field(pop, '192.168.1.20'))

      expect(desk().host).toBe('10.0.0.5')
      expect(lead()).toBe('Mics are sent to a desk that takes OSC at 10.0.0.5.')
      expect(lamp()).toBeNull()
    })

    it('says what is missing when no address has been typed', async () => {
      await show({ desk: { host: '' } })

      expect(lead()).toBe('Mics are sent to a desk that takes OSC at an address not typed yet.')
      expect(lamp()).toBe('look')
    })

    it('offers the desks it knows, and asks where a network desk is as soon as one is chosen', async () => {
      await show()

      const pop = await open(leadEl(), 'a desk that takes OSC')
      expect([...pop.querySelectorAll('button')].map(plain))
        .toEqual(['A desk that takes OSC', 'Allen & Heath SQ', 'Allen & Heath Avantis', 'A desk that takes MIDI notes', 'No desk'])
      await choose('Allen & Heath SQ')

      expect(desk()).toMatchObject({ kind: 'midi-tcp', profile: 'sq' })
      // This computer is not where an SQ is, so the address is the next thing asked, opened ready.
      await enter(field(editor(page.container), '192.168.1.20'), '10.0.0.5')
      expect(desk().host).toBe('10.0.0.5')
      expect(lead()).toBe('Mics are sent to an Allen & Heath SQ over the network at 10.0.0.5, not connected.')
      expect(lamp()).toBe('off')
    })

    it('says how the link to a network desk stands', async () => {
      await show({ desk: SQ, services: [service('running')] })
      expect(lead()).toBe('Mics are sent to an Allen & Heath SQ over the network at 10.0.0.5, connected.')
      expect(lamp()).toBe('ok')

      await act(async () => { useStore.setState({ showServices: [service('starting')] }) })
      expect(lead()).toContain('at 10.0.0.5, connecting.')
      expect(lamp()).toBe('look')

      // A desk that does not answer says why, under the sentence.
      await act(async () => { useStore.setState({ showServices: [service('failed', { detail: 'stopped', error: 'Connection refused by 10.0.0.5' })] }) })
      expect(lead()).toContain('at 10.0.0.5, not answering.')
      expect(lamp()).toBe('broken')
      expect(plain(page.container.querySelector('.rd-mx'))).toContain('Connection refused by 10.0.0.5')
      await act(async () => { useStore.setState({ showServices: [service('degraded', { detail: 'No answer from the desk for 10 s' })] }) })
      expect(lead()).toContain('at 10.0.0.5, not answering.')
      expect(plain(page.container.querySelector('.rd-mx'))).toContain('No answer from the desk for 10 s')

      // With no address there is no link to speak of: what is missing is said instead.
      await act(async () => { useStore.getState().updateDeskSettings({ host: '' }) })
      expect(lead()).toBe('Mics are sent to an Allen & Heath SQ over the network at an address not typed yet.')
      expect(lamp()).toBe('look')
    })

    it('gives a desk with fewer DCAs than the show set aside only its own', async () => {
      await show({ scenes: [scene('s1', 'Opening', [on('dca-8', 'channel', 'ch-1')])] })
      expect(cast().dcas).toHaveLength(12)

      const before = edits()
      await open(leadEl(), 'a desk that takes OSC')
      await choose('Allen & Heath SQ')

      expect(cast().dcas.map(entry => entry.id)).toEqual(dcas(8).map(entry => entry.id))
      expect(scenes()[0].dcas).toEqual([on('dca-8', 'channel', 'ch-1')])
      // Choosing the desk is one step, and one undo gives back the desk and its DCAs together.
      expect(edits()).toBe(before + 1)
      await undo()
      expect(desk().kind).toBe('osc')
      expect(cast().dcas).toHaveLength(12)
    })

    it('leaves the show’s DCAs alone when a scene has something on one the new desk does not have', async () => {
      const held = scene('s1', 'Opening', [on('dca-9', 'channel', 'ch-1')])
      await show({ scenes: [held] })

      await open(leadEl(), 'a desk that takes OSC')
      await choose('Allen & Heath SQ')

      // Nothing a scene says is thrown away by choosing a desk: the gap is reported instead.
      expect(cast().dcas).toHaveLength(12)
      expect(scenes()[0]).toEqual(held)
    })

    it('drives a desk through a MIDI port, offering the ports this computer has', async () => {
      await show({ ports: ['Yamaha', 'IEM rack'] })

      await open(leadEl(), 'a desk that takes OSC')
      await choose('A desk that takes MIDI notes')

      expect(desk()).toMatchObject({ kind: 'midi', profile: 'note', midiPort: '' })
      // A message to nowhere is worse than none, so the sentence says what is missing and
      // the port is the next thing asked.
      expect(lamp()).toBe('look')
      expect([...editor(page.container).querySelectorAll('button')].map(plain)).toEqual(['No port', 'Yamaha', 'IEM rack'])
      await choose('Yamaha')

      expect(desk().midiPort).toBe('Yamaha')
      expect(page.container.querySelector('.rd-tok-pop')).toBeNull()
      expect(lead()).toBe('Mics are sent to a desk that takes MIDI notes through a MIDI port, Yamaha.')
      expect(lamp()).toBeNull()
    })

    it('says so when no MIDI port is plugged in, and keeps a port the show names that is not there now', async () => {
      await show({ desk: { kind: 'midi', profile: 'note', midiPort: 'Yamaha' }, ports: [] })

      const pop = await open(leadEl(), 'Yamaha')
      expect([...pop.querySelectorAll('button')].map(plain)).toEqual(['No port', 'Yamaha'])
      expect(plain(pop)).toContain('No MIDI port is plugged in.')

      await choose('No port')
      expect(desk().midiPort).toBe('')
      expect(lead()).toBe('Mics are sent to a desk that takes MIDI notes through a MIDI port, no port chosen yet.')
    })

    it('uses the port this computer already sends its MIDI out of, without asking a second time', async () => {
      await show({ midiOut: 'IEM rack', ports: ['Yamaha', 'IEM rack'] })

      await open(leadEl(), 'a desk that takes OSC')
      await choose('A desk that takes MIDI notes')

      expect(desk().midiPort).toBe('IEM rack')
      expect(page.container.querySelector('.rd-tok-pop')).toBeNull()
      expect(lead()).toBe('Mics are sent to a desk that takes MIDI notes through a MIDI port, IEM rack.')
    })

    it('changes how a desk is reached without changing which desk it is', async () => {
      await show({ desk: SQ, ports: ['SQ MIDI'] })

      await open(leadEl(), 'over the network')
      await choose('Through a MIDI port')
      expect(desk()).toMatchObject({ kind: 'midi', profile: 'sq', host: '10.0.0.5' })
      await choose('SQ MIDI')
      expect(lead()).toBe('Mics are sent to an Allen & Heath SQ through a MIDI port, SQ MIDI.')

      await open(leadEl(), 'through a MIDI port')
      await choose('Over the network')
      expect(desk()).toMatchObject({ kind: 'midi-tcp', profile: 'sq', midiPort: 'SQ MIDI' })
      expect(lead()).toContain('over the network at 10.0.0.5')
    })

    it('says a show has no desk, and then has no desk to set up', async () => {
      await show()
      expect(has(page.container, 'The desk')).toBe(true)

      await open(leadEl(), 'a desk that takes OSC')
      await choose('No desk')

      expect(desk().kind).toBe('none')
      expect(lead()).toBe('This show sends its mics to no desk.')
      expect(lamp()).toBe('off')
      expect(has(page.container, 'The desk')).toBe(false)
    })
  })

  describe('the desk’s sheet', () => {
    async function showSheet(state: Parameters<typeof show>[0] = {}): Promise<HTMLElement> {
      await show(state)
      await press(button(page.container, 'The desk'))
      return sheet(page.container)
    }
    /** The sentences of the sheet, a row each. */
    const rows = (): string[] => [...sheet(page.container).querySelectorAll('.rd-row')].map(sentenceOf)
    const row = (holding: string): HTMLElement => {
      const found = [...sheet(page.container).querySelectorAll<HTMLElement>('.rd-row')].filter(entry => plain(entry).includes(holding))
      if (found.length !== 1) throw new Error(`${found.length} rows hold "${holding}" in ${JSON.stringify(rows())}`)
      return found[0]
    }
    const parts = (): string[] => [...sheet(page.container).querySelectorAll('.rd-part h3')].map(plain)

    it('sets the port and the address a mic is switched at on an OSC desk, and reads the address back as what is sent', async () => {
      const sheetEl = await showSheet()
      expect(plain(sheetEl.querySelector('h2'))).toBe('The desk')
      // What a send writes is read back from the pattern: it is easier to check as the
      // address it makes than as a template.
      expect(rows()).toEqual([
        'It listens for OSC on port 8000.',
        'A mic is switched at /dca/{n}/on. Mic 1 goes on with /dca/1/on 1 and off with /dca/1/on 0.'
      ])
      // An OSC desk is only told on and off: it has no DCAs to set up and no keys to read.
      expect(parts()).toEqual([])

      await enter(field(await open(sheetEl, '8000'), 'OSC port'), '9000')
      expect(desk().port).toBe(9000)

      const pop = await open(sheetEl, '/dca/{n}/on')
      await type(field(pop, '/dca/{n}/on'), '/ch/{n}/mix/on')
      expect(desk().address).toBe('/dca/{n}/on')
      await key('Enter', field(pop, '/dca/{n}/on'))
      expect(desk().address).toBe('/ch/{n}/mix/on')

      expect(rows()).toEqual([
        'It listens for OSC on port 9000.',
        'A mic is switched at /ch/{n}/mix/on. Mic 1 goes on with /ch/1/mix/on 1 and off with /ch/1/mix/on 0.'
      ])
    })

    it('keeps a port inside the numbers a port can be', async () => {
      const sheetEl = await showSheet()

      await enter(field(await open(sheetEl, '8000'), 'OSC port'), '99999')
      expect(desk().port).toBe(65535)

      // Nothing typed is not a port: the one it had stays.
      await enter(field(await open(sheetEl, '65535'), 'OSC port'), '')
      expect(desk().port).toBe(65535)
    })

    it('sets the port and the MIDI channel of a network desk', async () => {
      const sheetEl = await showSheet({ desk: SQ })
      expect(plain(sheetEl.querySelector('h2'))).toBe('Allen & Heath SQ')
      expect(rows()[0]).toBe('It listens on port 51325 and MIDI channel 1. It is told each mic on or off, and the DCA each mic is on.')

      await enter(field(await open(row('It listens on port'), '51325'), 'Network port'), '51326')
      await press(button(await open(row('It listens on port'), '1'), 'MIDI channel 3'))

      expect(desk()).toMatchObject({ kind: 'midi-tcp', host: '10.0.0.5', tcpPort: 51326, midiChannel: 3 })
      expect(rows()[0]).toBe('It listens on port 51326 and MIDI channel 3. It is told each mic on or off, and the DCA each mic is on.')
      // The channel is one press: the word closed on it.
      expect(page.container.querySelector('.rd-tok-pop')).toBeNull()
    })

    it('says what a desk that takes notes is sent, on the channel it listens on', async () => {
      await showSheet({ desk: { kind: 'midi', profile: 'note', midiPort: 'Yamaha' } })
      expect(rows()).toEqual(['It listens on MIDI channel 1. Mic 1 is note 1, mic 2 is note 2 and so on. Note on turns a mic on and note off turns it off.'])
      expect(parts()).toEqual([])

      await press(button(await open(sheet(page.container), '1'), 'MIDI channel 16'))
      expect(desk().midiChannel).toBe(16)
    })

    it('says an SQ on a MIDI port is only told on and off, and offers it no DCAs', async () => {
      await showSheet({ desk: { kind: 'midi', profile: 'sq', midiPort: 'SQ MIDI' } })

      expect(rows()[0]).toBe('It listens on MIDI channel 1. Through a MIDI port an SQ is only told on and off. Over the network it is told each mic’s DCA as well.')
      expect(parts()).toEqual(['Keys on the desk'])
    })

    it('sets how many of the desk’s DCAs the show uses, and a smaller count takes the scenes’ rows for the ones that go', async () => {
      const sheetEl = await showSheet({
        desk: SQ,
        cast: { dcas: dcas(3) },
        scenes: [scene('s1', 'Opening', [on('dca-1', 'channel', 'ch-1'), on('dca-3', 'channel', 'ch-2')])]
      })
      expect(sentenceOf(row('of its DCAs'))).toBe('Mics are put on 3 of its DCAs.')

      const pop = await open(row('of its DCAs'), '3')
      // No more than the desk has is offered.
      expect([...pop.querySelectorAll('button')].map(plain)).toEqual(['0', '1', '2', '3', '4', '5', '6', '7', '8'])
      const before = edits()
      await press(button(pop, '2 DCAs'))

      expect(cast().dcas.map(entry => entry.id)).toEqual(['dca-1', 'dca-2'])
      // The mics stay; the row for the place that went goes with it.
      expect(cast().channels).toHaveLength(2)
      expect(scenes()[0].dcas).toEqual([on('dca-1', 'channel', 'ch-1')])
      expect(edits()).toBe(before + 1)
      expect(sentenceOf(row('of its DCAs'))).toBe('Mics are put on 2 of its DCAs.')

      // A DCA grown back is a new place, and comes back empty.
      await press(button(await open(row('of its DCAs'), '2'), '3 DCAs'))
      expect(cast().dcas).toHaveLength(3)
      expect(scenes()[0].dcas).toEqual([on('dca-1', 'channel', 'ch-1')])

      // One undo each: the count and the rows it took come back together.
      await undo()
      await undo()
      expect(cast().dcas.map(entry => entry.id)).toEqual(['dca-1', 'dca-2', 'dca-3'])
      expect(scenes()[0].dcas).toHaveLength(2)
      expect(sheetEl.isConnected).toBe(true)
    })

    it('says which of the show’s DCAs the desk does not have, and keeps the show’s own count reachable', async () => {
      await showSheet({ desk: SQ, cast: { dcas: dcas(12) } })
      expect(sentenceOf(row('of its DCAs'))).toBe('Mics are put on 12 of its DCAs. An SQ has 8, so DCAs 9 to 12 are never sent.')

      const pop = await open(row('of its DCAs'), '12')
      expect([...pop.querySelectorAll('button')].map(plain)).toHaveLength(13)
      await press(button(pop, '9 DCAs'))
      expect(sentenceOf(row('of its DCAs'))).toBe('Mics are put on 9 of its DCAs. An SQ has 8, so DCA 9 is never sent.')

      await press(button(await open(row('of its DCAs'), '9'), '8 DCAs'))
      expect(sentenceOf(row('of its DCAs'))).toBe('Mics are put on 8 of its DCAs.')
    })

    it('turns the rule that a mic may be on more than one DCA off and on, as one edit', async () => {
      await showSheet({ desk: SQ })
      // On by default: a chorus on one DCA and its members spread across others is how a
      // show is usually built.
      expect(sentenceOf(row('in a scene'))).toBe('A mic can be on more than one DCA in a scene.')
      const before = edits()

      await press(button(await open(row('in a scene'), 'more than one DCA'), 'One DCA'))

      expect(useStore.getState().showSettings.scenes.allowDuplicateAssignment).toBe(false)
      expect(edits()).toBe(before + 1)
      expect(sentenceOf(row('in a scene'))).toBe('A mic can be on one DCA in a scene. A mic a scene still has on two is sent to the lower one.')

      await undo()
      expect(useStore.getState().showSettings.scenes.allowDuplicateAssignment).toBe(true)
      expect(sentenceOf(row('in a scene'))).toBe('A mic can be on more than one DCA in a scene.')
    })

    it('asks which DCA a mic on several follows only on an SQ over the network, where it can be', async () => {
      await showSheet({ desk: SQ })
      expect(sentenceOf(row('follows'))).toBe('A mic on several DCAs follows all of them. Pulling any one of them down takes the mic down with it.')

      await press(button(await open(row('follows'), 'all of them'), 'The highest one'))
      expect(useStore.getState().showSettings.scenes.highestWins).toBe(true)
      expect(sentenceOf(row('follows'))).toBe('A mic on several DCAs follows the highest one. CueRunner moves the mic as the DCAs cross.')

      // Kept to one DCA, there is nothing to follow.
      await press(button(await open(row('in a scene'), 'more than one DCA'), 'One DCA'))
      expect(rows().some(entry => entry.includes('follows'))).toBe(false)

      // And an Avantis adds them up itself.
      await setShow({ cast: CAST, desk: { kind: 'midi-tcp', profile: 'avantis', host: '10.0.0.5' } })
      expect(rows().some(entry => entry.includes('in a scene'))).toBe(true)
      expect(rows().some(entry => entry.includes('follows'))).toBe(false)
    })

    it('offers another number only for the DCAs the desk has', async () => {
      // Ten set aside on a desk with eight: the ninth and tenth are past its last whatever number they are given.
      const sheetEl = await showSheet({ desk: SQ, cast: { dcas: dcas(10) } })
      await press(sheetEl.querySelector('.rd-mx-quiet .rd-tok')!)
      expect([...editor(page.container).querySelectorAll('button')].map(entry => entry.getAttribute('aria-label')))
        .toEqual([1, 2, 3, 4, 5, 6, 7, 8].map(number => `DCA ${number}`))
    })

    it('gives a DCA another number on the desk, from the desk’s own and no others', async () => {
      const sheetEl = await showSheet({ desk: SQ, cast: { dcas: dcas(8) } })
      expect(rows().some(entry => entry.includes('on the desk.'))).toBe(false)

      // Which DCA, then which one it is on the desk.
      await press(sheetEl.querySelector('.rd-mx-quiet .rd-tok')!)
      await choose('DCA 1')
      const pop = editor(page.container)
      // An SQ has eight: a ninth is not a number that can be given, rather than one sent
      // and refused.
      expect([...pop.querySelectorAll('button')].map(entry => entry.getAttribute('aria-label')))
        .toEqual([1, 2, 3, 4, 5, 6, 7, 8].map(number => `DCA ${number} on the desk`))
      await press(button(pop, 'DCA 5 on the desk'))

      // An SQ numbers its DCAs from nought, so its fifth is 4.
      expect(cast().dcas[0].deskNumber).toBe(4)
      expect(sentenceOf(row('DCA 1 here is'))).toBe('DCA 1 here is DCA 5 on the desk.')
      // Two of the show's DCAs on one of the desk's would be told over each other.
      expect(plain(sheetEl)).toContain('DCA 1 and 5 here are both DCA 5 on the desk.')

      // Its own number again is the override taken off.
      await press(button(row('DCA 1 here is'), 'Send DCA 1 as DCA 1 again'))
      expect(cast().dcas[0].deskNumber).toBeNull()
      expect(rows().some(entry => entry.includes('DCA 1 here is'))).toBe(false)
      expect(plain(sheetEl)).not.toContain('are both DCA')
    })

    it('says which keys on the desk step the scenes, and that one key cannot be both', async () => {
      const sheetEl = await showSheet({ desk: SQ })
      expect(parts()).toEqual(['DCAs', 'Keys on the desk'])
      expect(sentenceOf(row('sends the next scene'))).toBe('No key sends the next scene and no key the one before.')

      await press(button(await open(row('sends the next scene'), 'No key'), 'Mute group 3'))
      expect(desk().buttons.go).toBe(3)

      // An SQ's soft key can send a note instead, which is typed.
      await enter(field(await open(row('sends the next scene'), 'no key'), 'MIDI note'), '60')
      expect(desk().buttons).toMatchObject({ go: 3, back: null, backNote: 60 })
      expect(sentenceOf(row('sends the next scene'))).toBe('Mute group 3 sends the next scene and note 60 the one before.')

      await press(button(await open(row('sends the next scene'), 'note 60'), 'Mute group 3'))
      expect(sentenceOf(row('sends the next scene'))).toContain('One mute group cannot be both keys.')

      await press(button(await open(row('sends the next scene'), 'mute group 3 or note 60'), 'No mute group'))
      expect(desk().buttons.back).toBeNull()
      expect(plain(sheetEl)).not.toContain('cannot be both keys')
    })

    it('offers no keys until the desk can be reached, and says when an Avantis has no room for them', async () => {
      await showSheet({ desk: { ...SQ, host: '' } })
      expect(parts()).toEqual(['DCAs'])

      await setShow({ cast: CAST, desk: { kind: 'midi-tcp', profile: 'avantis', host: '10.0.0.5', midiChannel: 13 } })
      expect(parts()).toEqual(['DCAs', 'Keys on the desk'])
      expect(plain(sheet(page.container))).toContain('An Avantis reads its keys four MIDI channels above its own, and channel 13 leaves none. Mics are still sent.')
      expect(sheet(page.container).querySelector('.rd-part:last-of-type .rd-tok')).toBeNull()
    })

    it('owns the keyboard while it is up, and closes from Escape and its ✕', async () => {
      expect(useStore.getState().modals).toBe(0)
      const sheetEl = await showSheet()
      expect(sheetEl.getAttribute('role')).toBe('dialog')
      expect(useStore.getState().modals).toBe(1)

      // An open word takes the first Escape; the sheet takes the next.
      await open(sheetEl, '8000')
      await key('Escape', document.body)
      expect(page.container.querySelector('.rd-tok-pop')).toBeNull()
      expect(page.container.querySelector('.rd-sheet')).not.toBeNull()
      await key('Escape', document.body)
      expect(page.container.querySelector('.rd-sheet')).toBeNull()
      expect(useStore.getState().modals).toBe(0)

      await press(button(page.container, 'The desk'))
      await press(button(sheet(page.container), 'Close'))
      expect(page.container.querySelector('.rd-sheet')).toBeNull()
      expect(useStore.getState().modals).toBe(0)
    })

    it('keeps a port that was half typed when the sheet is closed over it', async () => {
      const sheetEl = await showSheet()

      await type(field(await open(sheetEl, '8000'), 'OSC port'), '9000')
      // A press on the veil closes the sheet: a stray press while something is half typed
      // must not throw it away.
      await act(async () => { sheetEl.parentElement!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })) })

      expect(page.container.querySelector('.rd-sheet')).toBeNull()
      expect(desk().port).toBe(9000)
    })
  })
})
