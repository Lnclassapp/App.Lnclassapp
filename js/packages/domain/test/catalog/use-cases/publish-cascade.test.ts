import { beforeEach, describe, expect, it } from "vitest"
import type { ExerciseRepositoryPort } from "../../../src/assessment/ports/exercise-repository-port.ts"
import { ManageContentPolicy } from "../../../src/catalog/policies/manage-content-policy.ts"
import type { CourseRepositoryPort } from "../../../src/catalog/ports/course-repository-port.ts"
import type { EssentialRepositoryPort } from "../../../src/catalog/ports/essential-repository-port.ts"
import { type CascadeRoot, PublishCascade } from "../../../src/catalog/use-cases/publish-cascade.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { failure, type Result, success } from "../../../src/shared/result.ts"
import { FakeTransaction, stub, teacher, team } from "../../school/fakes.ts"
import { codeOf, course, essential, okValue, outcome } from "../fakes.ts"

/** Un use case de publication : il note chaque appel, et répond l'échec prévu pour certaines clés. */
class FakePublish {
  readonly calls: [number | undefined, string][] = []
  readonly #refusals: Readonly<Record<string, string>>

  constructor(refusals: Readonly<Record<string, string>> = {}) {
    this.#refusals = refusals
  }

  call = async (input: { actor: Actor | null; slug?: string; publicId?: string }): Promise<Result<never>> => {
    const key = input.slug ?? input.publicId ?? ""
    this.calls.push([input.actor?.userId, key])
    const reason = this.#refusals[key]
    return reason ? failure("conflict", { base: [reason] }) : (success() as Result<never>)
  }
  get keys(): string[] {
    return this.calls.map(([, key]) => key)
  }
}

describe("PublishCascade", () => {
  const courses = [
    course({ id: 1, slug: "genetique", name: "Génétique", status: "draft" }),
    course({ id: 2, slug: "publie", name: "Publié", status: "published" }),
  ]
  const essentials = [
    essential({ id: 10, slug: "meiose", courseId: 1 }),
    essential({ id: 11, slug: "orpheline", courseId: 3, courseStatus: "draft" }),
  ]
  const draftEssentials = new Map([
    [1, ["meiose", "mitose"]],
    [2, ["nouvelle"]],
  ])
  const draftExercises = new Map([
    [1, ["ex-a", "ex-b", "ex-c"]],
    [2, ["ex-z"]],
    [10, ["ex-a"]],
  ])

  let asked: unknown[]
  let publishCourse: FakePublish
  let publishEssential: FakePublish
  let publishExercise: FakePublish
  let transaction: FakeTransaction

  beforeEach(() => {
    asked = []
    publishCourse = new FakePublish()
    publishEssential = new FakePublish({ orpheline: "parent_not_published" })
    publishExercise = new FakePublish({ "ex-b": "not_publishable" })
    transaction = new FakeTransaction()
  })

  const cascade = (root: CascadeRoot, slug: string, actor: Actor | null = team("content")) =>
    new PublishCascade({
      courses: stub<CourseRepositoryPort>({ findBySlug: async (input) => courses.find((item) => item.slug === input.slug) ?? null }),
      essentials: stub<EssentialRepositoryPort>({
        findBySlug: async (input) => essentials.find((item) => item.slug === input.slug) ?? null,
        draftSlugs: async ({ courseId }) => draftEssentials.get(courseId) ?? [],
      }),
      exercises: stub<ExerciseRepositoryPort>({
        draftPublicIds: async (input) => {
          asked.push(input)
          return draftExercises.get(input.courseId ?? input.essentialId ?? 0) ?? []
        },
      }),
      publishCourse,
      publishEssential,
      publishExercise,
      transaction,
      policy: new ManageContentPolicy(),
    }).call({ actor, root, slug })

  it("un cours brouillon : le cours, puis ses fiches brouillons, puis les exercices brouillons de ses fiches publiées", async () => {
    const { root, ...counts } = okValue(await cascade("course", "genetique"))

    expect(publishCourse.calls).toEqual([[7, "genetique"]])
    expect(publishEssential.calls).toEqual([
      [7, "meiose"],
      [7, "mitose"],
    ])
    expect(publishExercise.calls).toEqual([
      [7, "ex-a"],
      [7, "ex-b"],
      [7, "ex-c"],
    ])
    expect(asked).toEqual([{ courseId: 1 }])
    expect(root?.slug).toBe("genetique")
    expect(counts).toEqual({ essentials: 2, exercises: 2, skipped: 1, skippedImages: 0 })
    expect(transaction.calls).toBe(1)
  })

  it("un cours déjà publié n'est pas republié ; ses brouillons le sont", async () => {
    expect(okValue(await cascade("course", "publie"))).toMatchObject({ essentials: 1, exercises: 1, skipped: 0 })
    expect([publishCourse.calls, publishEssential.keys]).toEqual([[], ["nouvelle"]])
  })

  it("ADR-0105 : les exercices restés en brouillon pour une image sont comptés à part de ceux sans question complète", async () => {
    publishExercise = new FakePublish({ "ex-a": "image_missing", "ex-b": "image_alt_blank", "ex-c": "not_publishable" })

    expect(okValue(await cascade("course", "genetique"))).toMatchObject({ exercises: 0, skipped: 3, skippedImages: 2 })
  })

  it("une fiche : elle, puis ses exercices brouillons ; aucune autre fiche", async () => {
    const { root, ...counts } = okValue(await cascade("essential", "meiose"))

    expect([publishCourse.keys, publishEssential.keys, publishExercise.keys]).toEqual([[], ["meiose"], ["ex-a"]])
    expect(asked).toEqual([{ essentialId: 10 }])
    expect(root?.slug).toBe("meiose")
    expect(counts).toEqual({ essentials: 0, exercises: 1, skipped: 0, skippedImages: 0 })
  })

  it("le refus de la racine est rendu tel quel (cours non publié, ou autre règle), et rien d'autre n'est tenté", async () => {
    expect(outcome(await cascade("essential", "orpheline"))).toEqual(["conflict", { base: ["parent_not_published"] }])
    publishEssential = new FakePublish({ meiose: "something_left" })
    expect(outcome(await cascade("essential", "meiose"))).toEqual(["conflict", { base: ["something_left"] }])
    expect([asked, publishExercise.calls]).toEqual([[], []])
  })

  it("hors de l'équipe : interdit ; une racine inconnue : introuvable ; un type inconnu : erreur de programmation", async () => {
    expect(codeOf(await cascade("course", "genetique", teacher()))).toBe("forbidden")
    expect(codeOf(await cascade("course", "inconnu"))).toBe("not_found")
    expect(codeOf(await cascade("essential", "inconnue"))).toBe("not_found")
    await expect(cascade("exercise" as CascadeRoot, "ex-a")).rejects.toThrow(RangeError)
    expect([publishCourse.calls, transaction.calls]).toEqual([[], 0])
  })
})
