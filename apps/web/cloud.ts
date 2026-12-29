import type { SupabaseClient } from '@supabase/supabase-js'
import { event, type Role } from '@gali/domain'
import type { Store } from './store'
export type Identity = { id: string; space: string; role: Role }
const url = import.meta.env.VITE_SUPABASE_URL,
  key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const configured = !!(url && key)
let client: SupabaseClient | undefined
export async function cloud() {
  if (!configured)
    throw Error('Supabase is not configured. Local demo available.')
  if (!client) {
    const { createClient } = await import('@supabase/supabase-js')
    client = createClient(url, key, {
      auth: { persistSession: false, detectSessionInUrl: false },
    })
  }
  return client
}
export async function rpc(name: string, params: Record<string, unknown>) {
  const { data, error } = await (await cloud()).rpc(name, params)
  if (error) throw Error(error.message)
  return data
}
export async function connect(db: Store, x: Identity) {
  const c = await cloud()
  if ((await c.auth.getUser()).data.user?.id !== x.id)
    throw Error('Sign in again')
  const { data: membership, error: accessError } = await c
    .from('memberships')
    .select('role')
    .eq('space', x.space)
    .eq('member', x.id)
    .single()
  if (accessError || membership?.role !== x.role)
    throw Error('Workspace access changed. Sign in again.')
  await db.sync(async ({ event: a, path }, blob) => {
    if (path) {
      if (!blob) throw Error('Missing local derivative')
      const name = await rpc('reserve_photo', {
        w: x.space,
        t: a.target,
        op_id: a.id,
      })
      if (name !== path) throw Error('Invalid storage path')
      const { error } = await c.storage
        .from('evidence')
        .upload(path, blob, { contentType: 'image/jpeg' })
      if (error && !/already exists|duplicate/i.test(error.message)) throw error
    }
    return rpc('submit_event', { a, media: path ?? null })
  })
  for (let i = 0; ; i += 500) {
    const { data, error } = await c
      .from('activities')
      .select('payload')
      .eq('space', x.space)
      .order('received')
      .order('id')
      .range(i, i + 499)
    if (error) throw error
    await db.log.bulkPut(data.map((row) => event.parse(row.payload)))
    if (data.length < 500) break
  }
}
export async function privateView(name: string) {
  const { data, error } = await (
    await cloud()
  ).storage
    .from('evidence')
    .createSignedUrl(name, 60)
  if (error) throw error
  return data.signedUrl
}
