// An event the engine sends, or a reply it gives, is already true of the state it publishes: a
// client that reacts to a voice's `ended` by asking for its progress hears there is none, and a
// client that asks as soon as a `start` is answered hears about that run (#68). The audio thread
// stages what it has to say during a callback and hands it on only after the snapshot.
// native/audio/tests/event-order.mjs proves it against the live engine; these hold that it runs
// on every platform, and that the engine keeps the order on every path that applies commands.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import path from 'path'

const root = path.join(__dirname, '..')
const read = (file: string): string => readFileSync(path.join(root, file), 'utf8')

/** One Slipway job's text, from its `- name:` to the next job's. */
function job(name: string): string {
  const ci = read('.slipway/ci.yaml')
  const start = ci.indexOf(`\n  - name: ${name}\n`)
  expect(start, `the ${name} job`).toBeGreaterThan(-1)
  const next = ci.indexOf('\n  - name: ', start + 1)
  return ci.slice(start, next < 0 ? undefined : next)
}

/** A function's body in a C++ source, from its signature to the first line that closes it. */
function body(source: string, signature: string): string {
  const start = source.indexOf(signature)
  expect(start, signature).toBeGreaterThan(-1)
  return source.slice(start, source.indexOf('\n}\n', start))
}

describe('where event-order.mjs runs', () => {
  it('runs in test:native, which the Linux native lane runs', () => {
    expect(JSON.parse(read('package.json')).scripts['test:native']).toContain('node native/audio/tests/event-order.mjs')
  })

  // The native lane is Linux only; the Mac mini's and the NUC's unit lanes build the engine for
  // `npm test`, so the test runs after it there, before the sweep.
  for (const lane of ['unit-test-macos', 'unit-test-windows']) {
    it(`runs on ${lane} after the unit tests, before the sweep`, () => {
      const text = job(lane)
      const units = text.indexOf('- name: Unit tests')
      const step = text.indexOf('- name: Events follow the state they describe')
      const sweep = text.indexOf('- name: Leave nothing running')
      expect(units).toBeGreaterThan(-1)
      expect(step).toBeGreaterThan(units)
      expect(sweep).toBeGreaterThan(step)
      expect(text.slice(step, sweep)).toContain('run: node native/audio/tests/event-order.mjs')
    })
  }

  it('asks its questions from inside the handler that read the answer, on connections of their own', () => {
    const test = read('native/audio/tests/event-order.mjs')
    expect(test).not.toMatch(/process\.platform === 'win32'\)[^\n]*\n[^\n]*skipped/)
    expect(test).toContain("probe.ended.set(event.runId, { event, reply: client.request('progress', { cueId: probe.cueId }) })")
    expect(test).toContain("const listed = await client.request('progress', { cueId })")
  })
})

describe('the engine hands on what it has to say only after the state', () => {
  const engine = read('native/audio/src/engine.cpp')
  const mixer = read('native/audio/src/mixer.cpp')

  it("stages the mixer's events rather than sending them", () => {
    const emit = body(mixer, 'void Mixer::emit(const Event& event) {')
    expect(emit).toContain('events_.stage(event)')
    expect(emit).not.toContain('events_.push(')
    expect(mixer).not.toContain('events_.push(')
  })

  it('publishes the snapshot, then the meters, then the events', () => {
    const publish = body(engine, 'void Engine::publishState() {')
    const snapshot = publish.indexOf('mixer_.writeSnapshot(')
    const meters = publish.indexOf('mixer_.writeOptionalMeters(')
    const events = publish.indexOf('mixer_.publishEvents();')
    expect(snapshot).toBeGreaterThan(-1)
    expect(meters).toBeGreaterThan(snapshot)
    expect(events).toBeGreaterThan(meters)
  })

  it('publishes at the end of every callback and after every apply off the render thread', () => {
    const render = body(engine, 'void Engine::renderAudio(float* out, int frames) {')
    expect(render.trimEnd().endsWith('publishState();')).toBe(true)
    const apply = body(engine, 'void Engine::applyQueuedCommands() {')
    expect(apply.trimEnd().endsWith('publishState();')).toBe(true)
    const drain = body(engine, 'bool Engine::drainLostDevice() {')
    expect(drain.indexOf('publishState();')).toBeGreaterThan(drain.indexOf('mixer_.cancelUnstartedVoices();'))
    // Nothing else writes the snapshot, so nothing else can publish state without its events.
    expect(engine.match(/mixer_\.writeSnapshot\(/g)).toHaveLength(1)
    expect(engine.match(/mixer_\.publishEvents\(\)/g)).toHaveLength(1)
  })

  it('says so when an event was dropped', () => {
    expect(engine).toContain('out.warnings.push_back("engine events dropped: " + std::to_string(dropped));')
  })
})
