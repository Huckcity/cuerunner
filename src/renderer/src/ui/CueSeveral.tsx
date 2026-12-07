import { useMemo, useRef, useState } from 'react'
import { useStore } from '../store'
import { CueIcon } from '../utils/cueIcons'
import { CUE_COLORS, CUE_COLOR_SWATCH } from '../utils/cueColors'
import { batchPatches, canTarget, renumbered, targetingBlock, type BatchEdit, type TargetingKind } from '../utils/batchEdit'
import { nextCueNumber } from '../utils/cueDefaults'
import { audition, auditionItemOf } from '../engine/audition'
import { normalizable, normalizeSummary, planNormalize } from '../utils/normalize'
import { suggestImportRenames } from '../utils/importNames'
import type { AudioCue, Cue } from '../../../shared/cue'
import { Ico, StopGlyph } from './icons'
import { RenameTracksSheet } from './NoticesImportRename'
import { plainly } from './page'
import { Num, Pick, percent, seconds, useWords } from './words'
import { Adder, Line, Lines, Warn, type Offer } from './cue/parts'
import { ADVANCE } from './cue/kit'
import { AskWhere, useListening, type Listening } from './cue/hear'

/** What every one of them has, or undefined when they differ. */
function shared<T>(values: T[]): T | undefined {
  return values.every(value => value === values[0]) ? values[0] : undefined
}


/** Where the numbers start when nothing better is known: the first picked cue's own, if it is one. */
function firstNumber(picked: Cue[]): number {
  const own = Number(picked[0]?.number)
  return picked[0]?.number.trim() !== '' && Number.isFinite(own) ? own : 1
}

/**
 * Hears the held cues one after another where the show listens, without running the show.
 * While they play, the same place stops them. It follows the one rule of `cue/hear`: nothing
 * is offered in a show with no named outputs, and a show that has not said which one it
 * listens on is asked there and then.
 */
function Hear({ cues, listening }: { cues: Cue[]; listening: Listening }) {
  const { state } = listening
  if (state.playing !== null) {
    return <button className="rd-btn" data-on="true" onClick={() => audition.stop()}><StopGlyph />Stop listening</button>
  }
  if (listening.asking.length > 0) return <AskWhere listening={listening} button="rd-btn" />
  return (
    <>
      <button className="rd-btn" onClick={() => listening.hear(() => audition.playCues(cues, useStore.getState().audioSettings))}><Ico name="speaker" />Hear them</button>
      {state.refusal !== null && <Warn>{plainly(state.refusal)}</Warn>}
    </>
  )
}

/**
 * Several cues held at once (Shift or Ctrl on the running order): one sentence about all of
 * them. A word changed here is written to every cue that has that fact, as one step to undo.
 */
export function CueSeveral({ ids }: { ids: string[] }) {
  const cues = useStore(s => s.cues)
  const updateCues = useStore(s => s.updateCues)
  const patchCues = useStore(s => s.patchCues)
  const insertCues = useStore(s => s.insertCues)
  const removeCues = useStore(s => s.removeCues)
  const duplicateCues = useStore(s => s.duplicateCues)
  const appendLog = useStore(s => s.appendLog)

  const wanted = new Set(ids)
  // In running order, whatever order they were picked in.
  const picked = cues.filter(cue => wanted.has(cue.id))
  const sounds = picked.filter((cue): cue is AudioCue => cue.type === 'audio')
  const key = picked.map(cue => cue.id).join(',')
  const { tok } = useWords(key)

  const [waits, setWaits] = useState<{ before: boolean; after: boolean; numbers: boolean }>({ before: false, after: false, numbers: false })
  const [from, setFrom] = useState(() => firstNumber(picked))
  const [step, setStep] = useState(1)

  // A number typed a key at a time arrives as a change for each key. Changes to the same fact
  // of the same cues in one breath, with nothing else done between, are one step to undo, as
  // they are on one cue.
  const last = useRef<{ what: string; at: number; past: unknown } | null>(null)
  const write = (edit: BatchEdit): void => {
    const patches = batchPatches(cues, ids, edit)
    if (Object.keys(patches).length === 0) return
    const what = `${key}:${Object.keys(edit).join(',')}`
    const now = Date.now()
    const again = last.current !== null && last.current.what === what && now - last.current.at < 1000 && last.current.past === useStore.getState().past
    patchCues(patches)
    if (again) useStore.setState(state => ({ past: state.past.slice(0, -1) }))
    last.current = { what, at: now, past: useStore.getState().past }
  }

  const advance = shared(picked.map(cue => cue.advance))
  const preWait = shared(picked.map(cue => cue.preWait))
  const postWait = shared(picked.map(cue => cue.postWait))
  const volume = shared(sounds.map(cue => cue.volume))
  const fadeIn = shared(sounds.map(cue => cue.fadeInDuration))
  const fadeOut = shared(sounds.map(cue => cue.fadeOutDuration))
  const colour = shared(picked.map(cue => cue.colorLabel))
  const allArmed = picked.every(cue => cue.isArmed)

  const beforeShown = waits.before || picked.some(cue => cue.preWait > 0)
  const afterShown = waits.after || picked.some(cue => cue.postWait > 0)

  // Where they do not agree, the word says so in its own terms; choosing it gives them all one.
  const time = (ms: number | undefined): string => ms === undefined ? 'their own times' : seconds(ms)
  const timeWord = (id: string, ms: number | undefined, field: 'preWait' | 'postWait' | 'fadeInDuration' | 'fadeOutDuration') =>
    tok(id, time(ms), <Num value={(ms ?? 0) / 1000} unit="s" onChange={value => write({ [field]: Math.round(value * 1000) })} />)

  const later = (kind: TargetingKind): void => {
    const aimedAt = picked.filter(cue => canTarget(kind, cue))
    const block = targetingBlock(kind, aimedAt, nextCueNumber(cues))
    if (block.length > 0) insertCues(block, aimedAt[aimedAt.length - 1].id)
  }
  const fadeable = picked.filter(cue => canTarget('fade', cue)).length
  const stoppable = picked.filter(cue => canTarget('stop', cue)).length

  const listening = useListening()
  const audible = listening.offered ? picked.filter(cue => auditionItemOf(cue) !== null) : []
  const loud = picked.filter(normalizable)
  const renamePlan = useMemo(() => suggestImportRenames(picked), [picked])
  const [renaming, setRenaming] = useState(false)
  const match = (): void => {
    void planNormalize(loud, useStore.getState().audioSettings).then(({ patches, outcomes }) => {
      if (Object.keys(patches).length > 0) useStore.getState().patchCues(patches)
      appendLog([{ level: 'info', message: normalizeSummary(outcomes) }])
    })
  }

  // The plan is weighed as it is typed: numbers another cue keeps are refused before they are asked for.
  const plan = renumbered(cues, ids, from, step)
  const renumber = (): void => {
    if (plan.ok && Object.keys(plan.patches).length > 0) patchCues(plan.patches)
  }

  const offers: Offer[] = [
    { id: 'before', label: 'A wait before each', present: beforeShown, add: () => setWaits(current => ({ ...current, before: true })) },
    { id: 'after', label: 'A wait after each', present: afterShown, add: () => setWaits(current => ({ ...current, after: true })) },
    { id: 'numbers', label: 'New numbers', present: waits.numbers, add: () => { setFrom(firstNumber(picked)); setWaits(current => ({ ...current, numbers: true })) } }
  ]

  return (
    <aside className="rd-cue rd-cue-several" data-several={picked.length}>
      <div className="rd-cue-head">
        <h2 className="rd-cue-count">{picked.length} cues</h2>
        <div className="rd-cue-acts">
          <button title={allArmed ? 'Skip these tonight' : 'Put these back in the show'} data-on={!allArmed}
            onClick={() => updateCues(ids, { isArmed: !allArmed })}><Ico name="eye" /></button>
          <button title="Duplicate them" onClick={() => duplicateCues(ids)}><Ico name="copy" /></button>
          <button title="Delete them" onClick={() => removeCues(ids)}><Ico name="trash" /></button>
        </div>
      </div>

      <div className="rd-cue-body rd-bounds">
        <p className="rd-sentence">
          After each of them, {tok('advance', advance === undefined ? 'do as each is set' : ADVANCE.find(option => option.value === advance)?.label,
            <Pick value={advance ?? 'none'} options={ADVANCE} onChange={value => write({ advance: value })} />)}.
          {sounds.length > 0 && (
            <>
              {' '}{sounds.length === picked.length ? 'They play' : sounds.length === 1 ? 'The sound plays' : `The ${sounds.length} sounds play`} at{' '}
              {tok('volume', volume === undefined ? 'their own levels' : percent(volume),
                <Num value={Math.round((volume ?? 1) * 100)} unit="%" min={0} max={200} step={1} onChange={value => write({ volume: value / 100 })} />)},
              {' '}fading in over {timeWord('fadeIn', fadeIn, 'fadeInDuration')} and out over {timeWord('fadeOut', fadeOut, 'fadeOutDuration')}.
            </>
          )}
        </p>

        {(beforeShown || afterShown || waits.numbers) && (
          <Lines>
            {beforeShown && <Line>Each waits {timeWord('preWait', preWait, 'preWait')} before it starts.</Line>}
            {afterShown && <Line>Each waits {timeWord('postWait', postWait, 'postWait')} after it is done.</Line>}
            {waits.numbers && (
              <Line>
                Numbered from {tok('from', String(from), <Num value={from} unit="" min={0} step={1} onChange={setFrom} />)}
                {' '}in steps of {tok('step', String(step), <Num value={step} unit="" min={0.001} step={1} onChange={setStep} />)}.
                {' '}<button className="rd-btn rd-several-do" disabled={!plan.ok} onClick={renumber}>Renumber</button>
                {!plan.ok && waits.numbers && <Warn>{plan.reason}</Warn>}
              </Line>
            )}
          </Lines>
        )}

        <Adder offers={offers} label="More they can do" />

        {(fadeable > 0 || stoppable > 0 || audible.length > 0 || loud.length > 0 || renamePlan !== null) && (
          <div className="rd-csd-later">
            {fadeable > 0 && <button className="rd-btn" onClick={() => later('fade')}><CueIcon type="fade" />Fade them out later</button>}
            {stoppable > 0 && <button className="rd-btn" onClick={() => later('stop')}><CueIcon type="stop" />Stop them later</button>}
            {audible.length > 0 && <Hear cues={audible} listening={listening} />}
            {loud.length > 0 && <button className="rd-btn" onClick={match}><CueIcon type="audio" />Match their loudness</button>}
            {renamePlan !== null && <button className="rd-btn" onClick={() => setRenaming(true)}><Ico name="list" />Tidy their names</button>}
          </div>
        )}

        <div className="rd-colours" role="group" aria-label="Colour">
          {CUE_COLORS.map(entry => (
            <button key={entry} data-on={colour === entry} title={entry} style={{ background: CUE_COLOR_SWATCH[entry] }}
              onClick={() => updateCues(ids, { colorLabel: entry })} />
          ))}
        </div>
      </div>
      {renaming && renamePlan !== null && <RenameTracksSheet plan={renamePlan} onClose={() => setRenaming(false)} />}
    </aside>
  )
}
