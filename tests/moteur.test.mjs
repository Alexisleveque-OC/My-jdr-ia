// Tests du moteur (sans dépendance) : node --test
// Le moteur vit dans index.html : on extrait le dernier <script> et on
// l'évalue sans le DOM, en arrêtant avant la partie interface.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const source = scripts.at(-1).split("8. INTERFACE")[0].replace(/\/\*\s*=+\s*$/, "");
const M = new Function("window", "crypto",
  `${source}; return { Etat, Des, MJ, Campagnes, VALOMBRE, COULEURS, TITANS, CAMPAGNES_INTEGREES, CLASSES_GENERIQUES, STYLES, Noms, DEJA_JOUE, activer: (c) => { CAMPAGNE = c; } };`)({}, webcrypto);
const { Etat, Des, MJ, Campagnes, VALOMBRE, COULEURS, TITANS, CAMPAGNES_INTEGREES, CLASSES_GENERIQUES, STYLES } = M;

const partie = (heros, campagne = VALOMBRE, pub = "epique") => Etat.creer({ campagne, public: pub, heros });

test("création : caractéristiques = classe + peuple, or commun", () => {
  const e = partie([{ nom: "Tobin", peuple: "Durhaïm", archetype: "Lame" }, { nom: "Léa", peuple: "Sylvaën", archetype: "Lumen" }]);
  assert.equal(e.heros[0].caracs.Force, 3);          // Lame 2 + Durhaïm 1
  assert.equal(e.heros[1].caracs.Esprit, 4);         // Lumen 3 + Sylvaën 1
  assert.equal(e.or, 12 + 14);
  assert.equal(e.heros[1].ressources_max.Lueur, 3);
});

test("l'or ne devient jamais négatif : l'achat est refusé", () => {
  const e = partie([{ nom: "A", peuple: "Marchois", archetype: "Rôdeur" }]);
  const r = Etat.appliquer(e, { or: -999 }, "h1");
  assert.equal(r.etat.or, e.or);
  assert.equal(r.refus.length, 1);
});

test("PV bornés entre 0 et le maximum", () => {
  const e = partie([{ nom: "A", peuple: "Marchois", archetype: "Rôdeur" }]);
  assert.equal(Etat.appliquer(e, { pv: -500 }, "h1").etat.heros[0].pv, 0);
  assert.equal(Etat.appliquer(e, { pv: 500 }, "h1").etat.heros[0].pv, e.heros[0].pv_max);
});

test("le sac refuse ce qui dépasse sa capacité", () => {
  const e = partie([{ nom: "A", peuple: "Korvide", archetype: "Lumen" }]);
  const r = Etat.appliquer(e, { ajouter_sac: [{ nom: "Enclume", qte: 1, poids: 10 }, { nom: "Plume", poids: 0 }] }, "h1");
  assert.ok(!r.etat.heros[0].sac.objets.some((o) => o.nom === "Enclume"));
  assert.ok(r.etat.heros[0].sac.objets.some((o) => o.nom === "Plume"));
  assert.match(r.refus[0], /Sac/);
});

test("deux héros : changements individuels par nom, XP de groupe pour chacun", () => {
  const e = partie([{ nom: "Tobin", peuple: "Marchois", archetype: "Lame" }, { nom: "Léa", peuple: "Korvide", archetype: "Rôdeur" }]);
  const r = Etat.appliquer(e, { xp: 2, heros: { "léa": { pv: -3 } } }, "h1");
  assert.equal(r.etat.heros[1].pv, e.heros[1].pv - 3);
  assert.equal(r.etat.heros[0].pv, e.heros[0].pv);
  assert.deepEqual(r.etat.heros.map((h) => h.xp), [2, 2]);
});

test("progression : voie au niveau 3, talents débloqués, +1 carac aux niveaux pairs", () => {
  let e = partie([{ nom: "A", peuple: "Cendrin", archetype: "Rôdeur" }]);
  e = Etat.appliquer(e, { xp: 6 }, "h1").etat;
  e = Etat.appliquer(e, { xp: 6 }, "h1").etat;
  const h = e.heros[0];
  assert.equal(h.niveau, 3);
  assert.deepEqual(h.choix_en_attente.sort(), ["carac", "voie"]);
  const v = Etat.choisirVoie(e, "h1", "Ombre");
  assert.equal(v.etat.heros[0].voie, "Ombre");
  assert.equal(v.etat.heros[0].talents[0].nom, "Attaque sournoise");
  assert.equal(Etat.choisirVoie(v.etat, "h1", "Archer"), null);   // choix définitif
});

test("repos au camp : une ration par héros, sinon repos médiocre", () => {
  let e = partie([{ nom: "A", peuple: "Marchois", archetype: "Lame" }]);
  e = Etat.appliquer(e, { pv: -10, ressources: { Rations: -3 } }, "h1").etat;
  const r = Etat.appliquer(e, { repos: "camp" }, "h1");
  assert.equal(r.refus.length, 1);
  assert.ok(r.etat.heros[0].pv < r.etat.heros[0].pv_max);
});

test("PNJ limités à 4 : le moins récent sort", () => {
  let e = partie([{ nom: "A", peuple: "Marchois", archetype: "Lame" }]);
  for (const nom of ["P1", "P2", "P3", "P4", "P5"]) { e = Etat.appliquer(e, { pnj: [{ nom, ligne: "x" }] }, "h1").etat; e.tour++; }
  assert.equal(e.pnj.length, 4);
  assert.ok(!e.pnj.some((p) => p.nom === "P1"));
});

test("dés : le 20 naturel réussit toujours, le 1 naturel échoue toujours", () => {
  const h = partie([{ nom: "A", peuple: "Marchois", archetype: "Lame" }]).heros[0];
  assert.equal(Des.resoudre(h, { carac: "Esprit", raison: "r", dd: 40 }, 20).issue, "critique");
  assert.equal(Des.resoudre(h, { carac: "Force", raison: "r", dd: 2 }, 1).issue, "fumble");
  assert.equal(Des.resoudre(h, { carac: "Force", raison: "r", dd: 12 }, 10).issue, "reussite"); // 10 + 2
  for (let i = 0; i < 500; i++) { const d = Des.d20(); assert.ok(d >= 1 && d <= 20); }
});

test("réponse du MJ : JSON validé, carac normalisée, DD borné, texte libre rejeté", () => {
  const e = partie([{ nom: "Tobin", peuple: "Marchois", archetype: "Lame" }, { nom: "Léa", peuple: "Korvide", archetype: "Rôdeur" }]);
  const r = MJ.analyser('```json\n{"narration":"Tu avances.","jet_demande":{"heros":"Léa","carac":"agilite","raison":"sauter","dd":99}}\n```', e);
  assert.deepEqual(r.jet, { heros: "h2", carac: "Agilité", raison: "sauter", dd: 25, bonus: 0 });
  assert.equal(MJ.analyser("Le héros trouve 1000 pièces d'or !", e), null);
});

test("streaming : la narration est extraite d'un JSON incomplet", () => {
  assert.equal(MJ.extraireNarration('{"narration": "Il pleut.\\n\\nUn \\"cri\\"'), 'Il pleut.\n\nUn "cri"');
  assert.equal(MJ.extraireNarration("Thinking..."), null);
});

test("prompt : public famille et contexte limité aux 8 derniers échanges", () => {
  const e = partie([{ nom: "Zoé", peuple: "Renardin", archetype: "Barde" }], COULEURS, "famille");
  const journal = [];
  for (let i = 1; i <= 12; i++) journal.push({ n: 2 * i, role: "joueur", texte: `action ${i}` }, { n: 2 * i + 1, role: "mj", texte: `réponse ${i}` });
  const p = MJ.construirePrompt(e, journal, { role: "joueur", texte: "go" });
  assert.match(p, /PUBLIC FAMILLE/);
  assert.ok(!p.includes("action 4\n") && p.includes("action 5") && p.includes("action 12"));
});

test("univers généré : validé et complété", () => {
  const c = Campagnes.valider({ titre: "X", peuples: [{ nom: "Sirène", bonus: { force: 1, esprit: 1 } }], lieux: [] }, "famille");
  assert.equal(c.actes, undefined);
  assert.equal(c.menace.paliers.length, 5);
  assert.deepEqual(c.peuples[0].bonus, { Force: 1, Esprit: 1 });
  assert.equal(c.public, "famille");
});

test("univers intégrés : complets, jouables et sans secrets", () => {
  for (const c of CAMPAGNES_INTEGREES) {
    assert.equal(c.actes, undefined, `${c.id} : les actes sont générés en secret`);
    assert.equal(c.menace.paliers.length, 5, c.id);
    assert.ok(c.peuples.length >= 4 && c.lieux.length >= 5 && c.pnj_cles.length <= 4, c.id);
    assert.ok(!JSON.stringify({ ...c, idees_eventees: undefined }).match(/à révéler|en secret|révélation|boss final/i), `${c.id} contient un secret`);
    for (const p of c.peuples) assert.equal(Object.values(p.bonus).reduce((a, b) => a + b, 0), 2, `${c.id} ${p.nom}`);
    const e = partie([{ nom: "A", peuple: c.peuples[1].nom, archetype: "Rôdeur" }], c, c.public);
    assert.equal(e.lieu_actuel, c.lieux[0].nom);
    assert.match(MJ.construirePrompt(e, [], { role: "ouverture", texte: c.ouverture }), new RegExp(c.titre));
  }
  assert.equal(CAMPAGNES_INTEGREES[0], TITANS);
});

test("secrets : validés, envoyés au MJ, absents de la vue joueur", () => {
  assert.equal(Campagnes.validerSecrets({ verite: "x" }), null);          // incomplets : refusés
  const S = Campagnes.validerSecrets({
    actes: [{ titre: "Un", but: "SECRET-1" }, { titre: "Deux", but: "SECRET-2" }, { titre: "Trois", but: "SECRET-3" }],
    verite: "SECRET-V", antagoniste: { nom: "SECRET-A" }, boss: [{ acte: 3, nom: "SECRET-B", pv: 999 }]
  });
  assert.equal(S.boss[0].pv, 120);
  const e = partie([{ nom: "A", peuple: TITANS.peuples[0].nom, archetype: "Mage" }], TITANS);
  e.secrets = S;
  assert.equal(Etat.actes(e)[1].titre, "Deux");
  const prompt = MJ.construirePrompt(e, [], { role: "joueur", texte: "go" });
  for (const m of ["SECRET-1", "SECRET-V", "SECRET-A", "SECRET-B"]) assert.ok(prompt.includes(m), m);
  // L'état vu par le récap (et toute vue joueur) ne contient aucun secret.
  assert.ok(!JSON.stringify(MJ.etatPourMJ(e)).includes("SECRET-"));
  const r = Etat.appliquer(e, { acte: 2 }, "h1");
  assert.ok(r.effets.includes("Acte 2 : Deux"));
});

test("créer un monde : habillage des classes pour un style, mêmes règles", () => {
  const c = Campagnes.valider({
    titre: "Néon", styles: ["cyberpunk", "inconnu"], peuples: [{ nom: "Humain", bonus: { Force: 1, Esprit: 1 } }], lieux: [{ nom: "Bas-quartiers" }],
    habillage: {
      classes: [{ nom: "Mercenaire", equipement: { arme_principale: "Pistolet lourd" }, voies: [{ nom: "Cogneur", talents: [{ nom: "Surcharge", desc: "Dépense 1 Adrénaline : frappe plus fort." }] }, { nom: "Cogneur" }, {}] },
                { nom: "Mercenaire" }],                                  // doublon : noms d'origine gardés
      noms_ressources: { Rations: "Barres protéinées", Magie: "Batterie", Rage: "Adrénaline", Inconnu: "x" },
      usages_caracs: { Esprit: "pirater, analyser" }
    }
  }, "epique");
  assert.deepEqual(c.styles, ["cyberpunk"]);
  assert.equal(c.archetypes.length, CLASSES_GENERIQUES.length);
  assert.equal(c.archetypes[0].nom, CLASSES_GENERIQUES[0].nom);      // doublon de noms de classes → origine
  assert.equal(c.archetypes[0].voies[0].nom, CLASSES_GENERIQUES[0].voies[0].nom); // doublon de voies → origine
  assert.equal(c.archetypes[0].pv, CLASSES_GENERIQUES[0].pv);
  assert.equal(c.archetypes[0].equipement.arme_principale.nom, "Pistolet lourd");
  assert.equal(c.archetypes[0].equipement.arme_principale.note, CLASSES_GENERIQUES[0].equipement.arme_principale.note);
  assert.ok("Batterie" in c.archetypes[2].ressources && !("Magie" in c.archetypes[2].ressources));
  assert.ok(c.rechargeables.includes("Batterie") && c.rechargeables.includes("Adrénaline"));
  assert.ok(!("Inconnu" in c.noms_ressources));

  // Jouable : ressources rechargées au repos, rations renommées consommées au camp.
  M.activer(c);
  let e = Etat.creer({ campagne: c, public: "epique", heros: [{ nom: "Kei", peuple: "Humain", archetype: c.archetypes[2].nom }] });
  assert.equal(e.heros[0].ressources_max.Batterie, 3);
  e = Etat.appliquer(e, { ressources: { Batterie: -2 } }, "h1").etat;
  const r = Etat.appliquer(e, { repos: "camp" }, "h1");
  assert.equal(r.etat.heros[0].ressources.Batterie, 3);
  assert.equal(r.etat.heros[0].ressources["Barres protéinées"], e.heros[0].ressources["Barres protéinées"] - 1);
  assert.match(MJ.univers(), /pirater, analyser/);
  M.activer(TITANS);
});

test("styles : chaque style a un identifiant unique et une description", () => {
  assert.equal(new Set(STYLES.map((x) => x.id)).size, STYLES.length);
  for (const x of STYLES) assert.ok(x.nom && x.desc && typeof x.habiller === "boolean" && typeof x.famille === "boolean");
  assert.ok(STYLES.filter((x) => x.famille).length >= 6);
});

test("noms au hasard : ceux de l'univers d'abord, jamais un nom déjà joué", () => {
  const c = Campagnes.valider({ titre: "Test", peuples: [{ nom: "Gnome" }, { nom: "Elfe" }],
    noms: { Gnome: ["Bibi", "Zut", 42, ""], Inconnu: ["X"] } }, "epique");
  assert.deepEqual(c.noms, { Gnome: ["Bibi", "Zut"] });
  for (let i = 0; i < 20; i++) assert.ok(["Bibi", "Zut"].includes(M.Noms.generer(c, [], "Gnome")));
  assert.equal(M.Noms.generer(c, ["Bibi"], "Gnome"), "Zut");
  // Peuple sans liste → noms des autres peuples ; liste épuisée → sonorités du style.
  assert.ok(["Bibi", "Zut"].includes(M.Noms.generer(c, [], "Elfe")));
  const sansNoms = Campagnes.valider({ titre: "Néon", styles: ["cyberpunk"], peuples: [{ nom: "Humain" }] }, "epique");
  const interdits = new Set(M.DEJA_JOUE.noms);
  for (let i = 0; i < 50; i++) { const n = M.Noms.generer(sansNoms, ["Bibi"]); assert.ok(n.length >= 3 && !interdits.has(n)); }
  for (const camp of CAMPAGNES_INTEGREES) for (const p of camp.peuples) assert.ok(camp.noms[p.nom]?.length >= 6, camp.titre + " " + p.nom);
});
