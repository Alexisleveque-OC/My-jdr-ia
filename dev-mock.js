/* =====================================================================
   dev-mock.js — faux `claude.use` pour développer hors de claude.ai.

   Chargé par index.html UNIQUEMENT si window.claude est absent et que
   la page tourne en local (file://, localhost). La version publiée
   n'en dépend pas.

   - "sample" : un MJ fictif qui répond au bon format JSON, en streaming
   - "db"     : une mini-db style Firestore stockée dans localStorage
   - "tts"    : la synthèse vocale du navigateur (ou un simple délai)

   Paramètres d'URL pour tester les cas limites :
     ?mock=nosample   sample indisponible (null)
     ?mock=nodb       db indisponible (null)
     ?mock=notts      tts indisponible (null)
     ?mock=ratelimit  le 2e appel au MJ renvoie rate_limited
     ?mock=denied     le MJ renvoie not_granted
     ?mock=badjson    une réponse sur trois est du JSON invalide
     ?mock=nosecrets  la génération des secrets renvoie un JSON inutilisable
     ?mock=slowdb     la db met 12 s à répondre (teste le délai)
     ?mock=faildb     les lectures db échouent
     ?mock=reset      vide la db locale au chargement
   ===================================================================== */
(function () {
  "use strict";
  const flags = new URLSearchParams(location.search).getAll("mock").join(",").split(",");
  const has = (f) => flags.includes(f);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const err = (code, message) => Object.assign(new Error(message || code), { code });
  const deepFreeze = (o) => { if (o && typeof o === "object") { Object.values(o).forEach(deepFreeze); Object.freeze(o); } return o; };

  /* ---------------- db (localStorage) ---------------- */
  const KEY = "jdr-mock-db";
  if (has("reset")) localStorage.removeItem(KEY);
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const save = (all) => localStorage.setItem(KEY, JSON.stringify(all));
  const segs = (p) => p.split("/").filter(Boolean);
  const listeners = new Set();
  const notify = () => listeners.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
  const latency = async () => {
    await wait(has("slowdb") ? 12000 : 40 + Math.random() * 80);
    if (has("faildb")) throw err("unavailable", "db mock : lecture impossible");
  };

  function snapDoc(path, data) {
    const s = segs(path);
    return {
      id: s[s.length - 1], ref: { path },
      exists: data !== undefined,
      data: () => (data === undefined ? undefined : deepFreeze(JSON.parse(JSON.stringify(data)))),
      metadata: { fromCache: false }
    };
  }
  function docRef(path) {
    if (segs(path).length % 2 !== 0) throw err("invalid_argument", `Chemin de document invalide : ${path}`);
    return {
      path, id: segs(path).at(-1),
      async get() { await latency(); return snapDoc(path, load()[path]); },
      async set(data) { await wait(30); const all = load(); all[path] = JSON.parse(JSON.stringify(data)); save(all); notify(); },
      async update(patch) { await wait(30); const all = load(); if (!(path in all)) throw err("not_found"); all[path] = { ...all[path], ...JSON.parse(JSON.stringify(patch)) }; save(all); notify(); },
      async delete() { await wait(20); const all = load(); delete all[path]; save(all); notify(); },
      onSnapshot(cb) { const fn = () => cb(snapDoc(path, load()[path])); listeners.add(fn); setTimeout(fn, 0); return () => listeners.delete(fn); }
    };
  }
  function query(path, filters = [], order = null, lim = null) {
    if (segs(path).length % 2 !== 1) throw err("invalid_argument", `Chemin de collection invalide : ${path}`);
    const run = () => {
      const all = load(), depth = segs(path).length + 1;
      let rows = Object.keys(all).filter((k) => k.startsWith(path + "/") && segs(k).length === depth).map((k) => ({ k, d: all[k] }));
      for (const [f, op, v] of filters) {
        rows = rows.filter(({ d }) => {
          const x = d[f];
          return op === "==" ? x === v : op === "<" ? x < v : op === "<=" ? x <= v : op === ">" ? x > v : op === ">=" ? x >= v : op === "!=" ? x !== v : true;
        });
      }
      if (order) rows.sort((a, b) => (a.d[order.f] > b.d[order.f] ? 1 : a.d[order.f] < b.d[order.f] ? -1 : 0) * (order.dir === "desc" ? -1 : 1));
      if (lim != null) rows = rows.slice(0, lim);
      const docs = rows.map(({ k, d }) => snapDoc(k, d));
      return { docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false }, forEach: (fn) => docs.forEach(fn) };
    };
    return {
      where: (f, op, v) => query(path, [...filters, [f, op, v]], order, lim),
      orderBy: (f, dir = "asc") => query(path, filters, { f, dir }, lim),
      limit: (n) => query(path, filters, order, n),
      doc: (id) => docRef(`${path}/${id}`),
      async get() { await latency(); return run(); },
      onSnapshot(cb) { const fn = () => cb(run()); listeners.add(fn); setTimeout(fn, 0); return () => listeners.delete(fn); }
    };
  }
  const db = Object.freeze({ doc: docRef, collection: (p) => query(p) });

  /* ---------------- sample (MJ fictif) ---------------- */
  let calls = 0;
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const SCENES = [
    "Le pont de cordes tangue d'un coup : sous vos pieds, la peau du Titan vient de frissonner. Dans la brume, quelque chose grimpe le long des haubans.\n\nTrois silhouettes aux veines noires surgissent sur le tablier, les yeux vides, la bouche ouverte sur un râle.",
    "L'auberge sent la résine et le pain chaud. La patronne, une femme massive aux bras couverts de tatouages de cordier, essuie un gobelet sans te quitter des yeux.\n\n« Trois pièces la nuit, payées d'avance. Et si tu entends gratter à la porte, tu n'ouvres pas. »",
    "Le sentier grimpe entre des écailles grandes comme des maisons, tièdes sous la main, qui se soulèvent lentement au rythme du souffle du géant.\n\nPlus haut, une arche d'os blanchi barre le chemin. Des signes y sont gravés, à moitié rongés par une mousse noire.",
    "Le Fiévreux s'effondre, ses veines noires pâlissent. Sous ses haillons, quelque chose brille : une bourse de cuir et une fiole de sève ambrée.\n\nAu loin, un cor répond au silence. Un autre groupe approche."
  ];
  const SUGG = [["Examiner les signes", "Toucher l'écaille", "Reculer prudemment"], ["Payer la chambre", "Questionner la patronne", "Partir dans la nuit"], ["Fouiller les corps", "Se cacher", "Courir vers la tour"]];

  function mockMJ(prompt) {
    const isJet = /RÉSULTAT DU JET/.test(prompt.split("MAINTENANT —").pop() || "");
    const famille = /PUBLIC FAMILLE/.test(prompt);
    const noms = [...prompt.matchAll(/"nom":"([^"]+)","peuple"/g)].map((m) => m[1]);
    const heros = noms.length > 1 ? pick(noms) : noms[0] || "Héros";
    let narration = pick(SCENES);
    if (famille) narration = "Une petite Grisouille boudeuse flotte au-dessus du pré et aspire le rose des fleurs avec une paille.\n\n« C'est à moi ! » grogne-t-elle, en gonflant ses joues de nuage.";
    if (noms.length > 1) narration = narration.replace(/^/, `${noms.join(" et ")}, `);
    const r = Math.random();
    const out = { narration, jet_demande: null, changements_etat: {}, resume_mis_a_jour: null, suggestions: pick(SUGG) };
    if (!isJet && r < 0.45) {
      out.jet_demande = { carac: pick(["Force", "Agilité", "Esprit", "Présence", "Endurance"]), raison: pick(["repérer le danger", "forcer la porte", "esquiver le coup", "convaincre la garde"]), dd: pick([10, 12, 13, 15]), bonus: 0 };
      if (noms.length > 1) out.jet_demande.heros = heros;
      out.narration = out.narration.split("\n\n")[0];
    } else if (isJet) {
      const ch = out.changements_etat;
      ch.xp = 1;
      if (Math.random() < 0.5) { if (noms.length > 1) ch.heros = { [heros]: { pv: -3 } }; else ch.pv = -3; }
      if (Math.random() < 0.4) ch.or = 7;
      if (Math.random() < 0.3) {
        const loot = [{ nom: "Fiole de sève", qte: 1, poids: 0, note: "soigne un peu" }];
        if (noms.length > 1) ch.heros = { ...(ch.heros || {}), [heros]: { ...((ch.heros || {})[heros] || {}), ajouter_sac: loot } };
        else ch.ajouter_sac = loot;
      }
      if (Math.random() < 0.35) ch.combat = Math.random() < 0.5 ? { ennemis: [{ nom: "Fiévreux", pv: 4, pv_max: 8 }, { nom: "Fiévreux", pv: 8, pv_max: 8 }] } : null;
      if (Math.random() < 0.15) ch.menace = 1;
      if (Math.random() < 0.2) ch.pnj = [{ nom: "Mira Corde-Rouge", ligne: "capitaine brumelière au foulard écarlate, rire énorme", attitude: "allié" }];
      if (Math.random() < 0.2) ch.objectif_actuel = "Rejoindre la Citadelle des Veilleurs.";
      out.resume_mis_a_jour = "(MJ fictif) À Port-Échine, le Titan a frissonné ; les héros ont affronté leurs premiers Fiévreux.";
    }
    return out;
  }

  async function stream(full, opts) {
    const signal = opts && opts.signal;
    if (opts && opts.onText) opts.onText({ text: "Thinking...", delta: "" });
    await wait(500);
    let i = 0;
    while (i < full.length) {
      if (signal && signal.aborted) throw err("aborted", "aborted");
      const step = 6 + Math.floor(Math.random() * 14);
      i = Math.min(full.length, i + step);
      if (opts && opts.onText) opts.onText({ text: full.slice(0, i), delta: full.slice(i - step, i) });
      await wait(22);
    }
  }

  async function sample(input, opts = {}) {
    calls++;
    if (has("denied")) throw err("not_granted", "Accès refusé (mock)");
    if (has("ratelimit") && calls === 2) throw err("rate_limited", "Trop de requêtes (mock)");
    const prompt = typeof input === "string" ? input : input.map((m) => m.content).join("\n");
    if (/exactement 3 lignes/.test(prompt)) {
      const t = "Tu es à Port-Échine, après avoir repoussé les premiers Fiévreux sur le pont des cordiers.\nTon objectif : rejoindre la Citadelle des Veilleurs.\nLa Fièvre gagne : le Titan frissonne de plus en plus souvent.";
      await stream(t, opts);
      return { text: t, truncated: false };
    }
    let text = JSON.stringify(mockMJ(prompt));
    if (has("badjson") && calls % 3 === 0) text = text.slice(0, Math.floor(text.length * 0.6));
    await stream(text, opts);
    return { text, truncated: false };
  }
  sample.json = async function (input, opts = {}) {
    calls++;
    if (has("denied")) throw err("not_granted");
    await wait(1200);
    const prompt = typeof input === "string" ? input : input.map((m) => m.content).join("\n");
    if (/SECRETS|en secret, l'intrigue/.test(prompt)) {
      if (has("nosecrets")) return { rien: true };
      // Secrets fictifs, marqués pour vérifier qu'ils ne s'affichent jamais.
      return {
        actes: [{ titre: "Premiers signes", but: "SECRET-MOCK acte 1" }, { titre: "Le voyage", but: "SECRET-MOCK acte 2" }, { titre: "L'ultime nuit", but: "SECRET-MOCK acte 3" }],
        verite: "SECRET-MOCK vérité", antagoniste: { nom: "SECRET-MOCK Antagoniste", apparence: "x", motivation: "x", secret: "x" },
        revelations: [{ acte: 2, revelation: "SECRET-MOCK révélation", indices: ["SECRET-MOCK indice"] }],
        boss: [{ acte: 3, nom: "SECRET-MOCK Boss", description: "x", pv: 50 }],
        pnj_caches: [{ nom: "SECRET-MOCK PNJ", ligne: "x", role: "x" }], lieux_caches: [{ nom: "SECRET-MOCK Lieu", ligne: "x" }],
        fil_personnel: "SECRET-MOCK fil", fin: "SECRET-MOCK fin"
      };
    }
    if (/Adapte les classes/.test(prompt)) {
      return {
        classes: [
          { nom: "Soldat", ligne: "Vétéran blindé des guerres orbitales.", equipement: { arme_principale: "Fusil à plasma", arme_secondaire: "Bouclier cinétique", armure: "Armure de combat" }, sac: ["Câble"],
            voies: [{ nom: "Berserker", ligne: "Stimulants de combat.", talents: [{ nom: "Surcharge", desc: "Dépense 1 Adrénaline : frappe plus fort tout un combat." }] }, { nom: "Gardien", ligne: "Protège l'équipage." }, { nom: "Tacticien", ligne: "Manœuvres précises." }] },
          { nom: "Éclaireur", ligne: "Pilote et pisteur." }, { nom: "Technomancien", ligne: "Pirate les machines et l'esprit." }, { nom: "Négociateur", ligne: "Voix et charisme." }
        ],
        noms_ressources: { "Rations": "Rations lyophilisées", "Potions de soin": "Médikits", "Magie": "Énergie psi", "Rage": "Adrénaline", "Flèches": "Cellules" },
        usages_caracs: { "Esprit": "pirater, analyser, pouvoirs psi" }
      };
    }
    return {
      titre: "Les Brumes de l'Archipel", sous_titre: "(univers fictif du mock)", monnaie: "perles",
      cadre: "Un archipel de mille îles flottantes reliées par des ponts de corde et des baleines volantes.\n\nDepuis peu, une brume violette avale les îles une à une.",
      ton: "Aventure maritime merveilleuse.", histoire: ["Les îles se sont détachées de la mer.", "Les Gardiens des Vents ont disparu."],
      factions: [{ nom: "Les Cartographes", ligne: "savants qui dessinent les îles avant qu'elles ne bougent." }],
      noms: { "Pêcheur des nuages": ["Corin Filet-Haut", "Maïa Nuée", "Oskar Vent-d'Est"], "Tritonnet": ["Bulle", "Écaillon", "Marée-Douce"] },
      peuples: [{ nom: "Pêcheur des nuages", ligne: "humain qui pêche dans le ciel", trait: "ne craint pas le vide", bonus: { Agilité: 1, Endurance: 1 } },
                { nom: "Tritonnet", ligne: "petit peuple aquatique", trait: "respire sous l'eau", bonus: { Esprit: 1, Présence: 1 } }],
      quete_principale: "Dissiper la brume violette.", actes: [{ titre: "La brume", but: "Comprendre." }, { titre: "Les vents", but: "Retrouver les Gardiens." }, { titre: "L'œil", but: "Affronter le cœur de la brume." }],
      menace: { nom: "Brume", paliers: ["1", "2", "3", "4", "5"] },
      pnj_cles: [{ nom: "Capitaine Ourse", ligne: "vieille capitaine de baleine volante" }],
      lieux: [{ nom: "Port-Nuage", ligne: "port principal, auberge du Hamac" }, { nom: "L'Île-Phare", ligne: "phare éteint" }],
      bestiaire: ["Crabes-brume (PV 5)"], economie: "Nuit 2 perles.", objectif_initial: "Rejoindre le phare.", ouverture: "Le hamac tangue, la brume arrive."
    };
  };
  sample.limits = async () => ({ images: false, webSearch: false });

  /* ---------------- tts ---------------- */
  let stateCb = () => {};
  const tts = Object.freeze({
    async speak(text) {
      const t = Array.isArray(text) ? text.map((l) => l.text).join("\n") : String(text);
      if (t.length > 2000) throw err("too_long");
      stateCb({ state: "speaking" });
      if ("speechSynthesis" in window) {
        await new Promise((res) => {
          const u = new SpeechSynthesisUtterance(t); u.lang = "fr-FR";
          u.onend = u.onerror = res; speechSynthesis.cancel(); speechSynthesis.speak(u);
          setTimeout(res, Math.min(60000, t.length * 70));
        });
      } else await wait(1500);
      stateCb({ state: "idle", reason: "completed" });
    },
    stop() { if ("speechSynthesis" in window) speechSynthesis.cancel(); stateCb({ state: "idle", reason: "viewer_stopped" }); },
    onState(cb) { stateCb = cb; return () => { stateCb = () => {}; }; }
  });

  const caps = {
    sample: has("nosample") ? null : sample,
    db: has("nodb") ? null : db,
    tts: has("notts") ? null : tts
  };
  window.claude = Object.freeze({
    use: async (name) => { await wait(150); return caps[name] ?? null; }
  });
  console.info("[dev-mock] claude.use simulé :", Object.keys(caps).filter((k) => caps[k]).join(", "), flags.filter(Boolean).length ? "— flags : " + flags.join(",") : "");
})();
