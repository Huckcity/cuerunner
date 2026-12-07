// The served pages' words for places in the window, held to the window.
//
// The site sends readers to an item of the File menu, a row of the Settings page, a button on one
// of the rail's pages, and it has done so in words the app does not use: a "Redundancy" tab the
// app called "Backup machine", "Save As" and "Settings" without the ellipsis their labels carried.
// Nothing read any of it, so a page could keep pointing at a control that had moved, with every
// test green.
//
// It reads the served tree as text (`website/**/*.html`, the files `deploy-website.yml` uploads),
// the declarations in `website/docs/app-paths.mjs`, and the window's own sources:
//
//   `src/shared/fileMenu.ts`            the File menu, which is one list (`FILE_MENU`): each item's
//                                       word and the keys it is bound to. The window and the menu
//                                       bar both draw it, so the list's word is the window's word
//   `src/renderer/src/ui/Shell.tsx`     the mark's tooltip (the head `File`), that the window draws
//                                       the list's own words (`entry.label`) and which items it
//                                       leaves out (`MENU`), the rail's pages (`VIEWS`), and the
//                                       two buttons at the rail's foot (Activity, Settings)
//   `src/main/index.ts`                 that the menu bar draws the same list's words, and its
//                                       other items: Undo, Redo, The Show room, Wall of buttons,
//                                       Panic, with their keys
//   `src/renderer/src/ui/Settings.tsx`  the rows of the Settings page (`connections`)
//   `src/renderer/src/ui/Sound.tsx`     the Sound sheet's title (the head `Sound`)
//   and each file under `src/renderer/src/ui/` a declaration names as drawing a control.
//
// Each list is read with the count it holds, so an entry the reader cannot parse refuses loudly
// instead of leaving a label no page is held to.
//
// What a page's words are: what a reader meets. Inline tags are gone (they sit between the letters
// of a word: `<kbd>Ctrl</kbd>/<kbd>⌘</kbd>`), the end of a block (a table cell, a paragraph, a list
// item, a heading) is a space, character references are decoded, and the contents of `<script>`,
// `<style>` and comments are left out. A table row is read only when its keys cell carries an
// accelerator one of the app's menus declares, so a prose cell that happens to equal a label is
// neither a row nor a way to silence one.
//
// A path is read the way a reader follows one: from a head the window shows (`File`, `Settings`, a
// rail page, `Activity`, `Sound`) and then, arrow by arrow, as one of the names the window or the
// declaration has where the page starts one, or up to three words where it starts something
// nothing names (which is how a page pointing at a control that has gone is read at all). One
// segment may name two controls joined by "or", and the words after the join belong to the path.
//
// What it holds:
//   - every declared path is still on its page, and every declared keyboard row still reads so;
//   - a File menu word is the one list's word for that item, letter for letter, the item is one
//     the window's menu has, and the window and the menu bar both still draw the list's words;
//   - a Settings row's word is the row's name;
//   - a control's word is drawn in the file the declaration names, and that file is one of the
//     page's the head names (`Mics → …` in `ui/Mics*.tsx`);
//   - a keyboard row prints the keys the menu binds the item to;
//   - a path, or a row for bound keys, that nothing declares fails by name, with the window's word
//     for it where the page's word is nearly one (another case, a lost ellipsis, the item's id);
//   - a path under a caret (`Cuerunner ▾ → …`) fails: the window has no such menu.
// Where the docs build renders a page a failure names the module to edit, because
// `scripts/docs-build.test.ts` refuses a served page that is not what its module renders.
//
// What it can no longer see, now that the classic window's files are gone. The classic guard read
// a list of tabs for each of two dialogs, so every word after `Settings →` or `Show Settings →`
// answered to a declared tab. The new window declares fewer lists: the Settings rows and the rail's
// pages are lists, and everything else a page points at (a button, a heading, a switch) is drawn
// in JSX. For those the guard holds that the word is drawn in a named file as a button's text, a
// `title=` or a `label=`; it does not know which element, or that the element is where the path
// says on the screen. That a file belongs to the page a head names leans on how `ui/` names its
// files. And as before: the words are held, never the pixels; a word the window computes, a
// control that moved while its word stayed, and a sentence a page quotes with no arrow in it are
// beyond a text guard (`scripts/reference-page.test.ts` holds the Settings page's sentences).
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// @ts-ignore — js file, no type declarations
import { APP_PATHS } from '../website/docs/app-paths.mjs'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

/** The declaration the paths live in, named in the failures: covering a path is its job. */
const DECLARATION = 'website/docs/app-paths.mjs'
/** The directory the page modules live in: a built page is rendered from one of them. */
const MODULES = 'website/docs'
/** The directory the window's own files live in: a declared control names a file here. */
const UI = 'src/renderer/src/ui'
/** The window itself: the mark, the File menu it draws from the shared list, the rail. */
const SHELL = `${UI}/Shell.tsx`
/** The file the File menu is declared in: the one list of its words and keys. */
const FILE_MENU = 'src/shared/fileMenu.ts'
/** The file the menu bar is built in: the File menu from the list, and Edit, View and Playback. */
const MAIN = 'src/main/index.ts'
/** The Settings page, whose rows are a list. */
const SETTINGS = `${UI}/Settings.tsx`
/** The Sound sheet, whose title is a head. */
const SOUND = `${UI}/Sound.tsx`

/** The five files the heads and the lists are read out of; a declared control adds its own. */
const SOURCES = [SHELL, FILE_MENU, MAIN, SETTINGS, SOUND]

/**
 * The files that draw each head's page, by the start of their names: `Mics → The desk` is drawn in
 * a `ui/Mics*.tsx`. A head not listed here is drawn in files that start with its own word.
 */
const PAGE_FILES: Record<string, string[]> = {
  File: ['FileSheets'],
  Order: ['RunningOrder', 'Cue', 'Lists']
}

/** One app declaration a path's word answers to, in the module's own spelling. */
interface RawName {
  menu?: string
  item?: string
  row?: string
  control?: string
  /** The words are the page's own: they say what the keys do and quote no label. */
  own?: boolean
}

/** One declared path, as `website/docs/app-paths.mjs` writes it. */
interface RawPath {
  page: string
  printed: string
  names: RawName[]
}

/** The kinds a declared word may be, which is what the app declares it under. */
const KINDS = ['menu', 'item', 'row', 'control'] as const

/** One kind of app declaration. */
type Kind = (typeof KINDS)[number] | 'nothing'

/** A path word's app declaration, as the checks read it. */
interface Name {
  kind: Kind
  /** The id the app declares it under; for a control, the file under `ui/` that draws it. */
  id: string
  /** Whether the words are the page's own and not the app's label. */
  own: boolean
  /** How a failure names the declaration: `the Settings row \`backup\``. */
  what: string
}

/** One declared path, as the checks read it: the page and the words, and what each word names. */
interface Declared {
  /** The page under `website/`, as the declaration names it. */
  page: string
  /** The page as a failure names it, with the module that renders it when one does. */
  location: string
  /** The path as the page prints it. */
  printed: string
  /** Both of the above as a failure opens with them: `<page> prints "<words>"`. */
  said: string
  names: Name[]
}

/** An item of one of the app's menus: what it is called, the keys it is bound to, and where. */
interface MenuItem {
  /** Which menu declares it: a File menu `action`, or another menu's `id`. */
  kind: 'menu' | 'item'
  id: string
  /**
   * The word a page is held to. A File menu item has one word, the shared list's, which the window
   * and the menu bar both draw; the menu bar's other items have the menu bar's.
   */
  label: string
  /** The file that word is read from. */
  file: string
  /** Whether the window's own File menu has the item. The menu bar's other items never do. */
  inWindow: boolean
  accelerator?: string
  /** The file the keys are read from. */
  keysFile: string
}

/** Something the window lists by id: a rail page, or a Settings row. */
interface Listed {
  id: string
  label: string
  /** A Settings row's service, which is another id a page may have drifted to. */
  service?: string
}

/** One cell of a table row, as a page prints it: its words, and whether it carries a key. */
interface Cell {
  text: string
  kbd: boolean
}

/** One row of a served table, read for the keys and the words beside them. */
interface Row {
  cells: Cell[]
}

/** One page as the deploy serves it: the file under `website/`, its markup, words and table rows. */
interface Page {
  page: string
  /** The page as a failure names it, with the module that renders it when one does. */
  location: string
  /** Its markup, as the guard reads a row's cells out of it. */
  html: string
  /** The page's words, read as a reader reads them. */
  text: string
  /** Its rows, each read for the keys and the words beside them. */
  rows: Row[]
}

/** What one check reads: the served tree, the app's sources, and the declaration. */
interface Reading {
  /** Every page the deploy serves, as the file it uploads. */
  pages: Page[]
  /** The app's own sources, by path, so a case can hand the checks a rename the tree never had. */
  files: Record<string, string>
  /** The declared paths. */
  paths: Declared[]
}

/** A head a path starts at: the word the window shows, and the file that shows it. */
interface HeadWord {
  word: string
  /** What it is: the File menu, the Settings page, a rail page, or the Sound sheet. */
  kind: 'file' | 'settings' | 'page' | 'sheet'
  file: string
}

/** The window's own words, read out of the sources the declaration answers to. */
interface WordBook {
  heads: HeadWord[]
  /** Every item of the File menu, and every item of the other menus that carries an accelerator. */
  items: MenuItem[]
  /** The rows of the Settings page. */
  rows: Listed[]
  /** The words the declaration names controls by, which a path's reader knows as names too. */
  controls: string[]
}

/** A path found in a page's words: where it sits, and the words it runs to. */
interface Found {
  index: number
  path: string
}

/** Reads a file a check cannot run without: an absent one is a failure, never a skip. */
function readFile(relative: string): string {
  try {
    return fs.readFileSync(path.join(root, relative), 'utf-8')
  } catch (cause) {
    throw new Error(
      `the served pages' app words: ${relative} cannot be read — ${(cause as Error).message}: a page held to a label that cannot be read is held to nothing`
    )
  }
}

/**
 * The file's text with its own line wrapping taken out — a label an array literal or a JSDoc wraps
 * across two lines reads as the one label it is, and a JSDoc's `*` prefixes go with the breaks —
 * so a label is read as the operator meets it in the app.
 */
const unwrapped = (source: string): string => source.replace(/\n\s*\*\s?/g, ' ')

/** A word read out of a source, or a failure naming the file: a comparison against nothing holds nothing. */
function labelIn(file: string, source: string, pattern: RegExp, what: string): string {
  const found = pattern.exec(unwrapped(source))
  if (found === null) {
    throw new Error(
      `${file} no longer carries ${what}: the guard reads it out of the source itself (${pattern}), so the file has to be read where the word moved`
    )
  }
  return found[1].replace(/\s+/g, ' ').trim()
}

/**
 * The body of something a source declares — from `const NAME` to the line that closes it — or a
 * failure naming the file. `open` and `close` are the brackets it is written in.
 */
function bodyIn(file: string, source: string, declaration: string, open: string, close: string): string {
  const text = unwrapped(source)
  const from = text.indexOf(`const ${declaration}`)
  // From the opening bracket itself, never from a type annotation's `[]` or `<…>`.
  const start = from === -1 ? -1 : text.indexOf(`= ${open}`, from)
  // It closes on the first line that starts with its closing bracket.
  const length = start === -1 ? -1 : text.slice(start).search(new RegExp(`\\n\\s*\\${close}`))
  if (from === -1 || start === -1 || length === -1) {
    throw new Error(`${file} no longer declares \`${declaration}\` the way this guard reads it: the window's own words are read out of it`)
  }
  return text.slice(start, start + length)
}

/** Refuses a list the reader took fewer entries from than it holds. */
function counted<T>(file: string, declaration: string, what: string, read: T[], holds: number, lost: string): T[] {
  if (read.length !== holds) {
    throw new Error(`${file}'s \`${declaration}\` holds ${holds} ${what} and this guard reads ${read.length}: ${lost}`)
  }
  if (read.length === 0) {
    throw new Error(`${file}'s \`${declaration}\` names no ${what} this guard can read, so a path answering to one would be held to nothing`)
  }
  return read
}

/** The File menu as `src/shared/fileMenu.ts` declares it: each action, its word, and its keys. */
function fileMenuIn(source: string): Array<{ id: string; label: string; accelerator?: string }> {
  const body = bodyIn(FILE_MENU, source, 'FILE_MENU', '[', ']')
  const items = [...body.matchAll(/\{\s*action:\s*'([\w-]+)',\s*label:\s*'([^']+)'(?:,\s*accelerator:\s*'([^']+)')?\s*\}/g)].map(found => ({
    id: found[1],
    label: found[2],
    accelerator: found[3]
  }))
  return counted(FILE_MENU, 'FILE_MENU', 'items', items, (body.match(/\{/g) ?? []).length, 'an item it cannot read is a label and a key binding no page would be held to')
}

/**
 * Holds that the window and the menu bar both draw the File menu's items in the shared list's own
 * words. A page is held to `FILE_MENU`, and that holds it to what an operator reads only while
 * both draw `entry.label`: a window or a menu bar that words the items itself again would have the
 * pages held to a list nobody reads, so either one refuses loudly here.
 */
function drawnFromTheList(shell: string, main: string): void {
  if (!/\bMENU\.map\([\s\S]*?<span>\{entry\.label\}<\/span>/.test(unwrapped(shell))) {
    throw new Error(
      `${SHELL} no longer draws its File menu's items as \`<span>{entry.label}</span>\`: the window's word for an item is read as the label ${FILE_MENU} gives it, so a window that words them itself is one no page would be held to`
    )
  }
  if (!/\bFILE_MENU\b[\s\S]*?\blabel:\s*entry\.label\b/.test(unwrapped(main))) {
    throw new Error(
      `${MAIN} no longer builds the menu bar's File menu with \`label: entry.label\`: the menu bar and the window draw one list (${FILE_MENU}), and a menu bar that words the items itself has come to disagree with the window`
    )
  }
}

/** The File menu items the window's own menu leaves out, read from the filter that drops them. */
function leftOutIn(source: string): string[] {
  const text = unwrapped(source)
  const from = text.indexOf('const MENU = FILE_MENU.filter(')
  const to = from === -1 ? -1 : text.indexOf('\n})', from)
  if (from === -1 || to === -1) {
    throw new Error(`${SHELL} no longer builds its File menu as \`const MENU = FILE_MENU.filter(…)\`: which items the window has is read out of that filter`)
  }
  return [...new Set([...text.slice(from, to).matchAll(/action\s*!==\s*'([\w-]+)'/g)].map(found => found[1]))]
}

/** The rail's pages, read from the list the shell draws the rail from. */
function railIn(source: string): Listed[] {
  const body = bodyIn(SHELL, source, 'VIEWS', '[', ']')
  const pages = [...body.matchAll(/\{\s*id:\s*'([\w-]+)',\s*icon:\s*'[\w-]+',\s*label:\s*'([^']+)'\s*\}/g)].map(found => ({ id: found[1], label: found[2] }))
  return counted(SHELL, 'VIEWS', 'pages', pages, (body.match(/\{/g) ?? []).length, 'a page it cannot read is a head no path could start at')
}

/** The rows of the Settings page, read from the list the page draws them from. */
function rowsIn(source: string): Listed[] {
  const body = bodyIn(SETTINGS, source, 'connections', '[', ']')
  const rows = [...body.matchAll(/topic:\s*'([\w-]+)',\s*service:\s*'([\w-]+)',\s*name:\s*'([^']+)'/g)].map(found => ({
    id: found[1],
    service: found[2],
    label: found[3]
  }))
  return counted(SETTINGS, 'connections', 'rows', rows, (body.match(/\btopic:/g) ?? []).length, 'a row it cannot read is a name a path would answer for nothing')
}

/** The items of the menu bar's other menus, read from the window's menu template by their `id`. */
function otherMenuIn(source: string): MenuItem[] {
  const items = [...unwrapped(source).matchAll(/\{\s*id:\s*'([\w-]+)',\s*label:\s*'([^']+)',\s*accelerator:\s*'([^']+)'/g)].map(found => ({
    kind: 'item' as const,
    id: found[1],
    label: found[2],
    file: MAIN,
    inWindow: false,
    accelerator: found[3],
    keysFile: MAIN
  }))
  const declared = (unwrapped(source).match(/accelerator:\s*'/g) ?? []).length
  if (items.length !== declared) {
    throw new Error(
      `${MAIN} declares ${declared} accelerators and this guard reads ${items.length} items: an item it cannot read is a key binding no keyboard row would be held to`
    )
  }
  if (items.length === 0) {
    throw new Error(
      `${MAIN} carries no menu item with an accelerator this guard can read: the Edit menu's Undo and Redo and the Playback menu's Panic are declared there, and a keyboard row is bound by exactly those keys`
    )
  }
  return items
}

/** The window's own words: its heads, its menus' items, its Settings rows, and the declared controls. */
function words(reading: Reading): WordBook {
  const shell = reading.files[SHELL]
  drawnFromTheList(shell, reading.files[MAIN])
  const leftOut = leftOutIn(shell)
  const menu: MenuItem[] = fileMenuIn(reading.files[FILE_MENU]).map(item => ({
    kind: 'menu' as const,
    id: item.id,
    // The window draws `entry.label`, and so does the menu bar: the list's word is the word.
    label: item.label,
    file: FILE_MENU,
    inWindow: !leftOut.includes(item.id),
    accelerator: item.accelerator,
    keysFile: FILE_MENU
  }))
  // The Activity button's tooltip goes on to say what the page is for; its name is what comes first.
  const activity = labelIn(SHELL, shell, /setView\('activity'\)\}\s*title="([^":]+)/, "the Activity button's tooltip, at the foot of the rail")
  const settings = labelIn(SHELL, shell, /setView\('settings'\)\}\s*title="([^"]+)"/, "the Settings button's tooltip, at the foot of the rail")
  return {
    heads: [
      { word: labelIn(SHELL, shell, /<button className="rd-mark"[^\n]*?\btitle="([^"]+)"/, "the mark's tooltip, which names the File menu"), kind: 'file', file: SHELL },
      { word: settings, kind: 'settings', file: SHELL },
      ...railIn(shell).map(page => ({ word: page.label, kind: 'page' as const, file: SHELL })),
      { word: activity, kind: 'page', file: SHELL },
      { word: labelIn(SOUND, reading.files[SOUND], /<Sheet title="([^"]+)"/, "the Sound sheet's title"), kind: 'sheet', file: SOUND }
    ],
    items: [...menu, ...otherMenuIn(reading.files[MAIN])],
    rows: rowsIn(reading.files[SETTINGS]),
    controls: [...new Set(reading.paths.flatMap(entry => controlWords(entry)))]
  }
}

/** The character references a served page writes, decoded to the characters a reader meets. */
const NAMED_REFERENCES: Record<string, string> = {
  hellip: '…',
  rarr: '→',
  larr: '←',
  uarr: '↑',
  darr: '↓',
  mdash: '—',
  ndash: '–',
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  times: '×',
  middot: '·',
  copy: '©'
}

/** Every character reference in a page's text, read back to the character it stands for. */
function decode(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, decimal: string) => String.fromCodePoint(Number(decimal)))
    .replace(/&([a-z]+);/gi, (whole, name: string) => NAMED_REFERENCES[name.toLowerCase()] ?? whole)
}

/**
 * A page's words as a reader reads them: its scripts, its styles and its comments left out — none
 * of them is a word on the page — the end of a block read as the space it is (a path in one table
 * cell does not run on into the next cell's first word), every other tag gone, an inline element's
 * tags sitting between the letters of a word (`<kbd>Ctrl</kbd>/<kbd>⌘</kbd>`), its character
 * references decoded, and its runs of space closed, since the markup's own line breaks are where a
 * path wraps.
 */
const wordsOf = (html: string): string =>
  decode(
    html
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<\/(?:td|th|tr|p|li|h[1-6]|div|dt|dd|figcaption|summary|section)>|<br\b[^>]*>/gi, ' ')
      .replace(/<[^>]*>/g, '')
  )
    .replace(/\s+/g, ' ')
    .trim()

/**
 * The module each page is rendered from, by the path that module declares it under: the served
 * `.html` is build output, and `scripts/docs-build.test.ts` holds it to the module that renders it,
 * so a failure names the file to edit, which is the module. A hand-written page — the redundancy
 * walkthrough, the landing page — is rendered by nothing and appears in no entry.
 */
function pageModules(): Record<string, string> {
  let entries: string[]
  try {
    entries = fs.readdirSync(path.join(root, MODULES), { encoding: 'utf-8' })
  } catch (cause) {
    throw new Error(
      `the served pages' app words: ${MODULES}/ cannot be walked — ${(cause as Error).message}: a failure would name a page without naming the module that renders it`
    )
  }
  const renders: Record<string, string> = {}
  for (const entry of entries.filter(name => name.endsWith('.mjs')).sort()) {
    for (const declared of readFile(`${MODULES}/${entry}`).matchAll(/path:\s*'([^']+)'/g)) {
      renders[declared[1]] = `${MODULES}/${entry}`
    }
  }
  return renders
}

/** The module each served page is rendered from, read once. */
const RENDERS = pageModules()

/** A page as a failure names it: the file the deploy serves, and the module that renders it. */
function locationOf(page: string): string {
  const module = RENDERS[page]
  return module === undefined ? `website/${page}` : `website/${page} (rendered by ${module})`
}

/**
 * Every page under `website/` a deploy serves, as it stands: the hand-written ones and the ones the
 * docs build renders. `deploy-website.yml` uploads the tree itself, so the committed `.html` is
 * what a visitor reads, and it is what the walk reads the paths out of.
 */
function servedPages(): Page[] {
  let entries: string[]
  try {
    entries = fs.readdirSync(path.join(root, 'website'), { recursive: true, encoding: 'utf-8' })
  } catch (cause) {
    throw new Error(`the served pages' app words: website/ cannot be walked — ${(cause as Error).message}`)
  }
  const pages = entries.map(entry => entry.split(path.sep).join('/')).filter(entry => entry.endsWith('.html')).sort()
  if (pages.length === 0) {
    throw new Error("the served pages' app words: website/ holds no page to read, so a pass here would mean nothing")
  }
  return pages.map(page => pageReading(page, readFile(`website/${page}`)))
}

/** One page's reading: its markup, its words and its rows, from the file as the tree holds it. */
function pageReading(page: string, html: string): Page {
  return {
    page,
    location: locationOf(page),
    html,
    text: wordsOf(html),
    // A row may carry attributes (`<tr class="…">`), so the tag is read for its name alone.
    rows: [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map(row => ({
      cells: [...row[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map(cell => ({
        text: wordsOf(cell[1]),
        kbd: /<kbd\b/.test(cell[1])
      }))
    }))
  }
}

/** One declared word, as the checks read it — refused loudly when an entry sets two kinds. */
function nameOf(entry: RawPath, name: RawName): Name {
  const set = KINDS.filter(kind => name[kind] !== undefined)
  if (set.length > 1) {
    throw new Error(
      `${DECLARATION} answers for ${set.map(kind => `\`${kind}: '${name[kind]}'\``).join(' and ')} in one word on the path "${entry.printed}" of website/${entry.page}: a word answers to one app declaration, and a guard given two would hold one of them against nothing`
    )
  }
  const [kind = 'nothing'] = set
  const id = kind === 'nothing' ? '' : String(name[kind])
  const what =
    kind === 'menu'
      ? `the File menu item \`${id}\``
      : kind === 'item'
        ? `the menu bar's item \`${id}\``
        : kind === 'row'
          ? `the Settings row \`${id}\``
          : kind === 'control'
            ? `a control drawn in ${UI}/${id}`
            : 'nothing the app declares'
  return { kind, id, own: name.own === true, what }
}

/** The declaration as the checks read it: each word resolved, the page and its words composed once. */
function declared(paths: RawPath[]): Declared[] {
  return paths.map(entry => ({
    page: entry.page,
    location: locationOf(entry.page),
    printed: entry.printed,
    said: `${locationOf(entry.page)} prints "${entry.printed}"`,
    names: entry.names.map(name => nameOf(entry, name))
  }))
}

/** A label without the ellipsis a page may have dropped, for the near-miss hint alone. */
const bare = (label: string): string => label.replace(/…$/, '')

/**
 * The words of a path, in the order the arrows walk them. One segment may name two controls, which
 * the page joins with its own word (`Settings → Remote control or MIDI` names both rows), so a
 * segment is split on that word only when the declaration answers for more words than the arrows
 * separate. Read over the declaration's words alone, never over a page, so the splitter never
 * guesses.
 */
function wordsOfPath(printed: string, expected: number): string[] {
  const walked = printed.split(/\s+→\s+/)
  if (walked.length - 1 < expected && /\s+or\s+/.test(walked[walked.length - 1])) {
    return [...walked.slice(0, -1), ...walked[walked.length - 1].split(/\s+or\s+/)]
  }
  return walked
}

/** The words a declared path names controls by: each word that answers to a `control`. */
function controlWords(entry: Declared): string[] {
  const walked = wordsOfPath(entry.printed, entry.names.length)
  // A label on its own has no head in front of its first word; every other shape has one.
  const offset = walked.length === 1 ? 0 : 1
  return entry.names.flatMap((name, index) => (name.kind === 'control' && walked[index + offset] !== undefined ? [walked[index + offset]] : []))
}

/**
 * An accelerator as the keys a page prints, read as a set: `CmdOrCtrl` is the app's spelling of the
 * one key that differs between the keyboards, and the app and the site write the modifiers in
 * different orders (`Shift+CmdOrCtrl+Z` is the site's `Ctrl/⌘ + Shift + Z`), so the order is the
 * set's and neither writer's.
 */
function keysOf(accelerator: string): string {
  return accelerator
    .split('+')
    .map(part => part.trim())
    .map(part => (part === 'CmdOrCtrl' ? 'Ctrl/⌘' : part))
    .sort()
    .join(' + ')
}

/** The item a declared word answers to, from whichever menu declares it. */
function itemFor(book: WordBook, name: Name | undefined): MenuItem | undefined {
  if (name === undefined) return undefined
  if (name.kind === 'menu' || name.kind === 'item') return book.items.find(item => item.kind === name.kind && item.id === name.id)
  return undefined
}

/** What a declared path's head is: a place the window shows, the keys of an item, or nothing. */
type Head =
  | { kind: 'window'; head: HeadWord }
  | { kind: 'keys'; item: MenuItem }
  | { kind: 'label' }
  | { kind: 'unknown' }

/**
 * The head a declared path hangs off, read from the words it prints: a place the window shows (the
 * File menu, the Settings page, a rail page, the Sound sheet), the keys one of the app's items is
 * bound to (a row of the keyboard reference), or nothing at all (a label printed on its own, which
 * carries its own words and no head).
 */
function headOf(book: WordBook, entry: Declared): Head {
  const walked = wordsOfPath(entry.printed, entry.names.length)
  const place = book.heads.find(head => head.word === walked[0])
  if (place !== undefined && walked.length > 1) return { kind: 'window', head: place }
  const item = itemFor(book, entry.names[0])
  if (item?.accelerator !== undefined && walked.length > 1) return { kind: 'keys', item }
  return walked.length === 1 ? { kind: 'label' } : { kind: 'unknown' }
}

/** Whether a declared path is a row of the keyboard reference: the keys first, then the words. */
function isRow(book: WordBook, entry: Declared): boolean {
  return headOf(book, entry).kind === 'keys'
}

/**
 * The words a page writes without the app's help: up to three words, stopping at punctuation, and
 * at an ellipsis, which is where a label ends (`Save as… writes one` is two words of label).
 */
function upToThree(from: string): string {
  const word = "[\\w⌘/&'’-]+"
  const label = new RegExp(`^(${word}(?:\\s+${word}){0,2}?…)`).exec(from)
  return label?.[1] ?? new RegExp(`^(${word}(?:\\s+${word}){0,2})`).exec(from)?.[1] ?? ''
}

/** Whether a name ends where the page's word does, and not inside it. */
function wholeWord(text: string, name: string): boolean {
  return text.startsWith(name) && !/[\p{L}\p{N}]/u.test(text.slice(name.length, name.length + 1))
}

/**
 * One segment of a page's path, read from the text after an arrow: a name the window or the
 * declaration has where the page starts one (`Backup machine`, `Pack the show to hand over…`, `The
 * desk`), and, where it starts something nothing names, up to three words, so a page pointing at a
 * control that has gone is read at all. A segment may name two controls joined by the page's own
 * word, and the words after that join belong to the path.
 */
function pathWord(book: WordBook, text: string): string {
  const names = [...book.items.map(item => item.label), ...book.rows.map(row => row.label), ...book.controls].sort((a, b) => b.length - a.length)
  const rest = text.replace(/^\s+/, '')
  const first = names.find(name => wholeWord(rest, name)) ?? upToThree(rest)
  const join = first === '' ? null : /^\s+or\s+/.exec(rest.slice(first.length))
  if (join === null) return first
  const after = rest.slice(first.length + join[0].length)
  const second = names.find(name => wholeWord(after, name)) ?? upToThree(after)
  return second === '' ? first : `${first} or ${second}`
}

/** The paths a page's words walk: from a head the window shows, arrow by arrow, to their end. */
function pathsIn(book: WordBook, text: string): Found[] {
  const heads = book.heads
    .map(head => head.word)
    .sort((a, b) => b.length - a.length)
    .map(head => head.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const found: Found[] = []
  // A head is a whole word: `Profile →` is no path from `File`.
  for (const match of text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])(?:${heads.join('|')})\\s*→`, 'gu'))) {
    const head = match[0].replace(/\s*→$/, '')
    let at = (match.index ?? 0) + match[0].length
    let walked = head
    for (;;) {
      const lead = /^\s*/.exec(text.slice(at))?.[0].length ?? 0
      const word = pathWord(book, text.slice(at))
      if (word === '') break
      walked = `${walked} → ${word}`
      at += lead + word.length
      const arrow = /^\s*→/.exec(text.slice(at))
      if (arrow === null) break
      at += arrow[0].length
    }
    found.push({ index: match.index ?? 0, path: walked })
  }
  return found
}

/** Where a page prints the words a declaration holds it to, so a walk can tell covered from not. */
function rangesOf(text: string, printed: string[]): Array<{ from: number; to: number }> {
  const ranges: Array<{ from: number; to: number }> = []
  for (const words of printed) {
    let from = text.indexOf(words)
    while (from !== -1) {
      ranges.push({ from, to: from + words.length })
      from = text.indexOf(words, from + 1)
    }
  }
  return ranges
}

/**
 * The window's own word for the thing a walked path ends on, when the page's word is nearly one of
 * the window's: the same letters in another case, a label that has lost its ellipsis, or the id
 * behind it (`Export Bundle…` is the item `export-bundle`, whatever the window calls it now). A
 * page that drifts that far gets a failure saying what to write; a word the window has nothing
 * for is left without one.
 */
function nearMiss(book: WordBook, walked: string): string {
  const last = wordsOfPath(walked, 1).pop()?.trim() ?? ''
  const same = (a: string): boolean => a.toLowerCase() === last.toLowerCase() || bare(a).toLowerCase() === bare(last).toLowerCase()
  const slug = bare(last).toLowerCase().replace(/\s+/g, '-')
  const near = [
    ...book.items.map(item => ({ label: item.label, file: item.file, also: [item.id] })),
    ...book.rows.map(row => ({ label: row.label, file: SETTINGS, also: [row.id, row.service ?? row.id] }))
  ].find(candidate => same(candidate.label) || candidate.also.some(other => same(other) || other === slug))
  return near === undefined || near.label === last ? '' : `, where the window calls that "${near.label}" (${near.file})`
}

/** Whether a source draws a word: a button's or a heading's text, a `title=`, or a `label=`. */
function draws(source: string, word: string): boolean {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?:>[ \\t]*|\\b(?:title|label)=["'])${escaped}(?:[ \\t]*<|[ \\t]*\\n|["'])`).test(source)
}

/**
 * Every declared path's own words, held to the window: the head the path hangs off, the keys a row
 * prints, and the word each segment names. A File menu word and a keyboard row carry the item's
 * word exactly — unless the entry says the words are the page's own, which the row answers for
 * with its keys, and which `renderProblems` holds the page to.
 */
function wordProblems(reading: Reading): string[] {
  const book = words(reading)
  const problems: string[] = []
  for (const entry of reading.paths) {
    const walked = wordsOfPath(entry.printed, entry.names.length)
    const first = entry.names[0]
    if (first === undefined) {
      problems.push(`${DECLARATION} declares "${entry.printed}" on ${entry.location} and names no app control it answers to`)
      continue
    }
    const head = headOf(book, entry)
    if (head.kind === 'unknown') {
      problems.push(
        `${entry.said}, and its head "${walked[0]}" is neither a place the window shows (${book.heads.map(place => place.word).join(', ')}: ${SHELL}, ${SOUND}) nor keys an item of the app's menus is bound to`
      )
      continue
    }
    if (head.kind === 'keys') {
      const keys = head.item.accelerator as string
      if (keysOf(walked[0]) !== keysOf(keys)) {
        problems.push(
          `${entry.said} with the keys "${walked[0]}", and ${head.item.keysFile} binds ${first.what} to "${keysOf(keys)}": a row belongs to the item whose accelerator it prints`
        )
      }
    }
    const offset = head.kind === 'label' ? 0 : 1
    entry.names.forEach((name, index) => {
      const printedWord = walked[index + offset]
      if (printedWord === undefined) {
        problems.push(`${DECLARATION} answers for ${name.what} on the path "${entry.printed}" of ${entry.location}, which prints no such segment`)
        return
      }
      if (name.kind === 'nothing') {
        problems.push(`${entry.said} with the segment "${printedWord}", and ${DECLARATION} says what none of it answers to`)
        return
      }
      if (name.kind === 'control') {
        const file = `${UI}/${name.id}`
        const source = reading.files[file]
        if (source === undefined) {
          problems.push(`${entry.said} with a word answering to ${name.what}, and there is no such file to read it from`)
          return
        }
        if (!draws(source, printedWord)) {
          problems.push(`${entry.said} with the segment "${printedWord}", and ${file} draws no button, heading or switch with those words`)
        }
        if (head.kind === 'window') {
          const starts = PAGE_FILES[head.head.word] ?? [head.head.word]
          if (!starts.some(start => name.id.startsWith(start))) {
            problems.push(
              `${entry.said} from the head "${head.head.word}", and ${DECLARATION} says the word is drawn in ${file}, which is not one of that place's files (${starts.map(start => `${UI}/${start}*.tsx`).join(', ')})`
            )
          }
        }
        return
      }
      if (name.kind === 'row') {
        const row = book.rows.find(candidate => candidate.id === name.id)
        if (row === undefined) {
          problems.push(`${entry.said} with a word answering to ${name.what}, which ${SETTINGS} does not list`)
          return
        }
        if (head.kind !== 'window' || head.head.kind !== 'settings' || index !== 0) {
          problems.push(`${entry.said} with a word answering to ${name.what}, and a row of the Settings page is the first word after that page's own head`)
        }
        if (printedWord !== row.label) {
          problems.push(`${entry.said} with the segment "${printedWord}", and ${SETTINGS} calls ${name.what} "${row.label}"`)
        }
        return
      }
      const item = itemFor(book, name)
      if (item === undefined) {
        problems.push(`${entry.said} with a word answering to ${name.what}, which the app does not declare`)
        return
      }
      if (head.kind !== 'keys') {
        // Outside a keyboard row a menu word is a place to go, and the place is the window's menu.
        if (name.kind === 'item') {
          problems.push(`${entry.said} with a word answering to ${name.what}, which is in the menu bar and nowhere in the window: only a keyboard row answers to it`)
          return
        }
        if (!item.inWindow) {
          problems.push(`${entry.said} with a word answering to ${name.what}, which the window's own File menu leaves out (${SHELL})`)
          return
        }
        if (head.kind === 'window' && (head.head.kind !== 'file' || index !== 0)) {
          problems.push(`${entry.said} with a word answering to ${name.what}, and a File menu item is the first word after the File menu's own head`)
        }
      }
      // Words the page owns are held to the page, and the row's keys to the item, both above.
      if (name.own) return
      if (printedWord !== item.label) {
        problems.push(`${entry.said} with the segment "${printedWord}", and ${item.file} calls ${name.what} "${item.label}"`)
      }
    })
  }
  return problems
}

/**
 * Every declared path, held to the page that prints it: a declared path must still be there. A
 * path is read as prose — its own words, in the page's text — or, when it writes the keys an item
 * is bound to first, as a row of a table, where the two halves are those keys and the words beside
 * them.
 */
function renderProblems(reading: Reading): string[] {
  const book = words(reading)
  return reading.paths.flatMap(entry => {
    const page = reading.pages.find(candidate => candidate.page === entry.page)
    if (page === undefined) {
      return [`${DECLARATION} declares the path "${entry.printed}" on website/${entry.page}, which the tree does not serve`]
    }
    const walked = wordsOfPath(entry.printed, entry.names.length)
    if (!isRow(book, entry)) {
      return page.text.includes(entry.printed)
        ? []
        : [`${page.location} prints nothing matching "${entry.printed}", which ${DECLARATION} declares: the page lost the path or its words moved`]
    }
    // A keyboard row: the keys are the row's own cell, and the words the page gives them are the
    // cell beside it.
    const rows = page.rows.filter(row => row.cells.some(cell => cell.kbd && keysOf(cell.text) === keysOf(walked[0])))
    if (rows.length === 0) {
      return [`${page.location} carries no keyboard row for "${walked[0]}", which ${DECLARATION} declares as the path "${entry.printed}"`]
    }
    const want = walked.slice(1).join(' → ')
    if (rows.some(row => row.cells.some(cell => !cell.kbd && cell.text === want))) return []
    const reads = rows.flatMap(row => row.cells.filter(cell => !cell.kbd).map(cell => `"${cell.text}"`))
    const first = entry.names[0]
    const item = itemFor(book, first)
    return [
      `${page.location}'s row for "${walked[0]}" reads ${reads.join(', ')}, and ${DECLARATION} declares the row "${want}"` +
        (item === undefined || first === undefined || first.own ? '' : ` — ${item.file} calls ${first.what} "${item.label}"`)
    ]
  })
}

/**
 * The other half of the guard: every path the served tree prints, held to the declarations. A path
 * from a head the window shows, and a table row whose keys cell prints an accelerator one of the
 * app's menus declares, are both read out of each page — a path or a row nothing declares is a
 * page pointing at a place, or a key binding, with nothing behind it, and it fails naming the page
 * and the words. So does a path under a caret, which is how the classic window's brand menu was
 * written and is a menu the window does not have.
 */
function undeclaredProblems(reading: Reading): string[] {
  const book = words(reading)
  const problems: string[] = []
  for (const page of reading.pages) {
    const declaredHere = reading.paths.filter(entry => entry.page === page.page)
    const covered = rangesOf(page.text, declaredHere.map(entry => entry.printed))
    for (const found of pathsIn(book, page.text)) {
      // A declared path covers exactly its own extent: a path that starts where a declared one
      // starts and runs on past its end is a longer path of its own, and fails alone.
      const inside = covered.some(range => found.index >= range.from && found.index + found.path.length <= range.to)
      if (!inside) {
        problems.push(`${page.location} prints "${found.path}", which ${DECLARATION} declares nothing for${nearMiss(book, found.path)}`)
      }
    }
    for (const caret of page.text.matchAll(/(\S+)\s*▾\s*→\s*/g)) {
      const after = page.text.slice((caret.index ?? 0) + caret[0].length)
      const walked = `${caret[1]} ▾ → ${pathWord(book, after)}`
      problems.push(
        `${page.location} prints "${walked}", a path under a caret: the window has no such menu, and its File menu is behind the mark ("${book.heads[0].word} → …")${nearMiss(book, walked)}`
      )
    }
    for (const row of page.rows) {
      const keys = row.cells.filter(cell => cell.kbd).map(cell => cell.text)
      // A row belongs to the item whose accelerator its keys cell prints; a row the app binds
      // nothing to is the page's own (a transport key, a selection key) and is not walked.
      const bound = book.items.find(
        item => item.accelerator !== undefined && keys.some(cell => keysOf(cell) === keysOf(item.accelerator as string))
      )
      if (bound === undefined) continue
      const holds = declaredHere.some(entry => isRow(book, entry) && keysOf(wordsOfPath(entry.printed, entry.names.length)[0]) === keysOf(bound.accelerator as string))
      if (!holds) {
        problems.push(
          `${page.location} prints the keys ${keys.map(cell => `"${cell}"`).join(' / ')} in a keyboard row, which ${bound.keysFile} binds to ${bound.label}, and ${DECLARATION} declares no row for it`
        )
      }
    }
  }
  return problems
}

/** Every source the words are read out of, read once, each under the path a failure names. */
function sources(paths: Declared[]): Record<string, string> {
  const files: Record<string, string> = {}
  for (const file of SOURCES) files[file] = readFile(file)
  // A control's file is read where there is one; a declaration naming a file that is not there is
  // a failure of `wordProblems`, by name, and not a crash before any check runs.
  for (const name of paths.flatMap(entry => entry.names).filter(candidate => candidate.kind === 'control')) {
    const file = `${UI}/${name.id}`
    if (files[file] === undefined && fs.existsSync(path.join(root, file))) files[file] = readFile(file)
  }
  return files
}

const DECLARED = declared(APP_PATHS as RawPath[])

/** The tree as the repository holds it, the window as it declares itself, the paths as declared. */
const LIVE: Reading = {
  pages: servedPages(),
  files: sources(DECLARED),
  paths: DECLARED
}

/** The live reading with one source changed wherever it says so, and a failure when the change matched nothing. */
function withSource(file: string, from: string, to: string): Reading {
  const before = LIVE.files[file]
  if (before === undefined || !before.includes(from)) {
    throw new Error(`a case changed nothing in ${file}: "${from}" is not there`)
  }
  return { ...LIVE, files: { ...LIVE.files, [file]: before.replaceAll(from, to) } }
}

/** The live reading with one page's markup changed, and a failure when the change was not there. */
function doctored(page: string, from: string, to: string): Reading {
  const before = LIVE.pages.find(candidate => candidate.page === page)
  if (before === undefined || !before.html.includes(from)) {
    throw new Error(`a case changed nothing on website/${page}: "${from}" is not there`)
  }
  const pages = LIVE.pages.map(candidate => (candidate.page === page ? pageReading(page, candidate.html.replace(from, to)) : candidate))
  return { ...LIVE, pages }
}

/** The live reading with other declarations. */
const withPaths = (paths: RawPath[]): Reading => {
  const read = declared(paths)
  return { ...LIVE, files: { ...sources(read), ...LIVE.files }, paths: read }
}

/** The declared paths that start at a head, by the head's word. */
const under = (head: string): Declared[] => LIVE.paths.filter(entry => entry.printed.startsWith(`${head} → `))

/** The declared rows of the keyboard reference, which are held by the keys the app binds. */
const ROWS = LIVE.paths.filter(entry => isRow(words(LIVE), entry))

const REFERENCE = 'rendered by website/docs/reference.mjs'

describe("the served pages' app words", () => {
  it('holds every declared path to the page that prints it', () => {
    expect(renderProblems(LIVE)).toEqual([])
  })

  it("holds every word to the window's own word for it", () => {
    expect(wordProblems(LIVE)).toEqual([])
  })

  it('walks the served tree for a path and a keyboard row nothing declares', () => {
    expect(undeclaredProblems(LIVE)).toEqual([])
  })

  it('walks the paths the hand-written pages print, and every kind of head', () => {
    // The walk holds every page under `website/`; a guard that walked only what the docs build
    // renders would hold the redundancy walkthrough's two paths to nothing.
    expect(LIVE.paths.some(entry => entry.page === 'redundancy.html')).toBe(true)
    expect(pathsIn(words(LIVE), LIVE.pages.find(page => page.page === 'redundancy.html')?.text ?? '').map(found => found.path)).toEqual([
      'Settings → Backup machine',
      'Settings → Backup machine'
    ])
    for (const head of ['File', 'Settings', 'Mics', 'Packs', 'Sound']) expect(under(head).length, head).toBeGreaterThan(0)
    expect(ROWS.length).toBe(10)
  })

  it('reads the heads out of the window', () => {
    expect(words(LIVE).heads.map(head => head.word)).toEqual(['File', 'Settings', 'Order', 'Script', 'Mics', 'Packs', 'Lights', 'Screens', 'Activity', 'Sound'])
  })
})

describe("a word of the window's that moves", () => {
  it("names the window's new word for a File menu item and each page that prints the old one", () => {
    const renamed = withSource(FILE_MENU, "{ action: 'report-problem', label: 'Report a problem…' }", "{ action: 'report-problem', label: 'Send a report…' }")
    const problems = wordProblems(renamed)
    expect(problems).toContainEqual(
      `website/support.html (rendered by website/docs/support.mjs) prints "File → Report a problem…" with the segment "Report a problem…", and ${FILE_MENU} calls the File menu item \`report-problem\` "Send a report…"`
    )
    expect(problems).toContainEqual(
      `website/reference/troubleshooting.html (${REFERENCE}) prints "File → Report a problem…" with the segment "Report a problem…", and ${FILE_MENU} calls the File menu item \`report-problem\` "Send a report…"`
    )
    // And nothing else: every failure is about that item.
    expect(problems.every(problem => problem.includes('`report-problem`'))).toBe(true)
  })

  it('holds a page to the one list, and refuses a window or a menu bar that stops drawing it', () => {
    // There is one word for an item now, and it is the list's: a keyboard row is held to it too.
    const renamed = withSource(FILE_MENU, "{ action: 'save', label: 'Save'", "{ action: 'save', label: 'Save Show'")
    expect(wordProblems(renamed)).toEqual([
      `website/reference/keyboard.html (${REFERENCE}) prints "Ctrl/⌘ + S → Save" with the segment "Save", and ${FILE_MENU} calls the File menu item \`save\` "Save Show"`
    ])
    // The list is the window's word only while the window draws it. A window that words the items
    // itself again (the map this guard used to read) would leave every page held to a list nobody
    // reads, with every check green: it is refused, and so is a menu bar that does the same.
    const ownWords = withSource(SHELL, '<span>{entry.label}</span>', '<span>{LABELS[entry.action] ?? entry.label}</span>')
    expect(() => wordProblems(ownWords)).toThrow(`${SHELL} no longer draws its File menu's items as \`<span>{entry.label}</span>\``)
    expect(() => undeclaredProblems(ownWords)).toThrow(`${SHELL} no longer draws its File menu's items`)
    const barWords = withSource(MAIN, 'label: entry.label,', 'label: BAR_LABELS[entry.action],')
    expect(() => wordProblems(barWords)).toThrow(`${MAIN} no longer builds the menu bar's File menu with \`label: entry.label\``)
    expect(() => renderProblems(barWords)).toThrow(`${MAIN} no longer builds the menu bar's File menu`)
  })

  it('names the row the Settings page shows where a page prints another name', () => {
    const renamed = withSource(SETTINGS, "name: 'Backup machine'", "name: 'Standby machine'")
    const problems = wordProblems(renamed)
    expect(problems).toContainEqual(
      `website/redundancy.html prints "Settings → Backup machine" with the segment "Backup machine", and ${SETTINGS} calls the Settings row \`backup\` "Standby machine"`
    )
    expect(problems).toHaveLength(under('Settings').filter(entry => entry.printed === 'Settings → Backup machine').length)
  })

  it('names every path from a rail page the rail calls something else', () => {
    const renamed = withSource(SHELL, "label: 'Mics'", "label: 'Microphones'")
    const problems = wordProblems(renamed)
    expect(problems).toHaveLength(under('Mics').length)
    expect(problems).toContainEqual(
      expect.stringContaining(`website/reference/settings.html (${REFERENCE}) prints "Mics → The desk", and its head "Mics" is neither a place the window shows (File, Settings, Order, Script, Microphones, Packs,`)
    )
  })

  it('names every File path when the mark is called something else', () => {
    const renamed = withSource(SHELL, '<button className="rd-mark" onClick={() => setOpen(value => !value)} title="File"', '<button className="rd-mark" onClick={() => setOpen(value => !value)} title="Show"')
    const problems = wordProblems(renamed)
    expect(problems).toHaveLength(under('File').length)
    expect(problems).toContainEqual(expect.stringContaining('website/support.html (rendered by website/docs/support.mjs) prints "File → Report a problem…", and its head "File" is neither a place the window shows (Show, Settings,'))
  })

  it('names every path into the Sound sheet when the sheet is titled something else', () => {
    const renamed = withSource(SOUND, '<Sheet title="Sound"', '<Sheet title="Outputs"')
    const problems = wordProblems(renamed)
    expect(problems).toHaveLength(under('Sound').length)
    expect(problems).toContainEqual(expect.stringContaining(`website/reference/cue-types.html (${REFERENCE}) prints "Sound → Another output", and its head "Sound" is neither a place the window shows`))
  })

  it('names the button a page points at when the window stops drawing those words', () => {
    const file = `${UI}/MicsDesk.tsx`
    const renamed = withSource(file, '<Ico name="gear" />The desk</button>', '<Ico name="gear" />Desk</button>')
    const problems = wordProblems(renamed)
    expect(problems).toHaveLength(under('Mics').filter(entry => entry.printed === 'Mics → The desk').length)
    expect(problems).toContainEqual(
      `website/reference/settings.html (${REFERENCE}) prints "Mics → The desk" with the segment "The desk", and ${file} draws no button, heading or switch with those words`
    )
    // A heading and a switch are read the same way: a `title=` and a `label=`.
    expect(wordProblems(withSource(`${UI}/PacksReceivers.tsx`, 'title="Receivers"', 'title="Racks"'))).toContainEqual(
      expect.stringContaining(`prints "Packs → Receivers" with the segment "Receivers", and ${UI}/PacksReceivers.tsx draws no button, heading or switch with those words`)
    )
    expect(wordProblems(withSource(`${UI}/SettingsMidi.tsx`, 'label="Listen to MIDI"', 'label="Hear MIDI"'))).toContainEqual(
      expect.stringContaining(`prints "Settings → MIDI → Listen to MIDI" with the segment "Listen to MIDI", and ${UI}/SettingsMidi.tsx draws no button, heading or switch with those words`)
    )
  })

  it('does not take a word in a comment or a sentence for a control', () => {
    expect(draws('// The desk the mics are sent to.\n', 'The desk')).toBe(false)
    expect(draws("? 'Say how many under The desk.'\n", 'The desk')).toBe(false)
    expect(draws('<Ico name="gear" />The desk</button>', 'The desk')).toBe(true)
    expect(draws('<Ico name="user" />Cast\n', 'Cast')).toBe(true)
    expect(draws('<Part\n      title="Receivers"\n', 'Receivers')).toBe(true)
  })

  it("holds the Edit menu's rows to the labels the menu bar declares", () => {
    const renamed = withSource(MAIN, "label: 'Undo',", "label: 'Undo edit',")
    expect(wordProblems(renamed)).toEqual([
      `website/reference/keyboard.html (${REFERENCE}) prints "Ctrl/⌘ + Z → Undo" with the segment "Undo", and src/main/index.ts calls the menu bar's item \`edit-undo\` "Undo edit"`
    ])
  })

  it("holds a row whose words are the page's own to the keys the app binds it to", () => {
    const rebound = withSource(MAIN, "accelerator: 'CmdOrCtrl+Shift+P'", "accelerator: 'CmdOrCtrl+Alt+P'")
    expect(wordProblems(rebound)).toEqual([
      `website/reference/keyboard.html (${REFERENCE}) prints "Ctrl/⌘ + Shift + P → Panic from the menu bar — the same silence, reached without the window" with the keys "Ctrl/⌘ + Shift + P", and src/main/index.ts binds the menu bar's item \`playback-panic\` to "Alt + Ctrl/⌘ + P": a row belongs to the item whose accelerator it prints`
    ])
    // And such a row's words stay the page's when the menu bar renames the item under them.
    expect(wordProblems(withSource(MAIN, "label: 'The Show room',", "label: 'Performance',"))).toEqual([])
  })

  it("holds the row for an item the window's own menu leaves out to the list's word and keys", () => {
    // Settings is the gear on the rail and no item of the window's menu, but its keys are the
    // menu's and so is its word: the menu bar draws it, and the keyboard reference prints it.
    const settingsKeys = withSource(FILE_MENU, "accelerator: 'CmdOrCtrl+,'", "accelerator: 'CmdOrCtrl+.'")
    expect(wordProblems(settingsKeys)).toEqual([
      `website/reference/keyboard.html (${REFERENCE}) prints "Ctrl/⌘ + , → The Settings page" with the keys "Ctrl/⌘ + ,", and ${FILE_MENU} binds the File menu item \`settings\` to ". + Ctrl/⌘": a row belongs to the item whose accelerator it prints`
    ])
    const settingsWord = withSource(FILE_MENU, "label: 'The Settings page'", "label: 'Settings…'")
    expect(wordProblems(settingsWord)).toEqual([
      `website/reference/keyboard.html (${REFERENCE}) prints "Ctrl/⌘ + , → The Settings page" with the segment "The Settings page", and ${FILE_MENU} calls the File menu item \`settings\` "Settings…"`
    ])
  })

  it('fails loudly when a file the words are read from cannot be read', () => {
    expect(() => readFile(`${UI}/NotAFile.tsx`)).toThrow(`the served pages' app words: ${UI}/NotAFile.tsx cannot be read`)
  })

  it('fails loudly when the window no longer declares what a reader reads', () => {
    expect(() => words(withSource(SHELL, 'className="rd-mark"', 'className="rd-logo"'))).toThrow(`${SHELL} no longer carries the mark's tooltip`)
    expect(() => words(withSource(SHELL, '<span>{entry.label}</span>', '<span>{wordFor(entry)}</span>'))).toThrow(`${SHELL} no longer draws its File menu's items`)
    expect(() => words(withSource(MAIN, 'label: entry.label,', 'label: wordFor(entry),'))).toThrow(`${MAIN} no longer builds the menu bar's File menu`)
    expect(() => words(withSource(FILE_MENU, 'export const FILE_MENU', 'export const FILE_ITEMS'))).toThrow(`${FILE_MENU} no longer declares \`FILE_MENU\``)
    expect(() => words(withSource(SHELL, 'const VIEWS', 'const PAGES'))).toThrow(`${SHELL} no longer declares \`VIEWS\``)
    expect(() => words(withSource(SHELL, 'const MENU = FILE_MENU.filter(', 'const MENU = FILE_MENU.flatMap('))).toThrow(`${SHELL} no longer builds its File menu`)
    expect(() => words(withSource(SETTINGS, 'const connections', 'const gear'))).toThrow(`${SETTINGS} no longer declares \`connections\``)
    expect(() => words(withSource(SOUND, '<Sheet title="', '<Sheet title={name} was="'))).toThrow(`${SOUND} no longer carries the Sound sheet's title`)
  })

  it('fails loudly when a list holds an entry the reader cannot parse', () => {
    // The count is what makes it loud: a word the reader misses is one no path would answer for,
    // which is a pass where it should be a failure.
    expect(() => fileMenuIn("export const FILE_MENU: FileMenuEntry[] = [\n  { action: 'new', label: 'New show' },\n  { action: 'open', label: `Open…` }\n]")).toThrow(
      `${FILE_MENU}'s \`FILE_MENU\` holds 2 items and this guard reads 1`
    )
    expect(() => railIn("const VIEWS: Array<{ id: View }> = [\n  { id: 'order', icon: 'list', label: 'Order' },\n  { id: 'mics', label: 'Mics' }\n]")).toThrow(
      `${SHELL}'s \`VIEWS\` holds 2 pages and this guard reads 1`
    )
    expect(() => rowsIn("  const connections: Connection[] = [\n    {\n      topic: 'remote', name: 'Remote control'\n    }\n  ]")).toThrow(
      `${SETTINGS}'s \`connections\` holds 1 rows and this guard reads 0`
    )
    expect(() => fileMenuIn("export const FILE_MENU: FileMenuEntry[] = [\n  { action: 'new', title: 'New' }\n]")).toThrow(
      `${FILE_MENU}'s \`FILE_MENU\` holds 1 items and this guard reads 0`
    )
    expect(() =>
      otherMenuIn(
        "        {\n          id: 'edit-undo',\n          label: 'Undo',\n          accelerator: 'CmdOrCtrl+Z'\n        },\n        {\n          label: 'Redo',\n          accelerator: 'Shift+CmdOrCtrl+Z'\n        }\n"
      )
    ).toThrow(`${MAIN} declares 2 accelerators and this guard reads 1 items`)
  })

  it('reads the lists whole', () => {
    const book = words(LIVE)
    expect(book.items.filter(item => item.kind === 'menu')).toHaveLength(15)
    expect(book.items.filter(item => item.kind === 'menu' && !item.inWindow).map(item => item.id)).toEqual(['show-settings', 'settings'])
    expect(book.items.filter(item => item.kind === 'item').map(item => item.id)).toEqual(['edit-undo', 'edit-redo', 'view-show-mode', 'view-cart', 'playback-panic'])
    expect(book.rows.map(row => row.label)).toEqual(['Remote control', 'MIDI', 'Tablet view', 'Network watch', 'Backup machine', 'Timecode'])
  })

  it('refuses a word that answers to two app declarations', () => {
    expect(() => declared([{ page: 'support.html', printed: 'File → Report a problem…', names: [{ menu: 'report-problem', row: 'remote' }] }])).toThrow(
      `${DECLARATION} answers for \`menu: 'report-problem'\` and \`row: 'remote'\` in one word on the path "File → Report a problem…" of website/support.html`
    )
  })
})

describe('a page that drifts from the declaration', () => {
  it('names the page and the words when a path nothing declares appears', () => {
    const drifted = doctored('redundancy.html', '<em>Settings → Backup machine</em>. Settings is', '<em>Settings → License</em>. Settings is')
    expect(undeclaredProblems(drifted)).toEqual(['website/redundancy.html prints "Settings → License", which website/docs/app-paths.mjs declares nothing for'])
  })

  it("names the window's word when a page walks to a row by another name", () => {
    const drifted = doctored('redundancy.html', '<em>Settings → Backup machine</em>, switch it on', '<em>Settings → Redundancy</em>, switch it on')
    expect(undeclaredProblems(drifted)).toEqual([
      `website/redundancy.html prints "Settings → Redundancy", which website/docs/app-paths.mjs declares nothing for, where the window calls that "Backup machine" (${SETTINGS})`
    ])
  })

  it("names the window's word when a page prints one that is nearly it, or the classic one", () => {
    const capitals = doctored('support.html', 'File → Report a problem…', 'File → Report a Problem…')
    expect(undeclaredProblems(capitals)).toEqual([
      `website/support.html (rendered by website/docs/support.mjs) prints "File → Report a Problem…", which website/docs/app-paths.mjs declares nothing for, where the window calls that "Report a problem…" (${FILE_MENU})`
    ])
    const lost = doctored('support.html', 'File → Report a problem…', 'File → Report a problem')
    expect(undeclaredProblems(lost)).toEqual([expect.stringContaining('prints "File → Report a problem", which website/docs/app-paths.mjs declares nothing for, where the window calls that "Report a problem…"')])
    // The classic window's word for an item, which nothing in the app says any more: the page
    // fails by name either way, and where the old word is the item's id the failure still says
    // what the window calls it.
    const byId = doctored('reference/formats.html', 'File → Pack the show to hand over…', 'File → Export Bundle…')
    expect(undeclaredProblems(byId)).toEqual([
      `website/reference/formats.html (${REFERENCE}) prints "File → Export Bundle…", which website/docs/app-paths.mjs declares nothing for, where the window calls that "Pack the show to hand over…" (${FILE_MENU})`
    ])
    const gone = doctored('reference/formats.html', 'File → Bring in a QLab show…', 'File → Import QLab Workspace…')
    expect(undeclaredProblems(gone)).toEqual([`website/reference/formats.html (${REFERENCE}) prints "File → Import QLab Workspace…", which website/docs/app-paths.mjs declares nothing for`])
  })

  it('names a path under a caret, which the window has no menu for', () => {
    const classic = doctored('support.html', 'File → Report a problem…', 'Cuerunner ▾ → Report a Problem…')
    expect(undeclaredProblems(classic)).toEqual([
      `website/support.html (rendered by website/docs/support.mjs) prints "Cuerunner ▾ → Report a Problem…", a path under a caret: the window has no such menu, and its File menu is behind the mark ("File → …"), where the window calls that "Report a problem…" (${FILE_MENU})`
    ])
    // The classic window's other head reads as a path from the Settings page to a row it has not got.
    const dialog = doctored('redundancy.html', '<em>Settings → Backup machine</em>, switch it on', '<em>Show Settings → Channels</em>, switch it on')
    expect(undeclaredProblems(dialog)).toEqual(['website/redundancy.html prints "Settings → Channels", which website/docs/app-paths.mjs declares nothing for'])
  })

  it('does not let a longer path ride on a declared one that starts where it starts', () => {
    const joined = doctored('redundancy.html', '<em>Settings → Backup machine</em>, switch it on', '<em>Settings → Backup machine or License</em>, switch it on')
    expect(undeclaredProblems(joined)).toEqual(['website/redundancy.html prints "Settings → Backup machine or License", which website/docs/app-paths.mjs declares nothing for'])
    const further = doctored('redundancy.html', '<em>Settings → Backup machine</em>, switch it on', '<em>Settings → Backup machine → Role</em>, switch it on')
    expect(undeclaredProblems(further)).toEqual(['website/redundancy.html prints "Settings → Backup machine → Role", which website/docs/app-paths.mjs declares nothing for'])
  })

  it('reads a path to the end of its table cell and no further', () => {
    const page = pageReading('x.html', '<table><tr><td><strong>Mics → Cast</strong></td><td>Opens <strong>The cast</strong></td></tr></table><p>Then <em>Settings → MIDI → Listen to MIDI</em> and choose.</p>')
    expect(pathsIn(words(LIVE), page.text).map(found => found.path)).toEqual(['Mics → Cast', 'Settings → MIDI → Listen to MIDI'])
    // A head is a whole word, and an arrow that is a key is no path.
    expect(pathsIn(words(LIVE), 'Profile → Sound; then ← / → along the file; Shift + → Settings')).toEqual([])
  })

  it('names the row a page adds for keys an item is bound to', () => {
    const without = LIVE.paths.filter(entry => entry.printed !== 'Ctrl/⌘ + Shift + S → Save as…')
    expect(without.length).toBe(LIVE.paths.length - 1)
    expect(undeclaredProblems({ ...LIVE, paths: without })).toEqual([
      `website/reference/keyboard.html (${REFERENCE}) prints the keys "Ctrl/⌘ + Shift + S" in a keyboard row, which src/shared/fileMenu.ts binds to Save as…, and website/docs/app-paths.mjs declares no row for it`
    ])
    // A second row for the same keys is covered by the one declaration; what it says is the page's.
    const twice = doctored(
      'reference/keyboard.html',
      '<tr><td><kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>Z</kbd></td>',
      '<tr><td><kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>S</kbd></td><td>Save the show</td></tr><tr><td><kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>Z</kbd></td>'
    )
    expect(undeclaredProblems(twice)).toEqual([])
  })

  it('reads a row by its keys, and never by a cell that happens to equal a label', () => {
    const drifted = doctored(
      'reference/keyboard.html',
      '<td><kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>S</kbd></td><td>Save</td>',
      '<td>Ctrl/⌘ + S</td><td>Save</td>'
    )
    // The keys cell carries no key any more, so the row is not a keyboard row at all: the walk asks
    // no declaration for it, and the declared row is gone from the page.
    expect(undeclaredProblems(drifted)).toEqual([])
    expect(renderProblems(drifted)).toEqual([`website/reference/keyboard.html (${REFERENCE}) carries no keyboard row for "Ctrl/⌘ + S", which website/docs/app-paths.mjs declares as the path "Ctrl/⌘ + S → Save"`])
  })

  it("names the keyboard row that drops the word's ellipsis", () => {
    const drifted = doctored('reference/keyboard.html', '<td>Save as…</td>', '<td>Save as</td>')
    expect(renderProblems(drifted)).toEqual([
      `website/reference/keyboard.html (${REFERENCE})'s row for "Ctrl/⌘ + Shift + S" reads "Save as", and website/docs/app-paths.mjs declares the row "Save as…" — ${FILE_MENU} calls the File menu item \`save-as\` "Save as…"`
    ])
  })

  it("holds the words a row declares, even when they are the page's own", () => {
    const drifted = doctored('reference/keyboard.html', '<td>The Show room — the show in large type', '<td>Performance — the show in large type')
    expect(renderProblems(drifted)).toEqual([
      `website/reference/keyboard.html (${REFERENCE})'s row for "F5" reads "Performance — the show in large type, with nothing in it that can be changed; F5 again leaves it", "Anywhere a sheet is not open", and website/docs/app-paths.mjs declares the row "The Show room — the show in large type, with nothing in it that can be changed; F5 again leaves it"`
    ])
    // A row that carries the list's word says so, and whose word it is.
    const settings = doctored('reference/keyboard.html', '<td>The Settings page</td>', '<td>Preferences</td>')
    expect(renderProblems(settings)).toEqual([
      `website/reference/keyboard.html (${REFERENCE})'s row for "Ctrl/⌘ + ," reads "Preferences", and website/docs/app-paths.mjs declares the row "The Settings page" — ${FILE_MENU} calls the File menu item \`settings\` "The Settings page"`
    ])
  })

  it('names the keyboard row the page binds to other keys', () => {
    const drifted = doctored('reference/keyboard.html', '<kbd>S</kbd></td><td>Save</td>', '<kbd>W</kbd></td><td>Save</td>')
    expect(renderProblems(drifted)).toEqual([expect.stringContaining(`website/reference/keyboard.html (${REFERENCE}) carries no keyboard row for "Ctrl/⌘ + S"`)])
  })

  it('reads a path a page writes as character references', () => {
    const drifted = doctored('support.html', 'File → Report a problem…', 'File &rarr; Report a problem&hellip;')
    expect(renderProblems(drifted)).toEqual([])
    expect(undeclaredProblems(drifted)).toEqual([])
  })
})

describe('a declared path the page and the window do not back', () => {
  const SUPPORT = 'support.html'
  const REPORT = 'File → Report a problem…'
  const atReport = (entry: { page: string; printed: string }): boolean => entry.page === SUPPORT && entry.printed === REPORT
  /** The declaration with the support page's path swapped for another. */
  const swapped = (to: RawPath): Reading => withPaths([...(APP_PATHS as RawPath[]).filter(entry => !atReport(entry)), to])

  it('names the page that loses a declared path', () => {
    const lost = doctored(SUPPORT, REPORT, 'The File menu’s report item')
    expect(renderProblems(lost)).toEqual([
      `website/support.html (rendered by website/docs/support.mjs) prints nothing matching "File → Report a problem…", which website/docs/app-paths.mjs declares: the page lost the path or its words moved`
    ])
  })

  it('names the page a declared path sits on and the tree does not serve', () => {
    expect(renderProblems(swapped({ page: 'support-2026.html', printed: REPORT, names: [{ menu: 'report-problem' }] }))).toEqual([
      expect.stringContaining('on website/support-2026.html, which the tree does not serve')
    ])
  })

  it('names a word answering to something the window does not have', () => {
    expect(wordProblems(swapped({ page: SUPPORT, printed: REPORT, names: [{ menu: 'feedback' }] }))).toEqual([
      expect.stringContaining('with a word answering to the File menu item `feedback`, which the app does not declare')
    ])
    expect(wordProblems(swapped({ page: SUPPORT, printed: REPORT, names: [{ row: 'reports' }] }))).toEqual([
      expect.stringContaining(`with a word answering to the Settings row \`reports\`, which ${SETTINGS} does not list`)
    ])
    expect(wordProblems(swapped({ page: SUPPORT, printed: REPORT, names: [{ control: 'FileSheetsGone.tsx' }] }))).toEqual([
      expect.stringContaining(`with a word answering to a control drawn in ${UI}/FileSheetsGone.tsx, and there is no such file to read it from`)
    ])
  })

  it('names a File menu item the window leaves out of its menu', () => {
    // The menu bar's File menu has the item; the window's does not, so no path walks File to it.
    const problems = wordProblems(swapped({ page: SUPPORT, printed: 'File → The Settings page', names: [{ menu: 'settings' }] }))
    expect(problems).toEqual([expect.stringContaining(`prints "File → The Settings page" with a word answering to the File menu item \`settings\`, which the window's own File menu leaves out (${SHELL})`)])
  })

  it('names a word declared under the wrong head', () => {
    // A Settings row reached from File, a File item reached from Settings, a menu bar item as a place.
    expect(wordProblems(swapped({ page: SUPPORT, printed: 'File → Backup machine', names: [{ row: 'backup' }] }))).toEqual([
      expect.stringContaining("a row of the Settings page is the first word after that page's own head")
    ])
    expect(wordProblems(swapped({ page: SUPPORT, printed: 'Settings → Report a problem…', names: [{ menu: 'report-problem' }] }))).toEqual([
      expect.stringContaining("a File menu item is the first word after the File menu's own head")
    ])
    expect(wordProblems(swapped({ page: SUPPORT, printed: 'File → Undo', names: [{ item: 'edit-undo' }] }))).toEqual([
      expect.stringContaining('which is in the menu bar and nowhere in the window: only a keyboard row answers to it')
    ])
    // And a control declared as drawn in another page's file.
    expect(wordProblems(swapped({ page: SUPPORT, printed: 'Packs → The desk', names: [{ control: 'MicsDesk.tsx' }] }))).toEqual([
      expect.stringContaining(`from the head "Packs", and website/docs/app-paths.mjs says the word is drawn in ${UI}/MicsDesk.tsx, which is not one of that place's files (${UI}/Packs*.tsx)`)
    ])
  })

  it('holds a label a page prints on its own, with no head around it', () => {
    const alone = swapped({ page: SUPPORT, printed: 'Report a problem…', names: [{ menu: 'report-problem' }] })
    expect(renderProblems(alone)).toEqual([])
    expect(wordProblems(alone)).toEqual([])
    const renamed = { ...alone, files: { ...alone.files, [FILE_MENU]: alone.files[FILE_MENU].replace("label: 'Report a problem…'", "label: 'Send a report…'") } }
    expect(renamed.files[FILE_MENU]).not.toBe(alone.files[FILE_MENU])
    expect(wordProblems(renamed)).toContainEqual(
      `website/support.html (rendered by website/docs/support.mjs) prints "Report a problem…" with the segment "Report a problem…", and ${FILE_MENU} calls the File menu item \`report-problem\` "Send a report…"`
    )
  })

  it('names the word a declaration answers for and the path does not print', () => {
    const problems = wordProblems(swapped({ page: SUPPORT, printed: REPORT, names: [{ menu: 'report-problem' }, { control: 'FileSheets.tsx' }] }))
    expect(problems).toEqual([
      `website/docs/app-paths.mjs answers for a control drawn in ${UI}/FileSheets.tsx on the path "File → Report a problem…" of website/support.html (rendered by website/docs/support.mjs), which prints no such segment`
    ])
  })

  it('names a path that names no app control at all', () => {
    expect(wordProblems(swapped({ page: SUPPORT, printed: REPORT, names: [] }))).toEqual([
      'website/docs/app-paths.mjs declares "File → Report a problem…" on website/support.html (rendered by website/docs/support.mjs) and names no app control it answers to'
    ])
    expect(wordProblems(swapped({ page: SUPPORT, printed: REPORT, names: [{}] }))).toEqual([
      expect.stringContaining('with the segment "Report a problem…", and website/docs/app-paths.mjs says what none of it answers to')
    ])
  })
})
