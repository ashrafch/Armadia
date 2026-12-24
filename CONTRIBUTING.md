# Contribuire

## Branch

- `master` è sempre pubblicabile e riceve solo pull request con la CI verde.
- Un branch per argomento: `feat/…`, `fix/…`, `docs/…`, `refactor/…`, `chore/…`.

## Commit

[Conventional Commits](https://www.conventionalcommits.org/it/) in inglese, all'imperativo, titolo entro 72 caratteri:

```
feat(outfits): prefer garments that have not been worn lately
```

- Ambiti: `app`, `ui`, `domain`, `imaging`, `data`, `ai`, `server`, `native`.
- Un commit = una modifica che compila, passa i controlli e si può annullare da sola.
- Il corpo spiega il **perché**; il cosa si legge nel codice.
- `feat!:` o `BREAKING CHANGE:` quando cambia il contratto del server o il formato della copia.

## Prima della pull request

1. `npm run check` e, se tocchi il server, `npm test --prefix server` e `npm run typecheck --prefix server`.
2. Prova la modifica nell'app. Se tocca `modules/`, serve un telefono o un emulatore.
3. Aggiungi una riga a `CHANGELOG.md` se chi usa l'app se ne accorge.
4. Aggiorna il documento in `docs/` che descrive ciò che hai cambiato.

## Versioni

[SemVer](https://semver.org/lang/it/) in `app.json` e `package.json`; il numero di build lo aumenta EAS. Il tag `vX.Y.Z` si mette su `master` dopo l'invio agli store.
