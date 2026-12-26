# Accesso docenti

Le tre presentazioni e la pagina dei moduli chiedono un **codice docente personale**. Senza codice si vede solo la schermata d'accesso. I PC dei ragazzi (`?classe=`) e i telefoni non chiedono niente.

## Cosa fa

- **Codice personale.** Ogni docente ha il suo, per esempio `K7P3-XW9Q-MN4T`. Su un PC vale 12 ore, poi va scritto di nuovo.
- **Richiesta.** Chi non ha un codice lo chiede dalla schermata d'accesso: nome e cognome, email. La richiesta compare in `gestione.html`.
- **Blocco delle scritture.** Il database accetta le scritture del docente (slide della classe, via e stop dei livelli, voti sul proiettore) solo da un PC con un codice valido. I PC e i telefoni dei ragazzi possono scrivere solo le proprie chiavi (nome, progressi, voti).
- **Registro.** Ogni minuto la presentazione aperta dal docente comunica modulo, codice della classe e slide. In `gestione.html` si vede chi ha usato cosa, quando, con quanti studenti.

## Cosa non fa

Uno studente che apre gli strumenti per sviluppatori può ancora togliere la schermata d'accesso **sul proprio schermo** e leggere il codice della pagina, comprese le risposte dei giochi: i PC dei ragazzi le usano per dare i punti. Non può però muovere le slide della classe, dare il via ai livelli né cambiare i voti: il database lo rifiuta.

## Prima volta (circa 10 minuti)

1. **Database.** Supabase → progetto `workshop-ai` → **SQL Editor** → incolla tutto `supabase/docenti.sql` → **Run**. Si può rieseguire senza perdere dati.
2. **Il tuo account.** **Authentication → Users → Add user → Create new user**: la tua email e una password lunga, con **Auto Confirm User** attivo.
3. **Diventa proprietaria.** Nel SQL Editor, con la tua email al posto di quella finta:
   ```sql
   insert into public.dz_owners select id from auth.users where email = 'la-tua-email@esempio.it';
   ```
4. **Chiudi le iscrizioni.** **Authentication → Sign In / Providers**: disattiva **Allow new users to sign up**. Non è indispensabile (la gestione controlla la tabella dei proprietari), ma evita account inutili.
5. **Pubblica il sito.** Carica su GitHub le pagine aggiornate e la cartella `lib/docente`. Fallo subito dopo il punto 1: da quel momento le pagine vecchie non riescono più a muovere i PC della classe.
6. **Prova.** Apri `…/gestione.html`, entra, «Aggiungi un docente a mano» con il tuo nome, poi apri un modulo e scrivi il codice. Dopo un minuto la lezione compare nel registro.

## Avvisi su Telegram (facoltativo, circa 10 minuti)

Quando arriva una richiesta, il bot ti scrive nome ed email con tre pulsanti: «Approva e manda l'email», «Rifiuta», «Tutte le richieste». Ogni pulsante apre `gestione.html` su quella richiesta: confermi e si apre l'email con il codice, come dal computer. Il codice non passa mai da Telegram. Comandi del bot: `/assegna` (anche `/assign`) apre «Aggiungi un docente a mano», `/docenti` apre l'elenco, `/richieste` le richieste in attesa. Il bot risponde solo a te.

1. **Crea il bot.** Su Telegram scrivi a **@BotFather** → `/newbot` → nome e username. Ti dà un **token** (`123456:ABC…`): non metterlo nel repository né in chat.
2. **Scegli una parola segreta** di 30-40 caratteri, solo lettere e numeri. Serve a far accettare al bot solo i messaggi che arrivano da Telegram.
3. **Segreti della funzione.** Supabase → **Edge Functions → Secrets**: aggiungi `TG_TOKEN` (il token) e `TG_SECRET` (la parola segreta).
4. **Pubblica la funzione** `supabase/functions/dz-telegram` con il nome `dz-telegram` e **senza verifica JWT** (Telegram non la manda; il controllo lo fa `TG_SECRET`).
5. **Collega il bot**: apri nel browser, con i tuoi valori al posto di TOKEN e SEGRETO:
   `https://api.telegram.org/botTOKEN/setWebhook?url=https://ylkwwzvhqfwirxqlufai.supabase.co/functions/v1/dz-telegram&secret_token=SEGRETO`
   Deve rispondere `"Webhook was set"`.
6. **Scrivi `/start` al bot.** Ti risponde con il numero della tua chat. Aggiungilo come `TG_CHAT` in **Edge Functions → Secrets**.
7. **Vault** (Supabase → **Integrations → Vault**, oppure **Project Settings → Vault**): aggiungi `dz_tg_token` (il token) e `dz_tg_chat` (il numero della chat). Servono al database per mandare gli avvisi.
8. **Database:** esegui `supabase/docenti-03-telegram.sql`.
9. **Prova:** scrivi `/start` (compare il menu dei comandi), poi chiedi un codice dalla schermata d'accesso con un'email tua: arriva il messaggio con i pulsanti.

La prima volta che apri un pulsante dal telefono, `gestione.html` chiede email e password; poi resta aperta.

## Ogni giorno

- **Nuova richiesta:** in `gestione.html` premi «Approva e crea il codice», poi «Scrivi l'email»: si apre la tua posta con il messaggio già scritto. Il codice si vede solo in quel momento. Con Telegram attivo, lo stesso parte dal pulsante del messaggio.
- **Codice perso o passato ad altri:** «Nuovo codice». Il vecchio smette subito di valere.
- **Docente da fermare:** «Blocca». Entro un minuto i PC dove è aperto tornano alla schermata d'accesso. Il registro resta.
- **Un docente chiede di cancellare i suoi dati:** «Cancella» elimina il docente e tutto il suo registro.
- **«In uso ora su 2 PC»** vicino a un nome può voler dire che il codice gira tra più persone.

## Da sapere

- **Senza rete** la schermata d'accesso offre «Usa la presentazione senza rete»: la presentazione funziona su quello schermo, ma i PC e i telefoni dei ragazzi non si collegano (come prima, senza rete non si collegavano comunque).
- **Privacy.** Si registrano nome ed email del docente, modulo, codice della classe, orari, numero di dispositivi collegati e ultima slide. Nessun dato degli studenti, nessun indirizzo IP. La schermata d'accesso lo dice ai docenti.
- **File:** `supabase/docenti.sql` (database; poi `docenti-02-senza-scuola.sql` e `docenti-03-telegram.sql` sui database creati prima), `supabase/functions/dz-telegram` (bot Telegram), `lib/docente/dz.js` (schermata d'accesso e registro, caricato da ogni modulo e dalla pagina dei moduli), `gestione.html` (pagina tua).
