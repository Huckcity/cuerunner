#!/usr/bin/env node
/**
 * Compiles and runs tests/asio-thread.cpp: the thread an ASIO driver lives on, with no
 * driver and no SDK. Windows only; everywhere else it says so and passes. It opens no
 * device and no window, so it may run on a machine a person uses.
 *
 *   node native/audio/tests/asio-thread.mjs
 */
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

if (process.platform !== 'win32') {
  console.log('asio-thread — skipped: it needs Windows')
  process.exit(0)
}

const here = dirname(fileURLToPath(import.meta.url))
const workDir = mkdtempSync(join(tmpdir(), 'cuerunner-asio-thread-'))
const binary = join(workDir, 'asio-thread.exe')

function run(command, args, timeout) {
  const done = spawnSync(command, args, { stdio: 'inherit', timeout })
  if (done.error) console.error(`asio-thread: ${command}: ${done.error.message}`)
  return done.status ?? 1
}

let status = 1
try {
  status = run('cl', [
    '/nologo', '/std:c++17', '/EHsc', '/O2', '/W3', `/I${resolve(here, '..', 'src')}`, join(here, 'asio-thread.cpp'),
    `/Fe${binary}`, `/Fo${join(workDir, 'asio-thread.obj')}`, '/link', 'ole32.lib', 'user32.lib'
  ], 120000)
  if (status === 0) status = run(binary, [], 60000)
} finally {
  rmSync(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
process.exit(status)
