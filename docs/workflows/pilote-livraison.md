# Pilote de livraison

Tester ce flux sur une retouche, un bugfix et une feature à plusieurs lots, puis suivre un train complet. Les dates se notent en heure d'Abidjan (UTC). Le responsable du chantier tient son état et le pilote du train relève les jalons de promotion.

## 1. Supprimer les doubles lancements

- Lire le mandat. Une demande de cadrage s'arrête aux livrables de cadrage. Une demande d'exécution couvre les lots prévus, sous réserve des décisions bloquantes signalées au porteur. Ouvrir les questions bloquantes en une seule demande quand c'est possible.
- Avant le départ, indiquer dans l'état du chantier qui prend chaque lot, sa branche et la PR de chantier. Réserver chaque lot une fois et vérifier les sessions ou branches actives avant de relancer. Quand une PR existe, appliquer la règle du pilote GitHub.
- Déclarer les dépendances de fichiers, de contrats, d'événements et de données. Faire converger les branches de lot vers la branche du chantier et sa PR vers `Develop`. Un changement de responsable se note avec le SHA du relais.

## 2. Simplifier le relais

S'appuyer sur le [contrat de session](contrat-de-session.md) et l'[état du chantier](../chantiers/_TEMPLATE/etat.md). Un brief de reprise tient sur les références au lot, à la branche et au SHA vérifié, au verdict disponible et à la prochaine action avec son responsable. Lier les critères et les portes de sortie du cycle. Réserver les sessions longues aux arbitrages qui le demandent et clôturer chaque vague avec l'état à jour.

## 3. Accélérer le train

- À la preuve PR, relever le résultat des tests et les écarts signalés par `bin/ci-quiet` pour les fichiers touchés. Lorsque le signal existe, écrire un verdict bref et nommer les écarts qui restent à examiner. La couverture partielle reste informative. La couverture complète du train conserve son rôle.
- Le pilote de livraison fixe un créneau de train pour le pilote et note les changements prêts qui attendent plus de 24 h, avec leur raison. La recette Staging et l'autorisation de promotion précèdent la production selon le [workflow en vigueur](../guide/conventions.md#le-flux-des-branches-longues).
- Vérifier le SHA déployé, la santé du service et un parcours métier concerné. Garder le lien du run et le SHA de retour arrière dans la PR de train.

## 4. Mesurer avant d'automatiser

| Mesure | Source |
|---|---|
| Doubles lancements, confirmations générales répétées et reprises de contexte | État du chantier et journaux de session accessibles |
| Tokens d'entrée, de sortie et lectures du cache | Export du modèle, ventilé par rôle et type de chantier |
| Train vert au premier passage et catégorie des échecs | Historique GitHub Actions de la PR de train |
| Part des chantiers en attente plus de 24 h | Temps écoulé entre la fusion sur Develop et le déploiement production vérifié |
| Recette Staging, approbation, déploiement et vérification métier | Heure, responsable et lien dans la PR de promotion ou l'état du chantier |

Le temps écoulé, les heures de travail cumulées et l'attente identifiée se relèvent séparément. Une valeur inaccessible reste « non mesurée ». Pour les lots parallèles, fusionner les intervalles qui se chevauchent lorsqu'on calcule un temps écoulé.

Après le pilote, utiliser les événements GitHub et la sortie existante de `bin/ci-quiet` pour automatiser la collecte validée. Les verdicts doivent rester liés à la tête testée et à leurs entrées.
