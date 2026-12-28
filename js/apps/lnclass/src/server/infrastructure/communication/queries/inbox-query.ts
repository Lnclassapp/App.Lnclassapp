import { db, sql } from "@lnclass/db"
import type { Illustration } from "@lnclass/domain/communication/entities/illustration"
import type { Reader } from "@lnclass/domain/communication/entities/reader"
import type { IllustrationRepositoryPort } from "@lnclass/domain/communication/ports/illustration-repository-port"
import { clampPage, type PageParam } from "#server/infrastructure/catalog/queries/course-catalog-query.ts"
import { type MaterialTag, TeacherMaterialsQuery } from "#server/infrastructure/identity/queries/teacher-materials-query.ts"
import { IllustrationRepository } from "../repositories/illustration-repository.ts"
import { type MessageScope, ReadableMessages } from "./readable-messages.ts"

/**
 * La carte (UDR-0071 §3.2), partagée par le carrousel, la liste et la modération. gender, lastName, materials (les matières de
 * l'enseignant dans l'établissement de l'annonce, ADR-0103) : la signature ; anonymized : elle ne garde que la fonction (ADR-0036).
 * illustration : une clé de base ou le dessin de l'équipe, retiré ou non (ADR-0081 §4.3).
 */
export type MessageCard = {
  publicId: string
  title: string
  body: string
  illustration: string | Illustration
  theme: string
  authorRole: string
  gender: string | null
  lastName: string
  materials: MaterialTag[]
  anonymized: boolean
  official: boolean
  image: boolean
  audio: boolean
  edited: boolean
  dismissed: boolean
}
/** anyReadable : au moins une annonce lisible, masquées comprises (la section s'affiche, au moins son lien). */
export type InboxCarousel = { cards: MessageCard[]; anyReadable: boolean }
export type InboxPage = { cards: MessageCard[]; page: number; pages: number }

const CAROUSEL_SIZE = 5
const PAGE_SIZE = 20
/** ADR-0078 §4.3 : la direction, puis les enseignants, puis l'équipe. */
const AUTHOR_ORDER = sql`CASE (SELECT role FROM users WHERE users.id = messages.author_id)
  WHEN 'school_admin' THEN 0 WHEN 'teacher' THEN 1 ELSE 2 END`

const isAny = async (scope: MessageScope): Promise<boolean> => (await scope.select("messages.id").limit(1).executeTakeFirst()) !== undefined

async function filesOf(messageIds: readonly number[]): Promise<Set<string>> {
  if (messageIds.length === 0) return new Set()
  const files = await db()
    .selectFrom("active_storage_attachments")
    .where("record_type", "=", "Orm::Message")
    .where("record_id", "in", messageIds)
    .select(["record_id", "name"])
    .execute()
  return new Set(files.map(({ record_id, name }) => `${record_id}:${name}`))
}

async function dismissedAmong(messageIds: readonly number[], userId: number | null): Promise<Set<number>> {
  if (userId === null || messageIds.length === 0) return new Set()
  const rows = await db()
    .selectFrom("message_dismissals")
    .where("user_id", "=", userId)
    .where("message_id", "in", messageIds)
    .select("message_id")
    .execute()
  return new Set(rows.map((row) => row.message_id))
}

/** Une annonce porte une clé de base ou un dessin de l'équipe, jamais les deux : une contrainte de la base. */
function illustrationOf(key: string | null, id: number | null, drawings: ReadonlyMap<number, Illustration>): string | Illustration {
  const illustration = key ?? (id === null ? undefined : drawings.get(id))
  if (illustration === undefined) throw new Error("annonce sans illustration")
  return illustration
}

/** Cartes d'annonces lisibles, en un nombre fixe de requêtes : carrousel de l'accueil élève, liste « Reçues ». */
export class InboxQuery {
  static readonly CAROUSEL_SIZE = CAROUSEL_SIZE
  static readonly PAGE_SIZE = PAGE_SIZE

  readonly #readable: ReadableMessages
  readonly #illustrations: Pick<IllustrationRepositoryPort, "findAllByIds">

  constructor({
    readable = new ReadableMessages(),
    illustrations = new IllustrationRepository(),
  }: { readable?: ReadableMessages; illustrations?: Pick<IllustrationRepositoryPort, "findAllByIds"> } = {}) {
    this.#readable = readable
    this.#illustrations = illustrations
  }

  /** Cinq cartes au plus, non masquées par le lecteur ; trois requêtes, quatre avec un dessin de l'équipe. */
  async carousel({ reader, now }: { reader: Reader; now: Date }): Promise<InboxCarousel> {
    const readable = this.#readable.scope({ reader, now })
    const shown = readable
      .where("messages.id", "not in", (eb) => eb.selectFrom("message_dismissals").where("user_id", "=", reader.userId).select("message_id"))
      .orderBy(AUTHOR_ORDER)
      .orderBy("messages.published_at", "desc")
      .orderBy("messages.id", "desc")
      .limit(CAROUSEL_SIZE)
    return { cards: await this.cards(shown), anyReadable: await isAny(readable) }
  }

  /** Toutes les lisibles, la plus récente d'abord ; une page hors bornes donne la plus proche. */
  async page({ reader, now, page: asked }: { reader: Reader; now: Date; page: PageParam }): Promise<InboxPage> {
    const readable = this.#readable.scope({ reader, now })
    const { count } = await readable.select((eb) => eb.fn.countAll<number>().as("count")).executeTakeFirstOrThrow()
    const { page, pages } = clampPage(asked, count, PAGE_SIZE)
    const rows = readable
      .orderBy("messages.published_at", "desc")
      .orderBy("messages.id", "desc")
      .offset((page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE)
    return { cards: await this.cards(rows, { dismissedBy: reader.userId }), page, pages }
  }

  /** Une carte lisible par le lecteur, marquée s'il l'a masquée (réponse au masquage dans la liste). */
  async card({ reader, now, publicId }: { reader: Reader; now: Date; publicId: string }): Promise<MessageCard | null> {
    const scope = this.#readable.scope({ reader, now }).where("messages.public_id", "=", publicId)
    return (await this.cards(scope, { dismissedBy: reader.userId }))[0] ?? null
  }

  /**
   * Les cartes d'une sélection d'annonces, dans son ordre, en quatre requêtes au plus : la ligne, son auteur et ses matières ; ses
   * fichiers ; les dessins de l'équipe ; les rejets du lecteur (dismissedBy). Une lecture sans objet ne part pas.
   */
  async cards(messages: MessageScope, { dismissedBy = null }: { dismissedBy?: number | null } = {}): Promise<MessageCard[]> {
    const rows = await messages
      .innerJoin("users", "users.id", "messages.author_id")
      .select([
        "messages.id",
        "messages.public_id as publicId",
        "messages.title",
        "messages.body",
        "messages.illustration",
        "messages.illustration_id",
        "messages.theme",
        "messages.edited_at",
        "users.role",
        "users.gender",
        "users.last_name",
        "users.anonymized_at",
        TeacherMaterialsQuery.column("messages").as("materials"),
      ])
      .execute()
    const ids = rows.map((row) => row.id)
    const files = await filesOf(ids)
    const drawings = await this.#illustrations.findAllByIds({
      ids: [...new Set(rows.flatMap((row) => (row.illustration_id === null ? [] : [row.illustration_id])))],
    })
    const dismissed = await dismissedAmong(ids, dismissedBy)
    return rows.map((row) => ({
      publicId: row.publicId,
      title: row.title,
      body: row.body,
      illustration: illustrationOf(row.illustration, row.illustration_id, drawings),
      theme: row.theme,
      authorRole: row.role,
      gender: row.gender,
      lastName: row.last_name,
      materials: TeacherMaterialsQuery.fromJson(row.materials),
      anonymized: row.anonymized_at !== null,
      official: row.role === "school_admin",
      image: files.has(`${row.id}:image`),
      audio: files.has(`${row.id}:audio`),
      edited: row.edited_at !== null,
      dismissed: dismissed.has(row.id),
    }))
  }
}
