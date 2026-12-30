import { expect, test } from "vitest"
import { COPY_NAME, shrunk } from "../src/copy.ts"
import { causeOf, line, RehearsalError } from "../src/lines.ts"

test("une ligne ne porte qu'un verdict, une cause et des nombres", () => {
  expect(line("cartes", true, { total: 120, lisibles: 120, secondes: 0.456 })).toBe(
    "repetition cartes OK secondes=0.5 total=120 lisibles=120",
  )
  expect(line("sauvegarde", false, {}, "absente")).toBe("repetition sauvegarde ECHEC cause=absente")
})

test("un compte de moins de cinq personnes n'est pas dit, un nombre long comme un numéro non plus", () => {
  expect(line("sessions", true, { total: 4, vivantes: 0, conformes: 5 })).toBe("repetition sessions OK total=<5 conformes=5 vivantes=0")
  expect(line("sessions", true, { total: 700_000_001 })).toBe("repetition sessions OK total=?")
  expect(line("sessions", true, { total: Number.NaN })).toBe("repetition sessions OK total=?")
})

test("une erreur ne laisse sortir qu'un mot de la liste", () => {
  const quoting = (code: string) => Object.assign(new Error("Key (contact)=(0700000001) already exists."), { code })
  expect(causeOf(quoting("23505"))).toBe("sql")
  expect(causeOf(quoting("42P01"))).toBe("schema")
  expect(causeOf(quoting("ECONNREFUSED"))).toBe("connexion")
  expect(causeOf("0700000001")).toBe("autre")
  expect(causeOf(new RehearsalError("cle"))).toBe("cle")
})

test("la copie se reconnaît à son nom, jamais la base de production", () => {
  expect(["repetition", "repet_essai"].every((name) => COPY_NAME.test(name))).toBe(true)
  expect(["lnclass_production", "lnclass", "postgres", ""].some((name) => COPY_NAME.test(name))).toBe(false)
})

test("une table qui perd des lignes se voit, sauf les sessions et la file de Rails", () => {
  const before = new Map([
    ["users", 3],
    ["sessions", 3],
    ["solid_queue_jobs", 3],
    ["notes", 1],
  ])
  expect(
    shrunk(
      before,
      new Map([
        ["users", 3],
        ["sessions", 1],
        ["notes", 2],
      ]),
    ),
  ).toBe(0)
  expect(shrunk(before, new Map([["users", 2]]))).toBe(2)
})
