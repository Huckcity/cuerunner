// The lock SqNativeEngine.test.ts holds on macOS, where every run of it has the same loopback
// address and the desk's ports are fixed: one holder at a time, across processes, and a holder
// that dies lets the next one in without anyone clearing anything.
import { describe, expect, it } from 'vitest'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { setTimeout as wait } from 'node:timers/promises'
import { holdPort } from './portsLock'

/** A port nothing is listening on now, for this case alone. */
async function freePort(): Promise<number> {
  const probe = createServer()
  await new Promise<void>(resolve => probe.listen(0, '127.0.0.1', () => resolve()))
  const address = probe.address()
  await new Promise<void>(resolve => probe.close(() => resolve()))
  if (address === null || typeof address === 'string') throw new Error('no port')
  return address.port
}

/** Whether a plain listen on the port is refused because it is in use. */
async function inUse(port: number): Promise<boolean> {
  const probe = createServer()
  const refused = await new Promise<NodeJS.ErrnoException | null>(resolve => {
    probe.once('error', resolve)
    probe.listen({ port, host: '127.0.0.1', exclusive: true }, () => resolve(null))
  })
  if (refused === null) await new Promise<void>(resolve => probe.close(() => resolve()))
  return refused?.code === 'EADDRINUSE'
}

describe('holdPort', () => {
  it('holds the port until it is released', async () => {
    const port = await freePort()
    const held = await holdPort(port, 1000)
    expect(await inUse(port)).toBe(true)
    await held.release()
    expect(await inUse(port)).toBe(false)
  })

  it('makes a second holder wait for the first, and lets it in when the first lets go', async () => {
    const port = await freePort()
    const first = await holdPort(port, 1000)
    let second: Awaited<ReturnType<typeof holdPort>> | undefined
    const waiting = holdPort(port, 10_000, 20).then(held => (second = held))
    await wait(300)
    expect(second).toBeUndefined()
    await first.release()
    await waiting
    expect(second).toBeDefined()
    await second?.release()
  })

  it('waits on another process, and goes in when that process is killed while holding it', async () => {
    const port = await freePort()
    const holder = spawn(
      process.execPath,
      ['-e', `require('node:net').createServer().listen(${port}, '127.0.0.1', () => console.log('holding'))`],
      { stdio: ['ignore', 'pipe', 'inherit'] }
    )
    try {
      await new Promise<void>((resolve, reject) => {
        holder.stdout.once('data', () => resolve())
        holder.once('exit', code => reject(new Error(`the holder exited first (${code})`)))
      })
      let ours: Awaited<ReturnType<typeof holdPort>> | undefined
      const waiting = holdPort(port, 10_000, 20).then(held => (ours = held))
      await wait(300)
      expect(ours).toBeUndefined()
      // The way a crashed run ends: no release, no cleanup, the process simply gone.
      holder.kill('SIGKILL')
      await waiting
      expect(ours).toBeDefined()
      await ours?.release()
    } finally {
      if (holder.exitCode === null && holder.signalCode === null) holder.kill('SIGKILL')
    }
  })

  it('refuses with the port named once its deadline has passed', async () => {
    const port = await freePort()
    const held = await holdPort(port, 1000)
    try {
      await expect(holdPort(port, 200, 20)).rejects.toThrow(`another process held 127.0.0.1:${port} for 0.2 s`)
    } finally {
      await held.release()
    }
  })
})
