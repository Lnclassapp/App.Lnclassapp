import { beforeEach, expect, test } from "vitest"
import { ReadArticlePolicy } from "../../../src/communication/policies/read-article-policy.ts"
import type { ArticleImageStorePort, ImageState } from "../../../src/communication/ports/article-image-store-port.ts"
import { ReadArticleImage } from "../../../src/communication/use-cases/read-article-image.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { actor, bytes, codeOf, contentTeam, NOT_EDITORS, partial, unwrap } from "../fakes.ts"

const state = (articleStatus: ImageState["articleStatus"]): ImageState => ({ contentType: "image/webp", articleStatus })
const IMAGES = new Map([
  ["published", state("published")],
  ["draft", state("draft")],
  ["archived", state("archived")],
  ["orphan", state(null)],
])
const MANAGERS = [actor("team", 1, { teamRole: "admin" }), contentTeam()]
const HIDDEN = ["draft", "archived", "orphan"]
/** Chaque lecture du fichier : la règle de lecture passe avant, et il n'est lu qu'à la demande. */
let downloads: string[]
beforeEach(() => {
  downloads = []
})

const images = partial<ArticleImageStorePort>({
  find: async ({ publicId }) => IMAGES.get(publicId) ?? null,
  download: async ({ publicId }) => {
    downloads.push(publicId)
    return bytes(`octets ${publicId}`)
  },
})
const read = (publicId: string, by: Actor | null) =>
  new ReadArticleImage({ images, policy: new ReadArticlePolicy() }).call({ actor: by, publicId })

test("BL-14 : l'image d'un article publié se lit par tous, visiteur compris, et se garde en cache public", async () => {
  for (const by of [...NOT_EDITORS, ...MANAGERS]) {
    const image = unwrap(await read("published", by))

    expect([image.contentType, image.public]).toEqual(["image/webp", true])
    expect(await image.data()).toEqual(bytes("octets published"))
  }
})

test("le fichier n'est lu qu'à la demande de l'appelant, jamais pour une image refusée", async () => {
  const image = unwrap(await read("published", null))
  for (const by of NOT_EDITORS) await read("draft", by)
  expect(downloads).toEqual([])

  await image.data()
  expect(downloads).toEqual(["published"])
})

test("BL-14 : brouillon, archivé, non rattachée : lisibles par qui gère le blog seulement, jamais en cache public", async () => {
  for (const by of MANAGERS)
    for (const publicId of HIDDEN) {
      const image = unwrap(await read(publicId, by))

      expect([image.contentType, image.public], publicId).toEqual(["image/webp", false])
      expect(await image.data()).toEqual(bytes(`octets ${publicId}`))
    }
})

test("BL-14 : pour qui ne gère pas, une image cachée est introuvable, comme une inconnue", async () => {
  for (const by of NOT_EDITORS)
    for (const publicId of [...HIDDEN, "inconnue"]) expect(codeOf(await read(publicId, by)), `${by?.role} ${publicId}`).toBe("not_found")
  for (const by of MANAGERS) expect(codeOf(await read("inconnue", by))).toBe("not_found")
})
