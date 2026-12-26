-- Accesso docenti, modifica 2 (2026-12-26): la richiesta chiede solo nome, cognome ed email.
-- Da applicare dopo docenti.sql. Si può rieseguire.

alter table public.dz_requests alter column school drop not null;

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
