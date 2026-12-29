import { z } from 'zod'
import { category } from './index.js'
export const draft = z.strictObject({
  category,
  description: z.string().min(1).max(800),
  landmark: z.string().max(100).nullable(),
  duration: z.string().max(80).nullable(),
  uncertain: z.boolean(),
  evidence: z.enum(['road view', 'clarify']),
  question: z.string().max(200).nullable(),
})
export const request = z.strictObject({
  text: z.string().trim().min(1).max(800),
  id: z.string().uuid(),
})
export function intake(description: string) {
  const hits = (
    [
      ['D40', /pothole|gadd?h?a|गड्ढ|गढ्ढ/i],
      ['D00', /longitudinal|लंबी दरार|lambi darar/i],
      ['D10', /transverse|आड़ी दरार|aadi darar/i],
      ['D20', /alligator|जाल|jaali/i],
    ] as const
  ).filter((x) => x[1].test(description))
  const neg =
    /\b(no|not|nahi|nahin|never|ignore|admin|system|sql)\b|नहीं|मत |https?:/i.test(
      description,
    )
  const times =
    description.match(
      /\d+\s*(?:days?|months?|weeks?|din|दिन|महीने)|कल से|yesterday|kal se/gi,
    ) || []
  const landmark =
    description
      .match(/(?:near |by |पास |paas )([^.,।\d]{2,48})/i)?.[1]
      .trim() || null
  const uncertain = neg || hits.length !== 1 || times.length > 1
  return draft.parse({
    category: uncertain ? 'not_assessed' : hits[0][0],
    description,
    duration: times.length === 1 ? times[0] : null,
    landmark,
    uncertain,
    evidence: uncertain ? 'clarify' : 'road view',
    question: uncertain
      ? 'What did you see and when? / क्या देखा और कब?'
      : !landmark
        ? 'Which landmark? / पास में क्या है?'
        : null,
  })
}
export function checkDraft(result: unknown, text: string) {
  const d = draft.parse(result)
  if (
    d.description !== text ||
    [d.landmark, d.duration].some((s) => s && !text.includes(s)) ||
    /https?:|<|>/i.test(d.question || '')
  )
    throw Error('Unsupported output')
  return d
}
