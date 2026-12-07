// On a desk that is told which DCA a mic is on, the DCA is said beside the mic's switch and
// pressed to change it. What opens is the scene's whole layout: the desk's DCAs, each with the
// one thing that is on it. A scene carries one thing per DCA — a mic, or a group of them — so
// moving a mic onto a DCA that is taken is a swap, never a second thing on the same one; a mic
// may be on more than one DCA only where the show says so, and what is said beside the switch
// is always what a send would write.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { Mics } from './Mics'
import { useStore } from '../store'
import type { DeskSettings } from '../../../shared/show'
import {
  button, dca, dcaWord, edits, group, has, isOn, key, mic, mouse, on, person, plain, press, scene, scenes,
  setShow, stage, undo, type Show, type Stage
} from '../../../test/micsHands'

const MICS = [mic('ch-ada'), mic('ch-extra'), mic('ch-spare')]
const PEOPLE = [person('p1', 'Ada', 'ch-ada'), person('p2', 'Extra', 'ch-extra')]
const CHORUS = group('ens-chorus', 'Chorus', ['ch-ada', 'ch-extra'])
const CAST = { channels: MICS, performers: PEOPLE, ensembles: [], dcas: [dca('dca-1'), dca('dca-2'), dca('dca-3')] }
const BOTH = scene('s1', 'Opening', [on('dca-1', 'channel', 'ch-ada'), on('dca-2', 'channel', 'ch-extra')])

// An SQ over the network is told each mic's DCA. Through a MIDI port it is only told on and off.
const SQ: Partial<DeskSettings> = { kind: 'midi-tcp', profile: 'sq', host: '10.0.0.5' }

describe('Mics: the DCA a mic is on', () => {
  let page: Stage

  beforeEach(() => { page = stage() })
  afterEach(() => page.close())

  async function show(state: Show = {}): Promise<HTMLElement> {
    await setShow({ desk: SQ, ...state, cast: { ...CAST, ...state.cast } })
    await page.draw(<Mics />)
    return page.container
  }

  /** The list a DCA word opens, or null while none is open. */
  const list = (): HTMLElement | null => page.container.querySelector<HTMLElement>('.rd-mx-pop[role="dialog"]')
  async function openList(who: string, sceneName: string): Promise<HTMLElement> {
    const word = dcaWord(page.container, who, sceneName)
    if (word === null) throw new Error(`no DCA is said for ${who} in ${sceneName}`)
    await press(word)
    const opened = list()
    if (opened === null) throw new Error('the DCA word opened nothing')
    return opened
  }
  /** Each DCA in the list: what it is, who is on it, whether it is this one's, whether it can be pressed. */
  const rows = (within: Element): Array<[string, string, boolean, boolean]> =>
    [...within.querySelectorAll('.rd-mx-fader')].map(row => {
      const main = row.querySelector<HTMLButtonElement>('button')!
      return [plain(main.querySelector('b')), plain(main.querySelector('span')), main.getAttribute('aria-pressed') === 'true', !main.disabled]
    })
  const says = (who: string, sceneName: string): string | null => {
    const word = dcaWord(page.container, who, sceneName)
    return word === null ? null : plain(word)
  }

  it('says the DCA beside each mic that is on, and only on a desk that is told it', async () => {
    const grid = await show({ scenes: [BOTH] })
    expect(says('Ada', 'Opening')).toBe('DCA 1')
    expect(says('Extra', 'Opening')).toBe('DCA 2')

    // A desk that takes OSC or plain notes has no such thing, and an SQ on a MIDI port can
    // only be told on and off: none is shown, and the switches are the whole of the scene.
    for (const desk of [{ kind: 'osc' }, { kind: 'midi', profile: 'sq', midiPort: 'SQ' }, { kind: 'midi', profile: 'note', midiPort: 'Yamaha' }] as Array<Partial<DeskSettings>>) {
      await setShow({ desk, cast: CAST, scenes: [BOTH] })
      expect(grid.querySelector('.rd-mx-dca')).toBeNull()
      expect(isOn(grid, 'Ada', 'Opening')).toBe(true)
    }
  })

  it('says only the DCA a send would write while a mic is kept to one', async () => {
    // A file written while a mic could be on several, read now that it cannot: a send
    // collapses the pair to the lower one, so that is the only one said.
    const twice = scene('s1', 'Opening', [on('dca-1', 'channel', 'ch-ada'), on('dca-2', 'channel', 'ch-ada')])
    await show({ allowDuplicates: false, scenes: [twice] })
    expect(says('Ada', 'Opening')).toBe('DCA 1')

    // The other half of the rule: where the show keeps both, both are said.
    await setShow({ desk: SQ, cast: CAST, allowDuplicates: true, scenes: [twice] })
    expect(says('Ada', 'Opening')).toBe('DCA 1, 2')
  })

  it('opens the scene’s whole layout from the word: each DCA and the one thing on it', async () => {
    await show({ scenes: [BOTH] })

    const opened = await openList('Ada', 'Opening')

    // It owns the keyboard while it is up, and says whose it is.
    expect(opened.getAttribute('aria-label')).toBe('Ada in Opening')
    expect(rows(opened)).toEqual([
      ['DCA 1', '', true, true],
      ['DCA 2', 'Extra', false, true],
      ['DCA 3', '', false, true]
    ])
  })

  it('moves a mic to a DCA nothing is on, as one edit', async () => {
    await show({ scenes: [BOTH] })
    const before = edits()

    await press(button(await openList('Ada', 'Opening'), 'Move it to DCA 3'))

    expect(scenes()[0].dcas).toEqual([on('dca-2', 'channel', 'ch-extra'), on('dca-3', 'channel', 'ch-ada')])
    expect(says('Ada', 'Opening')).toBe('DCA 3')
    expect(edits()).toBe(before + 1)
    // Choosing is done with: the list went with the press.
    expect(list()).toBeNull()

    await undo()
    expect(scenes()[0]).toEqual(BOTH)
    expect(says('Ada', 'Opening')).toBe('DCA 1')
  })

  it('swaps places with whoever is on the DCA it is moved to, because a DCA holds one thing', async () => {
    await show({ scenes: [BOTH] })
    const before = edits()

    await press(button(await openList('Ada', 'Opening'), 'Swap places with Extra'))

    // Each DCA still holds exactly one thing, and nobody was turned off by the move.
    expect([...scenes()[0].dcas].sort((a, b) => a.dcaId.localeCompare(b.dcaId)))
      .toEqual([on('dca-1', 'channel', 'ch-extra'), on('dca-2', 'channel', 'ch-ada')])
    expect(says('Ada', 'Opening')).toBe('DCA 2')
    expect(says('Extra', 'Opening')).toBe('DCA 1')
    expect(edits()).toBe(before + 1)

    await undo()
    expect(scenes()[0]).toEqual(BOTH)
  })

  it('closes on the DCA the mic is already on without changing the show', async () => {
    await show({ scenes: [BOTH] })
    const before = edits()

    await press(button(await openList('Ada', 'Opening'), 'It is on DCA 1'))

    expect(list()).toBeNull()
    expect(scenes()[0]).toEqual(BOTH)
    expect(edits()).toBe(before)
  })

  it('puts a mic on a second DCA as well where the show lets it, and takes it off again', async () => {
    await show({ scenes: [BOTH], allowDuplicates: true })

    const opened = await openList('Ada', 'Opening')
    // Offered only on a DCA nothing is on: one that is taken is a swap, not a second thing.
    expect(has(opened, 'On DCA 3 as well')).toBe(true)
    expect(has(opened, 'On DCA 2 as well')).toBe(false)
    await press(button(opened, 'On DCA 3 as well'))

    expect(scenes()[0].dcas).toEqual([...BOTH.dcas, on('dca-3', 'channel', 'ch-ada')])
    expect(says('Ada', 'Opening')).toBe('DCA 1, 3')
    // The list stays for the next one, and now each of the mic's own DCAs takes it off that one.
    expect(rows(list()!)).toEqual([
      ['DCA 1', '', true, true],
      ['DCA 2', 'Extra', false, false],
      ['DCA 3', '', true, true]
    ])
    await press(button(list()!, 'Take it off DCA 1'))
    expect(scenes()[0].dcas).toEqual([on('dca-2', 'channel', 'ch-extra'), on('dca-3', 'channel', 'ch-ada')])
    expect(says('Ada', 'Opening')).toBe('DCA 3')
  })

  it('offers no second DCA while the show keeps a mic to one', async () => {
    await show({ scenes: [BOTH], allowDuplicates: false })

    const opened = await openList('Ada', 'Opening')
    expect(opened.querySelector('.rd-mx-also')).toBeNull()
  })

  it('does not offer a DCA the desk does not have, and says a mic on one is not sent', async () => {
    // Nine DCAs set aside on a desk with eight.
    const nine = Array.from({ length: 9 }, (_, index) => dca(`dca-${index + 1}`))
    await show({ cast: { dcas: nine }, scenes: [scene('s1', 'Opening', [on('dca-1', 'channel', 'ch-ada'), on('dca-9', 'channel', 'ch-extra')])] })

    const lost = dcaWord(page.container, 'Extra', 'Opening')!
    expect(plain(lost)).toBe('DCA 9')
    expect(lost.title).toBe('The desk has no such DCA, so this is not sent')
    expect(dcaWord(page.container, 'Ada', 'Opening')!.title).toBe('Change the DCA')

    const opened = await openList('Ada', 'Opening')
    expect(rows(opened)[8]).toEqual(['DCA 9', 'not on the desk', false, false])
    expect(button(opened, 'An SQ has no DCA 9').disabled).toBe(true)
  })

  it('says a mic that is on with a group is on the group’s DCA, and who it is with', async () => {
    await show({ cast: { ensembles: [CHORUS] }, scenes: [scene('s1', 'Opening', [on('dca-2', 'ensemble', 'ens-chorus')])] })

    // The group holds the DCA; the mics in it ride it, and say so more quietly.
    expect(says('Chorus', 'Opening')).toBe('DCA 2')
    const riding = dcaWord(page.container, 'Ada', 'Opening')!
    expect(plain(riding)).toBe('DCA 2')
    expect(riding.title).toBe('On this DCA with a group')

    // The DCA is the group's: the mic cannot be put there by itself, or moved off it alone.
    const opened = await openList('Ada', 'Opening')
    expect(rows(opened)[1]).toEqual(['DCA 2', 'with Chorus', false, false])
    expect(button(opened, 'Chorus is on DCA 2').disabled).toBe(true)
  })

  it('moves a group as the one thing it is', async () => {
    await show({ cast: { ensembles: [CHORUS] }, scenes: [scene('s1', 'Opening', [on('dca-2', 'ensemble', 'ens-chorus')])] })

    await press(button(await openList('Chorus', 'Opening'), 'Move it to DCA 3'))

    expect(scenes()[0].dcas).toEqual([on('dca-3', 'ensemble', 'ens-chorus')])
    expect(says('Ada', 'Opening')).toBe('DCA 3')
    expect(says('Extra', 'Opening')).toBe('DCA 3')
  })

  it('puts the list away when its own word is pressed again', async () => {
    await show({ scenes: [BOTH] })
    await openList('Ada', 'Opening')

    // A real press is a mousedown and then a click. The list's own rule for a press outside
    // it must not take it away on the mousedown, or the click that follows would open it again.
    await mouse(dcaWord(page.container, 'Ada', 'Opening')!)

    expect(list()).toBeNull()
    expect(scenes()[0]).toEqual(BOTH)
  })

  it('puts the list away on Escape and on a press anywhere else, changing nothing', async () => {
    const grid = await show({ scenes: [BOTH] })

    // The Escape is the list's own: behind it, Escape stops the show.
    const heard = vi.fn()
    window.addEventListener('keydown', heard)
    await openList('Ada', 'Opening')
    await key('Escape')
    window.removeEventListener('keydown', heard)
    expect(list()).toBeNull()
    expect(heard).not.toHaveBeenCalled()

    await openList('Ada', 'Opening')
    await act(async () => { grid.querySelector('.rd-mx-now')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })) })
    expect(list()).toBeNull()

    // Another mic's word is that mic's list, not a second one beside the first.
    await openList('Ada', 'Opening')
    await mouse(dcaWord(grid, 'Extra', 'Opening')!)
    expect(page.container.querySelectorAll('.rd-mx-pop')).toHaveLength(1)
    expect(list()!.getAttribute('aria-label')).toBe('Extra in Opening')
    expect(scenes()[0]).toEqual(BOTH)
  })

  it('takes the keyboard into the list on the DCA that stands, walks it with the arrows, and gives it back to the word', async () => {
    const grid = await show({ scenes: [BOTH], allowDuplicates: false })
    const word = dcaWord(grid, 'Extra', 'Opening')!
    word.focus()

    const opened = await openList('Extra', 'Opening')
    // The list is drawn after the whole grid, so without this the first Tab would be the
    // grid's next switch and the list a walk across the page away.
    expect(document.activeElement).toBe(button(opened, 'It is on DCA 2'))

    await key('ArrowDown')
    expect(document.activeElement).toBe(button(opened, 'Move it to DCA 3'))
    await key('ArrowDown')
    expect(document.activeElement).toBe(button(opened, 'Swap places with Ada'))
    await key('ArrowUp')
    expect(document.activeElement).toBe(button(opened, 'Move it to DCA 3'))

    // Enter on a choice is a press on it. The list goes, and the keyboard is back on the
    // word it hung from rather than at the top of the window.
    await press(document.activeElement!)
    expect(scenes()[0].dcas).toEqual([on('dca-1', 'channel', 'ch-ada'), on('dca-3', 'channel', 'ch-extra')])
    expect(list()).toBeNull()
    expect(document.activeElement).toBe(dcaWord(grid, 'Extra', 'Opening'))

    await openList('Extra', 'Opening')
    await key('Escape')
    expect(list()).toBeNull()
    expect(document.activeElement).toBe(dcaWord(grid, 'Extra', 'Opening'))
  })

  it('leaves the keyboard where a press elsewhere put it when that press closes the list', async () => {
    const grid = await show({ scenes: [BOTH] })
    await openList('Ada', 'Opening')

    const next = grid.querySelector<HTMLInputElement>('input[aria-label="Name the next mic"]')!
    await act(async () => {
      next.focus()
      next.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    })

    expect(list()).toBeNull()
    expect(document.activeElement).toBe(next)
  })

  it('puts the list away when the show changes under it', async () => {
    await show({ scenes: [BOTH] })
    await openList('Ada', 'Opening')

    // An undo, or another hand, takes the scene away: the list goes with it rather than
    // hanging over whatever is there now.
    await act(async () => { useStore.getState().updateScenesSettings({ list: [] }) })
    expect(list()).toBeNull()

    // And it does not come back by itself when the scene does.
    await undo()
    expect(scenes()).toEqual([BOTH])
    expect(list()).toBeNull()
  })

  it('puts the list away when the mic it was opened for is removed', async () => {
    await show({ scenes: [BOTH] })
    await openList('Ada', 'Opening')

    await act(async () => { useStore.getState().removeChannel('ch-ada') })

    expect(list()).toBeNull()
  })
})
