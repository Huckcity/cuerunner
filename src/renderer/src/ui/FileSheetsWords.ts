import type { CuePlace, FieldChange, ShowHistoryEntry } from '../../../shared/showfile'
import { useNav, type View } from './nav'

// The plain words the File menu's sheets are written in: when something happened, what a
// field of a cue is called by somebody who has never seen the file, and where a setting lives.

export function fileName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path
}

export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`
}

/** "a", "a and b", "a, b and c". */
export function listed(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? ''
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

function startOfDay(at: Date): number {
  return new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime()
}

/** How many days back a stamp is on this machine's calendar: 0 is today. */
function daysBack(at: Date, now: Date): number {
  return Math.round((startOfDay(now) - startOfDay(at)) / 86_400_000)
}

/** The day a save was made, the way it is said aloud: Today, Yesterday, Tuesday, 1 December. */
export function dayOf(iso: string, now = new Date()): string {
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) return iso
  const back = daysBack(at, now)
  if (back === 0) return 'Today'
  if (back === 1) return 'Yesterday'
  if (back > 1 && back < 7) return at.toLocaleDateString(undefined, { weekday: 'long' })
  return at.toLocaleDateString(undefined, at.getFullYear() === now.getFullYear()
    ? { weekday: 'long', day: 'numeric', month: 'long' }
    : { day: 'numeric', month: 'long', year: 'numeric' })
}

export function timeOf(iso: string): string {
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) return ''
  return at.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
}

/** How long ago, for the sentence a sheet opens with. */
export function ago(iso: string, now = new Date()): string {
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) return iso
  const minutes = Math.round((now.getTime() - at.getTime()) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${plural(minutes, 'minute', 'minutes')} ago`
  const back = daysBack(at, now)
  if (back === 0) return `today at ${timeOf(iso)}`
  if (back === 1) return `yesterday at ${timeOf(iso)}`
  if (back < 7) return `on ${at.toLocaleDateString(undefined, { weekday: 'long' })}`
  return `on ${at.toLocaleDateString(undefined, { day: 'numeric', month: 'long', ...(at.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) })}`
}

/** The day a history starts, inside a sentence: "today", "Tuesday", "1 December". */
export function since(iso: string, now = new Date()): string {
  const day = dayOf(iso, now)
  return day === 'Today' || day === 'Yesterday' ? day.toLowerCase() : day
}

// ── A cue's fields ─────────────────────────────────────────────────────────

const FIELDS: Record<string, string> = {
  name: 'name', number: 'number', notes: 'notes', colorLabel: 'colour',
  preWait: 'wait before', postWait: 'wait after', timelineOffset: 'start within its group',
  duration: 'length', advance: 'what happens next', isArmed: 'switched on', triggers: 'what fires it',
  refire: 'second press', scriptLine: 'line in the script', listId: 'cue list',
  media: 'file', startTime: 'start', endTime: 'end', fadeInDuration: 'fade in', fadeOutDuration: 'fade out',
  volume: 'level', pan: 'left and right', outputs: 'where it plays', loopCount: 'loops',
  playbackRate: 'speed', trim: 'trim', trimSilence: 'skips silence', patchId: 'where it plays',
  targets: 'what it acts on', messages: 'messages', type: 'kind of cue'
}

/** `fadeInDuration` → "fade in duration", for a field nobody has given a plainer name. */
function unCamel(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase().replace(/ (ms|id)$/, '')
}

/** A cue's field in the words the cue's sentence uses. */
export function fieldWord(field: string): string {
  return FIELDS[field] ?? unCamel(field)
}

const TIMES = new Set(['preWait', 'postWait', 'timelineOffset', 'duration', 'startTime', 'endTime', 'fadeInDuration', 'fadeOutDuration'])
const ADVANCE: Record<string, string> = { none: 'waits for GO', 'on-start': 'goes on with the next', 'on-end': 'goes on when it ends' }

function secondsWord(ms: number): string {
  const seconds = Math.round(ms / 10) / 100
  if (seconds < 60) return `${seconds}s`
  const whole = Math.round(seconds)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

/** One value of a field as it is read, or null for one that is a structure nobody reads. */
function valueWord(field: string, value: unknown): string | null {
  if (value === null || value === undefined || value === '') return 'nothing'
  if (typeof value === 'boolean') return value ? 'yes' : 'no'
  if (typeof value === 'number') {
    if (TIMES.has(field) || /Ms$/.test(field)) return secondsWord(value)
    if (field === 'volume') return `${Math.round(value * 100)}%`
    if (field === 'playbackRate') return `${Math.round(value * 100)}%`
    if (field === 'pan') return value === 0 ? 'centre' : `${Math.round(Math.abs(value) * 100)}% ${value < 0 ? 'left' : 'right'}`
    return String(Math.round(value * 1000) / 1000)
  }
  if (typeof value === 'string') {
    if (field === 'advance') return ADVANCE[value] ?? value
    if (field === 'colorLabel') return value === 'none' ? 'none' : value
    return value.length > 80 ? `${value.slice(0, 79)}…` : value
  }
  if (Array.isArray(value)) return value.length === 0 ? 'nothing' : plural(value.length, 'entry', 'entries')
  return null
}

/** Both sides of a changed field, or null when neither can be said in a few words. */
export function sidesOf(change: FieldChange): { was: string; now: string } | null {
  if (change.shown !== undefined) return { was: change.shown.from, now: change.shown.to }
  // A switch a file has never written is off, which is what the app reads it as.
  const onOff = typeof change.from === 'boolean' || typeof change.to === 'boolean'
  const was = valueWord(change.field, onOff ? change.from === true : change.from)
  const now = valueWord(change.field, onOff ? change.to === true : change.to)
  if (was === null || now === null || was === now) return null
  return { was, now }
}

/** Where a cue sits, in a few words. */
export function placeWord(place: CuePlace): string {
  const spot = place.after === null ? 'first' : `after ${place.after.label}`
  return place.parent === null ? spot : `${spot} in ${place.parent.label}`
}

// ── The show's settings ───────────────────────────────────────────────────

export interface SettingHome {
  /** The part of the show it belongs to, as a heading: "Sound", "Mic packs". */
  where: string
  /** The same inside a sentence: "the sound set-up", "the mic packs". */
  said: string
  /** The setting itself, in words. */
  what: string
  /** Goes to the page it is changed on. Absent when it has no page of its own. */
  go?: () => void
}

const page = (view: View) => (): void => useNav.getState().go(view)
const setting = (topic: string) => (): void => useNav.getState().openSetting(topic)

const HOMES: Record<string, Omit<SettingHome, 'what'>> = {
  name: { where: 'The show', said: 'the show’s name' },
  audio: { where: 'Sound', said: 'the sound set-up', go: page('settings') },
  midi: { where: 'MIDI', said: 'the MIDI set-up', go: setting('midi') },
  guard: { where: 'GO and Stop', said: 'how GO and Stop behave', go: page('settings') },
  lighting: { where: 'Lights', said: 'the lights', go: page('lights') },
  timecode: { where: 'Timecode', said: 'timecode', go: setting('timecode') },
  outputs: { where: 'Screens', said: 'the screens', go: page('screens') },
  pictures: { where: 'Screens', said: 'the pictures on the screens', go: page('screens') },
  lists: { where: 'Cue lists', said: 'the cue lists', go: page('order') },
  oscPatches: { where: 'OSC connections', said: 'the OSC connections', go: page('settings') },
  'show.oscIn': { where: 'Remote control', said: 'remote control', go: setting('remote') },
  'show.midiIn': { where: 'MIDI', said: 'MIDI in', go: setting('midi') },
  'show.desk': { where: 'Mics', said: 'the sound desk', go: page('mics') },
  'show.rf': { where: 'Mic packs', said: 'the mic packs', go: page('wireless') },
  'show.presence': { where: 'Network watch', said: 'the network watch', go: setting('network-watch') },
  'show.script': { where: 'Script', said: 'the script', go: page('script') },
  'show.companion': { where: 'Tablet view', said: 'the tablet view', go: setting('tablet') },
  'show.scenes': { where: 'Mics', said: 'the mic scenes', go: page('mics') },
  'show.cast': { where: 'Mics', said: 'the cast', go: page('mics') }
}

/** The settings the Settings page says in a sentence, named the way it says them. */
const SETTINGS: Record<string, string> = {
  'guard.windowMs': 'GO ignores a second press within',
  'guard.stopFadeMs': 'Stop fades everything out over',
  'audio.outputDeviceId': 'where the sound comes out',
  'audio.autoTrimSilence': 'skips the silence at the ends of files',
  'show.script.path': 'the script’s file',
  'lighting.fixtures': 'which lights there are and their addresses',
  'lighting.groups': 'groups of lights',
  'lighting.types': 'kinds of light',
  'lighting.outputs': 'how the lights are reached',
  'lighting.inputs': 'a lighting desk that is listened to',
  'lighting.panic': 'what the lights do on Stop',
  'show.cast.performers': 'the people',
  'show.cast.channels': 'the mic channels',
  'show.cast.ensembles': 'groups of people',
  'show.rf.plot': 'who wears which pack',
  'show.rf.sources': 'the receivers',
  'show.rf.thresholds': 'when a pack is flagged',
  'show.rf.swaps': 'pack swaps'
}

/** Where a setting lives, from the route the file names it by: 'audio.sampleRate', 'show.rf.plot'. */
export function settingHome(path: string): SettingHome {
  const parts = path.split('.')
  const deep = parts[0] === 'show' ? parts.slice(0, 2).join('.') : parts[0]
  const home = HOMES[deep] ?? { where: 'The show', said: unCamel(parts[parts.length - 1]) }
  const rest = parts.slice(deep.split('.').length)
  return { ...home, what: SETTINGS[path] ?? (rest.length === 0 ? home.said : rest.map(unCamel).join(', ')) }
}

// ── One save ───────────────────────────────────────────────────────────────

/** What one save did, as a sentence: "Added 2 cues and changed 3. Also changed the lights." */
export function saveSentence(entry: ShowHistoryEntry): string {
  const count = (kind: ShowHistoryEntry['cues'][number]['kind']): number => entry.cues.filter(cue => cue.kind === kind).length
  const verbs: Array<[string, number]> = [['added', count('added')], ['changed', count('edited')], ['moved', count('moved')], ['removed', count('removed')]]
  const used = verbs.filter(([, n]) => n > 0)
  // The noun is said once: "added 2 cues, changed 3 and moved 1".
  const cues = used.map(([verb, n], index) => index === 0 ? `${verb} ${plural(n, 'cue', 'cues')}` : `${verb} ${n}`)
  if ((entry.omitted?.cues ?? 0) > 0) cues.push(`touched ${entry.omitted?.cues} more`)
  const homes = [...new Set(entry.settings.map(path => settingHome(path).said))]
  if ((entry.omitted?.settings ?? 0) > 0) homes.push(`${plural(entry.omitted?.settings ?? 0, 'more setting', 'more settings')}`)
  const settings = homes.length > 0 ? `changed ${listed(homes)}` : ''
  const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)
  if (cues.length === 0 && settings === '') return 'Saved.'
  if (cues.length === 0) return `${capital(settings)}.`
  if (settings === '') return `${capital(listed(cues))}.`
  return `${capital(listed(cues))}. Also ${settings}.`
}
