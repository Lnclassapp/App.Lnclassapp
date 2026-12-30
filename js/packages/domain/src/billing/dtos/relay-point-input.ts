import { Validated } from "../../identity/validation.ts"
import { squish } from "../../shared/natural-key.ts"

type IdEntry = string | number

export type RelayPointInputFields = {
  name?: string | null | undefined
  location?: string | null | undefined
  phone?: string | null | undefined
  active?: boolean | string | number | null | undefined
  schoolIds?: IdEntry | readonly (IdEntry | null)[] | null | undefined
}

const PHONE = /^(\d\d ){4}\d\d$/
const FALSE_VALUES: readonly unknown[] = [false, 0, "0", "f", "F", "false", "FALSE", "off", "OFF", "", null]

const squished = (text: string | null | undefined): string | null => squish(text ?? "") || null

/** Cases cochées : le champ caché envoie "" ; chaque identifiant est un entier positif, une fois. */
const positiveIds = (entry: RelayPointInputFields["schoolIds"]): number[] => {
  const entries = Array.isArray(entry) ? entry : [entry]
  const ids = entries.map((id) => /^[\t-\r ]*\+?([1-9]\d*(?:_\d+)*)[\t-\r ]*$/.exec(String(id ?? ""))?.[1]?.replaceAll("_", ""))
  return [...new Set(ids.filter((id) => id !== undefined).map(Number))]
}

/** « 0700000000 » ou « 07.00.00.00.00 » deviennent « 07 00 00 00 00 » ; un numéro qui n'a pas dix chiffres reste tel que saisi. */
const phoneInPairs = (entry: string | null | undefined): string | null => {
  const raw = squish(entry ?? "")
  const digits = raw.replace(/[^0-9]/g, "")
  if (digits.length !== RelayPointInput.PHONE_DIGITS || !/^[\d .-]+$/.test(raw)) return raw || null
  return digits.replace(/..(?=.)/g, "$& ")
}

/** Un point relais saisi à l'écran. */
export class RelayPointInput extends Validated {
  static readonly modelKey = "dtos/billing/relay_point_input"
  static readonly NAME_MAX = 80
  static readonly LOCATION_MAX = 120
  static readonly PHONE_DIGITS = 10

  readonly name: string | null
  readonly location: string | null
  readonly phone: string | null
  readonly active: boolean
  readonly schoolIds: readonly number[]

  constructor(input: RelayPointInputFields = {}) {
    super()
    this.name = squished(input.name)
    this.location = squished(input.location)
    this.phone = phoneInPairs(input.phone)
    this.active = input.active === undefined || !FALSE_VALUES.includes(input.active)
    this.schoolIds = positiveIds(input.schoolIds)
  }

  protected validate(): void {
    this.#requireText("name", this.name, RelayPointInput.NAME_MAX)
    this.#requireText("location", this.location, RelayPointInput.LOCATION_MAX)
    this.requireFormat("phone", this.phone, (phone) => PHONE.test(phone))
  }

  #requireText(attribute: string, value: string | null, maximum: number): void {
    this.requirePresence(attribute, value)
    if (value !== null && [...value].length > maximum) this.errors.add(attribute, { code: "too_long", count: maximum })
  }
}
