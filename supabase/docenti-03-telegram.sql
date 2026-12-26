-- Accesso docenti, modifica 3 (2026-12-26): avviso su Telegram per ogni nuova richiesta.
-- Da applicare dopo docenti.sql e docenti-02-senza-scuola.sql. Si può rieseguire.
--
-- Il messaggio parte dal database (pg_net) e ha tre pulsanti che aprono gestione.html:
-- «Approva e manda l'email», «Rifiuta», «Tutte le richieste». Il codice non passa mai da Telegram.
-- Il token del bot e il numero della chat stanno nel Vault di Supabase, non nel repository:
--   dz_tg_token  il token che dà @BotFather
--   dz_tg_chat   il numero della chat di Martina con il bot
-- Finché mancano, le richieste funzionano lo stesso e non parte nessun messaggio.

create extension if not exists pg_net;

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
        'text', 'Nuova richiesta di codice docente' || E'\n\n' || new.name || E'\n' || new.email,
        'disable_web_page_preview', true,
        'reply_markup', jsonb_build_object('inline_keyboard', jsonb_build_array(
          jsonb_build_array(jsonb_build_object('text', 'Approva e manda l''email', 'url', site || '#approva=' || new.id)),
          jsonb_build_array(jsonb_build_object('text', 'Rifiuta', 'url', site || '#rifiuta=' || new.id),
                            jsonb_build_object('text', 'Tutte le richieste', 'url', site || '#richieste'))))));
  exception when others then
    null; -- un problema con Telegram non deve mai bloccare la richiesta
  end;
  return new;
end $$;

revoke execute on function public.dz_tg_notify() from public, anon, authenticated;

drop trigger if exists dz_tg_after_request on public.dz_requests;
create trigger dz_tg_after_request after insert on public.dz_requests
  for each row execute function public.dz_tg_notify();
