import { useState, useEffect } from 'react'
import { cloud, configured, type Identity, rpc } from './cloud'
import { useApp } from './state'
export default function Workspace({
  identity,
  change,
}: {
  identity?: Identity
  change: (x?: Identity) => void
}) {
  const { db, notify } = useApp()
  const [id, user] = useState(identity?.id),
    [spaces, set] = useState<
      { space: string; role: Identity['role']; workspaces: { name: string } }[]
    >([]),
    [error, msg] = useState(''),
    [retain, keep] = useState(false)
  async function refresh() {
    if (!configured) return
    const c = await cloud(),
      who = (await c.auth.getSession()).data.session?.user.id
    user(who)
    if (!who) set([])
    if (who) {
      const { data, error } = await c
        .from('memberships')
        .select('space,role,workspaces(name)')
        .eq('member', who)
      if (error) throw Error(error.message)
      set(data as unknown as typeof spaces)
    }
  }
  useEffect(() => {
    refresh().catch((e) => msg(String(e)))
  }, [])
  async function act(f: () => Promise<void>) {
    try {
      msg('')
      await f()
      await refresh()
    } catch (e) {
      msg(String(e))
    }
  }
  return (
    <div className="narrow panel">
      <h1>Workspace</h1>
      <p>
        Use synthetic records on the example grid. Authentication lasts for this
        tab session until refresh. Return here and sign in again to access
        retained records. No invitations are sent.
      </p>
      {!configured ? (
        <p className="warn">
          Local demo · Supabase unconfigured. See docs/MANUAL_STEPS.md to enable
          teams.
        </p>
      ) : !id ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const d = new FormData(e.currentTarget),
              signup = (e.nativeEvent as SubmitEvent).submitter?.id === 'signup'
            act(async () => {
              const c = await cloud(),
                fields = {
                  email: String(d.get('email')),
                  password: String(d.get('password')),
                }
              const { error, data } = signup
                ? await c.auth.signUp(fields)
                : await c.auth.signInWithPassword(fields)
              if (error) throw error
              if (!data.session)
                msg('Check your confirmation email, then sign in.')
            })
          }}
        >
          <label>
            Email
            <input type="email" name="email" required />
          </label>
          <label>
            Password
            <input type="password" name="password" required />
          </label>
          <div className="row">
            <button className="primary">Sign in</button>
            <button id="signup">
              Create account &amp; request confirmation
            </button>
          </div>
        </form>
      ) : (
        <>
          <p>Your member ID · {id}</p>
          {spaces.map((s) => (
            <p key={s.space}>
              <button
                onClick={() => change({ id, space: s.space, role: s.role })}
              >
                {s.workspaces.name} · {s.role}{' '}
                {identity?.space === s.space ? '✓' : ''}
              </button>
            </p>
          ))}
          <button
            onClick={() =>
              act(async () => {
                const title = prompt('Workspace name')
                if (title) {
                  const space = await rpc('create_workspace', { title })
                  change({ space, id, role: 'owner' })
                }
              })
            }
          >
            Create workspace
          </button>
          {identity?.role === 'owner' && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const f = new FormData(e.currentTarget)
                act(async () => {
                  await rpc('assign_member', {
                    w: identity.space,
                    person: f.get('person'),
                    permission: f.get('permission'),
                  })
                  notify('Role assigned')
                })
              }}
            >
              <h2>Add an existing member</h2>
              <label>
                Member UUID
                <input name="person" required />
              </label>
              <label>
                Permission
                <select name="permission">
                  <option>resident</option>
                  <option>inspector</option>
                  <option>reviewer</option>
                </select>
              </label>
              <button>Assign access</button>
            </form>
          )}
          <label className="check">
            <input
              type="checkbox"
              checked={retain}
              onChange={(e) => keep(e.target.checked)}
            />
            Retain this private workspace offline on logout
          </label>
          <button
            onClick={() =>
              act(async () => {
                if (
                  !retain &&
                  identity &&
                  !confirm(
                    'Clear this workspace on this device including unsent edits?',
                  )
                )
                  return
                const { error } = await (
                  await cloud()
                ).auth.signOut({ scope: 'local' })
                if (error) throw error
                if (!retain && identity) await db.delete()
                change()
                user(undefined)
              })
            }
          >
            Sign out
          </button>
        </>
      )}
      <p role="alert">{error}</p>
    </div>
  )
}
