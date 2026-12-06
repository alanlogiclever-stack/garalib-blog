#!/usr/bin/env node
/*
 * Surveillance du rédacteur (GitHub Actions, lundi et jeudi en fin de matinée) :
 * vérifie qu'un article est programmé pour le prochain créneau (mardi ou vendredi) et, sinon,
 * envoie une alerte WhatsApp avec la raison laissée par le rédacteur dans rapports/dernier-passage.json.
 *   node scripts/surveiller.mjs            → vérifie et alerte si besoin
 *   node scripts/surveiller.mjs --essai    → envoie un message d'essai
 * Secrets GitHub : WHATSAPP_TELEPHONE (ex. +33612345678) et WHATSAPP_CLE (clé CallMeBot).
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const RACINE = new URL("..", import.meta.url).pathname;
const lire = (f) => (existsSync(join(RACINE, f)) ? JSON.parse(readFileSync(join(RACINE, f), "utf8")) : null);
// Jour (AAAA-MM-JJ) et jour de la semaine à Paris
const jourParis = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(d);
const jourSemaine = (d) => new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Paris", weekday: "short" }).format(d);

async function envoyer(texte) {
  const telephone = process.env.WHATSAPP_TELEPHONE;
  const cle = process.env.WHATSAPP_CLE;
  if (!telephone || !cle) {
    console.error("Alerte non envoyée : secrets WHATSAPP_TELEPHONE et WHATSAPP_CLE absents.\n" + texte);
    process.exit(1);
  }
  const url = new URL("https://api.callmebot.com/whatsapp.php");
  url.search = new URLSearchParams({ phone: telephone, text: texte, apikey: cle }).toString();
  const reponse = await fetch(url);
  if (!reponse.ok) throw new Error(`Envoi WhatsApp refusé : ${reponse.status}`);
  console.log("Alerte WhatsApp envoyée.");
}

if (process.argv.includes("--essai")) {
  await envoyer("✅ Blog Garalib : les alertes WhatsApp fonctionnent.");
  process.exit(0);
}

// Prochain créneau : mardi après le lundi, vendredi après le jeudi (sinon, le prochain mardi ou vendredi)
const maintenant = new Date();
let creneau = null;
for (let i = 1; i <= 7 && !creneau; i++) {
  const d = new Date(maintenant.getTime() + i * 86400000);
  if (["Tue", "Fri"].includes(jourSemaine(d))) creneau = jourParis(d);
}
const index = lire("index.json") ?? { articles: [] };
const lisible = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", weekday: "long", day: "numeric", month: "long" }).format(new Date(`${creneau}T12:00:00Z`));
const programme = index.articles.find((a) => jourParis(new Date(a.publieLe)) === creneau);
if (programme) {
  console.log(`OK : « ${programme.titre} » est programmé le ${creneau}.`);
  process.exit(0);
}

const rapport = lire("rapports/dernier-passage.json");
const aujourdhui = jourParis(maintenant);
const raison =
  rapport && rapport.date === aujourdhui && rapport.statut === "echec"
    ? `Raison donnée par le rédacteur : ${rapport.raison}${rapport.sujet ? ` (sujet : ${rapport.sujet})` : ""}`
    : "Le rédacteur n'a laissé aucun compte rendu aujourd'hui : la tâche n'a sans doute pas tourné.";
await envoyer(
  `⚠️ Blog Garalib : aucun article programmé pour le ${lisible}.\n${raison}\nHistorique : https://claude.ai/code/routines/trig_01X6EJNCp1vU7ZfJkHsCumc4`,
);
