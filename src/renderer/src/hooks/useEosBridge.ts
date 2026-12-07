import { useEffect, useRef } from 'react'
import { useStore } from '../store'
import { stableJson } from '../../../shared/showfile'
import { defaultEosSettings, type EosSettings } from '../../../shared/eos'
import { eosConfigure } from '../engine/eos'

/**
 * Keeps the main-process ETC Eos client configured to match `lighting.eos`.
 * Skips sending on initial mount when Eos is disabled so shows that never use Eos
 * emit no spurious IPC traffic, while disabling cleanly when switching away from an Eos show.
 */
export function useEosBridge(): void {
  const key = useStore(s => stableJson(s.lighting.eos ?? defaultEosSettings()))
  const configuredOnce = useRef(false)
  useEffect(() => {
    const config = JSON.parse(key) as EosSettings
    if (!configuredOnce.current && !config.enabled) return
    configuredOnce.current = true
    void eosConfigure(config).then(result => {
      if (!result.ok) {
        useStore.getState().appendLog([{ level: 'error', message: `ETC Eos: ${result.error ?? 'settings were not applied'}` }])
      }
    })
  }, [key])
}
