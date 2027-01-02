/**
 * Every interval a test file starts, stopped when the file is over.
 *
 * The window never stops its show clock, and should not: it ticks for as long as the app is
 * open. A test that opens the window leaves that tick running, and vitest takes the file's
 * `window` away before its process ends. A tick that lands between the two throws
 * "window is not defined" and fails the whole run with every test passed.
 */
export function trackIntervals(scope: Pick<typeof globalThis, 'setInterval' | 'clearInterval'>): () => void {
  const start = scope.setInterval
  // Taken now: a file that ends on fake timers has another `clearInterval` by then.
  const stop = scope.clearInterval
  const running = new Set<ReturnType<typeof setInterval>>()
  const trackedSetInterval = (...args: Parameters<typeof setInterval>): ReturnType<typeof setInterval> => {
    const id = start(...args)
    running.add(id)
    return id
  }
  scope.setInterval = trackedSetInterval as typeof setInterval
  return () => {
    for (const id of running) stop(id)
    running.clear()
  }
}
