import type { ReactNode } from 'react'
import { useStore } from '../../store'
import type { EosCue } from '../../../../shared/cue'
import type { EosAction } from '../../../../shared/eos'
import { executeEosCue } from '../../engine/eos'
import { useEosState } from '../../hooks/useEosState'
import { useNav } from '../nav'
import { Num, Pick, Text, percent } from '../words'
import { Line, Lines, Unset, Warn } from './parts'
import type { SentenceProps } from './kit'
import { inParagraph, plus, SendNow } from './sends-kit'

// First-party ETC Eos console cue: fire a cue, press GO/Back/Stop, run a macro, set a
// submaster, or execute an Eos command line over the show's Eos connection.

const ACTIONS: Array<{ value: EosAction; label: string }> = [
  { value: 'fireCue', label: 'fire cue' },
  { value: 'go', label: 'press GO' },
  { value: 'back', label: 'press Back' },
  { value: 'stop', label: 'stop playback' },
  { value: 'macro', label: 'run macro' },
  { value: 'sub', label: 'set submaster' },
  { value: 'command', label: 'run command' }
]

const ACTION_WORD: Record<EosAction, string> = {
  fireCue: 'Fire',
  go: 'Press GO',
  back: 'Press Back',
  stop: 'Stop',
  macro: 'Run',
  sub: 'Set',
  command: 'Run'
}

export function EosSentence({ cue, kit }: SentenceProps<EosCue>) {
  const { tok, setOpen, wait, lead, then, delayClause, className } = kit
  const updateCue = useStore(s => s.updateCue)
  const eosEnabled = useStore(s => s.lighting.eos?.enabled === true)
  const { eos } = useEosState(eosEnabled && !inParagraph(kit))
  const change = (patch: Partial<EosCue>): void => updateCue(cue.id, patch)

  const actionPick = (
    <Pick<EosAction>
      value={cue.action}
      options={ACTIONS}
      onChange={action => { change({ action }); setOpen(null) }}
    />
  )

  const listNum = cue.cueList.trim() || '1'
  const syncedCues = (eos?.cues ?? []).filter(entry => String(entry.list) === listNum)
  const syncedMacros = eos?.macros ?? []
  const syncedSubs = eos?.subs ?? []
  const matchedCue = syncedCues.find(entry => entry.number === cue.cueNumber.trim())

  let body: ReactNode
  if (cue.action === 'fireCue') {
    body = (
      <>
        {tok('action', lead(ACTION_WORD.fireCue), actionPick)}{' '}
        ETC Eos cue{' '}
        {tok('cue', cue.cueNumber.trim() === '' ? <Unset>a number</Unset> : matchedCue?.label ? `${cue.cueNumber} (${matchedCue.label})` : cue.cueNumber, (
          <span className="rd-pick rd-pick-list rd-sends-list">
            {syncedCues.map(entry => (
              <button
                key={`${entry.list}/${entry.number}`}
                data-on={entry.number === cue.cueNumber.trim()}
                onClick={() => { change({ cueNumber: entry.number, cueList: String(entry.list) }); setOpen(null) }}
              >
                Cue {entry.number}{entry.label ? <small>{entry.label}</small> : null}
              </button>
            ))}
            <Text value={cue.cueNumber} placeholder="12" onChange={cueNumber => change({ cueNumber })} />
          </span>
        ))}
        {' '}in list{' '}
        {tok('list', listNum, <Text value={cue.cueList} placeholder="1" onChange={cueList => change({ cueList })} />)}
      </>
    )
  } else if (cue.action === 'go') {
    body = (
      <>
        {tok('action', lead(ACTION_WORD.go), actionPick)}{' '}
        on ETC Eos list{' '}
        {tok('list', listNum, <Text value={cue.cueList} placeholder="1" onChange={cueList => change({ cueList })} />)}
      </>
    )
  } else if (cue.action === 'back') {
    body = <>{tok('action', lead(ACTION_WORD.back), actionPick)} on ETC Eos</>
  } else if (cue.action === 'stop') {
    body = <>{tok('action', lead(ACTION_WORD.stop), actionPick)} ETC Eos playback</>
  } else if (cue.action === 'macro') {
    const matchedMacro = syncedMacros.find(entry => entry.number === cue.macro)
    body = (
      <>
        {tok('action', lead(ACTION_WORD.macro), actionPick)}{' '}
        ETC Eos macro{' '}
        {tok('macro', matchedMacro?.label ? `${cue.macro} (${matchedMacro.label})` : cue.macro, (
          <span className="rd-pick rd-pick-list rd-sends-list">
            {syncedMacros.map(entry => (
              <button key={entry.number} data-on={entry.number === cue.macro} onClick={() => { change({ macro: entry.number }); setOpen(null) }}>
                Macro {entry.number}<small>{entry.label}</small>
              </button>
            ))}
            <Num value={cue.macro} unit="" min={1} max={99999} step={1} onChange={value => change({ macro: Math.max(1, Math.round(value)) })} />
          </span>
        ))}
      </>
    )
  } else if (cue.action === 'sub') {
    const matchedSub = syncedSubs.find(entry => entry.number === cue.sub)
    body = (
      <>
        {tok('action', lead(ACTION_WORD.sub), actionPick)}{' '}
        ETC Eos submaster{' '}
        {tok('sub', matchedSub?.label ? `${cue.sub} (${matchedSub.label})` : cue.sub, (
          <span className="rd-pick rd-pick-list rd-sends-list">
            {syncedSubs.map(entry => (
              <button key={entry.number} data-on={entry.number === cue.sub} onClick={() => { change({ sub: entry.number }); setOpen(null) }}>
                Sub {entry.number}<small>{entry.label}</small>
              </button>
            ))}
            <Num value={cue.sub} unit="" min={1} max={99999} step={1} onChange={value => change({ sub: Math.max(1, Math.round(value)) })} />
          </span>
        ))}
        {' '}to{' '}
        {tok('subLevel', percent(cue.subLevel), (
          <Num value={Math.round(cue.subLevel * 100)} unit="%" min={0} max={100} step={1} onChange={value => change({ subLevel: Math.max(0, Math.min(1, value / 100)) })} />
        ))}
      </>
    )
  } else {
    body = (
      <>
        {tok('action', lead(ACTION_WORD.command), actionPick)}{' '}
        ETC Eos command{' '}
        {tok('command', cue.command.trim() === '' ? <Unset>a command</Unset> : `“${cue.command}”`, (
          <Text value={cue.command} placeholder="Chan 1 Thru 10 At 50" onChange={command => change({ command })} />
        ))}
      </>
    )
  }

  const blocked = !eosEnabled
    ? 'Set up the ETC Eos connection on Lights first'
    : cue.action === 'fireCue' && cue.cueNumber.trim() === ''
      ? 'Choose a cue number first'
      : cue.action === 'command' && cue.command.trim() === ''
        ? 'Type an Eos command first'
        : null

  return (
    <>
      <p className={className}>
        {wait}{body}.{then}{plus(kit, [delayClause])}
      </p>
      {!inParagraph(kit) && <SendNow key={cue.id} send={() => executeEosCue(cue)} blocked={blocked} />}
    </>
  )
}

export function EosDetails({ cue: _cue }: { cue: EosCue }) {
  const eosSettings = useStore(s => s.lighting.eos)
  const go = useNav(s => s.go)
  if (eosSettings?.enabled) {
    return (
      <Lines>
        <Line dim>
          Sent over the show’s ETC Eos link to {eosSettings.host}:{eosSettings.port}.{' '}
          <button className="rd-link" onClick={() => go('lights')}>Open Lights</button>
        </Line>
      </Lines>
    )
  }
  return (
    <Lines>
      <Line>
        <Warn>ETC Eos is not connected yet.</Warn>{' '}
        <button className="rd-link" onClick={() => go('lights')}>Set it up on Lights</button>
      </Line>
    </Lines>
  )
}
