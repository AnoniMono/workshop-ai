-- Accesso docenti, modifica 7 (2026-12-26): orari SAIHUB dal calendario Outlook tramite Power Automate.
-- Da applicare dopo docenti.sql e le modifiche 02-06. Si può rieseguire.
--
-- Un flusso di Power Automate (account di Martina) ogni ora legge il calendario dei prossimi mesi,
-- tiene solo gli eventi con SAIHUB nel titolo o nel luogo e li manda a dz_slots_sync.
-- Ogni invio sostituisce gli eventi di quel periodo: spostamenti e cancellazioni si aggiornano da soli.
-- Gli altri appuntamenti del calendario non escono da Outlook.
-- L'avviso di uso (dz-telegram) guarda prima questi orari, poi il link ICS se c'è.
--
-- Vault: dz_cal_secret lo crea questo file. Martina lo copia dal Vault nel flusso (campo p_secret).

do $$ begin
  if not exists (select 1 from vault.secrets where name = 'dz_cal_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(24), 'hex'), 'dz_cal_secret',
                                'Power Automate → dz_slots_sync');
  end if;
end $$;

create table if not exists public.dz_slots (
  id       bigserial primary key,
  title    text not null,
  start_at timestamptz not null,
  end_at   timestamptz not null
);
create index if not exists dz_slots_time on public.dz_slots (start_at, end_at);
alter table public.dz_slots enable row level security;   -- nessuna policy: solo le funzioni qui sotto

create table if not exists public.dz_slot_sync (
  one       boolean primary key default true check (one),
  synced_at timestamptz not null,
  slots     int not null
);
alter table public.dz_slot_sync enable row level security;

-- orario senza fuso (come lo dà Power Automate) = UTC
create or replace function public.dz_ts(p text) returns timestamptz
language sql immutable set search_path = '' as $$
  select (btrim(p) || case when btrim(p) ~ '(Z|[+-]\d\d:?\d\d)$' then '' else 'Z' end)::timestamptz
$$;

-- chiamata dal flusso: sostituisce gli eventi SAIHUB del periodo
create or replace function public.dz_slots_sync(p_secret text, p_from text, p_to text, p_slots jsonb)
returns json language plpgsql volatile security definer set search_path = '' as $$
declare a timestamptz; b timestamptz; n int;
begin
  if coalesce(p_secret, '') = '' or p_secret is distinct from
     (select decrypted_secret from vault.decrypted_secrets where name = 'dz_cal_secret') then
    perform pg_sleep(0.4);
    raise exception 'non autorizzato' using errcode = '42501';
  end if;
  a := public.dz_ts(p_from); b := public.dz_ts(p_to);
  if b <= a or b - a > interval '400 days' then raise exception 'periodo' using errcode = '22023'; end if;
  if jsonb_typeof(p_slots) <> 'array' or jsonb_array_length(p_slots) > 3000 then
    raise exception 'eventi' using errcode = '22023';
  end if;
  delete from public.dz_slots where start_at < b and end_at > a;
  insert into public.dz_slots (title, start_at, end_at)
  select left(coalesce(nullif(btrim(x.title), ''), 'SAIHUB'), 200), public.dz_ts(x.start), public.dz_ts(x."end")
    from jsonb_to_recordset(p_slots) as x(title text, start text, "end" text)
   where x.start is not null and x."end" is not null
     and lower(coalesce(x.title, '')) !~ '^(annullato|annullata|canceled|cancelled)\s*:';
  get diagnostics n = row_count;
  insert into public.dz_slot_sync (one, synced_at, slots) values (true, now(), n)
  on conflict (one) do update set synced_at = now(), slots = n;
  return json_build_object('ok', true, 'count', n);
end $$;

-- per l'avviso: l'evento SAIHUB intorno a un momento (60 min prima dell'inizio, 30 dopo la fine)
create or replace function public.dz_slot_at(p_at timestamptz) returns json
language plpgsql stable security definer set search_path = '' as $$
declare s public.dz_slots; sy public.dz_slot_sync;
begin
  if not public.dz_is_owner() then raise exception 'non autorizzato' using errcode = '42501'; end if;
  select * into sy from public.dz_slot_sync where one;
  if not found then return null; end if;
  select * into s from public.dz_slots
   where p_at >= start_at - interval '60 minutes' and p_at <= end_at + interval '30 minutes'
   order by abs(extract(epoch from start_at - p_at)) limit 1;
  return json_build_object('synced_at', sy.synced_at,
    'slot', case when s.id is null then null else json_build_object('title', s.title, 'start', s.start_at, 'end', s.end_at) end);
end $$;

revoke execute on function public.dz_ts(text), public.dz_slots_sync(text, text, text, jsonb), public.dz_slot_at(timestamptz)
  from public, anon, authenticated;
grant execute on function public.dz_slots_sync(text, text, text, jsonb) to anon, authenticated, service_role;
grant execute on function public.dz_slot_at(timestamptz) to service_role;
