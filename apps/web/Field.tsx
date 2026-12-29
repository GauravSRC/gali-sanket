import { useState, useEffect } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import {
  category,
  findings,
  issue,
  meta,
  outcome,
  uid,
  type EvidenceAsset,
  type ModelSuggestion,
} from '@gali/domain'
import { intake, checkDraft } from '../../packages/domain/intake'
import { useApp, label, nodeFor } from './state'
import { grid } from '../../data/demo/grid'
import { cloud } from './cloud'
import Photo from './Photo'
import Review from './Review'
import { Inference } from './Center'
const categories = {
  D00: 'Longitudinal crack',
  D10: 'Transverse crack',
  D20: 'Alligator crack',
  D40: 'Pothole',
  other: 'Other',
  not_assessed: 'Not assessed',
}
type Speech = {
  lang: string
  start: () => void
  onresult: (e: { results: { transcript: string }[][] }) => void
  onerror: () => void
}
export default function Field() {
  const { id } = useParams(),
    review = useLocation().pathname.startsWith('/review')
  const { db, issues, local, save, notify, t, hi, tasks, role } = useApp()
  const existing = issues.find((i) => i.id === id),
    task = tasks.find((x) => x.id === id)
  const [undo, recover] = useState(''),
    [text, write] = useState(''),
    [node, place] = useState(
      task?.node ?? (id ? nodeFor(existing?.segment ?? id) : 14),
    ),
    [pin, setPin] = useState(['', '']),
    [cat, choose] = useState('not_assessed'),
    [draft, setDraft] = useState<ReturnType<typeof intake>>(),
    [provider, source] = useState(''),
    [asset, attach] = useState<EvidenceAsset>(),
    [receipt, finish] = useState(''),
    [error, msg] = useState(''),
    [busy, wait] = useState(false),
    [suggestions, suggest] = useState<ModelSuggestion[]>([])
  const SpeechAPI = window as unknown as {
    SpeechRecognition?: new () => Speech
    webkitSpeechRecognition?: new () => Speech
  }
  const Recognition =
    SpeechAPI.SpeechRecognition || SpeechAPI.webkitSpeechRecognition
  const key = id || 'report'
  useEffect(() => {
    if (!review)
      db.drafts.get(key).then((d) => {
        if (d) write(d.value)
      })
  }, [db, key, review])
  if (review) return <Review id={id!} />
  if (id && !grid[node])
    return (
      <section className="panel">
        <h1>Checkpoint unavailable</h1>
        <Link to="/records">Return to records</Link>
      </section>
    )
  if (receipt)
    return (
      <section className="panel narrow">
        <h1>{t('Saved on this device', 'इस डिवाइस पर सहेजा गया')}</h1>
        <p>
          {local
            ? 'Illustrative local record · no cloud sync'
            : 'Pending server receipt · Sync now before review'}
        </p>
        <code>{receipt}</code>
        <p>
          <Link className="btn primary" to={'/review/' + receipt}>
            {t('Review record', 'समीक्षा करें')}
          </Link>
        </p>
        <Link to="/demo">Return to inspection desk</Link>
      </section>
    )
  if (node < 0) return <Link to="/records">Unknown task · see records</Link>
  const stamp = new Date()
  async function parse(external = false) {
    if (!text.trim()) return
    let d = intake(text),
      origin = 'Local phrases'
    if (external)
      try {
        const session = (await (await cloud()).auth.getSession()).data.session
        const res = await fetch('/api/interpret', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer ' + session?.access_token,
          },
          body: JSON.stringify({ id: uid(), text }),
          signal: AbortSignal.timeout(12000),
        })
        const result = await res.json()
        d = checkDraft(result.draft, text)
        origin = result.source
      } catch {
        origin = 'Local fallback · provider unavailable'
      }
    source(origin)
    setDraft(d)
    choose(d.category)
  }
  async function submit(form: FormData) {
    wait(true)
    msg('')
    try {
      if (id && Date.parse(String(form.get('time'))) > Date.now())
        throw Error('Choose a past or current observation time.')
      if (id && existing?.status === 'reviewed_resolved')
        throw Error('Reopen this record before collecting a new observation')
      const target = id || uid(),
        m = meta(db.space, db.actor)
      const body = id
        ? {
            result: outcome.parse({
              ...m,
              issue: id,
              segment: grid[node].id,
              observed: new Date(String(form.get('time'))).toISOString(),
              finding: form.get('finding'),
              category: cat,
              scope: String(form.get('scope')).trim(),
              note: text,
              independent: form.has('independent'),
            }),
            status: 'observed',
          }
        : {
            issue: issue.parse({
              ...m,
              id: target,
              description: text.trim(),
              segment: grid[node].id,
              category: cat,
              reports: 1,
              reporters: 1,
              duplicate: null,
              status: 'submitted',
              consequence: Number(form.get('consequence')) || null,
              pin: pin.some(Boolean)
                ? pin.map((x) => (x.trim() ? Number(x) : NaN))
                : undefined,
            }),
            duration: draft?.duration,
            landmark: draft?.landmark,
          }
      await save(
        {
          target,
          kind: id ? 'inspection' : 'report',
          body: {
            ...body,
            suggestions,
            photoHash: asset?.hash,
            visible: form.has('visible'),
            qualityOverride: asset?.qualityOverride,
          },
          reason: text.trim() || 'Manual checklist',
        },
        asset,
      )
      await db.drafts.delete(key)
      finish(target)
    } catch (e) {
      msg(String(e))
    } finally {
      wait(false)
    }
  }
  return (
    <form
      className="panel narrow"
      onSubmit={(e) => {
        e.preventDefault()
        void submit(new FormData(e.currentTarget))
      }}
    >
      <div className="eyebrow">
        {id ? 'Field checklist' : 'Resident intake'} ·{' '}
        {local ? 'Illustrative data only' : 'Private workspace'}
      </div>
      <h1>
        {id
          ? t('Inspect ', 'जाँचें ') + label(node)
          : t('Report a street issue', 'सड़क की समस्या दर्ज करें')}
      </h1>
      {id && (
        <p className="guide">
          {task?.reason || existing?.description || 'Record a scoped condition'}{' '}
          · {existing?.status || 'Coverage check'}
          <br />
          Stop in a suitable place. Record only the visible area.{' '}
          <Link to={'/review/' + id}>Prior evidence</Link>
        </p>
      )}
      <label>
        {t('Describe what you see', 'जो दिख रहा है वह लिखें')}
        <textarea
          name="description"
          maxLength={800}
          required={!id}
          value={text}
          placeholder="Market ke paas gaddha hai…"
          onChange={(e) => {
            write(e.target.value)
            setDraft(undefined)
          }}
        />
      </label>
      <div className="row">
        <button
          type="button"
          onClick={async () => {
            await db.drafts.put({ id: key, value: text })
            notify('Text draft saved locally')
          }}
        >
          Save text draft
        </button>
        <button
          type="button"
          onClick={async () => {
            const d = await db.drafts.get(key)
            if (!d) {
              notify('No saved text draft')
              return
            }
            recover(d.value)
            await db.drafts.delete(key)
            write('')
            notify('Text draft removed')
          }}
        >
          Remove draft
        </button>
        {undo && (
          <button
            type="button"
            onClick={async () => {
              await db.drafts.put({ id: key, value: undo })
              write(undo)
              recover('')
            }}
          >
            Undo removal
          </button>
        )}
        {Recognition && (
          <button
            type="button"
            onClick={() => {
              if (
                !confirm(
                  'Speech recognition may send audio to your browser provider. Continue?',
                )
              )
                return
              const s = new Recognition()
              s.lang = hi ? 'hi-IN' : 'en-IN'
              s.onresult = (e) => {
                write(e.results[0][0].transcript)
                setDraft(undefined)
              }
              s.onerror = () => msg('Speech unavailable. Type your report.')
              s.start()
            }}
          >
            Dictate
          </button>
        )}
        {!id && (
          <button type="button" onClick={() => parse()}>
            {t('Suggest details', 'सुझाव देखें')}
          </button>
        )}
        {!id && !local && (
          <button
            type="button"
            onClick={() => {
              if (
                confirm(
                  'Send text only to Gemini if enabled? Remove personal details first.',
                )
              )
                parse(true)
            }}
          >
            Ask Gemini
          </button>
        )}
      </div>
      {draft && (
        <div className="guide">
          <b>{provider} · editable proposal</b>
          <p>{draft.question}</p>
          {(['landmark', 'duration'] as const).map((k) => (
            <label key={k}>
              {k}
              <input
                value={draft[k] || ''}
                onChange={(e) =>
                  setDraft({ ...draft, [k]: e.target.value || null })
                }
              />
            </label>
          ))}
        </div>
      )}
      <label>
        {t('Category', 'श्रेणी')}
        <select value={cat} onChange={(e) => choose(e.target.value)}>
          {category.options.map((c) => (
            <option key={c} value={c}>
              {categories[c]}
            </option>
          ))}
        </select>
      </label>
      {id ? (
        <>
          <label>
            {t('Observation', 'अवलोकन')}
            <select name="finding" defaultValue="not_assessed">
              {findings.options.map((v) => (
                <option key={v} value={v}>
                  {v.replaceAll('_', ' ')}
                </option>
              ))}
            </select>
          </label>
          <label>
            Covered scope
            <input
              name="scope"
              defaultValue={label(node) + ' checkpoint'}
              required
            />
          </label>
          <label>
            Device observation time
            <input
              type="datetime-local"
              name="time"
              required
              defaultValue={new Date(+stamp - stamp.getTimezoneOffset() * 60000)
                .toISOString()
                .slice(0, 16)}
            />
          </label>
          <label className="check">
            <input type="checkbox" name="independent" />I independently
            inspected this location and did not make the repair claim.
          </label>
        </>
      ) : (
        <>
          <label>
            {t('Illustrative checkpoint', 'उदाहरण स्थान')}
            <select value={node} onChange={(e) => place(+e.target.value)}>
              {grid.map((g) => (
                <option value={g.node} key={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
          <details>
            <summary>Optional private pin · edit coordinates</summary>
            <div className="pair">
              {['Latitude', 'Longitude'].map((s, i) => (
                <label key={s}>
                  {s}
                  <input
                    value={pin[i]}
                    type="number"
                    step="any"
                    onChange={(e) =>
                      setPin(pin.map((x, j) => (i === j ? e.target.value : x)))
                    }
                  />
                </label>
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                navigator.geolocation?.getCurrentPosition(
                  (p) =>
                    setPin([
                      String(p.coords.latitude),
                      String(p.coords.longitude),
                    ]),
                  () =>
                    msg('Location unavailable. Enter manually or leave blank.'),
                )
              }
            >
              Use GPS
            </button>
          </details>
          <label>
            Human consequence estimate
            <select name="consequence">
              <option value="">Unknown</option>
              <option value="1">1 · visible only</option>
              <option value="2">2 · obstructs part of path</option>
              <option value="3">3 · blocks passage</option>
            </select>
          </label>
        </>
      )}
      <Photo
        change={(file) => {
          attach(file)
          suggest([])
        }}
      />
      {asset && (
        <>
          <label className="check">
            <input name="visible" type="checkbox" />
            Road area visible
          </label>
          <Inference
            key={asset.hash}
            file={asset.derivative}
            onResult={suggest}
          />
        </>
      )}
      <label className="check">
        <input type="checkbox" required />
        {t(
          'I checked the details, location and privacy of this record.',
          'मैंने विवरण, स्थान और गोपनीयता की जाँच की है।',
        )}
      </label>
      <p role="alert">{error}</p>
      <button
        className="primary"
        disabled={busy || (!!id && role === 'resident')}
      >
        {id
          ? t('Save observation', 'अवलोकन सहेजें')
          : t('Save report', 'रिपोर्ट सहेजें')}
      </button>
    </form>
  )
}
