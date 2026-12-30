import type { Actor } from "../../identity/entities/actor.ts"
import { NaturalKey } from "../../shared/natural-key.ts"
import { type Failure, failure, type Result, success } from "../../shared/result.ts"
import { Essential } from "../entities/essential.ts"
import { NotionSheet } from "../entities/notion-sheet.ts"
import { charLength, type Hash, isHash, squish, strip, toArray } from "../entities/ruby-text.ts"
import type { EssentialRepositoryPort } from "../ports/essential-repository-port.ts"
import { authorize, type JournaledAction } from "./team-action.ts"

/** Le texte saisi : nom, « À retenir », étapes de la méthode, énoncé et étapes de l'exemple, piège. Les étapes gardent leur nombre. */
export type NotionText = {
  readonly name: string | null
  readonly remember: string | null
  readonly methodSteps: readonly string[]
  readonly exampleStatement: string | null
  readonly exampleSteps: readonly string[]
  readonly pitfall: string | null
}
type FieldErrors = Record<string, string[]>

/** Chemins d'un champ de la modale ; une erreur ailleurs (étapes hors bornes dès l'import) se lit en tête : réimporter. */
const FIELD_PATH = /^(?:remember|pitfall|example\.statement|method\[\d+\]|example\.steps\[\d+\])$/

/** L'équipe corrige à l'écran le texte d'une notion, quel que soit son statut ; la structure reste à l'import ; geste au journal (ADR-0113). */
export class CorrectNotionText {
  readonly #deps: JournaledAction & { essentials: EssentialRepositoryPort }

  constructor(deps: JournaledAction & { essentials: EssentialRepositoryPort }) {
    this.#deps = deps
  }

  /**
   * → la fiche relue | forbidden | not_found | invalid (base: structure_changed, no_sheet, reimport ou write_failed ; name: blank, too_long
   * ou taken ; <chemin du bloc>: blank ou too_long)
   */
  async call(input: { actor: Actor | null; slug: string; text: NotionText }): Promise<Result<Essential | null>> {
    const { essentials, transaction, policy } = this.#deps
    const allowed = authorize(policy, input.actor)
    if (!allowed.ok) return allowed

    const essential = await essentials.findBySlug({ slug: input.slug })
    if (essential === null) return failure("not_found")

    const written = await transaction.attemptWithCause(() => this.#correct(allowed.value, essential, input.text))
    if (written.ok) return written.value
    // Deux renommages simultanés vers le même nom : l'index unique tranche ; le perdant lit « nom déjà pris ».
    return written.errors.cause?.[0] === "collision" ? invalid({ name: ["taken"] }) : invalid({ base: ["write_failed"] })
  }

  /** Verrou puis lecture : la fiche comparée est celle qui sera écrite. */
  async #correct(actor: Actor, essential: Essential, text: NotionText): Promise<Result<Essential | null>> {
    const { essentials, auditLog, clock } = this.#deps
    const { id, slug } = essential
    await essentials.lock({ id })
    const raw = await essentials.sheetOf({ id })
    if (Object.keys(raw).length === 0) return invalid({ base: ["no_sheet"] })
    if (!hasSameStructure(raw, text)) return invalid({ base: ["structure_changed"] })

    const sheet = merged(raw, text)
    const name = squish(text.name ?? "")
    const errors = { ...(await this.#nameErrors(essential, name)), ...sheetErrors(sheet) }
    if (Object.keys(errors).length > 0) return invalid(errors)

    const at = clock.now()
    await essentials.correctText({ id, name, sheet, at })
    await auditLog.record({
      action: "content.corrected",
      actorId: actor.userId,
      at,
      subjectType: "Essential",
      subjectId: id,
      metadata: { slug },
    })
    return success(await essentials.findBySlug({ slug }))
  }

  async #nameErrors({ id, courseId }: Essential, name: string): Promise<FieldErrors> {
    if (name === "") return { name: ["blank"] }
    if (charLength(name) > Essential.NAME_MAX) return { name: ["too_long"] }

    const owner = courseId === null ? undefined : (await this.#deps.essentials.idsByName({ courseId })).get(NaturalKey.normalize(name))
    return owner !== undefined && owner !== id ? { name: ["taken"] } : {}
  }
}

const exampleOf = (raw: Hash): Hash => (isHash(raw.example) ? raw.example : {})

const hasSameStructure = (raw: Hash, text: NotionText): boolean =>
  text.methodSteps.length === toArray(raw.method).length && text.exampleSteps.length === toArray(exampleOf(raw).steps).length

/** Les seules clés du texte sont remplacées : entraînement, figure et toute autre clé de l'import restent. */
const merged = (raw: Hash, text: NotionText): Hash => ({
  ...raw,
  remember: strip(text.remember ?? ""),
  method: text.methodSteps.map(strip),
  example: { ...exampleOf(raw), statement: strip(text.exampleStatement ?? ""), steps: text.exampleSteps.map(strip) },
  pitfall: strip(text.pitfall ?? ""),
})

function sheetErrors(sheet: Hash): FieldErrors {
  const errors: FieldErrors = {}
  for (const [path, reason] of NotionSheet.errorsFor(sheet)) {
    const [key, code] = FIELD_PATH.test(path) ? [path, reason] : ["base", "reimport"]
    const codes = errors[key] ?? []
    errors[key] = codes.includes(code) ? codes : [...codes, code]
  }
  return errors
}

const invalid = (errors: FieldErrors): Failure => failure("invalid", errors)
