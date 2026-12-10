# Journal — Cockpit : onglet « Activité »

> Rempli **pendant** le chantier, pas reconstitué à la fin. C'est ici que se capitalise ce qui ne rentre ni dans un ADR ni dans un commit.

## Décisions prises en cours de route

| Date | Décision | Pourquoi | Promue en ADR ? |
|---|---|---|---|
| 2026-12-10 | Nouvel agrégat `analytics_daily_actives` (DAU, WAU, MAU, séries horaires) et fait par enseignant | « Hier à la même heure » et MAU sans lire le journal au-delà du jour ; 400 ms p95 | ADR-XXXX-agregat-d-activite-quotidienne |
| 2026-12-10 | Pas d'approximation du MAU par les semaines | Le journal n'est pas purgé (ADR-0151 §4.5) et l'agrégat garde le MAU exact | ADR-XXXX-agregat-d-activite-quotidienne |

## À trancher

> Décisions laissées ouvertes ou tranchées par défaut par un agent, en attente du porteur. Relevées chaque jour à 12 h par la boîte de décisions (`docs/workflows/contrat-de-session.md`). Le porteur coche `[x]` et écrit sa réponse à la suite.
> Format d'une entrée : `- [ ] AAAA-MM-JJ · <slug ou PR> · <question> — appliqué : <option> ; autres : <options> ; recommandé : <option>`.

- [ ] 2026-12-10 · cockpit-activite · Qu'est-ce qu'une direction active un jour ? — appliqué : au moins un fait au journal ce jour-là, quel qu'il soit ; autres : connexion seulement ; suivi consulté ou annonce publiée seulement ; recommandé : tout fait au journal
- [ ] 2026-12-10 · cockpit-activite · Le journal brut est-il purgé à 90 jours ? Le brief le dit, l'ADR-0151 §4.5 garde tout sans limite et aucun job ne purge — appliqué : rien n'est purgé, l'agrégat garde le MAU exact pour toujours ; autres : ouvrir un chantier de purge à 90 jours ; recommandé : décider la purge à part (donnée non réversible)
- [ ] 2026-12-10 · cockpit-activite · Place de l'onglet « Activité » dans la barre — appliqué : juste après « Cockpit » ; autres : après « Contenus » ; en dernier ; recommandé : après « Cockpit »
- [ ] 2026-12-10 · cockpit-activite · « Hier à la même heure » : cumul à la fin de l'heure en cours ou de l'heure précédente ? — appliqué : fin de l'heure en cours (jusqu'à 59 min d'avance pour hier) ; autres : fin de l'heure précédente ; recommandé : fin de l'heure en cours
- [ ] 2026-12-10 · cockpit-activite · Période par défaut — appliqué : 30 jours ; autres : 7 jours ; aujourd'hui ; recommandé : 30 jours
- [x] 2026-12-10 · cockpit-activite (lot B) · Période « Aujourd'hui » : aucun jour clos, donc les tuiles de période n'ont rien à moyenner — appliqué : état vide du bloc Actifs (le bloc Aujourd'hui donne déjà le jour) ; autres : DAU du jour dans la tuile DAU ; recommandé : état vide — tranché : PRD §3 point 4 (tuiles seulement, pas de courbe, jamais l'état vide) ; corrigé au lot C : DAU = valeur du jour en direct, WAU et MAU du dernier jour clos « au <date> »
- [x] 2026-12-10 · cockpit-activite (lot B) · L'état vide du bloc Actifs réutilise `teams/cockpit/_empty` (UDR §3), dont la phrase dit « sur cette semaine » — appliqué : partial partagé tel quel (fichier hors lot) ; autres : phrase propre à l'onglet ; recommandé : phrase propre (« Pas encore de cumul sur cette période ») — tranché : PRD §3 ; corrigé au lot C : carte du bloc dans `_period.html.erb`, « Pas encore de données sur cette période » (`activity.fr.yml`), `teams/cockpit/_empty` intact
- [ ] 2026-12-10 · cockpit-activite (lot B) · « Chiffres arrêtés au … » : l'agrégat ne porte que des jours, pas l'heure du cumul — appliqué : le dernier jour agrégé (« au 9 déc. ») ; autres : heure du job ; recommandé : le dernier jour agrégé
- [ ] 2026-12-10 · cockpit-activite (lot B) · Un jour agrégé isolé entre deux jours manquants (ligne d'un seul point) ne se dessine pas, mais reste dans « Voir les chiffres » — appliqué : rien de plus ; autres : un cercle par point isolé ; recommandé : cercle (à voir à la recette)

## Retouches

> Les retouches de ce chantier après sa livraison ([`retouche.md`](../../workflows/retouche.md)) : `- AAAA-MM-JJ · #<PR> · <ce qui change>`

- …

## Ce qui a dérapé

- 2026-12-10 · captures : la dernière date de l'axe de la courbe était coupée à droite (« 10 dé ») ; ancrage `start` / `end` aux deux bouts. Le CSS local doit être recompilé (`yarn build:css`) pour voir les classes nouvelles (`stroke-ink`) : sans lui, la courbe MAU semblait absente.

Les impasses, les hypothèses fausses, le temps perdu et sa cause. **Cette section est la plus utile du fichier** : c'est la seule trace de ce qu'il ne faut pas refaire.

- …

## Ce qu'on a appris sur la codebase

- CI : `test/db/schema_constraints_test.rb` exige une clé étrangère vers `users` sur toute colonne `user_id` ; `analytics_teacher_facts.user_id` y est ajouté à la liste des exceptions, comme `analytics_student_facts` (ADR de l'agrégat §4.2).
- Challenger (rôle distinct des auteurs) : paramètres hostiles (`from=2026-13-40`, `to[]`, établissement et rôle inconnus) → 200, période 30 jours ; plage inversée 2026-12-01..2025-01-01 → 200, « du 17 sept. au 1 déc. » ; compte direction → 404 ; parcours nominal en captures 390 et 1440 px.
Découvertes sur du code existant, pièges, dépendances non documentées.

- Lot A : un rollup d'un jour (`RollupDailyActives#call`) prend ~90 ms pour 30 000 événements `active_day` sur 30 jours (1 000 comptes/jour, 50 établissements, base de test locale, 52 lignes écrites). Le volume haut (450 000 lignes sur 30 jours) reste à mesurer.
- Lot A : le test du job a été fusionné dans `test/infrastructure/jobs/analytics/rollup_daily_counts_job_test.rb` (classe voisine `RollupDailyCountsJobActivityTest`) ; `test/jobs/analytics/` n'existe plus.
- Revue : budget de 400 ms mesuré par `script/perf/cockpit_activite.rb` (`RAILS_ENV=test`, transaction annulée, 27 s de chargement) sur 2 197 098 lignes `analytics_daily_actives`, 150 000 événements du jour, 20 000 faits élèves, 2 000 établissements. Médiane / max en ms : today_counts tous 83 / 83, 1 établissement 19 / 22 ; counts_at_hour hier 0,7 / 1,3 et J-7 0,4 / 0,4 ; daily_actives 90 j 1,7 / 5,8 et 366 j 3,1 / 3,9 ; active_schools 47 / 60 ; cohort_returns 47 / 48. Aucun bloc au-dessus de 400 ms. Limite : cache de la base chaud (données juste insérées), le runner active le cache de requêtes d'ActiveRecord, neutralisé par `uncached`.
- Revue : si le repère (`frame`) échoue, plus aucun autre bloc n'est lu (ils dépendent de l'établissement et du dernier jour agrégé) : chaque bloc et la zone filtres rendent l'erreur, statut 500 ; seul `:forbidden` donne 404, tout autre code de Result est rapporté et donne 500 ; le contexte rapporté est `{ screen:, block: }`.
- Lot A : une ligne par établissement existe aussi quand le jour n'a que des inscriptions ou exercices (compte actif nul le jour, mais présent sur la fenêtre de 30 jours) ; un rôle sans aucun fait sur 30 jours n'a pas de ligne (le lecteur somme : absent = 0).
- Lot C : le budget de 15 requêtes a été dépassé de une par le bloc rétention ; le journal du jour n'est plus lu deux fois (le use case garde `today_counts` par jour et établissement, un use case par requête HTTP). La courbe de rétention réutilise `retention_gridlines` (paliers 0, 33, 66, 100) comme le demande l'UDR, pas les cinq paliers 0/25/50/75/100 de son texte.

## Dette laissée derrière

Ce qu'on a consciemment choisi de ne pas faire, et ce qu'il faudra reprendre.

| Quoi | Pourquoi reporté | Chantier de suivi |
|---|---|---|
| Mesure des 400 ms faite base chaude (données juste insérées) | Pas de copie de production volumineuse en local ; tous les blocs sont sous 100 ms | Remesurer sur Staging à la recette |
| Avis « établissement introuvable » non affiché : un établissement inconnu ou supprimé retombe sur « Tous les établissements » sans message | Comportement prudent et testé ; le message est un confort | à ouvrir si le porteur le demande |
| Journal non purgé à 90 jours | Décision de données hors périmètre (À trancher) | décision séparée |

## Clôture

| | |
|---|---|
| **Livré le** | 2026-12-10 (PR prête, fusion après preuve) |
| **PR** | #859 |
| **ADR produits** | ADR-XXXX-agregat-d-activite-quotidienne (amende ADR-0151) |
| **UDR produits** | UDR-XXXX-cockpit-onglet-activite (amende UDR-0201) |
