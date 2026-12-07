import { useState } from 'react'
import { useStore } from '../store'
import { recallScene } from '../engine/scenes'
import { sceneBehind } from '../utils/scenes'
import { ALL_CLOSED_SCENE_ID } from '../../../shared/show'
import { Ico } from './icons'
import { Pick, useWords } from './words'
import { Warn } from './cue/parts'
import { takesFaders } from './MicsBits'
import './mics.css'

/**
 * The mics, from the dark rooms: which scene the desk is on, said as one sentence. Its word is
 * every scene of the show, and choosing one sends it by hand, as a cue would on GO. Sending is
 * running the show and never an edit, so it is here in the Show room too.
 */
export function ShowMics() {
  const showSettings = useStore(s => s.showSettings)
  const deskState = useStore(s => s.deskState)
  const deskSceneId = useStore(s => s.deskSceneId)
  const { tok, setOpen } = useWords()
  const [sending, setSending] = useState(false)
  const [refused, setRefused] = useState<string | null>(null)

  const { scenes, desk } = showSettings
  if (desk.kind === 'none' || scenes.list.length === 0) return null

  const allOff = deskSceneId === ALL_CLOSED_SCENE_ID
  const current = scenes.list.find(scene => scene.id === deskSceneId) ?? null
  const behind = (current !== null || allOff) && sceneBehind(showSettings, current, deskState, takesFaders(desk))

  const send = (sceneId: string): void => {
    const name = sceneId === ALL_CLOSED_SCENE_ID ? 'all mics off' : scenes.list.find(scene => scene.id === sceneId)?.name ?? 'the scene'
    setOpen(null)
    setSending(true)
    void recallScene(sceneId)
      .then(result => setRefused(result.failures.length > 0 ? `The desk did not take ${name}. ${result.failures[0]}` : null))
      .finally(() => setSending(false))
  }

  const options = [
    ...scenes.list.map(scene => ({ value: scene.id, label: scene.name || 'Scene' })),
    { value: ALL_CLOSED_SCENE_ID, label: 'All mics off' }
  ]
  const word = current !== null ? current.name || 'Scene' : allOff ? 'all off' : 'no scene yet'

  return (
    <div className="rd-showmics rd-bounds" data-behind={behind} data-scene={deskSceneId ?? ''}>
      <p className="rd-sentence">
        <Ico name="mic" />Mics are {allOff ? '' : 'on '}{tok('scene', word, <Pick value={deskSceneId ?? ''} options={options} onChange={send} />)}.
        {behind && (
          <button className="rd-btn rd-showmics-again" disabled={sending} onClick={() => send(current?.id ?? ALL_CLOSED_SCENE_ID)}>
            <Ico name="send" />Send again
          </button>
        )}
      </p>
      {refused !== null && <Warn>{refused}</Warn>}
    </div>
  )
}
