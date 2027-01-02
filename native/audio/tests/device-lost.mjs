#!/usr/bin/env node
/**
 * After a device is lost: what a GO is told, and what it takes to play again.
 *
 * device-failure.mjs injects the loss into the silent backend, which has no device to stop
 * its clock. Here the engine plays into a real one: ALSA's pulse plugin, into a PulseAudio
 * server of this test's own with a null sink, so nothing is heard and no sound card is
 * needed. The engine's own PulseAudio backend then loses the same server (#143). The
 * server is killed under a playing cue and the engine's clock freezes, as it did for the
 * operator whose ASIO driver stopped calling back (#139). A command has to be refused at
 * once with the loss, however far the desk's clock has run past the engine's schedule
 * horizon; it used to be told "beyond the engine horizon", or to wait out an acknowledgement nothing would send.
 *
 * A live input's device is lost the same way, with the output still there: the microphone is
 * taken away under its cue, which has to end and say so, and the next GO has to open the
 * microphone again. The engine used to go on playing silence from it until a restart.
 *
 * The real device also holds what a null in `configure` means: the rate, buffer, channels
 * and sharing the engine started with, so a show goes back to automatic without a restart
 * (#145).
 *
 *   node native/audio/tests/device-lost.mjs [--binary path]
 *
 * Linux only, and it needs `pulseaudio` and `libasound2-plugins`: without them the test
 * skips, unless DEVICE_LOST_REQUIRED is set (CI's `native` job sets it).
 */
import { spawn, spawnSync } from 'node:child_process'
import { connect } from 'node:net'
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const binaryIndex = process.argv.indexOf('--binary')
const binary = binaryIndex >= 0
  ? process.argv[binaryIndex + 1]
  : process.env.CUERUNNER_AUDIO_BIN ?? join(repoRoot, 'native', 'audio', 'build', 'cuerunner-audio')

const SAMPLE_RATE = 48000
/** Under the engine's two-second acknowledgement timeout by a margin no slow runner eats. */
const REFUSED_WITHIN_MS = 1000
/** Many times the health check's 100 ms, so a pause taken for a loss would show. */
const PAUSED_MS = 3000
const MIC = 'stage_mic'
const EXTRA = 'foldback'

const alsaPulsePlugin = () => ['/usr/lib', '/usr/lib64']
  .flatMap((lib) => existsSync(lib) ? [lib, ...readdirSync(lib).map((name) => join(lib, name))] : [])
  .some((dir) => existsSync(join(dir, 'alsa-lib', 'libasound_module_pcm_pulse.so')))

if (process.platform !== 'linux' || spawnSync('pulseaudio', ['--version']).status !== 0 || !alsaPulsePlugin()) {
  if (process.env.DEVICE_LOST_REQUIRED) {
    console.log('device lost — FAIL: DEVICE_LOST_REQUIRED is set, and pulseaudio or ALSA’s pulse plugin is missing')
    process.exit(1)
  }
  console.log('device lost — skipped: it needs Linux, pulseaudio and ALSA’s pulse plugin')
  process.exit(0)
}

let failures = 0
let checks = 0
function check(name, condition, detail = '') {
  checks++
  if (!condition) failures++
  console.log(condition ? `  ok   ${name}` : `  FAIL ${name}${detail ? ` — ${detail}` : ''}`)
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

async function until(what, ready, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    if (await ready()) return
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`)
    await sleep(20)
  }
}

const workDir = mkdtempSync(join(tmpdir(), 'cr-lost-'))
const pulseSocket = join(workDir, 'pulse.sock')
const engineSocket = join(workDir, 'engine.sock')
const env = {
  ...process.env,
  HOME: workDir,
  XDG_RUNTIME_DIR: workDir,
  PULSE_SERVER: `unix:${pulseSocket}`,
  PULSE_COOKIE: join(workDir, 'cookie'),
  ALSA_CONFIG_PATH: join(workDir, 'asound.conf')
}
writeFileSync(env.ALSA_CONFIG_PATH, 'pcm.!default { type pulse }\nctl.!default { type pulse }\n')

let pulse = null
async function startPulse() {
  rmSync(pulseSocket, { force: true })
  pulse = spawn('pulseaudio', [
    '-n', '--daemonize=no', '--use-pid-file=no', '--exit-idle-time=-1', '--disable-shm=yes',
    '-L', `module-null-sink sink_name=cuerunner_test rate=${SAMPLE_RATE}`,
    '-L', `module-null-source source_name=${MIC} description=${MIC} rate=${SAMPLE_RATE}`,
    '-L', `module-native-protocol-unix socket=${pulseSocket} auth-anonymous=1`
  ], { env, stdio: 'ignore' })
  await until('the sound server', () => existsSync(pulseSocket))
}

async function killPulse() {
  const gone = new Promise((done) => pulse.once('exit', done))
  pulse.kill('SIGKILL')
  await gone
}

function writeTone(filePath, seconds) {
  const frames = SAMPLE_RATE * seconds
  const wav = Buffer.alloc(44 + frames * 2)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(36 + frames * 2, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(SAMPLE_RATE, 24)
  wav.writeUInt32LE(SAMPLE_RATE * 2, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(frames * 2, 40)
  for (let i = 0; i < frames; i++) {
    wav.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / SAMPLE_RATE) * 12000), 44 + i * 2)
  }
  writeFileSync(filePath, wav)
}

const START_OPTIONS = {
  startTime: 0, endTime: null, loopCount: -1, rate: 1, trim: 1, volume: 1, pan: 0, fadeInDuration: 0, outputs: null
}

let engine = null
let socket = null
let nextId = 1
const pending = new Map()
const events = []

/** The answer as it came: `{ result }` or `{ error: { code, message } }`, and how long it took. */
async function ask(verb, params = {}) {
  const id = nextId++
  const askedAt = Date.now()
  const answer = await new Promise((done, fail) => {
    const timer = setTimeout(() => fail(new Error(`the engine did not answer ${verb}`)), 10000)
    pending.set(id, (message) => {
      clearTimeout(timer)
      done(message)
    })
    socket.write(`${JSON.stringify({ id, verb, ...params })}\n`)
  })
  return { ...answer, tookMs: Date.now() - askedAt }
}

const clockMs = async () => (await ask('clock')).result.clockMs

console.log('device lost — a null sink through ALSA, killed under a playing cue')
try {
  await startPulse()
  engine = spawn(binary, [
    '--socket', engineSocket, '--backend', 'alsa', '--sample-rate', String(SAMPLE_RATE), '--buffer-frames', '512'
  ], { env, stdio: ['ignore', 'ignore', 'inherit'] })
  await until('the engine', () => new Promise((done) => {
    const attempt = connect(engineSocket)
    attempt.once('connect', () => { socket = attempt; done(true) })
    attempt.once('error', () => { attempt.destroy(); done(false) })
  }))
  let buffer = ''
  socket.on('data', (chunk) => {
    buffer += chunk.toString('utf8')
    const lines = buffer.split('\n')
    buffer = lines.pop()
    for (const line of lines) {
      if (line.trim() === '') continue
      const message = JSON.parse(line)
      if (message.event) events.push(message.event)
      else pending.get(message.id)?.(message)
    }
  })

  const tone = join(workDir, 'tone.wav')
  writeTone(tone, 5)
  await ask('prepare', { cueId: 'tone', filePath: tone })
  const played = await ask('start', { cueId: 'tone', whenMs: 0, options: START_OPTIONS })
  check('a cue starts on the device', played.error === undefined, JSON.stringify(played.error))
  const from = await clockMs()
  await until('the device to render', async () => (await clockMs()) > from + 200)

  await killPulse()
  await until('the loss', () => events.some((event) => event.type === 'error' && event.code === 'device'))
  const reason = events.find((event) => event.type === 'error').message
  const frozenAt = await clockMs()
  await sleep(300)
  check('the engine’s clock is frozen', (await clockMs()) === frozenAt)

  for (const [name, verb, params] of [
    ['a GO', 'start', { cueId: 'tone', whenMs: frozenAt + 50, options: START_OPTIONS }],
    ['a GO stamped two minutes past the frozen clock', 'start', { cueId: 'tone', whenMs: frozenAt + 120000, options: START_OPTIONS }],
    ['a panic', 'panic', { fadeMs: 0 }]
  ]) {
    const answer = await ask(verb, params)
    check(`${name} is refused with the loss`, answer.error?.code === 'device' && answer.error?.message === reason,
      JSON.stringify(answer))
    check(`${name} is refused at once (${answer.tookMs} ms)`, answer.tookMs < REFUSED_WITHIN_MS)
  }

  await startPulse()
  const reopened = await ask('configure', { options: { backend: 'alsa', deviceId: null } })
  check('the device reopens', reopened.error === undefined, JSON.stringify(reopened.error))
  const again = await clockMs()
  check('the reopened clock carries on from where it froze', again >= frozenAt && again < frozenAt + 5000,
    `${frozenAt} then ${again}`)
  const replayed = await ask('start', { cueId: 'tone', whenMs: again + 50, options: START_OPTIONS })
  check('a GO plays again', replayed.error === undefined, JSON.stringify(replayed.error))
  await until('the cue to sound', async () => {
    const progress = (await ask('progress', { cueId: 'tone' })).result
    return progress?.playing === true && progress.elapsedMs > 0
  })
  check('the cue sounds on the reopened device', true)

  // From a device chosen by name to another backend's default, which the window asks for as
  // `deviceId: null`. Asked for by leaving the id out, the engine keeps the old name.
  const chosen = await ask('configure', { options: { backend: 'pulseaudio', deviceId: 'cuerunner_test' } })
  check('a device is chosen by name', chosen.result?.deviceId === 'cuerunner_test', JSON.stringify(chosen))
  const usual = await ask('configure', { options: { backend: 'alsa', deviceId: null } })
  check('another backend’s default is reached from it', usual.result?.backend === 'alsa', JSON.stringify(usual.error))

  // Back to automatic, which the window asks for as null; a field left out is kept.
  const opened = (info) => JSON.stringify([info?.sampleRate, info?.channels, info?.periodFrames, info?.exclusive])
  const automatic = opened(usual.result)
  const set = await ask('configure', { options: { sampleRate: 44100, channels: 1, bufferFrames: 960 } })
  check('a rate, a channel count and a buffer are chosen',
    set.result?.sampleRate === 44100 && set.result?.channels === 1 && opened(set.result) !== automatic,
    `${automatic} then ${JSON.stringify(set.error ?? opened(set.result))}`)
  const kept = await ask('configure', { options: { backend: 'alsa' } })
  check('left out, they are kept', kept.result !== undefined && opened(kept.result) === opened(set.result),
    JSON.stringify(kept.error ?? opened(kept.result)))
  const back = await ask('configure', {
    options: { sampleRate: null, channels: null, bufferFrames: null, exclusive: null }
  })
  check('asked for as null, they go back to what the engine started with', opened(back.result) === automatic,
    `${automatic} then ${JSON.stringify(back.error ?? opened(back.result))}`)

  // The engine's own PulseAudio backend, whose library waits on a dead connection for ever.
  const own = await ask('configure', { options: { backend: 'pulseaudio', deviceId: null } })
  check('the engine plays straight into PulseAudio', own.result?.backend === 'pulseaudio', JSON.stringify(own.error))
  await ask('prepare', { cueId: 'tone', filePath: tone })
  const playing = await clockMs()
  const straight = await ask('start', { cueId: 'tone', whenMs: playing + 50, options: START_OPTIONS })
  check('a cue starts on it', straight.error === undefined, JSON.stringify(straight.error))
  await until('it to render', async () => (await clockMs()) > playing + 200)

  // A microphone taken away under its cue, while a file plays on. The file is started afresh,
  // looping, so it cannot end by itself.
  await ask('start', { cueId: 'tone', whenMs: 0, options: START_OPTIONS })
  const feed = async () => (await ask('inputStatus')).result.feeds.find((one) => one.device === MIC)
  const goLive = async () => ask('startInput', {
    cueId: 'mic', whenMs: (await clockMs()) + 50, device: MIC, channels: [0], options: { ...START_OPTIONS, loopCount: 0 }
  })
  const delivers = async () => {
    const before = (await feed()).capturedFrames
    await until('the microphone to deliver', async () => (await feed()).capturedFrames > before + 4800)
  }
  const pactl = (...args) => {
    const ran = spawnSync('pactl', args, { env, encoding: 'utf8' })
    if (ran.status !== 0) throw new Error(`pactl ${args.join(' ')}: ${ran.error?.message ?? ran.stderr}`)
    return ran.stdout.trim()
  }
  const live = await goLive()
  check('a microphone goes live', live.error === undefined, JSON.stringify(live.error))
  await delivers()
  events.length = 0
  pactl('unload-module', 'module-null-source')
  await until('the lost microphone’s cue to end', () => events.some((event) => event.type === 'ended' && event.cueId === 'mic'))
  check('its cue ends as lost', events.find((event) => event.cueId === 'mic').reason === 'device-lost', JSON.stringify(events))
  await until('the loss to be reported', () => events.some((event) => event.type === 'error'))
  const lost = events.filter((event) => event.type === 'error')
  check('the loss is reported once, by name',
    lost.length === 1 && lost[0].code === 'device' && lost[0].message.includes(MIC), JSON.stringify(lost))
  check('the input no longer reads as open', (await feed()).running === false)
  check('the file plays on', (await ask('progress', { cueId: 'tone' })).result?.playing === true &&
    !events.some((event) => event.cueId === 'tone'), JSON.stringify(events))
  const without = await goLive()
  check('a GO with the microphone still away is refused', without.error?.code === 'device', JSON.stringify(without))
  pactl('load-module', 'module-null-source', `source_name=${MIC}`, `description=${MIC}`, `rate=${SAMPLE_RATE}`)
  const relive = await goLive()
  check('a GO opens the microphone again once it is back', relive.error === undefined, JSON.stringify(relive.error))
  await delivers()
  check('and it delivers', true)
  await ask('stop', { cueId: 'mic' })

  // The timecode reader's own device. Opening one takes as long as the system likes, and a lost
  // one is asked for until it is back, so nothing that runs the show may queue behind it.
  const listening = await ask('ltcListen', { device: MIC, channel: 0 })
  check('the timecode reader opens it', listening.error === undefined, JSON.stringify(listening.error))
  events.length = 0
  pactl('unload-module', 'module-null-source')
  const spoken = () => events.filter((event) => event.type === 'error' && event.message.startsWith('timecode lost its input'))
  await until('the timecode reader to report its loss', () => spoken().length > 0)
  const reading = async () => (await ask('ltcRead', { limit: 1 })).result
  const unheard = await reading()
  check('a read says it is no longer listening', unheard.listening === false && unheard.description === '', JSON.stringify(unheard))
  const answered = []
  const asked = (verb, params) => ask(verb, params).then((answer) => { answered.push(verb); return answer })
  const [refusedListen] = await Promise.all([
    asked('ltcListen', { device: MIC, channel: 0 }), asked('ltcRead', { limit: 1 }), asked('clock')
  ])
  check('asked for while it is away, it is refused by name', refusedListen.error?.message?.includes(MIC) === true, JSON.stringify(refusedListen))
  check('a read and the clock are answered before the listen is', answered.at(-1) === 'ltcListen', answered.join(', '))
  pactl('load-module', 'module-null-source', `source_name=${MIC}`, `description=${MIC}`, `rate=${SAMPLE_RATE}`)
  const relisten = await ask('ltcListen', { device: MIC, channel: 0 })
  check('it listens again once the input is back', relisten.error === undefined && (await reading()).listening === true,
    JSON.stringify(relisten))
  check('its loss is reported once, by name', spoken().length === 1 && spoken()[0].code === 'device' && spoken()[0].message.includes(MIC),
    JSON.stringify(spoken()))
  // Closed by the desk as its device goes: the library waits on a dead stream for ever.
  pactl('unload-module', 'module-null-source')
  const unlistened = await ask('ltcUnlisten')
  check('it closes with its device gone', unlistened.error === undefined, JSON.stringify(unlistened.error))

  // An extra output taken away the same way, its server still up. Closing it used to wait for
  // ever on the service thread, which answers every command.
  const sink = [`sink_name=${EXTRA}`, `sink_properties=device.description=${EXTRA}`, `rate=${SAMPLE_RATE}`]
  const module = pactl('load-module', 'module-null-sink', ...sink)
  const extra = await ask('outputOpen', { device: EXTRA })
  check('an extra output opens', extra.error === undefined, JSON.stringify(extra.error))
  events.length = 0
  pactl('unload-module', module)
  await until('the lost output to be reported', () => events.some((event) => event.type === 'error'))
  const went = events.filter((event) => event.type === 'error')
  check('a lost extra output is reported once, by name', went.length === 1 && went[0].message.includes(EXTRA), JSON.stringify(went))
  const after = await ask('start', { cueId: 'tone', whenMs: 0, options: START_OPTIONS })
  check('the engine still answers a GO', after.error === undefined, JSON.stringify(after.error))
  pactl('load-module', 'module-null-sink', ...sink)
  const extraAgain = await ask('outputOpen', { device: EXTRA })
  check('the extra output opens again once it is back', extraAgain.error === undefined, JSON.stringify(extraAgain.error))

  // A server that only stops for a while is not a loss: the clock waits and goes on.
  events.length = 0
  pulse.kill('SIGSTOP')
  await sleep(PAUSED_MS)
  const paused = await clockMs()
  pulse.kill('SIGCONT')
  await until('the clock to go on', async () => (await clockMs()) > paused + 200)
  check('a server that pauses is not taken for a lost one', !events.some((event) => event.type === 'error'),
    JSON.stringify(events.filter((event) => event.type === 'error')))

  await killPulse()
  await until('the loss through PulseAudio', () => events.some((event) => event.type === 'error' && event.code === 'device'))
  const refused = await ask('start', { cueId: 'tone', whenMs: await clockMs(), options: START_OPTIONS })
  check('a GO is refused with the loss', refused.error?.code === 'device', JSON.stringify(refused))
  await until('the cue to end', () => events.some((event) => event.type === 'ended' && event.cueId === 'tone'))
  check('the cue that was playing has ended', true)

  await startPulse()
  const returned = await ask('configure', { options: { backend: 'pulseaudio', deviceId: null } })
  check('it reopens when the server is back', returned.error === undefined, JSON.stringify(returned.error))
  const returnedAt = await clockMs()
  await until('its clock to run', async () => (await clockMs()) > returnedAt + 200)
  check('its clock runs again', true)
} catch (error) {
  check('the test ran to its end', false, error.message)
} finally {
  socket?.destroy()
  engine?.kill('SIGKILL')
  pulse?.kill('SIGKILL')
  rmSync(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
}

console.log(`\n${checks - failures}/${checks} checks passed`)
process.exit(failures === 0 ? 0 : 1)
