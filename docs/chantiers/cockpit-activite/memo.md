# Memo — Cockpit : onglet « Activité »

| | |
|---|---|
| **Type de cycle** | feature |
| **Statut** | planifié |
| **Ouvert le** | 2026-12-10 |
| **Branche** | `feature/cockpit-activite` |
| **Programme** | — (suite du chantier `pilotage-produit`, hors vagues) |

---

## Le problème

Le Cockpit de l'équipe ne raisonne qu'en semaines closes. Le porteur ne voit ni l'activité du jour, ni le nombre d'utilisateurs actifs par jour, par semaine glissante et par mois glissant (DAU, WAU, MAU), ni une période qu'il choisit, ni la part d'une cohorte d'inscrits qui revient le lendemain, à une semaine ou à un mois. Il ouvre la base ou attend le lundi pour savoir si une action du matin (campagne, tournée, annonce) a fait bouger quelque chose.

## Pour qui

L'équipe (rôle Team, tous sous-rôles), au quotidien : le matin pour lire la veille, dans la journée pour voir si une action produit un effet, en réunion pour comparer deux périodes.

## Pourquoi maintenant

Les quatre vagues de `pilotage-produit` sont fusionnées : le journal d'usage, l'agrégat quotidien et l'agrégat par élève existent. La rentrée du deuxième trimestre (janvier) est la prochaine fenêtre d'acquisition : le porteur veut suivre jour par jour l'effet des tournées et des campagnes.

## Décisions déjà prises par le porteur (2026-12-10)

- Un nouvel onglet « Activité » dans le Cockpit, à côté de Rétention, Contenus, Fonctionnalités.
- Contenu : (1) aujourd'hui en direct — actifs du jour par rôle (élèves, enseignants, directions), inscriptions, exercices terminés, comparés à hier et à J-7 à la même heure ; (2) DAU, WAU, MAU (30 jours glissants), courbe jour par jour, ratio DAU/MAU ; (3) sélecteur de période — aujourd'hui, hier, 7 j, 30 j, 90 j, plage libre « du … au … » — avec filtres rôle et établissement ; (4) rétention à J1, J2, J7, J14, J30 d'une cohorte d'inscription choisie, avec courbe, pour les élèves (le fait existe) et les enseignants (à calculer).
- Données : agrégats d'abord ; cible ≤ 400 ms p95 de l'ADR-0151 ; un nouvel agrégat quotidien si besoin, l'ADR amendé.
- Réservé à l'équipe, même règle que le Cockpit (404 pour tout autre compte).

## Hors périmètre

- **Parent** : n'a pas de compte dans Lnclass ; rien.
- **Direction (SchoolStaff)** et **enseignant** : aucun accès à l'onglet, même pour leur établissement (page introuvable). Une vue « activité de mon établissement » pour la direction est un autre chantier.
- **Rétention des directions** : les directions sont comptées comme actives, pas suivies en cohorte (quelques dizaines de comptes, chiffre sans décision).
- **Rétention par heure, par classe, par niveau ou par source** : la découpe de la rétention reste celle de l'onglet Rétention (par semaine) ; ici, seulement le filtre établissement.
- **Export CSV, alertes, envoi par courriel** des chiffres.
- **Mise à jour sans recharger** (Turbo Stream, rafraîchissement automatique) : la page se recharge à la main.
- **Purge du journal** : ce chantier n'en ajoute aucune (voir le grill) ; s'il en vient une, elle aura son chantier.
- **Changement des définitions** existantes (élève apprenant, enseignant actif hebdomadaire) : l'onglet les réutilise.
- La liste des utilisateurs actifs (qui, nommément) : le chantier `utilisateurs-et-entretiens` s'en occupe dans son onglet « Utilisateurs ». Ici, que des nombres.

## Ce que le grill a révélé

> Le grill a été joué par l'orchestrateur contre les décisions du porteur et le code existant (session lancée sans porteur disponible, contrat de session : option prudente, puis `## À trancher` du journal).

| Question posée | Réponse | Conséquence sur le chantier |
|---|---|---|
| Qu'est-ce qu'un « actif » pour une direction ? Le journal n'écrit de jour actif que pour les élèves et les enseignants. | Aucun fait « jour actif » n'existe pour les directions. Option prudente : une direction est active un jour où elle laisse au moins un fait au journal (connexion, suivi consulté, annonce publiée…). | Règle écrite dans le PRD et dans l'agrégat ; entrée `À trancher`. |
| L'enseignant actif du jour suit-il la règle du Cockpit (jour actif, suivi consulté, relance envoyée) ou seulement le jour actif ? | La règle du Cockpit, sinon le WAU de l'onglet Activité ne correspond pas aux « enseignants actifs » du Cockpit. | Une seule définition par rôle, partagée avec l'agrégat hebdomadaire. |
| Le journal brut est-il vraiment purgé à 90 jours ? | Non : l'ADR-0151 §4.5 (décision du porteur du 2026-12-02) garde le journal sans limite, aucun job de purge n'existe. | Le MAU d'un jour clos est calculé une fois, la nuit, et gardé dans l'agrégat : il reste exact même si une purge à 90 jours vient plus tard. Pas d'approximation par les semaines à écrire. |
| « Comparé à hier à la même heure » : le PRD de `pilotage-produit` interdit de lire le journal brut au-delà du jour en cours. Comment lire hier à 14 h ? | Par l'agrégat : le cumul nocturne garde, pour chaque jour clos, le compte cumulé heure par heure (actifs, inscriptions, exercices terminés). | Le nouvel agrégat quotidien porte trois séries de 24 heures. La règle « journal du jour seulement » tient. |
| Un élève actif dans deux établissements le même mois (changement d'établissement) : compté deux fois ? | Dans le total « tous établissements », une fois (compte distinct sur le total). Filtré par établissement, une fois dans chacun. | L'agrégat garde une ligne « tous établissements » calculée à part, jamais la somme des établissements. |
| « Tous les rôles » : un même compte peut-il être compté dans deux rôles ? | Non, un compte a un seul rôle. | Le total « tous rôles » est la somme des rôles ; pas de ligne à part. |
| La période choisie inclut aujourd'hui : quel WAU et quel MAU affiche-t-on ? | Ceux du dernier jour clos (le journal du jour seul ne donne pas une fenêtre de 7 ou 30 jours). Le DAU du jour, lui, est en direct. | Les tuiles WAU et MAU disent « au <date> » ; le DAU du jour entre dans la courbe comme point en cours, distingué. |
| La plage libre : jusqu'où ? Une plage de 3 ans ? Une date inversée ? | Au plus 366 jours, pas avant le premier jour agrégé, pas après aujourd'hui ; dates inversées remises dans l'ordre ; date illisible → 30 jours. | Règles de validation dans le PRD et des tests dédiés. |
| La cohorte de rétention : un jour, une semaine, une plage ? Que montre J30 si la cohorte a 10 jours ? | Une plage d'inscription « du … au … » (7 jours par défaut, finissant 31 jours avant hier : J30 atteint). Un Jn n'est affiché que si tous les jours de la cohorte l'ont atteint, sinon « — ». | Sélecteur de cohorte propre au bloc rétention ; « — » jamais 0 %. |
| Les enseignants inscrits avant le journal : comment calculer leur rétention ? | Le fait par enseignant se calcule depuis le journal, reprise d'historique comprise ; pas de journal, pas de fait. | Nouvel agrégat par enseignant, rattrapé depuis le premier jour du journal, effacé avec le compte. |
| Le filtre établissement : une liste de 2 000 écoles ? Une école sans activité ? | La liste ne propose que les établissements qui ont eu au moins un actif sur les 90 derniers jours, triés par nom. Adresse : identifiant public, jamais l'identifiant interne. | Lecture dédiée ; identifiant inconnu → « Tous les établissements ». |
| Un autre chantier ajoute un onglet au même moment : qui gagne la barre d'onglets ? | Les deux ; Develop est intégré avant la fusion. | Le fichier de la barre d'onglets est un fichier partagé, au Lot 0 seulement. |

## Cas limites identifiés

- Aucun actif aujourd'hui (tôt le matin) : « 0 » pour aujourd'hui (c'est un vrai zéro mesuré) ; « — » pour hier ou J-7 si le jour n'est pas agrégé.
- Cumul nocturne en retard : les jours non agrégés de la période valent « — » dans la courbe, l'en-tête dit « Chiffres arrêtés au … ».
- Période antérieure au premier jour agrégé : bornée au premier jour, et l'écran le dit (« mesuré depuis le … »).
- Cohorte vide (aucun inscrit) : « Aucun inscrit sur cette période », pas de courbe.
- Compte supprimé : ses lignes par utilisateur disparaissent (effacement existant, étendu au fait par enseignant) ; les comptes agrégés déjà calculés ne changent pas.
- Établissement supprimé : il disparaît de la liste du filtre ; son identifiant dans l'adresse retombe sur « Tous ».
- Paramètres hostiles (tableau, texte, date impossible) : retombée sur la valeur par défaut, jamais d'erreur 500.

## Questions encore ouvertes

Toutes réversibles, option prudente appliquée, écrites dans `journal.md` § À trancher : définition de la direction active ; position de l'onglet dans la barre ; heure de comparaison (fin de l'heure en cours) ; période par défaut (30 jours).
