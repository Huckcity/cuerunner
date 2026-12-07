// Merging ETC Eos patch & group data into Cuerunner's lighting rig, and laying out
// Magic Sheets automatically by stage position, Eos channel number, or grid.

import {
  builtinFixtureTypes,
  DMX_LIMITS,
  type FixtureGroup,
  type LightingSettings,
  type PatchedFixture
} from '../../../shared/dmx'
import {
  EOS_LIMITS,
  type EosGroupInfo,
  type EosPatchedChannel,
  type FixtureSymbol,
  type MagicSheet,
  type MagicSheetItem
} from '../../../shared/eos'
import { withType } from './lighting'

/** Guesses the closest built-in fixture type & Magic Sheet symbol from an Eos fixture model string. */
export function classifyEosInstrument(manufacturer: string, model: string): {
  typeId: string
  mode: string
  symbol: FixtureSymbol
} {
  const text = `${manufacturer} ${model}`.toLowerCase()
  if (/mover|moving|viper|quantum|esprite|robin|bmfl|mac\b|encore|sola|lonestar|halcyon|era\b|intimidator|pointe/.test(text)) {
    return { typeId: 'builtin:moving-head', mode: '16-bit, 6 channel', symbol: 'mover' }
  }
  if (/luster|s4\s*led|source\s*four\s*led|desire|selador|rgbaw|7ch|direct/.test(text)) {
    return { typeId: 'builtin:rgbawuv', mode: '7 channel', symbol: /cyc/.test(text) ? 'cyc' : /bar|strip/.test(text) ? 'bar' : 'spot' }
  }
  if (/rgbw|colorsource|colorblaze|colorforce|aura|wash|par.*led|led.*par/.test(text)) {
    const symbol: FixtureSymbol = /cyc/.test(text) ? 'cyc' : /bar|strip|batten/.test(text) ? 'bar' : /wash/.test(text) ? 'wash' : 'par'
    return { typeId: 'builtin:rgbw', mode: '4 channel', symbol }
  }
  if (/rgba\b/.test(text)) {
    return { typeId: 'builtin:rgba', mode: '4 channel', symbol: 'par' }
  }
  if (/rgb|led|colour|color/.test(text)) {
    const symbol: FixtureSymbol = /cyc/.test(text) ? 'cyc' : /bar|strip|batten/.test(text) ? 'bar' : 'par'
    return { typeId: 'builtin:dimmer-rgb', mode: '4 channel', symbol }
  }
  if (/fresnel/.test(text)) return { typeId: 'builtin:dimmer', mode: '1 channel', symbol: 'fresnel' }
  if (/cyc|flood/.test(text)) return { typeId: 'builtin:dimmer', mode: '1 channel', symbol: 'cyc' }
  if (/par\b|parcan|s4\s*par/.test(text)) return { typeId: 'builtin:dimmer', mode: '1 channel', symbol: 'par' }
  if (/source\s*four|leko|profile|spot|ers|ellipsoidal|cantata|sl\b/.test(text)) {
    return { typeId: 'builtin:dimmer', mode: '1 channel', symbol: 'spot' }
  }
  return { typeId: 'builtin:dimmer', mode: '1 channel', symbol: 'dimmer' }
}

/** Derives a default Magic Sheet symbol for any patched fixture that has no explicit symbol. */
export function symbolOfFixture(lighting: LightingSettings, fixture: PatchedFixture): FixtureSymbol {
  if (fixture.symbol !== undefined) return fixture.symbol
  const type = lighting.types.find(entry => entry.id === fixture.typeId)
  if (type === undefined) return 'par'
  if (type.id === 'builtin:moving-head') return 'mover'
  if (type.id === 'builtin:dimmer') return 'dimmer'
  const mode = type.modes.find(entry => entry.name === fixture.mode)
  if (mode?.params.some(p => p.kind === 'pan' || p.kind === 'tilt')) return 'mover'
  if (mode?.params.some(p => p.kind === 'red' || p.kind === 'green' || p.kind === 'blue')) return 'par'
  return 'spot'
}

/**
 * Merges ETC Eos patched channels (from live `/eos/get/patch` or CSV export) and optional
 * Eos groups into Cuerunner's lighting rig. Preserves existing fixture IDs when matched by
 * `eosChannel` or `(universe, address)` so existing Light cues keep working untouched.
 */
export function mergeEosPatchIntoLighting(
  lighting: LightingSettings,
  channels: readonly EosPatchedChannel[],
  eosGroups: readonly EosGroupInfo[] = []
): { lighting: LightingSettings; added: number; updated: number; groupsImported: number } {
  const builtins = new Map(builtinFixtureTypes().map(t => [t.id, t]))
  let next = lighting
  const fixtures = lighting.fixtures.map(f => ({ ...f }))
  const byChan = new Map<number, number>()
  const byAddr = new Map<string, number>()

  fixtures.forEach((f, idx) => {
    if (f.eosChannel !== undefined) byChan.set(f.eosChannel, idx)
    byAddr.set(`${f.universe}/${f.address}`, idx)
  })

  let added = 0
  let updated = 0

  for (const ch of channels) {
    // Only base parts (part 1) become fixtures; skip unpatched channels without DMX address.
    if (ch.part !== 1) continue
    if (ch.universe < 1 || ch.address < 1 || ch.address > DMX_LIMITS.slots) continue

    const existingIdx = byChan.get(ch.channel) ?? byAddr.get(`${ch.universe}/${ch.address}`)
    const classified = classifyEosInstrument(ch.manufacturer, ch.model)
    const built = builtins.get(classified.typeId)
    if (built !== undefined) next = withType(next, built)

    if (existingIdx !== undefined) {
      const current = fixtures[existingIdx]
      fixtures[existingIdx] = {
        ...current,
        name: ch.label || current.name,
        universe: ch.universe,
        address: ch.address,
        eosChannel: ch.channel,
        ...(ch.gel !== '' ? { gel: ch.gel } : {}),
        ...(ch.text1 !== '' ? { position: ch.text1 } : {}),
        ...(current.symbol === undefined ? { symbol: classified.symbol } : {})
      }
      byChan.set(ch.channel, existingIdx)
      byAddr.set(`${ch.universe}/${ch.address}`, existingIdx)
      updated++
    } else if (fixtures.length < DMX_LIMITS.fixtures) {
      const created: PatchedFixture = {
        id: crypto.randomUUID(),
        name: ch.label || `Ch ${ch.channel}`,
        typeId: classified.typeId,
        mode: classified.mode,
        universe: ch.universe,
        address: ch.address,
        eosChannel: ch.channel,
        symbol: classified.symbol,
        ...(ch.gel !== '' ? { gel: ch.gel } : {}),
        ...(ch.text1 !== '' ? { position: ch.text1 } : {})
      }
      const idx = fixtures.length
      fixtures.push(created)
      byChan.set(ch.channel, idx)
      byAddr.set(`${ch.universe}/${ch.address}`, idx)
      added++
    }
  }

  // Merge Eos groups where member channels exist in the rig.
  const groups: FixtureGroup[] = next.groups.map(g => ({ ...g, fixtureIds: [...g.fixtureIds] }))
  let groupsImported = 0
  for (const eg of eosGroups) {
    if (groups.length >= DMX_LIMITS.groups) break
    const memberIds = eg.channels
      .map(c => {
        const idx = byChan.get(c)
        return idx === undefined ? null : fixtures[idx].id
      })
      .filter((id): id is string => id !== null)
    if (memberIds.length === 0) continue
    const name = eg.label || `Group ${eg.number}`
    const existing = groups.find(g => g.name.toLowerCase() === name.toLowerCase())
    if (existing !== undefined) {
      existing.fixtureIds = [...new Set([...existing.fixtureIds, ...memberIds])]
    } else {
      groups.push({ id: crypto.randomUUID(), name, fixtureIds: [...new Set(memberIds)] })
      groupsImported++
    }
  }

  next = { ...next, fixtures, groups }

  // If the show already has custom sheets, place any newly added fixtures onto the first sheet.
  if (next.sheets !== undefined && next.sheets.length > 0 && added > 0) {
    const first = next.sheets[0]
    const placed = new Set(first.objects.filter(i => i.kind === 'fixture' && i.fixtureId).map(i => i.fixtureId))
    const newcomers = fixtures.filter(f => !placed.has(f.id))
    if (newcomers.length > 0) {
      const updatedFirst = appendFixturesToSheet(first, newcomers)
      next = { ...next, sheets: [updatedFirst, ...next.sheets.slice(1)] }
    }
  }

  return { lighting: next, added, updated, groupsImported }
}

// ─── Magic Sheet Layout Helpers ───────────────────────────────────────────────

export const SHEET_GRID = 20
export const FIXTURE_TILE_W = 88
export const FIXTURE_TILE_H = 104

export function snapToGrid(value: number, grid = SHEET_GRID): number {
  return Math.round(value / grid) * grid
}

/**
 * Computes a clean 2D Magic Sheet layout from the show's fixtures without mutating the showfile.
 * Groups fixtures by hanging `position` (drawing stage bars above each row!) when positions exist,
 * otherwise lays them out in crisp rows sorted by Eos channel or patch order.
 */
export function buildAutoSheet(lighting: LightingSettings, mode: 'position' | 'channel' | 'grid' = 'position'): MagicSheet {
  const items: MagicSheetItem[] = []
  const fixtures = [...lighting.fixtures]
  if (mode === 'channel') {
    fixtures.sort((a, b) => (a.eosChannel ?? 1e9) - (b.eosChannel ?? 1e9) || a.universe - b.universe || a.address - b.address)
  }

  const hasPositions = mode === 'position' && fixtures.some(f => (f.position ?? '').trim() !== '')

  if (hasPositions) {
    const buckets = new Map<string, PatchedFixture[]>()
    for (const f of fixtures) {
      const pos = (f.position ?? '').trim() || 'Stage'
      const list = buckets.get(pos)
      if (list) list.push(f)
      else buckets.set(pos, [f])
    }
    let y = 32
    for (const [pos, list] of buckets) {
      const barWidth = Math.max(320, Math.min(800, list.length * (FIXTURE_TILE_W + 10) + 16))
      items.push({
        id: `auto-bar:${pos}`,
        kind: 'bar',
        x: 18,
        y,
        w: barWidth,
        h: 24,
        label: pos
      })
      y += 34
      list.forEach((f, idx) => {
        const col = idx % 8
        const row = Math.floor(idx / 8)
        items.push({
          id: `auto-fx:${f.id}`,
          kind: 'fixture',
          fixtureId: f.id,
          x: 22 + col * (FIXTURE_TILE_W + 10),
          y: y + row * (FIXTURE_TILE_H + 14),
          w: FIXTURE_TILE_W,
          h: FIXTURE_TILE_H
        })
      })
      const rows = Math.max(1, Math.ceil(list.length / 8))
      y += rows * (FIXTURE_TILE_H + 14) + 22
    }
  } else {
    const cols = Math.min(8, fixtures.length <= 8 ? Math.max(4, fixtures.length) : Math.max(6, Math.ceil(Math.sqrt(fixtures.length * 2))))
    fixtures.forEach((f, idx) => {
      const col = idx % cols
      const row = Math.floor(idx / cols)
      items.push({
        id: `auto-fx:${f.id}`,
        kind: 'fixture',
        fixtureId: f.id,
        x: 18 + col * (FIXTURE_TILE_W + 10),
        y: 20 + row * (FIXTURE_TILE_H + 14),
        w: FIXTURE_TILE_W,
        h: FIXTURE_TILE_H
      })
    })
  }

  return {
    id: 'default-sheet',
    name: 'Main plot',
    objects: items.slice(0, EOS_LIMITS.objectsPerSheet)
  }
}

/** Appends newly patched fixtures neatly below the lowest item on a sheet. */
export function appendFixturesToSheet(sheet: MagicSheet, fixtures: readonly PatchedFixture[]): MagicSheet {
  const maxY = sheet.objects.reduce((acc, item) => Math.max(acc, item.y + item.h), 0)
  const startY = maxY > 0 ? snapToGrid(maxY + 24) : 24
  const added: MagicSheetItem[] = fixtures.map((f, idx) => ({
    id: crypto.randomUUID(),
    kind: 'fixture',
    fixtureId: f.id,
    x: 24 + (idx % 8) * (FIXTURE_TILE_W + 16),
    y: startY + Math.floor(idx / 8) * (FIXTURE_TILE_H + 14),
    w: FIXTURE_TILE_W,
    h: FIXTURE_TILE_H
  }))
  return {
    ...sheet,
    objects: [...sheet.objects, ...added].slice(0, EOS_LIMITS.objectsPerSheet)
  }
}

/** Materialises a persisted Magic Sheet array from the automatic plot on first Arrange edit. */
export function ensureEditableSheets(lighting: LightingSettings): MagicSheet[] {
  if (lighting.sheets !== undefined && lighting.sheets.length > 0) {
    return lighting.sheets
  }
  const auto = buildAutoSheet(lighting)
  return [{
    id: crypto.randomUUID(),
    name: auto.name,
    objects: auto.objects.map(item => ({ ...item, id: crypto.randomUUID() }))
  }]
}
