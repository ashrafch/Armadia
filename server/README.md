# Server AI di Armadia

Server facoltativo. Senza, l’app ritaglia i capi, organizza gli armadi e propone outfit sul telefono. Collegandolo si aggiungono:

| Funzione | Fornitore |
| --- | --- |
| Riconoscimento di un capo, di tutti i capi in una foto e degli scomparti di un mobile; stylist | Claude (`claude-opus-5-6`) |
| Foto da studio di capi e persona, prova realistica | Gemini (modello di immagini) |

Le chiavi dei fornitori restano qui: l’app conosce solo l’indirizzo del server e un codice di accesso.

## Avvio in locale

Serve Node 22.18 o successivo, che esegue TypeScript senza compilazione.

```sh
npm ci
cp .env.example .env    # poi compila .env
npm run dev
```

`npm test` e `npm run typecheck` funzionano senza chiavi e non chiamano servizi a pagamento.

## Variabili d’ambiente

| Nome | Obbligatoria | Significato |
| --- | --- | --- |
| `ACCESS_CODE` | sì | Uno o più codici casuali di almeno 24 caratteri, separati da virgole. Danne uno a ogni persona: ognuno ha i propri limiti e puoi revocarlo da solo. |
| `ANTHROPIC_API_KEY` | per riconoscimento e stylist | Si crea in <https://platform.claude.com>. |
| `GEMINI_API_KEY` | per studio e prova realistica | Si crea in <https://aistudio.google.com>, in un progetto con fatturazione attiva. |
| `GEMINI_IMAGE_MODEL` | no | Predefinito `gemini-3.1-flash-image`. |
| `DAILY_RECOGNITIONS` | no | Chiamate a Claude al giorno per codice, predefinito 200. |
| `DAILY_IMAGES` | no | Immagini al giorno per codice, predefinito 40. |
| `PORT` | no | Predefinita 8787. |

Un codice si genera con `node -e "console.log(crypto.randomUUID())"`. Se manca una chiave, il server parte lo stesso e l’app avvisa che quella funzione non è attiva.

## Messa in rete

```sh
docker build -t armadia-server .
docker run --env-file .env -p 127.0.0.1:8787:8787 armadia-server
```

- **HTTPS è obbligatorio.** Il server parla HTTP semplice: mettilo dietro un servizio che gestisce il certificato (la maggior parte degli hosting di container lo fa da sola) oppure dietro un proxy come Caddy. Non esporre la porta 8787 su internet: foto e codice viaggerebbero in chiaro. L’app pubblicata accetta solo indirizzi `https://`.
- Usa **una sola istanza**: limiti e contatori sono in memoria.
- Il proxy deve accettare richieste fino a 32 MB e attendere una risposta per almeno 180 secondi.
- Imposta le variabili tra i segreti dell’hosting, non nell’immagine Docker.
- `GET /health` risponde `{"ok":true}` senza codice. Dice che il server è acceso, non che le chiavi funzionano.
- Alla chiusura (`SIGTERM`) il server lascia finire le richieste in corso per 25 secondi al massimo. Concedi lo stesso tempo all’hosting; con Docker, `docker stop -t 30`.

## Costi

Paghi i fornitori a consumo, oltre all’hosting. I prezzi cambiano, quindi qui non trovi cifre: guarda i listini di [Claude](https://claude.com/pricing) e [Gemini](https://aistudio.google.com/docs/pricing).

- **Claude** conta i token letti e scritti, ragionamento compreso. Una foto costa in base ai pixel, non ai megabyte: per questo l’app la rimpicciolisce. Riconoscere tutti i capi di un armadio costa più di un capo solo; analizzare poi ogni capo aggiunge una chiamata ciascuno. Lo stylist legge tutto il guardaroba: più capi, più costo. Le domande fatte entro pochi minuti riusano il guardaroba già letto a prezzo ridotto.
- **Gemini** fa pagare ogni immagine prodotta, e di solito è la voce più alta. Ogni «Riprova» è una nuova immagine.
- Una richiesta rifiutata, interrotta o ripetuta dopo un errore può essere addebitata lo stesso.

Il server scrive nei log i token di ogni chiamata a Claude, così puoi misurare la tua spesa reale.

I limiti giornalieri frenano gli abusi, ma **ripartono da zero a ogni riavvio** e contano le chiamate, non gli euro. Il vero tetto si imposta dai fornitori: un limite di spesa nella Console di Claude e uno per progetto in [AI Studio](https://aistudio.google.com/spend), che secondo Google può scattare con circa dieci minuti di ritardo.

## Sicurezza e privacy

- **Accesso.** Ogni richiesta porta il codice, confrontato a tempo costante. I codici deboli impediscono l’avvio: è la lunghezza a rendere inutile provarli a caso. Non c’è un blocco per indirizzo, che dietro un proxy chiuderebbe fuori tutti.
- **Limiti per codice.** 30 richieste al minuto, 4 insieme, più quelli giornalieri.
- **Foto.** Restano in memoria per il tempo della richiesta: il server non le salva e non le scrive nei log. Accetta solo PNG e JPEG autentici, fino a 1600 pixel per lato.
- **Fornitori.** Le foto vengono inviate a loro, che possono conservarle per un periodo limitato, per esempio contro gli abusi. Claude Opus 5.6 richiede una conservazione di 30 giorni. Per Gemini il server chiede di non registrare le richieste nel progetto, ma **usa un progetto a pagamento**: con il servizio gratuito Google può usare i contenuti e farli leggere a revisori. In SEE, Svizzera e Regno Unito i termini di Google ammettono solo il servizio a pagamento per app offerte ad altri. Leggi i [termini](https://aistudio.google.com/docs/terms).
- **Solo adulti.** I termini di Gemini vietano app rivolte a minori. Il server chiede al modello di rifiutare foto di chi sembra minorenne, ma non può verificare l’età.
- **Prova realistica.** Intimo, costumi, pigiami, abbigliamento sportivo e calze sono bloccati sia dall’app sia dal server, in base al tipo registrato per il capo.
- **Testi estranei.** Scritte sui capi e nomi digitati sono trattati come dati. L’AI non ha strumenti né segreti da usare: il peggio che può succedere è una risposta sbagliata.
- **Codice perso o telefono rubato.** Togli il codice da `ACCESS_CODE` e riavvia.
