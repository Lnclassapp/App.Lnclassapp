# Conventions du code TypeScript

Le but : porter Lnclass de Rails à TypeScript **sans rien changer** pour l'utilisateur. Même règle, même texte, même droit, même adresse, même table.

## Où va quoi

| Couche                          | Emplacement                                                                                     | Règle                                                                                         |
| ------------------------------- | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Domaine                         | `packages/domain/src/<contexte>/` : `entities/`, `use-cases/`, `ports/`, `policies/`, `dtos/`   | TypeScript pur. N'importe que `packages/domain`. Un test le vérifie                           |
| Base                            | `packages/db`                                                                                   | Types Kysely et `schema.sql` générés depuis Rails, jamais édités                              |
| Compatibilité Rails, correcteur | `packages/rails-compat`, `packages/grader`                                                      | Seuls endroits qui connaissent les formats de Rails et la correction                          |
| Adaptateurs                     | `apps/lnclass/src/server/infrastructure/<contexte>/` : `repositories/`, `queries/`, `gateways/` | Implémentent les ports. Seul endroit avec du SQL                                              |
| API                             | `apps/lnclass/src/server/api/<contexte>/<sujet>.routes.ts`                                      | Lit la requête (zod), appelle le use case ou la query, choisit le statut. Aucune règle métier |
| Tâches de fond                  | `apps/lnclass/src/server/jobs/<contexte>/<sujet>.job.ts`                                        | pg-boss, idempotentes. **Éteintes par défaut** : Rails en reste propriétaire                  |
| Écrans                          | `apps/lnclass/src/web/screens/<contexte>/`, adresses dans `src/web/routes/`                     | Un fichier d'adresse ne fait que charger et afficher un écran                                 |
| Composants communs              | `apps/lnclass/src/web/components/`                                                              | Les 19 de Rails, mêmes noms, même rendu                                                       |
| Textes                          | `apps/lnclass/src/web/i18n/`                                                                    | Générés depuis `config/locales`. Mêmes clés que Rails. Jamais de texte en dur                 |

Les fichiers `*.routes.ts` et `*.job.ts` sont trouvés tout seuls : aucun index commun à éditer.

## Règles

1. **Le code Ruby fait autorité.** On lit le use case, la policy, la query, le contrôleur, la vue **et leurs tests** avant d'écrire. Un écart voulu s'écrit dans `apps/lnclass/PORTAGE.md`, avec sa raison.
2. **Droits au serveur.** Chaque route API passe par une policy ou un rôle exigé, comme en Rails. Les listes sont filtrées en SQL, jamais dans l'écran. Un refus répond le même statut que Rails.
3. **Adresses** : `public_id` ou slug seulement, jamais un `id` interne, ni dans une réponse JSON.
4. **Résultat** : un use case rend `Result`, comme en Ruby. Pas d'exception pour un refus.
5. **Écritures** : mêmes colonnes, mêmes valeurs par défaut, mêmes événements d'usage qu'en Rails. Rails doit relire ce que Node écrit. Les écritures multiples sont dans une transaction, avec les mêmes verrous.
6. **Dates** en UTC dans la base, affichées avec le fuseau et le format de Rails. **Argent** en entiers (francs CFA).
7. **HTML riche** : assaini au serveur, avec la même liste que Rails. `dangerouslySetInnerHTML` seulement par le composant `RichHtml`.
8. **TypeScript strict** : ni `any`, ni `@ts-ignore`, ni `catch` vide.
9. **Écrans** : 390 px d'abord, clavier et lecteur d'écran comme en Rails, états vide, chargement et erreur. Tutoiement pour l'élève, vouvoiement pour les adultes (les textes viennent de Rails).
10. **Tests** (Vitest) : droits, correction, limites d'essais, connexion et argent sont portés cas par cas depuis Ruby, **avant** le code. Le reste : un test par règle. Les repositories sont testés sur un vrai PostgreSQL.
11. Code en anglais, commentaires courts en français, seulement pour le pourquoi. Fichiers courts.

## De Ruby à TypeScript

La même règle partout : un fichier se retrouve, et s'importe, sans l'avoir vu.

| Ruby                                                | TypeScript                                                                        |
| --------------------------------------------------- | --------------------------------------------------------------------------------- |
| `app/domain/use_cases/classroom/assign_resource.rb` | `packages/domain/src/classroom/use-cases/assign-resource.ts`                      |
| `Entities::Classroom::JoinCode`                     | l'export `JoinCode` de `packages/domain/src/classroom/entities/join-code.ts`      |
| `Entities::Assessment::QuestionKinds::Choice`       | `packages/domain/src/assessment/entities/question-kinds/choice.ts`                |
| `Shared::Result`, `NaturalKey`, `ImageHeader`…      | `packages/domain/src/shared/*.ts`                                                 |
| `Repositories::School::SchoolRepository`            | `apps/lnclass/src/server/infrastructure/school/repositories/school-repository.ts` |
| `Queries::School::SchoolsQuery`                     | `apps/lnclass/src/server/infrastructure/school/queries/schools-query.ts`          |

- **Un fichier exporte la constante de Ruby, sous le même nom** : une classe pour un objet, `export const JoinCode = { … }` pour un module de fonctions, une interface pour un port. Les types internes (`Assigned`, `Row`) s'exportent aussi, préfixés s'ils sont ambigus (`AssignResourceResult`).
- **Import** : depuis un autre paquet, `@lnclass/domain/classroom/entities/join-code` ; dans le domaine, un chemin relatif en `.ts` ; dans l'app, `#server/…`, `#web/…`, `#contracts/…`, `#i18n/…`, avec `.ts` ou `.tsx`.
- **Appels** : les arguments nommés deviennent un seul objet (`call({ actor, classroom })`). Un use case est une classe : `new AssignResource({ classrooms, policy, clock }).call(input)`, avec les mêmes noms qu'en Ruby, en camelCase. Tout port est asynchrone ; une policy et une entité ne le sont pas.
- **`Data.define`** : une classe à champs `readonly`, construite avec un objet ; `with(changes)` seulement s'il sert. Sans méthode : un simple `type`.
- **`active?`** devient `isActive` (accesseur, ou méthode s'il prend un argument). Si le nom porte déjà un verbe, on le garde : `has_teacher?` → `hasTeacher`, `covers?(x)` → `covers(x)`.
- **`nil`** devient `null`, jamais `undefined`. Un symbole devient sa chaîne (`:not_found` → `"not_found"`), un ensemble fermé une union de chaînes.
- **Temps** : `Time` → `Date` ; `Date` → `CalendarDate` (texte « 2026-12-28 ») ; l'heure vient du port `clock`.
- **Texte de Ruby** : `strip`, `squish`, `length` et `downcase` comptent des caractères, pas des unités UTF-16. Attention à `\s`, à `\A…\z` (pas `^…$`) et à l'arrondi (`round` de Ruby s'éloigne de zéro, `Math.round` non).
- **Saisie** (`ActiveModel`) : une classe avec `errors: Errors` (`shared/errors.ts`) et des codes de Rails (`blank`, `{ code: "too_long", count: 50 }`). Elle porte `static readonly modelKey = "dtos/identity/sign_in_input"`, la clé des textes d'erreur de Rails.
- **Base** : `db()` rend la transaction ouverte ou le pool. `transaction()`, `afterCommit()`, `jsonb()` et `databaseTransaction` viennent de `@lnclass/db`. Rails pose `created_at` et `updated_at` lui-même : Node aussi. Une ligne nouvelle reçoit son `public_id` de `newPublicId()`.
- **Tests de base** : `useTestDatabase()`, `inRollback()` et `create("users", { … })` de `@lnclass/db/testing` ; aucune autre fabrique.
- **Tests du domaine** : chaque fichier de `test/domain/**` a son pendant dans `packages/domain/test/<contexte>/…`, avec les mêmes cas (en tableau quand c'est plus court) et le même titre, en français.

## Une route Rails, une route d'API

- L'écran garde l'adresse de Rails. Son API est **la même adresse, préfixée par `/api`**, avec la même méthode : `GET /eleve` → `GET /api/eleve` ; `PATCH /profil/nom` → `PATCH /api/profil/nom`. Ainsi, le comparateur vérifie les droits route par route.
- **Lecture** : `200` et le modèle de l'écran, en JSON (ce que la vue Rails affiche, rien de plus : jamais un champ que l'écran ne montre pas).
- **Écriture** : `200` et `{ redirect?: string, flash?: { kind: "notice" | "alert", message: string }, … }`.
- **Redirection décidée par le serveur** (y compris en lecture) : `200` et `{ redirect, flash? }`.
- **Refus** : `401 { redirect: "/login" }`, `403`, `404`, `422 { errors: { champ: ["message en français"] } }`, `429`, `503` : le statut que Rails rend.
- **Contrat** : `src/contracts/<contexte>/<sujet>.ts` porte les types des réponses et les schémas zod des saisies. L'API et l'écran importent le même.

## Qui écrit quoi en ce moment (à retirer à la fin du portage)

- Les lots `connexion` (avec `GET /api/shell`), `accueil-eleve`, `accueil-enseignant`, `accueil-equipe` et `site-public` ont chacun leur agent depuis le 2026-12-28 à 22 h 28 : routes, contrats, écrans, adresses et tests. Le lot « première tranche » **ne les écrit pas** : il assemble (construction, serveur, rendu, comparateur, READMEs), lit leurs fichiers à mesure qu'ils arrivent, et corrige le socle ou un défaut local constaté dans le navigateur.
- Un lot de la file qui trouve ses fichiers déjà écrits les vérifie et les complète ; il ne les refait pas.
