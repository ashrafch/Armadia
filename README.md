<p align="center"><img src="assets/images/icon.png" width="112" alt=""></p>
<h1 align="center">Armadia</h1>

App per Android e iPhone che mette ordine nell'armadio: fotografi i vestiti, li ritaglia, dice dove riporli, propone cosa mettere e ricorda dove trovarlo.

Tutto resta sul telefono. Le funzioni AI sono facoltative e passano da un server che gestisci tu.

## Cosa fa

| | Sul telefono | Con il server AI |
| --- | --- | --- |
| **Capi** | Toglie lo sfondo, raddrizza, uniforma la luce, trova i colori, spiega come rifare una foto venuta male | Riconosce tipo, tessuto e stagione; separa tanti capi in una foto sola; crea la foto da studio |
| **Il tuo modello** | Ritaglia la tua foto e trova spalle, vita e fianchi | Sistema posa e luce, senza cambiare il corpo |
| **Outfit** | Propone abbinamenti per meteo, occasione, colori e capi messi da poco; li compone sul modello | Prova realistica; stylist a cui fare domande |
| **Spazi** | Divide mobili in aste, ripiani e cassetti; assegna a ogni capo il posto adatto e ti guida mentre sistemi | Trova gli scomparti dalla foto |
| **Ogni giorno** | Dove trovare ogni capo, calendario, promemoria, valigia, statistiche, cosa manca, copia di sicurezza | |

## Avvio

Serve Node 24. Per Android anche JDK 17 e Android Studio; per iPhone un Mac con Xcode.

```sh
npm ci
npm run android     # oppure: npm run ios
```

L'app contiene codice nativo suo, quindi **non gira in Expo Go**. `npm run web` apre un'anteprima nel browser, utile per l'interfaccia: usa il ritaglio di riserva, più semplice di quello nativo.

Il server è in [`server/`](server/README.md) e si installa a parte.

## Controlli

```sh
npm ci --prefix server      # una volta: il lint controlla anche il server
npm run check               # tipi, lint e test dell'app
npm test --prefix server
```

## Stato

Prima versione. Logica, dati, immagini e server hanno test automatici e l'interfaccia è stata provata nel browser e su un emulatore Android 15. **Da verificare prima di pubblicare:** app su telefoni veri, ritaglio nativo, notifiche, risposte reali di Claude e Gemini. L'elenco completo è in [docs/rilascio.md](docs/rilascio.md).

## Documentazione

| | |
| --- | --- |
| [AGENTS.md](AGENTS.md) | Regole per chi scrive codice, persone e agenti |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Branch, commit e pull request |
| [docs/architettura.md](docs/architettura.md) | Cartelle, dipendenze, dati |
| [docs/design-system.md](docs/design-system.md) | Colori, geometria, componenti |
| [docs/immagini.md](docs/immagini.md) | Dalla foto al capo ritagliato |
| [docs/privacy.md](docs/privacy.md) | Quali dati escono dal telefono |
| [docs/rilascio.md](docs/rilascio.md) | Dalla build agli store |
| [docs/roadmap.md](docs/roadmap.md) | Limiti noti e prossimi passi |
| [CHANGELOG.md](CHANGELOG.md) | Cosa è cambiato |

Il codice non ha una licenza aperta: tutti i diritti sono riservati.
