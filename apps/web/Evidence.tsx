import { useState, useEffect } from 'react'
import { ActiveEvidence } from './Center'

type Row = {
  policy: string
  family: string
  budget: number
  metrics: Record<string, [number, number, number]>
}
export default function Evidence() {
  const [rows, set] = useState<Row[]>([]),
    [family, pick] = useState('All'),
    [budget, time] = useState(0),
    [metric, select] = useState('discoveries'),
    [error, msg] = useState('')
  useEffect(() => {
    fetch('/results.json')
      .then((r) => r.json())
      .then((x) => set(x.rows))
      .catch(() => msg('Simulation registry unavailable'))
  }, [])
  const view = rows.filter((r) => r.family === family && r.budget === budget)
  const fraction = [
    'coverage',
    'minimumZone',
    'utilization',
    'infeasible',
  ].includes(metric)
  const format = (n: number) =>
    fraction ? (100 * n).toFixed(1) + '%' : n.toFixed(2)
  const max = fraction
    ? 1
    : Math.max(...view.map((r) => r.metrics[metric][2]), 0.001)
  return (
    <>
      <div className="eyebrow">Measured in simulation</div>
      <h1>What did each shift find?</h1>
      <section className="panel">
        <p>
          Paired synthetic worlds · 30 independent seeds per setting · 95%
          bootstrap intervals. Geographic coverage cannot establish fairness.
          Pilot benefits remain unvalidated.
        </p>
        <div className="row">
          <label>
            Scenario
            <select
              value={family}
              onChange={(e) => {
                pick(e.target.value)
                time(e.target.value === 'All' ? 0 : 60)
              }}
            >
              {[...new Set(rows.map((r) => r.family))].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          {family !== 'All' && (
            <label>
              Minutes
              <select value={budget} onChange={(e) => time(+e.target.value)}>
                {[20, 60, 100].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
          )}
          <label>
            Outcome
            <select value={metric} onChange={(e) => select(e.target.value)}>
              {Object.keys(rows[0]?.metrics || {}).map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
        </div>
        <p role="status">
          {error || (!rows.length ? 'Loading simulation…' : '')}
        </p>
        <p>
          <strong>
            {metric === 'coverage'
              ? 'Recent checkpoints / 24, including prior observations'
              : metric === 'discoveries'
                ? 'Findings per allotted shift'
                : metric}
          </strong>{' '}
          · Mean [95% interval]
        </p>
        {view.map((x) => {
          const [v, l, h] = x.metrics[metric]
          return (
            <div
              className={
                'barrow' + (x.policy === 'GaliSanket' ? ' selected-policy' : '')
              }
              key={x.policy}
            >
              <b>{x.policy}</b>
              <div className="bar">
                <i style={{ width: (100 * v) / max + '%' }} />
              </div>
              <span>
                {v == null
                  ? 'undefined'
                  : format(v) + ' [' + format(l) + ', ' + format(h) + ']'}
              </span>
            </div>
          )
        })}
        <p>
          All = equal family and budget weights. Manual or synthetic noise only.
          Active productivity excludes empty routes. Compare coverage and travel
          alongside findings.
        </p>
        <a href="/results.json" download>
          Download registry and definitions
        </a>{' '}
        ·{' '}
        <a href="https://github.com/GauravSRC/gali-sanket/tree/main/experiments">
          Protocol &amp; raw runs
        </a>
      </section>
      <ActiveEvidence />
    </>
  )
}
