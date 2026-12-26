-- Accesso docenti, modifica 8 (2026-12-26): calendario SAIHUB in gestione.html.
-- Da applicare dopo docenti.sql e le modifiche 02-07. Si può rieseguire.
--
-- gestione.html chiede a dz-telegram {action:'calendar'} con il token di Martina; la funzione controlla qui
-- che il token sia della proprietaria, poi legge Outlook con Microsoft Graph e risponde solo con gli eventi SAIHUB.

create or replace function public.dz_am_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.dz_is_owner()
$$;

revoke execute on function public.dz_am_owner() from public, anon;
grant execute on function public.dz_am_owner() to authenticated, service_role;
