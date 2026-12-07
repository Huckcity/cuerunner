// The window's colours, held to what they are for: everything the window writes or draws a
// meaning in has to be readable on every surface it can sit on, in both rooms.
//
// The colours are the --rd-* tokens that `.rd-light` and `.rd-dark` give in
// src/renderer/src/ui/shell.css. This reads the stylesheets as text, so the rule holds for
// whatever they say today, not for a copy of their values kept here. It sits among the script
// tests because reading a file is Node's to do, and the renderer project has no Node types.
// e2e/legibility.spec.ts holds the drawn window to the same bar.
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ui = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/renderer/src/ui')
const read = (file: string): string => fs.readFileSync(path.join(ui, file), 'utf-8')

/** Every stylesheet of the window, without its comments. */
const sheets = new Map(
  [
    ...fs.readdirSync(ui).filter(file => file.endsWith('.css')),
    ...fs.readdirSync(path.join(ui, 'cue')).filter(file => file.endsWith('.css')).map(file => `cue/${file}`)
  ].map(file => [file, read(file).replace(/\/\*[\s\S]*?\*\//g, '')])
)
const shell = sheets.get('shell.css')!

/** Every `--name: value` that the rules opened by exactly `selector` give in `css`. */
function block(css: string, selector: string): Map<string, string> {
  const found = new Map<string, string>()
  for (const [, opened, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (opened.trim() !== selector) continue
    for (const [, name, value] of body.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)) found.set(name, value.trim())
  }
  if (found.size === 0) throw new Error(`no ${selector} gives a token`)
  return found
}

type Rgb = [number, number, number]
const ROOMS = { light: block(shell, '.rd-light'), dark: block(shell, '.rd-dark') }
type Room = keyof typeof ROOMS
const rooms = Object.keys(ROOMS) as Room[]

const hex = (value: string): Rgb => {
  const full = value.replace('#', '')
  const six = full.length === 3 ? full.split('').map(c => c + c).join('') : full
  return [0, 2, 4].map(i => parseInt(six.slice(i, i + 2), 16)) as Rgb
}

/** A token's colour in a room. A see-through one is laid on `under`, as it is on the page. */
function colour(room: Room, name: string, under = '--rd-page'): Rgb {
  const value = ROOMS[room].get(name)
  if (value === undefined) throw new Error(`.rd-${room} has no ${name}`)
  if (value.startsWith('#')) return hex(value)
  const parts = value.match(/[\d.]+/g)
  if (!value.startsWith('rgba(') || parts === null || parts.length !== 4) throw new Error(`${name}: ${value} is not a colour`)
  const [r, g, b, a] = parts.map(Number)
  const below = colour(room, under)
  return [r, g, b].map((v, i) => v * a + below[i] * (1 - a)) as Rgb
}

/** Relative luminance, per WCAG 2.1. */
function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Contrast ratio between two opaque colours, 1:1 to 21:1. */
function contrast(a: Rgb, b: Rgb): number {
  const [x, y] = [luminance(a), luminance(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

/** The three steps words are written in: what matters, what supports it, what can wait. */
const TEXT = ['--rd-ink', '--rd-soft', '--rd-faint']

/** The colours that say something by themselves, as words and as glyphs. */
const SAYS = ['--rd-blue', '--rd-warn', '--rd-ok', '--rd-bad', '--rd-standby']

/**
 * What they are drawn on: the four surfaces, and the three washes a row or a word is marked
 * with. A wash in the dark room is see-through, and is laid on the page (a row of the running
 * order, a line of the script) or on the wash panel (the script's list of presses, the desk).
 */
const SURFACES: Array<[name: string, under?: string]> = [
  ['--rd-page'], ['--rd-desk'], ['--rd-wash'], ['--rd-lift'],
  ...['--rd-blue-wash', '--rd-warn-wash', '--rd-standby-wash'].flatMap(wash =>
    [[wash, '--rd-page'], [wash, '--rd-wash']] as Array<[string, string]>)
]

/** WCAG AA for text. Glyphs are held to it too: an icon here is a word. */
const AA = 4.5

const each = rooms.flatMap(room => [...TEXT, ...SAYS].map(name => [room, name] as const))

describe('words and glyphs', () => {
  it.each(each)('in the %s room %s is readable on every surface', (room, name) => {
    for (const [surface, under] of SURFACES) {
      const ratio = contrast(colour(room, name), colour(room, surface, under))
      const where = under === undefined ? surface : `${surface} over ${under}`
      expect(ratio, `${name} on ${where} is ${ratio.toFixed(2)}:1, under ${AA}:1`).toBeGreaterThanOrEqual(AA)
    }
  })

  it.each(rooms)('in the %s room ink, soft and faint are three steps the eye can tell apart', room => {
    const ratios = TEXT.map(name => contrast(colour(room, name), colour(room, '--rd-page')))
    for (let i = 1; i < ratios.length; i++) {
      expect(ratios[i - 1] / ratios[i], `${TEXT[i - 1]} and ${TEXT[i]} are too close`).toBeGreaterThan(1.35)
    }
  })

  it.each(rooms)('in the %s room a filled control carries the page colour', room => {
    // A pressed button, a chip, a held key: the fill is ink or one of the colours that say
    // something, and its words are written in --rd-page.
    for (const fill of ['--rd-ink', ...SAYS]) {
      const ratio = contrast(colour(room, '--rd-page'), colour(room, fill))
      expect(ratio, `--rd-page on ${fill} is ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(AA)
    }
  })

  it('writes in nothing else', () => {
    // A colour for words or a glyph is a token, or it is on this list with its reason.
    const own: Record<string, string> = {
      // GO is the one saturated press in the window and keeps its own ink (held below).
      'shell.css | .rd .rd-go': '#03210e',
      // Threads tint the clip of the sound they belong to; the clip's name is beside it in ink.
      'shell.css | .rd-tl-clip': 'var(--c, var(--rd-soft))',
      'shell.css | .rd-snd-wave': 'var(--c, var(--rd-ok))',
      // Nothing is chosen: the panel's own mark, large and saying nothing.
      'shell.css | .rd-cue-empty': 'var(--rd-rule)',
      // The meter and the line-up handles are instruments with colours of their own (held below).
      'sound.css | .rd-so-pop-b i': 'var(--rd-so-mark)',
      'sound.css | .rd-so-pop-b em': 'var(--rd-so-trim)',
      "sound.css | .rd-so-pop-b em[data-off='true']": 'var(--rd-so-off)',
      'screens.css | .rd-sn-view span': 'var(--rd-sn-dim)',
      'screens.css | .rd-sn-view em': 'var(--rd-sn-mark-ink)',
      'screens.css | .rd-sn-shot > span': 'var(--rd-sn-dim)'
    }
    const token = /^var\(--rd-(ink|soft|faint|blue|warn|ok|bad|standby|page)\)$/
    const found: Record<string, string> = {}
    for (const [file, css] of sheets) {
      for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        for (const [, value] of body.matchAll(/(?:^|;)\s*color:\s*([^;]+)/g)) {
          const plain = value.replace('!important', '').trim()
          if (token.test(plain) || plain === 'inherit' || plain === 'currentColor') continue
          found[`${file} | ${selector.trim().replace(/\s+/g, ' ')}`] = plain
        }
      }
    }
    expect(found).toEqual(own)
  })
})

describe('the exceptions, each held to its own ground', () => {
  it('GO carries its ink where its words sit', () => {
    const go = /\.rd \.rd-go \{[^}]*background: radial-gradient\(([^;]+)\); color: (#[0-9a-f]{6})/.exec(shell)
    expect(go, 'GO has a lit green and an ink of its own').not.toBeNull()
    const stops = [...go![1].matchAll(/#[0-9a-f]{6}/g)].map(([stop]) => stop)
    expect(stops).toHaveLength(3)
    // The light falls from the top; the last stop is the rim, past the corners and behind no words.
    for (const stop of stops.slice(0, 2)) {
      expect(contrast(hex(go![2]), hex(stop)), `${go![2]} on ${stop}`).toBeGreaterThanOrEqual(AA)
    }
  })

  it('the meter and the line-up handles read on their own dark', () => {
    const meter = block(sheets.get('sound.css')!, '.rd-so-bars, .rd-so-big')
    for (const name of ['--rd-so-mark', '--rd-so-trim', '--rd-so-off']) {
      expect(contrast(hex(meter.get(name)!), hex(meter.get('--rd-so-well')!)), name).toBeGreaterThanOrEqual(AA)
    }
    const lineUp = block(sheets.get('screens.css')!, '.rd-sn-card')
    expect(contrast(hex(lineUp.get('--rd-sn-dim')!), hex(lineUp.get('--rd-sn-black')!))).toBeGreaterThanOrEqual(AA)
    expect(contrast(hex(lineUp.get('--rd-sn-mark-ink')!), hex(lineUp.get('--rd-sn-mark')!))).toBeGreaterThanOrEqual(AA)
  })

  it('a row tinted with the colour of its state still reads', () => {
    // A line in trouble, a cue that is running: the row takes a few per cent of --rd-bad or
    // --rd-ok, mixed in the stylesheet, on the page or on the wash panel. Ink, soft and the
    // colour itself are written on it. Faint is not: on a tint, what can wait is said in soft.
    const drawn = ['.rd-ls-tile-bar', ".rd-sw-tint[data-playing='true']:not([data-kind])"]
    const tints: Array<[where: string, name: string, share: number, base: string]> = []
    for (const [file, css] of sheets) {
      for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        const mixed = /background: color-mix\(in srgb, var\((--rd-(?:bad|ok))\) (\d+)%, (transparent|var\(--rd-page\))\)/.exec(body)
        if (mixed === null || drawn.includes(selector.trim())) continue
        tints.push([`${file} ${selector.trim()}`, mixed[1], Number(mixed[2]) / 100, mixed[3]])
      }
    }
    expect(tints.length).toBeGreaterThan(8)
    for (const room of rooms) {
      for (const [where, name, share, base] of tints) {
        for (const under of base === 'transparent' ? ['--rd-page', '--rd-wash'] : ['--rd-page']) {
          const below = colour(room, under)
          const ground = colour(room, name).map((v, i) => v * share + below[i] * (1 - share)) as Rgb
          // The colour itself is held where every such row is found, which is on the page.
          for (const ink of under === '--rd-page' ? ['--rd-ink', '--rd-soft', name] : ['--rd-ink', '--rd-soft']) {
            const ratio = contrast(colour(room, ink), ground)
            expect(ratio, `${room}: ${ink} on ${where} over ${under} is ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(AA)
          }
        }
      }
    }
  })

  it('a crosspoint in the routing grid can be read at its faintest', () => {
    // The grid is drawn on an Instrument, so in the dark room's colours whichever room it is in.
    // A crosspoint is tinted by its level and has the level written on it in --rd-page.
    const tint = /\.rd-csd-grid td button\[data-on='true'\] \{ background: color-mix\(in srgb, var\(--rd-blue\) calc\((\d+)% \+ (\d+)% \* var\(--rd-csd-gain, 1\)\), var\(--rd-lift\)\)/
      .exec(sheets.get('cue/sound.css')!)
    expect(tint, 'the crosspoint tint').not.toBeNull()
    const least = Number(tint![1]) / 100
    expect(Number(tint![1]) + Number(tint![2])).toBe(100)
    const [blue, lift] = [colour('dark', '--rd-blue'), colour('dark', '--rd-lift')]
    const faintest = blue.map((v, i) => v * least + lift[i] * (1 - least)) as Rgb
    expect(contrast(colour('dark', '--rd-page'), faintest)).toBeGreaterThanOrEqual(AA)
  })

  it.each(rooms)('in the %s room a thread is a line, and is seen as one', room => {
    // --rd-t0..3 tell one sound from another down the margin. They draw lines and dots, never
    // words, so they are held to the 3:1 a drawn thing needs against the page.
    for (const name of ['--rd-t0', '--rd-t1', '--rd-t2', '--rd-t3']) {
      const ratio = contrast(colour(room, name), colour(room, '--rd-page'))
      expect(ratio, `${name} is ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(3)
    }
  })

  it.each(rooms)('in the %s room a rule stays a rule', room => {
    // --rd-rule is for lines between things. It cannot pass for a tone to write in.
    expect(contrast(colour(room, '--rd-rule'), colour(room, '--rd-page'))).toBeLessThan(AA)
  })
})

describe('the rooms', () => {
  it('give the same tokens, so nothing is undefined when the lights change', () => {
    expect([...ROOMS.light.keys()].sort()).toEqual([...ROOMS.dark.keys()].sort())
  })

  it('are the only source: no stylesheet reads an --rd- colour that neither room gives', () => {
    // Names a stylesheet gives itself for one instrument (--rd-so-*, --rd-sn-*, sizes) are its own.
    const given = new Set([...ROOMS.light.keys(), ...block(shell, '.rd').keys()])
    const local = new Set([...sheets.values()].flatMap(css => [...css.matchAll(/(--rd-[a-z0-9-]+):/g)].map(([, name]) => name)))
    // And the ones a component hands its own element: a size, a count, a place.
    const sources = [...fs.readdirSync(ui), ...fs.readdirSync(path.join(ui, 'cue')).map(file => `cue/${file}`)]
    for (const file of sources.filter(file => file.endsWith('.tsx'))) {
      for (const [, name] of read(file).matchAll(/'(--rd-[a-z0-9-]+)'/g)) local.add(name)
    }
    const strays = new Set<string>()
    for (const css of sheets.values()) {
      for (const [, name, fallback] of css.matchAll(/var\((--rd-[a-z0-9-]+)(,)?/g)) {
        if (!given.has(name) && !local.has(name) && fallback === undefined) strays.add(name)
      }
    }
    expect([...strays]).toEqual([])
  })

  it.each([
    ['the stage on the Lights page', 'lights.css', '.rd-lx-stage'],
    ['the page a crash leaves', 'crash.css', '.rd-crash']
  ])('%s repeats the dark room exactly', (_what, file, selector) => {
    // Both are dark whichever room the window is in, and give the tokens again to be so.
    const again = block(sheets.get(file)!, selector)
    expect(again.size).toBeGreaterThan(5)
    for (const [name, value] of again) {
      if (!ROOMS.dark.has(name)) continue
      expect(value, `${selector} ${name}`).toBe(ROOMS.dark.get(name))
    }
  })

  it('the design skill carries the same two rooms', () => {
    // .claude/skills/cuerunner-design/colors_and_type.css is the copy a mock is made from.
    const carried = fs.readFileSync(path.join(ui, '../../../../.claude/skills/cuerunner-design/colors_and_type.css'), 'utf-8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
    for (const room of rooms) {
      expect(Object.fromEntries(block(carried, `.rd-${room}`)), `.rd-${room}`).toEqual(Object.fromEntries(ROOMS[room]))
    }
    const faces = block(shell, '.rd')
    const carriedFaces = block(carried, '.rd')
    for (const name of ['--rd-ui', '--rd-clockface', '--rd-script']) expect(carriedFaces.get(name), name).toBe(faces.get(name))
    expect(block(carried, ':root')).toEqual(block(shell, ':root'))
  })

  it('the waveform falls back to the dark room when it cannot read where it stands', () => {
    const draw = read('cue/sound-wave-draw.ts')
    const fallbacks = [...draw.matchAll(/token\('(--rd-[a-z-]+)', '(#[0-9a-f]{6})'\)/g)]
    expect(fallbacks.length).toBeGreaterThan(5)
    for (const [, name, value] of fallbacks) expect(value, name).toBe(ROOMS.dark.get(name))
  })
})
