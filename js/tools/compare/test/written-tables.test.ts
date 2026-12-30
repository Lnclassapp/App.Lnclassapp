import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, onTestFinished, test } from "vitest"
import { NOT_REREAD, REREAD } from "../cross-read/tables.ts"
import { writesIn, writtenTables } from "../cross-read/written-tables.ts"

const JS = join(import.meta.dirname, "../../..")

test("chaque table que Node écrit est relue par Rails, ou dite hors relecture avec sa raison", () => {
  const written = writtenTables(join(JS, "apps/lnclass/src/server/infrastructure"))
  expect(written.length).toBeGreaterThan(90)
  // Une table en plus : l'ajouter à REREAD (cross-read/tables.ts) et la faire écrire par cross-read.ts.
  expect([...REREAD, ...Object.keys(NOT_REREAD)].sort()).toEqual(written)
})

test("chacune existe dans le schéma que Rails rend", () => {
  const schema = readFileSync(join(JS, "packages/db/src/generated/schema.sql"), "utf8")
  expect(REREAD.filter((table) => !schema.includes(`CREATE TABLE public.${table} (`))).toEqual([])
})

describe("writesIn", () => {
  test.each([
    ['db().insertInto("users").values(row)', "users"],
    ['trx.updateTable("users as u").set(row)', "users"],
    ["sql`INSERT INTO analytics_events (name) VALUES (1)`", "analytics_events"],
    ["sql`UPDATE classrooms SET name = 1`", "classrooms"],
  ])("%s", (text, table) => expect(writesIn(text)).toEqual({ named: [table], variables: [] }))

  test("ni commentaire, ni ON CONFLICT DO UPDATE, ni FOR UPDATE", () => {
    const text = "// UPDATE users SET\nsql`SELECT 1 FOR UPDATE OF users`; sql`ON CONFLICT (id) DO UPDATE SET name = 1`"
    expect(writesIn(text)).toEqual({ named: [], variables: [] })
  })

  test("les insertions seules, sur demande", () => {
    const text =
      'db().insertInto("users"); db().updateTable("schools"); sql`UPDATE classrooms SET name = 1`; sql`INSERT INTO answers (id) VALUES (1)`'
    expect(writesIn(text, { insertsOnly: true }).named.sort()).toEqual(["answers", "users"])
  })

  test("une table dite par une variable est rendue à part", () =>
    expect(writesIn("db().insertInto(table)")).toEqual({ named: [], variables: ["table"] }))
})

test("une écriture par une variable inconnue lève", () => {
  const folder = mkdtempSync(join(tmpdir(), "written-tables-"))
  onTestFinished(() => rmSync(folder, { recursive: true }))
  writeFileSync(join(folder, "neuf.ts"), "db().insertInto(target)")
  expect(() => writtenTables(folder)).toThrow("neuf.ts écrit dans « target »")
})
