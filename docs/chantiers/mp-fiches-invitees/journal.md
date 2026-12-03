# Journal — Mini-programme Fiches de révision

## Décisions

Le chantier passe en revue documentaire sur `feature/mp-fiches-invitees`. La séquence vidéo, correction en invité et invitation WhatsApp forme le pilote. L’inscription dédiée sera réévaluée à partir des usages.

L’équipe choisit une adresse courte lors de la préparation de la campagne. En cas de saturation du groupe, elle remplace l’invitation WhatsApp depuis l’espace équipe et la campagne garde son adresse publique.

## À trancher

- [x] 2026-12-03 · mp-fiches-invitees · Format de remise de la fiche — **tranché : fiche web imprimable** (porteur, 2026-12-03). Proposé à l'origine : fiche web imprimable et enregistrable en PDF par le navigateur. Autre option : joindre un fichier PDF publié par l’équipe. La vidéo doit annoncer le format réellement disponible.
- [x] 2026-12-03 · mp-fiches-invitees · Droits de lecture des contacts — **tranché : l’équipe Lnclass seule lit les numéros**, sans règle de protection supplémentaire (porteur, 2026-12-03 : en Côte d’Ivoire, détenir le numéro d’un élève n’est pas un problème).

- [ ] 2026-12-03 · mp-fiches-invitees lot 0 · Que devient une campagne dont la notion est supprimée (fiche de cours supprimée ou réécrite à l'import) ? — appliqué : la suppression n'est jamais bloquée ; la campagne perd sa notion (clé `ON DELETE SET NULL`), devient introuvable et garde son adresse ; autres : bloquer la suppression de la fiche de cours tant qu'une campagne la vise ; recommandé : appliqué.
- [ ] 2026-12-03 · mp-fiches-invitees lot 0 · Que montre l'adresse courte avant le lot A ? — appliqué : la notion (titre, niveau, fiche de cours) et « Rejoindre le groupe de révision », sans questions ; le lot A y ajoute l'exercice et la correction ; autres : page introuvable jusqu'au lot A ; recommandé : appliqué, ne publier aucune campagne avant la fusion du lot A.
- [ ] 2026-12-03 · mp-fiches-invitees lot 0 · Le lien du groupe d'une campagne fermée redirige-t-il encore ? — appliqué : non, page introuvable, comme la fiche (CA-02) ; autres : garder la redirection pour les documents déjà imprimés ; recommandé : appliqué.
- [ ] 2026-12-03 · mp-fiches-invitees lot 0 · La fiche invitée est-elle indexée par les moteurs ? — appliqué : `noindex` (la notion a déjà sa page publique dans le catalogue) ; autres : indexée ; recommandé : appliqué.
- [ ] 2026-12-03 · mp-fiches-invitees lot 0 · Où l'équipe trouve-t-elle les campagnes ? — appliqué : raccourci « Fiches invitées » de l'accueil équipe, après « Imports » (« Blog » reste juste après « Croissance », UDR-0067) ; autres : entrée du menu « Plus » de l'équipe ; recommandé : appliqué.

### Revue du 2026-12-03

- Deux modes : invité (campagne, sans compte) et standard (inscription et connexion normales, règles actuelles du catalogue). CA-10 réécrit en conséquence, sans réglage de périmètre propre au pilote.
- « Croissance » dans le PRD et l’UDR : voulu par le porteur, gardé.
- Alias à la racine : dernière route, liste des chemins réservés tirée des routes et test de garde (ADR).
- Mesure : `visit_landed` reste la seule mesure d’arrivée ; `revision_sheet_opened` est une étape du parcours, jamais additionnée (ADR).
- Critères renumérotés dans l’ordre du texte (CA-07 à CA-11) ; CA-12 ajouté pour la limite d’envois (30 corrections par minute, 5 demandes de fiche par heure, par adresse).

## Ce qu’on a appris sur le dépôt

- Lot 0 : les moteurs turbo-rails ajoutent des routes à un segment (`/refresh_historical_location`…) **après** celles de l'application. L'alias à la racine reste la dernière route de l'application ; son segment exclut les chemins réservés dès la reconnaissance de la route (`RevisionShortPath::ROUTE`), et sa contrainte ne répond que si l'adresse existe en base.
- Lot 0 : une leçon réécrite à l'import ou supprimée efface ses notions ; une clé étrangère simple vers `essentials` aurait fait échouer l'import et la suppression.
- Phase 5 : Turbo précharge un lien au survol (au toucher sur téléphone) avec `Sec-Purpose: prefetch`, que la mesure ignore à juste titre ; le clic réutilise ensuite la page préchargée sans rappeler le serveur. Un lien `GET` dont l'ouverture est mesurée porte donc `data-turbo-prefetch="false"`. Les liens du groupe y échappaient déjà (`data-turbo="false"`) ; celui de la fiche imprimable non.
- Phase 5 : un navigateur de test sans interface s'annonce `HeadlessChrome`, exclu comme robot (`GrowthArrival::ROBOT_AGENT`). Une recette de la mesure se joue avec l'agent d'un vrai téléphone, sinon le rapport reste vide par construction.

Le tableau de bord AARRR de `Develop` fournit un journal serveur et une attribution de premier contact. Le pilote utilise ce journal et ajoute l’attribution de la visite courante pour expliquer les retours depuis WhatsApp.

## Lot A · Points de mesure pour le lot C

La fiche invitée et le corrigé réutilisent le contenu et le correcteur du catalogue. La demande de fiche ouvre la page imprimable avec une autorisation de 30 minutes pour cette campagne. Le formulaire mobile et sa confirmation utilisent un Turbo Frame dédié.

Le lot C pourra brancher la mesure après le rendu de la notion publiée, à la première interaction avec une réponse, après une correction réussie, après l’enregistrement du contact et à l’ouverture de la fiche imprimable. Les clics sur le lien de groupe passent tous par le résolveur du lot 0, avec les origines `sheet`, `result` et `print`. L’identifiant de visite et la déduplication relèvent de la mesure.

## Lot C · Croissance des fiches invitées

Le tableau AARRR donne accès au rapport « Croissance · Fiches de révision » et à un registre équipe séparé pour les contacts. Les filtres du rapport portent sur la période, la source de la visite courante, la campagne Lnclass, la notion et la publication (paramètre `utm_content`). Le registre applique les filtres de période, campagne et notion. La source reste une dimension des événements, indépendamment du numéro collecté.

Une visite de campagne correspond à un visiteur, une fenêtre de 30 minutes et un lien de campagne. Un jeton de tentative signé préserve le même comptage lors d’un renvoi de la réponse. Après une correction, un nouvel essai peut compter une nouvelle tentative. Le rapport compte les visiteurs distincts pour l’arrivée et la fiche, les tentatives pour l’entraînement et les clics par emplacement de sortie. Une demande d’impression reste une étape du parcours et n’ajoute pas de visite. Un clic WhatsApp mesure la redirection vers le groupe. Le retour est mesuré lorsque le même navigateur, revenu par WhatsApp, termine une notion différente de la fiche ouverte précédemment.

Les jetons de formulaire gardent la source du bon onglet pour la correction et la demande de fiche. Les liens de groupe restent partageables sans identifiant de visiteur. Si deux onglets du même navigateur ouvrent la même campagne depuis des sources différentes, le clic du lien de groupe utilise le dernier parcours connu pour cette campagne.

## Lot B · Mode standard

La liste utilise l’audience actuelle du catalogue et n’affiche que les leçons ayant au moins une notion publiée avec une fiche. Elle pointe vers la fiche existante, qui garde ses contrôles de lecture et d’entraînement. L’adresse de liste reste sous `student` pour préserver les alias du lot 0.

## Preuves

- Lot 0 (`feature/mp-fiches-invitees-lot-0`) : CA-02, CA-06 (lien d'action, redirection temporaire `no-store`), CA-07, CA-08, CA-11 couverts par `test/controllers/teams/revision_campaigns_controller_test.rb`, `test/controllers/catalog/revision_campaigns_controller_test.rb`, `test/routing/revision_campaign_routes_test.rb` (test de garde des chemins réservés) et les tests d'entités. L'enregistrement de l'emplacement du clic (CA-06) revient au lot C.
- Lot 0, revues (sécurité, échecs silencieux, tests) : aucun constat bloquant. Corrigés : l'alias à la racine ne répond que pour une campagne publiée (une campagne en préparation ou fermée donne la même page introuvable qu'une adresse inconnue) ; le refus « adresse déjà publiée » s'affiche sur l'adresse figée ; tests ajoutés pour la publication refusée hors équipe, le renommage vers une adresse prise ou réservée, la date de première publication gardée à la réouverture, la réouverture d'une notion retirée, le lien WhatsApp vide ou inchangé.

Le contrôle de la PR documentaire porte sur les fichiers Markdown, les liens, les index et l’alignement avec `Develop`. Les preuves de recette appartiennent aux futurs lots d’implémentation.

### Phase 5 · Contradiction empirique (2026-12-03)

Jouée sur `Develop` après la fusion de #755 et #758, serveur local, jeu de recette (notion à deux questions, campagne publiée, campagne en préparation, élève de 3ème, membre de l'équipe), téléphone 390 px et ordinateur.

- Tests du chantier : 271 tests et 2 tests système verts.
- Parcours invité (CA-01, CA-03, CA-05, CA-06, CA-07, CA-12) : fiche `noindex`, questions sans corrigé ni champ de numéro avant la correction ; corrigé puis liens du groupe `result` et `sheet` ; numéro invalide refusé avec message, corrigé gardé ; confirmation puis fiche imprimable ; fiche imprimable introuvable sans parcours ; lien du groupe en redirection 302 vers WhatsApp pour chaque emplacement ; campagne en préparation introuvable ; 31ᵉ correction de la minute refusée avec « Trop de tentatives » ; 6ᵉ demande de fiche de l'heure refusée avec le même message.
- Entrée élève (CA-10) : « Plus » puis « Fiches de révision » sur téléphone, menu latéral sur ordinateur, liste des fiches du niveau.
- Mesure (CA-09, CA-11) : arrivées, fiches ouvertes, tentatives, corrections, demandes de fiche et clics par emplacement remontent au rapport « Croissance · Fiches de révision » ; registre des contacts introuvable pour un élève, connexion demandée sans compte.
- **Défaut trouvé et corrigé** : l'ouverture de la fiche imprimable n'était jamais mesurée après un vrai clic (préchargement Turbo, voir « Ce qu'on a appris »). Test d'abord (`revision_campaign_analytics_test.rb`), puis `data-turbo-prefetch="false"` sur le lien ; vérifié dans le navigateur : une requête normale, un fait `revision_pdf_requested`.
