// Hearing a cue on its own: one rule wherever it is offered. The sound cue's waveform and the
// panel of several held cues are drawn side by side and must say the same thing: a show with
// no named outputs is offered nothing (the engine would refuse, rather than play into the
// house), a show that has not said where it listens is asked there and then, naming its
// outputs, and plays what was asked for once told; a show that has said plays at once.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { Wave } from './sound-wave'
import { Hear as HearVideo } from './picture-sound'
import { CueSeveral } from '../CueSeveral'
import { useStore } from '../../store'
import { audition } from '../../engine/audition'
import { audioEngine } from '../../engine/audioEngineClient'
import { createCue } from '../../utils/cueDefaults'
import type { AudioCue, Cue } from '../../../../shared/cue'
import type { VideoCue } from '../../../../shared/visual'
import type { AudioSettings } from '../../../../shared/workspace'
import { button, has, plain, press, stage, type Stage } from '../../../../test/cueHands'

vi.mock('../../engine/audioEngineClient')
vi.mock('./sound-wave-draw', () => ({ drawWave: vi.fn(), readInk: vi.fn(() => ({})) }))

const PATCHES = [
  { id: 'mains', name: 'Mains', deviceId: '', channels: [0, 1], gainDb: 0, muted: false },
  { id: 'phones', name: 'Phones', deviceId: '', channels: [2, 3], gainDb: 0, muted: false }
]

function sound(id: string): AudioCue {
  return { ...(createCue('audio') as AudioCue), id, number: id, name: `Sound ${id}`, filePath: `/shows/${id}.wav`, duration: 4000 }
}
function video(id: string): VideoCue {
  return { ...(createCue('video') as unknown as VideoCue), id, number: id, name: `Film ${id}`, filePath: `/shows/${id}.mp4` }
}

/** The one sound's waveform, the two held sounds' panel and a video's chip, as the operator would meet them. */
function Panels() {
  const cues = useStore(s => s.cues)
  return (
    <>
      <div id="one"><Wave cue={cues[0] as AudioCue} file={{ channels: 2, rate: 48000, fault: null }} /></div>
      <div id="several"><CueSeveral ids={['a', 'b']} /></div>
      <div id="video"><HearVideo cue={cues[2] as VideoCue} /></div>
    </>
  )
}

let on: Stage
let played: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe(): void {} disconnect(): void {} })
  on = stage()
  played = vi.spyOn(audition, 'playCues').mockReturnValue(true)
  // A verb the client's hand-written mock does not carry: named here, with nothing to say.
  const engine = vi.mocked(audioEngine)
  engine.onsets = vi.fn(async () => ({ onsetsMs: [] })) as unknown as typeof engine.onsets
  engine.getProgress.mockReturnValue(null)
})

afterEach(() => {
  on.close()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  act(() => useStore.getState().loadWorkspace([], 'Untitled', null))
})

async function show(settings: Partial<AudioSettings>): Promise<void> {
  const cues: Cue[] = [sound('a'), sound('b'), video('v') as unknown as Cue]
  act(() => useStore.setState({ cues, selectedId: null, selectedIds: [], audioSettings: { ...useStore.getState().audioSettings, ...settings } }))
  await on.show(<Panels />)
}

const within = (id: string): HTMLElement => on.container.querySelector<HTMLElement>(`#${id}`)!
/** The question a panel asks, and the outputs offered to answer it. */
const asked = (id: string): string[] => {
  const ask = within(id).querySelector('.rd-sw-ask')
  return ask === null ? [] : [ask.getAttribute('aria-label') ?? '', ...[...ask.querySelectorAll('button')].map(plain)]
}

describe('hearing a cue on its own', () => {
  it('is offered nowhere in a show with no named outputs, since there is nowhere apart from the house to hear it', async () => {
    await show({ outputPatches: [], auditionPatchId: undefined })
    expect(has(within('one'), 'Hear it')).toBe(false)
    expect(has(within('several'), 'Hear them')).toBe(false)
    expect(has(within('video'), 'Hear it')).toBe(false)
    // Nothing is offered in its place either: no question, no refusal.
    expect(on.container.querySelector('.rd-sw-ask, .rd-warn, .rd-sw-warn')).toBeNull()
  })

  it('asks a show that has not said where it listens, in every panel the same way, and plays once told', async () => {
    await show({ outputPatches: PATCHES, auditionPatchId: undefined })

    await press(button(within('several'), 'Hear them'))
    expect(asked('several')).toEqual(['Listen on', 'Mains', 'Phones'])
    expect(played).not.toHaveBeenCalled()

    await press(button(within('one'), 'Hear it'))
    expect(asked('one')).toEqual(['Listen on', 'Mains', 'Phones'])
    expect(played).not.toHaveBeenCalled()

    // Told in the several-cue panel, it plays the held cues there, and the show keeps the answer.
    await press(button(within('several').querySelector('.rd-sw-ask')!, 'Phones'))
    expect(useStore.getState().audioSettings.auditionPatchId).toBe('phones')
    expect(played).toHaveBeenCalledTimes(1)
    expect(played.mock.calls[0][0].map((cue: Cue) => cue.id)).toEqual(['a', 'b'])
    // Every other panel has its answer too: none of them asks again.
    expect(within('one').querySelector('.rd-sw-ask')).toBeNull()
    await press(button(within('video'), 'Hear it'))
    expect(within('video').querySelector('.rd-sw-ask')).toBeNull()
    expect(played).toHaveBeenCalledTimes(2)
    expect(played.mock.calls[1][0].map((cue: Cue) => cue.id)).toEqual(['v'])
  })

  it('plays at once where the show has said where it listens', async () => {
    await show({ outputPatches: PATCHES, auditionPatchId: 'phones' })
    await press(button(within('one'), 'Hear it'))
    expect(played.mock.calls[0][0].map((cue: Cue) => cue.id)).toEqual(['a'])
    await press(button(within('several'), 'Hear them'))
    expect(played.mock.calls[1][0].map((cue: Cue) => cue.id)).toEqual(['a', 'b'])
    expect(on.container.querySelector('.rd-sw-ask')).toBeNull()
  })
})
