#!/usr/bin/env node
/**
 * Event order acceptance (#68): what the engine says has happened is already true of the state
 * it publishes. A client that reacts to a voice's `ended` by asking for that voice's
 * `progress` is told there is none, and a client that asks for `progress` as soon as a
 * `start` has been answered is told about the run it just started.
 *
 * Both used to be broken for up to one device callback. The audio thread queued its events
 * and acknowledgements as it applied and rendered, and published the snapshot `progress()`
 * and `info()` read only at the end of the callback, while the service thread passed each
 * event on as soon as it was queued. A client quick enough to ask in between read the state
 * from before: a cancelled run still `scheduled`, a started one not there yet.
 *
 * The window is the time a callback takes, so the engine here renders large blocks with a
 * load of looping voices under the probes, and each question is asked from inside the
 * handler that read the answer it follows — the quickest a client can be. Two ways a voice
 * ends are covered, because they queue `ended` from different places: a cancel, applied
 * before the block renders, and a short file that plays to its natural end inside it.
 *
 *   node native/audio/tests/event-order.mjs [--binary path] [--rounds n]
 */
import { spawn } from 'node:child_process'
import { connect } from 'node:net'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const defaultBinary = join(repoRoot, 'native', 'audio', 'build', `cuerunner-audio${process.platform === 'win32' ? '.exe' : ''}`)
function argValue(name, fallback) {
  const index = process.argv.indexOf(name)
  return index >= 0 && index + 1 < process.argv.length ? process.argv[index + 1] : fallback
}
const binary = argValue('--binary', process.env.CUERUNNER_AUDIO_BIN ?? defaultBinary)
const ROUNDS = Number(argValue('--rounds', '24'))

const SAMPLE_RATE = 48000
/** A large device period: the window this test looks into is one callback long. */
const BUFFER_FRAMES = 4096
/** Looping voices under the probes, so that a block takes real time to render. */
const LOAD_VOICES = 40
/** Probes per round: each round asks this many questions. */
const PROBES = 8

let failures = 0
let checks = 0
function check(name, condition, detail = '') {
  checks++
  if (condition) {
    console.log(`  ok   ${name}`)
  } else {
    failures++
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms))

function writeFloatWav(path, frames, sampleAt) {
  const channels = 2
  const dataBytes = frames * channels * 4
  const buffer = Buffer.alloc(44 + dataBytes)
  buffer.write('RIFF', 0); buffer.writeUInt32LE(36 + dataBytes, 4); buffer.write('WAVE', 8); buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(3, 20); buffer.writeUInt16LE(channels, 22)
  buffer.writeUInt32LE(SAMPLE_RATE, 24); buffer.writeUInt32LE(SAMPLE_RATE * channels * 4, 28)
  buffer.writeUInt16LE(channels * 4, 32); buffer.writeUInt16LE(32, 34); buffer.write('data', 36); buffer.writeUInt32LE(dataBytes, 40)
  let offset = 44
  for (let frame = 0; frame < frames; frame++) {
    for (let channel = 0; channel < channels; channel++) {
      buffer.writeFloatLE(sampleAt(frame), offset)
      offset += 4
    }
  }
  writeFileSync(path, buffer)
}

class EngineClient {
  constructor(socketPath) {
    this.socketPath = socketPath
    this.buffer = ''
    this.nextId = 1
    this.pending = new Map()
    this.greetings = []
    /** Called with each event, inside the handler that read it. */
    this.onEvent = () => {}
  }

  async connect() {
    this.socket = connect(this.socketPath)
    this.socket.on('data', (chunk) => {
      this.buffer += chunk.toString('utf8')
      let newline = this.buffer.indexOf('\n')
      while (newline >= 0) {
        const line = this.buffer.slice(0, newline)
        this.buffer = this.buffer.slice(newline + 1)
        if (line.trim() !== '') this.handle(line)
        newline = this.buffer.indexOf('\n')
      }
    })
    await new Promise((resolvePromise, rejectPromise) => {
      this.socket.once('connect', resolvePromise)
      this.socket.once('error', rejectPromise)
    })
  }

  handle(line) {
    const message = JSON.parse(line)
    if (message.greeting === true) {
      this.greetings.push(message)
      return
    }
    if (typeof message.id === 'number') {
      const pending = this.pending.get(message.id)
      if (pending === undefined) return
      this.pending.delete(message.id)
      pending.resolve(message)
      return
    }
    if (message.event) this.onEvent(message.event)
  }

  /** Writes the request at once, on the calling stack, and resolves with the whole reply. */
  request(verb, params = {}, timeoutMs = 8000) {
    const id = this.nextId++
    const { promise, resolve, reject } = Promise.withResolvers()
    const timer = setTimeout(() => {
      this.pending.delete(id)
      reject(new Error(`the engine did not answer ${verb} within ${timeoutMs} ms`))
    }, timeoutMs)
    this.pending.set(id, {
      resolve: (message) => {
        clearTimeout(timer)
        resolve(message)
      },
      reject: (error) => {
        clearTimeout(timer)
        reject(error)
      }
    })
    this.socket.write(`${JSON.stringify({ id, verb, ...params })}\n`)
    return promise
  }

  close() {
    for (const [id, pending] of this.pending) {
      this.pending.delete(id)
      pending.reject(new Error('the engine connection closed'))
    }
    this.socket?.destroy()
  }
}

const workDir = mkdtempSync(join(tmpdir(), 'cuerunner-event-order-'))
// A named pipe on Windows, a unix socket elsewhere.
const socketPath =
  process.platform === 'win32' ? `\\\\.\\pipe\\cuerunner-event-order-${process.pid}` : join(workDir, 'engine.sock')
const loadFile = join(workDir, 'load.wav')
const shortFile = join(workDir, 'short.wav')
// Low-level noise, so the mixer does real work for every frame of every voice.
let seed = 1
writeFloatWav(loadFile, SAMPLE_RATE * 2, () => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff
  return (seed / 0x7fffffff - 0.5) * 0.002
})
// A tenth of a block long: it ends inside the block it starts in.
writeFloatWav(shortFile, Math.floor(BUFFER_FRAMES / 10), (frame) => 0.001 * Math.sin(frame / 10))

console.log(`event order — silent backend, ${BUFFER_FRAMES}-frame blocks, ${LOAD_VOICES} voices of load, ${PROBES} probes x ${ROUNDS} rounds, binary ${binary}`)

const child = spawn(
  binary,
  ['--socket', socketPath, '--backend', 'silent', '--sample-rate', String(SAMPLE_RATE), '--buffer-frames', String(BUFFER_FRAMES)],
  { stdio: ['ignore', 'pipe', 'pipe'] }
)
let stderr = ''
child.stderr.on('data', (chunk) => {
  stderr += chunk.toString()
})

/** A connection of its own, retried while the engine starts; null if it never answers. */
async function open() {
  const client = new EngineClient(socketPath)
  const deadline = Date.now() + 8000
  for (;;) {
    try {
      await client.connect()
      break
    } catch (error) {
      if (Date.now() > deadline || child.exitCode !== null || child.signalCode !== null) {
        console.log(`  the engine did not accept a connection: ${error.message}\n${stderr}`)
        return null
      }
      await sleep(50)
    }
  }
  const greetingDeadline = Date.now() + 2000
  while (client.greetings.length === 0 && Date.now() < greetingDeadline) await sleep(10)
  return client
}

/**
 * One connection per probe. The engine serves a connection's requests one at a time, so a
 * question written on a connection that is busy waits its turn behind another probe's
 * command; on its own connection it is the next thing the engine reads.
 */
const probes = []
for (let index = 0; index < PROBES; index++) {
  const client = await open()
  if (client === null) break
  const probe = { cueId: `probe-${index}`, client, ended: new Map() }
  // Every `ended` of this probe is answered here, inside the handler that read it: the
  // question is written before anything else the client does, and filed against the run.
  client.onEvent = (event) => {
    if (event.type !== 'ended' || event.cueId !== probe.cueId) return
    probe.ended.set(event.runId, { event, reply: client.request('progress', { cueId: probe.cueId }) })
  }
  probes.push(probe)
}
const connected = probes.length === PROBES

/** Waits for the run's `ended` and the answer to the question it raised. */
async function endedAnswer(probe, runId, deadlineMs = 8000) {
  const deadline = Date.now() + deadlineMs
  while (!probe.ended.has(runId) && Date.now() < deadline) await sleep(2)
  const entry = probe.ended.get(runId)
  return { event: entry?.event, reply: entry === undefined ? undefined : await entry.reply }
}

try {
  check(`the engine accepts ${PROBES} connections`, connected, connected ? '' : stderr)
  if (connected) {
    // The load: looping voices that play for the whole run, started across every connection.
    const loads = await Promise.all(
      probes.map(async ({ client }, lane) => {
        const replies = []
        for (let index = lane; index < LOAD_VOICES; index += PROBES) {
          const cueId = `load-${index}`
          const prepared = await client.request('prepare', { cueId, filePath: loadFile })
          replies.push(prepared.ok === true ? await client.request('start', { cueId, options: { loopCount: -1, volume: 0.5 } }) : prepared)
        }
        return replies
      })
    ).then((lanes) => lanes.flat())
    check(
      `the load starts: ${LOAD_VOICES} looping voices`,
      loads.length === LOAD_VOICES && loads.every((reply) => reply.ok === true),
      JSON.stringify(loads.find((reply) => reply.ok !== true))
    )

    const prepares = await Promise.all(probes.map(({ client, cueId }) => client.request('prepare', { cueId, filePath: shortFile })))
    check('the probes prepare', prepares.every((reply) => reply.ok === true), JSON.stringify(prepares.find((reply) => reply.ok !== true)))

    const missing = []
    const staleAfterStart = []
    const staleAfterEnded = []
    let startQuestions = 0
    let endedQuestions = 0

    /** One probe, one pass: a run cancelled before it sounds, then a run that plays to its end. */
    async function probeRound(probe) {
      const { client, cueId } = probe

      // Started in the future, so the run is `scheduled` and stays listed: the question asked
      // the moment the start is answered has to find it.
      const clock = await client.request('clock')
      const scheduled = await client.request('start', { cueId, whenMs: clock.result.clockMs + 5000, options: {} })
      if (scheduled.ok !== true) {
        missing.push({ cueId, scheduled })
        return
      }
      const runId = scheduled.result.runId
      const listed = await client.request('progress', { cueId })
      startQuestions++
      if (listed.ok !== true || listed.result === null || listed.result.runId !== runId) {
        staleAfterStart.push({ cueId, runId, answer: listed.result ?? listed.error })
      }

      // Ended by a cancel, applied at the head of a block, before the block renders.
      await client.request('cancel', { cueId })
      readEnded(cueId, runId, 'cancelled', await endedAnswer(probe, runId))

      // Ended by its own end, in the middle of a block, with the load still to mix after it.
      const played = await client.request('start', { cueId, options: {} })
      if (played.ok !== true) {
        missing.push({ cueId, played })
        return
      }
      readEnded(cueId, played.result.runId, 'complete', await endedAnswer(probe, played.result.runId))
    }

    function readEnded(cueId, runId, reason, { event, reply }) {
      if (event === undefined) {
        missing.push({ cueId, runId, reason })
        return
      }
      endedQuestions++
      if (event.reason !== reason) missing.push({ cueId, runId, reason: event.reason, expected: reason })
      if (reply.ok !== true || reply.result !== null) staleAfterEnded.push({ cueId, runId, reason, answer: reply.result ?? reply.error })
    }

    for (let round = 0; round < ROUNDS; round++) await Promise.all(probes.map(probeRound))

    check(
      'every probe started and ended as asked',
      missing.length === 0,
      `${missing.length} missing, first ${JSON.stringify(missing.slice(0, 3))}`
    )
    check(
      `a start's reply is already true of progress (${staleAfterStart.length} of ${startQuestions} stale)`,
      startQuestions === ROUNDS * PROBES && staleAfterStart.length === 0,
      `first ${JSON.stringify(staleAfterStart.slice(0, 3))}`
    )
    check(
      `an ended voice is gone from progress when its event arrives (${staleAfterEnded.length} of ${endedQuestions} stale)`,
      endedQuestions === 2 * ROUNDS * PROBES && staleAfterEnded.length === 0,
      `first ${JSON.stringify(staleAfterEnded.slice(0, 3))}`
    )

    const info = await probes[0].client.request('info')
    const warnings = info.result?.warnings ?? []
    check(
      'the engine dropped no event',
      info.ok === true && !warnings.some((warning) => /events? dropped/.test(warning)),
      JSON.stringify(warnings)
    )
  }
} finally {
  const exited =
    child.exitCode !== null || child.signalCode !== null
      ? Promise.resolve(true)
      : new Promise((resolvePromise) => child.once('exit', () => resolvePromise(true)))
  if (connected) {
    const { client } = probes[0]
    await Promise.race([client.request('panic', { fadeMs: 0 }).catch(() => {}), sleep(2000)])
    await Promise.race([client.request('shutdown').catch(() => {}), sleep(2000)])
  }
  for (const { client } of probes) client.close()
  const killed = await Promise.race([exited, sleep(2000).then(() => false)])
  if (!killed) child.kill('SIGKILL')
  rmSync(workDir, { recursive: true, force: true })
}

console.log(`\n${checks - failures}/${checks} checks passed`)
process.exit(failures === 0 ? 0 : 1)
