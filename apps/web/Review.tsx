import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  transitions,
  authorize,
  compatible,
  type Activity,
  type Issue,
  type Observation,
} from '@gali/domain'
import { grid, sourceReports } from '../../data/demo/grid'
import { useApp, download } from './state'
import { privateView } from './cloud'
function Media({ item }: { item: Activity }) {
  const { db } = useApp(),
    [url, set] = useState('')
  useEffect(() => {
    let blob = ''
    db.media(item.id).then((f) => {
      if (f) {
        blob = URL.createObjectURL(f)
        set(blob)
      }
    })
    return () => URL.revokeObjectURL(blob)
  }, [db, item.id])
  const media = (item as Activity & { media?: string }).media
  return url ? (
    <img src={url} alt={'Edited evidence · ' + item.created} />
  ) : media ? (
    <button onClick={() => privateView(media).then(set)}>
      View private photo · 60 s link
    </button>
  ) : null
}
export default function Review({ id }: { id: string }) {
  const { issues, events, role, t, local, save, notify, queue } = useApp()
  const i = issues.find((i) => i.id === id),
    history = events
      .filter((e) => e.target === id)
      .sort((a, b) => a.revision - b.revision),
    last = history.at(-1)
  const state = (i?.status ??
    history.filter((h) => h.body.status).at(-1)?.body.status) as
    Issue['status'] | undefined
  const [reason, write] = useState(''),
    [conflict, rehearse] = useState(false),
    [err, msg] = useState('')
  if (!state)
    return (
      <div className="panel">
        <h1>Awaiting evidence</h1>
        <p>
          {queue.find((o) => o.event.target === id)?.state ||
            'No observation recorded yet.'}
        </p>
        <Link to={'/inspect/' + id}>Open checklist</Link>
      </div>
    )
  const recent = history.filter((h) => h.kind === 'inspection').at(-1),
    o = recent?.body.result as Observation | undefined
  const ok =
    !!o?.independent &&
    o.finding === 'no_target_defect_observed' &&
    !!o.scope.trim() &&
    history.every(
      (e) =>
        e.revision <= recent!.revision ||
        e.kind !== 'decision' ||
        e.body.status === 'review_required',
    ) &&
    history.every(
      (e) =>
        e.body.status !== 'repair_claimed' ||
        (e.revision < recent!.revision && e.actor !== recent!.actor),
    )
  const allowed = role === 'reviewer' || role === 'owner'
  async function act(kind: Activity['kind'], body: Record<string, unknown>) {
    try {
      if (!reason.trim()) throw Error('Enter a reason first')
      if (kind === 'decision')
        authorize(state!, String(body.status), role, reason, ok)
      if (!confirm('Record this action with your reason?')) return
      await save({ target: id, kind, body, reason })
      write('')
      msg('')
      rehearse(false)
    } catch (e) {
      msg(String(e))
    }
  }
  const packet = () => {
    const scrub = (s: string) =>
      s.replace(/https?:\/\/\S+|\S+@\S+|\d{5,}|[-+]?\d+\.\d+/g, '[removed]')
    if (
      confirm(
        'Check free text for names or other private details before sharing. Export without photos, GPS and account IDs?',
      )
    )
      download('inspection-' + id + '.json', {
        id,
        description: scrub(i?.description || ''),
        state,
        source: i?.source || last?.source,
        checkpoint: grid.find((g) => g.id === (i?.segment || id)),
        map: document.querySelector('#snapshot')?.outerHTML,
        history: history.map((e) => ({
          date: e.created,
          received: e.server,
          source: e.source,
          kind: e.kind,
          status: e.body.status,
          observation: (e.body.result as Observation)?.observed,
          finding: (e.body.result as Observation)?.finding,
          reason: scrub(e.reason),
          suggestions: e.body.suggestions || 'manual',
        })),
        limits: 'Schematic checkpoint. Human review only. No certification.',
      })
  }
  return (
    <section className="panel narrow">
      <div className="eyebrow">
        Evidence record · revision {last?.revision || 1}
      </div>
      <h1>{i?.description || o?.scope}</h1>
      <p>
        <span className="pill">{state.replaceAll('_', ' ')}</span> ·{' '}
        {i?.source || last?.source} · {i?.category || o?.category} · human
        consequence {i?.consequence || 'unknown'}
      </p>
      <p>
        {i?.reports || 0} reports · {i?.reporters ?? 'Unknown'} distinct
        reporters. Independent repair evidence{' '}
        {ok ? 'recorded' : 'insufficient'}.
      </p>
      <svg
        id="snapshot"
        viewBox="0 0 820 500"
        width="140"
        aria-label="Checkpoint schematic"
      >
        {grid.map((g) => (
          <circle
            key={g.id}
            cx={g.x}
            cy={g.y}
            r={g.id === (i?.segment || id) ? 34 : 12}
            fill={g.id === (i?.segment || id) ? '#c64624' : '#719892'}
          />
        ))}
      </svg>
      <div className="pair">
        {history.map((e) => (
          <Media item={e} key={e.id} />
        ))}
      </div>
      <h2>Timeline</h2>
      {i?.source === 'demo' && (
        <details>
          <summary>Illustrative reports · {i.reports}</summary>
          {sourceReports
            .filter((s) => s.duplicate === id)
            .map((s) => (
              <p key={s.id}>
                {s.actor} · {s.description}
              </p>
            ))}
        </details>
      )}
      {history.map((e) => {
        const x = e.body.result as Observation | undefined
        return (
          <article key={e.id}>
            <b>
              {e.kind} ·{' '}
              {String(e.body.status || 'recorded').replaceAll('_', ' ')}
            </b>
            <p>{e.reason}</p>
            {x && (
              <p>
                {x.finding} · {x.scope} · {x.observed}
              </p>
            )}
            <small>
              Device {e.created} ·{' '}
              {e.server ? 'Server ' + e.server : 'Local only'} · {e.actor}
            </small>
          </article>
        )
      })}
      {state !== 'reviewed_resolved' && (
        <Link to={'/inspect/' + id}>Collect more evidence →</Link>
      )}
      <h2>{t('Review next action', 'अगली कार्रवाई')}</h2>
      {local && (
        <button onClick={() => rehearse(!conflict)}>
          Simulate stale update
        </button>
      )}
      {conflict && (
        <div className="warn">
          Simulated conflict · outdated closure blocked. Read the latest
          observation above.{' '}
          <button
            onClick={() => {
              rehearse(false)
              notify('Latest local revision retained')
            }}
          >
            Keep latest revision
          </button>
        </div>
      )}
      <label>
        {t('Decision reason', 'निर्णय का कारण')}
        <textarea value={reason} onChange={(e) => write(e.target.value)} />
      </label>
      <div className="row">
        {allowed &&
          transitions[state]
            .filter(
              (v) =>
                !['observed', 'inspection_planned', 'repair_claimed'].includes(
                  v,
                ),
            )
            .map((v) => (
              <button
                key={v}
                disabled={conflict || (v === 'reviewed_resolved' && !ok)}
                className="primary"
                onClick={() => act('decision', { status: v })}
              >
                {v === 'action_requested'
                  ? t('Request action', 'कार्रवाई माँगें')
                  : v.replaceAll('_', ' ')}
              </button>
            ))}
        {state === 'action_requested' && (
          <button onClick={() => act('claim', { status: 'repair_claimed' })}>
            Record repair claim
          </button>
        )}
        {state === 'reviewed_resolved' && (
          <button onClick={() => act('flag', {})}>Flag unresolved</button>
        )}
        {allowed &&
          i &&
          (i.duplicate ? (
            <button onClick={() => act('link', { parent: null })}>
              Unlink report
            </button>
          ) : (
            issues
              .filter(
                (j) =>
                  !j.duplicate &&
                  compatible(i, j) &&
                  !issues.some((k) => k.duplicate === i.id),
              )
              .map((j) => (
                <button
                  key={j.id}
                  onClick={() => act('link', { parent: j.id })}
                >
                  Link duplicate to {j.description}
                </button>
              ))
          ))}
      </div>
      <p role="alert">{err}</p>
      <small>
        Review records a workspace decision. Physical safety and repair quality
        remain unverified.
      </small>
      <div>
        <button onClick={packet}>Export sanitized packet</button>
      </div>
    </section>
  )
}
