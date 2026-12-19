# My-jdr-ia — jeu de rôle avec Claude comme meneur de jeu

Une application de **jeu de rôle narratif** où **Claude est le meneur de jeu**. On y joue seul ou à deux sur le même écran, sur téléphone comme sur PC. Le code tient dans un seul fichier `index.html`, sans build ni serveur. Il est publié comme **artefact sur claude.ai** : les appels à Claude passent ainsi par l'abonnement de l'utilisateur, sans clé d'API.

<p align="center">
  <img src="docs/creation.png" width="24%" alt="Création de la partie">
  <img src="docs/recit.png" width="24%" alt="Le récit, avec un jet demandé">
  <img src="docs/de.png" width="24%" alt="Le lancer de dé">
  <img src="docs/fiche.png" width="24%" alt="La fiche du héros">
</p>
<p align="center"><img src="docs/pc-famille.png" width="80%" alt="Version PC, univers familial"></p>

> Les captures sont faites avec le MJ fictif de `dev-mock.js` : leurs textes sont des exemples génériques, et non de vraies réponses de Claude.

---

## Ce que fait l'app

- **Plusieurs parties**, chacune avec son univers, son public et ses héros. On peut les reprendre ou les supprimer depuis l'accueil.
- **Plusieurs façons de choisir l'univers** :
  - **Le Sommeil des Titans** : fantasy épique et vertigineuse. Les peuples vivent sur le dos de titans endormis, et une fièvre noire venue de l'Abîme est en train de les réveiller.
  - **Le Pays des Couleurs Perdues** : conte pour jouer avec un enfant. Une sorcière vexée vole les couleurs de la vallée.
  - **Créer un monde** : on choisit un style (fantasy, dark fantasy, conte, mythologie, Asie légendaire, pirates, steampunk, western, science-fiction, space opera, cyberpunk, post-apocalyptique, horreur gothique), ou deux à mélanger, avec une idée en plus si on veut. Un bouton « Au hasard » tire le style pour soi. Claude invente alors un univers complet : histoire, peuples, factions et une menace en cinq paliers. Les styles trop sombres sont masqués pour le public famille.
    Chaque monde inventé est **gardé** (collection `mondes`, un document par monde) : il reste proposé dans « Mes mondes » pour y revenir plus tard ou y lancer une autre partie, et peut être oublié d'un bouton. Les choix en cours sur l'écran de création sont aussi gardés dans le navigateur, au cas où la page se recharge.
- **Nom au hasard** (🎲) : un nom qui colle à l'univers et au peuple choisi. Chaque univers fournit ses noms typiques par peuple (Claude les invente avec le monde) ; à défaut, des sonorités propres au style (western, cyberpunk, asie…). Les noms déjà joués sont exclus.
- **Deux publics** :
  - **Épique** : de vrais combats contre des forces du mal, et une menace qui monte.
  - **Famille** : ni mort, ni sang, ni rien d'effrayant. Les adversaires sont ensorcelés ou grognons et redeviennent gentils une fois vaincus. Un héros à 0 PV est seulement épuisé.
- **Un ou deux héros** dans la même histoire. On choisit qui agit (l'un, l'autre ou les deux ensemble), et le MJ peut demander un jet à un héros précis. Chacun a sa fiche ; l'or est commun.
- **Une vraie progression** : le MJ donne l'XP et l'app calcule les niveaux. Au niveau 3, chaque classe se spécialise dans l'une de ses trois **voies** :
  - Rôdeur : Archer, Voleur ou Traqueur ;
  - Guerrier : Barbare, Paladin ou Maître d'armes ;
  - et ainsi de suite pour les autres classes.

  Des talents se débloquent aux niveaux 3, 5 et 7, et on gagne +1 dans une caractéristique aux niveaux pairs.
- **Les dés** : le MJ ne dit que la caractéristique à lancer. Un gros bouton « Lancer Esprit (d20+2) » apparaît, avec une animation du d20. Le 20 naturel est une réussite critique et le 1 naturel un échec critique.
- **L'inventaire** : équipement par emplacements (deux armes, armure, cape, deux accessoires), sac limité par le poids et la Force, ressources (rations, potions, magie…), butin, commerce, repos payants à l'auberge ou repos au camp qui consomme des rations.
- **Le confort de jeu** :
  - une barre toujours visible (PV, objectif, menace, ennemis en combat) ;
  - des suggestions d'action ;
  - le bouton « Récap » qui donne un résumé en trois lignes ;
  - une lecture à voix haute (passage par passage ou automatique) ;
  - un carnet avec la quête, les PNJ, les lieux et le résumé de l'histoire.

---

## Architecture

Une page statique sans backend. L'artefact expose trois capacités par `claude.use(name)` : **`sample`** (appel à Claude), **`db`** (sauvegarde style Firestore) et **`tts`** (voix). L'app reste utilisable si l'une d'elles est absente.

```mermaid
flowchart LR
  J[Joueur] -->|action / jet| UI
  subgraph index.html
    UI[Interface] --> JEU[Contrôleur de tour]
    JEU -->|prompt complet| MJ[Module MJ]
    MJ -->|JSON validé| ETAT[Moteur d'état]
    ETAT -->|effets + refus| JEU
    JEU --> STO[Stockage]
    CAMP[(CAMPAGNE)] -.-> MJ
    REG[(Règles du moteur)] -.-> ETAT
  end
  MJ <-->|sample| C[Claude]
  STO <-->|db| DB[(Sauvegarde)]
  UI -->|tts| V[Voix]
```

### Les modules (dans l'ordre du fichier)

| # | Module | Rôle |
|---|---|---|
| 0 | **Règles du moteur** | Caractéristiques (Force, Agilité, Endurance, Esprit, Présence), progression, ressources rechargeables, classes génériques avec leurs voies. Communes à tous les univers. |
| 1 | **Campagnes** | Les univers, sans aucune logique : cadre, ton, histoire, factions, peuples, quête publique, paliers de menace, PNJ clés, lieux, bestiaire, économie. **Aucun secret** : seulement ce que tout habitant du monde sait. Une campagne peut aussi définir ses propres classes, comme Valombre. |
| 2 | Utilitaires | Bornes, normalisation, délais, et accès unique à `claude.use`. |
| 3 | `Campagnes` | Choix de la campagne d'une partie et **validation des univers générés** : uniquement des champs texte bornés, complétés si besoin. |
| 4 | `Etat` | Création des héros, **application des changements proposés par le MJ**, niveaux, voies, inventaire. Ce sont des fonctions pures. |
| 5 | `Des` | d20 par `crypto.getRandomValues`, modificateurs, comparaison au DD, critiques. |
| 6 | `Stockage` | Parties et journal dans la db ; repli en mémoire ; file d'écriture. |
| 7 | `MJ` | Construction du prompt, appel en streaming, extraction progressive de la narration, **validation du JSON**. |
| 8 | Interface | Écrans, rendu en `textContent` uniquement, contrôleur de tour. |

### Principe central : l'état JSON fait foi, pas le texte

À chaque tour, le MJ répond par un objet JSON :

```json
{
  "narration": "…",
  "jet_demande": { "heros": "Léa", "carac": "Agilité", "raison": "sauter la crevasse", "dd": 13, "bonus": 0 },
  "changements_etat": { "or": -3, "repos": "auberge", "heros": { "Léa": { "pv": -4, "ajouter_sac": [ … ] } } },
  "resume_mis_a_jour": null,
  "suggestions": ["Fouiller la cave", "Questionner l'aubergiste"]
}
```

L'app **valide et borne** chaque champ avant de l'appliquer :
- les PV restent entre 0 et le maximum ;
- l'or ne peut pas devenir négatif ;
- le sac a une capacité limitée ;
- les emplacements d'équipement doivent exister ;
- il y a au plus 4 PNJ importants ;
- l'XP par tour est plafonnée.

Ce qui est impossible est **refusé** et renvoyé au MJ au tour suivant sous forme de message `SYSTÈME`, par exemple « Or insuffisant ». Une réponse illisible n'applique **rien**. Ce que le texte libre raconte ne modifie jamais l'état.

**Le DD caché.** Le MJ fixe le DD au moment où il demande le jet, mais le joueur ne le voit pas. C'est l'app qui lance le dé, compare et tranche, puis envoie au MJ « Jet d'Esprit de Léa : 14 +2 = 16 contre DD 13 → RÉUSSITE ». Le MJ n'annonce jamais à l'avance l'enjeu du jet.

### Le contexte envoyé à Claude

Claude n'a aucune mémoire entre deux appels. Chaque appel contient :

1. les **règles du MJ**, adaptées au public (épique ou famille) et au nombre de héros : neutralité, jets sans annonce des conséquences, fil rouge avec une menace qui monte, peu de PNJ, combats francs, butin, commerce, repos payants, style court pour téléphone ;
2. l'**univers** (la campagne) ;
3. les **secrets de la partie** (voir plus bas) ;
4. l'**état actuel**, avec les valeurs calculées (modificateurs avec bonus d'objets, poids du sac, palier de menace) ;
5. le **résumé** de l'histoire, que le MJ réécrit seulement quand c'est nécessaire ;
6. les **8 derniers échanges** seulement ;
7. le **format de réponse** attendu.

La réponse arrive en streaming. L'app extrait le champ `narration` d'un JSON encore incomplet pour l'afficher au fur et à mesure.

### Des secrets que personne ne connaît, pas même le développeur

Le développeur de l'app en est aussi le joueur. Écrire l'intrigue dans le code, c'est donc se spoiler soi-même. Pour éviter ça, les univers ne contiennent que ce qui est public.

Au lancement d'une partie, un **appel caché** à Claude invente l'intrigue de cette partie précise, à partir de l'univers, des héros et du public :
- les 3 actes ;
- la vérité derrière la menace ;
- l'antagoniste ;
- les révélations, avec les indices à semer avant ;
- les boss ;
- les PNJ et les lieux cachés ;
- un lien avec le passé d'un héros ;
- la fin.

Ces secrets sont validés, puis enregistrés dans la sauvegarde de la partie. Ils sont **transmis au MJ à chaque tour et jamais affichés**. Seuls les titres des actes apparaissent à l'écran, et ils sont écrits pour ne rien révéler.

Le MJ a pour consigne de distiller les secrets par indices et de garder le résumé, l'objectif, les PNJ et les lieux visibles limités à ce que les héros savent. Deux parties dans le même univers ont donc des intrigues différentes. Si la génération échoue, la partie n'est pas créée et le joueur peut réessayer.

Pour vérifier qu'aucun secret ne s'affiche, les tests et le mock (`SECRET-MOCK`) utilisent des marqueurs.

### Sauvegarde

| Chemin | Contenu |
|---|---|
| `parties/{id}` | L'état complet d'une partie (un document par partie). |
| `parties/{id}/journal/{n}` | Une entrée du récit par document (action, jet, narration, note système). |

Le journal est séparé parce que les documents ont une taille limitée. Les lectures ont un délai maximal de 10 s. Si une lecture échoue ou expire, **rien n'est écrit** : l'app propose « Réessayer » ou « Jouer sans sauvegarde ». Les écritures passent par une file, une à la fois.

### Gestion des erreurs de Claude

| Code | Comportement |
|---|---|
| `not_granted` | Le jeu passe en lecture seule (fiche, carnet et récit restent consultables). |
| `rate_limited` | Message, pause de 30 s, puis bouton « Renvoyer au MJ ». |
| Réponse illisible ou coupée | Rien n'est appliqué ; le joueur peut renvoyer ou reformuler. |

Il n'y a **jamais de relance automatique**.

---

## Créer son propre univers

Trois possibilités :
- utiliser **Créer un monde** directement dans l'app ;
- ajouter un objet campagne dans `index.html`, sur le modèle de `TITANS` ou `COULEURS` ;
- placer cet objet dans `CAMPAGNES_INTEGREES`.

Les champs utiles :

```js
{
  id, public: "epique" | "famille", titre, sous_titre, monnaie,
  cadre, ton, histoire: [...], factions: [{ nom, ligne }],
  peuples: [{ nom, ligne, trait, bonus: { Force: 1, Esprit: 1 } }],
  archetypes: [...],            // facultatif : sinon CLASSES_GENERIQUES
  quete_principale,             // ce que les héros savent, sans secret
  menace: { nom, paliers: [5 textes] },
  pnj_cles: [{ nom, ligne }], lieux: [{ nom, ligne }],
  bestiaire: [...], economie, objectif_initial, ouverture
}
```

### Un même moteur, habillé pour chaque genre

Les règles ne changent jamais d'un monde à l'autre : quatre classes génériques, chacune avec trois voies de spécialisation, les mêmes caractéristiques et les mêmes ressources. Pour un style qui n'est pas de la fantasy (cyberpunk, western, space opera…), un second appel à Claude **habille** ces classes : il leur donne un nom, une description, un équipement et des talents dans le ton du genre, et renomme les ressources (par exemple des potions qui deviennent des médikits, ou la magie qui devient une énergie psi).

`Campagnes.habiller` ne retient de cette réponse que du texte : les PV, les bonus, les notes d'équipement et les quantités restent ceux du moteur. Un nom en double ou une ressource inconnue est ignoré, et les ressources renommées restent rechargeables au repos. Si l'habillage échoue, le monde garde les classes génériques, avec un avertissement dans l'aperçu.

### Ne pas rejouer la même histoire

La constante `DEJA_JOUE` liste les noms et les ressorts narratifs d'une campagne déjà jouée par le joueur (par exemple un artefact qui asservit son porteur, un roi corrompu puis racheté, ou un prêtre comploteur). Elle est transmise :
- au MJ à chaque tour, avec la consigne de ne pas les réutiliser ;
- au générateur de mondes.

Il suffit de compléter cette liste après chaque campagne. Valombre, le premier univers écrit, reste défini dans le code mais n'est plus proposé, car il recoupait trop cette campagne.

---

## Développer en local

Il n'y a rien à installer.

```bash
python3 -m http.server 8000
# puis ouvrir http://localhost:8000
```

Hors de claude.ai, `index.html` charge `dev-mock.js`. Ce fichier fournit :
- un faux `claude.use` ;
- un MJ fictif qui répond au bon format, en streaming ;
- une db dans `localStorage` ;
- la voix du navigateur.

Sur claude.ai, `window.claude` existe déjà, et ce fichier n'est jamais demandé.

Des paramètres d'URL permettent de tester les cas limites :

| Paramètre | Effet |
|---|---|
| `?mock=nosample`, `?mock=nodb`, `?mock=notts` | Capacité absente. |
| `?mock=denied` | `not_granted`. |
| `?mock=ratelimit` | Le 2ᵉ appel renvoie `rate_limited`. |
| `?mock=badjson` | Une réponse sur trois est invalide. |
| `?mock=nosecrets` | La génération des secrets échoue. |
| `?mock=slowdb` | La db met 12 s à répondre. |
| `?mock=faildb` | Les lectures db échouent. |
| `?mock=reset` | Vide la db locale au chargement. |

Les tests du moteur n'ont aucune dépendance :

```bash
node --test
```

---

## Publier sur claude.ai

1. Créer un artefact à partir du contenu de `index.html`. Seul ce fichier est nécessaire.
2. Lui déclarer les capacités suivantes :
   - `sample` : le MJ ;
   - `db` : les sauvegardes ;
   - `tts` : la voix, facultative ;
   - éventuellement `ui: { claims: "all" }`, pour masquer la barre de partage de la plateforme.
3. Laisser l'artefact privé, ou restreindre l'accès aux sauvegardes au seul propriétaire. Par défaut, les personnes avec qui l'artefact est partagé peuvent lire les documents de la db. Des règles comme `{ path: "parties", read: "owner", write: "owner" }` et la même pour `mondes` évitent cela.

Les polices (Cinzel, EB Garamond) viennent de `cdn.jsdelivr.net`. À défaut, l'app utilise des polices serif du système.

---

## Limites connues et pistes

- **Le jeu à deux** se fait sur un même écran. Jouer à deux sur deux appareils demanderait une synchronisation en direct.
- **Supprimer une partie** efface son état, puis son journal par paquets.
- **Pistes** : carte des lieux, portraits générés, export du récit en livre, quêtes secondaires suivies dans l'état.
