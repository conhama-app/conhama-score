# Le score des résultats de CONHAMA

Ce dépôt contient le calcul du score qui ordonne les résultats de [CONHAMA](https://conhama.com), et rien d'autre : pas de donnée de personne, pas de compte, pas de réseau. Il rend, pour une question et une liste de fiches, exactement le classement que le site rend.

- Méthode : `RN1-2026.11-v1.1`, publiée sur [conhama.com/fr/methode](https://conhama.com/fr/methode). Vocabulaire de recherche : version inscrite dans `src/vocabulaire.json` (depuis `2026.12-v1`, un mot de la question au pluriel trouve aussi son singulier en mot entier).
- Empreinte de la méthode (SHA-256 de la chaîne canonique) : voir `jeu/empreinte.json`. Elle est horodatée par un tiers (OpenTimestamps, fichier `jeu/empreinte.json.ots`) et figure, pour chaque version, dans une étiquette de ce dépôt.
- Licence : EUPL 1.2 (fichier `LICENCE`).

## Rejouer le calcul

Node 23.6 ou plus récent, sans aucune installation :

```
node --test tests/score.test.ts
```

Le test rejoue les trente cas de `jeu/cas.json`. Chaque cas a été produit par le moteur du site : une question, une quarantaine de fiches publiques (les réponses du moteur et des fiches voisines qui n'y répondent pas), et le classement que le site a rendu. Le module doit rendre le même ordre, au résultat près, et les mêmes scores, au dix-millième près.

Le même calcul en Python 3.10 ou plus récent, sans dépendance :

```
cd python
python -m unittest -v
```

Rejouer un cas et lire son classement, critère par critère :

```
node src/rejouer.ts jeu/cas.json 0
```

Vérifier l'empreinte publiée sur la page Méthode :

```
node -e "import('./src/score.ts').then((m) => process.stdout.write(m.empreinteMethode() + '\n'))"
```

## Ce que le score lit, et ce qu'il ne lit jamais

Il lit le nom, le résumé, la commune, le département, les identifiants officiels, le secteur et les compétences d'une fiche, et ses preuves (critère, mots déclencheurs, valeur observée, niveau de preuve). Il ne lit jamais une provenance, une porte d'entrée, un abonnement, un paiement, une note ou un rang éditorial : ces champs n'existent pas dans ce module.

L'ordre du calcul est décrit en tête de `src/score.ts` et sur la page Méthode.

## Pour un auditeur

Voir `AUDIT.md`.

---

# CONHAMA result scoring (English)

This repository contains the scoring that orders CONHAMA results, and nothing else. Run `node --test tests/score.test.ts` (Node 23.6+) or `python -m unittest` in `python/` (Python 3.10+): both replay thirty cases produced by the production engine and must return the same order and scores. Licence: EUPL 1.2.
