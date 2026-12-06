import { useEffect, useState } from 'react'
import type { DmxMonitor } from '../../../shared/dmxWire'
import { lightingCommand } from '../engine/lighting'

/** How often the view reads the engine back: ten times a second, which a fader and a cell keep up with. */
export const MONITOR_POLL_MS = 100

/**
 * The engine's own account of the rig, read back while the view is open: what is going out,
 * what is heard, what the faders hold. Polled rather than pushed — the view is the only reader,
 * and a closed view costs nothing.
 */
export function useDmxMonitor(universes: readonly number[]): DmxMonitor | null {
  const [monitor, setMonitor] = useState<DmxMonitor | null>(null)
  const key = universes.join(',')
  useEffect(() => {
    let live = true
    let busy = false
    const read = (): void => {
      if (busy) return
      busy = true
      void lightingCommand('monitor', { universes: key === '' ? [] : key.split(',').map(Number) }).then(answer => {
        busy = false
        if (live && answer.ok) setMonitor(answer.result as DmxMonitor)
      })
    }
    read()
    const timer = window.setInterval(read, MONITOR_POLL_MS)
    return () => {
      live = false
      window.clearInterval(timer)
    }
  }, [key])
  return monitor
}
