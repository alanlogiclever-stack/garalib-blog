#!/usr/bin/env node
/*
 * Photos de devis créées par Garalib : un devis FICTIF (« Garage de l'exemple », sans marque ni donnée
 * personnelle, adresse en 00000) posé sur une photo de la bibliothèque.
 * Règle : une photo créée n'affiche AUCUN crédit, donc le fond est obligatoirement en CC0 ou dans le domaine
 * public (jamais CC BY ni CC BY-SA, qui imposent un crédit). Le résultat va dans images/ et dans creations.json
 * (fond d'origine noté pour la traçabilité, jamais affiché).
 *   node scripts/montage-devis.mjs
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const RACINE = new URL("..", import.meta.url).pathname;
const CATALOGUE = join(RACINE, "catalogue.json");
const CREATIONS = join(RACINE, "creations.json");

const DEVIS = [
  {
    numero: "2026-0142",
    vehicule: "Citadine essence · 84 500 km",
    lignes: [
      ["Vidange huile moteur 5W30", "4,5 L", "9,80", "44,10"],
      ["Filtre à huile", "1", "12,50", "12,50"],
      ["Plaquettes de frein avant", "1 jeu", "48,00", "48,00"],
      ["Main-d’œuvre", "1,5 h", "62,00", "93,00"],
    ],
    totaux: ["197,60", "39,52", "237,12"],
  },
  {
    numero: "2026-0187",
    vehicule: "Break diesel · 132 000 km",
    lignes: [
      ["Kit courroie de distribution", "1", "189,00", "189,00"],
      ["Pompe à eau", "1", "64,00", "64,00"],
      ["Liquide de refroidissement", "5 L", "6,20", "31,00"],
      ["Main-d’œuvre", "4 h", "62,00", "248,00"],
    ],
    totaux: ["532,00", "106,40", "638,40"],
  },
];

const echapper = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");

// Feuille de devis (SVG), 420 × 594 (proportions A4)
function feuille(d) {
  const L = 420, H = 594, x0 = 30;
  const lignes = d.lignes
    .map(([des, q, pu, tot], i) => {
      const y = 262 + i * 30;
      return `<text x="${x0}" y="${y}" class="t">${echapper(des)}</text><text x="250" y="${y}" class="t" text-anchor="end">${q}</text><text x="320" y="${y}" class="t" text-anchor="end">${pu}</text><text x="${L - x0}" y="${y}" class="t" text-anchor="end">${tot}</text><line x1="${x0}" y1="${y + 10}" x2="${L - x0}" y2="${y + 10}" stroke="#E2E8F0"/>`;
    })
    .join("");
  const yT = 262 + d.lignes.length * 30 + 24;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${L}" height="${H}">
  <style>.t{font:13px Arial, Helvetica, sans-serif;fill:#1E293B}.p{font:11px Arial, Helvetica, sans-serif;fill:#64748B}.g{font:bold 13px Arial, Helvetica, sans-serif;fill:#0F172A}</style>
  <rect width="${L}" height="${H}" fill="#FBFBF8"/>
  <text x="${x0}" y="58" style="font:bold 30px Arial, Helvetica, sans-serif;fill:#0F172A;letter-spacing:2px">DEVIS</text>
  <text x="${L - x0}" y="44" class="t" text-anchor="end">N° ${d.numero}</text>
  <text x="${L - x0}" y="62" class="p" text-anchor="end">Valable 1 mois</text>
  <text x="${x0}" y="96" class="g">Garage de l’exemple</text>
  <text x="${x0}" y="114" class="p">12 rue des Ateliers · 00000 Ville</text>
  <rect x="${x0}" y="138" width="${L - 2 * x0}" height="52" rx="4" fill="#F1F5F9"/>
  <text x="${x0 + 12}" y="160" class="p">Véhicule</text>
  <text x="${x0 + 12}" y="179" class="t">${echapper(d.vehicule)}</text>
  <text x="${x0}" y="228" class="p">Désignation</text><text x="250" y="228" class="p" text-anchor="end">Qté</text><text x="320" y="228" class="p" text-anchor="end">P.U. HT</text><text x="${L - x0}" y="228" class="p" text-anchor="end">Total HT</text>
  <line x1="${x0}" y1="238" x2="${L - x0}" y2="238" stroke="#94A3B8" stroke-width="1.5"/>
  ${lignes}
  <text x="300" y="${yT}" class="t" text-anchor="end">Total HT</text><text x="${L - x0}" y="${yT}" class="t" text-anchor="end">${d.totaux[0]} €</text>
  <text x="300" y="${yT + 22}" class="t" text-anchor="end">TVA 20 %</text><text x="${L - x0}" y="${yT + 22}" class="t" text-anchor="end">${d.totaux[1]} €</text>
  <rect x="200" y="${yT + 34}" width="${L - x0 - 200}" height="30" rx="4" fill="#E6F4F1"/>
  <text x="300" y="${yT + 54}" class="g" text-anchor="end">Total TTC</text><text x="${L - x0 - 8}" y="${yT + 54}" class="g" text-anchor="end">${d.totaux[2]} €</text>
  <text x="${x0}" y="${H - 70}" class="p">Bon pour accord, date et signature :</text>
  <line x1="${x0}" y1="${H - 36}" x2="220" y2="${H - 36}" stroke="#CBD5E1"/>
</svg>`;
}

// fond (photo CC0 ou domaine public de la bibliothèque), devis, nom du fichier créé, angle, texte alternatif
const MONTAGES = [
  ["atelier-8c648401.webp", 0, "devis-vidange", -4, "Gros plan sur un devis de garage : vidange, filtre à huile, plaquettes de frein, main-d’œuvre et total TTC."],
  ["atelier-8c648401.webp", 1, "devis-courroie", 3, "Gros plan sur un devis de garage pour un kit de courroie de distribution, une pompe à eau et la main-d’œuvre."],
];
const SANS_CREDIT = ["CC0 1.0", "Domaine public"];

// Lumière douce en haut à gauche et vignettage, pour un rendu de photo
const LUMIERE = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><defs><radialGradient id="v" cx="35%" cy="30%" r="85%"><stop offset="0%" stop-color="#fff8e7" stop-opacity="0.12"/><stop offset="60%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity="0.45"/></radialGradient></defs><rect width="1200" height="630" fill="url(#v)"/></svg>`);

const catalogue = JSON.parse(readFileSync(CATALOGUE, "utf8"));
const creations = existsSync(CREATIONS) ? JSON.parse(readFileSync(CREATIONS, "utf8")) : { version: 1, images: [] };
for (const [fond, numDevis, nom, angle, alt] of MONTAGES) {
  const source = catalogue.images.find((img) => img.fichier === fond);
  if (!source || !SANS_CREDIT.includes(source.licence)) throw new Error(`${fond} : fond absent ou soumis à crédit (${source?.licence}) : CC0 ou domaine public uniquement`);
  // Gros plan : feuille de 700 px de large, cadrée de l'en-tête au total TTC
  const papierEntier = await sharp(Buffer.from(feuille(DEVIS[numDevis]))).resize({ width: 700 }).rotate(angle, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  const { width: le } = await sharp(papierEntier).metadata();
  const papier = await sharp(papierEntier).extract({ left: 0, top: 40, width: le, height: 760 }).png().toBuffer();
  const ombre = await sharp(papier).ensureAlpha().linear([0, 0, 0, 0.6], [0, 0, 0, 0]).blur(22).png().toBuffer();
  const [px, py] = [240, -20];
  const fichier = `${nom}.webp`;
  const fondTraite = await sharp(join(RACINE, "bibliotheque", fond)).blur(6).modulate({ brightness: 0.7 }).toBuffer();
  // Le papier déborde du cadre : on compose sur une toile agrandie, puis on recadre en 1200 × 630
  const marge = 200;
  const toile = await sharp({ create: { width: 1200 + 2 * marge, height: 630 + 2 * marge, channels: 3, background: "#222" } })
    .composite([
      { input: fondTraite, left: marge, top: marge },
      { input: ombre, left: marge + px + 30, top: marge + py + 30 },
      { input: papier, left: marge + px, top: marge + py },
    ])
    .png()
    .toBuffer();
  // Recadrage dans un second temps : sharp recadre avant de superposer dans une même chaîne
  const cadre = await sharp(toile).extract({ left: marge, top: marge, width: 1200, height: 630 }).png().toBuffer();
  await sharp(cadre).composite([{ input: LUMIERE, left: 0, top: 0 }]).webp({ quality: 85 }).toFile(join(RACINE, "images", fichier));
  const entree = { fichier, alt, devis: DEVIS[numDevis].numero, fond: { fichier: fond, licence: source.licence, sourceUrl: source.sourceUrl }, creeLe: new Date().toISOString().slice(0, 10) };
  creations.images = creations.images.filter((img) => img.fichier !== fichier).concat(entree);
  console.log(`✓ images/${fichier} (fond ${fond}, ${source.licence})`);
}
creations.images.sort((a, b) => a.fichier.localeCompare(b.fichier));
writeFileSync(CREATIONS, `${JSON.stringify(creations, null, 2)}\n`);
