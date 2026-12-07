// What the waveform knows about its file and which part of it is in view. The window is
// stepped closer along a fixed ladder with the time under the hand held still, it never leaves
// the file, the engine is asked about what is on screen once the window has come to rest, one
// file's shape is never drawn for another, and a cut is moved to the zero crossing beside it.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { AudioWaveform } from '../../../../shared/audio'
import { createCue } from '../../utils/cueDefaults'
import { PEAK_BUCKETS } from '../../utils/waveform'
import { useStore } from '../../store'
import { useWaveFile, ZOOM_LEVELS, type WaveFile } from './sound-wave-file'

const FILE = 'C:\\show\\rain.wav'
const MINUTE = 60_000

const waveform = vi.mocked(window.cuerunner.audio.waveform)
const onsets = vi.mocked(window.cuerunner.audio.onsets)

/** What the engine answers for a file of this length: the window asked for, or the whole of it. */
function fileOf(durationMs: number, sampleRate = 48_000): void {
  waveform.mockImplementation(async (filePath, points, region) => ({
    filePath, buckets: points, values: new Array(points * 2).fill(0), durationMs, sampleRate, channels: 2, truncated: false,
    startMs: region?.startMs ?? 0, endMs: region?.endMs ?? durationMs, sampled: false
  }))
  onsets.mockImplementation(async (filePath, _sensitivity, _most, region) => ({
    filePath, onsetsMs: [region?.startMs ?? 0, (region?.startMs ?? 0) + 500], durationMs, sampleRate, channels: 2, truncated: false,
    startMs: region?.startMs ?? 0, endMs: region?.endMs ?? durationMs
  }))
}

describe('the waveform’s file and its window', () => {
  let container: HTMLDivElement
  let root: Root
  let wave: WaveFile

  function Probe({ cueId, filePath, cueMs }: { cueId: string; filePath: string; cueMs: number }) {
    wave = useWaveFile(cueId, filePath, cueMs)
    return null
  }
  const draw = (filePath = FILE, cueMs = 0, cueId = 'cue'): void => act(() => { root.render(<Probe cueId={cueId} filePath={filePath} cueMs={cueMs} />) })
  /** Lets the window rest long enough for the engine to be asked, and for it to answer. */
  const settle = async (ms = 200): Promise<void> => { await act(async () => { await vi.advanceTimersByTimeAsync(ms) }) }
  /** A file of this length, read and on screen. */
  async function opened(durationMs: number, sampleRate?: number): Promise<void> {
    fileOf(durationMs, sampleRate)
    draw()
    await settle()
    waveform.mockClear()
    onsets.mockClear()
  }
  const zoom = (step: number, keepMs: number): boolean => { let moved = false; act(() => { moved = wave.zoomBy(step, keepMs) }); return moved }
  const windowNow = (): [number, number] => [wave.viewFromMs, wave.spanMs]

  beforeEach(() => {
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
    vi.useFakeTimers()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    waveform.mockReset()
    onsets.mockReset()
    useStore.setState({ cues: [] })
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.useRealTimers()
  })

  describe('the zoom ladder', () => {
    it('opens on the whole file, with a step closer to take and none further out', async () => {
      await opened(MINUTE)
      expect(wave.zoom).toBe(1)
      expect(windowNow()).toEqual([0, MINUTE])
      expect(wave.canZoomIn).toBe(true)
      expect(wave.canZoomOut).toBe(false)
      expect(zoom(-1, 0)).toBe(false)
    })

    it('steps closer one rung at a time, to thirty-two times and no further', async () => {
      await opened(MINUTE)
      const climbed: number[] = []
      while (zoom(1, 30_000)) climbed.push(wave.zoom)
      expect(climbed).toEqual(ZOOM_LEVELS.slice(1))
      expect(climbed).toEqual([2, 4, 8, 16, 32])
      expect(wave.canZoomIn).toBe(false)
      expect(wave.canZoomOut).toBe(true)
      expect(wave.spanMs).toBe(MINUTE / 32)
    })

    it('keeps the time under the hand where it is on screen', async () => {
      await opened(MINUTE)
      zoom(1, 30_000)
      expect(windowNow()).toEqual([15_000, 30_000])
      // A sixth of the way across the window, before and after.
      const before = (20_000 - wave.viewFromMs) / wave.spanMs
      zoom(1, 20_000)
      expect(windowNow()).toEqual([17_500, 15_000])
      expect((20_000 - wave.viewFromMs) / wave.spanMs).toBeCloseTo(before, 10)
      zoom(-1, 20_000)
      expect((20_000 - wave.viewFromMs) / wave.spanMs).toBeCloseTo(before, 10)
    })

    it('holds the window inside the file when the hand is at either end', async () => {
      await opened(MINUTE)
      zoom(1, MINUTE)
      expect(windowNow()).toEqual([30_000, 30_000])
      zoom(1, MINUTE + 5000)
      expect(wave.viewFromMs + wave.spanMs).toBe(MINUTE)
      zoom(-1, 0); zoom(-1, 0)
      zoom(1, -5000)
      expect(wave.viewFromMs).toBe(0)
    })

    it('comes back out to the whole file', async () => {
      await opened(MINUTE)
      zoom(1, 50_000); zoom(1, 50_000)
      zoom(-1, 50_000); zoom(-1, 50_000)
      expect(wave.zoom).toBe(1)
      expect(windowNow()).toEqual([0, MINUTE])
    })

    it('does not step at all before the file has a length', () => {
      waveform.mockReturnValue(new Promise(() => {}))
      onsets.mockReturnValue(new Promise(() => {}))
      draw(FILE, 0)
      expect(wave.total).toBe(0)
      expect(zoom(1, 0)).toBe(false)
      expect(wave.canZoomIn).toBe(false)
    })
  })

  describe('moving along the file', () => {
    it('moves the window, and stops it at either end of the file', async () => {
      await opened(MINUTE)
      zoom(1, 0); zoom(1, 0)
      expect(windowNow()).toEqual([0, 15_000])
      act(() => wave.panTo(20_000))
      expect(wave.viewFromMs).toBe(20_000)
      act(() => wave.panBy(2500))
      expect(wave.viewFromMs).toBe(22_500)
      act(() => wave.panBy(-1000))
      expect(wave.viewFromMs).toBe(21_500)
      act(() => wave.panTo(59_000))
      expect(wave.viewFromMs).toBe(45_000)
      act(() => wave.panBy(-MINUTE * 2))
      expect(wave.viewFromMs).toBe(0)
    })

    it('has nowhere to move while the whole file is in view', async () => {
      await opened(MINUTE)
      act(() => wave.panTo(20_000))
      act(() => wave.panBy(5000))
      expect(windowNow()).toEqual([0, MINUTE])
    })
  })

  describe('what the engine is asked', () => {
    it('asks for the whole file’s shape and its onsets at once, as the file opens', async () => {
      fileOf(MINUTE)
      draw()
      await settle(0)
      expect(waveform).toHaveBeenCalledTimes(1)
      expect(waveform).toHaveBeenCalledWith(FILE, PEAK_BUCKETS, undefined)
      expect(onsets).toHaveBeenCalledWith(FILE, 1, 2000, undefined)
      expect(wave.peaks).not.toBeNull()
      expect(wave.whole).toBe(wave.peaks)
      expect(wave.onsets).toEqual([0, 500])
      expect(wave.loading).toBe(false)
    })

    it('asks nothing of a cue with no file', async () => {
      fileOf(MINUTE)
      draw('', 4000)
      await settle()
      expect(waveform).not.toHaveBeenCalled()
      expect(onsets).not.toHaveBeenCalled()
      expect(wave.peaks).toBeNull()
      expect(wave.total).toBe(4000)
    })

    it('asks about the window on screen once it has come to rest, and gets a sharper shape of it', async () => {
      await opened(MINUTE)
      zoom(1, 30_000)
      await settle(100)
      expect(waveform).not.toHaveBeenCalled()
      await settle(50)
      expect(waveform).toHaveBeenCalledTimes(1)
      expect(waveform).toHaveBeenCalledWith(FILE, PEAK_BUCKETS, { startMs: 15_000, endMs: 45_000 })
      expect(onsets).toHaveBeenCalledWith(FILE, 1, 2000, { startMs: 15_000, endMs: 45_000 })
      expect(wave.peaks).toMatchObject({ from: 0.25, to: 0.75 })
    })

    it('asks once for a window dragged across the file, where it stops', async () => {
      await opened(MINUTE)
      zoom(1, 0); zoom(1, 0)
      for (const ms of [1000, 2000, 3000, 4000, 5000]) {
        act(() => wave.panTo(ms))
        await settle(30)
      }
      expect(waveform).not.toHaveBeenCalled()
      await settle()
      expect(waveform).toHaveBeenCalledTimes(1)
      expect(waveform).toHaveBeenCalledWith(FILE, PEAK_BUCKETS, { startMs: 5000, endMs: 20_000 })
    })

    it('keeps the whole file’s shape under the window, so a move never draws a blank', async () => {
      await opened(MINUTE)
      const whole = wave.whole
      zoom(1, 30_000)
      await settle()
      expect(wave.whole).toBe(whole)
      expect(wave.peaks).not.toBe(whole)
    })

    it('does not ask for the hits in a window longer than two minutes, where one is a fraction of a pixel', async () => {
      await opened(10 * MINUTE)
      zoom(1, 0)
      await settle()
      expect(waveform).toHaveBeenCalledTimes(1)
      expect(onsets).not.toHaveBeenCalled()
      expect(wave.onsets).toEqual([])

      zoom(1, 0); zoom(1, 0)
      await settle()
      expect(onsets).toHaveBeenCalledTimes(1)
      expect(onsets).toHaveBeenCalledWith(FILE, 1, 2000, { startMs: 0, endMs: 75_000 })
      expect(wave.onsets).toEqual([0, 500])
    })

    it('shows no hits when the engine cannot find them', async () => {
      fileOf(MINUTE)
      onsets.mockRejectedValue(new Error('no onsets'))
      draw()
      await settle()
      expect(wave.onsets).toEqual([])
      expect(wave.peaks).not.toBeNull()
    })
  })

  describe('the file’s length', () => {
    it('is the cue’s own until the engine has measured the file, then the engine’s', async () => {
      waveform.mockReturnValue(new Promise(() => {}))
      onsets.mockReturnValue(new Promise(() => {}))
      draw(FILE, 4000)
      await settle()
      expect(wave.total).toBe(4000)
      expect(wave.loading).toBe(true)

      act(() => root.unmount())
      root = createRoot(container)
      fileOf(61_234.4)
      draw(FILE, 4000)
      await settle()
      expect(wave.total).toBe(61_234.4)
    })

    it('is written back to the cue, to the millisecond, without touching anything else of it', async () => {
      const cue = { ...createCue('audio', '1'), id: 'cue', filePath: FILE, duration: 0 }
      useStore.setState({ cues: [cue], isDirty: false })
      fileOf(61_234.4)
      draw(FILE, 0)
      await settle()
      expect(useStore.getState().cues[0]).toEqual({ ...cue, duration: 61_234 })
      // A measurement, not an edit: the show is no more unsaved than it was.
      expect(useStore.getState().isDirty).toBe(false)
    })
  })

  describe('one file’s readings are never another’s', () => {
    it('drops the last file’s shape, length and hits the moment the cue names another', async () => {
      await opened(MINUTE)
      expect(wave.peaks).not.toBeNull()
      waveform.mockReturnValue(new Promise(() => {}))
      onsets.mockReturnValue(new Promise(() => {}))
      draw('C:\\show\\thunder.wav', 9000)
      expect(wave.peaks).toBeNull()
      expect(wave.whole).toBeNull()
      expect(wave.onsets).toEqual([])
      expect(wave.total).toBe(9000)
    })

    it('ignores an answer that arrives for the file before', async () => {
      let answerRain: (data: AudioWaveform) => void = () => {}
      waveform.mockImplementationOnce(() => new Promise(resolve => { answerRain = resolve }))
      onsets.mockResolvedValue({ filePath: FILE, onsetsMs: [], durationMs: 0, sampleRate: 48_000, channels: 2, truncated: false, startMs: 0, endMs: 0 })
      draw(FILE, 0)
      await settle()
      waveform.mockReturnValue(new Promise(() => {}))
      draw('C:\\show\\thunder.wav', 9000)
      await settle()
      await act(async () => {
        answerRain({ filePath: FILE, buckets: 2, values: [0, 0, 0, 0], durationMs: MINUTE, sampleRate: 48_000, channels: 2, truncated: false, startMs: 0, endMs: MINUTE, sampled: false })
        await Promise.resolve()
      })
      expect(wave.peaks).toBeNull()
      expect(wave.total).toBe(9000)
    })

    it('draws nothing for a file the engine cannot read: never the last file’s shape', async () => {
      await opened(MINUTE)
      waveform.mockRejectedValue(new Error('unreadable'))
      onsets.mockRejectedValue(new Error('unreadable'))
      draw('C:\\show\\broken.wav', 0)
      await settle()
      expect(wave.peaks).toBeNull()
      expect(wave.whole).toBeNull()
      expect(wave.loading).toBe(false)
    })
  })

  describe('refining a cut to a zero crossing', () => {
    // At 1 kHz a sample is exactly a millisecond, which keeps the sums readable.
    const RATE = 1000
    /** The engine's answer for the few samples either side of a cut: one bucket a sample. */
    function samples(values: number[], more: Partial<AudioWaveform> = {}): void {
      waveform.mockImplementation(async (filePath, points, region) => ({
        filePath, buckets: points, values: values.flatMap(value => [value, value]), durationMs: MINUTE, sampleRate: RATE, channels: 1,
        truncated: false, startMs: region?.startMs ?? 0, endMs: region?.endMs ?? MINUTE, sampled: false, ...more
      }))
    }
    const refine = async (ms: number): Promise<number> => {
      let at = Number.NaN
      await act(async () => { at = await wave.refine(ms) })
      return at
    }

    it('asks for the samples four milliseconds either side of the cut, one bucket to a sample', async () => {
      await opened(MINUTE, RATE)
      samples([1, 1, 1, 1, 1, 1, 1, 1])
      await refine(1000)
      expect(waveform).toHaveBeenCalledWith(FILE, 8, { startMs: 996.25, endMs: 1004.25 })
    })

    it('moves the cut to the crossing beside it', async () => {
      await opened(MINUTE, RATE)
      // Samples at 996.25, 997.25 …: the sign turns between the fourth and the fifth.
      samples([0.8, 0.6, 0.4, 0.2, -0.2, -0.4, -0.6, -0.8])
      expect(await refine(1000)).toBe(999.75)
    })

    it('takes the nearer of two crossings', async () => {
      await opened(MINUTE, RATE)
      samples([0.5, -0.5, -0.5, -0.5, -0.5, -0.5, 0.5, 0.5])
      // One at 996.75, one at 1001.75: the second is nearer a cut at 1000.
      expect(await refine(1000)).toBe(1001.75)
    })

    it('leaves the cut where it is when the sound does not cross zero near it', async () => {
      await opened(MINUTE, RATE)
      samples([0.8, 0.7, 0.6, 0.5, 0.5, 0.6, 0.7, 0.8])
      expect(await refine(1000)).toBe(1000)
    })

    it('reads only as far as the file goes, at its very start and its very end', async () => {
      await opened(MINUTE, RATE)
      samples([0.4, 0.2, -0.2, -0.4, -0.6])
      await refine(1)
      expect(waveform).toHaveBeenLastCalledWith(FILE, 5, { startMs: 0.25, endMs: 5.25 })
      await refine(MINUTE - 1)
      expect(waveform).toHaveBeenLastCalledWith(FILE, 5, { startMs: MINUTE - 5 + 0.25, endMs: MINUTE + 0.25 })
    })

    it('leaves the cut alone when the engine answers with anything but one reading a sample', async () => {
      await opened(MINUTE, RATE)
      samples([0.8, 0.6, 0.4, 0.2, -0.2, -0.4, -0.6, -0.8], { sampled: true })
      expect(await refine(1000)).toBe(1000)
      samples([0.8, 0.6, 0.4, 0.2, -0.2, -0.4, -0.6, -0.8], { buckets: 4 })
      expect(await refine(1000)).toBe(1000)
    })

    it('leaves the cut alone, and asks nothing, where the reach is under two samples', async () => {
      // A hundred samples a second: four milliseconds either side holds not one whole sample.
      await opened(MINUTE, 100)
      waveform.mockClear()
      expect(await refine(1000)).toBe(1000)
      expect(waveform).not.toHaveBeenCalled()
    })

    it('leaves the cut alone, and asks nothing, at a rate that would make the question thousands of readings', async () => {
      await opened(MINUTE, 1_000_000)
      waveform.mockClear()
      expect(await refine(1000)).toBe(1000)
      expect(waveform).not.toHaveBeenCalled()
    })

    it('leaves the cut alone when the engine cannot read the file', async () => {
      await opened(MINUTE, RATE)
      waveform.mockRejectedValue(new Error('gone'))
      expect(await refine(1000)).toBe(1000)
    })

    it('leaves the cut alone, and asks nothing, before the file’s rate is known or with no file', async () => {
      waveform.mockReturnValue(new Promise(() => {}))
      onsets.mockReturnValue(new Promise(() => {}))
      draw(FILE, 4000)
      await settle()
      waveform.mockClear()
      expect(await refine(1000)).toBe(1000)
      draw('', 4000)
      expect(await refine(1000)).toBe(1000)
      expect(waveform).not.toHaveBeenCalled()
    })

    it('keeps the refined time to a thousandth of a millisecond', async () => {
      await opened(MINUTE, 44_100)
      // 353 samples either side at 44.1 kHz is the 8 ms window; a crossing a third of the way between two samples.
      waveform.mockImplementation(async (filePath, points, region) => {
        const values = new Array(points * 2).fill(0.5)
        const turn = Math.floor(points / 2)
        for (let i = turn; i < points; i++) { values[i * 2] = -1; values[i * 2 + 1] = -1 }
        return { filePath, buckets: points, values, durationMs: MINUTE, sampleRate: 44_100, channels: 1, truncated: false, startMs: region!.startMs, endMs: region!.endMs, sampled: false }
      })
      const at = await refine(1000)
      expect(at).not.toBe(1000)
      expect(Math.abs(at - 1000)).toBeLessThanOrEqual(4)
      expect(Math.round(at * 1000) / 1000).toBe(at)
    })
  })
})
