import { describe, expect, it } from 'vitest'
import {
  buildEosPatchCommands,
  defaultEosSettings,
  eosCueFirePath,
  eosRefusal,
  formatEosAddress,
  hsToRgb,
  isDefaultEos,
  parseEosAddress,
  parseEosChannelList,
  parseEosCsvPatch,
  parseEosCueFireEvent,
  rgbToHs,
  sheetsRefusal,
  type MagicSheet
} from './eos'
import { defaultLightingSettings, isEmptyLighting, lightingRefusal } from './dmx'

describe('ETC Eos address and protocol helpers', () => {
  it('parses both universe/slot strings and absolute DMX slot numbers', () => {
    expect(parseEosAddress('1/1')).toEqual({ universe: 1, address: 1 })
    expect(parseEosAddress('2/15')).toEqual({ universe: 2, address: 15 })
    expect(parseEosAddress(1)).toEqual({ universe: 1, address: 1 })
    expect(parseEosAddress(512)).toEqual({ universe: 1, address: 512 })
    expect(parseEosAddress(513)).toEqual({ universe: 2, address: 1 })
    expect(parseEosAddress('527')).toEqual({ universe: 2, address: 15 })
    expect(parseEosAddress(0)).toBeNull()
    expect(parseEosAddress('1/513')).toBeNull()
    expect(parseEosAddress('')).toBeNull()
    expect(formatEosAddress(2, 15)).toBe('2/15')
  })

  it('parses Eos channel ranges with Thru, dashes, and commas', () => {
    expect(parseEosChannelList('1 Thru 4, 7, 10 - 12')).toEqual([1, 2, 3, 4, 7, 10, 11, 12])
    expect(parseEosChannelList('5 thru 3')).toEqual([3, 4, 5])
    expect(parseEosChannelList('1 Thru 10000', 5)).toEqual([1, 2, 3, 4, 5])
  })

  it('builds and parses Eos cue fire addresses', () => {
    expect(eosCueFirePath('1', '12.5')).toBe('/eos/cue/1/12.5/fire')
    expect(eosCueFirePath('', '4')).toBe('/eos/cue/1/4/fire')
    expect(eosCueFirePath('1', '')).toBeNull()

    expect(parseEosCueFireEvent('/eos/out/event/cue/1/12/fire')).toEqual({ cueList: '1', cueNumber: '12' })
    expect(parseEosCueFireEvent('/eos/out/event/cue/2/5.5/fire')).toEqual({ cueList: '2', cueNumber: '5.5' })
    expect(parseEosCueFireEvent('/eos/cue/1/12/fire')).toEqual({ cueList: '1', cueNumber: '12' })
    expect(parseEosCueFireEvent('/eos/out/active/cue/text')).toBeNull()
  })

  it('builds safe patch and label commands for Eos', () => {
    expect(buildEosPatchCommands(101, 2, 15, 'Front Spot #1')).toEqual([
      'Patch Chan 101 Address 2/15 #',
      'Chan 101 Label Front Spot  1 #'
    ])
  })

  it('round-trips RGB to Eos Hue/Saturation cleanly', () => {
    const [hRed, sRed] = rgbToHs(1, 0, 0)
    expect(hRed).toBe(0)
    expect(sRed).toBe(100)
    expect(hsToRgb(hRed, sRed).map(v => Math.round(v * 100))).toEqual([100, 0, 0])

    const [hBlue, sBlue] = rgbToHs(0, 0, 1)
    expect(hBlue).toBe(240)
    expect(sBlue).toBe(100)
    expect(hsToRgb(hBlue, sBlue).map(v => Math.round(v * 100))).toEqual([0, 0, 100])

    const [, sWhite] = rgbToHs(1, 1, 1)
    expect(sWhite).toBe(0)
  })
})

describe('ETC Eos CSV patch export parser', () => {
  it('parses an official Eos START_PATCH / END_PATCH multi-section CSV export', () => {
    const csv = [
      'START_TARGETS',
      'TARGET_TYPE,TARGET_ID,LABEL',
      'Cue,1,Preshow',
      'END_TARGETS',
      'START_PATCH',
      'TARGET_TYPE,TARGET_ID,TARGET_PART_NUMBER,ADDRESS,TYPE_MANUFACTURER,TYPE_MODEL,LABEL,GEL,TEXT1,TEXT2',
      'Channel,1,1,1/1,ETC,Source Four LED Series 3,FOH Warm L,L201,FOH 1,Warm key',
      'Channel,2,1,513,Martin,MAC Viper Profile,"Center Spot, DSC",R02,LX 1,',
      'Channel,3,1,0,Generic,Dimmer,Unpatched,,',
      'END_PATCH'
    ].join('\n')

    const res = parseEosCsvPatch(csv)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.channels).toHaveLength(2)
    expect(res.channels[0]).toMatchObject({
      channel: 1,
      universe: 1,
      address: 1,
      manufacturer: 'ETC',
      model: 'Source Four LED Series 3',
      label: 'FOH Warm L',
      gel: 'L201',
      text1: 'FOH 1',
      text2: 'Warm key'
    })
    expect(res.channels[1]).toMatchObject({
      channel: 2,
      universe: 2,
      address: 1,
      label: 'Center Spot, DSC',
      gel: 'R02',
      text1: 'LX 1'
    })
  })

  it('parses a standalone patch CSV without section markers', () => {
    const csv = [
      'CHANNEL,ADDRESS,FIXTURE_TYPE,LABEL,POSITION',
      '10,1/25,ColorSource Par,Wash 1,LX 2',
      '11,1/30,Dimmer,Special,FOH'
    ].join('\n')
    const res = parseEosCsvPatch(csv)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.channels.map(c => [c.channel, c.universe, c.address, c.label, c.text1])).toEqual([
      [10, 1, 25, 'Wash 1', 'LX 2'],
      [11, 1, 30, 'Special', 'FOH']
    ])
  })

  it('refuses a CSV with no patched channels', () => {
    const res = parseEosCsvPatch('foo,bar\n1,2')
    expect(res.ok).toBe(false)
  })
})

describe('saved lighting compatibility and validation', () => {
  it('treats untouched default lighting as empty and preserves byte-identical omission', () => {
    const empty = defaultLightingSettings()
    expect(isEmptyLighting(empty)).toBe(true)
    expect(isDefaultEos(undefined)).toBe(true)
    expect(isDefaultEos(defaultEosSettings())).toBe(true)

    expect(isEmptyLighting({ ...empty, eos: { ...defaultEosSettings(), enabled: true } })).toBe(false)
    expect(isEmptyLighting({ ...empty, sheets: [{ id: 's1', name: 'Main', objects: [] }] })).toBe(false)
  })

  it('refuses invalid Eos transports and duplicate magic sheet ids', () => {
    const badTransport = eosRefusal({ ...defaultEosSettings(), transport: 'carrier-pigeon' as never })
    expect(badTransport).toContain('carrier-pigeon')

    const dupSheets: MagicSheet[] = [
      { id: 'dup', name: 'A', objects: [] },
      { id: 'dup', name: 'B', objects: [] }
    ]
    expect(sheetsRefusal(dupSheets)).toContain('share an id')
    expect(lightingRefusal({ ...defaultLightingSettings(), sheets: dupSheets })).toContain('share an id')
  })
})
