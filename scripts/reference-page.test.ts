// The settings reference, held to the window it documents.
//
// `website/reference/settings.html` is where a reader is sent to find out what a setting does. The
// window says its settings as sentences on the Settings page, in the sheets that page opens and on
// the Sound sheet and the Screens, Mics and Packs pages, and a page of prose about them is true
// only until a word moves. So the page declares what it answers to (website/docs/reference.mjs)
// and this guard reads the window's own sources, as text, and holds the two together:
//
// - the sections. Every part of the Settings page (`<Part title>` in `ui/Settings.tsx`) and every
//   one of its topics (`TOPICS`) has exactly one section, every section answers to a part, a
//   topic, a sheet or a rail page the window has, and the parts and the topics come in the
//   window's order. Each heading is the window's own word: the part's title, the connection's
//   `name`, the `<Sheet title>` of the sheet (found through the component the topic opens, or in
//   the file a section names), the rail's label in `VIEWS` (`ui/Shell.tsx`). A connection's row
//   and its sheet have to be called the same, and what the page says a connection is for is the
//   row's own `what`;
// - the Settings page's sentences. Every sentence a `<Row>` of `ui/Settings.tsx` writes is
//   documented under the part it is printed in, every documented sentence is one a row writes,
//   in the same order, and the same for what a connection's row says state by state (`said`);
// - the desk. The desks the page lists are the `MODELS` of `ui/MicsDesk.tsx` by their labels, the
//   button the page sends a reader to is one the Mics page's opening sentence carries, and every
//   sentence of that opening (`<Lead>`) and of the desk's sheet (`<Row>`) is documented where the
//   window prints it (the page, the sheet, or the sheet's part by its title), both ways, in order;
// - the declarations themselves. A sentence has one example for each gap, and the rendered page
//   prints it.
//
// How a sentence is read. The window writes `It listens on port {tok(…)} and MIDI channel
// {channelWord}.`: literal words, and a brace wherever it fills a word in. The guard keeps the
// literal words and marks each brace with a gap, `{}`, so that sentence is `It listens on port {}
// and MIDI channel {}.`. Tags are dropped, a `<small>` note is not part of the sentence, and a
// row that writes its sentence two ways inside a brace is read as the fragments it chooses from.
//
// What this cannot see, and no check here stands in for it:
//
// - the word inside a gap. Which words are pressed, the choices behind one, its limits and what
//   it reads at first are computed, so the examples and the "At first" column are the page's;
// - the notes under a sentence (`<small>`), the hints in an editor (`<em>`), cautions, and any
//   sentence written as a string inside a brace (the Settings row's "Is there a newer
//   CueRunner?") or outside a `<Row>` or a `<Lead>`: the Mics page's grid and its foot, written
//   in `ui/Mics.tsx`, are among them;
// - when a sentence is shown. The window picks by desk, by route and by what is switched on, and
//   the guard reads every branch as one list;
// - the inside of the other sheets and pages. The six connections' sheets, Updates, Sound,
//   Screens and Packs are held to their names and nothing below them: their tables are written
//   by hand from `SettingsRemote.tsx` and its neighbours, `Sound*.tsx`, `Screens*.tsx` and
//   `Packs*.tsx`;
// - where a setting is kept. The window declares no "this show" or "this computer" for a row;
//   it says so in a sentence where it matters, and the page's own statements follow the store.
//
// Every check is a pure function of what it reads, so the second describe can hand it a page or
// a source file the repository would never commit and get the failure back by name. The failure
// paths are what hold the page; a passing run on its own says only that nothing has drifted yet.
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  DESK_BUTTON, DESK_MODELS, DESK_SAYS, GAP, GEAR_SAYS, REFERENCE, SETTINGS_SAYS, SETTINGS_SECTIONS, said
  // @ts-ignore — js file, no type declarations
} from '../website/docs/reference.mjs'
// @ts-ignore — js file, no type declarations
import { renderPage } from '../website/build-docs.mjs'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

/** The folder the window is written in. */
const UI = 'src/renderer/src/ui'
/** The Settings page: its parts, its topics, its connections and its own sentences. */
const SETTINGS = `${UI}/Settings.tsx`
/** The shell: the rail's pages. */
const SHELL = `${UI}/Shell.tsx`
/** Where the desk is set up: the Mics page's opening sentence and the desk's sheet. */
const DESK = `${UI}/MicsDesk.tsx`
/** The declarations this guard holds, named the way the failures name them. */
const PAGE = 'website/docs/reference.mjs'

/** One section of the settings page, and the one thing in the window it answers to. */
interface Section {
  anchor: string
  name: string
  part?: string
  topic?: string
  says?: string
  initial?: string
  sheet?: string
  view?: string
}

/** One sentence the page declares: where the window prints it, its words, and an example for each gap. */
interface Said {
  under?: string
  says: string
  eg: string[]
  prose: string
}

/** One desk the page lists, by the label the window gives it. */
interface Model {
  label: string
  prose: string
}

/** Everything the checks read, in one value: a case below hands them a mutation of it. */
interface Reading {
  sections: Section[]
  settingsSays: Said[]
  gearSays: Said[]
  deskModels: Model[]
  deskButton: string
  deskSays: Said[]
  /** The window's sources, each under the path the failures use. */
  files: Record<string, string>
  /** The settings page as the site serves it. */
  rendered: string
}

// ── Reading a source file ──

/** The text of one source file, or a failure: a page held to a file that cannot be read holds nothing. */
function readSource(relative: string): string {
  try {
    return fs.readFileSync(path.join(root, relative), 'utf-8')
  } catch (cause) {
    throw new Error(
      `the settings reference is held to ${relative}, which cannot be read — ${(cause as Error).message}`
    )
  }
}

/** One of the files a reading carries, or the same failure: a check never reads a file as empty. */
function fileOf(reading: Reading, relative: string): string {
  const source = reading.files[relative]
  if (source === undefined) {
    throw new Error(`the settings reference is held to ${relative}, which cannot be read — it is not among the window's sources`)
  }
  return source
}

/** Every source file of the window, read once: a topic's sheet is found by following an import. */
function sources(): Record<string, string> {
  const folder = path.join(root, UI)
  let names: string[]
  try {
    names = fs.readdirSync(folder)
  } catch (cause) {
    throw new Error(`the settings reference is held to ${UI}, which cannot be read — ${(cause as Error).message}`)
  }
  const files: Record<string, string> = {}
  for (const name of names) {
    if (name.endsWith('.tsx') && !name.endsWith('.test.tsx')) files[`${UI}/${name}`] = readSource(`${UI}/${name}`)
  }
  return files
}

/** The index just past the brace group that opens at `from`. */
function braceEnd(source: string, from: number): number {
  let depth = 0
  for (let at = from; at < source.length; at++) {
    if (source[at] === '{') depth++
    else if (source[at] === '}' && --depth === 0) return at + 1
  }
  throw new Error('a brace opened in the source this guard reads is never closed')
}

/** The index just past the tag that opens at `from`: its first `>` outside a brace. */
function tagEnd(source: string, from: number): number {
  for (let at = from; at < source.length; at++) {
    if (source[at] === '{') { at = braceEnd(source, at) - 1; continue }
    if (source[at] === '>') return at + 1
  }
  throw new Error('a tag opened in the source this guard reads is never closed')
}

/** A string property of an object literal, in either quote. */
function property(entry: string, name: string): string | undefined {
  const found = new RegExp(`\\b${name}:\\s*(?:'([^']*)'|"([^"]*)")`).exec(entry)
  return found?.[1] ?? found?.[2]
}

/** The object literals written directly inside an array literal's text. */
function entriesOf(list: string): string[] {
  const entries: string[] = []
  for (let at = 0; at < list.length; at++) {
    if (list[at] !== '{') continue
    const end = braceEnd(list, at)
    entries.push(list.slice(at, end))
    at = end - 1
  }
  return entries
}

// ── The Settings page's declarations ──

/** The titles of the parts a page or a sheet is divided into, in the order it writes them. */
function partsIn(source: string): string[] {
  return [...source.matchAll(/<Part\b[^>]*?\btitle="([^"]+)"/g)].map(found => found[1])
}

/** The Settings page's topics: every sheet it can open, in the order `TOPICS` lists them. */
function topicsIn(source: string): string[] {
  const declared = /const TOPICS\b[^=]*=\s*\[([^\]]*)\]/.exec(source)?.[1]
  if (declared === undefined) {
    throw new Error(
      `${SETTINGS} no longer declares a \`TOPICS\` array: the settings page's sections are held to the topics the Settings page declares, so a file this guard cannot read is not a page with no topics`
    )
  }
  const topics = [...declared.matchAll(/'([^']+)'|"([^"]+)"/g)].map(found => found[1] ?? found[2])
  if (topics.length === 0) {
    throw new Error(`${SETTINGS}'s \`TOPICS\` array names no topic this guard can read: an array that does not parse is a failure rather than a page with nothing to set up`)
  }
  return topics
}

/** One connection to other gear, as the Settings page declares it. */
interface Connection {
  topic: string
  name: string
  what: string
}

/**
 * The connections under Other gear, read as the file writes them, never a partial list: the
 * sections are held to them, so a reading that lost an entry would hold the page to a window with
 * fewer connections than it has.
 */
function connectionsIn(source: string): Connection[] {
  const opens = /const connections\b[^=]*=\s*\[/.exec(source)
  const closes = opens === null ? -1 : source.indexOf('\n  ]', opens.index)
  if (opens === null || closes === -1) {
    throw new Error(
      `${SETTINGS} no longer declares a \`connections\` array: the settings page documents every connection to other gear, so a file this guard cannot read is not a page with none`
    )
  }
  const entries = entriesOf(source.slice(opens.index + opens[0].length, closes))
  const connections = entries.map(entry => ({
    topic: property(entry, 'topic') ?? '',
    name: property(entry, 'name') ?? '',
    what: property(entry, 'what') ?? ''
  }))
  const unreadable = connections.filter(connection => connection.topic === '' || connection.name === '' || connection.what === '')
  if (connections.length === 0 || unreadable.length > 0) {
    throw new Error(
      `${SETTINGS}'s \`connections\` array carries ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'} and this guard reads a topic, a name and what it is for out of ${connections.length - unreadable.length} of them: the settings page documents every connection, so an array that does not parse entry by entry is a failure rather than a page with fewer`
    )
  }
  return connections
}

/** The titles a file gives its sheets: the literal ones, and whether any is worked out instead. */
function sheetTitlesIn(source: string): { titles: string[]; computed: boolean } {
  return {
    titles: [...new Set([...source.matchAll(/<Sheet\b[^>]*?\btitle="([^"]+)"/g)].map(found => found[1]))],
    computed: /<Sheet\b[^>]*?\btitle=\{/.test(source)
  }
}

/** The one title a file gives its sheet, or why it cannot be read as one. */
function sheetTitle(reading: Reading, relative: string): { title?: string; problem?: string } {
  const source = reading.files[relative]
  if (source === undefined) return { problem: `${relative} cannot be read` }
  const { titles, computed } = sheetTitlesIn(source)
  if (titles.length === 1 && !computed) return { title: titles[0] }
  return {
    problem: titles.length === 0
      ? `${relative} titles no sheet in words this guard can read`
      : `${relative} titles its sheets ${[...titles.map(title => `"${title}"`), ...(computed ? ['one it works out'] : [])].join(' and ')}`
  }
}

/** The file whose sheet a topic of the Settings page opens: the component it renders, followed through its import. */
function sheetFileOf(reading: Reading, topic: string): string | undefined {
  const source = fileOf(reading, SETTINGS)
  const component = new RegExp(`open\\?\\.topic === '${topic}' && <(\\w+)`).exec(source)?.[1]
  if (component === undefined) return undefined
  const from = new RegExp(`import \\{[^}]*\\b${component}\\b[^}]*\\} from '\\./(\\w+)'`).exec(source)?.[1]
  return from === undefined ? undefined : `${UI}/${from}.tsx`
}

/** The rail's pages: the id each has and the label the rail prints for it. */
function viewsIn(source: string): Array<{ id: string; label: string }> {
  const declared = /const VIEWS\b[^=]*=\s*\[([\s\S]*?)\n\]/.exec(source)?.[1]
  if (declared === undefined) {
    throw new Error(`${SHELL} no longer declares a \`VIEWS\` array: the settings page's sections are held to the rail's pages by it`)
  }
  const entries = entriesOf(declared)
  const views = entries.map(entry => ({ id: property(entry, 'id') ?? '', label: property(entry, 'label') ?? '' }))
  const unreadable = views.filter(view => view.id === '' || view.label === '')
  if (views.length === 0 || unreadable.length > 0) {
    throw new Error(`${SHELL}'s \`VIEWS\` array carries ${entries.length} pages and this guard reads an id and a label out of ${views.length - unreadable.length} of them`)
  }
  return views
}

// ── Reading a sentence ──

/** The words of one run of JSX text, by JSX's own rule: a line break and the indent round it are not a space. */
function jsxText(text: string): string {
  if (!text.includes('\n')) return text
  const lines = text.split('\n')
  return lines
    .map((line, index) => {
      let kept = line
      if (index > 0) kept = kept.replace(/^\s+/, '')
      if (index < lines.length - 1) kept = kept.replace(/\s+$/, '')
      return kept
    })
    .filter(line => line !== '')
    .join(' ')
}

/**
 * A sentence as its JSX writes it: the literal words, a gap for each brace, no tags. A `<small>`
 * is a note under the sentence, so it is left out, whether it is written plainly or chosen inside
 * a brace.
 */
function skeleton(jsx: string): string {
  let words = ''
  let text = ''
  const flush = (): void => { words += jsxText(text); text = '' }
  for (let at = 0; at < jsx.length; at++) {
    if (jsx[at] === '{') {
      const end = braceEnd(jsx, at)
      flush()
      if (!jsx.slice(at, end).includes('<small')) words += GAP
      at = end - 1
    } else if (jsx.startsWith('<small', at)) {
      const close = jsx.indexOf('</small>', at)
      if (close === -1) throw new Error('a <small> opened in the source this guard reads is never closed')
      flush()
      at = close + '</small>'.length - 1
    } else if (jsx[at] === '<') {
      flush()
      at = tagEnd(jsx, at) - 1
    } else text += jsx[at]
  }
  flush()
  return words.replace(/&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/[ \t]+/g, ' ').trim()
}

/** The fragments (`<>…</>`) written anywhere inside a piece of source, outermost first, each once. */
function fragmentsIn(source: string): string[] {
  const found: string[] = []
  let at = 0
  while ((at = source.indexOf('<>', at)) !== -1) {
    let depth = 1
    let scan = at + 2
    while (depth > 0) {
      const open = source.indexOf('<>', scan)
      const close = source.indexOf('</>', scan)
      if (close === -1) throw new Error('a fragment opened in the source this guard reads is never closed')
      if (open !== -1 && open < close) { depth++; scan = open + 2 } else { depth--; scan = close + 3 }
    }
    found.push(source.slice(at + 2, scan - 3))
    at = scan
  }
  return found
}

/** Every element of one name in a source file: where it opens, its opening tag and its children. */
function elementsIn(source: string, name: string): Array<{ at: number; tag: string; children: string; end: number }> {
  const found: Array<{ at: number; tag: string; children: string; end: number }> = []
  const opening = new RegExp(`<${name}(?=[\\s>])`, 'g')
  let match: RegExpExecArray | null
  while ((match = opening.exec(source)) !== null) {
    const start = tagEnd(source, match.index)
    if (source[start - 2] === '/') continue
    const close = source.indexOf(`</${name}>`, start)
    if (close === -1) throw new Error(`a <${name}> opened in the source this guard reads is never closed`)
    found.push({ at: match.index, tag: source.slice(match.index, start), children: source.slice(start, close), end: close })
    opening.lastIndex = close
  }
  return found
}

/** Whether a sentence has words of its own: one that is all gap is whatever some other code says. */
function worded(sentence: string): boolean {
  return sentence.split(GAP).join('').replace(/[\s.,…?!]/g, '') !== ''
}

/** The sentences one row writes: its own, or, where it only chooses between fragments, each of them. */
function sentencesOf(children: string): string[] {
  const direct = skeleton(children)
  if (worded(direct)) return [direct]
  return fragmentsIn(children).map(skeleton).filter(worded)
}

/** One sentence the window writes, and where: `page` for an opening sentence, a part's title, or `sheet` outside any part. */
interface Shown {
  under: string
  says: string
}

/** Every sentence a file's `<Lead>`s and `<Row>`s write, in the order the file writes them. */
function saysIn(source: string): Shown[] {
  const parts = elementsIn(source, 'Part').map(part => ({ from: part.at, to: part.end, title: /\btitle="([^"]+)"/.exec(part.tag)?.[1] }))
  const rows = [
    ...elementsIn(source, 'Lead').map(lead => ({ ...lead, under: 'page' })),
    ...elementsIn(source, 'Row').map(row => ({
      ...row,
      under: parts.find(part => part.from < row.at && row.at < part.to)?.title ?? 'sheet'
    }))
  ].sort((one, other) => one.at - other.at)
  return rows.flatMap(row => sentencesOf(row.children).map(says => ({ under: row.under, says })))
}

/** The function of the Settings page that writes a connection's row, state by state. */
function gearSaid(source: string): string {
  const opens = source.indexOf('const said = ')
  const closes = opens === -1 ? -1 : source.indexOf('\n  }\n', opens)
  if (opens === -1 || closes === -1) {
    throw new Error(
      `${SETTINGS} no longer writes a connection's row in a function called \`said\`: what a row says, state by state, is read out of it, so a file this guard cannot read is not a row that says nothing`
    )
  }
  return source.slice(opens, closes)
}

/** What a connection's row says, state by state. */
function gearSaysIn(source: string): Shown[] {
  const says = fragmentsIn(gearSaid(source)).map(skeleton)
  if (says.length === 0) {
    throw new Error(`${SETTINGS}'s \`said\` writes no sentence this guard can read`)
  }
  return says.map(sentence => ({ under: '', says: sentence }))
}

/** The desks the Mics page offers, by their labels, in the order `MODELS` lists them. */
function deskModelsIn(source: string): string[] {
  const declared = /const MODELS\b[^=]*=\s*\[([\s\S]*?)\n\]/.exec(source)?.[1]
  if (declared === undefined) {
    throw new Error(`${DESK} no longer declares a \`MODELS\` array: the desks the settings page lists are held to it`)
  }
  const entries = entriesOf(declared)
  const labels = entries.map(entry => property(entry, 'label') ?? '')
  if (labels.length === 0 || labels.includes('')) {
    throw new Error(`${DESK}'s \`MODELS\` array carries ${entries.length} desks and this guard reads a label out of ${labels.filter(label => label !== '').length} of them`)
  }
  return labels
}

/** The buttons an opening sentence carries beside it, by the words on them. */
function leadButtonsIn(source: string): string[] {
  return elementsIn(source, 'Lead').flatMap(lead => elementsIn(lead.tag, 'button').map(button => skeleton(button.children)))
}

// ── The page ──

/** A section's heading as the rendered page carries it. */
function headingOf(rendered: string, anchor: string): string | undefined {
  const section = new RegExp(`<section[^>]*\\bid="${anchor}"[^>]*>\\s*<h2>([\\s\\S]*?)</h2>`).exec(rendered)
  return section?.[1]
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** The page this guard reads, found by its own path rather than by where it sits in the list. */
const SETTINGS_PAGE = REFERENCE.find((page: { path: string }) => page.path === 'reference/settings.html')
if (SETTINGS_PAGE === undefined) {
  throw new Error(`${PAGE} no longer declares reference/settings.html: this guard reads the settings page by its path`)
}

/** The page as the repository holds it, the window as its sources write it. */
const LIVE: Reading = {
  sections: SETTINGS_SECTIONS,
  settingsSays: SETTINGS_SAYS,
  gearSays: GEAR_SAYS,
  deskModels: DESK_MODELS,
  deskButton: DESK_BUTTON,
  deskSays: DESK_SAYS,
  files: sources(),
  rendered: renderPage(SETTINGS_PAGE)
}

// ── The checks ──

/** What a section answers to, by kind: exactly one of them is the section's. */
const KINDS = ['part', 'topic', 'sheet', 'view'] as const

/**
 * One kind of thing the window declares in a list (the Settings page's parts, its topics) and the
 * sections that answer to it, held both ways and in order: everything the window declares has
 * exactly one section, every such section names something the window declares, and the page
 * follows the window's order.
 */
function listProblems(reading: Reading, kind: 'part' | 'topic', declared: string[], where: string): string[] {
  const sections = reading.sections.filter(section => section[kind] !== undefined)
  const problems = [
    ...declared.flatMap(entry => {
      const answering = sections.filter(section => section[kind] === entry)
      if (answering.length === 1) return []
      return [
        answering.length === 0
          ? `${where} declares the ${kind} \`${entry}\` and ${PAGE} documents no section for it: the settings page claims every setting in Cuerunner`
          : `${where} declares the ${kind} \`${entry}\` and ${PAGE} names ${answering.length} sections for it (${answering.map(section => `#${section.anchor}`).join(', ')}): exactly one section documents a ${kind}`
      ]
    }),
    ...sections
      .filter(section => !declared.includes(section[kind] as string))
      .map(section => `${PAGE}'s #${section.anchor} section answers to the ${kind} \`${section[kind]}\`, which ${where} does not declare`)
  ]
  if (problems.length > 0) return problems
  const documented = sections.map(section => section[kind] as string)
  return documented.join() === declared.join()
    ? []
    : [
        `${PAGE} documents the ${kind}s as ${documented.join(', ')} and ${where} declares them as ${declared.join(', ')}: the page's sections follow the order the window shows them in`
      ]
}

/** The Settings page's parts and the sections answering to them. */
function partProblems(reading: Reading): string[] {
  return listProblems(reading, 'part', partsIn(fileOf(reading, SETTINGS)), SETTINGS)
}

/**
 * The Settings page's topics and the sections answering to them, and what the page says each
 * connection is for: the words its row prints while it is off.
 */
function topicProblems(reading: Reading): string[] {
  const source = fileOf(reading, SETTINGS)
  const topics = topicsIn(source)
  const connections = connectionsIn(source)
  return [
    ...listProblems(reading, 'topic', topics, `${SETTINGS}'s \`TOPICS\``),
    ...connections
      .filter(connection => !topics.includes(connection.topic))
      .map(connection => `${SETTINGS}'s connection "${connection.name}" opens the topic \`${connection.topic}\`, which its \`TOPICS\` does not declare: the page has no section to hold it to`),
    ...reading.sections.flatMap(section => {
      // A section whose topic the page does not declare is named above, once.
      if (section.topic === undefined || !topics.includes(section.topic)) return []
      const connection = connections.find(candidate => candidate.topic === section.topic)
      if (connection === undefined) {
        return section.says === undefined
          ? []
          : [`${PAGE}'s #${section.anchor} section says its row reads "${section.says}", and ${SETTINGS} has no connection for the topic \`${section.topic}\` to say it`]
      }
      return section.says === connection.what
        ? []
        : [
            `${PAGE}'s #${section.anchor} section says its row reads "${section.says ?? ''}" while it is off, and ${SETTINGS}'s connection "${connection.name}" reads "${connection.what}": the page quotes the row`
          ]
    })
  ]
}

/** What the window calls the thing a section answers to, or why that cannot be read. */
function windowName(reading: Reading, section: Section): { name?: string; problems: string[] } {
  const kinds = KINDS.filter(kind => section[kind] !== undefined)
  if (kinds.length !== 1) {
    return {
      problems: [
        `${PAGE}'s #${section.anchor} section answers to ${kinds.length === 0 ? 'nothing in the window' : kinds.join(' and ')}: a section answers to exactly one part, topic, sheet or rail page`
      ]
    }
  }
  if (section.part !== undefined) return { name: section.part, problems: [] }
  if (section.view !== undefined) {
    const view = viewsIn(fileOf(reading, SHELL)).find(candidate => candidate.id === section.view)
    return view === undefined
      ? { problems: [`${PAGE}'s #${section.anchor} section answers to the rail page \`${section.view}\`, which ${SHELL}'s \`VIEWS\` does not declare`] }
      : { name: view.label, problems: [] }
  }
  if (section.sheet !== undefined) {
    const read = sheetTitle(reading, `${UI}/${section.sheet}`)
    return read.title === undefined
      ? { problems: [`${PAGE}'s #${section.anchor} section answers to the sheet in ${UI}/${section.sheet}, and ${read.problem}: the section is headed with the sheet's own title`] }
      : { name: read.title, problems: [] }
  }
  // A topic: the row's own name where it is a connection, and the title of the sheet it opens.
  const source = fileOf(reading, SETTINGS)
  if (!topicsIn(source).includes(section.topic as string)) return { problems: [] }
  const connection = connectionsIn(source).find(candidate => candidate.topic === section.topic)
  const file = sheetFileOf(reading, section.topic as string)
  if (file === undefined) {
    return {
      name: connection?.name,
      problems: [`${SETTINGS} declares the topic \`${section.topic}\` and this guard cannot find the sheet it opens: the section is held to that sheet's title`]
    }
  }
  const read = sheetTitle(reading, file)
  if (read.title === undefined) {
    return { name: connection?.name, problems: [`${SETTINGS}'s topic \`${section.topic}\` opens the sheet in ${file}, and ${read.problem}: the section is held to that sheet's title`] }
  }
  if (connection !== undefined && connection.name !== read.title) {
    return {
      name: connection.name,
      problems: [
        `${SETTINGS} calls the connection "${connection.name}" and ${file} titles its sheet "${read.title}": the page heads one section for both, so the row and the sheet it opens are called the same`
      ]
    }
  }
  return { name: connection?.name ?? read.title, problems: [] }
}

/** Every section's heading, declared and rendered, held to the window's own word for what it documents. */
function headingProblems(reading: Reading): string[] {
  return reading.sections.flatMap(section => {
    const { name, problems } = windowName(reading, section)
    if (name === undefined) return problems
    const heading = headingOf(reading.rendered, section.anchor)
    return [
      ...problems,
      ...(section.name === name
        ? []
        : [`${PAGE} names its #${section.anchor} section "${section.name}" and the window calls what it documents "${name}": the section and the window are named the same`]),
      ...(heading === undefined
        ? [`website/reference/settings.html renders no \`<section id="${section.anchor}">\` with a heading: ${PAGE} declares the section, so the page has to carry it`]
        : heading === name
          ? []
          : [`the settings page's #${section.anchor} section is headed "${heading}" and the window calls what it documents "${name}": the section and the window are named the same`])
    ]
  })
}

/** A sentence and where it is printed, as a failure names it. */
function placed(row: { under?: string; says: string }): string {
  return row.under === undefined || row.under === '' ? `"${row.says}"` : `"${row.says}" (${row.under})`
}

/**
 * One list of sentences, held both ways and in order: every sentence the page documents is one the
 * window writes there, every sentence the window writes there is documented, and the page follows
 * the window's order.
 */
function saysProblems(what: string, where: string, declared: Said[], shown: Shown[]): string[] {
  const key = (row: { under?: string; says: string }): string => `${row.under ?? ''}\u0000${row.says}`
  const written = shown.map(key)
  const documented = declared.map(key)
  const missing = declared.filter(row => !written.includes(key(row)))
  const extra = shown.filter(row => !documented.includes(key(row)))
  const twice = declared.filter((row, index) => documented.indexOf(key(row)) !== index)
  return [
    ...missing.map(row => `${PAGE} documents ${what} ${placed(row)} and ${where} writes no such sentence there: the page quotes the window`),
    ...extra.map(row => `${where} writes ${what} ${placed(row)} and ${PAGE} documents no row for it: every sentence the window prints there belongs on the page`),
    ...twice.map(row => `${PAGE} documents ${what} ${placed(row)} twice: one row documents a sentence`),
    ...(missing.length > 0 || extra.length > 0 || twice.length > 0 || written.join('\n') === documented.join('\n')
      ? []
      : [`${PAGE} documents ${what}s as ${declared.map(placed).join(', ')} and ${where} writes them as ${shown.map(placed).join(', ')}: the page follows the window's order`])
  ]
}

/** The Settings page's own rows, each under its part. */
function settingsSaysProblems(reading: Reading): string[] {
  return saysProblems('the Settings sentence', SETTINGS, reading.settingsSays, saysIn(fileOf(reading, SETTINGS)))
}

/**
 * What a connection's row says, state by state, and where: the part of the Settings page whose
 * rows are written by `said` is the one the page's `gear` section answers to, since that section
 * is where the page prints them.
 */
function gearSaysProblems(reading: Reading): string[] {
  const source = fileOf(reading, SETTINGS)
  const callers = elementsIn(source, 'Part')
    .filter(part => /\{said\(/.test(part.children))
    .map(part => /\btitle="([^"]+)"/.exec(part.tag)?.[1] ?? '')
  const gear = reading.sections.find(section => section.anchor === 'gear')
  return [
    ...saysProblems('the connection row', `${SETTINGS}'s \`said\``, reading.gearSays.map(row => ({ ...row, under: '' })), gearSaysIn(source)),
    ...(callers.length === 1 && callers[0] === gear?.part
      ? []
      : [
          `${PAGE} prints what a connection's row says in its #gear section, which answers to the part "${gear?.part ?? ''}", and ${SETTINGS} writes those rows under ${callers.length === 0 ? 'no part' : callers.map(title => `"${title}"`).join(' and ')}`
        ])
  ]
}

/** The desks the page lists, held to the ones the window offers, both ways and in order. */
function deskModelProblems(reading: Reading): string[] {
  const offered = deskModelsIn(fileOf(reading, DESK))
  const listed = reading.deskModels.map(model => model.label)
  const missing = listed.filter(label => !offered.includes(label))
  const extra = offered.filter(label => !listed.includes(label))
  return [
    ...missing.map(label => `${PAGE} lists the desk "${label}" and ${DESK}'s \`MODELS\` offers no desk with that label: the page and the window name the same desks`),
    ...extra.map(label => `${DESK}'s \`MODELS\` offers the desk "${label}" and ${PAGE} lists no row for it: every desk the window offers belongs on the page`),
    ...(missing.length > 0 || extra.length > 0 || offered.join(' / ') === listed.join(' / ')
      ? []
      : [`${PAGE} lists the desks as "${listed.join(', ')}" and ${DESK}'s \`MODELS\` offers them as "${offered.join(', ')}": the page follows the window's order`])
  ]
}

/** The button the page sends a reader to for the desk's sheet, held to the ones the opening sentence carries. */
function deskButtonProblems(reading: Reading): string[] {
  const buttons = leadButtonsIn(fileOf(reading, DESK))
  return buttons.includes(reading.deskButton)
    ? []
    : [
        `${PAGE} sends a reader to the button "${reading.deskButton}" beside the Mics page's opening sentence, and ${DESK} puts ${buttons.length === 0 ? 'no button' : buttons.map(button => `"${button}"`).join(', ')} there`
      ]
}

/** The Mics page's opening sentence and the desk's sheet, sentence by sentence. */
function deskSaysProblems(reading: Reading): string[] {
  return saysProblems('the desk sentence', DESK, reading.deskSays, saysIn(fileOf(reading, DESK)))
}

/** Every declared sentence carries one example for each gap, and the rendered page prints it. */
function printedProblems(reading: Reading): string[] {
  return [...reading.settingsSays, ...reading.gearSays, ...reading.deskSays].flatMap(row => {
    const gaps = row.says.split(GAP).length - 1
    if (gaps !== row.eg.length) {
      return [`${PAGE} declares ${placed(row)} with ${gaps} gap${gaps === 1 ? '' : 's'} and ${row.eg.length} example${row.eg.length === 1 ? '' : 's'}: one example fills each gap`]
    }
    return reading.rendered.includes(said(row))
      ? []
      : [`${PAGE} declares ${placed(row)} and website/reference/settings.html does not print it: a sentence is declared to be documented`]
  })
}

describe('the settings reference', () => {
  it('documents every part and every topic of the Settings page, and only those', () => {
    expect(partProblems(LIVE)).toEqual([])
    expect(topicProblems(LIVE)).toEqual([])
  })

  it('heads each section with the window\'s own word for what it documents', () => {
    expect(headingProblems(LIVE)).toEqual([])
  })

  it('documents the sentences the Settings page prints, as it prints them', () => {
    expect(settingsSaysProblems(LIVE)).toEqual([])
    expect(gearSaysProblems(LIVE)).toEqual([])
  })

  it('documents where the desk is set up, as the Mics page and the desk\'s sheet print it', () => {
    expect(deskModelProblems(LIVE)).toEqual([])
    expect(deskButtonProblems(LIVE)).toEqual([])
    expect(deskSaysProblems(LIVE)).toEqual([])
  })

  it('prints every sentence it declares, with an example in each gap', () => {
    expect(printedProblems(LIVE)).toEqual([])
  })

  it('reads the window it is held to rather than an empty one', () => {
    // A reader that found nothing would make every "both ways" above a comparison of two empty
    // lists, so what each one reads from the live sources is counted here.
    const settings = LIVE.files[SETTINGS]
    expect(partsIn(settings)).toEqual(['Running the show', 'Other gear', 'This computer'])
    expect(topicsIn(settings)).toHaveLength(7)
    expect(connectionsIn(settings)).toHaveLength(6)
    expect(saysIn(settings).length).toBeGreaterThanOrEqual(7)
    expect(gearSaysIn(settings).length).toBeGreaterThanOrEqual(7)
    expect(deskModelsIn(LIVE.files[DESK]).length).toBeGreaterThanOrEqual(5)
    expect(saysIn(LIVE.files[DESK]).length).toBeGreaterThanOrEqual(13)
    expect(viewsIn(LIVE.files[SHELL]).map(view => view.label)).toContain('Packs')
  })

  it('reads a sentence the way the window prints it', () => {
    expect(skeleton('It listens on port {tok(\'tcp\', String(desk.tcpPort), <b>{x}</b>)} and MIDI channel {channelWord}.')).toBe(
      'It listens on port {} and MIDI channel {}.'
    )
    // A line break between two braces is no space in JSX, and a note is not part of the sentence.
    expect(skeleton('\n  Stop {word}\n  {fade > 0 && <> over {time}</>}.\n  {fade > 0 && <small>A note.</small>}\n')).toBe('Stop {}{}.')
    expect(skeleton('Sound comes out of <b>{device}</b>.<small>Under it.</small>')).toBe('Sound comes out of {}.')
    // A row that only chooses between fragments is read as each of them.
    expect(sentencesOf('{on ? <>GO ignores a second press within {time}.</> : <>GO {every}, however close together.</>}')).toEqual([
      'GO ignores a second press within {}.',
      'GO {}, however close together.'
    ])
    expect(sentencesOf('<span>{said(connection, service)}{note}</span>')).toEqual([])
  })

  it('fails loudly on a Settings page it cannot read', () => {
    expect(() => topicsIn('const somethingElse = []')).toThrow('no longer declares a `TOPICS` array')
    expect(() => topicsIn('const TOPICS: readonly Topic[] = []')).toThrow('names no topic this guard can read')
    expect(() => connectionsIn('const TOPICS = []')).toThrow('no longer declares a `connections` array')
    expect(() => connectionsIn("const connections: Connection[] = [\n    { topic: 'remote', name: 'Remote control' }\n  ]")).toThrow(
      'carries 1 entry and this guard reads a topic, a name and what it is for out of 0 of them'
    )
    expect(() => gearSaysIn('const connections = []')).toThrow('no longer writes a connection\'s row in a function called `said`')
    expect(() => deskModelsIn('const MODEL = []')).toThrow('no longer declares a `MODELS` array')
    expect(() => viewsIn('const VIEW = []')).toThrow('no longer declares a `VIEWS` array')
  })

  it('reads a connection whose fields are written in another order', () => {
    const reordered = LIVE.files[SETTINGS].replace(
      "topic: 'backup', service: 'redundancy', name: 'Backup machine', what: 'keeps a second computer in step, ready to take over',",
      "what: 'keeps a second computer in step, ready to take over', name: \"Backup machine\", service: 'redundancy', topic: 'backup',"
    )
    expect(reordered).not.toBe(LIVE.files[SETTINGS])
    expect(connectionsIn(reordered)).toEqual(connectionsIn(LIVE.files[SETTINGS]))
  })
})

/** A reading whose copy of one source file has one thing changed in it. */
function withSource(relative: string, before: string | RegExp, after: string): Reading {
  const source = LIVE.files[relative]
  const changed = source.replace(before, after)
  // A case that changed nothing would pass for the wrong reason: the words it looks for have moved.
  if (changed === source) throw new Error(`${relative} no longer carries what this case changes: ${String(before)}`)
  return { ...LIVE, files: { ...LIVE.files, [relative]: changed } }
}

/**
 * The page and the window the repository would never commit, one failure at a time: each case
 * changes one thing in the live reading and asserts the check names it. These are the states the
 * checks exist to refuse (the connection with no section, the section answering to nothing, the
 * heading that lost the window's word, the sentence that moved) and nothing else in the suite
 * exercises them.
 */
describe('the page the checks exist to refuse', () => {
  it('names a topic the Settings page declares and the page does not document', () => {
    const without = LIVE.sections.filter(section => section.topic !== 'updates')
    expect(topicProblems({ ...LIVE, sections: without })).toEqual([
      expect.stringContaining('declares the topic `updates` and website/docs/reference.mjs documents no section for it')
    ])
  })

  it('names a connection the window adds', () => {
    const added = withSource(SETTINGS, "'timecode', 'updates']", "'timecode', 'lights', 'updates']")
    expect(topicProblems(added)).toEqual([
      expect.stringContaining('declares the topic `lights` and website/docs/reference.mjs documents no section for it')
    ])
  })

  it('names a topic two sections answer to', () => {
    const twice = [...LIVE.sections, { anchor: 'network', name: 'Network watch', topic: 'network-watch', says: 'notices sound gear on the network coming and going' }]
    expect(topicProblems({ ...LIVE, sections: twice })).toEqual([
      expect.stringContaining('declares the topic `network-watch` and website/docs/reference.mjs names 2 sections for it (#watch, #network)')
    ])
  })

  it('names a section answering to a topic the Settings page does not declare', () => {
    const rogue = LIVE.sections.map(section => (section.anchor === 'backup' ? { ...section, topic: 'redundancy' } : section))
    expect(topicProblems({ ...LIVE, sections: rogue })).toEqual([
      expect.stringContaining('declares the topic `backup` and website/docs/reference.mjs documents no section for it'),
      expect.stringContaining("website/docs/reference.mjs's #backup section answers to the topic `redundancy`")
    ])
  })

  it('names the two orders when the page documents the topics in another one', () => {
    const swapped = LIVE.sections.map(section =>
      section.anchor === 'remote' ? LIVE.sections.find(other => other.anchor === 'midi')! : section.anchor === 'midi' ? LIVE.sections.find(other => other.anchor === 'remote')! : section
    )
    expect(topicProblems({ ...LIVE, sections: swapped })).toEqual([
      expect.stringContaining(
        "website/docs/reference.mjs documents the topics as midi, remote, tablet, network-watch, backup, timecode, updates and src/renderer/src/ui/Settings.tsx's `TOPICS` declares them as remote, midi, tablet, network-watch, backup, timecode, updates"
      )
    ])
  })

  it('names a part the Settings page adds, and a part the page documents that is gone', () => {
    const added = withSource(SETTINGS, '<Part title="This computer">', '<Part title="Licence">')
    expect(partProblems(added)).toEqual([
      expect.stringContaining('declares the part `Licence` and website/docs/reference.mjs documents no section for it'),
      expect.stringContaining("website/docs/reference.mjs's #computer section answers to the part `This computer`")
    ])
  })

  it('names what a connection is for when its row says something else', () => {
    const reworded = withSource(SETTINGS, "what: 'lets a tablet or phone follow the show'", "what: 'shows the running order on a tablet'")
    expect(topicProblems(reworded)).toEqual([
      expect.stringContaining('#tablet section says its row reads "lets a tablet or phone follow the show" while it is off, and src/renderer/src/ui/Settings.tsx\'s connection "Tablet view" reads "shows the running order on a tablet"')
    ])
  })

  it('names a section whose heading loses the window\'s word', () => {
    const renamed = LIVE.rendered.replace('<h2>Backup machine</h2>', '<h2>Redundancy</h2>')
    expect(renamed).not.toBe(LIVE.rendered)
    expect(headingProblems({ ...LIVE, rendered: renamed })).toEqual([
      expect.stringContaining('the settings page\'s #backup section is headed "Redundancy" and the window calls what it documents "Backup machine"')
    ])
  })

  it('names a connection the window renames', () => {
    const renamed = withSource(SETTINGS, "name: 'Network watch'", "name: 'Gear watch'")
    expect(headingProblems(renamed)).toEqual([
      expect.stringContaining('calls the connection "Gear watch" and src/renderer/src/ui/SettingsWatch.tsx titles its sheet "Network watch"'),
      expect.stringContaining('names its #watch section "Network watch" and the window calls what it documents "Gear watch"'),
      expect.stringContaining('the settings page\'s #watch section is headed "Network watch" and the window calls what it documents "Gear watch"')
    ])
  })

  it('names a sheet and a rail page the window renames', () => {
    const sound = { ...LIVE, files: { ...LIVE.files, [`${UI}/Sound.tsx`]: LIVE.files[`${UI}/Sound.tsx`].replaceAll('<Sheet title="Sound"', '<Sheet title="Audio"') } }
    expect(headingProblems(sound)).toEqual([
      expect.stringContaining('names its #sound section "Sound" and the window calls what it documents "Audio"'),
      expect.stringContaining('the settings page\'s #sound section is headed "Sound" and the window calls what it documents "Audio"')
    ])
    const rail = withSource(SHELL, "label: 'Packs'", "label: 'Radio mics'")
    expect(headingProblems(rail)).toEqual([
      expect.stringContaining('names its #packs section "Packs" and the window calls what it documents "Radio mics"'),
      expect.stringContaining('the settings page\'s #packs section is headed "Packs" and the window calls what it documents "Radio mics"')
    ])
    const gone = withSource(SHELL, "id: 'wireless'", "id: 'packs'")
    expect(headingProblems(gone)).toEqual([
      expect.stringContaining("#packs section answers to the rail page `wireless`, which src/renderer/src/ui/Shell.tsx's `VIEWS` does not declare")
    ])
  })

  it('names a section the rendered page does not carry at all', () => {
    const absent = LIVE.rendered.replace(/<section class="panel reveal delay-3" id="backup">[\s\S]*?<\/section>/, '')
    expect(absent).not.toBe(LIVE.rendered)
    expect(headingProblems({ ...LIVE, rendered: absent })).toEqual([
      expect.stringContaining('website/reference/settings.html renders no `<section id="backup">` with a heading')
    ])
  })

  it('names a section that answers to nothing, or to two things', () => {
    const none = LIVE.sections.map(section => (section.anchor === 'sound' ? { anchor: 'sound', name: 'Sound' } : section))
    expect(headingProblems({ ...LIVE, sections: none })).toEqual([
      expect.stringContaining('#sound section answers to nothing in the window')
    ])
    const two = LIVE.sections.map(section => (section.anchor === 'sound' ? { ...section, view: 'screens' } : section))
    expect(headingProblems({ ...LIVE, sections: two })).toEqual([
      expect.stringContaining('#sound section answers to sheet and view')
    ])
  })

  it('names a Settings sentence whose words move, both ways', () => {
    const reworded = withSource(SETTINGS, 'GO ignores a second press within', 'GO skips a second press inside')
    expect(settingsSaysProblems(reworded)).toEqual([
      expect.stringContaining('documents the Settings sentence "GO ignores a second press within {}." (Running the show) and src/renderer/src/ui/Settings.tsx writes no such sentence there'),
      expect.stringContaining('writes the Settings sentence "GO skips a second press inside {}." (Running the show) and website/docs/reference.mjs documents no row for it')
    ])
  })

  it('names a Settings sentence that moves to another part', () => {
    const moved = LIVE.settingsSays.map(row => (row.says === 'Something went wrong?' ? { ...row, under: 'Running the show' } : row))
    expect(settingsSaysProblems({ ...LIVE, settingsSays: moved })).toEqual([
      expect.stringContaining('documents the Settings sentence "Something went wrong?" (Running the show)'),
      expect.stringContaining('writes the Settings sentence "Something went wrong?" (This computer)')
    ])
  })

  it('names a row the Settings page adds', () => {
    const added = withSource(SETTINGS, '<Row actions={<>\n            <button className="rd-link" onClick={() => { void openLogsFolder() }}>', '<Row>Cues are numbered by {tok(\'step\', step, null)}.</Row>\n          <Row actions={<>\n            <button className="rd-link" onClick={() => { void openLogsFolder() }}>')
    expect(settingsSaysProblems(added)).toEqual([
      expect.stringContaining('writes the Settings sentence "Cues are numbered by {}." (This computer) and website/docs/reference.mjs documents no row for it')
    ])
  })

  it('names a state a connection\'s row gains, and the rows when they move to another part', () => {
    const gained = withSource(SETTINGS, "if (service.state === 'starting')", "if (service.state === 'paused') return <><b>{connection.name}</b> is resting.</>\n    if (service.state === 'starting')")
    expect(gearSaysProblems(gained)).toEqual([
      expect.stringContaining('writes the connection row "{} is resting." and website/docs/reference.mjs documents no row for it')
    ])
    const moved = LIVE.sections.map(section => (section.anchor === 'gear' ? { ...section, part: 'This computer' } : section))
    expect(gearSaysProblems({ ...LIVE, sections: moved })).toEqual([
      expect.stringContaining('#gear section, which answers to the part "This computer", and src/renderer/src/ui/Settings.tsx writes those rows under "Other gear"')
    ])
  })

  it('names the two orders when the page documents the sentences in another one', () => {
    const swapped = [LIVE.gearSays[1], LIVE.gearSays[0], ...LIVE.gearSays.slice(2)]
    expect(gearSaysProblems({ ...LIVE, gearSays: swapped })).toEqual([
      expect.stringContaining('documents the connection rows as "{} is on, but {}.", "{} {}."')
    ])
  })

  it('names a desk the window adds, and one the page lists that is gone', () => {
    const added = withSource(DESK, "{ value: 'none', label: 'No desk', word: 'no desk' }", "{ value: 'dlive', label: 'Allen & Heath dLive', word: 'an Allen & Heath dLive' },\n  { value: 'none', label: 'No desk', word: 'no desk' }")
    expect(deskModelProblems(added)).toEqual([
      expect.stringContaining('offers the desk "Allen & Heath dLive" and website/docs/reference.mjs lists no row for it')
    ])
    const renamed = withSource(DESK, "label: 'A desk that takes MIDI notes'", "label: 'Any MIDI desk'")
    expect(deskModelProblems(renamed)).toEqual([
      expect.stringContaining('lists the desk "A desk that takes MIDI notes" and src/renderer/src/ui/MicsDesk.tsx\'s `MODELS` offers no desk with that label'),
      expect.stringContaining('offers the desk "Any MIDI desk" and website/docs/reference.mjs lists no row for it')
    ])
  })

  it('names the button when the opening sentence no longer carries it', () => {
    const renamed = withSource(DESK, '<Ico name="gear" />The desk</button>', '<Ico name="gear" />Set up the desk</button>')
    expect(deskButtonProblems(renamed)).toEqual([
      expect.stringContaining('sends a reader to the button "The desk" beside the Mics page\'s opening sentence, and src/renderer/src/ui/MicsDesk.tsx puts "Set up the desk" there')
    ])
  })

  it('names a desk sentence whose words move, one the sheet adds, and one filed under the wrong part', () => {
    const reworded = withSource(DESK, 'sends the next scene and', 'steps to the next scene and')
    expect(deskSaysProblems(reworded)).toEqual([
      expect.stringContaining('documents the desk sentence "{} sends the next scene and {} the one before." (Keys on the desk) and src/renderer/src/ui/MicsDesk.tsx writes no such sentence there'),
      expect.stringContaining('writes the desk sentence "{} steps to the next scene and {} the one before." (Keys on the desk)')
    ])
    const added = withSource(DESK, '<Part title="Keys on the desk">', '<Part title="Scenes">\n          <Rows><Row>A scene is sent {tok(\'when\', when, null)}.</Row></Rows>\n        </Part>\n        <Part title="Keys on the desk">')
    expect(deskSaysProblems(added)).toEqual([
      expect.stringContaining('writes the desk sentence "A scene is sent {}." (Scenes) and website/docs/reference.mjs documents no row for it')
    ])
    const misfiled = LIVE.deskSays.map(row => (row.says === 'A mic can be on {} in a scene.' ? { ...row, under: 'sheet' } : row))
    expect(deskSaysProblems({ ...LIVE, deskSays: misfiled })).toEqual([
      expect.stringContaining('documents the desk sentence "A mic can be on {} in a scene." (sheet)'),
      expect.stringContaining('writes the desk sentence "A mic can be on {} in a scene." (DCAs)')
    ])
  })

  it('names a declared sentence with the wrong number of examples, and one the page does not print', () => {
    const short = LIVE.deskSays.map(row => (row.says === 'DCA {} here is {} on the desk.' ? { ...row, eg: ['1'] } : row))
    expect(printedProblems({ ...LIVE, deskSays: short })).toEqual([
      expect.stringContaining('declares "DCA {} here is {} on the desk." (DCAs) with 2 gaps and 1 example')
    ])
    const unprinted = [...LIVE.settingsSays, { under: 'Running the show', says: 'Cues wait {} before they fire.', eg: ['0s'], prose: '' }]
    expect(printedProblems({ ...LIVE, settingsSays: unprinted })).toEqual([
      expect.stringContaining('declares "Cues wait {} before they fire." (Running the show) and website/reference/settings.html does not print it')
    ])
  })

  it('fails loudly on a source file it cannot read', () => {
    expect(() => readSource('src/renderer/src/ui/NotAFile.tsx')).toThrow(
      'the settings reference is held to src/renderer/src/ui/NotAFile.tsx, which cannot be read'
    )
    const { [DESK]: _gone, ...rest } = LIVE.files
    expect(() => deskSaysProblems({ ...LIVE, files: rest })).toThrow(
      'the settings reference is held to src/renderer/src/ui/MicsDesk.tsx, which cannot be read'
    )
    const { [`${UI}/Sound.tsx`]: _sound, ...quiet } = LIVE.files
    expect(headingProblems({ ...LIVE, files: quiet })).toEqual([
      expect.stringContaining('#sound section answers to the sheet in src/renderer/src/ui/Sound.tsx, and src/renderer/src/ui/Sound.tsx cannot be read')
    ])
  })
})
