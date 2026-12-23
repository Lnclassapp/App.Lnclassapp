# UDR-XXXX : [La règle, en titre court]
<!-- index
titre: [titre court de l'index]
statut: Accepté
adr-lie: [NNNN](../adr/NNNN-slug.md)
problematique: [la règle, recopiée mot pour mot]
-->
<!--
  Une fiche = une seule règle, 100 mots au plus pour les sept lignes. Deux règles : deux fiches.
  Jamais « si possible », « en général », « idéalement ». Une ligne sans contenu s'écrit « aucune » ou « — », elle ne s'efface pas.
  Le composant partagé fait foi : la fiche pointe vers lui, elle ne recopie ni ses tokens ni ses classes.
  Les états, la cible Turbo et l'accessibilité d'un écran précis se décrivent dans la fiche du chantier (« Écrans »).
  Modifier une vue ne demande pas d'UDR : on en écrit une seulement pour une règle valable sur plusieurs écrans.
  Une fiche acceptée ne s'amende pas : une nouvelle fiche la remplace.
  Nom du fichier : XXXX-titre-en-kebab-case.md, cité UDR-XXXX-<slug> tant que le chantier est ouvert.
  Le numéro (4 chiffres, jamais réutilisé) et la ligne d'index : script/docs/build_index --number, au commit de clôture.
-->

| | |
|---|---|
| **Statut** | Proposé · Accepté · Remplacé |
| **Date** | AAAA-MM-JJ |
| **Chantier** | `docs/chantiers/<slug>` |
| **ADR lié** | ADR-NNNN *(le cas échéant)* |
| **Remplacé par** | — *(ou UDR-NNNN)* |

- **Règle :** [une phrase, avec « toujours » ou « jamais »]
- **S'applique à :** [les écrans et les rôles concernés]
- **Exceptions :** [la liste exacte, ou « aucune »]
- **Pourquoi :** [une phrase]
- **Vérifié par :** [le composant partagé qui fait foi, `app/views/components/_xxx.html.erb`, et son test]
- **Remplace :** [UDR-NNNN, avec le § si l'ancienne décision en a plusieurs, ou « — »]
- **Refusé :** [ce qui a été écarté et ne doit pas être reproposé, une phrase, ou « — »]
