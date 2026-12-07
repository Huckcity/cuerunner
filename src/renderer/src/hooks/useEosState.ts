import { useCallback, useEffect, useState } from 'react'
import { useStore } from '../store'
import { defaultEosSettings, emptyEosLiveState, type EosLiveState } from '../../../shared/eos'
import { eosGetState } from '../engine/eos'

const EOS_POLL_MS = 400

/**
 * Polls the live ETC Eos console state while Eos is enabled on the show.
 * Returns null when Eos is not enabled so views stay quiet for non-Eos shows.
 */
export function useEosState(active = true): { eos: EosLiveState | null; refresh: () => void } {
  const settings = useStore(s => s.lighting.eos)
  const enabled = settings?.enabled === true
  const [state, setState] = useState<EosLiveState | null>(() => (enabled ? emptyEosLiveState(settings) : null))

  const refresh = useCallback(() => {
    if (!enabled) return
    void eosGetState().then(answer => {
      if (answer.ok && answer.result !== undefined) {
        setState(answer.result)
      }
    })
  }, [enabled])

  useEffect(() => {
    if (!enabled || !active) {
      if (!enabled) setState(null)
      return
    }
    refresh()
    const timer = window.setInterval(refresh, EOS_POLL_MS)
    return () => window.clearInterval(timer)
  }, [enabled, active, refresh])

  return { eos: enabled ? (state ?? emptyEosLiveState(settings ?? defaultEosSettings())) : null, refresh }
}
