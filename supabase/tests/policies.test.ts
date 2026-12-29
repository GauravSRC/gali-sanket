import { test, expect } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { uid, meta } from '@gali/domain'
test('real PostgreSQL roles in PGlite with simulated Supabase auth and storage tables', async () => {
  const db = new PGlite()
  const a = uid(),
    b = uid(),
    r = uid(),
    t = uid(),
    id = uid(),
    digest = 'a'.repeat(64)
  await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;
 create table auth.users(id uuid primary key);insert into auth.users values('${a}'),('${b}'),('${r}');
 create function auth.uid() returns uuid language sql as $$select current_setting('app.uid',true)::uuid$$;
 create table storage.objects(bucket_id text,name text);alter table storage.objects enable row level security;grant usage on schema storage to authenticated,anon;grant select,insert on storage.objects to authenticated,anon;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`)
  const setup = readFileSync(
    'supabase/migrations/202612290001_setup.sql',
    'utf8',
  )
  await db.exec(setup)
  await db.exec(setup)
  const as = (who: string) =>
    db.exec("set role authenticated;set app.uid='" + who + "'")
  async function val(sql: string) {
    return Object.values(
      (await db.query<Record<string, string>>(sql)).rows[0],
    )[0]
  }
  await as(a)
  const space = await val("select create_workspace('A')"),
    channel = await val('select id from channels')
  await db.exec(
    `select assign_member('${space}','${r}','resident');select reserve_photo('${space}','${t}','${id}');insert into storage.objects values('evidence','${space}/${t}/${id}.jpg');`,
  )
  const report = {
    ...meta(space, a),
    id,
    kind: 'report',
    target: t,
    expected: 0,
    reason: 'visit',
    body: { issue: { id: t, workspace: space, actor: a, status: 'submitted' } },
  }
  const submit = (x: unknown, path = 'null') =>
    db.query(`select submit_event('${JSON.stringify(x)}',${path})`)
  await submit(report, "'" + space + '/' + t + '/' + id + ".jpg'")
  await submit(report)
  await expect(submit({ ...report, target: uid() })).rejects.toThrow(
    /operation reuse/,
  )
  expect(Number(await val('select count(*) from activities'))).toBe(1)
  await expect(submit({ ...report, id: uid() })).rejects.toThrow(/conflict/)
  await db.exec(
    `insert into storage.objects values('models','${channel}/${digest}.zip')`,
  )
  const publish = `select publish_model('${channel}','${digest}','{"passed":true,"bundle":"${digest}","status":"trained_evaluated","runtime":"1.23.2/v1"}')`
  await as(r)
  await expect(
    db.exec(`select assign_member('${space}','${r}','reviewer')`),
  ).rejects.toThrow()
  await expect(db.exec("update memberships set role='owner'")).rejects.toThrow()
  await expect(
    submit({
      ...report,
      id: uid(),
      actor: r,
      expected: 1,
      kind: 'decision',
      body: { status: 'reviewed_resolved' },
    }),
  ).rejects.toThrow()
  await as(b)
  await db.exec("select create_workspace('B')")
  expect(Number(await val('select count(*) from activities'))).toBe(0)
  await expect(submit({ ...report, id: uid(), actor: b })).rejects.toThrow()
  await expect(db.exec(publish)).rejects.toThrow()
  expect(Number(await val('select count(*) from storage.objects'))).toBe(0)
  await as(a)
  const req = uid()
  expect(await val("select reserve_call('" + req + "',0,1)")).toBe(true)
  await db.exec("select release_call('" + req + "',0)")
  expect(await val("select reserve_call('" + req + "',0,1)")).toBe(false)
  expect(await val("select reserve_call('" + uid() + "',0,1)")).toBe(false)
  const plan = {
    ...report,
    target: uid(),
    id: uid(),
    kind: 'plan',
    body: { plan: { cost: { total: 56 }, config: { budget: 60 } } },
  }
  await submit(plan)
  await expect(submit({ ...plan, id: uid() })).rejects.toThrow(/conflict/)
  await expect(
    submit({
      ...plan,
      id: uid(),
      expected: 1,
      body: { plan: { cost: { total: 66 }, config: { budget: 60 } } },
    }),
  ).rejects.toThrow()
  await expect(
    db.exec(publish.replace('trained_evaluated', 'smoke_untrained')),
  ).rejects.toThrow()
  await expect(db.exec(publish.replace(':true', ':"true"'))).rejects.toThrow()
  await db.exec(publish)
  await db.exec('reset role; set role anon')
  expect(await val("select published('" + channel + "')")).toBe(digest)
  expect(
    Number(
      await val(
        "select count(*) from storage.objects where bucket_id='evidence'",
      ),
    ),
  ).toBe(0)
  expect(
    Number(
      await val(
        "select count(*) from storage.objects where bucket_id='models'",
      ),
    ),
  ).toBe(1)
  await expect(db.exec(publish)).rejects.toThrow()
  await db.close()
})
