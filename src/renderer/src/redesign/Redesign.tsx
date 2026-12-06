import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import '@fontsource/atkinson-hyperlegible-next/latin-400.css'
import '@fontsource/atkinson-hyperlegible-next/latin-500.css'
import '@fontsource/atkinson-hyperlegible-next/latin-600.css'
import '@fontsource/atkinson-hyperlegible-next/latin-700.css'
import '@fontsource/atkinson-hyperlegible-next/latin-800.css'
import '@fontsource/atkinson-hyperlegible-mono/latin-400.css'
import '@fontsource/atkinson-hyperlegible-mono/latin-600.css'
import '@fontsource/courier-prime/latin-400.css'
import '@fontsource/courier-prime/latin-700.css'
import { useStore } from '../store'
import { cuesOfList } from '../../../shared/cueLists'
import { FILE_MENU, type FileMenuAction, type FileMenuItem } from '../../../shared/fileMenu'
import {
  useWorkspace, openDemoWorkspace, exportShowBundle, importShowBundle, mergeAnotherShow
} from '../hooks/useWorkspace'
import { useCueEngine, useKeyboard } from '../hooks/useCueEngine'
import { openLogsFolder } from '../hooks/useLogFile'
import { cueEngine } from '../engine/CueEngine'
import { formatShortcut } from '../utils/shortcuts'
import { openQLabImport } from '../components/qlab/qlabImport'
import { Cart, ListSwitch } from './Lists'
import { Notices, PlaybackNote } from './Notices'
import { Ico, StopGlyph, type IconName } from './icons'
import { buildOrder, pressOfCue, standbyPress, type Order } from './presses'
import { trouble, useChecks, type Check } from './checks'
import { RunningOrder } from './RunningOrder'
import { CuePanel } from './CuePanel'
import { ShowView } from './ShowView'
import { useNav, type View } from './nav'
import { useMenuKeys, useOpenThingsOwnKeys } from './keys'
import { SoundKey, SoundSheet } from './Sound'
import { Settings } from './Settings'
import { Script } from './Script'
import { Lights } from './Lights'
import { Mics } from './Mics'
import { Packs } from './Packs'
import { Activity } from './Activity'
import { Screens } from './Screens'
import { FileSheets } from './FileSheets'
import './redesign.css'

type Mode = 'build' | 'rehearse' | 'show'

const DARK_KEY = 'cuerunner.rd.buildDark'


function stored(key: string): boolean {
  try { return localStorage.getItem(key) === 'true' } catch { return false }
}

const VIEWS: Array<{ id: View; icon: IconName; label: string }> = [
  { id: 'order', icon: 'list', label: 'Order' },
  { id: 'script', icon: 'book', label: 'Script' },
  { id: 'mics', icon: 'mic', label: 'Mics' },
  { id: 'wireless', icon: 'radio', label: 'Packs' },
  { id: 'lights', icon: 'light', label: 'Lights' },
  { id: 'screens', icon: 'screen', label: 'Screens' }
]

// The window's own menu leaves out what the rail already holds (the show's setup is the Mics
// and Packs pages, Settings is the gear), and says the rest in the redesign's words.
const MENU = FILE_MENU.filter((entry, index, all) => {
  if (entry === 'separator') return all.slice(index + 1).some(later => later !== 'separator' && later.action !== 'show-settings' && later.action !== 'settings')
  return entry.action !== 'show-settings' && entry.action !== 'settings'
})
const LABELS: Partial<Record<FileMenuAction, string>> = {
  'new': 'New show',
  'open': 'Open…',
  'open-demo': 'Open the demo show',
  'save': 'Save',
  'save-as': 'Save as…',
  'history': 'History…',
  'compare': 'Compare with another show…',
  'merge': 'Merge another show in…',
  'export-bundle': 'Pack the show to hand over…',
  'import-bundle': 'Open a packed show…',
  'import-qlab': 'Bring in a QLab show…',
  'report-problem': 'Report a problem…',
  'open-logs': 'Open the logs folder'
}

/** The mark, the file menu behind it, and the show's name. */
function FileMenu({ onSettings, onClassic }: { onSettings: () => void; onClassic: () => void }) {
  const { workspaceName, workspacePath, isDirty, newWorkspace, openWorkspace, openRecent, save, saveAs, setWorkspaceName } = useWorkspace()
  const go = useNav(s => s.go)
  const openChanges = useStore(s => s.openChanges)
  const openReport = useStore(s => s.openReport)
  const [open, setOpen] = useState(false)
  const [naming, setNaming] = useState(false)
  const [recent, setRecent] = useState<string[]>([])
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => { if (open) void window.cuerunner.workspace.recent().then(setRecent) }, [open])
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent): void => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])
  useMenuKeys(open, () => setOpen(false), ref)

  useEffect(() => {
    const handler = (e: KeyboardEvent): void => {
      if (!(e.metaKey || e.ctrlKey)) return
      if (e.key === 's' && e.shiftKey) { e.preventDefault(); void saveAs() }
      else if (e.key === 's') { e.preventDefault(); void save() }
      else if (e.key === 'o') { e.preventDefault(); void openWorkspace() }
      else if (e.key === 'n') { e.preventDefault(); void newWorkspace() }
      else if (e.key === ',') { e.preventDefault(); onSettings() }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [save, saveAs, openWorkspace, newWorkspace, onSettings])

  const actions: Record<FileMenuAction, () => unknown> = {
    'new': newWorkspace,
    'open': openWorkspace,
    'open-demo': openDemoWorkspace,
    'save': save,
    'save-as': saveAs,
    'history': () => openChanges('history'),
    'compare': () => openChanges('compare'),
    'merge': mergeAnotherShow,
    'export-bundle': exportShowBundle,
    'import-bundle': importShowBundle,
    'import-qlab': openQLabImport,
    'report-problem': openReport,
    'open-logs': () => openLogsFolder(),
    // The show's own setup is the Mics and Packs pages; the menu bar's item lands on the first.
    'show-settings': () => go('mics'),
    'settings': onSettings
  }
  const actionsRef = useRef(actions)
  actionsRef.current = actions
  useEffect(() => window.cuerunner.app.onMenuAction(action => {
    if (action in actionsRef.current) void actionsRef.current[action as FileMenuAction]()
  }), [])

  const run = (action: () => unknown): void => { setOpen(false); void action() }
  return (
    <div className="rd-file" ref={ref}>
      <button className="rd-mark" onClick={() => setOpen(value => !value)} title="File" aria-expanded={open}>
        <i /><i />
      </button>
      {naming ? (
        <input
          className="rd-showname-input" defaultValue={workspaceName} autoFocus
          onFocus={e => e.currentTarget.select()}
          onBlur={e => { const next = e.currentTarget.value.trim(); if (next && next !== workspaceName) setWorkspaceName(next); setNaming(false) }}
          onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setNaming(false) }}
        />
      ) : (
        <button className="rd-showname" onDoubleClick={() => setNaming(true)} onClick={() => setOpen(value => !value)}
          title={workspacePath ?? 'Not saved yet'}>
          {workspaceName}{isDirty && <i className="rd-dirty" />}
        </button>
      )}
      {open && (
        <div className="rd-menu rd-file-menu">
          {MENU.map((entry, index) => entry === 'separator'
            ? <hr key={index} />
            : (
              <button key={entry.action} data-action={entry.action} onClick={() => run(actions[(entry as FileMenuItem).action])}>
                <span>{LABELS[entry.action] ?? entry.label}</span>
                {entry.accelerator && <kbd>{formatShortcut(entry.accelerator.replace('CmdOrCtrl', 'Mod'))}</kbd>}
              </button>
            ))}
          {recent.length > 0 && <hr />}
          {recent.slice(0, 5).map(path => (
            <button key={path} onClick={() => run(() => openRecent(path))} title={path}><span>{path.split(/[\\/]/).pop()}</span></button>
          ))}
          <hr />
          <button onClick={() => run(onClassic)}><span>Classic view</span></button>
        </div>
      )}
    </div>
  )
}

/** The time of day, for the booth. */
function Clock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])
  return <span className="rd-clock">{String(now.getHours()).padStart(2, '0')}:{String(now.getMinutes()).padStart(2, '0')}</span>
}

/** The pre-show check: everything the app knows that could spoil tonight, in one list. */
function CheckSheet({ checks, onClose }: { checks: Check[]; onClose: () => void }) {
  const count = trouble(checks)
  const groups = [...new Set(checks.map(check => check.group))]
  useEffect(() => {
    const key = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); onClose() } }
    document.addEventListener('keydown', key, true)
    return () => document.removeEventListener('keydown', key, true)
  }, [onClose])
  return (
    <div className="rd-veil" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="rd-check" role="dialog" aria-label="Check the show">
        <header data-ok={count === 0}>
          <Ico name={count === 0 ? 'check' : 'warn'} />
          <h2>{count === 0 ? 'Ready' : count === 1 ? '1 thing to look at' : `${count} things to look at`}</h2>
          <button className="rd-icon-btn" onClick={onClose} title="Close"><Ico name="x" /></button>
        </header>
        <div className="rd-check-list">
          {groups.map(group => (
            <section key={group}>
              <h3>{group}</h3>
              {checks.filter(check => check.group === group).map(check => (
                <div className="rd-ck" key={check.id} data-level={check.level}>
                  <Ico name={check.level === 'ok' ? 'check' : 'warn'} />
                  <div><b>{check.title}</b>{check.detail && <p>{check.detail}</p>}</div>
                  {check.action && <button className="rd-btn" onClick={() => { check.action?.run(); onClose() }}>{check.action.label}</button>}
                </div>
              ))}
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}

/** GO, and the few presses beside it. One of these is on screen whatever else is. */
function Transport({ order, big }: { order: Order; big: boolean }) {
  const { go: fire, stop, panic, togglePause } = useCueEngine()
  const running = useStore(s => s.running)
  const selectedId = useStore(s => s.selectedId)
  const select = useStore(s => s.select)
  const held = cueEngine.isHeld()
  const next = standbyPress(order, selectedId)
  // Standing on a heading, GO fires the press under it rather than spending itself on the
  // heading. The engine fires what is selected, so the selection steps down first.
  const orderRef = useRef(order)
  orderRef.current = order
  const go = useCallback((): void => {
    const state = useStore.getState()
    const press = standbyPress(orderRef.current, state.selectedId)
    if (press !== null && pressOfCue(orderRef.current, state.selectedId) === null) state.select(press.id)
    fire()
  }, [fire])
  useOpenThingsOwnKeys()
  useKeyboard(go, stop, panic, togglePause)
  const at = next === null ? order.presses.length : order.presses.indexOf(next)
  return (
    <footer className="rd-desk" data-big={big}>
      <div className="rd-desk-side">
        <button className="rd-key" onClick={() => select(order.presses[Math.max(0, at - 1)]?.id ?? null)} title="Stand on the press before" disabled={at <= 0}>
          <Ico name="up" />
        </button>
        <button className="rd-key" onClick={() => select(order.presses[at + 1]?.id ?? null)} title="Stand on the press after" disabled={at >= order.presses.length - 1}>
          <Ico name="dn" />
        </button>
        <button className="rd-key rd-key-word" onClick={togglePause} disabled={running.size === 0} data-held={held} title="Hold everything where it is (P)">
          {held ? 'Resume' : 'Pause'}
        </button>
        <PlaybackNote />
      </div>
      <button className="rd-go" onClick={go} disabled={next === null} title="Space">
        <b>GO</b>
        <span>
          <em>{next === null ? 'End of the show' : `${next.head.number}  ${next.head.name || 'untitled'}`}</em>
          {big && <kbd>Space</kbd>}
        </span>
      </button>
      <div className="rd-desk-side rd-desk-right">
        <SoundKey />
        <button className="rd-key rd-key-word rd-key-stop" onClick={stop} title="Stop everything (Esc). Shift+Esc cuts dead.">
          <StopGlyph />Stop{big && <kbd>Esc</kbd>}
        </button>
      </div>
    </footer>
  )
}

interface Props {
  showMode: boolean
  toggleShowMode: () => void
  onClassic: () => void
}

/**
 * The redesigned window. Three modes for the three things done with a show — building it,
 * rehearsing it, running it — over the same store, engine and showfile as the classic one.
 */
export function Redesign({ showMode, toggleShowMode, onClassic }: Props) {
  const cues = useStore(s => s.cues)
  const activeListId = useStore(s => s.activeListId)
  const cueLists = useStore(s => s.cueLists)
  const select = useStore(s => s.select)
  const undo = useStore(s => s.undo)
  const redo = useStore(s => s.redo)
  const canUndo = useStore(s => s.past.length > 0)
  const canRedo = useStore(s => s.future.length > 0)

  const [rehearse, setRehearse] = useState(false)
  const view = useNav(s => s.view)
  const setView = useNav(s => s.go)
  const sheet = useNav(s => s.sheet)
  const openSheet = useNav(s => s.openSheet)
  const [buildDark, setBuildDark] = useState(() => stored(DARK_KEY))
  const [curtain, setCurtain] = useState(false)
  const [checkOpen, setCheckOpen] = useState(false)

  const mode: Mode = showMode ? 'show' : rehearse ? 'rehearse' : 'build'
  const dark = mode !== 'build' || buildDark

  useEffect(() => { try { localStorage.setItem(DARK_KEY, String(buildDark)) } catch { /* the default is fine */ } }, [buildDark])
  // The classic panels and dialogs read the app's own tokens off the page; in the light
  // they are given light values there (redesign.css).
  useEffect(() => {
    document.body.classList.toggle('rd-light', !dark)
    document.body.classList.add('rd-on')
    return () => { document.body.classList.remove('rd-light', 'rd-on') }
  }, [dark])

  const apply = useCallback((next: Mode) => {
    setRehearse(next === 'rehearse')
    if ((next === 'show') !== showMode) toggleShowMode()
  }, [showMode, toggleShowMode])
  const setMode = (next: Mode): void => {
    if (next === mode) return
    const crossing = dark !== (next !== 'build' || buildDark)
    if (!crossing) { apply(next); return }
    // House lights: the window goes to black and comes back as the other room.
    setCurtain(true)
    setTimeout(() => { apply(next); setCurtain(false) }, 360)
  }

  const order = useMemo(() => buildOrder(cuesOfList(cues, activeListId)), [cues, activeListId])
  // Running a show, the standby never rests on a heading: when a GO from anywhere (the desk, a
  // remote) leaves it there, it steps down to the press underneath.
  const standingOn = useStore(s => s.selectedId)
  useEffect(() => {
    if (mode === 'build' || standingOn === null || pressOfCue(order, standingOn) !== null) return
    const press = standbyPress(order, standingOn)
    if (press !== null) select(press.id)
  }, [mode, order, standingOn, select])
  // A page asked for from the dark room (a check's "Fix it") is a page of the Build room.
  const leave = useRef(() => {})
  leave.current = () => { if (mode !== 'build') apply('build') }
  useEffect(() => useNav.subscribe((state, before) => { if (state.view !== before.view || state.asked !== before.asked) leave.current() }), [])
  const showCue = useCallback((cueId: string) => {
    if (showMode) toggleShowMode()
    setRehearse(false)
    setView('order')
    select(cueId)
  }, [showMode, toggleShowMode, select, setView])
  const checks = useChecks(showCue)
  const troubles = trouble(checks)

  const activeIsCart = cueLists.find(list => list.id === activeListId)?.cart === true
  const main = (() => {
    switch (view) {
      case 'order':
        return (
          <>
            <ListSwitch />
            {activeIsCart ? <Cart /> : <RunningOrder order={order} />}
          </>
        )
      case 'script': return <Script />
      case 'mics': return <Mics />
      case 'lights': return <Lights />
      case 'wireless': return <Packs />
      case 'screens': return <Screens />
      case 'activity': return <Activity />
      case 'settings': return <Settings />
    }
  })()

  return (
    <div className={`rd ${dark ? 'rd-dark' : 'rd-light'}`} data-mode={mode}>
      <Notices showMode={showMode} />
      <header className="rd-bar">
        <FileMenu onSettings={() => setView('settings')} onClassic={onClassic} />
        <div className="rd-modes" role="tablist" aria-label="Mode">
          {(['build', 'rehearse', 'show'] as Mode[]).map(entry => (
            <button key={entry} role="tab" aria-selected={mode === entry} onClick={() => setMode(entry)}>
              {entry === 'show' && mode === 'show' && <Ico name="lock" />}
              {entry[0].toUpperCase() + entry.slice(1)}
            </button>
          ))}
        </div>
        <div className="rd-bar-right">
          {mode === 'build' ? (
            <>
              <button className="rd-icon-btn" onClick={undo} disabled={!canUndo} title="Undo"><Ico name="undo" /></button>
              <button className="rd-icon-btn" onClick={redo} disabled={!canRedo} title="Redo"><Ico name="redo" /></button>
              <button className="rd-icon-btn" onClick={() => setBuildDark(value => !value)} title={buildDark ? 'Light' : 'Dark'}>
                <Ico name={buildDark ? 'sun' : 'moon'} />
              </button>
            </>
          ) : <Clock />}
          <button className="rd-lamp" data-trouble={troubles > 0} onClick={() => setCheckOpen(true)} title="Check the show">
            <i />{troubles > 0 ? `${troubles} to check` : mode === 'build' ? 'Check' : 'Ready'}
          </button>
        </div>
      </header>

      {mode === 'build' ? (
        <div className="rd-build" data-view={view}>
          <nav className="rd-rail" aria-label="Parts of the show">
            {VIEWS.map(entry => (
              <button key={entry.id} data-on={view === entry.id} onClick={() => setView(entry.id)}>
                <Ico name={entry.icon} /><span>{entry.label}</span>
              </button>
            ))}
            <div className="rd-rail-foot">
              <button data-on={view === 'activity'} onClick={() => setView('activity')} title="Activity: what is connected and what happened"><Ico name="pulse" /></button>
              <button data-on={view === 'settings'} onClick={() => setView('settings')} title="Settings"><Ico name="gear" /></button>
            </div>
          </nav>
          <main className="rd-main" data-view={view}>{main}</main>
          {view === 'order' && cues.length > 0 && <CuePanel order={order} />}
        </div>
      ) : (
        <div className="rd-room">
          <ListSwitch locked />
          {activeIsCart ? <Cart locked /> : <ShowView order={order} rehearse={mode === 'rehearse'} />}
        </div>
      )}

      <Transport order={order} big={mode !== 'build'} />
      {checkOpen && <CheckSheet checks={checks} onClose={() => setCheckOpen(false)} />}
      {sheet === 'sound' && <SoundSheet onClose={() => openSheet(null)} />}
      <FileSheets />
      <div className="rd-curtain" data-down={curtain} />
    </div>
  )
}
