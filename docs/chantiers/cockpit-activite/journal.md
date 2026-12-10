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

## Retouches

> Les retouches de ce chantier après sa livraison ([`retouche.md`](../../workflows/retouche.md)) : `- AAAA-MM-JJ · #<PR> · <ce qui change>`

- …

## Ce qui a dérapé

Les impasses, les hypothèses fausses, le temps perdu et sa cause. **Cette section est la plus utile du fichier** : c'est la seule trace de ce qu'il ne faut pas refaire.

- …

## Ce qu'on a appris sur la codebase

Découvertes sur du code existant, pièges, dépendances non documentées.

- Lot A : un rollup d'un jour (`RollupDailyActives#call`) prend ~90 ms pour 30 000 événements `active_day` sur 30 jours (1 000 comptes/jour, 50 établissements, base de test locale, 52 lignes écrites). Le volume haut (450 000 lignes sur 30 jours) reste à mesurer.
- Lot A : le test du job est dans `test/jobs/analytics/` (chemin du plan) ; l'ancien `test/infrastructure/jobs/analytics/rollup_daily_counts_job_test.rb` reste en place, non touché (à fusionner plus tard).
- Lot A : une ligne par établissement existe aussi quand le jour n'a que des inscriptions ou exercices (compte actif nul le jour, mais présent sur la fenêtre de 30 jours) ; un rôle sans aucun fait sur 30 jours n'a pas de ligne (le lecteur somme : absent = 0).

## Dette laissée derrière

Ce qu'on a consciemment choisi de ne pas faire, et ce qu'il faudra reprendre.

| Quoi | Pourquoi reporté | Chantier de suivi |
|---|---|---|
| | | |

## Clôture

| | |
|---|---|
| **Livré le** | AAAA-MM-JJ |
| **PR** | |
| **ADR produits** | |
| **UDR produits** | |
