# Rilascio

## Provare la build

La CI controlla tipi, lint, test e bundle a ogni push. Il workflow **Native** compila l'app vera:

- da solo quando cambiano `modules/`, icone, `app.json` o dipendenze, con un APK installabile tra gli *Artifacts*;
- a mano da *Actions › Native*, dove `ios` aggiunge una build per simulatore;
- da un branch `ios/…`, che compila anche per iPhone quando cambia uno di quei file.

L'APK contiene solo `arm64-v8a`: su un emulatore x86 si chiude all'avvio (`couldn't find DSO to load: libreactnative.so`), su un telefono no. Per l'emulatore compila anche `x86_64`.

## Già verificato in emulatore

Android 15, il 24 dicembre 2026: avvio, foto da galleria e fotocamera, ritaglio di riserva, outfit, prova sul manichino, mobili, organizzazione, promemoria programmato, copia di sicurezza. Il ritaglio di ML Kit no: l'emulatore non ne scarica il modello.

## Cosa verificare su un telefono

Finora l'app è stata provata solo nel browser. Prima di pubblicare:

- [ ] Compilazione Android `release` e iOS
- [ ] Ritaglio nativo su foto vere: capo chiaro su chiaro, fantasia, stanza buia
- [ ] Primo ritaglio Android, che scarica il modello di ML Kit
- [ ] Modello personale con una foto vera
- [ ] Fotocamera, permessi negati, promemoria anche dopo un riavvio
- [ ] Copia e ripristino con molte foto, anche da Google Drive
- [ ] Passaggio dei dati a un telefono nuovo
- [ ] 300 capi: scorrimento e memoria
- [ ] TalkBack, VoiceOver, testo al massimo
- [ ] Ogni funzione AI con chiavi vere: qualità, costo, rifiuti

## Pubblicare

Servono un account Expo, uno [Apple Developer](https://developer.apple.com/programs/) e uno [Google Play Console](https://play.google.com/console/), entrambi a pagamento.

```sh
npx eas-cli@latest init                                        # una volta: collega il progetto
npx eas-cli@latest build --profile preview --platform android  # APK di prova
npx eas-cli@latest build --profile production --platform all
npx eas-cli@latest submit --profile production --platform all
```

1. Aggiorna `CHANGELOG.md` e la versione in `app.json` e `package.json`.
2. Completa i punti di [privacy.md](privacy.md).
3. Prepara schermate, descrizione e un codice di prova del server per chi revisiona l'app.
4. Pubblica prima su TestFlight e sul canale di test interno.
5. Dopo l'approvazione metti il tag `vX.Y.Z` su `master`.

`com.ashrafch.armadia` è l'identificativo su entrambi gli store e dopo la prima pubblicazione non si può più cambiare.
