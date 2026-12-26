// Codici docente: bot Telegram e invio automatico delle email (2026-12-26).
//
// Telegram (solo la chat di Martina):
//   pulsante «Manda il codice»     approva la richiesta e manda l'email al docente
//   pulsante «Rifiuta»             rifiuta la richiesta
//   /assegna Nome Cognome email [1 2 3]   crea un codice e lo manda (anche /assign); senza numeri: tutti i moduli
//   /docenti, /richieste           aprono gestione.html
// gestione.html (Martina connessa): POST con il suo token, {action:'approve'|'make'|'newcode', modules?, ...}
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
// SUPABASE_URL, SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY li mette Supabase da solo.
// Pubblicata senza verifica JWT: Telegram non manda un JWT (si controlla TG_SECRET),
// e per gestione.html il token lo controlla il database.

import nodemailer from "npm:nodemailer@6.9.16";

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
    default:
      await tg("setMyCommands", { commands: COMMANDS, scope: { type: "chat", chat_id: chat } });
      return reply(
        chat,
        "/assegna Nome Cognome email 1 2 3 — crea e manda un codice\n/docenti — tutti i docenti\n/richieste — richieste in attesa",
      );
  }
}

Deno.serve((req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return new Response("ok");
  if (req.headers.has("x-telegram-bot-api-secret-token")) return fromTelegram(req);
  return fromAdmin(req);
});
