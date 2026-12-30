# Inventaire — Mesures et compatibilité

> Relevé du 2026-12-28, sur la branche `main` (6140d68b). Machine de test : 4 vCPU, serveur et PostgreSQL 16 limités à 2, Node 22.24, réseau et téléphone **émulés**. Ce n'est ni le VPS, ni un vrai téléphone, ni la stack finale (Node 26, PostgreSQL 18). Comparer les candidats entre eux, pas les valeurs absolues.

## 1. Ce qu'il y a à porter

| Élément | Nombre |
|---|---|
| Écrans, hors guide de style | environ 206 : équipe 95, enseignant et direction 29, élève 28, connexion et comptes 25, public 15, salles de révision 14 |
| Use cases · droits · ports · entités · DTO | 198 · 80 · 98 · 206 · 47 |
| Requêtes de lecture | environ 165 |
| Tâches planifiées · classes de tâches | 15 · 27 |
| Déclarations de limite de débit | 41 |
| Cadres Turbo | 130 |
| Tables | 115, dont 96 métier |
| Contraintes `check` · clés étrangères · index hors clé primaire | 168 · 192 · 366 |
| Tests Ruby | environ 11 600, dont 172 fichiers de tests navigateur |

## 2. Poids sur le téléphone

Même mini-app de deux écrans partout, premier chargement, gzip. « Utilisable » : processeur ralenti 6 fois, 3G lente, médiane de 5 passages.

| Candidat | JS, écran d'exercice | Utilisable |
|---|---|---|
| Hono, sans framework client | 0,6 Ko | 4,2 s |
| SvelteKit 3.7 | 40 Ko | 5,1 s |
| **TanStack Start 1.170 (retenu)** | **114 Ko** | **6,6 s** |
| React Router 8.5 | 115 Ko | 6,6 s |
| Next.js 16.5 | 138 Ko | 7,3 s |

- Exercice actuel de Rails, élève connecté : 387 à 430 Ko, dont 156 de JS, 140 à 182 de polices et 47 de logo. Non comparable aux mini-apps, qui n'ont ni polices, ni logo, ni formules.
- Écrans embarqués dans l'app, sans réseau, processeur ralenti 6 fois : 432 ms avec React, 368 ms avec Svelte. Essai dans Chromium, pas dans une app Android.
- zod 4 ajoute 26 à 93 Ko selon la façon de l'importer ; zod/mini, 7 Ko.

## 3. Charge du serveur

Page d'exercice reconstituée avec les 24 requêtes SQL de Rails. Favorable au JS : ni droits, ni traductions, ni CSRF.

| Candidat | Processeur par page | Mémoire après charge |
|---|---|---|
| Rails tel quel | 14,7 à 16,2 ms | 476 à 512 Mo (PSS) |
| Rails, tâches dans le processus web | non mesuré à part ; débit plus bas de 9 à 16 % | 264 Mo (PSS), 270 Mo (RSS) |
| Next.js | 8,4 ms | 315 Mo (RSS) |
| React Router | 3,6 ms | 269 à 281 Mo (RSS) |
| **TanStack Start** | **2,7 ms** | **239 à 241 Mo (RSS)** |
| SvelteKit | 2,6 ms | 232 à 311 Mo (RSS) |
| Hono | 1,6 ms | 232 Mo (RSS) |

La vérification d'un PIN coûte environ 190 ms dans les deux langages : la migration n'allège pas la connexion.

## 4. Compatibilité avec les secrets de Rails

Prouvé avec des **clés factices**, dans les deux sens : 26 contrôles sur 26 en Node, 17 sur 17 en Rails. Reste à refaire avec les vrais secrets sur une copie de la base.

| Élément | Piège à connaître |
|---|---|
| PIN (bcrypt, coût 12) | Prendre `@node-rs/bcrypt` avec `{ cost: 12 }` ; `bcryptjs` bloque le serveur jusqu'à 2 s pour 10 connexions simultanées |
| Sessions en base | HMAC-SHA256 ; clé PBKDF2-SHA256, 1 000 tours, 64 octets, sel `lnclass-secrets` |
| Cookies signés | Signature en SHA-1 alors que la clé est dérivée en SHA-256 ; but `cookie.<nom>` ; double base64 |
| Cookies chiffrés | AES-256-GCM, sel `authenticated encrypted cookie`, 32 octets ; refuser tout tag qui ne fait pas 16 octets |
| Cartes d'activation | Trois autres secrets, 65 536 tours ; l'IV est le HMAC du texte clair ; ordre des clés du JSON à respecter |
| Double facteur | Même code que les cartes ; au-delà de 140 octets, Rails compresse |
| Jetons `message_verifier` | Enveloppe différente de celle des cookies |
| Paquet hors ligne | Contrôler les deux échéances : 30 jours dans le contenu, 365 pour l'enveloppe |
| Copies hors ligne en attente | Reproduire l'échappement de `<`, `>` et `&`, les décimaux (`0.5`, pas `0.5000`) et le tirage aléatoire de Ruby (MT19937). 300 empreintes identiques sur 300 |
| Images d'articles | Réécrire une fois les identifiants signés avec l'identifiant public |

**Non prouvé** : le jeton CSRF de Rails, les abonnements aux notifications existants, l'envoi réel d'une copie depuis un téléphone.

## 5. Base de données

| Outil | Résultat sur le schéma actuel |
|---|---|
| `pg_dump` rejoué dans une base vide | Aucune perte |
| kysely-codegen 0.20 | 117 tables typées ; les contraintes restent en SQL |
| drizzle-kit 0.31.11 | 71 instructions sur 674 échouent, 68 index absents |
| drizzle-kit 1.0.0-rc.6 | 5 index altérés sans avertissement |
| Prisma 7.10 | Perd les 168 contraintes `check` et 4 index |

Fixer `TZ=UTC` : sinon une date peut reculer d'un jour. Donner à dbmate un autre nom de table que `schema_migrations`, déjà pris par Rails.

## 6. Coutures entre espaces

Ce qui traverse les espaces et casserait une bascule naïve, lu dans le code :

- La déconnexion et le changement d'établissement sont dans le menu commun (`shared/navigation`).
- Le temps passé (`presence_controller.js`) part de toutes les pages avec un jeton CSRF Rails.
- Une assignation, une annonce ou une copie rendue déclenche tout de suite un envoi de notifications (`Gateways::Communication::PushPass`), en plus de la tâche planifiée.
- Les listes d'établissements et de classes sont des cadres chargés par des écrans de l'élève et de l'enseignant.
- `AnonymizeUser` efface une liste fermée de données : une table ajoutée n'est pas effacée d'office.
- Les mesures de santé viennent d'événements internes à Rails : elles ne voient rien d'un autre serveur.
- Caddy n'écrit pas de journal d'accès ; les requêtes se comptent donc dans chaque serveur.
- La fermeture d'une séance de révision est programmée à l'avance dans Solid Queue.
