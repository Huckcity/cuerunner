const PATHS = {
  list: 'M5 4h9M5 8h9M5 12h9M2 4h.01M2 8h.01M2 12h.01',
  mic: 'M6 3.5a2 2 0 0 1 4 0v4a2 2 0 0 1-4 0zM3.5 7.5a4.5 4.5 0 0 0 9 0M8 12v2.5',
  light: 'M5.5 10.5a4 4 0 1 1 5 0V12h-5zM6.5 14.5h3',
  book: 'M2 3h4.5A1.5 1.5 0 0 1 8 4.5V14a1.5 1.5 0 0 0-1.5-1.5H2zM14 3H9.5A1.5 1.5 0 0 0 8 4.5V14a1.5 1.5 0 0 1 1.5-1.5H14z',
  radio: 'M3 12.5a7 7 0 0 1 0-9M13 3.5a7 7 0 0 1 0 9M5.3 10.5a4 4 0 0 1 0-5M10.7 5.5a4 4 0 0 1 0 5M8 8h.01',
  pulse: 'M1.5 8h3l2-5 3 10 2-5h3',
  log: 'M3 3h10M3 6.3h10M3 9.7h6M3 13h8',
  screen: 'M2 3h12v8H2zM6 14h4M8 11v3',
  check: 'M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM5.2 8.2l2 2 3.7-4',
  warn: 'M8 2l6.5 11.5h-13zM8 6.5v3.2M8 11.7v.1',
  lock: 'M3.5 7h9v7h-9zM5.5 7V5a2.5 2.5 0 0 1 5 0v2',
  undo: 'M5.5 3l-3 3 3 3M2.5 6H10a3.5 3.5 0 0 1 0 7H7',
  redo: 'M10.5 3l3 3-3 3M13.5 6H6a3.5 3.5 0 0 0 0 7h3',
  plus: 'M8 3v10M3 8h10',
  loop: 'M3 8a5 5 0 0 1 9-3l1.5-1.5M13 8a5 5 0 0 1-9 3l-1.5 1.5M12 2v3h-3M4 14v-3h3',
  fade: 'M2 4h3l7 8h2',
  sun: 'M8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM8 1v1.5M8 13.5V15M1 8h1.5M13.5 8H15M3 3l1 1M12 12l1 1M3 13l1-1M12 4l1-1',
  moon: 'M13 9.5A5.5 5.5 0 0 1 6.5 3a5.5 5.5 0 1 0 6.5 6.5z',
  chev: 'M6 3.5L10.5 8 6 12.5',
  down: 'M3.5 6L8 10.5 12.5 6',
  gear: 'M8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4',
  more: 'M3.5 8h.01M8 8h.01M12.5 8h.01',
  up: 'M8 13V3M4 7l4-4 4 4',
  dn: 'M8 3v10M4 9l4 4 4-4',
  x: 'M4 4l8 8M12 4l-8 8',
  copy: 'M5.5 5.5h8v8h-8zM2.5 10.5v-8h8',
  trash: 'M3 4.5h10M6 4.5V3h4v1.5M4.5 4.5l.5 9h6l.5-9',
  eye: 'M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8zM8 6.3a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4z',
  speaker: 'M2.5 6h2.5l3.5-3v10L5 10H2.5zM11 5.5a3.5 3.5 0 0 1 0 5M12.8 3.5a6.3 6.3 0 0 1 0 9',
  battery: 'M2 5h10.5v6H2zM12.5 7h1.5v2h-1.5',
  pin: 'M8 14.5S3.5 10 3.5 6.5a4.5 4.5 0 0 1 9 0C12.5 10 8 14.5 8 14.5zM8 5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z',
  search: 'M7 2.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zM10.3 10.3l3.2 3.2',
  refresh: 'M13 8a5 5 0 1 1-1.6-3.7M13 2.5v3h-3',
  folder: 'M2 4h4l1.5 1.5H14V13H2z',
  power: 'M8 2v6M4.6 4.2a5 5 0 1 0 6.8 0',
  send: 'M2 8l11.5-5-4 11-2.2-4.3zM7.3 9.7L13.5 3',
  user: 'M8 2.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM3 14a5 5 0 0 1 10 0',
  link: 'M6.8 9.2a2.6 2.6 0 0 0 3.7 0l2.2-2.2a2.6 2.6 0 0 0-3.7-3.7l-.8.8M9.2 6.8a2.6 2.6 0 0 0-3.7 0L3.3 9a2.6 2.6 0 0 0 3.7 3.7l.8-.8',
  tablet: 'M3.5 2h9v12h-9zM7.5 12h1',
  clock: 'M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM8 4.5V8l2.5 1.5'
} as const

export type IconName = keyof typeof PATHS

/** The redesign's own glyphs: one stroke weight, drawn on the cue icons' 16 px grid. */
export function Ico({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg className={className ? `rd-ico ${className}` : 'rd-ico'} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} />
    </svg>
  )
}

export function PlayGlyph({ className }: { className?: string }) {
  return (
    <svg className={className ? `rd-ico rd-ico-fill ${className}` : 'rd-ico rd-ico-fill'} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M4.5 2.5v11l9-5.5z" />
    </svg>
  )
}

export function StopGlyph({ className }: { className?: string }) {
  return (
    <svg className={className ? `rd-ico rd-ico-fill ${className}` : 'rd-ico rd-ico-fill'} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <rect x="3.5" y="3.5" width="9" height="9" rx="1.5" />
    </svg>
  )
}
