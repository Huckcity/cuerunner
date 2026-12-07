// Smart track-name tidying for batches of imported audio or MIDI files.
//
// Files pulled in from a download or an album folder usually carry the show's name, a track
// number, a backing-track tag or a downloader id on every file ("Dear Evan Hansen - 01 -
// Waving Through a Window (Karaoke Version)"). CueRunner already numbers every cue in its own
// column, so that repeated prefix hides the song's real name in the running order.
//
// Everything here is conservative: a suggestion is made only when a clear pattern repeats
// across the batch, never splits a natural phrase ("The Story of Tonight" / "The Room Where It
// Happens", "House music" / "House music out", "21 Guns" / "76 Trombones"), never empties a
// name, and never collapses two distinct cues into the same name.

export interface NamedItem {
  id: string
  name: string
}

export interface TrackRename {
  id: string
  from: string
  to: string
}

export interface ImportRenamePlan {
  /** Shared leading text stripped (trimmed of separator punctuation), in order found. */
  prefixes: string[]
  /** Shared trailing text stripped, in order found. */
  suffixes: string[]
  /** Leading track numbers were stripped. */
  trackNumbers: boolean
  /** Underscore-only filenames were turned into spaces. */
  underscores: boolean
  /** Trailing bracketed 11-character video ids (e.g. yt-dlp) were stripped. */
  videoIds: boolean
  /** Only the items whose name changes, in the order given. */
  changes: TrackRename[]
}

/** Words that must not stand alone as a stripped prefix, or finish a plain space-separated prefix. */
const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'nor', 'for', 'yet', 'so',
  'in', 'on', 'at', 'to', 'of', 'by', 'up', 'off', 'out', 'with', 'from', 'into', 'over', 'under',
  'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being', 'not', 'no',
  'i', 'me', 'my', 'we', 'us', 'our', 'you', 'your', 'he', 'him', 'his', 'she', 'her', 'it', 'its', 'they', 'them', 'their',
  'this', 'that', 'these', 'those', 'all', 'what', 'when', 'where', 'who', 'why', 'how', 'if',
  'act', 'scene', 'part', 'cue', 'track', 'disc', 'cd', 'side', 'sfx', 'sound', 'music', 'song'
])

/** Structural cue/section names like "Act 1", "Scene 2", "Part A" that carry real meaning. */
const SECTION_PREFIX = /^(?:act|scene|part|cue|track|disc|cd|side|section|sfx|sound)\s+(?:[ivxlcdm]+|\d+|[a-z])$/i

/** Musical or cue-role endings that should not be stripped even when several tracks share them. */
const KEEP_SUFFIX = /^(?:reprise|overture|finale|prologue|epilogue|entr['’]?acte|interlude|outro|intro|out|in|end|start|fade|loop|alt|alternate|v\d+|take\s*\d+|part\s*\w+)$/i

/** Trailing yt-dlp / YouTube video id: 11 URL-safe chars in square brackets, not a plain word. */
const VIDEO_ID_RE = /\s*\[([A-Za-z0-9_-]{11})\]$/

/** Delimited track number: "01 - ", "01. ", "1-01 - ", "Track 01 - ", "01_", "1) ". */
const DELIMITED_TRACK_RE = /^(?:(?:disc|cd)\s*\d+\s*[-–—._ ]\s*)?(?:track\s*)?(?:\d{1,2}[-–—.])?\d{1,3}\s*[-–—._)\]]+\s*/i

/** Space-only track number: "01 Title", "1-02 Title", "Track 1 Title", "1 Title". */
const SPACE_TRACK_RE = /^(?:(?:disc|cd)\s*\d+\s+)?(?:(track)\s+)?(?:(\d{1,2})-)?(\d{1,3})\s+(?=[\p{L}"'‘“(])/iu

const hasWordChar = (text: string): boolean => /[\p{L}\p{N}]/u.test(text)
const cleanEdge = (text: string): string => text.replace(/^[\s\-–—_:|/]+|[\s\-–—_:|/]+$/g, '').trim()
const isUnderscoreStyle = (text: string): boolean => text.includes('_') && !text.includes(' ')

function minCluster(total: number): number {
  return total <= 3 ? 2 : Math.max(2, Math.ceil(total * 0.4))
}

interface Candidate {
  key: string
  display: string
  /** Length of the raw prefix/suffix to remove from each matching string. */
  length: number
  strong: boolean
  core: string
}

/**
 * Prefix boundaries worth considering for one track name: after a clear separator (" - ", "_",
 * "] ", ") ", ": ", " | ") or after two or more words separated by spaces.
 */
function prefixCandidates(text: string, underscoreMode: boolean): Candidate[] {
  const out: Candidate[] = []
  const seen = new Set<string>()
  const push = (length: number, strong: boolean): void => {
    if (length <= 0 || length >= text.length) return
    const raw = text.slice(0, length)
    const rest = text.slice(length).trim()
    if (!hasWordChar(rest)) return
    const core = cleanEdge(raw.replace(/^[[(\s]+|[\])\s]+$/g, ''))
    if (core.length < 2 || /^\d+$/.test(core)) return
    if (SECTION_PREFIX.test(core)) return
    const words = core.split(/[\s_]+/).filter(Boolean)
    if (words.length === 0) return
    const last = words[words.length - 1].toLowerCase()
    if (strong) {
      if (words.length === 1 && STOP_WORDS.has(last)) return
    } else {
      if (words.length < 2 || core.length < 6) return
      if (STOP_WORDS.has(last)) return
    }
    const key = raw.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    out.push({ key, display: core, length, strong, core })
  }

  // Strong separator prefixes: " - ", " – ", " — ", ": ", " | ", " / ".
  for (const m of text.matchAll(/(?:\s+[-–—|/:]\s+|:\s+)/g)) {
    push(m.index + m[0].length, true)
  }
  // Leading bracketed/parenthesised group: "[Dear Evan Hansen] " or "(DEH) - ".
  const leadBracket = /^(\[[^\]]+\]|\([^)]+\))(?:\s*[-–—_:|]?\s+)/.exec(text)
  if (leadBracket !== null) push(leadBracket[0].length, true)

  // Underscore boundaries when the filename uses underscores instead of spaces.
  if (underscoreMode) {
    for (const m of text.matchAll(/_+/g)) push(m.index + m[0].length, true)
  } else {
    // Plain space boundaries (for multi-word show prefixes without a dash, e.g. "Dear Evan Hansen 01 ...").
    for (const m of text.matchAll(/\s+/g)) push(m.index + m[0].length, false)
  }
  return out
}

/** Suffix boundaries worth considering: balanced "(...)" / "[...]", or " - ..." / "_...". */
function suffixCandidates(text: string, underscoreMode: boolean): Candidate[] {
  const out: Candidate[] = []
  const seen = new Set<string>()
  const push = (start: number): void => {
    if (start <= 0 || start >= text.length) return
    const raw = text.slice(start)
    const rest = text.slice(0, start).trim()
    if (!hasWordChar(rest)) return
    const inner = cleanEdge(raw.replace(/^[\s\-–—_|/]+/, '').replace(/^[[(]|[\])]$/g, ''))
    if (inner.length < 2 || /^\d+$/.test(inner)) return
    if (KEEP_SUFFIX.test(inner)) return
    const key = raw.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    const display = raw.trim().startsWith('(') || raw.trim().startsWith('[') ? raw.trim() : inner
    out.push({ key, display, length: raw.length, strong: true, core: inner })
  }

  // Trailing balanced parenthetical or bracketed tag(s), e.g. " (Karaoke Version)" or " [Instrumental]".
  const paren = /(\s*(?:\([^()]{2,}\)|\[[^[\]]{2,}\]))$/.exec(text)
  if (paren !== null) push(paren.index)

  // Trailing dash/pipe segment: " - Backing Track", " | Official Audio".
  for (const m of text.matchAll(/\s+[-–—|]\s+/g)) {
    push(m.index)
  }

  // Trailing underscore tag when the filename uses underscores instead of spaces.
  if (underscoreMode) {
    for (const m of text.matchAll(/_+/g)) push(m.index)
  }
  return out
}

function stripVideoIds(work: string[], need: number): boolean {
  const matches = work.map(text => {
    const m = VIDEO_ID_RE.exec(text)
    if (m === null) return null
    // Require a digit, hyphen or underscore so an 11-letter English word in brackets is never touched.
    if (!/[\d_-]/.test(m[1])) return null
    const next = text.slice(0, m.index).trim()
    return hasWordChar(next) ? next : null
  })
  const count = matches.filter(m => m !== null).length
  if (count < need) return false
  for (let i = 0; i < work.length; i++) {
    if (matches[i] !== null) work[i] = matches[i]!
  }
  return true
}

function stripDominantPrefix(work: string[], underscoreFlags: boolean[], need: number): string | null {
  const buckets = new Map<string, { candidate: Candidate; indices: number[] }>()
  for (let i = 0; i < work.length; i++) {
    for (const c of prefixCandidates(work[i], underscoreFlags[i])) {
      const entry = buckets.get(c.key)
      if (entry === undefined) buckets.set(c.key, { candidate: c, indices: [i] })
      else entry.indices.push(i)
    }
  }
  // Reject any prefix that would empty another item whose whole name equals the core
  // (e.g. "House music" beside "House music out").
  const loweredCores = new Set(work.map(text => cleanEdge(text).toLowerCase()))
  let best: { candidate: Candidate; indices: number[]; score: number } | null = null
  for (const { candidate, indices } of buckets.values()) {
    if (indices.length < need) continue
    if (loweredCores.has(candidate.core.toLowerCase())) continue
    // Every matched item must keep a distinct, meaningful remainder.
    const remainders = indices.map(i => cleanEdge(work[i].slice(candidate.length)))
    if (remainders.some(r => !hasWordChar(r))) continue
    // Prefer higher coverage and longer meaningful cores; strong delimiters get a small boost.
    const score = indices.length * (candidate.core.length + (candidate.strong ? 4 : 0))
    if (best === null || score > best.score || (score === best.score && indices.length > best.indices.length)) {
      best = { candidate, indices, score }
    }
  }
  if (best === null) return null
  for (const i of best.indices) {
    work[i] = work[i].slice(best.candidate.length).trimStart()
  }
  return best.candidate.display
}

function stripDominantSuffix(work: string[], underscoreFlags: boolean[], need: number): string | null {
  const buckets = new Map<string, { candidate: Candidate; indices: number[] }>()
  for (let i = 0; i < work.length; i++) {
    for (const c of suffixCandidates(work[i], underscoreFlags[i])) {
      const entry = buckets.get(c.key)
      if (entry === undefined) buckets.set(c.key, { candidate: c, indices: [i] })
      else entry.indices.push(i)
    }
  }
  let best: { candidate: Candidate; indices: number[]; score: number } | null = null
  for (const { candidate, indices } of buckets.values()) {
    if (indices.length < need) continue
    const remainders = indices.map(i => cleanEdge(work[i].slice(0, work[i].length - candidate.length)))
    if (remainders.some(r => !hasWordChar(r))) continue
    const score = indices.length * candidate.core.length
    if (best === null || score > best.score || (score === best.score && indices.length > best.indices.length)) {
      best = { candidate, indices, score }
    }
  }
  if (best === null) return null
  for (const i of best.indices) {
    work[i] = work[i].slice(0, work[i].length - best.candidate.length).trimEnd()
  }
  return best.candidate.display
}

function stripTrackNumbers(work: string[], need: number): boolean {
  // 1. Delimited track numbers ("01 - ", "01. ", "1-01 - ", "Track 01 - ", "01_").
  const delimited = work.map(text => {
    const m = DELIMITED_TRACK_RE.exec(text)
    if (m === null) return null
    const next = text.slice(m[0].length).trimStart()
    return hasWordChar(next) ? next : null
  })
  if (delimited.filter(v => v !== null).length >= need) {
    for (let i = 0; i < work.length; i++) {
      if (delimited[i] !== null) work[i] = delimited[i]!
    }
    return true
  }

  // 2. Space-only track numbers ("01 Waving", "1-02 For Forever", "1 Title", "2 Title").
  // Require either zero-padding/disc/Track markers on all matches, or a distinct ascending run
  // starting near 1 — so songs like "21 Guns" beside "76 Trombones" are never stripped.
  const spaced = work.map(text => {
    const m = SPACE_TRACK_RE.exec(text)
    if (m === null) return null
    const next = text.slice(m[0].length).trimStart()
    if (!hasWordChar(next)) return null
    const rawNum = m[3]
    const explicit = m[1] !== undefined || m[2] !== undefined || (rawNum.length >= 2 && rawNum.startsWith('0'))
    return { next, num: Number(rawNum), explicit }
  })
  const hits = spaced.filter((v): v is NonNullable<typeof v> => v !== null)
  if (hits.length < need) return false
  const allExplicit = hits.every(h => h.explicit)
  const nums = hits.map(h => h.num)
  const distinct = new Set(nums).size === nums.length
  const sorted = [...nums].sort((a, b) => a - b)
  const looksSequential = distinct && sorted[0] <= 5 && sorted[sorted.length - 1] - sorted[0] <= hits.length * 2 + 2
  if (!allExplicit && !looksSequential) return false

  for (let i = 0; i < work.length; i++) {
    if (spaced[i] !== null) work[i] = spaced[i]!.next
  }
  return true
}

/**
 * Examines a batch of cue names (typically just imported together) and proposes tidier names
 * when a redundant prefix, suffix, track-number scheme, video id or underscore formatting
 * repeats across the batch. Returns null when nothing worth suggesting is found.
 */
export function suggestImportRenames(items: readonly NamedItem[]): ImportRenamePlan | null {
  if (items.length < 2) return null
  const need = minCluster(items.length)
  const work = items.map(item => item.name.trim())
  const underscoreFlags = work.map(isUnderscoreStyle)

  const prefixes: string[] = []
  const suffixes: string[] = []
  let trackNumbers = false
  let videoIds = false

  if (stripVideoIds(work, need)) videoIds = true

  // Run up to 3 passes so both "Show - 01 - Song (Karaoke)" and "01 - Show - Song (Karaoke)"
  // peel cleanly in either order.
  for (let pass = 0; pass < 3; pass++) {
    let changed = false
    const prefix = stripDominantPrefix(work, underscoreFlags, need)
    if (prefix !== null) { prefixes.push(prefix); changed = true }
    const suffix = stripDominantSuffix(work, underscoreFlags, need)
    if (suffix !== null) { suffixes.push(suffix); changed = true }
    if (stripTrackNumbers(work, need)) { trackNumbers = true; changed = true }
    if (!changed) break
  }

  // Turn underscores into spaces for batches that came in underscore-separated.
  let underscores = false
  if (underscoreFlags.filter(Boolean).length >= need) {
    for (let i = 0; i < work.length; i++) {
      if (underscoreFlags[i] && work[i].includes('_')) {
        work[i] = work[i].replace(/_+/g, ' ').replace(/\s+/g, ' ').trim()
        underscores = true
      }
    }
  }

  // Final tidy and safety checks: non-empty, and never collapse two distinct names into one.
  const proposed = work.map((text, index) => {
    const cleaned = text.replace(/\s+/g, ' ').trim()
    return hasWordChar(cleaned) ? cleaned : items[index].name
  })

  // Guard against creating collisions between cues that previously had different names.
  const byTarget = new Map<string, number[]>()
  for (let i = 0; i < proposed.length; i++) {
    const key = proposed[i].toLowerCase()
    const list = byTarget.get(key)
    if (list === undefined) byTarget.set(key, [i])
    else list.push(i)
  }
  for (const indices of byTarget.values()) {
    if (indices.length < 2) continue
    const distinctOriginals = new Set(indices.map(i => items[i].name.trim().toLowerCase()))
    if (distinctOriginals.size > 1) {
      for (const i of indices) proposed[i] = items[i].name
    }
  }

  const changes: TrackRename[] = []
  for (let i = 0; i < items.length; i++) {
    if (proposed[i] !== items[i].name) {
      changes.push({ id: items[i].id, from: items[i].name, to: proposed[i] })
    }
  }
  if (changes.length === 0) return null

  return { prefixes, suffixes, trackNumbers, underscores, videoIds, changes }
}

/** One short, plain sentence describing what the rename plan found. */
export function describeImportRename(plan: ImportRenamePlan): string {
  const n = plan.changes.length
  const subject = n === 1 ? '1 track' : `${n} tracks`
  const parts: string[] = []
  if (plan.prefixes.length > 0) parts.push(`“${plan.prefixes[0]}”`)
  if (plan.suffixes.length > 0) parts.push(`“${plan.suffixes[0]}”`)
  if (plan.trackNumbers) parts.push('track numbers')

  if (parts.length === 1) {
    if (plan.trackNumbers && plan.prefixes.length === 0 && plan.suffixes.length === 0) {
      return `${subject} start with track numbers.`
    }
    return `${subject} share ${parts[0]}.`
  }
  if (parts.length >= 2) {
    const shown = parts.slice(0, 2)
    return `${subject} share ${shown[0]} and ${shown[1]}.`
  }
  return `${subject} can have cleaner names.`
}
