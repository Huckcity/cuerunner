// The square a tablet's camera scans to open the tablet view. Nothing here can hold a phone
// up to it, so the test is a reader written from the QR standard, separately from the code
// that draws: it finds the format beside the corners, takes the mask off, walks the square
// the way a scanner does, checks every block against its Reed-Solomon bytes with no error to
// correct, and reads the text back. A square that passes is one a camera reads.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Qr, qrGrid } from './SettingsQr'

// ── A reader ────────────────────────────────────────────────────────────────

/** GF(256) over x⁸+x⁴+x³+x²+1, the field the standard's error correction is worked in. */
const POWER: number[] = []
const LOG: number[] = new Array<number>(256).fill(0)
for (let i = 0, x = 1; i < 255; i++) {
  POWER[i] = x
  LOG[x] = i
  x <<= 1
  if (x > 255) x ^= 0x11d
}
const times = (a: number, b: number): number => (a === 0 || b === 0 ? 0 : POWER[(LOG[a] + LOG[b]) % 255])

/** Level M, versions 1 to 6, from the standard's table: blocks, data bytes and correction bytes in each. */
const BLOCKS: Record<number, [number, number, number]> = { 1: [1, 16, 10], 2: [1, 28, 16], 3: [1, 44, 26], 4: [2, 32, 18], 5: [2, 43, 24], 6: [4, 27, 16] }

/** The eight masks, by row and column as the standard writes them. */
const MASK: Array<(row: number, column: number) => boolean> = [
  (i, j) => (i + j) % 2 === 0,
  i => i % 2 === 0,
  (_i, j) => j % 3 === 0,
  (i, j) => (i + j) % 3 === 0,
  (i, j) => (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0,
  (i, j) => ((i * j) % 2) + ((i * j) % 3) === 0,
  (i, j) => (((i * j) % 2) + ((i * j) % 3)) % 2 === 0,
  (i, j) => (((i + j) % 2) + ((i * j) % 3)) % 2 === 0
]

interface Reading {
  version: number
  /** 0 is level M. */
  level: number
  mask: number
  text: string
  /** Every syndrome of every block: all nought when nothing needs correcting. */
  syndromes: number[]
  /** The bytes after the text and its four-bit end: the standard's filler. */
  filler: number[]
  /** Modules left over after the last byte. */
  spare: number
}

function read(grid: boolean[][]): Reading {
  const size = grid.length
  const version = (size - 17) / 4
  const bit = (x: number, y: number): number => (grid[y][x] ? 1 : 0)
  const word = (cells: Array<[number, number]>): number => cells.reduce((value, [x, y], index) => value | (bit(x, y) << index), 0)
  const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, index) => from + index)

  // The format is written twice: round the top-left corner, and split between the other two.
  const first = word([...range(0, 5).map(i => [8, i] as [number, number]), [8, 7], [8, 8], [7, 8], ...range(9, 14).map(i => [14 - i, 8] as [number, number])])
  const second = word([...range(0, 7).map(i => [size - 1 - i, 8] as [number, number]), ...range(8, 14).map(i => [8, size - 15 + i] as [number, number])])
  if (first !== second) throw new Error('the two copies of the format differ')
  const format = first ^ 0x5412
  let rest = format
  for (let i = 14; i >= 10; i--) if ((rest >>> i) & 1) rest ^= 0x537 << (i - 10)
  if (rest !== 0) throw new Error('the format is not one its own check bits allow')
  const level = format >>> 13
  const mask = (format >>> 10) & 7

  const fixed = (x: number, y: number): boolean =>
    (x <= 8 && y <= 8) || (x >= size - 8 && y <= 8) || (x <= 8 && y >= size - 8) || x === 6 || y === 6 ||
    (version >= 2 && Math.abs(x - (size - 7)) <= 2 && Math.abs(y - (size - 7)) <= 2)

  // Two columns at a time from the right, up then down, stepping over the timing column.
  const bits: number[] = []
  let up = true
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right = 5
    for (let n = 0; n < size; n++) {
      const y = up ? size - 1 - n : n
      for (const x of [right, right - 1]) if (!fixed(x, y)) bits.push(bit(x, y) ^ (MASK[mask](y, x) ? 1 : 0))
    }
    up = !up
  }
  const [count, per, extra] = BLOCKS[version]
  const total = count * (per + extra)
  const bytes = Array.from({ length: total }, (_, index) => bits.slice(index * 8, index * 8 + 8).reduce((byte, b) => (byte << 1) | b, 0))

  // The blocks are dealt out a byte at a time: data first, then correction.
  const blocks = Array.from({ length: count }, () => ({ data: [] as number[], extra: [] as number[] }))
  let at = 0
  for (let i = 0; i < per; i++) for (const block of blocks) block.data.push(bytes[at++])
  for (let i = 0; i < extra; i++) for (const block of blocks) block.extra.push(bytes[at++])
  const syndromes = blocks.flatMap(block => range(0, extra - 1).map(k => [...block.data, ...block.extra].reduce((sum, byte) => times(sum, POWER[k]) ^ byte, 0)))

  const stream = blocks.flatMap(block => block.data).flatMap(byte => range(0, 7).map(i => (byte >>> (7 - i)) & 1))
  let cursor = 0
  const take = (length: number): number => { let value = 0; for (let i = 0; i < length; i++) value = (value << 1) | stream[cursor++]; return value }
  if (take(4) !== 0b0100) throw new Error('not written as bytes')
  const length = take(8)
  const text = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from({ length }, () => take(8)))
  if (take(4) !== 0) throw new Error('the text has no end mark')
  const filler: number[] = []
  while (cursor < stream.length) filler.push(take(8))
  return { version, level, mask, text, syndromes, filler, spare: bits.length - total * 8 }
}

/** An address of exactly so many bytes, as the tablet view hands one out. */
const address = (bytes: number): string => 'http://192.168.1.20:8787/?token=a1b2c3d4&x='.padEnd(bytes, 'k').slice(0, bytes)
const drawn = (text: string, mask?: number): boolean[][] => {
  const grid = qrGrid(text, mask)
  if (grid === null) throw new Error(`no square for ${text.length} letters`)
  return grid
}

// ── The square ──────────────────────────────────────────────────────────────

describe('the square for an address', () => {
  it('reads back as the address, with nothing for a camera to correct, at every size it is drawn', () => {
    // The shortest and the longest text each size holds.
    const sizes: Array<[number, number, number]> = [[1, 1, 14], [2, 15, 26], [3, 27, 42], [4, 43, 62], [5, 63, 84], [6, 85, 106]]
    for (const [version, least, most] of sizes) {
      for (const bytes of [least, most]) {
        const text = address(bytes)
        const reading = read(drawn(text))
        expect(reading.text, `${bytes} bytes`).toBe(text)
        expect(reading.version, `${bytes} bytes`).toBe(version)
        expect(reading.level, 'level M').toBe(0)
        expect(reading.syndromes.every(value => value === 0), `${bytes} bytes: every block agrees with its correction bytes`).toBe(true)
        expect(reading.spare, 'the modules left after the last byte').toBe(version === 1 ? 0 : 7)
      }
    }
  })

  it('reads back whichever of the eight masks is asked for, and says in its format which it is', () => {
    for (const text of [address(14), address(40), address(106)]) {
      for (let mask = 0; mask < 8; mask++) {
        const reading = read(drawn(text, mask))
        expect(reading.mask).toBe(mask)
        expect(reading.text).toBe(text)
        expect(reading.syndromes.every(value => value === 0)).toBe(true)
      }
    }
  })

  it('left to itself, is one of the eight and the same one every time', () => {
    const text = address(40)
    const own = drawn(text)
    expect(own).toEqual(drawn(text, read(own).mask))
    expect(drawn(text)).toEqual(own)
    // The eight are eight different squares: the choice is a real one.
    expect(new Set(Array.from({ length: 8 }, (_, mask) => JSON.stringify(drawn(text, mask)))).size).toBe(8)
  })

  it('reads back letters that are more than a byte each', () => {
    const text = 'Zoë’s café: 9 – 5'
    expect(read(drawn(text)).text).toBe(text)
  })

  it('fills the room after a short text the way the standard does', () => {
    // One letter in a square with sixteen bytes of room: two of header, then EC and 11 in turn.
    expect(read(drawn('a')).filler).toEqual([0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec])
    // A text that fills its square has none.
    expect(read(drawn(address(14))).filler).toEqual([])
  })

  it('has no square for a text too long for the largest it draws, counted in bytes', () => {
    expect(qrGrid(address(106))).not.toBeNull()
    expect(qrGrid(address(107))).toBeNull()
    expect(qrGrid('é'.repeat(53))).not.toBeNull()
    expect(qrGrid('é'.repeat(54))).toBeNull()
    expect(qrGrid('x'.repeat(4000))).toBeNull()
  })

  it('is a square with the three corner marks a camera finds it by, and none in the fourth', () => {
    const MARK = ['1111111', '1000001', '1011101', '1011101', '1011101', '1000001', '1111111']
    for (const bytes of [10, 40, 106]) {
      const grid = drawn(address(bytes))
      const size = grid.length
      expect(grid.every(row => row.length === size)).toBe(true)
      const patch = (x: number, y: number): string[] => Array.from({ length: 7 }, (_, dy) => grid[y + dy].slice(x, x + 7).map(dark => (dark ? '1' : '0')).join(''))
      expect(patch(0, 0)).toEqual(MARK)
      expect(patch(size - 7, 0)).toEqual(MARK)
      expect(patch(0, size - 7)).toEqual(MARK)
      expect(patch(size - 7, size - 7)).not.toEqual(MARK)
      // A light line keeps each mark apart from what is drawn beside it.
      for (let i = 0; i < 8; i++) {
        expect([grid[7][i], grid[i][7], grid[7][size - 1 - i], grid[i][size - 8], grid[size - 8][i], grid[size - 1 - i][7]]).toEqual([false, false, false, false, false, false])
      }
      // The dotted lines between the marks, dark on the even places, and the one module that is always dark.
      for (let i = 8; i < size - 8; i++) expect([grid[6][i], grid[i][6]]).toEqual([i % 2 === 0, i % 2 === 0])
      expect(grid[size - 8][8]).toBe(true)
    }
  })
})

// ── Drawn on the page ───────────────────────────────────────────────────────

describe('the square on the page', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })
  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  it('is a picture with a name, dark on white whatever the room, with clear space round it', () => {
    const text = address(40)
    act(() => { root.render(<Qr text={text} label="The tablet’s address, to scan" />) })
    const svg = container.querySelector('svg')!
    expect(svg.getAttribute('role')).toBe('img')
    expect(svg.getAttribute('aria-label')).toBe('The tablet’s address, to scan')
    const size = drawn(text).length
    // Four modules of white on every side: a camera needs the quiet round the square.
    expect(svg.getAttribute('viewBox')).toBe(`0 0 ${size + 8} ${size + 8}`)
    expect(svg.querySelector('rect')?.getAttribute('fill')).toBe('#fff')
    expect(svg.querySelector('path')?.getAttribute('fill')).toBe('#000')
  })

  it('draws exactly the square’s dark modules, each in its place inside the clear space', () => {
    const text = address(40)
    act(() => { root.render(<Qr text={text} label="Scan" />) })
    const marks = [...container.querySelector('path')!.getAttribute('d')!.matchAll(/M(\d+) (\d+)h1v1h-1z/g)].map(match => `${Number(match[1]) - 4},${Number(match[2]) - 4}`)
    const dark = drawn(text).flatMap((row, y) => row.flatMap((on, x) => (on ? [`${x},${y}`] : [])))
    expect(marks).toEqual(dark)
  })

  it('draws the new address when the address changes', () => {
    act(() => { root.render(<Qr text={address(40)} label="Scan" />) })
    const before = container.querySelector('path')!.getAttribute('d')
    act(() => { root.render(<Qr text={address(39)} label="Scan" />) })
    expect(container.querySelector('path')!.getAttribute('d')).not.toBe(before)
  })

  it('draws nothing for an address too long to be a square: it is read from the line above', () => {
    act(() => { root.render(<Qr text={address(200)} label="Scan" />) })
    expect(container.innerHTML).toBe('')
  })
})
