# Memo — Journal CRM vide en suite complète

| | |
|---|---|
| **Type de cycle** | bugfix |
| **Statut** | livré (PR ouverte) |
| **Ouvert le** | 2026-12-03 |
| **Branche** | `bugfix/tests-instables-crm-journal` |
| **Programme** | — |

---

## Le problème

`Teams::CrmJournalTest` (CA-11 et « follow-up dated in the past ») échoue à chaque suite système complète (graine 39030) et passe seul. Relevé dans `## À trancher` du chantier `develop-rouge` (PR #741).

## La cause

Le navigateur est partagé par tous les tests d'un processus. Plusieurs tests changent la taille de la fenêtre sans la rendre :

| Test | Taille laissée |
|---|---|
| `assessment/exam_sheet_test.rb` (`assert_no_overflow`) | 1280 × 900 |
| `catalog/figure_diagram_test.rb` (`each_viewport`) | 1280 px |
| `catalog/lesson_capture_test.rb` (`inspect_page`) | 1280 × 900 |
| `teams/blog_management_test.rb` (`assert_no_horizontal_scroll`) | sa dernière taille |

Le test suivant démarre dans une fenêtre plus petite. Sur la fiche école, le journal est un frame paresseux (`loading: :lazy`) imbriqué dans le bloc « Suivi », lui aussi paresseux : hors de l'écran, il ne se charge jamais, et `within("turbo-frame#school_crm_journal")` ne trouve rien. Le test, contrairement aux autres tests CRM, n'appelait pas `wait_for_lazy_frames`.

## Le correctif (tests seulement, rien dans `app/`)

1. `ApplicationSystemTestCase` : chaque test commence à la taille du pilote (1400 × 1400), quelle que soit celle laissée par le précédent. Corrige la fuite pour toute la suite, pas seulement ce test.
2. `CrmJournalTest` : `wait_for_lazy_frames` après `visit`, comme `crm_follow_ups_test`, `crm_briefing_test` et `school_staff_test`.
3. `RoleHomesTest#find_trigger_and_sign_out` (AN-22 enseignant, rouge une fois sous la suite chargée du 2026-12-03, vert seul 3 fois sur 3) : le clic sur « Se déconnecter » se fait dans `with_account_panel`, qui rouvre le panneau et recommence s'il s'est refermé, au lieu de chercher le bouton dans un panneau peut-être fermé.

## Preuve

- `bin/rubocop` sur les 2 fichiers : 0 offense.
- Tests système lancés le 2026-12-03 (Chrome et chromedriver 158.0.8127.36) : `crm_journal_test.rb` seul, 2 tests verts ; suite système complète avec `--seed 39030` (l'ordre qui rendait le journal vide), 622 tests, 1 échec : `role_homes_test.rb:52`, sans lien avec ce correctif — il échoue à l'identique sur Develop seul (cfe971997), la page de connexion de l'appareil reconnu (#739) affiche « Bonjour Aya » après la déconnexion.

## À trancher

- Les quatre tests ci-dessus pourraient aussi rendre la fenêtre eux-mêmes ; inutile tant que le `setup` commun la remet. Option prudente appliquée : ne pas les toucher.
