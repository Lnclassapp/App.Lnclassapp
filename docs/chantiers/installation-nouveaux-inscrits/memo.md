# Memo — Installation proposée aux nouveaux inscrits

| | |
|---|---|
| **Type de cycle** | bugfix |
| **Statut** | planifié |
| **Ouvert le** | 2026-12-09 |
| **Branche** | `fix/installation-nouveaux-inscrits` |
| **Programme** | — |

---

## Symptôme

Le porteur (2026-12-09) : « Plusieurs élèves me disent qu'ils ne voient pas l'option [d'installer l'application] lors de leur inscription. »

## Reproduction

- Téléphone Android (Chrome) ou iPhone (Safari), élève qui vient de s'inscrire, aucune copie rendue : l'accueil élève ne contient pas `dialog#install_banner`, à chaque visite et à chaque connexion.
- Même résultat pour un élève sans aucun exercice à faire (sans classe) : la fenêtre « Ton premier exercice » ne s'ouvre pas, la pop-up d'installation non plus.
- Enseignant nouvellement inscrit : pas de pop-up tant qu'aucune classe n'a 5 élèves ayant terminé un exercice et qu'aucun devoir n'a été donné.
- Direction : la pop-up n'existe sur aucun de ses écrans.

## Portée

- Élèves : depuis le 2026-11-21 (`3df8c7839`, fenêtre « Ton premier exercice »). Enseignants : depuis l'accueil « À faire aujourd'hui » (UDR-0200). Direction : depuis toujours.
- Tous les nouveaux inscrits. Rendu seul : aucune donnée à réparer.

## Décision du porteur

2026-12-09 : « Lancer le correctif pour tous les users ». L'installation est proposée sur l'accueil de chaque rôle (élève, enseignant, direction) dès l'inscription, sans jamais deux fenêtres ouvertes en même temps. Amende UDR-0078, UDR-0179 §3.2 et UDR-0200 §3.3 : voir `UDR-XXXX-installation-proposee-a-tous`.

## Hors périmètre

- Les pages publiques avant l'inscription (chantier `installation-avant-inscription`) : la fiche d'application reste réservée au compte connecté.
- Le contenu de la pop-up (textes élève et enseignant, mode d'emploi iPhone) et le silence de 3 jours après « Plus tard ».
- L'équipe Lnclass.

## Portes de sortie

- [x] Tests de reproduction écrits AVANT le correctif, lancés et vus rouges pour la bonne raison.
- [x] Correctif à la cause ; tests verts ; suites des contextes touchés vertes.
- [ ] `bin/ci-quiet` vert, ligne de preuve dans la PR.
- [ ] Challenger empirique : parcours rejoué dans l'application à 390 px (élève sans copie, élève avec la fenêtre « Ton premier exercice », enseignant neuf, direction), et cas symétrique (« Plus tard » tait encore 3 jours ; l'app installée ne montre rien ; jamais deux fenêtres).
