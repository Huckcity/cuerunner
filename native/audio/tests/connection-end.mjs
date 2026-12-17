#!/usr/bin/env node
/**
 * Compiles and runs tests/connection-end.cpp: which endings of a connection's read the
 * engine prints a line about (#96). A client hanging up, or the engine closing its own
 * handles as it stops, says nothing; any other failed read is said with its error code, so
 * a pipe lost mid-show on Windows can be told apart from one main closed. The rule lives in
 * src/connection_end.h with no Windows header, so this runs wherever a C++ compiler does.
 *
 *   node native/audio/tests/connection-end.mjs [--compiler <c++>]
 */
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const srcDir = resolve(here, '..', 'src')

function argValue(name, fallback) {
  const index = process.argv.indexOf(name)
  return index >= 0 && index + 1 < process.argv.length ? process.argv[index + 1] : fallback
}

/** The compiler the engine build would use here, and the flags it would use for it. */
function compiler() {
  const override = argValue('--compiler', process.env.CXX)
  if (override) return { command: override, args: ['-std=c++17', '-O1'] }
  if (process.platform === 'win32') return { command: 'cl', args: ['/nologo', '/std:c++17', '/EHsc', '/O2'] }
  return { command: 'g++', args: ['-std=c++17', '-O1', '-Wall', '-Wextra'] }
}

const workDir = mkdtempSync(join(tmpdir(), 'cuerunner-connection-end-'))
const isMsvc = compiler().command.endsWith('cl') || compiler().command.endsWith('cl.exe')
const binary = join(workDir, isMsvc ? 'connection-end.exe' : 'connection-end')
const { command, args } = compiler()
// `cl` has no GNU `-o`: the executable switch is `/Fe` (and `/Fo` for objects).
const outputArgs = isMsvc
  ? [`/Fe${binary}`]
  : ['-o', binary]

try {
  const compile = spawnSync(command, [...args, `-I${srcDir}`, join(here, 'connection-end.cpp'), ...outputArgs], {
    stdio: 'inherit'
  })
  if (compile.error) {
    console.error(`connection-end: ${command} could not be run (${compile.error.message})`)
    process.exit(1)
  }
  if (compile.status !== 0) {
    console.error(`connection-end: ${command} failed with status ${compile.status}`)
    process.exit(1)
  }

  const run = spawnSync(binary, [], { stdio: 'inherit' })
  if (run.error) {
    console.error(`connection-end: could not run the checks (${run.error.message})`)
    process.exit(1)
  }
  process.exit(run.status ?? 1)
} finally {
  rmSync(workDir, { recursive: true, force: true })
}
