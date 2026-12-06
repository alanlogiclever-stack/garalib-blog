#!/usr/bin/env node
/*
 * Vérifie tous les articles du blog Garalib, puis régénère index.json.
 *   node scripts/verifier.mjs           → vérifie et écrit index.json
 *   node scripts/verifier.mjs --controle → vérifie seulement (échoue si index.json n'est pas à jour)
 * Sans dépendance : Node 20 ou plus.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const RACINE = new URL("..", import.meta.url).pathname;
const MOTS_MIN = 900;
const MOTS_MAX = 1200;
const CATEGORIES = ["Entretien", "Pannes et voyants", "Devis et factures", "Contrôle technique", "Pneus et freins", "Budget", "Réglementation", "Pour les garages"];
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(Z|[+-]\d{2}:\d{2})$/;
const IMAGE = /^(bibliotheque\/)?[a-z0-9-]+\.(svg|webp|jpg|png)$/;
const CATALOGUE = existsSync(join(RACINE, "catalogue.json")) ? JSON.parse(readFileSync(join(RACINE, "catalogue.json"), "utf8")).images : [];

const erreurs = [];
const erreur = (slug, message) => erreurs.push(`${slug} : ${message}`);
const texte = (v) => typeof v === "string" && v.trim().length > 0;
const listeDeTextes = (v) => Array.isArray(v) && v.length > 0 && v.every(texte);

// Mots comptés : résumé, sections, « À retenir » et FAQ (pas le titre ni les sources)
export function compterMots(a) {
  const morceaux = [a.resume, ...a.sections.flatMap((s) => [s.titre, ...s.paragraphes, ...(s.liste ?? [])]), ...a.aRetenir, ...a.faq.flatMap((f) => [f.q, f.r])];
  return morceaux.join(" ").split(/\s+/).filter((m) => /[\p{L}\p{N}]/u.test(m)).length;
}

function verifier(fichier) {
  const slugFichier = fichier.replace(/\.json$/, "");
  let a;
  try {
    a = JSON.parse(readFileSync(join(RACINE, "articles", fichier), "utf8"));
  } catch (e) {
    erreur(slugFichier, `JSON invalide (${e.message})`);
    return null;
  }
  const n = erreurs.length;
  if (a.slug !== slugFichier || !SLUG.test(a.slug)) erreur(slugFichier, "slug absent, invalide ou différent du nom du fichier");
  if (!texte(a.titre) || a.titre.length > 60) erreur(slugFichier, "titre obligatoire, 60 caractères au plus");
  if (!texte(a.description) || a.description.length > 160) erreur(slugFichier, "description obligatoire, 160 caractères au plus");
  if (!CATEGORIES.includes(a.categorie)) erreur(slugFichier, `catégorie inconnue (au choix : ${CATEGORIES.join(", ")})`);
  if (!texte(a.motCle)) erreur(slugFichier, "motCle obligatoire (la recherche visée)");
  if (!DATE.test(a.publieLe ?? "") || Number.isNaN(Date.parse(a.publieLe))) erreur(slugFichier, "publieLe : date et heure ISO avec fuseau, ex. 2026-12-08T08:00:00+01:00");
  if (a.misAJourLe !== undefined && (!DATE.test(a.misAJourLe) || Date.parse(a.misAJourLe) < Date.parse(a.publieLe))) erreur(slugFichier, "misAJourLe invalide ou antérieur à publieLe");
  if (!texte(a.resume) || a.resume.length < 120) erreur(slugFichier, "résumé obligatoire (réponse directe, 2 ou 3 phrases)");
  if (!Array.isArray(a.sections) || a.sections.length < 4) erreur(slugFichier, "4 sections au moins");
  else a.sections.forEach((s, i) => {
    if (!texte(s.titre) || !listeDeTextes(s.paragraphes) || (s.liste !== undefined && !listeDeTextes(s.liste))) erreur(slugFichier, `section ${i + 1} invalide`);
  });
  if (!listeDeTextes(a.aRetenir) || a.aRetenir.length < 3) erreur(slugFichier, "« À retenir » : 3 points au moins");
  if (!Array.isArray(a.faq) || a.faq.length < 2 || !a.faq.every((f) => texte(f.q) && texte(f.r))) erreur(slugFichier, "FAQ : 2 questions au moins");
  if (!Array.isArray(a.sources) || !a.sources.every((s) => texte(s.titre) && /^https:\/\//.test(s.url ?? ""))) erreur(slugFichier, "sources : liste de { titre, url en https }");
  const img = a.image ?? {};
  const cheminImage = (img.fichier ?? "").startsWith("bibliotheque/") ? join(RACINE, img.fichier) : join(RACINE, "images", img.fichier ?? "-");
  if (!IMAGE.test(img.fichier ?? "") || !existsSync(cheminImage)) erreur(slugFichier, "image.fichier introuvable : « bibliotheque/<fichier> » (photo du catalogue) ou fichier du dossier images/");
  if ((img.fichier ?? "").startsWith("bibliotheque/") && !CATALOGUE.some((i) => `bibliotheque/${i.fichier}` === img.fichier)) erreur(slugFichier, "photo absente de catalogue.json");
  if (img.type === "photo" && !(img.fichier ?? "").startsWith("bibliotheque/")) erreur(slugFichier, "une photo doit venir de la bibliothèque (crédit et licence connus)");
  if (!texte(img.alt) || img.alt.length > 180) erreur(slugFichier, "image.alt obligatoire, 180 caractères au plus");
  if (!["illustration", "photo"].includes(img.type)) erreur(slugFichier, "image.type : illustration ou photo");
  if (erreurs.length > n) return null;

  const mots = compterMots(a);
  if (mots < MOTS_MIN || mots > MOTS_MAX) erreur(a.slug, `${mots} mots : il en faut entre ${MOTS_MIN} et ${MOTS_MAX}`);
  return { ...a, mots };
}

const articles = readdirSync(join(RACINE, "articles")).filter((f) => f.endsWith(".json")).sort().map(verifier).filter(Boolean);
const titres = new Map();
for (const a of articles) {
  const cle = a.titre.toLowerCase();
  if (titres.has(cle)) erreur(a.slug, `même titre que ${titres.get(cle)}`);
  titres.set(cle, a.slug);
}

if (erreurs.length) {
  console.error(`❌ ${erreurs.length} erreur(s) :\n- ${erreurs.join("\n- ")}`);
  process.exit(1);
}

// Crédit des photos de la bibliothèque (obligatoire pour CC BY et CC BY-SA), repris du catalogue
function avecCredit(image) {
  const photo = CATALOGUE.find((i) => `bibliotheque/${i.fichier}` === image.fichier);
  if (!photo) return image;
  const { auteur, auteurUrl, licence, licenceUrl, source, sourceUrl, modification } = photo;
  return { ...image, credit: { auteur, ...(auteurUrl ? { auteurUrl } : {}), licence, licenceUrl, source, sourceUrl, ...(modification ? { modification } : {}) } };
}

// Index lu par le site : du plus récent au plus ancien, articles programmés compris (le site masque ceux à venir)
const index = {
  version: 1,
  articles: articles
    .sort((x, y) => Date.parse(y.publieLe) - Date.parse(x.publieLe))
    .map(({ slug, titre, description, categorie, publieLe, misAJourLe, image, mots }) => ({ slug, titre, description, categorie, publieLe, ...(misAJourLe ? { misAJourLe } : {}), image: avecCredit(image), tempsLecture: Math.max(1, Math.round(mots / 220)) })),
};
const contenu = `${JSON.stringify(index, null, 2)}\n`;
const chemin = join(RACINE, "index.json");
if (process.argv.includes("--controle")) {
  if (!existsSync(chemin) || readFileSync(chemin, "utf8") !== contenu) {
    console.error("❌ index.json n'est pas à jour : lancez node scripts/verifier.mjs");
    process.exit(1);
  }
} else {
  writeFileSync(chemin, contenu);
}
for (const a of articles) console.log(`✓ ${a.slug} (${a.mots} mots, ${a.publieLe})`);
console.log(`✅ ${articles.length} article(s) valides`);
