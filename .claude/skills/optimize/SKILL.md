---
name: optimize
description: Ouvre et cadre un chantier d'optimisation Lnclass, quand le résultat est correct mais trop lent, trop gourmand ou fait trop de requêtes. Utilise-la quand l'utilisateur tape /optimize <slug>, parle de N+1, de page qui rame, de job qui time out, de mémoire qui explose ou de performance.
---

# Optimisation

Tu joues `docs/workflows/README.md`. **Lis-le maintenant.** Argument : un `<slug>` kebab-case ; s'il manque, déduis-le de la demande.

**La règle : un chiffre avant, un chiffre après. Sans chiffre, pas de PR.** Résultat faux : `/bugfix`. Un écran change : `/feature`.

## 1. Cadrer

1. Branche `perf/<slug>` depuis `origin/Develop` à jour ; `cp -r docs/chantiers/_TEMPLATE docs/chantiers/<slug>` si le dossier n'existe pas.
2. Prends la mesure, puis écris-la dans la fiche : métrique, volume de données, valeur avant, cible, façon de mesurer. Une estimation n'est pas une mesure ; trois lignes de fixture non plus.

| Symptôme | Métrique | Comment |
|---|---|---|
| Liste lente, N+1 | requêtes SQL par rendu | `ActiveSupport::Notifications` dans un test ; doubler les données : le nombre ne doit pas doubler |
| Lecture lourde | temps SQL | `EXPLAIN ANALYZE` sur la query |
| Import, job qui expire | durée et nombre d'`INSERT` | `Benchmark.realtime`, une école complète |
| Mémoire | objets alloués | `GC.stat` avant et après |

3. Trouve où part le temps : le fichier et la ligne, avec leur chiffre.

## 2. Coder

1. Un bench reproductible, gardé dans `test/` ou dans le dossier du chantier, et les tests du résultat, verts.
2. **Un levier à la fois**, mesuré après chacun. Gain nul : retire-le. Cible atteinte : arrête-toi. On corrige la requête avant de poser un cache.
3. Un ADR court si une garantie se déplace : callbacks contournés (`insert_all!`), cache, dénormalisation, port modifié.
4. Mesure après : même machine, même volume, trois exécutions, la médiane. Écris-la dans la fiche et dans la PR.
5. PR prête vers `Develop`, `Statut: livré` dans la fiche.

## 3. Livrer

Surveille la PR jusqu'au statut `pr` vert (`docs/workflows/README.md` §3).
