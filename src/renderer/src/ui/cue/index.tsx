import type { Cue } from '../../../../shared/cue'
import { TYPE_LABEL } from '../presses'
import { useKit, type DetailsMap, type SentenceMap } from './kit'
import * as sound from './sound'
import * as control from './control'
import * as picture from './picture'
import * as sends from './sends'
export { Common } from './common'

const SENTENCES: SentenceMap = { ...sound.SENTENCES, ...control.SENTENCES, ...picture.SENTENCES, ...sends.SENTENCES }
const DETAILS: DetailsMap = { ...sound.DETAILS, ...control.DETAILS, ...picture.DETAILS, ...sends.DETAILS }

/**
 * The cue said in one sentence. The words that are settings are the controls, and a clause
 * the cue does not use yet (a delay, a fade) is not in the sentence until it is added.
 */
export function Sentence({ cue, cues, sub = false }: { cue: Cue; cues: Cue[]; sub?: boolean }) {
  const kit = useKit(cue, cues, sub)
  if (cue.type === 'memo') return null
  const Said = SENTENCES[cue.type]
  if (Said !== undefined) return <Said cue={cue} cues={cues} kit={kit} />
  return <p className={kit.className}>{kit.wait}{TYPE_LABEL[cue.type]}.{kit.then}{kit.more([kit.delayClause])}</p>
}

/**
 * What the cue has that its sentence cannot hold, drawn under it. Drawn afresh for each cue,
 * so what was laid out or half-done under one cue is not still there under the next.
 */
export function Details({ cue, loose = false }: { cue: Cue; loose?: boolean }) {
  const More = DETAILS[cue.type]
  return More === undefined ? null : <More key={cue.id} cue={cue} loose={loose} />
}
