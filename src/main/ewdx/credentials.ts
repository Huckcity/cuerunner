import { readFileSync } from 'node:fs'
import { rm, writeFile } from 'node:fs/promises'
import { replaceFile } from '../replaceFile'
import { basename, dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'

/**
 * What this machine knows about the receivers it has been told about: the password a
 * receiver was given in WSM, and the certificate it was first seen presenting.
 *
 * It is a file of its own in the user-data folder, never the workspace, for the same reason
 * the redundancy pair's settings are: the showfile is emailed, copied to the second machine
 * and kept in version control, and a receiver's password has no business travelling with
 * it. Entries are keyed by the telemetry source's id, so the show says *which* receiver
 * and the machine says *how to get in*.
 */
export interface SourceCredentials {
  password: string
  /** SHA-256 fingerprint of the certificate trusted for this receiver, once one has been seen. */
  fingerprint?: string
  /**
   * The serial the receiver gave the first time it was reached. An address is where a receiver is
   * today and a serial is which one it is: with both, a receiver whose lease changed can be found
   * again, and a different one that took its old address is not mistaken for it.
   */
  serial?: string
  /**
   * Where the receiver was found after it left the address the show names, and which address that
   * was. It applies only while the show still names that address: an operator who types a new
   * one has said where it is, and a stale memory must not overrule them.
   */
  moved?: { from: string; to: string }
}

/**
 * Turns a password into what is written to disk and back. Electron's `safeStorage` in the app,
 * through its asynchronous half: the synchronous one is deprecated in Electron 45 and gone in 46.
 */
export interface Cipher {
  /** Whether a password written now is protected by this computer's keychain. */
  available(): Promise<boolean>
  encrypt(text: string): Promise<string>
  /**
   * `stale` when the keychain would now write it differently (its key was rotated, or a better one
   * became available), so what is on disk should be written again.
   */
  decrypt(text: string): Promise<{ text: string; stale: boolean }>
}

/**
 * The platform's keychain would not keep a password: it is locked, or there is none to ask.
 * An ordinary state of a machine rather than a bug, so it has a class of its own for the
 * channel to say as a sentence — and the password is not written down in the clear to get
 * round it, which would turn a refusal into a leak.
 */
export class KeychainRefusedError extends Error {
  constructor(reason: string) {
    super(reason)
    this.name = 'KeychainRefusedError'
  }
}

/**
 * What this machine knows about a receiver that is not a secret: which certificate it trusts, which
 * receiver it is and where it was found. Answered at once, because the show asks it as it starts.
 */
export type SourceFacts = Omit<SourceCredentials, 'password'>

export interface EwDxCredentials {
  /**
   * What is known about a receiver this machine has been given a password for, or undefined if it
   * has been given none. Never the password, which is read from the keychain only when it is needed.
   */
  facts(sourceId: string): SourceFacts | undefined
  /**
   * The password, read from the keychain when asked. Undefined when none is held, and when the one
   * that is cannot be read here — written by another user or another machine's keychain — which is
   * the same as nobody having set it on this one.
   */
  password(sourceId: string): Promise<string | undefined>
  setPassword(sourceId: string, password: string): Promise<void>
  /** Trust this certificate for this receiver, replacing whichever was trusted before. */
  pin(sourceId: string, fingerprint: string): Promise<void>
  /** Learn what is true of a receiver: its serial, and where it was found. Never the password. */
  remember(sourceId: string, facts: { serial?: string; moved?: { from: string; to: string } | null }): Promise<void>
  /**
   * Forget the receiver this machine thinks is at the address: its certificate, its serial and
   * where it moved. The next connection trusts whatever is there, which is what "I replaced it" means.
   */
  unpin(sourceId: string): Promise<void>
  forget(sourceId: string): Promise<void>
  /** False when the platform has nowhere safe to put a password and it is on disk as written. */
  encrypted(): Promise<boolean>
}

export interface EwDxCredentialsOptions {
  filePath: string
  cipher: Cipher
  /** Test seam for a file that is not there or not readable. */
  readFile?: (path: string) => string
}

interface StoredEntry {
  password: string
  /** Whether `password` went through the cipher. Recorded per entry: the platform can change. */
  encrypted: boolean
  fingerprint?: string
  serial?: string
  moved?: { from: string; to: string }
}

interface StoredFile {
  version: 1
  sources: Record<string, StoredEntry>
}

function isMoved(value: unknown): value is { from: string; to: string } {
  if (typeof value !== 'object' || value === null) return false
  const moved = value as Record<string, unknown>
  return typeof moved.from === 'string' && typeof moved.to === 'string'
}

function isEntry(value: unknown): value is StoredEntry {
  if (typeof value !== 'object' || value === null) return false
  const entry = value as Record<string, unknown>
  return (
    typeof entry.password === 'string' &&
    typeof entry.encrypted === 'boolean' &&
    (entry.fingerprint === undefined || typeof entry.fingerprint === 'string') &&
    (entry.serial === undefined || typeof entry.serial === 'string') &&
    (entry.moved === undefined || isMoved(entry.moved))
  )
}

export function createEwDxCredentials(options: EwDxCredentialsOptions): EwDxCredentials {
  const read = options.readFile ?? ((path: string) => readFileSync(path, 'utf8'))

  const sources = ((): Map<string, StoredEntry> => {
    const entries = new Map<string, StoredEntry>()
    try {
      const parsed: unknown = JSON.parse(read(options.filePath))
      const carried = (parsed as { sources?: unknown } | null)?.sources
      if (typeof carried !== 'object' || carried === null) return entries
      for (const [id, entry] of Object.entries(carried)) if (isEntry(entry)) entries.set(id, entry)
    } catch {
      // Missing, unreadable or corrupt: a show must still open. No receiver has a
      // password yet, which the source says out loud rather than the app failing to start.
    }
    return entries
  })()

  // Writes go one at a time, in order: two pins arriving together must not leave the
  // older one on disk.
  let writing: Promise<void> = Promise.resolve()
  const persist = (): Promise<void> => {
    const file: StoredFile = { version: 1, sources: Object.fromEntries(sources) }
    const next = writing.then(() => writePrivately(options.filePath, JSON.stringify(file, null, 2)))
    writing = next.catch(() => undefined)
    return next
  }

  // A password the keychain would now write differently is written again, the way it would be
  // written today. Best effort, like a pin: the old form still reads, so a write that fails is
  // the next read's to try again. An entry that changed while the keychain was asked is left be.
  const reseal = async (sourceId: string, read: StoredEntry, password: string): Promise<void> => {
    try {
      const sealed = await options.cipher.encrypt(password)
      if (sources.get(sourceId) !== read) return
      sources.set(sourceId, { ...read, password: sealed, encrypted: true })
      await persist()
    } catch {
      // Nothing is lost: what is on disk still decrypts.
    }
  }

  return {
    facts(sourceId) {
      const entry = sources.get(sourceId)
      if (!entry) return undefined
      return {
        ...(entry.fingerprint === undefined ? {} : { fingerprint: entry.fingerprint }),
        ...(entry.serial === undefined ? {} : { serial: entry.serial }),
        ...(entry.moved === undefined ? {} : { moved: entry.moved })
      }
    },

    async password(sourceId) {
      const entry = sources.get(sourceId)
      if (!entry) return undefined
      if (!entry.encrypted) return entry.password
      let read: { text: string; stale: boolean }
      try {
        read = await options.cipher.decrypt(entry.password)
      } catch {
        // Written by another user or another machine's keychain: it is not readable
        // here, and a password that cannot be read is a password nobody has set.
        return undefined
      }
      if (read.stale) void reseal(sourceId, entry, read.text)
      return read.text
    },

    async setPassword(sourceId, password) {
      const encrypted = await options.cipher.available()
      let stored = password
      if (encrypted) {
        try {
          stored = await options.cipher.encrypt(password)
        } catch (error) {
          // Nothing has been changed yet: the old password, if there was one, still stands.
          throw new KeychainRefusedError(error instanceof Error ? error.message : String(error))
        }
      }
      const previous = sources.get(sourceId)
      sources.set(sourceId, {
        password: stored,
        encrypted,
        // A new password may belong to a replaced receiver, but the pin is about the
        // certificate and not the password; changing one does not forget the other. The same is
        // true of which receiver it is and where it was found.
        ...(previous?.fingerprint === undefined ? {} : { fingerprint: previous.fingerprint }),
        ...(previous?.serial === undefined ? {} : { serial: previous.serial }),
        ...(previous?.moved === undefined ? {} : { moved: previous.moved })
      })
      await persist()
    },

    async pin(sourceId, fingerprint) {
      const entry = sources.get(sourceId)
      // A certificate with no password is not a receiver this machine has been given.
      if (!entry) return
      sources.set(sourceId, { ...entry, fingerprint })
      await persist()
    },

    async remember(sourceId, facts) {
      const entry = sources.get(sourceId)
      // Facts about a receiver this machine has no password for would be facts about nothing.
      if (!entry) return
      const next: StoredEntry = { ...entry }
      if (facts.serial !== undefined) next.serial = facts.serial
      if (facts.moved === null) delete next.moved
      else if (facts.moved !== undefined) next.moved = facts.moved
      if (JSON.stringify(next) === JSON.stringify(entry)) return
      sources.set(sourceId, next)
      await persist()
    },

    async unpin(sourceId) {
      const entry = sources.get(sourceId)
      if (!entry || (entry.fingerprint === undefined && entry.serial === undefined && entry.moved === undefined)) return
      const { fingerprint: _certificate, serial: _which, moved: _where, ...rest } = entry
      sources.set(sourceId, rest)
      await persist()
    },

    async forget(sourceId) {
      if (sources.delete(sourceId)) await persist()
    },

    encrypted: () => options.cipher.available()
  }
}

/**
 * Owner-only, and no backup copy: the atomic write the workspace uses keeps the previous
 * version beside the file, which for a file of passwords is exactly the copy nobody meant to leave.
 */
async function writePrivately(filePath: string, contents: string): Promise<void> {
  const temp = join(dirname(filePath), `.${basename(filePath)}.${randomUUID()}.tmp`)
  await writeFile(temp, contents, { encoding: 'utf-8', mode: 0o600 })
  try {
    await replaceFile(temp, filePath)
  } catch (error) {
    await rm(temp, { force: true })
    throw error
  }
}
