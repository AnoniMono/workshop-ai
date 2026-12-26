// Bot Telegram della gestione docenti (2026-12-26).
// Risponde solo alla chat di Martina, con pulsanti che aprono gestione.html:
//   /assegna (/assign)  → «Aggiungi un docente a mano»
//   /docenti            → elenco dei docenti
//   /richieste          → richieste da approvare
// Non legge e non scrive il database: i dati restano dietro l'accesso di gestione.html.
// Gli avvisi delle nuove richieste partono dal database (supabase/docenti-03-telegram.sql).
//
// Segreti (Supabase → Edge Functions → Secrets):
//   TG_TOKEN   token del bot (@BotFather)
//   TG_SECRET  parola segreta scelta da Martina, la stessa passata a setWebhook
//   TG_CHAT    numero della chat di Martina: finché manca, /start risponde con il numero
// Va pubblicata senza verifica JWT: Telegram non manda un JWT, si controlla TG_SECRET.

const SITE = "https://anonimono.github.io/workshop-ai/gestione.html";

const COMMANDS = [
  { command: "assegna", description: "Crea un codice per un docente" },
  { command: "docenti", description: "Vedi tutti i docenti" },
  { command: "richieste", description: "Richieste da approvare" },
];

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });

const reply = (chat: number, text: string, buttons?: { text: string; url: string }[][]) =>
  json({
    method: "sendMessage",
    chat_id: chat,
    text,
    disable_web_page_preview: true,
    ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}),
  });

Deno.serve(async (req) => {
  const TOKEN = Deno.env.get("TG_TOKEN");
  const SECRET = Deno.env.get("TG_SECRET");
  const CHAT = Deno.env.get("TG_CHAT");
  if (req.method !== "POST" || !TOKEN || !SECRET) return new Response("ok");
  if (req.headers.get("x-telegram-bot-api-secret-token") !== SECRET) {
    return new Response("forbidden", { status: 403 });
  }

  const update = await req.json().catch(() => null);
  const msg = update?.message;
  if (!msg?.chat?.id || typeof msg.text !== "string") return new Response("ok");
  const chat: number = msg.chat.id;
  const cmd = msg.text.trim().split(/[\s@]/)[0].toLowerCase();

  // primo passo della configurazione: dice a Martina il numero della sua chat
  if (!CHAT) {
    return reply(chat, `Il numero di questa chat è ${chat}.\nScrivilo in Supabase come TG_CHAT (Edge Functions → Secrets) e come dz_tg_chat (Vault).`);
  }
  if (String(chat) !== CHAT) return new Response("ok"); // altri utenti: nessuna risposta

  switch (cmd) {
    case "/assegna":
    case "/assign":
      return reply(chat, "Crea un codice a mano: nome, email, poi «Scrivi l'email».", [
        [{ text: "Aggiungi un docente", url: `${SITE}#aggiungi` }],
      ]);
    case "/docenti":
      return reply(chat, "Tutti i docenti, con stato, ultimo uso e utilizzi.", [
        [{ text: "Apri l'elenco dei docenti", url: `${SITE}#docenti` }],
      ]);
    case "/richieste":
      return reply(chat, "Le richieste in attesa.", [
        [{ text: "Apri le richieste", url: `${SITE}#richieste` }],
      ]);
    default: {
      // /start e qualsiasi altro testo: registra il menu dei comandi e lo ricorda
      await fetch(`https://api.telegram.org/bot${TOKEN}/setMyCommands`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ commands: COMMANDS, scope: { type: "chat", chat_id: chat } }),
      }).catch(() => {});
      return reply(
        chat,
        "Gestione docenti.\n\n/assegna — crea un codice per un docente\n/docenti — vedi tutti i docenti\n/richieste — richieste da approvare\n\nQuando arriva una richiesta ti scrivo qui, con il pulsante per approvarla.",
      );
    }
  }
});
