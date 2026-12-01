"""Le score des résultats de CONHAMA, miroir Python du module TypeScript (src/score.ts).

Même méthode, mêmes poids, même vocabulaire, même départage : les tests exigent, sur tout le jeu
de cas produit par le moteur du site, le même ordre et les mêmes scores. Aucune dépendance.
Licence : EUPL 1.2.
"""

from __future__ import annotations

import hashlib
import json
import math
import re
import unicodedata
from pathlib import Path
from typing import Any

VERSION_METHODE = "RN1-2026.11-v1.1"
_VOCABULAIRE = json.loads((Path(__file__).resolve().parent.parent / "src" / "vocabulaire.json").read_text(encoding="utf-8"))
VERSION_VOCABULAIRE: str = _VOCABULAIRE["version"]
GROUPES_SYNONYMES: list[list[str]] = _VOCABULAIRE["groupes"]

CRITERES = (
    "competences",
    "secteur",
    "localisation",
    "capacite",
    "experience",
    "disponibilite",
    "technologie",
    "references",
    "compatibilite",
)
POIDS = {
    "competences": 0.18,
    "secteur": 0.12,
    "localisation": 0.14,
    "capacite": 0.11,
    "experience": 0.08,
    "disponibilite": 0.09,
    "technologie": 0.11,
    "references": 0.09,
    "compatibilite": 0.08,
}
NIVEAUX_PREUVE = ("declare", "source_publique", "atteste_tiers", "utilise_documente")
AJOUT_PREUVE = {"declare": 0.01, "source_publique": 0.03, "atteste_tiers": 0.05, "utilise_documente": 0.06}
AJOUT_CORRESPONDANCE_DIRECTE = 0.04
AJOUT_COLLABORATION_CONFIRMEE = 0.05
PLAFOND = 1.0
ONGLETS = ("acteurs", "technologies", "projets", "recherche", "financements", "tendances", "besoins", "opportunites")

_MOTS_OUTILS = set(
    (
        "de du des la le les un une et en au aux a d l nos vos notre votre nous vous pour par sur dans avec "
        "sans ou est qui que quoi comment ce cet cette ces se sa son ses leur leurs mon ma mes ton ta tes "
        "the of and in to for on with our your a an "
        "ademe insee sirene "
        "je on il elle ils cherche cherchons chercher trouver trouve quel quels quelle quelles sont peut "
        "faire fait y il-y-a se-passe-t-il passe passe-t-il qu est-ce existe existent what where who how find looking "
        "ile france ile-de-france idf francilien francilienne franciliens franciliennes "
        "acteur acteurs organisation organisations structure structures partenaire partenaires "
        "projet projets actor actors partner partners project projects"
    ).split(" ")
)
_SUJET_INVERSE = re.compile(r"-(?:t-)?(?:il|elle|on|ils|elles|ce|je|tu|nous|vous)$")
_SEPARATEURS = " :._-"


def _js_fixed4(x: float) -> float:
    """Number(x.toFixed(4)) de JavaScript : arrondi décimal de la représentation exacte du double."""
    from decimal import ROUND_HALF_UP, Decimal

    return float(Decimal(x).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP))


def normaliser_texte(texte: str) -> str:
    minuscules = texte.lower()
    if any(ord(c) > 127 for c in minuscules):
        decompose = unicodedata.normalize("NFD", minuscules)
        minuscules = "".join(c for c in decompose if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9:._-]+", " ", minuscules).strip()


def termes_porteurs(requete: str) -> list[str]:
    sortie = []
    for t in normaliser_texte(requete).split(" "):
        t = t if t in _MOTS_OUTILS else _SUJET_INVERSE.sub("", t)
        if (len(t) >= 2 or t.isdigit()) and t not in _MOTS_OUTILS:
            sortie.append(t)
    return sortie


def echos_requis(n: int) -> int:
    return n if n <= 2 else math.ceil(n / 2)


def commence_un_mot(texte: str, terme: str) -> bool:
    i = texte.find(terme)
    while i != -1:
        if i == 0 or texte[i - 1] in _SEPARATEURS:
            return True
        i = texte.find(terme, i + 1)
    return False


def _mot_entier(texte: str, mot: str) -> bool:
    i = texte.find(mot)
    while i != -1:
        fin = i + len(mot)
        if (i == 0 or texte[i - 1] in _SEPARATEURS) and (fin == len(texte) or texte[fin] in _SEPARATEURS):
            return True
        i = texte.find(mot, i + 1)
    return False


_INDEX: tuple[dict[str, dict[str, Any]], list[list[dict[str, Any]]], int] | None = None


def _vocabulaire_indexe() -> tuple[dict[str, dict[str, Any]], list[list[dict[str, Any]]], int]:
    global _INDEX
    if _INDEX is None:
        par_cle: dict[str, dict[str, Any]] = {}
        groupes: list[list[dict[str, Any]]] = []
        longueur_max = 1
        for rang, groupe in enumerate(GROUPES_SYNONYMES):
            entrees = []
            for libelle in groupe:
                mots = termes_porteurs(libelle)
                if not mots:
                    continue
                entree = {"groupe": rang, "mots": mots, "libelle": libelle}
                entrees.append(entree)
                par_cle[" ".join(mots)] = entree
                longueur_max = max(longueur_max, len(mots))
            groupes.append(entrees)
        _INDEX = (par_cle, groupes, longueur_max)
    return _INDEX


def concepts(requete: str) -> list[dict[str, Any]]:
    termes = termes_porteurs(requete)
    par_cle, groupes, longueur_max = _vocabulaire_indexe()
    sortie = []
    i = 0
    while i < len(termes):
        trouve = None
        longueur = 1
        n = min(longueur_max, len(termes) - i)
        while n >= 1 and trouve is None:
            entree = par_cle.get(" ".join(termes[i : i + n]))
            if entree:
                trouve, longueur = entree, n
            n -= 1
        forme = termes[i : i + longueur]
        sortie.append(
            {
                "origine": trouve["libelle"] if trouve else " ".join(forme),
                "forme": forme,
                "synonymes": [] if trouve is None else [e for e in groupes[trouve["groupe"]] if e is not trouve],
            }
        )
        i += longueur
    return sortie


def singulier(mot: str) -> str | None:
    """Le singulier d'un mot de la question (« batteries », « panneaux », « eaux »), lu en mot entier."""
    if len(mot) < 4 or re.search(r"[0-9]", mot):
        return None
    if mot.endswith("x") or (mot.endswith("s") and not mot.endswith("ss")):
        return mot[:-1]
    return None


def _mot_trouve(texte: str, mot: str) -> bool:
    if commence_un_mot(texte, mot):
        return True
    s = singulier(mot)
    return s is not None and _mot_entier(texte, s)


def _forme_trouvee(texte: str, mots: list[str], du_vocabulaire: bool) -> bool:
    return all(_mot_entier(texte, m) if du_vocabulaire and len(m) <= 3 else _mot_trouve(texte, m) for m in mots)


def echo_du_concept(texte: str, concept: dict[str, Any]) -> str | None:
    if _forme_trouvee(texte, concept["forme"], len(concept["synonymes"]) > 0):
        return ""
    for s in concept["synonymes"]:
        if _forme_trouvee(texte, s["mots"], True):
            return str(s["libelle"])
    return None


def _textes(fiche: dict[str, Any]) -> tuple[str, list[str], str]:
    l, r = fiche["libelle"], fiche["resume"]
    global_brut = (
        f"{l['fr']} {l['en']} {r['fr']} {r['en']} "
        f"{fiche['commune']} {fiche['departement']} {fiche['identifiantOfficiel']} "
        f"{' '.join(fiche.get('identifiantsSecondaires') or [])} "
        f"{fiche['codeSecteurRg13']} {' '.join(fiche['codesCompetencesRg13'])}"
    )
    preuves = [
        normaliser_texte(f"{p['valeurObservee']['fr']} {p['valeurObservee']['en']} {' '.join(p['motsClesDeclencheurs'])}")
        for p in fiche["preuvesCriteres"]
    ]
    return normaliser_texte(global_brut), preuves, normaliser_texte(f"{l['fr']} {l['en']}")


def evaluer(fiche: dict[str, Any], options: dict[str, Any]) -> dict[str, Any] | None:
    if fiche.get("modeBrouillardRm3") or fiche.get("estClotureOuExpire"):
        return None
    requete = options.get("requete") or ""
    dep, sect, comp = options.get("departementFiltre"), options.get("codeSecteurFiltre"), options.get("codeCompetenceFiltre")
    if dep and fiche["departement"] != dep:
        return None
    if sect and fiche["codeSecteurRg13"] != sect:
        return None
    if comp and comp not in fiche["codesCompetencesRg13"]:
        return None
    lus = concepts(requete)
    if requete.strip() != "" and not lus:
        return None
    textes = _textes(fiche) if lus else None
    if textes is not None:
        glob, preuves, _ = textes
        echos = sum(1 for c in lus if any(echo_du_concept(t, c) is not None for t in [glob, *preuves]))
        if echos < echos_requis(len(lus)):
            return None
    contributions: list[dict[str, Any]] = []
    touches: list[int] = []
    for rang, preuve in enumerate(fiche["preuvesCriteres"]):
        declenche, ajout = False, 0.0
        if textes is None:
            declenche = preuve.get("actifParDefaut", True)
        else:
            dans_la_preuve = any(echo_du_concept(textes[1][rang], c) is not None for c in lus)
            if dans_la_preuve or any(echo_du_concept(textes[0], c) is not None for c in lus):
                declenche = True
                if dans_la_preuve:
                    ajout = AJOUT_CORRESPONDANCE_DIRECTE
        for filtre, critere in ((dep, "localisation"), (sect, "secteur"), (comp, "competences")):
            if filtre and preuve["critere"] == critere:
                declenche, ajout = True, max(ajout, AJOUT_CORRESPONDANCE_DIRECTE)
        if declenche:
            if ajout > 0:
                touches.append(len(contributions))
            contributions.append({"critere": preuve["critere"], "poids": _js_fixed4(POIDS[preuve["critere"]] + ajout)})
    if not contributions:
        return None
    if textes is not None and all(echo_du_concept(textes[2], c) is not None for c in lus):
        i = max(0, next((k for k, c in enumerate(contributions) if c["critere"] == "capacite"), -1))
        contributions[i] = {**contributions[i], "poids": _js_fixed4(contributions[i]["poids"] + AJOUT_CORRESPONDANCE_DIRECTE)}
        if i not in touches:
            touches.append(i)
    if touches:
        def ajouter(i: int, x: float) -> None:
            contributions[i] = {**contributions[i], "poids": _js_fixed4(contributions[i]["poids"] + x)}

        ajouter(touches[0], AJOUT_PREUVE[fiche["niveauPreuveRg2"]])
        m = re.match(r"^SIREN:(\d{9})$", fiche["identifiantOfficiel"])
        if m and (options.get("collaborationsConfirmees") or {}).get(m.group(1), 0) > 0:
            refs = next((k for k, c in enumerate(contributions) if c["critere"] == "references"), -1)
            ajouter(touches[0] if refs == -1 else refs, AJOUT_COLLABORATION_CONFIRMEE)
    somme = 0.0
    for c in contributions:
        somme += c["poids"]
    return {"idResultat": fiche["idResultat"], "onglet": fiche["onglet"], "score": _js_fixed4(min(PLAFOND, somme))}


def fnv1a64(texte: str) -> int:
    h = 0xCBF29CE484222325
    for octet in texte.encode("utf-8"):
        h ^= octet
        h = (h * 0x100000001B3) & 0xFFFFFFFFFFFFFFFF
    return h


def fmix32(h: int) -> int:
    x = h & 0xFFFFFFFF
    x ^= x >> 16
    x = (x * 0x85EBCA6B) & 0xFFFFFFFF
    x ^= x >> 13
    x = (x * 0xC2B2AE35) & 0xFFFFFFFF
    x ^= x >> 16
    return x


def cle_departage(requete_normalisee: str, id_resultat: str) -> tuple[int, int, int]:
    e = fnv1a64(f"{VERSION_METHODE}|{requete_normalisee}|{id_resultat}")
    haut, bas = e >> 32, e & 0xFFFFFFFF
    return (fmix32(haut ^ fmix32(bas)), haut, bas)


def classer(fiches: list[dict[str, Any]], options: dict[str, Any]) -> dict[str, list[dict[str, Any]]]:
    par_onglet: dict[str, list[dict[str, Any]]] = {}
    for f in fiches:
        r = evaluer(f, options)
        if r is not None:
            par_onglet.setdefault(f["onglet"], []).append(r)
    requete = options.get("requete") or ""
    lus = concepts(requete)
    normalisee = normaliser_texte(requete)
    noms = {f["idResultat"]: normaliser_texte(f"{f['libelle']['fr']} {f['libelle']['en']}") for f in fiches}
    sortie: dict[str, list[dict[str, Any]]] = {}
    for onglet in ONGLETS:
        liste = par_onglet.get(onglet, [])

        def cle(r: dict[str, Any]) -> tuple[float, int, int, int, int]:
            echo = 0 if not lus else sum(1 for c in lus if echo_du_concept(noms[r["idResultat"]], c) is not None)
            return (-r["score"], -echo, *cle_departage(normalisee, r["idResultat"]))

        sortie[onglet] = sorted(liste, key=cle)
    return sortie


def chaine_canonique() -> str:
    def q(x: float) -> str:
        return f"{x:.4f}"

    criteres = "|".join(f"{c}:{q(POIDS[c])}" for c in sorted(CRITERES))
    preuve = "|".join(f"{n}:{q(AJOUT_PREUVE[n])}" for n in sorted(NIVEAUX_PREUVE))
    vocab = hashlib.sha256("|".join(",".join(g) for g in GROUPES_SYNONYMES).encode("utf-8")).hexdigest()
    return ";".join(
        [
            f"version={VERSION_METHODE.removeprefix('RN1-')}",
            f"criteres={criteres}",
            f"preuve={preuve}",
            "preuve-au-critere-touche=oui",
            f"collaboration-confirmee={q(AJOUT_COLLABORATION_CONFIRMEE)}",
            f"correspondance-directe={q(AJOUT_CORRESPONDANCE_DIRECTE)}",
            f"plafond={q(PLAFOND)}",
            "departage=fmix32(fnv1a64(version|question-normalisee|identifiant))",
            f"vocabulaire={VERSION_VOCABULAIRE}:{vocab}",
        ]
    )


def empreinte_methode() -> str:
    return hashlib.sha256(chaine_canonique().encode("utf-8")).hexdigest()
