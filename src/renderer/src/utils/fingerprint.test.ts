import { describe, it, expect } from 'vitest'
import { shortFingerprint } from './fingerprint'

const FINGERPRINT =
  '8D:24:BA:47:B0:EE:13:37:DF:E1:5A:A8:85:9D:D2:D7:7E:68:9D:9F:C4:6A:9C:FF:CB:30:21:12:A1:44:56:F1'

describe('shortFingerprint', () => {
  it('keeps the head and the tail of a SHA-256, which is what a person compares', () => {
    expect(shortFingerprint(FINGERPRINT)).toBe('8D:24:BA:47…56:F1')
  })

  it('leaves a value that is not a fingerprint alone', () => {
    expect(shortFingerprint('AA:BB')).toBe('AA:BB')
  })
})
