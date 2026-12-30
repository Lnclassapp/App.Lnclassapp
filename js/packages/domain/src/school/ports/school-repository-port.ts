import type { Result } from "../../shared/result.ts"
import type { SchoolSelection } from "../dtos/school-selection.ts"
import type { RegenerationCandidate } from "../entities/regeneration-candidate.ts"
import type { School } from "../entities/school.ts"

/** Ligne insérée en masse, ou candidate à la génération : de quoi générer ses classes (DefaultClassroomPlan). */
export type Inserted = {
  readonly id: number
  readonly publicId: string
  readonly drenaId: number
  readonly name: string
  readonly schoolType: string
  readonly cycle: string
}

/** Une ligne d'import ; publicId et schoolCode sont tirés par le domaine. */
export type SchoolRow = {
  readonly publicId: string
  readonly drenaId: number
  readonly name: string
  readonly sigle: string | null
  readonly schoolType: string
  readonly cycle: string
  readonly status: string
  readonly nationalCode: string | null
  readonly schoolCode: string
}

export type SchoolCodeRow = { readonly id: number; readonly schoolCode: string }

/** Établissements, leur code et le rattachement des enseignants. Aucune recherche par code national (IE-21). */
export interface SchoolRepositoryPort {
  findByPublicId(input: { publicId: string }): Promise<School | null>
  /** Quel que soit son statut (ADR-0063). */
  findById(input: { id: number }): Promise<School | null>
  /** Quel que soit son statut : l'appelant décide (ADR-0057). */
  findBySchoolCode(input: { schoolCode: string }): Promise<School | null>
  /** Codes nationaux déjà pris, pour l'import, qui complète l'ensemble (un ensemble neuf à chaque appel). */
  takenNationalCodes(): Promise<Set<string>>
  /** school : sans id, avec son schoolCode tiré par le domaine. Refus : conflict { name: ["taken"] }. */
  create(input: { school: School }): Promise<Result<School>>
  /** Ne touche jamais au code d'établissement. Refus : conflict { name: ["taken"] } ou { national_code: ["taken"] }. */
  update(input: { school: School }): Promise<Result<School>>
  /** Supprime aussi ses classes si aucune n'a d'élève, d'enseignant ni d'assignation. Refus : conflict { base: ["referenced"] }. */
  deleteIfUnreferenced(input: { id: number }): Promise<Result>
  /** Clés de doublon de l'import : couples [drena_id, NaturalKey.normalize(nom)]. */
  existingKeys(input: { drenaIds: readonly number[] }): Promise<readonly (readonly [drenaId: number, name: string])[]>
  /** Un seul INSERT avec RETURNING ; created_at et updated_at = at. */
  insertMany(input: { rows: readonly SchoolRow[]; at: Date }): Promise<Inserted[]>
  /** Codes d'établissement déjà pris, pour en tirer de nouveaux (ADR-0057) : l'appelant complète l'ensemble. */
  takenSchoolCodes(): Promise<Set<string>>
  /** Remplace le code et date la régénération. Refus : conflict (code déjà pris). */
  replaceSchoolCode(input: { id: number; schoolCode: string; at: Date }): Promise<Result<School>>
  /** ADR-0096 §4.4 : établissements de la sélection (mêmes filtres que la liste) créés avant createdBefore. */
  countForCodeRegeneration(input: { selection: SchoolSelection; createdBefore: Date }): Promise<number>
  /** Les mêmes, id > afterId, par id croissant, `limit` au plus ; label = nom, rotatedAt = school_code_rotated_at. */
  codeRegenerationBatch(input: {
    selection: SchoolSelection
    createdBefore: Date
    afterId: number
    limit: number
  }): Promise<RegenerationCandidate[]>
  /**
   * Un seul UPDATE qui pose le code et school_code_rotated_at = at, seulement là où le code n'a pas changé depuis
   * unchangedSince (course avec le geste un par un, reprise). Un code pris lève l'erreur d'unicité : l'appelant écrit
   * dans TransactionPort.attempt. Rend les ids écrits.
   */
  replaceSchoolCodes(input: { rows: readonly SchoolCodeRow[]; at: Date; unchangedSince: Date }): Promise<number[]>
  /** ADR-0056 : statut active ou draft, aucune classe (active ou archivée) de schoolYear, id > afterId, par id croissant, `limit` au plus. */
  withoutClassrooms(input: { schoolYear: string; afterId: number; limit: number }): Promise<Inserted[]>
  /** Établissements active ou draft au premier cycle seul, id > afterId, par id croissant, `limit` au plus. */
  firstCycleAfter(input: { afterId: number; limit: number }): Promise<School[]>
  /** Une seule école principale par enseignant (index partiel). Refus : conflict. */
  attachTeacher(input: { teacherId: number; schoolId: number; primary: boolean; at: Date }): Promise<Result>
  /**
   * ADR-0094 §4.5 : sous le verrou de la ligne users de l'enseignant, compte ses établissements puis insère ; deux
   * « Rejoindre » simultanés ne dépassent pas `cap`. Le principal se décide sous le verrou : le premier établissement.
   * Rend true si la ligne posée est principale. Refus : conflict { base: ["already_attached"] } (aussi un doublon de
   * l'index unique) ou { base: ["schools_limit"] }.
   */
  attachTeacherWithinCap(input: { teacherId: number; schoolId: number; cap: number; at: Date }): Promise<Result<boolean>>
  /** Verrouille la ligne users de l'enseignant jusqu'à la fin de la transaction en cours (ADR-0094 §4.5). */
  lockTeacher(input: { teacherId: number }): Promise<void>
  primarySchoolIdFor(input: { teacherId: number }): Promise<number | null>
  /** Le principal en premier, puis par date de rattachement. */
  schoolIdsFor(input: { teacherId: number }): Promise<number[]>
  /**
   * ADR-0094 §4.4 : si aucune ligne principale ne reste, marque la plus ancienne. Rend l'établissement principal ;
   * null : plus aucune ligne, ou la plus ancienne a disparu avant d'être marquée.
   */
  promotePrimary(input: { teacherId: number }): Promise<number | null>
  /** Supprime le rattachement à cet établissement, jamais à un autre (ADR-0071). Rend le nombre de lignes supprimées. */
  detachTeacher(input: { teacherId: number; schoolId: number }): Promise<number>
}
