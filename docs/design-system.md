# Design system

L'idea: un'asta d'ottone con i vestiti di oggi appesi. È l'unico elemento vistoso; il resto lascia spazio ai colori dei capi.

I valori sono in [`src/ui/theme.ts`](../src/ui/theme.ts). Non scrivere colori, raggi o distanze a mano nelle schermate.

## Colore

Triade a 120° in OKLCH. Ogni tinta ha un compito fisso:

| Tinta | Angolo | Significa |
| --- | --- | --- |
| Melanzana (`plum`) | 322 | Azioni e selezione |
| Ottone (`brass`) | 82 | Vestiti e giornata |
| Petrolio (`petrol`) | 202 | Luoghi: mobili, cassetti, «dove si trova» |

Gradini con la stessa luminosità in tutte le tinte, quindi intercambiabili:

- `…Deep` / `…Dark`: testo, contrasto almeno 7:1 sullo sfondo
- tono medio: icone e grafici, almeno 3:1
- `…Wash`: sfondo delle card

Proporzione 60/30/10: neutri, sfondi tinti, melanzana piena. Il rosso (`berry`) serve solo per errori ed eliminazioni.

**Il palco si adatta ai capi.** `stageTone()` sceglie la tinta più lontana da quelle indossate e la schiarisce: il contrasto di tinta fa risaltare i vestiti senza alzare la voce. Si usa col componente `Stage`.

## Geometria

- **Raggi concentrici:** 28 per le card, 16 e 12 all'interno. Il raggio interno è quello esterno meno il margine.
- **Sezione aurea:** coppie di card e pulsanti divise 1,618 : 1 (`Pair golden`).
- **Cerchio** per i colori (ruota, campioni), **rettangolo** per i luoghi, **linea** per l'asta.
- **Spazi** su base 4: 4, 8, 12, 16, 24, 40.

## Testo

Bricolage Grotesque per i titoli, Instrument Sans per il resto. Scala di terza maggiore: 13, 16, 20, 25, 31, 39. Minuscole normali, niente etichette tutte maiuscole. L'app dà del tu e chiama le cose come chi la usa: «capo», «cassetto», «copia».

## Componenti

| Componente | Quando |
| --- | --- |
| `Card`, `Pair` | Un argomento con titolo; `onPress` la rende un collegamento |
| `List`, `Row` | Voci omogenee da scorrere |
| `Stage` | Capi o modello in primo piano |
| `Button` | Un solo `primary` per schermata |
| `Notice` | Esito o consiglio, vicino a ciò che riguarda |
| `Working` | Attese oltre il secondo |

`Button`, `Chip` e `Row` accettano una funzione che restituisce una promise: restano bloccati finché non finisce e mostrano l'errore. Per le modifiche senza pulsante c'è `attempt()`.

## Movimento

Risponde sempre a un gesto: le grucce oscillano mentre scorri, le card cedono al tocco, la barra segue la scheda. Niente animazioni che partono da sole, tranne la gruccia di attesa. Con «riduci movimento» attivo tutto resta fermo.

## Accessibilità

Bersagli di almeno 44 punti, etichette per il lettore di schermo su ogni icona, un'alternativa a pulsante per ogni gesto, mai un'informazione affidata solo al colore, testo ingrandibile.
