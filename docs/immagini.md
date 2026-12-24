# Immagini

Dalla foto al capo ritagliato, in [`src/imaging/process.ts`](../src/imaging/process.ts). Tutto sul telefono.

1. **Normalizza:** applica l'orientamento e riduce il lato lungo a 1280 px.
2. **Ritaglia:** `modules/cutout` usa Vision su iOS e ML Kit su Android. Se manca o fallisce, `background.ts` riconosce uno sfondo quasi uniforme seguendo luce irregolare, ombre morbide e venature del legno.
3. **Pulisce:** tiene il soggetto centrale, scarta i pezzi che entrano dai bordi, toglie dai contorni il colore dello sfondo.
4. **Uniforma la luce:** misura l'illuminazione dall'ambiente, non dal capo, così un maglione nero resta nero. Il bilanciamento del bianco non si tocca.
5. **Raddrizza e inquadra:** trova l'asse di simmetria, ruota e taglia in un solo ricampionamento.
6. **Legge i colori:** principale, secondario e se c'è una fantasia.
7. **Legge la sagoma:** `shape.ts` riconosce pantaloni, pantaloncini e un paio di scarpe. Tutto il resto parte da «T-shirt» e lo sceglie l'utente, o l'AI se è attiva.

Per la persona i passaggi sono gli stessi, tranne la luce, che corregge solo l'esposizione. Poi `body.ts` trova collo, spalle, vita, fianchi e caviglie per appoggiarci i vestiti. **Le proporzioni non cambiano mai.**

## Risultati e difetti

`clean: false` vuol dire che lo sfondo non si è staccato con sicurezza: l'app tiene la foto intera e lo dice. `issues` elenca cosa migliorare (`dark`, `blurry`, `cropped`, `low-contrast`, `busy-background`) e può esserci anche con un ritaglio buono. I testi sono in `src/features/photo-tips.ts`.

## Misure

Il ritaglio di riserva è misurato su scene **sintetiche** (`scenes.ts`), 18 tessuti per 6 sfondi: 104 su 108 superano 0,96 di IoU, 3 vengono rifiutate, 1 sbaglia senza accorgersene. Non sono foto vere: il ritaglio nativo e i tempi su telefono restano da misurare.

## Punti deboli

- Bianco su bianco può perdere pezzi, di solito con avviso.
- Grigio neutro su bianco può tenere un filo d'ombra.
- Un capo dello stesso colore del legno su cui è steso viene rifiutato.
- Con le braccia aderenti al corpo, vita e fianchi risultano più larghi.
- Una stampa identica al colore dello sfondo viene bucata.

Chi cambia questa parte aggiunge una scena a `scenes.ts` e una soglia al test: a occhio i peggioramenti non si vedono.
