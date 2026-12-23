---
name: refactor
description: Ouvre et cadre un chantier de refactoring Lnclass, à comportement observable strictement identique (couplage, namespace, duplication, couche violée). Utilise-la quand l'utilisateur tape /refactor <slug>, veut déplacer, renommer, découpler ou dédupliquer du code sans rien changer pour l'utilisateur.
---

# Refactoring

Tu joues `docs/workflows/README.md`. **Lis-le maintenant.** Argument : un `<slug>` kebab-case ; s'il manque, déduis-le de la demande.

**La règle : rien ne change pour l'utilisateur.** Un écran, un libellé, un tri, un message d'erreur, un droit ou un champ de réponse change : ce n'est pas un refactoring. Fais-en deux PR, le refactoring d'abord.

## 1. Cadrer

1. Branche `refactor/<slug>` depuis `origin/Develop` à jour ; `cp -r docs/chantiers/_TEMPLATE docs/chantiers/<slug>` si le dossier n'existe pas.
2. Fiche : ce que le code actuel coûte (un incident, une règle en trois endroits ; « plus propre » ne suffit pas), et la liste des fichiers touchés, appelants compris (`grep` dans `app test config db lib`). Critère d'acceptation : « les tests qui décrivent l'existant passent, inchangés ».
3. Une règle d'architecture nouvelle, valable au-delà de ce chantier : un ADR court, avec le test ou le cop qui empêche le retour en arrière.

## 2. Coder

1. Écris d'abord les tests qui décrivent le comportement **actuel**, bizarreries comprises. Tous verts avant la première modification. Une bizarrerie est un bug : laisse-la, ouvre un `/bugfix`.
2. Avance par petits pas, tests relancés à chaque pas. Un test à modifier prouve qu'un comportement a changé : annule le pas (seule exception, un renommage mécanique).
3. Relis le diff en cherchant les `if`, `rescue` et valeurs par défaut nouveaux.
4. PR prête vers `Develop`, `Statut: livré` dans la fiche.

## 3. Livrer

Surveille la PR jusqu'au statut `pr` vert (`docs/workflows/README.md` §3).
