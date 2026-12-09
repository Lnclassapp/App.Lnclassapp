# ADR-XXXX : Le journal d'usage s'ouvre aux consultations, aux relances et au comportement des élèves
<!-- index
titre: Événements d'usage v2 (consultations, relances, comportement des élèves)
statut: Accepté
problematique: Le journal ne voit ni ce que l'enseignant regarde ou relance, ni où l'élève décroche ; l'ADR-0049 limitait les élèves aux faits d'apprentissage
-->

| | |
|---|---|
| **Statut** | Accepté |
| **Date** | 2026-12-09 |
| **Chantier** | `docs/chantiers/pilotage-produit` |
| **Remplace** | — (amende ADR-0151 §4.3 et ADR-0049) |

## 1. Contexte et problématique

Le journal de l'ADR-0151 compte ce que les acteurs **font** (exercice terminé, devoir donné) mais pas ce que l'enseignant **regarde** ni ce qu'il **relance**. Un enseignant qui suit ses élèves sans donner de nouveau devoir paraît inactif. On ne sait pas non plus par quel canal les classes se remplissent, ni où l'élève abandonne. Les 5 écrans de décision du chantier `pilotage-produit` en ont besoin.

L'ADR-0049 n'autorisait, pour les élèves mineurs, que les faits d'apprentissage. Le 2026-12-09, le porteur a tranché : **le comportement de tous les élèves est suivi**, sous les mêmes règles que les faits d'apprentissage.

## 2. Moteurs de décision

- Mesurer l'enseignant actif sur ce qu'il fait vraiment (suivre, relancer), pas seulement sur le devoir donné.
- Aucun script tiers, aucun consentement à demander : faits écrits par le serveur (ADR-0049 tient sur ce point).
- Mineurs : aucune donnée qui identifie l'élève au-delà de l'identifiant interne ; aucun texte saisi.
- Pas de nouveau port ni de nouvelle table : la table et le port de l'ADR-0151 suffisent.

## 3. Options envisagées

| Option | Pour | Contre |
|---|---|---|
| A. Ajouter des noms au journal existant, une consultation par un use case dédié, les liens sortants par une route « enregistrer puis rediriger » | Même table, mêmes règles, mêmes agrégats | Une migration du CHECK par vague de noms |
| B. Mesure de pages vues générique | Rien à écrire par écran | Interdit par l'ADR-0151 (pas de faits nommés, chemins d'URL, volume) |
| C. Outil d'analyse tiers | Écrans tout faits | Interdit par l'ADR-0049 (traceur tiers, mineurs) |

## 4. Décision

> **Option A.** On ajoute des noms à `analytics_events`. Une consultation s'écrit par le use case `Analytics::RecordView`, appelé par le contrôleur après l'autorisation. Un lien sortant (WhatsApp) passe par une route serveur qui enregistre puis redirige. Une copie dans le presse-papiers passe par l'entrée navigateur existante (`RecordBrowserEvent`), noms fermés.

### 4.1 Noms ajoutés (vague 1, lot E1)

| Nom | Écrit par | `dedup_key` | Propriétés |
|---|---|---|---|
| `followup_viewed` | `RecordView`, suivi d'un devoir ou fiche d'un élève, côté enseignant ou direction | `view:<SHA-256 de « user:object:id:jour »>` (aucun identifiant public dans la clé) | `object` (assignment, student) ; `assignment_id` (identifiant interne du devoir, même forme que `reminder_sent`, seulement si `object` = assignment ; jamais d'identifiant d'élève) ; `classroom_id` en colonne |
| `reminder_sent` | route « relancer » : enregistre puis redirige vers WhatsApp | — | `assignment_id`, `count`, `channel` |
| `class_link_shared` | route de partage WhatsApp (redirige) ; copie du code ou du lien et ouverture de la fenêtre du QR de la classe (`RecordBrowserEvent`, canal `copy` par défaut ou `qr`) | `share:<user>:<kind>:<channel>:<jour>` | `channel` (whatsapp, copy, qr, poster), `kind` (classroom, school ; `school` : direction seule, copie et QR ; le QR n'est affiché que dans la carte « Inscrire vos élèves » d'une classe, donc `kind: classroom` aujourd'hui ; l'affiche (`poster`) reste à écrire) |
| `school_joined` | use cases d'adhésion à un établissement (code, lien, demande validée) | `school:<user>:<school>` | `via` (code, link, request) |
| `exercise_abandoned` | passage d'une séance à `abandoned` | `abandon:<session public_id>` | `exercise_id`, `answered`, `assigned` |

`onboarding_step` n'est **pas** créé : les étapes du démarrage enseignant (classe créée, établissement rejoint, lien partagé, 5e élève, premier devoir) se lisent sur les événements ci-dessus et ceux de l'ADR-0151. Un fait ne s'écrit qu'une fois.

### 4.2 Noms ajoutés ensuite (vague 2), mêmes règles

`correction_opened`, `remediation_assigned`, `study_room_*`, `announcement_*`, `offline_copy_*`, `checkout_started`, `push_opted_out`, `pin_reset_*`, `help_requested`, `feature_interest`, `empty_state_seen` : propriétés de `docs/chantiers/pilotage-produit/evenements.md` §3, écrits **pour tous les rôles, élèves compris**.

### 4.3 Règles, élèves compris

1. Un fait nommé ; jamais de page vue générique ni de chemin d'URL.
2. Écrit par le serveur, dans un use case ; aucun script de mesure, aucun tiers.
3. Propriétés : identifiants internes, énumérations, nombres. La liste des interdits de l'entité ne change pas (nom, numéro, code, IP, agent utilisateur, texte saisi).
4. Une consultation n'est écrite qu'**après** l'autorisation : un accès refusé n'écrit rien.
5. `active_day` ne change pas. **Amendement du 2026-12-09 (figement du PRD, option prudente du journal)** : « enseignant actif d'une semaine » = au moins un `active_day` enseignant (devoir donné), un `followup_viewed` ou un `reminder_sent` dans la semaine. La règle vit dans le domaine (`Entities::Analytics::CockpitRules`) et s'applique dans l'agrégat hebdomadaire `analytics_weekly_actives`, recalculable : changer la définition ne réécrit pas le journal. Les écrans disent « suivi et relance mesurés depuis le 9 déc. 2026 ».

## 5. Conséquences

### 🟢 Positives

- Les écrans Cockpit, Rétention et Entonnoir lisent l'activité réelle des enseignants.
- Les canaux de partage et les abandons d'exercices sont mesurés.

### 🔴 Coûts consentis

- Le profil d'usage d'un élève mineur s'enrichit (consultations, abandons, intérêt). Il reste interne, sans tiers, sous identifiant ; une demande de suppression de compte doit aussi effacer ces lignes (ADR-0151 : pas de clé étrangère ; à vérifier au Lot 0).
- Une migration du CHECK à chaque vague de noms.
- Volume : `followup_viewed` est borné à un par objet et par jour ; il ajoute moins de 5 % au journal.

## 6. Notes d'implémentation

- Chaque nom : une entrée dans `Entities::Analytics::Event::ALLOWED_PROPERTIES` et une migration de la contrainte `CHECK` de `analytics_events`.
- `RecordView` : nom fermé (`followup_viewed`), objet fermé, n'écrit que sur le compte de l'acteur.
- Route « enregistrer puis rediriger » : la destination est calculée par le serveur, jamais lue dans les paramètres (pas de redirection ouverte).

## 7. Comment vérifier que la décision est respectée

- Test de l'entité : chaque nouveau nom refuse une propriété interdite.
- Test du contrôleur : un accès refusé au suivi n'écrit pas `followup_viewed`.
- La relance est limitée à 10 par minute et par enseignant (`rate_limit`, 429, rien n'est écrit).
- Test de la route de relance : elle redirige vers WhatsApp et écrit `reminder_sent` une fois ; une destination passée en paramètre est ignorée.
- `grep` : aucun `analytics` dans `app/javascript` hors de l'entrée navigateur existante.
