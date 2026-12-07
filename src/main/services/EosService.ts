import type { ServiceContext, ShowService } from '../bus/ServiceHost'
import type { ShowSettings } from '../../shared/show'
import { EOS_SERVICE_ID } from '../../shared/eos'
import {
  readEosChanLevel,
  readEosColor,
  readEosCommandText,
  readEosConfig,
  readEosCueExecute,
  readEosKey,
  readEosPaletteApply,
  readEosPushPatch,
  readEosRecordCue,
  readEosSubLevel
} from '../../shared/eosWire'
import { sharedEosClient, type EosClient } from '../eos/EosClient'

/**
 * First-party ETC Eos family console service.
 *
 * Configured via commands from `useEosBridge` (like `DmxService`), so editing lighting or
 * Eos settings never restarts unrelated show services. Incoming cue-fire events from the
 * console over TCP or UDP are published onto the ShowBus as `osc` events so both first-party
 * Eos triggers and raw OSC triggers react immediately.
 */
export class EosService implements ShowService {
  readonly id = EOS_SERVICE_ID
  readonly label = 'ETC Eos'
  readonly settingsSections = [] as const

  constructor(private readonly client: EosClient = sharedEosClient()) {}

  start(context: ServiceContext, _settings: ShowSettings): void {
    this.client.start({
      state: (state, detail, error) => context.setState(state, detail, error),
      alert: message => context.bus.alert('warning', this.id, message),
      onCueFire: (cueList, cueNumber, label, from) => {
        context.bus.publish({
          kind: 'osc',
          at: Date.now(),
          from,
          address: `/eos/out/event/cue/${cueList}/${cueNumber}/fire`,
          args: label === '' ? [] : [{ type: 's', value: label }]
        })
      }
    })
  }

  stop(): void {
    this.client.stop()
  }

  async command(action: string, payload?: unknown): Promise<unknown> {
    switch (action) {
      case 'configure':
        this.client.configure(readEosConfig(payload))
        return null
      case 'state':
        return this.client.snapshot()
      case 'sync':
        return this.client.syncShow()
      case 'ping':
        return this.client.ping()
      case 'executeCue':
        this.client.executeCue(readEosCueExecute(payload))
        return null
      case 'command':
        this.client.sendCommand(readEosCommandText(payload))
        return null
      case 'chanLevel': {
        const req = readEosChanLevel(payload)
        this.client.setChannelLevels(req.channels, req.level)
        return null
      }
      case 'chanColor': {
        const req = readEosColor(payload)
        this.client.setChannelColor(req.channels, req.hue, req.saturation)
        return null
      }
      case 'applyPalette': {
        const req = readEosPaletteApply(payload)
        this.client.applyColorPalette(req.channels, req.palette)
        return null
      }
      case 'subLevel': {
        const req = readEosSubLevel(payload)
        this.client.setSubLevel(req.sub, req.level)
        return null
      }
      case 'key':
        this.client.pressKey(readEosKey(payload))
        return null
      case 'pushPatch':
        this.client.pushPatch(readEosPushPatch(payload))
        return null
      case 'recordCue':
        this.client.recordCue(readEosRecordCue(payload))
        return null
      default:
        throw new Error(`ETC Eos has no action "${action}"`)
    }
  }
}
