"""Le miroir Python rend, sur tout le jeu de cas du site, le même ordre et les mêmes scores."""

import json
import unittest
from pathlib import Path

from score_public import chaine_canonique, classer, empreinte_methode

JEU = Path(__file__).resolve().parent.parent / "jeu"


class TestScorePublic(unittest.TestCase):
    def test_empreinte(self) -> None:
        e = json.loads((JEU / "empreinte.json").read_text(encoding="utf-8"))
        self.assertEqual(chaine_canonique(), e["chaineCanonique"])
        self.assertEqual(empreinte_methode(), e["empreinte"])

    def test_jeu_de_cas(self) -> None:
        jeu = json.loads((JEU / "cas.json").read_text(encoding="utf-8"))
        for rang, cas in enumerate(jeu["cas"]):
            obtenu = classer(cas["fiches"], cas["options"])
            resume = {
                o: [{"idResultat": r["idResultat"], "score": r["score"]} for r in liste]
                for o, liste in obtenu.items()
                if liste
            }
            self.assertEqual(resume, cas["attendu"], f"cas {rang} : {cas['options'].get('requete')!r}")


if __name__ == "__main__":
    unittest.main()
