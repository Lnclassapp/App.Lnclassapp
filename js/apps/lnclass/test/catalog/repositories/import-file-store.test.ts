import { readdir } from "node:fs/promises"
import { inRollback } from "@lnclass/db/testing"
import { Upload } from "@lnclass/domain/catalog/dtos/import-upload-input"
import { expect, test } from "vitest"
import { config } from "#server/config.ts"
import { ImportFileStore } from "#server/infrastructure/catalog/repositories/import-file-store.ts"
import { importReport, rows, testDatabase, testStorage } from "./support.ts"

testDatabase()
testStorage()
const store = new ImportFileStore()
const upload = (filename: string, json: string) => new Upload({ filename, content: new TextEncoder().encode(json) })

test(
  "rattache le fichier au rapport par Active Storage et le relit tel quel",
  inRollback(async () => {
    const reportId = (await importReport()).id
    const json = JSON.stringify({ format: "lnclass.schools", version: 1, schools: [{ name: "Lycée d'Abidjan" }] })
    await store.attach({ reportId, files: [upload("ecoles.json", json)] })

    expect(await store.read({ reportId })).toEqual([{ name: "ecoles.json", content: json }])
    expect(await rows("active_storage_blobs")).toMatchObject([{ filename: "ecoles.json", content_type: "application/json" }])
    expect(await rows("active_storage_attachments")).toMatchObject([
      { record_type: "Orm::ImportReport", record_id: reportId, name: "sources" },
    ])
  }),
)

// ADR-0068 : plusieurs fichiers, relus dans l'ordre d'envoi, deux noms identiques compris.
test(
  "rattache plusieurs fichiers et les relit dans l'ordre d'envoi",
  inRollback(async () => {
    const reportId = (await importReport()).id
    const files = [
      { name: "z.json", content: '{"z":1}' },
      { name: "a.json", content: '{"a":1}' },
      { name: "z.json", content: '{"z":2}' },
    ]
    await store.attach({ reportId, files: files.map(({ name, content }) => upload(name, content)) })

    expect(await store.read({ reportId })).toEqual(files)
  }),
)

test(
  "un fichier qui n'est pas en UTF-8 est relu et signalé ; la marque d'ordre des octets reste",
  inRollback(async () => {
    const reportId = (await importReport()).id
    const files = [new Upload({ filename: "windows.json", content: Uint8Array.from([0x22, 0xe9, 0x22]) }), upload("bom.json", "\uFEFF{}")]
    await store.attach({ reportId, files })

    expect(await store.read({ reportId })).toEqual([
      { name: "windows.json", content: '"\uFFFD"', malformed: true },
      { name: "bom.json", content: "\uFEFF{}" },
    ])
  }),
)

test(
  "un rapport sans fichier relit une liste vide ; un rapport absent lève",
  inRollback(async () => {
    expect(await store.read({ reportId: (await importReport()).id })).toEqual([])
    await expect(store.read({ reportId: 0 })).rejects.toThrow()
    await expect(store.attach({ reportId: 0, files: [] })).rejects.toThrow()
  }),
)

// securite.md n° 28 : l'ancien écrivait tmp/imports/<uuid>_<nom du client>.
test(
  "aucun fichier écrit ne porte le nom du client : la clé de stockage est aléatoire",
  inRollback(async () => {
    await store.attach({ reportId: (await importReport()).id, files: [upload("ecoles-secretes.json", "{}")] })

    const [blob] = await rows("active_storage_blobs")
    expect(blob?.key).toMatch(/^[0-9a-z]{28}$/)
    const paths = await readdir(config().storage.root, { recursive: true })
    expect(paths.some((path) => path.endsWith(String(blob?.key)))).toBe(true)
    expect(paths.filter((path) => path.includes("ecoles"))).toEqual([])
  }),
)
