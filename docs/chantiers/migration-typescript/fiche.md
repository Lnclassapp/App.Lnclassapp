# Fiche — Passer Lnclass de Rails à TypeScript

| | |
|---|---|
| **Type de cycle** | refactoring (programme) |
| **Statut** | en cours |
| **Ouvert le** | 2026-12-28 |
| **Poids** | risqué |

## Problème

Lnclass n'a pas de vraie app mobile, et la correction des exercices est écrite deux fois. Le porteur veut un seul langage, des écrans plus vivants, un recrutement plus facile et un serveur plus léger. Décidé le 2026-12-28 : tout remplacer, nouveautés en pause.

Stack et phases : [feuille de route](feuille-de-route.md). Mesures : [inventaire](inventaire/mesures-et-compatibilite.md).

## Critères d'acceptation

1. Étant donné un élève sans réseau, quand il ouvre l'app, alors il s'exerce, et sa copie arrive au retour du réseau.
2. Étant donné une personne connectée, quand son espace bascule, alors elle reste connectée.
3. Étant donné une copie, quand le téléphone et le serveur la notent, alors la note est la même.
4. Étant donné une carte déjà vendue, quand l'élève la saisit après la bascule, alors elle marche une seule fois.
5. Étant donné une adresse publique, quand un visiteur l'ouvre, alors il trouve la même page.
6. Étant donné la fin du programme, quand on cherche du Ruby, alors il n'y en a plus.

## Hors périmètre

- Règle, texte ou droit nouveau.
- Apps Android et iPhone des magasins (plus tard), paiement Wave, canal WhatsApp.

## Risque

Élevé : sessions, PIN, cartes payées, données de mineurs. La base ne bouge pas et chaque espace peut revenir à Rails. L'ADR s'écrit après l'essai sur téléphone, qui peut changer la stack.

## Questions ouvertes

- [x] 2026-12-28 · Lancer l'essai, avec sa règle d'arrêt ? — décidé le 2026-12-28 : oui, avec la PWA, sur le téléphone du porteur ; pas d'app de magasin pour l'instant
- [x] 2026-12-28 · Coder phase par phase ou tout d'un coup ? — décidé le 2026-12-28 : tout le code en parallèle ; la bascule reste espace par espace
- [x] 2026-12-30 · Basculer tout d'un coup ou espace par espace ? — décidé le 2026-12-30 : tous les espaces d'un coup, quand les preuves sont bonnes ; remplace sur ce point la décision du 2026-12-28
- [x] 2026-12-30 · Que devient Rails après la bascule ? — décidé le 2026-12-30 : coupé complètement une fois la bascule vérifiée, mais pas supprimé ; il reste installé et peut être rallumé
- [x] 2026-12-30 · Quels tests avant la production ? — décidé le 2026-12-30 : les tests TypeScript, obligatoires ; les tests Rails seulement quand le code Rails change ([ADR-0160](../../decisions/adr/0160-tests-de-chaque-contexte.md))
- [ ] 2026-12-28 · Quand reprendre les nouveautés ? — options : espace par espace, à la fin ; recommandé : espace par espace
- [ ] 2026-12-28 · Des élèves ont-ils moins de 13 ans ? la loi et les magasins ont des règles à part — options : oui, non ; recommandé : vérifier en classe
