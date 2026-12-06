// This repository is public, and its CI runs on Adam's own machines: the linux, macos and windows
// pools on Slipway (decisions 2026-12-06). Two things keep a stranger's code off those machines, and
// these hold both:
//
// - GitHub runs a fork's pull request with the workflow files in that pull request, and a workflow
//   can name any runner label. So no GitHub Actions job may name anything but a GitHub-hosted image:
//   a self-hosted runner registered here would run a stranger's code. (The files cannot enforce the
//   whole rule, because the fork writes its own; the rest is that no runner stays registered on the
//   repository, which README's CI section states.)
// - Slipway starts nothing for a fork's pull request and gives it no token (PIPELINE_SPEC section 2),
//   so the self-hosted pools are reached through `.slipway/*.yaml` alone. Every job there names one
//   of the three self-hosted pools by its labels — never the slipway-hosted pool, which bills — and
//   no pipeline takes a trigger a stranger could fire.
import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const root = join(__dirname, '..')
const read = (dir: string, ext: RegExp) =>
  readdirSync(join(root, dir))
    .filter((file) => ext.test(file))
    .map((file) => ({ file: `${dir}/${file}`, text: readFileSync(join(root, dir, file), 'utf-8') }))

const workflows = read('.github/workflows', /\.ya?ml$/)
const pipelines = read('.slipway', /\.ya?ml$/)

/** The file without its comments, which are allowed to talk about any of this. */
const code = (text: string): string => text.split('\n').filter((line) => !/^\s*#/.test(line)).join('\n')

/** A label list written `[a, b]`, or null when the value is not one (an expression, say). */
const list = (value: string): string[] | null =>
  /^\[.*\]$/.test(value) ? value.slice(1, -1).split(',').map((label) => label.trim().replace(/^['"]|['"]$/g, '')) : null

// GitHub's hosted images, by name and version: anything else is a label a self-hosted runner answers.
const HOSTED_IMAGE = /^(ubuntu|windows|macos)-[0-9][\w.]*$/

// The three self-hosted pools (`slipway runner pool list --org huckcity`), each by the labels its
// runners carry: docker belongs to the linux pool's executor, mac-mini and win-ci to one machine each.
const POOLS: Record<string, string[]> = {
  linux: ['linux', 'x64', 'docker'],
  macos: ['macos', 'arm64', 'mac-mini'],
  windows: ['windows', 'x64', 'win-ci']
}
// A job may also name one machine of its pool, when it needs that machine (the hardware lane needs
// the one on the desk's network): ubox-huckcity-1 reports `ubox`. Nothing else is a machine here.
const MACHINES: Record<string, string[]> = { linux: ['ubox'], macos: [], windows: [] }
const same = (a: string[], b: string[]): boolean => [...a].sort().join(',') === [...b].sort().join(',')
const routed = (labels: string[]): boolean =>
  Object.entries(POOLS).some(
    ([pool, own]) => same(own, labels) || MACHINES[pool].some((machine) => same([...own, machine], labels))
  )
// The hosted pool's own labels and its sizes: naming any of them forces a job onto it.
const HOSTED_LABEL = /^(hosted|slipway-hosted|amd64|linux-(arm64-)?\d+|sku:.*)$/

/**
 * Every job of a Slipway pipeline: its name and its lines. A job is an item of a `jobs:` list (at
 * the top level, or inside a stage), and runs until the next item of that list or the list's end.
 */
function slipwayJobs(text: string): { name: string; lines: string[] }[] {
  const lines = text.split('\n')
  const jobs: { name: string; lines: string[] }[] = []
  const indent = (line: string): number => line.length - line.trimStart().length
  for (let at = 0; at < lines.length; at++) {
    const list = /^(\s*)jobs:\s*$/.exec(lines[at])
    if (list === null) continue
    const level = list[1].length
    let job: { name: string; lines: string[] } | null = null
    for (let line = at + 1; line < lines.length; line++) {
      const text = lines[line]
      if (text.trim() === '' || /^\s*#/.test(text)) continue
      if (indent(text) <= level) break
      const item = /^\s*-\s+name:\s*(.+?)\s*$/.exec(text)
      if (item !== null && indent(text) === level + 2) {
        job = { name: item[1], lines: [] }
        jobs.push(job)
      }
      job?.lines.push(text)
    }
  }
  return jobs
}

describe('GitHub Actions, where a fork writes the workflow', () => {
  it('finds the workflows', () => {
    expect(workflows.length).toBeGreaterThan(0)
  })

  it("never hands a fork the base repository's secrets", () => {
    const risky = workflows.filter(({ text }) => /pull_request_target|workflow_run/.test(code(text)))
    expect(risky.map(({ file }) => file)).toEqual([])
  })

  // A machine's name counts wherever it stands as a label of its own (in a list, after a key, in
  // quotes), which is every way a workflow can route to it; a word inside another name, such as a
  // fixture called after where it was recorded (eos-ubox-win.json), is not a label.
  it('names no self-hosted runner anywhere', () => {
    const label = /(^|[\s[,'":])(self-hosted|win-ci|mac-mini|ubox)(?=$|[\s\],'"])/m
    const risky = workflows.filter(({ text }) => /self-hosted/.test(code(text)) || label.test(code(text)))
    expect(risky.map(({ file }) => file)).toEqual([])
  })

  it("runs every job on a GitHub-hosted image, matrix entries included", () => {
    const problems = workflows.flatMap(({ file, text }) =>
      code(text)
        .split('\n')
        .flatMap((line, index) => {
          const said = /^\s*(?:-\s+)?(runs-on|runner):\s*(.*?)\s*$/.exec(line)
          if (said === null) return []
          const value = said[2]
          // A matrix job names its runner through the entry, and the entry's `runner:` is read here too.
          if (said[1] === 'runs-on' && /^\$\{\{\s*matrix\.runner\s*\}\}$/.test(value)) return []
          const labels = list(value) ?? [value]
          return labels.every((label) => HOSTED_IMAGE.test(label)) ? [] : [`${file}:${index + 1} ${said[1]}: ${value}`]
        })
    )
    expect(problems).toEqual([])
  })
})

describe('Slipway, which runs on Adam\'s machines', () => {
  it('finds the pipelines, and a job in each', () => {
    expect(pipelines.map(({ file }) => file)).toContain('.slipway/ci.yaml')
    for (const { file, text } of pipelines) expect(slipwayJobs(text).length, file).toBeGreaterThan(0)
  })

  it('routes every job to one of the three self-hosted pools, named on the job itself', () => {
    const problems = pipelines.flatMap(({ file, text }) =>
      slipwayJobs(text).flatMap(({ name, lines }) => {
        const said = lines.map((line) => /^\s*runs_on:\s*(.*?)\s*$/.exec(line)?.[1]).filter((value) => value !== undefined)
        if (said.length !== 1) return [`${file} job ${name} names ${said.length} runs_on lines`]
        const labels = list(said[0] as string)
        if (labels === null) return [`${file} job ${name} runs_on ${said[0]} is not a label list`]
        return routed(labels) ? [] : [`${file} job ${name} runs_on [${labels.join(', ')}]`]
      })
    )
    expect(problems).toEqual([])
  })

  it('never names the slipway-hosted pool, its sizes, or a default that could reach it', () => {
    const problems = pipelines.flatMap(({ file, text }) =>
      code(text)
        .split('\n')
        .flatMap((line, index) => {
          const said = /^\s*(runs_on|runs-on):\s*(.*?)\s*$/.exec(line)
          if (said === null) return []
          const labels = list(said[2]) ?? [said[2]]
          return labels.some((label) => HOSTED_LABEL.test(label)) ? [`${file}:${index + 1} ${line.trim()}`] : []
        })
    )
    expect(problems).toEqual([])
    // A pipeline-wide default would route a job that forgot its own runs_on.
    const defaults = pipelines.filter(({ text }) => /^defaults:\n(?:\s+.*\n)*?\s+runs_on:/m.test(code(text)))
    expect(defaults.map(({ file }) => file)).toEqual([])
  })

  it('takes no trigger a stranger could fire', () => {
    // pull_request is safe only because Slipway ignores a fork's; webhook, release and tag runs come
    // from outside a branch someone with push access chose, so none of them may start these jobs.
    const kinds = pipelines.flatMap(({ file, text }) => {
      const lines = code(text).split('\n')
      const start = lines.findIndex((line) => /^on:\s*$/.test(line))
      if (start === -1) return [`${file}: no block \`on:\``]
      const found: string[] = []
      for (let line = start + 1; line < lines.length && !/^\S/.test(lines[line]); line++) {
        const key = /^ {2}([a-z_]+):/.exec(lines[line])
        if (key !== null) found.push(`${file}: ${key[1]}`)
      }
      return found
    })
    const allowed = /: (pull_request|push|manual|schedule)$/
    expect(kinds.filter((kind) => !allowed.test(kind))).toEqual([])
  })

  it('holds the macOS and Windows jobs to the house rules of a person\'s machine', () => {
    const problems = pipelines.flatMap(({ file, text }) =>
      slipwayJobs(text).flatMap(({ name, lines }) => {
        const body = lines.join('\n')
        if (!/runs_on:\s*\[(macos|windows),/.test(body)) return []
        const out: string[] = []
        // Silent: the Mac mini and the NUC have speakers and people near them.
        if (!/CUERUNNER_AUDIO_BACKEND:\s*silent/.test(body)) out.push(`${file} job ${name} does not pin the silent audio backend`)
        // Nothing left running: the sweep is the job's last step and runs whatever happened before it.
        const from = lines.findIndex((line) => /^\s*steps:\s*$/.test(line))
        const level = from === -1 ? 0 : lines[from].length - lines[from].trimStart().length
        const rest = from === -1 ? [] : lines.slice(from + 1)
        const end = rest.findIndex((line) => line.trim() !== '' && line.length - line.trimStart().length <= level)
        const steps = (end === -1 ? rest : rest.slice(0, end)).join('\n').split(/\n(?=\s*- )/)
        const last = steps[steps.length - 1] ?? ''
        if (!/sweep\.(sh|ps1)/.test(last) || !/if:\s*always\(\)/.test(last)) out.push(`${file} job ${name} does not end with an always() sweep`)
        // Nothing installed system-wide: no package manager, no sudo, no global npm install.
        if (/\b(sudo|brew|choco|winget|apt-get|npm (i|install) -g|npm install --global)\b/.test(code(body))) {
          out.push(`${file} job ${name} installs something on the machine`)
        }
        return out
      })
    )
    expect(problems).toEqual([])
  })
})
