import type { SchoolSelection } from "../../school/dtos/school-selection.ts"
import type { RegenerationCandidate } from "../../school/entities/regeneration-candidate.ts"
import type { Result } from "../../shared/result.ts"
import type { Classroom } from "../entities/classroom.ts"

/** ADR-0098 : la classe telle que lue sous le verrou avant l'écriture, puis telle qu'écrite. */
export interface SettingsChange {
  readonly before: Classroom
  readonly after: Classroom
}

/** ADR-0109 §4.3 : le lien et le code d'une classe, tirés ensemble. */
export interface LinkAndCode {
  readonly linkToken: string
  readonly joinCode: string
}

export interface GeneratedClassroomRow {
  readonly publicId: string
  readonly schoolId: number
  readonly schoolYear: string
  readonly name: string
  readonly levelId: number
  readonly seriesId: number | null
}

export interface ClassroomRepositoryPort {
  /** Avec teacherIds et activeStudentsCount. */
  findByPublicId(input: { publicId: string }): Promise<Classroom | null>
  /** Verrou (SELECT … FOR UPDATE), à appeler dans une transaction (ADR-0085 §4.3). */
  lockByPublicId(input: { publicId: string }): Promise<Classroom | null>
  /** Même verrou, la classe du lien /c/<jeton> ; null pour un jeton inconnu ou remplacé (ADR-0085 §4.1). */
  lockByLinkToken(input: { token: string }): Promise<Classroom | null>
  /** `code` déjà normalisé, mal formé : null. Sans verrou ; une classe archivée est rendue, c'est l'appelant qui la refuse (ADR-0109 §4). */
  findByJoinCode(input: { code: string }): Promise<Classroom | null>
  /**
   * Dans la transaction de l'appelant, sous son verrou : un nouveau jeton ET un nouveau code libre (JoinCode.generateFree, 5 essais),
   * link_token_rotated_at daté ; l'ancien lien et l'ancien code sont invalides aussitôt (ADR-0109 §4.3).
   */
  regenerateLinkAndCode(input: { id: number }): Promise<LinkAndCode>
  /** Un nouveau jeton seul, link_token_rotated_at daté (ADR-0085 §4.1, ADR-0096). Rend le jeton. */
  rotateLinkToken(input: { id: number }): Promise<string>
  /** ADR-0096 §4.4 : classes actives des établissements de la sélection, de schoolYear (null : toutes les années), créées avant `createdBefore`. */
  countForLinkRegeneration(input: { selection: SchoolSelection; schoolYear: string | null; createdBefore: Date }): Promise<number>
  /** Les mêmes, id > afterId, par id croissant, `limit` au plus ; label = « établissement · classe » ; jamais le jeton. */
  linkRegenerationBatch(input: {
    selection: SchoolSelection
    schoolYear: string | null
    createdBefore: Date
    afterId: number
    limit: number
  }): Promise<readonly RegenerationCandidate[]>
  /**
   * Un seul UPDATE : nouveau jeton et link_token_rotated_at = at, pour les classes actives dont le lien n'a pas changé depuis
   * `unchangedSince`. Un jeton pris lève l'erreur d'unicité (TransactionPort.attempt). Rend les ids écrits.
   */
  rotateLinkTokens(input: { ids: readonly number[]; at: Date; unchangedSince: Date }): Promise<readonly number[]>
  /** Nom pris : conflict { name: ["taken"] }. */
  create(input: { classroom: Classroom }): Promise<Result<Classroom>>
  /** publicId déjà tiré par le domaine ; un nom pris lève (le rejeu est l'affaire du moteur). Rend le nombre de classes créées. */
  insertGenerated(input: { rows: readonly GeneratedClassroomRow[]; at: Date }): Promise<number>
  /** Noms déjà pris dans l'école pour l'année, archivées comprises. */
  namesIn(input: { schoolId: number; schoolYear: string }): Promise<ReadonlySet<string>>
  /** Noms des classes ACTIVES d'un couple niveau/série (null : sans série) : l'archivée n'est jamais la « dernière » que retire « − » (ADR-0088). */
  namesInLevel(input: { schoolId: number; schoolYear: string; levelId: number; seriesId: number | null }): Promise<readonly string[]>
  /**
   * ADR-0059 : dans la transaction de l'appelant, verrouille la classe puis la supprime si elle n'a jamais eu d'adhésion (même terminée),
   * d'enseignant ni d'assignation (même archivée). not_found, ou conflict { base: ["has_students" | "has_teachers" | "has_assignments"] }.
   */
  deleteIfUnused(input: { id: number }): Promise<Result>
  /** ADR-0088 : adhésions, enseignants et assignations ne bougent pas. not_found, ou conflict { base: ["already_archived"] }. */
  archive(input: { id: number; at: Date }): Promise<Result<Classroom>>
  /** L'inverse, la date d'archivage est effacée. not_found, ou conflict { base: ["not_archived"] }. */
  restore(input: { id: number; at: Date }): Promise<Result<Classroom>>
  /**
   * ADR-0098 : dans la transaction de l'appelant, verrouille la classe, compte l'effectif présent sous ce verrou, puis écrit le nom et le
   * plafond. not_found, ou conflict { base: ["archived"] } | { max_students: [{ code: "below_headcount", count }] } (l'effectif, à part en
   * Ruby sous `headcount`) | { suffix: ["taken"] }.
   */
  updateSettings(input: { id: number; name: string; maxStudents: number }): Promise<Result<SettingsChange>>
  /** ADR-0088 : archive les classes ACTIVES d'un niveau (toutes séries) d'un établissement pour l'année ; rend leur nombre. */
  archiveLevel(input: { schoolId: number; schoolYear: string; levelId: number; at: Date }): Promise<number>
}
