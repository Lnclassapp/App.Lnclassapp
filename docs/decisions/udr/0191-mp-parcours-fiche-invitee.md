# UDR-0191 — Réviser une notion sur mobile depuis une publication
<!-- index
titre: Révision invitée et groupe WhatsApp
statut: Proposé
date: 2026-12-03
adr-lie: [Fiches invitées](../adr/0152-mp-fiches-invitees.md)
problematique: Comment tenir la promesse d'un corrigé immédiat et donner accès au groupe ?
-->

**Chantier** [Fiches invitées](../../chantiers/mp-fiches-invitees/prd.md) · **Date** 2026-12-03 · **Statut** Proposé

## 1. Contexte

L'élève vient pour une notion précise, souvent dans le navigateur intégré d'un réseau social. Il doit reconnaître l'exercice avant de décider s'il souhaite poursuivre.

## 2. Décision

Afficher la notion annoncée et le formulaire de réponse sur la fiche. Présenter le verdict avant le groupe et la demande de fiche. Préserver un lien discret vers le groupe pour la lecture seule.

## 3. Règles d'implémentation

- Sur mobile, disposer les questions dans une colonne. Reprendre les tokens, le rendu des formules, les contrôles et les libellés du cahier existant. Conserver un titre principal et un libellé associé à chaque champ.
- La validation fonctionne par soumission HTML. Pendant l'envoi, le bouton de vérification indique le chargement. Après réponse, présenter verdict et explication dans l'ordre de lecture. Le texte exprime le résultat indépendamment de sa couleur.
- Placer l'action WhatsApp après le résultat et en pied de fiche. Ouvrir uniquement la destination du groupe choisi par l'équipe. La fiche imprimable garde le lien d’action Lnclass vers le groupe sans identifiant de visiteur.
- Présenter le champ WhatsApp après la correction. Une erreur de format conserve l'accès au résultat. Une confirmation donne accès à la fiche imprimable : une page web prévue pour l'impression, que le navigateur enregistre en PDF.
- Au-delà de la limite d'envois, « Trop de tentatives. Patientez un instant, puis réessayez. » s'affiche au-dessus du formulaire, et le corrigé déjà obtenu reste affiché.
- Une campagne indisponible produit une page introuvable. Une correction devenue obsolète invite à rouvrir la fiche. Un catalogue vide indique l'absence de fiches disponibles.
- Dans Croissance, identifier chaque étape et l'emplacement des clics. La période et les filtres s'appliquent aux chiffres affichés. Les libellés précisent que la sortie vers WhatsApp mesure un clic.

### Entrée dans Lnclass et pilotage

Réutiliser les conventions de [Plus et du menu latéral](0181-accueil-eleve-grille-plus.md). Sur mobile, la tuile « Fiches de révision » apparaît dans la feuille « Plus ». Sur ordinateur, le même libellé apparaît dans le menu secondaire. La liste suit les règles actuelles du catalogue (mode standard) et affiche niveau, matière et titre de la fiche, avec un état vide explicite.

Sur le tableau de bord AARRR équipe, afficher le rapport « Fiches de révision » avec filtres de période, source, campagne et notion. Afficher les nombres de visiteurs et d’essais, les clics WhatsApp avec le libellé de leur emplacement et le nombre de retours ayant mené à un nouvel exercice terminé. Les visiteurs sans classe restent visibles dans la vue globale.

### Configuration de la campagne côté équipe

- Séparer visuellement « Adresse courte de la fiche » et « Lien d’invitation WhatsApp ». Pour la première, afficher le préfixe `lnclass.com/`, proposer un alias automatique et permettre la saisie d’un alias personnalisé avant la publication. Une fois publiée, afficher l’adresse complète avec « Copier le lien de la fiche ».
- Pour WhatsApp, afficher la destination active et l’action « Remplacer le lien ». Après enregistrement, afficher « Lien WhatsApp mis à jour ». Une erreur associe un message au champ concerné et préserve la configuration active.

### Composants et états

Appliquer les tokens `text-ink`, `text-mute`, `text-brand-strong`, `bg-line` et `min-h-tap`. Utiliser les composants de navigation et de formulaire existants. Donner au formulaire de correction et à son résultat une cible Turbo stable propre à la notion. Le formulaire HTML fonctionne avec un rendu de page complète si JavaScript est absent. Maintenir le focus visible et annoncer le verdict dans une région de statut. Un lien WhatsApp est libellé avec le groupe ou le niveau. Les captures de recette couvriront la fiche, son résultat et le rapport à 390 px et sur ordinateur.

## 4. Conséquences

Le visiteur peut quitter la fiche par deux chemins. La comparaison de ces emplacements et des retours depuis le groupe guide le prochain test produit.
