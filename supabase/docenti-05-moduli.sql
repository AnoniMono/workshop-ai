-- Accesso docenti, modifica 5 (2026-12-26): ogni codice apre solo i moduli scelti da Martina.
-- Da applicare dopo docenti.sql e le modifiche 02, 03 e 04. Si può rieseguire.
--
-- Moduli: 1 = ai-workshop.html (Intelligenza artificiale), 2 = bioinformatica.html,
--         3 = stampa-3d-robotica.html. Un codice per docente; i moduli si cambiano quando si vuole
--         da gestione.html, senza mandare un codice nuovo. I docenti che esistono già tengono tutti e tre.
-- Il server rifiuta l'accesso a un modulo non dato (dz_ping risponde null e non registra niente).
-- Limite: le scritture del docente (slide della classe, voti) non dicono di quale modulo sono, quindi
-- un docente con un codice valido che apre gli strumenti per sviluppatori potrebbe ancora sbloccare un
-- altro modulo sul proprio schermo. Gli studenti restano esclusi come prima.

alter table public.dz_teachers add column if not exists modules smallint[] not null default '{1,2,3}';
alter table public.dz_requests add column if not exists modules smallint[];

-- elenco pulito: solo 1, 2, 3, in ordine, senza doppioni
create or replace function public.dz_mods(p smallint[]) returns smallint[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(distinct m order by m), '{}')::smallint[] from unnest(p) m where m between 1 and 3
$$;

-- nome del file della presentazione → numero del modulo (null per la pagina dei moduli e il resto)
create or replace function public.dz_mod_no(p text) returns smallint
language sql immutable set search_path = '' as $$
  select case lower(coalesce(p,'')) when 'ai-workshop.html' then 1 when 'bioinformatica.html' then 2
                                     when 'stampa-3d-robotica.html' then 3 end::smallint
$$;

-- richiesta: in più, i moduli che il docente dice di volere (facoltativi, decide Martina)
drop function if exists public.dz_request(text, text, text, text);
create or replace function public.dz_request(p_name text, p_school text, p_email text, p_note text default null,
                                             p_modules smallint[] default null)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare n text := btrim(coalesce(p_name,'')); s text := nullif(btrim(coalesce(p_school,'')),'');
        e text := lower(btrim(coalesce(p_email,''))); x text := nullif(btrim(coalesce(p_note,'')),'');
        md smallint[] := nullif(public.dz_mods(p_modules), '{}');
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
  insert into public.dz_requests(name, school, email, note, modules) values (n, s, e, x, md);
  return true;
end $$;

-- login: risponde anche con i moduli del docente
create or replace function public.dz_login(p_code text)
returns json language plpgsql volatile security definer set search_path = '' as $$
declare t public.dz_teachers; tok text; ex timestamptz := now() + interval '12 hours';
begin
  select * into t from public.dz_teachers where code_hash = public.dz_hash(public.dz_norm(p_code)) and active;
  if not found then perform pg_sleep(0.4); return null; end if;
  tok := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.dz_sessions(teacher_id, tok_hash, expires_at) values (t.id, public.dz_hash(tok), ex);
  return json_build_object('tok', tok, 'name', t.name, 'exp', floor(extract(epoch from ex) * 1000), 'modules', t.modules);
end $$;

-- la pagina chiede i moduli aggiornati (Martina può cambiarli mentre l'accesso è aperto)
create or replace function public.dz_me(p_tok text)
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object('name', t.name, 'modules', t.modules)
    from public.dz_sessions s join public.dz_teachers t on t.id = s.teacher_id
   where s.tok_hash = public.dz_hash(p_tok) and s.expires_at > now() and s.ended_at is null and t.active
$$;

-- ogni minuto: false = accesso chiuso, null = questo modulo non è dato, true = tutto bene
create or replace function public.dz_ping(p_tok text, p_module text default '', p_room text default '', p_slide int default null)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare s public.dz_sessions; mods smallint[]; m text; r text; n int := 0; no smallint;
begin
  select ss.* into s from public.dz_sessions ss join public.dz_teachers t on t.id = ss.teacher_id
   where ss.tok_hash = public.dz_hash(p_tok) and ss.expires_at > now() and ss.ended_at is null and t.active;
  if not found then return false; end if;
  select t.modules into mods from public.dz_teachers t where t.id = s.teacher_id;
  update public.dz_sessions set last_seen = now() where id = s.id;
  m := lower(coalesce(p_module,''));
  if m = '' then return true; end if;
  no := public.dz_mod_no(m);
  if no is not null and not (no = any(mods)) then return null; end if;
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

-- gestione.html: in più i moduli di richieste e docenti
create or replace function public.dz_admin()
returns json language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.dz_is_owner() then raise exception 'non autorizzato' using errcode = '42501'; end if;
  return json_build_object(
    'requests', coalesce((select json_agg(x order by x.created_at desc) from (
        select id, name, school, email, note, created_at, status, modules from public.dz_requests
         where status = 'attesa' or created_at > now() - interval '30 days') x), '[]'::json),
    'teachers', coalesce((select json_agg(x order by x.name) from (
        select t.id, t.name, t.school, t.email, t.active, t.created_at, t.revoked_at, t.code_hint, t.modules,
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

-- crea il docente con i suoi moduli (senza moduli: tutti e tre)
drop function if exists public.dz_make(text, text, text);
create or replace function public.dz_make(p_name text, p_school text, p_email text, p_modules smallint[] default null)
returns json language plpgsql volatile security definer set search_path = '' as $$
declare c text := public.dz_new_code(); i bigint; n text := btrim(coalesce(p_name,''));
        e text := nullif(lower(btrim(coalesce(p_email,''))),'');
        md smallint[] := coalesce(nullif(public.dz_mods(p_modules), '{}'), '{1,2,3}');
begin
  if not public.dz_is_owner() then raise exception 'non autorizzato' using errcode = '42501'; end if;
  if length(n) < 2 then raise exception 'nome' using errcode = '22023'; end if;
  insert into public.dz_teachers(name, school, email, code_hash, code_hint, modules)
  values (n, nullif(btrim(coalesce(p_school,'')),''), e, public.dz_hash(public.dz_norm(c)), right(c, 4), md)
  returning id into i;
  return json_build_object('teacher_id', i, 'code', c, 'name', n, 'email', e, 'modules', md);
end $$;

-- approva: i moduli scelti da Martina, altrimenti quelli chiesti, altrimenti tutti
drop function if exists public.dz_approve(bigint);
create or replace function public.dz_approve(p_req bigint, p_modules smallint[] default null)
returns json language plpgsql volatile security definer set search_path = '' as $$
declare q public.dz_requests; j json;
begin
  if not public.dz_is_owner() then raise exception 'non autorizzato' using errcode = '42501'; end if;
  select * into q from public.dz_requests where id = p_req and status = 'attesa' for update;
  if not found then raise exception 'richiesta' using errcode = '22023'; end if;
  j := public.dz_make(q.name, q.school, q.email, coalesce(nullif(public.dz_mods(p_modules), '{}'), q.modules));
  update public.dz_requests set status = 'approvata', teacher_id = (j->>'teacher_id')::bigint where id = p_req;
  return j;
end $$;

create or replace function public.dz_newcode(p_teacher bigint)
returns json language plpgsql volatile security definer set search_path = '' as $$
declare c text := public.dz_new_code(); t public.dz_teachers;
begin
  if not public.dz_is_owner() then raise exception 'non autorizzato' using errcode = '42501'; end if;
  update public.dz_teachers set code_hash = public.dz_hash(public.dz_norm(c)), code_hint = right(c, 4),
         active = true, revoked_at = null where id = p_teacher returning * into t;
  if not found then raise exception 'docente' using errcode = '22023'; end if;
  update public.dz_sessions set ended_at = now() where teacher_id = p_teacher and ended_at is null;
  return json_build_object('teacher_id', p_teacher, 'code', c, 'name', t.name, 'email', t.email, 'modules', t.modules);
end $$;

-- cambia i moduli di un docente: vale entro un minuto anche sui PC dove è aperto
create or replace function public.dz_set_modules(p_teacher bigint, p_modules smallint[])
returns smallint[] language plpgsql volatile security definer set search_path = '' as $$
declare md smallint[] := public.dz_mods(p_modules);
begin
  if not public.dz_is_owner() then raise exception 'non autorizzato' using errcode = '42501'; end if;
  update public.dz_teachers set modules = md where id = p_teacher;
  if not found then raise exception 'docente' using errcode = '22023'; end if;
  return md;
end $$;

-- avviso Telegram: in più i moduli chiesti
create or replace function public.dz_tg_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
declare tok text; chat text; site text := 'https://anonimono.github.io/workshop-ai/gestione.html';
begin
  begin
    select decrypted_secret into tok  from vault.decrypted_secrets where name = 'dz_tg_token';
    select decrypted_secret into chat from vault.decrypted_secrets where name = 'dz_tg_chat';
    if tok is null or chat is null then return new; end if;
    perform net.http_post(
      url     := 'https://api.telegram.org/bot' || tok || '/sendMessage',
      headers := '{"Content-Type":"application/json"}'::jsonb,
      body    := jsonb_build_object(
        'chat_id', chat,
        'text', 'Nuova richiesta di codice docente' || E'\n\n' || new.name || E'\n' || new.email
                || case when new.modules is null then '' else E'\nModuli: ' || array_to_string(new.modules, ', ') end,
        'disable_web_page_preview', true,
        'reply_markup', jsonb_build_object('inline_keyboard', jsonb_build_array(
          jsonb_build_array(jsonb_build_object('text', 'Manda il codice', 'callback_data', 'ok:' || new.id),
                            jsonb_build_object('text', 'Rifiuta', 'callback_data', 'no:' || new.id)),
          jsonb_build_array(jsonb_build_object('text', 'Scegli i moduli', 'url', site || '#richieste'))))));
  exception when others then
    null; -- un problema con Telegram non deve mai bloccare la richiesta
  end;
  return new;
end $$;

-- ---------------------------------------------------------------- permessi ---
revoke execute on function public.dz_mods(smallint[]), public.dz_mod_no(text),
  public.dz_request(text,text,text,text,smallint[]), public.dz_me(text),
  public.dz_make(text,text,text,smallint[]), public.dz_approve(bigint,smallint[]),
  public.dz_set_modules(bigint,smallint[]), public.dz_tg_notify()
  from public, anon, authenticated;
grant execute on function public.dz_request(text,text,text,text,smallint[]), public.dz_me(text) to anon, authenticated;
grant execute on function public.dz_make(text,text,text,smallint[]), public.dz_approve(bigint,smallint[]),
  public.dz_set_modules(bigint,smallint[]) to authenticated, service_role;
