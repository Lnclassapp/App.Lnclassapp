# Feuille de route — Passer Lnclass de Rails à TypeScript

> Programme cadré par la [fiche](fiche.md). Chiffres et pièges techniques : [inventaire](inventaire/mesures-et-compatibilite.md).
> Statut : **en production depuis le 2026-12-30** : Node sert tous les espaces, Rails est arrêté mais pas supprimé ([retour](../../guide/retour-arriere.md#8-passer-la-production-à-lapplication-typescript-et-revenir)). Phase 0 lancée le 2026-12-28 (oui du porteur, règle d'arrêt comprise). Le code de l'essai est dans [`js/`](../../../js/README.md).

## 1. La stack

**Un seul jeu d'écrans en TypeScript, servi par le site et installé sur le téléphone comme une app (PWA).**

> **Décision du porteur, 2026-12-28.** L'élève installe la PWA depuis le navigateur. Les apps Android et iPhone des magasins viennent plus tard, quand Lnclass pourra remplir les conditions de Google et d'Apple ([relevé Google](inventaire/google-play.md)).

| Couche | Choix | Pourquoi |
|---|---|---|
| Langage | TypeScript strict, Node 26 LTS | Un seul langage du téléphone au serveur |
| Écrans | React 19 + TanStack Start | Le profil le plus courant à recruter ; le même écran marche sur le site et dans l'app (prototype) |
| Serveur | Hono, API `/api/v1` | Léger, et indépendant des écrans : on peut changer l'un sans l'autre |
| App sur le téléphone | PWA : écrans gardés par le service worker | Elle s'ouvre sans réseau, sans magasin ni compte développeur |
| Plus tard : magasins | Capacitor 9, avec les mêmes écrans | Rien à réécrire : l'app est déjà une sortie statique |
| Style | Tailwind 4, bloc `@theme` actuel | La charte est gardée telle quelle |
| Métier | `domain/` en TypeScript pur, use cases, ports et droits | La même architecture hexagonale ; un seul correcteur |
| Base | Le PostgreSQL actuel, avec Kysely ; migrations SQL (dbmate) après l'arrêt de Rails | Aucune donnée ne bouge |
| Validation | zod côté serveur, zod/mini dans le navigateur ; ajv pour les imports de leçons | zod complet ajoute 26 à 93 Ko au téléphone |
| Tâches de fond | pg-boss, dans la même base | Pas de Redis ni de service payant |
| Connexion | Code maison, compatible avec les sessions, PIN et cartes actuels | Personne n'est déconnecté |
| Hors connexion | IndexedDB, service worker ; envoi des copies même app fermée quand le téléphone le permet | Mêmes règles qu'aujourd'hui |
| Notifications | web-push ; Firebase seulement avec une app de magasin | Gratuit |
| Formules, figures | KaTeX calculé par le serveur ; `lib/figures` repris | 79 Ko de JS en moins par exercice |
| Fichiers, IA du CRM, QR codes | R2, OpenRouter par `fetch`, bibliothèque de QR codes, chacun derrière un port | Mêmes services qu'aujourd'hui |
| Tests et style | Vitest, Playwright, Biome | |
| Serveur physique | Le VPS actuel, Docker et Caddy | Pas de coût fixe en plus |

**Écartés**

- **Next.js** : 141 Ko de JS, et plus de mémoire qu'un Rails bien réglé.
- **SvelteKit** : le meilleur sur téléphone lent (40 Ko contre 114), mais bien plus rare à recruter. À reprendre si le poids passe avant le recrutement.
- **Expo (React Native)** : plus natif, mais les écrans de l'élève s'écrivent deux fois. À revoir seulement si une app de magasin est décidée et que Capacitor ne suffit pas.
- **Prisma et Drizzle** : leur import perd des contraintes ou des index de la base actuelle.

## 2. Ce que chaque motif y gagne

| Motif | Réponse honnête |
|---|---|
| Serveur trop chargé | **Faible.** Le VPS tourne à 4 % de processeur. Un réglage de Rails ramène sa mémoire de 476-512 à 264 Mo ; les stacks JS mesurées sont à 200-280 Mo. Le processeur par page baisse de 2 à 4 fois (estimation), mais cela ne se verra pas aujourd'hui |
| Vraie app mobile | **Moyen avec la PWA** : icône, plein écran, ouverture sans réseau, notifications. Pas de présence dans les magasins. Sur iPhone, l'installation est manuelle. La fluidité sur 2 Go n'est prouvée nulle part, d'où l'essai |
| Recruter et former | **Bon avec React.** Aucun chiffre fiable pour Abidjan |
| Un seul langage | **Le plus fort** : écrans, serveur, tâches et correcteur |
| Écrans plus vivants | **Bon** sur les exercices et la navigation, faible sur les listes et tableaux, qui sont la majorité |

**Ce que la migration ne règle pas.** Au 2026-11-16, 7 élèves étaient inscrits et aucun n'avait fait plus de 2 exercices. C'est le premier problème du produit, et il n'est pas technique.

## 3. La méthode

**Un espace à la fois, dans le même dépôt et sur la même base.** Le code TypeScript vit dans `js/`, à côté de Rails. Caddy envoie chaque espace à l'un ou à l'autre. Revenir en arrière, c'est remettre l'aiguillage.

Tout écrire puis basculer en un jour est écarté : rien n'arriverait en production avant environ 206 écrans, et un arrêt en route ne laisserait rien.

**L'élève passe avant l'équipe.** L'espace équipe fait 95 écrans et ne sert aucun des motifs. Si le programme s'arrête en route, l'app élève existe.

### Règles de cohabitation

1. **La base** : Rails est seul à changer le schéma jusqu'à la phase 7, par ajouts seulement. Les migrations sortent du démarrage de Rails et deviennent une étape de déploiement à part.
2. **Relecture croisée** : pour chaque table écrite par Node, un test prouve que Rails la relit. Sans lui, pas de bascule. Outil : [`cross-read.ts`](../../../js/tools/compare/README.md#relecture), à relancer avant chaque bascule.
3. **Formulaires** : le menu commun (déconnexion, changement d'établissement, temps passé) et toute page déjà ouverte restent acceptés par les deux serveurs pendant 30 jours. Node doit donc lire et écrire le jeton CSRF de Rails.
4. **Tâches** : chaque tâche, planifiée **ou déclenchée par une action**, a un seul propriétaire. Une table en base sert de boîte d'envoi pour qu'un serveur réveille l'autre.
5. **Aiguillage** : le cookie de rôle est recalculé par le serveur à chaque réponse et ne donne jamais un droit.
6. **Essais de PIN et de codes** : un seul compteur, en base, commun aux deux serveurs.
7. **Effacement d'un compte** : toute nouvelle table personnelle rejoint la suppression de compte de Rails dans la même PR. Un test refuse l'oubli.
8. **Secrets** : Node reçoit seulement les 4 secrets utiles, en lecture seule, jamais la clé maîtresse de Rails. Son compte PostgreSQL ne peut pas changer le schéma.
9. **npm** : versions figées, délai de quelques jours avant une nouvelle version. Des paquets TanStack ont été piégés en mai 2026.

### Pause des nouveautés

- Dans Rails : seulement perte de données, sécurité, blocage ou erreur d'argent.
- **On porte, on n'améliore pas** : même règle, même texte, même droit.
- Une correction sur un espace en cours de portage se fait des deux côtés, avec le même cas de test.
- Deux chantiers en parallèle au plus, jamais deux bascules la même semaine.

## 4. Les phases

> **Décision du porteur, 2026-12-30** : tous les espaces basculent **d'un coup**, une fois les preuves bonnes. Elle remplace la bascule espace par espace, ici et dans le reste de cette page. Restent exigés : relecture croisée par Rails, répétition sur une copie de la base, retour à Rails essayé et chronométré. **Rails est coupé** dès que TypeScript sert la production et que les contrôles sont bons, sans attendre 30 jours ; il est coupé, **pas supprimé** : code, image et réglages restent en place, et revenir à Rails commence par le rallumer. Sa suppression (phase 7) reste une décision à part. Le porteur précise le même jour qu'aucun utilisateur n'est actif sur l'application pour le moment : l'heure de la bascule est donc libre ; à revérifier juste avant.

> **Décision du porteur, 2026-12-28** : le code de toutes les phases s'écrit **maintenant, en parallèle**, dans [`js/`](../../../js/CONVENTIONS.md). Ce qui ne change pas : la bascule en production se fait espace par espace, preuve à l'appui, avec son accord à chaque fois. Tant qu'un espace n'a pas basculé, Rails le sert et reste la référence.

| Phase | Résultat visible | Taille |
|---|---|---|
| 0. Essai sur téléphone | Un élève fictif fait un exercice sans réseau sur le téléphone du porteur | environ 5 écrans |
| 1. Socle | L'équipe ouvre l'écran de santé, servi par Node | 1 écran, 19 composants |
| 2. Site public | Un visiteur et Google voient le même site | 15 écrans |
| 3. Connexion et comptes | Tout le monde se connecte par Node, personne n'est déconnecté | 25 écrans |
| 4. Élève et PWA | L'élève révise et rend ses copies, sur le site et dans l'app installée | 28 écrans |
| 5. Enseignant, direction, salles de révision | Assigner, suivre et gérer par Node | 45 écrans |
| 6. Équipe | Contenu, écoles, pilotage, CRM et cartes | 92 écrans |
| 7. Arrêt de Rails | Plus de Ruby | suppression |

Seules les phases 0 et 1 sont détaillées ; les autres le seront à leur tour.

### Avant tout : alléger Rails (utile même sans migration)

Un chantier `/optimize` séparé : tâches de fond dans le processus web, KaTeX chargé seulement s'il y a une formule, logo et polices allégés. L'exercice mesuré pèse 387 Ko, dont environ 265 à réduire ou à différer. Le réglage des tâches n'a été essayé que quelques minutes : le valider avec une vraie importation.

### Phase 0 — Essai sur téléphone, avec droit d'arrêt

**Changé le 2026-12-28 par le porteur** : l'essai se fait avec la PWA, sur son propre téléphone Android (3 Go ou moins). L'achat de deux téléphones à 2 Go est remis à plus tard ; Capacitor et Expo sortent de l'essai.

**Préparation, hors délai :** un environnement d'essai en ligne, séparé, avec sa propre base et des élèves fictifs ([mise en ligne](../../../js/trial/deploy/README.md)).

**Contenu**

- Un parcours en React, installé comme une app : connexion, leçon avec formules, exercice avec figure à glisser, réseau coupé, copie envoyée au retour.
- Une page « Mesures » dans l'app : le porteur fait l'essai sans ordinateur ([guide](../../../js/trial/README.md)).
- Un essai à blanc avec les vrais secrets, sur le serveur et sur une copie de la base détruite le jour même. Seuls des nombres en sortent ([marche à suivre](../../../js/trial/dry-run/README.md)).
- Avant la vraie bascule, une répétition Rails → Node → Rails → Node sur une copie jetable de la vraie base, lancée depuis GitHub ([marche à suivre](../../../js/trial/rehearsal/README.md)).
- Le module de compatibilité Rails, jeton CSRF compris.
- Trois relevés : élèves actifs par semaine, usage des salles de révision, versions d'Android.
- Le poids JS réel avec menu, textes, hors connexion et notifications (mesure : `js/apps/lnclass/scripts/bundle-size.ts`). Le nouveau plafond se fixe **après** cette mesure.

**On continue si**

- l'app s'ouvre en 5 s ou moins (médiane de 10 ouvertures sur le téléphone du porteur) ;
- 0 copie perdue : 300 essais automatiques dans Chromium (navigateur tué, réseau coupé, page fermée), puis les essais à la main sur le téléphone, téléphone éteint compris ;
- 90 % des images s'affichent en moins de 33 ms au défilement et au glisser ;
- 100 % des cartes et des secrets de double facteur de la copie sont relus ;
- les 82 cas de correction partagés donnent les mêmes notes qu'en Ruby.

**On s'arrête ou on change si** (2 semaines au plus : un plafond, pas une prévision)

- la PWA est trop lente ou perd une copie, et la cause ne se corrige pas : on reste sur Rails allégé ;
- des secrets restent illisibles : on reste sur Rails allégé ;
- rien n'est concluant : le porteur tranche, sans prolongation automatique.

**Ce que cet essai ne prouve pas** : la vitesse sur un téléphone à 2 Go, les autres marques, l'iPhone. À vérifier avant d'ouvrir l'espace élève à tous (phase 4).

### Phase 1 — Socle

- Les garde-fous d'abord, chacun prouvé par un commit fautif refusé : pureté du domaine, types, budget JS, tâche en double, effacement des comptes.
- Fait : la configuration de Caddy est sortie du fichier de déploiement (`deploy/hostinger/Caddyfile`).
- Image Node construite sur GitHub, mémoire plafonnée, mesures refaites sur Node 26.
- **La surveillance avant l'écran** : les mesures de santé actuelles ne voient que Rails. Node y écrit aussi ses requêtes, tâches et erreurs.
- Une carte générée des appels entre espaces : une bascule qui en coupe un est refusée.
- Un comparateur : la même lecture sur Rails et sur Node, 0 écart attendu.
- Modèles de code TypeScript et agents adaptés.

**Fini quand** : l'écran de santé est servi par Node en production ; une erreur provoquée dans Node y apparaît en moins de 2 minutes ; le retour à Rails est essayé et chronométré ; la mémoire du VPS reste sous 5 Go pendant 7 jours.

### Phases 2 à 7 — l'essentiel

| Phase | Point délicat | Fini quand |
|---|---|---|
| 2 | Images d'articles signées par Rails, événements d'usage de toutes les pages | Toutes les adresses du sitemap rendent le même titre et le même texte |
| 3 | Droits, PIN et compteurs ; les listes d'écoles et de classes restent aussi dans Rails, car d'autres écrans les chargent | 0 déconnexion ; jamais plus d'essais de PIN qu'aujourd'hui, même pendant la bascule |
| 4 | Copies en attente, téléphone partagé, essai sur téléphones à 2 Go et sur iPhone, page de confidentialité | Pilote en période de cours : 20 élèves actifs, 100 copies en ligne, 30 hors ligne sur 7 jours, 0 perdue, 0 note différente. Moins de volume : « non concluant » |
| 5 | Affiches imprimées ; annonces envoyées une seule fois ; salles et leurs signalements ensemble | Chaque adresse testée pour chaque rôle, plus un compte d'un autre établissement |
| 6 | Imports de leçons, argent, assistants IA du CRM | Toutes les leçons importées par les deux serveurs donnent le même contenu ; totaux de caisse égaux au franc près |
| 7 | Reprise des migrations, seul point sans retour | 30 jours sans requête à Rails, puis oui écrit du porteur |

**Apps des magasins, hors programme pour l'instant** : conditions, papiers et loi ivoirienne sont dans le [relevé Google](inventaire/google-play.md). L'avis juridique sur les données de mineurs reste utile dès la PWA.

### Avant de déplacer le trafic : les fichiers de Rails

Les pages de Rails déjà ouvertes et les aperçus de liens déjà partagés demandent encore des fichiers de `/assets/`. Dans l'ordre :

1. Copier `public/assets` de la **dernière** image de Rails en production dans un volume, monté en lecture seule dans le conteneur Node.
2. Donner ce dossier à Node par `RAILS_ASSETS_PATH` ([configuration](../../guide/configuration.md)), puis le redémarrer.
3. Demander à Node, pas encore au public, une image `/assets/blog/partage-*.png` prise dans le volume : 200 et `image/png` attendus. Un 404 : on ne déplace pas le trafic.

Un nouveau déploiement de Rails avant la bascule oblige à refaire la copie.

## 5. Calendrier

Le calendrier scolaire vient de la presse et du portail du gouvernement ; les dates sont à confirmer sur l'arrêté.

- **Rien ne bascule de la mi-mai au 9 juillet 2027** : révisions, BAC, BEPC.
- **Pâques (19 mars au 4 avril)** convient au site public et à la connexion, pas à l'élève.
- **Élève** : pilote en période de cours, puis ouverture à tous pendant les grandes vacances (30 juillet au 12 septembre). Sans pilote réussi avant la mi-mai, le pilote se fait à la rentrée.

**Il n'y a pas de date de fin, et c'est voulu.** Rien ne permet de la calculer aujourd'hui. La refonte de septembre a livré une V1 en 9 jours, mais avec environ la moitié des fonctions, sans utilisateurs et sans changer de langage. La première estimation se fait à la fin de la phase 2, sur les écrans réellement basculés.

**Point de décision après la phase 2** : si l'estimation place l'élève après le 12 septembre 2027, le porteur réduit le périmètre ou arrête.

## 6. Retour en arrière

- **Un espace** : l'aiguillage revient à Rails, dont le code reste déployé 30 jours.
- **Tout de suite si** : une copie perdue, une note fausse, une donnée vue par le mauvais compte, un paiement faux, une connexion refusée à tort.
- **L'app installée** (PWA) revient à Rails si le service worker se retire lui-même : à essayer avant la phase 4.
- **Arrêt du programme** : possible après chaque phase. Après la phase 4, il reste une app élève en TypeScript et un espace équipe en Rails.

## 7. Les tests

Environ 11 600 tests Ruby existent ; aucun ne se rejoue tel quel. On porte des règles, pas des lignes.

- **En entier, avant le code** : droits, correction, limites d'essais, connexion, argent.
- **En tableaux de cas** joués par Ruby puis par TypeScript : le reste du métier.
- **Remplacés** par le comparateur et par une matrice adresse × rôle : requêtes et contrôleurs.
- **Réécrits** : un parcours navigateur par écran critique, joué sur le site et dans l'app pour l'élève.
- **Un registre** dit, pour chaque fichier de test Ruby, « porté », « remplacé » ou « jeté, parce que ». Une ligne vide bloque la bascule.

## 8. Décisions à prendre

| Décision | Avant | Recommandé |
|---|---|---|
| Lancer l'essai et accepter sa règle d'arrêt | phase 0 | Oui |
| Âge des plus jeunes élèves | phase 0 | Vérifier : les documents se contredisent |
| Ne pas publier les coques Android actuelles | phase 0 | Oui : elles casseraient sur une page Node |
| Apps des magasins : quand, et avec quel compte | après la phase 4 | Quand les conditions sont remplies |
| Nouveau plafond de JS | phase 1 | Après la mesure |
| Reprendre les nouveautés espace par espace | phase 1 | Oui, après 30 jours stables |
| Qui dit oui à chaque bascule et reste joignable | phase 1 | À nommer |
| Porter ou abandonner les salles de révision | phase 5 | Selon l'usage mesuré |

**ADR.** Un ADR de la stack s'écrit après la phase 0. Il remplace ou amende 0009 (pas de SPA), 0070 (Hotwire Native), 0133 (rendu hors ligne), 0051 et 0114 (budget JS), 0052 (tâches de fond).

## 9. Suivi

| Phase | Statut | Élèves actifs par semaine | Écrans basculés |
|---|---|---|---|
| 0 | en cours : PWA d'essai écrite, à mettre en ligne | à relever | 0 |
| 1 à 7 | tous les espaces basculés le 2026-12-30, Rails arrêté ; preuves de terrain (téléphones, notifications, e-mails, IA) à faire | — | tous |
