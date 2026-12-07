// The new window's stylesheets read only the new window's own custom properties. The classic
// stylesheet (App.css and its `:root` tokens: --bg, --text, --accent and the rest) is no longer
// loaded, and a rule that reads a property nobody gives does not fail: it silently draws
// nothing, a border with no colour or text with none. So every `var(--name)` in a stylesheet
// under src/renderer/src/ui/ must be one the window gives: an `--rd-*` token, a `--cue-color-*`
// one, or a property that same stylesheet defines or a module of the window sets on its own
// element (a size, a count, a place).
//
// scripts/theme.test.ts holds the other half: that every `--rd-*` colour read is one a room
// gives, and that it can be read on what it sits on. Like it, this reads the files as text.
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const UI = join(root, 'src', 'renderer', 'src', 'ui')

function files(dir: string, kind: RegExp): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return files(path, kind)
    return kind.test(entry.name) ? [path] : []
  })
}
const named = (path: string): string => relative(UI, path).split(sep).join('/')
const withoutComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '')

/** Every stylesheet of the window, by its path under ui/, without its comments. */
const sheets = new Map(files(UI, /\.css$/).map(path => [named(path), withoutComments(readFileSync(path, 'utf8'))]))
/** The window's own modules, tests aside: what they set on an element is theirs to give. */
const modules = files(UI, /\.tsx?$/).filter(path => !/\.test\.tsx?$/.test(path)).map(path => readFileSync(path, 'utf8'))

/** The custom properties a module sets on an element of its own: `style={{ '--at': … }}`. */
export const setByCode = (source: string): string[] => [...source.matchAll(/['"`](--[a-zA-Z0-9-]+)['"`]\]?\s*(?:as\s+string\s*\]\s*)?:/g)].map(match => match[1])
/** The custom properties a stylesheet defines. */
export const definedIn = (css: string): string[] => [...css.matchAll(/(--[a-zA-Z0-9-]+)\s*:/g)].map(match => match[1])
/** The custom properties a stylesheet reads. */
export const readIn = (css: string): string[] => [...css.matchAll(/var\(\s*(--[a-zA-Z0-9-]+)/g)].map(match => match[1])

const OWN = /^--(rd|cue-color)-/

/** The properties a stylesheet reads that nothing in the window gives it. */
export function strays(css: string, givenByCode: ReadonlySet<string>): string[] {
  const local = new Set(definedIn(css))
  return [...new Set(readIn(css))].filter(name => !OWN.test(name) && !local.has(name) && !givenByCode.has(name))
}

describe('the new window’s stylesheets', () => {
  it('are found: an empty reading would pass everything', () => {
    expect(sheets.size).toBeGreaterThan(15)
    expect(sheets.has('shell.css')).toBe(true)
    expect([...sheets.keys()].some(name => name.startsWith('cue/'))).toBe(true)
    expect(modules.length).toBeGreaterThan(50)
  })

  it('read no custom property but the window’s own', () => {
    const code = new Set(modules.flatMap(setByCode))
    const found = [...sheets].flatMap(([name, css]) => strays(css, code).map(property => `${name} reads ${property}`))
    expect(found, 'a property nobody gives draws nothing').toEqual([])
  })

  it('are given every cue colour they, and the cue colour table, read', () => {
    const given = new Set([...sheets.values()].flatMap(definedIn).filter(name => name.startsWith('--cue-color-')))
    const table = readFileSync(join(UI, '..', 'utils', 'cueColors.ts'), 'utf8')
    const read = new Set([...[...sheets.values()].flatMap(readIn), ...readIn(table)].filter(name => name.startsWith('--cue-color-')))
    expect(read.size).toBeGreaterThan(5)
    expect([...read].filter(name => !given.has(name)), 'cue colours no stylesheet of the window gives').toEqual([])
  })

  describe('the reading itself', () => {
    it('catches a classic token, and a property nobody defines', () => {
      expect(strays('.rd-x { color: var(--text-muted); border: 1px solid var(--border, #000); }', new Set())).toEqual(['--text-muted', '--border'])
      expect(strays('.rd-x { width: var( --w ); }', new Set())).toEqual(['--w'])
    })

    it('allows the window’s tokens, what the stylesheet defines, and what a module sets on its element', () => {
      expect(strays('.rd-x { color: var(--rd-ink); background: var(--cue-color-red); }', new Set())).toEqual([])
      expect(strays('.rd-x { --at: 23px; } .rd-x::before { top: var(--at); }', new Set())).toEqual([])
      expect(strays('.rd-x { width: var(--v); }', new Set(['--v']))).toEqual([])
    })

    it('reads what a module sets, however the key is written', () => {
      expect(setByCode("style={{ '--at': `${x}%` } as React.CSSProperties}")).toEqual(['--at'])
      expect(setByCode("<i style={{ ['--v' as string]: `${level}%` }} />")).toEqual(['--v'])
      expect(setByCode("return { '--pool': `rgb(${full})`, '--lit': String(shown) }")).toEqual(['--pool', '--lit'])
      // Reading a token is not setting it.
      expect(setByCode("style.getPropertyValue('--rd-page')")).toEqual([])
    })
  })
})
