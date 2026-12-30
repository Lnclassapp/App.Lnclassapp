# Fiche — Fichiers et sauvegardes sur le serveur Hostinger

| | |
|---|---|
| **Type de cycle** | bugfix |
| **Statut** | livré |
| **Ouvert le** | 2026-12-30 |
| **Poids** | risqué |

## Problème

Le stockage R2 de Cloudflare n'est pas activé sur le compte du porteur : la sauvegarde de nuit ne peut pas y écrire, et les sons et images de la production n'ont pas d'endroit où aller. Le porteur ne veut pas de Cloudflare pour le stockage tant que le projet reste petit (décision du 2026-12-30). Les fichiers et les sauvegardes restent donc sur le serveur Hostinger.

## Critères d'acceptation

1. Étant donné la production, quand un son ou une image est téléversé, alors il est gardé sur un volume du serveur, qui survit aux déploiements.
2. Étant donné un stockage local sans volume déclaré, quand la production démarre, alors elle refuse de démarrer.
3. Étant donné une nuit normale, quand la sauvegarde passe, alors elle contient la base et tous les fichiers, et un fichier inchangé ne prend pas de place en plus.
4. Étant donné des sauvegardes de plus de 7 jours, quand une nouvelle réussit, alors elles seules sont effacées ; si le disque est presque plein, elles partent d'abord, jamais la plus récente.
5. Étant donné une base illisible ou un disque plein à 85 %, quand la sauvegarde passe, alors elle échoue visiblement, garde la plus récente et réessaie toutes les 10 minutes. Un dump qui ne se relit pas en entier est un échec.
6. Étant donné un fichier resté sur l'ancien stockage (R2, éteint), quand on l'ouvre, alors la réponse est « introuvable » (404), jamais une erreur 500 ; le supprimer ou le remplacer fonctionne, et le journal garde la trace.
7. Étant donné un déploiement, quand il part, alors il ne lit plus aucun secret R2.

## Hors périmètre

- Récupérer les fichiers déjà envoyés sur R2 : illisibles tant que R2 est éteint, leurs références restent en base. À renvoyer depuis les écrans, ou à relire si R2 est activé.
- Une copie quotidienne hors du serveur.

## Risque

Revenir à une version d'avant ce chantier demande une procédure à part (guide du retour arrière).

Données : la sauvegarde est sur le même serveur que la base. Si le serveur est perdu, il ne reste que la sauvegarde hebdomadaire de Hostinger, donc jusqu'à une semaine de perte. Décision : ADR-0140, amendement du 2026-12-30.

## Vérifié en production

Déployé le 2026-12-30 (révision `9f0fffc9`) : application, base et sauvegarde en bonne santé, première sauvegarde réussie à 14 h 50 UTC. Restauration non essayée sur le serveur de production.
