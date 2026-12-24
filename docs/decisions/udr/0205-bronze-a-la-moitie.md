# UDR-0205 : Bronze à partir de la moitié des questions répondues
<!-- index
titre: Bronze à partir de la moitié des questions répondues
statut: Accepté
adr-lie: —
problematique: Sous 10/20, une copie gagne toujours le Bronze si au moins la moitié des questions ont une réponse, jamais sinon : elle se lit « À refaire ».
-->

| | |
|---|---|
| **Statut** | Accepté |
| **Date** | 2026-12-24 |
| **Chantier** | `docs/chantiers/retraits-sans-valeur` |
| **ADR lié** | — |
| **Remplacé par** | — |

- **Règle :** Sous 10/20, une copie gagne toujours le Bronze si au moins la moitié des questions ont une réponse, jamais sinon : elle se lit « À refaire ».
- **S'applique à :** toutes les médailles, tous les rôles.
- **Exceptions :** une question du cahier compte comme répondue ; une médaille déjà enregistrée reste.
- **Pourquoi :** une médaille pour une copie presque vide ne vaut rien.
- **Vérifié par :** `Grading.medal_earned?`, `Medals::EARNED_SQL` et leurs tests.
- **Remplace :** [UDR-0167](0167-medailles-remplacent-notes-et-moyennes.md) §2.5
- **Refusé :** Bronze dès une seule réponse.
