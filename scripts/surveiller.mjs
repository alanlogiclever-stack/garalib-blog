#!/usr/bin/env node
/*
 * Messages WhatsApp du blog Garalib (GitHub Actions, via Green-API).
 * Calendrier : rédaction le mardi et le vendredi (10:00), publication le lundi et le jeudi (08:00), heure de Paris.
 *
 *   --rapport      (push de rapports/dernier-passage.json) : contrôle en échec → message KO, aussitôt
 *   --publication  (lundi et jeudi, 08:00)  : article publié → message OK ; aucun article → message KO
 *   --redaction    (mardi et vendredi, 13:00) : aucun rapport du rédacteur aujourd'hui → message KO
 *   --essai        : message d'essai
 *
 * Secrets GitHub : GREENAPI_INSTANCE (idInstance), GREENAPI_JETON (apiTokenInstance),
 * WHATSAPP_TELEPHONE (ex. 33612345678) et, si la console Green-API en indique une, GREENAPI_URL (apiUrl).
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const RACINE = new URL("..", import.meta.url).pathname;
const SITE = process.env.ADRESSE_SITE || "https://garalib.fr";
const HISTORIQUE = "https://claude.ai/code/routines/trig_01X6EJNCp1vU7ZfJkHsCumc4";
const lire = (f) => (existsSync(join(RACINE, f)) ? JSON.parse(readFileSync(join(RACINE, f), "utf8")) : null);
const paris = (d, options) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", ...options }).format(d);
const jourIso = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(d);
const heure = (d) => Number(paris(d, { hour: "2-digit", hourCycle: "h23" }));
const jourLisible = (d) => paris(d, { weekday: "long", day: "numeric", month: "long" });

// Envoi par Green-API (WhatsApp relié par QR code)
async function envoyer(texte) {
  const instance = process.env.GREENAPI_INSTANCE;
  const jeton = process.env.GREENAPI_JETON;
  const telephone = (process.env.WHATSAPP_TELEPHONE ?? "").replace(/\D/g, "");
  const base = (process.env.GREENAPI_URL || "https://api.green-api.com").replace(/\/$/, "");
  if (!instance || !jeton || !telephone) {
    console.error("Message non envoyé : secrets GREENAPI_INSTANCE, GREENAPI_JETON et WHATSAPP_TELEPHONE requis.\n" + texte);
    process.exit(1);
  }
  const reponse = await fetch(`${base}/waInstance${instance}/sendMessage/${jeton}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chatId: `${telephone}@c.us`, message: texte }),
  });
  if (!reponse.ok) throw new Error(`Envoi WhatsApp refusé par Green-API : ${reponse.status} ${await reponse.text()}`);
  console.log("Message WhatsApp envoyé :\n" + texte);
}

const maintenant = new Date();
const aujourdhui = jourIso(maintenant);
const rapport = lire("rapports/dernier-passage.json");
const mode = ["--essai", "--rapport", "--publication", "--redaction"].find((m) => process.argv.includes(m));
// Les tâches programmées tournent à deux heures UTC (hiver / été) : on ne garde que la bonne heure de Paris
const heureAttendue = (h) => process.argv.includes("--maintenant") || heure(maintenant) === h;

if (mode === "--essai") {
  await envoyer("✅ Blog Garalib : les messages WhatsApp fonctionnent.");
} else if (mode === "--rapport") {
  // Résultat du contrôle, dès la fin de la rédaction : seul un échec donne lieu à un message
  if (rapport?.statut === "echec" && rapport.date === aujourdhui) {
    const erreurs = (rapport.erreurs ?? []).slice(0, 6).map((e) => `• ${e}`);
    await envoyer(
      [
        `❌ Blog Garalib : contrôle KO, article non publié (${jourLisible(maintenant)}).`,
        rapport.sujet ? `Sujet : ${rapport.sujet}` : null,
        `Raison : ${rapport.raison ?? "non précisée"}`,
        ...(erreurs.length ? ["Erreurs du contrôle :", ...erreurs] : []),
        `Historique : ${HISTORIQUE}`,
      ]
        .filter(Boolean)
        .join("\n"),
    );
  } else console.log(`Rapport « ${rapport?.statut} » du ${rapport?.date} : pas de message.`);
} else if (mode === "--publication") {
  if (!heureAttendue(8)) process.exit(0);
  // Calendrier lundi / jeudi en place à partir du jeudi 10 décembre 2026
  if (aujourdhui < "2026-12-10") process.exit(0);
  const index = lire("index.json") ?? { articles: [] };
  const publies = index.articles.filter((a) => jourIso(new Date(a.publieLe)) === aujourdhui);
  if (!publies.length) {
    const raison =
      rapport?.statut === "echec" ? `Dernier contrôle en échec (${rapport.date}) : ${rapport.raison}` : "Aucun article n'a été programmé pour aujourd'hui.";
    await envoyer(`❌ Blog Garalib : aucun article publié aujourd'hui (${jourLisible(maintenant)}).\n${raison}\nHistorique : ${HISTORIQUE}`);
  } else {
    for (const a of publies) {
      const url = `${SITE}/blog/${a.slug}`;
      const enLigne = await fetch(url, { redirect: "follow" }).then((r) => r.ok, () => false);
      await envoyer(
        `✅ Blog Garalib : article publié aujourd'hui (${jourLisible(maintenant)}).\n« ${a.titre} »\n` +
          (enLigne ? url : `${url}\n(le blog n'est pas encore en ligne sur ${SITE} : l'article y apparaîtra dès sa mise en ligne)`),
      );
    }
  }
} else if (mode === "--redaction") {
  if (!heureAttendue(13)) process.exit(0);
  if (rapport?.date !== aujourdhui)
    await envoyer(
      `❌ Blog Garalib : le rédacteur n'a laissé aucun rapport aujourd'hui (${jourLisible(maintenant)}) : la rédaction n'a sans doute pas eu lieu.\nHistorique : ${HISTORIQUE}`,
    );
  else console.log(`Rapport du jour présent (${rapport.statut}).`);
} else {
  console.log("Mode : --essai, --rapport, --publication ou --redaction");
}
