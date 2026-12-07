// The lighting section of the saved form, field by field: what the load funnel's shape check
// reads a file's `lighting` with. Declared the way the rest of the form's shapes are — the
// `satisfies` binds every field to `LightingSettings`, so a field added to the rig and not
// declared here fails to compile — and kept in a module of its own because the rig is.
//
// Bounds are the patch's own: an address is a slot of a universe, a value is a share of a
// parameter's travel. What the walk cannot say — how many fixtures, which words a protocol may
// be — is `lightingRefusal`'s (`./dmx`), which the funnel asks next.

import type { LightingSettings } from './dmx'
import type { ShapeFields } from './workspaceSections'

export const LIGHTING_SHAPE = {
  fixtures: {
    elements: {
      id: 'string',
      name: 'string',
      typeId: 'string',
      mode: 'string',
      universe: { bounded: [1, 63999] },
      address: { bounded: [1, 512] },
      eosChannel: { absent: true, of: { bounded: [1, 99999] } },
      gel: { absent: true, of: 'string' },
      position: { absent: true, of: 'string' },
      symbol: { absent: true, of: 'string' }
    }
  },
  groups: { elements: { id: 'string', name: 'string', fixtureIds: { items: 'string' } } },
  types: {
    elements: {
      id: 'string',
      name: 'string',
      manufacturer: 'string',
      source: 'string',
      modes: {
        elements: {
          name: 'string',
          channels: { bounded: [1, 512] },
          params: {
            elements: {
              key: 'string',
              label: 'string',
              kind: 'string',
              offset: { bounded: [0, 511] },
              fineOffset: { nothing: true, of: { bounded: [0, 511] } },
              home: { bounded: [0, 1] },
              functions: { absent: true, of: { elements: { name: 'string', from: { bounded: [0, 1] } } } }
            }
          }
        }
      }
    }
  },
  outputs: {
    elements: {
      id: 'string',
      universe: { bounded: [1, 63999] },
      protocol: 'string',
      transport: 'string',
      address: 'string',
      wireUniverse: { bounded: [0, 63999] },
      priority: { bounded: [0, 200] },
      enabled: 'boolean'
    }
  },
  inputs: {
    elements: {
      id: 'string',
      protocol: 'string',
      wireUniverse: { bounded: [0, 63999] },
      universe: { bounded: [1, 63999] },
      merge: 'boolean',
      enabled: 'boolean'
    }
  },
  sync: 'boolean',
  syncUniverse: { bounded: [1, 63999] },
  panic: 'string',
  eos: {
    absent: true,
    of: {
      enabled: 'boolean',
      host: 'string',
      transport: 'string',
      port: { bounded: [1, 65535] },
      rxPort: { bounded: [1, 65535] },
      user: { bounded: [0, 999] },
      syncLevels: 'boolean'
    }
  },
  sheets: {
    absent: true,
    of: {
      elements: {
        id: 'string',
        name: 'string',
        objects: {
          elements: {
            id: 'string',
            kind: 'string',
            x: { bounded: [-4000, 4000] },
            y: { bounded: [-4000, 4000] },
            w: { bounded: [20, 1600] },
            h: { bounded: [20, 1600] },
            rotation: { absent: true, of: { bounded: [-360, 360] } },
            label: { absent: true, of: 'string' },
            color: { absent: true, of: 'string' },
            fixtureId: { absent: true, of: 'string' },
            groupId: { absent: true, of: 'string' },
            eosGroup: { absent: true, of: { bounded: [1, 99999] } },
            eosPalette: { absent: true, of: { bounded: [1, 99999] } },
            eosSub: { absent: true, of: { bounded: [1, 99999] } },
            eosCueList: { absent: true, of: 'string' },
            eosCueNumber: { absent: true, of: 'string' },
            eosMacro: { absent: true, of: { bounded: [1, 99999] } }
          }
        }
      }
    }
  }
} as const satisfies ShapeFields<LightingSettings>
