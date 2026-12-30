import { crc32, deflateSync } from "node:zlib"
import { beforeEach, expect, test } from "vitest"
import { ArticleImageInput } from "../../../src/communication/dtos/article-image-input.ts"
import type { UploadedFile } from "../../../src/communication/dtos/illustration-input.ts"
import { ArticleImage } from "../../../src/communication/entities/article-image.ts"
import { ManageArticlesPolicy } from "../../../src/communication/policies/manage-articles-policy.ts"
import type { ArticleImageStorePort } from "../../../src/communication/ports/article-image-store-port.ts"
import { UploadArticleImage } from "../../../src/communication/use-cases/upload-article-image.ts"
import { ImageHeader } from "../../../src/shared/image-header.ts"
import { actor, bytes, codeOf, contentTeam, FakeArticles, fixture, NOT_EDITORS, partial, refusal, unwrap, upload } from "../fakes.ts"

const { MAX_BYTES } = ArticleImage
const article = (publicId: string, count: number) =>
  ({
    publicId,
    status: "draft",
    images: Array.from({ length: count }, (_, index) => new ArticleImage({ publicId: `${publicId}${index}` })),
  }) as const
const articles = new FakeArticles(article("full", 10), article("nine", 9)).port
let writes: Parameters<ArticleImageStorePort["store"]>[0][]
beforeEach(() => {
  writes = []
})

const images = partial<ArticleImageStorePort>({
  store: async (input) => {
    writes.push(input)
    return { publicId: `img${writes.length}`, sgid: `sgid${writes.length}`, width: input.width, height: input.height }
  },
})
type Options = { by?: ReturnType<typeof actor> | null; articlePublicId?: string }
const send = (file: UploadedFile | null, { by = contentTeam(), ...article }: Options = {}) =>
  new UploadArticleImage({ images, articles, policy: new ManageArticlesPolicy() }).call({
    actor: by,
    dto: new ArticleImageInput({ file }),
    ...article,
  })
const photo = (path: string) => upload(fixture(path))

/** Un PNG bien formé, gris uni, sans bibliothèque : de quoi éprouver le plafond des côtés. */
function png(width: number, height: number): Uint8Array {
  const uint32 = (value: number) => {
    const buffer = Buffer.alloc(4)
    buffer.writeUInt32BE(value)
    return buffer
  }
  const chunk = (type: string, data: Buffer) => {
    const content = Buffer.concat([Buffer.from(type), data])
    return Buffer.concat([uint32(data.length), content, uint32(crc32(content))])
  }
  const row = Buffer.concat([Buffer.alloc(1), Buffer.alloc(3 * width, 0x80)])
  const header = Buffer.concat([uint32(width), uint32(height), Buffer.from([8, 2, 0, 0, 0])])
  const rows = deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))
  const signature = Buffer.from("\x89PNG\r\n\x1a\n", "latin1")
  return new Uint8Array(Buffer.concat([signature, chunk("IHDR", header), chunk("IDAT", rows), chunk("IEND", Buffer.alloc(0))]))
}

test("une image vérifiée est stockée sans ses métadonnées, rattachée à aucun article ; le résultat porte son adresse", async () => {
  expect(ImageHeader.read(fixture("photos/photo_exif.jpg"))?.metadata).toBe(true)

  expect(unwrap(await send(photo("photos/photo_exif.jpg")))).toEqual({ publicId: "img1", sgid: "sgid1", width: 64, height: 48 })
  expect(writes).toMatchObject([{ contentType: "image/jpeg", width: 64, height: 48 }])
  expect(writes.map(({ data }) => ImageHeader.read(data)?.metadata)).toEqual([false])
})

test("l'équipe Administration envoie aussi ; PNG et WebP passent comme le JPEG", async () => {
  expect(codeOf(await send(photo("photos/photo.png"), { by: actor("team", 7, { teamRole: "admin" }) }))).toBe("ok")
  expect(codeOf(await send(photo("photos/photo_lossy.webp")))).toBe("ok")
  expect(writes.map(({ contentType }) => contentType)).toEqual(["image/png", "image/webp"])
})

test("BL-12 : l'image de 1600 px passe : seul le côté fait refuser celle de 1601", async () => {
  expect(codeOf(await send(upload(png(1600, 1))))).toBe("ok")
})

test.each<[string, UploadedFile | null, unknown]>([
  ["faux .jpg", photo("article_images/fake.jpg"), "unreadable"],
  ["GIF", photo("article_images/animation.gif"), "content_type"],
  ["WebP animé", photo("article_images/animated.webp"), "content_type"],
  ["1 Mo + 1 octet", upload(new Uint8Array(MAX_BYTES + 1).fill(0xff, 0, 3)), { code: "too_heavy", count: 1 }],
  ["1601 px", upload(png(1601, 1)), { code: "too_large", count: 1600 }],
  ["aucun fichier", null, "blank"],
])("BL-12 : %s : refusé avec sa raison, rien de stocké", async (_case, file, error) => {
  expect(refusal(await send(file))).toEqual({ code: "invalid", errors: { file: [error] } })
  expect(writes).toEqual([])
})

test("BL-08 : le Terrain, l'enseignant, la direction, l'élève et le visiteur sont refusés avant toute lecture du fichier", async () => {
  const unread = {
    get size(): number {
      throw new Error("le fichier ne devait pas être lu")
    },
    read: () => bytes(""),
  }

  for (const by of NOT_EDITORS) expect(codeOf(await send(unread, { by })), by?.role).toBe("forbidden")
  expect(writes).toEqual([])
})

test("avec un article : la dixième image de son texte passe, la onzième est refusée, rien de stocké", async () => {
  expect(codeOf(await send(photo("photos/photo.jpg"), { articlePublicId: "nine" }))).toBe("ok")
  expect(refusal(await send(photo("photos/photo.jpg"), { articlePublicId: "full" }))).toEqual({
    code: "invalid",
    errors: { file: [{ code: "too_many", count: 10 }] },
  })
  expect(writes).toHaveLength(1)
})

test("un article inconnu est introuvable, et rien n'est stocké", async () => {
  expect(codeOf(await send(photo("photos/photo.jpg"), { articlePublicId: "inconnu" }))).toBe("not_found")
  expect(writes).toEqual([])
})
