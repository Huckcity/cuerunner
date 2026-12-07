import { useEffect, useState } from 'react'
import { useStore } from '../../store'
import { audioRoutingOf, type OutputPatch } from '../../../../shared/audioRouting'
import { audition, type AuditionState } from '../../engine/audition'
import './hear.css'

// Hearing a cue on its own, away from the audience, without running the show. One rule for
// every panel that offers it (a sound, a video, several cues held at once): a show that has
// named no outputs has nowhere apart from the house to listen, so nothing is offered and the
// cue is heard with GO; the engine would refuse it anyway, rather than play into the house. A
// show with named outputs that has not said which one it listens on is asked there and then,
// once, naming them, and what was asked for plays as soon as it is told.

/** The audition's state, kept current. */
export function useAudition(): AuditionState {
  const [state, setState] = useState(audition.current())
  useEffect(() => { const off = audition.subscribe(setState); return () => { off() } }, [])
  return state
}

export interface Listening {
  /** The show has somewhere apart from the house to listen: anything that hears a cue is offered. */
  offered: boolean
  /** What the audition is doing now. */
  state: AuditionState
  /** The show's named outputs, when it is asking which one to listen on; empty otherwise. */
  asking: OutputPatch[]
  /** Plays, or asks first where the show listens and plays once told. `play` reads the settings when it runs. */
  hear: (play: () => void) => void
  /** The answer to the question: the show listens there from now on, and what was asked for plays. */
  listenOn: (patchId: string) => void
}

export function useListening(): Listening {
  const settings = useStore(s => s.audioSettings)
  const updateAudioSettings = useStore(s => s.updateAudioSettings)
  const state = useAudition()
  const [pending, setPending] = useState<{ play: () => void } | null>(null)
  const routing = audioRoutingOf(settings)
  const hear = (play: () => void): void => {
    if (audioRoutingOf(useStore.getState().audioSettings).auditionPatchId === null) setPending({ play })
    else play()
  }
  const listenOn = (patchId: string): void => {
    updateAudioSettings({ auditionPatchId: patchId })
    pending?.play()
    setPending(null)
  }
  return {
    offered: routing.patches.length > 0,
    state,
    asking: pending !== null && routing.auditionPatchId === null ? routing.patches : [],
    hear,
    listenOn
  }
}

/** "Listen on Mains Phones": the question, with the show's outputs to answer it. */
export function AskWhere({ listening, button }: { listening: Listening; button: string }) {
  return (
    <span className="rd-sw-ask" role="group" aria-label="Listen on">
      Listen on
      {listening.asking.map(patch => (
        <button key={patch.id} className={button} onClick={() => listening.listenOn(patch.id)}>{patch.name}</button>
      ))}
    </span>
  )
}
