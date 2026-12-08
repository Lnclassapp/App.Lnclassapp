# UDR-0197 : Accès direct et parcours de Salle de révision
<!-- index
titre: Accès direct et parcours de Salle de révision
statut: Proposé
adr-lie: [0153](../adr/0153-acces-salle-de-revision.md)
problematique: Accéder à la salle, composer et comparer les réponses.
-->

| | |
|---|---|
| **Statut** | Proposé |
| **Date** | 2026-12-07 |
| **Chantier** | [Salle de révision](../../chantiers/salle-de-revision/prd.md) |

## Règles d’implémentation

### Entrées et écrans

| Écran | Contenu et actions |
|---|---|
| Accueils élève et enseignant | Afficher le lien **Salle de révision** directement dans l’accueil sur téléphone et ordinateur, et dans la navigation principale sur ordinateur, pour les acteurs éligibles. |
| Salle de révision | Entrées **Ma classe** et **Salles de révision privées**, prochaines séances et action **Créer une salle privée**. |
| Ma classe | Annonces des professeurs, séances à venir, sujets et Récré. Actions **Ajouter un sujet** et **Programmer une séance** disponibles pour les membres. Depuis une leçon, un exercice de Prépare interro ou Prépare devoirs peut être ajouté à Ma classe. |
| Salle privée | Nom, séances, sujets, Récré et membres. Le créateur ou un admin peut **Inviter**, choisir le rôle, copier un lien ou un code élève, et retirer un membre. Le lien enseignant mène à une entrée dédiée sans compte Lnclass. |
| Programmer une séance | Choisir ou préparer le sujet, saisir les consignes, la date, l’heure et la durée. **Programmer** publie directement dans la salle. Les membres voient l’horaire et peuvent choisir **Participer**. |
| Attente | Horaire, compte à rebours, consignes et Récré. L’élève voit à quelle heure le sujet s’ouvrira et à quelle heure les rendus fermeront. |
| Composition | Sujet, temps restant, progression, formats de réponse Lnclass et état de sauvegarde. La Récré passe en lecture seule. À l’heure de fin, l’écran passe sur le rendu figé. |
| Réponses et corrigé | Vue **Par question** pour comparer les réponses des participants. Le corrigé s’affiche dès qu’il est disponible. L’élève retrouve sa note ou son appréciation dans sa propre vue si une correction individuelle existe. La Récré rouvre quand la composition se termine. |

### Retours d’interface

| Situation | Comportement |
|---|---|
| Retour après une sortie d’écran admissible | Afficher « La séance continue. Il te reste [durée]. » L’élève peut continuer à répondre tant que la séance est ouverte. |
| Réponse reçue par le serveur | Afficher « Réponse enregistrée ». |
| Réponse conservée sur l’appareil pendant une coupure | Afficher « Enregistré sur cet appareil. En attente de connexion. » Au retour du réseau, synchroniser tant que la séance est ouverte. |
| Arrivée après l’heure de début | Proposer de commencer avec le temps restant, si la séance est ouverte. |
| Échéance atteinte avant la synchronisation | Écran « Séance terminée ». Montrer la version retenue et signaler les modifications restées sur l’appareil. |
| Corrigé manuel en attente | Afficher les réponses aux participants autorisés et le statut « Corrigé à venir ». |
| Invitation expirée ou accès retiré | Afficher l’état correspondant et permettre de revenir à l’accueil sans afficher les données de la salle. |

**Choix de parcours proposé.** L’écran Après la séance ouvre directement la comparaison par question pour les participants autorisés. Un membre de la salle absent accède au sujet et au corrigé.

### Hotwire et accessibilité

- Réutiliser les tokens de l’[UDR-0005](0005-design-system-fondateur.md) et le menu de l’[UDR-0006](0006-shell-applicatif-par-role.md).
- Prévoir des cibles Turbo distinctes pour les séances, la Récré et l’état d’enregistrement. Fournir une réponse HTML pour les liens et formulaires.
- Prévoir les états vide, chargement, erreur et succès. Annoncer les erreurs et l’enregistrement avec un statut accessible. Garder le focus visible et des cibles tactiles d’au moins 48 px. Rejouer les parcours à 390 px et sur ordinateur.
