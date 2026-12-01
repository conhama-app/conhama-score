import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { chaineCanonique, classer, empreinteMethode, POIDS, VERSION_METHODE, type Fiche, type Options } from "../src/score.ts";

/**
 * Le jeu de cas est produit par le moteur du site (scripts/score-public.mjs, dépôt principal) :
 * chaque cas donne une question, des fiches, et le classement que le site a rendu. Ce module doit
 * rendre le même ordre, au résultat près, et les mêmes scores, au dix-millième près.
 */
interface Cas {
  readonly options: Options;
  readonly fiches: readonly Fiche[];
  readonly attendu: Readonly<Record<string, readonly { idResultat: string; score: number }[]>>;
}

const jeu = JSON.parse(readFileSync(new URL("../jeu/cas.json", import.meta.url), "utf8")) as { version: string; cas: Cas[] };
const empreinte = JSON.parse(readFileSync(new URL("../jeu/empreinte.json", import.meta.url), "utf8")) as {
  version: string;
  chaineCanonique: string;
  empreinte: string;
};

test("les neuf poids somment à 1", () => {
  assert.equal(Number(Object.values(POIDS).reduce((s, p) => s + p, 0).toFixed(4)), 1);
});

test("la chaîne et l'empreinte de la méthode sont celles que la page Méthode publie", () => {
  assert.equal(`RN1-${empreinte.version}`, VERSION_METHODE);
  assert.equal(chaineCanonique(), empreinte.chaineCanonique);
  assert.equal(empreinteMethode(), empreinte.empreinte);
});

test("chaque cas du jeu rend le classement du site, ordre et scores", () => {
  assert.ok(jeu.cas.length >= 20);
  for (const [rang, cas] of jeu.cas.entries()) {
    const obtenu = classer(cas.fiches, cas.options);
    const resume = Object.fromEntries(
      Object.entries(obtenu)
        .filter(([, liste]) => liste.length > 0)
        .map(([onglet, liste]) => [onglet, liste.map((r) => ({ idResultat: r.idResultat, score: r.score }))]),
    );
    assert.deepEqual(resume, cas.attendu, `cas ${rang} : « ${cas.options.requete ?? ""} »`);
  }
});

test("une question rejouée rend exactement le même ordre", () => {
  const cas = jeu.cas[0]!;
  assert.deepEqual(classer(cas.fiches, cas.options), classer([...cas.fiches].reverse(), cas.options));
});
