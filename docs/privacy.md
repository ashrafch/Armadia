# Privacy

Base per l'informativa e per le dichiarazioni negli store. Non è un parere legale.

## Dove stanno i dati

Capi, foto, outfit, abitudini e modello personale sono nella memoria privata dell'app. Non ci sono account, pubblicità o statistiche d'uso.

## Cosa esce dal telefono

| Quando | Cosa | A chi |
| --- | --- | --- |
| C'è una città | Coordinate arrotondate a circa 1 km | Open-Meteo |
| Cerchi una città | Il nome scritto | Open-Meteo |
| Usi una funzione AI | Foto del capo, del mobile o tua; dati dei capi per lo stylist | Il server AI collegato, che le passa a Claude (Anthropic) o Gemini (Google) |
| Crei una copia | Tutto, in un file `.zip` **non cifrato** | Dove lo salvi tu |

## Regole nel codice

- Le funzioni AI richiedono un consenso esplicito: 18 anni compiuti e solo foto proprie. L'età non viene verificata.
- Intimo, pigiami, costumi, abbigliamento sportivo e calze non vengono mai inviati per la prova realistica. Lo bloccano sia l'app sia il server.
- Le istruzioni ai modelli vietano di cambiare corpo e lineamenti.
- Il server non salva immagini e non scrive contenuti nei log. I fornitori applicano le proprie condizioni: con Gemini serve un progetto a pagamento, perché nel piano gratuito Google può usare e far revisionare le foto.

## Da fare prima della pubblicazione

- Informativa privacy su un indirizzo web pubblico.
- Dichiarazioni in App Store e Google Play coerenti con questa tabella e con `privacyManifests` in `app.json`.
- Open-Meteo gratuito è solo per uso non commerciale: per un'app a pagamento o con pubblicità serve il loro piano.
