# Fiche — Retirer ce qui n'apporte pas de valeur

| | |
|---|---|
| **Type de cycle** | feature |
| **Statut** | livré |
| **Ouvert le** | 2026-12-24 |
| **Poids** | normal |

## Problème

L'analyse de la valeur (2026-12-24) a trouvé quatre choses qui font douter de Lnclass : des entrées « Bientôt disponible », un Bronze pour une copie presque vide, un prix faux et des mentions « à compléter par les juristes » sur les pages publiques. Le porteur demande de les retirer.

## Critères d'acceptation

1. Étant donné un élève, quand il ouvre « Plus » (téléphone) ou le menu de gauche (ordinateur), alors il ne lit ni « Bientôt disponible », ni Littera, Composa ou Devoirs CI.
2. Pendant la bêta, « S'abonner » n'est pas montré ; après la bêta, c'est un lien.
3. Étant donné une copie sous 10/20 avec moins de la moitié des questions répondues, alors aucune médaille : « À refaire », en ligne comme hors connexion. La fiche passe toujours « à revoir ».
4. À la moitié des questions répondues, ou dès 10/20, la médaille est donnée comme avant.
5. Les conditions de vente disent 10 000 F CFA, le prix de l'offre.
6. Aucune page publique ne montre de passage à compléter ni de section vide.

## Hors périmètre

- Les médailles déjà enregistrées restent : « ta meilleure médaille reste acquise ».
- Les conditions de vente décrivent un paiement par Wave ; l'offre construite est une carte vendue en point relais. À revoir avec le juriste.
- La mesure des entrées « Bientôt disponible » dans le Cockpit : aucun écran ne l'alimentait.

## Risque

Les textes juridiques sont plus courts, pas complets. Rien n'a été inventé.

| À fournir par un juriste | Page |
|---|---|
| Numéro RCCM | les trois |
| Mode d'acceptation, étendue de la licence, motifs et recours d'une suspension, façon de prévenir d'un changement | utilisation |
| Responsabilité, disponibilité, force majeure (section retirée) | utilisation, vente |
| Âge minimum et accord des parents (section retirée des conditions d'utilisation) | utilisation, données |
| Tribunaux compétents, droit applicable | utilisation, vente |
| Prix TTC ou hors TVA, droit de rétractation légal, délai de réponse et médiation | vente |
| Base légale de chaque usage, déclaration ARTCI et référence, région d'hébergement et transferts, recours | données |

## Écrans

| Écran | Composant de référence | États | Accessibilité |
|---|---|---|---|
| « Plus » (feuille et menu) | `ui_modal`, `nav_link` | jamais vide : « Fiches de révision » | liens ≥ 48 px |
| Résultat d'une copie | `session_results/_badge` | sans médaille : drapeau, « À refaire », ce qu'il faut faire | nom lu en toutes lettres |
