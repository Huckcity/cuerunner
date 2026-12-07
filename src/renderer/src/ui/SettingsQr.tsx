import { useMemo } from 'react'

// An address as a square to scan, so a tablet's camera can open it without anyone typing.
// A QR code, drawn here: byte mode, error correction M, versions 1 to 6, which is every
// address this app hands out. A longer text gets no square and is read from the line above.

/** Per version: data bytes per block, blocks, correction bytes per block (level M). */
const VERSIONS: ReadonlyArray<readonly [number, number, number]> = [[16, 1, 10], [28, 1, 16], [44, 1, 26], [32, 2, 18], [43, 2, 24], [27, 4, 16]]

const EXP = new Uint8Array(512)
const LOG = new Uint8Array(256)
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x
  LOG[x] = i
  x <<= 1
  if (x & 0x100) x ^= 0x11d
}
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]
const mul = (a: number, b: number): number => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]])

/** The Reed-Solomon bytes that follow a block. */
function correction(data: readonly number[], count: number): number[] {
  let gen = [1]
  for (let i = 0; i < count; i++) {
    const next = new Array<number>(gen.length + 1).fill(0)
    gen.forEach((term, j) => { next[j] ^= term; next[j + 1] ^= mul(term, EXP[i]) })
    gen = next
  }
  const rest = new Array<number>(count).fill(0)
  for (const byte of data) {
    const factor = byte ^ rest[0]
    rest.shift()
    rest.push(0)
    for (let j = 0; j < count; j++) rest[j] ^= mul(gen[j + 1], factor)
  }
  return rest
}

/** The bytes a text is drawn from, data then correction, or null when it does not fit. */
function codewords(text: string): { version: number; bytes: number[] } | null {
  const raw = Array.from(new TextEncoder().encode(text))
  const version = VERSIONS.findIndex(([perBlock, blocks]) => raw.length <= perBlock * blocks - 2) + 1
  if (version === 0) return null
  const [perBlock, blocks, extra] = VERSIONS[version - 1]
  const bits: number[] = []
  const put = (value: number, length: number): void => { for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1) }
  put(0b0100, 4)
  put(raw.length, 8)
  raw.forEach(byte => put(byte, 8))
  const room = perBlock * blocks * 8
  put(0, Math.min(4, room - bits.length))
  while (bits.length % 8 !== 0) bits.push(0)
  for (let pad = 0xec; bits.length < room; pad ^= 0xec ^ 0x11) put(pad, 8)
  const data: number[] = []
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((byte, bit) => (byte << 1) | bit, 0))
  const parts = Array.from({ length: blocks }, (_, block) => data.slice(block * perBlock, (block + 1) * perBlock))
  const checks = parts.map(part => correction(part, extra))
  const bytes: number[] = []
  for (let i = 0; i < perBlock; i++) parts.forEach(part => bytes.push(part[i]))
  for (let i = 0; i < extra; i++) checks.forEach(check => bytes.push(check[i]))
  return { version, bytes }
}

const MASKS: ReadonlyArray<(x: number, y: number) => boolean> = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  x => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0
]

/** How hard a square is to read: runs, blocks, shapes like the corners, and imbalance. */
function penalty(grid: boolean[][]): number {
  const size = grid.length
  let score = 0
  let dark = 0
  const lines: string[] = []
  for (let a = 0; a < size; a++) {
    let row = ''
    let column = ''
    for (let b = 0; b < size; b++) {
      row += grid[a][b] ? '1' : '0'
      column += grid[b][a] ? '1' : '0'
      if (grid[a][b]) dark++
      if (a > 0 && b > 0 && grid[a][b] === grid[a - 1][b] && grid[a][b] === grid[a][b - 1] && grid[a][b] === grid[a - 1][b - 1]) score += 3
    }
    lines.push(row, column)
  }
  for (const line of lines) {
    for (const run of line.match(/0{5,}|1{5,}/g) ?? []) score += run.length - 2
    score += 40 * ((line.match(/(?=10111010000)/g) ?? []).length + (line.match(/(?=00001011101)/g) ?? []).length)
  }
  return score + 10 * Math.floor(Math.abs((dark * 20) / (size * size) - 10))
}

/**
 * The square for a text: rows of dark and light, or null when the text is too long. The mask
 * is the one that reads most easily unless one is asked for.
 */
export function qrGrid(text: string, asked?: number): boolean[][] | null {
  const words = codewords(text)
  if (words === null) return null
  const size = 17 + 4 * words.version
  const grid = Array.from({ length: size }, () => new Array<boolean>(size).fill(false))
  const fixed = Array.from({ length: size }, () => new Array<boolean>(size).fill(false))
  const set = (x: number, y: number, dark: boolean): void => {
    if (x < 0 || y < 0 || x >= size || y >= size) return
    grid[y][x] = dark
    fixed[y][x] = true
  }
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0) }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const far = Math.max(Math.abs(dx), Math.abs(dy))
      set(cx + dx, cy + dy, far !== 2 && far !== 4)
    }
  }
  if (words.version > 1) {
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(size - 7 + dx, size - 7 + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1)
  }
  const format = (mask: number): void => {
    let rest = mask
    for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537)
    const bits = ((mask << 10) | rest) ^ 0x5412
    const bit = (i: number): boolean => ((bits >>> i) & 1) === 1
    for (let i = 0; i <= 5; i++) set(8, i, bit(i))
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8))
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i))
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i))
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i))
    set(8, size - 8, true)
  }
  format(0)
  let at = 0
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let step = 0; step < size; step++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j
        const y = ((right + 1) & 2) === 0 ? size - 1 - step : step
        if (fixed[y][x] || at >= words.bytes.length * 8) continue
        grid[y][x] = ((words.bytes[at >>> 3] >>> (7 - (at & 7))) & 1) === 1
        at++
      }
    }
  }
  const flip = (mask: number): void => {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y][x] && MASKS[mask](x, y)) grid[y][x] = !grid[y][x]
  }
  let best = 0
  let least = Infinity
  for (let mask = asked ?? 0; mask < (asked === undefined ? 8 : asked + 1); mask++) {
    flip(mask)
    format(mask)
    const score = penalty(grid)
    if (score < least) { least = score; best = mask }
    flip(mask)
  }
  flip(best)
  format(best)
  return grid
}

/** The square, dark on white in either room: a camera reads it that way. */
export function Qr({ text, label }: { text: string; label: string }) {
  const path = useMemo(() => {
    const grid = qrGrid(text)
    if (grid === null) return null
    const marks: string[] = []
    grid.forEach((row, y) => row.forEach((dark, x) => { if (dark) marks.push(`M${x + 4} ${y + 4}h1v1h-1z`) }))
    return { d: marks.join(''), size: grid.length + 8 }
  }, [text])
  if (path === null) return null
  return (
    <svg className="rd-st-qr" viewBox={`0 0 ${path.size} ${path.size}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={path.size} height={path.size} fill="#fff" />
      <path d={path.d} fill="#000" />
    </svg>
  )
}
