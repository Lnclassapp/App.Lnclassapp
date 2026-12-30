import { strip } from "./ruby-text.ts"
import { V3ProgrammeLevels } from "./v3-programme-levels.ts"

export type AutomaticLoadMode = "lesson" | "exercises" | "create_only"

/**
 * Où le chargement automatique des leçons tourne, par le nom de l'environnement. kind : load (Develop, Staging), skip (production,
 * environnement de PR, nom absent) ou unknown (tout autre nom, gardé dans name). wholeLessons : Develop seul remplace entière chaque leçon v3
 * du dépôt ; createMissing : Staging seul crée les leçons v3 absentes du programme et ne touche pas aux présentes (ADR-0123).
 */
export class AutomaticLoadStage {
  static readonly LOADING: readonly string[] = ["develop", "staging"]
  static readonly SILENT: readonly string[] = ["production"]
  static readonly WHOLE_LESSONS = "develop"
  static readonly CREATE_MISSING = "staging"

  readonly kind: "load" | "skip" | "unknown"
  readonly name: string | null
  readonly wholeLessons: boolean
  readonly createMissing: boolean

  constructor(input: { kind: "load" | "skip" | "unknown"; name: string | null; wholeLessons?: boolean; createMissing?: boolean }) {
    this.kind = input.kind
    this.name = input.name
    this.wholeLessons = input.kind === "load" && (input.wholeLessons ?? false)
    this.createMissing = input.kind === "load" && (input.createMissing ?? false)
  }

  /** Le nom, casse et espaces ignorés. Un environnement de PR ne charge rien (ADR-0108). */
  static for(input: { name: string | null; prEnvironment: boolean }): AutomaticLoadStage {
    const clean = strip(input.name ?? "")
    const key = clean.toLowerCase()
    if (input.prEnvironment || clean === "" || AutomaticLoadStage.SILENT.includes(key))
      return new AutomaticLoadStage({ kind: "skip", name: null })
    if (!AutomaticLoadStage.LOADING.includes(key)) return new AutomaticLoadStage({ kind: "unknown", name: clean })

    return new AutomaticLoadStage({
      kind: "load",
      name: null,
      wholeLessons: key === AutomaticLoadStage.WHOLE_LESSONS,
      createMissing: key === AutomaticLoadStage.CREATE_MISSING,
    })
  }

  get isLoad(): boolean {
    return this.kind === "load"
  }

  get isSkip(): boolean {
    return this.kind === "skip"
  }

  get isUnknown(): boolean {
    return this.kind === "unknown"
  }

  /**
   * Le remplacement d'une leçon du dépôt : lesson (Develop, tout fichier v3 : remplacée entière), exercises (ailleurs, elle porte des sujets
   * de devoir, ADR-0122), create_only (Staging, dossier du programme v3 : créée si absente, intacte sinon) ou null (pas chargée ici).
   */
  modeFor(input: { levelDirectory: string; subjects: boolean }): AutomaticLoadMode | null {
    if (!this.isLoad) return null
    if (this.wholeLessons) return "lesson"
    if (input.subjects) return "exercises"
    // Seul Staging arrive ici : Develop est sorti plus haut, et seuls Develop et Staging chargent.
    return V3ProgrammeLevels.include(input.levelDirectory) ? "create_only" : null
  }
}
