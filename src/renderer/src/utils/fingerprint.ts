/** First four and last two groups of a SHA-256: enough to compare with a receiver's own screen. */
export function shortFingerprint(fingerprint: string): string {
  const groups = fingerprint.split(':')
  return groups.length > 8 ? `${groups.slice(0, 4).join(':')}…${groups.slice(-2).join(':')}` : fingerprint
}
