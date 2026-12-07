// The mics from the dark rooms: one sentence naming the scene the desk is on, whose word sends
// another by hand. These tests hold what the sentence says for each place the desk can be
// left, that a choice is sent once and to the scene chosen, and that a desk which did not take
// it is said in words.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { ShowMics } from './ShowMics'
import { recallScene } from '../engine/scenes'
import { ALL_CLOSED_SCENE_ID } from '../../../shared/show'
import { button, has, mic, on, dca, plain, press, scene, setShow, stage, type Stage } from '../../../test/micsHands'

vi.mock('../engine/scenes', () => ({ recallScene: vi.fn() }))
const recall = vi.mocked(recallScene)

const CAST = { channels: [mic('ch-1', 'Anna'), mic('ch-2', 'Tom')], dcas: [dca('dca-1')] }
const ACT = scene('s-act', 'Act One', [on('dca-1', 'channel', 'ch-1')])
const WEDDING = scene('s-wed', 'Wedding')
const OSC = { kind: 'osc' as const }

describe('the mics, from the dark rooms', () => {
  let page: Stage

  beforeEach(() => {
    page = stage()
    recall.mockReset()
    recall.mockResolvedValue({ sceneName: null, changes: [], failures: [] })
  })
  afterEach(() => page.close())

  const line = (): HTMLElement | null => page.container.querySelector('.rd-showmics')
  const says = (): string => plain(page.container.querySelector('.rd-showmics .rd-sentence'))
  const word = (): HTMLElement => page.container.querySelector<HTMLElement>('.rd-showmics .rd-tok')!
  const offered = (): HTMLButtonElement[] => [...page.container.querySelectorAll<HTMLButtonElement>('.rd-showmics .rd-tok-pop button')]

  it('is not there for a show with no desk, or with no scenes', async () => {
    await setShow({ cast: CAST, desk: { kind: 'none' }, scenes: [ACT] })
    await page.draw(<ShowMics />)
    expect(line()).toBeNull()

    await setShow({ cast: CAST, desk: OSC, scenes: [] })
    expect(line()).toBeNull()
  })

  it('says where the desk was left: nowhere yet, on a scene, or all off', async () => {
    await setShow({ cast: CAST, desk: OSC, scenes: [ACT, WEDDING] })
    await page.draw(<ShowMics />)
    expect(says()).toBe('Mics are on no scene yet.')

    await setShow({ cast: CAST, desk: OSC, scenes: [ACT, WEDDING], deskSceneId: 's-wed' })
    expect(says()).toBe('Mics are on Wedding.')

    await setShow({ cast: CAST, desk: OSC, scenes: [ACT, WEDDING], deskSceneId: ALL_CLOSED_SCENE_ID })
    expect(says()).toBe('Mics are all off.')
  })

  it('offers every scene and all mics off, and sends the one chosen, once', async () => {
    await setShow({ cast: CAST, desk: OSC, scenes: [ACT, WEDDING], deskSceneId: 's-act', deskState: { mutes: { 'ch-1': false, 'ch-2': true } } })
    await page.draw(<ShowMics />)
    await press(word())
    expect(offered().map(plain)).toEqual(['Act One', 'Wedding', 'All mics off'])

    await press(offered()[1])
    expect(recall.mock.calls).toEqual([['s-wed']])
    // The word closes behind the choice.
    expect(offered()).toEqual([])

    await press(word())
    await press(offered()[2])
    expect(recall.mock.calls[1]).toEqual([ALL_CLOSED_SCENE_ID])
  })

  it('offers to send again only when the desk has moved from the scene it is on', async () => {
    await setShow({ cast: CAST, desk: OSC, scenes: [ACT], deskSceneId: 's-act', deskState: { mutes: { 'ch-1': false, 'ch-2': true } } })
    await page.draw(<ShowMics />)
    expect(has(line()!, 'Send again')).toBe(false)
    expect(line()!.getAttribute('data-behind')).toBe('false')

    // Anna's mic, which the scene has on, is now off at the desk.
    await setShow({ cast: CAST, desk: OSC, scenes: [ACT], deskSceneId: 's-act', deskState: { mutes: { 'ch-1': true, 'ch-2': true } } })
    expect(line()!.getAttribute('data-behind')).toBe('true')
    await press(button(line()!, 'Send again'))
    expect(recall.mock.calls).toEqual([['s-act']])
  })

  it('says in words when the desk did not take it', async () => {
    recall.mockResolvedValue({ sceneName: 'Wedding', changes: [], failures: ['The desk is not answering.'] })
    await setShow({ cast: CAST, desk: OSC, scenes: [ACT, WEDDING] })
    await page.draw(<ShowMics />)
    await press(word())
    await press(offered()[1])
    await act(async () => {})
    expect(plain(page.container.querySelector('.rd-showmics .rd-warn'))).toBe('The desk did not take Wedding. The desk is not answering.')

    // The next one it takes clears what was said.
    recall.mockResolvedValue({ sceneName: 'Act One', changes: [], failures: [] })
    await press(word())
    await press(offered()[0])
    await act(async () => {})
    expect(page.container.querySelector('.rd-showmics .rd-warn')).toBeNull()
  })
})
