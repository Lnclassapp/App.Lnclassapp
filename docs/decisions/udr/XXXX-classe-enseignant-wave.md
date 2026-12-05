# UDR-XXXX — Écran Classe de l'enseignant, style Wave
<!-- index
titre: Écran Classe de l'enseignant, style Wave
statut: Accepté
date: 2026-12-05
adr-lie: [Assignation d'exercices](../adr/0072-assignation-d-exercices-et-echeance-a-la-prochaine-seance.md)
problematique: Comment l'écran Classe du compte enseignant suit les écrans minimalistes de l'élève, et que lit l'enseignant d'une classe partagée ?
-->

**Chantier** [ux-compte-enseignant](../../chantiers/ux-compte-enseignant/plan.md) · **Date** 2026-12-05 · **Statut** Accepté · **Décision du porteur** 2026-12-05

## 1. Contexte

L'écran Classe empilait un bloc d'inscription, une ligne de jours de séance, des cartes d'exercices, des fiches à revoir et une liste d'élèves sous un compteur « 40 en retard · 0 à jour ». Dans une classe partagée, l'enseignant de mathématiques y lisait aussi les devoirs de français de son collègue, sans pouvoir agir dessus.

## 2. Décision

L'écran suit les règles de l'élève (UDR-0173 §3) : fond gris, cartes blanches, listes plates à valeur à droite, 3 lignes puis « Voir plus (n) ». **Règle de lecture : dans sa classe, l'enseignant ne voit que les devoirs de ses matières dans l'établissement de la classe** (ADR-0103). Ceux des collègues d'autres matières n'apparaissent plus sur son écran. L'équipe, qui n'a pas de matière, les voit tous. C'est un affichage : aucun droit d'accès ne change.

## 3. Règles d'implémentation

**3.1 Devoirs de ses matières**
- `ClassroomOverviewQuery` filtre les assignations par les matières de l'enseignant (`teacher_id`) ; sans `teacher_id` (équipe), toutes.
- Le même filtre porte sur les calculs de la liste : « N devoirs en retard », « En retard », « À jour », note et médaille d'un élève ne comptent que les devoirs visibles.
- Titre : « Devoirs de <matière> » quand les devoirs lus sont d'une seule matière (un sigle garde ses majuscules), sinon « Devoirs ». Section masquée sans devoir.
- Le suivi d'un devoir d'une autre matière reste joignable par son adresse : aucun contrôle d'accès n'est ajouté ici (journal du chantier, À trancher).

**3.2 En-tête et menu ⋮**
- `shared/screens/_inner_header` : flèche retour (`aria-label`), titre = nom de la classe, sous-titre « établissement · année · séances le <jours> » (« jours de séance à renseigner » à défaut) ; menu ⋮ à droite (`actions:`).
- Menu : « Inscrire des élèves » (détail « Code … · WhatsApp, lien, QR code ») ouvre la fenêtre `#classroom-invite` qui contient le bloc `_link` ; « Jours de séance » (détail : les jours, ou « À renseigner ») ouvre la fenêtre de modification (frame `modal`). Pas de menu sans entrée. Pas d'« Archiver la classe » : l'action n'existe pas pour l'enseignant.
- Une classe sans élève garde le bloc d'inscription en tête de l'écran (jamais d'écran vide) et n'a pas l'entrée « Inscrire des élèves ».
- La barre latérale reste dès `lg` ; l'enseignant n'a pas de barre du haut hors accueil (UDR accueil-enseignant-actions §3.4).
- Ligne de devoir : titre en entier, détail « type · pour <date> » + pastille « N en retard » (pas fait et échu), valeur « 10/40 » avec « faits » dessous, toute la ligne mène au suivi ; sans droit de suivi, ligne sans lien ni valeur.

**3.3 Fiches à revoir** : une ligne plate (titre, « N élèves n'ont pas encore levé cette fiche », chevron), 3 puis « Voir plus (n) ». Masquée sans fiche. La page de la direction garde sa liste.

**3.4 Élèves**
- Titre « N élèves · M nouveaux » (balise `#classroom_roster_title`, `tabindex=-1`, focus rendu par le retrait d'un élève).
- Champ gris plein « Chercher un élève », sans bouton visible ; sans JavaScript, Entrée envoie.
- Filtres chiffrés, un seul à la fois, dans cet ordre : Tous (N), En retard (N), À jour (N) — ces deux seulement s'il y a un devoir —, Pas encore (N), Bronze, Argent, Or, Diamant. Paramètres : `state=late|up_to_date`, `badge=…` ; la recherche `q` les accompagne. La rangée défile, un fondu à droite dit qu'il y a une suite.
- Ligne : avatar, nom, « N devoirs en retard », pastille « En retard » ou « À jour » à droite ; toute la ligne mène à la fiche de l'élève.

**3.5 « Voir plus (n) »** : devoirs, fiches et élèves montrent 3 lignes ; le bouton révèle les autres sans requête (contrôleur `reveal`). La liste d'élèves rend donc tous les élèves du filtre : la pagination serveur (`page=`) disparaît.

**Tokens, états, accessibilité** : jetons du design system uniquement (`bg-mist`, `bg-white`, `bg-line`, `text-mute`, `bg-brand`, …), clair et sombre ; cibles ≥ 48 px ; les titres de section sont visibles à toute largeur (écran intérieur).

## 4. Conséquences

- Un enseignant ne voit plus, sur sa classe, le travail d'un collègue d'une autre matière ; il garde l'accès à son suivi par l'adresse (à trancher).
- `ClassroomOverviewQuery` perd `page:` et gagne `state:` ; l'aperçu porte `state_filter` et `not_yet_total`.
- `shared/screens/_row` accepte une ligne sans lien (`href` nil) et `link_data`, `_group` un groupe sans titre, `_inner_header` des `actions`, `ui_dropdown_item` un `detail`.
