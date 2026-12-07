import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createServer, type IncomingHttpHeaders, type Server } from 'http'
import type { ChildProcess } from 'child_process'
import { createSocket } from 'dgram'
import { mkdirSync, mkdtempSync, readFileSync } from 'fs'
import path from 'path'
import { workerDisplay } from './display.ts'
import { keepOutputTail, launchFailure, sampleHungApp } from './launchFailure.ts'

// How the window is worked (rooms, the Add menu, presses, GO, the cue panel, the file menu,
// Activity, Settings, sheets, notices) is `window.ts`. These three kept their names when the
// window changed under them, so they are still found here as well.
export { openFromRecent, oscPortOfItsOwn, setGuardWindow } from './window.ts'

/** The shell's environment, with the unset entries Electron's launch type does not take removed. */
function stringEnv(): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) env[key] = value
  }
  return env
}

/**
 * Chromium sent straight to SwiftShader, where the lane says the machine has no GPU Chromium can
 * use (`CUERUNNER_E2E_GL=swiftshader`). The NUC's runner is a Windows service: in session 0
 * Chromium's try at the hardware GPU dies at every launch (exit 34) and what it falls back to is a
 * race, which a GPU case lost on Electron 41 and 45 alike. Sent to SwiftShader the GPU process
 * never died and every GPU case passed (Slipway diag-gl run_01M95S030BPVB13T53T32HTYQE). The
 * Linux container draws in software the same way.
 */
export function softwareGl(env: NodeJS.ProcessEnv = process.env): string[] {
  return env['CUERUNNER_E2E_GL'] === 'swiftshader' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []
}

// Every instance gets its own user-data directory: recent files, window state and
// recovery snapshots live there, and tests that write them must not leak into the
// instances running alongside them. Pass the same directory back in to relaunch an
// instance that should see what the previous one left behind.
export async function launchApp(
  options: {
    userDataDir?: string
    /**
     * Extra environment for the app process. Used for the dev-only harness switches a
     * spec needs — never for anything the product reads in a packaged build.
     */
    env?: Record<string, string>
    /** Extra argv, for a spec that has to point the app somewhere else. */
    args?: string[]
    /**
     * Native audio engine settings for the run. The suite never touches the operator's
     * hardware: unless a spec explicitly asks for the device (`backend: 'auto'`, which
     * only the isolated native device smoke does), the engine runs its real mixer and
     * scheduler against the silent backend.
     */
    audio?: {
      /** Path to the built engine binary, when it is not the development default. */
      binPath?: string
      backend?: 'silent' | 'auto'
    }
  } = {}
): Promise<{ app: ElectronApplication; page: Page; userDataDir: string }> {
  let userDataDir = options.userDataDir
  if (!userDataDir) {
    // A run against a build of its own keeps its apps' files beside that build. Playwright
    // empties test-results/ as a run starts, so a second run in the same checkout would take a
    // running app's settings from under it.
    const own = process.env['CUERUNNER_E2E_OUT']
    const root = own ? `${path.resolve(own)}-userdata` : 'test-results'
    mkdirSync(root, { recursive: true })
    userDataDir = mkdtempSync(path.join(root, 'userdata-'))
  }

  // Each worker's windows go to a virtual display of that worker's own: on one shared
  // server, a pointer drag in one app was lost when another worker's app dragged at the
  // same moment. display.ts carries the measurements.
  const display = await workerDisplay()

  const app = await electron.launch({
    args: [
      // The build under test: `out`, unless a session that must not disturb the one in `out`
      // built its own (`electron-vite build --outDir <dir>`) and says so.
      path.join(path.resolve(process.env['CUERUNNER_E2E_OUT'] ?? 'out'), 'main/index.js'),
      `--user-data-dir=${userDataDir}`,
      // Electron 28+ auto-selects the session's Wayland compositor and ignores DISPLAY,
      // so on a Wayland desk every test instance would open its window on the developer's
      // desktop instead of the display the suite was given — dozens of windows in quick
      // succession, each taking focus, for the length of the run. The command line is the
      // only lever that works (`ELECTRON_OZONE_PLATFORM_HINT` is no longer read); with
      // this, the window goes to the runner's Xvfb, or to the desk's own X server for a
      // headed run a developer asked to watch.
      '--ozone-platform=x11',
      ...softwareGl(),
      ...(options.args ?? [])
    ],
    env: {
      ...stringEnv(),
      // Electron prints its security advice into the renderer's console once per window
      // while unpackaged, and the suite opens hundreds. It says so itself — "this warning
      // will not show up once the app is packaged" — and where the harness tees the app's
      // stdio (Windows) that is a hundred and forty lines of the log saying nothing about
      // the run. The policy it advises on is a real item and not a test-harness one; this
      // keeps the suite's log about the suite.
      ELECTRON_DISABLE_SECURITY_WARNINGS: '1',
      ...(options.audio?.binPath !== undefined ? { CUERUNNER_AUDIO_BIN: options.audio.binPath } : {}),
      // Explicit, not detected: a test run plays no user hardware, and a spec that wants
      // the real device says so.
      CUERUNNER_AUDIO_BACKEND: options.audio?.backend ?? 'silent',
      ...(display === null ? {} : { DISPLAY: display }),
      ...options.env
    }
  })
  // On a Windows runner Playwright prints none of the app's stdio, and the engine's own
  // diagnostics ride it (main re-emits them, and reports its startup failures there too).
  // Elsewhere Playwright already surfaces it, so the tee stays Windows-only.
  if (process.platform === 'win32') {
    const proc = app.process()
    // Node prints this once per app, on exit, because Playwright's inspector is still
    // attached — it is about the debugger, not the app, and the suite launches an app per
    // test. Dropping it keeps the tee about what the tee is for: the engine's diagnostics
    // and main's own reports, on the one lane where Playwright does not print them.
    const nodeNoise = /^Waiting for the debugger to disconnect\.\.\.\s*/gm
    proc.stdout?.on('data', (chunk: Buffer) => {
      const text = chunk.toString().replace(nodeNoise, '')
      if (text.trim() !== '') process.stdout.write(text)
    })
    proc.stderr?.on('data', (chunk: Buffer) => {
      const text = chunk.toString().replace(nodeNoise, '')
      if (text.trim() !== '') process.stderr.write(text)
    })
  }

  // Kept on every launch, read only if this one never shows a window (launchFailure.ts).
  const output = keepOutputTail(app.process())

  let page: Page
  try {
    page = await app.firstWindow()
    // From Electron 45 the window is handed over while it still holds its empty initial
    // document (url ''), which is already loaded. The app's own page replaces it a few
    // milliseconds later, and a spec that read the page first had its context destroyed by
    // that navigation. So wait for the app's own page: from disk, or from the dev server.
    await page.waitForURL(/^(file|https?):/, { waitUntil: 'domcontentloaded' })
  } catch (error) {
    // Read before the kill below, so the error says whether the app had already gone, and
    // where an app that is still there is held (macOS only: launchFailure.ts).
    const proc = app.process()
    const alive = proc.exitCode === null && proc.signalCode === null && proc.pid !== undefined
    const sample = alive ? sampleHungApp(proc.pid as number) : null
    const failure = launchFailure(error, proc, output(), sample)
    // The caller never gets this app, so nothing else can close it, and a process left hanging
    // here holds the worker past its teardown limit and fails a run whose retry passed.
    app.process().kill('SIGKILL')
    throw failure
  }
  return { app, page, userDataDir }
}

// Force-exits the Electron process, bypassing the beforeunload dirty-check dialog. A
// crashed renderer can leave the app unable to answer, so a stuck exit is killed rather
// than left to time the worker out.
//
// An app that is already gone is gone: several specs restart the app under test and close
// their own instance along the way, and Playwright disposes the handle when the process is
// out — reading it after that throws rather than answering. Nothing is left to close, so
// that is not a failure of the teardown.
export async function closeApp(app: ElectronApplication): Promise<void> {
  let proc: ChildProcess
  try {
    proc = app.process()
  } catch {
    return
  }
  const exited = Promise.withResolvers<void>()
  if (proc.exitCode !== null || proc.signalCode !== null) exited.resolve()
  else proc.once('exit', () => exited.resolve())

  await app.evaluate(({ app: electronApp }) => electronApp.exit(0)).catch(() => {})
  const kill = setTimeout(() => {
    proc.kill('SIGKILL')
    exited.resolve()
  }, 5000)
  await exited.promise
  clearTimeout(kill)
}

/**
 * A read of the window after its renderer was replaced, through the window's own webContents:
 * Playwright's page handle stays marked as crashed after the renderer is gone, so the page
 * cannot be asked. Every read is raced against a deadline — `executeJavaScript` issued while a
 * renderer is being torn down never settles, and `isCrashed()` can read false for a moment
 * after the crash is requested — and `null` means "not yet", which is what a poll wants.
 * `expression` is read in the window, so what it names is the page's own `document`.
 */
export async function readRecovered(app: ElectronApplication, expression: string): Promise<unknown> {
  return app.evaluate(async ({ BrowserWindow }, code) => {
    const contents = BrowserWindow.getAllWindows()[0]?.webContents
    if (!contents || contents.isCrashed() || contents.isDestroyed()) return null
    const read = contents.executeJavaScript(code).catch(() => null)
    const deadline = Promise.withResolvers<unknown>()
    setTimeout(() => deadline.resolve(null), 2000)
    return Promise.race([read, deadline.promise]) as Promise<unknown>
  }, expression)
}

export interface RequestHit {
  method: string
  url: string
  headers: IncomingHttpHeaders
  body: string
}

export interface TestServer {
  baseUrl: string
  /** Every non-preflight request the server received, in order. */
  hits: RequestHit[]
  close: () => Promise<void>
}

// Local HTTP server for network cue tests. Answers 500 for "/fail" and records every
// non-preflight request.
//
// CORS headers are on by default so the older specs keep exercising what they always
// did. Pass `{ cors: false }` for the case that matters to a network cue: a console on
// the LAN that has never heard of the page's origin. A renderer-side fetch cannot reach
// that server, and a request from the main process does not care.
export async function startServer(options: { cors?: boolean } = {}): Promise<TestServer> {
  const cors = options.cors ?? true
  const hits: RequestHit[] = []
  const server: Server = createServer((req, res) => {
    if (cors) {
      res.setHeader('Access-Control-Allow-Origin', '*')
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS')
      res.setHeader('Access-Control-Allow-Headers', '*')
      if (req.method === 'OPTIONS') {
        res.writeHead(204)
        res.end()
        return
      }
    }
    let body = ''
    req.on('data', chunk => { body += chunk })
    req.on('end', () => {
      hits.push({ method: req.method ?? '', url: req.url ?? '', headers: req.headers, body })
      res.writeHead(req.url === '/fail' ? 500 : 200, { 'Content-Type': 'application/json' })
      res.end('{"ok":true}')
    })
  })

  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('no server port')

  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    hits,
    close: () => new Promise<void>(resolve => server.close(() => resolve()))
  }
}

// ── The engine's own output, for the panic tests ──────────────────────────────
// Launched with CUERUNNER_TEST_AUDIO_CAPTURE=<path>, the engine tees its real mixer
// output to a 32-bit float WAV (data size left as 0xFFFFFFFF while it runs, so the PCM
// can be read past the header without waiting for a graceful close). A test can then
// ask the only question that matters for a panic: is the tail of that file silent, or
// was something still playing?

/** Peak absolute sample in the last `windowMs` of captured output. 0 when there is none. */
export function capturedOutputPeak(filePath: string, windowMs: number): number {
  const buffer = readFileSync(filePath)
  // 12 bytes RIFF header, 24 bytes fmt chunk, 8 bytes data chunk header.
  const PCM_OFFSET = 44
  if (buffer.length <= PCM_OFFSET) return 0

  const channels = buffer.readUInt16LE(22) || 2
  const sampleRate = buffer.readUInt32LE(24) || 48000
  const bytesPerFrame = 4 * channels
  const frames = Math.floor((buffer.length - PCM_OFFSET) / bytesPerFrame)
  if (frames === 0) return 0

  const windowFrames = Math.min(frames, Math.max(1, Math.ceil((sampleRate * windowMs) / 1000)))
  let peak = 0
  for (let frame = frames - windowFrames; frame < frames; frame++) {
    for (let channel = 0; channel < channels; channel++) {
      const sample = Math.abs(buffer.readFloatLE(PCM_OFFSET + frame * bytesPerFrame + channel * 4))
      if (sample > peak) peak = sample
    }
  }
  return peak
}

// ── OSC ──────────────────────────────────────────────────────────────────────
// The tests have to speak to the app the way a console does. An OSC message is an
// address, a type tag string, and the arguments, each padded to a 4-byte boundary —
// a dozen lines, which is less to carry than a dependency the app only needs on the
// receiving end.

function oscString(value: string): Buffer {
  const bytes = Buffer.from(`${value}\0`, 'utf8')
  const padded = Buffer.alloc(Math.ceil(bytes.length / 4) * 4)
  bytes.copy(padded)
  return padded
}

function oscArgument(value: number | string): Buffer {
  if (typeof value === 'string') return oscString(value)
  const bytes = Buffer.alloc(4)
  if (Number.isInteger(value)) bytes.writeInt32BE(value)
  else bytes.writeFloatBE(value)
  return bytes
}

export function encodeOscMessage(address: string, ...args: Array<number | string>): Buffer {
  const tags = args
    .map(arg => typeof arg === 'string' ? 's' : Number.isInteger(arg) ? 'i' : 'f')
    .join('')
  return Buffer.concat([
    oscString(address),
    oscString(`,${tags}`),
    ...args.map(oscArgument)
  ])
}

/** Sends one message to a port on this machine, resolving once it is on the wire. */
export async function sendOsc(
  port: number,
  address: string,
  ...args: Array<number | string>
): Promise<void> {
  const socket = createSocket('udp4')
  const message = encodeOscMessage(address, ...args)
  return new Promise((resolve, reject) => {
    socket.send(message, port, '127.0.0.1', error => {
      socket.close()
      if (error) reject(error)
      else resolve()
    })
  })
}

// ── The desk show, for the specs that need one ───────────────────────────────
// How the Mics page is worked (the grid of mics against scenes, the desk's sentence and
// sheet, the cast, groups) is `mics.ts`. These four kept their names when the window changed
// under them, so they are still found here as well. What they do now is said where they are.
export { buildDeskShow, liveRack, pointDeskAtOsc, pointDeskAtTcp } from './mics.ts'

/** A free-ish port for a test that needs to listen for OSC. */
export function freePort(): number {
  return 43600 + Math.floor(Math.random() * 2000)
}

export interface OscMessage {
  address: string
  args: Array<number | string | boolean>
}

function readOscString(buffer: Buffer, offset: number): { value: string; next: number } {
  const end = buffer.indexOf(0, offset)
  const value = buffer.toString('utf8', offset, end === -1 ? buffer.length : end)
  return { value, next: Math.ceil((end + 1) / 4) * 4 }
}

/** Just enough of a decoder to read back what the app sent. */
export function decodeOscMessage(buffer: Buffer): OscMessage {
  const address = readOscString(buffer, 0)
  const tags = readOscString(buffer, address.next)
  const args: Array<number | string | boolean> = []
  let offset = tags.next

  for (const tag of tags.value.replace(',', '')) {
    if (tag === 'i') {
      args.push(buffer.readInt32BE(offset))
      offset += 4
    } else if (tag === 'f') {
      args.push(buffer.readFloatBE(offset))
      offset += 4
    } else if (tag === 's') {
      const text = readOscString(buffer, offset)
      args.push(text.value)
      offset = text.next
    } else if (tag === 'T' || tag === 'F') {
      args.push(tag === 'T')
    }
  }

  return { address: address.value, args }
}

/**
 * A port that receives OSC, so a test can prove what the app actually put on the wire
 * rather than what it meant to.
 *
 * `receivedAt` stamps each message as it lands, on the monotonic clock the spec also
 * stamps its own actions with, so a timing test measures the wire and not the wall
 * clock or a polling interval.
 */
export async function listenOsc(
  port: number
): Promise<{ port: number; received: OscMessage[]; receivedAt: number[]; close: () => Promise<void> }> {
  const socket = createSocket('udp4')
  const received: OscMessage[] = []
  const receivedAt: number[] = []
  socket.on('message', buffer => {
    received.push(decodeOscMessage(buffer))
    receivedAt.push(performance.now())
  })
  await new Promise<void>(resolve => socket.bind(port, '127.0.0.1', resolve))
  return {
    port,
    received,
    receivedAt,
    close: () => new Promise<void>(resolve => socket.close(() => resolve()))
  }
}


/**
 * Everything in the window that cannot be read as it is drawn, one line each: what it is, the
 * colour it came out in, the ground behind it and the ratio between them. Empty is a window
 * that reads. `scripts/theme.test.ts` holds the --rd-* tokens to the bar; this holds what is on
 * screen, where a colour typed by hand, an unexpected parent or a fade is how a readable token
 * stops being readable.
 *
 * Words and glyphs (`.rd-ico`, `.cue-icon`, the fade shapes) need 4.5:1. The ground is what is
 * painted behind them: every background from the window inwards laid over the one under it,
 * since the window tints a surface with a see-through wash as often as it paints one; on a
 * gradient the worst of its stops counts. A thing dimmed with `opacity` is judged as dim as it
 * looks. Colours are read by painting them, which takes whatever form the stylesheet wrote
 * them in (`oklch`, `color-mix`, a name).
 *
 * What is let off, and nothing else:
 * - large type, 24px and up or 18.66px and up in bold, needs 3:1 (WCAG's own line);
 * - a control that is disabled, and what the operator has taken out of tonight's show, which
 *   is struck through and faded to say exactly that: a cue (`data-disarmed`), its button on a
 *   wall (`data-skipped`), a whole list (`data-out`);
 * - what is switched off (`data-off`): an output in the Sound sheet, a pack in the Show room;
 * - GO, lit by a gradient whose rim is behind no words: the theme test holds its ink against
 *   the part of the light its words sit on;
 * - the mark in the cue panel when nothing is selected, which is drawn in the colour of a
 *   rule because it says nothing;
 * - what is faded right out, which comes up on a hover or a focus and is judged then.
 */
export async function unreadableText(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    type Rgba = [number, number, number, number]
    const canvas = document.createElement('canvas')
    canvas.width = 1
    canvas.height = 1
    const paint = canvas.getContext('2d', { willReadFrequently: true })
    if (paint === null) throw new Error('no canvas to read colours with')
    const read = new Map<string, Rgba>()
    /** A CSS colour as it paints: red, green, blue 0–255 and how solid it is, 0–1. */
    const painted = (colour: string): Rgba => {
      const known = read.get(colour)
      if (known !== undefined) return known
      paint.clearRect(0, 0, 1, 1)
      paint.fillStyle = colour
      paint.fillRect(0, 0, 1, 1)
      const [r, g, b, a] = paint.getImageData(0, 0, 1, 1).data
      const found: Rgba = [r, g, b, a / 255]
      read.set(colour, found)
      return found
    }
    const over = (top: Rgba, under: Rgba): Rgba =>
      [0, 1, 2].map(channel => top[channel] * top[3] + under[channel] * (1 - top[3])).concat(1) as Rgba
    const faded = (colour: Rgba, backdrop: Rgba, opacity: number): Rgba =>
      over([colour[0], colour[1], colour[2], opacity], backdrop)
    const luminance = (colour: Rgba): number => {
      const [r, g, b] = colour.slice(0, 3).map(v => {
        const channel = v / 255
        return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const ratio = (a: Rgba, b: Rgba): number => {
      const [x, y] = [luminance(a), luminance(b)]
      return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
    }
    /** The colours a gradient is made of, as the browser computed them. */
    const stopsOf = (image: string): Rgba[] =>
      image.includes('gradient(')
        ? (image.match(/(?:rgba?|color|oklch|oklab|lab|lch|hsla?)\((?:[^()]|\([^()]*\))*\)/g) ?? []).map(painted)
        : []
    const hex = (colour: Rgba): string =>
      '#' + colour.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, '0')).join('')

    /**
     * `ink` as it is painted for `node` and the ground behind it. Backgrounds are laid down
     * from the window inwards; an element with `opacity` fades itself and all it holds into
     * what was behind it. With gradients on the way, each stop is tried and the worst is kept.
     */
    const drawn = (node: Element, ink: Rgba): { colour: Rgba; ground: Rgba; ratio: number; strength: number } => {
      const chain: Element[] = []
      for (let at: Element | null = node; at !== null; at = at.parentElement) chain.unshift(at)
      const styles = chain.map(element => getComputedStyle(element))
      const gradients = styles.map(style => stopsOf(style.backgroundImage))
      const choices = Math.min(12, gradients.reduce((count, stops) => count * Math.max(1, stops.length), 1))
      let worst: { colour: Rgba; ground: Rgba; ratio: number; strength: number } | null = null
      for (let choice = 0; choice < choices; choice++) {
        let pick = choice
        let ground: Rgba = [255, 255, 255, 1]
        let strength = ink[3]
        const groups: Array<{ opacity: number; backdrop: Rgba }> = []
        for (let i = 0; i < chain.length; i++) {
          const opacity = Number(styles[i].opacity)
          if (opacity < 1) { groups.push({ opacity, backdrop: ground }); strength *= opacity }
          const fill = painted(styles[i].backgroundColor)
          if (fill[3] > 0) ground = over(fill, ground)
          if (gradients[i].length > 0) {
            ground = over(gradients[i][pick % gradients[i].length], ground)
            pick = Math.floor(pick / gradients[i].length)
          }
        }
        let colour = over(ink, ground)
        for (const group of groups.reverse()) {
          colour = faded(colour, group.backdrop, group.opacity)
          ground = faded(ground, group.backdrop, group.opacity)
        }
        const got = { colour, ground, ratio: ratio(colour, ground), strength }
        if (worst === null || got.ratio < worst.ratio) worst = got
      }
      return worst!
    }

    const LET_OFF = [
      ':disabled', ':disabled *', '[aria-disabled="true"]', '[aria-disabled="true"] *',
      '[data-disarmed="true"]', '[data-disarmed="true"] *', '[data-skipped="true"] *', '[data-out="true"]', '[data-out="true"] *',
      '[data-off="true"]', '[data-off="true"] *',
      '.rd-go', '.rd-go *', '.rd-cue-empty > *'
    ].join(', ')
    const GLYPHS = 'svg.rd-ico, svg.cue-icon, svg.rd-shape-glyph'

    const bad = new Set<string>()
    const hold = (node: Element, what: string, ink: string, floor: number): void => {
      if (node.matches(LET_OFF)) return
      // Not on screen at all: inside something closed, hidden, or with no box.
      if (!node.checkVisibility({ visibilityProperty: true })) return
      const box = node.getBoundingClientRect()
      if (box.width === 0 || box.height === 0) return
      const got = drawn(node, painted(ink))
      if (got.strength < 0.05 || got.ratio >= floor) return
      const named = node.getAttribute('class') || node.tagName.toLowerCase()
      bad.add(`${named} ${what} is ${hex(got.colour)} on ${hex(got.ground)}, ${got.ratio.toFixed(2)}:1 where ${floor}:1 is needed`)
    }

    for (const node of document.querySelectorAll('body *')) {
      if (node instanceof SVGElement) {
        if (!node.matches(GLYPHS)) continue
        const style = getComputedStyle(node)
        hold(node, 'glyph', style.stroke !== 'none' ? style.stroke : style.fill, 4.5)
        continue
      }
      const text = [...node.childNodes]
        .filter(child => child.nodeType === Node.TEXT_NODE)
        .map(child => child.textContent ?? '')
        .join('')
        .trim()
      if (text === '') continue
      const style = getComputedStyle(node)
      const size = parseFloat(style.fontSize)
      const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700)
      hold(node, `"${text.slice(0, 24)}"`, style.color, large ? 3 : 4.5)
    }
    return [...bad]
  })
}
