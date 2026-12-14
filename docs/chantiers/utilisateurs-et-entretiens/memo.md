# Memo — Utilisateurs et entretiens

| | |
|---|---|
| **Type de cycle** | feature |
| **Statut** | planifié |
| **Ouvert le** | 2026-12-10 |
| **Branche** | `feature/utilisateurs-et-entretiens` |
| **Programme** | — |

---

## Le problème

L'équipe veut parler chaque semaine à de vrais utilisateurs (les « User Talks » recommandés par YC) : élèves, enseignants, directions. Aujourd'hui, pour trouver qui appeler, elle n'a que des chiffres agrégés (le Cockpit) ; elle ne voit pas, personne par personne, qui utilise beaucoup l'application, qui vient d'arriver, qui a décroché, ni depuis combien de temps. Elle n'a ni le numéro sous la main, ni de trace des personnes déjà appelées, ni de notes d'entretien.

Le temps passé dans l'application n'est pas mesuré du tout : la page Croissance le range dans « Non mesuré ».

## Pour qui

L'**équipe Lnclass** (tous ses rôles d'équipe), le lundi, quand elle prépare sa liste d'appels, puis pendant et après chaque appel.

Les élèves, enseignants et directions sont les personnes **observées** : leur temps passé est mesuré à partir de la mise en ligne, sans rien changer à leur écran.

## Pourquoi maintenant

Le porteur l'a décidé le 2026-12-10 : la boucle « parler aux utilisateurs » est la première source de décisions produit, et elle ne tient pas sans une liste fiable de qui appeler. Chaque semaine sans mesure du temps passé est une semaine d'historique perdue (le temps se compte à partir de la mise en ligne, jamais rétroactivement).

## Décisions du porteur (2026-12-10, à ne pas reposer)

- Emplacement : un onglet « Utilisateurs » dans le Cockpit de l'équipe.
- Accès : l'équipe Lnclass seulement. L'équipe voit en clair les numéros de tous les utilisateurs, élèves compris : décision définitive, sans restriction ni avertissement ajouté. Enseignants et directions n'ont pas accès à cet écran.
- Contenu : liste par onglets Élèves / Enseignants / Directions avec filtres (établissement, classe, segment, application installée) et colonnes (nom, numéro, établissement et classe, inscrit le, dernier jour actif, jours actifs sur 30 jours, exercices terminés, temps passé 7 et 30 jours, application installée, origine) ; fiche d'une personne (ses chiffres, ses 30 dernières actions datées, « Contacter » par appel ou WhatsApp avec une invitation pré-rédigée, suivi d'entretien : contacté, entretien fait, notes) ; « 10 personnes à appeler cette semaine », tirage mélangé (gros utilisateurs, nouveaux, décrocheurs).
- Temps passé : un battement du navigateur toutes les 60 secondes quand l'onglet est visible et que la personne a interagi récemment ; on ne garde que le total de secondes par personne et par jour, aucune adresse de page ; aucun outil tiers ; compté à partir de la mise en ligne.

## Hors périmètre

- **Envoi automatique** de messages (WhatsApp, SMS, notification) : « Contacter » ouvre l'application d'appel ou WhatsApp de l'équipier, qui envoie lui-même.
- **Prise de rendez-vous** (agenda, créneaux) et rappel de l'entretien.
- **Temps passé par écran ou par fonctionnalité** : seul un total quotidien par personne existe ; aucune adresse de page n'est gardée.
- **Temps passé rétroactif** : avant la mise en ligne, la colonne affiche « — ».
- **Parents** : ils n'ont pas de compte dans l'application ; rien à afficher.
- **Comptes de l'équipe** : ni listés, ni mesurés.
- **Export** (CSV, tableur) de la liste.
- **Écran pour les enseignants ou les directions** (voir leurs élèves de cette façon) : refusé, l'écran est réservé à l'équipe.
- **Modification du profil** d'une personne depuis la fiche (nom, numéro, classe) : les écrans existants de l'équipe le font déjà.

## Ce que le grill a révélé

> Grill mené par l'orchestrateur sur les décisions du porteur et le code existant ; les réponses non tranchées par le porteur ont pris l'option prudente et sont reportées dans `journal.md` § À trancher.

| Question posée | Réponse | Conséquence sur le chantier |
|---|---|---|
| Un élève rattaché à deux classes (ou passé d'un établissement à un autre) apparaît-il deux fois ? | Non : une ligne par personne. On affiche sa classe principale en cours ; à défaut, la dernière quittée ; à défaut, « — ». | Une seule ligne par personne ; le filtre « classe » retient les élèves dont **une** classe en cours est celle-là. |
| Un enseignant intervient dans deux établissements : lequel afficher ? | L'établissement principal, puis « + n » s'il en a d'autres ; le filtre « établissement » le retient pour **chacun** de ses établissements. | Règle d'affichage et de filtre écrite au PRD ; test dédié. |
| Que veut dire « actif » ici ? Le Cockpit ne compte que les fiches lues et exercices terminés. | Ici, un **jour actif** est un jour où la personne a laissé une trace : un fait du journal d'usage **ou** du temps passé mesuré. Un enseignant qui consulte sans assigner est actif. | Définition propre à l'écran, écrite en clair dans l'en-tête de la liste pour ne pas la confondre avec la North Star. |
| Le journal d'usage ne garde que 90 jours : que vaut « dernier jour actif » d'une personne silencieuse depuis 4 mois ? | Pour un élève, le fait « dernier jour actif » déjà calculé chaque nuit vaut plus longtemps ; sinon « plus de 90 jours ». « Jamais activé » ne se dit que d'un compte sans aucune trace **et** inscrit depuis moins de 90 jours ; au-delà, « plus de 90 jours ». | Le segment « jamais activés » est borné ; libellé « plus de 90 j » au lieu d'une fausse date. |
| Plusieurs onglets ouverts, ou un téléphone oublié sur l'écran, gonflent-ils le temps passé ? | Un seul battement compte par tranche de 50 secondes et par personne, quel que soit le nombre d'onglets ; sans interaction depuis 60 secondes ou onglet caché, aucun battement ; plafond de 24 heures par jour. | Règle serveur (pas seulement navigateur) ; test de l'écart minimal et du plafond. |
| Qui peut envoyer un battement ? Un visiteur, un compte de l'équipe, un autre site ? | Seul un compte connecté élève, enseignant ou direction ; l'équipe n'est pas mesurée ; le visiteur et les appels d'un autre site sont refusés, sans corps de requête lu. | Politique dédiée, limite de débit, test de refus. |
| Que devient le suivi d'entretien quand le compte est supprimé (droit à l'effacement) ? | Il disparaît avec les autres données d'usage du compte, temps passé compris. | L'effaceur des données d'usage efface aussi le temps passé et le suivi d'entretien ; test. |
| Deux équipiers notent le même entretien en même temps ? | Le dernier enregistrement gagne ; la fiche dit qui a modifié en dernier et quand. | Un champ « modifié par / le » ; pas de verrou. |
| Les « 10 personnes à appeler » changent-elles à chaque rechargement ? | Non : le tirage est stable sur la semaine (graine = la semaine), et exclut les personnes déjà interviewées et celles sans numéro. | Tirage déterministe en Ruby pur, testable ; recalculé le lundi. |
| Une liste de milliers d'élèves tient-elle sur un téléphone ? | 50 lignes par page, triées par dernier jour actif (le plus récent d'abord), puis « Page suivante » ; le tableau défile à l'horizontale à 390 px. | Pagination par page ; budget de requêtes au test. |
| Un compte anonymisé ou de l'équipe apparaît-il ? | Non. | Filtre dans la lecture ; test. |
| La fiche d'une personne d'un autre rôle (ex. adresse d'élève sous l'onglet Enseignants) ? | La fiche s'ouvre par l'identifiant public de la personne quel que soit son rôle ; elle affiche son rôle. Une personne inconnue, anonymisée ou de l'équipe : page introuvable. | Une seule route de fiche ; 404 testé. |
| Contexte borné : qui porte la règle ? | `analytics` (usage, temps passé, suivi d'entretien) ; il lit les rattachements de `classroom` et `school` en lecture seule. | Aucun nouveau port dans `classroom` ni `school`. |

## Cas limites identifiés

- Zéro personne pour un filtre : phrase vide « Personne ne correspond à ces filtres » et lien « Effacer les filtres ».
- Personne sans numéro (compte ancien) : « — », pas de bouton « Contacter », exclue des « 10 à appeler ».
- Élève sans classe en cours : « — » pour la classe.
- Direction sans établissement actif (archivée) : « — ».
- Temps passé avant la mise en ligne : « — » ; après, une personne mesurée sans temps : « 0 min ».
- Notes d'entretien plus longues que 2 000 caractères : refusées avec un message ; rien n'est perdu à l'écran (le champ garde le texte).
- Paramètres de filtre forgés (tableau, identifiant inconnu) : ignorés, la liste revient au défaut.
- Moins de 10 candidats pour le tirage : la liste en montre moins et le dit ; aucun candidat : la carte ne s'affiche pas.
- Hors ligne : le battement échoue sans bruit, rien n'est compté (temps sous-estimé, jamais surestimé).

## Questions encore ouvertes

- Seuils des segments (gros utilisateur = 10 jours actifs ou plus sur 30 jours ; actif = un jour actif dans les 7 derniers jours) : option prudente appliquée, voir `journal.md` § À trancher.
- Texte du message d'invitation WhatsApp : rédigé par défaut, voir `journal.md` § À trancher.
- Durée de conservation du temps passé (90 jours, comme le journal d'usage) : voir `journal.md` § À trancher.
