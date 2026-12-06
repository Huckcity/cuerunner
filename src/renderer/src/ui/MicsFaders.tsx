import { useStore } from '../store'
import { placementFor } from '../utils/scenes'
import type { MicScene, RowMember } from '../../../shared/show'
import { Ico } from './icons'
import { faderOnDesk, sameMember } from './MicsBits'

// Which DCA a mic or a group is on in one scene, on a desk that is told. It lists the desk's
// DCAs with who is on each, so the scene's whole layout is read while one place is changed.

function Tick() {
  return (
    <svg className="rd-ico" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M3.5 8.5l3 3 6-7" /></svg>
  )
}

export function FaderPick({ scene, member, heading, micName, onMove, onAlso, onOff, onClose }: {
  scene: MicScene
  member: RowMember
  heading: string
  micName: (channelId: string) => string
  /** Puts it on this DCA instead of the one it is on; whoever was there takes its old place. */
  onMove: (dcaId: string) => void
  /** Puts it on this DCA as well. */
  onAlso: (dcaId: string) => void
  /** Takes it off this DCA, when it is on more than one. */
  onOff: (dcaId: string) => void
  onClose: () => void
}) {
  const cast = useStore(s => s.showSettings.cast)
  const desk = useStore(s => s.showSettings.desk)
  const allow = useStore(s => s.showSettings.scenes.allowDuplicateAssignment)
  const own = cast.dcas.filter(dca => { const held = placementFor(scene, dca.id); return held !== null && sameMember(held, member) })
  const deskSays = desk.profile === 'sq' ? 'An SQ' : 'An Avantis'
  const several = allow && own.length === 1

  return (
    <div className="rd-mx-faders">
      <p>{heading}</p>
      {cast.dcas.map((dca, index) => {
        const number = index + 1
        const held = placementFor(scene, dca.id)
        const mine = held !== null && sameMember(held, member)
        const group = held?.kind === 'ensemble' ? cast.ensembles.find(ensemble => ensemble.id === held.memberId) : undefined
        const shared = !mine && member.kind === 'channel' && group !== undefined && group.channelIds.includes(member.memberId)
        const who = held === null ? '' : held.kind === 'channel' ? micName(held.memberId) : group?.name ?? ''
        const there = faderOnDesk(desk, dca, index)
        const taken = held !== null && !mine
        const can = mine || (there && (!taken || own.length === 1))
        const press = (): void => {
          if (mine) { if (own.length > 1) onOff(dca.id); else onClose(); return }
          if (own.length === 1) { onMove(dca.id); onClose(); return }
          onAlso(dca.id)
          if (own.length === 0) onClose()
        }
        const title = !there ? `${deskSays} has no DCA ${number}`
          : mine ? (own.length > 1 ? `Take it off DCA ${number}` : `It is on DCA ${number}`)
            : taken ? (own.length === 1 ? `Swap places with ${who}` : `${who} is on DCA ${number}`)
              : own.length === 1 ? `Move it to DCA ${number}` : `Put it on DCA ${number}`
        return (
          <div className="rd-mx-fader" key={dca.id} data-on={mine} data-shared={shared} data-there={there}>
            <button disabled={!can} aria-pressed={mine} onClick={press} title={title}>
              <b>DCA {number}</b>
              <span>{!there ? 'not on the desk' : mine ? '' : shared ? `with ${who}` : who}</span>
              {mine && <Tick />}
            </button>
            {several && held === null && there && (
              <button className="rd-mx-also" onClick={() => onAlso(dca.id)} title={`On DCA ${number} as well`} aria-label={`On DCA ${number} as well`}><Ico name="plus" /></button>
            )}
          </div>
        )
      })}
    </div>
  )
}
