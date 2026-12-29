import { db } from "@lnclass/db"
import { Message } from "@lnclass/domain/communication/entities/message"
import { ImageHeader } from "@lnclass/domain/shared/image-header"
import { afterEach, beforeAll, beforeEach, describe, expect, vi } from "vitest"
import type { AuthoredMessagesModel, EditAnnouncementModel, NewAnnouncementModel } from "#contracts/communication/authored-messages.ts"
import type { InboxModel } from "#contracts/communication/inboxes.ts"
import authoredMessages from "#server/api/communication/authored-messages.routes.ts"
import inboxes from "#server/api/communication/inboxes.routes.ts"
import files from "#server/api/communication/message-files.routes.ts"
import { configure } from "#server/config.ts"
import { AttachmentStore } from "#server/infrastructure/communication/repositories/attachment-store.ts"
import { setQueue } from "#server/jobs/runner.ts"
import { clientFor, config, expectRights, testApp, type UserRow, upload, withDatabase } from "../../../support/index.ts"
import * as s from "./support.ts"

const NOW = new Date("2026-10-04T12:00:00Z")
const at = (day: number, hour = 8, month = 10) => new Date(Date.UTC(2026, month - 1, day, hour))
const MINE = "/announcements/mine"
withDatabase()
s.testStorage()
beforeAll(() => void testApp([authoredMessages, inboxes, files]))

const writingTeachers = (teacherAnnouncementsEnabled: boolean) =>
  configure({ ...config(), pilotFlags: { ...config().pilotFlags, teacherAnnouncementsEnabled } })
// Les annonces des enseignants sont fermées pendant le pilote ; ces tests les prouvent telles qu'elles reviendront.
beforeEach(() => {
  writingTeachers(true)
  setQueue({ enqueue: async () => true })
  vi.useFakeTimers({ toFake: ["Date"], now: NOW })
})
afterEach(() => {
  configure(null)
  setQueue(null)
  vi.useRealTimers()
})

type Account = Pick<UserRow, "id" | "role">
async function setting() {
  const lauriers = await s.school({ name: "Collège Les Lauriers" })
  const b3 = await s.classroom(lauriers, { name: "3ème B" })
  const c3 = await s.classroom(lauriers, { name: "3ème C" })
  const a3 = await s.classroom(lauriers, { name: "3ème A" })
  return {
    lauriers,
    b3,
    c3,
    a3,
    kouassi: await s.teacher({ school: lauriers, classrooms: [b3, c3] }),
    kamate: await s.schoolAdmin(lauriers),
    fatou: await s.teamMember({ first_name: "Fatou" }),
  }
}
type Setting = Awaited<ReturnType<typeof setting>>
const ours = ({ kamate, lauriers }: Setting, columns: Parameters<typeof s.message>[1] = {}) =>
  s.message(kamate, { school_id: lauriers.id, ...columns })
/** Trois annonces en ligne de la direction, « Réunion parents » la plus ancienne. */
const threeLive = async (context: Setting) => [
  await ours(context, { title: "Réunion parents", published_at: at(1) }),
  await ours(context, { title: "Fiches chapitre 3", published_at: at(3) }),
  await ours(context, { title: "Sortie au musée", published_at: at(4) }),
]

const FIELDS = { title: "Devoirs communs", body: "Ils commencent lundi.", illustration: "info", commit: "publish" }
const publish = async (user: Account, fields: object = {}) => (await clientFor(user)).post("/api/announcements", { ...FIELDS, ...fields })
type FileField = Parameters<typeof upload>[1]
const send = async (user: Account, sent: FileField, fields: Record<string, string> = { audience: "students" }) =>
  (await clientFor(user)).post("/api/announcements", upload({ ...FIELDS, ...fields }, sent))
const change = async (user: Account, publicId: string, fields: object) =>
  (await clientFor(user)).patch(`/api/announcements/${publicId}`, { ...FIELDS, audience: "students", ...fields })
const read = async <T>(user: Account, path: string) => {
  const reply = await (await clientFor(user)).get<T>(path)
  expect(reply.status, path).toBe(200)
  return reply.json
}
const mine = (user: Account, query = "") => read<AuthoredMessagesModel>(user, `/api${MINE}${query}`)
const blank = (user: Account, query = "") => read<NewAnnouncementModel>(user, `/api/announcements/new${query}`)
const edit = (user: Account, publicId: string) => read<EditAnnouncementModel>(user, `/api/announcements/${publicId}/edit`)
const row = (id: number) => db().selectFrom("messages").selectAll().where("id", "=", id).executeTakeFirstOrThrow()
const created = () => db().selectFrom("messages").selectAll().orderBy("id", "desc").limit(1).executeTakeFirstOrThrow()
const count = async (table: "messages" | "active_storage_attachments") =>
  Number((await db().selectFrom(table).select(db().fn.countAll().as("n")).executeTakeFirstOrThrow()).n)
const statuses = async (messages: readonly { id: number }[]) => {
  const found: string[] = []
  for (const { id } of messages) found.push((await row(id)).status)
  return found
}
const back = (message: string, kind = "notice") => ({ status: 200, json: { redirect: MINE, flash: { kind, message } } })
const refused = (errors: Record<string, string>) => ({
  status: 422,
  json: { errors: Object.fromEntries(Object.entries(errors).map(([field, text]) => [field, [text]])) },
})

describe("les droits", () => {
  s.check("AN-06 — un visiteur se connecte, un élève est refusé ; rien n'est écrit", async () => {
    const { public_id } = await ours(await setting())
    const before = await count("messages")
    const expected = { visitor: 401, student: 403 }
    await expectRights(`GET /api${MINE}`, { ...expected, teacher: 200, school_admin: 200, team: 200 })
    await expectRights("GET /api/announcements/new", { ...expected, teacher: 200, school_admin: 200, team: 200 })
    await expectRights("POST /api/announcements", expected, { body: { ...FIELDS, audience: "students" } })
    await expectRights(`GET /api/announcements/${public_id}/edit`, { ...expected, teacher: 404, school_admin: 404, team: 404 })
    await expectRights(
      `PATCH /api/announcements/${public_id}`,
      { ...expected, teacher: 404, school_admin: 404, team: 404 },
      { body: FIELDS },
    )
    expect(await count("messages")).toBe(before)
  })

  s.check("pilote : drapeau éteint, l'enseignant n'écrit rien et revient à « Reçues » ; la direction garde sa page", async () => {
    const { kouassi, kamate, b3 } = await setting()
    writingTeachers(false)
    const client = await clientFor(kouassi)
    const toInbox = { status: 200, json: { redirect: "/announcements" } }
    expect(await client.get(`/api${MINE}`)).toMatchObject(toInbox)
    expect(await client.get("/api/announcements/new")).toMatchObject(toInbox)
    expect(await publish(kouassi, { classroom_public_ids: [b3.public_id] })).toMatchObject(toInbox)
    expect(await count("messages")).toBe(0)
    expect(await mine(kamate)).toEqual({ rows: [], page: 1, pages: 1 })
  })

  s.check("AN-04 — la direction vers un autre établissement, le pays ou « Tous » : refus, rien n'est créé", async () => {
    const { kamate } = await setting()
    const bouake = await s.school({ name: "Lycée de Bouaké" })
    for (const forged of [
      { school_public_id: bouake.public_id, audience: "students" },
      { scope: "national", audience: "students" },
      { audience: "all" },
    ])
      expect((await publish(kamate, forged)).status, JSON.stringify(forged)).toBe(403)
    expect(await count("messages")).toBe(0)
  })

  s.check("AN-06 — l'enseignant vers une classe qui n'est pas la sienne : refus ; sans classe : 422", async () => {
    const { kouassi, a3 } = await setting()
    expect((await publish(kouassi, { classroom_public_ids: [a3.public_id] })).status).toBe(403)
    expect(await publish(kouassi, { classroom_public_ids: [""] })).toMatchObject(
      refused({ classroom_public_ids: "Choisis au moins une de tes classes." }),
    )
    expect(await count("messages")).toBe(0)
  })

  s.check("AN-15 — une autre direction, l'équipe, un enseignant : 404 sur l'annonce d'autrui, inchangée ; inconnue : 404", async () => {
    const context = await setting()
    const message = await ours(context)
    for (const other of [await s.schoolAdmin(context.lauriers), context.fatou, context.kouassi]) {
      const client = await clientFor(other)
      expect((await client.get(`/api/announcements/${message.public_id}/edit`)).status, other.role).toBe(404)
      expect((await change(other, message.public_id, { title: "Piraté" })).status, other.role).toBe(404)
    }
    expect(await row(message.id)).toMatchObject({ title: "Devoirs communs", edited_at: null })
    expect((await (await clientFor(context.kamate)).get("/api/announcements/inconnue/edit")).status).toBe(404)
  })

  s.check("un corps sans aucun champ d'annonce : requête mal formée", async () => {
    const { kamate, fatou } = await setting()
    expect((await (await clientFor(kamate)).post("/api/announcements", { commit: "publish" })).status).toBe(400)
    expect((await (await clientFor(kamate)).post("/api/announcements", { push_requested: "1" })).status).toBe(400)
    expect((await (await clientFor(fatou)).post("/api/announcements", { push_requested: "1" })).status).toBe(403)
    expect((await (await clientFor(kamate)).post("/api/announcements", { title: ["a"] })).status).toBe(400)
  })

  s.check("un titre en liste est ignoré, comme permit : le reste est jugé", async () => {
    const { kamate } = await setting()
    const reply = await publish(kamate, { title: ["a"], audience: "students" })
    expect(reply).toMatchObject({ status: 422, json: { errors: { title: expect.anything() } } })
  })
})

describe("« Mes annonces »", () => {
  s.check("AN-08 — chaque ligne : vignette, destinataires, statut et date ; « Terminée » se déduit de la fin", async () => {
    const context = await setting()
    const rows = {
      scheduled: await ours(context, { title: "Conseil", status: "scheduled", audience: "teachers", published_at: at(5, 10) }),
      published: await ours(context, { published_at: at(3), ends_at: at(2, 0, 11), illustration: "exam", theme: "mangue" }),
      ended: await ours(context, { audience: "school_admins", published_at: at(2, 8, 9), ends_at: at(2, 0) }),
      draft: await ours(context, { status: "draft", published_at: null }),
      archived: await ours(context, { status: "archived", updated_at: at(4, 9) }),
      withdrawn: await ours(context, { status: "withdrawn", withdrawn_at: at(1, 9) }),
    }
    await s.attach(rows.draft.id, "image", s.fixture("photos/photo.png"), "image/png")
    const shown = new Map((await mine(context.kamate)).rows.map((found) => [found.publicId, found]))
    expect(shown.size).toBe(6)
    const line = (key: keyof typeof rows) => shown.get(rows[key].public_id)
    expect(line("published")).toEqual({
      publicId: rows.published.public_id,
      title: "Devoirs communs",
      illustration: "exam",
      status: "published",
      audience: "students",
      schoolName: "Collège Les Lauriers",
      classroomNames: [],
      at: "2026-10-03T08:00:00.000Z",
      lastDay: "2026-11-01",
      theme: "mangue",
      pushRequested: false,
      manageable: true,
    })
    const expected = {
      scheduled: ["teachers", "2026-10-05T10:00:00.000Z", true],
      ended: ["school_admins", "2026-10-02T00:00:00.000Z", false],
      draft: ["students", null, true],
      archived: ["students", "2026-10-04T09:00:00.000Z", false],
      withdrawn: ["students", "2026-10-01T09:00:00.000Z", false],
    } as const
    for (const [status, [audience, date, manageable]] of Object.entries(expected))
      expect(line(status as keyof typeof expected), status).toMatchObject({ status, audience, at: date, manageable })
    expect(line("draft")?.illustration).toBeNull()
  })

  s.check("20 lignes par page, la plus récente d'abord", async () => {
    const { fatou } = await setting()
    for (let index = 0; index < 21; index += 1)
      await s.message(fatou, { audience: "all", title: `Annonce ${index}`, created_at: s.shift(NOW, -index * s.MINUTE) })
    const first = await mine(fatou)
    expect([first.rows.length, first.rows[0]?.title, first.pages]).toEqual([20, "Annonce 0", 2])
    expect(await mine(fatou, "?page=2")).toMatchObject({ page: 2, rows: [{ title: "Annonce 20" }] })
  })
})

describe("le formulaire", () => {
  s.check("l'enseignant : ses classes actives, les valeurs de départ, aucun dessin ni encadré", async () => {
    const { kouassi, b3, c3 } = await setting()
    expect(await blank(kouassi)).toEqual({
      values: {
        title: "",
        body: "",
        scope: null,
        school_public_id: null,
        audience: null,
        classroom_public_ids: [],
        theme: "ciel",
        illustration: "info",
        published_at: null,
        push_requested: false,
      },
      schoolName: "Collège Les Lauriers",
      classrooms: [
        ["3ème B", b3.public_id],
        ["3ème C", c3.public_id],
      ],
      drawings: [],
      departing: [],
    })
  })

  s.check("la direction : son établissement ; l'équipe : le pays, ou l'établissement dont elle vient", async () => {
    const { kamate, fatou, lauriers } = await setting()
    expect(await blank(kamate)).toMatchObject({ schoolName: "Collège Les Lauriers", classrooms: [] })
    expect(await blank(fatou)).toMatchObject({ schoolName: null, values: { school_public_id: null } })
    expect(await blank(fatou, `?school=${lauriers.public_id}`)).toMatchObject({
      schoolName: "Collège Les Lauriers",
      values: { scope: "school", school_public_id: lauriers.public_id },
    })
  })

  s.check("d'une annonce publiée : ses valeurs et ses fichiers", async () => {
    const { kouassi, b3 } = await setting()
    const message = await s.message(kouassi, { title: "Fiches", audience: "classrooms", classrooms: [b3], illustration: "sheets" })
    await s.attach(message.id, "image", s.fixture("photos/photo.png"), "image/png")
    await s.attach(message.id, "audio", s.fixture("audio/trame.mp3"), "audio/mpeg")
    expect(await edit(kouassi, message.public_id)).toMatchObject({
      values: { title: "Fiches", illustration: "sheets", classroom_public_ids: [b3.public_id] },
      announcement: { publicId: message.public_id, published: true, image: true, audio: true },
    })
  })

  s.check("d'une annonce programmée de l'équipe pour un établissement : sa date et sa portée", async () => {
    const { fatou, lauriers } = await setting()
    const published_at = new Date("2026-10-10T07:30:00Z")
    const message = await s.message(fatou, { status: "scheduled", school_id: lauriers.id, audience: "teachers", published_at })
    expect(await edit(fatou, message.public_id)).toMatchObject({
      values: { published_at: "2026-10-10T07:30", scope: "school", audience: "teachers" },
      schoolName: "Collège Les Lauriers",
      announcement: { published: false, image: false, audio: false },
    })
  })

  s.check("AN-19 — archivée, l'annonce est figée : son formulaire et sa modification renvoient à « Mes annonces »", async () => {
    const context = await setting()
    const { id, public_id } = await ours(context, { status: "archived" })
    const frozen = back("Cette annonce est archivée ou retirée : elle ne peut plus être modifiée.", "alert")
    expect(await (await clientFor(context.kamate)).get(`/api/announcements/${public_id}/edit`)).toMatchObject(frozen)
    expect(await change(context.kamate, public_id, { title: "Republiée" })).toMatchObject(frozen)
    expect(await row(id)).toMatchObject({ status: "archived", title: "Devoirs communs" })
  })

  s.check("AV-08 — les dessins de l'équipe, par date d'ajout, sans les retirés", async () => {
    const { kouassi, fatou } = await setting()
    const bus = await s.illustration("Bus scolaire", fatou, { created_at: s.shift(NOW, -s.DAY) })
    const cantine = await s.illustration("Cantine", fatou, { created_at: s.shift(NOW, -2 * s.DAY) })
    await s.illustration("Retirée", fatou, { retired_at: s.shift(NOW, -s.HOUR) })
    const { drawings } = await blank(kouassi)
    expect(drawings).toMatchObject([
      { publicId: cantine.public_id, name: "Cantine", viewBox: "0 0 64 64", shapes: [{ name: "rect" }] },
      { publicId: bus.public_id, name: "Bus scolaire" },
    ])
  })

  s.check("AV-10 — un dessin retiré reste offert, en dernier, à l'annonce qui le porte, et à elle seule", async () => {
    const context = await setting()
    const bus = await s.illustration("Bus scolaire", context.fatou, { created_at: s.shift(NOW, -s.DAY), retired_at: NOW })
    const cantine = await s.illustration("Cantine", context.fatou)
    const message = await ours(context, { illustration: null, illustration_id: bus.id })
    const form = await edit(context.kamate, message.public_id)
    expect(form.values.illustration).toBe(bus.public_id)
    expect(form.drawings.map(({ publicId }) => publicId)).toEqual([cantine.public_id, bus.public_id])
    const reply = await change(context.kamate, message.public_id, { body: "Samedi.", illustration: bus.public_id })
    expect(reply).toMatchObject(back("Annonce modifiée."))
    expect(await row(message.id)).toMatchObject({ illustration: null, illustration_id: bus.id, body: "Samedi." })
    expect((await blank(context.kamate)).drawings).toMatchObject([{ publicId: cantine.public_id }])
  })

  s.check("AV-06 — les annonces qu'une parution archiverait, la plus ancienne d'abord ; aucune à deux en ligne", async () => {
    const context = await setting()
    const { kamate } = context
    const departing = async () => (await blank(kamate)).departing
    const [oldest] = await threeLive(context)
    expect(await departing()).toEqual(["Réunion parents"])
    const cantine = await ours(context, { title: "Cantine", published_at: at(2) })
    expect(await departing()).toEqual(["Réunion parents", "Cantine"])
    await ours(context, { title: "Chorale", published_at: at(4, 9) })
    expect(await departing()).toEqual(["Réunion parents", "Cantine", "Fiches chapitre 3"])
    await db()
      .updateTable("messages")
      .set({ status: "archived" })
      .where("id", "in", [oldest?.id ?? 0, cantine.id])
      .execute()
    await db().updateTable("messages").set({ status: "archived" }).where("title", "=", "Chorale").execute()
    expect(await departing()).toEqual([])
  })

  s.check("AV-06 — l'encadré vaut pour un brouillon et une programmée, jamais pour une publiée", async () => {
    const context = await setting()
    const [live] = await threeLive(context)
    const draft = await ours(context, { status: "draft", published_at: null })
    const scheduled = await ours(context, { status: "scheduled", published_at: at(10) })
    const departing = async (publicId: string | undefined) => (await edit(context.kamate, publicId ?? "")).departing
    expect(await departing(draft.public_id)).toEqual(["Réunion parents"])
    expect(await departing(scheduled.public_id)).toEqual(["Réunion parents"])
    expect(await departing(live?.public_id)).toEqual([])
  })
})

describe("publier", () => {
  s.check("AN-01 — l'équipe, pour tout le pays et pour tous ; journalisée", async () => {
    const { fatou } = await setting()
    const reply = await publish(fatou, { title: "Rentrée numérique", scope: "national", audience: "all" })
    expect(reply).toMatchObject(back("Annonce publiée."))
    const message = await created()
    expect(message).toMatchObject({
      title: "Rentrée numérique",
      status: "published",
      audience: "all",
      school_id: null,
      author_id: fatou.id,
    })
    const audits = await db().selectFrom("audit_events").select(["action", "actor_id", "subject_id"]).execute()
    expect(audits).toEqual([{ action: "message.published", actor_id: fatou.id, subject_id: message.id }])
  })

  s.check("AN-02, AN-03 — l'équipe pour un établissement ; la direction pour le sien", async () => {
    const { fatou, kamate, lauriers } = await setting()
    await publish(fatou, { scope: "school", school_public_id: lauriers.public_id, audience: "students" })
    expect(await created()).toMatchObject({ school_id: lauriers.id, audience: "students", author_id: fatou.id })
    expect(await publish(kamate, { audience: "students" })).toMatchObject(back("Annonce publiée."))
    expect(await created()).toMatchObject({ school_id: lauriers.id, audience: "students", author_id: kamate.id })
  })

  s.check("AN-05 — l'enseignant pour deux classes", async () => {
    const { kouassi, lauriers, b3, c3 } = await setting()
    await publish(kouassi, { classroom_public_ids: ["", b3.public_id, c3.public_id] })
    const message = await created()
    expect(message).toMatchObject({ audience: "classrooms", school_id: lauriers.id })
    const targets = await db().selectFrom("message_classrooms").select("classroom_id").where("message_id", "=", message.id).execute()
    expect(targets.map((target) => target.classroom_id).sort()).toEqual([b3.id, c3.id].sort())
    expect((await mine(kouassi)).rows[0]?.classroomNames).toEqual(["3ème B", "3ème C"])
  })

  s.check("PN-D7 à PN-D9 — « Prévenir les élèves » : l'équipe seule, et pour des élèves", async () => {
    const { fatou, kamate, kouassi, b3 } = await setting()
    const asked = async (user: Account, fields: object) => {
      await publish(user, fields)
      return (await created()).push_requested
    }
    expect(await asked(fatou, { scope: "national", audience: "students", push_requested: "1" })).toBe(true)
    expect((await mine(fatou)).rows[0]?.pushRequested).toBe(true)
    expect(await asked(fatou, { scope: "national", audience: "all" })).toBe(false)
    expect(await asked(fatou, { scope: "national", audience: "teachers", push_requested: "1" })).toBe(false)
    expect(await asked(kouassi, { classroom_public_ids: [b3.public_id], push_requested: "1" })).toBe(false)
    expect(await asked(kamate, { audience: "students", push_requested: "1" })).toBe(false)
  })

  s.check("PN-D10 — le formulaire dit ce qui a été choisi à la publication", async () => {
    const { fatou } = await setting()
    const warned = await s.message(fatou, { push_requested: true })
    expect(await edit(fatou, warned.public_id)).toMatchObject({ values: { push_requested: true }, announcement: { published: true } })
  })

  s.check("chaque erreur sous son champ ; rien n'est créé", async () => {
    const { kamate, fatou } = await setting()
    const invalid = { audience: "teachers", title: "a".repeat(61), body: "", published_at: "2026-10-03T08:00" }
    expect(await publish(kamate, invalid)).toMatchObject(
      refused({
        title: "Le titre compte 60 caractères au plus.",
        body: "Saisissez le texte de l'annonce.",
        published_at: "Choisissez une date à venir, ou laissez vide pour publier dès l'envoi.",
      }),
    )
    expect(await publish(kamate, { audience: "students", theme: "rose" })).toMatchObject(
      refused({ theme: "Choisissez un thème de la liste." }),
    )
    const retired = await s.illustration("Bus scolaire", fatou, { retired_at: s.shift(NOW, -s.DAY) })
    expect(await publish(kamate, { audience: "students", illustration: retired.public_id })).toMatchObject(
      refused({ illustration: "Choisissez une illustration de la bibliothèque." }),
    )
    expect(await count("messages")).toBe(0)
  })

  s.check("une date à venir programme ; un brouillon s'enregistre", async () => {
    const { kamate } = await setting()
    const scheduled = (published_at: string) => publish(kamate, { audience: "teachers", published_at })
    expect(await scheduled("2026-10-05T10:00")).toMatchObject(back("Annonce programmée pour le 5 oct. à 10:00."))
    expect((await created()).status).toBe("scheduled")
    expect(await scheduled("2026-11-01T10:00")).toMatchObject(back("Annonce programmée pour le 1ᵉʳ nov. à 10:00."))
    expect(await publish(kamate, { audience: "teachers", commit: "draft" })).toMatchObject(back("Brouillon enregistré."))
    expect((await created()).status).toBe("draft")
  })

  s.check("AV-02 — une fin forgée est ignorée : 30 jours", async () => {
    const { kamate } = await setting()
    await publish(kamate, { audience: "students", visible_until: "2026-12-31" })
    expect(await created()).toMatchObject({ published_at: NOW, ends_at: s.shift(NOW, Message.DURATION) })
    expect(Message.DURATION).toBe(30 * s.DAY)
  })

  s.check("AV-07, AV-08 — le thème et le dessin de l'équipe s'écrivent, et se relisent dans la liste", async () => {
    const context = await setting()
    const bus = await s.illustration("Bus scolaire", context.fatou)
    await publish(context.kamate, { audience: "students", illustration: bus.public_id, theme: "nuit" })
    const message = await created()
    expect(message).toMatchObject({ illustration: null, illustration_id: bus.id, theme: "nuit" })
    expect((await edit(context.kamate, message.public_id)).values).toMatchObject({ illustration: bus.public_id, theme: "nuit" })
    expect((await mine(context.kamate)).rows[0]).toMatchObject({ theme: "nuit", illustration: { viewBox: "0 0 64 64" } })
  })

  s.check("AV-03, AV-06 — la 4ᵉ archive la plus ancienne, et le message la nomme", async () => {
    const context = await setting()
    const live = await threeLive(context)
    expect(await publish(context.kamate, { audience: "students" })).toMatchObject(
      back("Annonce publiée. « Réunion parents » est archivée."),
    )
    expect(await statuses(live)).toEqual(["archived", "published", "published"])
  })

  s.check("AV-06 — le message nomme chaque annonce archivée", async () => {
    const context = await setting()
    const live = [...(await threeLive(context)), await ours(context, { title: "Cantine", published_at: at(4, 9) })]
    expect(await publish(context.kamate, { audience: "students" })).toMatchObject(
      back("Annonce publiée. « Réunion parents » et « Fiches chapitre 3 » sont archivées."),
    )
    expect(await statuses(live)).toEqual(["archived", "archived", "published", "published"])
  })

  s.check("AV-06 — programmer, enregistrer un brouillon ou modifier n'archive rien", async () => {
    const context = await setting()
    const live = await threeLive(context)
    const { kamate } = context
    await publish(kamate, { audience: "students", published_at: "2026-10-05T10:00" })
    await publish(kamate, { audience: "students", commit: "draft" })
    expect(await change(kamate, live[2]?.public_id ?? "", { title: "Sortie" })).toMatchObject(back("Annonce modifiée."))
    expect(await statuses(live)).toEqual(["published", "published", "published"])
  })
})

describe("modifier", () => {
  s.check("AN-14, AV-02 — une publiée revient chez qui l'avait masquée, notée modifiée ; sa fin ne bouge pas", async () => {
    const { kouassi, b3 } = await setting()
    const awa = await s.student(b3.id)
    const message = await s.message(kouassi, { audience: "classrooms", classrooms: [b3] })
    await s.dismiss(message.id, awa.id)
    const sent = {
      audience: undefined,
      body: "Chapitre 4 en ligne.",
      visible_until: "2026-12-30",
      classroom_public_ids: ["", b3.public_id],
    }
    expect(await change(kouassi, message.public_id, sent)).toMatchObject(back("Annonce modifiée."))
    expect(await row(message.id)).toMatchObject({ body: "Chapitre 4 en ligne.", edited_at: NOW, ends_at: message.ends_at })
    const { cards } = await read<InboxModel>(awa, "/api/announcements")
    expect(cards).toMatchObject([{ body: "Chapitre 4 en ligne.", dismissed: false }])
  })

  s.check("un brouillon publié l'est maintenant, et archive la plus ancienne", async () => {
    const context = await setting()
    await threeLive(context)
    const draft = await ours(context, { status: "draft", published_at: null })
    expect(await change(context.kamate, draft.public_id, { title: "Fête" })).toMatchObject(
      back("Annonce publiée. « Réunion parents » est archivée."),
    )
    expect(await row(draft.id)).toMatchObject({ status: "published", published_at: NOW })
  })

  s.check("un titre vide : 422, l'annonce inchangée", async () => {
    const context = await setting()
    const message = await ours(context)
    expect(await change(context.kamate, message.public_id, { title: "" })).toMatchObject(refused({ title: "Saisissez un titre." }))
    expect((await row(message.id)).title).toBe("Devoirs communs")
  })
})

describe("les fichiers", () => {
  const MP3 = s.fixture("audio/trame.mp3")
  const bytes = (...parts: (Uint8Array | string)[]) =>
    new Uint8Array(Buffer.concat(parts.map((part) => Buffer.from(part as string, "latin1"))))
  const NOT_AUDIO = "Ce fichier n'est pas accepté. Exportez l'enregistrement en MP3 ou M4A."
  const TOO_LONG = "Cet audio dure 11,1 s : 10 secondes au plus. Raccourcissez l'enregistrement."

  s.check(
    "AN-18, LA-2, LA-3, M8 — un fichier faux, trop lourd, trop long ou illisible : 422 sous le champ, rien d'enregistré",
    async () => {
      const { kamate } = await setting()
      const cases: [field: "image" | "audio", name: string, type: string, sent: Uint8Array, message: string][] = [
        ["image", "affiche.png", "image/png", s.fixture("photos/document.pdf"), "Ce fichier n'est pas accepté."],
        [
          "image",
          "photo.png",
          "image/png",
          bytes("\x89PNG\r\n\x1A\n", new Uint8Array(3 * 1024 * 1024)),
          "Ce fichier est trop lourd (2 Mo au plus).",
        ],
        ["audio", "message.wav", "audio/wav", bytes("RIFF\x24\x08\x00\x00WAVEfmt "), NOT_AUDIO],
        ["audio", "message.mp3", "audio/mpeg", bytes(MP3, new Uint8Array(12 * 1024 * 1024)), "Ce fichier est trop lourd (1 Mo au plus)."],
        ["audio", "duree-11s.mp3", "audio/mpeg", s.fixture("audio/duree-11s.mp3"), TOO_LONG],
        ["audio", "duree-11s.m4a", "audio/mpeg", s.fixture("audio/duree-11s.m4a"), TOO_LONG],
        [
          "audio",
          "message.mp3",
          "audio/mpeg",
          bytes(MP3, "\x01\x02\x03", MP3),
          "La durée de cet audio ne se lit pas. Exportez l'enregistrement en MP3 ou M4A.",
        ],
        ["audio", "enregistrement.amr", "audio/amr", s.fixture("audio/enregistrement.amr"), NOT_AUDIO],
      ]
      for (const [field, name, type, sent, message] of cases)
        expect(await send(kamate, { [field]: { bytes: sent, name, type } }), `${name} ${message}`).toMatchObject(
          refused({ [field]: message }),
        )
      expect([await count("messages"), await count("active_storage_attachments")]).toEqual([0, 0])
    },
  )

  const attached = () =>
    db()
      .selectFrom("active_storage_attachments")
      .innerJoin("active_storage_blobs", "active_storage_blobs.id", "active_storage_attachments.blob_id")
      .select(["active_storage_attachments.name", "content_type", "filename"])
      .orderBy("active_storage_attachments.name")
      .execute()

  s.check("AN-18, LA-3 — une image PNG et un audio de 9 s sont rangés avec l'annonce", async () => {
    const { kamate } = await setting()
    const reply = await send(kamate, {
      image: { bytes: s.fixture("photos/photo.png"), name: "affiche.png", type: "image/png" },
      audio: { bytes: s.fixture("audio/duree-9s.m4a"), name: "9s.m4a", type: "audio/mp4" },
    })
    expect(reply).toMatchObject(back("Annonce publiée."))
    expect(await attached()).toMatchObject([
      { name: "audio", content_type: "audio/mp4" },
      { name: "image", content_type: "image/png" },
    ])
    expect((await mine(kamate)).rows[0]?.illustration).toBeNull()
  })

  s.check("AV-12 — l'enregistrement d'un téléphone (M4A 3gp4), rangé et servi en audio/mp4", async () => {
    const { kouassi, b3 } = await setting()
    const recording = s.fixture("audio/marque-3gp4.m4a")
    const reply = await send(
      kouassi,
      { audio: { bytes: recording, name: "Enregistrement 12.m4a", type: "audio/x-m4a" } },
      { "classroom_public_ids[]": b3.public_id },
    )
    expect(reply).toMatchObject(back("Annonce publiée."))
    expect(await attached()).toEqual([{ name: "audio", content_type: "audio/mp4", filename: "audio.m4a" }])
    const served = await (await clientFor(await s.student(b3.id))).get(`/announcements/${(await created()).public_id}/audio`)
    expect([served.status, served.headers.get("Content-Type"), served.text]).toEqual([
      200,
      "audio/mp4",
      new TextDecoder().decode(recording),
    ])
  })

  s.check("ADR-0060 — la photo d'un téléphone perd ses Exif", async () => {
    const { kamate } = await setting()
    const photo = s.fixture("photos/photo_exif.jpg")
    expect(ImageHeader.read(photo)?.metadata).toBe(true)
    await send(kamate, { image: { bytes: photo, name: "photo.jpg", type: "image/jpeg" } })
    const file = await new AttachmentStore().read({ messageId: (await created()).id, kind: "image" })
    expect(ImageHeader.read(file?.data ?? new Uint8Array())?.metadata).toBe(false)
  })

  s.check("une case cochée retire l'image et l'audio ; un texte à la place d'un fichier vaut aucun fichier", async () => {
    const context = await setting()
    const message = await ours(context)
    await s.attach(message.id, "image", s.fixture("photos/photo.png"), "image/png")
    await s.attach(message.id, "audio", MP3, "audio/mpeg")
    await change(context.kamate, message.public_id, { image: "texte" })
    expect(await attached()).toHaveLength(2)
    await change(context.kamate, message.public_id, { remove_image: "1", remove_audio: "1" })
    expect(await attached()).toEqual([])
  })
})
