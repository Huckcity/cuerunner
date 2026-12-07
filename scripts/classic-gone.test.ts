// The classic window is gone from the app. It lived in src/renderer/src/components/, the new
// window in src/renderer/src/ui/ replaced it, and nothing the app is built from may reach back
// into that folder: not an import, not a mock in a test, not a stylesheet's url(). While the
// folder is still in the tree as reference this is what keeps it unreachable; once it is
// deleted this is what keeps it from coming back as somewhere the app's code lives.
//
// It reads the sources as text, the way scripts/product-name.test.ts does, and sits among the
// script tests for the same reason: reading files is Node's to do.
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const SRC = join(root, 'src')
const RENDERER = join(SRC, 'renderer', 'src')
const CLASSIC = join(RENDERER, 'components')

const SOURCES = /\.(ts|tsx|mts|cts|js|mjs|cjs|css|html)$/

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name)
    if (path === CLASSIC) return []
    if (entry.isDirectory()) return sourceFiles(path)
    return SOURCES.test(entry.name) ? [path] : []
  })
}

const inside = (path: string, dir: string): boolean => path === dir || path.startsWith(dir + sep)

/**
 * Every path a source names that lands in the classic folder. A path is any quoted string that
 * starts `./`, `../` or `@renderer/` (an import, an `import()`, a `vi.mock`, an `@import`), or
 * a stylesheet's bare `url()`; it is resolved from the file that names it, so `../components`
 * from `ui/` is caught and a `components/` folder somewhere else is not.
 */
export function reachesClassic(file: string, text: string): string[] {
  const named = [
    ...[...text.matchAll(/(['"`])((?:\.{1,2}\/|@renderer\/)[^'"`\n]*)\1/g)].map(match => match[2]),
    ...[...text.matchAll(/url\(\s*((?:\.{1,2}\/)[^'")\s]+)\s*\)/g)].map(match => match[1])
  ]
  return named.filter(specifier => {
    const target = specifier.startsWith('@renderer/')
      ? join(RENDERER, specifier.slice('@renderer/'.length))
      : resolve(dirname(file), specifier)
    return inside(target, CLASSIC)
  })
}

describe('the classic window', () => {
  it('is reached from nowhere in the app’s sources', () => {
    const reaching = sourceFiles(SRC).flatMap(file =>
      reachesClassic(file, readFileSync(file, 'utf8')).map(specifier => `${relative(root, file).split(sep).join('/')} names ${specifier}`))
    expect(reaching, 'these sources reach into src/renderer/src/components/').toEqual([])
    // Every source file, read whole: milliseconds on a desk, far longer on a shared CI runner.
  }, 60_000)

  describe('the reading itself', () => {
    const from = (path: string): string => join(RENDERER, ...path.split('/'))

    it('catches an import, a lazy import, a mock and a stylesheet, by where the path lands', () => {
      expect(reachesClassic(from('ui/Shell.tsx'), "import { Toolbar } from '../components/layout/Toolbar'")).toEqual(['../components/layout/Toolbar'])
      expect(reachesClassic(from('App.tsx'), 'const Old = lazy(() => import("./components/layout/Dock"))')).toEqual(['./components/layout/Dock'])
      expect(reachesClassic(from('ui/cue/sound.test.tsx'), "vi.mock('../../components/waveform/WaveformPanel')")).toEqual(['../../components/waveform/WaveformPanel'])
      expect(reachesClassic(from('hooks/useThing.ts'), "import x from '@renderer/components/common/Field'")).toEqual(['@renderer/components/common/Field'])
      expect(reachesClassic(from('ui/shell.css'), "@import '../components/layout/Toolbar.css'; .a { background: url(../components/x.svg) }"))
        .toEqual(['../components/layout/Toolbar.css', '../components/x.svg'])
      expect(reachesClassic(from('ui/Shell.tsx'), "import '../components'")).toEqual(['../components'])
    })

    it('leaves alone a path that only looks like it', () => {
      expect(reachesClassic(from('ui/Shell.tsx'), "import { Page } from './page'")).toEqual([])
      // A folder of that name somewhere else is not the classic window.
      expect(reachesClassic(join(root, 'website', 'build.mjs'), "import './components/nav.mjs'")).toEqual([])
      expect(reachesClassic(from('ui/Shell.tsx'), "import x from '../componentsKit/thing'")).toEqual([])
      // Prose is not a path.
      expect(reachesClassic(from('ui/Shell.tsx'), '// the classic window was in components/layout')).toEqual([])
    })
  })
})
