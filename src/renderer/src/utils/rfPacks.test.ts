// How a pack stands, worked out from what its channel last reported. The Packs page sorts
// and colours by this, so the precedence is held here: a pack nothing has been heard from
// is not the same as one with no receiver, a receiver's own verdict on its link outranks
// the show's line, and a complaint that makes a pack unusable outranks a full battery.
import { describe, it, expect } from 'vitest'
import { isRfAlert, packAlertsShown, packState, rfPercent } from './rfPacks'
import { defaultRfThresholds } from '../../../shared/show'
import type { DeviceState, RfPack, ShowAlert } from '../../../shared/show'

const AT = 1_700_000_000_000
const THRESHOLDS = defaultRfThresholds()

function pack(overrides: Partial<RfPack> = {}): RfPack {
  return { id: 'p-1', label: 'Pack 1', channelId: 'ch-1', performerId: null, notes: '', ...overrides }
}

function device(overrides: Partial<DeviceState> = {}): DeviceState {
  return { id: 'rf:ch-1', service: 'rf', name: 'Pack 1', online: true, lastSeen: AT, ...overrides }
}

function alert(overrides: Partial<ShowAlert> = {}): ShowAlert {
  return { id: 1, at: AT, level: 'critical', source: 'rf', message: 'Pack 1 is down to 5%', ...overrides }
}

describe('packState', () => {
  it('is unpatched without a channel to listen to', () => {
    expect(packState(pack({ channelId: null }), undefined, THRESHOLDS)).toBe('unpatched')
    expect(packState(pack({ channelId: null }), device(), THRESHOLDS)).toBe('unpatched')
  })

  it('is silent while the channel it is assigned to has not reported', () => {
    // The rack may still be booting and the transmitter may be switched off; either way
    // the pack is assigned and nobody is hearing it, which is not the same as unpatched.
    expect(packState(pack(), undefined, THRESHOLDS)).toBe('silent')
  })

  it('is offline when the device says so, whatever its battery', () => {
    expect(packState(pack(), device({ online: false }), THRESHOLDS)).toBe('offline')
    expect(packState(pack(), device({ online: false, battery: { percent: 3 } }), THRESHOLDS)).toBe('offline')
  })

  it('is critical at or below the battery floor', () => {
    expect(packState(pack(), device({ battery: { percent: 10 } }), THRESHOLDS)).toBe('critical')
    expect(packState(pack(), device({ battery: { percent: 9 } }), THRESHOLDS)).toBe('critical')
  })

  it('is low on a weak battery or a weak signal', () => {
    expect(packState(pack(), device({ battery: { percent: 25 } }), THRESHOLDS)).toBe('low')
    expect(packState(pack(), device({ rf: { level: -75, unit: 'dBm' } }), THRESHOLDS)).toBe('low')
  })

  it('is ok when every reading is healthy', () => {
    expect(packState(pack(), device({ battery: { percent: 80 }, rf: { level: -50, unit: 'dBm' } }), THRESHOLDS)).toBe('ok')
    // No reading to pull it down: an unmeasured pack is not a warning.
    expect(packState(pack(), device(), THRESHOLDS)).toBe('ok')
  })
})

describe('packState, what the device complains of', () => {
  it('is critical for a complaint that makes the pack unusable, whatever its battery says', () => {
    const keys = device({ battery: { percent: 90 }, warnings: [{ text: 'encryption error — no audio', critical: true }] })
    expect(packState(pack(), keys, THRESHOLDS)).toBe('critical')
  })

  it('is low for a complaint worth knowing about, and ok again without it', () => {
    expect(packState(pack(), device({ warnings: [{ text: 'audio clipping' }] }), THRESHOLDS)).toBe('low')
    expect(packState(pack(), device({ warnings: [] }), THRESHOLDS)).toBe('ok')
  })
})

describe('packState, a source\'s own verdict', () => {
  it('trusts a receiver that says its link is fine over the show\'s dBm line', () => {
    expect(packState(pack(), device({ rf: { level: -90, unit: 'dBm', weak: false } }), THRESHOLDS)).toBe('ok')
  })

  it('trusts a receiver that says its link is weak over a strong-looking number', () => {
    expect(packState(pack(), device({ rf: { level: -40, unit: 'dBm', weak: true } }), THRESHOLDS)).toBe('low')
  })

  it('falls back to the show\'s line when the source gave no verdict', () => {
    expect(packState(pack(), device({ rf: { level: -90, unit: 'dBm' } }), THRESHOLDS)).toBe('low')
    expect(packState(pack(), device({ rf: { level: -60, unit: 'dBm' } }), THRESHOLDS)).toBe('ok')
  })
})

describe('rfPercent', () => {
  it('reads the dBm window pinned at both ends', () => {
    expect(rfPercent(-90)).toBe(0)
    expect(rfPercent(-62)).toBe(56)
    expect(rfPercent(-40)).toBe(100)
    expect(rfPercent(-115)).toBe(0)
    expect(rfPercent(-10)).toBe(100)
  })
})

describe('isRfAlert', () => {
  it('is an alarm raised against a wireless channel, and no other', () => {
    expect(isRfAlert(alert({ deviceId: 'rf:ch-1' }))).toBe(true)
    // The service's own trouble names no channel, and another service's device is not a pack.
    expect(isRfAlert(alert())).toBe(false)
    expect(isRfAlert(alert({ deviceId: 'shure:1' }))).toBe(false)
  })
})

describe('the pack alarms kept in front of the cards', () => {
  const alarm = (id: number, level: ShowAlert['level'], deviceId = 'rf:1'): ShowAlert =>
    ({ id, at: AT + id, level, source: 'rf', message: `alarm ${id}`, deviceId })
  const ids = (alerts: ShowAlert[]): number[] => packAlertsShown(alerts).map(alert => alert.id)

  it('keeps the newest three, in the order they were raised', () => {
    expect(ids([alarm(1, 'warning'), alarm(2, 'warning'), alarm(3, 'warning'), alarm(4, 'warning')])).toEqual([2, 3, 4])
  })

  it('never lets later warnings push a critical one out of sight', () => {
    expect(ids([alarm(1, 'critical'), alarm(2, 'warning'), alarm(3, 'warning'), alarm(4, 'warning')])).toEqual([1, 3, 4])
  })

  it('shows every critical one, however many, before any warning', () => {
    const alerts = [alarm(1, 'critical'), alarm(2, 'critical'), alarm(3, 'warning'), alarm(4, 'critical'), alarm(5, 'critical')]
    expect(ids(alerts)).toEqual([1, 2, 4, 5])
  })

  it('leaves out alarms that are not about a pack', () => {
    expect(ids([alarm(1, 'critical', 'desk'), alarm(2, 'warning')])).toEqual([2])
  })
})
