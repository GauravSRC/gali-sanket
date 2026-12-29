import { createRoot } from 'react-dom/client'
import { useEffect, useState, useMemo } from 'react'
import {
  BrowserRouter,
  Routes,
  Route,
  NavLink,
  Link,
  useLocation,
} from 'react-router-dom'
import {
  Map,
  Route as Way,
  ClipboardPlus,
  ChartNoAxesCombined,
  Settings,
  Building2,
  ScanLine,
  Layers,
  Sun,
  Moon,
  PanelLeft,
  Inbox,
} from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  type Activity,
  meta,
  type Role,
  type EvidenceAsset,
  type Operation,
} from '@gali/domain'
import type { Config, VisitPlan, Task } from '@gali/planner'
import { demo, graph } from '../../data/demo/grid'
import { Store, project } from './store'
import { agesFor, candidates, ctx, useApp, download } from './state'
import { Plan, Home, Coverage } from './Plan'
import './style.css'
import { type Identity, connect } from './cloud'
import Field from './Field'
import { comparePlans } from './compare'
import Workspace from './Workspace'
import Evidence from './Evidence'
import Center, { clearModelCache } from './Center'
const links = [
  ['/demo', 'Inspection desk', 'निरीक्षण', Map],
  ['/plan', 'Shift planner', 'योजना', Way],
  ['/report', 'New report', 'नई रिपोर्ट', ClipboardPlus],
  ['/records', 'Records', 'अभिलेख', Inbox],
  ['/coverage', 'Coverage', 'कवरेज', Layers],
  ['/evidence', 'Evidence', 'मूल्यांकन', ChartNoAxesCombined],
  ['/model-center', 'Model center', 'मॉडल', ScanLine],
  ['/workspace', 'Workspace', 'कार्यक्षेत्र', Building2],
  ['/settings', 'Settings', 'सेटिंग्स', Settings],
] as const
function Records() {
  const { issues, results, t } = useApp()
  return (
    <>
      <h1>{t('Records', 'अभिलेख')}</h1>
      {issues.map((i) => (
        <p className="panel" key={i.id}>
          <Link to={'/review/' + i.id}>{i.description}</Link> · {i.status} ·{' '}
          {i.reports} reports {i.duplicate ? '· linked' : ''}
        </p>
      ))}
      {results
        .filter((r) => !issues.some((i) => i.id === r.issue))
        .map((r) => (
          <p key={r.id}>
            <Link to={'/review/' + r.issue}>
              {r.scope} · {r.finding}
            </Link>
          </p>
        ))}
    </>
  )
}
function SettingsPage() {
  const { db, queue, sync, local, notify } = useApp()
  const [usage, set] = useState(0),
    [reduce, toggle] = useState(document.body.classList.contains('reduced'))
  useEffect(() => {
    navigator.storage?.estimate().then((x) => set(x.usage || 0))
  }, [])
  return (
    <section className="panel narrow">
      <h1>Settings</h1>
      <p>Language and theme are in the top bar.</p>
      <label className="check">
        <input
          type="checkbox"
          checked={reduce}
          onChange={(e) => {
            toggle(e.target.checked)
            document.body.classList.toggle('reduced', e.target.checked)
            localStorage.setItem('reduce', String(e.target.checked))
          }}
        />
        Reduce motion
      </label>
      <h2>Storage · {(usage / 1e6).toFixed(2)} MB on this origin</h2>
      <p>
        Offline access needs a first online load. Use a private device. Local
        originals remain on this device until cleared. Clearing erases unsent
        work for this account and workspace. Cloud copies require separate
        removal.
      </p>
      <div className="row">
        <button
          onClick={async () =>
            download('drafts.json', {
              drafts: await db.drafts.toArray(),
              queue,
            })
          }
        >
          Export drafts
        </button>
        <button
          onClick={async () => {
            if (
              confirm(
                'Delete all local work in this workspace, including unsent records?',
              )
            ) {
              await db.delete()
              location.reload()
            }
          }}
        >
          Clear local records
        </button>
        <button
          onClick={async () => {
            try {
              await clearModelCache()
              notify('Model cache cleared')
            } catch {
              notify('Model cache unavailable in this browser')
            }
          }}
        >
          Clear model cache
        </button>
      </div>
      <h2>Capabilities</h2>
      <p>
        Supabase ·{' '}
        {local
          ? import.meta.env.VITE_SUPABASE_URL
            ? 'configured, local mode'
            : 'unconfigured'
          : 'signed in'}
        <br />
        Gemini · consent required per request, server checks availability
        <br />
        Planner · local worker · map bundled ·{' '}
        <Link to="/model-center">Check model status</Link>
      </p>
      <button onClick={sync}>Sync now</button>
      {queue.map((o) => (
        <p key={o.id}>
          {o.event.kind} · {o.state} {o.error}{' '}
          {o.state === 'conflict' && (
            <Link to={'/review/' + o.event.target}>Review latest revision</Link>
          )}
        </p>
      ))}
    </section>
  )
}
function Shell({
  identity,
  change,
}: {
  identity?: Identity
  change: (x?: Identity) => void
}) {
  const db = useMemo(() => new Store(identity?.space, identity?.id), [identity])
  const role: Role = identity?.role ?? 'owner',
    local = db.space === demo
  const events = useLiveQuery(() => db.log.orderBy('created').toArray(), [db]),
    queue = useLiveQuery(() => db.queue.toArray(), [db])
  const [hi, lang] = useState(localStorage.lang === 'hi'),
    [dark, theme] = useState(localStorage.theme === 'dark'),
    [online, net] = useState(navigator.onLine),
    [toast, notify] = useState(''),
    [mini, collapse] = useState(false)
  const [config, set] = useState<Config>({
      speed: 14,
      budget: 60,
      start: 13,
      open: false,
      reserve: 0.2,
      seed: 2026,
    }),
    [adjust, modify] = useState<Record<string, Partial<Task>>>({}),
    [plans, show] = useState<VisitPlan[]>([]),
    [solving, busy] = useState(true)
  const { issues, results } = useMemo(
    () => project(db.space, events || []),
    [db, events],
  )
  const ages = useMemo(() => agesFor(results, local), [results, local]),
    tasks = useMemo(
      () => candidates(issues, ages, adjust),
      [issues, ages, adjust],
    )
  const { pathname } = useLocation()
  const t = (en: string, h: string) => (hi ? h : en)
  useEffect(() => {
    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
      let active = true
      async function register() {
        try {
          await navigator.serviceWorker.register('/sw.js', { scope: '/' })
        } catch {
          if (active)
            notify(
              'Offline startup unavailable. Reconnect and reload before going offline.',
            )
        }
      }
      void register()
      return () => {
        active = false
      }
    }
  }, [])
  const sync = async () => {
    if (!identity) {
      notify('Local demo · no cloud connection')
      return
    }
    try {
      await connect(db, identity)
      const rejected = await db.queue
        .where('state')
        .notEqual('acknowledged')
        .count()
      notify(
        rejected ? 'Unsent changes · see Settings' : 'Server records refreshed',
      )
    } catch (e) {
      notify(String(e))
    }
  }
  useEffect(() => {
    db.recover().then(() => {
      if (identity && navigator.onLine) void sync()
    })
    const f = () => net(navigator.onLine)
    window.addEventListener('online', f)
    window.addEventListener('offline', f)
    return () => {
      window.removeEventListener('online', f)
      window.removeEventListener('offline', f)
    }
  }, [db])
  useEffect(() => {
    if (!events) return
    busy(true)
    let worker: Worker | undefined
    let active = true
    const stop = () => {
      active = false
      clearTimeout(timer)
      worker?.terminate()
    }
    // This small graph also fits on the page if the worker script cannot load.
    const fallback = () => {
      if (!active) return
      stop()
      try {
        show(comparePlans(graph, tasks, config))
      } catch {
        show([])
        notify(
          'Unable to calculate a route. Check the shift settings and try again.',
        )
      } finally {
        busy(false)
      }
    }
    const timer = window.setTimeout(fallback, 4000)
    try {
      worker = new Worker(new URL('./plan.worker.ts', import.meta.url), {
        type: 'module',
      })
      worker.onmessage = (e) => {
        if (!active) return
        if (e.data.error) return fallback()
        stop()
        show(e.data.plans)
        busy(false)
      }
      worker.onmessageerror = fallback
      worker.onerror = (e) => {
        e.preventDefault()
        fallback()
      }
      worker.postMessage({ graph, tasks, config })
    } catch {
      fallback()
    }
    return stop
  }, [tasks, config, events])
  useEffect(() => {
    if (toast) {
      const id = setTimeout(() => notify(''), 5200)
      return () => clearTimeout(id)
    }
  }, [toast])
  useEffect(() => {
    document.documentElement.lang = hi ? 'hi' : 'en'
    localStorage.lang = hi ? 'hi' : 'en'
    document.body.classList.toggle('dark', dark)
    localStorage.theme = dark ? 'dark' : 'light'
    document.body.classList.toggle('reduced', localStorage.reduce === 'true')
  }, [hi, dark])
  useEffect(() => {
    window.scrollTo(0, 0)
    document.querySelector('main')?.focus()
  }, [pathname])
  async function save(
    input: Pick<Activity, 'kind' | 'body' | 'target' | 'reason'>,
    asset?: EvidenceAsset,
  ) {
    const expected = Math.max(
      issues.find((i) => i.id === input.target)?.revision ?? 0,
      ...(events ?? [])
        .filter((e) => e.target === input.target)
        .map((e) => e.revision),
    )
    const op = { ...meta(db.space, db.actor), ...input, expected }
    await db.save(op, asset ? { ...asset, id: op.id } : undefined)
    notify(
      local
        ? t('Saved locally · no cloud sync', 'स्थानीय रूप से सहेजा गया')
        : 'Saved locally · pending sync',
    )
    return op.id
  }
  return (
    <ctx.Provider
      value={{
        db,
        local,
        role,
        hi,
        t,
        issues,
        results,
        queue: queue ?? ([] as Operation[]),
        online,
        events: events || [],
        notify,
        sync,
        save,
        config,
        plans,
        solving,
        ages,
        tasks,
        update: (x) => {
          busy(true)
          set({ ...config, ...x })
        },
        edit: (id, x) => {
          busy(true)
          modify({ ...adjust, [id]: { ...adjust[id], ...x } })
        },
      }}
    >
      <div
        className={
          'layout ' +
          (mini ? 'mini ' : '') +
          (pathname === '/' ? 'landing' : '')
        }
      >
        <header>
          <Link className="brand" to="/">
            <img src="/mark.svg" width="38" alt="" />
            GaliSanket <span>गली संकेत</span>
          </Link>
          <div className="row">
            <span className="status">
              {local
                ? t('Illustrative · local', 'उदाहरण · स्थानीय')
                : role + ' · demo grid'}{' '}
              · {online ? t('Online', 'ऑनलाइन') : t('Offline', 'ऑफ़लाइन')}
            </span>
            <button onClick={() => lang(!hi)}>{hi ? 'EN' : 'हिन्दी'}</button>
            <button aria-label="Switch theme" onClick={() => theme(!dark)}>
              {dark ? <Sun /> : <Moon />}
            </button>
            {!local && <button onClick={sync}>Sync now</button>}
          </div>
        </header>
        <nav>
          <button
            aria-label="Collapse navigation"
            onClick={() => collapse(!mini)}
          >
            <PanelLeft />
          </button>
          {links.map(([url, en, h, Icon]) => (
            <NavLink key={url} to={url} title={t(en, h)} aria-label={t(en, h)}>
              <Icon />
              <span>{t(en, h)}</span>
            </NavLink>
          ))}
        </nav>
        <main tabIndex={-1}>
          {events && queue ? (
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/demo" element={<Plan />} />
              <Route path="/plan" element={<Plan full />} />
              <Route path="/coverage" element={<Coverage />} />
              {['/report', '/inspect/:id', '/review/:id'].map((path) => (
                <Route
                  key={path}
                  path={path}
                  element={<Field key={pathname} />}
                />
              ))}
              <Route path="/records" element={<Records />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route
                path="/workspace"
                element={<Workspace identity={identity} change={change} />}
              />
              <Route path="/evidence" element={<Evidence />} />
              <Route path="/model-center" element={<Center />} />
              <Route path="*" element={<Link to="/">Return home</Link>} />
            </Routes>
          ) : (
            <p>Opening local records…</p>
          )}
        </main>
        {toast && (
          <div role="status" className="toast" onClick={() => notify('')}>
            {toast}
          </div>
        )}
      </div>
    </ctx.Provider>
  )
}
function App() {
  const [identity, change] = useState<Identity>()
  return (
    <BrowserRouter>
      <Shell
        key={identity?.id ? identity.id + identity.space : 'local'}
        identity={identity}
        change={change}
      />
    </BrowserRouter>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
