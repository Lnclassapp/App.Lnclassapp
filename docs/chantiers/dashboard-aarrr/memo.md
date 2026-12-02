# Memo — Tableau de bord AARRR : un écran de pilotage unique, nourri par un journal d'événements

| | |
|---|---|
| **Type de cycle** | feature |
| **Statut** | planifié |
| **Ouvert le** | 2026-12-02 |
| **Branche** | `feature/dashboard-aarrr` |
| **Programme** | — |

Matière : [`inventaire.md`](inventaire.md) (relevé du 2026-12-02) et la proposition validée par le porteur le même jour.

---

## Le problème

L'équipe pilote la croissance sur deux écrans qui se recouvrent (Pilotage et Croissance) et ne répondent pas à la question simple « où perd-on les élèves ? ». Aucun fait d'usage n'est stocké : tout est reconstruit à la lecture depuis des lignes métier. Ce qui n'est pas une ligne métier n'existe pas (visite hors cinq pages d'entrée, ouverture d'une notification, installation de l'application, invitation ouverte). L'attribution d'une visite tient trente minutes, donc une inscription faite le lendemain perd sa source. Il n'y a aucune tuile Revenu.

## Pour qui

- **Équipe Lnclass** : chaque semaine, pour décider où mettre l'effort (acquisition, activation des élèves, activation des enseignants, rétention, parrainage, revenu).

## Pourquoi maintenant

La PR de croissance (#737) a posé les premières attributions mais reconstruit les faits à la lecture ; chaque nouvel indicateur relance une requête lourde sur les tables métier. Plus on attend pour journaliser, plus l'historique perdu est grand (ouvertures de notification, installations, visites tardives ne se rattrapent pas). Les cartes d'activation du second semestre arrivent : sans mesure du revenu et de la part d'élèves actifs avec carte, on ne saura pas si elles marchent.

## Hors périmètre

- **Outil d'analytique externe** (PostHog, Matomo, Plausible, GA) : refusé, tout reste dans Lnclass.
- **Suivi des clics, du défilement, des pages vues connectées** : seules les visites publiques et les 21 événements nommés sont journalisés.
- **Donnée personnelle dans le journal** : ni nom, ni numéro, ni IP, ni texte de réponse.
- **Parent** : ne voit rien de ce tableau (aucun écran parent dans ce chantier).
- **Direction d'établissement** : aucune version du tableau (décision du porteur, 2026-12-02) ; ses écrans actuels restent tels quels.
- **Enseignant** : aucune vue AARRR ; ses écrans de suivi de classe restent tels quels.
- **Écrans CRM et Caisse de l'équipe** : inchangés ; le tableau les lit, ne les remplace pas.
- **Export CSV, alertes, envoi par courriel du tableau** : plus tard.
- **Constats annexes** (notés en dette, traités à part) : médaille Bronze sur une copie quasi vide ; fil d'activité de la direction sans séances d'exercice ; requête d'adoption des classes sans écran.
- **Suppression des données de Pilotage et Croissance** : les écrans disparaissent, les tables qu'ils lisaient restent.

## Ce que le grill a révélé

> Grill joué par l'orchestrateur sur la proposition validée ; les questions qui engagent le porteur sont dans « Questions encore ouvertes » et dans `plan.md` § Décisions ouvertes.

| Question posée | Réponse | Conséquence sur le chantier |
|---|---|---|
| Acteurs oubliés : Parent, enseignant, direction ? | Rien pour aucun des trois. La version direction proposée d'abord est retirée par le porteur (2026-12-02). | Une seule règle d'accès : celle de l'équipe. Test de refus pour élève, enseignant, direction et parent. Le journal ne porte pas de vue par établissement côté direction : pas de cloisonnement à écrire. |
| Un élève rattaché à deux classes (ou deux établissements) compte-t-il deux fois ? | Il compte une fois au total ; dans une ventilation par classe ou établissement, il compte dans chacune. | Les totaux comptent des utilisateurs distincts, jamais des lignes ; la somme des lignes du tableau par établissement peut dépasser le total, et l'écran le dit. |
| Un enseignant dans deux établissements : à qui revient son activation ? | À chaque établissement où il a donné le devoir déclencheur. | L'événement porte l'établissement et la classe du fait, pas un rattachement « principal » de l'utilisateur. |
| Une classe ou un élève supprimé : que deviennent ses événements ? | Les événements restent, ils ne pointent que des identifiants internes ; ils sortent des ventilations par classe si la classe n'existe plus. | Pas de clé étrangère contraignante sur le journal ; jointure à gauche à la lecture. |
| « Actif » : se connecter suffit-il ? | Non. Lire une notion ou répondre à une question (enseignant : donner un devoir) ce jour-là. | Un événement « jour actif » unique par utilisateur et jour d'Abidjan, écrit au premier geste qui compte ; la rétention ne lit que lui. |
| Mille établissements, cent mille élèves, un an de journal : l'écran tient-il ? | Pas en lisant le journal brut à chaque ouverture. | Agrégats quotidiens précalculés la nuit et à la demande pour le jour courant ; journal brut lu seulement pour le jour en cours. Budget écrit dans le PRD § 7. |
| L'historique d'avant le chantier ? | Repris depuis les tables existantes, une fois. | Lot de reprise idempotent, marqué comme tel, rejouable sans doublon. Les événements qui n'ont pas de source (ouvertures de notification, installations, invitations ouvertes) partent de zéro et l'écran l'affiche. |
| Écriture du journal en échec : bloque-t-elle l'inscription ou l'exercice ? | Non, jamais. | L'échec d'écriture est journalisé et compté, il ne fait pas échouer le geste de l'élève. Écart assumé à la règle « pas d'échec avalé », borné et visible. |
| Revenu S2 : quelle base ? | Somme en francs CFA des cartes activées par mois, puis part des élèves actifs qui ont une carte. | Montant figé dans l'événement au moment de l'activation : un changement de prix ne réécrit pas le passé. |
| Remplacer Pilotage et Croissance d'un coup ? | Oui, mais les anciennes adresses redirigent vers le nouvel écran. | Pas de lien mort dans les favoris de l'équipe ; les écrans et leurs requêtes propres sont retirés au dernier lot, après recette. |
| Combien de temps garder l'origine d'une visite ? | Toujours (porteur, 2026-12-02) : origine de la **première** visite dans un cookie signé à la durée maximale des navigateurs (Chrome plafonne à 400 jours), renouvelé à chaque visite sans changer l'origine ; enregistrée sans limite sur le compte à l'inscription. | Attribution « premier contact ». Le plafond navigateur est écrit dans l'ADR : au-delà de 400 jours sans visite, l'origine est perdue. Le cookie ne porte que l'origine et un identifiant aléatoire, pas d'empreinte. |
| Et la vie privée ? | Aucune donnée personnelle dans le cookie ni dans le journal. | Mention d'information à trancher (question ouverte). |

## Cas limites identifiés

- Aucune donnée sur la période choisie : chaque tuile affiche « — » et une phrase, jamais 0 % trompeur (0 / 0).
- Un seul élève dans une classe : pourcentages affichés avec l'effectif (« 1 sur 1 »), pas seuls.
- Élève inscrit à 23 h 50 heure d'Abidjan, premier exercice à 0 h 10 : jour J1 en heure d'Abidjan, jamais en UTC.
- Cohorte encore ouverte (J30 pas atteint) : cellule vide, pas 0 %.
- Événement reçu en double (rejeu d'une copie hors ligne, double clic) : dédoublonné par une clé d'unicité métier.
- Classe supprimée, élève désactivé : ses événements restent comptés dans les totaux, sortent des lignes par classe.
- Visiteur arrivé par WhatsApp puis revenu par Facebook : l'inscription est attribuée à WhatsApp (premier contact).
- Cookie effacé ou autre navigateur : l'inscription est attribuée à « direct ».
- Parrainage : facteur k sur une période sans aucun inscrit = « — ».
- Carte annulée après activation : retirée du revenu du mois de l'annulation, pas réécrite au mois d'activation.

## Questions encore ouvertes

- Mention d'information pour le cookie d'attribution longue durée : nécessaire ou non ?
- Durée de conservation du journal brut (proposé : 25 mois, agrégats sans limite).
- Revenu : compter au mois d'activation ou au mois de reversement (« remittance ») ?
- Activation enseignant : « ≥ 5 élèves l'ayant fait sous 14 j » compte-t-il des élèves distincts sur le premier devoir seulement, ou sur n'importe quel devoir de ses 14 premiers jours ?
- Visites publiques : faut-il exclure les robots (agent déclaré) côté serveur ?
