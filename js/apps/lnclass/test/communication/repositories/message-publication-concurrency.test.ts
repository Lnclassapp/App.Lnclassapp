import { type DB, databaseTransaction, db } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { MessageInput } from "@lnclass/domain/communication/dtos/message-input"
import type { Message } from "@lnclass/domain/communication/entities/message"
import { ManageOwnPolicy } from "@lnclass/domain/communication/policies/manage-own-policy"
import { PublishPolicy } from "@lnclass/domain/communication/policies/publish-policy"
import { PublishScheduledMessages } from "@lnclass/domain/communication/use-cases/publish-scheduled-messages"
import { UpdateMessage } from "@lnclass/domain/communication/use-cases/update-message"
import type { Insertable, Selectable } from "kysely"
import { beforeEach, expect, test } from "vitest"
import { ClassroomRepository } from "#server/infrastructure/classroom/repositories/classroom-repository.ts"
import { TeachingRepository } from "#server/infrastructure/classroom/repositories/teaching-repository.ts"
import { AttachmentStore } from "#server/infrastructure/communication/repositories/attachment-store.ts"
import { IllustrationRepository } from "#server/infrastructure/communication/repositories/illustration-repository.ts"
import { MessageRepository } from "#server/infrastructure/communication/repositories/message-repository.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { DAY, rows, shift, teamMember, testDatabase, untilBlocked } from "./support.ts"

// La même annonce publiée deux fois au même instant (deux « Publier » de son auteur, ou son « Publier » et la tâche) paraît une
// fois : une archivée par le plafond, un « message.published » au journal, aucune erreur. L'ordre est donné par le verrou de
// l'auteur (le premier le garde jusqu'à ce que le second l'attende), jamais par une pause. Hors de toute transaction de test.
testDatabase()

type Row = Selectable<DB["messages"]>
const NOW = new Date(Math.floor(Date.now() / 1000) * 1000)
let authorId: number
let live: Row[]
let draft: Row
let scheduled: Row

beforeEach(async () => {
  // La tâche publie tout ce qui est dû : rien ne reste du cas d'avant.
  await db().deleteFrom("messages").execute()
  authorId = (await teamMember()).id
  const message = (fields: Partial<Insertable<DB["messages"]>>) => create("messages", { author_id: authorId, audience: "all", ...fields })
  live = []
  for (const days of [5, 3, 1])
    live.push(await message({ status: "published", published_at: shift(NOW, -days * DAY), ends_at: shift(NOW, (30 - days) * DAY) }))
  draft = await message({ title: "Brouillon", status: "draft", published_at: null })
  scheduled = await message({ title: "Programmée", status: "scheduled", published_at: shift(NOW, -60_000), ends_at: shift(NOW, 30 * DAY) })
})

/** La première parution : garde le verrou de l'auteur (pris par liveOf) jusqu'à ce que la seconde l'attende. */
class Holding extends MessageRepository {
  readonly held: Promise<void>
  #hold = (): void => {}
  readonly #released: Promise<void>
  release = (): void => {}

  constructor() {
    super()
    this.held = new Promise((resolve) => {
      this.#hold = resolve
    })
    this.#released = new Promise((resolve) => {
      this.release = resolve
    })
  }

  override async liveOf(input: Parameters<MessageRepository["liveOf"]>[0]): Promise<Message[]> {
    const messages = await super.liveOf(input)
    this.#hold()
    await this.#released
    return messages
  }
}

const shared = () => ({
  attachments: new AttachmentStore(),
  teachings: new TeachingRepository(),
  auditLog: new AuditLogRepository(),
  transaction: databaseTransaction,
  clock: { now: () => NOW },
  pushPass: { request: () => Promise.resolve() },
  eventLog: { record: async () => true, recordMany: async () => 0 },
})

/** « Publier », depuis le formulaire de l'annonce. */
async function publishByAuthor(message: Row, messages: MessageRepository, title = message.title) {
  const result = await new UpdateMessage({
    ...shared(),
    messages,
    schools: new SchoolRepository(),
    classrooms: new ClassroomRepository(),
    illustrations: new IllustrationRepository(),
    policy: new ManageOwnPolicy(),
    publishPolicy: new PublishPolicy(),
  }).call({
    actor: await new UserRepository().actorFor({ userId: authorId }),
    publicId: message.public_id,
    dto: new MessageInput({ title, body: "Le texte.", illustration: "info", audience: "all", commit: "publish" }),
  })
  if (!result.ok) throw new Error(JSON.stringify(result))
  return result.value.archived.map(({ publicId }) => publicId)
}

async function runJob(messages: MessageRepository) {
  const { value } = await new PublishScheduledMessages({
    ...shared(),
    messages,
    users: new UserRepository(),
    policy: new PublishPolicy(),
    teacherFlag: () => true,
    reporter: {
      report: (error) => {
        throw error
      },
    },
    logger: { warn: () => {} },
  }).call()
  return value
}

async function oneAfterTheOther<A, B>(
  first: (messages: MessageRepository) => Promise<A>,
  second: (messages: MessageRepository) => Promise<B>,
): Promise<[A, B]> {
  const holding = new Holding()
  const holder = first(holding)
  await Promise.race([holding.held, holder])
  const waiter = second(new MessageRepository())
  waiter.catch(() => {})
  try {
    await untilBlocked()
  } finally {
    holding.release()
  }
  return Promise.all([holder, waiter])
}

const reload = async ({ id }: Row): Promise<Row> => db().selectFrom("messages").selectAll().where("id", "=", id).executeTakeFirstOrThrow()
async function expectPublishedOnce(message: Row) {
  expect((await Promise.all(live.map(reload))).map(({ status }) => status)).toEqual(["archived", "published", "published"])
  const journal = (await rows("audit_events")).filter((event) => event.subject_id === message.id)
  expect(journal.map(({ action }) => action)).toEqual(["message.published"])
}

test("AV-03 — F1 : deux « Publier » du même brouillon le publient une fois ; le second le modifie", async () => {
  const archived = await oneAfterTheOther(
    (messages) => publishByAuthor(draft, messages),
    (messages) => publishByAuthor(draft, messages, "Brouillon corrigé"),
  )
  expect(archived).toEqual([[live[0]?.public_id], []])
  await expectPublishedOnce(draft)
  expect(await reload(draft)).toMatchObject({
    status: "published",
    title: "Brouillon corrigé",
    published_at: NOW,
    ends_at: shift(NOW, 30 * DAY),
    edited_at: NOW,
  })
})

test("AV-03 — F1 : l'auteur publie une programmée pendant que la tâche la publie : elle paraît une fois", async () => {
  const results = await oneAfterTheOther((messages) => publishByAuthor(scheduled, messages), runJob)
  expect(results).toEqual([[live[0]?.public_id], 0])
  await expectPublishedOnce(scheduled)
  expect(await reload(scheduled)).toMatchObject({ status: "published", published_at: NOW, edited_at: null })
})

test("AV-03 — F1 : la tâche publie une programmée pendant que son auteur la publie : elle paraît une fois", async () => {
  const results = await oneAfterTheOther(runJob, (messages) => publishByAuthor(scheduled, messages))
  expect(results).toEqual([1, []])
  await expectPublishedOnce(scheduled)
  expect(await reload(scheduled)).toMatchObject({ status: "published", published_at: shift(NOW, -60_000), edited_at: NOW })
})

test("F2 — la tâche n'écrit que le statut : ce que l'auteur a changé après sa lecture reste", async () => {
  const pool = db()
  const changes = { title: "Programmée corrigée", body: "Nouveau texte.", theme: "mangue" }
  /** Lit l'annonce une fois, puis laisse une autre connexion la changer, validée, avant que le use case n'écrive. */
  class Racing extends MessageRepository {
    #raced = false
    override async findByPublicId(input: { publicId: string }): Promise<Message | null> {
      const message = await super.findByPublicId(input)
      if (!this.#raced) await pool.updateTable("messages").set(changes).where("id", "=", scheduled.id).execute()
      this.#raced = true
      return message
    }
  }
  expect(await runJob(new Racing())).toBe(1)
  expect(await reload(scheduled)).toMatchObject({ status: "published", ...changes })
  await expectPublishedOnce(scheduled)
})
