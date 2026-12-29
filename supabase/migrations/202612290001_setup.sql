-- Single rerunnable dashboard migration. No fixtures, invitations or credentials.
create schema if not exists gali;
revoke all on schema gali from public;
create table if not exists public.workspaces(id uuid primary key default gen_random_uuid(), name text not null check(length(name) between 1 and 80));
create table if not exists public.memberships(space uuid references public.workspaces, member uuid references auth.users, role text check(role in ('owner','reviewer','inspector','resident')) not null, primary key(space,member));
create table if not exists public.records(space uuid references public.workspaces,id uuid,author uuid not null,rev int not null,state text not null,primary key(space,id));
create table if not exists public.activities(space uuid, id uuid, target uuid, actor uuid not null, payload jsonb not null, received timestamptz not null default now(), primary key(space,id), foreign key(space,target) references public.records(space,id));
create table if not exists public.channels(id uuid primary key default gen_random_uuid(),space uuid references public.workspaces not null,slug text not null check(slug<>'gali-demo'),active text,previous text,unique(space,slug));
create table if not exists gali.uploads(space uuid, target uuid, op uuid, actor uuid, path text unique, created timestamptz default now(),primary key(space,op));
create table if not exists gali.artifacts(channel uuid references public.channels, digest text, receipt jsonb,primary key(channel,digest));
create table if not exists gali.calls(actor uuid,request uuid,attempt int,at_time timestamptz default now(),until_time timestamptz default now()+interval '30 seconds',primary key(actor,request,attempt));
alter table public.workspaces enable row level security;
alter table public.memberships enable row level security;
alter table public.records enable row level security;
alter table public.activities enable row level security;
alter table public.channels enable row level security;
alter table gali.uploads enable row level security;
alter table gali.artifacts enable row level security;
alter table gali.calls enable row level security;
revoke all on public.workspaces, public.memberships,public.records,public.activities,public.channels from anon,authenticated;
grant select on public.workspaces, public.memberships,public.records,public.activities,public.channels to authenticated;
create or replace function public.gali_role(w uuid) returns text language sql stable security definer set search_path='' as $$
select role from public.memberships where member=auth.uid() and space=w
$$;
create or replace function public.can_read(w uuid,t uuid) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from public.records where space=w and id=t and public.gali_role(w) is not null and (author=auth.uid() or public.gali_role(w)<>'resident'))
$$;
drop policy if exists spaces on public.workspaces;
create policy spaces on public.workspaces for select to authenticated using(public.gali_role(id) is not null);
drop policy if exists members on public.memberships;
create policy members on public.memberships for select to authenticated using(member=auth.uid() or public.gali_role(space)='owner');
drop policy if exists readable on public.records;
create policy readable on public.records for select to authenticated using(public.can_read(space,id));
drop policy if exists readable on public.activities;
create policy readable on public.activities for select to authenticated using(public.can_read(space,target));
drop policy if exists channels on public.channels;
create policy channels on public.channels for select to authenticated using(public.gali_role(space)='owner');
create or replace function public.create_workspace(title text) returns uuid language plpgsql security definer set search_path='' as $$
declare w uuid;
begin
 if auth.uid() is null then raise exception 'denied'; end if;
 insert into public.workspaces(name) values(trim(title)) returning id into w;
 insert into public.memberships values(w,auth.uid(),'owner');
 insert into public.channels(space,slug) values(w,'road');
 return w;
end $$;
create or replace function public.assign_member(w uuid,person uuid,permission text) returns void language plpgsql security definer set search_path='' as $$
begin
 if public.gali_role(w) is distinct from 'owner' or permission not in ('resident','reviewer','inspector') or person=auth.uid() then raise exception 'denied';end if;
 insert into public.memberships values(w,person,permission) on conflict(space,member) do update set role=excluded.role where public.memberships.role<>'owner';
end $$;
create or replace function public.reserve_photo(w uuid,t uuid,op_id uuid) returns text language plpgsql security definer set search_path='' as $$
declare path_name text:=w::text||'/'||t::text||'/'||op_id::text||'.jpg';
begin
 if public.gali_role(w) is null or (exists(select 1 from public.records where space=w and id=t) and not public.can_read(w,t)) then raise exception 'denied';end if;
 insert into gali.uploads(space,target,op,actor,path) values(w,t,op_id,auth.uid(),path_name) on conflict do nothing;
 if not exists(select 1 from gali.uploads where path=path_name and actor=auth.uid()) then raise exception 'denied';end if;
 return path_name;
end $$;
create or replace function public.submit_event(a jsonb,media text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare w uuid:=(a->>'workspace')::uuid;t uuid:=(a->>'target')::uuid;op uuid:=(a->>'id')::uuid;
who uuid:=auth.uid();r text:=public.gali_role(w);k text:=a->>'kind';b jsonb:=a->'body';s text:=b->>'status';prev public.records;result jsonb;
begin
 if r is null or jsonb_typeof(a->'body') is distinct from 'object' or jsonb_typeof(a->'expected') is distinct from 'number' or jsonb_typeof(a->'v') is distinct from 'number' or length(a::text)>300000 or coalesce(length(trim(a->>'reason')),0)=0 or a->>'actor' is distinct from who::text or a->>'v' is distinct from '1' then raise exception 'denied';end if;
 perform pg_advisory_xact_lock(hashtextextended(w::text,0));
 select payload into result from public.activities where space=w and id=op and actor=who;
 if found then
   if result->>'target' is distinct from t::text or result->>'kind' is distinct from k then raise exception 'invalid operation reuse';end if;
   return result;
 end if;
 select * into prev from public.records where space=w and id=t for update;
 if coalesce(prev.rev,0) is distinct from (a->>'expected')::int then raise exception 'revision conflict';end if;
 if prev.rev is not null and not public.can_read(w,t) then raise exception 'denied';end if;
 if media is not null and not exists(select 1 from gali.uploads u join storage.objects o on o.name=u.path where u.actor=who and u.space=w and u.target=t and u.op=(a->>'id')::uuid and u.path=media and o.bucket_id='evidence') then raise exception 'missing upload';end if;
 if k='report' and prev.rev is null and b#>>'{issue,id}'=t::text and b#>>'{issue,workspace}'=w::text and b#>>'{issue,status}'='submitted' and b#>>'{issue,actor}'=who::text then
 s:='submitted';b:=jsonb_build_object('issue',(b->'issue')||jsonb_build_object('duplicate',null,'source','user','reports',1));
 elsif k='inspection' and r<>'resident' and coalesce(prev.state,'') not in ('reviewed_resolved','plan') and (b#>>'{result,observed}')::timestamptz<=now()+interval '5 minutes' and b#>>'{result,issue}'=t::text and b#>>'{result,workspace}'=w::text and b#>>'{result,actor}'=who::text and b#>>'{result,finding}' in ('observed_defect','not_assessed','inadequate_view','unsupported_category','no_target_defect_observed') then
 s:='observed';b:=jsonb_build_object('result',b->'result','status',s,'suggestions',b->'suggestions');
 elsif k='plan' and r in ('owner','reviewer') and (b#>>'{plan,cost,total}')::numeric <= (b#>>'{plan,config,budget}')::numeric and (prev.rev is null or prev.state='plan') then s:='plan';b:=jsonb_build_object('plan',b->'plan');
 elsif k='claim' and prev.state='action_requested' then s:='repair_claimed';b:=jsonb_build_object('status',s);
 elsif k='flag' and prev.state='reviewed_resolved' then s:=prev.state;b:='{}';
 elsif k='link' and r in ('owner','reviewer') and prev.rev is not null and (b->>'parent' is null or exists(select 1 from public.records where space=w and id=(b->>'parent')::uuid and id<>t)) then s:=prev.state;b:=jsonb_build_object('parent',b->'parent');
 elsif k='decision' and r in ('owner','reviewer') and (prev.state||'>'||s) in ('submitted>triaged','submitted>needs_more_evidence','triaged>action_requested','inspection_planned>needs_more_evidence','observed>review_required','observed>action_requested','observed>needs_more_evidence','observed>reviewed_resolved','action_requested>repair_claimed','repair_claimed>review_required','repair_claimed>needs_more_evidence','review_required>needs_more_evidence','review_required>reviewed_resolved','reviewed_resolved>reopened','reopened>action_requested','needs_more_evidence>inspection_planned') then
 if s='reviewed_resolved' and not exists(select 1 from public.activities i where i.space=w and i.target=t and i.payload->>'kind'='inspection' and i.payload#>>'{body,result,independent}'='true' and length(trim(i.payload#>>'{body,result,scope}'))>0 and i.payload#>>'{body,result,finding}'='no_target_defect_observed' and not exists(select 1 from public.activities x where x.space=w and x.target=t and (x.payload->>'revision')::int>(i.payload->>'revision')::int and x.payload->>'kind' in ('inspection','claim','decision') and x.payload#>>'{body,status}'<>'review_required') and not exists(select 1 from public.activities c where c.space=w and c.target=t and c.payload#>>'{body,status}'='repair_claimed' and c.actor=i.actor)) then raise exception 'independent inspection required';end if;
 b:=jsonb_build_object('status',s);
 else raise exception 'denied invalid action';end if;
 insert into public.records values(w,t,who,1,s) on conflict(space,id) do update set state=excluded.state,rev=public.records.rev+1;
 if k in ('report','inspection') then
   b:=b||jsonb_build_object('photoHash',a#>'{body,photoHash}','visible',a#>'{body,visible}','qualityOverride',a#>'{body,qualityOverride}','suggestions',a#>'{body,suggestions}');
 end if;
 if k='report' then b:=b||jsonb_build_object('duration',a#>'{body,duration}','landmark',a#>'{body,landmark}'); end if;
 result:=a||jsonb_build_object('body',b,'source','server','revision',coalesce(prev.rev,0)+1,'server',to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'media',media);
 insert into public.activities(space,id,target,actor,payload) values(w,op,t,who,result);
 return result;
end $$;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('evidence','evidence',false,5000000,array['image/jpeg']),('models','models',false,32000000,array['application/zip']) on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
create or replace function public.photo_access(p text,writing boolean) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from gali.uploads u where path=p and public.gali_role(space) is not null and case when writing then actor=auth.uid() and created>now()-interval '24 hours' and not exists(select 1 from public.activities e where e.space=u.space and e.id=u.op)
else (actor=auth.uid() or public.can_read(space,target)) and exists(select 1 from public.activities e where e.space=u.space and e.id=u.op and e.payload->>'media'=p) end)
$$;
drop policy if exists evidence_add on storage.objects;
create policy evidence_add on storage.objects for insert to authenticated with check(bucket_id='evidence' and public.photo_access(name,true));
drop policy if exists evidence_read on storage.objects;
create policy evidence_read on storage.objects for select to authenticated using(bucket_id='evidence' and public.photo_access(name,false));
create or replace function public.publish_model(c uuid,d text,proof jsonb) returns void language plpgsql security definer set search_path='' as $$
declare w uuid;
begin
 select space into w from public.channels where id=c for update;
 if public.gali_role(w) is distinct from 'owner' or d is null or jsonb_typeof(proof->'passed') is distinct from 'boolean' or length(proof::text)>12000 or d!~'^[a-f0-9]{64}$' or proof->>'bundle' is distinct from d or proof->>'status' is distinct from 'trained_evaluated' or proof->>'passed' is distinct from 'true' or proof->>'runtime' is distinct from '1.23.2/v1' or not exists(select 1 from storage.objects where bucket_id='models' and name=c::text||'/'||d||'.zip') then raise exception 'denied';end if;
 insert into gali.artifacts values(c,d,proof) on conflict do nothing;
 update public.channels set previous=active,active=d where id=c and active is distinct from d;
end $$;
create or replace function public.published(c uuid) returns text language sql stable security definer set search_path='' as $$
 select active from public.channels where id=c
$$;
create or replace function public.model_read(p text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.channels where id::text||'/'||active||'.zip'=p or (public.gali_role(space)='owner' and split_part(p,'/',1)=id::text))
$$;
drop policy if exists models_read on storage.objects;
create policy models_read on storage.objects for select to anon,authenticated using(bucket_id='models' and public.model_read(name));
drop policy if exists models_write on storage.objects;
create policy models_write on storage.objects for insert to authenticated with check(bucket_id='models' and exists(select 1 from public.channels where id::text=split_part(name,'/',1) and public.gali_role(space)='owner' and name~'^[a-f0-9-]+/[a-f0-9]{64}\.zip$'));
create or replace function public.reserve_call(req uuid,n int,cap int) returns boolean language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid();
begin
 perform pg_advisory_xact_lock(517723);
 if a is null or n not in (0,1) or cap is null or (select count(*) from gali.calls where at_time>=date_trunc('day',now()))>=least(cap,50)
 or (select count(*) from gali.calls where actor=a and at_time>=date_trunc('day',now()))>=8 or (select count(*) from gali.calls where until_time>now())>=2 or exists(select 1 from gali.calls where actor=a and until_time>now()) then return false;end if;
 insert into gali.calls(actor,request,attempt) values(a,req,n) on conflict do nothing;
 return found;
end $$;
create or replace function public.release_call(req uuid,n int) returns void language sql security definer set search_path='' as $$
update gali.calls set until_time=now() where actor=auth.uid() and request=req and attempt=n
$$;
revoke execute on function public.gali_role(uuid),public.can_read(uuid,uuid),public.create_workspace(text),public.assign_member(uuid,uuid,text),public.reserve_photo(uuid,uuid,uuid),public.submit_event(jsonb,text),public.photo_access(text,boolean),public.publish_model(uuid,text,jsonb),public.reserve_call(uuid,int,int),public.release_call(uuid,int),public.model_read(text),public.published(uuid) from public,anon;
grant execute on function public.gali_role(uuid),public.can_read(uuid,uuid),public.create_workspace(text),public.assign_member(uuid,uuid,text),public.reserve_photo(uuid,uuid,uuid),public.submit_event(jsonb,text),public.photo_access(text,boolean),public.publish_model(uuid,text,jsonb),public.reserve_call(uuid,int,int),public.release_call(uuid,int),public.model_read(text),public.published(uuid) to authenticated;
grant execute on function public.model_read(text),public.published(uuid) to anon;
