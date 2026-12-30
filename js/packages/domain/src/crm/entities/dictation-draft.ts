import { strip } from "../../shared/natural-key.ts"
import { withoutTags } from "../../shared/plain-text.ts"
import { isOneOf } from "../one-of.ts"
import { Contact } from "./contact.ts"
import { Interaction, type InteractionKind, type InteractionOutcome } from "./interaction.ts"

const KEYS = ["kind", "outcome", "contact_name", "next_step", "note", "follow_up_in_days"] as const
const FOLLOW_UP_DAYS = { min: 1, max: 90 } as const

export type DictationDraftFields = {
  kind: InteractionKind | null
  outcome: InteractionOutcome | null
  contactName: string | null
  nextStep: string | null
  note: string
  followUpInDays: number | null
  /** Faux quand la réponse n'a pas pu être lue : seule la note est remplie, avec le texte brut. */
  structured: boolean
}

type Hash = Readonly<Record<string, unknown>>

const isHash = (value: unknown): value is Hash => typeof value === "object" && value !== null && !Array.isArray(value)
const isTextWithin = (value: unknown, max: number): value is string => typeof value === "string" && [...value].length <= max

/** JSON.parse de Ruby refuse une clé répétée ; celui de JavaScript garde la dernière. */
const repeatsKey = (body: string): boolean => {
  const keys = [...body.matchAll(/"((?:[^"\\]|\\.)*)"([\t\n\r ]*:)?/g)].filter((match) => match[2]).map((match) => match[1])
  return new Set(keys).size < keys.length
}

/** Ruby lit « 3.0 » comme un décimal, hors schéma ; JavaScript n'y verrait que l'entier 3. */
const keepDecimal = (key: string, value: unknown, context?: { source?: string }): unknown =>
  key === "follow_up_in_days" && /[.eE]/.test(context?.source ?? "") ? String(value) : value

const decode = (text: string | null): unknown => {
  const body = strip(text ?? "")
    .replace(/^```(?:json)?[\t-\r ]*/i, "")
    .replace(/(?<![\t-\r ])[\t-\r ]*```$/, "")
  if (repeatsKey(body)) return null
  try {
    return JSON.parse(body, keepDecimal)
  } catch (error) {
    if (error instanceof SyntaxError) return null
    throw error
  }
}

/** Le brouillon de « Noter un échange » tiré de la réponse du modèle, sous un schéma fermé (CA-27). */
export class DictationDraft {
  static readonly KEYS = KEYS
  static readonly FOLLOW_UP_DAYS = FOLLOW_UP_DAYS

  readonly kind: InteractionKind | null
  readonly outcome: InteractionOutcome | null
  readonly contactName: string | null
  readonly nextStep: string | null
  readonly note: string
  readonly followUpInDays: number | null
  readonly structured: boolean

  constructor(fields: DictationDraftFields) {
    this.kind = fields.kind
    this.outcome = fields.outcome
    this.contactName = fields.contactName
    this.nextStep = fields.nextStep
    this.note = fields.note
    this.followUpInDays = fields.followUpInDays
    this.structured = fields.structured
  }

  /** La réponse du modèle → brouillon. Jamais d'exception : une réponse inexploitable retombe sur la transcription. */
  static parse(text: string | null): DictationDraft {
    const hash = decode(text)
    if (!isHash(hash)) return DictationDraft.#transcription(null, text)
    const { transcription = null, note = null } = hash
    return DictationDraft.#fromHash(hash) ?? DictationDraft.#transcription(transcription === false ? note : (transcription ?? note), text)
  }

  /** Le contenu gardé dans la génération (voir toContent) → brouillon. */
  static fromContent(content: string | null): DictationDraft {
    const hash = decode(content)
    if (!isHash(hash)) return DictationDraft.#transcription(null, content)
    const { structured, ...fields } = hash
    if (structured === false) return DictationDraft.#transcription(fields.note, content)
    return DictationDraft.#fromHash(fields) ?? DictationDraft.#transcription(null, content)
  }

  /** Les clés et leur ordre sont ceux de Rails, qui relit ce contenu. */
  toContent(): string {
    return JSON.stringify({
      kind: this.kind,
      outcome: this.outcome,
      contact_name: this.contactName,
      next_step: this.nextStep,
      note: this.note,
      follow_up_in_days: this.followUpInDays,
      structured: this.structured,
    })
  }

  /** Schéma fermé : clés connues, valeurs des listes du formulaire, longueurs du formulaire. */
  static #fromHash(hash: Hash): DictationDraft | null {
    if (!Object.keys(hash).every((key) => isOneOf(KEYS, key))) return null
    const { kind, outcome, note, contact_name: contactName = null, next_step: nextStep = null, follow_up_in_days: days = null } = hash
    if (!isOneOf(Interaction.KINDS, kind) || !isOneOf(Interaction.OUTCOMES, outcome)) return null
    if (!isTextWithin(note, Interaction.NOTE_MAX)) return null
    if (contactName !== null && !isTextWithin(contactName, Contact.NAME_MAX)) return null
    if (nextStep !== null && !isTextWithin(nextStep, Interaction.NEXT_STEP_MAX)) return null
    if (days !== null && !(typeof days === "number" && days >= FOLLOW_UP_DAYS.min && days <= FOLLOW_UP_DAYS.max)) return null

    return new DictationDraft({ kind, outcome, contactName, nextStep, note, followUpInDays: days, structured: true })
  }

  /** Le texte brut (ou le champ de texte d'une réponse hors schéma), sans balise ni caractère de contrôle, coupé à la longueur de la note. */
  static #transcription(preferred: unknown, raw: string | null): DictationDraft {
    const text = strip(withoutTags(typeof preferred === "string" ? preferred : (raw ?? ""), "").replace(/(?![\n\t])\p{Cc}/gu, ""))
    return new DictationDraft({
      kind: null,
      outcome: null,
      contactName: null,
      nextStep: null,
      note: [...text].slice(0, Interaction.NOTE_MAX).join(""),
      followUpInDays: null,
      structured: false,
    })
  }
}
