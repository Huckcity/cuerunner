import { useState, type FormEvent } from 'react'
import { useStore } from '../store'
import { DMX_LIMITS } from '../../../shared/dmx'
import type { EosLiveState } from '../../../shared/eos'
import { addOutput } from '../utils/lighting'
import { mergeEosPatchIntoLighting } from '../utils/eosPatch'
import {
  eosPressKey,
  eosRecordCue,
  eosSendCommand,
  eosSetChannels,
  eosSyncShow
} from '../engine/eos'
import { Ico } from './icons'
import { Pop } from './LightsKit'

// Live ETC Eos console strip and command line inside the Lights dark stage.
// Shown only when the show has an enabled ETC Eos connection.

interface EosBarProps {
  eos: EosLiveState
  onRefresh: () => void
  onImported: (ids: string[], summary: string) => void
  onOpenReach: () => void
}

export function LightsEosBar({ eos, onRefresh, onImported, onOpenReach }: EosBarProps) {
  const lighting = useStore(s => s.lighting)
  const setLighting = useStore(s => s.setLighting)
  const [busy, setBusy] = useState<string | null>(null)
  const [recordList, setRecordList] = useState('1')
  const [recordCue, setRecordCue] = useState('')
  const [recordLabel, setRecordLabel] = useState('')
  const [recordTime, setRecordTime] = useState('3')
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  const sync = (): void => {
    setBusy('sync')
    setStatusMsg(null)
    void eosSyncShow().then(res => {
      setBusy(null)
      if (!res.ok) setStatusMsg(res.error ?? 'Could not sync with ETC Eos.')
      onRefresh()
    })
  }

  const importPatch = (): void => {
    if (eos.patch.length === 0) return
    const merged = mergeEosPatchIntoLighting(lighting, eos.patch, eos.groups)
    let next = merged.lighting
    const universes = [...new Set(eos.patch.map(ch => ch.universe).filter(u => u >= 1))]
    const protocol = next.outputs[0]?.protocol ?? 'sacn'
    for (const u of universes) {
      if (!next.outputs.some(o => o.universe === u) && next.outputs.length < DMX_LIMITS.outputs) {
        next = addOutput(next, u, protocol)
      }
    }
    setLighting(next)
    const parts: string[] = []
    if (merged.added > 0) parts.push(`${merged.added} added`)
    if (merged.updated > 0) parts.push(`${merged.updated} updated`)
    if (merged.groupsImported > 0) parts.push(`${merged.groupsImported} groups`)
    const summary = parts.length > 0 ? `Synced Eos patch (${parts.join(', ')}).` : 'Patch is already up to date with Eos.'
    const ids = next.fixtures
      .filter(f => f.eosChannel !== undefined && eos.patch.some(ch => ch.channel === f.eosChannel))
      .map(f => f.id)
    onImported(ids, summary)
  }

  const doRecord = (close: () => void): void => {
    const trimmedCue = recordCue.trim()
    if (trimmedCue === '') return
    const parsedTime = recordTime.trim() === '' ? null : Number(recordTime)
    void eosRecordCue(recordList.trim() || '1', trimmedCue, recordLabel.trim(), parsedTime !== null && Number.isFinite(parsedTime) ? parsedTime : null)
      .then(res => {
        if (res.ok) {
          setStatusMsg(`Recorded Cue ${recordList || '1'}/${trimmedCue} on Eos.`)
          setRecordCue('')
          setRecordLabel('')
          close()
          onRefresh()
        } else {
          setStatusMsg(res.error ?? 'Could not record cue on Eos.')
        }
      })
  }

  const stateLevel = eos.connected ? 'ok' : eos.error ? 'bad' : 'warn'
  const syncedSummary = [
    eos.patch.length > 0 ? `${eos.patch.length} ch` : null,
    eos.groups.length > 0 ? `${eos.groups.length} grp` : null,
    eos.cues.length > 0 ? `${eos.cues.length} cues` : null,
    eos.palettes.length > 0 ? `${eos.palettes.length} CP` : null
  ].filter(Boolean).join(' · ')

  return (
    <div className="rd-lx-eosbar" data-state={stateLevel}>
      <button className="rd-lx-eos-badge" onClick={onOpenReach} title="ETC Eos connection settings">
        <i className="rd-lx-eos-dot" data-state={stateLevel} aria-hidden="true" />
        <span>ETC Eos{eos.version ? ` ${eos.version}` : ''}</span>
        {!eos.connected && <small>{eos.error ? 'offline' : 'connecting…'}</small>}
      </button>

      <div className="rd-lx-eos-cues">
        <span className="rd-lx-eos-cue">
          <em>Active</em>
          <b>{eos.activeCue || '—'}</b>
        </span>
        <span className="rd-lx-eos-cue">
          <em>Pending</em>
          <b>{eos.pendingCue || '—'}</b>
        </span>
      </div>

      <div className="rd-lx-eos-play">
        <button className="rd-btn rd-lx-eos-go" disabled={!eos.connected} onClick={() => void eosPressKey('go_0')}>GO</button>
        <button className="rd-btn" disabled={!eos.connected} onClick={() => void eosPressKey('stop')}>Back</button>
        <button className="rd-btn" disabled={!eos.connected} onClick={() => void eosPressKey('sneak')} title="Sneak selected or manual channels back to cue levels">Sneak</button>
      </div>

      <span className="rd-lx-gap" />

      <div className="rd-lx-eos-sync">
        {syncedSummary !== '' && <span className="rd-lx-eos-counts">{syncedSummary}</span>}
        <button className="rd-btn" disabled={!eos.connected || busy === 'sync' || eos.syncing} onClick={sync} title="Pull patch, groups, cues, colour palettes, submasters and macros from ETC Eos">
          <Ico name="refresh" />{eos.syncing ? 'Syncing…' : 'Sync Eos'}
        </button>
        {eos.patch.length > 0 && (
          <button className="rd-btn rd-btn-main" onClick={importPatch} title="Create or update lights on the Magic Sheet from the synced Eos patch">
            Import {eos.patch.length} patched
          </button>
        )}
        <Pop className="rd-btn" disabled={!eos.connected} title="Record the live look as a cue on ETC Eos" label="Record on Eos">
          {close => (
            <div className="rd-lx-eos-rec">
              <div className="rd-lx-eos-rec-row">
                <label>List <input type="text" value={recordList} onChange={e => setRecordList(e.currentTarget.value)} placeholder="1" /></label>
                <label>Cue <input type="text" value={recordCue} onChange={e => setRecordCue(e.currentTarget.value)} placeholder="14" /></label>
                <label>Time (s) <input type="text" value={recordTime} onChange={e => setRecordTime(e.currentTarget.value)} placeholder="3" /></label>
              </div>
              <label className="rd-lx-eos-rec-label">Label <input type="text" value={recordLabel} onChange={e => setRecordLabel(e.currentTarget.value)} placeholder="Warm wash" /></label>
              <button className="rd-btn rd-btn-main" disabled={recordCue.trim() === ''} onClick={() => doRecord(close)}>Record cue</button>
            </div>
          )}
        </Pop>
      </div>

      {statusMsg !== null && <span className="rd-lx-eos-status" role="status">{statusMsg}</span>}
    </div>
  )
}

interface EosCmdProps {
  eos: EosLiveState
  selectedChannels: number[]
  onAdjustSelectedLevel: (deltaOrAbs: { mode: 'abs' | 'delta'; value: number }) => void
}

export function LightsEosCmdLine({ eos, selectedChannels, onAdjustSelectedLevel }: EosCmdProps) {
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)

  const submit = (e: FormEvent): void => {
    e.preventDefault()
    const cmd = text.trim()
    if (cmd === '') return
    setError(null)
    void eosSendCommand(cmd).then(res => {
      if (res.ok) setText('')
      else setError(res.error ?? 'Could not send command to ETC Eos.')
    })
  }

  const nudgeEos = (level: number): void => {
    if (selectedChannels.length === 0) return
    void eosSetChannels(selectedChannels, level)
    onAdjustSelectedLevel({ mode: 'abs', value: level / 100 })
  }

  return (
    <div className="rd-lx-cmdline" data-err={eos.commandError || error !== null}>
      <span className="rd-lx-cmdline-tag">EOS</span>
      <form className="rd-lx-cmdline-form" onSubmit={submit}>
        <input
          type="text"
          value={text}
          onChange={e => setText(e.currentTarget.value)}
          placeholder={eos.commandLine || 'LIVE: Chan 1 Thru 10 At 75, Group 1 Color_Palette 2…'}
          aria-label="ETC Eos command line"
          spellCheck={false}
          disabled={!eos.connected}
        />
        <button type="submit" className="rd-btn" disabled={!eos.connected || text.trim() === ''}>Enter</button>
      </form>
      <div className="rd-lx-cmdline-keys" role="group" aria-label="Eos level shortcuts">
        <button className="rd-lx-chip" disabled={selectedChannels.length === 0} onClick={() => nudgeEos(100)} title="Set selected channels to Full">Full</button>
        <button className="rd-lx-chip" disabled={selectedChannels.length === 0} onClick={() => nudgeEos(0)} title="Set selected channels to Out">Out</button>
        <button className="rd-lx-chip" disabled={selectedChannels.length === 0} onClick={() => onAdjustSelectedLevel({ mode: 'delta', value: 0.1 })} title="Raise selected channels by 10%">+10%</button>
        <button className="rd-lx-chip" disabled={selectedChannels.length === 0} onClick={() => onAdjustSelectedLevel({ mode: 'delta', value: -0.1 })} title="Lower selected channels by 10%">−10%</button>
        <button className="rd-lx-chip" disabled={!eos.connected} onClick={() => void eosPressKey('clear_cmdline')} title="Clear Eos command line">Clear</button>
      </div>
      {error !== null && <span className="rd-lx-cmdline-err" role="alert">{error}</span>}
    </div>
  )
}
