-- ============================================================================
-- ACCESSO DOCENTI
-- Codici personali per i docenti, registro di chi usa le presentazioni e quando,
-- e blocco delle scritture: solo un docente con un codice valido muove le slide
-- della classe, dà il via ai livelli e pubblica i voti sul proiettore.
--
-- Come si usa: Supabase → SQL Editor → incolla tutto questo file → Run.
-- Si può rieseguire senza perdere dati (crea solo quello che manca).
-- Istruzioni complete: supabase/ACCESSO-DOCENTI.md
-- ============================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------- tabelle ---

-- chi può aprire la pagina di gestione (il proprietario del materiale)
create table if not exists public.dz_owners(
  uid uuid primary key
);

-- richieste di accesso mandate dai docenti
create table if not exists public.dz_requests(
  id         bigint generated always as identity primary key,
  name       text not null,
  school     text,
  email      text not null,
  note       text,
  created_at timestamptz not null default now(),
  status     text not null default 'attesa' check (status in ('attesa','approvata','rifiutata')),
  teacher_id bigint
);
-- la scuola non si chiede più: colonna facoltativa anche sui database già creati
alter table public.dz_requests alter column school drop not null;

-- docenti con un codice. Il codice non è salvato: solo la sua impronta (sha-256)
create table if not exists public.dz_teachers(
  id         bigint generated always as identity primary key,
  name       text not null,
  school     text,
  email      text,
  code_hash  bytea unique,
  code_hint  text,
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

-- un accesso = un PC su cui il docente ha scritto il codice (vale 12 ore)
create table if not exists public.dz_sessions(
  id         bigint generated always as identity primary key,
  teacher_id bigint not null references public.dz_teachers(id) on delete cascade,
  tok_hash   bytea not null unique,
  started_at timestamptz not null default now(),
  last_seen  timestamptz not null default now(),
  expires_at timestamptz not null,
  ended_at   timestamptz
);

-- un utilizzo = un modulo aperto con una classe (codice di 4 caratteri)
create table if not exists public.dz_uses(
  id         bigint generated always as identity primary key,
  session_id bigint not null references public.dz_sessions(id) on delete cascade,
  teacher_id bigint not null references public.dz_teachers(id) on delete cascade,
  module     text not null,
  room       text not null default '',
  first_at   timestamptz not null default now(),
  last_at    timestamptz not null default now(),
  max_slide  int,
  students   int not null default 0,
  unique(session_id, module, room)
);
create index if not exists dz_uses_last on public.dz_uses(last_at desc);
create index if not exists dz_sessions_teacher on public.dz_sessions(teacher_id, last_seen desc);

-- nessuno legge o scrive queste tabelle direttamente: solo le funzioni qui sotto
alter table public.dz_owners   enable row level security;
alter table public.dz_requests enable row level security;
alter table public.dz_teachers enable row level security;
alter table public.dz_sessions enable row level security;
alter table public.dz_uses     enable row level security;
revoke all on public.dz_owners, public.dz_requests, public.dz_teachers, public.dz_sessions, public.dz_uses from anon, authenticated;

-- ---------------------------------------------------------------- aiuti ---

create or replace function public.dz_hash(t text) returns bytea
language sql immutable set search_path = '' as $$
  select extensions.digest(coalesce(t,''), 'sha256')
$$;

create or replace function public.dz_norm(c text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(upper(coalesce(c,'')), '[^A-Z0-9]', '', 'g')
$$;

-- codice nuovo: 12 caratteri senza 0, 1, I, O (60 bit casuali), es. K7P3-XW9Q-MN4T
create or replace function public.dz_new_code() returns text
language plpgsql volatile set search_path = '' as $$
declare b bytea := extensions.gen_random_bytes(12);
        a text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        s text := '';
begin
  for i in 0..11 loop s := s || substr(a, (get_byte(b, i) % 32) + 1, 1); end loop;
  return substr(s,1,4) || '-' || substr(s,5,4) || '-' || substr(s,9,4);
end $$;

-- chiavi che scrivono i PC e i telefoni dei ragazzi: classe (4) + lettera + id del dispositivo (3)
create or replace function public.dz_student_key(r text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(r ~ '^[A-Z0-9]{4}[A-Z][A-Z0-9]{3}$', false)
$$;

-- la richiesta arriva da un PC con un accesso docente valido (intestazione x-docente)
create or replace function public.dz_teacher_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(
    select 1 from public.dz_sessions s join public.dz_teachers t on t.id = s.teacher_id
    where s.tok_hash = public.dz_hash(nullif(current_setting('request.headers', true), '')::json->>'x-docente')
      and s.expires_at > now() and s.ended_at is null and t.active)
$$;

create or replace function public.dz_is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.dz_owners where uid = auth.uid())
$$;

-- ------------------------------------------- blocco delle scritture del docente ---
-- Lettura libera (i PC e i telefoni seguono il proiettore).
-- Scrittura: le chiavi dei ragazzi sì, quelle del docente solo con un accesso valido.
-- Le regole vecchie di vote_rooms vengono sostituite da queste tre.
do $$ declare p record; begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'vote_rooms' loop
    execute format('drop policy %I on public.vote_rooms', p.policyname);
  end loop;
end $$;
alter table public.vote_rooms enable row level security;
create policy dz_read on public.vote_rooms for select to anon, authenticated using (true);
create policy dz_ins  on public.vote_rooms for insert to anon, authenticated
  with check (public.dz_student_key(room) or public.dz_teacher_ok());
create policy dz_upd  on public.vote_rooms for update to anon, authenticated
  using      (public.dz_student_key(room) or public.dz_teacher_ok())
  with check (public.dz_student_key(room) or public.dz_teacher_ok());

-- --------------------------------------------------- funzioni per i docenti ---

-- richiesta di un codice (dal riquadro «Non hai un codice?»)
create or replace function public.dz_request(p_name text, p_school text, p_email text, p_note text default null)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare n text := btrim(coalesce(p_name,'')); s text := nullif(btrim(coalesce(p_school,'')),'');
        e text := lower(btrim(coalesce(p_email,''))); x text := nullif(btrim(coalesce(p_note,'')),'');
begin
  if length(n) not between 2 and 80 or length(coalesce(s,'')) > 120
     or length(e) > 120 or e !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
     or length(coalesce(x,'')) > 500 then
    raise exception 'dati' using errcode = '22023';
  end if;
  if exists(select 1 from public.dz_requests where email = e and status = 'attesa') then return true; end if;
  if (select count(*) from public.dz_requests where status = 'attesa') >= 50 then
    raise exception 'troppe' using errcode = '22023';
  end if;
  insert into public.dz_requests(name, school, email, note) values (n, s, e, x);
  return true;
end $$;

-- il docente scrive il codice: in cambio riceve un accesso di 12 ore per questo PC
create or replace function public.dz_login(p_code text)
returns json language plpgsql volatile security definer set search_path = '' as $$
declare t public.dz_teachers; tok text; ex timestamptz := now() + interval '12 hours';
begin
  select * into t from public.dz_teachers where code_hash = public.dz_hash(public.dz_norm(p_code)) and active;
  if not found then perform pg_sleep(0.4); return null; end if;
  tok := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.dz_sessions(teacher_id, tok_hash, expires_at) values (t.id, public.dz_hash(tok), ex);
  return json_build_object('tok', tok, 'name', t.name, 'exp', floor(extract(epoch from ex) * 1000));
end $$;

-- ogni minuto la presentazione dice: sono ancora qui, modulo, classe, slide
create or replace function public.dz_ping(p_tok text, p_module text default '', p_room text default '', p_slide int default null)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare s public.dz_sessions; m text; r text; n int := 0;
begin
  select ss.* into s from public.dz_sessions ss join public.dz_teachers t on t.id = ss.teacher_id
   where ss.tok_hash = public.dz_hash(p_tok) and ss.expires_at > now() and ss.ended_at is null and t.active;
  if not found then return false; end if;
  update public.dz_sessions set last_seen = now() where id = s.id;
  m := lower(coalesce(p_module,''));
  if m = '' then return true; end if;
  if m !~ '^[a-z0-9-]{1,40}\.html$' then m := 'altro'; end if;
  r := upper(coalesce(p_room,''));
  if r !~ '^[A-Z0-9]{4}$' then r := ''; end if;
  if r <> '' then
    select greatest(count(*) filter (where room like r || 'Z___'), count(*) filter (where room like r || 'U___'))
      into n from public.vote_rooms
     where (room like r || 'Z___' or room like r || 'U___') and updated_at > now() - interval '8 hours';
  end if;
  insert into public.dz_uses(session_id, teacher_id, module, room, max_slide, students)
  values (s.id, s.teacher_id, m, r, p_slide, n)
  on conflict (session_id, module, room) do update
     set last_at = now(),
         max_slide = greatest(public.dz_uses.max_slide, excluded.max_slide),
         students  = greatest(public.dz_uses.students, excluded.students);
  return true;
end $$;

create or replace function public.dz_logout(p_tok text)
returns boolean language sql volatile security definer set search_path = '' as $$
  update public.dz_sessions set ended_at = now() where tok_hash = public.dz_hash(p_tok) and ended_at is null;
  select true
$$;

-- --------------------------------------------- funzioni della pagina di gestione ---

create or replace function public.dz_admin()
returns json language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.dz_is_owner() then raise exception 'non autorizzato' using errcode = '42501'; end if;
  return json_build_object(
    'requests', coalesce((select json_agg(x order by x.created_at desc) from (
        select id, name, school, email, note, created_at, status from public.dz_requests
         where status = 'attesa' or created_at > now() - interval '30 days') x), '[]'::json),
    'teachers', coalesce((select json_agg(x order by x.name) from (
        select t.id, t.name, t.school, t.email, t.active, t.created_at, t.revoked_at, t.code_hint,
               (select max(u.last_at) from public.dz_uses u where u.teacher_id = t.id) as last_use,
               (select count(*) from public.dz_uses u where u.teacher_id = t.id) as uses,
               (select count(*) from public.dz_sessions s where s.teacher_id = t.id and s.ended_at is null
                   and s.expires_at > now() and s.last_seen > now() - interval '3 minutes') as live
          from public.dz_teachers t) x), '[]'::json),
    'uses', coalesce((select json_agg(x order by x.first_at desc) from (
        select u.id, u.teacher_id, t.name, u.module, u.room, u.first_at, u.last_at, u.max_slide, u.students, u.session_id
          from public.dz_uses u join public.dz_teachers t on t.id = u.teacher_id
         order by u.first_at desc limit 1000) x), '[]'::json));
end $$;

-- crea il docente e il suo codice. Il codice si vede solo adesso: poi resta solo l'impronta
create or replace function public.dz_make(p_name text, p_school text, p_email text)
returns json language plpgsql volatile security definer set search_path = '' as $$
declare c text := public.dz_new_code(); i bigint;
begin
  if not public.dz_is_owner() then raise exception 'non autorizzato' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_name,''))) < 2 then raise exception 'nome' using errcode = '22023'; end if;
  insert into public.dz_teachers(name, school, email, code_hash, code_hint)
  values (btrim(p_name), nullif(btrim(coalesce(p_school,'')),''), nullif(lower(btrim(coalesce(p_email,''))),''),
          public.dz_hash(public.dz_norm(c)), right(c, 4))
  returning id into i;
  return json_build_object('teacher_id', i, 'code', c);
end $$;

create or replace function public.dz_approve(p_req bigint)
returns json language plpgsql volatile security definer set search_path = '' as $$
declare q public.dz_requests; j json;
begin
  if not public.dz_is_owner() then raise exception 'non autorizzato' using errcode = '42501'; end if;
  select * into q from public.dz_requests where id = p_req and status = 'attesa' for update;
  if not found then raise exception 'richiesta' using errcode = '22023'; end if;
  j := public.dz_make(q.name, q.school, q.email);
  update public.dz_requests set status = 'approvata', teacher_id = (j->>'teacher_id')::bigint where id = p_req;
  return j;
end $$;

create or replace function public.dz_reject(p_req bigint)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.dz_is_owner() then raise exception 'non autorizzato' using errcode = '42501'; end if;
  update public.dz_requests set status = 'rifiutata' where id = p_req and status = 'attesa';
  return true;
end $$;

-- codice nuovo per un docente (perso, o passato ad altri): il vecchio smette subito di valere
create or replace function public.dz_newcode(p_teacher bigint)
returns json language plpgsql volatile security definer set search_path = '' as $$
declare c text := public.dz_new_code();
begin
  if not public.dz_is_owner() then raise exception 'non autorizzato' using errcode = '42501'; end if;
  update public.dz_teachers set code_hash = public.dz_hash(public.dz_norm(c)), code_hint = right(c, 4),
         active = true, revoked_at = null where id = p_teacher;
  if not found then raise exception 'docente' using errcode = '22023'; end if;
  update public.dz_sessions set ended_at = now() where teacher_id = p_teacher and ended_at is null;
  return json_build_object('teacher_id', p_teacher, 'code', c);
end $$;

-- blocca un docente: il codice non vale più e i PC dove è aperto tornano alla schermata d'accesso
create or replace function public.dz_revoke(p_teacher bigint)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.dz_is_owner() then raise exception 'non autorizzato' using errcode = '42501'; end if;
  update public.dz_teachers set active = false, revoked_at = now() where id = p_teacher;
  update public.dz_sessions set ended_at = now() where teacher_id = p_teacher and ended_at is null;
  return true;
end $$;

-- cancella un docente e tutto il suo registro (per esempio se lo chiede lui)
create or replace function public.dz_forget(p_teacher bigint)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.dz_is_owner() then raise exception 'non autorizzato' using errcode = '42501'; end if;
  update public.dz_requests set teacher_id = null where teacher_id = p_teacher;
  delete from public.dz_teachers where id = p_teacher;
  return true;
end $$;

-- ---------------------------------------------------------------- permessi ---
revoke execute on function
  public.dz_hash(text), public.dz_norm(text), public.dz_new_code(), public.dz_student_key(text),
  public.dz_teacher_ok(), public.dz_is_owner(),
  public.dz_request(text,text,text,text), public.dz_login(text), public.dz_ping(text,text,text,int), public.dz_logout(text),
  public.dz_admin(), public.dz_make(text,text,text), public.dz_approve(bigint), public.dz_reject(bigint),
  public.dz_newcode(bigint), public.dz_revoke(bigint), public.dz_forget(bigint)
  from public, anon, authenticated;

-- le regole di vote_rooms chiamano queste due: servono a tutti
grant execute on function public.dz_student_key(text), public.dz_teacher_ok() to anon, authenticated;
-- pagine dei docenti
grant execute on function public.dz_request(text,text,text,text), public.dz_login(text),
  public.dz_ping(text,text,text,int), public.dz_logout(text) to anon, authenticated;
-- pagina di gestione (dentro controllano che sia il proprietario)
grant execute on function public.dz_admin(), public.dz_make(text,text,text), public.dz_approve(bigint),
  public.dz_reject(bigint), public.dz_newcode(bigint), public.dz_revoke(bigint), public.dz_forget(bigint) to authenticated;
