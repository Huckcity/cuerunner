import { useStore } from '../store'
import { defaultPresenceSettings } from '../../../shared/show'
import { Ico } from './icons'
import { Row, Rows, Sheet } from './page'
import { useWords } from './words'
import { Standing, standingWords, Typed, TypedNum } from './SettingsParts'

// Network watch: sound gear that announces itself on the show network is listed on the
// Activity page, and the show is warned when one of them drops off.

const names = (text: string): string[] => text.split(',').map(entry => entry.trim()).filter(Boolean)

export function WatchSheet({ onClose }: { onClose: () => void }) {
  const presence = useStore(s => s.showSettings.presence)
  const update = useStore(s => s.updatePresenceSettings)
  const service = useStore(s => s.showServices.find(entry => entry.id === 'presence'))
  const { tok } = useWords()

  const standing = standingWords(service, presence.enabled)
  const usual = defaultPresenceSettings().services
  const asUsual = presence.services.length === usual.length && presence.services.every((entry, at) => entry === usual[at])
  const after = presence.goneAfterSeconds

  return (
    <Sheet title="Network watch" onClose={onClose} icon={<Ico name="radio" />} tone={standing.level === 'ok' ? 'ok' : standing.level === 'off' ? undefined : 'warn'}>
      <Standing level={standing.level} detail={standing.detail} on={presence.enabled} onSwitch={enabled => update({ enabled })} label="Network watch">
        {standing.words}
      </Standing>

      <Rows>
        <Row>
          It looks for {tok('kinds', asUsual ? 'Dante gear' : presence.services.join(', '), (
            <Typed
              value={presence.services.join(', ')} placeholder={usual.join(', ')}
              note="The names gear announces itself by (mDNS service types), with commas between."
              check={text => (names(text).length === 0 ? 'At least one is needed.' : null)}
              onKeep={text => update({ services: names(text) })}
            />
          ))} that announces itself on the network.
          <small>Stage boxes, interfaces and amps turn up on the Activity page by themselves.</small>
        </Row>
        <Row>
          One that has said nothing for {tok('gone', after >= 120 && after % 60 === 0 ? `${after / 60} minutes` : `${after} seconds`, (
            <TypedNum value={after} min={5} max={3600} unit="seconds" onKeep={goneAfterSeconds => update({ goneAfterSeconds })} />
          ))} counts as gone, and you are warned.
        </Row>
      </Rows>
    </Sheet>
  )
}
