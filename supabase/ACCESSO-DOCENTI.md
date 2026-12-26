# Accesso docenti

Le tre presentazioni e la pagina dei moduli chiedono un **codice docente personale**. Senza codice si vede solo la schermata d'accesso. I PC dei ragazzi (`?classe=`) e i telefoni non chiedono niente.

## Cosa fa

- **Codice personale.** Ogni docente ha il suo, per esempio `K7P3-XW9Q-MN4T`. Su un PC vale 12 ore, poi va scritto di nuovo.
- **Richiesta.** Chi non ha un codice lo chiede dalla schermata d'accesso: nome e cognome, email e, se vuole, i moduli che gli servono. La richiesta compare in `gestione.html` e su Telegram.
- **Moduli.** Un codice per docente; i moduli che apre (1 · Intelligenza artificiale, 2 · Bioinformatica, 3 · Stampa 3D e robotica) li scegli tu con i pulsanti 1 · 2 · 3 in `gestione.html`. Cambiarli non richiede un codice nuovo e vale entro un minuto, anche sui PC dove è aperto. Un modulo non dato mostra «Questo codice non apre questo modulo»; la pagina dei moduli mostra solo quelli dati.
- **Blocco delle scritture.** Il database accetta le scritture del docente (slide della classe, via e stop dei livelli, voti sul proiettore) solo da un PC con un codice valido. I PC e i telefoni dei ragazzi possono scrivere solo le proprie chiavi (nome, progressi, voti).
- **Registro.** Ogni minuto la presentazione aperta dal docente comunica modulo, codice della classe e slide. In `gestione.html` si vede chi ha usato cosa, quando, con quanti studenti.

## Cosa non fa

I moduli si controllano sul server (accesso e registro), ma le scritture verso i PC della classe non dicono di quale modulo sono: un docente con un codice valido che usa gli strumenti per sviluppatori potrebbe sbloccare sul proprio schermo anche un modulo non dato.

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
6. **Prova.** Apri `…/gestione.html`, entra, «Aggiungi un docente a mano» con il tuo nome e la tua email, poi apri un modulo e scrivi il codice. Dopo un minuto la lezione compare nel registro.

## Email automatiche e Telegram

Il codice parte da solo per email dal tuo Gmail: premi «Manda il codice» (in `gestione.html` o sotto l'avviso Telegram) e il docente lo riceve, già scritto. Lo stesso per «Nuovo codice» e «Crea e manda il codice». Se l'email non parte (password sbagliata, limite di Gmail), il codice compare per mandarlo a mano: in `gestione.html` nella finestra con «Scrivi l'email», su Telegram nel messaggio.

Telegram (risponde solo a te):
- **Nuova richiesta:** messaggio con nome, email, moduli chiesti e i pulsanti «Manda il codice» (con i moduli chiesti, o tutti se non ne ha scelti) e «Rifiuta», che agiscono subito. Per altri moduli: «Scegli i moduli» apre `gestione.html`.
- **`/assegna Nome Cognome email 1 3`** (anche `/assign`): crea un codice per i moduli indicati e lo manda. Senza numeri: tutti e tre.
- **`/docenti`**, **`/richieste`**: aprono `gestione.html`.

### Gmail (una volta, 5 minuti)

1. Sull'account Google che deve mandare le email attiva la **verifica in due passaggi** (myaccount.google.com → Sicurezza).
2. Poi **Password per le app** (myaccount.google.com/apppasswords): nome «Workshop», copia le 16 lettere.
3. Supabase → **Edge Functions → Secrets**: `SMTP_USER` = l'indirizzo Gmail, `SMTP_PASS` = le 16 lettere. Facoltativo: `MAIL_FROM_NAME` (predefinito «Martina Cesarini»).
4. Database: esegui `supabase/docenti-04-email.sql`, poi ripubblica la funzione `dz-telegram` (senza verifica JWT).

Le email mandate restano nella cartella «Inviati» del tuo Gmail. Gmail ne permette circa 500 al giorno.

### Bot Telegram (una volta, 10 minuti)

1. Su Telegram scrivi a **@BotFather** → `/newbot`. Ti dà un **token** (`123456:ABC…`): non metterlo nel repository né in chat.
2. Scegli una **parola segreta** di 30-40 caratteri, solo lettere e numeri.
3. Supabase → **Edge Functions → Secrets**: `TG_TOKEN` (il token) e `TG_SECRET` (la parola segreta).
4. Pubblica la funzione `supabase/functions/dz-telegram` con il nome `dz-telegram`, **senza verifica JWT**.
5. Apri nel browser, con i tuoi valori:
   `https://api.telegram.org/botTOKEN/setWebhook?url=https://ylkwwzvhqfwirxqlufai.supabase.co/functions/v1/dz-telegram&secret_token=SEGRETO`
6. Scrivi `/start` al bot: risponde con il numero della chat. Aggiungilo come `TG_CHAT` nei Secrets.
7. **Vault** (Supabase → Integrations → Vault): `dz_tg_token` (il token) e `dz_tg_chat` (il numero della chat).
8. Database: esegui `supabase/docenti-03-telegram.sql` e `supabase/docenti-04-email.sql`.

## Avvisi di uso, calendario e resoconto

Quando un docente apre una presentazione, il bot ti scrive: nome, modulo, ora, classe. Un messaggio per sessione e modulo.

- **In programma / Fuori programma.** Il bot guarda il tuo calendario Outlook: è «in programma» se c'è un evento con **SAIHUB** nel titolo o nel luogo, da 60 minuti prima dell'inizio a 30 minuti dopo la fine.
- **Chiudi sessione.** Su quel PC la presentazione torna alla schermata d'accesso entro un minuto. Il codice resta valido: il docente può rientrare.
- **Blocca docente.** Chiede conferma. Il codice smette di valere su tutti i PC. Per riattivarlo: «Nuovo codice» in `gestione.html`.
- Niente si chiude da solo: chi prepara la lezione fuori orario resta dentro finché non decidi tu.
- **Resoconto.** Il 1° di ogni mese, al mattino, arriva il resoconto del mese prima: lezioni, ore, moduli, docenti, usi fuori programma. `/utilizzo` dà quello del mese in corso.

**Collegare il calendario: app Entra e Microsoft Graph** (una volta, circa 20 minuti, serve un amministratore del tenant). A ogni avviso il bot chiede a Microsoft gli eventi intorno a quel momento (ricorrenze comprese), tiene solo quelli con SAIHUB e non annullati. Non salva il calendario da nessuna parte.

Com'è configurato (26 dicembre 2026):

- **App Entra** `SAIHUB calendario`, tenant ITS VITA, solo questa directory, nessun URI di reindirizzamento. Tenant ID `ed71d8f9-cc52-4f68-9bfb-030c5f873df0`, client ID `7983268d-fbf8-4b97-ae59-d9bb4b0b1036`, oggetto dell'applicazione aziendale `636ff925-6140-43cb-a03a-09f12e47a61f`. Questi ID non sono segreti.
- **Accesso al calendario: RBAC per le applicazioni in Exchange Online**, non permessi Graph in Entra. Ambito di gestione `SAIHUB calendario` (una sola casella), ruolo `Application Calendars.Read`, solo la casella condivisa dove stanno gli eventi SAIHUB. Verificato con `Test-ServicePrincipalAuthorization`: quella casella `InScope True`, un'altra `False`.
- **Non aggiungere permessi calendario Graph né il consenso amministratore in Entra**: aprirebbero tutte le caselle dell'organizzazione e annullerebbero il limite.
- **Segreto client**: si vede in Entra → Certificati e segreti, con la scadenza. Prima della scadenza (circa dicembre 2028) creane uno nuovo e aggiorna `MS_CLIENT_SECRET`.
- **Segreti in Supabase** (Edge Functions → Secrets): `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET` (il «Valore», non l'«ID segreto»), `MS_CALENDAR_USER` (l'indirizzo di quella casella: sta solo nei segreti, non nel repository).

**Prova:** scrivi `/calendario` al bot. Risponde con gli eventi SAIHUB dei prossimi 7 giorni, oppure con l'errore di Microsoft:

| Errore | Causa probabile |
|---|---|
| `invalid_client` / `AADSTS7000215` | segreto sbagliato, spesso l'«ID segreto» al posto del «Valore» |
| `ErrorAccessDenied` (403) | permesso non ancora attivo (da 30 minuti a 2 ore), o `MS_CALENDAR_USER` sbagliato |
| 404 sull'utente | errore di battitura in `MS_CALENDAR_USER` |
| collegato ma nessun evento | nessun evento SAIHUB nei prossimi 7 giorni, o sono in un'altra casella |

Se gli eventi sono in un'altra casella non basta cambiare `MS_CALENDAR_USER`: va cambiato anche l'ambito in Exchange.

Senza i quattro segreti, gli avvisi arrivano lo stesso con «Calendario non collegato». Il bot sa leggere anche gli orari mandati da un flusso Power Automate (`dz_slots`, serve HTTP Premium) o un link ICS con i dettagli (`dz_calendar_ics` nel Vault).

In `gestione.html`, sotto i numeri, «Calendario SAIHUB» mostra il prossimo evento e la settimana (← Oggi → per le altre settimane). Si aggiorna ogni 10 minuti; legge dalla stessa casella, con gli stessi segreti, e solo tu lo vedi.

Database: `supabase/docenti-06-avvisi-uso.sql`, `supabase/docenti-07-calendario.sql`, `supabase/docenti-08-calendario-gestione.sql`.

## Ogni giorno

- **Nuova richiesta:** in `gestione.html` controlla i pulsanti 1 · 2 · 3 accanto alla richiesta (sono già quelli chiesti), poi «Manda il codice». Oppure dal messaggio Telegram. L'email parte da sola e dice quali moduli apre il codice.
- **Codice perso o passato ad altri:** «Nuovo codice». Il vecchio smette subito di valere e il nuovo parte per email.
- **Docente da fermare:** «Blocca». Entro un minuto i PC dove è aperto tornano alla schermata d'accesso. Il registro resta.
- **Un docente chiede di cancellare i suoi dati:** «Cancella» elimina il docente e tutto il suo registro.
- **«In uso ora su 2 PC»** vicino a un nome può voler dire che il codice gira tra più persone.

## Da sapere

- **Senza rete** la schermata d'accesso offre «Usa la presentazione senza rete»: la presentazione funziona su quello schermo, ma i PC e i telefoni dei ragazzi non si collegano (come prima, senza rete non si collegavano comunque).
- **Privacy.** Si registrano nome ed email del docente, modulo, codice della classe, orari, numero di dispositivi collegati e ultima slide. Nessun dato degli studenti, nessun indirizzo IP. La schermata d'accesso lo dice ai docenti.
- **File:** `supabase/docenti.sql` (database; poi `docenti-02-senza-scuola.sql`, `docenti-03-telegram.sql`, `docenti-04-email.sql`, `docenti-05-moduli.sql`, `docenti-06-avvisi-uso.sql`, `docenti-07-calendario.sql`, `docenti-08-calendario-gestione.sql`, in quest'ordine), `supabase/functions/dz-telegram` (email e bot Telegram), `lib/docente/dz.js` (schermata d'accesso e registro, caricato da ogni modulo e dalla pagina dei moduli), `gestione.html` (pagina tua).
