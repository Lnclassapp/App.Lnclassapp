# Memo — L'app installée s'ouvre sans attendre le serveur

| | |
|---|---|
| **Type de cycle** | optimisation |
| **Statut** | livré (PR ouverte) |
| **Ouvert le** | 2026-12-03 |
| **Branche** | `perf/demarrage-app` |
| **Programme** | — |

---

## Le problème

Le porteur constate (PWA sur Android, environnement Develop) qu'un toucher sur l'icône de l'app installée met longtemps à afficher quelque chose. Deux causes tiennent à l'app, en production comme sur Develop :

1. L'icône ouvre `/?source=app`, que le serveur renvoie vers l'accueil du compte : **deux allers-retours** avant la page.
2. Le programme d'arrière-plan est « réseau d'abord » sans délai : **écran blanc** jusqu'à la réponse complète du serveur, même quand l'accueil est déjà gardé sur le téléphone (accueil élève, ADR-0133 §4.1).

Sur Develop s'y ajoutent des causes d'hébergement, hors de ce chantier : priorité CPU basse (`cpu_shares: 256`, un cœur au plus, partagé avec Staging), semis en tâche de fond après chaque déploiement (16 min 36 s mesurées le 2026-11-21), assets renouvelés à chaque déploiement.

## Mesure

La durée en secondes n'a pas pu être prise : la session cloud n'atteint ni `lnclass.ci` ni `app-develop.lnclass.com` (réseau restreint). La métrique retenue est le **nombre d'allers-retours au serveur avant que la page s'affiche**, qui ne dépend pas du réseau ; chaque aller-retour coûte une latence mobile entière (souvent 300 ms à plus d'1 s en 3G/4G), plus le temps du serveur.

| Métrique | Contexte | Avant | Cible | Après | Comment mesurée |
|---|---|---|---|---|---|
| Allers-retours avant la page, élève, accueil déjà ouvert | 2e lancement et suivants | 2 (`/` → 302 → `/student`) | 0 | **0** | `page_cache.test.js` : appels au réseau comptés |
| Idem, enseignant, accueil déjà ouvert | 2e lancement et suivants | 2 | 0 | **0** | idem (accueil gardé, décision du porteur du 2026-12-03) |
| Idem, équipe, direction (accueil jamais gardé, ADR-0133 §4.1) | 2e lancement et suivants | 2 | 1 | **1** | idem |
| Idem, premier lancement ou après déconnexion | — | 2 | 2 | 2 | idem |

À confirmer sur téléphone (chronomètre, icône → page lisible), en production, après la fusion : voir `## À trancher`.

## Le correctif

- **Programme d'arrière-plan** (`app/views/pwa/service-worker.js`) : retient l'accueil où `/` a renvoyé ; au lancement suivant, redirection locale vers cet accueil ; l'accueil gardé est servi tout de suite, marqué `lnclass-launch-served`.
- **Page** (`offline-launch`) : retire `source=app` de l'adresse ; une page servie au lancement se recharge au serveur par une visite Turbo en remplacement (la page gardée reste à l'écran pendant ce temps).
- **Serveur** (`RecordsAppOpen`) : l'ouverture est datée sur toute page d'un compte connecté qui porte `source=app`, et plus seulement sur `/`. Une seule fois par lancement.
- Décision : ADR-0133 §4.3 et §4.7 amendés, ADR-0082 §4.3 annoté.

- **Accueil enseignant** gardé sur le téléphone (`keep_offline only: :show`), comme l'accueil élève.

## Hors périmètre

- Les ressources de l'environnement Develop (CPU, semis après déploiement).
- Garder les accueils de l'équipe et de la direction : exclus par ADR-0133 §4.1 (menace P6).
- Le temps de rendu des accueils côté serveur.

## À trancher

- [x] **Accueil enseignant gardé sur le téléphone** : tranché par le porteur le 2026-12-03, oui. C'était déjà dans la liste de l'ADR-0133 §4.1 (Lot E) ; seul l'accueil est ajouté, ses autres pages (classe, fiche d'élève, suivi, résultat) restent au Lot E.
- **Chiffre en secondes** : à prendre sur un téléphone en production, avant et après, ou depuis une session qui atteint `lnclass.ci`.
