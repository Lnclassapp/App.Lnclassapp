# UDR-XXXX : Accueil élève — « Ton prochain exercice » en tête, « Ma classe » sans cul-de-sac
<!-- index
titre: Accueil élève : « Ton prochain exercice » en tête
statut: Accepté
adr-lie: [XXXX](../adr/XXXX-evenements-d-usage-v2.md)
problematique: l'élève ouvre l'accueil pour faire un exercice et lit d'abord une carte de classe, un QR et quatre raccourcis ; « Ma classe » peut ne rien proposer
-->

| | |
|---|---|
| **Statut** | Accepté (décision D1 de l'audit du 2026-10-07 appliquée selon l'option prudente du journal : carte en tête ; les points de « À trancher » restent au porteur) |
| **Date** | 2026-12-09 |
| **Chantier** | `docs/chantiers/pilotage-produit` (vague 3, lot J) |
| **ADR lié** | ADR-XXXX (événements d'usage v2), ADR-0089 |
| **Amende** | UDR-0173 §3 « Accueil » (point 3 carte de classe, point 4 case « Inviter ») et règle 1 ; UDR-0174 (la carte n'est plus réservée à l'activation) ; UDR-0132 §3.2 et §3.3 (états de la carte, reprise) ; UDR-0181 (la case « Inviter » quitte la grille) ; UDR-0182 et UDR-0179 (le QR passe dans « Ma classe ») |
| **Remplacé par** | — |

---

## 1. Contexte

Audit du 2026-10-07 : la tâche principale de l'élève (« qu'est-ce que je fais maintenant ? ») n'est pas visible sans défiler. Sur l'accueil actuel, la carte héros porte la classe, un QR, « Scanner », « Entrer en classe » et le partage WhatsApp : quatre actions, aucune ne lance un exercice. L'exercice à faire vient plus bas dans « À faire ». « Ma classe » a, sans devoir ni notion à revoir, une carte « Entraîne-toi seul » (retouche X2) mais le QR et le partage n'y sont pas.

Maquette de référence : `docs/chantiers/pilotage-produit/maquettes/eleve-accueil.html`. Audit : `docs/chantiers/audit-ux-roles/audit.md` §1 (« Accueil »).

## 2. Décision

1. **D1 : la carte « Ton prochain exercice » est la première chose de l'accueil**, à cheval sur le bandeau bleu, avec **un seul bouton**. Elle remplace la carte de la classe. UDR-0174 l'avait ramenée pour l'activation seulement ; elle devient permanente (le libellé « Ton premier exercice » reste tant que l'élève n'a réussi aucun exercice).
2. **Une action, une porte** (UDR-0173 règle 3) : le QR, « Scanner », « Entrer en classe » et le partage WhatsApp quittent l'accueil. Le QR et le partage vivent dans « Ma classe » ; l'entrée de « Ma classe » est le libellé de classe du bandeau.
3. **La série de la semaine est personnelle** : jours travaillés sur 5, dans le bandeau. Jamais de classement, jamais de comparaison, jamais de message de perte.
4. **« Ma classe » n'est jamais un cul-de-sac** : chaque état de l'écran porte un geste (devoir, fiche à revoir, entraînement seul, inviter l'enseignant).

Pourquoi une carte plutôt que « À faire » en tête : « À faire » est une liste ; l'élève sur Android d'entrée de gamme, souvent hors forfait, veut un tap. Pourquoi pas de classement dans la série : les élèves sont mineurs et l'audit (§1) a déjà écarté les comparaisons.

## 3. Règles d'implémentation

> Contrat d'exécution : un agent écrit les vues à partir de cette section seule. Skill `ecrans-wave` à charger.

### 3.1 Structure de l'accueil (390 px d'abord)

```
#student_home
├── header.student-band                  bandeau bg-brand, min-h-wave-band (187 px)
│   ├── avatar (lien « Mon compte »)     inchangé (UDR-0173)
│   ├── a#student_band_class             « 6ème B · LMH ›  » : texte text-sm text-band-ink, zone ≥ 48 px, vers student_classroom_path ; absent sans classe
│   ├── a#student_help                   aide en icône seule, aria-label « Besoin d'aide ? » (inchangé)
│   └── div#student_week                 la série (§3.3) ; absente tant que l'élève n'a travaillé aucun jour
├── section#student_next_step            la carte (§3.2), à cheval : max-lg:-top-wave-card max-lg:-mb-wave-card
├── nav#student_subjects                 « Mes matières » : grille 4 colonnes, matières puis « Plus »
├── section communication/messages       annonces (inchangé, masqué sans annonce lisible)
├── section#student_to_do                « À faire » (UDR-0132, amendement du 2026-11-12), sans l'exercice de la carte
└── turbo_frame student_home_recent_activity   « Historique » (inchangé)
```

- **Supprimés de l'accueil** : `_class_card` (nom, établissement, QR, « Scanner », logo, « Entrer en classe »), la case `li#student_invite_cell` de la grille. `_class_card` et son bouton QR (`#student_school_qr_button`, fenêtre `#student_school_qr_dialog`, UDR-0182) sont déplacés dans « Ma classe » (§3.5), pas réécrits.
- **Gardés** : la bannière « Ton enseignant n'est pas sur Lnclass ? » (`_invite_banner`, seule porte « Inviter l'enseignant » de l'accueil, UDR-0173 §3 point 7), le calcul du bouton « Plus » et sa feuille (UDR-0181), la fenêtre « Ton premier exercice » (UDR-0185), l'ordre « annonces → À faire → Historique ».
- **Ordinateur (≥ lg)** : même contenu, une colonne `max-w-180`, pas de bandeau ; la série et le libellé de classe passent en tête de colonne, au-dessus de la carte ; la carte est pleine largeur, bouton de largeur naturelle.
- **Pas de barre basse** (UDR-0132 §2.2 et audit D2 inchangés) : la maquette en montre une pour tous les rôles, ce n'est pas une consigne.

### 3.2 La carte `#student_next_step` (`classroom/student_homes/_next_step` et `next_step/_*`)

Carte `rounded-card bg-white p-5 shadow-lift`, `section aria-labelledby="student_next_step_title"`. Contenu, de haut en bas :
1. surtitre `text-xs font-medium tracking-wide text-brand-strong uppercase` : « Ton prochain exercice » (« Ton premier exercice » tant que l'élève n'a réussi aucun exercice, UDR-0174) ;
2. titre `h2#student_next_step_title`, `text-xl font-medium text-ink` (`line-clamp-2`) ;
3. détail `text-sm text-mute` : « Maths · devoir de M. Touré · à rendre jeudi · 6 questions, 10 min » (matière, origine, échéance, taille) ; un exercice conseillé dit « conseillé pour ton niveau » à la place du devoir ;
4. `ui_button variant: :primary`, pleine largeur sous 640 px, `min-h-tap` : « Commencer », ou « Reprendre à la question N » si une copie est en cours.

**Règle de choix** (query de l'accueil ; le premier cas vrai gagne ; elle réutilise `NextExerciseQuery` et les états de `next_step/`, qui n'ont pas été supprimés par UDR-0173) :

| # | Condition | Titre de la carte | Bouton |
|---|---|---|---|
| 1 | Pas de classe active | « Choisis ta classe » (champ code, « Je n'ai pas de code », UDR-0132 amendement du 2026-11-12 inchangé) | « Rejoindre » |
| 2 | Accès bloqué (`access.blocked?`, jamais pendant la bêta) | « Ta période gratuite est terminée » | « Voir l'abonnement » (`billing_subscription_path`) ; l'avis `billing/subscriptions/_home_notice` n'est alors pas rendu : un seul avis |
| 3 | Au moins un exercice assigné non terminé | l'exercice : en retard d'abord (le plus ancien), sinon l'échéance la plus proche ; une copie en cours l'emporte entre deux exercices à égalité | « Commencer » ou « Reprendre à la question N » ; pastille `ui_badge` « En retard · jeudi 8 oct. » (`warning`) ou « À rendre jeudi » (`brand`) ; « Et N autres en retard › » vers « Ma classe » si N ≥ 1 |
| 4 | Tout l'assigné est terminé et une fiche est à revoir | la fiche à revoir la plus ancienne | « Revoir la fiche » |
| 5 | Sinon (aucun devoir, ou tout fait) | l'exercice conseillé du niveau (`NextExerciseQuery`) ; tout fait : surtitre « Tout est fait » et « 6 exercices faits sur 6 cette semaine » | « Faire cet exercice » ; si le niveau n'a aucun exercice publié : « Choisir un exercice » → `courses_path` (jamais une carte sans bouton) |

L'exercice de la carte **sort de « À faire »** et la copie en cours **sort de l'Historique** (UDR-0174 règle « une porte par action »).

### 3.3 La série de la semaine (`#student_week`)

- **Jour travaillé** : jour d'Abidjan, lundi à dimanche de la semaine en cours, où l'élève a terminé au moins un exercice. Lu dans `exercise_sessions` (terminées) : **aucun nouvel événement**, aucune écriture.
- Cinq segments (`div.flex.gap-1.5` de cinq `i.h-2.flex-1.rounded-full`) : rempli `bg-on-brand`, vide `bg-on-brand/30` ; au-delà de 5 jours, les cinq restent remplis et le texte dit le vrai nombre. Texte `text-sm text-band-ink` : « 3 jours cette semaine » (« 1 jour »). Le groupe porte `role="img"` et `aria-label` « 3 jours de travail cette semaine sur 5 ».
- **Zéro jour (le lundi, ou une semaine sans exercice)** : le bloc entier est absent (règle 2 : pas de segments vides, pas de phrase). Il redevient visible au premier exercice terminé de la semaine.
- Remise à zéro silencieuse chaque lundi : jamais « tu as perdu ta série ». Aucun chiffre d'un autre élève n'entre dans le calcul ni dans le rendu.

### 3.4 Grille « Mes matières »

`_subjects` : les matières (`MAX_SUBJECTS` inchangé), puis la case « Plus » (`li#student_more_cell`) ; **plus de case « Inviter »**. Noms entiers (« Physique-Chimie », audit §1). Le point ambre d'une matière en retard reste (`warning-dot`, seul usage de l'ambre ici avec la pastille de retard de la carte).

### 3.5 « Ma classe » (`classroom/student_classrooms/show`)

Écran intérieur inchangé (`content_for :inner`, flèche retour vers l'accueil). Ordre : (1) `ul#student_classroom_invite` : **une** ligne plate dans une carte blanche, « Inviter des camarades » (détail : nom de la classe), valeur `chevron-right`, qui ouvre la fenêtre existante `#student_school_qr_dialog` (QR en grand et « Partager sur WhatsApp », UDR-0182) ; (2) `_no_teacher` si la classe n'a pas d'enseignant ; (3) exercices assignés, notions à revoir, cours, exercices traités, comme aujourd'hui.

**Sans cul-de-sac** : tout l'écran sauf (1) est vide pour l'élève sans devoir, sans notion à revoir, sans cours et sans exercice traité ; `_practice` (« Entraîne-toi seul », bouton vers `courses_path`, retouche X2) prend alors la place, et la ligne « Inviter » reste. Sans classe active, l'adresse redirige vers l'accueil (comportement actuel du contrôleur), qui porte « Choisis ta classe ».

### 3.6 États obligatoires

- **Vide** : sans classe, carte « Choisis ta classe » (état 1) ; la série est absente ; la grille garde les matières du dernier niveau (UDR-0132, amendement) ; « À faire » et Historique masqués s'ils sont vides.
- **Chargement** : la carte et la série sont rendues avec la page (aucun squelette, aucun frame, visibles sans attendre). Seul l'Historique garde son cadre différé.
- **Erreur** : si la query de la carte échoue, elle est rapportée (`Rails.error.report`) et la carte devient `ui_error_state` « Ton exercice ne s'est pas chargé. Réessayer » (lien vers `student_home_path`) ; le reste de la page s'affiche. Un démarrage refusé (pause, abonnement) suit les messages existants du démarrage.
- **Hors ligne** : inchangé (`keep_offline`, UDR hors-connexion) ; la carte n'ajoute aucune requête.
- **Succès** : états 3 à 5 de §3.2.

### 3.7 Jetons et Turbo

Jetons du design system seulement (`bg-brand`, `bg-white`, `bg-mist`, `bg-on-brand`, `text-band-ink`, `text-brand-strong`, `text-ink`, `text-mute`, `shadow-lift`, `rounded-card`, `min-h-tap`) ; aucun hex, aucun `style=`, aucun `dark:`, aucune valeur arbitraire ; graisse 500 au plus dans tout code ajouté (les 600/700 de `WAVE_WEIGHT_SCREENS` ne s'étendent pas). Les pastilles pastel gardent leurs valeurs sombres. Le bouton « Commencer » est un `button_to` (POST `exercise_sessions_path`, Turbo, redirection vers la copie) avec `data-turbo-prefetch="false"` sur la section. Aucune requête JavaScript ajoutée.

### 3.8 Accessibilité

Cibles ≥ 48 px (le libellé de classe du bandeau compris, étendu par une zone invisible) ; la carte est une `section` nommée par son `h2` ; le bouton porte `aria-label` avec le titre de l'exercice ; la série est dite en texte et par `aria-label`, jamais par la couleur seule ; l'urgence est dite en mots (« En retard »), jamais par l'ambre seul ; contraste `band-ink` sur `brand` ≥ 4,5:1 (valeur de l'UDR-0132) ; ordre de tabulation : avatar → libellé de classe → aide → bouton de la carte → grille → annonces → À faire → Historique ; `prefers-reduced-motion` respecté ; 390 px d'abord, vérifié aussi à 1440 px, thèmes clair et sombre.

### 3.9 Ce que l'écran remplace

La carte de classe de l'accueil (`_class_card`), la case « Inviter » de la grille, l'accès à « Ma classe » par un bouton de carte (désormais le libellé du bandeau). Ce que l'écran n'ajoute pas : rien ne s'empile, une action en entre, quatre en sortent.

### 3.10 Ce qui est mesuré

Aucun nouvel événement. Lectures : élèves activés et North Star (Cockpit, `exercise_completed`) ; **délai entre `app_opened` et `exercise_started` le même jour** (cible : le médian baisse ; lecture à la demande, aucun écran dans ces vagues) ; `empty_state_seen` (`screen: student_classroom`) quand `_practice` s'affiche, et `help_requested` (`screen: student_home`), écrits par le lot E5 de la vague 2 (ADR-XXXX §4.2) ; `class_link_shared` canaux `qr` et `whatsapp` pour l'usage du QR dans « Ma classe ». Succès du lot : l'activation (élèves activés) ne baisse pas, et la part des ouvertures d'accueil qui mènent à un exercice le même jour monte.

## 4. Conséquences

- UDR-0173 : la règle 1 devient « Accueil : le prochain exercice ». La carte « Prochain exercice » existe de nouveau sur l'accueil (elle reste interdite dans la matière et la leçon). La skill `ecrans-wave` et la copie de la charte du dépôt le disent à la fusion.
- Interdit sur l'accueil élève : un second bouton principal, un QR, un classement ou une comparaison de série, un segment de série vide, une phrase « rien à faire ».
- Un tap suffit pour un exercice conseillé ou assigné ; le chemin grille → matière → leçon → exercice reste celui du choix libre.
- Retour arrière : par le commit précédent, pas par un interrupteur (UDR-0132).

## 5. À trancher (porteur)

Aucune de ces décisions n'est irréversible ; l'option prudente est appliquée plus haut.

- **« Bonjour <prénom> » dans le bandeau** (la maquette l'affiche ; UDR-0084 §3.5 le refusait). Appliqué : titre `sr-only` inchangé, pas de salutation visible.
- **Objectif de 5 jours et définition du jour travaillé** (≥ 1 exercice terminé). Autres : 3 jours ; compter aussi un exercice commencé.
- **Entrée « Révisions »** (maquette : tuile de la grille et onglet). Destination non fixée (fiches de révision, ou salle d'étude). Appliqué : non ajoutée ; la feuille « Plus » (UDR-0181) reste le lieu des entrées à venir.
- **Bannière « Inviter l'enseignant »** : gardée sur l'accueil (seule porte de ce geste) ; la maquette la retire. Autre : la laisser dans « Ma classe » (`_no_teacher`) seulement.
- **Accès bloqué** (§3.2, état 2) : la carte porte le blocage au lieu de l'avis ; à relire quand l'abonnement ouvrira après la bêta.
