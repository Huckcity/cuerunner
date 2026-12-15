#!/usr/bin/env node
// The repeat pipeline's inputs (.slipway/repeat.yaml), checked before a runner spends an hour on
// them: SPEC must name an e2e spec in this checkout (optionally at a line), TIMES a count from 1
// to 200. Both reach `playwright test` as arguments, so anything else is refused here rather than
// read by Playwright as a flag or a pattern that matches the whole suite.
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const MAX_TIMES = 200
const SPEC = /^e2e\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\.spec\.ts(?::[1-9]\d*)?$/

/**
 * @param {string | undefined} spec
 * @param {string | undefined} times
 * @param {(file: string) => boolean} [exists]
 * @returns {string | null} why the inputs are refused, or null when they will do
 */
export function refuseRepeat(spec, times, exists = existsSync) {
  if (spec === undefined || !SPEC.test(spec)) {
    return `spec ${JSON.stringify(spec ?? '')} is not an e2e spec: give e2e/<file>.spec.ts or e2e/<file>.spec.ts:<line>`
  }
  const file = spec.replace(/:\d+$/, '')
  if (!exists(file)) return `${file} is not in this checkout`
  if (times === undefined || !/^[1-9]\d*$/.test(times) || Number(times) > MAX_TIMES) {
    return `times ${JSON.stringify(times ?? '')} is not a count from 1 to ${MAX_TIMES}`
  }
  return null
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const refusal = refuseRepeat(process.env.SPEC, process.env.TIMES)
  if (refusal !== null) {
    console.error(`::error::${refusal}`)
    process.exit(1)
  }
  console.log(`repeating ${process.env.SPEC} ${process.env.TIMES} times, with no retries`)
}
