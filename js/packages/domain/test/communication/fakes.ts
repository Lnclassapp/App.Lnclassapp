import { readFileSync } from "node:fs"
import type { Event } from "../../src/analytics/entities/event.ts"
import type { EventLogPort } from "../../src/analytics/ports/event-log-port.ts"
import { Classroom } from "../../src/classroom/entities/classroom.ts"
import type { ClassroomRepositoryPort } from "../../src/classroom/ports/classroom-repository-port.ts"
import type { TeachingRepositoryPort } from "../../src/classroom/ports/teaching-repository-port.ts"
import type { ArticleInput } from "../../src/communication/dtos/article-input.ts"
import { Article, type ArticleFields } from "../../src/communication/entities/article.ts"
import { Illustration } from "../../src/communication/entities/illustration.ts"
import { Message, type MessageFields, type MessageStatus } from "../../src/communication/entities/message.ts"
import type { ArticleRepositoryPort } from "../../src/communication/ports/article-repository-port.ts"
import type { AttachmentStorePort } from "../../src/communication/ports/attachment-store-port.ts"
import type { IllustrationRepositoryPort } from "../../src/communication/ports/illustration-repository-port.ts"
import type { MessageRepositoryPort } from "../../src/communication/ports/message-repository-port.ts"
import type { ReadableMessagesPort } from "../../src/communication/ports/readable-messages-port.ts"
import { Actor } from "../../src/identity/entities/actor.ts"
import { User } from "../../src/identity/entities/user.ts"
import type { AuditEntry, AuditLogPort } from "../../src/identity/ports/audit-log-port.ts"
import type { UserRepositoryPort } from "../../src/identity/ports/user-repository-port.ts"
import { School } from "../../src/school/entities/school.ts"
import type { SchoolRepositoryPort } from "../../src/school/ports/school-repository-port.ts"
import { transitionContentStatus } from "../../src/shared/content-status.ts"
import { type Failure, failure, type Result, success } from "../../src/shared/result.ts"
import type { TransactionPort } from "../../src/shared/transaction-port.ts"

export const DAY = 86_400_000
export const MINUTE = 60_000
export const utc = (year: number, month: number, day: number, hour = 0, minute = 0): Date =>
  new Date(Date.UTC(year, month - 1, day, hour, minute))

/** Un port dont le cas n'attend que ces méthodes : toute autre lève (« n'est pas une fonction »). */
export const partial = <T extends object>(methods: Partial<T>): T => methods as T

export const actor = (role: string, userId = 1, fields: { teamRole?: string; schoolId?: number } = {}): Actor =>
  new Actor({ userId, role, ...fields })
export const contentTeam = (): Actor => actor("team", 7, { teamRole: "content" })
/** Hors de l'équipe admin et content, qui gère le blog. */
export const NOT_EDITORS: readonly (Actor | null)[] = [
  actor("team", 3, { teamRole: "field" }),
  actor("teacher", 4, { schoolId: 1 }),
  actor("school_admin", 5, { schoolId: 1 }),
  actor("student", 6),
  null,
]
/** Hors de l'équipe : un enseignant, une direction, un élève, un visiteur. */
export const OUTSIDERS: readonly (Actor | null)[] = [actor("teacher", 3), actor("school_admin", 3), actor("student", 3), null]

export function unwrap<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`refus inattendu : ${result.code} ${JSON.stringify(result.errors)}`)
  return result.value
}
export function refusal<T>(result: Result<T>): Pick<Failure, "code" | "errors"> {
  if (result.ok) throw new Error("un refus était attendu")
  return { code: result.code, errors: result.errors }
}
export const codeOf = <T>(result: Result<T>): string => (result.ok ? "ok" : result.code)

/** Un fichier de test/fixtures/files de Rails : les mêmes octets des deux côtés. */
export const fixture = (path: string): Uint8Array =>
  new Uint8Array(readFileSync(new URL(`../../../../../test/fixtures/files/${path}`, import.meta.url)))
export const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)
/** Un fichier téléversé : son poids est connu avant toute lecture. */
export const upload = (content: Uint8Array) => ({ size: content.length, read: () => content })

/** Exécute le bloc et compte ses appels ; une exception rappelle undo, comme un ROLLBACK. */
export class FakeTransaction implements TransactionPort {
  calls = 0
  isOpen = false
  readonly #begin: () => () => void

  constructor(begin: () => () => void = () => () => {}) {
    this.#begin = begin
  }

  async call<T>(block: () => Promise<T>): Promise<T> {
    this.calls += 1
    this.isOpen = true
    const undo = this.#begin()
    try {
      return await block()
    } catch (error) {
      undo()
      throw error
    } finally {
      this.isOpen = false
    }
  }

  async attempt<T>(block: () => Promise<T>): Promise<Result<T>> {
    return { ok: true, value: await this.call(block) }
  }

  attemptWithCause<T>(block: () => Promise<T>): Promise<Result<T>> {
    return this.attempt(block)
  }
}

export class FakeAuditLog implements AuditLogPort {
  entries: AuditEntry[] = []

  async record(entry: AuditEntry): Promise<boolean> {
    this.entries.push(entry)
    return true
  }
  async recordMany({ entries }: { entries: readonly AuditEntry[] }): Promise<number> {
    return this.entries.push(...entries)
  }
  async eraseIpsBefore(): Promise<number> {
    return 0
  }
  of(action: string): AuditEntry[] {
    return this.entries.filter((entry) => entry.action === action)
  }
}

/** Ignore un doublon (name, dedupKey), comme le repository ; failNext : la prochaine écriture échoue (false, rien n'est gardé). */
export class FakeEventLog implements EventLogPort {
  readonly events: Event[] = []
  failNext = false

  async record({ event }: { event: Event }): Promise<boolean> {
    if (this.failNext) {
      this.failNext = false
      return false
    }
    const known = event.dedupKey !== null && this.events.some((it) => it.name === event.name && it.dedupKey === event.dedupKey)
    if (!known) this.events.push(event)
    return true
  }
  async recordMany({ events }: { events: readonly Event[] }): Promise<number> {
    const before = this.events.length
    for (const event of events) await this.record({ event })
    return this.events.length - before
  }
}

/** L'élève 5 et l'enseignant 6. */
export const pushUsers: Pick<UserRepositoryPort, "find"> = {
  find: async ({ id }) => ({ 5: new User({ id: 5, role: "student" }), 6: new User({ id: 6, role: "teacher" }) })[id] ?? null,
}

export class FakePushPass {
  requests = 0

  async request(): Promise<void> {
    this.requests += 1
  }
}

export class FakeReporter {
  readonly reports: { error: unknown; handled: boolean; context: Readonly<Record<string, string | number>> }[] = []

  report(error: unknown, options: { handled: boolean; context: Readonly<Record<string, string | number>> }): void {
    this.reports.push({ error, ...options })
  }
}

export class FakeLogger {
  readonly lines: string[] = []

  warn(message: string): void {
    this.lines.push(message)
  }
}

export const illustration = (fields: Partial<ConstructorParameters<typeof Illustration>[0]> = {}): Illustration =>
  new Illustration({ name: "Bus scolaire", viewBox: "0 0 64 64", shapes: [], createdById: 7, ...fields })

/** Le blog en mémoire, comme l'adaptateur ; une couverture « inconnue » est refusée. */
export class FakeArticles {
  readonly created: { dto: ArticleInput; authorId: number; at: Date }[] = []
  readonly updates: { id: number; dto: ArticleInput; at: Date }[] = []
  readonly transitions: unknown[] = []
  articles: Article[]
  #readBefore: Article[] | null = null

  constructor(...articles: ArticleFields[]) {
    this.articles = articles.map((fields) => new Article(fields))
  }

  /** Dès lors, chaque geste lit les articles tels qu'ils sont maintenant : comme si tous avaient lu avant toute écriture. */
  readBeforeWrites(): void {
    this.#readBefore = this.articles
  }
  live(id: number): Article {
    const article = this.articles.find((it) => it.id === id)
    if (!article) throw new Error(`article ${id} inconnu`)
    return article
  }

  get port(): ArticleRepositoryPort {
    return partial<ArticleRepositoryPort>({
      findByPublicId: async ({ publicId }) => (this.#readBefore ?? this.articles).find((it) => it.publicId === publicId) ?? null,
      create: async (input) => {
        const { title, signature, coverPublicId } = input.dto
        if (coverPublicId === "inconnue") return failure("invalid", { cover_public_id: ["invalid"] })
        this.created.push(input)
        return success(new Article({ id: 4, publicId: "art00000000004", title, signature, status: "draft", authorId: input.authorId }))
      },
      update: async (input) => {
        const { title, signature, coverPublicId } = input.dto
        if (coverPublicId === "inconnue") return failure("invalid", { cover_public_id: ["invalid"] })
        this.updates.push(input)
        const { id, publicId, slug, status } = this.live(input.id)
        return success(new Article({ id, publicId, slug, status, title, signature }))
      },
      // Seulement depuis un état de départ admis ; sinon false : un geste concurrent l'a déjà fait.
      transition: async ({ id, to, at }) => {
        const from = this.live(id)
        if (!transitionContentStatus({ from: from.status, to, parentPublished: true }).ok) return false
        this.transitions.push([id, to, at])
        const dates = to === "archived" ? { archivedAt: at } : { publishedAt: from.publishedAt ?? at, archivedAt: null }
        this.articles = this.articles.map((it) => (it === from ? new Article({ ...from, status: to, ...dates }) : it))
        return true
      },
    })
  }
}

/** La règle de lecture dit `isReadable` ; asked garde ce qu'on lui a demandé. */
export class FakeReadable implements ReadableMessagesPort {
  asked: readonly unknown[] | null = null
  readonly #isReadable: boolean

  constructor(isReadable: boolean) {
    this.#isReadable = isReadable
  }

  async readerFor({ actor }: { actor: Actor | null }) {
    if (actor === null) throw new Error("un visiteur ne lit aucune annonce")
    return { userId: actor.userId, role: actor.role, schoolId: 7, classroomId: 4 }
  }
  async isReadable({ reader, publicId, now }: Parameters<ReadableMessagesPort["isReadable"]>[0]): Promise<boolean> {
    this.asked = [reader.userId, reader.classroomId, publicId, now]
    return this.#isReadable
  }
}

/** Une annonce déjà lue : « Nouvelles fiches », publiée aux classes par le compte 99. */
export const fiches = (): Message =>
  new Message({
    id: 3,
    publicId: "msg",
    authorId: 99,
    title: "Nouvelles fiches",
    body: "En ligne.",
    audience: "classrooms",
    schoolId: 7,
    classroomIds: [4],
    illustration: "sheets",
    status: "published",
  })
export const oneMessage = (message: Message, authorRole: Actor["role"]): MessageRepositoryPort =>
  partial<MessageRepositoryPort>({
    findByPublicId: async ({ publicId }) => (publicId === message.publicId ? message : null),
    authorRole: async () => authorRole,
  })

type Account = { id: number; role: Actor["role"]; teamRole: string | null; schoolIds: number[]; isAnonymized: boolean }
type File = { contentType: string; filename: string; io: Uint8Array }
type Call = [name: string, inTransaction: boolean]

/**
 * Les annonces en mémoire, avec ce que la base garantit : ordre et filtre de liveOf, ligne figée jamais réécrite, publication
 * conditionnelle, et tout annulé par une exception. L'attente d'un verrou ne s'y prouve pas : elle appartient au repository.
 */
export class World {
  messages: Message[] = []
  dismissals: { messageId: number; userId: number }[] = []
  files = new Map<string, File>()
  readonly auditLog = new FakeAuditLog()
  readonly eventLog = new FakeEventLog()
  readonly pushPass = new FakePushPass()
  readonly transaction = new FakeTransaction(() => this.#begin())
  /** Verrou, lectures par publicId et écritures d'annonce, dans l'ordre, et si la transaction était ouverte. */
  calls: Call[] = []
  /** Ce qu'une autre requête écrit juste après la première lecture d'une annonce ; servi une fois. */
  race: (() => void) | null = null

  readonly #accounts = new Map<number, Account>()
  readonly #schools: School[] = []
  readonly #classrooms: Classroom[] = []
  readonly #illustrations: Illustration[] = []
  #teachings: { teacherId: number; classroomId: number }[] = []
  /** Écrit par une autre connexion : l'annulation de notre transaction ne l'efface pas. */
  #elsewhere: [id: number, changes: Partial<MessageFields>][] = []
  #ids = 100

  school(): School {
    const id = this.#id()
    const school = new School({ id, publicId: `school${id}`, name: `Collège ${id}`, drenaId: 1, schoolType: "public", cycle: "both" })
    this.#schools.push(school)
    return school
  }
  classroom(school: School, status: "active" | "archived" = "active"): Classroom {
    const id = this.#id()
    const classroom = new Classroom({ id, publicId: `class${id}`, schoolId: school.id, status })
    this.#classrooms.push(classroom)
    return classroom
  }
  account(role: Actor["role"], fields: { schools?: School[]; classrooms?: Classroom[]; teamRole?: string } = {}): Account {
    const { schools = [], classrooms = [], teamRole = role === "team" ? "admin" : null } = fields
    const account = { id: this.#id(), role, teamRole, schoolIds: schools.map(({ id }) => id), isAnonymized: false }
    this.#accounts.set(account.id, account)
    for (const classroom of classrooms) this.teach(account, classroom)
    return account
  }
  teach(teacher: Account, classroom: Classroom): void {
    this.#teachings.push({ teacherId: teacher.id, classroomId: classroom.id })
  }
  stopTeaching(teacher: Account): void {
    this.#teachings = this.#teachings.filter(({ teacherId }) => teacherId !== teacher.id)
  }
  drawing(fields: Partial<ConstructorParameters<typeof Illustration>[0]> = {}): Illustration & { id: number; publicId: string } {
    const id = this.#id()
    const publicId = `dessin00000${id}`
    this.#illustrations.push(illustration({ id, publicId, ...fields }))
    return Object.assign(illustration({ id, publicId, ...fields }), { id, publicId })
  }
  retire(id: number, at: Date): void {
    const index = this.#illustrations.findIndex((it) => it.id === id)
    this.#illustrations.splice(index, 1, new Illustration({ ...this.#drawingOf(id), retiredAt: at }))
  }
  /** Une annonce déjà écrite : d'un texte connu, en ligne 30 jours, sauf un brouillon. */
  message(author: Account, fields: Partial<MessageFields> = {}): Message & { id: number; publicId: string } {
    const id = this.#id()
    const publicId = `annonce${id}`
    const publishedAt = fields.publishedAt === undefined ? utc(2026, 9, 30, 8) : fields.publishedAt
    const message = new Message({
      authorId: author.id,
      title: "Rentrée",
      body: "Ils commencent lundi.",
      audience: "students",
      illustration: "info",
      status: "published",
      endsAt: publishedAt && new Date(publishedAt.getTime() + Message.DURATION),
      ...fields,
      publishedAt,
      id,
      publicId,
    })
    this.messages.push(message)
    return Object.assign(message.with({}), { id, publicId })
  }
  /** Trois en ligne, publiées les 25, 27 et 29 septembre : la plus ancienne d'abord. */
  threeLive(author: Account, fields: Partial<MessageFields> = {}) {
    return [25, 27, 29].map((day) => this.message(author, { title: `Du ${day} septembre`, publishedAt: utc(2026, 9, day, 8), ...fields }))
  }

  reload({ id }: { id: number | null }): Message {
    const message = this.messages.find((it) => it.id === id)
    if (!message) throw new Error(`annonce ${id} inconnue`)
    return message
  }
  statuses(messages: readonly Message[]): MessageStatus[] {
    return messages.map((message) => this.reload(message).status)
  }
  /** Une autre requête, validée sur sa propre connexion. */
  commitElsewhere(id: number, changes: Partial<MessageFields>): void {
    this.#elsewhere.push([id, changes])
    this.#write(id, changes)
  }

  async actorOf(account: Account | null): Promise<Actor | null> {
    return account && this.users.actorFor({ userId: account.id })
  }

  get users(): UserRepositoryPort {
    return partial<UserRepositoryPort>({
      actorFor: async ({ userId, currentSchoolId = null }) => {
        const account = this.#accounts.get(userId)
        if (!account || account.isAnonymized) return null
        const { role, teamRole, schoolIds } = account
        const current = role === "teacher" && currentSchoolId !== null && schoolIds.includes(currentSchoolId) ? currentSchoolId : null
        return new Actor({ userId, role, teamRole, schoolId: current ?? schoolIds[0] ?? null })
      },
    })
  }

  get repository(): MessageRepositoryPort {
    const calls = (name: string) => this.calls.push([name, this.transaction.isOpen])
    return {
      findByPublicId: async ({ publicId }) => {
        const message = this.messages.find((it) => it.publicId === publicId) ?? null
        calls("read")
        const { race } = this
        this.race = null
        race?.()
        return message
      },
      create: async ({ message }) => {
        calls("create")
        const id = this.#id()
        const created = message.with({ id, publicId: `annonce${id}`, classroomIds: [...message.classroomIds].sort((a, b) => a - b) })
        this.messages.push(created)
        return created
      },
      update: async ({ message }) => {
        calls(message.status)
        const row = this.reload(message)
        return row.isFrozen ? null : this.#write(row.id, { ...message, authorId: row.authorId, publicId: row.publicId })
      },
      clearDismissals: async ({ messageId }) => {
        const before = this.dismissals.length
        this.dismissals = this.dismissals.filter((it) => it.messageId !== messageId)
        return before - this.dismissals.length
      },
      dueForPublication: async ({ now }) =>
        this.#ordered().filter(({ status, publishedAt }) => status === "scheduled" && publishedAt !== null && publishedAt <= now),
      authorRole: async ({ message }) => this.#account(message.authorId).role,
      liveOf: async ({ authorId, now, schoolId = null }) => {
        calls("lock")
        return this.#ordered().filter(
          (it) =>
            it.authorId === authorId &&
            it.status === "published" &&
            it.endsAt !== null &&
            now < it.endsAt &&
            (schoolId === null || it.schoolId === schoolId),
        )
      },
      publishScheduled: async ({ id, now }) => {
        calls("publish")
        const { status, publishedAt } = this.reload({ id })
        return status === "scheduled" && publishedAt !== null && publishedAt <= now ? this.#write(id, { status: "published" }) : null
      },
    }
  }

  get attachments(): AttachmentStorePort {
    const key = ({ messageId, kind }: { messageId: number; kind: string }) => `${messageId}:${kind}`
    return partial<AttachmentStorePort>({
      attach: async ({ io, contentType, filename, ...target }) => {
        this.files.set(key(target), { io, contentType, filename })
        return true
      },
      remove: async (target) => this.files.delete(key(target)),
      isAttached: async (target) => this.files.has(key(target)),
    })
  }

  get schools(): SchoolRepositoryPort {
    return partial<SchoolRepositoryPort>({
      findByPublicId: async ({ publicId }) => this.#schools.find((it) => it.publicId === publicId) ?? null,
    })
  }
  get classrooms(): ClassroomRepositoryPort {
    return partial<ClassroomRepositoryPort>({
      findByPublicId: async ({ publicId }) => this.#classrooms.find((it) => it.publicId === publicId) ?? null,
    })
  }
  get teachings(): TeachingRepositoryPort {
    return partial<TeachingRepositoryPort>({
      classroomIdsFor: async ({ teacherId, schoolId = null }) =>
        this.#teachings
          .filter((it) => it.teacherId === teacherId)
          .map((it) => it.classroomId)
          .filter((id) => schoolId === null || this.#classrooms.some((it) => it.id === id && it.schoolId === schoolId)),
    })
  }
  get illustrations(): IllustrationRepositoryPort {
    return partial<IllustrationRepositoryPort>({
      findByPublicId: async ({ publicId }) => this.#illustrations.find((it) => it.publicId === publicId) ?? null,
    })
  }

  #begin(): () => void {
    const { messages, dismissals } = this
    const files = new Map(this.files)
    const entries = [...this.auditLog.entries]
    this.messages = [...messages]
    this.#elsewhere = []
    return () => {
      Object.assign(this, { messages, dismissals, files })
      this.auditLog.entries = entries
      for (const [id, changes] of this.#elsewhere) this.#write(id, changes)
    }
  }
  #write(id: number | null, changes: Partial<MessageFields>): Message {
    const index = this.messages.findIndex((it) => it.id === id)
    const message = this.reload({ id }).with(changes)
    this.messages = this.messages.with(index, message)
    return message
  }
  #ordered(): Message[] {
    return [...this.messages].sort((a, b) => (a.publishedAt?.getTime() ?? 0) - (b.publishedAt?.getTime() ?? 0) || (a.id ?? 0) - (b.id ?? 0))
  }
  #account(id: number): Account {
    const account = this.#accounts.get(id)
    if (!account) throw new Error(`compte ${id} inconnu`)
    return account
  }
  #drawingOf(id: number): Illustration {
    const found = this.#illustrations.find((it) => it.id === id)
    if (!found) throw new Error(`dessin ${id} inconnu`)
    return found
  }
  #id(): number {
    this.#ids += 1
    return this.#ids
  }
}
