// A sound cue in the panel. It asks the engine what the file and the device are and never
// reads or decodes media itself; what is changed on a cue that is playing is told to the
// runner as well as written down; and where the sound comes out is the operator-facing half
// of the cue's crosspoints.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { useStore } from '../../store'
import { audioEngine } from '../../engine/audioEngineClient'
import { cueEngine } from '../../engine/CueEngine'
import type { AudioCue, Cue, DevampCue, InputCue } from '../../../../shared/cue'
import type { VideoCue } from '../../../../shared/visual'
import { createCue } from '../../utils/cueDefaults'
import { button, field, has, Panel, plain, press, sentence, sentences, stage, type, word, type Stage } from '../../../../test/cueHands'

vi.mock('../../engine/audioEngineClient')
// The drawing of the file has its own tests (sound-wave.test.tsx); here it is left out, so
// what is on trial is what the cue says and writes.
vi.mock('./sound-wave', () => ({ Wave: () => null }))

const engine = vi.mocked(audioEngine)

function audioCue(overrides: Partial<AudioCue> = {}): AudioCue {
  return {
    id: 'a1', number: '1', name: 'Walk-in Music', colorLabel: 'none', parentId: null,
    preWait: 0, postWait: 0, timelineOffset: 0, duration: 0, advance: 'none', isArmed: true, notes: '',
    type: 'audio', filePath: '', startTime: 0, endTime: null, fadeInDuration: 0, volume: 1, pan: 0,
    outputs: null, loopCount: 0, playbackRate: 1, trim: 1,
    ...overrides
  }
}

describe('a sound cue', () => {
  let on: Stage

  beforeEach(() => {
    on = stage()
    engine.prepare.mockResolvedValue({
      cueId: 'a1', filePath: '/shows/walk-in.wav', format: 'wav', durationMs: 4000,
      sampleRate: 48000, channels: 4, frames: null, fileBytes: 0,
      streaming: false, cacheHit: false, decodedBytes: 0
    })
    engine.pickFile.mockResolvedValue('/shows/walk-in.wav')
    engine.devices.mockResolvedValue([{
      id: 'default', name: 'Focusrite 18i20', isDefault: true, channels: 8,
      defaultSampleRate: 48000, minSampleRate: 44100, maxSampleRate: 96000,
      sampleRates: [44100, 48000, 96000], formats: ['f32'], exclusive: true
    }])
  })

  afterEach(() => {
    on.close()
    vi.restoreAllMocks()
    vi.clearAllMocks()
    useStore.setState({
      cues: [], selectedId: null, selectedIds: [],
      audioSettings: { outputDeviceId: 'default' },
      silenceFailures: {}
    })
  })

  async function show(cue: AudioCue): Promise<void> {
    useStore.setState({ cues: [cue], selectedId: cue.id, selectedIds: [cue.id] })
    await on.show(<Panel />)
  }

  const stored = (): AudioCue => useStore.getState().cues[0] as AudioCue
  /** The cues the open word offers to aim at, by name. */
  const offeredNames = (): string[] => [...on.container.querySelectorAll('.rd-cc-targets button span')].map(plain).sort()
  const said = (): string => sentences(on.container)[0]

  /** Lays out what the cue could also do, and chooses one of them. */
  async function add(what: string): Promise<void> {
    await press(button(on.container, 'More it can do'))
    await press(button(on.container, what))
  }

  /** Moves the slider of the word that is open. */
  async function slide(to: number): Promise<void> {
    await type(on.container.querySelector('.rd-tok-pop input[type="range"]')!, String(to))
  }

  // ── The file ──

  // A list built by adding cues and choosing files was a column of "Audio Cue": a dropped
  // file names its cue, and a chosen one did not.
  it('names a cue nobody has named after the file chosen for it', async () => {
    engine.pickFile.mockResolvedValue('/shows/hamlet/Door Slam.wav')
    await show(audioCue({ name: 'Audio Cue' }))

    await press(word(on.container, 'choose a file'))

    expect(stored().filePath).toBe('/shows/hamlet/Door Slam.wav')
    expect(stored().name).toBe('Door Slam')
  })

  it('leaves a name somebody typed alone when a file is chosen', async () => {
    engine.pickFile.mockResolvedValue('/shows/hamlet/Door Slam.wav')
    await show(audioCue({ name: 'Act 2 opener' }))

    await press(word(on.container, 'choose a file'))

    expect(stored().name).toBe('Act 2 opener')
  })

  it('changes nothing when the choosing is called off', async () => {
    engine.pickFile.mockResolvedValue(null)
    const cue = audioCue({ name: 'Audio Cue' })
    await show(cue)

    await press(word(on.container, 'choose a file'))

    expect(stored()).toBe(cue)
  })

  it('records the length the engine reports for a chosen file', async () => {
    await show(audioCue())
    await press(word(on.container, 'choose a file'))

    expect(engine.prepare).toHaveBeenCalledWith('a1', '/shows/walk-in.wav')
    expect(stored()).toMatchObject({ filePath: '/shows/walk-in.wav', duration: 4000 })
  })

  it('keeps the file chosen when the engine cannot read it', async () => {
    engine.prepare.mockRejectedValue(new Error('not an audio file'))
    await show(audioCue())

    await press(word(on.container, 'choose a file'))

    // The file is still chosen; only its length is unknown.
    expect(stored()).toMatchObject({ filePath: '/shows/walk-in.wav', duration: 0 })
  })

  it('says the file by its name, and keeps its whole path a hover away', async () => {
    await show(audioCue({ filePath: '/Users/sam/Shows/Quixote/audio/walk-in.wav' }))

    expect(said()).toBe('Play walk-in.wav at 100%, once. Then wait for GO.')
    expect(word(on.container, 'walk-in.wav').title).toBe('/Users/sam/Shows/Quixote/audio/walk-in.wav')
  })

  it('reads a Windows path the same way', async () => {
    await show(audioCue({ filePath: 'C:\\Shows\\Quixote\\walk-in.wav' }))

    expect(said()).toBe('Play walk-in.wav at 100%, once. Then wait for GO.')
    expect(word(on.container, 'walk-in.wav').title).toBe('C:\\Shows\\Quixote\\walk-in.wav')
  })

  // The engine's refusal carries a code; a file it could not read is the cue's own trouble
  // and is said on the cue, in the engine's words.
  it('says why the engine cannot play the file, on the cue', async () => {
    engine.prepare.mockRejectedValue(Object.assign(new Error('file not found'), { code: 'decode' }))
    await show(audioCue({ filePath: '/shows/gone.wav' }))

    expect(sentences(on.container)).toContain('This file cannot be played: file not found')
  })

  it('does not blame the file for an engine that is not answering', async () => {
    engine.prepare.mockRejectedValue(Object.assign(new Error('audio engine is not running'), { code: 'engine' }))
    await show(audioCue({ filePath: '/shows/walk-in.wav' }))

    expect(on.container.textContent).not.toContain('cannot be played')
  })

  it('says nothing about a file the engine read', async () => {
    await show(audioCue({ filePath: '/shows/walk-in.wav' }))

    expect(on.container.textContent).not.toContain('cannot be played')
  })

  // ── What is heard as it is changed ──

  it('puts speed and loudness back through the runner, not just the store', async () => {
    await show(audioCue({ filePath: '/shows/walk-in.wav', playbackRate: 2, trim: 0.4 }))
    const setLiveParameter = vi.spyOn(cueEngine, 'setLiveParameter')
    expect(sentence(on.container, 'Plays at')).toBe('Plays at 2× speed, which makes it higher too.')
    expect(sentence(on.container, 'The file is')).toBe('The file is turned down to 40%.')

    await press(button(on.container, 'Back to normal speed'))
    await press(button(on.container, 'Leave the file as loud as it is'))

    expect(stored()).toMatchObject({ playbackRate: 1, trim: 1 })
    expect(setLiveParameter).toHaveBeenCalledWith('a1', 'rate', 1)
    expect(setLiveParameter).toHaveBeenCalledWith('a1', 'trim', 1)
    // Back as a new cue has them, they are no longer said.
    expect(on.container.textContent).not.toContain('Plays at')
    expect(on.container.textContent).not.toContain('The file is')
  })

  it('puts level and place back through the runner', async () => {
    await show(audioCue({ filePath: '/shows/walk-in.wav', volume: 0.2, pan: -0.7 }))
    const setLiveParameter = vi.spyOn(cueEngine, 'setLiveParameter')
    expect(sentence(on.container, 'Sits')).toBe('Sits 70% to the left.')

    await press(word(on.container, '20%'))
    await press(button(on.container, 'Full'))
    await press(button(on.container, 'Back to the middle'))

    expect(stored()).toMatchObject({ volume: 1, pan: 0 })
    expect(setLiveParameter).toHaveBeenCalledWith('a1', 'volume', 1)
    expect(setLiveParameter).toHaveBeenCalledWith('a1', 'pan', 0)
  })

  it('tells the runner each move of a level, so a playing cue is heard as it is set', async () => {
    await show(audioCue({ filePath: '/shows/walk-in.wav' }))
    const setLiveParameter = vi.spyOn(cueEngine, 'setLiveParameter')

    await press(word(on.container, '100%'))
    await slide(0.5)
    expect(stored().volume).toBe(0.5)
    expect(setLiveParameter).toHaveBeenCalledWith('a1', 'volume', 0.5)

    await add('Speed')
    await slide(1.5)
    expect(stored().playbackRate).toBe(1.5)
    expect(setLiveParameter).toHaveBeenCalledWith('a1', 'rate', 1.5)
  })

  // ── The part of the file that plays ──

  it('says nothing of where it starts and ends until that is changed, and can be put back', async () => {
    await show(audioCue({ filePath: '/shows/walk-in.wav', duration: 4000 }))
    expect(on.container.textContent).not.toContain('Starts')
    expect(has(on.container, 'Play all of it')).toBe(false)

    useStore.getState().updateCue('a1', { startTime: 1500, endTime: 3000 })
    await on.show(<Panel />)
    expect(sentence(on.container, 'Starts')).toBe('Starts 0:01.5 in and ends at 0:03.0.')

    await press(button(on.container, 'Play all of it'))
    expect(stored()).toMatchObject({ startTime: 0, endTime: null })
    expect(on.container.textContent).not.toContain('Starts')
  })

  // The silence line reads the measurement rather than the file, so what it says differs by
  // which of the two the cue has: a measured cue, one still waiting on the scan, and one
  // whose scan will never answer.
  describe('the silence at its ends', () => {
    const skips = (): string => sentence(on.container, 'the silence at its ends')

    it('says what comes off each end of the file', async () => {
      await show(audioCue({
        filePath: '/shows/walk-in.wav', trimSilence: true,
        soundRegion: { startMs: 2000, endMs: 8000, durationMs: 11000, silent: false }
      }))

      expect(skips()).toBe('Skips the silence at its ends: 2.0s at the start and 3.0s at the end.')
    })

    it('names the end that carries silence, and says so when neither does', async () => {
      await show(audioCue({
        filePath: '/shows/walk-in.wav', trimSilence: true,
        soundRegion: { startMs: 0, endMs: 8000, durationMs: 11000, silent: false }
      }))
      expect(skips()).toBe('Skips the silence at its ends: 3.0s at the end.')

      useStore.getState().updateCue('a1', { soundRegion: { startMs: 0, endMs: 11000, durationMs: 11000, silent: false } })
      await on.show(<Panel />)
      expect(skips()).toBe('Skips the silence at its ends, and finds none.')
    })

    it('says when the part that plays sits inside the silence rather than the sound', async () => {
      // The amounts are zero here for the opposite reason to the case above: there is
      // silence, and the part the operator set is entirely inside it. Saying it finds none
      // would be the line misreading its own measurement.
      await show(audioCue({
        filePath: '/shows/walk-in.wav', trimSilence: true, startTime: 0, endTime: 1000,
        soundRegion: { startMs: 2000, endMs: 8000, durationMs: 11000, silent: false }
      }))

      expect(skips()).toBe('Skips the silence at its ends, but the part it plays is all silence.')
    })

    it('says the whole file plays when nothing in it is loud enough to be sound', async () => {
      await show(audioCue({
        filePath: '/shows/walk-in.wav', trimSilence: true,
        soundRegion: { startMs: 0, endMs: 11000, durationMs: 11000, silent: true }
      }))

      expect(skips()).toBe('Skips the silence at its ends, but this file is silent all through, so all of it plays.')
    })

    it('says it is waiting until the file has been measured', async () => {
      await show(audioCue({ filePath: '/shows/walk-in.wav', trimSilence: true }))

      expect(skips()).toBe('Skips the silence at its ends, once it has been measured.')
    })

    it('says a file could not be read to measure it', async () => {
      useStore.setState({ silenceFailures: { a1: '/shows/broken.wav' } })
      await show(audioCue({ filePath: '/shows/broken.wav', trimSilence: true }))

      expect(skips()).toBe('Skips the silence at its ends, but the file could not be read to measure it.')
    })

    it('asks the question again after the cue is pointed at another file', async () => {
      useStore.setState({ silenceFailures: { a1: '/shows/broken.wav' } })
      await show(audioCue({ filePath: '/shows/walk-in.wav', trimSilence: true }))

      expect(skips()).toBe('Skips the silence at its ends, once it has been measured.')
    })

    it('says how much a measured file carries before it is asked to skip it, and skips it when asked', async () => {
      await show(audioCue({
        filePath: '/shows/walk-in.wav',
        soundRegion: { startMs: 2000, endMs: 8000, durationMs: 11000, silent: false }
      }))
      expect(on.container.textContent).not.toContain('the silence at its ends')

      await add('Skip 5.0s of silence')

      expect(stored().trimSilence).toBe(true)
      expect(skips()).toBe('Skips the silence at its ends: 2.0s at the start and 3.0s at the end.')
    })

    it('offers to skip silence on a file that has not been measured yet', async () => {
      await show(audioCue({ filePath: '/shows/walk-in.wav' }))
      await add('Skip silence at its ends')

      expect(stored()).toMatchObject({ trimSilence: true })
    })

    it('plays the silence again when the line is taken out', async () => {
      await show(audioCue({ filePath: '/shows/walk-in.wav', trimSilence: true }))
      await press(button(on.container, 'Play the silence too'))

      expect(stored().trimSilence).toBe(false)
      expect(on.container.textContent).not.toContain('the silence at its ends')
    })
  })

  // ── Where it comes out ──

  describe('where it comes out', () => {
    const goes = (): string => sentence(on.container, 'Goes to')
    const points = (): AudioCue['outputs'] => stored().outputs

    it('goes straight through unless it is said otherwise, and says nothing about it', async () => {
      await show(audioCue({ filePath: '/shows/walk-in.wav' }))

      expect(points()).toBeNull()
      expect(on.container.textContent).not.toContain('Goes to')
      expect(on.container.querySelector('.rd-csd-grid')).toBeNull()
    })

    it('starts a grid as what straight through already does, from the file’s channels', async () => {
      await show(audioCue({ filePath: '/shows/walk-in.wav' }))
      await add('Where it comes out')
      await press(button(on.container, 'through the grid below'))

      expect(points()).toEqual([
        { inputChannel: 0, outputChannel: 0, gain: 1 },
        { inputChannel: 1, outputChannel: 1, gain: 1 },
        { inputChannel: 2, outputChannel: 2, gain: 1 },
        { inputChannel: 3, outputChannel: 3, gain: 1 }
      ])
      expect(goes()).toBe('Goes to the main output through the grid below.')
      // The file has four channels: four rows, named as the file numbers them.
      expect([...on.container.querySelectorAll('.rd-csd-grid tbody th')].map(plain)).toEqual(['1', '2', '3', '4'])
    })

    it('offers every real device channel as an output', async () => {
      await show(audioCue({ filePath: '/shows/walk-in.wav', outputs: [{ inputChannel: 0, outputChannel: 0, gain: 1 }] }))

      expect(on.container.querySelectorAll('.rd-csd-grid thead th')).toHaveLength(8)
    })

    it('joins and parts crosspoints on the cue', async () => {
      await show(audioCue({ filePath: '/shows/walk-in.wav', outputs: [{ inputChannel: 0, outputChannel: 0, gain: 1 }] }))

      await press(button(on.container, '2 to output 6'))
      expect(points()).toEqual([
        { inputChannel: 0, outputChannel: 0, gain: 1 },
        { inputChannel: 1, outputChannel: 5, gain: 1 }
      ])

      await press(button(on.container, 'Part 2 from output 6'))
      expect(points()).toEqual([{ inputChannel: 0, outputChannel: 0, gain: 1 }])
    })

    it('keeps silent and straight through distinct: an empty list is on purpose', async () => {
      await show(audioCue({ filePath: '/shows/walk-in.wav' }))
      await add('Where it comes out')

      await press(button(on.container, 'but is kept silent'))
      expect(points()).toEqual([])
      expect(goes()).toBe('Goes to the main output but is kept silent.')

      await press(word(on.container, 'but is kept silent'))
      await press(button(on.container, 'straight through'))
      expect(points()).toBeNull()
    })

    it('tells the runner when the routing of a playing cue changes', async () => {
      await show(audioCue({ filePath: '/shows/walk-in.wav' }))
      const setLiveRouting = vi.spyOn(cueEngine, 'setLiveRouting')
      await add('Where it comes out')

      await press(button(on.container, 'through the grid below'))
      expect(setLiveRouting).toHaveBeenCalledWith('a1')

      setLiveRouting.mockClear()
      await press(button(on.container, '1 to output 2'))
      expect(setLiveRouting).toHaveBeenCalledWith('a1')
    })

    it('begins on where the sound goes when the show has outputs with a name', async () => {
      useStore.setState({ audioSettings: { outputDeviceId: 'default', outputPatches: [{ id: 'fold', name: 'Foldback', deviceId: '', channels: [2, 3], gainDb: 0, muted: false }] } })
      await show(audioCue({ filePath: '/shows/walk-in.wav' }))
      await add('Where it comes out')

      // The choice says the name and the sockets it stands for.
      await press(button(on.container, 'Foldback 3–4'))

      expect(stored().outputPatchId).toBe('fold')
      expect(goes()).toBe('Goes to Foldback straight through.')
    })

    // The line has two words, and a press on one closes the other first. A line that lasted
    // only as long as a word was open went from under that press: in a show with named outputs
    // a cue could be given a grid or an output, whichever its line opened on, and never the other.
    it('stays while one of its words is left for the other', async () => {
      useStore.setState({ audioSettings: { outputDeviceId: 'default', outputPatches: [{ id: 'fold', name: 'Foldback', deviceId: '', channels: [2, 3], gainDb: 0, muted: false }] } })
      await show(audioCue({ filePath: '/shows/walk-in.wav' }))
      await add('Where it comes out')

      // The outputs are what is open; the way through is pressed instead.
      await press(word(on.container, 'straight through'))
      await press(button(on.container, 'but is kept silent'))

      expect(points()).toEqual([])
      expect(stored().outputPatchId ?? null).toBeNull()
      expect(goes()).toBe('Goes to the main output but is kept silent.')
    })

    it('goes again when it was asked for, nothing was set, and something else is pressed', async () => {
      await show(audioCue({ filePath: '/shows/walk-in.wav' }))
      await add('Where it comes out')

      // Its open word pressed shut: the line is still being worked on.
      await press(word(on.container, 'straight through'))
      expect(goes()).toBe('Goes to the main output straight through.')

      await press(document.body)
      expect(on.container.textContent).not.toContain('Goes to')
      expect(points()).toBeNull()
    })

    it('goes at once when its cross is pressed', async () => {
      await show(audioCue({ filePath: '/shows/walk-in.wav' }))
      await add('Where it comes out')
      await press(button(on.container, 'but is kept silent'))

      await press(button(on.container, 'Back to the main output, straight through'))

      expect(points()).toBeNull()
      expect(on.container.textContent).not.toContain('Goes to')
    })

    it('goes back to the main output, straight through, when the line is taken out', async () => {
      await show(audioCue({ filePath: '/shows/walk-in.wav', outputs: [{ inputChannel: 0, outputChannel: 3, gain: 0.5 }] }))
      const setLiveRouting = vi.spyOn(cueEngine, 'setLiveRouting')

      await press(button(on.container, 'Back to the main output, straight through'))

      expect(points()).toBeNull()
      expect(setLiveRouting).toHaveBeenCalledWith('a1')
      expect(on.container.querySelector('.rd-csd-grid')).toBeNull()
    })
  })

  // ── A live input given a length ──

  describe('a live input', () => {
    const input = (patch: Partial<InputCue> = {}): InputCue => ({ ...(createCue('input') as InputCue), id: 'i1', number: '1', name: 'Band', ...patch })
    const kept = (): InputCue => useStore.getState().cues[0] as InputCue

    beforeEach(() => { engine.inputs.mockResolvedValue([]) })

    it('runs until it is stopped, and is given a length as a clause of its sentence', async () => {
      useStore.setState({ cues: [input()], selectedId: 'i1', selectedIds: ['i1'] })
      await on.show(<Panel />)
      expect(said()).toBe('Open the usual input channel 1 at 100%. Then wait for GO.')

      await press(on.container.querySelector<HTMLElement>('.rd-sentence .rd-tok-add')!)
      await press(button(on.container, 'A length'))
      await type(field(on.container), '30')

      expect(kept().duration).toBe(30_000)
      expect(said()).toBe('Open the usual input channel 1 at 100% for 30s. Then wait for GO.')
    })

    it('fades out as its length ends, where one without a length fades out when it is stopped', async () => {
      useStore.setState({ cues: [input({ fadeOutDuration: 1000 })], selectedId: 'i1', selectedIds: ['i1'] })
      await on.show(<Panel />)
      expect(said()).toBe('Open the usual input channel 1 at 100%, fading out over 1s when it is stopped. Then wait for GO.')
      act(() => useStore.getState().updateCue('i1', { duration: 8000 }))
      expect(said()).toBe('Open the usual input channel 1 at 100% for 8s, fading out over 1s as it ends. Then wait for GO.')
    })

    it('says why its chooser has no inputs when the computer refused to list them, and keeps the usual input', async () => {
      // As the window's engine client hands on a refusal: an Error carrying the engine's code (#84, #90).
      engine.inputs.mockRejectedValue(Object.assign(
        new Error("this computer's audio system failed while listing its inputs; the show's sound was not touched"),
        { name: 'AudioEngineError', code: 'device' }
      ))
      useStore.setState({ cues: [input({ device: 'hw:1' })], selectedId: 'i1', selectedIds: ['i1'] })
      await on.show(<Panel />)
      await press(word(on.container, 'hw:1, which is not plugged in'))

      const chooser = on.container.querySelector('.rd-tok-pop .rd-csd-pick')!
      expect(plain(chooser.querySelector('.rd-csd-refused')!))
        .toBe("This computer's audio system failed while listing its inputs; the show's sound was not touched")
      await press(button(chooser, 'the usual input'))
      expect(kept().device).toBe('')
    })

    it('says nothing in its chooser when the list came, even an empty one', async () => {
      useStore.setState({ cues: [input()], selectedId: 'i1', selectedIds: ['i1'] })
      await on.show(<Panel />)
      await press(word(on.container, 'the usual input'))
      expect(on.container.querySelector('.rd-tok-pop .rd-csd-pick')).not.toBeNull()
      expect(on.container.querySelector('.rd-csd-refused')).toBeNull()
    })

    it('says a length it already has, and runs on again once the length is emptied to nothing', async () => {
      useStore.setState({ cues: [input({ duration: 12_000 })], selectedId: 'i1', selectedIds: ['i1'] })
      await on.show(<Panel />)
      expect(said()).toBe('Open the usual input channel 1 at 100% for 12s. Then wait for GO.')

      await press(word(on.container, '12s'))
      await type(field(on.container), '0')
      expect(kept().duration).toBe(0)
      await press(on.container.querySelector<HTMLElement>('.rd-sentence')!)
      expect(said()).toBe('Open the usual input channel 1 at 100%. Then wait for GO.')
    })
  })

  // ── Releasing a loop ──

  describe('a release', () => {
    const film = (loopCount: number): VideoCue => ({ ...(createCue('video') as unknown as VideoCue), id: 'v1', number: '1', name: 'Rain film', filePath: '/shows/rain.mp4', loopCount })
    const release = (patch: Partial<DevampCue> = {}): DevampCue => ({ ...(createCue('devamp') as DevampCue), id: 'd1', number: '2', name: 'Out', targetCueId: '', ...patch })
    const kept = (): DevampCue => useStore.getState().cues.find(entry => entry.id === 'd1') as DevampCue
    async function showAll(cues: Cue[]): Promise<void> {
      useStore.setState({ cues, selectedId: 'd1', selectedIds: ['d1'] })
      await on.show(<Panel />)
    }

    it('can aim at a looping video, which plays on when let go of, picture and sound together', async () => {
      await showAll([audioCue({ filePath: '/shows/walk-in.wav', loopCount: -1 }), film(-1) as unknown as Cue, release({ devampMode: 'stop' })])
      await press(word(on.container, 'choose a cue'))
      expect(offeredNames()).toEqual(['Rain film', 'Walk-in Music'])

      await press(button(on.container, '1Rain film'))
      expect(kept().targetCueId).toBe('v1')
      // A sound can be stopped as its loop ends; the picture would play on, so a video is not offered that.
      expect(kept().devampMode).toBeUndefined()
      expect(said()).toBe('Release Rain film from its loop and let it play on. Then wait for GO.')
      expect(() => word(on.container, 'let it play on')).toThrow()
    })

    it('says when the video it aims at does not loop, as it does for a sound', async () => {
      await showAll([film(0) as unknown as Cue, release({ targetCueId: 'v1' })])
      expect(sentences(on.container)[1]).toBe('Rain film does not loop, so there is nothing to release yet. Open it')
      act(() => useStore.getState().updateCue('v1', { loopCount: -1 } as Partial<Cue>))
      expect(sentences(on.container)).toHaveLength(1)
    })
  })

  // ── One cue's page is not the next cue's ──

  it('folds what the cue could also do away again when another cue is chosen', async () => {
    const first = audioCue({ filePath: '/shows/walk-in.wav' })
    const second = audioCue({ id: 'a2', number: '2', filePath: '/shows/storm.wav' })
    useStore.setState({ cues: [first, second], selectedId: 'a1', selectedIds: ['a1'] })
    await on.show(<Panel />)

    await press(button(on.container, 'More it can do'))
    expect(has(on.container, 'Speed')).toBe(true)

    useStore.getState().select('a2')
    await on.show(<Panel />)

    expect(has(on.container, 'Speed')).toBe(false)
    expect(has(on.container, 'More it can do')).toBe(true)
  })
})
