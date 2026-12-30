import { db, transaction } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { Course } from "@lnclass/domain/catalog/entities/course"
import { Account } from "@lnclass/domain/crm/entities/account"
import { Contact } from "@lnclass/domain/crm/entities/contact"
import { FollowUp } from "@lnclass/domain/crm/entities/follow-up"
import { Generation } from "@lnclass/domain/crm/entities/generation"
import { School } from "@lnclass/domain/school/entities/school"
import { expect, it } from "vitest"
import { CourseRepository } from "#server/infrastructure/catalog/repositories/course-repository.ts"
import { TaxonomyRepository } from "#server/infrastructure/catalog/repositories/taxonomy-repository.ts"
import { AccountRepository } from "#server/infrastructure/crm/repositories/account-repository.ts"
import { ContactRepository } from "#server/infrastructure/crm/repositories/contact-repository.ts"
import { FollowUpRepository } from "#server/infrastructure/crm/repositories/follow-up-repository.ts"
import { GenerationRepository } from "#server/infrastructure/crm/repositories/generation-repository.ts"
import { InteractionRepository } from "#server/infrastructure/crm/repositories/interaction-repository.ts"
import { DrenaRepository } from "#server/infrastructure/school/repositories/drena-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { AT, person, secondWaitsForFirst, withDatabase } from "../../identity/repositories/support.ts"

// Vraies transactions concurrentes : jamais dans inRollback, qui tient tout sur une seule connexion.
const [schools, drenas, taxonomy, courses] = [
  new SchoolRepository(),
  new DrenaRepository(),
  new TaxonomyRepository(),
  new CourseRepository(),
]
const conflict = (reason: string) => ({ ok: false, code: "conflict", errors: { base: [reason] } })
const isThere = async (table: "schools" | "drenas" | "levels" | "series" | "materials" | "classrooms", id: number) =>
  (await db().selectFrom(table).select("id").where("id", "=", id).execute()).length === 1

withDatabase()

it("un enseignant rattaché pendant la suppression de l'établissement : refus propre, rien ne part", async () => {
  const [school, teacher] = [await create("schools"), await person("teacher")]
  const classroom = await create("classrooms", { school_id: school.id })
  const refused = await secondWaitsForFirst(
    () => create("teacher_schools", { teacher_id: teacher.id, school_id: school.id }),
    // Le use case valide sa transaction même sur un refus : la classe ne doit pas être partie pour autant.
    () => transaction(() => schools.deleteIfUnreferenced({ id: school.id })),
  )
  expect(refused).toEqual(conflict("referenced"))
  expect(await isThere("schools", school.id)).toBe(true)
  expect(await isThere("classrooms", classroom.id)).toBe(true)
})

it("un établissement créé pendant la suppression de sa DRENA : refus propre", async () => {
  const drena = await create("drenas")
  const refused = await secondWaitsForFirst(
    () => create("schools", { drena_id: drena.id }),
    () => transaction(() => drenas.delete({ id: drena.id })),
  )
  expect(refused).toEqual(conflict("has_schools"))
  expect(await isThere("drenas", drena.id)).toBe(true)
})

it.each([
  ["niveau", "levels", "level_id", "deleteLevel"],
  ["série", "series", "series_id", "deleteSeries"],
  ["matière", "materials", "material_id", "deleteMaterial"],
] as const)("une leçon créée pendant la suppression de sa taxonomie (%s) : refus propre", async (_label, table, column, remove) => {
  const { id } = await create(table)
  const refused = await secondWaitsForFirst(
    () => create("courses", { [column]: id }),
    () => transaction(() => taxonomy[remove]({ id })),
  )
  expect(refused).toEqual(conflict("referenced"))
  expect(await isThere(table, id)).toBe(true)
})

it("une leçon, un couple ou un établissement écrit sur un parent supprimé au même instant : refus propre", async () => {
  const [level, series, material, drena, author] = [
    await create("levels"),
    await create("series"),
    await create("materials"),
    await create("drenas"),
    await person("team"),
  ]
  const course = (ids: { levelId: number; materialId: number }) =>
    courses.create({ course: new Course({ name: "Les suites", status: "draft", authorId: author.id, seriesId: null, ...ids }) })
  const kept = { levelId: (await create("levels")).id, materialId: (await create("materials")).id }

  expect(
    await secondWaitsForFirst(
      () => taxonomy.deleteMaterial({ id: material.id }),
      () => course({ ...kept, materialId: material.id }),
    ),
  ).toEqual({ ok: false, code: "invalid", errors: { material_slug: ["inclusion"] } })
  expect(
    await secondWaitsForFirst(
      () => taxonomy.deleteSeries({ id: series.id }),
      () => taxonomy.link({ levelId: kept.levelId, seriesId: series.id, at: AT }),
    ),
  ).toMatchObject({ ok: false, code: "not_found" })
  expect(
    await secondWaitsForFirst(
      () => taxonomy.deleteLevel({ id: level.id }),
      () => course({ ...kept, levelId: level.id }),
    ),
  ).toEqual({ ok: false, code: "invalid", errors: { level_slug: ["inclusion"] } })
  const school = new School({
    name: "Lycée",
    schoolType: "public",
    cycle: "both",
    status: "active",
    schoolCode: "k7m4qz",
    drenaId: drena.id,
  })
  expect(
    await secondWaitsForFirst(
      () => drenas.delete({ id: drena.id }),
      () => schools.create({ school }),
    ),
  ).toEqual({ ok: false, code: "invalid", errors: { drena_public_id: ["inclusion"] } })
})

type Subject = { schoolId: number; userId: number }
const contact = ({ schoolId, userId }: Subject) =>
  new Contact({
    publicId: null,
    schoolId,
    fullName: "Mme Kouassi",
    position: "director",
    phone: null,
    note: null,
    createdById: userId,
    archivedAt: null,
  })
const followUp = ({ schoolId, userId }: Subject) =>
  new FollowUp({
    publicId: null,
    schoolId,
    assigneeId: userId,
    dueOn: "2026-11-10",
    reason: "Rappeler",
    status: "open",
    doneAt: null,
    doneById: null,
    createdById: userId,
    interactionId: null,
  })
const generation = ({ schoolId, userId }: Subject) =>
  new Generation({
    publicId: null,
    schoolId,
    kind: "briefing",
    status: "pending",
    requestedById: userId,
    followUpId: null,
    inputFingerprint: "abc",
    content: null,
    errorCode: null,
    model: null,
    inputTokens: null,
    outputTokens: null,
    durationMs: null,
  })

it.each<[string, (subject: Subject) => Promise<unknown>]>([
  [
    "le suivi",
    ({ schoolId, userId }) =>
      new AccountRepository().save({
        account: new Account({ schoolId, stage: "prospect", ownerId: userId, lostReason: null, stageChangedAt: null }),
      }),
  ],
  ["un contact", (subject) => new ContactRepository().create({ contact: contact(subject) })],
  ["une relance", (subject) => new FollowUpRepository().create({ followUp: followUp(subject) })],
  ["un briefing", (subject) => new GenerationRepository().createPending({ generation: generation(subject) })],
  [
    "un échange",
    ({ schoolId, userId }) =>
      new InteractionRepository().create({
        interaction: {
          publicId: null,
          schoolId,
          authorId: userId,
          kind: "call",
          occurredAt: AT,
          contactId: null,
          contactName: null,
          outcome: "positive",
          nextStep: null,
          note: "Vu",
          source: "manual",
        },
      }),
  ],
])("%s d'un établissement supprimé au même instant : introuvable, jamais une erreur", async (_label, write) => {
  const subject = { schoolId: (await create("schools")).id, userId: (await person("team")).id }
  const refused = await secondWaitsForFirst(
    () => schools.deleteIfUnreferenced({ id: subject.schoolId }),
    () => transaction(() => write(subject)),
  )
  expect(refused).toMatchObject({ ok: false, code: "not_found" })
  expect(await isThere("schools", subject.schoolId)).toBe(false)
})
