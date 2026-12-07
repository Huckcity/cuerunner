// Test-only: imported by SqNativeEngine.test.ts, never by the app.
//
// A lock between processes on one machine, for tests that need a desk's fixed ports where every
// process has the same loopback address (macOS). The token is a listening socket on a port of its
// own: only one process can listen there, and the system takes it back when the holder ends,
// however it ends, so a run that crashed while holding it leaves nothing for anyone to clear.
import { createServer } from 'node:net'
import { setTimeout as wait } from 'node:timers/promises'

export interface HeldPort {
  /** Lets the next waiter in. */
  release(): Promise<void>
}

/**
 * Waits until this process is the one listening on 127.0.0.1:`port`, polling every `pollMs`, and
 * refuses with the port named once `deadlineMs` has passed. Any refusal other than the port being
 * in use is not a wait and is thrown as it is.
 */
export async function holdPort(port: number, deadlineMs: number, pollMs = 100): Promise<HeldPort> {
  const deadline = Date.now() + deadlineMs
  for (;;) {
    const token = createServer()
    const refused = await new Promise<NodeJS.ErrnoException | null>(resolve => {
      token.once('error', resolve)
      token.listen({ port, host: '127.0.0.1', exclusive: true }, () => resolve(null))
    })
    if (refused === null) {
      // The token must not keep a test worker alive on its own.
      token.unref()
      return { release: () => new Promise<void>(resolve => token.close(() => resolve())) }
    }
    if (refused.code !== 'EADDRINUSE') throw refused
    if (Date.now() >= deadline) throw new Error(`another process held 127.0.0.1:${port} for ${deadlineMs / 1000} s`)
    await wait(pollMs)
  }
}
