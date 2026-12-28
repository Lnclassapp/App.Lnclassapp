import { failure, type Result, success } from "../../shared/result.ts"
import type { NumberEntryInput } from "../dtos/number-entry-input.ts"
import type { User } from "../entities/user.ts"
import { Authenticate, type AuthenticateDependencies } from "./authenticate.ts"
import { present } from "./present.ts"

/** known, new_number et confirmed ne portent que le numéro ; signed_in porte aussi le compte et le jeton de session. */
export type EntryOutcome = "known" | "new_number" | "signed_in" | "confirmed"
export type Entered = {
  readonly outcome: EntryOutcome
  readonly contact: string
  readonly user: User | null
  readonly token: string | null
}

/** Entrée par le numéro, puis le code : un numéro inscrit se connecte, un numéro nouveau continue vers l'inscription. */
export class EnterByNumber {
  /** ADR-0141 : sur un numéro inscrit, le refus nomme le code, pas le couple. */
  static readonly WRONG_PIN = { pin: ["wrong_pin"] }

  readonly #deps: AuthenticateDependencies
  readonly #authenticate: Authenticate

  constructor(deps: AuthenticateDependencies) {
    this.#deps = deps
    this.#authenticate = new Authenticate(deps)
  }

  /**
   * creates : false à /login, qui ne crée pas de compte. → invalid (formulaire, code faux { pin: ["wrong_pin"] }) | locked
   * | conflict (coque Android d'un autre rôle, comme Authenticate). Rien n'est rendu du compte avant le code juste : ni nom,
   * ni rôle. Un numéro inscrit passe toujours par Authenticate : jamais de second compte sur un numéro.
   */
  async call({ dto, creates = true }: { dto: NumberEntryInput; creates?: boolean }): Promise<Result<Entered>> {
    if (!dto.isValid) return failure("invalid", dto.errors.toRecord())

    const contact = present(dto.contact)
    const known = (await this.#deps.users.findByContact({ contact })) !== null
    if (dto.isLookup) return entered(known ? "known" : "new_number", contact)
    if (known) return this.#signIn(dto, contact)

    return entered(creates ? "confirmed" : "new_number", contact)
  }

  async #signIn(dto: NumberEntryInput, contact: string): Promise<Result<Entered>> {
    const result = await this.#authenticate.call({ dto })
    if (result.ok) return success({ outcome: "signed_in", contact, user: result.value.user, token: result.value.token })
    return result.errors === Authenticate.INVALID ? failure("invalid", EnterByNumber.WRONG_PIN) : result
  }
}

const entered = (outcome: EntryOutcome, contact: string): Result<Entered> => success({ outcome, contact, user: null, token: null })
