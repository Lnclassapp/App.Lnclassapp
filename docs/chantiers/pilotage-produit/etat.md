# État — pilotage-produit

> Tenu par l'orchestrateur ([`docs/workflows/orchestrateur.md`](../../workflows/orchestrateur.md)). Ni secret, ni identifiant.

**Mis à jour le** : 2026-12-10 · **Vague** : les 4 vagues sont fusionnées sur Develop · **Où on en est** : tout le code des vagues 1 à 4 est sur Develop. **Un premier train est parti sans cette session** : Kamkara007 a fusionné #854 (Develop → Staging) puis #855 (Staging → main) le 2026-12-09 ; ils emportent E5, E6, F, G, H et L1 (#847 à #852). **Pas encore sur Staging ni en production** : L2 (#857), J (#858), K et I (#838, #839 si absents de #854), et les PR #859 (cockpit-activite) et #860 (utilisateurs-et-entretiens) fusionnées ensuite. Staging et main ont du retard sur Develop ; un nouveau train n'est lancé que sur accord explicite du porteur. Aucune PR ouverte du chantier.

## Lots

| Lot | Branche | PR | SHA vérifié | État |
|---|---|---|---|---|
| Vague 1 : X1–X3, E1–E4, 0, A–D, V1-suites | — | #819–#836 | — | fusionnés (2026-12-09) |
| Vague 3 · K accueil direction | feature/accueil-direction | #838 | ebc4d799 | fusionné (revue sécu sans bloquant) |
| Vague 3 · I accueil enseignant | feature/accueil-enseignant | #839 | 18874636 | fusionné (revue sécu sans bloquant) |
| Vague 2 · 0 socle | feature/pilotage-v2-socle | #840 | f56880c9 | fusionné (revue sécu : 1 note reportée à E5/E6) |
| Vague 2 · G Contenus | feature/cockpit-contenus | #847 | ec3b04ac | fusionné (revue sécu sans bloquant) |
| Vague 2 · E6 événements adultes | feature/pilotage-v2-adultes | #848 | 41238fd3 | fusionné (3 notes basses) |
| Vague 2 · E5 événements élèves | feature/pilotage-v2-eleves | #849 | 1fe2c230 | fusionné (3 notes basses) |
| Vague 2 · F Fonctionnalités | feature/cockpit-fonctionnalites | #850 | 24681559 | fusionné (1 note corrigée) |
| Vague 2 · H accueil équipe | feature/accueil-equipe | #851 | d91a1412 | fusionné (2 notes basses) |
| Vague 4 · L1 collecte santé (ADR-0155) | feature/sante-collecte | #852 | c714797c | fusionné (3 notes corrigées, dont une boucle de réentrance) |
| Vague 4 · L2 écran Support et santé | feature/sante-ecran | #857 | b334b54c | fusionné (2 notes basses) |
| Vague 3 · J accueil élève | feature/accueil-eleve | #858 | 72c507f4 | fusionné (2 notes basses) |

Preuve : `bin/ci-quiet` niveau pr vert sur chaque SHA ci-dessus (ligne dans chaque PR). Recette Staging : non faite pour les lots partis dans #854/#855. Production : E5, E6, F, G, H et L1 (via #855) ; le reste attend le prochain train. Captures 390 et 1440 px envoyées au porteur pour tous les écrans modifiés.

**Reste à faire (aucun n'est bloquant pour le train, tous écrits dans `journal.md` § À trancher)** :
- **Câblage des vues sur `POST /analytics/help-requests` et `/analytics/feature-interests`** (E5) : tant que la carte d'aide (`shared/_help_sheet`) et les entrées « Bientôt disponible » ne l'appellent pas, `help_requested` et `feature_interest` ne s'écrivent pas en production. Petit lot à cadrer.
- **`remediation_assigned` non écrit** (E6) : aucun geste « donner à la classe » n'existe et l'UDR-0194 interdit le bouton ; décision du porteur si on veut le mesurer.
- **Jeu standard** : aucune séance abandonnée ni exercice à 20 séances, l'onglet Contenus y est quasi vide ; ajouter des séances déterministes dans `db/seeds/standard/activite.rb` avant la recette de cet onglet.
- **Notes de revue basses non corrigées** : événement construit hors du rescue de l'adaptateur (E6, E5 clôture de séance) ; `kinds:` du repository de l'accueil équipe ouvert par défaut (H) ; `_tabs.html.erb` reprend `params[:week]` brut dans ses liens (sans exploitation) ; l'historique de l'accueil élève relance la lecture de l'accueil (J) ; `Rails.error.handle(StandardError)` large (K).
- **Contradictions UDR (option prudente = UDR en vigueur, journal § Vague 3)** : UDR-0134 orange, UDR-0194 bouton « Donner », UDR-0164/0166 pourcentage, UDR-0084 « Bonjour ».
- **develop.lnclass.com** : le compte équipe arrive sur `/students` et `/teams/dashboard` rend 404 — à vérifier avant toute recette du Cockpit sur Develop et Staging.

## Décisions

Prises : voir `journal.md` § Décisions prises en cours de route. Le 2026-12-09, l’orchestrateur a figé le PRD et le plan de la vague 1 et amendé l’ADR v2 §4.3.5 en appliquant l’option prudente (règle dans l’agrégat, journal inchangé).

Ouvertes (réversibles, option prudente appliquée) : North Star (élèves apprenants de la semaine), définition de l'enseignant actif, objectifs (4 semaines de base puis +5 %/semaine), D1/D3/D5, affiche (`poster`) en attente par décision du porteur.

## Relais

- **Prochain train vers Staging** (L2, J et les PR #859, #860 s'y ajoutent) : à lancer seulement sur accord explicite du porteur (Develop → Staging : PR, suite complète sur GitHub, statut `ci`, revue `security-reviewer` du diff des 4 vagues, recette Staging de tous les écrans à 390 et 1440 px après `bin/jeu-standard`). Écart à l'ouverture : une vingtaine de commits au 2026-12-10 ; la recette Staging de E5, E6, F, G, H et L1 est à faire d'abord, car ils sont déjà en production sans recette.
- Prochaine action possible : lot « câblage » des routes d'aide et d'intérêt (E5), jeu standard des séances abandonnées, puis recette Cockpit sur Develop (après vérification du compte équipe).
- Une seule session d'orchestration à la fois sur ce chantier (V1-suites avait été exécutée en double).
- Environnement cloud : Ruby 3.4.13 via rbenv (`PATH=/opt/rbenv/shims:$PATH`), `LANG=C.UTF-8 LC_ALL=C.UTF-8` pour `bin/ci-quiet` ; une base de test par worktree ; machine à 4 cœurs, un seul `bin/ci-quiet` et un seul processus de tests système à la fois, sinon faux échecs de charge.
- Blocage éventuel · aucun.

## Prompt de reprise

```
Orchestrateur de pilotage-produit. Lis docs/chantiers/pilotage-produit/etat.md (Relais, Reste à faire) et journal.md (À trancher). Les 4 vagues sont fusionnées sur Develop ; aucun train vers Staging sans l'accord explicite du porteur. Cadre le lot « câblage » des routes d'aide et d'intérêt (E5) dans plan.md et lance-le avec executant-lot (Sonnet, worktree), après la revue du porteur sur le train. Une seule session d'orchestration sur le chantier. Captures 390 et 1440 px au porteur. Termine en mettant à jour etat.md.
```
