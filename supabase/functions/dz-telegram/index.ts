// Codici docente: bot Telegram e invio automatico delle email (2026-12-26).
//
// Telegram (solo la chat di Martina):
//   pulsante «Manda il codice»     approva la richiesta e manda l'email al docente
//   pulsante «Rifiuta»             rifiuta la richiesta
//   /assegna Nome Cognome email [1 2 3]   crea un codice e lo manda (anche /assign); senza numeri: tutti i moduli
//   /docenti, /richieste           aprono gestione.html
//   /utilizzo                      resoconto del mese in corso
//   avviso di uso                  «Chiudi sessione» (torna alla schermata d'accesso), «Blocca docente» (chiede conferma)
// Database (header x-dz-hook, segreto dz_hook_secret nel Vault):
//   {kind:'use', id}   un docente ha aperto una presentazione: controlla il calendario e avvisa
//   {kind:'report'}    resoconto del mese scorso (pg_cron, il 1° del mese)
// Calendario: Outlook letto con Microsoft Graph (app Entra; accesso dato in Exchange con RBAC per le applicazioni,
//   ruolo Application Calendars.Read limitato a una casella: nessun permesso Graph in Entra).
//   In alternativa gli orari di dz_slots (docenti-07-calendario.sql) o un link ICS (dz_calendar_ics nel Vault).
//   «In programma» = un evento con SAIHUB nel titolo o nel luogo, da 60 minuti prima dell'inizio a 30 dopo la fine.
//   /calendario mostra gli eventi SAIHUB dei prossimi 7 giorni.
// gestione.html (Martina connessa): POST con il suo token, {action:'approve'|'make'|'newcode', modules?, ...}
//   {action:'calendar', from, to}: eventi SAIHUB della settimana mostrata e il prossimo evento (180 giorni)
//   La funzione chiama il database con il token di Martina: il database controlla che sia la proprietaria.
//
// L'email parte dal Gmail di Martina (porta 465: le Edge Functions non possono usare 25 e 587).
// Se l'email non parte, il codice torna a chi l'ha chiesto, per mandarlo a mano: altrimenti andrebbe perso
// (il database ne tiene solo l'impronta).
//
// Segreti (Supabase → Edge Functions → Secrets):
//   TG_TOKEN, TG_SECRET, TG_CHAT   bot Telegram (vedi supabase/ACCESSO-DOCENTI.md)
//   SMTP_USER                      indirizzo Gmail che manda le email
//   SMTP_PASS                      password per le app di Google (16 lettere)
//   MAIL_FROM_NAME                 facoltativo, nome del mittente (predefinito: Martina Cesarini)
//   MS_TENANT_ID, MS_CLIENT_ID     app Entra «SAIHUB calendario» (ID tenant e ID applicazione)
//   MS_CLIENT_SECRET               segreto client dell'app (scade: rinnovarlo prima)
//   MS_CALENDAR_USER               indirizzo della casella di cui leggere il calendario
// SUPABASE_URL, SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY li mette Supabase da solo.
// Pubblicata senza verifica JWT: Telegram non manda un JWT (si controlla TG_SECRET),
// e per gestione.html il token lo controlla il database.

import nodemailer from "npm:nodemailer@6.9.16";
import ICAL from "npm:ical.js@2.1.0";

const SITE = "https://anonimono.github.io/workshop-ai/";
const env = (k: string) => Deno.env.get(k) ?? "";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// ------------------------------------------------------------------ database ---
type Made = { teacher_id: number; code: string; name: string; email: string | null; modules?: number[] };

export const MODULES: Record<number, string> = { 1: "Intelligenza artificiale", 2: "Bioinformatica", 3: "Stampa 3D e robotica" };
const modList = (m?: number[]) => (m && m.length ? m : [1, 2, 3]).map((n) => `${n} · ${MODULES[n]}`);
const modShort = (m?: number[]) => (m && m.length ? m : [1, 2, 3]).join(", ");

async function rpc<T>(fn: string, args: unknown, bearer: string, apikey: string): Promise<T> {
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey, Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j?.message || `errore ${r.status}`);
  return j as T;
}
const asBot = <T>(fn: string, args: unknown) =>
  rpc<T>(fn, args, env("SUPABASE_SERVICE_ROLE_KEY"), env("SUPABASE_SERVICE_ROLE_KEY"));

// --------------------------------------------------------------------- email ---
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

export function codeEmail(name: string, code: string, renewed: boolean, modules?: number[]) {
  const hub = `${SITE}docente.html`;
  const subject = "Il suo codice docente";
  const first = renewed ? "ecco il suo nuovo codice docente. Il codice precedente non vale più." : "ecco il suo codice docente personale.";
  const mods = modList(modules);
  const modLine = mods.length === 1 ? "Apre il modulo:" : "Apre i moduli:";
  const text = [
    `Gentile ${name},`,
    "",
    first,
    "",
    `    ${code}`,
    "",
    modLine,
    ...mods.map((m) => `  ${m}`),
    "",
    `Apra ${hub} e scriva il codice quando la presentazione lo chiede.`,
    "Su ogni PC resta valido 12 ore, poi va scritto di nuovo. Il codice è personale.",
    "",
    "Martina Cesarini",
  ].join("\n");
  const html = `<!DOCTYPE html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${subject}</title></head>
<body style="margin:0;padding:0;background:#FAF8FC">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FAF8FC"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:8px">
<tr><td style="padding:32px 32px 0;font:700 15px/1.2 Arial,Helvetica,sans-serif;color:#16111F">martina cesarini<br><span style="font:400 13px/1.6 'Courier New',monospace;color:#5B21B6">&gt; workshop di intelligenza artificiale</span></td></tr>
<tr><td style="padding:28px 32px 0;font:400 16px/1.6 Arial,Helvetica,sans-serif;color:#16111F">Gentile ${esc(name)},<br>${first}</td></tr>
<tr><td style="padding:20px 32px 0"><div style="padding:18px 12px;background:#F1ECFA;border-radius:6px;text-align:center;font:700 26px/1 'Courier New',monospace;letter-spacing:3px;color:#16111F">${esc(code)}</div></td></tr>
<tr><td style="padding:20px 32px 0;font:400 15px/1.7 Arial,Helvetica,sans-serif;color:#16111F">${modLine}<br>${mods.map((m) => `<b>${esc(m)}</b>`).join("<br>")}</td></tr>
<tr><td style="padding:24px 32px 0"><a href="${hub}" style="display:inline-block;padding:14px 22px;background:#16111F;border-radius:6px;font:700 15px/1 Arial,Helvetica,sans-serif;color:#ffffff;text-decoration:none">Apri i moduli</a></td></tr>
<tr><td style="padding:24px 32px 0;font:400 15px/1.6 Arial,Helvetica,sans-serif;color:#4A4458">Scriva il codice quando la presentazione lo chiede. Su ogni PC resta valido 12 ore, poi va scritto di nuovo. Il codice è personale.</td></tr>
<tr><td style="padding:24px 32px 32px;font:400 15px/1.6 Arial,Helvetica,sans-serif;color:#16111F">Martina Cesarini</td></tr>
</table></td></tr></table></body></html>`;
  return { subject, text, html };
}

let mailer: ReturnType<typeof nodemailer.createTransport> | null = null;
async function sendCode(m: Made, renewed = false) {
  if (!m.email) throw new Error("manca l'email del docente");
  if (!env("SMTP_USER") || !env("SMTP_PASS")) throw new Error("mancano SMTP_USER e SMTP_PASS");
  mailer ??= nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user: env("SMTP_USER"), pass: env("SMTP_PASS").replace(/\s+/g, "") },
  });
  const { subject, text, html } = codeEmail(m.name, m.code, renewed, m.modules);
  await mailer.sendMail({
    from: { name: env("MAIL_FROM_NAME") || "Martina Cesarini", address: env("SMTP_USER") },
    to: m.email,
    subject,
    text,
    html,
  });
}

// ------------------------------------------------------------ gestione.html ---
async function fromAdmin(req: Request) {
  const bearer = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!bearer) return json({ error: "non autorizzato" }, 401);
  const b = await req.json().catch(() => ({}));
  const call = <T>(fn: string, args: unknown) => rpc<T>(fn, args, bearer, env("SUPABASE_ANON_KEY"));
  if (b.action === "calendar") return calendarFor(b, call);
  let m: Made;
  try {
    const mods = Array.isArray(b.modules) ? b.modules.map(Number) : null;
    if (b.action === "approve") m = await call<Made>("dz_approve", { p_req: +b.req, p_modules: mods });
    else if (b.action === "newcode") m = await call<Made>("dz_newcode", { p_teacher: +b.teacher });
    else if (b.action === "make") m = await call<Made>("dz_make", { p_name: b.name ?? "", p_school: null, p_email: b.email ?? "", p_modules: mods });
    else return json({ error: "azione" }, 400);
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
  try {
    await sendCode(m, b.action === "newcode");
    return json({ sent: true, name: m.name, email: m.email, modules: m.modules });
  } catch (e) {
    return json({ sent: false, error: (e as Error).message, name: m.name, email: m.email, code: m.code });
  }
}

// gestione.html: eventi SAIHUB della settimana mostrata ({from, to} dal browser) e il prossimo evento
async function calendarFor(b: { from?: string; to?: string }, call: <T>(fn: string, args: unknown) => Promise<T>) {
  const owner = await call<boolean>("dz_am_owner", {}).catch(() => false);
  if (owner !== true) return json({ error: "non autorizzato" }, 403);
  if (!msOn()) return json({ connected: false });
  const from = new Date(String(b.from)), to = new Date(String(b.to));
  const span = to.getTime() - from.getTime();
  if (!isFinite(span) || span <= 0 || span > 8 * 86400e3) return json({ error: "periodo" }, 400);
  const out = (s: Slot) => ({ title: s.title, start: s.start.toISOString(), end: s.end.toISOString() });
  try {
    const now = new Date();
    const [week, ahead] = await Promise.all([msSlots(from, to), msSlots(now, new Date(now.getTime() + 180 * 86400e3))]);
    const next = ahead.filter((s) => s.end.getTime() > now.getTime()).sort((x, y) => x.start.getTime() - y.start.getTime())[0];
    return json({ connected: true, week: week.map(out), next: next ? out(next) : null });
  } catch (e) {
    return json({ connected: true, error: (e as Error).message }, 502);
  }
}

// ------------------------------------------------------------------ Telegram ---
const tg = (method: string, body: unknown) =>
  fetch(`https://api.telegram.org/bot${env("TG_TOKEN")}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => {});

const reply = (chat: number, text: string, buttons?: { text: string; url: string }[][]) =>
  json({
    method: "sendMessage",
    chat_id: chat,
    text,
    disable_web_page_preview: true,
    ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}),
  });

const COMMANDS = [
  { command: "assegna", description: "Nome Cognome email 1 2 3: crea e manda un codice" },
  { command: "docenti", description: "Vedi tutti i docenti" },
  { command: "richieste", description: "Richieste da approvare" },
  { command: "utilizzo", description: "Lezioni del mese in corso" },
  { command: "calendario", description: "Eventi SAIHUB dei prossimi 7 giorni" },
];

// «Mario Rossi mario@studio.it 1 3» → nome, email e moduli (senza numeri: tutti)
export function parseAssign(s: string) {
  const parts = s.trim().split(/[\s,]+/).filter(Boolean);
  const modules = [...new Set(parts.filter((p) => /^[123]$/.test(p)).map(Number))].sort();
  for (let k = parts.length - 1; k >= 0; k--) if (/^[123]$/.test(parts[k])) parts.splice(k, 1);
  const i = parts.findIndex((p) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p));
  if (i < 0) return null;
  const email = parts.splice(i, 1)[0].toLowerCase();
  const name = parts.join(" ");
  return name.length >= 2 ? { name, email, modules: modules.length ? modules : null } : null;
}

const failText = (m: Made, err: string) =>
  `L'email a ${m.email ?? "?"} non è partita (${err}).\nIl codice di ${m.name} è ${m.code}: mandaglielo tu.`;

// ------------------------------------------------------- uso e calendario ---
const MOD_FILE: Record<string, number> = { "ai-workshop.html": 1, "bioinformatica.html": 2, "stampa-3d-robotica.html": 3 };
const modName = (file: string) => {
  const n = MOD_FILE[String(file).toLowerCase()];
  return n ? `Modulo ${n} · ${MODULES[n]}` : file;
};
const TZ = "Europe/Rome";
const hm = (d: Date) => d.toLocaleTimeString("it-IT", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const day = (d: Date) => d.toLocaleDateString("it-IT", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" });
const dur = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`);

const KEYWORD = /saihub/i;
const BEFORE = 60 * 60e3; // «in programma» da 60 minuti prima dell'inizio
const AFTER = 30 * 60e3; //  a 30 minuti dopo la fine
type Slot = { title: string; start: Date; end: Date };

// eventi SAIHUB del calendario nelle 36 ore prima e dopo un momento
export function slotsFromIcs(ics: string, at: Date): Slot[] {
  const comp = new ICAL.Component(ICAL.parse(ics));
  for (const tz of comp.getAllSubcomponents("vtimezone")) ICAL.TimezoneService.register(tz);
  const from = at.getTime() - 36 * 3600e3, to = at.getTime() + 36 * 3600e3;
  const all = comp.getAllSubcomponents("vevent");
  const out: Slot[] = [];
  // deno-lint-ignore no-explicit-any
  const take = (item: any, s: Date, e: Date) => {
    if (String(item.component.getFirstPropertyValue("status") || "").toUpperCase() === "CANCELLED") return;
    if (e.getTime() < from || s.getTime() > to) return;
    const text = [item.summary, item.location, item.description].filter(Boolean).join(" ");
    if (KEYWORD.test(text)) out.push({ title: item.summary || "SAIHUB", start: s, end: e });
  };
  for (const v of all) {
    if (v.hasProperty("recurrence-id")) continue;
    const uid = v.getFirstPropertyValue("uid");
    const ev = new ICAL.Event(v, {
      exceptions: all.filter((x) => x.hasProperty("recurrence-id") && x.getFirstPropertyValue("uid") === uid),
    });
    if (!ev.isRecurring()) {
      take(ev, ev.startDate.toJSDate(), ev.endDate.toJSDate());
      continue;
    }
    const it = ev.iterator();
    for (let n = 0, next; (next = it.next()) && n < 20000; n++) {
      const s = next.toJSDate().getTime();
      if (s > to) break;
      if (s < from - 7 * 86400e3) continue;
      const d = ev.getOccurrenceDetails(next);
      take(d.item, d.startDate.toJSDate(), d.endDate.toJSDate());
    }
  }
  return out;
}

// Microsoft Graph: legge il calendario di MS_CALENDAR_USER. Il permesso sta in Exchange (RBAC per le applicazioni),
// quindi il token non elenca ruoli: non va controllato. Sempre con $select, e filtro SAIHUB prima di tutto il resto.
const msOn = () => !!(env("MS_TENANT_ID") && env("MS_CLIENT_ID") && env("MS_CLIENT_SECRET") && env("MS_CALENDAR_USER"));
let msTok: { v: string; exp: number } | null = null;
async function msToken() {
  if (msTok && msTok.exp > Date.now() + 60e3) return msTok.v;
  const r = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(env("MS_TENANT_ID"))}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env("MS_CLIENT_ID"),
      client_secret: env("MS_CLIENT_SECRET"),
      scope: "https://graph.microsoft.com/.default",
      grant_type: "client_credentials",
    }),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.access_token) throw new Error(`accesso Microsoft: ${String(j?.error_description || j?.error || r.status).split("\r")[0].slice(0, 160)}`);
  msTok = { v: j.access_token, exp: Date.now() + (j.expires_in ?? 3600) * 1000 };
  return msTok.v;
}

type GraphEvent = { subject?: string; location?: { displayName?: string }; start?: { dateTime?: string }; end?: { dateTime?: string }; isCancelled?: boolean };
const utc = (s: string) => new Date(/(Z|[+-]\d\d:?\d\d)$/.test(s) ? s : `${s}Z`);

// eventi SAIHUB dalla risposta di calendarView (orari chiesti in UTC)
export function graphSlots(events: GraphEvent[]): Slot[] {
  return events
    .filter((e) => !e.isCancelled && e.start?.dateTime && e.end?.dateTime)
    .filter((e) => KEYWORD.test(`${e.subject ?? ""} ${e.location?.displayName ?? ""}`))
    .map((e) => ({ title: e.subject || "SAIHUB", start: utc(e.start!.dateTime!), end: utc(e.end!.dateTime!) }));
}

export async function msSlots(from: Date, to: Date): Promise<Slot[]> {
  const tok = await msToken();
  const q = new URLSearchParams({
    startDateTime: from.toISOString(),
    endDateTime: to.toISOString(),
    $select: "subject,location,start,end,isCancelled",
    $orderby: "start/dateTime",
    $top: "200",
  });
  let url: string | null = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(env("MS_CALENDAR_USER"))}/calendarView?${q}`;
  const all: GraphEvent[] = [];
  for (let page = 0; url && page < 10; page++) {
    const r = await fetch(url, { headers: { Authorization: `Bearer ${tok}`, Prefer: 'outlook.timezone="UTC"' } });
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new Error(`Microsoft Graph: ${String(j?.error?.message || r.status).slice(0, 160)}`);
    all.push(...(j.value ?? []));
    url = j["@odata.nextLink"] ?? null;
  }
  return graphSlots(all);
}

export const slotAt = (slots: Slot[], at: Date) =>
  slots.find((s) => at.getTime() >= s.start.getTime() - BEFORE && at.getTime() <= s.end.getTime() + AFTER) ?? null;

type Use = { id: number; session_id: number; teacher_id: number; name: string; module: string; room: string; first_at: string; ended: boolean };

const useButtons = (teacher: number, session: number, ended = false) => ({
  inline_keyboard: [[
    ...(ended ? [] : [{ text: "Chiudi sessione", callback_data: `end:${teacher}:${session}` }]),
    { text: "Blocca docente", callback_data: `blk:${teacher}:${session}` },
  ]],
});

async function useAlert(id: number) {
  const u = await asBot<Use | null>("dz_use_info", { p_use: id });
  if (!u) return;
  const at = new Date(u.first_at);
  let status: string, inSlot: boolean | null = null, title: string | null = null;
  try {
    // 1. Outlook via Microsoft Graph; 2. orari mandati da Power Automate (dz_slots); 3. link ICS
    const ms = msOn();
    const pa = ms ? null : await asBot<{ synced_at: string; slot: { title: string; start: string; end: string } | null } | null>(
      "dz_slot_at", { p_at: u.first_at },
    ).catch(() => null);
    const url = ms || pa ? null : await asBot<string | null>("dz_calendar_url", {});
    if (ms) {
      const s = slotAt(await msSlots(new Date(at.getTime() - 12 * 3600e3), new Date(at.getTime() + 12 * 3600e3)), at);
      inSlot = !!s;
      title = s?.title ?? null;
      status = s ? `In programma: ${s.title}, ${hm(s.start)}–${hm(s.end)}.` : "Nessun evento SAIHUB in calendario.";
    } else if (pa) {
      const s = pa.slot;
      inSlot = !!s;
      title = s?.title ?? null;
      status = s ? `In programma: ${s.title}, ${hm(new Date(s.start))}–${hm(new Date(s.end))}.` : "Nessun evento SAIHUB in calendario.";
      const age = Date.now() - new Date(pa.synced_at).getTime();
      if (age > 3 * 3600e3) status += `\nCalendario fermo dal ${day(new Date(pa.synced_at))}, ${hm(new Date(pa.synced_at))}: controlla il flusso di Power Automate.`;
    } else if (!url) status = "Calendario non collegato.";
    else {
      const r = await fetch(url.trim().replace(/^webcals?:/i, "https:"));
      if (!r.ok) throw new Error(`errore ${r.status}`);
      const s = slotAt(slotsFromIcs(await r.text(), at), at);
      inSlot = !!s;
      title = s?.title ?? null;
      status = s ? `In programma: ${s.title}, ${hm(s.start)}–${hm(s.end)}.` : "Nessun evento SAIHUB in calendario.";
    }
  } catch (e) {
    status = `Calendario non letto (${(e as Error).message}).`;
  }
  if (inSlot !== null) await asBot("dz_mark_use", { p_use: u.id, p_in_slot: inSlot, p_slot: title }).catch(() => {});
  const text = [
    inSlot === false ? "Fuori programma" : "Presentazione aperta",
    "",
    `${u.name}\n${modName(u.module)}\n${day(at)}, ${hm(at)}${u.room ? ` · classe ${u.room}` : ""}`,
    "",
    status,
  ].join("\n");
  await tg("sendMessage", { chat_id: env("TG_CHAT"), text, reply_markup: useButtons(u.teacher_id, u.session_id, u.ended) });
}

type Report = {
  from: string;
  teachers: { name: string; lessons: number; modules: number[]; minutes: number; students: number; outside: number }[];
  modules: { module: number; lessons: number; minutes: number }[];
  new_teachers: number;
};

export function reportText(r: Report, title: string) {
  const month = new Date(r.from).toLocaleDateString("it-IT", { timeZone: TZ, month: "long", year: "numeric" });
  const head = `${title} · ${month}`;
  if (!r.teachers.length) return `${head}\n\nNessuna lezione.${r.new_teachers ? `\nNuovi docenti: ${r.new_teachers}.` : ""}`;
  const lessons = r.teachers.reduce((a, t) => a + t.lessons, 0);
  const minutes = r.teachers.reduce((a, t) => a + t.minutes, 0);
  const outside = r.teachers.reduce((a, t) => a + t.outside, 0);
  const lez = (n: number) => `${n} ${n === 1 ? "lezione" : "lezioni"}`;
  const lines = [
    head,
    "",
    `Lezioni: ${lessons} · ${dur(minutes)}`,
    `Docenti: ${r.teachers.length}${r.new_teachers ? ` (${r.new_teachers} ${r.new_teachers === 1 ? "nuovo" : "nuovi"})` : ""}`,
    `Fuori programma: ${outside}`,
    "",
    "Per modulo",
    ...r.modules.map((m) => `${m.module} · ${MODULES[m.module]}: ${lez(m.lessons)}, ${dur(m.minutes)}`),
    "",
    "Per docente",
    ...r.teachers.slice(0, 40).map((t) =>
      `${t.name}: ${lez(t.lessons)}, ${dur(t.minutes)}, ${t.modules.length === 1 ? "modulo" : "moduli"} ${t.modules.join(", ")}` +
      (t.students ? `, fino a ${t.students} studenti` : "") +
      (t.outside ? `, ${t.outside} fuori programma` : "")
    ),
  ];
  if (r.teachers.length > 40) lines.push(`… e altri ${r.teachers.length - 40}: l'elenco completo è in gestione.html.`);
  return lines.join("\n");
}

async function fromHook(req: Request) {
  const ok = await asBot<boolean>("dz_hook_ok", { p_secret: req.headers.get("x-dz-hook") ?? "" }).catch(() => false);
  if (!ok) return new Response("forbidden", { status: 403 });
  const b = await req.json().catch(() => ({}));
  if (b.kind === "use") await useAlert(+b.id);
  else if (b.kind === "report") {
    await tg("sendMessage", { chat_id: env("TG_CHAT"), text: reportText(await asBot<Report>("dz_report", { p_offset: -1 }), "Resoconto") });
  }
  return new Response("ok");
}

// pulsanti sotto l'avviso di uso
async function useCallback(cb: { id: string; data: string; message: { message_id: number; text: string; chat: { id: number } } }) {
  const [act, t, s] = cb.data.split(":");
  const teacher = +t, session = +s;
  const chat = cb.message.chat.id, mid = cb.message.message_id, text = cb.message.text;
  const edit = (body: Record<string, unknown>) => tg("editMessageText", { chat_id: chat, message_id: mid, ...body });
  const markup = (body: Record<string, unknown>) => tg("editMessageReplyMarkup", { chat_id: chat, message_id: mid, ...body });
  let toast = "";
  try {
    if (act === "end") {
      await asBot("dz_end_session", { p_session: session });
      await edit({ text: `${text}\n\nSessione chiusa: entro un minuto torna alla schermata d'accesso.`, reply_markup: useButtons(teacher, session, true) });
      toast = "Sessione chiusa";
    } else if (act === "blk") {
      await markup({ reply_markup: { inline_keyboard: [[
        { text: "Conferma blocco", callback_data: `blk!:${teacher}:${session}` },
        { text: "Annulla", callback_data: `back:${teacher}:${session}` },
      ]] } });
    } else if (act === "blk!") {
      await asBot("dz_revoke", { p_teacher: teacher });
      await edit({ text: `${text}\n\nDocente bloccato. Per riattivarlo: «Nuovo codice» in gestione.html.` });
      toast = "Docente bloccato";
    } else if (act === "back") {
      await markup({ reply_markup: useButtons(teacher, session, /Sessione chiusa/.test(text)) });
    }
  } catch (e) {
    toast = `Non riuscito: ${(e as Error).message}`;
  }
  return json({ method: "answerCallbackQuery", callback_query_id: cb.id, text: toast });
}

async function fromTelegram(req: Request) {
  if (req.headers.get("x-telegram-bot-api-secret-token") !== env("TG_SECRET") || !env("TG_SECRET")) {
    return new Response("forbidden", { status: 403 });
  }
  const u = await req.json().catch(() => null);
  const CHAT = env("TG_CHAT");

  // pulsanti sotto l'avviso di una nuova richiesta
  const cb = u?.callback_query;
  if (cb) {
    const chat = cb.message?.chat?.id;
    if (!CHAT || String(chat) !== CHAT) return new Response("ok");
    if (/^(end|blk!?|back):/.test(String(cb.data || ""))) return useCallback(cb);
    const [act, id] = String(cb.data || "").split(":");
    const head = String(cb.message?.text || "").split("\n\n").slice(0, 2).join("\n\n");
    let line: string, toast: string;
    try {
      if (act === "ok") {
        const m = await asBot<Made>("dz_approve", { p_req: +id });
        try {
          await sendCode(m);
          line = `Codice mandato a ${m.email} · moduli ${modShort(m.modules)}.`;
          toast = "Codice mandato";
        } catch (e) {
          line = failText(m, (e as Error).message);
          toast = "Email non partita";
        }
      } else if (act === "no") {
        await asBot("dz_reject", { p_req: +id });
        line = "Rifiutata.";
        toast = "Rifiutata";
      } else return new Response("ok");
    } catch (e) {
      const msg = (e as Error).message;
      line = msg === "richiesta" ? "Richiesta già gestita." : `Non riuscito: ${msg}`;
      toast = line;
    }
    await tg("editMessageText", { chat_id: chat, message_id: cb.message.message_id, text: `${head}\n\n${line}` });
    return json({ method: "answerCallbackQuery", callback_query_id: cb.id, text: toast });
  }

  const msg = u?.message;
  if (!msg?.chat?.id || typeof msg.text !== "string") return new Response("ok");
  const chat: number = msg.chat.id;
  if (!CHAT) {
    return reply(chat, `Il numero di questa chat è ${chat}.\nScrivilo in Supabase come TG_CHAT (Edge Functions → Secrets) e come dz_tg_chat (Vault).`);
  }
  if (String(chat) !== CHAT) return new Response("ok");

  const text = msg.text.trim();
  const cmd = text.split(/[\s@]/)[0].toLowerCase();
  const rest = text.slice(text.split(/\s/)[0].length);

  switch (cmd) {
    case "/assegna":
    case "/assign": {
      const p = parseAssign(rest);
      if (!p) return reply(chat, "Scrivi nome, cognome, email e i moduli, per esempio:\n/assegna Mario Rossi mario@studio.it 1 3\nSenza numeri: tutti i moduli.");
      let m: Made;
      try {
        m = await asBot<Made>("dz_make", { p_name: p.name, p_school: null, p_email: p.email, p_modules: p.modules });
      } catch (e) {
        return reply(chat, `Non riuscito: ${(e as Error).message}`);
      }
      try {
        await sendCode(m);
        return reply(chat, `Codice creato e mandato a ${m.name}, ${m.email} · moduli ${modShort(m.modules)}.`);
      } catch (e) {
        return reply(chat, failText(m, (e as Error).message));
      }
    }
    case "/docenti":
      return reply(chat, "Tutti i docenti.", [[{ text: "Apri l'elenco dei docenti", url: `${SITE}gestione.html#docenti` }]]);
    case "/richieste":
      return reply(chat, "Richieste in attesa.", [[{ text: "Apri le richieste", url: `${SITE}gestione.html#richieste` }]]);
    case "/calendario": {
      if (!msOn()) return reply(chat, "Calendario Outlook non collegato: mancano i segreti MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET, MS_CALENDAR_USER.");
      try {
        const now = new Date();
        const list = await msSlots(now, new Date(now.getTime() + 7 * 86400e3));
        if (!list.length) return reply(chat, "Calendario collegato.\nNessun evento SAIHUB nei prossimi 7 giorni.");
        return reply(chat, ["SAIHUB, prossimi 7 giorni", "", ...list.map((s) => `${day(s.start)}, ${hm(s.start)}–${hm(s.end)} · ${s.title}`)].join("\n"));
      } catch (e) {
        return reply(chat, `Calendario non letto (${(e as Error).message}).`);
      }
    }
    case "/utilizzo":
      try {
        return reply(chat, reportText(await asBot<Report>("dz_report", { p_offset: 0 }), "Utilizzo"));
      } catch (e) {
        return reply(chat, `Non riuscito: ${(e as Error).message}`);
      }
    default:
      await tg("setMyCommands", { commands: COMMANDS, scope: { type: "chat", chat_id: chat } });
      return reply(
        chat,
        "/assegna Nome Cognome email 1 2 3 — crea e manda un codice\n/docenti — tutti i docenti\n/richieste — richieste in attesa\n/utilizzo — lezioni del mese in corso\n/calendario — eventi SAIHUB dei prossimi 7 giorni",
      );
  }
}

Deno.serve((req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return new Response("ok");
  if (req.headers.has("x-telegram-bot-api-secret-token")) return fromTelegram(req);
  if (req.headers.has("x-dz-hook")) return fromHook(req);
  return fromAdmin(req);
});
