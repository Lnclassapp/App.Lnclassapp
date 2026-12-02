# Journal — Tableau de bord AARRR de l'équipe

> Rempli **pendant** le chantier, pas reconstitué à la fin. C'est ici que se capitalise ce qui ne rentre ni dans un ADR ni dans un commit.

## Décisions prises en cours de route

| Date | Décision | Pourquoi | Promue en ADR ? |
|---|---|---|---|
| 2026-12-02 | Écran réservé à l'équipe, aucune version direction | Décision du porteur | Non (UDR) |
| 2026-12-02 | Attribution au premier contact, gardée « toujours » : cookie signé 400 j renouvelé (plafond Chrome), puis colonnes sur le compte | Décision du porteur ; plafond navigateur documenté | Oui (attribution-premier-contact) |
| 2026-12-02 | Un journal unique `analytics_events` + agrégats quotidiens, contexte `analytics` | Aucun outil externe ; écran ≤ 400 ms à 10× le volume | Oui (journal-evenements-analytics) |

## À trancher

> Décisions laissées ouvertes ou tranchées par défaut par un agent, en attente du porteur. Relevées chaque jour à 12 h par la boîte de décisions (`docs/workflows/contrat-de-session.md`). Le porteur coche `[x]` et écrit sa réponse à la suite.
> Format d'une entrée : `- [ ] AAAA-MM-JJ · <slug ou PR> · <question> — appliqué : <option> ; autres : <options> ; recommandé : <option>`.

Les sept décisions ouvertes du cadrage sont dans `plan.md` § Décisions ouvertes (posées avant le lancement des lots).

## Retouches

> Les retouches de ce chantier après sa livraison ([`retouche.md`](../../workflows/retouche.md)) : `- AAAA-MM-JJ · #<PR> · <ce qui change>`

- …

## Ce qui a dérapé

Les impasses, les hypothèses fausses, le temps perdu et sa cause. **Cette section est la plus utile du fichier** : c'est la seule trace de ce qu'il ne faut pas refaire.

- …

## Ce qu'on a appris sur la codebase

- Pas de table d'ouvertures d'app : seulement `users.app_opened_at` / `android_opened_at` (une date par canal).
- Aucune notion de semestre dans la facturation : carte à 10 000 F valable jusqu'au 2027-07-31, accès gratuit 7 jours (`Entities::Billing::Access`).
- Postgres 18, `schema.rb` (pas `structure.sql`), Solid Queue, fuseau Africa/Abidjan (UTC+0).
- Un journal d'audit existe (`audit_log:` injecté par kwarg) : modèle du port du journal d'événements.

## Dette laissée derrière

Ce qu'on a consciemment choisi de ne pas faire, et ce qu'il faudra reprendre.

| Quoi | Pourquoi reporté | Chantier de suivi |
|---|---|---|
| Médaille Bronze sur une copie quasi vide (à vérifier : participation voulue ou défaut) | Hors périmètre, constat de l'inventaire | `/bugfix` à ouvrir |
| Fil d'activité de la direction sans séances d'exercice | Hors périmètre | `/feature` ou `/bugfix` à ouvrir |
| `ClassAdoptionQuery` sans écran | Hors périmètre | à rattacher à un écran ou à supprimer |
| Table `growth_visits` plus écrite après le Lot B | Lue par la reprise ; retrait après | `/refactor` de suivi |
| Durée d'une séance : aucune colonne (calcul `completed_at − started_at`, séance reprise comptée en entier) | Règle à fixer au Lot A, à relire | notée au Lot A |

## Clôture

| | |
|---|---|
| **Livré le** | AAAA-MM-JJ |
| **PR** | |
| **ADR produits** | |
| **UDR produits** | |
