# Plan — Salle de révision

[PRD](prd.md) · [ADR](../../decisions/adr/0153-acces-salle-de-revision.md) · [UDR](../../decisions/udr/0197-parcours-salle-de-revision.md) · [État](etat.md)

## Dépendances

```mermaid
flowchart TD
  S["0 · Socle"] --> A["A · Salles et invitations"]
  A --> B["B · Sujets et programmation"]
  A --> C["C · Annonces et Récré"]
  B --> D["D · Composition et clôture"]
  C --> D
  D --> E["E · Réponses et corrigé"]
```

| Lot | Surfaces et fichiers réservés | Dépend de | Test associé | Done quand |
|---|---|---|---|---|
| 0 · Socle et accès pilote | `config/routes.rb`, locales partagées, navigation Plus, contrats des salles et séances, règles d’accès et de ciblage | Cadrage intégré | Ciblage par classe ou niveau, règles d’accès, échéances serveur | L’entrée est visible aux acteurs éligibles et les contrats communs sont figés. |
| A · Salles et invitations | Parcours et persistance des salles, adhésions et invitations | 0 | Adhésion à Ma classe, invitation élève interétablissements, enseignant invité sans compte, expiration et révocation | Un élève ouvre Ma classe, crée une salle privée et y accueille un camarade et un enseignant invité. |
| B · Sujets et programmation | Ajout de sujet depuis la leçon, publication, programmation, page d’attente | A | Programmation par un élève, exercices Prépare interro et Prépare devoirs, sujet préparé par un membre, participation volontaire | La séance s’affiche aussitôt et un membre peut choisir d’y participer. |
| C · Annonces et Récré | Annonces, messages et réponses, modération et signalements | A | Annonce par un professeur affecté, limitation de débit, fermeture et reprise des échanges, droits de modération | La Récré est ouverte avant la composition, en lecture seule pendant celle-ci et rouverte ensuite. |
| D · Composition et clôture | Sujet figé, sauvegarde, minuterie, rappel et traitement de clôture | B et C | Arrivée tardive, changement d’écran, perte de réseau, concurrence à l’échéance, clôture répétée | Tous partagent l’heure de fin. La dernière réponse reçue avant l’échéance est figée même en l’absence de l’organisateur. |
| E · Réponses et corrigé | Comparaison par question, lecture des rendus, correction et publication | D | Visibilité avant et après échéance, profil absent, corrigés automatique et manuel, note individuelle privée | Les participants voient les réponses après clôture et consultent le corrigé une fois disponible. |

## Vérification de collision

Le Lot 0 détient les routes, locales communes, navigation, contrats et horloge de séance. A détient les adhésions et invitations. B détient les sujets et l’attente. C détient les annonces, la Récré et la modération. D détient l’écriture des rendus et la clôture. E détient la lecture collective et la publication des corrigés. Le Lot 0 relève les fichiers réels, attribue chaque fichier partagé à un propriétaire et confirme que B et C peuvent s’exécuter en parallèle. Les écritures du schéma sont séquencées.

## Portes de sortie

- [ ] Contrats et chemins communs figés dans le Lot 0.
- [ ] Critères du PRD rejoués sur le jeu standard. Captures à 390 px et sur ordinateur pour les écrans.
- [ ] Tests ciblés par lot. `bin/system-changed` pour les écrans concernés. Preuve `bin/ci-quiet` sur le head final de chaque PR de livraison.
- [ ] Décisions numérotées et index générés avant fusion du cadrage.
