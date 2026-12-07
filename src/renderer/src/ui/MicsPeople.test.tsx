// The people and the groups behind the Mics grid. The cast is a sheet of sentences, one a
// person: who they are, the part they play, the mic they wear. A group is a sheet of the
// show's mics, each pressed in or out of it. These tests hold what each press writes, what
// taking someone or something away cleans up in the rest of the show, and that a name is
// kept when its word is left and not a letter at a time.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { Mics } from './Mics'
import { CastSheet } from './MicsPeople'
import { useStore } from '../store'
import type { RfPack } from '../../../shared/show'
import {
  button, cast, dca, edits, editor, enter, field, group, has, isOn, key, mic, on, open, person, plain, press,
  scene, scenes, setShow, sheet, stage, type, undo, type Show, type Stage
} from '../../../test/micsHands'

describe('Mics: the cast', () => {
  let page: Stage
  let onClose: ReturnType<typeof vi.fn<() => void>>

  beforeEach(() => {
    page = stage()
    onClose = vi.fn<() => void>()
  })
  afterEach(() => page.close())

  async function show(state: Show = {}, standOn: string | null = null): Promise<HTMLElement> {
    await setShow(state)
    await page.draw(<CastSheet standOn={standOn} onClose={onClose} />)
    return sheet(page.container)
  }

  /** What the sheet says about each person, a sentence each. */
  const people = (): string[] => [...page.container.querySelectorAll('.rd-sheet .rd-row-say')].map(plain)
  const row = (name: string): HTMLElement => {
    const found = [...page.container.querySelectorAll<HTMLElement>('.rd-sheet .rd-row')].find(entry => plain(entry).startsWith(name))
    if (!found) throw new Error(`nobody called ${name}; the cast is ${JSON.stringify(people())}`)
    return found
  }
  /** A press somewhere else on the sheet, which is how a word is usually left. */
  const pressAway = async (): Promise<void> => {
    await act(async () => { page.container.querySelector('.rd-sheet h2')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })) })
  }
  const aldonza = person('p-1', 'Aldonza', null, { role: 'lead' })

  it('adds someone on the first mic nobody wears, and naming them names the mic', async () => {
    const sheetEl = await show()
    expect(plain(sheetEl)).toContain('Say who wears each mic')
    const before = edits()

    await enter(field(sheetEl, 'Someone new'), 'Aldonza')

    // On the first mic nobody is on: someone with no mic can never be on in a scene.
    expect(cast().performers.map(entry => [entry.name, entry.channelId])).toEqual([['Aldonza', cast().channels[0].id]])
    expect(cast().channels).toHaveLength(12)
    expect(people()).toEqual(['Aldonza wears mic 1.'])
    expect(edits()).toBe(before + 1)
    // The field is ready for the next name.
    expect(field(sheetEl, 'Someone new').value).toBe('')

    // The mic's label is what the desk shows, and it is their name nine times out of ten.
    const pop = await open(row('Aldonza'), 'Aldonza')
    await enter(field(pop, 'Their name'), 'Dulcinea')
    expect(cast().performers[0].name).toBe('Dulcinea')
    expect(cast().channels[0].name).toBe('Dulcinea')
  })

  it('gives someone new the mic already named for them, and a new one when every other is taken or called something else', async () => {
    const sheetEl = await show({ cast: { channels: [mic('ch-1', 'Ruth'), mic('ch-2', 'Bea'), mic('ch-3')] } })

    await enter(field(sheetEl, 'Someone new'), 'bea')
    expect(cast().performers[0].channelId).toBe('ch-2')

    await enter(field(sheetEl, 'Someone new'), 'Nell')
    expect(cast().performers[1].channelId).toBe('ch-3')

    // What is left is Ruth's: Tom is not put on a mic called after someone else.
    await enter(field(sheetEl, 'Someone new'), 'Tom')
    expect(cast().channels).toHaveLength(4)
    expect(cast().performers[2].channelId).toBe(cast().channels[3].id)
    expect(people()).toEqual(['bea wears mic 2, Bea.', 'Nell wears mic 3.', 'Tom wears mic 4.'])
  })

  it('renames someone when the word is left, not a letter at a time, and Escape leaves the name alone', async () => {
    await show({ cast: { performers: [aldonza] } })
    expect(people()).toEqual(['Aldonza plays lead and has no mic.'])
    const before = edits()

    const pop = await open(row('Aldonza'), 'Aldonza')
    await type(field(pop, 'Their name'), 'Aldonza (cover)')
    // Half a name is not a rename: the cast is untouched until the word is left.
    expect(cast().performers[0].name).toBe('Aldonza')

    await pressAway()
    expect(cast().performers[0].name).toBe('Aldonza (cover)')
    expect(edits()).toBe(before + 1)

    const again = await open(row('Aldonza'), 'Aldonza (cover)')
    await type(field(again, 'Their name'), 'Nobody')
    await key('Escape', field(again, 'Their name'))
    expect(page.container.querySelector('.rd-tok-pop')).toBeNull()
    expect(cast().performers[0].name).toBe('Aldonza (cover)')
    // The Escape was the word's: the sheet is still up.
    expect(onClose).not.toHaveBeenCalled()
  })

  it('sets the part someone plays and a note about them, each added only when wanted', async () => {
    await show({ cast: { performers: [person('p-1', 'Aldonza', null)] } })
    expect(people()).toEqual(['Aldonza has no mic.'])

    // What a person does not have yet is behind the one plus on their line.
    await press(row('Aldonza').querySelector('.rd-tok-add')!)
    expect([...editor(page.container).querySelectorAll('button')].map(plain)).toEqual(['The part they play', 'A note'])
    await press(button(editor(page.container), 'The part they play'))
    await enter(field(editor(page.container), 'The part they play'), 'standby')
    expect(cast().performers[0].role).toBe('standby')
    expect(people()).toEqual(['Aldonza plays standby and has no mic.'])

    await press(row('Aldonza').querySelector('.rd-tok-add')!)
    // The part is said now, so only the note is left to add.
    expect([...editor(page.container).querySelectorAll('button')].map(plain)).toEqual(['A note'])
    await press(button(editor(page.container), 'A note'))
    await enter(field(editor(page.container), 'A note about them'), 'on book for act two')
    expect(cast().performers[0].notes).toBe('on book for act two')
    expect(plain(row('Aldonza'))).toContain('on book for act two')
    expect(row('Aldonza').querySelector('.rd-tok-add')).toBeNull()

    // A part that is said is changed where it is said.
    await enter(field(await open(row('Aldonza'), 'standby'), 'The part they play'), 'lead')
    expect(cast().performers[0].role).toBe('lead')
  })

  it('takes a part back off the line when its word is closed with nothing typed', async () => {
    await show({ cast: { performers: [person('p-1', 'Aldonza', null)] } })

    await press(row('Aldonza').querySelector('.rd-tok-add')!)
    await press(button(editor(page.container), 'The part they play'))
    expect(plain(row('Aldonza').querySelector('.rd-row-say'))).toContain('plays a part and')
    await key('Escape', field(editor(page.container), 'The part they play'))

    expect(people()).toEqual(['Aldonza has no mic.'])
    expect(cast().performers[0].role).toBe('')
  })

  it('gives someone a mic from a list that names each mic and who already wears it', async () => {
    await show({
      cast: {
        channels: [mic('ch-1', 'Ruth'), mic('ch-2', '')],
        performers: [aldonza, person('p-2', 'Sancho', 'ch-2')]
      }
    })

    const pop = await open(row('Aldonza'), 'no mic')
    // A mic is a number and a name. Which DCA it is on is a scene's decision, so the list
    // says the mic and nothing about where it goes.
    expect([...pop.querySelectorAll('button')].map(plain)).toEqual(['No mic', 'Mic 1, Ruth', 'Mic 2 worn by Sancho'])
    expect(button(pop, 'No mic').getAttribute('data-on')).toBe('true')

    await press(button(pop, 'Mic 1, Ruth'))

    expect(cast().performers[0].channelId).toBe('ch-1')
    expect(page.container.querySelector('.rd-tok-pop')).toBeNull()
    expect(people()[0]).toBe('Aldonza plays lead and wears mic 1, Ruth.')
    // The mic keeps the name somebody gave it.
    expect(cast().channels[0].name).toBe('Ruth')

    await press(button(await open(row('Aldonza'), 'mic 1, Ruth'), 'No mic'))
    expect(cast().performers[0].channelId).toBeNull()
    expect(people()[0]).toBe('Aldonza plays lead and has no mic.')
  })

  it('takes someone out of the cast: their pack is released, and the mics, the groups and the scenes are left alone', async () => {
    const pack: RfPack = { id: 'pack-1', label: 'Pack 1', channelId: null, performerId: 'p-1', notes: '' }
    const placed = [on('dca-1', 'channel', 'ch-1'), on('dca-2', 'ensemble', 'ens-1')]
    await show({
      cast: {
        channels: [mic('ch-1', 'Ruth'), mic('ch-2')],
        performers: [{ ...aldonza, channelId: 'ch-1' }, person('p-2', 'Sancho', null)],
        ensembles: [group('ens-1', 'Ensemble', ['ch-1'])]
      },
      scenes: [scene('s-1', 'Opening', placed)]
    })
    await act(async () => {
      useStore.setState(s => ({ showSettings: { ...s.showSettings, rf: { ...s.showSettings.rf, plot: { packs: [pack] }, swaps: [] } }, log: [] }))
    })

    await press(button(row('Aldonza'), 'Take Aldonza out of the cast'))

    expect(cast().performers.map(entry => entry.id)).toEqual(['p-2'])
    expect(people()).toEqual(['Sancho has no mic.'])
    // The group holds mics, and the mic they wore is still there.
    expect(cast().channels.map(entry => entry.id)).toEqual(['ch-1', 'ch-2'])
    expect(cast().ensembles[0].channelIds).toEqual(['ch-1'])
    // The pack they wore is free again, and that is a swap in its own right.
    const rf = useStore.getState().showSettings.rf
    expect(rf.plot.packs[0].performerId).toBeNull()
    expect(rf.swaps).toHaveLength(1)
    expect(useStore.getState().log[0]?.message).toBe('Swap: Pack 1 Aldonza → unassigned')
    // The scenes name mics and groups, both of which outlive the person.
    expect(scenes()[0].dcas).toEqual(placed)
  })

  it('lists the people and nothing of the groups, which are rows of the grid', async () => {
    await show({ cast: { performers: [aldonza], ensembles: [group('ens-1', 'Chorus', ['channel-1'])] } })

    expect(people()).toEqual(['Aldonza plays lead and has no mic.'])
    expect(plain(sheet(page.container))).not.toContain('Chorus')
    expect(cast().ensembles).toHaveLength(1)
  })

  it('owns the keyboard while it is up, and closes from Escape and its own ✕', async () => {
    // The count is what the keys that run the show read to stand down: without it a Space
    // typed into a name would fire the next cue behind the sheet.
    expect(useStore.getState().modals).toBe(0)
    const sheetEl = await show({ cast: { performers: [aldonza] } })
    expect(useStore.getState().modals).toBe(1)
    expect(plain(sheetEl.querySelector('h2'))).toBe('The cast')

    // An open word takes the first Escape; the sheet takes the next.
    await open(row('Aldonza'), 'lead')
    await key('Escape', document.body)
    expect(page.container.querySelector('.rd-tok-pop')).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
    await key('Escape', document.body)
    expect(onClose).toHaveBeenCalledTimes(1)

    await press(button(sheetEl, 'Close'))
    expect(onClose).toHaveBeenCalledTimes(2)

    await page.draw(<span />)
    expect(useStore.getState().modals).toBe(0)
  })

  it('keeps what was half typed when the sheet is closed over it', async () => {
    const sheetEl = await show({ cast: { performers: [aldonza] } })

    const pop = await open(row('Aldonza'), 'lead')
    await type(field(pop, 'The part they play'), 'standby')
    // A press on the veil closes the sheet. What was in the open word is not lost with it.
    await act(async () => { sheetEl.parentElement!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })) })

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(cast().performers[0].role).toBe('standby')
  })
})

describe('Mics: a group', () => {
  let page: Stage

  const MICS = [mic('ch-ada'), mic('ch-extra'), mic('ch-spare')]
  const PEOPLE = [person('p1', 'Ada', 'ch-ada'), person('p2', 'Extra', 'ch-extra')]
  const CHORUS = group('ens-chorus', 'Chorus', ['ch-ada', 'ch-extra'])
  const CAST = { channels: MICS, performers: PEOPLE, ensembles: [CHORUS], dcas: [dca('dca-1'), dca('dca-2')] }
  const HELD = scene('s1', 'Opening', [on('dca-1', 'ensemble', 'ens-chorus')])

  beforeEach(() => { page = stage() })
  afterEach(() => page.close())

  /** The Mics page, with the group's sheet opened from its row. */
  async function show(state: Show = {}): Promise<HTMLElement> {
    await setShow({ ...state, cast: { ...CAST, ...state.cast } })
    await page.draw(<Mics />)
    const membersOf = page.container.querySelector<HTMLElement>('.rd-mx-members-of')
    if (membersOf === null) throw new Error('the show has no group')
    await press(membersOf)
    return sheet(page.container)
  }
  const up = (): boolean => page.container.querySelector('.rd-sheet') !== null
  const members = (): Array<[string, boolean]> =>
    [...sheet(page.container).querySelectorAll('button[role="switch"]')].map(entry => [plain(entry), entry.getAttribute('aria-checked') === 'true'])
  const says = (): string => plain(sheet(page.container).querySelector('.rd-say'))

  it('presses mics in and out of the group, and every scene holding it holds the new one', async () => {
    const sheetEl = await show({ scenes: [HELD] })
    // The mics somebody is on, by the names the grid gives them and the inputs they are on.
    expect(plain(sheetEl.querySelector('h2'))).toBe('Chorus')
    expect(members()).toEqual([['1Ada', true], ['2Extra', true]])
    expect(says()).toBe('These 2 mics go on and off together in Opening.')
    const before = edits()

    await press(button(sheetEl, '2Extra'))

    // The group is membership, not a copy: the scene's row is the same row and opens less.
    expect(cast().ensembles).toEqual([{ ...CHORUS, channelIds: ['ch-ada'] }])
    expect(scenes()[0]).toEqual(HELD)
    expect(edits()).toBe(before + 1)
    expect(says()).toBe('This mic goes on and off together in Opening.')
    expect(isOn(page.container, 'Ada', 'Opening')).toBe(true)
    expect(isOn(page.container, 'Extra', 'Opening')).toBe(false)

    await press(button(sheetEl, '2Extra'))
    expect(cast().ensembles[0].channelIds).toEqual(['ch-ada', 'ch-extra'])
    expect(isOn(page.container, 'Extra', 'Opening')).toBe(true)

    await undo()
    await undo()
    expect(cast().ensembles).toEqual([CHORUS])
  })

  it('offers every mic of a show nobody has been cast in, so a group can be built from mics alone', async () => {
    await show({ cast: { channels: [mic('ch-1'), mic('ch-2')], performers: [], ensembles: [group('ens-band', 'Band', [])] } })

    expect(members()).toEqual([['1Mic 1', false], ['2Mic 2', false]])
    expect(says()).toBe('Press the mics that go on together.')

    await press(button(sheet(page.container), '2Mic 2'))
    expect(cast().ensembles[0].channelIds).toEqual(['ch-2'])
  })

  it('keeps a group that has been emptied: it is still named, and it opens nothing', async () => {
    const sheetEl = await show({ scenes: [HELD] })

    await press(button(sheetEl, '1Ada'))
    await press(button(sheetEl, '2Extra'))

    expect(cast().ensembles).toEqual([{ ...CHORUS, channelIds: [] }])
    expect(says()).toBe('Press the mics that go on together.')
    // The scene still has the group on; nobody is in it, so no mic is on with it.
    expect(scenes()[0]).toEqual(HELD)
    expect(isOn(page.container, 'Chorus', 'Opening')).toBe(true)
    expect(isOn(page.container, 'Ada', 'Opening')).toBe(false)
    expect(has(page.container, 'No mics yet')).toBe(true)
  })

  it('removes the group from the cast and from every scene that had it on, as one edit', async () => {
    const sheetEl = await show({ scenes: [HELD, scene('s2', 'Interval', [on('dca-1', 'channel', 'ch-ada'), on('dca-2', 'ensemble', 'ens-chorus')])] })
    const before = edits()

    await press(button(sheetEl, 'Remove this group'))

    expect(cast().ensembles).toEqual([])
    expect(scenes().map(entry => entry.dcas)).toEqual([[], [on('dca-1', 'channel', 'ch-ada')]])
    expect(edits()).toBe(before + 1)
    // The sheet was the group's, so it went with it.
    expect(up()).toBe(false)
    expect(page.container.querySelector('.rd-mx-row-group')).toBeNull()

    await undo()
    expect(cast().ensembles).toEqual([CHORUS])
    expect(scenes()[0]).toEqual(HELD)
    expect(scenes()[1].dcas).toHaveLength(2)
    // And it does not open again by itself.
    expect(up()).toBe(false)
  })

  it('closes from Escape and its ✕ without changing the show', async () => {
    const sheetEl = await show({ scenes: [HELD] })
    const before = edits()
    expect(useStore.getState().modals).toBe(1)

    await key('Escape', document.body)
    expect(up()).toBe(false)
    expect(useStore.getState().modals).toBe(0)

    await press(page.container.querySelector('.rd-mx-members-of')!)
    await press(button(sheet(page.container), 'Close'))
    expect(up()).toBe(false)

    expect(sheetEl.isConnected).toBe(false)
    expect(cast().ensembles).toEqual([CHORUS])
    expect(scenes()).toEqual([HELD])
    expect(edits()).toBe(before)
  })

  it('takes the keyboard into the sheet as it opens, and gives it back to what opened it', async () => {
    await setShow({ cast: CAST, scenes: [HELD] })
    await page.draw(<Mics />)
    const membersOf = page.container.querySelector<HTMLElement>('.rd-mx-members-of')!
    membersOf.focus()
    await press(membersOf)

    // Tab now walks the sheet and not the grid under the veil.
    expect(sheet(page.container).contains(document.activeElement)).toBe(true)

    await key('Escape', document.body)
    expect(up()).toBe(false)
    expect(document.activeElement).toBe(membersOf)
  })

  it('gives the keyboard back after a mic in the sheet was pressed', async () => {
    await setShow({ cast: CAST, scenes: [HELD] })
    await page.draw(<Mics />)
    const membersOf = page.container.querySelector<HTMLElement>('.rd-mx-members-of')!
    membersOf.focus()
    await press(membersOf)
    const first = sheet(page.container).querySelector<HTMLElement>('button[role="switch"]')!
    first.focus()
    await press(first)

    await press(button(sheet(page.container), 'Close'))
    expect(up()).toBe(false)
    expect(document.activeElement).toBe(membersOf)
  })

  it('goes when the group goes from under it', async () => {
    await show({ scenes: [HELD] })
    expect(up()).toBe(true)

    // An undo, or another hand, takes the group out of the cast.
    await act(async () => { useStore.getState().updateCastSettings({ ensembles: [] }) })

    expect(up()).toBe(false)
    expect(useStore.getState().modals).toBe(0)

    // And it does not open again by itself when the group comes back.
    await undo()
    expect(cast().ensembles).toEqual([CHORUS])
    expect(up()).toBe(false)
  })
})
