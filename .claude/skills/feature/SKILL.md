---
name: feature
description: Ouvre et cadre un chantier de fonctionnalité Lnclass (un acteur pourra faire quelque chose de nouveau). Utilise-la quand l'utilisateur tape /feature <slug>, demande d'ajouter une fonctionnalité, un écran, une table ou un port, ou dit « on va faire X » sans qu'un comportement existant soit cassé.
---

# Feature

Tu joues `docs/workflows/README.md`. **Lis-le maintenant.** Le reste à la demande : `docs/guide/conventions.md`, `docs/blueprints/`. En cas d'écart, la doc gagne, et tu le signales.

Argument : un `<slug>` kebab-case, court, sans type ni numéro (`messagerie-classe`). S'il manque, déduis-le de la demande.

**Est-ce bien une feature ?** Le comportement existe et ne marche pas : `/bugfix`. Rien ne change pour l'utilisateur : `/refactor`. Seule la vitesse change : `/optimize`. Un texte ou un style : `/retouche`.

## 1. Cadrer

1. Arbre de travail sale : arrête-toi, ne mets rien de côté toi-même. Sinon, branche `feature/<slug>` depuis `origin/Develop` à jour.
2. Dossier absent : `cp -r docs/chantiers/_TEMPLATE docs/chantiers/<slug>`. Dossier présent : le chantier est repris, ne l'écrase pas.
3. Lis le code existant du contexte concerné : on ne recrée pas un port, un use case ou une query qui existe.
4. Remplis `fiche.md`, une page. Cherche les oublis : parent, direction, équipe ; élève de plusieurs classes ; enseignant de plusieurs écoles ; zéro, un ou mille éléments ; qui n'a pas le droit.
5. Fixe le poids. **Risqué** (droits, données personnelles, paiement, téléversement, migration destructrice) : écris aussi l'ADR court (`docs/decisions/adr/TEMPLATE.md`, nommé `XXXX-<slug>.md`).
6. Montre la fiche au porteur, avec toutes tes questions en une seule fois et une option recommandée pour chacune.

**Le oui.** Chantier normal dont la demande contient déjà l'ordre de faire, sans question bloquante : tu continues. Chantier risqué : tu attends le oui.

## 2. Coder

1. Un test par critère d'acceptation, rouge d'abord.
2. Domaine (Ruby pur) → infrastructure → contrôleur → vue. En-tête HITL sur chaque fichier de `app/`, textes en `t(".key")`. Écran de l'élève : applique d'abord la skill `ecrans-wave`.
3. En local : les tests des fichiers touchés, `bin/rubocop` dessus, et `bin/system-changed` si l'interface ou un contrôleur bouge.
4. Au-delà de 150 lignes de code, ou chantier risqué : une revue `security-reviewer` sur le diff final.
5. `Statut` de la fiche à `livré`, `script/docs/build_index --number` s'il y a un ADR ou une UDR, puis une PR prête vers `Develop`, assignée. Écran modifié : captures à 390 px et sur ordinateur, envoyées au porteur.

Plusieurs agents en parallèle : section « Lots » de la fiche, selon `docs/guide/conventions.md` §6. Plus d'une journée : coupe en PR livrables seules.

## 3. Livrer

Surveille la PR jusqu'au statut `pr` vert. La suite suit `docs/workflows/README.md` §3. Ne finis pas sur une question (`docs/workflows/contrat-de-session.md`).
