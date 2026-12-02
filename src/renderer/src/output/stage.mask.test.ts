// An output's mask, as the stage decides it (#37): while the mask image is still being read the
// pictures wait in black, never go out unmasked; once read, the mask goes with every frame; a
// mask that cannot be read masks nothing and the output says so. The image is a fake whose
// decode the test settles, on text layers, which need no decoder of their own.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LayerSpec } from '../../../shared/ipc/output'
import { createOutput, defaultGeometry, type OutputMask } from '../../../shared/visual'

const images = vi.hoisted(() => [] as Array<{ src: string; resolve: () => void; reject: () => void }>)

vi.mock('./sources', async importOriginal => {
  const actual = await importOriginal<typeof import('./sources')>()
  return {
    ...actual,
    createImage: (src: string) => {
      let resolve = (): void => {}
      let reject = (): void => {}
      const decoded = new Promise<void>((yes, no) => { resolve = yes; reject = no })
      images.push({ src, resolve: () => resolve(), reject: () => reject() })
      return { src, naturalWidth: 20, naturalHeight: 10, decode: () => decoded } as unknown as HTMLImageElement
    }
  }
})

const { Stage } = await import('./stage')

function textLayer(cueId: string): LayerSpec {
  return {
    cueId, outputId: 'o1', kind: 'text', seq: 1, layer: 1, opacity: 1, geometry: defaultGeometry(),
    fadeInMs: 0, fadeOutMs: 0, crossfade: false, at: 0, src: null, timeline: null, elapsedMs: 0,
    holdLastFrame: false, displayMs: null,
    text: { text: cueId, fontFamily: 'IBM Plex Sans', fontSize: 50, color: '#ffffff', bold: false, italic: false, position: 'center' }
  }
}

const HALF: OutputMask = { filePath: '/show/half.png', mode: 'luma', invert: false }

function maskedStage(mask: OutputMask | undefined) {
  const statuses: Array<string | null> = []
  const stage = new Stage({
    now: () => 1000, toEngine: local => local, emit: () => {}, release: () => {},
    maskStatus: missing => statuses.push(missing)
  })
  stage.configure({ ...createOutput('o1', 'Stage'), ...(mask === undefined ? {} : { mask }) }, 1920, 1080)
  stage.apply({ op: 'play', layer: textLayer('wash') })
  return { stage, statuses }
}

function look(stage: InstanceType<typeof Stage>): { drawn: string[]; mask: string | null } {
  const frame = stage.frame()
  if (frame.plan.kind !== 'single') throw new Error('expected one stack')
  return { drawn: frame.plan.draws.map(item => item.key), mask: frame.mask?.filePath ?? null }
}

/** Lets the decode's `then` run. */
const settle = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0))

describe("an output's mask", () => {
  beforeEach(() => { images.length = 0 })

  it('keeps the pictures in black while its image is still being read', () => {
    const { stage } = maskedStage(HALF)
    expect(images).toHaveLength(1)
    expect(look(stage)).toEqual({ drawn: [], mask: null })
    expect(look(stage)).toEqual({ drawn: [], mask: null })
  })

  it('draws the pictures, with the mask, once the image is read', async () => {
    const { stage, statuses } = maskedStage(HALF)
    look(stage)
    images[0]!.resolve()
    await settle()
    expect(look(stage)).toEqual({ drawn: ['wash'], mask: '/show/half.png' })
    expect(statuses).toEqual([null])
  })

  it('masks nothing when the image cannot be read, and says which file', async () => {
    const { stage, statuses } = maskedStage(HALF)
    images[0]!.reject()
    await settle()
    expect(look(stage)).toEqual({ drawn: ['wash'], mask: null })
    expect(statuses).toEqual(['/show/half.png'])
  })

  it('waits again for a different image, but not for the same one read another way', async () => {
    const { stage } = maskedStage(HALF)
    images[0]!.resolve()
    await settle()
    // Inverting reads the same file: no reload, no black frame.
    stage.configure({ ...createOutput('o1', 'Stage'), mask: { ...HALF, invert: true } }, 1920, 1080)
    expect(images).toHaveLength(1)
    expect(look(stage).drawn).toEqual(['wash'])
    // Another file is another unknown: black until it is read.
    stage.configure({ ...createOutput('o1', 'Stage'), mask: { ...HALF, filePath: '/show/ring.png' } }, 1920, 1080)
    expect(images).toHaveLength(2)
    expect(look(stage)).toEqual({ drawn: [], mask: null })
    images[1]!.resolve()
    await settle()
    expect(look(stage)).toEqual({ drawn: ['wash'], mask: '/show/ring.png' })
  })

  it('does not hold an output that has no mask', () => {
    const { stage } = maskedStage(undefined)
    expect(images).toHaveLength(0)
    expect(look(stage)).toEqual({ drawn: ['wash'], mask: null })
  })

  it('ignores a superseded image that finishes late', async () => {
    const { stage } = maskedStage(HALF)
    stage.configure({ ...createOutput('o1', 'Stage'), mask: { ...HALF, filePath: '/show/ring.png' } }, 1920, 1080)
    images[0]!.resolve()
    await settle()
    expect(look(stage)).toEqual({ drawn: [], mask: null })
  })
})
