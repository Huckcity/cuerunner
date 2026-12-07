// Where the Build room is standing. A page can send the user to another one: a light cue's
// sentence to the Lights page with that cue's look up, a line of a sheet to one setting, a
// problem to the cue that has it. What is carried along must not outlive the visit.
import { describe, it, expect, beforeEach } from 'vitest'
import { createCue } from '../utils/cueDefaults'
import { useStore } from '../store'
import { showCueInOrder, useNav } from './nav'

const nav = (): ReturnType<typeof useNav.getState> => useNav.getState()

describe('nav', () => {
  beforeEach(() => {
    useNav.setState({ view: 'order', sheet: null, lookCueId: null, setting: null, asked: 0 })
    useStore.setState({ cues: [] })
    useStore.getState().select(null)
  })

  it('opens on the running order with nothing over it', () => {
    expect(useNav.getInitialState()).toMatchObject({ view: 'order', sheet: null, lookCueId: null, setting: null })
  })

  it('goes to the page asked for', () => {
    nav().go('mics')
    expect(nav().view).toBe('mics')
  })

  it('goes to the Lights page with a cue’s look when that cue asks to be changed', () => {
    nav().go('script')
    nav().editLook('cue-7')
    expect(nav()).toMatchObject({ view: 'lights', lookCueId: 'cue-7' })
  })

  it('keeps the look being changed while the Lights page is gone back to', () => {
    nav().editLook('cue-7')
    nav().go('lights')
    expect(nav().lookCueId).toBe('cue-7')
  })

  it('lets go of the look on leaving for any other page, so coming back is the plain Lights page', () => {
    nav().editLook('cue-7')
    nav().go('order')
    expect(nav().lookCueId).toBeNull()
    nav().go('lights')
    expect(nav().lookCueId).toBeNull()
  })

  it('finishes changing a look without leaving the page', () => {
    nav().editLook('cue-7')
    nav().editLook(null)
    expect(nav()).toMatchObject({ view: 'lights', lookCueId: null })
  })

  it('opens Settings on one setting, from any page', () => {
    nav().editLook('cue-7')
    nav().openSetting('timecode')
    expect(nav()).toMatchObject({ view: 'settings', setting: 'timecode', lookCueId: null })
  })

  it('forgets the setting once it has been opened, without moving off the page', () => {
    nav().openSetting('midi')
    nav().go('mics')
    nav().openSetting(null)
    expect(nav()).toMatchObject({ view: 'mics', setting: null })
  })

  it('puts the Sound sheet over whatever page is up, and takes it away again', () => {
    nav().go('script')
    nav().openSheet('sound')
    expect(nav()).toMatchObject({ view: 'script', sheet: 'sound' })
    nav().openSheet(null)
    expect(nav().sheet).toBeNull()
  })

  describe('showing a cue in the running order', () => {
    it('goes back to the running order standing on that cue', () => {
      const cue = createCue('audio', '4')
      useStore.setState({ cues: [createCue('audio', '3'), cue] })
      nav().go('mics')
      showCueInOrder(cue.id)
      expect(nav().view).toBe('order')
      expect(useStore.getState().selectedId).toBe(cue.id)
    })

    it('counts the asking even when the running order is already the page, so the dark rooms can be left for it', () => {
      const cue = createCue('audio', '4')
      useStore.setState({ cues: [cue] })
      const before = nav().asked
      showCueInOrder(cue.id)
      showCueInOrder(cue.id)
      expect(nav().view).toBe('order')
      expect(nav().asked).toBe(before + 2)
    })

    it('lets go of a look that was being changed', () => {
      const cue = createCue('light', '4')
      useStore.setState({ cues: [cue] })
      nav().editLook(cue.id)
      showCueInOrder(cue.id)
      expect(nav().lookCueId).toBeNull()
    })
  })
})
