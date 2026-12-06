import { useEffect, useState } from 'react'
import { audioEngine } from '../engine/audioEngineClient'

// One reading per file and resolution for the life of the window: a running order asks for
// every sound in the show at once, and again on every edit.
const readings = new Map<string, Promise<number[]>>()

function read(filePath: string, bars: number): Promise<number[]> {
  const key = `${bars}:${filePath}`
  let reading = readings.get(key)
  if (reading === undefined) {
    reading = audioEngine.waveform(filePath, bars).then(data => {
      const heights: number[] = []
      for (let i = 0; i + 1 < data.values.length; i += 2) {
        heights.push(Math.min(1, Math.max(Math.abs(data.values[i]), Math.abs(data.values[i + 1]))))
      }
      return heights
    })
    reading.catch(() => readings.delete(key))
    readings.set(key, reading)
  }
  return reading
}

interface Props {
  filePath: string
  bars?: number
  /** 0–1: how much of it has played, drawn dimmer. */
  played?: number
  className?: string
}

/** A sound's shape, small: enough to tell a door slam from a bed of music at a glance. */
export function MiniWave({ filePath, bars = 56, played = 0, className }: Props) {
  const [heights, setHeights] = useState<number[] | null>(null)

  useEffect(() => {
    let current = true
    setHeights(null)
    if (filePath === '') return
    read(filePath, bars).then(next => { if (current) setHeights(next) }).catch(() => { if (current) setHeights(null) })
    return () => { current = false }
  }, [filePath, bars])

  const count = heights?.length ?? bars
  const peak = heights === null ? 1 : Math.max(0.05, ...heights)
  return (
    <svg
      className={className ? `rd-wave ${className}` : 'rd-wave'}
      viewBox={`0 0 ${count * 3} 24`}
      preserveAspectRatio="none"
      data-loaded={heights !== null}
      aria-hidden="true"
    >
      {Array.from({ length: count }, (_, i) => {
        const height = heights === null ? 2 : Math.max(1.5, (heights[i] / peak) * 22)
        return (
          <rect
            key={i}
            x={i * 3}
            y={12 - height / 2}
            width={1.8}
            height={height}
            rx={0.9}
            opacity={i / count < played ? 0.35 : 1}
          />
        )
      })}
    </svg>
  )
}
