import { expect, test } from "vitest"
import { ReadFilePolicy } from "../../../src/communication/policies/read-file-policy.ts"
import type { AttachmentStorePort, ByteRange, StoredFile } from "../../../src/communication/ports/attachment-store-port.ts"
import { ReadMessageFile } from "../../../src/communication/use-cases/read-message-file.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { actor, bytes, codeOf, FakeReadable, fiches, oneMessage, partial, unwrap, utc } from "../fakes.ts"

const NOW = utc(2026, 10, 4, 10)
const RANGE = { start: 0, end: 2 }
const FILE: StoredFile = { contentType: "audio/mpeg", data: bytes("ID3"), byteSize: 300, range: RANGE }
type Options = { by?: Actor; publicId?: string; kind?: string; range?: ByteRange; isReadable?: boolean; file?: StoredFile | null }

const read = async ({ by = actor("student"), publicId = "msg", kind = "audio", isReadable = true, file = FILE, ...range }: Options) => {
  const readable = new FakeReadable(isReadable)
  const reads: unknown[] = []
  const attachments = partial<AttachmentStorePort>({
    read: async ({ messageId, kind, range }) => {
      reads.push([messageId, kind, range])
      return file
    },
  })
  const messages = oneMessage(fiches(), "teacher")
  const useCase = new ReadMessageFile({ messages, readable, attachments, policy: new ReadFilePolicy(), clock: fixedClock(NOW) })
  return { result: await useCase.call({ actor: by, publicId, kind, ...range }), reads, asked: readable.asked }
}

test("AN-09 : un lecteur reçoit le fichier, pour la plage demandée, sous la règle de lecture à l'heure", async () => {
  const { result, reads, asked } = await read({ range: RANGE })

  expect(unwrap(result)).toBe(FILE)
  expect(reads).toEqual([[3, "audio", RANGE]])
  expect(asked).toEqual([1, 4, "msg", NOW])
})

test("l'auteur lit le fichier d'une annonce que la règle ne lui donne pas ; la plage est facultative", async () => {
  const { result, reads } = await read({ by: actor("teacher", 99, { schoolId: 7 }), kind: "image", isReadable: false })

  expect(codeOf(result)).toBe("ok")
  expect(reads).toEqual([[3, "image", null]])
})

test.each<[string, Options]>([
  ["AN-09 : qui ne la lit pas", { isReadable: false }],
  ["une annonce inconnue", { publicId: "inconnu" }],
  ["un kind autre que image et audio", { kind: "destroy" }],
])("%s : not_found, et le fichier n'est jamais lu", async (_case, options) => {
  const { result, reads } = await read(options)

  expect(codeOf(result)).toBe("not_found")
  expect(reads).toEqual([])
})

test("une annonce sans ce fichier : not_found", async () => {
  const { result, reads } = await read({ kind: "image", file: null })

  expect(codeOf(result)).toBe("not_found")
  expect(reads).toHaveLength(1)
})
