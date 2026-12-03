# Plan — Mini-programme Fiches de révision

## Dépendances et lots

`0 → A → (B, C) → recette`. Chaque lot livre un parcours vérifiable de bout en bout.

| Lot | Couches et fichiers réservés | Dépend de | Test associé et critère de sortie |
|---|---|---|---|
| 0 · Ouvrir une campagne | Catalogue et équipe. Configuration de campagne, alias courts, destination WhatsApp, migration, accès et formulaire équipe. | — | CA-02, CA-06, CA-09 à CA-11. L’équipe peut publier une adresse courte, ouvrir ou fermer un pilote et remplacer le groupe. |
| A · Réviser depuis une vidéo | Routes publiques du catalogue, projection de fiche, correcteur partagé, vues invité, locales et Stimulus du mini-programme. | 0 | CA-01 à CA-06. Un invité obtient le corrigé, peut demander une fiche imprimable et peut ouvrir le groupe. |
| B · Donner accès depuis Lnclass | Navigation élève, écran du mini-programme et périmètre de visibilité. | A | CA-08. Entrée vérifiée à 390 px et sur ordinateur, avec un élève inclus et un élève exclu. |
| C · Mesurer et relire | Contexte analytics, points d’instrumentation convenus avec A, rapport du tableau AARRR. | A | CA-07 et CA-09. Parcours dédoublonné, retour WhatsApp mesurable, filtrage et droits vérifiés. |

## Vérification de collision

Le lot 0 possède les routes et locales d’administration. A possède les routes publiques et les vues de consultation. B possède le menu de l’élève. C possède les fichiers analytics et le rapport. Définir les appels d’instrumentation avant A. Si un fichier doit être modifié à la fois par A et C, l’intégration dans ce fichier appartient à C après A. Les migrations et leurs écritures de schéma sont séquencées.

## Contribution de l’équipe

1. Lire le [PRD](prd.md), l’[ADR](../../decisions/adr/XXXX-mp-fiches-invitees.md) et l’[UDR](../../decisions/udr/XXXX-mp-parcours-fiche-invitee.md). Proposer les changements de contrat en revue de cette PR.
2. Après validation du cadrage, annoncer le lot pris. Partir du dernier `Develop` dans une branche ou un worktree de lot. Suivre la règle « une PR, un pilote ». L’outil de codage est au choix du membre de l’équipe.
3. Dans l’outil choisi, fournir les liens vers ce chantier, le [cycle Feature](../../workflows/feature.md), le [contrat de session](../../workflows/contrat-de-session.md), le lot, ses fichiers propriétaires et ses critères. Écrire les tests d’acceptation avant le code. Signaler dans le journal une décision ouverte ou un contrat bloquant.
4. Exécuter les tests du lot. Pour la PR d’implémentation vers `Develop`, joindre la ligne de preuve de `bin/ci-quiet` et les captures à 390 px et sur ordinateur. Confier la recette nominale et le refus à un membre distinct de l’auteur.

## Décisions ouvertes

- Première leçon, notions et invitations du lancement. L’équipe renseigne ces paramètres au moment de la recette.
- Autorisation de lecture des contacts et format de remise de la fiche. Voir le [journal](journal.md).
