// The credentials file is where a receiver's password lives, so it is held to the things
// that matter about one: the password is not on disk as written when the platform can
// protect it, nothing is left beside it, and a bad file does not stop a show opening.
import { afterEach, beforeEach, describe, it, expect } from 'vitest'
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { KeychainRefusedError, createEwDxCredentials } from './credentials'
import type { Cipher, EwDxCredentials, SourceCredentials } from './credentials'

const reverse = (text: string): string => [...text].reverse().join('')
const protectedCipher: Cipher = {
  available: async () => true,
  encrypt: async text => `enc:${reverse(text)}`,
  decrypt: async text => {
    if (!text.startsWith('enc:')) throw new Error('not ours')
    return { text: reverse(text.slice(4)), stale: false }
  }
}
const bareCipher: Cipher = {
  available: async () => false,
  encrypt: async text => text,
  decrypt: async text => ({ text, stale: false })
}

/** Everything the store holds for a receiver, the password read through the keychain. */
async function held(store: EwDxCredentials, sourceId: string): Promise<SourceCredentials | undefined> {
  const facts = store.facts(sourceId)
  const password = await store.password(sourceId)
  return facts === undefined || password === undefined ? undefined : { password, ...facts }
}

let dir = ''
let file = ''

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ewdx-credentials-'))
  file = join(dir, 'ew-dx.json')
})
afterEach(() => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }))

describe('createEwDxCredentials', () => {
  it('keeps a password across a restart and does not write it as typed', async () => {
    const first = createEwDxCredentials({ filePath: file, cipher: protectedCipher })
    await first.setPassword('rack-a', 'Hunter2!')
    expect(await readFile(file, 'utf8')).not.toContain('Hunter2!')

    const second = createEwDxCredentials({ filePath: file, cipher: protectedCipher })
    expect((await held(second, 'rack-a'))).toEqual({ password: 'Hunter2!' })
  })

  it('says so when the platform cannot protect the password', async () => {
    const store = createEwDxCredentials({ filePath: file, cipher: bareCipher })
    expect(await store.encrypted()).toBe(false)
    await store.setPassword('rack-a', 'Hunter2!')
    expect((await held(createEwDxCredentials({ filePath: file, cipher: bareCipher }), 'rack-a'))?.password).toBe('Hunter2!')
  })

  it('is readable by its owner alone and leaves no copy of an older version beside it', async () => {
    const store = createEwDxCredentials({ filePath: file, cipher: protectedCipher })
    await store.setPassword('rack-a', 'first')
    await store.setPassword('rack-a', 'second')
    if (process.platform !== 'win32') expect((await stat(file)).mode & 0o077).toBe(0)
    expect(await readdir(dir)).toEqual(['ew-dx.json'])
  })

  it('refuses, and writes nothing, when the keychain will not keep the password', async () => {
    const locked: Cipher = {
      available: async () => true,
      encrypt: async () => {
        throw new Error('the keychain is locked')
      },
      decrypt: async text => ({ text, stale: false })
    }
    const store = createEwDxCredentials({ filePath: file, cipher: protectedCipher })
    await store.setPassword('rack-a', 'old')
    const stricter = createEwDxCredentials({ filePath: file, cipher: { ...locked, decrypt: protectedCipher.decrypt } })

    await expect(stricter.setPassword('rack-a', 'new')).rejects.toBeInstanceOf(KeychainRefusedError)
    // The old password stands, and the new one is nowhere on disk.
    expect((await held(stricter, 'rack-a'))?.password).toBe('old')
    expect(await readFile(file, 'utf8')).not.toContain('new')
  })

  it('pins a certificate for a receiver it has a password for, and keeps the pin through a new password', async () => {
    const store = createEwDxCredentials({ filePath: file, cipher: protectedCipher })
    await store.setPassword('rack-a', 'one')
    await store.pin('rack-a', 'AA:BB')
    await store.setPassword('rack-a', 'two')
    expect((await held(store, 'rack-a'))).toEqual({ password: 'two', fingerprint: 'AA:BB' })
  })

  it('remembers which receiver it is and where it was found, across a restart', async () => {
    const first = createEwDxCredentials({ filePath: file, cipher: protectedCipher })
    await first.setPassword('rack-a', 'one')
    await first.remember('rack-a', { serial: '5364000906', moved: { from: '192.168.0.194', to: '192.168.0.210' } })

    expect((await held(createEwDxCredentials({ filePath: file, cipher: protectedCipher }), 'rack-a'))).toEqual({
      password: 'one',
      serial: '5364000906',
      moved: { from: '192.168.0.194', to: '192.168.0.210' }
    })
  })

  it('keeps what it knows of the receiver through a new password, and drops a move when told it is home', async () => {
    const store = createEwDxCredentials({ filePath: file, cipher: protectedCipher })
    await store.setPassword('rack-a', 'one')
    await store.remember('rack-a', { serial: '5364000906', moved: { from: 'a', to: 'b' } })
    await store.setPassword('rack-a', 'two')
    expect((await held(store, 'rack-a'))).toMatchObject({ password: 'two', serial: '5364000906', moved: { from: 'a', to: 'b' } })

    await store.remember('rack-a', { moved: null })
    expect((await held(store, 'rack-a'))?.moved).toBeUndefined()
    expect((await held(store, 'rack-a'))?.serial).toBe('5364000906')
  })

  it('does not write when it is told what it already knows', async () => {
    const store = createEwDxCredentials({ filePath: file, cipher: protectedCipher })
    await store.setPassword('rack-a', 'one')
    await store.remember('rack-a', { serial: '5364000906' })
    const before = (await stat(file)).mtimeMs

    await new Promise(resolve => setTimeout(resolve, 15))
    await store.remember('rack-a', { serial: '5364000906' })
    expect((await stat(file)).mtimeMs).toBe(before)
  })

  it('does not invent a receiver for facts about one it has no password for', async () => {
    const store = createEwDxCredentials({ filePath: file, cipher: protectedCipher })
    await store.remember('rack-a', { serial: '5364000906' })
    expect((await held(store, 'rack-a'))).toBeUndefined()
  })

  it('forgets the certificate, the serial and the move together: that is what "I replaced it" means', async () => {
    const store = createEwDxCredentials({ filePath: file, cipher: protectedCipher })
    await store.setPassword('rack-a', 'one')
    await store.pin('rack-a', 'AA:BB')
    await store.remember('rack-a', { serial: '5364000906', moved: { from: 'a', to: 'b' } })

    await store.unpin('rack-a')

    expect((await held(store, 'rack-a'))).toEqual({ password: 'one' })
  })

  it('reads a file from before it knew serials, and treats a bad serial as no entry', async () => {
    await writeFile(file, JSON.stringify({ version: 1, sources: { old: { password: 'p', encrypted: false, fingerprint: 'AA' } } }))
    expect((await held(createEwDxCredentials({ filePath: file, cipher: bareCipher }), 'old'))).toEqual({ password: 'p', fingerprint: 'AA' })

    await writeFile(file, JSON.stringify({ version: 1, sources: { bad: { password: 'p', encrypted: false, serial: 5 } } }))
    expect((await held(createEwDxCredentials({ filePath: file, cipher: bareCipher }), 'bad'))).toBeUndefined()
  })

  it('forgets a pin on request, and a receiver entirely', async () => {
    const store = createEwDxCredentials({ filePath: file, cipher: protectedCipher })
    await store.setPassword('rack-a', 'one')
    await store.pin('rack-a', 'AA:BB')
    await store.unpin('rack-a')
    expect((await held(store, 'rack-a'))).toEqual({ password: 'one' })
    await store.forget('rack-a')
    expect((await held(store, 'rack-a'))).toBeUndefined()
  })

  it('does not invent an entry for a certificate with no password', async () => {
    const store = createEwDxCredentials({ filePath: file, cipher: protectedCipher })
    await store.pin('rack-a', 'AA:BB')
    expect((await held(store, 'rack-a'))).toBeUndefined()
  })

  it('treats a password it cannot decrypt as no password, and still knows one was given', async () => {
    await writeFile(file, JSON.stringify({ version: 1, sources: { 'rack-a': { password: 'garbage', encrypted: true, serial: '5364000906' } } }))
    const store = createEwDxCredentials({ filePath: file, cipher: protectedCipher })
    expect(await store.password('rack-a')).toBeUndefined()
    // The source is still one this machine was given, so it is asked of the keychain when it
    // connects and refuses by name, rather than waiting for a password nobody knows is missing.
    expect(store.facts('rack-a')).toEqual({ serial: '5364000906' })
  })

  it('answers what it knows of a receiver without asking the keychain', async () => {
    let asked = 0
    const counting: Cipher = { ...protectedCipher, decrypt: text => { asked += 1; return protectedCipher.decrypt(text) } }
    const store = createEwDxCredentials({ filePath: file, cipher: counting })
    await store.setPassword('rack-a', 'one')
    await store.remember('rack-a', { serial: '5364000906' })

    expect(store.facts('rack-a')).toEqual({ serial: '5364000906' })
    expect(store.facts('rack-b')).toBeUndefined()
    expect(asked).toBe(0)
    expect(await store.password('rack-a')).toBe('one')
    expect(asked).toBe(1)
  })

  it('writes a password again when the keychain would now write it differently', async () => {
    // The keychain's key was rotated: what it wrote before still reads, and says it is stale.
    const rotated: Cipher = {
      available: async () => true,
      encrypt: async text => `new:${reverse(text)}`,
      decrypt: async text => {
        if (text.startsWith('new:')) return { text: reverse(text.slice(4)), stale: false }
        const old = await protectedCipher.decrypt(text)
        return { ...old, stale: true }
      }
    }
    await createEwDxCredentials({ filePath: file, cipher: protectedCipher }).setPassword('rack-a', 'Hunter2!')
    const store = createEwDxCredentials({ filePath: file, cipher: rotated })
    await store.pin('rack-a', 'AA:BB')

    expect(await store.password('rack-a')).toBe('Hunter2!')
    await expect.poll(async () => readFile(file, 'utf8')).toContain('new:')
    const reread = createEwDxCredentials({ filePath: file, cipher: rotated })
    expect(await held(reread, 'rack-a')).toEqual({ password: 'Hunter2!', fingerprint: 'AA:BB' })
    expect(await readFile(file, 'utf8')).not.toContain('Hunter2!')
  })

  it('does not write an old password back over one set while the keychain was being asked', async () => {
    let release: (() => void) | undefined
    const slow: Cipher = {
      ...protectedCipher,
      decrypt: async text => {
        const read = await protectedCipher.decrypt(text)
        await new Promise<void>(resolve => { release = resolve })
        return { ...read, stale: true }
      }
    }
    await createEwDxCredentials({ filePath: file, cipher: protectedCipher }).setPassword('rack-a', 'old')
    const store = createEwDxCredentials({ filePath: file, cipher: slow })

    const reading = store.password('rack-a')
    await expect.poll(() => release !== undefined).toBe(true)
    await store.setPassword('rack-a', 'new')
    release!()
    expect(await reading).toBe('old')

    // The re-seal of the old one found the entry changed under it and left it alone.
    await new Promise(resolve => setTimeout(resolve, 20))
    const reread = createEwDxCredentials({ filePath: file, cipher: protectedCipher })
    expect(await reread.password('rack-a')).toBe('new')
  })

  it('opens with nothing from a file that is missing, corrupt or not ours', async () => {
    expect((await held(createEwDxCredentials({ filePath: file, cipher: protectedCipher }), 'rack-a'))).toBeUndefined()
    await writeFile(file, '{ not json')
    expect((await held(createEwDxCredentials({ filePath: file, cipher: protectedCipher }), 'rack-a'))).toBeUndefined()
    await writeFile(file, JSON.stringify({ sources: { 'rack-a': { password: 5 } } }))
    expect((await held(createEwDxCredentials({ filePath: file, cipher: protectedCipher }), 'rack-a'))).toBeUndefined()
  })

  it('leaves the last pin on disk when two arrive together', async () => {
    const store = createEwDxCredentials({ filePath: file, cipher: protectedCipher })
    await store.setPassword('rack-a', 'one')
    await Promise.all([store.pin('rack-a', 'FIRST'), store.pin('rack-a', 'SECOND')])
    expect((await held(createEwDxCredentials({ filePath: file, cipher: protectedCipher }), 'rack-a'))?.fingerprint).toBe('SECOND')
  })
})

describe('the keychain the app asks', () => {
  it('is only the asynchronous half of safeStorage, which Electron 46 keeps', async () => {
    // Electron 45 deprecates the synchronous calls and 46 removes them: one left anywhere in main
    // would be an app that cannot open on the next major, found only when it got there.
    const main = join(process.cwd(), 'src', 'main')
    const sync = /\b(?:isEncryptionAvailable|encryptString|decryptString)\s*\(/
    const files = (await readdir(main, { recursive: true }))
      .filter(name => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name))
    expect(files.length).toBeGreaterThan(50)
    const callers: string[] = []
    for (const name of files) if (sync.test(await readFile(join(main, name), 'utf8'))) callers.push(name)
    expect(callers).toEqual([])
  })
})
