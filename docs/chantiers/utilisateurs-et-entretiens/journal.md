# Journal — Utilisateurs et entretiens

> Rempli **pendant** le chantier, pas reconstitué à la fin. C'est ici que se capitalise ce qui ne rentre ni dans un ADR ni dans un commit.

## Décisions prises en cours de route

| Date | Décision | Pourquoi | Promue en ADR ? |
|---|---|---|---|
| 2026-12-10 | Suivi d'entretien dans le contexte `analytics`, pas `crm` | Il porte sur un utilisateur ; son effacement suit celui des données d'usage, sans nouveau port dans l'anonymisation | Oui, ADR-0157 |
| 2026-12-10 | « Jour actif » de l'onglet = au moins une trace (fait du journal ou temps passé) | Le fait `active_day` du Cockpit ignore l'enseignant qui consulte et la direction | Non (UDR) |
| 2026-12-10 | Une notification envoyée (`push_sent`) ne fait pas un jour actif | Le fait est écrit au nom du destinataire sans qu'il ait rien fait : les décrocheurs passaient pour actifs | Non |
| 2026-12-10 | `UserInterviewPort#save(interview:)` en argument nommé | Le test de forme des ports l'impose ; port regelé avant le Lot C | Non |
| 2026-12-10 | Lot R : `UserInterviewRepository#save` écrit colonne par colonne (dates et notes non nil seulement, plus auteur et instant) ; port inchangé | Deux équipiers simultanés : une entité lue avant l'écriture de l'autre n'efface plus son étape ; `""` reste l'effacement voulu des notes | Non |
| 2026-12-10 | Lot R : étape `notes` sans texte → `:invalid` avec `errors[:step] == :notes_required` (aucun message sous le champ) | Le message du champ dit « 2 000 caractères au plus » : trompeur pour une saisie absente ; la fiche revient en 422 | Non |

## À trancher

> Décisions laissées ouvertes ou tranchées par défaut par un agent, en attente du porteur. Relevées chaque jour à 12 h par la boîte de décisions (`docs/workflows/contrat-de-session.md`). Le porteur coche `[x]` et écrit sa réponse à la suite.
> Format d'une entrée : `- [ ] AAAA-MM-JJ · <slug ou PR> · <question> — appliqué : <option> ; autres : <options> ; recommandé : <option>`.

- [ ] 2026-12-10 · utilisateurs-et-entretiens · Seuils des segments — appliqué : gros utilisateur = 10 jours actifs ou plus sur 30 j ; actif = au moins un jour actif sur les 7 derniers ; inactif = dernier jour actif il y a 14 j ou plus ; jamais activé = aucune trace et inscrit depuis moins de 90 j ; autres : gros = 15 jours ou top 10 % ; recommandé : appliqué
- [ ] 2026-12-10 · utilisateurs-et-entretiens · Texte de l'invitation WhatsApp — appliqué : « Bonjour <prénom>, c'est <équipier> de l'équipe Lnclass… accepterais-tu un appel de 15 minutes cette semaine ? » (vouvoiement pour enseignants et directions) ; autres : texte fourni par le porteur ; recommandé : appliqué, à relire
- [ ] 2026-12-10 · utilisateurs-et-entretiens · Conservation du temps passé — appliqué : 90 jours, comme le journal d'usage ; autres : 400 jours (comparer d'une année sur l'autre) ; recommandé : 90 jours
- [ ] 2026-12-10 · utilisateurs-et-entretiens · Composition des « 10 à appeler » — appliqué : 4 gros utilisateurs, 3 nouveaux, 3 décrocheurs, par rôle choisi, stable sur la semaine, sans les personnes interviewées ni sans numéro ; autres : tous rôles mélangés ; recommandé : appliqué
- [ ] 2026-12-10 · utilisateurs-et-entretiens · Code d'échec de `write_notes` au-delà de 2 000 caractères — appliqué : `Shared::Result.failure(:invalid, errors: { notes: :too_long })` (`:notes_too_long` n'est pas dans `Shared::Result::ERROR_CODES`, fichier partagé hors lot) ; autres : ajouter `:notes_too_long` à `ERROR_CODES` ; recommandé : appliqué (les lots C testent `code == :invalid` et `errors[:notes] == :too_long`)
- [ ] 2026-12-10 · utilisateurs-et-entretiens · Place de l'onglet — appliqué : après « Contenus », avant « Support et santé » ; autres : en dernier ; recommandé : appliqué
- [ ] 2026-12-10 · utilisateurs-et-entretiens (Lot B) · Envoi des filtres au changement — appliqué : contrôleur Stimulus existant `search` (`change->search#submit`, bouton « Filtrer » masqué par JavaScript, visible sans) ; l'UDR cite `autosubmit#submit`, qui n'existe pas (`autosubmit` sert au code à 6 chiffres) ; autres : ajouter un contrôleur `submit-on-change` ; recommandé : appliqué
- [ ] 2026-12-10 · utilisateurs-et-entretiens (Lot B) · Jour actif et faits émis par le système — appliqué : tout fait du journal portant le compte compte comme trace (y compris `push_sent`, `reminder_sent`), comme écrit dans le plan ; autres : exclure les faits que le compte n'a pas provoqués ; recommandé : à mesurer sur des données réelles avant de changer
- [ ] 2026-12-10 · utilisateurs-et-entretiens (Lot B) · Pagination — appliqué : la barre « Page n sur m » ne s'affiche qu'à partir de deux pages ; autres : toujours l'afficher ; recommandé : appliqué
- [ ] 2026-12-10 · utilisateurs-et-entretiens (Lot C) · `push_sent` dans « Dernières actions » — appliqué : affiché « A reçu une notification » (fait vrai, pas une action de la personne ; il ne fait pas un jour actif) ; autres : le masquer comme `active_day` ; recommandé : appliqué
- [ ] 2026-12-10 · utilisateurs-et-entretiens (Lot C) · Prénoms du lecteur et du dernier modificateur — appliqué : un petit dépôt de lecture `Repositories::Analytics::UserNameRepository` passé au use case `ShowUser` (le port gelé `UserUsageReadPort` n'est pas élargi) ; autres : ajouter `first_names` au port ; recommandé : appliqué
- [ ] 2026-12-10 · utilisateurs-et-entretiens (Lot C) · « Entretien fait » avec notes vides — appliqué : les notes déjà écrites sont conservées (seul « Enregistrer les notes » peut les vider) ; autres : vider les notes ; recommandé : appliqué
- [ ] 2026-12-10 · utilisateurs-et-entretiens (Lot C) · Lien retour de la fiche — appliqué : « ← Élèves / Enseignants / Directions » (liste du rôle de la personne) au lieu du « ← Utilisateurs » de l'UDR ; autres : « ← Utilisateurs » ; recommandé : appliqué
- [ ] 2026-12-10 · utilisateurs-et-entretiens (Lot C) · Lecture de la fiche en échec — appliqué : 500 avec l'en-tête, les onglets et la phrase d'erreur du Cockpit (comme la liste) ; autres : page d'erreur générale ; recommandé : appliqué

## Retouches

> Les retouches de ce chantier après sa livraison ([`retouche.md`](../../workflows/retouche.md)) : `- AAAA-MM-JJ · #<PR> · <ce qui change>`

- …
- 2026-12-10 · #863 · carte « à appeler » : le titre annonce le nombre réel de personnes (plus de « 10 » au-dessus de « 3 seulement »)
## Ce qui a dérapé

Les impasses, les hypothèses fausses, le temps perdu et sa cause. **Cette section est la plus utile du fichier** : c'est la seule trace de ce qu'il ne faut pas refaire.

- …

## Ce qu'on a appris sur la codebase

Découvertes sur du code existant, pièges, dépendances non documentées.

- …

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
