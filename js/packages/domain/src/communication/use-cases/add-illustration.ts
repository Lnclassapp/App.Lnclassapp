import type { Actor } from "../../identity/entities/actor.ts"
import { type Failure, failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { IllustrationInput } from "../dtos/illustration-input.ts"
import { Illustration } from "../entities/illustration.ts"
import type { ManageIllustrationsPolicy } from "../policies/manage-illustrations-policy.ts"
import type { Drawing, DrawingReaderPort } from "../ports/drawing-reader-port.ts"
import type { IllustrationRepositoryPort } from "../ports/illustration-repository-port.ts"
import { present } from "./present.ts"

type Dependencies = {
  illustrations: IllustrationRepositoryPort
  drawings: DrawingReaderPort
  transaction: TransactionPort
  policy: ManageIllustrationsPolicy
}

/** L'équipe ajoute un dessin SVG à la bibliothèque d'illustrations d'annonce, gardé en formes reconstruites seulement. */
export class AddIllustration {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Refus : forbidden, invalid (name, file). */
  async call({ actor, dto }: { actor: Actor | null; dto: IllustrationInput }): Promise<Result<Illustration>> {
    const { illustrations, transaction, policy } = this.#deps
    const allowed = policy.call({ actor })
    if (!allowed.ok) return allowed
    // Une lecture rapide, sans verrou : le dessin d'une bibliothèque déjà pleine n'est pas lu.
    if (await this.#isFull()) return this.#full(dto)

    const drawing = await this.#read(dto)
    if (drawing === null || !dto.errors.empty) return failure("invalid", dto.errors.toRecord())

    const illustration = new Illustration({ name: dto.name, ...drawing, createdById: present(actor).userId })
    // Le plafond tient en concurrence : la bibliothèque est verrouillée, puis recomptée, dans la transaction de l'écriture.
    return transaction.call(async () => {
      await illustrations.lockLibrary()
      if (await this.#isFull()) return this.#full(dto)

      return success(await illustrations.create({ illustration }))
    })
  }

  async #isFull(): Promise<boolean> {
    return (await this.#deps.illustrations.available()).length >= Illustration.LIBRARY_CAP
  }

  #full(dto: IllustrationInput): Failure {
    dto.errors.add("file", { code: "library_full", count: Illustration.LIBRARY_CAP })
    return failure("invalid", dto.errors.toRecord())
  }

  /**
   * Le dessin n'est lu que si le fichier a passé le poids ; la raison d'un refus rejoint les erreurs de la saisie, pour que le
   * nom et le fichier se corrigent ensemble. Seul ce que la lecture rend est écrit, jamais le fichier envoyé (ADR-0081 §4.3).
   */
  async #read(dto: IllustrationInput) {
    dto.isValid("add")
    if (dto.errors.has("file")) return null

    const drawing = await this.#deps.drawings.read({ bytes: dto.bytes })
    if (drawing.ok) return this.#checked(dto, drawing.value)

    for (const reason of drawing.errors.file ?? []) dto.errors.add("file", reason)
    return null
  }

  /** Défense en profondeur : la viewBox et chaque forme sont revérifiées ; s'il ne reste aucune forme, le dessin est vide. */
  #checked(dto: IllustrationInput, drawing: Drawing) {
    const viewBox = drawing.viewBox ?? ""
    const shapes = (drawing.shapes ?? []).filter((shape) => Illustration.isValidShape(shape, { depth: 1 }))
    if (Illustration.VIEW_BOX.test(viewBox) && shapes.length > 0) return { viewBox, shapes }

    dto.errors.add("file", "empty")
    return null
  }
}
