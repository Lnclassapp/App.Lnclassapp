# UDR-0207 : La note d'abord, la médaille en récompense
<!-- index
titre: La note d'abord, la médaille en récompense
statut: Accepté
adr-lie: —
problematique: Un exercice fait donne d'abord une note sur 20, puis la médaille gagnée ; sans médaille gagnée, « À refaire », sans note.
-->

| | |
|---|---|
| **Statut** | Accepté |
| **Date** | 2026-12-29 |
| **Chantier** | `docs/chantiers/retours-tests-js` |
| **ADR lié** | — |
| **Remplacé par** | — |

- **Règle :** Un exercice fait donne d'abord une note sur 20, puis la médaille gagnée.
- **S'applique à :** élève, enseignant, équipe et direction, hors connexion comprise ; application JS seule, Rails ne change pas.
- **Exceptions :** sans médaille gagnée, « À refaire », sans note ; ni moyenne ni classement.
- **Pourquoi :** le porteur : la note d'abord, la médaille récompense.
- **Vérifié par :** `Grading.gradeOn20`, `GradeWithMedal` et leurs tests.
- **Remplace :** [UDR-0167](0167-medailles-remplacent-notes-et-moyennes.md) §2.3 ; amende [0164](0164-medailles-ecrans-direction.md), [0165](0165-medailles-ecrans-eleve.md), [0166](0166-medailles-ecrans-enseignant.md).
- **Refusé :** note seule, sans médaille.
