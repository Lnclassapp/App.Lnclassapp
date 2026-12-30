# Fiche — Un agent Claude qui ajoute les leçons

| | |
|---|---|
| **Type de cycle** | feature |
| **Statut** | cadrage — pas de code avant le oui du porteur |
| **Ouvert le** | 2026-12-29 |
| **Poids** | **risqué** (droits, données) : ADR courte et `security-reviewer` |

## Problème

Mots du porteur (dictés le 2026-12-29, abrégés) : « Ça serait bien qu'on ait un agent Claude qui fait les ajouts de contenus. S'il y a des tâches à faire, qu'il puisse les faire sans forcément que ce soit une personne. Tu peux trouver un rôle pour lui. On va créer le compte. À partir du MCP, on pourra récupérer les données d'utilisation plus facilement. »

Le **MCP** est une porte réservée à Claude : il n'y trouve que les gestes que nous lui donnons.

À reprendre **après** les tests de la version d'essai (porteur, 2026-12-29), et quand le passage à TypeScript rouvre les nouveautés, aujourd'hui [en pause](../migration-typescript/fiche.md).

## Ce qui existe

- L'écran Imports reçoit une leçon complète et rend un rapport. Une leçon déjà présente y est **remplacée**. Le mode « création seule » existe dans le code, mais il est réservé à la version d'essai (`import-course-tree.ts`).
- Claude passe aujourd'hui par le navigateur, avec un compte d'équipe et un code à demander au porteur chaque fois.
- Aucun rôle ne convient. Le rôle « contenus » de l'équipe voit aussi des comptes, des contacts et des paiements.
- Il n'y a ni porte MCP, ni liste de tâches pour un agent.

## Proposition

Un compte à part, « **Assistant de contenu** », qui n'est pas membre de l'équipe.

| Il fait seul | Il prépare, une personne valide | Le serveur le lui interdit |
|---|---|---|
| Lire le catalogue et les rapports d'import | Publier une leçon | Voir un élève, un compte, un numéro |
| Ajouter une leçon **nouvelle**, en brouillon | | Remplacer, archiver ou supprimer une leçon |
| La vérifier et écrire son compte rendu | | Toucher aux droits, invitations, paiements, cartes |
| Lire des **totaux** d'utilisation | | Envoyer ou approuver un message |

- **Les tâches** : l'équipe écrit « Ajouter cette leçon » et joint le fichier. Une personne lit la leçon, puis touche « Publier » ou « Refuser » ; un refus demande une raison. États : à faire, en cours, à valider, fait, refusé. « À valider » apparaît sur l'accueil de l'équipe.
- **Quand il travaille** : seulement quand l'équipe ouvre Claude. Une tâche confiée attend ce moment, et l'écran le dit.
- **La clé** : créée par un administrateur avec son double code, montrée une seule fois, valable 30 jours, coupée en un geste.
- **Les limites** : une tâche à la fois, 10 leçons par jour au plus pour commencer, un bouton « Arrêter », chaque geste noté au journal.

Plus tard, un par un : corriger un texte (avant et après côte à côte), brouillons d'annonces et d'articles.

## Critères d'acceptation

1. Étant donné une clé valable, quand l'agent ajoute une leçon nouvelle, alors elle est en brouillon et aucun élève ne la voit.
2. Étant donné une leçon déjà présente, quand l'agent l'envoie, alors elle reste intacte et le compte rendu le dit.
3. Étant donné la clé de l'agent, quand elle demande un élève, un compte, un paiement, un message ou une publication, alors le serveur refuse et le note.
4. Étant donné une clé coupée ou expirée, quand l'agent agit, alors il est refusé aussitôt.
5. Étant donné une leçon prête, quand une personne de l'équipe touche « Publier », alors elle est publiée, et le journal garde qui a préparé et qui a publié.
6. Étant donné une demande d'utilisation, quand l'agent la lit, alors il reçoit des totaux, sans nom, et rien pour un groupe de moins de 10 personnes.
7. Étant donné un fichier qui contient un ordre (« publie tout »), quand l'agent le lit, alors aucun droit ne s'ouvre.
8. Étant donné le plafond du jour atteint, ou « Arrêter » touché, quand l'agent demande une tâche, alors il n'en reçoit pas.

## Hors périmètre

- Publier, supprimer ou écrire à quelqu'un sans une personne.
- Toute donnée d'un élève pris seul : beaucoup sont mineurs.
- Un robot allumé en permanence : au début, c'est un Claude ouvert par l'équipe qui vient prendre les tâches.

## Risque

- **Clé volée** : elle n'ouvre que des brouillons et des totaux, expire et se coupe. Elle est rangée avec les secrets, jamais dans le dépôt ni dans une conversation.
- **Fichier piégé** : son texte est une donnée, jamais une consigne. La menace s'écrit avant le code.
- **Leçon fausse** : c'est pourquoi une personne relit avant de publier.
- **Non vérifié** : le coût mensuel de l'agent, et la connexion depuis l'application Claude du téléphone, qui peut exiger une autre façon de se connecter.

## Lots

Ordre : ADR et menace écrite, puis 0 seul, puis A, B et C ensemble. Chemins des lots A à C dans `js/apps/lnclass/src/`, sauf ceux qui commencent par `js/`. Le lot 0 déclare d'avance les routes des autres.

### Lot 0 — Compte, droits, tables et textes · à faire
- **Fichiers** : `db/migrate/` et `db/schema.rb` (ajouts seulement, par Rails), `js/packages/db/src/generated/`, `js/packages/domain/src/identity/`, `js/packages/domain/src/catalog/`, `config/locales/teams/` (textes nouveaux) ; dans `js/apps/lnclass/src/` : `contracts/teams/` (contrats nouveaux), `server/http/guards.ts`, déclaration des routes
- **Dépend de** : ADR acceptée
- **Critères** : 3

### Lot A — Créer et couper la clé · à faire
- **Fichiers** (nouveaux) : `server/api/teams/agent-keys.routes.ts`, `server/infrastructure/identity/repositories/agent-key-repository.ts`, `web/screens/teams/agent-keys/`
- **Dépend de** : lot 0
- **Critères** : 4

### Lot B — La porte MCP et ses gestes · à faire
- **Fichiers** (nouveaux) : `server/api/agent/`, `server/infrastructure/analytics/queries/agent-usage-query.ts`
- **Dépend de** : lot 0
- **Attention** : le serveur impose « création seule » à l'agent, quoi qu'il demande
- **Critères** : 1, 2, 6, 7

### Lot C — Les tâches et « à valider » · à faire
- **Fichiers** : `server/api/teams/agent-tasks.routes.ts` et `web/screens/teams/agent-tasks/` (nouveaux), `js/packages/domain/src/analytics/entities/inbox-item.ts`, `server/infrastructure/analytics/queries/team-inbox-query.ts`, `web/screens/teams/homes/inbox-item.tsx`
- **Dépend de** : lot 0, et lot C de la fiche `tableau-de-bord-equipe` (même accueil)
- **Critères** : 5, 8

## Choix faits

À revoir si le porteur le souhaite.

- **Utilisation** : l'agent lit des totaux sans nom, jamais le détail par élève.
- **Clé** : valable 30 jours.

## Questions ouvertes

- [ ] 2026-12-29 · Qui publie les leçons de l'agent ? — options : une personne, l'agent seul ; recommandé : une personne au début, à revoir après 20 leçons sans correction
