-- Accesso docenti, modifica 4 (2026-12-26): il codice parte da solo per email.
-- Da applicare dopo docenti.sql, docenti-02-senza-scuola.sql e docenti-03-telegram.sql. Si può rieseguire.
--
-- 1. La funzione dz-telegram (lato server, con la chiave service_role che Supabase le dà da sola)
--    può approvare, creare e rinnovare i codici quando premi i pulsanti del bot.
--    Nessuna pagina ha quella chiave: per le pagine non cambia niente.
-- 2. Le funzioni che creano un codice restituiscono anche nome ed email, per scrivere l'email.
-- 3. Il messaggio Telegram di una nuova richiesta ha i pulsanti «Manda il codice» e «Rifiuta»,
--    che agiscono subito, senza aprire gestione.html.

create or replace function public.dz_is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.dz_owners where uid = auth.uid())
      or coalesce(nullif(current_setting('request.jwt.claims', true), '')::json->>'role', '') = 'service_role'
$$;

create or replace function public.dz_make(p_name text, p_school text, p_email text)
returns json language plpgsql volatile security definer set search_path = '' as $$
declare c text := public.dz_new_code(); i bigint; n text := btrim(coalesce(p_name,''));
        e text := nullif(lower(btrim(coalesce(p_email,''))),'');
begin
  if not public.dz_is_owner() then raise exception 'non autorizzato' using errcode = '42501'; end if;
  if length(n) < 2 then raise exception 'nome' using errcode = '22023'; end if;
  insert into public.dz_teachers(name, school, email, code_hash, code_hint)
  values (n, nullif(btrim(coalesce(p_school,'')),''), e, public.dz_hash(public.dz_norm(c)), right(c, 4))
  returning id into i;
  return json_build_object('teacher_id', i, 'code', c, 'name', n, 'email', e);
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
  return json_build_object('teacher_id', p_teacher, 'code', c, 'name', t.name, 'email', t.email);
end $$;

-- avviso Telegram: i pulsanti ora agiscono dentro Telegram (callback), non aprono pagine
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
          jsonb_build_array(jsonb_build_object('text', 'Manda il codice', 'callback_data', 'ok:' || new.id),
                            jsonb_build_object('text', 'Rifiuta', 'callback_data', 'no:' || new.id)),
          jsonb_build_array(jsonb_build_object('text', 'Tutte le richieste', 'url', site || '#richieste'))))));
  exception when others then
    null; -- un problema con Telegram non deve mai bloccare la richiesta
  end;
  return new;
end $$;

revoke execute on function public.dz_is_owner(), public.dz_make(text,text,text), public.dz_newcode(bigint),
  public.dz_tg_notify() from public, anon;
grant execute on function public.dz_make(text,text,text), public.dz_newcode(bigint) to authenticated;
grant execute on function public.dz_admin(), public.dz_make(text,text,text), public.dz_approve(bigint),
  public.dz_reject(bigint), public.dz_newcode(bigint) to service_role;
