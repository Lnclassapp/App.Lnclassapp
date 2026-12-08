# Inventaire des écrans, tous rôles — état, défauts, proposition

> Relevé du **2026-12-08**. Sources : `config/routes/*.rb` (219 adresses GET), les contrôleurs et vues de chaque rôle, et le navigateur (Playwright, Chromium, 390 px et 1440 px).
> - Élève, enseignant, direction, invité : **https://develop.lnclass.com**, comptes du jeu standard (PIN public du jeu), lecture seule.
> - Équipe : Staging exige le code à six chiffres, absent de la session ; le relevé de l'équipe a donc été fait **en local** (`bin/jeu-standard`, compte équipe de développement fictif). La production n'a pas été ouverte.
> - Captures : envoyées au porteur, **jamais commitées**.
>
> Grille de lecture : règles « style Wave » (skill `ecrans-wave`), audit du 2026-10-07 ([`audit-ux-roles/audit.md`](../audit-ux-roles/audit.md)) dont les décisions D1–D8 restent ouvertes. Légende : 🔴 bloque ou induit en erreur · 🟠 gêne fréquente · 🟡 finition · 📈 événement non suivi.

---

## 0. Ce qui revient sur tous les rôles

| # | Constat | Gravité | Proposition |
|---|---|---|---|
| T1 | Chaque accueil répond à « qu'est-ce qui existe ? » (compteurs, listes, raccourcis) au lieu de « que dois-je faire maintenant ? ». | 🔴 | Un accueil = **une action du jour** en tête, puis le contexte. Maquettes `*-accueil.html`. |
| T2 | Filet de couleur par rôle : orange (enseignant), violet (équipe). L'orange se lit comme l'ambre d'urgence (audit D5, toujours ouvert). | 🟠 | Une seule couleur de marque ; le rôle se lit dans l'avatar. |
| T3 | « Besoin d'aide ? » / « Contacte-nous » sur chaque écran, sans aucune mesure : on ne sait pas quel écran fait appeler à l'aide. | 📈 | `help_requested` (écran d'origine), voir [`evenements.md`](evenements.md). |
| T4 | L'annonce « bienvenue sur Lnclass — Application pour preparer… » apparaît sur l'accueil de chaque rôle : minuscule initiale, accent manquant. | 🟡 | Contenu à corriger dans l'écran Annonces (pas de code). |
| T5 | Temps d'ouverture mesurés depuis le conteneur : 1,0 à 1,3 s pour presque tout, **3,3 s** pour la fiche de révision élève, 1,9 s pour la fiche d'un établissement (équipe, local). | 🟠 | Écran « Santé technique » (p95 par écran) ; chantier `/optimize` sur la fiche de révision. |
| T6 | Les sections vides restent affichées avec un cadre en pointillés (« Aucune relance prévue », « Rien à relancer aujourd'hui », « Assistant non configuré », « Rien à faire pour l'instant »). Règle 2 de Wave : une section vide se masque. | 🟠 | Masquer ; seule exception, un premier écran qui dit quoi faire pour le remplir. |

---

## 1. Élève (prioritaire)

Navigation : Accueil · Cours · Ma classe · Révisions (+ « Plus » : S'abonner, Littera, Composa, Devoirs CI, Fiches de révision).

| Écran (adresse) | État relevé | Défauts | Proposition | 📈 Non suivi |
|---|---|---|---|---|
| Accueil `/students` | Carte « Ta classe » + QR + « Scanner », « Partager sur WhatsApp », « Entrer en classe » ; grille de 8 matières ; « Plus ». Fenêtre « Ton premier exercice » par-dessus tant qu'aucune copie n'est rendue. | 🟠 Trois actions concurrentes dans la carte héros (scanner, partager, entrer). 🟠 La fenêtre « premier exercice » bloque chaque écran : on ignore combien la ferment (« Plus tard »). 🟡 4 entrées « Bientôt disponible » dans « Plus » sans mesure d'intérêt. | Carte héros = **« Ton prochain exercice »** (devoir le plus urgent, sinon exercice conseillé du niveau), un seul bouton. La classe passe en ligne sous la carte. « Partager » et « Scanner » vont dans « Ma classe ». Série de la semaine discrète (« 3 jours cette semaine »), sans classement entre élèves. Maquette `eleve-accueil.html`. | ouverture/fermeture de la fenêtre « premier exercice » ; clic sur une entrée « Bientôt disponible » ; partage du lien par l'élève |
| Ma classe `/students/classroom` | « Rien à faire pour l'instant — Les exercices que tes enseignants assignent… » | 🔴 Cul-de-sac : l'accueil pousse « Entrer en classe », l'écran dit « rien ». Contredit la règle 2 de Wave. | Sans devoir : proposer **« S'entraîner seul »** sur la notion suivante du niveau, et le fil de la classe. | arrivée sur un écran vide (`empty_state_seen`, adulte et élève : à trancher) |
| Cours `/courses`, matière, leçon `/courses/:slug` | Fiches groupées par matière ; leçon : « Réviser / Prépare interros / Prépare devoirs », « Voir plus (n) ». | 🟡 Bon modèle Wave. Filtre « Filtrer » en double (deux boutons). | Garder ; un seul filtre. | `lesson_read` existe (première lecture seulement) ; relectures non comptées |
| Sujet / feuille `/courses/:slug/feuilles/:sheet` | « ÉPREUVE DE MATHÉMATIQUES », exercices et barème, « Ajouter aux Révisions ». | 🟡 Le titre en capitales imite un sujet papier : voulu. | — | « Ajouter aux Révisions » ; feuille remplie (`/remplir`) |
| Fiche de révision `/courses/:slug/fiche`, `/student/fiches` | Questions « Vérifier » successives. | 🟠 3,3 s à l'ouverture. | `/optimize`. | `revision_sheet_opened` n'existe que pour la fiche invitée |
| Séance d'exercice `/sessions/:id`, résultat | (relevé du 2026-12-02, chantier dashboard-aarrr) copie presque vide → Bronze « À retravailler ». | 🟠 Médaille de participation à clarifier (règle métier, pas UI). | Résultat = médaille + **une** action (« Refaire les 2 questions ratées »). | corrigé ouvert ; séance abandonnée (`abandoned` existe en base, aucun événement) |
| Révisions `/salle-de-revision` (salles de classe, salles privées, récré, rejoindre) | « Créer une salle privée », « Rejoindre une salle privée ». | 🟠 Fonction sociale entre mineurs, signalements côté équipe, **aucun** suivi d'usage. | Garder derrière le pilote par niveau (`/teams/study-room-pilot`) ; mesurer avant d'étendre. | salle créée, rejointe, séance de salle, message de récré, signalement |
| Plus / Mon compte / profil / établissement | Menu, mode sombre, déconnexion ; profil. | 🟡 RAS. | — | désinscription des notifications (table, sans événement) |
| Abonnement `/abonnement` | « S'abonner » = « Bientôt disponible » pendant la bêta (UDR-0169). | 🟡 | Mesurer l'intention d'achat avant d'ouvrir la vente. | `feature_interest` (à trancher : clic d'un mineur) |

## 2. Enseignant (prioritaire)

Navigation : Accueil · Classes · Cours (+ Révisions).

| Écran | État relevé | Défauts | Proposition | 📈 Non suivi |
|---|---|---|---|---|
| Accueil `/teachers` | « Mes classes » : « Tle D — 13 devoirs en retard — **40/40 élèves en retard** », « Voir plus (11) » ; grille « Fiches de cours · Français » (6e…3e, Révisions, Inviter, Plus) ; Annonces ; Historique ; invite « Installer ». | 🔴 « 40/40 en retard » en gros : constat d'échec sans geste proposé. 🟠 Bandeau orange (T2). 🟠 L'invite « Installer » concurrence la tâche principale. 🟡 Aucune liste de démarrage pour un nouvel enseignant. | **« À faire aujourd'hui »** : une ligne par geste (« Relancer 8 élèves de 2nde C sur WhatsApp », « Revoir la question 4 avec la Tle D », « Donner le prochain devoir à la 3e »), puis les classes avec une jauge de rendu. Nouvel enseignant : **liste de démarrage en 4 étapes** (classe → lien partagé → 5 élèves inscrits → premier devoir). Maquette `enseignant-accueil.html`. | suivi d'un devoir consulté ; relance WhatsApp ; lien de classe partagé (canal) ; étape de démarrage |
| Classe `/classrooms/:id` | Devoirs avec « 12/40 faits · 28 en retard », « Fiches à revoir », 40 élèves filtrables (Tous, En retard, À jour, Pas encore). Bloc « Inscrire des élèves » (code, WhatsApp, lien, QR). | 🟡 Bon écran. Le bloc d'inscription reste en tête même quand la classe est complète. | Replier « Inscrire » quand l'effectif dépasse le plafond × 0,9. | partage du lien (WhatsApp, copie, QR, affiche) |
| Suivi d'un devoir `/classrooms/:id/assignments/:id` | « Où en est la classe » 2 / 38 / 40, « Relancer les 38 sur WhatsApp », questions les moins réussies, remédiation proposée. | 🔴 Le texte « Erreur fréquente » affiche le Markdown brut (`**informe**`, `**oppose**`) : **bug** (→ `/bugfix`). 🟠 Long paragraphe ambre. | Remédiation = carte « Exercice proposé » + bouton « Donner à la classe » ; l'erreur fréquente repliée. | relance envoyée (nombre) ; remédiation donnée |
| Fiche élève `/classrooms/:id/students/:id` | Devoirs, médailles, « Code de récupération », « Retirer de la classe ». | 🟡 RAS. | — | consultation de la fiche (enseignant) |
| Choix des classes `/teachers/classrooms` | « Quelles classes enseignez-vous ? », niveaux en boutons. | 🟡 | Intégrer à la liste de démarrage. | étape « classes choisies » |
| Sujet côté classe `/classrooms/:id/courses/:slug/feuilles/:sheet` | « Assigner à Tle D », « Assigner 2 exercices ». | 🟡 Bon. | — | `assignment_created` existe |
| Parrainage `/teachers/invite`, établissements `/teachers/schools` | Liens d'invitation ; « Rejoindre l'établissement ». | 🟡 | — | `share_clicked` existe ; adhésion à un établissement (source) |
| Annonces `/announcements/mine`, Révisions | Rédiger une annonce, salles de classe. | 🟡 | — | annonce publiée / lue |

## 3. Direction (même rang)

Navigation : Accueil · Enseignants · Établissement · Annonces.

| Écran | État relevé | Défauts | Proposition | 📈 Non suivi |
|---|---|---|---|---|
| Accueil `/school-admin/classrooms` | « Bonjour, Paul », 14 classes / 196 élèves / 6 enseignants, « À surveiller : 1 classe avec peu d'activité : Tle D », recherche d'élève, grille Niveaux avec « Faits seul (7 j) : 0 » ×7, légende verte/ambre/rouge, annonce, « Activité récente » (squelette au chargement). | 🔴 La question d'une direction — **« mes enseignants utilisent-ils Lnclass ? »** — n'a pas de réponse. 🟠 « Faits seul (7 j) : 0 » répété sept fois : bruit. 🟠 Pastille rouge « à relancer » (audit D3). 🟡 Fil d'activité sans séances d'exercice. | **Adoption** en tête : « 4 enseignants sur 6 ont donné un devoir cette semaine » + la liste des 2 autres avec « Leur envoyer le lien » ; puis taux de rendu par niveau (barres), puis le fil. Maquette `direction-accueil.html`. | enseignant invité par la direction ; lien d'établissement partagé ; affiches imprimées ; recherche d'élève |
| Établissement `/school-admin/school` | Lien d'invitation des enseignants, direction, classes par niveau, « Imprimer les affiches ». | 🟡 Chaque ligne embarque sa fenêtre de confirmation dans la page. | Confirmations chargées à la demande (comme l'équipe, lot E3 politique-cache). | affiches imprimées ; classe retirée |
| Niveau `/school-admin/levels/:slug`, classe `/school-admin/classrooms/:id` | Classe : « 13 devoirs donnés », « 150 sur 520 devoirs rendus », médailles, 40 élèves. | 🟡 Bon. | — | — |
| Enseignants, anciens élèves, enseignants retirés | Listes. | 🟡 | Statut d'activité par enseignant (dernier devoir). | — |

## 4. Équipe (rôle `team`)

Navigation : Accueil · Cours · Établissements · Tableau de bord (+ « Plus » : Référentiel, Imports, Caisse, Notifications, Annonces). Relances si sous-rôle terrain.

| Écran | État relevé (local) | Défauts | Proposition |
|---|---|---|---|
| Accueil `/teams` | « Bonjour, Aya », **9 boutons** (Nouvelle fiche, Établissements, Importer, Fiches invitées, Signalements des Révisions, Croissance, Blog, Inviter, Débloquer un compte), « À relancer : Rien à relancer aujourd'hui », 41 DRENA / 7 établissements / 241 classes, activité récente du contenu. | 🔴 Aucun indicateur de santé du produit sur l'écran d'arrivée. 🟠 Mur de boutons : 9 portes de même poids. 🟠 Section vide affichée. | **Boîte « À traiter »** (signalements, demandes de suppression, adhésions en attente, imports en échec, relances dues) + **pouls de la semaine** (North Star et 3 entrées) + recherche globale (compte, établissement, leçon). Maquette `equipe-accueil.html`. |
| Tableau de bord `/teams/dashboard` (AARRR, #740) | Filtres période / établissement + « Appliquer » ; 5 tuiles A-A-R-R-R ; entonnoir élèves ; cohortes (jour, semaine, Jn) ; par établissement. Local : « Aucun cumul nocturne pour l'instant », toutes les tuiles à « — ». | 🟠 Ni North Star, ni croissance semaine sur semaine, ni rétention des **enseignants**, ni entonnoir **enseignant → classe → élèves**. 🟠 Les tuiles s'empilent sur 390 px (5 écrans de défilement). 🟡 « Appliquer » : le filtre ne s'applique pas seul. 🟡 Jeu standard sans reprise du journal : l'écran est vide sur Develop et en local. | Réorganiser en **Cockpit** (semaine) + onglets Rétention, Entonnoirs, Établissements, Fonctionnalités, Contenus, Support, Santé. Voir [`tableaux-de-bord.md`](tableaux-de-bord.md). |
| Croissance `/teams/growth` | Redirige vers le tableau de bord. | 🟡 Le bouton « Croissance » de l'accueil mène au même écran que « Tableau de bord ». | Retirer le bouton. |
| Fiches invitées `/teams/dashboard/fiches`, campagnes `/teams/revision-campaigns` | Croissance des fiches de révision, contacts. | 🟡 | Onglet « Acquisition » du cockpit. |
| Établissements `/teams/schools`, fiche `/teams/schools/:id`, suivi CRM | Liste ; fiche : code, lien, classes, étape CRM, responsable, assistants, relances, contacts. 1,9 s. | 🟠 Fiche longue, 3 sections vides en pointillés. 🟠 L'usage (`/usage`) est un cadre à part, sous le pli. | **Santé de l'établissement** en tête (élèves actifs, enseignants actifs, tendance 4 semaines, risque), CRM en dessous ; sections vides masquées. |
| Référentiel, DRENA, niveaux, séries, matières, plan des classes | Listes CRUD. | 🟡 Les fenêtres de confirmation de chaque ligne sont dans la page. | Confirmation à la demande. |
| Cours, imports, corrigé, édition du texte | Imports par type ; `/teams/imports/new` sans type → page introuvable (voulu). | 🟡 | État des imports dans « À traiter ». |
| Pilote Révisions, Signalements des Révisions | Activation par niveau ; signalements. | 🟠 Signalements accessibles seulement depuis un bouton de l'accueil. | Onglet « Support et modération ». |
| Notifications `/teams/notifications` | Réglages par motif, historique. | 🟡 | Taux d'ouverture par motif dans « Fonctionnalités ». |
| Comptes `/teams/accounts`, suppressions, invitations | « Débloquer un compte » (recherche), demandes de suppression. | 🟡 | Recherche globale. |
| Caisse, points relais, versements, annulation de carte | « À payer ce vendredi », points relais, commissions. | 🟡 Bon. | Revenu dans le cockpit. |
| Annonces (mes annonces, modération), illustrations, blog | Rédaction, modération. | 🟡 | Modération dans « Support et modération ». |

## 5. Invité, pages publiques, inscription

| Écran | État | Défauts | Proposition | 📈 Non suivi |
|---|---|---|---|---|
| `/` | Photo, « Tu comprends chap chap », « Je suis élève » / « Enseignant(e) ». | 🟡 Fort. | — | `visit_landed` existe |
| `/student`, `/teacher`, `/login` | Numéro puis code secret ; numéro inconnu → « Créez votre compte : vous êtes… ». | 🟡 Bon parcours numéro-d'abord. | — | `signup_started` existe ; échec du code secret (table `login_attempts`, sans écran) |
| `/student-signup`, `/teacher-signup`, `/join`, `/c/:code`, `/i/:token` | Inscription, adhésion par code / lien. | 🟡 | — | `invite_opened`, `classroom_joined` existent |
| `/niveaux`, `/matieres/:slug`, `/blog`, `/r/:short_path` | Catalogue public, fiches invitées. | 🟡 « Créer mon compte élève » ×2 par page. | Un seul appel. | — |
| `/aide`, `/mission`, CGU, CGV, confidentialité | Textes. | 🟡 | — | — |
