# Fiche — Copie chiffrée de la base hors du serveur

| | |
|---|---|
| **Type de cycle** | feature |
| **Statut** | en pause — le porteur arrête la copie par e-mail pour le moment (2026-12-31) ; rien n'est fusionné ni déployé, l'envoi réel vers Gmail n'a jamais été essayé |
| **Ouvert le** | 2026-12-31 |
| **Poids** | risqué |

## Problème

Les sauvegardes de nuit sont sur le même serveur que la base, et celle de Hostinger chez le même hébergeur. Le porteur veut une copie ailleurs : chaque semaine, dans sa boîte Gmail (accord du 2026-12-31).

## Risque

La copie contient les données d'élèves, mineurs compris.

- **Boîte lue par un tiers** : la copie est chiffrée sur le serveur ; la clé n'est pas dans la boîte.
- **Service d'envoi piraté** : il ne voit que des fichiers chiffrés.
- **Clé perdue** : la copie est illisible.
- **Panneau Hostinger piraté** : la clé et le mot de passe d'envoi y sont lisibles.
- **Panne muette** : un retard ouvre un ticket.

Décision : ADR-0140, amendée.

## Critères d'acceptation

1. Étant donné une sauvegarde de nuit, quand la dernière copie a 7 jours, alors une nouvelle part, chiffrée, vers la seule boîte du porteur.
2. Étant donné une base trop lourde pour un e-mail, quand la copie part, alors ses parties réunies redonnent la base à l'identique.
3. Étant donné un envoi coupé au milieu, quand il reprend, alors seules les parties restantes partent.
4. Étant donné un réglage absent ou mal formé, quand le service tourne, alors rien ne part et le journal dit pourquoi, sans secret.
5. Étant donné une sauvegarde de nuit absente, vieille ou illisible, quand la copie doit partir, alors rien ne part.
6. Étant donné une copie en retard, quand le contrôle du jour passe, alors un seul ticket est ouvert.

## Hors périmètre

- Les sons et les images, trop lourds.
- Une copie chaque jour : jusqu'à 7 jours de perte possibles.
- Une base compressée de plus de 170 Mo : la copie s'arrête et le signale.
