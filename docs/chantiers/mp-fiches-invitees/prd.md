# PRD — Réviser une notion depuis une vidéo

## 1. Contexte

La promesse de la publication est « Fais l’exercice et découvre ton corrigé ». Un visiteur mobile doit la réaliser dès sa première visite. Le numéro WhatsApp intervient après la correction. Le signal pour envisager une inscription dédiée est le retour sur une autre fiche suivi d’un exercice terminé.

## 2. Acteurs et permissions

| Acteur | Action |
|---|---|
| Visiteur, y compris élève déjà inscrit | Ouvrir une campagne active, répondre, consulter sa correction, demander la fiche et choisir son groupe. |
| Équipe | Choisir les notions, publier l’adresse courte et remplacer le lien d’invitation WhatsApp et lire les mesures depuis l'espace Croissance. |
| Élève connecté (mode standard) | Retrouver les fiches depuis « Plus » sur mobile et le menu latéral sur ordinateur, selon les règles actuelles du catalogue (niveau, série, abonnement), avec l'inscription et la connexion normales. |
| Autres rôles | Utiliser l'entrée publique dans les mêmes conditions qu'un visiteur. |

## 3. Parcours utilisateur

Une publication renvoie à l'adresse courte de la campagne. Sur téléphone l'élève voit la notion annoncée, répond puis vérifie sa réponse. Après le corrigé, deux suites indépendantes sont possibles : ouvrir l'invitation WhatsApp ou saisir son numéro pour obtenir la fiche imprimable. Un lien discret mène aussi au groupe depuis la fiche. Une nouvelle publication dans le groupe utilise un lien attribué à WhatsApp. Le lien du groupe reste utilisable sans transmettre de numéro.

### Liens configurables par l’équipe

- **Adresse courte de la fiche** — Lors de la préparation d’une campagne, l’équipe peut accepter la prochaine adresse générée (`lnclass.com/r1`, `lnclass.com/r2`, etc.) ou choisir un chemin libre, par exemple `lnclass.com/revision-fractions`. L’adresse publiée reste rattachée à la même campagne.
- **Destination WhatsApp** — Lorsque le groupe est plein, l’équipe ouvre la campagne, remplace l’invitation par celle du nouveau groupe et enregistre. Dès le clic suivant, les boutons de la fiche et du corrigé ainsi que les liens Lnclass déjà imprimés ou partagés ouvrent le nouveau groupe. La vidéo et son adresse courte restent utilisables. Le remplacement se fait manuellement dans l’espace équipe.

## 4. Critères d'acceptation

```gherkin
# CA-01 · Accès invité
Étant donné une campagne active qui désigne une notion publiée
Quand un visiteur ouvre le lien de la vidéo sans session
Alors la notion et les questions s’affichent
Et les solutions restent masquées avant l’envoi.

# CA-02 · Publication
Étant donné une campagne fermée ou une notion ou sa leçon retirée
Quand un visiteur ouvre la fiche ou soumet une correction
Alors la page est introuvable.

# CA-03 · Correction
Étant donné l’exercice d’une notion disponible
Quand le visiteur donne une réponse puis touche « Vérifier mes réponses »
Alors le verdict et le corrigé s’affichent
Et le formulaire de contact et l’invitation WhatsApp sont proposés après le corrigé.

# CA-04 · Conflit de contenu
Étant donné une notion révisée depuis l’ouverture de la fiche
Quand une réponse relative à l’ancienne version est soumise
Alors un message invite à recharger la fiche
Et aucune fin d’exercice n’est comptée.

# CA-05 · Fiche à conserver
Étant donné un corrigé obtenu en invité
Quand le visiteur choisit de récupérer la fiche avec un numéro au format ivoirien
Alors la demande est enregistrée et la fiche imprimable est proposée.
Étant donné un format invalide
Quand il valide la demande
Alors le champ reçoit un message d’erreur et le corrigé reste accessible.

# CA-06 · Groupe de révision
Étant donné les liens de la fiche et du résultat qui ciblent un groupe configuré
Quand le visiteur touche l’un des liens
Alors Lnclass enregistre son emplacement puis le redirige.
Étant donné que l’équipe remplace la destination du groupe
Quand un visiteur utilise l’action « Rejoindre le groupe » depuis une fiche ouverte avant le changement ou un document déjà partagé
Alors le clic redirige vers le nouveau groupe
Et l’adresse courte de la fiche ouvre toujours la même notion.

# CA-07 · Adresse courte
Étant donné une campagne en préparation
Quand l’équipe accepte l’adresse automatique ou saisit un chemin libre et publie
Alors l’adresse courte ouvre la notion prévue en invité
Et les paramètres d’attribution de la publication sont conservés.
Étant donné un chemin déjà attribué ou réservé par Lnclass
Quand l’équipe essaie de l’enregistrer
Alors l’interface signale le conflit et conserve l’adresse de la campagne existante.

# CA-08 · Invitation invalide
Étant donné une campagne avec un groupe actif
Quand l’équipe soumet une invitation WhatsApp mal formée
Alors l’interface signale l’erreur et l’invitation précédente reste en service.

# CA-09 · Tableau de bord
Étant donné plusieurs essais et un double envoi du même essai
Quand l’équipe consulte les résultats du pilote
Alors elle voit les visiteurs uniques et les essais distincts selon la période et la campagne
Et elle distingue les clics de la fiche et du résultat d’exercice.

# CA-10 · Entrée élève (mode standard)
Étant donné un élève connecté
Quand il ouvre « Fiches de révision » depuis son accueil
Alors il voit les fiches publiées que le catalogue lui ouvre déjà (niveau, série, abonnement).
Étant donné un élève à qui le catalogue n'ouvre aucune fiche publiée
Quand il ouvre « Fiches de révision »
Alors un état vide explicite s'affiche.

# CA-11 · Accès équipe
Étant donné un acteur extérieur à l’équipe
Quand il ouvre les adresses d’administration ou de reporting du pilote
Alors l’accès est refusé.

# CA-12 · Trop d'envois
Étant donné une adresse qui a déjà envoyé 30 corrections dans la minute, ou 5 demandes de fiche dans l'heure
Quand elle en envoie une de plus
Alors la page répond « Trop de tentatives » (429)
Et le corrigé déjà obtenu reste affiché.
```

## 5. Modélisation préliminaire

Catalogue pour la fiche et son correcteur, campagne pour la sélection publique, journal de parcours pour les mesures, registre des contacts pour les demandes. Le suivi d'acquisition est indépendant des copies scolaires.

## 6. Décisions rattachées

[ADR](../../decisions/adr/XXXX-mp-fiches-invitees.md) · [UDR](../../decisions/udr/XXXX-mp-parcours-fiche-invitee.md)

## 7. Mesures

Mesurer les visites par publication, les essais commencés et terminés par notion, les demandes de fiche et les clics vers WhatsApp par emplacement. Le retour via un lien attribué au groupe sur une deuxième fiche renseigne la décision de créer un signup dédié. Les lecteurs de PDF hors ligne et les adhésions effectives ne sont pas observables depuis la page.
