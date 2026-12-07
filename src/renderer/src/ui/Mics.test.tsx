// Mics is the page a mic show is built on: a row per mic, a column per scene, and a switch
// where they cross that says whether that mic is on in that scene. A group of mics that go on
// together is a row of its own under them. The column the desk was last sent says so, and says
// it again differently once the scene has been changed under the desk.
//
// These tests press what the operator presses. They hold the one store write each press makes
// — and the one undo that takes it back — the rule a scene keeps (a DCA holds one thing: a mic,
// or a group of them), the names that are typed where they stand, the count of inputs and what
// a smaller one takes with it, and the one press that moves the desk: a column's Send, which
// tells the desk exactly what the scene changes and nothing else.
import { describe, it, expect, beforeEach, afterEach, type Mock } from 'vitest'
import { Mics } from './Mics'
import { useStore } from '../store'
import { useNav } from './nav'
import { ALL_CLOSED_SCENE_ID } from '../../../shared/show'
import type { DeskSettings } from '../../../shared/show'
import type { Cue } from '../../../shared/cue'
import {
  button, cast, dca, dot, edits, enter, field, group, has, head, isOn, key, leave, mic, micRows,
  on, open, person, plain, press, scene, sceneNames, scenes, setShow, sheet, stage, type, undo, type Show, type Stage
} from '../../../test/micsHands'

// Two mics somebody wears and a third nobody is on, which has no row until it is asked for.
const MICS = [mic('ch-ada'), mic('ch-extra'), mic('ch-spare')]
const PEOPLE = [person('p1', 'Ada', 'ch-ada'), person('p2', 'Extra', 'ch-extra')]
const CHORUS = group('ens-chorus', 'Chorus', ['ch-ada', 'ch-extra'])
const OPENING = scene('s1', 'Opening', [on('dca-1', 'channel', 'ch-ada')])
const INTERVAL = scene('s2', 'Interval', [on('dca-2', 'channel', 'ch-extra')])
const CAST = { channels: MICS, performers: PEOPLE, ensembles: [], dcas: [dca('dca-1'), dca('dca-2')] }

// A desk that is only told on and off, on a port: what a send put on the wire reads as a
// note per mic. A new show's own desk is the same kind of desk over OSC.
const NOTES: Partial<DeskSettings> = { kind: 'midi', profile: 'note', midiPort: 'Yamaha', midiChannel: 3 }
// A desk that is told which DCA a mic is on as well.
const SQ: Partial<DeskSettings> = { kind: 'midi-tcp', profile: 'sq', host: '10.0.0.5' }

const noteOn = (note: number) => ({ portName: 'Yamaha', messages: [{ kind: 'noteOn', channel: 3, note, velocity: 127 }] })
const noteOff = (note: number) => ({ portName: 'Yamaha', messages: [{ kind: 'noteOff', channel: 3, note, velocity: 0 }] })

describe('Mics', () => {
  let page: Stage
  let midiSend: Mock
  let oscSend: Mock

  beforeEach(() => {
    page = stage()
    midiSend = window.cuerunner.midi.send as unknown as Mock
    oscSend = window.cuerunner.osc.send as unknown as Mock
    midiSend.mockReset().mockResolvedValue({ ok: true })
    oscSend.mockReset().mockResolvedValue({ ok: true })
  })

  afterEach(() => {
    page.close()
    midiSend.mockReset()
    oscSend.mockReset()
    useNav.setState({ view: 'order' })
  })

  async function show(state: Show = {}): Promise<HTMLElement> {
    await setShow({ ...state, cast: { ...CAST, ...state.cast } })
    await page.draw(<Mics />)
    return page.container
  }

  /** The note the page puts up when a press could not do what was asked. */
  const note = (): string | null => {
    const found = page.container.querySelector('.rd-mx-note span')
    return found === null ? null : plain(found)
  }
  /** What the strip over the grid says the desk is holding. */
  const now = (): string => plain(page.container.querySelector('.rd-mx-now p'))

  describe('the grid', () => {
    it('gives every mic somebody is on a row by its desk input, and every scene a named column', async () => {
      const grid = await show({ scenes: [OPENING, scene('s3', 'Finale', [on('dca-2', 'channel', 'ch-extra')]), INTERVAL] })

      expect(sceneNames(grid)).toEqual(['Opening', 'Finale', 'Interval'])
      // A mic is called what it is named, or after whoever wears it; the number is the input
      // it is plugged into. The third mic is nobody's, so it is not a row.
      expect(micRows(grid)).toEqual([['1', 'Ada'], ['2', 'Extra']])
      expect(['Opening', 'Finale', 'Interval'].map(name => isOn(grid, 'Ada', name))).toEqual([true, false, false])
      expect(['Opening', 'Finale', 'Interval'].map(name => isOn(grid, 'Extra', name))).toEqual([false, true, true])

      // The ones nobody is on are a press away, numbered where they are on the desk.
      await press(button(grid, 'Show the 1 nobody is on'))
      expect(micRows(grid)).toEqual([['1', 'Ada'], ['2', 'Extra'], ['3', 'Mic 3']])
      await press(button(grid, 'Hide the ones nobody is on'))
      expect(micRows(grid)).toEqual([['1', 'Ada'], ['2', 'Extra']])
    })

    it('turns a mic on in a scene with one press, and one undo takes it back', async () => {
      const grid = await show({ scenes: [scene('s1', 'Opening')] })
      expect(isOn(grid, 'Ada', 'Opening')).toBe(false)
      const before = edits()

      await press(dot(grid, 'Ada', 'Opening'))

      // One store write, hence one undo: the placement is the scene's own (AD-26).
      expect(scenes()[0].dcas).toEqual([on('dca-1', 'channel', 'ch-ada')])
      expect(edits()).toBe(before + 1)
      expect(isOn(grid, 'Ada', 'Opening')).toBe(true)

      await undo()
      expect(scenes()[0].dcas).toEqual([])
      expect(isOn(grid, 'Ada', 'Opening')).toBe(false)
    })

    it('turns a mic off in a scene by taking its row out, and one undo puts it back', async () => {
      const grid = await show({ scenes: [OPENING] })
      const before = edits()

      await press(dot(grid, 'Ada', 'Opening'))

      // The row is gone from the scene rather than left as a shell: a scene that speaks for a
      // DCA it has nothing to say about is one nobody can read.
      expect(scenes()[0].dcas).toEqual([])
      expect(edits()).toBe(before + 1)
      expect(isOn(grid, 'Ada', 'Opening')).toBe(false)

      await undo()
      expect(scenes()[0].dcas).toEqual([on('dca-1', 'channel', 'ch-ada')])
      expect(isOn(grid, 'Ada', 'Opening')).toBe(true)
    })

    it('puts the next mic on the next DCA nothing is on in that scene, because a DCA holds one thing', async () => {
      const grid = await show({ scenes: [OPENING, INTERVAL] })

      await press(dot(grid, 'Extra', 'Opening'))
      // Ada keeps the first; the second was free in this scene, whatever Interval does with it.
      expect(scenes()[0].dcas).toEqual([on('dca-1', 'channel', 'ch-ada'), on('dca-2', 'channel', 'ch-extra')])
      expect(scenes()[1].dcas).toEqual([on('dca-2', 'channel', 'ch-extra')])
    })

    it('holds as many mics in a scene as are on in it, on a desk that is only told on and off', async () => {
      const grid = await show({ scenes: [scene('s1', 'Opening', [on('dca-1', 'channel', 'ch-ada'), on('dca-2', 'channel', 'ch-extra')])] })
      await press(button(grid, 'Show the 1 nobody is on'))
      const before = edits()

      // Both of the show's DCAs are taken, and this desk has none to run out of.
      await press(dot(grid, 'Mic 3', 'Opening'))

      expect(note()).toBeNull()
      expect(isOn(grid, 'Mic 3', 'Opening')).toBe(true)
      expect(scenes()[0].dcas.map(row => row.memberId)).toEqual(['ch-ada', 'ch-extra', 'ch-spare'])
      // Each on a place of its own: the rule a scene keeps is not bent to fit them in.
      expect(new Set(scenes()[0].dcas.map(row => row.dcaId)).size).toBe(3)

      // The press was one edit, so one undo is the whole of it.
      expect(edits()).toBe(before + 1)
      await undo()
      expect(scenes()[0].dcas.map(row => row.memberId)).toEqual(['ch-ada', 'ch-extra'])
      expect(isOn(grid, 'Mic 3', 'Opening')).toBe(false)
    })

    it('says so when a scene has used every DCA the desk is told about, and changes nothing', async () => {
      const full = scene('s1', 'Opening', [on('dca-1', 'channel', 'ch-ada'), on('dca-2', 'channel', 'ch-extra')])
      const grid = await show({ desk: SQ, scenes: [full] })
      await press(button(grid, 'Show the 1 nobody is on'))
      const before = edits()

      await press(dot(grid, 'Mic 3', 'Opening'))

      expect(note()).toBe('Opening already uses all 2 DCAs. Mics that go on together can share one as a group.')
      expect(scenes()[0]).toEqual(full)
      expect(edits()).toBe(before)

      // The note stays until it is dismissed, or until a press works.
      await press(button(grid, 'Dismiss'))
      expect(note()).toBeNull()
    })

    it('says where the DCAs are set when the show uses none of the desk’s', async () => {
      const grid = await show({ desk: SQ, cast: { dcas: [] }, scenes: [scene('s1', 'Opening')] })

      await press(dot(grid, 'Ada', 'Opening'))

      expect(note()).toBe('This show uses none of the desk’s DCAs yet. Say how many under The desk.')
      expect(scenes()[0].dcas).toEqual([])
      // And "The desk" is the press beside the page's opening sentence.
      await press(button(grid, 'The desk'))
      expect(plain(sheet(grid))).toContain('Mics are put on none of its DCAs.')
    })

    it('draws a hostile name as text, whole, wherever it is said', async () => {
      const label = `<img src=x onerror="alert('boom')"> ${'Ruth '.repeat(20)}`.trim()
      const loud = `<b>Loud</b> ${'and proud '.repeat(12)}`.trim()
      const grid = await show({
        cast: { channels: [mic('ch-loud', label)], performers: [person('p9', 'Ruth', 'ch-loud')], ensembles: [group('ens-loud', loud, ['ch-loud'])] },
        scenes: [scene('s1', 'Opening', [on('dca-1', 'ensemble', 'ens-loud')])]
      })

      expect(field(grid, 'Name of mic 1').value).toBe(label)
      expect(field(grid, 'Name of the group').value).toBe(loud)
      expect(dot(grid, label, 'Opening').getAttribute('aria-checked')).toBe('true')
      expect(button(grid, '1 mic').title).toBe(`${label}. Change who is in ${loud}.`)
      expect(grid.querySelector('.rd-mx-grid img')).toBeNull()
      expect(grid.querySelector('.rd-mx-grid b')).toBeNull()
    })

    it('writes a track list a grid can read, with no scenes in it as well as with some', async () => {
      // One track per scene, written out: a repeat of none is not a track list at all, and a
      // grid given one falls back to the browser's own columns.
      const tracks = (): string[] => {
        const list = page.container.querySelector<HTMLElement>('.rd-mx-grid')!.style.gridTemplateColumns
        expect(list).not.toContain('repeat')
        return list.match(/[a-z-]+\([^)]*\)|\S+/g) ?? []
      }

      await show({ scenes: [] })
      expect(sceneNames(page.container)).toEqual([])
      expect(tracks()).toHaveLength(2)

      await setShow({ cast: CAST, scenes: [OPENING, INTERVAL] })
      expect(sceneNames(page.container)).toHaveLength(2)
      expect(tracks()).toHaveLength(4)
    })
  })

  describe('groups', () => {
    it('puts a group on in a scene as one thing, and its mics read as on with it', async () => {
      const grid = await show({ scenes: [scene('s1', 'Opening')], cast: { ensembles: [CHORUS] } })
      // The group's row says how many it holds, and who they are is in its tooltip.
      expect(button(grid, '2 mics').title).toBe('Ada and Extra. Change who is in Chorus.')
      const before = edits()

      await press(dot(grid, 'Chorus', 'Opening'))

      // The scene carries the group itself on one DCA, not a row per member (AD-26).
      expect(scenes()[0].dcas).toEqual([on('dca-1', 'ensemble', 'ens-chorus')])
      expect(edits()).toBe(before + 1)
      expect(isOn(grid, 'Chorus', 'Opening')).toBe(true)
      for (const name of ['Ada', 'Extra']) {
        expect(isOn(grid, name, 'Opening')).toBe(true)
        expect(dot(grid, name, 'Opening').title).toBe('On with a group')
      }

      await press(dot(grid, 'Chorus', 'Opening'))
      expect(scenes()[0].dcas).toEqual([])
      expect(isOn(grid, 'Ada', 'Opening')).toBe(false)
    })

    it('does not take one mic out of a group that is on: it says how that is done', async () => {
      const held = scene('s1', 'Opening', [on('dca-1', 'ensemble', 'ens-chorus')])
      const grid = await show({ scenes: [held], cast: { ensembles: [CHORUS] } })

      await press(dot(grid, 'Ada', 'Opening'))

      // A row holding a group opens all of it: there are no per-member exclusions.
      expect(note()).toBe('Ada is on in Opening with Chorus. Take the mic out of the group, or turn the group off for this scene.')
      expect(scenes()[0]).toEqual(held)
      expect(isOn(grid, 'Ada', 'Opening')).toBe(true)
    })

    it('adds a group with the cursor in its name, and renames it where it stands', async () => {
      const grid = await show({ scenes: [OPENING] })

      await press(button(grid, 'A group of mics that go on together'))

      expect(cast().ensembles.map(entry => [entry.name, entry.channelIds])).toEqual([['Group 1', []]])
      const name = field(grid, 'Name of the group')
      expect(document.activeElement).toBe(name)
      expect(has(grid, 'No mics yet')).toBe(true)

      await type(name, 'Chorus')
      // Half a name is not a rename.
      expect(cast().ensembles[0].name).toBe('Group 1')
      await leave(name)
      expect(cast().ensembles[0].name).toBe('Chorus')

      // A group without a name is a row nobody can find again, so the old one stays.
      await type(field(grid, 'Name of the group'), '   ')
      await leave(field(grid, 'Name of the group'))
      expect(cast().ensembles[0].name).toBe('Chorus')
      expect(field(grid, 'Name of the group').value).toBe('Chorus')
    })

    it('opens who is in a group from its row', async () => {
      const grid = await show({ scenes: [OPENING], cast: { ensembles: [CHORUS] } })

      await press(button(grid, '2 mics'))

      expect(plain(sheet(grid).querySelector('h2'))).toBe('Chorus')
      expect([...sheet(grid).querySelectorAll('button[role="switch"]')].map(entry => [plain(entry), entry.getAttribute('aria-checked')]))
        .toEqual([['1Ada', 'true'], ['2Extra', 'true']])
    })
  })

  describe('scenes', () => {
    it('adds a scene after the last, starting as the one before it, with the cursor in its name', async () => {
      const grid = await show({ scenes: [] })
      const before = edits()

      await press(button(grid, 'Scene'))

      expect(scenes().map(entry => [entry.name, entry.dcas])).toEqual([['Scene 1', []]])
      expect(edits()).toBe(before + 1)
      expect(document.activeElement).toBe(field(grid, 'Scene name'))

      await press(dot(grid, 'Ada', 'Scene 1'))
      await press(button(grid, 'Scene'))

      // A scene is nearly always the one before it with a change or two, so it starts as that:
      // the same mics on the same DCAs, and its own rows to change.
      expect(scenes().map(entry => entry.name)).toEqual(['Scene 1', 'Scene 2'])
      expect(scenes()[1].dcas).toEqual(scenes()[0].dcas)
      expect(scenes()[1].dcas).not.toBe(scenes()[0].dcas)
      await press(dot(grid, 'Ada', 'Scene 2'))
      expect(scenes()[0].dcas).toHaveLength(1)
      expect(scenes()[1].dcas).toHaveLength(0)
    })

    it('renames a scene where it stands, once the name is left', async () => {
      const grid = await show({ scenes: [OPENING] })

      const name = field(grid, 'Scene name')
      await type(name, 'Entrance')
      // Half a name is not a rename: the scene list is untouched until the field is left.
      expect(scenes()[0].name).toBe('Opening')
      await leave(name)
      expect(scenes()[0].name).toBe('Entrance')
      expect(sceneNames(grid)).toEqual(['Entrance'])

      // Enter keeps it too, and Escape puts back what was there.
      await enter(field(grid, 'Scene name'), 'Prologue')
      expect(scenes()[0].name).toBe('Prologue')
      await type(field(grid, 'Scene name'), 'Nothing')
      await key('Escape', field(grid, 'Scene name'))
      expect(scenes()[0].name).toBe('Prologue')
      expect(sceneNames(grid)).toEqual(['Prologue'])

      // A scene without a name is a column nobody can find again, so the old one stays.
      await type(field(grid, 'Scene name'), '')
      await leave(field(grid, 'Scene name'))
      expect(scenes()[0].name).toBe('Prologue')
      expect(sceneNames(grid)).toEqual(['Prologue'])
    })

    it('removes a scene from its column, and one undo brings it back', async () => {
      const grid = await show({ scenes: [OPENING, INTERVAL] })

      await press(button(head(grid, 'Opening'), 'Remove Opening'))

      expect(scenes().map(entry => entry.name)).toEqual(['Interval'])
      expect(sceneNames(grid)).toEqual(['Interval'])

      await undo()
      expect(scenes()).toEqual([OPENING, INTERVAL])
    })

    it('says on the way that cues in the show use the scene being removed', async () => {
      const grid = await show({ scenes: [OPENING, INTERVAL], cues: [sceneCue('c1', '4', 's1')] })

      expect(has(head(grid, 'Opening'), 'Remove Opening. Cues in the show use it.')).toBe(true)
      expect(has(head(grid, 'Interval'), 'Remove Interval')).toBe(true)
    })
  })

  describe('the mics', () => {
    it('asks a new show who has a mic, and the first name makes the first row', async () => {
      // A new show's twelve inputs are nobody's yet, so there is no grid to show.
      await setShow()
      await page.draw(<Mics />)
      const blank = page.container
      expect(plain(blank.querySelector('h2'))).toBe('Who has a mic?')
      expect(blank.querySelector('.rd-mx-grid')).toBeNull()

      await enter(field(blank, 'Name of the first mic'), 'Narrator')

      // Named in the order they are plugged into the desk: the first name is input 1, and no
      // input is added while there is one nobody is on.
      expect(cast().channels).toHaveLength(12)
      expect(cast().channels[0].name).toBe('Narrator')
      expect(micRows(blank)).toEqual([['1', 'Narrator']])
      // The cursor is where the next one is typed.
      expect(document.activeElement).toBe(field(blank, 'Name the next mic'))

      await enter(field(blank, 'Name the next mic'), 'Pianist')
      expect(cast().channels[1].name).toBe('Pianist')
      expect(micRows(blank)).toEqual([['1', 'Narrator'], ['2', 'Pianist']])
      expect(field(blank, 'Name the next mic').value).toBe('')
    })

    it('starts a show that has no inputs at all from the same question', async () => {
      await setShow({ cast: { channels: [], dcas: [] } })
      await page.draw(<Mics />)
      expect(plain(page.container.querySelector('h2'))).toBe('Who has a mic?')

      await enter(field(page.container, 'Name of the first mic'), 'Narrator')

      expect(cast().channels.map(entry => entry.name)).toEqual(['Narrator'])
      expect(micRows(page.container)).toEqual([['1', 'Narrator']])
      expect(plain(page.container.querySelector('.rd-mx-foot p'))).toBe('Mics take the first 1 input on the desk.')
    })

    it('adds an input for the next mic once every one is somebody’s', async () => {
      const grid = await show({ cast: { channels: [mic('ch-ada'), mic('ch-extra')] }, scenes: [OPENING] })

      await enter(field(grid, 'Name the next mic'), 'Handheld')

      expect(cast().channels.map(entry => entry.name)).toEqual(['', '', 'Handheld'])
      expect(micRows(grid)).toEqual([['1', 'Ada'], ['2', 'Extra'], ['3', 'Handheld']])
      // A name that is all spaces is no name, and adds nothing.
      await enter(field(grid, 'Name the next mic'), '   ')
      expect(cast().channels).toHaveLength(3)
    })

    it('names a mic where it stands, and Enter goes on to the next name', async () => {
      const grid = await show({ scenes: [OPENING] })

      // Unnamed, a mic is called after whoever wears it; the name typed is the desk's label.
      expect(field(grid, 'Name of mic 1').value).toBe('')
      expect(field(grid, 'Name of mic 1').placeholder).toBe('Ada')

      await enter(field(grid, 'Name of mic 1'), 'Lead')
      expect(cast().channels[0].name).toBe('Lead')
      expect(document.activeElement).toBe(field(grid, 'Name of mic 2'))

      // After the last one, Enter is on the name of a new mic.
      await enter(field(grid, 'Name of mic 2'), 'Second')
      expect(cast().channels[1].name).toBe('Second')
      expect(document.activeElement).toBe(field(grid, 'Name the next mic'))
    })

    it('removes a mic: whoever wore it has none, no scene or group names it, and the ones after move up', async () => {
      const grid = await show({
        cast: { ensembles: [CHORUS] },
        scenes: [scene('s1', 'Opening', [on('dca-1', 'channel', 'ch-ada'), on('dca-2', 'ensemble', 'ens-chorus')])]
      })
      const before = edits()

      // The press says what it costs: every mic after this one is on another input.
      await press(button(grid, 'Remove mic 1. The mics after it move up one input.'))

      expect(cast().channels.map(entry => entry.id)).toEqual(['ch-extra', 'ch-spare'])
      expect(micRows(grid)).toEqual([['1', 'Extra']])
      // A wearer pointed at a mic that is gone has no mic, rather than whichever took its number.
      expect(cast().performers.map(entry => entry.channelId)).toEqual([null, 'ch-extra'])
      expect(has(grid, 'Ada has no mic')).toBe(true)
      // The row that held it is gone with it; the group stays, without it.
      expect(scenes()[0].dcas).toEqual([on('dca-2', 'ensemble', 'ens-chorus')])
      expect(cast().ensembles[0].channelIds).toEqual(['ch-extra'])

      // One edit, so one undo puts the mic, its wearer and its rows back together.
      expect(edits()).toBe(before + 1)
      await undo()
      expect(cast().channels).toEqual(MICS)
      expect(cast().performers).toEqual(PEOPLE)
      expect(scenes()[0].dcas).toEqual([on('dca-1', 'channel', 'ch-ada'), on('dca-2', 'ensemble', 'ens-chorus')])
    })

    it('says who wears a mic beside it when that is not its name, and opens the cast from there', async () => {
      const grid = await show({
        cast: { channels: [mic('ch-ada', 'Lead'), mic('ch-extra')], performers: [person('p1', 'Ada', 'ch-ada'), person('p3', 'Bea', null)] },
        scenes: [OPENING]
      })

      expect(plain(button(grid, 'Ada wears this mic'))).toBe('Ada')
      // Someone in the cast with no mic is said under the grid, and is a press on the cast.
      await press(button(grid, 'Bea has no mic'))
      expect(plain(sheet(grid).querySelector('h2'))).toBe('The cast')
      expect(sheet(grid).querySelector('[data-stand="true"]')?.textContent).toContain('Bea')
    })
  })

  describe('how many inputs', () => {
    /** Types a count into the sentence under the grid. */
    async function count(from: number, to: string): Promise<void> {
      const pop = await open(page.container.querySelector('.rd-mx-foot')!, String(from))
      await type(field(pop, 'Inputs for mics'), to)
      await key('Enter', field(pop, 'Inputs for mics'))
    }

    it('grows by adding inputs after the last, and a smaller count takes everything that named the ones that went', async () => {
      const grid = await show({
        cast: { channels: [mic('ch-1', 'Ruth'), mic('ch-2', 'Bea'), mic('ch-3', 'Nell')], performers: [person('p1', 'Aldonza', 'ch-3')] },
        scenes: [scene('s1', 'Opening', [on('dca-1', 'channel', 'ch-2'), on('dca-2', 'channel', 'ch-3')])]
      })
      expect(plain(grid.querySelector('.rd-mx-foot p'))).toContain('Mics take the first 3 inputs on the desk.')

      await count(3, '4')

      // What was there is the same mic: a count appends, and nothing was dropped.
      expect(cast().channels.map(entry => entry.name)).toEqual(['Ruth', 'Bea', 'Nell', ''])
      expect(cast().performers[0].channelId).toBe('ch-3')
      expect(scenes()[0].dcas).toHaveLength(2)
      const before = edits()

      await count(4, '2')

      expect(cast().channels.map(entry => entry.name)).toEqual(['Ruth', 'Bea'])
      expect(micRows(grid)).toEqual([['1', 'Ruth'], ['2', 'Bea']])
      // Whoever wore a mic that went has none, and the row that held it goes with it.
      expect(cast().performers[0].channelId).toBeNull()
      expect(scenes()[0].dcas).toEqual([on('dca-1', 'channel', 'ch-2')])

      // One edit, so one undo puts the count, the rows and the wearer back together.
      expect(edits()).toBe(before + 1)
      await undo()
      expect(cast().channels).toHaveLength(4)
      expect(cast().performers[0].channelId).toBe('ch-3')
      expect(scenes()[0].dcas).toEqual([on('dca-1', 'channel', 'ch-2'), on('dca-2', 'channel', 'ch-3')])
    })

    it('keeps the count once, when it is left: 24 does not pass through 2', async () => {
      const grid = await show({ cast: { channels: [mic('ch-1', 'Ruth'), mic('ch-2', 'Bea'), mic('ch-3', 'Nell')] }, scenes: [scene('s1', 'Opening', [on('dca-1', 'channel', 'ch-3')])] })
      const before = edits()

      const pop = await open(grid.querySelector('.rd-mx-foot')!, '3')
      await type(field(pop, 'Inputs for mics'), '2')
      // A digit on the way to a number takes nothing away.
      expect(cast().channels).toHaveLength(3)
      await type(field(pop, 'Inputs for mics'), '24')
      await key('Enter', field(pop, 'Inputs for mics'))

      expect(cast().channels).toHaveLength(24)
      expect(scenes()[0].dcas).toEqual([on('dca-1', 'channel', 'ch-3')])
      expect(edits()).toBe(before + 1)
    })

    it('leaves the count alone when the word is closed with Escape', async () => {
      const grid = await show({ scenes: [OPENING] })

      const pop = await open(grid.querySelector('.rd-mx-foot')!, '3')
      await type(field(pop, 'Inputs for mics'), '1')
      await key('Escape', field(pop, 'Inputs for mics'))

      expect(grid.querySelector('.rd-tok-pop')).toBeNull()
      expect(cast().channels).toHaveLength(3)
    })

    const many = (length: number) => Array.from({ length }, (_, index) => mic(`ch-${index + 1}`, index === 0 ? 'Ruth' : ''))
    const warning = (): string | null => {
      const found = page.container.querySelector('.rd-mx-foot .rd-mx-warn:not(button)')
      return found === null ? null : plain(found)
    }

    it('stops at the inputs the desk model has, for a show inside it', async () => {
      await show({ cast: { channels: many(12) }, desk: SQ })
      expect(warning()).toBeNull()

      await count(12, '60')

      expect(cast().channels).toHaveLength(48)
      expect(warning()).toBeNull()
    })

    it('says how many mics are past the desk’s last input, and keeps a larger show’s own range reachable', async () => {
      await show({ cast: { channels: many(52) }, desk: SQ })
      expect(warning()).toBe('An SQ has 48 inputs, so the last 4 mics are past its end.')

      // Nothing past what the show already has is offered, and nothing the show has is cut
      // by asking for more.
      await count(52, '60')
      expect(cast().channels).toHaveLength(52)

      // Every size between the show's own and the desk's stays reachable.
      await count(52, '49')
      expect(cast().channels).toHaveLength(49)
      expect(warning()).toBe('An SQ has 48 inputs, so the last mic is past its end.')

      await count(49, '48')
      expect(warning()).toBeNull()
    })

    it('names an Avantis’s own inputs the same way', async () => {
      await show({ cast: { channels: many(100) }, desk: { kind: 'midi-tcp', profile: 'avantis', host: '10.0.0.5', midiChannel: 12 } })
      expect(warning()).toBe('An Avantis has 96 inputs, so the last 4 mics are past its end.')
    })

    it('holds a show to no desk model’s number where none is in force, whatever was chosen before', async () => {
      // The model is a fact about a MIDI desk. A show reached over OSC that still carries an
      // SQ from an earlier setup is bounded by nothing the model says.
      await show({ cast: { channels: many(52) }, desk: { kind: 'osc', host: '10.0.0.5', profile: 'sq' } })
      expect(warning()).toBeNull()

      await count(52, '200')
      expect(cast().channels).toHaveLength(96)
      expect(warning()).toBeNull()
    })
  })

  describe('sending to the desk', () => {
    it('sends exactly what a scene changes, and marks it as the one the desk is on', async () => {
      const grid = await show({ scenes: [OPENING, INTERVAL], desk: NOTES })
      expect(now()).toBe('Nothing has been sent to the desk yet.')

      await press(button(head(grid, 'Opening'), 'Send'))

      // Nothing has been sent yet, so the mic that is on is opened and the others are closed:
      // one message per mic, addressed by the input it is on.
      expect(midiSend).toHaveBeenCalledTimes(3)
      expect(midiSend).toHaveBeenCalledWith(noteOn(1))
      expect(midiSend).toHaveBeenCalledWith(noteOff(2))
      expect(midiSend).toHaveBeenCalledWith(noteOff(3))
      expect(oscSend).not.toHaveBeenCalled()
      expect(useStore.getState().deskSceneId).toBe('s1')

      // The column says so in place of its Send, and the strip over the grid says who is live.
      expect(plain(head(grid, 'Opening'))).toContain('On now')
      expect(has(head(grid, 'Opening'), 'Send')).toBe(false)
      expect(head(grid, 'Opening').getAttribute('data-now')).toBe('true')
      expect(head(grid, 'Interval').getAttribute('data-now')).toBe('false')
      expect(now()).toBe('Opening is on the desk: Ada.')

      // The next scene moves only what differs: Ada off, Extra on, and the third mic left alone.
      midiSend.mockClear()
      await press(button(head(grid, 'Interval'), 'Send'))
      expect(midiSend).toHaveBeenCalledTimes(2)
      expect(midiSend).toHaveBeenCalledWith(noteOff(1))
      expect(midiSend).toHaveBeenCalledWith(noteOn(2))
      expect(now()).toBe('Interval is on the desk: Extra.')
    })

    it('says a scene changed under the desk is to send again, and sends exactly that change', async () => {
      const grid = await show({
        scenes: [OPENING, INTERVAL],
        desk: NOTES,
        deskState: { mutes: { 'ch-ada': false, 'ch-extra': true, 'ch-spare': true }, assignments: { 'ch-ada': ['dca-1'], 'ch-extra': [], 'ch-spare': [] } },
        deskSceneId: 's1'
      })
      // The desk is where Opening left it: nothing to send.
      expect(plain(head(grid, 'Opening'))).toContain('On now')

      // Editing a scene does not move the desk. The column carries the change that would.
      await press(dot(grid, 'Ada', 'Opening'))
      expect(midiSend).not.toHaveBeenCalled()
      expect(plain(button(head(grid, 'Opening'), 'Send again'))).toBe('Send again')
      expect(button(head(grid, 'Opening'), 'Send again').getAttribute('data-behind')).toBe('true')
      // A scene the desk is not on is only ever "Send".
      expect(has(head(grid, 'Interval'), 'Send')).toBe(true)

      await press(button(head(grid, 'Opening'), 'Send again'))

      expect(midiSend).toHaveBeenCalledTimes(1)
      expect(midiSend).toHaveBeenCalledWith(noteOff(1))
      expect(useStore.getState().deskState.mutes).toEqual({ 'ch-ada': true, 'ch-extra': true, 'ch-spare': true })
      expect(plain(head(grid, 'Opening'))).toContain('On now')
      expect(now()).toBe('Opening is on the desk.')
    })

    it('is behind on a desk that is told DCAs as soon as one of them has moved', async () => {
      // Ada is on, and open at the desk, but the scene has her on two DCAs and the desk was
      // only told the first: that is a write still to make.
      const grid = await show({
        scenes: [scene('s1', 'Opening', [on('dca-1', 'channel', 'ch-ada'), on('dca-2', 'channel', 'ch-ada')])],
        desk: SQ,
        deskState: { mutes: { 'ch-ada': false, 'ch-extra': true, 'ch-spare': true }, assignments: { 'ch-ada': ['dca-1'], 'ch-extra': [], 'ch-spare': [] } },
        deskSceneId: 's1'
      })
      expect(has(head(grid, 'Opening'), 'Send again')).toBe(true)

      // With the desk told both, the scene is where the desk is.
      await setShow({
        cast: CAST,
        scenes: [scene('s1', 'Opening', [on('dca-1', 'channel', 'ch-ada'), on('dca-2', 'channel', 'ch-ada')])],
        desk: SQ,
        deskState: { mutes: { 'ch-ada': false, 'ch-extra': true, 'ch-spare': true }, assignments: { 'ch-ada': ['dca-1', 'dca-2'], 'ch-extra': [], 'ch-spare': [] } },
        deskSceneId: 's1'
      })
      expect(has(head(grid, 'Opening'), 'Send again')).toBe(false)
      expect(plain(head(grid, 'Opening'))).toContain('On now')
    })

    it('turns every mic off with All off, which is a place the desk can be and not a scene', async () => {
      const grid = await show({
        scenes: [OPENING, INTERVAL],
        desk: NOTES,
        deskState: { mutes: { 'ch-ada': false, 'ch-extra': false, 'ch-spare': false }, assignments: { 'ch-ada': ['dca-1'], 'ch-extra': [], 'ch-spare': [] } },
        deskSceneId: 's1'
      })
      // It has no column, no name to type and nothing to remove: the scenes are the scenes.
      expect(sceneNames(grid)).toEqual(['Opening', 'Interval'])
      expect(button(grid, 'All off').disabled).toBe(false)

      await press(button(grid, 'All off'))

      // Every mic is closed, each addressed by its own input.
      expect(midiSend).toHaveBeenCalledTimes(3)
      expect(midiSend).toHaveBeenCalledWith(noteOff(1))
      expect(midiSend).toHaveBeenCalledWith(noteOff(2))
      expect(midiSend).toHaveBeenCalledWith(noteOff(3))
      expect(oscSend).not.toHaveBeenCalled()
      expect(useStore.getState().deskState.mutes).toEqual({ 'ch-ada': true, 'ch-extra': true, 'ch-spare': true })
      expect(useStore.getState().deskSceneId).toBe(ALL_CLOSED_SCENE_ID)
      expect(now()).toBe('Every mic is off.')
      // No scene is the one the desk is on, and there is nothing more for All off to do.
      expect(head(grid, 'Opening').getAttribute('data-now')).toBe('false')
      expect(has(head(grid, 'Opening'), 'Send')).toBe(true)
      expect(button(grid, 'All off').disabled).toBe(true)
    })

    it('says when the desk did not take a scene', async () => {
      midiSend.mockResolvedValue({ ok: false, error: 'the port is closed' })
      const grid = await show({ scenes: [OPENING], desk: NOTES })

      await press(button(head(grid, 'Opening'), 'Send'))

      expect(note()).toMatch(/^The desk did not take Opening\. .*the port is closed/)
    })

    it('has nothing to send to on a show with no desk', async () => {
      const grid = await show({ scenes: [OPENING], desk: { kind: 'none' } })

      const send = button(head(grid, 'Opening'), 'Send')
      expect(send.disabled).toBe(true)
      expect(send.title).toBe('This show has no desk to send to')
      expect(button(grid, 'All off').disabled).toBe(true)
      // The scenes are still built: a show is often plotted before the desk is in the room.
      await press(dot(grid, 'Extra', 'Opening'))
      expect(isOn(grid, 'Extra', 'Opening')).toBe(true)
    })
  })

  describe('in the show', () => {
    it('names the cues that send each scene, and goes to one in the order', async () => {
      const grid = await show({ scenes: [OPENING, INTERVAL], cues: [waitCue('c1', '1', 'Walk-in'), sceneCue('c2', '2', 's1')] })

      const cue = button(grid, 'Cue 2 sends Opening. Show it in the order.')
      expect(plain(cue)).toBe('2')

      await press(cue)
      expect(useNav.getState().view).toBe('order')
      expect(useStore.getState().selectedId).toBe('c2')
    })

    it('adds a cue that sends a scene after the cue being stood on', async () => {
      const grid = await show({
        scenes: [OPENING, INTERVAL],
        cues: [waitCue('c1', '1', 'Walk-in'), waitCue('c3', '2', 'Bows')],
        selectedId: 'c1'
      })

      await press(button(grid, 'Add a cue that sends Interval, after 1 Walk-in'))

      const cues = useStore.getState().cues
      expect(cues.map(entry => entry.id).indexOf('c1')).toBe(0)
      expect(cues[1]).toMatchObject({ type: 'scene', sceneId: 's2', name: 'Interval', number: '1.5' })
      expect(cues[2].id).toBe('c3')
      // And it is said under its scene from then on.
      expect(has(grid, 'Cue 1.5 sends Interval. Show it in the order.')).toBe(true)
    })
  })
})

function waitCue(id: string, number: string, name: string): Cue {
  return {
    id, number, name, type: 'wait', colorLabel: 'none', parentId: null, preWait: 0, postWait: 0,
    timelineOffset: 0, duration: 1000, advance: 'none', isArmed: true, notes: ''
  }
}

function sceneCue(id: string, number: string, sceneId: string): Cue {
  return { ...waitCue(id, number, 'Scene'), type: 'scene', sceneId } as Cue
}
