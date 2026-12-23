# ADR-0159 : Trois étapes et une fiche par chantier
<!-- index
titre: Trois étapes et une fiche par chantier
statut: Accepté
problematique: Un chantier suit toujours trois étapes (cadrer, coder, livrer) et n'écrit qu'un document, une fiche d'une page.
-->

| | |
|---|---|
| **Statut** | Accepté |
| **Date** | 2026-12-23 |
| **Chantier** | `docs/chantiers/trois-etapes` |
| **Remplacé par** | — |

- **Règle :** Un chantier suit toujours trois étapes (cadrer, coder, livrer) et n'écrit qu'un document, une fiche d'une page.
- **S'applique à :** tout chantier ouvert depuis le 2026-12-23.
- **Exceptions :** une retouche n'a pas de fiche ; un chantier risqué ajoute un ADR ; un programme ajoute sa feuille de route.
- **Pourquoi :** une fonctionnalité demandait 2 573 mots de documents (médiane).
- **Vérifié par :** rien.
- **Remplace :** ADR-0104, pour les vérifications de CI confiées à Haiku.
- **Refusé :** memo, PRD, plan, journal et état séparés ; une UDR par vue modifiée ; la CI locale obligatoire.
