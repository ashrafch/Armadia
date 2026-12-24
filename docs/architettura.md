# Architettura

Expo SDK 58, React Native, TypeScript, Expo Router. Dati in SQLite, immagini in file. Nessun account e nessun servizio obbligatorio.

## Cartelle

| Cartella | Contiene | Può importare |
| --- | --- | --- |
| `src/domain` | Regole pure: outfit, armonia, spazi, valigia, statistiche | solo sé stessa |
| `src/imaging` | Foto → ritaglio, colori, punti del corpo | `domain`, `modules/cutout` |
| `src/data` | SQLite, stato, meteo, promemoria, copia | `domain`, `imaging` |
| `src/ai` | Client del server AI | `domain`, `data`, `imaging` |
| `src/ui` | Componenti generici e tema | `domain`, `imaging` |
| `src/features` | Componenti che conoscono i dati | tutto tranne `app` |
| `src/app` | Schermate: ogni file è una route | tutto |
| `modules/cutout` | Ritaglio nativo: Vision su iOS, ML Kit su Android | |
| `modules/backup-rules` | Regole Android per il passaggio a un nuovo telefono | |
| `server` | Server AI, pacchetto separato | |

`domain` non conosce React né il telefono: è lì che va la logica, perché si prova in millisecondi. I file `*.web.ts` sostituiscono quelli nativi nell'anteprima del browser.

## Dati

- **Una sola fonte:** SQLite. Lo store zustand ne tiene una copia in memoria, caricata all'avvio.
- **Scritture in coda:** ogni modifica passa da `write()` in `database.ts`, che apre una transazione alla volta. Lo store cambia solo dopo che il database ha confermato.
- **Eliminazioni:** togliere un capo toglie anche gli outfit che lo usano; togliere un mobile lascia i capi senza posto.
- **Migrazioni:** si aggiunge una voce in fondo alla lista in `database.ts`. Quelle già pubblicate non si toccano.
- **Immagini:** nel database c'è il **nome** del file, mai il percorso, perché iOS sposta la cartella dell'app a ogni aggiornamento. I file senza più un riferimento si cancellano all'avvio.
- **Codice del server:** solo in SecureStore, mai in SQLite e mai nella copia.

## Come si decide

- **Outfit** (`outfits.ts`): genera le combinazioni possibili, scarta quelle fuori temperatura o occasione, poi somma punti per colore, calore, formalità e tempo dall'ultimo uso. I pesi sono scelte di stile, non misure.
- **Armonia** (`harmony.ts`): lavora in OKLCH, dove distanze uguali si vedono uguali. Distingue neutri e accenti e dà un nome alla relazione.
- **Spazi** (`storage.ts`): per ogni capo valuta se va appeso o piegato, l'altezza che gli serve, quanto spesso lo usi, stagione e capienza residua.

## Server AI

L'app invia l'immagine e riceve dati già controllati. Il contratto è in `server/src/contract.ts`; il client in `src/ai/client.ts` è l'unico punto che lo chiama. Se il server manca o fallisce, l'app continua con quello che sa fare da sola.
