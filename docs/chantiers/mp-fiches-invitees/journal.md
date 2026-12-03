# Journal — Mini-programme Fiches de révision

## Décisions

Le chantier passe en revue documentaire sur `feature/mp-fiches-invitees`. La séquence vidéo, correction en invité et invitation WhatsApp forme le pilote. L’inscription dédiée sera réévaluée à partir des usages.

L’équipe choisit une adresse courte lors de la préparation de la campagne. En cas de saturation du groupe, elle remplace l’invitation WhatsApp depuis l’espace équipe et la campagne garde son adresse publique.

## À trancher

- [x] 2026-12-03 · mp-fiches-invitees · Format de remise de la fiche — **tranché : fiche web imprimable** (porteur, 2026-12-03). Proposé à l'origine : fiche web imprimable et enregistrable en PDF par le navigateur. Autre option : joindre un fichier PDF publié par l’équipe. La vidéo doit annoncer le format réellement disponible.
- [x] 2026-12-03 · mp-fiches-invitees · Droits de lecture des contacts — **tranché : l’équipe Lnclass seule lit les numéros**, sans règle de protection supplémentaire (porteur, 2026-12-03 : en Côte d’Ivoire, détenir le numéro d’un élève n’est pas un problème).

### Revue du 2026-12-03

- Deux modes : invité (campagne, sans compte) et standard (inscription et connexion normales, règles actuelles du catalogue). CA-10 réécrit en conséquence, sans réglage de périmètre propre au pilote.
- « Croissance » dans le PRD et l’UDR : voulu par le porteur, gardé.
- Alias à la racine : dernière route, liste des chemins réservés tirée des routes et test de garde (ADR).
- Mesure : `visit_landed` reste la seule mesure d’arrivée ; `revision_sheet_opened` est une étape du parcours, jamais additionnée (ADR).
- Critères renumérotés dans l’ordre du texte (CA-07 à CA-11) ; CA-12 ajouté pour la limite d’envois (30 corrections par minute, 5 demandes de fiche par heure, par adresse).

## Ce qu’on a appris sur le dépôt

Le tableau de bord AARRR de `Develop` fournit un journal serveur et une attribution de premier contact. Le pilote utilise ce journal et ajoute l’attribution de la visite courante pour expliquer les retours depuis WhatsApp.

## Lot B · Mode standard

La liste utilise l’audience actuelle du catalogue et n’affiche que les leçons ayant au moins une notion publiée avec une fiche. Elle pointe vers la fiche existante, qui garde ses contrôles de lecture et d’entraînement. L’adresse de liste reste sous `student` pour préserver les alias du lot 0.

## Preuves

Le contrôle de la PR documentaire porte sur les fichiers Markdown, les liens, les index et l’alignement avec `Develop`. Les preuves de recette appartiennent aux futurs lots d’implémentation.
