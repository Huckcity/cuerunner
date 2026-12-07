// Two things every sound cue is set with: a level that is slid, with the way back to where
// it rests, and the grid that says which of the cue's channels feeds which output.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useState } from 'react'
import type { AudioCrosspoint } from '../../../../shared/cue'
import { percent } from '../words'
import { RouteGrid, Slide } from './sound-parts'
import { button, has, plain, press, stage, type, type Stage } from '../../../../test/cueHands'

describe('a level that is slid', () => {
  let on: Stage

  beforeEach(() => { on = stage() })
  afterEach(() => on.close())

  // The way back is the only thing that says "this no longer holds what a new cue would",
  // so its two states are held: inert at rest, and one press from it anywhere else.
  it('has nothing to go back to while it is where it rests', async () => {
    const onChange = vi.fn()
    await on.show(<Slide value={1} min={0} max={1} step={0.01} say={percent} rest={1} restLabel="Full" onChange={onChange} />)

    expect(button(on.container, 'Full').disabled).toBe(true)
    await press(button(on.container, 'Full'))
    expect(onChange).not.toHaveBeenCalled()
  })

  it('goes back to where it rests in one press once it has been moved, and says where it is', async () => {
    const onChange = vi.fn()
    await on.show(<Slide value={0.5} min={0} max={1} step={0.01} say={percent} rest={1} restLabel="Full" onChange={onChange} />)

    expect(on.container.querySelector('b')?.textContent).toBe('50%')
    expect(button(on.container, 'Full').disabled).toBe(false)
    await press(button(on.container, 'Full'))
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(1)
  })

  it('treats a rest of nought as somewhere to go back to, not as none', async () => {
    const onChange = vi.fn()
    await on.show(<Slide value={-0.7} min={-1} max={1} step={0.01} say={String} rest={0} restLabel="Middle" onChange={onChange} />)

    await press(button(on.container, 'Middle'))
    expect(onChange).toHaveBeenCalledWith(0)
  })

  it('writes what the slider is moved to', async () => {
    const onChange = vi.fn()
    await on.show(<Slide value={1} min={0} max={1} step={0.01} say={percent} onChange={onChange} />)

    await type(on.container.querySelector('input[type="range"]')!, '0.25')
    expect(onChange).toHaveBeenCalledWith(0.25)
  })
})

describe('the routing grid', () => {
  let on: Stage
  let outputs: AudioCrosspoint[]

  function Grid({ start, columns = 8 }: { start: AudioCrosspoint[]; columns?: number }) {
    const [points, setPoints] = useState(start)
    outputs = points
    return <RouteGrid outputs={points} rows={['Left', 'Right']} columns={columns} onChange={setPoints} />
  }

  beforeEach(() => { on = stage() })
  afterEach(() => on.close())

  const square = (name: string): HTMLButtonElement =>
    [...on.container.querySelectorAll<HTMLButtonElement>('td button')].find(entry => entry.getAttribute('aria-label')?.startsWith(name))!

  it('offers every output the device has as a column, and names each of the cue’s channels', async () => {
    await on.show(<Grid start={[{ inputChannel: 0, outputChannel: 0, gain: 1 }]} columns={8} />)

    expect([...on.container.querySelectorAll('thead th')].map(plain)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8'])
    expect([...on.container.querySelectorAll('tbody th')].map(plain)).toEqual(['Left', 'Right'])
    expect(square('Left to output 1').getAttribute('aria-pressed')).toBe('true')
    expect(square('Left to output 2').getAttribute('aria-pressed')).toBe('false')
  })

  it('joins a channel to an output with a press, all of it going through', async () => {
    await on.show(<Grid start={[{ inputChannel: 0, outputChannel: 0, gain: 1 }]} />)

    await press(square('Right to output 4'))

    expect(outputs).toEqual([
      { inputChannel: 0, outputChannel: 0, gain: 1 },
      { inputChannel: 1, outputChannel: 3, gain: 1 }
    ])
  })

  it('picks a joined square on the first press, to set how much goes through, and parts it on the second', async () => {
    await on.show(<Grid start={[
      { inputChannel: 0, outputChannel: 0, gain: 1 },
      { inputChannel: 1, outputChannel: 1, gain: 1 }
    ]} />)

    await press(square('Right to output 2'))
    expect(outputs).toHaveLength(2)
    expect(on.container.querySelector('.rd-csd-grid-foot span')?.textContent).toBe('Right to output 2')

    await type(on.container.querySelector('input[aria-label="How much goes through"]')!, '0.5')
    expect(outputs[1]).toEqual({ inputChannel: 1, outputChannel: 1, gain: 0.5 })
    expect(square('Right to output 2').getAttribute('aria-label')).toBe('Right to output 2, 50%')

    await press(square('Right to output 2'))
    expect(outputs).toEqual([{ inputChannel: 0, outputChannel: 0, gain: 1 }])
  })

  it('parts a picked square from its cross', async () => {
    await on.show(<Grid start={[
      { inputChannel: 0, outputChannel: 0, gain: 1 },
      { inputChannel: 1, outputChannel: 1, gain: 1 }
    ]} />)

    await press(square('Left to output 1'))
    await press(button(on.container, 'Part Left from output 1'))

    expect(outputs).toEqual([{ inputChannel: 1, outputChannel: 1, gain: 1 }])
  })

  it('keeps its last square: a cue kept silent is said in words, not drawn as an empty grid', async () => {
    await on.show(<Grid start={[{ inputChannel: 0, outputChannel: 0, gain: 1 }]} />)

    await press(square('Left to output 1'))
    expect(has(on.container, 'Part Left from output 1')).toBe(false)
    await press(square('Left to output 1'))

    expect(outputs).toEqual([{ inputChannel: 0, outputChannel: 0, gain: 1 }])
  })

  it('still draws a square an older show joined beyond the channels the file has', async () => {
    await on.show(<Grid start={[{ inputChannel: 3, outputChannel: 0, gain: 1 }]} />)

    expect([...on.container.querySelectorAll('tbody th')].map(plain)).toEqual(['Left', 'Right', '3', '4'])
  })
})
