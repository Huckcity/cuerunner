import type { ReactNode } from 'react'
import { useStore } from '../../store'
import { useOutputState } from '../../hooks/useOutputs'
import type { LightCue } from '../../../../shared/cue'
import { DMX_LIMITS } from '../../../../shared/dmx'
import type { CameraCue, ImageCue, TextCue, VideoCue, VisualCue } from '../../../../shared/visual'
import { resolveCameraDevice, type CameraDevice } from '../../../../shared/camera'
import { cueEngine } from '../../engine/CueEngine'
import { cueNameFromFile } from '../../utils/cueDefaults'
import { Num, percent, Pick, seconds, Text, Word } from '../words'
import { LookDots, lookLights } from '../Lights'
import { useNav } from '../nav'
import type { DetailsMap, Kit, SentenceMap, SentenceProps } from './kit'
import { fresh } from './picture-bits'
import { Unset } from './parts'
import { PictureDetails } from './picture-details'
import { LightDetails } from './picture-light'
import './picture.css'

// Cues that are seen: lights, and what goes on a screen. Each is said in its main sentence
// here; what the sentence cannot hold is in picture-details.tsx and picture-light.tsx.

function LightSentence({ cue, kit }: SentenceProps<LightCue>) {
  const { set, tok, wait, lead, then, more, delayClause, className } = kit
  const lighting = useStore(s => s.lighting)
  const light = cue as LightCue
  const count = lookLights(lighting, light.look)
  // The look is not a word to be typed: it is seen and changed on the Lights page, on the
  // rig itself, and comes back here when it is right.
  return (
    <p className={className}>
      {wait}{lead('Fade')} the lights to{' '}
      <Word className="rd-tok" empty={count === 0} title="See and change this look" onPress={() => useNav.getState().editLook(light.id)}>
        <LookDots lighting={lighting} look={light.look} />{count === 0 ? 'a look to set' : count === 1 ? 'this look of 1 light' : `this look of ${count} lights`}
      </Word>
      {' '}over {tok('time', seconds(light.duration), <Num value={light.duration / 1000} unit="s" max={DMX_LIMITS.fadeMs / 1000} onChange={value => set({ duration: Math.round(value * 1000) })} />)}.{then}{more([delayClause])}
    </p>
  )
}

/** What a new picture cue is called until somebody, or a file or a camera, names it. */
const UNNAMED = new Set(['Video', 'Picture', 'Camera', 'Video Cue', 'Image Cue', 'Camera Cue'])

/** The file a video or a picture cue shows: pressed, it asks for another. */
function FileWord({ cue, set }: { cue: VideoCue | ImageCue; set: Kit['set'] }) {
  const kind = cue.type
  const pick = async (): Promise<void> => {
    const path = await window.cuerunner.output.pickFile(kind)
    if (path === null) return
    set(UNNAMED.has(cue.name) || cue.name === '' ? { filePath: path, name: cueNameFromFile(path) } : { filePath: path })
  }
  return (
    <Word className="rd-tok" empty={cue.filePath === ''} title={cue.filePath === '' ? 'Choose the file' : cue.filePath} onPress={() => { void pick() }}>
      {cue.filePath === '' ? (kind === 'video' ? 'a video to choose' : 'a picture to choose') : cue.filePath.split(/[\\/]/).pop()}
    </Word>
  )
}

/**
 * Where a camera cue's picture comes from: one of this computer's cameras, by name, or a
 * stream on the network, by its address. The camera is kept twice — by name in the show, so
 * another computer finds the same one, and by this computer's own id for it.
 */
function CameraWords({ cue, kit }: { cue: CameraCue; kit: Kit }) {
  const { set, tok, setOpen } = kit
  const cameras = useOutputState(s => s.cameras)
  const here = cameras.choices[cue.id] ?? null
  const found = resolveCameraDevice({ deviceId: here?.deviceId ?? '', deviceName: cue.deviceName }, cameras.devices)
  const gone = cue.source === 'device' && cue.deviceName !== '' && cameras.listed && found === null
  const choose = (device: CameraDevice): void => {
    const unnamed = UNNAMED.has(cue.name) || cue.name === cue.deviceName
    set({ source: 'device', deviceName: device.label, ...(unnamed ? { name: device.label } : {}) })
    void window.cuerunner.output.chooseCamera(cue.id, device)
      .then(snapshot => useOutputState.getState().setCameras(snapshot))
      .catch(() => {})
    setOpen(null)
  }
  const list = (
    <span className="rd-pick rd-pick-list">
      {cameras.devices.map(device => (
        <button key={device.deviceId} data-on={cue.source === 'device' && found?.deviceId === device.deviceId} onClick={() => choose(device)}>{device.label}</button>
      ))}
      {gone && <button data-on="true" onClick={() => setOpen(null)}>{cue.deviceName}, not plugged in</button>}
      {!cameras.listed && <em>Open a screen to see this computer’s cameras</em>}
      {cameras.listed && cameras.devices.length === 0 && <em>No camera is plugged in</em>}
      <button data-on={cue.source === 'url'} onClick={() => { set({ source: 'url' }); setOpen('url') }}>a stream on the network</button>
    </span>
  )
  if (cue.source === 'url') {
    return <>{tok('camera', 'the stream', list)} at {tok('url', cue.url === '' ? <Unset>an address to type</Unset> : cue.url,
      <Text value={cue.url} placeholder="http://camera.local/stream.mjpg" onChange={url => set({ url: url.trim() })} />)}</>
  }
  const name = cue.deviceName === '' ? <Unset>a camera to choose</Unset>
    : gone ? <Unset title="This camera is not plugged in to this computer">{cue.deviceName}</Unset>
    : found?.label ?? cue.deviceName
  return <>{tok('camera', name, list)}</>
}

function PictureSentence({ cue, kit }: SentenceProps<VisualCue>) {
  const { set, tok, open, setOpen, wait, lead, then, more, delayClause, className } = kit
  const screens = useStore(s => s.videoOutputs)
  const picture = cue as VisualCue
  const first = screens.find(screen => screen.mirrorOf === undefined)
  const chosen = picture.outputId === '' ? first : screens.find(screen => screen.id === picture.outputId)
  // With no screen in the show there is nothing to choose between: the word is the way to
  // the page where one is added.
  const screenWord = screens.length === 0
    ? <Word className="rd-tok" empty title="Add a screen" onPress={() => useNav.getState().go('screens')}>a screen to add</Word>
    : tok('screen', chosen?.name ?? <Unset>a screen that is gone</Unset>, (
      <span className="rd-pick rd-pick-list">
        {screens.map(screen => (
          <button key={screen.id} data-on={screen.id === chosen?.id} onClick={() => { set({ outputId: screen.id === first?.id ? '' : screen.id }); setOpen(null) }}>{screen.name}</button>
        ))}
      </span>
    ))

  // A video's sound is an engine voice: a running one hears its level change as it is slid.
  const volume = (value: number): void => { set({ volume: value }); cueEngine.setLiveParameter(picture.id, 'volume', value) }
  const loops = picture.type === 'video' ? picture.loopCount : 0

  // A still picture or words stay up for a time, or until they are stopped.
  const timed = (picture.type === 'image' || picture.type === 'text') && (picture.duration > 0 || open === 'for')
  const fadesIn = picture.fadeInDuration > 0 || open === 'fadein' || open === 'how'
  const fadesOut = picture.fadeOutDuration > 0 || open === 'fadeout'
  // Words fade up over what is there; any other picture can dissolve from it instead.
  const how: ReactNode = picture.type === 'text' ? 'fading in' : tok('how', picture.crossfade ? 'dissolving in' : 'fading in', (
    <Pick
      value={picture.crossfade ? 'dissolve' : 'fade'}
      options={[{ value: 'fade', label: 'fading in over what is up' }, { value: 'dissolve', label: 'dissolving in from what is up' }]}
      onChange={value => { set({ crossfade: value === 'dissolve' }); setOpen(null) }}
    />
  ))

  const what: ReactNode = picture.type === 'video' ? <>{lead('Play')} <FileWord cue={picture} set={set} /></>
    : picture.type === 'image' ? <>{lead('Show')} <FileWord cue={picture} set={set} /></>
    : picture.type === 'text' ? <>{lead('Show')} the words <Words cue={picture} set={set} /></>
    : <>{lead('Show')} <CameraWords cue={picture} kit={kit} /></>
  return (
    <p className={className}>
      {wait}{what} on {screenWord}
      {picture.type === 'video' && <>
        {' '}at {tok('vol', percent(picture.volume), (
          <span className="rd-slide">
            <input type="range" min={0} max={1} step={0.01} value={picture.volume} onChange={e => volume(Number(e.currentTarget.value))} />
            {percent(picture.volume)}
          </span>
        ))} volume, {tok('loop', loops < 0 ? 'looping' : loops === 0 ? 'once' : `${loops + 1} times`, (
          <span className="rd-pick">
            <button data-on={loops === 0} onClick={() => { set({ loopCount: 0 }); setOpen(null) }}>once</button>
            <button data-on={loops < 0} onClick={() => { set({ loopCount: -1 }); setOpen(null) }}>looping until stopped</button>
            <Num value={loops > 0 ? loops + 1 : 2} unit="times through" min={2} step={1} onChange={value => set({ loopCount: Math.max(1, Math.round(value) - 1) })} />
          </span>
        ))}
      </>}
      {timed && <> for {tok('for', seconds(picture.duration), <Num value={picture.duration / 1000} unit="s" onChange={value => set({ duration: Math.round(value * 1000) })} />)}</>}
      {fadesIn && <>, {how} over {tok('fadein', seconds(picture.fadeInDuration),
        <Num value={picture.fadeInDuration / 1000} unit="s" onChange={value => set({ fadeInDuration: Math.round(value * 1000) })} />)}</>}
      {fadesOut && <>{fadesIn ? ' and out over ' : ', fading out over '}{tok('fadeout', seconds(picture.fadeOutDuration),
        <Num value={picture.fadeOutDuration / 1000} unit="s" onChange={value => set({ fadeOutDuration: Math.round(value * 1000) })} />)}</>}
      .{then}{more([
        delayClause,
        ...(picture.type === 'image' || picture.type === 'text' ? [{ id: 'for', label: 'A time to stay up', present: timed }] : []),
        { id: 'fadein', label: 'A fade in', present: fadesIn },
        { id: 'fadeout', label: 'A fade out at its end', present: fadesOut }
      ])}
    </p>
  )
}

/** The words of a text cue, typed where they stand in its sentence: as many lines as are wanted. */
function Words({ cue, set }: { cue: TextCue; set: Kit['set'] }) {
  return (
    <textarea
      className="rd-pc-words" value={cue.text} placeholder="The words to show" aria-label="The words to show" spellCheck rows={1}
      onChange={e => set({ text: e.currentTarget.value })}
      onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.blur() } }}
    />
  )
}

export const SENTENCES: SentenceMap = {
  light: LightSentence, video: PictureSentence, image: PictureSentence, text: PictureSentence, camera: PictureSentence
}
export const DETAILS: DetailsMap = {
  light: fresh(LightDetails), video: fresh(PictureDetails), image: fresh(PictureDetails), text: fresh(PictureDetails), camera: fresh(PictureDetails)
}
