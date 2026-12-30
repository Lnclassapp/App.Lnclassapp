import { db, sql } from "@lnclass/db"
import type { Illustration } from "@lnclass/domain/communication/entities/illustration"
import { Message } from "@lnclass/domain/communication/entities/message"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { clampPage, type PageParam } from "#server/infrastructure/catalog/queries/course-catalog-query.ts"
import { IllustrationRepository } from "../repositories/illustration-repository.ts"
import { lastDayOf } from "./readable-messages.ts"

type Fields = {
  publicId: string
  title: string
  illustration: string | Illustration | null
  image: boolean
  status: string
  audience: string
  schoolName: string | null
  classroomNames: string[]
  at: Date | null
  lastDay: CalendarDate | null
  theme: string
  pushRequested: boolean
}

/**
 * status : celui de la ligne, ou « ended » pour une annonce publiée dont la date de fin est passée (ADR-0078 §4.1). at : la date
 * montrée (publication, fin, archivage ou retrait) ; lastDay : dernier jour d'affichage d'une publiée. illustration : la clé de
 * base, ou le dessin de l'équipe, retiré ou non.
 */
export class AuthoredMessagesQueryRow implements Readonly<Fields> {
  readonly publicId: string
  readonly title: string
  readonly illustration: string | Illustration | null
  readonly image: boolean
  readonly status: string
  readonly audience: string
  readonly schoolName: string | null
  readonly classroomNames: string[]
  readonly at: Date | null
  readonly lastDay: CalendarDate | null
  readonly theme: string
  readonly pushRequested: boolean

  constructor(fields: Fields) {
    this.publicId = fields.publicId
    this.title = fields.title
    this.illustration = fields.illustration
    this.image = fields.image
    this.status = fields.status
    this.audience = fields.audience
    this.schoolName = fields.schoolName
    this.classroomNames = fields.classroomNames
    this.at = fields.at
    this.lastDay = fields.lastDay
    this.theme = fields.theme
    this.pushRequested = fields.pushRequested
  }

  /** Modifier et archiver : ni terminée, ni archivée, ni retirée (UDR-0071 §3.7). */
  get isManageable(): boolean {
    return ["draft", "scheduled", "published"].includes(this.status)
  }
}

export type AuthoredMessagesPage = { rows: AuthoredMessagesQueryRow[]; page: number; pages: number }
export type AuthoredMessagesSchool = { publicId: string; name: string }
/** Une annonce en ligne qu'une parution archiverait (UDR-0075 §3.3, encadré du plafond). */
export type DepartingMessage = { publicId: string; title: string }
/** Une annonce vue par son formulaire : établissement, classes et dessin de l'équipe par public_id, fichiers. */
export type EditedMessage = {
  schoolPublicId: string | null
  classroomPublicIds: string[]
  image: boolean
  audio: boolean
  illustrationPublicId: string | null
}

const PER_PAGE = 20
const IMAGE = sql<boolean>`EXISTS (SELECT 1 FROM active_storage_attachments files WHERE files.record_type = 'Orm::Message'
  AND files.record_id = messages.id AND files.name = 'image')`

/** Annonces d'un auteur ; schoolId : l'établissement courant d'un enseignant (ADR-0094), null sinon. */
function authored(authorId: number, schoolId: number | null) {
  const scope = db().selectFrom("messages").where("messages.author_id", "=", authorId)
  return schoolId === null ? scope : scope.where("messages.school_id", "=", schoolId)
}

type NaturalKey = (number | string)[]
const naturalKey = (name: string): NaturalKey => (name.match(/\d+|\D+/g) ?? []).map((part) => (/^\d/.test(part) ? Number(part) : part))

/** « 6ème 2 » avant « 6ème 10 » ; un nombre avant un texte. */
function compareNames(left: string, right: string): number {
  const [a, b] = [naturalKey(left), naturalKey(right)]
  for (const [index, x] of a.entries()) {
    const y = b[index]
    if (y === undefined) return 1
    if (x === y) continue
    if (typeof x !== typeof y) return typeof x === "number" ? -1 : 1
    return x < y ? -1 : 1
  }
  return a.length - b.length
}

/** → { messageId => [noms des classes] } */
async function classroomNames(messageIds: readonly number[]): Promise<Map<number, string[]>> {
  if (messageIds.length === 0) return new Map()
  const rows = await db()
    .selectFrom("message_classrooms")
    .innerJoin("classrooms", "classrooms.id", "message_classrooms.classroom_id")
    .where("message_classrooms.message_id", "in", messageIds)
    .select(["message_classrooms.message_id", "classrooms.name"])
    .execute()
  const grouped = Map.groupBy(rows, (row) => row.message_id)
  return new Map([...grouped].map(([id, pairs]) => [id, pairs.map((pair) => pair.name).sort(compareNames)]))
}

/** « Mes annonces » et ce que montre le formulaire, dont les annonces qui partiraient. */
export class AuthoredMessagesQuery {
  static readonly PER_PAGE = PER_PAGE

  /** Quatre requêtes au plus : le compte, les lignes, leurs classes, leurs dessins de l'équipe. */
  async page(input: { authorId: number; page: PageParam; now: Date; schoolId?: number | null }): Promise<AuthoredMessagesPage> {
    const { authorId, now, schoolId = null } = input
    const scope = authored(authorId, schoolId)
    const { count } = await scope.select((eb) => eb.fn.countAll<number>().as("count")).executeTakeFirstOrThrow()
    const { page, pages } = clampPage(input.page, count, PER_PAGE)
    const records = await scope
      .leftJoin("schools", "schools.id", "messages.school_id")
      .selectAll("messages")
      .select(["schools.name as schoolName", IMAGE.as("image")])
      .orderBy("messages.created_at", "desc")
      .orderBy("messages.id", "desc")
      .offset((page - 1) * PER_PAGE)
      .limit(PER_PAGE)
      .execute()
    const names = await classroomNames(records.map((record) => record.id))
    const drawings = await new IllustrationRepository().findAllByIds({
      ids: records.flatMap((record) => (record.illustration_id === null ? [] : [record.illustration_id])),
    })
    const rows = records.map((record) => {
      const { published_at, ends_at } = record
      const status = record.status === "published" && ends_at !== null && ends_at <= now ? "ended" : record.status
      const dates: Record<string, Date | null> = {
        scheduled: published_at,
        published: published_at,
        ended: ends_at,
        archived: record.updated_at,
        withdrawn: record.withdrawn_at,
      }
      const drawing = record.illustration_id === null ? undefined : drawings.get(record.illustration_id)
      return new AuthoredMessagesQueryRow({
        publicId: record.public_id,
        title: record.title,
        illustration: drawing ?? record.illustration,
        image: record.image,
        status,
        audience: record.audience,
        schoolName: record.schoolName,
        classroomNames: names.get(record.id) ?? [],
        at: dates[status] ?? null,
        lastDay: status === "published" && ends_at !== null ? lastDayOf(ends_at) : null,
        theme: record.theme,
        pushRequested: record.push_requested,
      })
    })
    return { rows, page, pages }
  }

  /**
   * ADR-0081 §4.1 : une lecture d'information, sans verrou ; la parution refait le calcul sous le verrou de l'auteur. Elle en laisse
   * LIVE_CAP - 1 en ligne : un auteur au-delà du plafond en perd plusieurs, toutes rendues, la plus ancienne d'abord.
   */
  async departing(input: { authorId: number; now: Date; schoolId?: number | null }): Promise<DepartingMessage[]> {
    const live = await authored(input.authorId, input.schoolId ?? null)
      .where("messages.status", "=", "published")
      .where("messages.ends_at", ">", input.now)
      .orderBy("messages.published_at")
      .orderBy("messages.id")
      .select(["messages.public_id as publicId", "messages.title"])
      .execute()
    return live.slice(0, Math.max(live.length - (Message.LIVE_CAP - 1), 0))
  }

  /** Les classes que l'enseignant peut viser, [nom, publicId] : actives, de son établissement, où il enseigne ; par niveau puis par nom. */
  async classroomChoices({ teacherId, schoolId }: { teacherId: number; schoolId: number | null }): Promise<[string, string][]> {
    if (schoolId === null) return []
    const rows = await db()
      .selectFrom("classrooms")
      .innerJoin("levels", "levels.id", "classrooms.level_id")
      .innerJoin("teacher_classrooms", "teacher_classrooms.classroom_id", "classrooms.id")
      .where("teacher_classrooms.teacher_id", "=", teacherId)
      .where("classrooms.school_id", "=", schoolId)
      .where("classrooms.status", "=", "active")
      .select(["classrooms.name", "classrooms.public_id", "levels.position"])
      .execute()
    return rows.sort((a, b) => a.position - b.position || compareNames(a.name, b.name)).map((row) => [row.name, row.public_id])
  }

  /** L'établissement d'un formulaire, par son publicId (l'équipe, depuis sa fiche) ou son id (la direction). */
  async school(by: { publicId: string | null } | { id: number | null }): Promise<AuthoredMessagesSchool | null> {
    const schools = db().selectFrom("schools").select(["public_id as publicId", "name"])
    const scope = "id" in by ? schools.where("id", "=", by.id) : schools.where("public_id", "=", by.publicId)
    return (await scope.executeTakeFirst()) ?? null
  }

  async edited(message: Pick<Message, "id" | "schoolId" | "classroomIds" | "illustrationId">): Promise<EditedMessage> {
    const attached = await db()
      .selectFrom("active_storage_attachments")
      .where("record_type", "=", "Orm::Message")
      .where("record_id", "=", message.id)
      .select("name")
      .execute()
    const classrooms =
      message.classroomIds.length === 0
        ? []
        : await db().selectFrom("classrooms").where("id", "in", message.classroomIds).select("public_id").execute()
    const school = await db().selectFrom("schools").where("id", "=", message.schoolId).select("public_id").executeTakeFirst()
    const drawing = await db()
      .selectFrom("message_illustrations")
      .where("id", "=", message.illustrationId)
      .select("public_id")
      .executeTakeFirst()
    return {
      schoolPublicId: school?.public_id ?? null,
      classroomPublicIds: classrooms.map((classroom) => classroom.public_id),
      image: attached.some((file) => file.name === "image"),
      audio: attached.some((file) => file.name === "audio"),
      illustrationPublicId: drawing?.public_id ?? null,
    }
  }
}
