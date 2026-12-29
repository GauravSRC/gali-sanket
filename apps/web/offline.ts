// Registration can resolve before the offline files finish downloading.
// A failed first install goes redundant without ever resolving serviceWorker.ready.
export function registerOffline(unavailable: () => void) {
  let stopped = false
  let attempts = 0
  let timer: number | undefined
  let installing: ServiceWorker | undefined

  function detach() {
    installing?.removeEventListener('statechange', inspect)
    installing = undefined
    window.removeEventListener('online', start)
    window.clearTimeout(timer)
  }

  function retry() {
    detach()
    if (stopped) return
    if (attempts >= 3) return unavailable()
    if (navigator.onLine) timer = window.setTimeout(start, attempts * 1000)
    else window.addEventListener('online', start, { once: true })
  }

  function inspect() {
    if (installing?.state === 'activated') detach()
    else if (installing?.state === 'redundant') retry()
  }

  async function start() {
    if (stopped) return
    attempts++
    try {
      const registration = await navigator.serviceWorker.register('/sw.js', {
        scope: '/',
      })
      if (stopped || !registration || registration.active) return
      installing = registration.installing ?? registration.waiting ?? undefined
      if (!installing) return retry()
      installing.addEventListener('statechange', inspect)
      inspect()
    } catch {
      retry()
    }
  }

  void start()
  return () => {
    stopped = true
    detach()
  }
}
