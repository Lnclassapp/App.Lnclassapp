import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { db, transaction } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { configure, readConfig } from "#server/config.ts"
import { FileNotFoundError, fileStore, objectHeaders, type Slot, sanitizedFilename } from "#server/infrastructure/shared/file-store.ts"
import { attachableSgid, parseAttachableSgid } from "#server/infrastructure/shared/global-id.ts"
import { S3Service, signV4 } from "#server/infrastructure/shared/s3-service.ts"
import { DiskService } from "#server/infrastructure/shared/storage-service.ts"
import { withDatabase } from "../support/index.ts"

withDatabase()
let root = ""
const disk = (): DiskService => new DiskService({ root })
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "lnclass-store-"))
  configure(readConfig({ NODE_ENV: "test", STORAGE_ROOT: root }))
})
afterAll(async () => {
  configure(null)
  await rm(root, { recursive: true, force: true })
})

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)
const text = (data: Uint8Array | undefined): string => new TextDecoder().decode(data)
const file = (data: string, filename = "photo.jpg", contentType = "image/jpeg") => ({ data: bytes(data), filename, contentType })
const photoOf = (user: { id: number }): Slot => ({ recordType: "Orm::User", recordId: user.id, name: "photo" })
const blobs = () => db().selectFrom("active_storage_blobs").selectAll().orderBy("id").execute()

describe("Active Storage", () => {
  // Valeurs relevées sur le vrai Rails.
  it(
    "la même ligne que Rails",
    inRollback(async () => {
      const user = await create("users", {})
      await fileStore.attach({ ...photoOf(user), ...file("abc"), metadata: { analyzed: true } })
      const [blob] = await blobs()
      expect(blob).toMatchObject({
        filename: "photo.jpg",
        content_type: "image/jpeg",
        metadata: '{"analyzed":true,"identified":true}',
        service_name: "test",
        checksum: "kAFQmDzST7DWlj99KOF/cg==",
      })
      expect(Number(blob?.byte_size)).toBe(3)
      expect(blob?.key).toMatch(/^[0-9a-z]{28}$/)
      expect(await db().selectFrom("active_storage_attachments").select(["name", "record_type", "record_id", "blob_id"]).execute()).toEqual(
        [{ name: "photo", record_type: "Orm::User", record_id: user.id, blob_id: blob?.id }],
      )
      expect(disk().pathFor(blob?.key ?? "")).toBe(join(root, blob?.key.slice(0, 2) ?? "", blob?.key.slice(2, 4) ?? "", blob?.key ?? ""))
    }),
  )

  it(
    "lire, en entier, par morceau, ou rien ; la ligne porteuse est datée",
    inRollback(async () => {
      const user = await create("users", { updated_at: new Date(0) })
      expect(await fileStore.read(photoOf(user))).toBeNull()
      await fileStore.attach({ ...photoOf(user), ...file("abcdef") })
      const found = await fileStore.read(photoOf(user))
      expect([text(found?.data), found?.byteSize, found?.contentType]).toEqual(["abcdef", 6, "image/jpeg"])
      expect(text(await fileStore.download({ key: found?.key ?? "" }, { first: 1, last: 3 }))).toBe("bcd")
      const { updated_at } = await db().selectFrom("users").select("updated_at").executeTakeFirstOrThrow()
      expect(updated_at.getTime()).toBeGreaterThan(0)
    }),
  )

  it(
    "les places « photo » de deux comptes ne se mélangent pas",
    inRollback(async () => {
      const [first, second] = [await create("users", {}), await create("users", {})]
      await fileStore.attach({ ...photoOf(first), ...file("un") })
      expect(await fileStore.find(photoOf(second))).toBeNull()
      expect(await fileStore.purge(photoOf(second))).toBe(false)
      expect(text((await fileStore.read(photoOf(first)))?.data)).toBe("un")
    }),
  )

  it(
    "un compte absent : rien n'est gardé",
    inRollback(async () => {
      await expect(fileStore.attach({ ...photoOf({ id: 999_999 }), ...file("x") })).rejects.toThrow("Orm::User introuvable")
      expect(await blobs()).toEqual([])
    }),
  )

  it(
    "plusieurs fichiers s'ajoutent dans l'ordre ; detach les retire avec leur ligne",
    inRollback(async () => {
      const slot: Slot = { recordType: "Orm::User", recordId: (await create("users", {})).id, name: "files" }
      await fileStore.append({ ...slot, files: [file("1", "a.jpg"), file("2", "b.jpg")] })
      await fileStore.append({ ...slot, files: [file("3", "c.jpg")] })
      expect((await fileStore.list(slot)).map(({ filename }) => filename)).toEqual(["a.jpg", "b.jpg", "c.jpg"])
      await fileStore.detach(slot)
      expect(await fileStore.list(slot)).toEqual([])
    }),
  )
})

// Hors inRollback : l'envoi et l'effacement attendent la validation, elle doit donc avoir lieu.
describe("après la validation", () => {
  it("remplacer efface l'ancien fichier ; purger efface tout", async () => {
    const user = await create("users", {})
    await fileStore.attach({ ...photoOf(user), ...file("ancien") })
    const before = await fileStore.find(photoOf(user))
    await fileStore.attach({ ...photoOf(user), ...file("neuf") })
    expect(text((await fileStore.read(photoOf(user)))?.data)).toBe("neuf")
    expect([await disk().exists(before?.key ?? ""), (await blobs()).length]).toEqual([false, 1])
    const after = await fileStore.find(photoOf(user))
    expect(await fileStore.purge(photoOf(user))).toBe(true)
    expect([await disk().exists(after?.key ?? ""), await blobs()]).toEqual([false, []])
  })

  it("une transaction annulée n'envoie rien et n'efface rien", async () => {
    const user = await create("users", {})
    await fileStore.attach({ ...photoOf(user), ...file("ancien") })
    let key = ""
    await expect(
      transaction(async () => {
        await fileStore.attach({ ...photoOf(user), ...file("neuf") })
        key = (await fileStore.find(photoOf(user)))?.key ?? ""
        throw new Error("annulé")
      }),
    ).rejects.toThrow("annulé")
    expect(await disk().exists(key)).toBe(false)
    expect(text((await fileStore.read(photoOf(user)))?.data)).toBe("ancien")
    await fileStore.purge(photoOf(user))
  })

  it("un fichier envoyé puis attaché ; celui qui reste sans attache 48 heures est effacé", async () => {
    const user = await create("users", {})
    const [kept, lost] = [await fileStore.createAndUpload(file("gardé")), await fileStore.createAndUpload(file("perdu"))]
    await fileStore.attachBlob(photoOf(user), kept)
    expect(await fileStore.purgeUnattached({ before: new Date(Date.now() - 48 * 3_600_000) })).toBe(0)
    expect(await fileStore.purgeUnattached({ before: new Date(Date.now() + 1000) })).toBe(1)
    expect([await disk().exists(kept.key), await disk().exists(lost.key)]).toEqual([true, false])
    await fileStore.purgeFile(kept) // encore attaché : il reste
    expect(await disk().exists(kept.key)).toBe(true)
    await fileStore.purge(photoOf(user))
  })

  it("la ligne sans son fichier : FileNotFoundError", async () => {
    await expect(fileStore.download({ key: "absent0000000000000000000000" })).rejects.toThrow(FileNotFoundError)
    await expect(fileStore.download({ key: "../../etc/passwd" })).rejects.toThrow("clé de fichier invalide")
  })
})

describe("types et noms", () => {
  it.each([
    ["MZ…", "application/x-dosexec"],
    ["%PDF-1.7", "application/pdf"],
    ["<html>", "text/html"],
    ["PK\u0003\u0004", "application/zip"],
    ['{"a":1}', "application/json"],
  ])("le type se lit dans les octets : %j → %s", (data, expected) =>
    inRollback(async () => {
      expect((await fileStore.createAndUpload({ ...file(data, "x y/z.json", "application/json"), identify: true })).contentType).toBe(
        expected,
      )
      expect((await blobs())[0]).toMatchObject({ filename: "x y/z.json", metadata: '{"identified":true}' })
    })(),
  )

  it("un nom sans caractère dangereux", () => {
    expect(sanitizedFilename("a/b\\c:d?.json ")).toBe("a-b-c-d-.json")
    expect(sanitizedFilename("é \u202Ex%$|;.json")).toBe("é -x----.json")
  })

  it("un nom de 100 000 espaces se lit vite", () => {
    const started = performance.now()
    expect(sanitizedFilename(`\u00a0a${" ".repeat(100_000)}b \0`)).toHaveLength(100_002)
    expect(performance.now() - started).toBeLessThan(1500)
  })

  it("le bucket ne fait jamais ouvrir un fichier risqué", () => {
    expect(objectHeaders("image/jpeg", "a.jpg")).toEqual({ contentType: "image/jpeg", contentDisposition: null })
    expect(objectHeaders("application/json", "été.json")).toEqual({
      contentType: "application/json",
      contentDisposition: "attachment; filename=\"ete.json\"; filename*=UTF-8''%C3%A9t%C3%A9.json",
    })
    for (const type of ["text/html", "image/svg+xml"]) expect(objectHeaders(type, "x").contentType).toBe("application/octet-stream")
  })
})

describe("bucket", () => {
  // Clés et signatures publiées dans la documentation d'AWS.
  const EXAMPLE = {
    region: "us-east-1",
    accessKeyId: "AKIAIOSFODNN7EXAMPLE",
    secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
    at: new Date("2013-05-24T00:00:00Z"),
  }
  it.each([
    [
      "GET",
      "/test.txt",
      { range: "bytes=0-9" },
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      "f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41",
    ],
    [
      "PUT",
      "/test%24file.text",
      { date: "Fri, 24 May 2013 00:00:00 GMT", "x-amz-storage-class": "REDUCED_REDUNDANCY" },
      "44ce7dd67c959e0d3524ffac1771dfbba87d2b6b4b4e99e42034a8b803f8b072",
      "98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd",
    ],
  ])("signature V4 : l'exemple d'AWS (%s)", (method, path, headers, bodyHash, signature) => {
    const sent = signV4({
      ...EXAMPLE,
      method,
      url: new URL(`https://examplebucket.s3.amazonaws.com${path}`),
      headers: headers as Record<string, string>,
      bodyHash,
    })
    expect(sent.authorization).toMatch(new RegExp(`Signature=${signature}$`))
  })

  const service = (...replies: (Response | Error)[]) => {
    const sent: { url: string; method: string; headers: Headers }[] = []
    const send: typeof fetch = async (input, init) => {
      sent.push({ url: String(input), method: init?.method ?? "GET", headers: new Headers(init?.headers) })
      const reply = replies.shift() ?? new Response(null, { status: 200 })
      if (reply instanceof Error) throw reply
      return reply
    }
    const bucket = {
      endpoint: "https://t3.storageapi.dev",
      bucket: "lnclass-probe",
      accessKeyId: "probe",
      secretAccessKey: "probe",
      region: "auto",
    }
    return { sent, at: (forcePathStyle: boolean) => new S3Service({ ...bucket, forcePathStyle }, { fetch: send }) }
  }
  const HEADERS = { checksum: "kAFQmDzST7DWlj99KOF/cg==", contentType: "application/json", contentDisposition: "attachment" }

  it("envoi avec contrôle et en-têtes ; adresse par sous-domaine ou par chemin", async () => {
    const { sent, at } = service()
    await at(false).upload("abcd", bytes("abc"), HEADERS)
    await at(true).delete("abcd")
    expect(sent.map(({ method, url }) => `${method} ${url}`)).toEqual([
      "PUT https://lnclass-probe.t3.storageapi.dev/abcd",
      "DELETE https://t3.storageapi.dev/lnclass-probe/abcd",
    ])
    expect(Object.fromEntries(sent[0]?.headers ?? [])).toMatchObject({
      "content-md5": HEADERS.checksum,
      "content-type": "application/json",
      "content-disposition": "attachment",
    })
  })

  it("un fichier absent : FileNotFoundError ; un refus ne se rejoue pas ; une coupure, si", async () => {
    await expect(
      service(new Response(null, { status: 404 }))
        .at(false)
        .stream("abcd"),
    ).rejects.toThrow(FileNotFoundError)
    const refused = service(new Response(null, { status: 403 }))
    await expect(refused.at(false).stream("abcd")).rejects.toThrow("refusé (403)")
    expect(refused.sent).toHaveLength(1)
    const cut = service(new Error("coupure"), new Response(null, { status: 503 }), new Response("abc", { status: 206 }))
    expect(await new Response(await cut.at(false).stream("abcd", { first: 0, last: 2 })).text()).toBe("abc")
    expect(cut.sent.map(({ headers }) => headers.get("range"))).toEqual(Array(3).fill("bytes=0-2"))
    const down = service(...Array.from({ length: 3 }, () => new Response(null, { status: 500 })))
    await expect(down.at(false).upload("abcd", bytes("x"), HEADERS)).rejects.toThrow("en échec (500)")
  })
})

describe("image citée dans un texte (sgid)", () => {
  it("l'identifiant signé fait l'aller-retour ; altéré ou d'une autre forme, il est refusé", () => {
    const sgid = attachableSgid({ model: "Orm::ArticleImage", id: 42 })
    expect(parseAttachableSgid(sgid)).toEqual({ model: "Orm::ArticleImage", id: 42 })
    for (const wrong of [`${sgid}0`, sgid.replace(/^./, "f"), "", null, 42]) expect(parseAttachableSgid(wrong)).toBeNull()
    // Le contenu, avant la signature, est au caractère près celui que Rails a écrit.
    expect(sgid.split("--")[0]).toBe(
      "eyJfcmFpbHMiOnsiZGF0YSI6ImdpZDovL2FwcC1sbmNsYXNzYXBwL09ybTo6QXJ0aWNsZUltYWdlLzQyP2V4cGlyZXNfaW4iLCJwdXIiOiJhdHRhY2hhYmxlIn19",
    )
  })
})
