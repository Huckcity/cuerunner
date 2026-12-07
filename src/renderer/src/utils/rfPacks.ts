import type { DeviceState, RfPack, RfThresholds, ShowAlert } from '../../../shared/show'

const RF_DEVICE_PREFIX = 'rf:'

export type RfPackState = 'ok' | 'low' | 'critical' | 'offline' | 'silent' | 'unpatched'

/**
 * The pack alarms the Packs page keeps in front of the cards: every critical one, and the newest
 * of the rest in whatever room is left of three lines. A pack that has to come off its performer
 * is never pushed out of sight by three later warnings. In the order they were raised.
 */
export function packAlertsShown(alerts: ShowAlert[], lines = 3): ShowAlert[] {
  const packs = alerts.filter(isRfAlert)
  const critical = packs.filter(alert => alert.level === 'critical')
  const room = Math.max(0, lines - critical.length)
  const rest = packs.filter(alert => alert.level !== 'critical')
  const kept = new Set([...critical, ...(room === 0 ? [] : rest.slice(-room))])
  return packs.filter(alert => kept.has(alert))
}

/** True for an alarm raised against a wireless channel rather than the wider show. */
export function isRfAlert(alert: ShowAlert): boolean {
  return alert.deviceId?.startsWith(RF_DEVICE_PREFIX) ?? false
}

// dBm is negative and the useful band is narrow: -90 is open circuit and -40 is the
// transmitter sitting on the receiver's antenna. Pinning the window keeps two packs
// comparable at a glance instead of rescaling the bars per row. Whole percents only:
// the bar and the number beside it must not disagree over floating-point dust.
export function rfPercent(dbm: number): number {
  return Math.round(Math.min(100, Math.max(0, ((dbm + 90) / 50) * 100)))
}

/**
 * A pack's band, first match wins. No channel at all is unpatched — a patch waiting to
 * be made, not an alarm. A channel nothing has reported for is silent: the pack exists
 * and is assigned, and hearing nothing from it is a fact rather than a verdict. An
 * offline device is the service's own verdict — it already waited out
 * `offlineAfterSeconds` — so the panel does no ageing of its own. A pack that is present
 * but in trouble is critical, and one the device itself says is unusable — a key that does not
 * match — is critical whatever its battery says.
 */
export function packState(
  pack: RfPack,
  device: DeviceState | undefined,
  thresholds: RfThresholds
): RfPackState {
  if (!pack.channelId) return 'unpatched'
  // Assigned but nothing heard yet: the honest reading is "waiting", not "unpatched" —
  // the pack exists and someone is wearing it.
  if (!device) return 'silent'
  if (!device.online) return 'offline'
  if (device.battery && device.battery.percent <= thresholds.batteryCritical) return 'critical'
  if (device.warnings?.some(warning => warning.critical)) return 'critical'
  if (
    (device.battery && device.battery.percent <= thresholds.batteryWarning) ||
    (device.warnings && device.warnings.length > 0) ||
    (device.rf && (device.rf.weak ?? device.rf.level <= thresholds.rfWarningDbm))
  ) {
    return 'low'
  }
  return 'ok'
}
