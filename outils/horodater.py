"""Horodate un fichier auprès des calendriers OpenTimestamps, sans dépendance.

Usage : python outils/horodater.py jeu/empreinte.json

Écrit jeu/empreinte.json.ots, la preuve détachée au format OpenTimestamps : l'empreinte SHA-256 du
fichier est soumise à deux calendriers publics, qui l'ancrent dans la chaîne Bitcoin dans les
heures qui suivent. La preuve se complète ensuite (« ots upgrade ») et se vérifie (« ots verify »)
avec le client officiel, ou en déposant les deux fichiers sur https://opentimestamps.org.
"""

import hashlib
import sys
import urllib.request
from pathlib import Path

ENTETE = b"\x00OpenTimestamps\x00\x00Proof\x00\xbf\x89\xe2\xe8\x84\xe8\x92\x94"
VERSION_MAJEURE = b"\x01"
OP_SHA256 = b"\x08"
OP_FOURCHE = b"\xff"
CALENDRIERS = ("https://a.pool.opentimestamps.org", "https://b.pool.opentimestamps.org")


def soumettre(calendrier: str, empreinte: bytes) -> bytes:
    requete = urllib.request.Request(
        f"{calendrier}/digest",
        data=empreinte,
        headers={"Accept": "application/vnd.opentimestamps.v1", "User-Agent": "conhama-score"},
        method="POST",
    )
    with urllib.request.urlopen(requete, timeout=30) as reponse:
        return reponse.read()


def main() -> None:
    chemin = Path(sys.argv[1])
    empreinte = hashlib.sha256(chemin.read_bytes()).digest()
    reponses = [soumettre(c, empreinte) for c in CALENDRIERS]
    # Plusieurs calendriers : chaque branche, sauf la dernière, s'ouvre par une fourche.
    corps = b"".join(OP_FOURCHE + r for r in reponses[:-1]) + reponses[-1]
    sortie = chemin.with_name(chemin.name + ".ots")
    sortie.write_bytes(ENTETE + VERSION_MAJEURE + OP_SHA256 + empreinte + corps)
    print(f"{sortie} : SHA-256 {empreinte.hex()}, {len(reponses)} calendriers")


if __name__ == "__main__":
    main()
