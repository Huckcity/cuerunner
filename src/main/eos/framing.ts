// TCP framing for ETC Eos OSC connections:
// - OSC 1.1 SLIP (RFC 1055, Eos default on TCP port 3032)
// - OSC 1.0 4-byte big-endian int32 length-prefixed (Eos legacy TCP option on port 3032)
//
// Both decoders enforce a hard upper bound on frame size so a malformed stream or
// mispointed port cannot grow memory without limit.

export const MAX_OSC_FRAME_BYTES = 256 * 1024

const SLIP_END = 0xc0
const SLIP_ESC = 0xdb
const SLIP_ESC_END = 0xdc
const SLIP_ESC_ESC = 0xdd

/** Encodes one OSC packet using SLIP framing (leading and trailing END bytes per ETC Eos). */
export function encodeSlip(packet: Buffer): Buffer {
  const bytes: number[] = [SLIP_END]
  for (let i = 0; i < packet.length; i++) {
    const b = packet[i]
    if (b === SLIP_END) {
      bytes.push(SLIP_ESC, SLIP_ESC_END)
    } else if (b === SLIP_ESC) {
      bytes.push(SLIP_ESC, SLIP_ESC_ESC)
    } else {
      bytes.push(b)
    }
  }
  bytes.push(SLIP_END)
  return Buffer.from(bytes)
}

/** Streaming SLIP frame decoder. Drops oversized frames and recovers at the next END byte. */
export class SlipDecoder {
  private buffer: number[] = []
  private escaped = false
  private overflowing = false

  push(chunk: Buffer): Buffer[] {
    const frames: Buffer[] = []
    for (let i = 0; i < chunk.length; i++) {
      const b = chunk[i]
      if (b === SLIP_END) {
        if (!this.overflowing && this.buffer.length > 0) {
          frames.push(Buffer.from(this.buffer))
        }
        this.buffer = []
        this.escaped = false
        this.overflowing = false
        continue
      }
      if (this.overflowing) continue
      if (this.escaped) {
        this.escaped = false
        if (b === SLIP_ESC_END) this.append(SLIP_END)
        else if (b === SLIP_ESC_ESC) this.append(SLIP_ESC)
        else this.append(b)
        continue
      }
      if (b === SLIP_ESC) {
        this.escaped = true
        continue
      }
      this.append(b)
    }
    return frames
  }

  reset(): void {
    this.buffer = []
    this.escaped = false
    this.overflowing = false
  }

  private append(byte: number): void {
    if (this.buffer.length >= MAX_OSC_FRAME_BYTES) {
      this.buffer = []
      this.overflowing = true
      return
    }
    this.buffer.push(byte)
  }
}

/** Encodes one OSC packet using OSC 1.0 TCP 4-byte big-endian length prefixing. */
export function encodeLengthPrefixed(packet: Buffer): Buffer {
  const header = Buffer.alloc(4)
  header.writeInt32BE(packet.length, 0)
  return Buffer.concat([header, packet])
}

/** Streaming OSC 1.0 length-prefixed decoder. Throws if a frame declares an invalid size. */
export class LengthPrefixDecoder {
  private pending: Buffer = Buffer.alloc(0)

  push(chunk: Buffer): Buffer[] {
    if (chunk.length === 0) return []
    this.pending = this.pending.length === 0 ? chunk : Buffer.concat([this.pending, chunk])
    const frames: Buffer[] = []
    while (this.pending.length >= 4) {
      const size = this.pending.readInt32BE(0)
      if (size <= 0 || size > MAX_OSC_FRAME_BYTES) {
        this.pending = Buffer.alloc(0)
        throw new Error(`invalid OSC frame size (${size} bytes)`)
      }
      if (this.pending.length < 4 + size) break
      frames.push(Buffer.from(this.pending.subarray(4, 4 + size)))
      this.pending = this.pending.subarray(4 + size)
    }
    return frames
  }

  reset(): void {
    this.pending = Buffer.alloc(0)
  }
}
