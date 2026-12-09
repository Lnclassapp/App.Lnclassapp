# Plan d'exécution — Installation proposée aux nouveaux inscrits

## Graphe

```
Lot A — un seul lot (vues d'accueil des trois rôles + contrôleur install + entité enseignant)
```

---

## Lot A — L'installation proposée à chaque rôle dès l'inscription

- **Couche**       : domaine + ui
- **Fichiers**     : `app/views/classroom/student_homes/show.html.erb`
                     `app/views/classroom/teacher_homes/show.html.erb`
                     `app/views/school_admin/classrooms/index.html.erb`
                     `app/views/shared/navigation/_install_banner.html.erb` (en-tête)
                     `app/javascript/controllers/install_controller.js`
                     `app/domain/entities/classroom/teacher_getting_started.rb` (retrait de `install_invite?`)
                     `app/helpers/classroom/*` si `getting_started.install_invite?` y vit
                     `config/locales/` (textes `install_banner.*.school_admin`) *(fichier partagé)*
- **Dépend de**    : —
- **Test associé** : `test/integration/identity/install_banner_test.rb` (rendu pour élève neuf, enseignant neuf, direction) ; `test/system/identity/install_banner_test.rb` (élève neuf sans exercice : pop-up ouverte ; élève avec « Ton premier exercice » : une seule fenêtre) ; `test/domain/entities/classroom/teacher_getting_started_test.rb` (retrait) ; `test/controllers/classroom/teacher_homes_guidance_test.rb`
- **Done quand**   : à 390 px, un élève, un enseignant et une direction qui viennent de s'inscrire voient la pop-up d'installation sur leur accueil, et jamais deux fenêtres ouvertes à la fois

### Contrat d'exécution (bugfix)

1. Écrire les tests de reproduction (intégration d'abord : la pop-up est rendue pour un élève sans copie, un enseignant neuf, une direction).
2. Les lancer et les voir **échouer pour la bonne raison** (`dialog#install_banner` absent). Un test vert du premier coup ne reproduit rien : à réécrire.
3. Corriger à la cause, selon `docs/decisions/udr/XXXX-installation-proposee-a-tous.md` §3.
4. Relancer : vert. Puis les suites `test/integration/identity`, `test/controllers/classroom`, `test/domain/entities/classroom`, `test/system/identity/install_banner_test.rb`, `test/system/student_first_exercise_prompt_test.rb`.

## Décisions ouvertes

- [x] Proposer l'installation à tous les rôles dès l'inscription — tranché par le porteur le 2026-12-09.

## Vérification de collision

| Fichier | Lot propriétaire |
|---|---|
| `config/locales/` | Lot A |

## Portes de sortie

- [ ] Tests de reproduction écrits avant le correctif et vus rouges, pour la bonne raison
- [ ] Tous les lots sont `Done`
- [ ] Un rôle distinct de l'auteur a **exécuté** le résultat (parcours refait dans l'application à 390 px, cas symétrique compris)
- [ ] `bin/ci-quiet` vert, ligne de preuve dans la PR
