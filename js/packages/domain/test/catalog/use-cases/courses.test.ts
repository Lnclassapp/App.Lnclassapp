import { beforeEach, describe, expect, it } from "vitest"
import { CourseInput } from "../../../src/catalog/dtos/course-input.ts"
import type { Course } from "../../../src/catalog/entities/course.ts"
import { StudentActivity } from "../../../src/catalog/entities/student-activity.ts"
import { ManageContentPolicy } from "../../../src/catalog/policies/manage-content-policy.ts"
import { type CourseRepositoryPort, courseKey, type DeletedCourseCounts } from "../../../src/catalog/ports/course-repository-port.ts"
import { ArchiveCourse } from "../../../src/catalog/use-cases/archive-course.ts"
import { CreateCourse } from "../../../src/catalog/use-cases/create-course.ts"
import { DeleteCourse } from "../../../src/catalog/use-cases/delete-course.ts"
import { PublishCourse } from "../../../src/catalog/use-cases/publish-course.ts"
import { UpdateCourse } from "../../../src/catalog/use-cases/update-course.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import { FakeAuditLog, FakeTransaction, stub, student, teacher, team } from "../../school/fakes.ts"
import { codeOf, course, errorsOf, first, NOW, okValue, outcome, taxonomyPort } from "../fakes.ts"

type Fields = { [Key in keyof NonNullable<ConstructorParameters<typeof CourseInput>[0]>]?: string | null }

const policy = new ManageContentPolicy()
const contentTeam = team("content")
const TLE = 7
const SERIES_C = 104
const SERIES_D = 105
const place = ({ levelId, seriesId, materialId }: Course) => [levelId, seriesId, materialId]

describe("CreateCourse", () => {
  let created: Course[]
  const create = ({ actor = contentTeam, ...fields }: Fields & { actor?: Actor | null } = {}) => {
    // Comme l'index unique de la table : un nom par niveau, matière et série. « Optique » existe déjà en Tle D, physique-chimie.
    const courses = stub<CourseRepositoryPort>({
      existingKeys: async () => new Set([courseKey("Optique", { levelId: TLE, materialId: 201, seriesId: SERIES_D })]),
      create: async ({ course: item }) => {
        if (item.name === "Déjà pris ailleurs") return failure("conflict", { name: ["taken"] })
        created.push(item)
        return success(item)
      },
    })
    const dto = new CourseInput({
      name: "Génétique et évolution",
      subtitle: "Du gène à l'espèce",
      levelSlug: "tle",
      seriesSlug: "d",
      materialSlug: "physique-chimie",
      content: "<div><strong>ADN</strong></div>",
      ...fields,
    })
    return new CreateCourse({ courses, taxonomy: taxonomyPort(), policy }).call({ actor, dto })
  }

  beforeEach(() => {
    created = []
  })

  it("l'équipe crée un cours en brouillon, dont elle est l'autrice, nom gardé sans changement de casse", async () => {
    const result = okValue(await create({ name: "génétique  et Évolution" }))

    expect(created).toHaveLength(1)
    expect(result).toBe(created[0])
    expect([result.name, result.subtitle, result.status, result.authorId]).toEqual([
      "génétique et Évolution",
      "Du gène à l'espèce",
      "draft",
      7,
    ])
    expect(place(result)).toEqual([TLE, SERIES_D, 201])
    expect(result.content).toBe("<div><strong>ADN</strong></div>")
  })

  it("un cours sans série est permis", async () => {
    expect(okValue(await create({ seriesSlug: "" })).seriesId).toBeNull()
  })

  it("hors de l'équipe : forbidden, rien n'est écrit, avant même de lire la saisie", async () => {
    expect(codeOf(await create({ actor: teacher() }))).toBe("forbidden")
    expect(codeOf(await create({ actor: null, name: "" }))).toBe("forbidden")
    expect(created).toEqual([])
  })

  it("une saisie invalide donne invalid, avec les erreurs du formulaire", async () => {
    const result = await create({ name: "", materialSlug: null })

    expect([codeOf(result), Object.keys(errorsOf(result))]).toEqual(["invalid", ["name", "material_slug"]])
    expect(created).toEqual([])
  })

  it.each([
    [
      "niveau, matière et série inconnus",
      { levelSlug: "7eme", materialSlug: "latin", seriesSlug: "z" },
      { level_slug: ["inclusion"], material_slug: ["inclusion"], series_slug: ["inclusion"] },
    ],
    ["série non ouverte en 2nde", { levelSlug: "2nde", seriesSlug: "d" }, { series_slug: ["not_allowed"] }],
    ["série au premier cycle", { levelSlug: "6eme", seriesSlug: "a" }, { series_slug: ["not_allowed"] }],
    ["la série n'est pas éprouvée contre un niveau absent", { levelSlug: "7eme" }, { level_slug: ["inclusion"] }],
  ])("référentiel refusé : %s", async (_, fields, errors) => {
    expect(outcome(await create(fields))).toEqual(["invalid", errors])
    expect(created).toEqual([])
  })

  it("un nom qui ne diffère que par la casse, les accents ou les espaces est pris, au même niveau, matière et série", async () => {
    for (const name of [" OPTIQUE ", "Óptique", "Op tique", "Optique"]) {
      expect(outcome(await create({ name })), name).toEqual(["conflict", { name: ["taken"] }])
    }
    expect(created).toEqual([])
    expect(outcome(await create({ name: "optique", seriesSlug: "" })), "sans série, ce n'est pas le même cours").toBe("ok")
  })

  it("le conflit de l'index unique remonte tel quel", async () => {
    expect(outcome(await create({ name: "Déjà pris ailleurs" }))).toEqual(["conflict", { name: ["taken"] }])
  })
})

describe("UpdateCourse", () => {
  const PUBLISHED_AT = new Date("2026-09-20T08:00:00Z")
  const ASSIGNED = ["conflict", { level_slug: ["assigned_elsewhere"] }]
  const genetics = course({
    id: 3,
    slug: "genetique",
    name: "Génétique",
    subtitle: "Ancien",
    levelId: TLE,
    seriesId: SERIES_D,
    authorId: 9,
    status: "published",
    publishedAt: PUBLISHED_AT,
    content: "<p>Ancien</p>",
  })
  const optics = course({ id: 4, slug: "optique", name: "Optique", levelId: 6, seriesId: SERIES_C })

  let stored: Course[]
  let assigned: [number, number | null][]
  let updated: Course[]
  let levelReads: number
  const assignedTo = (pairs: [number, number | null][], item = genetics) => {
    stored = [item]
    assigned = pairs
  }
  const update = ({ slug = "genetique", actor = contentTeam, ...fields }: Fields & { slug?: string; actor?: Actor | null } = {}) => {
    const courses = stub<CourseRepositoryPort>({
      findBySlug: async (input) => stored.find((item) => item.slug === input.slug) ?? null,
      existingKeys: async () => new Set(stored.map((item) => courseKey(item.name, item))),
      // Une paire (niveau, série) par classe où un exercice du cours est assigné.
      assignedClassroomLevels: async () => {
        levelReads += 1
        return assigned
      },
      update: async ({ course: item }) => {
        updated.push(item)
        return success(item)
      },
    })
    const dto = new CourseInput({
      name: "Génétique et évolution",
      subtitle: "",
      levelSlug: "1ere",
      seriesSlug: "c",
      materialSlug: "physique-chimie",
      content: "<div>Nouveau</div>",
      ...fields,
    })
    return new UpdateCourse({ courses, taxonomy: taxonomyPort(), policy }).call({ actor, slug, dto })
  }

  beforeEach(() => {
    stored = [genetics, optics]
    assigned = []
    updated = []
    levelReads = 0
  })

  it("modifier un cours change sa saisie ; slug, statut, auteur et dates restent", async () => {
    expect(outcome(await update())).toBe("ok")

    const item = first(updated)
    expect([item.id, item.slug, item.status, item.authorId, item.publishedAt]).toEqual([3, "genetique", "published", 9, PUBLISHED_AT])
    expect([item.name, item.subtitle, item.content]).toEqual(["Génétique et évolution", null, "<div>Nouveau</div>"])
    expect(place(item)).toEqual([6, SERIES_C, 201])
  })

  it("hors de l'équipe : forbidden, sans rien lire ni écrire ; un cours inconnu : not_found", async () => {
    expect(codeOf(await update({ actor: student() }))).toBe("forbidden")
    expect(codeOf(await update({ actor: null, slug: "inconnu" }))).toBe("forbidden")
    expect(codeOf(await update({ slug: "inconnu" }))).toBe("not_found")
    expect(updated).toEqual([])
  })

  it("une saisie invalide, ou une série non ouverte au niveau, donne invalid", async () => {
    const result = await update({ name: " " })

    expect([codeOf(result), Object.keys(errorsOf(result))]).toEqual(["invalid", ["name"]])
    expect(outcome(await update({ levelSlug: "2nde", seriesSlug: "d" }))).toEqual(["invalid", { series_slug: ["not_allowed"] }])
    expect(updated).toEqual([])
  })

  it("le nom d'un autre cours est pris, même à la casse, aux accents ou aux espaces près", async () => {
    for (const name of ["Optique", " ÓP tique"]) {
      expect(outcome(await update({ name })), name).toEqual(["conflict", { name: ["taken"] }])
    }
    expect(updated).toEqual([])
  })

  it("un cours peut changer la casse, les accents ou les espaces de son propre nom", async () => {
    expect(outcome(await update({ name: "GENETIQUE", levelSlug: "tle", seriesSlug: "d" }))).toBe("ok")
  })

  // ADR-0075 / RE-27 : le cours de Tle D est assigné à des classes.
  it.each([
    ["niveau", { levelSlug: "3eme", seriesSlug: "" }],
    ["série", { levelSlug: "tle", seriesSlug: "c" }],
    ["niveau et série", {}],
  ])("RE-27 : sortir un cours assigné de sa classe (%s) donne conflict, sans rien écrire", async (_, fields) => {
    assignedTo([[TLE, SERIES_D]])

    expect(outcome(await update(fields))).toEqual(ASSIGNED)
    expect(updated).toEqual([])
  })

  it("élargir un cours assigné de Tle D à Tle sans série est permis", async () => {
    assignedTo([
      [TLE, SERIES_D],
      [TLE, SERIES_D],
    ])

    expect(outcome(await update({ levelSlug: "tle", seriesSlug: "" }))).toBe("ok")
    expect(place(first(updated))).toEqual([TLE, null, 201])
  })

  it("restreindre un cours de Tle à Tle D n'est refusé que s'il reste une classe assignée hors de la série D", async () => {
    const philosophy = course({ id: 5, slug: "philosophie", name: "Philosophie", levelId: TLE, seriesId: null })
    const restrict = () => update({ slug: "philosophie", name: "Philosophie", levelSlug: "tle", seriesSlug: "d" })

    for (const outside of [SERIES_C, null]) {
      assignedTo(
        [
          [TLE, SERIES_D],
          [TLE, outside],
        ],
        philosophy,
      )
      expect(outcome(await restrict())).toEqual(ASSIGNED)
      expect(updated).toEqual([])
    }

    assignedTo([[TLE, SERIES_D]], philosophy)
    expect(outcome(await restrict())).toBe("ok")
    expect(place(first(updated))).toEqual([TLE, SERIES_D, 201])
  })

  it("le nom, le sous-titre et le contenu d'un cours assigné restent modifiables, sans lire ses classes", async () => {
    assignedTo([[TLE, SERIES_D]])

    const item = okValue(await update({ name: "Génétique humaine", subtitle: "Nouveau", levelSlug: "tle", seriesSlug: "d" }))
    expect([item.name, item.subtitle, ...place(item)]).toEqual(["Génétique humaine", "Nouveau", TLE, SERIES_D, 201])
    expect(levelReads).toBe(0)
  })

  it("sans assignation active (archivée ou jamais faite), le niveau d'un cours change librement", async () => {
    assignedTo([])

    expect(place(okValue(await update({ levelSlug: "3eme", seriesSlug: "" })))).toEqual([4, null, 201])
    expect(levelReads).toBe(1)
  })
})

describe("DeleteCourse", () => {
  // ADR-0136, CA-01, CA-02 : la vérification se fait sous le verrou pris dans la transaction, et tout refus laisse la leçon intacte.
  const DELETED: DeletedCourseCounts = {
    courses: 1,
    essentials: 2,
    exercises: 0,
    questions: 0,
    answers: 0,
    subjects: 0,
    question_images: 0,
    course_text: 0,
  }
  const remove = async (slug: string, { actor = contentTeam, activity = StudentActivity.none() }: Options = {}) => {
    const calls: [string, number][] = []
    const auditLog = new FakeAuditLog()
    const transaction = new FakeTransaction()
    const courses = stub<CourseRepositoryPort>({
      findBySlug: async (input) =>
        input.slug === "optique" ? course({ id: 3, slug: "optique", name: "Optique", status: "published" }) : null,
      lockForDeletion: async ({ id }) => {
        calls.push(["lock", id])
        return activity
      },
      delete: async ({ id }) => {
        calls.push(["delete", id])
        return DELETED
      },
    })
    const result = await new DeleteCourse({ courses, auditLog, transaction, policy, clock: fixedClock(NOW) }).call({ actor, slug })
    return { result, calls, audit: auditLog.events, transactions: transaction.calls }
  }
  type Options = { actor?: Actor | null; activity?: StudentActivity | null }

  it("une leçon sans activité est supprimée sous verrou, dans une transaction, et content.deleted est journalisé", async () => {
    const { result, calls, audit, transactions } = await remove("optique")

    expect(okValue(result).slug).toBe("optique")
    expect(calls).toEqual([
      ["lock", 3],
      ["delete", 3],
    ])
    expect(transactions).toBe(1)
    expect(audit).toEqual([
      {
        action: "content.deleted",
        actorId: 7,
        subjectType: "Course",
        subjectId: 3,
        metadata: { slug: "optique", name: "Optique", status: "published", deleted: DELETED },
        at: NOW,
      },
    ])
  })

  it("CA-01 : un acteur hors équipe est refusé avant toute lecture ; rien n'est verrouillé ni supprimé", async () => {
    for (const actor of [teacher(), student(), null]) {
      const { result, calls, audit } = await remove("optique", { actor })
      expect([codeOf(result), calls, audit]).toEqual(["forbidden", [], []])
    }
  })

  it.each(["sessions", "attempts", "badges", "reads", "gaps", "offlinePacks", "assignments"])(
    "CA-02 : une activité d'élève (%s) refuse la suppression ; rien n'est supprimé ni journalisé",
    async (source) => {
      const activity = new StudentActivity({ ...StudentActivity.none(), [source]: 1 })
      const { result, calls, audit } = await remove("optique", { activity })

      expect(outcome(result)).toEqual(["conflict", { base: ["student_activity"] }])
      expect([calls, audit]).toEqual([[["lock", 3]], []])
    },
  )

  it("une leçon supprimée entre la lecture et le verrou rend not_found, sans rien supprimer ni journaliser", async () => {
    const { result, calls, audit } = await remove("optique", { activity: null })
    expect([codeOf(result), calls, audit]).toEqual(["not_found", [["lock", 3]], []])
  })

  it("une leçon inconnue rend not_found sans verrou", async () => {
    const { result, calls } = await remove("absente")
    expect([codeOf(result), calls]).toEqual(["not_found", []])
  })
})

describe("PublishCourse et ArchiveCourse", () => {
  let stored: Course[]
  let transitions: [number, string, Date][]
  let auditLog: FakeAuditLog
  let transaction: FakeTransaction
  // Comme le repository : la transition écrit le statut, relu ensuite. Ces seules méthodes : ni les fiches ni les assignations ne bougent.
  const run = (UseCase: typeof PublishCourse | typeof ArchiveCourse, slug: string, actor: Actor | null = contentTeam) => {
    const courses = stub<CourseRepositoryPort>({
      findBySlug: async (input) => stored.find((item) => item.slug === input.slug) ?? null,
      transition: async ({ id, to, at }) => {
        transitions.push([id, to, at])
        stored = stored.map((item) => (item.id === id ? course({ id, slug: item.slug, name: item.name, status: to }) : item))
      },
    })
    return new UseCase({ courses, auditLog, transaction, policy, clock: fixedClock(NOW) }).call({ actor, slug })
  }

  beforeEach(() => {
    stored = (["draft", "published", "archived"] as const).map((status, index) =>
      course({ id: index + 1, slug: status, name: status, status }),
    )
    transitions = []
    auditLog = new FakeAuditLog()
    transaction = new FakeTransaction()
  })

  it.each([
    [PublishCourse, "draft", "published", 1, "content.published"],
    [PublishCourse, "archived", "published", 3, "content.published"],
    [ArchiveCourse, "published", "archived", 2, "content.archived"],
  ] as const)("%o : %s devient %s, au journal, dans une transaction", async (UseCase, from, to, id, action) => {
    const result = okValue(await run(UseCase, from))

    expect([result?.slug, result?.status]).toEqual([from, to])
    expect(transitions).toEqual([[id, to, NOW]])
    expect(auditLog.events).toEqual([{ action, actorId: 7, subjectType: "Course", subjectId: id, metadata: { slug: from, from }, at: NOW }])
    expect(transaction.calls).toBe(1)
  })

  it.each([
    [PublishCourse, "published"],
    [ArchiveCourse, "draft"],
    [ArchiveCourse, "archived"],
  ] as const)("%o : un cours %s est refusé, rien n'est écrit", async (UseCase, slug) => {
    expect(outcome(await run(UseCase, slug))).toEqual(["conflict", { base: ["transition_not_allowed"] }])
    expect([transitions, auditLog.events]).toEqual([[], []])
  })

  it.each([PublishCourse, ArchiveCourse])("%o : hors de l'équipe, forbidden ; un cours inconnu, not_found", async (UseCase) => {
    for (const actor of [teacher(), student()]) expect(codeOf(await run(UseCase, "published", actor))).toBe("forbidden")
    expect(codeOf(await run(UseCase, "inconnu", null))).toBe("forbidden")
    expect(codeOf(await run(UseCase, "inconnu"))).toBe("not_found")
    expect(transitions).toEqual([])
  })
})
