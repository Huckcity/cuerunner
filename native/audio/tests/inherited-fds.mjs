#!/usr/bin/env node
/**
 * The engine keeps no descriptor it was handed by accident.
 *
 * The app spawns the engine from Electron's main process, and a POSIX child inherits every
 * descriptor its parent had open without close-on-exec. Electron's main has dozens of them,
 * including the sockets of a renderer's IPC channel. While the engine held one of those, a
 * renderer that died was never seen to die, and the app's crash recovery never ran. The engine
 * now closes everything above stdio as it starts (main.cpp, closeInheritedDescriptors).
 *
 * This hands the engine a descriptor beyond stdio, as the app's parent would by accident: an
 * open file as fd 3, and one end of a socket pair as fd 4. Once the engine is listening, it must
 * hold neither, and the other end of the pair must read end-of-file, because no copy of its peer
 * is left open. Linux reads the descriptors from /proc and macOS from lsof.
 *
 * Windows inherits only handles marked inheritable, but libuv starts every child with inheritance
 * on and no list, so the engine got whatever Electron's main had marked at that instant: one end
 * of a renderer's Mojo channel, while Chromium launched it (#53). There the engine closes only
 * Mojo pipes (main.cpp, closeInheritedMojoPipes). This hands it two inherited pipe ends: one named
 * as Chromium names a Mojo channel, whose far end must read end-of-file, and one named otherwise,
 * which must be left alone. And first, as main did, a handle that cannot be asked about: main's
 * stdin, a pipe opened for synchronous I/O with a read in progress, which held the first version
 * of the engine's scan for good, short of the Mojo handle. So the Windows case runs in a child of
 * this script whose stdin is such a pipe, with a worker blocked reading it.
 *
 *   node native/audio/tests/inherited-fds.mjs [--binary path]
 */
import { execFileSync, spawn } from 'node:child_process'
import { closeSync, existsSync, mkdtempSync, openSync, readdirSync, readlinkSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, connect } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const arg = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined)
const binary = arg('--binary') ?? process.env.CUERUNNER_AUDIO_BIN ?? join(repoRoot, 'native', 'audio', 'build', 'cuerunner-audio')
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

if (process.platform === 'win32') process.exit(process.argv.includes('--windows-child') ? await windowsCase() : await windowsParent())

const workDir = mkdtempSync(join(tmpdir(), 'cuerunner-inherited-fds-'))
const marker = join(workDir, 'inherited-marker.txt')
writeFileSync(marker, 'a file the engine was never meant to have\n')
const socketPath = join(workDir, 'engine.sock')

/** A connected socket pair, as two Node sockets, with the raw descriptor of the first end. */
async function socketPair() {
  const pairPath = join(workDir, 'pair.sock')
  const server = createServer()
  const accepted = new Promise((done) => server.once('connection', done))
  await new Promise((done) => server.listen(pairPath, done))
  const near = connect(pairPath)
  await new Promise((done) => near.once('connect', done))
  const far = await accepted
  server.close()
  return { near, far, nearFd: near._handle.fd }
}

/** What the process holds open, by name: /proc on Linux, lsof on macOS. */
function openNames(pid) {
  if (process.platform === 'linux') {
    return readdirSync(`/proc/${pid}/fd`).map((fd) => {
      try {
        return `${fd} ${readlinkSync(`/proc/${pid}/fd/${fd}`)}`
      } catch {
        return `${fd} ?`
      }
    })
  }
  const out = execFileSync('lsof', ['-a', '-p', String(pid), '-d', '3-9999', '-Fn'], { encoding: 'utf8' })
  return out.split('\n').filter((line) => line.startsWith('n')).map((line) => line.slice(1))
}

let failures = 0
const check = (ok, message) => {
  if (ok) console.log(`  ok    ${message}`)
  else {
    console.log(`  FAIL  ${message}`)
    failures += 1
  }
}

const fileFd = openSync(marker, 'r')
const { near, far, nearFd } = await socketPair()
let farEnded = false
far.on('end', () => {
  farEnded = true
})
far.on('error', () => {})
far.resume()

const child = spawn(binary, ['--socket', socketPath, '--backend', 'silent'], {
  stdio: ['ignore', 'pipe', 'pipe', fileFd, nearFd]
})
child.stdout.resume()
child.stderr.resume()

try {
  const deadline = Date.now() + 8000
  while (!existsSync(socketPath)) {
    if (child.exitCode !== null) throw new Error(`the engine exited with ${child.exitCode} before it listened`)
    if (Date.now() > deadline) throw new Error('the engine did not listen within 8 s')
    await sleep(25)
  }
  // Our own copies go, so the only copy of the pair's near end that could be left is the engine's.
  closeSync(fileFd)
  near.destroy()

  const names = openNames(child.pid)
  check(!names.some((name) => name.includes('inherited-marker.txt')), 'the engine holds no copy of the file it was handed as fd 3')

  const endBy = Date.now() + 2000
  while (!farEnded && Date.now() < endBy) await sleep(25)
  check(farEnded, 'the far end of the pair reads end-of-file: no copy of its peer is left open in the engine')
} catch (error) {
  console.log(`  FAIL  ${error.message}`)
  failures += 1
} finally {
  child.kill('SIGTERM')
  await new Promise((done) => (child.exitCode !== null ? done() : child.once('exit', done)))
  far.destroy()
  rmSync(workDir, { recursive: true, force: true })
}

console.log(failures === 0 ? 'inherited-fds: passed' : `inherited-fds: ${failures} failed`)
process.exit(failures === 0 ? 0 : 1)

/**
 * Windows, the parent: runs the case in a child whose stdin is a pipe libuv opened for synchronous
 * I/O (a child's end of a stdio pipe is), and which the engine will inherit, as it inherited main's.
 *
 * @returns {Promise<number>} the child's exit code
 */
async function windowsParent() {
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--windows-child', ...process.argv.slice(2)], {
    stdio: ['pipe', 'pipe', 'inherit']
  })
  const exited = new Promise((done) => child.once('exit', (exitCode) => done(exitCode ?? 1)))
  // The child's last line is its summary; the byte after it ends the blocked read, so the child's
  // worker, and with it the child, can finish. Bounded, so a child that never says it is done
  // still ends the test.
  let said = ''
  child.stdout.on('data', (chunk) => {
    process.stdout.write(chunk)
    said += chunk
    if (/inherited-fds: (passed|\d+ failed)/.test(said)) child.stdin.end('x')
  })
  const timer = setTimeout(() => child.kill(), 60_000)
  const code = await exited
  clearTimeout(timer)
  return code
}

/**
 * Windows, the case: with a read in progress on this process's stdin, so any query on that handle
 * waits, an inherited Mojo pipe end is closed and an inherited pipe of any other name is not.
 *
 * @returns {Promise<number>} the exit code (the blocked worker goes with the process)
 */
async function windowsCase() {
  const { Worker } = await import('node:worker_threads')
  new Worker("require('node:fs').readSync(0, Buffer.alloc(1))", { eval: true })
  await sleep(300)
  const tag = `${process.pid}.${Date.now()}`
  /** A connected pair over a named pipe called `name`, as two Node sockets. */
  async function pipePair(name) {
    const path = `\\\\.\\pipe\\${name}`
    const server = createServer()
    const accepted = new Promise((done) => server.once('connection', done))
    await new Promise((done) => server.listen(path, done))
    const near = connect(path)
    await new Promise((done) => near.once('connect', done))
    const far = await accepted
    server.close()
    let ended = false
    far.on('end', () => { ended = true })
    far.on('error', () => {})
    far.resume()
    return { near, far, ended: () => ended }
  }
  const mojo = await pipePair(`mojo.${tag}.4242`)
  const other = await pipePair(`cuerunner-inherited-other-${tag}`)
  const socketPath = `\\\\.\\pipe\\cuerunner-inherited-${tag}`
  const child = spawn(binary.endsWith('.exe') ? binary : `${binary}.exe`, ['--socket', socketPath, '--backend', 'silent'], {
    stdio: ['ignore', 'pipe', 'pipe', mojo.near, other.near]
  })
  let said = ''
  child.stdout.on('data', (chunk) => { said += chunk })
  child.stderr.on('data', (chunk) => { said += chunk })
  let failures = 0
  const check = (ok, message) => {
    console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${message}`)
    if (!ok) failures += 1
  }
  try {
    const deadline = Date.now() + 8000
    while (!said.includes('listening on')) {
      if (child.exitCode !== null) throw new Error(`the engine exited with ${child.exitCode} before it listened: ${said.trim()}`)
      if (Date.now() > deadline) throw new Error('the engine did not listen within 8 s')
      await sleep(25)
    }
    // Our own copies go, so the only copy of each near end that could be left is the engine's.
    mojo.near.destroy()
    other.near.destroy()
    const endBy = Date.now() + 3000
    while (!mojo.ended() && Date.now() < endBy) await sleep(25)
    check(mojo.ended(), 'the far end of an inherited Mojo pipe reads end-of-file: the engine let go of its end')
    check(!other.ended(), 'an inherited pipe of another name is left open: the engine closes Mojo pipes only')
  } catch (error) {
    console.log(`  FAIL  ${error.message}`)
    failures += 1
  } finally {
    child.kill()
    await new Promise((done) => (child.exitCode !== null ? done() : child.once('exit', done)))
    mojo.far.destroy()
    other.far.destroy()
  }
  console.log(failures === 0 ? 'inherited-fds: passed' : `inherited-fds: ${failures} failed`)
  return failures === 0 ? 0 : 1
}
