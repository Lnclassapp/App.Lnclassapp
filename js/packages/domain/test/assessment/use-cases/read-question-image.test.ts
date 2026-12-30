import { expect, test } from "vitest"
import type { ImageState } from "../../../src/assessment/ports/question-image-store-port.ts"
import { ReadQuestionImage } from "../../../src/assessment/use-cases/read-question-image.ts"
import { ReadPublishedPolicy } from "../../../src/catalog/policies/read-published-policy.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { actor, codeOf, exercise, FakeExercises, okValue, student } from "../fakes.ts"

// ADR-0105 §4.5 : l'image d'une question se lit sous la règle de lecture de son exercice ; sinon elle est introuvable, et son
// fichier n'est jamais lu.
const state = (exercisePublicId: string | null): ImageState => ({ contentType: "image/webp", exercisePublicId })
const IMAGES: Record<string, ImageState> = {
  published: state("ExPub"),
  draft: state("ExDraft"),
  parent: state("ExParent"),
  orphan: state(null),
  lost: state("ExLost"),
}
const bytes = (publicId: string) => new TextEncoder().encode(`octets ${publicId}`)

function setup() {
  const downloads: string[] = []
  const images = {
    find: async ({ publicId }: { publicId: string }) => IMAGES[publicId] ?? null,
    download: async ({ publicId }: { publicId: string }) => {
      downloads.push(publicId)
      return bytes(publicId)
    },
  }
  const exercises = new FakeExercises(
    exercise([], { id: 1, publicId: "ExPub" }),
    exercise([], { id: 2, publicId: "ExDraft", status: "draft" }),
    exercise([], { id: 3, publicId: "ExParent", parentsPublished: false }),
  )
  const useCase = new ReadQuestionImage({ images, exercises, policy: new ReadPublishedPolicy() })
  return { downloads, read: (publicId: string, someone: Actor | null) => useCase.call({ actor: someone, publicId }) }
}

test("une image publiée se lit par l'élève, l'enseignant et l'équipe ; publique au sens du cache navigateur", async () => {
  const { downloads, read } = setup()
  for (const role of ["student", "teacher", "team"])
    expect(okValue(await read("published", actor(role)))).toMatchObject({
      contentType: "image/webp",
      public: true,
      exercisePublicId: "ExPub",
    })
  expect(downloads).toEqual([])
  expect(await okValue(await read("published", student)).data()).toEqual(bytes("published"))
})

test("brouillon, parent non publié ou image non rattachée : l'élève ne les trouve pas, et rien n'est lu", async () => {
  const { downloads, read } = setup()
  for (const publicId of ["draft", "parent", "orphan", "inconnue"])
    for (const role of ["student", "teacher"]) expect(codeOf(await read(publicId, actor(role))), `${publicId}, ${role}`).toBe("not_found")
  expect(codeOf(await read("orphan", null)), "visiteur non connecté").toBe("not_found")
  expect(downloads).toEqual([])
})

test("l'équipe lit un brouillon et une image non rattachée, sans cache", async () => {
  const { read } = setup()
  for (const publicId of ["draft", "orphan"]) expect(okValue(await read(publicId, actor("team"))).public, publicId).toBe(false)
})

test("un exercice disparu rend l'image introuvable", async () => {
  expect(codeOf(await setup().read("lost", actor("team", { teamRole: "admin" })))).toBe("not_found")
})
