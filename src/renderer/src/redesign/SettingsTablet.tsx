import { useState } from 'react'
import { useStore } from '../store'
import type { CompanionSettings, ServiceStatus } from '../../../shared/show'
import { Ico } from './icons'
import { Row, Rows, Sheet } from './page'
import { useWords } from './words'
import { Caution, newCode, Standing, standingWords, Typed, TypedNum } from './SettingsParts'
import { reachable, useNetworks } from './SettingsRemote'
import { Qr } from './SettingsQr'

// Tablet view: the running order and the script on a tablet or phone, which watches and
// cannot press anything. What matters here is the address somebody types or scans.

/** Turning it on gives it a code when it has none: without one it serves nobody. */
export function tabletOn(companion: CompanionSettings, enabled: boolean): Partial<CompanionSettings> {
  return enabled && companion.token === '' ? { enabled, token: newCode() } : { enabled }
}

/** The address a tablet opens: the one being served, or the one that will be. */
function addressOf(service: ServiceStatus | undefined, companion: CompanionSettings, addresses: string[]): string {
  const serving = service?.state === 'running' ? /https?:\/\/\S+/.exec(service.detail)?.[0] : undefined
  return serving ?? `http://${addresses[0] ?? '127.0.0.1'}:${companion.port}/?token=${companion.token}`
}

export function TabletSheet({ onClose }: { onClose: () => void }) {
  const companion = useStore(s => s.showSettings.companion)
  const update = useStore(s => s.updateCompanionSettings)
  const service = useStore(s => s.showServices.find(entry => entry.id === 'companion'))
  const { state } = useNetworks()
  const { tok } = useWords()
  const [copied, setCopied] = useState(false)

  const standing = standingWords(service, companion.enabled)
  const address = addressOf(service, companion, reachable(state))
  const open = companion.enabled && companion.token !== ''
  const copy = (): void => {
    void navigator.clipboard.writeText(address).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }).catch(() => {})
  }

  return (
    <Sheet title="Tablet view" onClose={onClose} icon={<Ico name="tablet" />} tone={standing.level === 'ok' ? 'ok' : standing.level === 'off' ? undefined : 'warn'}>
      <Standing
        level={standing.level} detail={standing.level === 'ok' ? '' : standing.detail}
        on={companion.enabled} onSwitch={enabled => update(tabletOn(companion, enabled))} label="Tablet view"
      >
        {standing.level === 'ok' ? 'On. A tablet can follow the show.' : standing.words}
      </Standing>

      {companion.enabled && companion.token === '' && (
        <Caution action={<button className="rd-btn" onClick={() => update({ token: newCode() })}>Make a code</button>}>
          It has no code, so nobody can join.
        </Caution>
      )}

      {open && (
        <div className="rd-st-join">
          <Qr text={address} label="The tablet address, as a square to scan" />
          <div>
            <p>On a tablet or phone on the same network, scan this or open</p>
            <code>{address}</code>
            <button className="rd-btn" onClick={copy}><Ico name={copied ? 'check' : 'copy'} />{copied ? 'Copied' : 'Copy the address'}</button>
          </div>
        </div>
      )}

      <Rows>
        <Row actions={<button className="rd-btn" onClick={() => update({ token: newCode() })}>New code</button>}>
          The code in the address is {tok('code', companion.token === '' ? 'not set' : companion.token, (
            <Typed value={companion.token} placeholder="A word or a few letters" narrow onKeep={token => update({ token })} />
          ))}.
          <small>Changing it turns away every tablet that has the old address.</small>
        </Row>
        <Row>
          It is served on port {tok('port', companion.port, <TypedNum value={companion.port} min={1} max={65535} onKeep={port => update({ port })} />)}.
        </Row>
      </Rows>
      <p className="rd-say-soft">A tablet watches the running order and the script. Nothing on it can fire a cue.</p>
    </Sheet>
  )
}
