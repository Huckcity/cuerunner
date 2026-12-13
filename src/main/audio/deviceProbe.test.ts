/**
 * How a device list taken in a process of its own (#84) is read: every way the process can
 * end becomes either the verb's own answer or a refusal that says what happened, never a
 * rejection and never a wait without end. The real executable's faults are exercised in
 * AudioEngine.test.ts; these hold the reading, one outcome at a time.
 */
import { describe, expect, it } from 'vitest'
import { DEVICE_PROBE_MAX_BYTES, DEVICE_PROBE_TIMEOUT_MS, takeDeviceList, type ProbeRun, type RunProbe } from './deviceProbe'

const ended = (overrides: Partial<ProbeRun>): RunProbe => async () => ({
  code: 0,
  signal: null,
  stdout: '',
  stderr: '',
  timedOut: false,
  tooLarge: false,
  spawnError: null,
  ...overrides
})

describe('takeDeviceList', () => {
  it('asks the executable for one list, bounded in time and in bytes', async () => {
    const asked: Array<{ args: string[]; limits: { timeoutMs: number; maxBytes: number } }> = []
    const run: RunProbe = async (_binary, args, limits) => {
      asked.push({ args, limits })
      return ended({ stdout: '{"id":1,"ok":true,"result":{"inputs":[]}}\n' })(_binary, args, limits)
    }
    await takeDeviceList('/engine', 'inputs', ['--backend', 'alsa'], run)
    expect(asked).toEqual([{
      args: ['--list-devices', '--kind', 'inputs', '--backend', 'alsa'],
      limits: { timeoutMs: DEVICE_PROBE_TIMEOUT_MS, maxBytes: DEVICE_PROBE_MAX_BYTES }
    }])
  })

  it("answers with the verb's own result", async () => {
    const stdout = '[cuerunner-audio] noise first\n{"id":1,"ok":true,"result":{"devices":[{"id":"a","name":"A"}]}}\n'
    await expect(takeDeviceList('/engine', 'devices', [], ended({ stdout }))).resolves.toEqual({
      ok: true,
      result: { devices: [{ id: 'a', name: 'A' }] }
    })
  })

  it("hands on the engine's own refusal as it was worded", async () => {
    const stdout = '{"id":1,"ok":false,"error":{"code":"device","message":"device enumeration is unavailable with the silent backend"}}\n'
    await expect(takeDeviceList('/engine', 'devices', [], ended({ stdout }))).resolves.toMatchObject({
      ok: false,
      code: 'device',
      message: 'device enumeration is unavailable with the silent backend',
      detail: null
    })
  })

  it('says the audio system failed when the process dies on a signal', async () => {
    const outcome = await takeDeviceList('/engine', 'inputs', ['--backend', 'alsa'],
      ended({ code: null, signal: 'SIGFPE', stderr: 'alsa said something\n' }))
    expect(outcome).toEqual({
      ok: false,
      code: 'device',
      message: "this computer's audio system failed while listing its inputs; the show's sound was not touched",
      detail: '--kind inputs --backend alsa: code null, signal SIGFPE, stderr: alsa said something'
    })
  })

  it('says the same when the process exits with a failure code (a Windows fault)', async () => {
    await expect(takeDeviceList('/engine', 'outputs', [], ended({ code: 3221225620 }))).resolves.toMatchObject({
      ok: false,
      code: 'device',
      message: "this computer's audio system failed while listing its output devices; the show's sound was not touched"
    })
  })

  it('says the audio system did not finish when the process was killed at the deadline', async () => {
    await expect(takeDeviceList('/engine', 'ltcInputs', [], ended({ code: null, signal: 'SIGKILL', timedOut: true })))
      .resolves.toMatchObject({
        ok: false,
        code: 'device',
        message: `this computer's audio system did not finish listing its inputs within ${DEVICE_PROBE_TIMEOUT_MS / 1000} s; the show's sound was not touched`
      })
  })

  it('reads no further than the bound', async () => {
    await expect(takeDeviceList('/engine', 'inputs', [], ended({ code: null, signal: 'SIGKILL', tooLarge: true })))
      .resolves.toMatchObject({ ok: false, code: 'device', message: expect.stringMatching(/larger than \d+ bytes/) })
  })

  it('refuses an answer it cannot read rather than guessing at it', async () => {
    await expect(takeDeviceList('/engine', 'inputs', [], ended({ stdout: '{"id":1,"ok":tr' })))
      .resolves.toMatchObject({ ok: false, code: 'device', message: 'the list of inputs came back unreadable' })
    await expect(takeDeviceList('/engine', 'inputs', [], ended({ stdout: '' })))
      .resolves.toMatchObject({ ok: false, code: 'device' })
  })

  it('names the engine, not the audio system, when the executable cannot be started', async () => {
    await expect(takeDeviceList('/engine', 'inputs', [], ended({ code: null, spawnError: 'spawn /engine ENOENT' })))
      .resolves.toMatchObject({ ok: false, code: 'engine', message: expect.stringMatching(/could not be started.*ENOENT/) })
  })
})
