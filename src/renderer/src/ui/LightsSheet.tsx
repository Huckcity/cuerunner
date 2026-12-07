import { useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import type { LightingSettings, PatchedFixture } from '../../../shared/dmx'
import {
  EOS_LIMITS,
  type EosLiveState,
  type FixtureSymbol,
  type MagicSheet,
  type MagicSheetItem,
  type MagicSheetItemKind
} from '../../../shared/eos'
import {
  buildAutoSheet,
  ensureEditableSheets,
  FIXTURE_TILE_H,
  FIXTURE_TILE_W,
  snapToGrid,
  symbolOfFixture
} from '../utils/eosPatch'
import { eosApplyPalette, eosPressKey, eosSetSub, executeEosCue } from '../engine/eos'
import { percent } from './words'
import { Ico } from './icons'
import { edit, Pop, Typed } from './LightsKit'

// ETC Eos-style 2D Magic Sheet inside the Lights dark stage:
// - Named sheets (Main plot + custom sheets)
// - Live mode: click select, vertical drag-to-dim, marquee box select, interactive
//   Group, Colour Palette, Submaster fader, Cue and Macro tiles
// - Arrange mode: drag fixtures & tiles with 20px grid snap (Shift = free), add objects,
//   edit tile properties, auto-arrange by position / Eos channel / grid
// - Zoom & Fit controls

export interface FixtureVisual {
  lens: CSSProperties
  level: number
  isHeld: boolean
  isWarn: boolean
  isSelected: boolean
  title: string
}

interface LightsSheetProps {
  lighting: LightingSettings
  eos: EosLiveState | null
  visuals: ReadonlyMap<string, FixtureVisual>
  selected: ReadonlySet<string>
  grouping: string | null
  onPressFixture: (id: string) => void
  onSelectMany: (ids: string[]) => void
  onDoubleClickFixture: (id: string) => void
  onDragDimFixture: (id: string, level: number) => void
  onSelectGroup: (fixtureIds: string[]) => void
  onApplyColourRgb: (rgb: [number, number, number]) => void
}

// ── Drawn SVG Fixture Symbols (Magic Sheet standard shapes) ───────────────────

function FixtureGlyph({ symbol }: { symbol: FixtureSymbol }) {
  switch (symbol) {
    case 'spot':
      // Ellipsoidal / Source Four profile silhouette
      return (
        <svg className="rd-lx-sym" viewBox="0 0 60 60" aria-hidden="true" focusable="false">
          <path d="M18 11h24l-5 35H23z" />
          <path d="M22 46h16v4H22z" />
        </svg>
      )
    case 'fresnel':
      // Square body with stepped concentric lens rings
      return (
        <svg className="rd-lx-sym" viewBox="0 0 60 60" aria-hidden="true" focusable="false">
          <rect x="13" y="13" width="34" height="34" rx="5" />
          <circle cx="30" cy="30" r="10" />
        </svg>
      )
    case 'mover':
      // Moving head base + yoke + head ring
      return (
        <svg className="rd-lx-sym" viewBox="0 0 60 60" aria-hidden="true" focusable="false">
          <rect x="14" y="8" width="32" height="8" rx="3" />
          <path d="M17 16v18a13 13 0 0 0 26 0V16" />
          <circle cx="30" cy="33" r="9" />
        </svg>
      )
    case 'bar':
    case 'strip':
      // Linear LED batten
      return (
        <svg className="rd-lx-sym" viewBox="0 0 60 60" aria-hidden="true" focusable="false">
          <rect x="8" y="21" width="44" height="18" rx="4" />
          <circle cx="18" cy="30" r="3" />
          <circle cx="30" cy="30" r="3" />
          <circle cx="42" cy="30" r="3" />
        </svg>
      )
    case 'cyc':
      // Asymmetric cyclorama flood
      return (
        <svg className="rd-lx-sym" viewBox="0 0 60 60" aria-hidden="true" focusable="false">
          <path d="M12 18h36l-6 26H18z" />
        </svg>
      )
    case 'wash':
      // Wide octagon wash lens
      return (
        <svg className="rd-lx-sym" viewBox="0 0 60 60" aria-hidden="true" focusable="false">
          <polygon points="21,10 39,10 50,21 50,39 39,50 21,50 10,39 10,21" />
        </svg>
      )
    case 'dimmer':
      // Diamond conventional dimmer
      return (
        <svg className="rd-lx-sym" viewBox="0 0 60 60" aria-hidden="true" focusable="false">
          <polygon points="30,9 51,30 30,51 9,30" />
        </svg>
      )
    case 'par':
    default:
      // Classic circular Par can housing
      return (
        <svg className="rd-lx-sym" viewBox="0 0 60 60" aria-hidden="true" focusable="false">
          <circle cx="30" cy="30" r="22" />
        </svg>
      )
  }
}

const PALETTE_SWATCHES = ['#ffffff', '#ffb866', '#ff4747', '#ff9429', '#ffe14d', '#2bd46c', '#29d4ff', '#4c7dff', '#a95cff', '#ff54a8']

function hexToRgb(hex: string): [number, number, number] {
  const clean = /^#([0-9a-f]{6})$/i.exec(hex.trim())
  if (!clean) return [1, 1, 1]
  const n = parseInt(clean[1], 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

export function LightsSheet({
  lighting,
  eos,
  visuals,
  selected,
  grouping,
  onPressFixture,
  onSelectMany,
  onDoubleClickFixture,
  onDragDimFixture,
  onSelectGroup,
  onApplyColourRgb
}: LightsSheetProps) {
  const [activeSheetId, setActiveSheetId] = useState<string | null>(null)
  const [arrange, setArrange] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [selectedTileId, setSelectedTileId] = useState<string | null>(null)
  const [dragPreview, setDragPreview] = useState<{ id: string; x: number; y: number } | null>(null)
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null)
  const [subLevels, setSubLevels] = useState<Record<number, number>>({})
  const canvasRef = useRef<HTMLDivElement>(null)
  const suppressedClickRef = useRef(false)

  const autoSheet = useMemo(() => buildAutoSheet(lighting), [lighting])
  const sheets = useMemo(
    () => (lighting.sheets !== undefined && lighting.sheets.length > 0 ? lighting.sheets : [autoSheet]),
    [lighting.sheets, autoSheet]
  )
  const activeSheet: MagicSheet = useMemo(() => {
    if (activeSheetId !== null) {
      const found = sheets.find(s => s.id === activeSheetId)
      if (found) return found
    }
    return sheets[0]
  }, [sheets, activeSheetId])

  const byFixtureId = useMemo(() => new Map(lighting.fixtures.map(f => [f.id, f])), [lighting.fixtures])

  // Make sure every patched fixture is visible on the default/first sheet even if added later.
  const objects = useMemo(() => {
    const valid = activeSheet.objects.filter(obj => obj.kind !== 'fixture' || (obj.fixtureId !== undefined && byFixtureId.has(obj.fixtureId)))
    if (activeSheet.id === sheets[0].id) {
      const placed = new Set(valid.filter(o => o.kind === 'fixture').map(o => o.fixtureId))
      const missing = lighting.fixtures.filter(f => !placed.has(f.id))
      if (missing.length > 0) {
        const maxY = valid.reduce((acc, o) => Math.max(acc, o.y + o.h), 0)
        const baseY = maxY > 0 ? snapToGrid(maxY + 20) : 24
        const extras: MagicSheetItem[] = missing.map((f, idx) => ({
          id: `unplaced:${f.id}`,
          kind: 'fixture',
          fixtureId: f.id,
          x: 24 + (idx % 8) * (FIXTURE_TILE_W + 16),
          y: baseY + Math.floor(idx / 8) * (FIXTURE_TILE_H + 14),
          w: FIXTURE_TILE_W,
          h: FIXTURE_TILE_H
        }))
        return [...valid, ...extras]
      }
    }
    return valid
  }, [activeSheet, sheets, byFixtureId, lighting.fixtures])

  // Compute canvas dimensions from object bounds so nothing clips and scroll works cleanly.
  const bounds = useMemo(() => {
    let maxX = 720
    let maxY = 160
    for (const obj of objects) {
      const x = dragPreview?.id === obj.id ? dragPreview.x : obj.x
      const y = dragPreview?.id === obj.id ? dragPreview.y : obj.y
      maxX = Math.max(maxX, x + obj.w + 18)
      maxY = Math.max(maxY, y + obj.h + 20)
    }
    return { w: maxX, h: maxY }
  }, [objects, dragPreview])

  // ── Sheet Persistence Helpers ─────────────────────────────────────────────

  const mutateSheet = (updater: (sheet: MagicSheet) => MagicSheet): void => {
    edit(now => {
      const editable = ensureEditableSheets(now)
      const targetId = activeSheetId !== null && editable.some(s => s.id === activeSheetId) ? activeSheetId : editable[0].id
      if (activeSheetId === null) setActiveSheetId(targetId)
      const next = editable.map(s => (s.id === targetId ? updater(s) : s))
      return { ...now, sheets: next }
    })
  }

  const addSheet = (name: string): void => {
    edit(now => {
      const editable = ensureEditableSheets(now)
      if (editable.length >= EOS_LIMITS.sheets) return now
      const created: MagicSheet = {
        id: crypto.randomUUID(),
        name: name.trim() || `Sheet ${editable.length + 1}`,
        objects: []
      }
      setActiveSheetId(created.id)
      return { ...now, sheets: [...editable, created] }
    })
  }

  const renameSheet = (sheetId: string, name: string): void => {
    if (name.trim() === '') return
    edit(now => {
      const editable = ensureEditableSheets(now)
      return { ...now, sheets: editable.map(s => (s.id === sheetId ? { ...s, name: name.trim() } : s)) }
    })
  }

  const deleteSheet = (sheetId: string): void => {
    edit(now => {
      const editable = ensureEditableSheets(now)
      if (editable.length <= 1) return { ...now, sheets: undefined }
      const remaining = editable.filter(s => s.id !== sheetId)
      setActiveSheetId(remaining[0].id)
      return { ...now, sheets: remaining }
    })
  }

  const autoArrange = (mode: 'position' | 'channel' | 'grid'): void => {
    const fresh = buildAutoSheet(lighting, mode)
    mutateSheet(sheet => {
      const nonFixtures = sheet.objects.filter(o => o.kind !== 'fixture' && o.kind !== 'bar')
      const layout = fresh.objects.map(o => ({ ...o, id: crypto.randomUUID() }))
      return { ...sheet, objects: [...layout, ...nonFixtures].slice(0, EOS_LIMITS.objectsPerSheet) }
    })
  }

  const addObject = (kind: MagicSheetItemKind, defaults: Partial<MagicSheetItem> = {}): void => {
    const y = snapToGrid(Math.max(24, bounds.h - 110))
    const baseSize: Record<MagicSheetItemKind, { w: number; h: number }> = {
      fixture: { w: FIXTURE_TILE_W, h: FIXTURE_TILE_H },
      group: { w: 120, h: 52 },
      palette: { w: 120, h: 48 },
      sub: { w: 72, h: 156 },
      cue: { w: 132, h: 52 },
      macro: { w: 112, h: 48 },
      bar: { w: 460, h: 24 },
      label: { w: 160, h: 32 }
    }
    const created: MagicSheetItem = {
      id: crypto.randomUUID(),
      kind,
      x: 40,
      y,
      ...baseSize[kind],
      ...defaults
    }
    mutateSheet(sheet => ({ ...sheet, objects: [...sheet.objects, created].slice(0, EOS_LIMITS.objectsPerSheet) }))
    setSelectedTileId(created.id)
    setArrange(true)
  }

  const updateObject = (id: string, patch: Partial<MagicSheetItem>): void => {
    mutateSheet(sheet => ({
      ...sheet,
      objects: sheet.objects.map(o => (o.id === id ? { ...o, ...patch, id } : o))
    }))
  }

  const removeObject = (id: string): void => {
    mutateSheet(sheet => ({
      ...sheet,
      objects: sheet.objects.filter(o => o.id !== id)
    }))
    if (selectedTileId === id) setSelectedTileId(null)
  }

  // ── Pointer Interactions: Drag-to-Arrange, Drag-to-Dim, Marquee Select ────

  const startArrangeDrag = (e: ReactPointerEvent, item: MagicSheetItem): void => {
    if (e.button !== 0) return
    e.stopPropagation()
    const startX = e.clientX
    const startY = e.clientY
    const origX = item.x
    const origY = item.y
    let moved = false
    let latestX = origX
    let latestY = origY

    const move = (ev: PointerEvent): void => {
      const dx = (ev.clientX - startX) / zoom
      const dy = (ev.clientY - startY) / zoom
      if (!moved && Math.hypot(dx, dy) < 3) return
      moved = true
      const rawX = Math.max(-EOS_LIMITS.coordRange, Math.min(EOS_LIMITS.coordRange, origX + dx))
      const rawY = Math.max(-EOS_LIMITS.coordRange, Math.min(EOS_LIMITS.coordRange, origY + dy))
      latestX = ev.shiftKey ? Math.round(rawX) : snapToGrid(rawX)
      latestY = ev.shiftKey ? Math.round(rawY) : snapToGrid(rawY)
      setDragPreview({ id: item.id, x: latestX, y: latestY })
    }

    const up = (): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      setDragPreview(null)
      if (!moved) {
        if (item.kind !== 'fixture') setSelectedTileId(item.id)
        return
      }
      suppressedClickRef.current = true
      window.setTimeout(() => { suppressedClickRef.current = false }, 50)
      mutateSheet(sheet => {
        const exists = sheet.objects.some(o => o.id === item.id || (item.kind === 'fixture' && o.fixtureId === item.fixtureId))
        const nextObjects = exists
          ? sheet.objects.map(o =>
            o.id === item.id || (item.kind === 'fixture' && o.fixtureId === item.fixtureId)
              ? { ...o, x: latestX, y: latestY }
              : o
          )
          : [...sheet.objects, { ...item, id: crypto.randomUUID(), x: latestX, y: latestY }]
        return { ...sheet, objects: nextObjects }
      })
    }

    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const startLiveDimDrag = (e: ReactPointerEvent, fixture: PatchedFixture, startLevel: number): void => {
    if (e.button !== 0 || grouping !== null) return
    e.stopPropagation()
    const startY = e.clientY
    const startX = e.clientX
    let dragging = false

    const move = (ev: PointerEvent): void => {
      const dy = startY - ev.clientY
      const dx = ev.clientX - startX
      if (!dragging) {
        if (Math.abs(dy) < 8 || Math.abs(dy) < Math.abs(dx)) return
        dragging = true
      }
      const nextLevel = Math.max(0, Math.min(1, startLevel + dy / 110))
      onDragDimFixture(fixture.id, Math.round(nextLevel * 100) / 100)
    }

    const up = (): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      if (dragging) {
        suppressedClickRef.current = true
        window.setTimeout(() => { suppressedClickRef.current = false }, 50)
      }
    }

    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const startMarquee = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0 || e.target !== e.currentTarget) return
    if (arrange) { setSelectedTileId(null); return }
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!rect) return
    const x0 = (e.clientX - rect.left) / zoom
    const y0 = (e.clientY - rect.top) / zoom
    let box = { x0, y0, x1: x0, y1: y0 }

    const move = (ev: PointerEvent): void => {
      box = { x0, y0, x1: (ev.clientX - rect.left) / zoom, y1: (ev.clientY - rect.top) / zoom }
      setMarquee(box)
    }

    const up = (): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      setMarquee(null)
      const minX = Math.min(box.x0, box.x1)
      const maxX = Math.max(box.x0, box.x1)
      const minY = Math.min(box.y0, box.y1)
      const maxY = Math.max(box.y0, box.y1)
      if (maxX - minX < 8 && maxY - minY < 8) return
      const hits: string[] = []
      for (const obj of objects) {
        if (obj.kind !== 'fixture' || obj.fixtureId === undefined) continue
        if (obj.x + obj.w >= minX && obj.x <= maxX && obj.y + obj.h >= minY && obj.y <= maxY) {
          hits.push(obj.fixtureId)
        }
      }
      if (hits.length > 0) onSelectMany(hits)
    }

    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  // ── Non-Fixture Tile Actions in Live Mode ─────────────────────────────────

  const selectedChannels = useMemo(
    () => lighting.fixtures.filter(f => selected.has(f.id) && f.eosChannel !== undefined).map(f => f.eosChannel as number),
    [lighting.fixtures, selected]
  )

  const activateTile = (item: MagicSheetItem): void => {
    if (arrange || suppressedClickRef.current) return
    if (item.kind === 'group') {
      if (item.groupId !== undefined) {
        const grp = lighting.groups.find(g => g.id === item.groupId)
        if (grp) { onSelectGroup(grp.fixtureIds); return }
      }
      if (item.eosGroup !== undefined) {
        const egrp = eos?.groups.find(g => g.number === item.eosGroup)
        if (egrp) {
          const chSet = new Set(egrp.channels)
          const ids = lighting.fixtures.filter(f => f.eosChannel !== undefined && chSet.has(f.eosChannel)).map(f => f.id)
          if (ids.length > 0) onSelectGroup(ids)
        }
      }
      return
    }
    if (item.kind === 'palette') {
      if (item.eosPalette !== undefined && lighting.eos?.enabled) {
        void eosApplyPalette(selectedChannels, item.eosPalette)
      }
      if (item.color) onApplyColourRgb(hexToRgb(item.color))
      return
    }
    if (item.kind === 'cue') {
      if (item.eosCueNumber) {
        void executeEosCue({
          action: 'fireCue',
          cueList: item.eosCueList || '1',
          cueNumber: item.eosCueNumber,
          macro: 1,
          sub: 1,
          subLevel: 1,
          command: ''
        })
      } else {
        void eosPressKey('go_0')
      }
      return
    }
    if (item.kind === 'macro' && item.eosMacro !== undefined) {
      void executeEosCue({
        action: 'macro',
        cueList: '1',
        cueNumber: '',
        macro: item.eosMacro,
        sub: 1,
        subLevel: 1,
        command: ''
      })
    }
  }

  const editingTile = arrange && selectedTileId !== null ? activeSheet.objects.find(o => o.id === selectedTileId) ?? null : null
  const syncedGroups = eos?.groups ?? []
  const syncedPalettes = eos?.palettes ?? []
  const syncedSubs = eos?.subs ?? []
  const syncedCues = eos?.cues ?? []
  const syncedMacros = eos?.macros ?? []

  return (
    <div className="rd-lx-ms" data-arrange={arrange}>
      <div className="rd-lx-ms-bar">
        <div className="rd-lx-ms-tabs" role="tablist" aria-label="Magic sheets">
          {sheets.map(sheet => {
            const active = sheet.id === activeSheet.id
            const isCustom = lighting.sheets !== undefined && lighting.sheets.length > 0
            return (
              <span key={sheet.id} className="rd-lx-ms-tabwrap" data-on={active}>
                <button role="tab" aria-selected={active} className="rd-lx-chip" data-on={active} onClick={() => { setActiveSheetId(sheet.id); setSelectedTileId(null) }}>
                  {sheet.name}
                </button>
                {active && isCustom && (
                  <Pop className="rd-lx-chip rd-lx-chip-more" title={`Rename or delete ${sheet.name}`} label={<Ico name="down" />}>
                    {close => (
                      <span className="rd-lx-groupedit">
                        <Typed value={sheet.name} placeholder="Sheet name" onDone={name => renameSheet(sheet.id, name)} />
                        <span className="rd-pick">
                          <button className="rd-btn-danger" onClick={() => { close(); deleteSheet(sheet.id) }}>
                            {sheets.length > 1 ? 'Delete sheet' : 'Reset layout'}
                          </button>
                        </span>
                      </span>
                    )}
                  </Pop>
                )}
              </span>
            )
          })}
          {sheets.length < EOS_LIMITS.sheets && (
            <Pop className="rd-lx-chip rd-lx-chip-new" title="Add another Magic Sheet" label={<><Ico name="plus" />Sheet</>}>
              {() => <Typed make value="" placeholder={`Sheet ${sheets.length + 1}`} onDone={addSheet} />}
            </Pop>
          )}
        </div>

        <span className="rd-lx-gap" />

        <div className="rd-lx-ms-tools">
          <div className="rd-lx-ms-mode" role="group" aria-label="Magic sheet mode">
            <button className="rd-lx-chip" data-on={!arrange} onClick={() => { setArrange(false); setSelectedTileId(null) }}>Live</button>
            <button className="rd-lx-chip" data-on={arrange} onClick={() => setArrange(true)}>Arrange</button>
          </div>

          {arrange && (
            <>
              <Pop className="rd-lx-chip rd-lx-chip-new" title="Add a control tile or stage bar to the Magic Sheet" label={<><Ico name="plus" />Object</>}>
                {close => (
                  <span className="rd-pick rd-pick-list">
                    <button onClick={() => { addObject('bar', { label: 'FOH 1' }); close() }}>Stage bar / pipe</button>
                    <button onClick={() => { addObject('label', { label: 'STAGE EDGE' }); close() }}>Label</button>
                    <button onClick={() => {
                      const g = lighting.groups[0]
                      const eg = syncedGroups[0]
                      addObject('group', g ? { label: g.name, groupId: g.id } : eg ? { label: eg.label, eosGroup: eg.number } : { label: 'Group 1', eosGroup: 1 })
                      close()
                    }}>Group tile</button>
                    <button onClick={() => {
                      const cp = syncedPalettes[0]
                      addObject('palette', { label: cp?.label || 'Blue', eosPalette: cp?.number ?? 1, color: '#4c7dff' })
                      close()
                    }}>Colour palette</button>
                    <button onClick={() => {
                      const sub = syncedSubs[0]
                      addObject('sub', { label: sub?.label || 'Sub 1', eosSub: sub?.number ?? 1 })
                      close()
                    }}>Submaster fader</button>
                    <button onClick={() => {
                      const c = syncedCues[0]
                      addObject('cue', { label: c?.label || 'Cue 1', eosCueList: String(c?.list ?? 1), eosCueNumber: c?.number ?? '1' })
                      close()
                    }}>Cue button</button>
                    <button onClick={() => {
                      const m = syncedMacros[0]
                      addObject('macro', { label: m?.label || 'Macro 1', eosMacro: m?.number ?? 1 })
                      close()
                    }}>Macro button</button>
                  </span>
                )}
              </Pop>

              <Pop className="rd-lx-chip" title="Arrange fixtures automatically" label="Auto-arrange">
                {close => (
                  <span className="rd-pick">
                    <button onClick={() => { autoArrange('position'); close() }}>By stage position</button>
                    <button onClick={() => { autoArrange('channel'); close() }}>By Eos channel</button>
                    <button onClick={() => { autoArrange('grid'); close() }}>Neat grid</button>
                  </span>
                )}
              </Pop>
            </>
          )}

          <div className="rd-lx-ms-zoom" role="group" aria-label="Sheet zoom">
            <button className="rd-lx-chip" title="Zoom out" aria-label="Zoom out" onClick={() => setZoom(z => Math.max(0.5, Math.round((z - 0.15) * 100) / 100))}>−</button>
            <button className="rd-lx-chip" title="Reset zoom" onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
            <button className="rd-lx-chip" title="Zoom in" aria-label="Zoom in" onClick={() => setZoom(z => Math.min(1.8, Math.round((z + 0.15) * 100) / 100))}>+</button>
          </div>
        </div>
      </div>

      {editingTile !== null && (
        <div className="rd-lx-tile-edit">
          <span>Editing {editingTile.kind}</span>
          <label>
            Label
            <input type="text" value={editingTile.label ?? ''} onChange={e => updateObject(editingTile.id, { label: e.currentTarget.value })} />
          </label>
          {editingTile.kind === 'group' && (
            <label>
              Group
              <select
                value={editingTile.groupId ? `local:${editingTile.groupId}` : `eos:${editingTile.eosGroup ?? 1}`}
                onChange={e => {
                  const v = e.currentTarget.value
                  if (v.startsWith('local:')) {
                    const id = v.slice(6)
                    const g = lighting.groups.find(entry => entry.id === id)
                    updateObject(editingTile.id, { groupId: id, eosGroup: undefined, label: g?.name ?? editingTile.label })
                  } else {
                    const num = Number(v.slice(4)) || 1
                    const eg = syncedGroups.find(entry => entry.number === num)
                    updateObject(editingTile.id, { groupId: undefined, eosGroup: num, label: eg?.label ?? `Group ${num}` })
                  }
                }}
              >
                {lighting.groups.map(g => <option key={g.id} value={`local:${g.id}`}>{g.name}</option>)}
                {syncedGroups.map(g => <option key={`eos:${g.number}`} value={`eos:${g.number}`}>Eos Group {g.number} — {g.label}</option>)}
                {lighting.groups.length === 0 && syncedGroups.length === 0 && <option value="eos:1">Eos Group 1</option>}
              </select>
            </label>
          )}
          {editingTile.kind === 'palette' && (
            <>
              <label>
                CP #
                <input type="number" min={1} max={99999} value={editingTile.eosPalette ?? 1} onChange={e => updateObject(editingTile.id, { eosPalette: Math.max(1, Number(e.currentTarget.value) || 1) })} />
              </label>
              <span className="rd-lx-swatches">
                {PALETTE_SWATCHES.map(c => (
                  <button key={c} className="rd-lx-swatch" style={{ background: c }} data-on={editingTile.color === c} onClick={() => updateObject(editingTile.id, { color: c })} aria-label={`Swatch ${c}`} />
                ))}
              </span>
            </>
          )}
          {editingTile.kind === 'sub' && (
            <label>
              Sub #
              <input type="number" min={1} max={99999} value={editingTile.eosSub ?? 1} onChange={e => updateObject(editingTile.id, { eosSub: Math.max(1, Number(e.currentTarget.value) || 1) })} />
            </label>
          )}
          {editingTile.kind === 'cue' && (
            <>
              <label>
                List
                <input type="text" value={editingTile.eosCueList ?? '1'} onChange={e => updateObject(editingTile.id, { eosCueList: e.currentTarget.value })} />
              </label>
              <label>
                Cue
                <input type="text" value={editingTile.eosCueNumber ?? ''} onChange={e => updateObject(editingTile.id, { eosCueNumber: e.currentTarget.value })} />
              </label>
            </>
          )}
          {editingTile.kind === 'macro' && (
            <label>
              Macro #
              <input type="number" min={1} max={99999} value={editingTile.eosMacro ?? 1} onChange={e => updateObject(editingTile.id, { eosMacro: Math.max(1, Number(e.currentTarget.value) || 1) })} />
            </label>
          )}
          {editingTile.kind === 'bar' && (
            <label>
              Width
              <input type="number" min={120} max={1400} step={20} value={editingTile.w} onChange={e => updateObject(editingTile.id, { w: Math.max(120, Math.min(1400, Number(e.currentTarget.value) || 400)) })} />
            </label>
          )}
          <button className="rd-btn rd-btn-danger" onClick={() => removeObject(editingTile.id)}>Delete</button>
          <button className="rd-icon-btn" title="Done" onClick={() => setSelectedTileId(null)}><Ico name="x" /></button>
        </div>
      )}

      <div className="rd-lx-viewport">
        <div
          ref={canvasRef}
          className="rd-lx-canvas"
          data-arrange={arrange}
          style={{ width: bounds.w * zoom, height: bounds.h * zoom }}
          onPointerDown={startMarquee}
        >
          <div className="rd-lx-plane" style={{ width: bounds.w, height: bounds.h, transform: `scale(${zoom})` }}>
            {objects.map(obj => {
              const x = dragPreview?.id === obj.id ? dragPreview.x : obj.x
              const y = dragPreview?.id === obj.id ? dragPreview.y : obj.y
              const posStyle: CSSProperties = { left: x, top: y, width: obj.w, height: obj.h }

              if (obj.kind === 'fixture' && obj.fixtureId !== undefined) {
                const fixture = byFixtureId.get(obj.fixtureId)
                const vis = visuals.get(obj.fixtureId)
                if (!fixture || !vis) return null
                const symbol = symbolOfFixture(lighting, fixture)
                return (
                  <button
                    key={obj.id}
                    className="rd-lx-light rd-lx-obj"
                    style={posStyle}
                    data-on={vis.isSelected}
                    data-held={vis.isHeld}
                    data-warn={vis.isWarn}
                    aria-pressed={vis.isSelected}
                    title={vis.title}
                    onPointerDown={e => {
                      if (arrange) startArrangeDrag(e, obj)
                      else startLiveDimDrag(e, fixture, vis.level)
                    }}
                    onClick={() => {
                      if (arrange || suppressedClickRef.current) return
                      onPressFixture(fixture.id)
                    }}
                    onDoubleClick={() => {
                      if (arrange) return
                      onDoubleClickFixture(fixture.id)
                    }}
                  >
                    {fixture.eosChannel !== undefined && <span className="rd-lx-ch">{fixture.eosChannel}</span>}
                    {fixture.gel && <span className="rd-lx-gel">{fixture.gel}</span>}
                    <span className="rd-lx-lens" style={vis.lens}>
                      <FixtureGlyph symbol={symbol} />
                    </span>
                    <span className="rd-lx-name">{fixture.name}</span>
                    <span className="rd-lx-level">{vis.level <= 0.004 ? 'off' : percent(vis.level)}</span>
                  </button>
                )
              }

              if (obj.kind === 'bar') {
                return (
                  <div
                    key={obj.id}
                    className="rd-lx-obj rd-lx-bar"
                    style={posStyle}
                    data-selected={selectedTileId === obj.id}
                    onPointerDown={e => { if (arrange) startArrangeDrag(e, obj) }}
                  >
                    <span className="rd-lx-bar-line" />
                    <span className="rd-lx-bar-label">{obj.label || 'Stage bar'}</span>
                    <span className="rd-lx-bar-line" />
                  </div>
                )
              }

              if (obj.kind === 'label') {
                return (
                  <div
                    key={obj.id}
                    className="rd-lx-obj rd-lx-label"
                    style={posStyle}
                    data-selected={selectedTileId === obj.id}
                    onPointerDown={e => { if (arrange) startArrangeDrag(e, obj) }}
                  >
                    {obj.label || 'Label'}
                  </div>
                )
              }

              if (obj.kind === 'sub') {
                const subNum = obj.eosSub ?? 1
                const liveSub = eos?.subs.find(s => s.number === subNum)
                const val = subLevels[subNum] ?? liveSub?.level ?? 0
                return (
                  <div
                    key={obj.id}
                    className="rd-lx-obj rd-lx-tile rd-lx-sub"
                    style={posStyle}
                    data-selected={selectedTileId === obj.id}
                    onPointerDown={e => { if (arrange) startArrangeDrag(e, obj) }}
                  >
                    <span className="rd-lx-tile-tag">Sub {subNum}</span>
                    <div className="rd-lx-sub-track">
                      <div className="rd-lx-sub-fill" style={{ height: `${Math.round(val * 100)}%` }} />
                      <input
                        type="range"
                        className="rd-lx-sub-range"
                        min={0}
                        max={1}
                        step={0.01}
                        value={val}
                        disabled={arrange}
                        aria-label={obj.label || `Submaster ${subNum}`}
                        onChange={e => {
                          const next = Number(e.currentTarget.value)
                          setSubLevels(prev => ({ ...prev, [subNum]: next }))
                          void eosSetSub(subNum, next)
                        }}
                      />
                    </div>
                    <span className="rd-lx-tile-name">{obj.label || liveSub?.label || `Sub ${subNum}`}</span>
                    <span className="rd-lx-level">{percent(val)}</span>
                  </div>
                )
              }

              const badge =
                obj.kind === 'group' ? (obj.eosGroup ? `Grp ${obj.eosGroup}` : 'Group')
                  : obj.kind === 'palette' ? `CP ${obj.eosPalette ?? 1}`
                    : obj.kind === 'cue' ? `Cue ${obj.eosCueList || '1'}/${obj.eosCueNumber || '—'}`
                      : `Macro ${obj.eosMacro ?? 1}`

              return (
                <button
                  key={obj.id}
                  className="rd-lx-obj rd-lx-tile"
                  data-kind={obj.kind}
                  data-selected={selectedTileId === obj.id}
                  style={posStyle}
                  onPointerDown={e => { if (arrange) startArrangeDrag(e, obj) }}
                  onClick={() => activateTile(obj)}
                >
                  <span className="rd-lx-tile-top">
                    {obj.kind === 'palette' && obj.color && <i className="rd-lx-tile-dot" style={{ background: obj.color }} aria-hidden="true" />}
                    <span className="rd-lx-tile-tag">{badge}</span>
                  </span>
                  <span className="rd-lx-tile-name">{obj.label || badge}</span>
                </button>
              )
            })}

            {marquee !== null && (
              <div
                className="rd-lx-marquee"
                style={{
                  left: Math.min(marquee.x0, marquee.x1),
                  top: Math.min(marquee.y0, marquee.y1),
                  width: Math.abs(marquee.x1 - marquee.x0),
                  height: Math.abs(marquee.y1 - marquee.y0)
                }}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
