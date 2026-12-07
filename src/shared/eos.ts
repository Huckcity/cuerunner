// ETC Eos family console integration and Magic Sheets data model.
//
// Everything here is pure data and pure functions, shared between main (EosService), the
// window (Lights Magic Sheet + Eos cues + triggers) and tests. No socket, clock or store.
//
// Protocol paths follow ETC's Eos v3.3.x OSC Dictionary (TCP OSC 1.1 SLIP on port 3032,
// TCP OSC 1.0 4-byte length-prefixed on port 3032, and UDP OSC on 8000/8001).

export const EOS_SERVICE_ID = 'eos'

export const EOS_DEFAULT_TCP_PORT = 3032
export const EOS_DEFAULT_UDP_TX_PORT = 8000
export const EOS_DEFAULT_UDP_RX_PORT = 8001
export const EOS_DEFAULT_USER = 1

export const EOS_LIMITS = {
  sheets: 32,
  objectsPerSheet: 512,
  maxChannel: 99999,
  maxLabelLength: 128,
  maxCommandLength: 512,
  maxCsvBytes: 2 * 1024 * 1024,
  maxCueLists: 100,
  maxCues: 4096,
  maxGroups: 512,
  maxPalettes: 512,
  maxSubs: 256,
  maxMacros: 512,
  maxPatch: 4096,
  coordRange: 4000,
  minSize: 20,
  maxSize: 1600
} as const

/** How Cuerunner speaks OSC to an ETC Eos console. */
export type EosTransport = 'tcp-slip' | 'tcp-len' | 'udp'

export const EOS_TRANSPORTS: readonly EosTransport[] = ['tcp-slip', 'tcp-len', 'udp']

/** First-party ETC Eos connection settings, saved inside `lighting.eos` when enabled or edited. */
export interface EosSettings {
  enabled: boolean
  /** Console IP or hostname (e.g. `10.101.90.101` or `127.0.0.1` for Eos Nomad). */
  host: string
  transport: EosTransport
  /** Console OSC port: 3032 for TCP (SLIP / OSC 1.0), 8000 for UDP RX. */
  port: number
  /** Local UDP receive port when transport is `udp` (Eos TX port, usually 8001). */
  rxPort: number
  /** Eos user ID for command-line isolation (0 = current, 1 = default user). */
  user: number
  /** Whether Magic Sheet fader and colour edits also drive Eos channels live. */
  syncLevels: boolean
}

export function defaultEosSettings(): EosSettings {
  return {
    enabled: false,
    host: '127.0.0.1',
    transport: 'tcp-slip',
    port: EOS_DEFAULT_TCP_PORT,
    rxPort: EOS_DEFAULT_UDP_RX_PORT,
    user: EOS_DEFAULT_USER,
    syncLevels: true
  }
}

export function isDefaultEos(eos: EosSettings | undefined): boolean {
  if (eos === undefined) return true
  const def = defaultEosSettings()
  return (
    eos.enabled === def.enabled &&
    eos.host === def.host &&
    eos.transport === def.transport &&
    eos.port === def.port &&
    eos.rxPort === def.rxPort &&
    eos.user === def.user &&
    eos.syncLevels === def.syncLevels
  )
}

export function defaultPortForEosTransport(transport: EosTransport): number {
  return transport === 'udp' ? EOS_DEFAULT_UDP_TX_PORT : EOS_DEFAULT_TCP_PORT
}

// ─── Magic Sheets ─────────────────────────────────────────────────────────────

export type FixtureSymbol =
  | 'par'
  | 'spot'
  | 'wash'
  | 'fresnel'
  | 'mover'
  | 'bar'
  | 'strip'
  | 'cyc'
  | 'dimmer'

export const FIXTURE_SYMBOLS: readonly FixtureSymbol[] = [
  'par', 'spot', 'wash', 'fresnel', 'mover', 'bar', 'strip', 'cyc', 'dimmer'
]

export type MagicSheetItemKind =
  | 'fixture'
  | 'group'
  | 'palette'
  | 'sub'
  | 'cue'
  | 'macro'
  | 'bar'
  | 'label'

export const MAGIC_SHEET_ITEM_KINDS: readonly MagicSheetItemKind[] = [
  'fixture', 'group', 'palette', 'sub', 'cue', 'macro', 'bar', 'label'
]

/** One object placed on a 2D Magic Sheet canvas. */
export interface MagicSheetItem {
  id: string
  kind: MagicSheetItemKind
  x: number
  y: number
  w: number
  h: number
  rotation?: number
  label?: string
  /** Optional colour swatch (`#rrggbb`) for palettes, bars or labels. */
  color?: string
  fixtureId?: string
  groupId?: string
  eosGroup?: number
  eosPalette?: number
  eosSub?: number
  eosCueList?: string
  eosCueNumber?: string
  eosMacro?: number
}

/** A named 2D Magic Sheet view of the rig and console controls. */
export interface MagicSheet {
  id: string
  name: string
  objects: MagicSheetItem[]
}

// ─── First-party Eos Cue ──────────────────────────────────────────────────────

export type EosAction = 'fireCue' | 'go' | 'back' | 'stop' | 'macro' | 'sub' | 'command'

export const EOS_ACTIONS: readonly EosAction[] = [
  'fireCue', 'go', 'back', 'stop', 'macro', 'sub', 'command'
]

// ─── Live Console Snapshot ────────────────────────────────────────────────────

/** One patched channel as read from Eos `/eos/get/patch` or an Eos CSV export. */
export interface EosPatchedChannel {
  channel: number
  part: number
  uid: string
  label: string
  manufacturer: string
  model: string
  /** 1-based universe; 0 means unpatched address. */
  universe: number
  /** 1-based DMX slot (1–512); 0 means unpatched. */
  address: number
  intensityAddress: number
  /** Live intensity level, 0–100. */
  level: number
  gel: string
  text1: string
  text2: string
}

export interface EosGroupInfo {
  number: number
  label: string
  channels: number[]
}

export interface EosCueInfo {
  list: number
  number: string
  label: string
  durationMs: number
  scene: string
  notes: string
}

export interface EosPaletteInfo {
  number: number
  label: string
}

export interface EosSubInfo {
  number: number
  label: string
  /** 0–1. */
  level: number
}

export interface EosMacroInfo {
  number: number
  label: string
}

/** Everything the main Eos service knows about the console right now. */
export interface EosLiveState {
  connected: boolean
  version: string
  host: string
  transport: EosTransport
  activeCue: string
  pendingCue: string
  commandLine: string
  commandError: boolean
  activeChannels: string
  syncing: boolean
  lastSyncAt: number | null
  error: string | null
  patch: EosPatchedChannel[]
  groups: EosGroupInfo[]
  cues: EosCueInfo[]
  palettes: EosPaletteInfo[]
  subs: EosSubInfo[]
  macros: EosMacroInfo[]
  /** Live channel intensities reported by Eos, keyed by Eos channel number (0–100). */
  channelLevels: Record<number, number>
}

export function emptyEosLiveState(eos: EosSettings = defaultEosSettings()): EosLiveState {
  return {
    connected: false,
    version: '',
    host: eos.host,
    transport: eos.transport,
    activeCue: '',
    pendingCue: '',
    commandLine: '',
    commandError: false,
    activeChannels: '',
    syncing: false,
    lastSyncAt: null,
    error: null,
    patch: [],
    groups: [],
    cues: [],
    palettes: [],
    subs: [],
    macros: [],
    channelLevels: {}
  }
}

// ─── Address & Protocol Helpers ───────────────────────────────────────────────

/**
 * Parses an ETC Eos DMX address: either `"2/15"` (`universe/slot`) or an absolute 1-based DMX
 * slot (`527` → universe 2, slot 15). Returns null for 0, empty or unparseable values.
 */
export function parseEosAddress(raw: number | string | null | undefined): { universe: number; address: number } | null {
  if (raw === null || raw === undefined) return null
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 1) return null
    const whole = Math.floor(raw)
    const universe = Math.floor((whole - 1) / 512) + 1
    const address = ((whole - 1) % 512) + 1
    if (universe < 1 || universe > 63999) return null
    return { universe, address }
  }
  const trimmed = raw.trim()
  if (trimmed === '' || trimmed === '0') return null
  const slash = /^(\d+)\s*\/\s*(\d+)$/.exec(trimmed)
  if (slash !== null) {
    const universe = Number(slash[1])
    const address = Number(slash[2])
    if (Number.isInteger(universe) && universe >= 1 && universe <= 63999 && Number.isInteger(address) && address >= 1 && address <= 512) {
      return { universe, address }
    }
    return null
  }
  if (/^\d+$/.test(trimmed)) return parseEosAddress(Number(trimmed))
  return null
}

/** Eos `"universe/address"` spelling, e.g. `1/15`, `2/1`. */
export function formatEosAddress(universe: number, address: number): string {
  return `${universe}/${address}`
}

/**
 * Parses an Eos channel range list such as `"1-4, 7, 10 Thru 12"` into sorted unique channel
 * numbers, bounded to prevent runaway ranges from a malformed string.
 */
export function parseEosChannelList(text: string, maxCount = 512): number[] {
  const out = new Set<number>()
  const normalised = text.replace(/\bthru\b/gi, '-').replace(/\s*-\s*/g, '-')
  for (const part of normalised.split(/[,;+\s]+/)) {
    const token = part.trim()
    if (token === '') continue
    const range = /^(\d+)\s*-\s*(\d+)$/.exec(token)
    if (range !== null) {
      const a = Number(range[1])
      const b = Number(range[2])
      if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || b < 1) continue
      const low = Math.min(a, b)
      const high = Math.max(a, b)
      for (let ch = low; ch <= high && out.size < maxCount; ch++) {
        if (ch <= EOS_LIMITS.maxChannel) out.add(ch)
      }
      continue
    }
    const single = /^(\d+)$/.exec(token)
    if (single !== null) {
      const ch = Number(single[1])
      if (Number.isInteger(ch) && ch >= 1 && ch <= EOS_LIMITS.maxChannel && out.size < maxCount) out.add(ch)
    }
  }
  return [...out].sort((a, b) => a - b)
}

/** Normalises a cue list / cue number token for Eos OSC paths. */
export function cleanEosCueToken(raw: string): string {
  return raw.trim().replace(/[^0-9.]/g, '')
}

/** The OSC path to fire a cue on Eos: `/eos/cue/<list>/<cue>/fire`. */
export function eosCueFirePath(cueList: string, cueNumber: string): string | null {
  const cue = cleanEosCueToken(cueNumber)
  if (cue === '') return null
  const list = cleanEosCueToken(cueList) || '1'
  return `/eos/cue/${list}/${cue}/fire`
}

/**
 * Parses an Eos cue-fired OSC event path into `{ cueList, cueNumber }`.
 * Recognises both `/eos/out/event/cue/<list>/<cue>/fire` (Eos native) and
 * `/eos/cue/<list>/<cue>/fire` (direct fire mirror).
 */
export function parseEosCueFireEvent(address: string): { cueList: string; cueNumber: string } | null {
  const out = /^\/eos\/out\/event\/cue\/([^/]+)\/([^/]+)\/fire$/.exec(address)
  if (out !== null) return { cueList: out[1], cueNumber: out[2] }
  const direct = /^\/eos\/cue\/([^/]+)\/([^/]+)\/fire$/.exec(address)
  if (direct !== null) return { cueList: direct[1], cueNumber: direct[2] }
  return null
}

/**
 * Builds Eos command-line strings to patch a channel and update its label on the console.
 * Uses Blind Patch so Live stage output is not interrupted while patching.
 */
export function buildEosPatchCommands(channel: number, universe: number, address: number, label: string): string[] {
  const safeLabel = label.replace(/[\r\n#]/g, ' ').trim().slice(0, EOS_LIMITS.maxLabelLength)
  const cmds = [
    `Patch Chan ${channel} Address ${formatEosAddress(universe, address)} #`
  ]
  if (safeLabel !== '') {
    cmds.push(`Chan ${channel} Label ${safeLabel} #`)
  }
  return cmds
}

/** Converts 0–1 RGB into Eos `/eos/color/hs` arguments: `[hueDegrees (0–360), saturationPercent (0–100)]`. */
export function rgbToHs(r: number, g: number, b: number): [number, number] {
  const cr = Math.max(0, Math.min(1, r))
  const cg = Math.max(0, Math.min(1, g))
  const cb = Math.max(0, Math.min(1, b))
  const max = Math.max(cr, cg, cb)
  const min = Math.min(cr, cg, cb)
  const delta = max - min
  let hue = 0
  if (delta > 1e-6) {
    if (max === cr) hue = 60 * (((cg - cb) / delta) % 6)
    else if (max === cg) hue = 60 * ((cb - cr) / delta + 2)
    else hue = 60 * ((cr - cg) / delta + 4)
  }
  if (hue < 0) hue += 360
  const sat = max <= 1e-6 ? 0 : (delta / max) * 100
  return [Math.round(hue * 10) / 10, Math.round(sat * 10) / 10]
}

/** Converts Eos `[hueDegrees (0–360), saturationPercent (0–100)]` to normalised RGB. */
export function hsToRgb(hueDeg: number, satPct: number): [number, number, number] {
  const h = ((hueDeg % 360) + 360) % 360
  const s = Math.max(0, Math.min(1, satPct / 100))
  const c = s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = 1 - c
  let r = 0, g = 0, b = 0
  if (h < 60) [r, g, b] = [c, x, 0]
  else if (h < 120) [r, g, b] = [x, c, 0]
  else if (h < 180) [r, g, b] = [0, c, x]
  else if (h < 240) [r, g, b] = [0, x, c]
  else if (h < 300) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]
  return [r + m, g + m, b + m]
}

// ─── ETC Eos CSV Patch Parser ─────────────────────────────────────────────────

function parseCsvLine(line: string): string[] {
  const cells: string[] = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') { current += '"'; i++ }
        else inQuotes = false
      } else {
        current += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      cells.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  cells.push(current.trim())
  return cells
}

/**
 * Parses an ETC Eos CSV show export (`File > Export > CSV` → Patch section, or a standalone
 * Patch CSV table). Accepts standard Eos headers (`TARGET_TYPE`, `TARGET_ID`/`CHANNEL`,
 * `TARGET_PART_NUMBER`, `ADDRESS`, `TYPE_MANUFACTURER`, `TYPE_MODEL`/`FIXTURE_TYPE`, `LABEL`,
 * `GEL`, `TEXT1`, `TEXT2`) and also simpler channel/address CSV exports.
 */
export function parseEosCsvPatch(
  csvText: string
): { ok: true; channels: EosPatchedChannel[]; warnings: string[] } | { ok: false; error: string } {
  if (csvText.length > EOS_LIMITS.maxCsvBytes) {
    return { ok: false, error: 'that file is too big to be an Eos patch CSV' }
  }
  const lines = csvText.replace(/^\uFEFF/, '').split(/\r?\n/)
  const channels: EosPatchedChannel[] = []
  const warnings: string[] = []

  let headers: string[] | null = null
  let inPatchSection = false
  let sawAnySection = false

  const col = (row: string[], names: readonly string[]): string => {
    if (headers === null) return ''
    for (const name of names) {
      const idx = headers.indexOf(name)
      if (idx >= 0 && idx < row.length) return row[idx].trim()
    }
    return ''
  }

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (line === '') continue
    const cells = parseCsvLine(line)
    const upperFirst = cells[0]?.toUpperCase() ?? ''

    // Eos full CSV exports delimit sections with START_PATCH / END_PATCH (or START_TARGETS etc.)
    if (upperFirst === 'START_PATCH') {
      sawAnySection = true
      inPatchSection = true
      headers = null
      continue
    }
    if (upperFirst === 'END_PATCH') {
      inPatchSection = false
      headers = null
      continue
    }
    if (upperFirst.startsWith('START_')) {
      sawAnySection = true
      inPatchSection = false
      headers = null
      continue
    }
    if (upperFirst.startsWith('END_')) {
      headers = null
      continue
    }

    if (sawAnySection && !inPatchSection) continue

    const upperCells = cells.map(c => c.toUpperCase().replace(/\s+/g, '_'))
    if (
      headers === null &&
      (upperCells.includes('TARGET_ID') || upperCells.includes('CHANNEL') || upperCells.includes('CHAN')) &&
      (upperCells.includes('ADDRESS') || upperCells.includes('DMX_ADDRESS') || upperCells.includes('DMX'))
    ) {
      headers = upperCells
      continue
    }
    if (headers === null) continue

    const targetType = col(cells, ['TARGET_TYPE', 'TYPE']).toUpperCase()
    if (targetType !== '' && targetType !== 'CHANNEL' && targetType !== 'CHAN' && targetType !== 'PATCH') {
      continue
    }

    const chRaw = col(cells, ['TARGET_ID', 'CHANNEL', 'CHAN'])
    const channel = Number(chRaw)
    if (!Number.isInteger(channel) || channel < 1 || channel > EOS_LIMITS.maxChannel) continue

    const partRaw = col(cells, ['TARGET_PART_NUMBER', 'PART'])
    const part = partRaw !== '' && Number.isInteger(Number(partRaw)) ? Number(partRaw) : 1

    const addrRaw = col(cells, ['ADDRESS', 'DMX_ADDRESS', 'DMX'])
    const parsedAddr = parseEosAddress(addrRaw)
    if (parsedAddr === null) {
      if (addrRaw !== '' && addrRaw !== '0') warnings.push(`Channel ${channel} has an address (“${addrRaw}”) that could not be read.`)
      continue
    }

    const fixtureType = col(cells, ['FIXTURE_TYPE', 'TYPE_MODEL', 'MODEL', 'INSTRUMENT'])
    const manufacturer = col(cells, ['TYPE_MANUFACTURER', 'MANUFACTURER', 'MAKER'])
    const label = col(cells, ['LABEL', 'NAME', 'PURPOSE']).slice(0, EOS_LIMITS.maxLabelLength)
    const gel = col(cells, ['GEL', 'COLOR', 'COLOUR']).slice(0, 64)
    const text1 = col(cells, ['TEXT1', 'POSITION', 'LOCATION']).slice(0, EOS_LIMITS.maxLabelLength)
    const text2 = col(cells, ['TEXT2', 'NOTES']).slice(0, EOS_LIMITS.maxLabelLength)

    if (channels.length >= EOS_LIMITS.maxPatch) {
      warnings.push(`Only the first ${EOS_LIMITS.maxPatch} patched channels were read.`)
      break
    }

    channels.push({
      channel,
      part,
      uid: `csv:${channel}:${part}`,
      label: label || `Ch ${channel}`,
      manufacturer,
      model: fixtureType || 'Dimmer',
      universe: parsedAddr.universe,
      address: parsedAddr.address,
      intensityAddress: (parsedAddr.universe - 1) * 512 + parsedAddr.address,
      level: 0,
      gel,
      text1,
      text2
    })
  }

  if (channels.length === 0) {
    return { ok: false, error: 'no patched channels with DMX addresses were found in that CSV file' }
  }
  return { ok: true, channels, warnings }
}

// ─── Validation for Saved Showfiles ───────────────────────────────────────────

export function eosRefusal(eos: EosSettings | undefined): string | null {
  if (eos === undefined) return null
  if (!EOS_TRANSPORTS.includes(eos.transport)) return `an Eos transport of “${eos.transport}”`
  if (eos.host.length > 253) return 'an Eos console address that is too long'
  return null
}

export function sheetsRefusal(sheets: readonly MagicSheet[] | undefined): string | null {
  if (sheets === undefined) return null
  if (sheets.length > EOS_LIMITS.sheets) {
    return `${sheets.length} magic sheets, more than the ${EOS_LIMITS.sheets} a show may carry`
  }
  const sheetIds = new Set<string>()
  for (const sheet of sheets) {
    if (sheetIds.has(sheet.id)) return 'two of its magic sheets share an id'
    sheetIds.add(sheet.id)
    if (sheet.objects.length > EOS_LIMITS.objectsPerSheet) {
      return `${sheet.objects.length} objects on magic sheet ${sheet.name}, more than the ${EOS_LIMITS.objectsPerSheet} allowed`
    }
    const itemIds = new Set<string>()
    for (const item of sheet.objects) {
      if (itemIds.has(item.id)) return `two objects on magic sheet ${sheet.name} share an id`
      itemIds.add(item.id)
      if (!MAGIC_SHEET_ITEM_KINDS.includes(item.kind)) {
        return `a magic sheet object of the kind “${item.kind}”`
      }
    }
  }
  return null
}
