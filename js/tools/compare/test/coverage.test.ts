import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, onTestFinished, test } from "vitest"
import { Coverage } from "../cross-read/coverage.ts"
import { instantLog, instantsIn, noted } from "../cross-read/instants.ts"

const NONE = { notInserted: {}, notWritten: {} }

describe("Coverage", () => {
  test("une ligne de la graine seulement modifiée ne couvre ni l'insertion ni les autres colonnes", () => {
    const coverage = new Coverage()
    coverage.add("totp_credentials", { inserted: 0, columns: ["last_used_step"] })
    expect(coverage.gaps({ inserted: ["totp_credentials"], sensitive: ["totp_credentials.secret"], ...NONE })).toEqual([
      "totp_credentials : aucune ligne insérée par Node",
      "totp_credentials.secret : jamais écrite par Node",
    ])
    expect(coverage.unwritten(["totp_credentials.last_used_step", "totp_credentials.secret"])).toEqual(["totp_credentials.secret"])
  })

  test("une insertion qui remplit la colonne couvre les deux, même suivie d'une simple modification", () => {
    const coverage = new Coverage()
    coverage.add("totp_credentials", { inserted: 1, columns: ["secret"] })
    coverage.add("totp_credentials", { inserted: 0, columns: ["last_used_step"] })
    expect(coverage.gaps({ inserted: ["totp_credentials"], sensitive: ["totp_credentials.secret"], ...NONE })).toEqual([])
  })

  test("une exception tait son manque ; devenue inutile, ou d'un nom inconnu, elle en est un", () => {
    const coverage = new Coverage()
    const expected = { inserted: ["users"], sensitive: ["courses.figures"] }
    const reasons = { notInserted: { users: "raison" }, notWritten: { "courses.figures": "raison" } }
    expect(coverage.gaps({ ...expected, ...reasons })).toEqual([])
    coverage.add("users", { inserted: 1, columns: [] })
    expect(coverage.gaps({ ...expected, notInserted: { users: "raison" }, notWritten: { "courses.figure": "raison" } })).toEqual([
      "courses.figures : jamais écrite par Node",
      "users : exception inutile dans NOT_INSERTED",
      "courses.figure : exception inutile dans NOT_WRITTEN",
    ])
  })
})

describe("instantsIn", () => {
  const at = Date.UTC(2026, 11, 16, 10, 30, 0, 123)
  test.each([
    ["une date", new Date(at)],
    ["son écriture", "2026-12-16T10:30:00.123Z"],
    ["dans un JSON déjà écrit", '[{"at":"2026-12-16T10:30:00.123Z"}]'],
    ["dans un tableau d'objets", [{ at: new Date(at) }]],
  ])("%s", (_, value) => expect(instantsIn(value)).toEqual([at]))

  test("ni un jour, ni une heure sans fuseau, ni un nombre, ni des octets", () =>
    expect(instantsIn(["2026-12-16", "2026-12-16 10:30:00", at, null, undefined, Buffer.from("2026-12-16T10:30:00Z")])).toEqual([]))
})

test("le carnet rend chaque instant une fois, et garde ceux des mesures de santé", () => {
  const folder = mkdtempSync(join(tmpdir(), "instants-"))
  onTestFinished(() => rmSync(folder, { recursive: true }))
  const file = join(folder, "carnet")
  const log = instantLog(file)
  writeFileSync(file, `${[...noted("INSERT INTO users", [12, 12, 15]), ...noted('insert into "health_samples"', [10])].join("\n")}\n`)
  expect(log.take()).toEqual([10, 12, 15])
  expect(log.take()).toEqual([10])
})
