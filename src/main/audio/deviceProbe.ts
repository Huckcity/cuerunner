/**
 * The device lists, each taken by a short-lived engine process of its own (#84).
 *
 * Asking a driver what devices it has is the riskiest thing the engine is ever asked to do.
 * On a Linux machine that falls back to ALSA, alsa-lib 1.2.16 raises SIGFPE inside its own
 * direct-plugin probe while miniaudio reads a capture device's formats, and a driver can as
 * easily hang. Asked inside the engine that plays the show, either one stopped the sound
 * because somebody opened a menu. So the list is taken by the same executable run once as
 * `--list-devices --kind <list>`: it answers with the socket verb's own reply from the same
 * handler, and a fault or a hang takes down only that process. The show's engine is never
 * asked and never waits; the list comes back as a refusal that says what happened.
 */
import { spawn } from 'node:child_process'

/** The engine's four device lists, by the verb that answers each. */
export type DeviceListKind = 'devices' | 'inputs' | 'outputs' | 'ltcInputs'

/**
 * How long a list may take before its process is killed. An enumeration of a machine with a
 * dozen interfaces is well under two seconds; a driver still thinking after twenty is hung,
 * and the operator is better told so than left watching an empty menu.
 */
export const DEVICE_PROBE_TIMEOUT_MS = 20_000

/** The most of a list's answer that is read. A hundred devices answer in tens of KiB. */
export const DEVICE_PROBE_MAX_BYTES = 1024 * 1024

/** What the diagnostics keep of the process's stderr, for the main log only. */
const STDERR_TAIL_BYTES = 4096

export interface ProbeRun {
  /** The exit code, or null when a signal ended it. */
  code: number | null
  signal: NodeJS.Signals | null
  stdout: string
  stderr: string
  timedOut: boolean
  tooLarge: boolean
  /** Why the process could not be started at all. */
  spawnError: string | null
}

export type RunProbe = (binaryPath: string, args: string[], limits: { timeoutMs: number; maxBytes: number }) =>
  Promise<ProbeRun>

/** Runs the executable once, bounded in time and in what it may print, and never rejects. */
export const runProbe: RunProbe = (binaryPath, args, limits) =>
  new Promise((resolve) => {
    let stdout = ''
    let stdoutBytes = 0
    let stderr = ''
    let timedOut = false
    let tooLarge = false
    let settled = false
    const finish = (run: Omit<ProbeRun, 'stdout' | 'stderr' | 'timedOut' | 'tooLarge'>): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ ...run, stdout, stderr, timedOut, tooLarge })
    }
    // windowsHide: the engine is a console executable, and a GUI parent that starts one
    // without it gives it a console window of its own on the operator's screen.
    const child = spawn(binaryPath, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    const timer = setTimeout(() => {
      timedOut = true
      child.kill('SIGKILL')
    }, limits.timeoutMs)
    child.stdout.on('data', (chunk: Buffer) => {
      stdoutBytes += chunk.length
      if (stdoutBytes > limits.maxBytes) {
        tooLarge = true
        child.kill('SIGKILL')
        return
      }
      stdout += chunk.toString('utf8')
    })
    child.stderr.on('data', (chunk: Buffer) => {
      stderr = (stderr + chunk.toString('utf8')).slice(-STDERR_TAIL_BYTES)
    })
    child.on('error', (error) => finish({ code: null, signal: null, spawnError: error.message }))
    child.on('close', (code, signal) => finish({ code, signal, spawnError: null }))
  })

export type ProbeOutcome =
  | { ok: true; result: unknown }
  /** `detail` says how the process ended when it did not answer; null for the engine's own refusal. */
  | { ok: false; code: string; message: string; detail: string | null }

const NOUN: Record<DeviceListKind, string> = {
  devices: 'output devices',
  inputs: 'inputs',
  outputs: 'output devices',
  ltcInputs: 'inputs'
}

/**
 * One list, taken in a process of its own. `args` names the backend and any test sources;
 * the answer is the verb's reply as the running engine would have given it, or a refusal
 * that says why there is none. `detail` is for the main log, never the window.
 */
export async function takeDeviceList(
  binaryPath: string,
  kind: DeviceListKind,
  args: string[],
  run: RunProbe = runProbe,
  limits = { timeoutMs: DEVICE_PROBE_TIMEOUT_MS, maxBytes: DEVICE_PROBE_MAX_BYTES }
): Promise<ProbeOutcome> {
  const outcome = await run(binaryPath, ['--list-devices', '--kind', kind, ...args], limits)
  const noun = NOUN[kind]
  const untouched = "the show's sound was not touched"
  const detail = `--kind ${kind} ${args.join(' ')}: code ${outcome.code}, signal ${outcome.signal}` +
    (outcome.stderr.trim() === '' ? '' : `, stderr: ${outcome.stderr.trim()}`)
  if (outcome.spawnError !== null) {
    return { ok: false, code: 'engine', message: `the audio engine could not be started to list the ${noun} (${outcome.spawnError})`, detail }
  }
  if (outcome.timedOut) {
    return {
      ok: false,
      code: 'device',
      message: `this computer's audio system did not finish listing its ${noun} within ${DEVICE_PROBE_TIMEOUT_MS / 1000} s; ${untouched}`,
      detail
    }
  }
  if (outcome.tooLarge) {
    return { ok: false, code: 'device', message: `the list of ${noun} was larger than ${limits.maxBytes} bytes, so it was not read`, detail }
  }
  if (outcome.code !== 0) {
    return { ok: false, code: 'device', message: `this computer's audio system failed while listing its ${noun}; ${untouched}`, detail }
  }
  const line = outcome.stdout.trim().split('\n').pop() ?? ''
  let reply: { ok?: unknown; result?: unknown; error?: { code?: unknown; message?: unknown } }
  try {
    reply = JSON.parse(line) as typeof reply
  } catch {
    return { ok: false, code: 'device', message: `the list of ${noun} came back unreadable`, detail }
  }
  if (reply.ok === true && typeof reply.result === 'object' && reply.result !== null) return { ok: true, result: reply.result }
  const code = typeof reply.error?.code === 'string' ? reply.error.code : 'device'
  const message = typeof reply.error?.message === 'string' ? reply.error.message : `the list of ${noun} came back unreadable`
  return { ok: false, code, message, detail: reply.ok === false ? null : detail }
}
