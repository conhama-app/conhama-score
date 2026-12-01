# Note pour l'auditeur

**Objet.** Vérifier que l'ordre des résultats de CONHAMA suit la méthode publiée, et elle seule.

**Ce que ce dépôt permet de vérifier seul.**

1. Le calcul est complet et lisible : `src/score.ts` (TypeScript) et `python/score_public.py` (Python) l'écrivent chacun en entier, sans dépendance. Les deux rendent les mêmes classements.
2. Le calcul rend le classement du site : `jeu/cas.json` porte trente cas produits par le moteur en production (question, fiches publiques, classement rendu). `node --test tests/score.test.ts` les rejoue.
3. La méthode n'a pas changé en silence : l'empreinte SHA-256 de la chaîne canonique (`jeu/empreinte.json`) est celle que la page Méthode affiche. Elle est horodatée par OpenTimestamps (`jeu/empreinte.json.ots`, vérifiable avec `ots verify jeu/empreinte.json.ots`) et chaque version a son étiquette dans ce dépôt.
4. Le score ne lit ni provenance, ni abonnement, ni paiement : aucun de ces champs n'existe dans le type `Fiche`.

**Ce qui demande l'accès au dépôt du site.** Que le moteur en production soit ce calcul, à chaque mise en ligne. Le dépôt du site porte deux tests qui l'établissent : `src/domaine/score-public.test.ts` (constantes, vocabulaire, empreinte, et les trente cas rejoués par le moteur du site) et un test sur le catalogue entier (plus de cent quatre-vingt mille fiches, six questions). Ils passent avant chaque mise en production. L'auditeur peut demander à les exécuter, ou à assister à leur exécution.

**Points d'attention proposés.**

- Les égalités : à score égal, le nom qui porte la question passe devant, puis une clé neutre (FNV-1a 64 bits puis fmix32 de la version, de la question normalisée et de l'identifiant). Vérifier qu'aucune famille de fiches (entreprises, associations, installations) n'est systématiquement en tête à égalité.
- Le vocabulaire de synonymes (`src/vocabulaire.json`) : il élargit la question ; vérifier qu'aucun groupe ne réunit un terme et sa catégorie, ce qui ferait répondre des fiches hors sujet.
- La preuve : l'ajout du niveau de preuve va au seul critère touché par la question ; vérifier qu'une preuve sans rapport ne fait rien monter.

**Contact.** Par la page [conhama.com/fr/aide/contact](https://conhama.com/fr/aide/contact), en citant « audit du score ».
