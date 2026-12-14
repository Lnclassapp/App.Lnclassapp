# Pilote de livraison

Tester ce flux sur une retouche, un bugfix et une feature à plusieurs lots, puis suivre un train complet. Les dates se notent en heure d'Abidjan (UTC).

## 1. Supprimer les doubles lancements

Le mandat détermine la sortie. Pour un cadrage seul, livrer les documents. Pour un mandat d'exécution, avancer sur les lots autorisés et regrouper les seuls arbitrages bloquants. Continuer sur les lots indépendants.

Le pilote ouvre la PR intégratrice vers `Develop` dès que le cadrage ou le socle permet de la créer, s'assigne et renseigne pour chaque lot le responsable, la branche et la PR dans [l'état du chantier](../chantiers/_TEMPLATE/etat.md). Avant de lancer un agent de lot, le pilote crée sa branche distante à partir du SHA du socle par la commande ci-dessous. `branche_lot` désigne le nom complet sans `refs/heads/` et `sha_socle` le SHA du commit. Le worktree local est ensuite créé depuis cette branche.

```bash
gh api --method POST repos/Lnclassapp/App.Lnclassapp/git/refs \
  -f ref="refs/heads/${branche_lot}" -f sha="${sha_socle}"
```

Une branche déjà réservée reste au responsable indiqué dans l'état. Si la création est refusée, vérifier l'état, la PR et le responsable avant toute reprise. Un transfert identifie le nouveau responsable et le SHA de départ. Le responsable précédent termine son intervention avant le transfert. Pour une retouche exécutée directement, la fiche indique la branche de chantier et sa PR cible.

Vérifier les dépendances de fichiers, de contrats, d'événements et de données. Intégrer les lots par la PR de chantier.

## 2. Simplifier le relais

Le [modèle d'état](../chantiers/_TEMPLATE/etat.md) fournit quatre lignes pour reprendre un lot. Garder le lot, la PR et le SHA, le lien vers la preuve, la prochaine action et son responsable, puis le blocage éventuel. Référencer les critères d'acceptation depuis le plan. Vérifier les références sur GitHub en reprise.

## 3. Accélérer le train

Le créneau pilote est **16 h à Abidjan du lundi au vendredi**. Le pilote du train sélectionne les changements prêts, consulte le relevé et décide de l'ouverture ou de la promotion. Garder la [recette et les protections existantes](../guide/conventions.md#le-flux-des-branches-longues).

Sur une PR touchant du Ruby applicatif, `bin/ci-quiet` mesure la couverture des fichiers touchés. Un écart que la suite unitaire entière confirme bloque la PR (ADR-0137 §8). La couverture du train garde son seuil.

## 4. Automatiser la collecte

Le workflow **Suivi des livraisons** produit à 16 h en semaine et à la demande un résumé Actions et un JSON sur les 14 derniers jours. Il lit GitHub sans publier de commentaire ni modifier les PR. Le créneau planifié prend effet lorsque le workflow est disponible sur la branche par défaut.

| Indicateur | Calcul |
|---|---|
| Trains verts au premier passage | Premières tentatives de CI terminées associées aux PR vers `Staging`. Une première tentative annulée compte comme non verte. Les exécutions sans PR associée sont affichées séparément. |
| Part des chantiers ayant attendu plus de 24 h | Chantiers identifiables dans les en-têtes de PR, dont la dernière fusion retenue vers `Develop` a au moins 24 h. L'attente va jusqu'au premier déploiement automatique réussi sur `main` contenant cette fusion, ou jusqu'au relevé. Les redéploiements manuels sont hors de cet indicateur. |
| Preuves et statuts PR | Horodatage GitHub, SHA de tête et ligne de preuve déclarée dont le SHA correspond à cette tête. Une preuve d'une autre tête est obsolète. |
| Recette, approbation et validation métier | Déclarations explicites dans la PR de promotion, avec heure UTC, responsable et lien. Champs `recette_staging`, `approbation_promotion` et `verification_production`. Une valeur vide reste non renseignée. |

Consigner dans la PR de promotion le SHA effectivement déployé, le run, le résultat du parcours métier visé et la cible de retour arrière. Le relevé distingue ces déclarations des résultats automatiques de GitHub. Suivre les lectures du cache à partir des exports d'usage disponibles et les doubles lancements depuis l'état des chantiers.
