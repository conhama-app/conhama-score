/**
 * Rejouer une question : node src/rejouer.ts <fichier.json> [rang du cas]
 *
 * Le fichier porte soit un cas ({ options, fiches }), soit un jeu ({ cas: [...] }) dont on choisit
 * le cas par son rang. Le classement s'écrit par onglet : rang, identifiant, score, critères.
 */
import { readFileSync } from "node:fs";
import { classer, empreinteMethode, VERSION_METHODE, type Fiche, type Options } from "./score.ts";

const [fichier, rang = "0"] = process.argv.slice(2);
if (!fichier) {
  process.stderr.write("Usage : node src/rejouer.ts <fichier.json> [rang du cas]\n");
  process.exit(1);
}
const lu = JSON.parse(readFileSync(fichier, "utf8")) as { cas?: { options: Options; fiches: Fiche[] }[]; options?: Options; fiches?: Fiche[] };
const cas = lu.cas ? lu.cas[Number(rang)] : (lu as { options: Options; fiches: Fiche[] });
if (!cas) {
  process.stderr.write(`Aucun cas au rang ${rang}.\n`);
  process.exit(1);
}
process.stdout.write(`Méthode ${VERSION_METHODE}, empreinte ${empreinteMethode()}\n`);
process.stdout.write(`Question : « ${cas.options.requete ?? ""} »\n`);
for (const [onglet, resultats] of Object.entries(classer(cas.fiches, cas.options))) {
  if (resultats.length === 0) continue;
  process.stdout.write(`\n${onglet}\n`);
  resultats.forEach((r, i) => {
    const criteres = r.criteres.map((c) => `${c.critere} ${c.poids.toFixed(4)}`).join(", ");
    process.stdout.write(`${String(i + 1).padStart(3)}  ${r.score.toFixed(4)}  ${r.idResultat}  (${criteres})\n`);
  });
}
