import { createHash } from "node:crypto"
import { describe, expect, it } from "vitest"
import { ImportUploadInput, Upload } from "../../../src/catalog/dtos/import-upload-input.ts"
import { ImportKind } from "../../../src/catalog/entities/import-kind.ts"

const MEGABYTE = 1024 * 1024
const SCHOOLS = '{"format":"lnclass.schools"}'
const sha256 = (text: string) => createHash("sha256").update(text).digest("hex")
const bytes = (count: number) => new Uint8Array(count)
const upload = (content: string | Uint8Array = SCHOOLS, filename = "ecoles.json") =>
  new Upload({ content: typeof content === "string" ? new TextEncoder().encode(content) : content, filename })
const input = (files: Upload[] = [upload()], kind = "schools") => new ImportUploadInput({ kind, files })
const many = (count: number) => Array.from({ length: count }, (_, index) => upload("{}", `c${index}.json`))
const errorsOf = (form: ImportUploadInput) => form.errors.toRecord()

describe("taille et empreinte", () => {
  it("d'un fichier, celles de son contenu", () => {
    const form = input()
    expect([form.isValid, form.byteSize, form.checksumSha256]).toEqual([true, 28, sha256(SCHOOLS)])
  })

  it("de plusieurs : la somme, et l'empreinte des empreintes dans l'ordre d'envoi", () => {
    const [a, b] = [upload("{}", "a.json"), upload("[]", "b.json")]
    const form = input([a, b], "course_tree")
    expect([form.isValid, form.byteSize]).toEqual([true, 4])
    expect(form.checksumSha256).toBe(sha256([sha256("{}"), sha256("[]")].join("\n")))
    expect(input([b, a], "course_tree").checksumSha256).not.toBe(form.checksumSha256)
  })
})

describe("plafonds", () => {
  it("20 Mo par fichier passent, un octet de plus est refusé et nomme le fichier", () => {
    expect(input([upload(bytes(ImportKind.MAX_BYTES))]).isValid).toBe(true)
    expect(errorsOf(input([upload(bytes(ImportKind.MAX_BYTES + 1), "gros.json")]))).toEqual({
      files: [{ code: "too_large", filename: "gros.json", count: 20 }],
    })
  })

  it("50 fichiers passent pour les cours complets, 51 sont refusés", () => {
    expect(input(many(50), "course_tree").isValid).toBe(true)
    expect(errorsOf(input(many(51), "course_tree"))).toEqual({ files: [{ code: "too_many", count: 50, value: 51 }] })
  })

  it("50 Mo passent pour les cours complets, un octet de plus est refusé", () => {
    const full = [20, 20, 10].map((megabytes, index) => upload(bytes(megabytes * MEGABYTE), `${index}.json`))
    expect(input(full, "course_tree").isValid).toBe(true)
    expect(errorsOf(input([...full, upload("x", "un-octet.json")], "course_tree"))).toEqual({
      files: [{ code: "total_too_large", count: 50, value: "50,0" }],
    })
  })

  it("deux fichiers pour un type à un seul fichier sont refusés", () =>
    expect(errorsOf(input([upload(), upload(SCHOOLS, "b.json")]))).toEqual({ files: [{ code: "too_many", count: 1, value: 2 }] }))
})

it("un type inconnu, aucun fichier ou un fichier qui n'est pas du JSON sont refusés", () => {
  expect(errorsOf(input([upload()], "regions"))).toEqual({ kind: ["inclusion"] })
  expect(errorsOf(new ImportUploadInput({ kind: "schools", files: null }))).toEqual({ files: ["blank"] })
  expect(errorsOf(new ImportUploadInput({ kind: "schools" }))).toEqual({ files: ["blank"] })
  for (const filename of ["ecoles.csv", ""])
    expect(errorsOf(input([upload(SCHOOLS, filename)]))).toEqual({ files: [{ code: "not_json", filename }] })
})
