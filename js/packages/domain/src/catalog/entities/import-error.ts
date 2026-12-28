const BLOCKING = [
  "json_invalid",
  "format_mismatch",
  "version_unsupported",
  "format_retired",
  "unknown_target",
  "too_many_roots",
  "too_large",
] as const
const ELEMENT = [
  "schema",
  "blank",
  "too_long",
  "unknown_level",
  "unknown_series",
  "unknown_material",
  "unknown_drena",
  "series_not_allowed",
  "invalid_value",
  "question_structure",
  "write_failed",
  "national_code_taken",
  "taken",
  "no_latin_character",
  "duplicate_in_files",
  "forbidden",
  "not_enqueued",
  "essential_exercise_count",
  "lesson_exercise_count",
  "essential_not_in_lesson",
  "essential_missing_from_file",
  "essential_name_ambiguous",
  "lesson_already_published",
  "too_few_questions",
  "example_steps_mismatch",
  "figure_invalid",
  "figure_missing",
  "invalid_count",
  "too_short",
  "subject_exercise_with_notion",
  "too_many_subjects",
  "too_many_subject_exercises",
  "unknown_environment",
  "notion_not_found",
] as const
const CODES = [...BLOCKING, ...ELEMENT] as const

export type ImportErrorCode = (typeof CODES)[number]
export type ImportErrorParams = Readonly<Record<string, unknown>>

const isCode = (code: string): code is ImportErrorCode => (CODES as readonly string[]).includes(code)

/**
 * Une erreur d'import localisée. path : notation JSON (« schools[412].type », « $ » pour le fichier) ; params : valeurs pour le message ;
 * file : nom d'affichage du fichier dans un envoi de plusieurs fichiers, null sinon (ADR-0068).
 */
export class ImportError {
  static readonly BLOCKING: readonly ImportErrorCode[] = BLOCKING
  static readonly ELEMENT: readonly ImportErrorCode[] = ELEMENT
  static readonly CODES: readonly ImportErrorCode[] = CODES

  readonly path: string
  readonly code: ImportErrorCode
  readonly params: ImportErrorParams
  readonly file: string | null

  constructor(input: { path: string; code: string; params?: ImportErrorParams; file?: string | null }) {
    if (!isCode(input.code)) throw new RangeError(`motif d'import inconnu : ${JSON.stringify(input.code)}`)
    this.path = input.path
    this.code = input.code
    this.params = input.params ?? {}
    this.file = input.file ?? null
  }

  with(changes: { path?: string; file?: string | null }): ImportError {
    return new ImportError({ path: this.path, code: this.code, params: this.params, file: this.file, ...changes })
  }

  /** Le fichier n'est écrit que s'il est connu : un rapport d'un seul fichier garde la forme d'avant. */
  toH(): { path: string; code: ImportErrorCode; params: ImportErrorParams; file?: string } {
    const { path, code, params, file } = this
    return file === null ? { path, code, params } : { path, code, params, file }
  }

  /** Une erreur bloquante rejette tout le fichier, sans aucune écriture. */
  get isBlocking(): boolean {
    return ImportError.BLOCKING.includes(this.code)
  }
}
