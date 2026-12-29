import { lazy, Suspense, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ArrowRight,
  GripVertical,
  Route,
  Clock3,
  Search,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { routing, type PlanStop, type VisitPlan } from '@gali/planner'
import { covers } from '@gali/domain'
import { grid, graph, key, zones } from '../../data/demo/grid'
import { useApp, label, fmt, download } from './state'
const MapView = lazy(() => import('./Map'))
export function Home() {
  const { plans, t, tasks } = useApp(),
    p = plans[6]
  return (
    <div className="home">
      <div className="hero">
        <div>
          <div className="eyebrow">Hack Uttar Pradesh 2026</div>
          <h1>
            {t('Which street needs a visit next?', 'अगली जाँच किस गली में करें?')}
          </h1>
          <p>
            {t(
              'Give one crew a time budget. Balance reported damage with streets no one has checked recently, then record what the crew actually saw.',
              'एक टीम के सीमित समय में शिकायतों और अनदेखी गलियों की जाँच की योजना बनाएँ।',
            )}
          </p>
          <div className="row">
            <Link className="btn primary" to="/demo">
              {t('Try demo', 'डेमो देखें')} <ArrowRight />
            </Link>
            <Link className="btn" to="/report">
              {t('Report an issue', 'समस्या दर्ज करें')}
            </Link>
          </div>
          <small>Illustrative street grid · Works without sign-in</small>
        </div>
        <div className="panel preview">
          <div className="row spread">
            <strong>
              <Route /> {t('Shift preview', 'पाली का पूर्वावलोकन')}
            </strong>
            <span className="pill">{p?.config.budget} min</span>
          </div>
          <Suspense fallback={<div className="loading" />}>
            <MapView path={p?.path} tasks={tasks} stops={p?.stops} home />
          </Suspense>
          <div className="row spread">
            <b>{p?.stops.length} planned visits</b>
            <span>
              {fmt(p?.cost.travel)} min travel · {p?.cost.service} min on site
            </span>
          </div>
        </div>
      </div>
      <section className="stripe">
        <div>
          <b>01 / Listen</b>
          <p>English, Hindi and Hinglish intake with editable details.</p>
        </div>
        <div>
          <b>02 / Allocate</b>
          <p>Compare routes with travel, visits and return included.</p>
        </div>
        <div>
          <b>03 / Verify</b>
          <p>Save offline. A reviewer decides the next action.</p>
        </div>
      </section>
      <footer>
        Spatial Web &amp; Smart Civic Infrastructure · outlier · Gaurav Singh ·
        IIT (BHU), Varanasi
        <br />
        Independent prototype · Manual observations supported ·{' '}
        <Link to="/evidence">Evidence &amp; model status</Link>
      </footer>
    </div>
  )
}
export function Plan({ full = false }: { full?: boolean }) {
  const {
    plans,
    solving,
    t,
    config: c,
    update,
    tasks,
    ages,
    edit,
    save,
    notify,
    role,
    local,
  } = useApp()
  const [desk, setDesk] = useState(15),
    [index, pick] = useState(6),
    [tab, filter] = useState('Visits'),
    [search, query] = useState(''),
    [node, select] = useState(14)
  const [order, reorder] = useState<{ plan: VisitPlan; route: PlanStop[] }>(),
    [drag, lift] = useState(-1)
  const p = plans[index],
    other = plans[index === 0 ? 6 : 0],
    noReserve = plans[7]
  if (!p)
    return (
      <div className="loading" role="status">
        Computing routes…
      </div>
    )
  const stops = order?.plan === p ? order.route : p.stops
  const r = routing(graph, c),
    cost = r.cost(stops),
    path = r.path(stops)
  const valid = cost.feasible && !p.violations.length
  const gap = ages.filter(
    (a, i) => (a === null || a >= 30) && !stops.some((s) => s.node === i),
  ).length
  const move = (a: number, b: number) => {
    if (a < 0 || b < 0 || b >= stops.length) return
    const route = stops.slice()
    route.splice(b, 0, ...route.splice(a, 1))
    reorder({ plan: p, route })
  }
  const list = (
    tab === 'Visits'
      ? stops
      : tasks.filter((x) =>
          tab === 'Gaps' ? x.kind === 'audit' : x.kind !== 'audit',
        )
  ).filter((x) =>
    (label(x.node) + ' ' + x.reason)
      .toLowerCase()
      .includes(search.toLowerCase()),
  )
  const changed = (a: VisitPlan, b: VisitPlan) =>
    a.stops
      .filter((x) => !b.stops.some((y) => y.id === x.id))
      .map((x) => label(x.node))
      .join(', ') || 'None'
  const approved = {
    ...p,
    cost,
    path,
    stops,
    desk,
    network: graph.id,
    fullEligible: tasks.length,
  }
  return (
    <>
      <div className="title">
        <div>
          <div className="eyebrow">
            {full ? 'Supervisor' : 'Illustrative scenario'} / 01
          </div>
          <h1>
            {full
              ? t('Plan a shift', 'पाली की योजना')
              : t('Inspection desk', 'निरीक्षण कक्ष')}
          </h1>
        </div>
        <Link className="btn primary" to={full ? '/coverage' : '/plan'}>
          {full ? t('Coverage', 'कवरेज') : t('Edit plan', 'योजना बदलें')}{' '}
          <ArrowRight />
        </Link>
      </div>
      <div className="controls panel">
        <label>
          <span>
            <Clock3 /> {t('Shift budget', 'समय सीमा')} <b>{c.budget} min</b>
          </span>
          <input
            aria-label="Shift budget"
            type="range"
            min="10"
            max="180"
            step="5"
            value={c.budget}
            onChange={(e) => update({ budget: +e.target.value })}
          />
        </label>
        <label>
          {t('Policy', 'नीति')}
          <select value={index} onChange={(e) => pick(+e.target.value)}>
            {plans.slice(0, 7).map((v, i) => (
              <option key={i} value={i}>
                {v.policy}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('Exploration', 'खोज के लिए समय')}
          <select
            disabled={index !== 6}
            value={index === 6 ? c.reserve : 0}
            onChange={(e) => update({ reserve: +e.target.value })}
          >
            {[0, 0.1, 0.2, 0.3].map((x) => (
              <option key={x} value={x}>
                {x * 100}%
              </option>
            ))}
          </select>
        </label>
        {full && (
          <>
            <label>
              Speed · km/h
              <input
                type="number"
                min="1"
                max="60"
                value={c.speed}
                onChange={(e) =>
                  update({ speed: Math.min(60, Math.max(1, +e.target.value)) })
                }
              />
            </label>
            <label>
              End point
              <select
                value={+c.open}
                onChange={(e) => update({ open: !!+e.target.value })}
              >
                <option value="0">Return to depot</option>
                <option value="1">Last visit</option>
              </select>
            </label>
          </>
        )}
      </div>
      {full && (
        <details className="panel" style={{ marginBottom: 16 }}>
          <summary>Separate desk review allowance / {desk} min</summary>
          <label>
            Desk minutes
            <input
              type="number"
              min="0"
              value={desk}
              onChange={(e) => setDesk(Math.max(0, +e.target.value))}
            />
          </label>
          <p>
            Allow three minutes per review, up to {Math.floor(desk / 3)}{' '}
            records. This estimate is separate from crew time.
          </p>
        </details>
      )}
      {solving && <small role="status">Recalculating route...</small>}
      {!solving && !valid && (
        <p role="alert" className="warn">
          {p.violations.join(' · ') || 'Route exceeds shift or is unreachable'}.
          Adjust time or mandatory visits.
        </p>
      )}
      <div className="board">
        <div>
          <div className="panel mapbox">
            <div className="row spread">
              <b>
                {t('Route overview', 'मार्ग')} · {stops.length}{' '}
                {t('visits', 'पड़ाव')}
              </b>
              <span className="pill">{gap} gaps outside route</span>
            </div>
            <Suspense fallback={<div className="loading" />}>
              <MapView
                path={path}
                stops={stops}
                tasks={tasks}
                selected={node}
                onPick={select}
              />
            </Suspense>
            <div className="row spread">
              <span>
                <b>{label(node)}</b> ·{' '}
                {ages[node] === null ? 'Unknown' : ages[node] + ' days old'}
              </span>
              <select
                aria-label="Choose checkpoint"
                value={node}
                onChange={(e) => select(+e.target.value)}
              >
                {grid.map((g) => (
                  <option value={g.node} key={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
            <small>
              Depot at {label(c.start)} · ends at {label(cost.end)} · schematic
              only, confirm access on site.
            </small>
          </div>
          <section className="panel compare">
            <div className="row spread">
              <h2>{t('Same shift, different visits', 'समान समय में अलग जाँच')}</h2>
              <button onClick={() => pick(index === 0 ? 6 : 0)}>
                Show {other.policy}
              </button>
            </div>
            {[p, other].map((x) => (
              <div key={x.policy} className="barrow">
                <b>{x.policy}</b>
                <div className="bar">
                  <i
                    style={{ width: (100 * x.cost.service) / c.budget + '%' }}
                  />
                  <em
                    style={{ width: (100 * x.cost.travel) / c.budget + '%' }}
                  />
                </div>
                <span>
                  {fmt(x.cost.total)} min ·{' '}
                  {x.stops.filter((y) => y.kind === 'audit').length} audits
                </span>
              </div>
            ))}
            <small>
              Teal = service · amber = travel. Automatic routes before manual
              reorder.
            </small>
            <p>
              Added vs {other.policy} — {changed(p, other)}
              <br />
              Left out — {changed(other, p)}
            </p>
            {index === 6 && (
              <p>
                Reserve cost vs 0% — displaced {changed(noReserve, p)}. Target{' '}
                {fmt(p.target)} min after mandatory visits · inserted{' '}
                {fmt(p.spent)} · shortfall {fmt(p.shortfall)} · final audit
                service {p.auditService}.
              </p>
            )}
            <details>
              <summary>Candidate log &amp; exclusions</summary>Seed {c.seed} ·{' '}
              {p.frame.length}/{tasks.length} candidates · scheduling value{' '}
              {fmt(p.value)}.{' '}
              {p.excluded.map((x) => (
                <p key={x.id}>
                  {label(tasks.find((t) => t.id === x.id)?.node ?? -1)} ·{' '}
                  {x.reason}
                </p>
              ))}
              <button
                disabled={solving}
                onClick={() => download('plan.json', approved)}
              >
                Download plan
              </button>
            </details>
          </section>
        </div>
        <aside className="panel">
          <div className="tabs">
            {['Visits', 'Reports', 'Gaps'].map((v, i) => (
              <button
                className={tab === v ? 'sel' : ''}
                key={v}
                onClick={() => filter(v)}
              >
                {t(v, ['पड़ाव', 'रिपोर्ट', 'अंतर'][i])}{' '}
                {i === 0
                  ? stops.length
                  : tasks.filter((x) => (x.kind === 'audit') === (i === 2))
                      .length}
              </button>
            ))}
          </div>
          <label className="search">
            <Search />
            <input
              type="search"
              placeholder={t('Search streets', 'गली खोजें')}
              aria-label="Search streets"
              value={search}
              onChange={(e) => query(e.target.value)}
            />
          </label>
          {list.map((x) => {
            const k = stops.findIndex((s) => s.id === x.id),
              s = stops[k]
            return (
              <article
                key={x.id}
                className={node === x.node ? 'highlight' : ''}
                draggable={full && k >= 0}
                data-dragging={drag === k && k >= 0}
                onDragStart={() => lift(k)}
                onDragEnd={() => lift(-1)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  move(drag, k)
                  lift(-1)
                }}
              >
                <div className="row">
                  <button className="bare" onClick={() => select(x.node)}>
                    {full && <GripVertical />}
                    <span className={'num ' + x.kind}>
                      {k >= 0 ? k + 1 : '·'}
                    </span>
                    {label(x.node)}
                  </button>
                  <small>{x.service} min</small>
                </div>
                <p>{x.reason}</p>
                {tab === 'Reports' && (
                  <Link to={'/review/' + x.id}>Review history</Link>
                )}
                <div className="row spread">
                  <small>
                    {s?.explore
                      ? 'Seeded audit'
                      : x.kind === 'audit'
                        ? 'Coverage'
                        : x.reports + ' reports · ' + x.kind}
                  </small>
                  <Link to={'/inspect/' + x.id}>{t('Inspect', 'जाँचें')} →</Link>
                </div>
                {full && (
                  <>
                    <div className="row">
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={x.mandatory}
                          onChange={(e) =>
                            edit(x.id, { mandatory: e.target.checked })
                          }
                        />
                        Required
                      </label>
                      <input
                        type="number"
                        aria-label={'Visit minutes ' + label(x.node)}
                        min="1"
                        value={x.service}
                        onChange={(e) =>
                          edit(x.id, { service: Math.max(1, +e.target.value) })
                        }
                      />
                      {k >= 0 && (
                        <>
                          <button
                            disabled={!k}
                            aria-label="Move earlier"
                            onClick={() => move(k, k - 1)}
                          >
                            <ArrowUp />
                          </button>
                          <button
                            disabled={k === stops.length - 1}
                            aria-label="Move later"
                            onClick={() => move(k, k + 1)}
                          >
                            <ArrowDown />
                          </button>
                        </>
                      )}
                    </div>
                    {s && (
                      <small>
                        {Object.entries(s.terms)
                          .map(([k, v]) => k + ' ' + fmt(v))
                          .join(' · ')}
                      </small>
                    )}
                  </>
                )}
              </article>
            )
          })}
          {!list.length && (
            <p>
              No matches or no feasible visits. Check the budget and queues.
            </p>
          )}
          {!full && (
            <div className="guide">
              <b>Judge walkthrough</b>
              <p>
                Compare complaint first. Inspect one stop offline, reload, then
                review its record.
              </p>
              <Link to="/coverage">Check actual coverage →</Link>
            </div>
          )}
        </aside>
      </div>
      <div className="budget row spread">
        <strong key={cost.total}>
          {fmt(cost.total)} / {c.budget} min
        </strong>
        <span>
          {fmt(cost.travel)} travel ({fmt(cost.back)} return) + {cost.service}{' '}
          on site
        </span>
        {full ? (
          <button
            className="primary"
            disabled={
              solving ||
              !valid ||
              !stops.length ||
              !['reviewer', 'owner'].includes(role)
            }
            onClick={() =>
              save({
                target: key(
                  200000000000 +
                    Number(
                      new Date().toISOString().slice(0, 10).replaceAll('-', ''),
                    ),
                ),
                kind: 'plan',
                body: { plan: approved },
                reason: 'Shift approved',
              })
                .then(() =>
                  notify(local ? 'Plan saved locally' : 'Approval queued'),
                )
                .catch((e) => notify(String(e)))
            }
          >
            Approve plan
          </button>
        ) : (
          !solving &&
          valid &&
          stops[0] && (
            <Link className="btn primary" to={'/inspect/' + stops[0].id}>
              Start inspection <ArrowRight />
            </Link>
          )
        )}
      </div>
    </>
  )
}
export function Coverage() {
  const { ages, plans, events, results, t } = useApp(),
    p = plans[6]
  return (
    <>
      <h1>{t('Inspection coverage', 'निरीक्षण कवरेज')}</h1>
      <p>
        Recent = scoped observation within 30 days. This snapshot includes
        illustrative history in demo mode. Each unit covers one short
        checkpoint.
      </p>
      <div className="tiles">
        {zones.map((z, i) => {
          const list = grid.filter((g) => g.zone === i)
          return (
            <section className="panel" key={i}>
              <h2>
                {z.name} ·{' '}
                {list.filter((g) => (ages[g.node] ?? 99) < 30).length}/
                {list.length}
              </h2>
              {list.map((g) => (
                <p key={g.id}>
                  {g.name} ·{' '}
                  <b>
                    {ages[g.node] === null ? 'Unknown' : ages[g.node] + ' d'}
                  </b>{' '}
                  {p?.stops.some((s) => s.node === g.node) ? '· proposed' : ''}
                </p>
              ))}
            </section>
          )
        })}
      </div>
      <h2>Approved shifts</h2>
      <p>
        {results.length} records. Inadequate and unassessed views leave coverage
        unchanged. Feasibility filters make exploration a biased sample.
      </p>
      {events
        .filter((e) => e.kind === 'plan')
        .map((e) => {
          const a = e.body.plan as VisitPlan
          return (
            <div className="panel" key={e.id}>
              {a.policy} · seed {a.config.seed} · sampled {a.exploration.length}{' '}
              of {a.eligible.length} · {a.frame.length} candidates ·{' '}
              {fmt(a.spent)} min inserted
              {a.stops.map((s) => (
                <p key={s.id}>
                  <Link to={'/inspect/' + s.id}>{label(s.node)}</Link> ·{' '}
                  {s.explore ? 'sampled' : 'routine'} ·{' '}
                  {results.some(
                    (o) =>
                      o.issue === s.id &&
                      o.segment === grid[s.node]?.id &&
                      Date.parse(o.created) > Date.parse(e.created) &&
                      Date.parse(o.observed) >=
                        Math.floor(Date.parse(e.created) / 60000) * 60000 &&
                      covers(o),
                  )
                    ? 'completed'
                    : 'pending'}
                </p>
              ))}
            </div>
          )
        })}
      <h2>Records</h2>
      {results.map((o) => (
        <p key={o.id}>
          <Link to={'/review/' + o.issue}>
            {o.scope} · {o.finding}
          </Link>{' '}
          · {o.observed}
        </p>
      ))}
    </>
  )
}
