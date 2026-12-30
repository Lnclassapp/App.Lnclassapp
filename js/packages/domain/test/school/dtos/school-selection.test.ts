import { expect, test } from "vitest"
import { SchoolSelection } from "../../../src/school/dtos/school-selection.ts"

const { from } = SchoolSelection

test("un blanc vaut null, le reste est resserré", () => {
  const params = { drena: " abc ", school_type: "", cycle: null, status: "active", search: "  lycée   moderne ", school: "  " }
  expect({ ...from(params) }).toEqual({
    drena: "abc",
    schoolType: null,
    cycle: null,
    status: "active",
    search: "lycée moderne",
    school: null,
  })
})

test("les clés inconnues et ce qui n'est pas un texte sont ignorés", () => {
  expect(from({ drena: "abc", other: "x", status: ["active"], school_type: { a: 1 } }).toH()).toEqual({ drena: "abc" })
})

test("une sélection absente vaut tous les établissements", () => {
  expect(from(null).toH()).toEqual({})
  expect(from(null).isScoped).toBe(false)
})

test("une recherche trop longue est coupée, en caractères", () => {
  expect(from({ search: "a".repeat(500) }).search).toBe("a".repeat(100))
  expect(from({ search: "😀".repeat(101) }).search).toBe("😀".repeat(100))
})

test("une seule DRENA ou un seul établissement : pas de nombre à taper", () => {
  expect(from({ drena: "abc" }).isScoped).toBe(true)
  expect(from({ school: "xyz" }).isScoped).toBe(true)
  expect(from({ status: "active", search: "lycée" }).isScoped).toBe(false)
})

test("un établissement remplace les filtres", () => {
  const selection = from({ drena: "abc", status: "active", school: "xyz" })
  expect(selection.toH()).toEqual({ school: "xyz" })
  expect(selection.filters).toEqual({})
})

test("les filtres sont donnés tous, absents compris, à la liste", () => {
  expect(from({ drena: "abc", search: "lycée" }).filters).toEqual({
    drena: "abc",
    schoolType: null,
    cycle: null,
    status: null,
    search: "lycée",
  })
})

test("toH puis from rend la même sélection, comme le rapport la garde", () => {
  const selection = from({ drena: "abc", cycle: "first", school_type: "public" })
  expect(selection.toH()).toEqual({ drena: "abc", cycle: "first", school_type: "public" })
  expect(from(selection.toH())).toEqual(selection)
})
