// On Windows a rename over a file someone else has open for a moment (Defender scanning the save
// it just saw, the indexer) is refused with EPERM or EBUSY until they let go. The NUC's unit lane
// met it in a show-file save (Slipway, 6 Dec 2026: `EPERM: operation not permitted, rename
// '.Hamlet.cuerunner.<uuid>.tmp' -> 'Hamlet.cuerunner'`). An operator meets it as a Ctrl+S that
// fails. Both atomic writers wait it out the way src/main/replaceFile.ts does, and still say so
// when it never lets go. The refusal is simulated here so the case runs on every platform.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

const held = vi.hoisted(() => ({ refusals: 0, attempts: 0 }))

async function holdingFs(importOriginal: () => Promise<typeof import('fs/promises')>) {
  const actual = await importOriginal()
  const rename = async (from: string, to: string): Promise<void> => {
    held.attempts += 1
    if (held.refusals > 0) {
      held.refusals -= 1
      throw Object.assign(new Error(`EPERM: operation not permitted, rename '${from}' -> '${to}'`), { code: 'EPERM' })
    }
    return actual.rename(from, to)
  }
  return { ...actual, rename, default: { ...actual, rename } }
}
vi.mock('fs/promises', importOriginal => holdingFs(importOriginal as () => Promise<typeof import('fs/promises')>))
vi.mock('node:fs/promises', importOriginal => holdingFs(importOriginal as () => Promise<typeof import('fs/promises')>))

vi.mock('electron', async () => {
  const { mkdtempSync } = await import('fs')
  const { tmpdir } = await import('os')
  const { join } = await import('path')
  const userData = mkdtempSync(join(tmpdir(), 'cuerunner-userdata-'))
  return { app: { getPath: () => userData }, dialog: {}, BrowserWindow: {} }
})

const { writeFileAtomically } = await import('./recovery')
const { readZip, writeZip } = await import('./zip')

beforeEach(() => {
  held.refusals = 0
  held.attempts = 0
})

describe('a save over a file someone briefly holds', () => {
  it('lands once they let go, with nothing left beside it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cuerunner-held-'))
    const show = join(dir, 'Hamlet.cuerunner')
    writeFileSync(show, 'before')
    held.refusals = 2
    await writeFileAtomically(show, 'after')
    expect(readFileSync(show, 'utf-8')).toBe('after')
    expect(held.attempts).toBe(3)
    expect(readdirSync(dir).sort()).toEqual(['Hamlet.cuerunner', 'Hamlet.cuerunner.bak'])
  })

  it('still fails, and says why, when they never let go, leaving the previous file as it was', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cuerunner-held-'))
    const show = join(dir, 'Hamlet.cuerunner')
    writeFileSync(show, 'before')
    held.refusals = 1000
    await expect(writeFileAtomically(show, 'after')).rejects.toMatchObject({ code: 'EPERM' })
    expect(readFileSync(show, 'utf-8')).toBe('before')
    expect(readdirSync(dir).sort()).toEqual(['Hamlet.cuerunner', 'Hamlet.cuerunner.bak'])
  })
})

describe('a bundle exported over one someone briefly holds', () => {
  it('lands once they let go, with no temp left beside it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cuerunner-held-'))
    const bundle = join(dir, 'Hamlet.zip')
    writeFileSync(bundle, 'an older export')
    held.refusals = 2
    await writeZip(bundle, [{ name: 'show.cuerunner', data: Buffer.from('cues') }])
    expect(held.attempts).toBe(3)
    expect(existsSync(`${bundle}.tmp`)).toBe(false)
    expect((await readZip(bundle)).map(entry => entry.name)).toEqual(['show.cuerunner'])
  })
})
