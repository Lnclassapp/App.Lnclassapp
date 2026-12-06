# UDR-0194 : Suivi d'un devoir et « Remédiation à faire en classe »
<!-- index
titre: Suivi d'un devoir et remédiation en classe
statut: Accepté
adr-lie: [0101](../adr/0101-remediation-implicite-exercice-propose-et-lecture-enseignant.md)
problematique: L'écran de suivi d'un devoir comptait de travers (faits + « pas encore » ≠ élèves, médailles à 0, félicitations malgré des copies manquantes) et ne disait pas quoi reprendre en classe.
-->

| | |
|---|---|
| **Statut** | Accepté (maquette `devoir.html` validée par le porteur le 2026-12-05) |
| **Date** | 2026-12-05 |
| **Chantier** | `docs/chantiers/ux-compte-enseignant` (Lot C) |
| **ADR lié** | ADR-0101 (§4.2 choix de l'exercice, §4.4 lecture des lacunes) |
| **Remplacé par** | — |

---

## 1. Contexte

Sur un devoir échu, l'enseignant lisait « 10 faits » et une case « Pas encore » à 0 (celle des copies sans médaille, pas des élèves qui n'ont pas rendu), cinq cases de médailles dont quatre vides, et un « Prochain geste » qui félicitait la classe pour l'Argent alors que 30 élèves sur 40 n'avaient rien rendu. Rien ne l'aidait à préparer la reprise en classe.

## 2. Décision

Écran intérieur (flèche retour, titre en entier) à une colonne : des chiffres qui s'additionnent, une phrase qui relance, les questions les moins réussies, puis un exercice de la même fiche, corrigé, à lire au tableau. **Aucune IA** (l'exercice est déjà écrit et publié) et **aucun bouton** dans la remédiation (décisions du porteur).

## 3. Règles d'implémentation

**Où en est la classe** (`_progress`)
- Trois chiffres d'une seule lecture : `faits`, `pas encore faits`, `élèves`, avec `faits + pas encore faits = élèves` ; une barre `ui_progress`. Plus de case de médaille.
- Une phrase : élèves qui n'ont pas rendu (« échu depuis le … » si la date est passée), puis les médailles présentes seulement (« Parmi les 10 copies : 5 en Or, 5 en Bronze »), puis le geste du domaine (`NextStep`).
- `NextStep` : élèves manquants et classe lisible → `:chase` (on relance), jamais `:move_on` ni `:watch_decline`. Le bouton « Relancer les M sur WhatsApp » est le lien existant ; seul l'enseignant le voit.

**Questions les moins réussies** (`_weakest_questions`) : de la moins à la plus réussie sur **toute la classe** (jamais le filtre d'élèves), score « 4/10 » et « justes » dessous, 3 lignes puis « Voir plus (n) » ; masquée sans tentative.

**Remédiation à faire en classe** (`_remediation`, `_correction`)
- Un exercice publié de la **même fiche**, **jamais l'exercice du devoir** (`RemediationPick`, ADR-0101 §4.2) ; ciblé sur les deux questions les moins réussies (`ClassRemediation.targets`).
- Carte : « Exercice proposé », titre, pourquoi (« pour reprendre la question 3 … : 18 sur 40 ont la lacune « … » »), pastilles (nombre de questions, « Corrigé détaillé »), « erreur fréquente » (le « piège à éviter » de la fiche, une fois), puis chaque question avec bonne réponse et explication ; 2 questions puis « Voir plus (n) ».
- Aucun lien, aucun formulaire, aucun bouton hors « Voir plus (n) ».
- **Masquée** sans copie, sans lacune, sans question à reprendre, sans autre exercice publié sur la fiche, ou si `RevealAnswersPolicy` refuse : jamais vide, jamais demi-section.
- La correction n'est lue que de l'enseignant de la classe et de l'équipe ([`menace-lot-c.md`](../../chantiers/ux-compte-enseignant/menace-lot-c.md)).

**Élèves** (`_students`) : filtres chiffrés « Pas encore faits M » (par défaut s'il en reste, sinon « Faits »), « Faits N », puis les médailles présentes ; adresse `?filter=` (liste blanche) ; liste plate, 3 lignes puis « Voir plus (n) » ; chaque nom ouvre la fiche de l'élève en page entière ; marque « Corrigé reçu avant » conservée (UDR-0170 §3.8).

**Tokens** : aucun hex ; `font-medium` au plus ; espacements de l'échelle ; `text-on-brand` sur fond de marque.
