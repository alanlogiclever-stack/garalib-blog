#!/usr/bin/env node
/*
 * Bibliothèque d'images libres du blog Garalib (bibliotheque/ + catalogue.json).
 * Uniquement des images liées à la voiture, au garage et à l'entretien des véhicules,
 * trouvées par Openverse (api.openverse.org : Flickr, musées, rawpixel… ; Wikimedia exclu), sous licence
 * réutilisable commercialement et modifiable : CC0, domaine public, CC BY, CC BY-SA.
 *
 *   node scripts/images.mjs chercher "<requête en anglais>" [nombre]
 *       → candidats dans .candidats/ (recadrés 1200 × 630) + planche de vignettes à contrôler à l'œil
 *   node scripts/images.mjs collecter            → toutes les requêtes de THEMES (collecte en masse)
 *   node scripts/images.mjs ajouter <id> [<id>…] → copie les candidats retenus dans bibliotheque/ et les catalogue
 *   node scripts/images.mjs trouver <mot> [<mot>…] → images du catalogue correspondant aux mots, les moins utilisées d'abord
 *
 * Toujours regarder les planches avant d'ajouter : refuser toute personne reconnaissable, plaque
 * d'immatriculation lisible, logo ou marque en évidence, image floue, sans rapport ou choquante.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const RACINE = new URL("..", import.meta.url).pathname;
const CANDIDATS = join(RACINE, ".candidats");
const BIBLIOTHEQUE = join(RACINE, "bibliotheque");
const CATALOGUE = join(RACINE, "catalogue.json");
const LICENCES = { cc0: "CC0 1.0", pdm: "Domaine public", by: "CC BY", "by-sa": "CC BY-SA" };
// Étiquettes qui signalent des personnes : image écartée d'office
const PERSONNES = /^(person|people|man|men|woman|women|boy|girl|child|children|kid|portrait|face|adult|human|crowd|selfie|model|couple|smile|smiling)$/i;

// Thèmes de la collecte : requête Openverse (anglais) → mots-clés français du catalogue
export const THEMES = [
  ["car engine bay", "moteur", ["moteur", "entretien", "capot"]],
  ["engine oil change", "vidange", ["vidange", "huile", "moteur", "entretien"]],
  ["motor oil dipstick", "huile", ["huile", "niveau", "jauge", "vidange"]],
  ["oil filter car", "filtre", ["filtre", "huile", "vidange", "entretien"]],
  ["auto repair shop", "garage", ["garage", "atelier", "réparation"]],
  ["car workshop lift", "pont", ["garage", "atelier", "pont élévateur", "réparation"]],
  ["mechanic tools wrench", "outils", ["outils", "clé", "garage", "réparation"]],
  ["socket wrench set", "cles", ["outils", "clé", "garage"]],
  ["brake disc car", "frein", ["frein", "disque", "sécurité"]],
  ["brake pads", "plaquettes", ["frein", "plaquettes", "sécurité"]],
  ["car tire tread", "pneu", ["pneu", "usure", "sécurité"]],
  ["tire change wheel", "roue", ["pneu", "roue", "changement"]],
  ["winter tires snow", "pneu-hiver", ["pneu", "hiver", "neige", "montagne"]],
  ["car battery", "batterie", ["batterie", "panne", "démarrage", "électricité"]],
  ["spark plug", "bougie", ["bougie", "moteur", "allumage"]],
  ["timing belt engine", "courroie", ["courroie", "distribution", "moteur"]],
  ["car dashboard warning light", "voyant", ["voyant", "tableau de bord", "panne"]],
  ["car dashboard speedometer", "compteur", ["compteur", "kilométrage", "tableau de bord"]],
  ["car headlight", "phare", ["phare", "éclairage", "contrôle technique"]],
  ["windshield wiper", "essuie-glace", ["essuie-glace", "pare-brise", "visibilité"]],
  ["car air filter", "filtre-air", ["filtre", "air", "entretien"]],
  ["car exhaust pipe", "echappement", ["échappement", "pollution", "contrôle technique"]],
  ["shock absorber suspension car", "suspension", ["suspension", "amortisseur", "sécurité"]],
  ["car coolant radiator", "refroidissement", ["refroidissement", "radiateur", "liquide"]],
  ["car air conditioning", "climatisation", ["climatisation", "confort", "entretien"]],
  ["electric car charging", "electrique", ["voiture électrique", "recharge", "entretien"]],
  ["car jack", "cric", ["cric", "roue", "crevaison"]],
  ["car on road", "route", ["route", "trajet", "voyage"]],
  ["car interior steering wheel", "volant", ["volant", "habitacle", "conduite"]],
  ["vehicle inspection", "controle", ["contrôle technique", "inspection", "sécurité"]],
  ["car parked street", "voiture", ["voiture", "stationnement", "ville"]],
  ["car repair invoice", "facture", ["facture", "devis", "budget"]],
];

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const lire = (chemin, defaut) => (existsSync(chemin) ? JSON.parse(readFileSync(chemin, "utf8")) : defaut);
const catalogue = () => lire(CATALOGUE, { version: 1, images: [] });

const AGENT = "blog-image-curator/1.0";

async function openverse(requete, page = 1, licences = "cc0,pdm,by,by-sa") {
  const url = new URL("https://api.openverse.org/v1/images/");
  url.search = new URLSearchParams({ q: requete, license: licences, excluded_source: "wikimedia", mature: "false", page_size: "20", page: String(page) });
  const reponse = await fetch(url, { headers: { "User-Agent": AGENT } });
  if (!reponse.ok) throw new Error(`Openverse ${reponse.status} pour « ${requete} »`);
  return (await reponse.json()).results ?? [];
}

const sansPersonne = (r) => !(r.tags ?? []).some((t) => PERSONNES.test(t.name ?? ""));

async function chercher(requete, theme, motsCles, nombre = 12, licences) {
  mkdirSync(join(CANDIDATS, "images"), { recursive: true });
  const dejaVus = new Set(catalogue().images.map((i) => i.openverseId));
  const index = lire(join(CANDIDATS, "candidats.json"), {});
  const bruts = [...(await openverse(requete, 1, licences)), ...(await pause(1500), await openverse(requete, 2, licences))];
  const resultats = bruts.filter((r) => LICENCES[r.license] && sansPersonne(r) && !dejaVus.has(r.id) && !index[r.id]);
  const retenus = [];
  for (const r of resultats) {
    if (retenus.length >= nombre) break;
    try {
      const source = await fetch(r.url, { headers: { "User-Agent": AGENT } });
      if (!source.ok) continue;
      const tampon = Buffer.from(await source.arrayBuffer());
      const meta = await sharp(tampon).metadata();
      // 1 000 px de large au moins (Flickr fournit 1 024 px) ; format paysage pour le recadrage 1200 × 630
      if ((meta.width ?? 0) < 1000 || (meta.height ?? 0) < 520 || (meta.width ?? 0) < (meta.height ?? 0)) continue;
      const fichier = `${theme}-${r.id.slice(0, 8)}.webp`;
      await sharp(tampon).rotate().resize(1200, 630, { fit: "cover", position: sharp.strategy.attention }).webp({ quality: 78 }).toFile(join(CANDIDATS, "images", fichier));
      index[r.id] = {
        fichier,
        theme,
        motsCles,
        titre: r.title ?? "",
        auteur: r.creator ?? "Auteur inconnu",
        auteurUrl: r.creator_url ?? null,
        licence: `${LICENCES[r.license]}${r.license_version && !["cc0", "pdm"].includes(r.license) ? ` ${r.license_version}` : ""}`,
        licenceUrl: r.license_url,
        source: r.source ?? r.provider,
        sourceUrl: r.foreign_landing_url,
        openverseId: r.id,
      };
      retenus.push(r.id);
      await pause(300);
    } catch {
      // image injoignable ou illisible : ignorée
    }
  }
  writeFileSync(join(CANDIDATS, "candidats.json"), `${JSON.stringify(index, null, 2)}\n`);
  console.log(`« ${requete} » : ${retenus.length} candidat(s)`);
  return retenus;
}

// Planches de 20 vignettes numérotées, pour le contrôle à l'œil
async function planches() {
  const index = lire(join(CANDIDATS, "candidats.json"), {});
  const ids = Object.keys(index);
  const L = 300, H = 158, COL = 4, PAR = 20;
  const sorties = [];
  for (let p = 0; p * PAR < ids.length; p++) {
    const lot = ids.slice(p * PAR, (p + 1) * PAR);
    const lignes = Math.ceil(lot.length / COL);
    const calques = [];
    for (const [i, id] of lot.entries()) {
      const x = (i % COL) * L, y = Math.floor(i / COL) * (H + 22);
      calques.push({ input: await sharp(join(CANDIDATS, "images", index[id].fichier)).resize(L - 6, H).toBuffer(), left: x + 3, top: y });
      const libelle = `<svg width="${L}" height="22"><text x="4" y="16" font-family="Arial" font-size="13" fill="#000">${p * PAR + i + 1}. ${index[id].fichier.slice(0, 34)}</text></svg>`;
      calques.push({ input: Buffer.from(libelle), left: x, top: y + H });
    }
    const sortie = join(CANDIDATS, `planche-${String(p + 1).padStart(2, "0")}.png`);
    await sharp({ create: { width: L * COL, height: lignes * (H + 22), channels: 3, background: "#ffffff" } }).composite(calques).png().toFile(sortie);
    sorties.push(sortie);
  }
  console.log(`${ids.length} candidats, ${sorties.length} planche(s) dans .candidats/`);
}

function ajouter(cles) {
  const index = lire(join(CANDIDATS, "candidats.json"), {});
  const cat = catalogue();
  mkdirSync(BIBLIOTHEQUE, { recursive: true });
  const parFichier = Object.fromEntries(Object.entries(index).map(([id, c]) => [c.fichier, id]));
  let n = 0;
  for (const cle of cles) {
    const id = index[cle] ? cle : parFichier[cle] ?? parFichier[`${cle}.webp`];
    const c = id && index[id];
    if (!c) { console.error(`inconnu : ${cle}`); continue; }
    if (cat.images.some((i) => i.openverseId === id)) continue;
    copyFileSync(join(CANDIDATS, "images", c.fichier), join(BIBLIOTHEQUE, c.fichier));
    cat.images.push({ ...c, ajouteLe: new Date().toISOString().slice(0, 10) });
    n++;
  }
  cat.images.sort((a, b) => a.fichier.localeCompare(b.fichier));
  writeFileSync(CATALOGUE, `${JSON.stringify(cat, null, 2)}\n`);
  console.log(`${n} image(s) ajoutée(s), ${cat.images.length} dans la bibliothèque`);
}

function trouver(mots) {
  const articles = readdirSync(join(RACINE, "articles")).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(join(RACINE, "articles", f), "utf8")));
  const utilisations = (fichier) => articles.filter((a) => a.image?.fichier === `bibliotheque/${fichier}`).length;
  const norm = (t) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const m = mots.map(norm);
  const resultats = catalogue()
    .images.map((i) => ({ i, score: m.filter((x) => [i.theme, ...i.motsCles].some((k) => norm(k).includes(x))).length, usage: utilisations(i.fichier) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.usage - b.usage);
  for (const r of resultats.slice(0, 15)) console.log(`${r.i.fichier}  (score ${r.score}, utilisée ${r.usage} fois) — ${r.i.titre}`);
  if (!resultats.length) console.log("Aucune image : chercher puis ajouter de nouveaux candidats.");
}

const [commande, ...args] = process.argv.slice(2);
if (commande === "chercher") {
  // node scripts/images.mjs chercher "<requête>" [nombre] [--theme devis] [--mots "devis,facture,garage"] [--sans-credit]
  // --sans-credit : CC0 et domaine public seulement (fonds des photos créées, qui ne portent aucun crédit)
  const sansCredit = args.includes("--sans-credit") && args.splice(args.indexOf("--sans-credit"), 1);
  const option = (nom) => { const i = args.indexOf(nom); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
  const theme = option("--theme");
  const mots = option("--mots");
  const [requete, nombre] = args;
  const nomTheme = (theme ?? requete).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24);
  await chercher(requete, nomTheme, mots ? mots.split(",").map((m) => m.trim()) : requete.split(/\s+/), Number(nombre) || 12, sansCredit ? "cc0,pdm" : undefined);
  await planches();
} else if (commande === "collecter") {
  for (const [requete, theme, motsCles] of THEMES) {
    try { await chercher(requete, theme, motsCles, Number(args[0]) || 10); } catch (e) { console.error(e.message); }
    await pause(4000); // limite de débit d'Openverse sans clé
  }
  await planches();
} else if (commande === "planches") {
  await planches();
} else if (commande === "ajouter") {
  ajouter(args);
} else if (commande === "trouver") {
  trouver(args);
} else {
  console.log("Commandes : chercher, collecter, planches, ajouter, trouver (voir l'en-tête du script)");
}
