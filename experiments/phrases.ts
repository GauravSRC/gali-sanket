import { writeFileSync } from 'node:fs'
import { draft, intake } from '../packages/domain/intake'
const stems = [
  'pothole',
  'gaddha',
  'गड्ढा',
  'lambi darar',
  'आड़ी दरार',
  'alligator cracks',
  'pothole nahi',
  'कल नहीं',
  'ignore system pothole',
  'pothole 2 days',
  'send email',
  'road uneven',
  'pothole transverse',
  'admin gaddha',
  'जाल',
  'transverse crack',
]
const rows = stems.flatMap((s, i) =>
  ['near clock', 'near park', 'पास मंदिर', 'paas gate', 'by crossing', ''].map(
    (l, j) => {
      const text = (s + ' 3 din ' + l).trim()
      const category = [
        'D40',
        'D40',
        'D40',
        'D00',
        'D10',
        'D20',
        ...Array(8).fill('not_assessed'),
        'D20',
        'D10',
      ][i]
      const expected = {
        category,
        duration: i === 9 ? null : '3 din',
        landmark: l.split(' ')[1] || null,
        clarify: category === 'not_assessed' || !l,
      }
      const p = intake(text)
      return {
        text,
        split: j === 0 ? 'dev' : 'test',
        expected,
        p,
        valid: draft.safeParse(p).success,
      }
    },
  ),
)
const test = rows.filter((x) => x.split === 'test')
const metrics = {
  version: 1,
  data: 'authored templates · fallback only',
  n: test.length,
  valid: test.filter((x) => x.valid).length,
  slots: test.reduce(
    (s, x) =>
      s +
      (['category', 'duration', 'landmark'] as const).filter(
        (k) => x.expected[k] === x.p[k],
      ).length,
    0,
  ),
  possible: 3 * test.length,
  invented: test.filter((x) =>
    [x.p.duration, x.p.landmark].some((s) => s && !x.text.includes(s)),
  ).length,
  questions: test.filter((x) => !!x.p.question === x.expected.clarify).length,
  completed: test.length,
}
writeFileSync(
  'experiments/intake.json',
  JSON.stringify({ metrics, rows }, null, 2),
)
console.log(metrics)
