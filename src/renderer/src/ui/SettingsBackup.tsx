import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { MAX_TIMEOUT_MS, MIN_TIMEOUT_MS, type RedundancySettings, type RedundancyStatus } from '../../../shared/redundancy'
import { Lamp, Part, Row, Rows, Sheet, type Level } from './page'
import { Pick, seconds, useWords } from './words'
import { Caution, newCode, Standing, standingWords, Typed, TypedNum } from './SettingsParts'

// Backup machine: a second computer on the same show, ready to carry it on where this one
// stopped. Its set-up is this computer's own and is not in the show file: both computers
// open the same file, and they must not read the same answer to "which one am I".

/** This computer's half of the pair, and the way to change it. */
export function useBackup(): { settings: RedundancySettings | null; update: (patch: Partial<RedundancySettings>) => void; failed: string | null } {
  const settings = useStore(s => s.redundancySettings)
  const keep = useStore(s => s.setRedundancySettings)
  /** Why the last change was not taken, if it was not. */
  const [failed, setFailed] = useState<string | null>(null)
  const update = (patch: Partial<RedundancySettings>): void => {
    setFailed(null)
    window.cuerunner.redundancy.configure(patch).then(
      result => {
        // What the computer accepted is what stands: a port out of range comes back as the
        // port it has.
        keep(result.settings)
        if (!result.ok && result.error) setFailed(result.error)
      },
      error => setFailed(error instanceof Error ? error.message : String(error))
    )
  }
  return { settings, update, failed }
}

function PairGlyph() {
  return (
    <svg className="rd-ico" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M1.5 3h6v4.5h-6zM3 10h3M4.5 7.5V10M8.5 8.5h6V13h-6zM10 15.5h3M11.5 13v2.5" />
    </svg>
  )
}

/**
 * What is known about the other computer. One that was answering when this one last spoke of
 * it is answering; the silence is counted only for one that has gone quiet, where it grows.
 */
function partner(status: RedundancyStatus): { level: Level; words: string } {
  const peer = status.peer
  if (!peer) return { level: 'look', words: 'Nothing has answered yet.' }
  const what = `${peer.name}, the ${peer.role === 'live' ? 'live one' : 'standby'},`
  if (!peer.alive) {
    const silence = peer.silentMs + (Date.now() - status.at)
    return { level: 'broken', words: `${what} has gone quiet. Last heard ${(silence / 1000).toFixed(1)} seconds ago.` }
  }
  return { level: 'ok', words: `${what} is answering${peer.running > 0 ? ` and running ${peer.running === 1 ? '1 cue' : `${peer.running} cues`}` : ''}.` }
}

export function BackupSheet({ onClose }: { onClose: () => void }) {
  const { settings, update, failed } = useBackup()
  const status = useStore(s => s.redundancy)
  const service = useStore(s => s.showServices.find(entry => entry.id === 'redundancy'))
  const { tok, setOpen } = useWords()
  // The silence since the other one last spoke moves by itself, so the sheet keeps the clock.
  const [, setTick] = useState(0)

  useEffect(() => {
    const timer = setInterval(() => setTick(tick => tick + 1), 500)
    // The window only hears of the pair when something changes, so a quiet pair would read
    // as "waiting" here. The computer is asked how it stands now.
    window.cuerunner.show.command('redundancy', 'status')
      .then(result => {
        if (result.ok && result.result && typeof result.result === 'object') {
          useStore.getState().applyShowEvents([{ kind: 'redundancy', at: Date.now(), status: result.result as RedundancyStatus }])
        }
      })
      .catch(() => {})
    return () => clearInterval(timer)
  }, [])

  if (settings === null) {
    return <Sheet title="Backup machine" onClose={onClose} icon={<PairGlyph />}><p className="rd-say-soft">Reading this computer’s settings…</p></Sheet>
  }

  const standing = standingWords(service, settings.enabled)
  const paired = status !== null && status.enabled
  const command = (action: 'takeover' | 'release'): void => { void window.cuerunner.show.command('redundancy', action).catch(() => {}) }
  const other = paired ? partner(status) : null

  return (
    <Sheet title="Backup machine" onClose={onClose} icon={<PairGlyph />} tone={standing.level === 'ok' ? 'ok' : standing.level === 'off' ? undefined : 'warn'}>
      <Standing level={standing.level} detail={paired ? '' : standing.detail} on={settings.enabled} onSwitch={enabled => update({ enabled })} label="Backup machine">
        {settings.enabled ? standing.words : 'Off. This computer runs the show on its own.'}
      </Standing>

      {failed !== null && <Caution>That was not taken: {failed}</Caution>}
      {settings.enabled && settings.token === '' && (
        <Caution action={<button className="rd-btn" onClick={() => update({ token: newCode() })}>Make a code</button>}>
          The pair has no code. Without one, any machine that finds this port can claim the show. Use the same code on both computers.
        </Caution>
      )}

      {paired && (
        <Part title="Where the pair stands">
          <div className="rd-st-pair">
            <p><Lamp level={status.driving ? 'ok' : 'off'} />{status.name} (this computer) is {status.driving ? 'running the show' : 'standing by'}{status.listening ? '' : ', and is not listening'}.</p>
            {other !== null && <p><Lamp level={other.level} />{other.words}</p>}
            {status.peer && (
              <p>
                <Lamp level={status.peer.inSync ? 'ok' : 'look'} />
                {status.peer.inSync ? 'Both have the same show open.' : `The two shows differ: ${status.peer.note}`}
                {status.peer.prepared > 0 && ` ${status.peer.prepared === 1 ? '1 file is' : `${status.peer.prepared} files are`} ready to play there.`}
              </p>
            )}
            {status.lastEvent && <small>{status.lastEvent}</small>}
          </div>
          {!status.driving && (
            <button className="rd-btn rd-st-take" onClick={() => command('takeover')} disabled={status.peer === null}>Take the show over now</button>
          )}
          {status.driving && status.role === 'standby' && (
            <button className="rd-btn rd-st-take" onClick={() => command('release')}>Give the show back</button>
          )}
        </Part>
      )}
      {!paired && settings.enabled && (
        <p className="rd-say-soft">Waiting to hear how the pair stands. If another program holds the port, the Activity page says so.</p>
      )}

      <Part title="This computer">
        <Rows>
          <Row>
            It is called {tok('name', settings.name || 'no name', (
              <Typed value={settings.name} placeholder="desk-a" narrow check={text => (text === '' ? 'It needs a name the other one can show.' : null)} onKeep={name => update({ name })} />
            ))} and is the {tok('role', settings.role === 'live' ? 'live one' : 'standby', (
              <Pick
                value={settings.role}
                options={[{ value: 'live', label: 'The live one: it runs the show' }, { value: 'standby', label: 'The standby: it follows the other one' }]}
                onChange={role => { update({ role }); setOpen(null) }}
              />
            ))}.
          </Row>
          <Row>
            If the other one stops, it {tok('takeover', settings.takeover === 'auto' ? 'takes the show over by itself' : 'tells me, and waits to be told', (
              <Pick
                value={settings.takeover}
                options={[{ value: 'manual', label: 'Tells me, and waits to be told to take the show' }, { value: 'auto', label: 'Takes the show over by itself' }]}
                onChange={takeover => { update({ takeover }); setOpen(null) }}
              />
            ))}.
          </Row>
          <Row>
            The other one counts as stopped after {tok('timeout', seconds(settings.timeoutMs), (
              <TypedNum value={settings.timeoutMs} min={MIN_TIMEOUT_MS} max={MAX_TIMEOUT_MS} scale={1000} unit="seconds" onKeep={timeoutMs => update({ timeoutMs })} />
            ))} of silence.
          </Row>
        </Rows>
      </Part>

      <Part title="How the two find each other">
        <Rows>
          <Row>
            This one listens on port {tok('port', settings.port, <TypedNum value={settings.port} min={1} max={65535} onKeep={port => update({ port })} />)}.
          </Row>
          <Row>
            The other one is at {tok('peer', settings.peerHost === '' ? 'wherever it calls from' : settings.peerHost, (
              <Typed value={settings.peerHost} placeholder="10.0.0.9" narrow note="Its address. Leave it empty to wait for the other one to call." onKeep={peerHost => update({ peerHost })} />
            ))}, port {tok('peer-port', settings.peerPort, <TypedNum value={settings.peerPort} min={1} max={65535} onKeep={peerPort => update({ peerPort })} />)}.
          </Row>
          <Row actions={<button className="rd-btn" onClick={() => update({ token: newCode() })}>New code</button>}>
            Both use the code {tok('code', settings.token === '' ? 'not set' : settings.token, (
              <Typed value={settings.token} placeholder="The same on both computers" narrow onKeep={token => update({ token })} />
            ))}.
          </Row>
        </Rows>
        <p className="rd-say-soft">All of this is kept on this computer and does not travel with the show. Set the other computer up the same way, as the other half.</p>
      </Part>
    </Sheet>
  )
}
