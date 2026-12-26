-- Accesso docenti, modifica 6 (2026-12-26): avviso su Telegram a ogni uso, controllo col calendario, resoconto mensile.
-- Da applicare dopo docenti.sql e le modifiche 02-05. Si può rieseguire.
--
-- 1. Quando un docente apre una presentazione (primo ping di sessione + modulo), il database chiama dz-telegram.
--    La funzione guarda il calendario Outlook (link ICS nel Vault, dz_calendar_ics) e manda a Martina:
--    docente, modulo, classe, «In programma» o «Fuori programma», con «Chiudi sessione» e «Blocca docente».
--    Niente si chiude da solo: chi prepara la lezione fuori orario resta dentro finché Martina non decide.
-- 2. Il 1° di ogni mese alle 8 (ora italiana) arriva il resoconto del mese prima. /utilizzo lo dà quando si vuole.
--
-- Vault: dz_hook_secret lo crea questo file (serve a far accettare alla funzione solo le chiamate del database).
--        dz_calendar_ics lo aggiunge Martina: il link ICS del calendario pubblicato da Outlook.

create extension if not exists pg_net;
create extension if not exists pg_cron;

do $$ begin
  if not exists (select 1 from vault.secrets where name = 'dz_hook_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(24), 'hex'), 'dz_hook_secret',
                                'Chiamate dal database a dz-telegram');
  end if;
end $$;

alter table public.dz_uses add column if not exists in_slot boolean;   -- null = calendario non controllato
alter table public.dz_uses add column if not exists slot text;          -- titolo dell'evento trovato

-- chiamata dal database alla funzione
create or replace function public.dz_hook(p_body jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare sec text;
begin
  select decrypted_secret into sec from vault.decrypted_secrets where name = 'dz_hook_secret';
  if sec is null then return; end if;
  perform net.http_post(
    url     := 'https://ylkwwzvhqfwirxqlufai.supabase.co/functions/v1/dz-telegram',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-dz-hook', sec),
    body    := p_body,
    timeout_milliseconds := 30000);
end $$;

-- la funzione controlla che la chiamata venga dal database
create or replace function public.dz_hook_ok(p_secret text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(p_secret <> '' and p_secret = (select decrypted_secret from vault.decrypted_secrets where name = 'dz_hook_secret'), false)
$$;

create or replace function public.dz_calendar_url() returns text
language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'dz_calendar_ics'
$$;

-- nuovo uso di una presentazione: un avviso per sessione e modulo (non per ogni cambio di classe)
create or replace function public.dz_use_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    if public.dz_mod_no(new.module) is null then return new; end if;
    if exists (select 1 from public.dz_uses u where u.session_id = new.session_id and u.module = new.module and u.id <> new.id) then
      return new;
    end if;
    perform public.dz_hook(jsonb_build_object('kind', 'use', 'id', new.id));
  exception when others then
    null; -- un problema con l'avviso non deve mai bloccare la presentazione
  end;
  return new;
end $$;

drop trigger if exists dz_use_after_insert on public.dz_uses;
create trigger dz_use_after_insert after insert on public.dz_uses
  for each row execute function public.dz_use_notify();

-- dati per l'avviso
create or replace function public.dz_use_info(p_use bigint) returns json
language plpgsql stable security definer set search_path = '' as $$
declare r json;
begin
  if not public.dz_is_owner() then raise exception 'non autorizzato' using errcode = '42501'; end if;
  select json_build_object('id', u.id, 'session_id', u.session_id, 'teacher_id', u.teacher_id, 'name', t.name,
                           'email', t.email, 'module', u.module, 'room', u.room, 'first_at', u.first_at,
                           'students', u.students, 'ended', s.ended_at is not null)
    into r
    from public.dz_uses u join public.dz_teachers t on t.id = u.teacher_id join public.dz_sessions s on s.id = u.session_id
   where u.id = p_use;
  return r;
end $$;

create or replace function public.dz_mark_use(p_use bigint, p_in_slot boolean, p_slot text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.dz_is_owner() then raise exception 'non autorizzato' using errcode = '42501'; end if;
  update public.dz_uses set in_slot = p_in_slot, slot = left(p_slot, 200) where id = p_use;
end $$;

-- chiude una sessione: la presentazione torna alla schermata d'accesso entro un minuto; il codice resta valido
create or replace function public.dz_end_session(p_session bigint) returns json
language plpgsql volatile security definer set search_path = '' as $$
declare n text;
begin
  if not public.dz_is_owner() then raise exception 'non autorizzato' using errcode = '42501'; end if;
  update public.dz_sessions set ended_at = coalesce(ended_at, now()) where id = p_session;
  if not found then raise exception 'sessione' using errcode = '22023'; end if;
  select t.name into n from public.dz_sessions s join public.dz_teachers t on t.id = s.teacher_id where s.id = p_session;
  return json_build_object('name', n);
end $$;

-- resoconto di un mese (ora italiana). p_offset 0 = mese in corso, -1 = mese scorso
create or replace function public.dz_report(p_offset int default -1) returns json
language plpgsql stable security definer set search_path = '' as $$
declare a timestamptz; b timestamptz; lt timestamp := now() at time zone 'Europe/Rome';
begin
  if not public.dz_is_owner() then raise exception 'non autorizzato' using errcode = '42501'; end if;
  a := (date_trunc('month', lt) + make_interval(months => p_offset)) at time zone 'Europe/Rome';
  b := (date_trunc('month', lt) + make_interval(months => p_offset + 1)) at time zone 'Europe/Rome';
  return json_build_object(
    'from', a, 'to', b,
    'teachers', coalesce((select json_agg(x order by x.minutes desc) from (
        select t.name,
               count(distinct u.session_id)                                         as lessons,
               array_agg(distinct public.dz_mod_no(u.module) order by public.dz_mod_no(u.module)) as modules,
               round(sum(extract(epoch from u.last_at - u.first_at)) / 60)::int     as minutes,
               coalesce(max(u.students), 0)                                         as students,
               count(*) filter (where u.in_slot is false)                           as outside
          from public.dz_uses u join public.dz_teachers t on t.id = u.teacher_id
         where u.first_at >= a and u.first_at < b and public.dz_mod_no(u.module) is not null
         group by t.id, t.name) x), '[]'::json),
    'modules', coalesce((select json_agg(x order by x.module) from (
        select public.dz_mod_no(u.module) as module, count(distinct u.session_id) as lessons,
               round(sum(extract(epoch from u.last_at - u.first_at)) / 60)::int as minutes
          from public.dz_uses u
         where u.first_at >= a and u.first_at < b and public.dz_mod_no(u.module) is not null
         group by 1) x), '[]'::json),
    'new_teachers', (select count(*) from public.dz_teachers where created_at >= a and created_at < b));
end $$;

-- resoconto mensile: il 1° del mese alle 6 UTC (7 o 8 in Italia), la funzione lo manda su Telegram
do $$ begin
  if exists (select 1 from cron.job where jobname = 'dz-resoconto-mensile') then
    perform cron.unschedule('dz-resoconto-mensile');
  end if;
end $$;
select cron.schedule('dz-resoconto-mensile', '0 6 1 * *', $$select public.dz_hook('{"kind":"report"}'::jsonb)$$);

-- ---------------------------------------------------------------- permessi ---
revoke execute on function public.dz_hook(jsonb), public.dz_hook_ok(text), public.dz_calendar_url(),
  public.dz_use_notify(), public.dz_use_info(bigint), public.dz_mark_use(bigint, boolean, text),
  public.dz_end_session(bigint), public.dz_report(int)
  from public, anon, authenticated;
grant execute on function public.dz_hook_ok(text), public.dz_calendar_url(), public.dz_use_info(bigint),
  public.dz_mark_use(bigint, boolean, text) to service_role;
grant execute on function public.dz_end_session(bigint), public.dz_report(int) to authenticated, service_role;
