# UDR-XXXX : Onglet « Utilisateurs » du Cockpit — liste, fiche, suivi d'entretien, 10 personnes à appeler
<!-- index
titre: Onglet Utilisateurs du Cockpit
statut: Accepté
adr-lie: [XXXX](../adr/XXXX-temps-passe-et-suivi-des-entretiens.md)
problematique: l'équipe ne sait pas qui appeler pour ses entretiens ni comment chacun utilise l'application
-->

| | |
|---|---|
| **Statut** | Accepté |
| **Date** | 2026-12-10 |
| **Chantier** | `docs/chantiers/utilisateurs-et-entretiens` |
| **ADR lié** | ADR-XXXX-temps-passe-et-suivi-des-entretiens, ADR-0049, ADR-0154 |
| **Remplacé par** | — |

---

## 1. Contexte

Chaque semaine, l'équipe appelle quelques utilisateurs (« User Talks »). Elle prépare la liste sur téléphone ou ordinateur, appelle depuis son téléphone, puis note ce qu'elle a appris. Le Cockpit (UDR-0201) ne montre que des agrégats : il ne dit pas qui appeler, ni avec quel numéro, ni qui a déjà été appelé.

## 2. Décision

- Un **onglet « Utilisateurs »** dans la barre du Cockpit (`teams/cockpit/_tabs`, clé `:users`, après « Contenus » et avant « Support et santé »), adresse `/teams/dashboard/users`. Il ne porte pas la semaine (`_tabs` ne lui passe pas `week`) : la liste lit des fenêtres glissantes (7 et 30 jours), comme « Support et santé ».
- **Sous-onglets de rôle** Élèves (défaut) · Enseignants · Directions, puis **filtres**, puis la carte **« 10 personnes à appeler cette semaine »**, puis la **liste** (50 lignes par page).
- **Une fiche par personne** (`/teams/dashboard/users/:public_id`) : chiffres, contact, suivi d'entretien, 30 dernières actions.
- Numéros affichés **en clair** (décision du porteur), groupés par deux chiffres : « 07 01 02 03 04 ».
- Pages complètes, formulaires GET pour les filtres, aucune requête JavaScript sur ces écrans.

## 3. Règles d'implémentation

**Structure de `/teams/dashboard/users`** (`app/views/teams/cockpit/users/index.html.erb`)

1. `page_title t(".page_title")` (« Utilisateurs · Cockpit ») ; `content_for :nav_key, "dashboard"`.
2. `<header class="mb-5">` : `h1` « Utilisateurs » (`font-display text-2xl font-medium text-ink`) ; sous-titre `text-sm text-mute` : « Jour actif : au moins une trace dans l'application ce jour-là · Temps passé mesuré depuis le <date> » (date = premier jour présent dans la table du temps passé ; sans aucune mesure : « Temps passé : pas encore mesuré »).
3. `render "teams/cockpit/tabs", current: :users`.
4. **Sous-onglets de rôle** : `<div role="group" aria-label="Rôle">`, trois liens (`role=students|teachers|school_admins`), même classes que la bascule de population de l'onglet Fonctionnalités (`inline-flex min-h-tap items-center rounded-ln px-5 text-sm font-medium`, ouvert : `bg-ink text-white` + `aria-current="true"`, sinon `bg-mist text-ink hover:bg-line`). Changer de rôle efface les autres filtres.
5. **Filtres** : `<form method="get" action="/teams/dashboard/users" data-controller="autosubmit">` dans une carte `rounded-card border border-line bg-white p-4 mb-5`, champs en grille `grid gap-3 sm:grid-cols-2 lg:grid-cols-4` ; champ caché `role`. Chaque champ a un `<label>` visible `text-xs font-medium text-mute` et un `<select>` `min-h-tap w-full rounded-ln border border-line bg-white px-3 text-sm` qui se soumet au `change` (`data-action="change->autosubmit#submit"` selon le contrôleur existant) ; bouton « Filtrer » visible seulement sans JavaScript (`<noscript>`).
   - « Établissement » (`school`, identifiant public) : « Tous » puis les établissements ayant au moins une personne du rôle, triés par nom.
   - « Classe » (`classroom`, identifiant public) : affiché **seulement** si un établissement est choisi et pour le rôle Élèves ; « Toutes » puis les classes en cours de l'établissement, triées par nom.
   - « Segment » (`segment`) : « Tous » · « Nouveaux (7 j) » · « Actifs (7 j) » · « Inactifs depuis 14 j » · « Jamais activés » · « Gros utilisateurs ».
   - « Application » (`app`) : « Toutes » · « Installée » · « Non installée ».
   - Lien « Effacer les filtres » `text-sm text-brand underline` visible dès qu'un filtre est posé.
6. **Carte « 10 personnes à appeler cette semaine »** : `section` `rounded-card border border-line bg-white p-5 mb-5`, `aria-labelledby` sur son `h2` (`text-base font-medium text-ink`) ; sous-titre `text-xs text-mute` « Tirage de la semaine du <lundi> : gros utilisateurs, nouveaux, décrocheurs. Les personnes déjà interviewées sont exclues. » ; liste plate `ul divide-y divide-line`, chaque `li` est un lien (`flex min-h-tap items-center justify-between gap-3 py-2`) vers la fiche : à gauche le nom (`text-sm font-medium text-ink`) et en dessous `text-xs text-mute` « Élève · Lycée X » ; à droite un badge texte de la raison (`rounded-full bg-mist px-2 py-0.5 text-xs text-ink`) : « Gros utilisateur », « Nouveau », « Décrocheur ». Moins de 10 : phrase `text-xs text-mute` « n personnes seulement cette semaine ». Aucune : la carte n'est pas rendue. Elle suit le rôle choisi, jamais les autres filtres.
7. **Liste** : carte `rounded-card border border-line bg-white p-5` ; phrase `text-sm text-mute mb-3` « 1 234 élèves » (nombre total filtré, au pluriel par rôle) ; `div.overflow-x-auto` → `table.w-full.min-w-240.text-sm.tabular-nums` avec `<caption class="sr-only">` « Élèves, 50 par page, du plus récemment actif au moins récent » et `<th scope="col">` `text-left text-xs text-mute font-medium`. Colonnes, dans l'ordre :
   1. **Nom** (`th scope="row"`, lien vers la fiche, `font-medium text-ink`) ; badge sous le nom si suivi : « Contacté » ou « Entretien fait » (`text-xs text-mute`).
   2. **Numéro** : « 07 01 02 03 04 » en lien `tel:+225…` ; sans numéro « — ».
   3. **Établissement · classe** : « Lycée X · 3ème A » ; enseignant : « Lycée X + 1 » ; direction : « Lycée X » ; sinon « — ».
   4. **Inscrit le** : « 1 déc. » (année si différente de l'année en cours : « 1 déc. 2025 »).
   5. **Dernier jour actif** : « aujourd'hui », « hier », « 3 déc. », « plus de 90 j » ou « — » (jamais actif).
   6. **Jours actifs (30 j)** : entier, alignée à droite.
   7. **Exercices terminés** : entier pour un élève ; « — » pour les autres rôles.
   8. **Temps 7 j** et 9. **Temps 30 j** : « 0 min », « 45 min », « 1 h 30 », « 12 h » ; « — » avant toute mesure.
   10. **Application** : « Android », « Installée » (application web) ou « — ».
   11. **Origine** : la source d'arrivée telle qu'enregistrée (« whatsapp », « qr »…), campagne en `text-xs text-mute` dessous si elle existe ; sinon « — ».
8. **Pagination** : sous le tableau, `nav aria-label="Pagination"` avec « Page précédente » et « Page suivante » (liens `min-h-tap`, conservent les filtres) et « Page 2 sur 25 » `text-sm text-mute`.
9. Pied : « Décision permise : qui appeler cette semaine, et ce qu'on lui demande. » `text-sm text-mute`.

**Fiche** (`app/views/teams/cockpit/users/show.html.erb`)

1. Lien retour « ← Utilisateurs » vers la liste du rôle de la personne (`text-sm text-brand`), puis `h1` nom complet ; sous-titre `text-sm text-mute` « Élève · Lycée X · 3ème A · inscrit le 1 déc. ».
2. **Contact** (carte) : numéro en clair (`text-lg tabular-nums text-ink`) ; deux boutons côte à côte (`flex flex-wrap gap-3`), cible ≥ 48 px : « Appeler » (`<a href="tel:+225XXXXXXXXXX">`, bouton secondaire `bg-mist text-ink rounded-ln px-5 min-h-tap`) et « WhatsApp » (`<a href="https://wa.me/225XXXXXXXXXX?text=…" target="_blank" rel="noopener noreferrer">`, bouton principal `bg-brand text-white`). Sans numéro : phrase « Pas de numéro enregistré. » et aucun bouton. Le message pré-rédigé (I18n, prénom pour un élève, prénom et nom sinon) : « Bonjour <prénom>, c'est <prénom de l'équipier> de l'équipe Lnclass. Tu utilises Lnclass et ton avis nous aide à l'améliorer : accepterais-tu un appel de 15 minutes cette semaine ? Dis-nous quand ça t'arrange. Merci ! » (vouvoiement pour enseignant et direction : « Vous utilisez… accepteriez-vous… Dites-nous quand cela vous arrange. »).
3. **Chiffres** (carte, grille `grid grid-cols-2 gap-4 sm:grid-cols-4`) : Dernier jour actif · Jours actifs (30 j) · Exercices terminés (élève seulement) · Temps 7 j · Temps 30 j · Application · Origine ; chaque tuile : libellé `text-xs text-mute`, valeur `text-xl font-medium tabular-nums text-ink`.
4. **Suivi d'entretien** (carte, `id="interview"`, `aria-labelledby`) : état en une ligne (`text-sm`) : « Pas encore contacté » / « Contacté le 10 déc. » / « Entretien fait le 10 déc. » ; `text-xs text-mute` « Modifié par Fatou le 10 déc. à 14 h 05 ». Formulaire `PATCH /teams/dashboard/users/:id/interview` avec `<textarea name="notes" rows="5" maxlength="2000">` (label visible « Notes d'entretien », compteur non requis) et trois boutons de soumission `name="step"` : « Marquer contacté » (`value="contacted"`, caché si déjà contacté ou interviewé), « Entretien fait » (`value="interviewed"`, caché si déjà fait), « Enregistrer les notes » (`value="notes"`). Succès : redirection 303 vers la fiche `#interview` avec un toast « Suivi enregistré ». Erreur (notes > 2 000) : la fiche est rendue en 422, le texte saisi reste dans le champ, message `text-sm text-danger` sous le champ, relié par `aria-describedby`, `aria-invalid="true"` sur le champ.
5. **30 dernières actions** (carte) : `h2` « Dernières actions » ; liste plate `ol divide-y divide-line`, chaque `li` `flex justify-between gap-3 py-2 text-sm` : à gauche le libellé français du fait (table fermée en I18n, ex. `exercise_completed` → « A terminé un exercice », `lesson_read` → « A lu une fiche de cours », `login_succeeded` → « S'est connecté », `active_day` n'est **pas** affiché, nom inconnu → « Autre action ») ; à droite `<time datetime="…">` `text-mute` « 10 déc. · 14 h 05 ». Aucune propriété du journal n'est affichée. Vide : « Aucune action enregistrée ces 90 derniers jours. »

**Tokens** : couleurs du design system seulement (`text-ink`, `text-mute`, `text-brand`, `text-danger`, `bg-white`, `bg-mist`, `bg-brand`, `border-line`) ; aucun attribut `style` ; vocabulaire « fiche de cours », jamais « leçon ».

**Comportement Turbo** : navigation de pages complètes (`Turbo Drive`), aucune cible Turbo Frame ni Stream ; le formulaire de suivi soumet en Turbo Drive (303 → fiche, 422 → rendu de la fiche).

**États obligatoires**
- Vide (liste) : dans la carte de liste, « Personne ne correspond à ces filtres. » `text-sm text-mute` + « Effacer les filtres » ; sans aucun filtre et aucune personne du rôle : « Aucun élève pour l'instant. » (par rôle).
- Chargement : sans objet (rendu serveur).
- Erreur de lecture : `teams/dashboards/_frame_error` à la place de la carte « 10 à appeler » et de la liste ; en-tête, onglets et filtres restent ; statut 500.
- Succès : décrit ci-dessus.
- Hors équipe : 404, jamais 403.

**Accessibilité** : tableau avec `<caption class="sr-only">` et `<th scope>` ; liens et boutons ≥ 48×48 px (`min-h-tap`) ; focus visible (`focus-visible:outline-2 focus-visible:outline-brand`) ; le lien WhatsApp a `aria-label` « Écrire sur WhatsApp à <nom> » et l'appel « Appeler <nom> » ; dates en `<time datetime>` ; badges en texte, jamais la seule couleur.

**Mesure du temps passé (invisible)** : le `<body>` d'un compte élève, enseignant ou direction connecté reçoit `data-controller="… presence"` et `data-presence-url-value="/analytics/presence"`. Le contrôleur n'affiche rien, n'écrit rien dans la page et n'émet aucun message en cas d'échec.

## 4. Conséquences

- Huitième onglet du Cockpit : la barre défile à 390 px (déjà prévu par UDR-0201).
- La ligne « visites d'un écran et temps passé » de « Non mesuré » (UDR-0175) devient « visites d'un écran ».
- Tout nouveau chiffre de la liste doit dire sa définition dans le sous-titre ou l'en-tête de colonne.
