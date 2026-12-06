import { useEffect, useRef, useState } from 'react'
import { useStore } from '../../store'
import { audioEngine } from '../../engine/audioEngineClient'
import { PEAK_BUCKETS, type WaveformPeaks } from '../../utils/waveform'
import { roundMarkerMs, zeroCrossingNear, ZERO_CROSSING_REACH_MS } from '../../utils/sliceMarkers'

// What the waveform knows about its file, asked of the engine: the shape of the part in view,
// where the notes and hits begin in it, and how long it is. And what part is in view: the
// whole file, or a window into it that is stepped closer and moved along.

/**
 * How much of the file is in view, as multiples of it: the whole file, then the steps closer
 * that a hand reaches for. The same ladder the classic view climbs, so a place found in one is
 * the same place in the other.
 */
export const ZOOM_LEVELS = [1, 2, 4, 8, 16, 32]

/** Past this window the onsets are not asked for: at that span a hit is a fraction of a pixel. */
const ONSET_WINDOW_MS = 120_000
const ONSET_CAP = 2000
/** One question per resting place: a pan drags the window across the file frame by frame. */
const WINDOW_DEBOUNCE_MS = 120

interface Read {
  /** The file these were read from, so another file's shape is never drawn for it. */
  path: string
  /** The shape of the window in view. */
  peaks: WaveformPeaks | null
  /** The shape of the whole file, kept under the window so a move never draws a blank. */
  whole: WaveformPeaks | null
  fileMs: number
  rate: number
}

const NOTHING: Read = { path: '', peaks: null, whole: null, fileMs: 0, rate: 0 }
const NO_ONSETS: number[] = []

export interface WaveFile {
  peaks: WaveformPeaks | null
  whole: WaveformPeaks | null
  /** Where the notes and hits begin in the window, file ms. */
  onsets: number[]
  loading: boolean
  /** The file's length in ms: the engine's, or the cue's own until that arrives. */
  total: number
  zoom: number
  /** The window in view: where it starts and how much of the file it holds, ms. */
  viewFromMs: number
  spanMs: number
  canZoomIn: boolean
  canZoomOut: boolean
  /** One step closer (1) or further (−1), keeping `keepMs` where it is on screen. False at an end of the ladder. */
  zoomBy: (step: number, keepMs: number) => boolean
  panBy: (ms: number) => void
  /** Moves the window so it starts at `ms`, held inside the file. */
  panTo: (ms: number) => void
  /** The zero crossing beside a file time, or the time itself when the file cannot say. */
  refine: (ms: number) => Promise<number>
}

export function useWaveFile(cueId: string, filePath: string, cueMs: number): WaveFile {
  const syncCueDuration = useStore(s => s.syncCueDuration)
  const [zoom, setZoom] = useState(ZOOM_LEVELS[0])
  const [viewStartMs, setViewStartMs] = useState(0)
  const [read, setRead] = useState<Read>(NOTHING)
  const [onsets, setOnsets] = useState<{ path: string; at: number[] }>({ path: '', at: [] })
  const [loading, setLoading] = useState(false)

  // A reading belongs to the file it was made from: the last file's shape and length do not
  // stand in for this one's while its own are on their way.
  const mine = read.path === filePath ? read : NOTHING
  const total = mine.fileMs > 0 ? mine.fileMs : cueMs
  // Clamped on the way out: a length that arrives after the first frame must not leave the
  // window pointing outside the file.
  const spanMs = zoom > 1 ? total / zoom : total
  const viewFromMs = Math.max(0, Math.min(viewStartMs, Math.max(0, total - spanMs)))

  const viewRef = useRef({ startMs: viewFromMs, spanMs, total })
  viewRef.current = { startMs: viewFromMs, spanMs, total }
  const readRef = useRef(mine)
  readRef.current = mine

  // The engine is asked about the window on screen and not about the file: the shape of what
  // is in view and, while the window is short enough that a hit is a place a hand can aim at,
  // the onsets inside it. A step closer asks its own question and gets a sharper answer.
  useEffect(() => {
    if (filePath === '') {
      setRead(NOTHING)
      setOnsets({ path: '', at: [] })
      return
    }
    let current = true
    setLoading(true)
    const timer = setTimeout(() => {
      const { startMs, spanMs: span, total: fileMs } = viewRef.current
      const region = span > 0 && span < fileMs ? { startMs, endMs: startMs + span } : undefined
      if (region === undefined || span <= ONSET_WINDOW_MS) {
        audioEngine.onsets(filePath, 1, ONSET_CAP, region)
          .then(result => { if (current) setOnsets({ path: filePath, at: result.onsetsMs }) })
          .catch(() => { if (current) setOnsets({ path: filePath, at: [] }) })
      } else {
        setOnsets({ path: filePath, at: [] })
      }
      audioEngine.waveform(filePath, PEAK_BUCKETS, region)
        .then(data => {
          if (!current) return
          const fileMs = data.durationMs
          const envelope: WaveformPeaks = {
            values: data.values,
            buckets: data.buckets,
            from: fileMs > 0 ? data.startMs / fileMs : 0,
            to: fileMs > 0 ? data.endMs / fileMs : 1,
            sampled: data.sampled
          }
          setRead(before => ({
            path: filePath,
            peaks: envelope,
            whole: region === undefined ? envelope : before.path === filePath ? before.whole : null,
            fileMs,
            rate: data.sampleRate
          }))
          if (fileMs > 0) syncCueDuration(cueId, Math.round(fileMs))
        })
        .catch(() => {
          // A file the engine cannot read leaves the drawing empty: never the last file's shape.
          if (current) setRead({ ...NOTHING, path: filePath })
        })
        .finally(() => { if (current) setLoading(false) })
    }, readRef.current.peaks === null ? 0 : WINDOW_DEBOUNCE_MS)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [filePath, cueId, zoom, viewStartMs, syncCueDuration])

  const zoomBy = (step: number, keepMs: number): boolean => {
    if (total <= 0 || spanMs <= 0) return false
    const at = ZOOM_LEVELS.indexOf(zoom)
    const next = ZOOM_LEVELS[Math.max(0, Math.min(at + step, ZOOM_LEVELS.length - 1))]
    if (next === zoom) return false
    // The time under the hand stays under it: zooming in on a place that then leaves the
    // window is the drawing losing the reader's place.
    const keepRel = Math.max(0, Math.min(1, (keepMs - viewFromMs) / spanMs))
    const nextSpan = next > 1 ? total / next : total
    setZoom(next)
    setViewStartMs(Math.max(0, Math.min(keepMs - keepRel * nextSpan, Math.max(0, total - nextSpan))))
    return true
  }

  const panTo = (ms: number): void => {
    if (total <= 0 || spanMs >= total) return
    setViewStartMs(Math.max(0, Math.min(ms, total - spanMs)))
  }
  const panBy = (ms: number): void => panTo(viewFromMs + ms)

  /**
   * The zero crossing nearest a cut, read from the file a few milliseconds either side of it
   * at one bucket a sample. A cut between two samples of opposite sign is a click in the
   * speakers; a move of a few milliseconds is not one anybody hears.
   */
  const refine = async (ms: number): Promise<number> => {
    const { rate, fileMs } = readRef.current
    if (filePath === '' || rate <= 0) return ms
    // Frame-aligned, so a bucket is exactly one sample.
    const first = Math.max(0, Math.round(((ms - ZERO_CROSSING_REACH_MS) * rate) / 1000))
    const last = Math.round((Math.min(fileMs, ms + ZERO_CROSSING_REACH_MS) * rate) / 1000)
    const buckets = last - first
    if (buckets < 2 || buckets > 4096) return ms
    try {
      const data = await audioEngine.waveform(filePath, buckets, {
        startMs: ((first + 0.25) * 1000) / rate,
        endMs: ((last + 0.25) * 1000) / rate
      })
      if (data.sampled || data.buckets !== buckets) return ms
      const at = zeroCrossingNear(data.values, data.buckets, data.startMs, data.endMs, ms)
      return at === null || Math.abs(at - ms) > ZERO_CROSSING_REACH_MS ? ms : roundMarkerMs(at)
    } catch {
      return ms
    }
  }

  return {
    peaks: mine.peaks,
    whole: mine.whole,
    onsets: onsets.path === filePath ? onsets.at : NO_ONSETS,
    loading,
    total,
    zoom,
    viewFromMs,
    spanMs,
    canZoomIn: total > 0 && zoom < ZOOM_LEVELS[ZOOM_LEVELS.length - 1],
    canZoomOut: zoom > ZOOM_LEVELS[0],
    zoomBy,
    panBy,
    panTo,
    refine
  }
}
