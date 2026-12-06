#!/usr/bin/env node
/*
 * Surveillance du rédacteur (GitHub Actions, lundi et jeudi en fin de matinée) :
 * vérifie qu'un article est programmé pour le prochain créneau (mardi ou vendredi) et, sinon,
 * envoie une alerte WhatsApp avec la raison laissée par le rédacteur dans rapports/dernier-passage.json.
 *   node scripts/surveiller.mjs            → vérifie et alerte si besoin
 *   node scripts/surveiller.mjs --essai    → envoie un message d'essai
 * Secrets GitHub : GREENAPI_INSTANCE (idInstance), GREENAPI_JETON (apiTokenInstance),
 * WHATSAPP_TELEPHONE (ex. 33612345678) et, si la console Green-API en indique une, GREENAPI_URL (apiUrl).
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const RACINE = new URL("..", import.meta.url).pathname;
const lire = (f) => (existsSync(join(RACINE, f)) ? JSON.parse(readFileSync(join(RACINE, f), "utf8")) : null);
// Jour (AAAA-MM-JJ) et jour de la semaine à Paris
const jourParis = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(d);
const jourSemaine = (d) => new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Paris", weekday: "short" }).format(d);

// Envoi par Green-API (WhatsApp relié par QR code) : POST {url}/waInstance{instance}/sendMessage/{jeton}
async function envoyer(texte) {
  const instance = process.env.GREENAPI_INSTANCE;
  const jeton = process.env.GREENAPI_JETON;
  const telephone = (process.env.WHATSAPP_TELEPHONE ?? "").replace(/\D/g, ""); // ex. 33612345678
  const base = (process.env.GREENAPI_URL || "https://api.green-api.com").replace(/\/$/, "");
  if (!instance || !jeton || !telephone) {
    console.error("Alerte non envoyée : secrets GREENAPI_INSTANCE, GREENAPI_JETON et WHATSAPP_TELEPHONE requis.\n" + texte);
    process.exit(1);
  }
  const reponse = await fetch(`${base}/waInstance${instance}/sendMessage/${jeton}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chatId: `${telephone}@c.us`, message: texte }),
  });
  if (!reponse.ok) throw new Error(`Envoi WhatsApp refusé par Green-API : ${reponse.status} ${await reponse.text()}`);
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
