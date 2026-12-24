# UDR-0206 : Aucune entrée sans écran
<!-- index
titre: Aucune entrée sans écran
statut: Accepté
adr-lie: —
problematique: Un menu ne montre jamais une entrée qui n'a pas d'écran ouvert à la personne.
-->

| | |
|---|---|
| **Statut** | Accepté |
| **Date** | 2026-12-24 |
| **Chantier** | `docs/chantiers/retraits-sans-valeur` |
| **ADR lié** | — |
| **Remplacé par** | — |

- **Règle :** Un menu ne montre jamais une entrée qui n'a pas d'écran ouvert à la personne.
- **S'applique à :** « Plus » de l'élève, au téléphone et sur ordinateur.
- **Exceptions :** aucune
- **Pourquoi :** « Bientôt disponible » déçoit à chaque toucher.
- **Vérifié par :** `student_more_entries` et `test/helpers/navigation_helper_test.rb`.
- **Remplace :** [UDR-0181](0181-accueil-eleve-grille-plus.md) §3 (entrées sans destination)
- **Refusé :** griser l'entrée ou annoncer une date.
