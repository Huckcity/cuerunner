// The words the window gave up, held gone from everything that speaks to an operator.
//
// The new window renamed things as it went: the classic "script panel" is the Script page, a
// "bundle" is a packed show, a cue is skipped tonight rather than disarmed, the OSC listener is
// Remote control, the presence watcher is Network watch. The window's own files moved; the
// sentences the main process, the engine's log and the site say did not all move with them, and
// nothing failed when one of them still said the old word. The OS's own dialogs said "Select
// Audio File" over a window that says "Choose the sound file".
//
// What is read:
//   - the sources the app is built from (`src/`, tests aside, the classic folder aside while it
//     is still in the tree as reference): the text of every string and template, and for the
//     phrases of more than one word, the code with its comments taken out, which is where a
//     JSX sentence lives;
//   - the dialogs the main process opens (`dialog.show…`): every title, button and file-type
//     name, which the OS draws in the window's voice only if it is written in it (sentence
//     case: a capital for the first word and for names, and nowhere else);
//   - the served site (`website/**/*.html`): what a reader meets, its tags, scripts, styles,
//     comments and `<code>` taken out.
//
// QLab's own words stay QLab's: its default list is "Main Cue List" and its file a workspace,
// so what reads or fakes a QLab file is let off the one rule it has to break. An OSC bundle is
// the protocol's own word, so the OSC code is let off that one.
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const SRC = join(root, 'src')
const CLASSIC = join(SRC, 'renderer', 'src', 'components')
const SITE = join(root, 'website')

const named = (path: string): string => relative(root, path).split(sep).join('/')

function walk(dir: string, keep: (name: string) => boolean, skip: (path: string) => boolean = () => false): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name)
    if (skip(path)) return []
    if (entry.isDirectory()) return walk(path, keep, skip)
    return keep(entry.name) ? [path] : []
  })
}

/** A source read once: its code without comments, and the static text of each string in it. */
export interface Read {
  code: string
  strings: string[]
}

const REGEX_BEFORE = new Set(['(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '<', '>', '~', '^'])

/**
 * Splits a TypeScript source into its code with the comments taken out and the text of its
 * strings. A template's text is its static parts, each read as a string of its own; what is
 * inside `${…}` is code, and its own strings are read too. A regular expression literal is
 * stepped over whole, so a quote inside one is not taken for the start of a string.
 */
export function readSource(text: string): Read {
  let code = ''
  const strings: string[] = []
  let i = 0
  /** The braces open inside each template expression being read, innermost last. */
  const templates: number[] = []
  const lastSignificant = (): string => {
    const trimmed = code.trimEnd()
    return trimmed.length === 0 ? '' : trimmed[trimmed.length - 1]
  }
  const readTemplateText = (): void => {
    // At the character after a backtick or after the `}` that closes an expression.
    let part = ''
    while (i < text.length) {
      const c = text[i]
      if (c === '\\') { part += text.slice(i, i + 2); i += 2; continue }
      if (c === '`') { i += 1; strings.push(part); code += '``'; return }
      if (c === '$' && text[i + 1] === '{') { i += 2; strings.push(part); code += '`${'; templates.push(0); return }
      part += c
      i += 1
    }
    strings.push(part)
  }
  while (i < text.length) {
    const c = text[i]
    const next = text[i + 1]
    if (c === '/' && next === '/') {
      const end = text.indexOf('\n', i)
      i = end < 0 ? text.length : end
      continue
    }
    if (c === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2)
      i = end < 0 ? text.length : end + 2
      code += ' '
      continue
    }
    if (c === '/' && (REGEX_BEFORE.has(lastSignificant()) || /\breturn$/.test(code.trimEnd()) || lastSignificant() === '')) {
      let j = i + 1
      let inClass = false
      while (j < text.length && text[j] !== '\n') {
        if (text[j] === '\\') { j += 2; continue }
        if (text[j] === '[') inClass = true
        else if (text[j] === ']') inClass = false
        else if (text[j] === '/' && !inClass) break
        j += 1
      }
      code += text.slice(i, j + 1)
      i = j + 1
      continue
    }
    if (c === "'" || c === '"') {
      let j = i + 1
      let value = ''
      while (j < text.length && text[j] !== c && text[j] !== '\n') {
        if (text[j] === '\\') { value += text.slice(j, j + 2); j += 2; continue }
        value += text[j]
        j += 1
      }
      strings.push(value)
      code += c + value + c
      i = j + 1
      continue
    }
    if (c === '`') {
      i += 1
      readTemplateText()
      continue
    }
    if (templates.length > 0) {
      if (c === '{') templates[templates.length - 1] += 1
      if (c === '}') {
        if (templates[templates.length - 1] === 0) {
          templates.pop()
          i += 1
          code += '}'
          readTemplateText()
          continue
        }
        templates[templates.length - 1] -= 1
      }
    }
    code += c
    i += 1
  }
  return { code, strings }
}

/** A word the window gave up, the window's word for it, and where the old word still belongs. */
export interface Retired {
  word: RegExp
  now: string
  /** `phrase`: read in the code (strings and JSX alike). `sentence`: read in strings that hold a space. */
  in: 'phrase' | 'sentence'
  /** Sources the old word still belongs to, by their path from the repository's root. */
  except?: RegExp
}

const QLAB_SOURCES = /^src\/main\/import\/(archiveFixture|fakeQLab|qlabFile|qlabLive|qlabShow)\.ts$/
const OSC_SOURCES = /^src\/main\/(osc\/|import\/oscStream\.ts$)/
/**
 * The enumeration of the flows that write a saved file names them for its own test
 * (`writers.test.ts`), under identifiers older than the window's words; it is never shown.
 */
const WRITE_FLOWS = /^src\/main\/workspace\/writers\.ts$/

export const RETIRED: Retired[] = [
  { word: /\bscript panel\b/i, now: 'the Script page', in: 'phrase' },
  { word: /\bMic plot report\b/i, now: 'Packs report', in: 'phrase' },
  { word: /\bMain Cue List\b/, now: 'Main list', in: 'phrase', except: QLAB_SOURCES },
  { word: /\bCue List \d/, now: 'List 2, List 3…', in: 'phrase', except: QLAB_SOURCES },
  { word: /\bCuerunner (Workspace|Bundle)\b/i, now: 'Cuerunner show / Cuerunner packed show', in: 'phrase' },
  { word: /\bNetwork devices\b/i, now: 'Network watch', in: 'phrase' },
  { word: /\bDevices on the network\b/i, now: 'Network watch', in: 'phrase' },
  { word: /\bOSC input( port changed|:| turned off)/, now: 'Remote control', in: 'phrase' },
  { word: /^Companion\b|\bCuerunner Companion\b/, now: 'Tablet view', in: 'sentence' },
  { word: /\barm and disarm\b/i, now: 'skip a cue tonight and put it back', in: 'phrase' },
  { word: /\b(dis)?armed\b/i, now: 'skipped tonight / left out tonight / put back', in: 'sentence' },
  { word: /\bbundles?\b/i, now: 'packed show', in: 'sentence', except: new RegExp(`${OSC_SOURCES.source}|${WRITE_FLOWS.source}`) },
  { word: /\bRedundant playback\b/i, now: 'Backup machine', in: 'phrase' }
]

/** Each retired word a source still says, as `file: "old" (the window says …)`. */
export function retiredIn(file: string, read: Read, rules: Retired[] = RETIRED): string[] {
  return rules.flatMap(rule => {
    if (rule.except?.test(file)) return []
    const said = rule.in === 'phrase'
      ? [read.code, ...read.strings].flatMap(text => [...text.matchAll(new RegExp(rule.word.source, rule.word.flags.includes('g') ? rule.word.flags : rule.word.flags + 'g'))].map(match => match[0]))
      : read.strings.filter(text => /\s/.test(text.trim())).flatMap(text => rule.word.exec(text)?.[0] ?? [])
    return [...new Set(said)].map(word => `${file}: "${word}" (the window says ${rule.now})`)
  })
}

/** The words a proper noun or an acronym keeps its capital for, in a dialog's own words. */
const NAMES = new Set(['Cuerunner', 'CueRunner', 'QLab', 'GO', 'OSC', 'MIDI', 'GDTF', 'Art-Net', 'sACN', 'PDF', 'CSV'])

/**
 * The words a dialog the main process opens draws in the OS's own frame: its title, its
 * button, its message and detail, and the names of the file types it offers. A word past the
 * first that starts with a capital is a title-case word, unless it is a name, an acronym, or
 * stands after a full stop, a colon or an opening quote; the text of `${…}` is not read.
 */
export function titleCaseIn(file: string, text: string): string[] {
  if (!/dialog\.show(OpenDialog|SaveDialog|MessageBox)\b/.test(text)) return []
  const found: string[] = []
  const field = /\b(title|buttonLabel|message|detail|name)\s*:\s*(['"`])((?:\\.|(?!\2).)*)\2/g
  for (const match of text.matchAll(field)) {
    const [, key, quote, raw] = match
    // A filter's name sits next to its extensions; any other `name:` is not a dialog's word.
    if (key === 'name' && !/^\s*,\s*extensions\s*:/.test(text.slice(match.index! + match[0].length))) continue
    const said = quote === '`' ? raw.replace(/\$\{[^}]*\}/g, 'x') : raw
    const words = said.split(/\s+/).filter(word => word !== '')
    words.forEach((word, at) => {
      if (at === 0) return
      const before = words[at - 1]
      if (/[.:?!]$/.test(before) || /^[“"‘'(]/.test(word)) return
      const bare = word.replace(/[^\p{L}\p{N}-]/gu, '')
      if (bare === '' || NAMES.has(bare) || bare === bare.toUpperCase()) return
      if (/^\p{Lu}/u.test(bare)) found.push(`${file}: ${key} "${said}" capitalises "${bare}"`)
    })
  }
  return found
}

/** What a page's reader meets: its text, tags and code taken out, character references read. */
export function readerText(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|code|pre)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/\s+/g, ' ')
}

/** The words of the site a reader meets that the window gave up. */
export const SITE_RETIRED: Retired[] = [
  { word: /\bscript panel\b/i, now: 'the Script page', in: 'phrase' },
  { word: /\bRedundant playback\b/i, now: 'a backup machine', in: 'phrase' },
  { word: /\bbundles?\b/i, now: 'packed show', in: 'phrase' },
  { word: /\bMain Cue List\b/, now: 'Main list', in: 'phrase' },
  { word: /\bMic plot report\b/i, now: 'the report', in: 'phrase' },
  { word: /\bNetwork devices\b|\bDevices on the network\b/i, now: 'Network watch', in: 'phrase' }
]

const appSources = (): string[] =>
  walk(SRC, name => /\.(ts|tsx|html)$/.test(name) && !/\.test\.tsx?$/.test(name), path => path === CLASSIC)

describe('the words the window gave up', () => {
  it('are said nowhere in the sources the app is built from', () => {
    const said = appSources().flatMap(path => retiredIn(named(path), readSource(readFileSync(path, 'utf8'))))
    expect(said, 'these sources still say a word the window gave up').toEqual([])
  }, 60_000)

  it('are not in the words the OS draws for a dialog the main process opens', () => {
    const said = walk(join(SRC, 'main'), name => /\.ts$/.test(name) && !/\.test\.ts$/.test(name))
      .flatMap(path => titleCaseIn(named(path), readFileSync(path, 'utf8')))
    expect(said, 'these dialogs are written in title case, and the window writes in sentence case').toEqual([])
  })

  it('are said nowhere a reader of the site meets', () => {
    const said = walk(SITE, name => name.endsWith('.html'))
      .flatMap(path => retiredIn(named(path), { code: readerText(readFileSync(path, 'utf8')), strings: [] }, SITE_RETIRED))
    expect(said, 'these pages still say a word the window gave up').toEqual([])
  })

  describe('the reading itself', () => {
    it('reads strings and templates, and leaves comments and regular expressions out', () => {
      const read = readSource([
        "// the script panel, in a comment",
        "/* a bundle, in another */",
        "const a = 'Skipped 2 cues'",
        'const b = "with a \\" quote"',
        "const c = `Packed ${count(n, 'file')} into ${where}.`",
        "const d = text.replace(/['\"]/g, '')",
        "const e = <p>Mics are on {word}.</p>"
      ].join('\n'))
      expect(read.code).not.toContain('script panel')
      expect(read.code).not.toContain('a bundle')
      expect(read.strings).toEqual(['Skipped 2 cues', 'with a \\" quote', 'Packed ', 'file', ' into ', '.', ''])
      expect(read.code).toContain('Mics are on')
    })

    it('names each old word with the window’s word for it', () => {
      const read = readSource([
        "alert(`OSC input: ${detail}`)",
        "const note = 'that bundle carries no show'",
        "const id = bundle.workspace.name",
        "const kind = 'disarm'",
        "log(`not fired: the list “${name}” is disarmed`)",
        "const el = <h3>The script panel</h3>"
      ].join('\n'))
      expect(retiredIn('src/x.tsx', read)).toEqual([
        'src/x.tsx: "script panel" (the window says the Script page)',
        'src/x.tsx: "OSC input:" (the window says Remote control)',
        'src/x.tsx: "disarmed" (the window says skipped tonight / left out tonight / put back)',
        'src/x.tsx: "bundle" (the window says packed show)'
      ])
    })

    it('lets QLab keep its own list name, and OSC its own bundles', () => {
      const qlab = readSource("const list = { name: 'Main Cue List' }")
      expect(retiredIn('src/main/import/archiveFixture.ts', qlab)).toEqual([])
      expect(retiredIn('src/shared/cueLists.ts', qlab)).toEqual(['src/shared/cueLists.ts: "Main Cue List" (the window says Main list)'])
      const osc = readSource("throw new OscDecodeError('a bundle with no time tag')")
      expect(retiredIn('src/main/osc/codec.ts', osc)).toEqual([])
    })

    it('names a dialog word in title case, and lets names, acronyms and new sentences keep theirs', () => {
      const source = [
        'await dialog.showOpenDialog(win, {',
        "  title: 'Select Audio File',",
        "  buttonLabel: 'Look here',",
        "  filters: [{ name: 'MIDI Files', extensions: ['mid'] }, { name: 'QLab workspace', extensions: ['qlab5'] }]",
        '})',
        "const options = { name: 'Some Other Thing' }",
        "await dialog.showSaveDialog(win, { title: `Where to unpack “${name}”`, message: 'Saved. Then open it in Cuerunner' })"
      ].join('\n')
      expect(titleCaseIn('src/main/x.ts', source)).toEqual([
        'src/main/x.ts: title "Select Audio File" capitalises "Audio"',
        'src/main/x.ts: title "Select Audio File" capitalises "File"',
        'src/main/x.ts: name "MIDI Files" capitalises "Files"'
      ])
      expect(titleCaseIn('src/main/y.ts', "const t = { title: 'Not A Dialog' }")).toEqual([])
    })

    it('reads a page as its reader does', () => {
      expect(readerText('<h1>Redundant <em>playback</em></h1><code>bundle.zip</code><!-- a bundle -->&amp; more'))
        .toBe(' Redundant playback & more')
      expect(retiredIn('website/x.html', { code: readerText('<h1>Redundant <em>playback</em></h1>'), strings: [] }, SITE_RETIRED))
        .toEqual(['website/x.html: "Redundant playback" (the window says a backup machine)'])
    })
  })
})
