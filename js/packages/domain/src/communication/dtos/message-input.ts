import { type ErrorEntry, Errors } from "../../shared/errors.ts"
import { ImageHeader } from "../../shared/image-header.ts"
import { charLength, isBlank, squish, strip } from "../../shared/natural-key.ts"
import { AudioDuration } from "../entities/audio-duration.ts"
import { AudioHeader } from "../entities/audio-header.ts"
import { Message, type MessageStatus } from "../entities/message.ts"
import type { UploadedFile } from "./illustration-input.ts"

type Kind = "image" | "audio"
/** Une case de formulaire. */
type Flag = string | boolean | null

/** Une pièce jointe vérifiée, telle que AttachmentStorePort.attach la reçoit. */
export type Upload = { readonly io: Uint8Array; readonly contentType: string; readonly filename: string }

type Fields = {
  scope?: string | null
  schoolPublicId?: string | null
  audience?: string | null
  /** Une clé de base, ou le publicId d'un dessin de l'équipe. */
  illustration?: string | null
  image?: UploadedFile | null
  audio?: UploadedFile | null
  removeImage?: Flag
  removeAudio?: Flag
  /** Valeur d'un champ datetime-local ; vide : dès l'envoi. Aucune date de fin, elle est calculée. */
  publishedAt?: string | null
  /** "draft" (brouillon) ou "publish". */
  commit?: string | null
  pushRequested?: Flag
  title?: string | null
  body?: string | null
  classroomPublicIds?: string | readonly (string | null)[] | null
  theme?: string | null
}

const MEGABYTE = 1024 * 1024
/**
 * Par fichier : poids maximal, lecteur du format dans les premiers octets, puis type et nom par format (ADR-0045 §4). Le nom
 * envoyé n'est jamais gardé : il est choisi ici, d'après le contenu.
 */
const FILES: Readonly<
  Record<
    Kind,
    { megabytes: number; formatOf(bytes: Uint8Array): string | null; formats: Readonly<Record<string, readonly [string, string]>> }
  >
> = {
  image: {
    megabytes: 2,
    formatOf: ImageHeader.formatOf,
    formats: { png: ["image/png", "image.png"], jpeg: ["image/jpeg", "image.jpg"], webp: ["image/webp", "image.webp"] },
  },
  audio: {
    megabytes: Message.AUDIO_MAX_MEGABYTES,
    formatOf: AudioHeader.formatOf,
    formats: { mpeg: ["audio/mpeg", "audio.mp3"], mp4: ["audio/mp4", "audio.m4a"] },
  },
}
const KINDS: readonly Kind[] = ["image", "audio"]
/** Un MP3 de téléphone peut commencer par du remplissage : le format se cherche dans les 4096 premiers octets. */
const HEADER_BYTES = 4096
/** Une année de plus de 4 chiffres dépasse ce que la base garde : la date est illisible. */
const LAST_YEAR = 9999
/** La forme d'un publicId : la valeur d'une illustration de l'équipe. */
const LIBRARY_ID = /^[0-9A-Za-z]{14}$/
/** ActiveModel::Type::Boolean : le vide n'est ni vrai ni faux, tout le reste hors de cette liste est vrai. */
const NOT_TRUE: readonly unknown[] = [null, undefined, "", false, "0", "f", "F", "false", "FALSE", "off", "OFF"]
const isChecked = (flag: Flag): boolean => !NOT_TRUE.includes(flag)

/** La saisie d'une annonce : titre, texte, destinataires, thème, illustration, image et audio lus dans leurs octets, parution. */
export class MessageInput {
  static readonly modelKey = "dtos/communication/message_input"

  errors = new Errors()
  readonly scope: string | null
  readonly schoolPublicId: string | null
  readonly audience: string | null
  readonly illustration: string | null
  readonly image: UploadedFile | null
  readonly audio: UploadedFile | null
  readonly publishedAt: string | null
  readonly commit: string | null
  readonly title: string
  /** Un saut de ligne compte un caractère, comme maxlength le compte dans le navigateur (qui envoie \r\n). */
  readonly body: string
  /** Le champ caché vide du groupe de cases retiré, chaque classe une fois. */
  readonly classroomPublicIds: readonly string[]
  /** Sans thème envoyé, « Ciel » ; un thème envoyé hors de la liste est refusé. */
  readonly theme: string
  readonly isPushRequested: boolean
  readonly #removed: Readonly<Record<Kind, boolean>>
  /** La date demandée : null si le champ est vide, "invalid" si elle est illisible. */
  readonly #requested: Date | null | "invalid"
  readonly #formats = new Map<Kind, string | null>()
  #now = new Date(0)
  #liveSince: Date | null = null
  #liveUntil: Date | null = null
  #imageBytes: Uint8Array | undefined
  #imageData: Uint8Array | undefined

  constructor(fields: Fields = {}) {
    this.scope = fields.scope ?? null
    this.schoolPublicId = fields.schoolPublicId ?? null
    this.audience = fields.audience ?? null
    this.illustration = fields.illustration ?? null
    this.image = fields.image ?? null
    this.audio = fields.audio ?? null
    this.publishedAt = fields.publishedAt ?? null
    this.commit = fields.commit ?? null
    this.title = squish(fields.title ?? "")
    this.body = strip((fields.body ?? "").replaceAll("\r\n", "\n"))
    this.classroomPublicIds = [...new Set([fields.classroomPublicIds ?? []].flat())].filter(
      (id): id is string => id !== null && !isBlank(id),
    )
    this.theme = fields.theme ?? Message.DEFAULT_THEME
    this.isPushRequested = isChecked(fields.pushRequested ?? null)
    this.#removed = { image: isChecked(fields.removeImage ?? null), audio: isChecked(fields.removeAudio ?? null) }
    this.#requested = readTime(this.publishedAt)
  }

  /**
   * Le formulaire d'une nouvelle annonce : la première illustration, « Ciel » ; l'équipe venue de la fiche d'un établissement le
   * vise d'abord.
   */
  static blank({ schoolPublicId = null }: { schoolPublicId?: string | null } = {}): MessageInput {
    return new MessageInput({
      illustration: Message.ILLUSTRATIONS[0] ?? null,
      theme: Message.DEFAULT_THEME,
      scope: schoolPublicId === null ? null : "school",
      schoolPublicId,
    })
  }

  /**
   * Le formulaire d'une annonce existante, dans les formats des champs. Les publicId viennent de la lecture ; celui d'un dessin de
   * l'équipe devient la valeur de l'illustration.
   */
  static for(
    message: Message,
    {
      schoolPublicId,
      classroomPublicIds,
      illustrationPublicId,
    }: { schoolPublicId: string | null; classroomPublicIds: readonly string[]; illustrationPublicId: string | null },
  ): MessageInput {
    return new MessageInput({
      title: message.title,
      body: message.body,
      scope: message.schoolId === null ? "national" : "school",
      schoolPublicId,
      audience: message.audience,
      classroomPublicIds,
      theme: message.theme,
      pushRequested: message.pushRequested,
      illustration: illustrationPublicId ?? message.illustration,
      // Le format d'un champ datetime-local ; Abidjan est à l'heure UTC.
      publishedAt: message.publishedAt?.toISOString().slice(0, 16) ?? null,
    })
  }

  /** La clé d'une illustration de base, ou null : la valeur désigne alors un dessin de l'équipe. */
  get baseIllustration(): string | null {
    return this.illustration !== null && Message.ILLUSTRATIONS.includes(this.illustration) ? this.illustration : null
  }

  /** Vrai si la valeur a la forme du publicId d'un dessin de l'équipe ; le use case vérifie qu'il est offert. */
  get isLibraryIllustration(): boolean {
    return this.baseIllustration === null && LIBRARY_ID.test(this.illustration ?? "")
  }

  isRemoved(kind: Kind): boolean {
    return this.#removed[kind]
  }

  /**
   * Valide la saisie à l'heure now. liveSince, liveUntil : les dates de publication et de fin d'une annonce déjà publiée, qu'une
   * modification garde ; la date demandée et le brouillon sont alors ignorés.
   */
  isValidAt({ now, liveSince = null, liveUntil = null }: { now: Date; liveSince?: Date | null; liveUntil?: Date | null }): boolean {
    this.#now = now
    this.#liveSince = liveSince
    this.#liveUntil = liveUntil
    this.errors = new Errors()
    this.#requireText("title", this.title, Message.TITLE_MAX)
    this.#requireText("body", this.body, Message.BODY_MAX)
    if (!Message.THEMES.includes(this.theme)) this.errors.add("theme", "inclusion")
    // Dix mots au plus : la carte n'en montre pas davantage. String#split de Ruby ne coupe qu'aux espaces ASCII.
    const words = this.body.split(/[\t-\r ]+/).filter((word) => word !== "")
    if (words.length > Message.BODY_WORDS_MAX) this.errors.add("body", { code: "too_many_words", count: Message.BODY_WORDS_MAX })
    if (this.baseIllustration === null && !this.isLibraryIllustration) this.errors.add("illustration", "inclusion")
    for (const kind of KINDS) this.#refuse(kind, this.#fileError(kind))
    if (!this.errors.has("image")) this.#refuse("image", this.#imageError())
    if (!this.errors.has("audio")) this.#refuse("audio", this.#audioError())
    this.#refuse("published_at", this.#dateError())
    return this.errors.empty
  }

  // Ce qui suit se lit après isValidAt.
  get isDraft(): boolean {
    return this.#liveSince === null && this.commit === "draft"
  }

  get status(): Extract<MessageStatus, "draft" | "scheduled" | "published"> {
    if (this.isDraft) return "draft"
    return this.#isScheduled ? "scheduled" : "published"
  }

  /** La date à écrire : celle de l'annonce déjà publiée, la date demandée (brouillon, programmée), ou maintenant. */
  get publicationTime(): Date | null {
    if (this.#liveSince !== null) return this.#liveSince
    return this.isDraft || this.#isScheduled ? this.#requestedTime : this.#now
  }

  /** La parution + 30 jours, sans rien à choisir ; une annonce déjà publiée garde sa fin ; un brouillon n'en a pas. */
  get endsAt(): Date | null {
    if (this.#liveSince !== null) return this.#liveUntil
    const from = this.isDraft ? null : this.publicationTime
    return from && new Date(from.getTime() + Message.DURATION)
  }

  /** Après une validation réussie : l'audio tel quel, l'image sans ses métadonnées. */
  upload(kind: Kind): Upload | null {
    const file = this[kind]
    if (file === null) return null

    const [contentType, filename] = FILES[kind].formats[this.#formatOf(kind, file) ?? ""] ?? []
    if (!contentType || !filename) throw new Error(`${kind} : format refusé`)
    return { io: kind === "image" ? this.#cleanImage(file) : file.read(), contentType, filename }
  }

  get #isScheduled(): boolean {
    const time = this.#requestedTime
    return time !== null && time > this.#now
  }

  get #requestedTime(): Date | null {
    return this.#liveSince !== null || this.#requested === "invalid" ? null : this.#requested
  }

  #refuse(attribute: string, error: ErrorEntry | null): void {
    if (error !== null) this.errors.add(attribute, error)
  }

  #requireText(attribute: string, value: string, count: number): void {
    if (isBlank(value)) this.errors.add(attribute, "blank")
    if (charLength(value) > count) this.errors.add(attribute, { code: "too_long", count })
  }

  /** Le poids est vérifié avant toute lecture : un fichier trop lourd n'est jamais lu. */
  #fileError(kind: Kind): ErrorEntry | null {
    const file = this[kind]
    if (file === null) return null
    const { megabytes } = FILES[kind]
    if (file.size > megabytes * MEGABYTE) return { code: "too_large", count: megabytes }
    return this.#formatOf(kind, file) === null ? "unsupported" : null
  }

  /**
   * Comme l'image d'un article : gardée sans Exif, GPS ni XMP, et relue sans métadonnées ; ses côtés sont bornés, l'accueil élève
   * la décode sur un téléphone modeste.
   */
  #imageError(): ErrorEntry | null {
    if (this.image === null) return null
    const facts = ImageHeader.read(this.#wholeImage(this.image))
    const clean = ImageHeader.read(this.#cleanImage(this.image))
    if (facts === null || clean?.metadata !== false) return "unsupported"

    return Math.max(facts.width, facts.height) > Message.IMAGE_MAX_SIDE ? { code: "too_wide", count: Message.IMAGE_MAX_SIDE } : null
  }

  /**
   * La durée se mesure dans les octets, jamais dans ce que le fichier déclare ; une durée qui ne se lit pas est refusée comme une
   * durée trop longue.
   */
  #audioError(): ErrorEntry | null {
    if (this.audio === null) return null
    const format = this.#formatOf("audio", this.audio)
    const seconds = format === "mpeg" || format === "mp4" ? AudioDuration.secondsOf(this.audio.read(), { format }) : null
    if (seconds === null) return "unreadable"
    if (seconds <= Message.AUDIO_MAX_SECONDS + Message.AUDIO_SLACK_SECONDS) return null

    return { code: "too_long", duration: oneDecimal(seconds).replace(".", ","), count: Message.AUDIO_MAX_SECONDS }
  }

  /** Une date illisible est refusée sous son champ ; un brouillon n'est pas confronté à l'horloge. */
  #dateError(): ErrorEntry | null {
    if (this.#liveSince !== null) return null
    if (this.#requested === "invalid") return "invalid"
    const minute = Math.floor(this.#now.getTime() / 60_000) * 60_000
    return !this.isDraft && this.#requested !== null && this.#requested.getTime() < minute ? "past" : null
  }

  #wholeImage(image: UploadedFile): Uint8Array {
    this.#imageBytes ??= image.read()
    return this.#imageBytes
  }

  #cleanImage(image: UploadedFile): Uint8Array {
    this.#imageData ??= ImageHeader.strip(this.#wholeImage(image))
    return this.#imageData
  }

  #formatOf(kind: Kind, file: UploadedFile): string | null {
    const known = this.#formats.get(kind)
    if (known !== undefined) return known
    const format = FILES[kind].formatOf(file.read().subarray(0, HEADER_BYTES))
    this.#formats.set(kind, format)
    return format
  }
}

/** Float#round(1) de Ruby : au dixième, la moitié vers le haut sur la valeur décimale. */
function oneDecimal(value: number): string {
  const tenths = Math.round(value * 10)
  return ((tenths + 0.5) / 10 <= value ? (tenths + 1) / 10 : tenths / 10).toFixed(1)
}

// ---- La date : ActiveSupport::TimeZone#iso8601 (Date._iso8601, puis Time.new), à l'heure d'Abidjan, qui est l'heure UTC.

const EXTENDED = new RegExp(
  String.raw`^[\t-\r ]*(?:(?<year>[-+]?\d{2,})-(?<month>\d{2})-(?<day>\d{2})|(?<ordinalYear>[-+]?\d{2,})-(?<yday>\d{3}))` +
    String.raw`(?:t(?<hour>\d{2}):(?<minute>\d{2})(?::(?<second>\d{2})(?:[.,](?<fraction>\d+))?)?(?<zone>z|[-+]\d{2}(?::?\d{2})?)?)?[\t-\r ]*$`,
  "i",
)
const BASIC = new RegExp(
  String.raw`^[\t-\r ]*(?:(?<year>[-+]?(?:\d{4}|\d{2}))(?<month>\d{2})(?<day>\d{2})|(?<ordinalYear>[-+]?(?:\d{4}|\d{2}))(?<yday>\d{3}))` +
    String.raw`(?:t?(?<hour>\d{2})(?<minute>\d{2})(?:(?<second>\d{2})(?:[.,](?<fraction>\d+))?)?(?<zone>z|[-+]\d{2}(?:\d{2})?)?)?[\t-\r ]*$`,
  "i",
)

function readTime(value: string | null): Date | null | "invalid" {
  if (value === null || isBlank(value)) return null
  const time = parseIso8601(value)
  return time === null || Number.isNaN(time.getTime()) || time.getUTCFullYear() > LAST_YEAR ? "invalid" : time
}

function parseIso8601(value: string): Date | null {
  // Date._iso8601 refuse au-delà de 128 caractères.
  const parts = value.length > 128 ? undefined : (EXTENDED.exec(value) ?? BASIC.exec(value))?.groups
  if (!parts) return null

  const year = yearOf(parts.year ?? parts.ordinalYear ?? "")
  const [month, day] = parts.yday === undefined ? [Number(parts.month), Number(parts.day)] : [1, Number(parts.yday)]
  const [hour, minute, second] = [Number(parts.hour ?? 0), Number(parts.minute ?? 0), Number(parts.second ?? 0)]
  const last = parts.yday === undefined ? 31 : isLeap(year) ? 366 : 365
  // Comme Time.new : le 30 février est le 1er ou le 2 mars, 24:00:00 le lendemain, 60 secondes la minute suivante.
  if (month < 1 || month > 12 || day < 1 || day > last || hour > 24 || minute > 59 || second > 60) return null
  if (hour === 24 && (minute > 0 || second > 0)) return null

  const time = new Date(0)
  time.setUTCFullYear(year, month - 1, day)
  time.setUTCHours(hour, minute, second, Number((parts.fraction ?? "").padEnd(3, "0").slice(0, 3)))
  return new Date(time.getTime() - offsetOf(parts.zone))
}

const isLeap = (year: number): boolean => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0

/** Moins de 4 caractères : une année abrégée, de 1969 à 2068. */
function yearOf(text: string): number {
  const year = Number(text)
  if (text.length >= 4) return year
  return year >= 69 ? year + 1900 : year + 2000
}

/** Le décalage horaire en millisecondes. Trop grand, il est ignoré avec ses minutes (Date._iso8601), et illisible sans elles (NaN). */
function offsetOf(zone: string | undefined): number {
  if (zone === undefined || zone.toLowerCase() === "z") return 0
  const [hours, minutes] = [Number(zone.slice(1, 3)), Number(zone.slice(3).replace(":", ""))]
  if (hours > 23 || minutes > 59) return zone.length === 3 ? Number.NaN : 0
  return (zone.startsWith("-") ? -1 : 1) * (hours * 60 + minutes) * 60_000
}
