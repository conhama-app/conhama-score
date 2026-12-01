/**
 * LE SCORE DES RÉSULTATS DE CONHAMA, TEL QUE LE MOTEUR LE CALCULE.
 *
 * Ce module est autonome : aucune dépendance, aucune donnée de personne, aucun accès au réseau.
 * Il rend, pour une question et une liste de fiches, exactement le classement que le site rend
 * (méthode publiée, version ci-dessous). Le jeu de cas de ce dépôt est produit par le moteur du
 * site ; les tests exigent le même ordre, au résultat près, et le même score, au dix-millième près.
 *
 * L'ordre du calcul, celui de la page Méthode :
 * 1. exclusions : une fiche en brouillard ou close n'est jamais classée ;
 * 2. filtres : territoire, secteur, compétence restreignent, ils ne remplacent pas la question ;
 * 3. écho : chaque concept de la question (une expression du vocabulaire publié, ou un mot)
 *    cherche un écho dans les textes de la fiche ; jusqu'à deux concepts, tous doivent en trouver
 *    un, au-delà la moitié au moins ;
 * 4. critères : chaque preuve que la question touche compte le poids publié de son critère, plus
 *    l'ajout de correspondance directe quand la question est dans la preuve elle-même ;
 * 5. preuve : l'ajout du niveau de preuve va au premier critère touché, et lui seul ; une
 *    collaboration confirmée par les deux parties ajoute aux références ;
 * 6. plafond : le score ne dépasse jamais 1 ;
 * 7. départage : à score égal, le nom qui porte la question d'abord, puis une clé neutre
 *    fmix32(fnv1a64(version | question normalisée | identifiant)).
 *
 * Licence : EUPL 1.2 (fichier LICENCE).
 */

import { createHash } from "node:crypto";
import vocabulaire from "./vocabulaire.json" with { type: "json" };

export const VERSION_METHODE = "RN1-2026.11-v1.1";
export const VERSION_VOCABULAIRE: string = vocabulaire.version;
export const GROUPES_SYNONYMES: readonly (readonly string[])[] = vocabulaire.groupes;

export const CRITERES = [
  "competences",
  "secteur",
  "localisation",
  "capacite",
  "experience",
  "disponibilite",
  "technologie",
  "references",
  "compatibilite",
] as const;
export type Critere = (typeof CRITERES)[number];

/** Les neuf poids publiés. Ils somment à 1. */
export const POIDS: Readonly<Record<Critere, number>> = {
  competences: 0.18,
  secteur: 0.12,
  localisation: 0.14,
  capacite: 0.11,
  experience: 0.08,
  disponibilite: 0.09,
  technologie: 0.11,
  references: 0.09,
  compatibilite: 0.08,
};

export const NIVEAUX_PREUVE = ["declare", "source_publique", "atteste_tiers", "utilise_documente"] as const;
export type NiveauPreuve = (typeof NIVEAUX_PREUVE)[number];

export const AJOUT_PREUVE: Readonly<Record<NiveauPreuve, number>> = {
  declare: 0.01,
  source_publique: 0.03,
  atteste_tiers: 0.05,
  utilise_documente: 0.06,
};
export const AJOUT_CORRESPONDANCE_DIRECTE = 0.04;
export const AJOUT_COLLABORATION_CONFIRMEE = 0.05;
export const PLAFOND = 1;

export const ONGLETS = ["acteurs", "technologies", "projets", "recherche", "financements", "tendances", "besoins", "opportunites"] as const;

export interface Texte {
  readonly fr: string;
  readonly en: string;
}

export interface Preuve {
  readonly critere: Critere;
  readonly motsClesDeclencheurs: readonly string[];
  readonly valeurObservee: Texte;
  readonly actifParDefaut?: boolean;
}

/** Une fiche telle que le moteur la lit : rien d'autre n'entre dans le score. */
export interface Fiche {
  readonly idResultat: string;
  readonly onglet: string;
  readonly libelle: Texte;
  readonly resume: Texte;
  readonly identifiantOfficiel: string;
  readonly identifiantsSecondaires?: readonly string[];
  readonly commune: string;
  readonly departement: string;
  readonly codeSecteurRg13: string;
  readonly codesCompetencesRg13: readonly string[];
  readonly niveauPreuveRg2: NiveauPreuve;
  readonly preuvesCriteres: readonly Preuve[];
  readonly modeBrouillardRm3?: boolean;
  readonly estClotureOuExpire?: boolean;
}

export interface Options {
  readonly requete?: string;
  readonly departementFiltre?: string | null;
  readonly codeSecteurFiltre?: string | null;
  readonly codeCompetenceFiltre?: string | null;
  /** Les collaborations confirmées par les deux parties, par SIREN (faits publics). */
  readonly collaborationsConfirmees?: Readonly<Record<string, number>>;
}

export interface Contribution {
  readonly critere: Critere;
  readonly poids: number;
}

export interface Resultat {
  readonly idResultat: string;
  readonly onglet: string;
  readonly score: number;
  readonly criteres: readonly Contribution[];
}

/* ------------------------------------------------------------------
   La lecture des textes
   ------------------------------------------------------------------ */

const HORS_ASCII = /[^\u0000-\u007f]/;

export function normaliserTexte(texte: string): string {
  const minuscules = texte.toLowerCase();
  const sansAccent = HORS_ASCII.test(minuscules) ? minuscules.normalize("NFD").replace(/\p{Diacritic}/gu, "") : minuscules;
  return sansAccent.replace(/[^a-z0-9:._-]+/g, " ").trim();
}

const MOTS_OUTILS = new Set(
  (
    "de du des la le les un une et en au aux a d l nos vos notre votre nous vous pour par sur dans avec " +
    "sans ou est qui que quoi comment ce cet cette ces se sa son ses leur leurs mon ma mes ton ta tes " +
    "the of and in to for on with our your a an " +
    "ademe insee sirene " +
    "je on il elle ils cherche cherchons chercher trouver trouve quel quels quelle quelles sont peut " +
    "faire fait y il-y-a se-passe-t-il passe passe-t-il qu est-ce existe existent what where who how find looking " +
    "ile france ile-de-france idf francilien francilienne franciliens franciliennes " +
    "acteur acteurs organisation organisations structure structures partenaire partenaires " +
    "projet projets actor actors partner partners project projects"
  ).split(" "),
);

const SUJET_INVERSE = /-(?:t-)?(?:il|elle|on|ils|elles|ce|je|tu|nous|vous)$/;

export function termesPorteurs(requete: string): readonly string[] {
  return normaliserTexte(requete)
    .split(" ")
    .map((t) => (MOTS_OUTILS.has(t) ? t : t.replace(SUJET_INVERSE, "")))
    .filter((t) => (t.length >= 2 || /^\d+$/.test(t)) && !MOTS_OUTILS.has(t));
}

export function echosRequis(nombreDeConcepts: number): number {
  return nombreDeConcepts <= 2 ? nombreDeConcepts : Math.ceil(nombreDeConcepts / 2);
}

export function commenceUnMot(texte: string, terme: string): boolean {
  let i = texte.indexOf(terme);
  while (i !== -1) {
    if (i === 0 || " :._-".includes(texte[i - 1]!)) return true;
    i = texte.indexOf(terme, i + 1);
  }
  return false;
}

function motEntier(texte: string, mot: string): boolean {
  let i = texte.indexOf(mot);
  while (i !== -1) {
    const avant = i === 0 || " :._-".includes(texte[i - 1]!);
    const fin = i + mot.length;
    const apres = fin === texte.length || " :._-".includes(texte[fin]!);
    if (avant && apres) return true;
    i = texte.indexOf(mot, i + 1);
  }
  return false;
}

export interface Concept {
  readonly origine: string;
  readonly formeOrigine: readonly string[];
  readonly synonymes: readonly { readonly libelle: string; readonly mots: readonly string[] }[];
}

interface EntreeVocabulaire {
  readonly groupe: number;
  readonly mots: readonly string[];
  readonly libelle: string;
}

let index: { parCle: Map<string, EntreeVocabulaire>; groupes: EntreeVocabulaire[][]; longueurMax: number } | null = null;

function vocabulaireIndexe() {
  if (index !== null) return index;
  const parCle = new Map<string, EntreeVocabulaire>();
  const groupes: EntreeVocabulaire[][] = [];
  let longueurMax = 1;
  GROUPES_SYNONYMES.forEach((groupe, rang) => {
    const entrees: EntreeVocabulaire[] = [];
    for (const libelle of groupe) {
      const mots = termesPorteurs(libelle);
      if (mots.length === 0) continue;
      const entree = { groupe: rang, mots, libelle };
      entrees.push(entree);
      parCle.set(mots.join(" "), entree);
      longueurMax = Math.max(longueurMax, mots.length);
    }
    groupes.push(entrees);
  });
  index = { parCle, groupes, longueurMax };
  return index;
}

/** Les concepts d'une question : les expressions du vocabulaire d'abord, la plus longue en premier. */
export function concepts(requete: string): readonly Concept[] {
  const termes = termesPorteurs(requete);
  const { parCle, groupes, longueurMax } = vocabulaireIndexe();
  const sortie: Concept[] = [];
  for (let i = 0; i < termes.length; ) {
    let trouve: EntreeVocabulaire | null = null;
    let longueur = 1;
    for (let n = Math.min(longueurMax, termes.length - i); n >= 1 && trouve === null; n -= 1) {
      const entree = parCle.get(termes.slice(i, i + n).join(" "));
      if (entree) {
        trouve = entree;
        longueur = n;
      }
    }
    const formeOrigine = termes.slice(i, i + longueur);
    sortie.push({
      origine: trouve?.libelle ?? formeOrigine.join(" "),
      formeOrigine,
      synonymes: trouve === null ? [] : groupes[trouve.groupe]!.filter((e) => e !== trouve).map((e) => ({ libelle: e.libelle, mots: e.mots })),
    });
    i += longueur;
  }
  return sortie;
}

/** Le singulier d'un mot de la question (« batteries », « panneaux », « eaux »), lu en mot entier. */
export function singulier(mot: string): string | null {
  if (mot.length < 4 || /\d/.test(mot)) return null;
  if (mot.endsWith("x") || (mot.endsWith("s") && !mot.endsWith("ss"))) return mot.slice(0, -1);
  return null;
}

function motTrouve(texte: string, mot: string): boolean {
  if (commenceUnMot(texte, mot)) return true;
  const s = singulier(mot);
  return s !== null && motEntier(texte, s);
}

function formeTrouvee(texte: string, mots: readonly string[], duVocabulaire: boolean): boolean {
  return mots.every((mot) => (duVocabulaire && mot.length <= 3 ? motEntier(texte, mot) : motTrouve(texte, mot)));
}

/** L'écho d'un concept : null s'il n'y en a aucun, "" si la forme de la question répond, sinon le synonyme. */
export function echoDuConcept(texte: string, concept: Concept): string | null {
  if (formeTrouvee(texte, concept.formeOrigine, concept.synonymes.length > 0)) return "";
  for (const synonyme of concept.synonymes) if (formeTrouvee(texte, synonyme.mots, true)) return synonyme.libelle;
  return null;
}

function textesDe(fiche: Fiche): { global: string; preuves: string[]; nom: string } {
  const global =
    `${fiche.libelle.fr} ${fiche.libelle.en} ${fiche.resume.fr} ${fiche.resume.en} ` +
    `${fiche.commune} ${fiche.departement} ${fiche.identifiantOfficiel} ${(fiche.identifiantsSecondaires ?? []).join(" ")} ` +
    `${fiche.codeSecteurRg13} ${fiche.codesCompetencesRg13.join(" ")}`;
  return {
    global: normaliserTexte(global),
    preuves: fiche.preuvesCriteres.map((p) => normaliserTexte(`${p.valeurObservee.fr} ${p.valeurObservee.en} ${p.motsClesDeclencheurs.join(" ")}`)),
    nom: normaliserTexte(`${fiche.libelle.fr} ${fiche.libelle.en}`),
  };
}

const arrondi = (x: number): number => Number(x.toFixed(4));

/* ------------------------------------------------------------------
   Le score d'une fiche
   ------------------------------------------------------------------ */

/** Le résultat d'une fiche pour une question, ou null quand elle n'y répond pas. */
export function evaluer(fiche: Fiche, options: Options = {}): Resultat | null {
  if (fiche.modeBrouillardRm3 || fiche.estClotureOuExpire) return null;
  const { requete = "", departementFiltre = null, codeSecteurFiltre = null, codeCompetenceFiltre = null } = options;
  if (departementFiltre && fiche.departement !== departementFiltre) return null;
  if (codeSecteurFiltre && fiche.codeSecteurRg13 !== codeSecteurFiltre) return null;
  if (codeCompetenceFiltre && !fiche.codesCompetencesRg13.includes(codeCompetenceFiltre)) return null;
  const lus = concepts(requete);
  if (requete.trim() !== "" && lus.length === 0) return null;
  const textes = lus.length > 0 ? textesDe(fiche) : null;

  if (textes !== null) {
    let echos = 0;
    for (const concept of lus) {
      let trouve = false;
      for (let k = -1; k < textes.preuves.length && !trouve; k += 1) {
        if (echoDuConcept(k === -1 ? textes.global : textes.preuves[k]!, concept) !== null) trouve = true;
      }
      if (trouve) echos += 1;
    }
    if (echos < echosRequis(lus.length)) return null;
  }

  const contributions: Contribution[] = [];
  const touches: number[] = [];
  fiche.preuvesCriteres.forEach((preuve, rang) => {
    let declenche = false;
    let ajout = 0;
    if (textes === null) {
      declenche = preuve.actifParDefaut ?? true;
    } else {
      const dansLaPreuve = lus.some((c) => echoDuConcept(textes.preuves[rang]!, c) !== null);
      if (dansLaPreuve || lus.some((c) => echoDuConcept(textes.global, c) !== null)) {
        declenche = true;
        if (dansLaPreuve) ajout = AJOUT_CORRESPONDANCE_DIRECTE;
      }
    }
    if (departementFiltre && preuve.critere === "localisation") {
      declenche = true;
      ajout = Math.max(ajout, AJOUT_CORRESPONDANCE_DIRECTE);
    }
    if (codeSecteurFiltre && preuve.critere === "secteur") {
      declenche = true;
      ajout = Math.max(ajout, AJOUT_CORRESPONDANCE_DIRECTE);
    }
    if (codeCompetenceFiltre && preuve.critere === "competences") {
      declenche = true;
      ajout = Math.max(ajout, AJOUT_CORRESPONDANCE_DIRECTE);
    }
    if (declenche) {
      if (ajout > 0) touches.push(contributions.length);
      contributions.push({ critere: preuve.critere, poids: arrondi(POIDS[preuve.critere] + ajout) });
    }
  });
  if (contributions.length === 0) return null;

  // Le nom qui porte toute la question est une correspondance directe, au critère de capacité ou au premier.
  if (textes !== null && lus.every((c) => echoDuConcept(textes.nom, c) !== null)) {
    const i = Math.max(0, contributions.findIndex((c) => c.critere === "capacite"));
    contributions[i] = { ...contributions[i]!, poids: arrondi(contributions[i]!.poids + AJOUT_CORRESPONDANCE_DIRECTE) };
    if (!touches.includes(i)) touches.push(i);
  }

  // La preuve s'ajoute au premier critère touché, et à lui seul ; la collaboration confirmée aux références.
  if (touches.length > 0) {
    const ajouter = (i: number, x: number) => {
      contributions[i] = { ...contributions[i]!, poids: arrondi(contributions[i]!.poids + x) };
    };
    ajouter(touches[0]!, AJOUT_PREUVE[fiche.niveauPreuveRg2]);
    const siren = /^SIREN:(\d{9})$/.exec(fiche.identifiantOfficiel)?.[1];
    if (siren && (options.collaborationsConfirmees?.[siren] ?? 0) > 0) {
      const references = contributions.findIndex((c) => c.critere === "references");
      ajouter(references === -1 ? touches[0]! : references, AJOUT_COLLABORATION_CONFIRMEE);
    }
  }

  const somme = contributions.reduce((s, c) => s + c.poids, 0);
  return { idResultat: fiche.idResultat, onglet: fiche.onglet, score: arrondi(Math.min(PLAFOND, somme)), criteres: contributions };
}

/* ------------------------------------------------------------------
   Le départage neutre (RQ0)
   ------------------------------------------------------------------ */

const encodeur = new TextEncoder();

export function fnv1a64(texte: string): { haut: number; bas: number } {
  let h0 = 0x2325;
  let h1 = 0x8422;
  let h2 = 0x9ce4;
  let h3 = 0xcbf2;
  for (const octet of encodeur.encode(texte)) {
    h0 ^= octet;
    const r0 = h0 * 0x1b3;
    const r1 = h1 * 0x1b3 + (r0 >>> 16);
    const r2 = h2 * 0x1b3 + h0 * 0x100 + Math.floor(r1 / 0x10000);
    const r3 = h3 * 0x1b3 + h1 * 0x100 + Math.floor(r2 / 0x10000);
    h0 = r0 & 0xffff;
    h1 = r1 & 0xffff;
    h2 = r2 & 0xffff;
    h3 = r3 & 0xffff;
  }
  return { haut: h3 * 0x10000 + h2, bas: h1 * 0x10000 + h0 };
}

export function fmix32(h: number): number {
  let x = h >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x85ebca6b) >>> 0;
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}

export function cleDepartage(requeteNormalisee: string, idResultat: string): { melange: number; haut: number; bas: number } {
  const e = fnv1a64(`${VERSION_METHODE}|${requeteNormalisee}|${idResultat}`);
  return { ...e, melange: fmix32((e.haut ^ fmix32(e.bas)) >>> 0) };
}

/* ------------------------------------------------------------------
   Le classement
   ------------------------------------------------------------------ */

/** Le classement d'une question sur des fiches, par onglet, dans l'ordre des onglets du site. */
export function classer(fiches: readonly Fiche[], options: Options = {}): Readonly<Record<string, readonly Resultat[]>> {
  const parOnglet = new Map<string, Resultat[]>();
  for (const fiche of fiches) {
    const r = evaluer(fiche, options);
    if (r === null) continue;
    const liste = parOnglet.get(fiche.onglet) ?? [];
    liste.push(r);
    parOnglet.set(fiche.onglet, liste);
  }
  const requete = options.requete ?? "";
  const lus = concepts(requete);
  const normalisee = normaliserTexte(requete);
  const nomDe = new Map(fiches.map((f) => [f.idResultat, normaliserTexte(`${f.libelle.fr} ${f.libelle.en}`)]));
  const sortie: Record<string, readonly Resultat[]> = {};
  for (const onglet of ONGLETS) {
    const liste = parOnglet.get(onglet) ?? [];
    sortie[onglet] = liste
      .map((r) => ({
        r,
        echo: lus.length === 0 ? 0 : lus.filter((c) => echoDuConcept(nomDe.get(r.idResultat)!, c) !== null).length,
        cle: cleDepartage(normalisee, r.idResultat),
      }))
      .sort(
        (a, b) =>
          b.r.score - a.r.score || b.echo - a.echo || a.cle.melange - b.cle.melange || a.cle.haut - b.cle.haut || a.cle.bas - b.cle.bas,
      )
      .map((x) => x.r);
  }
  return sortie;
}

/* ------------------------------------------------------------------
   L'empreinte de la méthode
   ------------------------------------------------------------------ */

const quatre = (x: number) => x.toFixed(4);
const sha256 = (texte: string) => createHash("sha256").update(texte, "utf8").digest("hex");

/** La chaîne canonique de la méthode, telle que la page Méthode la publie. */
export function chaineCanonique(): string {
  const criteres = [...CRITERES].sort((a, b) => a.localeCompare(b)).map((c) => `${c}:${quatre(POIDS[c])}`).join("|");
  const preuve = [...NIVEAUX_PREUVE].sort().map((n) => `${n}:${quatre(AJOUT_PREUVE[n])}`).join("|");
  const vocab = sha256(GROUPES_SYNONYMES.map((g) => g.join(",")).join("|"));
  return [
    `version=${VERSION_METHODE.replace(/^RN1-/, "")}`,
    `criteres=${criteres}`,
    `preuve=${preuve}`,
    "preuve-au-critere-touche=oui",
    `collaboration-confirmee=${quatre(AJOUT_COLLABORATION_CONFIRMEE)}`,
    `correspondance-directe=${quatre(AJOUT_CORRESPONDANCE_DIRECTE)}`,
    `plafond=${quatre(PLAFOND)}`,
    "departage=fmix32(fnv1a64(version|question-normalisee|identifiant))",
    `vocabulaire=${VERSION_VOCABULAIRE}:${vocab}`,
  ].join(";");
}

/** L'empreinte SHA-256 de la chaîne canonique : celle que la page Méthode affiche. */
export function empreinteMethode(): string {
  return sha256(chaineCanonique());
}
