import { afterEach, describe, expect, it, vi } from 'vitest'
import { TimecodeReceiver, type ReceiverDeps } from './receiver'
import { MidiTimecodeTap } from './midiTap'
import { LtcClient, type LtcReadFrame } from './ltc'
import { encodeArtTimecode } from './artnet'
import { MtcClock, encodeFullFrame } from './mtc'
import {
  defaultTimecodeSettings,
  defaultTimecodeShowSettings,
  framesToTimecode,
  parseTimecodeFrames,
  type TimecodeSettings
} from '../../shared/timecode'

const receivers: TimecodeReceiver[] = []
afterEach(async () => {
  for (const receiver of receivers.splice(0)) await receiver.stop()
})

function harness(patch: Partial<ReceiverDeps> = {}) {
  let now = 10_000
  const tap = new MidiTimecodeTap()
  let packetHandler: ((packet: Buffer, at: number) => void) | null = null
  let midiHandler: ((bytes: number[], at: number) => void) | null = null
  const opened: string[] = []
  const deps: ReceiverDeps = {
    now: () => now,
    tap,
    listMidiInputs: () => ['Clock In'],
    openMidiInput: (port, onMessage) => {
      opened.push(port)
      midiHandler = onMessage
      return { close: () => {} }
    },
    ltc: null,
    bindUdp: async (_port, onPacket) => {
      packetHandler = onPacket
      return { close: () => {} }
    },
    ...patch
  }
  const receiver = new TimecodeReceiver(deps)
  receivers.push(receiver)
  return {
    receiver,
    tap,
    opened,
    advance: (ms: number) => { now += ms },
    now: () => now,
    packet: (buffer: Buffer) => packetHandler!(buffer, now),
    midi: (bytes: number[]) => midiHandler!(bytes, now)
  }
}

const settings = (patch: Partial<TimecodeSettings>): TimecodeSettings => ({ ...defaultTimecodeSettings(), ...patch })

describe('the receiver, over Art-Net', () => {
  it('locks on a running stream, and reports where the clock is between datagrams', async () => {
    const h = harness()
    expect(await h.receiver.start(settings({ source: 'artnet' }), defaultTimecodeShowSettings())).toMatchObject({ state: 'running' })
    const start = parseTimecodeFrames('10:00:00:00', '25')!
    for (let n = 0; n < 10; n++) {
      h.packet(encodeArtTimecode(framesToTimecode(start + n, '25'), '25'))
      h.advance(40)
    }
    const status = h.receiver.status()
    expect(status.state).toBe('locked')
    expect(status.rate).toBe('25')
    expect(status.frames).toBeCloseTo(start + 10, 6)
  })

  // A datagram the network holds up, or a sender that stalls, arrives newer than the one before
  // it and behind where the clock was carried on to. The clock never went anywhere but forward:
  // losing the lock over it made the window treat the next datagram as the clock starting, and
  // fire again the cue it had just fired (#66).
  it('keeps the lock through a datagram that arrives late, and reads back to it', async () => {
    const h = harness()
    await h.receiver.start(settings({ source: 'artnet' }), defaultTimecodeShowSettings())
    const start = parseTimecodeFrames('10:00:00:00', '25')!
    const send = (frames: number) => h.packet(encodeArtTimecode(framesToTimecode(frames, '25'), '25'))
    for (let n = 0; n < 10; n++) {
      send(start + n)
      h.advance(40)
    }
    // A quarter of a second since the last one, which the clock was carried on through.
    h.advance(210)
    expect(h.receiver.status().state).toBe('freewheel')
    send(start + 10)
    expect(h.receiver.status()).toMatchObject({ state: 'locked', frames: start + 10 })
    h.advance(40)
    send(start + 11)
    expect(h.receiver.status().state).toBe('locked')
  })

  it('still calls a datagram a jump when it lands ahead of the clock or behind the last one', async () => {
    const h = harness()
    await h.receiver.start(settings({ source: 'artnet' }), defaultTimecodeShowSettings())
    const start = parseTimecodeFrames('10:00:00:00', '25')!
    const send = (frames: number) => h.packet(encodeArtTimecode(framesToTimecode(frames, '25'), '25'))
    const runTo = (from: number) => {
      for (let n = 0; n < 10; n++) {
        send(from + n)
        h.advance(40)
      }
      expect(h.receiver.status().state).toBe('locked')
    }
    runTo(start)
    send(start + 40)
    expect(h.receiver.status().state).toBe('waiting')
    runTo(start + 100)
    send(start + 80)
    expect(h.receiver.status().state).toBe('waiting')
  })

  it('calls a console that repeats one frame a clock standing still', async () => {
    const h = harness()
    await h.receiver.start(settings({ source: 'artnet' }), defaultTimecodeShowSettings())
    const packet = encodeArtTimecode(framesToTimecode(500, '30'), '30')
    for (let n = 0; n < 4; n++) {
      h.packet(packet)
      h.advance(33)
    }
    expect(h.receiver.status()).toMatchObject({ state: 'stopped', frames: 500 })
  })

  it('says why when the port is taken', async () => {
    const h = harness({ bindUdp: () => Promise.reject(new Error('bind EADDRINUSE 0.0.0.0:6454')) })
    expect(await h.receiver.start(settings({ source: 'artnet' }), defaultTimecodeShowSettings())).toEqual({
      state: 'degraded',
      detail: 'could not listen on UDP 6454: bind EADDRINUSE 0.0.0.0:6454'
    })
  })
})

describe('the receiver, over MTC', () => {
  it('opens the port itself when the MIDI input service does not hold it', async () => {
    const h = harness()
    expect(await h.receiver.start(settings({ source: 'mtc', mtcPort: 'Clock In' }), defaultTimecodeShowSettings())).toEqual({ state: 'running', detail: 'MTC on "Clock In"' })
    expect(h.opened).toEqual(['Clock In'])
    h.midi(encodeFullFrame(framesToTimecode(1234, '25'), '25'))
    expect(h.receiver.status()).toMatchObject({ state: 'stopped', frames: 1234 })
  })

  it('listens through the MIDI input service when it already has the port open', async () => {
    const h = harness()
    const turnedOn: boolean[] = []
    h.tap.opened('Clock In', { setTimecode: on => turnedOn.push(on) })
    await h.receiver.start(settings({ source: 'mtc', mtcPort: 'Clock In' }), defaultTimecodeShowSettings())
    expect(h.opened).toEqual([])
    expect(turnedOn).toEqual([true])
    // The service hands the tap what arrives, and the tap keeps it from the show.
    const clock = new MtcClock('25', 90_000, h.now())
    let consumed = true
    for (let t = 0; t <= 400; t++) {
      for (const bytes of clock.due(h.now())) consumed = h.tap.offer('Clock In', bytes, h.now()) && consumed
      h.advance(1)
    }
    expect(consumed).toBe(true)
    expect(h.receiver.status().state).toBe('locked')
    await h.receiver.stop()
    expect(turnedOn).toEqual([true, false])
  })

  it('waits, saying so, for a port that is not there', async () => {
    const h = harness()
    expect(await h.receiver.start(settings({ source: 'mtc', mtcPort: 'Gone' }), defaultTimecodeShowSettings())).toEqual({
      state: 'degraded',
      detail: 'no MIDI input port named "Gone"'
    })
  })
})

describe('the receiver, over LTC', () => {
  it('asks a restarted engine to listen again', async () => {
    const listens: string[] = []
    const ltc = new LtcClient(async (verb, params = {}) => {
      if (verb === 'ltcListen') {
        listens.push(String(params.device))
        return { description: 'Interface, channel 1' }
      }
      if (verb === 'ltcRead') return { listening: false, description: '', nowMs: 0, frames: [] }
      return {}
    })
    const h = harness({ ltc, ltcPollMs: 5 })
    await h.receiver.start(settings({ source: 'ltc', ltcDevice: 'Interface' }), defaultTimecodeShowSettings())
    await new Promise(resolve => setTimeout(resolve, 30))
    expect(listens).toEqual(['Interface', 'Interface'])
  })

  it('says when its input has gone, asks for it until it is back, and then reads on', async () => {
    let plugged = true
    let heard = false
    let listens = 0
    const ltc = new LtcClient(async verb => {
      if (verb === 'ltcListen') {
        listens++
        if (!plugged) throw new Error('no input named "Interface"')
        heard = true
        return { description: 'Interface, channel 1' }
      }
      if (verb === 'ltcRead') return { listening: heard, description: '', nowMs: 0, frames: [] }
      return {}
    })
    const h = harness({ ltc, ltcPollMs: 5 })
    await h.receiver.start(settings({ source: 'ltc', ltcDevice: 'Interface' }), defaultTimecodeShowSettings())
    expect(h.receiver.inputGone()).toBeNull()

    plugged = heard = false
    await vi.waitFor(() => expect(h.receiver.status().detail).toBe('LTC: no input named "Interface", trying again'))
    expect(h.receiver.inputGone()).toBe('LTC: no input named "Interface", trying again')
    // Every couple of seconds, not at every read.
    const asked = listens
    await new Promise(resolve => setTimeout(resolve, 30))
    expect(listens).toBe(asked)

    plugged = true
    h.advance(2000)
    await vi.waitFor(() => expect(h.receiver.status().detail).toBe('LTC on Interface, channel 1'))
    expect(h.receiver.inputGone()).toBeNull()
  })

  it('does not ask again while the system is still opening the input, nor speak for a source since changed', async () => {
    let listens = 0
    let refuse: (error: Error) => void = () => {}
    const ltc = new LtcClient(async verb => {
      if (verb === 'ltcListen' && ++listens === 1) return { description: 'Interface, channel 1' }
      if (verb === 'ltcListen') return new Promise((_, reject) => { refuse = reject })
      if (verb === 'ltcRead') return { listening: false, description: '', nowMs: 0, frames: [] }
      return {}
    })
    const h = harness({ ltc, ltcPollMs: 5 })
    await h.receiver.start(settings({ source: 'ltc' }), defaultTimecodeShowSettings())
    await vi.waitFor(() => expect(listens).toBe(2))
    h.advance(10_000)
    await new Promise(resolve => setTimeout(resolve, 30))
    expect(listens).toBe(2)

    await h.receiver.start(settings({ source: 'artnet' }), defaultTimecodeShowSettings())
    refuse(new Error('no input named "Interface"'))
    await new Promise(resolve => setTimeout(resolve, 5))
    expect(h.receiver.status().detail).toMatch(/^ArtTimeCode/)
    expect(h.receiver.inputGone()).toBeNull()
  })

  it('reads the frames the engine heard, on this process’s clock, and works out the rate from them', async () => {
    let reads = 0
    const frames: LtcReadFrame[] = []
    const ltc = new LtcClient(async verb => {
      if (verb === 'ltcListen') return { description: 'Interface, channel 3' }
      if (verb === 'ltcRead') {
        reads++
        const out = frames.splice(0)
        return { listening: true, description: '', nowMs: 5000, frames: out }
      }
      return {}
    })
    const h = harness({ ltc, ltcPollMs: 5 })
    expect(await h.receiver.start(settings({ source: 'ltc', ltcChannel: 2 }), defaultTimecodeShowSettings())).toEqual({
      state: 'running',
      detail: 'LTC on Interface, channel 3'
    })
    // Two seconds of 30 fps frames, the last one heard just now on the engine's clock.
    for (let n = 0; n < 60; n++) {
      const tc = framesToTimecode(n, '30')
      frames.push({ ...tc, dropFrame: false, reverse: false, atMs: 5000 - (59 - n) * (1000 / 30), cellSamples: 20 })
    }
    await new Promise(resolve => setTimeout(resolve, 40))
    expect(reads).toBeGreaterThan(0)
    const status = h.receiver.status()
    expect(status.state).toBe('locked')
    expect(status.declaredRate).toBe('30')
    expect(status.frames).toBeCloseTo(60, 6)
  })
})
