# UDR-0198 : Accueil direction — l'adoption des enseignants d'abord, plus de rouge
<!-- index
titre: Accueil direction : adoption des enseignants, plus de rouge
statut: Accepté
adr-lie: [0154](../adr/0154-evenements-d-usage-v2.md)
problematique: l'accueil de la direction dit les effectifs et des pastilles rouges, pas si ses enseignants utilisent Lnclass ni quoi faire pour chacun
-->

| | |
|---|---|
| **Statut** | Accepté (décision D3 de l'audit du 2026-10-07 appliquée selon l'option prudente du journal : plus de rouge, l'ambre pour l'inactivité seulement ; les points de « À trancher » restent au porteur) |
| **Date** | 2026-12-09 |
| **Chantier** | `docs/chantiers/pilotage-produit` (vague 3, lot K) |
| **ADR lié** | ADR-XXXX (événements d'usage v2), ADR-0065 |
| **Amende** | UDR-0074 §2 (points 3 à 5 : bulles de niveau, pastille rouge/jaune/verte), §3.2 à §3.4 et §3.11 (structure, carte « Établissement », niveaux, activité) ; UDR-0164 (alerte « classes avec peu d'activité » retirée, reste la lecture « N sur M ») ; UDR-0084 §3.7 (« Faits seul (7 j) » sort de l'accueil) |
| **S'appuie sur** | UDR-0100 (aucune mention d'un autre établissement), UDR-0128 (message prêt dans le lien WhatsApp), UDR-0092 (gestes par rang) |
| **Remplacé par** | — |

---

## 1. Contexte

Audit du 2026-10-07 (§3, « Accueil ») : l'accueil de la direction ne dit pas si l'établissement travaille. Les effectifs sont en tête, le taux de rendu est une pastille de 14 px sans chiffre, « Faits seul (7 j) : 0 » se répète sous chaque niveau, une légende rouge/jaune/verte occupe une ligne, et un établissement sans enseignant affiche en vert « Rien à signaler ». La question de la direction est « mes enseignants utilisent-ils Lnclass ? », et l'écran ne lui donne ni la réponse ni un geste. Elle consulte surtout au téléphone. Écart assumé en UDR-0074 (rouge, jaune, vert) : D3 l'avait signalé comme contraire à la charte (« jamais de rouge ; ambre = urgence »).

Maquette de référence : `docs/chantiers/pilotage-produit/maquettes/direction-accueil.html`.

## 2. Décision

1. **L'adoption des enseignants ouvre l'accueil** : « 4 sur 6 ont donné un devoir », une barre, puis un geste par enseignant à relancer.
2. **D3 : plus aucun rouge dans l'espace direction.** Ni pastille rouge, jaune ou verte, ni légende. Un taux faible n'est pas coloré : barres de marque, chiffres écrits. **L'ambre dit une chose : l'inactivité** (un enseignant ou une classe sans devoir depuis plus de 7 jours).
3. **Les niveaux deviennent des lignes plates** avec une barre et « N sur M » (Wave), et remplacent les bulles illustrées et leurs pastilles.
4. **Rien n'est vide ni faussement rassurant** : « Rien à signaler » disparaît ; une section sans ligne est absente.
5. **Chercher un élève** reste en bas, dans un champ gris plein (règle 6 de Wave). Le fil d'activité quitte l'accueil pour la destination « Établissement » (la maquette le prévoit).

Pourquoi des lignes et non des bulles : la bulle d'UDR-0074 ne montrait la comparaison que par la pastille ; une ligne dit le niveau, la barre et le chiffre d'un coup d'œil à 390 px, sans légende. Pourquoi le devoir donné pour dire « adopté » : c'est le geste que le PRD (§2) attend de ses enseignants, et la direction le comprend sans glossaire.

## 3. Règles d'implémentation

> Contrat d'exécution. Page : `school_admin/classrooms/index`. Composants `shared/screens/_group` et `_row`, `ui_progress`. UDR-0100 s'applique : un enseignant partagé n'est compté que sur les classes de cet établissement, aucune mention d'un autre.

### 3.1 Structure (390 px d'abord)

```
ui_page_header  « Bonjour, Paul »  + sous-titre « Lycée Modèle Horizon · 7 derniers jours (du 3 au 9 déc.) »
#staff_arrivals                          bandeau d'arrivée des directions (UDR-0070 §3.3), inchangé
section#direction_home_adoption          la carte d'adoption (§3.2)
ul#direction_home_figures                trois chiffres (§3.3)
section#direction_home_levels            « Devoirs rendus par niveau » : lignes plates (§3.4)
section#direction_home_watch             « À surveiller » : alertes de classe (§3.5) — absente sans ligne
section annonces (carrousel, lecture seule, UDR-0074 §3.10)    inchangée, absente sans annonce lisible
form#direction_home_student_search       « Chercher un élève » (§3.6)
```

- **Fenêtre** : les **7 derniers jours glissants**, jour d'Abidjan, aujourd'hui compris. Un lundi matin ne dit pas « 0 sur 6 », et la même fenêtre sert aux alertes « sans devoir depuis 7 jours » (audit §3). Le sous-titre le dit en toutes lettres.
- **Retirés** : `_school_card` (nom de l'établissement en carte, chiffres d'inventaire en tête, alertes), `_levels` en bulles, la pastille et `school_admin/shared/_signal_legend`, la ligne « Faits seul (7 j) : N » sous chaque niveau, la carte « Activité récente » et son cadre différé `direction_home_activity_feed` (la même activité s'affiche dans « Établissement », UDR-0056 ; elle y garde son cadre et son « Voir plus »). La navigation et l'adresse ne changent pas.

### 3.2 Carte d'adoption (`school_admin/classrooms/_adoption`)

`ui_card id: "direction_home_adoption"` (carte blanche `rounded-card`) :
1. libellé `text-sm text-mute` : « Vos enseignants, 7 derniers jours » ;
2. `h2` `text-2xl font-medium text-ink tabular-nums` : « 4 sur 6 ont donné un devoir » (accord au singulier : « 1 sur 1 a donné un devoir ») ;
3. barre `ui_progress` (piste `bg-line`, remplissage `bg-brand`), `role="img"` et `aria-label` identique au titre ;
4. liste plate (`row`, 3 lignes puis « Voir plus (n) ») des enseignants qui appellent un geste, dans cet ordre : (a) **inactif** : au moins une classe et aucun devoir depuis 7 jours ou plus ; (b) **sans classe** : inscrit, aucune classe déclarée ; plus ancien d'abord dans chaque groupe.

**Enseignant adopté** : au moins un `assignment_created` de cet enseignant sur une classe **de cet établissement** dans la fenêtre. Enseignants comptés : ceux de `SchoolTeachersQuery` (la définition de la page « Enseignants », retirés exclus). Cette définition est volontairement plus stricte que celle du Cockpit (suivi et relance comptent aussi en « enseignant actif » côté équipe) : voir « À trancher ».

Ligne (a) : pastille d'initiales `bg-warning-soft text-warning`, nom et matière (`text-base font-medium`), détail `text-sm text-mute` « aucun devoir depuis 3 semaines · 2 classes » (jamais « 21 jours » ; « jamais » si aucun devoir n'a jamais été donné), valeur à droite : lien « Lui écrire ». Ligne (b) : pastille `bg-tint-green`, détail « inscrit, pas encore de classe », lien « Envoyer le lien ».
- « Lui écrire » : `whatsapp_share_url` d'un message prêt (UDR-0128) « Bonjour <prénom>, je n'ai pas vu de devoir sur Lnclass ces dernières semaines. Je peux vous aider ? » ; **aucun numéro** n'est lu ni exposé (la direction choisit le contact dans WhatsApp), nouvel onglet.
- « Envoyer le lien » : la route de partage WhatsApp de l'établissement qui enregistre `class_link_shared` (`kind: school`, canal `whatsapp`) puis redirige ; message « Bonjour <prénom>, déclarez vos classes sur Lnclass : <lien de l'établissement> ».
- Les liens d'action suivent les gestes par rang (UDR-0092) : un rang qui n'a pas le geste d'inviter ne voit pas « Envoyer le lien » ; la carte et les chiffres restent lisibles pour tous les rangs.

### 3.3 Trois chiffres

`ul#direction_home_figures.grid.grid-cols-3.gap-2.lg:gap-3` de trois `li.rounded-card.bg-white.p-3` (valeur `font-display text-xl font-medium tabular-nums`, libellé `text-xs text-mute`) :
- « Élèves qui ont travaillé » : `142 sur 196`, élèves présents ayant terminé au moins un exercice dans la fenêtre ; variation dite en texte, signe et flèche, **en nombre d'élèves** contre les 7 jours précédents (« ↑ 13 de plus »), jamais par la seule couleur, absente sans fenêtre précédente ;
- « Devoirs rendus » : `27 sur 38` (somme des copies rendues sur somme des attendus des devoirs de la fenêtre, comme `submission_rate` d'UDR-0074 §3.2 sans l'arrondi) ;
- « Classes » : `14`.
Un dénominateur à 0 s'écrit « — », jamais « 0 % » ni « 0 sur 0 ».

### 3.4 « Devoirs rendus par niveau » (`_levels`, réécrit)

`shared/screens/group` (`id: "direction_home_levels"`, `total:` = nombre de niveaux) ; une ligne par niveau ayant au moins une classe active, triés par `levels.position`, **tous du même bleu** : titre du niveau, barre `ui_progress` (`bg-brand` sur `bg-line`, largeur = rendus/attendus), valeur à droite « 27 sur 38 » (`font-medium tabular-nums`) ; détail `text-sm text-mute` seulement pour le niveau le plus faible : « Tle D : 2 devoirs rendus sur 40 attendus ces 7 jours » (un compte, pas un jugement). Toute la ligne est un lien vers la page du niveau (`school_admin_level_path`). 3 lignes puis « Voir plus (n) ». Sans classe active : la carte vide existante d'UDR-0074 §3.4 (« Aucune classe cette année », bouton « Voir l'établissement »). Aucune pastille, aucune légende, aucun mot de couleur dans le nom accessible : la ligne est lue « Tle, 2 sur 40 ».

**D3 s'applique à tout l'espace direction** : `WorkSignal` ne produit plus de pastille ; dans `school_admin/`, aucun rendu de `signal-red`, `signal-yellow` ou `signal-green` ne subsiste (`levels/show` perd ses pastilles et sa légende, remplacées par la même barre et « N sur M »). Une classe sans devoir depuis plus de 7 jours est marquée d'une pastille ambre « Inactive » en mots, jamais par la couleur seule.

### 3.5 « À surveiller » (les alertes de classe, reprises de `DirectionAlerts`)

Section absente sans ligne : **« Rien à signaler » n'existe plus.** Lignes plates, icône **neutre** (`information-circle` mini, `text-mute`) pour un constat, ambre seulement pour l'inactivité :

| Genre | Condition | Phrase | Lien |
|---|---|---|---|
| `inactive` | établissement non actif | « Votre établissement n'est pas actif : les enseignants ne peuvent pas s'y inscrire. » | « Voir l'établissement » |
| `without_teacher` | classe sans enseignant | « 1 classe sans enseignant : 3ème 2 » | « Inviter des enseignants » (`#school_link`) |
| `without_students` | classe sans élève | « 2 classes sans élève : 6ème 1 et 6ème 4 » | classe → son code |
| `idle_classrooms` | classe avec élèves et sans devoir depuis plus de 7 jours | « 3 classes sans devoir depuis 7 jours » ; icône ambre | la liste des classes concernées |
| ~~`red_signal`~~ | **supprimée** (D3) | — | — |

Quand l'établissement n'a aucun enseignant (`teachers` = 0), la carte d'adoption est remplacée par « Aucun enseignant inscrit » et le bouton « Inviter vos enseignants » (`#school_link`) ; aucun ratio « 0 sur 0 ».

### 3.6 « Chercher un élève »

Libellé de groupe `text-sm text-mute` « Chercher un élève », puis le formulaire GET existant (`school_admin/student_searches/form`, rôle `search`) restylé : champ plein `bg-line rounded-ln`, `min-h-tap`, sans bordure ni bouton visible, `aria-label` « Nom ou prénom d'un élève », espace réservé « Nom ou prénom, 3 lettres au moins ». Comportement et résultats inchangés.

### 3.7 États obligatoires

- **Vide** : voir §3.2 (aucun enseignant), §3.4 (aucune classe), §3.3 (« — »). Une section sans ligne est absente (règle 2).
- **Chargement** : tout est rendu avec la page, lu en direct ou dans le cache de 5 minutes existant (UDR-0074 §3.2, aucune mention à l'écran) ; plus aucun cadre différé sur l'accueil.
- **Erreur** : si la lecture échoue, l'erreur est rapportée (`Rails.error.report`) et la page rend `ui_error_state` « Les chiffres de votre établissement ne se sont pas chargés. Réessayer » (lien vers l'accueil) ; le bandeau d'arrivée et la recherche d'élève restent visibles.
- **Succès** : cartes et lignes ci-dessus.

### 3.8 Jetons, Turbo, accessibilité

- **Jetons** : `bg-white`, `bg-mist`, `bg-line`, `bg-brand`, `bg-warning-soft`, `text-warning`, `bg-tint-*`, `text-ink`, `text-mute`, `text-brand-strong` ; **ni `error`, ni `signal-*`, ni `success` pour un taux** ; aucun hex, `style=`, `dark:`, valeur arbitraire ; graisse 500 au plus. La pastille d'ambre n'apparaît qu'avec le mot « Inactif » ou « Inactive ».
- **Comportement** : pages complètes et liens ; « Voir plus (n) » par `reveal` ; une route de partage (« Envoyer le lien ») ; aucun Turbo Frame sur l'accueil (le cadre d'activité part).
- **Accessibilité** : lignes ≥ 48 px, toute la ligne est le lien ; les barres ont `role="img"` et un `aria-label` en toutes lettres ; la hausse et la baisse sont dites par le signe et le mot ; tableaux inexistants (aucun défilement horizontal à 390 px, audit §3) ; 390 px d'abord, vérifié à 1440 px, clair et sombre.

### 3.9 Ce que l'écran remplace

La carte « Établissement » en tête (effectifs, alertes triangle ambre, « Rien à signaler »), les bulles de niveau et leurs pastilles, la légende de couleurs, les sept « Faits seul (7 j) », la carte d'activité récente. Ce que la direction gagne : la réponse à sa question et un geste par enseignant.

### 3.10 Ce qui est mesuré

`class_link_shared` (`kind: school`, canal `whatsapp`, direction seule, ADR-XXXX §4.1) pour « Envoyer le lien » ; `followup_viewed` côté direction pour les pages de niveau et de classe ouvertes depuis les lignes ; l'adoption elle-même (part des enseignants qui donnent un devoir par semaine) se lit dans l'onglet Établissements du Cockpit (« enseignants actifs / rattachés »). Aucun nouvel événement. **Non mesuré aujourd'hui** : le clic sur « Lui écrire » (un lien de partage sans numéro n'est pas visible du serveur ; voir « À trancher »). Succès du lot : la part des établissements dont au moins la moitié des enseignants donnent un devoir chaque semaine monte ; moins d'établissements affichent « Aucun enseignant » après 14 jours.

## 4. Conséquences

- L'écart d'UDR-0074 (rouge, jaune, vert) est retiré : aucun écran de l'espace direction ne juge une classe par une couleur. L'ambre dit l'inactivité, rien d'autre.
- L'accueil direction compte quatre blocs au plus, jamais vides ; ce qui s'ajoute en retire un autre.
- Le test de pastilles de niveau et la légende (`_signal_legend`) disparaissent avec leurs tests ; `WorkSignal` peut être supprimé quand `levels/show` n'en a plus l'usage.

## 5. À trancher (porteur)

- **Un seul chiffre d'adoption ?** La carte compte « a donné un devoir » (PRD §2) ; le Cockpit compte un enseignant actif s'il a aussi consulté un suivi ou relancé. Appliqué : deux définitions, dites chacune à son écran. Recommandé si le porteur veut un seul chiffre : élargir la carte de la direction.
- **Fenêtre de 7 jours glissants** (maquette : « semaine du 7 déc. »). Autre : la semaine scolaire en cours (un lundi matin dirait « 0 sur 6 »).
- **« Lui écrire » mesuré ou non** : le mesurer demande un événement (`teacher_nudged`, amendement de l'ADR-XXXX §4.1) et une route « enregistrer puis rediriger » ; appliqué : non mesuré.
- **« N sur M » plutôt que « 71 % »** (maquette) : UDR-0164 fait lire des comptes à la direction. Autre : le pourcentage.
- **Annonces** : gardées sous les niveaux (la maquette ne les montre pas) ; **activité récente** : déplacée dans « Établissement ». Autre : l'activité sur l'accueil.
